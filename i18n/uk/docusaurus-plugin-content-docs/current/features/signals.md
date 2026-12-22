---
sidebar_position: 1
title: Signal
description: Надсилайте signal у запущений workflow на Durable Workflow Server, а також оголошуйте його, чекайте на нього й обробляйте його в коді workflow на Go, PHP, Python, Rust і TypeScript.
tags:
  - commands
  - signals
  - human-in-the-loop
keywords:
  - signal-и workflow
  - команда signal
  - workflow з участю людини
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Signal {#signals}

Signal доставляє іменовані вхідні дані в запущений workflow. Викликач отримує
відповідь, щойно Server записав signal; він не чекає, доки код workflow на
нього відреагує. Використовуйте signal-и для зовнішніх подій, як-от
схвалення, скасоване замовлення чи завершене зовнішнє завдання. Використовуйте
[update](./updates.md), коли викликачеві потрібен результат, і
[потік повідомлень](./message-streams.md) — для повторюваної впорядкованої
серії вхідних даних.

## Що Server записує та відхиляє {#what-the-server-records-and-refuses}

Signal — це `POST /api/workflows/{workflowId}/signal/{signalName}` у
[control plane](../polyglot/server-api-reference.md#workflow-commands). Він
адресований поточному запуску workflow. Форма з адресою запуску,
`/api/workflows/{workflowId}/runs/{runId}/signal/{signalName}`, приймається
лише доти, доки цей запуск є поточним.

Коли Server приймає signal, він в одній транзакції записує:

- команду signal з її аргументами, порядковим номером команди та
  автентифікованим суб'єктом (principal);
- запис signal зі статусом `received`;
- подію `SignalReceived` в історії запуску.

Відповідь містить `outcome: "signal_received"` і `command_id`. Це
підтверджує, що signal збережено надійно (durable). Це не підтверджує, що
код workflow його обробив.

Server відхиляє signal, коли:

| Відмова | Статус і `reason` |
| --- | --- |
| У namespace немає workflow з таким ідентифікатором. | `404`, `instance_not_found` |
| Запит указує запуск, який уже не є поточним. | `409`, `historical_run_command_rejected` |
| Поточний запуск закрито. | `409`, `run_not_active` |
| Записаний контракт запуску не оголошує цю назву signal. | `404`, `unknown_signal` |
| Аргументи не відповідають оголошеним параметрам signal. | `422`, `invalid_signal_arguments`, з `validation_errors` |
| Запуск уже утримує `pending_signal_count` незастосованих signal-ів, або аргументи більші за `payload_size`. | `409`, `structural_limit_exceeded`; див. [структурні обмеження](../constraints/structural-limits.md#pending-signals-and-updates) |
| Назва — `__durable_workflow_message_stream`, яку використовує транспорт [потоків повідомлень](./message-streams.md). | `422`, `runtime_reserved_signal` |
| Назва порожня, довша за 255 байтів або містить керівний символ. | `422`, з полем, що не пройшло перевірку |
| `request_id` уже позначає іншу команду. | `409`, `request_id_conflict`; див. [ключі команд](#retry-with-the-same-command-key) |

Відхилений signal не додає подій до історії. Відмови через закритий запуск,
невідомий signal і недійсні аргументи зберігаються як відхилені команди з
`outcome`, що має значення `rejected_not_active`, `rejected_unknown_signal`
або `rejected_invalid_arguments`. Відмова через обмеження зберігається як
відхилена команда з причиною `structural_limit_exceeded`.

Під час реєстрації worker оголошує назви signal-ів кожного типу workflow.
Server записує цей контракт у подію `WorkflowStarted` запуску, тож запуск
зберігає ті оголошення, з якими він стартував. Запуск, що стартував до того,
як будь-який worker оголосив його контракт, приймає signal з будь-якою назвою.

## Оголошення signal, очікування на нього та надсилання {#declare-wait-for-and-send-a-signal}

Кожен приклад оголошує signal `approve` у workflow `orders.approval`, чекає
на нього в коді workflow і надсилає його з клієнта з ідентифікатором запиту.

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

`workflow.AwaitSignal` повертає наступні вхідні дані signal, зокрема ті, що
надійшли раніше. Вхідні дані signal — це структура. `client.Signal` надсилає
signal без ідентифікатора запиту, а `client.PrepareSignal` зберігає signal із
ключем, щоб інший процес міг повторити його надсилання. Див.
[Signal-и](../polyglot/go.md#signals) у посібнику з Go SDK.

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

Метод `#[Signal]` оголошує назву signal і його параметри. Код workflow читає
аргументи signal-ів, які запуск застосував, за допомогою `$context->signals()`
у порядку надходження. `Worker::declareSignal()` оголошує signal для workflow,
зареєстрованого через `registerWorkflow()`. Див.
[Життєвий цикл, update, розклади та огляд стану](../polyglot/php.md#lifecycle-updates-schedules-and-visibility)
у посібнику з PHP SDK.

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

Метод `@workflow.signal` виконується під час кожного replay у порядку історії
та змінює стан workflow у пам'яті. Він має бути синхронним і не повинен
планувати durable роботу. `handle.signal()` надсилає такий самий запит із
дескриптора workflow. Див.
[Signal-и, query та update](../polyglot/python.md#signals-queries-and-updates)
у посібнику з Python SDK.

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

`ctx.next_signal()` повертає кожен signal з певною назвою один раз, у порядку
надходження. `ctx.wait_signal()` чекає лише на signal, надісланий після того,
як очікування почалося, а `ctx.signals()` повертає всі signal-и з певною
назвою для предиката `wait_condition!`. Див.
[Читання signal-ів у порядку надходження](../polyglot/rust.md#next-signal)
у посібнику з Rust SDK.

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

`ctx.setSignalHandler()` обробляє кожен signal з певною назвою, що надходить
поза очікуванням `waitForSignal()`. `handle.signal()` надсилає випадковий
ідентифікатор запиту, а `handle.signalWithOptions()` приймає ваш власний, тож
повторна спроба з тим самим ключем записує signal один раз. Див.
[Signal-и](../polyglot/typescript.md#signals) у посібнику з TypeScript SDK.

</TabItem>
</Tabs>

Якщо очікування має дедлайн, тримайте worker запущеним: інакше дедлайн може
випередити signal, навіть якщо той надійшов вчасно. Див. [Signal +
Timer](./signal+timer.md).

## Підтримка signal-ів за SDK {#signal-support-by-sdk}

| Операція | Go | PHP | Python | Rust | TypeScript |
| --- | --- | --- | --- | --- | --- |
| Оголошення signal | `worker.RegisterSignal` | `#[Signal]`, `declareSignal()` | `@workflow.signal` | `declare_workflow_signals` | `signals` у `defineWorkflow` |
| Очікування в коді workflow | `AwaitSignal`, `AwaitCondition` | `waitCondition()` над `signals()` | `wait_condition()` | `next_signal`, `wait_signal`, `wait_condition!` | `waitForSignal()`, `condition()` |
| Обробник, що змінює стан | Для очікувань `AwaitCondition` | Ні; код читає `signals()` | `@workflow.signal` | Ні; код читає `signals()` | `setSignalHandler()` |
| Надсилання з ідентифікатором запиту | Так | Так | Так | Так | Так |
| [Signal-with-start](#signal-with-start) | Так | Так | Так | Так | Так |
| [Signal іншому workflow](#signal-another-workflow) | Так | Так | Так | Так | Так |

## Доставка, закриття та continue-as-new {#acceptance-and-closure}

Server зберігає прийнятий signal, доки код workflow його не забере. Signal,
що надходить, поки workflow чекає на activity, timer чи дочірній workflow,
залишається незавершеним, і SDK передає його наступному очікуванню signal або
обробнику. Signal-и одного запуску доставляються в тому порядку, в якому
Server їх прийняв.

### Коли signal запускає workflow task {#when-a-signal-starts-a-workflow-task}

Signal отримує власний workflow task лише тоді, коли запуск не має готового
чи виконуваного workflow task і signal може просунути запуск уперед: запуск
чекає в очікуванні умови, тайм-аут якого ще не спрацював, чекає саме на цей
signal за назвою або оголошує цей signal у своєму контракті workflow. Інакше
signal чекає наступного task запуску, наприклад того, що йде за результатом
activity. Точні правила й поля resume цього task зовнішні worker-и знайдуть у
розділі [Коли signal створює workflow task](../polyglot/worker-protocol.md#signal-delivery-tasks).

Запуск не закривається після завершення, поки отриманий ним signal ще не мав
своєї черги на доставку. Server тримає запуск відкритим і дає worker новий
task із цим signal, а код workflow ухвалює рішення знову. Signal, який
залишився незастосованим на момент закриття запуску, наприклад після невдачі,
скасування чи тайм-ауту, отримує статус `rejected`, причину
`run_closed_before_signal_applied` і подію історії `SignalRejected`. Видана
раніше квитанція `signal_received` залишається чинною. Використовуйте
[update](./updates.md), коли викликачеві потрібно знати, що workflow застосував
вхідні дані.

Коли запуск продовжується як новий, отримані ним і ще не застосовані signal-и
переходять до нового запуску в початковому порядку разом зі своїми
аргументами, якщо їх надіслали на ідентифікатор workflow і запуск їх оголошує.
Signal, надісланий на конкретний ідентифікатор запуску, залишається з цим
запуском. Див. [Continue-As-New](./continue-as-new.md).

## Запуск і signal однією операцією {#signal-with-start}

Signal-with-start запускає workflow або повторно використовує його відкритий
запуск і записує signal у цьому запуску в одній транзакції Server. Окремий
запуск, за яким іде signal, залишає проміжок, у який запуск може закритися, і
тоді signal буде відхилено. Для цього потрібен Native Server 3.15.0 або новіший.
Клієнти Go, PHP, Python, Rust і TypeScript це підтримують; виклики, політики
для дублікатів і закритих запусків та відмови описано в
[Signal-with-start](../polyglot/workflow-signals.md#signal-with-start).

## Signal іншому workflow {#signal-another-workflow}

Код workflow на Go, PHP, Python, Rust і TypeScript може надіслати signal
іншому workflow у своєму namespace за допомогою команди workflow. Історія
відправника записує запит і його результат, а replay ніколи не надсилає signal
повторно. Див. [Signal іншому workflow](../polyglot/workflow-signals.md#signal-another-workflow).

## Межа namespace {#namespace-boundary}

Signal адресований workflow у namespace клієнта. Зміна ідентифікатора workflow
чи task queue не дає змоги дістатися іншого namespace. Для роботи,
опублікованої в іншому namespace, використовуйте
[сервісну операцію](../polyglot/service-operations.md).

## Еволюція payload signal {#evolve-a-signal-payload}

Аргументи signal записуються в історію, і replay знову читає їх поточним кодом
workflow. Код має вміти читати кожну форму даних, яку записали відкриті
запуски:

- Надсилайте один аргумент-мапу, якщо payload зростатиме, і додайте поле,
  як-от `schema_version`. Новіший відправник може додати необов'язковий ключ,
  а старіший читач його ігнорує. Не використовуйте ключ, який можуть
  ігнорувати, для чогось, що змінює авторизацію чи бізнес-поведінку.
- Тримайте обов'язкові поля та їхнє значення незмінними. Визначте, чи
  означають відсутній ключ і явний null одне й те саме.
- Server перевіряє лише оголошені параметри: їхню кількість і зовнішні типи.
  Він не перевіряє поля всередині мапи. Їх перевіряє код workflow, який може
  повернути або записати власну відмову.
- Запуск зберігає оголошення signal-ів, записані під час його старту. Worker,
  який оголошує новий параметр верхнього рівня, не змінює того, що приймає
  відкритий запуск. Натомість додайте ключ усередині наявної мапи або дайте
  зміні нову назву signal.

Аргументи використовують спільний
[конверт Avro Value](../polyglot/avro-value-protocol.md), тож мапа, яку
надсилає клієнт PHP, читається однаково у workflow на Go, Python, Rust чи
TypeScript. Поле версії застосунку не є реєстром схем. Про зміни самого коду
workflow див. [Версіонування](./versioning.md).

## Після непевної відповіді {#after-an-uncertain-response}

Тайм-аут чи втрачена відповідь можуть статися вже після того, як Server
прийняв signal. Пізніша відповідь `run_not_active` або `instance_not_found`
описує пізніший запит, а не початковий. Перевірка статусу перед надсиланням
також залишає проміжок, у який запуск може закритися або продовжитися як
новий.

Поки ви з'ясовуєте ситуацію, зберігайте початкові ідентифікатор workflow,
назву signal, аргументи та ідентифікатор запиту. Не запускайте workflow на
заміну лише тому, що повторну спробу було відхилено.

### Повторна спроба з тим самим ключем команди {#retry-with-the-same-command-key}

Ідентифікатор запиту робить безпечною саму повторну спробу. Оберіть один ключ
для кожного логічного signal, як-от `approve-order-1042`, і збережіть його у
записі своєї операції перед надсиланням. Після втраченої відповіді надішліть
той самий signal знову з тим самим ключем, назвою, аргументами й ціллю:

- Server повертає початкову квитанцію з `retained: true` і нічого не
  записує. Це працює й після того, як запуск закрився або продовжився як
  новий, доки початкова команда зберігається.
- Той самий ключ з іншою назвою, аргументами чи цільовим запуском
  відхиляється з `409` і `request_id_conflict`. Нічого не записується.
- Ключі мають довжину від 1 до 255 символів Unicode і порівнюються точно.
  Signal без ключа завжди є новим signal.

Повний контракт і виклик кожного SDK описано в
[ключах команд signal та update](../polyglot/server-api-reference.md#command-keys).
Ідентифікатор запиту гарантує, що signal буде прийнято один раз. Він не
гарантує, що activity, які запускає signal, виконаються один раз; забезпечте
для них власну [ідемпотентність](../constraints/idempotent-vs-deterministic.md).

## Ідентичність відправника та авторизація {#sender-identity-and-authorization}

Маршрути signal вимагають облікових даних `operator` або `admin`. Server
записує автентифікований суб'єкт у команді signal окремо від аргументів.
Аргумент на кшталт `approvedBy` — це дані застосунку, а не доказ того, хто
надіслав signal. Застосовуйте своє бізнес-правило, наприклад хто може
схвалити замовлення, у довіреному шлюзі, перш ніж він перешле signal, і
виводьте поля виконавця з автентифікованого користувача цього шлюзу. Див.
[Авторизація та атрибуція signal-ів](../polyglot/namespace-auth-workers.md#signal-authorization-and-attribution).

## Пов'язані сторінки {#related-pages}

- [Signal + Timer](./signal+timer.md) чекає на signal із дедлайном.
- [Очікування умов](./condition-waits.md) чекають на предикат над станом
  workflow.
- [Debounce та об'єднання ревізій](./debouncing.md) обробляє сплески
  signal-ів.
- Наявні вбудовані застосунки Laravel переходять на ці виклики за допомогою
  [Перенесення застосунку Laravel у сервісний режим](/docs/laravel-adoption/).
