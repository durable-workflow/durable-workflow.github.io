---
sidebar_position: 10
title: Конкурентність
description: Виконуйте activity, дочірні workflow і timer-и паралельними групами або змагайте два з них і продовжуйте з першим, що завершився, з правилами груп і вибору Durable Workflow Server та Go, PHP, Python, Rust і TypeScript SDK.
tags:
  - concurrency
  - parallel
  - selection
keywords:
  - паралельні activity
  - fan-out fan-in
  - вибір першого завершення
  - durable змагання
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Конкурентність {#concurrency}

Код workflow виконується в одному потоці, але durable виклики, які він
робить, можуть виконуватися одночасно. Для цього кожен SDK має два
комбінатори:

- **паралельна група** стартує кілька activity, дочірніх workflow, timer-ів
  або очікувань умов разом і відновлює виконання, коли всі вони завершилися,
  або за першої невдачі;
- **вибір** стартує два з них разом і відновлює виконання з тим, що
  завершився першим, залишаючи інший виконуватися, доки код workflow не
  дочекається його або не скасує.

Звичайні засоби конкурентності мови, як-от goroutine, `Promise.all` або
`asyncio.gather` над durable викликами, не безпечні для replay: порядок, у
якому виклики потрапляють в історію, залежав би від таймінгу. Натомість
використовуйте комбінатори SDK; TypeScript SDK відхиляє `Promise.all` над
durable викликами.

## Що записує Server {#what-the-server-records}

Комбінатор надсилає всі свої виклики в одному завершенні workflow task як
звичайні команди `schedule_activity`, `start_child_workflow`, `start_timer` і
`open_condition_wait`. Кожна команда несе метадані групи:
`parallel_group_id`, `parallel_group_kind`, `parallel_group_base_sequence`,
`parallel_group_size` і `parallel_group_index`, а також
`parallel_group_path` від зовнішньої групи до внутрішньої, коли групи
вкладені. Server записує метадані в події кожного виклику, тож історія,
replay і Waterline бачать, які виклики належать разом.

Для **паралельної групи** Server:

- вимагає всіх учасників нової групи в тому самому завершенні й відхиляє
  завершення з `422 development_parallel_group_unqualified`, коли метадані
  групи неповні або суперечливі;
- допускає учасників-activity, timer-и, дочірні workflow і умови, змішані
  групи та вкладені групи;
- будить workflow, коли кожен учасник завершився, або згідно з політикою
  невдач групи, коли учасник завершується невдачею:

| Політика невдач | Коли учасник завершується невдачею |
| --- | --- |
| Без політики або `propagate` | Workflow прокидається з першою записаною невдачею. Інші учасники продовжують виконуватися. |
| `cancel_remaining` | Server скасовує відкритих учасників, а потім будить workflow з першою невдачею. Activity або дочірній workflow із політикою скасування `abandon` виконується далі. Учасник, чия політика скасування — `wait_cancellation_completed`, не може входити до такої групи. |
| `settle` | Workflow прокидається, щойно кожен учасник має результат, і отримує результат або невдачу кожного учасника в порядку учасників. |

Явна політика записується в `parallel_group_policy` і є частиною
ідентичності групи, тож replay її зберігає. Server приймає її лише від
worker, який зареєстрував цю політику (`parallel_group_policies`), а інакше
відхиляє завершення.

Для **вибору** Server:

- допускає рівно двох учасників із пар, які він перелічує в
  `server_capabilities.selection_member_pairs` (див.
  [нижче](#selection-pairs)), і відхиляє будь-яку іншу форму з
  `422 development_selection_shape_unqualified`;
- записує `SelectionResolved` для учасника, що завершився першим, успіхом
  чи невдачею, утримуючи блокування запуску. Пізніші або повторні результати
  не можуть його замінити, а replay використовує записаного переможця;
- залишає учасника, що програв, виконуватися. Код workflow може дочекатися
  його пізніше або скасувати activity чи timer, що програли, і Server
  записує це як `SelectionOperationCancelled`.

Кожен учасник зараховується до лімітів очікуваних activity, дочірніх
workflow і timer-ів запуску; див.
[Структурні обмеження](../constraints/structural-limits.md#pending-activities-children-and-timers).

## Паралельне виконання викликів {#parallel-groups}

Кожен приклад одночасно запитує у двох перевізників вартість доставки й
повертає дешевшу.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package shipping

import (
	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type QuoteInput struct {
	Carrier string
	OrderID string
}

var Quote = dw.Activity[QuoteInput, float64]("shipping.quote")

func cheapestQuote(ctx workflow.Context, orderID string) (float64, error) {
	quotes, err := workflow.Parallel(ctx,
		func(ctx workflow.Context) (float64, error) {
			return workflow.CallActivity(ctx, Quote, QuoteInput{Carrier: "ups", OrderID: orderID})
		},
		func(ctx workflow.Context) (float64, error) {
			return workflow.CallActivity(ctx, Quote, QuoteInput{Carrier: "dhl", OrderID: orderID})
		},
	)
	if err != nil {
		return 0, err
	}
	return min(quotes[0], quotes[1]), nil
}
```

Кожна гілка робить один durable виклик із контекстом гілки: activity,
дочірній workflow, timer, очікування умови або вкладений `workflow.Parallel`.
Очікування умов групуються лише одне з одним. `workflow.All` робить те саме
для підготовлених futures. Див.
[Паралельні групи в Go](https://go.durable-workflow.com/sdk/workflow/#Parallel).

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class CheapestQuoteWorkflow
{
    #[Workflow('shipping.cheapest-quote')]
    public function run(WorkflowContext $context, string $orderId): float
    {
        [$ups, $dhl] = $context->all([
            fn () => $context->activity('shipping.quote', ['ups', $orderId]),
            fn () => $context->activity('shipping.quote', ['dhl', $orderId]),
        ]);

        return min($ups, $dhl);
    }
}
```

Усередині `all()` (псевдонім `parallel()`) виклик `activity()`,
`childWorkflow()`, `sleep()` або `waitCondition()` у кожному замиканні
перехоплюється, а не виконується, а вкладений `all()` зберігає свою форму в
результатах. Група містить не більше 1 000 викликів.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="shipping.cheapest-quote")
class CheapestQuote:
    def run(self, ctx, order_id):
        ups, dhl = yield [
            ctx.schedule_activity("shipping.quote", ["ups", order_id]),
            ctx.schedule_activity("shipping.quote", ["dhl", order_id]),
        ]
        return min(ups, dhl)
```

Передайте через yield список команд, щоб виконати їх як одну групу; вкладені
списки стають вкладеними групами й повертають результати в тій самій формі.
Див. [Fan-out у Python](https://python.durable-workflow.com/guides/workflows/#several-steps-at-once).

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, ParallelOperation, ParallelResult, Value, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("shipping.cheapest-quote", |ctx, input| async move {
        let order_id = input.get(0).cloned().unwrap_or_default();
        let quotes = ctx
            .parallel(vec![
                ParallelOperation::activity("shipping.quote", json!(["ups", order_id.clone()])),
                ParallelOperation::activity("shipping.quote", json!(["dhl", order_id])),
            ])
            .await?;
        let cheapest = quotes
            .iter()
            .filter_map(|quote| match quote {
                ParallelResult::Activity(price) => price.as_f64(),
                _ => None,
            })
            .fold(f64::INFINITY, f64::min);
        Ok(Value::from(cheapest))
    });
}
```

`ParallelOperation` також має конструктори `child_workflow`, `timer`,
`condition` і `group`; `ctx.join()` є псевдонімом. Невдача повертає
`Error::ParallelFailed` зі шляхом невдалого учасника та сусідніми
учасниками, що завершилися. Див.
[Паралельні групи в Rust](https://rust.durable-workflow.com/durable_workflow/guide/parallel/index.html).

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="cheapest-quote.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const quote = defineActivity<[carrier: string, orderId: string], number>('shipping.quote');

export const cheapestQuote = defineWorkflow('shipping.cheapest-quote', async (ctx, orderId: string) => {
  const [ups, dhl] = await ctx.all([ctx.activity(quote, 'ups', orderId), (m) => m.activity(quote, 'dhl', orderId)]);
  return Math.min(ups, dhl);
});
```

Учасник — це durable виклик, зроблений у тій самій області, або гілка
`(m) => ...`, яка робить рівно один durable виклик через `m`. Гілку, що
робить другий виклик, відхилено з `group_member_extra_call`. Див.
[`ctx.all()`](https://typescript.durable-workflow.com/api/sdk/workflow/WorkflowContext/#all).

</TabItem>
</Tabs>

### Вибір політики невдач {#failure-policy}

| SDK | `cancel_remaining` | `settle` | Налаштування worker |
| --- | --- | --- | --- |
| Go | `workflow.ParallelWithOptions(ctx, workflow.ParallelOptions{FailurePolicy: workflow.ParallelCancelRemaining}, branches...)` | `workflow.ParallelSettled(ctx, branches...)`, що повертає `workflow.ParallelOutcome` для кожного учасника | Не потрібне. Worker реєструє кожну політику, яку оголошує Server. |
| PHP | `$context->all($calls, failurePolicy: 'cancel_remaining')` | `$context->all($calls, failurePolicy: 'settle')`, що повертає `ParallelOutcome` для кожного учасника | Не потрібне. Worker реєструє всі три політики. |
| Python | `ctx.parallel(calls, on_failure="cancel_remaining")` | `ctx.parallel(calls, on_failure="settle")`, що повертає `ParallelOutcome` для кожного учасника | Не потрібне. Worker реєструє всі три політики. |
| Rust | `ctx.parallel_cancel_remaining(calls)` | `ctx.parallel_settled(calls)` | `.parallel_group_policies([...])` на worker |
| TypeScript | `ctx.all(members, { onFailure: 'cancel_remaining' })` | `ctx.allSettled(members)`, що повертає значення `PromiseSettledResult` | Не потрібне. Worker реєструє всі три політики. |

`workflow.AllWithOptions` і `workflow.AllSettled` у Go приймають ті самі
політики для підготовлених futures. Група Go без політики або з
`workflow.ParallelPropagate` повертає першу невдачу й залишає інших учасників
виконуватися. Див.
[Політики невдач у Go](https://go.durable-workflow.com/sdk/workflow/#ParallelFailurePolicy).

## Очікування першого завершення {#selection}

Кожен приклад відправляє замовлення, але здається через годину: activity
доставки змагається з timer. Якщо перемагає timer, workflow скасовує
activity.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package shipping

import (
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

var Ship = dw.Activity[string, string]("shipping.ship")

func shipWithDeadline(ctx workflow.Context, orderID string) (string, error) {
	shipment, err := workflow.PrepareActivity(Ship, orderID)
	if err != nil {
		return "", err
	}
	deadline := workflow.PrepareTimer(time.Hour)
	selection, err := workflow.Select(ctx, shipment, deadline)
	if err != nil {
		return "", err
	}
	if selection.Index() == 1 {
		if err := selection.CancelLosers(); err != nil {
			return "", err
		}
		return "timed out", nil
	}
	return shipment.Get(ctx)
}
```

`Index()` — це позиція переможця. Прочитайте результат переможця його
власним `Get`. `CancelLosers()` скасовує activity або timer, що програли.
Див. [Вибір у Go](../polyglot/go.md#selection).

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class ShipWithDeadlineWorkflow
{
    #[Workflow('shipping.ship-with-deadline')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        $selected = $context->select([
            'shipped' => fn () => $context->activity('shipping.ship', [$orderId]),
            'deadline' => fn () => $context->sleep(3600),
        ]);

        if ($selected->key === 'deadline') {
            $selected->handles['shipped']->cancel();

            return 'timed out';
        }

        return $selected->result();
    }
}
```

`select()` повертає `SelectionResult` із ключем переможця, його результатом
або невдачею та handle для кожного учасника. Викличте `await()` на handle
учасника, що програв, щоб дочекатися його, або `cancel()`, щоб скасувати.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="shipping.ship-with-deadline")
class ShipWithDeadline:
    def run(self, ctx, order_id):
        selected = yield ctx.select({
            "shipped": ctx.schedule_activity("shipping.ship", [order_id]),
            "deadline": ctx.start_timer(3600),
        })
        if selected.key == "deadline":
            yield selected.handles["shipped"].cancel()
            return "timed out"
        return selected.result()
```

`yield handle.await_result()` чекає на учасника, що програв, а
`yield handle.cancel()` скасовує його.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, ParallelOperation, ParallelResult, SelectionKey, Value, Worker};
use std::time::Duration;

pub fn register(worker: &mut Worker) {
    worker.register_workflow("shipping.ship-with-deadline", |ctx, input| async move {
        let order_id = input.get(0).cloned().unwrap_or_default();
        let selected = ctx
            .select_keyed(vec![
                ("shipped", ParallelOperation::activity("shipping.ship", json!([order_id]))),
                ("deadline", ParallelOperation::timer(Duration::from_secs(3600))),
            ])
            .await?;
        if selected.key == SelectionKey::Name("deadline".to_string()) {
            if let Some(shipment) = selected.handle(&SelectionKey::Name("shipped".to_string())) {
                shipment.cancel().await?;
            }
            return Ok(json!("timed out"));
        }
        match selected.into_result()? {
            ParallelResult::Activity(tracking) => Ok(tracking),
            _ => Ok(Value::Null),
        }
    });
}
```

`handle.await_result()` чекає на учасника, що програв, а `handle.cancel()`
скасовує його. Див.
[Вибір у Rust](https://rust.durable-workflow.com/durable_workflow/guide/parallel/index.html#the-first-of-two).

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="ship-with-deadline.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const ship = defineActivity<[orderId: string], string>('shipping.ship');

export const shipWithDeadline = defineWorkflow('shipping.ship-with-deadline', async (ctx, orderId: string) => {
  const selection = await ctx.race({ shipped: ctx.activity(ship, orderId), deadline: ctx.sleep(3_600) });
  if (selection.key === 'deadline') {
    await selection.cancelLosers();
    return 'timed out';
  }
  return String(selection.value);
});
```

`ctx.race()` завершується з першим учасником, що завершився. `ctx.any()`
завершується з першим, що завершився успішно, і чекає на іншого учасника,
коли записаний переможець завершився невдачею. Обидва перевіряють пару за
списком Server, перш ніж щось надіслати.

</TabItem>
</Tabs>

### Пари, які приймає Server {#selection-pairs}

Server приймає дев'ять пар у будь-якому порядку. Дочірня група — це паралельна
група дочірніх workflow, яка використовується як один учасник.

| Пара | Go | PHP і Python | Rust | TypeScript |
| --- | --- | --- | --- | --- |
| Activity і timer | Так | Так | Так | Так |
| Дочірній workflow і signal | Так | Немає | Так | Так |
| Дочірній workflow і умова | Так | Так | Так | Так |
| Дочірня група і signal | Так | Немає | Так | Немає |
| Дочірня група і умова | Так | Так | Так | Немає |
| Два signal-и з різними назвами | Так | Немає | Так | Так |
| Дочірній workflow і timer | Так | Так | Так | Так |
| Дочірня група і timer | Так | Так | Так | Немає |
| Timer і умова | Так | Так | Так | Так |

PHP і Python SDK не мають учасника-очікування signal; натомість чекайте на
умову над станом signal. Учасники TypeScript — це окремі durable виклики,
тож він не може використовувати дочірню групу. Go і TypeScript відхиляють
неперелічену пару ще до того, як щось стартує. PHP, Python і Rust
залишають перевірку Server, який відхиляє завершення.

Дочірній workflow, дочірня група або очікування signal, що програли,
продовжують виконуватися: дочірній workflow — згідно зі своєю політикою
закриття батьківського workflow, а очікування signal — доки пізніше
очікування того самого signal не отримає наступний signal.

**Окремо можна скасувати лише activity або timer, що програли.** Для дочірнього
workflow, дочірньої групи або очікування signal виклик скасування з
прикладів завершується помилкою, і нічого не надсилається. У Python і TypeScript через це
завершується помилкою workflow task, навіть якщо workflow перехоплює помилку, і запуск чекає на виправлений код. В обробнику update помилкою завершується лише цей update. Щоб зупинити дочірній workflow або дочірню
групу в PHP, Python, Rust і TypeScript, запустіть перегони в
[області](./cancel-and-terminate.md#cancellation-scopes) і скасуйте її. У Python і Rust після цього дочекайтеся handle того, хто програв.

Для схвалення з терміном перегони не потрібні. Задайте умові
[обмеження часу](./condition-waits.md#wait-with-a-time-limit).

### Учасники, що програли, під час закриття запуску {#selection-losers-at-close}

Коли код workflow завершується успішно, завершується невдачею або
продовжується як новий, поки activity чи timer, що програли, ще відкриті,
Server скасовує їх у тій самій транзакції перед кінцевою подією: activity —
з `ActivityCancelled` і `cancellation_reason: run_closed`, timer — з
`TimerCancelled`. Після кінцевої події нічого не додається, пізній результат
скасованої activity відхиляється, а replay ігнорує ці скасування, бо
workflow їх ніколи не бачив. Якщо workflow потрібен ефект учасника, що
програв, дочекайтеся його, перш ніж workflow поверне результат.

Activity, запланована з політикою скасування `abandon`, продовжує
виконуватися лише тоді, коли запуск закривається після запиту на скасування;
за будь-якого іншого закриття Server теж її скасовує. Відкриті дочірні workflow дотримуються своєї
[політики закриття батьківського workflow](./child-workflows.md#parent-close-policy).

## Обмеження широкого розгалуження {#bounded-fan-out}

Жоден SDK не має помічника, що обмежує, скільки викликів групи виконується
одночасно. Щоб обробити багато елементів, стартуйте групу з кількох сотень
викликів, дочекайтеся її, а потім стартуйте наступну групу, або перенесіть
кожен пакет у [дочірній workflow](./child-workflows.md#fan-out-cost).
Тримайте кожну групу в межах лімітів очікуваних activity, дочірніх workflow і
timer-ів і використовуйте [Continue As New](./continue-as-new.md), коли
історія стає довгою.
