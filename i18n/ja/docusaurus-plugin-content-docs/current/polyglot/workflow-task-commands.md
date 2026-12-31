---
sidebar_position: 6
title: ワークフロータスクコマンド
description: Native Server でワークフロータスクを完了するときに Worker が送れるすべてのコマンドについて、各フィールド、その型、拒否、記録される履歴を説明します。
tags:
  - worker-protocol
  - external-workers
  - polyglot
keywords:
  - ワークフロータスクコマンド
  - Worker プロトコルのコマンドリファレンス
  - 並列グループのメタデータ
  - 選択メンバーのフィールド
---

# ワークフロータスクコマンド {#workflow-task-commands}

Worker は `POST /api/worker/workflow-tasks/{task_id}/complete` とコマンドのリストでワークフロータスクを完了します。このページでは、Native Server が受け入れるすべてのコマンドをフィールドごとに説明します。各コマンドが履歴に何を記録し、何を作成し、どのような場合に拒否されるかです。ポーリング、リース、完了の受領応答は [Worker プロトコル](./worker-protocol.md)のページで扱います。これらのコマンドが記録する各イベントは[履歴イベントリファレンス](./history-events.md)で説明しています。

稼働中の Server は、受け入れるコマンドを `server_capabilities.supported_workflow_task_commands` に列挙します。そのリストにあるコマンドだけを送ってください。

## Server が完了を読む方法 {#how-the-server-reads-a-completion}

Native Server は、何かを変更する前に完了全体を検査します。拒否された完了は何も記録せず、タスクは Worker にリースされたままです。Worker は `fail` ルートで失敗したタスクを報告します。

終わったローカルアクティビティは残るので、もう一度実行されることはありません。`409` または `422` がコマンドを拒否すると、Server はそれより前の、最後に終わったローカルアクティビティまでのコマンドを記録します。これでクレームは終わります。タスクはすぐにまた配られ、古いクレームのその後のリクエストは `409` になり、何も記録しません。

