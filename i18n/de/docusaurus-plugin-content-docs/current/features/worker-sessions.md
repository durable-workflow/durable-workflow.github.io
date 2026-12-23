---
sidebar_position: 24
title: Worker-Sitzungen
description: Führen Sie eine Folge von Aktivitäten auf einem Worker aus, der eine Sitzungs-Lease hält, für GPU-Speicher, lokale Dateien oder anderen prozesslokalen Zustand, mit den Regeln für Lease, Zulassung und Verlust des Halters, die der Durable Workflow Server durchsetzt, im Go-, PHP-, Python-, Rust- und TypeScript-SDK.
tags:
  - activities
  - workers
  - affinity
  - operations
keywords:
  - Worker-Sitzungen
  - Aktivitätsaffinität
  - GPU-Worker
  - Worker mit lokalem Dateisystem
  - Sitzungen im Worker-Protokoll
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';
import SdkSupport from '@site/src/components/SdkSupport';

# Worker-Sitzungen {#worker-sessions}

Eine Worker-Sitzung führt eine Folge von Aktivitäten auf einem Worker aus.
Verwenden Sie eine, wenn mehrere Aktivitätsschritte etwas teilen, das ein
einzelner Prozess hält: ein in den GPU-Speicher geladenes Modell, auf eine
lokale Festplatte heruntergeladene Dateien oder eine offene Verbindung zu einem
Gerät. Der Server gibt die Sitzung jeweils genau einem Worker und bietet die
Aktivitäten der Sitzung nur diesem Worker an, solange dessen Lease gilt.

Eine Sitzung macht Prozessspeicher nicht dauerhaft. Geht der Worker verloren,
der sie hält, kann ein anderer Worker die Sitzung übernehmen und muss neu
aufbauen, was der verlorene Worker gehalten hat.

## Was der Server aufzeichnet und durchsetzt {#what-the-server-records-and-enforces}

Ein Workflow nennt bei jeder Aktivität, die in einer Sitzung laufen muss, diese
Sitzung. Der `schedule_activity`-Befehl enthält ein `worker_session`-Objekt,
und der Server zeichnet es mit den Optionen der Aktivität auf:

| Feld | Standard | Grenze |
| --- | --- | --- |
| `session_id` | Erforderlich | Nicht leer; eindeutig im Namespace. |
| `queue` | Die Task-Queue der Aktivität | Muss mit der Queue der Aktivität übereinstimmen, wenn beide gesetzt sind. |
| `requirements` | Keine | Fähigkeits-Strings wie `gpu:nvidia-l4` oder `fs:documents`. |
| `lease_seconds` | 120 | Höchstens 86.400. |
| `ttl_seconds` | 1.800 | Höchstens 2.592.000 (30 Tage). |
| `max_concurrent_activities` | 1 | Höchstens 1.000. |
| `create_if_missing` | `true` | |
| `allow_reacquire_after_failure` | `true` | |

Der Server bietet die Aktivität einer Sitzung nur einem Worker an, der:

- Worker-Protokoll `1.8` oder neuer verwendet;
- die Fähigkeit `worker_sessions` registriert und in seinem
  Fähigkeitsmanifest als unterstützt markiert hat;
- die Task-Queue der Sitzung abfragt;
- jede Anforderung der Sitzung in den `capabilities` seiner Registrierung
  aufführt;
- die Sitzung hält oder sie erstellen oder übernehmen kann.

Das Queue-Routing kommt zuerst, sodass eine Sitzung eine Aktivität niemals in
eine andere Queue verschiebt. Jede Worker-Registrierung begrenzt außerdem mit
`max_concurrent_worker_sessions`, wie viele Sitzungen sie gleichzeitig hält.

### Eine Sitzung halten {#holding-a-session}

Höchstens ein Worker hält zu einem Zeitpunkt eine Sitzungs-Lease. Der Server
gibt die Lease einem Worker, wenn eine dieser Bedingungen zutrifft:

