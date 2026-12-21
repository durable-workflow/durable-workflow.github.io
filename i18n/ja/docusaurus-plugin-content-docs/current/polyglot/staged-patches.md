---
sidebar_position: 6
title: 段階的パッチ
description: 新分岐を通る実行が出る前にワークフローのパッチをすべての Worker にデプロイし、その後で有効化、廃止、削除します。
tags: [Go, PHP, Python, Rust, TypeScript, versioning, rollouts, operations]
keywords: [段階的パッチ, staged patches, staged workflow patches, ローリングデプロイ, patched, パッチの廃止, ワークフローのバージョニング, パッチの有効化]
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# 段階的パッチ {#staged-patches}

段階的パッチを使うと、どの実行もワークフローの変更を適用する前に、デプロイ全体にその変更を理解させられます。両方の分岐を含むコードを出荷し、タスクキュー上のすべての Worker が新分岐をリプレイできるようになるまで待ってから、1 回の運用者操作で有効化します。

このページはサービスモード、つまり Go、PHP、Python、Rust、TypeScript の Worker を使う Native Server を対象とします。変更 ID、マーカー、バージョン使用状況チェックについては[バージョニング](../features/versioning.md)を参照してください。

## パッチを段階的に導入する理由 {#why-stage}

ローリングデプロイ中は、古い Worker と新しい Worker が同じタスクキューをポーリングします。通常の `patched()` 呼び出しでは、変更点に最初に到達した新しい Worker が新分岐を記録します。その実行の次のタスクを古い Worker が取得すると、その Worker は持っていない分岐をリプレイできないため、タスクはリプレイエラーで失敗します。ロールバックでも、逆向きに同じ問題が起きます。

段階的パッチは、この危険な期間をなくします。

- 新分岐が選ばれるのは、キュー上の稼働中のワークフロー Worker がすべて、その変更をサポートすると宣言した後だけです。
- 有効化は、デプロイとは別の、明示的で監査される運用者の手順です。
- 記録済みのパッチをリプレイできない Worker は、そのタスクを互換性のある Worker に解放します。実行は未完了のままで、リプレイ修復には送られません。

## 要件 {#requirements}

- すべてのサービングノードで `DW_WORKFLOW_TURN_ENROLLMENT=true` を設定した Native Server。サポートは Server 3.37.0 で初めて提供されました。ワークフローターンへの参加（enrollment）を有効にする前に、スキーマとすべてのサービングノードをアップグレードしてください。Server の[段階的ワークフローパッチ](https://github.com/durable-workflow/server/blob/3.53.0/docs/native-crate.md#staged-workflow-patches)に関する注記を参照してください。
- Worker プロトコル 1.24 をネゴシエートし、サポートするパッチ ID を宣言する Worker。サポートは Go SDK v0.3.0、PHP SDK 3.47.0、Python SDK 2.40.0、Rust SDK 5.8.0、TypeScript SDK 0.4.0 で初めて提供されました。このページの例では Go SDK v1.0.0、PHP SDK 3.52.0、Python SDK 2.44、Rust SDK 5.12.1、TypeScript SDK 0.4.0 を使います。
- ステージと有効化のリクエストに使う `operator` または `admin` トークン。

段階的パッチを適用できるのは、論理的なワークフローターンを使う実行だけです。新しい実行がワークフローターンに参加するのは、参加が有効で、少なくとも 1 つの稼働中のワークフロー Worker がキューを処理し、そのキュー上の稼働中のワークフロー Worker がすべてワークフローターンをサポートしている場合です。空のキューや混在したキューで開始した実行は、存続期間全体にわたって古い履歴形式を使い続け、その実行では段階的パッチは常に旧分岐を通ります。

## 宣言と分岐 {#declare-and-branch}

変更 ID は、Worker がサポートするパッチ ID の一覧にそれを含めると段階的パッチになります。ワークフローには両方の分岐を残し、同じ ID で `patched()` を呼び出します。段階的パッチは常に `-1` から `1` の範囲を使うため、`getVersion()` ではなく真偽値を返す `patched()` 形式を使ってください。

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

const PricingPatch = "pricing-v2"

type Order struct {
	ID string
}

var (
	ProcessOrder = dw.Workflow[Order, string]("orders.process")
	PriceV1      = dw.Activity[Order, string]("orders.price-v1")
	PriceV2      = dw.Activity[Order, string]("orders.price-v2")
)

func processOrder(ctx workflow.Context, order Order) (string, error) {
	if workflow.Patched(ctx, PricingPatch) {
		return workflow.CallActivity(ctx, PriceV2, order)
	}
	return workflow.CallActivity(ctx, PriceV1, order)
}

func NewWorker(endpoint, token string) (*worker.Worker, error) {
	var registry worker.Registry
	if err := worker.RegisterWorkflow(&registry, ProcessOrder, processOrder); err != nil {
		return nil, err
	}
	return worker.New(&registry, worker.Config{
		Endpoint:          endpoint,
		Token:             token,
		TaskQueue:         "orders",
		SupportedPatchIDs: []string{PricingPatch},
	}), nil
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Client;
use DurableWorkflow\Worker;
use DurableWorkflow\Worker\WorkflowContext;

final class OrderWorkflow
{
    public const PRICING_PATCH = 'pricing-v2';

    #[Workflow('orders.process')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        if ($context->patched(self::PRICING_PATCH)) {
            return $context->activity('orders.price-v2', [$orderId]);
        }

        return $context->activity('orders.price-v1', [$orderId]);
    }
}

