---
title: Einen Worker ohne SDK schreiben
description: Lassen Sie dw einen kleinen Worker oder Client in Bash oder Python schreiben, ändern Sie eine Funktion, und betreiben Sie ihn dort, wo ein SDK nicht passt. Außerdem steht hier, was ein Worker in einer anderen Sprache tun muss.
tags:
  - workers
  - external-workers
  - polyglot
keywords:
  - Bash-Worker
  - Shell-Skript als Worker
  - Avro-JSON-Worker
  - Worker ohne SDK
---

# Einen Worker ohne SDK schreiben {#worker-without-sdk}

In einem Cronjob, einem CI-Schritt oder einem kleinen Container ist manchmal
kein Platz für ein [SDK](../capabilities.md). Für solche Fälle schreibt `dw` ein
Skript. Es spricht HTTP und JSON, und Sie ändern darin eine einzige Funktion.

Verwenden Sie für alles andere ein SDK. Ein Skript kann keine parallelen
Schritte, Kind-Workflows, Updates, Abfragen oder versionierten Änderungen, und
nach einem Abbruch kann es nicht aufräumen.

## Von dw schreiben lassen {#dw-scaffold}

So entstehen ein Worker für eine Aktivität, ein Worker für einen Workflow, der
sie aufruft, und ein Client:

```bash
dw scaffold worker --kind=activity --type=greet --queue=demo
dw scaffold worker --kind=workflow --type=greeting --queue=demo
dw scaffold client --type=greeting --queue=demo
```

Starten Sie den Server und die Worker, jeweils in einem eigenen Terminal:

```bash
dw server:start-dev
```

```bash
./greet-activity-worker.sh
```

```bash
./greeting-workflow-worker.sh
```

Führen Sie dann den Workflow aus:

```bash
./client.sh start hello-1 '["Ada"]'
./client.sh result hello-1     # "Hello, Ada!"
```

Bash-Skripte brauchen curl und jq ab Version 1.7. Mit `--lang=python` erhalten
Sie Python-Skripte, die Python ab Version 3.9 und sonst nichts brauchen. Die
Datei `avro_json.sh` oder `avro_json.py` daneben gehört dazu, kopieren Sie sie
also mit. `dw scaffold --help` listet die Optionen auf.

