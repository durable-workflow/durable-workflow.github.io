---
sidebar_position: 16
title: Abbrechen und Beenden
description: Schließen Sie einen Workflow-Lauf als abgebrochen oder beendet, oder fordern Sie zuerst ein kooperatives Aufräumen an, nach den Regeln des Durable Workflow Server und mit den Clients und dem Workflow-Code der SDKs für Go, PHP, Python, Rust und TypeScript.
tags:
  - cancellation
  - termination
  - workflows
keywords:
  - Workflow abbrechen
  - Workflow beenden
  - kooperativer Abbruch
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Abbrechen und Beenden {#cancel-and-terminate}

Der Server bietet drei Wege, einen laufenden Workflow anzuhalten:

- **Abbrechen** schließt den Lauf sofort mit dem Status `cancelled`.
- **Beenden** schließt den Lauf sofort mit dem Status `terminated`.
- **Abbruch anfordern** hält den Lauf offen und lässt Workflow-Code
  Aufräumarbeiten ausführen, bevor der Lauf innerhalb einer Aufräumfrist als
  `cancelled` geschlossen wird.

Abbrechen und Beenden setzen Workflow-Code nie fort: Kein catch-Block, kein
`finally`-Block und keine Kompensation läuft. Verwenden Sie eine
Abbruchanforderung, wenn der Workflow zuerst Arbeit rückgängig machen muss.

## Was der Server aufzeichnet {#what-the-server-records}

Abbrechen und Beenden sind dauerhafte Befehle über
`POST /api/workflows/{workflowId}/cancel` und `.../terminate`, die auf den
aktuellen Lauf des Workflows wirken. Eine optionale `reason` mit höchstens
1.000 Zeichen wird mit dem Befehl und den Historienereignissen gespeichert.
Wenn der Server den Befehl annimmt, schließt er den Lauf in einer Transaktion:

1. Er zeichnet den Befehl und ein `CancelRequested`- oder
   `TerminateRequested`-Ereignis mit der Begründung auf.
2. Er bricht die offenen Workflow-Tasks des Laufs, seine offenen Aktivitäten
   (mit `ActivityCancelled`) und seine ausstehenden Timer (mit
   `TimerCancelled`) ab.
3. Er zeichnet einen Fehlschlag mit der Kategorie `cancelled` oder
   `terminated` auf, setzt Status und Schließungsgrund des Laufs auf
   `cancelled` oder `terminated` und hängt ein abschließendes
   `WorkflowCancelled`- oder `WorkflowTerminated`-Ereignis mit der
   Fehlschlag-ID und der Begründung an.
4. Er schließt ausstehende Updates, wendet die Parent-Close-Richtlinie jedes
   offenen Kind-Workflows an und benachrichtigt den Eltern-Workflow des Laufs
   mit `ChildRunCancelled` oder `ChildRunTerminated`.

Das Abbrechen der Ausführung einer Aktivität macht nicht rückgängig, was die
Aktivität in einem anderen System bereits getan hat. Der Worker der Aktivität
erfährt davon bei seinem nächsten Heartbeat.

### Wann der Server ablehnt {#when-the-server-refuses}

| Fall | Antwort |
| --- | --- |
| Kein Workflow mit dieser ID im Namespace | `404` mit dem Grund `instance_not_found` |
| Der aktuelle Lauf ist bereits geschlossen | `409` mit `outcome: rejected_not_active` und `rejection_reason: run_not_active`; die Ablehnung wird trotzdem als Befehl aufgezeichnet |
| Ein laufbezogener Befehl nennt einen Lauf, der nicht mehr aktuell ist | `409` mit dem Grund `historical_run_command_rejected` |
| Die Begründung ist länger als 1.000 Zeichen | `422` mit dem Grund `invalid_cancellation_reason` |

### Einen bestimmten Lauf adressieren {#run-targeted-commands}

`POST /api/workflows/{workflowId}/runs/{runId}/cancel` und `.../terminate`
wirken nur, wenn `runId` noch der aktuelle Lauf ist. Verwenden Sie sie, wenn
ein Lauf seit dem Auslesen seiner ID mit Continue-as-new fortgesetzt worden
sein kann, damit der Befehl nie versehentlich einen neueren Lauf erreicht.

## Einen Lauf abbrechen oder beenden {#cancel-or-terminate}

Jedes Beispiel schließt den aktuellen Lauf von `order-42` mit einer Begründung.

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

Ein Go-Handle wählt einen Lauf aus, daher sind `Cancel` und `Terminate`
laufbezogen: `client.SelectWorkflow` löst den aktuellen Lauf auf, und
`client.SelectRun` bindet eine bekannte Lauf-ID. Beide geben eine Quittung mit
der `CommandID` des Befehls zurück.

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

Übergeben Sie eine Lauf-ID als zweites Argument von `workflowHandle()` und
rufen Sie `cancelSelectedRun()` oder `terminateSelectedRun()` auf, um diesen
Lauf zu adressieren.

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

`cancel_workflow_run` und `terminate_workflow_run` adressieren einen
bestimmten Lauf.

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

Übergeben Sie eine Lauf-ID als zweites Argument von `client.handle()`, um
diesen Lauf zu adressieren.

</TabItem>
</Tabs>

Die CLI bietet dieselben Befehle: `dw workflow:cancel` und
`dw workflow:terminate`.

## Abbruch mit Aufräumen anfordern {#request-cancellation}

`POST /api/workflows/{workflowId}/runs/{runId}/request-cancellation` fordert
den Lauf auf, aufzuräumen und anzuhalten. Der Body nimmt eine `reason` und
`cleanup_timeout_seconds` von 1 bis 3.600 entgegen, standardmäßig 600. Die
erste Anforderung gibt `202` zurück; eine Wiederholung gibt `200` mit der
ursprünglichen Anforderungs-ID und Frist zurück und verlängert die Frist nicht.

Der Lauf bleibt offen. Der Server stellt die Anforderung dem Workflow-Code bei
dessen nächstem dauerhaften Wartevorgang zu und nimmt bis zum Schließen des
Laufs nur Aufräumbefehle an: Aktivitäten, Timer, lokale Aktivitäten,
Seiteneffekte sowie das Abschließen oder Fehlschlagenlassen des Workflows. Ob
der Workflow-Code dann zurückkehrt, die Ausnahme erneut auslöst oder
fehlschlägt, der Lauf wird als `cancelled` geschlossen. Läuft die Aufräumfrist
vorher ab, schließt der Server ihn selbst als `cancelled`. Ein späteres
Abbrechen oder Beenden schließt ihn weiterhin sofort.

Die Worker, die den Workflow ausführen, müssen kooperativen Abbruch
unterstützen: Die SDKs für Go, PHP, Python, Rust und TypeScript tun das, wobei
PHP-, Python- und Rust-Worker ihn explizit aktivieren. Die Fähigkeit, die
Richtlinien für Kind-Workflows und Aktivitäten sowie Abbruchbereiche beschreibt
[Kooperativer Abbruch](../polyglot/cancellation.md).

| SDK | Anforderung vom Client |
| --- | --- |
| Go | `handle.RequestCancellation(ctx, client.CancellationOptions{Reason: "...", CleanupTimeout: 5 * time.Minute})` |
| PHP | `$client->workflowHandle($id)->requestCancellation('...', 300)` |
| Python | `await client.get_workflow_handle(id).request_cancellation(reason="...", cleanup_timeout_seconds=300)` |
| Rust | `client.request_workflow_cancellation(id, CooperativeCancellationOptions::new().reason("...").cleanup_timeout_seconds(300))` |
| TypeScript | `await client.handle(id).requestCancellation('...', { cleanupTimeoutSeconds: 300 })` |

## Geschütztes Aufräumen nach einer Abbruchanforderung {#protected-cleanup}

Workflow-Code erhält die Anforderung als Fehler an dem dauerhaften Aufruf, auf
den er gerade wartet. Fangen Sie ihn ab, führen Sie das Aufräumen aus und lösen
Sie ihn dann erneut aus. Jedes Beispiel gibt reservierten Lagerbestand frei,
wenn der Versand abgebrochen wird.

Das Aufräumen kann nicht jeden Schritt verwenden. Eine parallele Gruppe, ein neuer
Kind-Workflow und einige andere werden abgelehnt, und der Rest des Aufräumens
geht verloren. Siehe
[Was die Bereinigung verwenden kann](../polyglot/cancellation.md#cleanup-steps).

Wird der Lauf abgebrochen, während der Workflow in einem Abbruchbereich wartet,
startet ein einfacher Bereinigungsaufruf nach dem Bereich nie. Siehe
[Bereinigung rund um einen Bereich](../polyglot/cancellation.md#cleanup-around-scope).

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

Der `*workflow.CancellationError` enthält die Anforderungs-ID, die Begründung
und die Aufräumfrist. Dauerhafte Aufrufe danach laufen bis zur Frist normal.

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

Innerhalb von `cancellationShield()` laufen dauerhafte Aufrufe, statt die
Anforderung erneut zu erhalten. Der Worker muss kooperativen Abbruch
aktivieren.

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

`WorkflowCancelled` leitet von `BaseException` ab, sodass `except Exception`
ihn nicht versehentlich abfängt.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Error, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("orders.ship-order", |ctx, input| async move {
        let order_id = input.get(0).cloned().unwrap_or_default();
        match ctx.activity("orders.ship", json!([order_id.clone()])).await {
            Err(Error::WorkflowCancellationRequested(request)) => {
                let _shield = ctx.cancellation_shield()?;
                ctx.activity("inventory.release", json!([order_id])).await?;
                Err(Error::WorkflowCancellationRequested(request))
            }
            other => other,
        }
    });
}
```

Halten Sie den Shield-Guard für die Aufräumaufrufe am Leben. Der Worker muss
mit `.cooperative_cancellation(true)` gebaut werden.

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

Ein Abbruch des Laufs kommt als `CancelledError` an, dessen `scopeId`
`'root'` ist, und `ctx.signal` bricht gleichzeitig ab.

</TabItem>
</Tabs>

Die Aufräumfrist gilt auch innerhalb eines Shields, und Beenden sowie die
Workflow-Timeouts schließen den Lauf weiterhin. Kompensation beschreibt
[Sagas](./sagas.md), Aufräumen, das eine Frist auslöst, beschreibt
[Timeouts](./timeouts.md#timeout-cleanup).

## Status und Historie {#status-and-history}

Beide Ergebnisse zählen in Listenfiltern als Fehlschläge; der rohe Status und
der Schließungsgrund unterscheiden sie:

| | Abbrechen | Beenden |
| --- | --- | --- |
| Status und Schließungsgrund des Laufs | `cancelled` | `terminated` |
| Status-Bucket | `failed` | `failed` |
| Fehlschlagkategorie | `cancelled` | `terminated` |
| Workflow-Code läuft vorher | Nein | Nein |
| Offene Aktivitäten und Timer | Abgebrochen | Abgebrochen |
| Historie | `CancelRequested`, dann `WorkflowCancelled` | `TerminateRequested`, dann `WorkflowTerminated` |
| Eltern-Workflow sieht | `ChildRunCancelled` | `ChildRunTerminated` |

Die Historie eines abgebrochenen Laufs sieht so aus:

```text
WorkflowStarted
... workflow progress ...
CancelRequested       reason, when supplied
ActivityCancelled     one per open activity
TimerCancelled        one per pending timer
WorkflowCancelled     failure_id, failure_category, closed_reason, reason
```

Waterline bietet Abbrechen und Beenden auf der Detailseite eines Laufs an und
zeigt jeden Befehl mit Begründung und Ergebnis. Das Lesen des Ergebnisses
eines abgebrochenen oder beendeten Laufs löst den Abbruch- bzw. Beendigungsfehler
des SDK aus; es öffnet den Lauf nicht erneut.

Wenn Sie Workflows mit der eingebetteten Laravel-Bibliothek ausführen, siehe
[Eine Laravel-Anwendung in den Dienstmodus überführen](/docs/laravel-adoption/).
