---
sidebar_position: 6
title: Auf eine Bedingung warten
description: Lassen Sie einen Workflow warten, bis etwas zutrifft, etwa eine Freigabe, mit oder ohne Zeitlimit, in Go, PHP, Python, Rust und TypeScript.
tags:
  - waits
  - signals
  - timers
  - human-in-the-loop
keywords:
  - auf eine Bedingung warten
  - Signal mit Timeout
  - Timeout für Freigaben
  - Warten mit Frist
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Auf eine Bedingung warten {#condition-waits}

Ein Workflow wartet oft auf etwas von außen, etwa auf eine Freigabe. Solange er
wartet, kostet das nichts: Kein Worker ist beschäftigt, und das Warten übersteht
Neustarts der Worker und des Servers.

Sie geben dem Warten eine Bedingung mit. Meist prüft sie, was
[Signale](./signals.md) und [Updates](./updates.md) geändert haben. Der Workflow
läuft weiter, wenn die Bedingung zutrifft oder das Zeitlimit abgelaufen ist. Das
Ergebnis sagt, was von beidem eingetreten ist.

## 24 Stunden auf eine Freigabe warten {#wait-with-a-time-limit}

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

`workflow.AwaitSignal` hat keine Frist. Verwenden Sie `workflow.AwaitCondition`
mit einem `Timeout` und lassen Sie den Signal-Handler den Zustand ändern, den
das Prädikat liest. `AwaitCondition` gibt `false` zurück, wenn die Frist zuerst
abläuft. Ein `Timeout` zählt in ganzen Sekunden. Siehe
[Signale](https://go.durable-workflow.com/sdk/workflow/#AwaitSignal) in der
Go-Dokumentation.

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

`waitCondition()` gibt `false` zurück, wenn die Frist zuerst abläuft. Der
Timeout nimmt Sekunden, einen Text wie `'24 hours'` oder ein `DateInterval`
entgegen. Siehe
[Dauerangaben](https://php.durable-workflow.com/build/workflows-activities/#durations)
in der PHP-Dokumentation.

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

`ctx.wait_condition()` liefert `False`, wenn die Frist zuerst abläuft. Der
Timeout ist in Sekunden angegeben. Siehe [Uhr für das Warten auf
Bedingungen](https://python.durable-workflow.com/guides/workflows/#the-time) in
der Dokumentation des Python SDK.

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

`next_signal(...).timeout(...)` gibt `None` zurück, wenn die Frist zuerst
abläuft. Für ein Prädikat gibt es
`wait_condition!(ctx, "key", timeout: ..., predicate)`; es liefert dann
`ConditionWaitResult::TimedOut`. Siehe [Fristen beim Warten auf
Bedingungen](https://rust.durable-workflow.com/durable_workflow/struct.WorkflowContext.html#method.wait_condition)
in der Rust-Dokumentation.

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

`ctx.waitForSignal()` mit einem `timeout` liefert `null`, wenn die Frist zuerst
abläuft. `ctx.condition(key, predicate, { timeout })` liefert `false`. Beide
Timeouts zählen in ganzen Sekunden. Siehe [`ctx.condition()`](https://typescript.durable-workflow.com/api/sdk/workflow/WorkflowContext/#condition) in der TypeScript-API-Referenz.

</TabItem>
</Tabs>

Lassen Sie das Zeitlimit weg, um so lange zu warten, wie es dauert. Zeitlimits
zählen in ganzen Sekunden.

## Was gilt, wenn beides eintritt {#which-input-wins}

Es zählt der erste Eintrag in der Historie:

- Ein Signal oder Update, das den Server vor Ablauf des Zeitlimits erreicht hat,
  gewinnt, auch wenn zu dieser Zeit kein Worker lief. Der Wartevorgang bleibt
  dann über sein Limit hinaus offen, bis wieder ein Worker da ist.
  Das gilt ab Server 3.75.1.
- Ein später eintreffendes Signal ändert das Ergebnis nicht. Der Server zeichnet
  es trotzdem auf, und der Workflow kann es bei einem späteren Warten lesen.

Ein Signal, das die Bedingung nicht erfüllt, verlängert das Zeitlimit nicht.

## Regeln für die Bedingung {#predicate-rules}

- Lesen Sie nur den eigenen Zustand des Workflows: seine Eingabe, Signale,
  Updates und die Ergebnisse seiner Schritte.
- Starten Sie darin keine Schritte, und lesen Sie weder die Uhr noch
  Zufallswerte noch sonst etwas außerhalb des Workflows.
- Geben Sie jedem Warten einen eigenen Schlüssel, etwa `order-approved`. Ändert
  sich die Bedeutung einer Bedingung, verwenden Sie einen neuen Schlüssel hinter
  `patched()`. Siehe [Einen Workflow ändern, während Läufe offen
  sind](./versioning.md).

## Auf anderes warten {#choose-a-wait}

| Warten auf | Verwenden Sie |
| --- | --- |
| Ein Signal, egal welchen Inhalts | [Signale](./signals.md) |
| Eine bestimmte Zeit | [Timer](./timers.md) |
| Den ersten von mehreren Schritten, etwa eine Aktivität oder einen Timer | [Auf den ersten Abschluss warten](./concurrency.md#selection) |
| Etwas, wonach Sie immer wieder fragen müssen | [Ein externes System abfragen](../polyglot/polling-patterns.md) |

In der Historie steht das Warten als `ConditionWaitOpened` mit einem Timer,
danach `ConditionWaitSatisfied` oder `TimerFired` und `ConditionWaitTimedOut`.
