---
sidebar_position: 1
title: Migration von eingebettetem Betrieb zu Server
description: Eine eingebettete Laravel-v2-Bereitstellung zum eigenständigen Durable Workflow Server verlagern.
---

# Migration von eingebettetem Betrieb zu Server {#embedded-to-server-migration}

Dies ist die serverseitige Betriebsanleitung für den Wechsel einer eingebetteten
Laravel-Bereitstellung (`durable-workflow/workflow`) auf den Server. Die
eingebettete Bibliothek ist eingefroren: Sie erhält Sicherheitskorrekturen, aber
keine neuen Funktionen.

Beginnen Sie mit [Vom Laravel-Paket umsteigen](/docs/laravel-adoption/). Dort
werden beide Ausgangspunkte, Workflow v1 und eingebettetes 2.0, sowie die
Änderungen an der Anwendung behandelt: die Installation des PHP SDK und seiner
Laravel-Bridge, die Portierung von Workflow- und Aktivitätscode und der Plan für
Auslaufen, Umstellung und Rollback. Diese Seite liefert die serverseitigen
Details: den Server neben der Anwendung bereitstellen, die Worker-Registrierung
prüfen, neue Starts routen und geeignete eingebettete 2.0-Läufe importieren.
Eine v1-Anwendung wechselt auf dieselbe Weise, ihre bestehenden v1-Läufe enden
jedoch auf v1: Sie lassen sich nicht importieren.

Die Migration ist ein Einführungsweg, keine Datenbankverschiebung am selben Ort.
Der eigenständige Server verantwortet neue Control-Plane-Starts, dauerhafte
Historie, Zeitpläne, Worker-Registrierungen und HTTP-Task-Zustellung. Ihre
Anwendungs-Worker behalten die Verantwortung für Workflow- und Aktivitätscode.

<div
  data-public-payload-codec-contract="avro-only"
  data-payload-codec="avro"
  data-authority-manifest="https://durable-workflow.github.io/sdk-neutrality-contract.json"
  data-legacy-v1-import-drain="internal">
  Durable Workflow hat einen öffentlichen Nutzlast-Codec: <code data-payload-codec-field="codec">avro</code>.
  JSON ist der HTTP-Dokumenttransport, kein dauerhafter Nutzlast-Codec. Reine
  PHP-v1-Reader bleiben intern im Import-/Auslaufpfad und können für neue
  v2-Läufe nicht ausgewählt werden. Siehe das <a href="/docs/polyglot/avro-value-protocol/">Avro-Value-Protokoll</a>.
</div>

Dies ist ein Leitfaden für selbst gehostete Migration.

## Aktuelle Grenze {#current-boundary}

Heute unterstützt:

- Neue Workflows über die Server-Control-Plane-API oder CLI starten.
- Go-, PHP-, Python-, Rust-, TypeScript- oder eigene HTTP-Worker am Server registrieren.
- Workflow- und Aktivitäts-Tasks über das Worker-Protokoll abfragen und abschließen.
- Eingebettete v2-Läufe in den Server importieren, auch noch offene. Läufe, die er
  nicht fortsetzen kann, lehnt der Server ab und nennt den Grund.