$client = new Client(
    baseUri: getenv('DURABLE_WORKFLOW_SERVER_URL'),
    token: getenv('DURABLE_WORKFLOW_AUTH_TOKEN'),
);

Worker::create($client, 'orders', supportedPatchIds: [OrderWorkflow::PRICING_PATCH])
    ->register(OrderWorkflow::class)
    ->run();
```

</TabItem>
<TabItem value="python" label="Python">

```python
import asyncio
import os

from durable_workflow import Client, Worker, workflow

PRICING_PATCH = "pricing-v2"


@workflow.defn(name="orders.process")
class OrderWorkflow:
    def run(self, ctx, order_id):
        if (yield ctx.patched(PRICING_PATCH)):
            return (yield ctx.schedule_activity("orders.price-v2", [order_id]))
        return (yield ctx.schedule_activity("orders.price-v1", [order_id]))


async def main():
    async with Client(
        os.environ["DURABLE_WORKFLOW_SERVER_URL"],
        token=os.environ["DURABLE_WORKFLOW_AUTH_TOKEN"],
    ) as client:
        worker = Worker(
            client,
            task_queue="orders",
            workflows=[OrderWorkflow],
            supported_patch_ids=[PRICING_PATCH],
        )
        await worker.run()


asyncio.run(main())
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{Client, Worker};

const PRICING_PATCH: &str = "pricing-v2";

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let client = Client::builder(std::env::var("DURABLE_WORKFLOW_SERVER_URL")?)
        .token(std::env::var("DURABLE_WORKFLOW_AUTH_TOKEN").ok())
        .build()?;
    let mut worker = Worker::new(client, "orders").supported_patch_ids(&[PRICING_PATCH])?;
    worker.register_workflow("orders.process", |ctx, input| async move {
        if ctx.patched(PRICING_PATCH)? {
            ctx.activity("orders.price-v2", input).await
        } else {
            ctx.activity("orders.price-v1", input).await
        }
    });
    worker.run().await?;
    Ok(())
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="staged.ts"
import { Worker } from '@durable-workflow/sdk/worker';
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const PRICING_PATCH = 'pricing-v2';
const priceV1 = defineActivity<[orderId: string], string>('orders.price-v1');
const priceV2 = defineActivity<[orderId: string], string>('orders.price-v2');

