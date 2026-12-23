---
sidebar_position: 4
title: Python SDK
description: Встановіть Python SDK, запустіть і протестуйте worker та дізнайтеся, чим він відрізняється від інших мов.
tags:
  - Python
  - SDK
  - workers
  - polyglot
keywords:
  - sample-app
  - Python SDK
  - durable_workflow Client
  - worker Python
  - асинхронний клієнт workflow
---

# Python SDK {#python-sdk}

Якщо ви тільки починаєте, спершу пройдіть [швидкий
старт](/docs/quickstart/#choose-one-language) і [ваш другий
workflow](/docs/second-workflow/), обидва на Python. На цій сторінці наведено
повний worker для справжнього сервісу й описано, що в Python інакше. Повний
посібник і всі класи містить [документація Python
SDK](https://python.durable-workflow.com/).

## Встановлення {#install}

```bash
python3 -m venv .venv
. .venv/bin/activate
pip install %%artifact.pythonPackagePin%%
```

SDK потребує Python 3.10 або новішого. Без віртуального середовища `pip`
відмовляється встановлювати пакети в сучасних Debian та Ubuntu. Там вам,
можливо, спершу знадобиться `sudo apt install python3-venv`.

## Підключення й запуск worker {#worker}

`Client.from_env()` читає адресу, токен і namespace зі [спільних для всіх SDK
змінних середовища](./sdk-environment.md):

```python title="orders.py"
import asyncio
import sys

from durable_workflow import ActivityRetryPolicy, Client, Worker, activity, workflow


@workflow.defn(name="orders.process")
class ProcessOrder:
    def run(self, ctx, order):
        return (
            yield ctx.schedule_activity(
                "orders.ship",
                [order],
                start_to_close_timeout=30,
                retry_policy=ActivityRetryPolicy(max_attempts=5, backoff_seconds=[2]),
            )
        )


@activity.defn(name="orders.ship")
def ship(order):
    return f"label for {order['order_id']}"


async def main():
    async with Client.from_env() as client:
        if sys.argv[1:] == ["start"]:
            handle = await client.start_workflow(
                workflow_type="orders.process",
                workflow_id="order-1042",
                task_queue="orders",
                input=[{"order_id": "order-1042"}],
            )
            print(await client.get_result(handle))
            return

        worker = Worker(
            client,
            task_queue="orders",
            workflows=[ProcessOrder],
            activities=[ship],
        )
        await worker.run()


if __name__ == "__main__":
    asyncio.run(main())
```

`python orders.py` запускає worker, а `python orders.py start` запускає
замовлення й чекає на його результат.

- **Назви:** значення мають саме `orders.process` і `orders.ship`. Клас і
  функцію Python можна перейменувати, а worker іншою мовою може використовувати
  ті самі назви.
- **Скільки виконується одночасно:** типово десять завдань workflow і десять
  activity.
- **Зупинка:** після SIGTERM або Ctrl+C worker не бере нових завдань і дає
  поточним 30 секунд на завершення. Дайте контейнеру трохи більше часу, перш ніж
  його буде примусово зупинено.

## Тестування {#testing}

`WorkflowEnvironment` виконує workflow у самому тесті, без Server. Таймери не
чекають:

```python title="test_orders.py"
from durable_workflow.testing import WorkflowEnvironment

from orders import ProcessOrder, ship


def test_ships_the_order():
    env = WorkflowEnvironment()
    env.register_activity("orders.ship", ship)
    assert env.execute_workflow(ProcessOrder, {"order_id": "order-1"}) == "label for order-1"
```

Запустіть тест:

```bash
pip install pytest
python -m pytest test_orders.py
```

## Що в Python інакше {#differences}

### `yield` перед кожним кроком {#yield}

`run` є звичайним методом із `def`, а не `async def`. Ставте `yield` перед
кожним кроком, зокрема перед `ctx.sleep(…)` і `ctx.patched(…)`. Якщо десь його
забути, workflow не просувається далі, а помилка називає рядок. Але якщо в
`run` немає жодного `yield`, workflow завершується, не виконавши своїх кроків, і
помилки ви не побачите. Activity можна
оголошувати через `def` або `async def`.

### Код, що витримує replay {#replay-safe-code}

Після перезапуску worker виконує ваш workflow знову від початку, із записаними
результатами. При цьому він має пройти ті самі кроки в тому самому порядку. У
workflow пишіть:

| Замість | Це |
| --- | --- |
| `datetime.now()`, `time.time()` | `ctx.replay_now()` |
| `random`, `uuid.uuid4()` | `ctx.random()`, `ctx.uuid4()` |
| `time.sleep()`, `asyncio.sleep()` | `yield ctx.sleep(…)` |
| `asyncio.gather()` | `yield ctx.parallel([…])` |
| `asyncio.wait()` для першого результату | `yield ctx.select(…)` |
| цикл по `set`, який запускає кроки | `sorted(…)` |
| HTTP, файли, база даних | activity |

Перш ніж змінювати кроки workflow, який має відкриті запуски, прочитайте [Зміна
workflow, поки запуски відкриті](../features/versioning.md).

### Activity, які блокують {#blocking-code}

Activity з `def` виконується у власному потоці, тож може використовувати
бібліотеки, що блокують потік. В activity з `async def` блокувальний виклик
зупиняє весь worker, а також його heartbeat.

### Скасування не є `Exception` {#cancellation}

`except Exception` не перехоплює `WorkflowCancelled` і `ActivityCancelled`, так
само як і `asyncio.CancelledError`. Щоб прибрати за собою, перехопіть їх за
назвою та викиньте знову.

### Код без `asyncio` {#sync-client}

У Django, Flask або скрипті запускайте workflow і надсилайте signal через
`durable_workflow.sync.Client`. Його методи не потребують `await`.
[Приклад](https://python.durable-workflow.com/guides/client/#without-async)

## Більше в документації Python SDK {#more}

| Ви хочете дізнатися | Сторінка |
| --- | --- |
| Про кілька кроків одночасно, перший із двох кроків і дочірні workflow | [Workflows](https://python.durable-workflow.com/guides/workflows/) |
| Про повторні спроби, дедлайни, heartbeat і ключ, що не дає зробити щось двічі | [Activities](https://python.durable-workflow.com/guides/activities/) |
| Про signal, query та update | [Messages](https://python.durable-workflow.com/guides/messages/) |
| Як прибрати за собою, коли запуск скасовано | [Cancellation](https://python.durable-workflow.com/guides/cancellation/) |
| Про власні типи помилок і те, що отримує клієнт | [Errors](https://python.durable-workflow.com/guides/errors/) |
| Як створювати й знаходити запуски, а також про розклади й namespace | [Client](https://python.durable-workflow.com/guides/client/) |
| Про власні типи, великі значення й шифрування | [Values](https://python.durable-workflow.com/guides/values/) |
| Про налаштування worker і перевірки стану | [Workers](https://python.durable-workflow.com/guides/workers/) |
| Як тестувати signal та обмеження часу й виконувати replay записаних запусків | [Testing](https://python.durable-workflow.com/guides/testing/) |
| Про журнали, метрики й трасування | [Observing](https://python.durable-workflow.com/guides/observing/) |

Те, що працює однаково в кожній мові, як-от signal, таймери й дочірні workflow,
описано в розділі [Створення workflow](../defining-workflows/workflows.md), з
прикладами на Python.

## Спробуйте Sample App {#try-the-sample-app}

[`python-django`](https://github.com/durable-workflow/sample-app/tree/main/apps/python-django)
є проєктом Django. У клоні Sample App:

```bash
scripts/dev python-django
```
