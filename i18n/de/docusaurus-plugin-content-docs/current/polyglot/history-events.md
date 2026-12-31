---
sidebar_position: 7
title: Historienereignisse
description: Jeder Historienereignistyp, den Native Server aufzeichnet, wann er geschrieben wird, welche Nutzlast-Member er trägt und ob er dem Lauf einen Workflow-Task gibt.
tags:
  - worker-protocol
  - external-workers
  - polyglot
keywords:
  - Workflow-Historienereignisse
  - Nutzlast von Historienereignissen
  - Zeitstempel recorded_at
  - Replay-Historie für Worker
---

# Historienereignisse {#history-events}

Die Historie eines Laufs ist eine geordnete Liste von Ereignissen. Worker
spielen sie bei jedem Workflow-Task erneut ab, und die Control Plane stellt
sie Betreibern und Werkzeugen bereit. Diese Seite listet jeden Ereignistyp
auf, den Native Server aufzeichnet, wann er geschrieben wird, welche
Nutzlast-Member er trägt und ob er dem Lauf einen Workflow-Task gibt. Die
[Referenz der Workflow-Task-Befehle](./workflow-task-commands.md) sagt, welcher
Befehl welche Ereignisse aufzeichnet.

Nutzlast-Member sind so aufgeführt, wie Native sie schreibt. Ein als optional
gekennzeichnetes Member fehlt, wenn es keinen Wert hat. Jeder Nutzlast können
neue Member hinzugefügt werden, daher sollte ein Replayer Member ignorieren,
die er nicht kennt.

## Ereignistypen, die ein Worker nicht kennt {#unknown-event-types}

Ein neuerer Server kann einen Ereignistyp aufzeichnen, den ein Worker noch
nicht kennt. Der Worker übergeht ein solches Ereignis und schreibt je Typ eine
Zeile ins Log.

Es gibt eine Ausnahme. Hat die Nutzlast eines dieser Member, gehört das
Ereignis zu einem Schritt, einem Bereich oder einer Warteoperation des Workflows:
`sequence`, `workflow_sequence`, `operation_sequence`, `turn_sequence`,
`activity_execution_id`, `child_call_id`, `condition_wait_id`, `scope_id`,
`selection_group_id`, `service_call_id`, `signal_wait_id` oder `timer_id`.
Es zu übergehen könnte ändern, was der Workflow tut. Deshalb lässt der Worker
den Workflow-Task fehlschlagen. Der Server bietet den Task dann erneut an, und
ein Worker, der den Typ kennt, kann ihn übernehmen.

## Ereignis-Envelopes {#event-envelopes}

Dasselbe gespeicherte Ereignis erreicht einen Leser in einer von zwei
Envelopes.

**Worker-Historie.** Workflow-Task-Polls enthalten `history_events`, und
`POST /api/worker/workflow-tasks/{task_id}/history` liefert die folgenden
Seiten. Jedes Ereignis ist:

| Member | Typ | Bedeutung |
| --- | --- | --- |
| `id` | Zeichenfolge | Die ID des Ereignisses. |
| `sequence` | Ganzzahl | Die Position des Ereignisses in der Historie des Laufs, ab 1. |
| `event_type` | Zeichenfolge | Einer der Typen auf dieser Seite. |
| `payload` | Objekt | Die Member des Ereignisses. |
| `recorded_at` | Zeichenfolge oder null | RFC-3339-Zeit mit Mikrosekunden, etwa `2026-12-20T10:15:30.123456Z`. Null bei einem importierten Ereignis ohne Zeit. |
| `workflow_task_id` | Zeichenfolge oder null | Der Task, unter dem das Ereignis aufgezeichnet wurde. |
| `workflow_command_id` | Zeichenfolge oder null | Der Befehl (Start, Signal, Update, Abbruch und so weiter), zu dem das Ereignis gehört. |
| `namespace` | Zeichenfolge | Der Namespace des Laufs. |

