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
import PythonPackageReleaseLink from '@site/src/components/PythonPackageReleaseLink';

# 快速入门 {#quickstart}

## 开始之前 {#before-you-begin}

**目标：** 用 Go、PHP、Python、Rust 或 TypeScript 运行一个服务模式工作流，并读取已完成的持久结果。

**预计时间：** 运行时就绪后约 15 分钟。

**完成标志：** 所选 SDK 启动 Worker 和工作流，然后输出工作流 ID、`status=completed` 和 `Hello, <language>!`。

**前提条件：**

- `curl` 和终端
- 用于自托管本地路径的 Docker
- 一种语言工具链：Go 1.26 或 1.27、PHP 8.1+ 和 Composer、Python 3.10+、Rust 1.86+，或 Node.js 22.18+

服务模式不需要 Laravel。

:::tip 从 Laravel 嵌入式模式或 Workflow v1 迁移？

本快速入门采用服务模式：你的 Worker 连接到 Durable Workflow Server。嵌入式 Laravel 库（`durable-workflow/workflow`）已冻结，只获得安全修复，不再增加新功能。如需迁移现有 Laravel 应用，请按照[将 Laravel 应用迁移到服务模式](/docs/laravel-adoption/)操作。正在运行的工作流会在原来的位置继续运行直到完成。

:::

## 1. 准备本地服务模式 {#1-prepare-for-local-service-mode}

使用自托管 Server。自 Server 3.52.1 起，设置 `DW_WATERLINE_ENABLED=true` 即可启用其内置的 Waterline 操作界面。

下面的可运行源码使用本地自托管 Server，因此无需账号或检出源码即可完成练习。

## 2. 启动本地 Server {#2-start-the-local-server}

展开并运行固定版本的安装步骤。它会启动一个无需源码、使用 SQLite 和开发令牌的原生 Server。

<details>
<summary>启动固定版本的 Server 镜像</summary>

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

API 仅绑定到本机的回环地址。`dev-token` 只用于这个本地示例。如需远程访问，请使用配置了独立凭据、TLS 和网络访问控制的 [Compose 部署](/docs/polyglot/server/#published-image--compose)。

原生 Server 是单个进程。首次启动时，它会在挂载的卷中创建 SQLite 模式和 `default` 命名空间，并自行触发持久定时器和计划、执行维护任务，即使 SDK Worker 已停止也是如此。无需运行引导命令、队列 Worker 或调度器。未设置 `DW_AUTH_TOKEN` 时，Server 会拒绝启动。

**预期结果：** 就绪请求成功，集群信息报告 `"implementation":"rust"`，版本为 `%%artifact.serverVersion%%`。完成一种语言的入门路径前，请保持 Server 运行。

## 3. 选择一种语言 {#choose-one-language}

每个标签页都针对刚启动的 Server 运行同一个 greeter 工作流。页面只显示选中的标签页，你可以专注于一条路径，无需滚动浏览其他程序。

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
        $greeting = $context->activity('quickstart.greet', [$name]);

        return ['greeting' => $greeting, 'language' => 'php'];
    },
);

$worker->run();
PHP
```

#### 客户端与结果读取 {#client-and-result-reader}

客户端启动一个名称唯一的工作流，等待所选运行完成，然后读取 Server 保存的持久终态。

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

要求：Python 3.10 或更高版本。程序将 Worker 和客户端放在同一进程中，但它们仍通过公开的 Worker API 和控制平面 API 与 Server 通信。

1. **安装 SDK。**

   使用上方版本清单列出的 <PythonPackageReleaseLink authority="qualified">Python SDK 稳定版本</PythonPackageReleaseLink>。生成的精确版本要求让这条可执行路径使用文档指定的稳定版本。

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

**预期结果：** 输出 `status=completed`，结果包含 `Hello, Python!`。最后两次 SDK 调用从 Server 读取所选运行的结果和持久终态。

接下来阅读 [Python SDK 指南](/docs/polyglot/python/)。

</TabItem>
<TabItem value="rust" label="Rust">

要求：Rust 1.86 或更高版本。此示例在同一个 Tokio 进程中运行原生 Worker 和客户端。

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

**预期结果：** 输出 `status=completed`，JSON 结果包含 `"greeting":"Hello, Rust!"`。示例等待 Worker 完成运行，然后读取所选运行的持久状态和解码后的结果。

接下来阅读 [Rust SDK 指南](/docs/polyglot/rust/)。

</TabItem>
<TabItem value="typescript" label="TypeScript">

要求：Node.js 22.18 或更高版本。此示例在同一个 Node.js 进程中运行 Worker 和客户端。Node.js 通过去除类型直接运行 TypeScript 文件，因此无需构建步骤。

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

**预期结果：** 输出 `status=completed`，JSON 结果包含 `"greeting":"Hello, TypeScript!"`。程序等待工作流结果，再从 Server 读取运行的持久状态，然后停止其 Worker。

接下来阅读 [TypeScript SDK 指南](/docs/polyglot/typescript/)。

</TabItem>
</Tabs>

## 4. 清理本地 Server {#4-clean-up-the-local-server}

删除本地 Server：

```bash
docker rm -f durable-workflow-server
docker volume rm durable-workflow-quickstart
```

## 下一步 {#next-steps}

- 为每个可以安全重复的活动设置[重试策略](/docs/polyglot/activity-options/#default-attempts)。没有重试策略时，活动只有一次尝试。
- 在[能力索引](/docs/capabilities/)中检查所选运行时和 SDK 的支持范围。
- 继续阅读服务模式的 [Go SDK](/docs/polyglot/go/)、[PHP SDK](/docs/polyglot/php/)、[Python SDK](/docs/polyglot/python/)、[Rust SDK](/docs/polyglot/rust/)或 [TypeScript SDK](/docs/polyglot/typescript/)指南。
- 要迁移现有的 Laravel 应用？请按照[将 Laravel 应用迁移到服务模式](/docs/laravel-adoption/)操作。
- 在[客户端与 Worker 能力](/docs/polyglot/cli-python-parity/)中比较生命周期、消息、调度、可见性和 Worker 执行。
- 通过[自托管 Server](/docs/polyglot/server/)运维对应的运行时；需要 shell 自动化时，再添加 [CLI](/docs/polyglot/cli/)。
- 用 [Worker 兼容性与路由](/docs/polyglot/worker-compatibility-routing/)和 [build-ID 发布](/docs/polyglot/worker-build-id-rollout/)规划安全的服务 Worker 部署。

版本发布验证有独立指南。[平台一致性测试套件](/docs/platform-conformance/)包含用于认证的精确制品矩阵、公开源码检查、完整执行记录、实际耗时标准、清理步骤和机器可读的快速入门契约。
