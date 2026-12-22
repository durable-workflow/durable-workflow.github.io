---
sidebar_position: 6
title: Auf Bedingungen warten
description: Warten Sie, bis ein Prädikat über den Workflow-Zustand erfüllt ist, mit optionalem dauerhaftem Timeout, im Go-, PHP-, Python-, Rust- und TypeScript-SDK, und erfahren Sie, wie der Durable Workflow Server das Warten aufzeichnet.
tags:
  - waits
  - signals
  - timers
keywords:
  - Bedingungswartevorgang
  - auf Bedingung warten
  - Timeout für Bedingungswartevorgang
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Auf Bedingungen warten {#condition-waits}

Ein Bedingungswartevorgang pausiert einen Workflow, bis ein Prädikat über
seinen eigenen Zustand erfüllt ist. Signal- und Update-Handler ändern diesen
Zustand, und der Workflow fährt fort, sobald das Prädikat wahr ist oder ein
optionales Timeout verstreicht. Verwenden Sie ihn, wenn der Fortschritt vom
Workflow-Zustand abhängt und nicht von einer bestimmten Nachricht. Wie Sie auf
das nächste Signal eines Namens warten, beschreibt [Signale](./signals.md).

## Was der Server aufzeichnet {#what-the-server-records}

Der Server führt das Prädikat niemals aus. Der Worker wertet es bei jedem
Workflow-Task aus, und der Server zeichnet das Warten auf, damit es
Worker-Neustarts übersteht:

- Ist das Prädikat falsch, gibt der Worker einen Befehl
  `open_condition_wait` zurück. Er enthält einen `condition_key` und einen
  Fingerabdruck des Prädikats, jeweils höchstens 191 Zeichen lang, sowie ein
  optionales `timeout_seconds`. Der Server zeichnet `ConditionWaitOpened` auf.
- Ein Timeout muss eine nicht negative ganze Anzahl von Sekunden sein;
  andernfalls lehnt der Server den gesamten Abschluss ab. Mit einem Timeout
  plant der Server zusätzlich einen Timer für das Bedingungs-Timeout. Null löst
  sofort aus, und ohne Timeout hat das Warten keine Frist.
- Ein Signal oder Update, das der Lauf anwendet, löst den offenen
  Wartevorgang auf, bricht seinen Timer ab und gibt dem Lauf einen neuen
  Workflow-Task, bei dem der Worker das Prädikat erneut auswertet. Löst der
  Timer zuerst aus, wird der Wartevorgang als abgelaufen aufgelöst, und der
  Workflow fährt mit `false` fort.
- Ist das Prädikat nach einem Aufwecken weiterhin falsch, öffnet der Worker
  den Wartevorgang erneut unter derselben Vorkommens-ID, und zwar nur mit der
  Zeit, die bis zur ersten Frist verbleibt, sodass unabhängige Signale sie nie
  verlängern. Ein wiederholtes Öffnen eines Vorkommens, das noch offen ist,
  zeichnet nichts Neues auf.

Beim Replay ordnet der Worker jeden Wartevorgang anhand seines Schlüssels und
Fingerabdrucks zu. Ändern Sie den Fingerabdruck, wann immer sich die Bedeutung
des Prädikats ändert, damit das Replay eines älteren Laufs das neue Prädikat
ablehnt, statt einen anderen Zweig zu nehmen.

## Auf eine Bedingung warten {#wait-for-a-condition}

Jedes Beispiel wartet bis zu einer Stunde auf ein Signal `orders.approve` und
gibt dann zurück, ob die Bestellung genehmigt wurde.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package approvals

import (
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID string
}

type Approval struct {
	By string
}

var (
	AwaitApproval = dw.Workflow[Order, string]("orders.await-approval")
	Approve       = dw.Signal[Approval]("orders.approve")
)

type approvalKey struct{}

func awaitApproval(ctx workflow.Context, order Order) (string, error) {
	approvedBy := ""
	ctx = workflow.WithValue(ctx, approvalKey{}, &approvedBy)
	approved, err := workflow.AwaitCondition(ctx, workflow.ConditionOptions{
		Key: "orders.approved", Revision: "r1", Timeout: time.Hour,
	}, func() bool { return approvedBy != "" })
	if err != nil {
		return "", err
	}
	if !approved {
		return order.ID + " timed out", nil
	}
	return order.ID + " approved by " + approvedBy, nil
}

func applyApproval(ctx workflow.Context, input Approval) error {
	*ctx.Value(approvalKey{}).(*string) = input.By
	return nil
}

func Register(registry *worker.Registry) error {
	if err := worker.RegisterWorkflow(registry, AwaitApproval, awaitApproval); err != nil {
		return err
	}
	return worker.RegisterSignal(registry, AwaitApproval, Approve, applyApproval)
}
```

`ConditionOptions` benötigt einen `Key` und eine `Revision`; ändern Sie die
Revision, wenn sich die Bedeutung des Prädikats ändert. Das Timeout ist eine
ganze Anzahl von Sekunden.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Signal;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class AwaitApprovalWorkflow
{
    #[Workflow('orders.await-approval')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        $approved = $context->waitCondition(
            static fn (): bool => $context->signals('orders.approve') !== [],
            key: 'orders.approved',
            timeout: '1 hour',
        );

        return $approved ? "{$orderId} approved" : "{$orderId} timed out";
    }

    #[Signal('orders.approve')]
    public function approve(): void
    {
        // Declares the signal; run() reads the recorded signals.
    }
}
```

Das SDK bildet den Fingerabdruck aus dem Quelltext des Prädikats, sodass eine
Änderung der Closure den Fingerabdruck ändert.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="orders.await-approval")
class AwaitApproval:
    def __init__(self) -> None:
        self.approved_by = None

    @workflow.signal("orders.approve")
    def approve(self, by: str) -> None:
        self.approved_by = by

    def run(self, ctx, order_id):
        approved = yield ctx.wait_condition(
            lambda: self.approved_by is not None,
            key="orders.approved",
            timeout=3600,
        )
        if not approved:
            return f"{order_id} timed out"
        return f"{order_id} approved by {self.approved_by}"
