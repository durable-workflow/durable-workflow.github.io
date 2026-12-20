---
sidebar_position: 7
title: 副作用
description: 小さな非決定的な値をワークフロー履歴に一度だけ記録し、どのリプレイでも同じ値が見えるようにする方法を、Go、PHP、Python、Rust、TypeScript の SDK で説明します。
tags:
  - side-effects
  - determinism
  - history
keywords:
  - ワークフローの副作用
  - 非決定的な値
  - リプレイ安全な乱数
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# 副作用 {#side-effects}

副作用は、ワークフローの中で短い非決定的なコードを実行し、その結果を履歴に記録します。
リプレイ時、Worker はコードを再実行せずに記録済みの値を返すため、ワークフローは毎回同じ
分岐を通ります。ランダムなトークン、ローカル設定の読み取り、実時間のスナップショットなど、
小さなローカルの値に使います。

## Server が記録するもの {#what-the-server-records}

Worker はコールバックを実行し、エンコードした値を `result` に持つ `record_side_effect`
コマンドを返します。Server は、結果と実行内での副作用のシーケンスを含む
`SideEffectRecorded` イベントを記録します。この値は、他のペイロードと同様にペイロードの
上限に数えられます。[構造上の制限](../constraints/structural-limits.md)を参照してください。

コールバックは、ワークフロータスクの間に Worker 上で実行されます。Server がそのタスクの完了を
受け付けるまで、何も記録されません。それより前に Worker がクラッシュしたりタスクが失敗したり
すると、次の試行でコールバックが再び実行され、別の値が得られることがあります。イベントが
記録された後は、すべてのリプレイ、クエリ、更新バリデーターがそのイベントを読み取り、
コールバックを実行することはありません。

## 副作用を記録する {#record-a-side-effect}

各例は、実行が最初にその地点に到達したときにデプロイのチェックアウトリージョンを一度だけ
読み取り、それをアクティビティに渡します。後で環境が変わっても、すでにリージョンを記録した
実行のリージョンは変わりません。

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package checkout

import (
	"os"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Checkout struct {
	OrderID string
	Region  string
}

var Submit = dw.Activity[Checkout, string]("checkout.submit")

func checkout(ctx workflow.Context, input Checkout) (string, error) {
	region, err := workflow.SideEffect(ctx, func() (string, error) {
		return os.Getenv("CHECKOUT_REGION"), nil
	})
	if err != nil {
		return "", err
	}
	input.Region = region
	return workflow.CallActivity(ctx, Submit, input)
}
```

ランダムな値については、`workflow.RandomInt64` と `workflow.RandomUUID` が副作用を自動的に
記録します。

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class CheckoutWorkflow
{
    #[Workflow('checkout.run')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        $region = $context->sideEffect(
            static fn (): string => (string) getenv('CHECKOUT_REGION'),
        );

        return $context->activity('checkout.submit', [$orderId, $region]);
    }
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
import os

from durable_workflow import workflow


@workflow.defn(name="checkout.run")
class Checkout:
    def run(self, ctx, order_id):
        region = yield ctx.side_effect(lambda: os.environ.get("CHECKOUT_REGION", ""))
        return (yield ctx.schedule_activity("checkout.submit", [order_id, region]))
```

ランダムな値については、`ctx.random()`、`ctx.uuid4()`、`ctx.uuid7()` が実行からシード
されるため、副作用は不要です。

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("checkout.run", |ctx, input| async move {
        let order_id = input.get(0).cloned().unwrap_or_default();
        let region: String =
            ctx.side_effect(|| std::env::var("CHECKOUT_REGION").unwrap_or_default())?;
        ctx.activity("checkout.submit", json!([order_id, region])).await
    });
}
```

`ctx.uuid_v4()` は UUID を副作用として自動的に記録します。

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="checkout.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const submit = defineActivity<[orderId: string, region: string], string>('checkout.submit');

export const checkout = defineWorkflow('checkout.run', async (ctx, orderId: string) => {
  const region = await ctx.sideEffect(() => process.env['CHECKOUT_REGION'] ?? '');
  return await ctx.activity(submit, orderId, region);
});
```

コールバックは値を同期的に返さなければなりません。

</TabItem>
</Tabs>

## 代わりにアクティビティを使うべき場合 {#when-to-use-an-activity}

副作用にはリトライポリシーもタイムアウトもハートビートもなく、実行中はワークフロータスクを
保持します。失敗する可能性があるものや時間がかかるものには
[アクティビティ](../defining-workflows/activities.md)を使ってください。

| 作業 | 使うもの |
| --- | --- |
| ランダムなトークンや ID を生成する | 副作用、または SDK のランダムヘルパー |
| 判断時にローカル設定を読み取る | 副作用 |
| 外部 API を呼び出す | アクティビティ |
| データベースに書き込む、またはメッセージを送信する | アクティビティ |
| 時間のかかる計算や、例外を投げる可能性のある計算をする | アクティビティ |

## 副作用のルール {#side-effect-rules}

- **外部への書き込みをしない。** コールバックは結果が記録される前に複数回実行されることが
  あるため、ワークフローの外部にあるものを変更してはいけません。
- **永続呼び出しをしない。** コールバックの中でアクティビティ、タイマー、子ワークフロー、
  待機を開始しないでください。
- **小さな値にする。** 結果は履歴に保存され、リプレイのたびに読み取られます。
- **意図的に固定される。** 記録された値は、その実行では決して変わりません。実行の存続期間中に
  変化する値を追うには、シグナルかアクティビティを使ってください。

[ワークフローの制約](../constraints/workflow-constraints.md)には、時刻、ランダムな値、ID の
ための各 SDK のリプレイ安全なヘルパーがまとめられています。
