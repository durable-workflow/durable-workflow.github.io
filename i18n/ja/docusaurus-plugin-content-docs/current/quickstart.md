---
sidebar_position: 2
title: クイックスタート
description: ローカルの Durable Workflow Server を起動し、Go、PHP、Python、Rust、TypeScript のいずれかで最初のワークフローを完了させます。
tags:
  - quickstart
  - getting-started
  - Go
  - PHP
  - Python
  - Rust
  - TypeScript
keywords:
  - Durable Workflow クイックスタート
  - Go SDK クイックスタート
  - 独立 PHP SDK クイックスタート
  - Python SDK クイックスタート
  - Rust SDK クイックスタート
  - TypeScript SDK クイックスタート
  - Server Docker クイックスタート
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';
import PythonPackageReleaseLink from '@site/src/components/PythonPackageReleaseLink';

# クイックスタート {#quickstart}

## 始める前に {#before-you-begin}

**目的：** Go、PHP、Python、Rust、TypeScript のいずれかでサービスモードのワークフローを一つ実行し、完了した永続結果を読み取ります。

**所要時間：** ランタイムの準備後、約 15 分です。

**完了の目印：** 選んだ SDK が Worker とワークフローを開始し、ワークフロー ID、`status=completed`、`Hello, <language>!` を出力します。

**必要なもの：**

- `curl` とターミナル
- セルフホストのローカル手順に使う Docker
- 次のいずれかの言語ツールチェーン：Go 1.26 または 1.27、PHP 8.1+ と Composer、
  Python 3.10+、Rust 1.86+、Node.js 22.18+

サービスモードに Laravel は不要です。

:::tip Laravel 組み込みモードや Workflow v1 から移行する場合

このクイックスタートはサービスモードです。Worker は Durable Workflow Server に接続します。Laravel 組み込みライブラリ（`durable-workflow/workflow`）は凍結されており、セキュリティ修正は提供されますが、新機能は追加されません。既存の Laravel アプリケーションを移行するには、[Laravel アプリをサービスモードへ移行する](/docs/laravel-adoption/)に従ってください。すでに進行中の実行は、開始した場所で最後まで完了します。

:::

## 1. ローカルのサービスモードを準備する {#1-prepare-for-local-service-mode}

セルフホスト Server を使います。Server 3.52.1 以降では、`DW_WATERLINE_ENABLED=true` を設定すると組み込みの Waterline 運用 UI が有効になります。

以下の実行可能なソースはローカルのセルフホスト Server を使うため、アカウントやソースのチェックアウトなしで試せます。

## 2. ローカル Server を起動する {#2-start-the-local-server}

固定バージョンのセットアップを開いて実行してください。ソースを必要としないネイティブ Server を、SQLite と開発用トークンで起動します。

<details>
<summary>固定バージョンの Server イメージを起動する</summary>

<!-- docs-example id="quickstart.server.setup" -->
```bash
export DW_SERVER_IMAGE=%%artifact.serverDockerHubImage%%
export DW_AUTH_TOKEN=dev-token

docker volume create durable-workflow-quickstart

docker rm -f durable-workflow-server >/dev/null 2>&1 || true
docker run -d --name durable-workflow-server \
  -p 127.0.0.1:8080:8080 \
  -v durable-workflow-quickstart:/app/database \
  -e DW_AUTH_TOKEN="$DW_AUTH_TOKEN" \
  "$DW_SERVER_IMAGE"

until curl -sf http://localhost:8080/api/ready >/dev/null; do sleep 1; done
curl -H "Authorization: Bearer $DW_AUTH_TOKEN" \
  http://localhost:8080/api/cluster/info
```

</details>

