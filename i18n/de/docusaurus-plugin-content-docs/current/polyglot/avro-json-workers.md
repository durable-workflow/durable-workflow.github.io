---
title: Avro-JSON- und strikte reine JSON-Worker
sidebar_label: Avro-JSON-Worker
description: Einen schlanken Worker betreiben, der Avro JSON statt binärem Avro liest und schreibt, und einen strikten Worker, dem nie binäres Avro gesendet wird.
tags:
  - worker-protocol
  - external-workers
  - polyglot
keywords:
  - Avro-JSON-Worker
  - reiner JSON-Worker
  - strikter Worker
  - Worker ohne Avro-Bibliothek
---

# Avro-JSON- und strikte reine JSON-Worker {#avro-json-and-strict-json-only-workers}

Jede Nutzlast in Durable Workflow ist ein Wert des festen
[Avro-Value-Schemas](/docs/polyglot/avro-value-protocol/). Die offiziellen SDKs
senden und empfangen ihn als binäres Avro, `{"codec":"avro","blob":"…"}`, sofern sie
nicht [per Opt-in Avro JSON verwenden](#first-party-sdks). Ein
schlanker Worker, etwa ein Skript in einer Sprache ohne Avro-Bibliothek, kann
stattdessen dieselben Werte in der Schreibweise Avro JSON verwenden:

```json
{"codec": "avro-json", "value": {"value": {"durable_workflow.protocol.StringValue": {"string": "Ada"}}}}
```

Native Server 3.55.0 und neuer bedienen zwei Arten solcher Worker:

- Ein **Opt-in-Worker** fordert Avro JSON an und schreibt Avro JSON. Der Server
  sendet binäre Daten, wann immer sich eine Antwort nicht umwandeln lässt. Dieser
  Worker muss daher weiterhin binäres Avro decodieren können.
- Einem **strikten Worker** wird nie binäres Avro gesendet. Der Server sendet
  ihm Avro JSON oder gar nichts und überlässt den Task einem Worker, der binäre
  Daten liest. Ein strikter Worker braucht überhaupt keine Avro-Bibliothek.

Speicherung, Historie, Exporte und Replay bleiben in beiden Fällen binär. Der
Server wandelt an der HTTP-Grenze um und speichert dieselben Bytes, die ein SDK
geschrieben hätte, wobei jede Map in der Reihenfolge steht, in der ihr Writer
sie gesendet hat. Siehe [Map-Reihenfolge](#map-order).

## Ein Skript mit `dw scaffold` erzeugen {#dw-scaffold}

Am schnellsten kommen Sie zu einem strikten Worker, wenn Sie ihn von `dw` 2.39.0
oder neuer schreiben lassen, in Bash oder in Python nur mit der
Standardbibliothek:

```bash
dw scaffold worker --lang=python --kind=activity --type=greet --queue=demo
dw scaffold worker --lang=bash --kind=workflow --type=greeting --queue=demo
dw scaffold client --lang=python --type=greeting --queue=demo
```

Sie bearbeiten eine einzige Funktion, `handle()`. Der Rest des Skripts folgt den
Regeln auf dieser Seite: Es registriert sich als strikter Worker, prüft die
Bestätigung bei jeder Registrierung, verlängert seine Lease, solange eine
Aktivität läuft, und wartet jedes Mal länger, wenn es sich erneut registrieren
muss. Die Skripte benötigen Native Server 3.74.0 oder neuer, auf dem die
Einstellungen unten eingeschaltet sind, wie es bei `dw server:start-dev` der Fall
ist. Ein Skript nennt jede Einstellung, die ausgeschaltet ist. Alle Optionen
finden Sie unter
[Worker und Clients ohne SDK](/docs/polyglot/cli-reference/#scaffold).

Lesen Sie weiter, wenn Sie einen Worker in einer anderen Sprache schreiben oder
wissen möchten, warum die Skripte so vorgehen.

## Schalter und Fähigkeiten {#switches-and-capabilities}

Jeder Schalter ist eine Starteinstellung von Native. Jeder ist standardmäßig aus
und akzeptiert `true`, `false`, `1` oder `0`. Jeder andere Wert verhindert den
Start, ebenso ein Schalter, der eingeschaltet ist, ohne dass die von ihm
benötigten Schalter eingeschaltet sind.

| Einstellung | Seit | Was sie einschaltet | Benötigt |
| --- | --- | --- | --- |
| `DW_AVRO_JSON_ACTIVITY_ARGUMENTS_ENABLED` | 3.43.0 | Aktivitäts-`task.arguments` als Avro JSON bei einer vorläufigen Aktivitätsabfrage. | — |
| `DW_AVRO_JSON_ACTIVITY_WORKER_INPUT_ENABLED` | 3.55.0 | Avro JSON in dem, was ein Aktivitäts-Worker schreibt: das `result` des Abschlusses, `failure.details` des Fehlers und Heartbeat-`details`. | — |
| `DW_AVRO_JSON_STRICT_ACTIVITY_WORKERS_ENABLED` | 3.55.0 | Strikte Aktivitäts-Worker. | Beide Aktivitätsschalter oben |
| `DW_AVRO_JSON_WORKFLOW_WORKER_INPUT_ENABLED` | 3.55.0 | Avro JSON in jeder Nutzlast, die ein Workflow-Worker schreibt: Abschluss- und Checkpoint-Befehle von Workflow-Tasks, Ergebnis und Befehle der Aktivitätsfortsetzung sowie das `result_envelope` einer Query. | — |
| `DW_AVRO_JSON_WORKFLOW_TASK_RESPONSES_ENABLED` | 3.55.0 | Jede Nutzlast einer Workflow-Task-Antwort als Avro JSON: Abfragen, Historienseiten, Query- und Update-Validierungs-Tasks, mitgeführte Abfragen und Fortsetzungshistorie. | `DW_AVRO_JSON_WORKFLOW_WORKER_INPUT_ENABLED` |
| `DW_AVRO_JSON_STRICT_WORKFLOW_WORKERS_ENABLED` | 3.55.0 | Strikte Workflow-Worker. | Beide Workflow-Schalter oben |

Ein Worker meldet sich mit flachen Flags im Array `capabilities` von
`POST /api/worker/register` an:

| Flag | Bedeutung |
| --- | --- |
| `avro_json_activity_arguments_v2` | Aktivitätsargumente als Avro JSON senden, mit jeder Map in der gespeicherten Reihenfolge. Wird zusammen mit `activity_delivery_release_v1` verwendet, dem Vertrag für vorläufige Zustellung. |
| `avro_json_workflow_task_responses_v2` | Workflow-Task-Antworten als Avro JSON senden, mit jeder Map in der gespeicherten Reihenfolge. |
| `avro_json_activity_arguments_v1`, `avro_json_workflow_task_responses_v1` | Dieselben Projektionen von Servern, die älter als Version 2 sind. |
| `avro_json_strict_v1` | Diesem Worker nie binäres Avro senden. |

Für das Schreiben ist kein Flag nötig: Ist ein Eingabeschalter eingeschaltet,
akzeptiert der Server in diesen Feldern eine `avro-json`-Envelope von jedem
authentifizierten Worker. Bei eingeschaltetem Schalter und erzwungener
Authentifizierung meldet die Cluster-Erkennung (`GET /api/cluster/info`)
`avro_json_activity_worker_input_v1` und `avro_json_workflow_worker_input_v1`
unter `capabilities` sowie die Deskriptoren `avro_json_activity_arguments` und
`avro_json_workflow_task_responses` unter `worker_protocol.server_capabilities`.
Ein Server, der Version 2 meldet, meldet auch Version 1, und ein Worker führt
ein Flag der Version 2 nur auf, wenn sein Deskriptor gemeldet wird. Der strikte
Modus hat kein Feld in der Erkennung. Seine Registrierungsantwort ist die
einzige Antwort, auf die sich ein Worker verlässt.

### Client-Eingaben {#client-input}

Weitere Schalter lassen Avro JSON von Clients zu, die Signale, Updates und
Stream-Nachrichten senden. Sie sind von den Worker-Schaltern und voneinander
unabhängig.

| Einstellung | Seit | Route und Member | Erkennungsmember |
| --- | --- | --- | --- |
| `DW_AVRO_JSON_SIGNAL_INPUT_ENABLED` | 3.53.0 | `input` auf `POST /api/workflows/{id}/signal/{name}` | `avro_json_signal_input_v1` |
| `DW_AVRO_JSON_SELECTED_RUN_SIGNAL_INPUT_ENABLED` | 3.54.0 | `input` auf `POST /api/workflows/{id}/runs/{runId}/signal/{name}` | `avro_json_selected_run_signal_input_v1` |
| `DW_AVRO_JSON_SIGNAL_WITH_START_INPUT_ENABLED` | 3.54.0 | `signal_input` auf `POST /api/workflows/{id}/signal-with-start/{name}`. Das Start-`input` bleibt binär. | `avro_json_signal_with_start_input_v1` |
| `DW_AVRO_JSON_UPDATE_INPUT_ENABLED` | 3.56.0 | `input` auf `POST /api/workflows/{id}/update/{name}` und `POST /api/workflows/{id}/runs/{runId}/update/{name}` | `avro_json_update_input_v1` |
| `DW_AVRO_JSON_MESSAGE_STREAM_INPUT_ENABLED` | 3.56.0 | `input` auf `POST /api/workflows/{id}/message-streams/{stream}/messages` | `avro_json_message_stream_input_v1` |

Jeder Erkennungsmember erscheint unter `capabilities` nur, solange sein Schalter
eingeschaltet und die Authentifizierung erzwungen ist. Ohne ihn senden Sie auf
dieser Route binäres Avro. Der Aufrufer muss sich als Operator oder Admin
authentifizieren. Der Auth-Treiber `none` erhält `403 avro_json_requires_identity`.

- **Schlüssel.** Signale und Updates benötigen eine `request_id`. Eine
  Stream-Nachricht wird über ihre `message_id` geschlüsselt.
- **Ablehnungen.** Fehlerhafte Eingaben, doppelte Namen und wiederholte Member
  werden mit `422` abgelehnt, bevor etwas geschrieben wird.
- **Wiederholungen.** Signale und Updates vergleichen typisierte Werte; eine
  Wiederholung in beiden Kodierungen und mit beliebiger Map-Reihenfolge liefert
  die ursprüngliche Quittung. Eine Stream-Nachricht vergleicht die gespeicherten
  Bytes: Avro JSON und Binärdaten mit derselben Map-Reihenfolge sind dieselbe
  Nachricht, aber dieselbe Map in anderer Reihenfolge unter derselben
  `message_id` ergibt in beiden Kodierungen `409 message_identity_conflict`.
- **Signal-with-Start.** Der Schlüssel umfasst den Signalnamen, die typisierten
  Signalargumente und den Workflow-Typ, nie die Start-Eingabe. Eine
  Wiederholung mit anderer Start-Eingabe liefert die ursprünglichen Quittungen,
  und der Lauf behält seine erste Eingabe. Verwenden Sie für einen anderen
  Start eine neue `request_id`.

## Map-Reihenfolge {#map-order}

Die gespeicherte Reihenfolge einer Map ist die Reihenfolge, in der ihr Writer
sie gesendet hat, in beiden Kodierungen. Ein binärer Blob wird so gespeichert,
wie er gesendet wurde. Avro JSON wird mit den Einträgen jeder Map in der
Reihenfolge der Member des JSON-Objekts gespeichert, in jeder Tiefe. Jede
Avro-JSON-Antwort schreibt die Member jeder Map in der Reihenfolge der Einträge
des gespeicherten Binärs.

Ein Workflow, der ein Side-Effect- oder Local-Activity-Ergebnis
`{"b": 1, "a": 2}` aufzeichnet, liest daher bei jedem Replay zuerst `b`, über
einen binären Worker wie über einen Avro-JSON-Worker. Ein Run kann zwischen
beiden wechseln, in einer gemischten Flotte oder nach einem Rollback, und seine
Maps behalten eine Reihenfolge.

- **Lesen.** Behalten Sie die Member in der empfangenen Reihenfolge. Das
  `json`-Modul von Python und `json_decode` von PHP tun das. Ein Worker, der
  Avro JSON zurück in Binärdaten umwandelt, schreibt die Member in dieser
  Reihenfolge und erhält die gespeicherten Bytes zurück.
- **Schreiben.** Senden Sie die Member in der Reihenfolge Ihrer Map. Sortieren
  Sie sie nicht.
- **Version 2.** Die Deskriptoren `avro_json_workflow_task_responses_v2` und
  `avro_json_activity_arguments_v2` sind die Zusage des Servers für diese
  Reihenfolge, in beide Richtungen. Registrieren Sie die Flags der Version 2,
  wenn sie gemeldet werden. Server bis Native 3.56.0 schrieben Avro-JSON-Eingaben
  in der UTF-8-Schlüsselreihenfolge. Auf diesen Servern sollte ein Worker, dessen
  Maps die Einfügereihenfolge behalten, die Werte, die er im Prozess zurückliest,
  etwa Side-Effect- und Local-Activity-Ergebnisse, als Binärdaten schreiben.
- **Einfaches JSON.** Die Reihenfolge gilt für Nutzlast-Envelopes. Das einfache
  JSON in `output` von `GET /api/workflows/{id}` zeigt die Schlüssel einer Map
  sortiert.
- **Wiederholungen.** Eine Wiederholung muss ihre Maps in der Reihenfolge der
  ersten Anfrage senden: Stream-Nachrichten und Abschlüsse von Workflow-Tasks
  vergleichen die gespeicherten Bytes.

## Drei Bedingungen {#three-gates}

Ein Worker erhält nur dann Avro JSON oder wird nur dann als strikt behandelt,
wenn alle drei Bedingungen erfüllt sind:

1. **Der Server-Schalter** für diese Oberfläche ist eingeschaltet.
2. **Der Worker authentifiziert sich** mit einer Worker-, Operator- oder
   Admin-Anmeldeinformation. Mit dem Auth-Treiber `none` wird nichts
   umgewandelt, und eine strikte Registrierung wird abgelehnt.
3. **Die Registrierungszeile speichert das Flag** für die aktuelle Inkarnation,
   und die Anfrage trägt das `registration_token` dieser Registrierung in ihrem
   JSON-Body. Eine Anfrage ohne das Token wird binär beantwortet, und die
   Abfrage eines strikten Workers ohne Token wird abgelehnt.

Nichts anderes begründet diese Berechtigung: kein Anfrage-Header, kein
Erkennungsergebnis, kein gespeicherter Abfragebeleg und kein
Capabilities-Digest.

## Einen strikten Worker registrieren {#registering-a-strict-worker}

Welche Flags eine strikte Registrierung braucht, hängt davon ab, was sie
ausführt:

| Registrierung nennt | Flags |
| --- | --- |
| Nur Aktivitätstypen | `avro_json_strict_v1`, `avro_json_activity_arguments_v2` (oder `_v1`), `activity_delivery_release_v1` |
| Nur Workflow-Typen | `avro_json_strict_v1`, `avro_json_workflow_task_responses_v2` (oder `_v1`) |
| Beide | Alle vier, und beide strikten Schalter eingeschaltet |

Ein Server, der älter als Version 2 ist, lehnt eine strikte Registrierung, die
nur die Flags der Version 2 aufführt, mit `missing_capability` ab, sodass der
Worker nie einen Server abfragt, der seine Maps möglicherweise sortiert.

Eine strikte Registrierung wird nur angenommen, wenn der Server seine Zusage für
jede Route halten kann, die diese Art von Worker verwendet. Andernfalls
antwortet der Server mit `409` und `reason: "avro_json_strict_unavailable"`,
schreibt keine Registrierung und nennt die Bedingung in `detail`:

| `detail` | Bedingung |
| --- | --- |
| `strict_switch_off` | Der strikte Schalter, den die Registrierung braucht, ist aus. |
| `identity_required` | Der Auth-Treiber `none` ist in Gebrauch. |
| `workflow_phase_reserved` | Die Registrierung nennt Workflow-Typen, und nur der strikte Aktivitätsschalter ist eingeschaltet. |
| `missing_capability` | Ein Flag aus der Tabelle oben fehlt. |
| `task_delivery_offers_unsupported` | Die Flags enthalten `task_delivery_offers`. Angebote werden binär zugestellt. |
| `worker_sessions_unsupported` | Das Fähigkeitsmanifest erklärt `worker_sessions` als unterstützt. Für die Zustellung über Sitzungen gibt es keine Avro-JSON-Form. |

Eine angenommene Registrierungsantwort enthält die strikte Bestätigung. Ist nur
der strikte Aktivitätsschalter eingeschaltet, lautet sie:

```json
{"avro_json_strict": {"capability": "avro_json_strict_v1", "version": 1, "phase": "activity"}}
```

Ist der strikte Workflow-Schalter eingeschaltet, ist es Version 2. `phase` ist
`workflow`, wenn die Registrierung Workflow-Typen nennt, sonst `activity`, und
`phases` listet jede Phase, die dieser Server bedient:

```json
{"avro_json_strict": {"capability": "avro_json_strict_v1", "version": 2, "phase": "workflow", "phases": ["activity", "workflow"]}}
```

**Fragen Sie nicht ab, solange die Antwort diese Bestätigung nicht enthält**,
mit `capability` gleich `avro_json_strict_v1`. Prüfen Sie sie bei jeder
Registrierung, auch bei einer erneuten Registrierung nach einem Server-Neustart
oder einem Rolling Deployment. Die Liste `capabilities` der Antwort ist keine
Bestätigung: Jeder Server gibt die gespeicherten Flags zurück, auch ein älterer
Server, der den strikten Modus nicht kennt und binäre Daten senden würde. Ein
älterer Server sendet kein Feld `avro_json_strict`. Ein Worker, der dieser Regel
folgt, hält daher an, bevor eine binäre Nutzlast ankommen kann.

## Was ein strikter Worker erwarten kann {#what-a-strict-worker-can-expect}

**Nie binär.** Jede Nutzlast in jeder Antwort ist
`{"codec":"avro-json","value":…}`. Ein Worker sollte trotzdem bei jeder Nutzlast
`codec` lesen. Ist doch einmal eine binär, etwa nach einem Downgrade, darf er
sie nicht decodieren. Prüfen Sie `codec` und nicht, ob ein Schlüssel `blob`
vorhanden ist, denn eine Map in Ihren eigenen Daten kann einen Schlüssel mit
diesem Namen haben. Der Worker gibt eine Aktivitätszustellung mit
`POST /api/worker/activity-tasks/{task_id}/release` frei, das keine Nutzlast
braucht, und stellt das Abfragen ein.

**Zurückweisungen, keine Fehlschläge.** Ein Task, den der strikte Worker nicht
lesen kann, wird ihm nicht zugestellt. Der Server gibt die Zustellung ohne
verbrauchten Versuch an die Warteschlange zurück, und der Task bleibt ausstehend
und bereit für jeden binärfähigen Worker auf derselben Warteschlange. Der
strikte Modus lässt Benutzerarbeit nie fehlschlagen, wiederholt sie nie, lässt
sie nie in ein Timeout laufen und verwirft sie nie. Die gewöhnlichen Fristen
eines Tasks gelten weiterhin, wie bei einem Task, den kein Worker abfragt.

- Eine **vorübergehende** Zurückweisung (Konkurrenz um den Codec, ein Lesen der
  Berechtigung mit Zeitüberschreitung, eine während der Codierung ersetzte
  Registrierung) lässt den Task unmarkiert. Eine spätere Abfrage kann ihn
  zustellen.
- Eine **deterministische** Zurückweisung markiert den Task mit einem Grund als
  strikt-ungeeignet. Spätere strikte Abfragen überspringen ihn vor dem
  Übernehmen, sodass er keinem strikten Worker erneut angeboten wird. Eine
  Budget-Markierung hält die Grenzen fest, an denen gemessen wurde. Nachdem ein
  Operator sie angehoben hat, wird der Task strikten Workern erneut angeboten
  und wieder markiert, wenn er immer noch nicht passt.

**Gehaltene Abfragen.** Eine Abfrage mit Zurückweisung antwortet nicht sofort.
Sie versucht erneut zu übernehmen und überspringt dabei markierte Tasks, bis sie
einen Task zustellt oder ihre eigene Wartezeit (`timeout_seconds` oder der
Server-Standard) endet. Nach einer vorübergehenden Zurückweisung wartet sie
kurz, bevor sie erneut zu übernehmen versucht. Eine leere Antwort ist eine
gewöhnliche leere Abfrage und nie ein Signal, sofort erneut abzufragen.

**Workflow-Tasks werden beim Übernehmen geprüft.** Bevor ein strikter
Workflow-Worker einen Workflow-Task least, liest der Server die gesamte Historie
des Laufs und prüft, dass sich jede Nutzlast innerhalb der Grenzen umwandeln
lässt. Ein strikter Worker hält daher nie eine Lease, deren spätere
Historienseite er nicht lesen kann. Query- und Update-Validierungs-Tasks werden
ebenso geprüft, mit ihren eigenen Argumenten. Ein solcher Task, den er nicht
lesen kann, wird ohne Markierung übersprungen und von einem binärfähigen Worker
beantwortet oder endet an seiner eigenen Frist.

**Sichtbare Markierungen.** Ein strikt-ungeeigneter Task ist an drei Stellen
sichtbar:

- **Beschreibung.** Der Eintrag einer Aktivität in
  `GET /api/workflows/{id}/runs/{runId}/activities` enthält
  `"avro_json_strict": {"eligible": false, "reason": "…"}`. Der bereite
  Workflow-Task eines Laufs erscheint in `GET /api/workflows/{id}/runs/{runId}`
  als
  `"avro_json_strict": {"workflow_task": {"eligible": false, "reason": "…", "task_id": "…"}}`.
- **Diagnose der Task-Warteschlange.** `GET /api/task-queues/{name}` enthält
  `avro_json_strict` mit `ineligible_ready_activity_tasks`,
  `ineligible_ready_workflow_tasks` und einer Anzahl pro Grund.
- **Metrik.** `GET /metrics` enthält
  `dw_avro_json_strict_declines_total{reason}`. Sie zählt jede Zurückweisung,
  ob vorübergehend (`reason="transient"`) oder deterministisch.

| `reason` | Ursache | Was die Grenze anhebt |
| --- | --- | --- |
| `arguments_not_inline` | Die Argumente des Tasks sind eine externe Nutzlastreferenz oder eine andere nicht inline gespeicherte Envelope. | — |
| `arguments_not_value` | Die Argumente sind kein einzelner vollständiger Inline-Value, zum Beispiel ein geschützter Rahmen. | — |
| `arguments_over_budget` | Die binäre oder Avro-JSON-Envelope der Argumente überschreitet die Inline-Grenze, oder die Antwort überschreitet `DW_MAX_PAYLOAD_BYTES`. | `DW_V2_LIMIT_PAYLOAD_SIZE_BYTES` oder `DW_MAX_PAYLOAD_BYTES` |
| `response_over_budget` | Die Antwort passt in `DW_MAX_PAYLOAD_BYTES`, aber nicht in den Platz, der nach den Capabilities-Digest-Headern des Workers bleibt. Bei einem Workflow-Task passt seine erste Seite auch auf ein Ereignis gekürzt nicht. | `DW_MAX_PAYLOAD_BYTES` oder kleinere Digest-Header |
| `history_not_inline` | Eine Nutzlast in der Historie des Laufs ist eine externe Referenz oder eine andere nicht inline gespeicherte Envelope. | — |
| `history_not_value` | Eine Historiennutzlast ist kein einzelner vollständiger Inline-Value, zum Beispiel ein geschützter Rahmen. | — |
| `history_over_budget` | Eine Historiennutzlast oder ein einzelnes Historienereignis überschreitet die Inline-Grenze oder das Budget für Historienseiten. | `DW_V2_LIMIT_PAYLOAD_SIZE_BYTES` oder `DW_MAX_PAYLOAD_BYTES` |
| `transient` | Nur in der Metrik: eine Zurückweisung, die eine spätere Abfrage nicht unbedingt wiederholt. | — |

Der Unterschied zwischen den beiden Budget-Gründen ist wichtig, wenn Sie Grenzen
bemessen. `arguments_over_budget` bedeutet, dass die Nutzlast selbst als
Avro JSON zu groß ist. `response_over_budget` bedeutet, dass die Nutzlast passt
und nur die gesamte Antwort mit den eigenen Digest-Headern des Workers nicht.

**Andere Routen.**

- Angebote und Worker-Sitzungen werden bei der Registrierung abgelehnt. Eine
  Übernahme für eine strikte Registrierung, die nicht aus deren eigener
  strikter Abfrage stammt, etwa eine mit einem Abschluss mitgeführte
  Aktivitätsabfrage, wird mit
  `409 avro_json_strict_route_unsupported` abgelehnt.
- Eine `…/history`-Seite eines strikten Workers, die sich nicht als Avro JSON
  senden lässt, wird mit `503 avro_json_strict_unavailable`
  (`detail: "projection_unavailable"`) abgelehnt. Fordern Sie die Seite erneut an.
- Ein Abschluss wird zuerst festgeschrieben. Lässt sich seine mitgeführte
  Workflow-Abfrage nicht umwandeln, geht der Task zurück an die Warteschlange,
  und die Antwort kommt ohne `workflow_poll`. Fragen Sie wie gewohnt ab.
- Eine Aktivitätsfortsetzung, deren fortgesetzten Workflow-Task der strikte
  Worker nicht lesen kann, wird mit `reason: "avro_json_projection"`
  zurückgewiesen, und das Aktivitätsergebnis wird wie gewohnt aufgezeichnet.
  Fortsetzungshistorie, die sich nicht umwandeln lässt, antwortet mit
  `eligible: false` und demselben Grund. Das Zulassen einer Aktivität zeichnet
  `ActivityStarted` auf. Vor einer Fortsetzung in Version 2 liest ein strikter
  Worker daher `history_through_sequence` und `history_last_event_id` aus der
  Fortsetzungshistorie.

Behalten Sie auf jeder Warteschlange, die strikte Worker bedienen, mindestens
einen binärfähigen Worker. Hat eine Warteschlange nur strikte Worker, wartet ein
markierter Task sichtbar, bis ein binärfähiger Worker abfragt oder ein Operator
die Grenzen anhebt.

## Einführung und Rollback {#rollout-and-rollback}

Führen Sie die Schalter in der Reihenfolge ihrer Abhängigkeiten ein:

1. Aktualisieren Sie jeden Server-Knoten auf Native 3.55.0 oder neuer, mit allen
   Schaltern aus.
2. Schalten Sie die Eingabeschalter ein, `DW_AVRO_JSON_ACTIVITY_WORKER_INPUT_ENABLED`
   und `DW_AVRO_JSON_WORKFLOW_WORKER_INPUT_ENABLED`. Ein Worker, der Avro JSON
   liest, muss es auch schreiben können.
3. Schalten Sie die Antwortschalter ein, `DW_AVRO_JSON_ACTIVITY_ARGUMENTS_ENABLED`
   und `DW_AVRO_JSON_WORKFLOW_TASK_RESPONSES_ENABLED`. Opt-in-Worker erhalten
   jetzt Avro JSON, mit binärem Fallback.
4. Schalten Sie die strikten Schalter ein, `DW_AVRO_JSON_STRICT_ACTIVITY_WORKERS_ENABLED`
   und `DW_AVRO_JSON_STRICT_WORKFLOW_WORKERS_ENABLED`.
5. Starten Sie die strikten Worker, mit weiterhin einem binärfähigen Worker auf
   jeder Warteschlange.

Jeder Schritt ist ein Neustart mit der neuen Umgebung. Der Start verweigert
einen Schalter, dessen Voraussetzungen aus sind, sodass auf einem einzelnen
Knoten kein Schritt außer der Reihe möglich ist. In einem Cluster schließen Sie
einen Schritt auf jedem Knoten ab, bevor Sie den nächsten beginnen: Eine
strikte Abfrage, die einen Knoten mit ausgeschaltetem Schalter erreicht, wird
mit `strict_switch_off` abgelehnt, und es wird nichts Binäres gesendet.

Das Rollback erfolgt in umgekehrter Reihenfolge, mit Neustarts auf derselben
Datenbank:

1. Schalten Sie die strikten Schalter aus. Die Abfragen einer gespeicherten
   strikten Registrierung werden vor jeder Übernahme mit
   `409 avro_json_strict_unavailable` (`strict_switch_off`) abgelehnt, und eine
   neue strikte Registrierung wird bei der Registrierung abgelehnt. Markierungen
   bleiben an ihren Tasks und werden ignoriert: Binäre Worker übernehmen jeden
   Task, ob markiert oder nicht.
2. Schalten Sie die Antwortschalter aus. Opt-in-Worker erhalten wieder binäre
   Daten.
3. Stoppen Sie die Worker, die Avro JSON schreiben, und schalten Sie dann die
   Eingabeschalter aus. Ist ein Eingabeschalter aus, wird eine
   `avro-json`-Envelope in seinen Feldern mit `422` abgelehnt, und es wird
   nichts geschrieben.

In keiner Richtung müssen Zeilen umgewandelt werden. Ein Server vor 3.55.0
sendet keine strikte Bestätigung, sodass ein strikter Worker, der sie prüft, ihn
nie abfragt.

## Offizielle SDKs {#first-party-sdks}

Die SDKs schreiben und lesen standardmäßig binäres Avro. Jedes kann per Opt-in
Avro JSON auf den Routen verwenden, die ein Server meldet. Verwenden Sie diese
Releases oder neuere:

| SDK | Release | Option |
| --- | --- | --- |
| Go | v1.4.0 | `client.Config{AvroJSON: true}` für einen Client und `worker.Config{AvroJSON: true}` für einen Worker |
| PHP | 3.57.0 | `new Client(..., avroJson: true)`. Ein `Worker` verwendet die Einstellung seines Clients. Die Laravel-Bridge liest `DURABLE_WORKFLOW_AVRO_JSON`, und das Symfony-Bundle liest `durable_workflow.avro_json`. |
| Python | 2.49.0 | `Client(..., avro_json=True)`. Ein `Worker` verwendet die Einstellung seines Clients. |
| Rust | 5.16.0 | `Client::builder(url).avro_json(true)`. Ein `Worker` verwendet die Einstellung seines Clients. |
| TypeScript | 0.1.1 | `avroJson: true` in den Optionen eines `Client` oder eines `Worker` |

Die Option kam erstmals mit Go v1.1.0, PHP 3.55.0, Python 2.47.0 und Rust
5.15.0. PHP 3.55.0 und Python 2.47.0 sortieren die Maps der
Workflow-Task-Antworten, die sie als Avro JSON lesen, und PHP 3.55.1 und Python
2.47.1 lesen diese Antworten binär. Aktualisieren Sie, bevor Sie
`DW_AVRO_JSON_WORKFLOW_TASK_RESPONSES_ENABLED` einschalten.

Ein SDK mit Opt-in tut vier Dinge:

- **Es liest die Erkennung.** Es sendet Avro JSON nur auf einer Route, deren
  Member gemeldet wird: Signale und Updates mit einer `request_id`, das
  `signal_input` von Signal-with-Start, das Anhängen von Stream-Nachrichten und
  die Schreibvorgänge eines Workers. Start-Eingaben und Query-Argumente haben
  keinen Schalter und bleiben daher binär. Geschützte Nutzlasten und externe
  Referenzen werden nie umgewandelt. Die SDKs für PHP und Python lassen
  außerdem Ergebnisse von Seiteneffekten und lokalen Aktivitäten binär, weil
  der Workflow-Code diese Werte bereits in ihrer eigenen Schlüsselreihenfolge
  gelesen hat.
- **Es fordert Avro-JSON-Antworten in gespeicherter Reihenfolge an.** Jedes SDK
  registriert `avro_json_workflow_task_responses_v2`, wenn der Server es
  meldet, was Native 3.57.0 und neuer tun
  ([Server #1794](https://github.com/durable-workflow/server/issues/1794)). Es
  wandelt jede empfangene Avro-JSON-Nutzlast in der Reihenfolge, in der die
  Member ankamen, zurück in binäre Daten. So hält es die gespeicherten Bytes,
  wie ein binärer Worker, bevor Workflow-Code, Replay oder Historienprüfungen
  sie sehen ([Map-Reihenfolge](#map-order)). Server bis Native 3.56.0 melden
  nur Version 1 und speicherten Avro-JSON-Eingaben in sortierter
  Schlüsselreihenfolge. Dort registrieren die SDKs für PHP und Python, deren
  Maps die Einfügereihenfolge behalten, nichts und lesen binäre Daten. Die SDKs
  für Go und Rust, deren Maps immer sortiert sind, registrieren stattdessen
  `avro_json_workflow_task_responses_v1`.
- **Es fordert Avro-JSON-Aktivitätsargumente an.** Aktivitätsargumente kommen
  nur bei einer vorläufigen Aktivitätsabfrage als Avro JSON an, daher braucht
  dies die vorläufige Aktivitätszustellung (`activity_delivery_release_v1`).
  Jeder SDK-Worker mit Aktivitäten handelt sie standardmäßig aus, unabhängig
  davon, ob die Option eingeschaltet ist: Go ab v1.4.0, PHP ab 3.57.0 und Python
  ab 2.49.0, wie es Rust bereits tat. Der Worker nimmt jede Zustellung an, bevor
  die Aktivität läuft. Ein Worker, der herunterfährt, gibt eine Zustellung frei,
  die er nicht gestartet hat, und eine unbeantwortete Reservierung läuft auf dem
  Server ab. In beiden Fällen führt der nächste Worker sie als Versuch 1 aus,
  ohne dass ein Fehler oder Wiederholungsversuch aufgezeichnet wird. Bei
  eingeschalteter Option registriert das SDK dann
  `avro_json_activity_arguments_v2`, wo der Server es meldet, was Native 3.57.0
  und neuer tun, wenn `DW_AVRO_JSON_ACTIVITY_ARGUMENTS_ENABLED` gesetzt ist. Es
  wandelt die Argumente in der Reihenfolge der Member zurück in binäre Daten,
  bevor die Aktivität sie liest. Auf Servern, die nur Version 1 melden,
  registrieren die SDKs für Go und Rust `avro_json_activity_arguments_v1`, und
  die SDKs für PHP und Python registrieren nichts. Eine Aktivität liest
  dieselben Werte wie bei einem binären Worker. In PHP und Python erreicht
  `{"b":1,"a":2}` die Aktivität als `b, a`. Maps in Go und Rust haben keine
  eigene Member-Reihenfolge.
- **Es fällt selbstständig auf binäre Daten zurück.** Lässt sich eine Nutzlast
  nicht lokal umwandeln, sendet das SDK binäre Daten. Antwortet ein Server mit
  `422` und `unsupported_payload_codec`, etwa ein Knoten, dessen Schalter
  während eines rollierenden Deployments noch aus ist, sendet das SDK dieselbe
  Anfrage einmal erneut als binäre Daten, unter demselben Schlüssel oder
  derselben Lease. Diese `422`-Antwort hat nichts geschrieben, also ist das
  erneute Senden der erste Schreibvorgang. Die Route bleibt danach binär, bis
  das SDK die Erkennung erneut liest.

SDK-Worker sind Opt-in-Worker, nie strikte Worker. Sie behalten ihren binären
Codec, sodass der binäre Fallback des Servers sie immer erreicht. Der strikte
Modus ist für Worker ohne Avro-Bibliothek gedacht, wie das Beispiel unten.

Ergebnisse, Historien und Exporte sind gleich, ob ein SDK Opt-in verwendet oder
nicht. Das Ein- oder Ausschalten der Option erfordert daher keine Migration und
wirkt sich nicht auf Replay aus.

## Beispiel: Python-Worker nur mit der Standardbibliothek {#example-standard-library-python-workers}

Diese kürzere Fassung dessen, was [`dw scaffold`](#dw-scaffold) schreibt, zeigt
die Anfragen eines strikten Workers. Sie lässt das Verlängern der Lease,
Wiederholungen nach einem Verbindungsabbruch und das saubere Herunterfahren weg.
Verwenden Sie daher für echte Arbeit die erzeugten Skripte.

Diese Worker verwenden nur die Python-Standardbibliothek, kein Modul `avro` oder
`fastavro`. Der Aktivitäts-Worker führt `greet` aus. Der Workflow-Worker führt
`greeting` aus: Dieser Workflow plant `greet` mit der Eingabe des Workflows und
schließt mit dem Ergebnis der Aktivität ab. Keiner der beiden erhält jemals
binäres Avro. Die Worker registrieren die Flags der Version 2 und benötigen
daher Native Server 3.57.0 oder neuer.

Starten Sie einen Server mit allen Schaltern eingeschaltet. Das veröffentlichte
Image speichert seine Daten in SQLite innerhalb des Containers:

```bash
docker run --rm -p 8080:8080 \
  -e DW_AUTH_TOKEN=dev-token \
  -e DW_AVRO_JSON_ACTIVITY_ARGUMENTS_ENABLED=true \
  -e DW_AVRO_JSON_ACTIVITY_WORKER_INPUT_ENABLED=true \
  -e DW_AVRO_JSON_STRICT_ACTIVITY_WORKERS_ENABLED=true \
  -e DW_AVRO_JSON_WORKFLOW_WORKER_INPUT_ENABLED=true \
  -e DW_AVRO_JSON_WORKFLOW_TASK_RESPONSES_ENABLED=true \
  -e DW_AVRO_JSON_STRICT_WORKFLOW_WORKERS_ENABLED=true \
  %%artifact.serverDockerHubImage%%
```

Speichern Sie die gemeinsamen Hilfsfunktionen als `strict_json.py`. Sie wandeln
zwischen Python-Werten und Avro JSON um und registrieren einen Worker nur dann,
wenn der Server den strikten Modus bestätigt:

```python
"""Avro JSON helpers and a strict worker's HTTP client, standard library only."""
import http.client
import json
import os
import time
import urllib.parse
import uuid

SERVER = urllib.parse.urlparse(os.environ.get("DW_SERVER_URL", "http://localhost:8080"))
TOKEN = os.environ["DW_AUTH_TOKEN"]
QUEUE = os.environ.get("DW_TASK_QUEUE", "json-only")
P = "durable_workflow.protocol."


def call(path, body):
    """POST a worker-protocol request and return (status, answer)."""
    connection = http.client.HTTPConnection(SERVER.hostname, SERVER.port or 80, timeout=60)
    connection.request("POST", path, body=json.dumps(body), headers={
        "authorization": "Bearer " + TOKEN, "content-type": "application/json",
        "accept": "application/json", "x-namespace": "default",
        "x-durable-workflow-protocol-version": "1.20"})
    response = connection.getresponse()
    raw = response.read().decode()
    return response.status, (json.loads(raw) if raw else None)


def register(body, phase):
    """Register, and refuse to poll without the strict confirmation."""
    # Strict workers declare no worker sessions: their delivery is binary.
    body["capability_manifest"] = {feature: {"supported": False, "minimum_protocol_version": "1.18"}
                                   for feature in ("local_activities", "worker_sessions", "sticky_execution")}
    status, answer = call("/api/worker/register", body)
    assert status == 201, (status, answer)
    confirmation = answer.get("avro_json_strict") or {}
    if confirmation.get("capability") != "avro_json_strict_v1" or confirmation.get("phase") != phase:
        raise SystemExit(f"no strict confirmation, so no poll: {answer}")
    return answer["registration_token"]


def poll(kind, registration, token):
    """Poll once and return (task, token). A stale registration registers again,
    which checks the strict confirmation again."""
    status, answer = call(f"/api/worker/{kind}-tasks/poll", {
        "worker_id": registration["worker_id"], "task_queue": QUEUE, "timeout_seconds": 30,
        "poll_request_id": str(uuid.uuid4()), "registration_token": token})
    assert status == 200, (status, answer)
    if answer.get("poll_status") == "stale_worker_registration":
        time.sleep(5)
        return None, register(registration, kind)
    return answer.get("task"), token


def binary_payloads(node):
    """Paths of binary Avro payloads in an answer. A strict worker gets none."""
    found = []
    if isinstance(node, dict):
        if node.get("codec") == "avro":
            return ["$"]
        for key, value in node.items():
            # The Server describes its features under this key, and some of the
            # descriptions name the codec "avro". They aren't payloads.
            if key != "server_capabilities":
                found += [f"{key}.{path}" for path in binary_payloads(value)]
    elif isinstance(node, list):
        for index, value in enumerate(node):
            found += [f"{index}.{path}" for path in binary_payloads(value)]
    return found


def decode(envelope):
    """An {"codec":"avro-json","value":...} envelope as a Python value."""
    assert envelope["codec"] == "avro-json", envelope
    return _from_datum(envelope["value"])


def _from_datum(datum):
    inner = datum["value"]
    if inner is None:
        return None
    (branch, record), = inner.items()
    kind = branch[len(P):]
    if kind == "BooleanValue":
        return record["boolean"]
    if kind == "LongValue":
        return int(record["long"])
    if kind == "DoubleValue":
        return float(record["double"])
    if kind == "StringValue":
        return record["string"]
    if kind == "BytesValue":
        return record["bytes"].encode("latin-1")
    if kind == "ArrayValue":
        return [_from_datum(item) for item in record["items"]]
    if kind == "MapValue":
        return {key: _from_datum(item) for key, item in record["entries"].items()}
    raise ValueError(f"unknown Value branch {branch}")


def encode(value):
    """A Python value as an {"codec":"avro-json","value":...} envelope."""
    return {"codec": "avro-json", "value": _to_datum(value)}


def _to_datum(value):
    if value is None:
        return {"value": None}
    if isinstance(value, bool):
        return {"value": {P + "BooleanValue": {"boolean": value}}}
    if isinstance(value, int):
        return {"value": {P + "LongValue": {"long": value}}}
    if isinstance(value, float):
        return {"value": {P + "DoubleValue": {"double": value}}}
    if isinstance(value, str):
        return {"value": {P + "StringValue": {"string": value}}}
    if isinstance(value, bytes):
        return {"value": {P + "BytesValue": {"bytes": value.decode("latin-1")}}}
    if isinstance(value, (list, tuple)):
        return {"value": {P + "ArrayValue": {"items": [_to_datum(item) for item in value]}}}
    if isinstance(value, dict):
        return {"value": {P + "MapValue": {"entries": {str(key): _to_datum(item) for key, item in value.items()}}}}
    raise TypeError(f"{type(value).__name__} has no Value branch")
```

Speichern Sie den Aktivitäts-Worker als `activity_worker.py`:

```python
"""A strict activity worker: it never receives binary Avro."""
import uuid

from strict_json import QUEUE, binary_payloads, call, decode, encode, poll, register

registration = {
    # One ID per process. Two processes that share one take each other's work.
    "worker_id": f"json-only-activities-{uuid.uuid4()}", "task_queue": QUEUE, "runtime": "python",
    "supported_workflow_types": [], "supported_activity_types": ["greet"],
    "capabilities": ["avro_json_strict_v1", "avro_json_activity_arguments_v2", "activity_delivery_release_v1"],
}
token = register(registration, phase="activity")
print("registered for greet", flush=True)

while True:
    task, token = poll("activity", registration, token)
    if not task:
        continue  # an empty answer is an ordinary empty poll
    path = f"/api/worker/activity-tasks/{task['task_id']}"
    fence = {"lease_owner": task["lease_owner"], "activity_attempt_id": task["activity_attempt_id"],
             "registration_token": token}
    if binary_payloads(task):
        # Never decode binary: release the delivery and stop polling.
        call(path + "/release", fence)
        raise SystemExit("binary payload: released and stopped")
    status, admitted = call(path + "/admit", fence)
    assert status == 200, (status, admitted)
    name, = decode(task["arguments"])
    status, done = call(path + "/complete", {**fence, "result": encode(f"Hello, {name}!")})
    assert status == 200 and done["recorded"], (status, done)
    print("completed", task["activity_type"], "for", name, flush=True)
```

Speichern Sie den Workflow-Worker als `workflow_worker.py`:

```python
"""A strict workflow worker: it reads and writes Avro JSON only."""
import uuid

from strict_json import QUEUE, binary_payloads, call, poll, register

registration = {
    "worker_id": f"json-only-workflows-{uuid.uuid4()}", "task_queue": QUEUE, "runtime": "python",
    "supported_workflow_types": ["greeting"], "supported_activity_types": [],
    "capabilities": ["avro_json_strict_v1", "avro_json_workflow_task_responses_v2"],
}
token = register(registration, phase="workflow")
print("registered for greeting", flush=True)


def history(task):
    """Every history event of the task, following the page token."""
    events, page_token = list(task.get("history_events", [])), task.get("next_history_page_token")
    while page_token:
        status, page = call(f"/api/worker/workflow-tasks/{task['task_id']}/history", {
            "lease_owner": task["lease_owner"], "workflow_task_attempt": task["workflow_task_attempt"],
            "next_history_page_token": page_token, "registration_token": token})
        assert status == 200 and not binary_payloads(page), (status, page)
        events += page["history_events"]
        page_token = page.get("next_history_page_token")
    return events


while True:
    task, token = poll("workflow", registration, token)
    if not task:
        continue
    assert not binary_payloads(task), "a strict worker is never sent binary"
    completed = [event for event in history(task) if event["event_type"] == "ActivityCompleted"]
    if completed:
        # The activity's result is already an Avro JSON envelope: return it.
        commands = [{"type": "complete_workflow", "result": completed[-1]["payload"]["result"]}]
    else:
        # The workflow's arguments are already Avro JSON: pass them on.
        commands = [{"type": "schedule_activity", "activity_type": "greet", "arguments": task["arguments"]}]
    status, done = call(f"/api/worker/workflow-tasks/{task['task_id']}/complete", {
        "lease_owner": task["lease_owner"], "workflow_task_attempt": task["workflow_task_attempt"],
        "commands": commands, "registration_token": token})
    assert status == 200 and done["recorded"], (status, done)
    print("completed", task["workflow_id"], "with", commands[0]["type"], flush=True)
```

Starten Sie jeden Worker in einem eigenen Terminal, in dem Verzeichnis mit den
drei Dateien:

```bash
export DW_AUTH_TOKEN=dev-token
python3 activity_worker.py
```

```bash
export DW_AUTH_TOKEN=dev-token
python3 workflow_worker.py
```

`DW_SERVER_URL` (Standard `http://localhost:8080`) und `DW_TASK_QUEUE`
(Standard `json-only`) wählen einen anderen Server oder eine andere
Warteschlange. Starten Sie einen Workflow und lesen Sie sein Ergebnis:

```bash
curl -sS -X POST http://localhost:8080/api/workflows \
  -H 'Authorization: Bearer dev-token' \
  -H 'X-Durable-Workflow-Control-Plane-Version: 2' \
  -H 'Content-Type: application/json' \
  -d '{"workflow_id":"hello-ada","workflow_type":"greeting","task_queue":"json-only","input":["Ada"]}'

curl -sS http://localhost:8080/api/workflows/hello-ada \
  -H 'Authorization: Bearer dev-token' \
  -H 'X-Durable-Workflow-Control-Plane-Version: 2'
```

Der `status` des Laufs ist `completed`, und sein `output` ist `Hello, Ada!`. Die
Worker geben Folgendes aus:

```text
registered for greet
completed greet for Ada
```

```text
registered for greeting
completed hello-ada with schedule_activity
completed hello-ada with complete_workflow
```

Ein echter Workflow-Worker spielt bei jedem Task die gesamte Historie erneut ab,
wie es ein SDK tut. Dieser sucht nur nach dem Ergebnis der Aktivität, was für
einen Workflow mit zwei Schritten genügt.

## Verträge {#contracts}

Das Server-Repository enthält die normativen Verträge:

- [Strikter Modus für Avro JSON](https://github.com/durable-workflow/server/blob/main/docs/contracts/avro-json-strict-mode.md)
- [Avro-JSON-Argumente bei vorläufigen Aktivitätsabfragen](https://github.com/durable-workflow/server/blob/main/docs/contracts/avro-json-activity-poll.md)
- [Avro-JSON-Antworten für Workflow-Tasks](https://github.com/durable-workflow/server/blob/main/docs/contracts/avro-json-workflow-task-responses.md)
- [Avro-JSON-Eingang](https://github.com/durable-workflow/server/blob/main/docs/contracts/avro-json-ingress.md), für Worker-, Signal-, Update- und Stream-Eingaben

## Verwandte Leitfäden {#related-guides}

- [Worker-Protokoll](/docs/polyglot/worker-protocol/) definiert die Abfragen,
  Leases und Abschlüsse, die diese Worker verwenden.
- [Avro-Value-Protokoll](/docs/polyglot/avro-value-protocol/) definiert das
  Value-Schema, das beide Codierungen tragen.
- [Konfigurationsreferenz für Server](/docs/polyglot/server-config-reference/#native-server-3x)
  nennt jede Native-Einstellung.
