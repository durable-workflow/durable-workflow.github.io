---
title: Kooperativer Abbruch
description: Zeitlich begrenzte Bereinigung eines Workflows, seiner Kinder und seiner Aktivitäten anfordern.
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Kooperativer Abbruch {#cooperative-cancellation}

Kooperativer Abbruch setzt Worker voraus, die Kooperation explizit aktivieren.
Prüfen Sie vor der Nutzung die Runtime-Erkennung und die vom SDK unterstützten
Fähigkeiten.

## Bereinigung anfordern {#request-cleanup}

Verwenden Sie `requestCancellation()` im PHP SDK, `request_cancellation()` in
Python oder Rust oder die Server-Route `request-cancellation`. Der Lauf bleibt
aktiv, während der Workflow-Code die Anfrage verarbeitet und die Bereinigung
durchführt. Nach erfolgreicher Bereinigung endet der Lauf als `Cancelled`.

```http
POST /api/workflows/{workflowId}/runs/{runId}/request-cancellation
X-Durable-Workflow-Control-Plane-Version: 2
Authorization: Bearer <operator-token>
X-Namespace: <namespace>
Content-Type: application/json

{"reason":"Order withdrawn","cleanup_timeout_seconds":300}
```

Der ausgewählte Lauf muss weiterhin aktuell sein. Die erste angenommene Anfrage
liefert HTTP 202. Ein Duplikat liefert HTTP 200 mit der ursprünglichen
Anfrageidentität und Frist. Eine Änderung des Timeouts bei einem Duplikat
verlängert das Bereinigungsbudget nicht.

Der unveränderliche Abbruchkontext stellt Anfrage- und Root-IDs, Grund,
Anfragenden, Quelle, ursprünglichen Anfragezeitpunkt, Frist und geordnete
Abstammung bereit. Workflow-Code erhält ihn an der aufgezeichneten
Zustellungsgrenze. Zuvor abgeschlossene Aufrufe werden normal wiedergegeben.
Mit den deterministischen Hilfsmethoden `deadline()` und `remaining()` kann
die Bereinigung nach einem Neustart dieselben Entscheidungen treffen.

Das bestehende `cancel()` schließt einen Lauf sofort und setzt die
Workflow-Bereinigung nicht fort. Auch `terminate()` schließt ihn sofort, mit
dem Ergebnis `Terminated`.

## Der Bereinigung genug Zeit geben {#cleanup-time}

Die Zeit zählt ab der Anfrage. Der Server gibt standardmäßig 600 Sekunden. Wenn
Sie eine eigene Zeit setzen, wählen Sie deutlich mehr als 60, wie im Beispiel oben.
Bei einigen SDK-Versionen kann eine kürzere Zeit Sie die ganze Bereinigung kosten:

| SDK-Version | 60 Sekunden oder weniger | Mehr als 60 Sekunden |
| --- | --- | --- |
| Go v1.21.2 | Die Bereinigung kann verloren gehen | Die Bereinigung kann mit etwa 60 Sekunden Verspätung beginnen |
| PHP 3.63.3 | Die Bereinigung kann verloren gehen | Nicht gemessen |
| Python 2.56.4 | Die Bereinigung kann verloren gehen | Die Bereinigung kann auch dann verloren gehen |
| TypeScript 0.4.5 bis 0.4.7 | Die Bereinigung kann verloren gehen | Die Bereinigung kann mit etwa 60 Sekunden Verspätung beginnen |
| TypeScript 0.1.1, 0.2.0 und 0.4.4 | Die Bereinigung kann verloren gehen | Die Bereinigung kann auch dann verloren gehen |

Diese Ergebnisse wurden mit Server 3.74.0 gemessen. Go v1.21.3, PHP 3.64.0, Python
2.56.5, Rust 6.9.2 und TypeScript 0.4.8 erledigen die Bereinigung innerhalb von Sekunden. Andere
Versionen wurden nicht gemessen.

Dazu kommt es, wenn die Anfrage eintrifft, während ein Workflow-Task läuft, und
der Task dann mit dem Warten auf ein Signal, eine Bedingung, einen
Kind-Workflow, eine Gruppe oder eine Auswahl endet. Ein Task, der mit dem Warten
auf eine Aktivität oder einen Timer endet, ist nicht betroffen. Der Server lehnt
den Task ab, damit er zuerst den Abbruch zustellen kann. Diese Versionen geben
den abgelehnten Task nicht richtig zurück. Bei den Versionen, deren Bereinigung
nur verspätet beginnt, bekommt der Lauf den nächsten Task nach dem Ende der
Lease, also nach 60 Sekunden. Bei den anderen bekommt er keinen Task mehr, oder
jeder weitere schlägt erneut fehl. Mit PHP 3.64.0, Python 2.56.5 und Rust 6.9.2 bricht die
Bereinigung nach ihrem ersten Schritt ab, wenn der abgelehnte Task mit dem
Warten auf eine Gruppe oder eine Auswahl geendet hat.

Auch beim [fristgesteuerten Cleanup](../features/timeouts.md#timeout-cleanup) kann die
Bereinigung bei einem kurzen Budget auf diese Weise verloren gehen.

Läufe, die ihre Bereinigung verloren haben, erkennen Sie daran, dass sie
geschlossen sind und ein Ereignis `CooperativeCancellationRequested`, aber kein
`CooperativeCancellationDelivered` haben.

## Was die Bereinigung verwenden kann {#cleanup-steps}

Die Bereinigung eines abgebrochenen Laufs kann nur einige Schritte verwenden.
Server 3.75.0 nimmt mehr davon an als frühere Versionen:

| Schritt in der Bereinigung eines abgebrochenen Laufs | Server 3.75.0 | Server 3.74.0 und früher |
| --- | --- | --- |
| Aktivität, lokale Aktivität, Timer, Seiteneffekt | Funktioniert | Funktioniert |
| Warten auf einen Kind-Workflow, der vor der Anfrage gestartet wurde und nicht mit dem Lauf abgebrochen wird | Funktioniert | Funktioniert |
| Memo, Suchattribute, Versionsmarkierung, Signal an einen anderen Workflow | Funktioniert | Abgelehnt |
| Neuer Abbruchbereich, auch ein geschützter | Funktioniert, bis der eigene Abbruch des Laufs ankommt, zum Beispiel in der [Bereinigung nach einem Bereich](#cleanup-around-scope) | Abgelehnt |
| Neuer Kind-Workflow | Abgelehnt | Abgelehnt |
| Parallele Gruppe oder Auswahl, zum Beispiel eine Aktivität im Wettlauf mit einem Timer | Abgelehnt | Abgelehnt |
| Warten auf eine Bedingung oder ein Signal | Abgelehnt | Abgelehnt |

**Durch einen abgelehnten Schritt geht der Rest der Bereinigung verloren.** Der
Server lehnt jeden Versuch des Workflow-Tasks ab, sodass kein späterer
Bereinigungsschritt läuft. Nach Ablauf der Bereinigungszeit schließt er den Lauf
als `cancelled` mit dem Bereinigungsergebnis `deadline_expired`.

So vermeiden Sie das:

- **Führen Sie die Schritte nacheinander aus.** Wenn Ihr SDK eine Aktivität
  starten kann, ohne auf sie zu warten, starten Sie mehrere und warten Sie dann
  auf jede einzelne. Sie laufen auch ohne Gruppe gleichzeitig.
- **Setzen Sie ein Timeout für die Aktivität,** statt sie gegen einen Timer
  laufen zu lassen.
- **Brechen Sie einen Bereich statt des Laufs ab,** wenn die Bereinigung mehr
  braucht. Nach einem abgebrochenen [Bereich](#cancellation-scopes)
  funktionieren alle diese Schritte. Erledigen Sie die Arbeit in einem Bereich
  und brechen Sie ihn aus einem Signal- oder Update-Handler ab. Der Lauf
  endet dann als abgeschlossen und nicht als abgebrochen, sofern der Workflow
  ihn nicht fehlschlagen lässt.

Dieselben Schritte können zwischen der Anfrage und dem nächsten Warten des
Workflows vorkommen. Server 3.75.0 nimmt sie dort an. Bis einschließlich 3.74.0
werden Memo, Suchattribute, Versionsmarkierung, ein Signal an einen anderen
Workflow und ein neuer Bereich dort abgelehnt, und der Workflow erhält den Abbruch
nie. Um dort einen Bereich zu öffnen, brauchen Sie außerdem Go 1.21.3, Rust 6.9.3
oder TypeScript 0.4.5 oder eine spätere Version. PHP und Python brauchen dafür
kein Upgrade.

## Bereinigung rund um einen Bereich {#cleanup-around-scope}

Wird ein Lauf abgebrochen, während der Workflow in einem
[Abbruchbereich](#cancellation-scopes) wartet, treffen zwei Abbrüche ein. Das
Warten im Bereich erhält den Abbruch des Bereichs. Der nächste Schritt außerhalb
des Bereichs erhält den Abbruch des Laufs selbst. In allen SDKs wird ein
einfacher Bereinigungsaufruf nach dem Bereich deshalb unterbrochen, bevor er
startet. Wird dieser Fehler nicht abgefangen, entfällt der Rest der Bereinigung.
Der Lauf wird trotzdem mit dem Bereinigungsergebnis `completed` geschlossen.

Halten Sie den zweiten Abbruch während der Bereinigung zurück. Jedes Beispiel
gibt reservierten Lagerbestand frei, wenn der Versand abgebrochen wird:

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package shipping

import (
	"errors"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID string
}

var (
	ShipOrder    = dw.Activity[Order, string]("orders.ship")
	ReleaseStock = dw.Activity[Order, string]("inventory.release")
)

func shipOrder(ctx workflow.Context, order Order) (string, error) {
	var shipment string
	err := workflow.WithCancellationScope(ctx, workflow.CancellationScopeOptions{}, func(ctx workflow.Context, _ *workflow.CancellationScope) error {
		var err error
		shipment, err = workflow.CallActivity(ctx, ShipOrder, order)
		return err
	})
	var cancelled *workflow.CancellationError
	if errors.As(err, &cancelled) {
		_, cleanupErr := workflow.CallActivity(ctx, ReleaseStock, order)
		var second *workflow.CancellationError
		if errors.As(cleanupErr, &second) && second.ScopeID == "" {
			// The run's own cancellation arrived before the call started. Make it again.
			_, cleanupErr = workflow.CallActivity(ctx, ReleaseStock, order)
		}
		return "", errors.Join(err, cleanupErr)
	}
	return shipment, err
}
```

Das Go SDK kann den zweiten Abbruch nicht zurückhalten. Wiederholen Sie den
ersten Bereinigungsaufruf, wenn er einen `*workflow.CancellationError` mit
leerer `ScopeID` zurückgibt. Die Schritte danach laufen normal.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Exception\WorkflowCancelled;
use DurableWorkflow\Worker\WorkflowContext;

final class ShipOrderWorkflow
{
    #[Workflow('orders.ship-order')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        try {
            return $context->cancellationScope(
                static fn (): string => $context->activity('orders.ship', [$orderId]),
            );
        } catch (WorkflowCancelled $request) {
            $context->cancellationShield(
                static fn () => $context->activity('inventory.release', [$orderId]),
            );

            throw $request;
        }
    }
}
```

Erstellen Sie den Worker mit `enableCooperativeCancellation: true` und betreiben
Sie mindestens zwei Worker-Prozesse. Ein PHP-Worker-Prozess bearbeitet immer nur
einen Task auf einmal. Ein einzelner Prozess kann die Bereinigung daher nicht
starten, bevor die Aktivität endet.

Ein Worker, der gestoppt wird, zum Beispiel bei einem Deployment, beendet zuerst seine laufende
Aktivität. Ein zweites Signal bricht die Aktivität sofort ab, ebenso das Zeitlimit
`shutdownTimeoutSeconds`. Der Versuch gilt dann als fehlgeschlagen. Geben Sie Aktivitäten deshalb
eine Wiederholungsrichtlinie und sorgen Sie dafür, dass sie gefahrlos wiederholt werden können.

Verwenden Sie lokale Aktivitäten und Abbruchbereiche nicht im selben PHP-Workflow. Der
Lauf bleibt hängen, und die lokale Aktivität kann mehrmals laufen. Verwenden Sie stattdessen eine
normale Aktivität.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow
from durable_workflow.errors import WorkflowCancelled


@workflow.defn(name="orders.ship-order")
class ShipOrder:
    def run(self, ctx, order_id):
        def ship():
            return (yield ctx.schedule_activity("orders.ship", [order_id]))

        try:
            return (yield from ctx.cancellation_scope(ship))
        except WorkflowCancelled:
            with ctx.cancellation_shield():
                yield ctx.schedule_activity("inventory.release", [order_id])
            raise
```

Erstellen Sie den Worker mit `capabilities=["cooperative_cancellation"]`.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Error, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("orders.ship-order", |ctx, input| async move {
        let order_id = input.get(0).cloned().unwrap_or_default();
        let shipped = ctx
            .cancellation_scope(false, |scope| {
                let order_id = order_id.clone();
                async move { scope.activity("orders.ship", json!([order_id])).await }
            })
            .await;
        match shipped {
            Err(error @ Error::CancellationScopeRequested(_)) => {
                let _shield = ctx.cancellation_shield()?;
                ctx.activity("inventory.release", json!([order_id])).await?;
                Err(error)
            }
            other => other,
        }
    });
}
```

Bauen Sie den Worker mit `.cooperative_cancellation(true)` und halten Sie den
Shield-Guard für die Bereinigungsaufrufe am Leben.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="ship-order-scope.ts"
import { CancelledError, defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const ship = defineActivity<[orderId: string], string>('orders.ship');
const releaseStock = defineActivity<[orderId: string], string>('inventory.release');

export const shipOrder = defineWorkflow('orders.ship-order', async (ctx, orderId: string) => {
  try {
    return await ctx.cancellationScope((scope) => scope.activity(ship, orderId));
  } catch (error) {
    if (error instanceof CancelledError) {
      await ctx.cancellationShield(() => ctx.activity(releaseStock, orderId));
    }
    throw error;
  }
});
```

`cancellationShield()` erfordert TypeScript 0.5.0 oder neuer. Mit 0.4.8 oder 0.4.9
führen Sie die Bereinigung stattdessen mit einer [Saga](../features/sagas.md)
aus. Mit 0.4.5 bis 0.4.7 kann ein Lauf, der in einem Bereich abgebrochen wird,
hängen bleiben, bis seine Bereinigungszeit abgelaufen ist.

</TabItem>
</Tabs>

## Richtlinien für Operationen wählen {#choose-operation-policies}

| Richtlinie | Kind-Workflow | Entfernte Aktivität | Lokale Aktivität |
| --- | --- | --- | --- |
| TryCancel | Bereinigung des Kindes anfordern und Bereinigung des Elternteils fortsetzen | Stopp des Callbacks anfordern und Workflow-Bereinigung fortsetzen | Überwachten Callback stoppen und Bereinigung fortsetzen |
| WaitCancellationCompleted | Auf das aufgezeichnete terminale Ergebnis des Kindes warten | Auf den dauerhaften Stoppbeleg des ursprünglichen Callbacks warten | Den dauerhaften Stoppbeleg des ursprünglichen Callbacks abwarten |
| Abandon | Kind unabhängig weiterlaufen lassen | Aktivität mit ihrem ursprünglichen endlichen Gesamt-Timeout unabhängig weiterlaufen lassen | Vor der Zulassung abgelehnt |

Für das Schließen des Elternteils gilt eine eigene Richtlinie.
`RequestCancellation` sendet eine kooperative Anfrage mit der ursprünglichen
Abbruchabstammung und einer begrenzten Frist. `RequestCancel` behält sein
bisheriges Verhalten des sofortigen Abbruchs bei.

Jedes kooperierende Kind erbt die Identität der Root-Anfrage und das
Bereinigungsbudget. Ein Kind kann eine engere Frist erhalten, dieses Budget aber
nicht vergrößern. Eine aufgegebene Operation hat eine unabhängige Lebensdauer
und wird beim Warten auf diese Bereinigung nicht berücksichtigt.

## Überwachung und Wiederherstellung {#supervision-and-recovery}

Kooperative Worker beobachten Abbrüche unabhängig von Aktivitäts-Heartbeats der
Anwendung. PHP verwendet überwachte Callback-Prozesse. Python überwacht asynchrone
und synchrone Callbacks. Rust überwacht asynchrone Callback-Futures. Abgekoppelte
Arbeit und nachgelagerte Dienste benötigen ein eigenes Abbruch- und
Idempotenzverhalten.

Die Bereinigung kann einen Abbruchschutz verwenden, um dauerhafte Aktivitäten
und Timer auszuführen; siehe
[Was die Bereinigung verwenden kann](#cleanup-steps). Der Schutz erhält die ursprüngliche Frist.
Fällt ein Worker aus, gibt ein Ersatz denselben Zustellungspunkt und die bereits
abgeschlossenen Bereinigungsaufrufe wieder, bevor er fortfährt. Fristablauf oder
Terminierung entziehen die verbleibende Ausführungsberechtigung.

Saga-Kompensation in den PHP-, Python-, Rust- und TypeScript-SDKs läuft
automatisch unter einem Schutz.

Ein alter Aktivitätsversuch kann nach seiner Sperrung kein Ergebnis mehr
veröffentlichen. Bereits angenommene externe Seiteneffekte erfordern weiterhin
Idempotenz oder einen Abgleich durch die Anwendung.

## Abbruchbereiche {#cancellation-scopes}

Ein Abbruchbereich fasst Aktivitäten, Timer und Kind-Workflows zusammen, sodass
Workflow-Code sie gemeinsam abbrechen kann, während der Lauf weitergeht.
Bereiche benötigen einen kooperativen Worker und einen Server, der
`server_capabilities.cancellation_scopes` in Version 1 meldet: Native Server
3.58.0 und neuer. Die SDKs lesen die Fähigkeit bei der Registrierung des Workers.

:::warning Richten Sie zuerst alle Worker der Queue ein

Bevor Sie einen Workflow mit Abbruchbereichen bereitstellen, geben Sie allen
Workern seiner Task-Queue dieselben Einstellungen und schalten Sie den
kooperativen Abbruch ein. Ein Worker, der keine Bereiche ausführen kann, lässt den
Task fehlschlagen, der einen Bereich öffnet, und protokolliert den Grund. Der
Server wiederholt den Task, und der Lauf geht weiter, sobald ein Worker ihn
übernimmt, der Bereiche ausführen kann.

Dafür brauchen Sie mindestens Go v1.22.0, PHP 3.65.2, Python 2.57.0, Rust 6.10.0
oder TypeScript 0.5.2. In früheren Versionen von Go, PHP, Python und Rust erhält
der Workflow dort einen Fehler, obwohl nichts fehlgeschlagen ist. Eine Saga führt
dann ihre Kompensation aus, und eine Fehlerbehandlung nimmt ihren Fehlerpfad.

:::

| | Go | PHP | Python | Rust |
| --- | --- | --- | --- | --- |
| Einen Bereich öffnen | `workflow.WithCancellationScope(ctx, opts, body)` | `$context->cancellationScope($body)` | `yield from ctx.cancellation_scope(body)` | `ctx.cancellation_scope(shield_parent, body)` oder `ctx.open_cancellation_scope(shield_parent)` |
| Ihn abbrechen | `scope.Cancel(ctx, workflow.ScopeCancelOptions{Reason: reason})` | `$scope->cancel($reason)` | `yield scope.cancel(reason)` | `scope.cancel(Some(reason))?` |
| Ihn schützen | `workflow.CancellationScopeOptions{Shielded: true}` | `shieldParent: true` | `shield_parent=True` | `shield_parent: true` |
| Der wartende Aufruf erhält | `*workflow.CancellationError` mit gesetzter `ScopeID` | `WorkflowCancelled` mit einem `ScopedCancellationContext` | `CancellationScopeCancelled` | `Error::CancellationScopeRequested` |

- Aktivitäten, Timer und Kind-Workflows, die im Bereich gestartet werden, sind
  seine Mitglieder. Der Abbruch des Bereichs zeichnet beim Abschluss des
  Workflow-Tasks einen Befehl `request_scope_cancellation` auf. Zu diesem
  Zeitpunkt wird nichts ausgelöst. Ein optionales Bereinigungs-Timeout liegt
  zwischen 1 Sekunde und 1 Stunde, standardmäßig 30 Sekunden.
- In einem späteren Workflow-Task erhält der Bereichsaufruf, auf den der
  Workflow wartet, den Abbruch. Der Server riegelt die Aktivitäten und Timer
  des Bereichs ab und fordert jeden Kind-Workflow gemäß seiner Abbruchrichtlinie
  zum Abbruch auf. Ein Kind mit `WaitCancellationCompleted` hält die Zustellung
  zurück, bis es geschlossen ist. Fangen Sie den bereichsbezogenen Abbruch ab,
  um nach dem Bereich fortzufahren.
- Die Historie zeichnet die Anfrage und ihre Zustellung auf, sodass eine
  Wiedergabe den Abbruch beim selben Aufruf auslöst.
- Bereiche lassen sich verschachteln. Der Abbruch eines Bereichs erreicht
  seine ungeschützten inneren Bereiche. Ein geschützter Bereich wird weder vom
  Abbruch seines Elternbereichs noch vom Abbruch des Laufs erreicht, sodass
  seine Mitglieder bis zum Abschluss laufen.
- Nachdem der Abbruch eines Bereichs zugestellt wurde, beginnt in diesem Bereich
  kein neuer Schritt mehr. Jeder weitere Schritt dort erhält sofort denselben
  Abbruch. Ein geschützter Schritt läuft trotzdem: Er gehört zum nächsten
  umgebenden Bereich, der nicht abgebrochen ist, oder zum Lauf. Räumen Sie also
  nach dem Bereich auf oder in einem Schutz. Dafür brauchen Sie mindestens Go
  v1.22.0, PHP 3.65.2, Python 2.57.0, Rust 6.10.0 oder TypeScript 0.5.3. In
  früheren Versionen von Go, PHP, Python und Rust kann der Lauf durch einen
  solchen Schritt hängen bleiben.
- Eine Schleife, die den Abbruch ignoriert und im Bereich immer weiter Schritte
  startet, lässt ihren Workflow-Task nach 1.000 solchen Schritten fehlschlagen.
  Der Fehler nennt den Bereich.
- Der Abbruch eines Laufs erreicht weiterhin jeden ungeschützten Bereich. Auf
  Server 3.75.0 kann sich ein Bereich auch noch öffnen, nachdem der Abbruch eines
  Laufs angefordert ist, bis der Workflow ihn erhält. Wenn der Bereich nicht
  geschützt ist, übernimmt er die Anfrage sofort. Auf früheren Servern öffnet sich
  nach der Anfrage kein neuer Bereich.
- Bereiche gehören zu einem Lauf: Ein fortgesetzter Lauf beginnt ohne Bereiche.
- Ab Native 3.67.0 kann eine Aktivität in einem Bereich in Go 1.17.0, PHP
  3.62.0, Python 2.54.0 und Rust 6.6.0 `Abandon` verwenden, wenn der Server `abandon` in
  `cancellation_scopes.activity_cancellation_policies` aufführt. Der Abbruch des
  Bereichs lässt die Aktivität weiterlaufen, bis sie abgeschlossen ist oder ihr
  schedule-to-close-Timeout abläuft, und ihr Ergebnis wird wie üblich
  aufgezeichnet. Ein späteres Warten auf sie liefert dieses Ergebnis nur, wenn
  die Historie es aufgezeichnet hat, bevor der Abbruch des Bereichs zugestellt
  wurde.
- Ab Native 3.63.0 treten Signal- und Bedingungswartezustände einem Bereich in
  Go 1.14.0, PHP 3.60.0, Python 2.51.0 und Rust 6.4.0 bei. PHP und Python haben
  keinen eigenen Signal-Wartezustand, daher treten dort nur
  Bedingungswartezustände bei. PHP-Workflows warten auf Signale mit Bedingungen
  über `signals()`. Go 1.13.0 führt außerdem lokale Aktivitäten in einem Bereich
  aus, auf dem vorbereiteten Pfad von Native. Jedes SDK dokumentiert seine
  eigene Unterstützung.
- Ein Update-Handler kann den Bereich abbrechen, in dem der Workflow wartet: in
  Go mit `workflow.CurrentCancellationScope(ctx).Cancel`, in PHP ab 3.59.0 mit
  `QueryContext::requestScopeCancellation()`, in Python ab 2.53.0 mit
  `ctx.request_scope_cancellation()` und in Rust ab 6.3.0 mit
  `QueryContext::request_scope_cancellation`.

Gegen einen Server ohne diese Fähigkeit schlägt das Öffnen eines Bereichs mit
`cancellation_scope_execution_not_supported` fehl, und nichts wird
aufgezeichnet. Der Workflow-Task schlägt mit diesem Fehler fehl, und der
Workflow-Code erhält ihn nicht. In Versionen vor Go v1.22.0, PHP 3.65.2, Python
2.57.0 und Rust 6.10.0 erhält er ihn.

Jedes SDK dokumentiert seine eigenen Grenzen. In Go laufen die Mitglieder
eines Bereichs nacheinander, und `Parallel`, `All` und `Select` werden
innerhalb eines Bereichs abgelehnt. In PHP entscheidet der Server, welche
Mitglieder eine Auswahl paaren kann, und führt sie in `selection_member_pairs`
auf. PHP 3.62.0 paart ab Native 3.67.0 außerdem einen Timer mit einem
Kind-Workflow, einer Gruppe von Kind-Workflows oder einem
Bedingungswartezustand. In Python paart eine Auswahl innerhalb
eines Bereichs eine Aktivität mit einem Timer oder einen Kind-Workflow mit
einem Bedingungswartezustand. Python 2.54.0 paart ab Native 3.67.0 außerdem
einen Timer mit einem Kind-Workflow, einer Gruppe von Kind-Workflows oder einem
Bedingungswartezustand. Vor Native 3.63.0 muss ein Bedingungswartezustand vor
dem Öffnen des Bereichs erzeugt werden, und das Handle eines Auswahlmitglieds
erhält den Abbruch nicht. In Rust entscheidet wie in PHP der Server, welche
Mitglieder eine Auswahl paaren kann. Rust 6.6.0 paart ab Native 3.67.0 außerdem
einen Timer mit einem Kind-Workflow, einer Gruppe von Kind-Workflows oder einem
Bedingungswartezustand.
Siehe den [Go-Leitfaden](/docs/polyglot/go#cancellation-scopes), die
SDK-Websites für [PHP](https://php.durable-workflow.com/),
[Python](https://python.durable-workflow.com/) und
[Rust](https://rust.durable-workflow.com/) sowie die README jedes SDK.

## Die Kaskade untersuchen {#inspect-the-cascade}

Die Laufdiagnose stellt `cancellation_cascade` bereit, mit Root-Anfrage,
beteiligten Läufen, Aktivitätsversuchen, Richtlinien, Stoppbelegen, Fristen und
Bereinigungsergebnissen. CLI und Waterline zeigen dieselbe Ansicht.

Der Lebenszyklus unterscheidet `requested`, `delivered`, `cleaning_up`,
`cancelled`, `deadline_expired` und `terminated`. Eine unvollständige Ansicht
benennt, was nicht verifiziert werden kann, statt einen fehlenden Beleg als
Erfolgsnachweis zu werten.

Eine Anfrage gegen einen inkompatiblen aktiven Worker-Claim liefert eine
explizite Ablehnung wegen fehlender Fähigkeiten, ohne einen teilweisen Abbruch
aufzuzeichnen. Die Aktualisierung einer Registrierung aktualisiert keinen
bereits vergebenen Claim.

## Grenze des unterstützten Releases {#release-boundary}

Anfragen für ganze Läufe, Kind- und Aktivitätsrichtlinien, zeitlich begrenzte
geschützte Bereinigung, Wiederherstellung und Kaskadeninspektion bilden den
unterstützten Release-Umfang.

[Abbruchbereiche](#cancellation-scopes) benötigen Native Server 3.58.0 oder neuer
und ein SDK-Release, das sie enthält: Go v1.7.0, PHP 3.58.0, Python 2.50.0 oder
Rust 6.1.0 und neuer.

Die genauen Anfrage-, Beleg- und Fähigkeitsstrukturen finden Sie in der
[Worker-Protokollspezifikation](/platform-protocol-specs/worker-protocol-api.openapi.yaml).
Sprachspezifische Anleitungen zur Implementierung stehen im
[Go-Leitfaden](/docs/polyglot/go) und auf den SDK-Websites
für [PHP](https://php.durable-workflow.com/),
[Python](https://python.durable-workflow.com/) und
[Rust](https://rust.durable-workflow.com/).
