---
sidebar_position: 5
description: Durable Workflow Server が実行ごとに保留中の作業、ペイロード、メモ、検索属性、履歴トランザクション、リクエストサイズに適用する制限と、その設定、各拒否の報告方法を説明します。
---

# 構造上の制限 {#structural-limits}

構造上の制限は、一つのワークフロー実行が一度に保持または書き込める量に上限を設けます。これにより、
際限のないファンアウト、大きすぎるペイロード、メタデータの肥大化から Server を守ります。Server は
各制限を作業が入ってくる地点で、何かを記録する前に確認し、拒否する場合は機械可読な制限の種類、
現在の値、設定された上限を報告します。

## 制限と設定 {#limits-and-settings}

| 制限の種類 | 既定値 | 設定 | 上限を設ける対象 |
| --- | --- | --- | --- |
| `pending_activity_count` | 2,000 | `DW_V2_LIMIT_PENDING_ACTIVITIES` | 一つの実行で保留中または実行中のアクティビティ |
| `pending_child_count` | 1,000 | `DW_V2_LIMIT_PENDING_CHILDREN` | 一つの実行で開いている子ワークフロー |
| `pending_timer_count` | 2,000 | `DW_V2_LIMIT_PENDING_TIMERS` | 一つの実行で保留中のタイマー |
| `pending_signal_count` | 5,000 | `DW_V2_LIMIT_PENDING_SIGNALS` | 受信したものの、実行がまだ適用していないシグナル |
| `pending_update_count` | 500 | `DW_V2_LIMIT_PENDING_UPDATES` | 受け付けたものの、実行がまだ閉じていない更新 |
| `payload_size` | 2 MiB | `DW_V2_LIMIT_PAYLOAD_SIZE_BYTES` | シリアライズされた一つのペイロード |
| ペイロードのネスト | 1,024 段 | 固定 | 一つのペイロードの中で入れ子になったリストとマップ |
| `memo_size` | 256 KiB | `DW_V2_LIMIT_MEMO_SIZE_BYTES` | 実行のエンコードされたメモのマップ |
| `history_transaction_size` | 5,000 イベント | `DW_V2_LIMIT_HISTORY_TRANSACTION_SIZE` | 一つのワークフロータスクの完了が書き込む履歴イベント |
| `history_transaction_bytes` | 128 MiB | `DW_V2_LIMIT_HISTORY_TRANSACTION_BYTES` | 一つのワークフロータスクの完了が書き込む履歴のバイト数。既定値は完了サイズの上限の 4 倍です |
| `history_transaction_rows` | 20,000 | `DW_V2_LIMIT_HISTORY_TRANSACTION_ROWS` | 一つのワークフロータスクの完了が書き込む行数 |
| 並列グループのサイズ | 1,000 | 固定 | 一つの並列グループのメンバー |

値を `0` 以下にすると、その制限は無効になります。メモと検索属性には、以下で説明する
固定の上限もあります。

