---
sidebar_position: 1
title: Signale
description: Senden Sie einem laufenden Workflow auf dem Durable Workflow Server ein Signal, und deklarieren, erwarten und behandeln Sie es im Workflow-Code für Go, PHP, Python, Rust und TypeScript.
tags:
  - commands
  - signals
  - human-in-the-loop
keywords:
  - Workflow-Signale
  - Signalbefehl
  - Human-in-the-Loop-Workflow
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Signale {#signals}

Ein Signal stellt einem laufenden Workflow eine benannte Eingabe zu. Der
Aufrufer erhält eine Antwort, sobald der Server das Signal aufgezeichnet hat;
er wartet nicht darauf, dass der Workflow-Code darauf reagiert. Verwenden Sie
Signale für externe Ereignisse wie eine Freigabe, eine stornierte Bestellung
oder einen abgeschlossenen externen Job. Verwenden Sie ein
[Update](./updates.md), wenn der Aufrufer ein Ergebnis braucht, und einen
[Nachrichtenstrom](./message-streams.md) für eine wiederkehrende, geordnete
Folge von Eingaben.

## Was der Server aufzeichnet und ablehnt {#what-the-server-records-and-refuses}

Ein Signal ist `POST /api/workflows/{workflowId}/signal/{signalName}` auf der
[Control Plane](../polyglot/server-api-reference.md#workflow-commands). Es
richtet sich an den aktuellen Lauf des Workflows. Die laufbezogene Form,
`/api/workflows/{workflowId}/runs/{runId}/signal/{signalName}`, wird nur
angenommen, solange dieser Lauf der aktuelle ist.

Nimmt der Server ein Signal an, zeichnet er in einer Transaktion Folgendes auf:

- einen Signalbefehl mit seinen Argumenten, seiner Befehlssequenz und dem
  authentifizierten Prinzipal;
- einen Signaldatensatz mit dem Status `received`;
- ein `SignalReceived`-Ereignis in der Historie des Laufs.

Die Antwort enthält `outcome: "signal_received"` und die `command_id`. Das
bestätigt, dass das Signal dauerhaft gespeichert ist. Es bestätigt nicht, dass
der Workflow-Code es verarbeitet hat.

Der Server lehnt ein Signal ab, wenn:

| Ablehnung | Status und `reason` |
| --- | --- |
| Im Namespace kein Workflow mit dieser ID existiert. | `404`, `instance_not_found` |
| Die Anfrage einen Lauf nennt, der nicht mehr der aktuelle ist. | `409`, `historical_run_command_rejected` |
| Der aktuelle Lauf geschlossen ist. | `409`, `run_not_active` |
| Der aufgezeichnete Vertrag des Laufs den Signalnamen nicht deklariert. | `404`, `unknown_signal` |
| Die Argumente nicht zu den deklarierten Parametern des Signals passen. | `422`, `invalid_signal_arguments`, mit `validation_errors` |
| Der Lauf bereits `pending_signal_count` nicht angewendete Signale hält oder die Argumente größer als `payload_size` sind. | `409`, `structural_limit_exceeded`; siehe [strukturelle Grenzen](../constraints/structural-limits.md#pending-signals-and-updates) |
| Der Name `__durable_workflow_message_stream` lautet, den der Transport der [Nachrichtenströme](./message-streams.md) verwendet. | `422`, `runtime_reserved_signal` |
| Der Name leer ist, länger als 255 Bytes ist oder ein Steuerzeichen enthält. | `422`, mit dem fehlerhaften Feld |
| Die `request_id` bereits einen anderen Befehl bezeichnet. | `409`, `request_id_conflict`; siehe [Befehlsschlüssel](#retry-with-the-same-command-key) |

Ein abgelehntes Signal fügt der Historie kein Ereignis hinzu. Die Ablehnungen
wegen eines geschlossenen Laufs, eines unbekannten Signals und ungültiger
Argumente werden als abgelehnte Befehle aufbewahrt, mit `outcome` gleich
`rejected_not_active`, `rejected_unknown_signal` oder
`rejected_invalid_arguments`. Eine Ablehnung wegen einer überschrittenen Grenze
wird als abgelehnter Befehl mit dem Grund `structural_limit_exceeded`
aufbewahrt.

Ein Worker deklariert bei seiner Registrierung die Signalnamen jedes
Workflow-Typs. Der Server zeichnet diesen Vertrag im `WorkflowStarted`-Ereignis
des Laufs auf, sodass ein Lauf die Deklarationen behält, mit denen er gestartet
ist. Ein Lauf, der gestartet ist, bevor irgendein Worker seinen Vertrag
deklariert hat, nimmt jeden Signalnamen an.

## Ein Signal deklarieren, erwarten und senden {#declare-wait-for-and-send-a-signal}

Jedes Beispiel deklariert ein Signal `approve` am Workflow `orders.approval`,
wartet im Workflow-Code darauf und sendet es von einem Client mit einer
Request-ID.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/client"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct{ ID string }

type Approval struct{ By string }

var (
	ApproveOrder = dw.Workflow[Order, string]("orders.approval")
	Approve      = dw.Signal[Approval]("approve")
)

func Register(registry *worker.Registry) error {
	err := worker.RegisterWorkflow(registry, ApproveOrder, func(ctx workflow.Context, order Order) (string, error) {
		approval, err := workflow.AwaitSignal(ctx, Approve)
		if err != nil {
			return "", err
		}
		return order.ID + " approved by " + approval.By, nil
	})
	if err != nil {
		return err
	}
	// Declares the signal, so the Server admits it for this workflow type.
	return worker.RegisterSignal(registry, ApproveOrder, Approve, func(workflow.Context, Approval) error { return nil })
}

func SendApproval(ctx context.Context, sdk *client.Client) (client.SignalReceipt, error) {
	handle, err := client.SelectWorkflow[string](ctx, sdk, "order-1042")
	if err != nil {
		return client.SignalReceipt{}, err
	}
	return client.SignalWithRequestID(ctx, handle, Approve, Approval{By: "Ada"}, "approve-order-1042")
}
```

`workflow.AwaitSignal` gibt die nächste Eingabe des Signals zurück, auch eine,
die früher eingetroffen ist. Die Eingabe eines Signals ist ein Struct.
`client.Signal` sendet ein Signal ohne Request-ID, und `client.PrepareSignal`
speichert ein Signal mit Schlüssel, damit ein anderer Prozess es wiederholen
kann. Siehe [Signale](../polyglot/go.md#signals) im Go-SDK-Leitfaden.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Signal;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Client;
use DurableWorkflow\Worker\WorkflowContext;

final class OrderApprovalWorkflow
{
    #[Workflow('orders.approval')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        $context->waitCondition(
            static fn (): bool => $context->signals('approve') !== [],
            key: 'order-approved',
        );
        [$approvedBy] = $context->signals('approve')[0];

        return "{$orderId} approved by {$approvedBy}";
    }

    // Declares the signal and its argument for the Server. It is never called.
    #[Signal('approve')]
    public function approve(string $approvedBy): void
    {
    }
}

$client = new Client(
    baseUri: getenv('DURABLE_WORKFLOW_SERVER_URL'),
    token: getenv('DURABLE_WORKFLOW_AUTH_TOKEN'),
);

$receipt = $client->signalWorkflow(
    'order-1042',
    'approve',
    ['Ada'],
    requestId: 'approve-order-1042',
);
```

Eine `#[Signal]`-Methode deklariert den Namen und die Parameter des Signals.
Der Workflow-Code liest mit `$context->signals()` die Argumente der Signale,
die der Lauf angewendet hat, in der Reihenfolge ihres Eintreffens.
`Worker::declareSignal()` deklariert ein Signal für einen Workflow, der mit
`registerWorkflow()` registriert wurde. Siehe
[Lebenszyklus, Updates, Zeitpläne und Einblick](../polyglot/php.md#lifecycle-updates-schedules-and-visibility)
im PHP-SDK-Leitfaden.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Client, workflow


@workflow.defn(name="orders.approval")
class OrderApproval:
    def __init__(self) -> None:
        self.approved_by: str | None = None

    @workflow.signal("approve")
    def approve(self, approved_by: str) -> None:
        self.approved_by = approved_by

    def run(self, ctx: workflow.WorkflowContext, order_id: str):
        yield ctx.wait_condition(lambda: self.approved_by is not None, key="order-approved")
        return f"{order_id} approved by {self.approved_by}"


async def send_approval(client: Client) -> None:
    receipt = await client.signal_workflow(
        "order-1042", "approve", args=["Ada"], request_id="approve-order-1042",
    )
    print(receipt["outcome"])
```

Eine `@workflow.signal`-Methode läuft bei jedem Replay in der Reihenfolge der
Historie und ändert den Zustand des Workflows im Speicher. Sie muss synchron
sein und darf keine dauerhafte Arbeit planen. `handle.signal()` sendet dieselbe
Anfrage von einem Workflow-Handle aus. Siehe
[Signale, Abfragen und Updates](../polyglot/python.md#signals-queries-and-updates)
im Python-SDK-Leitfaden.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Client, Worker};

fn register(worker: &mut Worker) -> durable_workflow::Result<()> {
    worker.register_workflow("orders.approval", |ctx, input| async move {
        let order_id = input[0].as_str().unwrap_or_default().to_owned();
        // Returns the next "approve" signal, including one sent before this call.
        let approval = ctx.next_signal("approve").await?;
        let approved_by = approval[0].as_str().unwrap_or_default().to_owned();
        Ok(json!(format!("{order_id} approved by {approved_by}")))
    });
    // Declares the signal, so the Server admits it for this workflow type.
    worker.declare_workflow_signals("orders.approval", &["approve"])
}

async fn send_approval(client: &Client) -> durable_workflow::Result<()> {
    let receipt = client
        .signal_workflow_with_request_id("order-1042", "approve", ["Ada"], "approve-order-1042")
        .await?;
    println!("{}", receipt["outcome"]);
    Ok(())
}
```

`ctx.next_signal()` gibt jedes Signal eines Namens genau einmal zurück, in der
Reihenfolge des Eintreffens. `ctx.wait_signal()` wartet nur auf ein Signal, das
nach dem Beginn der Wartezeit gesendet wird, und `ctx.signals()` gibt für ein
`wait_condition!`-Prädikat alle Signale eines Namens zurück. Siehe
[Signale in der Reihenfolge des Eintreffens lesen](../polyglot/rust.md#next-signal)
im Rust-SDK-Leitfaden.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="signals.ts"
import { Client } from '@durable-workflow/sdk/client';
import { defineSignal, defineWorkflow } from '@durable-workflow/sdk/workflow';

export const approve = defineSignal<[approvedBy: string]>('approve');

export const orderApproval = defineWorkflow(
  'orders.approval',
  async (ctx, orderId: string) => {
    const [approvedBy] = await ctx.waitForSignal(approve);
    return `${orderId} approved by ${approvedBy}`;
  },
  { signals: [approve] },
);

const client = new Client({
  endpoint: process.env.DURABLE_WORKFLOW_SERVER_URL ?? 'http://localhost:8080',
  token: process.env.DURABLE_WORKFLOW_AUTH_TOKEN,
});
await client.handle<string>('order-1042').signal(approve, 'Ada');
```

`ctx.setSignalHandler()` behandelt jedes Signal eines Namens, das außerhalb
einer `waitForSignal()`-Wartezeit eintrifft. `handle.signal()` sendet eine
zufällige Request-ID, und `handle.signalWithOptions()` nimmt Ihre eigene an,
sodass eine Wiederholung mit demselben Schlüssel das Signal nur einmal
aufzeichnet. Siehe [Signale](../polyglot/typescript.md#signals) im TypeScript-SDK-Leitfaden.

</TabItem>
</Tabs>

Hat ein Wartezustand eine Frist, lassen Sie immer einen Worker laufen: Sonst
kann die Frist gewinnen, obwohl ein Signal rechtzeitig eintrifft. Siehe
[Signal + Timer](./signal+timer.md).

## Signalunterstützung nach SDK {#signal-support-by-sdk}

| Operation | Go | PHP | Python | Rust | TypeScript |
| --- | --- | --- | --- | --- | --- |
| Ein Signal deklarieren | `worker.RegisterSignal` | `#[Signal]`, `declareSignal()` | `@workflow.signal` | `declare_workflow_signals` | `signals` in `defineWorkflow` |
| Im Workflow-Code warten | `AwaitSignal`, `AwaitCondition` | `waitCondition()` über `signals()` | `wait_condition()` | `next_signal`, `wait_signal`, `wait_condition!` | `waitForSignal()`, `condition()` |
| Handler, der den Zustand ändert | Für `AwaitCondition`-Wartezeiten | Nein; der Code liest `signals()` | `@workflow.signal` | Nein; der Code liest `signals()` | `setSignalHandler()` |
| Mit Request-ID senden | Ja | Ja | Ja | Ja | Ja |
| [Signal-with-Start](#signal-with-start) | Ja | Ja | Ja | Ja | Ja |
| [Einem anderen Workflow ein Signal senden](#signal-another-workflow) | Ja | Ja | Ja | Ja | Ja |

## Zustellung, Schließen und Continue-as-new {#acceptance-and-closure}

Der Server bewahrt ein angenommenes Signal auf, bis der Workflow-Code es
übernimmt. Ein Signal, das eintrifft, während der Workflow auf eine Aktivität,
einen Timer oder einen Kind-Workflow wartet, bleibt ausstehend, und das SDK
übergibt es der nächsten Signal-Wartezeit oder dem nächsten Handler. Die
Signale eines Laufs werden in der Reihenfolge zugestellt, in der der Server sie
angenommen hat.

### Wann ein Signal einen Workflow-Task startet {#when-a-signal-starts-a-workflow-task}

Ein Signal erhält nur dann einen eigenen Workflow-Task, wenn der Lauf keinen
bereiten oder laufenden Workflow-Task hat und das Signal den Lauf voranbringen
kann: Der Lauf wartet in einer Bedingungswarteoperation, deren Timeout noch
nicht ausgelöst hat, er wartet namentlich auf dieses Signal, oder er deklariert
dieses Signal in seinem Workflow-Vertrag. Andernfalls wartet das Signal auf den
nächsten Task des Laufs, zum Beispiel auf den, der auf ein Aktivitätsergebnis
folgt. Externe Worker finden die genauen Regeln und die Fortsetzungsfelder des
Tasks unter
[Wann ein Signal einen Workflow-Task erzeugt](../polyglot/worker-protocol.md#signal-delivery-tasks).

Ein Lauf wird durch einen Abschluss nicht geschlossen, solange ein von ihm
empfangenes Signal noch keine Zustellungsrunde hatte. Der Server hält den Lauf
offen und gibt dem Worker einen neuen Task mit diesem Signal, und der
Workflow-Code entscheidet erneut. Ein Signal, das beim Schließen des Laufs
noch nicht angewendet ist, zum Beispiel nach einem Fehlschlag, einem Abbruch
oder einem Timeout, erhält den Status `rejected`, den Grund
`run_closed_before_signal_applied` und ein `SignalRejected`-Historienereignis.
Die zuvor erhaltene Bestätigung `signal_received` bleibt gültig. Verwenden Sie
ein [Update](./updates.md), wenn der Aufrufer wissen muss, dass der Workflow
die Eingabe angewendet hat.

Wird ein Lauf als neuer Lauf fortgesetzt, gehen die empfangenen, noch nicht
angewendeten Signale in ihrer ursprünglichen Reihenfolge und mit ihren
Argumenten auf den neuen Lauf über, sofern sie an die Workflow-ID gesendet
wurden und der Lauf sie deklariert. Ein Signal, das an eine bestimmte Lauf-ID
gesendet wurde, bleibt bei diesem Lauf. Siehe
[Als neuer Lauf fortsetzen](./continue-as-new.md).

## Starten und Signal senden in einer Operation {#signal-with-start}

Signal-with-Start startet den Workflow oder verwendet seinen offenen Lauf
weiter und zeichnet das Signal in einer Server-Transaktion an diesem Lauf auf.
Ein separater Start mit anschließendem Signal hinterlässt eine Lücke, in der
der Lauf schließen kann und das Signal abgelehnt wird. Signal-with-Start
erfordert Native Server 3.15.0 oder neuer. Die Clients für Go, PHP, Python,
Rust und TypeScript stellen es bereit; die Aufrufe, die Richtlinien für
Duplikate und geschlossene Läufe sowie die Ablehnungen beschreibt
[Signal-with-Start](../polyglot/workflow-signals.md#signal-with-start).

## Einem anderen Workflow ein Signal senden {#signal-another-workflow}

Workflow-Code in Go, PHP, Python, Rust und TypeScript kann mit einem
Workflow-Befehl einem anderen Workflow in seinem Namespace ein Signal senden.
Die Historie des Senders zeichnet die Anfrage und ihr Ergebnis auf, und ein
Replay sendet das Signal nie erneut. Siehe
[Einem anderen Workflow ein Signal senden](../polyglot/workflow-signals.md#signal-another-workflow).

## Namespace-Grenze {#namespace-boundary}

Ein Signal richtet sich an einen Workflow im Namespace des Clients. Eine
geänderte Workflow-ID oder Task-Queue reicht nicht in einen anderen Namespace.
Verwenden Sie für Arbeit, die in einem anderen Namespace veröffentlicht ist,
eine [Service-Operation](../polyglot/service-operations.md).

## Den Payload eines Signals weiterentwickeln {#evolve-a-signal-payload}

Signalargumente werden in der Historie aufgezeichnet, und ein Replay liest sie
mit dem aktuellen Workflow-Code erneut. Halten Sie den Code in der Lage, jede
Form zu lesen, die offene Läufe aufgezeichnet haben:

- Senden Sie ein einzelnes Map-Argument, wenn der Payload wachsen wird, und
  fügen Sie ein Feld wie `schema_version` hinzu. Ein neuerer Sender kann einen
  optionalen Schlüssel hinzufügen, und ein älterer Leser ignoriert ihn.
  Verwenden Sie einen ignorierten Schlüssel nie für etwas, das die
  Autorisierung oder das fachliche Verhalten ändert.
- Halten Sie Pflichtfelder und ihre Bedeutung stabil. Legen Sie fest, ob ein
  fehlender Schlüssel und ein explizites null dasselbe bedeuten.
- Der Server prüft nur die deklarierten Parameter: ihre Anzahl und ihre
  äußeren Typen. Felder innerhalb einer Map validiert er nicht. Diese prüft der
  Workflow-Code, und er kann eine eigene Ablehnung zurückgeben oder
  aufzeichnen.
- Ein Lauf behält die Signaldeklarationen, die bei seinem Start aufgezeichnet
  wurden. Ein Worker, der einen neuen Parameter auf oberster Ebene deklariert,
  ändert nicht, was ein offener Lauf annimmt. Fügen Sie stattdessen einen
  Schlüssel in die bestehende Map ein, oder geben Sie der Änderung einen neuen
  Signalnamen.

Argumente verwenden die gemeinsame
[Avro-Value-Hülle](../polyglot/avro-value-protocol.md), daher liest sich eine
Map, die ein PHP-Client sendet, in einem Workflow in Go, Python, Rust oder
TypeScript gleich. Ein Versionsfeld der Anwendung ist keine Schema-Registry.
Für Änderungen am Workflow-Code selbst siehe [Versionierung](./versioning.md).

## Nach einer unsicheren Antwort {#after-an-uncertain-response}

Ein Timeout oder eine verlorene Antwort kann auftreten, nachdem der Server ein
Signal angenommen hat. Eine spätere Antwort `run_not_active` oder
`instance_not_found` beschreibt die spätere Anfrage, nicht die ursprüngliche.
Auch eine Statusprüfung vor dem Senden hinterlässt eine Lücke, in der der Lauf
schließen oder als neuer Lauf fortgesetzt werden kann.

Bewahren Sie die ursprüngliche Workflow-ID, den Signalnamen, die Argumente und
die Request-ID auf, während Sie nachforschen. Starten Sie keinen
Ersatz-Workflow, nur weil eine Wiederholung abgelehnt wurde.

### Mit demselben Befehlsschlüssel wiederholen {#retry-with-the-same-command-key}

Eine Request-ID macht die Wiederholung selbst sicher. Wählen Sie einen
Schlüssel pro logischem Signal, etwa `approve-order-1042`, und speichern Sie
ihn vor dem Senden mit Ihrem Operationsdatensatz. Senden Sie nach einer
verlorenen Antwort dasselbe Signal erneut mit demselben Schlüssel, Namen,
denselben Argumenten und demselben Ziel:

- Der Server gibt die ursprüngliche Bestätigung mit `retained: true` zurück und
  zeichnet nichts auf. Das funktioniert auch, nachdem der Lauf geschlossen oder
  als neuer Lauf fortgesetzt wurde, solange der ursprüngliche Befehl
  aufbewahrt wird.
- Derselbe Schlüssel mit einem anderen Namen, anderen Argumenten oder einem
  anderen Ziellauf wird mit `409` und `request_id_conflict` abgelehnt. Es wird
  nichts aufgezeichnet.
- Schlüssel umfassen 1 bis 255 Unicode-Zeichen und werden exakt verglichen.
  Ein Signal ohne Schlüssel ist immer ein neues Signal.

Den vollständigen Vertrag und den Aufruf jedes SDK beschreibt
[Befehlsschlüssel für Signale und Updates](../polyglot/server-api-reference.md#command-keys).
Eine Request-ID lässt das Signal einmal zu. Sie sorgt nicht dafür, dass die
Aktivitäten, die das Signal auslöst, nur einmal laufen; geben Sie diesen eine
eigene [Idempotenz](../constraints/idempotent-vs-deterministic.md).

## Identität des Senders und Autorisierung {#sender-identity-and-authorization}

Die Signal-Routen erfordern eine Berechtigung `operator` oder `admin`. Der
Server zeichnet den authentifizierten Prinzipal am Signalbefehl auf, getrennt
von den Argumenten. Ein Argument wie `approvedBy` sind Anwendungsdaten, kein
Nachweis dafür, wer das Signal gesendet hat. Setzen Sie Ihre Geschäftsregel,
etwa wer eine Bestellung freigeben darf, in einem vertrauenswürdigen Gateway
durch, bevor es das Signal weiterleitet, und leiten Sie Akteursfelder aus dem
authentifizierten Benutzer dieses Gateways ab. Siehe
[Signal-Autorisierung und Zuordnung](../polyglot/namespace-auth-workers.md#signal-authorization-and-attribution).

## Verwandte Seiten {#related-pages}

- [Signal + Timer](./signal+timer.md) wartet mit einer Frist auf ein Signal.
- [Auf Bedingungen warten](./condition-waits.md) wartet auf ein Prädikat über
  dem Workflow-Zustand.
- [Revisionen entprellen und zusammenfassen](./debouncing.md) behandelt
  Signalschübe.
- Bestehende eingebettete Laravel-Anwendungen wechseln mit
  [Eine Laravel-Anwendung in den Dienstmodus überführen](/docs/laravel-adoption/)
  zu diesen Aufrufen.
