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

# クイックスタート {#quickstart}

Go、PHP、Python、Rust、TypeScript のいずれかで、最初のワークフローを実行します。ダウンロードを除けば数分で終わります。最後には、ワークフローがアクティビティを呼び出してその結果を返し、実行の様子をブラウザーで確認できます。

## 始める前に {#before-you-begin}

必要なもの：

- Docker と `curl`
- いずれか一つの言語：Go 1.26 または 1.27、PHP 8.1+ と Composer、Python 3.10+、
  Rust 1.89+、Node.js 22.18+

:::tip Laravel を使っていますか？

このページは Laravel がなくても実行できます。Laravel アプリケーションでワークフローを使うには、[Laravel ガイド](https://php.durable-workflow.com/frameworks/laravel/)へ進んでください。以前の `durable-workflow/workflow` パッケージをすでに使っている場合は、[Server へ移行](/docs/laravel-adoption/)してください。

:::

## 1. Server を起動する {#start-the-local-server}

Server は、ワークフローの状態を保存します。コンテナは一つで、SQLite データベースを Docker ボリュームに置きます。

<!-- docs-example id="quickstart.server.setup" -->
```bash
docker rm -f durable-workflow-server >/dev/null 2>&1 || true
docker run -d --name durable-workflow-server \
  -p 127.0.0.1:8080:8080 \
  -v durable-workflow-quickstart:/app/database \
  -e DW_AUTH_TOKEN=dev-token \
  -e DW_WATERLINE_ENABLED=true \
  -e DW_WATERLINE_COOKIE_SECURE=false \
  %%artifact.serverDockerHubImage%% &&
until curl -sf http://localhost:8080/api/ready >/dev/null; do sleep 1; done &&
echo "The Server is ready."
```

`The Server is ready.` が表示されない場合は、次を確認してください。

- **Docker がデーモンまたは API に接続できないと表示する:** 先に Docker を起動してください。
- **`address already in use` または `port is already allocated`:** 別のプログラムがポート 8080 を使っています。以前に起動した Server かもしれません。`docker ps` で確認できます。それを停止してから、このブロックをもう一度実行してください。
- **1 分たっても何も起こらない:** `docker logs durable-workflow-server` で原因を確認できます。

`dev-token` は、プログラムが使うパスワードです。二つの `WATERLINE` 設定は、手順 3 の Web ページを有効にし、HTTPS なしでサインインできるようにします。Server はこのマシンからの接続だけを受け付けます。ほかの人も使えるように運用するには、[Server](/docs/polyglot/server/) を読んでください。

## 2. ワークフローを実行する {#choose-one-language}

言語を選んでください。どのタブも同じ小さなプログラムです。アクティビティを一つ呼び出すワークフロー、その両方を実行する Worker、ワークフローを開始して結果を待つクライアントでできています。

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
			return workflow.CallActivityWithOptions(ctx, greet, input, workflow.ActivityOptions{
				StartToCloseTimeout: 10 * time.Second,
				RetryPolicy:         &workflow.ActivityRetryPolicy{MaxAttempts: 3},
			})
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
        $greeting = $context->activity('quickstart.greet', [$name], [
            'start_to_close_timeout' => 10,
            'retry_policy' => ['max_attempts' => 3],
        ]);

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

必要な環境：Python 3.10 以降。古い Python では、pip が `No matching distribution found` と表示します。このプログラムは Worker とクライアントを同じプロセスで動かしますが、公開 Worker API とコントロールプレーン API を通じて Server と通信します。Debian と Ubuntu では、先に `python3-venv` をインストールしてください：`sudo apt install python3-venv`。

1. **SDK をインストールします。**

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

from durable_workflow import ActivityRetryPolicy, Client, Worker, activity, workflow


@activity.defn(name="quickstart.greet")
async def greet(name: str) -> dict:
    return {"greeting": f"Hello, {name}!", "language": "python"}


@workflow.defn(name="quickstart.greeter")
class GreeterWorkflow:
    def run(self, ctx, name):
        greeting = yield ctx.schedule_activity(
            "quickstart.greet",
            [name],
            start_to_close_timeout=10,
            retry_policy=ActivityRetryPolicy(max_attempts=3),
        )
        return greeting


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

必要な環境：Rust 1.89 以降。この例は、同じ Tokio プロセスでネイティブ Worker とクライアントを動かします。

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

use durable_workflow::{
    ActivityOptions, ActivityRetryPolicy, Client, Result, Worker, WorkflowResultOptions, json,
};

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
        let name = input
            .get(0)
            .and_then(|value| value.as_str())
            .unwrap_or("Rust");
        let options = ActivityOptions::new()
            .start_to_close_timeout(Duration::from_secs(10))
            .retry_policy(ActivityRetryPolicy::new(3));
        context
            .activity_with_options("quickstart.greet", options, json!([name]))
            .await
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
    println!(
        "status={}",
        execution.status.as_deref().unwrap_or("unknown")
    );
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

必要な環境：Node.js 22.18 以降。古いバージョンでは `Unknown file extension ".ts"` と表示されて止まります。この例は、同じ Node.js プロセスで Worker とクライアントを動かします。Node.js は型を取り除いて TypeScript ファイルを直接実行するため、ビルド手順はありません。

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
import { defineActivity, defineWorkflow, withActivityOptions } from '@durable-workflow/sdk/workflow';

type Greeting = { greeting: string; language: string };

const greet = defineActivity<[name: string], Greeting>('quickstart.greet');
const greetOptions = { startToCloseTimeout: 10, retryPolicy: { maxAttempts: 3 } };
const greeter = defineWorkflow('quickstart.greeter', async (ctx, name: string) =>
  ctx.activity(withActivityOptions(greet, greetOptions), name));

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

  const result = await handle.result({ timeoutMs: 30_000 });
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

どのタブのアクティビティも、1 回の試行は 10 秒まで、試行は 3 回までに設定されています。自分のアクティビティにも両方を設定してください。リトライポリシーがないと試行は 1 回だけで、一度の失敗や Worker の停止でワークフローが終わってしまいます。二度実行されると困る処理をリトライする前に、[アクティビティオプション](/docs/defining-workflows/activities/#options)を読んでください。

## 3. 実行をブラウザーで確認する {#waterline}

[http://localhost:8080/waterline/](http://localhost:8080/waterline/) を開き、`dev-token` でサインインします。Waterline の一覧に、先ほどの実行が完了済みとして表示されます。開くと、入力、結果、途中のすべてのステップを確認できます。

## 4. 片付ける {#clean-up}

このまま [2 つ目のワークフロー](/docs/second-workflow/)へ進む場合は、そこで使うので Server を残しておいてください。進まない場合は、次のコマンドで Server と保存されたデータをすべて削除します。

```bash
docker rm -f durable-workflow-server
docker volume rm durable-workflow-quickstart
```

## 次のステップ {#next-steps}

- [2 つ目のワークフロー](/docs/second-workflow/)へ進みます。リトライ、外部からの承認、Worker の再起動、コードの変更を扱います。
- 言語別のガイドを読みます：[Go](/docs/polyglot/go/)、[PHP](/docs/polyglot/php/)、[Python](/docs/polyglot/python/)、[Rust](/docs/polyglot/rust/)、[TypeScript](/docs/polyglot/typescript/)。
- [CLI](/docs/polyglot/cli/) を使い、ターミナルからワークフローを開始、確認し、シグナルを送ります。実行が進まないときは、`dw debug workflow <workflow-id>` で理由がわかります。
- シェルスクリプトや CI ジョブには、[`dw scaffold`](/docs/polyglot/worker-without-sdk/) で、SDK の要らない Worker を Bash または Python で生成できます。
- [Server](/docs/polyglot/server/) を PostgreSQL または MySQL とともに、複数のマシン向けに運用します。
- 完了していない実行があるワークフローを変更する前に、[実行が開いている間にワークフローを変更する](/docs/features/versioning/)を読んでください。
