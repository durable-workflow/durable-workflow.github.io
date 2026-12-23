---
sidebar_position: 2
title: 快速入门
description: 启动本地 Durable Workflow Server，用 Go、PHP、Python、Rust 或 TypeScript 完成第一个工作流。
tags:
  - quickstart
  - getting-started
  - Go
  - PHP
  - Python
  - Rust
  - TypeScript
keywords:
  - Durable Workflow 快速入门
  - Go SDK 快速入门
  - 独立 PHP SDK 快速入门
  - Python SDK 快速入门
  - Rust SDK 快速入门
  - TypeScript SDK 快速入门
  - 独立 Server Docker 快速入门
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# 快速入门 {#quickstart}

用 Go、PHP、Python、Rust 或 TypeScript 运行你的第一个工作流。除去下载时间，只需几分钟。完成后，工作流已经调用过一个活动，你会拿到它的结果，还能在浏览器中查看这次运行。

## 开始之前 {#before-you-begin}

你需要：

- Docker 和 `curl`
- 一种语言：Go 1.26 或 1.27、PHP 8.1+ 和 Composer、Python 3.10+、Rust 1.89+，或 Node.js 22.18+

:::tip 你在使用 Laravel 吗？

运行本页内容不需要 Laravel。要在 Laravel 应用中使用工作流，请接着阅读 [Laravel 指南](https://php.durable-workflow.com/frameworks/laravel/)。如果你的应用已经在使用较旧的 `durable-workflow/workflow` 包，请[将它迁移到 Server](/docs/laravel-adoption/)。

:::

## 1. 启动 Server {#start-the-local-server}

Server 保存工作流的状态。它是一个容器，SQLite 数据库放在 Docker 卷中。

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

如果没有出现 `The Server is ready.`：

- **Docker 提示无法连接到守护进程或 API：** 请先启动 Docker。
- **`address already in use` 或 `port is already allocated`：** 另一个程序占用了 8080 端口，可能是你之前启动的 Server。`docker ps` 会显示它。停止它，然后重新运行这段命令。
- **一分钟内没有任何反应：** 用 `docker logs durable-workflow-server` 查看原因。

`dev-token` 是你的程序使用的密码。两个 `WATERLINE` 设置会启用第 3 步中的网页，并让你无需 HTTPS 即可登录。Server 只在本机上监听。要供他人使用，请阅读 [Server](/docs/polyglot/server/)。

## 2. 运行工作流 {#choose-one-language}

选择你的语言。每个标签页都是同一个小程序：一个调用单个活动的工作流、一个运行两者的 Worker，以及一个启动工作流并等待结果的客户端。

<Tabs groupId="quickstart-language" className="quickstart-language-tabs">
<TabItem value="go" label="Go" default>

要求：Go 1.26 或 1.27。本示例在同一个 Go 进程中运行 Worker 和客户端。

1. **安装 SDK。**

<!-- docs-example id="quickstart.go.install" -->
```bash
mkdir durable-workflow-go-quickstart
cd durable-workflow-go-quickstart
go mod init durable-workflow-go-quickstart
go get %%artifact.goModulePin%%
```

2. **创建并运行 Worker 和客户端。** 展开完整程序，最后一条命令会编译并运行它。

<details>
<summary>可直接运行的完整 Go 源码</summary>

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

**预期结果：** 输出 `status=completed`，JSON 结果包含 `"greeting":"Hello, Go!"`。程序等待工作流结果，然后在停止 Worker 之前从 Server 读取该运行的持久状态。

接下来阅读 [Go SDK 指南](/docs/polyglot/go/)。

</TabItem>
<TabItem value="php" label="PHP">

要求：PHP 8.1 或更高版本，以及 Composer。这里使用不依赖框架的 `durable-workflow/sdk` 包。

1. **安装 SDK。**

<!-- docs-example id="quickstart.php.install" -->
```bash
mkdir durable-workflow-php-quickstart
cd durable-workflow-php-quickstart
composer require %%artifact.phpSdkComposerPackage%%
```

2. **添加 Worker 和客户端。** 展开完整源码，将两个文件复制到新项目中。

<details>
<summary>可直接运行的完整 PHP 源码</summary>

Worker 在自己的任务队列上注册一种工作流类型和一种活动类型。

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

#### 客户端与结果读取 {#client-and-result-reader}

客户端启动一个名称唯一的工作流，等待该运行完成，然后读取 Server 保存的持久终态。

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

3. **运行 Worker 和客户端。**

<!-- docs-example id="quickstart.php.run" -->
```bash
php worker.php > quickstart-worker.log 2>&1 &
export QUICKSTART_WORKER_PID=$!
trap 'kill "$QUICKSTART_WORKER_PID" 2>/dev/null || true' EXIT

php start.php

kill "$QUICKSTART_WORKER_PID" 2>/dev/null || true
trap - EXIT
```

**预期结果：** 输出 `status=completed`，结果包含 `"greeting":"Hello, PHP!"`。你已在没有 Laravel 的情况下运行独立 PHP Worker，并读取其持久结果。

接下来阅读 [PHP SDK 指南](/docs/polyglot/php/)。

</TabItem>
<TabItem value="python" label="Python">

要求：Python 3.10 或更高版本。如果 Python 版本过旧，pip 会显示 `No matching distribution found`。程序将 Worker 和客户端放在同一进程中，但它们仍通过公开的 Worker API 和控制平面 API 与 Server 通信。在 Debian 和 Ubuntu 上，请先安装 `python3-venv`：`sudo apt install python3-venv`。

1. **安装 SDK。**

<!-- docs-example id="quickstart.python.install" -->
```bash
mkdir durable-workflow-python-quickstart
cd durable-workflow-python-quickstart

python3 -m venv .venv
. .venv/bin/activate
pip install %%artifact.pythonPackagePin%%
```

2. **创建并运行 Worker 和客户端。** 展开完整程序，最后一条命令会运行它。

<details>
<summary>可直接运行的完整 Python 源码</summary>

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

**预期结果：** 输出 `status=completed`，结果包含 `Hello, Python!`。最后两次 SDK 调用从 Server 读取该运行的结果和持久终态。

接下来阅读 [Python SDK 指南](/docs/polyglot/python/)。

</TabItem>
<TabItem value="rust" label="Rust">

要求：Rust 1.89 或更高版本。此示例在同一个 Tokio 进程中运行原生 Worker 和客户端。

1. **安装 SDK。**

<!-- docs-example id="quickstart.rust.install" -->
```bash
cargo new durable-workflow-rust-quickstart
cd durable-workflow-rust-quickstart
%%artifact.rustCargoAddCommand%%
cargo add tokio --features macros,rt-multi-thread,time
```

2. **创建并运行 Worker 和客户端。** 展开完整程序，最后一条命令会编译并运行它。

<details>
<summary>可直接运行的完整 Rust 源码</summary>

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

**预期结果：** 输出 `status=completed`，JSON 结果包含 `"greeting":"Hello, Rust!"`。示例等待 Worker 完成运行，然后读取该运行的持久状态和解码后的结果。

接下来阅读 [Rust SDK 指南](/docs/polyglot/rust/)。

</TabItem>
<TabItem value="typescript" label="TypeScript">

要求：Node.js 22.18 或更高版本。版本过旧时，程序会停止并显示 `Unknown file extension ".ts"`。此示例在同一个 Node.js 进程中运行 Worker 和客户端。Node.js 通过去除类型直接运行 TypeScript 文件，因此无需构建步骤。

1. **安装 SDK。**

<!-- docs-example id="quickstart.typescript.install" -->
```bash
mkdir durable-workflow-typescript-quickstart
cd durable-workflow-typescript-quickstart
npm init -y
npm pkg set type=module
%%artifact.typescriptNpmInstallCommand%%
```

2. **创建并运行 Worker 和客户端。** 展开完整程序，最后一条命令会运行它。

<details>
<summary>可直接运行的完整 TypeScript 源码</summary>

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

**预期结果：** 输出 `status=completed`，JSON 结果包含 `"greeting":"Hello, TypeScript!"`。程序等待工作流结果，再从 Server 读取运行的持久状态，然后停止其 Worker。

接下来阅读 [TypeScript SDK 指南](/docs/polyglot/typescript/)。

</TabItem>
</Tabs>

在每个标签页中，活动的单次尝试限时 10 秒，最多尝试三次。请为你自己的活动也设置这两项。没有重试策略时，活动只尝试一次，一次失败或一个 Worker 丢失就会结束工作流。对于不能重复发生的操作，重试之前请先阅读[活动选项](/docs/defining-workflows/activities/#options)。

## 3. 在浏览器中查看运行 {#waterline}

打开 [http://localhost:8080/waterline/](http://localhost:8080/waterline/)，用 `dev-token` 登录。Waterline 会列出你的运行，状态为已完成。打开它，可以看到输入、结果以及中间的每一步。

## 4. 清理 {#clean-up}

要继续做[你的第二个工作流](/docs/second-workflow/)吗？那就留着 Server，那里还要用到它。否则，用以下命令删除 Server 及其存储的所有内容：

```bash
docker rm -f durable-workflow-server
docker volume rm durable-workflow-quickstart
```

## 下一步 {#next-steps}

- 继续完成[你的第二个工作流](/docs/second-workflow/)：重试、来自外部的审批、Worker 重启和代码更改。
- 阅读你所用语言的指南：[Go](/docs/polyglot/go/)、[PHP](/docs/polyglot/php/)、[Python](/docs/polyglot/python/)、[Rust](/docs/polyglot/rust/) 或 [TypeScript](/docs/polyglot/typescript/)。
- 用 [CLI](/docs/polyglot/cli/) 在终端中启动、查看工作流并向其发送信号。如果某个运行停滞不前，`dw debug workflow <workflow-id>` 会说明原因。
- 对于 shell 脚本或 CI 任务，[`dw scaffold`](/docs/polyglot/worker-without-sdk/) 可以用 Bash 或 Python 生成一个不需要 SDK 的 Worker。
- 配合 PostgreSQL 或 MySQL 运行 [Server](/docs/polyglot/server/)，供多台机器使用。
- 更改仍有未完成运行的工作流之前，请阅读[在运行未关闭时修改工作流](/docs/features/versioning/)。
