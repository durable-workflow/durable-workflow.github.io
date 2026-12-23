---
sidebar_position: 2
title: Швидкий старт
description: Запустіть локальний Durable Workflow Server і завершіть перший workflow із Go, PHP, Python, Rust або TypeScript.
tags:
  - quickstart
  - getting-started
  - Go
  - PHP
  - Python
  - Rust
  - TypeScript
keywords:
  - швидкий старт Durable Workflow
  - швидкий старт Go SDK
  - швидкий старт окремого PHP SDK
  - швидкий старт Python SDK
  - швидкий старт Rust SDK
  - швидкий старт TypeScript SDK
  - швидкий старт окремого Server Docker
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Швидкий старт {#quickstart}

Запустіть свій перший workflow на Go, PHP, Python, Rust або TypeScript. Це займе
кілька хвилин, не рахуючи завантажень. Наприкінці у вас буде workflow, що
викликав activity, його результат і сам запуск на сторінці в браузері.

## Перед початком {#before-you-begin}

Вам потрібні:

- Docker і `curl`
- одна мова: Go 1.26 або 1.27, PHP 8.1+ із Composer, Python 3.10+,
  Rust 1.89+ або Node.js 22.18+

:::tip Користуєтеся Laravel?

Для цієї сторінки Laravel не потрібен. Щоб використовувати workflow в застосунку
Laravel, перейдіть до
[посібника для Laravel](https://php.durable-workflow.com/frameworks/laravel/).
Якщо ваш застосунок уже використовує старіший пакет `durable-workflow/workflow`,
[перенесіть його на Server](/docs/laravel-adoption/).

:::

## 1. Запустіть Server {#start-the-local-server}

Server зберігає стан ваших workflow. Це один контейнер із базою SQLite у томі
Docker.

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

Якщо `The Server is ready.` не з’являється:

- **Docker повідомляє, що не може з’єднатися з демоном або API:** спершу запустіть Docker.
- **`address already in use` або `port is already allocated`:** порт 8080 займає інша програма,
  можливо, Server, який ви запустили раніше. Його покаже `docker ps`. Зупиніть її та виконайте
  блок ще раз.
- **Протягом хвилини нічого не відбувається:** причину покаже `docker logs durable-workflow-server`.

`dev-token` — це пароль, з яким працюють ваші програми. Два налаштування
`WATERLINE` вмикають вебсторінку з кроку 3 і дають змогу увійти без HTTPS. Server
приймає з’єднання лише з цього комп’ютера. Як запустити його для інших, описано
на сторінці [Server](/docs/polyglot/server/).

## 2. Запустіть workflow {#choose-one-language}

Оберіть свою мову. У кожній вкладці та сама невелика програма: workflow, який
викликає одну activity, worker, який їх виконує, і клієнт, який запускає
workflow та чекає на його результат.

<Tabs groupId="quickstart-language" className="quickstart-language-tabs">
<TabItem value="go" label="Go" default>

Вимоги: Go 1.26 або 1.27. Цей приклад запускає worker і клієнт в одному
процесі Go.

1. **Встановіть SDK.**

<!-- docs-example id="quickstart.go.install" -->
```bash
mkdir durable-workflow-go-quickstart
cd durable-workflow-go-quickstart
go mod init durable-workflow-go-quickstart
go get %%artifact.goModulePin%%
```

2. **Створіть і запустіть worker та клієнт.** Розгорніть повну програму; її
   остання команда компілює та запускає її.

<details>
<summary>Повний виконуваний код Go</summary>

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

**Очікуваний результат:** `status=completed` і JSON-результат, що містить
`"greeting":"Hello, Go!"`. Програма чекає на результат workflow, а потім
зчитує стійкий статус запуску із Server, перш ніж зупинити свій worker.

Продовжіть із [посібником Go SDK](/docs/polyglot/go/).

</TabItem>
<TabItem value="php" label="PHP">

Вимоги: PHP 8.1 або новіший і Composer. Це незалежний від фреймворку пакет
`durable-workflow/sdk`.

1. **Встановіть SDK.**

<!-- docs-example id="quickstart.php.install" -->
```bash
mkdir durable-workflow-php-quickstart
cd durable-workflow-php-quickstart
composer require %%artifact.phpSdkComposerPackage%%
```

2. **Додайте worker і клієнт.** Розгорніть повний код і скопіюйте обидва
   файли в новий проєкт.

<details>
<summary>Повний виконуваний код PHP</summary>

Worker реєструє один тип workflow та один тип activity у власній черзі
завдань.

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

#### Клієнт і читання результату {#client-and-result-reader}

Цей клієнт запускає workflow з унікальною назвою, чекає на завершення саме цього
запуску, а потім зчитує стійкий кінцевий стан, збережений на Server.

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

3. **Запустіть worker і клієнт.**

<!-- docs-example id="quickstart.php.run" -->
```bash
php worker.php > quickstart-worker.log 2>&1 &
export QUICKSTART_WORKER_PID=$!
trap 'kill "$QUICKSTART_WORKER_PID" 2>/dev/null || true' EXIT

php start.php

kill "$QUICKSTART_WORKER_PID" 2>/dev/null || true
trap - EXIT
```

**Очікуваний результат:** `status=completed` і результат із
`"greeting":"Hello, PHP!"`. Ви запустили окремий worker PHP та
переглянули його стійкий результат без Laravel.

Продовжіть із [посібником PHP SDK](/docs/polyglot/php/).

</TabItem>
<TabItem value="python" label="Python">

Вимоги: Python 3.10 або новіший. Зі старішим Python pip повідомляє `No matching
distribution found`. Програма містить worker і клієнт в одному процесі, але вони
спілкуються із Server через публічні API worker та площини керування. У Debian та
Ubuntu спершу встановіть `python3-venv`: `sudo apt install python3-venv`.

1. **Встановіть SDK.**

<!-- docs-example id="quickstart.python.install" -->
```bash
mkdir durable-workflow-python-quickstart
cd durable-workflow-python-quickstart

python3 -m venv .venv
. .venv/bin/activate
pip install %%artifact.pythonPackagePin%%
```

2. **Створіть і запустіть worker та клієнт.** Розгорніть повну програму.
   Її остання команда запускає її.

<details>
<summary>Повний виконуваний код Python</summary>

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

**Очікуваний результат:** `status=completed` і результат із `Hello, Python!`.
Останні два виклики SDK читають із Server результат цього запуску та його
стійкий кінцевий стан.

Продовжіть із [посібником Python SDK](/docs/polyglot/python/).

</TabItem>
<TabItem value="rust" label="Rust">

Вимоги: Rust 1.89 або новіший. Приклад запускає нативний worker і клієнт
в одному процесі Tokio.

1. **Встановіть SDK.**

<!-- docs-example id="quickstart.rust.install" -->
```bash
cargo new durable-workflow-rust-quickstart
cd durable-workflow-rust-quickstart
%%artifact.rustCargoAddCommand%%
cargo add tokio --features macros,rt-multi-thread,time
```

2. **Створіть і запустіть worker та клієнт.** Розгорніть повну програму.
   Її остання команда компілює та запускає її.

<details>
<summary>Повний виконуваний код Rust</summary>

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

**Очікуваний результат:** `status=completed` і результат JSON із
`"greeting":"Hello, Rust!"`. Приклад чекає, доки його worker завершить запуск, а
потім читає стійкий статус і декодований результат саме цього запуску.

Продовжіть із [посібником Rust SDK](/docs/polyglot/rust/).

</TabItem>
<TabItem value="typescript" label="TypeScript">

Вимоги: Node.js 22.18 або новіший. Старіша версія зупиняється з помилкою `Unknown
file extension ".ts"`. Приклад запускає worker і клієнт в одному процесі Node.js.
Node.js виконує файл TypeScript безпосередньо, видаляючи типи, тож кроку збирання
немає.

1. **Встановіть SDK.**

<!-- docs-example id="quickstart.typescript.install" -->
```bash
mkdir durable-workflow-typescript-quickstart
cd durable-workflow-typescript-quickstart
npm init -y
npm pkg set type=module
%%artifact.typescriptNpmInstallCommand%%
```

2. **Створіть і запустіть worker та клієнт.** Розгорніть повну програму.
   Її остання команда запускає її.

<details>
<summary>Повний виконуваний код TypeScript</summary>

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

**Очікуваний результат:** `status=completed` і результат JSON із
`"greeting":"Hello, TypeScript!"`. Програма чекає на результат workflow, потім
читає стійкий статус запуску із Server і лише після цього зупиняє свій worker.

Продовжіть із [посібником TypeScript SDK](/docs/polyglot/typescript/).

</TabItem>
</Tabs>

У кожній вкладці activity має 10 секунд на одну спробу й до трьох спроб.
Задавайте обидва параметри й для власних activity. Без політики повторних спроб
activity виконується один раз, тож один збій або одна втрата worker завершує
workflow. Перш ніж повторювати те, що не можна виконати двічі, прочитайте
[Параметри activity](/docs/defining-workflows/activities/#options).

## 3. Перегляньте запуск у браузері {#waterline}

Відкрийте [http://localhost:8080/waterline/](http://localhost:8080/waterline/) і
увійдіть із `dev-token`. Waterline показує ваш запуск як завершений. Відкрийте
його, щоб побачити вхідні дані, результат і кожен крок між ними.

## 4. Приберіть за собою {#clean-up}

Переходите до [другого workflow](/docs/second-workflow/)? Тоді залиште Server, бо
там він вам знадобиться. Якщо ні, ці команди видалять його разом з усім, що він
зберіг:

```bash
docker rm -f durable-workflow-server
docker volume rm durable-workflow-quickstart
```

## Наступні кроки {#next-steps}

- Переходьте до [другого workflow](/docs/second-workflow/): повторні спроби,
  схвалення ззовні, перезапуск worker і зміна коду.
- Прочитайте посібник для своєї мови: [Go](/docs/polyglot/go/),
  [PHP](/docs/polyglot/php/), [Python](/docs/polyglot/python/),
  [Rust](/docs/polyglot/rust/) або [TypeScript](/docs/polyglot/typescript/).
- Запускайте й переглядайте workflow та надсилайте їм signal з термінала через
  [CLI](/docs/polyglot/cli/). Якщо запуск не рухається,
  `dw debug workflow <workflow-id>` назве причину.
- Для shell-скрипту або завдання CI
  [`dw scaffold`](/docs/polyglot/worker-without-sdk/) створить worker на Bash
  чи Python, якому SDK не потрібен.
- Розгорніть [Server](/docs/polyglot/server/) для кількох комп’ютерів із
  PostgreSQL або MySQL.
- Перш ніж змінювати workflow з незавершеними запусками, прочитайте [Зміна workflow, поки
  запуски відкриті](/docs/features/versioning/).
