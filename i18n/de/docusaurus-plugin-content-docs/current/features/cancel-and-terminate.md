---
sidebar_position: 12
title: Einen Workflow abbrechen
description: Halten Sie einen laufenden Workflow sofort an oder lassen Sie ihn zuerst aufräumen, und brechen Sie nur einen Teil davon ab, in Go, PHP, Python, Rust und TypeScript.
tags:
  - cancellation
  - cleanup
  - cancellation-scopes
keywords:
  - Workflow abbrechen
  - Workflow beenden
  - Abbruch anfordern
  - Abbruchbereich
  - Aufräumen
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Einen Workflow abbrechen {#cancel-and-terminate}

| Sie wollen | Verwenden Sie | Der Code des Workflows |
| --- | --- | --- |
| Ihn rückgängig machen lassen, was er getan hat, und dann anhalten | [Abbruch anfordern](#request-cancellation) | Bekommt einen Fehler und kann aufräumen |
| Ihn sofort anhalten | [Abbrechen oder beenden](#cancel-or-terminate) | Läuft nicht mehr |
| Einen Teil anhalten und weitermachen | [Einen Abbruchbereich](#cancellation-scopes) | Läuft nach dem Bereich weiter |

Eine Aktivität, die schon läuft, erfährt von alldem bei ihrem nächsten
[Heartbeat](./heartbeats.md). Was sie in einem anderen System getan hat, bleibt
bestehen.

## Abbruch anfordern {#request-cancellation}

| SDK | Anforderung vom Client |
| --- | --- |
| Go | `handle.RequestCancellation(ctx, client.CancellationOptions{Reason: "...", CleanupTimeout: 5 * time.Minute})` |
| PHP | `$client->workflowHandle($id)->requestCancellation('...', 300)` |
| Python | `await client.get_workflow_handle(id).request_cancellation(reason="...", cleanup_timeout_seconds=300)` |
| Rust | `client.request_workflow_cancellation(id, CooperativeCancellationOptions::new().reason("...").cleanup_timeout_seconds(300))` |
| TypeScript | `await client.handle(id).requestCancellation('...', { cleanupTimeoutSeconds: 300 })` |

Der Workflow bekommt die Anforderung als Fehler an dem Schritt, auf den er
gerade wartet. Fangen Sie den Fehler ab, räumen Sie auf und lösen Sie ihn erneut
aus. Jedes Beispiel gibt den reservierten Lagerbestand frei, wenn der Versand
abgebrochen wird:

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package shipping

import (
	"errors"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID string
}

var (
	ShipOrder    = dw.Activity[Order, string]("orders.ship")
	ReleaseStock = dw.Activity[Order, string]("inventory.release")
)

func shipOrder(ctx workflow.Context, order Order) (string, error) {
	result, err := workflow.CallActivity(ctx, ShipOrder, order)
	var cancelled *workflow.CancellationError
	if errors.As(err, &cancelled) {
		if _, cleanupErr := workflow.CallActivity(ctx, ReleaseStock, order); cleanupErr != nil {
			return "", cleanupErr
		}
		return "", err
	}
	return result, err
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Exception\WorkflowCancelled;
use DurableWorkflow\Worker\WorkflowContext;

final class ShipOrderWorkflow
{
    #[Workflow('orders.ship-order')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        try {
            return $context->activity('orders.ship', [$orderId]);
        } catch (WorkflowCancelled $request) {
            $context->cancellationShield(
                static fn () => $context->activity('inventory.release', [$orderId]),
            );

            throw $request;
        }
    }
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow
from durable_workflow.errors import WorkflowCancelled


@workflow.defn(name="orders.ship-order")
class ShipOrder:
    def run(self, ctx, order_id):
        try:
            return (yield ctx.schedule_activity("orders.ship", [order_id]))
        except WorkflowCancelled:
            with ctx.cancellation_shield():
                yield ctx.schedule_activity("inventory.release", [order_id])
            raise
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Error, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("orders.ship-order", |ctx, input| async move {
        let order_id = input.get(0).cloned().unwrap_or_default();
        match ctx.activity("orders.ship", json!([order_id.clone()])).await {
            Err(Error::CooperativeCancellationRequested(request)) => {
                let _shield = ctx.cancellation_shield()?;
                ctx.activity("inventory.release", json!([order_id])).await?;
                Err(Error::CooperativeCancellationRequested(request))
            }
            other => other,
        }
    });
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="ship-order.ts"
import { CancelledError, defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const ship = defineActivity<[orderId: string], string>('orders.ship');
const releaseStock = defineActivity<[orderId: string], string>('inventory.release');

export const shipOrder = defineWorkflow('orders.ship-order', async (ctx, orderId: string) => {
  try {
    return await ctx.activity(ship, orderId);
  } catch (error) {
    if (error instanceof CancelledError) {
      await ctx.activity(releaseStock, orderId);
    }
    throw error;
  }
});
```

</TabItem>
</Tabs>

Der Workflow endet dann als `cancelled`, egal was das Aufräumen zurückgibt.

**Schalten Sie es in den Workern ein.** Go- und TypeScript-Worker können das
immer. Die anderen brauchen eine Einstellung:

| SDK | Einstellung |
| --- | --- |
| PHP | `enableCooperativeCancellation: true` für den Worker. Betreiben Sie mindestens zwei Worker-Prozesse, denn ein Prozess bearbeitet immer nur einen Task. |
| Python | `capabilities=["cooperative_cancellation"]` für den Worker |
| Rust | `.cooperative_cancellation(true)` am Worker |

### Was beim Aufräumen möglich ist {#cleanup-steps}

- **Das Aufräumen hat ein Zeitlimit,** 10 Minuten, wenn Sie kein anderes setzen,
  höchstens eine Stunde. Danach beendet der Server den Workflow. Eine zweite
  Anforderung verlängert die Zeit nicht.
- **Möglich sind** Aktivitäten, lokale Aktivitäten, Timer, Seiteneffekte, Memos,
  Suchattribute, Versionsmarker und Signale an andere Workflows.
- **Nicht möglich sind** ein neuer Kind-Workflow, eine parallele Gruppe oder ein
  Wettlauf, das Warten auf ein Signal oder eine Bedingung und ein neuer Bereich.
  Der Server lehnt einen solchen Schritt ab, und der Rest des Aufräumens geht
  verloren. Braucht Ihr Aufräumen so etwas, legen Sie die Arbeit in einen
  Bereich und brechen Sie stattdessen den Bereich ab.

Eine [Saga](./sagas.md) führt ihre Kompensationsschritte von selbst auf diese
Weise aus.

### Was mit einer laufenden Aktivität geschieht {#activity-policies}

Jede Aktivität hat in ihren Optionen eine Abbruchrichtlinie:

| Richtlinie | Die Aktivität | Der Workflow |
| --- | --- | --- |
| `try_cancel` (Standard) | Wird aufgefordert anzuhalten | Beginnt sofort mit dem Aufräumen |
| `wait_cancellation_completed` | Wird aufgefordert anzuhalten | Wartet, bis die Aktivität angehalten hat, und beginnt dann mit dem Aufräumen |
| `abandon` | Läuft weiter | Beginnt sofort mit dem Aufräumen |

Verwenden Sie `wait_cancellation_completed` nur, wenn der kooperative Abbruch in
jedem Worker eingeschaltet ist, der diese Aktivität ausführt. Sonst bestätigt
niemand das Anhalten, und das Aufräumen geht verloren. Kind-Workflows haben
[eigene Richtlinien](./child-workflows.md#child-cancellation-policy).

:::caution Ein Wettlauf, der einen Wartevorgang enthält

Wartet ein Workflow auf eine Gruppe oder einen Wettlauf, zu dem eine Bedingung,
ein Signal oder ein Kind-Workflow gehört, bekommt er die Anforderung nicht. Der
Server beendet ihn nach Ablauf des Zeitlimits ohne Aufräumen.

Um mit einer Frist auf eine Bedingung zu warten, geben Sie der Bedingung ein
[Zeitlimit](./condition-waits.md#wait-with-a-time-limit), statt sie gegen einen Timer
antreten zu lassen. Dann kommt die Anforderung an.

Statt auf eine Gruppe von Bedingungen warten Sie auf eine einzige Bedingung, die alle prüft. Jeder
andere Wettlauf braucht einen Bereich um sich herum und das Aufräumen in einem Abbruchschutz, wie im
[Beispiel weiter unten](#cleanup-around-scope). Das funktioniert in PHP und Python und in TypeScript
ohne Kind-Workflows. In Rust geht es bei einem Wettlauf mit einer Bedingung nur, bis der Workflow ein
Signal bekommt. Go kennt keine Wettläufe in einem Bereich.

:::

## Sofort abbrechen oder beenden {#cancel-or-terminate}

Beides beendet den Workflow sofort, samt seinen offenen Aktivitäten und Timern.
Von seinem Code läuft nichts mehr, kein `finally` und kein Kompensationsschritt.
Der einzige Unterschied ist der Status, `cancelled` oder `terminated`.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"

	"go.durable-workflow.com/sdk/client"
)

func stopOrder(ctx context.Context, c *client.Client) error {
	handle, err := client.SelectWorkflow[any](ctx, c, "order-42")
	if err != nil {
		return err
	}
	_, err = handle.Cancel(ctx, client.CancelOptions{Reason: "Customer withdrew the order"})
	// or: _, err = handle.Terminate(ctx, client.TerminationOptions{Reason: "Duplicate order"})
	return err
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Client;

function stopOrder(Client $client): void
{
    $handle = $client->workflowHandle('order-42');

    $handle->cancel('Customer withdrew the order');
    // or: $handle->terminate('Duplicate order');
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Client


async def stop_order(client: Client) -> None:
    handle = client.get_workflow_handle("order-42")
    await handle.cancel(reason="Customer withdrew the order")
    # or: await handle.terminate(reason="Duplicate order")
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{Client, Result, WorkflowCommandOptions};

pub async fn stop_order(client: &Client) -> Result<()> {
    client
        .cancel_workflow(
            "order-42",
            WorkflowCommandOptions::new().reason("Customer withdrew the order"),
        )
        .await?;
    // or: client.terminate_workflow("order-42", WorkflowCommandOptions::new().reason("Duplicate order"))
    Ok(())
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="stop-order.ts"
import { Client } from '@durable-workflow/sdk/client';

export async function stopOrder(client: Client): Promise<void> {
  const handle = client.handle('order-42');
  await handle.cancel('Customer withdrew the order');
  // or: await handle.terminate('Duplicate order');
}
```

</TabItem>
</Tabs>

Die CLI hat dafür `dw workflow:cancel` und `dw workflow:terminate`, und
Waterline hat für beides eine Schaltfläche. Geben Sie einen Grund an. Er
erscheint in der Historie.

Ein bereits beendeter Workflow antwortet mit `run_not_active`. Was mit seinen
Kind-Workflows geschieht, hängt von deren
[Parent-Close-Richtlinie](./child-workflows.md#parent-close-policy) ab.

## Nur einen Teil abbrechen {#cancellation-scopes}

Ein Bereich fasst Schritte zusammen, die Sie gemeinsam abbrechen können, während
der Workflow weiterläuft. So sagen Sie: „Den Versand stoppen, aber die
Bestellung abschließen.“

| | Einen Bereich öffnen | Ihn abbrechen |
| --- | --- | --- |
| Go | `workflow.WithCancellationScope(ctx, opts, body)` | `scope.Cancel(ctx, workflow.ScopeCancelOptions{Reason: reason})` |
| PHP | `$context->cancellationScope($body)` | `$scope->cancel($reason)` |
| Python | `yield from ctx.cancellation_scope(body)` | `yield scope.cancel(reason)` |
| Rust | `ctx.cancellation_scope(false, body)` | `scope.cancel(Some(reason))?` |
| TypeScript | `ctx.cancellationScope(body)` | `scope.cancel(reason)` |

- Der Schritt, auf den der Workflow im Bereich wartet, bekommt den Abbruch als
  Fehler. Fangen Sie ihn außerhalb des Bereichs ab und machen Sie weiter.
- Beginnen Sie in einem abgebrochenen Bereich keine neuen Schritte. Räumen Sie
  danach auf.
- Ein abgebrochener Bereich hat 30 Sekunden, um fertig zu werden. Können Ihre
  Worker länger ausfallen, geben Sie `cancel` ein längeres Zeitlimit für das
  Aufräumen mit. Nach Ablauf dieser Zeit bleibt der Workflow hängen.
- Wird ein Bereich abgebrochen, werden auch die Bereiche darin abgebrochen,
  außer den geschützten.
- Ein Update-Handler kann den Bereich abbrechen, in dem der Workflow gerade
  wartet.

**Bevor Sie Bereiche verwenden,** schalten Sie wie oben beschrieben in jedem
Worker der Task-Queue den kooperativen Abbruch ein. Ein Worker, der keine
Bereiche ausführen kann, lässt den Task fehlschlagen, und der Workflow wartet
auf einen, der es kann.

### Wenn der ganze Workflow innerhalb eines Bereichs abgebrochen wird {#cleanup-around-scope}

Dann treffen zwei Fehler ein: einer an dem Schritt im Bereich und einer am
nächsten Schritt danach. Ohne Vorkehrung unterbricht der zweite Ihr Aufräumen,
bevor es beginnt. Ein Abbruchschutz hält ihn zurück:

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package shipping

import (
	"errors"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID string
}

var (
	ShipOrder    = dw.Activity[Order, string]("orders.ship")
	ReleaseStock = dw.Activity[Order, string]("inventory.release")
)

func shipOrder(ctx workflow.Context, order Order) (string, error) {
	var shipment string
	err := workflow.WithCancellationScope(ctx, workflow.CancellationScopeOptions{}, func(ctx workflow.Context, _ *workflow.CancellationScope) error {
		var err error
		shipment, err = workflow.CallActivity(ctx, ShipOrder, order)
		return err
	})
	var cancelled *workflow.CancellationError
	if errors.As(err, &cancelled) {
		_, cleanupErr := workflow.CallActivity(ctx, ReleaseStock, order)
		var second *workflow.CancellationError
		if errors.As(cleanupErr, &second) && second.ScopeID == "" {
			// The run's own cancellation arrived before the call started. Make it again.
			_, cleanupErr = workflow.CallActivity(ctx, ReleaseStock, order)
		}
		return "", errors.Join(err, cleanupErr)
	}
	return shipment, err
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Exception\WorkflowCancelled;
use DurableWorkflow\Worker\WorkflowContext;

final class ShipOrderWorkflow
{
    #[Workflow('orders.ship-order')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        try {
            return $context->cancellationScope(
                static fn (): string => $context->activity('orders.ship', [$orderId]),
            );
        } catch (WorkflowCancelled $request) {
            $context->cancellationShield(
                static fn () => $context->activity('inventory.release', [$orderId]),
            );

            throw $request;
        }
    }
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow
from durable_workflow.errors import WorkflowCancelled


@workflow.defn(name="orders.ship-order")
class ShipOrder:
    def run(self, ctx, order_id):
        def ship():
            return (yield ctx.schedule_activity("orders.ship", [order_id]))

        try:
            return (yield from ctx.cancellation_scope(ship))
        except WorkflowCancelled:
            with ctx.cancellation_shield():
                yield ctx.schedule_activity("inventory.release", [order_id])
            raise
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Error, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("orders.ship-order", |ctx, input| async move {
        let order_id = input.get(0).cloned().unwrap_or_default();
        let shipped = ctx
            .cancellation_scope(false, |scope| {
                let order_id = order_id.clone();
                async move { scope.activity("orders.ship", json!([order_id])).await }
            })
            .await;
        match shipped {
            Err(error @ Error::CancellationScopeRequested(_)) => {
                let _shield = ctx.cancellation_shield()?;
                ctx.activity("inventory.release", json!([order_id])).await?;
                Err(error)
            }
            other => other,
        }
    });
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="ship-order-scope.ts"
import { CancelledError, defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const ship = defineActivity<[orderId: string], string>('orders.ship');
const releaseStock = defineActivity<[orderId: string], string>('inventory.release');

export const shipOrder = defineWorkflow('orders.ship-order', async (ctx, orderId: string) => {
  try {
    return await ctx.cancellationScope((scope) => scope.activity(ship, orderId));
  } catch (error) {
    if (error instanceof CancelledError) {
      await ctx.cancellationShield(() => ctx.activity(releaseStock, orderId));
    }
    throw error;
  }
});
```

</TabItem>
</Tabs>

Go hat dafür keinen Abbruchschutz. Das Beispiel macht den Aufräumaufruf ein
zweites Mal, wenn der erste unterbrochen wird.

## Einen abgebrochenen Workflow ansehen {#status-and-history}

`dw debug workflow <workflow-id>` und Waterline zeigen, was abgebrochen wurde,
welche Aktivitäten es bestätigt haben und wie das Aufräumen ausgegangen ist.
Suchen Sie in der Historie nach `CooperativeCancellationRequested` und
`CooperativeCancellationDelivered`. Fehlt das zweite Ereignis, ist das Aufräumen
nie gelaufen.