- Historienpakete geschlossener Läufe aus eingebettetem v2 oder Server v2 für Audit, Debugging und Archivübergabe exportieren.
- Serververwaltete Workflows über Server-API, CLI und SDK-Oberflächen mit Zugriff
  auf Server-Zustand beobachten oder die
  [in den Server integrierte Waterline-Oberfläche](/docs/monitoring#built-in-waterline)
  (3.52.1 und neuer) aktivieren. Das
  Waterline-Paket in der ursprünglichen Laravel-Anwendung liest weiterhin nur
  den Zustand dieser eingebetteten Laufzeitumgebung.

Heute nicht automatisch unterstützt:

- v1-Läufe in Server verschieben.
- v1-Historie mit Nicht-PHP-Workern wiedergeben.

Planen Sie die Umstellung so, dass v1-Läufe an ihrem Startort auslaufen.
Eingebettete v2-Läufe können entweder dort auslaufen oder über den unten
beschriebenen Import verschoben werden.

## Vertrag der Bereitstellungsmodi {#deployment-mode-contract}

Den festgelegten Vergleich eingebettet/Service finden Sie unter
[Bereitstellungsmodi](/docs/polyglot/deployment-modes). Dieser Leitfaden ergänzt
vier umstellungsspezifische Regeln:

- Bestehende eingebettete Läufe werden weiter an ihrem Startort ausgeführt.
- Neue serververwaltete Läufe verwenden ab der ersten Umstellung stabile
  Typschlüssel, Namespace-Namen, Task-Warteschlangen und den Avro-Nutzlastvertrag.
- Signale, Abfragen, Updates, Reparatur, Abbruch, Terminierung und Archivierung
  müssen weiter an die zuständige Laufzeitumgebung des Ziellaufs geroutet werden.
- Jede Waterline-Bereitstellung muss weiter die vorgesehene Laufzeitumgebung
  und den Namespace beobachten. Sie führt eingebettete und serververwaltete Läufe nicht zusammen.

## Invarianten der Umstellung {#cutover-invariants}

Halten Sie diese Regeln während der gesamten Migration ein:

- Konfigurieren Sie Server als explizite entfernte Abhängigkeit: Setzen Sie
  Basis-URL, Namespace, Task-Warteschlange und Authentifizierungsmaterial direkt,
  statt sie aus Laravel-lokalen Einstellungen abzuleiten.
- Halten Sie Workflow-IDs, Regeln zur Laufauswahl, Workflow-/Aktivitätstypschlüssel,
  Nutzlast-Codec-Tag (`avro`) und Kompatibilitätsmarker in beiden Laufzeitumgebungen stabil.
- Routen Sie Signale, Abfragen, Updates, Reparatur, Abbruch, Terminierung und
  Archivierung an dieselbe Laufzeitumgebung, der der Ziellauf gehört.
- Stoppen Sie die eingebetteten Queue-Worker, bevor Sie einen Lauf exportieren, und
  schließen Sie jeden importierten offenen Lauf in der Laravel-Anwendung, bevor Sie
  die Worker wieder starten.
- Behandeln Sie Sprachneutralität als Teil des Migrationsvertrags:
  Serververwaltete Workflows verwenden stabile Aliasse und das feste
  Avro-Value-Schema statt reiner PHP-Klassennamen oder Nutzlastformate.

## Phase A: Eingebettetes v2 vorbereiten {#phase-a-prepare-embedded-v2}

Stellen Sie die eingebettete Anwendung vor der Server-Bereitstellung auf
sprachneutrale Verträge um. So ändert sich während der Umstellung weniger Code.

1. Definieren Sie stabile Workflow- und Aktivitätstypschlüssel.

   ```php
   // config/workflows.php
   'v2' => [
       'types' => [
           'workflows' => [
               'orders.process' => App\Workflows\ProcessOrderWorkflow::class,
           ],
           'activities' => [
               'orders.reserve-inventory' => App\Activities\ReserveInventory::class,
               'orders.capture-payment' => App\Activities\CapturePayment::class,
           ],
       ],
   ],
   ```

2. Verwenden Sie diese Schlüssel an jeder externen Grenze.

   Server-Clients senden `workflow_type: "orders.process"`. Worker registrieren
   `supported_workflow_types` / `supported_activity_types` mit denselben
   Zeichenfolgen. Verwenden Sie PHP-FQCNs nicht als dauerhaften öffentlichen Vertrag.

3. Verwenden Sie den v2-Avro-Nutzlastvertrag.

   ```php
   // config/workflows.php
   'serializer' => 'avro',
   ```

   Avro ist für neue eingebettete und serververwaltete v2-Workflows zwingend.
   Ein alter PHP-Reader darf nur intern im v1-Import-/Auslaufpfad verbleiben,
   während alte v1-Läufe enden.

4. Wählen Sie Namespace- und Task-Warteschlangennamen.

   Wählen Sie Namen, die während der gesamten Umstellung auf Server stabil bleiben:

   ```bash
   export DURABLE_WORKFLOW_NAMESPACE=production
   export DURABLE_WORKFLOW_TASK_QUEUE=orders
   ```

5. Entscheiden Sie, ob Kompatibilitätsmarker nötig sind.

   Bei einer einzigen Flotte kann Kompatibilität ungesetzt bleiben. Die
   Standard-v2-Rollout-Mechanik (Canary, Leeren, Rollback, Replay-Debugging)
   arbeitet innerhalb eines stabilen v2-Vertrags. Es gibt keinen Einführungsweg
   „v2 mit gemischter Flotte“. Entsteht bei der Umstellung ein Fenster mit
   unterschiedlichen Builds, setzen Sie vorab `DW_V2_CURRENT_COMPATIBILITY`
   und `DW_V2_SUPPORTED_COMPATIBILITIES`, damit ein neuer Build währenddessen
   keine Läufe eines inkompatiblen Builds übernimmt.

## Phase B: Server neben dem eingebetteten Betrieb bereitstellen {#phase-b-deploy-the-server-beside-embedded}

Betreiben Sie den eigenständigen Server neben der Laravel-Anwendung, während
sie bestehende eingebettete Läufe weiterverarbeitet. Stellen Sie ihn aus dem
veröffentlichten Image bereit, wie im
[Leitfaden zum selbst gehosteten Server](/docs/polyglot/server/#published-image--compose)
beschrieben. Für die lokale Entwicklung genügt ein einzelnes `DW_AUTH_TOKEN`.
Verwenden Sie in gemeinsamen Umgebungen rollenspezifische Zugangsdaten:

```bash
DW_AUTH_DRIVER=token
DW_AUTH_TOKEN=shared-secret
DW_WORKER_TOKEN=worker-secret
DW_OPERATOR_TOKEN=operator-secret
DW_ADMIN_TOKEN=admin-secret
```

Der Server erfordert `DW_AUTH_TOKEN`. Behandeln Sie es wie das Admin-Token.

Prüfen Sie die Erkennung und erstellen Sie den Namespace:

```bash
export SERVER=http://localhost:8080
export ADMIN_TOKEN=admin-secret
export OPERATOR_TOKEN=operator-secret

curl "$SERVER/api/health"

curl "$SERVER/api/cluster/info" \
  -H "Authorization: Bearer $OPERATOR_TOKEN"

curl -X POST "$SERVER/api/namespaces" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{"name":"production","description":"Production workflows","retention_days":30}'
```

Server lehnt Control-Plane-Anfragen ohne
`X-Durable-Workflow-Control-Plane-Version: 2` ab. Worker verwenden den separaten
Header `X-Durable-Workflow-Protocol-Version: 1.0`.

## Phase C: Worker verbinden {#phase-c-connect-workers}

Worker müssen sich vor dem Abfragen registrieren. Die Registrierung meldet
Laufzeitumgebung, Task-Warteschlange und die ausführbaren Typschlüssel. In einer
Laravel-Anwendung übernimmt `php artisan durable-workflow:work` aus der
Laravel-Bridge des PHP SDK Registrierung und Abfragen für Sie; siehe [Worker
ausführen](/docs/laravel-adoption/#run-workers). Die folgende Anfrage zeigt
dieselbe Registrierung auf Protokollebene.

```bash
export WORKER_TOKEN=worker-secret

curl -X POST "$SERVER/api/worker/register" \
  -H "Authorization: Bearer $WORKER_TOKEN" \
  -H "X-Namespace: production" \
  -H "X-Durable-Workflow-Protocol-Version: 1.0" \
  -H "Content-Type: application/json" \
  -d '{
    "worker_id": "orders-php-1",
    "task_queue": "orders",
    "runtime": "php",
    "sdk_version": "<installed-sdk-version>",
    "supported_workflow_types": ["orders.process"],
    "supported_activity_types": [
      "orders.reserve-inventory",
      "orders.capture-payment"
    ],
    "max_concurrent_workflow_tasks": 10,
    "max_concurrent_activity_tasks": 50
  }'
```

Führen Sie danach Worker für denselben Namespace und dieselbe Task-Warteschlange
aus. Go-, Python-, Rust- und TypeScript-Worker registrieren sich und fragen Tasks
auf dieselbe Weise über ihre SDKs ab. Eigene Worker können das
[Worker-Protokoll](/docs/polyglot/worker-protocol) direkt verwenden.

Prüfen Sie die Einsicht vor der Umstellung:

```bash
curl "$SERVER/api/workers" \
  -H "Authorization: Bearer $OPERATOR_TOKEN" \
  -H "X-Namespace: production" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2"

curl "$SERVER/api/task-queues/orders" \
  -H "Authorization: Bearer $OPERATOR_TOKEN" \
  -H "X-Namespace: production" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2"
```

## Phase D: Neue Starts an Server routen {#phase-d-route-new-starts-to-the-server}

Stellen Sie jeweils eine Workflow-Familie um. Lassen Sie die eingebettete
Anwendung und ihre Warteschlangen-Worker für alte Läufe weiterlaufen, bis sie enden.

Starten Sie zuerst einen Schatten-Workflow:

```bash
curl -X POST "$SERVER/api/workflows" \
  -H "Authorization: Bearer $OPERATOR_TOKEN" \
  -H "X-Namespace: production" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{
    "workflow_id": "orders-shadow-1001",
    "workflow_type": "orders.process",
    "task_queue": "orders",
    "input": [{"order_id":"1001","mode":"shadow"}]
  }'
```

Beobachten Sie den Lauf:

```bash
curl "$SERVER/api/workflows/orders-shadow-1001" \
  -H "Authorization: Bearer $OPERATOR_TOKEN" \
  -H "X-Namespace: production" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2"
```

Funktioniert der Schattenpfad, stellen Sie den Produktionsaufrufer von
`WorkflowStub::start()` auf den PHP-SDK-Client
(`LaravelWorkflowClientInterface` in Laravel), die CLI oder die HTTP-API um.
Signale, Abfragen, Updates, Abbruch und Terminierung bleiben an dieselbe
Laufzeitumgebung geroutet, die den Workflow gestartet hat. Eingebettet gestartete
Workflows erhalten eingebettete Befehle; auf Server gestartete Workflows
Server-Control-Plane-Befehle.

## Phase E: Geeignete eingebettete v2-Läufe importieren {#phase-e-import-eligible-embedded-v2-runs}

Läufe, die bald enden, lassen Sie am einfachsten dort, wo sie sind. Die anderen
kann der Server mitten im Lauf übernehmen: Ein Lauf, der auf ein Signal, einen
Timer oder eine Aktivität wartet, geht dort weiter, mit derselben Workflow-ID und
derselben Historie. Dafür brauchen Sie Server 3.75.0 oder neuer.

Ein Import gelingt ganz oder gar nicht. Der Server prüft zuerst, ob er den Lauf
fortsetzen kann. Kann er es nicht, lehnt er den Import ab, nennt den Grund und
speichert nichts.

### 1. Einen Worker am Server bereithalten {#1-have-a-worker-ready-on-the-server}

Der Workflow und seine Aktivitäten müssen schon portiert und unter denselben
Typschlüsseln registriert sein wie in der eingebetteten Anwendung (Phasen A und C).
Der neue Code muss dieselben Schritte in derselben Reihenfolge ausführen wie der alte.

Ein Lauf, der begann, bevor sein Workflow einen Typschlüssel hatte, trägt
stattdessen den Klassennamen. Registrieren Sie den portierten Workflow unter
diesem Namen:

```php
#[Workflow('App\\Workflows\\ProcessOrderWorkflow')]
```

### 2. Die eingebetteten Queue-Worker stoppen und den Lauf exportieren {#2-stop-the-embedded-queue-workers-and-export-the-run}

Stoppen Sie die Queue-Worker, die Workflows und Aktivitäten ausführen, und lassen
Sie sie ihre laufende Arbeit beenden. Exportieren Sie dann jeden Lauf in der
Laravel-Anwendung:

```bash
php artisan workflow:v2:history-export order-201 \
  --output=storage/workflow-history/order-201.json
```

```text
Exported workflow history for run [01mafzetvgjrkzhp9teac9mgnq] to [storage/workflow-history/order-201.json].
```

Exportieren Sie ohne Schwärzung. Der Server lehnt geschwärzte Pakete ab, weil er
die echten Eingaben und Ergebnisse braucht.

Senden Sie dem Lauf bis zum Abschluss von Schritt 5 keine Signale, Updates oder
Abbrüche. Sie wären nicht in der exportierten Datei und gingen verloren.

### 3. Den Import ausprobieren {#3-try-the-import}

Mit `dry_run=true` prüft der Server alles und speichert nichts. Die `import_id`
ist ein Name für diese Migration, den Sie selbst wählen. Ein importierter Lauf
behält ihn.

```bash
curl -X POST "$SERVER/api/workflows/import/embedded-v2?dry_run=true&import_id=orders-cutover" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "X-Namespace: production" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  --data-binary @storage/workflow-history/order-201.json
```

Die Antwort ist `200` mit `"eligible": true` oder `422` mit den Gründen:

```json
"eligibility": {
  "eligible": false,
  "errors": [
    {
      "rule": "open_run.condition_wait",
      "message": "The open run waits, or has waited, on a condition, and this Server can't continue such a run. Let the run finish in the source application, then import it."
    }
  ],
  "warnings": []
}
```

### 4. Den Lauf importieren {#4-import-the-run}

Senden Sie dieselbe Anfrage ohne `dry_run=true`:

```bash
curl -X POST "$SERVER/api/workflows/import/embedded-v2?import_id=orders-cutover" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "X-Namespace: production" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  --data-binary @storage/workflow-history/order-201.json
```

Die Antwort ist `201`. Senden Sie dieselbe Datei noch einmal, ist die Antwort
`200` mit `already_imported`, und nichts ändert sich.

### 5. Den Lauf in der Laravel-Anwendung schließen {#5-close-the-run-in-the-laravel-application}

Der Import ändert die eingebettete Kopie nicht. Ohne diesen Schritt würden beide
Seiten den Lauf fortsetzen und seine Aktivitäten doppelt aufrufen. Bevor Sie die
Queue-Worker wieder starten, terminieren Sie jeden importierten Lauf, der noch
offen war:

```php
use Workflow\V2\WorkflowStub;

WorkflowStub::load('order-201')->terminate('Imported into the Server');
```

Senden Sie Signale, Abfragen, Updates und Abbrüche für diesen Lauf ab jetzt an
den Server.

### 6. Prüfen, ob der Lauf weitergeht {#6-check-that-the-run-goes-on}

```bash
curl "$SERVER/api/workflows/order-201" \
  -H "Authorization: Bearer $OPERATOR_TOKEN" \
  -H "X-Namespace: production" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2"
```

`status` zeigt, wo der Lauf steht. Bei einem importierten Lauf ist
`engine_source` gleich `embedded_v2_import`, und `import_id` ist der Name, den Sie
gewählt haben. Ein Timer behält seinen ursprünglichen Zeitpunkt. Ist er während
des Umzugs verstrichen, geht der Workflow sofort weiter.

### Läufe, die der Server nicht übernimmt {#runs-that-the-server-doesnt-take-over}

Lassen Sie diese Läufe in der Laravel-Anwendung enden. Sobald ein Lauf beendet
ist, gelten diese Grenzen nicht mehr, und Sie können ihn importieren, um seine
Historie zu behalten.

| Der offene Lauf | `rule` in der Antwort |
| --- | --- |
| wartet oder wartete auf eine Bedingung (`await` mit einer Closure) | `open_run.condition_wait` |
| hat einen Kind-Workflow gestartet oder ist selbst einer | `open_run.child_workflow`, `open_run.child_of_parent` |
| wartet auf ein Signal mit Zeitlimit oder hat vergeblich auf eines gewartet | `open_run.signal_timeout` |
| wartet mit `select()` auf das erste von mehreren Ergebnissen | `open_run.selection` |
| hat eine parallele Gruppe mit anderen Mitgliedern als Aktivitäten und Timern oder eine Gruppe in einer Gruppe | `open_run.group_member`, `open_run.nested_group` |
| hat ein Zeitlimit für den ganzen Workflow | `open_run.workflow_timeout` |
| räumt nach einem Abbruch bereits auf | `open_run.cancellation_delivered` |
| hat einen abgebrochenen Timer | `open_run.timer_cancelled` |
| nutzt einen Nachrichtenstrom | `open_run.message_stream` |
| hat ein Update angenommen, das der Workflow noch nicht angewendet hat | `open_run.update_not_applied` |
| hat einen fehlgeschlagenen Workflow- oder Aktivitäts-Task | `open_run.task_failed` |
| ist an einen Kompatibilitätsmarker für Worker gebunden | `open_run.compatibility` |

Diese Fälle können Sie selbst lösen:

| `rule` in der Antwort | Was zu tun ist |
| --- | --- |
| `tasks.leased_task_present` | Beim Export hatte ein Queue-Worker noch einen Task. Stoppen Sie die Worker, warten Sie, bis der Task beendet ist, und exportieren Sie erneut. |
| `bundle.redacted_payloads` | Exportieren Sie erneut, ohne Schwärzung. |
| `bundle.integrity_failed` | Die Datei wurde nach dem Export verändert. Exportieren Sie erneut. |
| `workflow.non_terminal_not_current` | Der Workflow hat einen neueren Lauf. Exportieren Sie diesen. |
| `workflow.source_runtime_unsupported` | Die Datei stammt von einem Server oder aus Workflow v1. Nur Läufe des eingebetteten Pakets 2.0 lassen sich importieren. |

## Phase F: Polyglotte Worker hinzufügen {#phase-f-add-polyglot-workers}

Sobald eine Workflow-Familie über Server läuft, ergänzen Sie Go-, Python-, Rust-,
TypeScript- oder eigene Worker mit demselben Namespace, derselben Task-Warteschlange und
denselben Typschlüsseln. Jede öffentliche v2-Nutzlast verwendet `avro`.
Halten Sie Aktivitätseingaben und -ausgaben sprachneutral: Arrays, Objekte,
Zeichenfolgen, Zahlen, boolesche Werte und null.

Verwenden Sie den Leitfaden für [Go](/docs/polyglot/go), [Python](/docs/polyglot/python),
[Rust](/docs/polyglot/rust) oder [TypeScript](/docs/polyglot/typescript). Für direkte HTTP-Implementierungen
nutzen Sie die [Worker-Protokollreferenz](/docs/polyglot/worker-protocol).

## Checkliste für die Umstellung {#cutover-checklist}

- [ ] v1-Läufe sind ausgelaufen oder bewusst auf der v1-Engine belassen.
- [ ] Eingebettetes v2 verwendet an externen Grenzen stabile Typschlüssel statt PHP-FQCNs.
- [ ] Jeder neue v2-Workflow verwendet den einzigen öffentlichen Codec `avro`.
- [ ] Server-`/api/health` und `/api/cluster/info` funktionieren aus dem Bereitstellungsnetz.
- [ ] Der Ziel-Namespace existiert auf Server.
- [ ] Worker registrieren erwartete Task-Warteschlange und unterstützte Typschlüssel.
- [ ] Ein Schatten-Workflow startet, wird übernommen und erreicht den erwarteten Zustand.
- [ ] Der Betrieb kann Workflows auflisten, Task-Warteschlangen untersuchen und Worker-Registrierungen ansehen.
- [ ] Alte eingebettete Starter sind pausiert oder verlagert, damit doppelte Geschäftsschlüssel nicht in beiden Laufzeitumgebungen starten.
- [ ] Zu importierende Läufe wurden exportiert, während die eingebetteten Queue-Worker gestoppt waren, und der Server akzeptiert sie mit `dry_run=true`.
- [ ] Jeder importierte offene Lauf ist in der Laravel-Anwendung terminiert.
- [ ] Importierte Läufe zeigen `engine_source: embedded_v2_import` und Ihre `import_id`.
- [ ] Geschlossene alte Läufe, die nur Aufbewahrung benötigen, sind in dauerhaften Speicher exportiert.

## Fehlerbehebung {#troubleshooting}

| Symptom | Wahrscheinliche Ursache | Lösung |
| --- | --- | --- |
| `missing_control_plane_version` | Client rief Control-Plane-Route ohne v2-Header auf | `X-Durable-Workflow-Control-Plane-Version: 2` senden |
| `missing_protocol_version` | Worker rief Worker-Route ohne Worker-Protokoll-Header auf | `X-Durable-Workflow-Protocol-Version: 1.0` senden |
| `namespace_not_found` | Namespace ist auf Server nicht erstellt | Mit `POST /api/namespaces` erstellen |
| Worker-Abfragen liefern keinen Task | Task-Warteschlange, Typschlüssel, Namespace oder Kompatibilitätsmarker passen nicht | Workflow-Startnutzlast, Worker-Registrierung und Task-Warteschlangenansicht vergleichen |
| Nicht-PHP-Worker kann v1-Nutzlast nicht decodieren | Lauf enthält PHP-native v1-Historie | Lauf auf internem PHP-v1-Import-/Auslaufpfad belassen, nicht zu v2-Worker routen |
| Alter Workflow reagiert nicht auf Server-Signal/-Abfrage/-Update | Lauf wurde eingebettet gestartet | Bis zum Laufende Befehle durch die eingebettete Anwendung senden |
| Der Import antwortet mit `422` | Der Server kann diesen Lauf nicht fortsetzen, oder der Export ist nicht verwendbar | Die `rule` in [Phase E](#phase-e-import-eligible-embedded-v2-runs) nachschlagen |
| Ein importierter Lauf ist sichtbar, aber nichts geschieht | Kein Worker hat den Typ des Laufs auf seiner Task-Warteschlange registriert | `workflow_type` und `task_queue` des Laufs mit `GET /api/workers` vergleichen |
| Eine Aktivität lief nach einem Import zweimal | Die eingebettete Kopie war noch offen, als ihre Queue-Worker wieder starteten | Den importierten Lauf in der Laravel-Anwendung terminieren, siehe [Phase E](#phase-e-import-eligible-embedded-v2-runs) |

## Verwandte Leitfäden {#related-guides}

- [Vom Laravel-Paket umsteigen](/docs/laravel-adoption/)
- [Server-Einrichtung](/docs/polyglot/server)
- [PHP SDK](/docs/polyglot/php)
- [SDK-Umgebungsvariablen](/docs/polyglot/sdk-environment)
- [Worker-Protokoll](/docs/polyglot/worker-protocol)
