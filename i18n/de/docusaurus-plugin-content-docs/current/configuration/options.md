---
sidebar_position: 2
---

# Optionen {#options}

:::caution Eingebettete Laravel-Bibliothek

Diese Seite beschreibt die eingebettete Laravel-Bibliothek (`durable-workflow/workflow`). Sie ist eingefroren: Sie erhält Sicherheitskorrekturen, aber keine neuen Funktionen. Neue Projekte verwenden den Dienstmodus; siehe [Eine Laravel-Anwendung in den Dienstmodus überführen](/docs/laravel-adoption/).

:::

Beim Definieren von Workflows und Aktivitäten stehen verschiedene Optionen zur
Verfügung. Dazu zählen die Zahl der Versuche vor einem Fehlschlag, Verbindung
und Queue sowie die maximal zulässige Laufzeit in Sekunden.

```php
use Workflow\V2\Activity;

class MyActivity extends Activity
{
    public ?string $connection = 'default';
    public ?string $queue = 'default';

    public int $tries = 3;

    public function backoff(): array
    {
        return [1, 2, 5, 10, 15, 30, 60, 120];
    }
}
```

Die Eigenschaften `$connection` und `$queue` von `Workflow\V2\Workflow` und
`Workflow\V2\Activity` sind als `public ?string` deklariert und haben den
Standardwert `null`. Überschreibungen in Unterklassen müssen den nullable Typ
beibehalten, damit PHPs invariante Typregeln für öffentliche Eigenschaften die
erneute Deklaration akzeptieren. Verwenden Sie `null`, um die Standardverbindung
oder Standardqueue der Anwendung zu übernehmen, statt einen Wert fest
einzutragen.

