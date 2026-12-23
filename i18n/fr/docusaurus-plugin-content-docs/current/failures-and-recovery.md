---
sidebar_position: 11
title: Échecs et reprise
description: Comment le Durable Workflow Server enregistre les échecs d’activité, les relances, les délais d’expiration et les échecs de tâche de workflow, comment chaque SDK les signale au code de workflow, et comment reprendre avec la réparation et le redrive.
tags:
  - failures
  - recovery
  - operations
keywords:
  - échecs de workflow
  - exception non relançable
  - reprise de workflow
  - redrive
  - réparation
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Échecs et reprise {#failures-and-recovery}

Avant de trier un échec, gardez en tête le contrat d’exécution :

- les tâches de workflow reprennent en rejouant l’historique validé ;
- une activité ne s’exécute de nouveau que tant que sa politique de relance a
  des tentatives restantes, et
  [sans politique elle n’en a qu’une](./defining-workflows/activities.md#options) ;
- un bail expiré ne prouve pas que le worker précédent n’a jamais exécuté
  l’effet de bord.

[Garanties d’exécution et idempotence](./constraints/execution-guarantees.md)
donne la sémantique précise des relances, de la nouvelle remise et des
résultats durables.

## Ce que le Server enregistre {#what-the-server-records}

Le Server distingue les échecs selon l’endroit où ils se produisent, et
chaque sorte a un effet différent sur l’exécution :

| Échec | Ce que le Server enregistre | Effet sur l’exécution |
| --- | --- | --- |
| Une tentative d’activité échoue et sa politique de relance en autorise une autre | `ActivityRetryScheduled`, puis une nouvelle tentative après le délai | Aucun. Le workflow continue d’attendre la même activité. |
| La dernière tentative autorisée échoue, ou un échec est non relançable | `ActivityFailed` avec le type et le message de l’échec, l’indicateur `non_retryable` et la `failure_category` | Le code de workflow reçoit l’échec et peut le traiter. |
| Une activité dépasse son délai d’expiration | `ActivityTimedOut` avec son `timeout_kind` | Le même effet qu’un échec, après les relances. |
| Un worker est perdu pendant qu’il exécute une activité | La même chose que pour une tentative échouée, avec `failure_reason: lease_expired` | Aucun s’il reste des tentatives. Sinon, le code de workflow reçoit l’échec. |
| Le code de workflow lève ou renvoie une erreur qu’il ne traite pas | `WorkflowFailed` | L’exécution se clôt en `failed`. |
| Un worker ne peut pas exécuter la tâche de workflow, par exemple parce que le code ne correspond plus à l’historique | Une tâche de workflow échouée, souvent marquée `replay_blocked` | L’exécution reste ouverte. Déployez un code capable de la rejouer, puis [réparez l’exécution](./features/versioning.md#blocked-run). |
| L’échéance globale ou l’échéance d’exécution est dépassée | `WorkflowTimedOut` avec le `timeout_kind` `execution_timeout` ou `run_timeout` | L’exécution se clôt en `failed` avec `closed_reason: timed_out`. |
| Une limite structurelle arrête l’exécution | `WorkflowFailed` avec un échec de limite structurelle | L’exécution se clôt en `failed`. |

Une exécution échouée ne se rouvre jamais et le Server ne relance jamais de
lui-même un workflow entier. Pour poursuivre le travail, faites un
[redrive](#redrive) de l’exécution échouée ou démarrez-en une nouvelle.

## Traiter les exceptions {#handling-exceptions}

Un échec d’activité n’atteint le code de workflow qu’une fois sa politique de
relance épuisée, ou immédiatement quand l’échec est non relançable. Chaque
exemple intercepte l’échec d’une activité `orders.charge` et choisit une
branche selon son type portable.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

var Charge = dw.Activity[string, string]("orders.charge")

func chargeOrder(ctx workflow.Context, orderID string) (string, error) {
	receipt, err := workflow.CallActivity(ctx, Charge, orderID)
	if dw.IsApplicationErrorType(err, "payments.card_declined") {
		return "declined", nil
	}
	return receipt, err
}
```

Un échec d’activité est un `*dw.ActivityError`. Sa `Cause` est le
`*dw.ApplicationError` que l’activité a renvoyé, avec son `Type`, son `Message`,
son indicateur `NonRetryable` et ses `Details` ; `TimeoutKind` est défini pour
un dépassement de délai et `Causes` contient une chaîne de causes. Un échec de
workflow enfant est un `*dw.ChildWorkflowError`. Consultez
[Erreurs](https://go.durable-workflow.com/sdk/#ActivityError) dans la
documentation Go.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Exception\ActivityFailed;
use DurableWorkflow\Worker\WorkflowContext;

final class ChargeOrderWorkflow
{
    #[Workflow('orders.charge-order')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        try {
            return $context->activity('orders.charge', [$orderId]);
        } catch (ActivityFailed $failure) {
            if ($failure->failureType === 'payments.card_declined') {
                return 'declined';
            }

            throw $failure;
        }
    }
}
```

Un échec d’activité est un `ActivityFailed` avec `activityType`,
`failureType`, `nonRetryable` et `causes()` ; un dépassement de délai est un
`ActivityTimedOut` avec son `ActivityTimeoutKind`. Un échec de workflow
enfant est un `ChildWorkflowFailed`. Les appels client lèvent
`WorkflowFailed`, `WorkflowCancelled`, `WorkflowTerminated` ou
`WorkflowTimedOut` pour une exécution clôturée, et `ServerException` ou
`TransportException` pour une requête refusée ou échouée.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import ActivityFailed, workflow


@workflow.defn(name="orders.charge-order")
class ChargeOrder:
    def run(self, ctx, order_id):
        try:
            return (yield ctx.schedule_activity("orders.charge", [order_id]))
        except ActivityFailed as failure:
            if failure.exception_type == "payments.card_declined":
                return "declined"
            raise
```

Un échec d’activité est un `ActivityFailed` avec `activity_type`,
`exception_type`, `non_retryable`, `failure_category` et `causes`.
`ActivityCancelled` et `WorkflowCancelled` dérivent de `BaseException` ; un
`except Exception` large n’avale donc pas une annulation. Les appels client
lèvent `WorkflowFailed` pour une exécution échouée. Consultez
[Gestion des erreurs](https://python.durable-workflow.com/guides/errors/) dans la documentation du
SDK Python.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{Error, Worker, json};

pub fn configure(mut worker: Worker) -> Worker {
    worker.register_workflow("orders.charge-order", |ctx, input| async move {
        match ctx.activity("orders.charge", input).await {
            Err(Error::ActivityFailed(failure))
                if failure.exception_type.as_deref() == Some("payments.card_declined") =>
            {
                Ok(json!("declined"))
            }
            result => result,
        }
    });
    worker
}
```

Un échec d’activité est `Error::ActivityFailed` avec un `ActivityFailure` qui
transporte `exception_type`, `non_retryable`, `timeout_kind`, `failure_category`
et `causes()`. Les issues de clôture d’un workflow sont `Error::WorkflowFailed`,
`Error::WorkflowCancelled`, `Error::WorkflowTerminated` et
`Error::WorkflowTimedOut`. Consultez [Causes des échecs
d’activité](https://rust.durable-workflow.com/durable_workflow/guide/errors/index.html#tell-the-workflow-the-cause)
dans la documentation Rust.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="charge-order.ts"
import { ActivityFailure, defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const charge = defineActivity<[orderId: string], string>('orders.charge', { startToCloseTimeout: 30 });

export const chargeOrder = defineWorkflow('orders.charge-order', async (ctx, orderId: string) => {
  try {
    return await ctx.activity(charge, orderId);
  } catch (error) {
    if (error instanceof ActivityFailure && error.failureType === 'payments.card_declined') {
      return 'declined';
    }
    throw error;
  }
});
```

Un échec d’activité est un `ActivityFailure` avec `activityType`,
`failureType`, `nonRetryable`, `details` et `timeoutKind`. Un échec de
workflow enfant est un `ChildWorkflowFailure`, et une portée annulée lève
`CancelledError`. Consultez [`WorkflowFailedError`](https://typescript.durable-workflow.com/api/sdk/client/WorkflowFailedError/) dans la référence de l’API TypeScript.

</TabItem>
</Tabs>

Une activité signale un échec comme non relançable en levant l’échec
applicatif de son SDK avec l’indicateur non relançable défini, ou un workflow
peut lister le type de l’échec dans les `non_retryable_error_types` de
l’activité. Consultez
[Classifier un échec dans plusieurs SDK](./defining-workflows/activities.md#portable-activity-failures)
pour le côté activité dans chaque SDK.

## Relances d’activité {#activity-retries}

Le Server détient la politique de relance de chaque activité, figée au moment
où l’activité est planifiée : `max_attempts`, le `backoff_seconds` entre les
tentatives et les `non_retryable_error_types`, ainsi que les délais
d’expiration de l’activité. Un déploiement ultérieur ne modifie pas la
politique d’une activité déjà planifiée. Les délais de relance durables ont
une résolution à la seconde entière, et une relance devient éligible après
son délai ; la latence de la file et la charge des workers peuvent donc la
faire démarrer plus tard. Consultez
[Options d’activité selon le SDK](./defining-workflows/activities.md#options) pour les
valeurs par défaut et les noms d’options de chaque SDK.

Pour un budget de tentatives partagé entre workflows et files, combinez les
limites de relance avec
[les emplacements des workers et un disjoncteur applicatif](./polyglot/task-queue-admission.md#retry-load-and-downstream-budgets).

### Identité d’exécution d’activité et idempotence {#activity-execution-identity}

Un échec, un délai d’expiration dépassé ou la perte d’un worker consomme
chaque fois une tentative, et le Server en démarre une autre tant que la
politique de relance le permet. La tentative précédente a peut-être déjà fait
son travail, et son rapport peut arriver en retard.

- `activity_execution_id` identifie l’activité logique à travers les relances.
  Un [redrive](#redrive) en donne un nouveau à l’activité. Utilisez-le comme
  clé d’idempotence par défaut pour les effets externes.
- `activity_attempt_id` identifie une tentative. Ne l’utilisez que lorsqu’un
  système en aval doit distinguer les tentatives.
- Le Server refuse une complétion ou un échec provenant d’une tentative
  supplantée. Ce refus ne signifie pas que l’effet externe de la tentative
  n’a pas eu lieu.

Quand vous examinez une complétion tardive, fiez-vous à l’historique du
Server pour savoir quelle tentative l’a emporté, et vérifiez le système
externe au moyen de sa clé d’idempotence avant de relancer quoi que ce soit
à la main.

## Délais d’expiration de workflow {#workflow-timeout-enforcement}

Une exécution démarrée avec un délai d’expiration global ou un délai
d’expiration d’exécution enregistre une échéance. L’échéance globale couvre
le workflow entier, à travers les continue-as-new ; l’échéance d’exécution
repart à chaque exécution. Quand une échéance est dépassée, le Server clôt
l’exécution en une seule transaction : il annule les activités et les
temporisateurs ouverts avec `ActivityCancelled` et `TimerCancelled`,
enregistre un échec de délai d’expiration et un événement `WorkflowTimedOut`,
fait passer l’exécution à `failed` avec `closed_reason: timed_out`, et
prévient un parent en attente. Une exécution qui attend une activité ou un
temporisateur quand son échéance est dépassée est clôturée par la passe de
maintenance du Server. Consultez [Délais d’expiration](./features/timeouts.md).

## Processus de reprise {#recovery-process}

Inspectez d’abord le statut durable de l’exécution et la politique de
relance de l’activité en échec. Un échec d’activité qui a épuisé ses
tentatives a déjà atteint le code de workflow, et si le code de workflow ne
l’a pas traité, l’exécution est clôturée. Déployer un correctif ne la rouvre
pas.

Vous ne pouvez corriger le code pendant qu’une exécution attend que tant que
son activité dispose encore d’une tentative et de temps. Pour une exécution
qui attend encore une activité relançable :

1. Trouvez l’activité en échec et son erreur dans l’historique de
   l’exécution et dans les journaux du worker.
2. Corrigez la cause et déployez les workers corrigés.
3. Laissez la prochaine relance éligible s’exécuter sur un worker corrigé.
   La réparation rétablit un transport de tâche perdu ; elle n’ajoute pas de
   tentatives.
4. Vérifiez le résultat durable dans Waterline, l’export d’historique ou
   l’API du Server plutôt que dans une ligne de journal d’un worker.

Pour une exécution échouée et clôturée, conservez son historique et
rapprochez ses effets externes avant de décider de la suite. Utilisez le
[redrive](#redrive) quand un échec d’activité non intercepté ou une limite
structurelle a mis fin à l’exécution et que la définition du workflow n’a
pas changé ; sinon, démarrez un nouveau workflow.

## Réparation {#repair}

La réparation rétablit une exécution dont le transport de tâche a été perdu
ou dont la tâche de workflow est bloquée, sans modifier son historique.
Envoyez `POST /api/workflows/{workflowId}/repair` pour l’exécution courante,
ou `POST /api/workflows/{workflowId}/runs/{runId}/repair` pour une exécution
choisie, avec un `request_id` facultatif. Pour une exécution ouverte, le
Server :

- relance une tâche de workflow bloquée en relecture, afin qu’un worker
  corrigé puisse la réclamer, et répond `repair_dispatched` ;
- distribue à nouveau la tâche quand l’exécution en a besoin, et répond
  `repair_dispatched` ;
- enregistre `repair_not_needed` dans les autres cas.

Après un retour arrière de déploiement, réparez les exécutions bloquées. Elles
ne reprennent pas toutes seules. Consultez [Quand une exécution ne peut pas
suivre le nouveau code](./features/versioning.md#blocked-run).

Une réparation d’une exécution clôturée est enregistrée comme rejetée avec
`run_not_active`, et la route ciblant une exécution choisie refuse une
exécution qui n’est pas l’exécution courante avec
`409 historical_run_command_rejected`.

La passe de maintenance du Server exécute aussi la réparation chaque
minute : elle distribue à nouveau les tâches en retard, libère les baux
expirés des tâches de workflow, règle les baux d’activité expirés selon leur
politique de relance, crée une tâche de workflow manquante, clôt les
exécutions dont l’échéance est dépassée et fait respecter les échéances des
activités.
`GET /api/system/repair` affiche la politique et les candidats actuels, et
`POST /api/system/repair/pass` exécute immédiatement une passe.

| Interface | Appel |
| --- | --- |
| CLI | `dw workflow:repair <workflow-id>` |
| SDK Go | `handle.Repair(ctx)` pour l’exécution que le handle sélectionne, qui renvoie un `client.RepairReceipt` dont l’`Outcome` vaut `client.RepairDispatched` ou `client.RepairNotNeeded` |
| SDK PHP | `Client::repairWorkflow($workflowId, $runId)` |
| SDK Python | `await client.repair_workflow(workflow_id)`, pour l’exécution courante |
| SDK Rust | `client.repair_workflow(workflow_id)` pour l’exécution courante, `client.repair_workflow_run(workflow_id, run_id)` pour une exécution choisie |
| SDK TypeScript | `handle.repair()` pour l’exécution que le handle sélectionne, ou pour l’exécution courante quand le handle n’a pas d’identifiant d’exécution, qui renvoie un `RepairReceipt` dont l’`outcome` vaut `repair_dispatched` ou `repair_not_needed` |

## Refus à l’entrée et reprise {#service-entry-recovery}

Quand un worker ne peut pas décoder l’entrée enregistrée d’une exécution en
paramètres du workflow, il signale `workflow_entry_arguments_mismatch` avant
l’exécution de tout code de workflow. Le Server conserve la tâche de
workflow échouée en `replay_blocked`, avec
`replay_blocked_reason: worker_reported_replay_failure`, et ne crée pas
d’autre tentative. L’exécution reste ouverte, avec son entrée, son historique
et ses échéances inchangés. Une erreur levée par du code de workflow qui a
bien démarré est différente : elle peut faire échouer l’exécution.

Pour reprendre :

1. Lisez l’exécution avec
   `GET /api/workflows/{workflowId}/runs/{runId}/debug`. Vérifiez que
   `latest_workflow_task_failure.reason` vaut
   `workflow_entry_arguments_mismatch` et que l’exécution est encore ouverte.
2. Déployez du code qui accepte les arguments enregistrés. Conservez les ID
   de workflow et d’exécution, l’espace de noms, la file, la compatibilité de
   build, l’historique et les échéances. Ne modifiez jamais l’entrée stockée.
3. Vérifiez qu’un worker éligible exécute le code corrigé ; consultez [Quand une
   exécution ne peut pas suivre le nouveau
   code](./features/versioning.md#blocked-run).
4. Faites une [réparation](#repair) de l’exécution choisie.
5. Vérifiez que l’exécution reprend avec son entrée enregistrée et enregistre
   son résultat une seule fois. Si le nouveau code refuse encore l’entrée,
   lisez le nouveau refus plutôt que de réparer à nouveau.

Consultez [Quand une exécution ne peut pas suivre le nouveau
code](./features/versioning.md#blocked-run).

## Relancer une exécution échouée par redrive {#redrive}

Le redrive poursuit une exécution échouée dans une nouvelle exécution de la
même instance de workflow. La nouvelle exécution réutilise les résultats
enregistrés des étapes terminées avant l’échec et exécute à nouveau le reste
du workflow. Utilisez-le après avoir corrigé la cause, pour que le travail
déjà terminé, comme un paiement ou un e-mail, ne soit pas répété.

L’exécution échouée reste clôturée et inchangée. La nouvelle exécution,
appelée successeur, reçoit le numéro d’exécution suivant et devient
l’exécution courante de l’instance. Son `continued_from_run_id` désigne
l’exécution échouée, et son événement `WorkflowStarted` enregistre
`recovery_kind: redrive` et `resume_step_sequence`, l’étape où l’exécution
reprend.

Le successeur rejoue le code de workflow depuis le début :

- Une activité, une activité locale ou un workflow enfant terminés dans
  l’exécution échouée, y compris après des relances, renvoient leur résultat
  enregistré sans s’exécuter à nouveau.
- Un effet de bord ou un marqueur de version antérieur à l’étape échouée
  renvoie sa valeur enregistrée.
- Un temporisateur simple déclenché avant l’étape échouée est enregistré
  comme déclenché, et n’est pas attendu à nouveau.
- Un signal que le workflow a attendu et un échec d’activité qu’il a intercepté
  sont rejoués tels qu’ils ont été enregistrés.
- Si l’échec ou l’expiration d’une activité a mis fin à l’exécution, cette
  activité est planifiée à nouveau comme une nouvelle exécution d’activité,
  avec de nouvelles tentatives selon la politique de relance du workflow.
- Si une limite structurelle a mis fin à l’exécution, le successeur reprend
  à l’étape que le code de workflow n’a jamais atteinte.
- Les mémos et les attributs de recherche passent au successeur, qu’ils aient
  été définis au démarrage de l’exécution ou écrits par le code de workflow
  avant l’étape échouée.
- Le successeur conserve l’échéance globale de l’exécution échouée. Son délai
  d’expiration d’exécution repart à zéro.
- Chaque étape réutilisée porte `reused_from_run_id` et `reused_recorded_at` ;
  un successeur peut donc faire à son tour l’objet d’un redrive, et chaque
  étape n’est réutilisée qu’une fois.

### Demander un redrive {#request-a-redrive}

Envoyez `POST /api/workflows/{workflowId}/runs/{runId}/redrive` avec un
`request_id` facultatif d’au plus 191 caractères. Un redrive accepté renvoie
l’ID d’exécution du successeur et `resume_step_sequence`. Un redrive refusé
renvoie une `reason` et ne modifie rien. Un redrive d’une exécution qui en a
déjà fait l’objet renvoie le successeur existant. Un `request_id` déjà
utilisé par un redrive précédent de la même instance est refusé avec
`request_id_already_used`. La forme CLI est
`dw workflow:redrive <workflow-id> <run-id> --request-id <id>`.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"

	"go.durable-workflow.com/sdk/client"
)

func redrive(ctx context.Context, sdk *client.Client, workflowID, failedRunID string) (string, error) {
	failed, err := client.SelectRun[string](sdk, workflowID, failedRunID)
	if err != nil {
		return "", err
	}
	successor, _, err := failed.Redrive(ctx, client.RedriveOptions{RequestID: "incident-42"})
	if err != nil {
		return "", err
	}
	return successor.RunID, nil
}
```

Le Server compare les définitions par révision : l’exécution doit donc avoir
démarré à partir d’un workflow enregistré avec
`worker.WorkflowRegistrationOptions.Revision`, et les workers de sa file doivent
encore enregistrer cette révision. Consultez
[Redrive](https://go.durable-workflow.com/sdk/client/#Handle.Redrive) dans la
documentation Go.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Client;

function redrive(Client $client, string $workflowId, string $failedRunId): string
{
    $result = $client->redriveWorkflow($workflowId, $failedRunId, 'incident-42');

    return $result['run_id'];
}
```

Les workers PHP signalent automatiquement une empreinte de définition pour
chaque workflow.

</TabItem>
<TabItem value="python" label="Python">

```python
async def redrive(client, workflow_id, failed_run_id):
    result = await client.redrive_workflow(workflow_id, failed_run_id, request_id="incident-42")
    return result.run_id
```

`handle.redrive(request_id=...)` fait un redrive de l’exécution qu’un handle
sélectionne. Les workers Python signalent automatiquement une empreinte de
définition pour chaque workflow.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{Client, Result};

pub async fn redrive(client: &Client, workflow_id: &str, failed_run_id: &str) -> Result<String> {
    let result = client
        .redrive_workflow_run(workflow_id, failed_run_id, Some("incident-42"))
        .await?;
    Ok(result.run_id)
}
```

`handle.redrive(request_id)` fait un redrive de l’exécution qu’un handle
sélectionne. Appelez `Worker::set_workflow_definition_sources()` pour chaque
workflow dont vous voulez pouvoir faire un redrive ; un workflow enregistré
sans identité de source s’exécute quand même, mais le Server refuse d’en
faire un redrive.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="redrive.ts"
import type { Client } from '@durable-workflow/sdk/client';

export async function redrive(client: Client, workflowId: string, failedRunId: string): Promise<string> {
  const receipt = await client.handle(workflowId, failedRunId).redrive({ requestId: 'incident-42' });
  return receipt.runId;
}
```

Le Server compare les définitions par révision : l’exécution doit donc avoir
démarré à partir d’un workflow défini avec
`defineWorkflow(name, run, { revision })`, et les workers de sa file doivent
encore enregistrer cette révision. Un workflow défini sans révision s’exécute
quand même, mais le Server refuse d’en faire un redrive. Consultez
[`handle.redrive()`](https://typescript.durable-workflow.com/api/sdk/client/WorkflowHandle/#redrive) dans la référence de l’API TypeScript.

</TabItem>
</Tabs>

### Redrive sur du code de workflow corrigé {#redrive-corrected-definition}

Le redrive exécute le successeur sur la même définition de workflow que
l’exécution échouée. Quand le code de workflow a levé une erreur, le même
code la lèverait à nouveau à la même étape ; le Server refuse donc le
redrive avec `workflow_code_failure_requires_corrected_definition`. Quand
les workers de la file de l’exécution signalent une empreinte de définition
différente de celle enregistrée au démarrage, il refuse avec
`workflow_definition_unavailable_or_changed`. Le Server n’offre aucune
option pour faire un redrive sur du code de workflow modifié.

Corrigez le code d’activité, la configuration ou les systèmes en aval, puis
faites le redrive. Pour un correctif qui doit modifier le code de workflow,
conservez l’historique de l’exécution échouée, rapprochez ses effets et
démarrez un nouveau workflow sur le code corrigé.

### Quand une exécution échouée peut faire l’objet d’un redrive {#redrive-eligibility}

Le Server accepte un redrive quand toutes ces conditions sont vraies :

- l’exécution est l’exécution courante de l’instance et son statut est
  `failed` ;
- un échec ou une expiration d’activité que le code de workflow n’a pas
  intercepté, ou une limite structurelle, a mis fin à l’exécution. Un échec du
  code de workflow ou un dépassement du délai d’expiration du workflow est
  refusé ;
- le successeur peut rejouer chaque étape antérieure à l’étape échouée à partir
  de son enregistrement : une activité, une activité locale ou un workflow
  enfant terminés, seuls ou dans un groupe parallèle terminé ; un échec
  d’activité que le code de workflow a intercepté ; un effet de bord ; un
  marqueur de version ; un upsert de mémo ou d’attribut de recherche ; un
  signal que le workflow a attendu ; ou un temporisateur simple déclenché ;
- l’activité échouée n’était pas dans un groupe parallèle, et l’exécution n’a
  pas de workflow parent ;
- l’échéance globale n’est pas dépassée ;
- l’empreinte de définition de workflow enregistrée au démarrage correspond
  à celle que signalent les workers de la file de l’exécution.

Un refus nomme la première règle qui a échoué :

| Raison | Signification |
| --- | --- |
| `run_not_failed` | L’exécution n’est pas dans l’état `failed`. |
| `source_run_not_current` | Une exécution plus récente de l’instance existe. |
| `workflow_code_failure_requires_corrected_definition` | Le code de workflow a levé une erreur ; le même code la lèverait donc à nouveau. |
| `unrecorded_failure_boundary` | L’échec de l’exécution ne nomme pas l’activité qui l’a causé ; le Server ne sait donc pas quelle étape relancer. Les SDK PHP, Rust et TypeScript ne nomment pas une activité dont le délai a expiré, et aucun SDK ne nomme une activité locale. |
| `unsupported_parallel_group` | L’activité échouée était dans un groupe parallèle. Les workers démarrent ensemble les membres d’un groupe ; un successeur où seuls certains sont enregistrés attendrait donc indéfiniment. De plus, le SDK Go ne rejoue pas un groupe terminé issu d’une exécution échouée. |
| `unsupported_history`, `unsupported_timer` | L’historique antérieur à l’échec contient une étape que le redrive ne peut pas copier : une attente de condition, un temporisateur ou une activité annulés, une sélection, un appel de service, ou un temporisateur dans une portée d’annulation ou un groupe parallèle. Ce qu’elles renvoient dépend de ce qui s’est passé autour d’elles. Les SDK PHP et Python attendent les signaux au moyen de conditions. |
| `service_redrive_history_not_qualified` | Les étapes antérieures à l’échec comprennent une mise à jour appliquée. Son gestionnaire s’est exécuté entre deux étapes, et un redrive ne conserve pas cette position. |
| `unsupported_child_outcome`, `unsupported_open_child` | Un appel de workflow enfant a échoué, a été annulé ou terminé de force, ou était encore ouvert. |
| `workflow_definition_unavailable_or_changed` | Aucune empreinte de définition n’a été enregistrée, ou les workers en signalent désormais une différente. |
| `unsupported_source_metadata`, `unsupported_source_link_or_payload` | L’exécution est l’enfant d’un autre workflow, et le parent a déjà reçu son échec. La seconde raison est aussi renvoyée quand l’entrée de l’exécution n’est plus dans le stockage externe des charges utiles. |
| `unsupported_pending_signal`, `unsupported_pending_update` | L’exécution avait accepté un signal ou une mise à jour que le code de workflow n’avait pas encore traité. Le successeur ne peut pas les reprendre. |
| `unsupported_local_activity` | L’exécution comporte une activité locale dans un groupe parallèle ou une portée d’annulation. Avec des workers Go, toute activité locale est refusée, car le SDK Go n’en rejoue pas depuis une exécution échouée. |
| `external_activity_payload_not_supported`, `external_signal_payload_not_supported`, `external_update_payload_not_supported` | Une charge utile autre qu’un résultat, comme les arguments d’un signal, se trouve dans le stockage externe des charges utiles. La rétention pourrait la supprimer alors que le successeur en a encore besoin. |
| `external_activity_result_not_supported`, `external_side_effect_result_not_supported` | Un résultat se trouve dans un stockage externe que le Server ne gère pas. |
| `missing_activity_result`, `unavailable_activity_result` | Le résultat d’une activité terminée est absent, ne peut pas être décodé ou n’est plus dans le stockage externe des charges utiles. |
| `unsupported_visibility_metadata` | Le code de workflow a écrit un mémo ou un attribut de recherche à une étape que le successeur ne réutiliserait pas. |
| `invalid_activity_retry_history` | Les tentatives d’une activité relancée ne forment pas une séquence de relances unique et cohérente. |
| `execution_deadline_elapsed` | L’échéance globale est dépassée. |
| `redrive_turn_projection_not_qualified` | Le Server ne peut pas reconstruire les tours de workflow que le successeur rejoue. |
| `request_id_already_used` | Le `request_id` a été utilisé pour un autre redrive de l’instance. |
| `invalid_request_id` | Le `request_id` dépasse 191 caractères. |
| `already_redriven` | Signalé par le détail de l’exécution pour une exécution qui a déjà fait l’objet d’un redrive. Une demande de redrive pour celle-ci renvoie le successeur existant. |
| `run_not_found`, `instance_not_found` | L’exécution ou l’instance n’existe pas dans l’espace de noms. |

D’autres raisons signalent un historique qui n’a pas la forme attendue,
comme `invalid_history`, `events_after_failure`, `missing_start`,
`activity_sequence_gap` et `invalid_failed_step`. Exportez l’historique de
l’exécution et inspectez-le avant de décider comment reprendre.

### Vérifier si une exécution peut faire l’objet d’un redrive {#redrive-check}

La description de l’exécution indique `can_redrive` et
`redrive_blocked_reason` sous `actions`, et le détail d’exécution de
Waterline les affiche. Ils proviennent de la même vérification que celle
qu’applique le redrive, à ceci près que la description vérifie seulement
qu’une empreinte a été enregistrée ; la demande de redrive la compare aussi à
l’empreinte actuelle des workers.

### Historique des versions {#redrive-earlier-releases}

Native Server 3.7.0 transmet au successeur les mémos et les attributs de
recherche du démarrage et indique `can_redrive`. 3.8.0 réutilise les effets de
bord et les marqueurs de version, et 3.11.0 réutilise les temporisateurs
simples déclenchés. À partir de 3.54.0, le Server réutilise les activités
relancées ; une exécution dont l’activité échouée a épuisé ses relances peut
donc faire l’objet d’un redrive, et il accepte les échecs de limite
structurelle. À partir de 3.74.0, il réutilise aussi les activités locales, les
workflows enfants, les signaux attendus, les échecs d’activité interceptés, les
groupes parallèles, les upserts de mémos et d’attributs de recherche et les
résultats du stockage externe des charges utiles, et il accepte l’expiration
d’une activité comme étape échouée.

## Relance au niveau du workflow {#workflow-level-retry}

Le Server ne relance pas de lui-même un workflow échoué. Les politiques de
relance des activités traitent les échecs transitoires au bon niveau, la
relecture rétablit les tâches de workflow après la perte d’un worker,
[continue-as-new](./features/continue-as-new.md) redémarre volontairement un
workflow de longue durée, la [réparation](#repair) rétablit un transport de
tâche perdu et le [redrive](#redrive) poursuit une exécution échouée quand
vous le demandez. Si votre application a besoin d’une relance au niveau du
workflow, traitez l’échec d’activité dans le code de workflow, ou faites en
sorte que le code qui a démarré le workflow en démarre un nouveau.

## Limites des rapports d’échec {#failure-report-limits}

Les SDK bornent les rapports d’échec qu’ils envoient, afin qu’un message ou
une pile d’appels surdimensionnés ne puissent pas amener le Server à refuser
le rapport. Le type d’origine, la décision de relance et l’identité de la
tentative restent intacts.

### PHP {#php-failure-report-limits}

PHP SDK 3.5.0 et versions ultérieures bornent les messages à 62 Kio d’UTF-8, les
piles d’appels à 128 Kio, l’ensemble des métadonnées facultatives à 64 Kio et le
rapport encodé complet à 1 Mio, marqueurs de troncature compris. Consultez
[Rapports d’échec
bornés](https://php.durable-workflow.com/build/failures-retries/#bound-failure-diagnostics)
dans la documentation PHP.

### Python {#python-failure-report-limits}

Python SDK 2.11.0 et versions ultérieures appliquent les mêmes bornes.
Consultez
[Rapports d’échec bornés](https://python.durable-workflow.com/reference/worker/#bounded-failure-reports) dans
la documentation du SDK Python.

### Rust {#rust-failure-report-limits}

Rust SDK 4.10.1 et versions ultérieures appliquent les mêmes bornes, ou une
limite de transport plus basse quand elle est connue. Consultez [Rapports
d’échec
bornés](https://rust.durable-workflow.com/durable_workflow/guide/errors/index.html#long-error-messages)
dans la documentation Rust.

## Chaînes de causes des échecs d’activité {#activity-failure-cause-chains}

Un échec d’activité peut transporter une chaîne de causes : une liste
ordonnée d’au plus huit causes portables, chacune composée d’un `type` et
d’un `message` écrits par l’application, la cause immédiate en premier. Par
exemple, `ledger.limit_exceeded` peut indiquer qu’il a été causé par
`ledger.storage_busy`, lui-même causé par `ledger.connection_reset`. Le code
de workflow de chaque SDK qui lit les causes voit la même liste, et elle
survit à l’export, à l’import et à la relecture à froid.

Les causes sont descriptives. Le type, le message, les détails et
l’indicateur non relançable de premier niveau décident des relances ; lister
le type d’une cause dans `non_retryable_error_types` n’a aucun effet. Seuls
les types et les messages sont envoyés, jamais les noms de classe, les piles
d’appels ou les emplacements dans le code source.

Les chaînes de causes nécessitent Native Server 3.54.0 ou ultérieur avec
`DW_ACTIVITY_FAILURE_CAUSES_ENABLED=true`. Le réglage est désactivé par
défaut, accepte `true`, `false`, `1` ou `0`, et empêche le démarrage avec
toute autre valeur. Tant qu’il est désactivé, le Server ignore une liste de
causes et n’annonce rien ; les producteurs n’en envoient donc aucune.

| SDK | Version | Producteur | Lecteur |
| --- | --- | --- | --- |
| Go | v1.0.0 et versions ultérieures | [`dw.FailureCause`](https://go.durable-workflow.com/sdk/#FailureCause) | `ActivityError.Causes` |
| PHP | 3.53.0 et versions ultérieures | [`FailureCause`](https://php.durable-workflow.com/build/failures-retries/#say-why-an-activity-failed) | `ActivityFailed::causes()` |
| Python | 2.45.0 et versions ultérieures | [`FailureCause`](https://python.durable-workflow.com/guides/errors/#tell-it-the-cause) | `ActivityFailed.causes` |
| Rust | 5.13.0 et versions ultérieures | [`FailureCause`](https://rust.durable-workflow.com/durable_workflow/guide/errors/index.html#tell-the-workflow-the-cause) | `ActivityFailure::causes()` |
| TypeScript | 0.6.0 et versions ultérieures | [`FailureCause`](https://typescript.durable-workflow.com/api/sdk/worker/FailureCause/) | `ActivityFailure.causes` |

### Déployer les chaînes de causes {#cause-chain-rollout}

Une exécution qui contient une chaîne de causes n’est confiée qu’aux workers
de workflow capables de la lire. Ces workers enregistrent la capacité
`activity_failure_cause_chain_reader`. Déployez dans cet ordre :

1. Mettez à niveau chaque worker de workflow de la file vers une version de
   SDK indiquée ci-dessus, afin que chacun s’enregistre comme lecteur.
2. Définissez `DW_ACTIVITY_FAILURE_CAUSES_ENABLED=true` et redémarrez le
   Server.
3. Publiez le code d’activité qui chaîne les causes.

Tant que le réglage est activé, le Server annonce la capacité
`activity_failure_cause_chain`, et les workers d’activité n’envoient des
causes que lorsqu’ils la voient. Une liste qui dépasse les bornes est
refusée avec `422 invalid_activity_failure_causes`. Une file qui a encore un
worker de workflow sans la capacité de lecteur la refuse avec
`409 activity_failure_causes_reader_unavailable`. Aucun de ces refus
n’enregistre l’échec. Les SDK signalent alors une nouvelle fois le même
échec sans causes ; le résultat et les relances de l’activité ne changent
donc pas.

Désactiver le réglage ensuite arrête les nouvelles chaînes de causes mais
conserve celles déjà retenues. Une exécution qui contient une chaîne n’est
toujours confiée qu’aux workers lecteurs, pour les tâches de workflow, les
pages d’historique, les requêtes et la validation des mises à jour.

### Exporter une exécution avec causes {#cause-chain-export}

Une exécution qui conserve une chaîne de causes ne s’exporte que dans
l’enveloppe d’historique portable,
`GET /api/workflows/{workflow_id}/runs/{run_id}/history/export?schema=durable-workflow.portable.history-export&schema_version=1`.
Sa somme de contrôle d’intégrité couvre le texte des causes. L’appel d’export
portable de chaque SDK la demande et la vérifie, et les outils de relecture
des SDK l’acceptent. Un export ordinaire sous forme de paquet d’une telle
exécution est refusé avec `409 history_export_portable_envelope_required` ;
une cause n’est donc jamais abandonnée en silence. Le Server n’importe
l’enveloppe avec `POST /api/workflows/import/history` que tant que le
réglage est activé.

Le [contrat du Server](https://github.com/durable-workflow/server/blob/main/docs/contracts/activity-failure-cause-chain.md)
donne les bornes exactes, les règles de refus et le format de l’enveloppe.

## Guides associés {#related-guides}

- [Garanties d’exécution et idempotence](./constraints/execution-guarantees.md)
- [Tests](./testing.md)
- [Supervision](./monitoring.md)
