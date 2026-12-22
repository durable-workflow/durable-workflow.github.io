---
sidebar_position: 15.5
title: Безпечно змінюйте вхідні дані workflow
description: Додавайте, перейменовуйте або видаляйте вхідні дані workflow, кроки й результати activity, поки запуски відкриті. Що безпечно, що потребує маркера версії, що потребує нового типу workflow, і тест replay для Go, PHP, Python, Rust і TypeScript.
tags:
  - versioning
  - payloads
  - testing
keywords:
  - change workflow input
  - schema evolution
  - rename a workflow argument
  - patched
  - replay test
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Безпечно змінюйте вхідні дані workflow {#change-workflow-input-safely}

Запуск зберігає вхідні дані, з якими почався, і результат кожного завершеного кроку. Коли
ви розгортаєте новий код, ці дані ніщо не перетворює. Новий код має прочитати те, що
записав старий.

Тому зміна може працювати для кожного нового запуску й водночас зламати запуски, які вже
відкриті.

## Що потрібно для кожної зміни {#decide}

Крок — це activity, timer, дочірній workflow або очікування.

| Зміна | Що робити |
| --- | --- |
| Додати поле вхідних даних або аргумент у кінці | Задайте йому значення за замовчуванням. |
| Перейменувати поле вхідних даних | [Читайте обидві назви](#example). |
| Видалити поле вхідних даних | Перестаньте його читати. У відкритих запусках воно ще є, і це не шкодить. |
| Видалити або переставити позиційні аргументи | Не робіть цього. Записані значення потрапили б у не той параметр. Залиште старий аргумент на місці й ігноруйте його. |
| Змінити тип або одиницю виміру поля | Додайте поле з новою назвою і поводьтеся з цим як із перейменуванням. |
| Додати поле до результату activity | Читайте його зі значенням за замовчуванням. |
| Додати, видалити, переставити або замінити крок | [Використовуйте `patched()`](#example). |
| Змінити тривалість очікування timer | Використовуйте `patched()`. |
| Змінити те, що ви передаєте в activity | У Go використовуйте `patched()`. В інших SDK запуск, який уже пройшов цей крок, зберігає записаний результат. |
| Надати вхідним даним іншого значення або переписати більшу частину workflow | [Використовуйте новий тип workflow](#new-type). |

## Приклад: перейменувати поле й додати крок {#example}

Версія 1 цього workflow приймала замовлення з полем `amount` і списувала кошти. Версія 2
називає поле `amount_cents` і перед списанням перевіряє замовлення на шахрайство. Запуск,
який уже відкритий, має у вхідних даних стару назву, і кошти, можливо, вже списано.

Код читає обидві назви. Новий крок стоїть за `patched()`, що повертає false для запуску,
який пройшов це місце до появи кроку.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go title="process_order.go"
package orders

import (
	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID          string `json:"id"`
	AmountCents *int   `json:"amount_cents,omitempty"`
	Amount      *int   `json:"amount,omitempty"` // the old name, in recorded runs
}

type Charge struct {
	OrderID string `json:"order_id"`
	Cents   int    `json:"cents"`
}

type Receipt struct {
	Number string `json:"number"`
	Cents  int    `json:"cents"`
}

var (
	ProcessOrder = dw.Workflow[Order, Receipt]("orders.process")
	checkFraud   = dw.Activity[Charge, bool]("orders.check-fraud")
	charge       = dw.Activity[Charge, string]("orders.charge")
)

func processOrder(ctx workflow.Context, order Order) (Receipt, error) {
	cents := order.AmountCents
	if cents == nil {
		cents = order.Amount
	}
	payment := Charge{OrderID: order.ID, Cents: *cents}

	if workflow.Patched(ctx, "orders.fraud-check") {
		if _, err := workflow.CallActivity(ctx, checkFraud, payment); err != nil {
			return Receipt{}, err
		}
	}
	number, err := workflow.CallActivity(ctx, charge, payment)
	if err != nil {
		return Receipt{}, err
	}
	return Receipt{Number: number, Cents: payment.Cents}, nil
}
```

Вказівник показує, чи поле було присутнє. Звичайний `int` прочитав би відсутнє поле як `0`.

</TabItem>
<TabItem value="php" label="PHP">

```php title="src/ProcessOrderWorkflow.php"
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class ProcessOrderWorkflow
{
    #[Workflow('orders.process')]
    public function run(WorkflowContext $context, array $order): array
    {
        // Recorded runs have the old name, 'amount'.
        $payment = [
            'order_id' => $order['id'],
            'cents' => $order['amount_cents'] ?? $order['amount'],
        ];

        if ($context->patched('orders.fraud-check')) {
            $context->activity('orders.check-fraud', [$payment]);
        }
        $number = $context->activity('orders.charge', [$payment]);

        return ['number' => $number, 'cents' => $payment['cents']];
    }
}
```

</TabItem>
<TabItem value="python" label="Python">

```python title="process_order.py"
from durable_workflow import workflow


@workflow.defn(name="orders.process")
class ProcessOrder:
    def run(self, ctx, order):
        # Recorded runs have the old name, "amount".
        cents = order["amount_cents"] if "amount_cents" in order else order["amount"]
        payment = {"order_id": order["id"], "cents": cents}

        if (yield ctx.patched("orders.fraud-check")):
            yield ctx.schedule_activity("orders.check-fraud", [payment])
        number = yield ctx.schedule_activity("orders.charge", [payment])
        return {"number": number, "cents": cents}
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust title="src/lib.rs"
use durable_workflow::{json, Error, Worker};
use serde::{Deserialize, Serialize};

#[derive(Deserialize)]
struct Order {
    id: String,
    #[serde(alias = "amount")] // the old name, in recorded runs
    amount_cents: i64,
}

#[derive(Serialize)]
struct Receipt {
    number: String,
    cents: i64,
}

pub fn register(worker: &mut Worker) {
    worker.register_typed_workflow("orders.process", |ctx, order: Order| async move {
        let payment = json!([{ "order_id": order.id, "cents": order.amount_cents }]);

        if ctx.patched("orders.fraud-check")? {
            ctx.activity("orders.check-fraud", payment.clone()).await?;
        }
        let number: String = ctx.activity_typed("orders.charge", payment).await?;
        Ok::<_, Error>(Receipt { number, cents: order.amount_cents })
    });
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="process-order.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

// Recorded runs have the old name, `amount`.
type Order = { id: string; amount_cents: number } | { id: string; amount: number };
type Payment = { order_id: string; cents: number };

const checkFraud = defineActivity<[payment: Payment], boolean>('orders.check-fraud');
const charge = defineActivity<[payment: Payment], string>('orders.charge');

export const processOrder = defineWorkflow('orders.process', async (ctx, order: Order) => {
  const cents = 'amount_cents' in order ? order.amount_cents : order.amount;
  const payment = { order_id: order.id, cents };

  if (await ctx.patched('orders.fraud-check')) {
    await ctx.activity(checkFraud, payment);
  }
  const number = await ctx.activity(charge, payment);
  return { number, cents };
});
```

</TabItem>
</Tabs>

Не давайте новій назві значення за замовчуванням на кшталт `0`. Тоді старе замовлення
було б оброблене з нульовою сумою, і ніщо не повідомило б про помилку.

Повний довідник — у розділі [Керування версіями](./versioning.md): зміни з кількома
версіями, видалення старої гілки та поступові розгортання.

## Перевірте на записаному запуску {#test}

Збережіть запуск, який завершила версія 1:

```bash
dw workflow:history-export "$WORKFLOW_ID" "$RUN_ID" --output-file=replay/order-1042.json
```

Цей тест виконує новий код із цим записом. Йому не потрібен Server, і він не викликає
жодної activity.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go title="process_order_test.go"
package orders

import (
	"os"
	"testing"

	"go.durable-workflow.com/sdk/worker"
)

func TestRecordedOrderStillReplays(t *testing.T) {
	var registry worker.Registry
	if err := worker.RegisterWorkflow(&registry, ProcessOrder, processOrder); err != nil {
		t.Fatal(err)
	}
	export, err := os.ReadFile("replay/order-1042.json")
	if err != nil {
		t.Fatal(err)
	}
	// Compares each step, its arguments and the final result with the recording.
	if err := worker.ReplayExport(t.Context(), &registry, export); err != nil {
		t.Fatal(err)
	}
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php title="tests/ProcessOrderReplayTest.php"
<?php

use DurableWorkflow\Codec\AvroPayloadCodec;
use DurableWorkflow\Worker\Replayer;
use DurableWorkflow\Worker\WorkflowContext;
use PHPUnit\Framework\TestCase;

final class ProcessOrderReplayTest extends TestCase
{
    public function test_a_recorded_order_still_replays(): void
    {
        $export = json_decode(file_get_contents('replay/order-1042.json'), true);
        $codec = new AvroPayloadCodec();

        // Throws NonDeterministicWorkflow when a step differs from the recording.
        $result = (new Replayer($codec))->replay(
            fn (WorkflowContext $context, array $order) => (new ProcessOrderWorkflow())->run($context, $order),
            $export['history_events'],
            $codec->decodeEnvelope($export['payloads']['arguments']['data']),
            'orders',
        );

        // Replay doesn't compare the values, so the test does.
        $this->assertSame(
            ['number' => 'receipt-1', 'cents' => 4200],
            $codec->decodeEnvelope($result->commands[0]['result']),
        );
    }
}
```

</TabItem>
<TabItem value="python" label="Python">

```python title="test_process_order.py"
import json
from pathlib import Path

from durable_workflow import Replayer

from process_order import ProcessOrder


def test_a_recorded_order_still_replays():
    export = json.loads(Path("replay/order-1042.json").read_text())

    # Raises NonDeterministicReplayError when a step differs from the recording.
    outcome = Replayer(workflows=[ProcessOrder]).replay(export)

    # Replay doesn't compare the values, so the test does.
    assert outcome.commands[0].result == {"number": "receipt-1", "cents": 4200}
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust title="tests/replay.rs"
use durable_workflow::testing::{WorkflowEnvironment, WorkflowHistory};
use durable_workflow::{Client, Worker};

#[test]
fn a_recorded_order_still_replays() -> Result<(), Box<dyn std::error::Error>> {
    let mut worker = Worker::new(Client::new("http://localhost:8080")?, "orders");
    orders::register(&mut worker);

    let export = serde_json::from_slice(&std::fs::read("replay/order-1042.json")?)?;
    // Compares each step and the final result with the recording. Contacts no Server.
    let report = WorkflowEnvironment::from_worker(worker).replay(&WorkflowHistory::from_export(export)?)?;
    assert!(report.completed);
    Ok(())
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="process-order.test.ts"
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { fromEnvelope } from '@durable-workflow/sdk';
import { type HistoryEvent, replay } from '@durable-workflow/sdk/testing';
import { processOrder } from './process-order.ts';

test('a recorded order still replays', async () => {
  const run = JSON.parse(await readFile('replay/order-1042.json', 'utf8'));
  // An export calls the field `type`; replay() reads `event_type`.
  const events: HistoryEvent[] = run.history_events.map((event: { type: string }) => ({
    ...event,
    event_type: event.type,
  }));

  // Compares each step and the final result with the recording.
  const result = await replay(processOrder, events, {
    input: [{ id: '1042', amount: 4200 }],
    decodePayload: (payload) => fromEnvelope(payload),
  });
  assert.equal(result.outcome, 'completed', JSON.stringify(result));
});
```

</TabItem>
</Tabs>

Щоб побачити, як він падає, приберіть перевірку `patched()`, щоб перевірка на шахрайство
виконувалася завжди. Тоді тест повідомить, що workflow запитав `orders.check-fraud` там, де
в записі стоїть `orders.charge`. Він також падає, якщо читати лише нову назву зі значенням
за замовчуванням `0`.

### Що виявляє тест {#what-replay-catches}

| SDK | Інший крок | Інші аргументи activity | Інший кінцевий результат | Приймає відкритий запуск |
| --- | --- | --- | --- | --- |
| Go | Так | Так | Так | Ні |
| PHP | Так | Ні | Порівнює ваш тест | Так |
| Python | Так | Ні | Порівнює ваш тест | Так |
| Rust | Так | Ні | Так | Так |
| TypeScript | Так | Ні | Так | Так |

У відкритого запуску немає кінцевого результату для порівняння, тож тест охоплює лише
кроки, які запуск уже зробив. Хибне значення, яке ніколи не потрапляє до кінцевого
результату, проходить тест у всіх SDK, крім Go. Перевіряйте такі значення в
[тесті з фіктивними activity](../testing.md#test-without-a-server), який починається зі
старих вхідних даних.

Запис охоплює лише шлях, яким пройшов цей запуск. Зберігайте по одному для кожного шляху,
на якому можуть бути ваші відкриті запуски.

## Використовуйте новий тип workflow {#new-type}

Коли вхідні дані означають щось інше або змінюється більшість кроків, маркери роблять код
важким для розуміння. Зареєструйте поруч із першим другий workflow, наприклад
`orders.process.v2`:

1. Розгорніть worker-и, які реєструють обидва типи.
2. Починайте нові запуски з новим типом.
3. Видаліть старий тип, коли жоден із його запусків не буде відкритим.

## Розгортайте в такому порядку {#deploy-order}

Під час розгортання старі й нові worker-и працюють поруч, і старий worker може отримати
запуск, розпочатий із новими вхідними даними.

1. Розгорніть worker-и, які читають і старі, і нові вхідні дані.
2. Коли старих worker-ів не залишиться, починайте надсилати нові вхідні дані.
3. Видаліть код для старих вхідних даних, коли їх не матиме жоден відкритий запуск.

Новий крок за `patched()` має ту саму проблему: старий worker не може продовжити запуск,
який пішов новою гілкою. Це вирішують [поетапні патчі](../polyglot/staged-patches.md).

## Continue-as-new і redrive {#continue-as-new-and-redrive}

**[Continue-as-new](./continue-as-new.md)** починає запуск із порожньою історією. Старих
маркерів версій уже немає, тож новий запуск іде новими гілками. Його вхідні дані записав
код, який працював до нього. Читайте старі вхідні дані, доки кожен ланцюжок не
продовжиться на новому коді.

**[Redrive](../failures-and-recovery.md#redrive)** повторно використовує записані кроки
невдалого запуску й потребує того самого коду workflow. Після розгортання зміненого коду
workflow Server відхиляє redrive з `workflow_definition_unavailable_or_changed`. Виконуйте
redrive невдалих запусків до розгортання зміни. Зміна лише коду activity не заважає
redrive.

## Якщо зміна зламала відкриті запуски {#recover}

Запуск, історія якого більше не відповідає коду, не втрачено. Він залишається відкритим із
незмінними вхідними даними й історією, але не просувається. Щоб він рушив далі:

1. Розгорніть код, який може прочитати цей запуск, наприклад попередню версію.
2. Виконайте [repair](../failures-and-recovery.md#repair) запуску, щоб Server спробував ще раз:

   ```bash
   dw workflow:repair "$WORKFLOW_ID"
   ```

Виняток у вашому коді workflow — інша річ: він може остаточно завершити запуск невдачею. Ні repair, ні redrive
не повернуть такий запуск. Наприклад, у Python
`order["amount_cents"]` спричиняє `KeyError` для старого замовлення. Тест replay виявляє і
це.
