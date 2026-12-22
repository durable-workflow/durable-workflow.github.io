---
sidebar_position: 15
title: Versionierung
description: Ändern Sie Workflow-Code, während Läufe offen sind, mit Patch- und Versionsmarkern, die der Durable Workflow Server aufzeichnet, gestuften Patches, der Versionsnutzungsprüfung und kompatiblen Workflow- und Aktivitätsargumenten, in den SDKs für Go, PHP, Python, Rust und TypeScript.
tags:
  - versioning
  - determinism
  - deployments
keywords:
  - Workflow-Versionierung
  - patched
  - getVersion
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Versionierung {#versioning}

Workflows können monatelang offen bleiben, während sich ihr Code weiter
ändert. Ein Worker spielt jeden Lauf aus seiner Historie erneut ab, daher muss
neuer Code dieselben dauerhaften Aufrufe in derselben Reihenfolge ausführen wie
der Code, der diese Historie aufgezeichnet hat. Eine Änderung, die eine
Aktivität, einen Timer, einen Kind-Workflow oder einen Wartevorgang hinzufügt,
entfernt oder umordnet, würde sonst das Replay jedes Laufs scheitern lassen,
der diese Stelle bereits passiert hat.

Ein Versionsmarker löst dieses Problem. Wenn ein Lauf zum ersten Mal einen
Änderungspunkt erreicht, zeichnet er auf, welchen Zweig er genommen hat. Beim
Replay liest der Lauf die aufgezeichnete Wahl, statt erneut zu entscheiden,
sodass alte Läufe ihren alten Pfad behalten und neue Läufe den neuen nehmen.

## Was der Server aufzeichnet {#what-the-server-records}

Ein Änderungspunkt sendet einen `record_version_marker`-Befehl mit einer
`change_id` und den ganzzahligen Werten `version`, `min_supported` und
`max_supported`. Der Server lehnt den Abschluss des Workflow-Tasks ab, wenn
die Änderungs-ID leer ist oder eine Version keine Ganzzahl ist. Andernfalls
zeichnet er ein `VersionMarkerRecorded`-Ereignis auf.

Der Worker, nicht der Server, entscheidet, welche Version aufgezeichnet wird,
und prüft das Replay dagegen:

- Ein Lauf, der einen Änderungspunkt zum ersten Mal erreicht, zeichnet die
  neueste unterstützte Version auf.
- Ein Lauf, der einen Marker aufgezeichnet hat, wird mit dieser Version
  erneut abgespielt.
- Ein Lauf, der den Änderungspunkt passiert hat, bevor es ihn gab, hat keinen
  Marker. Er wird mit der Standardversion `-1` erneut abgespielt, die den
  alten Zweig auswählt.
- Eine aufgezeichnete Version außerhalb des vom Code unterstützten Bereichs
  lässt das Replay dieses Laufs scheitern.

Verwenden Sie eine Änderungs-ID pro logischer Änderung und verwenden Sie sie
nie für eine andere Änderung wieder. Ein Marker gehört zu seinem Lauf: Ein
durch Continue-as-new gestarteter Lauf beginnt ohne Marker.

## Eine Änderung patchen {#patched}

`patched()` ist die übliche Form: Es zeichnet für neue Läufe die Version `1`
auf und gibt für sie true zurück, und es gibt false für Läufe zurück, die den
Änderungspunkt passiert haben, bevor es ihn gab. Jedes Beispiel fügt vor der
Belastung einer Bestellung eine Betrugsprüfung hinzu.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID string
}

var (
	CheckFraud = dw.Activity[Order, bool]("orders.check-fraud")
	Charge     = dw.Activity[Order, string]("orders.charge")
)

func processOrder(ctx workflow.Context, order Order) (string, error) {
	if workflow.Patched(ctx, "orders.fraud-check") {
		if _, err := workflow.CallActivity(ctx, CheckFraud, order); err != nil {
			return "", err
		}
	}
	return workflow.CallActivity(ctx, Charge, order)
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class ProcessOrderWorkflow
{
    #[Workflow('orders.process')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        if ($context->patched('orders.fraud-check')) {
            $context->activity('orders.check-fraud', [$orderId]);
        }

        return $context->activity('orders.charge', [$orderId]);
    }
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="orders.process")
class ProcessOrder:
    def run(self, ctx, order_id):
        if (yield ctx.patched("orders.fraud-check")):
            yield ctx.schedule_activity("orders.check-fraud", [order_id])
        return (yield ctx.schedule_activity("orders.charge", [order_id]))
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("orders.process", |ctx, input| async move {
        let order_id = input.get(0).cloned().unwrap_or_default();
        if ctx.patched("orders.fraud-check")? {
            ctx.activity("orders.check-fraud", json!([order_id.clone()])).await?;
        }
        ctx.activity("orders.charge", json!([order_id])).await
    });
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="process-order.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const checkFraud = defineActivity<[orderId: string], boolean>('orders.check-fraud');
const charge = defineActivity<[orderId: string], string>('orders.charge');