In der Worker-Historie sind Nutzlastwerte (`arguments`, `result`, `output`,
`value`, `command.payload`, `activity.arguments`, `activity.result` und
`exception.details`) immer
[Nutzlast-Envelopes](./avro-value-protocol.md), `{"codec": "avro", "blob": ...}`,
oder [externe Nutzlastreferenzen](./server-api-reference.md#external-payload-reference-envelope).

**Control-Plane-Historie.** `GET /api/workflows/{workflow_id}/runs/{run_id}/history`
antwortet mit `{workflow_id, run_id, events, next_page_token}`, und jedes
Ereignis ist:

| Member | Typ | Bedeutung |
| --- | --- | --- |
| `sequence` | Ganzzahl | Die Position des Ereignisses. |
| `event_type` | Zeichenfolge | Der Ereignistyp. |
| `timestamp` | Zeichenfolge oder null | Dieselbe Zeit, die die Worker-Historie `recorded_at` nennt. |
| `principal` | Objekt oder null | `{type, id, label}` des Aufrufers, dessen Befehl das Ereignis aufzeichnet. |
| `payload` | Objekt | Die Member des Ereignisses. |

Die Control-Plane-Historie hat kein `id`, `workflow_task_id`,
`workflow_command_id` oder `namespace`. Senden Sie für
die nächste Seite das `next_page_token` der Antwort als gleichnamigen
Query-Parameter zurück.

**Zeitplan-Historie.** Lebenszyklusereignisse von Zeitplänen stehen in keiner
Laufhistorie. `GET /api/schedules/{schedule_id}/history` liefert sie als
`{schedule_id, namespace, events, next_cursor, has_more}`, jedes Ereignis mit
`id, sequence, event_type, payload, workflow_instance_id, workflow_run_id,
recorded_at`. `ScheduleTriggered` wird in beide geschrieben: in die Historie
des Zeitplans und in die Historie des Laufs, den er gestartet hat.

### Snapshots {#snapshots}

Manche Nutzlasten tragen außerdem Snapshots, die Leser für die Anzeige
verwenden. Das Replay benötigt sie nicht.

- `task`: der Workflow-, Aktivitäts- oder Timer-Task, unter dem das Ereignis
  aufgezeichnet wurde, mit `id`, `type`, `status`, `attempt_count`,
  `repair_count`, `queue`, `connection` und, sofern gesetzt, den Lease- und
  Dispatch-Zeiten.
- `command`: der Control-Plane-Befehl, den das Ereignis aufzeichnet, mit `id`,
  `sequence`, `type`, `status`, `outcome`, der `payload`-Envelope, wenn der
  Befehl eine Eingabe trug, und den Membern `principal_*`, `request_*` und
  `correlation_id` des Aufrufers.

### Das nachträgliche Member `workflow_sequence` {#late-workflow-sequence}

In der Worker-Historie trägt ein `SignalReceived`-Ereignis, dessen Signal
angewendet wurde, ein weiteres Nutzlast-Member, `workflow_sequence`: die
Sequenz des Ereignisses `SignalApplied`, das es
angewendet hat. Das Member erscheint, sobald die Historie, die ein Worker
liest, diese Anwendung enthält, und ändert sich danach nie mehr. Das
gespeicherte Ereignis selbst ändert sich nie, daher zeigen
Control-Plane-Historie und Historienexport es ohne das Member. Ein Worker, der
ein zwischengespeichertes `SignalReceived` mit einer frischen Seite
vergleicht, behandelt beide Formen als ein Ereignis. Siehe
[Seitenweise Historie](./worker-protocol.md#paginated-history).

### Workflow-Tasks {#wakes}

„Gibt dem Lauf einen Workflow-Task“ bedeutet im Folgenden, dass der Server
einen Workflow-Task für den Lauf erzeugt oder sich einem bestehenden bereiten
Task anschließt. Ereignisse, die beim Abschluss eines Workflow-Tasks
geschrieben werden, gehören zu dieser Runde und geben keinen eigenen Task.

Innerhalb einer `all`-[Parallelgruppe](./workflow-task-commands.md#parallel-groups)
gibt das schließende Ereignis eines Mitglieds nur dann einen Task, wenn die
Gruppe entschieden ist. Das Ereignis eines Mitglieds trägt die Gruppenfelder
`parallel_group_id`, `parallel_group_kind`, `parallel_group_mode`,
`parallel_group_base_sequence`, `parallel_group_size`,
`parallel_group_index`, `parallel_group_path` und, sofern gesetzt,
`parallel_group_policy` und die Felder `selection_member_*`. Diese werden im
Folgenden die Gruppenfelder genannt.

## Start und Schließen {#start-and-close}

### `StartAccepted` {#startaccepted}

Geschrieben, wenn eine Startanfrage angenommen wird: Ein neuer Lauf startet,
ein `use_existing`-Start liefert den aktiven Lauf zurück, oder ein Lauf wird
per Redrive neu ausgeführt.

Nutzlast: `workflow_instance_id`, `workflow_run_id`, `workflow_type`,
`workflow_class`, `workflow_command_id`, `memo`, `business_key`,
`visibility_labels`, `search_attributes` und `outcome` (`started_new`,
`returned_existing_active` oder `redriven`). Ein zurückgelieferter Lauf hat
außerdem `rejection_reason: null`. Kein eigener Workflow-Task.

### `StartRejected` {#startrejected}

Geschrieben im bestehenden Lauf, wenn ein Start mit derselben Workflow-ID als
Duplikat abgelehnt wird.

Nutzlast: die Member von `StartAccepted` mit `outcome: "rejected_duplicate"`
und `rejection_reason: "instance_already_started"`.

Gibt keinen Workflow-Task.

`StartRejected` und ein zweites `StartAccepted` sind keine Schritte, und das
Replay übergeht beide. Sie können überall in der Historie eines offenen Laufs
stehen, auch zwischen den Ereignissen eines einzelnen Schritts. Wird ein Start
abgelehnt, nachdem der Lauf geschlossen wurde, steht `StartRejected` hinter dem
abschließenden Ereignis.

### `WorkflowStarted` {#workflowstarted}

Geschrieben als erstes Ereignis eines Laufs, mit seinem ersten Workflow-Task.

Nutzlast: `workflow_instance_id`, `workflow_run_id`, `workflow_type`,
`workflow_class`, `workflow_command_id` und, sofern gesetzt, `memo`,
`business_key`, `search_attributes`, `visibility_labels`, `compatibility`,
`execution_timeout_seconds`, `run_timeout_seconds`, `execution_deadline_at`,
`run_deadline_at`, `workflow_timeout_limits`, `timeout_cleanup`
(`{allowance_seconds, work_deadlines}`) und
`workflow_definition_fingerprint`.

Haben die Worker des Laufs einen Befehlsvertrag registriert, wird der Vertrag
des Laufs hier aufgezeichnet: `declared_signals`,
`declared_signal_contracts`, `declared_queries`, `declared_query_contracts`,
`declared_updates`, `declared_update_contracts`,
`declared_update_validators`, `declared_entry_method`,
`declared_entry_mode` und `declared_entry_declaring_class`. Siehe
[Signale und Updates in einem Workflow-Task](./worker-protocol.md#signal-delivery-tasks).

Ein Kindlauf ergänzt `parent_workflow_instance_id`, `parent_workflow_run_id`,
`parent_sequence`, `workflow_link_id`, `child_call_id`, `retry_policy` und
`timeout_policy`; ein wiederholtes Kind ergänzt `retry_attempt` und
`retry_of_child_workflow_run_id`. Ein fortgesetzter Lauf ergänzt
`continued_from_run_id`, `workflow_link_id` und optional `build_transition`.
Ein per Redrive neu ausgeführter Lauf ergänzt `continued_from_run_id`,
`resume_step_sequence`, `recovery_kind: "redrive"` und
`replayed_started_at`.

### `WorkflowCompleted` {#workflowcompleted}

Geschrieben von [`complete_workflow`](./workflow-task-commands.md#complete_workflow).
Schließt den Lauf.

Nutzlast: `output` (Envelope), `payload_codec: "avro"` und `command` mit
`type: "complete_workflow"`, `source: "worker_protocol"` und dem Principal
des Workers.

Kam der Abbruch des Laufs [zu spät](../features/cancel-and-terminate.md#status-and-history), enthält
`cancellation_too_late` dessen `request_id`, `requested_at` und `reason`.

### `WorkflowFailed` {#workflowfailed}

Geschrieben von [`fail_workflow`](./workflow-task-commands.md#fail_workflow).
Schließt den Lauf.

Nutzlast: `failure_id`, `source_kind: "workflow_run"`, `source_id`,
`failure_category`, `non_retryable`, `exception_type`, `exception_class`,
`message`, `exception` und die Worker-Zuordnung `command` mit
`type: "fail_workflow"`. Optional: `failed_step_sequence` mit
`failed_step_kind: "activity"`.

Kam der Abbruch des Laufs [zu spät](../features/cancel-and-terminate.md#status-and-history), enthält
`cancellation_too_late` dessen `request_id`, `requested_at` und `reason`.

### `WorkflowContinuedAsNew` {#workflowcontinuedasnew}

Geschrieben von [`continue_as_new`](./workflow-task-commands.md#continue_as_new).
Schließt den Lauf; der nächste Lauf beginnt mit seinem eigenen
`WorkflowStarted`.

Nutzlast: `sequence`, `continued_to_run_id`, `continued_to_run_number`,
`workflow_link_id`, `closed_reason: "continued"` und optional
`build_transition`.

### `WorkflowTimedOut` {#workflowtimedout}

Geschrieben, wenn die Ausführungs- oder Lauffrist des Laufs verstreicht: beim
nächsten Worker-Aufruf des Laufs nach der Frist, durch den Hintergrunddurchlauf
für Läufe mit [Timeout-Bereinigung](../features/cancel-and-terminate.md) oder wenn die
Timeout-Bereinigung endet. Schließt den Lauf.

Nutzlast: `failure_id`, `timeout_kind` (`execution_timeout` oder
`run_timeout`), `failure_category: "timeout"`, `message`, `exception_type: "workflow_timed_out"`,
`execution_deadline_at`, `run_deadline_at` und optional `timeout_cleanup`
und `cancellation_cleanup`.

### `WorkflowTimeoutCleanupStarted` {#workflowtimeoutcleanupstarted}

Geschrieben, wenn ein Lauf mit Zeitzugabe für die Timeout-Bereinigung seine
Arbeitsfrist erreicht. Der Lauf erhält eine Abbruchanfrage und Zeit zur
Bereinigung, statt sofort zu schließen.

Nutzlast: `workflow_command_id`, `timeout_kind`, `work_deadline_at`,
`cleanup_deadline_at`, `hard_deadline_at` und `detected_at`.

### `CancelRequested` {#cancelrequested}

Geschrieben, wenn ein abgebrochener Lauf nichts aufzuräumen hat: Kein Worker hat
ihn bisher übernommen, oder er ist eine Aktivität, die für sich allein gestartet
wurde. `WorkflowCancelled` folgt sofort.

Nutzlast: `workflow_command_id`, `workflow_instance_id`, `workflow_run_id`,
`command_type: "cancel"` und optional `reason`.

### `WorkflowCancelled` {#workflowcancelled}

Geschrieben, wenn der Lauf als abgebrochen schließt: direkt nach
`CancelRequested` oder wenn das Aufräumen beendet ist. Schließt den Lauf.

Nutzlast: `workflow_instance_id`, `workflow_run_id`, `failure_id`,
`failure_category`, `closed_reason`, `exception_type: "workflow_cancelled"`,
`message` und optional `reason`. `closed_reason` ist `cancelled`,
`cleanup_timed_out`, wenn das Zeitlimit abgelaufen war, oder `cleanup_failed`, wenn
das Aufräumen mit einem Fehler endete. Ein Schließen nach dem Aufräumen ergänzt
`cancellation_cleanup` mit `request_id`, `outcome` (`completed`,
`deadline_expired`, `failed`, `not_delivered` oder `unavailable`),
`cleanup_deadline_at`, `delivery_history_event_id`, `delivery_sequence` und
`finished_at`. Beim Ergebnis `failed` kommt `failure` hinzu, mit `type` und
`message` des Fehlers und, wenn eine Aktivität ihn verursacht hat,
`activity_execution_id`, `activity_type` und `sequence`.

### `TerminateRequested` {#terminaterequested}

Geschrieben von `POST /api/workflows/{workflow_id}/terminate` oder durch die
Parent-Close-Richtlinie `terminate` eines Elternlaufs. `WorkflowTerminated`
folgt sofort.

Nutzlast: `workflow_command_id`, `workflow_instance_id`, `workflow_run_id`,
`command_type: "terminate"` und optional `reason`.

### `WorkflowTerminated` {#workflowterminated}

Geschrieben direkt nach `TerminateRequested`. Schließt den Lauf ohne
Bereinigung.

Nutzlast: `workflow_instance_id`, `workflow_run_id`, `failure_id`,
`failure_category`, `closed_reason: "terminated"`, `exception_type: "workflow_terminated"`,
`message` und optional `reason`.

### `ArchiveRequested` {#archiverequested}

Geschrieben von `POST /api/workflows/{workflow_id}/runs/{run_id}/archive` für
einen geschlossenen Lauf.

Nutzlast: `workflow_command_id`, `workflow_instance_id`, `workflow_run_id`,
`command_type: "archive"`, `outcome` (`archived` oder `archive_not_needed`)
und optional `reason`.

### `WorkflowArchived` {#workflowarchived}

Geschrieben nach `ArchiveRequested`, wenn der Lauf noch nicht archiviert war.

Nutzlast: `workflow_instance_id`, `workflow_run_id`, `archive_command_id` und
optional `reason`.

### `RepairRequested` {#repairrequested}

Geschrieben bei einer Reparaturanfrage oder wenn ein Worker herunterfährt und
sein geleaster Task repariert wird.

Nutzlast: `workflow_command_id`, `workflow_instance_id`, `workflow_run_id`,
`command_type: "repair"`, `outcome` (`repair_dispatched` oder
`repair_not_needed`), `liveness_state`, `wait_kind`, `task_id` und
`task_type`.

## Kooperativer Abbruch {#cooperative-cancellation}

Siehe [Kooperativer Abbruch](../features/cancel-and-terminate.md).

### `CooperativeCancellationRequested` {#cooperativecancellationrequested}

Geschrieben von `POST /api/workflows/{workflow_id}/cancel`, wenn der Abbruch oder
das Schließen eines Elternlaufs ein Kind erreicht, von einem Zeitplan mit
`cancel_other` oder wenn die
Timeout-Bereinigung beginnt. Gibt dem Lauf einen Workflow-Task.

Nutzlast: `workflow_command_id`, `workflow_instance_id`, `workflow_run_id`,
`command_type: "request_cancellation"`, `cleanup_deadline_at`, optional
`reason` und `cancellation`: der Abbruchkontext mit `schema`,
`request_id`, `root_request_id`, `root_workflow_instance_id`,
`root_workflow_run_id`, `parent_request_id`, `reason`, `requester`,
`source`, `requested_at`, `cleanup_deadline_at`, `lineage` und, bei einem
Timeout, `cause`.

### `CooperativeCancellationDelivered` {#cooperativecancellationdelivered}

Geschrieben von `POST /api/worker/workflow-tasks/{task_id}/deliver-cancellation`,
wenn der Worker den Abbruch an eine erwartete Operation zustellt, oder dort, wo der Fehler
eines abgebrochenen Bereichs den äußersten Bereich verlässt (`call_kind: "cancellation_scope"`).

Nutzlast: `workflow_command_id`, `workflow_run_id`, `sequence`, `call_kind`,
`cancellation` und optional `sequence_span`, `operation_sequence` und
`operation_sequence_span`.

### `ParentCloseCancellationRequested` {#parentclosecancellationrequested}

Einmal geschrieben in einem schließenden Elternlauf, der keine eigene
Abbruchanfrage hatte, bevor er `request_cancellation`-Parent-Close-Richtlinien
anwendet.

Nutzlast: `parent_terminal_history_event_id`, `parent_terminal_event_type`
und `cancellation` mit `source: "parent_close_policy"`.

### `ParentClosePolicyApplied` {#parentclosepolicyapplied}

Geschrieben in einem Elternlauf, der durch Abschluss, Fehlschlag, Abbruch,
Terminierung oder Timeout geschlossen wurde, einmal für jedes offene Kind,
dessen Parent-Close-Richtlinie angewendet wurde. Continue-as-new wendet keine
Richtlinie an.

Nutzlast: `child_instance_id`, `child_run_id`, `policy` und `reason`. Mit
`request_cancellation` außerdem `request_id` und `cancellation`.

### `ParentClosePolicyFailed` {#parentclosepolicyfailed}

Geschrieben anstelle von `ParentClosePolicyApplied`, wenn die Richtlinie nicht
angewendet werden konnte.

Nutzlast: `child_instance_id`, `child_run_id`, `policy`, `reason` und
`error`. Mit `request_cancellation` außerdem `request_id`,
`request_diagnostics` und `cancellation: null`.

## Abbruchbereiche {#cancellation-scopes}

Siehe [Routen für Abbruchbereiche](./workflow-task-commands.md#cancellation-scope-routes).
Das `schema` jeder Nutzlast nennt ihre Version.

### `CancellationScopeOpened` {#cancellationscopeopened}

Geschrieben von der Route `cancellation-scopes/open`. Eine wiederholte Anfrage
zeichnet nichts auf.

Nutzlast: `schema: "durable-workflow.cancellation-scope/v1"`,
`workflow_run_id`, `sequence`, `scope_id`, `parent_scope_id` (standardmäßig
`root`) und `shield_parent`.

### `ScopeCancellationRequested` {#scopecancellationrequested}

Geschrieben von
[`request_scope_cancellation`](./workflow-task-commands.md#request_scope_cancellation)
als Schritt des Befehls.

Nutzlast: `schema: "durable-workflow.scope-cancellation-request/v1"`,
`workflow_run_id`, `sequence`, `scope_id`, `request_outcome` (`accepted` oder
`existing`), `request_id`, `request_history_event_id`, `reason`,
`cleanup_timeout_seconds` und, wenn der Handler eines Updates angefragt hat,
`update_id`. Eine `accepted`-Anfrage gibt dem Lauf einen
Workflow-Task, wenn er keinen offenen hat.

### `CancellationScopeRequested` {#cancellationscoperequested}

Geschrieben für jeden Bereich, den ein Abbruch erreicht: den Bereich, den ein
`request_scope_cancellation` nennt, die nicht abgeschirmten Bereiche innerhalb
eines Bereichs, der vorbereitet wird, die Bereiche innerhalb der Wurzel, wenn
der Lauf eine kooperative Abbruchanfrage erhält, und die Bereiche, die die
Timeout-Bereinigung erreicht.

Nutzlast: `schema: "durable-workflow.cancellation-scope-request/v1"`,
`workflow_run_id`, `scope_id`, `parent_scope_id` (null bei einer direkten
Anfrage), `request_id`, `cancellation` und, wenn der Workflow diesen Bereich oder
einen um ihn herum selbst abgebrochen hat, `cleanup_timeout_seconds`. Gibt dem Lauf einen Workflow-Task
mit `resume_source_kind: "cancellation_scope_request"`, wenn er keinen
bereiten oder geleasten hat.

### `CancellationScopeRequestConflicted` {#cancellationscoperequestconflicted}

Geschrieben, wenn ein Bereich, der bereits eine Abbruchanfrage hat, eine
weitere von einer anderen Wurzelanfrage erbt. Die erste Anfrage bleibt in
Kraft.

Nutzlast: `schema`, `workflow_run_id`, `scope_id`, `parent_scope_id`,
`reason: "cancellation_root_conflict"`, `accepted_cancellation` und
`incoming_cancellation`.

### `CancellationScopeDeliveryPrepared` {#cancellationscopedeliveryprepared}

Geschrieben von der Route `cancellation-scopes/prepare`. Es legt die Mitglieder
fest, die die Zustellung abbrechen wird.

Nutzlast: `schema: "durable-workflow.cancellation-scope-preparation/v5"`,
`workflow_run_id`, `scope_id`, `request_id`, `cancellation`, `sequence`,
`call_kind`, `sequence_span`, `operation_sequence`,
`operation_sequence_span`, `authority_deadline_at`, `cleanup_ends_at`, wenn der
Worker [danach gefragt hat](./workflow-task-commands.md#cancellation-scope-routes),
und die Mitgliederlisten
`activity_members`, `timer_members`, `wait_members`, `child_members` und
`descendant_members`.

### `CancellationScopeDelivered` {#cancellationscopedelivered}

Geschrieben von der Route `cancellation-scopes/deliver`, nach den
Abbruchereignissen der Mitglieder.

Nutzlast: die Member der Vorbereitung ohne die Mitgliederlisten, mit
`schema: "durable-workflow.cancellation-scope-delivery/v1"` und
`preparation_history_event_id`.

## Aktivitäten {#activities}

Aktivitätsereignisse teilen eine Aktivitätsnutzlast: `activity_execution_id`,
`activity_type`, `activity_class`, `sequence` und ein `activity`-Objekt mit
`id`, `idempotency_key`, `sequence`, `type`, `class`, `activity_type`,
`status`, `attempt_count`, `attempt_id`, `queue`, `payload_codec`,
`closed_at`, `exception`, `local_activity` und, sofern gesetzt, `arguments`,
`retry_policy`, `cancellation_policy`, `cancellation_scope_id`,
`worker_session`, `started_at`, `last_heartbeat_at` und den Fristen. Für ein
Gruppenmitglied kommen die Gruppenfelder hinzu. Ereignisse aus
[`record_local_activity`](./workflow-task-commands.md#record_local_activity)
tragen außerdem `execution_mode: "local"`, `local_activity: true` und
`workflow_task_id`.

### `ActivityScheduled` {#activityscheduled}

Geschrieben von
[`schedule_activity`](./workflow-task-commands.md#schedule_activity), bei
einem eigenständigen Aktivitätsstart und für eine lokale Aktivität. Erzeugt
einen Aktivitäts-Task, keinen Workflow-Task.

Nutzlast: die Aktivitätsnutzlast und optional
`grouped_workflow_turn_inputs_required: true`.

### `ActivityStarted` {#activitystarted}

Geschrieben, wenn ein Versuch beginnt: Ein Aktivitäts-Poll least ihn, oder die
Route `admit` lässt ihn zu.

Nutzlast: die Aktivitätsnutzlast mit `status: "running"` plus
`activity_attempt_id` und `attempt_number`.

### `ActivityHeartbeatRecorded` {#activityheartbeatrecorded}

Geschrieben für jeden angenommenen Aktivitäts-Heartbeat. Ein abgelehnter
Heartbeat zeichnet nichts auf.

Nutzlast: die Aktivitätsnutzlast, `activity_attempt_id`, `attempt_number`,
`heartbeat_at`, `lease_expires_at`, `progress` (`message`, `unit`,
`current`, `total` und `details`, jeweils optional) und `activity_attempt`
(`id`, `attempt_number`, `status`, `task_id`, `lease_owner`,
`last_heartbeat_at`, `lease_expires_at`, `started_at`).

### `ActivityRetryScheduled` {#activityretryscheduled}

Geschrieben, wenn ein Versuch fehlschlägt oder abläuft und die
Wiederholungsrichtlinie einen weiteren zulässt. Eine Wiederholung einer
gewöhnlichen Aktivität erzeugt einen neuen Aktivitäts-Task, keinen
Workflow-Task.

Die Historie enthält die ersten zehn Versuche einer Aktivität und den letzten. Das letzte
`ActivityStarted` nennt die Versuche dazwischen in `attempts_not_recorded` (`first`,
`last`), und das Ereignis, das die Aktivität beendet, enthält den letzten Fehler in
`last_failure` (`attempt`, `kind`, `type`, `message`, `at`).

Nutzlast: die Aktivitätsnutzlast, `activity_attempt_id`, `retry_task_id`,
`retry_of_task_id`, `retry_available_at`, `retry_backoff_seconds`,
`retry_after_attempt_id`, `retry_after_attempt`, `max_attempts`,
`retry_policy`, `exception_type`, `exception_class`, `message`, `code`,
`exception` und `activity_attempt`. Ein Timeout ergänzt `timeout_kind`; ein
verlorenes Lease ergänzt `failure_reason`, `lease_expires_at`, `lease_owner`
und `retry_reason`.

### `ActivityCompleted` {#activitycompleted}

Geschrieben, wenn ein Aktivitäts-Worker ein Ergebnis meldet oder eine lokale
Aktivität abgeschlossen wird. Gibt dem Lauf einen Workflow-Task.

Nutzlast: die Aktivitätsnutzlast mit `status: "completed"`,
`activity_attempt_id`, `attempt_number`, `result` (Envelope) und
`payload_codec: "avro"`.

### `ActivityFailed` {#activityfailed}

Geschrieben, wenn ein Versuch fehlschlägt und keine Wiederholung folgt: ein
nicht wiederholbarer Fehler, der letzte Versuch, ein Ergebnis über einer
strukturellen Grenze oder ein verlorenes Lease. Gibt dem Lauf einen
Workflow-Task.

Nutzlast: die Aktivitätsnutzlast, `activity_attempt_id`, `attempt_number`,
`failure_id`, `failure_category` (`activity`, `structural_limit` oder
`internal`), `non_retryable`, `exception_type`, `exception_class`,
`message`, `code` und `exception`, mit optional `exception.causes`.

Ging der Worker der Aktivität verloren, ist `failure_reason` `lease_expired` oder `worker_deregistered` und `exception_type` ist `activity_lease_expired`. Bei einer lokalen Aktivität ist `exception_type` `interrupted`.

### `ActivityTimedOut` {#activitytimedout}

Geschrieben, wenn ein Aktivitäts-Timeout auslöst und keine Wiederholung folgt.
Gibt dem Lauf einen Workflow-Task.

Nutzlast: die Aktivitätsnutzlast, `activity_attempt_id`, `attempt_number`,
`failure_id`, `failure_category: "timeout"`, `timeout_kind`
(`schedule_to_start`, `start_to_close`, `schedule_to_close` oder
`heartbeat`), `message`, `exception_type: "activity_timed_out"`, `schedule_deadline_at`,
`close_deadline_at`, `schedule_to_close_deadline_at` und
`heartbeat_deadline_at`.

### `ActivityCancelled` {#activitycancelled}

Geschrieben, wenn eine offene Aktivität abgebrochen wird: Der Lauf wird
abgebrochen, terminiert, läuft ab oder schließt sich selbst, ein kooperativer
Abbruch wird an sie zugestellt, eine `cancel_remaining`-Gruppe oder
[`cancel_selection_operation`](./workflow-task-commands.md#cancel_selection_operation)
bricht sie ab, oder eine Zustellung eines Abbruchbereichs erreicht sie. Kein
eigener Workflow-Task.

Nutzlast: die Aktivitätsnutzlast mit `status: "cancelled"`,
`activity_attempt_id`, `attempt_number`, `cancelled_at`, `activity_attempt`
und, je nach Ursache, `workflow_command_id`, `cancellation_reason`
(`run_closed` bei einem Selbstschließen), `cancellation_scope` oder
`parallel_group_cancellation`.

### `ActivityCancellationAcknowledged` {#activitycancellationacknowledged}

Geschrieben, wenn ein Aktivitäts-Worker einen Abbruch mit
`POST /api/worker/activity-tasks/{task_id}/acknowledge-cancellation`
bestätigt oder ein Ergebnis meldet, nachdem der Versuch abgebrochen wurde.
Eine zurückgehaltene Abbruchzustellung, die darauf gewartet hat, kann dann
fortfahren.

Nutzlast: `sequence`, `activity_execution_id`, `activity_attempt_id`,
`lease_owner`, `cancellation_history_event_id`, `request_id`,
`root_request_id`, `cleanup_deadline_at`, `callback_state: "stopped"`,
`evidence_source`, `acknowledged_at`, `cleanup_ends_at` und
`received_after_deadline`, das sich auf `cleanup_ends_at` bezieht.

`evidence_source` sagt, warum das Warten geendet hat:

- **Die Aktivität hat angehalten:** `activity_worker`, `activity_result` oder `workflow_worker`.
- **Niemand hat das Anhalten bestätigt,** die Aktivität kann also noch laufen: `lease_expired`,
  `heartbeat_timeout`, `start_to_close_timeout`, `schedule_to_close_timeout` oder `wait_limit`. Siehe
  [Wie lange der Workflow wartet](../features/cancel-and-terminate.md#wait-limit).

## Timer {#timers}

### `TimerScheduled` {#timerscheduled}

Geschrieben von [`start_timer`](./workflow-task-commands.md#start_timer) und
für den Timeout einer Signal- oder Bedingungswarteoperation. Erzeugt einen
Timer, keinen Workflow-Task.

Nutzlast: `timer_id`, `sequence`, `delay_seconds`, `fire_at` und, sofern
gesetzt, `cancellation_scope_id`, `cancellation_cleanup` und die
Gruppenfelder. Ein Warte-Timeout ergänzt `timer_kind` (`signal_timeout` oder
`condition_timeout`) und die Identitäts-Member der Warteoperation.

### `TimerFired` {#timerfired}

Geschrieben, wenn ein Timer fällig wird, oder sofort bei einem Warte-Timeout
von `0`. Gibt dem Lauf einen Workflow-Task.

Nutzlast: `timer_id`, `sequence`, `delay_seconds`, `fire_at`, `fired_at` und,
bei einem Warte-Timeout, `timer_kind`, `signal_wait_id`, `signal_name` und
die Identitäts-Member der Warteoperation, dazu die Gruppenfelder.

### `TimerCancelled` {#timercancelled}

Geschrieben, wenn ein offener Timer abgebrochen wird: Seine Warteoperation
wurde erfüllt oder hat ihr Signal erhalten, eine `cancel_remaining`-Gruppe
oder `cancel_selection_operation` hat ihn abgebrochen, der Lauf wurde
geschlossen oder abgebrochen, terminiert oder ist abgelaufen, oder eine
Zustellung eines Abbruchbereichs hat ihn erreicht.

Nutzlast: `timer_id`, `sequence`, `delay_seconds`, `fire_at`, `cancelled_at`
und, sofern gesetzt, `timer_kind`, die Identitäts-Member der Warteoperation,
die Gruppenfelder, `parallel_group_cancellation` und `cancellation_scope`.

## Signale {#signals}

### `SignalReceived` {#signalreceived}

Geschrieben, wenn der Lauf ein Signal annimmt: aus der Control Plane, aus
[`signal_external_workflow`](./workflow-task-commands.md#signal_external_workflow)
oder durch Continue-as-new in den nächsten Lauf übertragen. Ein bei der
Zulassung abgelehntes Signal zeichnet nichts auf. Ob ein Workflow-Task folgt,
beschreibt
[Signale und Updates in einem Workflow-Task](./worker-protocol.md#signal-delivery-tasks).

Nutzlast: `workflow_command_id`, `signal_id`, `workflow_instance_id`,
`workflow_run_id`, `signal_name`, `signal_wait_id`, `arguments` (Envelope)
und `payload_codec`. In der Worker-Historie außerdem das nachträgliche
[`workflow_sequence`](#late-workflow-sequence).

### `SignalApplied` {#signalapplied}

Geschrieben, wenn der Server einen Workflow-Task ausgibt, für jedes Signal, das
vorher eintraf und das der Lauf annimmt. Siehe
[Signale und Updates in einem Workflow-Task](./worker-protocol.md#signal-delivery-tasks).

Nutzlast: `workflow_command_id`, `signal_id` und `signal_name`. Nimmt eine offene
Signalwarteoperation das Signal, kommen `signal_wait_id`, `sequence` und die
Gruppenfelder hinzu. Die Argumente stehen im `SignalReceived` mit derselben
`signal_id`.

### `SignalRejected` {#signalrejected}

Geschrieben für ein Signal, das der Workflow nicht bekommt. Es gibt zwei Fälle:

- **Der Lauf wurde geschlossen, bevor er das Signal angewendet hat.**
  `rejection_reason` ist `run_closed_before_signal_applied`, und
  `terminal_reason` ist `completed`, `continued`, `failed`, `cancelled`,
  `terminated` oder `timed_out`.
- **Ein Worker hat gemeldet, dass das Signal nicht zum Workflow passt.**
  `rejection_reason` ist `invalid_signal_arguments`, und
  `withdrawn_history_sequences` nennt die Ereignisse, die nicht mehr zählen. Ein
  Replay lässt sie weg.

Ein bei der Zulassung abgelehntes Signal wird hier nicht aufgezeichnet.

Nutzlast: `workflow_command_id`, `signal_id`, `signal_name`,
`signal_wait_id`, `command_sequence`, `rejection_reason` und
`terminal_reason` oder `withdrawn_history_sequences`.

### `SignalWaitOpened` {#signalwaitopened}

Geschrieben von [`open_signal_wait`](./workflow-task-commands.md#open_signal_wait).

Nutzlast: `signal_name`, `signal_wait_id`, `sequence` und, sofern gesetzt,
`timeout_seconds`, `cancellation_scope_id` und die Gruppenfelder.

### `SignalWaitCancelled` {#signalwaitcancelled}

Geschrieben, wenn eine Zustellung eines Abbruchbereichs eine offene
Signalwarteoperation abbricht.

Nutzlast: `signal_name`, `signal_wait_id`, `sequence`, `timeout_seconds`,
optional `timer_id`, `cancelled_at` und `cancellation_scope`
(`schema: "durable-workflow.scoped-wait-cancellation/v1"`,
`workflow_run_id`, `scope_id`, `request_id`, `request_history_event_id`,
`preparation_history_event_id`, `cancellation`, `authority_deadline_at`).

### `ExternalSignalRequested` {#externalsignalrequested}

Geschrieben von
[`signal_external_workflow`](./workflow-task-commands.md#signal_external_workflow).

Nutzlast: `sequence`, `target_workflow_instance_id`,
`target_workflow_run_id`, `signal_name`, `arguments` (Envelope),
`payload_codec: "avro"` und `request_id`.

### `ExternalSignalDelivered` {#externalsignaldelivered}

Geschrieben im selben Abschluss, wenn das Ziel das Signal angenommen hat. Gibt
dem Absender einen Workflow-Task.

Nutzlast: `sequence`, `target_workflow_instance_id`,
`target_workflow_run_id`, `signal_name`, `request_id`,
`outcome: "delivered"`, `target_command_id`, `target_signal_id` und
`retained`.

### `ExternalSignalFailed` {#externalsignalfailed}

Geschrieben im selben Abschluss, wenn das Ziel das Signal nicht angenommen
hat. Gibt dem Absender einen Workflow-Task.

Nutzlast: die Identitäts-Member von `ExternalSignalDelivered`, `outcome`
(`rejected`, `target_not_found` oder `target_closed`), `reason` (zum Beispiel
`self_target`, `instance_not_found`, `run_not_found`, `run_not_active` oder
`runtime_reserved_signal`), `message` und `target_command_id`.

### `MessageCursorAdvanced` {#messagecursoradvanced}

Geschrieben, wenn der Server einen Workflow-Task ausgibt, der Signale oder
Updates anwendet, wenn ein Abschluss den Cursor eines Workflow-Streams
vorrückt und wenn ein schließender Lauf ein ausstehendes Update abschließt.

Nutzlast: `stream_key` (`instance:{workflow_id}` für Signale und Updates, der
Streamname für einen Workflow-Stream), `previous_position` und `new_position`.

## Updates {#updates}

### `UpdateAccepted` {#updateaccepted}

Geschrieben, wenn der Lauf ein Update annimmt, oder durch continue-as-new in den
nächsten Lauf übertragen. Der Lauf erhält einen Workflow-Task, wenn keiner offen
ist. Der nächste Task, den der Server ausgibt, wendet das Update an.

Nutzlast: `workflow_command_id`, `update_id`, `workflow_instance_id`,
`workflow_run_id`, `update_name`, `arguments` (Envelope) und optional
`request_id`.

### `UpdateRejected` {#updaterejected}

Geschrieben, wenn ein Update abgelehnt wird: Der Lauf ist geschlossen, der
Update-Name ist nicht deklariert, seine Argumente sind ungültig, eine
strukturelle Grenze ist erreicht, oder sein Validator lehnt es ab.

Nutzlast: `workflow_command_id`, `update_id`, `workflow_instance_id`,
`workflow_run_id`, `update_name`, `arguments` und optional
`validation_errors`.

### `UpdateApplied` {#updateapplied}

Geschrieben, wenn der Server einen Workflow-Task ausgibt, für jedes Update, das
vorher eintraf. Siehe
[Signale und Updates in einem Workflow-Task](./worker-protocol.md#signal-delivery-tasks).

Nutzlast: `workflow_command_id`, `update_id`, `workflow_instance_id`,
`workflow_run_id`, `update_name`, `arguments` (Envelope) und `sequence`, der
Workflow-Schritt, vor dem das Update kommt.

### `UpdateCompleted` {#updatecompleted}

Geschrieben von
[`complete_update`](./workflow-task-commands.md#complete_update) mit `result`
(Envelope), von [`fail_update`](./workflow-task-commands.md#fail_update) mit dem
Fehler und wenn ein Lauf mit einem noch ausstehenden Update schließt.

Nutzlast: `workflow_command_id`, `update_id`, `workflow_instance_id`,
`workflow_run_id`, `update_name`, `sequence` und je nach Fall `result` oder
`failure_id`, `failure_category`, `non_retryable`, `exception_type`,
`exception_class`, `message`, `code` und `exception`. Ein mit seinem Lauf
geschlossenes Update hat keine `sequence` und trägt
`failure_category: "application"`, `non_retryable: true` und `terminal_reason`.

## Warteoperationen und Auswahlen {#waits-and-selections}

### `ConditionWaitOpened` {#conditionwaitopened}

Geschrieben von
[`open_condition_wait`](./workflow-task-commands.md#open_condition_wait).

Nutzlast: `condition_wait_id`, `sequence` und, sofern gesetzt, `condition_key`,
`condition_definition_fingerprint`, `timeout_seconds`, `cancellation_scope_id`
und die Gruppenfelder.

### `ConditionWaitSatisfied` {#conditionwaitsatisfied}

Geschrieben von
[`resolve_condition_wait`](./workflow-task-commands.md#resolve_condition_wait).
Der Timer für die Zeitgrenze der Warteoperation wird abgebrochen.

Nutzlast: `condition_wait_id`, `sequence`, `history_sequence`, `resolved_at` und,
sofern gesetzt, `condition_key`, `condition_definition_fingerprint`, `timer_id`,
`timeout_seconds` und die Gruppenfelder.

- `history_sequence` ist das letzte Ereignis der Historie, die der Worker bei
  seiner Entscheidung hatte.
- `resolved_at` ist das `started_at` seines Workflow-Tasks. Nach der
  Warteoperation ist das die Workflow-Zeit.

In einer Historie von Server 3.76.0 kann dieses Ereignis auch nach einem Signal
stehen, nach dem die Bedingung falsch blieb. Dann folgt ein `ConditionWaitOpened`
mit derselben `condition_wait_occurrence_id`. Diese Warteoperation blieb offen.

### `ConditionWaitTimedOut` {#conditionwaittimedout}

Der Server schreibt dieses Ereignis nicht mehr. Server 3.76.0 schrieb es für
manche Warteoperationen, deren Zeitgrenze überschritten war. Eine überschrittene
Zeitgrenze erscheint als `TimerFired` mit `timer_kind: "condition_timeout"`.

### `ConditionWaitCancelled` {#conditionwaitcancelled}

Geschrieben, wenn eine Zustellung eines Abbruchbereichs oder eine
`cancel_remaining`-Gruppe eine offene Bedingungswarteoperation abbricht.

Nutzlast: die Identitäts-Member der Warteoperation, `sequence`,
`timeout_seconds`, optional `timer_id`, die Gruppenfelder und `cancelled_at`
mit `cancellation_scope` bei einem Bereich oder
`parallel_group_cancellation`
(`schema: "durable-workflow.parallel-group-cancellation/v1"`,
`policy: "cancel_remaining"`, `failure_event_sequence`,
`failed_member_index`) bei einer Gruppe.

### `SelectionResolved` {#selectionresolved}

Geschrieben, wenn das erste Mitglied einer
[Auswahl](./workflow-task-commands.md#selections) schließt. Gibt dem Lauf einen
Workflow-Task. Gewinnt eine Bedingung oder ein Signal, das der Server beim
Ausgeben eines Tasks anwendet, läuft der Workflow in diesem Task weiter.

Nutzlast: `selection_group_id`, `selection_group_base_sequence`,
`selection_group_size`, `member_key`, `member_index`,
`member_base_sequence`, `member_size`, `operation_kind`,
`operation_identity`, `outcome` (`completed` oder `failed`),
`resolution_event_id` und `resolution_event_type`.

### `SelectionCandidateReady` {#selectioncandidateready}

Der Server schreibt dieses Ereignis nicht mehr. Server 3.76.0 schrieb es, wenn ein
Kind oder ein Timer schloss, während das andere Mitglied der Auswahl, eine
Bedingungswarteoperation, noch offen war.

### `SelectionOperationCancelled` {#selectionoperationcancelled}

Geschrieben von
[`cancel_selection_operation`](./workflow-task-commands.md#cancel_selection_operation),
nach `ActivityCancelled` oder `TimerCancelled` des Unterlegenen.

Nutzlast: `selection_group_id`, `member_key`, `member_index`,
`member_base_sequence`, `member_size: 1`, `operation_kind`,
`operation_identity` und `cancelled_at`.

## Kind-Workflows {#child-workflows}

Kindereignisse im Elternlauf teilen `sequence`, `workflow_link_id`,
`child_call_id`, `child_workflow_instance_id`, `child_workflow_run_id`,
`child_workflow_class`, `child_workflow_type` und die Gruppenfelder.

### `ChildWorkflowScheduled` {#childworkflowscheduled}

Geschrieben von
[`start_child_workflow`](./workflow-task-commands.md#start_child_workflow).

Nutzlast: die gemeinsamen Kind-Member, `parent_close_policy`,
`cancellation_policy`, `retry_policy`, `timeout_policy` und, sofern gesetzt,
`cancellation_scope_id` und `requested_child_id`.

### `ChildRunStarted` {#childrunstarted}

Geschrieben, wenn ein Kindlauf startet: mit `ChildWorkflowScheduled`, wenn ein
fehlgeschlagenes Kind wiederholt wird, und wenn ein Kind als neuer Lauf
fortgesetzt wird. Ein mit `await: "started"` gestartetes Kind gibt dem
Elternlauf einen Workflow-Task.

Nutzlast: die gemeinsamen Kind-Member, `child_run_number`,
`parent_close_policy` und, sofern gesetzt, `timeout_policy`,
`execution_timeout_seconds`, `run_timeout_seconds`, `execution_deadline_at`,
`run_deadline_at`, `retry_backoff_seconds`, `retry_attempt` und
`retry_of_child_workflow_run_id`.

### `ChildWorkflowAwaited` {#childworkflowawaited}

Geschrieben, wenn ein Abschluss `selection_handle` für ein Kind-Auswahlmitglied
enthält.

Nutzlast: `selection_handle`.

### `ChildRunCompleted` {#childruncompleted}

Geschrieben im Elternlauf, wenn ein Kindlauf abgeschlossen wird. Gibt dem
Elternlauf einen Workflow-Task.

Nutzlast: die gemeinsamen Kind-Member, `child_run_number`, `child_status`,
`closed_reason`, `closed_at`, `output` und `result` (beide Envelopes) und
`payload_codec: "avro"`.

### `ChildRunFailed` {#childrunfailed}

Geschrieben im Elternlauf, wenn ein Kindlauf fehlschlägt oder abläuft und
seine Wiederholungsrichtlinie keine Wiederholung zulässt. Gibt dem Elternlauf
einen Workflow-Task.

Nutzlast: die gemeinsamen Kind-Member, `child_run_number`, `child_status`,
`closed_reason` (`timed_out` bei einem Timeout), `closed_at`, `failure_id`,
`failure_category`, `exception_class`, `message` und, sofern gesetzt,
`non_retryable`, `exception_type` und `exception`.

### `ChildRunCancelled` {#childruncancelled}

Geschrieben im Elternlauf, wenn ein Kindlauf abgebrochen wird. Gibt dem
Elternlauf einen Workflow-Task.

Nutzlast: wie bei `ChildRunFailed`.
`closed_reason` ist der Grund des Kindlaufs selbst, zum Beispiel `cleanup_failed`.

### `ChildRunTerminated` {#childrunterminated}

Geschrieben im Elternlauf, wenn ein Kindlauf terminiert wird. Gibt dem
Elternlauf einen Workflow-Task.

Nutzlast: wie bei `ChildRunFailed`.

### `ChildCancellationRequested` {#childcancellationrequested}

Geschrieben im Elternlauf, wenn ein Abbruch an ein Kind weitergegeben wird:
durch die Route `deliver-cancellation`, durch eine `cancel_remaining`-Gruppe
oder durch eine Zustellung eines Abbruchbereichs.

Nutzlast: `sequence`, `policy`, `parent_request_id`, `root_request_id`,
`cleanup_deadline_at`, `child_workflow_instance_id`,
`child_workflow_run_id`, `child_request_id`, `child_root_request_id`,
`child_cleanup_deadline_at`, `request_outcome` (`accepted`, `abandoned` oder
`already_terminal`), `rejection_reason` und, je nach Ursache,
`parallel_group_cancellation` oder `cancellation_scope`.

### `ChildCancellationResolved` {#childcancellationresolved}

Geschrieben anstelle von `ChildCancellationRequested`, wenn das Kind bereits
geschlossen war.

Nutzlast: die Anfrage-Member von `ChildCancellationRequested`,
`child_status` (`completed`, `failed`, `cancelled` oder `terminated`),
`child_terminal_history_event_id`, `child_terminal_event_type`, `reason`
und, bei einem Bereich, `cancellation_scope`.

## Service-Operationen {#service-operations}

Siehe [Service-Operationen](./service-operations.md). Nutzlasten von
Service-Aufrufen teilen `sequence`, `service_call_id`,
`workflow_instance_id`, `workflow_run_id`, `caller_workflow_instance_id`,
`caller_workflow_run_id`, `caller_sdk_language`, `endpoint_name`,
`service_name`, `operation_name`, `service_sdk_language`,
`request_payload`, `response_payload`, `payload_codec: "avro"`,
`operation_mode`, `wait_for`, `status`, `outcome`,
`resolved_binding_kind`, `resolved_target_reference`, die Member
`linked_workflow_*`, `service_call` und `response_or_failure_surface`. Ein
schließendes Ereignis trägt dieselbe `sequence` wie das `ServiceCallStarted`
des Aufrufs.

### `ServiceCallStarted` {#servicecallstarted}

Geschrieben von
[`start_service_operation`](./workflow-task-commands.md#start_service_operation),
wenn der Aufruf zugelassen wird.

### `ServiceCallCompleted` {#servicecallcompleted}

Geschrieben im aufrufenden Lauf, wenn der Aufruf abgeschlossen wird. Gibt dem
Aufrufer einen Workflow-Task.

### `ServiceCallFailed` {#servicecallfailed}

Geschrieben, wenn der Aufruf bei der Zulassung abgelehnt wird, oder im
aufrufenden Lauf, wenn er später fehlschlägt. Ein späterer Fehlschlag gibt dem
Aufrufer einen Workflow-Task. Ergänzt `exception_type`, `exception_class`,
`message`, `code` und `exception`.

### `ServiceCallCancelled` {#servicecallcancelled}

Geschrieben im aufrufenden Lauf, wenn der Aufruf abgebrochen wird. Gibt dem
Aufrufer einen Workflow-Task. Ergänzt dieselben Fehler-Member wie
`ServiceCallFailed`.

## Marker und Metadaten {#markers-and-metadata}

### `SideEffectRecorded` {#sideeffectrecorded}

Geschrieben von
[`record_side_effect`](./workflow-task-commands.md#record_side_effect).

Nutzlast: `sequence` und `result` (Envelope).

### `VersionMarkerRecorded` {#versionmarkerrecorded}

Geschrieben von
[`record_version_marker`](./workflow-task-commands.md#record_version_marker).

Nutzlast: `sequence`, `change_id`, `version`, `min_supported`,
`max_supported` und, bei einem gestuften Patch,
`staged_workflow_patch: true`.

### `SearchAttributesUpserted` {#searchattributesupserted}

Geschrieben von
[`upsert_search_attributes`](./workflow-task-commands.md#upsert_search_attributes).

Nutzlast: `sequence`, `attributes`, `attribute_types` und `merged`. Ein leeres
Objekt wird als `[]` geschrieben.

### `MemoUpserted` {#memoupserted}

Geschrieben von [`upsert_memo`](./workflow-task-commands.md#upsert_memo).

Nutzlast: `sequence`, `entries` und `merged`.

### `SdkBehaviorFlagsActivated` {#sdkbehaviorflagsactivated}

Geschrieben, wenn die `sdk_behavior_flags` eines Abschlusses Flags hinzufügen,
die der Lauf noch nicht hatte. Siehe
[SDK-Verhaltensflags](./server-api-reference.md#sdk-behavior-flags).

Nutzlast: `schema_version: 1`, `turn_sequence`,
`effective_history_sequence` und `added_sdk_behavior_flags`.

### `FailureHandled` {#failurehandled}

Native Server schreibt dieses Ereignis nie. Es erscheint nur in Historie, die
aus dem PHP-Paket importiert wurde, wo es einen Fehler markiert, den der
Workflow-Code abgefangen hat. Replayer sollten es akzeptieren und
überspringen.

## Zeitpläne {#schedules}

Diese Ereignisse stehen in der Zeitplan-Historie, nicht in der Laufhistorie,
außer `ScheduleTriggered`. Jede Nutzlast trägt außerdem `schedule`, einen
Snapshot mit `id`, `schedule_id`, `status`, `overlap_policy`, `fires_count`,
`skipped_trigger_count` und, sofern gesetzt, `namespace`, `next_fire_at`,
`last_fired_at`, `paused_at`, `deleted_at`, `last_skipped_at`,
`last_skip_reason`, `latest_workflow_instance_id` und `note`. Eine über die
API vorgenommene Änderung ergänzt `command_context`.

### `ScheduleCreated` {#schedulecreated}

Geschrieben, wenn ein Zeitplan erstellt wird. Nutzlast: `spec`, `action`,
`overlap_policy` und `next_fire_at`.

### `ScheduleUpdated` {#scheduleupdated}

Geschrieben, wenn sich ein Zeitplan ändert. Nutzlast: `changed_fields`,
`spec`, `action`, `overlap_policy` und `next_fire_at`.

### `SchedulePaused` {#schedulepaused}

Geschrieben, wenn ein Zeitplan pausiert wird. Nutzlast: `paused_at` und
optional `reason`.

### `ScheduleResumed` {#scheduleresumed}

Geschrieben, wenn ein Zeitplan fortgesetzt wird. Nutzlast: `next_fire_at`.

### `ScheduleDeleted` {#scheduledeleted}

Geschrieben, wenn ein Zeitplan gelöscht wird oder keine Läufe mehr übrig hat.
Nutzlast: `reason` (`deleted` oder `max_runs_exhausted`) und `deleted_at`.

### `ScheduleTriggered` {#scheduletriggered}

Geschrieben, wenn ein Zeitplan auslöst. In der Zeitplan-Historie hat die
Nutzlast `workflow_instance_id`, `workflow_run_id`, `outcome`,
`effective_overlap_policy`, `trigger_number` und optional
`occurrence_time`. Die Historie des gestarteten Laufs erhält ebenfalls eines,
mit `schedule_id`, `schedule_ulid`, `overlap_policy`, `trigger_number` und
optional `cron_expression`, `timezone` und `occurrence_time`, und behält es
über Continue-as-new hinweg.

### `ScheduleTriggerSkipped` {#scheduletriggerskipped}

Geschrieben, wenn die Überlappungsrichtlinie eine Auslösung überspringt.
Nutzlast: `reason`, `skipped_trigger_count` und `last_skipped_at`.

## Importierte Historie {#imported-history}

Aus dem PHP-Paket importierte Läufe können außerdem `ActivityOutcomeRejected`
und `ServiceOperationScheduled` enthalten. Native Server behält sie als
importiert bei und schreibt sie nie selbst.

## Verwandte Seiten {#related-pages}

- [Workflow-Task-Befehle](./workflow-task-commands.md): die Befehle, die diese
  Ereignisse aufzeichnen.
- [Worker-Protokoll](./worker-protocol.md): Polling, Historienseiten und der
  Fortsetzungskontext jedes Tasks.
- [OpenAPI des Worker-Protokolls](/platform-protocol-specs/worker-protocol-api.openapi.yaml)
  und [OpenAPI der Control Plane](/platform-protocol-specs/control-plane-api.openapi.yaml):
  die Schemas der Ereignis-Envelopes.