- es existiert keine Sitzung mit dieser ID und `create_if_missing` ist true.
  Die erste zugelassene Aktivität erstellt sie;
- der Worker hält sie bereits;
- die Lease der Sitzung ist abgelaufen oder ihr Halter ging verloren, und
  `allow_reacquire_after_failure` ist true.

Ein Worker kann die Sitzung auch selbst erstellen, bevor er abfragt, mit
`POST /api/worker/sessions`. Der Server lehnt diese Anfrage für einen Worker,
der sich nicht registriert hat, mit `worker_not_registered` ab, und mit
`session_queue_mismatch`, wenn die Queue der Sitzung nicht die des Workers ist.

Die Sitzungs-Lease ersetzt nicht die eigene Lease der Aktivität. Jeder Versuch
hat weiterhin eigene Versuchs-ID, Lease, Heartbeats, Timeouts und ein eigenes
Ergebnis, und ein verspätetes Ergebnis eines abgelösten Versuchs wird wie bei
jeder Aktivität abgelehnt.

### Lebenszyklus {#lifecycle}

| Ereignis | Wirkung |
| --- | --- |
| Eine Aktivität in der Sitzung sendet einen Heartbeat | Erneuert die Sitzungs-Lease und die Versuchs-Lease. |
| `POST /api/worker/sessions/{sessionId}/heartbeat` | Erneuert die Sitzungs-Lease ohne Aktivität. |
| `DELETE /api/worker/sessions/{sessionId}` | Schließt die Sitzung. |
| Die Lease wird nicht rechtzeitig erneuert | Die Sitzung wird `expired`. |
| Die Registrierung des Halters veraltet oder verschwindet | Die Sitzung wird `orphaned`. |
| Die absolute TTL verstreicht | Die Sitzung endet mit `ttl_expired`. |

Das Schließen einer Sitzung und das Erreichen ihrer TTL beenden diese
Sitzungs-ID endgültig: Eine spätere Aktivität darin startet nie und endet an
ihrem Schedule-to-Start- oder Schedule-to-Close-Timeout. Geben Sie
Sitzungsaktivitäten einen dieser Timeouts, und verwenden Sie für neue Arbeit
eine neue Sitzungs-ID. Eine abgelaufene oder verwaiste Sitzung kann übernommen
werden, wenn `allow_reacquire_after_failure` true ist. Der neue Halter behält
die ursprüngliche TTL der Sitzung; das Erneuern einer Lease verlängert sie nie.

Der Server prüft Lease und TTL einer Sitzung, wenn er die Sitzung liest, sodass
sich ein Status beim nächsten Lesen nach Ablauf der Frist ändert, nicht genau
zu diesem Zeitpunkt.

Wenn der Server einem Worker keine Sitzung geben kann, antwortet er mit einem
dieser Gründe:

| Grund | Bedeutung |
| --- | --- |
| `worker_sessions_unavailable` | Der Worker verwendet ein Protokoll älter als `1.8`. |
| `session_requirements_not_met` | Die Fähigkeiten des Workers decken die Anforderungen der Sitzung nicht ab. |
| `session_owned_by_another_worker` | Ein anderer Worker hält eine gültige Lease. |
| `session_missing` | Es existiert keine Sitzung, und `create_if_missing` ist false. |
| `session_closed` | Die Sitzung wurde geschlossen und kann nicht wieder geöffnet werden. |
| `session_reacquire_disallowed` | Der Halter ging verloren, und `allow_reacquire_after_failure` ist false. |
| `session_activity_limit_exceeded` | Die Sitzung führt bereits `max_concurrent_activities` Versuche aus. |
| `worker_session_limit_exceeded` | Der Worker hält bereits `max_concurrent_worker_sessions` Sitzungen. |
| `session_not_found`, `session_not_active`, `session_owner_mismatch` | Ein Heartbeat nennt eine fehlende Sitzung, eine nicht aktive oder eine, die ein anderer Worker hält. |

