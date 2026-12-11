---
sidebar_position: 20
---

# Zeitpläne {#schedules}

:::caution Eingebettete Laravel-Bibliothek

Diese Seite beschreibt die eingebettete Laravel-Bibliothek (`durable-workflow/workflow`). Sie ist eingefroren: Sie erhält Sicherheitskorrekturen, aber keine neuen Funktionen. Neue Projekte verwenden den Dienstmodus; siehe [Eine Laravel-Anwendung in den Dienstmodus überführen](/docs/laravel-adoption/).

:::

Zeitpläne starten Workflow-Läufe regelmäßig anhand von Cron-Ausdrücken.
Jeder Zeitplan ist eine benannte dauerhafte Entität, die die Engine bei jedem
Tick auswertet, um über das Auslösen eines neuen Laufs zu entscheiden.

## Einen Zeitplan erstellen {#creating-a-schedule}

Definieren Sie mit `ScheduleManager::create()` einen benannten Zeitplan:

```php
use Workflow\V2\Enums\ScheduleOverlapPolicy;
use Workflow\V2\Support\ScheduleManager;

$schedule = ScheduleManager::create(
    scheduleId: 'daily-invoice-sync',
    workflowClass: InvoiceSyncWorkflow::class,
    cronExpression: '0 2 * * *',
    arguments: ['nightly'],
    timezone: 'America/New_York',
    overlapPolicy: ScheduleOverlapPolicy::Skip,
    labels: ['team' => 'billing'],
    memo: ['origin' => 'scheduled'],
    searchAttributes: ['tenant_id' => '42'],
    notes: 'Runs every night at 2 AM ET.',
    executionTimeoutSeconds: 120,
    runTimeoutSeconds: 60,
);
```

