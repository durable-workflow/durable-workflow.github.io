---
sidebar_position: 11
title: Sagas
description: Machen Sie abgeschlossene Schritte rückgängig, wenn ein späterer Schritt fehlschlägt, mit Saga-Kompensation in den SDKs für Go, PHP, Python, Rust und TypeScript, und erfahren Sie, was der Durable Workflow Server dafür aufzeichnet.
tags:
  - sagas
  - compensation
  - workflows
keywords:
  - Saga-Muster
  - Kompensation
  - kompensierende Transaktionen
  - Rollback
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Sagas {#sagas}

Eine Saga ist eine Geschäftstransaktion aus mehreren Schritten, von denen jeder
eine eigene Aktivität mit eigener Wirkung in einem anderen System ist. Statt
einer einzelnen Datenbanktransaktion registriert jeder abgeschlossene Schritt
eine Kompensation: eine Aktivität, die ihn rückgängig macht. Wenn ein späterer
Schritt fehlschlägt, führt der Workflow die Kompensationen der abgeschlossenen
Schritte in umgekehrter Reihenfolge aus.

Eine Reisebuchung ist das übliche Beispiel: einen Flug reservieren, ein Hotel
reservieren, die Karte belasten. Schlägt die Belastung fehl, stornieren Sie das
Hotel und dann den Flug.

## Was der Server aufzeichnet {#what-the-server-records}

Der Server hat weder einen Saga-Befehl noch ein Saga-Ereignis. Eine Saga ist
gewöhnlicher Workflow-Code:

- Jeder Vorwärtsschritt und jede Kompensation ist eine Aktivität, die mit ihren
  eigenen `ActivityScheduled`-, `ActivityCompleted`- oder
  `ActivityFailed`-Ereignissen aufgezeichnet und unter ihrer eigenen
  Wiederholungsrichtlinie wiederholt wird;
- die Liste der registrierten Kompensationen liegt im Speicher des Workflows.
  Replay baut sie aus dem Workflow-Code und den aufgezeichneten
  Aktivitätsergebnissen neu auf und verwendet die Ergebnisse bereits
  ausgeführter Kompensationen wieder;
- wenn der Workflow erfolgreich ist, läuft keine Kompensation, und keine wird
  aufgezeichnet.

Kompensation läuft nur, während Workflow-Code läuft. Wie der Lauf endet,
entscheidet, ob sie die Gelegenheit dazu bekommt:

| Wie der Lauf endet | Kompensation |
| --- | --- |
| Eine Aktivität oder ein Kind-Workflow schlägt fehl | Workflow-Code fängt den Fehlschlag ab und kompensiert. |
| Eine Abbruchanforderung | Workflow-Code erhält die Anforderung bei seinem nächsten dauerhaften Aufruf und kann vor der Aufräumfrist kompensieren. Aktivitäten sind Aufräumbefehle, daher nimmt der Server sie an; neue Kind-Workflows lehnt er ab. Siehe [Abbrechen und Beenden](./cancel-and-terminate.md#request-cancellation). |
| Ein sofortiges Abbrechen oder Beenden | Der Lauf wird sofort geschlossen. Workflow-Code läuft nicht, daher wird nichts kompensiert. |
| Ein Ausführungs- oder Lauf-Timeout des Workflows | Der Lauf wird sofort geschlossen, es sei denn, er wurde mit einem [Budget für fristgesteuertes Cleanup](./timeouts.md#timeout-cleanup) gestartet. |

## Saga-Hilfsfunktionen nach SDK {#saga-helpers}

| SDK | Hilfsfunktion | Reihenfolge und Fehlschläge |
| --- | --- | --- |
| Go | `workflow.NewSaga(workflow.SagaOptions{})`, `saga.AddCompensation(name, fn)`, `saga.Compensate(ctx, err)` | Umgekehrte Reihenfolge, eine nach der anderen. Hält beim ersten Kompensationsfehlschlag an und gibt einen `*workflow.SagaCompensationError` zurück; `SagaOptions{ContinueOnError: true}` führt die übrigen aus und meldet jeden Fehlschlag. |
| PHP | `$context->saga()`, `$saga->addCompensation($activity, $args, $options)`, `$saga->run($forward)` oder `$saga->compensate($failure)` | Umgekehrte Reihenfolge, eine nach der anderen, innerhalb eines Abbruchschutzes. Hält beim ersten Kompensationsfehlschlag mit `SagaCompensationFailed` an. |
| Python | `ctx.saga()`, `saga.add_compensation(activity, args, ...)`, `yield from saga.run(forward)` oder `yield from saga.compensate(failure)` | Umgekehrte Reihenfolge, eine nach der anderen, innerhalb eines Abbruchschutzes. Hält beim ersten Kompensationsfehlschlag mit `SagaCompensationFailed` an. |
| Rust | `ctx.saga()`, `saga.add_compensation(activity, args)`, `saga.finish(outcome)` oder `saga.compensate(error)` | Umgekehrte Reihenfolge, eine nach der anderen, innerhalb eines Abbruchschutzes. Hält beim ersten Kompensationsfehlschlag mit `Error::SagaCompensationFailed` an. |
| TypeScript | `ctx.saga()`, `saga.addCompensation(activity, ...args)` oder `saga.addCompensation(name, fn)`, `saga.run(forward)` oder `saga.compensate(failure)` | Umgekehrte Reihenfolge, eine nach der anderen, innerhalb eines Abbruchschutzes. Hält beim ersten Kompensationsfehlschlag mit `SagaCompensationFailed` an. |

Die Hilfsfunktionen für PHP, Python und Rust nehmen eine Kompensation als
Aktivitätstyp mit ihren Argumenten und Optionen entgegen. Die Go-Hilfsfunktion
nimmt eine Funktion entgegen, sodass eine Kompensation beliebiger Workflow-Code
sein kann, etwa ein Aktivitätsaufruf oder ein Kind-Workflow. Die
TypeScript-Hilfsfunktion nimmt entweder eine Aktivitätsreferenz mit ihren
Argumenten oder eine benannte Funktion entgegen. Jeder Fehlertyp,
den die Hilfsfunktionen auslösen, behält sowohl den Fehlschlag, der die
Kompensation ausgelöst hat, als auch den eigenen Fehlschlag der Kompensation,
zusammen mit der Registrierungsreihenfolge der Kompensation. Keine
Hilfsfunktion führt Kompensationen parallel aus.

## Eine fehlgeschlagene Buchung kompensieren {#compensate-a-failed-booking}

Jedes Beispiel reserviert einen Flug und ein Hotel und belastet die Karte. Eine
Kompensation wird registriert, nachdem ihr Vorwärtsschritt erfolgreich war,
sodass eine fehlgeschlagene Belastung das Hotel und dann den Flug storniert und
der Workflow anschließend mit dem Fehlschlag der Belastung fehlschlägt.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package trips

import (
	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Trip struct {
	ID string
}

var (
	ReserveFlight = dw.Activity[Trip, string]("trip.reserve-flight")
	CancelFlight  = dw.Activity[string, string]("trip.cancel-flight")
	ReserveHotel  = dw.Activity[Trip, string]("trip.reserve-hotel")
	CancelHotel   = dw.Activity[string, string]("trip.cancel-hotel")
	ChargeCard    = dw.Activity[Trip, string]("trip.charge")
)

func bookTrip(ctx workflow.Context, trip Trip) (string, error) {
	saga := workflow.NewSaga(workflow.SagaOptions{})

	flight, err := workflow.CallActivity(ctx, ReserveFlight, trip)
	if err != nil {
		return "", saga.Compensate(ctx, err)
	}
	saga.AddCompensation("cancel-flight", func(ctx workflow.Context) error {
		_, err := workflow.CallActivity(ctx, CancelFlight, flight)
		return err
	})

	hotel, err := workflow.CallActivity(ctx, ReserveHotel, trip)
	if err != nil {
		return "", saga.Compensate(ctx, err)
	}
	saga.AddCompensation("cancel-hotel", func(ctx workflow.Context) error {
		_, err := workflow.CallActivity(ctx, CancelHotel, hotel)
		return err
	})

	if _, err := workflow.CallActivity(ctx, ChargeCard, trip); err != nil {
		return "", saga.Compensate(ctx, err)
	}
	return "booked", nil
}
```

`Compensate` gibt den auslösenden Fehlschlag zurück, wenn jede Kompensation
erfolgreich ist, sodass der Lauf damit fehlschlägt. Um nach einer
Abbruchanforderung zu kompensieren, übergeben Sie den
`*workflow.CancellationError` an `Compensate`; wird sein Ergebnis zurückgegeben,
schließt der Lauf als abgebrochen. Siehe
[Saga-Kompensation in Go](https://go.durable-workflow.com/sdk/workflow/#Saga).

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\Saga;
use DurableWorkflow\Worker\WorkflowContext;

final class BookTripWorkflow
{
    #[Workflow('trip.book')]
    public function run(WorkflowContext $context, string $tripId): string
    {
        return $context->saga()->run(function (Saga $saga) use ($context, $tripId): string {
            $flight = $context->activity('trip.reserve-flight', [$tripId]);
            $saga->addCompensation('trip.cancel-flight', [$flight]);

            $hotel = $context->activity('trip.reserve-hotel', [$tripId]);
            $saga->addCompensation('trip.cancel-hotel', [$hotel]);

            $context->activity('trip.charge', [$tripId]);

            return 'booked';
        });
    }
}
```

`run()` kompensiert jeden Fehlschlag, den die Vorwärtsfunktion auslöst,
einschließlich einer Abbruchanforderung, und löst ihn dann erneut aus. Rufen
Sie `$saga->compensate($failure)` selbst auf, wenn Sie den Fehlschlag in Ihrem
eigenen `try`-Block abfangen.

Verwenden Sie das PHP-SDK 3.65.2 oder neuer. In 3.38.0 bis 3.65.0 konnte eine Saga ihre
Kompensation ausführen, obwohl nichts fehlgeschlagen war, wenn nach einer Aktivität eine
lokale Aktivität oder ein Abbruchbereich kam. In den
[Release Notes zu 3.65.1](https://github.com/durable-workflow/sdk-php/releases/tag/3.65.1)
steht, wie Sie betroffene Läufe finden und was Sie prüfen sollten. Schließen Sie vor dem Upgrade
von einer älteren Version offene Läufe mit Abbruchbereichen ab oder beenden Sie sie mit „terminate“.

Geben Sie allen Workern einer Task-Queue dieselben Einstellungen und schalten Sie
`enableCooperativeCancellation` überall ein, bevor Sie einen Workflow mit
Abbruchbereichen ausliefern. Ein Worker ohne diese Einstellung kann den Abbruchbereich nicht
ausführen. Der Workflow-Task schlägt dann fehl, bis ihn ein Worker mit der Einstellung übernimmt.

Ein Worker, der gestoppt wird, zum Beispiel bei einem Deployment, beendet zuerst seine laufende
Aktivität. Ein zweites Signal bricht die Aktivität sofort ab, ebenso das Zeitlimit
`shutdownTimeoutSeconds`. Der Versuch gilt dann als fehlgeschlagen. Geben Sie Aktivitäten deshalb
eine Wiederholungsrichtlinie und sorgen Sie dafür, dass sie gefahrlos wiederholt werden können.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="trip.book")
class BookTrip:
    def run(self, ctx, trip_id):
        def forward(saga):
            flight = yield ctx.schedule_activity("trip.reserve-flight", [trip_id])
            saga.add_compensation("trip.cancel-flight", [flight])

            hotel = yield ctx.schedule_activity("trip.reserve-hotel", [trip_id])
            saga.add_compensation("trip.cancel-hotel", [hotel])

            yield ctx.schedule_activity("trip.charge", [trip_id])
            return "booked"

        return (yield from ctx.saga().run(forward))
```

`run()` kompensiert einen gewöhnlichen Fehlschlag oder eine Abbruchanforderung
und löst ihn dann erneut aus. `add_compensation()` nimmt auch die `queue`, die
`retry_policy` und die Timeouts der Aktivität entgegen.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("trip.book", |ctx, input| async move {
        let trip_id = input.get(0).cloned().unwrap_or_default();
        let mut saga = ctx.saga();
        let outcome = async {
            let flight = ctx.activity("trip.reserve-flight", json!([trip_id.clone()])).await?;
            saga.add_compensation("trip.cancel-flight", json!([flight]))?;

            let hotel = ctx.activity("trip.reserve-hotel", json!([trip_id.clone()])).await?;
            saga.add_compensation("trip.cancel-hotel", json!([hotel]))?;

            ctx.activity("trip.charge", json!([trip_id])).await?;
            Ok(json!("booked"))
        }
        .await;

        saga.finish(outcome).await
    });
}
```

`finish()` gibt ein erfolgreiches Ergebnis unverändert zurück oder kompensiert
und gibt den Fehlschlag zurück. `add_compensation_with_options()` setzt die
Optionen der Kompensationsaktivität.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="book-trip.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const reserveFlight = defineActivity<[tripId: string], string>('trip.reserve-flight');
const cancelFlight = defineActivity<[flightId: string], string>('trip.cancel-flight');
const reserveHotel = defineActivity<[tripId: string], string>('trip.reserve-hotel');
const cancelHotel = defineActivity<[hotelId: string], string>('trip.cancel-hotel');
const charge = defineActivity<[tripId: string], string>('trip.charge');

export const bookTrip = defineWorkflow('trip.book', async (ctx, tripId: string) => {
  return await ctx.saga().run(async (saga) => {
    const flight = await ctx.activity(reserveFlight, tripId);
    saga.addCompensation(cancelFlight, flight);

    const hotel = await ctx.activity(reserveHotel, tripId);
    saga.addCompensation(cancelHotel, hotel);

    await ctx.activity(charge, tripId);
    return 'booked';
  });
});
```

`run()` kompensiert jeden Fehlschlag, den die Vorwärtsfunktion wirft,
einschließlich eines `CancelledError` aus einer Abbruchanforderung, und wirft
ihn dann erneut. Rufen Sie `saga.compensate(failure)` selbst auf, wenn Sie den
Fehlschlag in Ihrem eigenen `try`-Block abfangen. `addCompensation(name, fn)`
registriert eine Funktion, die den Workflow-Kontext erhält und ihre eigenen
dauerhaften Aufrufe ausführt, etwa einen Kind-Workflow. Siehe
[`Saga`](https://typescript.durable-workflow.com/api/sdk/workflow/Saga/) in der TypeScript-API-Referenz.

</TabItem>
</Tabs>

## Reihenfolge und Kompensationsfehlschläge {#compensation-ordering}

Kompensationen laufen in umgekehrter Registrierungsreihenfolge, eine nach der
anderen, weil ein späterer Schritt oft von einem früheren abhängt: Geben Sie die
Sitzplatzzuweisung frei, bevor Sie den Flug stornieren, zu dem sie gehört.

Eine Kompensation kann fehlschlagen. Ihre Aktivität wird zuerst unter ihrer
eigenen Wiederholungsrichtlinie wiederholt; schlägt sie dann immer noch fehl,
halten die Hilfsfunktionen für Go, PHP, Python, Rust und TypeScript an und lösen einen
Kompensationsfehlschlag aus, der die fehlgeschlagene Kompensation nennt und den
ursprünglichen Fehlschlag behält. Die übrigen, früheren Kompensationen laufen
nicht, und der Workflow schlägt mit diesem Fehler fehl, sofern er ihn nicht
abfängt. Die Go-Option `ContinueOnError` führt die übrigen Kompensationen aus
und meldet jeden Fehlschlag. Geben Sie Kompensationsaktivitäten eine großzügige
Wiederholungsrichtlinie und halten Sie sie idempotent, damit eine Wiederholung
oder ein Replay nach einem Worker-Neustart sicher ist.

## Vorwärtsschritte mit ungewissem Ergebnis {#uncertain-forward-outcomes}

Die Hilfsfunktionen registrieren eine Kompensation, nachdem ihr Vorwärtsschritt
zurückgekehrt ist. Ein Vorwärtsschritt kann im anderen System wirksam werden und
aus Sicht des Workflows trotzdem fehlschlagen, zum Beispiel wenn er nach dem Festschreiben beim Anbieter
eine Zeitüberschreitung erreicht oder wenn sein letzter Versuch verloren ging.
Ein solcher Schritt registriert keine Kompensation, daher macht die Saga ihn
nicht rückgängig.

Behandeln Sie diesen Fall an der Grenze der Aktivität:

- Geben Sie jeder Vorwärtsaktivität einen stabilen Idempotenzschlüssel, etwa die
  [logische Aktivitätsausführungs-ID](../constraints/execution-guarantees.md#default-idempotency-surfaces)
  oder einen fachlichen Schlüssel, damit Wiederholungen die Wirkung nicht
  wiederholen;
- wenn ein Vorwärtsschritt fehlschlägt, nachdem er möglicherweise wirksam
  geworden ist, fangen Sie den Fehlschlag ab und rufen Sie eine Aktivität auf,
  die die Wirkung über diesen Schlüssel nachschlägt und sie rückgängig macht,
  falls sie existiert, bevor Sie die früheren Schritte kompensieren.

## Vor einer Frist kompensieren {#deadline-driven-compensation}

Ein Workflow-Timeout schließt den Lauf, ohne den Workflow-Code fortzusetzen,
daher läuft keine Saga, wenn der Server die Frist durchsetzt. Wenn eine
fachliche Frist abgeschlossene Arbeit rückgängig machen soll, setzen Sie sie
stattdessen im Workflow-Code durch: Warten Sie mit einem Timer oder einem
zeitlich begrenzten [Bedingungswartevorgang](./condition-waits.md), der kürzer
als der Workflow-Timeout ist, kompensieren Sie, wenn er abläuft, und geben Sie
ein fachliches Ergebnis wie `expired` zurück. Belassen Sie den Workflow-Timeout
als letzte Absicherung, mit genug Zeit für die Kompensationsaktivitäten und
ihre Wiederholungen.

Ein Lauf, der mit einem
[Budget für fristgesteuertes Cleanup](./timeouts.md#timeout-cleanup) gestartet
wurde, erhält stattdessen eine abbruchartige Unterbrechung, wenn seine
Arbeitsfrist verstreicht, und kann in der verbleibenden Zeit kompensieren.

## Nach dem Schließen des Laufs kompensieren {#compensation-after-the-run-closes}

Eine Saga kompensiert nur innerhalb des Laufs, der sie registriert hat. Weder
der Server noch die SDKs behalten Kompensationsverpflichtungen nach dem
Abschluss eines Laufs. Eine spätere Anforderung, die Arbeit rückgängig zu
machen, etwa eine Bestellung, die Tage nach dem Abschluss ihres
Versand-Workflows storniert wird, benötigt daher einen eigenen Workflow:

1. Lassen Sie den Vorwärts-Workflow zurückgeben, was eine spätere Kompensation
   benötigt, etwa die Reservierungs- und Belastungs-IDs.
2. Starten Sie einen kompensierenden Workflow, wenn die Anforderung eintrifft,
   mit einer aus dem fachlichen Schlüssel abgeleiteten Workflow-ID wie
   `refund-order-1042`, damit eine wiederholte Anforderung als Duplikat
   abgelehnt wird, statt zweimal zu kompensieren. Siehe
   [Workflow-IDs](../defining-workflows/starting-workflows.md#instance-ids-and-run-ids).
3. Führen Sie in diesem Workflow die Kompensationsaktivitäten in umgekehrter
   Reihenfolge aus, jede idempotent und mit der fachlichen ID als Schlüssel.

Ein Abbruch, der eintreffen kann, während der Vorwärts-Workflow noch läuft, kann
zuerst als [Abbruchanforderung](./cancel-and-terminate.md#request-cancellation)
gesendet werden; ist der Lauf bereits geschlossen, starten Sie stattdessen den
kompensierenden Workflow.
