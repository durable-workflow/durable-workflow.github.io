---
sidebar_position: 7
title: Seiteneffekte
description: Zeichnen Sie einen kleinen nichtdeterministischen Wert einmal in der Workflow-Historie auf, damit jedes Replay denselben Wert sieht, im Go-, PHP-, Python-, Rust- und TypeScript-SDK.
tags:
  - side-effects
  - determinism
  - history
keywords:
  - Workflow-Seiteneffekt
  - nichtdeterministischer Wert
  - Replay-sicherer Zufallswert
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Seiteneffekte {#side-effects}

Ein Seiteneffekt führt ein kurzes Stück nichtdeterministischen Codes im
Workflow aus und zeichnet sein Ergebnis in der Historie auf. Beim Replay gibt
der Worker den aufgezeichneten Wert zurück, statt den Code erneut auszuführen,
sodass der Workflow jedes Mal denselben Zweig nimmt. Verwenden Sie ihn für
kleine lokale Werte: ein zufälliges Token, einen Wert aus der lokalen
Konfiguration oder eine Momentaufnahme der Uhrzeit.

## Was der Server aufzeichnet {#what-the-server-records}

Der Worker führt den Callback aus und gibt einen Befehl
`record_side_effect` zurück, dessen `result` der kodierte Wert ist. Der Server
zeichnet ein `SideEffectRecorded`-Ereignis mit dem Ergebnis und der Sequenz des
Seiteneffekts im Lauf auf. Der Wert zählt wie jede andere Payload gegen die
Payload-Grenzen; siehe [Strukturelle Grenzen](../constraints/structural-limits.md).

Der Callback läuft auf dem Worker während eines Workflow-Tasks. Bis der Server
den Abschluss dieses Tasks annimmt, wird nichts aufgezeichnet. Stürzt der
Worker vorher ab oder schlägt der Task fehl, führt der nächste Versuch den
Callback erneut aus und kann einen anderen Wert erhalten. Sobald das Ereignis
aufgezeichnet ist, lesen jedes Replay, jede Abfrage und jeder Update-Validator
es und führen den Callback nie aus.

## Einen Seiteneffekt aufzeichnen {#record-a-side-effect}

Jedes Beispiel liest die Checkout-Region der Bereitstellung einmal, wenn der
Lauf diese Stelle zum ersten Mal erreicht, und übergibt sie an eine Aktivität.
Eine spätere Änderung der Umgebung ändert die Region von Läufen nicht, die sie
bereits aufgezeichnet haben.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package checkout

import (
	"os"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Checkout struct {
	OrderID string
	Region  string
}

var Submit = dw.Activity[Checkout, string]("checkout.submit")

func checkout(ctx workflow.Context, input Checkout) (string, error) {
	region, err := workflow.SideEffect(ctx, func() (string, error) {
		return os.Getenv("CHECKOUT_REGION"), nil
	})
	if err != nil {
		return "", err
	}
	input.Region = region
	return workflow.CallActivity(ctx, Submit, input)
}
```

Für Zufallswerte zeichnen `workflow.RandomInt64` und `workflow.RandomUUID`
einen Seiteneffekt für Sie auf.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class CheckoutWorkflow
{
    #[Workflow('checkout.run')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        $region = $context->sideEffect(
            static fn (): string => (string) getenv('CHECKOUT_REGION'),
        );

        return $context->activity('checkout.submit', [$orderId, $region]);
    }
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
import os

from durable_workflow import workflow


@workflow.defn(name="checkout.run")
class Checkout:
    def run(self, ctx, order_id):
        region = yield ctx.side_effect(lambda: os.environ.get("CHECKOUT_REGION", ""))
        return (yield ctx.schedule_activity("checkout.submit", [order_id, region]))
```

Für Zufallswerte werden `ctx.random()`, `ctx.uuid4()` und `ctx.uuid7()` aus
dem Lauf initialisiert und benötigen keinen Seiteneffekt.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("checkout.run", |ctx, input| async move {
        let order_id = input.get(0).cloned().unwrap_or_default();
        let region: String =
            ctx.side_effect(|| std::env::var("CHECKOUT_REGION").unwrap_or_default())?;
        ctx.activity("checkout.submit", json!([order_id, region])).await
    });
}
```

`ctx.uuid_v4()` zeichnet eine UUID für Sie als Seiteneffekt auf.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="checkout.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const submit = defineActivity<[orderId: string, region: string], string>('checkout.submit');

export const checkout = defineWorkflow('checkout.run', async (ctx, orderId: string) => {
  const region = await ctx.sideEffect(() => process.env['CHECKOUT_REGION'] ?? '');
  return await ctx.activity(submit, orderId, region);
});
```

Der Callback muss seinen Wert synchron zurückgeben.

</TabItem>
</Tabs>

## Wann stattdessen eine Aktivität geeignet ist {#when-to-use-an-activity}

Ein Seiteneffekt hat keine Wiederholungsrichtlinie, keinen Timeout und keinen
Heartbeat, und er hält den Workflow-Task, während er läuft. Verwenden Sie eine
[Aktivität](../defining-workflows/activities.md) für alles, was fehlschlagen
kann oder Zeit braucht:

| Arbeit | Verwenden |
| --- | --- |
| Ein zufälliges Token oder eine ID erzeugen | Einen Seiteneffekt oder die Zufallshilfsfunktion des SDK |
| Lokale Konfiguration zum Entscheidungszeitpunkt lesen | Einen Seiteneffekt |
| Eine externe API aufrufen | Eine Aktivität |
| In eine Datenbank schreiben oder eine Nachricht senden | Eine Aktivität |
| Etwas berechnen, das langsam ist oder eine Ausnahme auslösen kann | Eine Aktivität |

## Regeln für Seiteneffekte {#side-effect-rules}

- **Keine externen Schreibvorgänge.** Der Callback kann mehr als einmal laufen,
  bevor sein Ergebnis aufgezeichnet wird, daher darf er nichts außerhalb des
  Workflows ändern.
- **Keine dauerhaften Aufrufe.** Starten Sie innerhalb des Callbacks keine
  Aktivitäten, Timer, Kind-Workflows oder Wartevorgänge.
- **Kleine Werte.** Das Ergebnis wird in der Historie gespeichert und bei jedem
  Replay gelesen.
- **Absichtlich eingefroren.** Der aufgezeichnete Wert ändert sich für diesen
  Lauf nie. Um einem Wert zu folgen, der sich während der Lebensdauer des Laufs
  ändert, verwenden Sie ein Signal oder eine Aktivität.

[Workflow-Einschränkungen](../constraints/workflow-constraints.md) listet die
Replay-sicheren Hilfsfunktionen jedes SDK für Zeit, Zufallswerte und IDs auf.
