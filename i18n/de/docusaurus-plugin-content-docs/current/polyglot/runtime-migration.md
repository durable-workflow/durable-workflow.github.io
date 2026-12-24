---
title: "Workloads zwischen Laufzeiten verschieben"
description: "Bestehende Läufe auslaufen lassen und neue Starts zwischen selbst gehosteten Server-Bereitstellungen verschieben."
tags:
  - migration
  - operations
  - polyglot
---

# Workloads zwischen Laufzeiten verschieben {#moving-between-runtimes}

Leiten Sie neue Starts zum Ziel, während bestehende Läufe auf ihrer Quelle enden. Dieses Verfahren gilt für unabhängige Server. Ein Verlaufsexport erhält Nachweise, überträgt aber keinen laufenden Server-Lauf. Der unterstützte [Embedded-v2-Import](../laravel-adoption.md#from-embedded-v2) akzeptiert nur geeignete Embedded-Quellen.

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
- **Die Datenbank übernehmen.** `upgrade-takeover` von Server 3.75.1 übernimmt die
  Datenbank von PHP Server 2.11.8, und der aktuelle Server erledigt den Rest,
  wenn er startet. Das funktioniert mit SQLite,
  MySQL 8.0 und PostgreSQL 17. Stoppen Sie vorher alle PHP-Prozesse und erstellen
  Sie eine Sicherung, denn zurück geht es nur, indem Sie diese wiederherstellen.
  Proben Sie den Ablauf an einer Kopie. Die
  [Übernahmeanleitung](%%artifact.serverTakeoverRunbookUrl%%) enthält die
  Befehle und führt auf, was abgelehnt wird.

Der aktuelle Server hat weder Redis noch Queue-Worker, Scheduler oder
Bootstrap-Befehl, und er akzeptiert keine HMAC-Signaturen. Geben Sie Ihren
Clients und Workern stattdessen ein [Token](./server.md#authentication).

### Einstellungen aus Server 2.x {#settings-that-stop-the-start}

Der aktuelle Server übergeht eine Einstellung, die er nicht kennt, und
protokolliert eine Warnung mit ihrem Namen. Das gilt auch für jeden Namen mit
`WORKFLOW_SERVER_…`: Verwenden Sie den Namen mit `DW_…` aus der
[Konfigurationsreferenz](./server-config-reference.md). Viele Einstellungen von
Server 2.x gibt es nicht mehr, etwa die für Prozessrollen, HMAC-Signaturen und
Task-Grenzen.

Server 3.75.1, der eine Datenbank übernimmt, ist strenger: Mit manchen alten
Einstellungen startet er nicht und nennt die Einstellung. Entfernen Sie sie dann.

### Eine Zuordnung von PHP Server 2.x umziehen {#moving-a-php-server-2x-mapping}

Der aktuelle Server liest `DW_EXTERNAL_EXECUTOR_CONFIG_PATH` und
`DW_EXTERNAL_EXECUTOR_CONFIG_OVERLAY` nicht. Um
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

Exportieren Sie aus dem System, das den Workflow ausgeführt hat. Lehnt eine Prüfung einen Export ab, ändern Sie weder Zahlen noch Prüfsummen, um die Annahme zu erzwingen, und zerstören Sie die maßgebliche Quelle nicht, solange erforderliche Nachweise fehlen oder nicht prüfbar sind.

## Quelle zuletzt stilllegen {#retire-source}

Bestätigen Sie für alle relevanten Namespaces und alle Listenseiten, dass keine nicht terminalen Quell-Läufe verbleiben. Berücksichtigen Sie wartende Eltern/Kinder und Läufe verbleibender Startquellen. Ein gesunder Endpunkt, eine leere erste Seite oder fehlende Metriken beweisen keine leere Arbeitsmenge. Prüfen Sie, dass keine Aufrufer, Callbacks oder Worker mehr von der Quelle abhängen und erforderliche Archive lesbar sind.

Die Deprovisionierung entfernt aktive Laufzeitdaten und Zugangsdaten und ist keine Pause mit Fortsetzung.

## Routing zurücknehmen, ohne Läufe zu verschieben {#rollback}

Leiten Sie künftige Starts nur zu einer gesunden, kompatiblen Quelle zurück. Vom Ziel bereits angenommene Läufe bleiben dort und benötigen dessen Worker und Befehlsrouting bis zum Endzustand. Erhalten Sie beide Zuständigkeitsverzeichnisse und verhindern Sie doppelte Starts. Stellen Sie keinen alten Quellspeicher über neuerem angenommenem Zustand wieder her und starten Sie keine zweite aktive Kopie eines Laufs.
