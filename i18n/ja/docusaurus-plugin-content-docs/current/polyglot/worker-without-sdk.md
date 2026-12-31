---
title: SDK を使わずに Worker を書く
description: Bash または Python の小さな Worker やクライアントを dw に生成させ、関数を一つ書き換えて、SDK が合わない場所で実行します。ほかの言語の Worker に必要な処理も説明します。
tags:
  - workers
  - external-workers
  - polyglot
keywords:
  - bash Worker
  - シェルスクリプト Worker
  - Avro JSON Worker
  - SDK なしの Worker
---

# SDK を使わずに Worker を書く {#worker-without-sdk}

cron ジョブ、CI のステップ、小さなコンテナなどには、[SDK](../capabilities.md) を入れる余裕がないことがあります。そのような場所のために、`dw` がスクリプトを生成します。スクリプトは HTTP と JSON で通信し、書き換える関数は一つだけです。

それ以外の場合は、SDK を使ってください。スクリプトでは、並列のステップ、子ワークフロー、アップデート、クエリ、バージョン付きの変更、キャンセル後の後始末はできません。

## dw に生成させる {#dw-scaffold}

次のコマンドは、アクティビティの Worker、それを呼び出すワークフローの Worker、クライアントを生成します。

```bash
dw scaffold worker --kind=activity --type=greet --queue=demo
dw scaffold worker --kind=workflow --type=greeting --queue=demo
dw scaffold client --type=greeting --queue=demo
```

Server と各 Worker を、それぞれ別のターミナルで起動します。

```bash
dw server:start-dev
```

```bash
./greet-activity-worker.sh
```

```bash
./greeting-workflow-worker.sh
```

次に、ワークフローを実行します。

```bash
./client.sh start hello-1 '["Ada"]'
./client.sh result hello-1     # "Hello, Ada!"
```

Bash のスクリプトには、curl と jq 1.7 以降が必要です。`--lang=python` を付けると Python のスクリプトになり、必要なものは Python 3.9 以降だけです。隣に生成される `avro_json.sh` または `avro_json.py` もスクリプトの一部なので、一緒にコピーしてください。オプションの一覧は `dw scaffold --help` で確認できます。

