---
title: "Workloads zwischen Laufzeiten verschieben"
description: "Bestehende Läufe auslaufen lassen und neue Starts zwischen selbst gehosteten Server-Bereitstellungen verschieben."
tags:
  - migration
  - operations
  - polyglot
---

# Workloads zwischen Laufzeiten verschieben {#moving-between-runtimes}

Leiten Sie neue Starts zum Ziel, während bestehende Läufe auf ihrer Quelle enden. Dieses Verfahren gilt für unabhängige Laufzeiten im Service-Modus. Ein Verlaufsexport erhält Nachweise, überträgt aber keinen laufenden Server-Lauf. Der unterstützte [Embedded-v2-Import](./embedded-to-server.md#phase-e-import-eligible-embedded-v2-runs) akzeptiert nur geeignete Embedded-Quellen.

## Ziel auswählen {#paths}

| Wechsel | Zielvorbereitung |
| --- | --- |
| Selbst gehosteter Server zu anderem selbst gehosteten Server | Stellen Sie das Ziel mit eigener maßgeblicher Datenbank, Payload-Speicher und Zugangsdaten bereit. Folgen Sie der [Bereitstellungsanleitung](../deployment.md). |
| PHP Server 2.x zum aktuellen Server | [Von PHP Server 2.x wechseln](#php-server-2). |

## Von PHP Server 2.x wechseln {#php-server-2}

PHP Server 2.x endete mit 2.11.8 und erhält keine Sicherheitskorrekturen. Sein
Image enthält eine Laravel-Version mit bekannten Schwachstellen. Blockieren Sie
bis zum Wechsel alle Anfragen an `/storage/*` vor dem Server und lesen Sie den
[Sicherheitshinweis](https://github.com/durable-workflow/server/blob/3f21b754418ffea5e786f2bd48481a35c92ab1a2/docs/security/retired-php-server-2026-11-13.md).

Sie haben zwei Möglichkeiten:

- **Auslaufen lassen.** Starten Sie den aktuellen Server daneben, senden Sie neue
  Workflows dorthin und stoppen Sie den alten, wenn sein letzter Lauf beendet
  ist. Der Rest dieser Seite beschreibt das.
- **Die Datenbank übernehmen.** `upgrade-takeover` macht aus der Datenbank von PHP
  Server 2.11.8 eine für den aktuellen Server. Das funktioniert mit SQLite,
  MySQL 8.0 und PostgreSQL 17. Stoppen Sie vorher alle PHP-Prozesse und erstellen
  Sie eine Sicherung, denn zurück geht es nur, indem Sie diese wiederherstellen.
  Proben Sie den Ablauf an einer Kopie. Die
  [Übernahmeanleitung](%%artifact.serverTakeoverRunbookUrl%%) enthält die
  Befehle und führt auf, was abgelehnt wird.

Der aktuelle Server hat weder Redis noch Queue-Worker, Scheduler oder
Bootstrap-Befehl, und er akzeptiert keine HMAC-Signaturen. Geben Sie Ihren
Clients und Workern stattdessen ein [Token](./server.md#authentication).

### Einstellungen aus Server 2.x, die den Start verhindern {#settings-that-stop-the-start}

Entfernen Sie diese Einstellungen aus der Umgebung, bevor Sie den aktuellen
Server starten. Hat eine davon einen anderen Wert als ihren Standardwert,
verweigert er den Start und nennt die Einstellung. Die zulässigen Werte stehen in
der
[Server-Referenz](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#settings-native-refuses).

| Bereich | Einstellungen |
| --- | --- |
| Prozessrollen | `DW_MODE`, `DW_SERVER_PROCESS_CLASS`, `DW_SERVER_TOPOLOGY_SHAPE`, `DW_TASK_DISPATCH_MODE`, `DW_V2_MULTI_NODE` |
| Anmeldung | `DW_AUTH_DRIVER=signature`, `DW_AUTH_PROVIDER`, `DW_PRINCIPAL_TOKENS`, `DW_AUTH_BACKWARD_COMPATIBLE=false`, `DW_TRUST_FORWARDED_ATTRIBUTION_HEADERS` |
| Namespaces und Protokoll | `DW_DEFAULT_NAMESPACE`, `DW_WORKER_PROTOCOL_VERSION` |
| Aktivitäts-Handler-Zuordnungen | `DW_EXTERNAL_EXECUTOR_CONFIG_PATH`, `DW_EXTERNAL_EXECUTOR_CONFIG_OVERLAY` |
| Task-Limits | `DW_WORKFLOW_TASK_MAX_*`, `DW_ACTIVITY_TASK_MAX_*`, `DW_TASK_QUEUE_ADMISSION_OVERRIDES`, `DW_QUERY_TASK_MAX_PENDING_PER_QUEUE` |
| Namespace-Limits | `DW_NAMESPACE_MAX_*`, `DW_NAMESPACE_HARD_MAX_*`, `DW_NAMESPACE_ADMISSION_OVERRIDES`, `DW_NAMESPACE_DURABLE_*` |
| Service-Limits | `DW_SERVICE_BOUNDARY_*`, `DW_MAX_NEXUS_OPERATIONS_PER_CALLER`, `DW_MAX_OPERATION_NAME_LENGTH` |
| Speicher | `DW_EXTERNAL_PAYLOAD_S3_BUCKET`, `DW_STORAGE_CONNECTION`, `DW_SERIALIZER`, `DW_V2_LEGACY_SCHEDULE_STORAGE_TIMEZONE`, `DW_WORKFLOW_MEMO_MIGRATION_RECOVERY` |
| Worker-Kompatibilität | `DW_V2_NAMESPACE`, `DW_V2_CURRENT_COMPATIBILITY`, `DW_V2_SUPPORTED_COMPATIBILITIES`, `DW_V2_COMPATIBILITY_*`, `DW_V2_PIN_TO_RECORDED_FINGERPRINT`, `DW_V2_FLEET_VALIDATION_MODE` |
| Engine und Metriken | `DW_V1_ENABLED`, `DW_V2_LIMIT_COMMAND_BATCH_SIZE`, `DW_V2_TASK_REPAIR_REDISPATCH_AFTER_SECONDS`, `DW_V2_TASK_REPAIR_SCAN_LIMIT`, `DW_V2_TASK_REPAIR_FAILURE_BACKOFF_MAX_SECONDS`, `DW_METRICS_PROMETHEUS_*`, `DW_METRICS_WORKFLOW_TASK_FAILURE_TYPE_LIMIT`, `DW_EXPOSE_PACKAGE_PROVENANCE` |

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

### Ein Helm-Release umstellen {#moving-a-helm-release}

Chart 5.12.0 ist das letzte Chart, das PHP Server 2.x mit `runtime: php`
betreiben kann. Stellen Sie das Release zuerst mit Chart 5.x auf den aktuellen
Server um und wechseln Sie dann zu Chart 6.

## Beide Laufzeiten vorbereiten {#prepare}

Erfassen Sie Quell-Endpunkt, Namespace, Workflow-Instanz- und Lauf-ID, Task Queue, Workflow-/Activity-Typen und Payload-Speicherabhängigkeiten. Erhalten Sie einen getesteten Wiederherstellungsweg für selbst gehosteten Speicher. Prüfen Sie tatsächliche Zielversion und Fähigkeiten, Rollen-Zugangsdaten, Worker-Registrierungen und gemeldete Typen.

## Neue Starts in kleinen Gruppen umstellen {#cutover}

1. Betreiben Sie Ziel und Worker neben der Quelle. Schließen Sie einen eindeutig identifizierten Canary-Lauf mit repräsentativen Activities und Ergebnissen ab. Trennen Sie seine Auswirkungen von echten Geschäftsvorgängen.
2. Erfassen Sie alle Startquellen: Anwendungsaufrufe, Zeitpläne, Webhook-/Bridge-Adapter und Service-Aufrufe. Wählen Sie einen Umschaltpunkt für eine Workflow-Familie. Stimmen Sie Zeitplanpausen und Zielregistrierung so ab, dass beide Laufzeiten nicht denselben Termin starten.
3. Leiten Sie neue Starts dieser Familie zum Ziel. Halten Sie in der Anwendung fest, welcher Endpunkt und Namespace jeden Workflow angenommen hat. Ein erneut verwendeter Geschäftsschlüssel auf einer anderen Laufzeit bietet keine laufzeitübergreifende Deduplizierung.
4. Leiten Sie Signale, Freigaben, Updates, Abfragen, Abbrüche sowie Ergebnis- und Verlaufsabrufe weiter zur zuständigen Laufzeit. Erhalten Sie Quell-Worker, Queues, Timer, Zugangsdaten und Payload-Zugriff. Eine geänderte Client-URL verschiebt weder angenommene Arbeit noch deren Activity-Leases.
5. Prüfen Sie Ergebnisse und Fehler vor der nächsten Familie. Bei ungewissem Startergebnis durch Transportfehler klären Sie es zuerst auf der ursprünglichen Laufzeit, bevor Sie anderswo starten. Ein langlebiger Lauf ohne Endzustand ist noch nicht abgeschlossen.

## Nachweise vor der Stilllegung sichern {#preserve-evidence}

Exportieren Sie den aufzubewahrenden Verlauf einschließlich aller erforderlichen Fortsetzungsläufe, ursprünglichen Payload-Bytes und Codecs. Prüfen Sie Vollständigkeit und Integrität mit einem kompatiblen Verbraucher und bewahren Sie die genaue Erzeugeridentität auf. Die [Anleitung zu Verlaufsexport und Replay](../testing.md#service-sdk-replay) erklärt die getrennten Prüfungen. Audit-Exporte erlauben keinen Import laufenden Server-Zustands.

Prüfen Sie den Erzeuger, der den Export tatsächlich liefert. Beachten Sie die separate [Qualifikation des Server-HTTP-Erzeugers und Images](https://github.com/durable-workflow/server/issues/692). Alte verlustbehaftete Bundles bleiben ungültig. Ändern Sie weder Zahlen noch Prüfsummen, um die Annahme zu erzwingen, und zerstören Sie die maßgebliche Quelle nicht, solange erforderliche Nachweise fehlen oder nicht prüfbar sind.

## Quelle zuletzt stilllegen {#retire-source}

Bestätigen Sie für alle relevanten Namespaces und alle Listenseiten, dass keine nicht terminalen Quell-Läufe verbleiben. Berücksichtigen Sie wartende Eltern/Kinder und Läufe verbleibender Startquellen. Ein gesunder Endpunkt, eine leere erste Seite oder fehlende Metriken beweisen keine leere Arbeitsmenge. Prüfen Sie, dass keine Aufrufer, Callbacks oder Worker mehr von der Quelle abhängen und erforderliche Archive lesbar sind.

Die Deprovisionierung entfernt aktive Laufzeitdaten und Zugangsdaten und ist keine Pause mit Fortsetzung.

## Routing zurücknehmen, ohne Läufe zu verschieben {#rollback}

Leiten Sie künftige Starts nur zu einer gesunden, kompatiblen Quelle zurück. Vom Ziel bereits angenommene Läufe bleiben dort und benötigen dessen Worker und Befehlsrouting bis zum Endzustand. Erhalten Sie beide Zuständigkeitsverzeichnisse und verhindern Sie doppelte Starts. Stellen Sie keinen alten Quellspeicher über neuerem angenommenem Zustand wieder her und starten Sie keine zweite aktive Kopie eines Laufs.
