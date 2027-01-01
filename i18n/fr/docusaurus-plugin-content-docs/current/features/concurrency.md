---
sidebar_position: 10
title: Concurrence
description: Exécuter des activités, des workflows enfants et des temporisateurs en groupes parallèles, ou mettre deux d’entre eux en concurrence et continuer avec le premier qui se termine, avec les règles de groupe et de sélection du Durable Workflow Server et les SDK Go, PHP, Python, Rust et TypeScript.
tags:
  - concurrency
  - parallel
  - selection
keywords:
  - activités parallèles
  - fan-out fan-in
  - sélection du premier terminé
  - course durable
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Concurrence {#concurrency}

Le code de workflow s’exécute sur un seul thread, mais les appels durables
qu’il effectue peuvent s’exécuter en même temps. Chaque SDK dispose pour cela
de deux combinateurs :

- un **groupe parallèle** démarre ensemble plusieurs activités, workflows
  enfants, temporisateurs ou attentes de condition, et reprend quand tous sont
  terminés, ou au premier échec ;
- une **sélection** en démarre deux ensemble et reprend avec le premier qui se
  termine, en laissant l’autre s’exécuter jusqu’à ce que le code de workflow
  l’attende ou l’annule.

La concurrence native du langage, comme les goroutines, `Promise.all` ou
`asyncio.gather` sur des appels durables, n’est pas sûre à la relecture :
l’ordre dans lequel les appels atteignent l’historique dépendrait du timing.
Utilisez plutôt les combinateurs du SDK ; le SDK TypeScript refuse
`Promise.all` sur des appels durables.

## Ce que le Server enregistre {#what-the-server-records}

Un combinateur envoie tous ses appels dans une seule complétion de tâche de
workflow, sous forme de commandes ordinaires `schedule_activity`,
`start_child_workflow`, `start_timer` et `open_condition_wait`. Chaque commande
transporte les métadonnées du groupe : `parallel_group_id`,
`parallel_group_kind`, `parallel_group_base_sequence`, `parallel_group_size` et
`parallel_group_index`, ainsi qu’un `parallel_group_path` du groupe le plus
externe au plus interne quand des groupes sont imbriqués. Le Server enregistre
les métadonnées sur les événements de chaque appel : l’historique, la relecture
et Waterline voient ainsi quels appels vont ensemble.

Pour un **groupe parallèle**, le Server :

- exige tous les membres d’un nouveau groupe dans la même complétion, et
  refuse la complétion avec `422 development_parallel_group_unqualified` quand
  les métadonnées d’un groupe sont incomplètes ou incohérentes ;
- admet des membres activité, temporisateur, workflow enfant et condition, des
  groupes mixtes et des groupes imbriqués ;
- réveille le workflow quand chaque membre est terminé, ou selon la politique
  d’échec du groupe quand un membre échoue :

| Politique d’échec | Quand un membre échoue |
| --- | --- |
| Aucune politique, ou `propagate` | Le workflow se réveille avec le premier échec enregistré. Les autres membres continuent de s’exécuter. |
| `cancel_remaining` | Le Server annule les membres ouverts, puis réveille le workflow avec le premier échec. Une activité ou un workflow enfant dont la politique d’annulation est `abandon` continue de s’exécuter. Un membre dont la politique d’annulation est `wait_cancellation_completed` ne peut pas rejoindre un tel groupe. |
| `settle` | Le workflow se réveille une fois que chaque membre a un résultat, et reçoit le résultat ou l’échec de chaque membre dans l’ordre des membres. |

Une politique explicite est enregistrée dans `parallel_group_policy` et fait
partie de l’identité du groupe : la relecture la conserve donc. Le Server ne
l’accepte que d’un worker qui a enregistré cette politique
(`parallel_group_policies`), et refuse la complétion dans le cas contraire.

Pour une **sélection**, le Server :

- admet exactement deux membres, parmi les paires qu’il liste dans
  `server_capabilities.selection_member_pairs` (voir
  [plus bas](#selection-pairs)), et refuse toute autre forme avec
  `422 development_selection_shape_unqualified` ;
- enregistre `SelectionResolved` pour le premier membre qui se termine, par un
  succès ou un échec, pendant qu’il détient le verrou de l’exécution. Des
  résultats ultérieurs ou en double ne peuvent pas le remplacer, et la
  relecture utilise le gagnant enregistré ;
- laisse le membre perdant s’exécuter. Le code de workflow peut l’attendre
  plus tard, ou annuler un perdant activité ou temporisateur, ce que le Server
  enregistre comme `SelectionOperationCancelled`.

Chaque membre compte dans les limites d’activités, d’enfants et de
temporisateurs en attente de l’exécution ; consultez
[Limites structurelles](../constraints/structural-limits.md#pending-activities-children-and-timers).

## Exécuter des appels en parallèle {#parallel-groups}

Chaque exemple demande en même temps un devis d’expédition à deux
transporteurs et renvoie le moins cher.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package shipping

import (
	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type QuoteInput struct {
	Carrier string
	OrderID string
}

var Quote = dw.Activity[QuoteInput, float64]("shipping.quote")

func cheapestQuote(ctx workflow.Context, orderID string) (float64, error) {
	quotes, err := workflow.Parallel(ctx,
		func(ctx workflow.Context) (float64, error) {
			return workflow.CallActivity(ctx, Quote, QuoteInput{Carrier: "ups", OrderID: orderID})
		},
		func(ctx workflow.Context) (float64, error) {
			return workflow.CallActivity(ctx, Quote, QuoteInput{Carrier: "dhl", OrderID: orderID})
		},
	)
	if err != nil {
		return 0, err
	}
	return min(quotes[0], quotes[1]), nil
}
```

Chaque branche effectue un appel durable avec le contexte de la branche : une
activité, un workflow enfant, un temporisateur, une attente de condition ou un
`workflow.Parallel` imbriqué. Les attentes de condition ne se regroupent
qu’entre elles. `workflow.All` fait de même pour des futures préparés.
Consultez [les groupes parallèles en Go](https://go.durable-workflow.com/sdk/workflow/#Parallel).

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class CheapestQuoteWorkflow
{
    #[Workflow('shipping.cheapest-quote')]
    public function run(WorkflowContext $context, string $orderId): float
    {
        [$ups, $dhl] = $context->all([
            fn () => $context->activity('shipping.quote', ['ups', $orderId]),
            fn () => $context->activity('shipping.quote', ['dhl', $orderId]),
        ]);

        return min($ups, $dhl);
    }
}
```

À l’intérieur de `all()` (alias `parallel()`), l’appel `activity()`,
`childWorkflow()`, `sleep()` ou `waitCondition()` de chaque closure est capturé
au lieu d’être exécuté, et un `all()` imbriqué conserve sa forme dans les
résultats. Un groupe contient au plus 1 000 appels.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="shipping.cheapest-quote")
class CheapestQuote:
    def run(self, ctx, order_id):
        ups, dhl = yield [
            ctx.schedule_activity("shipping.quote", ["ups", order_id]),
            ctx.schedule_activity("shipping.quote", ["dhl", order_id]),
        ]
        return min(ups, dhl)
```

Produisez une liste de commandes pour les exécuter comme un seul
groupe ; les listes imbriquées deviennent des groupes imbriqués et renvoient
les résultats sous la même forme. Consultez
[le fan-out en Python](https://python.durable-workflow.com/guides/workflows/#several-steps-at-once).

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, ParallelOperation, ParallelResult, Value, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("shipping.cheapest-quote", |ctx, input| async move {
        let order_id = input.get(0).cloned().unwrap_or_default();
        let quotes = ctx
            .parallel(vec![
                ParallelOperation::activity("shipping.quote", json!(["ups", order_id.clone()])),
                ParallelOperation::activity("shipping.quote", json!(["dhl", order_id])),
            ])
            .await?;
        let cheapest = quotes
            .iter()
            .filter_map(|quote| match quote {
                ParallelResult::Activity(price) => price.as_f64(),
                _ => None,
            })
            .fold(f64::INFINITY, f64::min);
        Ok(Value::from(cheapest))
    });
}
```

`ParallelOperation` dispose aussi des constructeurs `child_workflow`, `timer`,
`condition` et `group` ; `ctx.join()` est un alias. Un échec renvoie
`Error::ParallelFailed` avec le chemin du membre en échec et les membres frères
qui se sont terminés. Consultez
[les groupes parallèles en Rust](https://rust.durable-workflow.com/durable_workflow/guide/parallel/index.html).

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="cheapest-quote.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const quote = defineActivity<[carrier: string, orderId: string], number>('shipping.quote');

export const cheapestQuote = defineWorkflow('shipping.cheapest-quote', async (ctx, orderId: string) => {
  const [ups, dhl] = await ctx.all([ctx.activity(quote, 'ups', orderId), (m) => m.activity(quote, 'dhl', orderId)]);
  return Math.min(ups, dhl);
});
```

Un membre est un appel durable effectué dans la même portée, ou une branche
`(m) => ...` qui effectue exactement un appel durable via `m`. Une branche qui
effectue un second appel est refusée avec `group_member_extra_call`. Consultez
[`ctx.all()`](https://typescript.durable-workflow.com/api/sdk/workflow/WorkflowContext/#all).

</TabItem>
</Tabs>

### Choisir une politique d’échec {#failure-policy}

| SDK | `cancel_remaining` | `settle` | Configuration du worker |
| --- | --- | --- | --- |
| Go | `workflow.ParallelWithOptions(ctx, workflow.ParallelOptions{FailurePolicy: workflow.ParallelCancelRemaining}, branches...)` | `workflow.ParallelSettled(ctx, branches...)`, qui renvoie un `workflow.ParallelOutcome` par membre | Aucune. Le worker enregistre chaque politique que le Server annonce. |
| PHP | `$context->all($calls, failurePolicy: 'cancel_remaining')` | `$context->all($calls, failurePolicy: 'settle')`, qui renvoie un `ParallelOutcome` par membre | Aucune. Le worker enregistre les trois politiques. |
| Python | `ctx.parallel(calls, on_failure="cancel_remaining")` | `ctx.parallel(calls, on_failure="settle")`, qui renvoie un `ParallelOutcome` par membre | Aucune. Le worker enregistre les trois politiques. |
| Rust | `ctx.parallel_cancel_remaining(calls)` | `ctx.parallel_settled(calls)` | `.parallel_group_policies([...])` sur le worker |
| TypeScript | `ctx.all(members, { onFailure: 'cancel_remaining' })` | `ctx.allSettled(members)`, qui renvoie des valeurs `PromiseSettledResult` | Aucune. Le worker enregistre les trois politiques. |

`workflow.AllWithOptions` et `workflow.AllSettled` en Go acceptent les mêmes
politiques pour des futures préparés. Un groupe Go sans politique, ou avec
`workflow.ParallelPropagate`, renvoie le premier échec et laisse les autres
membres s’exécuter. Consultez
[les politiques d’échec en Go](https://go.durable-workflow.com/sdk/workflow/#ParallelFailurePolicy).

## Attendre le premier terminé {#selection}

Chaque exemple expédie une commande mais abandonne au bout d’une heure :
l’activité d’expédition est mise en concurrence avec un temporisateur. Si le
temporisateur gagne, le workflow annule l’activité.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package shipping

import (
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

var Ship = dw.Activity[string, string]("shipping.ship")

func shipWithDeadline(ctx workflow.Context, orderID string) (string, error) {
	shipment, err := workflow.PrepareActivity(Ship, orderID)
	if err != nil {
		return "", err
	}
	deadline := workflow.PrepareTimer(time.Hour)
	selection, err := workflow.Select(ctx, shipment, deadline)
	if err != nil {
		return "", err
	}
	if selection.Index() == 1 {
		if err := selection.CancelLosers(); err != nil {
			return "", err
		}
		return "timed out", nil
	}
	return shipment.Get(ctx)
}
```

`Index()` est la position du gagnant. Lisez le résultat du gagnant avec son
propre `Get`. `CancelLosers()` annule une activité ou un temporisateur perdant.
Consultez [la sélection en Go](../polyglot/go.md#selection).

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class ShipWithDeadlineWorkflow
{
    #[Workflow('shipping.ship-with-deadline')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        $selected = $context->select([
            'shipped' => fn () => $context->activity('shipping.ship', [$orderId]),
            'deadline' => fn () => $context->sleep(3600),
        ]);

        if ($selected->key === 'deadline') {
            $selected->handles['shipped']->cancel();

            return 'timed out';
        }

        return $selected->result();
    }
}
```

`select()` renvoie un `SelectionResult` avec la clé du gagnant, son résultat ou
son échec, et un handle par membre. Appelez `await()` sur le handle d’un
perdant pour l’attendre, ou `cancel()` pour l’annuler.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="shipping.ship-with-deadline")
class ShipWithDeadline:
    def run(self, ctx, order_id):
        selected = yield ctx.select({
            "shipped": ctx.schedule_activity("shipping.ship", [order_id]),
            "deadline": ctx.start_timer(3600),
        })
        if selected.key == "deadline":
            yield selected.handles["shipped"].cancel()
            return "timed out"
        return selected.result()
```

`yield handle.await_result()` attend un perdant, et `yield handle.cancel()`
l’annule.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, ParallelOperation, ParallelResult, SelectionKey, Value, Worker};
use std::time::Duration;

pub fn register(worker: &mut Worker) {
    worker.register_workflow("shipping.ship-with-deadline", |ctx, input| async move {
        let order_id = input.get(0).cloned().unwrap_or_default();
        let selected = ctx
            .select_keyed(vec![
                ("shipped", ParallelOperation::activity("shipping.ship", json!([order_id]))),
                ("deadline", ParallelOperation::timer(Duration::from_secs(3600))),
            ])
            .await?;
        if selected.key == SelectionKey::Name("deadline".to_string()) {
            if let Some(shipment) = selected.handle(&SelectionKey::Name("shipped".to_string())) {
                shipment.cancel().await?;
            }
            return Ok(json!("timed out"));
        }
        match selected.into_result()? {
            ParallelResult::Activity(tracking) => Ok(tracking),
            _ => Ok(Value::Null),
        }
    });
}
```

`handle.await_result()` attend un perdant, et `handle.cancel()` l’annule.
Consultez [la sélection en Rust](https://rust.durable-workflow.com/durable_workflow/guide/parallel/index.html#the-first-of-two).

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="ship-with-deadline.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const ship = defineActivity<[orderId: string], string>('shipping.ship');

export const shipWithDeadline = defineWorkflow('shipping.ship-with-deadline', async (ctx, orderId: string) => {
  const selection = await ctx.race({ shipped: ctx.activity(ship, orderId), deadline: ctx.sleep(3_600) });
  if (selection.key === 'deadline') {
    await selection.cancelLosers();
    return 'timed out';
  }
  return String(selection.value);
});
```

`ctx.race()` se résout avec le premier membre qui se termine. `ctx.any()` se
résout avec le premier qui réussit, en attendant l’autre membre quand le
gagnant enregistré a échoué. Tous deux vérifient la paire par rapport à la
liste du Server avant d’envoyer quoi que ce soit.

</TabItem>
</Tabs>

### Paires acceptées par le Server {#selection-pairs}

Le Server accepte neuf paires, dans un ordre ou dans l’autre. Un groupe
d’enfants est un groupe parallèle de workflows enfants utilisé comme un seul
membre.

| Paire | Go | PHP et Python | Rust | TypeScript |
| --- | --- | --- | --- | --- |
| Activité et temporisateur | Oui | Oui | Oui | Oui |
| Enfant et signal | Oui | Non fourni | Oui | Oui |
| Enfant et condition | Oui | Oui | Oui | Oui |
| Groupe d’enfants et signal | Oui | Non fourni | Oui | Non fourni |
| Groupe d’enfants et condition | Oui | Oui | Oui | Non fourni |
| Deux signaux de noms différents | Oui | Non fourni | Oui | Oui |
| Enfant et temporisateur | Oui | Oui | Oui | Oui |
| Groupe d’enfants et temporisateur | Oui | Oui | Oui | Non fourni |
| Temporisateur et condition | Oui | Oui | Oui | Oui |

Les SDK PHP et Python n’ont pas de membre d’attente de signal ; attendez
plutôt une condition sur l’état du signal. Les membres TypeScript sont des
appels durables uniques : ce SDK ne peut donc pas utiliser de groupe
d’enfants. Go et TypeScript refusent une paire non listée avant que quoi que ce
soit ne démarre. PHP, Python et Rust laissent la vérification au Server, qui
refuse la complétion.

Un enfant, un groupe d’enfants ou une attente de signal perdant continue de
s’exécuter : l’enfant selon sa politique de clôture du parent, et l’attente de
signal jusqu’à ce qu’une attente ultérieure du même signal reçoive le signal
suivant.

**Seuls une activité ou un temporisateur perdants peuvent être annulés séparément.** Pour un
enfant, un groupe d’enfants ou une attente de signal, l’appel d’annulation des
exemples échoue et rien n’est envoyé. En Python et TypeScript, cela
fait échouer la tâche de workflow, même si le workflow intercepte l’erreur, et l’exécution attend un code corrigé. Dans un gestionnaire de mise à jour, seule cette mise à jour échoue. Pour
arrêter un enfant ou un groupe d’enfants en PHP, Python, Rust et TypeScript, exécutez la course
dans une [portée](./cancel-and-terminate.md#cancellation-scopes) et annulez la portée. En Python et Rust, attendez ensuite le handle du
perdant.

Pour une approbation avec une échéance, vous n’avez pas besoin d’une course. Donnez à la condition
une [limite de temps](./condition-waits.md#wait-with-a-time-limit).

### Perdants à la clôture de l’exécution {#selection-losers-at-close}

Quand le code de workflow se termine, échoue ou continue sous une nouvelle
exécution alors qu’une activité ou un temporisateur perdant est encore ouvert,
le Server l’annule dans la même transaction, avant l’événement terminal :
l’activité avec `ActivityCancelled` et `cancellation_reason: run_closed`, le
temporisateur avec `TimerCancelled`. Rien n’est ajouté après l’événement
terminal, un résultat tardif de l’activité annulée est refusé, et la relecture
ignore ces annulations parce que le workflow ne les a jamais vues. Si le
workflow a besoin de l’effet d’un perdant, attendez ce perdant avant que le
workflow ne retourne.

Une activité planifiée avec la politique d’annulation `abandon` ne continue de
s’exécuter que lorsque l’exécution se clôture après une demande d’annulation ;
à toute autre clôture, le Server l’annule aussi. Les workflows enfants ouverts
suivent leur
[politique de clôture du parent](./child-workflows.md#parent-close-policy).

## Borner une large répartition {#bounded-fan-out}

Aucun SDK ne dispose d’un utilitaire qui limite le nombre d’appels d’un groupe
exécutés simultanément. Pour traiter de nombreux éléments, démarrez un groupe
de quelques centaines d’appels, attendez-le, puis démarrez le groupe suivant,
ou déplacez chaque lot dans un
[workflow enfant](./child-workflows.md#fan-out-cost). Gardez chaque groupe dans
les limites d’activités, d’enfants et de temporisateurs en attente, et utilisez
[Continuer dans une nouvelle exécution](./continue-as-new.md) quand
l’historique devient long.
