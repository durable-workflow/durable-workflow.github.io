---
sidebar_position: 7
title: 履歴イベント
description: Native Server が記録するすべての履歴イベント型について、書き込まれるタイミング、持つペイロードメンバー、実行にワークフロータスクを与えるかどうかを説明します。
tags:
  - worker-protocol
  - external-workers
  - polyglot
keywords:
  - ワークフロー履歴イベント
  - 履歴イベントのペイロード
  - recorded_at タイムスタンプ
  - Worker のリプレイ履歴
---

# 履歴イベント {#history-events}

実行の履歴は、順序付きのイベントのリストです。Worker はワークフロータスクごとにそれをリプレイし、コントロールプレーンはそれをオペレーターやツールに提供します。このページでは、Native Server が記録するすべてのイベント型について、書き込まれるタイミング、持つペイロードメンバー、実行にワークフロータスクを与えるかどうかを列挙します。どのコマンドがどのイベントを記録するかは[ワークフロータスクコマンドリファレンス](./workflow-task-commands.md)に記載しています。

ペイロードメンバーは Native が書き込むとおりに記載しています。任意と記したメンバーは、値がない場合は省略されます。どのペイロードにも新しいメンバーが追加されることがあるため、リプレイヤーは知らないメンバーを無視するべきです。

## Worker が知らないイベント型 {#unknown-event-types}

新しい Server は、Worker がまだ知らないイベント型を記録することがあります。Worker はそのようなイベントを読み飛ばし、型ごとに 1 行のログを出力します。

例外が 1 つあります。ペイロードに次のメンバーのいずれかがある場合、そのイベントはワークフローのステップ、スコープ、または待機に属します: `sequence`、`workflow_sequence`、`operation_sequence`、`turn_sequence`、`activity_execution_id`、`child_call_id`、`condition_wait_id`、`scope_id`、`selection_group_id`、`service_call_id`、`signal_wait_id`、`timer_id`。読み飛ばすとワークフローの動作が変わるおそれがあるため、Worker は代わりにワークフロータスクを失敗させます。Server はそのタスクを再び提供し、その型を知っている Worker が引き受けられます。

## イベントエンベロープ {#event-envelopes}

同じ保存済みイベントは、2種類のエンベロープのいずれかで読み手に届きます。

**Worker 履歴。** ワークフロータスクのポーリングは `history_events` を持ち、`POST /api/worker/workflow-tasks/{task_id}/history` が続きのページを提供します。各イベントは次のとおりです。

| メンバー | 型 | 意味 |
| --- | --- | --- |
| `id` | string | イベントの ID。 |
| `sequence` | integer | 実行の履歴におけるイベントの位置。1から始まる。 |
| `event_type` | string | このページにある型のいずれか。 |
| `payload` | object | イベントのメンバー。 |
| `recorded_at` | string または null | `2026-12-20T10:15:30.123456Z` のような、マイクロ秒付きの RFC 3339 時刻。時刻のないインポート済みイベントでは null。 |
| `workflow_task_id` | string または null | イベントが記録されたタスク。 |
| `workflow_command_id` | string または null | イベントが属するコマンド（開始、シグナル、更新、キャンセルなど）。 |
| `namespace` | string | 実行の名前空間。 |