export const processOrder = defineWorkflow('orders.process', async (ctx, orderId: string) => {
  if (await ctx.patched('orders.fraud-check')) {
    await ctx.activity(checkFraud, orderId);
  }
  return await ctx.activity(charge, orderId);
});
```

</TabItem>
</Tabs>

Ein Lauf behält seine erste Entscheidung für eine Änderungs-ID, sodass spätere
Aufrufe mit derselben ID in diesem Lauf dieselbe Antwort liefern.

## Versionsbereiche {#get-version}

Wenn ein Änderungspunkt mehrere Versionen durchläuft, nimmt `getVersion()`
die älteste und die neueste Version entgegen, die der Code unterstützt, und
gibt die auszuführende zurück. Neue Läufe zeichnen die neueste auf; Läufe ohne
Marker erhalten `-1`.

| SDK | Aufruf |
| --- | --- |
| Go | `version, err := workflow.GetVersion(ctx, "orders.pricing", workflow.DefaultVersion, 2)` |
| PHP | `$version = $context->getVersion('orders.pricing', -1, 2);` |
| Python | `version = yield ctx.get_version("orders.pricing", -1, 2)` |
| Rust | `let version = ctx.get_version("orders.pricing", -1, 2)?;` |
| TypeScript | `const version = await ctx.getVersion('orders.pricing', DEFAULT_VERSION, 2);` |

Verzweigen Sie anhand des zurückgegebenen Werts und behalten Sie einen Zweig
für jede Version zwischen Minimum und Maximum. Um eine Version hinzuzufügen,
erhöhen Sie das Maximum und fügen ihren Zweig hinzu. Um den ältesten Zweig zu
entfernen, erhöhen Sie das Minimum, nachdem die
[Versionsnutzungsprüfung](#check-version-usage) zeigt, dass kein offener Lauf
ihn noch benötigt. Ein Lauf, dessen aufgezeichnete Version unter dem neuen
Minimum liegt, scheitert danach beim Replay.

## Den alten Zweig entfernen {#deprecate-patch}

Sobald kein offener Lauf mehr den alten Zweig nehmen kann, löschen Sie ihn und
ersetzen den `patched()`-Aufruf an derselben Stelle durch `deprecatePatch()`.
Der Aufruf hält den Marker für Läufe, die ihn aufgezeichnet haben, an seinem
Platz, und neue Läufe zeichnen ihn weiterhin auf, sodass Historien auf beiden
Seiten der Bereinigung erneut abgespielt werden können. Entfernen Sie den
Aufruf selbst, sobald kein offener Lauf diesen Marker mehr hat.

| SDK | Aufruf |
| --- | --- |
| Go | `workflow.DeprecatePatch(ctx, "orders.fraud-check")` |
| PHP | `$context->deprecatePatch('orders.fraud-check');` |
| Python | `yield ctx.deprecate_patch("orders.fraud-check")` |
| Rust | `ctx.deprecate_patch("orders.fraud-check")?;` |
| TypeScript | `await ctx.deprecatePatch('orders.fraud-check');` |

## Wenn ein Lauf dem neuen Code nicht folgen kann {#blocked-run}

Ein Lauf bleibt stehen, wenn ein Worker ihn mit seinem Code nicht erneut
abspielen kann. Seine Historie bleibt erhalten, aber er geht nicht von selbst
weiter, auch dann nicht, wenn Sie zum alten Code zurückgekehrt sind. Waterline
zeigt „Replay blocked“ und die Stelle im Code an.

1. Stellen Sie Code bereit, der den Lauf erneut abspielen kann: den alten Code
   oder den neuen Code mit einem Aufruf von `patched()`.
2. Führen Sie für jeden blockierten Lauf `dw workflow:repair <workflow-id>` aus.
   Server 3.74.0 lehnt das bei einem Lauf ab, der mit einer Frist wartet. Senden
   Sie dann stattdessen sein Signal ein zweites Mal.

Tun Sie das, bevor die Frist eines Wartezustands abläuft. Danach nimmt der
Workflow den Timeout-Zweig, selbst wenn das Signal rechtzeitig eintraf, während
der Lauf blockiert war.

## Gestufte Patches für schrittweise Bereitstellungen {#staged-patches}

Während einer schrittweisen Bereitstellung fragen alte und neue Worker
dieselbe Queue ab. Mit einem einfachen `patched()`-Aufruf zeichnet der erste
neue Worker den neuen Zweig auf, und ein alter Worker, der den nächsten Task
des Laufs übernimmt, kann ihn nicht erneut abspielen. Ein gestufter Patch
schließt diese Lücke: Worker deklarieren die Änderungs-IDs, die sie erneut
abspielen können, neue Entscheidungen behalten den alten Zweig bei, bis ein
Operator die Änderung aktiviert, und ein Worker, der einen aufgezeichneten
Patch nicht erneut abspielen kann, übergibt den Task an einen, der es kann.

Gestufte Patches benötigen Native Server 3.37.0 oder neuer mit
`DW_WORKFLOW_TURN_ENROLLMENT=true` und Worker mit Protokoll 1.24. Go-, PHP-,
Python- und Rust-Worker sowie TypeScript-Worker ab 0.4.0 deklarieren
unterstützte Patch-IDs. [Gestufte Patches](../polyglot/staged-patches.md) beschreibt den
Lebenszyklus (vormerken, ausrollen, aktivieren, als veraltet markieren und
entfernen), das Zurückrollen und Beispiele.

## Offene Läufe prüfen, bevor Sie einen Zweig ausmustern {#check-version-usage}

Bevor Sie eine Mindestversion erhöhen oder einen alten `patched()`-Zweig
löschen, ermitteln Sie die offenen Läufe, die noch davon abhängen. Fragen Sie
dazu einen Workflow-Typ, eine Änderungs-ID und die Mindestversion ab, die Sie
behalten möchten. Verwenden Sie für einen `patched()`-Änderungspunkt das
Minimum `1`.

Jeder offene Lauf fällt in einen von drei Zuständen:

- **legacy:** Er hat eine Version unterhalb des Minimums aufgezeichnet und
  würde daher beim Replay den Zweig durchlaufen, den Sie entfernen möchten.
- **current:** Er hat eine Version auf oder über dem Minimum aufgezeichnet.
- **unknown:** Er hat für diese Änderungs-ID keinen Marker aufgezeichnet
  (`marker_absent`), oder seine Historie ist nicht verfügbar
  (`history_unavailable`) oder ungültig (`history_invalid`).

Ein Lauf, der gestartet wurde, bevor es den Änderungspunkt gab, nimmt beim
Replay den alten Zweig, ohne einen Marker aufzuzeichnen, und erscheint daher
als **unknown**, nicht als legacy. Ein Lauf, der den Änderungspunkt noch nicht
erreicht hat, ist ebenfalls unknown und kann noch die alte Version
aufzeichnen. Mustern Sie einen Zweig erst aus, wenn **legacy und unknown beide
null** sind, nachdem Sie neue Starts gestoppt haben, die noch den alten Pfad
nehmen könnten.

Die Zählungen umfassen jeden offenen Lauf, vor jedem Zustandsfilter und jeder
Seitenbegrenzung, und enthalten keine geschlossenen Läufe. Das Ergebnis ist
dasselbe, gleich welches SDK die Marker aufgezeichnet hat. Die Ergebnisse
werden nach Lauf-ID seitenweise geliefert; starten Sie die Abfrage neu,
nachdem Sie etwas geändert haben.

| Wo | Wie |
| --- | --- |
| Waterline | Die Seite **Version usage**. |
| CLI | `dw workflow:version-usage <workflow-type> <change-id> --min-version=N`, mit `--state`, `--limit`, `--namespace` und `--json`. |
| Server-API | `GET /api/workflow-version-usage` auf Server 3.12.0 oder neuer, der `capabilities.workflow_version_usage` ankündigt. |
| Go | `c.WorkflowVersionUsage(ctx, client.VersionUsageOptions{WorkflowType: "orders.process", ChangeID: "orders.fraud-check", MinVersion: 1})` |
| PHP | `$client->workflowVersionUsage('orders.process', 'orders.fraud-check', 1)` |
| Python | `await client.workflow_version_usage("orders.process", "orders.fraud-check", 1)`, ab 2.56.0 |
| Rust | `client.workflow_version_usage(VersionUsageOptions::new("orders.process", "orders.fraud-check", 1)).await?`, ab 6.8.0 |
| TypeScript | Keine Client-Methode; verwenden Sie die CLI oder die Server-API. |

Ein älterer Server meldet die Prüfung als nicht verfügbar; er gibt nie ein
leeres Ergebnis zurück. Die Prüfung ist eine Live-Beobachtung, keine
Bereitstellungssperre.

## Replay vor einem Build-Wechsel {#replay-before-changing-builds}

Bevor Sie einen neuen Build promoten, spielen Sie repräsentative offene und
kürzlich geschlossene Historien gegen genau dessen Code erneut ab. Spielen Sie
vor einem Rollback die vom neueren Build geschriebenen Historien gegen den
älteren erneut ab. Folgen Sie der
[Replay-Testprüfung](../testing.md#replay-before-deployment). Eine kompatible
Build-Kohorte oder ein Definitions-Fingerabdruck beweist keine
Replay-Kompatibilität.

[Rollout von Worker-Build-IDs](../polyglot/worker-build-id-rollout.md)
beschreibt Build-Kohorten, Promotion, das Leeren von Workern und das
Verschieben einer langlebigen Kette auf einen neuen Build bei ihrem nächsten
[Continue-as-new](./continue-as-new.md#continue-on-a-promoted-build).

## Aufgezeichnete Eingabeargumente weiterentwickeln {#evolving-recorded-entry-arguments}

Ein Lauf behält die bei seinem Start aufgezeichneten Argumente, und eine
Bereitstellung schreibt sie nicht um. Beim Replay bindet der Worker diese
aufgezeichneten Werte an den heutigen Einstiegspunkt des Workflows, **bevor
irgendein Workflow-Code läuft**, sodass ein `patched()`-Zweig im Rumpf eine
inkompatible Signatur nicht retten kann.

| Änderung am Einstieg | Wirkung auf einen mit `[7]` aufgezeichneten Lauf |
| --- | --- |
| Ein optionales letztes Argument mit Standardwert hinzufügen | Das alte Argument wird weiterhin gebunden; das neue erhält seinen Standardwert. |
| Ein erforderliches letztes Argument hinzufügen | Der alte Lauf hat keinen Wert dafür. |
| Führende Argumente einfügen, entfernen oder umordnen | Aufgezeichnete Werte landen beim falschen Parameter. |
| Den Typ eines Arguments ändern, etwa von Ganzzahl zu Zeichenkette | Die aufgezeichnete Ganzzahl wird nicht zu einer Zeichenkette. |
| In Rust dem Eingabetyp ein Pflichtfeld hinzufügen | Die aufgezeichnete Eingabe lässt sich nicht dekodieren. Fügen Sie stattdessen ein optionales Feld oder eines mit Serde-Standardwert hinzu. |

Bevorzugen Sie ein zusätzliches, optionales letztes Argument oder einen neuen
Workflow-Typ für einen anderen Eingabevertrag. Testen Sie die gespeicherten
Eingaben echter Läufe gegen die neue Definition, einschließlich eines kalten
Replays nach einem dauerhaften Wartevorgang.

[Workflow-Eingaben sicher ändern](./changing-workflow-input.md) zeigt ein vollständiges Beispiel
mit einem Replay-Test für jedes SDK.

### Schutz am Workflow-Einstieg im Dienstmodus {#service-sdk-entry-safeguard}

Die SDKs für PHP, Python und Rust prüfen aufgezeichnete Eingabeargumente,
bevor Workflow-Code läuft. Eine inkompatible Eingabe lässt den
**Workflow-Task** mit `failure_reason: workflow_entry_arguments_mismatch`
fehlschlagen; der Worker sendet kein `fail_workflow`, sodass der **Lauf** mit
unveränderter Eingabe, Historie, Build-Bindung und Fristen offen bleibt. PHP
prüft erforderliche Positionsargumente und ihre deklarierten Typen. Python
prüft Argumentanzahl und Standardwerte; Annotationen werden nicht
durchgesetzt. Die typisierten Rust-Adapter prüfen, dass sich die Eingabe
dekodieren lässt. Die SDKs für Go und TypeScript melden diesen Grund nicht.

Prüfen Sie `latest_workflow_task_failure.reason` in der Debug-Antwort des
Laufs, stellen Sie Code wieder her, der die ursprüngliche Eingabe akzeptiert,
und folgen Sie dann
[Ablehnung am Einstieg im Dienstmodus und Wiederherstellung](../failures-and-recovery.md#service-entry-recovery).
Ersetzen Sie keine Eingabe, ändern Sie keine Historie und setzen Sie keine
Frist zurück. Anwendungscode, der erfolgreich gebunden wird und dann eine
Ausnahme auslöst, lässt den Lauf weiterhin wie gewohnt fehlschlagen. Sicheres
Routing von Ersatz-Workern nutzt außerdem die
[Worker-Fähigkeit zur Einstiegsprüfung](../polyglot/worker-compatibility-routing.md#definition-fingerprint-evolution).

## Argumente und Ergebnisse von Aktivitäten weiterentwickeln {#evolving-activity-arguments-and-results}

Eine Aktivität hat zwei gespeicherte Verträge: die beim Einplanen
aufgezeichneten Argumente und das beim Abschluss aufgezeichnete Ergebnis. Eine
Bereitstellung migriert keines von beiden. Ein ausstehender Versuch oder eine
Wiederholung erhält die ursprünglichen Argumente und läuft auf dem Worker, der
ihn übernimmt, möglicherweise einem mit dem älteren Build. Beim Replay erhält
Workflow-Code das aufgezeichnete Ergebnis, ohne die Aktivität erneut
auszuführen. Ein übereinstimmender Typ und eine übereinstimmende Position der
Aktivität sind keine Schemaprüfung, daher kann eine geänderte Nutzdatenform
Anwendungscode ohne Replay-Fehler scheitern lassen.

### Optionale Eingaben ergänzen {#additive-activity-input}

Behalten Sie bestehende Positionsargumente und ihre Bedeutung bei und ergänzen
Sie neue Eingaben als optionales letztes Argument mit Standardwert (PHP,
Python, TypeScript) oder als optionales Feld der Eingabe-Struct (Go, Rust).
Ein Standardwert füllt einen fehlenden Wert; er konvertiert keinen
inkompatiblen aufgezeichneten Wert und repariert kein umgeordnetes Argument.
Halten Sie die Aktivität idempotent: Eine Wiederholung kann nach der
Bereitstellung laufen.

### Ältere Ergebnisse mit einem Ersatzwert lesen {#additive-activity-result}

Wenn ein neues Ergebnis ein Feld ergänzt, muss Workflow-Code weiterhin ältere
aufgezeichnete Ergebnisse ohne dieses Feld akzeptieren. Lesen Sie das Feld mit
einem Ersatzwert, der die bisherige fachliche Bedeutung erhält, etwa einer
Standardwährung, und behalten Sie den Ersatzwert für jede Historie bei, die
noch erneut abgespielt werden kann, einschließlich Abfragen. Stellen Sie
kompatible Leser vor den Schreibern bereit, die die neue Form erzeugen.

### Für einen anderen Vertrag einen neuen Typ verwenden {#incompatible-activity-contract}

Bei einem umbenannten Feld, einer anderen Darstellung oder einer geänderten
Bedeutung lassen Sie den alten Aktivitätstyp registriert und fügen einen neuen
hinzu. Legen Sie die Umschaltung hinter `patched()` am Einplanungsaufruf,
sodass alte Historien ihre alte Aktivität behalten und neue Läufe den neuen
Typ einplanen. Ein Zweig innerhalb der Aktivität kann keine Argumente
reparieren, die scheitern, bevor ihr Rumpf läuft, und ein Marker schreibt
keine Ergebnisse um, die bereits in der Historie stehen.

Testen Sie beide Bereitstellungsgrenzen mit den echten Paketen: Planen Sie mit
altem Code ein und führen Sie die Aktivität mit neuem Code aus, und schließen
Sie dann mit altem Aktivitätscode ab und spielen Sie mit neuem Workflow-Code
erneut ab. Lesen Sie auch die
[Anleitung zum Weiterentwickeln von Signal-Nutzdaten](./signals.md#evolve-a-signal-payload).

Wenn Sie Workflows mit der eingebetteten Laravel-Bibliothek ausführen, siehe
[Eine Laravel-Anwendung in den Dienstmodus überführen](/docs/laravel-adoption/).
