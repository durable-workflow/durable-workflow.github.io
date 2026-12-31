---
sidebar_position: 6
title: Workflow-Task-Befehle
description: Jeder Befehl, den ein Worker beim Abschluss eines Workflow-Tasks an Native Server senden kann, mit jedem Feld, seinem Typ, den Ablehnungen und der Historie, die er aufzeichnet.
tags:
  - worker-protocol
  - external-workers
  - polyglot
keywords:
  - Workflow-Task-Befehle
  - Befehlsreferenz des Worker-Protokolls
  - Metadaten von Parallelgruppen
  - Felder von Auswahlmitgliedern
---

# Workflow-Task-Befehle {#workflow-task-commands}

Ein Worker schließt einen Workflow-Task mit
`POST /api/worker/workflow-tasks/{task_id}/complete` und einer Liste von
Befehlen ab. Diese Seite beschreibt jeden Befehl, den Native Server annimmt,
Feld für Feld: was er in der Historie aufzeichnet, was er erzeugt und wann er
abgelehnt wird. Die Seite [Worker-Protokoll](./worker-protocol.md) behandelt
Polling, Leases und die Abschlussquittung. Die
[Referenz der Historienereignisse](./history-events.md) beschreibt jedes
Ereignis, das diese Befehle aufzeichnen.

Der laufende Server listet die akzeptierten Befehle in
`server_capabilities.supported_workflow_task_commands` auf. Senden Sie nur
Befehle aus dieser Liste.

## Wie der Server einen Abschluss liest {#how-the-server-reads-a-completion}

Native Server prüft den gesamten Abschluss, bevor er etwas ändert. Ein
abgelehnter Abschluss zeichnet nichts auf, und der Task bleibt an den Worker
geleast, der den fehlgeschlagenen Task über die Route `fail` meldet.

Fertige lokale Aktivitäten bleiben erhalten, damit keine noch einmal läuft: Lehnt
ein `409` oder `422` einen Befehl ab, zeichnet der Server die Befehle bis zur
letzten fertigen lokalen Aktivität davor auf. Damit endet der Claim. Der Task wird
sofort wieder angeboten, und jede weitere Anfrage für den alten Claim bekommt ein
`409` und zeichnet nichts auf.

