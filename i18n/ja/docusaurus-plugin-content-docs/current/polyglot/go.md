---
sidebar_position: 6
title: Go SDK
description: Durable Workflow の Go SDK について、型付きのワークフロー、アクティビティ、シグナル、クエリ、更新の API と、現在の対応範囲を説明します。
tags:
  - Go
  - SDK
  - workers
  - polyglot
keywords:
  - Go SDK
  - Durable Workflow Go
  - go.durable-workflow.com/sdk
  - Go Worker
  - Go ワークフロークライアント
---

# Go SDK {#go-sdk}

Go SDK `%%artifact.goModuleVersion%%` は現在の安定版リリースです（[リリースノート](%%artifact.goReleaseUrl%%)）。v0 からアップグレードする場合は、[v1 へのアップグレード](https://github.com/durable-workflow/sdk-go/blob/v1.0.0/docs/upgrading-to-v1.md)に v0.33 以降の変更点が記載されています。

Go SDK では、他の SDK と同じ永続実行モデルと公開プロトコルに基づいて、ワークフロー、
アクティビティ、Worker を Go で記述します。ワークフローコードは普通の Go です。
入力構造体が一つ、結果が一つ、`workflow.Context` があり、エラーは呼び出し元に返します。
SDK はすべてのワークフロータスクを履歴からリプレイし、記録済みのコマンドと照合して、
ずれがあれば型付きの失敗として報告します。

- モジュールパス: `go.durable-workflow.com/sdk`
- ドキュメントサイト: [go.durable-workflow.com](https://go.durable-workflow.com/)
- ソース: [durable-workflow/sdk-go](https://github.com/durable-workflow/sdk-go)
- Go のバージョン: 直近の二つのメジャーリリースである Go 1.26 と Go 1.27
- ランタイム: Worker プロトコル `1.20` を広告するセルフホストのネイティブ Server、
  または `dw server:start-dev`

SDK の比較には [各 SDK が対応する機能](/docs/capabilities/)を使ってください。このページでは、
Go SDK が現在対応している内容だけを扱います。

## パッケージ {#packages}

| インポートパス | 内容 |
| --- | --- |
| `go.durable-workflow.com/sdk` | 型付き参照（`Workflow`、`Activity`、`Signal`、`Query`、`Update`）、`Unit`、移植可能なエラー（`ApplicationError`、`ActivityError`、`ChildWorkflowError`）、型付き文字列の `RunStatus`、`ClosedReason`、`TimeoutKind`。パッケージ名は `durableworkflow` で、例では `dw` としてインポートします。 |
| `go.durable-workflow.com/sdk/workflow` | リプレイしても安全なワークフロー操作、Future、並列グループ、選択、`workflow.Context`。 |
| `go.durable-workflow.com/sdk/worker` | レジストリ、管理された `Worker`、アクティビティ用のヘルパー、オフラインリプレイヤー、プロセス内テストランナー。 |
| `go.durable-workflow.com/sdk/worker/interop` | 別の SDK が記録した履歴をリプレイする実験的なアダプター。 |
| `go.durable-workflow.com/sdk/client` | 実行の開始と選択、実行の詳細の取得と履歴の読み取り、シグナル、クエリ、更新、キャンセル、終了の送信、ワークフローストリームの読み書き、Server ディスカバリー、スケジュールと名前空間の管理。クライアントは Worker のコードをインポートしません。 |
| `go.durable-workflow.com/sdk/payload` | `Codec` と、ペイロード保護のための `Protector` インターフェース。 |
| `go.durable-workflow.com/sdk/avro` | 共通の Avro `Value` コーデックと、その Go の値との対応付け。 |
| `go.durable-workflow.com/sdk/metrics` | `Recorder` インターフェース、`NoopRecorder`、共通のメトリクス名。 |
| `go.durable-workflow.com/sdk/tracecontext` | クライアントのリクエストに W3C trace parent を付加します。 |

コアモジュールは Go の標準ライブラリだけに依存します。次の独立したモジュールには、
それぞれ独自のバージョンがあります。

| モジュール | 最新版 | 内容 |
| --- | --- | --- |
| `go.durable-workflow.com/sdk/workflowtest` | `v1.19.16` | テスト用に分離された開発用サーバーを起動します。 |
| `go.durable-workflow.com/sdk/payloadcrypto` | `v0.3.0` | `payload.Codec` 用の XChaCha20-Poly1305 キーリング。 |
| `go.durable-workflow.com/sdk/otel` | `v0.4.0` | OpenTelemetry の meter を `metrics.Recorder` に適合させ、タスクとアテンプトの span を作成します。 |
| `go.durable-workflow.com/sdk/analyzer` | `v0.2.0` | リプレイに安全でないワークフローコードを検出する `workflowcheck` vet アナライザー。 |
| `go.durable-workflow.com/sdk/integrations/laravel` | `v0.13.0` | [Laravel Go との統合](#laravel-go)。 |

ペイロードは共通の Avro `Value` 形式を使うため、Go の Worker は PHP、Python、Rust、TypeScript の Worker と
入力や結果をやり取りできます。構造体は `json` 構造体タグをキーとするマップとしてエンコードされ、
フィールドの規則は `encoding/json` と同じです。`avro.Marshal`、`avro.Unmarshal`、`avro.ValueOf` も
同じ対応付けを公開します。

v1.16.0 から、バイナリ Avro デコーダーはすべての Durable Workflow SDK で共通の上限を適用します。
1 つのペイロードがデコードできる値は最大 1,048,576 個で、各値と各マップキーをそれぞれ 1 個と数えます。
これを超えると `avro_value_limit_exceeded` で拒否されます。フレームの残りバイト数より多い要素数を
宣言する配列またはマップのブロックは、何も割り当てる前に `avro_block_count_exceeds_input` で拒否され、
ネストの上限は引き続き 1,024 段です。`avro.DecodeOptions{MaxValues, MaxDepth}` は 1 回のデコードの上限を、
`payload.Codec.DecodeOptions` はクライアント、Worker、オフラインリプレイの上限を設定します。
`MaxDepth` はネストの上限を下げることしかできません。上限を下げると、すでに履歴に記録されたペイロードも
拒否されます。

## インストール {#install}

Go モジュールで公開済みのリリースをインストールします。

```sh
%%artifact.goGetCommand%%
```

## 最初のワークフローを実行する {#run-from-source}

Durable Workflow が初めてなら、先に[クイックスタート](/docs/quickstart/#choose-one-language)を試してください。
Server を起動し、完全な Go プログラムを数分で実行できます。続く
[2 つ目のワークフロー](/docs/second-workflow/)では、リトライ、シグナル、Worker の再起動、コードの変更を加えます。

Go の Worker には `WorkerID` が必要です。プロセスごとに別の ID を付け、プロセスを再起動しても同じ ID を
使ってください。同じ ID のプロセスを二つ同時に動かすことはできません。

## ワークフローとアクティビティに名前を付ける {#typed-references}

すべてのワークフロー、アクティビティ、シグナル、クエリ、更新には明示的なワイヤー名があり、
型付き参照によって Go の型に結び付けられます。名前が Go の関数シンボルから決まることはないため、
関数名を変更しても履歴は変わりません。別の SDK で記述したワークフローやアクティビティも、
同じ名前で呼び出します。

SDK は送信前に、Server と同じ規則で名前の前後にある文字を取り除きます。

```go
package orders

import dw "go.durable-workflow.com/sdk"

type OrderInput struct {
	OrderID string
}

type ChargeInput struct {
	OrderID string
}

type Approval struct {
	Approved bool
}

var (
	ProcessOrder = dw.Workflow[OrderInput, string]("orders.process")
	ChargeCard   = dw.Activity[ChargeInput, string]("orders.charge")
	Approve      = dw.Signal[Approval]("orders.approve")
	Status       = dw.Query[dw.Unit, string]("orders.status")
	SetNote      = dw.Update[Note, string]("orders.set-note")
)

type Note struct {
	Text string
}
```

入力はそれぞれ一つの構造体です。入力を受け取らない操作や、結果を返さない操作には
`dw.Unit` を使います。

## ワークフロー {#workflows}

ワークフローは、`workflow.Context` と入力構造体を受け取る関数です。永続的な操作は
`workflow` パッケージの関数として提供されます。

| 操作 | 動作 |
| --- | --- |
| `workflow.CallActivity(ctx, ref, input)` | リモートアクティビティをスケジュールし、その型付きの結果を待ちます。 |
| `workflow.CallActivityWithOptions(ctx, ref, input, options)` | このアクティビティ呼び出しのキュー、期限、再試行ポリシー、キャンセルポリシーを指定します。 |
| `workflow.CallChildWorkflow(ctx, ref, input)` | 親ワークフローと同じキューで子ワークフローを開始し、型付きの結果を待ちます。 |
| `workflow.CallChildWorkflowWithOptions(ctx, ref, input, options)` | ワークフロー ID、タスクキュー、リトライポリシー、タイムアウト、キャンセルポリシーと親クローズポリシーを指定して子ワークフローを開始します。[子ワークフローのオプション](#child-options)と[キャンセル](#cancellation)を参照してください。 |
| `workflow.CallServiceOperation(ctx, ref, input, options)` | サービス操作（通常は別の名前空間のもの）を呼び出し、その型付きの結果を待ちます。[サービス操作](#service-operations)を参照してください。 |
| `workflow.Sleep(ctx, duration)` | 永続タイマーで待機します。期間は正の整数の秒数です。 |
| `workflow.AwaitSignal(ctx, ref)` | シグナルの次の入力を待ちます。 |
| `workflow.AwaitCondition(ctx, options, predicate)` | ワークフローの状態に対する述語が真になるまで待ちます。タイムアウトは任意です。 |
| `workflow.SideEffect(ctx, callback)` | 非決定的な値を一度だけ記録し、リプレイ時にはその値を再利用します。 |
| `workflow.RandomInt64(ctx)`, `workflow.RandomUUID(ctx)` | ランダムな `int64` または小文字のバージョン 4 UUID を副作用として記録します。 |
| `workflow.Patched(ctx, changeID)` | 記録済みのパッチの判断をリプレイします。段階的に有効化するには、プロトコル 1.24 をネゴシエートできる Native Server が必要です。 |
| `workflow.DeprecatePatch(ctx, changeID)` | 旧来の分岐を削除した後も、パッチ箇所のバージョンマーカーを維持します。 |
| `workflow.GetVersion(ctx, changeID, minSupported, maxSupported)` | 変更箇所のバージョンを返します。実行が初めてその箇所に到達したときは `maxSupported`、リプレイ時は記録済みのバージョン、マーカーが存在する前にその箇所を通過した実行では `workflow.DefaultVersion` です。[範囲指定のバージョン](../features/versioning.md#get-version)を参照してください。 |
| `workflow.ContinueAsNew(ctx, input)` | 実行を閉じ、同じキューで同じワークフローの新しい実行を開始します。 |
| `workflow.ContinueAsNewWithOptions(ctx, options, input)` | 別のワークフロー型として、別のタスクキューで、またはキューの昇格したビルドで継続します。[新しい実行への継続](../features/continue-as-new.md)を参照してください。 |
| `workflow.GetHistoryBudget(ctx)` | 実行に対する Server の履歴の使用量上限をサイドエフェクトとして記録します。これにより、ループは Server が推奨したときに continue-as-new できます。[履歴の使用量上限](../features/continue-as-new.md#history-budget)を参照してください。 |
| `workflow.UpsertMemo(ctx, entries)`, `workflow.UpsertSearchAttributes(ctx, updates...)` | 実行のメモまたは検索属性にエントリをマージします。[メモと検索属性](#memo-and-search-attributes)を参照してください。 |
| `workflow.ReceiveMessages(ctx, ref, maxItems)`, `workflow.ReceiveMessage(ctx, ref)` | 受信メッセージストリームで次のメッセージを待ちます。[メッセージストリーム](#message-streams)を参照してください。 |
| `workflow.Parallel`, `workflow.All`, `workflow.Select` | 永続的な待機のグループをまとめて実行します。[並列グループと Future](#parallel-groups)と[最初の完了の選択](#selection)を参照してください。 |
| `workflow.AppendStream`, `workflow.CloseStream`, `workflow.FailStream` | 実行の名前付き出力ストリームに出力します。[ワークフローストリーム](#workflow-streams)を参照してください。 |
| `ctx.Now()` | リプレイされたワークフロー時刻を返します。 |
| `ctx.Logger()` | 実行とタスクの識別情報を持つ Worker の `*slog.Logger` を返します。履歴のリプレイ中はレコードを破棄します。 |
| `ctx.WorkflowID()` | ワークフローインスタンスの ID を返します。continue-as-new の後継実行を含め、インスタンスのすべての実行は同じワークフロー ID を持ちます。 |
| `ctx.RunID()` | 実行中の実行の ID を返します。continue-as-new の後継実行には新しい実行 ID が割り当てられます。 |
| `workflow.WithValue(ctx, key, value)` | シグナルハンドラー、更新ハンドラー、クエリハンドラーから読める、ワークフロースコープの値を付加します。 |
| `ctx.ReadOnly()` | 同じ時計、値、ワークフロー ID、実行 ID を持つ `workflow.ReadOnlyContext` を返します。 |

`ctx.WorkflowID()` と `ctx.RunID()` は実行に対する Server のタスクから得られるため、その実行のどのリプレイでも
同じ値になります。クエリハンドラーと更新ハンドラーは、`workflow.ReadOnlyContext` の同じメソッドからこれらを
読み取ります。どちらも、単体テストで作成したコンテキストなど、ワークフロー実行の外では空です。

```go
package orders

import (
	"time"

	"go.durable-workflow.com/sdk/workflow"
)

func processOrder(ctx workflow.Context, input OrderInput) (string, error) {
	approval, err := workflow.AwaitSignal(ctx, Approve)
	if err != nil {
		return "", err
	}
	if !approval.Approved {
		return "rejected", nil
	}
	if err := workflow.Sleep(ctx, 30*time.Second); err != nil {
		return "", err
	}
	return workflow.CallActivityWithOptions(ctx, ChargeCard, ChargeInput{OrderID: input.OrderID},
		workflow.ActivityOptions{
			StartToCloseTimeout: 30 * time.Second,
			RetryPolicy: &workflow.ActivityRetryPolicy{
				MaxAttempts: 5,
				Backoff:     []time.Duration{2 * time.Second},
			},
		})
}
```

上の例のように、すべてのアクティビティに期限とリトライポリシーを設定してください。ポリシーがないと
試行は 1 回だけで、一度の失敗や Worker の停止でワークフローが終わってしまいます。
[SDK 間のアクティビティオプション](../defining-workflows/activities.md#options)を参照してください。

永続的な操作が返したエラーは、すべてそのまま直ちに返してください。SDK はそのエラーを使って
ワークフローをその操作の位置で中断し、次のタスクで再開します。

ワークフローコードは決定的でなければなりません。時刻は `ctx.Now()` で読み、乱数は
`workflow.RandomInt64`、`workflow.RandomUUID`、`workflow.SideEffect` で生成し、I/O はアクティビティで
行います。リプレイでは記録済みの値が返りますが、コミット前に再試行されたワークフロータスクは新しい値を
生成することがあります。goroutine を起動したり、
永続的な操作をまたいでチャネルや `select` を使ったり、実時間の時計を読んだりしないでください。
各ワークフロータスクの goroutine は Worker が管理し、タスクを履歴からコールドリプレイします。
[`workflowcheck` アナライザー](#workflowcheck)は、よくある違反を検出します。

`AwaitCondition` は、安定した `Key`、述語のリプレイ時の動作が変わったときに変更する
`Revision`、任意の秒単位の `Timeout` を受け取ります。述語が真になる前にタイムアウトが
経過すると `false` を返します。`worker.RegisterSignal` で登録したシグナルハンドラーは、
述語を再評価する前に毎回実行されます。

```go
type approvedKey struct{}

func waitForApproval(ctx workflow.Context, _ dw.Unit) (bool, error) {
	approved := false
	ctx = workflow.WithValue(ctx, approvedKey{}, &approved)
	return workflow.AwaitCondition(ctx, workflow.ConditionOptions{
		Key: "orders.approved", Revision: "r1", Timeout: time.Hour,
	}, func() bool { return approved })
}

func applyApproval(ctx workflow.Context, input Approval) error {
	*ctx.Value(approvedKey{}).(*bool) = input.Approved
	return nil
}
```

### 子ワークフローのオプション {#child-options}

`workflow.ChildWorkflowOptions` は、子のワークフロー ID、タスクキュー、リトライ、タイムアウトに加えて、
キャンセルポリシーと親クローズポリシーを設定します。

```go
receipt, err := workflow.CallChildWorkflowWithOptions(ctx, ChargeOrder, order,
	workflow.ChildWorkflowOptions{
		WorkflowID:       "charge-" + order.ID,
		TaskQueue:        "payments",
		RetryPolicy:      &workflow.ChildWorkflowRetryPolicy{MaxAttempts: 3, Backoff: []time.Duration{10 * time.Second}},
		ExecutionTimeout: time.Hour,
		RunTimeout:       10 * time.Minute,
		TimeoutCleanup:   time.Minute,
	})
```

- `WorkflowID` は Server が割り当てる ID を置き換えます。`child_workflow_explicit_id` を広告する
  Server が必要で、そうでない場合は何かを送信する前にワークフロータスクが
  `child_workflow_explicit_id_unavailable` で失敗します。名前空間内の別のワークフローが保持している ID
  （開いているか閉じているかを問いません）を使うと、Server は完了を `child_workflow_id_unavailable` で
  拒否し、再試行されたタスクも同じ競合に当たるため、呼び出しごとに一意な ID を使ってください。
- `TaskQueue` は子を別のキューで実行します。空の場合は親のキューを使います。
- `RetryPolicy` は、実行が失敗した後に子の新しい実行を開始します。最大 `MaxAttempts` 回の実行まで、
  実行の間に `Backoff` の期間だけ待ちます。親が見るのは最後の実行の結果だけです。
- `ExecutionTimeout` はリトライと continue-as-new の実行をまたいで子を制限し、`RunTimeout` は各実行を
  制限します。タイムアウトした子は、親の呼び出しを `*dw.ChildWorkflowError` で失敗させます。
- `TimeoutCleanup` は、開始時の `client.StartOptions.TimeoutCleanup` と同様に、子のハードタイムアウトの
  前にクリーンアップの時間を確保します。タイムアウトと、`timeout_cleanup` を広告する Server が必要で、
  そうでない場合はワークフロータスクが `timeout_cleanup_unavailable` で失敗します。

これらのオプションは `workflow.PrepareChildWorkflowWithOptions` にも適用されるため、`workflow.Parallel`、
`workflow.All`、`workflow.Select` 内の子にも適用されます。
[子ワークフロー](../features/child-workflows.md#child-options)を参照してください。

### メモと検索属性 {#memo-and-search-attributes}

ワークフローコードは、`workflow.UpsertMemo` で実行のメモを、`workflow.UpsertSearchAttributes` で
検索属性を変更します。

```go
if err := workflow.UpsertMemo(ctx, map[string]any{"stage": "shipped", "draft": nil}); err != nil {
	return "", err
}
if err := workflow.UpsertSearchAttributes(ctx,
	workflow.SearchAttributeKeyword("Stage", "shipped"),
	workflow.SearchAttributeDatetime("ShippedAt", ctx.Now()),
	workflow.RemoveSearchAttribute("Attempts"),
); err != nil {
	return "", err
}
```

各 upsert は、実行がすでに持っている内容にマージされます。`nil` のメモの値と
`workflow.RemoveSearchAttribute` はキーを削除します。各検索属性は、そのコンストラクターで型を示します。
コンストラクターは `SearchAttributeString`、`SearchAttributeKeyword`、`SearchAttributeKeywordList`、
`SearchAttributeInt`、`SearchAttributeFloat`、`SearchAttributeBool`、`SearchAttributeDatetime` です。
upsert は待機しません。ワークフロータスクの完了に含まれ、`MemoUpserted` または
`SearchAttributesUpserted` として記録されます。リプレイは各 upsert を記録済みのものと比較し、異なる場合は
`memo_update_mismatch`、`search_attribute_value_mismatch`、`search_attribute_type_mismatch` の
いずれかで失敗します。Worker は、Server が広告している場合（Native 3.71.0）に `memo_upserts` と
`typed_search_attributes` を登録します。これらがない場合、upsert はワークフロータスクを失敗させます。
v1.20.0 より前のリリースは、これらのイベントを含む履歴をリプレイできません。
[メモ](../features/memo.md)と[検索属性](../features/search-attributes.md)を参照してください。

## 並列グループと Future {#parallel-groups}

`workflow.Parallel` は、各分岐を記述した順に永続的な待機まで実行し、すべての待機が完了するまで待ってから
分岐を再開し、その結果を同じ順序で返します。各コールバックに渡される分岐のコンテキストを使ってください。

```go
results, err := workflow.Parallel(ctx,
	func(ctx workflow.Context) (string, error) {
		return workflow.CallActivity(ctx, ChargeCard, ChargeInput{OrderID: "1042"})
	},
	func(ctx workflow.Context) (string, error) {
		return workflow.CallActivity(ctx, ChargeCard, ChargeInput{OrderID: "1043"})
	},
)
```

各分岐では、アクティビティの呼び出し、子ワークフローの呼び出し、スリープ、条件の待機をそれぞれ一回だけ行うか、
`workflow.Parallel` を一回呼び出してグループをネストするか、すぐに戻ることができます。グループにはアクティビティ、
子ワークフロー、タイマーを混在させられますが、条件待機はそれらと同じグループに入れられません。ネストしたグループの
待機は外側のグループに加わり、その結果はそれを呼び出した分岐に返ります。アクティビティの再試行はグループ内に
とどまります。最初に記録された、アクティビティまたは子の最終的な失敗（`*dw.ActivityError` または
`*dw.ChildWorkflowError`）は、グループが別の[失敗ポリシー](#parallel-failure-policies)を指定していない限り、
他の分岐を再開せずに直ちに返ります。

`*workflow.Future[T]` は、現在のワークフロー実行で準備された永続的な操作です。

- `workflow.PrepareActivity(ref, input)` と
  `workflow.PrepareActivityWithOptions(ref, input, options)` は、アクティビティ呼び出しを
  スナップショットします。
- `workflow.PrepareChildWorkflow(ref, input)` と
  `workflow.PrepareChildWorkflowWithOptions(ref, input, options)` は、子ワークフローの呼び出しを
  スナップショットします。最初の `Get`、`All`、`Select` が子を開始します。
- `workflow.PrepareTimer(duration)` は、`Sleep` と同じ規則で永続タイマーを準備します。
- `workflow.PrepareSignal(ref)` は、`Select` 用に、シグナルの次の入力を待つ処理を準備します。その `Get` は
  `AwaitSignal` と同じように待機します。
- `future.Get(ctx)` は操作を開始して待機します。以降の呼び出しは同じ結果または失敗を返します。
- `workflow.All(ctx, futures...)` は、保留中の Future を一つのグループとして開始し、その結果を入力順で
  返します。Future にはアクティビティ、子ワークフロー、タイマーを混在させられ、規則は
  `workflow.Parallel` と同じです。最終的な失敗はグループを終了させ、各 Future に保持されます。

```go
first, err := workflow.PrepareActivity(ChargeCard, ChargeInput{OrderID: "1042"})
if err != nil {
	return "", err
}
second, err := workflow.PrepareActivity(ChargeCard, ChargeInput{OrderID: "1043"})
if err != nil {
	return "", err
}
charges, err := workflow.All(ctx, first, second)
```

バージョン 1.11.0 以降では、グループに子ワークフローを含めたり、アクティビティ、子ワークフロー、タイマーを
混在させたり、ネストしたりできます。グループ内の子には明示的なキャンセルポリシーを指定できません。
バージョン 1.6.0 以降では、[更新ハンドラー](#updates)を持つワークフローでも、アクティビティ、子ワークフロー、
タイマーのグループを使えます。更新は、分岐が再開する前にグループの位置で実行されます。条件待機のグループは、
更新ハンドラーを持つワークフローでは引き続き使えません。アクティビティまたはタイマーのグループが
[協調キャンセル](#cancellation)を受け取ると、`*workflow.CancellationError` を返します。
条件待機のグループ、または子ワークフローを含むグループは、キャンセルを受け取れません。

### 失敗ポリシー {#parallel-failure-policies}

`workflow.ParallelWithOptions` と `workflow.AllWithOptions` は `FailurePolicy` を持つ
`workflow.ParallelOptions` を受け取り、`workflow.ParallelSettled` と `workflow.AllSettled` はすべての
メンバーを待ちます。

```go
_, err := workflow.ParallelWithOptions(ctx,
	workflow.ParallelOptions{FailurePolicy: workflow.ParallelCancelRemaining},
	reserveStock, chargeCard, holdTimer)

outcomes, err := workflow.ParallelSettled(ctx, quoteUPS, quoteDHL, quoteFedEx)
for _, outcome := range outcomes {
	if outcome.Err == nil {
		best = min(best, outcome.Value)
	}
}
```

| ポリシー | メンバーが失敗したとき |
| --- | --- |
| なし、または `workflow.ParallelPropagate` | グループは最初に記録された失敗を直ちに返します。他のメンバーは実行を続けます。 |
| `workflow.ParallelCancelRemaining` | Server がグループの開いているアクティビティとタイマーをキャンセルし、その後グループは最初の失敗を返します。グループ内の子はキャンセルポリシーを受け取らないため、実行を続けます。 |
| `workflow.ParallelSettle` | グループはすべてのメンバーに結果が出るまで待ち、各メンバーの結果またはエラーを `workflow.ParallelOutcome` として返します。 |

明示的なポリシーはグループとともに記録され、リプレイで確認されます。そのため、ポリシーのないグループは
記録されませんが、`ParallelPropagate` は記録されます。Worker は、Server が `parallel_group_policies` で
広告する各ポリシーを登録します。Worker が登録していないポリシーは、何かを送信する前にワークフロータスクを
`parallel_group_policy_unavailable` で失敗させます。ネストした `workflow.Parallel` の呼び出しは最も外側の
グループのポリシーを使い、独自のポリシーを指定できません。条件待機のグループはポリシーを受け取りません。
[失敗ポリシーを選ぶ](../features/concurrency.md#failure-policy)を参照してください。

## 最初の完了の選択 {#selection}

`workflow.Select(ctx, futures...)` は Future をまとめて開始し、最初に完了したものを Server が記録すると
`workflow.Selection` を返します。アクティビティの再試行中は選択が開いたままで、リプレイでは記録済みの
勝者を使います。

```go
charge, err := workflow.PrepareActivity(ChargeCard, ChargeInput{OrderID: input.OrderID})
if err != nil {
	return "", err
}
deadline := workflow.PrepareTimer(30 * time.Second)
selection, err := workflow.Select(ctx, charge, deadline)
if err != nil {
	return "", err
}
if selection.Index() == 1 { // the timer won
	if err := selection.CancelLosers(); err != nil {
		return "", err
	}
	return "timed out", nil
}
return charge.Get(ctx)
```

`Index()` は、呼び出しにおける勝者の位置です。勝者の結果または失敗は、その Future 自身の `Get` で
読み取ります。敗者の Future で `Get` を呼ぶと `workflow.ErrSelectionLost` が返ります。今後のリリースで
敗者の結果を待てるようになる可能性があるため、これには `Experimental:` と記載されています。
`CancelLosers()` は、まだ開いている敗者をキャンセルします。すでに確定した敗者はその結果を保持します。
`Select` は `workflow.Awaitable` 値を受け取ります。これを実装するのは `*workflow.Future` だけなので、
一回の呼び出しで結果の型を混在させることができます。

`Select` は、次の組み合わせから、どちらの順序でも二つの Future を受け取ります。

- アクティビティとタイマー。Native Server 3.49.0 以降（`activity_timer_selection`）が必要です。
- 子ワークフローとシグナル。バージョン 1.11.0 以降。
- 名前の異なる二つのシグナル。バージョン 1.11.0 以降。
- 子ワークフローまたは子グループと条件。バージョン 1.12.0 以降。
- 子グループとシグナル。バージョン 1.12.0 以降。
- 子ワークフローまたは子グループとタイマー、およびタイマーと条件。バージョン 1.17.0 以降。これらには、
  `selection_member_pairs` にそれらを挙げる Native Server 3.67.0 以降が必要です。古い Server では、
  そのいずれかに対する `Select` は、何も開始する前にエラーを返します。

`workflow.PrepareCondition(options, predicate)` は条件 Future を返します。その `Get` は
`AwaitCondition` と同じように動作し、述語が成り立てば true、先にタイムアウトすれば false を返します。
選択の中では、述語を false のままにするシグナルは、残りのタイムアウトで同じ待機を開き直し、すでに
true の述語は直ちに勝ちます。`workflow.PrepareChildGroup(futures...)` は、子ワークフローの Future を
一つのメンバーにまとめます。最後の子が完了したとき、または最初の子が失敗したときに勝ち、その `Get` は
結果を順序どおりに返します。

```go
approval, err := workflow.PrepareCondition(workflow.ConditionOptions{Timeout: time.Hour}, func() bool { return state.approved })
if err != nil {
	return "", err
}
first, err := workflow.PrepareChildWorkflow(Review, ReviewInput{Reviewer: "a"})
if err != nil {
	return "", err
}
second, err := workflow.PrepareChildWorkflow(Review, ReviewInput{Reviewer: "b"})
if err != nil {
	return "", err
}
reviews, err := workflow.PrepareChildGroup(first, second)
if err != nil {
	return "", err
}
selection, err := workflow.Select(ctx, approval, reviews)
```

それ以外の組み合わせは、何も開始する前にエラーを返します。敗れた子、または敗れたグループの子は、
親クローズポリシーに従って実行を続けます。敗れたシグナル待機は開いたままで、その名前の次の
`AwaitSignal` がシグナルの次の入力を受け取ります。敗れた条件は再評価されません。子、グループ、または
条件に敗れたタイマーは、`CancelLosers` がキャンセルするまで実行を続けます。`CancelLosers` がキャンセル
するのはアクティビティとタイマーの敗者だけで、敗者が子、グループ、シグナル、または条件の場合はエラーを
返します。バージョン 1.6.0 以降では、条件メンバーを含む選択を除き、
ワークフローが更新ハンドラーを持っていてもかまいません。実行が[協調キャンセル](#cancellation)を受け取った
ときに待機中のアクティビティとタイマーの選択は、`*workflow.CancellationError` を返します。子、グループ、
シグナル、または条件のメンバーを含む選択は、キャンセルを受け取れません。

## アクティビティ {#activities}

Native Server 3.35.0 以降では、start-to-close、schedule-to-close、ハートビートのタイムアウトがない新規リモートアクティビティに、試行ごとに 1 時間の期限が適用されます。[名前空間の設定と期限のルール](../defining-workflows/activities.md#options)を参照してください。リトライポリシーがなければ、アクティビティの[試行は 1 回](../defining-workflows/activities.md#options)です。

アクティビティは、`context.Context` と入力構造体を受け取る通常の Go 関数です。I/O を行ったり、
他のサービスを呼び出したり、ブロックしたりできます。

```go
func chargeCard(ctx context.Context, input ChargeInput) (string, error) {
	worker.ActivityLogger(ctx).Info("charging card", "order", input.OrderID)
	if err := worker.RecordActivityHeartbeat(ctx, worker.ActivityProgress{Message: "authorizing"}); err != nil {
		return "", err
	}
	return "charge-" + input.OrderID, nil
}
```

- **ハートビート。** `worker.RecordActivityHeartbeat` は進捗を報告し、Server がリースの更新を
  広告している場合はタスクのリースを更新します。試行の実行期限は変わりません。コンテキストに
  ハートビートの送信元がない場合（アクティビティのコールバックの外など）は
  `worker.ErrActivityHeartbeatUnavailable` を、進捗が広告されたペイロード上限を超える場合は
  `worker.ErrActivityHeartbeatTooLarge` を返します。
- **最後のハートビートから再開する。** `worker.LastActivityHeartbeat(ctx)` は、以前の試行が記録した
  details 付きの最後のハートビートの `Details` と `RecordedAt` を持つ
  `*worker.ActivityHeartbeatCheckpoint` を返し、最初の試行では nil を返します。Worker は、Server が
  広告している場合に `activity_heartbeat_resume` を宣言します。それ以外の場合（ローカルアクティビティ
  など）、この呼び出しは `worker.ErrActivityHeartbeatResumeUnavailable` を返します。
  [最後のハートビートから再開する](../features/heartbeats.md#acknowledged-checkpoint)を参照してください。
- **キャンセルと期限。** 試行が止まると、アクティビティのコンテキストは終了します。理由は
  `context.Cause(ctx)` でわかります。Server が試行をキャンセルした場合は
  `worker.ErrActivityCancelled`、Server が Worker の claim を拒否した場合は
  `worker.ErrActivityWorkerLost`、Worker が停止した場合は `worker.ErrWorkerShutdown`、
  タイムアウトの場合はその `Kind` を持つ `*worker.ActivityTimeoutError` です。
- **試行の識別情報。** `worker.ActivityInfoFromContext(ctx)` は、現在の試行の `TaskID`、
  `ExecutionID`（再試行間で共通）、`AttemptID`、`AttemptNumber`、`WorkflowID`、`RunID`、`WorkerID` を
  返します。これはリモートアクティビティとローカルアクティビティの両方に当てはまります。`WorkflowID` と `RunID` は
  アクティビティをスケジュールしたワークフローと実行を示し、Server が `WorkflowID` を省略した場合、
  `WorkflowID` は空です。たとえば、`info.WorkflowID + "/" + info.ExecutionID` は、再試行のたびに同じままの
  外部システム向けのキーになります。`worker.ActivityLogger(ctx)` は、その識別情報を持つロガーを返します。
- **進捗。** `worker.ActivityProgress` には、任意の `Message`、`Current`、`Total`、`Unit` と、
  JSON のオブジェクトまたは配列である `Details` があります。ゼロ値は進捗なしのハートビートを記録します。

一回の呼び出しのルーティング、期限、再試行は、`workflow.CallActivityWithOptions` または
`workflow.PrepareActivityWithOptions` で指定します。

```go
receipt, err := workflow.CallActivityWithOptions(ctx, ChargeCard, ChargeInput{OrderID: input.OrderID},
	workflow.ActivityOptions{
		TaskQueue:              "payments",
		StartToCloseTimeout:    30 * time.Second,
		ScheduleToCloseTimeout: 10 * time.Minute,
		RetryPolicy: &workflow.ActivityRetryPolicy{
			MaxAttempts:            5,
			Backoff:                []time.Duration{1 * time.Second, 2 * time.Second, 4 * time.Second, 8 * time.Second},
			NonRetryableErrorTypes: []string{"CardDeclined"},
		},
	})
```

`ActivityOptions` には `ScheduleToStartTimeout`、`HeartbeatTimeout`、`CancellationPolicy` もあります。
`TaskQueue` が空の場合はワークフローのキューを使い、タイムアウトが 0 の場合はその期限を Server に
任せます。0 以外のタイムアウトと再試行までの待ち時間は整数秒でなければなりません。`MaxAttempts` は
すべての試行を数え、0 は 1 回を意味します。各フィールドと他の SDK との対応は
[SDK 間のアクティビティオプション](../defining-workflows/activities.md#options)を参照してください。

## ローカルアクティビティ {#local-activities}

ローカルアクティビティは、アクティビティキューを経由せず、ワークフロータスクを保持する
Worker 上でそのタスクの中で実行されます。キャッシュの読み取りや簡単な検証など、専用の
キューや Worker を必要としない短い処理に使います。Worker でオプトインし、同じ Worker に
アクティビティを登録する必要があります。

```go
running := worker.New(&registry, worker.Config{TaskQueue: "orders", LocalActivities: true})

// In the workflow:
reserved, err := workflow.CallLocalActivityWithOptions(ctx, reserve, order, workflow.LocalActivityOptions{
	StartToCloseTimeout: 10 * time.Second,
	RetryPolicy:         &workflow.ActivityRetryPolicy{MaxAttempts: 3},
})
```

Worker は各試行をインラインで実行し、その間ワークフロータスクのリースを更新します。
結果と各試行は、タスクの完了とともに送信されます。Server はリモートアクティビティと同じ
アクティビティイベントをローカルとして記録し、後のタスクはアクティビティを再実行せずに
結果をリプレイします。結果は同じタスク内で確定するため、ローカルアクティビティは
`ctx.Now()` を進めません。

- タイムアウトを設定しない場合、各試行には 1 時間の start-to-close タイムアウトが適用されます。
  `ScheduleToCloseTimeout` はすべての試行とバックオフを制限します。ポリシーで許可できる
  試行は最大 100 回です。
- 失敗は、リモートアクティビティと同様に `*dw.ActivityError` としてワークフローに届きます。
- アクティビティの実行中にクレームが終了した場合、Worker は何も報告せず、Server はタスクを
  再実行する Worker に渡します。ローカルアクティビティは繰り返しても安全にしてください。
- ローカルアクティビティを通知しない Server では、登録が `local_activities_unavailable` で
  失敗します。
- ペイロード `Protector` を持つ Worker はローカルアクティビティを拒否し、
  `workflow.Select` はローカルアクティビティを保持できません。

バージョン 1.13.0 以降では、ローカルアクティビティを
[キャンセルスコープ](#cancellation-scopes)内や `workflow.Parallel` の分岐内でも実行できます。
この場合は Native の準備済みパスを使います。そのためには、協調的キャンセルに対応した Worker と、
`prepared_local_activities` を通知する Server が必要です。`Parallel` では
`prepared_local_activity_groups` も必要です。

- **試行。** Server は、コールバックを実行する前に各試行を受け付け、そのハートビートと結果を
  発生した時点で記録します。再試行はワークフロータスクを終了させ、次のタスクがバックオフの後に
  次の試行を実行します。停止または喪失した Worker が実行中のまま残した試行は、リースが切れた時点で
  中断として記録され、試行回数が残っていれば再試行されます。
- **キャンセル。** `LocalActivityOptions.CancellationPolicy` は、スコープのキャンセルが
  実行中のローカルアクティビティに与える影響を設定します。既定の
  `workflow.ActivityCancellationTryCancel` は、待たずにコールバックのコンテキストをキャンセルします。
  `workflow.ActivityCancellationWaitForStop` は、コールバックが戻った後にキャンセルを配信します。
- **順序。** スコープまたは `Parallel` グループは、同じワークフロータスク内でルートのローカル
  アクティビティの後に置けません。両者の間に永続的な待機を入れるか、先のアクティビティをスコープに入れてください。

## Worker セッション {#worker-sessions}

バージョン 1.14.0 から、Worker セッションは一連のアクティビティを一つの Worker で実行します。
ディスク上のファイルやメモリ上のモデルのように、単一のプロセスが保持するものを共有する処理に使います。
Worker はオプトインし、提供する内容を列挙します。

```go
running := worker.New(&registry, worker.Config{
	TaskQueue:           "documents",
	WorkerSessions:      true,
	SessionCapabilities: []string{"fs:documents"},
})
```

ワークフローは、そこで実行する必要がある各アクティビティにセッションを指定します。

```go
session := &workflow.WorkerSessionOptions{
	ID:           "documents:" + job.ID, // one session per run
	Requirements: []string{"fs:documents"},
}
options := workflow.ActivityOptions{
	StartToCloseTimeout:    time.Minute,
	ScheduleToStartTimeout: 5 * time.Minute,
	WorkerSession:          session,
}
path, err := workflow.CallActivityWithOptions(ctx, download, job, options)
if err != nil {
	return "", err
}
// Runs on the worker that downloaded the file.
return workflow.CallActivityWithOptions(ctx, convert, path, options)
```

Worker セッションには Native 3.62.0 以降が必要です。`WorkerSessions` を設定したのに Server
が広告していない場合、登録は失敗します。ワークフロー Worker でも設定してください。

- **セッションの保持。** Server が最初に受け入れたアクティビティが、それをポーリングした Worker
  のセッションを作成します。その Worker がセッションを保持し、
  アクティビティの合間にもリースを更新し続けます。これは、セッションが閉じられるか TTL
  が過ぎるまで続きます。既定では、リースは 2 分、TTL は 30 分です。Server は、
  セッションの後続のアクティビティを保持者にだけ渡します。`MaxConcurrentWorkerSessions` は Worker
  が保持するセッション数の上限で、既定は 10 です。
- **セッションの終了。** アクティビティは `worker.CloseWorkerSession(ctx)`
  で自分のセッションを閉じます。Worker は、アクティビティが戻った時点、
  結果を報告する前にセッションを閉じます。停止する Worker は、登録を解除する前に、
  保持しているセッションを閉じます。
- **保持者の喪失。** セッションのリースが失効するか、Worker の登録が古くなった時点で Native
  がセッションを孤立としてマークします。セッションの次のアクティビティをポーリングした次の Worker
  がセッションを引き継ぎ、失われた Worker が保持していたものを再構築する必要があります。ただし
  `NoReacquire` が設定されている場合は引き継ぎません。セッションを失った実行中のアクティビティは、
  `worker.ErrActivityWorkerLost` と `worker.ErrWorkerSessionLost` の両方に一致する原因で停止します。
- **開始されないアクティビティ。** 閉じられたセッション内のアクティビティ、TTL
  を過ぎたアクティビティ、`NoReacquire` が設定された状態で保持者を失ったアクティビティは、
  開始されません。これらは schedule-to-start または schedule-to-close のタイムアウトで終了するため、
  セッションのアクティビティにはどちらかを指定してください。
- **リプレイ。** Native は各アクティビティのセッションを記録し、
  リプレイは変更または削除されたセッションを `activity_identity_mismatch` で拒否します。

## Worker を登録して実行する {#worker}

各参照を `worker.Registry` でハンドラーに結び付け、タスクキュー上で `worker.Worker` を実行します。
Worker がポーリングを始める前に、登録処理は不正なワイヤー名、構造体ではない入力、nil のハンドラー、
重複した名前、エイリアスの衝突を拒否します。衝突のエラーには、両方の登録箇所が示されます。

Go SDK は環境変数を読み取りません。以下の例は[すべての SDK で共通の名前](./sdk-environment.md)を読み取り、その値を渡します。

```go
package main

import (
	"context"
	"errors"
	"log"
	"os"
	"os/signal"
	"syscall"
	"time"

	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

func main() {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	var registry worker.Registry
	if err := worker.RegisterWorkflow(&registry, ProcessOrder, processOrder); err != nil {
		log.Fatal(err)
	}
	if err := worker.RegisterSignal(&registry, ProcessOrder, Approve, func(workflow.Context, Approval) error { return nil }); err != nil {
		log.Fatal(err)
	}
	if err := worker.RegisterActivity(&registry, ChargeCard, chargeCard); err != nil {
		log.Fatal(err)
	}

	w := worker.New(&registry, worker.Config{
		Endpoint:        os.Getenv("DURABLE_WORKFLOW_SERVER_URL"),
		Token:           os.Getenv("DURABLE_WORKFLOW_AUTH_TOKEN"),
		TaskQueue:       "orders",
		WorkerID:        "orders-worker-1",
		ShutdownTimeout: 20 * time.Second,
	})
	if err := w.Run(ctx); err != nil && !errors.Is(err, context.Canceled) {
		log.Fatal(err)
	}
}
```

`Run` は Worker を登録し、ワークフロー、アクティビティ、クエリのタスクをポーリングします。
Worker のドレインと登録解除が終わると戻ります。ワークフロータスクは最大
`MaxConcurrentWorkflowTasks` 個、アクティビティタスクは最大 `MaxConcurrentActivityTasks` 個まで
同時に実行します（既定はどちらも 10 です。逐次実行にするには 1 を設定します）。種類ごとに一つの
ロングポールを開いたままにし、先行するタスクの実行中に次のタスクを取得するため、アクティビティの
ハンドラーは並行して使用しても安全である必要があります。`ctx` が終了するか `Stop(ctx)` が
呼ばれると、Worker はポーリングを止め、実行中のタスクに `ShutdownTimeout`（既定は 20 秒）の
猶予を与えてから `worker.ErrWorkerShutdown` でキャンセルし、それらの報告を待ってから登録を解除します。
Worker は一度だけ実行できます。

`Config` は次のフィールドも受け取ります。

| フィールド | 目的 |
| --- | --- |
| `Namespace` | 名前空間。空の場合は `default` です。 |
| `BuildID` | Worker をビルド ID（最大 255 バイト）付きで登録します。キュー上のあるワークフロー型のライブな Worker がちょうど一つのビルド ID を報告している場合、Server はその型の新しい実行をそれぞれそのビルド ID に固定し、そのビルド ID を持つ Worker だけがその実行を取得します。空の場合は、バージョンなしの Worker として登録します。[古い実行を古い Worker に残す](./worker-build-id-rollout.md#build-ids)を参照してください。 |
| `HTTPClient` | HTTP トランスポートとリダイレクトの処理を上書きします。 |
| `PollTimeout` | Server がポーリングを保持できる時間。0 の場合は 1 秒、負の値は即時のポーリングを要求し、それ以外の値は 1 分までの整数秒です。 |
| `Logger`, `Metrics` | `*slog.Logger` と [`metrics.Recorder`](#metrics)。 |
| `WorkflowWarningAfter` | ワークフローコードが永続的な操作に到達しないままこの時間を超えて実行されると、警告をログに出力します。既定は 5 秒です。 |
| `WorkflowDebugger` | ワークフローコードをステップ実行している間、これらの警告を抑制します。リースの期限は引き続き適用されます。 |
| `SupportedPatchIDs` | この Worker がリプレイできる段階的な変更。nil の場合、段階的なパッチのネゴシエーションは無効のままです。 |
| `OnRegistered` | Server が登録を確認した後、登録されたワークフロー名とアクティビティ名を引数に呼び出されます。 |
| `PayloadCodec` | 保護された入力を開き、新しいペイロードを暗号化します。[ペイロード保護](#payload-protection)を参照してください。 |
| `Interceptors` | 各ワークフロータスクと各アクティビティアテンプトを、外側のものから順にラップします。インターセプターは、ワークフローが記録する内容を変更することも、失敗したアテンプトを隠すこともできません。[トレース](#tracing)を参照してください。 |
| `StartWorkflowTrace` | 各ワークフロー取得のトレースコンテキストを受け取ります。[トレース](#tracing)を参照してください。 |
| `WorkerSessions`, `MaxConcurrentWorkerSessions`, `SessionCapabilities` | バージョン 1.14.0 以降で、Worker セッションを保持します。[Worker セッション](#worker-sessions)を参照してください。 |
| `StickyExecution`, `StickyCacheSize` | バージョン 1.13.0 以降で、各 Run の履歴をワークフロータスクの間も保持します。[スティッキー実行](#sticky-execution)を参照してください。 |

登録では、バイナリのモジュール情報から読み取った SDK バージョン（たとえば
`durable-workflow-go/1.1.0`）も報告します。Server はこれを Worker の一覧とタスクキューのビルド ID ビューに表示します。

`WorkerID` は必須で、稼働中の 1 つのプロセスだけのものです。複数の Worker を動かす場合は、それぞれに別の
ID を付けてください。同じ ID を使うと、互いのアクティビティに干渉します。

同じ名前空間で `WorkerID` を再利用すると、以前のインスタンスのフェンスが置き換えられます。
スクリプトやテストでは、`worker.Register` が `Registration` を返します。その
`RunOneWorkflow`、`RunOneActivity`、`RunOneQuery`、`RunOneUpdateValidation` メソッドはそれぞれ
一つのタスクを処理し、`Deregister` で登録を解放します。`Registry.HandlerTypes` と
`Registry.ActivityTypes` は、レジストリが広告する名前をエイリアスも含めて一覧にします。

ワークフローに作成者が定めるリプレイリビジョンを付けるには、`worker.RegisterWorkflowWithOptions` に
`WorkflowRegistrationOptions{Revision: ...}` を指定します。同じオプションで `Aliases` も指定でき、
`worker.RegisterActivityWithOptions` は `ActivityRegistrationOptions{Aliases: ...}` を受け取ります。
同等のビルドでワークフローを移動または
再コンパイルしただけならリビジョンを維持し、リプレイ時の動作を意図的に変更した後は
リビジョンを変更してください。

### スティッキー実行 {#sticky-execution}

バージョン 1.13.0 以降では、`StickyExecution` を設定すると、各 Run の履歴をワークフロータスクの間も
Worker 内に保持します。これには `sticky_execution` と `sticky_history_suffix` を通知する Server が
必要です。Worker は、完了のたびに最後にリプレイしたイベントを報告します。同じ Worker 上のその Run の
次のタスクには、それより新しいイベントだけが含まれます。

Worker は引き続き履歴全体を先頭からリプレイするため、ワークフローの結果は変わりません。
次の三つの場合は、履歴全体を再度読み込みます。
- キャッシュされたイベントの末尾が、新しいイベントの先頭と続いていない。
- 別の Worker が Run を引き継いだ、またはアフィニティが期限切れになったため、Server が Run をコールドでリプレイする。
- Run のエントリが追い出された。

これらの機能を持たない Server では、Worker はその旨をログに記録し、キャッシュなしで動作します。

`StickyCacheSize` は、キャッシュを Run 数で制限します。既定値は 100 で、最も長く使われていない Run から
追い出されます。キャッシュが保持する履歴は合計で最大 16 MiB で、エントリは 300 秒で期限切れになります。
Run のエントリは、Run が閉じたとき、タスクが完了しなかったとき、Worker が停止したときに破棄されます。

## クライアントでワークフローを開始する {#client}

```go
sdk, err := client.New(client.Config{
	Endpoint: os.Getenv("DURABLE_WORKFLOW_SERVER_URL"),
	Token:    os.Getenv("DURABLE_WORKFLOW_AUTH_TOKEN"),
})
if err != nil {
	return err
}
handle, err := client.Start(ctx, sdk, ProcessOrder, client.StartOptions{
	WorkflowID: "order-1042",
	TaskQueue:  "orders",
}, OrderInput{OrderID: "1042"})
if err != nil {
	return err
}
result, err := handle.Result(ctx)
```

`client.Start` は、選択した実行の `*client.Handle` を返します。ハンドルは `WorkflowID` と
`RunID` を持ちます。`Result` は実行が閉じるまで待ち、型付きの結果をデコードします。
`client.Config` は `Namespace`、`HTTPClient`、`Logger`、`Metrics` も受け取ります。
`HTTPClient` を省略した場合、クライアントはリダイレクトを拒否します。

別の SDK が登録したワークフローなどを名前で開始するには、`*client.Handle[any]` を返す
`sdk.StartNamed(ctx, name, options, arguments...)` を使います。

### 開始オプション {#start-options}

`client.StartOptions` は、開始する実行の重複ポリシー、ワークフローのタイムアウト、メモ、検索属性も
設定します。各フィールドは設定した場合にのみ送信されるため、それ以外には Server の既定値が適用されます。

```go
handle, err := client.Start(ctx, sdk, ProcessOrder, client.StartOptions{
	WorkflowID:       "order-1042",
	TaskQueue:        "orders",
	DuplicatePolicy:  client.DuplicatePolicyUseExisting,
	ExecutionTimeout: 24 * time.Hour,
	RunTimeout:       time.Hour,
	Memo:             map[string]any{"source": "checkout"},
	SearchAttributes: map[string]any{"Region": "eu"},
}, OrderInput{OrderID: "1042"})
if err != nil {
	return err
}
if handle.StartOutcome == client.StartOutcomeReturnedExistingActive {
	// order-1042 already had an open run, and the handle selects it.
}
```

- `DuplicatePolicy` は、ワークフロー ID にすでに実行がある場合の動作を決めます。
  `client.DuplicatePolicyFail`（`fail`）は、フィールドが未設定の場合の Server の既定値で、
  `Code` が `instance_already_started`（HTTP 409）である `*client.Error` で開始を拒否します。
  `client.DuplicatePolicyUseExisting`（`use-existing`）は、代わりに開いている実行を返します。その実行は
  自身の入力、タイムアウト、メモ、検索属性を保持します。実行が閉じたワークフロー ID は、どちらのポリシーでも
  拒否されます。[重複ポリシー](../defining-workflows/starting-workflows.md#duplicate-policy)を参照してください。
- `ExecutionTimeout` は、continue-as-new の後継実行を含むすべての実行にわたって、ワークフロー実行全体を
  制限します。`RunTimeout` は実行を制限します。どちらも秒単位の整数の `time.Duration` で、
  1～3,153,600,000 秒です。[タイムアウト](../features/timeouts.md#workflow-timeouts)を参照してください。
- `Memo` は、実行とともに記録されるがインデックスされない `map[string]any` です。Server は無効なメモを
  `workflow_memo_validation_failed` で拒否します。[メモ](../features/memo.md)を参照してください。
- `SearchAttributes` は、実行とともにインデックスされる `map[string]any` で、
  [一覧フィルター](#list-workflows)で実行を見つけられます。Server は無効な値を `validation_failed` で
  拒否します。[検索属性](../features/search-attributes.md)を参照してください。
- `TimeoutCleanup` は、タイムアウトの最後の部分をワークフローのクリーンアップ用に確保します。1～86,400 の
  秒単位の整数で、設定した各タイムアウトより短くする必要があります。Server がこの時間を確保するには、
  実行タイムアウトまたは実行単位のタイムアウトが必要です。`timeout_cleanup` を広告する Server がない場合、
  開始は `Code` が `timeout_cleanup_unavailable` の `*client.Error` を返します。
  [期限をきっかけとするクリーンアップ](../features/timeouts.md#timeout-cleanup)を参照してください。

`Handle.StartOutcome` は、新しい実行では `client.StartOutcomeStartedNew`、`use-existing` が返した
開いている実行では `client.StartOutcomeReturnedExistingActive` です。`SelectRun` または
`SelectWorkflow` から得たハンドルでは空です。

Native Server が重複した開始を拒否すると、開いている実行に `StartRejected` イベントを記録します。
v1.19.0 以降、リプレイはこのイベントをスキップするため、実行はそのまま続行します。

### 実行を選択する {#select-a-run}

このプロセスで開始していない実行を扱うには、その実行を選択します。

```go
handle, err := client.SelectWorkflow[string](ctx, sdk, "order-1042")
if err != nil {
	return err
}
description, err := handle.Describe(ctx)
if err != nil {
	return err
}
if description.Status == dw.RunStatusWaiting {
	// the run is open and waiting
}
```

`client.SelectWorkflow` は、一回のリクエストでワークフローの現在の実行を解決します。不明なワークフローの
場合は、`Code` が `instance_not_found` の `*client.Error` を返します。ハンドルはその実行を保持し続けるため、
continue-as-new を追跡するには `SelectWorkflow` をもう一度呼び出します。
`client.SelectRun(sdk, workflowID, runID)` は、手元にある ID をリクエストなしで結び付けます。

`Handle.Describe` は、実行が閉じるのを待たずにそのステータスを読み取ります。`client.Description` には
`WorkflowID`、`RunID`、`WorkflowType`、`TaskQueue`、`Status`、`ClosedReason`、`Closed`、`CurrentRun`
があります。`Status` は `dw.RunStatus`（`RunStatusPending`、`RunStatusRunning`、`RunStatusWaiting`、
`RunStatusCompleted`、`RunStatusFailed`、`RunStatusCancelled`、`RunStatusTerminated`）で、
`ClosedReason` は `dw.ClosedReason`（`ClosedReasonCompleted`、`ClosedReasonContinued`、
`ClosedReasonFailed`、`ClosedReasonTimedOut`、`ClosedReasonCancelled`、`ClosedReasonTerminated`）です。
新しい Server は、このリリースで名前が定義されていない値を報告することがあります。
`description.Memo()` と `description.SearchAttributes()` は、ワークフローコードからの upsert を含む、
実行の現在のメモと検索属性を返します。

### ワークフローの一覧 {#list-workflows}

`sdk.ListWorkflows(ctx, options)` は、名前空間の実行を新しい順に 1 ページ分読み取ります。
`WorkflowType`、`Status`（`client.StatusBucketRunning`、`client.StatusBucketCompleted`、
`client.StatusBucketFailed`）、または可視性の `Query` で絞り込み、`PageSize` を 1 から 200 の範囲で
選択します（既定は 50）。次のページを読むにはページの `NextPageToken` を `client.ListOptions` に
渡し直します。すべてのページをたどるには `sdk.Workflows` を range で回します。

```go
for summary, err := range sdk.Workflows(ctx, client.ListOptions{Status: client.StatusBucketRunning}) {
	if err != nil {
		return err
	}
	handle, err := client.SelectRun[string](sdk, summary.WorkflowID, summary.RunID)
	if err != nil {
		return err
	}
	// use handle
}
```

`client.WorkflowSummary` には `WorkflowID`、`RunID`、`WorkflowType`、`BusinessKey`、`TaskQueue`、
`Status`、`StatusBucket`、`Closed`、`BuildID`、`StartedAt`、`ClosedAt` があります。
`sdk.ListRuns(ctx, workflowID, options)` と `sdk.Runs` は、continue-as-new した実行も含めて、一つの
ワークフローの実行を古い順に、または `NewestFirst` で新しい順に一覧します。Native Server 3.61.0 は、
Worker のビルドに固定された実行を含むことになる一覧ページ全体を、`Code` が
`unqualified_build_visibility` の `*client.Error` で拒否します
（[server#1791](https://github.com/durable-workflow/server/issues/1791)）。`ListRuns` はそのような
実行も一覧します。

### 失敗した実行を redrive する {#redrive}

`handle.Redrive` は、失敗した実行を同じワークフローの新しい実行で続けます。新しい実行は、失敗した実行の
完了済みのアクティビティの結果、タイマー、副作用、バージョンマーカーを再利用し、失敗したアクティビティを
もう一度実行します。

```go
next, receipt, err := handle.Redrive(ctx, client.RedriveOptions{RequestID: "after-fix-42"})
if err != nil {
	return err
}
result, err := next.Result(ctx) // receipt.ResumeStepSequence is the step that runs again
```

redrive には、クライアントと Worker の両方で SDK バージョン 1.5.0 以降が必要です。Server が redrive
するのは、ワークフローがアクティビティの失敗を、単独またはラップして返したことで失敗した実行です。
Server はワークフロー定義をリビジョンで比較するため、`worker.WorkflowRegistrationOptions.Revision` を
指定してワークフローを登録し、キューの Worker でそのリビジョンを維持してください。そうしないと、拒否の
`Code` は `workflow_definition_unavailable_or_changed` になります。任意の `RequestID`（最大 191 文字）を
指定すると、再試行が安全になります。同じ実行を同じリクエスト ID で redrive すると、既存の後継実行が
返ります。その他の拒否は、`Code` が理由を示す `*client.Error` です。

| `Code` | 意味 |
| --- | --- |
| `run_not_failed` | 実行が失敗していません。 |
| `service_redrive_history_not_qualified` | 実行が失敗する前に、更新を適用しました。 |
| `unrecorded_failure_boundary` | 実行が 1.5.0 より古い Worker で失敗したため、失敗したステップが記録されていません。 |

### 実行を修復する {#repair}

`handle.Repair` は、選択した開いている実行の進行が、失われたタスク、期限切れのタスク、期限切れのリースが
保持しているタスク、またはリプレイでブロックされたタスクに依存している場合に、その実行を復旧するよう
Server に依頼します。ワークフロータスクのリプレイが失敗した実行に対して、修正した Worker をデプロイした後に
使います。

```go
receipt, err := handle.Repair(ctx)
if err != nil {
	return err
}
if receipt.Outcome == client.RepairNotNeeded {
	// The run already had the task it needed.
}
```

レシートには `CommandID` と、`client.RepairDispatched` または `client.RepairNotNeeded` の `Outcome` が
含まれます。すでに閉じた実行は `Code` が `run_not_active` の `*client.Error` で拒否され、現在の実行では
なくなった実行は `historical_run_command_rejected` で拒否されます。
[修復](../failures-and-recovery.md#repair)を参照してください。

### 実行の履歴を読み取る {#run-history}

バージョン 1.21.0 から、`handle.HistoryEvents` は選択した実行の記録済みイベントをすべて
返し、ページを順に読み取ります。

```go
for event, err := range handle.HistoryEvents(ctx, client.HistoryOptions{PageSize: 200}) {
	if err != nil {
		return err
	}
	fmt.Println(event.Sequence, event.EventType, event.FailureType)
}
```

`handle.History(ctx, options)` は 1 ページを読み取ります。次のページを取得するには、その
`NextPageToken` を `client.HistoryOptions` に指定して渡します。`PageSize` は 1 から 1,000 で、
既定は 100 です。`client.HistoryEvent` には `Sequence`、`EventType`、`Timestamp`、
そのイベントを発生させた `Principal`、生の JSON の `Payload` があり、ワークフローと
アクティビティの値はエンコードされたままです。アクティビティの試行が失敗、再試行、
タイムアウトした場合は、`FailureType` が失敗を、`TimeoutKind` がタイムアウトの種類を示します。

反復は、実行が開いている間でも、その時点までに記録された最後のイベントで終了します。
履歴が保持期間により削除された実行にはイベントがなく、`History` は `Complete` に false を
返します。実行をリプレイするには、代わりにエクスポートしてください。
[リプレイ](#replay)を参照してください。

### Server を検出する {#discover-the-server}

バージョン 1.21.0 から、`sdk.ClusterInfo` は Server のバージョン、プロトコルバージョン、
機能と、クライアントの名前空間が存在するかどうかを読み取ります。

```go
info, err := sdk.ClusterInfo(ctx)
if err != nil {
	return err
}
if !info.Namespace.Exists {
	return fmt.Errorf("Server %s has no namespace %s", info.Version, info.Namespace.Name)
}
if info.HasCapability("message_streams") {
	// This Server accepts message stream appends.
}
```

機能には真偽値のものもあれば、オブジェクトやリストのものもあるため、`info.Capabilities` は
それぞれを生の JSON として保持します。`HasCapability` は、`true` と
`"supported": true` を持つオブジェクトに対して true を返します。`info.Raw` は応答全体を
保持します。

### 名前空間を管理する {#namespaces}

バージョン 1.21.0 から、`admin` の認証情報を持つクライアントは、自身の `Config` が指定する
名前空間にかかわらず、名前空間を作成、変更、削除できます。

```go
_, err := sdk.CreateNamespace(ctx, "billing", client.CreateNamespaceOptions{
	Description:           "Invoices and refunds",
	RetentionDays:         14,
	MaxWorkflowRunTimeout: 24 * time.Hour,
})
if err != nil {
	return err
}

noMaximum := time.Duration(0)
namespace, err := sdk.UpdateNamespace(ctx, "billing", client.NamespaceUpdate{
	RetentionDays:         30,
	MaxWorkflowRunTimeout: &noMaximum,
})
```

| メソッド | 内容 |
| --- | --- |
| `ListNamespaces`、`DescribeNamespace` | 設定を読み取ります。`operator` の認証情報で十分です。 |
| `CreateNamespace` | 名前空間を作成します。`RetentionDays` がゼロの場合は 30 になります。 |
| `UpdateNamespace` | 指定した設定を変更し、ほかはそのまま残します。ゼロの期間へのポインターを指定すると、アクティビティのタイムアウトは Server の既定値に戻り、ワークフローのタイムアウト上限は解除されます。 |
| `SetNamespaceExternalStorage` | [外部ペイロードストレージ](../features/external-payload-storage.md)のポリシーを置き換えます。Native Server は `local` ドライバーを受け付けます。 |
| `DeleteNamespace` | 名前空間を、そのワークフロー、履歴、スケジュール、保存済みペイロードとともに削除し、件数を返します。元に戻すことはできません。 |

拒否は `*client.Error` で返り、その `Code` は、たとえば `namespace_already_exists`、
`namespace_not_found`、`invalid_namespace_definition` です。これらのメソッドは再試行しません。
[名前空間の契約](./namespace-auth-workers.md#namespace-contract)を参照してください。

### スケジュール {#schedules}

`sdk.CreateSchedule` は、`Spec` の cron または間隔の各時刻にワークフローを開始する
スケジュールを作成します。`ScheduleAction` はワークフロー、そのタスクキュー、入力を指定します。
型付き参照には `client.ScheduleWorkflow`、ほかの場所で定義されたワークフローには
`client.ScheduleNamedWorkflow` で作成します。

```go
action, err := client.ScheduleWorkflow(nightlyReport, "reports", ReportInput{Region: "eu"})
if err != nil {
	return err
}
schedule, err := sdk.CreateSchedule(ctx, client.ScheduleOptions{
	ID:            "nightly-report",
	Spec:          client.ScheduleSpec{CronExpressions: []string{"0 3 * * *"}, Timezone: "Europe/Budapest"},
	Action:        action,
	OverlapPolicy: client.ScheduleOverlapSkip,
})
```

`sdk.Schedule(id)` は、リクエストを送らずに既存のスケジュールを束縛します。
ハンドルでは次の操作ができます。

- `Describe` で説明を取得し、`Update` で変更し、`Delete` で削除する
- `Pause` で一時停止し、`Resume` で再開する
- `Trigger` で今すぐ起動する、または `Backfill` で過去の期間の起動を補う
- スケジュールより長く残る監査履歴 `History` をページ単位で読む

`sdk.ListSchedules` は、名前空間のスケジュールを状態、ワークフロー型、または可視性クエリで
絞り込んでページ単位で返します。間隔、ジッター、タイムアウトは整数秒です。スケジュールが
開始した実行の中では、`workflow.ScheduleOriginOf(ctx)` がスケジュール ID、発生時刻、
起動番号を返します。スケジュールには SDK バージョン 1.10.0 以降が必要です。
それより前の Worker は、スケジュールが開始した実行をリプレイできませんでした。

### バージョン使用状況 {#version-usage}

`sdk.WorkflowVersionUsage` は、あるワークフロー型の実行のうち、一つの変更箇所について提案した最小バージョン
より低いバージョンを記録した実行を報告します。`workflow.Patched` のチェックなど、変更箇所の古い分岐を
いつ削除できるかを判断するために使います。

```go
page, err := sdk.WorkflowVersionUsage(ctx, client.VersionUsageOptions{
	WorkflowType: "orders.approval",
	ChangeID:     "pricing",
	MinVersion:   1,
})
if err != nil {
	return err
}
// page.Counts.Legacy and page.Counts.Unknown runs may still need the old branch.
```

各 `client.VersionUsageRun` は、`legacy`（最小バージョン未満）、`current`、または `UnknownReason`
（`marker_absent`、`history_unavailable`、`history_invalid`）を持つ `unknown` のいずれかです。unknown の
実行は、まだ古い分岐を必要とする可能性がある実行として扱ってください。`State` で絞り込み、`PageSize` を
1 から 200 の範囲で選択し（既定は 50）、次のページを読むには `NextPageToken` を渡し直します。この報告は
ライブな読み取りです。`workflow_version_usage` を広告する Server（Native 3.12.0 以降）と、operator または
admin のトークンが必要です。それ以外の場合、呼び出しは `Code` が `workflow_version_usage_unavailable` の
`*client.Error` を返します。

## シグナル {#signals}

Server がシグナルを受け付けるように、`worker.RegisterSignal` でワークフローにシグナルを宣言し、
クライアントから送信します。

```go
err := client.Signal(ctx, handle, Approve, Approval{Approved: true})
```

ワークフローコードでは、`workflow.AwaitSignal` が次の入力を直接返します。`AwaitCondition` の
待機のために登録したシグナルハンドラーは、ワークフローの値を使って同期的に実行され、永続的な操作は
発行できません。

結果が不確かな場合でもシグナルを安全に再試行できるようにするには、リクエストキーを付けます。
`client.SignalWithRequestID(ctx, handle, ref, input, requestID)` は `CommandID` を持つ
`client.SignalReceipt` を返し、同じキーを持つ以前の送信のレシートを Server が返した場合は
`Retained` が true になります。Server がコマンドのリクエストキーを保持している必要があります。
`sdk.SupportsCommandRequestKeys(ctx)` でこれを確認でき、保持していない場合、呼び出しは `Code` が
`command_request_keys_unavailable` の `*client.Error` を返します。

再試行が別のプロセスで行われる可能性がある場合は、シグナルを一度だけ準備して保存します。

```go
prepared, err := client.PrepareSignal(handle, Approve, Approval{Approved: true}, "approve-1042")
if err != nil {
	return err
}
saved, err := json.Marshal(prepared) // store this before the first Submit
if err != nil {
	return err
}

var restored client.PreparedSignal
if err := json.Unmarshal(saved, &restored); err != nil {
	return err
}
receipt, err := restored.Submit(ctx, sdk)
```

保存される値には、宛先、リクエストキー、エンコード済みの入力が含まれ、認証情報は含まれません。
`Submit` は、クライアントの現在のトークンを使って、元の Server と名前空間に送信します。
[ペイロード保護](#payload-protection)を使う場合、キー付きのシグナルは準備しておく必要があります。
すべての再試行で元の暗号文を送るように、`SignalWithRequestID` は `client.ErrPreparedCommandRequired`
を返します。

シグナルは、ワークフローがそれを待機する前に届くことがあります。たとえば `Start` の直後や、ワークフローが
タイマーやアクティビティの途中にいる間です。Server はそのシグナルを保持し、その名前に対する次の
`AwaitSignal` または `AwaitCondition` の待機がそれを受け取ります。

### Signal-with-start {#signal-with-start}

`client.SignalWithStart` は、ワークフローを開始するかその開いている実行を再利用し、その実行に一つの
シグナルを記録します。これらを一つの Server トランザクションで行います。

```go
handle, receipt, err := client.SignalWithStart(ctx, sdk, ProcessOrder,
	client.SignalWithStartOptions{
		StartOptions: client.StartOptions{WorkflowID: "order-1042", TaskQueue: "orders"},
	},
	OrderInput{OrderID: "1042"}, Approve, Approval{Approved: true})
```

`receipt.StartOutcome` は `client.StartOutcomeStartedNew` または
`client.StartOutcomeReturnedExistingActive` で、ハンドルはシグナルを受け取った実行を選択します。
埋め込まれた `StartOptions` は、`client.Start` と同じ[開始オプション](#start-options)を受け取ります。
タイムアウト、メモ、検索属性は、この呼び出しが開始する実行にのみ適用され、再利用される実行は自身のものを
保持します。`StartOptions.DuplicatePolicy` を設定すると空の `OpenRunPolicy` を補い、両方を設定する場合は
一致している必要があります。`OpenRunPolicy: client.OpenRunFail` は、開いている実行を `instance_already_started` で拒否します。
閉じた実行は `run_not_active` で拒否されます。ただし `ClosedRunPolicy` が `client.ClosedRunStartNew`
の場合は新しい実行を開始し、閉じた実行を `receipt.ClosedRunID` で報告します。再試行を安全にするには
`RequestID` を設定します。同じキーでの再試行は、`Retained` が設定された元のレシートを返します。
`signal_with_start` を広告する Server が必要です。[1 回の呼び出しで開始してシグナルを送る](../features/signals.md#signal-with-start)を参照してください。

### 別のワークフローへのシグナル {#signal-another-workflow}

`workflow.SignalExternalWorkflow` は、ワークフローコードから名前空間内の別のワークフローへシグナルを
送ります。Server はリクエストとその結果を送信側の履歴に記録し、リプレイは再送せずに記録済みの結果を
返します。

```go
err := workflow.SignalExternalWorkflow(ctx, "order-1042", "", Approve, Approval{Approved: true})
var failed *workflow.ExternalSignalError
if errors.As(err, &failed) {
	// failed.Outcome is target_not_found, target_closed or rejected,
	// and failed.Reason says why, for example run_not_active.
}
```

実行 ID が空の場合は、対象の現在の実行にシグナルを送ります。対象、実行、シグナル名、入力のいずれかが
変わると、`recorded_command_detail_mismatch` でリプレイが失敗します。Worker は、Server が
`signal_external_workflow` を広告している場合にだけコマンドを送信し、ペイロード保護を使う場合は
コマンドを拒否します。並列ブランチ、ハンドラー、条件の述語からは呼び出せません。

## サービス操作 {#service-operations}

バージョン 1.15.0 から、`workflow.CallServiceOperation` はサービスカタログ（Nexus）の操作を
呼び出します。これは、名前空間が公開するエンドポイント、サービス、操作の組です。操作の公開方法は
[名前空間をまたぐサービス呼び出し](./service-operations.md)を参照してください。この呼び出しは永続的な
ワークフローコマンドです。Server は対象の名前空間で操作のハンドラーを実行し、ハンドラーはそこで
ワークフローの開始、シグナル送信、更新、クエリ、またはアクティビティのスケジュールを行います。
呼び出し元の履歴には `ServiceCallStarted` が記録され、続いて `ServiceCallCompleted`、
`ServiceCallFailed`、`ServiceCallCancelled` のいずれかが記録されます。リプレイは再度呼び出さずに
記録済みの結果を返します。呼び出しの途中で停止した Worker を引き継いだ Worker でも同じです。

```go
CreateInvoice := dw.ServiceOperation[Order, Invoice]("pay", "invoices", "create")

result, err := workflow.CallServiceOperation(ctx, CreateInvoice, Order{ID: "o-1"},
	workflow.ServiceOperationOptions{Namespace: "billing"})
var failed *workflow.ServiceOperationError
if errors.As(err, &failed) {
	// failed.Type is the stable failure type, such as unknown_target,
	// invocable_carrier_unavailable, ServiceCallTimedOut or the target's
	// own exception type. failed.Cancelled reports ServiceCallCancelled.
}
// result.Value is the invoice, and result.ServiceCallID the durable call ID.
```

リクエストは一つの入力構造体です。`Namespace` が空の場合は、ワークフロー自身の名前空間を呼び出します。
呼び出しは既定で結果を待ちます。`WaitFor: workflow.ServiceOperationWaitAccepted` は呼び出しが
受け付けられた時点で、`Completed` が false で値のない状態で返り、呼び出しのその後の結果は
ワークフローに届きません。`TargetWorkflowID` は、シグナル、更新、クエリの操作のバインディングが
ワークフローを指定していない場合に、その操作の宛先となるワークフローを指定します。
`IdempotencyKey`、`TaskQueue`、`start_workflow` 操作の開始オプション、呼び出しの `Metadata` は
任意です。呼び出しの期限は、カタログにある操作の `deadline_policy` です。シグナル操作は値なしで
完了し、それは `dw.Unit` で受け取ります。

`workflow.PrepareServiceOperation` は、`Get` で呼び出しを行う Future を返します。`workflow.All` と
`workflow.Select` はこれを受け付けません。Server はサービス呼び出しを順次実行されるルートの操作と
してのみ実行するため、キャンセルスコープ、並列ブランチ、ハンドラー、条件の述語の中では呼び出せません。

呼び出しを待機している間にワークフローのキャンセルが要求されると、Server は呼び出しが開始した
ワークフローにキャンセルを求めます。そのワークフローが閉じると、呼び出しは
`*workflow.CancellationError` を返します。これには、`cancellation_policy` がキャンセルを許可して
伝播する `start_workflow` 操作が必要です。

この呼び出しには Native Server 3.64.0 以降が必要です。このバージョンは、対応するワークフロータスク
コマンドに `start_service_operation` を含めます。それより前の Server では、呼び出しは
`*workflow.ServiceOperationsUnavailableError` を返し、Worker は何も送信せずにタスクを失敗させます。
[ペイロード保護](#payload-protection)を使う Worker は、リクエストがプレーンな Avro として名前空間を
またぐため、呼び出しを拒否します。エンドポイント、サービス、操作、リクエスト、対象名前空間、
`WaitFor` のいずれかが変わると、`recorded_command_detail_mismatch` でリプレイが失敗します。

## クエリ {#queries}

Go のクエリには Native Server 3.30.0 以降が必要です。ワーカーはクエリタスクとともに送信されるリプレイクロックを使います。CLI 2.16.0 以降の開発サーバーはこれを送信します。CLI 2.15.0 以前の開発サーバーで Go のクエリを実行すると、HTTP 409 (`query_rejected`) が返ります。

`worker.RegisterQuery` でクエリハンドラーを登録し、`client.Query` で呼び出します。

```go
status, err := client.Query(ctx, handle, Status, dw.Unit{})
```

Worker はハンドラーを呼び出す前に実行の履歴をリプレイします。ハンドラーの
`workflow.ReadOnlyContext` は、`Now()` でその履歴の時刻を返します。このコンテキストは、
その時点の履歴で `workflow.WithValue` によって設定されたワークフロースコープの値も持つため、
ワークフローがメモリ上に保持する状態をクエリから読むことができます。

## 更新 {#updates}

更新ハンドラーは記録済みの永続的な待機の時点で実行され、ワークフローの時刻と値を引き継ぎ、
型付きの結果を返します。永続的な操作は発行できません。ハンドラーがエラーを返した場合は何も
記録されず、次のリプレイでメモリ上の変更は破棄されます。この例では、ワークフローが
`workflow.WithValue` を使って `noteKey{}` に `*string` を格納しています。

```go
type noteKey struct{}

err := worker.RegisterUpdate(&registry, ProcessOrder, SetNote,
	func(ctx workflow.Context, input Note) (string, error) {
		*ctx.Value(noteKey{}).(*string) = input.Text
		return "saved", nil
	})
```

```go
update, err := client.StartUpdate(ctx, handle, SetNote, Note{Text: "gift wrap"}, client.UpdateOptions{})
if err != nil {
	return err
}
result, err := update.Result(ctx)
```

`StartUpdate` は受け付けを待ち、`*client.UpdateHandle` を返します。ハンドルは `UpdateID` と、
再試行をまたいで送信を識別する `RequestID` を持ちます。`RequestID` を自分で選ぶには
`UpdateOptions.RequestID` を設定します。`Result` は再送信せずに結果を読み取ります。
実行が continue-as-new した後も読み取れます。

`client.PrepareUpdate(handle, ref, input, options)` は `client.PreparedUpdate[Out]` を返します。
準備済みのシグナルと同じように、JSON として保存して後で `Submit` できます。ペイロード保護を使う場合、
更新は準備しておく必要があり、`StartUpdate` は `client.ErrPreparedCommandRequired` を返します。

リクエストが失敗した場合、`*client.UpdateRequestError` は `RequestID` を保持するため、
同じ送信を再試行できます。失敗した更新は、`FailureID` と `FailureMessage` を持つ
`*client.UpdateFailedError` を返します。ワークフローに配信されなかった更新は、履歴に記録された
`UpdateID`、`Reason`（`update_validator_rejected`、`unknown_update`、`run_not_active` など）、
バリデーターの `Message`、および `ValidationErrors` を持つ `*client.UpdateRejectedError` を返します。
このエラーは `*client.UpdateRequestError` の内側にあり、`*client.Error` をラップするため、それらに
マッチするコードはそのまま動作します。Worker が新しい更新の入力をデコードできない場合は、
ハンドラーを呼び出す前に `update_argument_decode_failed` でその更新を失敗させ、実行は継続します。

更新を受理する前に拒否するには、そのハンドラーと並べてバリデーターを登録します。

```go
err := worker.RegisterUpdateValidator(&registry, ProcessOrder, SetNote,
	func(ctx workflow.ReadOnlyContext, input Note) error {
		if input.Text == "" {
			return errors.New("note text is required")
		}
		return nil
	})
```

バリデーターは、リプレイされた時計とワークフローの値を持つ `workflow.ReadOnlyContext` を受け取ります。
Server は、バリデーターが nil を返した後にだけ更新を受理します。エラーを返すと更新は拒否され、
ハンドラーは実行されません。Server が更新検証タスクを広告していない場合、バリデーターを持つ Worker は
`update_validation_tasks_unavailable` で登録を拒否します。検証は一度に一つずつ実行します。

バージョン 1.6.0 以降では、アクティビティまたはタイマーの `workflow.Parallel`、`workflow.All`、
`workflow.Select` グループが待機している間にも更新が到着できます。ハンドラーはグループの位置で実行され、
グループが返る前のワークフローの状態を参照します。リプレイでは、そのような更新をそれぞれグループの位置で
記録された順に適用するため、後の更新は前の更新の結果を参照します。

## キャンセル {#cancellation}

選択した実行の協調キャンセルをクライアントから要求します。

```go
receipt, err := handle.RequestCancellation(ctx, client.CancellationOptions{
	Reason:         "customer cancelled",
	CleanupTimeout: 5 * time.Minute,
})
```

レシートには `RequestID`、`RequestedAt`、`CleanupDeadline` と、要求が繰り返された場合の
`Duplicate` フラグが含まれます。ワークフローを実行する Worker は、Native Server 3.42.0 以降で
協調キャンセルを有効にします。この Server は `workflow_cancellation_turn_release` を広告します。
アクティビティも実行する Worker には、`activity_cancellation_acknowledgement` も必要です。
ワークフローコードでは、アクティビティ、子ワークフロー、条件、タイマー、シグナルに対する
永続的な待機が `*workflow.CancellationError` を返します。クリーンアップを実行してから、そのエラーを
返してください。`CancellationError` は `RequestID`、`Reason`、`RequestedAt`、`CleanupDeadline` を
持ちます。アクティビティは `worker.ErrActivityCancelled` を通じてキャンセルを検知します。

バージョン 1.5.0 以降では、`workflow.Parallel`、`workflow.All`、`workflow.Select` もキャンセルを
受け取ります。アクティビティまたはタイマーのグループが待機している間に要求が届くと、Server はその要求の
もとで開いているすべてのメンバーをキャンセルし、グループは `*workflow.CancellationError` を返します。

```go
_, err := workflow.Parallel(ctx, reserveStock, chargeCard)
var cancelled *workflow.CancellationError
if errors.As(err, &cancelled) {
	if _, cleanupErr := workflow.CallActivity(ctx, ReleaseHold, input); cleanupErr != nil {
		return "", cleanupErr
	}
	return "", err
}
```

要求より前に完了したグループはその結果を返し、キャンセルは次の待機に届きます。条件待機のグループは
キャンセルを受け取れず、Server はそこへのキャンセルの配信を拒否します。

ワークフローのキャンセル時に、ワークフローが待機しているアクティビティや子ワークフローをどうするかを
選択します。

| ポリシー | アクティビティ（`ActivityOptions.CancellationPolicy`） | 子ワークフロー（`ChildWorkflowOptions.CancellationPolicy`） |
| --- | --- | --- |
| 停止を依頼してすぐに続行する | `workflow.ActivityCancellationTryCancel` | `workflow.ChildCancellationTryCancel` |
| 停止するまで待つ | `workflow.ActivityCancellationWaitForStop` | `workflow.ChildCancellationWaitForCompletion` |
| 実行したままにする | `workflow.ActivityCancellationAbandon`（有限の `ScheduleToCloseTimeout` が必要） | `workflow.ChildCancellationAbandon` |

アクティビティのポリシーが空の場合は Server の既定を使います。子ワークフローのポリシーが空の場合は、
`CallChildWorkflow` と同じく子ワークフローを実行したままにします。

`ChildWorkflowOptions.ParentClosePolicy` は、親の実行が閉じたときにまだ開いている子をどうするかを、
親の閉じ方にかかわらず決めます。既定の `workflow.ParentCloseAbandon` は子を実行したままにします。
`workflow.ParentCloseRequestCancellation` は、親のキャンセル要求とクリーンアップ期限のもとで、
子に協調キャンセルを依頼します。`workflow.ParentCloseRequestCancel` は子を直ちにキャンセルし、
`workflow.ParentCloseTerminate` は子を終了します。Server は、その結果の後に親の履歴へ
`ParentClosePolicyApplied` を記録します。

```go
result, err := workflow.CallChildWorkflowWithOptions(ctx, ProcessOrder, OrderInput{OrderID: "1042"},
	workflow.ChildWorkflowOptions{CancellationPolicy: workflow.ChildCancellationWaitForCompletion})
```

### キャンセルスコープ {#cancellation-scopes}

`workflow.WithCancellationScope` は、実行をキャンセルせずにキャンセルできるスコープで、ワークフローの
一部を実行します。本体で開始したアクティビティ、タイマー、子ワークフローは、スコープのメンバーです。
スコープがキャンセルされると、Server は開いているメンバーを停止し、本体の待機は `ScopeID` が設定された
`*workflow.CancellationError` を返します。ワークフローはスコープの後も続行します。

```go
err := workflow.WithCancellationScope(ctx, workflow.CancellationScopeOptions{}, func(ctx workflow.Context, scope *workflow.CancellationScope) error {
	_, err := workflow.CallChildWorkflowWithOptions(ctx, review, doc,
		workflow.ChildWorkflowOptions{CancellationPolicy: workflow.ChildCancellationTryCancel})
	return err
})
var cancelled *workflow.CancellationError
if errors.As(err, &cancelled) && cancelled.ScopeID != "" {
	return workflow.CallActivity(ctx, publishDraft, doc) // the run goes on
}
```

- `scope.Cancel(ctx, workflow.ScopeCancelOptions{Reason: "..."})` は、本体からキャンセルを要求します。
  更新ハンドラーは、`workflow.CurrentCancellationScope(ctx).Cancel` で、ワークフローが待機している
  スコープをキャンセルできます。キャンセルはスコープの次の待機に届きます。開いているアクティビティ、
  タイマー、子ワークフロー、または本体が次に開始するものです。`CleanupTimeout` はクリーンアップの
  時間枠を、1 秒から 1 時間までの秒単位で設定します。既定は 30 秒です。
- スコープはネストできます。スコープをキャンセルすると、シールドされていない内側のスコープもキャンセル
  されます。`CancellationScopeOptions{Shielded: true}` で開いたスコープは、親や実行と一緒には
  キャンセルされないため、そのメンバーは完了まで実行されます。
- 実行のキャンセルは、シールドされていないスコープにはスコープのキャンセルとして届きます。その後、
  `ScopeID` が空である実行自体の `*workflow.CancellationError` が、すべてのスコープの外にある次の
  待機に届きます。そのエラーを返すと、実行はキャンセルとして閉じます。Server 3.75.0 では、
  要求後も実行のキャンセルが届くまではスコープを開けます。これには Go 1.21.3 以降が必要です。その後は、
  またそれより前の Server では要求の直後から、新しいスコープは開かず、`WithCancellationScope` は理由
  `cancellation_scope_run_not_active` を返します。
- スコープのメンバーは一度に一つずつ実行されます。`workflow.Parallel`、
  `workflow.All`、`workflow.Select` は、
  スコープ内では拒否されます。子ワークフローには任意の
  キャンセルポリシーを指定できます。
- バージョン 1.17.0 以降では、Server が `cancellation_scopes.activity_cancellation_policies` に
  `abandon` を挙げている場合（Native 3.67.0 以降）、スコープ内のアクティビティで
  `ActivityCancellationAbandon` を使えます。スコープをキャンセルしても、アクティビティは
  `ScheduleToCloseTimeout` まで実行を続けます。アクティビティを待機すると、その待機にキャンセルが届く前に
  履歴が結果を記録していればその結果を、そうでなければスコープの `*workflow.CancellationError` を返します。
  後から届いた結果は記録されますが、待機が返した値は変わりません。アクティビティの実行中に実行が完了すると、
  Server は実行の他の開いている作業とともにそのアクティビティをキャンセルします。古い Server では、
  アクティビティは理由 `cancellation_scope_activity_abandon_not_supported` で拒否されます。
- バージョン 1.14.0 以降では、Server が `signal_wait` と `condition_wait`
  をスコープのメンバーとして挙げている場合（Native 3.63.0 以降）、`workflow.AwaitSignal`、
  `workflow.AwaitCondition`、および準備済みのシグナルと条件の Future がスコープに参加します。
  スコープをキャンセルすると、開いている待機とそのタイムアウトがキャンセルされ、待機はスコープの
  `*workflow.CancellationError` を返します。先に戻った待機は結果を保持し、
  キャンセル後に届いたシグナルは、同じ名前の次の `AwaitSignal` のためにバッファーされます。古い
  Server では、スコープ内で開こうとする待機は拒否されます。
- スコープのキャンセルが配信された後は、そのスコープで新しいステップは開始されません。バージョン 1.22.0 以降では、それ以降のステップはすぐに同じ `*workflow.CancellationError` を返します。クリーンアップは、スコープの後か、`Shielded` を設定したスコープの中で行ってください。
- バージョン 1.22.0 以降では、拒否されたステップはワークフロー内のエラーにはなりません。ワークフロータスクが `*workflow.CancellationScopeError` で失敗し、Worker がそれをログに出力し、Server がタスクを再試行します。その後、ステップを実行できる Worker が実行を続けます。それより前のバージョンでは、ワークフローがエラーを受け取り、サガが補償を実行していました。

スコープには、`cancellation_scopes` のバージョン 1 を広告する Server（Native 3.58.0
以降）と、協調ワークフローキャンセルをネゴシエートした Worker が必要です。古い Server では、
スコープを開く操作は理由 `cancellation_scope_execution_not_supported` で拒否されます。記録されたスコープの履歴は `worker.ReplayExport` で
リプレイできます。`workflowtest` v1.6.0 以降は Native 3.58.0 を実行するため、スコープも実行できます。すべての SDK に共通する動作は
[キャンセルスコープ](/docs/features/cancel-and-terminate#cancellation-scopes)を参照してください。

クリーンアップなしで実行を直ちに止めるには、実行をキャンセルするか終了します。

```go
receipt, err := handle.Cancel(ctx, client.CancelOptions{Reason: "customer withdrew the order"})
// or: receipt, err := handle.Terminate(ctx, client.TerminationOptions{Reason: "duplicate order"})
```

`Cancel` は実行をステータス `cancelled` で、`Terminate` はステータス `terminated` で閉じます。どちらも
ワークフローのクリーンアップコードは実行しません。`receipt.CommandID` は Server のコマンドを識別します。
理由は省略可能で、最大 1000 文字です。すでに閉じた実行は `Code` が `run_not_active` の
`*client.Error` で拒否され、現在の実行ではなくなった実行は `historical_run_command_rejected` で拒否されます。
[キャンセルと強制終了](../features/cancel-and-terminate.md)を参照してください。

`client.StartOptions.TimeoutCleanup` を指定して開始した実行が作業期限に達すると、その待機は `Cause` が
`workflow.CancellationTimeout` の `*workflow.CancellationError` を返します。その他のキャンセルは
`workflow.CancellationRequested` を報告します。
[期限をきっかけとするクリーンアップ](../features/timeouts.md#timeout-cleanup)を参照してください。

## ワークフローストリーム {#workflow-streams}

ワークフローストリームは、Server が保持する、名前付きで実行スコープの出力ログです。バージョン 1.11.0 以降、
ワークフローコードがストリームに出力し、クライアントがそれを読み取ります。
[ワークフローストリーム](/docs/polyglot/workflow-streams/)では、すべての SDK に共通のモデルを説明しています。

```go
// In the workflow:
if err := workflow.AppendStream(ctx, "progress", workflow.StreamItem{Payload: map[string]any{"percent": int64(50)}}); err != nil {
	return "", err
}
if err := workflow.CloseStream(ctx, "progress", 0); err != nil {
	return "", err
}
```

最初の追加でストリームが開きます。各出力は `SideEffect` と同様にワークフロータスクとともに記録され、
リプレイでは再び出力されません。項目の冪等性キーはタスクのコマンド識別情報と出力の位置から導出されるため、
再試行されたタスクでもオフセットは変わりません。出力は待機せず、`ctx.Now()` も進めません。
`workflow.AppendStreamWithOptions` は保留数の上限を設定し、`workflow.FailStream` は読み取り側に見える理由とともに
ストリームを終了します。閉じたストリームは保持期間の間残ります。0 は Server の既定である 1 時間を意味し、
最長は 30 日です。

出力するには、`workflow_stream_directives` を広告する Server、つまり Native Server 3.62.0 以降が必要です。
それより前の Server は出力を破棄していたため、そのような Server では Worker が
`workflow_stream_directives_unavailable` でワークフロータスクを失敗させます。

クライアント側では、`sdk.WorkflowStream(workflowID, runID, name)` がリクエストを送らずにハンドルを返し、
`sdk.ListWorkflowStreams` が実行のストリームを一覧します。

```go
progress, err := sdk.WorkflowStream(handle.WorkflowID, handle.RunID, "progress")
if err != nil {
	return err
}
page, err := progress.Read(ctx, offset, client.WorkflowStreamReadOptions{Wait: 30 * time.Second})
if err != nil {
	return err
}
for _, item := range page.Items {
	var update map[string]any
	if err := item.Decode(&update); err != nil {
		return err
	}
	// apply the update
}
offset = page.NextOffset // store it once the page's effects are durable
```

`Read` は包含的なオフセットから項目を返し、`Wait` を指定すると、新しい項目を最大 60 秒ロングポーリングで
待ちます。`ctx` をキャンセルするとポーリングもキャンセルされます。`page.Terminal` は、ストリームが終了し、
読み取りがその末尾に達したことを示します。ハンドルは、ストリームの `Describe`、`Append`、`Close`、`Fail` も
行えます。クライアントからの追加は外部の生成側なので、項目には安定した冪等性キーを指定してください。
そうすれば、再試行された追加でも最初のオフセットが保たれます。項目の `PayloadReference` は外部参照で、
SDK は開かずにそのまま渡します。

## メッセージストリーム {#message-streams}

メッセージストリームは、ワークフローインスタンス上の順序付きの受信箱です。生成側は `client.AppendMessage`
で追加し、ワークフローコードは `workflow.ReceiveMessages` または `workflow.ReceiveMessage` で受信します。
型付きの `dw.MessageStream` 参照は、両側に対してストリームとその入力型を示します。

```go
var OrderEvents = dw.MessageStream[OrderEvent]("order-events")

// Producer: the message ID is the producer's key for the message.
appended, err := client.AppendMessage(ctx, handle, OrderEvents, "order-event:77", OrderEvent{SKU: "sku-1"})

// Workflow code: wait for the first message, then take up to 10.
messages, err := workflow.ReceiveMessages(ctx, OrderEvents, 10)
```

各 `workflow.Message` には `StreamName`、`MessageID`、`Position`、型付きの `Input` があります。受信は、
ワークフローがまだ受信していないメッセージがストリームに届くまで待ち、その後バッチサイズ（1～100）まで
の件数を位置順に返します。`client.MessageAppend` には `RunID`、`Position`、`CursorPosition` と、同じ
入力で繰り返されたメッセージ ID を示す `Duplicate` フラグがあります。continue-as-new は、各ストリームの
位置と、実行が受信しなかったメッセージを引き継ぎます。受信には `message_streams` を広告する Server
（Native 3.71.0 以降）が必要です。それがない場合、またはペイロードの `Protector` を持つ Worker では、受信は
ワークフロータスクを `message_streams_unavailable` で失敗させます。Server はメッセージの入力を保護せずに
ワークフローコードへ渡すため、`Protector` を持つクライアントは追加を拒否します。
[メッセージストリーム](../features/message-streams.md)を参照してください。

## Saga 補償 {#saga-compensation}

`workflow.Saga` は、後のステップが失敗したときに完了済みのステップを元に戻します。前進処理のステップが
成功した後に、その補償を登録します。`Compensate` は登録と逆の順序で補償を実行し、ワークフローが
返すべきエラーを返します。

```go
saga := workflow.NewSaga(workflow.SagaOptions{})
if _, err := workflow.CallActivity(ctx, BookFlight, trip); err != nil {
	return "", saga.Compensate(ctx, err)
}
saga.AddCompensation("cancel-flight", func(ctx workflow.Context) error {
	_, err := workflow.CallActivity(ctx, CancelFlight, trip)
	return err
})
if _, err := workflow.CallActivity(ctx, ChargeCard, trip); err != nil {
	return "", saga.Compensate(ctx, err)
}
```

補償は通常のワークフローコードなので、Saga は独自の履歴を記録せず、手書きのクリーンアップと同じように
リプレイされます。すべての補償が成功すると、`Compensate` は起点の失敗をそのまま返します。補償が
一つ失敗すると、そこで停止して `*workflow.SagaCompensationError` を返します。
`SagaOptions.ContinueOnError` を設定すると、残りの補償も実行してすべての失敗を報告します。エラーの
`Failures` には、各補償の `Name`、`RegistrationOrder`（1 から）、`Err` が含まれます。このエラーは
起点の失敗にアンラップされるため、実行はその失敗の `*dw.ApplicationError` の型とメッセージで失敗します。
補償は一度に一つずつ実行されます。

補償は協調キャンセルの後にも実行できます。`*workflow.CancellationError` を `Compensate` に渡して
ください。その後の待機は通常どおり実行されるため、補償からアクティビティを呼び出せます。結果を返すと、
実行はキャンセルとして閉じます。

## エラー {#errors}

- **アクティビティの失敗。** 失敗がプロセスの境界をどう越えるかを制御するには、
  `*dw.ApplicationError` を返します。その `Type`、`Message`、`NonRetryable` フラグ、
  `Details` は Server に報告され、`Cause` はプロセス内で `errors.Is` と `errors.As` から
  引き続き利用できます。`NonRetryable` はラップチェーンのどこにあっても尊重されます。
  その他のエラーは `GoActivityFailure` という型で報告されます。
- **アクティビティの結果。** ワークフローコードでは、`errors.As` で記録された最終的な失敗やタイムアウトを `*dw.ActivityError` として読み取れます。アプリケーションエラーの場合、`Cause` には移植可能な型、メッセージ、再試行フラグ、デコードされた詳細が含まれ、`Causes` には記録された移植可能な原因（`Type` と `Message`）が直接の原因から順に並びます。タイムアウトには `TimeoutKind` と `TimeoutMessage` があり、`Cause` は `nil` です。`TimeoutKind` は `dw.TimeoutKind` で、`dw.TimeoutStartToClose`、`dw.TimeoutScheduleToStart`、`dw.TimeoutScheduleToClose`、`dw.TimeoutHeartbeat` などがあります。アプリケーションエラーを取得するには `*dw.ApplicationError` を対象として `errors.As` を使い、型を照合するには `dw.IsApplicationErrorType(err, "CardDeclined")` を使います。
- **子ワークフローの結果。** 完了せずに閉じた子ワークフローは、子の `WorkflowType`、`InstanceID`、
  `RunID`、`dw.ClosedReason` と、子がアプリケーションエラーを記録した場合は `Cause` にそのエラーを持つ
  `*dw.ChildWorkflowError` を返します。
- **ワークフローのエラー。** ワークフローから返されたエラーは実行を失敗させます。ラップチェーンの
  最も内側にある `*dw.ApplicationError` の型、メッセージ、詳細が失敗の内容になり、チェーンのどこかに
  ある `NonRetryable` の判断も保持されます。それ以外のエラーでは、型 `GoWorkflowFailure` とエラーのテキストで実行が失敗します。
  panic やリプレイの不一致は、実行ではなくワークフロータスクを失敗させます。実行は開いたままで、
  修正済みの Worker が再開できます。v0.34.0 より前は、`ApplicationError` 以外の返されたエラーは
  タスクだけを失敗させていました。
- **リプレイのずれ。** `*worker.ShapeMismatch` は、コードが生成したコマンドと記録済みのコマンド、
  履歴のシーケンス番号、ソースの行、そして `recorded_command_mismatch`、
  `recorded_command_detail_mismatch`、`timer_delay_mismatch`、
  `activity_identity_mismatch` などの安定した `Reason` を報告します。リプレイ中にデコードできない
  ペイロードは、記録された履歴のシーケンス番号とともに `payload_type_mismatch` になります。
- **クライアントのエラー。** 失敗したリクエストは、`Operation`、`Endpoint`、`Code`、
  `StatusCode` と、あれば `RetryAfterSeconds` を持つ `*client.Error` を返します。
  実行が完了しなかった場合、`Result` は `Code` が `failed`、`cancelled`、`terminated` の
  いずれかである `*client.Error` を返します。
- **登録のエラー。** `*worker.RegistrationError` は衝突している登録箇所を示します。

## アクティビティ失敗の原因 {#activity-failure-causes}

v1.0.0 以降、アクティビティはポータブルな原因のチェーンで失敗の理由を報告できます。アクティビティが返す `ApplicationError` の `Cause` に `*dw.FailureCause` を設定し、さらに原因がある場合はその `Cause` を通して、直接の原因から順にチェーンします。

```go
return dw.Unit{}, &dw.ApplicationError{
	Type:    "ledger.limit_exceeded",
	Message: "The ledger limit was exceeded",
	Cause: &dw.FailureCause{
		Type:    "ledger.storage_busy",
		Message: "Storage busy",
		Cause:   &dw.FailureCause{Type: "ledger.connection_reset", Message: "Connection reset"},
	},
}
```

ワークフローコードは `ActivityError.Causes` から読み取ります。

```go
var activityErr *dw.ActivityError
if errors.As(err, &activityErr) {
	for _, cause := range activityErr.Causes {
		ctx.Logger().Info("activity failure cause", "type", cause.Type, "message", cause.Message)
	}
}
```

ワーカーは、登録レスポンスが `activity_failure_cause_chain` ケイパビリティを通知した場合にだけ原因を送信します。これには `DW_ACTIVITY_FAILURE_CAUSES_ENABLED=true` を設定したネイティブ Server 3.54.0 以降が必要です。ペイロードプロテクターを持つワーカーは送信しません。リストは、`fmt.Errorf` のラッパーや `errors.Join` を含め、`*dw.FailureCause` でない最初のリンクと、通知された上限に収まらない最初の原因で終わります。文字列が切り詰められたり省略されたりすることはありません。Server がリストを拒否した場合、ワーカーは原因のテキストを含めずに拒否をログに記録し、同じ失敗を原因なしでもう一度報告します。原因によって、報告される型、詳細、再試行の判断が変わることはありません。

ワークフローワーカーは `activity_failure_cause_chain_reader` を登録します。Server の設定をオンにする前に更新してください。原因を保持する実行はポータブルエンベロープとしてのみエクスポートされます。`handle.ExportPortableHistory(ctx, client.PortableHistoryOptions{})` がこれを要求して検証し、`worker.ReplayExport` がリプレイします。 展開の順序は[アクティビティ失敗の原因チェーン](../failures-and-recovery.md#activity-failure-cause-chains)を参照してください。

## ペイロード保護 {#payload-protection}

ペイロード保護は、アプリケーションが保持する鍵で業務上の値を暗号化するため、Server とその運用者が
保存するのは暗号文だけになります。`client.Config.PayloadCodec` と `worker.Config.PayloadCodec` に
同じ `payload.Codec` を設定し、名前空間は Server に登録されているとおりに正確に指定します。

```go
keyring, err := payloadcrypto.NewKeyring("2026-12", []payloadcrypto.Key{
	{ID: "2026-06", Bytes: previousKey},
	{ID: "2026-12", Bytes: currentKey},
})
if err != nil {
	return err
}
codec := payload.Codec{Protector: keyring}

sdk, err := client.New(client.Config{
	Endpoint:     os.Getenv("DURABLE_WORKFLOW_SERVER_URL"),
	Token:        os.Getenv("DURABLE_WORKFLOW_AUTH_TOKEN"),
	Namespace:    "payments",
	PayloadCodec: codec,
})
if err != nil {
	return err
}
w := worker.New(&registry, worker.Config{
	Endpoint:     os.Getenv("DURABLE_WORKFLOW_SERVER_URL"),
	Token:        os.Getenv("DURABLE_WORKFLOW_AUTH_TOKEN"),
	Namespace:    "payments",
	TaskQueue:    "payments",
	WorkerID:     "payments-worker-1",
	PayloadCodec: codec,
})
```

- **鍵。** `payloadcrypto` モジュール（`v0.3.0`）は XChaCha20-Poly1305 の `Keyring` を提供します。
  各 `payloadcrypto.Key` は、安定した `ID`（英字、数字、`.`、`_`、`:`、`-` からなる 1〜128 文字）と、
  シークレットストレージから取得した 32 バイトの鍵 `Bytes` を持ちます。`NewKeyring(writerID, keys)` は、
  新しい値を書き込み用の鍵で暗号化し、キーリング内のいずれかの鍵で暗号化された値を復号します。
  書き込み用 ID を空にすると、読み取り専用のキーリングになります。
- **ローテーション。** 古い鍵と新しい書き込み用 ID で新しいキーリングを作成し、保持している履歴が
  古い鍵を使っている間はその鍵を残します。
- **移行。** `Codec.AllowPlainRead` を使うと、既存の実行を保護に移行する間、通常の Avro フレームも
  読み取ります。`Protector` を使った書き込みは常に保護されます。
- **独自の Protector。** `payload.Protector` には、`avro.ProtectedValue` フレームを扱う `Seal` と
  `Open` のメソッドがあります。`payload.Context` は各ペイロードを、その名前空間と
  `payload.ActivityInput` などの `payload.Boundary` に結び付け、`Context.AssociatedData(keyID)` は
  認証されるバイト列を返します。失敗は `payload.ErrKeyUnavailable`、`ErrAuthenticationFailed`、
  `ErrProtectionRequired` などの `payload` のエラーに一致します。
- **コマンド。** 再試行で元の暗号文を送るように、キー付きのシグナルとすべての更新は、
  [シグナル](#signals)と[更新](#updates)で説明したとおりに準備しておく必要があります。シグナル、更新、
  クエリのハンドラーを持つ Worker は、登録の前に、Server が保護されたシグナル、更新、クエリに
  対応していることを確認します。

Protector は Worker のスロット上で並行して実行されるため、並行して使用しても安全である必要があります。
保護の対象範囲と SDK をまたいだ鍵のローテーション方法については、
[ペイロードを保護する](./payload-protection.md)を参照してください。

## 外部ペイロードストレージ {#external-payload-storage}

名前空間に外部ペイロードストレージがある場合、Server は大きなペイロードをオブジェクトストアに保存し、
履歴には参照を保持します。Go の Worker と `Handle.Result` は、参照を解決し、デコードする前にサイズと
ダイジェストを検証します。`Protector` を使う場合、Worker は名前空間のしきい値を超える保護された
アクティビティとワークフローの結果を外部ストレージに保存します。

バージョン 1.6.0 以降では、クライアントと Worker が大きなペイロードを自動的に保存できます。
それぞれの設定で有効にします。

```go
sdk, err := client.New(client.Config{Endpoint: endpoint, Token: token, OffloadLargePayloads: true})
w := worker.New(&registry, worker.Config{Endpoint: endpoint, Token: token, TaskQueue: "orders", OffloadLargePayloads: true})
```

`client.Config.OffloadLargePayloads` を指定すると、`Start`、`StartNamed`、`Signal`、
`SignalWithRequestID`、`SignalWithStart`、`Query` および更新の入力は、`GET /api/cluster/info` の
名前空間ポリシーに従います。ルールは PHP、Python、Rust のクライアントと同じです。

- `threshold_bytes` より大きいエンコード済みの入力はアップロードされ、参照として送信されます。
  サイズは `Protector` の適用後に測定します。しきい値ちょうどの入力はインラインのままです。
- リクエストがまだ Server のペイロード上限より大きい間は、残っている入力のうち最大のものも
  アップロードされます。
- 入力がストレージの上限を超える場合（`external_payload_oversized`）、リクエストが収まらない場合
  （`payload_too_large`）、または入力を保存する必要があるのに名前空間のストレージが利用できない場合
  （`external_payload_unavailable`）、呼び出しは `*client.Error` を返し、何も送信しません。
  インラインへのフォールバックはありません。

クライアントがポリシーを読み取るのは、多くても 1 分に 1 回です。`Query` は、Worker が参照として保存した
結果も読み取ります。

`worker.Config.OffloadLargePayloads` を指定すると、保護されていないアクティビティとワークフローの結果で
しきい値を超えるものが同じ方法で保存されます。Go SDK v1.8.0 以降では、サーバーが Native Server 3.58.0
以降を報告している場合、大きな更新と副作用の結果も同じ方法で保存されます
（[server#1805](https://github.com/durable-workflow/server/pull/1805)）。それより前の SDK や古いサーバーでは、
保護されていない場合はインラインのままです。Native Server 3.57.0 がそこで参照を受け付けるのは、保護された
ペイロードだけだからです
（[server#1802](https://github.com/durable-workflow/server/issues/1802)）。

このオプションを使わない場合、クライアントが入力を保存するのは、そう指示した場合だけです。最初の
`Submit` の前に、準備済みのシグナルまたは更新で `Offload` を呼び出し、返された値をすべての再試行のために
保存します。

```go
prepared, err := client.PrepareSignal(handle, Approve, Approval{Approved: true}, "approve-1042")
if err != nil {
	return err
}
prepared, err = prepared.Offload(ctx, sdk)
if err != nil {
	return err
}
receipt, err := prepared.Submit(ctx, sdk)
```

オフラインリプレイでは、
保存されたバイト列を参照 ID をキーとして `ReplayOptions.ExternalPayloads` に渡します。リプレイは
ネットワークリクエストを行いません。

## リプレイ {#replay}

ワークフローの変更をデプロイする前に、エクスポートした履歴を現在のコードでリプレイしてください。
`dw workflow:history-export` または `workflowtest` で実行をエクスポートし、エクスポートを
まとめたディレクトリをリプレイします。

```go
var registry worker.Registry
if err := worker.RegisterWorkflow(&registry, ProcessOrder, processOrder); err != nil {
	return err
}
root, err := os.OpenRoot("testdata/histories")
if err != nil {
	return err
}
defer root.Close()
if err := worker.ReplayDirectory(ctx, &registry, root.FS()); err != nil {
	return err
}
```

`worker.ReplayExport` は Native の履歴エクスポートを一つリプレイし、`worker.ReplayContinuation` は
継続した実行を、その後続の実行に記録された入力に対してリプレイします。オフライン
リプレイヤーは実行中の Worker と同じコマンド照合とレジストリを使い、`ctx` に期限がない場合は
30 秒の期限で実行します。

`ReplayExportWithOptions`、`ReplayDirectoryWithOptions`、`ReplayContinuationWithOptions` は
`worker.ReplayOptions` を受け取ります。

| フィールド | 目的 |
| --- | --- |
| `MaxBundleBytes` | 受け付けるエクスポートの最大サイズ。0 の場合は 64 MiB です。これより大きいエクスポートは `*worker.ExportTooLarge` を返します。 |
| `SigningKey` | ポータブルエクスポートに有効な署名を要求します。 |
| `PayloadCodec`, `PayloadNamespace` | 保護されたペイロードを開きます。名前空間は、たとえば読み取り専用の `payloadcrypto` キーリングとともに、信頼できる設定から指定します。 |
| `ExternalPayloads` | 参照されたペイロードの保存済みバイト列。参照 ID をキーとします。 |
| `ConditionBindings` | 別の SDK が記録した条件を Go の述語に対応付けます。 |

実験的な `worker/interop` パッケージは、ワークフローを Go に移植する間、別の SDK が記録した履歴を
リプレイします。`interop.ReplayActivity` と `interop.ReplayChildWorkflow` は位置指定の Avro 引数を
照合し、`interop.RecordedVersion` は記録済みのバージョンマーカーを読み取り、
`interop.ConditionBinding` は `ReplayOptions.ConditionBindings` を設定します。これらはオフライン
リプレイ用に登録したワークフローでのみ使用してください。

## メトリクスとログ {#metrics}

`client.Config.Metrics` と `worker.Config.Metrics` に `metrics.Recorder` を
設定します。レコーダーは、クライアントと Worker に共通のカウンターと秒単位のヒストグラムを
受け取ります。

- `durable_workflow_client_requests` と
  `durable_workflow_client_request_duration_seconds`。ラベルは `method`、
  `route`、`plane`、`status_code`、`outcome`
- `durable_workflow_worker_polls`、
  `durable_workflow_worker_poll_duration_seconds`、
  `durable_workflow_worker_tasks`、
  `durable_workflow_worker_task_duration_seconds`。ラベルは
  `task_kind`、`task_queue`、`outcome`
- `durable_workflow_worker_task_schedule_to_start_seconds`。ラベルは
  `task_kind` と `task_queue`
- `durable_workflow_worker_sticky_cache`。ラベルは `task_queue` と
  `outcome`（`hit`、`miss`、`eviction`、`forced_cold_replay`）。バージョン 1.13.0 以降で、
  [スティッキー実行](#sticky-execution)とともに使います。

ルートは `/workflows/{workflow_id}/runs/{run_id}` のような有限のテンプレートです。
ラベルのカーディナリティを抑えるため、タスクキュー名は有限の集合にしてください。記録を
無効にするには `Metrics` を nil のままにします。`metrics` パッケージは、`metrics.WorkerTasks` の
ように名前を定数としてエクスポートします。必要なメソッドだけを実装するには `metrics.NoopRecorder` を
埋め込みます。レコーダーは並行して使用しても安全である必要があります。

`otel` モジュール（`v0.4.0`）は、同じ計測項目を OpenTelemetry の meter に報告します。

```go
recorder, err := dwotel.NewRecorder(provider.Meter("durable-workflow"))
if err != nil {
	return err
}
clientConfig.Metrics = recorder
workerConfig.Metrics = recorder
```

この例では `go.durable-workflow.com/sdk/otel` を `dwotel` としてインポートしています。

クライアントと Worker は `*slog.Logger` を受け取ります。Worker のタスク失敗ログには、
タスクの識別情報と型付きの失敗コードが含まれます。ペイロードの値を含む可能性がある
エラーテキストは含まれません。ワークフローとハンドラーのコードでは `ctx.Logger()` を、アクティビティでは
`worker.ActivityLogger(ctx)` を使ってください。

## トレース {#tracing}

クライアントのリクエストをアプリケーションのトレースに結び付けるには、そのコンテキストに W3C trace parent を
付加します。

```go
ctx = tracecontext.WithTraceParent(ctx, "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01")
handle, err := client.Start(ctx, sdk, ProcessOrder, options, input)
```

Native Server でトレースコンテキストが有効な場合（`DW_OBSERVABILITY_CONTEXT_ENABLED=true`）、
クライアントは開始、シグナル、更新、キャンセル要求とともにバージョン 00 の trace parent を送信します。
Native 3.40.0 で開始、シグナル、更新が、3.41.0 でキャンセルが追加されました。無効な値を指定すると
parent はクリアされます。`tracecontext.TraceParent(ctx)` で値を読み戻し、
`tracecontext.ValidTraceParent` で値を検証できます。

Server がトレースコンテキストを提供する場合、`worker.ActivityLogger(ctx)` は実行の開始コンテキストから
`trace_id` と `trace_parent_span_id` を追加し、実行中のワークフローのログにも同じ識別子が含まれます。

`otel` モジュール（`v0.4.0`）は、ワークフロータスクとアクティビティアテンプトごとに span を作成します。そのインターセプターを `worker.Config.Interceptors` の先頭に置きます。

```go
tracing, err := dwotel.NewTracingInterceptor(provider.Tracer("durable-workflow"))
if err != nil {
	return err
}
workerConfig.Interceptors = []worker.Interceptor{tracing}
```

span の名前は `durable.workflow.task` と `durable.activity.attempt` で、PHP、Python、Rust の SDK と同じ識別子属性を持ちます。ペイロードやエラーテキストは含みません。Server が実行のトレースペアレントを提供した場合はそれが span の親になり、それ以外の場合は span が新しいトレースを開始します。アクティビティコールバックのコンテキストはアテンプトの span を持ちます。

代わりに独自のトレーサーでワークフロータスクの span を作成するには、`worker.Config.StartWorkflowTrace` を
設定します。このフックは、実行の `TraceParent` と、タスクを起こしたシグナル、更新、キャンセルの
`CommandTraceParent` を持つ `worker.WorkflowTrace` を受け取り、span を終了する関数を返すことができます。
組み込みのタスク span に置き換えられる可能性があるため、このフックには `Experimental:` と記載されています。

## プロセス内でワークフローをテストする {#in-process-tests}

`worker.RunWorkflowInProcess` は、仮想時計とレジストリ内のアクティビティのフェイクを使い、Worker の
リプレイエンジンでワークフローを実行します。タイマーはスケジュールされた時刻まで進み、実行はリプレイ
できる履歴を返します。

```go
var registry worker.Registry
if err := worker.RegisterWorkflow(&registry, ProcessOrder, processOrder); err != nil {
	t.Fatal(err)
}
if err := worker.RegisterActivity(&registry, ChargeCard, fakeCharge); err != nil {
	t.Fatal(err)
}
start := time.Date(2026, 12, 1, 9, 0, 0, 0, time.UTC)
run, err := worker.RunWorkflowInProcess(t.Context(), &registry, ProcessOrder, OrderInput{OrderID: "1042"}, start)
if err != nil {
	t.Fatal(err)
}
if err := worker.ReplayExport(t.Context(), &registry, run.History); err != nil {
	t.Fatal(err)
}
```

`run.Result` は型付きの結果です。ワークフローがエラーを返した場合、呼び出しは失敗した実行の履歴とともに
そのエラーを返します。既定のオプションで成功するアクティビティ、成功するローカルアクティビティ、
逐次的なタイマーに対応しています。ローカルアクティビティのフェイクは一度だけ実行され、履歴には
Native と同じように記録されます。フェイクがない場合、フェイクが失敗した場合、その他のコマンドの場合は、
それまでに記録された履歴とともにエラーを返します。並列に実行するテストには、それぞれ専用の `Registry` を用意してください。

## 開発用サーバーでテストする {#testing}

`workflowtest` モジュール（`v1.19.16`）は、テストごとに分離された `dw` 開発用サーバーを
起動します。サーバーは空いているループバックのポート、専用の SQLite データ、新しいトークンを
使います。初回使用時に、バージョン固定の CLI 2.39.0 をダウンロードして検証します。この CLI の
サーバーには Native Server 3.74.0 が組み込まれています。

```go
server := workflowtest.StartDevServer(t)
cfg := client.Config{Endpoint: server.Endpoint(), Token: server.Token()}
```

`server.ExportHistory(ctx, workflowID, runID)` は、`worker.ReplayExport` 用の履歴
エクスポートとして実行を取得します。`server.Restart(t)` はサーバーを停止し、同じアドレスとデータのまま
その場で再び起動するため、テストで実行が Server の再起動を乗り越えることを確認できます。

## workflowcheck でワークフローコードを検査する {#workflowcheck}

`analyzer` モジュール（`v0.2.0`）は、リプレイに安全でないワークフローコードを検出する `go vet`
アナライザー `workflowcheck` を提供します。ビルドしてから、ワークフローのパッケージに対して実行します。

```sh
go install go.durable-workflow.com/sdk/analyzer/cmd/workflowcheck@v0.2.0
go vet -vettool="$(go env GOPATH)/bin/workflowcheck" ./workflows/...
```

最初の引数が `workflow.Context` または `workflow.ReadOnlyContext` である関数と、それらがパッケージ内で
呼び出す関数について、実時間の時刻、乱数、map の反復、goroutine とチャネル、一般的なファイルシステム、
HTTP、データベースの I/O を検査します。読み取り専用のハンドラー、条件の述語、`SideEffect` の
コールバック内の永続的な操作も検査します。ワークフロー関数のないパッケージでは診断が出力されるため、
パッケージの選択を誤ると CI で気付けます。動的ディスパッチや別のパッケージを通じて到達するコードには、
引き続きレビューとリプレイテストが必要です。`analyzer.WorkflowCheck` は、独自のドライバー向けの
`*analysis.Analyzer` です。

## API の安定性 {#api-stability}

Go SDK はセマンティック バージョニングに従います。v1 では、エクスポートされた識別子は意味を維持します。ただし、ドキュメントに
`Experimental:` の段落がある識別子は、マイナーリリースで変更される可能性があります。

- `worker/interop` パッケージ
- `workflow.ErrSelectionLost`
- `worker.Config.StartWorkflowTrace` と `worker.WorkflowTrace`
- `worker.ShapeMismatch.ConformanceReport` と `worker.ShapeMismatchReport`

オプションは一つの構造体で、通常オプションを必要としない操作には短い形式と `WithOptions` 形式があります。
期間は `time.Duration` です。閉じた集合に属する Server の値は、定数を持つ型付き文字列
（`dw.RunStatus`、`dw.ClosedReason`、`dw.TimeoutKind`）です。`metrics.Recorder` と
`payload.Protector` にメソッドが追加されることはなく、今後の機能は任意のインターフェースとして
追加されます。v0.33 以降のすべての変更は
[v1 へのアップグレード](https://github.com/durable-workflow/sdk-go/blob/v1.0.0/docs/upgrading-to-v1.md)に
記載されています。

## 未対応の機能 {#not-yet-supported}

バージョン 1.21.0 では、次の機能を提供していません。

- 三つ以上の Future に対する最初に完了したものの選択、または `workflow.Select` が挙げる組み合わせ以外の
  ペアに対する選択
- 他の種類と同じグループに入れた条件待機、または更新ハンドラーを持つワークフローでの条件待機のグループ
- 子ワークフローを含むグループ、または子もしくはシグナルのメンバーを含む選択へのキャンセル配信
- 検索属性の登録。[検索属性](../features/search-attributes.md)を参照してください

各機能は、SDK の main ブランチで利用できるようになった時点でこのガイドに追加されます。

## Laravel Go との統合 {#laravel-go}

[Laravel Go 統合](https://github.com/durable-workflow/sdk-go/releases/tag/integrations/laravel/v0.14.0)は、Laravel Go アプリケーションを Durable Workflow に接続します。Go 1.27 以降が必要です。アプリを作成し、インストーラーによる変更を確認してから適用します。

```sh
laravel new --go my-app
cd my-app
go run go.durable-workflow.com/sdk/integrations/laravel/cmd/install@v0.14.0 --dry-run
go run go.durable-workflow.com/sdk/integrations/laravel/cmd/install@v0.14.0
```

インストーラーはパッケージを登録し、ワークフローとアクティビティを登録するための `durable.Register` 関数を作成します。この関数にハンドラーを追加し、[Laravel アプリケーションのデータベースを設定](https://laravel.com/go/docs/installation#databases-and-migrations)します。端末を一つ開き、ローカルの Durable Workflow Server を起動します。

```sh
dw server:start-dev
```

別の端末を開き、アプリケーションのディレクトリから Laravel を起動します。

```sh
laravel dev
```

この連携機能は[すべての SDK で共通の環境変数](./sdk-environment.md)を読み取ります。Laravel はワーカーを起動し、Go ソースコードが変更されると再読み込みします。シャットダウン時にはワーカーがポーリングを停止し、処理中のタスクが完了するまで猶予を設けます。既定のタスクキューは `default` です。ローカルの認証情報、独自の起動設定、リクエストハンドラーについては、[手動セットアップ](https://github.com/durable-workflow/sdk-go/tree/integrations/laravel/v0.14.0/integrations/laravel#manual-setup)と[承認の例](https://github.com/durable-workflow/sdk-go/tree/integrations/laravel/v0.14.0/integrations/laravel/examples/approval)を参照してください。

メールで承認を依頼するときは、署名付きシグナルリンクを使用できます。リンクを開くと確認フォームが表示されます。フォームを繰り返し送信しても、選択した実行に記録されるシグナルは 1 件です。 [署名付きシグナルリンク](https://github.com/durable-workflow/sdk-go/blob/integrations/laravel/v0.14.0/integrations/laravel/README.md#signed-signal-links)

## 関連資料 {#further-reading}

- [Go SDK サイト](https://go.durable-workflow.com/)
- [Go SDK のソースと README](https://github.com/durable-workflow/sdk-go)
- [各 SDK が対応する機能](/docs/capabilities/)
- [Worker プロトコル](./worker-protocol.md)
- [Avro Value プロトコル](./avro-value-protocol.md)
- [SDK の中立性](/docs/sdk-neutrality/)
