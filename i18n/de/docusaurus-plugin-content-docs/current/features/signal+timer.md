---
sidebar_position: 5
title: Signal + Timer
description: Warten Sie auf dem Durable Workflow Server mit einer Frist auf ein Signal oder eine Bedingung, und sehen Sie, welche Eingabe gewinnt, wenn Signal und Timer gegeneinander antreten, in Go, PHP, Python, Rust und TypeScript.
tags:
  - signals
  - timers
  - human-in-the-loop
keywords:
  - Signal mit Timeout
  - Warten mit Frist
  - Freigabe-Timeout
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Signal + Timer {#signal-timer}

Ein Workflow wartet oft auf eine Eingabe von außen, etwa eine Freigabe, muss
aber weitermachen, wenn sie nicht rechtzeitig eintrifft. Eine Wartezeit mit
Frist endet auf eine von zwei Arten: Entweder trifft die Eingabe zuerst ein,
oder die Frist läuft zuerst ab. Der Workflow-Code erhält einen Wert, der angibt,
was davon eingetreten ist, und ein Replay erhält immer dieselbe Antwort.

## Was der Server aufzeichnet {#what-the-server-records}

Eine Wartezeit mit Frist ist ein einzelner Workflow-Befehl, den der Server als
zwei verknüpfte Fakten aufzeichnet:

- einen Wartedatensatz und ein Öffnungsereignis: `SignalWaitOpened` für eine
  Wartezeit auf ein benanntes Signal oder `ConditionWaitOpened` für eine
  Wartezeit auf ein Prädikat, jeweils mit dem Bedingungsschlüssel und dem
  Timeout in Sekunden;
- einen Timer der Art `signal_timeout` oder `condition_timeout` mit einem
  `TimerScheduled`-Ereignis und einem Fälligkeitszeitpunkt.

Die Wartezeit wird dann genau einmal aufgelöst:

| Ergebnis | Historie |
| --- | --- |
| Das Signal trifft vor der Frist ein, oder das Prädikat wird vor der Frist wahr. | `SignalApplied` bzw. `ConditionWaitSatisfied`. Der Server bricht den Timer ab und zeichnet `TimerCancelled` auf. |
| Die Frist läuft zuerst ab. | `TimerFired`, bei einer Bedingungswartezeit danach `ConditionWaitTimedOut`. |

:::caution Lassen Sie einen Worker laufen, solange ein Wartezustand eine Frist hat

Läuft vom Eintreffen eines Signals oder Updates bis zum Ablauf der Frist kein
Worker, nimmt der Workflow den Timeout-Zweig, obwohl das Signal oder Update
rechtzeitig kam. Bis das im Server behoben ist, wählen Sie Fristen, die länger
sind als ein möglicher Ausfall Ihrer Worker.

:::

Ein Signal, das nach der Frist eintrifft, wird trotzdem angenommen und
aufgezeichnet, wie unter [Signale](./signals.md#what-the-server-records-and-refuses)
beschrieben. Es ändert das aufgezeichnete Ergebnis nicht. Der Workflow-Code
kann es bei einer späteren Wartezeit lesen.

Timeouts sind ganze Sekunden. Eine Frist übersteht Neustarts von Workern und
des Servers, weil sie eine dauerhafte Timer-Zeile ist; siehe
[Timer](./timers.md).

## Welche Eingabe gewinnt {#which-input-wins}

Der Server ordnet Eingaben nach ihrer Position in der Historie, nicht danach,
wann ein Worker sie zufällig auswertet:

- Ein Signal, das vor dem `TimerFired`-Ereignis der Wartezeit aufgezeichnet
  wurde, kann die Wartezeit erfüllen, auch wenn der Worker es erst anwendet,
  nachdem der Timer ausgelöst hat.
- Ein Signal, das nach `TimerFired` aufgezeichnet wurde, kann diese Wartezeit
  nicht erfüllen.
- Wenn mehrere Eingaben das Prädikat erfüllen könnten, gewinnt die erste in
  der Historie.

Diese Reihenfolge erfordert Native Server 3.27.0 oder neuer mit aktiviertem
geordnetem Warte-Authoring sowie PHP SDK 3.29.0, Python SDK 2.23.1 oder Rust
SDK 4.24.0 oder neuer. Auf einem selbst gehosteten Server ist das geordnete
Warte-Authoring zunächst deaktiviert. Das Runbook für die Einführung und die
Update-Regeln beschreibt
[Reihenfolge bei Bedingungen mit Zeitlimit](../polyglot/workflow-signals.md#timed-condition-order).

## 24 Stunden auf eine Freigabe warten {#wait-for-approval-for-24-hours}

Jedes Beispiel wartet bis zu 24 Stunden auf ein Signal `approve` und gibt ein
anderes Ergebnis zurück, wenn die Frist zuerst abläuft.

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
mit einem `Timeout`, und lassen Sie den Signal-Handler den Zustand ändern, den
das Prädikat liest. `AwaitCondition` gibt `false` zurück, wenn die Frist
gewinnt. Ein `Timeout` sind ganze Sekunden. Siehe
[Signale](../polyglot/go.md#signals) im Go-SDK-Leitfaden.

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

`waitCondition()` gibt `false` zurück, wenn die Frist gewinnt. Das Timeout
nimmt Sekunden, eine Dauerangabe wie `'24 hours'` oder ein `DateInterval`
entgegen. Siehe [Dauerangaben](../polyglot/php.md#durations) im
PHP-SDK-Leitfaden.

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

`ctx.wait_condition()` liefert `False`, wenn die Frist gewinnt. Das Timeout
wird in Sekunden angegeben. Siehe
[Uhr für Bedingungswartevorgänge](../polyglot/python.md#condition-wait-clock)
im Python-SDK-Leitfaden.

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
            Some(arguments) => Ok(json!(format!("{order_id} approved by {}", arguments[0]))),
            None => Ok(json!(format!("{order_id} timed out"))),
        }
    });
    worker.declare_workflow_signals("orders.approval", &["approve"])
}
```

`next_signal(...).timeout(...)` gibt `None` zurück, wenn die Frist gewinnt.
Für ein Prädikat gibt `wait_condition!(ctx, "key", timeout: ..., predicate)`
den Wert `ConditionWaitResult::TimedOut` zurück. Siehe
[Fristen für Bedingungswarteoperationen](../polyglot/rust.md#condition-wait-deadlines)
im Rust-SDK-Leitfaden.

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

`ctx.waitForSignal()` mit einem `timeout` wird zu `null` aufgelöst, wenn die
Frist gewinnt. `ctx.condition(key, predicate, { timeout })` wird zu `false`
aufgelöst. Beide Timeouts sind ganze Sekunden. Siehe
[Timer](../polyglot/typescript.md#timers) im TypeScript-SDK-Leitfaden.

</TabItem>
</Tabs>

## Eine Wartezeit wählen {#choose-a-wait}

| Warten auf | Verwenden Sie |
| --- | --- |
| Ein benanntes Signal | Go `AwaitCondition` mit einem Signal-Handler, PHP `waitCondition()` über `signals()`, Python `wait_condition()`, Rust `next_signal(...).timeout(...)`, TypeScript `waitForSignal(..., { timeout })` |
| Zustand, den mehrere Signale oder Updates ändern | Eine Bedingungswartezeit mit Timeout in jedem SDK; siehe [Auf Bedingungen warten](./condition-waits.md) |
| Ein Signal, einen Timer, eine Aktivität oder einen Kind-Workflow, je nachdem, was zuerst fertig wird | Auswahl des ersten Abschlusses; die Paare jedes SDK nennt der [Fähigkeitsindex](../capabilities.md) |

Geben Sie jeder Bedingungswartezeit einen stabilen Schlüssel, etwa
`order-approved`. Ein Replay prüft den Schlüssel gegen die Historie, daher kann
ein späteres Deployment denselben Schritt nicht für ein anderes Prädikat
wiederverwenden. Ändern Sie den Schlüssel oder seine Revision, wenn sich die
Bedeutung des Prädikats ändert; siehe [Versionierung](./versioning.md).
