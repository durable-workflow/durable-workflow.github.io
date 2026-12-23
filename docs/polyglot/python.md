---
sidebar_position: 4
title: Python SDK
description: Install the Python SDK, run and test a worker, and see what's different from the other languages.
tags:
  - Python
  - SDK
  - workers
  - polyglot
keywords:
  - sample-app
  - Python SDK
  - durable_workflow Client
  - Python worker
  - async workflow client
---

# Python SDK

If you're new, do the [Quickstart](/docs/quickstart/#choose-one-language) and
[Your second workflow](/docs/second-workflow/) first, both in Python. This page has a complete worker for a
real service, and what's different in Python. The
[Python SDK documentation](https://python.durable-workflow.com/) has the full guide and every class.

## Install {#install}

```bash
python3 -m venv .venv
. .venv/bin/activate
pip install %%artifact.pythonPackagePin%%
```

The SDK needs Python 3.10 or newer. Without the virtual environment, `pip` refuses to install on current Debian
and Ubuntu, where you may first need `sudo apt install python3-venv`.

## Connect, and run a worker {#worker}

`Client.from_env()` reads the address, the token and the namespace from the
[environment variables that every SDK uses](./sdk-environment.md):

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

`python orders.py` starts the worker, `python orders.py start` starts an order and waits for its result.

- **Names:** `orders.process` and `orders.ship` are what counts. You can rename the Python class and function,
  and a worker in another language can use the same names.
- **How much runs at once:** ten workflow tasks and ten activities by default.
- **Stopping:** on SIGTERM or Ctrl+C, the worker takes no new tasks and gives the running ones 30 seconds to
  finish. Give your container a little longer before it is killed.

## Test it {#testing}

`WorkflowEnvironment` runs the workflow in the test itself, without a Server. Timers don't wait:

```python title="test_orders.py"
from durable_workflow.testing import WorkflowEnvironment

from orders import ProcessOrder, ship


def test_ships_the_order():
    env = WorkflowEnvironment()
    env.register_activity("orders.ship", ship)
    assert env.execute_workflow(ProcessOrder, {"order_id": "order-1"}) == "label for order-1"
```

Run it:

```bash
pip install pytest
python -m pytest test_orders.py
```

## What's different in Python {#differences}

### `yield` before every step {#yield}

`run` is an ordinary method with `def`, not `async def`. Put `yield` before every step, also before
`ctx.sleep(…)` and `ctx.patched(…)`. If you forget one, the workflow doesn't go on, and the error names the
line. But if `run` has no `yield` at all, the workflow finishes without running its steps, and you see no error.
Activities can be `def` or `async def`.

### Code that can be replayed {#replay-safe-code}

After a restart, the worker runs your workflow again from the beginning, with the recorded results. It must
then take the same steps in the same order. In a workflow, write:

| Instead of | This |
| --- | --- |
| `datetime.now()`, `time.time()` | `ctx.replay_now()` |
| `random`, `uuid.uuid4()` | `ctx.random()`, `ctx.uuid4()` |
| `time.sleep()`, `asyncio.sleep()` | `yield ctx.sleep(…)` |
| `asyncio.gather()` | `yield ctx.parallel([…])` |
| `asyncio.wait()` for the first result | `yield ctx.select(…)` |
| a loop over a `set` that starts steps | `sorted(…)` |
| HTTP, files, a database | an activity |

Before you change the steps of a workflow that has open runs, read [Versioning](../features/versioning.md).

### Activities that block {#blocking-code}

An activity with `def` runs in a thread of its own, so it can use blocking libraries. In an `async def`
activity, a blocking call stops the whole worker, and its heartbeats too.

### Cancellation isn't an `Exception` {#cancellation}

`WorkflowCancelled` and `ActivityCancelled` pass through `except Exception`, as `asyncio.CancelledError` does. To
clean up, catch them by name and raise them again.

### Code without `asyncio` {#sync-client}

In Django, Flask or a script, start workflows and send signals with `durable_workflow.sync.Client`. Its methods need
no `await`. [Example](https://python.durable-workflow.com/guides/client/#without-async)

## More in the Python SDK documentation {#more}

| You want to know | Page |
| --- | --- |
| Several steps at once, the first of two steps, child workflows | [Workflows](https://python.durable-workflow.com/guides/workflows/) |
| Retries, deadlines, heartbeats, and a key that prevents doing the same thing twice | [Activities](https://python.durable-workflow.com/guides/activities/) |
| Signals, queries and updates | [Messages](https://python.durable-workflow.com/guides/messages/) |
| Clean up when a run is cancelled | [Cancellation](https://python.durable-workflow.com/guides/cancellation/) |
| Your own error types, and what a client gets | [Errors](https://python.durable-workflow.com/guides/errors/) |
| Start and find runs, schedules, namespaces | [Client](https://python.durable-workflow.com/guides/client/) |
| Your own types, large values, encryption | [Values](https://python.durable-workflow.com/guides/values/) |
| Settings of a worker, and health checks | [Workers](https://python.durable-workflow.com/guides/workers/) |
| Test signals and time limits, and replay recorded runs | [Testing](https://python.durable-workflow.com/guides/testing/) |
| Logs, metrics and traces | [Observing](https://python.durable-workflow.com/guides/observing/) |

What works the same in every language, such as signals, timers and child workflows, is under
[Building workflows](../defining-workflows/workflows.md), with Python examples.

## Try the Sample App

[`python-django`](https://github.com/durable-workflow/sample-app/tree/main/apps/python-django) is a Django
project. In a clone of the Sample App:

```bash
scripts/dev python-django
```
