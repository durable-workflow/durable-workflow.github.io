---
sidebar_position: 5
title: Worker-Protokoll
description: Das versionierte Worker-Plane-Protokoll für Abfragen, Leases, Historien-Replay, Heartbeats, Abschluss und externe Task-Ergebnisse implementieren.
tags:
  - worker-protocol
  - external-workers
  - polyglot
keywords:
  - Worker-Protokoll
  - Abfragen externer Worker
  - Workflow-Task-Brücke
---

# Worker-Protokoll {#worker-protocol}

Durable Workflow stellt ein versioniertes Worker-Protokoll über zwei Brückenverträge bereit. Sie definieren die vollständigen Operationen, mit denen externe Worker, einschließlich des eigenständigen Durable Workflow Servers, Workflow- und Aktivitäts-Tasks abfragen, übernehmen, ausführen und abschließen.

## Protokollversion {#protocol-version}

Die Protokollversion ist **1.20**. Die Nummerierung
folgt dem Muster semantischer Versionierung:

- **Hauptversion** steigt bei rückwärtsinkompatiblen Änderungen (neue Pflichtfelder, entfernte Operationen, geänderte Seitennavigationssemantik).
- **Nebenversion** steigt bei additiven Änderungen (neue optionale Felder, neue nicht terminale Befehlstypen).

Ein Worker sendet mit jeder Anfrage `X-Durable-Workflow-Protocol-Version: 1.20`,
wie alle SDKs. Der Server lehnt einen fehlenden Header und jede andere Version ab.
Zwei Arten von Routen nehmen auch eine spätere Version an: Ein Worker, der sich für
`workflow_task_turns` registriert hat, sendet auf deren Routen `1.24`, und `1.21`
gehört zu einem `continue_as_new`, das einen `target_build` nennt.

Ein Worker nennt seine optionalen Fähigkeiten bei der Registrierung. Die Protokollversion
aktiviert sie nicht. Jedes SDK nennt `cooperative_cancellation`, damit ein abgebrochener
Workflow aufräumen kann.

Die vollständige Protokollbeschreibung lässt sich programmatisch abrufen:

```php
use Workflow\V2\Support\WorkerProtocolVersion;

$summary = WorkerProtocolVersion::describe();
// Returns version, verb lists, command types, and pagination defaults.
```

## Fähigkeiten erkennen {#capability-discovery}

Der eigenständige Server veröffentlicht Worker-Protokollfähigkeiten in
`GET /api/cluster/info`, als zwei Objekte:

- `worker_protocol.server_capabilities` ist die vollständige Menge: jede
  Fähigkeit, die ein Worker auf diesem Server nutzen oder aushandeln kann. Lesen
  Sie sie vor der Registrierung, um zu entscheiden, was der Worker anbietet.
- `worker_protocol.answer_capabilities` ist das Objekt, das Worker-Plane-Antworten
  als `server_capabilities` zurückgeben, für Abfragen, Heartbeats, Abschluss und
  Fehler sowie in der Antwort einer mitgeführten Abfrage. Es ist für jeden Worker
  gleich, unabhängig von der Protokollversion, die der Worker sendet.
  `worker_protocol.answer_capabilities_digest` ist sein Digest.

Eine Registrierungsantwort enthält, was diese Registrierung ausgehandelt hat,
und kann daher von beiden Objekten abweichen. Workflow-Task-Turns erscheinen
dort zum Beispiel nur für einen Worker, der sich mit Protokoll 1.24 dafür
registriert hat.

Ein Worker kann darauf verzichten, dieses Objekt mit jeder Antwort zu
erhalten. Er sendet `X-Durable-Workflow-Server-Capabilities-Digest` in
Worker-Plane-Anfragen, mit dem Digest der Fähigkeiten, die er hält, oder
`none`, solange er keine hält. Jede Kopie, die der Worker schon hält, kommt
dann als Digest-String zurück: `sha256:` und 64 hexadezimale Kleinbuchstaben
und Ziffern. Geänderte Fähigkeiten kommen vollständig zurück, mit einem
`digest`-Member. Eine Anfrage ohne den Header erhält das vollständige Objekt.
Eine leere Abfrage schrumpft von etwa 19 KB auf unter 200 Byte. Ein Worker,
der einen Digest-String erhält, den er nicht auflösen kann, behält die Antwort
und verwendet an dessen Stelle `worker_protocol.answer_capabilities` aus
`GET /api/cluster/info`. Die Regeln, auch zum Auflösen eines Digests bei sich
überschneidenden Anfragen, stehen in
`x-durable-workflow-server-capabilities-digest` in der
[Worker-Protokoll-OpenAPI](/platform-protocol-specs/worker-protocol-api.openapi.yaml).

Lesen Sie vor dem Senden optionaler Befehlsfelder diese Angaben:

