---
sidebar_position: 3
title: Mises à jour
description: Envoyer une mise à jour à un workflow en cours sur le Durable Workflow Server et obtenir son résultat, avec des gestionnaires et des validateurs de mise à jour en Go, PHP, Python, Rust et TypeScript, et les règles d’acceptation et de refus du Server.
tags:
  - commands
  - updates
keywords:
  - mise à jour de workflow
  - validateur de mise à jour
  - workflow requête-réponse
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';
import SdkSupport from '@site/src/components/SdkSupport';

# Mises à jour {#updates}

Une mise à jour envoie une entrée nommée à un workflow en cours et renvoie un
résultat. Le Server enregistre la mise à jour, un worker l’applique à
l’exécution, et l’appelant peut attendre le résultat du gestionnaire ou le lire
plus tard. Utilisez une mise à jour quand l’appelant doit savoir que le
workflow a accepté et appliqué l’entrée, par exemple pour ajouter un article à
une commande ouverte. Utilisez un [signal](./signals.md) quand un reçu suffit,
et une [requête de lecture](./queries.md) pour lire l’état sans le modifier.

## Ce que le Server enregistre et refuse {#what-the-server-records-and-refuses}

Une mise à jour est un `POST /api/workflows/{workflowId}/update/{updateName}`
sur le [plan de contrôle](../polyglot/server-api-reference.md#workflow-commands).
Elle s’adresse à l’exécution en cours. La forme qui cible une exécution,
`/api/workflows/{workflowId}/runs/{runId}/update/{updateName}`, n’est admise
que tant que cette exécution est l’exécution en cours. Le corps contient :

| Champ | Signification |
| --- | --- |
| `input` | Les arguments de la mise à jour. |
| `request_id` | La [clé de commande](#recover-after-an-uncertain-response). Obligatoire quand la mise à jour a un validateur. |
| `wait_for` | `accepted` (par défaut) répond dès que la mise à jour est enregistrée. `completed` attend aussi le résultat du gestionnaire. |
| `wait_timeout_seconds` | La durée d’une attente `completed`, de 1 à 60 secondes. La valeur par défaut est `DW_V2_UPDATE_WAIT_COMPLETION_TIMEOUT_SECONDS`, soit 10 secondes. |

Une mise à jour passe par les étapes suivantes, chacune enregistrée dans
l’historique de l’exécution :

1. **Acceptée.** Le Server enregistre la commande de mise à jour, un
   enregistrement de mise à jour avec le statut `accepted` et un événement
   `UpdateAccepted`, dans une seule transaction. La réponse contient
   l’`update_id`.
2. **Appliquée.** Le Server remet la mise à jour à un worker avec la prochaine tâche
   du workflow et enregistre `UpdateApplied`. Le worker exécute le gestionnaire.
3. **Terminée ou en échec.** Le Server enregistre `UpdateCompleted` avec le
   résultat du gestionnaire, ou l’échec du gestionnaire. Un gestionnaire en
   échec ne fait échouer que la mise à jour ; l’exécution reste ouverte.

La réponse contient un `update_status` `accepted`, `completed`, `failed` ou
`rejected`. Une mise à jour terminée répond `200` avec `result`. Une mise à
jour acceptée, ou une attente `completed` qui a expiré, répond `202` ; lisez
l’issue plus tard avec `GET /api/workflows/{workflowId}/updates/{updateId}`,
qui accepte les mêmes paramètres de requête `wait_for` et
`wait_timeout_seconds`. Une mise à jour en échec répond `422` avec le message
d’échec et son type dans `failure_type`.

Le Server refuse une mise à jour quand :

| Refus | Statut, `reason` et `outcome` |
| --- | --- |
| Aucun workflow ne porte cet identifiant dans l’espace de noms. | `404`, `instance_not_found` |
| La requête nomme une exécution qui n’est plus l’exécution en cours. | `409`, `historical_run_command_rejected` |
| Aucun worker n’a encore terminé la première tâche de workflow de l’exécution, y compris juste après un continue-as-new. Rien n’est enregistré ; envoyez la mise à jour à nouveau. | `409`, `contract_pending`, avec `retryable: true` |
| L’exécution en cours est fermée. | `409`, `run_not_active`, `rejected_not_active` |
| Le contrat enregistré de l’exécution ne déclare pas ce nom de mise à jour. | `404`, `unknown_update`, `rejected_unknown_update` |
| Les arguments ne correspondent pas aux paramètres déclarés de la mise à jour. | `422`, `invalid_update_arguments`, `rejected_invalid_arguments`, avec `validation_errors` |
| L’exécution détient déjà `pending_update_count` mises à jour acceptées, ou les arguments dépassent `payload_size`. | `409`, `structural_limit_exceeded` ; consultez les [limites structurelles](../constraints/structural-limits.md#pending-signals-and-updates) |
| Le validateur de la mise à jour l’a refusée. | `422`, `update_validator_rejected`, `rejected_invalid_arguments` ; consultez les [validateurs](#validate-updates-before-acceptance) |
| La mise à jour a un validateur et la requête n’a pas de `request_id`. | `422`, `update_validation_request_id_required` |
| Le `request_id` désigne déjà une autre commande. | `409`, `request_id_conflict` |

Une mise à jour rejetée reçoit le statut `rejected` et un événement
`UpdateRejected`. La relecture ignore cet événement, le gestionnaire ne
s’exécute jamais et le workflow n’est pas réveillé.

Une mise à jour acceptée pendant l’exécution de la tâche de workflow qui
termine l’exécution obtient un tour de remise avant la fermeture de
l’exécution, comme un signal. Son gestionnaire s’exécute et l’appelant reçoit
son résultat. Les mises à jour encore acceptées mais non appliquées quand une
exécution échoue, est annulée ou est terminée se ferment en échec. Quand une
exécution continue sous une nouvelle exécution, ses mises à jour acceptées que
le worker n’a pas appliquées passent à la nouvelle exécution dans l’ordre des
commandes.

## Traiter et envoyer une mise à jour {#handle-and-send-an-update}

Chaque exemple ajoute des notes à une commande ouverte au moyen d’une mise à
jour `add-note`. Le validateur refuse une note vide avant que le Server ne
l’accepte, et le client envoie la mise à jour avec un identifiant de requête
et attend le résultat.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"
	"errors"
	"strings"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/client"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct{ ID string }

type Note struct{ Text string }

type notesKey struct{}

var (
	CollectOrder = dw.Workflow[Order, []string]("orders.collect")
	AddNote      = dw.Update[Note, int]("add-note")
	CloseOrder   = dw.Signal[dw.Unit]("close")
)

func Register(registry *worker.Registry) error {
	return errors.Join(
		worker.RegisterWorkflow(registry, CollectOrder, func(ctx workflow.Context, order Order) ([]string, error) {
			notes := &[]string{}
			ctx = workflow.WithValue(ctx, notesKey{}, notes)
			if _, err := workflow.AwaitSignal(ctx, CloseOrder); err != nil {
				return nil, err
			}
			return *notes, nil
		}),
		worker.RegisterSignal(registry, CollectOrder, CloseOrder, nil),
		// Runs at the workflow's durable wait and returns the update's result.
		worker.RegisterUpdate(registry, CollectOrder, AddNote, func(ctx workflow.Context, note Note) (int, error) {
			notes := ctx.Value(notesKey{}).(*[]string)
			*notes = append(*notes, note.Text)
			return len(*notes), nil
		}),
		// Runs before the Server accepts the update. An error refuses it.
		worker.RegisterUpdateValidator(registry, CollectOrder, AddNote, func(_ workflow.ReadOnlyContext, note Note) error {
			if strings.TrimSpace(note.Text) == "" {
				return errors.New("note text is required")
			}
			return nil
		}),
	)
}

func AddGiftNote(ctx context.Context, sdk *client.Client) (int, error) {
	handle, err := client.SelectWorkflow[[]string](ctx, sdk, "order-1042")
	if err != nil {
		return 0, err
	}
	update, err := client.StartUpdate(ctx, handle, AddNote, Note{Text: "gift wrap"},
		client.UpdateOptions{RequestID: "order-1042-gift-note"})
	if err != nil {
		return 0, err
	}
	return update.Result(ctx)
}
```

Le gestionnaire de mise à jour reçoit les valeurs du contexte du workflow et
peut les modifier, mais ne peut pas démarrer d’opérations durables.
`client.StartUpdate` rend la main dès que la mise à jour est acceptée, et
`Result` attend l’issue. Consultez [Mises à
jour](https://go.durable-workflow.com/sdk/client/#PrepareUpdate) dans la
documentation Go.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Signal;
use DurableWorkflow\Attribute\Update;
use DurableWorkflow\Attribute\UpdateValidator;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Client;
use DurableWorkflow\Worker\QueryContext;
use DurableWorkflow\Worker\WorkflowContext;

final class OrderNotesWorkflow
{
    #[Workflow('orders.collect')]
    public function run(WorkflowContext $context, string $orderId): array
    {
        $context->waitCondition(
            static fn (): bool => $context->signals('close') !== [],
            key: 'order-closed',
        );

        // Workflow code reads each accepted update's arguments from history.
        return array_map(static fn (array $arguments): string => $arguments[0], $context->updates('add-note'));
    }

    #[Signal('close')]
    public function close(): void
    {
    }

    // Runs once for a newly accepted update and returns its result.
    #[Update('add-note')]
    public function addNote(QueryContext $context, string $text): array
    {
        return ['note' => trim($text)];
    }

    // Runs before the Server accepts the update. Throwing refuses it.
    #[UpdateValidator('add-note')]
    public function validateAddNote(QueryContext $context, string $text): void
    {
        if (trim($text) === '') {
            throw new \InvalidArgumentException('Note text is required.');
        }
    }
}

$client = new Client(
    baseUri: getenv('DURABLE_WORKFLOW_SERVER_URL'),
    token: getenv('DURABLE_WORKFLOW_AUTH_TOKEN'),
);

$result = $client->updateWorkflow(
    'order-1042',
    'add-note',
    ['gift wrap'],
    requestId: 'order-1042-gift-note',
);
```

Le gestionnaire `#[Update]` calcule le résultat de la mise à jour à partir d’un
`QueryContext`. Le code de workflow voit les arguments de chaque mise à jour
acceptée via `$context->updates()`. `updateWorkflow()` attend la complétion par
défaut, et `updateOutcome()` lit plus tard une mise à jour enregistrée.
Consultez [Validateurs de mise à
jour](https://php.durable-workflow.com/build/messages/#refuse-an-update-before-its-accepted)
et [Lire plus tard une mise à jour
acceptée](https://php.durable-workflow.com/build/messages/#apply-a-tracked-update)
dans la documentation PHP.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Client, workflow


@workflow.defn(name="orders.collect")
class OrderNotes:
    def __init__(self) -> None:
        self.notes: list[str] = []
        self.closed = False

    @workflow.signal("close")
    def close(self) -> None:
        self.closed = True

    # Changes the replayed state and returns the update's result.
    @workflow.update("add-note")
    def add_note(self, text: str) -> int:
        self.notes.append(text.strip())
        return len(self.notes)

    # Runs before the Server accepts the update. Raising refuses it.
    @add_note.validator
    def validate_add_note(self, text: str) -> None:
        if not text.strip():
            raise ValueError("note text is required")

    def run(self, ctx: workflow.WorkflowContext, order_id: str):
        yield ctx.wait_condition(lambda: self.closed, key="order-closed")
        return self.notes


async def add_gift_note(client: Client) -> int:
    receipt = await client.update_workflow(
        "order-1042",
        "add-note",
        args=["gift wrap"],
        wait_for="completed",
        request_id="order-1042-gift-note",
    )
    return receipt["result"]
```

La méthode `@workflow.update` modifie l’état de l’instance du workflow, comme
le fait une méthode de signal, et renvoie le résultat. `update_workflow()`
n’attend que l’acceptation, sauf si vous passez `wait_for="completed"`.
Consultez
[Signaux, requêtes de lecture et mises à jour](https://python.durable-workflow.com/guides/messages/)
dans la documentation du SDK Python.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, wait_condition, Client, QueryContext, UpdateRejection, Value, Worker};

fn register(worker: &mut Worker) -> durable_workflow::Result<()> {
    worker.register_workflow("orders.collect", |ctx, _input| async move {
        let closed = ctx.clone();
        wait_condition!(ctx, "order-closed", move || Ok(!closed.signals("close")?.is_empty())).await?;
        // Workflow code reads each accepted update's arguments from history.
        let notes: Vec<Value> = ctx.updates("add-note")?.into_iter().map(|arguments| arguments[0].clone()).collect();
        Ok(json!(notes))
    });
    worker.declare_workflow_signal::<()>("orders.collect", "close")?;
    // Runs once for a newly accepted update and returns its result.
    worker.register_update("orders.collect", "add-note", |_ctx: QueryContext, args| async move {
        Ok(json!({"note": args[0]}))
    });
    // Runs before the Server accepts the update. A rejection refuses it.
    worker.register_update_validator("orders.collect", "add-note", |_ctx: QueryContext, args: Value| {
        if args[0].as_str().is_none_or(|text| text.trim().is_empty()) {
            return Err(UpdateRejection::new("note text is required").with_validation_error("text", "is required"));
        }
        Ok(())
    });
    Ok(())
}

async fn add_gift_note(client: &Client) -> durable_workflow::Result<()> {
    let result = client
        .update_workflow("order-1042", "add-note", ["gift wrap"], Some("order-1042-gift-note"))
        .await?;
    println!("{result}");
    Ok(())
}
```

Le gestionnaire de mise à jour calcule le résultat à partir d’un `QueryContext`,
et le code de workflow lit les mises à jour acceptées avec `ctx.updates()`.
`update_workflow()` attend la complétion ; `update_workflow_receipt()` renvoie
le reçu avec l’`update_id`. Consultez [Mises à jour des
workflows](https://rust.durable-workflow.com/durable_workflow/guide/messages/index.html)
et [Validateurs de mise à
jour](https://rust.durable-workflow.com/durable_workflow/guide/messages/index.html#refuse-an-update-before-it-is-accepted)
dans la documentation Rust.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="updates.ts"
import { Client } from '@durable-workflow/sdk/client';
import { defineSignal, defineUpdate, defineWorkflow } from '@durable-workflow/sdk/workflow';

export const addNote = defineUpdate<[text: string], number>('add-note');
export const closeOrder = defineSignal<[]>('close');

export const collectOrder = defineWorkflow(
  'orders.collect',
  async (ctx, orderId: string) => {
    const notes: string[] = [];
    ctx.setUpdateHandler(
      addNote,
      (text) => {
        notes.push(text.trim());
        return notes.length;
      },
      {
        // Runs before the Server accepts the update. Throwing refuses it.
        validator: (text) => {
          if (text.trim() === '') {
            throw new Error('note text is required');
          }
        },
      },
    );
    await ctx.waitForSignal(closeOrder);
    return notes;
  },
  { signals: [closeOrder], updates: [addNote], updateValidators: [addNote] },
);

const client = new Client({
  endpoint: process.env.DURABLE_WORKFLOW_SERVER_URL ?? 'http://localhost:8080',
  token: process.env.DURABLE_WORKFLOW_AUTH_TOKEN,
});
const noteCount = await client
  .handle<string[]>('order-1042')
  .update(addNote, ['gift wrap'], { requestId: 'order-1042-gift-note' });
```

Le gestionnaire modifie les variables du workflow et renvoie le résultat. Il
peut être asynchrone, mais ne peut pas attendre un appel durable.
`handle.update()` attend la complétion et envoie un identifiant de requête
aléatoire si vous n’en passez pas. Consultez
[`ctx.setUpdateHandler()`](https://typescript.durable-workflow.com/api/sdk/workflow/WorkflowContext/#setupdatehandler) dans la référence de l’API TypeScript.

</TabItem>
</Tabs>

## Valider les mises à jour avant l’acceptation {#validate-updates-before-acceptance}

Sans validateur, une mise à jour qui enfreint une règle métier est acceptée,
puis son gestionnaire échoue. L’appelant ne peut pas distinguer une requête
invalide d’une opération en échec. Un validateur refuse la requête avant que
le Server ne l’enregistre.

Quand le contrat d’une exécution déclare un validateur pour la mise à jour, le
Server n’admet pas directement la mise à jour. Il :

1. vérifie les arguments déclarés et exige un `request_id` ;
2. place une tâche de validation de mise à jour dans la file de tâches de
   l’exécution, et l’appelant attend jusqu’à `DW_UPDATE_VALIDATION_TIMEOUT`
   secondes (10 par défaut) ;
3. laisse un worker qui annonce la validation rejouer l’exécution et
   n’appeler que le validateur ;
4. admet la mise à jour si le validateur l’approuve, ou enregistre le rejet.

Un validateur lit l’état reconstruit à partir de l’historique validé. Une mise
à jour acceptée mais pas encore appliquée ne lui est pas visible. Il ne peut
pas démarrer d’opérations durables, et les modifications qu’il apporte à
l’état du workflow sont abandonnées. Les validateurs ne sont pas enregistrés
dans l’historique et ne s’exécutent jamais pendant la relecture ; ils
n’affectent donc pas le déterminisme.

Quand aucune réponse de validation n’arrive, rien n’est admis :

| Problème | Statut et `reason` |
| --- | --- |
| Aucun worker actif ne peut valider la mise à jour. | `409`, `update_validator_worker_unavailable`, `update_validation_capability_unsupported` ou `update_validator_worker_incompatible` |
| Aucun worker n’a réclamé la tâche, ou le worker n’a pas répondu, à temps. | `504`, `update_validation_task_not_claimed` ou `update_validation_execution_timeout` |
| Le validateur a échoué pour une autre raison qu’un refus. | `409`, `update_validation_failed` |

Réessayez dans ces cas avec le même identifiant de requête. Après un `504`, la
validation continue, et la nouvelle tentative reçoit sa réponse, même tardive. Une
mise à jour rejetée
garde son identifiant de requête : une nouvelle tentative avec les mêmes arguments
renvoie le rejet enregistré sans exécuter de nouveau le validateur. Utilisez un
nouvel identifiant de requête pour d’autres arguments.

SDK qui permettent d’écrire des validateurs : <SdkSupport feature="update_validators" />.

| SDK | Validateur |
| --- | --- |
| Go | `worker.RegisterUpdateValidator` |
| PHP | `#[UpdateValidator]` ou `Worker::registerUpdateValidator()` |
| Python | `.validator` sur le gestionnaire de mise à jour, par exemple `@add_note.validator`, ou `@workflow.update_validator` |
| Rust | `register_update_validator` |
| TypeScript | `validator` dans `setUpdateHandler()`, listé dans `updateValidators` |

## Reprendre après une réponse incertaine {#recover-after-an-uncertain-response}

L’acceptation, le résultat du gestionnaire et un effet métier externe sont des
faits distincts. Un délai d’expiration côté appelant peut laisser une mise à
jour acceptée toujours en cours, et une réponse perdue peut masquer un
résultat déjà enregistré. Le refus ultérieur d’une nouvelle mise à jour ne
vous renseigne pas sur l’issue de la mise à jour d’origine.

Choisissez un identifiant de requête par mise à jour logique, comme
`order-1042-gift-note`, et enregistrez-le avec l’identifiant de workflow,
l’identifiant d’exécution d’origine et le nom de la mise à jour avant l’envoi.
Après une réponse perdue, renvoyez la même mise à jour avec la même clé :

- Le Server renvoie le reçu d’origine, y compris son `update_id`, avec
  `retained: true`, et n’enregistre rien. Après que l’exécution s’est fermée
  ou a continué sous une nouvelle exécution, la nouvelle tentative renvoie
  toujours la mise à jour d’origine ; elle n’en admet pas une nouvelle dans la
  nouvelle exécution.
- La même clé avec un nom de mise à jour, des arguments ou une exécution cible
  différents est refusée avec `409` et `request_id_conflict`. Rien n’est
  enregistré.
- Les clés comptent de 1 à 255 caractères Unicode et sont comparées à
  l’identique. Une mise à jour sans clé est toujours une nouvelle mise à jour.

Si vous avez enregistré l’`update_id`, lisez l’issue avec
`GET /api/workflows/{workflowId}/runs/{runId}/updates/{updateId}` au lieu de
renvoyer la mise à jour. Chaque SDK a un appel pour cela ; consultez les
[clés de commande des signaux et des mises à jour](../polyglot/server-api-reference.md#command-keys).
L’issue reste lisible tant que les détails de l’exécution sont conservés.
Après que la [rétention de l’historique](../retention.md)
les a purgés, la clé est oubliée et le même identifiant de requête admet une
nouvelle mise à jour. L’absence de preuve laisse l’issue inconnue ; elle ne
signifie pas que l’effet n’a pas eu lieu.

### Protéger l’effet métier {#protect-the-business-effect}

Un identifiant de requête admet la mise à jour une seule fois. Il ne fait pas
qu’un effet externe, comme un paiement, ait lieu une seule fois :

1. Enregistrez une clé d’opération applicative, comme
   `tenant-1:charge:invoice-123`, et son intention avant d’envoyer la mise à
   jour. Réutilisez la clé pendant la reprise.
2. Dans l’activité qui applique l’effet, utilisez une contrainte d’unicité sur
   cette clé, et stockez le résultat de l’effet dans la même transaction.
   Renvoyez le résultat stocké pour un doublon de même intention, et refusez
   une intention différente.
3. Pour un fournisseur externe, utilisez sa clé d’idempotence ou une boîte
   d’envoi (outbox) avec rapprochement.
4. Après une réponse incertaine, rapprochez votre enregistrement d’opération,
   l’issue de la mise à jour et les enregistrements du fournisseur avant
   d’agir de nouveau.

Consultez [Garanties d’exécution](../constraints/execution-guarantees.md). Les
applications Laravel embarquées existantes passent à ces appels avec [Migrer
depuis le paquet Laravel](/docs/laravel-adoption/).