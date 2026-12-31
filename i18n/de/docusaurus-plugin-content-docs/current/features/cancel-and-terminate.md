---
sidebar_position: 12
title: Einen Workflow abbrechen
description: Lassen Sie einen laufenden Workflow aufräumen und anhalten, schließen Sie ihn sofort, oder brechen Sie nur einen Teil davon ab, in Go, PHP, Python, Rust und TypeScript.
tags:
  - cancellation
  - cleanup
  - cancellation-scopes
keywords:
  - Workflow abbrechen
  - Workflow beenden
  - Abbruchbereich
  - Aufräumen
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Einen Workflow abbrechen {#cancel-and-terminate}

| Sie wollen | Verwenden Sie | Der Code des Workflows |
| --- | --- | --- |
| Ihn rückgängig machen lassen, was er getan hat, und dann anhalten | [Abbrechen](#cancel) | Bekommt einen Fehler und kann aufräumen |
| Ihn sofort anhalten | [Beenden](#terminate) | Läuft nicht mehr |
| Einen Teil anhalten und weitermachen | [Einen Abbruchbereich](#cancellation-scopes) | Läuft nach dem Bereich weiter |

Eine Aktivität, die schon läuft, erfährt von alldem bei ihrem nächsten
[Heartbeat](./heartbeats.md). Was sie in einem anderen System getan hat, bleibt
bestehen.

## Abbrechen {#cancel}

| | Einen Workflow abbrechen |
| --- | --- |
| Go | `handle.Cancel(ctx, client.CancelOptions{Reason: "...", CleanupTimeout: 5 * time.Minute})` |
| PHP | `$client->workflowHandle($id)->cancel('...', 300)` |
| Python | `await client.get_workflow_handle(id).cancel(reason="...", cleanup_timeout_seconds=300)` |
| Rust | `handle.cancel(CancelOptions::new().reason("...").cleanup_timeout(Duration::from_secs(300))).await?` |
| TypeScript | `await client.handle(id).cancel('...', { cleanupTimeoutSeconds: 300 })` |
| CLI | `dw workflow:cancel <workflow-id> --reason=... --cleanup-timeout=300` |

Waterline hat dafür eine Schaltfläche. Der Grund und das Zeitlimit sind
optional. Geben Sie einen Grund an, denn er erscheint in der Historie.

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
            $context->activity('inventory.release', [$orderId]);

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

Der Workflow endet dann als `cancelled`, egal was das Aufräumen zurückgibt. Bis
dahin ist er offen. `cancel` kehrt also meist zurück, bevor der Workflow zu Ende ist.

### Was beim Aufräumen möglich ist {#cleanup-steps}

- **Das Aufräumen hat ein Zeitlimit,** 10 Minuten, wenn Sie kein anderes setzen,
  höchstens eine Stunde. Danach beendet der Server alles, was im Workflow noch offen
  ist, und schließt ihn als `cancelled`, mit dem Grund `cleanup_timed_out`. Ein zweiter
  Abbruch verlängert die Zeit nicht. Ein Kind-Workflow, den das Aufräumen gestartet hat,
  folgt seiner [Parent-Close-Richtlinie](./child-workflows.md#parent-close-policy) und
  läuft standardmäßig weiter.
- **Jeder Schritt ist möglich,** den ein Workflow auch sonst verwenden kann, außer
  Continue-as-new. Das beendet den Workflow als `cancelled`, und kein neuer Lauf beginnt.
- **Wenn es fehlschlägt,** endet der Workflow trotzdem als `cancelled`, mit dem Grund
  `cleanup_failed`. Der Fehler steht in seinem letzten Ereignis, in Waterline und in der
  Antwort der API. So sehen Sie zum Beispiel, dass eine Erstattung abgelehnt wurde.

Eine [Saga](./sagas.md) führt ihre Kompensationsschritte von selbst auf diese
Weise aus.

### Wenn nicht aufgeräumt wird {#nothing-to-clean-up}

- **Es läuft kein Worker.** Der Workflow bleibt offen, bis das Zeitlimit abgelaufen
  ist. Seine Seite in Waterline und die Antwort von `dw workflow:cancel` sagen, bis
  wann. [Beenden](#terminate) Sie ihn, wenn Sie nicht warten wollen.
- **Noch kein Worker hat den Workflow übernommen,** oder es ist eine Aktivität, die
  für sich allein gestartet wurde. Dann gibt es nichts aufzuräumen, und er schließt
  sofort.

### Was mit einer laufenden Aktivität geschieht {#activity-policies}

Jede Aktivität hat in ihren Optionen eine Abbruchrichtlinie:

- **`try_cancel` (Standard):** Die Aktivität wird aufgefordert anzuhalten. Der Workflow beginnt sofort mit dem Aufräumen.
- **`wait_cancellation_completed`:** Die Aktivität wird aufgefordert anzuhalten. Der Workflow wartet, bis die Aktivität angehalten hat, und beginnt dann mit dem Aufräumen. [Das Warten hat eine Grenze](#wait-limit). Deshalb läuft das Aufräumen auch, wenn der Worker der Aktivität verloren ist.
- **`abandon`:** Die Aktivität läuft weiter. Wartet sie noch auf einen Worker, startet sie trotzdem. Der Workflow beginnt sofort mit dem Aufräumen.

Ein Kind-Workflow, auf den der Workflow wartet, wird ebenfalls abgebrochen, außer er hat die
Richtlinie `abandon`. Siehe [Abbruchrichtlinie](./child-workflows.md#child-cancellation-policy).

### Wie lange der Workflow auf eine Aktivität wartet {#wait-limit}

Mit `wait_cancellation_completed` endet das Warten mit dem, was zuerst eintritt:

- Die Aktivität hat angehalten.
- Ihr Heartbeat-Timeout, ihr Start-to-close-Timeout oder ihr Schedule-to-close-Timeout ist abgelaufen.
- Ihr Worker ist verloren, und ihre [Lease](./heartbeats.md) ist abgelaufen.
- Ein Drittel der Zeit zum Aufräumen ist vorbei. Bei den üblichen 10 Minuten sind das
  200 Sekunden. Es sind mindestens 15 Sekunden, aber nie mehr als die Hälfte der Zeit.

**Die Aktivität kann also noch laufen, während der Workflow aufräumt.** Darf sich beides nicht
überschneiden, lassen Sie die Aktivität [Heartbeats](./heartbeats.md) senden und geben Sie ihr
einen Heartbeat-Timeout. Dann endet das Warten nur vorzeitig, wenn ihr Worker schweigt oder
wenn dieses Drittel der Zeit vorbei ist.

## Beenden {#terminate}

Beenden schließt den Workflow sofort, samt seinen offenen Aktivitäten und Timern.
Von seinem Code läuft nichts mehr, kein `finally` und kein Kompensationsschritt.
Auch ein laufendes Aufräumen endet damit. Der Status ist `terminated`.

| | Einen Workflow beenden |
| --- | --- |
| Go | `handle.Terminate(ctx, client.TerminationOptions{Reason: "..."})` |
| PHP | `$client->workflowHandle($id)->terminate('...')` |
| Python | `await client.get_workflow_handle(id).terminate(reason="...")` |
| Rust | `client.terminate_workflow(id, WorkflowCommandOptions::new().reason("..."))` |
| TypeScript | `await client.handle(id).terminate('...')` |
| CLI | `dw workflow:terminate <workflow-id> --reason=...` |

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
  Fehler. Fangen Sie ihn außerhalb des Bereichs ab und machen Sie weiter. Jeder andere Schritt,
  der im Bereich noch offen ist, endet mit demselben Fehler, egal wo Sie auf ihn warten; ein
  Schritt, der schon beendet ist, behält sein Ergebnis oder seinen Fehler.
- Beginnen Sie in einem abgebrochenen Bereich keine neuen Schritte. Räumen Sie
  danach auf.
- Kind-Workflows in einem abgebrochenen Bereich haben 30 Sekunden zum Aufräumen, außer Sie
  [geben ihnen mehr Zeit](#scope-time-limit).
- Wird ein Bereich abgebrochen, werden auch die Bereiche darin abgebrochen,
  außer den geschützten.
- Ein Update-Handler kann den Bereich abbrechen, in dem der Workflow gerade
  wartet.

### Die Aufräumzeit eines Bereichs {#scope-time-limit}

Ein abgebrochener Bereich hat eine Aufräumzeit von 30 Sekunden. Sie beginnt, wenn ein Worker
den Abbruch übernimmt. Es macht also nichts, wie lange vorher kein Worker lief. Sie begrenzt
zwei Dinge:

- **Das Aufräumen eines Kind-Workflows im Bereich.** Danach schließt der Server das Kind.
- **Das Warten auf eine Aktivität mit `wait_cancellation_completed`.** Danach geht der Workflow
  weiter, auch wenn die Aktivität noch nicht angehalten hat.

Die Schritte Ihres eigenen Aufräumens dürfen länger dauern. Braucht ein Kind oder eine Aktivität
mehr Zeit, geben Sie sie beim Abbrechen des Bereichs an, bis zu einer Stunde:

| | Einen Bereich mit fünf Minuten abbrechen |
| --- | --- |
| Go | `scope.Cancel(ctx, workflow.ScopeCancelOptions{Reason: reason, CleanupTimeout: 5 * time.Minute})` |
| PHP | `$scope->cancel($reason, cleanupTimeoutSeconds: 300)` |
| Python | `yield scope.cancel(reason, cleanup_timeout_seconds=300)` |
| Rust | `scope.cancel_with_cleanup_timeout(Some(reason), Duration::from_secs(300))?` |
| TypeScript | `scope.cancel(reason, { cleanupTimeoutSeconds: 300 })` |

**Bleibt der Workflow nach `CancellationScopeRequested` stehen** und hat seine Historie für
denselben Bereich kein `CancellationScopeDelivered`, hat noch kein Worker den Abbruch
übernommen.

### Wenn der ganze Workflow innerhalb eines Bereichs abgebrochen wird {#cleanup-around-scope}

Dann erhält der Code nach dem Bereich den Fehler einmal, für den Bereich und den Workflow
zusammen. Räumen Sie dort auf, und werfen Sie ihn erneut:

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
		if _, cleanupErr := workflow.CallActivity(ctx, ReleaseStock, order); cleanupErr != nil {
			return "", cleanupErr
		}
		return "", err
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
            $context->activity('inventory.release', [$orderId]);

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
      await ctx.activity(releaseStock, orderId);
    }
    throw error;
  }
});
```

</TabItem>
</Tabs>

**Wenn Ihr Workflow nach einem abgebrochenen Bereich weitergeht,** prüfen Sie zuerst, ob der ganze
Workflow abgebrochen wurde. Kein späterer Schritt meldet es Ihnen:

| | Der ganze Workflow wurde abgebrochen |
| --- | --- |
| Go | `cancelled.RunCancelled` |
| PHP | `$context->isCancellationRequested()` |
| Python | `ctx.is_cancellation_requested` |
| Rust | `ctx.is_cancellation_requested()` |
| TypeScript | `ctx.signal.aborted` |

Fängt der Code im Bereich den Fehler ab, ohne ihn erneut zu werfen, erhält der nächste Schritt
nach dem Bereich den Abbruch.

### Innerhalb eines Bereichs aufräumen {#shield}

Ein abgebrochener Bereich startet keine neuen Schritte. Muss das Aufräumen innerhalb des Bereichs
stehen, legen Sie es in einen Abbruchschutz:

| | Ein Abbruchschutz |
| --- | --- |
| Go | `workflow.WithCancellationScope(ctx, workflow.CancellationScopeOptions{Shielded: true}, body)` |
| PHP | `$context->cancellationShield($body)` |
| Python | `with ctx.cancellation_shield():` |
| Rust | `let _shield = ctx.cancellation_shield()?;` |
| TypeScript | `await ctx.cancellationShield(body)` |

### Wenn ein Abbruchschutz schon offen ist {#open-shield}

Wird der Workflow abgebrochen, während er in einem Abbruchschutz ist, etwa weil er nach einem
Fehler seine Schritte rückgängig macht, laufen die Schritte im Abbruchschutz zuerst zu Ende. Ein
Schritt darin, den noch kein Worker gestartet hat:

- **In Go** kann er jederzeit starten.
- **In PHP, Python, Rust und TypeScript** wartet er, bis der Workflow auf den Abbruch
  geantwortet hat. Das dauert etwa zwei Sekunden oder bis ein Worker dafür frei ist.

In PHP, Python, Rust und TypeScript gilt außerdem:

- **Der Abbruch eines Bereichs um den Abbruchschutz herum** wartet ebenfalls. Hat der Workflow
  einen Bereich aber schon verlassen, erreicht dessen eigenes `cancel()` seine Schritte, auch im
  Abbruchschutz.
- **Nach dem Abbruchschutz** kommt der Abbruch beim nächsten Schritt an, auf den der Workflow
  wartet. Er stoppt alle offenen Schritte, für die er gilt, auch die im Abbruchschutz gestarteten.
  Ist das der erste Schritt eines Aufräumens, beginnt das Aufräumen nicht. Geben Sie ihm deshalb
  einen eigenen Abbruchschutz.

Muss ein Schritt im Abbruchschutz sofort starten oder danach weiterlaufen, legen Sie ihn in einen
geschützten Bereich:

| | Ein geschützter Bereich |
| --- | --- |
| PHP | `$context->cancellationScope($body, shieldParent: true)` |
| Python | `yield from ctx.cancellation_scope(body, shield_parent=True)` |
| Rust | `ctx.cancellation_scope(true, body).await` |
| TypeScript | `ctx.cancellationScope(body, { shieldParent: true })` |

## Einen abgebrochenen Workflow ansehen {#status-and-history}

`dw debug workflow <workflow-id>` und Waterline zeigen, was abgebrochen wurde,
welche Aktivitäten es bestätigt haben und wie das Aufräumen ausgegangen ist.
Suchen Sie in der Historie nach `CooperativeCancellationRequested` und
`CooperativeCancellationDelivered`. Fehlt das zweite Ereignis, ist das Aufräumen
nie gelaufen.

**Ein Abbruch kann zu spät kommen.** Endet der Workflow mit einem Ergebnis oder einem Fehler,
bevor er den Abbruch bekommen hat, zählt sein eigenes Ende: Der Lauf ist `completed` mit seinem
Ergebnis oder `failed`. `dw workflow:describe <workflow-id>` sagt dann, wann und warum der
Abbruch angefordert wurde.