const processOrder = defineWorkflow('orders.process', async (ctx, orderId: string) => {
  if (await ctx.patched(PRICING_PATCH)) {
    return ctx.activity(priceV2, orderId);
  }
  return ctx.activity(priceV1, orderId);
});

const worker = new Worker({
  endpoint: process.env.DURABLE_WORKFLOW_SERVER_URL ?? 'http://localhost:8080',
  token: process.env.DURABLE_WORKFLOW_AUTH_TOKEN,
  taskQueue: 'orders',
  workflows: [processOrder],
  supportedPatchIds: [PRICING_PATCH],
});

await worker.run();
```

</TabItem>
</Tabs>

変更 ID は完全一致で比較されます。空にすることはできず、先頭や末尾を空白文字または NUL 文字にすることもできません。空の一覧（Go では `[]string{}`）を指定すると、Worker はどのパッチもサポートする前にワークフローターンへオプトインします。このオプションを省略すると、通常の登録のままです。段階的パッチをネゴシエートしない Server（3.37.0 より前の Native など）では、宣言したパッチは旧分岐を通り、何も記録しません。3.52.1 より前の PHP SDK はそこで通常の `patched()` にフォールバックするため、それらのバージョンでは宣言したパッチに依存しないでください。

## ライフサイクル {#lifecycle}

| 手順 | 行うこと | キューの状態 | 変更点に初めて到達した実行 |
| --- | --- | --- | --- |
| 1. ステージ | 変更 ID をキューに登録します。 | `unready` | 旧分岐を通り、何も記録しません。 |
| 2. ロールアウト | ID を宣言する Worker をデプロイします。残りは置き換えるか停止します。 | ID を持たない稼働中の Worker がいる間は `unready`、その後は `inactive` | `unready`: 上記と同じです。`inactive`: バージョン `-1` を記録し、旧分岐を通ります。 |
| 3. 有効化 | キュー上で変更を有効化します。 | `active` | バージョン `1` を記録し、新分岐を通ります。 |
| 4. 廃止 | `patched()` を `deprecatePatch()` に置き換え、旧分岐を削除します。 | `active` | バージョン `1` を記録します。 |
| 5. 削除 | どの履歴にも不要になったら、呼び出しと宣言を削除します。 | | 変更点はもう存在しません。 |

どの手順でも、すでに判断を持つ実行はその判断を保ちます。

- 記録済みのマーカーは、現在のキューの状態にかかわらず、すべてのリプレイで分岐を決めます。`-1` を記録した実行は、有効化後も旧分岐にとどまります。
- コミット済みの履歴がマーカーなしで変更点を通過した実行は、旧分岐を通っています。リプレイはその実行を旧分岐にとどめます。有効化後も、その実行が同じ変更 ID に再び到達した場合も同様です。
- 実行は変更 ID ごとに 1 回だけ判断します。同じ ID によるその後の `patched()` 呼び出しは、最初の答えを返します。
- キューの状態は、Worker がタスクを取得した時点で固定されます。有効化の直前に取得されたタスクは引き続き `inactive` として判断し、次の取得では `active` が見えます。

### 1. 変更をステージする {#stage}

ステージすると、1 つの名前空間とタスクキューに対して変更 ID が登録されます。この時点では、どの実行にも変化はありません。

```bash
curl -fsS -X POST "$DURABLE_WORKFLOW_SERVER_URL/api/task-queues/orders/staged-workflow-patches" \
  -H "Authorization: Bearer $DW_OPERATOR_TOKEN" \
  -H "X-Namespace: orders-prod" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{"change_id": "pricing-v2"}'
