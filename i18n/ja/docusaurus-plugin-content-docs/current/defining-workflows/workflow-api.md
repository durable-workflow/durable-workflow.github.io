---
sidebar_position: 6
title: ワークフロー API
sidebar_label: ワークフロー API
description: ワークフローコードから呼び出せる永続操作、それらが記録する Server のコマンド、Go、PHP、Python、Rust、TypeScript でのそれぞれの名前を示す SDK 横断のリファレンスです。
tags:
  - reference
  - workflows
  - api
keywords:
  - ワークフロー API
  - ワークフローのコマンド
  - 永続ワークフロー SDK リファレンス
---

# ワークフロー API {#workflow-api}

このページでは、ワークフローコードから呼び出せる各永続操作を、それが記録する Server の
コマンドと、各 SDK での名前に対応付けます。各操作の動作については、それぞれの機能ページを
参照してください。

- ワークフローの形とリプレイモデルについては[ワークフロー](./workflows.md)。
- 副作用、リトライ、ルーティングについては[アクティビティ](./activities.md)。
- ワークフロー Worker の中での短いアクティビティの作業については
  [ローカルアクティビティ](../features/local-activities.md)。
- ワークフローに送るメッセージについては[シグナル](../features/signals.md)、
  [更新](../features/updates.md)、[クエリ](../features/queries.md)。
- 長時間にわたる制御フローについては[タイマー](../features/timers.md)、
  [条件待機](../features/condition-waits.md)、
  [Continue As New](../features/continue-as-new.md)。

完全なシグネチャは各 SDK ガイドにあります。
[Go](../polyglot/go.md)、[PHP](../polyglot/php.md)、
[Python](../polyglot/python.md)、[Rust](../polyglot/rust.md)、
[TypeScript](../polyglot/typescript.md)。

## Server が受け付けるもの {#what-the-server-accepts}