### Abbruch und Herunterfahren {#cancellation-and-shutdown}

Der Abbruch eines Workflows erreicht eine Aktivität in einer Sitzung wie bei
jeder Aktivität über ihre Heartbeat-Antwort; das Halten einer Sitzung erlaubt
einer Aktivität nie, ihn zu ignorieren. Ein Worker sollte die Sitzungen, die er
hält, schließen, bevor er stoppt. Aktivitäten, die noch laufen, werden unter
ihren eigenen Versuchs-Leases abgeschlossen, schlagen fehl, werden abgebrochen
oder laufen ab.

## Aktivitäten in einer Sitzung ausführen {#run-activities-in-a-session}

Jedes Beispiel lädt ein Dokument herunter und konvertiert es auf demselben
Worker. Der Workflow verwendet eine Sitzung pro Lauf, sodass ein neuer Lauf nie
eine Sitzungs-ID wiederverwendet, die ein früherer Lauf geschlossen hat.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package documents

import (
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Job struct {
	ID  string
	URL string
}

var (
	Download = dw.Activity[Job, string]("documents.download")
	Convert  = dw.Activity[string, string]("documents.convert")
)

func convertDocument(ctx workflow.Context, job Job) (string, error) {
	options := workflow.ActivityOptions{
		StartToCloseTimeout:    time.Minute,
		ScheduleToStartTimeout: 5 * time.Minute,
		WorkerSession: &workflow.WorkerSessionOptions{
			ID:           "documents:" + job.ID,
			Requirements: []string{"fs:documents"},
		},
	}
	path, err := workflow.CallActivityWithOptions(ctx, Download, job, options)
	if err != nil {
		return "", err
	}
	return workflow.CallActivityWithOptions(ctx, Convert, path, options)
}

func newWorker(registry *worker.Registry) *worker.Worker {
	return worker.New(registry, worker.Config{
		TaskQueue:           "documents",
		WorkerSessions:      true,
		SessionCapabilities: []string{"fs:documents"},
	})
}
```

Benötigt Native 3.62.0 oder neuer. Setzen Sie `WorkerSessions` auf dem
Aktivitäts-Worker und auf dem Workflow-Worker. Eine Aktivität kann ihre Sitzung
mit `worker.CloseWorkerSession(ctx)` schließen, und eine laufende Aktivität,
deren Sitzung verloren geht, stoppt mit einer Ursache, die
`worker.ErrWorkerSessionLost` entspricht. Siehe
[Worker-Sitzungen](https://go.durable-workflow.com/sdk/worker/#CloseWorkerSession)
in der Go-Dokumentation.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkerSessionOptions;
use DurableWorkflow\Worker\WorkflowContext;

final class ConvertDocumentWorkflow
{
    #[Workflow('documents.convert-document')]
    public function run(WorkflowContext $context, string $jobId, string $url): string
    {
        $session = new WorkerSessionOptions(sessionId: 'documents:'.$jobId);
        $options = [
            'start_to_close_timeout' => 60,
            'schedule_to_start_timeout' => 300,
            'worker_session' => $session->toWire(),
        ];

        $path = $context->activity('documents.download', [$jobId, $url], $options);

        return $context->activity('documents.convert', [$path], $options);
    }
}
```

Jeder PHP-Worker unterstützt Worker-Sitzungen. Ein Workflow übergibt das
`toWire()`-Array der Sitzung als `worker_session`-Option der Aktivität.
`Worker::workerSession($options)` gibt ein Handle mit `create()`,
`renew()` und `close($reason)` für explizite Lebenszyklusaufrufe zurück.

Ab PHP SDK 3.63.0 listet ein PHP-Worker die Anforderungen, die er erfüllen
kann, mit `sessionCapabilities` auf, zum Beispiel
`new Worker($client, 'documents', sessionCapabilities: ['gpu:nvidia-l4'])`. Er
kann dann Sitzungen halten, deren `requirements` alle in dieser Liste stehen.
`maxConcurrentWorkerSessions` begrenzt die Sitzungen, die er gleichzeitig hält,
und ist standardmäßig 10. Frühere PHP-Worker registrieren keine
Anforderungsfähigkeiten und halten daher nur Sitzungen ohne `requirements`. Die
Laravel- und Symfony-Bridges lesen `worker.session_capabilities` und
`worker.max_concurrent_worker_sessions`.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Worker, WorkerSessionOptions, workflow


@workflow.defn(name="documents.convert-document")
class ConvertDocument:
    def run(self, ctx, job_id, url):
        session = WorkerSessionOptions(
            session_id="documents:" + job_id,
            requirements=("fs:documents",),
        )
        options = dict(
            worker_session=session,
            start_to_close_timeout=60,
            schedule_to_start_timeout=300,
        )
        path = yield ctx.schedule_activity("documents.download", [job_id, url], **options)
        return (yield ctx.schedule_activity("documents.convert", [path], **options))


def build_worker(client, activities):
    return Worker(
        client,
        task_queue="documents",
        workflows=[ConvertDocument],
        activities=activities,
        capabilities=["fs:documents"],
    )
```

Jeder Python-Worker unterstützt Worker-Sitzungen; `capabilities` listet die
Anforderungen auf, die er erfüllt, und `max_concurrent_worker_sessions`
begrenzt die Sitzungen, die er hält (standardmäßig 10).
`worker.worker_session(options)` gibt ein Handle mit `create()`, `renew()` und
`close(reason)` zurück. Ein Rezept, das die lokale Ressource nach dem Verlust
des Halters neu aufbaut, finden Sie unter
[Worker-Sitzungen](https://python.durable-workflow.com/guides/activities/#keep-activities-on-one-worker) in
der Dokumentation des Python SDK.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{Worker, WorkerSessionOptions, json};

pub fn configure(worker: Worker) -> Worker {
    let mut worker = worker.worker_sessions(true).capabilities(["fs:documents"]);
    worker.register_workflow("documents.convert-document", |ctx, input| async move {
        let job_id = input.get(0).and_then(|value| value.as_str()).unwrap_or_default().to_owned();
        let session = WorkerSessionOptions::new(format!("documents:{job_id}"))
            .requirements(["fs:documents"]);
        let path = ctx
            .activity("documents.download", input.clone())
            .in_worker_session(session.clone())
            .await?;
        ctx.activity("documents.convert", json!([path]))
            .in_worker_session(session)
            .await
    });
    worker
}
```

Der Worker aktiviert sie mit `Worker::worker_sessions(true)` und listet die
Anforderungen, die er erfüllt, mit `capabilities(...)` auf. Innerhalb einer
Aktivität gibt `ctx.worker_session()` das Handle der Sitzung zurück. Lokale
Aktivitäten können kein Sitzungsrouting verwenden. Siehe
[Worker-Sitzungen](https://rust.durable-workflow.com/durable_workflow/struct.WorkerSessionOptions.html)
in der Rust-Dokumentation.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="documents.ts"
import { type ActivityImplementation, Worker } from '@durable-workflow/sdk/worker';
import { defineActivity, defineWorkflow, withActivityOptions } from '@durable-workflow/sdk/workflow';

export const download = defineActivity<[jobId: string, url: string], string>('documents.download');
export const convert = defineActivity<[path: string], string>('documents.convert');

export const convertDocument = defineWorkflow('documents.convert-document', async (ctx, jobId: string, url: string) => {
  const options = {
    startToCloseTimeout: 60,
    scheduleToStartTimeout: 300,
    workerSession: { id: `documents:${jobId}`, requirements: ['fs:documents'] },
  };
  const path = await ctx.activity(withActivityOptions(download, options), jobId, url);
  return ctx.activity(withActivityOptions(convert, options), path);
});

export function buildWorker(activities: ActivityImplementation<readonly never[], unknown>[]): Worker {
  return new Worker({
    endpoint: 'http://localhost:8080',
    token: process.env.DW_WORKER_TOKEN,
    taskQueue: 'documents',
    workflows: [convertDocument],
    activities,
    workerSessions: { capabilities: ['fs:documents'] },
  });
}
```

Der Worker aktiviert sie mit `workerSessions`:
`capabilities` listet die Anforderungen auf, die er erfüllt, und
`maxConcurrentSessions` begrenzt die Sitzungen, die er hält (standardmäßig 10).
Ein Worker, der nur den Workflow ausführt, braucht `workerSessions: true`.
Innerhalb einer Aktivität schließt `ctx.closeWorkerSession(reason)` die
Sitzung. Lokale Aktivitäten können kein Sitzungsrouting verwenden. Siehe
[`WorkerSessionOptions`](https://typescript.durable-workflow.com/api/sdk/workflow/WorkerSessionOptions/) in der TypeScript-API-Referenz.

</TabItem>
</Tabs>

## Zustand nach Verlust des Halters neu aufbauen {#rebuild-state-after-holder-loss}

Verschwindet der Halter mitten in der Folge, verhalten sich laufende Aktivitäten
wie alle anderen: Ihre Leases laufen ab, der Server plant einen weiteren Versuch
ein, wenn ihre
[Wiederholungsrichtlinie](../defining-workflows/activities.md#options) einen
erlaubt, und lässt sie andernfalls fehlschlagen. Verspätete Ergebnisse werden
abgelehnt.
Bereits festgeschriebene Ergebnisse werden erneut abgespielt, ohne die
Aktivität erneut auszuführen. Ein neuer Halter übernimmt dann die Sitzung und
führt die verbleibenden Aktivitäten aus.

Schreiben Sie Sitzungsaktivitäten so, dass jede die lokale Ressource aus
dauerhafter Eingabe wie der Job-ID oder einer URL neu aufbauen kann, wenn sie
nicht vorhanden ist. Verwenden Sie Idempotenzschlüssel für externe Effekte, die
ein unterbrochener Versuch möglicherweise begonnen hat.

## Sitzungen untersuchen {#inspect-sessions}

`GET /api/worker-sessions` listet die Sitzungen des Namespace mit ihrem Status
(`active`, `closed`, `expired`, `failed` oder `orphaned`), Halter, Queue,
Anforderungen, Lease- und TTL-Fristen und Fehlergrund auf, und
`GET /api/worker-sessions/{sessionId}` beschreibt eine einzelne. Der Server
kündigt den Sitzungsvertrag in `GET /api/cluster/info` unter
`worker_protocol.server_capabilities.worker_sessions` an und veröffentlicht ihn
als
[`worker-sessions-runtime.schema.json`](/platform-protocol-specs/worker-sessions-runtime.schema.json).

## Unterstützung nach SDK {#support-by-sdk}

<SdkSupport features="worker_sessions" />

Ein PHP-Worker benötigt SDK 3.63.0 oder neuer, um Sitzungen mit `requirements`
zu halten.

## Eine Worker-Sitzung wählen {#choose-a-worker-session}

Bevorzugen Sie gewöhnliche Aktivitäten, wenn die Schritte unabhängig sind, und
eine größere Aktivität, wenn der ganze Vorgang ein atomarer Seiteneffekt ist.
Verwenden Sie eine Sitzung nur, wenn mehrere Aktivitätsschritte eine
Worker-lokale Ressource teilen müssen und der Workflow es sich leisten kann, sie
nach dem Verlust eines Workers neu aufzubauen. Die anderen Arten beschreibt
[Welche Art von
Aktivität](../defining-workflows/activities.md#choosing-a-primitive).
