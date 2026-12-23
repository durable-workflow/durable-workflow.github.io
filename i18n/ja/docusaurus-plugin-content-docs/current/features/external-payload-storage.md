---
sidebar_position: 21
title: 外部ペイロードストレージ
description: Durable Workflow Server が所有する名前空間のストレージポリシーと認証付きの転送によって、大きなエンコード済みペイロードをワークフロー履歴の外に置く方法と、Go、PHP、Python、Rust、TypeScript の SDK がそれをアップロードし取得する方法を説明します。
tags:
  - payloads
  - storage
  - history
keywords:
  - 外部ペイロードストレージ
  - 大容量ペイロード
  - ペイロードの外部保存
  - ランタイム外部ペイロード転送
  - ペイロード参照
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# 外部ペイロードストレージ {#external-payload-storage}

外部ペイロードストレージは、大きなエンコード済みの値をワークフロー履歴の外に置きます。名前空間で
これを有効にすると、クライアントや Worker は名前空間のしきい値を超える値を Server にアップロードし、
履歴にはその代わりに小さな参照が保存されます。Worker とクライアントは、値が必要になったときに
Server を通じてバイト列を取得します。

ストレージ、その保存場所、整合性の確認、保持、削除を所有するのは Server です。SDK は通常の Server
URL、名前空間、認証情報を使い、ストレージの場所やストレージの認証情報を受け取ることはありません。

外部化しても制限はなくなりません。Server は引き続き、各ペイロードのサイズ、各リクエスト、各名前空間の
合計ストレージを制限し、履歴はすべての参照を引き続き数えます。

## Server が保存するものと拒否するもの {#what-the-server-stores-and-refuses}

### 名前空間のポリシー {#namespace-policy}

各名前空間にはストレージポリシーが一つあります。ポリシーは、ドライバー、有効かどうか、
`threshold_bytes`、任意の保存場所からなります。`GET /api/cluster/info` は、選択された名前空間の
ポリシーを `namespace.external_payload_storage` の下に、`status` とともに報告します。

| ステータス | 意味 |
| --- | --- |
| `unconfigured` | 名前空間にポリシーがありません。すべての値はインラインのままです。 |
| `disabled` | ポリシーは存在しますが無効になっています。既存の参照は引き続き読み取れます。 |
| `available` | しきい値を超える新しい値を参照として保存できます。 |
| `driver_unavailable` | ポリシーが、この Server では使えないドライバーを指定しています。 |

Server は外部ペイロードを `local` ドライバーで、ファイルシステムのディレクトリに保存します。別の
ドライバーを指定するポリシーは `422 development_external_storage_driver_unqualified` で拒否されます。
名前空間を担当するすべての Server プロセスがそのディレクトリにアクセスできなければならないため、
複数ノードのデプロイでは、同じパスにマウントされた共有ストレージが必要です。

エンコード後のサイズが `threshold_bytes` を**超える**値はストレージに送られ、それ以下の値はインラインの
ままです。しきい値がない場合、Server は自身のペイロード上限を使います。また SDK は、そうしなければ
リクエストが Server のリクエスト上限を超える場合に、より小さな値を参照として保存することがあります。

### 参照 {#the-reference}

保存された値は、参照エンベロープに置き換えられます。

```json
{
  "codec": "avro",
  "external_payload": {
    "schema": "durable-workflow.v2.runtime-external-payload-reference.v1",
    "reference_id": "ep_01JFXQ5V8M3TQ2N6Z4R7B9C1DE",
    "codec": "avro",
    "size_bytes": 4194304,
    "sha256": "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
  }
}
```

参照には保存場所が含まれません。バイト列は Avro エンベロープの base64 `blob` 文字列の UTF-8 バイト列で
あり、`size_bytes` と `sha256` はまさにそのバイト列を対象とします。Server は、どのペイロード
スロットでも、プロバイダー固有の `external_storage` エンベロープやストレージ URI を拒否します。

### アップロードと取得 {#upload-and-fetch}

`POST /api/external-payloads/v1` はバイト列をアップロードし、
`GET /api/external-payloads/v1/{referenceId}` はそれを取得します。どちらも、Worker、オペレーター、
管理者のいずれかの認証情報と `X-Namespace`、さらに `X-Durable-Workflow-Payload-Codec`、
`X-Durable-Workflow-Payload-Size`、`X-Durable-Workflow-Payload-SHA256` ヘッダーを受け取ります。
Server は次のことを行います。

