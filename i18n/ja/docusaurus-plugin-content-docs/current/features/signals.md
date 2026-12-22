---
sidebar_position: 1
title: シグナル
description: Durable Workflow Server で実行中のワークフローにシグナルを送信し、Go、PHP、Python、Rust、TypeScript のワークフローコードでシグナルを宣言、待機、処理します。
tags:
  - commands
  - signals
  - human-in-the-loop
keywords:
  - ワークフローのシグナル
  - シグナルコマンド
  - 人間が介在するワークフロー
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# シグナル {#signals}

シグナルは、名前付きの入力を実行中のワークフローに届けます。呼び出し元は、Server が
シグナルを記録した時点ですぐに応答を受け取ります。ワークフローコードがシグナルに対応するのを
待つことはありません。承認、注文のキャンセル、外部ジョブの完了といった外部イベントには
シグナルを使ってください。呼び出し元が結果を必要とする場合は[更新](./updates.md)を、
繰り返し届く順序付きの一連の入力には[メッセージストリーム](./message-streams.md)を
使ってください。

## Server が記録するものと拒否するもの {#what-the-server-records-and-refuses}

シグナルは、[コントロールプレーン](../polyglot/server-api-reference.md#workflow-commands)の
`POST /api/workflows/{workflowId}/signal/{signalName}` です。宛先はワークフローの現在の
実行です。実行を指定する形式の
`/api/workflows/{workflowId}/runs/{runId}/signal/{signalName}` は、その実行が現在の実行で
ある間だけ受け付けられます。

Server はシグナルを受け付けると、一つのトランザクションで次のものを記録します。

- 引数、コマンドシーケンス、認証済みプリンシパルを含むシグナルコマンド
- ステータスが `received` のシグナルレコード
- 実行の履歴の `SignalReceived` イベント

レスポンスには `outcome: "signal_received"` と `command_id` が含まれます。これはシグナルが
永続化されたことを確認するものです。ワークフローコードがシグナルを処理したことを確認する
ものではありません。

次の場合、Server はシグナルを拒否します。

| 拒否 | ステータスと `reason` |
| --- | --- |
| その ID のワークフローが名前空間に存在しない。 | `404`、`instance_not_found` |
| リクエストが、もう現在の実行ではない実行を指定している。 | `409`、`historical_run_command_rejected` |
| 現在の実行が閉じている。 | `409`、`run_not_active` |
| 実行に記録された契約がそのシグナル名を宣言していない。 | `404`、`unknown_signal` |
| 引数がシグナルの宣言されたパラメーターと一致しない。 | `422`、`invalid_signal_arguments` と `validation_errors` |
| 実行がすでに `pending_signal_count` 個の未適用シグナルを保持している、または引数が `payload_size` より大きい。 | `409`、`structural_limit_exceeded`。[構造上の制限](../constraints/structural-limits.md#pending-signals-and-updates)を参照 |
| 名前が、[メッセージストリーム](./message-streams.md)のトランスポートが使う `__durable_workflow_message_stream` である。 | `422`、`runtime_reserved_signal` |
| 名前が空である、255 バイトより長い、または制御文字を含む。 | `422` と、不正なフィールド |
| `request_id` がすでに別のコマンドを指している。 | `409`、`request_id_conflict`。[コマンドキー](#retry-with-the-same-command-key)を参照 |

拒否されたシグナルは履歴イベントを追加しません。閉じた実行、未知のシグナル、不正な引数
による拒否は、`outcome` が `rejected_not_active`、`rejected_unknown_signal`、
`rejected_invalid_arguments` のいずれかの拒否されたコマンドとして保持されます。制限による
拒否は、理由が `structural_limit_exceeded` の拒否されたコマンドとして保持されます。

Worker は登録時に、各ワークフロー型のシグナル名を宣言します。Server はその契約を実行の
`WorkflowStarted` イベントに記録するため、実行は開始時の宣言を保持し続けます。どの Worker も
契約を宣言する前に開始した実行は、すべてのシグナル名を受け付けます。

## シグナルを宣言、待機、送信する {#declare-wait-for-and-send-a-signal}

各例では、`orders.approval` ワークフローで `approve` シグナルを宣言し、ワークフローコードで
それを待ち、クライアントからリクエスト ID を付けて送信します。

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/client"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct{ ID string }

type Approval struct{ By string }

var (
	ApproveOrder = dw.Workflow[Order, string]("orders.approval")
	Approve      = dw.Signal[Approval]("approve")
)

func Register(registry *worker.Registry) error {
	err := worker.RegisterWorkflow(registry, ApproveOrder, func(ctx workflow.Context, order Order) (string, error) {
		approval, err := workflow.AwaitSignal(ctx, Approve)
		if err != nil {
			return "", err
		}
		return order.ID + " approved by " + approval.By, nil
	})
	if err != nil {
		return err
	}
	// Declares the signal, so the Server admits it for this workflow type.
	return worker.RegisterSignal(registry, ApproveOrder, Approve, func(workflow.Context, Approval) error { return nil })
}

func SendApproval(ctx context.Context, sdk *client.Client) (client.SignalReceipt, error) {
	handle, err := client.SelectWorkflow[string](ctx, sdk, "order-1042")
	if err != nil {
		return client.SignalReceipt{}, err
	}
	return client.SignalWithRequestID(ctx, handle, Approve, Approval{By: "Ada"}, "approve-order-1042")
}
```

`workflow.AwaitSignal` は、先に届いていたものも含めて、そのシグナルの次の入力を返します。
シグナルの入力は構造体です。`client.Signal` はリクエスト ID なしでシグナルを送信し、
`client.PrepareSignal` はキー付きのシグナルを保存して、別のプロセスが再試行できるように
します。Go SDK ガイドの[シグナル](../polyglot/go.md#signals)を参照してください。

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Signal;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Client;
use DurableWorkflow\Worker\WorkflowContext;

final class OrderApprovalWorkflow
{
    #[Workflow('orders.approval')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        $context->waitCondition(
            static fn (): bool => $context->signals('approve') !== [],
            key: 'order-approved',
        );
        [$approvedBy] = $context->signals('approve')[0];

        return "{$orderId} approved by {$approvedBy}";
    }

    // Declares the signal and its argument for the Server. It is never called.
    #[Signal('approve')]
    public function approve(string $approvedBy): void
    {
    }
}

$client = new Client(
    baseUri: getenv('DURABLE_WORKFLOW_SERVER_URL'),
    token: getenv('DURABLE_WORKFLOW_AUTH_TOKEN'),
);

$receipt = $client->signalWorkflow(
    'order-1042',
    'approve',
    ['Ada'],
    requestId: 'approve-order-1042',
);
```

`#[Signal]` メソッドは、シグナルの名前とパラメーターを宣言します。ワークフローコードは、
実行が適用したシグナルの引数を `$context->signals()` で到着順に読み取ります。
`Worker::declareSignal()` は、`registerWorkflow()` で登録したワークフローのシグナルを
宣言します。PHP SDK ガイドの
[ライフサイクル、更新、スケジュール、可視性](../polyglot/php.md#lifecycle-updates-schedules-and-visibility)を
参照してください。

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Client, workflow


@workflow.defn(name="orders.approval")
class OrderApproval:
    def __init__(self) -> None:
        self.approved_by: str | None = None

    @workflow.signal("approve")
    def approve(self, approved_by: str) -> None:
        self.approved_by = approved_by

    def run(self, ctx: workflow.WorkflowContext, order_id: str):
        yield ctx.wait_condition(lambda: self.approved_by is not None, key="order-approved")
        return f"{order_id} approved by {self.approved_by}"


async def send_approval(client: Client) -> None:
    receipt = await client.signal_workflow(
        "order-1042", "approve", args=["Ada"], request_id="approve-order-1042",
    )
    print(receipt["outcome"])
```

`@workflow.signal` メソッドは、リプレイのたびに履歴の順序で実行され、ワークフローの
メモリ上の状態を変更します。同期的でなければならず、永続的な作業をスケジュールしては
いけません。`handle.signal()` は、ワークフローハンドルから同じリクエストを送信します。
Python SDK ガイドの[シグナル、クエリ、更新](../polyglot/python.md#signals-queries-and-updates)を
参照してください。

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Client, Worker};

fn register(worker: &mut Worker) -> durable_workflow::Result<()> {
    worker.register_workflow("orders.approval", |ctx, input| async move {
        let order_id = input[0].as_str().unwrap_or_default().to_owned();
        // Returns the next "approve" signal, including one sent before this call.
        let approval = ctx.next_signal("approve").await?;
        let approved_by = approval[0].as_str().unwrap_or_default().to_owned();
        Ok(json!(format!("{order_id} approved by {approved_by}")))
    });
    // Declares the signal, so the Server admits it for this workflow type.
    worker.declare_workflow_signals("orders.approval", &["approve"])
}

async fn send_approval(client: &Client) -> durable_workflow::Result<()> {
    let receipt = client
        .signal_workflow_with_request_id("order-1042", "approve", ["Ada"], "approve-order-1042")
        .await?;
    println!("{}", receipt["outcome"]);
    Ok(())
}
```

`ctx.next_signal()` は、ある名前の各シグナルを到着順に一度ずつ返します。
`ctx.wait_signal()` は待機を開始した後に送信されたシグナルだけを待ち、`ctx.signals()` は
`wait_condition!` の述語のために、ある名前のすべてのシグナルを返します。Rust SDK ガイドの
[シグナルを到着順に読み取る](../polyglot/rust.md#next-signal)を参照してください。

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="signals.ts"
import { Client } from '@durable-workflow/sdk/client';
import { defineSignal, defineWorkflow } from '@durable-workflow/sdk/workflow';

export const approve = defineSignal<[approvedBy: string]>('approve');

export const orderApproval = defineWorkflow(
  'orders.approval',
  async (ctx, orderId: string) => {
    const [approvedBy] = await ctx.waitForSignal(approve);
    return `${orderId} approved by ${approvedBy}`;
  },
  { signals: [approve] },
);

const client = new Client({
  endpoint: process.env.DURABLE_WORKFLOW_SERVER_URL ?? 'http://localhost:8080',
  token: process.env.DURABLE_WORKFLOW_AUTH_TOKEN,
});
await client.handle<string>('order-1042').signal(approve, 'Ada');
```

`ctx.setSignalHandler()` は、`waitForSignal()` の待機の外で届いた、ある名前の各シグナルを
処理します。`handle.signal()` はランダムなリクエスト ID を送信し、
`handle.signalWithOptions()` は独自のリクエスト ID を受け取るため、同じキーで再試行しても
シグナルは一度だけ記録されます。TypeScript SDK ガイドの
[シグナル](../polyglot/typescript.md#signals)を参照してください。

</TabItem>
</Tabs>

待機に期限がある場合は、Worker を動かし続けてください。Worker が止まっていると、期限内に届いたシグナルでも、間に合わなかった扱いになることがあります。[シグナル + タイマー](./signal+timer.md)を参照してください。

## SDK ごとのシグナルのサポート {#signal-support-by-sdk}

| 操作 | Go | PHP | Python | Rust | TypeScript |
| --- | --- | --- | --- | --- | --- |
| シグナルを宣言する | `worker.RegisterSignal` | `#[Signal]`、`declareSignal()` | `@workflow.signal` | `declare_workflow_signals` | `defineWorkflow` の `signals` |
| ワークフローコードで待機する | `AwaitSignal`、`AwaitCondition` | `signals()` に対する `waitCondition()` | `wait_condition()` | `next_signal`、`wait_signal`、`wait_condition!` | `waitForSignal()`、`condition()` |
| 状態を変更するハンドラー | `AwaitCondition` の待機向け | なし。コードが `signals()` を読み取る | `@workflow.signal` | なし。コードが `signals()` を読み取る | `setSignalHandler()` |
| リクエスト ID を付けて送信する | はい | はい | はい | はい | はい |
| [Signal-with-start](#signal-with-start) | はい | はい | はい | はい | はい |
| [別のワークフローにシグナルを送る](#signal-another-workflow) | はい | はい | はい | はい | はい |

## 配信、クローズ、continue-as-new {#acceptance-and-closure}

Server は、受け付けたシグナルをワークフローコードが受け取るまで保持します。ワークフローが
アクティビティ、タイマー、子ワークフローを待っている間に届いたシグナルは保留状態のまま残り、
SDK はそれを次のシグナル待機またはハンドラーに渡します。一つの実行のシグナルは、Server が
受け付けた順に配信されます。

### シグナルがワークフロータスクを開始するとき {#when-a-signal-starts-a-workflow-task}

シグナルが専用のワークフロータスクを得るのは、実行に準備済みまたは実行中のワークフロータスクが
なく、かつそのシグナルが実行を先へ進められる場合だけです。つまり、実行がタイムアウトのまだ
発火していない条件待機で待っている、そのシグナルを名前で待っている、またはワークフロー契約で
そのシグナルを宣言している場合です。それ以外の場合、シグナルは実行の次のタスク、たとえば
アクティビティ結果の後に続くタスクを待ちます。外部 Worker 向けの正確な規則とタスクの再開
フィールドは、[シグナルがワークフロータスクを作成するとき](../polyglot/worker-protocol.md#signal-delivery-tasks)
を参照してください。

受信したシグナルにまだ配信の機会が回っていない間は、実行は完了によって閉じません。Server は
実行を開いたままにし、そのシグナルを含む新しいタスクを Worker に渡して、ワークフローコードが
改めて判断します。失敗、キャンセル、タイムアウトの後など、実行が閉じた時点でまだ適用されて
いないシグナルは、ステータス `rejected`、理由 `run_closed_before_signal_applied` となり、
`SignalRejected` 履歴イベントが記録されます。先に返された `signal_received` の受領は
有効なままです。ワークフローが入力を適用したことを呼び出し元が知る必要がある場合は、
[更新](./updates.md)を使ってください。

実行が continue-as-new すると、受信済みで未適用のシグナルは、ワークフロー ID 宛てに送信され、
かつ実行がそれを宣言していれば、引数とともに元の順序のまま新しい実行に移ります。特定の
実行 ID 宛てに送信されたシグナルは、その実行にとどまります。
[新しい実行への継続](./continue-as-new.md)を参照してください。

## 開始とシグナルを一つの操作で行う {#signal-with-start}

Signal-with-start は、ワークフローを開始するか、その開いている実行を再利用し、その実行に
シグナルを記録するまでを一つの Server トランザクションで行います。開始の後にシグナルを
別に送ると、その間に実行が閉じてシグナルが拒否される隙間が生じます。Native Server 3.15.0
以降が必要です。Go、PHP、Python、Rust、TypeScript のクライアントが提供しています。呼び出し方、
重複時と実行が閉じている場合のポリシー、拒否については
[Signal-with-start](../polyglot/workflow-signals.md#signal-with-start)を参照してください。

## 別のワークフローにシグナルを送る {#signal-another-workflow}

Go、PHP、Python、Rust、TypeScript のワークフローコードは、ワークフローコマンドを使って同じ
名前空間の別のワークフローにシグナルを送れます。送信側の履歴にはリクエストとその結果が記録され、
リプレイでシグナルが再送されることはありません。
[別のワークフローにシグナルを送る](../polyglot/workflow-signals.md#signal-another-workflow)を
参照してください。

## 名前空間の境界 {#namespace-boundary}

シグナルの宛先は、クライアントの名前空間内のワークフローです。ワークフロー ID やタスクキューを
変えても、別の名前空間には届きません。別の名前空間で公開されている作業には
[サービス操作](../polyglot/service-operations.md)を使ってください。

## シグナルのペイロードを進化させる {#evolve-a-signal-payload}

シグナルの引数は履歴に記録され、リプレイでは現在のワークフローコードがそれを再び読み取ります。
開いている実行が記録したすべての形をコードが読み取れるようにしておいてください。

- ペイロードが増える見込みがある場合は、マップの引数を一つ送り、`schema_version` のような
  フィールドを加えてください。新しい送信側は省略可能なキーを追加でき、古い読み取り側は
  それを無視します。無視されるキーを、認可やビジネス上の動作を変えるものには使わないで
  ください。
- 必須フィールドとその意味は安定させてください。キーがない場合と明示的な null が同じ意味かを
  決めておいてください。
- Server が確認するのは、宣言されたパラメーターの数と外側の型だけです。マップ内のフィールドは
  検証しません。それらはワークフローコードが確認し、独自の拒否を返すか記録できます。
- 実行は、開始時に記録されたシグナル宣言を保持します。Worker が新しいトップレベルの
  パラメーターを宣言しても、開いている実行が受け付けるものは変わりません。代わりに既存の
  マップの中にキーを追加するか、変更に新しいシグナル名を付けてください。

引数は共通の [Avro Value エンベロープ](../polyglot/avro-value-protocol.md)を使うため、PHP
クライアントが送ったマップは、Go、Python、Rust、TypeScript のワークフローでも同じように
読み取れます。アプリケーションのバージョンフィールドはスキーマレジストリではありません。
ワークフローコード自体の変更については[バージョニング](./versioning.md)を参照してください。

## 応答が不確かな場合 {#after-an-uncertain-response}

タイムアウトや応答の消失は、Server がシグナルを受け付けた後に起こることがあります。後から
返る `run_not_active` や `instance_not_found` の応答は、元のリクエストではなく後のリクエストに
ついてのものです。送信前にステータスを確認しても、その間に実行が閉じたり continue-as-new
したりする隙間が残ります。

調査の間は、元のワークフロー ID、シグナル名、引数、リクエスト ID を保持しておいてください。
再試行が拒否されたというだけで、代わりのワークフローを開始しないでください。

### 同じコマンドキーで再試行する {#retry-with-the-same-command-key}

リクエスト ID があれば、再試行そのものが安全になります。`approve-order-1042` のように、
論理的なシグナルごとに一つのキーを選び、送信前に操作の記録とともに保存してください。応答が
失われた後は、同じキー、名前、引数、宛先で同じシグナルを再送します。

- Server は元の受領を `retained: true` とともに返し、何も記録しません。これは、元の
  コマンドが保持されている限り、実行が閉じた後や continue-as-new した後でも機能します。
- 同じキーで名前、引数、宛先の実行が異なる場合は、`409` と `request_id_conflict` で
  拒否されます。何も記録されません。
- キーは 1～255 文字の Unicode 文字列で、完全一致で比較されます。キーのないシグナルは常に
  新しいシグナルです。

完全な契約と各 SDK の呼び出しについては
[シグナルと更新のコマンドキー](../polyglot/server-api-reference.md#command-keys)を参照して
ください。リクエスト ID はシグナルを一度だけ受け付けさせます。シグナルによって起動される
アクティビティを一度だけ実行させるものではありません。それらには独自の
[冪等性](../constraints/idempotent-vs-deterministic.md)を持たせてください。

## 送信者の識別と認可 {#sender-identity-and-authorization}

シグナルのルートには `operator` または `admin` の認証情報が必要です。Server は認証済みの
プリンシパルを、引数とは別にシグナルコマンドに記録します。`approvedBy` のような引数は
アプリケーションのデータであり、誰がシグナルを送ったかの証明にはなりません。誰が注文を
承認できるかといったビジネスルールは、シグナルを転送する前の信頼できるゲートウェイで適用し、
操作者を表すフィールドはそのゲートウェイの認証済みユーザーから導き出してください。
[シグナルの認可と帰属](../polyglot/namespace-auth-workers.md#signal-authorization-and-attribution)を
参照してください。

## 関連ページ {#related-pages}

- [シグナル + タイマー](./signal+timer.md)は、期限付きでシグナルを待ちます。
- [条件待機](./condition-waits.md)は、ワークフローの状態に対する述語を待ちます。
- [リビジョンのデバウンスと集約](./debouncing.md)は、シグナルの集中を処理します。
- 既存の組み込み型 Laravel アプリケーションは、
  [Laravel アプリをサービスモードへ移行する](/docs/laravel-adoption/)に従ってこれらの
  呼び出しに移行します。
