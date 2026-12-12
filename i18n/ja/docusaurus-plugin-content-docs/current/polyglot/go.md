---
sidebar_position: 6
title: Go SDK（プレビュー）
description: Durable Workflow の Go SDK のプレビュー版について、型付きのワークフロー、アクティビティ、シグナル、クエリ、更新の API と、現在の対応範囲を説明します。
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

# Go SDK（プレビュー） {#go-sdk-preview}

:::caution プレビュー

Go SDK `v0.35.0` は開発および評価向けのプレビューです。API は v1 に向けて凍結されています。`Experimental:` と記載された識別子を除き、今後のリリースでもこれらのシグネチャは維持されます。v0.33 以降の変更点は [v1 へのアップグレード](https://github.com/durable-workflow/sdk-go/blob/v0.35.0/docs/upgrading-to-v1.md)に記載されています。プレビュー終了の検証基準である、バージョン間のリプレイ、デコードエラーからの完全な復旧、インストール済み SDK でのワーカーのライフサイクル試験は、満たされています。[プレビューの検証状況](https://github.com/durable-workflow/sdk-go/issues/1#issuecomment-7640612456) · [v1 までの残作業](https://github.com/durable-workflow/sdk-go/issues/245)

:::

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

SDK の比較には [2.0 機能索引](/docs/capabilities/)を使ってください。このページでは、
Go SDK が現在対応している内容だけを扱います。

## パッケージ {#packages}

| インポートパス | 内容 |
| --- | --- |
| `go.durable-workflow.com/sdk` | 型付き参照（`Workflow`、`Activity`、`Signal`、`Query`、`Update`）、`Unit`、`ApplicationError`。パッケージ名は `durableworkflow` で、例では `dw` としてインポートします。 |
| `go.durable-workflow.com/sdk/workflow` | リプレイしても安全なワークフロー操作と `workflow.Context`。 |
| `go.durable-workflow.com/sdk/worker` | レジストリ、管理された `Worker`、アクティビティ用のヘルパー、オフラインリプレイヤー。 |
| `go.durable-workflow.com/sdk/client` | 実行の開始と、シグナル、クエリ、更新、キャンセル要求の送信。クライアントは Worker のコードをインポートしません。 |
| `go.durable-workflow.com/sdk/metrics` | `Recorder` インターフェースと共通のメトリクス名。 |
| `go.durable-workflow.com/sdk/payload` | `Codec` と、ペイロード保護のための `Protector` インターフェース。 |
| `go.durable-workflow.com/sdk/payloadcrypto` | `payload.Codec` 用の XChaCha20-Poly1305 キーリングを提供する独立したモジュール。 |
| `go.durable-workflow.com/sdk/otel` | OpenTelemetry の meter を `metrics.Recorder` に適合させる独立したモジュール。 |
| `go.durable-workflow.com/sdk/workflowtest` | テスト用に分離された開発用サーバーを起動する独立したモジュール。 |

コアモジュールは Go の標準ライブラリだけに依存します。ペイロードは共通の Avro `Value`
形式を使うため、Go の Worker は PHP、Python、Rust の Worker と入力や結果をやり取りできます。

## インストール {#install}

Go モジュールで公開済みのプレビューをインストールします。

```sh
go get go.durable-workflow.com/sdk@v0.35.0
```

## 最初のワークフローを実行する {#run-from-source}

Go 1.26 または 1.27、`curl`、そして開発用サーバーを提供する
[Durable Workflow CLI](./cli.mdx) が必要です。この例では CLI 2.17.0 を使います。
一つ目のターミナルで、非公開のトークンファイルを使ってサーバーを起動します。

```sh
workdir=$(mktemp -d)
printf '%s\n' "$workdir"
(umask 077; openssl rand -hex 24 > "$workdir/token")
dw server:start-dev --host=127.0.0.1 --port=0 --db=sqlite \
  --data-dir="$workdir/data" --token-file="$workdir/token"
```

別のターミナルで空のディレクトリを開きます。`PORT` をサーバーが表示したポート番号に、`/path/to/workdir` を最初のターミナルで表示されたディレクトリに置き換えます。

```sh
curl -fsSLo main.go https://raw.githubusercontent.com/durable-workflow/sdk-go/v0.35.0/examples/firstworkflow/main.go
go mod init hello-workflow
go get go.durable-workflow.com/sdk@v0.35.0
DW_ENDPOINT="http://127.0.0.1:PORT" DW_AUTH_TOKEN="$(cat /path/to/workdir/token)" go run .
```

この例は Go の Worker を登録して実行を開始し、そのワークフロータスクを完了して
`Hello, Durable Workflow!` を表示します。

リポジトリをクローンしてサンプルを実行する方法は、[リポジトリのクイックスタート](https://github.com/durable-workflow/sdk-go/tree/v0.35.0#run-your-first-workflow)を参照してください。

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
| `workflow.CallActivityWithOptions(ctx, ref, input, options)` | このアクティビティ呼び出しのキュー、期限、再試行ポリシーを指定します。 |
| `workflow.CallChildWorkflow(ctx, ref, input)` | 親ワークフローと同じキューで子ワークフローを開始し、型付きの結果を待ちます。 |
| `workflow.Sleep(ctx, duration)` | 永続タイマーで待機します。期間は正の整数の秒数です。 |
| `workflow.AwaitSignal(ctx, ref)` | シグナルの次の入力を待ちます。 |
| `workflow.AwaitCondition(ctx, options, predicate)` | ワークフローの状態に対する述語が真になるまで待ちます。タイムアウトは任意です。 |
| `workflow.SideEffect(ctx, callback)` | 非決定的な値を一度だけ記録し、リプレイ時にはその値を再利用します。 |
| `workflow.Patched(ctx, changeID)` | 記録済みのパッチの判断をリプレイします。段階的に有効化するには、プロトコル 1.24 をネゴシエートできる Native Server が必要です。 |
| `workflow.ContinueAsNew(ctx, input)` | 実行を閉じ、同じキューで同じワークフローの新しい実行を開始します。 |
| `ctx.Now()` | リプレイされたワークフロー時刻を返します。 |
| `workflow.WithValue(ctx, key, value)` | シグナルハンドラーや更新ハンドラーから読める、ワークフロースコープの値を付加します。 |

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
	return workflow.CallActivity(ctx, ChargeCard, ChargeInput{OrderID: input.OrderID})
}
```

永続的な操作が返したエラーは、すべてそのまま直ちに返してください。SDK はそのエラーを使って
ワークフローをその操作の位置で中断し、次のタスクで再開します。

ワークフローコードは決定的でなければなりません。時刻は `ctx.Now()` で読み、乱数は
`workflow.SideEffect` の中で生成し、I/O はアクティビティで行います。goroutine を起動したり、
永続的な操作をまたいでチャネルや `select` を使ったり、実時間の時計を読んだりしないでください。
各ワークフロータスクの goroutine は Worker が管理し、タスクを履歴からコールドリプレイします。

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

並列グループと最初に完了したものの選択には、一部対応しています。その他の制約は[未対応の機能](#not-yet-supported)を参照してください。

## アクティビティ {#activities}

Native Server 3.35.0 以降では、start-to-close、schedule-to-close、ハートビートのタイムアウトがない新規リモートアクティビティに、試行ごとに 1 時間の期限が適用されます。[名前空間の設定と期限のルール](./activity-options.md#default-remote-activity-deadline)を参照してください。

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
- **キャンセルと期限。** 試行が止まると、アクティビティのコンテキストは終了します。理由は
  `context.Cause(ctx)` でわかります。Server が試行をキャンセルした場合は
  `worker.ErrActivityCancelled`、Server が Worker の claim を拒否した場合は
  `worker.ErrActivityWorkerLost`、Worker が停止した場合は `worker.ErrWorkerShutdown`、
  タイムアウトの場合はその `Kind` を持つ `*worker.ActivityTimeoutError` です。
- **再試行とタイムアウト。** `workflow.CallActivityWithOptions(ctx, ref, input, options)` でキュー、期限、再試行ポリシーを指定できます。タイムアウトと再試行までの待ち時間は整数秒で指定します。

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

`Config` は、`Namespace`（既定は `default`）、`HTTPClient`、`Logger`
（`*slog.Logger`）、`Metrics` レコーダー、`WorkflowWarningAfter` も受け取ります。
`WorkflowWarningAfter` は、ワークフローコードが永続的な操作に到達しないまま 5 秒を超えて
実行されると警告をログに出力します。

同じ名前空間で `WorkerID` を再利用すると、以前のインスタンスのフェンスが置き換えられます。
スクリプトやテストでは、`worker.Register` が `Registration` を返します。その
`RunOneWorkflow`、`RunOneActivity`、`RunOneQuery` メソッドはそれぞれ一つのタスクを処理し、
`Deregister` で登録を解放します。

ワークフローに作成者が定めるリプレイリビジョンを付けるには、`worker.RegisterWorkflowWithOptions` に
`WorkflowRegistrationOptions{Revision: ...}` を指定します。同じオプションで `Aliases` も指定できます。同等のビルドでワークフローを移動または
再コンパイルしただけならリビジョンを維持し、リプレイ時の動作を意図的に変更した後は
リビジョンを変更してください。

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

## シグナル {#signals}

Server がシグナルを受け付けるように、`worker.RegisterSignal` でワークフローにシグナルを宣言し、
クライアントから送信します。

```go
err := client.Signal(ctx, handle, Approve, Approval{Approved: true})
```

ワークフローコードでは、`workflow.AwaitSignal` が次の入力を直接返します。`AwaitCondition` の
待機のために登録したシグナルハンドラーは、ワークフローの値を使って同期的に実行され、永続的な操作は
発行できません。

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

リクエストが失敗した場合、`*client.UpdateRequestError` は `RequestID` を保持するため、
同じ送信を再試行できます。失敗した更新は、`FailureID` と `FailureMessage` を持つ
`*client.UpdateFailedError` を返します。Worker が新しい更新の入力をデコードできない場合は、
ハンドラーを呼び出す前に `update_argument_decode_failed` でその更新を失敗させ、実行は継続します。

## キャンセル {#cancellation}

選択した実行の協調キャンセルをクライアントから要求します。

```go
receipt, err := handle.RequestCancellation(ctx, client.CancellationOptions{
	Reason:         "customer cancelled",
	CleanupTimeout: 30 * time.Second,
})
```

レシートには `RequestID`、`RequestedAt`、`CleanupDeadline` と、要求が繰り返された場合の
`Duplicate` フラグが含まれます。ワークフローを実行する Worker は、Native Server 3.42.0 以降で
協調キャンセルを有効にします。この Server は `workflow_cancellation_turn_release` を広告します。
アクティビティも実行する Worker には、`activity_cancellation_acknowledgement` も必要です。
ワークフローコードでは、アクティビティ、子ワークフロー、条件、タイマー、シグナルに対する
永続的な待機が `*workflow.CancellationError` を返します。クリーンアップを実行してから、そのエラーを
返してください。ワークフローがアクティビティや子ワークフローの停止を待つかどうかは、
`workflow.ActivityOptions` または `workflow.ChildWorkflowOptions` の `CancellationPolicy` で選択します。
アクティビティは `worker.ErrActivityCancelled` を通じてキャンセルを検知します。

クリーンアップなしで実行を直ちに止めるには、実行を終了します。

```go
receipt, err := handle.Terminate(ctx, client.TerminationOptions{Reason: "duplicate order"})
```

実行はステータス `terminated` で閉じ、`receipt.CommandID` は Server のコマンドを識別します。
理由は省略可能で、最大 1000 文字です。すでに閉じた実行は `Code` が `run_not_active` の
`*client.Error` で拒否され、現在の実行ではなくなった実行は `historical_run_command_rejected` で拒否されます。

## エラー {#errors}

- **アクティビティの失敗。** 失敗がプロセスの境界をどう越えるかを制御するには、
  `*dw.ApplicationError` を返します。その `Type`、`Message`、`NonRetryable` フラグ、
  `Details` は Server に報告され、`Cause` はプロセス内で `errors.Is` と `errors.As` から
  引き続き利用できます。`NonRetryable` はラップチェーンのどこにあっても尊重されます。
  その他のエラーは `GoActivityFailure` という型で報告されます。
- **アクティビティの結果。** ワークフローコードでは、`errors.As` で記録された最終的な失敗やタイムアウトを `*dw.ActivityError` として読み取れます。アプリケーションエラーの場合、`Cause` には移植可能な型、メッセージ、再試行フラグ、デコードされた詳細が含まれます。タイムアウトには `TimeoutKind` があり、`Cause` は `nil` です。アプリケーションエラーを取得するには、`*dw.ApplicationError` を対象として `errors.As` を使います。
- **ワークフローのエラー。** ワークフローから返されたエラーは実行を失敗させます。ラップチェーンの
  どこかに `*dw.ApplicationError` があれば、その型、メッセージ、再試行の判断、詳細が失敗の内容に
  なります。それ以外のエラーでは、型 `GoWorkflowFailure` とエラーのテキストで実行が失敗します。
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

`worker.ReplayExport` は Native の履歴エクスポートを一つリプレイします。オフライン
リプレイヤーは実行中の Worker と同じコマンド照合とレジストリを使い、
`ReplayOptions.MaxBundleBytes` でエクスポートのサイズを制限します。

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

ルートは `/workflows/{workflow_id}/runs/{run_id}` のような有限のテンプレートです。
ラベルのカーディナリティを抑えるため、タスクキュー名は有限の集合にしてください。記録を
無効にするには `Metrics` を nil のままにします。`otel` モジュールは、OpenTelemetry の meter 用の
`NewRecorder` を提供します。

クライアントと Worker は `*slog.Logger` を受け取ります。Worker のタスク失敗ログには、
タスクの識別情報と型付きの失敗コードが含まれます。ペイロードの値を含む可能性がある
エラーテキストは含まれません。

## 開発用サーバーでテストする {#testing}

`workflowtest` モジュールは、テストごとに分離されたバージョン固定の `dw` 開発用サーバーを
起動します。サーバーは空いているループバックのポート、専用の SQLite データ、新しいトークンを
使います。

```go
server := workflowtest.StartDevServer(t)
cfg := client.Config{Endpoint: server.Endpoint(), Token: server.Token()}
```

`server.ExportHistory(ctx, workflowID, runID)` は、`worker.ReplayExport` 用の履歴
エクスポートとして実行を取得します。

## 未対応の機能 {#not-yet-supported}

プレビュー版では、次の機能をまだ提供していません。

- 子ワークフローの並列グループ、および種類が混在するグループやネストしたグループ。
  `workflow.Parallel` は、同じ種類のアクティビティ、タイマー、条件待機をグループ化し、
  `workflow.All` は準備済みのアクティビティをグループ化します。
- `workflow.Select` で一つのアクティビティの Future と一つのタイマーの Future を競わせる場合以外の、
  最初に完了したものの選択
- 更新ハンドラーを持つワークフロー、またはキャンセルを受け取るワークフローでの、並列グループや選択
- ローカルアクティビティ
- Saga 補償のヘルパー。アクティビティまたは子ワークフローのエラーを捕捉して、
  補償処理を自分で実行してください。
- Signal-with-Start、およびワークフローコードからの別のワークフローへのシグナル送信
- 名前空間をまたぐサービス操作
- クライアントでの一覧、リドライブ、バージョン使用状況の操作
- 外部ペイロードストレージへの自動オフロード。準備済みのシグナルまたは更新の入力を
  保存するには、`Offload` を呼び出してください。
- 組み込みのタスクおよびアテンプトのトレーシングスパン。
  `Config.StartWorkflowTrace` は、ワークフロークレームのトレース
  コンテキストを独自のトレーサーに渡します。
- ワークフローストリーム、スケジュール、Worker セッション、スティッキー実行

各機能は、SDK の main ブランチで利用できるようになった時点でこのガイドに追加されます。

## Laravel Go との統合 {#laravel-go}

[Laravel Go 統合のプレビュー版](https://github.com/durable-workflow/sdk-go/releases/tag/integrations/laravel/v0.10.0)は、Laravel Go アプリケーションを Durable Workflow に接続します。Go 1.27 以降が必要です。アプリを作成し、インストーラーによる変更を確認してから適用します。

```sh
laravel new --go my-app
cd my-app
go run go.durable-workflow.com/sdk/integrations/laravel/cmd/install@v0.10.0 --dry-run
go run go.durable-workflow.com/sdk/integrations/laravel/cmd/install@v0.10.0
```

インストーラーはパッケージを登録し、ワークフローとアクティビティを登録するための `durable.Register` 関数を作成します。この関数にハンドラーを追加し、[Laravel アプリケーションのデータベースを設定](https://laravel.com/go/docs/installation#databases-and-migrations)します。端末を一つ開き、ローカルの Durable Workflow Server を起動します。

```sh
dw server:start-dev
```

別の端末を開き、アプリケーションのディレクトリから Laravel を起動します。

```sh
laravel dev
```

この連携機能は[すべての SDK で共通の環境変数](./sdk-environment.md)を読み取ります。Laravel はワーカーを起動し、Go ソースコードが変更されると再読み込みします。シャットダウン時にはワーカーがポーリングを停止し、処理中のタスクが完了するまで猶予を設けます。既定のタスクキューは `default` です。ローカルの認証情報、独自の起動設定、リクエストハンドラーについては、[手動セットアップ](https://github.com/durable-workflow/sdk-go/tree/integrations/laravel/v0.10.0/integrations/laravel#manual-setup)と[承認の例](https://github.com/durable-workflow/sdk-go/tree/integrations/laravel/v0.10.0/integrations/laravel/examples/approval)を参照してください。

メールで承認を依頼するときは、署名付きシグナルリンクを使用できます。リンクを開くと確認フォームが表示されます。フォームを繰り返し送信しても、選択した実行に記録されるシグナルは 1 件です。 [署名付きシグナルリンク](https://github.com/durable-workflow/sdk-go/blob/integrations/laravel/v0.10.0/integrations/laravel/README.md#signed-signal-links)

## 関連資料 {#further-reading}

- [Go SDK サイト](https://go.durable-workflow.com/)
- [Go SDK のソースと README](https://github.com/durable-workflow/sdk-go)
- [2.0 機能索引](/docs/capabilities/)
- [Worker プロトコル](./worker-protocol.md)
- [Avro Value プロトコル](./avro-value-protocol.md)
- [SDK の中立性](/docs/sdk-neutrality/)
