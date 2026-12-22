---
sidebar_position: 1
title: Signaux
description: Envoyer un signal à un workflow en cours sur le Durable Workflow Server, puis le déclarer, l’attendre et le traiter dans le code de workflow Go, PHP, Python, Rust et TypeScript.
tags:
  - commands
  - signals
  - human-in-the-loop
keywords:
  - signaux de workflow
  - commande de signal
  - workflow avec intervention humaine
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Signaux {#signals}

Un signal remet une entrée nommée à un workflow en cours. L’appelant reçoit
une réponse dès que le Server a enregistré le signal ; il n’attend pas que le
code de workflow y réagisse. Utilisez les signaux pour les événements
externes, comme une approbation, une commande annulée ou un traitement externe
terminé. Utilisez une [mise à jour](./updates.md) quand l’appelant a besoin
d’un résultat, et un [flux de messages](./message-streams.md) pour une série
répétée et ordonnée d’entrées.

## Ce que le Server enregistre et refuse {#what-the-server-records-and-refuses}

Un signal est un `POST /api/workflows/{workflowId}/signal/{signalName}` sur le
[plan de contrôle](../polyglot/server-api-reference.md#workflow-commands). Il
s’adresse à l’exécution en cours du workflow. La forme qui cible une
exécution, `/api/workflows/{workflowId}/runs/{runId}/signal/{signalName}`,
n’est admise que tant que cette exécution est l’exécution en cours.

Quand le Server accepte un signal, il enregistre, dans une seule
transaction :

- une commande de signal avec ses arguments, son numéro de séquence de
  commande et le principal authentifié ;
- un enregistrement de signal avec le statut `received` ;
- un événement `SignalReceived` dans l’historique de l’exécution.

La réponse contient `outcome: "signal_received"` et le `command_id`. Elle
confirme que le signal est durable. Elle ne confirme pas que le code de
workflow l’a traité.

Le Server refuse un signal quand :

| Refus | Statut et `reason` |
| --- | --- |
| Aucun workflow ne porte cet identifiant dans l’espace de noms. | `404`, `instance_not_found` |
| La requête nomme une exécution qui n’est plus l’exécution en cours. | `409`, `historical_run_command_rejected` |
| L’exécution en cours est fermée. | `409`, `run_not_active` |
| Le contrat enregistré de l’exécution ne déclare pas ce nom de signal. | `404`, `unknown_signal` |
| Les arguments ne correspondent pas aux paramètres déclarés du signal. | `422`, `invalid_signal_arguments`, avec `validation_errors` |
| L’exécution détient déjà `pending_signal_count` signaux non appliqués, ou les arguments dépassent `payload_size`. | `409`, `structural_limit_exceeded` ; consultez les [limites structurelles](../constraints/structural-limits.md#pending-signals-and-updates) |
| Le nom est `__durable_workflow_message_stream`, qu’utilise le transport des [flux de messages](./message-streams.md). | `422`, `runtime_reserved_signal` |
| Le nom est vide, dépasse 255 octets ou contient un caractère de contrôle. | `422`, avec le champ en erreur |
| Le `request_id` désigne déjà une autre commande. | `409`, `request_id_conflict` ; consultez les [clés de commande](#retry-with-the-same-command-key) |

Un signal refusé n’ajoute aucun événement d’historique. Les refus pour
exécution fermée, signal inconnu et arguments invalides sont conservés comme
commandes rejetées, avec `outcome` défini à `rejected_not_active`,
`rejected_unknown_signal` ou `rejected_invalid_arguments`. Un refus pour
limite atteinte est conservé comme commande rejetée avec la raison
`structural_limit_exceeded`.

Un worker déclare les noms de signaux de chaque type de workflow lors de son
enregistrement. Le Server enregistre ce contrat dans l’événement
`WorkflowStarted` de l’exécution ; une exécution garde donc les déclarations
avec lesquelles elle a démarré. Une exécution démarrée avant qu’un worker ait
déclaré son contrat admet tous les noms de signaux.

## Déclarer, attendre et envoyer un signal {#declare-wait-for-and-send-a-signal}

Chaque exemple déclare un signal `approve` sur le workflow `orders.approval`,
l’attend dans le code de workflow et l’envoie depuis un client avec un
identifiant de requête.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/client"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct{ ID string }

type Approval struct{ By string }

var (
	ApproveOrder = dw.Workflow[Order, string]("orders.approval")
	Approve      = dw.Signal[Approval]("approve")
)

func Register(registry *worker.Registry) error {
	err := worker.RegisterWorkflow(registry, ApproveOrder, func(ctx workflow.Context, order Order) (string, error) {
		approval, err := workflow.AwaitSignal(ctx, Approve)
		if err != nil {
			return "", err
		}
		return order.ID + " approved by " + approval.By, nil
	})
	if err != nil {
		return err
	}
	// Declares the signal, so the Server admits it for this workflow type.
	return worker.RegisterSignal(registry, ApproveOrder, Approve, func(workflow.Context, Approval) error { return nil })
}

func SendApproval(ctx context.Context, sdk *client.Client) (client.SignalReceipt, error) {
	handle, err := client.SelectWorkflow[string](ctx, sdk, "order-1042")
	if err != nil {
		return client.SignalReceipt{}, err
	}
	return client.SignalWithRequestID(ctx, handle, Approve, Approval{By: "Ada"}, "approve-order-1042")
}
```

`workflow.AwaitSignal` renvoie la prochaine entrée du signal, y compris une
entrée arrivée plus tôt. L’entrée d’un signal est une struct. `client.Signal`
envoie un signal sans identifiant de requête, et `client.PrepareSignal`
enregistre un signal avec clé afin qu’un autre processus puisse le réessayer.
Consultez [Signaux](../polyglot/go.md#signals) dans le guide du SDK Go.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Signal;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Client;
use DurableWorkflow\Worker\WorkflowContext;

final class OrderApprovalWorkflow
{
    #[Workflow('orders.approval')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        $context->waitCondition(
            static fn (): bool => $context->signals('approve') !== [],
            key: 'order-approved',
        );
        [$approvedBy] = $context->signals('approve')[0];

        return "{$orderId} approved by {$approvedBy}";
    }

    // Declares the signal and its argument for the Server. It is never called.
    #[Signal('approve')]
    public function approve(string $approvedBy): void
    {
    }
}

$client = new Client(
    baseUri: getenv('DURABLE_WORKFLOW_SERVER_URL'),
    token: getenv('DURABLE_WORKFLOW_AUTH_TOKEN'),
);

$receipt = $client->signalWorkflow(
    'order-1042',
    'approve',
    ['Ada'],
    requestId: 'approve-order-1042',
);
```

Une méthode `#[Signal]` déclare le nom et les paramètres du signal. Le code de
workflow lit avec `$context->signals()` les arguments des signaux que
l’exécution a appliqués, dans l’ordre d’arrivée. `Worker::declareSignal()`
déclare un signal pour un workflow enregistré avec `registerWorkflow()`.
Consultez
[Cycle de vie, mises à jour, planifications et visibilité](../polyglot/php.md#lifecycle-updates-schedules-and-visibility)
dans le guide du SDK PHP.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Client, workflow


@workflow.defn(name="orders.approval")
class OrderApproval:
    def __init__(self) -> None:
        self.approved_by: str | None = None

    @workflow.signal("approve")
    def approve(self, approved_by: str) -> None:
        self.approved_by = approved_by

    def run(self, ctx: workflow.WorkflowContext, order_id: str):
        yield ctx.wait_condition(lambda: self.approved_by is not None, key="order-approved")
        return f"{order_id} approved by {self.approved_by}"


async def send_approval(client: Client) -> None:
    receipt = await client.signal_workflow(
        "order-1042", "approve", args=["Ada"], request_id="approve-order-1042",
    )
    print(receipt["outcome"])
```

Une méthode `@workflow.signal` s’exécute à chaque relecture, dans l’ordre de
l’historique, et modifie l’état en mémoire du workflow. Elle doit être
synchrone et ne doit planifier aucun travail durable. `handle.signal()` envoie
la même requête depuis une référence de workflow. Consultez
[Signaux, requêtes de lecture et mises à jour](../polyglot/python.md#signals-queries-and-updates)
dans le guide du SDK Python.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Client, Worker};

fn register(worker: &mut Worker) -> durable_workflow::Result<()> {
    worker.register_workflow("orders.approval", |ctx, input| async move {
        let order_id = input[0].as_str().unwrap_or_default().to_owned();
        // Returns the next "approve" signal, including one sent before this call.
        let approval = ctx.next_signal("approve").await?;
        let approved_by = approval[0].as_str().unwrap_or_default().to_owned();
        Ok(json!(format!("{order_id} approved by {approved_by}")))
    });
    // Declares the signal, so the Server admits it for this workflow type.
    worker.declare_workflow_signals("orders.approval", &["approve"])
}

async fn send_approval(client: &Client) -> durable_workflow::Result<()> {
    let receipt = client
        .signal_workflow_with_request_id("order-1042", "approve", ["Ada"], "approve-order-1042")
        .await?;
    println!("{}", receipt["outcome"]);
    Ok(())
}
```

`ctx.next_signal()` renvoie chaque signal d’un nom une seule fois, dans
l’ordre d’arrivée. `ctx.wait_signal()` n’attend qu’un signal envoyé après
l’ouverture de l’attente, et `ctx.signals()` renvoie tous les signaux d’un nom
pour un prédicat `wait_condition!`. Consultez
[Lire les signaux dans l’ordre d’arrivée](../polyglot/rust.md#next-signal)
dans le guide du SDK Rust.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="signals.ts"
import { Client } from '@durable-workflow/sdk/client';
import { defineSignal, defineWorkflow } from '@durable-workflow/sdk/workflow';

export const approve = defineSignal<[approvedBy: string]>('approve');

export const orderApproval = defineWorkflow(
  'orders.approval',
  async (ctx, orderId: string) => {
    const [approvedBy] = await ctx.waitForSignal(approve);
    return `${orderId} approved by ${approvedBy}`;
  },
  { signals: [approve] },
);

const client = new Client({
  endpoint: process.env.DURABLE_WORKFLOW_SERVER_URL ?? 'http://localhost:8080',
  token: process.env.DURABLE_WORKFLOW_AUTH_TOKEN,
});
await client.handle<string>('order-1042').signal(approve, 'Ada');
```

`ctx.setSignalHandler()` traite chaque signal d’un nom qui arrive en dehors
d’une attente `waitForSignal()`. `handle.signal()` envoie un identifiant de
requête aléatoire, et `handle.signalWithOptions()` accepte le vôtre ; une
nouvelle tentative avec la même clé n’enregistre donc le signal qu’une fois.
Consultez [Signaux](../polyglot/typescript.md#signals) dans le guide du SDK
TypeScript.

</TabItem>
</Tabs>

Si une attente a une échéance, gardez un worker en marche : sinon, l’échéance
peut l’emporter même si le signal arrive à temps. Consultez [Signal +
temporisateur](./signal+timer.md).

## Prise en charge des signaux par SDK {#signal-support-by-sdk}

| Opération | Go | PHP | Python | Rust | TypeScript |
| --- | --- | --- | --- | --- | --- |
| Déclarer un signal | `worker.RegisterSignal` | `#[Signal]`, `declareSignal()` | `@workflow.signal` | `declare_workflow_signals` | `signals` dans `defineWorkflow` |
| Attendre dans le code de workflow | `AwaitSignal`, `AwaitCondition` | `waitCondition()` sur `signals()` | `wait_condition()` | `next_signal`, `wait_signal`, `wait_condition!` | `waitForSignal()`, `condition()` |
| Gestionnaire qui modifie l’état | Pour les attentes `AwaitCondition` | Non ; le code lit `signals()` | `@workflow.signal` | Non ; le code lit `signals()` | `setSignalHandler()` |
| Envoyer avec un identifiant de requête | Oui | Oui | Oui | Oui | Oui |
| [Signal-with-start](#signal-with-start) | Oui | Oui | Oui | Oui | Oui |
| [Signaler un autre workflow](#signal-another-workflow) | Oui | Oui | Oui | Oui | Oui |

## Remise, fermeture et continue-as-new {#acceptance-and-closure}

Le Server conserve un signal accepté jusqu’à ce que le code de workflow le
prenne. Un signal qui arrive pendant que le workflow attend une activité, un
temporisateur ou un workflow enfant reste en attente, et le SDK le remet à la
prochaine attente de signal ou au prochain gestionnaire. Les signaux d’une
exécution sont remis dans l’ordre où le Server les a acceptés.

### Quand un signal démarre une tâche de workflow {#when-a-signal-starts-a-workflow-task}

Un signal obtient sa propre tâche de workflow seulement quand l’exécution n’a
aucune tâche de workflow prête ou en cours et que le signal peut faire avancer
l’exécution : l’exécution est dans une attente de condition dont le délai
d’expiration n’est pas écoulé, attend ce signal par son nom, ou déclare ce
signal dans son contrat de workflow. Sinon, le signal attend la prochaine
tâche de l’exécution, par exemple celle qui suit un résultat d’activité. Les
workers externes trouvent les règles exactes, ainsi que les champs de reprise
de la tâche, dans
[Quand un signal crée une tâche de workflow](../polyglot/worker-protocol.md#signal-delivery-tasks).

Une exécution ne se ferme pas sur une complétion tant qu’un signal qu’elle a
reçu n’a pas eu son tour de remise. Le Server garde l’exécution ouverte et
donne au worker une nouvelle tâche contenant ce signal, et le code de workflow
décide de nouveau. Un signal encore non appliqué quand l’exécution se ferme,
par exemple après un échec, une annulation ou un délai d’expiration, reçoit le
statut `rejected`, la raison `run_closed_before_signal_applied` et un
événement d’historique `SignalRejected`. Le reçu `signal_received` antérieur
reste valide. Utilisez une [mise à jour](./updates.md) quand l’appelant doit
savoir que le workflow a appliqué l’entrée.

Quand une exécution continue sous une nouvelle exécution, les signaux reçus
qu’elle n’a pas appliqués passent à la nouvelle exécution dans leur ordre
d’origine, avec leurs arguments, s’ils ont été envoyés à l’identifiant de
workflow et que l’exécution les déclare. Un signal envoyé à un identifiant
d’exécution précis reste sur cette exécution. Consultez
[Continue-As-New](./continue-as-new.md).

## Démarrer et signaler en une seule opération {#signal-with-start}

Signal-with-start démarre le workflow, ou réutilise son exécution ouverte, et
enregistre le signal sur cette exécution dans une seule transaction du Server.
Un démarrage suivi d’un signal séparé laisse un intervalle pendant lequel
l’exécution peut se fermer et le signal être refusé. Il nécessite Native
Server 3.15.0 ou une version ultérieure. Les clients Go, PHP, Python, Rust et
TypeScript le proposent ; consultez
[Signal-with-start](../polyglot/workflow-signals.md#signal-with-start) pour les
appels, les politiques de doublon et d’exécution fermée, et les refus.

## Signaler un autre workflow {#signal-another-workflow}

Le code de workflow Go, PHP, Python, Rust et TypeScript peut signaler un autre
workflow de son espace de noms avec une commande de workflow. L’historique de
l’émetteur enregistre la demande et son issue, et la relecture n’envoie jamais
le signal une seconde fois. Consultez
[Signaler un autre workflow](../polyglot/workflow-signals.md#signal-another-workflow).

## Frontière de l’espace de noms {#namespace-boundary}

Un signal cible un workflow de l’espace de noms du client. Changer
d’identifiant de workflow ou de file de tâches ne permet pas d’atteindre un
autre espace de noms. Utilisez une
[opération de service](../polyglot/service-operations.md) pour le travail
publié dans un autre espace de noms.

## Faire évoluer la charge utile d’un signal {#evolve-a-signal-payload}

Les arguments d’un signal sont enregistrés dans l’historique, et la relecture
les relit avec le code de workflow actuel. Gardez un code capable de lire
toutes les formes que les exécutions ouvertes ont enregistrées :

- Envoyez un seul argument de type map quand la charge utile va grossir, et
  ajoutez un champ comme `schema_version`. Un émetteur plus récent peut
  ajouter une clé facultative, et un lecteur plus ancien l’ignore. N’utilisez
  pas une clé ignorée pour quoi que ce soit qui modifie l’autorisation ou le
  comportement métier.
- Gardez stables les champs obligatoires et leur signification. Décidez si une
  clé absente et un null explicite signifient la même chose.
- Le Server ne vérifie que les paramètres déclarés : leur nombre et leurs
  types externes. Il ne valide pas les champs à l’intérieur d’une map. C’est
  le code de workflow qui les vérifie, et il peut renvoyer ou enregistrer son
  propre refus.
- Une exécution garde les déclarations de signaux enregistrées à son
  démarrage. Un worker qui déclare un nouveau paramètre de premier niveau ne
  change pas ce qu’admet une exécution ouverte. Ajoutez plutôt une clé dans la
  map existante, ou donnez un nouveau nom de signal au changement.

Les arguments utilisent l’[enveloppe Avro Value](../polyglot/avro-value-protocol.md)
commune ; une map envoyée par un client PHP se lit donc de la même façon dans
un workflow Go, Python, Rust ou TypeScript. Un champ de version applicatif
n’est pas un registre de schémas. Pour les modifications du code de workflow
lui-même, consultez [Gestion des versions](./versioning.md).

## Après une réponse incertaine {#after-an-uncertain-response}

Un délai d’expiration ou une réponse perdue peut survenir après que le Server
a accepté un signal. Une réponse `run_not_active` ou `instance_not_found`
ultérieure décrit la requête ultérieure, pas la requête d’origine. Vérifier le
statut avant d’envoyer laisse aussi un intervalle pendant lequel l’exécution
peut se fermer ou continuer sous une nouvelle exécution.

Conservez l’identifiant de workflow, le nom du signal, les arguments et
l’identifiant de requête d’origine pendant votre investigation. Ne démarrez
pas un workflow de remplacement au seul motif qu’une nouvelle tentative a été
refusée.

### Réessayer avec la même clé de commande {#retry-with-the-same-command-key}

Un identifiant de requête rend la nouvelle tentative elle-même sûre. Choisissez
une clé par signal logique, comme `approve-order-1042`, et enregistrez-la avec
votre enregistrement d’opération avant l’envoi. Après une réponse perdue,
renvoyez le même signal avec la même clé, le même nom, les mêmes arguments et
la même cible :

- Le Server renvoie le reçu d’origine avec `retained: true` et n’enregistre
  rien. Cela fonctionne aussi après que l’exécution s’est fermée ou a continué
  sous une nouvelle exécution, tant que la commande d’origine est conservée.
- La même clé avec un nom, des arguments ou une exécution cible différents est
  refusée avec `409` et `request_id_conflict`. Rien n’est enregistré.
- Les clés comptent de 1 à 255 caractères Unicode et sont comparées à
  l’identique. Un signal sans clé est toujours un nouveau signal.

Consultez les
[clés de commande des signaux et des mises à jour](../polyglot/server-api-reference.md#command-keys)
pour le contrat complet et l’appel de chaque SDK. Un identifiant de requête
admet le signal une seule fois. Il ne fait pas s’exécuter une seule fois les
activités que le signal déclenche ; donnez-leur leur propre
[idempotence](../constraints/idempotent-vs-deterministic.md).

## Identité de l’émetteur et autorisation {#sender-identity-and-authorization}

Les routes de signal exigent un identifiant `operator` ou `admin`. Le Server
enregistre le principal authentifié sur la commande de signal, séparément des
arguments. Un argument comme `approvedBy` est une donnée applicative, pas une
preuve de l’identité de l’émetteur. Appliquez votre règle métier, par exemple
qui peut approuver une commande, dans une passerelle de confiance avant
qu’elle transmette le signal, et dérivez les champs d’acteur de l’utilisateur
authentifié par cette passerelle. Consultez
[Autorisation et attribution des signaux](../polyglot/namespace-auth-workers.md#signal-authorization-and-attribution).

## Pages associées {#related-pages}

- [Signal + temporisateur](./signal+timer.md) attend un signal avec une
  échéance.
- [Attentes conditionnelles](./condition-waits.md) attendent un prédicat sur
  l’état du workflow.
- [Regrouper les révisions après une pause](./debouncing.md) traite les
  rafales de signaux.
- Les applications Laravel embarquées existantes passent à ces appels avec
  [Passer une application Laravel en mode service](/docs/laravel-adoption/).