API はこのマシンのループバックアドレスだけに公開されます。`dev-token` はこのローカル演習専用です。意図的にリモートアクセスを許可する場合は、独自の認証情報、TLS、ネットワークアクセス制御を設定した [Compose デプロイ](/docs/polyglot/server/#published-image--compose)を使用してください。

ネイティブ Server は単一のプロセスです。初回起動時に、マウントしたボリューム内に SQLite スキーマと `default` 名前空間を作成し、SDK Worker が停止していても、永続タイマーとスケジュールの発火やメンテナンス処理を自ら実行します。実行が必要なブートストラップコマンド、キュー Worker、スケジューラーはありません。`DW_AUTH_TOKEN` がないと Server は起動を拒否します。

**期待する結果：** readiness リクエストが成功し、クラスタ情報がバージョン `%%artifact.serverVersion%%` の `"implementation":"rust"` を報告します。一つの言語の手順を終えるまで、そのまま実行しておいてください。

## 3. 一つの言語を選ぶ {#choose-one-language}

どのタブも、いま起動した Server に対して同じ greeter ワークフローを実行します。選んだタブだけを表示するので、ほかのプログラムを読み飛ばさずに一つの手順に集中できます。

<Tabs groupId="quickstart-language" className="quickstart-language-tabs">
<TabItem value="go" label="Go" default>

必要な環境：Go 1.26 または 1.27。この例は、一つの Go プロセスで Worker とクライアントを動かします。

1. **SDK をインストールします。**

<!-- docs-example id="quickstart.go.install" -->
```bash
mkdir durable-workflow-go-quickstart
cd durable-workflow-go-quickstart
go mod init durable-workflow-go-quickstart
go get %%artifact.goModulePin%%
```

2. **Worker とクライアントを作成して実行します。** 完全なプログラムを開いてください。最後のコマンドでコンパイルして実行します。

<details>
<summary>そのまま実行できる Go の完全なソース</summary>

<!-- docs-example id="quickstart.go.greeter" -->
```bash
cat > main.go <<'GO'
package main

import (
	"context"
	"crypto/rand"
	"encoding/json"
	"fmt"
	"log"
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/client"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type greetInput struct {
	Name string `json:"name"`
}

type greeting struct {
	Greeting string `json:"greeting"`
	Language string `json:"language"`
}

var (
	greeter = dw.Workflow[greetInput, greeting]("quickstart.greeter")
	greet   = dw.Activity[greetInput, greeting]("quickstart.greet")
)

func main() {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	const endpoint, token, taskQueue = "http://localhost:8080", "dev-token", "quickstart-go"

	var registry worker.Registry
	if err := worker.RegisterActivity(&registry, greet,
		func(_ context.Context, input greetInput) (greeting, error) {
			return greeting{Greeting: "Hello, " + input.Name + "!", Language: "go"}, nil
		}); err != nil {
		log.Fatal(err)
	}
	if err := worker.RegisterWorkflow(&registry, greeter,
		func(ctx workflow.Context, input greetInput) (greeting, error) {
			return workflow.CallActivity(ctx, greet, input)
		}); err != nil {
		log.Fatal(err)
	}

	w := worker.New(&registry, worker.Config{
		Endpoint: endpoint, Token: token, TaskQueue: taskQueue,
		WorkerID: "quickstart-go-worker",
	})
	go func() {
		if err := w.Run(ctx); err != nil && ctx.Err() == nil {
			log.Print(err)
		}
	}()
	defer w.Stop(context.Background())

	sdk, err := client.New(client.Config{Endpoint: endpoint, Token: token})
	if err != nil {
		log.Fatal(err)
	}
	handle, err := client.Start(ctx, sdk, greeter, client.StartOptions{
		WorkflowID: "quickstart-go-greeter-" + rand.Text()[:8],
		TaskQueue:  taskQueue,
	}, greetInput{Name: "Go"})
	if err != nil {
		log.Fatal(err)
	}

	result, err := handle.Result(ctx)
	if err != nil {
		log.Fatal(err)
	}
	execution, err := handle.Describe(ctx)
	if err != nil {
		log.Fatal(err)
	}

	encoded, err := json.Marshal(result)
	if err != nil {
		log.Fatal(err)
	}
	fmt.Printf("workflow_id=%s\n", execution.WorkflowID)
	fmt.Printf("status=%s\n", execution.Status)
	fmt.Printf("result=%s\n", encoded)
}
GO

go run .
```

</details>

**期待する結果：** `status=completed` と、`"greeting":"Hello, Go!"` を含む JSON の結果です。プログラムはワークフローの結果を待ち、Worker を停止する前に Server から実行の永続状態を読み取ります。

次は [Go SDK ガイド](/docs/polyglot/go/)へ進んでください。

</TabItem>
<TabItem value="php" label="PHP">

必要な環境：PHP 8.1 以降と Composer。この手順は、フレームワークに依存しない `durable-workflow/sdk` パッケージを使います。

1. **SDK をインストールします。**

<!-- docs-example id="quickstart.php.install" -->
```bash
mkdir durable-workflow-php-quickstart
cd durable-workflow-php-quickstart
composer require %%artifact.phpSdkComposerPackage%%
```

2. **Worker とクライアントを追加します。** 完全なソースを開き、二つのファイルを新しいプロジェクトへコピーします。

<details>
<summary>そのまま実行できる PHP の完全なソース</summary>

Worker は、専用のタスクキューにワークフロー型とアクティビティ型を一つずつ登録します。

<!-- docs-example id="quickstart.php.worker" -->
```bash
cat > worker.php <<'PHP'
<?php

declare(strict_types=1);

require __DIR__.'/vendor/autoload.php';

use DurableWorkflow\Client;
use DurableWorkflow\Worker;
use DurableWorkflow\Worker\ActivityContext;
use DurableWorkflow\Worker\WorkflowContext;

$client = new Client('http://localhost:8080', token: 'dev-token');
$worker = new Worker($client, 'quickstart-php');

$worker->registerActivity(
    'quickstart.greet',
    static fn (ActivityContext $context, string $name): string => "Hello, {$name}!",
);

$worker->registerWorkflow(
    'quickstart.greeter',
    static function (WorkflowContext $context, string $name): array {
        $greeting = $context->activity('quickstart.greet', [$name]);

        return ['greeting' => $greeting, 'language' => 'php'];
    },
);

$worker->run();
PHP
```

#### クライアントと結果の読み取り {#client-and-result-reader}

クライアントは一意の名前のワークフローを開始し、選んだ実行の完了を待って、Server に保存された永続的な終端状態を読み取ります。

<!-- docs-example id="quickstart.php.client" -->
```bash
cat > start.php <<'PHP'
<?php

declare(strict_types=1);

require __DIR__.'/vendor/autoload.php';

use DurableWorkflow\Client;

$client = new Client('http://localhost:8080', token: 'dev-token');
$workflowId = 'quickstart-php-greeter-'.bin2hex(random_bytes(4));
$handle = $client->startWorkflow(
    workflowType: 'quickstart.greeter',
    workflowId: $workflowId,
    taskQueue: 'quickstart-php',
    input: ['PHP'],
);

$result = $handle->result(timeoutSeconds: 30);
$execution = $handle->describeSelectedRun();

echo "workflow_id={$execution->workflowId}\n";
echo "status={$execution->status}\n";
echo 'result='.json_encode($result, JSON_THROW_ON_ERROR)."\n";
PHP
```

</details>

3. **Worker とクライアントを実行します。**

<!-- docs-example id="quickstart.php.run" -->
```bash
php worker.php > quickstart-worker.log 2>&1 &
export QUICKSTART_WORKER_PID=$!
trap 'kill "$QUICKSTART_WORKER_PID" 2>/dev/null || true' EXIT

php start.php

kill "$QUICKSTART_WORKER_PID" 2>/dev/null || true
trap - EXIT
```

**期待する結果：** `status=completed` と、`"greeting":"Hello, PHP!"` を含む結果です。Laravel を使わず、独立した PHP Worker を実行して、永続結果を確認できました。

次は [PHP SDK ガイド](/docs/polyglot/php/)へ進んでください。

</TabItem>
<TabItem value="python" label="Python">

必要な環境：Python 3.10 以降。このプログラムは Worker とクライアントを同じプロセスで動かしますが、公開 Worker API とコントロールプレーン API を通じて Server と通信します。

1. **SDK をインストールします。**

   上のマニフェストに記載された <PythonPackageReleaseLink authority="qualified">Python SDK の安定版</PythonPackageReleaseLink>を使います。マニフェストから生成する正確なバージョン指定により、この実行手順は文書化された安定版の系列にとどまります。

<!-- docs-example id="quickstart.python.install" -->
```bash
mkdir durable-workflow-python-quickstart
cd durable-workflow-python-quickstart

python3 -m venv .venv
. .venv/bin/activate
pip install %%artifact.pythonPackagePin%%
```

2. **Worker とクライアントを作成して実行します。** 完全なプログラムを開いてください。最後のコマンドで実行します。

<details>
<summary>そのまま実行できる Python の完全なソース</summary>

<!-- docs-example id="quickstart.python.greeter" -->
```bash
cat > greeter.py <<'PY'
import asyncio
import time

from durable_workflow import Client, Worker, activity, workflow


@activity.defn(name="quickstart.greet")
async def greet(name: str) -> dict:
    return {"greeting": f"Hello, {name}!", "language": "python"}


@workflow.defn(name="quickstart.greeter")
class GreeterWorkflow:
    def run(self, ctx, name):
        return (yield ctx.schedule_activity("quickstart.greet", [name]))


async def main():
    workflow_id = f"quickstart-python-greeter-{int(time.time())}"

    async with Client(
        "http://localhost:8080",
        token="dev-token",
        namespace="default",
    ) as client:
        handle = await client.start_workflow(
            workflow_type="quickstart.greeter",
            task_queue="quickstart-python",
            workflow_id=workflow_id,
            input=["Python"],
        )

        worker = Worker(
            client,
            task_queue="quickstart-python",
            workflows=[GreeterWorkflow],
            activities=[greet],
        )
        await worker.run_until(workflow_id=workflow_id, timeout=30.0)

        result = await handle.result(timeout=10.0)
        execution = await handle.describe_run()

    print(f"workflow_id={execution.workflow_id}")
    print(f"status={execution.status}")
    print(f"result={result}")


asyncio.run(main())
PY

python greeter.py
```

</details>

**期待する結果：** `status=completed` と、`Hello, Python!` を含む結果です。最後の二つの SDK 呼び出しは、選んだ実行の結果と永続的な終端状態を Server から読み取ります。

次は [Python SDK ガイド](/docs/polyglot/python/)へ進んでください。

</TabItem>
<TabItem value="rust" label="Rust">

必要な環境：Rust 1.86 以降。この例は、同じ Tokio プロセスでネイティブ Worker とクライアントを動かします。

1. **SDK をインストールします。**

<!-- docs-example id="quickstart.rust.install" -->
```bash
cargo new durable-workflow-rust-quickstart
cd durable-workflow-rust-quickstart
%%artifact.rustCargoAddCommand%%
cargo add tokio --features macros,rt-multi-thread,time
```

2. **Worker とクライアントを作成して実行します。** 完全なプログラムを開いてください。最後のコマンドでコンパイルして実行します。

<details>
<summary>そのまま実行できる Rust の完全なソース</summary>

<!-- docs-example id="quickstart.rust.greeter" -->
```bash
cat > src/main.rs <<'RS'
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use durable_workflow::{json, Client, Result, Worker, WorkflowResultOptions};

#[tokio::main]
async fn main() -> Result<()> {
    let client = Client::builder("http://localhost:8080")
        .token(Some("dev-token".to_string()))
        .namespace("default")
        .build()?;
    let task_queue = "quickstart-rust";
    let mut worker = Worker::new(client.clone(), task_queue);

    worker.register_activity("quickstart.greet", |_context, arguments| async move {
        let name = arguments
            .get(0)
            .and_then(|value| value.as_str())
            .unwrap_or("Rust");
        Ok(json!({"greeting": format!("Hello, {name}!"), "language": "rust"}))
    });

    worker.register_workflow("quickstart.greeter", |context, input| async move {
        let name = input.get(0).and_then(|value| value.as_str()).unwrap_or("Rust");
        context.activity("quickstart.greet", json!([name])).await
    });

    worker.register().await?;
    let workflow_id = format!("quickstart-rust-greeter-{}", unique_suffix());
    let handle = client
        .start_workflow(
            "quickstart.greeter",
            task_queue,
            &workflow_id,
            json!(["Rust"]),
        )
        .await?;

    let watcher = handle.clone();
    worker
        .run_until(async move {
            loop {
                if watcher.describe().await.is_ok_and(|run| run.is_terminal()) {
                    break;
                }
                tokio::time::sleep(Duration::from_millis(500)).await;
            }
        })
        .await?;

    let result = handle.result(WorkflowResultOptions::default()).await?;
    let execution = handle.describe_selected_run().await?;

    println!("workflow_id={workflow_id}");
    println!("status={}", execution.status.as_deref().unwrap_or("unknown"));
    println!("result={result}");
    Ok(())
}

fn unique_suffix() -> u128 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis()
}
RS

cargo run
```

</details>

**期待する結果：** `status=completed` と、`"greeting":"Hello, Rust!"` を含む JSON の結果です。Worker が実行を終えるのを待ってから、選んだ実行の永続状態とデコードされた結果を読み取ります。

次は [Rust SDK ガイド](/docs/polyglot/rust/)へ進んでください。

</TabItem>
<TabItem value="typescript" label="TypeScript">

必要な環境：Node.js 22.18 以降。この例は、同じ Node.js プロセスで Worker とクライアントを動かします。Node.js は型を取り除いて TypeScript ファイルを直接実行するため、ビルド手順はありません。

1. **SDK をインストールします。**

<!-- docs-example id="quickstart.typescript.install" -->
```bash
mkdir durable-workflow-typescript-quickstart
cd durable-workflow-typescript-quickstart
npm init -y
npm pkg set type=module
%%artifact.typescriptNpmInstallCommand%%
```

2. **Worker とクライアントを作成して実行します。** 完全なプログラムを開いてください。最後のコマンドで実行します。

<details>
<summary>そのまま実行できる TypeScript の完全なソース</summary>

<!-- docs-example id="quickstart.typescript.greeter" -->
```bash
cat > main.ts <<'TS'
import { Client } from '@durable-workflow/sdk/client';
import { implementActivity, Worker } from '@durable-workflow/sdk/worker';
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

type Greeting = { greeting: string; language: string };

const greet = defineActivity<[name: string], Greeting>('quickstart.greet');
const greeter = defineWorkflow('quickstart.greeter', async (ctx, name: string) => ctx.activity(greet, name));

const endpoint = 'http://localhost:8080';
const token = 'dev-token';
const taskQueue = 'quickstart-typescript';

const worker = new Worker({
  endpoint,
  token,
  taskQueue,
  workflows: [greeter],
  activities: [
    implementActivity(greet, (_ctx, name) => ({ greeting: `Hello, ${name}!`, language: 'typescript' })),
  ],
});
const stopWorker = new AbortController();
const running = worker.run({ signal: stopWorker.signal });

try {
  const client = new Client({ endpoint, token });
  const handle = await client.start(greeter, {
    workflowId: `quickstart-typescript-greeter-${crypto.randomUUID().slice(0, 8)}`,
    taskQueue,
    args: ['TypeScript'],
  });

  const result = await handle.result({ signal: AbortSignal.timeout(30_000) });
  const execution = await handle.describe();

  console.log(`workflow_id=${execution.workflowId}`);
  console.log(`status=${execution.status}`);
  console.log(`result=${JSON.stringify(result)}`);
} finally {
  stopWorker.abort();
  await running;
}
TS

node main.ts
```

</details>

**期待する結果：** `status=completed` と、`"greeting":"Hello, TypeScript!"` を含む JSON の結果です。プログラムはワークフローの結果を待ち、Server から実行の永続状態を読み取ってから Worker を停止します。

次は [TypeScript SDK ガイド](/docs/polyglot/typescript/)へ進んでください。

</TabItem>
</Tabs>

## 4. ローカル Server を片付ける {#4-clean-up-the-local-server}

ローカル Server を削除します。

```bash
docker rm -f durable-workflow-server
docker volume rm durable-workflow-quickstart
```

## 次のステップ {#next-steps}

- 繰り返しても安全なアクティビティには、すべて[リトライポリシー](/docs/polyglot/activity-options/#default-attempts)を設定します。ポリシーがなければ、アクティビティの試行は 1 回です。
- [機能一覧](/docs/capabilities/)で、選んだランタイムと SDK の対応範囲を確認します。
- サービスモードの [Go SDK](/docs/polyglot/go/)、[PHP SDK](/docs/polyglot/php/)、[Python SDK](/docs/polyglot/python/)、[Rust SDK](/docs/polyglot/rust/)、[TypeScript SDK](/docs/polyglot/typescript/) のガイドへ進みます。
- 既存の Laravel アプリケーションを移行する場合は、[Laravel アプリをサービスモードへ移行する](/docs/laravel-adoption/)に従ってください。
- [クライアントと Worker の機能](/docs/polyglot/cli-python-parity/)で、ライフサイクル、メッセージ、スケジュール、可視性、Worker 実行を比較します。
- 対応するランタイムを[セルフホスト Server](/docs/polyglot/server/) で運用し、シェルでの自動化が役立つ場合は [CLI](/docs/polyglot/cli/) を追加します。
- [Worker の互換性とルーティング](/docs/polyglot/worker-compatibility-routing/)、[build-ID のロールアウト](/docs/polyglot/worker-build-id-rollout/)で、安全なサービス Worker のデプロイを計画します。

リリース検証は、この最初の成功体験のためのガイドとは意図的に分けています。[プラットフォーム適合性テスト](/docs/platform-conformance/)には、認定に使う正確な成果物マトリクス、公開ソースチェック、完全な実行記録、実時間の基準、片付け、機械可読のクイックスタート契約が含まれます。