```

応答には、`outcome` として `staged`（同じリクエストを繰り返した場合は `already_staged`）と、`state` を含むパッチが含まれます。参加が無効な間、このリクエストは `409 workflow_turn_enrollment_disabled` で拒否されます。

### 2. ID を宣言する Worker をロールアウトする {#roll-out}

両方の分岐を含み、ID を宣言するビルドをデプロイします。古い Worker と新しい Worker は並行して動作できます。キュー上の稼働中のワークフロー Worker のいずれかが ID を持たない間、パッチは `unready` のままで、新しい判断はマーカーを書き込まずに旧分岐を通ります。

状態を監視します。

```bash
curl -fsS "$DURABLE_WORKFLOW_SERVER_URL/api/task-queues/orders/staged-workflow-patches" \
  -H "Authorization: Bearer $DW_OPERATOR_TOKEN" \
  -H "X-Namespace: orders-prod" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2"
```

`patches` の各エントリには、`change_id`、`state`（`unready`、`inactive`、`active` のいずれか）、取り消せない `active` フラグ、ステージと有効化を行った主体とその日時が含まれます。

少なくとも 1 つの稼働中のワークフロー Worker がキューを処理し、稼働中のワークフロー Worker がすべて ID を宣言すると、パッチは `inactive` になります。アクティビティ専用の Worker は数に含まれません。処理中の Worker も数に含まれます。登録を解除せずに停止した Worker は、ハートビートが古くなるまで数に含まれます。パッチが `inactive` の間、新しい判断は `-1` を記録するため、その実行が旧分岐を選んだことは、何かが有効化される前に永続化されます。

### 3. 有効化する {#activate}

```bash
curl -fsS -X POST "$DURABLE_WORKFLOW_SERVER_URL/api/task-queues/orders/staged-workflow-patches/activate" \
  -H "Authorization: Bearer $DW_OPERATOR_TOKEN" \
  -H "X-Namespace: orders-prod" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{"change_id": "pricing-v2"}'
