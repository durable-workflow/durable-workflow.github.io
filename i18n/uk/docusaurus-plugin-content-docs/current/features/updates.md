---
sidebar_position: 3
title: Update
description: Надсилайте update у запущений workflow на Durable Workflow Server і отримуйте його результат, з обробниками та валідаторами update у Go, PHP, Python, Rust і TypeScript, а також правила приймання та відмов Server.
tags:
  - commands
  - updates
keywords:
  - update workflow
  - валідатор update
  - workflow запит-відповідь
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';
import SdkSupport from '@site/src/components/SdkSupport';

# Update {#updates}

Update надсилає іменовані вхідні дані в запущений workflow і повертає
результат. Server записує update, worker застосовує його до запуску, а
викликач може дочекатися результату обробника або прочитати його пізніше.
Використовуйте update, коли викликачеві потрібно знати, що workflow прийняв і
застосував вхідні дані, наприклад додав товар до відкритого замовлення.
Використовуйте [signal](./signals.md), коли достатньо квитанції, і
[query](./queries.md), щоб прочитати стан, не змінюючи його.

## Що Server записує та відхиляє {#what-the-server-records-and-refuses}

Update — це `POST /api/workflows/{workflowId}/update/{updateName}` у
[control plane](../polyglot/server-api-reference.md#workflow-commands). Він
адресований поточному запуску. Форма з адресою запуску,
`/api/workflows/{workflowId}/runs/{runId}/update/{updateName}`, приймається
лише доти, доки цей запуск є поточним. Тіло запиту містить:

| Поле | Значення |
| --- | --- |
| `input` | Аргументи update. |
| `request_id` | [Ключ команди](#recover-after-an-uncertain-response). Обов'язковий, коли update має валідатор. |
| `wait_for` | `accepted` (типово) відповідає, щойно update записано. `completed` також чекає на результат обробника. |
| `wait_timeout_seconds` | Скільки триває очікування `completed`, від 1 до 60 секунд. Типове значення — `DW_V2_UPDATE_WAIT_COMPLETION_TIMEOUT_SECONDS`, 10 секунд. |

Update проходить такі етапи, кожен із яких записується в історію запуску:

1. **Прийнято.** Server в одній транзакції записує команду update, запис
   update зі статусом `accepted` і подію `UpdateAccepted`. Відповідь містить
   `update_id`.
2. **Застосовано.** Server видає update worker-у з наступним task workflow і записує
   `UpdateApplied`. Worker виконує обробник.
3. **Завершено або невдача.** Server записує `UpdateCompleted` з результатом
   обробника або з невдачею обробника. Невдача обробника завершує невдачею лише
   update; запуск залишається відкритим.

Відповідь містить `update_status` зі значенням `accepted`, `completed`,
`failed` або `rejected`. Завершений update відповідає `200` з `result`.
Прийнятий update або очікування `completed`, що завершилося за тайм-аутом,
відповідає `202`; прочитайте результат пізніше через
`GET /api/workflows/{workflowId}/updates/{updateId}`, який приймає ті самі
query-параметри `wait_for` і `wait_timeout_seconds`. Update, що завершився
невдачею, відповідає `422` з повідомленням про невдачу та її типом у
`failure_type`.

Server відхиляє update, коли:

| Відмова | Статус, `reason` і `outcome` |
| --- | --- |
| У namespace немає workflow з таким ідентифікатором. | `404`, `instance_not_found` |
| Запит указує запуск, який уже не є поточним. | `409`, `historical_run_command_rejected` |
| Жоден worker ще не завершив перше завдання workflow цього запуску, зокрема одразу після continue-as-new. Нічого не записується; надішліть update ще раз. | `409`, `contract_pending`, з `retryable: true` |
| Поточний запуск закрито. | `409`, `run_not_active`, `rejected_not_active` |
| Записаний контракт запуску не оголошує цю назву update. | `404`, `unknown_update`, `rejected_unknown_update` |
| Аргументи не відповідають оголошеним параметрам update. | `422`, `invalid_update_arguments`, `rejected_invalid_arguments`, з `validation_errors` |
| Запуск уже утримує `pending_update_count` прийнятих update, або аргументи більші за `payload_size`. | `409`, `structural_limit_exceeded`; див. [структурні обмеження](../constraints/structural-limits.md#pending-signals-and-updates) |
| Валідатор update його відхилив. | `422`, `update_validator_rejected`, `rejected_invalid_arguments`; див. [валідатори](#validate-updates-before-acceptance) |
| Update має валідатор, а запит не містить `request_id`. | `422`, `update_validation_request_id_required` |
| `request_id` уже позначає іншу команду. | `409`, `request_id_conflict` |

Відхилений update отримує статус `rejected` і подію `UpdateRejected`. Replay
ігнорує цю подію, обробник ніколи не виконується, а workflow не будиться.

Update, прийнятий під час виконання workflow task, який завершує запуск,
отримує одну чергу на доставку до закриття запуску, так само як signal. Його
обробник виконується, і викликач отримує результат. Update, які ще прийняті,
але не застосовані, коли запуск завершується невдачею, скасовується чи
примусово завершується, закриваються як невдалі. Коли запуск продовжується як
новий, його прийняті update, яких worker ще не застосував, переходять до
нового запуску в порядку команд.

## Обробка та надсилання update {#handle-and-send-an-update}

Кожен приклад додає нотатки до відкритого замовлення через update `add-note`.
Валідатор відхиляє порожню нотатку ще до того, як Server її прийме, а клієнт
надсилає update з ідентифікатором запиту й чекає на результат.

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

Обробник update отримує значення контексту workflow і може їх змінювати, але не
може запускати durable операції. `client.StartUpdate` повертається, щойно update
прийнято, а `Result` чекає на результат. Див.
[Update](https://go.durable-workflow.com/sdk/client/#PrepareUpdate) у
документації Go.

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

Обробник `#[Update]` обчислює результат update з `QueryContext`. Код workflow
бачить аргументи кожного прийнятого update через `$context->updates()`.
`updateWorkflow()` типово чекає на завершення, а `updateOutcome()` пізніше читає
збережений update. Див. [Валідатори
update](https://php.durable-workflow.com/build/messages/#refuse-an-update-before-its-accepted)
і [Читання прийнятого update
пізніше](https://php.durable-workflow.com/build/messages/#apply-a-tracked-update)
у документації PHP.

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

Метод `@workflow.update` змінює стан екземпляра workflow, як це робить метод
signal, і повертає результат. `update_workflow()` чекає лише на приймання,
якщо не передати `wait_for="completed"`. Див.
[Signal-и, query та update](https://python.durable-workflow.com/guides/messages/)
у документації Python SDK.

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

Обробник update обчислює результат з `QueryContext`, а код workflow читає
прийняті update через `ctx.updates()`. `update_workflow()` чекає на завершення;
`update_workflow_receipt()` повертає квитанцію з `update_id`. Див. [Update
workflow](https://rust.durable-workflow.com/durable_workflow/guide/messages/index.html)
і [Валідатори
update](https://rust.durable-workflow.com/durable_workflow/guide/messages/index.html#refuse-an-update-before-it-is-accepted)
у документації Rust.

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

Обробник змінює змінні workflow і повертає результат. Він може бути
асинхронним, але не може чекати (await) на durable виклик. `handle.update()`
чекає на завершення й надсилає випадковий ідентифікатор запиту, якщо ви його
не передали. Див. [`ctx.setUpdateHandler()`](https://typescript.durable-workflow.com/api/sdk/workflow/WorkflowContext/#setupdatehandler) у довіднику TypeScript API.

</TabItem>
</Tabs>

## Валідація update до приймання {#validate-updates-before-acceptance}

Без валідатора update, що порушує бізнес-правило, приймається, а потім його
обробник завершується невдачею. Викликач не може відрізнити хибний запит від
операції, що завершилася невдачею. Валідатор відхиляє запит до того, як
Server його запише.

Коли контракт запуску оголошує валідатор для update, Server не приймає update
одразу. Він:

1. перевіряє оголошені аргументи й вимагає `request_id`;
2. ставить task валідації update у task queue запуску, а викликач чекає до
   `DW_UPDATE_VALIDATION_TIMEOUT` секунд (типово 10);
3. дозволяє worker, який оголошує підтримку валідації, відтворити запуск і
   викликати лише валідатор;
4. приймає update, якщо валідатор його схвалює, або записує відмову.

Валідатор читає стан, відновлений із зафіксованої історії. Update, який
прийнято, але ще не застосовано, для нього невидимий. Валідатор не може
запускати durable операції, а зміни, які він вносить у стан workflow,
відкидаються. Валідатори не записуються в історію й ніколи не виконуються під
час replay, тож вони не впливають на детермінованість.

Коли відповідь валідації не надходить, нічого не приймається:

| Проблема | Статус і `reason` |
| --- | --- |
| Жоден активний worker не може провалідувати update. | `409`, `update_validator_worker_unavailable`, `update_validation_capability_unsupported` або `update_validator_worker_incompatible` |
| Жоден worker не забрав task або worker не відповів вчасно. | `504`, `update_validation_task_not_claimed` або `update_validation_execution_timeout` |
| Валідатор завершився невдачею з причини, відмінної від відмови. | `409`, `update_validation_failed` |

Повторюйте такі запити з тим самим ідентифікатором запиту. Після `504` перевірка
триває далі, і повторна спроба отримує її відповідь, навіть запізнілу. Відхилений update зберігає
свій ідентифікатор запиту: повторна спроба з тими самими аргументами повертає записану
відмову, не запускаючи валідатор знову. Для інших аргументів використовуйте новий
ідентифікатор запиту.

SDK, у яких можна писати валідатори: <SdkSupport feature="update_validators" />.

| SDK | Валідатор |
| --- | --- |
| Go | `worker.RegisterUpdateValidator` |
| PHP | `#[UpdateValidator]` або `Worker::registerUpdateValidator()` |
| Python | `.validator` обробника update, як-от `@add_note.validator`, або `@workflow.update_validator` |
| Rust | `register_update_validator` |
| TypeScript | `validator` у `setUpdateHandler()`, указаний в `updateValidators` |

## Відновлення після непевної відповіді {#recover-after-an-uncertain-response}

Приймання, результат обробника та зовнішній бізнес-ефект — окремі факти.
Тайм-аут викликача може залишити прийнятий update таким, що досі виконується,
а втрачена відповідь може приховати вже записаний результат. Пізніша відмова
для нового update нічого не каже про результат початкового.

Оберіть один ідентифікатор запиту для кожного логічного update, як-от
`order-1042-gift-note`, і збережіть його разом з ідентифікатором workflow,
початковим ідентифікатором запуску та назвою update перед надсиланням. Після
втраченої відповіді надішліть той самий update знову з тим самим ключем:

- Server повертає початкову квитанцію, зокрема її `update_id`, з
  `retained: true` і нічого не записує. Після того як запуск закрився або
  продовжився як новий, повторна спроба однаково повертає початковий update;
  вона не приймає новий update в новому запуску.
- Той самий ключ з іншою назвою update, аргументами чи цільовим запуском
  відхиляється з `409` і `request_id_conflict`. Нічого не записується.
- Ключі мають довжину від 1 до 255 символів Unicode і порівнюються точно.
  Update без ключа завжди є новим update.

Якщо ви зберегли `update_id`, прочитайте результат через
`GET /api/workflows/{workflowId}/runs/{runId}/updates/{updateId}` замість
повторного надсилання. Кожен SDK має для цього виклик; див.
[ключі команд signal та update](../polyglot/server-api-reference.md#command-keys).
Результат залишається доступним для читання, доки зберігаються дані запуску.
Після того як [утримання історії](../retention.md) їх
видалить, ключ забувається, і той самий ідентифікатор запиту прийме новий
update. Відсутність доказів залишає результат невідомим; це не означає, що
ефекту не було.

### Захист бізнес-ефекту {#protect-the-business-effect}

Ідентифікатор запиту гарантує, що update буде прийнято один раз. Він не
гарантує, що зовнішній ефект, як-от платіж, відбудеться один раз:

1. Збережіть ключ операції застосунку, як-от `tenant-1:charge:invoice-123`, і
   її намір перед надсиланням update. Використовуйте той самий ключ під час
   відновлення.
2. В activity, яка застосовує ефект, використовуйте обмеження унікальності
   для цього ключа й зберігайте результат ефекту в тій самій транзакції. Для
   дубліката з тим самим наміром повертайте збережений результат, а інший
   намір відхиляйте.
3. Для зовнішнього постачальника використовуйте його ключ ідемпотентності або
   outbox зі звірянням.
4. Після непевної відповіді звірте свій запис операції, результат update і
   записи постачальника, перш ніж діяти знову.

Див. [Гарантії виконання](../constraints/execution-guarantees.md). Наявні
вбудовані застосунки Laravel переходять на ці виклики за допомогою [Перехід із
пакета Laravel](/docs/laravel-adoption/).