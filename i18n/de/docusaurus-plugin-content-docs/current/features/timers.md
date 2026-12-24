---
sidebar_position: 4
title: Timer
description: Pausieren Sie einen Workflow mit einem dauerhaften Timer, den der Durable Workflow Server aufzeichnet und auslöst, im Go-, PHP-, Python-, Rust- und TypeScript-SDK, und lesen Sie Replay-sichere Workflow-Zeit.
tags:
  - timers
  - deterministic-time
  - waits
keywords:
  - dauerhafte Timer
  - deterministische Zeit
  - Workflow-Sleep
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Timer {#timers}

Ein dauerhafter Timer pausiert einen Workflow für eine bestimmte Zeitspanne.
Der Server verwaltet die Frist, sodass das Warten Worker-Neustarts,
Server-Neustarts und Bereitstellungen übersteht und kein Worker während des
Wartens einen Task hält. Verwenden Sie einen Timer für Verzögerungen,
Erinnerungen, Abfrageintervalle und Fristen.

## Was der Server aufzeichnet {#what-the-server-records}

Wenn Workflow-Code einen Timer startet, gibt der Worker einen
`start_timer`-Befehl mit einem Feld `delay_seconds` zurück. Der Server dann:

- verlangt, dass `delay_seconds` eine nicht negative ganze Zahl ist, und lehnt
  andernfalls den gesamten Abschluss des Workflow-Tasks ab;
- zeichnet ein `TimerScheduled`-Ereignis mit der ID des Timers, seiner
  Sequenz im Lauf, der Verzögerung und der Frist `fire_at` auf, die er beim
  Aufzeichnen des Befehls anhand seiner eigenen Uhr berechnet;
- zeichnet, sobald `fire_at` verstrichen ist, `TimerFired` auf und gibt dem Lauf
  einen neuen Workflow-Task, sodass der Workflow nach dem Timer fortfährt;
- zeichnet `TimerCancelled` für einen Timer auf, der noch aussteht, wenn der
  Lauf abgebrochen oder beendet wird, ein Timeout erreicht oder mit
  Continue-as-new fortgesetzt wird.

Eine Verzögerung von null ist sofort fällig. Ein fälliger Timer kann ausgelöst
werden; die Verfügbarkeit der Worker und der Rückstau bestimmen, wie schnell der
nächste Workflow-Task läuft. Ein Timer garantiert daher, dass der Workflow nicht
zu früh fortfährt, aber nicht, dass er zu einem exakten Zeitpunkt fortfährt.

Timer zählen gegen die Grenze für ausstehende Timer eines Laufs, standardmäßig
2.000; siehe [Strukturelle Grenzen](../constraints/structural-limits.md#pending-activities-children-and-timers).
Beim Replay gleicht der Worker jeden Timer mit seinen aufgezeichneten
Ereignissen ab. Ein Timer, den ein Lauf schon gestartet hat, behält seine
Verzögerung, wenn Sie die Verzögerung im Code ändern. Code, der einen Timer
entfernt, lässt das Replay von Läufen fehlschlagen, die ihn bereits aufgezeichnet
haben. Stellen Sie eine solche Änderung daher hinter einen
[Versionsmarker](./versioning.md).

## Einen Timer starten {#start-a-timer}

Jedes Beispiel wartet 24 Stunden und ruft dann die Aktivität `reminders.send`
auf.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package reminders

import (
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Reminder struct {
	UserID string
}

var SendReminder = dw.Activity[Reminder, string]("reminders.send")

func remindLater(ctx workflow.Context, input Reminder) (string, error) {
	if err := workflow.Sleep(ctx, 24*time.Hour); err != nil {
		return "", err
	}
	return workflow.CallActivity(ctx, SendReminder, input)
}
```

`workflow.Sleep` nimmt eine positive Dauer aus ganzen Sekunden entgegen. Geben
Sie seinen Fehler sofort zurück: Das SDK verwendet ihn, um den Workflow am Timer
anzuhalten.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class RemindLaterWorkflow
{
    #[Workflow('reminders.remind-later')]
    public function run(WorkflowContext $context, string $userId): string
    {
        $context->sleep('24 hours');

        return $context->activity('reminders.send', [$userId]);
    }
}
```

`sleep()` nimmt Sekunden als `int` oder `float`, einen String wie
`'30 minutes'` oder ein `DateInterval` entgegen. Siehe
[Dauerangaben im PHP-SDK](https://php.durable-workflow.com/build/workflows-activities/#durations).

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="reminders.remind-later")
class RemindLater:
    def run(self, ctx, user_id):
        yield ctx.sleep(24 * 60 * 60)
        return (yield ctx.schedule_activity("reminders.send", [user_id]))
```

`ctx.start_timer(seconds)` nimmt ganze Sekunden entgegen; `ctx.sleep(seconds)`
akzeptiert auch einen Float.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Worker};
use std::time::Duration;

pub fn register(worker: &mut Worker) {
    worker.register_workflow("reminders.remind-later", |ctx, input| async move {
        let user_id = input.get(0).cloned().unwrap_or_default();
        ctx.sleep(Duration::from_secs(24 * 60 * 60)).await?;
        ctx.activity("reminders.send", json!([user_id])).await
    });
}
```

`ctx.start_timer(duration)` ist derselbe Aufruf unter einem anderen Namen.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="remind-later.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const sendReminder = defineActivity<[userId: string], string>('reminders.send');

export const remindLater = defineWorkflow('reminders.remind-later', async (ctx, userId: string) => {
  await ctx.sleep(24 * 60 * 60);
  return await ctx.activity(sendReminder, userId);
});
```

`ctx.sleep(seconds)` nimmt eine ganze, nicht negative Anzahl von Sekunden
entgegen.

</TabItem>
</Tabs>

## Auflösung der Verzögerung {#delay-resolution}

Der Server speichert Verzögerungen in ganzen Sekunden. Jedes SDK wandelt seinen
Dauertyp um, bevor es den Befehl sendet:

| SDK | Akzeptierte Verzögerung | Umwandlung |
| --- | --- | --- |
| Go | `time.Duration` | Muss eine positive ganze Anzahl von Sekunden sein. |
| PHP | `int`, `float`, Dauer-String, `DateInterval` | Wird auf die nächste ganze Sekunde aufgerundet, sodass aus `0.1` der Wert `1` wird. |
| Python | `start_timer(int)`, `sleep(float)` | `sleep()` rundet auf die nächste ganze Sekunde auf. |
| Rust | `std::time::Duration` | Wird auf die nächste ganze Sekunde aufgerundet. |
| TypeScript | `number` | Muss eine ganze, nicht negative Anzahl von Sekunden sein. |

Gleichwertige Dauern zeichnen identische Historie auf, sodass `'30 minutes'`
und `1800` in PHP als derselbe Timer erneut abgespielt werden. Tests, die nicht
auf reale Zeit warten dürfen, können die Testwerkzeuge des SDK verwenden; siehe
[Tests](../testing.md).

Um mit einer Frist auf ein Signal oder eine Bedingung zu warten, kombinieren Sie
einen Timer mit dem Warten; siehe [Auf eine Bedingung
warten](./condition-waits.md). Um einen Timer gegen eine Aktivität oder einen
Kind-Workflow antreten zu lassen, siehe [Nebenläufigkeit](./concurrency.md).

## Workflow-Zeit lesen {#reading-deterministic-time}

Workflow-Code darf die Systemuhr nicht lesen, weil ein Replay Stunden später
eine andere Zeit sähe und einen anderen Zweig nehmen könnte. Verwenden Sie die
Replay-sichere Uhr des SDK, die bei jedem Replay dieselben Werte liefert:

| SDK | Replay-sichere Uhr |
| --- | --- |
| Go | `ctx.Now()` liefert die erneut abgespielte Workflow-Zeit. |
| PHP | `$context->replayNow()` liefert den Start des Laufs, danach die aufgezeichnete Zeit jedes verbrauchten dauerhaften Schritts. |
| Python | `ctx.replay_now()` schreitet wie in PHP fort; `ctx.now()` bleibt auf der Startzeit des Laufs. |
| Rust | `ctx.replay_now()` schreitet wie in PHP fort. |
| TypeScript | `ctx.now()` schreitet wie in PHP fort. |

Wiederholte Lesevorgänge zwischen zwei dauerhaften Schritten liefern denselben
Wert, sodass eine Schleife endet, die die Workflow-Zeit mit einer Frist
vergleicht. Wo die Uhren von PHP, Python und Rust eine Zeit nicht belegen
können, etwa direkt nach einem Seiteneffekt, lösen sie einen Fehler aus, statt
zu raten; siehe
[Replay-sichere Workflow-Zeit](https://rust.durable-workflow.com/durable_workflow/guide/versioning/index.html#the-time-in-a-workflow).
Die Uhr von TypeScript behält in diesen Fällen ihren letzten Wert; siehe
[`ctx.now()`](https://typescript.durable-workflow.com/api/sdk/workflow/WorkflowContext/#now).

Verwenden Sie die Workflow-Zeit nicht, um Ereignisse zu ordnen: Mehrere
Ereignisse können dieselbe Zeit tragen. Ordnen Sie sie nach dem Offset im
[Workflow-Stream](../polyglot/workflow-streams.md) oder nach einem
Workflow-lokalen Zähler.
