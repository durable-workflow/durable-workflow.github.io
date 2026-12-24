---
sidebar_position: 18
title: Потоки повідомлень
description: Додавайте впорядковані повідомлення без дублікатів до workflow на Durable Workflow Server і отримуйте їх пакетами в коді workflow на Go, PHP, Python, Rust і TypeScript — і після перезапусків worker, і після continue-as-new.
tags:
  - message-streams
  - workflows
  - continue-as-new
  - AI
keywords:
  - потоки повідомлень
  - вхідна скринька workflow
  - впорядковані повідомлення workflow
  - повторювані повідомлення workflow
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Потоки повідомлень {#message-streams}

Потік повідомлень — це іменована впорядкована вхідна скринька workflow.
Виробник (producer) додає повідомлення, кожне з власним ідентифікатором
повідомлення, а код workflow отримує їх по порядку, пакетами. Server призначає
позиції, відкидає дублікати й зберігає місце workflow у потоці, навіть коли
workflow продовжується як новий. Використовуйте потік для повторюваної серії
вхідних даних, як-от реплік у чаті, подій з іншої системи чи відповідей
людини. Використовуйте [signal](./signals.md) для одиничної події та
[update](./updates.md), коли відправникові потрібен результат.

Потоки повідомлень передають вхідні дані у workflow. Щоб публікувати вихідні
дані з workflow для читачів, використовуйте
[Потоки workflow](../polyglot/workflow-streams.md).

## Що Server записує та відхиляє {#what-the-server-records-and-refuses}

Повідомлення додається через
`POST /api/workflows/{workflowId}/message-streams/{streamName}/messages`. Тіло
запиту містить `message_id` і аргументи повідомлення як `input`. Потік належить
ідентифікатору workflow, а не одному запуску.

Коли Server приймає повідомлення, він:

- призначає йому наступну позицію в потоці, починаючи з 1;
- у тій самій транзакції записує його як доставку поточному запуску workflow
  і будить запуск;
- відповідає `202` з `outcome: "accepted"`, `position` і `cursor_position`
  потоку.

Server зберігає курсор: найвищу позицію, яку спожив workflow. Коли код
workflow отримує пакет, наступне завершення від worker просуває курсор, а
Server записує подію `MessageCursorAdvanced`. Позиції, незавершені
повідомлення, курсор і відкрите очікування — це рядки бази даних, тож вони
переживають заміну worker і перезапуски Server.

Додавання з `message_id`, який уже є в потоці, повторно не доставляються:

| Додавання | Результат |
| --- | --- |
| Той самий `message_id`, той самий payload | `200`, `outcome: "duplicate"`, початкова позиція. Нічого не доставляється повторно. |
| Той самий `message_id`, інший payload | `409`, `reason: "message_identity_conflict"`, початкова позиція. |

Server відхиляє додавання, коли:

| Відмова | Статус і `reason` |
| --- | --- |
| У namespace немає workflow з таким ідентифікатором. | `404`, `instance_not_found` |
| Поточний запуск workflow закрито. | `409`, `run_not_active` |
| Назва потоку не складається з 1–128 символів із набору `A-Z`, `a-z`, `0-9`, `.`, `_`, `:` або `-`. | `422`, з `stream_name` |
| `message_id` відсутній або не складається з 1–191 символу з того самого набору. | `422`, з `message_id` |
| Запуск уже утримує `pending_signal_count` незастосованих signal-ів, включно з повідомленнями, або повідомлення більше за `payload_size`. | `409`, `structural_limit_exceeded`, з `limit_kind` (`pending_signal_count` або `payload_size`), `current_value`, `configured_limit` і `message`. Див. [структурні обмеження](../constraints/structural-limits.md#pending-signals-and-updates) |

Повідомлення передаються як signal-и із зарезервованою назвою
`__durable_workflow_message_stream`, тож обмеження незавершених signal-ів їх
ураховує, а клієнт не може надіслати цю назву як звичайний signal. Код
workflow не оголошує потоків.

`GET /api/workflows/{workflowId}/message-streams` повертає список потоків
workflow, а `.../message-streams/{streamName}` показує один потік. Кожен запис
містить `last_position`, `cursor_position`, `pending_count`, відкрите
очікування, якщо воно є, кількість дубльованих і некоректних додавань, а також
результат і ідентифікатор повідомлення останнього додавання. Діагностика
ніколи не містить payload.

## Додавання та отримання повідомлень {#append-and-receive-messages}

Кожен приклад отримує до десяти повідомлень із потоку `order-events` і додає
одне повідомлення з ідентифікатором `order-event:77`.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/client"
	"go.durable-workflow.com/sdk/workflow"
)

type OrderEvent struct {
	SKU      string `json:"sku"`
	Quantity int    `json:"quantity"`
}

type Received struct {
	MessageID string `json:"message_id"`
	Position  int64  `json:"position"`
}

var OrderEvents = dw.MessageStream[OrderEvent]("order-events")

var OrderInbox = dw.Workflow[dw.Unit, []Received]("orders.message-inbox")

func orderInbox(ctx workflow.Context, _ dw.Unit) ([]Received, error) {
	// Waits for at least one message, then returns up to ten in position order.
	messages, err := workflow.ReceiveMessages(ctx, OrderEvents, 10)
	if err != nil {
		return nil, err
	}
	received := make([]Received, 0, len(messages))
	for _, message := range messages {
		received = append(received, Received{MessageID: message.MessageID, Position: message.Position})
	}
	return received, nil
}

func appendEvent(ctx context.Context, sdk *client.Client) error {
	handle, err := client.SelectWorkflow[[]Received](ctx, sdk, "order-1042")
	if err != nil {
		return err
	}
	appended, err := client.AppendMessage(ctx, handle, OrderEvents, "order-event:77", OrderEvent{SKU: "sku-1", Quantity: 2})
	if err != nil {
		return err
	}
	_ = appended.Position // appended.Duplicate is true for a repeated message ID
	return nil
}
```

`workflow.ReceiveMessage` повертає одне повідомлення. Кожне `workflow.Message`
містить `MessageID`, `Position` і типізований `Input`. Для отримання потрібен
Server, який оголошує `message_streams`, і worker без payload-`Protector`;
інакше воно завершує workflow task невдачею з `message_streams_unavailable`.
Див. [Потоки
повідомлень](https://go.durable-workflow.com/sdk/workflow/#ReceiveMessage) у
документації Go.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Client;
use DurableWorkflow\Worker\MessageStreamMessage;
use DurableWorkflow\Worker\WorkflowContext;

final class OrderInboxWorkflow
{
    #[Workflow('orders.message-inbox')]
    public function run(WorkflowContext $context): array
    {
        // Waits for at least one message, then returns up to ten in position order.
        $messages = $context->messageStream('order-events')->receive(maxItems: 10);

        return array_map(
            static fn (MessageStreamMessage $message): array => [
                'message_id' => $message->messageId,
                'position' => $message->position,
            ],
            $messages,
        );
    }
}

$client = new Client(
    baseUri: getenv('DURABLE_WORKFLOW_SERVER_URL'),
    token: getenv('DURABLE_WORKFLOW_AUTH_TOKEN'),
);

$receipt = $client->appendMessageStream(
    'order-1042',
    'order-events',
    'order-event:77',
    [['sku' => 'sku-1', 'quantity' => 2]],
);
```

`receiveOne()` повертає одне повідомлення. Кожне `MessageStreamMessage` має
`messageId`, `position` і `arguments`. `appendMessage()` дескриптора workflow
додає повідомлення до workflow, якому адресований дескриптор. Див.
[Потоки повідомлень](https://php.durable-workflow.com/build/message-streams/)
у документації PHP SDK.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Client, workflow


@workflow.defn(name="orders.message-inbox")
class OrderInbox:
    def run(self, ctx: workflow.WorkflowContext):
        # Waits for at least one message, then returns up to ten in position order.
        messages = yield from ctx.message_stream("order-events").receive(10)
        return [{"message_id": m.message_id, "position": m.position} for m in messages]


async def append(client: Client) -> None:
    receipt = await client.append_message_stream(
        "order-1042", "order-events", "order-event:77", args=[{"sku": "sku-1", "quantity": 2}],
    )
    print(receipt["outcome"], receipt["position"])
```

`receive()` — це генератор, тож код workflow викликає його через `yield from`.
Кожне `MessageStreamMessage` має `message_id`, `position` і `arguments`.
`append_message()` дескриптора workflow додає повідомлення до workflow, якому
адресований дескриптор.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Client, Worker};

fn register(worker: &mut Worker) {
    worker.register_workflow("orders.message-inbox", |ctx, _input| async move {
        let stream = ctx.message_stream("order-events")?;
        // Waits for at least one message, then returns up to ten in position order.
        let messages = stream.receive(10).await?;
        let received: Vec<_> = messages
            .iter()
            .map(|message| json!({"message_id": message.message_id, "position": message.position}))
            .collect();
        Ok(json!(received))
    });
}

async fn append(client: &Client) -> durable_workflow::Result<()> {
    let receipt = client
        .append_message_stream("order-1042", "order-events", "order-event:77", json!([{"sku": "sku-1", "quantity": 2}]))
        .await?;
    println!("{} {}", receipt["outcome"], receipt["position"]);
    Ok(())
}
```

`ctx.message_stream()` перевіряє назву потоку, а `receive(max_items)` чекає на
перше повідомлення. Кожне повідомлення має `message_id`, `position` і
аргументи. Див.
[`MessageStream`](https://docs.rs/durable-workflow/latest/durable_workflow/struct.MessageStream.html)
у довіднику Rust SDK.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="message-inbox.ts"
import type { Client } from '@durable-workflow/sdk/client';
import { defineWorkflow } from '@durable-workflow/sdk/workflow';

export const orderInbox = defineWorkflow('orders.message-inbox', async (ctx) => {
  // Waits for at least one message, then returns up to ten in position order.
  const messages = await ctx.messageStream('order-events').receive(10);
  return messages.map((message) => ({ messageId: message.messageId, position: message.position }));
});

export async function append(client: Client): Promise<void> {
  const receipt = await client.handle('order-1042').appendMessage('order-events', 'order-event:77', { sku: 'sku-1', quantity: 2 });
  console.log(receipt.outcome, receipt.position); // receipt.duplicate is true for a repeated message ID
}
```

`ctx.messageStream()` перевіряє ім'я потоку, `receive(maxItems)` чекає на
перше повідомлення, а `receiveOne()` повертає одне повідомлення. Кожне
`MessageStreamMessage` має `messageId`, `position` і `args`. Отримання
очікують окремо: воно не може бути учасником `ctx.all()` чи `ctx.race()`.
`handle.appendMessage(stream, messageId, ...args)` повертає
`MessageAppendReceipt` з `outcome`, `position` і `cursorPosition`. Див.
[`MessageStream`](https://typescript.durable-workflow.com/api/sdk/workflow/MessageStream/) у довіднику TypeScript API.

</TabItem>
</Tabs>

## Отримання пакетами {#receive-in-batches}

Отримання запитує від 1 до 100 повідомлень:

- Коли є незавершені повідомлення, воно одразу повертає їх, до максимуму, у
  порядку позицій.
- Коли незавершених повідомлень немає, worker записує очікування, і workflow
  спить, доки його не розбудить наступне додавання. Тоді воно повертає те, що
  надійшло.
- Кожне повідомлення повертається один раз. Replay повертає ті самі пакети з
  історії, тож worker на заміну бачить ті самі повідомлення на тих самих
  кроках.

Повідомлення, що надходять, поки workflow виконує activity, залишаються
незавершеними до наступного отримання. Обирайте розмір пакета, за якого
історія й payload кожного workflow task залишаються невеликими.

## Continue-as-new {#continue-as-new}

Потік належить ідентифікатору workflow, тож виробники продовжують додавати
повідомлення за тим самим маршрутом у всіх запусках. Коли запуск продовжується
як новий, Server записує контрольну точку курсора, без payload, для кожного
потоку, який споживав запуск, і доставляє новому запуску повідомлення, яких
запуск не спожив, у порядку позицій. Спожиті повідомлення залишаються в
історії старого запуску. Перше отримання в новому запуску повертає наступне
неспожите повідомлення. Див. [Continue-As-New](./continue-as-new.md).

Workflow, який опрацьовує багато повідомлень, має виконувати continue-as-new
приблизно після 500 з них; див.
[Бюджет історії](./continue-as-new.md#history-budget).

## Безпечна зміна коду потоків {#stream-upgrades}

Назва потоку є частиною контракту workflow з його виробниками:

- Зберігайте назву потоку, доки її читають відкриті запуски. Повідомлення,
  додані під новою назвою, чекають у потоці, який старий код ніколи не читає.
- Зберігайте форму повідомлень читабельною для кожного відкритого запуску.
  Додавайте необов'язкові поля до аргументу-мапи замість зміни позиційних
  аргументів, як і для [payload signal](./signals.md#evolve-a-signal-payload).
- Отримання — це записаний крок workflow. Додавання, видалення чи переміщення
  отримання змінює replay для відкритих запусків, тож захищайте таку зміну за
  допомогою [Версіонування](./versioning.md).
- Перед розгортанням протестуйте зміну на історіях, записаних старим кодом;
  див. [Тестування](../testing.md).

Наявні вбудовані застосунки Laravel переходять на ці виклики за допомогою
[Перехід із пакета Laravel](/docs/laravel-adoption/).
