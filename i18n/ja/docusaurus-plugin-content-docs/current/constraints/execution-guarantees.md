---
sidebar_position: 3.5
title: 実行保証と冪等性
description: リプレイ、リトライ、リースの期限切れ、再配信、厳密に一度だけの履歴について Durable Workflow Server が何を保証するかと、外部への作用の重複排除に使う識別子を説明します。
tags:
  - constraints
  - idempotency
  - retries
  - replay
keywords:
  - 実行保証
  - 冪等性
  - リプレイ
  - 再配信
  - リースの期限切れ
  - at least once
  - exactly once
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# 実行保証と冪等性 {#execution-guarantees-and-idempotency}

Server は、**ワークフローのリプレイ**と**アクティビティの実行**のあいだに明確な線を引いています。

- ワークフローコードはコミット済みの履歴からリプレイされ、決定的でなければなりません。
- アクティビティコードは副作用を実行し、**複数回実行されることがあります**。Server は、アクティビティの
  リトライポリシーが許す回数まで試行を開始します。
  [ポリシーがなければ試行は 1 回](../polyglot/activity-options.md#default-attempts)です。
- トランスポートが作業を複数回配信した場合でも、履歴は、コミットされたワークフローと
  アクティビティの各結果を、その永続的な識別子について厳密に一度だけ記録します。

これらの保証によって、ワークフローは Worker の再起動、リースの期限切れ、再配信、
ローリングデプロイを経ても現在位置を失わずに存続できます。

## リプレイはリトライではない {#replay-is-not-retry}

ワークフロータスクは、コミット済みの履歴をリプレイして実行の状態を再構築し、次に何をするかを
決めます。リプレイはワークフロー関数を再び実行しますが、アクティビティを再実行したり、
シグナルを再送したり、履歴にすでに記録された作用を繰り返したりは**しません**。

そのため、ワークフローコードは決定的であり続ける必要があります。永続境界を越えるには、
アクティビティ、[副作用](../features/side-effects.md)、SDK のリプレイ安全なヘルパー、
そしてシグナル、更新、アクティビティの結果が届ける値を使います。
[ワークフローの制約](./workflow-constraints.md)を参照してください。

## アクティビティは複数回実行されることがある {#activity-execution-is-at-least-once}

アクティビティはシステムの中で副作用を担う部分なので、契約が異なります。

- Server は各アクティビティの試行を一度に一つの Worker にリースします。その Worker が失われると、
  試行を 1 回使ったことになり、アクティビティは試行回数が残っている場合にだけ再び実行されます。
- Worker が外部の作業を終えた後でリースを失い、遅れて報告することがあります。Server はその
  遅れた報告を拒否しますが、外部への作用はすでに起きているかもしれません。
- リトライは、同じ論理的なアクティビティ実行に対して新しい試行を作成します。
- 失敗した実行を [redrive](../failures-and-recovery.md#redrive) すると、失敗したアクティビティが新しい
  アクティビティ実行 ID で再びスケジュールされます。
- [ローカルアクティビティ](../features/local-activities.md#worker-loss-and-replay)は、Server が
  ワークフロータスクを記録する前に Worker が失われると、ポリシーの内容にかかわらず再び実行される
  ことがあります。

**試行が 1 回でも、結果が確実にわかるとは限りません。** Worker がカードに課金し、報告する前に
落ちることがあります。リトライポリシーがなければ、課金は成立しているのに、ワークフローからは失敗に
見えます。そのため、ポリシーの内容にかかわらず、どのアクティビティも繰り返しても安全にするか、
何を行ったかを後から確認できるようにしてください。

作成のガイダンスについては[アクティビティの制約](./activity-constraints.md)を、Server が
どのようにリトライして復旧するかについては[障害と復旧](../failures-and-recovery.md)を
参照してください。

## 厳密に一度だけであるもの {#what-is-exactly-once}

Server は、副作用を伴う作業を Worker が一度しか見ないことは約束**しません**。約束するのは、
コミット済みの履歴が正であり、同じ永続的な識別子について繰り返されないことです。

- コミットされたワークフロータスクの完了は一度だけ記録されます。同じタスクの二度目の完了は
  拒否されます。
- アクティビティのコミットされた結果は一度だけ記録されます。もうリースを保持していない
  試行からの報告は拒否されます。
- リプレイは、それらのコミット済みの事実を読み戻し、外部の作業を再実行する代わりに、そこから
  ワークフローの状態を再構築します。

この区別が、中心となるメンタルモデルです。

- **作業は複数回配信されることも、複数回実行されることもあります。**
- **コミット済みの履歴は、永続的な識別子ごとに exactly once です。**

## リースの期限切れと再配信 {#lease-expiry-and-redelivery}

取得されたタスクは、リースの所有者と有効期限を持ちます。Worker が落ちると、リースは期限切れに
なります。その後どうなるかは、タスクによって異なります。

| タスク | リースが期限切れになったとき |
| --- | --- |
| ワークフロータスク | Server がタスクを再び提供します。別の Worker が履歴をリプレイして続行します。リトライの回数は使いません。 |
| 試行回数が残っているアクティビティ | Server が `ActivityRetryScheduled` を記録し、バックオフの後に新しい試行をスケジュールします。 |
| 試行回数が残っていないアクティビティ | Server が `failure_reason: lease_expired` を含む `ActivityFailed` を記録します。ワークフローは失敗を受け取り、それを処理しなければ実行も失敗します。 |

アクティビティの試行は[既定で 1 回](../polyglot/activity-options.md#default-attempts)なので、リトライ
ポリシーがなければ、Worker を失ったアクティビティは失敗します。Worker がアクティビティを保持したまま
登録を解除した場合も結果は同じで、リースの期限切れを待たずにただちに、
`failure_reason: worker_deregistered` で処理されます。

:::note Server 3.73.0 以前

Worker が同じ `worker_id` で再起動すると、その Worker が実行していたアクティビティは、リトライ
ポリシーの内容にかかわらず再び実行されます。

:::

:::note TypeScript SDK 0.4.2 より前

0.4.4 以降にアップグレードしてください。0.4.0 以前では、Worker が 10 秒ごとにハートビートを送る時点で
アクティビティがまだ実行中だと、Worker はそのアクティビティをもう一度開始します。0.4.1 以前では、Worker が
30 秒を超えて Server と通信できなかった後にも、実行中のアクティビティがもう一度開始されることがあります。

:::

`worker_id` は、稼働中の 1 つのプロセスだけのものです。稼働中の 2 つのプロセスが同じ ID を使うと、
互いのアクティビティに干渉します。プロセスごとに別の ID を付けてください。

ワークフロータスクの再配信は、Server がコミット済みの内容を忘れたという意味ではありません。Worker やネットワークの
不確実性から Server が復旧しているという意味です。

重複実行の兆候が見られたら、次の二つの問いを分けて考えます。

1. 外部への作用は複数回起きたか。
2. 同じ永続的な識別子について、履歴が複数のコミット済みの結果を記録したか。

一つ目は、冪等なアクティビティ設計で解決します。二つ目は、Server の契約です。

## 既定の冪等性の手がかり {#default-idempotency-surfaces}

次の識別子が、作業の重複を排除するための安定した手がかりです。

| 識別子 | 示すもの | 典型的な用途 |
| --- | --- | --- |
| `workflow_id` | 一つのワークフローインスタンス | 重複した開始の処理と業務レベルの識別。[ワークフロー ID](../defining-workflows/workflow-id.md)を参照 |
| `run_id` | そのワークフローの一つの実行 | describe、履歴、エクスポート、診断のために一つの実行を選ぶ |
| シグナルと更新の `request_id` | 一つのクライアントコマンド | シグナルや更新を二重に配信せずにリトライする。[コマンドキー](../polyglot/server-api-reference.md#command-keys)を参照 |
| `activity_execution_id` | 一つの実行の中で、すべてのリトライにわたる一つの論理的なアクティビティ | 外部への作用に対する既定の冪等キー |
| `activity_attempt_id` | そのアクティビティの一回の試行 | リモートシステムが試行を区別する必要がある場合の相関付け |
| `schedule_id` | 一つのスケジュール | スケジュールの所有とトリガーにまつわる重複排除 |

迷ったら、外部操作の冪等キーには `activity_execution_id` を使ってください。
この値は失敗した実行を redrive すると変わります。redrive で作用を繰り返してはならない場合は、注文 ID
など、自分のデータに基づくキーを使ってください。
`activity_attempt_id` は、外部システムがすべての試行を区別する必要がある場合にだけ使います。

### 各 SDK でのアクティビティの識別情報 {#service-activity-identity}

各 SDK は、取得したタスクの識別情報をアクティビティのコードに渡します。実行 ID はリトライを
またいで保持してください。Server がフィールドを省略した場合、SDK はそれを欠落として報告します。
タスク ID、試行 ID、セッション ID で代用しないでください。これらの値は公開のメタデータであって
リースの証明ではなく、外部への作用を厳密に一度だけにするものでもありません。下流のシステムには
引き続き、冪等な API、異なる作用ごとに異なるキー、そして結果を突き合わせる手段が必要です。

| SDK | 実行 ID | 所有するワークフローと実行 | ガイド |
| --- | --- | --- | --- |
| Go | `worker.ActivityInfoFromContext(ctx)` `.ExecutionID` | `.WorkflowID`、`.RunID` | [アクティビティ](../polyglot/go.md#activities) |
| PHP | `$context->activityExecutionId` | `$context->workflowId`、`$context->runId` | [論理的なアクティビティ実行の識別情報](../polyglot/php.md#activity-identity) |
| Python | `activity.context().info.activity_execution_id` | `.workflow_id`、`.run_id` | [論理的なアクティビティ実行の識別情報](../polyglot/python.md#activity-identity) |
| Rust | `ctx.activity_execution_id()` | `ctx.workflow_id()`、`ctx.run_id()` | [安定したアクティビティの識別情報](../polyglot/rust.md#activity-identity) |
| TypeScript | `ctx.info.activityExecutionId` | `ctx.info.workflowId`、`ctx.info.runId` | [アクティビティ](../polyglot/typescript.md#activities) |

TypeScript SDK は `ctx.info.idempotencyKey` も提供します。これはリトライをまたいで同じであり、
ローカルアクティビティでは `null` です。各例では、実行 ID を冪等キーとして決済 API に渡します。

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package payments

import (
	"context"
	"errors"

	"go.durable-workflow.com/sdk/worker"
)

type Charge struct {
	OrderID string
	Amount  int64
}

type Gateway interface {
	Charge(ctx context.Context, charge Charge, idempotencyKey string) (string, error)
}

func chargeCard(gateway Gateway) func(context.Context, Charge) (string, error) {
	return func(ctx context.Context, charge Charge) (string, error) {
		info, ok := worker.ActivityInfoFromContext(ctx)
		if !ok || info.ExecutionID == "" {
			return "", errors.New("activity execution ID is missing")
		}
		return gateway.Charge(ctx, charge, info.ExecutionID)
	}
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Activity;
use DurableWorkflow\Worker\ActivityContext;

final class PaymentActivities
{
    public function __construct(private readonly PaymentGateway $gateway)
    {
    }

    #[Activity('payments.charge')]
    public function charge(ActivityContext $context, string $orderId, int $amount): string
    {
        $key = $context->activityExecutionId
            ?? throw new \RuntimeException('activity execution ID is missing');

        return $this->gateway->charge($orderId, $amount, idempotencyKey: $key);
    }
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import activity

from .gateway import gateway


@activity.defn(name="payments.charge")
async def charge(order_id: str, amount: int) -> str:
    key = activity.context().info.activity_execution_id
    if key is None:
        raise RuntimeError("activity execution ID is missing")
    return await gateway.charge(order_id, amount, idempotency_key=key)
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{ActivityError, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_typed_activity_args(
        "payments.charge",
        |ctx, (order_id, amount): (String, u64)| async move {
            let key = ctx.activity_execution_id().ok_or_else(|| {
                ActivityError::new("MissingActivityIdentity", "activity execution ID is missing")
                    .non_retryable(true)
            })?;
            crate::gateway::charge(&order_id, amount, key).await
        },
    );
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="charge.ts"
import { implementActivity } from '@durable-workflow/sdk/worker';
import { defineActivity } from '@durable-workflow/sdk/workflow';

declare function chargeGateway(orderId: string, amount: number, idempotencyKey: string): Promise<string>;

export const charge = defineActivity<[orderId: string, amount: number], string>('payments.charge');

export const chargeActivity = implementActivity(charge, async (ctx, orderId, amount) => {
  return chargeGateway(orderId, amount, ctx.info.activityExecutionId);
});
```

</TabItem>
</Tabs>

## 開発者が冪等にしなければならないもの {#what-developers-must-make-idempotent}

ワークフローのリプレイを冪等にする必要は**ありません**。SDK は、コミット済みの履歴から状態を
再構築することでリプレイを処理します。

外部への作用は、繰り返しても安全にする**必要があります**。たとえば次のものです。

- 決済や請求の呼び出し
- メール、SMS、Webhook
- 別のデータベースやサービスへの書き込み
- ファイルの作成やアップロード
- ワークフローの履歴の外で状態を作成または変更するあらゆるコマンド

よく使われる方法:

- リモート API に冪等キーを渡す。
- 既知のオブジェクトキーなど、ワークフローが名前を決めた対象に書き込む。
- 永続的な識別子をキーとする upsert やトランザクションを使う。
- 二度目の呼び出しで何も変わらないように、操作を本来繰り返し可能なものにする。

## オペレーター向けのガイダンス {#operator-guidance}

Waterline、CLI、Server のログで実行を診断するときは、次のように考えます。

- リースの期限切れ後にアクティビティの試行が繰り返されるのは、リトライポリシーが許している場合は、
  記録されたアクティビティの結果がそうでないことを示すまで、想定どおりの動作として扱います。
- `failure_reason: lease_expired` を含む `ActivityFailed` は、Worker が失われたものとして扱い、外部への
  作用が起きたかどうかを確認します。
- 遅れた完了や失敗が拒否されたことは、Server が解決した競合として扱い、リモートでの作用が
  起きなかった証拠とは見なしません。
- ワークフロータスクのリプレイは、ワークフローレベルのリトライではなく、復旧として扱います。
- 互換性のある Worker の不在、滞留したリース、繰り返される修復は、調査すべき運用上の兆候として
  扱い、ワークフローが副作用を再実行すると期待する理由とは見なしません。

最も重要なのは、**トランスポートの不確実性**と**永続的な結果**の区別です。Server は両方を
報告するため、それらを見分けられます。

## 関連ガイド {#related-guides}

- [概要](./overview.md)では、ワークフローとアクティビティの区別を紹介しています。
- [ワークフローの制約](./workflow-constraints.md)では、決定的なコードを書くためのルールを
  説明しています。
- [アクティビティの制約](./activity-constraints.md)では、副作用の安全性と冪等性の手法を
  説明しています。
- [障害と復旧](../failures-and-recovery.md)では、リトライ、タイムアウトの強制、修復を
  説明しています。
- [アクティビティ実行モデル](../features/activity-execution-model.md)では、キューに入る
  アクティビティ、ローカルアクティビティ、Worker セッション、スティッキー実行がどのように
  組み合わさるかを説明しています。
- [ローカルアクティビティ](../features/local-activities.md)では、ローカルアクティビティの試行、
  ワークフロータスクのハートビート、リトライ、コールドリプレイを説明しています。
- [スティッキー実行](../features/sticky-execution.md)では、スティッキーなリプレイキャッシュと、
  コールドリプレイが正しさのためのフォールバックであり続ける理由を説明しています。
