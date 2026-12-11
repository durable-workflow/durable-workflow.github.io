---
sidebar_position: 19
title: Zeitlimits
description: Workflow- und Aktivitätszeitlimits konfigurieren sowie Fristen, Wiederholungen und Aufräumgrenzen verstehen.
---

# Zeitlimits {#timeouts}

:::caution Eingebettete Laravel-Bibliothek

Diese Seite beschreibt die eingebettete Laravel-Bibliothek (`durable-workflow/workflow`). Sie ist eingefroren: Sie erhält Sicherheitskorrekturen, aber keine neuen Funktionen. Neue Projekte verwenden den Dienstmodus; siehe [Eine Laravel-Anwendung in den Dienstmodus überführen](/docs/laravel-adoption/).

:::

Zeitlimits auf Workflow-Ebene begrenzen die zulässige Laufzeit. Es gibt zwei Geltungsbereiche:

- **Gesamtausführungszeitlimit**: begrenzt die verstrichene Gesamtzeit über alle Läufe einer Workflow-Instanz einschließlich Continue-as-new. Die Frist wird beim ersten Start einmal berechnet und unverändert weitergegeben.
- **Laufzeitlimit**: begrenzt einen einzelnen Lauf. Die Frist wird bei jedem neuen Lauf, auch nach Continue-as-new, neu berechnet.

Beide sind optional und können kombiniert werden.

## Konfiguration {#configuration}

Zeitlimits werden beim Workflow-Start über `StartOptions` konfiguriert:

```php
use Workflow\V2\StartOptions;
use Workflow\V2\WorkflowStub;

$workflow = WorkflowStub::make(MyWorkflow::class, 'order-123');

$workflow->start(
    $orderId,
    StartOptions::rejectDuplicate()
        ->withExecutionTimeout(7200)   // 2 hours across all runs
        ->withRunTimeout(3600),        // 1 hour per run
);
```

### Gesamtausführungszeitlimit {#execution-timeout}

Das Gesamtausführungszeitlimit umfasst die gesamte Workflow-Instanz. Bei Continue-as-new bleibt die Frist über alle Läufe der Kette unverändert.

```php
StartOptions::rejectDuplicate()->withExecutionTimeout(86400); // 24 hours
```

Der Zeitlimitwert wird im Modell `WorkflowInstance` gespeichert, die berechnete Frist auf jedem `WorkflowRun` festgehalten.

### Zeitlimit eines Laufs {#run-timeout}

Das Laufzeitlimit gilt für einen einzelnen Lauf. Nach Continue-as-new erhält der neue Lauf eine Frist aus aktueller Zeit plus konfiguriertem Laufzeitlimit.

```php
StartOptions::rejectDuplicate()->withRunTimeout(1800); // 30 minutes per run
```

### Validierung {#validation}

Zeitlimitwerte müssen mindestens eine Sekunde betragen. Null oder negative Werte lösen eine `LogicException` aus:

```php
// Throws LogicException: "Workflow v2 execution timeout must be at least 1 second."
StartOptions::rejectDuplicate()->withExecutionTimeout(0);
```

### Steuerungsebene {#control-plane}

Zeitlimits können auch beim Start über die Steuerungsebene gesetzt werden:

```php
$controlPlane->start('my-app.order-workflow', 'order-123', [
    'execution_timeout_seconds' => 7200,
    'run_timeout_seconds' => 3600,
]);
```

Die Antwort von `describe` enthält Zeitlimits und Fristen:

```php
$description = $controlPlane->describe('order-123');

$description['execution_timeout_seconds']; // 7200
$description['run']['run_timeout_seconds']; // 3600
$description['run']['execution_deadline_at']; // ISO 8601 timestamp
$description['run']['run_deadline_at'];       // ISO 8601 timestamp
```

### Waterline {#waterline}

Wenn Zeitlimits konfiguriert sind, zeigt die Laufdetailansicht in Waterline die Dauer und die berechneten Fristen.

### Historie {#history}