`422` が `commands` のフィールドだけを挙げている場合、何度繰り返しても有効になりません。そのとき Server は、拒否の文を付けて[実行をブロック状態にします](../monitoring.md#invalid-step)。次の試行までの間隔はだんだん長くなります。

1. **フィールドの規則。** Server は最上位のフィールドと、各コマンドのフィールドの型と範囲を検査します。失敗すると `422` と `reason: "validation_failed"`、およびフィールドをキーとする `errors` オブジェクト（たとえば `commands.0.delay_seconds`）を返します。整数フィールドは `"7"` のような数字の文字列も受け入れます。
2. **フィールドの範囲。** 別のコマンドに属するフィールドは `422` で拒否されます。たとえば `schedule_activity` の `timeout_seconds` や `start_timer` の `retry_policy` です。メッセージはそのフィールドを受け取るコマンドを示します。
3. **ペイロード。** 各ペイロードフィールドは、ほかのメンバーを持たない `{"codec": "avro", "blob": "<base64>"}` エンベロープとして、または注記がある場合は素の base64 blob として、完全な Avro 値を1つ保持する必要があります。`avro` 以外のコーデックは `422 unsupported_payload_codec` です。空の blob や大きすぎる blob（2 MiB 超）は `422 invalid_payload_envelope` です。大きなペイロードの代わりに、検証済みの[外部ペイロード参照](./server-api-reference.md#external-payload-reference-envelope)を使えます。
4. **各コマンド。** 未知の `type` は `422 unsupported_workflow_command` です。続いて各コマンドが、以下で説明する独自の検査を行います。コマンドが受け取らないメンバーは無視されます。ただし、各セクションで `422 unsupported_request_field` で拒否されると記載したメンバーは除きます。
5. **バッチ。** 終了コマンド（`complete_workflow`、`fail_workflow`、`continue_as_new`）はリストのどこにでも最大1つ置けます。2つあると `409 invalid_commands` です。Server はほかのコマンドをリストの順に適用し、終了コマンドを最後に適用します。

キャンセルされた実行のクリーンアップには、すべてのコマンドを含められます。そこでの `continue_as_new` は実行を `cancelled` として閉じ、新しい実行は開始しません。

Worker がタスクを処理している間に、Worker が知らないままキャンセルが要求されることもあります。そのとき、並列グループ、子ワークフロー、開いたままになる待機など、キャンセルが先に届くべきステップが完了に含まれていると、Server はそのクレームを終了します。応答は `refused_reason: "cancellation_requested"` を伴う `409 task_not_leased` で、タスクはキャンセルとともにすぐに再び提供されます。Worker はそのタスクを破棄し、失敗を報告しません。[協調キャンセル](../features/cancel-and-terminate.md)を参照してください。

### ステップシーケンス {#step-sequences}

ほとんどのコマンドはステップを記録し、各ステップはリストの順に実行の次のステップシーケンスを取ります。対象はアクティビティ、タイマー、子、待機、副作用、バージョンマーカー、検索属性とメモの upsert、外部シグナル、スコープのキャンセル要求、サービス呼び出しです。リプレイは各ステップを、そのステップのイベントに `sequence` として記録されたシーケンスで履歴と照合します。`resolve_condition_wait`、`cancel_selection_operation`、`complete_update`、`fail_update` はシーケンスを取りません。

### 最上位のフィールド {#top-level-fields}

| フィールド | 型 | 必須 | 意味 |
| --- | --- | --- | --- |
| `lease_owner` | string | はい | ポーリングまたはクレームで得たリース所有者。 |
| `workflow_task_attempt` | 1以上の整数 | はい | ポーリングまたはクレームで得た試行番号。 |
| `registration_token` | string | 登録が返した場合 | [リース登録トークン](./worker-protocol.md#lease-registration-token)を参照。 |
| `commands` | array | はい | 少なくとも1つのコマンド。例外は下記を参照。 |
| `sticky_cache` | object | いいえ | `worker_id`、`workflow_id`、`run_id`、`build_id`、`ttl_seconds`（1〜3600）と、任意の `history_last_sequence` と `metrics`（`hit`、`miss`、`eviction`、`forced_cold_replay`）。`sticky_execution` 機能が必要。 |
| `continuation_tail` | object | いいえ | `{"version": 1}` は受領応答とともに履歴の末尾を要求する。`sticky_cache.history_last_sequence` が必要。 |
| `selection_handle` | object | いいえ | 子または子グループの選択メンバーの待機状態。[選択](#selections)を参照。 |
| `activity_poll`, `workflow_poll` | object | いいえ | 完了に載せるポーリング。機能名は `workflow_task_completion_activity_poll` と `workflow_task_completion_workflow_poll`。 |
| `message_stream_cursors`, `message_stream_waits` | array | いいえ | メッセージストリームのカーソルの前進と待機。 |
| `sdk_behavior_flags` | 文字列の配列 | いいえ | 有効にする新しい [SDK 動作フラグ](./server-api-reference.md#sdk-behavior-flags)。 |

`commands` を空にできるのは、本文が `sdk_behavior_flags` を持つ場合だけです。それ以外では空のリストは `422` で拒否されます。記録するものがないターンは、代わりに[履歴待ちの失敗](./worker-protocol.md#completion-heartbeat-and-fail-requests)で終了します。

同じ本文を再送すると、最初の受領応答が `recorded: false` と `reason: "already_completed"` 付きで返り、何も記録されません。

## コマンドの一覧 {#command-summary}

| コマンド | 終了 | 記録 |
| --- | --- | --- |
| [`schedule_activity`](#schedule_activity) | いいえ | `ActivityScheduled` と、アクティビティタスク |
| [`start_timer`](#start_timer) | いいえ | `TimerScheduled` と、タイマー |
| [`start_child_workflow`](#start_child_workflow) | いいえ | `ChildWorkflowScheduled` と `ChildRunStarted`、および子の実行 |
| [`open_signal_wait`](#open_signal_wait) | いいえ | `SignalWaitOpened` と、そのタイムアウトタイマー |
| [`open_condition_wait`](#open_condition_wait) | いいえ | `ConditionWaitOpened` と、そのタイムアウトタイマー |
| [`resolve_condition_wait`](#resolve_condition_wait) | いいえ | `ConditionWaitSatisfied`、選択では `SelectionResolved` も |
| [`cancel_selection_operation`](#cancel_selection_operation) | いいえ | `ActivityCancelled` または `TimerCancelled`、続いて `SelectionOperationCancelled` |
| [`complete_update`](#complete_update) | いいえ | 結果を含む `UpdateCompleted` |
| [`fail_update`](#fail_update) | いいえ | 失敗を含む `UpdateCompleted` |
| [`record_side_effect`](#record_side_effect) | いいえ | `SideEffectRecorded` |
| [`record_version_marker`](#record_version_marker) | いいえ | `VersionMarkerRecorded` |
| [`record_local_activity`](#record_local_activity) | いいえ | ローカルアクティビティの `Activity*` イベント |
| [`upsert_search_attributes`](#upsert_search_attributes) | いいえ | `SearchAttributesUpserted` |
| [`upsert_memo`](#upsert_memo) | いいえ | `MemoUpserted` |
| [`signal_external_workflow`](#signal_external_workflow) | いいえ | `ExternalSignalRequested`、続いて `ExternalSignalDelivered` または `ExternalSignalFailed` |
| [`request_scope_cancellation`](#request_scope_cancellation) | いいえ | `ScopeCancellationRequested` と `CancellationScopeRequested` |
| [`start_service_operation`](#start_service_operation) | いいえ | `ServiceCallStarted` または `ServiceCallFailed` |
| [`complete_workflow`](#complete_workflow) | はい | `WorkflowCompleted` |
| [`fail_workflow`](#fail_workflow) | はい | `WorkflowFailed` |
| [`continue_as_new`](#continue_as_new) | はい | `WorkflowContinuedAsNew` と、次の実行 |

## コマンド {#commands}

### `schedule_activity` {#schedule_activity}

アクティビティをスケジュールします。Server は `ActivityScheduled` を記録し、アクティビティの最初のタスクをそのキューに作成します。

| フィールド | 型 | 必須 | 意味 |
| --- | --- | --- | --- |
| `activity_type` | 最大191文字の string | はい | Worker が広告するアクティビティ型。 |
| `arguments` | ペイロードエンベロープまたは素の blob | はい | アクティビティの引数リスト。 |
| `queue` | 最大255文字の string | いいえ | タスクキュー。既定は Worker セッションのキュー、次に実行のキュー。 |
| `connection` | 最大255文字の string | いいえ | 接続名。既定は Worker セッションのもの。 |
| `retry_policy` | object | いいえ | `max_attempts`（1以上の整数、初回の試行を含む、省略時または `null` は上限なし）、`backoff_seconds`（0以上の整数を最大1000個、既定は 1、2、4 と続き最大 100）、`non_retryable_error_types`（1〜255文字の文字列を最大1000個）。ほかのメンバーは無視される。不正なポリシーは `422 invalid_activity_retry_policy`。 |
| `start_to_close_timeout` | 1以上の整数秒 | いいえ | 1回の試行の上限。 |
| `schedule_to_start_timeout` | 1以上の整数秒 | いいえ | 試行開始前のキュー待機の上限。 |
| `schedule_to_close_timeout` | 1以上の整数秒 | いいえ | 再試行を含む実行全体の上限。 |
| `heartbeat_timeout` | 1以上の整数秒 | いいえ | ハートビート間隔の最大値。 |
| `worker_session` | object | いいえ | 試行を Worker セッションに固定する。`session_id`、`connection`、`queue`、`requirements`、`lease_seconds`、`ttl_seconds`、`max_concurrent_activities`、`create_if_missing`、`allow_reacquire_after_failure`。[Worker セッション](../features/worker-sessions.md)を参照。 |
| `cancellation_policy` | `try_cancel`、`wait_cancellation_completed` または `abandon` | いいえ | 待機中のワークフローがアクティビティのキャンセルをどう扱うか。協調 Worker によるクレームが必要。満たさない場合は `409 activity_cancellation_policy_not_supported`。`abandon` には `schedule_to_close_timeout` も必要。 |
| `cancellation_scope_id` | string | いいえ | [キャンセルスコープのメンバーシップ](#cancellation-scope-membership)を参照。 |
| グループと選択のフィールド | | いいえ | [並列グループ](#parallel-groups)と[選択](#selections)を参照。 |

タイムアウトは入れ子になっている必要があります。`heartbeat_timeout` ≤ `start_to_close_timeout` ≤ `schedule_to_close_timeout`、かつ `schedule_to_start_timeout` ≤ `schedule_to_close_timeout` です。正の整数でないタイムアウトは `422 invalid_activity_timeout` です。`payload_codec` は `422 unsupported_request_field` で、`input` は `arguments` を示す `422` で拒否されます。実行内の保留中アクティビティが多すぎる場合は `409 structural_limit_exceeded` です。

### `start_timer` {#start_timer}

永続タイマーを開始します。Server はタイマーの `timer_id` と `fire_at` を含む `TimerScheduled` を記録します。タイマーが発火すると `TimerFired` を記録し、ワークフロータスクを作成します。

| フィールド | 型 | 必須 | 意味 |
| --- | --- | --- | --- |
| `delay_seconds` | 0以上の整数 | はい | 遅延。選択内では1以上が必要。 |
| `cancellation_scope_id` | string | いいえ | [キャンセルスコープのメンバーシップ](#cancellation-scope-membership)を参照。 |
| `cancellation_cleanup` | object | シールドされたスコープ付きタイマーの場合 | `scope_id`、`request_id`、`delivery_history_event_id`。クリーンアップタイマーが属するスコープ要求と配信。`cancellation_scope_id` がある場合のみ指定できる。クリーンアップ期限より後に発火するタイマーは拒否される。 |
| グループと選択のフィールド | | いいえ | [並列グループ](#parallel-groups)と[選択](#selections)を参照。 |

負の遅延や、発火時刻を計算できないほど大きい遅延は `422 invalid_timer_delay` です。`cancellation_scope_id` のない `cancellation_cleanup` は `422 unsupported_request_field` です。保留中のタイマーが多すぎる場合は `409 structural_limit_exceeded` です。

### `start_child_workflow` {#start_child_workflow}

子ワークフローの実行を開始します。Server は親に `ChildWorkflowScheduled` と `ChildRunStarted` を、子に `WorkflowStarted` を記録し、子の最初のワークフロータスクを作成します。

| フィールド | 型 | 必須 | 意味 |
| --- | --- | --- | --- |
| `workflow_type` | 最大191文字の string | はい | 子のワークフロー型。 |
| `arguments` | ペイロードエンベロープまたは素の blob | はい | 子の引数リスト。 |
| `workflow_id` | 最大128文字の URL セーフな string | いいえ | 子のワークフロー ID。すでに使われている ID は `409 child_workflow_id_unavailable`。 |
| `queue` | 最大191文字の string | いいえ | 子のタスクキュー。既定は親のもの。 |
| `payload_codec` | `avro` | いいえ | ほかの値は `422 invalid_child_payload_codec`。 |
| `parent_close_policy` | `abandon`、`request_cancellation` または `terminate` | いいえ | 親が閉じたときに子がどうなるか。既定は `abandon`。 |
| `cancellation_policy` | `try_cancel`、`wait_cancellation_completed` または `abandon` | いいえ | 親のキャンセルが子にどう届くか。既定は `abandon`。プログラムがポリシーを指定しない場合、SDK は `try_cancel` を送ります。 |
| `retry_policy` | object | いいえ | `schedule_activity` と同じ形式。再試行は子の実行が失敗した後に行われる。 |
| `execution_timeout_seconds` | 1以上の整数 | いいえ | 子の実行全体の上限。 |
| `run_timeout_seconds` | 1以上の整数 | いいえ | 子の1回の実行の上限。`execution_timeout_seconds` を超えてはならない。 |
| `timeout_cleanup_seconds` | 1以上の整数 | いいえ | 子自身の[タイムアウトクリーンアップ](../features/cancel-and-terminate.md)の猶予。 |
| `await` | `result` または `started` | いいえ | 既定の `result` は、子が解決したときに親に次のターンを与える。`started` は開始がコミットされた時点でターンを与える。 |
| `cancellation_scope_id` | string | いいえ | [キャンセルスコープのメンバーシップ](#cancellation-scope-membership)を参照。 |
| グループと選択のフィールド | | いいえ | [並列グループ](#parallel-groups)と[選択](#selections)を参照。 |

`parent_close_policy: "request_cancellation"`、または `abandon` 以外の `cancellation_policy` には、協調 Worker によるクレームが必要です。満たさない場合は `409 child_cancellation_policy_not_supported` です。不正な `queue` または `workflow_type` は `422 unsupported_child_options`、不正なタイムアウトは `422 invalid_child_timeout`、並列グループ内の `await: "started"` は `422 development_parallel_group_unqualified` です。`connection` は `422 unsupported_request_field` で拒否されます。保留中の子が多すぎる場合は `409 structural_limit_exceeded` です。

### `open_signal_wait` {#open_signal_wait}

名前付きシグナルを待機します。Server は `signal_wait_id` を含む `SignalWaitOpened` を記録します。タイムアウトがある場合は、`timer_kind: "signal_timeout"` を含む `TimerScheduled` も記録します。その名前のシグナルが届くとワークフロータスクが作成されます。[ワークフロータスク内のシグナルと更新](./worker-protocol.md#signal-delivery-tasks)を参照してください。

| フィールド | 型 | 必須 | 意味 |
| --- | --- | --- | --- |
| `signal_name` | 最大191文字の string | はい | 待機するシグナル。 |
| `timeout_seconds` | 0以上の整数 | いいえ | タイムアウト。`0` は直ちに発火する。同じ完了で `TimerFired` が記録され、ワークフロータスクが続く。選択内では1以上が必要。 |
| `cancellation_scope_id` | string | いいえ | [キャンセルスコープのメンバーシップ](#cancellation-scope-membership)を参照。 |
| 選択のフィールド | | いいえ | シグナル待機は選択のメンバーにはなれるが、並列グループのメンバーにはなれない。[選択](#selections)を参照。 |

実行がその名前の受信済みで未適用のシグナルをすでに保持している場合、待機はそのシグナルの待機識別情報を引き継ぐため、そのシグナルで解決し、タイムアウトタイマーはスケジュールされません。不正なタイムアウトは `422 invalid_signal_timeout` です。

すでに適用されたシグナルは、新しい待機を解決しません。Worker はこのコマンドを送る前に、ワークフローがそのシグナルをすでに持っていないか確認する必要があります。[待機を開く前にシグナルを確認する](./worker-protocol.md#signal-before-wait)を参照してください。

### `open_condition_wait` {#open_condition_wait}

ワークフローのコードが条件を真と判断するまで待ちます。任意でタイムアウトを付けられます。Server は `condition_wait_id` を含む `ConditionWaitOpened` を記録し、タイムアウトがある場合は `timer_kind: "condition_timeout"` を含む `TimerScheduled` も記録します。

| フィールド | 型 | 必須 | 意味 |
| --- | --- | --- | --- |
| `condition_key` | 最大191文字の string | いいえ | 条件の安定したラベル。 |
| `condition_definition_fingerprint` | 最大191文字の string | いいえ | 述語の定義のフィンガープリント。 |
| `timeout_seconds` | 0以上の整数 | いいえ | タイムアウト。何があっても計り直されない。選択内では1以上が必要。 |
| `cancellation_scope_id` | string | いいえ | [キャンセルスコープのメンバーシップ](#cancellation-scope-membership)を参照。 |
| グループと選択のフィールド | | いいえ | [並列グループ](#parallel-groups)と[選択](#selections)を参照。 |

待機は一度だけ開き、一度だけ終わります。Worker は各ワークフロータスクで、まず履歴にあるシグナルと更新のハンドラーを実行し、次にまだ開いている条件をすべて評価します。

- **真：** [`resolve_condition_wait`](#resolve_condition_wait) を送ります。
- **偽：** 何も送りません。待機はタイムアウトとともに開いたままです。

ワークフローが条件に到達した時点ですでに真の場合、Worker は同じ完了の中で待機を開いて解決します。

最初に記録されたものが待機を終わらせます。待機の条件（`ConditionWaitSatisfied`）、タイムアウト（`timer_kind: "condition_timeout"` を含む `TimerFired`）、選択のほかのメンバー（`SelectionResolved`）、キャンセルのいずれかです。タイムアウトより前に届いたシグナルや更新は先に評価されます。不正なタイムアウトは `422 invalid_condition_timeout` です。

### `resolve_condition_wait` {#resolve_condition_wait}

条件が真になった、開いている条件待機を終わらせます。このコマンド自体はステップシーケンスを取りません。

| フィールド | 型 | 必須 | 意味 |
| --- | --- | --- | --- |
| `sequence` | 1以上の整数 | はい | 待機の `ConditionWaitOpened` の `sequence`。同じ完了が待機を開く場合は、その待機が取るシーケンス。 |

Server は `ConditionWaitSatisfied` を記録し、タイムアウトを取り消し、待機が選択に属していればその選択を決定します。ワークフローは同じタスクで続行し、次のステップも同じ完了に入れます。条件の終了のために Server がタスクを作成することはありません。

一つの選択で複数の条件が真の場合は、メンバー順で最初のものを指定します。選択の開始時に条件の一つがすでに真の場合は、選択のフィールドを付けずにその条件だけを開いて解決します。その場合、ほかのメンバーは開始しません。

| 拒否 | 意味 |
| --- | --- |
| `409 condition_wait_ended` | Worker がタスクをクレームした後に待機が終わりました。何も記録されず、タスクは新しい履歴とともに再び提供されます。 |
| `409 condition_wait_not_open` | Worker の履歴でその待機が開いていないか、完了が同じ待機を2回指定しています。 |
| `422 invalid_condition_wait_sequence` | コマンドがシーケンスを指定していません。 |

### `cancel_selection_operation` {#cancel_selection_operation}

2メンバーの選択で、もう一方のメンバーが勝った後に、負けたアクティビティまたはタイマーをキャンセルします。ステップシーケンスは取りません。`operation_identity` 以外のすべてのフィールドが必須です。

| フィールド | 型 | 意味 |
| --- | --- | --- |
| `selection_group_id` | `select-calls:<base>:<size>` | 選択。 |
| `member_key` | 空でない string または0以上の整数 | 負けたメンバーのキー。 |
| `member_index` | `0` または `1` | 負けたメンバー。 |
| `member_base_sequence` | integer | メンバー0では選択の最初のシーケンス、メンバー1では最後のシーケンス。 |
| `member_size` | `1` | |
| `operation_kind` | `activity` または `timer` | 負けたメンバーの種類。 |
| `operation_identity` | string | 負けたメンバーのアクティビティ実行 ID またはタイマー ID。同じ完了が負けるメンバーを開始する場合は省略します。 |

Server は、もう一方のメンバーを勝者とする `SelectionResolved` が記録済みであること、そして負けたメンバーが勝者によってキャンセルできる種類であることを要求します。タイマーはアクティビティ、子、子のグループ、条件待機に負け、アクティビティはタイマーに負けます。それ以外の場合、コマンドは `409 selection_cancellation_member_mismatch` です。不正な形式は `422 invalid_selection_cancellation` です。まだ開いている負けたメンバーは `ActivityCancelled` または `TimerCancelled` でキャンセルされ、続いて `SelectionOperationCancelled` が記録されます。すでに閉じている負けたメンバーはその結果を保持し、何も記録されません。

### `complete_update` {#complete_update}

適用済みでまだ開いている更新に回答します。Server は結果とともに `UpdateCompleted` を記録します。`wait_for: "completed"` で待機している呼び出し元が結果を受け取ります。

| フィールド | 型 | 必須 | 意味 |
| --- | --- | --- | --- |
| `update_id` | 最大255文字の string | はい | `UpdateApplied` イベントの `update_id`。 |
| `result` | ペイロードエンベロープまたは素の blob | はい | ハンドラーの結果。保護された更新には保護された結果が必要（`422 protected_update_result_required`）。 |

完了は、開いているすべての更新に、ほかのコマンドより前に、更新の順で回答します。その後、ワークフローは同じ完了の中で続行します。ハンドラーがスコープをキャンセルする場合は、その更新への回答の直前に、`update_id` でその更新を示した `request_scope_cancellation` を置き、完了は回答で終わります。

| 拒否 | 意味 |
| --- | --- |
| `409 update_not_answered` | 適用済みの更新に回答がありません。更新を開いたままにできるのは、`fail_workflow` を含む完了だけです。 |
| `409 invalid_commands` | 更新が適用済みで開いている状態ではないか、完了が2回回答しています。 |

どちらの場合も何も記録されず、Worker はタスクを保持します。`payload_codec` は `422 unsupported_request_field` で拒否されます。

### `fail_update` {#fail_update}

適用済みでまだ開いている更新を失敗にします。Server は失敗フィールドを含む `UpdateCompleted` を記録します。別の失敗イベントはありません。

| フィールド | 型 | 必須 | 意味 |
| --- | --- | --- | --- |
| `update_id` | string | はい | `UpdateApplied` イベントの `update_id`。 |
| `message` | string | はい | 失敗メッセージ。 |
| `exception_class` | 最大255文字の string | いいえ | コードが送出したクラス。 |
| `exception_type` | 最大255文字の string | いいえ | 言語中立な失敗の型。 |
| `non_retryable` | boolean | いいえ | |

不正な形式は `422 invalid_update_failure` です。`complete_update` の `409` の拒否もそのまま適用されます。

### `record_side_effect` {#record_side_effect}

ワークフローコードが一度だけ計算した値を記録し、リプレイがそれを返すようにします。Server は `result` を含む `SideEffectRecorded` を記録します。

| フィールド | 型 | 必須 | 意味 |
| --- | --- | --- | --- |
| `result` | ペイロードエンベロープまたは素の blob | はい | 値。 |
| `payload_codec` | `avro` | いいえ | |
| `workflow_stream` | object | いいえ | 副作用とともにコミットされる[ワークフローストリーム](./workflow-streams.md)のディレクティブ。 |

`workflow_stream` ディレクティブは `operation`（`append`、`close` または `error`）、`stream_name`、`command_identity`、`command_ordinal` を持ち、操作に応じて `items`（最大100個。それぞれ `payload` または `payload_reference`、`payload_codec`、`idempotency_key`、`item_type`、`content_type` を持つ）、`max_pending_items`（1〜10,000）、`error_reason`、`retention_seconds`（1〜2,592,000）を持ちます。拒否は `422 invalid_workflow_stream_command`、`429 stream_full`、`409 stream_closed`、`409 stream_errored`、`404 stream_not_found` です。

### `record_version_marker` {#record_version_marker}

変更に対するバージョニング判断を記録します。Server は `VersionMarkerRecorded` を記録します。

| フィールド | 型 | 必須 | 意味 |
| --- | --- | --- | --- |
| `change_id` | 空でない string | はい | 変更。 |
| `version` | integer | はい | 選んだバージョン。 |
| `min_supported` | integer | はい | コードが対応する最も古いバージョン。 |
| `max_supported` | integer | はい | コードが対応する最も新しいバージョン。 |

`min_supported` から `max_supported` の範囲外のバージョン、または最大値を超える最小値は `409 invalid_commands` です。別のコマンドに属するフィールドは拒否されます。[段階的パッチ](../features/versioning.md#staged-patches)のマーカーは、`409 staged_workflow_patch_already_recorded`、`staged_workflow_patch_unready`、`staged_workflow_patch_marker_mismatch` で拒否されることもあります。

### `record_local_activity` {#record_local_activity}

Worker がこのワークフロータスク内で実行したローカルアクティビティを、すべての試行とともに報告します。Server はアクティビティのライフサイクル全体を1つのバッチで記録します。`ActivityScheduled`、続いて各試行の `ActivityStarted` とその `ActivityHeartbeatRecorded` イベント、試行の間には `ActivityRetryScheduled`、最後に `ActivityCompleted`、`ActivityFailed`、`ActivityTimedOut` または `ActivityCancelled` です。それぞれが `execution_mode: "local"` を持ちます。アクティビティタスクは作成されません。

`capability_manifest` に `supported: true` の `local_activities` を列挙した登録が必要です。Server の `server_capabilities.local_activities` が、受け入れる形式とその上限を示します。

| フィールド | 型 | 必須 | 意味 |
| --- | --- | --- | --- |
| `activity_type` | string | はい | アクティビティ型。 |
| `outcome` | `completed`、`failed`、`timed_out` または `cancelled` | はい | 最終結果。 |
| `attempts` | 1〜100個の試行レポートの配列 | はい | 1から連続する `attempt_number`。最後の試行の結果は `outcome` と一致する。それ以前の試行は `failed` または `timed_out`。 |
| `arguments` | ペイロードエンベロープまたは素の blob | いいえ | 引数リスト。 |
| `result` | ペイロードエンベロープまたは素の blob | `completed` の場合 | 結果。 |
| `message` | string | `completed` 以外の場合 | 失敗メッセージ。 |
| `exception_type` | 最大255文字の string | いいえ | |
| `non_retryable` | boolean | いいえ。`completed` とは併用不可 | |
| `timeout_kind` | `start_to_close`、`schedule_to_close` または `heartbeat` | `timed_out` の場合 | |
| `failure_details` | Avro エンベロープ | いいえ。`failed` の場合のみ | インラインの失敗詳細。`exception.details` に記録される。 |
| `retry_policy`, `start_to_close_timeout`, `schedule_to_close_timeout`, `heartbeat_timeout` | `schedule_activity` と同じ | いいえ | `max_attempts` が `attempts` の上限になる。既定は1。 |
| `payload_codec` | `avro` | いいえ | |
| `execution_mode` | `local` | いいえ | |
| `cancellation_scope_id` | string | いいえ | [キャンセルスコープのメンバーシップ](#cancellation-scope-membership)を参照。 |

試行レポートは `attempt_number` と `outcome`、および任意の `attempt_id`、`duration_ms`、`message`、`exception_type`、`non_retryable`、`timeout_kind`、`retry_reason`（`failure`、`timeout` または `cold_replay`）、`backoff_seconds`、`heartbeats`（それぞれ `details` と `elapsed_ms` を持ち、全体で最大1000個）を持ちます。試行、ハートビート、再試行ポリシー内の未知のメンバーは拒否されます。並列グループのフィールドは拒否されます。機能がない場合は `409 worker_capability_not_supported` です。

### `upsert_search_attributes` {#upsert_search_attributes}

実行のインデックス付き検索属性を設定または削除します。Server は変更内容と `merged` の結果を含む `SearchAttributesUpserted` を記録します。

| フィールド | 型 | 必須 | 意味 |
| --- | --- | --- | --- |
| `attributes` | object | はい | キーから値へのマップ。値が `null` のキーは削除される。キーは英字で始まり、英字、数字、`_` からなる。 |
| `attribute_types` | object | いいえ | キーから `string`、`keyword`、`keyword_list`、`int`、`float`、`bool` または `datetime` へのマップ。各キーは `attributes` にも含まれている必要がある。 |

実行が保持できる属性は最大100個、合計65,536バイトです。Worker の登録は `typed_search_attributes` 機能を列挙している必要があります。満たさない場合は `409 workflow_metadata_capability_not_advertised` です。型に合わない値は `422 invalid_commands` です。

### `upsert_memo` {#upsert_memo}

インデックスなしのメモエントリを設定または削除します。Server は変更内容と `merged` のメモを含む `MemoUpserted` を記録します。Native Server は、メモの更新が利用できる場合にだけ、このコマンドと、その上限を示す `server_capabilities.workflow_memo_updates` を広告します。それ以外の場合は `409
workflow_memo_updates_unavailable` です。

| フィールド | 型 | 必須 | 意味 |
| --- | --- | --- | --- |
| `entries` | Avro エンベロープ | はい | キーから値への空でないマップ。値が `null` のキーは削除される。キーは `^(?!-?[0-9]+$)[A-Za-z0-9_.:-]{1,64}$` に一致する。素の blob は拒否される。 |

Worker 機能 `memo_upserts` が必要です。メモが保持できるのは最大100個のキー、値ごとに10,240バイト、合計65,536バイトです。拒否は `422 workflow_memo_validation_failed` と、`limit_kind: "memo_size"` を含む `422 structural_limit_exceeded` です。

### `signal_external_workflow` {#signal_external_workflow}

同じ名前空間の別のワークフローにシグナルを送ります。Server は同じトランザクション内で対象にシグナルを受け入れさせ、`ExternalSignalRequested`、続いて `ExternalSignalDelivered` または `ExternalSignalFailed` を記録し、送信側に結果を読むためのターンを与えます。[別のワークフローにシグナルを送る](../features/signals.md#signal-another-workflow)を参照してください。

| フィールド | 型 | 必須 | 意味 |
| --- | --- | --- | --- |
| `workflow_id` | 最大191文字の string | はい | 対象のワークフロー。 |
| `run_id` | 最大191文字の string | いいえ | 特定の対象実行。 |
| `signal_name` | 最大191文字の string | はい | シグナル。 |
| `arguments` | Avro エンベロープ | はい | シグナルの引数リスト。素の blob は拒否される。 |

対象側の問題は拒否ではなく結果です。`ExternalSignalFailed` は `outcome` として `rejected`、`target_not_found` または `target_closed` を `reason` とともに記録します。形式による拒否は `422` で、`invalid_signal_external_target`、`invalid_signal_name`、`invalid_signal_arguments`、およびほかのメンバーに対する `unsupported_request_field` です。

### `request_scope_cancellation` {#request_scope_cancellation}

実行内で以前に開いたキャンセルスコープをキャンセルします。Server はステップとして `ScopeCancellationRequested` を、スコープに対して `CancellationScopeRequested` または `CancellationScopeRequestConflicted` を記録します。要求が新しく、実行に開いたワークフロータスクがない場合は、`resume_source_kind: "cancellation_scope_request"` を持つワークフロータスクが続きます。

| フィールド | 型 | 必須 | 意味 |
| --- | --- | --- | --- |
| `scope_id` | 最大255文字の string | はい | `open` ルートの応答で得たスコープ。 |
| `reason` | 最大1000文字の string | いいえ | |
| `cleanup_timeout_seconds` | 1〜3600 の整数 | いいえ | クリーンアップの予算。既定は30。 |
| `update_id` | string | いいえ | 要求するハンドラーの更新。適用済みで、まだ開いている必要があります。そうでなければ `409 scope_cancellation_update_not_open` です。 |

協調 Worker によるクレームが必要です。満たさない場合は、不足しているものを `unavailable` で示した `409 cancellation_scope_membership_unavailable` です。`root` は `409 root_scope_requires_run_cancellation` です。代わりに実行をキャンセルしてください。このバッチより前に開かれていないスコープは `409 operation_scope_not_recorded` です。ほかのメンバーは `422 invalid_scope_cancellation_request` です。

### `start_service_operation` {#start_service_operation}

[サービス操作](./service-operations.md)を呼び出します。Server は同じ完了の中で呼び出しを受け入れて `ServiceCallStarted` を記録するか、境界、対象、ハンドラーが拒否した場合は `ServiceCallFailed` を記録します。呼び出しが閉じると、呼び出し元の実行は同じシーケンスで `ServiceCallCompleted`、`ServiceCallFailed` または `ServiceCallCancelled` を記録します。

| フィールド | 型 | 必須 | 意味 |
| --- | --- | --- | --- |
| `endpoint_name`, `service_name`, `operation_name` | 最大191文字の string | はい | 操作。 |
| `request_payload` | ペイロードエンベロープまたは素の blob | はい | リクエスト。 |
| `namespace` | string | いいえ | 対象の名前空間。 |
| `caller_namespace` | string | いいえ | 実行の名前空間である必要がある。 |
| `service_call_id`, `idempotency_key`, `business_key`, `request_payload_reference` | 最大191文字の string | いいえ | |
| `target_workflow_instance_id`, `target_workflow_run_id` | 最大191文字の string | いいえ | 特定の対象実行。 |
| `connection`, `queue` | string | いいえ | |
| `duplicate_start_policy` | `reject_duplicate` または `return_existing_active` | いいえ | |
| `mode_override` | `sync` または `async` | いいえ | |
| `wait_for` | `accepted` または `completed` | いいえ | |
| `wait_timeout_seconds` | 0〜60 の整数 | いいえ | |
| `labels`, `memo`, `search_attributes`, `metadata` | object | いいえ | |

`principal_subject`、`principal_method`、`principal_roles`、`principal_tenant`、`principal_claims` は拒否されます。Server は認証済みの Worker を記録します。認証済みの Worker がない呼び出しや、テナントをまたぐ呼び出しは `403 service_operation_forbidden` です。

### `complete_workflow` {#complete_workflow}

実行を完了します。Server は結果を `output` とした `WorkflowCompleted` を記録し、実行の開いているアクティビティとタイマーをキャンセルし、保留中の更新を閉じ、子に[親クローズポリシー](../features/cancel-and-terminate.md)を適用します。

| フィールド | 型 | 必須 | 意味 |
| --- | --- | --- | --- |
| `result` | ペイロードエンベロープまたは素の blob | はい | ワークフローの結果。 |

`payload_codec` は `422 unsupported_request_field` で拒否されます。コーデックは常に `avro` です。実行が受け取るシグナルがタスクを渡した後に届いた場合、Server はクローズを延期します。終了イベントを何も記録せず、実行を開いたままにし、別のタスクを作成します。[コマンド型](./worker-protocol.md#command-types)を参照してください。キャンセル要求がある実行は、代わりにキャンセルとして閉じます。

### `fail_workflow` {#fail_workflow}

実行を失敗にします。Server は `WorkflowFailed` を記録します。キャンセル要求がある実行はキャンセルとして閉じ、[タイムアウトクリーンアップ](../features/cancel-and-terminate.md)中の実行はタイムアウトとして閉じます。未配信のシグナルはこのクローズを延期しません。

| フィールド | 型 | 必須 | 意味 |
| --- | --- | --- | --- |
| `message` | string | `exception.message` が設定されていない限り必須 | 失敗メッセージ。 |
| `exception_class` | 最大255文字の string | いいえ | コードが送出したクラス。 |
| `exception_type` | string | いいえ | 言語中立な失敗の型。 |
| `non_retryable` | boolean | いいえ | |
| `exception` | object | いいえ | 構造化された失敗。`class`、`type`、`message` とほかのメンバー。 |
| `failed_step_sequence` | 1以上の整数 | `failed_activity_execution_id` がある場合 | 捕捉されなかった失敗によって実行を失敗させたアクティビティのステップ。 |
| `failed_activity_execution_id` | string | `failed_step_sequence` がある場合 | |
| `failure` | object | いいえ | `{"interruption": "timeout_cleanup"}` は実行のタイムアウトクリーンアップを終了する。`{"interruption": "cancellation"}` は、届いたキャンセルそのものがワークフローを終了させたことを示す。これがないと、キャンセルを要求された実行は理由 `cleanup_failed` で閉じる。クリーンアップのステップが失敗した場合は送らない。 |

拒否は `422 invalid_workflow_failure`、`422 invalid_activity_failure_identity`、`422 invalid_workflow_failure_interruption`、`409 cancellation_interruption_not_active`、`409 timeout_cleanup_interruption_not_active`、`409 timeout_cleanup_not_supported` です。

### `continue_as_new` {#continue_as_new}

実行を閉じ、同じワークフロー ID の次の実行を開始します。Server は閉じる実行に `WorkflowContinuedAsNew` を、次の実行に `WorkflowStarted` を記録し、メモ、検索属性、子へのリンク、ワークフロー ID 宛てに送られた未適用のシグナルを引き継ぎます。[Continue-As-New](../features/continue-as-new.md)を参照してください。

| フィールド | 型 | 必須 | 意味 |
| --- | --- | --- | --- |
| `arguments` | ペイロードエンベロープまたは素の blob | いいえ | 次の実行の引数。なし、または `null` の場合は現在の実行の引数を維持する。 |
| `workflow_type` | 最大255文字の string | いいえ | 既定は実行の型。 |
| `queue` | 最大255文字の string | いいえ | 既定は実行のキュー。 |
| `target_build` | `inherited` または `promoted` | いいえ | プロトコル 1.21 と、`continue_as_new_target_build` を宣言した登録が必要。 |

未配信のシグナルは、`complete_workflow` の場合と同じようにこのクローズを延期します。拒否は `422 invalid_target_build`、`422 unsupported_target_build`、`409 promoted_build_unavailable`（再試行可能）、`409 continue_as_new_run_not_current`、`409 run_sequence_exhausted` です。`payload_codec` は `422 unsupported_request_field` で拒否されます。

## 並列グループ {#parallel-groups}

並列グループは、アクティビティに対する `all()` のように、ワークフローコードがまとめて待機するリーフコマンドの集まりです。`schedule_activity`、`start_timer`、`start_child_workflow`、`open_condition_wait` がグループのメンバーになれます。次のフィールドがメンバーシップを表します。それぞれコマンド上にフラットに置かれ、`parallel_group_path` はそれらを外側から順にフレームとして繰り返します。

| フィールド | 型 | 意味 |
| --- | --- | --- |
| `parallel_group_id` | string | `<prefix>:<base>:<size>`。下記を参照。 |
| `parallel_group_kind` | `activity`、`timer`、`child`、`condition` または `mixed` | メンバーの種類、または `mixed`。 |
| `parallel_group_mode` | `all` または `select` | 既定は `all`。 |
| `parallel_group_base_sequence` | 1以上の整数 | グループの最初のメンバーのステップシーケンス。 |
| `parallel_group_size` | 1〜1000 の整数 | メンバーの数。 |
| `parallel_group_index` | 0〜size − 1 の整数 | このメンバーの位置。 |
| `parallel_group_policy` | `propagate`、`cancel_remaining` または `settle` | `all` グループの任意の失敗ポリシー。 |
| `parallel_group_path` | フレームの配列 | 外側から順に、囲んでいるすべてのグループ。各フレームは上記のフィールドを持つ。 |

ID のプレフィックスはモードと種類から決まります。選択は `select-calls`、アクティビティは `parallel-activities`、子は `parallel-children`、タイマーは `parallel-timers`、`mixed` と `condition` は `parallel-calls` です。たとえば、シーケンス4〜6の3つのアクティビティは `parallel-activities:4:3` で、インデックスは0〜2です。

Server は、次の条件をすべて満たさないグループを `422 validation_failed` で拒否します。

- いずれかのグループフィールドを持つコマンドは、完全なフラットフィールドと空でない `parallel_group_path` を持つ。
- すべてのフレームが完全かつ有効で、最も内側のフレームがポリシーも含めてフラットフィールドと等しい。
- すべてのフレームで `parallel_group_base_sequence + parallel_group_index` がメンバー自身のステップシーケンスであり、入れ子のフレームは親の範囲内にある。
- 新しいグループのすべてのメンバーが同じ完了に含まれる。唯一の例外は、オカレンス ID を持つ条件待機の再オープンです。

誤ったシーケンスにあるメンバーは `409 parallel_sequence_mismatch` です。ほかの形式上の問題は `422 development_parallel_group_unqualified` です。ほかのコマンドのグループフィールドは拒否されます。

各メンバーのイベントはフラットフィールドとパスを記録します。`all` グループは、すべてのメンバーが閉じたとき、または `propagate` でメンバーが失敗したときに、実行に次のワークフロータスクを与えます。`cancel_remaining` では、最初の失敗が開いている兄弟メンバーをキャンセルします（`ActivityCancelled`、`TimerCancelled`、`ConditionWaitCancelled`、`ChildCancellationRequested`）。`settle` では、グループは結果にかかわらずすべてのメンバーを待ちます。`cancel_remaining` と `cancellation_policy: "wait_cancellation_completed"` の組み合わせは `422 parallel_group_wait_cancellation_unqualified` です。

ポリシーには、実行できるポリシーを列挙する Server の `parallel_group_policies` 機能と、フラットな機能 `parallel_group_policies` およびマニフェストエントリ `{"supported": true, "version": 1, "policies": [...]}` を持つ Worker 登録が必要です。どちらかが対応していないポリシーは、`unsupported_by` に `server` または `worker` を設定した `409 parallel_group_policy_not_supported` です。

## 選択 {#selections}

選択は、ちょうど2つのメンバーを持つ `select` モードのグループです。ワークフローコードは先に解決したほうを受け取ります。その ID は `select-calls:<base>:2` です。各メンバーはさらに次のフィールドを持ちます。

| フィールド | 型 | 意味 |
| --- | --- | --- |
| `selection_member_key` | 空でない string または0以上の整数 | メンバーのキー。2つのキーは異なる。 |
| `selection_member_index` | `0` または `1` | メンバーの位置。 |
| `selection_member_base_sequence` | integer | 選択内での、メンバーの最初のステップシーケンス。 |
| `selection_member_size` | 1以上の整数 | メンバーのステップ数。1、または子グループのサイズ。 |
| `selection_member_kind` | `activity`、`child`、`timer`、`signal`、`condition` または `group` | メンバーの種類。 |

1つのコマンドからなるメンバーは、`selection_member_size: 1`、コマンドに対応する種類、フラットフィールドと等しい1つのフレームからなるパスを持ちます。`group` メンバーは、選択内にある子の `all` グループです。そのフラットフィールドは `selection_member_*` を含まずに内側の子グループを表し、パスは選択のフレームと子グループのフレームを持ちます。選択の `parallel_group_kind` は `mixed`、または両方のメンバーがシグナル待機の場合は `signal` です。選択は `parallel_group_policy` を持ちません。

Server は受け入れるメンバーの組を、2要素のリストのリストとして `server_capabilities.selection_member_pairs` に広告します。Native Server が受け入れるのは、アクティビティとタイマー、子とシグナル、子と条件、グループとシグナル、グループと条件、シグナルとシグナル、子とタイマー、グループとタイマー、タイマーと条件で、順序はどちらでもかまいません。両方のメンバーはメンバー0を先にして同じ完了で届き、1つの完了が持てる新しい選択は最大1つです。選択内のタイマーと待機には1秒以上のタイムアウトが必要です。ほかの形式は `422 development_selection_shape_unqualified` で、誤ったシーケンスにあるメンバーは `409 selection_sequence_mismatch` です。キャンセル要求がある実行は、新しいグループと選択を拒否します。

メンバーが先に閉じると、Server は勝ったメンバーの `member_key`、`member_index`、`operation_kind`、`operation_identity`、`outcome`、および決定したイベントの `resolution_event_id` と `resolution_event_type` を含む `SelectionResolved` を記録し、実行に次のワークフロータスクを与えます。受信順の条件メンバーがまだ開いている間に子またはタイマーが閉じた場合は、代わりに `SelectionCandidateReady` を記録し、Worker が [`resolve_condition_wait`](#resolve_condition_wait) で決定します。負けたメンバーは [`cancel_selection_operation`](#cancel_selection_operation) でキャンセルします。

完了の `selection_handle` は、子または子グループのメンバーの待機状態を報告します。ちょうど `selection_group_id`、`operation_identity`、`member_base_sequence`、`member_size`、`await_position`、`status`（`waiting` または `resumed`）を持ち、Server はそれを含む `ChildWorkflowAwaited` を記録します。不正なハンドル、終了コマンドを伴う `waiting` ハンドル、`waiting` の記録がない `resumed` ハンドルは `422 invalid_child_selection_await` です。

## キャンセルスコープのメンバーシップ {#cancellation-scope-membership}

`cancellation_scope_id` は、`schedule_activity`、`start_timer`、`start_child_workflow`、`open_signal_wait`、`open_condition_wait` を、実行が以前に開いたキャンセルスコープに入れます。指定しない場合、操作は実行のルートスコープに属します。Server は `server_capabilities.cancellation_scopes` を広告します。

拒否は `recorded: false` を伴う `409` で、`reason` は `cancellation_scope_membership_unavailable`（不足しているプロトコルまたは機能を `unavailable` で示す）、`invalid_cancellation_scope_command`（ほかのコマンドにこのフィールドがある）、`operation_scope_not_recorded`、`operation_scope_cancellation_prepared`、`operation_cancellation_delivery_reserved` のいずれかです。`cancellation_cleanup` が記録済みの要求と配信に一致しない、シールドされたクリーンアップタイマーは `409 cancellation_scope_cleanup_authority_mismatch` です。

スコープ ID はメンバーのイベントに記録されます。対象は `ActivityScheduled`、`TimerScheduled`、`ChildWorkflowScheduled`、`ChildRunStarted`、`SignalWaitOpened`、`ConditionWaitOpened` です。

### キャンセルスコープのルート {#cancellation-scope-routes}

スコープは、`POST /api/worker/workflow-tasks/{task_id}/cancellation-scopes/` の下にある4つのルートで開かれ、キャンセルが配信されます。各ルートにはタスクの `lease_owner`、`workflow_task_attempt`、`registration_token` を送ります。

| ルート | 本文 | 記録 |
| --- | --- | --- |
| `open` | `sequence`（次のステップシーケンス）、任意の `parent_scope_id`（既定は `root`）と `shield_parent`（boolean） | `CancellationScopeOpened`。応答は新しい `scope_id` を持つ。同じ要求を繰り返すと記録済みのスコープを返す。 |
| `prepare` | `scope_id`、`request_id`、`sequence`、`call_kind`（`activity`、`local_activity`、`timer`、`condition`、`signal`、`child`、`parallel` または `selection_handle`）、任意の `sequence_span`（既定は1）、`operation_sequence`、`operation_sequence_span` | スコープのメンバーを含む `CancellationScopeDeliveryPrepared`。 |
| `deliver` | `prepare` と同じフィールド | `CancellationScopeDelivered` と、メンバーのキャンセル（`ActivityCancelled`、`TimerCancelled`、`SignalWaitCancelled`、`ConditionWaitCancelled`、`ChildCancellationRequested`）。準備なしでは `cancellation_scope_delivery_not_prepared` で拒否される。 |
| `checkpoint` | 完了の本文に `checkpoint_id`（最大255文字）と `start_sequence` を加えたもの | 同じクレームのまま、それを終了せずにコマンドを適用する。`record_local_activity` は受け付け、待機は `resolve_condition_wait` と一緒の場合だけ受け付ける。終了コマンド、`cancel_selection_operation`、`request_scope_cancellation`、`signal_external_workflow`、`start_service_operation`、`await: "started"` の `start_child_workflow` は拒否される。 |

アクティビティが停止を確認するのを待つ配信は、アクティビティ Worker が `POST /api/worker/activity-tasks/{task_id}/acknowledge-cancellation` を呼ぶか結果を報告するまで、またはスコープのクリーンアップ時間が過ぎるまで、`cancellation_scope_activity_stop_not_acknowledged` を返します。

**配信が遅すぎることはありません。** クリーンアップ時間は `prepare` で始まり、`CancellationScopeRequested` の `cleanup_timeout_seconds` の長さだけ続きます。配信も、クリーンアップのステップも制限しません。終わりの時刻を知るには、`prepare` と `deliver` で `accepts_cleanup_ends_at: true` を送ります。すると、両方の応答と `CancellationScopeDelivered` に `cleanup_ends_at` が入ります。リプレイで同じ時刻になるように、イベントから読んでください。`authority_deadline_at` は終わりの時刻ではありません。実行自体の期限か、期限がなければ 1 年後です。このように動く Server は `cancellation_scopes.late_delivery` を公開します。

## 関連ページ {#related-pages}

- [Worker プロトコル](./worker-protocol.md): ポーリング、リース、完了、各タスクの再開コンテキスト。
- [履歴イベントリファレンス](./history-events.md): すべてのイベント型とそのペイロード。
- [Worker プロトコル OpenAPI](/platform-protocol-specs/worker-protocol-api.openapi.yaml): 機械可読なリクエストとレスポンスのスキーマ。
