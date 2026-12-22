---
sidebar_position: 10
description: Wie der Durable Workflow Server, Task-Queues und Worker einen Workflow ausführen, seine Historie aufzeichnen und ihn erneut abspielen, vom Start bis zum Abschluss.
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';
import ThemedImage from '@site/src/components/ThemedImage';

# Funktionsweise {#how-it-works}

Der Durable Workflow Server speichert die Historie jedes Workflows und übergibt
Arbeit über Task-Queues an Worker. Worker sind Ihre Prozesse, geschrieben mit
dem Go-, PHP-, Python-, Rust- oder TypeScript-SDK. Sie fragen den Server über
HTTP ab, führen Workflow- und Aktivitätscode aus und melden die Ergebnisse. Der
Server führt niemals Ihren Code aus; Ihre Worker schreiben niemals in die
Datenbank des Servers.

## Der Server {#the-server}

Der Server verwaltet den dauerhaften Zustand jedes Workflows:

- **Historie.** Jeder Lauf hat eine geordnete, nur erweiterbare Liste
  typisierter Ereignisse, etwa `WorkflowStarted`, `ActivityScheduled`,
  `ActivityCompleted`, `TimerFired`, `SignalReceived` und `WorkflowCompleted`.
  Der Server speichert sie in seiner SQLite-, PostgreSQL- oder MySQL-Datenbank.
- **Tasks.** Ein Workflow-Task fordert einen Worker auf zu entscheiden, was ein
  Lauf als Nächstes tut. Ein Aktivitäts-Task fordert einen Worker auf, einen
  Aktivitätsversuch auszuführen. Jeder Task gehört zu einer Task-Queue, und der
  Server verleast ihn jeweils an genau einen Worker.
- **Timer und Fristen.** Der Server löst dauerhafte Timer selbst aus und setzt
  Aktivitäts-, Lauf- und Ausführungs-Timeouts selbst durch, sodass sie auch
  gelten, wenn kein Worker läuft.
- **Validierung.** Der Server prüft jeden Start, jedes Signal, jedes Update und
  jeden Workflow-Task-Abschluss, bevor er ihn aufzeichnet, und lehnt Arbeit ab,
  die eine [strukturelle Grenze](./constraints/structural-limits.md) verletzen
  würde.

## Worker und Task-Queues {#workers-and-task-queues}

Ein Worker registriert die Workflow- und Aktivitätstypen, die er ausführen
kann, und fragt eine Task-Queue per Long-Polling ab. Wenn ein Task bereit ist,
verleast der Server ihn an einen abfragenden Worker:

- Bei einem **Workflow-Task** erhält der Worker die Historie des Laufs, führt
  die Workflow-Funktion dagegen aus und schließt den Task mit einer Liste von
  Befehlen ab, etwa `schedule_activity`, `start_timer` oder
  `complete_workflow`. Der Server zeichnet die Befehle in einer Transaktion als
  Historienereignisse auf und erzeugt die Tasks, die sie benötigen.
- Bei einem **Aktivitäts-Task** führt der Worker die Aktivität aus und schließt
  den Task mit ihrem Ergebnis oder Fehlschlag ab. Der Server zeichnet das
  Ergebnis auf und erzeugt einen Workflow-Task, damit der Workflow fortfahren
  kann.

Ein Worker sendet für lange Tasks Heartbeats. Läuft die Lease eines
Workflow-Tasks ab, bietet der Server den Task einem anderen Worker an. Läuft die
Lease einer Aktivität ab, ist dieser Versuch verbraucht, und der Server plant nur
dann einen weiteren ein, wenn die
[Wiederholungsrichtlinie](./polyglot/activity-options.md#default-attempts) das
erlaubt. Den Wire-Vertrag beschreibt
das [Worker-Protokoll](./polyglot/worker-protocol.md).

## Replay {#replay}

Ein Workflow ist kein langlaufender Prozess. Zwischen Tasks hält ihn kein
Worker im Speicher. Jeder Workflow-Task spielt den Lauf aus seiner Historie
erneut ab: Das SDK führt die Workflow-Funktion von Anfang an aus, und jeder
dauerhafte Aufruf, den die Historie bereits beantwortet, gibt sofort sein
aufgezeichnetes Ergebnis zurück. Erreicht die Funktion einen Aufruf, den die
Historie noch nicht beantwortet hat, sendet das SDK ihn als neuen Befehl an den
Server, und der Workflow-Task endet.

Replay ermöglicht es einem Workflow, Worker-Neustarts, Bereitstellungen und
Maschinenausfälle zu überstehen, ohne seine Position zu verlieren. Es ist auch
der Grund, warum Workflow-Code
[deterministisch](./constraints/workflow-constraints.md) sein muss: Replay muss
dieselben Aufrufe in derselben Reihenfolge ausführen. Ein Worker kann den
Zustand eines Laufs zur Optimierung zwischen Tasks im Speicher halten, was
[Sticky Execution](./features/sticky-execution.md) genannt wird, aber ein Cold
Replay liefert immer dasselbe Ergebnis.

## Beispiel {#example}

Dieser Workflow reserviert Lagerbestand und belastet dann den Kunden.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID     string
	Amount int64
}