Der Payload des Historienereignisses `WorkflowStarted` enthält konfigurierte Zeitlimits und Fristen:

```json
{
    "execution_timeout_seconds": 7200,
    "run_timeout_seconds": 3600,
    "execution_deadline_at": "2026-04-12T14:00:00+00:00",
    "run_deadline_at": "2026-04-12T13:00:00+00:00"
}
```

### Continue-as-new {#continue-as-new}

Wenn ein Workflow Continue-as-new verwendet:

- Die **Gesamtausführungsfrist** wird unverändert vom vorherigen Lauf übernommen.
- Der Wert des **Laufzeitlimits** bleibt erhalten; die **Lauffrist** wird ausgehend von der aktuellen Zeit neu berechnet.

Das Gesamtausführungszeitlimit wird somit immer vom ursprünglichen Start an gemessen, während jeder neue Lauf ein eigenes neues Zeitfenster erhält.

## Durchsetzung {#enforcement}

Workflow-Zeitlimits werden an zwei Stellen durchgesetzt:

1. **Beim Start einer Workflow-Aufgabe**: Jede Aufgabe prüft `deadlineExpired()`, bevor sie Workflow-Code ausführt. Ist die Frist verstrichen, wird der Lauf sofort wegen Zeitüberschreitung geschlossen.
2. **Durch den TaskWatchdog**: Der Watchdog sucht nichtterminale Läufe mit verstrichener Gesamt- oder Lauffrist und ohne offene Workflow-Aufgabe. Er erstellt und stellt eine Aufgabe für die abgelaufene Frist zu. Bei deren nächster Ausführung wird das Zeitlimit durchgesetzt.

Wenn ein Zeitlimit abläuft, führt die Engine Folgendes aus:

- Bricht alle offenen Aufgaben für Aktivitäten, Timer und Workflows außer der aktuellen Aufgabe ab
- Bricht alle offenen Aktivitätsausführungen mit `ActivityCancelled`-Ereignissen ab
- Bricht alle wartenden Timer mit `TimerCancelled`-Ereignissen ab
- Speichert einen `WorkflowFailure` mit `failure_category = timeout` und einer `WorkflowTimeoutException`
- Speichert ein terminales `WorkflowTimedOut`-Ereignis mit `timeout_kind` gleich `execution_timeout` oder `run_timeout`
- Wendet die Elternabschlussregel auf offene Kind-Workflows an
- Benachrichtigt übergeordnete Workflows, falls dies ein Kindlauf war

Die Fehlerzeile speichert `Workflow\V2\Exceptions\WorkflowTimeoutException` als Ausnahmeklasse einschließlich `timeout_kind` und Fristzeitpunkt zur programmatischen Prüfung.

### Ergebnis und Aufräumen bei Zeitüberschreitung {#timeout-outcome-and-cleanup}

Bei der standardmäßigen harten Timeout-Regel gilt: Eine Workflow-Frist schließt den Lauf mit Status `failed` und `closed_reason = timed_out`. Das terminale Historienereignis ist `WorkflowTimedOut`. Die Laufzeit speichert `WorkflowTimeoutException` als Fehlerdaten. Sie wirft diese Ausnahme **nicht** im Workflow-Code und setzt den Workflow nicht zum Aufräumen fort. `catch`- und `finally`-Blöcke sowie registrierte Saga-Kompensationen werden bei der Durchsetzung dieser Frist nicht ausgeführt.

Der Abbruch einer dauerhaften Aktivitätsausführung macht externe Nebenwirkungen nicht rückgängig und beweist nicht, dass ihr Callback beendet wurde. Verwenden Sie idempotente Vorgänge und anwendungseigene Abgleichverfahren für möglicherweise bereits übernommene Effekte.

