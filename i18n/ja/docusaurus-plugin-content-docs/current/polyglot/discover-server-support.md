---
sidebar_position: 13
title: Server の対応機能を調べる
description: バージョン番号を比べる代わりに、稼働中の Durable Workflow Server に対応機能を問い合わせ、登録の応答を読み取る方法を説明します。
tags:
  - server
  - agents
  - compatibility
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Server の対応機能を調べる {#discover-what-a-server-supports}

ツール、スクリプト、エージェントで、Server がある機能に対応しているかどうかを知る必要がある
場合は、Server に問い合わせてください。このドキュメントのバージョン表から推測しないでください。
バージョン表でわかるのは、どのリリースをインストールすべきかです。どのリリースが稼働しているか、
その名前空間がどう設定されているかはわかりません。

読み取る応答は二つあります。

1. `GET /api/cluster/info` は、Server が提供するものを示します。
2. Worker の登録に対する応答は、その Worker が使えるものを示します。

## Server に問い合わせる {#ask-the-server}

`GET /api/cluster/info` は、Worker、閲覧者、運用者、管理者のどのトークンでも読み取れます。

```bash
curl -sS "$DURABLE_WORKFLOW_SERVER_URL/api/cluster/info" \
  -H "Authorization: Bearer $DURABLE_WORKFLOW_AUTH_TOKEN" \
  -H "X-Namespace: default" \
  | jq '{
    control_plane: .control_plane.version,
    worker_protocol: .worker_protocol.version,
    signal_with_start: .capabilities.signal_with_start,
    timeout_cleanup: .worker_protocol.server_capabilities.timeout_cleanup,
    payload_storage: .namespace.external_payload_storage.status,
    max_payload_bytes: .limits.max_payload_bytes
  }'
```

Server 3.73.0 は次のように応答します。

```json
{
  "control_plane": "2",
  "worker_protocol": "1.20",
  "signal_with_start": true,
  "timeout_cleanup": {
    "supported": true,
    "version": 1
  },
  "payload_storage": "available",
  "max_payload_bytes": 2097152
}
```

`dw server:info --output=json` も同じドキュメントを出力します。

| 知りたいこと | 確認する場所 |
| --- | --- |
| API を呼び出せるか | `control_plane.version` |
| どの Worker プロトコルを使うか | `worker_protocol.version` |
| クライアントまたは運用者向けの機能があるか | `capabilities` |
| ワークフローまたは Worker 向けの機能があるか | `worker_protocol.server_capabilities` |
| 自分の名前空間が存在し、大きなペイロードを保存できるか | `namespace` |
| リクエストはどこまで大きくできるか | `limits` |

## 応答から判断する {#decide-from-the-answer}

- **項目がない場合や `false` の場合は、非対応とみなします**。古い Server は、自身が知らない機能を
  応答に含めません。
- **項目の形は一つとは限りません**。`true`、`"supported": true` を含むオブジェクト、リスト、
  バージョン番号のいずれの場合もあります。
- **リリース番号で判断しないでください**。`version` は、稼働しているビルドを示します。
  `supported_sdk_versions` は Server が想定する SDK のリリースを列挙しますが、クライアントが
  接続できるかどうかを決めるのはプロトコルバージョンです。
- **アップグレード後にもう一度問い合わせてください**。ノードを置き換えている間は、二つの応答が
  異なるリリースから返ることがあります。どのノードが応答したかは、`server_id` と `version` で
  わかります。

次の確認処理は、Server にない機能を使う前に停止します。

<Tabs groupId="sdk">
<TabItem value="go" label="Go">

```go
info, err := c.ClusterInfo(context.Background())
if err != nil {
	log.Fatal(err)
}
if !info.HasCapability("signal_with_start") {
	log.Fatal("this Server has no signal-with-start")
}
```

`ClusterInfo` には Go SDK 1.21.0 以降が必要です。

</TabItem>
<TabItem value="php" label="PHP">

```php
$info = $client->clusterInfo();
if (! ($info->capabilities['signal_with_start'] ?? false)) {
    throw new RuntimeException('This Server has no signal-with-start.');
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
info = await client.get_cluster_info()
if info["capabilities"].get("signal_with_start") is not True:
    raise SystemExit("This Server has no signal-with-start.")
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
let info = client.cluster_info().await?;
if info["capabilities"]["signal_with_start"] != true {
    return Err("this Server has no signal-with-start".into());
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```typescript
const response = await fetch(`${process.env.DURABLE_WORKFLOW_SERVER_URL}/api/cluster/info`, {
  headers: {
    Authorization: `Bearer ${process.env.DURABLE_WORKFLOW_AUTH_TOKEN}`,
    'X-Namespace': 'default',
  },
});
if (!response.ok) throw new Error(`Discovery failed with ${response.status}`);
const info = (await response.json()) as { capabilities: Record<string, unknown> };
if (info.capabilities.signal_with_start !== true) {
  throw new Error('This Server has no signal-with-start.');
}
```

TypeScript クライアントにはディスカバリー用のメソッドがないため、この例では API を呼び出します。

</TabItem>
</Tabs>

## 登録の応答を読む {#read-the-registration-reply}

SDK の Worker を使う場合は、SDK がこの処理を行います。独自の Worker を書く場合に、この節を読んで
ください。

Worker は `POST /api/worker/register` で登録します。応答には独自の `server_capabilities` があり、
この登録で使える機能が列挙されます。`/api/cluster/info` のリストより短いことがあるため、登録後は
応答のリストに従ってください。たとえば、Server 3.73.0 は `workflow_task_turns` を
`/api/cluster/info` に列挙しますが、プロトコル `1.20` で登録した Worker への応答には含めません。

Worker がさらに多くの機能を求める方法と、その後の応答でリストがダイジェストに短縮される仕組みに
ついては、[機能ディスカバリー](./worker-protocol.md#capability-discovery)を参照してください。

## Server が拒否した場合 {#if-the-server-refuses}

バージョンが一致しない場合は、使うべきバージョンを示す `400` が返ります。

| `reason` | 意味 |
| --- | --- |
| `missing_control_plane_version` | `supported_version` にあるバージョンを指定して、`X-Durable-Workflow-Control-Plane-Version` を送ってください。 |
| `unsupported_control_plane_version` | 送信したバージョンに Server が対応していません。 |
| `unsupported_protocol_version` | Server が受け付けないプロトコルバージョンを Worker が要求しました。 |

何を変更すべきかは、`remediation` フィールドに示されます。同じリクエストをリトライしないでください。

## バージョン表を使う場面 {#when-to-use-the-version-tables}

使用している SDK で何ができるかは、Server からはわかりません。SDK のリリースを選ぶときは
[機能索引](../capabilities.md)を、アップグレードを計画するときは
[バージョン互換性](../compatibility.md)を使ってください。Server が稼働し始めたら、その Server 自身の
応答に従ってください。

## 関連項目 {#see-also}

- [Server API リファレンス](./server-api-reference.md#discovery-and-health)
- [エージェント運用ループ](../agent-operating-loop.md)
- [複数ノード構成のチェックリスト](../multi-node-checklist.md)