Nennt ein `422` nur Felder von `commands`, kann keine Wiederholung sie gültig
machen. Der Server [markiert den Lauf dann als blockiert](../monitoring.md#invalid-step), mit
dem Text der Ablehnung, und der nächste Versuch kommt nach einer wachsenden Pause.

1. **Feldregeln.** Der Server prüft die Felder der obersten Ebene sowie die
   Feldtypen und Grenzen jedes Befehls. Ein Fehler ist `422` mit
   `reason: "validation_failed"` und einem nach Feld geordneten
   `errors`-Objekt, zum Beispiel `commands.0.delay_seconds`. Ganzzahlfelder
   akzeptieren auch eine Zeichenfolge aus Ziffern wie `"7"`.
2. **Feldzugehörigkeit.** Ein Feld, das zu einem anderen Befehl gehört, wird
   mit `422` abgelehnt, zum Beispiel `timeout_seconds` an
   `schedule_activity` oder `retry_policy` an `start_timer`. Die Meldung nennt
   den Befehl, der das Feld annimmt.
3. **Nutzlasten.** Jedes Nutzlastfeld muss genau einen vollständigen Avro-Wert
   enthalten, als `{"codec": "avro", "blob": "<base64>"}`-Envelope ohne weitere
   Member oder, wo angegeben, als bloßen Base64-Blob. Ein anderer Codec als
   `avro` ist `422 unsupported_payload_codec`. Ein leerer oder zu großer Blob
   (über 2 MiB) ist `422 invalid_payload_envelope`. Eine verifizierte
   [externe Nutzlastreferenz](./server-api-reference.md#external-payload-reference-envelope)
   kann eine große Nutzlast ersetzen.
4. **Jeder Befehl.** Ein unbekannter `type` ist
   `422 unsupported_workflow_command`. Danach führt jeder Befehl seine eigenen
   Prüfungen aus, die unten beschrieben sind. Ein Member, das ein Befehl nicht
   annimmt, wird ignoriert, mit Ausnahme der Member, die der jeweilige
   Abschnitt als mit `422 unsupported_request_field` abgelehnt nennt.
5. **Der Stapel.** Höchstens ein terminaler Befehl (`complete_workflow`,
   `fail_workflow` oder `continue_as_new`) darf vorkommen, an beliebiger
   Stelle der Liste. Zwei sind `409 invalid_commands`. Der Server wendet die
   übrigen Befehle in Listenreihenfolge an und den terminalen Befehl zuletzt.

Das Aufräumen eines abgebrochenen Laufs darf jeden Befehl enthalten.
`continue_as_new` schließt den Lauf dort als `cancelled` und startet keinen
neuen Lauf.

Ein Abbruch kann auch angefordert werden, während ein Worker eine Aufgabe
bearbeitet und nichts davon weiß. Enthält der Abschluss dann einen Schritt, den
der Abbruch zuerst erreichen soll, etwa eine parallele Gruppe, einen
Kind-Workflow oder ein Warten, das offen bleibt, beendet der Server den Claim.
Die Antwort ist `409 task_not_leased` mit
`refused_reason: "cancellation_requested"`, und die Aufgabe wird sofort wieder
angeboten, nun mit dem Abbruch. Der Worker verwirft die Aufgabe und meldet dafür
keinen Fehler. Siehe [kooperativer
Abbruch](../features/cancel-and-terminate.md).

### Schrittsequenzen {#step-sequences}

Die meisten Befehle zeichnen einen Schritt auf, und jeder Schritt erhält in
Listenreihenfolge die nächste Schrittsequenz des Laufs: Aktivitäten, Timer,
Kinder, Warteoperationen, Seiteneffekte, Versionsmarker, Upserts von
Suchattributen und Memos, externe Signale, Abbruchanfragen für Bereiche und
Service-Aufrufe. Beim Replay wird jeder Schritt über
seine Sequenz der Historie zugeordnet, die als `sequence` im Ereignis des
Schritts aufgezeichnet ist. `resolve_condition_wait`,
`cancel_selection_operation`, `complete_update` und `fail_update` erhalten keine
Sequenz.

### Felder der obersten Ebene {#top-level-fields}

| Feld | Typ | Erforderlich | Bedeutung |
| --- | --- | --- | --- |
| `lease_owner` | Zeichenfolge | ja | Der Lease-Inhaber aus dem Poll oder Claim. |
| `workflow_task_attempt` | Ganzzahl ≥ 1 | ja | Der Versuch aus dem Poll oder Claim. |
| `registration_token` | Zeichenfolge | wenn die Registrierung eines zurückgegeben hat | Siehe [Lease-Registrierungstoken](./worker-protocol.md#lease-registration-token). |
| `commands` | Array | ja | Mindestens ein Befehl, außer wie unten beschrieben. |
| `sticky_cache` | Objekt | nein | `worker_id`, `workflow_id`, `run_id`, `build_id`, `ttl_seconds` (1 bis 3600) und optional `history_last_sequence` und `metrics` (`hit`, `miss`, `eviction`, `forced_cold_replay`). Erfordert die Fähigkeit `sticky_execution`. |
| `continuation_tail` | Objekt | nein | `{"version": 1}` fordert das Ende der Historie mit der Quittung an. Erfordert `sticky_cache.history_last_sequence`. |
| `selection_handle` | Objekt | nein | Der Wartezustand eines Kind- oder Kindgruppen-Auswahlmitglieds. Siehe [Auswahlen](#selections). |
| `activity_poll`, `workflow_poll` | Objekt | nein | Ein mit dem Abschluss übertragener Poll. Ihre Fähigkeiten sind `workflow_task_completion_activity_poll` und `workflow_task_completion_workflow_poll`. |
| `message_stream_cursors`, `message_stream_waits` | Array | nein | Cursor-Fortschritte und Warteoperationen für Nachrichtenstreams. |
| `sdk_behavior_flags` | Array von Zeichenfolgen | nein | Neue zu aktivierende [SDK-Verhaltensflags](./server-api-reference.md#sdk-behavior-flags). |

`commands` darf nur leer sein, wenn der Body `sdk_behavior_flags` enthält.
Andernfalls wird eine leere Liste mit `422` abgelehnt. Eine Runde ohne etwas
aufzuzeichnen endet stattdessen mit einem
[Fehlschlag wegen Warten auf Historie](./worker-protocol.md#completion-heartbeat-and-fail-requests).

Wird derselbe Body erneut gesendet, liefert der Server die erste Quittung mit
`recorded: false` und `reason: "already_completed"` zurück und zeichnet nichts
auf.

## Befehlsübersicht {#command-summary}

| Befehl | Terminal | Zeichnet auf |
| --- | --- | --- |
| [`schedule_activity`](#schedule_activity) | nein | `ActivityScheduled` und einen Aktivitäts-Task |
| [`start_timer`](#start_timer) | nein | `TimerScheduled` und einen Timer |
| [`start_child_workflow`](#start_child_workflow) | nein | `ChildWorkflowScheduled` und `ChildRunStarted` sowie den Kindlauf |
| [`open_signal_wait`](#open_signal_wait) | nein | `SignalWaitOpened` und seinen Timeout-Timer |
| [`open_condition_wait`](#open_condition_wait) | nein | `ConditionWaitOpened` und seinen Timeout-Timer |
| [`resolve_condition_wait`](#resolve_condition_wait) | nein | `ConditionWaitSatisfied`, und `SelectionResolved` bei einer Auswahl |
| [`cancel_selection_operation`](#cancel_selection_operation) | nein | `ActivityCancelled` oder `TimerCancelled`, dann `SelectionOperationCancelled` |
| [`complete_update`](#complete_update) | nein | `UpdateCompleted` mit dem Ergebnis |
| [`fail_update`](#fail_update) | nein | `UpdateCompleted` mit dem Fehler |
| [`record_side_effect`](#record_side_effect) | nein | `SideEffectRecorded` |
| [`record_version_marker`](#record_version_marker) | nein | `VersionMarkerRecorded` |
| [`record_local_activity`](#record_local_activity) | nein | Die `Activity*`-Ereignisse der lokalen Aktivität |
| [`upsert_search_attributes`](#upsert_search_attributes) | nein | `SearchAttributesUpserted` |
| [`upsert_memo`](#upsert_memo) | nein | `MemoUpserted` |
| [`signal_external_workflow`](#signal_external_workflow) | nein | `ExternalSignalRequested`, dann `ExternalSignalDelivered` oder `ExternalSignalFailed` |
| [`request_scope_cancellation`](#request_scope_cancellation) | nein | `ScopeCancellationRequested` und `CancellationScopeRequested` |
| [`start_service_operation`](#start_service_operation) | nein | `ServiceCallStarted` oder `ServiceCallFailed` |
| [`complete_workflow`](#complete_workflow) | ja | `WorkflowCompleted` |
| [`fail_workflow`](#fail_workflow) | ja | `WorkflowFailed` |
| [`continue_as_new`](#continue_as_new) | ja | `WorkflowContinuedAsNew` und den nächsten Lauf |

## Befehle {#commands}

### `schedule_activity` {#schedule_activity}

Plant eine Aktivität. Der Server zeichnet `ActivityScheduled` auf und erzeugt
den ersten Task der Aktivität in ihrer Warteschlange.

| Feld | Typ | Erforderlich | Bedeutung |
| --- | --- | --- | --- |
| `activity_type` | Zeichenfolge, bis zu 191 Zeichen | ja | Der Aktivitätstyp, den Worker anbieten. |
| `arguments` | Nutzlast-Envelope oder bloßer Blob | ja | Die Argumentliste der Aktivität. |
| `queue` | Zeichenfolge, bis zu 255 Zeichen | nein | Task-Warteschlange. Standard ist die Warteschlange der Worker-Sitzung, dann die des Laufs. |
| `connection` | Zeichenfolge, bis zu 255 Zeichen | nein | Verbindungsname. Standard ist der der Worker-Sitzung. |
| `retry_policy` | Objekt | nein | `max_attempts` (Ganzzahl ≥ 1, zählt den ersten Versuch mit, ohne Angabe oder mit `null` kein Limit), `backoff_seconds` (bis zu 1000 Ganzzahlen ≥ 0, Standard 1, 2, 4 und so weiter bis 100) und `non_retryable_error_types` (bis zu 1000 Zeichenfolgen mit 1 bis 255 Zeichen). Andere Member werden ignoriert. Eine fehlerhafte Richtlinie ist `422 invalid_activity_retry_policy`. |
| `start_to_close_timeout` | Ganzzahl in Sekunden ≥ 1 | nein | Grenze für einen Versuch. |
| `schedule_to_start_timeout` | Ganzzahl in Sekunden ≥ 1 | nein | Grenze für die Wartezeit in der Warteschlange, bevor ein Versuch beginnt. |
| `schedule_to_close_timeout` | Ganzzahl in Sekunden ≥ 1 | nein | Grenze für die gesamte Ausführung einschließlich Wiederholungen. |
| `heartbeat_timeout` | Ganzzahl in Sekunden ≥ 1 | nein | Längste Lücke zwischen Heartbeats. |
| `worker_session` | Objekt | nein | Bindet Versuche an eine Worker-Sitzung: `session_id`, `connection`, `queue`, `requirements`, `lease_seconds`, `ttl_seconds`, `max_concurrent_activities`, `create_if_missing`, `allow_reacquire_after_failure`. Siehe [Worker-Sitzungen](../features/worker-sessions.md). |
| `cancellation_policy` | `try_cancel`, `wait_cancellation_completed` oder `abandon` | nein | Wie ein wartender Workflow den Abbruch der Aktivität behandelt. Erfordert einen Claim von einem kooperativen Worker; andernfalls `409 activity_cancellation_policy_not_supported`. `abandon` erfordert zusätzlich `schedule_to_close_timeout`. |
| `cancellation_scope_id` | Zeichenfolge | nein | Siehe [Mitgliedschaft in Abbruchbereichen](#cancellation-scope-membership). |
| Gruppen- und Auswahlfelder | | nein | Siehe [Parallelgruppen](#parallel-groups) und [Auswahlen](#selections). |

Die Timeouts müssen ineinander passen: `heartbeat_timeout` ≤
`start_to_close_timeout` ≤ `schedule_to_close_timeout` und
`schedule_to_start_timeout` ≤ `schedule_to_close_timeout`. Ein Timeout, der
keine positive Ganzzahl ist, ist `422 invalid_activity_timeout`.
`payload_codec` wird mit `422 unsupported_request_field` abgelehnt und `input`
mit einem `422`, das `arguments` nennt. Zu viele ausstehende Aktivitäten im
Lauf sind `409 structural_limit_exceeded`.

### `start_timer` {#start_timer}

Startet einen dauerhaften Timer. Der Server zeichnet `TimerScheduled` mit der
`timer_id` und `fire_at` des Timers auf. Löst der Timer aus, zeichnet er
`TimerFired` auf und erzeugt einen Workflow-Task.

| Feld | Typ | Erforderlich | Bedeutung |
| --- | --- | --- | --- |
| `delay_seconds` | Ganzzahl ≥ 0 | ja | Verzögerung. Innerhalb einer Auswahl muss sie mindestens 1 sein. |
| `cancellation_scope_id` | Zeichenfolge | nein | Siehe [Mitgliedschaft in Abbruchbereichen](#cancellation-scope-membership). |
| `cancellation_cleanup` | Objekt | bei einem abgeschirmten Timer in einem Bereich | `scope_id`, `request_id` und `delivery_history_event_id`: die Bereichsanfrage und die Zustellung, zu denen der Bereinigungs-Timer gehört. Nur mit `cancellation_scope_id` erlaubt. Ein Timer, der nach der Bereinigungsfrist auslösen würde, wird abgelehnt. |
| Gruppen- und Auswahlfelder | | nein | Siehe [Parallelgruppen](#parallel-groups) und [Auswahlen](#selections). |

Eine negative Verzögerung oder eine, die zu groß ist, um daraus einen
Auslösezeitpunkt zu berechnen, ist `422 invalid_timer_delay`.
`cancellation_cleanup` ohne `cancellation_scope_id` ist
`422 unsupported_request_field`. Zu viele ausstehende Timer sind
`409 structural_limit_exceeded`.

### `start_child_workflow` {#start_child_workflow}

Startet einen Kind-Workflow-Lauf. Der Server zeichnet `ChildWorkflowScheduled`
und `ChildRunStarted` im Elternlauf sowie `WorkflowStarted` im Kind auf und
erzeugt den ersten Workflow-Task des Kindes.

| Feld | Typ | Erforderlich | Bedeutung |
| --- | --- | --- | --- |
| `workflow_type` | Zeichenfolge, bis zu 191 Zeichen | ja | Der Workflow-Typ des Kindes. |
| `arguments` | Nutzlast-Envelope oder bloßer Blob | ja | Die Argumentliste des Kindes. |
| `workflow_id` | URL-sichere Zeichenfolge, bis zu 128 Zeichen | nein | Die Workflow-ID des Kindes. Eine bereits verwendete ist `409 child_workflow_id_unavailable`. |
| `queue` | Zeichenfolge, bis zu 191 Zeichen | nein | Die Task-Warteschlange des Kindes. Standard ist die des Elternlaufs. |
| `payload_codec` | `avro` | nein | Jeder andere Wert ist `422 invalid_child_payload_codec`. |
| `parent_close_policy` | `abandon`, `request_cancellation` oder `terminate` | nein | Was mit dem Kind geschieht, wenn der Elternlauf schließt. Standard `abandon`. |
| `cancellation_policy` | `try_cancel`, `wait_cancellation_completed` oder `abandon` | nein | Wie der Abbruch des Elternlaufs das Kind erreicht. Standard `abandon`. Die SDKs senden `try_cancel`, wenn das Programm keine Richtlinie nennt. |
| `retry_policy` | Objekt | nein | Dieselbe Struktur wie bei `schedule_activity`. Wiederholungen folgen auf einen fehlgeschlagenen Kindlauf. |
| `execution_timeout_seconds` | Ganzzahl ≥ 1 | nein | Grenze für die gesamte Ausführung des Kindes. |
| `run_timeout_seconds` | Ganzzahl ≥ 1 | nein | Grenze für einen Kindlauf. Darf `execution_timeout_seconds` nicht überschreiten. |
| `timeout_cleanup_seconds` | Ganzzahl ≥ 1 | nein | Die eigene Zeitzugabe des Kindes für die [Timeout-Bereinigung](../features/cancel-and-terminate.md). |
| `await` | `result` oder `started` | nein | `result`, der Standard, gibt dem Elternlauf seine nächste Runde, wenn das Kind aufgelöst ist. `started` gibt ihm eine Runde, sobald der Start festgeschrieben ist. |
| `cancellation_scope_id` | Zeichenfolge | nein | Siehe [Mitgliedschaft in Abbruchbereichen](#cancellation-scope-membership). |
| Gruppen- und Auswahlfelder | | nein | Siehe [Parallelgruppen](#parallel-groups) und [Auswahlen](#selections). |

`parent_close_policy: "request_cancellation"` oder eine andere
`cancellation_policy` als `abandon` erfordert einen Claim
von einem kooperativen Worker; andernfalls
`409 child_cancellation_policy_not_supported`. Eine fehlerhafte `queue` oder
ein fehlerhafter `workflow_type` ist `422 unsupported_child_options`, ein
fehlerhafter Timeout `422 invalid_child_timeout` und `await: "started"`
innerhalb einer Parallelgruppe `422 development_parallel_group_unqualified`.
`connection` wird mit `422 unsupported_request_field` abgelehnt. Zu viele
ausstehende Kinder sind `409 structural_limit_exceeded`.

### `open_signal_wait` {#open_signal_wait}

Wartet auf ein benanntes Signal. Der Server zeichnet `SignalWaitOpened` mit
einer `signal_wait_id` auf. Mit Timeout zeichnet er außerdem `TimerScheduled`
mit `timer_kind: "signal_timeout"` auf. Ein Signal dieses Namens erzeugt dann
einen Workflow-Task; siehe
[Signale und Updates in einem Workflow-Task](./worker-protocol.md#signal-delivery-tasks).

| Feld | Typ | Erforderlich | Bedeutung |
| --- | --- | --- | --- |
| `signal_name` | Zeichenfolge, bis zu 191 Zeichen | ja | Das Signal, auf das gewartet wird. |
| `timeout_seconds` | Ganzzahl ≥ 0 | nein | Timeout. `0` löst sofort aus: `TimerFired` wird im selben Abschluss aufgezeichnet, und ein Workflow-Task folgt. Innerhalb einer Auswahl muss er mindestens 1 sein. |
| `cancellation_scope_id` | Zeichenfolge | nein | Siehe [Mitgliedschaft in Abbruchbereichen](#cancellation-scope-membership). |
| Auswahlfelder | | nein | Eine Signalwarteoperation kann Mitglied einer Auswahl sein, nicht einer Parallelgruppe. Siehe [Auswahlen](#selections). |

Hat der Lauf bereits ein empfangenes, nicht angewendetes Signal dieses Namens,
übernimmt die Warteoperation die Warteidentität dieses Signals, sodass sie mit
diesem Signal aufgelöst wird, und es wird kein Timeout-Timer geplant. Ein
fehlerhafter Timeout ist `422 invalid_signal_timeout`.

Ein bereits angewendetes Signal löst eine neue Warteoperation nicht auf. Bevor
ein Worker diesen Befehl sendet, muss er prüfen, ob der Workflow das Signal
schon hat; siehe
[Vor dem Öffnen einer Warteoperation nach einem Signal suchen](./worker-protocol.md#signal-before-wait).

### `open_condition_wait` {#open_condition_wait}

Wartet, bis der Workflow-Code seine Bedingung als wahr erkennt, optional mit
Zeitgrenze. Der Server zeichnet `ConditionWaitOpened` mit einer
`condition_wait_id` auf und, mit Zeitgrenze, `TimerScheduled` mit
`timer_kind: "condition_timeout"`.

| Feld | Typ | Erforderlich | Bedeutung |
| --- | --- | --- | --- |
| `condition_key` | Zeichenfolge, bis zu 191 Zeichen | nein | Eine stabile Bezeichnung für die Bedingung. |
| `condition_definition_fingerprint` | Zeichenfolge, bis zu 191 Zeichen | nein | Ein Fingerabdruck der Definition des Prädikats. |
| `timeout_seconds` | Ganzzahl ≥ 0 | nein | Zeitgrenze. Nichts startet sie neu. Innerhalb einer Auswahl muss sie mindestens 1 sein. |
| `cancellation_scope_id` | Zeichenfolge | nein | Siehe [Mitgliedschaft in Abbruchbereichen](#cancellation-scope-membership). |
| Gruppen- und Auswahlfelder | | nein | Siehe [Parallelgruppen](#parallel-groups) und [Auswahlen](#selections). |

Eine Warteoperation öffnet einmal und endet einmal. In jedem Workflow-Task führt
der Worker zuerst die Handler der Signale und Updates in der Historie aus und
wertet dann jede noch offene Bedingung aus:

- **Wahr:** Er sendet [`resolve_condition_wait`](#resolve_condition_wait).
- **Falsch:** Er sendet nichts. Die Warteoperation bleibt mit ihrer Zeitgrenze
  offen.

Ist die Bedingung schon wahr, wenn der Workflow zu ihr kommt, öffnet der Worker
die Warteoperation und löst sie im selben Abschluss auf.

Was zuerst aufgezeichnet wird, beendet die Warteoperation: ihre Bedingung
(`ConditionWaitSatisfied`), ihre Zeitgrenze (`TimerFired` mit
`timer_kind: "condition_timeout"`), ein anderes Mitglied ihrer Auswahl
(`SelectionResolved`) oder ein Abbruch. Ein Signal oder Update, das vor der
Zeitgrenze eintraf, wird zuerst ausgewertet. Eine fehlerhafte Zeitgrenze ist
`422 invalid_condition_timeout`.

### `resolve_condition_wait` {#resolve_condition_wait}

Beendet eine offene Bedingungswarteoperation, deren Bedingung wahr ist. Der
Befehl erhält keine eigene Schrittsequenz.

| Feld | Typ | Erforderlich | Bedeutung |
| --- | --- | --- | --- |
| `sequence` | Ganzzahl ≥ 1 | ja | Die `sequence` des `ConditionWaitOpened` der Warteoperation. Öffnet derselbe Abschluss die Warteoperation, ist es die Sequenz, die sie erhält. |

Der Server zeichnet `ConditionWaitSatisfied` auf, bricht die Zeitgrenze ab und
entscheidet die Auswahl der Warteoperation, falls sie zu einer gehört. Der
Workflow läuft im selben Task weiter, und seine nächsten Schritte folgen im
selben Abschluss. Für das Ende einer Bedingung erzeugt der Server keinen Task.

Sind mehrere Bedingungen einer Auswahl wahr, nennen Sie die erste in der
Reihenfolge der Mitglieder. Ist eine davon schon wahr, wenn die Auswahl beginnt,
öffnen und lösen Sie nur diese Bedingung auf, ohne die Auswahlfelder. Dann
startet kein anderes Mitglied.

| Ablehnung | Bedeutung |
| --- | --- |
| `409 condition_wait_ended` | Die Warteoperation endete, nachdem der Worker den Task übernommen hatte. Nichts wird aufgezeichnet, und der Task wird mit der neuen Historie erneut angeboten. |
| `409 condition_wait_not_open` | Die Warteoperation war in der Historie des Workers nicht offen, oder der Abschluss nennt sie zweimal. |
| `422 invalid_condition_wait_sequence` | Der Befehl nennt keine Sequenz. |

### `cancel_selection_operation` {#cancel_selection_operation}

Bricht die unterlegene Aktivität oder den unterlegenen Timer einer Auswahl mit
zwei Mitgliedern ab, nachdem das andere Mitglied gewonnen hat. Er erhält keine
Schrittsequenz. Jedes Feld außer `operation_identity` ist erforderlich.

| Feld | Typ | Bedeutung |
| --- | --- | --- |
| `selection_group_id` | `select-calls:<base>:<size>` | Die Auswahl. |
| `member_key` | nicht leere Zeichenfolge oder Ganzzahl ≥ 0 | Der Schlüssel des unterlegenen Mitglieds. |
| `member_index` | `0` oder `1` | Das unterlegene Mitglied. |
| `member_base_sequence` | Ganzzahl | Die erste Sequenz der Auswahl für Mitglied 0, ihre letzte für Mitglied 1. |
| `member_size` | `1` | |
| `operation_kind` | `activity` oder `timer` | Die Art des Unterlegenen. |
| `operation_identity` | Zeichenfolge | Die Aktivitätsausführungs-ID oder Timer-ID des Unterlegenen. Lassen Sie sie weg, wenn derselbe Abschluss den Unterlegenen startet. |

Der Server verlangt ein aufgezeichnetes `SelectionResolved`, dessen Gewinner
das andere Mitglied ist, und einen Unterlegenen, dessen Art der Gewinner
abbrechen kann: Ein Timer unterliegt einer Aktivität, einem Kind, einer Gruppe
von Kindern oder einer Bedingungswarteoperation, und eine Aktivität unterliegt
einem Timer. Andernfalls ist der Befehl
`409 selection_cancellation_member_mismatch`. Eine fehlerhafte Struktur ist
`422 invalid_selection_cancellation`. Ein noch offener Unterlegener wird mit
`ActivityCancelled` oder `TimerCancelled` abgebrochen, dann wird
`SelectionOperationCancelled` aufgezeichnet. Ein bereits geschlossener
Unterlegener behält sein Ergebnis, und nichts wird aufgezeichnet.

### `complete_update` {#complete_update}

Beantwortet ein Update, das angewendet und noch offen ist. Der Server zeichnet
`UpdateCompleted` mit dem Ergebnis auf. Ein Aufrufer, der mit
`wait_for: "completed"` wartet, erhält das Ergebnis.

| Feld | Typ | Erforderlich | Bedeutung |
| --- | --- | --- | --- |
| `update_id` | Zeichenfolge, bis zu 255 Zeichen | ja | Die `update_id` des Ereignisses `UpdateApplied`. |
| `result` | Nutzlast-Envelope oder bloßer Blob | ja | Das Ergebnis des Handlers. Ein geschütztes Update erfordert ein geschütztes Ergebnis (`422 protected_update_result_required`). |

Ein Abschluss beantwortet jedes offene Update, vor seinen anderen Befehlen und in
der Reihenfolge der Updates. Danach läuft der Workflow im selben Abschluss
weiter. Bricht ein Handler einen Bereich ab, steht `request_scope_cancellation`
direkt vor der Antwort dieses Updates und nennt es in `update_id`, und der Abschluss endet mit den Antworten.

| Ablehnung | Bedeutung |
| --- | --- |
| `409 update_not_answered` | Ein angewendetes Update hat keine Antwort. Nur ein Abschluss mit `fail_workflow` darf eines offen lassen. |
| `409 invalid_commands` | Das Update ist nicht angewendet und offen, oder der Abschluss beantwortet es zweimal. |

Beides zeichnet nichts auf, und der Worker behält seinen Task. `payload_codec`
wird mit `422 unsupported_request_field` abgelehnt.

### `fail_update` {#fail_update}

Lässt ein Update fehlschlagen, das angewendet und noch offen ist. Der
Server zeichnet `UpdateCompleted` mit den Fehlerfeldern auf; es gibt kein
eigenes Fehlerereignis.

| Feld | Typ | Erforderlich | Bedeutung |
| --- | --- | --- | --- |
| `update_id` | Zeichenfolge | ja | Die `update_id` des Ereignisses `UpdateApplied`. |
| `message` | Zeichenfolge | ja | Die Fehlermeldung. |
| `exception_class` | Zeichenfolge, bis zu 255 Zeichen | nein | Die Klasse, die Ihr Code geworfen hat. |
| `exception_type` | Zeichenfolge, bis zu 255 Zeichen | nein | Ein sprachneutraler Fehlertyp. |
| `non_retryable` | boolescher Wert | nein | |

Eine fehlerhafte Struktur ist `422 invalid_update_failure`. Die
`409`-Ablehnungen von `complete_update` gelten ebenfalls.

### `record_side_effect` {#record_side_effect}

Zeichnet einen Wert auf, den der Workflow-Code einmal berechnet hat, damit das
Replay ihn zurückgibt. Der Server zeichnet `SideEffectRecorded` mit `result`
auf.

| Feld | Typ | Erforderlich | Bedeutung |
| --- | --- | --- | --- |
| `result` | Nutzlast-Envelope oder bloßer Blob | ja | Der Wert. |
| `payload_codec` | `avro` | nein | |
| `workflow_stream` | Objekt | nein | Eine [Workflow-Stream](./workflow-streams.md)-Anweisung, die mit dem Seiteneffekt festgeschrieben wird. |

Eine `workflow_stream`-Anweisung hat `operation` (`append`, `close` oder
`error`), `stream_name`, `command_identity`, `command_ordinal` und je nach
Operation `items` (bis zu 100, jeweils mit `payload` oder
`payload_reference`, `payload_codec`, `idempotency_key`, `item_type` und
`content_type`), `max_pending_items` (1 bis 10.000), `error_reason` und
`retention_seconds` (1 bis 2.592.000). Ihre Ablehnungen sind
`422 invalid_workflow_stream_command`, `429 stream_full`,
`409 stream_closed`, `409 stream_errored` und `404 stream_not_found`.

### `record_version_marker` {#record_version_marker}

Zeichnet eine Versionierungsentscheidung für eine Änderung auf. Der Server
zeichnet `VersionMarkerRecorded` auf.

| Feld | Typ | Erforderlich | Bedeutung |
| --- | --- | --- | --- |
| `change_id` | nicht leere Zeichenfolge | ja | Die Änderung. |
| `version` | Ganzzahl | ja | Die gewählte Version. |
| `min_supported` | Ganzzahl | ja | Die älteste Version, die der Code unterstützt. |
| `max_supported` | Ganzzahl | ja | Die neueste Version, die der Code unterstützt. |

Eine Version außerhalb von `min_supported` bis `max_supported` oder ein
Minimum über dem Maximum ist `409 invalid_commands`. Ein Feld, das zu einem
anderen Befehl gehört, wird abgelehnt. Ein Marker für einen
[gestuften Patch](../features/versioning.md#staged-patches) kann außerdem mit
`409 staged_workflow_patch_already_recorded`,
`staged_workflow_patch_unready` oder `staged_workflow_patch_marker_mismatch`
abgelehnt werden.

### `record_local_activity` {#record_local_activity}

Meldet eine lokale Aktivität, die der Worker innerhalb dieses Workflow-Tasks
ausgeführt hat, mit jedem Versuch. Der Server zeichnet den gesamten
Lebenszyklus der Aktivität in einem Stapel auf: `ActivityScheduled`, dann für
jeden Versuch `ActivityStarted`, seine `ActivityHeartbeatRecorded`-Ereignisse
und zwischen den Versuchen `ActivityRetryScheduled`, dann
`ActivityCompleted`, `ActivityFailed`, `ActivityTimedOut` oder
`ActivityCancelled`. Jedes trägt `execution_mode: "local"`. Es wird kein
Aktivitäts-Task erzeugt.

Er erfordert eine Registrierung, deren
`capability_manifest` `local_activities` mit `supported: true` aufführt.
`server_capabilities.local_activities` des Servers beschreibt die akzeptierte
Struktur und ihre Grenzen.

| Feld | Typ | Erforderlich | Bedeutung |
| --- | --- | --- | --- |
| `activity_type` | Zeichenfolge | ja | Der Aktivitätstyp. |
| `outcome` | `completed`, `failed`, `timed_out` oder `cancelled` | ja | Das endgültige Ergebnis. |
| `attempts` | Array aus 1 bis 100 Versuchsberichten | ja | Lückenlose `attempt_number` ab 1. Das Ergebnis des letzten Versuchs entspricht `outcome`; frühere sind `failed` oder `timed_out`. |
| `arguments` | Nutzlast-Envelope oder bloßer Blob | nein | Die Argumentliste. |
| `result` | Nutzlast-Envelope oder bloßer Blob | bei `completed` | Das Ergebnis. |
| `message` | Zeichenfolge | außer bei `completed` | Die Fehlermeldung. |
| `exception_type` | Zeichenfolge, bis zu 255 Zeichen | nein | |
| `non_retryable` | boolescher Wert | nein, nicht mit `completed` | |
| `timeout_kind` | `start_to_close`, `schedule_to_close` oder `heartbeat` | bei `timed_out` | |
| `failure_details` | Avro-Envelope | nein, nur bei `failed` | Inline-Fehlerdetails, aufgezeichnet unter `exception.details`. |
| `retry_policy`, `start_to_close_timeout`, `schedule_to_close_timeout`, `heartbeat_timeout` | wie bei `schedule_activity` | nein | `max_attempts` begrenzt `attempts`; Standard ist 1. |
| `payload_codec` | `avro` | nein | |
| `execution_mode` | `local` | nein | |
| `cancellation_scope_id` | Zeichenfolge | nein | Siehe [Mitgliedschaft in Abbruchbereichen](#cancellation-scope-membership). |

Ein Versuchsbericht hat `attempt_number` und `outcome` sowie optional
`attempt_id`, `duration_ms`, `message`, `exception_type`, `non_retryable`,
`timeout_kind`, `retry_reason` (`failure`, `timeout` oder `cold_replay`),
`backoff_seconds` und `heartbeats` (jeweils mit `details` und `elapsed_ms`;
insgesamt höchstens 1000). Ein unbekanntes Member wird
innerhalb eines Versuchs, Heartbeats oder einer Wiederholungsrichtlinie
abgelehnt. Parallelgruppenfelder werden abgelehnt. Eine fehlende Fähigkeit ist
`409 worker_capability_not_supported`.

### `upsert_search_attributes` {#upsert_search_attributes}

Setzt oder entfernt indizierte Suchattribute am Lauf. Der Server zeichnet
`SearchAttributesUpserted` mit der Änderung und dem Ergebnis `merged` auf.

| Feld | Typ | Erforderlich | Bedeutung |
| --- | --- | --- | --- |
| `attributes` | Objekt | ja | Schlüssel zu Wert. Ein `null`-Wert entfernt den Schlüssel. Schlüssel beginnen mit einem Buchstaben und enthalten Buchstaben, Ziffern und `_`. |
| `attribute_types` | Objekt | nein | Schlüssel zu `string`, `keyword`, `keyword_list`, `int`, `float`, `bool` oder `datetime`. Jeder Schlüssel muss auch in `attributes` stehen. |

Ein Lauf enthält höchstens 100 Attribute mit insgesamt 65.536 Bytes. Die
Registrierung des Workers muss die Fähigkeit `typed_search_attributes`
aufführen; andernfalls `409 workflow_metadata_capability_not_advertised`. Ein
Wert, der nicht zu seinem Typ passt, ist `422 invalid_commands`.

### `upsert_memo` {#upsert_memo}

Setzt oder entfernt nicht indizierte Memo-Einträge. Der Server zeichnet
`MemoUpserted` mit der Änderung und dem `merged`-Memo auf. Native Server meldet
den Befehl und `server_capabilities.workflow_memo_updates` mit seinen Grenzen
nur dort, wo Memo-Updates verfügbar sind; andernfalls ist er `409
workflow_memo_updates_unavailable`.

| Feld | Typ | Erforderlich | Bedeutung |
| --- | --- | --- | --- |
| `entries` | Avro-Envelope | ja | Eine nicht leere Map von Schlüssel zu Wert. Ein `null`-Wert entfernt den Schlüssel. Schlüssel entsprechen `^(?!-?[0-9]+$)[A-Za-z0-9_.:-]{1,64}$`. Ein bloßer Blob wird abgelehnt. |

Er erfordert die Worker-Fähigkeit `memo_upserts`. Ein Memo
enthält höchstens 100 Schlüssel, 10.240 Bytes pro Wert und insgesamt 65.536
Bytes. Die Ablehnungen sind `422 workflow_memo_validation_failed` und
`422 structural_limit_exceeded` mit `limit_kind: "memo_size"`.

### `signal_external_workflow` {#signal_external_workflow}

Sendet einem anderen Workflow im selben Namespace ein Signal. Der Server lässt
das Signal in derselben Transaktion beim Ziel zu, zeichnet
`ExternalSignalRequested` und dann `ExternalSignalDelivered` oder
`ExternalSignalFailed` auf und gibt dem Absender eine Runde, um das Ergebnis
zu lesen. Siehe
[Einem anderen Workflow ein Signal senden](../features/signals.md#signal-another-workflow).

| Feld | Typ | Erforderlich | Bedeutung |
| --- | --- | --- | --- |
| `workflow_id` | Zeichenfolge, bis zu 191 Zeichen | ja | Der Ziel-Workflow. |
| `run_id` | Zeichenfolge, bis zu 191 Zeichen | nein | Ein bestimmter Ziellauf. |
| `signal_name` | Zeichenfolge, bis zu 191 Zeichen | ja | Das Signal. |
| `arguments` | Avro-Envelope | ja | Die Argumentliste des Signals. Ein bloßer Blob wird abgelehnt. |

Ein Problem mit dem Ziel ist ein Ergebnis, keine Ablehnung:
`ExternalSignalFailed` zeichnet `outcome` `rejected`, `target_not_found` oder
`target_closed` mit einem `reason` auf. Strukturablehnungen sind `422`:
`invalid_signal_external_target`, `invalid_signal_name`,
`invalid_signal_arguments` und, für jedes andere Member,
`unsupported_request_field`.

### `request_scope_cancellation` {#request_scope_cancellation}

Bricht einen zuvor im Lauf geöffneten Abbruchbereich ab. Der Server zeichnet
`ScopeCancellationRequested` als Schritt und `CancellationScopeRequested` für
den Bereich auf, oder `CancellationScopeRequestConflicted`. Ist die Anfrage neu
und hat der Lauf keinen offenen Workflow-Task, folgt ein Workflow-Task mit
`resume_source_kind: "cancellation_scope_request"`.

| Feld | Typ | Erforderlich | Bedeutung |
| --- | --- | --- | --- |
| `scope_id` | Zeichenfolge, bis zu 255 Zeichen | ja | Der Bereich, aus der Antwort der Route `open`. |
| `reason` | Zeichenfolge, bis zu 1000 Zeichen | nein | |
| `cleanup_timeout_seconds` | Ganzzahl, 1 bis 3600 | nein | Bereinigungsbudget. Standard 30. |
| `update_id` | Zeichenfolge | nein | Das Update, dessen Handler anfragt. Es muss angewendet und noch offen sein, sonst `409 scope_cancellation_update_not_open`. |

Er erfordert einen Claim von einem kooperativen Worker;
andernfalls `409 cancellation_scope_membership_unavailable`, wobei
`unavailable` nennt, was fehlt. `root` ist
`409 root_scope_requires_run_cancellation`; brechen Sie stattdessen den Lauf
ab. Ein Bereich, der nicht vor diesem Stapel geöffnet wurde, ist
`409 operation_scope_not_recorded`. Jedes andere Member ist
`422 invalid_scope_cancellation_request`.

### `start_service_operation` {#start_service_operation}

Ruft eine [Service-Operation](./service-operations.md) auf. Der Server lässt
den Aufruf im selben Abschluss zu und zeichnet `ServiceCallStarted` auf, oder
`ServiceCallFailed`, wenn die Grenze, das Ziel oder der Handler ihn ablehnt.
Wird der Aufruf geschlossen, zeichnet der aufrufende Lauf
`ServiceCallCompleted`, `ServiceCallFailed` oder `ServiceCallCancelled` unter
derselben Sequenz auf.

| Feld | Typ | Erforderlich | Bedeutung |
| --- | --- | --- | --- |
| `endpoint_name`, `service_name`, `operation_name` | Zeichenfolge, bis zu 191 Zeichen | ja | Die Operation. |
| `request_payload` | Nutzlast-Envelope oder bloßer Blob | ja | Die Anfrage. |
| `namespace` | Zeichenfolge | nein | Der Ziel-Namespace. |
| `caller_namespace` | Zeichenfolge | nein | Muss der Namespace des Laufs sein. |
| `service_call_id`, `idempotency_key`, `business_key`, `request_payload_reference` | Zeichenfolge, bis zu 191 Zeichen | nein | |
| `target_workflow_instance_id`, `target_workflow_run_id` | Zeichenfolge, bis zu 191 Zeichen | nein | Ein bestimmter Ziellauf. |
| `connection`, `queue` | Zeichenfolge | nein | |
| `duplicate_start_policy` | `reject_duplicate` oder `return_existing_active` | nein | |
| `mode_override` | `sync` oder `async` | nein | |
| `wait_for` | `accepted` oder `completed` | nein | |
| `wait_timeout_seconds` | Ganzzahl, 0 bis 60 | nein | |
| `labels`, `memo`, `search_attributes`, `metadata` | Objekt | nein | |

`principal_subject`, `principal_method`, `principal_roles`,
`principal_tenant` und `principal_claims` werden abgelehnt; der Server
zeichnet den authentifizierten Worker auf. Ein Aufruf ohne authentifizierten
Worker oder über Mandantengrenzen hinweg ist
`403 service_operation_forbidden`.

### `complete_workflow` {#complete_workflow}

Schließt den Lauf ab. Der Server zeichnet `WorkflowCompleted` mit dem Ergebnis
als `output` auf, bricht die offenen Aktivitäten und Timer des Laufs ab,
schließt ausstehende Updates und wendet die
[Parent-Close-Richtlinien](../features/cancel-and-terminate.md) auf seine Kinder an.

| Feld | Typ | Erforderlich | Bedeutung |
| --- | --- | --- | --- |
| `result` | Nutzlast-Envelope oder bloßer Blob | ja | Das Ergebnis des Workflows. |

`payload_codec` wird mit `422 unsupported_request_field` abgelehnt; der Codec
ist immer `avro`. Traf ein Signal, das der Lauf annimmt, erst nach der Ausgabe
des Tasks ein, verschiebt der Server das Schließen: Er zeichnet nichts
Terminales auf, hält den Lauf offen und erzeugt einen weiteren Task. Siehe
[Befehlstypen](./worker-protocol.md#command-types). Ein Lauf mit
Abbruchanfrage wird stattdessen als abgebrochen geschlossen.

### `fail_workflow` {#fail_workflow}

Lässt den Lauf fehlschlagen. Der Server zeichnet `WorkflowFailed` auf. Ein Lauf
mit Abbruchanfrage wird als abgebrochen geschlossen, und ein Lauf in der
[Timeout-Bereinigung](../features/cancel-and-terminate.md) wird als abgelaufen geschlossen. Ein
nicht zugestelltes Signal verschiebt dieses Schließen nicht.

| Feld | Typ | Erforderlich | Bedeutung |
| --- | --- | --- | --- |
| `message` | Zeichenfolge | ja, außer `exception.message` ist gesetzt | Die Fehlermeldung. |
| `exception_class` | Zeichenfolge, bis zu 255 Zeichen | nein | Die Klasse, die Ihr Code geworfen hat. |
| `exception_type` | Zeichenfolge | nein | Ein sprachneutraler Fehlertyp. |
| `non_retryable` | boolescher Wert | nein | |
| `exception` | Objekt | nein | Ein strukturierter Fehler: `class`, `type`, `message` und weitere Member. |
| `failed_step_sequence` | Ganzzahl ≥ 1 | mit `failed_activity_execution_id` | Der Aktivitätsschritt, dessen nicht abgefangener Fehler den Lauf fehlschlagen ließ. |
| `failed_activity_execution_id` | Zeichenfolge | mit `failed_step_sequence` | |
| `failure` | Objekt | nein | `{"interruption": "timeout_cleanup"}` beendet die Timeout-Bereinigung eines Laufs. `{"interruption": "cancellation"}` sagt, dass der zugestellte Abbruch selbst den Workflow beendet hat. Ohne diese Angabe schließt ein Lauf, der abgebrochen werden sollte, mit dem Grund `cleanup_failed`. Lassen Sie sie weg, wenn ein Schritt des Aufräumens fehlgeschlagen ist. |

Die Ablehnungen sind `422 invalid_workflow_failure`,
`422 invalid_activity_failure_identity`,
`422 invalid_workflow_failure_interruption`,
`409 cancellation_interruption_not_active`,
`409 timeout_cleanup_interruption_not_active` und
`409 timeout_cleanup_not_supported`.

### `continue_as_new` {#continue_as_new}

Schließt den Lauf und startet den nächsten Lauf derselben Workflow-ID. Der
Server zeichnet `WorkflowContinuedAsNew` im schließenden Lauf und
`WorkflowStarted` im nächsten auf und überträgt das Memo, die Suchattribute,
die Kindverknüpfungen und die an die Workflow-ID gesendeten, nicht
angewendeten Signale. Siehe [Als neuer Lauf fortsetzen](../features/continue-as-new.md).

| Feld | Typ | Erforderlich | Bedeutung |
| --- | --- | --- | --- |
| `arguments` | Nutzlast-Envelope oder bloßer Blob | nein | Die Argumente des nächsten Laufs. Fehlend oder `null` behält die des aktuellen Laufs bei. |
| `workflow_type` | Zeichenfolge, bis zu 255 Zeichen | nein | Standard: der Typ des Laufs. |
| `queue` | Zeichenfolge, bis zu 255 Zeichen | nein | Standard: die Warteschlange des Laufs. |
| `target_build` | `inherited` oder `promoted` | nein | Erfordert Protokoll 1.21 und eine Registrierung, die `continue_as_new_target_build` deklariert. |

Ein nicht zugestelltes Signal verschiebt dieses Schließen genauso wie bei
`complete_workflow`. Die Ablehnungen sind `422 invalid_target_build`,
`422 unsupported_target_build`, `409 promoted_build_unavailable`
(wiederholbar), `409 continue_as_new_run_not_current` und
`409 run_sequence_exhausted`. `payload_codec` wird mit
`422 unsupported_request_field` abgelehnt.

## Parallelgruppen {#parallel-groups}

Eine Parallelgruppe ist eine Menge von Blattbefehlen, auf die der Workflow-Code
gemeinsam wartet, etwa `all()` über Aktivitäten. `schedule_activity`,
`start_timer`, `start_child_workflow` und `open_condition_wait` können
Gruppenmitglieder sein. Diese Felder beschreiben die Mitgliedschaft. Jedes
steht flach am Befehl, und `parallel_group_path` wiederholt sie als Frames,
der äußerste zuerst:

| Feld | Typ | Bedeutung |
| --- | --- | --- |
| `parallel_group_id` | Zeichenfolge | `<prefix>:<base>:<size>`, unten beschrieben. |
| `parallel_group_kind` | `activity`, `timer`, `child`, `condition` oder `mixed` | Die Art der Mitglieder oder `mixed`. |
| `parallel_group_mode` | `all` oder `select` | Standard `all`. |
| `parallel_group_base_sequence` | Ganzzahl ≥ 1 | Die Schrittsequenz des ersten Gruppenmitglieds. |
| `parallel_group_size` | Ganzzahl, 1 bis 1000 | Die Anzahl der Mitglieder. |
| `parallel_group_index` | Ganzzahl, 0 bis Größe − 1 | Die Position dieses Mitglieds. |
| `parallel_group_policy` | `propagate`, `cancel_remaining` oder `settle` | Optionale Fehlerrichtlinie einer `all`-Gruppe. |
| `parallel_group_path` | Array von Frames | Jede umschließende Gruppe, die äußerste zuerst. Jeder Frame hat die obigen Felder. |

Das ID-Präfix ergibt sich aus Modus und Art: `select-calls` für eine Auswahl,
`parallel-activities` für Aktivitäten, `parallel-children` für Kinder,
`parallel-timers` für Timer und `parallel-calls` für `mixed` und
`condition`. Zum Beispiel sind drei Aktivitäten an den Sequenzen 4 bis 6
`parallel-activities:4:3` mit den Indizes 0 bis 2.

Der Server lehnt eine Gruppe mit `422 validation_failed` ab, außer:

- ein Befehl mit einem Gruppenfeld hat vollständige flache Felder und einen
  nicht leeren `parallel_group_path`;
- jeder Frame ist vollständig und gültig, und der innerste Frame entspricht
  den flachen Feldern, einschließlich der Richtlinie;
- `parallel_group_base_sequence + parallel_group_index` ist in jedem Frame die
  eigene Schrittsequenz des Mitglieds, und ein verschachtelter Frame liegt
  innerhalb seines Elternframes;
- jedes Mitglied einer neuen Gruppe steht im selben Abschluss. Eine erneut
  geöffnete Bedingungswarteoperation mit Vorkommens-ID ist die einzige
  Ausnahme.

Ein Mitglied an der falschen Sequenz ist `409 parallel_sequence_mismatch`.
Andere Strukturprobleme sind `422 development_parallel_group_unqualified`.
Gruppenfelder an jedem anderen Befehl werden abgelehnt.

Jedes Mitgliedsereignis zeichnet die flachen Felder und den Pfad auf. Eine
`all`-Gruppe gibt dem Lauf seinen nächsten Workflow-Task, sobald jedes
Mitglied geschlossen ist oder wenn ein Mitglied unter `propagate`
fehlschlägt. Mit `cancel_remaining` bricht der erste Fehler die offenen
Geschwister ab (`ActivityCancelled`, `TimerCancelled`,
`ConditionWaitCancelled`, `ChildCancellationRequested`). Mit `settle` wartet
die Gruppe auf jedes Mitglied, unabhängig von dessen Ergebnis. Die Kombination
von `cancel_remaining` mit `cancellation_policy: "wait_cancellation_completed"`
ist `422 parallel_group_wait_cancellation_unqualified`.

Eine Richtlinie erfordert die Server-Fähigkeit `parallel_group_policies`, die
die ausgeführten Richtlinien auflistet, und eine Worker-Registrierung mit der
flachen Fähigkeit `parallel_group_policies` und dem Manifesteintrag
`{"supported": true, "version": 1, "policies": [...]}`. Eine Richtlinie, die
eine der Seiten nicht unterstützt, ist `409 parallel_group_policy_not_supported`
mit `unsupported_by` auf `server` oder `worker`.

## Auswahlen {#selections}

Eine Auswahl ist eine Gruppe im Modus `select` mit genau zwei Mitgliedern: Der
Workflow-Code nimmt das, welches zuerst aufgelöst wird. Ihre ID ist
`select-calls:<base>:2`. Jedes Mitglied trägt außerdem:

| Feld | Typ | Bedeutung |
| --- | --- | --- |
| `selection_member_key` | nicht leere Zeichenfolge oder Ganzzahl ≥ 0 | Der Schlüssel des Mitglieds. Die beiden Schlüssel unterscheiden sich. |
| `selection_member_index` | `0` oder `1` | Die Position des Mitglieds. |
| `selection_member_base_sequence` | Ganzzahl | Die erste Schrittsequenz des Mitglieds innerhalb der Auswahl. |
| `selection_member_size` | Ganzzahl ≥ 1 | Die Schrittanzahl des Mitglieds: 1 oder die Größe einer Kindgruppe. |
| `selection_member_kind` | `activity`, `child`, `timer`, `signal`, `condition` oder `group` | Die Art des Mitglieds. |

Ein Mitglied, das aus einem Befehl besteht, hat `selection_member_size: 1`,
eine zum Befehl passende Art und einen Pfad mit einem Frame, der seinen flachen
Feldern entspricht. Ein `group`-Mitglied ist eine `all`-Gruppe von Kindern
innerhalb der Auswahl: Seine flachen Felder beschreiben die innere Kindgruppe,
ohne `selection_member_*`, und sein Pfad enthält den Auswahl-Frame und den
Kindgruppen-Frame. Der `parallel_group_kind` der Auswahl ist `mixed`, oder
`signal`, wenn beide Mitglieder Signalwarteoperationen sind. Eine Auswahl trägt
keine `parallel_group_policy`.

Der Server meldet die akzeptierten Mitgliedspaare in
`server_capabilities.selection_member_pairs`, einer Liste von Listen mit zwei
Elementen. Native Server akzeptiert Aktivität und Timer, Kind und Signal, Kind
und Bedingung, Gruppe und Signal, Gruppe und Bedingung, Signal und Signal, Kind
und Timer, Gruppe und Timer sowie Timer und Bedingung, in beliebiger
Reihenfolge. Beide Mitglieder kommen im selben Abschluss an, Mitglied 0
zuerst, und ein Abschluss enthält höchstens eine neue Auswahl. Timer und
Warteoperationen in einer Auswahl benötigen einen Timeout von mindestens 1
Sekunde. Andere Strukturen sind `422 development_selection_shape_unqualified`,
und ein Mitglied an der falschen Sequenz ist `409 selection_sequence_mismatch`.
Ein Lauf mit Abbruchanfrage lehnt neue Gruppen und Auswahlen ab.

Schließt ein Mitglied zuerst, zeichnet der Server `SelectionResolved` mit
`member_key`, `member_index`, `operation_kind`, `operation_identity` und
`outcome` des Gewinners sowie `resolution_event_id` und
`resolution_event_type` des entscheidenden Ereignisses auf und gibt dem Lauf
seinen nächsten Workflow-Task. Schließt ein Kind oder Timer, während ein nach
Empfang geordnetes Bedingungsmitglied noch offen ist, zeichnet er stattdessen
`SelectionCandidateReady` auf, und der Worker entscheidet mit
[`resolve_condition_wait`](#resolve_condition_wait). Brechen Sie den
Unterlegenen mit [`cancel_selection_operation`](#cancel_selection_operation)
ab.

`selection_handle` im Abschluss meldet den Wartezustand eines Kind- oder
Kindgruppenmitglieds. Er hat genau `selection_group_id`,
`operation_identity`, `member_base_sequence`, `member_size`,
`await_position` und `status` (`waiting` oder `resumed`), und der Server
zeichnet damit `ChildWorkflowAwaited` auf. Ein fehlerhafter Handle, ein
`waiting`-Handle mit terminalem Befehl oder ein `resumed`-Handle ohne seinen
`waiting`-Eintrag ist `422 invalid_child_selection_await`.

## Mitgliedschaft in Abbruchbereichen {#cancellation-scope-membership}

`cancellation_scope_id` legt ein `schedule_activity`, `start_timer`,
`start_child_workflow`, `open_signal_wait` oder `open_condition_wait` in einen
Abbruchbereich, den der Lauf zuvor geöffnet hat. Ohne das Feld gehört die
Operation zum Wurzelbereich des Laufs. Der Server meldet
`server_capabilities.cancellation_scopes`.

Die Ablehnungen sind `409` mit `recorded: false` und `reason`
`cancellation_scope_membership_unavailable` (wobei `unavailable` das fehlende
Protokoll oder die fehlende Fähigkeit nennt),
`invalid_cancellation_scope_command` (das Feld an einem anderen Befehl),
`operation_scope_not_recorded`, `operation_scope_cancellation_prepared` oder
`operation_cancellation_delivery_reserved`. Ein abgeschirmter
Bereinigungs-Timer, dessen `cancellation_cleanup` nicht zur aufgezeichneten
Anfrage und Zustellung passt, ist
`409 cancellation_scope_cleanup_authority_mismatch`.

Die Bereichs-ID wird an den Ereignissen des Mitglieds aufgezeichnet:
`ActivityScheduled`, `TimerScheduled`, `ChildWorkflowScheduled`,
`ChildRunStarted`, `SignalWaitOpened` und `ConditionWaitOpened`.

### Routen für Abbruchbereiche {#cancellation-scope-routes}

Bereiche werden über vier Routen unter
`POST /api/worker/workflow-tasks/{task_id}/cancellation-scopes/` geöffnet und
ihr Abbruch zugestellt, jeweils mit `lease_owner`, `workflow_task_attempt` und
`registration_token` des Tasks.

| Route | Body | Zeichnet auf |
| --- | --- | --- |
| `open` | `sequence` (die nächste Schrittsequenz), optional `parent_scope_id` (Standard `root`) und `shield_parent` (boolescher Wert) | `CancellationScopeOpened`. Die Antwort enthält die neue `scope_id`. Eine Wiederholung der Anfrage liefert den aufgezeichneten Bereich. |
| `prepare` | `scope_id`, `request_id`, `sequence`, `call_kind` (`activity`, `local_activity`, `timer`, `condition`, `signal`, `child`, `parallel` oder `selection_handle`), optional `sequence_span` (Standard 1), `operation_sequence` und `operation_sequence_span` | `CancellationScopeDeliveryPrepared` mit den Mitgliedern des Bereichs. |
| `deliver` | Dieselben Felder wie `prepare` | `CancellationScopeDelivered` und die Abbrüche der Mitglieder: `ActivityCancelled`, `TimerCancelled`, `SignalWaitCancelled`, `ConditionWaitCancelled`, `ChildCancellationRequested`. Ohne Vorbereitung wird die Route mit `cancellation_scope_delivery_not_prepared` abgelehnt. |
| `checkpoint` | Ein Abschluss-Body plus `checkpoint_id` (bis zu 255 Zeichen) und `start_sequence` | Wendet die Befehle unter demselben Claim an, ohne ihn zu beenden. Er nimmt `record_local_activity` an, und eine Warteoperation nur zusammen mit einem `resolve_condition_wait`. Terminale Befehle, `cancel_selection_operation`, `request_scope_cancellation`, `signal_external_workflow`, `start_service_operation` und `start_child_workflow` mit `await: "started"` werden abgelehnt. |

Eine Zustellung, die darauf wartet, dass eine Aktivität ihren Stopp bestätigt,
antwortet mit `cancellation_scope_activity_stop_not_acknowledged`, bis der
Aktivitäts-Worker `POST /api/worker/activity-tasks/{task_id}/acknowledge-cancellation`
aufruft oder sein Ergebnis meldet, oder bis die Aufräumzeit des Bereichs vorbei ist.

**Eine Zustellung kommt nie zu spät.** Die Aufräumzeit beginnt mit `prepare` und
dauert so lange wie `cleanup_timeout_seconds` in `CancellationScopeRequested`. Sie
begrenzt weder die Zustellung noch die Schritte des Aufräumens. Wollen Sie ihr Ende
wissen, senden Sie `accepts_cleanup_ends_at: true` mit `prepare` und `deliver`. Das Ende
steht dann als `cleanup_ends_at` in beiden Antworten und in `CancellationScopeDelivered`.
Lesen Sie es aus dem Ereignis, damit eine Wiedergabe dieselbe Zeit findet.
`authority_deadline_at` ist nicht das Ende: Es ist die eigene Frist des Laufs, oder ein
Jahr, wenn er keine hat. Ein Server, der so arbeitet, meldet
`cancellation_scopes.late_delivery`.

## Verwandte Seiten {#related-pages}

- [Worker-Protokoll](./worker-protocol.md): Polling, Leases, Abschluss und
  der Fortsetzungskontext jedes Tasks.
- [Referenz der Historienereignisse](./history-events.md): jeder Ereignistyp
  und seine Nutzlast.
- [OpenAPI des Worker-Protokolls](/platform-protocol-specs/worker-protocol-api.openapi.yaml):
  die maschinenlesbaren Anfrage- und Antwortschemas.