Wenn nach einer Anwendungsfrist aufgeräumt werden muss, verwenden Sie einen früheren dauerhaften Timer oder eine zeitbegrenzte Warteoperation, die [Kompensation vor dem Abschluss](./sagas.md#deadline-driven-compensation) im Workflow-Code ermöglicht. Lassen Sie vor Lauf- und Gesamtausführungsfrist Zeit für Aktivitätswiederholungen, Worker-Zustellung und Aufräumen. Das Engine-Zeitlimit bleibt die letzte Grenze. Ein verspäteter Worker kann sie vor Abschluss der Kompensation erreichen.

Auch die unmittelbaren Befehle `cancel()` und `terminate()` schließen den Lauf ohne Aufräumfenster. Der gesonderte kooperative Vorgang `requestCancellation()` kann einem kompatiblen Worker begrenztes Aufräumen ermöglichen, solange der Lauf aktiv ist. Eine Workflow-Zeitüberschreitung wird nicht automatisch zu einer kooperativen Abbruchanfrage; ein Abbruchschutz verlängert weder Gesamt- noch Lauffrist. Siehe [Abbrechen und terminieren](./cancel-and-terminate.md) und [Kooperativer Abbruch](../polyglot/cancellation.md).

## Experimentelles deadlinegesteuertes Cleanup {#timeout-cleanup}

**Experimentell.** Embedded-Queue-Worker unterstützen diese Option ab Workflow 2.29.0; Embedded-Poll-Starts lehnen sie ab. Der Service-Modus unterstützt sie ab nativem Server 3.30.0 mit unterstützenden Workern, wie unten beschrieben. Die Option ist eine `experimental`-Oberfläche gemäß den [Stabilitätsstufen](../compatibility.md#stability-levels) und hat noch keine Zusage zur Abwärtskompatibilität. Runs ohne Anmeldung behalten das oben beschriebene harte Timeout als Standard.

Installieren Sie vor Aktivierung im Embedded-Modus Workflow 2.29.0 oder neuer, führen Sie die Anwendungsmigrationen aus und stellen Sie kompatible Embedded-Queue-Worker bereit. Die neue Migration ergänzt `workflow_runs.timeout_cleanup_work_deadline_at`; vorhandene Runs werden dadurch nicht angemeldet. Aktivieren Sie die Option erst nach abgeschlossener Migration.

```bash
php artisan migrate
```

Reservieren Sie beim Start einen endlichen Teil des bestehenden harten Timeouts:

```php
use Workflow\V2\StartOptions;
use Workflow\V2\WorkflowStub;

WorkflowStub::make(MyWorkflow::class, 'order-123')->start(
    $orderId,
    StartOptions::rejectDuplicate()
        ->withExecutionTimeout(70)
        ->withTimeoutCleanup(10),
);
```

Verketten Sie `withTimeoutCleanup()` nach `withExecutionTimeout()` oder `withRunTimeout()`; ein vorheriger Aufruf wirft eine Ausnahme, weil noch kein hartes Timeout gesetzt ist. `timeoutCleanupSeconds:` ist die Konstruktoralternative. Das Budget muss 1–86400 Sekunden betragen, benötigt ein Ausführungs- oder Run-Timeout und muss kleiner als jedes konfigurierte harte Timeout sein. `null` belässt die Standardregel.

Im Beispiel erhält normale Arbeit 60 Sekunden; Cleanup darf die letzten 10 Sekunden innerhalb der ursprünglichen harten 70-Sekunden-Grenze nutzen. Das Budget fügt nach dieser Grenze keine Zeit hinzu. Gelten beide harten Deadlines, begrenzt die frühere das Cleanup. Späte Erkennung, Retries, Worker-Austausch und Lease-Verlängerung verschieben keine Deadline. Continue-as-new und Redrive erhalten das aufgenommene Budget und die ursprünglichen Ausführungsuhren; jeder Run leitet seine eigenen Run-Uhren ab.

Sobald ein Worker die Arbeitsdeadline bemerkt, wechselt der Run einmal ins Cleanup und zeichnet `WorkflowTimeoutCleanupStarted` auf. Bemerkt kein Worker sie vor der harten Deadline, wird dieses Ereignis nie geschrieben, und das Ergebnis `expired` hat kein `started_at`. An seinem nächsten unaufgelösten dauerhaften Warten erhält kompatibler Workflow-Code `WorkflowTimeoutCleanupRequested`, einen Untertyp von `WorkflowCancellationRequestedException` mit Cancellation-`cause: timeout`. Behandeln Sie diese Unterbrechung für registrierte Saga-Kompensation oder geschütztes Cleanup; `compensate()` nutzt seinen Cancellation-Shield. Der Shield verlängert die harte Grenze nicht. Siehe [Sagas](./sagas.md#deadline-driven-compensation).

Cleanup hat ein separates `timeout_cleanup.outcome`:

| Ergebnis | Bedeutung |
|---|---|
| `completed` | Workflow-Code kehrte vor der Cleanup-Deadline zurück oder warf die Timeout-Unterbrechung erneut. Das beweist nicht, dass Cleanup-Code lief. Ein Rückgabewert wird nicht zum Geschäftsergebnis. |
| `failed` | Cleanup warf eine andere Ausnahme; `failure_id` verknüpft den Cleanup-Fehler. |
| `expired` | Die harte Grenze trat vor dem Cleanup-Ende ein, auch wenn kein Worker es ausführen konnte. |
| `preempted` | Sofortiges `cancel()` oder `terminate()` oder eine harte Deadline vor der Cleanup-Deadline unterbrach Cleanup; das vorrangige Ergebnis bleibt terminal. |

`completed` beweist nicht, dass Cleanup-Code lief, im Embedded- wie im Service-Modus. Die Unterbrechung wird beim nächsten dauerhaften Warten zugestellt (Aktivität, Timer, Child, Signal, Bedingung oder Auswahl), dessen Ergebnis beim Start des Cleanups noch nicht im Verlauf stand, nie in einem Side Effect oder innerhalb von `cancellationShield()`. War das Warten, auf dem der Workflow blockiert, bereits aufgelöst, etwa ein abgelaufener Timer oder eine abgeschlossene Aktivität, kann Workflow-Code ohne die Unterbrechung zurückkehren, und das Ergebnis ist trotzdem `completed`. Der Verlauf zeigt dann `WorkflowTimeoutCleanupStarted` ohne nachfolgendes `CooperativeCancellationDelivered`. Machen Sie Kompensation, die immer laufen muss, idempotent und führen Sie sie auf jedem Pfad aus, der nach der Arbeitsdeadline zurückkehren kann, zum Beispiel durch Vergleich der Workflow-Zeit mit der beim Start aufgenommenen Deadline, nicht nur im Unterbrechungshandler.

Abgeschlossenes, fehlgeschlagenes oder abgelaufenes Cleanup endet weiterhin mit Geschäftsstatus `failed`, `closed_reason = timed_out` und `WorkflowTimedOut`. Erfolgreiche Kompensation macht daraus keinen erfolgreichen Workflow. Wird Cleanup früh abgeschlossen, schließt der Run sofort, die Timeout-Meldung nennt aber weiterhin den Zeitpunkt der ursprünglichen harten Deadline.

Lesen Sie das Cleanup-Ergebnis aus dem Verlauf. Die `timeout_cleanup`-Payload am terminalen Ereignis `WorkflowTimedOut`, `WorkflowTerminated` oder `WorkflowCancelled`, die auch in der Ausgabe von `php artisan workflow:v2:history-export` enthalten ist, ist der maßgebliche Nachweis. Ab Workflow 2.40.0 und auf nativem Server 3.30.0 oder neuer meldet Describe den aufgezeichneten Zustand unter `run.timeout_cleanup`; Run-Details und die begrenzte Run-Beobachtung, die Waterline liest, melden ihn als `timeout_cleanup` auf oberster Ebene. Solange Cleanup läuft, zeigt das Feld `outcome: running` mit `cause: timeout`, der Timeout-Art, dem Erkennungszeitpunkt sowie der Arbeits- und der Cleanup-Deadline. Nach dem Abschluss zeigt es das terminale Ergebnis, bei `failed` mit `failure_id`. Wurde kein Cleanup aufgezeichnet, fehlt das Feld. Listenansichten zeigen den Cleanup-Zustand noch nicht; öffnen Sie daher die Run-Details.

Fehlende oder verzögerte Worker können keine externe Cleanup-Wirkung garantieren; halten Sie Kompensation idempotent und gleichen Sie unsichere Wirkungen in der Anwendung ab.

Im Embedded-Modus können Bridge-Worker einen angemeldeten Run nicht claimen; der Claim liefert `timeout_cleanup_not_supported`, ohne die Lease zu übernehmen.

**Service-Modus.** Nativer Server 3.30.0 und neuer akzeptiert `timeout_cleanup_seconds` bei Service-Starts und `start_child_workflow`-Befehlen mit denselben Grenzen wie das Embedded-Budget und kündigt `timeout_cleanup: {supported: true, version: 1}` an. Er nimmt einen angemeldeten Start nur an, wenn ein aktiver Worker auf der Task-Queue die Fähigkeit ankündigt. Andernfalls antwortet er mit `422 timeout_cleanup_not_supported`, schreibt nichts und fällt nie auf ein einfaches hartes Timeout zurück. Worker mit aktiviertem kooperativem Abbruch kündigen die Fähigkeit ab PHP SDK 3.31.0 (3.32.0 für die strengere Marker-Regel unten), Python SDK 2.24.0 und Rust SDK 4.25.0 an. Workflow-Code erhält die Unterbrechung des kooperativen Abbruchs seines SDK mit `cause: timeout`. Siehe [Kooperativer Abbruch](../polyglot/cancellation.md).

Für SDK-Autoren: Ein Service-Worker meldet eine nicht abgefangene oder erneut geworfene Cleanup-Unterbrechung mit `fail_workflow.failure.interruption: "timeout_cleanup"`, und zwar nur für die Unterbrechung, die er für die Root-Timeout-Anfrage des Runs zugestellt hat (keine Eltern-Anfrage, kein Scope). Alles andere, auch eine von der Anwendung erzeugte oder eingehüllte Unterbrechung, zeichnet `failed` auf. Der Server akzeptiert den Marker nur, solange die Engine-eigene Timeout-Anfrage des Runs aktiv ist, und nur von einem Claim, der `timeout_cleanup` ausgehandelt hat. Workflow 2.42.0 beschreibt diese Regel im [portablen Vertrag](https://github.com/durable-workflow/workflow/blob/main/docs/architecture/timeout-cleanup.md).

**Gemischte Queues.** Die Annahme prüft nur, ob mindestens ein aktiver Worker auf der Task-Queue `timeout_cleanup` ankündigt; jeder Worker der Queue kann den Cleanup-Turn claimen. Der Server lehnt den Marker von einem Worker ab, der die Fähigkeit nicht angekündigt hat, sodass eine dort entkommene Unterbrechung als `failed` oder `expired` aufgezeichnet wird. Ein solcher Worker stellt die Unterbrechung aber möglicherweise nie zu: Kehrt sein Workflow-Code zurück, zeichnet der Run Cleanup als `completed` auf, obwohl kein Cleanup lief. Aktualisieren Sie vor dem Start angemeldeter Runs auf einer Queue jeden Worker dieser Queue auf ein unterstützendes SDK mit aktiviertem kooperativem Abbruch.

## Lease eines Workflow-Tasks {#workflow-task-lease}

Ein Workflow-Task ist ein Verarbeitungsschritt eines Workers, der gespeicherte Historie wiedergibt und dauerhafte Befehle erzeugt. Er ist nicht der gesamte Workflow. Das Warten auf einen dauerhaften Timer, eine über die Queue ausgeführte Aktivität oder ein Signal hält keinen Workflow-Task während der ganzen Wartezeit; ein späterer Task setzt den Lauf fort.

| Bereitstellung | Standard in Sekunden | Einstellung |
| --- | --- | --- |
| Eingebettetes Laravel | `300` | `DW_V2_WORKFLOW_TASK_LEASE_SECONDS` |
| Server | `60` | `DW_WORKFLOW_TASK_TIMEOUT` |

Die eingebettete Einstellung wird auf `workflows.v2.workflow_task_lease_seconds` abgebildet. Server überträgt beim Start seine eigene Einstellung auf diesen Paketschlüssel. Verwenden Sie auf Server deshalb die Server-Einstellung. Dies ist Laufzeitkonfiguration, keine `StartOptions`-Option und kein Aktivitäts-Timeout pro Start. Siehe [Konfiguration veröffentlichen](../configuration/publishing-config.md#workflow-task-lease-v2) und die [Server-Konfigurationsreferenz](../polyglot/server-config-reference.md#worker-protocol-and-query-transport).

### Heartbeats und Ausführung {#workflow-task-heartbeats}

Worker im Service-Modus erneuern einen laufenden Workflow-Task-Anspruch mit Task-Heartbeats. Server prüft Task, Versuch und Lease-Eigentümer. Eine bestätigte Erneuerung verwendet die wirksame Lease-Dauer, begrenzt durch gegebenenfalls geltende Abbruch-Cleanup-Fristen. Sie ändert weder die ursprünglichen Lauf- und Ausführungsfristen noch Aktivitäts-Timeouts. Worker-Registrierungs-Heartbeats halten die Registrierung aktuell. Eine veraltete Registrierung kann einen Server-Anspruch schon vor Ablauf der Task-Lease ungültig machen. Diese Heartbeats erneuern die Task-Lease nicht. Der Heartbeat einer über die Queue ausgeführten Aktivität meldet deren Fortschritt und ersetzt keine Workflow-Task-Erneuerung.

Synchroner eingebetteter Workflow-Code kann während einer Blockierung nicht regelmäßig erneuern. Halten Sie Workflow-Code deterministisch und kurz. Lange E/A- oder CPU-Arbeit gehört in Aktivitäten. Die Lease ist keine harte Prozess- oder CPU-Ausführungsgrenze.

Eingebettete lokale Aktivitäten behalten ihren ausführenden Workflow-Task. Ihr `$this->heartbeat()` kann auch dessen Lease erneuern, solange der ursprüngliche Aktivitätsversuch und der Workflow-Task-Anspruch gültig bleiben.

### Ablauf einer Lease {#workflow-task-lease-expiry}

Ein abgelaufener, unerledigter Anspruch kann wiederhergestellt werden. Matching/Watchdog oder Reparatur löscht den abgelaufenen Anspruch und stellt die Arbeit erneut zu, damit ein kompatibler Worker die gespeicherte Historie wiedergeben kann. Dafür müssen Wiederherstellungsprozesse laufen sowie Datenbank und geeignete Worker verfügbar sein. Der Ablauf beendet den alten Prozess nicht und garantiert keine sofortige erneute Zustellung. Auf Server darf ein abgelaufener oder ersetzter Anspruch keine neuen Befehle einreichen. Eine abgelehnte Erneuerung bedeutet den Verlust der Ausführungsbefugnis.

Reparatur öffnet keinen geschlossenen Lauf erneut, gewährt keine zusätzlichen fachlichen Wiederholungen und setzt ursprüngliche Fristen nicht zurück. `startToCloseTimeout` einer Aktivität begrenzt dagegen einen Aktivitätsversuch gemäß dessen gespeicherter Wiederholungsrichtlinie. Lauf- und Ausführungs-Timeouts begrenzen die Lebensdauer des Workflows. Erneuerung oder Replay eines Workflow-Tasks verlängert sie nicht.

## Aktivitätszeitlimits {#activity-timeouts}

Für Remote-Aktivitäten auf Native Server siehe [Standardzeitlimit pro Versuch und Namespace-Einstellung](../polyglot/activity-options.md#default-remote-activity-deadline).

Aktivitätszeitlimits begrenzen die zulässige Dauer einzelner Aktivitätsausführungen. Es gibt vier Geltungsbereiche:

- **Schedule-to-start**: begrenzt die Zeit zwischen Planung und erster Beanspruchung durch einen Worker. Gilt im Status `Pending`.
- **Start-to-close**: begrenzt die Zeit zwischen Beanspruchung und erforderlichem Abschluss. Beginnt bei jedem Wiederholungsversuch neu.
- **Schedule-to-close**: begrenzt die gesamte Zeit von Planung bis Abschluss über alle Versuche. Der Ablauf ist immer terminal, da ein weiterer Versuch die verstrichene Gesamtfrist nicht aufheben kann.
- **Heartbeat**: begrenzt den Abstand zwischen Heartbeats. Bei langen Aktivitäten mit `$this->heartbeat()` muss innerhalb des konfigurierten Intervalls ein Heartbeat erfolgen, sonst gilt die Aktivität als nicht reagierend.

Alle sind optional und kombinierbar. Konfigurieren Sie sie beim Aktivitätsaufruf über `ActivityOptions`:

```php
use function Workflow\V2\activity;
use Workflow\V2\Support\ActivityOptions;

$result = activity(
    LongRunningActivity::class,
    new ActivityOptions(
        scheduleToStartTimeout: 30,     // must be claimed within 30s
        startToCloseTimeout: 300,       // each attempt has 5 minutes
        scheduleToCloseTimeout: 600,    // total 10 minutes across all retries
        heartbeatTimeout: 15,           // heartbeat well before this 15-second window expires
        maxAttempts: 3,
    ),
    $input,
);
```

Im Service-Modus akzeptieren PHP SDK 3.9.0 und neuer für Zeitlimits von Aktivitäten sowie für Ausführungs- und Lauf-Zeitlimits von Kind-Workflows neben Sekunden auch einen String wie `'5 minutes'` oder ein `DateInterval` bzw. `CarbonInterval`. Diese Zeitlimits müssen mindestens eine Sekunde betragen. Siehe [Dauerangaben im PHP SDK](../polyglot/php.md#durations).

Im Service-Modus hält das Schließen eines Activity-Versuchs den SDK-Anwendungscode nicht zwangsweise an. Python SDK 2.9.0 meldet die Ablehnung beim nächsten Heartbeat; Code ohne Heartbeats kann bis zur Rückkehr weiterlaufen, und der physische Thread-Slot bleibt bis zum Ende belegt. Siehe [Heartbeat-Ablehnungen und Callback-Ende in Python](../polyglot/python.md#heartbeat-refusals-and-callback-exit).

### Zeitlimit von Planung bis Start {#schedule-to-start-timeout}

Die Frist wird bei der Planung der Aktivität berechnet. Beansprucht kein Worker sie rechtzeitig, setzt `TaskWatchdog` das Zeitlimit durch. Sind weitere Versuche möglich, wird eine neue Aufgabe mit der gespeicherten Wartezeit geplant und die Schedule-to-start-Frist relativ zur Verfügbarkeit dieses Versuchs neu berechnet. Jeder Versuch erhält ein neues Fenster. Ohne konfiguriertes `scheduleToStartTimeout` wird die Frist beim Wiederholungsversuch gelöscht. Nach Ausschöpfen aller Versuche wird ein terminales `ActivityTimedOut`-Ereignis gespeichert und der Workflow geweckt.

### Zeitlimit von Start bis Abschluss {#start-to-close-timeout}

Die Frist wird berechnet, wenn ein Worker die Aktivitätsaufgabe beansprucht. Jeder Versuch erhält eine neue Start-to-close-Frist. Schließt die Aktivität nicht rechtzeitig ab, wird der aktuelle Versuch beendet. Sind weitere Versuche möglich, kehrt die Ausführung mit erneuerter Schedule-to-start-Frist, sofern konfiguriert, zu `Pending` zurück, damit die Wiederholung nicht sofort erneut abläuft. Sind alle Versuche erschöpft, wird eine terminale Zeitüberschreitung gespeichert.

### Zeitlimit von Planung bis Abschluss {#schedule-to-close-timeout}

Die Frist wird bei der Planung einmal berechnet und nie zurückgesetzt. Bei ihrem Ablauf schlägt die Aktivität sofort terminal fehl, auch wenn weitere Versuche übrig sind, da die erlaubte Gesamtzeit verstrichen ist. Dies begrenzt die Gesamtkosten einer instabilen Aktivität, die andernfalls innerhalb ihrer Versuchslimits unbegrenzt wiederholen könnte.

### Heartbeat-Zeitlimit {#heartbeat-timeout}

Bei einer Aktivität in der Warteschlange beginnt die erste Frist, wenn die Laufzeit sie beansprucht, also vor der Aufgabenauslieferung und dem Anwendungscode. Jeder angenommene Heartbeat setzt die Frist auf seinen aufgezeichneten Laufzeitzeitpunkt plus das konfigurierte Zeitlimit. Er addiert keine Zeit zur vorherigen Frist und eröffnet beim Empfang der Antwort kein neues Zeitfenster. Planen Sie Spielraum für Auslieferung, begrenzte Arbeit, Ausführungspausen, Anfragelatenz und Transportwiederholungen ein. Senden Sie Heartbeats deutlich vor Ablauf des Zeitfensters. Ein abgelaufener oder ersetzter Versuch erhält durch einen späten Heartbeat keine Befugnis zurück. Sind weitere Versuche möglich, wird ein neuer Versuch mit erneuerter Schedule-to-start-Frist geplant, sofern sie konfiguriert ist. Andernfalls wird eine terminale Zeitüberschreitung gespeichert.

Das Verschieben der Frist erzeugt keinen Verlauf. Ein Heartbeat schreibt ein `ActivityHeartbeatRecorded`-Ereignis nur, wenn sich sein Fortschritt geändert hat, und höchstens einmal pro Aufzeichnungsintervall. Sie können also so oft Heartbeats senden, wie dieser Timeout es erfordert. Siehe [Heartbeats](./heartbeats.md).

```php
use Workflow\V2\Activity;

class LongRunningActivity extends Activity
{
    public function handle($input)
    {
        foreach ($items as $item) {
            $this->heartbeat(['processed' => $count]);
            // ... process item ...
        }
    }
}
```

### Durchsetzung {#enforcement-1}

Der `TaskWatchdog` setzt Aktivitätszeitlimits bei jedem Worker-Schleifendurchlauf durch. Er sucht Ausführungen mit verstrichenen Fristspalten und delegiert an `ActivityTimeoutEnforcer`. Jede Durchsetzung speichert:

- Ein terminales `ActivityTimedOut`-Historienereignis mit `timeout_kind` gleich `schedule_to_start`, `start_to_close`, `schedule_to_close` oder `heartbeat`
- Eine `WorkflowFailure`-Zeile mit `failure_category = timeout` und `propagation_kind = timeout`
- Eine Workflow-Fortsetzungsaufgabe, die den übergeordneten Workflow zur Beobachtung des Fehlers weckt

Waterline zeigt in der Aktivitätsdetailansicht die Wiederholungsregel einschließlich aller konfigurierten Zeitlimits. Die Zeitleiste nennt die Zeitlimitart in der Nachricht zum Ablaufereignis.

### Noch nicht abgedeckt {#what-is-not-yet-covered}

Folgendes ist geplant, aber noch nicht implementiert:

- Wiederholungsregeln auf Workflow-Ebene

### Strukturelle Grenzen {#structural-limits}

Die Engine setzt typisierte Fehler für strukturelle Grenzen von Payload-Größe, wartender Auffächerung und Metadatengröße durch. Siehe [Strukturelle Grenzen](../constraints/structural-limits.md) für den vollständigen Vertrag, die Konfiguration und die Fehlerklassen.
