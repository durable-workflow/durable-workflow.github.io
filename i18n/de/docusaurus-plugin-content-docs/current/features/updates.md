---
sidebar_position: 3
title: Updates
description: Senden Sie einem laufenden Workflow auf dem Durable Workflow Server ein Update und erhalten Sie sein Ergebnis, mit Update-Handlern und Validatoren in Go, PHP, Python, Rust und TypeScript sowie den Regeln des Servers für Annahme und Ablehnung.
tags:
  - commands
  - updates
keywords:
  - Workflow-Update
  - Update-Validator
  - Request-Response-Workflow
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';
import SdkSupport from '@site/src/components/SdkSupport';

# Updates {#updates}

Ein Update stellt einem laufenden Workflow eine benannte Eingabe zu und gibt
ein Ergebnis zurück. Der Server zeichnet das Update auf, ein Worker wendet es
auf den Lauf an, und der Aufrufer kann auf das Ergebnis des Handlers warten
oder es später lesen. Verwenden Sie ein Update, wenn der Aufrufer wissen muss,
dass der Workflow die Eingabe angenommen und angewendet hat, etwa beim
Hinzufügen eines Artikels zu einer offenen Bestellung. Verwenden Sie ein
[Signal](./signals.md), wenn eine Empfangsbestätigung genügt, und eine
[Abfrage](./queries.md), um Zustand zu lesen, ohne ihn zu ändern.

## Was der Server aufzeichnet und ablehnt {#what-the-server-records-and-refuses}

