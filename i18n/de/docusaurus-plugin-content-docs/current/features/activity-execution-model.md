---
sidebar_position: 22
title: Ausführungsmodell für Aktivitäten
description: Wie der Durable Workflow Server eine Aktivität plant, verleast, wiederholt und aufzeichnet und wie lokale Aktivitäten, Worker-Sitzungen und Sticky Execution ändern, wo Arbeit läuft, in den SDKs für Go, PHP, Python, Rust und TypeScript.
tags:
  - activities
  - workers
  - execution
keywords:
  - Ausführungsmodell für Aktivitäten
  - Aktivitäts-Lease
  - lokale Aktivitäten
  - Worker-Sitzungen
  - Sticky Execution
  - Task-Zuteilung
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Ausführungsmodell für Aktivitäten {#activity-execution-model}

Eine Aktivität ist die Arbeitseinheit, die Seiteneffekte haben darf: ein
HTTP-Aufruf, ein Datenbank-Schreibvorgang, ein Datei-Upload. Workflow-Code
fordert sie an, der Server hält sie als dauerhaften Task, und ein Worker führt
sie unter einer Lease aus. Diese Seite verfolgt eine gewöhnliche Aktivität durch
den Server und beschreibt dann die drei Wege, zu ändern, wo Aktivitätsarbeit
läuft: lokale Aktivitäten, Worker-Sitzungen und Sticky Execution.

## Eine gewöhnliche Aktivität {#ordinary-activities}

Eine gewöhnliche Aktivität durchläuft diese Schritte:

1. Workflow-Code ruft eine Aktivität auf. Der Worker gibt einen
   `schedule_activity`-Befehl mit dem Aktivitätstyp, seinen Argumenten, einer
   optionalen Task-Queue, Timeouts, einer Wiederholungsrichtlinie und einer
   Abbruchrichtlinie zurück.
2. Wenn der Server den Abschluss des Workflow-Tasks annimmt, zeichnet er
   `ActivityScheduled` auf und erzeugt einen Aktivitäts-Task in der genannten
   Queue oder in der Queue des Workflows.
3. Ein Worker, der diese Queue abfragt und mit dem Build des Laufs kompatibel
   ist, übernimmt den Task. Der Server verleast den Versuch für den
   Aktivitäts-Task-Timeout, standardmäßig 300 Sekunden, zeichnet
   `ActivityStarted` auf und sendet dem Worker die Argumente, die
   Wiederholungsrichtlinie, die Fristen und die Identität der Aktivität.
4. Der Worker führt den Aktivitätscode aus. [Heartbeats](./heartbeats.md)
   erneuern die Lease und melden Fortschritt.
5. Der Worker schließt den Versuch ab oder lässt ihn fehlschlagen. Der Server
   zeichnet `ActivityCompleted` oder `ActivityFailed` auf und gibt dem Lauf einen
   Workflow-Task, sodass der Workflow-Code mit dem Ergebnis oder dem Fehler
   fortfährt.

Sind nach der
[Wiederholungsrichtlinie](../polyglot/activity-options.md#default-attempts) noch
Versuche übrig, zeichnet der Server bei einem wiederholbaren Fehlschlag, einer
abgelaufenen Lease oder einem Timeout (außer Schedule-to-Close) stattdessen `ActivityRetryScheduled` auf,
und ein neuer Versuch wartet seinen Backoff in der Task-Queue ab. Ohne Richtlinie
gibt es nur einen Versuch. `ActivityTimedOut` zeichnet einen
Timeout auf, der die Aktivität beendet, und `ActivityCancelled` einen Abbruch.
Ein Abschluss oder Fehlschlag von einem Versuch, dessen Lease abgelaufen ist
oder den ein neuerer Versuch ersetzt hat, wird abgelehnt, sodass immer nur ein
Ergebnis aufgezeichnet wird.

Jeder kompatible Worker an der Queue kann jeden Versuch ausführen, daher kann
eine Wiederholung auf einem anderen Prozess, Host oder Build landen, nachdem ein
früherer Versuch seine Arbeit bereits erledigt hat. Machen Sie die Aktivität
deshalb idempotent, mit ihrer logischen Aktivitätsausführungs-ID als Schlüssel, die über Wiederholungen hinweg
gleich bleibt, oder mit einem fachlichen Schlüssel. Siehe
[Ausführungsgarantien](../constraints/execution-guarantees.md#activity-execution-is-at-least-once),
[Aktivitätsoptionen](../polyglot/activity-options.md) und
[Task-Zuordnung und -Zuteilung](../polyglot/task-matching-dispatch.md).

## Wo Aktivitätsarbeit läuft {#placement}

Der Server bietet drei Änderungen am gewöhnlichen Modell. Jede ist ein Vertrag
zwischen dem Server und dem Worker: Ein Worker, der sie nicht unterstützt,
überlässt die Arbeit einem Worker, der es tut, und die Korrektheit hängt nie
davon ab, dass ein bestimmter Prozess weiterläuft.

| Primitiv | Was sich ändert | Go | PHP | Python | Rust | TypeScript |
| --- | --- | --- | --- | --- | --- | --- |
| [Lokale Aktivitäten](./local-activities.md) | Die Aktivität läuft innerhalb des Workflow-Tasks auf dem Worker, der ihn hält, ohne Aktivitäts-Task. | 1.10.0 und neuer, mit Aktivierung im Worker | Ja | Ja | 3.1.0 und neuer, mit Aktivierung im Worker | Ja, außerhalb von Abbruchbereichen und Kombinatoren |
| [Worker-Sitzungen](./worker-sessions.md) | Eine Folge gewöhnlicher Aktivitäten läuft auf dem einen Worker, der eine Sitzungs-Lease hält. | 1.14.0 und neuer, mit Aktivierung im Worker | Ja | Ja | 3.2.0 und neuer, mit Aktivierung im Worker | 0.4.0 und neuer, mit Aktivierung im Worker |
| [Sticky Execution](./sticky-execution.md) | Ein Worker hält den Replay-Zustand eines Laufs zwischen Workflow-Tasks im Speicher. | 1.13.0 und neuer, mit Aktivierung im Worker | Ja | Begrenzter Cache, per Aktivierung | Begrenzter Cache, per Aktivierung | 0.4.0 und neuer, standardmäßig eingeschaltet |

Die Fähigkeiten, die jedes SDK aushandelt, zeigt die Unterstützungsmatrix unter
[Portable Worker-Affinität](../polyglot/portable-worker-affinity.md).

## Gewöhnliche und lokale Aktivitäten {#ordinary-and-local}

Jedes Beispiel ruft die Aktivität `orders.price` als gewöhnliche Aktivität auf
und dann `orders.validate` als lokale Aktivität. Die lokale Aktivität muss auf
demselben Worker wie der Workflow registriert sein.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID string
}

var (
	Price    = dw.Activity[Order, float64]("orders.price")
	Validate = dw.Activity[Order, bool]("orders.validate")
)

func priceOrder(ctx workflow.Context, order Order) (float64, error) {
	price, err := workflow.CallActivity(ctx, Price, order)
	if err != nil {
		return 0, err
	}
	if _, err := workflow.CallLocalActivity(ctx, Validate, order); err != nil {
		return 0, err
	}
	return price, nil
}
```

Der Worker aktiviert dies mit `worker.Config{LocalActivities: true}`. Siehe
[Lokale Aktivitäten in Go](../polyglot/go.md#local-activities).

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class PriceOrderWorkflow
{
    #[Workflow('orders.price-order')]
    public function run(WorkflowContext $context, string $orderId): float
    {
        $price = $context->activity('orders.price', [$orderId]);
        $context->localActivity('orders.validate', [$orderId]);

        return $price;
    }
}
```

`localActivity()` nimmt Wiederholungs- und Timeout-Optionen als drittes
Argument entgegen, aber keine Task-Queue.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="orders.price-order")
class PriceOrder:
    def run(self, ctx, order_id):
        price = yield ctx.schedule_activity("orders.price", [order_id])
        yield ctx.local_activity("orders.validate", [order_id])
        return price
```

`local_activity()` nimmt `retry_policy`, `start_to_close_timeout`,
`schedule_to_close_timeout`, `heartbeat_timeout` und `cancellation_policy`
entgegen.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("orders.price-order", |ctx, input| async move {
        let order_id = input.get(0).cloned().unwrap_or_default();
        let price = ctx.activity("orders.price", json!([order_id.clone()])).await?;
        ctx.local_activity("orders.validate", json!([order_id])).await?;
        Ok(price)
    });
}
```

Der Worker aktiviert dies mit `.local_activities(true)`.
`local_activity_with_options()` nimmt ein `LocalActivityOptions` entgegen.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="price-order.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const price = defineActivity<[orderId: string], number>('orders.price');
const validate = defineActivity<[orderId: string], boolean>('orders.validate');

export const priceOrder = defineWorkflow('orders.price-order', async (ctx, orderId: string) => {
  const amount = await ctx.activity(price, orderId);
  await ctx.localActivity(validate, orderId);
  return amount;
});
```

Eine lokale Aktivität benötigt die Server-Fähigkeit `local_activities` und läuft
nur im Root-Bereich, außerhalb von Kombinatoren. Siehe
[Lokale Aktivitäten in TypeScript](../polyglot/typescript.md#local-activities).

</TabItem>
</Tabs>

## Lokale Aktivitäten {#local-activities}

Eine lokale Aktivität läuft auf dem Worker, der den Workflow-Task hält,
während er ihn hält. Der Worker sendet das Ergebnis und jeden Versuch mit dem
Abschluss des Tasks als `record_local_activity`-Befehl, und der Server zeichnet
dieselben Aktivitätsereignisse auf wie bei einer gewöhnlichen Aktivität,
markiert mit `execution_mode: local`. Ein späterer Workflow-Task spielt das
aufgezeichnete Ergebnis erneut ab, ohne die Aktivität erneut auszuführen.

Es gibt keinen Aktivitäts-Task, keine Task-Queue und keine eigene Lease: Der
Worker erneuert die Lease des Workflow-Tasks, während die Aktivität läuft, und
Wiederholungen warten, während er den Task hält. Verliert der Worker den Task,
bevor er abgeschlossen ist, führt der nächste Worker die Aktivität erneut von
Anfang an aus. Verwenden Sie lokale Aktivitäten nur für kurze, idempotente
Arbeit, etwa eine Validierung oder einen Cache-Lesezugriff, die keine eigene
Queue und keine eigene Worker-Flotte benötigt.

## Worker-Sitzungen {#worker-sessions}

Eine Worker-Sitzung bindet eine Folge gewöhnlicher Aktivitäten an einen Worker,
für Arbeit, die etwas Lokales dieses Prozesses wiederverwenden muss, etwa eine
GPU, ein eingehängtes Volume oder ein geladenes Modell. Ein Worker verleast eine
benannte Sitzung, erneuert sie mit Heartbeats und schließt sie. Der Server
bietet die Aktivitäten einer Sitzung nur dem Worker an, der die Sitzungs-Lease
hält, und nur einer Registrierung, die `worker_sessions` unterstützt.

Jede Aktivität in einer Sitzung bleibt eine gewöhnliche Aktivität mit eigenem
Task, eigener Lease, eigenen Timeouts, Wiederholungen und Ereignissen. Die
Sitzung schränkt nur ein, welcher Worker sie ausführt. Siehe
[Worker-Sitzungen](./worker-sessions.md).

## Sticky Execution {#sticky-execution}

Sticky Execution hält den Replay-Zustand eines Laufs zwischen Workflow-Tasks
warm im Speicher eines Workers. Ein Abschluss eines Workflow-Tasks kann den Lauf
für eine Weile für diesen Worker beanspruchen. Das Routing ändert sich nicht:
Jeder berechtigte Worker kann den nächsten Task des Laufs übernehmen, und die
Übernahme teilt dem Worker mit, ob er den Lauf in seinem Cache finden oder ihn
aus der Historie erneut abspielen soll. Die Korrektheit beruht immer auf dem
Replay aus der Historie nach einem Cache-Fehltreffer, einem Neustart, einem
Drain oder einem Rollout. Workflow-Code darf daher keinen Zustand außerhalb der
Historie halten. Siehe [Sticky Execution](./sticky-execution.md).

## Ein Primitiv wählen {#choosing-a-primitive}

- Legen Sie deterministische Verzweigungen und Berechnungen in Workflow-Code.
- Verwenden Sie einen [Seiteneffekt](./side-effects.md), um einen
  nichtdeterministischen Wert wie eine zufällige ID aufzuzeichnen, der weder
  Wiederholung noch Timeout noch Heartbeat benötigt.
- Verwenden Sie eine lokale Aktivität für kurze, wiederholbare Arbeit, die als
  Aktivität in der Historie erscheinen soll, aber kein Queue-Routing benötigt.
- Verwenden Sie eine gewöhnliche [Aktivität](../defining-workflows/activities.md)
  für entfernte Aufrufe, langsame E/A, CPU-intensive Arbeit, dedizierte
  Worker-Flotten oder Arbeit, die den Verlust des Workers des Workflows
  überstehen muss.
- Verwenden Sie eine Worker-Sitzung, wenn mehrere gewöhnliche Aktivitäten auf
  demselben Worker laufen müssen.