```

Das SDK bildet den Fingerabdruck aus dem Modul, dem qualifizierten Namen und
dem Quelltext des Prädikats, sodass eine Änderung des Lambdas den
Fingerabdruck ändert.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, wait_condition, ConditionWaitResult, Worker};
use std::time::Duration;

pub fn register(worker: &mut Worker) -> durable_workflow::Result<()> {
    worker.register_workflow("orders.await-approval", |ctx, _input| async move {
        let signals = ctx.clone();
        let outcome = wait_condition!(
            ctx,
            "orders.approved",
            timeout: Duration::from_secs(3600),
            move || Ok(!signals.signals("orders.approve")?.is_empty()),
        )
        .await?;
        Ok(json!(match outcome {
            ConditionWaitResult::Satisfied => "approved",
            ConditionWaitResult::TimedOut => "timed out",
        }))
    });
    worker.declare_workflow_signals("orders.await-approval", &["orders.approve"])
}
```

`wait_condition!` bildet den Fingerabdruck aus dem Modulpfad der Aufrufstelle
und den Tokens des Prädikats. Um die Identität über Modulverschiebungen hinweg
stabil zu halten, übergeben Sie `ConditionWaitOptions::new(key, identity)` an
`ctx.wait_condition()` und ändern die Identität, wenn sich das Prädikat ändert.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="await-approval.ts"
import { defineSignal, defineWorkflow } from '@durable-workflow/sdk/workflow';

export const approve = defineSignal<[by: string]>('orders.approve');

export const awaitApproval = defineWorkflow(
  'orders.await-approval',
  async (ctx, orderId: string) => {
    let approvedBy: string | null = null;
    ctx.setSignalHandler(approve, (by) => {
      approvedBy = by;
    });
    const approved = await ctx.condition('orders.approved', () => approvedBy !== null, { timeout: 3600 });
    return approved ? `${orderId} approved by ${approvedBy}` : `${orderId} timed out`;
  },
  { signals: [approve] },
);
```

Der Schlüssel identifiziert den Wartevorgang, niemals den Quelltext des
Prädikats. Übergeben Sie eine neue Option `revision`, wenn sich die Bedeutung
des Prädikats ändert.

</TabItem>
</Tabs>

## Regeln für Prädikate {#predicate-rules}

- Lesen Sie nur Workflow-Zustand, der aus dauerhaften Eingaben stammt:
  Argumente, Signale, Updates sowie die Ergebnisse von Aktivitäten und
  Kind-Workflows.
- Rufen Sie aus einem Prädikat keine Aktivitäten, Timer oder anderen
  dauerhaften Operationen auf, und lesen Sie darin weder die Uhr noch
  Zufallswerte oder externen Zustand.
- Geben Sie jedem logischen Wartevorgang einen eigenen stabilen Schlüssel. Zwei
  Wartevorgänge können sich einen Schlüssel teilen, aber ein eindeutiger
  Schlüssel macht Historie und Waterline leichter lesbar.
- Rufen Sie Bedingungswartevorgänge nur aus Workflow-Code auf, niemals aus
  Aktivitäten.

Hat ein Wartezustand eine Frist, lassen Sie immer einen Worker laufen: Sonst
kann die Frist gewinnen, obwohl ein Signal oder Update rechtzeitig eintrifft.
Siehe [Signal + Timer](./signal+timer.md).

Ein Bedingungswartevorgang mit Timeout ist die Fristform eines
Signalwartevorgangs; siehe [Signal + Timer](./signal+timer.md). Wie Sie ein
Prädikat über eine Bereitstellung hinweg weiterentwickeln, beschreibt
[Versionierung](./versioning.md).
