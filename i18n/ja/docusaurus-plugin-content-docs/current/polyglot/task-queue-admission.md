---
sidebar_position: 6
title: タスクキューの受け入れ
description: スタンドアロン Server の Worker スロット、Server 側のキュー上限、クエリタスクのバックプレッシャーを調整します。
tags:
  - admission
  - operations
  - task-queues
  - bounded-growth
keywords:
  - タスクキューの受け入れ
  - ディスパッチ上限
  - キューの制限
  - 上限付き Worker キュー
---

# タスクキューの受け入れ {#task-queue-admission}

タスクキューの受け入れ制御は、1つのキュー、テナント、下流依存先によって Worker 群全体が消費されるのを防ぎます。Durable Workflow は3層で受け入れ制御を公開します。

- Worker 登録はローカルのワークフロー・アクティビティスロットを広告する
- クエリタスクは保留キューに上限を持ち、同期読み取りが無制限に増える代わりに早期に失敗する

受け入れ制御はマッチング契約の上に位置します。これらの上限が次のタスクを通してよいか判断する前に、実行可能な処理を検出してリースする仕組みは[タスクのマッチングとディスパッチ](/docs/polyglot/task-matching-dispatch)を参照してください。

## 上限の適用方法 {#how-the-budget-is-applied}

ワークフローとアクティビティのポーリングは、名前空間とタスクキューに現在登録されている Worker を起点にします。各 Worker は `max_concurrent_workflow_tasks` と `max_concurrent_activity_tasks` を広告します。Server は有効で古くなっていない Worker の値を合算し、キューの登録スロット容量を計算します。

## 再試行負荷と下流サービスの予算 {#retry-load-and-downstream-budgets}

**初回試行も再試行も**キュー、namespace、予算グループのディスパッチ上限に数えます。上限は複数のワークフローで正常に取得した activity task の試行を対象とし、再試行だけではありません。上限に達するとタスクは待ち、それ自体で activity は失敗しません。schedule-to-start、schedule-to-close、ワークフロー期限は進み続けるため、待機で設定済みタイムアウトを使い切る場合があります。

Server の上限を有限の試行回数と backoff に組み合わせます。この Python SDK 2.9.0 の例では、アプリが `myapp.payments` から非同期の共有ブレーカーと決済クライアントを提供します。そのクライアントでは I/O を制限し、安定した冪等キーを使ってください。`charge` を `production` の `payments` worker に、`PaymentWorkflow` を対応する workflow worker に登録します。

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

アプリのブレーカーが開いていれば決済前に `NonRetryableError` を送出します。通常の再試行可能な決済エラーは、設定した backoff で最大3回試行します。元のタイムアウトが3回より先に切れる場合もあります。業務上必要なら workflow が最終 activity エラーを捕捉し、未捕捉の最終エラーは workflow を閉じる場合があります。全体の workflow 期限は別に選びます。

## Worker スロットの登録 {#worker-slot-registration}

Python のワークフローハンドラーとアクティビティハンドラーに独立したプロセスリソースを与えるには、[Worker プロセスを分ける例](https://python.durable-workflow.com/guides/separate-workers/)を使います。登録するハンドラーのリストで役割を分けてください。両方の並行度を正の値に保ち、プロセス全体の合計を制限する必要がある場合は Server の上限を適用します。

Python Worker は `Worker(...)` でローカルセマフォを公開し、登録時に同じ値を送ります。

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

カスタム HTTP Worker では、スロットフィールドを `POST /api/worker/register` に送ります。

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

## 受け入れ状態の検査 {#inspect-admission}

デバッグ時には CLI を使います。

```bash
dw task-queue:list
dw task-queue:describe payments
dw task-queue:describe payments --json | jq '.admission'
```

Server は次の経路でも同じデータを公開します。

- `GET /api/task-queues`
- `GET /api/task-queues/{name}`

受け入れ状態のペイロードには3つのセクションがあります。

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

## ステータスリファレンス {#status-reference}

| セクション | ステータス | 意味 |
|---------|--------|---------|
| ワークフロー・アクティビティ | `accepting` | 有効な Worker に空きスロットがあり、Server の上限にも達していない。 |
| ワークフロー・アクティビティ | `saturated` | Server 上限の設定がなくても、登録した Worker スロットがすべてリース済み。 |
| ワークフロー・アクティビティ | `no_slots` | 有効な Worker がそのタスク種別に0スロットを登録した。 |
| ワークフロー・アクティビティ | `no_active_workers` | そのキューをポーリングする有効で古くなっていない Worker がいない。 |
| クエリ | `accepting` | 保留クエリタスクキューに残り容量がある。 |
| クエリ | `full` | 保留クエリタスクが `DW_QUERY_TASK_MAX_PENDING_PER_QUEUE` に達し、新しいクエリは HTTP `429` を返す。 |

## 調整の手順 {#tuning-pattern}

1. プロセスに見合う Worker スロット数から始めます。CPU 中心のワークフロータスクは、通常 I/O 中心のアクティビティタスクより少なくします。
7. 負荷中に `dw task-queue:describe <queue>` を検査します。`saturated` は Worker 容量の追加またはワークフローのファンアウト削減が必要なことを示します。`throttled` は有効リースまたはディスパッチレートの上限が機能していることを示します。`no_active_workers` はキューに健全なポーラーがいないことを示します。

## 関連ガイド {#related-guides}

- [Server](/docs/polyglot/server)
- [CLI](/docs/polyglot/cli)
- [Python SDK](/docs/polyglot/python)
- [Worker プロトコル](/docs/polyglot/worker-protocol)