`scheduleId` ist eine eindeutige, vom Benutzer gewählte Zeitplankennung.
Ein Lauf, der für ein Zeitplanvorkommen gestartet wird, erhält eine
deterministische Workflow-Instanz-ID aus Namespace, Zeitplan-ID und
Vorkommenszeit. Siehe [Lauf-IDs](#run-ids).

### Parameter {#parameters}

| Parameter | Typ | Standard | Beschreibung |
|---|---|---|---|
| `scheduleId` | `string` | erforderlich | Eindeutige Kennung des Zeitplans |
| `workflowClass` | `string` | erforderlich | Zu startende Workflow-Klasse |
| `cronExpression` | `string` | erforderlich | Standard-Cron-Ausdruck mit 5 Feldern |
| `arguments` | `array` | `[]` | Argumente für die Workflow-Methode `handle()` |
| `timezone` | `string` | `'UTC'` | Zeitzone zur Auswertung des Cron-Ausdrucks |
| `overlapPolicy` | `ScheduleOverlapPolicy` | `Skip` | Verhalten, wenn der vorherige Lauf noch aktiv ist |
| `labels` | `array` | `[]` | Sichtbarkeitslabels für jeden ausgelösten Lauf |
| `memo` | `array` | `[]` | Memo-Felder für jeden ausgelösten Lauf |
| `searchAttributes` | `array` | `[]` | Suchattribute für jeden ausgelösten Lauf |
| `jitterSeconds` | `int` | `0` | Maximale zufällige Verzögerung jeder Auslösezeit in Sekunden zur Vermeidung gleichzeitiger Lastspitzen |
| `maxRuns` | `int\|null` | `null` | Maximale Laufzahl vor automatischem Löschen des Zeitplans |
| `connection` | `string\|null` | `null` | Queue-Verbindung für ausgelöste Läufe; überschreibt den Standard der Workflow-Klasse |
| `queue` | `string\|null` | `null` | Queue-Name für ausgelöste Läufe; überschreibt den Standard der Workflow-Klasse |
| `notes` | `string\|null` | `null` | Freie Betreibernotizen |
| `namespace` | `string\|null` | `null` | Namespace des Zeitplans; standardmäßig das konfigurierte `workflows.v2.namespace` oder `'default'` |
| `executionTimeoutSeconds` | `int\|null` | `null` | Timeout jeder logischen Workflow-Ausführung über Wiederholungen und Continue-as-new hinweg |
| `runTimeoutSeconds` | `int\|null` | `null` | Timeout jedes einzelnen Laufs, bei Continue-as-new zurückgesetzt |

### Zeitzonen und Sommerzeit {#time-zones-and-daylight-saving-time}

Cron-Ausdrücke wählen lokale Uhrzeiten in der `timezone` des Zeitplans aus.
Bei einer Zeitumstellung gelten folgende Regeln:

- Wählt das Stundenfeld weniger als alle 24 Stunden aus, wird eine doppelt
  vorkommende lokale Uhrzeit nur beim ersten Vorkommen ausgelöst. In New York
  läuft `30 1 * * *` am Tag der Rückstellung um 01:30 EDT.
- Eine bei der Vorstellung übersprungene Uhrzeit wird einmal um die Länge
  der Zeitlücke verschoben. In New York läuft `30 2 * * *` an diesem Tag um
  03:30 Uhr.
- Ein Stundenfeld, das alle 24 Stunden auswählt, etwa `*`, `*/1` oder `0-23`,
  behält während der wiederholten Stunde den tatsächlichen Zeitabstand bei.
  Beispielsweise läuft `*/15 * * * *` in New York auch während beider
  Durchläufe der wiederholten Stunde alle 15 tatsächlich vergangenen Minuten.

Mit `timezone: 'UTC'` vermeiden Sie lokale Zeitumstellungen. Verwenden Sie
eine Intervallspezifikation, wenn ein fester Zeitabstand wichtiger ist als
die lokale Uhrzeit.

### Workflow-Timeouts {#workflow-timeouts}

Der Ausführungs-Timeout umfasst eine logische Ausführung über Wiederholungen
und Continue-as-new hinweg. Der Lauf-Timeout begrenzt einen einzelnen Lauf und
wird bei Continue-as-new zurückgesetzt. Ein Lauf kann das verbleibende
Ausführungsbudget nicht überschreiten. Jedes geplante Vorkommnis startet ein
neues Ausführungsbudget ab dem tatsächlichen Workflow-Start, nicht ab seiner
geplanten Auslösezeit.

Beide Optionen akzeptieren positive ganze Sekunden oder `null`. Fehlende oder
auf `null` gesetzte Optionen lassen die jeweilige Grenze ungesetzt. Manuelle
Auslösung, automatische Ticks, gepufferte Starts und Nachholvorgänge wenden die
gespeicherten Grenzen über den Standard-PHP-Starter an.

Setzen Sie die Grenzen bei `createFromSpec()` in die Aktion:

```php
$schedule = ScheduleManager::createFromSpec(
    scheduleId: 'hourly-invoice-sync',
    spec: ['intervals' => [['every' => 'PT1H']]],
    action: [
        'workflow_class' => InvoiceSyncWorkflow::class,
        'input' => ['hourly'],
        'execution_timeout_seconds' => 120,
        'run_timeout_seconds' => 60,
    ],
);
```

Erstellung und Aktionsänderungen validieren PHP-Workflow-Timeouts mit denselben
`StartOptions`-Regeln wie direkte Starts. Ein eigener Starter ist nicht nötig.

Ändern Sie Grenzen für künftige Starts durch Aktualisieren der Aktion:

```php
$schedule = ScheduleManager::update($schedule, action: [
    ...$schedule->action,
    'execution_timeout_seconds' => 240,
    'run_timeout_seconds' => 90,
]);
```

Die Aktion wird ersetzt. Erhalten Sie deshalb wie gezeigt Workflow-Klasse und
Eingabe. Bereits gestartete Läufe behalten ihre ursprünglichen Fristen.
Setzen Sie ein Timeout-Feld auf `null`, um diese Grenze für spätere Starts zu
entfernen.

## Erweiterte Zeitplanung {#advanced-scheduling}

Die folgenden Abschnitte behandeln Funktionen für Fälle, in denen ein einfacher
Cron-Zeitplan nicht genügt: feste Intervalle, gemischte Cron-/Intervallspezifikationen
und Überschneidungsrichtlinien. Überspringen Sie sie, sofern Sie diese nicht
benötigen.

### Intervallbasierte Zeitpläne {#interval-based-schedules}

Neben Cron-Ausdrücken unterstützen Zeitpläne intervallbasierte Auslösung mit
ISO-8601-Dauersyntax. Verwenden Sie `ScheduleManager::createFromSpec()` für
volle Kontrolle über die Spezifikation:

```php
use Workflow\V2\Support\ScheduleManager;

$schedule = ScheduleManager::createFromSpec(
    scheduleId: 'health-check-30m',
    spec: [
        'intervals' => [
            ['every' => 'PT30M'],
        ],
    ],
    action: [
        'workflow_type' => 'health-check',
        'workflow_class' => HealthCheckWorkflow::class,
        'input' => ['region' => 'us-east-1'],
    ],
);
```

### Felder der Intervallspezifikation {#interval-spec-fields}

| Feld | Typ | Beschreibung |
|---|---|---|
| `every` | `string` | ISO-8601-Dauer, z. B. `PT30M` für 30 Minuten, `PT1H` für 1 Stunde, `P1D` für 1 Tag |
| `offset` | `string\|null` | Phasenversatz als ISO-8601-Dauer; verschiebt den Ausrichtungspunkt des Intervalls |

Der Parameter offset steuert, an welcher Stelle des Intervallzyklus ausgelöst
wird. Ein stündliches Intervall mit 5 Minuten Versatz löst etwa bei `:05`,
`:05+1h` usw. aus:

```php
$schedule = ScheduleManager::createFromSpec(
    scheduleId: 'offset-hourly',
    spec: [
        'intervals' => [
            ['every' => 'PT1H', 'offset' => 'PT5M'],
        ],
    ],
    action: [
        'workflow_type' => 'sync-workflow',
        'workflow_class' => SyncWorkflow::class,
        'input' => [],
    ],
);
```

### Gemischte Cron- und Intervallspezifikationen {#mixed-cron-and-interval-specs}

Ein Zeitplan kann Cron-Ausdrücke und Intervalle kombinieren. Die Engine wertet
alle Spezifikationen aus und verwendet die früheste kommende Auslösezeit:

```php
$schedule = ScheduleManager::createFromSpec(
    scheduleId: 'mixed-schedule',
    spec: [
        'cron_expressions' => ['0 12 * * *'],  // noon daily
        'intervals' => [['every' => 'PT6H']],  // every 6 hours
        'timezone' => 'America/Chicago',
    ],
    action: [
        'workflow_type' => 'report-workflow',
        'workflow_class' => ReportWorkflow::class,
        'input' => [],
    ],
);
```

`createFromSpec` akzeptiert dieselben Lebenszyklusparameter wie `create()`
(`overlapPolicy`, `jitterSeconds`, `maxRuns`, `connection`, `queue`,
`namespace` usw.) als separate benannte Argumente.

## Überschneidungsrichtlinien {#overlap-policies}

Löst ein Zeitplan aus, während der vorherige Lauf noch aktiv ist, steuert die
Überschneidungsrichtlinie das Verhalten:

| Richtlinie | Verhalten |
|---|---|
| `Skip` | Keinen neuen Lauf starten (Standard) |
| `BufferOne` | Eine ausstehende Auslösung puffern; weitere überspringen, bis der Puffer abgearbeitet ist. Beim nächsten `tick()` nach Abschluss des aktiven Laufs wird die gepufferte Auslösung automatisch gestartet. |
| `BufferAll` | Alle ausstehenden Auslösungen ohne Obergrenze puffern; jede wird nacheinander nach Abschluss vorheriger Läufe abgearbeitet. |
| `AllowAll` | Den neuen Lauf unabhängig vom Zustand des vorherigen starten |
| `CancelOther` | Den vorherigen Lauf abbrechen und dann den neuen starten |
| `TerminateOther` | Den vorherigen Lauf beenden und dann den neuen starten |

## Zeitpläne verwalten {#managing-schedules}

### Pausieren und fortsetzen {#pause-and-resume}

```php
ScheduleManager::pause($schedule);

// The schedule will not trigger while paused.

ScheduleManager::resume($schedule);
// next_fire_at is recalculated from now.
```

### Aktualisieren {#update}

```php
ScheduleManager::update(
    $schedule,
    cronExpression: '30 3 * * *',
    timezone: 'America/Chicago',
    overlapPolicy: ScheduleOverlapPolicy::AllowAll,
    notes: 'Moved to 3:30 AM CT.',
);
```

Nur eine Änderung der Spezifikation (Cron-Ausdrücke, Intervalle oder Zeitzone) oder des Jitters berechnet `next_fire_at` neu. Andere Änderungen behalten den Wert bei und können daher keine fällige Auslösung überspringen. Das Ereignis `ScheduleUpdated` führt in `changed_fields` nur die Felder auf, deren gespeicherter Wert sich geändert hat.

Eine Aktualisierung, die nichts ändert, zeichnet kein Ereignis auf und behält `next_fire_at` einschließlich des Jitters bei. Bei einem frisch geladenen Zeitplan liefert `wasChanged()` auf dem zurückgegebenen Modell `false`.

Eine Änderung der Aktion (Workflow-Typ, Argumente, Queue-Routing oder Timeouts) verwirft Auslösungen, die unter `BufferOne` oder `BufferAll` gepuffert wurden, weil sie für die alte Aktion erfasst wurden. Jede verworfene Auslösung wird als Ereignis `ScheduleTriggerSkipped` mit dem Grund `action_changed` und ihrer `occurrence_time` aufgezeichnet.

### Löschen {#delete}

```php
ScheduleManager::delete($schedule);
```

Das Löschen erfolgt logisch: Die Zeile bleibt mit Status `deleted` und
Zeitstempel `deleted_at` bestehen. Ein gelöschter Zeitplan kann nicht pausiert,
fortgesetzt, aktualisiert oder ausgelöst werden. Die ID bleibt belegt. Siehe [Aus Konfiguration anwenden](#apply-from-configuration).

### Aus Konfiguration anwenden {#apply-from-configuration}

Deploy-Werkzeuge können bei jedem Deployment dieselben Zeitplandefinitionen anwenden. Legen Sie jeden Zeitplan an und aktualisieren Sie ihn, wenn seine ID bereits belegt ist:

```php
use Workflow\V2\Exceptions\ScheduleAlreadyExistsException;
use Workflow\V2\Support\ScheduleManager;

try {
    ScheduleManager::create(
        scheduleId: 'daily-invoice-sync',
        workflowClass: InvoiceSyncWorkflow::class,
        cronExpression: '0 2 * * *',
        timezone: 'America/New_York',
    );
} catch (ScheduleAlreadyExistsException $e) {
    if ($e->existingStatus === 'deleted') {
        throw $e; // The id belonged to a deleted schedule. Pick a new id.
    }

    ScheduleManager::update(
        ScheduleManager::findByScheduleId($e->scheduleId, $e->namespace),
        cronExpression: '0 2 * * *',
        timezone: 'America/New_York',
    );
}
```

Das erneute Anwenden einer unveränderten Definition zeichnet nichts auf, daher kann dies bei jedem Deployment laufen.

Zeitplan-IDs sind nicht wiederverwendbar. Ein gelöschter Zeitplan, auch einer, der nach Erreichen von `max_runs` gelöscht wurde, behält seine ID. Das Anlegen eines Zeitplans mit dieser ID löst `ScheduleAlreadyExistsException` mit `existingStatus` `deleted` aus. Verwenden Sie stattdessen eine neue ID.

Der native Server wendet dieselbe ID-Regel an: Das Anlegen eines Zeitplans mit einer belegten ID liefert `409 schedule_already_exists`. Seit dem nativen Server 3.6.0 ist das erneute Anwenden eines unveränderten Zeitplans ebenfalls wirkungslos: Es wird kein Ereignis `ScheduleUpdated` aufgezeichnet, und `next_fire_at` bleibt erhalten. Das Ergebnis der Antwort ist weiterhin `updated`. Native Server-Versionen vor 3.6.0 zeichnen bei jeder Aktualisierung `ScheduleUpdated` auf und berechnen `next_fire_at` neu, auch wenn sich nichts geändert hat.

### Beschreiben {#describe}

```php
$description = ScheduleManager::describe($schedule);

$description->scheduleId;      // 'daily-invoice-sync'
$description->namespace;       // 'default'
$description->status;          // ScheduleStatus::Active
$description->spec;            // ['cron_expressions' => ['0 2 * * *'], 'timezone' => 'America/New_York']
$description->overlapPolicy;   // ScheduleOverlapPolicy::Skip
$description->firesCount;      // 47
$description->nextFireAt;      // DateTimeInterface|null
$description->lastFiredAt;     // DateTimeInterface|null
$description->latestInstanceId; // 'schedule:daily-invoice-sync:...'
$description->jitterSeconds;   // 0
$description->note;            // 'Runs every night at 2 AM ET.'
$description->toArray();       // full array representation
```

### Anhand der Zeitplan-ID suchen {#find-by-schedule-id}

```php
$schedule = ScheduleManager::findByScheduleId('daily-invoice-sync');
```

## Zeitpläne auslösen {#triggering-schedules}

### Manuelle Auslösung {#manual-trigger}

```php
$instanceId = ScheduleManager::trigger($schedule);
```

Dies wertet die Überschneidungsrichtlinie sofort aus und startet, sofern
zulässig, einen neuen Workflow-Lauf. Zurückgegeben wird die Instanz-ID des
gestarteten Workflows oder `null`, wenn die Auslösung übersprungen wurde.

### Tick (alle fälligen Zeitpläne auswerten) {#tick-evaluate-all-due-schedules}

```php
$results = ScheduleManager::tick();

// Returns rows with schedule_id, instance_id, outcome, occurrence_time,
// last_fired_at, and next_fire_at when those fields apply.
```

`tick()` löst fällige Zeitpläne aus, also aktive Zeitpläne mit vergangenem
`next_fire_at`. Jeder Aufruf startet höchstens `$limit` davon
(`tick(int $limit = 100)`), die ältesten zuerst und reihum (Round-Robin) auf die
Namespaces verteilt. Fällige Zeitpläne jenseits des Limits bleiben für den
nächsten Aufruf fällig. Das Feld `occurrence_time` ist die vom Scheduler
beobachtete fällige Auslösezeit. Nach jeder Auslösung wird `next_fire_at` anhand
der aktuellen Uhrzeit auf das nächste Cron- oder Intervallvorkommnis gesetzt.

### Richtlinie für verpasste Auslösungen {#missed-fire-policy}

Die laufende Zeitplanauswertung verwendet die Semantik **einmal auslösen, dann
normal fortsetzen**. Ist der Scheduler über eine oder mehrere reguläre
Auslösezeiten hinweg ausgefallen, startet der erste Tick nach Wiederherstellung
einen Workflow für das überfällige `next_fire_at`. Er zeichnet diese fällige
Zeit als `occurrence_time` auf und setzt `next_fire_at` anhand der aktuellen
Uhrzeit weiter. Weitere reguläre Vorkommnisse während des Ausfalls werden von
der laufenden Auswertung übersprungen.

Dieselbe Regel gilt, wenn der Scheduler zwar läuft, aber nicht hinterherkommt.
Ein Zeitplan, der beim Eintreffen seiner nächsten regulären Zeit noch auf einen
Durchlauf wartet, löst einmal aus und überspringt die dazwischenliegenden
Vorkommnisse. Siehe [Durchlaufgröße und Lastspitzen](#pass-size-and-bursts).

Verwenden Sie `backfill()`, wenn jedes verpasste Vorkommnis laufen muss.
Nachholen zählt das angeforderte Zeitfenster explizit auf und zeichnet jedes
Vorkommnis separat auf.

### Artisan-Befehl {#artisan-command}

Führen Sie einen einzelnen Tick von der Befehlszeile aus:

```bash
php artisan workflow:v2:schedule-tick
php artisan workflow:v2:schedule-tick --json
php artisan workflow:v2:schedule-tick --limit=500
```

Rufen Sie diesen Befehl über Laravels Aufgabenplanung auf, um Zeitpläne
kontinuierlich auszuwerten:

```php
// app/Console/Kernel.php
$schedule->command('workflow:v2:schedule-tick')->everyMinute();
```

### Durchlaufgröße und Lastspitzen {#pass-size-and-bursts}

Jeder Durchlauf von `workflow:v2:schedule-tick` startet höchstens `limit` fällige
Zeitpläne und arbeitet unabhängig davon höchstens `limit` gepufferte Aktionen ab.
`limit` stammt aus der Option `--limit`, andernfalls aus
`workflows.v2.schedules.tick_limit` (`DW_V2_SCHEDULE_TICK_LIMIT`), und beträgt
standardmäßig 100. Ein Wert, der keine positive ganze Zahl ist, lässt den Befehl
fehlschlagen, ohne einen Zeitplan auszuwerten; er wird nie durch eine andere
Größe ersetzt. Einstellung und Option erfordern Workflow 2.16.0 oder neuer.

Beide Stapel werden reihum (Round-Robin) auf die Namespaces verteilt, die
ältesten zuerst, sodass ein ausgelasteter Namespace keinen anderen aufhalten
kann. Fällige Zeitpläne jenseits von `limit` bleiben fällig und werden vom
nächsten Durchlauf übernommen. Werden `N` Zeitpläne gleichzeitig fällig, ist
nichts Älteres fällig und gelingt jeder Start, lösen alle innerhalb von
`ceil(N / limit)` Durchläufen aus. Mit dem minütlichen Aufruf oben startet der
letzte bis zu `ceil(N / limit) - 1` Minuten nach dem ersten. Setzen Sie `limit`
auf mindestens die größte erwartete Lastspitze.

Die Schranke verlängert sich, wenn:

- ein Start fehlschlägt: Das Vorkommnis bleibt fällig und wird in späteren
  Durchläufen erneut versucht, sodass ein dauerhaft fehlschlagender Zeitplan
  weiterhin einen Platz belegt, solange er der älteste ist;
- früher fällig gewordene Zeitpläne oder weitere Zeitpläne, die fällig werden,
  bevor die Lastspitze abgearbeitet ist, zuerst ausgewählt werden;
- Ticks verspätet laufen oder ausfallen.

Bei anhaltender Überlastung löst ein Zeitplan, der über seine nächste reguläre
Zeit hinaus wartet, einmal aus und überspringt die dazwischenliegenden
Vorkommnisse, wie unter
[Richtlinie für verpasste Auslösungen](#missed-fire-policy) beschrieben.
Verwenden Sie `backfill()`, wenn diese Vorkommnisse laufen müssen.

Richten Sie Alarme auf die Betreibermetriken `schedules.missed`,
`schedules.oldest_overdue_at` und `schedules.max_overdue_ms` sowie auf Anstiege
von `schedules.failures_total` ein.

:::note Upgrade einer App, die ihre Konfiguration vor 2.16.0 veröffentlicht hat

Laravel führt die Konfiguration eines Pakets Schlüssel für Schlüssel auf oberster
Ebene mit einer veröffentlichten Konfigurationsdatei zusammen. Eine App, die
`config/workflows.php` vor 2.16.0 veröffentlicht hat, behält ihr eigenes
`v2`-Array, daher wird `DW_V2_SCHEDULE_TICK_LIMIT` nicht gelesen: Der Befehl
verwendet 100 und akzeptiert weiterhin `--limit`. Um die Einstellung zu nutzen,
veröffentlichen Sie die Konfigurationsdatei erneut oder ergänzen Sie diesen
Eintrag im `v2`-Array Ihrer veröffentlichten Datei:

```php
'schedules' => [
    'tick_limit' => env('DW_V2_SCHEDULE_TICK_LIMIT', 100),
],
```

:::

### Nativer Server {#native-server}

Der native Server 3.x wertet Zeitpläne selbst aus, daher gibt es keinen Befehl,
der ausgeführt oder eingeplant werden muss. Jeder Server-Prozess betreibt eine
Wartungsschleife: Er wartet 250 ms, arbeitet dann bis zu 100 gepufferte Aktionen
ab und startet bis zu 100 fällige Zeitpläne, sortiert nach `next_fire_at`, und
wartet anschließend erneut. Die Stapelgröße ist fest; es gibt keine Einstellung
dafür. Zeitplandurchläufe werden über Server-Knoten hinweg serialisiert, sodass
zusätzliche Knoten den Durchsatz nicht erhöhen. Eine Lastspitze von `N` fälligen
Zeitplänen löst innerhalb von `ceil(N / 100)` Durchläufen aus, in
Fälligkeitsreihenfolge.

Ein Start, den der Server ablehnt, wird als Fehlschlag aufgezeichnet, und der
Zeitplan geht zu seinem nächsten Vorkommnis über, sodass ein fehlschlagender
Zeitplan seinen Platz nicht behält. Ein Zeitplan, dessen Spezifikation nicht
ausgewertet werden kann, bleibt fällig und wird in jedem Durchlauf erneut
versucht. Der Befehl `schedule:evaluate --limit` des eingefrorenen PHP-Servers
gilt nicht für den nativen Server.

## Maximale Laufzahl {#max-runs}

Ist `maxRuns` gesetzt, führt der Zeitplan `remaining_actions` mit. Nach der
letzten erlaubten Auslösung wird er automatisch logisch gelöscht.

```php
$schedule = ScheduleManager::create(
    scheduleId: 'one-shot-retry',
    workflowClass: RetryWorkflow::class,
    cronExpression: '*/5 * * * *',
    maxRuns: 3,
);

// After 3 triggers, the schedule status becomes 'deleted'.
```

## Nachholen {#backfill}

Nachholen startet Workflows für verpasste vergangene Cron-Vorkommnisse, etwa
nach einer Pause, einem Bereitstellungsausfall oder verspäteter Erstellung:

```php
$results = ScheduleManager::backfill(
    $schedule,
    from: new DateTimeImmutable('2026-04-10 00:00:00'),
    to: new DateTimeImmutable('2026-04-14 00:00:00'),
);

// Returns: [['schedule_id' => '...', 'instance_id' => '...|null', 'cron_time' => '...'], ...]
```

Jedes verpasste Cron-Vorkommnis wird der Reihe nach ausgelöst. Die
Überschneidungsrichtlinie gilt für jedes Vorkommnis mit einer Ausnahme:
**Pufferrichtlinien (`BufferOne`, `BufferAll`) werden beim Nachholen als
`AllowAll` behandelt**. Puffern steuert den Echtzeitfluss und ist für
Nachholvorgänge bedeutungslos. Nachholen soll jedes verpasste Vorkommnis
starten, statt es in einen nie geleerten Puffer zu stellen. Sie können die
Richtlinie auch explizit überschreiben:

```php
$results = ScheduleManager::backfill(
    $schedule,
    from: new DateTimeImmutable('2026-04-10 00:00:00'),
    to: new DateTimeImmutable('2026-04-14 00:00:00'),
    overlapPolicyOverride: ScheduleOverlapPolicy::AllowAll,
);
```

Nachholen berücksichtigt `maxRuns`. Sind die verbleibenden Aktionen während
des Vorgangs ausgeschöpft, stoppt er und der Zeitplan wird automatisch gelöscht.

## Lauf-IDs {#run-ids}

Ein Lauf, der für ein Zeitplanvorkommen gestartet wird, ob durch eine geplante
Auslösung, durch Nachholen oder aus einer gepufferten Aktion, erhält eine
deterministische Workflow-Instanz-ID:

```text
schedule.ns:{namespace hash}:{schedule ID length}:{schedule ID}:backfill:{occurrence}
```

- `{namespace hash}` sind die ersten 32 Hex-Zeichen des SHA-256 des
  Namespace des Zeitplans.
- `{schedule ID length}` ist die Länge der Zeitplan-ID in Bytes.
- `{occurrence}` ist die Vorkommenszeit in Unix-Sekunden. Das Suffix lautet bei
  jedem Vorkommen `backfill`, nicht nur beim Nachholen.
- Wäre die gesamte ID länger als 191 Zeichen oder enthält die Zeitplan-ID ein
  Zeichen außerhalb von `[A-Za-z0-9._:-]`, wird der Teil
  `{schedule ID length}:{schedule ID}` durch
  `h:{SHA-256 der Zeitplan-ID}` (64 Hex-Zeichen) ersetzt.

Beispiel: Der Zeitplan `nightly` im Namespace `default` startet für die
Auslösung am 18.11.2026 um 09:00 UTC
`schedule.ns:37a8eec1ce19687d132fe29051dca629:7:nightly:backfill:1794992400`.

Der Namespace ist Teil der ID, daher starten Zeitpläne mit derselben ID in
verschiedenen Namespaces getrennte Instanzen. Ein Vorkommen, dessen Lauf bereits
gestartet wurde, wird nicht erneut gestartet; die wiederholte Auslösung wird
übersprungen und als `already_fired_occurrence` erfasst.

Wo das Format gilt:

- **Eingebettetes Workflow 2.15.15 und neuer.** Ein manuelles `trigger()` hat
  kein Vorkommen, daher endet seine ID statt mit `backfill:{occurrence}` mit der
  Auslösezeit in Unix-Millisekunden. Läufe, die frühere Releases gestartet haben,
  behalten ihre IDs der Form `schedule:{scheduleId}:{suffix}`.
- **Nativer Server 3.13.0 und neuer.** Manuelle Auslösungen haben kein Vorkommen
  und behalten vom Server erzeugte IDs. Läufe, die frühere Server-Releases
  gestartet haben, behalten ihre erzeugten IDs.

## Das Vorkommen im Workflow-Code lesen {#reading-the-occurrence-in-workflow-code}

Ein Zeitplan übergibt jedem Lauf dieselben Argumente, auch nachgeholten Läufen.
Um zu erfahren, für welches Vorkommen ein Lauf steht, rufen Sie im Workflow
`$this->scheduleOrigin()` auf. Die Methode gibt ein
`Workflow\V2\Support\ScheduleOrigin` zurück, oder `null` für einen Lauf, den
kein Zeitplan gestartet hat. Sie ist ab eingebettetem Workflow
2.30.0 verfügbar.

- `scheduleId` ist die Kennung des Zeitplans.
- `occurrenceTime` ist die vom Scheduler ausgewertete Zeit als
  `DateTimeImmutable`. Bei einem Tick ist es die Auslösezeit mit Jitter. Beim
  Nachholen ist es das aufgezählte vergangene Vorkommen. Bei einem manuellen
  `trigger()`, der kein Vorkommen hat, ist es `null`.
- `triggerNumber` gibt an, die wievielte Auslösung des Zeitplans dies war,
  beginnend bei 1.

Der Wert stammt aus dem Historienereignis `ScheduleTriggered` des Laufs selbst,
das mit dem Start des Laufs festgeschrieben wird. Er ist ab dem ersten
Workflow-Task verfügbar und bei jedem Replay gleich. Er ist weder die Startzeit
des Laufs noch `Workflow::now()` und verschiebt sich daher nicht durch Jitter,
Verzögerungen des Schedulers oder gepufferte Starts.

Ein täglicher Bericht, der den Tag vor seinem Vorkommen verarbeitet:

```php
use Workflow\V2\Workflow;

final class DailyReportWorkflow extends Workflow
{
    public function handle(): mixed
    {
        $windowEnd = $this->scheduleOrigin()?->occurrenceTime
            ?? throw new LogicException('Start this workflow from a schedule.');
        $windowStart = $windowEnd->modify('-1 day');

        return Workflow::activity(
            BuildReport::class,
            $windowStart->format(DATE_ATOM),
            $windowEnd->format(DATE_ATOM),
        );
    }
}
```

Mit dem Cron `0 0 * * *` und Jitter erfasst ein Tick, der am 2026-11-18 um
00:00:12 UTC auslöst, den Zeitraum 2026-11-17T00:00:12 bis 2026-11-18T00:00:12.
Ein Nachholvorgang für die Mitternachtsvorkommen am 1., 2. und 3. November
startet drei Läufe, deren Zeitfenster an diesen Mitternachtszeitpunkten enden,
obwohl alle drei jetzt starten.

Welche Läufe den Ursprung behalten:

- **Continue-as-new.** Der Nachfolger gehört zur selben geplanten Ausführung. Er
  zeichnet direkt nach seinem Start das `ScheduleTriggered` seines Vorgängers
  auf und liest denselben Ursprung. Der native Server tut dies seit 3.5.0.
- **Wiederholungen und Redrive.** Aktivitätswiederholungen finden innerhalb des
  Laufs statt und sehen daher denselben Ursprung. Ein von einem Zeitplan
  gestarteter Lauf wird nie als neuer Lauf wiederholt, und ein Redrive eines
  fehlgeschlagenen, von einem Zeitplan gestarteten Laufs wird mit
  `unsupported_history` abgelehnt. Kein wiederholter Lauf kann den Ursprung
  verlieren.
- **Spätere Auslösungen.** Jede Auslösung, ob Tick oder Nachholen, startet einen
  eigenen Lauf mit eigenem Ursprung.

Läufe, die gestartet wurden, bevor es diese API gab, haben das Ereignis bereits
und lesen daher ebenfalls ihren Ursprung. Historien ohne das Ereignis liefern
`null`.

Worker im Service-Modus lesen denselben Wert aus ihrem Workflow-Kontext.
Verwenden Sie sie mit nativem Server 3.13.0 oder neuer, der das von ihnen
gelesene `ScheduleTriggered`-Ereignis aufzeichnet.

- PHP-SDK 3.13.0 und neuer: `WorkflowContext::scheduleOrigin()`.
- Python-SDK 2.19.0 und neuer: `ctx.schedule_origin`.
- Rust-SDK 4.19.0 und neuer: `ctx.schedule_origin()`.

## Queue-Routing {#queue-routing}

Ist `connection` oder `queue` am Zeitplan gesetzt, werden ausgelöste Workflows
an diese Verbindung und Queue statt an den Standard der Workflow-Klasse
gesendet:

```php
$schedule = ScheduleManager::create(
    scheduleId: 'priority-sync',
    workflowClass: InvoiceSyncWorkflow::class,
    cronExpression: '0 * * * *',
    connection: 'redis',
    queue: 'high-priority',
);

// Every triggered run dispatches to redis/high-priority,
// regardless of InvoiceSyncWorkflow's default routing.
```

Die Routing-Priorität lautet: Zeitplanfelder → Workflow-Klassenstandards →
globale Queue-Konfiguration.

## Zufällige Zeitstreuung {#jitter}

Haben mehrere Zeitpläne denselben Cron-Ausdruck, lösen sie alle zum exakt
gleichen Zeitpunkt aus und erzeugen eine Lastspitze. `jitterSeconds` verteilt
Auslösungen über ein zufälliges Zeitfenster und glättet so die Last.

```php
$schedule = ScheduleManager::create(
    scheduleId: 'hourly-report',
    workflowClass: ReportWorkflow::class,
    cronExpression: '0 * * * *',
    jitterSeconds: 300, // fire within 0–300 seconds after the top of the hour
);
```

Ist `jitterSeconds` gesetzt, wird jedes berechnete `next_fire_at` um einen
Zufallswert zwischen 0 und einschließlich `jitterSeconds` verschoben. Bei jeder
Berechnung der nächsten Auslösezeit wird neu gewürfelt: nach Auslösung,
Fortsetzung oder Aktualisierung.

Die Zeitstreuung gilt nur für die in der Datenbank gespeicherte Auslösezeit der
Tick-Auswertung. Die Nachholaufzählung verwendet immer kanonische Cron-Zeiten
ohne Streuung, damit nachgeholte Vorkommnisse exakt auf Cron-Grenzen liegen.

`jitterSeconds = 0` (Standard) deaktiviert die Streuung vollständig.
Auslösezeiten entsprechen dann exakt dem Cron-Ausdruck.

## Historienereignistypen {#history-event-types}

Zeitplan-Lebenszyklusereignisse werden in zwei getrennten Ereignisströmen
aufgezeichnet:

- **Workflow-Laufabstammung.** Löst ein Zeitplan einen Workflow aus, wird dessen Historie (`workflow_history_events`) ein Ereignis `ScheduleTriggered` angefügt. So erhält der Lauf eine überprüfbare Verknüpfung zu seinem auslösenden Zeitplan.
- **Zeitplan-Auditstrom.** Jeder Lebenszyklusübergang wird im Auditprotokoll des jeweiligen Zeitplans (`workflow_schedule_history_events`) unter monoton steigendem `sequence` aufgezeichnet. Der Auditstrom ist maßgeblich dafür, was mit dem Zeitplan geschah. Die Laufhistorie ist maßgeblich dafür, warum dieser Lauf gestartet wurde.

Beide Ströme verwenden dasselbe Enum `HistoryEventType` und dieselbe
Payload-Schlüsselregistrierung `HistoryEventPayloadContract`. Ereignisnamen
und Payload-Formen bleiben dadurch stromübergreifend synchron.

### Laufabstammungsereignis (am gestarteten Workflow-Lauf) {#run-lineage-event-on-the-started-workflow-run}

`ScheduleTriggered` wird der Historie des ausgelösten Workflow-Laufs mit
folgenden Payload-Schlüsseln angefügt:

- `schedule_id`: die für Benutzer sichtbare Zeitplankennung.
- `schedule_ulid`: der interne ULID-Primärschlüssel des Zeitplans.
- `cron_expression`, `timezone`, `overlap_policy`: primärer Cron-Ausdruck, IANA-Zeitzone und aktive Überschneidungsrichtlinie zum Auslösezeitpunkt.
- `trigger_number`: Nummer dieser Auslösung, beginnend bei 1.
- `occurrence_time`: die vom Scheduler ausgewertete Auslösezeit. Tick-Auslösungen zeichnen das fällige `next_fire_at` auf; Nachholauslösungen das aufgezählte Nachholvorkommnis. Bei aktivierter Streuung enthält der Tick-Wert die im Zeitplan gespeicherte gestreute Auslösezeit.

### Zeitplan-Auditstrom (am Zeitplan selbst) {#schedule-audit-stream-on-the-schedule-itself}

Jeder Lebenszyklusübergang wird im eigenen Auditstrom des Zeitplans
aufgezeichnet. Sequenzen beginnen bei `1` für `ScheduleCreated` und steigen
pro Zeitplan monoton.

| Ereignis | Aufzeichnungszeitpunkt | Payload-Schlüssel |
| --- | --- | --- |
| `ScheduleCreated` | Zeitplan wurde erstellt | `spec`, `action`, `overlap_policy`, `next_fire_at`, `command_context` |
| `SchedulePaused` | Zeitplan wurde pausiert | `reason`, `paused_at`, `command_context` |
| `ScheduleResumed` | Zeitplan wurde fortgesetzt | `next_fire_at`, `command_context` |
| `ScheduleUpdated` | Cron, Zeitzone, Spezifikation, Aktion oder Richtlinie wurde geändert | `changed_fields`, `spec`, `action`, `overlap_policy`, `next_fire_at`, `command_context` |
| `ScheduleTriggered` | Ein Workflow-Lauf wurde aus dem Zeitplan gestartet | `workflow_instance_id`, `workflow_run_id`, `outcome`, `effective_overlap_policy`, `trigger_number`, `occurrence_time`, `command_context` |
| `ScheduleTriggerSkipped` | Auslösung wurde wegen Überschneidungsrichtlinie, nicht auslösbarem Status oder ausgeschöpfter Aktionen übersprungen | `reason`, `skipped_trigger_count`, `last_skipped_at`, `occurrence_time`, `command_context` |
| `ScheduleDeleted` | Zeitplan wurde durch explizites Löschen oder Ausschöpfen von `max_runs` logisch gelöscht (`reason: max_runs_exhausted`) | `reason`, `deleted_at`, `command_context` |

`command_context` enthält die von `ScheduleManager` aufgezeichneten Attribute
für Principal, Anfrage-ID, Quelle und Begründung, wenn der Aufrufer einen
`CommandContext` übergibt. Er ist optional. Ereignisse ohne Kontext lassen den
Schlüssel weg, statt einen leeren Wert zu schreiben.

### Stabilität des Payload-Vertrags {#payload-contract-stability}

Die Payload-Schlüssel beider obigen Tabellen sind in
`Workflow\V2\Support\HistoryEventPayloadContract` deklariert, werden bei jedem
Schreibzugriff geprüft und durch Tests im Workflow-Paket festgelegt. Ein neuer
Schlüssel in einem Zeitplanereignis ändert das Übertragungsformat und folgt den
Regeln für Historienereignisänderungen im
[Versionskompatibilitätsvertrag](../compatibility.md).

### Aufbewahrung {#retention}

In eingebetteten Laravel-Anwendungen behält Workflow ab Version 2.29.0 standardmäßig bis zu 1.000
Audit-Snapshots pro Zeitplan. Das erste Ereignis, gewöhnlich `ScheduleCreated`, und die neuesten
Ereignisse behalten ihre ursprünglichen Sequenznummern. Für eine andere Obergrenze setzen Sie
`DW_V2_SCHEDULE_AUDIT_HISTORY_LIMIT` oder `workflows.v2.schedules.audit_history_limit` auf eine
ganze Zahl ab 2.

Beim Anhängen eines Auditereignisses werden bis zu 100 alte Snapshots entfernt. Um den Verlauf eines
bestehenden Zeitplans manuell zu kürzen, wiederholen Sie diesen Befehl, bis `retained_events` den
Wert von `configured_limit` erreicht oder unterschreitet.

```sh
php artisan workflow:v2:schedule-audit-prune --namespace=orders --schedule=daily-invoices
```

Wenn Sie einen Zeitplan über die API löschen, wird `ScheduleDeleted` aufgezeichnet. Der aufbewahrte
Auditverlauf und die Ausführungsbelege bleiben erhalten. Sobald der Zeitplandatensatz physisch
gelöscht ist, können Sie seine verwaisten Einträge im betreffenden Namespace entfernen.

```sh
php artisan workflow:v2:schedule-audit-prune --namespace=orders --limit=500
```

Das Limit gilt für Auditereignisse und Ausführungsbelege zusammen. Wiederholen Sie den Befehl, bis
sowohl `audit_events_deleted` als auch `occurrences_deleted` den Wert 0 haben. Für Altdaten mit
SQL-`NULL` als Namespace verwenden Sie `--null-namespace` anstelle von `--namespace`.

Führen Sie vor dem Aktivieren der Obergrenze die Migration für Zeitplanvorkommen aus und stoppen Sie
ältere Scheduler und Prozesse, die Zeitpläne schreiben. Setzen Sie bei einer schrittweisen
Aktualisierung `workflows.v2.schedules.audit_history_limit` auf PHP-`null`, bis diese Prozesse
beendet sind. Beim Kürzen des Verlaufs bleiben Ausführungsbelege erhalten und verhindern doppelte
Starts. [Anleitung zur
Aktualisierung](https://github.com/durable-workflow/workflow/releases/tag/2.29.0)

### Sichtbarkeit {#visibility}

Der Auditstrom ist über jede Betreiberoberfläche zugänglich:

- **Im Prozess (Eloquent).** `WorkflowSchedule::historyEvents()` (aufgelöst über `ConfiguredV2Models::query(
  'schedule_history_event_model', ...)`) liefert den Strom eines Zeitplans innerhalb der Hostanwendung.
- **Waterline-HTTP.** `GET /waterline/api/v2/schedules/{scheduleId}/history` liefert den Strom mit `limit` (1–500, Standard 100) und Cursor-Paginierung über `after_sequence`. Die Antwort ist auf Waterlines Namespace beschränkt. Mehrmandantenbereitstellungen sehen dadurch nur Auditzeilen ihres Mandanten.
- **Waterline-Oberfläche.** Die Aktion **Historie** in jeder Zeile des Zeitplanregisters öffnet ein Dialogfenster mit dem Strom dieses Zeitplans. Ereignisse zeigen Sequenz, aufgezeichneten Zeitstempel, Ereignistyp, verknüpfte Workflow-Instanz- und Lauf-IDs sowie formatierten Payload. **Mehr laden** rückt den Cursor in Stapeln zu 100 weiter.
- **HTTP des eigenständigen Servers.** `GET /api/schedules/{scheduleId}/history` liefert denselben Strom mit demselben Paginierungsvertrag und denselben `X-Namespace`-Regeln. Die Historie bleibt nach logischem Löschen eines Zeitplans verfügbar, da Betreiber die Auditspur zur Rekonstruktion entfernter Zeitpläne benötigen.
- **CLI.** `dw schedule:history <schedule-id>` gibt den Strom als Tabelle (`Seq`, `Event`, `Recorded At`, `Workflow Refs`) mit dem Hinweis **More events available** aus, wenn `has_more` wahr ist. `--limit` und `--after-sequence` werden an den Server-Endpunkt weitergereicht. `--all` durchläuft alle verbleibenden Ereignisse. `--output=json` / `--output=jsonl` erzeugen strukturierte Ausgabe. `jsonl` lässt den Cursor-Umschlag weg, sodass jede Zeile ein eigenständiges Ereignis ist.
- **Python-SDK.** `Client.get_schedule_history(schedule_id, *, limit=None,
  after_sequence=None)` liefert eine einzelne `ScheduleHistoryPage`. `Client.iter_schedule_history(schedule_id, *, limit=None, after_sequence=None)` ist ein `AsyncIterator[ScheduleHistoryEvent]`, der mit denselben Schlüsselwortargumenten durch den gesamten Strom blättert. `ScheduleHandle` bietet passende Komfortmethoden `.history(...)` und `.iter_history(...)`. `limit` wird serverseitig auf 1 bis 500 begrenzt (Standard 100). `after_sequence` ist ein nicht negativer Cursor aus `next_cursor` der vorherigen Seite.

Alle diese Oberflächen lesen dieselbe Tabelle
`workflow_schedule_history_events`. Der Vertrag unter
[Stabilität des Payload-Vertrags](#payload-contract-stability) gilt unabhängig
von der gewählten Oberfläche.

### Migrationsverhalten für ältere Zeitpläne {#migration-behavior-for-pre-audit-schedules}

Der Zeitplan-Auditstrom wurde zusammen mit der Tabelle
`workflow_schedule_history_events` eingeführt. Zuvor erstellte Zeitpläne
erhalten kein rückwirkendes `ScheduleCreated`. `ScheduleManager` zeichnet
Auditereignisse nur bei tatsächlichen Lebenszyklusübergängen auf. Die Migration
erzeugt kein nachgetragenes Ereignis für bestehende Zeitpläne.

Für Betreiber bedeutet das:

- Der Strom eines bestehenden Zeitplans bleibt bis zum nächsten Lebenszyklusübergang leer. Pausieren, Fortsetzen, Aktualisieren, Auslösen, Überspringen einer Auslösung oder Löschen fügt ab dann normal Ereignisse an.
- Sequenznummern beginnen weiterhin bei `1` und steigen pro Zeitplan monoton. Ist das erste aufgezeichnete Ereignis eines bestehenden Zeitplans `SchedulePaused`, hat diese Zeile `sequence = 1`. Das Fehlen eines vorherigen `ScheduleCreated` ist erwartet.
- `ScheduleTriggered` und `ScheduleTriggerSkipped` werden bei jeder Tick-Auswertung des Zeitplans geschrieben. Jeder nach der Migration im Cron-Takt auslösende Zeitplan sammelt deshalb ohne Betreibereingriff Auditzeilen.
- Zur Aufnahme eines Zeitplans in den Auditstrom ist keine Aktion nötig. Er ist immer aktiv und hat nur bis zum ersten Ereignis nach der Migration keine Zeilen.

## Übersprungene Auslösungen nachverfolgen {#skip-tracking}

Wird eine Auslösung wegen Überschneidungsrichtlinie, nicht auslösbarem Status
oder ausgeschöpfter Aktionen übersprungen, führt der Zeitplan dies mit:

- `last_skip_reason`: Grund der letzten übersprungenen Auslösung, etwa `overlap_policy_skip`, `status_not_triggerable`, `remaining_actions_exhausted`.
- `last_skipped_at`: Zeitpunkt des Überspringens.
- `skipped_trigger_count`: Gesamtzahl übersprungener Auslösungen.

Diese Felder sind in `ScheduleManager::describe()` und der
Waterline-Zeitplandetail-API enthalten.

## Namespace-Beschränkung {#namespace-scoping}

Zeitpläne gehören zu einem Namespace. Wird `namespace` an `create()` oder
`createFromSpec()` übergeben, ist der Zeitplan auf diesen Namespace beschränkt.
Andernfalls erbt er das konfigurierte `workflows.v2.namespace`, standardmäßig
`'default'`.

Zeitplan-IDs sind innerhalb eines Namespace eindeutig. Dieselbe `scheduleId`
kann in verschiedenen Namespaces konfliktfrei existieren.

Der Standard-PHP-Zeitplanstarter übergibt den gespeicherten Namespace an
Workflow-Instanz, Lauf und dauerhafte Aufgaben. Eine spätere Änderung des
Anwendungs-Standard-Namespace verschiebt die Ausführungen eines vorhandenen
Zeitplans nicht. Verwenden Sie Workflow 2.4.2 oder neuer für diese
Namespace-Weitergabe.

```php
$schedule = ScheduleManager::create(
    scheduleId: 'daily-sync',
    workflowClass: SyncWorkflow::class,
    cronExpression: '0 2 * * *',
    namespace: 'billing',
);

// Find by schedule ID within a namespace:
$found = ScheduleManager::findByScheduleId('daily-sync', namespace: 'billing');
```

Ist Waterline mit einem Namespace (`waterline.namespace`) konfiguriert,
beschränken sich Zeitplanlisten- und Detailendpunkte automatisch darauf.
Mehrmandantenbereitstellungen zeigen dadurch nur Zeitpläne des Betreiber-Namespace.

## Datenbank {#database}

Die Zeitplantabelle (`workflow_schedules`) wird durch Migration
`2026_04_14_000157` erstellt. Die Modellklasse ist über
`workflows.v2.schedule_model` konfigurierbar.

Wenn Ihre Bereitstellung Paket- und Anwendungsmigrationen zusammen ausführt,
erkennt Migration 157 eine bereits vorhandene Tabelle `workflow_schedules`
und behandelt sie entsprechend: Entspricht sie bereits dem Paketschema,
bleibt sie unverändert. Wurde sie von einer früheren Übergangsmigration mit
anderem Schema erstellt, wird sie ersetzt.
