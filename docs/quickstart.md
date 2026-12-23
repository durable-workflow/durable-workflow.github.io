---
sidebar_position: 2
title: Quickstart
description: Start a local Durable Workflow Server and complete a first workflow from Go, PHP, Python, Rust, or TypeScript.
tags:
  - quickstart
  - getting-started
  - Go
  - PHP
  - Python
  - Rust
  - TypeScript
keywords:
  - Durable Workflow quickstart
  - Go SDK quickstart
  - standalone PHP SDK quickstart
  - Python SDK quickstart
  - Rust SDK quickstart
  - TypeScript SDK quickstart
  - standalone server Docker quickstart
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Quickstart

Run your first workflow in Go, PHP, Python, Rust or TypeScript. It takes a few
minutes, plus the time for the downloads. At the end, a workflow has called an
activity, you have its result, and you can see the run in your browser.

## Before you begin

You need:

- Docker and `curl`
- one language: Go 1.26 or 1.27, PHP 8.1+ with Composer, Python 3.10+,
  Rust 1.89+, or Node.js 22.18+

:::tip Do you use Laravel?

You can run this page without Laravel. To use workflows in a Laravel
application, continue with the [Laravel guide](https://php.durable-workflow.com/frameworks/laravel/).
If your application already uses the older `durable-workflow/workflow` package,
[move it to the Server](/docs/laravel-adoption/).

:::

## 1. Start the Server {#start-the-local-server}

The Server keeps the state of your workflows. It is one container with a SQLite
database in a Docker volume.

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

If you don't see `The Server is ready.`:

- **Docker says that it can't connect to the daemon or the API:** start Docker first.
- **`address already in use` or `port is already allocated`:** another program uses port 8080,
  perhaps a Server that you started earlier. `docker ps` shows it. Stop it, and run the block again.
- **Nothing happens for a minute:** `docker logs durable-workflow-server` says why.

`dev-token` is the password that your programs use. The two `WATERLINE`
settings turn on the web page of step 3 and let you sign in without HTTPS. The
Server only listens on this machine. To run it for others, read
[Server](/docs/polyglot/server/).

## 2. Run a workflow {#choose-one-language}

Choose your language. Every tab has the same small program: a workflow that
calls one activity, a worker that runs both, and a client that starts the
workflow and waits for its result.

<Tabs groupId="quickstart-language" className="quickstart-language-tabs">
<TabItem value="go" label="Go" default>

Requirements: Go 1.26 or 1.27. This example runs a worker and a client in one
Go process.

1. **Install the SDK.**

<!-- docs-example id="quickstart.go.install" -->
```bash
mkdir durable-workflow-go-quickstart
cd durable-workflow-go-quickstart
go mod init durable-workflow-go-quickstart
go get %%artifact.goModulePin%%
```

2. **Create and run the worker and client.** Expand the complete program; its
   final command compiles and runs it.

<details>
<summary>Complete runnable Go source</summary>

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

**Expected result:** `status=completed` and a JSON result containing
`"greeting":"Hello, Go!"`. The program waits for the workflow result, then
reads the run's durable status from the Server before it stops its worker.

Continue with the [Go SDK guide](/docs/polyglot/go/).

</TabItem>
<TabItem value="php" label="PHP">

Requirements: PHP 8.1 or newer and Composer. This is the framework-neutral
`durable-workflow/sdk` package.

1. **Install the SDK.**

<!-- docs-example id="quickstart.php.install" -->
```bash
mkdir durable-workflow-php-quickstart
cd durable-workflow-php-quickstart
composer require %%artifact.phpSdkComposerPackage%%
```

2. **Add the worker and client.** Expand the complete source, then copy both
   files into the new project.

<details>
<summary>Complete runnable PHP source</summary>

The worker registers one workflow type and one activity type on its own task
queue.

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

#### Client and result reader

This client starts a uniquely named workflow, waits for its selected run, and
then describes the durable terminal state held by the server.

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

3. **Run the worker and client.**

<!-- docs-example id="quickstart.php.run" -->
```bash
php worker.php > quickstart-worker.log 2>&1 &
export QUICKSTART_WORKER_PID=$!
trap 'kill "$QUICKSTART_WORKER_PID" 2>/dev/null || true' EXIT

php start.php

kill "$QUICKSTART_WORKER_PID" 2>/dev/null || true
trap - EXIT
```

**Expected result:** `status=completed` and a result containing
`"greeting":"Hello, PHP!"`. You have run a standalone PHP worker and
inspected its durable result without Laravel.

Continue with the [PHP SDK guide](/docs/polyglot/php/).

</TabItem>
<TabItem value="python" label="Python">

Requirements: Python 3.10 or newer. With an older Python, pip says `No matching
distribution found`. The program keeps the worker and client in one process, but
they still communicate with the server through the public worker and control-plane
APIs. On Debian and Ubuntu, install `python3-venv` first: `sudo apt install
python3-venv`.

1. **Install the SDK.**

<!-- docs-example id="quickstart.python.install" -->
```bash
mkdir durable-workflow-python-quickstart
cd durable-workflow-python-quickstart

python3 -m venv .venv
. .venv/bin/activate
pip install %%artifact.pythonPackagePin%%
```

2. **Create and run the worker and client.** Expand the complete program; its
   final command runs it.

<details>
<summary>Complete runnable Python source</summary>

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

**Expected result:** `status=completed` and a result containing
`Hello, Python!`. The last two SDK calls read the selected run's result and
durable terminal state from the server.

Continue with the [Python SDK guide](/docs/polyglot/python/).

</TabItem>
<TabItem value="rust" label="Rust">

Requirements: Rust 1.89 or newer. This example runs a native worker and client
in one Tokio process.

1. **Install the SDK.**

<!-- docs-example id="quickstart.rust.install" -->
```bash
cargo new durable-workflow-rust-quickstart
cd durable-workflow-rust-quickstart
%%artifact.rustCargoAddCommand%%
cargo add tokio --features macros,rt-multi-thread,time
```

2. **Create and run the worker and client.** Expand the complete program; its
   final command compiles and runs it.

<details>
<summary>Complete runnable Rust source</summary>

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

**Expected result:** `status=completed` and a JSON result containing
`"greeting":"Hello, Rust!"`. The example waits for its worker to finish the
run, then reads the selected run's durable status and decoded result.

Continue with the [Rust SDK guide](/docs/polyglot/rust/).

</TabItem>
<TabItem value="typescript" label="TypeScript">

Requirements: Node.js 22.18 or newer. An older version stops with `Unknown file
extension ".ts"`. This example runs a worker and a client in one Node.js process.
Node.js runs the TypeScript file directly by stripping its types, so there is no
build step.

1. **Install the SDK.**

<!-- docs-example id="quickstart.typescript.install" -->
```bash
mkdir durable-workflow-typescript-quickstart
cd durable-workflow-typescript-quickstart
npm init -y
npm pkg set type=module
%%artifact.typescriptNpmInstallCommand%%
```

2. **Create and run the worker and client.** Expand the complete program; its
   final command runs it.

<details>
<summary>Complete runnable TypeScript source</summary>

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

**Expected result:** `status=completed` and a JSON result containing
`"greeting":"Hello, TypeScript!"`. The program waits for the workflow result,
then reads the run's durable status from the Server before it stops its
worker.

Continue with the [TypeScript SDK guide](/docs/polyglot/typescript/).

</TabItem>
</Tabs>

In every tab, the activity gets 10 seconds for one attempt and up to three
attempts. Set both on your own activities. Without a retry policy, an activity
is tried once, and one failure or one lost worker ends the workflow. Read
[Activity options](/docs/defining-workflows/activities/#options) before you retry something
that must not happen twice.

## 3. See the run in your browser {#waterline}

Open [http://localhost:8080/waterline/](http://localhost:8080/waterline/) and
sign in with `dev-token`. Waterline lists your run as completed. Open it to see
its input, its result and every step in between.

## 4. Clean up {#clean-up}

Do you go on with [your second workflow](/docs/second-workflow/)? Then keep the
Server, because you need it there. Otherwise this removes it and everything it
stored:

```bash
docker rm -f durable-workflow-server
docker volume rm durable-workflow-quickstart
```

## Next steps

- Go on with [your second workflow](/docs/second-workflow/): retries, an approval
  from outside, a worker restart and a code change.
- Read the guide for your language: [Go](/docs/polyglot/go/),
  [PHP](/docs/polyglot/php/), [Python](/docs/polyglot/python/),
  [Rust](/docs/polyglot/rust/) or [TypeScript](/docs/polyglot/typescript/).
- Start, inspect and signal workflows from a terminal with the
  [CLI](/docs/polyglot/cli/). When a run doesn't move,
  `dw debug workflow <workflow-id>` says why.
- For a shell script or a CI job,
  [`dw scaffold`](/docs/polyglot/worker-without-sdk/) writes a worker in Bash
  or Python that needs no SDK.
- Run the [Server](/docs/polyglot/server/) for more than one machine, with
  PostgreSQL or MySQL.
- Before you change a workflow that has unfinished runs, read
  [Change a workflow while runs are open](/docs/features/versioning/).
