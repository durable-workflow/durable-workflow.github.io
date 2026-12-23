---
sidebar_position: 6
title: Go SDK
description: Go SDK をインストールして Worker を実行し、テストする方法と、ほかの言語との違いを説明します。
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

初めての場合は、先に[クイックスタート](/docs/quickstart/#choose-one-language)と [2 つ目のワークフロー](/docs/second-workflow/)を Go で進めてください。このページでは、実際のサービスで使える Worker の完全な例と、Go で異なる点を説明します。すべての関数と型は [Go ドキュメント](https://go.durable-workflow.com/)にあります。

## インストール {#install}

```sh
%%artifact.goGetCommand%%
```

この SDK には Go 1.26 以降が必要です。

## 接続して Worker を実行する {#worker}

SDK 自体は環境変数を読み取りません。[すべての SDK で共通の名前](./sdk-environment.md)を使い、プログラムの中で読み取ってください。

```go title="main.go"
package main

import (
	"context"
	"errors"
	"fmt"
	"log"
	"os"
	"os/signal"
	"syscall"
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/client"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	OrderID string `json:"order_id"`
}

var (
	ProcessOrder = dw.Workflow[Order, string]("orders.process")
	Ship         = dw.Activity[Order, string]("orders.ship")
)

func processOrder(ctx workflow.Context, order Order) (string, error) {
	return workflow.CallActivityWithOptions(ctx, Ship, order, workflow.ActivityOptions{
		StartToCloseTimeout: 30 * time.Second,
		RetryPolicy: &workflow.ActivityRetryPolicy{
			MaxAttempts: 5,
			Backoff:     []time.Duration{2 * time.Second},
		},
	})
}

func ship(ctx context.Context, order Order) (string, error) {
	return "label for " + order.OrderID, nil
}

func main() {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	if len(os.Args) > 1 && os.Args[1] == "start" {
		if err := start(ctx); err != nil {
			log.Fatal(err)
		}
		return
	}

	var registry worker.Registry
	if err := errors.Join(
		worker.RegisterWorkflow(&registry, ProcessOrder, processOrder),
		worker.RegisterActivity(&registry, Ship, ship),
	); err != nil {
		log.Fatal(err)
	}
	host, err := os.Hostname()
	if err != nil {
		log.Fatal(err)
	}
	w := worker.New(&registry, worker.Config{
		Endpoint:  os.Getenv("DURABLE_WORKFLOW_SERVER_URL"),
		Token:     os.Getenv("DURABLE_WORKFLOW_AUTH_TOKEN"),
		Namespace: os.Getenv("DURABLE_WORKFLOW_NAMESPACE"), // "default" if empty
		TaskQueue: "orders",
		WorkerID:  "orders-" + host,
	})
	if err := w.Run(ctx); err != nil && !errors.Is(err, context.Canceled) {
		log.Fatal(err)
	}
}

func start(ctx context.Context) error {
	sdk, err := client.New(client.Config{
		Endpoint:  os.Getenv("DURABLE_WORKFLOW_SERVER_URL"),
		Token:     os.Getenv("DURABLE_WORKFLOW_AUTH_TOKEN"),
		Namespace: os.Getenv("DURABLE_WORKFLOW_NAMESPACE"),
	})
	if err != nil {
		return err
	}
	handle, err := client.Start(ctx, sdk, ProcessOrder, client.StartOptions{
		WorkflowID: "order-1042",
		TaskQueue:  "orders",
	}, Order{OrderID: "order-1042"})
	if err != nil {
		return err
	}
	result, err := handle.Result(ctx)
	if err != nil {
		return err
	}
	fmt.Println(result)
	return nil
}
```

`go run .` で Worker が起動します。`go run . start` は注文を開始し、その結果を待ちます。

- **名前：** ワークフロー、アクティビティ、シグナル、クエリ、更新には、それぞれ名前と Go の型があり、`dw.Workflow` や `dw.Activity` などで一度だけ定義します。識別に使われるのは名前です。Go の関数名は変更でき、別の言語の Worker も同じ名前を使えます。
- **`WorkerID`：** 実行中のプロセスごとに別の ID が必要です。1 台のマシンで 2 つの Worker を動かす場合は、ホスト名に別の文字列を付け加えてください。2 つのプロセスが同じ ID を使うと、互いのアクティビティを妨げます。
- **同時に実行される数：** 既定では、ワークフロータスクが 10 個、アクティビティが 10 個です。
- **停止：** SIGTERM または Ctrl+C を受けると、Worker は新しいタスクの受け付けをやめ、実行中のタスクが終わるまで 20 秒間待ちます。コンテナが強制終了されるまでの時間は、これより少し長くしてください。

## テストする {#testing}

`workflowtest` モジュールは、テストごとに本物の Server を起動します。初回は `dw` をダウンロードします。

```sh
go get go.durable-workflow.com/sdk/workflowtest@latest
```

```go title="main_test.go"
package main

import (
	"testing"

	"go.durable-workflow.com/sdk/client"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflowtest"
)

func TestProcessOrder(t *testing.T) {
	server := workflowtest.StartDevServer(t)

	var registry worker.Registry
	if err := worker.RegisterWorkflow(&registry, ProcessOrder, processOrder); err != nil {
		t.Fatal(err)
	}
	if err := worker.RegisterActivity(&registry, Ship, ship); err != nil {
		t.Fatal(err)
	}
	w := worker.New(&registry, worker.Config{
		Endpoint: server.Endpoint(), Token: server.Token(), TaskQueue: "orders", WorkerID: "test",
	})
	go w.Run(t.Context())

	sdk, err := client.New(client.Config{Endpoint: server.Endpoint(), Token: server.Token()})
	if err != nil {
		t.Fatal(err)
	}
	handle, err := client.Start(t.Context(), sdk, ProcessOrder,
		client.StartOptions{WorkflowID: "order-1", TaskQueue: "orders"}, Order{OrderID: "order-1"})
	if err != nil {
		t.Fatal(err)
	}
	result, err := handle.Result(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	if result != "label for order-1" {
		t.Errorf("result is %q", result)
	}
}
```

## Go で異なる点 {#differences}

### リプレイできるコード {#replay-safe-code}

再起動すると、Worker は記録済みの結果を使って、ワークフローを最初からもう一度実行します。このとき、同じステップを同じ順序でたどる必要があります。ワークフローの中では、次のように書きます。

| これの代わりに | これを使う |
| --- | --- |
| `time.Now()` | `ctx.Now()` |
| `time.Sleep` | `workflow.Sleep` |
| `rand`、UUID ライブラリ | `workflow.RandomInt64`, `workflow.RandomUUID`, `workflow.SideEffect` |
| `go`, `sync.WaitGroup` | `workflow.Parallel` |
| `select` | `workflow.Select` |
| ステップを開始する、マップの `range` ループ | ソート済みのキー |
| HTTP、ファイル、データベース | アクティビティ |

開いている実行があるワークフローのステップを変更する前に、[実行が開いている間にワークフローを変更する](../features/versioning.md)を読んでください。

### このような誤りを CI で見つける {#workflowcheck}

`workflowcheck` は、こうした誤りのほとんどを報告します。ワークフローを含むパッケージに対して実行してください。

```sh
go install go.durable-workflow.com/sdk/analyzer/cmd/workflowcheck@latest
go vet -vettool="$(go env GOPATH)/bin/workflowcheck" ./...
```

ワークフローから呼び出す別のパッケージのコードは検査されません。

### 入力は 1 つの構造体 {#typed-references}

ワークフロー、アクティビティ、シグナルは、構造体を 1 つ受け取ります。入力または結果がない場合は `dw.Unit` を使います。ほかの言語の Worker から見えるフィールド名は、`json` タグで決まります。

### 複数のステップのうち最初に終わるものを待つ {#selection}

`workflow.Select` が受け取るステップは 2 つで、アクティビティとタイマーなど、決まった組み合わせだけを使えます。[すべての組み合わせ](https://go.durable-workflow.com/sdk/workflow/#Select)は Go ドキュメントにあります。

## Go ドキュメントで詳しく知る {#more}

| 知りたいこと | パッケージまたは関数 |
| --- | --- |
| ワークフローで使えるすべての操作 | [`workflow`](https://go.durable-workflow.com/sdk/workflow/) |
| 実行の開始と検索、シグナルと更新の送信、スケジュールと名前空間の管理 | [`client`](https://go.durable-workflow.com/sdk/client/) |
| Worker の設定と、長いアクティビティでのハートビート | [`worker`](https://go.durable-workflow.com/sdk/worker/) |
| エラー型と独自のエラー | [`dw`](https://go.durable-workflow.com/sdk/#ApplicationError) |
| リリース前に、記録された実行をリプレイする方法 | [`worker.ReplayDirectory`](https://go.durable-workflow.com/sdk/worker/#ReplayDirectory) |
| メトリクス | [`metrics`](https://go.durable-workflow.com/sdk/metrics/) |
| OpenTelemetry によるトレース | [`otel`](https://go.durable-workflow.com/sdk/otel/) |
| 入力と結果の暗号化 | [`payloadcrypto`](https://go.durable-workflow.com/sdk/payloadcrypto/) |

シグナル、タイマー、子ワークフローなど、どの言語でも同じように動く機能は、[ワークフローの作成](../defining-workflows/workflows.md)で Go の例とともに説明しています。

## Laravel Go {#laravel-go}

[Laravel Go](https://laravel.com/go) のアプリでは、インストーラーが SDK と、ワークフローとアクティビティを登録する関数 `durable.Register` を追加します。`--dry-run` を付けると、変更される内容を表示するだけです。

```sh
go run go.durable-workflow.com/sdk/integrations/laravel/cmd/install@latest --dry-run
go run go.durable-workflow.com/sdk/integrations/laravel/cmd/install@latest
```

Go 1.27 以降が必要です。

1 つのターミナルで `dw server:start-dev` を、別のターミナルで `laravel dev` を実行します。Worker はアプリと一緒に起動します。設定と、メールで承認する例は [README](https://github.com/durable-workflow/sdk-go/tree/main/integrations/laravel#readme) にあります。

## v0 からアップグレードする {#upgrade}

v0.33 以降の変更点は、[v1 へのアップグレード](https://github.com/durable-workflow/sdk-go/blob/v1.0.0/docs/upgrading-to-v1.md)にまとめられています。

## Sample App を試す {#try-the-sample-app}

[`go-nethttp`](https://github.com/durable-workflow/sample-app/tree/main/apps/go-nethttp) は標準ライブラリだけを使うアプリ、[`go-laravel`](https://github.com/durable-workflow/sample-app/tree/main/apps/go-laravel) は Laravel Go のアプリです。Sample App をクローンしたディレクトリで、次を実行します。

```bash
scripts/dev go-nethttp
```
