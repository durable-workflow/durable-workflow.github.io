---
sidebar_position: 11
title: Saga
description: Скасовуйте виконані кроки, коли пізніший крок завершується невдачею, за допомогою компенсації saga в Go, PHP, Python, Rust і TypeScript SDK, а також дізнайтеся, що для цього записує Durable Workflow Server.
tags:
  - sagas
  - compensation
  - workflows
keywords:
  - шаблон saga
  - компенсація
  - компенсувальні транзакції
  - відкат
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Saga {#sagas}

Saga — це бізнес-транзакція з кількох кроків, кожен з яких є окремою
activity з власним ефектом в іншій системі. Замість однієї транзакції бази
даних кожен виконаний крок реєструє компенсацію: activity, яка його скасовує.
Коли пізніший крок завершується невдачею, workflow виконує компенсації
виконаних кроків у зворотному порядку.

Типовий приклад — бронювання подорожі: зарезервувати авіаквиток,
зарезервувати готель, списати кошти з картки. Якщо списання не вдається,
скасуйте готель, а потім авіаквиток.

## Що записує Server {#what-the-server-records}

Server не має ні команди saga, ні події saga. Saga — це звичайний код
workflow:

- кожен прямий крок і кожна компенсація є activity, яка записується
  власними подіями `ActivityScheduled`, `ActivityCompleted` або
  `ActivityFailed` і повторює спроби згідно з власною політикою повторних
  спроб;
- список зареєстрованих компенсацій живе в пам'яті workflow. Replay
  відновлює його з коду workflow і записаних результатів activity та повторно
  використовує результати компенсацій, які вже виконалися;
- якщо workflow завершується успішно, жодна компенсація не виконується й
  жодна не записується.

Компенсація виконується лише тоді, коли виконується код workflow. Те, як
зупиняється запуск, вирішує, чи отримає вона таку можливість:

| Як зупиняється запуск | Компенсація |
| --- | --- |
| Activity або дочірній workflow завершується невдачею | Код workflow перехоплює невдачу й виконує компенсацію. |
| Запит на скасування | Код workflow отримує запит під час свого наступного durable виклику й може виконати компенсацію до дедлайну очищення. Activity є командами очищення, тому Server їх приймає; нові дочірні workflow він відхиляє. Див. [Скасування та примусове завершення](./cancel-and-terminate.md#request-cancellation). |
| Негайний cancel або terminate | Запуск одразу закривається. Код workflow не виконується, тож нічого не компенсується. |
| Тайм-аут виконання або запуску workflow | Запуск одразу закривається, якщо тільки він не стартував із [резервом часу на очищення за дедлайном](./timeouts.md#timeout-cleanup). |

## Помічники saga за SDK {#saga-helpers}

| SDK | Помічник | Порядок і невдачі |
| --- | --- | --- |
| Go | `workflow.NewSaga(workflow.SagaOptions{})`, `saga.AddCompensation(name, fn)`, `saga.Compensate(ctx, err)` | Зворотний порядок, по одній за раз. Зупиняється на першій невдачі компенсації й повертає `*workflow.SagaCompensationError`; `SagaOptions{ContinueOnError: true}` виконує решту й повідомляє про кожну невдачу. |
| PHP | `$context->saga()`, `$saga->addCompensation($activity, $args, $options)`, `$saga->run($forward)` або `$saga->compensate($failure)` | Зворотний порядок, по одній за раз, усередині щита скасування. Зупиняється на першій невдачі компенсації з `SagaCompensationFailed`. |
| Python | `ctx.saga()`, `saga.add_compensation(activity, args, ...)`, `yield from saga.run(forward)` або `yield from saga.compensate(failure)` | Зворотний порядок, по одній за раз, усередині щита скасування. Зупиняється на першій невдачі компенсації з `SagaCompensationFailed`. |
| Rust | `ctx.saga()`, `saga.add_compensation(activity, args)`, `saga.finish(outcome)` або `saga.compensate(error)` | Зворотний порядок, по одній за раз, усередині щита скасування. Зупиняється на першій невдачі компенсації з `Error::SagaCompensationFailed`. |
| TypeScript | `ctx.saga()`, `saga.addCompensation(activity, ...args)` або `saga.addCompensation(name, fn)`, `saga.run(forward)` або `saga.compensate(failure)` | Зворотний порядок, по одній за раз, усередині щита скасування. Зупиняється на першій невдачі компенсації з `SagaCompensationFailed`. |

Помічники PHP, Python і Rust приймають компенсацію як тип activity з її
аргументами та параметрами. Помічник Go приймає функцію, тож компенсацією
може бути будь-який код workflow, наприклад виклик activity або дочірній
workflow. Помічник TypeScript приймає або посилання на activity з її
аргументами, або іменовану функцію. Кожен тип невдачі, який викидають помічники, зберігає і невдачу, що
запустила компенсацію, і власну невдачу компенсації разом із порядком
реєстрації компенсації. Жоден помічник не виконує компенсації паралельно.

## Компенсація невдалого бронювання {#compensate-a-failed-booking}

Кожен приклад резервує авіаквиток і готель та списує кошти з картки.
Компенсація реєструється після успішного виконання її прямого кроку, тож
невдале списання скасовує готель, а потім авіаквиток, і після цього workflow
завершується невдачею списання.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package trips

import (
	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Trip struct {
	ID string
}

var (
	ReserveFlight = dw.Activity[Trip, string]("trip.reserve-flight")
	CancelFlight  = dw.Activity[string, string]("trip.cancel-flight")
	ReserveHotel  = dw.Activity[Trip, string]("trip.reserve-hotel")
	CancelHotel   = dw.Activity[string, string]("trip.cancel-hotel")
	ChargeCard    = dw.Activity[Trip, string]("trip.charge")
)

func bookTrip(ctx workflow.Context, trip Trip) (string, error) {
	saga := workflow.NewSaga(workflow.SagaOptions{})

	flight, err := workflow.CallActivity(ctx, ReserveFlight, trip)
	if err != nil {
		return "", saga.Compensate(ctx, err)
	}
	saga.AddCompensation("cancel-flight", func(ctx workflow.Context) error {
		_, err := workflow.CallActivity(ctx, CancelFlight, flight)
		return err
	})

	hotel, err := workflow.CallActivity(ctx, ReserveHotel, trip)
	if err != nil {
		return "", saga.Compensate(ctx, err)
	}
	saga.AddCompensation("cancel-hotel", func(ctx workflow.Context) error {
		_, err := workflow.CallActivity(ctx, CancelHotel, hotel)
		return err
	})

	if _, err := workflow.CallActivity(ctx, ChargeCard, trip); err != nil {
		return "", saga.Compensate(ctx, err)
	}
	return "booked", nil
}
```

`Compensate` повертає початкову невдачу, коли кожна компенсація вдається,
тож запуск завершується невдачею з нею. Щоб виконати компенсацію після
запиту на скасування, передайте `*workflow.CancellationError` у
`Compensate`; повернення його результату закриває запуск як скасований. Див.
[Компенсація saga в Go](https://go.durable-workflow.com/sdk/workflow/#Saga).

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\Saga;
use DurableWorkflow\Worker\WorkflowContext;

final class BookTripWorkflow
{
    #[Workflow('trip.book')]
    public function run(WorkflowContext $context, string $tripId): string
    {
        return $context->saga()->run(function (Saga $saga) use ($context, $tripId): string {
            $flight = $context->activity('trip.reserve-flight', [$tripId]);
            $saga->addCompensation('trip.cancel-flight', [$flight]);

            $hotel = $context->activity('trip.reserve-hotel', [$tripId]);
            $saga->addCompensation('trip.cancel-hotel', [$hotel]);

            $context->activity('trip.charge', [$tripId]);

            return 'booked';
        });
    }
}
```

`run()` компенсує будь-яку невдачу, викинуту прямою функцією, зокрема запит
на скасування, а потім повторно викидає її. Викликайте
`$saga->compensate($failure)` самостійно, коли перехоплюєте невдачу у
власному блоці `try`.

Використовуйте PHP SDK 3.65.2 або новішу версію. У версіях від 3.38.0 до 3.65.0 saga могла виконати
компенсацію, хоча нічого не завершилося невдало, якщо після activity йшла локальна activity або
область скасування. У
[примітках до випуску 3.65.1](https://github.com/durable-workflow/sdk-php/releases/tag/3.65.1)
описано, як знайти такі запуски і що перевірити. Перед оновленням
зі старішої версії завершіть або примусово зупиніть відкриті запуски з областями скасування.

Задайте всім worker черги завдань однакові налаштування й увімкніть
`enableCooperativeCancellation` усюди, перш ніж розгортати workflow з
областями скасування. Worker без цього налаштування не може виконати область, тому завдання
workflow завершується помилкою, доки його не візьме worker із цим налаштуванням.

Worker, який зупиняють, наприклад під час розгортання, спершу завершує поточну activity. Другий
сигнал перериває її одразу, так само як і обмеження
`shutdownTimeoutSeconds`. Така спроба вважається невдалою, тому задайте для activity політику
повторних спроб і зробіть їх безпечними для повторення.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="trip.book")
class BookTrip:
    def run(self, ctx, trip_id):
        def forward(saga):
            flight = yield ctx.schedule_activity("trip.reserve-flight", [trip_id])
            saga.add_compensation("trip.cancel-flight", [flight])

            hotel = yield ctx.schedule_activity("trip.reserve-hotel", [trip_id])
            saga.add_compensation("trip.cancel-hotel", [hotel])

            yield ctx.schedule_activity("trip.charge", [trip_id])
            return "booked"

        return (yield from ctx.saga().run(forward))
```

`run()` компенсує звичайну невдачу або запит на скасування, а потім повторно
викидає їх. `add_compensation()` також приймає `queue`, `retry_policy` і
тайм-аути activity.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("trip.book", |ctx, input| async move {
        let trip_id = input.get(0).cloned().unwrap_or_default();
        let mut saga = ctx.saga();
        let outcome = async {
            let flight = ctx.activity("trip.reserve-flight", json!([trip_id.clone()])).await?;
            saga.add_compensation("trip.cancel-flight", json!([flight]))?;

            let hotel = ctx.activity("trip.reserve-hotel", json!([trip_id.clone()])).await?;
            saga.add_compensation("trip.cancel-hotel", json!([hotel]))?;

            ctx.activity("trip.charge", json!([trip_id])).await?;
            Ok(json!("booked"))
        }
        .await;

        saga.finish(outcome).await
    });
}
```

`finish()` повертає успішний результат без змін або виконує компенсацію й
повертає невдачу. `add_compensation_with_options()` задає параметри
activity компенсації.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="book-trip.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const reserveFlight = defineActivity<[tripId: string], string>('trip.reserve-flight');
const cancelFlight = defineActivity<[flightId: string], string>('trip.cancel-flight');
const reserveHotel = defineActivity<[tripId: string], string>('trip.reserve-hotel');
const cancelHotel = defineActivity<[hotelId: string], string>('trip.cancel-hotel');
const charge = defineActivity<[tripId: string], string>('trip.charge');

export const bookTrip = defineWorkflow('trip.book', async (ctx, tripId: string) => {
  return await ctx.saga().run(async (saga) => {
    const flight = await ctx.activity(reserveFlight, tripId);
    saga.addCompensation(cancelFlight, flight);

    const hotel = await ctx.activity(reserveHotel, tripId);
    saga.addCompensation(cancelHotel, hotel);

    await ctx.activity(charge, tripId);
    return 'booked';
  });
});
```

`run()` виконує компенсації для будь-якої невдачі, яку викидає пряма функція,
зокрема для `CancelledError` від запиту на скасування, а потім повторно
викидає її. Викликайте `saga.compensate(failure)` самі, коли перехоплюєте
невдачу у власному блоці `try`. `addCompensation(name, fn)` реєструє функцію,
яка отримує контекст workflow і робить власні durable-виклики, наприклад
дочірній workflow. Див. [`Saga`](https://typescript.durable-workflow.com/api/sdk/workflow/Saga/) у довіднику TypeScript API.

</TabItem>
</Tabs>

## Порядок і невдачі компенсацій {#compensation-ordering}

Компенсації виконуються у зворотному порядку реєстрації, по одній за раз,
бо пізніший крок часто залежить від попереднього: звільніть призначене місце,
перш ніж скасовувати рейс, до якого воно належить.

Компенсація може завершитися невдачею. Її activity спершу повторює спроби
згідно з власною політикою повторних спроб; якщо невдача лишається, помічники
Go, PHP, Python, Rust і TypeScript зупиняються й викидають невдачу компенсації, яка
називає невдалу компенсацію та зберігає початкову невдачу. Решта, попередні
компенсації не виконуються, і workflow завершується невдачею з цією
помилкою, якщо не перехопить її. Параметр Go `ContinueOnError` виконує решту
компенсацій і повідомляє про кожну невдачу. Дайте activity компенсацій щедру
політику повторних спроб і тримайте їх ідемпотентними, щоб повторна спроба
або replay після перезапуску worker були безпечними.

## Прямі кроки з невизначеним результатом {#uncertain-forward-outcomes}

Помічники реєструють компенсацію після того, як її прямий крок повертається.
Прямий крок може спричинити
ефект в іншій системі й водночас завершитися невдачею з погляду workflow,
наприклад коли він перевищує тайм-аут уже після того, як постачальник
зафіксував зміну, або коли його остання спроба загубилася. Такий крок не
реєструє компенсації, тож saga його не скасовує.

Обробляйте цей випадок на межі activity:

- дайте кожній прямій activity стабільний ключ ідемпотентності, наприклад
  [логічний ідентифікатор виконання activity](../constraints/execution-guarantees.md#default-idempotency-surfaces)
  або бізнес-ключ, щоб повторні спроби не повторювали ефекту;
- коли прямий крок завершується невдачею після того, як міг спричинити
  ефект, перехопіть невдачу й викличте activity, яка шукає ефект за цим
  ключем і скасовує його, якщо він існує, перш ніж компенсувати попередні
  кроки.

## Компенсація до дедлайну {#deadline-driven-compensation}

Тайм-аут workflow закриває запуск, не відновлюючи код workflow, тож saga не
виконується, коли Server застосовує дедлайн. Коли бізнес-дедлайн має
скасувати виконану роботу, контролюйте його натомість у коді workflow:
чекайте за допомогою timer або [очікування умови](./condition-waits.md) з
тайм-аутом, коротшим за тайм-аут workflow, виконайте компенсацію, коли він
мине, і поверніть бізнес-результат, наприклад `expired`. Залиште тайм-аут
workflow останнім запобіжником, з достатнім часом для activity компенсацій
та їхніх повторних спроб.

Запуск, що стартував із [резервом часу на очищення за дедлайном](./timeouts.md#timeout-cleanup),
натомість отримує переривання на кшталт скасування, коли минає його робочий
дедлайн, і може виконати компенсацію за час, що залишився.

## Компенсація після закриття запуску {#compensation-after-the-run-closes}

Saga компенсує лише всередині запуску, який її зареєстрував. Ні Server, ні
SDK не зберігають зобов'язань компенсації після завершення запуску, тож
запит на скасування роботи, що надходить пізніше, наприклад замовлення,
скасоване через кілька днів після завершення workflow його доставки,
потребує власного workflow:

1. Нехай прямий workflow повертає те, що знадобиться пізнішій компенсації,
   наприклад ідентифікатори резервування та списання.
2. Стартуйте компенсувальний workflow, коли надходить запит, з
   ідентифікатором workflow, похідним від бізнес-ключа, наприклад
   `refund-order-1042`, щоб повторний запит відхилявся як дублікат, а не
   компенсував двічі. Див.
   [Ідентифікатори workflow](../defining-workflows/starting-workflows.md#instance-ids-and-run-ids).
3. У цьому workflow виконайте activity компенсацій у зворотному порядку,
   кожну ідемпотентну й прив'язану до бізнес-ідентифікатора.

Скасування, яке може надійти, поки прямий workflow ще виконується, можна
спершу надіслати як [запит на скасування](./cancel-and-terminate.md#request-cancellation);
якщо запуск уже закрився, натомість стартуйте компенсувальний workflow.