Die Skripte verbinden sich mit `dw server:start-dev`. Für einen anderen Server
setzen Sie `DURABLE_WORKFLOW_SERVER_URL`, `DURABLE_WORKFLOW_AUTH_TOKEN` und
`DURABLE_WORKFLOW_NAMESPACE`, und [schalten Sie seine JSON-Einstellungen
ein](#server-settings).

## Die Funktion ändern {#handle}

**Das `handle()` einer Aktivität** erhält die Argumente als JSON-Array in `$1`
und gibt das Ergebnis als JSON aus. Schlägt darin ein Befehl fehl, schlägt die
Aktivität fehl, und die Fehlerausgabe wird zur Fehlermeldung. In Python erhält
es Werte und gibt einen Wert zurück, und eine Exception lässt die Aktivität
fehlschlagen.

**Das `handle()` eines Workflows** erhält
`{"arguments": [...], "results": [...]}` in `$1`, mit einem Ergebnis für jeden
erledigten Schritt. Es antwortet mit dem nächsten Schritt:

| Schritt | Sein Ergebnis beim nächsten Aufruf |
| --- | --- |
| `{"activity": "charge", "arguments": [25]}` | Was die Aktivität zurückgegeben hat |
| `{"signal": "approval"}` | Die Argumente des Signals, zum Beispiel `[true]` |
| `{"signal": "approval", "timeout_seconds": 300}` | Dasselbe, oder `null`, wenn die Zeit abgelaufen ist |
| `{"sleep_seconds": 60}` | `null` |
| `{"complete": value}` oder `{"fail": "message"}` | Der Workflow endet |

Dieser Workflow rechnet eine Bestellung ab, sobald jemand sie freigibt. Lassen
Sie die Skripte dafür schreiben:

```bash
mkdir approval && cd approval
dw scaffold worker --kind=workflow --type=approval --queue=approvals
dw scaffold worker --kind=activity --type=charge --queue=approvals
dw scaffold client --type=approval --queue=approvals
```

Setzen Sie diese Funktion in `approval-workflow-worker.sh` ein:

```bash
handle() {
  jq -c '.arguments[0] as $order | .results as $results
    | if ($results | length) == 0 then {signal: "approval", timeout_seconds: 300}
      elif $results[0] != [true] then {complete: "not approved"}
      elif ($results | length) == 1 then {activity: "charge", arguments: [$order]}
      else {complete: $results[1]} end' <<<"$1"
}
```

Starten Sie beide Worker. Starten Sie dann eine Bestellung, und geben Sie sie
frei:

```bash
./client.sh start order-1 '[25]'
./client.sh signal order-1 approval '[true]'
./client.sh result order-1     # "Hello, 25!", from the example activity
```

Der Worker ruft `handle()` für erledigte Schritte erneut auf und prüft so, ob
sie gleich geblieben sind. Entscheiden Sie deshalb nur anhand von `$1`, und
überlassen Sie langsame Arbeit wie HTTP-Anfragen den Aktivitäten. Ein Signal,
das vor seinem Schritt eintrifft, geht nicht verloren. Eine Wartezeit läuft
weiter, wenn der Worker neu startet.

## Gut zu wissen {#good-to-know}

- **Wiederholungen.** Eine Aktivität wird versucht, bis sie gelingt oder mit
  `give_up` (Python: `GiveUp`) aufgibt. Ergänzen Sie bei Arbeit, die nicht
  zweimal geschehen darf, etwa bei einer Zahlung, ihren Schritt um
  `"retry_policy": {"max_attempts": 1}`.
- **Geänderte Schritte.** Ein offener Lauf behält die Schritte, mit denen er
  begonnen hat. Liefert `handle()` jetzt einen anderen, nennt der Worker den
  Schritt und arbeitet an diesem Lauf nicht weiter. Stellen Sie den alten
  Schritt wieder her, oder verwenden Sie einen neuen Workflow-Typ.
- **Abbruch.** Der Worker beendet den Lauf sofort. Eine Aktivität, die gerade
  läuft, wird noch fertig, aber ihr Ergebnis wird verworfen.
- **Zahlen.** `7` ist eine ganze Zahl und `7.0` eine Dezimalzahl. Beim Rechnen
  lässt jq das `.0` weg. Mit `jq "$AVRO_JSON .[0] / 2 | double"` bleibt es
  erhalten. Die Funktion `double` steht in `avro_json.sh`.
- **Bytes** schreiben Sie als `{"$type": "bytes", "base64": "AP8="}`.
- **Große Werte** im [externen
  Speicher](../features/external-payload-storage.md) können diese Skripte nicht
  lesen. Sie halten an und melden das. Betreiben Sie an derselben Queue auch
  einen Worker mit SDK, dann übernimmt er solche Tasks.

## Einstellungen des Servers {#server-settings}

Bei `dw server:start-dev` sind diese Einstellungen eingeschaltet. Auf jedem
anderen Server sind sie aus, und ein Skript nennt die Einstellung, die ihm
fehlt. Setzen Sie die Einstellungen für das, was Sie verwenden, auf `true`:

| Sie betreiben | Einstellungen |
| --- | --- |
| Aktivitäts-Worker | `DW_AVRO_JSON_ACTIVITY_ARGUMENTS_ENABLED`, `DW_AVRO_JSON_ACTIVITY_WORKER_INPUT_ENABLED`, `DW_AVRO_JSON_STRICT_ACTIVITY_WORKERS_ENABLED` |
| Workflow-Worker | `DW_AVRO_JSON_WORKFLOW_WORKER_INPUT_ENABLED`, `DW_AVRO_JSON_WORKFLOW_TASK_RESPONSES_ENABLED`, `DW_AVRO_JSON_STRICT_WORKFLOW_WORKERS_ENABLED` |
| `client.sh signal` | `DW_AVRO_JSON_SIGNAL_INPUT_ENABLED` |
| `client.sh update` | `DW_AVRO_JSON_UPDATE_INPUT_ENABLED` |
| `client.sh message` | `DW_AVRO_JSON_MESSAGE_STREAM_INPUT_ENABLED` |

Bei mehreren Servern setzen Sie sie auf allen, bevor Sie das erste Skript
starten. Der Server braucht ein [Token](./server.md#authentication). Läuft er
ohne, weist er diese Skripte ab.

## Ein Worker in einer anderen Sprache {#another-language}

Der erzeugte Python-Worker ist ein vollständiges Beispiel aus zwei Dateien mit
zusammen rund 400 Zeilen. Nehmen Sie ihn als Vorlage. Das
[Worker-Protokoll](./worker-protocol.md) beschreibt jede Anfrage. Darauf kommt
es bei einem Worker an, der nur JSON liest:

1. **Registrieren Sie ihn als strikt,** mit `avro_json_strict_v1` in
   `capabilities`. Aktivitäts-Worker ergänzen `avro_json_activity_arguments_v2`
   und `activity_delivery_release_v1`, Workflow-Worker
   `avro_json_workflow_task_responses_v2`.
2. **Prüfen Sie die Antwort** bei jeder Registrierung. Fordern Sie nur dann
   Tasks an, wenn sie `avro_json_strict` mit derselben Fähigkeit enthält.
3. **Senden Sie das `registration_token`** aus dieser Antwort bei jeder Anfrage
   mit.
4. **Melden Sie eine Aktivität** mit `/admit` an, bevor Sie sie ausführen.
5. **Verlängern Sie ihre Lease** alle fünf Sekunden mit `/renew-lease`, solange
   sie läuft, neben Ihrem Code. Beim Aufräumen eines abgebrochenen
   Laufs dauert eine Lease höchstens 60 Sekunden, und weniger, wenn das Aufräumen früher endet. Ohne die Verlängerung startet der
   Server die Aktivität noch einmal, während sie noch läuft. Senden Sie auch
   `/heartbeat`, wenn der Workflow ein Heartbeat-Timeout gesetzt hat.
6. **Lesen Sie jede Seite der Historie,** bis `next_history_page_token` `null` ist.
7. **Behalten Sie die Reihenfolge der Einträge einer Map bei,** beim Lesen und
   beim Schreiben. Sortieren Sie sie nicht.

So sieht ein Wert aus, mit einem Namen für jeden Typ:

```json
{"codec": "avro-json", "value": {"value": {"durable_workflow.protocol.StringValue": {"string": "Ada"}}}}
```

Das [Werteformat](./avro-value-protocol.md) listet die Typen auf. Der Server
sendet einem solchen Worker nie einen Wert, den er nicht lesen kann. Der Task
wartet dann auf einen Worker mit SDK. Alle Gründe dafür nennt der
[Vertrag](https://github.com/durable-workflow/server/blob/main/docs/contracts/avro-json-strict-mode.md).

## JSON in den SDKs {#first-party-sdks}

SDKs senden binäre Werte. Wenn Sie in einem Proxy oder einem Protokoll lesbare
Werte sehen möchten, schalten Sie JSON im SDK ein und auf dem Server die
Einstellungen von oben. An gespeicherten Daten ändert sich nichts, Sie können es
also jederzeit wieder ausschalten.

| SDK | Option |
| --- | --- |
| Go | `AvroJSON: true` in `client.Config` und `worker.Config` |
| PHP | `avroJson: true` am `Client` |
| Python | `avro_json=True` am `Client` |
| Rust | `.avro_json(true)` an `Client::builder` |
| TypeScript | `avroJson: true` am `Client` und am `Worker` |
