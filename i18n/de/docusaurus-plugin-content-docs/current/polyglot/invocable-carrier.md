---
sidebar_position: 4
title: Aufrufbarer HTTP-Transportadapter
description: Der auf Aktivitäten begrenzte invocable_http-Transportadapter war eine Handler-Zuordnung von PHP Server 2.x, die der native Server ablehnt. Verwenden Sie stattdessen aufrufbare Transportadapter für Service-Aufrufe oder einen gewöhnlichen Aktivitäts-Worker.
tags:
  - external-execution
  - invocable-carrier
  - worker-protocol
keywords:
  - aufrufbarer Transportadapter
  - invocable_http
  - externe Executor-Konfiguration
  - DW_INVOCABLE_CARRIERS_PATH
  - HTTP-Aktivitäts-Handler
  - externe Task-Eingabe-Envelope
  - externe Task-Ergebnis-Envelope
---

# Aufrufbarer HTTP-Transportadapter {#invocable-http-carrier}

:::caution Auf dem nativen Server nicht unterstützt

Der auf dieser Seite beschriebene, auf Aktivitäten begrenzte
`invocable_http`-Transportadapter mit seinen Aktivitäts-Handler-Zuordnungen ist
eine Funktion von PHP Server 2.x. PHP Server 2.x ist
[eingestellt](./server.md#retired-php-server-security). Der native 3.x-Server
unterstützt keine Aktivitäts-Handler-Zuordnungen:

- Er verweigert den Start, wenn `DW_EXTERNAL_EXECUTOR_CONFIG_PATH` oder
  `DW_EXTERNAL_EXECUTOR_CONFIG_OVERLAY` gesetzt ist. Siehe
  [Nativer Server 3.x](./server-config-reference.md#native-server-3x).
- Seine Cluster-Erkennung veröffentlicht weder
  `worker_protocol.invocable_carrier_contract` noch
  `worker_protocol.external_executor_config_contract` und meldet beide unter
  `capabilities` als `false`.

Um Arbeit hinter einem HTTPS-Endpunkt auf dem nativen Server auszuführen,
nutzen Sie eine der unten beschriebenen [nativen Möglichkeiten](#on-the-native-server).

:::

## Auf dem nativen Server {#on-the-native-server}

### Aufrufbare Transportadapter für Service-Aufrufe {#service-call-invocable-carriers}

Ab Release 3.68.0 sendet der native Server selbst Anfragen an aufrufbare
Transportadapter, und zwar für **Service-Aufrufe**: Namespace-übergreifende
Service-Operationen, deren Katalogbindung `handler_binding_kind: invocable_http`
lautet. Der Betreiber führt die einzigen Endpunkte, die der Server erreichen
darf, in einer Datei `durable-workflow.invocable-carriers.config` auf, die
`DW_INVOCABLE_CARRIERS_PATH` benennt. Jeder Transportadapter führt die
Ziel-Namespaces auf, die ihn nutzen dürfen:

```json
{
  "schema": "durable-workflow.invocable-carriers.config",
  "version": 1,
  "auth_refs": {
    "billing-token": {"type": "env", "env": "DW_BILLING_CARRIER_TOKEN"}
  },
  "carriers": {
    "billing-http": {
      "type": "invocable_http",
      "url": "https://carrier.example.com/run",
      "namespaces": ["billing"],
      "auth_ref": "billing-token",
      "timeout_seconds": 30,
      "retry_policy": {"max_attempts": 3, "backoff_seconds": [1, 5]}
    }
  }
}
```

Der Ziel-Namespace veröffentlicht eine Operation, deren `handler_binding` den
Transportadapter benennt, zum Beispiel
`{"carrier": "billing-http", "handler": "billing.reconcile-ledger"}`.
Workflow-Code oder ein Client ruft dann diese Operation auf. Nachdem der Aufruf
zugelassen ist, sendet der Server dem Transportadapter einen `POST` mit einer
`external-task-input`-Envelope für `activity_task`, und die
`external-task-result`-Envelope des Transportadapters schließt den Aufruf ab
oder lässt ihn fehlschlagen. Workflow-Eingaben liefern nie einen Endpunkt.

Auf Releases vor 3.68.0 oder wenn die Bindung keinen konfigurierten
Transportadapter benennt, schlägt ein Aufruf aus Workflow-Code mit
`invocable_carrier_unavailable` fehl, und ein Client-Aufruf bleibt `accepted`.
Die Regeln für Ziele, TLS, Geheimnisse, Zustellung und Grenzen beschreibt der
Abschnitt
[Invocable carriers](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#invocable-carriers)
in der Server-Referenz. Wie Sie eine Operation veröffentlichen und sie aus
Workflow-Code in Go, PHP, Python oder Rust aufrufen, steht unter
[Namespace-übergreifende Service-Aufrufe](./service-operations.md).

### Ein Aktivitäts-Worker, der Ihren HTTP-Dienst aufruft {#activity-worker-that-calls-your-http-service}

Soll die Arbeit ein Aktivitätsschritt im Workflow bleiben, betreiben Sie einen
gewöhnlichen Aktivitäts-Worker mit dem Go-, PHP-, Python-, Rust- oder TypeScript-SDK.
Registrieren Sie eine Aktivität, deren Code Ihren HTTP-Dienst aufruft, und
betreiben Sie den Worker auf der Task-Queue, auf der der Workflow die Aktivität
plant. Der Worker pollt den Server wie jeder andere Worker, die eigene
Wiederholungsrichtlinie und die Timeouts der Aktivität gelten, und die
Zugangsdaten des Dienstes bleiben beim Worker. Siehe
[Aktivitätsoptionen in den SDKs](./activity-options.md).

### Eine Zuordnung von PHP Server 2.x umziehen {#moving-a-php-server-2x-mapping}

Entfernen Sie `DW_EXTERNAL_EXECUTOR_CONFIG_PATH` und
`DW_EXTERNAL_EXECUTOR_CONFIG_OVERLAY`, bevor Sie den nativen Server starten. Um
den HTTPS-Endpunkt zu behalten, ziehen Sie ihn in einen Transportadapter für
Service-Aufrufe um:

- Kopieren Sie den Transportadapter in die Transportadapter-Datei.
  Transportadapter und `auth_refs` verwenden dieselben Feldnamen wie in
  `durable-workflow.external-executor.config`. Ergänzen Sie `namespaces` und
  setzen Sie `auth_ref` direkt am Transportadapter, denn die
  Transportadapter-Datei kennt weder `defaults` noch `mappings` noch
  Überlagerungen.
- Verwenden Sie eine Authentifizierungsreferenz vom Typ `env`, `token_file`
  oder `hmac_sha256`. Der native Server lehnt `profile`, `mtls` und
  `signed_headers` ab.
- Veröffentlichen Sie für jede frühere Zuordnung eine Service-Operation.
  Übernehmen Sie den `handler` der Zuordnung in das `handler_binding` der
  Operation, und rufen Sie die Operation aus dem Workflow auf, statt eine
  Aktivität zu planen.

Der Endpunkt empfängt weiterhin eine `external-task-input`-Envelope und gibt
eine `external-task-result`-Envelope zurück.

## Transportadapter von PHP Server 2.x {#php-server-2x-carrier}

Der Rest dieser Seite beschreibt den auf Aktivitäten begrenzten
Transportadapter so, wie PHP Server 2.x ihn veröffentlicht hat.

Der aufrufbare HTTP-Transportadapter war der erste konkrete Transportadapter der
[Oberfläche für externe Ausführung](./external-execution.md). PHP Server 2.x
veröffentlichte ihn durch `GET /api/cluster/info` unter
`worker_protocol.invocable_carrier_contract` mit
`schema: durable-workflow.v2.invocable-carrier.contract`, `version: 1` und
`carrier_type: invocable_http`.

Wird eine konfigurierte Handler-Zuordnung zu einem `invocable_http`-Transportadapter
aufgelöst, ruft der Transportadapter-Prozess den konfigurierten Endpunkt mit der transportneutralen
[externen Task-Eingabe-Envelope](./external-execution.md#published-contract-seams)
auf und gleicht die Antwort mit der
[externen Task-Ergebnis-Envelope](./external-execution.md#published-contract-seams)
ab. Workflow-Tasks, Signal-/Update-Reihenfolge, Replay und Änderungen an der
Historie bleiben im Server. Der Transportadapter bewegt nur deklarierte
Eingabe- und Ergebnis-Envelopes über eine HTTPS-Grenze.

PHP Server 2.x hat die HTTP-Anfrage nie selbst gesendet. Er prüfte die
Zuordnung und lieferte sie in der Antwort auf den Aktivitäts-Poll. Ein von
Ihnen betriebener Prozess musste die Queue pollen, den Endpunkt aufrufen und
das Ergebnis melden, und pollte niemand die Queue, wartete der Aktivitäts-Task.
Die Transportadapter-Zustellung des nativen Servers sendet nur Service-Aufrufe,
keine Aktivitäts-Tasks.

### Zweck {#what-it-is}

Der aufrufbare HTTP-Transportadapter dient Arbeit auf Aktivitätsniveau, die ein
Betriebsteam lieber als HTTPS-Handler statt als Long-Poll-Worker hostet:

- Wartungsaktivitäten und Plattformautomatisierung in einem internen HTTP-Dienst
- begrenzte Integrationsübergaben, die bereits an einem HTTPS-Endpunkt enden
- serverlose oder containerbasierte Aktivitäts-Handler mit einer POST-Route je Aktivitätstyp

Die Aktivitätsausführung wird an den konfigurierten Endpunkt delegiert.
Dauerhafter Workflow-Zustand, Historie und Aktivitätsabschlussvertrag bleiben
unter der Verantwortung des Servers.

### Auf Aktivitäten begrenzter Umfang {#activity-only-scope}

Das veröffentlichte Manifest legt `task_kinds: [activity_task]` fest und nennt
explizite Nichtziele, damit sich die Grenze nicht durch Konfiguration verschiebt:

- `workflow_task_execution`: Workflow-Tasks bleiben auf echten Workflow-Laufzeitumgebungen.
- `workflow_replay`: Der Transportadapter gibt niemals Workflow-Historie wieder.
- `history_mutation`: Handler dürfen den Ereignisverlauf nicht direkt bearbeiten.
- `generic_webhook_ingress`: Allgemeine Eingänge nutzen einen Brückenadapter, nicht diesen Transportadapter.

Eine Handler-Zuordnung mit einer anderen `kind` als Aktivität oder eine
Transportzuordnung mit einer anderen Fähigkeit als `activity_task` scheitert
bei der Konfigurationsprüfung mit `invalid_invocable_carrier_scope`, bevor sie
in einer Aktivitätsabfrageantwort erscheinen kann.

### HTTPS-Ziel und Methode {#https-target-and-method}

Der Server prüft die `target_fields` des Transportadapters, bevor eine Zuordnung
bereitgestellt wird:

| Feld | Erforderlich | Erlaubt | Hinweise |
| --- | --- | --- | --- |
| `url` | ja | absolute HTTPS-URL oder HTTP für lokale Loopback-Entwicklung (`localhost`, `127.0.0.0/8`, `::1`) | Zugangsdaten in URLs (`scheme://user:pass@host`) sind verboten. |
| `method` | nein | `POST` | Standard `POST`. Andere HTTP-Methoden werden nicht angenommen. |
| `timeout_seconds` | nein | Ganzzahl 1–900 | Transportfrist für einen Handler-Versuch. Die Task-Frist wird separat durch Server/Laufzeitumgebung erzwungen. |
| `retry_policy` | nein | Objekt (siehe unten) | Vom Transportadapter verantwortetes Wiederholungsbudget. |

Ungültige Ziele werden mit `invalid_carrier_target` strikt abgelehnt und
erscheinen niemals in der Erkennungsausgabe.

### Authentifizierungsmodell {#auth-model}

`invocable_http`-Zuordnungen außerhalb von Loopback müssen eine `auth_ref` aus
der externen Executor-Konfiguration auflösen. Nicht authentifiziertes
aufrufbares HTTP ist nur für Loopback-HTTP-Ziele zur lokalen Entwicklung erlaubt.

- `auth_refs` werden einmal oben in der Konfiguration deklariert und von
  Standardwerten oder einzelnen Zuordnungen referenziert. Unterstützte Typen
  sind unter anderem `profile`, `env`, `token_file`, `mtls` und `signed_headers`.
- Eine Zuordnung zu einem Nicht-Loopback-Ziel ohne wirksame `auth_ref` scheitert
  bei der Konfigurationsprüfung mit `missing_invocable_auth_ref`.
- Tokens, Geheimnisse, Signaturen und Autorisierungs-Header werden niemals in
  Cluster-Diagnosen, der Ausgabe von `dw server:info` oder der
  Aktivitätsabfrageantwort wiedergegeben. Zuordnungsdiagnosen melden die
  aufgelöste `auth_ref` und eine geschwärzte Zusammenfassung, niemals den geheimen Wert.

So kann der Betrieb die geschwärzte Laufzeitdiagnose lesen und bestätigen,
welches Authentifizierungsgeheimnis verwendet wird, ohne dass der Server das
Geheimnis selbst offenlegt.

### Transportwiederholung und dauerhafte Aktivitätswiederholung {#transport-retry-versus-durable-activity-retry}

Die optionale `retry_policy` eines aufrufbaren Transportadapters gilt
**ausschließlich für den Transport**. Sie steuert die HTTP-Zustellung, bevor
der Handler ein Ergebnis meldet:

| `retry_policy`-Feld | Erlaubt | Standard | Bedeutung |
| --- | --- | --- | --- |
| `max_attempts` | Ganzzahl 1–5 | `1` | Maximale HTTP-Zustellversuche für eine Task-Lease. |
| `backoff_seconds` | Array mit Ganzzahlen, je 0–300, bis zu 5 Einträge | `[]` | Wartezeit je Versuch vor dem nächsten HTTP-Versuch. |
| `retryable_status_codes` | Teilmenge von `[408, 425, 429, "5xx"]` | `[408, 429, "5xx"]` | Antwortcodes, die eine Transportwiederholung erlauben. |

Transportwiederholungen werden niemals zu Historienereignissen. Der Server
erfährt nur vom letzten Versuch: der strukturierten Erfolgs-/Fehler-Envelope
des Handlers, einem als `failure.kind=timeout, classification=deadline_exceeded`
abgebildeten Transport-Timeout oder einem der Pfade für ungültige Ausgabe.

Sobald der Handler ein Ergebnis meldet, **bleibt die dauerhafte
Aktivitäts-Wiederholungsrichtlinie unter der Kontrolle von Server/Laufzeitumgebung**.
Task-Wiederholung, Planung und Wartezeiten folgen weiterhin der auf
Workflow-Seite deklarierten Aktivitäts-Wiederholungsrichtlinie. Die `retry_policy`
des Transportadapters verlängert, überschreibt oder ersetzt diese nicht.

### Anfrage- und Antwort-Envelope {#request-and-response-envelope}

Der Transportadapter-Prozess sendet die transportneutrale Eingabe-Envelope und erwartet die
transportneutrale Ergebnis-Envelope zurück:

| Richtung | Inhaltstyp | Schema |
| --- | --- | --- |
| Anfrage | `application/vnd.durable-workflow.external-task-input+json` | `external_task_input_contract` |
| Antwort | `application/vnd.durable-workflow.external-task-result+json` | `external_task_result_contract` |

Der Handler muss `task.id`, `task.attempt` und `task.idempotency_key` aus der
Eingabe-Envelope erhalten und mit der deklarierten Erfolgs- oder Fehler-Envelope
antworten (oder durch eine Zuordnung zu ungültiger Ausgabe strikt scheitern).

Der Transportadapter bildet Transportfakten deterministisch auf Ergebnisfakten ab:

- Transport-Timeout → `failure.kind=timeout`, `classification=deadline_exceeded`
- Nicht-2xx-Antwort ohne gültige Ergebnis-Envelope → `malformed_output`
- ungültiges JSON oder falsches Schema in der Antwort → `malformed_output`
- Ergebnis-Envelope mit Verweis auf eine nicht unterstützte Nutzlastreferenz → `unsupported_payload`

Handler müssen idempotent sein. Dieselbe `task.id` und `task.idempotency_key`
können mehrfach eintreffen, wenn der Transportadapter die Zustellung wiederholt
oder die Laufzeitumgebung eine unvollständige Lease erneut zustellt.

### Konfigurationsbeispiel {#configuration-example}

PHP Server 2.x las Handler-Zuordnungen aus `DW_EXTERNAL_EXECUTOR_CONFIG_PATH`
und wählte optional mit `DW_EXTERNAL_EXECUTOR_CONFIG_OVERLAY` eine Überlagerung.
Der native Server verweigert den Start, wenn eine der beiden Variablen gesetzt
ist. Die vollständige Liste der Umgebungsvariablen steht in der
[Server-Konfigurationsreferenz](./server-config-reference.md).

Dieses minimale `durable-workflow.external-executor.config`-Dokument registriert
einen `invocable_http`-Transportadapter und eine Aktivitätszuordnung:

```json
{
  "schema": "durable-workflow.external-executor.config",
  "version": 1,
  "defaults": {
    "profile": "prod",
    "namespace": "operations",
    "task_queue": "operator-tasks",
    "auth_ref": "handler-token"
  },
  "auth_refs": {
    "handler-token": {
      "type": "env",
      "env": "DURABLE_WORKFLOW_HANDLER_TOKEN"
    }
  },
  "carriers": {
    "ops-invocable": {
      "type": "invocable_http",
      "url": "https://handlers.example.com/durable/activity",
      "method": "POST",
      "timeout_seconds": 60,
      "capabilities": ["activity_task"],
      "retry_policy": {
        "max_attempts": 3,
        "backoff_seconds": [2, 5],
        "retryable_status_codes": [408, 429, "5xx"]
      }
    }
  },
  "mappings": [
    {
      "name": "billing.reconcile-ledger",
      "kind": "activity",
      "task_queue": "operator-tasks",
      "activity_type": "billing.reconcile-ledger",
      "carrier": "ops-invocable",
      "handler": "billing.reconcile-ledger",
      "timeout_seconds": 60
    }
  ]
}
```

Eine Loopback-Entwicklungsvariante verwendet
`"url": "http://127.0.0.1:8080/durable/activity"` und darf `auth_ref` auslassen,
da Loopback-HTTP der einzige erlaubte Pfad ohne Authentifizierung ist.

### Inspektion und Diagnose {#inspection-and-diagnostics}

Zwei CLI-Befehle zeigen den veröffentlichten Vertrag des aufrufbaren
Transportadapters eines laufenden PHP Server 2.x. Der native Server
veröffentlicht den Vertrag nicht, daher haben sie dafür keinen
Transportadapter-Block anzuzeigen:

- `dw server:info` zeigt Schemanamen, Vertragsversion, Transporttyp, Task-Arten,
  erlaubte Anfrage-/Antwort-Inhaltstypen und die geschwärzten Diagnosen der
  externen Executor-Zuordnungen. Bestätigen Sie damit, dass der Server die
  erwarteten Zuordnungen geladen hat.
- `dw doctor` führt die Cluster-Info-Diagnose aus, gibt den Block
  `invocable_carrier_contract` aus und zeigt Fehler wie `invalid_carrier_target`,
  `missing_invocable_auth_ref`, `invalid_invocable_carrier_scope`,
  `unknown_carrier`, `unknown_auth_ref` oder `unknown_handler`, die die Meldung
  einer Zuordnung verhindert haben.

Die Aktivitätsabfrageantwort selbst meldet die aufgelöste Zuordnung, das
Transportziel mit geschwärzter Authentifizierung und die wirksame `retry_policy`.
Worker und Betriebswerkzeuge verwenden diese Felder als maßgebliche Quelle,
statt eine eigene Kopie der Konfigurationsdatei zwischenzuspeichern.

### Koexistenz und Rollout {#coexistence-and-rollout}

Die Rollout-Grenze wird im selben Manifest veröffentlicht:

- Ein abfragebasierter und ein `invocable_http`-Transportadapter dürfen eine
  Warteschlange nur bei aktivitätstypspezifischen Zuordnungen teilen. Zwei
  Zuordnungen dürfen nicht dasselbe Paar `(task_queue, activity_type)` beanspruchen.
- Der Betrieb muss aufrufbare Zuordnungen entfernen oder durch Überlagerung
  deaktivieren, bevor er ihre Zugangsdaten löscht. Werden Zugangsdaten vor dem
  Leeren der Zuordnung entzogen, endet jeder neue Versuch mit
  `failure.kind=auth`, statt still erfolgreich zu sein.
- `retry_policy` gilt rein für den Transport. Die dauerhafte
  Aktivitäts-Wiederholungsrichtlinie bleibt allein maßgeblich für die Anzahl
  der Task-Versuche, die der Workflow beobachtet.

## Verwandte Oberflächen {#related-surfaces}

- [Namespace-übergreifende Service-Aufrufe](./service-operations.md): wie Sie
  die Service-Operationen veröffentlichen und aufrufen, die native
  Transportadapter für Service-Aufrufe ausführen.
- [Invocable carriers](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#invocable-carriers)
  in der Server-Referenz: die native Datei `DW_INVOCABLE_CARRIERS_PATH` und
  ihre Regeln.
- [Oberfläche für externe Ausführung](./external-execution.md): die
  transportneutrale Produktgrenze, die dieser Transportadapter implementiert.
- [Aufrufbarer PHP-Aktivitäts-Handler](./invocable-php-handler.md): die PHP-Hilfe,
  mit der ein HTTPS-Endpunkt Eingabe-Envelopes liest, Aktivitäts-Callables
  aufruft und die strukturierten Ergebnis-Envelopes ausgibt, die ein
  Transportadapter erwartet.
- [Server-Konfigurationsreferenz](./server-config-reference.md): die
  PHP-2.x-Variablen `DW_EXTERNAL_EXECUTOR_CONFIG_PATH` und
  `DW_EXTERNAL_EXECUTOR_CONFIG_OVERLAY`, die der native Server ablehnt.
- [Externer Nutzlastspeicher](../features/external-payload-storage.md): wie zu
  große Anfrage- oder Ergebnisnutzlasten an einen konfigurierten Treiber
  ausgelagert und als prüfbare Referenz-Envelope in denselben Eingabe- und
  Ergebnisschemas dargestellt werden.
- [Worker-Protokoll](./worker-protocol.md): der umfassendere Worker-Plane-Vertrag,
  unter dem PHP Server 2.x diesen Transportadapter neben abfragebasierten
  Handler-Formen veröffentlicht hat.
