---
sidebar_position: 8
title: Heartbeats
description: Melden Sie, dass ein langlaufender Aktivitätsversuch noch aktiv ist, erneuern Sie seine Lease, zeichnen Sie Fortschritt auf und erfahren Sie von einem Abbruch, nach den Heartbeat-Regeln des Durable Workflow Server und mit den SDKs für Go, PHP, Python, Rust und TypeScript.
tags:
  - activities
  - heartbeats
  - timeouts
keywords:
  - Aktivitäts-Heartbeat
  - Heartbeat-Timeout
  - Aktivitätsfortschritt
  - Aktivitäts-Lease
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Heartbeats {#heartbeats}

Ein Heartbeat ist ein Aufruf, mit dem eine laufende Aktivität dem Server
mitteilt, dass ihr Versuch noch aktiv ist. Er erneuert die Lease des Versuchs,
setzt den Heartbeat-Timeout zurück, zeichnet optionalen Fortschritt auf und gibt
zurück, ob der Versuch anhalten soll. Senden Sie Heartbeats aus jeder Aktivität,
die länger als einige Sekunden läuft, und geben Sie ihr einen
Heartbeat-Timeout, damit ein abgestürzter oder hängender Worker schnell bemerkt
wird und nicht erst am Ende eines langen Start-to-Close-Timeouts. Der Versuch ist
dann verbraucht. Legen Sie deshalb eine
[Wiederholungsrichtlinie](../defining-workflows/activities.md#options) fest,
wenn ein anderer Worker übernehmen soll.

## Was der Server aufzeichnet {#what-the-server-records}

Ein Aktivitäts-Worker sendet Heartbeats mit
`POST /api/worker/activity-tasks/{task_id}/heartbeat`. Der Body enthält die
Versuchsabgrenzung der Übernahme (`lease_owner` und `activity_attempt_id`),
dazu `registration_token`, wenn die Registrierung des Workers eines
zurückgegeben hat, sowie die optionalen Fortschrittsfelder, die
[unten](#progress-snapshots) beschrieben sind. Jedes andere Feld lehnt der
Server mit `422 unsupported_request_field` ab.

Bei einem Heartbeat des Versuchs, der die Aktivität gerade hält, führt der
Server in einer Transaktion Folgendes aus:

- Er setzt die Zeit des letzten Heartbeats des Versuchs;
- er erneuert die Lease des Versuchs und die Lease seines Tasks für den
  Aktivitäts-Task-Timeout, standardmäßig 300 Sekunden
  (`DW_ACTIVITY_TASK_TIMEOUT`). Während der Lauf nach einer Abbruchanforderung
  aufräumt, dauert jede Erneuerung höchstens 10 Sekunden und reicht nie über die
  Aufräumfrist hinaus;
- er verschiebt die Heartbeat-Frist auf den Zeitpunkt, zu dem er den Heartbeat
  aufzeichnet, plus den `heartbeat_timeout` der Aktivität;
- er zeichnet ein `ActivityHeartbeatRecorded`-Ereignis mit dem Versuch, der
  Heartbeat-Zeit, dem neuen Lease-Ablauf und dem Fortschritt auf;
- er antwortet mit `can_continue: true`, `cancel_requested: false`,
  `heartbeat_recorded: true`, `lease_expires_at` und `last_heartbeat_at`.

Ein Heartbeat verschiebt niemals die Start-to-Close- oder
Schedule-to-Close-Frist, sodass ein Versuch durch Heartbeats nicht länger laufen
kann. Jeder angenommene Heartbeat fügt der Historie des Laufs ein Ereignis
hinzu. Senden Sie Heartbeats daher in einem festen Takt statt in einer engen
Schleife.

Wenn der Versuch nicht fortfahren kann, zeichnet der Server nichts auf und
antwortet mit `can_continue: false` und einem `reason`. `cancel_requested` ist
`true`, wenn die Aktivität wegen eines Abbruchs anhalten soll, zum Beispiel mit
dem Grund `run_cancelled`, `run_terminated`, `activity_cancelled` oder
`task_cancelled`. Ein geschlossener Lauf, ein geschlossener oder ersetzter
Versuch und eine abgelaufene Lease ergeben Gründe wie `run_closed`,
`attempt_closed`, `stale_attempt` und `lease_expired`. Ein Heartbeat von einem
Lease-Eigentümer, der den Versuch nicht mehr hält, wird mit `409` abgelehnt,
zum Beispiel `lease_owner_mismatch` oder `stale_attempt`. Ein verspäteter
Heartbeat gewinnt eine abgelaufene Lease niemals zurück.

## Heartbeats senden {#send-heartbeats}

Jedes Beispiel importiert eine Liste von Teilstücken, sendet nach jedem
Teilstück einen Heartbeat mit dem bisherigen Fortschritt und hält an, wenn der
Server meldet, dass der Versuch nicht fortfahren kann.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package imports

import (
	"context"

	"go.durable-workflow.com/sdk/worker"
)

type ImportInput struct {
	Chunks []string
}

func storeChunk(ctx context.Context, chunk string) error {
	// Write the chunk to the destination, idempotently.
	return nil
}

func importChunks(ctx context.Context, input ImportInput) (int, error) {
	total := float64(len(input.Chunks))
	for index, chunk := range input.Chunks {
		if err := storeChunk(ctx, chunk); err != nil {
			return 0, err
		}
		done := float64(index + 1)
		if err := worker.RecordActivityHeartbeat(ctx, worker.ActivityProgress{
			Message: "importing",
			Current: &done,
			Total:   &total,
			Unit:    "chunks",
		}); err != nil {
			return 0, err
		}
	}
	return len(input.Chunks), nil
}
```

`worker.RecordActivityHeartbeat` wartet auf die Antwort des Servers. Wenn der
Server den Versuch abbricht, endet der Kontext der Aktivität, und
`context.Cause(ctx)` ist `worker.ErrActivityCancelled`; übergeben Sie `ctx` an
die Aufrufe, die die Aktivität macht, damit auch diese anhalten. Siehe
[Aktivitäten in Go](https://go.durable-workflow.com/sdk/worker/#RecordActivityHeartbeat).

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Activity;
use DurableWorkflow\Worker\ActivityContext;

final class ImportActivities
{
    #[Activity('imports.import-chunks')]
    public function importChunks(ActivityContext $context, array $chunks): int
    {
        foreach ($chunks as $index => $chunk) {
            $this->storeChunk($chunk);
            $context->heartbeat(['chunks_done' => $index + 1, 'chunks_total' => count($chunks)]);
        }

        return count($chunks);
    }

    private function storeChunk(string $chunk): void
    {
        // Write the chunk to the destination, idempotently.
    }
}
```

`heartbeat()` sendet sein Array als Fortschritts-`details`. Es löst
`ActivityCancelled` aus, wenn der Server antwortet, dass der Versuch anhalten
muss; lassen Sie die Ausnahme weiterlaufen. Siehe
[Aktivitäts-Heartbeats in PHP](https://php.durable-workflow.com/build/failures-retries/#heartbeat-long-attempts).

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import activity


async def store_chunk(chunk):
    """Write the chunk to the destination, idempotently."""


@activity.defn(name="imports.import-chunks")
async def import_chunks(chunks):
    ctx = activity.context()
    for index, chunk in enumerate(chunks):
        await store_chunk(chunk)
        await ctx.heartbeat({"chunks_done": index + 1, "chunks_total": len(chunks)})
    return len(chunks)
```

`heartbeat()` sendet sein Dictionary als Fortschritts-`details`. Es löst bei
einem Abbruch `ActivityCancelled` aus und `ActivityWorkerLost`, wenn der Versuch
seine Autorität verloren hat; lassen Sie beide weiterlaufen. Eine synchrone
Aktivität verwendet `ctx.heartbeat_sync()`. Siehe
[Heartbeat-Anfragen in Python](https://python.durable-workflow.com/guides/activities/#long-activities).

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, ActivityError, Value, Worker};

async fn store_chunk(_chunk: &Value) -> durable_workflow::Result<()> {
    // Write the chunk to the destination, idempotently.
    Ok(())
}

pub fn register(worker: &mut Worker) {
    worker.register_activity("imports.import-chunks", |ctx, input| async move {
        let chunks = input.get(0).and_then(Value::as_array).cloned().unwrap_or_default();
        for (index, chunk) in chunks.iter().enumerate() {
            store_chunk(chunk).await?;
            let response = ctx
                .heartbeat(json!({"chunks_done": index + 1, "chunks_total": chunks.len()}))
                .await?;
            if response.should_stop() {
                return Err(ActivityError::new("ImportStopped", "the Server stopped this attempt").into());
            }
        }
        Ok(json!(chunks.len()))
    });
}
```

`heartbeat()` sendet seinen Wert als Fortschritts-`details` und gibt die
Antwort des Servers zurück. `should_stop()` ist wahr, wenn die Antwort
`cancel_requested` oder `can_continue: false` enthält. Siehe
[Aktivitäts-Heartbeats in Rust](https://rust.durable-workflow.com/durable_workflow/guide/activities/index.html#go-on-where-the-last-attempt-stopped).

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="import-chunks.ts"
import { defineActivity } from '@durable-workflow/sdk/workflow';
import { implementActivity } from '@durable-workflow/sdk/worker';

export const importChunks = defineActivity<[chunks: string[]], number>('imports.import-chunks', {
  startToCloseTimeout: 3_600,
  heartbeatTimeout: 30,
  retryPolicy: { maxAttempts: 5, backoffSeconds: [1, 5, 30] },
});

async function storeChunk(chunk: string, signal: AbortSignal): Promise<void> {
  // Write the chunk to the destination, idempotently, and stop when signal aborts.
  signal.throwIfAborted();
}

export const importChunksActivity = implementActivity(importChunks, async (ctx, chunks) => {
  for (const [index, chunk] of chunks.entries()) {
    await storeChunk(chunk, ctx.signal);
    await ctx.heartbeat({ message: 'importing', current: index + 1, total: chunks.length, unit: 'chunks' });
    ctx.signal.throwIfAborted();
  }
  return chunks.length;
});
```

Wenn der Server antwortet, dass der Versuch anhalten muss, bricht `ctx.signal`
mit einem `ActivityStopped`-Grund ab. Siehe
[`ctx.heartbeat()`](https://typescript.durable-workflow.com/api/sdk/worker/ActivityContext/#heartbeat).

</TabItem>
</Tabs>

## Einen Takt wählen {#heartbeat-cadence-and-receipts}

Die erste Heartbeat-Frist beginnt, wenn der Server den Versuch verleast, also
bevor der Worker den Task erhält und bevor Aktivitätscode läuft. Jeder
angenommene Heartbeat setzt die nächste Frist auf den Zeitpunkt, zu dem der
Server ihn aufgezeichnet hat, plus `heartbeat_timeout`. Das Senden der Anfrage
oder der Empfang ihrer Antwort startet kein neues Zeitfenster, daher verbrauchen
Anfragelatenz, Transportwiederholungen und Pausen im Worker alle das
Zeitfenster. Kommt kein Heartbeat rechtzeitig an, lässt der Server den Versuch
mit der Art `heartbeat` ablaufen und wiederholt ihn unter der
Wiederholungsrichtlinie der Aktivität; siehe
[Heartbeat-Timeout](./timeouts.md#heartbeat-timeout).

Wählen Sie einen Takt deutlich innerhalb des Timeouts und begrenzen Sie die
Arbeit zwischen zwei Heartbeats. Bei einem Timeout von 30 Sekunden kann ein
Heartbeat alle 10 Sekunden funktionieren, wenn jedes Arbeitsstück samt Anfrage
und deren Wiederholungen in die verbleibende Zeit passt. Messen Sie diese
Verzögerungen und lassen Sie Spielraum. Es gibt keinen automatischen
Fortschritts-Heartbeat und keine Bündelung: Die Aktivität sendet jeden Heartbeat
selbst. Heartbeats der Worker-Registrierung und Heartbeats von Workflow-Tasks
halten eine Aktivität nicht am Leben.

Eine Aktivität erfährt von einem Abbruch aus der Antwort auf einen Heartbeat.
Eine Aktivität, die nie Heartbeats sendet, läuft daher, bis sie zurückkehrt,
und der Server lehnt dann ihr verspätetes Ergebnis ab. Ein einzelner
blockierender Aufruf benötigt eine Hilfsfunktion, die Heartbeats sendet,
während er läuft; geben Sie dem Aufruf eine eigene Frist und beenden Sie die
Hilfsfunktion, wenn der Aufruf zurückkehrt. Python-Worker können der
[Anleitung für einen Hilfsthread](https://python.durable-workflow.com/guides/activities/#one-long-blocking-call)
folgen.

## Fortschritts-Snapshots {#progress-snapshots}

Ein Heartbeat kann auf der obersten Ebene seines Bodys einen
Fortschritts-Snapshot enthalten. Der Server prüft jedes Feld, das er erhält:

| Feld | Typ |
| --- | --- |
| `message` | String |
| `current` | Endliche Zahl |
| `total` | Endliche Zahl |
| `unit` | String |
| `details` | JSON-Objekt oder -Array |

Jeder andere Wert wird mit `422 invalid_heartbeat_progress` abgelehnt. Der
Server speichert den Snapshot an `ActivityHeartbeatRecorded` unter `progress`,
und Waterline sowie Historienexporte zeigen den neuesten für die Aktivität und
ihren Versuch.

`worker.ActivityProgress` des Go-SDK und die Heartbeat-Optionen des
TypeScript-SDK setzen alle fünf Felder. Die SDKs für PHP, Python und Rust senden,
was Sie an `heartbeat()` übergeben, als `details`. Halten Sie Snapshots klein und
für Menschen gedacht, etwa `2 of 5 chunks`; ein Heartbeat ist kein Log-Stream.

## Ab dem letzten Heartbeat fortsetzen {#acknowledged-checkpoint}

Ein wiederholter Versuch kann dort weitermachen, wo der vorherige aufgehört hat.
Wenn ein Worker die Fähigkeit `activity_heartbeat_resume` deklariert, nimmt der
Server `last_heartbeat_details` und `last_heartbeat_at` in die Übernahme jedes
Wiederholungsversuchs auf: die `details` des neuesten Heartbeats, den ein
früherer Versuch derselben Aktivität aufgezeichnet hat.

| SDK | Den letzten Heartbeat bei einer Wiederholung lesen |
| --- | --- |
| Go | `worker.LastActivityHeartbeat(ctx)`, das ohne aufgezeichneten Heartbeat nil zurückgibt, und `worker.ErrActivityHeartbeatResumeUnavailable`, wo der Claim keinen mitführen kann, etwa in einer lokalen Aktivität |
| PHP | `$context->lastHeartbeatCheckpoint()`, das ohne aufgezeichneten Heartbeat `null` zurückgibt |
| Python | `ctx.last_heartbeat_checkpoint()`, das ohne aufgezeichneten Heartbeat `None` zurückgibt |
| Rust | `ctx.last_heartbeat_checkpoint()`, das ohne aufgezeichneten Heartbeat `Ok(None)` zurückgibt |
| TypeScript | `ctx.lastHeartbeatCheckpoint()`, das ohne aufgezeichneten Heartbeat `null` zurückgibt und `ActivityHeartbeatResumeUnavailable` wirft, wo der Claim keinen mitführen kann, etwa in einer lokalen Aktivität |

Ein Heartbeat, dessen Antwort der Worker nie erhalten hat, wurde möglicherweise
aufgezeichnet oder auch nicht. Setzen Sie daher mit dem fort, was die Übernahme
meldet, nicht mit dem, was der vorherige Versuch gesendet zu haben glaubte. Die
Heartbeat-Details halten nur den eigenen Fortschritt der Aktivität fest: Eine externe
Operation hat ihren eigenen Commit-Punkt, verwenden Sie daher einen stabilen
Idempotenzschlüssel wieder und prüfen Sie den Beleg des Anbieters, bevor Sie sie
wiederholen. Wenn eine externe Operation exklusiven Besitz benötigt, lassen Sie
den Anbieter veraltete Fencing-Token ablehnen. Siehe
[Wiederholungen von Aktivitäten und Idempotenz](../constraints/execution-guarantees.md#activity-execution-is-at-least-once).
