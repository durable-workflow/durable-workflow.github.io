---
sidebar_position: 12
tags:
  - observability
  - operations
  - Waterline
keywords:
  - Waterline
  - Workflow-Überwachung
  - dauerhafte Historie
  - Laufzeittelemetrie
  - Waterline Handlungsmöglichkeiten
  - rein diagnostische Nachweise
  - Reparaturzustand
---

# Überwachung {#monitoring}

[Waterline](https://github.com/durable-workflow/waterline) ist die Operatoroberfläche und API für den Workflow-Zustand.

Waterline gibt es in drei Formen:

- **In den Server integriert.** Server 3.52.1 und neuer liefern Waterline über ihren eigenen Port aus, wenn Sie `DW_WATERLINE_ENABLED=true` setzen. So betreiben Sie Waterline mit einem [selbst gehosteten Server](./polyglot/server.md). Siehe [In den Server integriert](#built-in-waterline).
- **Das Dienst-Image** `durableworkflow/waterline` liest den von einem eigenständigen Server verwalteten Zustand über das PHP-SDK. Es ist seit Server 3.52.1 **abgekündigt** und erhält Sicherheitskorrekturen bis 2027-06-30. Wechseln Sie mit dem [Migrationsleitfaden](./waterline-migration.md) zur integrierten Oberfläche.
- **Das Composer-Paket** läuft in einer bestehenden eingebetteten Laravel-Anwendung und liest deren dauerhaften Zustand im Prozess. Das Paket 2.x ist eingefroren: Es bleibt unterstützt und erhält Sicherheitskorrekturen, aber keine neuen Funktionen, und für bestehende Nutzer wird nichts entfernt. Um die Anwendung und ihre Läufe auf den Server umzustellen, folgen Sie [Eine Laravel-Anwendung in den Dienstmodus überführen](./laravel-adoption.md).

Das eingebettete Paket und das Dienst-Image stellen dieselbe Waterline-Oberfläche und dieselben Operatorroutenfamilien `/waterline/api/...` bereit. Die in den Server integrierte Oberfläche liest stattdessen die eigene API des Servers. Keine der Formen führt Laufzeitzustände zusammen: Jede Ansicht ist auf Läufe ihrer Laufzeit und ihres Namespace begrenzt. Beim selbst gehosteten Server bleiben native API-, CLI- und SDK-Operatorschnittstellen verfügbar, unabhängig davon, ob Sie Waterline aktivieren. Die [Server-API-Referenz](./polyglot/server-api-reference.md) beschreibt diese nativen Routen, die [Waterline-Operator-API-Referenz](./waterline-operator-api.md) die Routen und Antwortverträge des Pakets.

Durable Workflow hat zwei Beobachtbarkeitsebenen:

| Ebene | Maßgebliche Quelle | Typische Fragen |
| --- | --- | --- |
| Dauerhafter Zustand | Workflow-Datenbank und API der verantwortlichen Laufzeit, Waterline-Projektionen und Historienexport | Wurde der Workflow gestartet? Welcher Lauf ist aktuell? Welches Signal, Update, welcher Timer, welche Aktivität, Wiederholung oder welcher Fehler wurde gespeichert? Welche Operatoraktion ist jetzt sicher? |
| Worker-/Laufzeittelemetrie | Logs der Warteschlangen-Worker, SDK-Metrikrekorder, Prometheus-/OpenMetrics-Endpunkte und Anwendungstraces | Pollen die Worker? Wie lange dauern Aufgaben? Ist ein Exporter konfiguriert? Haben eigene Anwendungsmetriken den Worker-Prozess verlassen? |

Waterline ersetzt bewusst keine Worker-Metriken. Wurde eine eigene Metrik im Aktivitäts- oder Worker-Code aufgezeichnet, fragen Sie den Telemetrieendpunkt des Workers ab. Verwenden Sie Waterline, um dieses Laufzeitsignal mit dauerhafter Workflow-Historie und aktuellem Laufzustand zu korrelieren.

Die Einrichtung von Workern und Clients bleibt ebenfalls von der Operatoroberfläche getrennt. Verwenden Sie beim Verbinden von Anwendungsclients und Workern mit der Namespace-verantwortlichen Laufzeit neben den Sprachleitfäden die [Go-SDK-API-Referenz](https://pkg.go.dev/go.durable-workflow.com/sdk), die generierte [PHP-SDK-API-Referenz](https://php.durable-workflow.com/api/), [Python-SDK-API-Referenz](https://python.durable-workflow.com/) oder [Rust-SDK-API-Referenz](https://rust.durable-workflow.com/).

Zeigt Worker-Telemetrie wiederholte Übernahmen, Rennen um verspätete Abschlüsse oder feststeckende Leases, lesen Sie zusätzlich [Ausführungsgarantien und Idempotenz](./constraints/execution-guarantees.md). Dieser Vertrag trennt Unsicherheit des At-least-once-Transports von doppelten dauerhaften Ergebnissen, damit scheinbar doppelte Nachweise nicht zu falschen Betriebsentscheidungen führen.

Das Go SDK meldet dieselben gemeinsamen Client- und Worker-Instrumente an einen `metrics.Recorder`, und sein separates Modul `otel` bildet sie auf einen OpenTelemetry-Meter ab. Siehe [Go-Metriken und -Logging](./polyglot/go.md#metrics).

Rust SDK **4.7.0 oder neuer** bietet austauschbare Recorder und den optionalen Adapter `metrics-prometheus`. Standard ist no-op; Scrape-Endpunkt und Exporter-Lebenszyklus gehören der Anwendung. Siehe [Rust-Einrichtung und veröffentlichtes Beispiel](./polyglot/rust.md#rust-sdk-metrics) für genaue Namen, begrenzte Tags und Beobachtungsgrenzen.

## OpenTelemetry-Tracing {#opentelemetry-tracing}

Verbinden Sie Anwendungsanfragen, Workflow-Tasks und Aktivitätsversuche über Prozessgrenzen hinweg mit optionalem OpenTelemetry-Tracing. Wählen Sie die Einrichtung für die Runtime, die Ihre Runs verwaltet.

### Bestehende eingebettete Laravel-Anwendungen {#embedded-tracing}

Um Anwendungslogs einem Workflow-Lauf und Aktivitätsversuch zuzuordnen, konfigurieren
Sie die optionale [Tracing-Integration im eingebetteten Modus (Englisch)](https://github.com/durable-workflow/workflow/blob/main/docs/embedded-tracing.md).
Sie bewahrt den W3C-Kontext über Warteschlangen-Worker, Wiederholungen und
Wiederherstellung hinweg und nutzt den OpenTelemetry-Provider sowie die
Laravel-Logkanäle Ihrer Anwendung. Der Leitfaden erklärt, wie Sie Tracing
aktivieren, den Log-Tap hinzufügen, die Schema-Migrationen ausführen und Exporte
begrenzen. Prüfen Sie vor dem Rollout das Span-Diagramm und die
Fähigkeitsmatrix für Laufzeiten und SDKs.

Um dieselben Runs stattdessen auf dem Server zu tracen, überführen Sie die Anwendung mit [Eine Laravel-Anwendung in den Dienstmodus überführen](./laravel-adoption.md) in den Service-Modus und folgen dann [Tracing im Service-Modus](#service-mode-tracing).

### Tracing im Service-Modus {#service-mode-tracing}

Konfigurieren Sie Provider, Sampling, Propagatoren und begrenzten Export, bevor Sie SDK-Telemetrie aktivieren. Nutzen Sie die [Go-Tracing-Leitfaden](./polyglot/go.md#tracing), den [PHP-Leitfaden](https://php.durable-workflow.com/operate/tracing/), den [Python-Leitfaden](https://python.durable-workflow.com/telemetry/) oder die [Rust-API](https://rust.durable-workflow.com/durable_workflow/telemetry/) auf Englisch.

| Runtime | Propagationsgrenze |
| --- | --- |
| Server | Mit [`DW_OBSERVABILITY_CONTEXT_ENABLED=true`](./polyglot/server-config-reference.md#native-server-3x) übernimmt der Server den W3C-`traceparent` eines Aufrufers beim Start, Signal, Update und Abbruch eines Workflows und liefert ihn bei Workflow- und Activity-Polls aus, die ihn anfordern. Er kündigt `observability_context` in den Worker-Fähigkeiten von `GET /api/cluster/info` an. Er speichert weder `tracestate` noch Baggage und kündigt die Fähigkeit nicht an, wenn die Authentifizierung ausgeschaltet ist. |
| Go SDK | Opt-in-Spans für Tasks und Versuche über den Tracing-Interceptor des Moduls `otel` (`v0.4.0`). Der Client leitet einen ausdrücklich übergebenen W3C-Trace-Parent weiter (`tracecontext.WithTraceParent`), Aktivitäts- und Workflow-Logs tragen die Trace-IDs des Laufs, und der experimentelle Hook `worker.Config.StartWorkflowTrace` übergibt den Trace-Kontext jeder Workflow-Übernahme an den Tracer der Anwendung. |
| PHP-, Python- und Rust-SDKs | Optionale Task-/Versuchs-Spans und begrenzter Log-Kontext. Dauerhafte Aufruferpropagation erfordert die exakt angekündigte Server-Fähigkeit. Fehlt sie oder ist sie fehlerhaft, entstehen unabhängige Task-Traces. |

Trace-, Run-, Activity-, Versuchs- und Anfrage-IDs bleiben getrennt. Baggage ist auf eine standardmäßig leere Positivliste beschränkt; Links enthalten kein Baggage. Provider und Exporter gehören der Anwendung. Abrupte Beendigung kann Telemetrie verlieren; Replay garantiert keinen genau einmaligen Export. Für Geschäftsergebnisse gilt die dauerhafte History.

## Waterline-Ansichten {#waterline-views}

### Dashboard-Ansicht {#dashboard-view}

![Waterline-Dashboard](https://raw.githubusercontent.com/durable-workflow/waterline/refs/heads/main/docs/screenshots/dashboard.png)

Das Dashboard zeigt Gesamtzahlen, Zähler jüngster Läufe und flottenweite Metriken. So erkennen Sie auf einen Blick, ob Arbeit fließt, stockt oder fehlschlägt.

Verwenden Sie die [Betriebsgrenzen für Operatoren](./operator-operating-envelope.md), wenn Sie den Rollout- und Betriebsvertrag zu diesen Fakten benötigen: welche Diagnosen Verkehr blockieren, welche nur Hinweise geben, wie Warteschlangenzustände zwischen Waterline und Worker-Telemetrie aufgeteilt sind und wie Neuaufbau, Export und Archivierung zu prüfen sind.

### Workflow-Ansicht {#workflow-view}

![Waterline-Workflow-Details](https://raw.githubusercontent.com/durable-workflow/waterline/refs/heads/main/docs/screenshots/workflow-detail.png)

Die Workflow-Detailansicht zeigt die dauerhafte Zeitleiste eines Laufes: Aktivitäten, Signale, Timer und untergeordnete Workflows in ihrer Reihenfolge, jeweils mit Eingaben, Ausgaben und Zeitangaben.

## Hängende Läufe {#stuck-runs}

Jeder offene Lauf hat einen `liveness_state`, der angibt, worauf er wartet, und einen Satz in `liveness_reason`. Beide erscheinen in der Laufdetailansicht, in Listenzeilen und in Verlaufsexporten.

| Zustand | Bedeutung |
| --- | --- |
| `workflow_task_ready`, `activity_task_ready`, `timer_task_ready` | Ein Task ist für einen Worker bereit. |
| `workflow_task_leased`, `activity_task_leased`, `timer_task_leased` | Ein Worker hält den Task. |
| `workflow_task_claim_failed`, `activity_task_claim_failed`, `timer_task_claim_failed` | Ein Worker wollte den Task übernehmen und wurde abgewiesen, etwa durch eine Prüfung der Backend-Fähigkeiten. |
| `workflow_task_waiting_for_compatible_worker`, `activity_task_waiting_for_compatible_worker`, `timer_task_waiting_for_compatible_worker` | Kein registrierter Worker ist mit dem Lauf kompatibel. |
| `timer_scheduled` | Wartet auf einen Timer. |
| `waiting_for_signal`, `waiting_for_condition`, `waiting_for_child` | Wartet auf ein Signal, eine Bedingungsänderung oder einen Child-Workflow. |
| `activity_running_without_task` | Eine Aktivität läuft ohne offenen Task. Die Reparatur wartet, damit die Arbeit nicht doppelt läuft. |
| `workflow_replay_blocked` | Der Workflow-Task kann den aufgezeichneten Verlauf nicht wiedergeben, etwa nach einer inkompatiblen Codeänderung. Der Lauf bleibt offen, bis der Code korrigiert ist. |
| `repair_needed` | Der Lauf hat keinen vertrauenswürdigen Weg zum Fortfahren, etwa nach einem abgelaufenen Lease, einer fehlgeschlagenen Zustellung oder einem fehlenden Task. Dazu gehören auch Workflow-Tasks im Service-Modus, die Worker immer wieder fehlschlagen lassen. |
| `closed` | Der Lauf ist geschlossen. |

### Filter für Task-Probleme {#task-problem-filter}

Läufe mit Problemen bei Workflow-Tasks haben `task_problem = true`. Filtern Sie Lauflisten nach `task_problem` (Task Problem in Waterline). `task_problem_badge.code` nennt die Art:

- `replay_blocked` (Task Failure): Der Workflow-Task kann nicht wiedergegeben werden.
- `active` (Task Problem): Workflow-Task-Arbeit fehlt, wird wiederholt oder kann gerade nicht zugestellt werden.
- `history` (Task History): Der Lauf brauchte früher eine Workflow-Task-Reparatur oder eine Wiederherstellung der Wiedergabe.

### Metriken und Health {#stuck-run-metrics}

Eingebettete Operator-Metriken (`operator_metrics` in den Waterline-Statistiken) zählen offene Läufe in jedem Problemzustand. Geschlossene Läufe werden nicht gezählt.

| Feld | Bedeutung |
| --- | --- |
| `operator_metrics.runs.replay_blocked` | Offene Läufe in `workflow_replay_blocked`. |
| `operator_metrics.runs.oldest_replay_blocked_at`, `operator_metrics.runs.max_replay_blocked_age_ms` | Die letzte Aktualisierung des ältesten wiedergabeblockierten Laufs und ihr Alter. |
| `operator_metrics.runs.repair_needed`, `operator_metrics.runs.oldest_repair_needed_at`, `operator_metrics.runs.max_repair_needed_age_ms` | Dasselbe für `repair_needed`. |

Die beratende Health-Prüfung `replay_blocked_runs` (Kategorie `correctness`) meldet `warning`, solange ein offener Lauf wiedergabeblockiert ist.

Der native Server meldet `replay_blocked` und die Prüfung `replay_blocked_runs` ab 3.6.0.

Ab Workflow 2.27 zählt `operator_metrics.namespace_scope_refusals` die Arbeit, die die Namespace-Allowlist der App in den letzten 15 Minuten abgelehnt hat, nach Namespace und Pfad. `job` zählt übersprungene eingereihte Jobs. `repair`, `timeout` und `schedule_tick` zählen Reparaturkandidaten, abgelaufene Fristen und fällige Zeitpläne, die länger als zwei Minuten in einem Namespace außerhalb der Allowlist liegen geblieben sind. Die beratende Health-Prüfung `namespace_scope_refusals` warnt, solange weiter Ablehnungen eintreffen, und wird 15 Minuten nach der letzten zurückgesetzt. Die Zähler liegen im Standard-Cache-Store. Verwenden Sie daher einen gemeinsamen Store (Redis, Datenbank oder Memcached), damit der Webprozess, der den Health-Status liefert, die Zähler der Worker sieht.

### Fehlgeschlagene Workflow-Tasks im Server {#workflow-task-failure-metric}

Der Server meldet fehlgeschlagene Workflow-Tasks in `GET /api/system/metrics` unter `metrics.dw_workflow_task_consecutive_failures`:

- `max_consecutive_failures`: die höchste Versuchsanzahl unter den fehlgeschlagenen Workflow-Tasks im Namespace. Der erste Fehlschlag zählt als eins.
- `failed_task_count`: wie viele Workflow-Tasks fehlgeschlagen sind.
- `by_workflow_type`: bis zu 20 Workflow-Typen, der höchste `max_consecutive_failures` zuerst, jeweils mit eigenem `max_consecutive_failures` und `failed_task_count`. `suppressed_workflow_type_count` und `suppressed_failed_task_count` decken den Rest ab.

Alarmieren Sie, wenn `max_consecutive_failures` weiter steigt: Dann schlägt ein Workflow-Task auf Workern immer wieder fehl, statt abzuschließen.

### Reparatur {#repair-stuck-runs}

- `workflow_replay_blocked`: Stellen Sie Workflow-Code bereit, der den aufgezeichneten Verlauf wiedergeben kann (siehe [Versionierung](./features/versioning.md)), und reparieren Sie dann den Lauf.
- `repair_needed`: Reparieren Sie den Lauf oder überlassen Sie es dem Reparaturdurchlauf (`workflow:v2:repair-pass` eingebettet, `dw system:repair-pass` im Server). Der Server akzeptiert auch `POST /api/workflows/{workflowId}/runs/{runId}/repair`.

Was die Reparatur tut, beschreibt [Fehler und Wiederherstellung](./failures-and-recovery.md).

### Debug-Befunde für Läufe auf dem nativen Server {#native-run-debug-findings}

Öffne den betroffenen Lauf in Waterline und ermittle im Verlauf das letzte aufgezeichnete Ereignis. Untersuche denselben Lauf mit `dw debug workflow <workflow-id> --run-id <run-id> --output=json`. Wähle seinen Namespace in der CLI. `execution.liveness_state` zeigt reguläre Wartezustände. `findings` erläutert Zustellungs- oder Wiederherstellungsprobleme. Die Debug-Ausgabe erfasst eine begrenzte Auswahl ausstehender Arbeit.

Prüfe zuerst `diagnostic_status`. Bei `waiting` zeigen der aktuelle Wartezustand und das nächste geplante Ereignis, ob ein Signal oder Timer erwartet wird. Bei `pending_work` prüfst du bereite und geleaste Tasks sowie deren Queues. `queue_backlog` verweist auf Rückstand und Worker-Zustand. Bei `needs_attention` prüfst du den Befund und die letzten Fehler vor einer Reparatur. Bei `running` oder `terminal` zeigt der Verlauf den letzten Fortschritt oder das Ergebnis.

| Befund | Bedeutung und nächster Schritt |
| --- | --- |
| `no_active_pollers` | Arbeit steht aus, aber auf der Queue des Laufs sind keine Poller aktiv. Prüfe Namespace und Queue und starte den zuständigen Worker. |
| `pending_workflow_type_unsupported` | Der ausstehende Workflow-Typ fehlt in den Registrierungen aktiver Poller. Prüfe die genaue Schreibweise einschließlich Groß- und Kleinschreibung und registriere einen passenden Worker für die gemeldete Queue. |
| `pending_activity_queue_without_active_pollers` | Auf der eigenen Queue der Activity sind keine Poller aktiv. Starte dort einen Activity-Worker. |
| `pending_activity_type_unsupported` | Die aktiven Poller der Activity-Queue melden andere Typen. Registriere den gemeldeten Activity-Typ auf dieser Queue. |
| `eligible_worker_slots_busy` | Alle geeigneten Worker melden in aktuellen Berichten null freie Slots für diese Task-Art. Öffne in Waterline die vollständigen Details und die Laufdiagnose oder prüfe Queue, Typ und Worker-Anzahl im CLI-Befund. Prüfe laufende Arbeit und starte bei anhaltendem Rückstand einen kompatiblen Worker. |
| `expired_leases` | Auf der Queue gibt es abgelaufene Leases. Prüfe vor der Reparatur den Worker-Zustand sowie Leases und Fehler der betroffenen Tasks. |
| `task_problem` | Der Lauf hat ein aktives Workflow-Task-Problem. Untersuche den ausstehenden Task und seine letzten Fehler. |
| `task_recovery_history` | Die Wiederherstellung eines früheren Workflow-Task-Problems ist aufgezeichnet. Prüfe damit die frühere Unterbrechung und kontrolliere den aktuellen Zustand. |
| `repair_attention` | Der Lauf braucht eine Reparatur. Prüfe fehlende oder fehlgeschlagene Arbeit und folge dem obigen Reparaturverfahren. |
| `workflow_replay_blocked` | Ein Workflow-Task kann den Verlauf nicht wiedergeben. Stelle kompatiblen Workflow-Code wieder her und repariere dann den ausgewählten Lauf. |
| `no_compatible_worker` | Der Task erfordert eine Kompatibilitätskennung, die kein aktiver Worker der Queue meldet. Stelle einen Worker für diese Kennung wieder bereit. |
| `no_update_capable_worker` | Ein bereiter Task trägt ein angenommenes Update, aber kein aktiver Worker für den Typ des Laufs in seiner Queue kann ihn übernehmen. `update_fleet_reason` nennt, was fehlt: `update_capability_missing` (keiner meldet `workflow_updates`), `protected_update_capability_missing` (keiner akzeptiert geschützte Update-Argumente) oder `update_not_declared` (keiner deklariert den Namen des Updates). Starte einen Worker, der den Update-Handler registriert. Server 3.71.0 und neuer melden es. |
| `workflow_build_draining` | Der Workflow-Task benötigt einen aus der Zuteilung genommenen Build. Setze den Build bei Bedarf fort und prüfe, dass ein kompatibler Worker pollt. |
| `no_eligible_workflow_worker` | Für Build und Typ des Workflow-Tasks ist kein Worker aktiv. Starte einen passenden Worker und prüfe Registrierung und Polling. |
| `workflow_definition_routing_blocked` | Für den bereiten Task gibt es keine geeignete Workflow-Definitionsroute. Prüfe die Routing-Anforderungen des Laufs und die Definitionen der Worker seiner Queue. |

Der Befund setzt aktuelle Slot-Berichte aller geeigneten Worker voraus. Bei fehlenden oder alten Angaben bleibt die Kapazität unbekannt. Prüfe serverseitige Dispatch-Grenzen in PHP Server 2.x mit `dw task-queue:describe <queue> --json`. `throttled` kennzeichnet eine erschöpfte Lease- oder Dispatch-Grenze. Native Server 3.x steuert diese Task-Arten über die Worker-Parallelität. [Queue-Zulassung](./polyglot/task-queue-admission.md)

## Waterline-Bereitstellung und Zugriff {#waterline-deployment-and-access}

### In den Server integriert {#built-in-waterline}

Server 3.52.1 und neuer enthalten Waterline. Es ist standardmäßig deaktiviert. Aktivieren Sie es mit einer einzigen Einstellung am Server:

```dotenv
DW_WATERLINE_ENABLED=true
```

Öffnen Sie `https://<server>/waterline/` und melden Sie sich mit einem Server-Token an. Setzen Sie `DW_WATERLINE_PATH`, um Waterline unter einem anderen absoluten Pfad wie `/ops/waterline` auszuliefern. Jedes veröffentlichte Server-Image enthält die Oberfläche; sie vergrößert das Binary um etwa 283 KiB.

- **Anmeldung.** Jede Person fügt ein `viewer`-, `operator`- oder `admin`-Token ein oder Runtime-Zugangsdaten mit einer dieser Rollen. Der Server tauscht sie gegen ein `HttpOnly`-Sitzungscookie und speichert das Token nie. Ein Viewer (`DW_VIEWER_TOKEN`) liest jede Seite und führt Workflow-Abfragen aus; Änderungen erfordern eine Operator- oder Adminrolle. Worker- und Metrik-Zugangsdaten können sich nicht anmelden.
- **Sitzungen** dauern höchstens `DW_WATERLINE_SESSION_TTL_SECONDS` (Standard 8 Stunden) und enden nach `DW_WATERLINE_SESSION_IDLE_SECONDS` ohne Nutzung (Standard 30 Minuten). Sie liegen in der Datenbank des Servers, daher akzeptiert jeder Knoten sie.
- **Origin.** Liefern Sie Waterline über einen eigenen Origin aus, hinter einem Proxy, der TLS terminiert und den Pfad unverändert weiterleitet. Behalten Sie `DW_WATERLINE_COOKIE_SECURE=true` bei, außer Browser erreichen Waterline auf einem Entwicklungsrechner über unverschlüsseltes HTTP.
- **Nur Englisch.** Die integrierte Oberfläche hat keine weiteren Oberflächensprachen.
- **Keine fremden Hosts.** Sie lädt nichts von einem CDN oder einem anderen Host, funktioniert daher auch in einem vom Internet getrennten Netzwerk und sendet keine Telemetrie.

Die [Server-Referenz](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#operator-ui-waterline) beschreibt das vollständige Verhalten, einschließlich Reverse Proxys und Sitzungs-API. Für den Wechsel vom Dienst-Image folgen Sie [Wechsel zum in den Server integrierten Waterline](./waterline-migration.md).

### Bestehende eingebettete Laravel-Anwendungen {#embedded-laravel}

Eine Anwendung, die die eingebettete Workflow-Bibliothek ausführt, installiert das eingefrorene Waterline-Composer-Paket daneben und führt dessen Migrationen aus. Nachdem die Anwendung [in den Dienstmodus gewechselt ist](./laravel-adoption.md), verwenden Sie stattdessen das [in den Server integrierte Waterline](#built-in-waterline). Die vollständige Installations- und Konfigurationsanleitung steht unter [durable-workflow/waterline](https://github.com/durable-workflow/waterline).

Der eingebettete Modus verwendet Datenbankverbindung, Routen-Middleware, Authentifizierungs-Gate und Workflow-Paket der Hostanwendung. Betreiben Sie Laravel-Anwendung, Warteschlangen-Worker, Scheduler, Migrationen und Waterline-Assets weiterhin als gemeinsame Bereitstellungsgrenze. Die [Waterline-Operator-API-Referenz](./waterline-operator-api.md#installation) enthält den aktuellen Composer-Befehl und den Schritt zur Veröffentlichung der Assets.

### Bedienrechte im eingebetteten Modus {#embedded-waterline-operator-permissions}

Diese optionalen Kontrollen benötigen **Waterline 2.13.0**. Behalten Sie das Anzeige-Gate `viewWaterline` des Hosts bei: Aktions-Gates gewähren keinen Lesezugriff. Standardmäßig dürfen Benutzer, die das eingebettete Waterline sehen können, dessen Bedienaktionen ausführen. Die neuen Einstellungen sind optional und erhalten ohne Konfiguration dieses Verhalten. Prüfen Sie `composer.lock`: Diese Funktions-Mindestversion aktualisiert nicht die separat gewählte Installationskombination, deren Befehle noch ein älteres Paket ohne diese Kontrollen festlegen können.

Um Bedien-Schreibzugriffe für alle Betrachter zu sperren, setzen Sie `'read_only' => true` in `config/waterline.php` oder binden `WATERLINE_READ_ONLY=true` vor dem Neuaufbau des Caches über die Host-Konfiguration ein. Anzeigen, Verlaufsexporte, Abfragen und persönliche gespeicherte Ansichten/Einstellungen behalten ihre bestehende Autorisierung. Dies stoppt keine Workflow-Worker des Hosts und ändert keine direkten SDK/Server-Rechte.

Für getrennte Benutzerrechte definieren Sie Laravel-Gates in einem Service Provider und ordnen jede einzuschränkende Aktionsgruppe zu. Die folgenden Berechtigungsnamen gehören zur Richtlinie Ihrer Anwendung:

```php
use Illuminate\Support\Facades\Gate;

Gate::define('waterline-messages', fn ($user) => $user->can('support-workflows'));
Gate::define('waterline-operations', fn ($user) => $user->can('operate-workflows'));
```

Führen Sie diese Konfiguration mit `config/waterline.php` zusammen:

```php
'authorization' => [
    'gates' => [
        'messages' => 'waterline-messages',
        'repair' => 'waterline-operations',
        'cancel' => 'waterline-operations',
        'terminate' => 'waterline-operations',
        'archive' => 'waterline-operations',
        'schedules' => 'waterline-operations',
    ],
],
```

`messages` umfasst Signale und Updates; `schedules` umfasst Pause, Fortsetzen, Auslösen, Backfill und Löschen. Jedes Gate erhält den aktuellen Host-Benutzer und optional den HTTP-Request als zweites Argument. Eine fehlende oder null-Zuordnung erhält den Standardzugriff. Ein konfiguriertes Gate muss existieren und den Benutzer autorisieren; ungültige Einstellungen verweigern die Aktion. Die üblichen Laravel-Regeln für Gäste und `Gate::before` gelten, doch globaler Nur-Lese-Modus hat selbst vor Administrator-Ausnahmen Vorrang. Kein Gate umgeht Namespace- oder Runtime-Beschränkungen.

Stellen Sie die aufgelöste Host-Konfiguration bereit und bauen Sie den Cache mit `php artisan config:cache` neu auf. Allein eine Umgebungsänderung aktualisiert keine zwischengespeicherten oder wörtlich gesetzten Werte. Installieren Sie das qualifizierte Paket und veröffentlichen Sie passende Assets nach den üblichen [Installationsschritten](./waterline-operator-api.md#installation). Verweigerte Schreibzugriffe liefern HTTP 403 mit `reason=waterline_action_forbidden` oder `reason=waterline_read_only` und einer `capability`. Die Oberfläche verbirgt nicht verfügbare Laufaktionen und erläutert deaktivierte Aktionen/Zeitplan-Steuerelemente; das Backend schützt auch alte und laufgenaue Änderungs-URLs.

Dies sind **Benutzerkontrollen des eingebetteten Hosts**. Der Servicemodus verwendet weiterhin `WATERLINE_ACCESS_MODE=read_only` und die Rechte des Upstream-Tokens statt Laravel-Gates des Hosts.

### Waterline-Dienst {#waterline-service}

:::warning Abgekündigt

Das Dienst-Image `durableworkflow/waterline` ist seit Server 3.52.1 abgekündigt. Es erhält Sicherheitskorrekturen bis 2027-06-30 und wird danach nicht mehr unterstützt. Verwenden Sie stattdessen das [in den Server integrierte Waterline](#built-in-waterline) und folgen Sie dem [Migrationsleitfaden](./waterline-migration.md), der jede `WATERLINE_*`-Einstellung zuordnet. Das eingebettete Composer-Paket ist nicht abgekündigt.

:::

Das veröffentlichte Image enthält eine eigene PHP- und Laravel-Laufzeit. Es benötigt weder PHP noch Composer oder das Workflow-Paket auf dem Containerhost und verbindet sich nie mit der Datenbank des eigenständigen Servers.

Dieses Beispiel bindet Waterline an Loopback auf Hostport `8080`, speichert seinen eigenen UI-Zustand in einem benannten Volume und verbindet es mit einem Server-Namespace:

```bash
export WATERLINE_SERVER_ENDPOINT=https://workflow.example.com
export WATERLINE_SERVER_TOKEN=replace-with-a-server-token

docker run --detach \
  --name waterline \
  --restart unless-stopped \
  --publish 127.0.0.1:8080:8080 \
  --volume waterline-data:/data \
  --env WATERLINE_SERVER_ENDPOINT \
  --env WATERLINE_SERVER_TOKEN \
  --env WATERLINE_NAMESPACE=orders \
  --env WATERLINE_ACCESS_MODE=read_only \
  --env WATERLINE_ALLOW_UNAUTHENTICATED=true \
  --env APP_URL=https://waterline.example.com \
  durableworkflow/waterline:%%artifact.waterlineVersion%%
```

Verwenden Sie das Image 2.16.0 oder neuer. Das Image 2.14.0 und das auf Docker Hub veröffentlichte, aber nie angekündigte Image 2.15.0 enthalten Symfony 7.4.21, das von CVE-2026-118514 und CVE-2026-118516 betroffen ist. Ein eingebettetes Waterline verwendet die Symfony-Pakete Ihrer Anwendung, aktualisieren Sie sie also dort.

Öffnen Sie `/waterline` über die durch `APP_URL` dargestellte URL. Das Image lauscht auf Containerport `8080`. Setzen Sie `PORT` nur, wenn Sie diesen internen Port bewusst ändern. `WATERLINE_PATH` ändert das Standard-URL-Präfix `waterline`. Das Repository veröffentlicht außerdem eine [Docker-Compose-Dienstdefinition](https://github.com/durable-workflow/waterline/blob/main/deploy/docker-compose.service.yml) mit derselben Verbindungsgrenze.

Der Dienstmodus hat zwei unabhängige Authentifizierungsebenen:

1. `WATERLINE_SERVER_TOKEN` ist das Bearer-Zugangsmerkmal, das Waterline für PHP-SDK-Aufrufe an `WATERLINE_SERVER_ENDPOINT` verwendet. Beobachtung von Workflows, Workern, Warteschlangen und Zeitplänen benötigt eine Server-Operatorrolle. Serverzustand und Operatormetriken können eine Adminrolle benötigen.
2. Browser- und Waterline-API-Zugriff bilden die äußere Zugriffsgrenze der Bereitstellung. Das eigenständige Image hat kein Laravel-Benutzerverzeichnis der Hostanwendung. `WATERLINE_ALLOW_UNAUTHENTICATED=true` gehört deshalb ausschließlich hinter einen authentifizierenden Reverse Proxy oder an eine private Schnittstelle wie die obige Loopback-Bindung. Behalten Sie `false` bei, sofern diese umgebende Authentifizierungsgrenze nicht vorhanden ist.

Setzen Sie `WATERLINE_NAMESPACE` auf den Namespace, den Operatoren prüfen möchten. Waterline sendet ihn bei jeder SDK-Anfrage. `WATERLINE_ACCESS_MODE=read_only` ist der Standard und blockiert verändernde Waterline-Aktionen. Verwenden Sie `operator` nur mit einem Servertoken, der die erforderlichen Befehle autorisiert.

Das Volume `/data` enthält Waterline-eigene gespeicherte Ansichten, Anzeigeeinstellungen und Laravel-Laufzeitzustand. Standardmäßig enthält es eine dateibasierte SQLite-Datenbank unter `/data/waterline.sqlite`. Es enthält niemals die Workflow-Historie des Servers. Verwenden Sie `DATABASE_URL` oder die üblichen Einstellungen `DB_*`, wenn Waterlines eigener Zustand in MySQL oder PostgreSQL liegen muss.

#### Zustand und Metriken {#health-and-metrics}

Verwenden Sie diese Prüfungen für unterschiedliche Fragen:

| Schnittstelle | Was sie nachweist |
| --- | --- |
| `GET /up` | Der Waterline-HTTP-Prozess ist gestartet und kann Anfragen beantworten. Die Docker-Zustandsprüfung des Images verwendet diese Route. |
| `GET /waterline/api/v2/health` | Waterline kann Namespace-bezogene Nachweise zu Serverzustand, Worker-Registrierung und Aufgabenwarteschlangen über das PHP-SDK zusammenstellen. |
| `GET /waterline/api/stats` | Dashboard-Gesamtzahlen und die von Waterline verwendete servergestützte Operatorzusammenfassung. |
| `GET /api/system/health` und `GET /api/system/operator-metrics` auf dem Server | Die nativen Serverzustands- und Operatorverträge, unabhängig von Waterline. |

Behandeln Sie `/waterline/api/stats` als Operator-JSON, nicht als Prometheus-Abfrageendpunkt. Worker-SDK-Metriken, Logs, Traces und eigene Anwendungstelemetrie stammen weiterhin aus Worker-Prozessen. Ein gesundes `/up` bei nicht verfügbarer Waterline-Zustands- oder Statistikantwort weist auf Serververbindung, Autorisierung, Namespace oder SDK-Fähigkeitsgrenze hin, nicht auf einen fehlgeschlagenen Waterline-Prozess.

#### Workflow-Sichtbarkeit und Operatoraktionen {#workflow-visibility-and-operator-actions}

Im Dienstmodus werden Listenansichten, Details ausgewählter Läufe, Historienexport, Zeitpläne, Worker-Status, Aufgabenwarteschlangennachweise, Signale, Updates, Abfragen, Reparatur, Abbruch, Terminierung und Archivierung über das PHP-SDK aus dem konfigurierten eigenständigen Server projiziert. Die Waterline-Routenstrukturen entsprechen weiterhin der [Waterline-Operator-API-Referenz](./waterline-operator-api.md). Die zugrunde liegenden Serververträge stehen weiterhin in der [Server-API-Referenz](./polyglot/server-api-reference.md).

Waterline zeigt nur den konfigurierten Namespace und die vom verbundenen Server verwalteten Läufe. Eingebettete Läufe bleiben über ihre eingebettete Waterline-Bereitstellung sichtbar, serververwaltete Läufe über die Dienstbereitstellung oder native Serverschnittstellen. Ein Wechsel des Waterline-Backends migriert oder vereinigt keine Läufe.

#### Grenzen der Fehlersuche {#troubleshooting-boundaries}

| Symptom | Zu prüfende Grenze |
| --- | --- |
| Der Container beendet sich, bevor er `/up` bereitstellt | Erforderliches `WATERLINE_SERVER_ENDPOINT`, beschreibbares `/data`, gültiges `PORT`, Datenbankeinstellungen und begrenzte Logs der Startmigration prüfen. |
| Waterline erhält `401` oder `403` aus einer servergestützten Ansicht | `WATERLINE_SERVER_TOKEN` und seine Serverrolle prüfen. Eine Ablehnung am äußeren Waterline-Zugang ist ein separates Proxy- oder `WATERLINE_ALLOW_UNAUTHENTICATED`-Problem. |
| Eine verändernde Route liefert `waterline_read_only` | Die Bereitstellung schreibgeschützt lassen oder ausdrücklich `WATERLINE_ACCESS_MODE=operator` setzen. Der Servertoken muss den Befehl weiterhin autorisieren. |
| Erwartete Workflows fehlen | `WATERLINE_NAMESPACE`, Serverendpunkt und die Laufzeit prüfen, die den Workflow-Start angenommen hat. Waterline durchsucht keine anderen Namespaces oder eingebetteten Laufzeiten. |
| `/up` besteht, aber Zustand, Statistik oder eine Ansicht meldet eine nicht verfügbare Fähigkeit | Serverendpunkt direkt über API oder CLI prüfen, dann Tokenrollen und die Verfügbarkeit der benötigten Methode im veröffentlichten Waterline-/PHP-SDK-Tupel prüfen. |
| Eine Dienstkatalogroute meldet `backend_capability_unavailable` | Der Dienstmodus spiegelt Waterlines eingebetteten Namespace-übergreifenden Dienstkatalog nicht. Verwenden Sie dafür native Dienstendpunkte und API des verbundenen Servers. |
| Eine eigene Metrik fehlt in Waterline | Den Metrikexporter des Workers prüfen. Waterline meldet dauerhafte Operatorfakten, keine beliebigen Prozessmetriken. |

### Umgebungsbanner {#waterline-environment-banner}

Kennzeichnen Sie Produktions- und Nichtproduktions-Tabs mit dem Waterline-Umgebungsbanner. Das in den Server integrierte Waterline liest `DW_WATERLINE_ENV_NAME` und `DW_WATERLINE_ENV_COLOR`; die Farbe ist dort ein Name: `blue`, `green`, `orange`, `purple`, `red`, `yellow` oder `neutral`. Der [Migrationsleitfaden](./waterline-migration.md#environment-badge-colors) ordnet die Hexwerte unten diesen Namen zu.

Diese Variablen funktionieren in eingebettetem Laravel und im eigenständigen Dienst-Image:

```dotenv
WATERLINE_ENV_NAME=production
WATERLINE_ENV_COLOR="#dc3545"
```

`WATERLINE_ENV_COLOR` wählt aus einer festen CSP-kompatiblen Palette:

| Akzeptierter Wert | Bannerfarbe |
| --- | --- |
| `#0d6efd` oder `#2563eb` | Blau |
| `#198754` oder `#28a745` | Grün |
| `#6f42c1` oder `#7746ec` | Violett |
| `#dc3545` | Rot |
| `#fd7e14` | Orange |
| `#ffc107` | Gelb |

Andere Werte erscheinen neutral grau, auch gültige Hexfarben wie `#ff0000`. Verwenden Sie einen Tabellenwert für die gewünschte Farbe.

In eingebettetem Laravel sind die aufgelösten Schlüssel `env_name` und `env_color` in `config/waterline.php` maßgeblich. Eine veröffentlichte Konfiguration kann umgebungsbasierte Werte überschreiben. Erstellen Sie nach Änderungen den Konfigurationscache der Anwendung im normalen Deployment neu:

```bash
php artisan config:cache
```

Wenn das Banner von `.env` abweicht, prüfen Sie die aufgelöste Waterline-Konfiguration. Der Cache bleibt bis zur Neuerstellung wirksam. Aktualisieren Sie im eigenständigen Service-Modus die Waterline-Deployment-Umgebung und erstellen oder deployen Sie den Waterline-Container neu, damit er die Werte lädt. Dies sind Waterline-Anzeigeeinstellungen; wenden Sie sie auf den oben beschriebenen Waterline-Service an.

## Listen- und Detail-API {#list-and-detail-api}

Waterlines Listenansichten (`/waterline/api/flows/{bucket}`) und der Detailendpunkt für ausgewählte Läufe (`/waterline/api/flows/{id}`) liefern typisierte JSON-Verträge, die Sie direkt aus eigenen Dashboards oder Skripten nutzen können. Die [Waterline-Operator-API-Referenz](./waterline-operator-api.md) dokumentiert Endpunktliste, Feldfamilien ausgewählter Läufe, Historienexport, Handlungsmöglichkeiten, Zeitpläne, gespeicherte Ansichten, Einstellungen und den Operatoraktionsvertrag.

### Vertrag über Handlungsmöglichkeiten {#actionability-contract}

Waterline versieht Listenzeilen, Detailantworten ausgewählter Läufe und Historienexporte mit einem versionierten Vertrag über Handlungsmöglichkeiten. Verbraucher sollten `actionability_contract.schema = waterline.actionability` und `actionability_contract.version = 1` als Vertragskennung für die folgenden Felder behandeln.

`actionability` auf Laufebene beantwortet, ob der ausgewählte Lauf repariert werden kann:

| Feld | Bedeutung |
| --- | --- |
| `repair_state` | Einer der Werte `repairable`, `blocked`, `not_needed` oder `unknown`. |
| `repairable` | Boolesche Kurzform für `repair_state = repairable`. |
| `blocked_reason` | Stabiler Ursachencode bei `repair_state = blocked`. |
| `status_bucket` | Die Waterline-Kategorie, die die Entscheidung auf Laufebene bestimmt hat. |
| `closed_reason` | Dauerhafter Abschlussgrund bei geschlossenem Lauf. |
| `task_problem` | Ob Waterline ein Problem auf Aufgabenebene im Lauf erkannt hat. |
| `diagnostic_only_evidence` | Wahr, wenn mindestens eine untergeordnete Nachweiszeile informativ, aber keine Quelle für eine Wiederaufnahme ist. |

Nachweiszeilen unter `activities`, `waits`, `timers`, `exceptions`, `logs` und Zeitleisten-/Exporteinträgen können ebenfalls einen eigenen Block `actionability` enthalten:

| Feld | Bedeutung |
| --- | --- |
| `state` | `actionable`, wenn die Zeile eine gültige Reparaturquelle ist, sonst `diagnostic_only`. |
| `repair_source` | Nur bei Zeilen wahr, die auf einer maßgeblichen reparierbaren Quelle beruhen. |
| `diagnostic_only` | Wahr, wenn die Zeile nicht als Wiederaufnahmequelle verwendet werden darf. |
| `history_authority` | Maßgebliche Quelle, etwa `typed_history`, `mutable_open_fallback`, `failure_row_fallback` oder `unsupported_terminal_without_history`. |
| `history_unsupported_reason` | Stabiler Ursachencode für nicht unterstützte Fallback-Historie. |

Automatisierung sollte Reparatur-, Wiederaufnahme- und Replay-Aktionen anhand von `actionability.repair_state`, `actionability.repairable` und zeilenbezogenem `actionability.repair_source` freigeben. Eine Zeile mit `diagnostic_only = true` ist niemals eine dauerhafte Wiederaufnahmequelle, selbst wenn sie nützliche Fehler- oder Fallback-Metadaten enthält. Zeilen mit `history_authority = unsupported_terminal_without_history` sind ausschließlich diagnostische Nachweise: Sie erklären die Blockierung eines Laufes, belegen aber nicht genügend typisierte Historie für den sicheren Neuaufbau des Fortschritts.

## Control-Plane-Aktionen aus Waterline {#control-plane-actions-from-waterline}

Operatoren können Workflows direkt aus der Detailansicht abbrechen, terminieren, reparieren und archivieren. Jede Aktion entspricht einem `POST` auf dieselbe Lauf-ID und liefert entweder `200` mit dem resultierenden Zustand oder `409`, wenn sie für den aktuellen Laufzustand ungültig ist.

Das in den Server integrierte Waterline sendet jeden Befehl mit der angemeldeten Sitzung an den Server. Die Rolle der Sitzung bestimmt, welche Befehle angeboten werden, und der Server prüft jede Anfrage.

Im Dienst-Image leitet Waterline unterstützte Befehle über das PHP-SDK weiter. Mutationen erfordern sowohl `WATERLINE_ACCESS_MODE=operator` als auch Serverzugangsdaten mit Berechtigung für den Befehl. Ist Waterline nicht bereitgestellt, können Operatoren immer direkt Server-API oder CLI verwenden.

Kunden konfigurieren für die verwaltete Oberfläche keine Waterline-zu-Server-Zugangsdaten.

## Verwandte Leitfäden {#related-guides}

- [Wechsel zum in den Server integrierten Waterline](./waterline-migration.md) ersetzt das abgekündigte Dienst-Image.
- [Ausführungsgarantien und Idempotenz](./constraints/execution-guarantees.md) erklärt den Vertrag für Replay, Wiederholung, Lease-Ablauf und dauerhafte Ergebnisse, der Operatornachweise prägt.
- [Betriebsgrenzen für Operatoren](./operator-operating-envelope.md) verbindet Erwartungen an Zustand, Warteschlangen, Neuaufbau, Export, Archivierung und Topologie in einem Operatorvertrag.
- [Fehler und Wiederherstellung](./failures-and-recovery.md) erklärt erschöpfte Wiederholungen, nicht wiederholbare Fehler, Timeouts und Reparaturverhalten hinter den Dashboard-Fakten.
- [KI-gestützte Entwicklung](./ai-assisted-development.md) benennt die Server-, Waterline-, CLI- und LLM-lesbaren Verträge, die Agenten zur Diagnose des Workflow-Zustands verwenden sollten.