スクリプトは `dw server:start-dev` に接続します。別の Server を使う場合は、`DURABLE_WORKFLOW_SERVER_URL`、`DURABLE_WORKFLOW_AUTH_TOKEN`、`DURABLE_WORKFLOW_NAMESPACE` を設定し、[Server の JSON 設定を有効にします](#server-settings)。

## 関数を書き換える {#handle}

**アクティビティの `handle()`** は、引数を JSON 配列として `$1` で受け取り、結果を JSON で出力します。中のコマンドが失敗するとアクティビティも失敗し、エラー出力がそのメッセージになります。Python では値を受け取って値を返し、例外が発生するとアクティビティが失敗します。

**ワークフローの `handle()`** は、`{"arguments": [...], "results": [...]}` を `$1` で受け取ります。結果は、完了したステップごとに一つ入ります。応答として、次のステップを返します。

| ステップ | 次の呼び出しで渡される結果 |
| --- | --- |
| `{"activity": "charge", "arguments": [25]}` | アクティビティの戻り値 |
| `{"signal": "approval"}` | シグナルの引数。例：`[true]` |
| `{"signal": "approval", "timeout_seconds": 300}` | 同上。時間切れの場合は `null` |
| `{"sleep_seconds": 60}` | `null` |
| `{"complete": value}` または `{"fail": "message"}` | ワークフローが終了する |

次のワークフローは、誰かが承認すると注文の代金を請求します。必要なスクリプトを生成します。

```bash
mkdir approval && cd approval
dw scaffold worker --kind=workflow --type=approval --queue=approvals
dw scaffold worker --kind=activity --type=charge --queue=approvals
dw scaffold client --type=approval --queue=approvals
```

次の関数を `approval-workflow-worker.sh` に入れます。

```bash
handle() {
  jq -c '.arguments[0] as $order | .results as $results
    | if ($results | length) == 0 then {signal: "approval", timeout_seconds: 300}
      elif $results[0] != [true] then {complete: "not approved"}
      elif ($results | length) == 1 then {activity: "charge", arguments: [$order]}
      else {complete: $results[1]} end' <<<"$1"
}
```

両方の Worker を起動します。次に、注文を開始して承認します。

```bash
./client.sh start order-1 '[25]'
./client.sh signal order-1 approval '[true]'
./client.sh result order-1     # "Hello, 25!", from the example activity
```

Worker は、完了したステップについても `handle()` を再び呼び出し、ステップが変わっていないことを確認します。そのため、判断には `$1` だけを使い、HTTP リクエストなどの時間のかかる処理はアクティビティに任せてください。ステップより先に届いたシグナルも失われません。また、Worker を再起動しても、待機はそのまま続きます。

## 知っておくとよいこと {#good-to-know}

- **リトライ：** アクティビティは、成功するか、`give_up`（Python では `GiveUp`）で断念するまで試行されます。支払いなど、2 回行われては困る処理では、そのステップに `"retry_policy": {"max_attempts": 1}` を追加してください。
- **ステップの変更：** 終了していない実行は、開始したときのステップを保ちます。`handle()` が別のステップを返すようになると、Worker はどのステップかを知らせ、その実行の処理を止めます。元のステップに戻すか、新しいワークフロータイプを使ってください。
- **キャンセル：** Worker はすぐに実行を終了します。実行中のアクティビティは最後まで動きますが、その結果は破棄されます。
- **数値：** `7` は整数、`7.0` は小数です。jq は計算時に `.0` を落とします。残すには `jq "$AVRO_JSON .[0] / 2 | double"` と書きます。関数 `double` は `avro_json.sh` にあります。
- **バイト列：** `{"$type": "bytes", "base64": "AP8="}` と書きます。
- **大きな値：** [外部ストレージ](../features/external-payload-storage.md)にある値を、スクリプトは読み取れません。その場合は停止し、理由を表示します。同じキューで SDK を使う Worker も動かしておけば、そのようなタスクはそちらが処理します。

## Server の設定 {#server-settings}

`dw server:start-dev` では、次の設定が有効です。ほかの Server では無効になっており、足りない設定があるとスクリプトがその名前を表示します。使うものに応じて `true` に設定してください。

| 実行するもの | 設定 |
| --- | --- |
| アクティビティ Worker | `DW_AVRO_JSON_ACTIVITY_ARGUMENTS_ENABLED`, `DW_AVRO_JSON_ACTIVITY_WORKER_INPUT_ENABLED`, `DW_AVRO_JSON_STRICT_ACTIVITY_WORKERS_ENABLED` |
| ワークフロー Worker | `DW_AVRO_JSON_WORKFLOW_WORKER_INPUT_ENABLED`, `DW_AVRO_JSON_WORKFLOW_TASK_RESPONSES_ENABLED`, `DW_AVRO_JSON_STRICT_WORKFLOW_WORKERS_ENABLED` |
| `client.sh signal` | `DW_AVRO_JSON_SIGNAL_INPUT_ENABLED` |
| `client.sh update` | `DW_AVRO_JSON_UPDATE_INPUT_ENABLED` |
| `client.sh message` | `DW_AVRO_JSON_MESSAGE_STREAM_INPUT_ENABLED` |

Server が複数ある場合は、最初のスクリプトを起動する前に、すべての Server で設定してください。Server には[トークン](./server.md#authentication)が必要です。トークンなしで動いている Server は、これらのスクリプトを拒否します。

## ほかの言語の Worker {#another-language}

生成された Python の Worker は、二つのファイル、合わせて約 400 行の完全な例です。これを手本にしてください。各リクエストは [Worker プロトコル](./worker-protocol.md)で説明しています。JSON だけを読む Worker では、次の点が重要です。

1. **strict として登録します。** `capabilities` に `avro_json_strict_v1` を入れます。アクティビティ Worker は `avro_json_activity_arguments_v2` と `activity_delivery_release_v1` を、ワークフロー Worker は `avro_json_workflow_task_responses_v2` を加えます。
2. **応答を確認します。** 確認は登録のたびに行います。同じケイパビリティを示す `avro_json_strict` が応答にある場合だけ、タスクを要求します。
3. **`registration_token` を送ります。** この応答に含まれる値を、すべてのリクエストに付けます。
4. **アクティビティの開始を申告します。** 実行する前に `/admit` を呼び出します。
5. **リースを延長します。** 実行中は、コードと並行して 5 秒ごとに `/renew-lease` を呼び出します。キャンセルされた実行のクリーンアップでは、リースは最長 60 秒で、クリーンアップが先に終わる場合はさらに短くなります。延長しないと、アクティビティがまだ実行中でも、Server がもう一度開始します。ワークフローがハートビートタイムアウトを設定している場合は、`/heartbeat` も送ります。
6. **履歴のすべてのページを読みます。** `next_history_page_token` が `null` になるまで続けます。
7. **マップのメンバーの順序を保ちます。** 読み取るときも書き込むときも、並べ替えないでください。

値は次のような形で、型ごとに名前が付いています。

```json
{"codec": "avro-json", "value": {"value": {"durable_workflow.protocol.StringValue": {"string": "Ada"}}}}
```

型の一覧は[値の形式](./avro-value-protocol.md)にあります。Server は、このような Worker に、読み取れない値を送ることはありません。そうした値を含むタスクは、SDK を使う Worker を待ちます。その理由は、すべて[契約](https://github.com/durable-workflow/server/blob/main/docs/contracts/avro-json-strict-mode.md)に記載されています。

## SDK で JSON を使う {#first-party-sdks}

SDK は値をバイナリで送ります。プロキシやログで値を読めるようにするには、SDK で JSON を有効にし、Server で上記の設定を有効にします。保存されるデータは変わらないため、いつでも無効に戻せます。

| SDK | オプション |
| --- | --- |
| Go | `client.Config` と `worker.Config` の `AvroJSON: true` |
| PHP | `Client` の `avroJson: true` |
| Python | `Client` の `avro_json=True` |
| Rust | `Client::builder` の `.avro_json(true)` |
| TypeScript | `Client` と `Worker` の `avroJson: true` |
