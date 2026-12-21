---
sidebar_position: 6
title: Gestufte Patches
description: Einen Workflow-Patch auf jeden Worker bringen, bevor ein Lauf den neuen Zweig nimmt, und ihn dann aktivieren, als veraltet markieren und entfernen.
tags: [Go, PHP, Python, Rust, TypeScript, versioning, rollouts, operations]
keywords: [gestufte Patches, staged patches, staged workflow patches, schrittweise Bereitstellung, rolling deploy, patched, Patch als veraltet markieren, Workflow-Versionierung, Patch aktivieren]
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Gestufte Patches {#staged-patches}

Mit einem gestuften Patch versteht eine Bereitstellung eine Workflow-Änderung,
bevor irgendein Lauf sie übernimmt. Sie liefern Code aus, der beide Zweige
enthält, warten, bis jeder Worker der Task-Queue den neuen Zweig im Replay
abspielen kann, und aktivieren ihn dann mit einer einzigen Operatoraktion.

Diese Seite behandelt den Dienstmodus: einen Native Server mit Go-, PHP-,
Python-, Rust- oder TypeScript-Workern. Änderungs-IDs, Marker und die
Versionsnutzungsprüfung beschreibt [Versionierung](../features/versioning.md).

## Warum einen Patch vormerken {#why-stage}

Während einer schrittweisen Bereitstellung pollen alte und neue Worker dieselbe
Task-Queue. Bei einem gewöhnlichen `patched()`-Aufruf zeichnet der erste neue
Worker, der den Änderungspunkt erreicht, den neuen Zweig auf. Übernimmt ein
alter Worker den nächsten Task dieses Laufs, kann er einen Zweig, den er nicht
hat, nicht im Replay abspielen; der Task scheitert daher mit einem
Replay-Fehler. Ein Rollback hat dasselbe Problem in umgekehrter Richtung.

Ein gestufter Patch schließt dieses Fenster:

- Der neue Zweig wird erst gewählt, nachdem jeder aktive Workflow-Worker der
  Queue erklärt hat, dass er die Änderung unterstützt.
- Die Aktivierung ist ein expliziter, auditierter Operatorschritt, getrennt von
  der Bereitstellung.
- Ein Worker, der einen aufgezeichneten Patch nicht im Replay abspielen kann,
  gibt den Task für einen kompatiblen Worker frei. Der Lauf bleibt offen; er
  wird nicht an die Replay-Reparatur übergeben.

## Voraussetzungen {#requirements}

- Ein Native Server mit `DW_WORKFLOW_TURN_ENROLLMENT=true` auf jedem
  bedienenden Knoten. Die Unterstützung erschien erstmals in Server 3.37.0.
  Aktualisieren Sie das Schema und jeden bedienenden Knoten, bevor Sie die
  Aufnahme (Enrollment) einschalten; siehe die Server-Hinweise zu
  [gestuften Workflow-Patches](https://github.com/durable-workflow/server/blob/3.53.0/docs/native-crate.md#staged-workflow-patches).
- Worker, die Worker-Protokoll 1.24 aushandeln und ihre unterstützten
  Patch-IDs deklarieren. Die Unterstützung erschien erstmals in Go SDK v0.3.0,
  PHP SDK 3.47.0, Python SDK 2.40.0, Rust SDK 5.8.0 und TypeScript SDK 0.4.0.
  Die Beispiele auf dieser Seite verwenden Go SDK v1.0.0, PHP SDK 3.52.0,
  Python SDK 2.44, Rust SDK 5.12.1 und TypeScript SDK 0.4.0.
- Ein `operator`- oder `admin`-Token für die Anfragen zum Vormerken und
  Aktivieren.

Nur Läufe, die logische Workflow-Turns verwenden, können einen gestuften Patch
nutzen. Ein neuer Lauf wird aufgenommen, wenn die Aufnahme eingeschaltet ist,
mindestens ein aktiver Workflow-Worker die Queue bedient und jeder aktive
Workflow-Worker darauf Workflow-Turns unterstützt. Ein Lauf, der auf einer
leeren oder gemischten Queue startet, behält für seine gesamte Lebensdauer das
ältere Historienformat, und ein gestufter Patch nimmt in ihm immer den alten
Zweig.

## Deklarieren und verzweigen {#declare-and-branch}

Eine Änderungs-ID wird zu einem gestuften Patch, wenn der Worker sie unter
seinen unterstützten Patch-IDs aufführt. Behalten Sie beide Zweige im Workflow
und rufen Sie `patched()` mit derselben ID auf. Verwenden Sie die boolesche
Form `patched()`, nicht `getVersion()`, weil ein gestufter Patch immer den
Bereich `-1` bis `1` verwendet.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

const PricingPatch = "pricing-v2"

type Order struct {
	ID string
}

var (
	ProcessOrder = dw.Workflow[Order, string]("orders.process")
	PriceV1      = dw.Activity[Order, string]("orders.price-v1")
	PriceV2      = dw.Activity[Order, string]("orders.price-v2")
)

func processOrder(ctx workflow.Context, order Order) (string, error) {
	if workflow.Patched(ctx, PricingPatch) {
		return workflow.CallActivity(ctx, PriceV2, order)
	}
	return workflow.CallActivity(ctx, PriceV1, order)
}

func NewWorker(endpoint, token string) (*worker.Worker, error) {
	var registry worker.Registry
	if err := worker.RegisterWorkflow(&registry, ProcessOrder, processOrder); err != nil {
		return nil, err
	}
	return worker.New(&registry, worker.Config{
		Endpoint:          endpoint,
		Token:             token,
		TaskQueue:         "orders",
		SupportedPatchIDs: []string{PricingPatch},
	}), nil
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Client;
use DurableWorkflow\Worker;
use DurableWorkflow\Worker\WorkflowContext;

final class OrderWorkflow
{
    public const PRICING_PATCH = 'pricing-v2';

    #[Workflow('orders.process')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        if ($context->patched(self::PRICING_PATCH)) {
            return $context->activity('orders.price-v2', [$orderId]);
        }

        return $context->activity('orders.price-v1', [$orderId]);
    }
}

$client = new Client(
    baseUri: getenv('DURABLE_WORKFLOW_SERVER_URL'),
    token: getenv('DURABLE_WORKFLOW_AUTH_TOKEN'),
);

Worker::create($client, 'orders', supportedPatchIds: [OrderWorkflow::PRICING_PATCH])
    ->register(OrderWorkflow::class)
    ->run();
```

</TabItem>
<TabItem value="python" label="Python">

```python
import asyncio
import os

from durable_workflow import Client, Worker, workflow

PRICING_PATCH = "pricing-v2"


@workflow.defn(name="orders.process")
class OrderWorkflow:
    def run(self, ctx, order_id):
        if (yield ctx.patched(PRICING_PATCH)):
            return (yield ctx.schedule_activity("orders.price-v2", [order_id]))
        return (yield ctx.schedule_activity("orders.price-v1", [order_id]))


async def main():
    async with Client(
        os.environ["DURABLE_WORKFLOW_SERVER_URL"],
        token=os.environ["DURABLE_WORKFLOW_AUTH_TOKEN"],
    ) as client:
        worker = Worker(
            client,
            task_queue="orders",
            workflows=[OrderWorkflow],
            supported_patch_ids=[PRICING_PATCH],
        )
        await worker.run()


asyncio.run(main())
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{Client, Worker};

const PRICING_PATCH: &str = "pricing-v2";

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let client = Client::builder(std::env::var("DURABLE_WORKFLOW_SERVER_URL")?)
        .token(std::env::var("DURABLE_WORKFLOW_AUTH_TOKEN").ok())
        .build()?;
    let mut worker = Worker::new(client, "orders").supported_patch_ids(&[PRICING_PATCH])?;
    worker.register_workflow("orders.process", |ctx, input| async move {
        if ctx.patched(PRICING_PATCH)? {
            ctx.activity("orders.price-v2", input).await
        } else {
            ctx.activity("orders.price-v1", input).await
        }
    });
    worker.run().await?;
    Ok(())
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="staged.ts"
import { Worker } from '@durable-workflow/sdk/worker';
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const PRICING_PATCH = 'pricing-v2';
const priceV1 = defineActivity<[orderId: string], string>('orders.price-v1');
const priceV2 = defineActivity<[orderId: string], string>('orders.price-v2');

const processOrder = defineWorkflow('orders.process', async (ctx, orderId: string) => {
  if (await ctx.patched(PRICING_PATCH)) {
    return ctx.activity(priceV2, orderId);
  }
  return ctx.activity(priceV1, orderId);
});

const worker = new Worker({
  endpoint: process.env.DURABLE_WORKFLOW_SERVER_URL ?? 'http://localhost:8080',
  token: process.env.DURABLE_WORKFLOW_AUTH_TOKEN,
  taskQueue: 'orders',
  workflows: [processOrder],
  supportedPatchIds: [PRICING_PATCH],
});

await worker.run();
```

</TabItem>
</Tabs>

Änderungs-IDs werden exakt verglichen. Sie dürfen nicht leer sein und weder mit
Leerraum noch mit einem NUL-Zeichen beginnen oder enden. Eine leere Liste
(`[]string{}` in Go) meldet einen Worker für Workflow-Turns an, bevor er
irgendeinen Patch unterstützt. Ohne die Option bleibt es bei der gewöhnlichen
Registrierung. Auf einem Server, der gestufte Patches nicht aushandelt, etwa Native vor
3.37.0, nimmt ein deklarierter Patch den alten Zweig und zeichnet nichts auf.
PHP-SDK-Versionen vor 3.52.1 fallen dort stattdessen auf das gewöhnliche
`patched()` zurück; verlassen Sie sich mit ihnen also nicht auf einen
deklarierten Patch.

## Lebenszyklus {#lifecycle}

| Schritt | Was Sie tun | Queue-Zustand | Ein Lauf, der den Änderungspunkt zum ersten Mal erreicht |
| --- | --- | --- | --- |
| 1. Vormerken | Die Änderungs-ID auf der Queue registrieren. | `unready` | Nimmt den alten Zweig und zeichnet nichts auf. |
| 2. Ausrollen | Worker bereitstellen, die die ID deklarieren. Die übrigen ersetzen oder stoppen. | `unready`, solange einem aktiven Worker die ID fehlt, danach `inactive` | `unready`: wie oben. `inactive`: zeichnet Version `-1` auf und nimmt den alten Zweig. |
| 3. Aktivieren | Die Änderung auf der Queue aktivieren. | `active` | Zeichnet Version `1` auf und nimmt den neuen Zweig. |
| 4. Als veraltet markieren | `patched()` durch `deprecatePatch()` ersetzen und den alten Zweig löschen. | `active` | Zeichnet Version `1` auf. |
| 5. Entfernen | Den Aufruf und die Deklaration löschen, sobald keine Historie sie mehr benötigt. | | Den Änderungspunkt gibt es nicht mehr. |

In jedem Schritt behält ein Lauf, der bereits eine Entscheidung hat, diese bei:

- Ein aufgezeichneter Marker bestimmt den Zweig bei jedem Replay, unabhängig
  vom aktuellen Queue-Zustand. Ein Lauf, der `-1` aufgezeichnet hat, bleibt
  auch nach der Aktivierung auf dem alten Zweig.
- Ein Lauf, dessen festgeschriebene Historie den Änderungspunkt ohne Marker
  passiert hat, hat den alten Zweig genommen. Das Replay hält ihn dort, auch
  nach der Aktivierung und wenn der Lauf dieselbe Änderungs-ID erneut erreicht.
- Ein Lauf trifft pro Änderungs-ID eine einzige Entscheidung. Spätere
  `patched()`-Aufrufe mit derselben ID liefern die erste Antwort.
- Der Queue-Zustand wird eingefroren, wenn ein Worker den Task beansprucht. Ein
  kurz vor der Aktivierung beanspruchter Task entscheidet noch als `inactive`;
  der nächste Claim sieht `active`.

### 1. Die Änderung vormerken {#stage}

Das Vormerken registriert die Änderungs-ID für einen Namespace und eine
Task-Queue. Für keinen Lauf ändert sich dadurch schon etwas.

```bash
curl -fsS -X POST "$DURABLE_WORKFLOW_SERVER_URL/api/task-queues/orders/staged-workflow-patches" \
  -H "Authorization: Bearer $DW_OPERATOR_TOKEN" \
  -H "X-Namespace: orders-prod" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{"change_id": "pricing-v2"}'
```

Die Antwort enthält das `outcome` `staged`, bei einer wiederholten Anfrage
`already_staged`, sowie den Patch mit seinem `state`. Solange die Aufnahme
ausgeschaltet ist, wird die Anfrage mit `409 workflow_turn_enrollment_disabled`
abgelehnt.

### 2. Worker ausrollen, die sie deklarieren {#roll-out}

Stellen Sie den Build bereit, der beide Zweige enthält und die ID deklariert.
Alte und neue Worker können parallel laufen. Solange einem aktiven
Workflow-Worker der Queue die ID fehlt, bleibt der Patch `unready`, und neue
Entscheidungen nehmen den alten Zweig, ohne einen Marker zu schreiben.

Beobachten Sie den Zustand:

```bash
curl -fsS "$DURABLE_WORKFLOW_SERVER_URL/api/task-queues/orders/staged-workflow-patches" \
  -H "Authorization: Bearer $DW_OPERATOR_TOKEN" \
  -H "X-Namespace: orders-prod" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2"
```

Jeder Eintrag in `patches` enthält `change_id`, `state` (`unready`, `inactive`
oder `active`), das dauerhafte `active`-Flag sowie die Angabe, wer den Patch
vorgemerkt und aktiviert hat und wann.

Der Patch wird `inactive`, wenn mindestens ein aktiver Workflow-Worker die
Queue bedient und jeder aktive Workflow-Worker die ID deklariert. Worker, die
nur Aktivitäten ausführen, zählen nicht. Ein ausgelasteter Worker zählt
weiterhin. Ein Worker, der ohne Abmeldung gestoppt wurde, zählt, bis sein
Heartbeat veraltet ist. Solange der Patch `inactive` ist, zeichnet eine neue
Entscheidung `-1` auf, sodass die Wahl des alten Zweigs für diesen Lauf
dauerhaft feststeht, bevor irgendetwas aktiviert wird.

### 3. Aktivieren {#activate}

```bash
curl -fsS -X POST "$DURABLE_WORKFLOW_SERVER_URL/api/task-queues/orders/staged-workflow-patches/activate" \
  -H "Authorization: Bearer $DW_OPERATOR_TOKEN" \
  -H "X-Namespace: orders-prod" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{"change_id": "pricing-v2"}'
```

Der Server prüft die Bereitschaft in derselben Transaktion. Er lehnt mit
`409 staged_workflow_patch_unready` ab, wenn kein Workflow-Worker aktiv ist
oder einem aktiven Workflow-Worker die ID fehlt, und mit
`404 staged_workflow_patch_not_found` bei einer ID, die nicht vorgemerkt wurde.
Eine Wiederholung antwortet mit `already_active`.

Nach der Aktivierung sehen neue Claims `active`, und ein Lauf, der den
Änderungspunkt zum ersten Mal erreicht, zeichnet `1` auf und nimmt den neuen
Zweig. Die Aktivierung ist endgültig. Der Server speichert den Operator und
den Zeitpunkt.

### 4. Den alten Zweig als veraltet markieren {#deprecate}

Bevor Sie den alten Zweig löschen, führen Sie die
[Versionsnutzungsprüfung](../features/versioning.md#check-version-usage) mit
der Mindestversion `1` aus:

```bash
dw workflow:version-usage orders.process pricing-v2 --min-version=1 --namespace=orders-prod
```

Fahren Sie nur fort, wenn **legacy** und **unknown** beide null sind. Legacy
zählt offene Läufe, die `-1` aufgezeichnet haben. Unknown umfasst Läufe, die
den alten Zweig ohne Marker genommen haben, und Läufe, die den Änderungspunkt
noch nicht erreicht haben.

Ersetzen Sie dann `patched()` an derselben Stelle und mit derselben ID durch
`deprecatePatch()` und löschen Sie den alten Zweig. Behalten Sie die ID in den
unterstützten Patch-IDs des Workers: Worker benötigen sie weiterhin, um Läufe
mit aufgezeichnetem Marker im Replay abzuspielen.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go">

```go
func processOrder(ctx workflow.Context, order Order) (string, error) {
	workflow.DeprecatePatch(ctx, PricingPatch)
	return workflow.CallActivity(ctx, PriceV2, order)
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
#[Workflow('orders.process')]
public function run(WorkflowContext $context, string $orderId): string
{
    $context->deprecatePatch(self::PRICING_PATCH);

    return $context->activity('orders.price-v2', [$orderId]);
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
@workflow.defn(name="orders.process")
class OrderWorkflow:
    def run(self, ctx, order_id):
        yield ctx.deprecate_patch(PRICING_PATCH)
        return (yield ctx.schedule_activity("orders.price-v2", [order_id]))
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
worker.register_workflow("orders.process", |ctx, input| async move {
    ctx.deprecate_patch(PRICING_PATCH)?;
    ctx.activity("orders.price-v2", input).await
});
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="staged-deprecated.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const PRICING_PATCH = 'pricing-v2';
const priceV2 = defineActivity<[orderId: string], string>('orders.price-v2');

export const processOrder = defineWorkflow('orders.process', async (ctx, orderId: string) => {
  await ctx.deprecatePatch(PRICING_PATCH);
  return ctx.activity(priceV2, orderId);
});
```

</TabItem>
</Tabs>

`deprecatePatch()` hält den Änderungspunkt im Workflow, sodass aufgezeichnete
Marker weiterhin einem Aufruf entsprechen. Es liefert keine
Verzweigungsentscheidung.

### 5. Den Aufruf entfernen {#remove}

Entfernen Sie den `deprecatePatch()`-Aufruf und die ID aus den unterstützten
Patch-IDs erst, wenn weder ein offener Lauf noch eine Historie, die Sie noch im
Replay abspielen, einen Marker dafür enthält. Dazu gehören Abfragen,
Offline-Replay-Tests und exportierte Historien. Ein Worker, der die ID nicht
deklariert, gibt jeden Task frei, dessen Historie einen gestuften Marker dafür
enthält. Die meisten Workflows können `deprecatePatch()` unbegrenzt behalten.

Der Server behält die gestufte Änderung auf der Queue. Verwenden Sie die
Änderungs-ID nicht für eine andere Änderung wieder.

## Zurückrollen {#roll-back}

Behalten Sie die Unterstützung für Workflow-Turns in jedem Build bei, auf den
Sie möglicherweise zurückrollen. Läufe, die Workflow-Turns verwenden, benötigen
einen Worker, der sie unterstützt. Ein Rollback-Build, der sich mit einer
leeren Patch-Liste anmeldet, kann gewöhnliche Arbeit auf der Queue übernehmen,
während ein Build, der den Patch deklariert, die Läufe bearbeitet, die ihn
aufgezeichnet haben.

**Vor der Aktivierung.** Rollen Sie ohne Einschränkung zurück. Ein aktiver
Worker ohne die ID macht den Patch wieder `unready`, sodass neue Entscheidungen
den alten Zweig ohne Marker nehmen. Läufe, die `-1` aufgezeichnet haben,
benötigen einen Worker, der die ID deklariert. Ein Worker ohne die ID gibt
einen solchen Task mit dem Grund `unsupported_workflow_patch` frei, und der
Task wartet, bis ein kompatibler Worker pollt. Behalten Sie mindestens einen
Worker, der die ID deklariert, bis diese Läufe beendet sind.

**Nach der Aktivierung.** Die Aktivierung lässt sich nicht rückgängig machen.
Ein Rollback auf Worker ohne die ID macht den Patch `unready`: Neue
Entscheidungen nehmen wieder den alten Zweig, und Läufe, die `1` oder `-1`
aufgezeichnet haben, benötigen weiterhin einen Worker, der die ID deklariert.
Sobald wieder jeder aktive Worker sie deklariert, nehmen neue Entscheidungen
den neuen Zweig, weil die Aktivierung weiterhin gilt. Behalten Sie den alten
Zweig in jedem Build, bis Sie den Patch als veraltet markieren, denn
Entscheidungen im Zustand `unready` verwenden ihn weiterhin. Ist der neue Zweig
selbst fehlerhaft, korrigieren Sie nach vorn mit einer neuen Änderungs-ID, die
Sie auf dieselbe Weise vormerken und aktivieren.

**Keine neuen Läufe mehr aufnehmen.** `DW_WORKFLOW_TURN_ENROLLMENT=false` auf
den bedienenden Knoten verhindert, dass neue Läufe aufgenommen werden, und
lehnt Anfragen zum Vormerken und Aktivieren ab. Läufe, die starten, während die
Einstellung ausgeschaltet ist, verwenden das ältere Historienformat und nehmen
daher den alten Zweig. Erfasste Läufe behalten ihre aufgezeichneten
Entscheidungen und benötigen weiterhin kompatible Worker.

Ein freigegebener Task wird nie zu einem Replay-Fehler. Eine tatsächliche
Abweichung der Historie, etwa durch geänderten Workflow-Code, nimmt weiterhin
den normalen Weg über [Replay-Fehler und Reparatur](../failures-and-recovery.md).

## Verwandte Seiten {#related}

- [Versionierung](../features/versioning.md): Änderungs-IDs, Marker und die
  Versionsnutzungsprüfung.
- [Worker-Kompatibilität und Routing](./worker-compatibility-routing.md)
- [Rollout von Worker-Build-IDs](./worker-build-id-rollout.md)
- [Vertrag für gestufte Workflow-Patches](https://github.com/durable-workflow/workflow/blob/main/docs/architecture/staged-workflow-patches.md)
