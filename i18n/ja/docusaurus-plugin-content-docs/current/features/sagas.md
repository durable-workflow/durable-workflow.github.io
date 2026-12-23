---
sidebar_position: 11
title: Saga
description: 後のステップが失敗したときに完了済みのステップを取り消す方法を、Go、PHP、Python、Rust、TypeScript の SDK の Saga 補償処理、そしてそのために Durable Workflow Server が記録するものとともに説明します。
tags:
  - sagas
  - compensation
  - workflows
keywords:
  - Saga パターン
  - 補償処理
  - 補償トランザクション
  - ロールバック
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Saga {#sagas}

Saga は、複数のステップからなる業務トランザクションで、各ステップは別のシステムに独自の作用を
及ぼす個別のアクティビティです。一つのデータベーストランザクションの代わりに、完了した各ステップが
補償処理、つまりそのステップを取り消すアクティビティを登録します。後のステップが失敗すると、
ワークフローは完了済みのステップの補償処理を逆の順序で実行します。

よくある例は旅行の予約です。フライトを予約し、ホテルを予約し、カードに課金します。課金が失敗した
場合は、ホテルを、続いてフライトをキャンセルします。

## Server が記録するもの {#what-the-server-records}

Server には Saga のコマンドも Saga のイベントもありません。Saga は通常のワークフローコードです。

- 各順方向のステップと各補償処理はアクティビティであり、それぞれ独自の `ActivityScheduled`、
  `ActivityCompleted`、`ActivityFailed` のイベントとともに記録され、独自のリトライポリシーに
  従ってリトライされます。
- 登録された補償処理のリストは、ワークフローのメモリ上にあります。リプレイはワークフローコードと
  記録済みのアクティビティの結果からこれを再構築し、すでに実行された補償処理の結果を再利用します。
- ワークフローが成功した場合、補償処理は実行されず、何も記録されません。

補償処理は、ワークフローコードが実行されている間にしか実行されません。実行がどのように停止するかに
よって、その機会があるかどうかが決まります。

| 実行の停止のしかた | 補償処理 |
| --- | --- |
| アクティビティまたは子ワークフローが失敗する | ワークフローコードが失敗を捕捉して補償します。 |
| キャンセル要求 | ワークフローコードは次の永続呼び出しで要求を受け取り、クリーンアップの期限までに補償できます。アクティビティはクリーンアップのコマンドなので Server は受け付けますが、新しい子ワークフローは拒否します。[キャンセルと強制終了](./cancel-and-terminate.md#request-cancellation)を参照してください。 |
| 即時のキャンセルまたは強制終了 | 実行はただちに閉じます。ワークフローコードは実行されないため、何も補償されません。 |
| ワークフローの実行タイムアウトまたはランタイムアウト | 実行が[期限によるクリーンアップの猶予](./timeouts.md#timeout-cleanup)付きで開始されていない限り、実行はただちに閉じます。 |

## SDK ごとの Saga ヘルパー {#saga-helpers}

| SDK | ヘルパー | 順序と失敗 |
| --- | --- | --- |
| Go | `workflow.NewSaga(workflow.SagaOptions{})`、`saga.AddCompensation(name, fn)`、`saga.Compensate(ctx, err)` | 逆順に一つずつ実行します。最初の補償処理の失敗で停止し、`*workflow.SagaCompensationError` を返します。`SagaOptions{ContinueOnError: true}` を指定すると残りも実行し、すべての失敗を報告します。 |
| PHP | `$context->saga()`、`$saga->addCompensation($activity, $args, $options)`、`$saga->run($forward)` または `$saga->compensate($failure)` | キャンセルシールドの中で、逆順に一つずつ実行します。最初の補償処理の失敗で `SagaCompensationFailed` とともに停止します。 |
| Python | `ctx.saga()`、`saga.add_compensation(activity, args, ...)`、`yield from saga.run(forward)` または `yield from saga.compensate(failure)` | キャンセルシールドの中で、逆順に一つずつ実行します。最初の補償処理の失敗で `SagaCompensationFailed` とともに停止します。 |
| Rust | `ctx.saga()`、`saga.add_compensation(activity, args)`、`saga.finish(outcome)` または `saga.compensate(error)` | キャンセルシールドの中で、逆順に一つずつ実行します。最初の補償処理の失敗で `Error::SagaCompensationFailed` とともに停止します。 |
| TypeScript | `ctx.saga()`、`saga.addCompensation(activity, ...args)` または `saga.addCompensation(name, fn)`、`saga.run(forward)` または `saga.compensate(failure)` | キャンセルシールドの中で、逆順に一つずつ実行します。最初の補償処理の失敗で `SagaCompensationFailed` とともに停止します。 |

PHP、Python、Rust のヘルパーは、補償処理を、引数とオプションを伴うアクティビティ型として受け取ります。
Go のヘルパーは関数を受け取るため、補償処理はアクティビティ呼び出しや子ワークフローなど、任意の
ワークフローコードにできます。TypeScript のヘルパーは、引数を伴うアクティビティ参照か、名前付きの関数の
どちらかを受け取ります。ヘルパーが発生させるどの失敗の型も、補償処理を開始させた失敗と
補償処理自身の失敗の両方を、補償処理の登録順とともに保持します。補償処理を並列に実行するヘルパーは
ありません。

## 失敗した予約を補償する {#compensate-a-failed-booking}

各例では、フライトとホテルを予約し、カードに課金します。補償処理は順方向のステップが成功した後に
登録されるため、課金が失敗するとホテル、続いてフライトがキャンセルされ、その後ワークフローは課金の
失敗とともに失敗します。

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package trips

import (
	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Trip struct {
	ID string
}

var (
	ReserveFlight = dw.Activity[Trip, string]("trip.reserve-flight")
	CancelFlight  = dw.Activity[string, string]("trip.cancel-flight")
	ReserveHotel  = dw.Activity[Trip, string]("trip.reserve-hotel")
	CancelHotel   = dw.Activity[string, string]("trip.cancel-hotel")
	ChargeCard    = dw.Activity[Trip, string]("trip.charge")
)

func bookTrip(ctx workflow.Context, trip Trip) (string, error) {
	saga := workflow.NewSaga(workflow.SagaOptions{})

	flight, err := workflow.CallActivity(ctx, ReserveFlight, trip)
	if err != nil {
		return "", saga.Compensate(ctx, err)
	}
	saga.AddCompensation("cancel-flight", func(ctx workflow.Context) error {
		_, err := workflow.CallActivity(ctx, CancelFlight, flight)
		return err
	})

	hotel, err := workflow.CallActivity(ctx, ReserveHotel, trip)
	if err != nil {
		return "", saga.Compensate(ctx, err)
	}
	saga.AddCompensation("cancel-hotel", func(ctx workflow.Context) error {
		_, err := workflow.CallActivity(ctx, CancelHotel, hotel)
		return err
	})

	if _, err := workflow.CallActivity(ctx, ChargeCard, trip); err != nil {
		return "", saga.Compensate(ctx, err)
	}
	return "booked", nil
}
```

`Compensate` は、すべての補償処理が成功すると、補償処理を開始させた失敗を返すため、実行はその失敗で
失敗します。キャンセル要求の後に補償するには、`*workflow.CancellationError` を `Compensate` に
渡します。その結果を返すと、実行はキャンセルされたものとして閉じます。
[Go の Saga 補償処理](https://go.durable-workflow.com/sdk/workflow/#Saga)を参照してください。

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\Saga;
use DurableWorkflow\Worker\WorkflowContext;

final class BookTripWorkflow
{
    #[Workflow('trip.book')]
    public function run(WorkflowContext $context, string $tripId): string
    {
        return $context->saga()->run(function (Saga $saga) use ($context, $tripId): string {
            $flight = $context->activity('trip.reserve-flight', [$tripId]);
            $saga->addCompensation('trip.cancel-flight', [$flight]);

            $hotel = $context->activity('trip.reserve-hotel', [$tripId]);
            $saga->addCompensation('trip.cancel-hotel', [$hotel]);

            $context->activity('trip.charge', [$tripId]);

            return 'booked';
        });
    }
}
```

`run()` は、キャンセル要求を含め、順方向の関数がスローしたあらゆる失敗について補償処理を実行し、
その後で失敗を再スローします。自分の `try` ブロックで失敗を捕捉する場合は、
`$saga->compensate($failure)` を自分で呼び出します。

PHP SDK 3.65.2 以降を使ってください。3.38.0 から 3.65.0 では、アクティビティの後にローカルアクティビティまたはキャンセルスコープが続くと、何も失敗していないのに Saga が補償処理を実行することがありました。影響を受けた実行の見つけ方と確認すべき点は、[3.65.1 のリリースノート](https://github.com/durable-workflow/sdk-php/releases/tag/3.65.1)にあります。古いバージョンからアップグレードする前に、キャンセルスコープを使う未完了の実行を完了させるか、強制終了してください。

タスクキューのすべてのワーカーに同じ設定を使い、キャンセルスコープを含むワークフローをデプロイする前に、すべてのワーカーで `enableCooperativeCancellation` を有効にしてください。この設定がないワーカーはスコープを実行できないため、設定のあるワーカーが引き受けるまでワークフロータスクは失敗します。

デプロイなどで停止されたワーカーは、実行中のアクティビティを先に完了させます。2 回目のシグナル、または上限の `shutdownTimeoutSeconds` に達した場合は、アクティビティをすぐに中断します。その試行は失敗として扱われるため、アクティビティにはリトライポリシーを設定し、繰り返しても安全な処理にしてください。

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="trip.book")
class BookTrip:
    def run(self, ctx, trip_id):
        def forward(saga):
            flight = yield ctx.schedule_activity("trip.reserve-flight", [trip_id])
            saga.add_compensation("trip.cancel-flight", [flight])

            hotel = yield ctx.schedule_activity("trip.reserve-hotel", [trip_id])
            saga.add_compensation("trip.cancel-hotel", [hotel])

            yield ctx.schedule_activity("trip.charge", [trip_id])
            return "booked"

        return (yield from ctx.saga().run(forward))
```

`run()` は、通常の失敗またはキャンセル要求について補償処理を実行し、その後で再送出します。
`add_compensation()` は、アクティビティの `queue`、`retry_policy`、タイムアウトも受け取ります。

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("trip.book", |ctx, input| async move {
        let trip_id = input.get(0).cloned().unwrap_or_default();
        let mut saga = ctx.saga();
        let outcome = async {
            let flight = ctx.activity("trip.reserve-flight", json!([trip_id.clone()])).await?;
            saga.add_compensation("trip.cancel-flight", json!([flight]))?;

            let hotel = ctx.activity("trip.reserve-hotel", json!([trip_id.clone()])).await?;
            saga.add_compensation("trip.cancel-hotel", json!([hotel]))?;

            ctx.activity("trip.charge", json!([trip_id])).await?;
            Ok(json!("booked"))
        }
        .await;

        saga.finish(outcome).await
    });
}
```

`finish()` は、成功した結果はそのまま返し、そうでなければ補償処理を実行して失敗を返します。
`add_compensation_with_options()` は、補償処理のアクティビティのオプションを設定します。

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="book-trip.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const reserveFlight = defineActivity<[tripId: string], string>('trip.reserve-flight');
const cancelFlight = defineActivity<[flightId: string], string>('trip.cancel-flight');
const reserveHotel = defineActivity<[tripId: string], string>('trip.reserve-hotel');
const cancelHotel = defineActivity<[hotelId: string], string>('trip.cancel-hotel');
const charge = defineActivity<[tripId: string], string>('trip.charge');

export const bookTrip = defineWorkflow('trip.book', async (ctx, tripId: string) => {
  return await ctx.saga().run(async (saga) => {
    const flight = await ctx.activity(reserveFlight, tripId);
    saga.addCompensation(cancelFlight, flight);

    const hotel = await ctx.activity(reserveHotel, tripId);
    saga.addCompensation(cancelHotel, hotel);

    await ctx.activity(charge, tripId);
    return 'booked';
  });
});
```

`run()` は、キャンセル要求による `CancelledError` を含め、前進処理の関数がスローしたあらゆる失敗を
補償してから、それを再スローします。自分の `try` ブロックで失敗を捕捉した場合は、
`saga.compensate(failure)` を自分で呼び出します。`addCompensation(name, fn)` は、ワークフロー
コンテキストを受け取り、子ワークフローなどの永続的な呼び出しを自ら行う関数を登録します。
TypeScript API リファレンスの [`Saga`](https://typescript.durable-workflow.com/api/sdk/workflow/Saga/) を参照してください。

</TabItem>
</Tabs>

## 順序と補償処理の失敗 {#compensation-ordering}

補償処理は登録の逆順に一つずつ実行されます。後のステップは前のステップに依存していることが多い
ためです。たとえば、座席の割り当ては、それが属するフライトをキャンセルする前に解放します。

補償処理は失敗することがあります。そのアクティビティはまず独自のリトライポリシーに従ってリトライ
されます。それでも失敗した場合、Go、PHP、Python、Rust、TypeScript のヘルパーは停止し、失敗した補償処理を示し、
元の失敗を保持する補償処理の失敗を発生させます。残りの、それより前の補償処理は実行されず、
ワークフローはそのエラーを捕捉しない限り、そのエラーで失敗します。Go の `ContinueOnError`
オプションは残りの補償処理を実行し、すべての失敗を報告します。補償処理のアクティビティには余裕の
あるリトライポリシーを与え、リトライや Worker の再起動後のリプレイが安全になるよう冪等に保って
ください。

## 結果が不確かな順方向のステップ {#uncertain-forward-outcomes}

ヘルパーは、順方向のステップが戻った後に補償処理を登録します。順方向のステップが別の
システムで作用を及ぼしたのに、ワークフローから見ると失敗していることがあります。たとえば、プロバイダーがコミットした後にタイムアウトした場合や、最後の試行が失われた
場合です。そのようなステップは補償処理を登録しないため、Saga はそれを取り消しません。

このケースはアクティビティの境界で扱います。

- 各順方向のアクティビティに、
  [論理的なアクティビティ実行 ID](../constraints/execution-guarantees.md#default-idempotency-surfaces)
  や業務キーなどの安定した冪等キーを与え、リトライで作用が繰り返されないようにします。
- 作用を及ぼした可能性がある後で順方向のステップが失敗した場合は、その失敗を捕捉し、それより前の
  ステップを補償する前に、そのキーで作用を探し、存在すればそれを取り消すアクティビティを呼び出します。

## 期限の前に補償する {#deadline-driven-compensation}

ワークフローのタイムアウトはワークフローコードを再開せずに実行を閉じるため、Server が期限を強制する
ときに Saga は実行されません。業務上の期限で完了済みの作業を取り消す必要がある場合は、代わりに
ワークフローコードで期限を強制します。ワークフローのタイムアウトより短いタイマーかタイムアウト付きの
[条件待機](./condition-waits.md)で待ち、期限が過ぎたら補償し、`expired` のような業務上の結果を
返します。ワークフローのタイムアウトは、補償処理のアクティビティとそのリトライに十分な時間を残した
最後の安全策として残してください。

[期限によるクリーンアップの猶予](./timeouts.md#timeout-cleanup)付きで開始された実行は、代わりに
作業期限を過ぎたときにキャンセルと同様の割り込みを受け取り、残りの時間で補償できます。

## 実行が閉じた後に補償する {#compensation-after-the-run-closes}

Saga は、それを登録した実行の中でしか補償しません。Server も SDK も、実行の完了後に補償の義務を
保持しないため、後から届く作業の取り消し要求、たとえば出荷ワークフローが完了してから数日後に
キャンセルされた注文には、専用のワークフローが必要です。

1. 順方向のワークフローに、予約 ID や課金 ID など、後の補償処理に必要なものを返させます。
2. 要求が届いたら、`refund-order-1042` のように業務キーから導いたワークフロー ID で補償用の
   ワークフローを開始します。そうすれば、繰り返された要求は二度補償されるのではなく、重複として
   拒否されます。[ワークフロー ID](../defining-workflows/starting-workflows.md#instance-ids-and-run-ids)を参照してください。
3. そのワークフローで、補償処理のアクティビティを逆の順序で実行します。各アクティビティは冪等にし、
   業務 ID をキーにします。

順方向のワークフローがまだ実行中の間に届く可能性があるキャンセルは、まず
[キャンセル要求](./cancel-and-terminate.md#request-cancellation)として送れます。実行がすでに
閉じている場合は、代わりに補償用のワークフローを開始します。
