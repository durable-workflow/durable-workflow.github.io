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
  - Reparaturzustand
---

# Überwachung {#monitoring}

[Waterline](#built-in-waterline) ist die Webseite des Servers für den Zustand Ihrer Workflows. Es gehört zum Server, und Sie schalten es mit `DW_WATERLINE_ENABLED=true` ein. Die [CLI](./polyglot/cli.mdx) und die [Server-API](./polyglot/server-api-reference.md) zeigen dieselben Fakten, auch wenn Waterline ausgeschaltet ist.

Durable Workflow hat zwei Beobachtbarkeitsebenen:

| Ebene | Maßgebliche Quelle | Typische Fragen |
| --- | --- | --- |
| Dauerhafter Zustand | API des Servers, Waterline und der Historienexport | Wurde der Workflow gestartet? Welcher Lauf ist aktuell? Welches Signal, Update, welcher Timer, welche Aktivität, Wiederholung oder welcher Fehler wurde gespeichert? Welche Operatoraktion ist jetzt sicher? |
| Worker-/Laufzeittelemetrie | Logs der Warteschlangen-Worker, SDK-Metrikrekorder, Prometheus-/OpenMetrics-Endpunkte und Anwendungstraces | Pollen die Worker? Wie lange dauern Aufgaben? Ist ein Exporter konfiguriert? Haben eigene Anwendungsmetriken den Worker-Prozess verlassen? |

Waterline ersetzt bewusst keine Worker-Metriken. Wurde eine eigene Metrik im Aktivitäts- oder Worker-Code aufgezeichnet, fragen Sie den Telemetrieendpunkt des Workers ab. Verwenden Sie Waterline, um dieses Laufzeitsignal mit dauerhafter Workflow-Historie und aktuellem Laufzustand zu korrelieren.

Die Einrichtung von Workern und Clients bleibt ebenfalls von der Operatoroberfläche getrennt. Verwenden Sie beim Verbinden von Anwendungsclients und Workern mit der Namespace-verantwortlichen Laufzeit neben den Sprachleitfäden die [Go-SDK-API-Referenz](https://pkg.go.dev/go.durable-workflow.com/sdk), die generierte [PHP-SDK-API-Referenz](https://php.durable-workflow.com/api/), [Python-SDK-API-Referenz](https://python.durable-workflow.com/), [Rust-SDK-API-Referenz](https://rust.durable-workflow.com/) oder [TypeScript-SDK-API-Referenz](https://typescript.durable-workflow.com/).

Zeigt Worker-Telemetrie wiederholte Übernahmen, Rennen um verspätete Abschlüsse oder feststeckende Leases, lesen Sie zusätzlich [Ausführungsgarantien und Idempotenz](./constraints/execution-guarantees.md). Dieser Vertrag trennt Unsicherheit des At-least-once-Transports von doppelten dauerhaften Ergebnissen, damit scheinbar doppelte Nachweise nicht zu falschen Betriebsentscheidungen führen.

Das Go SDK meldet dieselben gemeinsamen Client- und Worker-Instrumente an einen `metrics.Recorder`, und sein separates Modul `otel` bildet sie auf einen OpenTelemetry-Meter ab. Siehe [Go-Metriken und -Logging](https://go.durable-workflow.com/sdk/metrics/#Recorder).

Das Rust SDK bietet austauschbare Recorder und den optionalen Adapter `metrics-prometheus`. Standard ist no-op; Scrape-Endpunkt und Exporter-Lebenszyklus gehören der Anwendung. Siehe [Rust-Einrichtung und veröffentlichtes Beispiel](https://rust.durable-workflow.com/durable_workflow/guide/observing/index.html#metrics) für genaue Namen, begrenzte Tags und Beobachtungsgrenzen.

## OpenTelemetry-Tracing {#opentelemetry-tracing}

Verbinden Sie Anwendungsanfragen, Workflow-Tasks und Aktivitätsversuche über Prozessgrenzen hinweg mit optionalem OpenTelemetry-Tracing. Wählen Sie die Einrichtung für die Runtime, die Ihre Runs verwaltet.

### Tracing einrichten {#set-up-tracing}

Konfigurieren Sie Provider, Sampling, Propagatoren und begrenzten Export, bevor Sie SDK-Telemetrie aktivieren. Nutzen Sie den [Go-Tracing-Leitfaden](https://go.durable-workflow.com/sdk/otel/), den [PHP-Leitfaden](https://php.durable-workflow.com/operate/tracing/), den [Python-Leitfaden](https://python.durable-workflow.com/telemetry/) oder die [Rust-API](https://rust.durable-workflow.com/durable_workflow/telemetry/) auf Englisch.

| Runtime | Propagationsgrenze |
| --- | --- |
| Server | Mit [`DW_OBSERVABILITY_CONTEXT_ENABLED=true`](./polyglot/server-config-reference.md#native-server-3x) übernimmt der Server den W3C-`traceparent` eines Aufrufers beim Start, Signal, Update und Abbruch eines Workflows und liefert ihn bei Workflow- und Activity-Polls aus, die ihn anfordern. Er kündigt `observability_context` in den Worker-Fähigkeiten von `GET /api/cluster/info` an. Er speichert weder `tracestate` noch Baggage und kündigt die Fähigkeit nicht an, wenn die Authentifizierung ausgeschaltet ist. |
| Go SDK | Opt-in-Spans für Tasks und Versuche über den Tracing-Interceptor des Moduls `otel`. Der Client leitet einen ausdrücklich übergebenen W3C-Trace-Parent weiter (`tracecontext.WithTraceParent`), Aktivitäts- und Workflow-Logs tragen die Trace-IDs des Laufs, und der experimentelle Hook `worker.Config.StartWorkflowTrace` übergibt den Trace-Kontext jeder Workflow-Übernahme an den Tracer der Anwendung. |
| PHP-, Python- und Rust-SDKs | Optionale Task-/Versuchs-Spans und begrenzter Log-Kontext. Dauerhafte Aufruferpropagation erfordert die exakt angekündigte Server-Fähigkeit. Fehlt sie oder ist sie fehlerhaft, entstehen unabhängige Task-Traces. |

Trace-, Run-, Activity-, Versuchs- und Anfrage-IDs bleiben getrennt. Baggage ist auf eine standardmäßig leere Positivliste beschränkt; Links enthalten kein Baggage. Provider und Exporter gehören der Anwendung. Abrupte Beendigung kann Telemetrie verlieren; Replay garantiert keinen genau einmaligen Export. Für Geschäftsergebnisse gilt die dauerhafte History.

## Waterline-Ansichten {#waterline-views}

### Dashboard-Ansicht {#dashboard-view}

![Waterline-Dashboard](https://raw.githubusercontent.com/durable-workflow/waterline/refs/heads/main/docs/screenshots/dashboard.png)

Das Dashboard zeigt Gesamtzahlen, Zähler jüngster Läufe und flottenweite Metriken. So erkennen Sie auf einen Blick, ob Arbeit fließt, stockt oder fehlschlägt.

### Workflow-Ansicht {#workflow-view}

![Waterline-Workflow-Details](https://raw.githubusercontent.com/durable-workflow/waterline/refs/heads/main/docs/screenshots/workflow-detail.png)

Die Workflow-Detailansicht zeigt die dauerhafte Zeitleiste eines Laufes: Aktivitäten, Signale, Timer und untergeordnete Workflows in ihrer Reihenfolge, jeweils mit Eingaben, Ausgaben und Zeitangaben.

## Hängende Läufe {#stuck-runs}

Jeder offene Lauf hat einen `liveness_state`, der angibt, worauf er wartet, und einen Satz in `liveness_reason`. Beide erscheinen in der Laufdetailansicht, in Listenzeilen und in Verlaufsexporten.

| Zustand | Bedeutung |
| --- | --- |
| `workflow_task_ready`, `activity_task_ready`, `timer_task_ready` | Ein Task ist für einen Worker bereit. |
| `workflow_task_leased`, `activity_task_leased`, `timer_task_leased` | Ein Worker hält den Task. |
| `workflow_task_claim_failed`, `activity_task_claim_failed`, `timer_task_claim_failed` | Der Server [konnte den Task keinem Worker geben](#hand-out-failed). |
| `workflow_task_waiting_for_compatible_worker`, `activity_task_waiting_for_compatible_worker`, `timer_task_waiting_for_compatible_worker` | Kein registrierter Worker ist mit dem Lauf kompatibel. |
| `timer_scheduled` | Wartet auf einen Timer. |
| `waiting_for_signal`, `waiting_for_condition`, `waiting_for_child` | Wartet auf ein Signal, eine Bedingungsänderung oder einen Child-Workflow. |
| `waiting_for_unknown` | Der Server kennt nichts, was noch offen ist, zum Beispiel weil ein TypeScript-Workflow auf ein eigenes Promise wartet. Ein Signal oder ein Update setzt den Lauf fort. |
| `activity_running_without_task` | Eine Aktivität läuft ohne offenen Task. Die Reparatur wartet, damit die Arbeit nicht doppelt läuft. |
| `workflow_replay_blocked` | Der Code des Workflows passt nicht zum Lauf: Er [kann die Historie nicht wiedergeben](./features/versioning.md#blocked-run), oder er [verlangt etwas Ungültiges](#invalid-step). Der Server versucht es von selbst erneut. |
| `repair_needed` | Der Lauf hat keinen vertrauenswürdigen Weg zum Fortfahren, etwa nach einem abgelaufenen Lease, einer fehlgeschlagenen Zustellung oder einem fehlenden Task. Dazu gehören auch Workflow-Tasks, die Worker immer wieder fehlschlagen lassen. |
| `closed` | Der Lauf ist geschlossen. |

### Ein Task, den der Server nicht ausgeben kann {#hand-out-failed}

Lässt sich etwas nicht lesen, das für einen Workflow gespeichert ist, kann der Server
dessen Task keinem Worker geben. Die anderen Workflows laufen weiter. Der Server versucht
es mit dem Task von selbst wieder, höchstens fünf Minuten nach dem letzten Mal.
`dw workflow:describe <workflow-id>` und Waterline sagen, was nicht stimmt und wann der nächste
Versuch ist.

**Was zu tun ist:** Bleibt es dabei, beenden Sie den Workflow mit
`dw workflow:terminate <workflow-id>`.

In der Server-API steht dasselbe in `task_attention` des Laufs, mit dem `reason`
`task_hand_out_failed`. Läufe, deren Code nicht passt, haben dort
`workflow_replay_blocked`, und Läufe, deren Worker den Task immer wieder verlieren,
`workflow_task_lease_lost`. `GET /api/workflows?task_attention=true` listet sie alle auf.

### Ein Workflow, dessen Code etwas Ungültiges verlangt {#invalid-step}

Zum Beispiel eine Aktivität mit einem Zeitlimit von 0 oder ein Text in einem Suchattribut vom
Typ `int`. Keine Wiederholung macht einen solchen Schritt gültig. Der Workflow schlägt nicht
fehl: Er bleibt stehen und sagt, welches Feld falsch ist und warum.
`dw workflow:describe <workflow-id>` und Waterline zeigen es, und in der Server-API steht es als
`message` in `task_attention`:

> The run_timeout_seconds of the child workflow "shipping.parcel" must be a whole number of at least 1. It is 0.

**Was zu tun ist:** Korrigieren Sie den Code und stellen Sie ihn bereit. Der Workflow geht dort
weiter, wo er ist. Der Server versucht es von selbst wieder, höchstens fünf Minuten nach dem
letzten Mal. Sofort geht es mit `dw workflow:repair <workflow-id>`. Lokale Aktivitäten, die vor
dem ungültigen Schritt fertig waren, laufen nicht noch einmal.

Dasselbe sehen Sie in zwei weiteren Fällen:

- **Ein Worker kann einen aufgezeichneten Wert nicht lesen,** zum Beispiel ein Signal, dessen Typ
  sich geändert hat.
- **Derselbe Task ist fünfmal hintereinander fehlgeschlagen,** egal mit welchem Fehler. Vielleicht hat
  das SDK einen ungültigen Schritt selbst abgelehnt, oder ein Dienst ist nicht erreichbar, den der
  Workflow braucht.

**Ein Name darf nicht mit einem Leerzeichen beginnen oder enden.** Das gilt für Aktivitätstypen,
Typen von Kind-Workflows, Bedingungsschlüssel, Änderungs-IDs wie `patched("fix ")`, die Namen
einer Service-Operation sowie den Namen und die IDs eines Signals an einen anderen Workflow.

### Filter für Task-Probleme {#task-problem-filter}

Läufe mit Problemen bei Workflow-Tasks haben `task_problem = true`. Filtern Sie Lauflisten nach `task_problem` (Task Problem in Waterline). `task_problem_badge.code` nennt die Art:

- `replay_blocked` (Task Failure): Der Code des Workflows passt nicht zum Lauf.
- `active` (Task Problem): Workflow-Task-Arbeit fehlt, wird wiederholt oder kann gerade nicht zugestellt werden.
- `history` (Task History): Der Lauf brauchte früher eine Workflow-Task-Reparatur oder eine Wiederherstellung der Wiedergabe.

### Metriken und Health {#stuck-run-metrics}

`dw system:operator-metrics` zählt die offenen Läufe in jedem Problemzustand. Geschlossene Läufe werden nicht gezählt.

| Feld | Bedeutung |
| --- | --- |
| `operator_metrics.runs.replay_blocked` | Offene Läufe in `workflow_replay_blocked`. |
| `operator_metrics.runs.oldest_replay_blocked_at`, `operator_metrics.runs.max_replay_blocked_age_ms` | Seit wann der am längsten blockierte Lauf blockiert ist und wie lange schon. |
| `operator_metrics.runs.repair_needed`, `operator_metrics.runs.oldest_repair_needed_at`, `operator_metrics.runs.max_repair_needed_age_ms` | Dasselbe für `repair_needed`. |

Die beratende Health-Prüfung `replay_blocked_runs` (Kategorie `correctness`) meldet `warning`, solange ein offener Lauf wiedergabeblockiert ist.

### Fehlgeschlagene Workflow-Tasks im Server {#server-workflow-task-failures}

Der Server meldet fehlgeschlagene Workflow-Tasks in `GET /api/system/metrics` unter `metrics.dw_workflow_task_consecutive_failures`:

- `max_consecutive_failures`: die höchste Versuchsanzahl unter den fehlgeschlagenen Workflow-Tasks im Namespace. Der erste Fehlschlag zählt als eins.
- `failed_task_count`: wie viele Workflow-Tasks fehlgeschlagen sind.
- `by_workflow_type`: bis zu 20 Workflow-Typen, der höchste `max_consecutive_failures` zuerst, jeweils mit eigenem `max_consecutive_failures` und `failed_task_count`. `suppressed_workflow_type_count` und `suppressed_failed_task_count` decken den Rest ab.

Alarmieren Sie, wenn `max_consecutive_failures` weiter steigt: Dann schlägt ein Workflow-Task auf Workern immer wieder fehl, statt abzuschließen.

### Reparatur {#repair}

- `workflow_replay_blocked`: Stellen Sie Workflow-Code bereit, der den aufgezeichneten Verlauf wiedergeben kann (siehe [Versionierung](./features/versioning.md)), oder korrigieren Sie den [ungültigen Schritt](#invalid-step), und der Lauf geht von selbst weiter. Eine Reparatur versucht es sofort.
- `repair_needed`: Reparieren Sie den Lauf oder überlassen Sie es dem Reparaturdurchlauf (`dw system:repair-pass`). Der Server akzeptiert auch `POST /api/workflows/{workflowId}/runs/{runId}/repair`.

Was die Reparatur tut, beschreibt [Fehler und Wiederherstellung](./failures-and-recovery.md).

### Debug-Befunde für Läufe auf dem nativen Server {#native-run-debug-findings}

Öffnen Sie den betroffenen Lauf in Waterline und ermitteln Sie im Verlauf das letzte aufgezeichnete Ereignis. Untersuchen Sie denselben Lauf mit `dw debug workflow <workflow-id> --run-id <run-id> --output=json`. Wählen Sie seinen Namespace in der CLI. `execution.liveness_state` zeigt reguläre Wartezustände. `findings` erläutert Zustellungs- oder Wiederherstellungsprobleme. Die Debug-Ausgabe erfasst eine begrenzte Auswahl ausstehender Arbeit.

| `diagnostic_status` | Was zu prüfen ist |
| --- | --- |
| `waiting` | Sehen Sie sich den aktuellen Wartezustand und sein nächstes geplantes Ereignis an. Ein Lauf, der auf ein Signal oder einen Timer wartet, kann bis zum erwarteten Auslöser stillstehen. |
| `pending_work` | Prüfen Sie bereite und geleaste Tasks sowie deren Queues. Anhand der Befunde erkennen Sie, ob Worker, Routing oder Kapazität das Problem sind. |
| `queue_backlog` | Prüfen Sie das Alter des Queue-Rückstands und den Zustand der Worker. Der Rückstand allein erklärt nicht, warum dieser Lauf stillsteht. |
| `needs_attention` | Prüfen Sie den Befund und den letzten Fehler, bevor Sie eine Reparatur versuchen. |
| `running`, `terminal` | Der Verlauf zeigt den letzten Fortschritt oder das Endergebnis. |

| Befund | Bedeutung und nächster Schritt |
| --- | --- |
| `no_active_pollers` | Arbeit steht aus, aber auf der Queue des Laufs sind keine Poller aktiv. Prüfen Sie Namespace und Queue und starten Sie den zuständigen Worker. |
| `pending_workflow_type_unsupported` | Der ausstehende Workflow-Typ fehlt in den Registrierungen aktiver Poller. Prüfen Sie die genaue Schreibweise einschließlich Groß- und Kleinschreibung und registrieren Sie einen passenden Worker für die gemeldete Queue. |
| `pending_activity_queue_without_active_pollers` | Auf der eigenen Queue der Activity sind keine Poller aktiv. Starten Sie dort einen Activity-Worker. |
| `pending_activity_type_unsupported` | Die aktiven Poller der Activity-Queue melden andere Typen. Registrieren Sie den gemeldeten Activity-Typ auf dieser Queue. |
| `eligible_worker_slots_busy` | Alle geeigneten Worker melden in aktuellen Berichten null freie Slots für diese Task-Art. Öffnen Sie in Waterline die vollständigen Details und die Laufdiagnose oder prüfen Sie Queue, Typ und Worker-Anzahl im CLI-Befund. Prüfen Sie laufende Arbeit und starten Sie bei anhaltendem Rückstand einen kompatiblen Worker. |
| `expired_leases` | Auf der Queue gibt es abgelaufene Leases. Prüfen Sie vor der Reparatur den Worker-Zustand sowie Leases und Fehler der betroffenen Tasks. |
| `task_problem` | Der Lauf hat ein aktives Workflow-Task-Problem. Untersuchen Sie den ausstehenden Task und seine letzten Fehler. |
| `task_recovery_history` | Die Wiederherstellung eines früheren Workflow-Task-Problems ist aufgezeichnet. Prüfen Sie damit die frühere Unterbrechung und kontrollieren Sie den aktuellen Zustand. |
| `repair_attention` | Der Lauf braucht eine Reparatur. Prüfen Sie fehlende oder fehlgeschlagene Arbeit und folgen Sie dem obigen Reparaturverfahren. |
| `workflow_replay_blocked` | Der Code des Workflows kann den Verlauf nicht wiedergeben, oder er verlangt [etwas Ungültiges](#invalid-step). Stellen Sie passenden Code bereit. Der Lauf geht dann von selbst weiter. |
| `no_compatible_worker` | Der Task erfordert eine Kompatibilitätskennung, die kein aktiver Worker der Queue meldet. Stellen Sie einen Worker für diese Kennung wieder bereit. |
| `no_update_capable_worker` | Ein bereiter Task trägt ein angenommenes Update, aber kein aktiver Worker für den Typ des Laufs in seiner Queue kann ihn übernehmen. `update_fleet_reason` nennt, was fehlt: `update_capability_missing` (keiner meldet `workflow_updates`), `protected_update_capability_missing` (keiner akzeptiert geschützte Update-Argumente) oder `update_not_declared` (keiner deklariert den Namen des Updates). Starten Sie einen Worker, der den Update-Handler registriert. |
| `workflow_build_draining` | Der Workflow-Task benötigt einen aus der Zuteilung genommenen Build. Setzen Sie den Build bei Bedarf fort und prüfen Sie, dass ein kompatibler Worker pollt. |
| `no_eligible_workflow_worker` | Für Build und Typ des Workflow-Tasks ist kein Worker aktiv. Starten Sie einen passenden Worker und prüfen Sie Registrierung und Polling. |
| `workflow_definition_routing_blocked` | Für den bereiten Task gibt es keine geeignete Workflow-Definitionsroute. Prüfen Sie die Routing-Anforderungen des Laufs und die Definitionen der Worker seiner Queue. |

Der Befund zu belegten Slots setzt einen aktuellen Slot-Bericht jedes geeigneten Workers voraus. Fehlt ein Bericht oder ist er veraltet, bleibt die Kapazität unbekannt. Siehe [Queue-Zulassung](./polyglot/task-queue-admission.md).

## Waterline-Bereitstellung und Zugriff {#waterline-deployment-and-access}

### In den Server integriert {#built-in-waterline}

Waterline ist Teil des Servers und standardmäßig deaktiviert. Aktivieren Sie es mit einer einzigen Einstellung:

```dotenv
DW_WATERLINE_ENABLED=true
```

Öffnen Sie `https://<server>/waterline/` und melden Sie sich mit einem Server-Token an. Setzen Sie `DW_WATERLINE_PATH`, um Waterline unter einem anderen absoluten Pfad wie `/ops/waterline` auszuliefern. Jedes veröffentlichte Server-Image enthält die Oberfläche; sie vergrößert das Binary um etwa 283 KiB.

- **Anmeldung.** Jede Person fügt ein `viewer`-, `operator`- oder `admin`-Token ein oder Runtime-Zugangsdaten mit einer dieser Rollen. Der Server tauscht sie gegen ein `HttpOnly`-Sitzungscookie und speichert das Token nie. Ein Viewer (`DW_VIEWER_TOKEN`) liest jede Seite und führt Workflow-Abfragen aus; Änderungen erfordern eine Operator- oder Adminrolle. Worker- und Metrik-Zugangsdaten können sich nicht anmelden.
- **Sitzungen** dauern höchstens `DW_WATERLINE_SESSION_TTL_SECONDS` (Standard 8 Stunden) und enden nach `DW_WATERLINE_SESSION_IDLE_SECONDS` ohne Nutzung (Standard 30 Minuten). Sie liegen in der Datenbank des Servers, daher akzeptiert jeder Knoten sie.
- **Origin.** Liefern Sie Waterline über einen eigenen Origin aus, hinter einem Proxy, der TLS terminiert und den Pfad unverändert weiterleitet. Unter `http://localhost` funktioniert es ohne HTTPS.
- **Nur Englisch.** Die integrierte Oberfläche hat keine weiteren Oberflächensprachen.
- **Keine fremden Hosts.** Sie lädt nichts von einem CDN oder einem anderen Host, funktioniert daher auch in einem vom Internet getrennten Netzwerk und sendet keine Telemetrie.

Die [Server-Referenz](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#operator-ui-waterline) beschreibt das vollständige Verhalten, einschließlich Reverse Proxys und Sitzungs-API.

### Umgebungsbanner {#waterline-environment-banner}

Geben Sie der Produktion eine eigene Farbe, damit niemand sie für ein Testsystem hält:

```dotenv
DW_WATERLINE_ENV_NAME=production
DW_WATERLINE_ENV_COLOR=red
```

Die Farbe ist `blue`, `green`, `orange`, `purple`, `red`, `yellow` oder `neutral`.

### Vom Waterline-Image umsteigen {#from-the-image}

`durableworkflow/waterline` ist ein eigener Container aus der Zeit, bevor
Waterline Teil des Servers war. Er erhält bis zum 30. Juni 2027
Sicherheitskorrekturen. Während der Umstellung können beide nebeneinander
laufen:

1. Setzen Sie `DW_WATERLINE_ENABLED=true` auf dem Server.
2. Geben Sie allen ein eigenes Token anstelle des gemeinsamen
   `WATERLINE_SERVER_TOKEN`: `DW_VIEWER_TOKEN` zum Ansehen, `DW_OPERATOR_TOKEN`
   zum Ändern. Ohne Token kommt niemand hinein.
3. Leiten Sie den bekannten Hostnamen auf den Server um. Der Proxy darf
   `/waterline` nicht aus dem Pfad entfernen.
4. Stoppen Sie den Container, und löschen Sie seine Datenbank und seine
   `WATERLINE_*`-Einstellungen.

Diese Einstellungen haben einen neuen Namen. Alle anderen entfallen:

| Image | Server |
| --- | --- |
| `WATERLINE_PATH=waterline` | `DW_WATERLINE_PATH=/waterline`, mit dem Schrägstrich |
| `WATERLINE_ENV_NAME` | `DW_WATERLINE_ENV_NAME` |
| `WATERLINE_ENV_COLOR` | `DW_WATERLINE_ENV_COLOR`, mit einem Namen aus der Liste oben, nicht mit einer Zahl wie `#dc3545` |
| `WATERLINE_WORKER_STALE_AFTER_SECONDS` | `DW_WORKER_STALE_AFTER_SECONDS` |

Gespeicherte Ansichten werden nicht übernommen. Die Adresse einer Liste enthält
jetzt ihre Filter, setzen Sie also ein Lesezeichen darauf. Skripte, die
`/waterline/api/` lesen, verwenden stattdessen die [API des
Servers](./polyglot/server-api-reference.md#waterline) mit einem Token.

Wenn Ihre Laravel-Anwendung das Waterline-Paket enthält, ändert sich für Sie
nichts.

## Control-Plane-Aktionen aus Waterline {#control-plane-actions-from-waterline}

Operatoren können Workflows direkt aus der Detailansicht abbrechen, terminieren, reparieren und archivieren. Passt eine Aktion nicht zum aktuellen Zustand des Laufs, lehnt der Server sie mit `409` ab.

Das in den Server integrierte Waterline sendet jeden Befehl mit der angemeldeten Sitzung an den Server. Die Rolle der Sitzung bestimmt, welche Befehle angeboten werden, und der Server prüft jede Anfrage.

[Was Waterline verwendet](./polyglot/server-api-reference.md#waterline) nennt die Route hinter jeder Seite.

## Verwandte Leitfäden {#related-guides}

- [Ausführungsgarantien und Idempotenz](./constraints/execution-guarantees.md) erklärt den Vertrag für Replay, Wiederholung, Lease-Ablauf und dauerhafte Ergebnisse, der Operatornachweise prägt.
- [Fehler und Wiederherstellung](./failures-and-recovery.md) erklärt erschöpfte Wiederholungen, nicht wiederholbare Fehler, Timeouts und Reparaturverhalten hinter den Dashboard-Fakten.
- [Durable Workflow mit einem Coding-Agenten verwenden](./agent-operating-loop.md) zeigt
  die Befehle, mit denen ein Agent herausfindet, warum ein Workflow festhängt.