ワークフローコードが Server を直接呼び出すことはありません。永続呼び出しを行うと、SDK が
ワークフロータスクの完了にコマンドを追加し、Server がそのリスト全体を一つのトランザクションで
検証して記録します。各コマンドのフィールドについては
[コマンドの種類](../polyglot/worker-protocol.md#command-types)を参照してください。

| コマンド | 記録される効果 |
| --- | --- |
| `schedule_activity` | キュー、リトライポリシー、タイムアウトを指定してアクティビティタスクをスケジュールします。 |
| `record_local_activity` | Worker がワークフロータスクの間に実行したアクティビティの結果を記録します。 |
| `start_timer` | 永続タイマーをスケジュールします。 |
| `start_child_workflow` | 独自のワークフロー ID を持つ子ワークフローの実行を開始します。 |
| `open_signal_wait`、`open_condition_wait` | 実行がシグナルまたは条件を待っていることを、省略可能なタイムアウトとともに記録します。 |
| `signal_external_workflow` | 別のワークフローにシグナルを送ります。 |
| `record_side_effect` | ワークフローコードが一度だけ計算した値を記録します。 |
| `record_version_marker` | バージョニングまたはパッチの判断を記録します。 |
| `upsert_memo`、`upsert_search_attributes` | 実行のメモ、またはインデックス付きの検索属性を更新します。 |
| `complete_update`、`fail_update` | 受け付けた更新を、結果または失敗で閉じます。 |
| `complete_workflow`、`fail_workflow`、`continue_as_new` | 実行を閉じます。一つの完了に含められるのは、これらのうち最大一つです。 |

コマンドの種類が未知である場合（`422`、`unsupported_workflow_command`）、コマンドが不正で
ある場合（`422` と不正なフィールド）、またはコマンドが
[構造上の制限](../constraints/structural-limits.md)を超える場合、Server は完了全体を拒否し、
そのどれも記録しません。

## SDK ごとの永続操作 {#durable-operations-by-sdk}

<span id="durable-command-surface"></span>

| 操作 | Go | PHP | Python | Rust | TypeScript |
| --- | --- | --- | --- | --- | --- |
| アクティビティを呼び出す | `workflow.CallActivity`、`workflow.CallActivityWithOptions` | `$context->activity()` | `ctx.schedule_activity()` | `ctx.activity()`、`ctx.activity_with_options()`、`ctx.activity_typed()` | `ctx.activity()` |
| ローカルアクティビティを実行する | `workflow.CallLocalActivity` | `$context->localActivity()` | `ctx.local_activity()` | `ctx.local_activity()` | `ctx.localActivity()` |
| 子ワークフローを開始する | `workflow.CallChildWorkflow` | `$context->childWorkflow()` | `ctx.start_child_workflow()` | `ctx.start_child_workflow()` | `ctx.child()` |
| 時間の経過を待つ | `workflow.Sleep` | `$context->sleep()` | `ctx.sleep()`、`ctx.start_timer()` | `ctx.sleep()`、`ctx.start_timer()` | `ctx.sleep()` |
| 条件を待つ | `workflow.AwaitCondition` | `$context->waitCondition()` | `ctx.wait_condition()` | `ctx.wait_condition()` | `ctx.condition()` |
| シグナルを受け取る | `workflow.AwaitSignal`、`worker.RegisterSignal` | `#[Signal]` メソッド、`$context->signals()` | `@workflow.signal` メソッド | `ctx.next_signal()`、`ctx.signals()` | `ctx.waitForSignal()`、`ctx.setSignalHandler()` |
| クエリに応答する | `worker.RegisterQuery` | `#[Query]` メソッド | `@workflow.query` メソッド | `Worker::register_query` | `ctx.setQueryHandler()` |
| 更新を処理する | `worker.RegisterUpdate`、`worker.RegisterUpdateValidator` | `#[Update]` と `#[UpdateValidator]` のメソッド | `@workflow.update` と `@workflow.update_validator` のメソッド | `Worker::register_update`、`Worker::register_update_validator` | `ctx.setUpdateHandler()` |
| 別のワークフローにシグナルを送る | `workflow.SignalExternalWorkflow` | `$context->signalExternalWorkflow()` | `ctx.signal_external_workflow()` | `ctx.signal_external_workflow()` | `ctx.signalExternalWorkflow()` |
| 分岐を並行して実行する | `workflow.Parallel`、`workflow.All` | `$context->all()`、`$context->parallel()` | `ctx.parallel()` | `ctx.parallel()`、`ctx.join()` | `ctx.all()`、`ctx.allSettled()` |
| 最初に終わったものを採用する | `workflow.Select` | `$context->select()` | `ctx.select()` | `ctx.select()`、`ctx.select_keyed()` | `ctx.race()`、`ctx.any()` |
| 副作用を記録する | `workflow.SideEffect` | `$context->sideEffect()` | `ctx.side_effect()` | `ctx.side_effect()` | `ctx.sideEffect()` |
| リプレイ安全なランダム値 | `workflow.RandomInt64`、`workflow.RandomUUID` | `$context->sideEffect()` | `ctx.random()`、`ctx.uuid4()`、`ctx.uuid7()` | `ctx.uuid_v4()` | `ctx.sideEffect()` |
| リプレイ安全な時刻 | `ctx.Now()` | `$context->replayNow()` | `ctx.replay_now()` | `ctx.replay_now()` | `ctx.now()` |
| コードの変更をバージョン管理する | `workflow.Patched`、`workflow.DeprecatePatch` | `$context->getVersion()`、`$context->patched()`、`$context->deprecatePatch()` | `ctx.get_version()`、`ctx.patched()`、`ctx.deprecate_patch()` | `ctx.get_version()`、`ctx.patched()`、`ctx.deprecate_patch()` | `ctx.getVersion()`、`ctx.patched()` |
| メモを更新する | `workflow.UpsertMemo` | `$context->upsertMemo()` | `ctx.upsert_memo()` | `ctx.upsert_memo()` | `ctx.upsertMemo()` |
| 検索属性を更新する | `workflow.UpsertSearchAttributes` | `$context->upsertSearchAttributes()` | `ctx.upsert_search_attributes()` | `ctx.upsert_search_attributes()` | `ctx.upsertSearchAttributes()` |
| Continue as new | `workflow.ContinueAsNew` | `$context->continueAsNew()` | `ctx.continue_as_new()` | `ctx.continue_as_new()` | `ctx.continueAsNew()` |
| ワークフロー ID と実行 ID を読み取る | `ctx.WorkflowID()`、`ctx.RunID()` | `$context->workflowId`、`$context->runId` | `ctx.workflow_id`、`ctx.run_id` | `ctx.workflow_identity()` | `ctx.workflowId`、`ctx.runId` |
| リプレイ時に重複せずにログを出す | `ctx.Logger()` | `$context->logger()` | `ctx.logger` | `ctx.logger()` | `ctx.logger` |
| saga で補償する | `workflow.NewSaga` | `$context->saga()` | `ctx.saga()` | `ctx.saga()` | `ctx.saga()` |

ワークフロー関数から戻ると `complete_workflow` が記録され、捕捉されない失敗は
`fail_workflow` を記録します。キャンセルスコープ、ワークフローストリーム、サービス操作は
それぞれのページで説明しています。
[キャンセル](../features/cancel-and-terminate.md)、
[ワークフローストリーム](../polyglot/workflow-streams.md)、
[サービス操作](../polyglot/service-operations.md)。

SDK ごとの違いは、[各 SDK が対応する機能](/docs/capabilities/)に示しています。