- `supported_workflow_task_commands`: beim Workflow-Task-Abschluss akzeptierte Befehlstypen.
- `poll_status`: Abfrageantworten enthalten auch ohne geleasten Task einen
  maschinenlesbaren Status. Der Client muss den Zustand der Warteschlange also
  nicht aus `task: null` ableiten. Siehe [Status von Abfrageantworten](#poll-response-status).
- `activity_retry_policy` und `activity_timeouts`: Wiederholungs- und Timeout-Optionen von Aktivitätsbefehlen.
- `worker_session_verbs` und `worker_sessions`: Worker-Sitzungslebenszyklus,
  Aktivitätsbefehlsfelder, Erneuerung, Fehlererkennung und terminale Zustände.
  Die Laufzeitstruktur der Worker-Sitzungen definiert
  [`worker-sessions-runtime.schema.json`](/platform-protocol-specs/worker-sessions-runtime.schema.json).
- `child_workflow_retry_policy` und `child_workflow_timeouts`: Wiederholungs- und Timeout-Optionen für Kind-Workflows.
- `parent_close_policy`: Unterstützung für Richtlinien beim Schließen des Eltern-Workflows.
- `query_tasks`: servergeroutete Workflow-Abfrage-Tasks für externe Laufzeitumgebungen.
- `non_retryable_failures`: Unterstützung von Fehlermetadaten für Workflows und Aktivitäten.

Vor dem Abfragen muss jeder Worker seinen Namespace, die Task-Warteschlange,
Laufzeitumgebung, unterstützte Typschlüssel und lokale Kapazität über
`POST /api/worker/register` registrieren. [Namespace, Authentifizierung und
Worker-Registrierung](/docs/polyglot/namespace-auth-workers) legt diese Nutzlast und
den rollenspezifischen Authentifizierungsvertrag fest. Den umfassenderen Vertrag für
Erkennung bereiter Tasks und Lease-Zuweisung beschreibt [Wie ein Task zu einem Worker
gelangt](/docs/polyglot/task-queue-admission#task-matching). Wie mehrere Aktivitäten
auf demselben Worker laufen, beschreibt
[Worker-Sitzungen](/docs/features/worker-sessions/).

`runtime` ist der Name des SDK, auf dem der Worker aufbaut: `go`, `php`, `python`,
`rust` oder `typescript`, oder `other` für einen Worker, der ohne SDK geschrieben
ist. Jeder Worker kann `runtime_detail` hinzufügen, einen freien Text mit
höchstens 128 Zeichen:

```json
{"runtime": "other", "runtime_detail": "bash 5.2, curl, jq 1.7"}
```

Worker-Listen, Task-Warteschlangen-Details und Waterline zeigen den Text neben
der Laufzeitumgebung. Der Server wertet ihn nicht aus und lehnt Steuerzeichen,
Zeichen ohne Breite und bidirektionale Formatzeichen ab. Der Text stammt von
einem Worker, maskieren Sie ihn deshalb überall, wo Sie ihn anzeigen.
`GET /api/cluster/info` führt die akzeptierten Namen unter
`worker_protocol.worker_runtimes` auf. Ein Server, der dieses Feld nicht sendet,
lehnt `other` mit `422` ab.

## Ausführungssemantik {#execution-semantics}

Worker-Transport ist verteilte Koordination mit Mindestens-einmal-Zustellung,
keine Genau-einmal-Zustellung:

- Workflow-Task-Replay baut Zustand aus festgeschriebener Historie auf. Es ist
  keine Wiederholung auf Workflow-Ebene.
- Läuft die Lease eines Aktivitäts-Tasks ab, ist der Versuch verbraucht, und der
  Server plant nur dann einen weiteren ein, wenn die
  [Wiederholungsrichtlinie](../defining-workflows/activities.md#options) das erlaubt.
- Späte Abschluss- oder Fehlermeldungen können als veraltet abgelehnt werden,
  weil ihr Versuch bereits geschlossen ist.

Verwenden Sie `activity_execution_id` als Standard-Idempotenzschlüssel für
entfernte Systeme, wenn ein Worker oder Transportadapter ein anderes System
anspricht. Verwenden Sie `activity_attempt_id` nur, wenn das nachgelagerte System
einzelne Versuche derselben logischen Aktivitätsausführung unterscheiden muss.

[Ausführungsgarantien und Idempotenz](/docs/constraints/execution-guarantees)
beschreibt den maßgeblichen Vertrag hinter diesen Operationen für Replay,
Wiederholung, Lease-Ablauf, erneute Zustellung und genau einmal geschriebene
dauerhafte Historie.

## Workflow-Task-Brücke {#workflow-task-bridge}

Der Vertrag `WorkflowTaskBridge` definiert die Interaktion externer Worker mit dauerhaften Workflow-Tasks:

| Operation | Beschreibung |
|------|-------------|
| `poll` | Bereite Workflow-Tasks passend zu Warteschlange und Kompatibilität finden |
| `claim` / `claimStatus` | Bestimmten Task übernehmen und seine Lease erhalten, die zum `lease_expires_at` der Antwort endet, sofern `heartbeat` sie nicht verlängert |
| `historyPayload` | Vollständige Replay-Historie eines übernommenen Tasks abrufen |
| `historyPayloadPaginated` | Historie großer Workflows seitenweise abrufen |
| `execute` | Task im Prozess mit dem Paket-Executor übernehmen und ausführen |
| `complete` | Befehle eines externen Workers zum Task-Abschluss übermitteln |
| `fail` | Task-Fehler eines externen Workers aufzeichnen |
| `heartbeat` | Lease eines übernommenen Tasks verlängern |

### Seitenweise Historie {#paginated-history}

Rufen Sie für große Workflow-Historien Ereignisse mit `historyPayloadPaginated` seitenweise ab:

```php
use Workflow\V2\Contracts\WorkflowTaskBridge;

$bridge = app(WorkflowTaskBridge::class);

$afterSequence = 0;
$allEvents = [];

do {
    $page = $bridge->historyPayloadPaginated($taskId, $afterSequence, 500);
    $allEvents = array_merge($allEvents, $page['history_events']);
    $afterSequence = $page['next_after_sequence'] ?? $afterSequence;
} while ($page['has_more']);
```

Die Standardseitengröße ist 500 Ereignisse, entsprechend `WorkerProtocolVersion::DEFAULT_HISTORY_PAGE_SIZE` und dem vom Server in seinen Worker-Protokollfähigkeiten veröffentlichten `default_history_page_size`. Das Maximum ist 1000. Server können im Worker-Protokollmanifest einen anderen wirksamen Standard melden. Lesen Sie daher bevorzugt die veröffentlichte Fähigkeit, statt eine der Zahlen fest zu codieren. Die Antwort enthält `has_more` und `next_after_sequence` für Cursor-basierte Seitennavigation. Eine Seite endet auch bei 8 MiB an Payloads, enthält aber immer mindestens ein Ereignis.

Die Historie eines Workers kann ein Ereignis anders zeigen als die Historie
des Laufs selbst. Sobald die Historie, die ein Worker liest, die Anwendung
eines Signals enthält, trägt dessen `SignalReceived`-Ereignis ein weiteres
Payload-Member, `workflow_sequence`. Es enthält die Sequenz des
`SignalApplied`-Ereignisses, das das Signal
angewendet hat. Das gespeicherte Ereignis ändert sich nie, und die
Historienroute des Laufs sowie der Historienexport zeigen es ohne das Member.
Ist das Member einmal vorhanden, ändert es sich nie. Ein Worker, der ein
zwischengespeichertes `SignalReceived` mit einer frischen Seite vergleicht,
muss beide Formen als dasselbe Ereignis behandeln. Die Regel ist
`x-durable-workflow-signal-received-late-sequence` in der
[Worker-Protokoll-OpenAPI](/platform-protocol-specs/worker-protocol-api.openapi.yaml).

Bei Native Server kann eine Historienseite mit Ereignissen enden, die erst nach dem Claim aufgezeichnet wurden und damit hinter der `last_history_sequence` liegen, die mit dem Task kam. Die Seite enthält dann die neue `last_history_sequence` des Laufs. Ein Worker darf diese Ereignisse verwenden, und der Server nimmt Befehle an, die sich daraus ergeben. Lesen Sie Seiten, bis `next_history_page_token` `null` ist, und prüfen Sie, dass die Sequenznummern keine Lücke haben.

Der nächste Task des Laufs kann dann ein Ergebnis melden, das der Worker bereits verwendet hat. Bringt ein solcher Task nichts Neues, beenden Sie ihn mit [`WorkflowTaskWaitingForHistory`](#completion-heartbeat-and-fail-requests). Nur ein Worker, der sich für `workflow_task_turns` registriert hat, erhält Seiten, die dort enden, wo die Historie bei seinem Claim endete.

### Historienkomprimierung {#history-compression}

Bei sehr großen Historien kann die Brücke oder der Server die Historienereignisnutzlast zur Verringerung der Übertragungsgröße komprimieren. Komprimierung muss explizit über einen Parameter nach Art von `Accept-Encoding` angefordert werden.

Übersteigt die Ereignisanzahl einer Antwort die Komprimierungsschwelle von 50, kann die Brücke liefern:

- `history_events`: `[]` (leeres Array als Hinweis, dass Ereignisse im komprimierten Schlüssel liegen)
- `history_events_compressed`: Base64-codierte komprimierte Nutzlast
- `history_events_encoding`: verwendeter Algorithmus (`gzip` oder `deflate`)

Der Aufrufer decodiert Base64, dekomprimiert mit dem genannten Algorithmus und decodiert das Ergebnis als JSON, um das ursprüngliche Array `history_events` wiederherzustellen.

```php
use Workflow\V2\Support\HistoryPayloadCompression;

// Compress a history payload for transfer (bridge/server side).
$compressed = HistoryPayloadCompression::compress($payload, 'gzip');

// Decompress on the worker side.
$original = HistoryPayloadCompression::decompress($compressed);
```

Fordert der Aufrufer keine Komprimierung an oder liegt die Ereignisanzahl unter der Schwelle, enthält die Antwort das normale unkomprimierte Array `history_events`.

### Long-Poll-Semantik {#long-poll-semantics}

Beide `poll`-Operationen unterstützen optional Long Polling. Enthält die Anfrage `timeout_seconds`, hält die Brücke oder der Server die Verbindung bis zu dieser Dauer offen und wartet auf einen passenden bereiten Task, statt sofort ein leeres Ergebnis zu liefern.

| Parameter | Standard | Min. | Max. |
|-----------|---------|-----|-----|
| `timeout_seconds` | 30 | 1 | 60 |

Native Server akzeptiert `timeout_seconds` von 0 bis 60. `0` antwortet sofort.
Ohne den Parameter wartet er `DW_WORKER_POLL_TIMEOUT` Sekunden, standardmäßig 30.

Verhalten:

- Wird während des Wartens ein Task bereit, wird er sofort zurückgegeben.
- Läuft die Frist ohne Task ab, behält die Antwort die normale Abfrage-Envelope
  und liefert `task: null` mit `poll_status: "empty"`.
- Der Client sollte nach einer leeren Long-Poll-Antwort sofort erneut abfragen, sofern er nicht herunterfährt.
- HTTP-Transport-Timeouts sollten über 60 Sekunden liegen, um vorzeitige Trennungen zu vermeiden.

Werten Sie `poll_status` aus, bevor Sie eine leere Abfrage als freie Kapazität
deuten. [Status von Abfrageantworten](#poll-response-status) listet alle Werte auf.

```php
use Workflow\V2\Support\WorkerProtocolVersion;

$semantics = WorkerProtocolVersion::longPollSemantics();
// ['default_timeout_seconds' => 30, 'min_timeout_seconds' => 1, 'max_timeout_seconds' => 60]

// Clamp a caller-supplied timeout to the valid range.
$clamped = WorkerProtocolVersion::clampLongPollTimeout($userTimeout);
```

### Status von Abfrageantworten {#poll-response-status}

Server verwendet denselben Abfrageantwortvertrag für Workflow-, Aktivitäts-
und Abfrage-Tasks:

- `task`: die Nutzlast des geleasten Tasks oder `null`, wenn keine Arbeit geleast wurde.
- `poll_status`: maschinenlesbares Ergebnis des Abfrageversuchs.
- `protocol_version` und `server_capabilities`: zurückgegebene Felder des Worker-Protokollmanifests.

Worker sollten zuerst `poll_status` prüfen, bevor sie routenspezifische
Annahmen über `task` treffen:

| `poll_status` | Typischer HTTP-Status | Bedeutung |
| --- | --- | --- |
| `leased` | `200` | Arbeit wurde geleast und `task` enthält die Nutzlast. |
| `empty` | `200` | Vor Rückkehr der Abfrage war kein passender Task bereit. Eine Abfrage nach Aktivitäten liefert diesen Wert auch, solange die Zuweisung der Warteschlange pausiert ist. |
| `task_queue_changed` | `200` | Nur für einen Worker, der mit der Fähigkeit `cross_kind_poll_wake` registriert ist: In der Warteschlange ist andere Arbeit eingetroffen. Fragen Sie jede Task-Art erneut ab. |
| `workflow_task_pending` | `200` | Nur beim Abrufen von Abfrage-Tasks. Ein Workflow-Task des Laufs muss vor der Abfrage verarbeitet werden. Rufen Sie Workflow-Tasks ab. |
| `workflow_task_leased` | `200` | Nur beim Abrufen von Abfrage-Tasks. Ein Worker verarbeitet gerade einen Workflow-Task des Laufs, und die Abfrage wartet darauf. Versuchen Sie es erneut. |
| `stale_worker_registration` | `200` | Die Registrierung des Workers wurde ersetzt, oder der Worker hat sich zu lange nicht gemeldet. Siehe [Worker-Heartbeats](#worker-heartbeats). |
| `no_workflow_capability` | `200` | Beim Abrufen von Workflow-Tasks wurden auch Tasks zur Update-Validierung angefordert, aber der Worker hat keine Workflow-Typen registriert. |
| `draining` | `409` | Die Build-ID-Kohorte des Workers läuft aus. Server verweigert neue Leases mit `reason: "worker_draining"`. |
| `conflict` | `409` | Die `poll_request_id` wurde schon für andere Task-Arten verwendet. `reason` enthält die Einzelheiten. |
| `unsupported` | `409` | Es wurden Tasks zur Update-Validierung angefordert, aber der Worker hat diese Fähigkeit nicht registriert. |
| `long_poll_capacity_exhausted` | `429` | Der Server hält bereits so viele wartende Abfragen, wie er zulässt. Warten Sie die Zeit aus `Retry-After` ab und fragen Sie dann erneut ab. |
| `storage_pressure`, `storage_admission_unavailable` | `503` | Der Speicher des Servers ist knapp, oder sein Zustand ist unbekannt. Warten Sie `retry_after_seconds` ab und fragen Sie dann mit derselben `poll_request_id` erneut ab. |

Andere Ablehnungen können ohne `poll_status` kommen, zum Beispiel
`worker_not_registered` oder `backend_unavailable`. Werten Sie dann `reason` aus.

### Abschluss-, Heartbeat- und Fehleranfragen {#completion-heartbeat-and-fail-requests}

Die Workflow-Task-Endpunkte `complete`, `heartbeat` und `fail` verlangen, dass
der Worker zwei Lease-Identitätsfelder aus der Abfrage- oder Claim-Antwort zurücksendet:

| Feld | Typ | Beschreibung |
|------|------|-------------|
| `lease_owner` | Zeichenfolge | Worker-Identität mit Task-Lease. Muss dem aus `poll` oder `claim` gelieferten `lease_owner` entsprechen. |
| `workflow_task_attempt` | Ganzzahl ≥ 1 | Versuchszahl des geleasten Tasks. Muss `workflow_task_attempt` aus `poll` oder `claim` entsprechen. |

Veraltete Versuche oder falsche Lease-Inhaber werden vor Anwendung eines Befehls
abgelehnt. Ein abgelaufener Worker kann daher keine Replay-Befehle für einen
neu übernommenen Task festschreiben.

Ein Workflow-Task-`complete` muss mindestens einen Befehl enthalten; ein leeres `commands`-Array wird mit `422` abgelehnt. Hat ein Task nichts Neues festzuhalten, etwa ein Task mit einem Signal, dessen Handler nichts plant, oder ein Durchlauf, dessen offene Wartepunkte alle noch ausstehen, beenden Sie ihn mit `fail` und `failure.type: "WorkflowTaskWaitingForHistory"`:

```json
{
  "lease_owner": "py-worker-1",
  "workflow_task_attempt": 1,
  "registration_token": "<registration-token>",
  "failure": {
    "message": "No new commands",
    "type": "WorkflowTaskWaitingForHistory"
  }
}
```

Native Server antwortet mit `outcome: "waiting_for_history"` und wiederholt den Task nicht. Der Lauf wartet auf sein nächstes dauerhaftes Aufwecken. Hat der Task ein Update angewendet, schließen Sie ihn stattdessen mit der Antwort auf das Update ab. Jeder andere Fehlertyp wiederholt den Workflow-Task mit dem nächsten `workflow_task_attempt`.

Anfrageendpunkte und -inhalte:

- `POST /api/worker/workflow-tasks/{task_id}/complete`: benötigt `lease_owner`,
  `workflow_task_attempt` und ein nicht leeres `commands`-Array. Die Strukturen
  stehen unter [Befehlstypen](#command-types).
- `POST /api/worker/workflow-tasks/{task_id}/heartbeat`: benötigt `lease_owner`
  und `workflow_task_attempt`. Liefert erneuerte Lease-Ablaufzeit und aktuellen Laufstatus.
- `POST /api/worker/workflow-tasks/{task_id}/fail`: benötigt `lease_owner`,
  `workflow_task_attempt` und ein `failure`-Objekt mit `message` (Pflicht)
  sowie optional `type` und `stack_trace`.
  Passen die Argumente eines Signals nicht zum Workflow, setzen Sie
  `failure.reason` auf `invalid_signal_arguments` und `failure.sequence` auf die
  Sequenz seines `SignalReceived`. Der Server lehnt das Signal dann ab, und der
  Lauf geht ohne es weiter. Tun Sie das nur beim ersten Lesen des Signals und
  nur, wenn der Workflow seitdem nichts aufgezeichnet hat.

Beispiel einer Abschlussanfrage:

```json
{
  "lease_owner": "py-worker-1",
  "workflow_task_attempt": 1,
  "commands": [
    { "type": "complete_workflow" }
  ]
}
```

Beispiel einer Heartbeat-Anfrage:

```json
{
  "lease_owner": "py-worker-1",
  "workflow_task_attempt": 1
}
```

Beispiel einer Fehleranfrage:

```json
{
  "lease_owner": "py-worker-1",
  "workflow_task_attempt": 1,
  "failure": {
    "message": "Replay mismatch at event 7",
    "type": "DeterminismFailed"
  }
}
```

### Lease-Registrierungstoken {#lease-registration-token}

Lease-Owner und Versuchsnummer sind für andere Worker sichtbar und beweisen daher nicht, welche Registrierung einen Lease hält. Die Worker-Registrierung gibt ein `registration_token` zurück, und die Registrierungsantwort meldet `server_capabilities.lease_registration_token` mit `field: "registration_token"`. Senden Sie dieses Token als `registration_token` mit diesen Anfragen:

- jeder Lease-Anfrage: Abschlüssen, Fehlschlägen und Heartbeats von Workflow-, Activity-, Query- und Update-Validierungsaufgaben;
- Lease-Verlängerungen sowie Abbruch- und Abbruchbereich-Meldungen;
- Workflow-Aufgaben- und Continuation-Verlauf;
- dem Flotten-Heartbeat (`POST /api/worker/heartbeat`);
- dem Erstellen, Heartbeat und Schließen von Worker-Sitzungen.

Jeder Worker muss es senden. Ein fehlendes oder veraltetes Token wird mit `409 lease_credential_mismatch` abgelehnt (Worker-Sitzungen: `409 stale_worker_registration`), und nichts ändert sich. Ein Worker, der ein Token hält, meldet sich über `POST /api/worker/registrations/{worker_id}/deregister` ab. Eine erneute Registrierung rotiert das Token. Eine `worker_id` gehört zu genau einem laufenden Prozess; verwenden Sie sie nie für zwei gleichzeitig laufende.

Wenn sich ein Worker erneut registriert:

- Seine Workflow-Tasks kehren sofort in die Warteschlange zurück.
- Eine laufende Activity behält ihren Lease. Bis der Lease endet, kann der Worker mit dem Token, mit dem die Activity übernommen wurde, oder mit dem neuen Token ihr Ergebnis melden und den Lease verlängern. Endet der Lease ohne Ergebnis, entscheidet die [Wiederholungsrichtlinie](../defining-workflows/activities.md#options).

Die SDKs senden das Token von selbst.

### Worker-Heartbeats {#worker-heartbeats}

Ein Worker hält seine Registrierung mit `POST /api/worker/heartbeat` aktiv:

```json
{
  "worker_id": "py-worker-1",
  "registration_token": "<registration-token>",
  "process_metrics": {
    "process_id": 4711,
    "host": "orders-7f9c",
    "process_started_at": "2026-12-22T08:00:00Z"
  }
}
```

`process_metrics` ist optional und wird auch bei der Registrierung angenommen. Ein ungültiger Wert wird mit `422 invalid_worker_definition` abgelehnt.

| Member | Typ | Bedeutung |
| --- | --- | --- |
| `process_id` | Ganzzahl ≥ 0 | Bezeichnet zusammen mit den nächsten beiden den Prozess. |
| `host` | String, bis zu 255 Zeichen | Der Name des Hosts oder Pods. |
| `process_started_at` | String, bis zu 64 Zeichen | Wann der Prozess gestartet ist. |
| `cpu_percent`, `memory_bytes`, `process_uptime_seconds` | Zahl ≥ 0 | Wird Betreibern angezeigt. |

`GET /api/workers/{workerId}` zeigt, was der Worker zuletzt gemeldet hat. Die Antwort auf einen Heartbeat enthält unter anderem:

```json
{
  "worker_id": "py-worker-1",
  "acknowledged": true,
  "heartbeat_interval_seconds": 10,
  "stale_after_seconds": 30
}
```

- `heartbeat_interval_seconds`: wie oft ein Heartbeat zu senden ist. Auch die Antwort auf die Registrierung enthält diesen Wert.
- `stale_after_seconds`: wie lange ein Worker schweigen darf, bevor seine Registrierung veraltet ist. [`DW_WORKER_STALE_AFTER_SECONDS`](./server-config-reference.md) legt den Wert fest.

**Nach einer Pause.** Eine Abfrage mit dem aktuellen `registration_token` zählt als Heartbeat. Ein Worker kann nach einem Ausfall also weiter abfragen, ohne sich erneut zu registrieren. Eine Abfrage ohne das Token liefert `task: null` mit `poll_status: "stale_worker_registration"`, bis der Worker einen Heartbeat sendet oder sich erneut registriert.

**Während eine Abfrage offen ist:**

| Ereignis | Abfrage mit `registration_token` | Abfrage ohne Token |
| --- | --- | --- |
| Der Worker sendet einen Heartbeat. | Bleibt offen | Bleibt offen |
| Ein Heartbeat für dieselbe `worker_id` nennt in `process_metrics` einen anderen Prozess. | Bleibt offen | Endet mit `stale_worker_registration` |
| Dieselbe `worker_id` wird erneut registriert. | Endet mit `stale_worker_registration` | Endet mit `stale_worker_registration` |

Senden Sie das Token mit jeder Abfrage. Endet eine Abfrage mit Token mit `stale_worker_registration`, ist diese Registrierung beendet, und der Worker muss sich erneut registrieren. Ein mit `409 worker_registration_superseded` abgelehnter Heartbeat bedeutet dasselbe, nur braucht der Worker dann eine neue `worker_id`.

**Nach einem 401 oder 403** nimmt der Server das API-Token des Workers nicht an. Passiert
das bei der ersten Anfrage, beendet sich der Worker mit einem Fehler. Später protokolliert er
den Fehler und versucht es mit wachsenden Abständen erneut. Er beendet sich, wenn eine Art
von Anfrage, etwa Abfragen oder Heartbeats, 5 Minuten lang abgelehnt wurde. Alle SDKs
verhalten sich so, und die 5 Minuten sind einstellbar.

### Befehlstypen {#command-types}

Beim Workflow-Task-Abschluss übermittelt der externe Worker eine Liste
typisierter Befehle. Je Abschluss ist höchstens ein terminaler Befehl erlaubt,
und der Server wendet ihn nach den übrigen an. Die
[Referenz der Workflow-Task-Befehle](./workflow-task-commands.md) beschreibt
die Felder, Ablehnungen und aufgezeichnete Historie jedes Befehls.

| Typ | Terminal | Pflichtfelder | Beschreibung |
|------|----------|-----------------|-------------|
| `schedule_activity` | nein | `activity_type`, `arguments` | Aktivitäts-Task planen |
| `start_timer` | nein | `delay_seconds` | Dauerhaften Timer planen |
| `start_child_workflow` | nein | `workflow_type`, `arguments` | Kind-Workflow-Lauf starten |
| `open_signal_wait` | nein | `signal_name` | Auf ein benanntes Signal warten, als Mitglied einer Auswahl |
| `open_condition_wait` | nein | keine | Auf eine Bedingung warten, optional mit Timeout |
| `resolve_condition_wait` | nein | `sequence` | Bedingungswarteoperation beenden, deren Bedingung wahr ist |
| `cancel_selection_operation` | nein | alle Felder | Unterlegenes Mitglied einer Auswahl abbrechen |
| `complete_update` | nein | `update_id`, `result` | Angewendetes Update mit seinem Ergebnis beantworten |
| `fail_update` | nein | `update_id`, `message` | Angewendetes Update mit einem Fehler beantworten |
| `record_side_effect` | nein | `result` | Deterministisches Seiteneffektergebnis aufzeichnen |
| `record_version_marker` | nein | `change_id`, `version`, `min_supported`, `max_supported` | Versionierungsentscheidung aufzeichnen |
| `record_local_activity` | nein | `activity_type`, `outcome`, `attempts` | Lokale Aktivität und ihre Versuche melden |
| `upsert_search_attributes` | nein | `attributes` | Indizierte Metadaten am Lauf einfügen oder aktualisieren |
| `upsert_memo` | nein | `entries` | Nicht indizierte Memo-Einträge einfügen oder aktualisieren |
| `signal_external_workflow` | nein | `workflow_id`, `signal_name`, `arguments` | Einem anderen Workflow ein Signal senden |
| `request_scope_cancellation` | nein | `scope_id` | Einen Abbruchbereich abbrechen |
| `start_service_operation` | nein | `endpoint_name`, `service_name`, `operation_name`, `request_payload` | Eine Service-Operation aufrufen |
| `complete_workflow` | ja | `result` | Lauf abschließen |
| `fail_workflow` | ja | `message` | Lauf fehlschlagen lassen |
| `continue_as_new` | ja | keine | Lauf schließen und den nächsten starten (optional `arguments`, `workflow_type`) |

Der Server listet die akzeptierten Befehle in
`server_capabilities.supported_workflow_task_commands` auf. Parallelgruppen
und Auswahlen werden durch Felder an den Mitgliedsbefehlen beschrieben; siehe
[Parallelgruppen](./workflow-task-commands.md#parallel-groups).

`schedule_activity` akzeptiert optional `queue`, `retry_policy`, `start_to_close_timeout`,
`schedule_to_start_timeout`, `schedule_to_close_timeout` und `heartbeat_timeout`.
`retry_policy` verwendet `max_attempts`, `backoff_seconds` und `non_retryable_error_types`.

`max_attempts` zählt alle Versuche einschließlich des ersten. Ohne diese Angabe gibt es kein Limit. Ohne `backoff_seconds` betragen die Verzögerungen 1, 2, 4, 8, 16, 32, 64 und danach immer 100 Sekunden. Ist `backoff_seconds` ausgeschöpft, wird sein letzter Eintrag wiederholt. Bei `max_attempts: 5` und `backoff_seconds: [1, 2]` lauten die vier Wiederholungsverzögerungen `[1, 2, 2, 2]` Sekunden. Eine leere Liste, `backoff_seconds: []`, fordert sofortige Wiederholungen ohne Backoff an, unter Einhaltung der Versuchs- und Zeitlimits.

Die Richtlinie wird beim Planen der Aktivität aufgezeichnet. Behalten Sie deren aufgezeichnete Verzögerungen für diese Aktivität bei, auch beim Replay mit einem späteren SDK. Berechnen Sie sie nicht anhand neuer Standardwerte neu.

`start_child_workflow` akzeptiert optional `parent_close_policy`, `retry_policy`,
`execution_timeout_seconds` und `run_timeout_seconds`. `parent_close_policy`
ist `abandon`, `request_cancellation` oder `terminate`. Siehe
[Parent-Close-Richtlinie](/docs/features/child-workflows/#parent-close-policy). Die
Kind-Wiederholungsrichtlinie nutzt dieselbe Objektstruktur aus `max_attempts`,
`backoff_seconds` und `non_retryable_error_types` wie Aktivitäten. Wartezeiten
für Wiederholungen gelten nach einem fehlgeschlagenen Kindlauf. Ungültige
Kindstartbefehle sind Protokollfehler und verbrauchen keine Kind-Wiederholungsversuche.

`complete_update` schließt das durch `update_id` benannte angewendete Update,
nachdem der Worker dessen Handler ausgeführt hat. Sein `result` verwendet
dieselbe `{codec, blob}`-Envelope wie Workflow-Abschlussergebnisse.
`fail_update` schließt das Update als fehlgeschlagen und akzeptiert
neben dem erforderlichen `message` optional `exception_class`,
`exception_type` und `non_retryable`.

Ein Workflow sieht jedes Signal, das er annimmt, bevor er [schließt](../features/signals.md#what-the-server-records-and-refuses). Traf ein solches Signal ein, nachdem der Task ausgegeben war, und enthält der Abschluss einen terminalen Befehl, verschiebt Native Server das Schließen. Die Abschlussquittung meldet weiterhin `outcome: "completed"` und `recorded: true`, aber `run_status` bleibt offen (zum Beispiel `"waiting"`), und `created_task_ids` nennt einen neuen Workflow-Task, dessen Historie das Signal anwendet. Der terminale Befehl wird nicht in der Historie aufgezeichnet. Der Worker entscheidet auf diesem Task erneut und sendet den terminalen Befehl noch einmal, wenn er weiterhin zutrifft. Lesen Sie `run_status`, nicht `outcome`, um zu erfahren, ob der Lauf geschlossen wurde. `complete_workflow` und `continue_as_new` werden auf diese Weise verschoben, `fail_workflow` nicht.

### Signale und Updates in einem Workflow-Task {#signal-delivery-tasks}

Der Server zeichnet ein Signal als `SignalReceived` und ein Update als
`UpdateAccepted` auf, sobald er sie annimmt. Nimmt der Lauf die Nachricht an und
hat er keinen offenen Workflow-Task, erzeugt der Server einen. Hat gerade ein
Worker den Task des Laufs, wartet die Nachricht auf den nächsten.

Gibt der Server einen Workflow-Task aus, wendet er zuerst jedes Signal und jedes
Update an, das vorher eintraf, gleich was den Lauf geweckt hat. In der
Reihenfolge ihres Eintreffens zeichnet er auf:

- [`SignalApplied`](./history-events.md#signalapplied) für ein Signal. Nimmt eine
  offene Signalwarteoperation das Signal, trägt es deren `signal_wait_id` und
  `sequence`. Gehört die Warteoperation zu einer Auswahl, folgt
  `SelectionResolved`.
- [`UpdateApplied`](./history-events.md#updateapplied) für ein Update, mit seinen
  Argumenten und `sequence`, dem Workflow-Schritt, vor dem das Update kommt.

Der Worker liest sie in der Historie des Tasks. Kein anderes Feld des Tasks nennt
ein Signal oder ein Update. Die Stelle dieser Ereignisse sagt, wann der Workflow
die Nachricht sah: vor dem nächsten Schritt, den die Historie aufzeichnet. Beim
Replay laufen die Handler dort in derselben Reihenfolge, bevor der Workflow
weiterläuft.

**Welche Signale ein Lauf annimmt.** Ein Lauf nimmt ein Signal an, wenn eine
Warteoperation dafür offen ist, wenn irgendeine Bedingung offen ist oder wenn der
Workflow einen Handler dafür deklariert. Die Deklarationen stammen aus
`workflow_command_contracts` in der Worker-Registrierung. Beim Start stehen sie als
`declared_signals` im `WorkflowStarted`-Ereignis des Laufs. Ab dem ersten Abschluss,
den der Server annimmt, zählen die Deklarationen des Workers, der den letzten
Workflow-Task abgeschlossen hat. Ein Worker, der für den Workflow-Typ nichts
deklariert, lässt sie, wie sie sind.

Für einen späteren Task bleiben:

- ein Signal, das im Lauf noch nichts annimmt;
- ein Update, für das der übernehmende Worker keinen Handler hat, und was danach
  eintraf;
- was nach einer Zeitgrenze eintraf, solange eine frühere Nachricht diese
  Warteoperation noch rechtzeitig beenden kann;
- was nach 200 Nachrichten übrig ist; der nächste Task bekommt es, in derselben Reihenfolge;
- ein Update, das eintraf, nachdem der Workflow seinen Abbruch erhalten hatte. Es
  schließt mit dem Lauf.

**Beantworten Sie jedes Update.** Ein Update mit `UpdateApplied` und ohne
`UpdateCompleted` ist offen. Der Worker führt seinen Handler aus und beantwortet es
mit [`complete_update`](./workflow-task-commands.md#complete_update) oder
[`fail_update`](./workflow-task-commands.md#fail_update). Der Workflow läuft im
selben Abschluss weiter. Stirbt der Worker oder meldet er den Task als
fehlgeschlagen, findet der nächste Worker dieselben Updates angewendet und offen.

Schließt Abbruch oder Terminierung einen Lauf bei geleastem Workflow-Task,
behalten `history`, `heartbeat`, `complete` und `fail` die Worker-Protokoll-Envelope,
lehnen aber mit `reason: "run_closed"` ab. Die Antwort enthält außerdem
`can_continue: false`, `cancel_requested: true` und einen konkreten
`stop_reason` wie `run_cancelled` oder `run_terminated`. So können Worker
beobachteten Abbruch von einem allgemeinen Lease-Fehler unterscheiden. Dieselbe
Antwort enthält `run_closed_reason` und `run_closed_at` aus dem dauerhaften
Laufdatensatz für die genaue Protokollierung des Schließungszustands.

Workflow-Task-Abfrageantworten enthalten stabilen Fortsetzungskontext aus der
dauerhaften Task-Nutzlast:

| Feld | Bedeutung |
|------|---------|
| `workflow_wait_kind` | Die Warteoperation, deren Ergebnis den Task geweckt hat: `activity`, `child`, `condition` oder `timer`. `null` bei einem Start, einem gewöhnlichen Replay, einem Signal und einem Update |
| `open_wait_id` | Stabile Warteidentität wie `activity:{id}` oder `timer:{id}` |
| `resume_source_kind` / `resume_source_id` | Dauerhafte Quelle, die den Task weckte, etwa `activity_execution`, `timer` oder `child_workflow_run` |
| `workflow_command_id` | Control-Plane-Befehls-ID, die den Task erzeugte, sofern verfügbar |
| `activity_execution_id` / `activity_attempt_id` / `activity_type` | Aktivitätskennungen bei Fortsetzung nach erfolgreicher oder fehlgeschlagener Aktivität |
| `child_call_id` / `child_workflow_run_id` | Kind-Wartekennungen beim Auflösen eines Kind-Workflows |
| `timer_id` / `condition_wait_id` | Reine Timer- und timerbasierte Bedingungskennungen bei Fortsetzung nach einem Timer |
| `condition_key` / `condition_definition_fingerprint` | Stabile Bedingungsbezeichnung und Prädikatfingerabdruck, sofern durch timerbasierte Bedingungswarteoperation aufgezeichnet |
| `workflow_sequence` / `workflow_event_type` | Historiensequenz und Ereignistyp für ereignisbasierte Aktivitäts-, Kind- und Timer-Auflösungs-Tasks |

Nicht zutreffende Felder sind `null`. Ein Worker kann damit den Task dem Ergebnis
zuordnen, das ihn geweckt hat. Was der Workflow tut, entscheidet die Historie.

`started_at` ist der Zeitpunkt der Übernahme. Nach einer
[Bedingungswarteoperation](./workflow-task-commands.md#resolve_condition_wait) ist
das die Workflow-Zeit.

### Vor dem Öffnen einer Warteoperation nach einem Signal suchen {#signal-before-wait}

Der Server wendet jedes Signal einmal an. Deklariert der Workflow einen Handler
dafür oder wartet er auf eine Bedingung, kann ein Signal angewendet sein, bevor der
Workflow zu seiner Warteoperation dafür kommt. Der Server verbindet ein
angewendetes Signal nicht mit einer Warteoperation, die danach öffnet. Diese bliebe
offen.

Bevor ein Worker `open_signal_wait` sendet, sucht er deshalb in der ganzen Historie
nach einem `SignalApplied` dieses Namens, das der Workflow noch nicht verwendet hat.
Bevor er eine Auswahl sendet, sucht er nach einem Signal, auf das ein Mitglied
wartet. Gibt es eines, erhält der Workflow es, und der Worker sendet keine
Warteoperation. Das Replay muss aus der Historie zur selben Entscheidung kommen.

Ein Signal, das nur `SignalReceived` hat, ist etwas anderes. Der Worker öffnet die
Warteoperation, und der Server wendet das Signal darauf an, wenn er den nächsten
Task ausgibt.

### Einen Nachrichtenstrom lesen {#message-stream-signals}

Eine Nachricht eines [Nachrichtenstroms](../features/message-streams.md) erreicht
den Worker als Signal mit dem Namen `__durable_workflow_message_stream`. Das
`schema` seines Arguments sagt, was es ist:

| `schema` | Bedeutung |
| --- | --- |
| `durable-workflow.v2.message-stream.message` | Eine Nachricht mit ihrer `position` im Strom `stream_name`. Wie jedes Signal sieht der Workflow sie ab ihrem `SignalApplied`. |
| `durable-workflow.v2.message-stream.cursor` | Die Position, mit der ein Lauf nach Continue-as-new beginnt: `through_position` im Strom `stream_name`. **Sie gilt ab ihrem `SignalReceived`.** Im ersten Task des Laufs hat sie noch kein `SignalApplied`. |

Der Workflow liest die Nachrichten in der Reihenfolge von `position`. Der Abschluss
meldet in `message_stream_cursors`, was gelesen ist, und in `message_stream_waits`
mit `after_position`, dass der Workflow auf die nächste Nachricht wartet.

Ein Worker, der auf das `SignalApplied` der Startposition wartet, beginnt den neuen
Lauf bei 0. Der Server lehnt den Abschluss mit `422` ab: "The pending wait must
start after the durable stream cursor." Der Lauf steht dann still.

### Bedingungen in jedem Task auswerten {#condition-after-signal}

Ein Signal oder Update beendet keine Bedingungswarteoperation, denn nur der Worker
kann sagen, ob die Bedingung wahr ist. In jedem Task wertet der Worker, nachdem die
Handler gelaufen sind, jede offene Bedingung aus. Für eine wahre sendet er
[`resolve_condition_wait`](./workflow-task-commands.md#resolve_condition_wait), für
eine falsche nichts. Er öffnet eine Warteoperation nie erneut.

## Abfrage-Tasks {#query-tasks}

Zielt eine Control-Plane-Abfrage auf einen Workflow mit Code in einer externen
Laufzeitumgebung, kann der eigenständige Server diesen nicht im PHP-Prozess
wiedergeben. Stattdessen erstellt er einen kurzlebigen Abfrage-Task und wartet
auf Ausführung durch einen aktiven abfragefähigen Worker auf der
Workflow-Task-Warteschlange. Dies gilt auch für entfernte PHP-SDK-Worker mit
Workflow-Code außerhalb des Server-Prozesses.

Abfrage-Tasks sind schreibgeschützt. Worker geben die gelieferte Historie wieder,
rufen den registrierten Abfrage-Handler auf und schließen den Abfrage-Task ab
oder melden Fehler. Sie schreiben keine dauerhaften Historienereignisse und
werden nach Timeout der Control-Plane-Abfrage des Aufrufers nicht wiederholt.

| Endpunkt | Beschreibung |
|----------|-------------|
| `POST /api/worker/query-tasks/poll` | Abfrage-Task auf der registrierten Task-Warteschlange eines Workers per Long Polling abfragen |
| `POST /api/worker/query-tasks/{query_task_id}/complete` | Abfrageergebnis übermitteln |
| `POST /api/worker/query-tasks/{query_task_id}/fail` | Abfrage ablehnen oder als fehlgeschlagen melden |

Abfrageanfrage:

```json
{
  "worker_id": "py-worker-1",
  "task_queue": "orders"
}
```

Abfrageantwort:

```json
{
  "poll_status": "leased",
  "task": {
    "query_task_id": "01J...",
    "query_task_attempt": 1,
    "workflow_id": "order-123",
    "run_id": "01J...",
    "workflow_type": "order-processing",
    "query_name": "status",
    "payload_codec": "avro",
    "workflow_arguments": { "codec": "avro", "blob": "<base64-avro-bytes>" },
    "query_arguments": { "codec": "avro", "blob": "<base64-avro-bytes>" },
    "history_events": [],
    "task_queue": "orders",
    "lease_owner": "py-worker-1",
    "lease_expires_at": "2026-04-18T12:00:00.000000Z"
  },
  "protocol_version": "1.20",
  "server_capabilities": { "query_tasks": true }
}
```

`task` ist `null`, wenn die Abfrage keine Lease liefert. Unterscheiden Sie mit
`poll_status` gewöhnliches leeres Warten von Drosselung oder vorübergehender
Nichtverfügbarkeit. Der Worker muss bei Abschluss oder Fehler `lease_owner`
und `query_task_attempt` zurücksenden. Veraltete Versuche und falsche
Lease-Inhaber werden abgelehnt.

Abschlussanfrage:

```json
{
  "lease_owner": "py-worker-1",
  "query_task_attempt": 1,
  "result": { "status": "ready" },
  "result_envelope": { "codec": "avro", "blob": "<base64-avro-bytes>" }
}
```

Fehleranfrage:

```json
{
  "lease_owner": "py-worker-1",
  "query_task_attempt": 1,
  "failure": {
    "reason": "rejected_unknown_query",
    "message": "unknown query 'status'",
    "type": "QueryFailed"
  }
}
```

Verwenden Sie `reason: "rejected_unknown_query"`, wenn der Workflow-Typ keinen
passenden Abfrage-Handler hat. Der Control-Plane-Aufrufer erhält `404`.
Deklariert der Vertrag des Laufs Abfragen (`declared_queries` in
`WorkflowStarted`), beantwortet Native Server einen nicht deklarierten
Abfragenamen selbst mit `404` und `reason: "rejected_unknown_query"` und
erzeugt keinen Abfrage-Task. Argumente, die nicht zum deklarierten
Abfragevertrag passen, werden mit `422` und
`reason: "invalid_query_arguments"` abgelehnt. Deklariert der Lauf keine
Abfragen, geht jede Abfrage an einen Worker, der entscheidet. Andere Worker-Abfragefehler sollten `reason: "query_rejected"` verwenden und
`409` liefern. Kann kein aktiver Worker die Abfrage annehmen, liefert die
Control Plane `query_worker_unavailable`. Kommt vor dem konfigurierten Timeout
kein Ergebnis, liefert sie `query_worker_timeout`.

## Aktivitäts-Task-Brücke {#activity-task-bridge}

Der Vertrag `ActivityTaskBridge` definiert die Interaktion externer Worker mit Aktivitäts-Tasks:

| Operation | Beschreibung |
|------|-------------|
| `poll` | Bereite Aktivitäts-Tasks passend zu Warteschlange und Kompatibilität finden |
| `claim` / `claimStatus` | Bestimmten Aktivitäts-Task mit Lease übernehmen |
| `complete` | Aktivitätsabschluss mit Ergebnis aufzeichnen |
| `fail` | Aktivitätsfehler mit optionalem Codec-getaggtem `failure.details` aufzeichnen |
| `status` | Lebendigkeit und Abbruchzustand ohne Lease-Erneuerung prüfen |
| `heartbeat` | Lease verlängern und optional Fortschritt melden |
| `renew-lease` | Lease verlängern, ohne Fortschritt zu melden |

Aktivitäts-Heartbeat-Antworten enthalten `can_continue` und `cancel_requested`,
damit lang laufende Aktivitäten auf Abbruchanfragen reagieren können.
Stoppt ein Abbruch- oder Terminierungsbefehl des Laufs eine geleaste Aktivität,
enthalten Heartbeat-, Abschluss- und Fehlerantworten zusätzlich
`run_closed_reason` und `run_closed_at`.

`POST /api/worker/activity-tasks/{task_id}/heartbeat` trägt die Versuchsabgrenzung aus der Aktivitäts-Poll-Antwort, `lease_owner` und `activity_attempt_id`, sowie `registration_token`, wenn die Registrierung eines zurückgegeben hat. Felder des [Fortschritts-Snapshots](../features/heartbeats.md#progress-snapshots) (`message`, `current`, `total`, `unit`, `details`) stehen auf der obersten Ebene des Inhalts:

```json
{
  "lease_owner": "worker-1",
  "activity_attempt_id": "01J...",
  "registration_token": "<registration-token>",
  "message": "chunk 2",
  "current": 2,
  "total": 5
}
```

Der Server lehnt ein Feld `worker_id` oder ein verschachteltes `progress`-Objekt mit `422` und `reason: "unsupported_request_field"` ab.

`POST /api/worker/activity-tasks/{task_id}/renew-lease` erwartet `lease_owner`,
`activity_attempt_id` und `registration_token`. Eine Lease endet zum Zeitpunkt
`lease_expires_at`: standardmäßig nach fünf Minuten, oder nach höchstens
60 Sekunden, wenn der Worker die Aktivität beim Aufräumen eines abgebrochenen
Laufs übernommen hat. Verlängern Sie sie vorher, solange die
Aktivität läuft. Sonst startet der Server die Aktivität noch einmal.

`POST /api/worker/activity-tasks/{task_id}/fail` trägt dieselbe Abgrenzung und
legt den Fehler in ein `failure`-Objekt. Native Server liest nur `failure`;
die Member `message`, `exception_type` oder `non_retryable` auf oberster Ebene
werden ignoriert.

```json
{
  "lease_owner": "worker-1",
  "activity_attempt_id": "01J...",
  "registration_token": "<registration-token>",
  "failure": {
    "message": "card declined",
    "type": "CardDeclined",
    "non_retryable": true
  }
}
```

`failure.message` ist erforderlich. Die optionalen Member sind `type`, `class`,
`code` (Ganzzahl), `stack_trace`, `non_retryable`, `retryable`, `kind`,
`timeout_type` (`schedule_to_start`, `start_to_close`, `schedule_to_close`,
`heartbeat` oder `deadline_exceeded`), `cancelled`, `malformed_output`,
`details` (eine `{codec, blob}`-Envelope), `diagnostics` und
`runtime_diagnostics`. Ein Fehler wird gemäß der Wiederholungsrichtlinie der
Aktivität wiederholt, außer `non_retryable` ist `true` oder sein `type` oder
seine `class` steht in `non_retryable_error_types` der Richtlinie.

## Nutzlast-Codecs {#payload-codecs}

Jede Nutzlast-Bytefolge über die Worker-Protokollgrenze ist mit einem **`payload_codec`** versehen, der das Format des zugehörigen Blobs benennt. v2 nutzt einen sprachneutralen Codec: **`avro`**. So kann jedes SDK (Go, PHP, Python, Rust, TypeScript) Nutzlasten ohne gemeinsame Laufzeitumgebung oder Anwendungsschlüssel codieren und decodieren. Der laufende Server meldet seine Codecs unter **`capabilities.payload_codecs`** in `GET /api/cluster/info`.

### Der Codec `avro` {#the-avro-codec}

`avro` ist der typisierte v2-Wert-Codec. Jede Nutzlast nutzt das feste rekursive
Schema `durable_workflow.protocol.Value` und den Standard-Avro-Einzelobjektrahmen.
Seine benannten Zweige erhalten boolesche Werte, vorzeichenbehaftete
64-Bit-Ganzzahlen, endliche Double-Werte, Bytes, UTF-8-Zeichenfolgen, Listen und
Maps mit Zeichenfolgeschlüsseln ohne workflowspezifische Schemas oder Registry.
Siehe [Avro-Value-Protokoll](/docs/polyglot/avro-value-protocol/).

Der Server kann Nutzlasten mit einem Worker auch als Avro JSON austauschen, also als denselben Value in
JSON-Schreibweise: `{"codec":"avro-json","value":…}`. Jede Oberfläche hat einen eigenen Schalter, der
standardmäßig aus ist. Einem strikten Worker wird nie binäres Avro gesendet, daher braucht er keine
Avro-Bibliothek. Siehe [Einen Worker ohne SDK schreiben](/docs/polyglot/worker-without-sdk/).

### Übertragungsformat: Nutzlast-Envelope {#wire-format-payload-envelope}

Bei Feldern mit Nutzlastbytes (`arguments`, `result`, `payload` usw.) stellt das Worker-Protokoll den Codec neben der opaken Zeichenfolge bereit. Abfrageantworten sehen so aus:

```json
{
  "task_id": "...",
  "payload_codec": "avro",
  "arguments": {
    "codec": "avro",
    "blob": "<base64-avro-bytes>"
  },
  "history_events": [ ... ]
}
```

Der Worker liest `payload_codec` und bestätigt vor dem Decodieren `avro`. Ein unbekannter Codec-Wert ist ein Fehler. Der Worker sollte weder erkennen wollen noch raten.

Aktivitätsabschlüsse senden `result` in derselben `{codec, blob}`-Envelope.
Aktivitätsfehler dürfen strukturierte Diagnosenutzlasten unter `failure.details`
senden. Falls vorhanden, ist auch `failure.details` eine `{codec, blob}`-Envelope.
Der Server speichert den Detail-Blob unverändert und zeichnet
`details_payload_codec` mit der dauerhaften Fehlernutzlast auf. Nicht-PHP-Worker
können Diagnosedaten damit ohne PHP-Serialisierung verlustfrei austauschen.

Die stabile sprachübergreifende Fehleroberfläche besteht aus `activity_type`,
`failure_category`, `exception_type`, `message`, `code`, `non_retryable` und
Codec-getaggten `details`. Laufzeitfelder wie Ausnahmeklassennamen,
Quelldateipfade, Zeilennummern und Stacktraces dienen nur der Diagnose. SDKs
sollten sie nicht in ihrem Standard-`exception_payload` offenlegen. Sie dürfen
sie nur zeigen, wenn Worker oder Server explizit eine `diagnostics`- oder
`runtime_diagnostics`-Envelope aufzeichnen.

### Einen Workflow starten {#starting-a-workflow}

`POST /api/workflows` akzeptiert `input` in zwei Formen:

1. **Einfaches JSON-Array**: Der Server überführt jeden JSON-Wert in das feste
   Avro-Value-Schema. JSON kann den Bytes-Zweig nicht ausdrücken. Clients mit
   Bytes senden eine explizite Avro-Envelope.

   ```json
   { "workflow_type": "MyWorkflow", "input": ["hello", 42] }
   ```

2. **Explizite Envelope**: für Clients mit bereits codierten Bytes:

   ```json
   {
     "workflow_type": "MyWorkflow",
     "input": { "codec": "avro", "blob": "<base64-avro-bytes>" }
   }
   ```

Der Server speichert den Blob unverändert und kennzeichnet den Lauf mit `avro`.

Der Codec wird auf `WorkflowRun` gespeichert und **gilt für die gesamte Laufdauer**: Aktivitätsargumente und -ergebnisse, Signal-/Update-Argumente und Kind-Workflow-Eingaben sind alle Avro-codiert.

## Die Brücken auflösen {#resolving-the-bridges}

Beide Brücken sind im Laravel-Container registriert und direkt auflösbar:

```php
use Workflow\V2\Contracts\WorkflowTaskBridge;
use Workflow\V2\Contracts\ActivityTaskBridge;

$workflowBridge = app(WorkflowTaskBridge::class);
$activityBridge = app(ActivityTaskBridge::class);
```

## Verwandte Leitfäden {#related-guides}

- [Server](./server.md) beschreibt die Control-Plane-Endpunkte und die Bereitstellungsform dieses Protokolls.
- [Einen Worker ohne SDK schreiben](./worker-without-sdk.md) zeigt, wie `dw`
  einen kleinen Worker schreibt, den Sie als Vorlage für Ihre Sprache nehmen
  können.