Aktivitäts-Timeouts werden nicht über eine Klasseneigenschaft konfiguriert.
Verwenden Sie [`ActivityOptions`](#activityoptions) pro Aufruf, etwa
`startToCloseTimeout`, oder den beim Einplanen erstellten Snapshot der
Wiederholungsrichtlinie. Einstellungen für die Zeitsteuerung der Worker-Schleife
beschreibt auch die [Aufgabenreparaturrichtlinie](/docs/polyglot/server-config-reference#workflow-package-controls).

## StartOptions {#startoptions}

`Workflow\V2\StartOptions` enthält die Konfiguration für Sichtbarkeit,
Deduplizierung und Ausführungs-Timeout beim Workflow-Start. Es wählt keine Queue.
Das Queue-Routing wird durch die Klasseneigenschaften `$connection` und `$queue`
von Workflow und Aktivität sowie durch `ActivityOptions` pro Aufruf bestimmt.

```php
use Workflow\V2\StartOptions;
use Workflow\V2\WorkflowStub;
use Workflow\V2\Enums\DuplicateStartPolicy;

$workflow = WorkflowStub::make(MyWorkflow::class);

$workflow->start(
    'arg1',
    new StartOptions(
        duplicateStartPolicy: DuplicateStartPolicy::ReturnExistingActive,
        businessKey: 'order-12345',
        labels: ['tenant' => 'acme'],
        executionTimeoutSeconds: 3600,
    ),
);
```

`StartOptions` werden von der Workflow-Engine verarbeitet und nicht als
Argumente an die Methode `handle()` Ihres Workflows übergeben. Sie werden mit
dem Workflow gespeichert und für spätere Workflow-/Aktivitätszustellungen
verwendet, einschließlich Replay und Continue-as-new.

### Priorität und faire Verteilung eines Laufs {#run-priority-and-fairness}

In der eingebetteten Runtime ab Workflow 2.15.14 lassen sich beim Start die Dispatch-Priorität und eine Arbeitsklasse festlegen:

```php
$options = StartOptions::rejectDuplicate()
    ->withPriority(1)
    ->withFairness('tenant:acme', 3);

$workflow = WorkflowStub::make(MyWorkflow::class, 'order-12345');
$workflow->start($orderId, $options);
```

Bei Auslastung werden kleinere Prioritätswerte zuerst ausgewählt. Für Anwendungen ist der Bereich 1–9 vorgesehen, mit dem Standardwert 5; 0 ist für dringende Steuerungsaufgaben reserviert. Innerhalb einer Prioritätsstufe bezeichnet der Fairness-Schlüssel eine Arbeitsklasse, etwa einen Mandanten. Ihr Gewicht bestimmt den relativen Dispatch-Anteil (1–1000, Standard 1). Läufe ohne Schlüssel teilen sich eine Klasse.

Der Lauf speichert diese Werte. Seine erste Workflow-Aufgabe, die Fortsetzungen nach Timern und Signalen sowie die Activity-Aufgaben übernehmen sie. Continue-as-new- und Wiederholungsläufe behalten die gespeicherten Einstellungen ihres Vorgängers. Explizite Prioritäts- oder Fairness-Werte in `ActivityOptions` überschreiben die geerbten Werte für diese Activity. Wenn `signalWithStart()` einen neuen Lauf erzeugt, speichert er dieselben Scheduling-Werte aus `StartOptions`.

## ActivityOptions {#activityoptions}

`Workflow\V2\Support\ActivityOptions` ermöglicht das Überschreiben von Routing,
Wiederholungen und Timeouts pro Aktivitätsaufruf, ohne die Aktivitätsklasse
selbst ändern zu müssen:

```php
use function Workflow\V2\activity;
use Workflow\V2\Support\ActivityOptions;

$result = activity(
    ChargeCard::class,
    new ActivityOptions(
        connection: 'redis',
        queue: 'critical',
        maxAttempts: 5,
        startToCloseTimeout: 30,
    ),
    $orderId,
);
```

Routing-Überschreibungen in `ActivityOptions` gelten beim Planen einer neuen Aktivitätsausführung. Sie verschieben keine bereits im Verlauf gespeicherte Aktivität. Lies vor dem Wechsel eines Worker-Pools den Abschnitt zu [gespeicherten Aktivitätsqueues](../polyglot/task-matching-dispatch.md#recorded-activity-queues).

Wiederholungs- und Timeout-Felder überschreiben die Aktivitätsklasse nur für diesen Aufruf:

- `maxAttempts`: Gesamtzahl der Versuche, einschließlich des ersten. Der Wert muss mindestens 1 sein. Eine neue Aktivität, die mit 0 oder weniger geplant wird, lässt den Lauf fehlschlagen. Lassen Sie das Feld weg, um `$tries` der Klasse zu verwenden, wobei `0` unbegrenzt wiederholt.
- `backoff`: Sekunden Wartezeit vor jeder Wiederholung, als Liste oder Einzelwert. Überschreibt `backoff()` der Klasse. Ist die Liste ausgeschöpft, wird ihr letzter Eintrag wiederholt. Eine leere Liste fügt keine Verzögerung hinzu. Siehe [Wartezeiten zwischen Versuchen](#backoff).
- `nonRetryableErrorTypes`: Fehlertyp- oder Klassennamen, die die Aktivität ohne weiteren Versuch fehlschlagen lassen.
- `startToCloseTimeout`: maximale Sekunden für einen Versuch.
- `scheduleToStartTimeout`: maximale Sekunden, die eine Aktivität vor dem Start auf einen Worker warten darf.
- `scheduleToCloseTimeout`: maximale Sekunden von der Planung bis zum Abschluss über alle Versuche.
- `heartbeatTimeout`: maximale Sekunden zwischen Heartbeats, bevor ein Versuch als nicht reagierend gilt.

`LocalActivityOptions` akzeptiert dieselben Wiederholungsfelder sowie `startToCloseTimeout`, `scheduleToCloseTimeout` und `heartbeatTimeout`. Routing-Felder und `scheduleToStartTimeout` gibt es dort nicht.

## Verbindung {#connection}

Die Einstellung `$connection` legt fest, an welche Queue-Verbindung der Workflow
oder die Aktivität gesendet wird. Standardmäßig ist `$connection` nicht gesetzt;
dadurch wird die Standardverbindung verwendet. Sie können dies über die
Eigenschaft `$connection` der Workflow- oder Aktivitätsklasse überschreiben.

## Queue {#queue}

Die Einstellung `$queue` legt fest, welcher Queue der Workflow oder die
Aktivität hinzugefügt wird. Standardmäßig ist `$queue` nicht gesetzt; dadurch
wird die Standardqueue der angegebenen Verbindung verwendet. Sie können dies
über die Eigenschaft `$queue` der Workflow- oder Aktivitätsklasse überschreiben.

Eine Aktivität speichert ihre aufgelöste Verbindung und Queue beim Planen. Wiederholungen und reparierte Aufgaben verwenden dieses gespeicherte Routing auch dann, wenn sich Klassenstandardwerte oder Optionen einzelner Aufrufe ändern. Bestehende Workflow-Läufe behalten auch ihre gespeicherte Workflow-Queue. Halte kompatible Worker auf den alten Queues verfügbar, solange diese Abhängigkeiten bestehen. Folge dem [Verfahren zum Queue-Wechsel](../polyglot/task-matching-dispatch.md#recorded-activity-queues).

## Wiederholungen {#retries}

Die Einstellung `$tries` steuert die Gesamtzahl der Versuche einer Aktivität,
bevor sie als fehlgeschlagen gilt. Standardmäßig ist `$tries` gleich `1`
(ein einzelner Versuch ohne automatische Wiederholung). Setzen Sie `$tries`
auf einen Wert größer als `1`, um Wiederholungen zu erlauben, oder auf `0`, um
unbegrenzt zu wiederholen. Pro Aufruf lässt sich dies über
`ActivityOptions::$maxAttempts` überschreiben. `maxAttempts` zählt den ersten Versuch mit und muss mindestens 1 sein.

## Timeout {#timeout}

Die v2-Basisklasse `Activity` hat keine Klasseneigenschaft `$timeout`.
Konfigurieren Sie Aktivitäts-Timeouts pro Aufruf über
[`ActivityOptions`](#activityoptions) mit `startToCloseTimeout`,
`scheduleToStartTimeout`, `scheduleToCloseTimeout` oder `heartbeatTimeout`.
Die Laufzeit speichert beim Einplanen einen Snapshot der resultierenden
Wiederholungsrichtlinie in der Aktivitätsausführung. Dadurch bleibt der Timeout
für einen bereits eingeplanten Versuch stabil, selbst wenn eine spätere
Bereitstellung die Aktivitätsklasse oder Optionen ändert. Die Zeitsteuerung der
Zustellung auf Ebene der Worker-Schleife wird über die
[Aufgabenreparaturrichtlinie](/docs/polyglot/server-config-reference#workflow-package-controls)
gesteuert.

## Wartezeiten zwischen Versuchen {#backoff}

Die Methode `backoff()` liefert Wiederholungsverzögerungen in Sekunden als Ganzzahl oder Liste. Die Standardliste erreicht 120 Sekunden (2 Minuten). Überschreiben Sie sie durch eine eigene `backoff()`-Methode in der Aktivitätsklasse.

Gibt es mehr Wiederholungen als Listeneinträge, wird die letzte Verzögerung wiederholt. Bei `maxAttempts: 5` und `backoff: [1, 2]` lauten die vier Wiederholungsverzögerungen `[1, 2, 2, 2]` Sekunden. Eine leere Liste, `backoff: []`, fordert sofortige Wiederholungen ohne Backoff an, unter Einhaltung der Versuchs- und Zeitlimits.

Python-Workflows senden diese Liste als `backoff_seconds` in einer Wiederholungsrichtlinie für Aktivitäten. Ab Python SDK 2.18.0 erzeugt `ActivityRetryPolicy.exponential(...)` sie mit einem standardmäßigen Höchstintervall von 60 Sekunden; der Konstruktor `ActivityRetryPolicy(...)` bleibt ohne Obergrenze, solange `maximum_interval_seconds` nicht gesetzt ist. Siehe [Aktivitätswiederholungen in Python](/docs/polyglot/python#activity-retries-and-timeouts).

Die Wiederholungsrichtlinie wird beim Planen der Aktivität aufgezeichnet. Bereits aufgezeichnete Richtlinien behalten ihre Verzögerungen, wenn späterer Code die Klassenstandards oder Optionen ändert.

## Namespace {#namespace}

Workflows können zur Isolation mehrerer Namespaces einem Namespace zugeordnet
werden. Der konfigurierte Namespace gilt sowohl für die Start-API der
Steuerungsebene als auch für `Workflow\V2\WorkflowStub::make()->start()`.
Er wird in der neuen Instanz, Ausführung, den dauerhaften Aufgaben und der
Zusammenfassungsprojektion der Ausführung gespeichert. Aufgabenabfragen und
Waterline-Sichtbarkeitsfilter können Ergebnisse dann auf einen Namespace
beschränken. Verwenden Sie Workflow 2.4.2 oder neuer für eine konsistente
Namespace-Zuweisung über beide PHP-Start-APIs.

Namespace-Namen dürfen nur Kleinbuchstaben, Ziffern, Punkte, Unterstriche
und Bindestriche enthalten (entsprechend `[a-z0-9._-]+`, maximal 128 Zeichen).

Setzen Sie den Standard-Namespace über eine Umgebungsvariable:

```env
DW_V2_NAMESPACE=production
```

Oder in `config/workflows.php`:

```php
'v2' => [
    'namespace' => env('DW_V2_NAMESPACE'),
    // ...
],
```

Ein expliziter Namespace überschreibt den konfigurierten Standardwert. Der Stub
akzeptiert ihn als drittes Argument von `make()`:

```php
$workflow = \Workflow\V2\WorkflowStub::make(
    OrderProcessingWorkflow::class,
    'order-12345',
    'staging',
);
$workflow->start();
```

Die Steuerungsebene akzeptiert ihn in den Optionen von `start()`:

```php
$controlPlane->start('order-processing', 'order-12345', [
    'namespace' => 'staging',
    // ...
]);
```

Wenn kein Namespace konfiguriert oder explizit übergeben wird, behalten neue
Instanzen einen Namespace von `null`. Ein auf einen Namespace beschränkter
Beobachter schließt diese Ausführungen nicht ein. Konfigurationsänderungen
weisen vorhandene Instanzen nicht neu zu. Der Start einer vorhandenen Instanz
über einen anderen Namespace wird abgelehnt.

### Welche Namespaces eine App ausführt {#namespace-allowlist}

Ab Workflow 2.27 repariert und führt eine eingebettete App Arbeit nur in den Namespaces aus, die sie bedient. Das betrifft den Watchdog, die Task-Reparatur, Lauf- und Aktivitätsfristen, `workflow:v2:schedule-tick` sowie die eingereihten Workflow-, Aktivitäts-, Timer- und Service-Call-Jobs. Ein eingereihter Job für einen anderen Namespace wird übersprungen, bevor er etwas bewirkt, und eine Warnung wird protokolliert.

```env
DW_V2_NAMESPACE=production
DW_V2_NAMESPACES=production,billing
```

- Ist `DW_V2_NAMESPACES` nicht gesetzt, bedient die App genau `DW_V2_NAMESPACE`. Eine App mit einem einzigen Namespace muss also nichts ändern.
- Ist die Variable gesetzt, bedient die App genau die aufgeführten Namespaces. Nehmen Sie daher auch `DW_V2_NAMESPACE` selbst auf. `default` bezeichnet den Namespace ohne Zuordnung. Ein leerer Wert bedient keinen, und `*` wird abgelehnt.
- Ein Prozess, der jeden Namespace der Datenbank repariert oder tickt, etwa ein eigenständiger Server, setzt stattdessen `DW_V2_ALL_NAMESPACES=true`.

Führen Sie jeden Namespace auf, in dem die App Workflows startet, plant oder signalisiert. Andernfalls warten deren Tasks und Zeitpläne auf eine App, die sie bedient. Die Allowlist verhindert, dass eine App die Arbeit einer anderen mit falschem Code oder falschen Zugangsdaten ausführt. Sie ist keine Mandantenisolation: Apps, die sich eine Datenbank teilen, können weiterhin die Zeilen der anderen lesen. Abgelehnte Arbeit wird in `namespace_scope_refusals` gezählt, siehe [Monitoring](../monitoring.md#stuck-run-metrics).

### Namespace-Beschränkung in Waterline {#waterline-namespace-scoping}

Wenn Waterline auf einer gemeinsamen Datenbank mit mehreren Namespaces
bereitgestellt wird, setzen Sie `WATERLINE_NAMESPACE`, um alle Listenansichten
auf einen Namespace zu beschränken:

```env
WATERLINE_NAMESPACE=production
```

Dadurch wird jeder Sichtbarkeitsabfrage ein Namespace-Filter hinzugefügt, sodass
Waterline nur Workflows des konfigurierten Namespace anzeigt. Wenn dieser Wert
gesetzt ist, beschränkt Waterline auch alle Befehlsoperationen (Abbrechen,
Signal, Beenden, Update, Reparieren, Archivieren und Abfragen) auf diesen
Namespace. Ein Befehl an eine Instanz oder Ausführung eines anderen Namespace
gibt 404 zurück, statt ausgeführt zu werden.

### Namespace-Beschränkung für Befehle {#command-namespace-scoping}

`WorkflowStub::load()`, `loadSelection()` und `loadRun()` akzeptieren einen
optionalen Parameter `namespace`:

```php
use Workflow\V2\WorkflowStub;

// Load only if the instance belongs to the given namespace
$stub = WorkflowStub::load('order-12345', namespace: 'production');

// Load a specific run, scoped to namespace
$stub = WorkflowStub::loadRun($runId, namespace: 'production');

// Load a specific selection, scoped to namespace
$stub = WorkflowStub::loadSelection('order-12345', $runId, namespace: 'production');
```

Wenn `namespace` den Standardwert `null` hat, erfolgt das Laden ohne
Beschränkung über alle Namespaces. Dies erhält die Rückwärtskompatibilität.
Wird ein Namespace angegeben, filtert die Abfrage auf Datenbankebene nach diesem
Namespace und wirft `ModelNotFoundException`, wenn der Workflow dort nicht
existiert.

Die Befehlsmethoden der Steuerungsebene (`signal`, `cancel`, `terminate`,
`update`, `repair`, `archive`) akzeptieren ebenfalls `namespace` in ihrem
Optionsarray:

```php
$controlPlane->cancel('order-12345', [
    'namespace' => 'production',
]);
```

### Namespace-Filterung in der Aufgabenbrücke {#task-bridge-namespace-filtering}

Sowohl die Workflow- als auch die Aktivitätsaufgabenbrücke akzeptieren bei
`poll()` einen optionalen Parameter `namespace`:

```php
$tasks = $bridge->poll('redis', 'default', limit: 10, namespace: 'production');
```

Ohne diesen Parameter liefert `poll()` Aufgaben aus allen Namespaces zurück
(rückwärtskompatibel mit Installationen vor Einführung von Namespaces).

## Dauerhafte Typaliase {#durable-type-aliases}

Dauerhafte Typschlüssel für Workflows und Aktivitäten werden bei der
Registrierung unter `workflows.v2.types` gespeichert. Fehler-Payloads können
dasselbe Muster für Ausnahmeklassen verwenden:

```php
'v2' => [
    'types' => [
        'workflows' => [
            'billing.invoice-sync' => App\Workflows\InvoiceSyncWorkflow::class,
        ],
        'activities' => [
            'payments.capture' => App\Activities\CapturePaymentActivity::class,
        ],
        'exceptions' => [
            'billing.invoice-declined' => App\Exceptions\InvoiceDeclined::class,
        ],
        'exception_class_aliases' => [
            App\Exceptions\LegacyInvoiceDeclined::class => App\Exceptions\InvoiceDeclined::class,
        ],
    ],
],
```

Wird ein Aktivitäts-, Update-, untergeordneter oder Workflow-Fehler mit einem
Ausnahmealias aufgezeichnet, speichert die Engine diesen Alias im typisierten
Verlauf als `exception_type` und im Fehler-Payload als `type`. Beim Replay wird
der Alias aufgelöst, bevor auf die aufgezeichnete PHP-Klasse zurückgegriffen
wird. So kann ein späterer Klassenumzug die `catch`-Semantik des Workflows
beibehalten, solange der Alias weiter auf die aktuelle Throwable-Klasse zeigt.

Bei importierten v1-Fehlern, die vor Einführung eines Ausnahmealias aufgezeichnet
wurden, kann `workflows.v2.types.exception_class_aliases` den aufgezeichneten
vollqualifizierten Legacy-Ausnahmenamen auf die aktuelle Throwable-Klasse
abbilden. Dauerhafte `exceptions`-Typaliase haben weiterhin Vorrang. Die
Klassenalias-Zuordnung ist nur eine Refactoring-Brücke für bereits
aufgezeichnete Payloads ohne dauerhaften `type`. Neue Workflows sollten
dauerhafte Ausnahmetypaliase verwenden, damit der Verlauf unabhängig von
PHP-Klassennamen bleibt.

Die finale v2 schreibt dauerhafte Ausnahmealiase beim Aufzeichnen des Fehlers.
Konfigurieren Sie daher stabile Aliase, bevor Sie Fehler aufzeichnen, deren
Throwable-Klassen später verschoben werden könnten.

Kann ein wiedergegebener Fehler weder über die dauerhafte `exceptions`-Zuordnung
noch über Klassenaliase oder die aufgezeichnete Klasse aufgelöst werden, fällt
die Engine im Workflow-Code nicht auf eine allgemeine Laufzeitausnahme zurück.
Beim Replay einer Abfrage wird `UnresolvedWorkflowFailureException` ausgelöst.
Waterline kennzeichnet den Fehler mit `exception_replay_blocked = true`.
Eine Worker-Aufgabe mit derselben Lücke bleibt fehlgeschlagen, während die
Ausführung offen bleibt. Korrigieren Sie die Zuordnung und reparieren Sie die
Ausführung, statt umbenannte historische Fehler über breite
`catch (RuntimeException)`-Blöcke behandeln zu wollen.

## Wartezeit bei belegten Sperren für bisherige Workflows {#legacy-overlap-release-delay}

Für Anwendungen mit `Workflow\Workflow` legt `overlapReleaseAfter` die Wartezeit als nichtnegative ganze Zahl in Sekunden fest. Der Standardwert ist `0`. Die Einstellung gilt für Queue-Jobs von Workflows, Aktivitäten, Signalen und Kindworkflow-Ergebnissen, deren Sperre belegt ist. Sie ändert weder die Gültigkeitsdauer der Sperre noch den Backoff nach Aktivitätsausnahmen. `Workflow\V2\Workflow` verwendet Task-Claims und diese Middleware nicht.

```php
use Workflow\WorkflowOptions;
use Workflow\WorkflowStub;

$workflow = WorkflowStub::make(MyLegacyWorkflow::class);
$workflow->start('argument', new WorkflowOptions(overlapReleaseAfter: 5));
```

`WorkflowOptions::set(['overlapReleaseAfter' => 5])` akzeptiert dieselbe Einstellung. Der Wert wird mit dem Lauf gespeichert. Kindworkflows und continue-as-new übernehmen ihn, wenn kein explizites `WorkflowOptions` übergeben wird. Ein explizites Optionsobjekt ersetzt die geerbten Optionen und setzt diese Wartezeit auf null Sekunden zurück, wenn sie darin fehlt.

Laravel zählt Queue-Reservierungen als Versuche, auch wenn die Middleware den Job vor der Verarbeitung zurückstellt. Eine positive Wartezeit verringert schnelle Wiederholungen, garantiert aber nicht, dass niedrige Grenzwerte für `$tries`, `--tries` oder den Versuchszähler der Datenbank-Queue ausreichen. Wählen Sie Wartezeit und Versuchslimit passend zur erwarteten Dauer der Sperrkonkurrenz.