実行の履歴イベント数に固定の上限はありませんが、長い実行ではどのステップにも
時間がかかるようになります。Server は、5,000 イベント
（`DW_V2_CONTINUE_AS_NEW_EVENT_THRESHOLD`）または 5 MiB の履歴
（`DW_V2_CONTINUE_AS_NEW_SIZE_BYTES_THRESHOLD`）で
[continue-as-new](../features/continue-as-new.md) を推奨します。一定のステップ数の
後で継続するのが最善です。[履歴の使用量上限](../features/continue-as-new.md#history-budget)を参照して
ください。

## 適用 {#enforcement}

### 保留中のアクティビティ、子、タイマー {#pending-activities-children-and-timers}

実行がすでに上限に達しているときに、ワークフロータスクの完了がアクティビティ、子ワークフロー、
タイマーをスケジュールしようとすると、Server はその完了全体を `422`、
`reason: "structural_limit_exceeded"`、`limit_kind`、`current_value`、`configured_limit` で
拒否します。その完了の内容は何も記録されません。タスクをリプレイしても同じコマンドが生成される
ため、拒否は繰り返されます。たとえば項目をバッチで処理し、各バッチを待ってから次のバッチを
スケジュールする、あるいは作業を子ワークフローに移すなどして、ファンアウトを有界に保って
ください。

### 保留中のシグナルと更新 {#pending-signals-and-updates}

受信済みのシグナルをすでに `pending_signal_count` 件保持している実行に送られたシグナルは、
`409` と `reason: "structural_limit_exceeded"` で拒否されます。受け付けた更新を
`pending_update_count` 件保持している実行に送られた更新は、`structural_limit_exceeded`、
`structural_limit_kind`、`structural_limit_value`、`structural_limit_configured` で
却下されます。実行は開いたままで、ワークフローが追いついたら呼び出し元はリトライできます。

`request_id` を付けて送られ、拒否されたシグナルや更新は、その拒否を保持します。キーを再利用すると、
容量が空いた後でも元の拒否が返ります。新しい試行には新しいキーを使ってください。
[コマンドキー](../polyglot/server-api-reference.md#command-keys)を参照してください。

一つの実行を待つ[ストリームメッセージ](../features/message-streams.md)は、およそ 4,900 件未満に
してください。Go のワークフローは一つのタスクですべてを読み取ることができ、メッセージごとに一つの
イベントを書き込みます。一回の完了で書き込めるのは最大 5,000 イベントです
（`history_transaction_size`）。

### ペイロードのサイズ {#payload-size}

`payload_size` は、シリアライズされた一つのペイロードに上限を設けます。既定値は 2 MiB です。

- 引数が上限を超えるシグナルは `409` と `structural_limit_exceeded` で拒否され、更新は
  `structural_limit_exceeded` で却下されます。
- 上限を超えるアクティビティの結果は、`failure_category = structural_limit` でアクティビティを
  リトライなしに失敗させます。
- すべてのリクエストボディには `DW_MAX_PAYLOAD_BYTES` の上限もあるため、それより大きな開始や
  コマンドの引数は[リクエストの境界](#server-request-boundary-limits)で拒否されます。

上限内に収めるには、[データの受け渡し](../defining-workflows/passing-data.md#keep-payloads-small)で
説明しているように大きなデータを別の場所に保存して参照を渡すか、名前空間で
[外部ペイロードストレージ](../features/external-payload-storage.md)を有効にします。そうすると
SDK は名前空間のしきい値を超えるペイロードをアップロードし、検証可能な参照エンベロープを履歴に
記録するため、上限はバイト列ではなく参照に対して測られます。

### メモのサイズ {#memo-size}

実行のメモには固定の上限があります。キーは最大 100 個、各値はエンコード後に最大 10,240 バイト、
合計で 65,536 バイトです。`memo_size` はキーを含むエンコードされたマップを測り、合計を厳しく
することしかできません。既定値の 256 KiB では、固定の合計が先に適用されます。
一つの値の中でネストできるリストとマップは最大 24 段です。

開始、またはワークフローコードからの `upsert_memo` コマンドは、何かを書き込む前に、その書き込みの
結果として実行に残るメモに対して確認されます。`memo_size` を超えるメモは `422`、
`reason: "structural_limit_exceeded"`、`limit_kind: "memo_size"` で拒否され、固定の上限に
反するメモは `422` と `workflow_memo_validation_failed` で拒否されます。
[メモ](../features/memo.md)を参照してください。

### 履歴トランザクションのサイズ {#history-transaction-size}

一つのワークフロータスクの完了は、そのすべてのコマンドの履歴イベント、バイト、行を一つの
トランザクションで書き込みます。いずれかの履歴トランザクションの上限を超える完了は、`409`、
`reason: "history_transaction_limit_exceeded"`、`limit_kind`、`current_value`、
`configured_limit` で拒否され、その内容は何も記録されません。リプレイ中に読み取られたイベントは
数えられず、新しいイベントだけが数えられます。

これにより、一つのタスクで何千もの操作をスケジュールするワークフローを検出します。大きなバッチは
有界なチャンクに分けて処理し、各チャンクが別々のワークフロータスクで記録されるようにしてください。

### 検索属性のサイズ {#search-attribute-size}

検索属性には固定の上限があります。一つの実行で属性は最大 100 個、文字列の値は最大 2,048 文字、
keyword と keyword-list の値は最大 255 文字、合計で 65,536 バイトです。開始時には、各キーは
`DW_MAX_SEARCH_ATTRIBUTE_KEY_LENGTH` バイト（128）、各文字列の値は
`DW_MAX_SEARCH_ATTRIBUTE_VALUE_BYTES`（2,048）に制限されます。一つの名前空間に登録できる
カスタム属性は最大 `DW_MAX_SEARCH_ATTRIBUTES` 個（100）です。

開始または `upsert_search_attributes` コマンドは、何かを書き込む前に確認され、不正な値は `422` と
不正なフィールドで拒否されます。[検索属性](../features/search-attributes.md)を参照してください。

## 制限に達した実行はどうなるか {#failure-taxonomy}

実行は開いたままです。制限のために Server がワークフロータスクのステップを拒否すると、Worker は
タスクを失敗として報告し、その制限とタスクが必要とした量を示します。Server は自動的に再試行し、
[実行は何が問題かを示します](../monitoring.md#invalid-step)。どの試行も同じ量を必要とするので、
たとえばバッチを小さくするなど、ワークフローのコードを修正してください。実行はその時点から続きます。

ペイロードの上限を超えるアクティビティの結果は異なります。そのアクティビティは
`failure_category = structural_limit` で失敗し、ワークフローはそれを他のアクティビティの失敗と
同じように受け取ります。

## Server のリクエスト境界の制限 {#server-request-boundary-limits}

Server は、上記のどの確認よりも前に、各 HTTP リクエストにも上限を設けます。
`DW_MAX_PAYLOAD_BYTES`（2 MiB）を超えるボディは `413` と `reason: "payload_too_large"` で
拒否され、[128 文字のワークフロー ID](../defining-workflows/starting-workflows.md#choosing-a-caller-supplied-id)
などのフィールドの範囲に反するものは `422` で拒否されます。現在の値は、
`GET /api/cluster/info` の `limits` に公開されています。
[Server リクエストリファレンス](../polyglot/server-config-reference.md#server-request-boundary-limits)と
[Worker コマンドのフィールドの範囲](../polyglot/server-config-reference.md#native-worker-command-name-limits)を
参照してください。

### ワークフロータスクの完了サイズ {#workflow-task-completion-size}

ワークフロータスクの完了は `DW_MAX_PAYLOAD_BYTES` の 16 倍、既定では 32 MiB まで許され、
Server は正確な値を `limits.max_workflow_task_completion_bytes` として広告します。それより大きな
完了は、何かが記録される前に `413` と `limit_kind: "workflow_task_completion_bytes"` で拒否
されます。各コマンドの引数は、引き続きペイロードごとの上限を満たす必要があります。上限内に
収める方法については
[ワークフロータスクの完了サイズ](../polyglot/server-config-reference.md#workflow-task-completion-size)を
参照してください。
