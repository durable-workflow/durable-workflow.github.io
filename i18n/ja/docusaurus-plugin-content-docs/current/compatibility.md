---
sidebar_position: 17
title: 組み合わせて使えるバージョン
description: Server、dw コマンド、5 つの SDK の現在のバージョン、リリースで変わりうること、プログラムから Server に対応機能を問い合わせる方法を説明します。
tags:
  - compatibility
  - operations
keywords:
  - バージョンの互換性
  - サポートされるバージョン
  - セマンティックバージョニング
  - クラスター情報
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# 組み合わせて使えるバージョン {#version-compatibility}

## 現在のバージョン {#last-qualified-reproducible-tuple}

次のバージョンは、組み合わせてテストしたものです。バージョン番号はそれぞれ独立しているため、同じではありません。

| コンポーネント | バージョン | インストール |
|-----------|-------------------|------------------|
| Server | `%%artifact.serverVersion%%` | `%%artifact.serverDockerHubImage%%` |
| Helm チャート | `%%artifact.helmChartVersion%%` | `%%artifact.helmChartInstallIdentity%%` |
| CLI | `%%artifact.cliVersion%%` | `%%artifact.cliInstallerEnv%%` |
| Go SDK | `%%artifact.goModuleVersion%%` | `%%artifact.goModulePin%%` |
| PHP SDK | `%%artifact.phpSdkVersion%%` | `%%artifact.phpSdkComposerPackage%%` |
| Python SDK | `%%artifact.pythonSdkVersion%%` | `%%artifact.pythonPackagePin%%` |
| Rust SDK | `%%artifact.rustSdkVersion%%` | `%%artifact.rustCargoRequirement%%` |
| TypeScript SDK | `%%artifact.typescriptSdkVersion%%` | `%%artifact.typescriptPackagePin%%` |

プログラム向けの同じ一覧：[`stable-releases.json`](/stable-releases.json)

## すべてを一度にアップグレードする必要はありますか？ {#runtime-protocol-compatibility}

いいえ。**まず Server をアップグレードし**、Worker とクライアントは都合のよいときにアップグレードしてください。

**Server 3.77.1 には新しい Worker が必要です。** Go 1.27.0、PHP 3.70.0、Python 2.64.0、Rust 6.17.0、TypeScript 0.7.0 以降です。古い Worker を停止し、Server をアップグレードしてから、新しい Worker を起動してください。その間、ワークフローは待機します。Server は古い Worker を `worker_sdk_too_old` で拒否します。

- **古い SDK は新しい Server で動きます。** ただし、上記の Worker は除きます。
- **新しい SDK は古い Server で動きます。** ただし、その Server にない機能は使えません。使うと、SDK は機能名を示すエラーで止まります。
- **SDK に対して古すぎる、または新しすぎる Server** は、ワークフローの途中ではなく、開始時に `unsupported_protocol_version` で SDK を拒否します。

機能の一覧は[各 SDK が対応する機能](./capabilities.md)、手順は[停止せずに Worker と Server をデプロイする](./polyglot/worker-build-id-rollout.md)にあります。

### Server 3.79.0 の後は Worker もアップグレードする {#after-server-3-79}

対応するバージョンは、Go 1.28.0、PHP 3.71.0、Python 2.65.0、Rust 6.18.0、TypeScript 0.8.0 です。

- **Worker をアップグレードする前に：** キャンセルされたワークフローは、待っている子ワークフローもキャンセルするようになります。子を続行させる必要がある場合は、[先に `abandon` を設定](./features/child-workflows.md#child-cancellation-policy)してください。
- **タスクキューのすべての Worker をアップグレードしてください。** 一つずつでかまいません。新しい Worker が続きを実行したワークフローのなかには、古い Worker では続けられないものがあります。そのようなワークフローは新しい Worker を待ちます。
- **スコープをキャンセルしたときから止まったままのワークフローがあります。** 履歴に `CancellationScopeRequested` はありますが、`CancellationScopeDelivered` がありません。Go と TypeScript では、Server が 3.79.0 になるとすぐに続行します。PHP、Python、Rust では、Worker にも新しいバージョンが必要です。

## リリースで変わりうること {#release-rules}

| リリース | 例 | 変わりうること |
| --- | --- | --- |
| パッチ | 3.75.0 から 3.75.1 | 不具合の修正 |
| マイナー | 3.75 から 3.76 | 機能、フィールド、設定の追加。Server では[スキーマのアップグレード](./deployment.md#upgrading)が必要になることがあり、その場合はリリースノートに記載されます |
| メジャー | 3 から 4 | 利用中のものの削除や変更。手順はリリースノートに記載されます |

- **開いているワークフローは、次のマイナーバージョンへのアップグレード後も続きます。** 実行がそれより長く開いている場合は、[何か月も待つワークフロー](./deployment.md#long-waits)を読んでください。
- **知らないフィールドは無視してください。** `dw --json` や API の出力には、マイナーリリースで新しいフィールドが増えます。
- **`diagnostic_only` と記されたフィールドには依存しないでください。** いつでも変わる可能性があります。

プログラム向けの完全な規則は [`compatibility-contract.json`](/compatibility-contract.json) にあります。

## Server に対応機能を問い合わせる {#ask-the-server}

プログラムがさまざまな Server を相手にする場合は、Server に問い合わせてください。バージョン番号で判断しないでください。

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
info, err := c.ClusterInfo(context.Background())
if err != nil {
	log.Fatal(err)
}
if !info.HasCapability("signal_with_start") {
	log.Fatal("this Server has no signal-with-start")
}
```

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

</TabItem>
</Tabs>

- `dw server:info --json` は応答全体を表示します。
- **クライアント向けの機能**は `capabilities`、**Worker 向けの機能**は `worker_protocol.server_capabilities`、**サイズ**は `limits` にあります。
- 項目が `false` の場合や存在しない場合、その機能はありません。項目は `"supported": true` を含むオブジェクトのこともあります。
- アップグレードした後は、もう一度問い合わせてください。

独自の Worker を書く場合は、[機能ディスカバリー](./polyglot/worker-protocol.md#capability-discovery)も読んでください。

### Server がバージョンを拒否した場合 {#if-the-server-refuses}

| 理由 | 対処 |
| --- | --- |
| `missing_control_plane_version` | `X-Durable-Workflow-Control-Plane-Version` ヘッダーに、`supported_version` のバージョンを入れて送ります |
| `unsupported_control_plane_version` | このバージョンに対応するクライアントを使います |
| `unsupported_protocol_version` | Worker の SDK、または Server をアップグレードします |
| `worker_sdk_too_old` | Worker の SDK を、メッセージに示されたバージョンにアップグレードします |