- 本文を読む前に、宣言されたサイズを最大値（既定では 64 MiB、`DW_EXTERNAL_PAYLOAD_MAX_BYTES`）と
  照合します。
- 参照をコミットする前に、実際のサイズと SHA-256 を検証し、同じ名前空間の同じバイト列には同じ参照を
  返します。
- すべての参照の検索を認証済みの名前空間に結び付けるため、別の名前空間の参照は見つからず、その存在も
  開示されません。
- 保存されたバイト列を返す前に、もう一度検証します。
- 放棄されたアップロードの期間（既定では 3,600 秒、`DW_EXTERNAL_PAYLOAD_UPLOAD_EXPIRY`）内にどの
  ワークフロー状態もアップロードを使わなければ、それを期限切れにします。参照を保存する最初の受け付け
  られたリクエストがその参照を使用し、使用された参照は、それを保持するワークフロー状態がある限り
  存続します。
- 名前空間のバイト数とオブジェクト数のクォータが設定されていれば、それを適用します。

参照 ID を持っているだけではアクセス権は与えられず、クライアント向けの削除ルートもありません。

| ステータス | 理由 | 対処 |
| --- | --- | --- |
| `401`、`403` | `external_payload_unauthorized` | 認証情報、ロール、名前空間を修正します。 |
| `404` | `external_payload_not_found`、`namespace_not_found` | オブジェクトを復元するか、参照または名前空間を修正します。存在しない値を `null` としてデコードしてはいけません。 |
| `409`、`422` | `external_payload_integrity_mismatch`、`external_payload_completion_conflict`、その他の参照に関する理由 | 宣言したサイズ、ハッシュ、コーデックを修正します。作り上げたタスクの識別情報で完了をリトライしてはいけません。 |
| `410` | `external_payload_expired` | アップロードが期限内に使用されませんでした。もう一度アップロードします。 |
| `413` | `external_payload_oversized` | エンコード後の値を小さくします。 |
| `415` | `external_payload_unsupported` | `application/octet-stream` と `avro` コーデックを送ります。 |
| `424` | `external_payload_storage_access_denied` | ストレージが Server 自身のアクセスを拒否しました。Server のユーザーにディレクトリの読み取りと書き込みの権限を与えてください。早めにリトライしても解決しません。 |
| `429` | `external_payload_namespace_bytes_exhausted`、`external_payload_namespace_objects_exhausted`、`external_payload_completion_budget_exhausted` | 容量を空けてから、元の操作の予算内でリトライします。 |
| `503` | `external_payload_unavailable`、`external_payload_namespace_quota_unavailable`、`storage_pressure`、`storage_admission_unavailable` | ストレージを復旧するか、ストレージの受け入れを待ってからリトライします。 |

