---
sidebar_position: 6
title: Допуск черги завдань
description: Налаштування слотів worker, серверних бюджетів черг і зворотного тиску завдань query для окремого Server.
tags:
  - admission
  - operations
  - task-queues
  - bounded-growth
keywords:
  - допуск черги завдань
  - бюджет диспетчеризації
  - ліміти черги
  - обмежені черги worker
---

# Допуск черги завдань {#task-queue-admission}

Допуск черг не дозволяє одній черзі, орендарю або зовнішній залежності
вичерпати весь набір worker. Durable Workflow надає контроль трьох рівнів:

- реєстрації worker оголошують локальні слоти workflow та activity;
- завдання query мають обмежену чергу очікування, щоб синхронне читання
  швидко відмовляло замість необмеженого зростання.

Допуск працює поверх контракту matching.
[Зіставлення й диспетчеризація завдань](/docs/polyglot/task-matching-dispatch)
описує виявлення й оренду готової роботи до рішення цих бюджетів
про допуск наступного завдання.

## Як застосовується бюджет {#how-the-budget-is-applied}

Опитування workflow та activity починається з worker, зареєстрованих
для простору імен і черги завдань. Кожен оголошує
`max_concurrent_workflow_tasks` і `max_concurrent_activity_tasks`.
Server підсумовує активні незастарілі worker для обчислення
зареєстрованої кількості слотів черги.

## Навантаження повторів і бюджети downstream {#retry-load-and-downstream-budgets}

**Перші спроби й повтори враховуються однаково** в dispatch-лімітах queue, namespace і budget group. Ліміт охоплює успішно отримані спроби activity-task різних workflow, а не лише повтори. Заповнений ліміт залишає роботу чекати, сам по собі не провалюючи activity. Годинники schedule-to-start, schedule-to-close та строки workflow продовжують іти, тому очікування може вичерпати таймаут.

Поєднуйте Server-ліміт з обмеженими спробами й backoff activity. Приклад Python SDK 2.9.0 передбачає, що застосунок надає асинхронний спільний breaker і платіжний клієнт через `myapp.payments`; обмежте I/O й використовуйте стабільну ідемпотентність у клієнті. Зареєструйте `charge` на worker черги `payments` у `production`, а `PaymentWorkflow` — на його workflow worker:

```python
from durable_workflow import NonRetryableError, activity, workflow
from myapp.payments import breaker, payment_api

@activity.defn(name="payments.charge")
async def charge(order):
    if await breaker.is_open("payment-api"):
        raise NonRetryableError("payment-api breaker is open")
    return await payment_api.charge(order, idempotency_key=order["id"])

@workflow.defn(name="payments.order")
class PaymentWorkflow:
    def run(self, ctx, order):
        return (yield ctx.schedule_activity(
            "payments.charge", [order], queue="payments",
            retry_policy={"max_attempts": 3, "backoff_seconds": [2, 5]},
            start_to_close_timeout=10,
            schedule_to_start_timeout=30,
            schedule_to_close_timeout=90,
        ))
```

Відкритий breaker застосунку піднімає `NonRetryableError` до платежу; звичайні повторювані помилки можуть використати максимум три спроби із заданим backoff. Початкові таймаути можуть сплинути раніше. Workflow може перехопити остаточну помилку activity за бізнес-потреби; неперехоплена остаточна помилка може закрити workflow. Загальний строк workflow задавайте окремо.

## Реєстрація слотів worker {#worker-slot-registration}

Щоб виділити незалежні ресурси процесів для Python-обробників workflow та
activity, використовуйте
[приклад окремих worker](https://python.durable-workflow.com/guides/separate-workers/)
англійською мовою. Розділяйте ролі списками зареєстрованих обробників. Обидва
значення паралельності мають залишатися додатними. Серверні ліміти обмежують
сукупне навантаження всіх процесів.

Worker Python надають локальні семафори через `Worker(...)` і
надсилають ті самі значення під час реєстрації:

```python
worker = Worker(
    client,
    task_queue="payments",
    workflows=[PaymentWorkflow],
    activities=[charge_card, send_receipt],
    max_concurrent_workflow_tasks=8,
    max_concurrent_activity_tasks=12,
)
```

Власні worker HTTP надсилають поля слотів до `POST /api/worker/register`:

```json
{
  "worker_id": "payments-python-1",
  "task_queue": "payments",
  "runtime": "python",
  "supported_workflow_types": ["payments.PaymentWorkflow"],
  "supported_activity_types": ["payments.charge_card", "payments.send_receipt"],
  "max_concurrent_workflow_tasks": 8,
  "max_concurrent_activity_tasks": 12
}
```

## Перегляд допуску {#inspect-admission}

Під час діагностики використовуйте CLI:

```bash
dw task-queue:list
dw task-queue:describe payments
dw task-queue:describe payments --json | jq '.admission'
```

Server надає ті самі дані через:

- `GET /api/task-queues`
- `GET /api/task-queues/{name}`

Payload допуску має три розділи:

```json
{
  "workflow_tasks": {
    "status": "accepting",
    "active_worker_count": 3,
    "configured_slot_count": 24,
    "leased_count": 8,
    "ready_count": 0,
    "available_slot_count": 16,
    "budget_source": "worker_registration.max_concurrent_workflow_tasks"
  },
  "activity_tasks": {
    "status": "saturated",
    "active_worker_count": 3,
    "configured_slot_count": 36,
    "leased_count": 36,
    "ready_count": 5,
    "available_slot_count": 0,
    "budget_source": "worker_registration.max_concurrent_activity_tasks"
  },
  "query_tasks": {
    "status": "accepting",
    "max_pending_per_queue": 16,
    "approximate_pending_count": 7,
    "remaining_pending_capacity": 9,
    "lock_supported": true,
    "budget_source": "server.query_tasks.max_pending_per_queue"
  }
}
```

## Довідник статусів {#status-reference}

| Розділ | Статус | Значення |
|---------|--------|---------|
| Workflow/activity | `accepting` | Активні worker мають вільні слоти, жоден серверний ліміт не вичерпаний. |
| Workflow/activity | `saturated` | Усі зареєстровані слоти worker орендовані, навіть без серверного ліміту. |
| Workflow/activity | `no_slots` | Активні worker зареєстрували нуль слотів цього виду завдання. |
| Workflow/activity | `no_active_workers` | Жоден активний незастарілий worker не опитує чергу. |
| Query | `accepting` | Черга незавершених завдань query має вільну місткість. |
| Query | `full` | Завдання query досягли `DW_QUERY_TASK_MAX_PENDING_PER_QUEUE`. Нові query повертають HTTP `429`. |

## Підхід до налаштування {#tuning-pattern}

1. Почніть зі слотів worker відповідно до процесу: кількість завдань
   workflow з навантаженням CPU зазвичай нижча за activity з інтенсивним I/O.
7. Переглядайте `dw task-queue:describe <queue>` під навантаженням.
   `saturated` означає потребу додаткової місткості worker або меншого
   fan-out workflow. `throttled` означає дію ліміту активних оренд чи
   частоти. `no_active_workers` означає відсутність здорового poller черги.

## Пов’язані посібники {#related-guides}

- [Server](/docs/polyglot/server)
- [CLI](/docs/polyglot/cli)
- [Python SDK](/docs/polyglot/python)
- [Протокол worker](/docs/polyglot/worker-protocol)
