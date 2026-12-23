---
sidebar_position: 4
title: Python SDK
description: Python SDK をインストールして Worker を実行し、テストする方法と、ほかの言語との違いを説明します。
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
  - 非同期ワークフロークライアント
---

# Python SDK {#python-sdk}

初めての場合は、先に[クイックスタート](/docs/quickstart/#choose-one-language)と [2 つ目のワークフロー](/docs/second-workflow/)を Python で進めてください。このページでは、実際のサービスで使える Worker の完全な例と、Python で異なる点を説明します。ガイド全体とすべてのクラスは [Python SDK ドキュメント](https://python.durable-workflow.com/)にあります。

## インストール {#install}

```bash
python3 -m venv .venv
. .venv/bin/activate
pip install %%artifact.pythonPackagePin%%
```

この SDK には Python 3.10 以降が必要です。現在の Debian と Ubuntu では、仮想環境を使わないと `pip` がインストールを拒否します。これらの環境では、先に `sudo apt install python3-venv` が必要な場合があります。

## 接続して Worker を実行する {#worker}

`Client.from_env()` は、[すべての SDK で共通の環境変数](./sdk-environment.md)からアドレス、トークン、名前空間を読み取ります。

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

`python orders.py` で Worker が起動します。`python orders.py start` は注文を開始し、その結果を待ちます。

- **名前：** 識別に使われるのは `orders.process` と `orders.ship` です。Python のクラス名と関数名は変更でき、別の言語の Worker も同じ名前を使えます。
- **同時に実行される数：** 既定では、ワークフロータスクが 10 個、アクティビティが 10 個です。
- **停止：** SIGTERM または Ctrl+C を受けると、Worker は新しいタスクの受け付けをやめ、実行中のタスクが終わるまで 30 秒間待ちます。コンテナが強制終了されるまでの時間は、これより少し長くしてください。

## テストする {#testing}

`WorkflowEnvironment` は、Server を使わず、テストの中でワークフローを実行します。タイマーの待ち時間はありません。

```python title="test_orders.py"
from durable_workflow.testing import WorkflowEnvironment

from orders import ProcessOrder, ship


def test_ships_the_order():
    env = WorkflowEnvironment()
    env.register_activity("orders.ship", ship)
    assert env.execute_workflow(ProcessOrder, {"order_id": "order-1"}) == "label for order-1"
```

次のように実行します。

```bash
pip install pytest
python -m pytest test_orders.py
```

## Python で異なる点 {#differences}

### すべてのステップの前に `yield` {#yield}

`run` は `async def` ではなく、`def` で書く通常のメソッドです。すべてのステップの前に `yield` を付けます。`ctx.sleep(…)` と `ctx.patched(…)` の前にも必要です。付け忘れるとワークフローは先に進まず、エラーにその行が示されます。ただし、`run` に `yield` が 1 つもないと、ワークフローはステップを実行せずに完了し、エラーも表示されません。アクティビティは `def` でも `async def` でも書けます。

### リプレイできるコード {#replay-safe-code}

再起動すると、Worker は記録済みの結果を使って、ワークフローを最初からもう一度実行します。このとき、同じステップを同じ順序でたどる必要があります。ワークフローの中では、次のように書きます。

| これの代わりに | これを使う |
| --- | --- |
| `datetime.now()`, `time.time()` | `ctx.replay_now()` |
| `random`, `uuid.uuid4()` | `ctx.random()`, `ctx.uuid4()` |
| `time.sleep()`, `asyncio.sleep()` | `yield ctx.sleep(…)` |
| `asyncio.gather()` | `yield ctx.parallel([…])` |
| 最初の結果を待つ `asyncio.wait()` | `yield ctx.select(…)` |
| ステップを開始する `set` のループ | `sorted(…)` |
| HTTP、ファイル、データベース | アクティビティ |

開いている実行があるワークフローのステップを変更する前に、[実行が開いている間にワークフローを変更する](../features/versioning.md)を読んでください。

### ブロックするアクティビティ {#blocking-code}

`def` で書いたアクティビティは専用のスレッドで動くため、ブロックするライブラリを使えます。`async def` のアクティビティでは、ブロックする呼び出しがあると Worker 全体が止まり、ハートビートも止まります。

### キャンセルは `Exception` ではない {#cancellation}

`WorkflowCancelled` と `ActivityCancelled` は、`asyncio.CancelledError` と同じように `except Exception` では捕捉されません。後始末をするには、例外名を指定して捕捉し、もう一度送出してください。

### `asyncio` を使わないコード {#sync-client}

Django、Flask、スクリプトでは、`durable_workflow.sync.Client` を使ってワークフローを開始し、シグナルを送ります。このクライアントのメソッドに `await` は不要です。[例](https://python.durable-workflow.com/guides/client/#without-async)

## Python SDK ドキュメントで詳しく知る {#more}

| 知りたいこと | ページ |
| --- | --- |
| 複数のステップの同時実行、2 つのステップのうち先に終わるもの、子ワークフロー | [Workflows](https://python.durable-workflow.com/guides/workflows/) |
| リトライ、期限、ハートビート、同じ処理の二重実行を防ぐキー | [Activities](https://python.durable-workflow.com/guides/activities/) |
| シグナル、クエリ、更新 | [Messages](https://python.durable-workflow.com/guides/messages/) |
| 実行がキャンセルされたときの後始末 | [Cancellation](https://python.durable-workflow.com/guides/cancellation/) |
| 独自のエラー型と、クライアントが受け取る内容 | [Errors](https://python.durable-workflow.com/guides/errors/) |
| 実行の開始と検索、スケジュール、名前空間 | [Client](https://python.durable-workflow.com/guides/client/) |
| 独自の型、大きな値、暗号化 | [Values](https://python.durable-workflow.com/guides/values/) |
| Worker の設定とヘルスチェック | [Workers](https://python.durable-workflow.com/guides/workers/) |
| シグナルと制限時間のテスト、記録された実行のリプレイ | [Testing](https://python.durable-workflow.com/guides/testing/) |
| ログ、メトリクス、トレース | [Observing](https://python.durable-workflow.com/guides/observing/) |

シグナル、タイマー、子ワークフローなど、どの言語でも同じように動く機能は、[ワークフローの作成](../defining-workflows/workflows.md)で Python の例とともに説明しています。

## Sample App を試す {#try-the-sample-app}

[`python-django`](https://github.com/durable-workflow/sample-app/tree/main/apps/python-django) は Django のプロジェクトです。Sample App をクローンしたディレクトリで、次を実行します。

```bash
scripts/dev python-django
```