```

Server は同じトランザクション内で準備状況を確認します。稼働中のワークフロー Worker がいない場合や、稼働中のワークフロー Worker のいずれかが ID を持たない場合は `409 staged_workflow_patch_unready` で拒否し、ステージされていない ID には `404 staged_workflow_patch_not_found` で拒否します。繰り返した場合は `already_active` を返します。

有効化後、新しい取得では `active` が見え、変更点に初めて到達した実行は `1` を記録して新分岐を通ります。有効化は取り消せません。Server は操作した運用者と日時を記録します。

### 4. 旧分岐を廃止する {#deprecate}

旧分岐を削除する前に、最小バージョン `1` で[バージョン使用状況チェック](../features/versioning.md#check-version-usage)を実行します。

```bash
dw workflow:version-usage orders.process pricing-v2 --min-version=1 --namespace=orders-prod
```

**legacy** と **unknown** がどちらも 0 の場合にだけ先に進みます。legacy は `-1` を記録した未完了の実行を数えます。unknown には、マーカーなしで旧分岐を通った実行と、まだ変更点に到達していない実行が含まれます。

次に、同じ位置で同じ ID を使って `patched()` を `deprecatePatch()` に置き換え、旧分岐を削除します。ID は Worker がサポートするパッチ ID に残してください。マーカーを記録した実行をリプレイするために、Worker は引き続きその ID を必要とします。

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go">

```go
func processOrder(ctx workflow.Context, order Order) (string, error) {
	workflow.DeprecatePatch(ctx, PricingPatch)
	return workflow.CallActivity(ctx, PriceV2, order)
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
#[Workflow('orders.process')]
public function run(WorkflowContext $context, string $orderId): string
{
    $context->deprecatePatch(self::PRICING_PATCH);

    return $context->activity('orders.price-v2', [$orderId]);
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
@workflow.defn(name="orders.process")
class OrderWorkflow:
    def run(self, ctx, order_id):
        yield ctx.deprecate_patch(PRICING_PATCH)
        return (yield ctx.schedule_activity("orders.price-v2", [order_id]))
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
worker.register_workflow("orders.process", |ctx, input| async move {
    ctx.deprecate_patch(PRICING_PATCH)?;
    ctx.activity("orders.price-v2", input).await
});
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="staged-deprecated.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const PRICING_PATCH = 'pricing-v2';
const priceV2 = defineActivity<[orderId: string], string>('orders.price-v2');

export const processOrder = defineWorkflow('orders.process', async (ctx, orderId: string) => {
  await ctx.deprecatePatch(PRICING_PATCH);
  return ctx.activity(priceV2, orderId);
});
```

</TabItem>
</Tabs>

`deprecatePatch()` はワークフロー内に変更点を残すため、記録済みのマーカーは引き続き呼び出しと一致します。分岐の判断は返しません。

### 5. 呼び出しを削除する {#remove}

`deprecatePatch()` 呼び出しを削除し、サポートするパッチ ID からその ID を外すのは、未完了の実行にも、今後もリプレイする履歴にも、その ID のマーカーが含まれない場合だけにしてください。これにはクエリ、オフラインのリプレイテスト、エクスポートした履歴も含まれます。ID を宣言しない Worker は、その ID の段階的パッチのマーカーを履歴に持つタスクをすべて解放します。ほとんどのワークフローでは、`deprecatePatch()` を無期限に残しておけます。

Server はステージされた変更をキュー上に保持し続けます。変更 ID を別の変更に再利用しないでください。

## ロールバック {#roll-back}

ロールバック先になり得るすべてのビルドで、ワークフローターンのサポートを維持してください。ワークフローターンを使う実行には、それをサポートする Worker が必要です。空のパッチ一覧でオプトインしたロールバック用ビルドは、パッチを宣言するビルドがそれを記録した実行を処理する間、キュー上の通常の作業を引き受けられます。

**有効化前。** 自由にロールバックできます。ID を持たない稼働中の Worker がいるとパッチは再び `unready` になるため、新しい判断はマーカーなしで旧分岐を通ります。`-1` を記録した実行には、ID を宣言する Worker が必要です。ID を持たない Worker はそのようなタスクを理由 `unsupported_workflow_patch` で解放し、タスクは互換性のある Worker がポーリングするまで待機します。それらの実行が完了するまで、ID を宣言する Worker を少なくとも 1 つ残してください。

**有効化後。** 有効化は元に戻せません。ID を持たない Worker にロールバックすると、パッチは `unready` になります。新しい判断は再び旧分岐を通り、`1` または `-1` を記録した実行は引き続き ID を宣言する Worker を必要とします。稼働中のすべての Worker が再び ID を宣言すると、有効化はまだ効力を持っているため、新しい判断は新分岐を通ります。`unready` の間の判断も旧分岐を使うため、廃止するまではすべてのビルドに旧分岐を残してください。新分岐そのものに誤りがある場合は、新しい変更 ID を同じ方法でステージして有効化し、前方修正（fix forward）してください。

**新しい実行の参加を止める。** サービングノードで `DW_WORKFLOW_TURN_ENROLLMENT=false` を設定すると、新しい実行の参加が止まり、ステージと有効化のリクエストは拒否されます。無効な間に開始した実行は古い履歴形式を使うため、旧分岐を通ります。追跡対象の実行は記録済みの判断を保ち、引き続き互換性のある Worker を必要とします。

解放されたタスクがリプレイ失敗になることはありません。ワークフローコードの変更などによる実際の履歴の不一致は、引き続き通常の[リプレイ失敗と修復](../failures-and-recovery.md)の経路をたどります。

## 関連項目 {#related}

- [バージョニング](../features/versioning.md): 変更 ID、マーカー、バージョン使用状況チェック。
- [ワーカーの互換性とルーティング](./worker-compatibility-routing.md)
- [ワーカーのビルドIDロールアウト](./worker-build-id-rollout.md)
- [段階的ワークフローパッチの契約](https://github.com/durable-workflow/workflow/blob/main/docs/architecture/staged-workflow-patches.md)
