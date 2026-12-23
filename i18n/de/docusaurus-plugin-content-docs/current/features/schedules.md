---
sidebar_position: 20
title: Zeitpläne
description: Starten Sie Workflow-Läufe nach einem Cron- oder Intervall-Zeitplan, den der Durable Workflow Server speichert und auslöst, mit Überschneidungsrichtlinien, Jitter, Nachholen und dem Zeitplanursprung, aus den SDKs für Go, PHP, Python, Rust und TypeScript und der dw-CLI.
tags:
  - schedules
  - cron
  - workflows
keywords:
  - Workflow-Zeitplan
  - Cron-Workflow
  - Zeitplan nachholen
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Zeitpläne {#schedules}

Ein Zeitplan startet einen Workflow-Lauf nach einem wiederkehrenden Takt. Er
ist ein benanntes, dauerhaftes Objekt in einem Namespace: Der Server speichert
ihn, berechnet, wann er als Nächstes fällig ist, und startet jeden Lauf
selbst. Kein Worker und kein Cron-Daemon muss laufen, damit ein Zeitplan
auslöst, allerdings muss ein Worker die Task-Queue der Aktion abfragen, damit
die gestarteten Läufe vorankommen.

## Was der Server aufzeichnet {#what-the-server-records}

`POST /api/schedules` erstellt einen Zeitplan aus:

- einer **Spezifikation**: einem oder mehreren `cron_expressions`, einem oder
  mehreren `intervals` oder beidem, dazu einer IANA-`timezone` für
  Cron-Ausdrücke. Eine Spezifikation ohne beides wird mit
  `422 invalid_schedule_spec` abgelehnt, ein ungültiger Cron-Ausdruck mit
  `422 invalid_cron_expression`;
- einer **Aktion**: dem zu startenden `workflow_type`, seiner `task_queue`,
  seinem `input` und optionalen `execution_timeout_seconds` und
  `run_timeout_seconds` (mindestens 1) für jeden Lauf, den sie startet;
- optionalen Einstellungen: einer `schedule_id` mit bis zu 128 Zeichen (der
  Server erzeugt eine, wenn Sie sie weglassen), einer `overlap_policy`
  (standardmäßig `skip`), `jitter_seconds` von 0 bis 3.600, `max_runs`, einem
  `memo`, das auf jeden gestarteten Lauf kopiert wird, einer `note` mit bis zu
  1.000 Zeichen und `paused`.

Ein zweiter Zeitplan mit derselben ID im Namespace wird mit
`409 schedule_already_exists` abgelehnt, und eine unbekannte ID gibt
`404 schedule_not_found` zurück. `search_attributes` werden wie beim Start eines Workflows gegen die im
Namespace registrierten Suchattribute geprüft und auf jeden Lauf kopiert, den
der Zeitplan startet. Ein Update mit `search_attributes` ersetzt sie für
spätere Läufe, ein leerer Wert entfernt sie. Eine `query` der Zeitplanliste kann
nach ihnen filtern.

Jede Lebenszyklusänderung wird im eigenen Auditstrom des Zeitplans
aufgezeichnet, und jeder Lauf, den ein Zeitplan startet, zeichnet ein
`ScheduleTriggered`-Ereignis auf; siehe [Historie](#history-event-types).

## Einen Zeitplan erstellen {#creating-a-schedule}

Jedes Beispiel erstellt `nightly-report`, der `reports.daily` in der Queue
`reports` um 02:00 Uhr New Yorker Zeit startet, eine Nacht überspringt, wenn
der vorherige Lauf noch offen ist, und den Start über fünf Minuten streut.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package reports

import (
	"context"
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/client"
)

type Report struct {
	Kind string
}

var DailyReport = dw.Workflow[Report, string]("reports.daily")

func createNightlyReport(ctx context.Context, c *client.Client) error {
	action, err := client.ScheduleWorkflow(DailyReport, "reports", Report{Kind: "nightly"})
	if err != nil {
		return err
	}
	_, err = c.CreateSchedule(ctx, client.ScheduleOptions{
		ID: "nightly-report",
		Spec: client.ScheduleSpec{
			CronExpressions: []string{"0 2 * * *"},
			Timezone:        "America/New_York",
		},
		Action:        action,
		OverlapPolicy: client.ScheduleOverlapSkip,
		Jitter:        5 * time.Minute,
	})
	return err
}
```

`c.Schedule(id)` gibt ein Handle für einen bestehenden Zeitplan zurück, mit
`Describe`, `Update`, `Pause`, `Resume`, `Trigger`, `Backfill`, `History` und
`Delete`.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Client;
use DurableWorkflow\Model\ScheduleAction;
use DurableWorkflow\Model\ScheduleSpec;

function createNightlyReport(Client $client): void
{
    $client->createSchedule(
        spec: new ScheduleSpec(
            cronExpressions: ['0 2 * * *'],
            timezone: 'America/New_York',
        ),
        action: new ScheduleAction(
            workflowType: 'reports.daily',
            taskQueue: 'reports',
            input: ['nightly'],
        ),
        scheduleId: 'nightly-report',
        overlapPolicy: 'skip',
        jitterSeconds: 300,
    );
}
```

`createSchedule()` gibt ein `ScheduleHandle` zurück;
`$client->scheduleHandle($id)` gibt eines für einen bestehenden Zeitplan
zurück.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Client, ScheduleAction, ScheduleSpec


async def create_nightly_report(client: Client) -> None:
    await client.create_schedule(
        schedule_id="nightly-report",
        spec=ScheduleSpec(cron_expressions=["0 2 * * *"], timezone="America/New_York"),
        action=ScheduleAction(
            workflow_type="reports.daily",
            task_queue="reports",
            input=["nightly"],
        ),
        overlap_policy="skip",
        jitter_seconds=300,
    )
```

`client.get_schedule_handle(schedule_id)` gibt ein Handle für einen
bestehenden Zeitplan zurück.

</TabItem>
<TabItem value="rust" label="Rust">

`Client::create_schedule` erstellt einen Zeitplan und gibt einen
`ScheduleHandle` zurück, der ihn beschreibt, aktualisiert, pausiert,
fortsetzt, auslöst, nachholt, seine Historie liest und ihn löscht.
`Client::schedule_handle` adressiert einen bestehenden Zeitplan, und
`Client::list_schedules` blättert seitenweise durch die Zeitpläne; siehe das
[Rust-SDK](https://rust.durable-workflow.com/).

```rust
use durable_workflow::{
    Client, ScheduleAction, ScheduleOptions, ScheduleOverlapPolicy, ScheduleSpec,
};

let schedule = client
    .create_schedule(
        ScheduleOptions::new(
            ScheduleSpec::new().cron("0 2 * * *").timezone("America/New_York"),
            ScheduleAction::new("reports.daily", serde_json::json!([]))?
                .task_queue("reports"),
        )
        .schedule_id("nightly-report")
        .overlap_policy(ScheduleOverlapPolicy::Skip)
        .jitter_seconds(300),
    )
    .await?;
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="create-nightly-report.ts"
import { Client } from '@durable-workflow/sdk/client';

export async function createNightlyReport(client: Client): Promise<void> {
  await client.createSchedule({
    scheduleId: 'nightly-report',
    spec: { cronExpressions: ['0 2 * * *'], timezone: 'America/New_York' },
    action: { workflow: 'reports.daily', taskQueue: 'reports', args: ['nightly'] },
    overlapPolicy: 'skip',
    jitterSeconds: 300,
  });
}
```

`client.scheduleHandle(id)` gibt ein Handle für einen bestehenden Zeitplan
zurück. Dessen `history()` durchläuft die Audithistorie des Zeitplans, auch
nachdem der Zeitplan gelöscht wurde.

</TabItem>
</Tabs>

Die `dw`-CLI verwaltet dieselben Zeitpläne mit `dw schedule:create`, `list`,
`describe`, `update`, `pause`, `resume`, `trigger`, `backfill` und `delete`;
siehe die [CLI-Referenz](../polyglot/cli-reference.md).

## Spezifikationen {#specs}

### Cron-Ausdrücke und Zeitzonen {#time-zones-and-daylight-saving-time}

Cron-Ausdrücke wählen lokale Uhrzeiten in der `timezone` des Zeitplans aus.
Für Zeitumstellungen gelten diese Regeln:

- Wenn das Stundenfeld bestimmte Stunden auswählt, löst eine lokale Uhrzeit,
  die sich beim Zurückstellen der Uhr wiederholt, einmal aus, bei ihrem ersten
  Vorkommen. In New York löst `30 1 * * *` an diesem Tag um 01:30 EDT aus.
- Eine lokale Uhrzeit, die beim Vorstellen der Uhr übersprungen wird, löst
  einmal aus, verschoben um die Größe der Lücke. New York `30 2 * * *` löst an
  diesem Tag um 03:30 aus.
- Ein Stundenfeld, das jede Stunde auswählt, etwa `*`, `*/1`, `0-23` oder
  `@hourly`, behält während der wiederholten Stunde das Verhalten nach
  verstrichener Zeit bei, sodass `*/15 * * * *` weiterhin alle 15 echten
  Minuten auslöst.

Verwenden Sie `UTC`, um lokale Zeitumstellungen zu vermeiden, oder ein
Intervall, wenn eine feste verstrichene Dauer wichtiger ist als die lokale
Uhrzeit.

### Intervalle {#interval-based-schedules}

Ein Intervall löst nach jeder festen Dauer aus, ausgerichtet an der
Unix-Epoche plus einem optionalen Versatz. Der Server speichert beides als
ISO-8601-Dauern, etwa `PT30M` oder `P1D`. Ein stündliches Intervall mit einem
Versatz von fünf Minuten löst jede Stunde um `:05` aus.

| SDK | Intervall |
| --- | --- |
| Go | `client.ScheduleInterval{Every: time.Hour, Offset: 5 * time.Minute}` |
| PHP | `['every' => 'PT1H', 'offset' => 'PT5M']` |
| Python | `{"every": "PT1H", "offset": "PT5M"}` |
| TypeScript | `{ everySeconds: 3600, offsetSeconds: 300 }` |
| CLI | `--interval=PT1H` |

Eine Spezifikation mit mehreren Cron-Ausdrücken und Intervallen löst zum
frühesten kommenden Zeitpunkt über alle hinweg aus.

## Überschneidungsrichtlinien {#overlap-policies}

Wenn ein Zeitplan auslöst, während der zuletzt von ihm gestartete Lauf noch
offen ist, entscheidet die Überschneidungsrichtlinie, was geschieht:

| Richtlinie | Verhalten |
| --- | --- |
| `skip` | Keinen Lauf starten; das Überspringen aufzeichnen. Der Standard. |
| `buffer_one` | Einen Start zurückhalten, bis der offene Lauf geschlossen wird; weitere Auslösungen werden als `buffer_full` übersprungen. |
| `buffer_all` | Jeden Start zurückhalten und sie nacheinander ausführen, sobald jeweils ein Lauf geschlossen wird. |
| `cancel_other` | Den offenen Lauf abbrechen, ihn aufräumen lassen, dann den neuen starten. |
| `terminate_other` | Den offenen Lauf beenden, dann den neuen starten. |
| `allow_all` | Den neuen Lauf in jedem Fall starten. |

Bei `cancel_other` wartet der Start, bis der offene Lauf geschlossen ist, höchstens
10 Minuten. Löst der Zeitplan in dieser Zeit noch einmal aus, tritt der neuere Start
an die Stelle des wartenden, der als übersprungen aufgezeichnet wird.
`terminate_other` schließt den offenen Lauf sofort. Siehe
[Einen Workflow abbrechen](./cancel-and-terminate.md).
Der Go-Client benennt die Richtlinien `client.ScheduleOverlapSkip`,
`ScheduleOverlapBufferOne` und so weiter; die anderen Clients nehmen die
Strings entgegen.

## Einen Zeitplan verwalten {#managing-schedules}

| Operation | Route | Wirkung |
| --- | --- | --- |
| Beschreiben | `GET /api/schedules/{id}` | Spezifikation, Aktion, Richtlinien, Status, nächste Auslösezeit, letzte Aktionen und Zähler. |
| Auflisten | `GET /api/schedules` | Filtert nach `status`, `workflow_type` und `query`, standardmäßig 50 pro Seite, höchstens 200. |
| Aktualisieren | `PUT /api/schedules/{id}` | Ersetzt die gesendeten Felder. Bereits gestartete Läufe behalten ihre Einstellungen. |
| Pausieren | `POST /api/schedules/{id}/pause` | Beendet das Auslösen, mit optionaler Notiz. |
| Fortsetzen | `POST /api/schedules/{id}/resume` | Berechnet die nächste Auslösezeit ab jetzt. Während der Pause verpasste Auslösungen laufen nicht; holen Sie sie bei Bedarf nach. |
| Auslösen | `POST /api/schedules/{id}/trigger` | Löst jetzt einmal aus, mit optionaler Überschneidungsrichtlinie für diese Auslösung. |
| Nachholen | `POST /api/schedules/{id}/backfill` | Löst jedes Vorkommen zwischen einer Start- und einer Endzeit aus. |
| Historie | `GET /api/schedules/{id}/history` | Der Auditstrom des Zeitplans. |
| Löschen | `DELETE /api/schedules/{id}` | Hält den Zeitplan an. Von ihm gestartete Läufe laufen weiter. |

## Wenn ein Zeitplan auslöst {#triggering-schedules}

### Richtlinie für verpasste Auslösungen {#missed-fire-policy}

Das reguläre Auslösen folgt dem Prinzip **einmal auslösen, dann fortsetzen**.
War der Server über eine oder mehrere Auslösezeiten hinweg ausgefallen oder
kam er nicht hinterher, startet der nächste Durchlauf einen Lauf für die
überfällige Zeit, zeichnet diese Zeit als seine `occurrence_time` auf und
berechnet die nächste Auslösezeit anhand der aktuellen Uhr. Vorkommen
dazwischen werden übersprungen. Verwenden Sie [Nachholen](#backfill), wenn
jedes verpasste Vorkommen laufen muss.

### Durchlaufgröße und Lastspitzen {#pass-size-and-bursts}

Jeder Server-Prozess führt eine Wartungsschleife aus: Er wartet 250 ms, dann
arbeitet er bis zu 100 gepufferte Starts ab und startet bis zu 100 fällige
Zeitpläne, den ältesten `next_fire_at` zuerst. Die Stapelgröße ist fest.
Zeitplandurchläufe werden über Server-Knoten hinweg serialisiert, sodass
zusätzliche Knoten den Durchsatz nicht erhöhen. Eine Spitze von `N`
gleichzeitig fälligen Zeitplänen löst innerhalb von `ceil(N / 100)`
Durchläufen in Fälligkeitsreihenfolge aus.

Ein Start, den der Server ablehnt, wird als Fehlschlag aufgezeichnet, und der
Zeitplan geht zu seinem nächsten Vorkommen über. Ein Zeitplan, dessen
Spezifikation sich nicht auswerten lässt, bleibt fällig und wird bei jedem
Durchlauf erneut versucht. Richten Sie Alarme auf die Operator-Metriken
`schedules.missed`, `schedules.oldest_overdue_at` und
`schedules.max_overdue_ms` sowie auf Anstiege von `schedules.failures_total`
ein.

### Jitter {#jitter}

Zeitpläne mit demselben Cron-Ausdruck lösen alle im selben Moment aus. Setzen
Sie `jitter_seconds`, um jede Auslösung um einen zufälligen Betrag zwischen 0
und dieser Anzahl Sekunden zu verzögern. Die Verzögerung wird jedes Mal neu
gezogen, wenn die nächste Auslösezeit berechnet wird: nach einer Auslösung,
einem Fortsetzen oder einer Aktualisierung. Nachholen ignoriert den Jitter und
verwendet die exakten Vorkommenszeiten.

### Maximale Laufzahl {#max-runs}

Mit `max_runs` zählt der Zeitplan seine verbleibenden Starts herunter. Nach
dem letzten löscht der Server den Zeitplan und zeichnet `ScheduleDeleted` mit
dem Grund `max_runs_exhausted` auf.

### Übersprungene Auslösungen {#skip-tracking}

Eine Auslösung, die keinen Lauf startet, zeichnet `ScheduleTriggerSkipped` mit
einem Grund auf: `overlap_policy_skip`, `buffer_full`,
`status_not_triggerable` (der Zeitplan ist pausiert oder gelöscht),
`remaining_actions_exhausted` oder `already_fired_occurrence` (der Lauf für
dieses Vorkommen wurde bereits gestartet). Die Beschreibung zeigt die Anzahl
der übersprungenen Auslösungen und den letzten Grund.

## Nachholen {#backfill}

Nachholen startet einen Lauf für jedes Vorkommen der Spezifikation in einem
vergangenen Zeitfenster, etwa nach einer Pause, einem Ausfall oder einer
verspäteten Erstellung. Jedes Vorkommen verwendet seine exakte Zeit ohne
Jitter. Die Überschneidungsrichtlinie gilt für jedes Vorkommen, mit der
Ausnahme, dass `buffer_one` und `buffer_all` wie `allow_all` wirken, weil ein
Nachholvorgang jedes Vorkommen starten statt einreihen soll. Sie können eine
Richtlinie für den gesamten Nachholvorgang übergeben. Ein Zeitfenster mit mehr
als 10.000 Vorkommen wird mit `422 backfill_range_too_large` abgelehnt, und
ein Nachholvorgang endet, wenn `max_runs` aufgebraucht ist.

| SDK | Nachholen |
| --- | --- |
| Go | `handle.Backfill(ctx, start, end, client.ScheduleOverlapAllowAll)` |
| PHP | `$handle->backfill('2026-11-01T00:00:00Z', '2026-11-04T00:00:00Z')` |
| Python | `await handle.backfill(start_time="2026-11-01T00:00:00Z", end_time="2026-11-04T00:00:00Z")` |
| TypeScript | `await handle.backfill(start, end)` mit `Date`-Werten |
| CLI | `dw schedule:backfill nightly-report --start-time=... --end-time=...` |

## Lauf-IDs {#run-ids}

Ein Lauf, der für ein Vorkommen gestartet wird, durch eine reguläre
Auslösung, einen Nachholvorgang oder einen gepufferten Start, erhält eine
deterministische Workflow-ID:

```text
schedule.ns:{namespace hash}:{schedule ID length}:{schedule ID}:backfill:{occurrence}
```

- `{namespace hash}` sind die ersten 32 Hex-Zeichen des SHA-256 des
  Namespace.
- `{schedule ID length}` ist die Länge der Zeitplan-ID in Bytes.
- `{occurrence}` ist die Vorkommenszeit in Unix-Sekunden. Das Suffix lautet
  bei jedem Vorkommen `backfill`, nicht nur beim Nachholen.
- Wäre die gesamte ID länger als 191 Zeichen oder enthält die Zeitplan-ID ein
  Zeichen außerhalb von `[A-Za-z0-9._:-]`, wird der Teil
  `{schedule ID length}:{schedule ID}` zu
  `h:{SHA-256 of the schedule ID}`.

Zum Beispiel startet der Zeitplan `nightly` im Namespace `default` bei einer
Auslösung am 18.11.2026 um 09:00 UTC
`schedule.ns:37a8eec1ce19687d132fe29051dca629:7:nightly:backfill:1794992400`.
Da die ID aus dem Vorkommen abgeleitet ist, startet dasselbe Vorkommen nie
zweimal. Eine manuelle Auslösung hat kein Vorkommen und erhält eine erzeugte
ID.

## Das Vorkommen im Workflow-Code lesen {#reading-the-occurrence}

Ein Zeitplan übergibt jedem Lauf dieselbe Eingabe. Um zu erfahren, für welches
Vorkommen ein Lauf steht, lesen Sie im Workflow-Code den Zeitplanursprung. Er
stammt aus dem eigenen `ScheduleTriggered`-Ereignis des Laufs, ist daher bei
jedem Replay gleich und verschiebt sich nicht durch Jitter,
Server-Verzögerungen oder gepufferte Starts. Seine Vorkommenszeit ist bei einer
manuellen Auslösung leer, und der Ursprung ist bei einem Lauf leer, den kein
Zeitplan gestartet hat.

| SDK | Zeitplanursprung |
| --- | --- |
| Go | `origin, ok := workflow.ScheduleOriginOf(ctx)`, mit `ScheduleID`, `OccurrenceTime` und `TriggerNumber` |
| PHP | `$context->scheduleOrigin()` gibt einen `ScheduleOrigin` mit `scheduleId`, `occurrenceTime` und `triggerNumber` oder `null` zurück |
| Python | `ctx.schedule_origin` hat `schedule_id`, `occurrence_time` und `trigger_number` oder ist `None` |
| Rust | `ctx.schedule_origin()?` gibt `Option<ScheduleOrigin>` mit `schedule_id`, `occurrence_time` und `trigger_number` zurück |
| TypeScript | `ctx.scheduleOrigin()` gibt einen `ScheduleOrigin` mit `scheduleId`, `occurrenceTime` und `triggerNumber` oder `null` zurück |

Ein täglicher Bericht kann zum Beispiel die 24 Stunden vor seiner
Vorkommenszeit abdecken, sodass ein Nachholvorgang über drei vergangene
Mitternächte drei verschiedene Berichte erstellt, obwohl alle drei Läufe jetzt
starten. Ein Lauf, der als neuer Lauf fortgesetzt wird, behält seinen
Ursprung: Der Server kopiert das `ScheduleTriggered`-Ereignis in den neuen
Lauf.

## Historie {#history-event-types}

Der Lauf, den ein Zeitplan startet, zeichnet `ScheduleTriggered` mit
`schedule_id`, `overlap_policy`, `trigger_number`, `cron_expression`,
`timezone` und `occurrence_time` auf.

Der Auditstrom des Zeitplans, den Sie über die History-Route lesen, zeichnet
jede Lebenszyklusänderung mit einer Sequenznummer auf, die bei 1 beginnt:

| Ereignis | Wann |
| --- | --- |
| `ScheduleCreated` | Der Zeitplan wurde erstellt. |
| `SchedulePaused`, `ScheduleResumed` | Er wurde pausiert oder fortgesetzt. |
| `ScheduleUpdated` | Seine Spezifikation, Aktion oder Richtlinien haben sich geändert. |
| `ScheduleTriggered` | Er hat einen Lauf gestartet. |
| `ScheduleTriggerSkipped` | Eine Auslösung hat keinen Lauf gestartet. |
| `ScheduleDeleted` | Er wurde gelöscht oder hat `max_runs` aufgebraucht. |

Zeitpläne gehören zu einem Namespace: Dieselbe Zeitplan-ID in zwei Namespaces
benennt zwei Zeitpläne, und ihre Läufe erhalten unterschiedliche IDs.
