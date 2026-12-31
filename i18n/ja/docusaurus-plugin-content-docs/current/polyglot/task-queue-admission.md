---
title: タスクキュー
description: タスクが Worker に届く仕組み、同時に実行する数の制限、タスクキューが待機しているときの対処を説明します。
tags:
  - task-queues
  - workers
  - operations
keywords:
  - タスクキュー
  - Worker のスロット
  - 同時実行数の上限
  - アクティブな Worker がない
---

# タスクキュー {#task-queue-admission}

タスクキューとは、`orders` のような名前です。ワークフローやアクティビティはキューに入り、Worker は起動時に指定されたキューからタスクを取り出します。キューを作成する必要はありません。誰かがその名前を使った時点で存在します。

二つ目が必要になる理由ができるまでは、一つのキューを使ってください。

- **別のプログラムや言語がアクティビティを実行する場合。** それぞれに専用のキューを割り当てます。
- **外部システムが少数の同時呼び出ししか受け付けない場合。** [後述](#retry-load-and-downstream-budgets)を参照してください。
- **ほかの作業の後ろで待たせてはならない作業がある場合。** たとえば夜間のインポートの後ろです。

顧客や環境を分ける場合は、代わりに[名前空間](./namespace-auth-workers.md)を使います。

## タスクが Worker に届く仕組み {#task-matching}

Worker は、自分のキューのタスクを Server に求めます。Server は、その Worker が実行できるタスクを一つ渡します。ワークフローまたはアクティビティの型がその Worker に登録されていて、[ビルド ID](./worker-build-id-rollout.md) が合っている必要があります。Worker はタスクを一定時間だけ保持し、作業中はその時間を延長します。

Worker が落ちると、その時間が切れます。ワークフロータスクは別の Worker に渡ります。アクティビティは、[リトライポリシー](../defining-workflows/activities.md#options)で許された試行が残っていない場合を除き、もう一度試行されます。

## 同時に実行する数を制限する {#worker-slots}

各 Worker プロセスには、ワークフロータスク用とアクティビティ用のスロットが決まった数だけあります。すべて使用中のとき、タスクはキューで待ちます。

| SDK | ワークフロータスク | アクティビティ |
| --- | --- | --- |
| Go | `MaxConcurrentWorkflowTasks`, 10 | `MaxConcurrentActivityTasks`, 10 |
| PHP | 1 プロセスにつき同時に 1 タスクなので、プロセスを増やします | 同じ |
| Python | `max_concurrent_workflow_tasks`, 10 | `max_concurrent_activity_tasks`, 10 |
| Rust | `.max_concurrent_workflow_tasks()`, 10 | `.max_concurrent_activity_tasks()`, 10 |
| TypeScript | `maxConcurrentWorkflowTasks`, 4 | `maxConcurrentActivityTasks`, 8 |

プロセスを増やすとスロットも増えます。キューが超えてはならない上限がある場合は、二つの数を掛けて計算してください。

## 外部システムを保護する {#retry-load-and-downstream-budgets}

ある決済プロバイダーが、同時に 10 件までの呼び出しを許可しているとします。アクティビティを専用のキュー `payments` に入れ、そのキュー用に、スロットの合計が 10 になるように Worker を起動します。どのワークフローもこのキューを使えますが、全体で同時に 10 件を超えて呼び出すことはありません。

- **スロットが制限するのは同時呼び出しの数で、1 分あたりの呼び出し数ではありません。** そのためには、アクティビティの中でレートリミッターを使います。
- **待機は失敗ではありません。** ただし、アクティビティの開始までの制限時間と、アクティビティ全体の制限時間は進み続けます。
- **[ローカルアクティビティ](../features/local-activities.md)はこの制限を受けません。** ワークフローの Worker の中で動くためです。

外部システムが停止しているときは、そのアクティビティを保留し、後で再開します。

```bash
dw task-queue:pause-activities payments --reason='payment provider is down'
dw task-queue:resume-activities payments
```

## タスクが待っているとき {#status-reference}

```bash
dw task-queue:describe payments
```

| ステータス | 意味 | 対処 |
| --- | --- | --- |
| `accepting` | Worker に空きスロットがあります | それでもタスクが待っている場合は、その型を登録した Worker があるか確認します |
| `saturated` | すべてのスロットが使用中です | Worker を増やすか、スロットを増やします |
| `no_slots` | この種類のタスク用のスロットが Worker にありません | Worker の設定を確認します |
| `no_active_workers` | このキューのタスクを求める Worker がありません | Worker を起動し、キューの名前、名前空間、Server のアドレスを見比べます |
| `full` | 16 件の[クエリ](../features/queries.md)が開いています。それ以上は空きを待ち、時間内に空かなければ `query_task_queue_full` が返ります | クエリを減らすか、Worker を増やします |

`dw debug workflow <workflow-id>` は、開いているワークフローがどのキューとどの型を待っているかを示します。

## アクティビティを別のキューに移す {#recorded-activity-queues}

キューは、ステップがスケジュールされた時点で記録されます。そのため、コードの変更は新しいステップにだけ反映されます。すでに待っているステップのために、古いキューの Worker を残しておいてください。

1. 新しいキュー用の Worker を起動します。
2. 新しいキューを指定したワークフローコードをデプロイします。
3. `dw task-queue:retirement <old queue>` が、必要とするものはもうないと示すまで、古い Worker を残します。

早く止めすぎた場合は、古いキュー用の Worker をもう一度起動してください。ワークフローを修復しても、アクティビティは移動しません。
