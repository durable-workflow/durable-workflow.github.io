---
sidebar_position: 4
title: Python SDK
description: 安装 Python SDK，运行并测试 Worker，并了解它与其他语言的不同之处。
tags:
  - Python
  - SDK
  - workers
  - polyglot
keywords:
  - sample-app
  - Python SDK
  - durable_workflow Client
  - Python Worker
  - 异步工作流客户端
---

# Python SDK {#python-sdk}

如果你是新手，请先用 Python 完成[快速入门](/docs/quickstart/#choose-one-language)和[你的第二个工作流](/docs/second-workflow/)。本页提供一个可用于实际服务的完整 Worker，并说明 Python 的不同之处。完整的指南以及所有类，请参阅 [Python SDK 文档](https://python.durable-workflow.com/)。

## 安装 {#install}

```bash
python3 -m venv .venv
. .venv/bin/activate
pip install %%artifact.pythonPackagePin%%
```

该 SDK 需要 Python 3.10 或更高版本。在当前的 Debian 和 Ubuntu 上，如果不使用虚拟环境，`pip` 会拒绝安装。在这些系统上，你可能需要先运行 `sudo apt install python3-venv`。

## 连接并运行 Worker {#worker}

`Client.from_env()` 从[所有 SDK 共用的环境变量](./sdk-environment.md)中读取地址、令牌和命名空间：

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

`python orders.py` 启动 Worker，`python orders.py start` 启动一个订单并等待其结果。

- **名称：** 起作用的是 `orders.process` 和 `orders.ship`。你可以重命名 Python 类和函数，用其他语言编写的 Worker 也可以使用相同的名称。
- **同时运行的数量：** 默认为十个工作流任务和十个活动。
- **停止：** 收到 SIGTERM 或 Ctrl+C 后，Worker 不再接收新任务，并给正在执行的任务 30 秒来完成。请为容器留出稍长一些的时间，再强制终止它。

## 测试 {#testing}

`WorkflowEnvironment` 直接在测试中运行工作流，不需要 Server。定时器不会等待：

```python title="test_orders.py"
from durable_workflow.testing import WorkflowEnvironment

from orders import ProcessOrder, ship


def test_ships_the_order():
    env = WorkflowEnvironment()
    env.register_activity("orders.ship", ship)
    assert env.execute_workflow(ProcessOrder, {"order_id": "order-1"}) == "label for order-1"
```

运行测试：

```bash
pip install pytest
python -m pytest test_orders.py
```

## Python 的不同之处 {#differences}

### 每个步骤前都要写 `yield` {#yield}

`run` 是用 `def` 定义的普通方法，而不是 `async def`。每个步骤前都要写 `yield`，`ctx.sleep(…)` 和 `ctx.patched(…)` 前也不例外。如果漏写，工作流就不会继续，错误会指出所在的行。但如果 `run` 中一个 `yield` 都没有，工作流会直接结束，不执行任何步骤，也不会报错。活动可以用 `def` 或 `async def` 定义。

### 可以重放的代码 {#replay-safe-code}

重启后，Worker 会使用已记录的结果，从头开始重新运行你的工作流。此时，它必须按相同的顺序执行相同的步骤。在工作流中，请这样写：

| 不要使用 | 请使用 |
| --- | --- |
| `datetime.now()`, `time.time()` | `ctx.replay_now()` |
| `random`, `uuid.uuid4()` | `ctx.random()`, `ctx.uuid4()` |
| `time.sleep()`, `asyncio.sleep()` | `yield ctx.sleep(…)` |
| `asyncio.gather()` | `yield ctx.parallel([…])` |
| 用 `asyncio.wait()` 等待第一个结果 | `yield ctx.select(…)` |
| 遍历 `set` 并启动步骤的循环 | `sorted(…)` |
| HTTP、文件、数据库 | 活动 |

如果工作流有未关闭的运行，在更改其步骤之前，请阅读[在运行未关闭时修改工作流](../features/versioning.md)。

### 会阻塞的活动 {#blocking-code}

用 `def` 定义的活动在自己的线程中运行，因此可以使用会阻塞的库。在 `async def` 活动中，阻塞调用会使整个 Worker 停下来，心跳也会停止。

### 取消不是 `Exception` {#cancellation}

与 `asyncio.CancelledError` 一样，`except Exception` 不会捕获 `WorkflowCancelled` 和 `ActivityCancelled`。要执行清理，请按名称捕获它们，然后重新抛出。

### 不使用 `asyncio` 的代码 {#sync-client}

在 Django、Flask 或脚本中，请使用 `durable_workflow.sync.Client` 启动工作流和发送信号。它的方法不需要 `await`。[示例](https://python.durable-workflow.com/guides/client/#without-async)

## Python SDK 文档中的更多内容 {#more}

| 你想了解 | 页面 |
| --- | --- |
| 同时执行多个步骤、两个步骤中先完成的一个、子工作流 | [Workflows](https://python.durable-workflow.com/guides/workflows/) |
| 重试、期限、心跳，以及防止重复执行的键 | [Activities](https://python.durable-workflow.com/guides/activities/) |
| 信号、查询和更新 | [Messages](https://python.durable-workflow.com/guides/messages/) |
| 如何在运行被取消时进行清理 | [Cancellation](https://python.durable-workflow.com/guides/cancellation/) |
| 自定义错误类型，以及客户端会收到什么 | [Errors](https://python.durable-workflow.com/guides/errors/) |
| 如何启动和查找运行，以及调度和命名空间 | [Client](https://python.durable-workflow.com/guides/client/) |
| 自定义类型、大型值、加密 | [Values](https://python.durable-workflow.com/guides/values/) |
| Worker 的设置和健康检查 | [Workers](https://python.durable-workflow.com/guides/workers/) |
| 如何测试信号和时间限制，以及重放已记录的运行 | [Testing](https://python.durable-workflow.com/guides/testing/) |
| 日志、指标和追踪 | [Observing](https://python.durable-workflow.com/guides/observing/) |

信号、定时器和子工作流等在各种语言中用法相同的功能，参见[编写工作流](../defining-workflows/workflows.md)，其中附有 Python 示例。

## 试用 Sample App {#try-the-sample-app}

[`python-django`](https://github.com/durable-workflow/sample-app/tree/main/apps/python-django) 是一个 Django 项目。在 Sample App 的克隆目录中运行：

```bash
scripts/dev python-django
```
