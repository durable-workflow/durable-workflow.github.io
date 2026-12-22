---
title: Client- und Worker-Fähigkeiten
description: Vergleich der Client- und Worker-Fähigkeiten von CLI, Go SDK, PHP SDK, Python SDK, Rust SDK und TypeScript SDK.
---

# Client- und Worker-Fähigkeiten {#client-and-worker-capabilities}

Wählen Sie die Oberfläche danach, was der Prozess tun muss. Die `dw`-CLI und die
offiziellen Go-, PHP-, Python-, Rust- und TypeScript-SDKs teilen die v2-Control-Plane- und
Worker-Verträge, aber ihre Rollen für Betrieb, Clients und Worker sind nicht identisch.

Dieser Leitfaden für alle Clients bleibt unter der ursprünglichen Route
`/docs/polyglot/cli-python-parity/`, damit vorhandene Links weiterhin funktionieren.

## Vergleich der Fähigkeiten {#capability-comparison}

| Fähigkeit | `dw`-CLI | Go SDK | PHP SDK | Python SDK | Rust SDK | TypeScript SDK |
| --- | --- | --- | --- | --- | --- | --- |
| Workflow-Lebenszyklus | **Unterstützt:** Betriebsbefehle zum Starten, Auflisten, Untersuchen, Warten, Abbrechen, Terminieren und Archivieren. [Befehle](./cli-reference.md#workflow-commands) | **Teilweise:** Starten (typisiert oder nach Name), Auswählen eines Laufs nach Workflow-ID, Beschreiben, Warten auf Ergebnisse, Abbrechen und Terminieren über `client` und `Handle`. Es listet Workflows und Läufe mit Seiteniteratoren auf. Es archiviert keine Läufe. [Client](./go.md#client) | **Unterstützt:** Starten, Beschreiben, Auflisten, Warten auf Ergebnisse, Abbrechen, Terminieren und Archivieren über `Client` und `WorkflowHandle`. [Lebenszyklusnachweise](./php.md#lifecycle-updates-schedules-and-visibility) | **Unterstützt:** Starten, Auflisten/Beschreiben, Warten auf Ergebnisse, Abbrechen, Terminieren und Archivieren über den asynchronen Client. [Workflow-Operationen](./python.md#workflow-operations) | **Teilweise:** Starten, Beschreiben, Warten auf Ergebnisse, Abbrechen und Terminieren über `Client` und `WorkflowHandle`. Es archiviert keine Läufe. [Terminale Operationen](./rust.md#cancel-terminate-and-handle-terminal-outcomes) | **Teilweise:** Starten, Auswahl eines Laufs nach Workflow-ID, Beschreiben, Warten auf Ergebnisse, Abbrechen, Abbruch anfordern, Terminieren und Lesen des Verlaufs über `Client` und `WorkflowHandle` sowie Auflisten von Workflows. Es archiviert keine Läufe. [Client](./typescript.md#client) |
| Signale | **Unterstützt:** Senden nach Workflow-ID oder ausgewähltem Lauf. [Befehle](./cli-reference.md#workflow-commands) | **Unterstützt:** Typisiertes Senden über den Client, Anfrageschlüssel mit gespeicherten vorbereiteten Wiederholungen, Signal-with-Start, Signal-Wartezustände und -Handler im Workflow sowie Signale an andere Workflows aus Workflow-Code. [Signale](./go.md#signals) | **Unterstützt:** Sendemethoden an Client und Handle, Signal-with-Start, Signalverlauf des Workers sowie Signale an andere Workflows aus Workflow-Code. [PHP-API](./php.md#lifecycle-updates-schedules-and-visibility) | **Unterstützt:** Senden über den asynchronen Client, Signal-with-Start, Signal-Handler im Workflow sowie Signale an andere Workflows aus Workflow-Code. [Nachrichten](./python.md#signals-queries-and-updates) | **Unterstützt:** Senden über Client und Handle, Signal-with-Start, Signalverarbeitung im Worker sowie Signale an andere Workflows aus Workflow-Code. [Rust-API](https://rust.durable-workflow.com/) | **Unterstützt:** Senden über Handles mit Anfrageschlüsseln, Signal-with-Start, Warten auf Signale und Signal-Handler in Workflows sowie Signale an andere Workflows aus Workflow-Code. [Signale](./typescript.md#signals) |
| Abfragen | **Unterstützt:** Ausführen einer benannten schreibgeschützten Abfrage mit strukturierter Ausgabe. [Befehle](./cli-reference.md#workflow-commands) | **Unterstützt:** Typisierte Client-Abfragen und Abfrage-Handler mit Replay im Worker auf Native Server 3.30.0 oder neuer. [Abfragen](./go.md#queries) | **Unterstützt:** Abfragen über Client und Handle sowie registrierte Abfrage-Handler im Worker. [PHP-API](./php.md#lifecycle-updates-schedules-and-visibility) | **Unterstützt:** Asynchrone Client-Abfragen sowie Abfrage-Handler mit Replay im Worker. [Nachrichten](./python.md#signals-queries-and-updates) | **Unterstützt:** Client-Abfragen und Abfrage-Handler mit Replay im Worker, wenn die Runtime-Erkennung Unterstützung für Abfrage-Tasks meldet. [Rust-API](https://rust.durable-workflow.com/) | **Unterstützt:** Abfragen über Handles und Abfrage-Handler für Worker mit Replay. [Abfragen](./typescript.md#queries) |
| Updates | **Unterstützt:** Übermitteln und Warten auf angenommene oder abgeschlossene Ergebnisse. [Befehle](./cli-reference.md#workflow-commands) | **Unterstützt:** `client.StartUpdate`, vorbereitete Updates, `worker.RegisterUpdate` und schreibgeschützte Validatoren über `worker.RegisterUpdateValidator`. [Updates](./go.md#updates) | **Unterstützt:** `updateWorkflow`, `registerUpdate` und, ab 3.32.0, Validatoren über `#[UpdateValidator]` oder `Worker::registerUpdateValidator()`. [Update-Validatoren](./php.md#update-validators) | **Unterstützt:** Clients, Workflow-Handler und synchrone deklarierte Validatoren, wenn die Erkennung den Vertrag vor der Annahme meldet. Worker mit Validatoren lehnen nicht unterstützte Runtimes ab. [Nachrichten](./python.md#signals-queries-and-updates) | **Unterstützt:** Client, Handle, Avro-Nutzlasten sowie registrierte Update-Handler im Worker und, ab 4.25.0, Validatoren über `Worker::register_update_validator`. [Updates](./rust.md#workflow-updates) | **Unterstützt:** Updates über Handles mit Anfrageschlüsseln, Update-Handler für Worker, die abschließen, ohne auf dauerhafte Aufrufe zu warten, und deklarierte Validatoren, wenn die Ermittlung synchrone Update-Validierung ausweist. [Updates](./typescript.md#updates) |
| Zeitpläne | **Unterstützt:** Vollständiger Zeitplan-Lebenszyklus, Nachholen und Audit-Verlauf. [Befehle](./cli-reference.md#schedule-commands) | **Unterstützt:** vollständiger Zeitplan-Lebenszyklus, Backfill und Audit-Historie über `Client` und `ScheduleHandle` seit 1.10.0. [Zeitpläne](./go.md#schedules) | **Unterstützt:** Vollständiger Zeitplan-Lebenszyklus und Auflisten über `Client`. [PHP-API](./php.md#lifecycle-updates-schedules-and-visibility) | **Unterstützt:** Vollständiger asynchroner Zeitplan-Lebenszyklus und seitenweises Lesen des Audit-Verlaufs. [Zeitpläne](./python.md#schedules) | **Unterstützt:** Vollständiger Zeitplan-Lebenszyklus, Nachholen und Audit-Verlauf über `Client::create_schedule` und `ScheduleHandle` seit 6.8.0. [Rust SDK](./rust.md) | **Teilweise:** Erstellen, Auflisten, Beschreiben, Aktualisieren, Pausieren, Fortsetzen, Auslösen, Nachholen und Löschen über `Client` und `ScheduleHandle`; der Audit-Verlauf von Zeitplänen wird nicht gelesen. [Client](./typescript.md#client) |
| Einblick | **Unterstützt:** Workflow-/Laufsuche, Worker, Task-Warteschlangen, Verlauf und Diagnose-JSON. [Befehle](./cli-reference.md#workflow-commands) | **Teilweise:** Der Go-Client listet Workflows und die Läufe eines Workflows mit Seiteniteratoren auf und beschreibt einen ausgewählten Lauf. Ab 1.21.0 liest er außerdem den Laufverlauf und die Server-Ermittlung und verwaltet Namespaces. Er liest weder Worker noch Task-Warteschlangen; verwenden Sie dafür die CLI oder ein anderes SDK. [Workflows auflisten](./go.md#list-workflows), [Laufverlauf](./go.md#run-history), [Namespaces](./go.md#namespaces) | **Unterstützt:** gefilterte Workflow-Listen und verzögerte Iteratoren für Listen und den Verlauf eines exakten Laufs, Namespaces, Worker und Task-Warteschlangen. [Seitennavigation](./php.md#workflow-list-and-history-pages) | **Unterstützt:** Client-Oberflächen für Workflows, Zeitpläne, Namespaces, Worker, Warteschlangen, Verlauf und Suchattribute, einschließlich verzögerter Iteratoren für Workflow-Listen und die Historie eines expliziten Laufs. [Seitennavigation](./python.md#workflow-list-and-history-pages) | **Teilweise:** gefilterte Workflow-Listen, verzögerte Iteratoren für Listen und den Verlauf eines exakten Laufs und, ab 6.9.0, Namespace-Verwaltung. Es liest weder Worker noch Task-Warteschlangen. [Namespaces](./rust.md#namespaces), [Rust-API](https://rust.durable-workflow.com/durable_workflow/struct.Client.html#method.iter_workflow_history) | **Teilweise:** Listet Workflows mit einer Visibility-Abfrage auf, beschreibt einen Lauf und liest seinen Verlauf, liest Worker-Sitzungen und verwaltet ab 0.4.0 Namespaces, liest aber keine Worker oder Task-Warteschlangen. [Workflows auflisten](./typescript.md#list-workflows) |
| Worker-Ausführung | **Bewusst abweichend:** Worker-Protokollbefehle auf niedriger Ebene dienen Diagnose und Konformität; `dw` ist keine Runtime für Anwendungs-Worker. [Worker-Befehle](./cli-reference.md#worker-protocol-commands) | **Unterstützt:** Deterministische Handler für Workflows, Aktivitäten, lokale Aktivitäten, Abfragen, Updates und Update-Validierung über `worker`. [Go-Worker](./go.md#worker) | **Unterstützt:** Entfernte Handler für Workflows, Aktivitäten, lokale Aktivitäten, Abfragen, Updates und Update-Validierung über `durable-workflow/sdk`. [PHP-Worker](./php.md#run-a-remote-php-worker) | **Unterstützt:** Deterministische Handler für Workflows, Aktivitäten, lokale Aktivitäten, Abfragen, Updates und Update-Validierung. [Python-Worker](./python.md#worker) | **Unterstützt:** Native Handler für Workflows, Aktivitäten, lokale Aktivitäten, Abfragen, Updates und Update-Validierung. [Rust-Worker-API](https://rust.durable-workflow.com/) | **Unterstützt:** Workflow-Handler mit Replay sowie Handler für Aktivitäten, lokale Aktivitäten, Abfragen, Updates und Update-Validierung auf Node.js, Bun oder Deno. [TypeScript-Worker](./typescript.md#worker) |

**Unterstützt** bedeutet, dass die benannte Oberfläche des aktuellen Releases die
Fähigkeit anbietet. **Teilweise** bedeutet, dass sie einen Teil der Fähigkeit anbietet und das
Fehlende benennt. **Bewusst abweichend** bezeichnet eine bewusste Umfangsgrenze.
**Nicht unterstützt** ist eine explizite aktuelle Lücke, kein verstecktes
Versprechen. Wenn eine Fähigkeit von einem ausgehandelten Worker-Protokoll
abhängt, bleibt die Runtime-Protokollerkennung maßgeblich.

## Nachweise nach Produktoberfläche {#evidence-by-product-surface}

### CLI {#cli}

Die [CLI-Übersicht](./cli.mdx) beschreibt Installation, Profile, strukturierte
Ausgabe und Exit-Verhalten. Die [Befehlsreferenz](./cli-reference.md) ist die
vollständige Betriebsoberfläche mit Lebenszyklus, Nachrichten, Zeitplänen,
Einblicken und den Worker-Protokollbefehlen auf niedriger Ebene, die bewusst
keine SDK-Worker-Schleife bilden.

### Go SDK {#go-sdk}

Das Paket `client` des Go SDK startet typisierte oder benannte Workflows, wählt
einen Lauf nach Workflow-ID aus, listet Workflows und die Läufe eines Workflows
auf, beschreibt einen Lauf, wartet auf sein Ergebnis und sendet Signale,
Signal-with-Start, Abfragen, Updates, Abbrüche und Terminierungen. Vorbereitete
Signale und Updates können gespeichert und aus einem anderen Prozess wiederholt
werden. Das Paket `worker` führt Workflow-, Aktivitäts-, Abfrage-, Update- und
Update-Validierungs-Handler aus. Der Client verwaltet Zeitpläne und liest, ab
1.21.0, den Laufverlauf und die Server-Ermittlung und verwaltet Namespaces.
Siehe den
[Go-SDK-Leitfaden](./go.md) und die
[Go-API-Referenz](https://pkg.go.dev/go.durable-workflow.com/sdk).

### PHP SDK {#php-sdk}

Das festgelegte PHP SDK bietet frameworkunabhängige Client- und Remote-Worker-APIs.
Seine aktuelle öffentliche Oberfläche umfasst Workflow-Lebenszyklus und
Ergebnis-Handles, Signale, Abfragen, Updates, Zeitpläne, Workflow-Filterung und
-Verlauf, Einsicht in Namespaces, Worker und Task-Warteschlangen sowie registrierte
Workflow-, Aktivitäts-, Abfrage-, Update- und Update-Validierungs-Handler. Siehe den
[PHP-SDK-Leitfaden](./php.md) und die generierte
[PHP-API-Referenz](https://php.durable-workflow.com/api/).

### Python SDK {#python-sdk}

Das Python SDK verbindet einen asynchronen Control-Plane-Client mit
deterministischen Workflow- und Aktivitäts-Workern. Sein Leitfaden veröffentlicht
[Client-Operationen](./python.md#client-api-reference),
[Nachrichten-Handler](./python.md#signals-queries-and-updates),
[Worker-Ausführung](./python.md#worker) und
[Zeitplanverwaltung](./python.md#schedules). Die generierte
[Python-API-Referenz](https://python.durable-workflow.com/) enthält genaue
Signaturen und Ergebnistypen.

### Rust SDK {#rust-sdk}

Das veröffentlichte Rust SDK bietet Control-Plane-Operationen und den Lebenszyklus ausgewählter Läufe, Signale, Abfragen mit Replay, Updates sowie native Workflow-/Aktivitäts-Worker. `Client::iter_workflows` und `Client::iter_workflow_history` lesen Listen und den Verlauf eines exakten Laufs verzögert. Die Update-APIs umfassen `Client::update_workflow`, `WorkflowHandle::update`, `Worker::register_update` und ihre Avro-Wert-Varianten; `Worker::register_update_validator` deklariert Validatoren. Ab 6.8.0 verwalten `Client::create_schedule` und `ScheduleHandle` Zeitpläne. Ab 6.9.0 verwalten `Client::create_namespace` und die zugehörigen Methoden Namespaces. Siehe den [Rust-SDK-Leitfaden](./rust.md) und die generierte [Rust-API-Referenz](https://rust.durable-workflow.com/).

### TypeScript SDK {#typescript-sdk}

Der `Client` des TypeScript SDK startet Workflows, listet sie auf, sendet ihnen Signale mit oder ohne Signal-with-Start, hängt Nachrichten an ihre Nachrichtenströme an, fragt sie ab und aktualisiert sie, beschreibt einen Lauf, liest sein Ergebnis und seinen Verlauf, bricht ab oder fordert einen Abbruch an, terminiert, setzt Läufe per Redrive fort und repariert sie und verwaltet Zeitpläne und Namespaces. Sein `Worker` führt Workflows als wiedergegebene `async`-Funktionen aus, mit Aktivitäten, lokalen Aktivitäten, Worker-Sitzungen, Abfragen, Updates und Update-Validatoren. Der Client läuft außerdem auf Cloudflare Workers und im Browser. Der Audit-Verlauf von Zeitplänen gehört nicht dazu. Siehe den [TypeScript-SDK-Leitfaden](./typescript.md) und die generierte [TypeScript-API-Referenz](https://typescript.durable-workflow.com/).

## Nachweise für den gemeinsamen Vertrag {#shared-contract-evidence}

Alle sechs Produkte verwenden dieselbe versionierte HTTP+JSON-Control-Plane und
öffentliche Nutzlast-Envelope. Die Nachweise sind nach ihrer Aussage getrennt:

- Der [Fähigkeitsindex](/docs/capabilities/) hält genaue Mindestversionen der
  Artefakte und den aktuellen Funktionsumfang fest.
- Die [Plattform-Konformitätssuite](/docs/platform-conformance/) erfasst
  Runtime-Szenarien über Clients und Worker hinweg.
- Die CLI- und Python-Repositories enthalten gemeinsame Anfrage-Fixtures für
  Operationen, deren semantische Anfrageinhalte heute Byte für Byte verglichen werden.
- Die öffentlichen Go-, PHP-, Rust- und TypeScript-API-Referenzen und Release-Tests belegen die
  oben aufgeführten zusätzlich unterstützten Methoden.

Dass zwei Repositories eine gemeinsame Fixture haben, bedeutet nicht, dass
anderen SDKs die Operation fehlt. Umgekehrt bedeutet ein gemeinsamer Endpunkt
nicht, dass jedes Produkt dieselbe Betriebs- oder Worker-Rolle anbietet.

## Eine Client-Oberfläche hinzufügen oder erweitern {#adding-or-extending-a-client-surface}

Beim Hinzufügen einer neuen CLI- oder SDK-Operation:

1. Halten Sie Pfade, Methoden, semantische Felder, Nutzlast-Envelopes und
   Fehlerergebnisse sprachneutral.
2. Fügen Sie Anfrage- und Runtime-Nachweise für jeden beteiligten Client oder Worker hinzu.
3. Dokumentieren Sie bewusst unterschiedliche Syntax oder Rollengrenzen.
4. Kennzeichnen Sie nicht unterstützte Produkte explizit.
5. Behandeln Sie sprachspezifische Serialisierung, Dateipfade, Klassennamen oder
   Fehlerstrukturen als Fehler im öffentlichen Vertrag.
