---
sidebar_position: 15
title: Зміна workflow, поки запуски відкриті
description: Розгорніть новий код workflow, не зламавши вже відкритих запусків. Що безпечно, для чого потрібен маркер версії, тест replay і як видалити старий код, у Go, PHP, Python, Rust і TypeScript.
tags:
  - versioning
  - testing
  - deployments
keywords:
  - керування версіями workflow
  - зміна вхідних даних workflow
  - patched
  - getVersion
  - поетапні патчі
  - тест replay
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Зміна workflow, поки запуски відкриті {#versioning}

Запуск може залишатися відкритим місяцями. Коли worker його продовжує, він знову
виконує ваш код workflow із самого початку й порівнює кожен крок із записаною
історією. Тому новий код має виконувати ті самі кроки в тому самому порядку, що
й код, який записав історію. Він також має читати вхідні дані й результати, які
записав старий код, бо ніщо їх не перетворює.

Зміна може працювати для кожного нового запуску й водночас зупинити відкриті.

Нова версія Server або SDK теж впливає на ці запуски. Прочитайте
[Workflow, які чекають місяцями](../deployment.md#long-waits).

## Що потрібно для кожної зміни {#decide}

Крок — це activity, timer, дочірній workflow або очікування.

| Зміна | Що робити |
| --- | --- |
| Додати вхідне поле або аргумент у кінці | Задайте для нього типове значення. |
| Перейменувати вхідне поле | [Читайте обидві назви](#example). |
| Видалити вхідне поле | Перестаньте його читати. |
| Видалити або переставити позиційні аргументи | Не робіть цього. Записані значення потрапили б не в той параметр. Залиште старий аргумент на місці й ігноруйте його. |
| Змінити тип або одиницю поля | Додайте поле з новою назвою й дійте, як під час перейменування. |
| Додати поле до результату activity | Читайте його з типовим значенням. |
| Додати, видалити, переставити або замінити крок | [Використовуйте `patched()`](#example). |
| Змінити параметри кроку, наприклад затримку timer, тайм-аут, політику повторних спроб або чергу завдань | Просто змініть їх. Крок, який запуск уже почав, зберігає старі параметри. |
| Дати дочірньому workflow інший workflow ID | Використовуйте `patched()`. |
| Змінити те, що ви передаєте в activity | У Go використовуйте `patched()`. В інших SDK запуск, який уже пройшов цей крок, зберігає свій записаний результат. |
| Змінити значення вхідних даних або результату activity | Додайте activity з новою назвою й вибирайте між двома за допомогою `patched()`. |
| Переписати більшу частину workflow | [Використовуйте новий тип workflow](#new-type). |

Activity, яка чекає на наступну спробу, теж зберігає старі вхідні дані й може
виконатися на новому worker.

## Приклад: перейменування поля й додавання кроку {#example}

Версія 1 цього workflow приймала замовлення з полем `amount` і списувала кошти.
Версія 2 називає це поле `amount_cents` і перед списанням перевіряє на
шахрайство. Відкритий запуск має у вхідних даних стару назву, а кошти, можливо,
уже списано.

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

Вказівник показує, чи було поле. Звичайний `int` прочитав би відсутнє поле як
`0`.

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

`patched()` записує свою відповідь в історію. Для нових запусків він повертає
true, а для запуску, який пройшов це місце до появи перевірки, повертає false.
Відповідь та сама під час кожного replay запуску. Для кожної зміни
використовуйте новий ідентифікатор зміни, наприклад `orders.fraud-check`.

Не задавайте для нової назви поля типового значення на кшталт `0`. Тоді старе
замовлення було б оброблено з нульовою сумою, і ніщо не повідомило б про
помилку.

## Перевірка зміни на записаному запуску {#test}

Збережіть запуск, який завершила версія 1:

```bash
dw workflow:history-export "$WORKFLOW_ID" "$RUN_ID" --output-file=replay/order-1042.json
```

Цей тест виконує новий код із цим записом. Він не потребує Server і не викликає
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

        // Throws NonDeterministicWorkflow when a step or its arguments differ from the recording.
        $result = (new Replayer($codec))->replay(
            fn (WorkflowContext $context, array $order) => (new ProcessOrderWorkflow())->run($context, $order),
            $export['history_events'],
            $codec->decodeEnvelope($export['payloads']['arguments']['data']),
            'orders',
        );

        // Replay doesn't compare the final result, so the test does.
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

    # Raises NonDeterministicReplayError when a step or its arguments differ from the recording.
    outcome = Replayer(workflows=[ProcessOrder]).replay(export)

    # Replay doesn't compare the final result, so the test does.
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
    // Compares each step, its arguments and the final result with the recording. Contacts no Server.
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
import { replay } from '@durable-workflow/sdk/testing';
import { processOrder } from './process-order.ts';

test('a recorded order still replays', async () => {
  const run = JSON.parse(await readFile('replay/order-1042.json', 'utf8'));

  // Compares each step, its arguments and the final result with the recording.
  const result = await replay(processOrder, run);
  assert.equal(result.outcome, 'completed', JSON.stringify(result));
});
```

</TabItem>
</Tabs>

Щоб побачити, як тест не проходить, приберіть умову `patched()`, щоб перевірка
на шахрайство виконувалася завжди. Тоді тест повідомить, що workflow запросив
`orders.check-fraud` там, де в записі є `orders.charge`.

| SDK | Інший крок | Інші аргументи activity | Інший кінцевий результат | Приймає відкритий запуск |
| --- | --- | --- | --- | --- |
| Go | Так | Так | Так | Ні |
| PHP | Так | Так | Порівнює ваш тест | Так |
| Python | Так | Так | Порівнює ваш тест | Так |
| Rust | Так | Так | Так | Так |
| TypeScript | Так | Так | Так | Так |

Якщо тест повідомляє про аргументи, які ви змінили навмисно, укажіть назву
activity або signal, який ваш workflow надсилає іншому. Запущений worker теж
може порівнювати аргументи. Типово це робить лише Go, і він блокує запуск. Щоб
натомість отримувати попередження:

| SDK | Прийняти зміну в тесті | Попереджати в запущеному worker |
| --- | --- | --- |
| Go | `worker.ReplayOptions{AcceptChangedArguments: []string{"orders.charge"}}` | `worker.Config{ChangedArguments: worker.ChangedArgumentsWarn}` |
| PHP | `acceptChangedArguments: ['orders.charge']` | `changedArguments: ChangedArguments::Warn` |
| Python | `Replayer(..., accept_changed_arguments=["orders.charge"])` | `Worker(..., changed_arguments="warn")` |
| Rust | `env.accept_changed_arguments(["orders.charge"])` | `worker.changed_arguments(ChangedArguments::Warn)` |
| TypeScript | `replay(processOrder, run, { acceptChangedArguments: ['orders.charge'] })` | `new Worker({ ..., changedArguments: 'warn' })` |

Тоді worker записує крок у журнал і продовжує із записаним результатом. Кожен
SDK має також значення «off» і «block». Зі значенням «block»
[запуск зупиняється](#blocked-run), доки код знову не підійде.

Запис охоплює лише шлях, яким пройшов той запуск. Зберігайте по одному для
кожного шляху, на якому можуть бути ваші відкриті запуски. Перш ніж повернутися
до старішої версії, перевірте її код на записах новішої.

## Розгортання зміни {#deploy-order}

Під час розгортання старі й нові worker-и працюють поруч, і будь-який запуск
може потрапити до будь-якого з них. Тому змінюйте вхідні дані в такому порядку:

1. Розгорніть worker-и, які читають і старі, і нові вхідні дані.
2. Коли старих worker-ів не залишиться, почніть надсилати нові вхідні дані.
3. Видаліть код для старих вхідних даних, коли їх не матиме жоден відкритий
   запуск.

Новий крок має ту саму проблему: старий worker не може продовжити запуск, який
новий worker спрямував у нову гілку. Або зупиніть старі worker-и, перш ніж
запускати нові, або використайте поетапний патч.

### Поетапні патчі {#staged-patches}

З поетапним патчем жоден запуск не йде новою гілкою, доки ви не дасте команди.
Server дозволяє це, лише коли зміну знає кожен запущений worker цієї task queue.

Спершу встановіть `DW_WORKFLOW_TURN_ENROLLMENT=true` на кожному вузлі Server.
Поетапний патч можуть використати лише запуски, розпочаті після цього.

1. **Укажіть ідентифікатор зміни в налаштуваннях worker** і залиште `patched()`
   у workflow:

   | SDK | Налаштування |
   | --- | --- |
   | Go | `worker.Config{SupportedPatchIDs: []string{"orders.fraud-check"}}` |
   | PHP | `Worker::create($client, 'orders', supportedPatchIds: ['orders.fraud-check'])` |
   | Python | `Worker(client, task_queue="orders", supported_patch_ids=["orders.fraud-check"])` |
   | Rust | `Worker::new(client, "orders").supported_patch_ids(&["orders.fraud-check"])?` |
   | TypeScript | `new Worker({ taskQueue: 'orders', supportedPatchIds: ['orders.fraud-check'] })` |

2. **Зареєструйте зміну** для task queue за допомогою токена оператора:

   ```bash
   curl -fsS -X POST "$DURABLE_WORKFLOW_SERVER_URL/api/task-queues/orders/staged-workflow-patches" \
     -H "Authorization: Bearer $DW_OPERATOR_TOKEN" \
     -H "X-Namespace: default" \
     -H "X-Durable-Workflow-Control-Plane-Version: 2" \
     -H "Content-Type: application/json" \
     -d '{"change_id": "orders.fraud-check"}'
   ```

3. **Розгорніть нові worker-и.** `GET` на ту саму адресу показує зміну як
   `unready`, доки її не вкаже кожен workflow worker цієї черги. Потім показує
   `inactive`. Усі запуски й далі йдуть старою гілкою.
4. **Активуйте її:** надішліть той самий `POST` на
   `.../staged-workflow-patches/activate`. Відтепер запуск, який уперше доходить
   до зміни, іде новою гілкою. Скасувати це неможливо.

Якщо ви повернетеся до worker-ів, які не знають цієї зміни, нові рішення знову
йтимуть старою гілкою. Запуски, які вже мають рішення, чекають на worker, що її
знає, тому тримайте один запущеним, доки вони не завершаться.

## Видалення старої гілки {#check-version-usage}

Спершу переконайтеся, що вона не потрібна жодному відкритому запуску:

```bash
dw workflow:version-usage orders.process orders.fraud-check --min-version=1
```

Стару гілку можна видалити, коли **legacy** і **unknown** обидва дорівнюють
нулю. Unknown означає запуски без записаної відповіді: вони пройшли місце зміни
до її появи або ще не дійшли до нього.

| Де | Як |
| --- | --- |
| Waterline | Сторінка **Version usage**. |
| CLI | `dw workflow:version-usage <workflow-type> <change-id> --min-version=N`, з `--state`, `--limit`, `--namespace` і `--json`. |
| API Server | `GET /api/workflow-version-usage` |
| Go | `c.WorkflowVersionUsage(ctx, client.VersionUsageOptions{WorkflowType: "orders.process", ChangeID: "orders.fraud-check", MinVersion: 1})` |
| PHP | `$client->workflowVersionUsage('orders.process', 'orders.fraud-check', 1)` |
| Python | `await client.workflow_version_usage("orders.process", "orders.fraud-check", 1)` |
| Rust | `client.workflow_version_usage(VersionUsageOptions::new("orders.process", "orders.fraud-check", 1)).await?` |
| TypeScript | Методу клієнта немає; використовуйте CLI або API Server. |

### Заміна `patched()` {#deprecate-patch}

Видаліть стару гілку й поставте `deprecatePatch()` там, де був `patched()`.
Завдяки цьому replay запусків, які мають відповідь в історії, і далі працює.
Виклик можна прибрати, коли жоден із цих запусків не буде відкритим. Доти
залишайте його на місці.

| SDK | Виклик |
| --- | --- |
| Go | `workflow.DeprecatePatch(ctx, "orders.fraud-check")` |
| PHP | `$context->deprecatePatch('orders.fraud-check');` |
| Python | `yield ctx.deprecate_patch("orders.fraud-check")` |
| Rust | `ctx.deprecate_patch("orders.fraud-check")?;` |
| TypeScript | `await ctx.deprecatePatch('orders.fraud-check');` |

Для поетапного патча зберігайте ідентифікатор зміни в налаштуваннях worker, доки
в коді є `deprecatePatch()`.

### Зміна з кількома версіями {#get-version}

Коли ви знову змінюєте те саме місце, `getVersion()` приймає найстарішу й
найновішу версії, які підтримує ваш код, і повертає ту, яку слід виконати. Нові
запуски отримують найновішу. Запуски, які пройшли це місце до першої зміни,
отримують `-1`.

| SDK | Виклик |
| --- | --- |
| Go | `version, err := workflow.GetVersion(ctx, "orders.pricing", workflow.DefaultVersion, 2)` |
| PHP | `$version = $context->getVersion('orders.pricing', -1, 2);` |
| Python | `version = yield ctx.get_version("orders.pricing", -1, 2)` |
| Rust | `let version = ctx.get_version("orders.pricing", -1, 2)?;` |
| TypeScript | `const version = await ctx.getVersion('orders.pricing', DEFAULT_VERSION, 2);` |

Зберігайте гілку для кожної версії між цими двома. Щоб відмовитися від
найстарішої, підвищте мінімум після такої самої перевірки, вказавши новий
мінімум у `--min-version`.

## Використання нового типу workflow {#new-type}

Коли змінюється більшість кроків, через маркери версій за кодом важко стежити.
Зареєструйте другий workflow, наприклад `orders.process.v2`, поруч із першим:

1. Розгорніть worker-и, які реєструють обидва типи.
2. Починайте нові запуски з новим типом.
3. Видаліть старий тип, коли жоден із його запусків не буде відкритим.

Workflow, який використовує [continue-as-new](./continue-as-new.md), починається
знову з порожньою історією. Новий запуск не має маркерів версій і йде новими
гілками, але його вхідні дані надходять від старого коду. Продовжуйте читати
старі вхідні дані, доки кожен workflow не продовжиться на новому коді.

## Коли запуск не може продовжитися з новим кодом {#blocked-run}

Запуск зупиняється й залишається відкритим, а його історія не змінюється.
Waterline показує «Replay blocked». Там і за допомогою `dw workflow:describe <workflow-id>` видно
місце в коді й час наступної спроби.

**Що робити:** розгорніть код, який може виконати replay цього запуску: старий код
або новий із викликом `patched()`. Далі запуск продовжиться сам: Server пробує
знову й знову, щонайбільше з п’ятихвилинними перервами, і приблизно протягом
хвилини після старту нового worker. Щоб спробувати одразу, виконайте
`dw workflow:repair <workflow-id>`.

Signal, що надійшов, поки запуск був заблокований, не втрачається. Якщо запуск
чекає з обмеженням часу, враховується signal, що надійшов до закінчення цього
часу.

З винятком у коді workflow інакше, бо він може завершити запуск невдачею.
Наприклад, у Python `order["amount_cents"]` викидає `KeyError` для старого
замовлення. Тест replay виявляє і це. Як продовжити невдалий запуск від
останнього успішного кроку, див. [Redrive](../failures-and-recovery.md#redrive).
Для цього потрібен той самий код workflow, тож зробіть це до розгортання зміни.
