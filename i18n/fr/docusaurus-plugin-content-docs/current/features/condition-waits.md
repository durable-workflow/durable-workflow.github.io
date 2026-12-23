---
sidebar_position: 6
title: Attendre une condition
description: Faire attendre un workflow jusqu’à ce que quelque chose soit vrai, comme une approbation, avec ou sans limite de temps, en Go, PHP, Python, Rust et TypeScript.
tags:
  - waits
  - signals
  - timers
  - human-in-the-loop
keywords:
  - attente de condition
  - signal avec délai d’expiration
  - délai d’approbation
  - attente avec échéance
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Attendre une condition {#condition-waits}

Un workflow attend souvent quelque chose de l’extérieur, comme une approbation.
Tant qu’elle dure, l’attente ne coûte rien : aucun worker n’est occupé, et elle
survit aux redémarrages des workers et du Server.

Vous donnez à l’attente une condition, qui vérifie en général ce que les
[signaux](./signals.md) et les [mises à jour](./updates.md) ont modifié. Le
workflow continue quand la condition est vraie ou quand la limite de temps est
écoulée. Le résultat indique lequel des deux s’est produit.

## Attendre une approbation pendant 24 heures {#wait-with-a-time-limit}

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"errors"
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct{ ID string }

type Approval struct{ By string }

type approvedByKey struct{}

var (
	ApproveOrder = dw.Workflow[Order, string]("orders.approval")
	Approve      = dw.Signal[Approval]("approve")
)

func Register(registry *worker.Registry) error {
	return errors.Join(
		worker.RegisterWorkflow(registry, ApproveOrder, func(ctx workflow.Context, order Order) (string, error) {
			approvedBy := new(string)
			ctx = workflow.WithValue(ctx, approvedByKey{}, approvedBy)
			approved, err := workflow.AwaitCondition(ctx, workflow.ConditionOptions{
				Key: "order-approved", Revision: "v1", Timeout: 24 * time.Hour,
			}, func() bool { return *approvedBy != "" })
			if err != nil {
				return "", err
			}
			if !approved {
				return order.ID + " timed out", nil
			}
			return order.ID + " approved by " + *approvedBy, nil
		}),
		// The handler runs inside AwaitCondition, with the workflow's values.
		worker.RegisterSignal(registry, ApproveOrder, Approve, func(ctx workflow.Context, input Approval) error {
			*ctx.Value(approvedByKey{}).(*string) = input.By
			return nil
		}),
	)
}
```

`workflow.AwaitSignal` n’a pas d’échéance. Utilisez `workflow.AwaitCondition`
avec un `Timeout`, et laissez le gestionnaire du signal modifier l’état que lit
le prédicat. `AwaitCondition` renvoie `false` quand l’échéance arrive en
premier. Un `Timeout` s’exprime en secondes entières. Consultez
[Signaux](https://go.durable-workflow.com/sdk/workflow/#AwaitSignal) dans la
documentation Go.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Signal;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class OrderApprovalWorkflow
{
    #[Workflow('orders.approval')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        $approved = $context->waitCondition(
            static fn (): bool => $context->signals('approve') !== [],
            key: 'order-approved',
            timeout: '24 hours',
        );
        if (!$approved) {
            return "{$orderId} timed out";
        }
        [$approvedBy] = $context->signals('approve')[0];

        return "{$orderId} approved by {$approvedBy}";
    }

    #[Signal('approve')]
    public function approve(string $approvedBy): void
    {
    }
}
```

`waitCondition()` renvoie `false` quand l’échéance arrive en premier. Le délai
accepte des secondes, une chaîne de durée comme `'24 hours'` ou un
`DateInterval`. Consultez
[Durées](https://php.durable-workflow.com/build/workflows-activities/#durations)
dans la documentation PHP.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="orders.approval")
class OrderApproval:
    def __init__(self) -> None:
        self.approved_by: str | None = None

    @workflow.signal("approve")
    def approve(self, approved_by: str) -> None:
        self.approved_by = approved_by

    def run(self, ctx: workflow.WorkflowContext, order_id: str):
        approved = yield ctx.wait_condition(
            lambda: self.approved_by is not None, key="order-approved", timeout=24 * 3600,
        )
        if not approved:
            return f"{order_id} timed out"
        return f"{order_id} approved by {self.approved_by}"
```

`ctx.wait_condition()` donne `False` quand l’échéance arrive en premier. Le
délai est en secondes. Consultez [Attentes de
conditions](https://python.durable-workflow.com/guides/workflows/#the-time) dans la documentation du SDK
Python.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Worker};
use std::time::Duration;

fn register(worker: &mut Worker) -> durable_workflow::Result<()> {
    worker.register_workflow("orders.approval", |ctx, input| async move {
        let order_id = input[0].as_str().unwrap_or_default().to_owned();
        let approval = ctx
            .next_signal("approve")
            .timeout(Duration::from_secs(24 * 3600))
            .await?;
        match approval {
            Some(arguments) => {
                let approved_by = arguments[0].as_str().unwrap_or_default();
                Ok(json!(format!("{order_id} approved by {approved_by}")))
            }
            None => Ok(json!(format!("{order_id} timed out"))),
        }
    });
    worker.declare_workflow_signals("orders.approval", &["approve"])
}
```

`next_signal(...).timeout(...)` renvoie `None` quand l’échéance arrive en
premier. Pour un prédicat,
`wait_condition!(ctx, "key", timeout: ..., predicate)` renvoie
`ConditionWaitResult::TimedOut`. Consultez [Échéances des attentes de
condition](https://rust.durable-workflow.com/durable_workflow/struct.WorkflowContext.html#method.wait_condition)
dans la documentation Rust.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="signal-timer.ts"
import { defineSignal, defineWorkflow } from '@durable-workflow/sdk/workflow';

export const approve = defineSignal<[approvedBy: string]>('approve');

export const orderApproval = defineWorkflow(
  'orders.approval',
  async (ctx, orderId: string) => {
    const approval = await ctx.waitForSignal(approve, { timeout: 24 * 60 * 60 });
    if (approval === null) {
      return `${orderId} timed out`;
    }
    return `${orderId} approved by ${approval[0]}`;
  },
  { signals: [approve] },
);
```

`ctx.waitForSignal()` avec un `timeout` donne `null` quand l’échéance arrive en
premier. `ctx.condition(key, predicate, { timeout })` donne `false`. Les deux
délais sont en secondes entières. Consultez [`ctx.condition()`](https://typescript.durable-workflow.com/api/sdk/workflow/WorkflowContext/#condition) dans la référence de l’API TypeScript.

</TabItem>
</Tabs>

Omettez la limite de temps pour attendre aussi longtemps qu’il le faut. Les
limites de temps sont en secondes entières.

## Qui l’emporte quand les deux se produisent {#which-input-wins}

C’est la première entrée de l’historique qui compte :

- Un signal ou une mise à jour qui a atteint le Server avant la limite de temps
  l’emporte, même si aucun worker ne tournait à ce moment-là. L’attente reste
  alors ouverte au-delà de sa limite, jusqu’au retour d’un worker.
  Cela vaut à partir de Server 3.75.1.
- Un signal qui arrive plus tard ne change pas le résultat. Le Server
  l’enregistre quand même, et le workflow peut le lire lors d’une attente
  ultérieure.

Un signal qui ne rend pas la condition vraie ne prolonge pas la limite de temps.

## Règles pour la condition {#predicate-rules}

- Ne lisez que l’état du workflow lui-même : son entrée, ses signaux, ses mises
  à jour et les résultats de ses étapes.
- N’y démarrez aucune étape, et n’y lisez ni l’horloge, ni des valeurs
  aléatoires, ni quoi que ce soit d’extérieur au workflow.
- Donnez à chaque attente sa propre clé, comme `order-approved`. Quand vous
  modifiez le sens d’une condition, utilisez une nouvelle clé derrière
  `patched()`. Consultez [Modifier un workflow pendant que des exécutions sont
  ouvertes](./versioning.md).

## Attendre autre chose {#choose-a-wait}

| Attendre | Utilisez |
| --- | --- |
| Un signal, quel que soit son contenu | [Signaux](./signals.md) |
| Une certaine durée | [Temporisateurs](./timers.md) |
| La première de plusieurs étapes, comme une activité ou un temporisateur | [Attendre le premier terminé](./concurrency.md#selection) |
| Quelque chose qu’il faut redemander sans cesse | [Interroger un système externe](../polyglot/polling-patterns.md) |

Dans l’historique, l’attente apparaît comme `ConditionWaitOpened` avec un
temporisateur, puis `ConditionWaitSatisfied`, ou `TimerFired` et
`ConditionWaitTimedOut`.