var (
	ProcessOrder = dw.Workflow[Order, string]("orders.process")
	Reserve      = dw.Activity[Order, string]("orders.reserve")
	Charge       = dw.Activity[Order, string]("orders.charge")
)

func processOrder(ctx workflow.Context, order Order) (string, error) {
	if _, err := workflow.CallActivity(ctx, Reserve, order); err != nil {
		return "", err
	}
	return workflow.CallActivity(ctx, Charge, order)
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class OrderWorkflow
{
    #[Workflow('orders.process')]
    public function run(WorkflowContext $context, string $orderId, int $amount): string
    {
        $context->activity('orders.reserve', [$orderId]);

        return $context->activity('orders.charge', [$orderId, $amount]);
    }
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="orders.process")
class OrderWorkflow:
    def run(self, ctx, order_id, amount):
        yield ctx.schedule_activity("orders.reserve", [order_id])
        return (yield ctx.schedule_activity("orders.charge", [order_id, amount]))
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("orders.process", |ctx, input| async move {
        let order_id = input.get(0).cloned().unwrap_or_default();
        ctx.activity("orders.reserve", json!([order_id])).await?;
        ctx.activity("orders.charge", input).await
    });
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="process-order.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const reserve = defineActivity<[orderId: string], string>('orders.reserve');
const charge = defineActivity<[orderId: string, amount: number], string>('orders.charge');

export const processOrder = defineWorkflow('orders.process', async (ctx, orderId: string, amount: number) => {
  await ctx.activity(reserve, orderId);
  return ctx.activity(charge, orderId, amount);
});
```

</TabItem>
</Tabs>

## Ablauf {#sequence}

<ThemedImage
  lightSrc="https://mermaid.ink/img/pako:eNqtk8FugzAMhl_FyrndA3CYhNh5Fw5ckKoscUvUkDDHaVdVffclpVRlTJM2jQuR_f32bwfOQnmNogAR8D2iU_hi5I5k3zpIzyCJjTKDdAwVyACVNeh4maxzskY6IC2TTU42nvZb649wTIfvqDJTpWJzMHyaUdX6-bkuIHCiwZNGCk8DeYUhjEC9TkRVXEW5x8boFVB06T0CzVhh8NbeIWAZ9g_6prhG4Gi4g84E9nSaqZXvB4uMyYnqUEeLGznZvbkiDHkHo6x8aHoHvzQti5-kU8fRUyKi5T8OtI2JnE316lNhny4MEkg4WJnceeAOweEHg44k3yyCktb-dg-qk7RbruF6KXNmdS_3b4MtbE6nzVSwdWIFokfqpdH54z9nZSvS7D22KdAKjVuZty1ad8mwjOzrk1MpyRSTbREHLXn6XW7hyydtwRxk?type=png"
  darkSrc="https://mermaid.ink/img/pako:eNqtk8FugzAMhl_FyrndA3CYhNh5Fw5ckKoscUvUkDAnaVdVffc5pVRlTJM2jQuR_f32bwfOQnmNogAR8D2hU_hi5I5k3zrgZ5AUjTKDdBEqkAEqa9DFZbLOyRrpgLRMNjnZeNpvrT_CkQ_fUWWmShXNwcTTjKrWz891ASEyDZ40UngayCsMYQTqNRNVcRXlHhujV0DJ8XsEmrHC4K29QxBl2D_om-IagaOJHXQmRE-nmVr5frAYkZ2oDnWyuJGT3ZsrwpB3MMrKh6Z38EvTsvhJOnUcPTGRbPzjQNvE5GyqV8-FPV8YMEg4WMnuPMQOweFHBJ1IvlkEJa397R5UJ2m3XMP1UubM6l7u3wZb2JxOm6lg68QKRI_US6Pzx3_Oylbw7D22HGiFlrRvResumZQp-vrkFGciJfYs0qBlnP6VW_jyCQ5BGyE?type=png"
  lightLink="https://mermaid.live/edit#pako:eNqtk8FugzAMhl_FyrndA3CYhNh5Fw5ckKoscUvUkDDHaVdVffclpVRlTJM2jQuR_f32bwfOQnmNogAR8D2iU_hi5I5k3zpIzyCJjTKDdAwVyACVNeh4maxzskY6IC2TTU42nvZb649wTIfvqDJTpWJzMHyaUdX6-bkuIHCiwZNGCk8DeYUhjEC9TkRVXEW5x8boFVB06T0CzVhh8NbeIWAZ9g_6prhG4Gi4g84E9nSaqZXvB4uMyYnqUEeLGznZvbkiDHkHo6x8aHoHvzQti5-kU8fRUyKi5T8OtI2JnE316lNhny4MEkg4WJnceeAOweEHg44k3yyCktb-dg-qk7RbruF6KXNmdS_3b4MtbE6nzVSwdWIFokfqpdH54z9nZSvS7D22KdAKjVuZty1ad8mwjOzrk1MpyRSTbREHLXn6XW7hyydtwRxk"
  darkLink="https://mermaid.live/edit#pako:eNqtk8FugzAMhl_FyrndA3CYhNh5Fw5ckKoscUvUkDAnaVdVffc5pVRlTJM2jQuR_f32bwfOQnmNogAR8D2hU_hi5I5k3zrgZ5AUjTKDdBEqkAEqa9DFZbLOyRrpgLRMNjnZeNpvrT_CkQ_fUWWmShXNwcTTjKrWz891ASEyDZ40UngayCsMYQTqNRNVcRXlHhujV0DJ8XsEmrHC4K29QxBl2D_om-IagaOJHXQmRE-nmVr5frAYkZ2oDnWyuJGT3ZsrwpB3MMrKh6Z38EvTsvhJOnUcPTGRbPzjQNvE5GyqV8-FPV8YMEg4WMnuPMQOweFHBJ1IvlkEJa397R5UJ2m3XMP1UubM6l7u3wZb2JxOm6lg68QKRI_US6Pzx3_Oylbw7D22HGiFlrRvResumZQp-vrkFGciJfYs0qBlnP6VW_jyCQ5BGyE"
  alt="Sequenzdiagramm: Ein Client startet orders.process; der Workflow-Worker ruft einen Workflow-Task ab und plant orders.reserve; ein Aktivitäts-Worker führt die Aktivität aus; der Workflow-Worker spielt die Historie erneut ab und plant orders.charge; nach deren Abschluss spielt der Workflow-Worker erneut ab und schließt den Workflow ab."
/>

1. Ein Client startet `orders.process`. Der Server zeichnet `WorkflowStarted`
   auf, erzeugt den ersten Workflow-Task und gibt die Workflow-ID und die
   Lauf-ID zurück.
2. Ein Workflow-Worker fragt die Task-Queue ab und erhält den Task mit der
   Historie des Laufs. Die Workflow-Funktion erreicht `orders.reserve`, das die
   Historie noch nicht beantwortet hat, also schließt der Worker den Task mit
   einem `schedule_activity`-Befehl ab. Der Server zeichnet
   `ActivityScheduled` auf und erzeugt einen Aktivitäts-Task.
3. Ein Aktivitäts-Worker fragt ab, führt `orders.reserve` aus und schließt den
   Task ab. Der Server zeichnet `ActivityCompleted` auf und erzeugt einen
   Workflow-Task.
4. Ein Workflow-Worker erhält den Task mit der vollständigen Historie und
   spielt die Funktion von Anfang an erneut ab. `orders.reserve` gibt sein
   aufgezeichnetes Ergebnis zurück, ohne erneut zu laufen, und die Funktion
   erreicht `orders.charge`. Der Worker plant diese Aktivität, und ein
   Aktivitäts-Worker führt sie wie zuvor aus.
5. Der letzte Workflow-Task spielt beide aufgezeichneten Ergebnisse erneut ab,
   die Funktion kehrt zurück, und der Worker schließt den Task mit
   `complete_workflow` ab. Der Server zeichnet `WorkflowCompleted` auf, und der
   Lauf wird geschlossen.

Derselbe Worker-Prozess kann sowohl Workflow- als auch Aktivitäts-Tasks
abfragen; das Diagramm zeigt sie getrennt, weil der Server jeden Task einem
anderen Worker übergeben kann.

## Ausführungsgarantien {#execution-guarantees}

- **Workflow-Code wird erneut abgespielt.** Die erneute Zustellung eines
  Workflow-Tasks rekonstruiert den Zustand aus der Historie und führt den
  deterministischen Workflow-Code erneut aus. Replay wiederholt keine externen
  Effekte.
- **Aktivitäten können mehr als einmal laufen.** Die Wiederholungsrichtlinie legt
  fest, wie viele Versuche eine Aktivität bekommt:
  [einen, sofern Sie nicht mehr festlegen](./polyglot/activity-options.md#default-attempts).
- **Die Identität einer Aktivität ist dauerhaft.** `activity_execution_id`
  benennt eine logische Aktivität über alle Wiederholungen hinweg, und
  `activity_attempt_id` benennt einen einzelnen Versuch. Verwenden Sie
  `activity_execution_id` als Standard-Idempotenzschlüssel für entfernte
  Systeme.

Den vollständigen Vertrag beschreiben
[Ausführungsgarantien und Idempotenz](./constraints/execution-guarantees.md),
das [Ausführungsmodell für Aktivitäten](./features/activity-execution-model.md)
und [Fehler und Wiederherstellung](./failures-and-recovery.md).
