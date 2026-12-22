---
title: Avro JSON Worker と JSON 専用の strict Worker
sidebar_label: Avro JSON Worker
description: バイナリ Avro の代わりに Avro JSON を読み書きする軽量な Worker と、バイナリを一切送られない strict Worker を実行します。
tags:
  - worker-protocol
  - external-workers
  - polyglot
keywords:
  - Avro JSON Worker
  - JSON 専用 Worker
  - strict Worker
  - Avro ライブラリを使わない Worker
---

# Avro JSON Worker と JSON 専用の strict Worker {#avro-json-and-strict-json-only-workers}

Durable Workflow のすべてのペイロードは、固定の [Avro Value スキーマ](/docs/polyglot/avro-value-protocol/)の値です。公式 SDK は、[Avro JSON にオプトイン](#first-party-sdks)しない限り、これをバイナリ Avro `{"codec":"avro","blob":"…"}` として送受信します。Avro ライブラリのない言語で書いたスクリプトのような軽量な Worker は、同じ値を Avro JSON で書いた形を代わりに使えます。

```json
{"codec": "avro-json", "value": {"value": {"durable_workflow.protocol.StringValue": {"string": "Ada"}}}}
```

Native Server 3.55.0 以降は、このような Worker を2種類扱います。

- **オプトインした Worker** は Avro JSON を要求し、Avro JSON を書き込みます。Server はレスポンスを変換できない場合にバイナリを送るため、この Worker はバイナリ Avro もデコードできる必要があります。
- **strict Worker** にはバイナリ Avro を一切送りません。Server は Avro JSON を送るか、何も送らずにバイナリを読める Worker のためにタスクを残します。strict Worker は Avro ライブラリをまったく必要としません。

どちらの場合も、ストレージ、履歴、エクスポート、リプレイはバイナリのままです。Server は HTTP の境界で変換し、SDK が書き込んだ場合と同じバイト列を、すべてのマップを書き込み側が送った順序のまま保存します。[マップの順序](#map-order)を参照してください。

## `dw scaffold` でスクリプトを生成する {#dw-scaffold}

strict Worker を用意する最も手早い方法は、`dw` 2.39.0 以降に書かせることです。bash か、標準ライブラリだけを使う Python で生成できます。

```bash
dw scaffold worker --lang=python --kind=activity --type=greet --queue=demo
dw scaffold worker --lang=bash --kind=workflow --type=greeting --queue=demo
dw scaffold client --lang=python --type=greeting --queue=demo
```

編集するのは `handle()` という1つの関数だけです。スクリプトの残りの部分は、このページの規則に従います。strict Worker として登録し、登録のたびに確認を検査し、アクティビティの実行中はリースを更新し、再登録が必要になるたびに待機時間を延ばします。スクリプトには Native Server 3.74.0 以降が必要で、以下の設定がオンになっている必要があります。`dw server:start-dev` では、これらの設定はオンです。オフの設定があれば、スクリプトがその名前を示します。すべてのオプションは [SDK を使わない Worker とクライアント](/docs/polyglot/cli-reference/#scaffold)を参照してください。

ほかの言語で Worker を書く場合や、スクリプトがなぜそのように動作するのかを知りたい場合は、このまま読み進めてください。

## スイッチと機能 {#switches-and-capabilities}

各スイッチは Native の起動時設定です。いずれも既定でオフで、`true`、`false`、`1`、`0` を受け付けます。それ以外の値では起動を拒否します。必要なスイッチがオフのままオンにしたスイッチがある場合も、起動を拒否します。

| 設定 | 導入バージョン | 有効にする内容 | 前提 |
| --- | --- | --- | --- |
| `DW_AVRO_JSON_ACTIVITY_ARGUMENTS_ENABLED` | 3.43.0 | 暫定のアクティビティポーリングで、アクティビティの `task.arguments` を Avro JSON にします。 | — |
| `DW_AVRO_JSON_ACTIVITY_WORKER_INPUT_ENABLED` | 3.55.0 | アクティビティ Worker が書き込む値で Avro JSON を受け付けます。完了の `result`、失敗の `failure.details`、ハートビートの `details` です。 | — |
| `DW_AVRO_JSON_STRICT_ACTIVITY_WORKERS_ENABLED` | 3.55.0 | strict アクティビティ Worker。 | 上記の2つのアクティビティ用スイッチ |
| `DW_AVRO_JSON_WORKFLOW_WORKER_INPUT_ENABLED` | 3.55.0 | ワークフロー Worker が書き込むすべてのペイロードで Avro JSON を受け付けます。ワークフロータスクの完了とチェックポイントのコマンド、アクティビティ継続の結果とコマンド、クエリの `result_envelope` です。 | — |
| `DW_AVRO_JSON_WORKFLOW_TASK_RESPONSES_ENABLED` | 3.55.0 | ワークフロータスクのレスポンスに含まれるすべてのペイロードを Avro JSON にします。ポーリング、履歴ページ、クエリタスクと更新検証タスク、付随するポーリング、継続の履歴です。 | `DW_AVRO_JSON_WORKFLOW_WORKER_INPUT_ENABLED` |
| `DW_AVRO_JSON_STRICT_WORKFLOW_WORKERS_ENABLED` | 3.55.0 | strict ワークフロー Worker。 | 上記の2つのワークフロー用スイッチ |

Worker は `POST /api/worker/register` の `capabilities` 配列にフラットなフラグを入れてオプトインします。

| フラグ | 意味 |
| --- | --- |
| `avro_json_activity_arguments_v2` | すべてのマップを保存された順序のまま、アクティビティ引数を Avro JSON で送ります。暫定配信の契約である `activity_delivery_release_v1` と組み合わせて使います。 |
| `avro_json_workflow_task_responses_v2` | すべてのマップを保存された順序のまま、ワークフロータスクのレスポンスを Avro JSON で送ります。 |
| `avro_json_activity_arguments_v1`, `avro_json_workflow_task_responses_v1` | 同じ投影で、バージョン2より前の Server 向けです。 |
| `avro_json_strict_v1` | この Worker にバイナリ Avro を一切送りません。 |

書き込み側にフラグは不要です。入力スイッチがオンなら、Server は認証済みのどの Worker からも、該当するメンバーの `avro-json` エンベロープを受け付けます。スイッチがオンで認証が必須のとき、クラスターのディスカバリー（`GET /api/cluster/info`）は `capabilities` に `avro_json_activity_worker_input_v1` と `avro_json_workflow_worker_input_v1` を、`worker_protocol.server_capabilities` に `avro_json_activity_arguments` と `avro_json_workflow_task_responses` のディスクリプターを広告します。バージョン2を広告する Server はバージョン1も広告し、Worker がバージョン2のフラグを列挙するのは、そのディスクリプターが広告されている場合だけです。strict モードにはディスカバリーのメンバーがありません。Worker が頼りにする応答は登録の応答だけです。

### クライアントの入力 {#client-input}

そのほかのスイッチは、シグナル、アップデート、ストリームメッセージを送るクライアントからの Avro JSON を受け付けます。これらは Worker 用のスイッチとも、互いに対しても独立しています。

| 設定 | 導入バージョン | ルートとメンバー | ディスカバリーのメンバー |
| --- | --- | --- | --- |
| `DW_AVRO_JSON_SIGNAL_INPUT_ENABLED` | 3.53.0 | `POST /api/workflows/{id}/signal/{name}` の `input` | `avro_json_signal_input_v1` |
| `DW_AVRO_JSON_SELECTED_RUN_SIGNAL_INPUT_ENABLED` | 3.54.0 | `POST /api/workflows/{id}/runs/{runId}/signal/{name}` の `input` | `avro_json_selected_run_signal_input_v1` |
| `DW_AVRO_JSON_SIGNAL_WITH_START_INPUT_ENABLED` | 3.54.0 | `POST /api/workflows/{id}/signal-with-start/{name}` の `signal_input`。開始時の `input` はバイナリのままです。 | `avro_json_signal_with_start_input_v1` |
| `DW_AVRO_JSON_UPDATE_INPUT_ENABLED` | 3.56.0 | `POST /api/workflows/{id}/update/{name}` と `POST /api/workflows/{id}/runs/{runId}/update/{name}` の `input` | `avro_json_update_input_v1` |
| `DW_AVRO_JSON_MESSAGE_STREAM_INPUT_ENABLED` | 3.56.0 | `POST /api/workflows/{id}/message-streams/{stream}/messages` の `input` | `avro_json_message_stream_input_v1` |

各ディスカバリーのメンバーが `capabilities` に現れるのは、そのスイッチがオンで、かつ認証が強制されている間だけです。現れない場合は、そのルートにはバイナリの Avro を送ってください。呼び出し元は operator または admin として認証する必要があります。`none` 認証ドライバーには `403 avro_json_requires_identity` が返ります。

- **キー。** シグナルとアップデートには `request_id` が必要です。ストリームメッセージは `message_id` をキーとします。
- **拒否。** 不正な入力、名前の重複、メンバーの繰り返しがある入力は、何も書き込まれる前に `422` で拒否されます。
- **再試行。** シグナルとアップデートは型付きの値を比較するため、どちらのエンコーディングでも、マップの順序が違っても、再試行すると最初の受領記録が返ります。ストリームメッセージは保存されたバイト列を比較します。マップの順序が同じ Avro JSON とバイナリは同じメッセージとして扱われますが、同じ `message_id` で同じマップを別の順序で送ると、どちらのエンコーディングでも `409 message_identity_conflict` になります。
- **Signal-with-start。** キーの対象は、シグナル名、型付きのシグナル引数、ワークフロー型であり、開始時の入力は含まれません。別の開始入力で再試行しても最初の受領記録が返り、実行は最初の入力を保持します。別の開始にするには、新しい `request_id` を使ってください。

## マップの順序 {#map-order}

マップの保存順序は、どちらのエンコーディングでも、書き込み側が送った順序です。バイナリのブロブは送られたとおりに保存されます。Avro JSON は、すべての階層で、各マップのエントリを JSON オブジェクトのメンバーの順序で保存します。Avro JSON のレスポンスはすべて、各マップのメンバーを、保存されたバイナリのエントリの順序で書き込みます。

そのため、サイドエフェクトやローカルアクティビティの結果として `{"b": 1, "a": 2}` を記録するワークフローは、バイナリ Worker と Avro JSON Worker のどちらを通しても、リプレイのたびに `b` を先に読みます。混在したフリートやロールバックの後で、実行が両者のあいだを移っても、マップの順序は1つのまま保たれます。

- **読み取り。** メンバーは受け取った順序のまま保持してください。Python の `json` モジュールと PHP の `json_decode` はそうなっています。Avro JSON をバイナリに戻す Worker は、その順序でメンバーを書き込めば、保存されたバイト列がそのまま得られます。
- **書き込み。** メンバーはマップの順序のまま送ってください。ソートしないでください。
- **バージョン2。** `avro_json_workflow_task_responses_v2` と `avro_json_activity_arguments_v2` のディスクリプターは、この順序を双方向で守るという Server の約束です。広告されている場合は、バージョン2のフラグを登録してください。Native 3.56.0 までの Server は Avro JSON の入力を UTF-8 のキー順で書き込んでいたため、そうした Server では、マップが挿入順を保つ Worker は、サイドエフェクトやローカルアクティビティの結果のように、読み戻す値をプロセス内で書き込む場合、バイナリで書き込んでください。
- **通常の JSON。** この順序が保たれるのはペイロードのエンベロープです。`GET /api/workflows/{id}` が通常の JSON で返す `output` では、マップのキーがソートされて表示されます。
- **再試行。** 再試行では、最初のリクエストと同じ順序でマップを送る必要があります。ストリームメッセージとワークフロータスクの完了は、保存されたバイト列を比較します。

## 3つの条件 {#three-gates}

Worker に Avro JSON を送る、または Worker を strict として扱うのは、次の3つの条件をすべて満たすときだけです。

1. その対象の **Server スイッチ** がオンである。
2. **Worker が** Worker、operator、admin のいずれかの資格情報で **認証している**。`none` 認証ドライバーでは何も変換せず、strict な登録は拒否します。
3. 現在のインカーネーションについて **登録行にフラグが保存されており**、リクエストの JSON ボディーにその登録の `registration_token` が含まれている。トークンのないリクエストにはバイナリで応答し、トークンのない strict Worker のポーリングは拒否します。

この権限はほかの手段では生じません。リクエストヘッダー、ディスカバリーの結果、保存したポーリングの受領記録、機能のダイジェストのいずれも該当しません。

## strict Worker の登録 {#registering-a-strict-worker}

strict な登録に必要なフラグは、何を実行するかで決まります。

| 登録に含めるもの | フラグ |
| --- | --- |
| アクティビティ型のみ | `avro_json_strict_v1`, `avro_json_activity_arguments_v2`（または `_v1`）, `activity_delivery_release_v1` |
| ワークフロー型のみ | `avro_json_strict_v1`, `avro_json_workflow_task_responses_v2`（または `_v1`） |
| 両方 | 4つすべて。両方の strict スイッチもオン |

バージョン2より前の Server は、バージョン2のフラグだけを列挙した strict な登録を `missing_capability` で拒否します。そのため Worker は、マップをソートするかもしれない Server をポーリングすることがありません。

Server が strict な登録を受け付けるのは、その種類の Worker が使うすべてのルートで約束を守れる場合だけです。守れない場合、Server は `reason: "avro_json_strict_unavailable"` 付きの `409` で応答し、登録を書き込まず、`detail` に該当する条件を示します。

| `detail` | 条件 |
| --- | --- |
| `strict_switch_off` | 登録に必要な strict スイッチがオフです。 |
| `identity_required` | `none` 認証ドライバーを使っています。 |
| `workflow_phase_reserved` | 登録がワークフロー型を含むのに、アクティビティ用の strict スイッチしかオンになっていません。 |
| `missing_capability` | 上の表のフラグが不足しています。 |
| `task_delivery_offers_unsupported` | フラグに `task_delivery_offers` が含まれています。オファーはバイナリで配信します。 |
| `worker_sessions_unsupported` | 機能マニフェストが `worker_sessions` を対応済みと宣言しています。セッション配信には Avro JSON の形式がありません。 |

受け付けた登録の応答には strict の確認が含まれます。アクティビティ用の strict スイッチだけがオンの場合は次のとおりです。

```json
{"avro_json_strict": {"capability": "avro_json_strict_v1", "version": 1, "phase": "activity"}}
```

ワークフロー用の strict スイッチがオンの場合はバージョン 2 です。`phase` は登録がワークフロー型を含むときは `workflow`、それ以外は `activity` で、`phases` にはこの Server が扱うすべてのフェーズが並びます。

```json
{"avro_json_strict": {"capability": "avro_json_strict_v1", "version": 2, "phase": "workflow", "phases": ["activity", "workflow"]}}
```

**応答にこの確認があり、`capability` が `avro_json_strict_v1` でない限り、ポーリングしないでください。** Server の再起動やローリングデプロイの後の再登録を含め、毎回の登録で確認します。応答の `capabilities` リストは確認になりません。どの Server も保存したフラグをそのまま返します。strict モードを知らず、バイナリを送ってしまう古い Server も同じです。古い Server は `avro_json_strict` メンバーを送らないため、この規則に従う Worker はバイナリのペイロードが届く前に止まります。

## strict Worker が前提にできること {#what-a-strict-worker-can-expect}

**バイナリは送られません。** すべての応答のすべてのペイロードは `{"codec":"avro-json","value":…}` です。それでも Worker は各ペイロードの `codec` を読むべきです。ダウングレード後などにバイナリが届いた場合はデコードしてはいけません。判定には `blob` キーの有無ではなく `codec` を使ってください。自分のデータのマップにも、その名前のキーが含まれることがあるためです。Worker は、ペイロードの不要な `POST /api/worker/activity-tasks/{task_id}/release` でアクティビティの配信を解放し、ポーリングを止めます。

**失敗ではなく辞退です。** strict Worker が読めないタスクは、その Worker に配信されません。Server は試行回数を消費せずに配信をキューへ戻し、タスクは保留状態のまま、同じキューのバイナリ対応 Worker が取得できる状態に残ります。strict モードがユーザーの処理を失敗させたり、再試行したり、タイムアウトさせたり、破棄したりすることはありません。どの Worker もポーリングしないタスクと同様に、タスク本来の期限は引き続き適用されます。

- **一時的な**辞退（コーデックの競合、権限の読み取りのタイムアウト、エンコード中の登録の置き換え）では、タスクに印を付けません。後のポーリングで配信される可能性があります。
- **決定的な**辞退では、理由とともにタスクに strict 不適格の印を付けます。後の strict ポーリングはクレームの前にそのタスクを飛ばすため、strict Worker に再び提示されることはありません。予算超過の印には、判定に使った上限が記録されます。運用者が上限を引き上げると、strict Worker に再びタスクが提示され、まだ収まらなければ再び印が付きます。

**ポーリングは保持されます。** 辞退したポーリングはすぐには応答しません。タスクを配信するか、そのポーリング自体の待機時間（`timeout_seconds`、または Server の既定値）が終わるまで、印の付いたタスクを飛ばしながらクレームを繰り返します。一時的な辞退の後は、少し待ってから再びクレームします。空の応答は通常の空のポーリングであり、すぐに再ポーリングする合図ではありません。

**ワークフロータスクはクレーム時に検査します。** strict ワークフロー Worker がワークフロータスクをリースする前に、Server は実行の履歴全体を読み、すべてのペイロードが上限内で変換できるかを確認します。そのため strict Worker が、後の履歴ページを読めないリースを保持することはありません。クエリタスクと更新検証タスクも、それぞれの引数で同じように検査します。読めないものは印を付けずに飛ばし、バイナリ対応 Worker が応答するか、自身の期限で終了します。

**印は確認できます。** strict 不適格のタスクは3か所に表示されます。

- **Describe。** `GET /api/workflows/{id}/runs/{runId}/activities` のアクティビティのエントリーに `"avro_json_strict": {"eligible": false, "reason": "…"}` が含まれます。実行の準備済みワークフロータスクは、`GET /api/workflows/{id}/runs/{runId}` に `"avro_json_strict": {"workflow_task": {"eligible": false, "reason": "…", "task_id": "…"}}` として表示されます。
- **タスクキューの診断。** `GET /api/task-queues/{name}` に、`ineligible_ready_activity_tasks`、`ineligible_ready_workflow_tasks`、理由ごとの件数を含む `avro_json_strict` が含まれます。
- **メトリクス。** `GET /metrics` に `dw_avro_json_strict_declines_total{reason}` が含まれ、一時的（`reason="transient"`）か決定的かを問わず、すべての辞退を数えます。

| `reason` | 原因 | 上限を引き上げる設定 |
| --- | --- | --- |
| `arguments_not_inline` | タスクの引数が外部ペイロード参照か、その他のインラインでないエンベロープです。 | — |
| `arguments_not_value` | 引数が1つの完全なインライン Value ではありません。保護されたフレームなどです。 | — |
| `arguments_over_budget` | 引数のバイナリまたは Avro JSON のエンベロープがインラインの上限を超えるか、レスポンスが `DW_MAX_PAYLOAD_BYTES` を超えます。 | `DW_V2_LIMIT_PAYLOAD_SIZE_BYTES` または `DW_MAX_PAYLOAD_BYTES` |
| `response_over_budget` | レスポンスは `DW_MAX_PAYLOAD_BYTES` に収まるものの、Worker の機能ダイジェストのヘッダーを除いた残りに収まりません。ワークフロータスクでは、1イベントに縮めた最初のページでも収まりません。 | `DW_MAX_PAYLOAD_BYTES`、またはダイジェストのヘッダーを小さくする |
| `history_not_inline` | 実行の履歴にあるペイロードが外部参照か、その他のインラインでないエンベロープです。 | — |
| `history_not_value` | 履歴のペイロードが1つの完全なインライン Value ではありません。保護されたフレームなどです。 | — |
| `history_over_budget` | 履歴のペイロードまたは1つの履歴イベントが、インラインの上限か履歴ページの予算を超えます。 | `DW_V2_LIMIT_PAYLOAD_SIZE_BYTES` または `DW_MAX_PAYLOAD_BYTES` |
| `transient` | メトリクスのみ。後のポーリングでは繰り返されない可能性がある辞退です。 | — |

上限を決めるときは、2つの予算超過の理由の違いが重要です。`arguments_over_budget` は、ペイロード自体が Avro JSON として大きすぎることを意味します。`response_over_budget` は、ペイロードは収まり、Worker 自身のダイジェストのヘッダーを含めた応答全体だけが収まらないことを意味します。

**その他のルート。**

- オファーと Worker セッションは登録時に拒否します。strict な登録に対するクレームが、その登録自身の strict ポーリングから来ていない場合（完了に付随するアクティビティポーリングなど）は、`409 avro_json_strict_route_unsupported` で拒否します。
- strict Worker の `…/history` ページを Avro JSON で送れない場合は、`503 avro_json_strict_unavailable`（`detail: "projection_unavailable"`）で拒否します。そのページを再試行してください。
- 完了は先にコミットします。付随するワークフローポーリングを変換できない場合、タスクはキューに戻され、応答は `workflow_poll` なしで返ります。通常どおりポーリングしてください。
- strict Worker が再開後のワークフロータスクを読めないアクティビティ継続は `reason: "avro_json_projection"` で辞退し、アクティビティの結果は通常どおり記録します。変換できない継続の履歴は、同じ理由で `eligible: false` を返します。アクティビティの受け入れは `ActivityStarted` を記録するため、strict Worker はバージョン 2 の継続の前に、継続の履歴から `history_through_sequence` と `history_last_event_id` を読みます。

strict Worker が扱うすべてのキューに、バイナリ対応 Worker を少なくとも1つ置いてください。strict Worker しかいないキューでは、印の付いたタスクは、バイナリ対応 Worker がポーリングするか運用者が上限を引き上げるまで、見える状態で待ち続けます。

## 展開とロールバック {#rollout-and-rollback}

依存関係の順に展開します。

1. すべての Server ノードを、すべてのスイッチをオフにしたまま Native 3.55.0 以降にアップグレードします。
2. 入力スイッチ `DW_AVRO_JSON_ACTIVITY_WORKER_INPUT_ENABLED` と `DW_AVRO_JSON_WORKFLOW_WORKER_INPUT_ENABLED` をオンにします。Avro JSON を読む Worker は、Avro JSON を書けなければなりません。
3. レスポンススイッチ `DW_AVRO_JSON_ACTIVITY_ARGUMENTS_ENABLED` と `DW_AVRO_JSON_WORKFLOW_TASK_RESPONSES_ENABLED` をオンにします。これでオプトインした Worker は、バイナリへのフォールバック付きで Avro JSON を受け取ります。
4. strict スイッチ `DW_AVRO_JSON_STRICT_ACTIVITY_WORKERS_ENABLED` と `DW_AVRO_JSON_STRICT_WORKFLOW_WORKERS_ENABLED` をオンにします。
5. 各キューにバイナリ対応 Worker を残したまま、strict Worker を起動します。

各手順は、新しい環境での再起動です。前提のスイッチがオフのスイッチは起動時に拒否されるため、1つのノードで手順の順序を間違えることはありません。クラスターでは、次の手順に進む前にすべてのノードで手順を終えてください。スイッチがオフのノードに届いた strict ポーリングは `strict_switch_off` で拒否され、バイナリは送られません。

ロールバックは逆の順序で、同じデータベースのまま再起動して行います。

1. strict スイッチをオフにします。保存済みの strict な登録からのポーリングは、クレームの前に `409 avro_json_strict_unavailable`（`strict_switch_off`）で拒否され、新しい登録は登録時に拒否されます。印はタスクに残りますが無視されます。バイナリ Worker は印の有無にかかわらずすべてのタスクをクレームします。
2. レスポンススイッチをオフにします。オプトインした Worker は再びバイナリを受け取ります。
3. Avro JSON を書き込む Worker を止めてから、入力スイッチをオフにします。入力スイッチがオフの場合、該当するメンバーの `avro-json` エンベロープは `422` で拒否され、何も書き込まれません。

どちらの方向でも、行の変換は不要です。3.55.0 より古い Server は strict の確認を送らないため、確認を検査する strict Worker がそのような Server をポーリングすることはありません。

## 公式 SDK {#first-party-sdks}

SDK は既定でバイナリ Avro を書き込み、読み取ります。各 SDK は Server が広告するルートで Avro JSON にオプトインできます。次のリリース以降を使用してください。

| SDK | リリース | オプション |
| --- | --- | --- |
| Go | v1.4.0 | クライアントには `client.Config{AvroJSON: true}`、Worker には `worker.Config{AvroJSON: true}` |
| PHP | 3.57.0 | `new Client(..., avroJson: true)`。`Worker` はそのクライアントの設定を使います。Laravel ブリッジは `DURABLE_WORKFLOW_AVRO_JSON` を、Symfony バンドルは `durable_workflow.avro_json` を読み取ります。 |
| Python | 2.49.0 | `Client(..., avro_json=True)`。`Worker` はそのクライアントの設定を使います。 |
| Rust | 5.16.0 | `Client::builder(url).avro_json(true)`。`Worker` はそのクライアントの設定を使います。 |
| TypeScript | 0.1.1 | `Client` または `Worker` のオプションで `avroJson: true` |

このオプションは Go v1.1.0、PHP 3.55.0、Python 2.47.0、Rust 5.15.0 で初めて提供されました。PHP 3.55.0 と Python 2.47.0 は、Avro JSON で読み取るワークフロータスクのレスポンスのマップをソートします。PHP 3.55.1 と Python 2.47.1 は、それらのレスポンスをバイナリで読み取ります。`DW_AVRO_JSON_WORKFLOW_TASK_RESPONSES_ENABLED` をオンにする前にアップグレードしてください。

オプトインした SDK は、次の4つを行います。

- **ディスカバリーを読みます。** Avro JSON を送るのは、メンバーが広告されているルートだけです。`request_id` 付きのシグナルとアップデート、signal-with-start の `signal_input`、ストリームメッセージの追加、Worker の書き込みが該当します。開始時の入力とクエリの引数にはスイッチがないため、バイナリのままです。保護されたペイロードと外部参照は変換しません。PHP と Python の SDK は、副作用とローカルアクティビティの結果もバイナリのままにします。ワークフローのコードが、それらの値を独自のキー順ですでに読み取っているためです。
- **保存された順序で Avro JSON のレスポンスを要求します。** 各 SDK は、Server が `avro_json_workflow_task_responses_v2` を広告していればそれを登録します。Native 3.57.0 以降が広告します（[Server #1794](https://github.com/durable-workflow/server/issues/1794)）。受け取った Avro JSON のペイロードは、メンバーが届いた順序でバイナリへ戻します。そのため、ワークフローのコード、リプレイ、履歴のチェックが参照する前に、バイナリの Worker と同じ保存済みのバイト列を保持します（[マップの順序](#map-order)）。Native 3.56.0 までの Server はバージョン1だけを広告し、Avro JSON の入力をソートされたキー順で保存していました。そうした Server では、マップを挿入順に保持する PHP と Python の SDK は何も登録せず、バイナリを読み取ります。マップが常にソートされている Go と Rust の SDK は、代わりに `avro_json_workflow_task_responses_v1` を登録します。
- **Avro JSON のアクティビティ引数を要求します。** アクティビティ引数が Avro JSON で届くのは暫定的なアクティビティポーリングだけなので、暫定的なアクティビティ配信（`activity_delivery_release_v1`）が必要です。アクティビティを持つすべての SDK Worker は、オプションがオンかどうかにかかわらず、これを既定でネゴシエートします。Go は v1.4.0 から、PHP は 3.57.0 から、Python は 2.49.0 からで、Rust はすでにそうしていました。Worker はアクティビティを実行する前に、各配信を受け入れます。シャットダウン中の Worker はまだ開始していない配信を解放し、応答のない予約は Server 上で期限切れになります。どちらの場合も、次の Worker が試行1として実行し、失敗やリトライは記録されません。オプションがオンの場合、SDK は Server が広告していれば `avro_json_activity_arguments_v2` を登録します。Native 3.57.0 以降は、`DW_AVRO_JSON_ACTIVITY_ARGUMENTS_ENABLED` を設定していれば広告します。アクティビティが読み取る前に、引数をメンバーの順序でバイナリへ戻します。バージョン1だけを広告する Server では、Go と Rust の SDK は `avro_json_activity_arguments_v1` を登録し、PHP と Python の SDK は何も登録しません。アクティビティはバイナリの Worker と同じ値を読み取ります。PHP と Python では、`{"b":1,"a":2}` は `b, a` としてアクティビティに届きます。Go と Rust のマップには、それ自身のメンバー順序がありません。
- **自分でバイナリにフォールバックします。** ペイロードをローカルで変換できない場合、SDK はバイナリを送ります。ローリングデプロイ中にまだスイッチがオフのノードなどから、Server が `unsupported_payload_codec` 付きの `422` を返した場合、SDK は同じリクエストを同じキーまたはリースのまま、バイナリで1回だけ再送します。その `422` は何も書き込んでいないため、再送が最初の書き込みになります。その後、そのルートは SDK がディスカバリーを読み直すまでバイナリのままです。

SDK の Worker はオプトインした Worker であり、strict Worker にはなりません。バイナリのコーデックを保持しているため、Server のバイナリへのフォールバックが常に届きます。strict モードは、次の例のような Avro ライブラリのない Worker のためのものです。

結果、履歴、エクスポートは、SDK がオプトインしているかどうかにかかわらず同じです。そのため、オプションのオンとオフの切り替えに移行は不要で、リプレイにも影響しません。

## 例：標準ライブラリだけの Python Worker {#example-standard-library-python-workers}

この例は、[`dw scaffold`](#dw-scaffold) が生成するスクリプトを短くしたもので、strict Worker が送るリクエストを示します。リースの更新、接続が切れた後の再試行、正常なシャットダウンは省いているため、実際の用途には生成されたスクリプトを使ってください。

これらの Worker は Python の標準ライブラリだけを使い、`avro` や `fastavro` モジュールは使いません。アクティビティ Worker は `greet` を実行します。ワークフロー Worker は `greeting` を実行し、ワークフローの入力で `greet` をスケジュールして、アクティビティの結果で完了します。どちらもバイナリ Avro を受け取ることはありません。バージョン2のフラグを登録するため、Native Server 3.57.0 以降が必要です。

すべてのスイッチをオンにして Server を起動します。公開イメージはコンテナ内の SQLite にデータを保存します。

```bash
docker run --rm -p 8080:8080 \
  -e DW_AUTH_TOKEN=dev-token \
  -e DW_AVRO_JSON_ACTIVITY_ARGUMENTS_ENABLED=true \
  -e DW_AVRO_JSON_ACTIVITY_WORKER_INPUT_ENABLED=true \
  -e DW_AVRO_JSON_STRICT_ACTIVITY_WORKERS_ENABLED=true \
  -e DW_AVRO_JSON_WORKFLOW_WORKER_INPUT_ENABLED=true \
  -e DW_AVRO_JSON_WORKFLOW_TASK_RESPONSES_ENABLED=true \
  -e DW_AVRO_JSON_STRICT_WORKFLOW_WORKERS_ENABLED=true \
  %%artifact.serverDockerHubImage%%
```

共通のヘルパーを `strict_json.py` として保存します。これらは Python の値と Avro JSON を相互に変換し、Server が strict モードを確認した場合にだけ Worker を登録します。

```python
"""Avro JSON helpers and a strict worker's HTTP client, standard library only."""
import http.client
import json
import os
import time
import urllib.parse
import uuid

SERVER = urllib.parse.urlparse(os.environ.get("DW_SERVER_URL", "http://localhost:8080"))
TOKEN = os.environ["DW_AUTH_TOKEN"]
QUEUE = os.environ.get("DW_TASK_QUEUE", "json-only")
P = "durable_workflow.protocol."


def call(path, body):
    """POST a worker-protocol request and return (status, answer)."""
    connection = http.client.HTTPConnection(SERVER.hostname, SERVER.port or 80, timeout=60)
    connection.request("POST", path, body=json.dumps(body), headers={
        "authorization": "Bearer " + TOKEN, "content-type": "application/json",
        "accept": "application/json", "x-namespace": "default",
        "x-durable-workflow-protocol-version": "1.20"})
    response = connection.getresponse()
    raw = response.read().decode()
    return response.status, (json.loads(raw) if raw else None)


def register(body, phase):
    """Register, and refuse to poll without the strict confirmation."""
    # Strict workers declare no worker sessions: their delivery is binary.
    body["capability_manifest"] = {feature: {"supported": False, "minimum_protocol_version": "1.18"}
                                   for feature in ("local_activities", "worker_sessions", "sticky_execution")}
    status, answer = call("/api/worker/register", body)
    assert status == 201, (status, answer)
    confirmation = answer.get("avro_json_strict") or {}
    if confirmation.get("capability") != "avro_json_strict_v1" or confirmation.get("phase") != phase:
        raise SystemExit(f"no strict confirmation, so no poll: {answer}")
    return answer["registration_token"]


def poll(kind, registration, token):
    """Poll once and return (task, token). A stale registration registers again,
    which checks the strict confirmation again."""
    status, answer = call(f"/api/worker/{kind}-tasks/poll", {
        "worker_id": registration["worker_id"], "task_queue": QUEUE, "timeout_seconds": 30,
        "poll_request_id": str(uuid.uuid4()), "registration_token": token})
    assert status == 200, (status, answer)
    if answer.get("poll_status") == "stale_worker_registration":
        time.sleep(5)
        return None, register(registration, kind)
    return answer.get("task"), token


def binary_payloads(node):
    """Paths of binary Avro payloads in an answer. A strict worker gets none."""
    found = []
    if isinstance(node, dict):
        if node.get("codec") == "avro":
            return ["$"]
        for key, value in node.items():
            # The Server describes its features under this key, and some of the
            # descriptions name the codec "avro". They aren't payloads.
            if key != "server_capabilities":
                found += [f"{key}.{path}" for path in binary_payloads(value)]
    elif isinstance(node, list):
        for index, value in enumerate(node):
            found += [f"{index}.{path}" for path in binary_payloads(value)]
    return found


def decode(envelope):
    """An {"codec":"avro-json","value":...} envelope as a Python value."""
    assert envelope["codec"] == "avro-json", envelope
    return _from_datum(envelope["value"])


def _from_datum(datum):
    inner = datum["value"]
    if inner is None:
        return None
    (branch, record), = inner.items()
    kind = branch[len(P):]
    if kind == "BooleanValue":
        return record["boolean"]
    if kind == "LongValue":
        return int(record["long"])
    if kind == "DoubleValue":
        return float(record["double"])
    if kind == "StringValue":
        return record["string"]
    if kind == "BytesValue":
        return record["bytes"].encode("latin-1")
    if kind == "ArrayValue":
        return [_from_datum(item) for item in record["items"]]
    if kind == "MapValue":
        return {key: _from_datum(item) for key, item in record["entries"].items()}
    raise ValueError(f"unknown Value branch {branch}")


def encode(value):
    """A Python value as an {"codec":"avro-json","value":...} envelope."""
    return {"codec": "avro-json", "value": _to_datum(value)}


def _to_datum(value):
    if value is None:
        return {"value": None}
    if isinstance(value, bool):
        return {"value": {P + "BooleanValue": {"boolean": value}}}
    if isinstance(value, int):
        return {"value": {P + "LongValue": {"long": value}}}
    if isinstance(value, float):
        return {"value": {P + "DoubleValue": {"double": value}}}
    if isinstance(value, str):
        return {"value": {P + "StringValue": {"string": value}}}
    if isinstance(value, bytes):
        return {"value": {P + "BytesValue": {"bytes": value.decode("latin-1")}}}
    if isinstance(value, (list, tuple)):
        return {"value": {P + "ArrayValue": {"items": [_to_datum(item) for item in value]}}}
    if isinstance(value, dict):
        return {"value": {P + "MapValue": {"entries": {str(key): _to_datum(item) for key, item in value.items()}}}}
    raise TypeError(f"{type(value).__name__} has no Value branch")
```

アクティビティ Worker を `activity_worker.py` として保存します。

```python
"""A strict activity worker: it never receives binary Avro."""
import uuid

from strict_json import QUEUE, binary_payloads, call, decode, encode, poll, register

registration = {
    # One ID per process. Two processes that share one take each other's work.
    "worker_id": f"json-only-activities-{uuid.uuid4()}", "task_queue": QUEUE, "runtime": "python",
    "supported_workflow_types": [], "supported_activity_types": ["greet"],
    "capabilities": ["avro_json_strict_v1", "avro_json_activity_arguments_v2", "activity_delivery_release_v1"],
}
token = register(registration, phase="activity")
print("registered for greet", flush=True)

while True:
    task, token = poll("activity", registration, token)
    if not task:
        continue  # an empty answer is an ordinary empty poll
    path = f"/api/worker/activity-tasks/{task['task_id']}"
    fence = {"lease_owner": task["lease_owner"], "activity_attempt_id": task["activity_attempt_id"],
             "registration_token": token}
    if binary_payloads(task):
        # Never decode binary: release the delivery and stop polling.
        call(path + "/release", fence)
        raise SystemExit("binary payload: released and stopped")
    status, admitted = call(path + "/admit", fence)
    assert status == 200, (status, admitted)
    name, = decode(task["arguments"])
    status, done = call(path + "/complete", {**fence, "result": encode(f"Hello, {name}!")})
    assert status == 200 and done["recorded"], (status, done)
    print("completed", task["activity_type"], "for", name, flush=True)
```

ワークフロー Worker を `workflow_worker.py` として保存します。

```python
"""A strict workflow worker: it reads and writes Avro JSON only."""
import uuid

from strict_json import QUEUE, binary_payloads, call, poll, register

registration = {
    "worker_id": f"json-only-workflows-{uuid.uuid4()}", "task_queue": QUEUE, "runtime": "python",
    "supported_workflow_types": ["greeting"], "supported_activity_types": [],
    "capabilities": ["avro_json_strict_v1", "avro_json_workflow_task_responses_v2"],
}
token = register(registration, phase="workflow")
print("registered for greeting", flush=True)


def history(task):
    """Every history event of the task, following the page token."""
    events, page_token = list(task.get("history_events", [])), task.get("next_history_page_token")
    while page_token:
        status, page = call(f"/api/worker/workflow-tasks/{task['task_id']}/history", {
            "lease_owner": task["lease_owner"], "workflow_task_attempt": task["workflow_task_attempt"],
            "next_history_page_token": page_token, "registration_token": token})
        assert status == 200 and not binary_payloads(page), (status, page)
        events += page["history_events"]
        page_token = page.get("next_history_page_token")
    return events


while True:
    task, token = poll("workflow", registration, token)
    if not task:
        continue
    assert not binary_payloads(task), "a strict worker is never sent binary"
    completed = [event for event in history(task) if event["event_type"] == "ActivityCompleted"]
    if completed:
        # The activity's result is already an Avro JSON envelope: return it.
        commands = [{"type": "complete_workflow", "result": completed[-1]["payload"]["result"]}]
    else:
        # The workflow's arguments are already Avro JSON: pass them on.
        commands = [{"type": "schedule_activity", "activity_type": "greet", "arguments": task["arguments"]}]
    status, done = call(f"/api/worker/workflow-tasks/{task['task_id']}/complete", {
        "lease_owner": task["lease_owner"], "workflow_task_attempt": task["workflow_task_attempt"],
        "commands": commands, "registration_token": token})
    assert status == 200 and done["recorded"], (status, done)
    print("completed", task["workflow_id"], "with", commands[0]["type"], flush=True)
```

3つのファイルを置いたディレクトリで、それぞれの Worker を別々のターミナルで実行します。

```bash
export DW_AUTH_TOKEN=dev-token
python3 activity_worker.py
```

```bash
export DW_AUTH_TOKEN=dev-token
python3 workflow_worker.py
```

`DW_SERVER_URL`（既定 `http://localhost:8080`）と `DW_TASK_QUEUE`（既定 `json-only`）で、別の Server やキューを選べます。ワークフローを開始して結果を読みます。

```bash
curl -sS -X POST http://localhost:8080/api/workflows \
  -H 'Authorization: Bearer dev-token' \
  -H 'X-Durable-Workflow-Control-Plane-Version: 2' \
  -H 'Content-Type: application/json' \
  -d '{"workflow_id":"hello-ada","workflow_type":"greeting","task_queue":"json-only","input":["Ada"]}'

curl -sS http://localhost:8080/api/workflows/hello-ada \
  -H 'Authorization: Bearer dev-token' \
  -H 'X-Durable-Workflow-Control-Plane-Version: 2'
```

実行の `status` は `completed`、`output` は `Hello, Ada!` になります。Worker は次のように出力します。

```text
registered for greet
completed greet for Ada
```

```text
registered for greeting
completed hello-ada with schedule_activity
completed hello-ada with complete_workflow
```

実際のワークフロー Worker は、SDK と同じようにタスクごとに履歴全体をリプレイします。この例はアクティビティの結果だけを探しており、2ステップのワークフローにはそれで十分です。

## 契約 {#contracts}

規範となる契約は Server リポジトリにあります。

- [Avro JSON strict モード](https://github.com/durable-workflow/server/blob/main/docs/contracts/avro-json-strict-mode.md)
- [暫定のアクティビティポーリングでの Avro JSON 引数](https://github.com/durable-workflow/server/blob/main/docs/contracts/avro-json-activity-poll.md)
- [Avro JSON のワークフロータスクレスポンス](https://github.com/durable-workflow/server/blob/main/docs/contracts/avro-json-workflow-task-responses.md)
- [Avro JSON の受け入れ](https://github.com/durable-workflow/server/blob/main/docs/contracts/avro-json-ingress.md)（Worker、シグナル、アップデート、ストリームの入力用）

## 関連ガイド {#related-guides}

- [Worker プロトコル](/docs/polyglot/worker-protocol/)は、これらの Worker が使うポーリング、リース、完了を定義します。
- [Avro Value プロトコル](/docs/polyglot/avro-value-protocol/)は、両方のエンコーディングが運ぶ Value スキーマを定義します。
- [Server 設定リファレンス](/docs/polyglot/server-config-reference/#native-server-3x)は、Native のすべての設定を一覧にしています。