Ein Update ist `POST /api/workflows/{workflowId}/update/{updateName}` auf der
[Control Plane](../polyglot/server-api-reference.md#workflow-commands). Es
richtet sich an den aktuellen Lauf. Die laufbezogene Form,
`/api/workflows/{workflowId}/runs/{runId}/update/{updateName}`, wird nur
angenommen, solange dieser Lauf der aktuelle ist. Der Anfragetext enthält:

| Feld | Bedeutung |
| --- | --- |
| `input` | Die Argumente des Updates. |
| `request_id` | Der [Befehlsschlüssel](#recover-after-an-uncertain-response). Erforderlich, wenn das Update einen Validator hat. |
| `wait_for` | `accepted` (Standard) antwortet, sobald das Update aufgezeichnet ist. `completed` wartet zusätzlich auf das Ergebnis des Handlers. |
| `wait_timeout_seconds` | Wie lange ein Warten mit `completed` dauert, 1 bis 60 Sekunden. Der Standard ist `DW_V2_UPDATE_WAIT_COMPLETION_TIMEOUT_SECONDS`, 10 Sekunden. |

Ein Update durchläuft diese Phasen, die jeweils in der Historie des Laufs
aufgezeichnet werden:

1. **Angenommen.** Der Server zeichnet in einer Transaktion den Update-Befehl,
   einen Update-Datensatz mit dem Status `accepted` und ein
   `UpdateAccepted`-Ereignis auf. Die Antwort enthält die `update_id`.
2. **Angewendet.** Der Server gibt das Update mit dem nächsten Task des
   Workflows an einen Worker und zeichnet `UpdateApplied` auf. Der Worker führt
   den Handler aus.
3. **Abgeschlossen oder fehlgeschlagen.** Der Server zeichnet
   `UpdateCompleted` mit dem Ergebnis des Handlers oder dessen Fehlschlag auf.
   Ein fehlgeschlagener Handler lässt nur das Update fehlschlagen; der Lauf
   bleibt offen.

Die Antwort enthält `update_status` mit `accepted`, `completed`, `failed` oder
`rejected`. Ein abgeschlossenes Update antwortet mit `200` und `result`. Ein
angenommenes Update oder ein Warten mit `completed`, das in einen Timeout
gelaufen ist, antwortet mit `202`; lesen Sie das Ergebnis später mit
`GET /api/workflows/{workflowId}/updates/{updateId}`, das dieselben
Abfrageparameter `wait_for` und `wait_timeout_seconds` entgegennimmt. Ein
fehlgeschlagenes Update antwortet mit `422`, der Fehlermeldung und ihrem Typ in
`failure_type`.

Der Server lehnt ein Update ab, wenn:

| Ablehnung | Status, `reason` und `outcome` |
| --- | --- |
| Im Namespace kein Workflow mit dieser ID existiert. | `404`, `instance_not_found` |
| Die Anfrage einen Lauf nennt, der nicht mehr der aktuelle ist. | `409`, `historical_run_command_rejected` |
| Noch kein Worker den ersten Workflow-Task des Laufs abgeschlossen hat, auch direkt nach einem Continue-as-new. Nichts wird aufgezeichnet; senden Sie das Update noch einmal. | `409`, `contract_pending`, mit `retryable: true` |
| Der aktuelle Lauf geschlossen ist. | `409`, `run_not_active`, `rejected_not_active` |
| Der aufgezeichnete Vertrag des Laufs den Update-Namen nicht deklariert. | `404`, `unknown_update`, `rejected_unknown_update` |
| Die Argumente nicht zu den deklarierten Parametern des Updates passen. | `422`, `invalid_update_arguments`, `rejected_invalid_arguments`, mit `validation_errors` |
| Der Lauf bereits `pending_update_count` angenommene Updates hält oder die Argumente größer als `payload_size` sind. | `409`, `structural_limit_exceeded`; siehe [strukturelle Grenzen](../constraints/structural-limits.md#pending-signals-and-updates) |
| Der Validator des Updates es abgelehnt hat. | `422`, `update_validator_rejected`, `rejected_invalid_arguments`; siehe [Validatoren](#validate-updates-before-acceptance) |
| Das Update einen Validator hat und die Anfrage keine `request_id` enthält. | `422`, `update_validation_request_id_required` |
| Die `request_id` bereits einen anderen Befehl bezeichnet. | `409`, `request_id_conflict` |

Ein abgelehntes Update erhält den Status `rejected` und ein
`UpdateRejected`-Ereignis. Ein Replay ignoriert dieses Ereignis, der Handler
läuft nie, und der Workflow wird nicht geweckt.

Ein Update, das angenommen wird, während der Workflow-Task läuft, der den Lauf
abschließt, erhält wie ein Signal eine Zustellungsrunde, bevor der Lauf
schließt. Sein Handler läuft, und der Aufrufer erhält das Ergebnis. Updates,
die angenommen, aber noch nicht angewendet sind, wenn ein Lauf fehlschlägt,
abgebrochen oder beendet wird, werden als fehlgeschlagen geschlossen. Wird ein
Lauf als neuer Lauf fortgesetzt, gehen seine angenommenen Updates, die der
Worker noch nicht angewendet hat, in Befehlsreihenfolge auf den neuen Lauf
über.

## Ein Update behandeln und senden {#handle-and-send-an-update}

Jedes Beispiel fügt einer offenen Bestellung über ein Update `add-note`
Notizen hinzu. Der Validator lehnt eine leere Notiz ab, bevor der Server sie
annimmt, und der Client sendet das Update mit einer Request-ID und wartet auf
das Ergebnis.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"
	"errors"
	"strings"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/client"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct{ ID string }

type Note struct{ Text string }

type notesKey struct{}

var (
	CollectOrder = dw.Workflow[Order, []string]("orders.collect")
	AddNote      = dw.Update[Note, int]("add-note")
	CloseOrder   = dw.Signal[dw.Unit]("close")
)

func Register(registry *worker.Registry) error {
	return errors.Join(
		worker.RegisterWorkflow(registry, CollectOrder, func(ctx workflow.Context, order Order) ([]string, error) {
			notes := &[]string{}
			ctx = workflow.WithValue(ctx, notesKey{}, notes)
			if _, err := workflow.AwaitSignal(ctx, CloseOrder); err != nil {
				return nil, err
			}
			return *notes, nil
		}),
		worker.RegisterSignal(registry, CollectOrder, CloseOrder, nil),
		// Runs at the workflow's durable wait and returns the update's result.
		worker.RegisterUpdate(registry, CollectOrder, AddNote, func(ctx workflow.Context, note Note) (int, error) {
			notes := ctx.Value(notesKey{}).(*[]string)
			*notes = append(*notes, note.Text)
			return len(*notes), nil
		}),
		// Runs before the Server accepts the update. An error refuses it.
		worker.RegisterUpdateValidator(registry, CollectOrder, AddNote, func(_ workflow.ReadOnlyContext, note Note) error {
			if strings.TrimSpace(note.Text) == "" {
				return errors.New("note text is required")
			}
			return nil
		}),
	)
}

func AddGiftNote(ctx context.Context, sdk *client.Client) (int, error) {
	handle, err := client.SelectWorkflow[[]string](ctx, sdk, "order-1042")
	if err != nil {
		return 0, err
	}
	update, err := client.StartUpdate(ctx, handle, AddNote, Note{Text: "gift wrap"},
		client.UpdateOptions{RequestID: "order-1042-gift-note"})
	if err != nil {
		return 0, err
	}
	return update.Result(ctx)
}
```

Der Update-Handler erhält die Kontextwerte des Workflows und kann sie ändern,
aber keine dauerhaften Operationen starten. `client.StartUpdate` kehrt zurück,
sobald das Update angenommen ist, und `Result` wartet auf das Ergebnis. Siehe
[Updates](https://go.durable-workflow.com/sdk/client/#PrepareUpdate) in der
Go-Dokumentation.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Signal;
use DurableWorkflow\Attribute\Update;
use DurableWorkflow\Attribute\UpdateValidator;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Client;
use DurableWorkflow\Worker\QueryContext;
use DurableWorkflow\Worker\WorkflowContext;

final class OrderNotesWorkflow
{
    #[Workflow('orders.collect')]
    public function run(WorkflowContext $context, string $orderId): array
    {
        $context->waitCondition(
            static fn (): bool => $context->signals('close') !== [],
            key: 'order-closed',
        );

        // Workflow code reads each accepted update's arguments from history.
        return array_map(static fn (array $arguments): string => $arguments[0], $context->updates('add-note'));
    }

    #[Signal('close')]
    public function close(): void
    {
    }

    // Runs once for a newly accepted update and returns its result.
    #[Update('add-note')]
    public function addNote(QueryContext $context, string $text): array
    {
        return ['note' => trim($text)];
    }

    // Runs before the Server accepts the update. Throwing refuses it.
    #[UpdateValidator('add-note')]
    public function validateAddNote(QueryContext $context, string $text): void
    {
        if (trim($text) === '') {
            throw new \InvalidArgumentException('Note text is required.');
        }
    }
}

$client = new Client(
    baseUri: getenv('DURABLE_WORKFLOW_SERVER_URL'),
    token: getenv('DURABLE_WORKFLOW_AUTH_TOKEN'),
);

$result = $client->updateWorkflow(
    'order-1042',
    'add-note',
    ['gift wrap'],
    requestId: 'order-1042-gift-note',
);
```

Der `#[Update]`-Handler berechnet das Ergebnis des Updates aus einem
`QueryContext`. Der Workflow-Code sieht die Argumente jedes angenommenen Updates
über `$context->updates()`. `updateWorkflow()` wartet standardmäßig auf den
Abschluss, und `updateOutcome()` liest ein gespeichertes Update später. Siehe
[Update-Validatoren](https://php.durable-workflow.com/build/messages/#refuse-an-update-before-its-accepted)
und [Ein akzeptiertes Update später
lesen](https://php.durable-workflow.com/build/messages/#apply-a-tracked-update)
in der PHP-Dokumentation.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Client, workflow


@workflow.defn(name="orders.collect")
class OrderNotes:
    def __init__(self) -> None:
        self.notes: list[str] = []
        self.closed = False

    @workflow.signal("close")
    def close(self) -> None:
        self.closed = True

    # Changes the replayed state and returns the update's result.
    @workflow.update("add-note")
    def add_note(self, text: str) -> int:
        self.notes.append(text.strip())
        return len(self.notes)

    # Runs before the Server accepts the update. Raising refuses it.
    @add_note.validator
    def validate_add_note(self, text: str) -> None:
        if not text.strip():
            raise ValueError("note text is required")

    def run(self, ctx: workflow.WorkflowContext, order_id: str):
        yield ctx.wait_condition(lambda: self.closed, key="order-closed")
        return self.notes


async def add_gift_note(client: Client) -> int:
    receipt = await client.update_workflow(
        "order-1042",
        "add-note",
        args=["gift wrap"],
        wait_for="completed",
        request_id="order-1042-gift-note",
    )
    return receipt["result"]
```

Die `@workflow.update`-Methode ändert wie eine Signal-Methode den Zustand der
Workflow-Instanz und gibt das Ergebnis zurück. `update_workflow()` wartet nur
auf die Annahme, sofern Sie nicht `wait_for="completed"` übergeben. Siehe
[Signale, Abfragen und Updates](https://python.durable-workflow.com/guides/messages/)
in der Dokumentation des Python SDK.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, wait_condition, Client, QueryContext, UpdateRejection, Value, Worker};

fn register(worker: &mut Worker) -> durable_workflow::Result<()> {
    worker.register_workflow("orders.collect", |ctx, _input| async move {
        let closed = ctx.clone();
        wait_condition!(ctx, "order-closed", move || Ok(!closed.signals("close")?.is_empty())).await?;
        // Workflow code reads each accepted update's arguments from history.
        let notes: Vec<Value> = ctx.updates("add-note")?.into_iter().map(|arguments| arguments[0].clone()).collect();
        Ok(json!(notes))
    });
    worker.declare_workflow_signal::<()>("orders.collect", "close")?;
    // Runs once for a newly accepted update and returns its result.
    worker.register_update("orders.collect", "add-note", |_ctx: QueryContext, args| async move {
        Ok(json!({"note": args[0]}))
    });
    // Runs before the Server accepts the update. A rejection refuses it.
    worker.register_update_validator("orders.collect", "add-note", |_ctx: QueryContext, args: Value| {
        if args[0].as_str().is_none_or(|text| text.trim().is_empty()) {
            return Err(UpdateRejection::new("note text is required").with_validation_error("text", "is required"));
        }
        Ok(())
    });
    Ok(())
}

async fn add_gift_note(client: &Client) -> durable_workflow::Result<()> {
    let result = client
        .update_workflow("order-1042", "add-note", ["gift wrap"], Some("order-1042-gift-note"))
        .await?;
    println!("{result}");
    Ok(())
}
```

Der Update-Handler berechnet das Ergebnis aus einem `QueryContext`, und der
Workflow-Code liest angenommene Updates mit `ctx.updates()`. `update_workflow()`
wartet auf den Abschluss; `update_workflow_receipt()` gibt die Bestätigung mit
der `update_id` zurück. Siehe
[Workflow-Updates](https://rust.durable-workflow.com/durable_workflow/guide/messages/index.html)
und
[Update-Validatoren](https://rust.durable-workflow.com/durable_workflow/guide/messages/index.html#refuse-an-update-before-it-is-accepted)
in der Rust-Dokumentation.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="updates.ts"
import { Client } from '@durable-workflow/sdk/client';
import { defineSignal, defineUpdate, defineWorkflow } from '@durable-workflow/sdk/workflow';

export const addNote = defineUpdate<[text: string], number>('add-note');
export const closeOrder = defineSignal<[]>('close');

export const collectOrder = defineWorkflow(
  'orders.collect',
  async (ctx, orderId: string) => {
    const notes: string[] = [];
    ctx.setUpdateHandler(
      addNote,
      (text) => {
        notes.push(text.trim());
        return notes.length;
      },
      {
        // Runs before the Server accepts the update. Throwing refuses it.
        validator: (text) => {
          if (text.trim() === '') {
            throw new Error('note text is required');
          }
        },
      },
    );
    await ctx.waitForSignal(closeOrder);
    return notes;
  },
  { signals: [closeOrder], updates: [addNote], updateValidators: [addNote] },
);

const client = new Client({
  endpoint: process.env.DURABLE_WORKFLOW_SERVER_URL ?? 'http://localhost:8080',
  token: process.env.DURABLE_WORKFLOW_AUTH_TOKEN,
});
const noteCount = await client
  .handle<string[]>('order-1042')
  .update(addNote, ['gift wrap'], { requestId: 'order-1042-gift-note' });
```

Der Handler ändert die Variablen des Workflows und gibt das Ergebnis zurück.
Er kann asynchron sein, darf aber keinen dauerhaften Aufruf erwarten.
`handle.update()` wartet auf den Abschluss und sendet eine zufällige
Request-ID, wenn Sie keine übergeben. Siehe
[`ctx.setUpdateHandler()`](https://typescript.durable-workflow.com/api/sdk/workflow/WorkflowContext/#setupdatehandler) in der TypeScript-API-Referenz.

</TabItem>
</Tabs>

## Updates vor der Annahme validieren {#validate-updates-before-acceptance}

Ohne Validator wird ein Update, das gegen eine Geschäftsregel verstößt,
angenommen, und anschließend schlägt sein Handler fehl. Der Aufrufer kann eine
fehlerhafte Anfrage nicht von einer fehlgeschlagenen Operation unterscheiden.
Ein Validator lehnt die Anfrage ab, bevor der Server sie aufzeichnet.

Wenn der Vertrag eines Laufs einen Validator für das Update deklariert, nimmt
der Server das Update nicht direkt an. Er:

1. prüft die deklarierten Argumente und verlangt eine `request_id`;
2. stellt einen Update-Validierungs-Task in die Task-Queue des Laufs, und der
   Aufrufer wartet bis zu `DW_UPDATE_VALIDATION_TIMEOUT` Sekunden (Standard
   10);
3. lässt einen Worker, der Validierung ankündigt, den Lauf erneut abspielen
   und nur den Validator aufrufen;
4. nimmt das Update an, wenn der Validator es billigt, oder zeichnet die
   Ablehnung auf.

Ein Validator liest den aus der festgeschriebenen Historie wiederhergestellten
Zustand. Ein Update, das angenommen, aber noch nicht angewendet ist, ist für
ihn nicht sichtbar. Er kann keine dauerhaften Operationen starten, und
Änderungen, die er am Workflow-Zustand vornimmt, werden verworfen. Validatoren
werden nicht in der Historie aufgezeichnet und laufen nie während eines
Replays, daher beeinflussen sie den Determinismus nicht.

Trifft keine Validierungsantwort ein, wird nichts angenommen:

| Problem | Status und `reason` |
| --- | --- |
| Kein aktiver Worker kann das Update validieren. | `409`, `update_validator_worker_unavailable`, `update_validation_capability_unsupported` oder `update_validator_worker_incompatible` |
| Kein Worker hat den Task rechtzeitig übernommen, oder der Worker hat nicht rechtzeitig geantwortet. | `504`, `update_validation_task_not_claimed` oder `update_validation_execution_timeout` |
| Der Validator ist aus einem anderen Grund als einer Ablehnung fehlgeschlagen. | `409`, `update_validation_failed` |

Wiederholen Sie diese Anfragen mit derselben Request-ID. Nach einem `504`
läuft die Validierung weiter, und die Wiederholung bekommt ihre Antwort, auch
eine verspätete. Ein abgelehntes Update
behält seine Request-ID: Eine Wiederholung mit denselben Argumenten gibt die
aufgezeichnete Ablehnung zurück, ohne den Validator erneut auszuführen. Verwenden
Sie für andere Argumente eine neue Request-ID.

SDKs, mit denen Sie Validatoren schreiben können: <SdkSupport feature="update_validators" />.

| SDK | Validator |
| --- | --- |
| Go | `worker.RegisterUpdateValidator` |
| PHP | `#[UpdateValidator]` oder `Worker::registerUpdateValidator()` |
| Python | `.validator` am Update-Handler, etwa `@add_note.validator`, oder `@workflow.update_validator` |
| Rust | `register_update_validator` |
| TypeScript | `validator` in `setUpdateHandler()`, aufgeführt in `updateValidators` |

## Nach einer unsicheren Antwort wiederherstellen {#recover-after-an-uncertain-response}

Die Annahme, das Ergebnis des Handlers und eine externe fachliche Wirkung sind
getrennte Fakten. Ein Timeout beim Aufrufer kann ein angenommenes Update
weiterlaufen lassen, und eine verlorene Antwort kann ein bereits
aufgezeichnetes Ergebnis verbergen. Eine spätere Ablehnung eines neuen Updates
sagt Ihnen nichts über das Ergebnis des ursprünglichen.

Wählen Sie eine Request-ID pro logischem Update, etwa `order-1042-gift-note`,
und speichern Sie sie vor dem Senden zusammen mit der Workflow-ID, der
ursprünglichen Lauf-ID und dem Update-Namen. Senden Sie nach einer verlorenen
Antwort dasselbe Update erneut mit demselben Schlüssel:

- Der Server gibt die ursprüngliche Bestätigung einschließlich ihrer
  `update_id` mit `retained: true` zurück und zeichnet nichts auf. Nachdem der
  Lauf geschlossen oder als neuer Lauf fortgesetzt wurde, gibt die
  Wiederholung weiterhin das ursprüngliche Update zurück; sie nimmt im neuen
  Lauf kein neues an.
- Derselbe Schlüssel mit einem anderen Update-Namen, anderen Argumenten oder
  einem anderen Ziellauf wird mit `409` und `request_id_conflict` abgelehnt.
  Es wird nichts aufgezeichnet.
- Schlüssel umfassen 1 bis 255 Unicode-Zeichen und werden exakt verglichen.
  Ein Update ohne Schlüssel ist immer ein neues Update.

Wenn Sie die `update_id` gespeichert haben, lesen Sie das Ergebnis mit
`GET /api/workflows/{workflowId}/runs/{runId}/updates/{updateId}`, statt
erneut zu senden. Jedes SDK hat dafür einen Aufruf; siehe
[Befehlsschlüssel für Signale und Updates](../polyglot/server-api-reference.md#command-keys).
Das Ergebnis bleibt lesbar, solange die Details des Laufs aufbewahrt werden.
Nachdem die [Historienaufbewahrung](../retention.md) sie
bereinigt hat, ist der Schlüssel vergessen, und dieselbe Request-ID nimmt ein
neues Update an. Fehlende Belege lassen das Ergebnis offen; sie bedeuten
nicht, dass die Wirkung nicht eingetreten ist.

### Die fachliche Wirkung schützen {#protect-the-business-effect}

Eine Request-ID lässt das Update einmal zu. Sie sorgt nicht dafür, dass eine
externe Wirkung, etwa eine Zahlung, nur einmal eintritt:

1. Speichern Sie einen Operationsschlüssel der Anwendung, etwa
   `tenant-1:charge:invoice-123`, und seine Absicht, bevor Sie das Update
   senden. Verwenden Sie den Schlüssel bei der Wiederherstellung erneut.
2. Verwenden Sie in der Aktivität, die die Wirkung ausführt, eine
   Eindeutigkeitsbedingung auf diesem Schlüssel, und speichern Sie das
   Ergebnis der Wirkung in derselben Transaktion. Geben Sie für ein Duplikat
   mit derselben Absicht das gespeicherte Ergebnis zurück, und lehnen Sie eine
   abweichende Absicht ab.
3. Verwenden Sie bei einem externen Anbieter dessen Idempotenzschlüssel oder
   eine Outbox mit Abgleich.
4. Gleichen Sie nach einer unsicheren Antwort Ihren Operationsdatensatz, das
   Ergebnis des Updates und die Aufzeichnungen des Anbieters ab, bevor Sie
   erneut handeln.

Siehe [Ausführungsgarantien](../constraints/execution-guarantees.md). Bestehende
eingebettete Laravel-Anwendungen wechseln mit [Vom Laravel-Paket
umsteigen](/docs/laravel-adoption/) zu diesen Aufrufen.