Worker 履歴では、ペイロード値（`arguments`、`result`、`output`、`value`、`command.payload`、`activity.arguments`、`activity.result`、`exception.details`）は常に [ペイロードエンベロープ](./avro-value-protocol.md) `{"codec": "avro", "blob": ...}`、または[外部ペイロード参照](./server-api-reference.md#external-payload-reference-envelope)です。

**コントロールプレーン履歴。** `GET /api/workflows/{workflow_id}/runs/{run_id}/history` は `{workflow_id, run_id, events, next_page_token}` を返し、各イベントは次のとおりです。

| メンバー | 型 | 意味 |
| --- | --- | --- |
| `sequence` | integer | イベントの位置。 |
| `event_type` | string | イベント型。 |
| `timestamp` | string または null | Worker 履歴で `recorded_at` と呼ぶものと同じ時刻。 |
| `principal` | object または null | イベントが記録するコマンドの呼び出し元の `{type, id, label}`。 |
| `payload` | object | イベントのメンバー。 |

コントロールプレーン履歴には `id`、`workflow_task_id`、`workflow_command_id`、`namespace` がありません。次のページを得るには、応答の `next_page_token` を同じ名前のクエリパラメータとして送ります。

**スケジュール履歴。** スケジュールのライフサイクルイベントは、どの実行の履歴にも含まれません。`GET /api/schedules/{schedule_id}/history` がそれらを `{schedule_id, namespace, events, next_cursor, has_more}` として提供し、各イベントは `id, sequence, event_type, payload, workflow_instance_id, workflow_run_id,
recorded_at` を持ちます。`ScheduleTriggered` は、スケジュールの履歴と、それが開始した実行の履歴の両方に書き込まれます。

### スナップショット {#snapshots}

一部のペイロードはスナップショットも持ち、読み手はそれを表示に使います。リプレイには必要ありません。

- `task`: イベントが記録されたワークフロー、アクティビティ、タイマーのタスク。`id`、`type`、`status`、`attempt_count`、`repair_count`、`queue`、`connection`、および設定されている場合はリースとディスパッチの時刻を持つ。
- `command`: イベントが記録するコントロールプレーンのコマンド。`id`、`sequence`、`type`、`status`、`outcome`、コマンドが入力を持っていた場合は `payload` エンベロープ、呼び出し元の `principal_*`、`request_*`、`correlation_id` メンバーを持つ。

### 後付けの `workflow_sequence` メンバー {#late-workflow-sequence}

Worker 履歴では、シグナルが適用済みの `SignalReceived` イベントは、ペイロードメンバーをもう1つ持ちます。それが `workflow_sequence` で、そのシグナルを適用した `SignalApplied` イベントのシーケンスです。このメンバーは、Worker が読む履歴にその適用が含まれた時点で現れ、以後は変わりません。保存されたイベント自体は変わらないため、コントロールプレーン履歴と履歴エクスポートではこのメンバーなしで表示されます。キャッシュした `SignalReceived` を新しいページと比較する Worker は、2つの形式を同じイベントとして扱います。[ページ分割された履歴](./worker-protocol.md#paginated-history)を参照してください。

### ワークフロータスク {#wakes}

以下の「実行にワークフロータスクを与える」とは、Server が実行のワークフロータスクを作成するか、既存の準備済みタスクに合流させることを意味します。ワークフロータスクの完了中に書き込まれたイベントはそのターンの一部であり、独自のタスクを与えません。

`all` の[並列グループ](./workflow-task-commands.md#parallel-groups)内では、メンバーの終了イベントがタスクを与えるのは、グループの結果が決まったときだけです。メンバーのイベントは、グループフィールド `parallel_group_id`、`parallel_group_kind`、`parallel_group_mode`、`parallel_group_base_sequence`、`parallel_group_size`、`parallel_group_index`、`parallel_group_path`、および設定されている場合は `parallel_group_policy` と `selection_member_*` フィールドを持ちます。以下ではこれらをグループフィールドと呼びます。

## 開始とクローズ {#start-and-close}

### `StartAccepted` {#startaccepted}

開始要求が受理されたときに書き込まれます。新しい実行が開始した場合、`use_existing` の開始がアクティブな実行を返した場合、実行が redrive された場合です。

ペイロード: `workflow_instance_id`、`workflow_run_id`、`workflow_type`、`workflow_class`、`workflow_command_id`、`memo`、`business_key`、`visibility_labels`、`search_attributes`、`outcome`（`started_new`、`returned_existing_active` または `redriven`）。返された実行は `rejection_reason: null` も持ちます。独自のワークフロータスクはありません。

### `StartRejected` {#startrejected}

同じワークフロー ID での開始が重複として拒否されたときに、既存の実行に書き込まれます。

ペイロード: `outcome: "rejected_duplicate"` と `rejection_reason: "instance_already_started"` を伴う `StartAccepted` のメンバー。

ワークフロータスクは与えません。

`StartRejected` と 2 つ目の `StartAccepted` はステップではなく、リプレイはどちらも読み飛ばします。開いている実行の履歴のどこにでも現れることがあり、1 つのステップのイベントの間に入ることもあります。実行が閉じた後に開始が拒否されると、終了イベントの後ろに `StartRejected` が追加されます。

### `WorkflowStarted` {#workflowstarted}

実行の最初のイベントとして、最初のワークフロータスクとともに書き込まれます。

ペイロード: `workflow_instance_id`、`workflow_run_id`、`workflow_type`、`workflow_class`、`workflow_command_id`、および設定されている場合は `memo`、`business_key`、`search_attributes`、`visibility_labels`、`compatibility`、`execution_timeout_seconds`、`run_timeout_seconds`、`execution_deadline_at`、`run_deadline_at`、`workflow_timeout_limits`、`timeout_cleanup`（`{allowance_seconds, work_deadlines}`）、`workflow_definition_fingerprint`。

実行の Worker がコマンド契約を登録している場合、実行の契約がここに記録されます。`declared_signals`、`declared_signal_contracts`、`declared_queries`、`declared_query_contracts`、`declared_updates`、`declared_update_contracts`、`declared_update_validators`、`declared_entry_method`、`declared_entry_mode`、`declared_entry_declaring_class` です。[ワークフロータスク内のシグナルと更新](./worker-protocol.md#signal-delivery-tasks)を参照してください。

子の実行は `parent_workflow_instance_id`、`parent_workflow_run_id`、`parent_sequence`、`workflow_link_id`、`child_call_id`、`retry_policy`、`timeout_policy` を加え、再試行された子はさらに `retry_attempt` と `retry_of_child_workflow_run_id` を加えます。継続された実行は `continued_from_run_id`、`workflow_link_id`、任意の `build_transition` を加えます。redrive された実行は `continued_from_run_id`、`resume_step_sequence`、`recovery_kind: "redrive"`、`replayed_started_at` を加えます。

### `WorkflowCompleted` {#workflowcompleted}

[`complete_workflow`](./workflow-task-commands.md#complete_workflow) が書き込みます。実行を閉じます。

ペイロード: `output`（エンベロープ）、`payload_codec: "avro"`、および `type: "complete_workflow"`、`source: "worker_protocol"`、Worker のプリンシパルを持つ `command`。

実行のキャンセルが[間に合わなかった](../features/cancel-and-terminate.md#status-and-history)場合は、`cancellation_too_late` にその `request_id`、`requested_at`、`reason` が入ります。

### `WorkflowFailed` {#workflowfailed}

[`fail_workflow`](./workflow-task-commands.md#fail_workflow) が書き込みます。実行を閉じます。

ペイロード: `failure_id`、`source_kind: "workflow_run"`、`source_id`、`failure_category`、`non_retryable`、`exception_type`、`exception_class`、`message`、`exception`、および `type: "fail_workflow"` を持つ Worker の帰属情報 `command`。任意: `failed_step_kind: "activity"` を伴う `failed_step_sequence`。

実行のキャンセルが[間に合わなかった](../features/cancel-and-terminate.md#status-and-history)場合は、`cancellation_too_late` にその `request_id`、`requested_at`、`reason` が入ります。

### `WorkflowContinuedAsNew` {#workflowcontinuedasnew}

[`continue_as_new`](./workflow-task-commands.md#continue_as_new) が書き込みます。実行を閉じ、次の実行は独自の `WorkflowStarted` で開始します。

ペイロード: `sequence`、`continued_to_run_id`、`continued_to_run_number`、`workflow_link_id`、`closed_reason: "continued"`、任意の `build_transition`。

### `WorkflowTimedOut` {#workflowtimedout}

実行の実行期限または実行単位の期限を過ぎたときに書き込まれます。期限後の実行の次の Worker 呼び出し時、[タイムアウトクリーンアップ](../features/cancel-and-terminate.md)を持つ実行に対するバックグラウンドのスイープ時、またはタイムアウトクリーンアップの終了時です。実行を閉じます。

ペイロード: `failure_id`、`timeout_kind`（`execution_timeout` または `run_timeout`）、`failure_category: "timeout"`、`message`、`exception_type: "workflow_timed_out"`、`execution_deadline_at`、`run_deadline_at`、任意の `timeout_cleanup` と `cancellation_cleanup`。

### `WorkflowTimeoutCleanupStarted` {#workflowtimeoutcleanupstarted}

タイムアウトクリーンアップの猶予を持つ実行が作業期限に達したときに書き込まれます。実行は直ちに閉じる代わりに、キャンセル要求とクリーンアップの時間を得ます。

ペイロード: `workflow_command_id`、`timeout_kind`、`work_deadline_at`、`cleanup_deadline_at`、`hard_deadline_at`、`detected_at`。

### `CancelRequested` {#cancelrequested}

キャンセルされた実行にクリーンアップするものがないときに書き込まれます。まだどの Worker も受け取っていないか、単独で開始されたアクティビティの場合です。直ちに `WorkflowCancelled` が続きます。

ペイロード: `workflow_command_id`、`workflow_instance_id`、`workflow_run_id`、`command_type: "cancel"`、任意の `reason`。

### `WorkflowCancelled` {#workflowcancelled}

実行がキャンセルとして閉じるときに書き込まれます。`CancelRequested` の直後、またはクリーンアップの終了時です。実行を閉じます。

ペイロード: `workflow_instance_id`、`workflow_run_id`、`failure_id`、`failure_category`、`closed_reason`、`exception_type: "workflow_cancelled"`、`message`、任意の `reason`。`closed_reason` は `cancelled` で、制限時間が過ぎた場合は `cleanup_timed_out`、クリーンアップがエラーで終了した場合は `cleanup_failed` です。クリーンアップ後のクローズでは、`request_id`、`outcome`（`completed`、`deadline_expired`、`failed`、`not_delivered` または `unavailable`）、`cleanup_deadline_at`、`delivery_history_event_id`、`delivery_sequence`、`finished_at` を持つ `cancellation_cleanup` が加わります。`outcome` が `failed` の場合は `failure` も含まれ、エラーの `type` と `message`、アクティビティが原因であれば `activity_execution_id`、`activity_type`、`sequence` を持ちます。

### `TerminateRequested` {#terminaterequested}

`POST /api/workflows/{workflow_id}/terminate`、または親の `terminate` 親クローズポリシーが書き込みます。直ちに `WorkflowTerminated` が続きます。

ペイロード: `workflow_command_id`、`workflow_instance_id`、`workflow_run_id`、`command_type: "terminate"`、任意の `reason`。

### `WorkflowTerminated` {#workflowterminated}

`TerminateRequested` の直後に書き込まれます。クリーンアップなしで実行を閉じます。

ペイロード: `workflow_instance_id`、`workflow_run_id`、`failure_id`、`failure_category`、`closed_reason: "terminated"`、`exception_type: "workflow_terminated"`、`message`、任意の `reason`。

### `ArchiveRequested` {#archiverequested}

閉じた実行に対して `POST /api/workflows/{workflow_id}/runs/{run_id}/archive` が書き込みます。

ペイロード: `workflow_command_id`、`workflow_instance_id`、`workflow_run_id`、`command_type: "archive"`、`outcome`（`archived` または `archive_not_needed`）、任意の `reason`。

### `WorkflowArchived` {#workflowarchived}

実行がまだアーカイブされていなかった場合に、`ArchiveRequested` の後に書き込まれます。

ペイロード: `workflow_instance_id`、`workflow_run_id`、`archive_command_id`、任意の `reason`。

### `RepairRequested` {#repairrequested}

修復要求によって、または Worker がシャットダウンしてそのリース中のタスクが修復されるときに書き込まれます。

ペイロード: `workflow_command_id`、`workflow_instance_id`、`workflow_run_id`、`command_type: "repair"`、`outcome`（`repair_dispatched` または `repair_not_needed`）、`liveness_state`、`wait_kind`、`task_id`、`task_type`。

## 協調キャンセル {#cooperative-cancellation}

[協調キャンセル](../features/cancel-and-terminate.md)を参照してください。

### `CooperativeCancellationRequested` {#cooperativecancellationrequested}

`POST /api/workflows/{workflow_id}/cancel`、子に届いた親のキャンセルまたはクローズ、`cancel_other` を指定したスケジュール、またはタイムアウトクリーンアップの開始によって書き込まれます。実行にワークフロータスクを与えます。

ペイロード: `workflow_command_id`、`workflow_instance_id`、`workflow_run_id`、`command_type: "request_cancellation"`、`cleanup_deadline_at`、任意の `reason`、および `cancellation`。これはキャンセルコンテキストで、`schema`、`request_id`、`root_request_id`、`root_workflow_instance_id`、`root_workflow_run_id`、`parent_request_id`、`reason`、`requester`、`source`、`requested_at`、`cleanup_deadline_at`、`lineage`、タイムアウトの場合は `cause` を持ちます。

### `CooperativeCancellationDelivered` {#cooperativecancellationdelivered}

Worker が待機中の操作にキャンセルを配信するとき、またはキャンセルされたスコープのエラーが最も外側のスコープを出る場所で（`call_kind: "cancellation_scope"`）、`POST /api/worker/workflow-tasks/{task_id}/deliver-cancellation` が書き込みます。

ペイロード: `workflow_command_id`、`workflow_run_id`、`sequence`、`call_kind`、`cancellation`、任意の `sequence_span`、`operation_sequence`、`operation_sequence_span`。

### `ParentCloseCancellationRequested` {#parentclosecancellationrequested}

自身のキャンセル要求を持たずに閉じる親に、`request_cancellation` 親クローズポリシーを適用する前に一度だけ書き込まれます。

ペイロード: `parent_terminal_history_event_id`、`parent_terminal_event_type`、および `source: "parent_close_policy"` を持つ `cancellation`。

### `ParentClosePolicyApplied` {#parentclosepolicyapplied}

完了、失敗、キャンセル、終了、タイムアウトによって閉じた親に、親クローズポリシーが適用された開いている子ごとに一度書き込まれます。continue-as-new はポリシーを適用しません。

ペイロード: `child_instance_id`、`child_run_id`、`policy`、`reason`。`request_cancellation` の場合は `request_id` と `cancellation` も持ちます。

### `ParentClosePolicyFailed` {#parentclosepolicyfailed}

ポリシーを適用できなかったときに、`ParentClosePolicyApplied` の代わりに書き込まれます。

ペイロード: `child_instance_id`、`child_run_id`、`policy`、`reason`、`error`。`request_cancellation` の場合は `request_id`、`request_diagnostics`、`cancellation: null` も持ちます。

## キャンセルスコープ {#cancellation-scopes}

[キャンセルスコープのルート](./workflow-task-commands.md#cancellation-scope-routes)を参照してください。各ペイロードの `schema` がそのバージョンを示します。

### `CancellationScopeOpened` {#cancellationscopeopened}

`cancellation-scopes/open` ルートが書き込みます。繰り返された要求は何も記録しません。

ペイロード: `schema: "durable-workflow.cancellation-scope/v1"`、`workflow_run_id`、`sequence`、`scope_id`、`parent_scope_id`（既定は `root`）、`shield_parent`。

### `ScopeCancellationRequested` {#scopecancellationrequested}

[`request_scope_cancellation`](./workflow-task-commands.md#request_scope_cancellation) がコマンドのステップとして書き込みます。

ペイロード: `schema: "durable-workflow.scope-cancellation-request/v1"`、`workflow_run_id`、`sequence`、`scope_id`、`request_outcome`（`accepted` または `existing`）、`request_id`、`request_history_event_id`、`reason`、`cleanup_timeout_seconds`、更新のハンドラーが要求した場合は `update_id`。`accepted` の要求は、実行に開いたワークフロータスクがなければ、ワークフロータスクを与えます。

### `CancellationScopeRequested` {#cancellationscoperequested}

キャンセルが届くスコープごとに書き込まれます。対象は、`request_scope_cancellation` が指定したスコープ、準備中のスコープ内にあるシールドされていないスコープ、実行が協調キャンセル要求を受けたときのルート内のスコープ、タイムアウトクリーンアップが届いたスコープです。

ペイロード: `schema: "durable-workflow.cancellation-scope-request/v1"`、`workflow_run_id`、`scope_id`、`parent_scope_id`（直接の要求では null）、`request_id`、`cancellation`。ワークフローがこのスコープ、またはそれを含むスコープを自分でキャンセルした場合は `cleanup_timeout_seconds` も含みます。実行に準備済みまたはリース中のワークフロータスクがなければ、`resume_source_kind: "cancellation_scope_request"` を持つワークフロータスクを与えます。

### `CancellationScopeRequestConflicted` {#cancellationscoperequestconflicted}

すでにキャンセル要求を持つスコープが、別のルート要求から要求を引き継いだときに書き込まれます。最初の要求が引き続き有効です。

ペイロード: `schema`、`workflow_run_id`、`scope_id`、`parent_scope_id`、`reason: "cancellation_root_conflict"`、`accepted_cancellation`、`incoming_cancellation`。

### `CancellationScopeDeliveryPrepared` {#cancellationscopedeliveryprepared}

`cancellation-scopes/prepare` ルートが書き込みます。配信がキャンセルするメンバーを確定します。

ペイロード: `schema: "durable-workflow.cancellation-scope-preparation/v5"`、`workflow_run_id`、`scope_id`、`request_id`、`cancellation`、`sequence`、`call_kind`、`sequence_span`、`operation_sequence`、`operation_sequence_span`、`authority_deadline_at`、Worker が[求めた場合](./workflow-task-commands.md#cancellation-scope-routes)の `cleanup_ends_at`、およびメンバーリスト `activity_members`、`timer_members`、`wait_members`、`child_members`、`descendant_members`。

### `CancellationScopeDelivered` {#cancellationscopedelivered}

メンバーのキャンセルイベントの後に、`cancellation-scopes/deliver` ルートが書き込みます。

ペイロード: メンバーリストを除いた準備のメンバーに、`schema: "durable-workflow.cancellation-scope-delivery/v1"` と `preparation_history_event_id` を加えたもの。

## アクティビティ {#activities}

アクティビティイベントは共通のアクティビティペイロードを持ちます。`activity_execution_id`、`activity_type`、`activity_class`、`sequence` と、`id`、`idempotency_key`、`sequence`、`type`、`class`、`activity_type`、`status`、`attempt_count`、`attempt_id`、`queue`、`payload_codec`、`closed_at`、`exception`、`local_activity`、および設定されている場合は `arguments`、`retry_policy`、`cancellation_policy`、`cancellation_scope_id`、`worker_session`、`started_at`、`last_heartbeat_at`、各期限を持つ `activity` オブジェクトです。グループのメンバーではグループフィールドが加わります。[`record_local_activity`](./workflow-task-commands.md#record_local_activity) によるイベントは、`execution_mode: "local"`、`local_activity: true`、`workflow_task_id` も持ちます。

### `ActivityScheduled` {#activityscheduled}

[`schedule_activity`](./workflow-task-commands.md#schedule_activity)、スタンドアロンのアクティビティ開始、ローカルアクティビティによって書き込まれます。ワークフロータスクではなく、アクティビティタスクを作成します。

ペイロード: アクティビティペイロードと、任意の `grouped_workflow_turn_inputs_required: true`。

### `ActivityStarted` {#activitystarted}

試行が開始したときに書き込まれます。アクティビティのポーリングがそれをリースした場合、または `admit` ルートがそれを受け入れた場合です。

ペイロード: `status: "running"` のアクティビティペイロードに、`activity_attempt_id` と `attempt_number` を加えたもの。

### `ActivityHeartbeatRecorded` {#activityheartbeatrecorded}

受理されたアクティビティのハートビートごとに書き込まれます。拒否されたハートビートは何も記録しません。

ペイロード: アクティビティペイロード、`activity_attempt_id`、`attempt_number`、`heartbeat_at`、`lease_expires_at`、`progress`（`message`、`unit`、`current`、`total`、`details`。いずれも任意）、`activity_attempt`（`id`、`attempt_number`、`status`、`task_id`、`lease_owner`、`last_heartbeat_at`、`lease_expires_at`、`started_at`）。

### `ActivityRetryScheduled` {#activityretryscheduled}

試行が失敗またはタイムアウトし、再試行ポリシーが次の試行を許すときに書き込まれます。通常のアクティビティの再試行は、ワークフロータスクではなく新しいアクティビティタスクを作成します。

履歴には、アクティビティの最初の 10 回の試行と最後の試行が残ります。最後の `ActivityStarted` は、その間の試行を `attempts_not_recorded`（`first`、`last`）で示し、アクティビティを終わらせるイベントは最後のエラーを `last_failure`（`attempt`、`kind`、`type`、`message`、`at`）に持ちます。

ペイロード: アクティビティペイロード、`activity_attempt_id`、`retry_task_id`、`retry_of_task_id`、`retry_available_at`、`retry_backoff_seconds`、`retry_after_attempt_id`、`retry_after_attempt`、`max_attempts`、`retry_policy`、`exception_type`、`exception_class`、`message`、`code`、`exception`、`activity_attempt`。タイムアウトでは `timeout_kind` が、リースの喪失では `failure_reason`、`lease_expires_at`、`lease_owner`、`retry_reason` が加わります。

### `ActivityCompleted` {#activitycompleted}

アクティビティ Worker が結果を報告したとき、またはローカルアクティビティが完了したときに書き込まれます。実行にワークフロータスクを与えます。

ペイロード: `status: "completed"` のアクティビティペイロード、`activity_attempt_id`、`attempt_number`、`result`（エンベロープ）、`payload_codec: "avro"`。

### `ActivityFailed` {#activityfailed}

試行が失敗し、再試行が続かないときに書き込まれます。再試行不可の失敗、最後の試行、構造上の上限を超える結果、リースの喪失です。実行にワークフロータスクを与えます。

ペイロード: アクティビティペイロード、`activity_attempt_id`、`attempt_number`、`failure_id`、`failure_category`（`activity`、`structural_limit` または `internal`）、`non_retryable`、`exception_type`、`exception_class`、`message`、`code`、`exception`、および任意の `exception.causes`。

アクティビティの Worker が失われた場合、`failure_reason` は `lease_expired` または `worker_deregistered`、`exception_type` は `activity_lease_expired` になります。ローカルアクティビティの場合、`exception_type` は `interrupted` です。

### `ActivityTimedOut` {#activitytimedout}

アクティビティのタイムアウトが発火し、再試行が続かないときに書き込まれます。実行にワークフロータスクを与えます。

ペイロード: アクティビティペイロード、`activity_attempt_id`、`attempt_number`、`failure_id`、`failure_category: "timeout"`、`timeout_kind`（`schedule_to_start`、`start_to_close`、`schedule_to_close` または `heartbeat`）、`message`、`exception_type: "activity_timed_out"`、`schedule_deadline_at`、`close_deadline_at`、`schedule_to_close_deadline_at`、`heartbeat_deadline_at`。

### `ActivityCancelled` {#activitycancelled}

開いているアクティビティがキャンセルされたときに書き込まれます。実行がキャンセル、終了、タイムアウトした場合や自ら閉じた場合、協調キャンセルがそのアクティビティに配信された場合、`cancel_remaining` グループや [`cancel_selection_operation`](./workflow-task-commands.md#cancel_selection_operation) がそれをキャンセルした場合、キャンセルスコープの配信がそれに届いた場合です。独自のワークフロータスクはありません。

ペイロード: `status: "cancelled"` のアクティビティペイロード、`activity_attempt_id`、`attempt_number`、`cancelled_at`、`activity_attempt`、および原因に応じて `workflow_command_id`、`cancellation_reason`（自らのクローズでは `run_closed`）、`cancellation_scope` または `parallel_group_cancellation`。

### `ActivityCancellationAcknowledged` {#activitycancellationacknowledged}

アクティビティ Worker が `POST /api/worker/activity-tasks/{task_id}/acknowledge-cancellation` でキャンセルを確認したとき、または試行がキャンセルされた後に結果を報告したときに書き込まれます。それを待っていた保留中のキャンセル配信は、その後に進めます。

ペイロード: `sequence`、`activity_execution_id`、`activity_attempt_id`、`lease_owner`、`cancellation_history_event_id`、`request_id`、`root_request_id`、`cleanup_deadline_at`、`callback_state: "stopped"`、`evidence_source`、`acknowledged_at`、`cleanup_ends_at`、`received_after_deadline`。`received_after_deadline` は `cleanup_ends_at` を基準にします。

`evidence_source` は、待機が終わった理由を示します。

- **アクティビティが止まった：** `activity_worker`、`activity_result`、`workflow_worker`。
- **停止が確認されていない**ため、アクティビティがまだ動いている可能性がある： `lease_expired`、`heartbeat_timeout`、`start_to_close_timeout`、`schedule_to_close_timeout`、`wait_limit`。[ワークフローが待つ時間](../features/cancel-and-terminate.md#wait-limit)を参照してください。

## タイマー {#timers}

### `TimerScheduled` {#timerscheduled}

[`start_timer`](./workflow-task-commands.md#start_timer) によって、またシグナル待機や条件待機のタイムアウトのために書き込まれます。ワークフロータスクではなく、タイマーを作成します。

ペイロード: `timer_id`、`sequence`、`delay_seconds`、`fire_at`、および設定されている場合は `cancellation_scope_id`、`cancellation_cleanup`、グループフィールド。待機のタイムアウトでは、`timer_kind`（`signal_timeout` または `condition_timeout`）、待機の識別メンバーが加わります。

### `TimerFired` {#timerfired}

タイマーの期限が来たとき、または待機タイムアウトが `0` の場合は直ちに書き込まれます。実行にワークフロータスクを与えます。

ペイロード: `timer_id`、`sequence`、`delay_seconds`、`fire_at`、`fired_at`、および待機のタイムアウトでは `timer_kind`、`signal_wait_id`、`signal_name`、待機の識別メンバー、さらにグループフィールド。

### `TimerCancelled` {#timercancelled}

開いているタイマーがキャンセルされたときに書き込まれます。その待機が満たされたかシグナルを得た場合、`cancel_remaining` グループや `cancel_selection_operation` がそれをキャンセルした場合、実行が閉じたかキャンセル、終了、タイムアウトした場合、キャンセルスコープの配信がそれに届いた場合です。

ペイロード: `timer_id`、`sequence`、`delay_seconds`、`fire_at`、`cancelled_at`、および設定されている場合は `timer_kind`、待機の識別メンバー、グループフィールド、`parallel_group_cancellation`、`cancellation_scope`。

## シグナル {#signals}

### `SignalReceived` {#signalreceived}

実行がシグナルを受理したときに書き込まれます。コントロールプレーンから、[`signal_external_workflow`](./workflow-task-commands.md#signal_external_workflow) から、または continue-as-new によって次の実行に引き継がれた場合です。受け入れ時に拒否されたシグナルは何も記録しません。ワークフロータスクが続くかどうかは[ワークフロータスク内のシグナルと更新](./worker-protocol.md#signal-delivery-tasks)で説明しています。

ペイロード: `workflow_command_id`、`signal_id`、`workflow_instance_id`、`workflow_run_id`、`signal_name`、`signal_wait_id`、`arguments`（エンベロープ）、`payload_codec`。Worker 履歴では、後付けの [`workflow_sequence`](#late-workflow-sequence) も持ちます。

### `SignalApplied` {#signalapplied}

Server がワークフロータスクを渡すとき、それまでに届いて実行が受け取るシグナルごとに書き込まれます。[ワークフロータスク内のシグナルと更新](./worker-protocol.md#signal-delivery-tasks)を参照してください。

ペイロード: `workflow_command_id`、`signal_id`、`signal_name`。開いているシグナル待機がシグナルを受け取る場合は、`signal_wait_id`、`sequence`、グループフィールドが加わります。引数は、同じ `signal_id` の `SignalReceived` にあります。

### `SignalRejected` {#signalrejected}

ワークフローが受け取らないシグナルについて書き込まれます。次の2つの場合があります。

- **シグナルを適用する前に実行が閉じた場合。** `rejection_reason` は `run_closed_before_signal_applied`、`terminal_reason` は `completed`、`continued`、`failed`、`cancelled`、`terminated` または `timed_out` です。
- **シグナルがワークフローに合わないと Worker が報告した場合。** `rejection_reason` は `invalid_signal_arguments` で、`withdrawn_history_sequences` は無効になったイベントを示します。リプレイではこれらのイベントを除きます。

受け入れ時に拒否されたシグナルはここには記録されません。

ペイロード: `workflow_command_id`、`signal_id`、`signal_name`、`signal_wait_id`、`command_sequence`、`rejection_reason`、および `terminal_reason` または `withdrawn_history_sequences`。

### `SignalWaitOpened` {#signalwaitopened}

[`open_signal_wait`](./workflow-task-commands.md#open_signal_wait) が書き込みます。

ペイロード: `signal_name`、`signal_wait_id`、`sequence`、および設定されている場合は `timeout_seconds`、`cancellation_scope_id`、グループフィールド。

### `SignalWaitCancelled` {#signalwaitcancelled}

キャンセルスコープの配信が開いているシグナル待機をキャンセルしたときに書き込まれます。

ペイロード: `signal_name`、`signal_wait_id`、`sequence`、`timeout_seconds`、任意の `timer_id`、`cancelled_at`、`cancellation_scope`（`schema: "durable-workflow.scoped-wait-cancellation/v1"`、`workflow_run_id`、`scope_id`、`request_id`、`request_history_event_id`、`preparation_history_event_id`、`cancellation`、`authority_deadline_at`）。

### `ExternalSignalRequested` {#externalsignalrequested}

[`signal_external_workflow`](./workflow-task-commands.md#signal_external_workflow) が書き込みます。

ペイロード: `sequence`、`target_workflow_instance_id`、`target_workflow_run_id`、`signal_name`、`arguments`（エンベロープ）、`payload_codec: "avro"`、`request_id`。

### `ExternalSignalDelivered` {#externalsignaldelivered}

対象がシグナルを受け入れたときに、同じ完了の中で書き込まれます。送信側にワークフロータスクを与えます。

ペイロード: `sequence`、`target_workflow_instance_id`、`target_workflow_run_id`、`signal_name`、`request_id`、`outcome: "delivered"`、`target_command_id`、`target_signal_id`、`retained`。

### `ExternalSignalFailed` {#externalsignalfailed}

対象がシグナルを受け入れなかったときに、同じ完了の中で書き込まれます。送信側にワークフロータスクを与えます。

ペイロード: `ExternalSignalDelivered` の識別メンバー、`outcome`（`rejected`、`target_not_found` または `target_closed`）、`reason`（たとえば `self_target`、`instance_not_found`、`run_not_found`、`run_not_active` または `runtime_reserved_signal`）、`message`、`target_command_id`。

### `MessageCursorAdvanced` {#messagecursoradvanced}

Server がシグナルや更新を適用するワークフロータスクを渡すとき、完了がワークフローストリームのカーソルを進めるとき、閉じる実行が保留中の更新を完了するときに書き込まれます。

ペイロード: `stream_key`（シグナルと更新では `instance:{workflow_id}`、ワークフローストリームではストリーム名）、`previous_position`、`new_position`。

## 更新 {#updates}

### `UpdateAccepted` {#updateaccepted}

実行が更新を受理したとき、または continue-as-new が次の実行へ引き継いだときに書き込まれます。開いているワークフロータスクがなければ、実行に一つ与えられます。Server が次に渡すタスクが更新を適用します。

ペイロード: `workflow_command_id`、`update_id`、`workflow_instance_id`、`workflow_run_id`、`update_name`、`arguments`（エンベロープ）、任意の `request_id`。

### `UpdateRejected` {#updaterejected}

更新が拒否されたときに書き込まれます。実行が閉じている、更新名が宣言されていない、引数が無効、構造上の上限に達した、またはバリデーターが拒否した場合です。

ペイロード: `workflow_command_id`、`update_id`、`workflow_instance_id`、`workflow_run_id`、`update_name`、`arguments`、任意の `validation_errors`。

### `UpdateApplied` {#updateapplied}

Server がワークフロータスクを渡すとき、それまでに届いた更新ごとに書き込まれます。[ワークフロータスク内のシグナルと更新](./worker-protocol.md#signal-delivery-tasks)を参照してください。

ペイロード: `workflow_command_id`、`update_id`、`workflow_instance_id`、`workflow_run_id`、`update_name`、`arguments`（エンベロープ）、および `sequence`（更新がその前に入るワークフローのステップ）。

### `UpdateCompleted` {#updatecompleted}

[`complete_update`](./workflow-task-commands.md#complete_update) が `result`（エンベロープ）とともに、[`fail_update`](./workflow-task-commands.md#fail_update) が失敗とともに書き込みます。更新が保留中のまま実行が閉じたときにも書き込まれます。

ペイロード: `workflow_command_id`、`update_id`、`workflow_instance_id`、`workflow_run_id`、`update_name`、`sequence`、および場合に応じて `result`、または `failure_id`、`failure_category`、`non_retryable`、`exception_type`、`exception_class`、`message`、`code`、`exception`。実行とともに閉じられた更新には `sequence` がなく、`failure_category: "application"`、`non_retryable: true`、`terminal_reason` が含まれます。

## 待機と選択 {#waits-and-selections}

### `ConditionWaitOpened` {#conditionwaitopened}

[`open_condition_wait`](./workflow-task-commands.md#open_condition_wait) によって書き込まれます。

ペイロード: `condition_wait_id`、`sequence`、および設定されている場合は `condition_key`、`condition_definition_fingerprint`、`timeout_seconds`、`cancellation_scope_id`、グループフィールド。

### `ConditionWaitSatisfied` {#conditionwaitsatisfied}

[`resolve_condition_wait`](./workflow-task-commands.md#resolve_condition_wait) によって書き込まれます。待機のタイムアウト用タイマーは取り消されます。

ペイロード: `condition_wait_id`、`sequence`、`history_sequence`、`resolved_at`、および設定されている場合は `condition_key`、`condition_definition_fingerprint`、`timer_id`、`timeout_seconds`、グループフィールド。

- `history_sequence` は、Worker が判断したときに持っていた履歴の最後のイベントです。
- `resolved_at` は、そのワークフロータスクの `started_at` です。待機の後は、これがワークフロー時刻になります。

Server 3.76.0 の履歴では、条件が偽のままだったシグナルの後にもこのイベントが現れることがあります。その場合は、同じ `condition_wait_occurrence_id` を持つ `ConditionWaitOpened` が続きます。その待機は開いたままでした。

### `ConditionWaitTimedOut` {#conditionwaittimedout}

Server はこのイベントをもう書き込みません。Server 3.76.0 は、タイムアウトが過ぎた一部の待機について書き込んでいました。過ぎたタイムアウトは、`timer_kind: "condition_timeout"` を含む `TimerFired` として現れます。

### `ConditionWaitCancelled` {#conditionwaitcancelled}

キャンセルスコープの配信または `cancel_remaining` グループが、開いている条件待機をキャンセルしたときに書き込まれます。

ペイロード: 待機の識別メンバー、`sequence`、`timeout_seconds`、任意の `timer_id`、グループフィールド、および `cancelled_at` と、スコープの場合は `cancellation_scope`、グループの場合は `parallel_group_cancellation`（`schema: "durable-workflow.parallel-group-cancellation/v1"`、`policy: "cancel_remaining"`、`failure_event_sequence`、`failed_member_index`）。

### `SelectionResolved` {#selectionresolved}

[選択](./workflow-task-commands.md#selections)の最初のメンバーが閉じたときに書き込まれます。実行にワークフロータスクを与えます。条件、または Server がタスクを渡すときに適用するシグナルが勝った場合、ワークフローはそのタスクで続行します。

ペイロード: `selection_group_id`、`selection_group_base_sequence`、`selection_group_size`、`member_key`、`member_index`、`member_base_sequence`、`member_size`、`operation_kind`、`operation_identity`、`outcome`（`completed` または `failed`）、`resolution_event_id`、`resolution_event_type`。

### `SelectionCandidateReady` {#selectioncandidateready}

Server はこのイベントをもう書き込みません。Server 3.76.0 は、選択のもう一方のメンバーである条件待機がまだ開いている間に、子またはタイマーが閉じたときに書き込んでいました。

### `SelectionOperationCancelled` {#selectionoperationcancelled}

負けたメンバーの `ActivityCancelled` または `TimerCancelled` の後に、[`cancel_selection_operation`](./workflow-task-commands.md#cancel_selection_operation) が書き込みます。

ペイロード: `selection_group_id`、`member_key`、`member_index`、`member_base_sequence`、`member_size: 1`、`operation_kind`、`operation_identity`、`cancelled_at`。

## 子ワークフロー {#child-workflows}

親における子のイベントは、`sequence`、`workflow_link_id`、`child_call_id`、`child_workflow_instance_id`、`child_workflow_run_id`、`child_workflow_class`、`child_workflow_type`、グループフィールドを共通に持ちます。

### `ChildWorkflowScheduled` {#childworkflowscheduled}

[`start_child_workflow`](./workflow-task-commands.md#start_child_workflow) が書き込みます。

ペイロード: 共通の子メンバー、`parent_close_policy`、`cancellation_policy`、`retry_policy`、`timeout_policy`、および設定されている場合は `cancellation_scope_id` と `requested_child_id`。

### `ChildRunStarted` {#childrunstarted}

子の実行が開始したときに書き込まれます。`ChildWorkflowScheduled` とともに、失敗した子が再試行されたとき、子が continue-as-new したときです。`await: "started"` で開始した子は、親にワークフロータスクを与えます。

ペイロード: 共通の子メンバー、`child_run_number`、`parent_close_policy`、および設定されている場合は `timeout_policy`、`execution_timeout_seconds`、`run_timeout_seconds`、`execution_deadline_at`、`run_deadline_at`、`retry_backoff_seconds`、`retry_attempt`、`retry_of_child_workflow_run_id`。

### `ChildWorkflowAwaited` {#childworkflowawaited}

完了が子の選択メンバーに対する `selection_handle` を持つときに書き込まれます。

ペイロード: `selection_handle`。

### `ChildRunCompleted` {#childruncompleted}

子の実行が完了したときに親に書き込まれます。親にワークフロータスクを与えます。

ペイロード: 共通の子メンバー、`child_run_number`、`child_status`、`closed_reason`、`closed_at`、`output` と `result`（どちらもエンベロープ）、`payload_codec: "avro"`。

### `ChildRunFailed` {#childrunfailed}

子の実行が失敗またはタイムアウトし、その再試行ポリシーが再試行を許さないときに親に書き込まれます。親にワークフロータスクを与えます。

ペイロード: 共通の子メンバー、`child_run_number`、`child_status`、`closed_reason`（タイムアウトでは `timed_out`）、`closed_at`、`failure_id`、`failure_category`、`exception_class`、`message`、および設定されている場合は `non_retryable`、`exception_type`、`exception`。

### `ChildRunCancelled` {#childruncancelled}

子の実行がキャンセルされたときに親に書き込まれます。親にワークフロータスクを与えます。

ペイロード: `ChildRunFailed` と同じ。`closed_reason` は子の実行自身の理由で、たとえば `cleanup_failed` です。

### `ChildRunTerminated` {#childrunterminated}

子の実行が終了されたときに親に書き込まれます。親にワークフロータスクを与えます。

ペイロード: `ChildRunFailed` と同じ。

### `ChildCancellationRequested` {#childcancellationrequested}

キャンセルが子に渡されたときに親に書き込まれます。`deliver-cancellation` ルート、`cancel_remaining` グループ、またはキャンセルスコープの配信によってです。

ペイロード: `sequence`、`policy`、`parent_request_id`、`root_request_id`、`cleanup_deadline_at`、`child_workflow_instance_id`、`child_workflow_run_id`、`child_request_id`、`child_root_request_id`、`child_cleanup_deadline_at`、`request_outcome`（`accepted`、`abandoned` または `already_terminal`）、`rejection_reason`、および原因に応じて `parallel_group_cancellation` または `cancellation_scope`。

### `ChildCancellationResolved` {#childcancellationresolved}

子がすでに閉じていたときに、`ChildCancellationRequested` の代わりに書き込まれます。

ペイロード: `ChildCancellationRequested` の要求メンバー、`child_status`（`completed`、`failed`、`cancelled` または `terminated`）、`child_terminal_history_event_id`、`child_terminal_event_type`、`reason`、スコープの場合は `cancellation_scope`。

## サービス操作 {#service-operations}

[サービス操作](./service-operations.md)を参照してください。サービス呼び出しのペイロードは、`sequence`、`service_call_id`、`workflow_instance_id`、`workflow_run_id`、`caller_workflow_instance_id`、`caller_workflow_run_id`、`caller_sdk_language`、`endpoint_name`、`service_name`、`operation_name`、`service_sdk_language`、`request_payload`、`response_payload`、`payload_codec: "avro"`、`operation_mode`、`wait_for`、`status`、`outcome`、`resolved_binding_kind`、`resolved_target_reference`、`linked_workflow_*` メンバー、`service_call`、`response_or_failure_surface` を共通に持ちます。終了イベントは、その呼び出しの `ServiceCallStarted` と同じ `sequence` を持ちます。

### `ServiceCallStarted` {#servicecallstarted}

呼び出しが受け入れられたときに、[`start_service_operation`](./workflow-task-commands.md#start_service_operation) が書き込みます。

### `ServiceCallCompleted` {#servicecallcompleted}

呼び出しが完了したときに、呼び出し元の実行に書き込まれます。呼び出し元にワークフロータスクを与えます。

### `ServiceCallFailed` {#servicecallfailed}

呼び出しが受け入れ時に拒否されたとき、または後で失敗したときに呼び出し元の実行に書き込まれます。後の失敗は呼び出し元にワークフロータスクを与えます。`exception_type`、`exception_class`、`message`、`code`、`exception` が加わります。

### `ServiceCallCancelled` {#servicecallcancelled}

呼び出しがキャンセルされたときに、呼び出し元の実行に書き込まれます。呼び出し元にワークフロータスクを与えます。`ServiceCallFailed` と同じ失敗メンバーが加わります。

## マーカーとメタデータ {#markers-and-metadata}

### `SideEffectRecorded` {#sideeffectrecorded}

[`record_side_effect`](./workflow-task-commands.md#record_side_effect) が書き込みます。

ペイロード: `sequence` と `result`（エンベロープ）。

### `VersionMarkerRecorded` {#versionmarkerrecorded}

[`record_version_marker`](./workflow-task-commands.md#record_version_marker) が書き込みます。

ペイロード: `sequence`、`change_id`、`version`、`min_supported`、`max_supported`、および段階的パッチの場合は `staged_workflow_patch: true`。

### `SearchAttributesUpserted` {#searchattributesupserted}

[`upsert_search_attributes`](./workflow-task-commands.md#upsert_search_attributes) が書き込みます。

ペイロード: `sequence`、`attributes`、`attribute_types`、`merged`。空のオブジェクトは `[]` として書き込まれます。

### `MemoUpserted` {#memoupserted}

[`upsert_memo`](./workflow-task-commands.md#upsert_memo) が書き込みます。

ペイロード: `sequence`、`entries`、`merged`。

### `SdkBehaviorFlagsActivated` {#sdkbehaviorflagsactivated}

完了の `sdk_behavior_flags` が、実行がまだ持っていないフラグを追加したときに書き込まれます。[SDK 動作フラグ](./server-api-reference.md#sdk-behavior-flags)を参照してください。

ペイロード: `schema_version: 1`、`turn_sequence`、`effective_history_sequence`、`added_sdk_behavior_flags`。

### `FailureHandled` {#failurehandled}

Native Server はこのイベントを書き込みません。PHP パッケージからインポートした履歴にだけ現れ、ワークフローコードが捕捉した失敗を示します。リプレイヤーはこれを受け入れて読み飛ばすべきです。

## スケジュール {#schedules}

これらのイベントは、`ScheduleTriggered` を除き、実行の履歴ではなくスケジュール履歴にあります。各ペイロードは `schedule` も持ちます。これは `id`、`schedule_id`、`status`、`overlap_policy`、`fires_count`、`skipped_trigger_count`、および設定されている場合は `namespace`、`next_fire_at`、`last_fired_at`、`paused_at`、`deleted_at`、`last_skipped_at`、`last_skip_reason`、`latest_workflow_instance_id`、`note` を持つスナップショットです。API を通じた変更では `command_context` が加わります。

### `ScheduleCreated` {#schedulecreated}

スケジュールが作成されたときに書き込まれます。ペイロード: `spec`、`action`、`overlap_policy`、`next_fire_at`。

### `ScheduleUpdated` {#scheduleupdated}

スケジュールが変更されたときに書き込まれます。ペイロード: `changed_fields`、`spec`、`action`、`overlap_policy`、`next_fire_at`。

### `SchedulePaused` {#schedulepaused}

スケジュールが一時停止されたときに書き込まれます。ペイロード: `paused_at` と任意の `reason`。

### `ScheduleResumed` {#scheduleresumed}

スケジュールが再開されたときに書き込まれます。ペイロード: `next_fire_at`。

### `ScheduleDeleted` {#scheduledeleted}

スケジュールが削除されたとき、または実行回数を使い切ったときに書き込まれます。ペイロード: `reason`（`deleted` または `max_runs_exhausted`）と `deleted_at`。

### `ScheduleTriggered` {#scheduletriggered}

スケジュールが発火したときに書き込まれます。スケジュール履歴では、ペイロードは `workflow_instance_id`、`workflow_run_id`、`outcome`、`effective_overlap_policy`、`trigger_number`、任意の `occurrence_time` を持ちます。開始された実行の履歴にも1つ書き込まれ、`schedule_id`、`schedule_ulid`、`overlap_policy`、`trigger_number`、任意の `cron_expression`、`timezone`、`occurrence_time` を持ち、continue-as-new をまたいで保持されます。

### `ScheduleTriggerSkipped` {#scheduletriggerskipped}

重複ポリシーが発火をスキップしたときに書き込まれます。ペイロード: `reason`、`skipped_trigger_count`、`last_skipped_at`。

## インポートされた履歴 {#imported-history}

PHP パッケージからインポートした実行は、`ActivityOutcomeRejected` と `ServiceOperationScheduled` を持つこともあります。Native Server はそれらをインポートされたとおりに保持し、自ら書き込むことはありません。

## 関連ページ {#related-pages}

- [ワークフロータスクコマンド](./workflow-task-commands.md): これらのイベントを記録するコマンド。
- [Worker プロトコル](./worker-protocol.md): ポーリング、履歴のページ、各タスクの再開コンテキスト。
- [Worker プロトコル OpenAPI](/platform-protocol-specs/worker-protocol-api.openapi.yaml)と[コントロールプレーン OpenAPI](/platform-protocol-specs/control-plane-api.openapi.yaml): イベントエンベロープのスキーマ。
