---
title: Regrouper les révisions après une pause
description: Actualiser une entité après une période calme sur le Durable Workflow Server, en regroupant une rafale de signaux de changement en une seule activité, en Go, PHP, Python, Rust et TypeScript.
tags:
  - signals
  - timers
  - patterns
keywords:
  - anti-rebond de workflow
  - regrouper des signaux
  - période calme
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Regrouper les révisions après une pause {#debouncing-and-coalescing}

Une entité, comme une fiche client ou une entrée d’index de recherche, peut
changer de nombreuses fois en quelques secondes. L’actualiser après chaque
changement gaspille du travail. Ce modèle exécute un workflow de longue durée
par entité. Chaque changement est un signal qui porte le numéro de révision de
l’entité. Le workflow attend qu’aucun nouveau changement ne soit arrivé
pendant une période calme, puis actualise l’entité une seule fois, à la
dernière révision.

Le modèle ignore volontairement les révisions intermédiaires. Utilisez-le pour
une actualisation vers le dernier état. Les opérations qui doivent toutes
avoir lieu, comme des paiements individuels, nécessitent un flux qui traite
chaque demande.

## Ce que fournit le Server {#what-the-server-provides}

Le modèle repose sur quatre garanties du Server :

- Un signal est durable dès qu’il est accepté, et reste en attente pendant que
  le workflow exécute une activité. L’attente suivante le reçoit. Consultez
  [Signaux](./signals.md#acceptance-and-closure).
- Chaque attente de période calme est une attente de condition avec un
  temporisateur durable. L’ordre de l’historique décide si le signal ou le
  temporisateur est arrivé en premier, et la relecture obtient la même
  réponse. Consultez [Signal + temporisateur](./signal+timer.md#which-input-wins).
- Signal-with-start démarre le workflow de l’entité, ou réutilise son
  exécution ouverte, et enregistre le changement dans une seule transaction.
  Consultez [Admettre les changements avec signal-with-start](#admit-changes).
- Continue-as-new transfère à l’exécution suivante, dans l’ordre, les signaux
  reçus que l’exécution n’a pas appliqués. Consultez
  [Borner l’historique](#pending-input-and-continuation).

## Attendre une période calme {#quiet-window}

Chaque exemple attend une révision plus récente que celle appliquée. Il
attend ensuite qu’aucun nouveau signal `changed` n’arrive pendant une minute,
exécute l’activité `entities.apply-revision` avec la dernière révision, et
continue sous une nouvelle exécution après 50 actualisations.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package entities

import (
	"errors"
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Entity struct {
	ID      string
	Applied int64
	Pending int64
}

type Change struct{ Revision int64 }

type latestKey struct{}

var (
	RefreshEntity = dw.Workflow[Entity, dw.Unit]("entities.refresh")
	Changed       = dw.Signal[Change]("changed")
	ApplyRevision = dw.Activity[Entity, dw.Unit]("entities.apply-revision")
)

func Register(registry *worker.Registry) error {
	return errors.Join(
		worker.RegisterWorkflow(registry, RefreshEntity, func(ctx workflow.Context, entity Entity) (dw.Unit, error) {
			latest := &Change{Revision: max(entity.Applied, entity.Pending)}
			ctx = workflow.WithValue(ctx, latestKey{}, latest)
			for batch := 0; batch < 50; batch++ {
				// Wait for a revision newer than the one applied.
				_, err := workflow.AwaitCondition(ctx, workflow.ConditionOptions{Key: "first-change", Revision: "v1"},
					func() bool { return latest.Revision > entity.Applied })
				if err != nil {
					return dw.Unit{}, err
				}
				// Wait until no newer revision arrives for one minute.
				for {
					seen := latest.Revision
					changed, err := workflow.AwaitCondition(ctx,
						workflow.ConditionOptions{Key: "quiet-window", Revision: "v1", Timeout: time.Minute},
						func() bool { return latest.Revision != seen })
					if err != nil {
						return dw.Unit{}, err
					}
					if !changed {
						break
					}
				}
				entity.Applied = latest.Revision
				if _, err := workflow.CallActivity(ctx, ApplyRevision, entity); err != nil {
					return dw.Unit{}, err
				}
			}
			entity.Pending = latest.Revision
			return dw.Unit{}, workflow.ContinueAsNew(ctx, entity)
		}),
		worker.RegisterSignal(registry, RefreshEntity, Changed, func(ctx workflow.Context, change Change) error {
			latest := ctx.Value(latestKey{}).(*Change)
			latest.Revision = max(latest.Revision, change.Revision)
			return nil
		}),
	)
}
```

Le gestionnaire de signal s’exécute quand `AwaitCondition` applique un signal
en attente. Il conserve la révision la plus élevée dans une valeur que le
workflow a placée dans son contexte. Consultez
[Signaux](../polyglot/go.md#signals) dans le guide du SDK Go.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Signal;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class EntityRefreshWorkflow
{
    #[Workflow('entities.refresh')]
    public function run(WorkflowContext $context, string $entityId, int $applied = 0, int $pending = 0): void
    {
        $latest = static fn (): int => max([$pending, ...array_map(
            static fn (array $arguments): int => $arguments[0],
            $context->signals('changed'),
        )]);

        for ($batch = 0; $batch < 50; $batch++) {
            $context->waitCondition(
                static fn (): bool => $latest() > $applied,
                key: 'first-change',
            );
            // Wait until no new "changed" signal arrives for one minute.
            do {
                $seen = count($context->signals('changed'));
                $changed = $context->waitCondition(
                    static fn (): bool => count($context->signals('changed')) > $seen,
                    key: 'quiet-window',
                    timeout: 60,
                );
            } while ($changed);

            $applied = $latest();
            $context->activity('entities.apply-revision', [$entityId, $applied]);
        }

        $context->continueAsNew([$entityId, $applied, $latest()]);
    }

    #[Signal('changed')]
    public function changed(int $revision): void
    {
    }
}
```

Le code de workflow lit chaque signal `changed` appliqué avec
`$context->signals()`. `continueAsNew()` transmet la révision appliquée et la
dernière révision à l’exécution suivante. Consultez
[Durées](../polyglot/php.md#durations) dans le guide du SDK PHP pour les
valeurs de délai d’expiration.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="entities.refresh")
class EntityRefresh:
    def __init__(self) -> None:
        self.latest = 0
        self.changes = 0

    @workflow.signal("changed")
    def changed(self, revision: int) -> None:
        self.latest = max(self.latest, revision)
        self.changes += 1

    def run(self, ctx: workflow.WorkflowContext, entity_id: str, applied: int = 0, pending: int = 0):
        self.latest = max(self.latest, pending)
        for _ in range(50):
            yield ctx.wait_condition(lambda: self.latest > applied, key="first-change")
            # Wait until no new "changed" signal arrives for one minute.
            while True:
                seen = self.changes
                changed = yield ctx.wait_condition(
                    lambda: self.changes > seen, key="quiet-window", timeout=60,
                )
                if not changed:
                    break
            applied = self.latest
            yield ctx.schedule_activity("entities.apply-revision", [entity_id, applied])
        return ctx.continue_as_new(entity_id, applied, self.latest)
```

La méthode `@workflow.signal` compte les changements et conserve la révision
la plus élevée. Renvoyer `ctx.continue_as_new()` démarre l’exécution suivante
avec ces valeurs. Consultez
[Signaux, requêtes de lecture et mises à jour](../polyglot/python.md#signals-queries-and-updates)
dans le guide du SDK Python.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, wait_condition, Worker, WorkflowContext};
use std::time::Duration;

fn latest(ctx: &WorkflowContext, floor: u64) -> durable_workflow::Result<u64> {
    let revisions = ctx.signals("changed")?;
    Ok(revisions.iter().filter_map(|arguments| arguments[0].as_u64()).fold(floor, u64::max))
}

fn register(worker: &mut Worker) -> durable_workflow::Result<()> {
    worker.register_workflow("entities.refresh", |ctx, input| async move {
        let entity = input[0].as_str().unwrap_or_default().to_owned();
        let mut applied = input[1].as_u64().unwrap_or(0);
        let floor = input[2].as_u64().unwrap_or(applied);
        for _ in 0..50 {
            let first = ctx.clone();
            wait_condition!(ctx, "first-change", move || Ok(latest(&first, floor)? > applied)).await?;
            // Wait until no new "changed" signal arrives for one minute.
            loop {
                let seen = ctx.signals("changed")?.len();
                let quiet = ctx.clone();
                let outcome = wait_condition!(
                    ctx,
                    "quiet-window",
                    timeout: Duration::from_secs(60),
                    move || Ok(quiet.signals("changed")?.len() > seen),
                )
                .await?;
                if outcome.is_timed_out() {
                    break;
                }
            }
            applied = latest(&ctx, floor)?;
            ctx.activity("entities.apply-revision", json!([entity, applied])).await?;
        }
        let pending = latest(&ctx, floor)?;
        ctx.continue_as_new(json!([entity, applied, pending]))
    });
    worker.declare_workflow_signals("entities.refresh", &["changed"])
}
```

`ctx.signals()` renvoie les arguments de chaque signal `changed` appliqué ;
les prédicats peuvent donc les compter et les comparer. Consultez
[Échéances des attentes de condition](../polyglot/rust.md#condition-wait-deadlines)
dans le guide du SDK Rust.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="debounce.ts"
import { defineActivity, defineSignal, defineWorkflow } from '@durable-workflow/sdk/workflow';

export const changed = defineSignal<[revision: number]>('changed');
export const applyRevision = defineActivity<[entityId: string, revision: number], void>('entities.apply-revision');

export const refreshEntity = defineWorkflow(
  'entities.refresh',
  async (ctx, entityId: string, applied: number = 0, pending: number = 0) => {
    let latest = pending;
    let changes = 0;
    ctx.setSignalHandler(changed, (revision) => {
      latest = Math.max(latest, revision);
      changes += 1;
    });
    for (let batch = 0; batch < 50; batch++) {
      await ctx.condition('first-change', () => latest > applied);
      // Wait until no new "changed" signal arrives for one minute.
      for (;;) {
        const seen = changes;
        const changedAgain = await ctx.condition('quiet-window', () => changes > seen, { timeout: 60 });
        if (!changedAgain) {
          break;
        }
      }
      applied = latest;
      await ctx.activity(applyRevision, entityId, applied);
    }
    return ctx.continueAsNew([entityId, applied, latest]);
  },
  { signals: [changed] },
);
```

Le gestionnaire de signal compte les changements et conserve la révision la
plus élevée. `ctx.condition()` avec un `timeout` se résout en `false` quand la
période calme s’écoule. Consultez [Signaux](../polyglot/typescript.md#signals)
dans le guide du SDK TypeScript.

</TabItem>
</Tabs>

## Admettre les changements avec signal-with-start {#admit-changes}

Utilisez un identifiant de workflow stable par entité, comme
`refresh:customer-42`, et envoyez chaque changement avec signal-with-start. Le
Server démarre le workflow quand aucun n’est ouvert, ou enregistre le signal
sur l’exécution ouverte, dans une seule transaction. Dérivez l’identifiant de
requête de l’entité et de la révision, comme `refresh:customer-42:17`, afin
qu’un envoi réessayé n’enregistre le changement qu’une fois. Consultez
[Signal-with-start](../polyglot/workflow-signals.md#signal-with-start) pour
l’appel de chaque SDK.

Le reçu confirme que le Server a enregistré le changement. L’actualisation
elle-même a lieu plus tard, après la période calme.

## Borner l’historique {#pending-input-and-continuation}

Chaque changement ajoute de l’historique : un événement `SignalReceived` et un
événement `SignalApplied`, et chaque attente de période calme ajoute une
attente, un temporisateur et sa résolution. Une longue rafale fait grossir
l’historique avant la fin de toute période calme. Mesurez l’historique sous
une rafale représentative, et choisissez un seuil de continue-as-new qui garde
une marge. Le Server recommande de continuer sous une nouvelle exécution à
partir de 10 000 événements ou de 5 Mio d’historique ; consultez les
[limites structurelles](../constraints/structural-limits.md).

Quand une exécution continue sous une nouvelle exécution, les signaux reçus
qu’elle n’a pas appliqués passent à l’exécution suivante dans leur ordre
d’origine. Transmettez en arguments la révision appliquée et la révision la
plus élevée vue par l’exécution, comme le font les exemples, afin que
l’exécution suivante ne perde pas une révision déjà appliquée. Un signal
envoyé à un identifiant d’exécution précis reste sur cette exécution.
Consultez [Continue-As-New](./continue-as-new.md).

## Rendre l’actualisation idempotente {#idempotent-refresh}

Un identifiant de requête admet chaque changement une seule fois, mais une
activité peut s’exécuter plusieurs fois après une défaillance de worker ou une
nouvelle tentative. Donnez à l’actualisation sa propre clé d’idempotence dans
le système cible, par exemple l’entité et la révision. Consultez
[Idempotent ou déterministe](../constraints/idempotent-vs-deterministic.md).