完全な契約（バージョン 2）は
[`external-payload-transport.openapi.yaml`](/platform-protocol-specs/external-payload-transport.openapi.yaml)
として公開されています。`curl` によるアップロードと取得の実例については
[ランタイム外部ペイロード転送](../polyglot/server-api-reference.md#runtime-external-payload-transport)を
参照してください。

### 参照が現れる場所 {#where-references-appear}

ワークフロー、アクティビティ、子ワークフロー、シグナル、クエリ、更新、副作用、スケジュール、
ストリーム、結果のペイロードは、いずれも参照を保持できます。ワークフローの describe は完全な
`input_envelope` と `output_envelope` を保持しますが、表示するには大きすぎる値の場合、デコードされた
`input` や `output` は `null` になります。`payload_previews.input_omitted` と `output_omitted` によって、
それを本当の `null` と区別できます。完全な値は、SDK または取得ルートを通じて読み取ってください。

## 名前空間を設定する {#configuring-a-namespace}

管理者は、`PUT /api/namespaces/{namespace}/external-storage` または CLI で名前空間のストレージを
有効にします。この例は、256 KiB を超える値をマウントされたディレクトリの下に保存します。

```bash
dw namespace:set-storage-driver billing local \
  --uri=file:///var/lib/durable-workflow/payloads/billing \
  --threshold-bytes=262144
dw storage:test --namespace=billing --json
```

`--uri` がない場合、Server は作業ディレクトリの下の `storage/app/external-payloads/<namespace>` を
使います。`dw storage:test` は、ポリシーを通じて小さなテストペイロードと大きなテストペイロードを
書き込み、読み取り、検証し、削除して、失敗したステップを報告します。確認するのはストレージのパスで
あり、各 SDK のワークフロー実行やバックアップからの復元までは確認しません。また、テストするのは
応答したノードだけなので、ノード間でボリュームを共有していなくても成功します。
[複数の Server](../deployment.md#small-clustered-deployments)を参照して
ください。

ポリシーを無効にしても、既存の参照は引き続き読み取れます。ポリシーを新しいディレクトリに向けると、
新しいオブジェクトはそこに送られますが、既存のオブジェクトは書き込まれたディレクトリに残ります。
オブジェクトがまだ残っているディレクトリは、それらのオブジェクトが回収されるまですべてマウントした
ままにしてください。存在しないディレクトリは `external_payload_storage_binding_unavailable` を返します。
[名前空間とストレージ](../polyglot/server-api-reference.md#namespace-and-storage)と
[CLI の名前空間とストレージのコマンド](../polyglot/cli-reference.md#namespace-set-storage-driver)を
参照してください。

## SDK から使う {#use-it-from-an-sdk}

ワークフローとアクティビティのコードが参照を目にすることはありません。SDK は値をデコードする前に
バイト列を取得して検証します。SDK によって異なるのは、アップロードするタイミングです。

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package payloads

import (
	"go.durable-workflow.com/sdk/client"
	"go.durable-workflow.com/sdk/worker"
)

func newClient(endpoint, token string) (*client.Client, error) {
	return client.New(client.Config{Endpoint: endpoint, Token: token, OffloadLargePayloads: true})
}

func newWorker(registry *worker.Registry, endpoint, token string) *worker.Worker {
	return worker.New(registry, worker.Config{
		Endpoint:             endpoint,
		Token:                token,
		TaskQueue:            "billing",
		OffloadLargePayloads: true,
	})
}
```

Go の Worker と `Handle.Result` は常に参照を取得します。アップロードはオプトインです。
`client.Config.OffloadLargePayloads` は大きな開始、シグナル、クエリ、更新の入力を保存し、
`worker.Config.OffloadLargePayloads` は大きなアクティビティとワークフローの結果（さらに 1.8.0 以降で
Native 3.58.0 以降の場合は、更新と副作用の結果）を保存します。これを指定しない場合、クライアントが
入力をアップロードするのは、準備したシグナルまたは更新に対して `Offload` を呼び出したときだけです。
Go ドキュメントの[外部ペイロードストレージ](https://go.durable-workflow.com/sdk/client/#Config)を参照して
ください。

</TabItem>
<TabItem value="php" label="PHP">

PHP の `Client` と `Worker` は、名前空間のストレージが `available` であれば自動的にアップロードと
取得を行い、設定は不要です。`GET /api/cluster/info` からポリシーを読み取り、しきい値を超える値や
リクエストに収めるために必要な値をアップロードし、Worker のアップロードをタスクのリースの期間内に
収めます。

</TabItem>
<TabItem value="python" label="Python">

Python の `Client` と `Worker` は、名前空間のストレージが `available` であれば自動的にアップロードと
取得を行い、設定は不要です。パッケージ内の `ExternalStorageDriver` ヘルパーはアプリケーションが所有
するストレージに書き込み、Server はそれらが生成するエンベロープを拒否します。Python SDK ドキュメントの
[外部ペイロードストレージ](https://python.durable-workflow.com/guides/values/#large-values)を参照してください。

</TabItem>
<TabItem value="rust" label="Rust">

Rust の `Client` と `Worker` は、名前空間のストレージが `available` であれば自動的にアップロードと
取得を行い、設定は不要です。検出したポリシーを定期的に更新し、Worker のアップロードをタスクの
リースの期間内に収めます。

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="payload-offload.ts"
import { Client } from '@durable-workflow/sdk/client';
import { Worker } from '@durable-workflow/sdk/worker';

export const client = new Client({
  endpoint: 'http://localhost:8080',
  token: process.env.DW_OPERATOR_TOKEN,
  externalPayloads: { offload: true },
});

export const worker = new Worker({
  endpoint: 'http://localhost:8080',
  token: process.env.DW_WORKER_TOKEN,
  taskQueue: 'billing',
  externalPayloads: { offload: true },
});
```

TypeScript のクライアントと Worker は常に参照を取得します。アップロードはオプトインです。
`externalPayloads: { offload: true }` は名前空間のしきい値に従い、`thresholdBytes` はそれより低い
しきい値を設定します。送信できないリクエストは `external_payload_oversized`、`payload_too_large`、
`external_payload_unavailable` のいずれかで拒否され、インラインにフォールバックすることはありません。

</TabItem>
</Tabs>

[ワークフローストリーム](../polyglot/workflow-streams.md)の項目は扱いが異なります。Python SDK は
設定済みのストレージドライバーでその参照を解決しますが、Go、PHP、Rust の SDK は不透明な参照として
返します。

## しきい値を選ぶ {#choose-a-threshold}

しきい値は、元のファイルや JSON のサイズではなく、エンコード後のバイト数に適用されます。Server の
ペイロード上限とリクエスト上限に対して余裕を残し、SDK が使う上限は、検出した転送情報の
`limits.max_payload_bytes` から読み取ってください。しきい値が低すぎると、小さな値にもアップロードと
保存オブジェクトが発生します。[構造上の制限](../constraints/structural-limits.md#payload-size)を
参照してください。

## デコードの信頼境界 {#decode-trust-boundary}

保存とデコードは別のものです。Server が保持するのはエンコード済みのバイト列ですが、それをデコード
する Worker、クライアント、エクスポートツールにはアプリケーションの値が見えます。ハッシュとサイズが
証明するのは整合性であり、機密性ではありません。Worker の外で値を読めないようにするには、アップロード
の前に値を暗号化する[ペイロード保護](../polyglot/payload-protection.md)を使ってください。

## リプレイ、保持、クリーンアップ {#replay-retention-and-cleanup}

- **リプレイ。** Worker は、バイト列を取得して検証した後でのみ、保存された値をデコードします。
  オブジェクトが存在しないか変更されている場合、タスクは失敗します。`null` に置き換えられることは
  ありません。
- **保持。** ワークフロー履歴、スケジュール、更新、ストリームの項目、アクティビティの状態が、それぞれの
  参照を所有します。保持期間によってランが削除されると、Server はその参照を解放し、どの名前空間でも
  そのオブジェクトを保持するものがなくなった時点でオブジェクトを削除します。削除は削除処理のコミット
  後に行われるため、ストレージの障害が起きても、削除は保留されたまま後のパスで実行されます。
  `GET /api/system/external-payload-cleanup` は未処理の件数を報告し、
  `POST /api/system/external-payload-cleanup/pass` はパスを一回実行します。
- **キャッシュ。** 取得したバイト列の SDK のキャッシュには上限があります。キャッシュのエントリを
  追い出しても、オブジェクトが削除されることはありません。
- **履歴のエクスポート。** エクスポートはバイト列ではなく参照を保持するため、そのチェックサムは
  オブジェクトがまだ存在することを証明しません。`dw workflow:history-archive` は、参照されているすべての
  オブジェクトをバックアップ保留のもとで
  [自己完結型の検証済みアーカイブ](../polyglot/cli-reference.md#workflow-history-archive)にコピーします。
  [保持とアーカイブ](../retention.md#export-before-pruning)を参照してください。
- **Redrive。** [redrive](../failures-and-recovery.md#redrive)は、再利用する結果や入力が外部
  ストレージに保持されているランを拒否します。
- **バックアップ。** 復旧ポイントには、データベースとすべてのストレージディレクトリを揃えて含める
  必要があります。

## 関連項目 {#see-also}

- [データの受け渡し](../defining-workflows/passing-data.md)
- [構造上の制限: ペイロードのサイズ](../constraints/structural-limits.md#payload-size)
- [Server API: ランタイム外部ペイロード転送](../polyglot/server-api-reference.md#runtime-external-payload-transport)
- [ペイロード保護](../polyglot/payload-protection.md)
