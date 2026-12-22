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
import PythonPackageReleaseLink from '@site/src/components/PythonPackageReleaseLink';

# Швидкий старт {#quickstart}

## Перед початком {#before-you-begin}

**Мета:** виконати один workflow сервісного режиму та прочитати його
завершений стійкий результат із Go, PHP, Python, Rust або TypeScript.

**Очікуваний час:** приблизно 15 хвилин після підготовки runtime.

**Результат завершення:** обраний SDK запускає worker і workflow, потім
друкує ID workflow, `status=completed` і `Hello, <language>!`.

**Передумови:**

- `curl` і термінал;
- Docker для локального власного розгортання;
- інструменти однієї мови: Go 1.26 або 1.27, PHP 8.1+ із Composer,
  Python 3.10+, Rust 1.86+ або Node.js 22.18+.

Сервісний режим не потребує Laravel.

:::tip Переходите з вбудованого режиму Laravel або Workflow v1?

Цей швидкий старт описує сервісний режим: ваші worker підключаються до
Durable Workflow Server. Вбудовану бібліотеку Laravel (`durable-workflow/workflow`)
заморожено: вона отримує виправлення безпеки, але не нові функції. Щоб перенести
наявний застосунок Laravel, скористайтеся посібником
[Перенесення застосунку Laravel у сервісний режим](/docs/laravel-adoption/).
Запуски, які вже виконуються, завершаться там, де їх було розпочато.

:::

## 1. Підготуйтеся до локального сервісного режиму {#1-prepare-for-local-service-mode}

Використовуйте власний Server. Починаючи з Server 3.52.1, задайте `DW_WATERLINE_ENABLED=true`, щоб увімкнути вбудований у нього операторський UI Waterline.

Виконуваний код нижче використовує локальний власний Server, щоб приклад
працював без облікового запису чи checkout вихідного коду.

## 2. Запустіть локальний Server {#2-start-the-local-server}

Розгорніть і виконайте точне закріплене налаштування. Воно запускає нативний Server без
вихідного checkout із SQLite та токеном розробки.

<details>
<summary>Запустіть закріплений образ Server</summary>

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

API доступний лише через loopback-адресу цього комп’ютера. `dev-token`
призначений тільки для цього локального прикладу. Для віддаленого доступу
використовуйте [розгортання Compose](/docs/polyglot/server/#published-image--compose)
із власними обліковими даними, TLS та контролем мережевого доступу.

Нативний Server — це один процес. Під час першого запуску він створює схему
SQLite та простір імен `default` у підключеному томі, а також сам обробляє
спрацювання стійких таймерів і розкладів та виконує проходи обслуговування, навіть коли SDK
worker зупинені. Окремої команди bootstrap, queue worker або планувальника
запускати не потрібно. Server відмовляється запускатися без `DW_AUTH_TOKEN`.

**Очікуваний результат:** запит готовності успішний, а cluster info повідомляє
`"implementation":"rust"` з версією `%%artifact.serverVersion%%`. Залиште його
запущеним під час виконання шляху обраної мови.

## 3. Оберіть одну мову {#choose-one-language}

Кожна вкладка запускає той самий workflow привітання на Server, який ви щойно
запустили. Показується лише обрана вкладка, щоб ви виконали один шлях без
прокручування інших програм.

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
        $greeting = $context->activity('quickstart.greet', [$name]);

        return ['greeting' => $greeting, 'language' => 'php'];
    },
);

$worker->run();
PHP
```

#### Клієнт і читання результату {#client-and-result-reader}

Цей клієнт запускає workflow з унікальною назвою, очікує його обраний run
і потім описує стійкий термінальний стан, збережений Server.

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

Вимоги: Python 3.10 або новіший. Програма містить worker і клієнт в одному
процесі, але вони спілкуються із Server через публічні API worker та
площини керування.

1. **Встановіть SDK.**

   Використовуйте <PythonPackageReleaseLink authority="qualified">стабільний
   випуск Python SDK</PythonPackageReleaseLink> із маніфесту вище.
   Згенерована точна вимога зберігає цей виконуваний шлях на задокументованій
   стабільній лінійці випуску.

<!-- docs-example id="quickstart.python.install" -->
```bash
mkdir durable-workflow-python-quickstart
cd durable-workflow-python-quickstart

python3 -m venv .venv
. .venv/bin/activate
pip install %%artifact.pythonPackagePin%%
```

2. **Створіть і запустіть worker та клієнт.** Розгорніть повну програму.
   Її остання команда запускає виконання.

<details>
<summary>Повний виконуваний код Python</summary>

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

**Очікуваний результат:** `status=completed` і результат із
`Hello, Python!`. Останні два виклики SDK читають результат обраного run
та стійкий термінальний стан із Server.

Продовжіть із [посібником Python SDK](/docs/polyglot/python/).

</TabItem>
<TabItem value="rust" label="Rust">

Вимоги: Rust 1.86 або новіший. Приклад запускає нативний worker і клієнт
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
   Її остання команда компілює та запускає виконання.

<details>
<summary>Повний виконуваний код Rust</summary>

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

**Очікуваний результат:** `status=completed` і результат JSON із
`"greeting":"Hello, Rust!"`. Приклад очікує завершення run своїм worker,
потім читає стійкий статус і декодований результат обраного run.

Продовжіть із [посібником Rust SDK](/docs/polyglot/rust/).

</TabItem>
<TabItem value="typescript" label="TypeScript">

Вимоги: Node.js 22.18 або новіший. Приклад запускає worker і клієнт
в одному процесі Node.js. Node.js виконує файл TypeScript безпосередньо,
видаляючи типи, тож кроку збирання немає.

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
   Її остання команда запускає виконання.

<details>
<summary>Повний виконуваний код TypeScript</summary>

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

**Очікуваний результат:** `status=completed` і результат JSON із
`"greeting":"Hello, TypeScript!"`. Програма чекає на результат workflow,
потім читає стійкий статус run із Server і лише після цього зупиняє свій worker.

Продовжіть із [посібником TypeScript SDK](/docs/polyglot/typescript/).

</TabItem>
</Tabs>

## 4. Приберіть локальний Server {#4-clean-up-the-local-server}

Видаліть локальний Server:

```bash
docker rm -f durable-workflow-server
docker volume rm durable-workflow-quickstart
```

## Наступні кроки {#next-steps}

- Задайте [політику повторних спроб](/docs/polyglot/activity-options/#default-attempts)
  кожній activity, яку безпечно повторювати. Без неї activity має одну спробу.
- Використовуйте [індекс можливостей](/docs/capabilities/) для перевірки
  підтримуваного інтерфейсу обраного runtime та SDK.
- Продовжіть із посібником сервісного режиму [Go SDK](/docs/polyglot/go/),
  [PHP SDK](/docs/polyglot/php/), [Python SDK](/docs/polyglot/python/),
  [Rust SDK](/docs/polyglot/rust/) або
  [TypeScript SDK](/docs/polyglot/typescript/).
- Переносите наявний застосунок Laravel? Скористайтеся посібником
  [Перенесення застосунку Laravel у сервісний режим](/docs/laravel-adoption/).
- Порівняйте життєвий цикл, повідомлення, розклади, видимість і виконання
  worker у [можливостях клієнтів і worker](/docs/polyglot/cli-python-parity/).
- Обслуговуйте відповідний runtime через
  [власний Server](/docs/polyglot/server/), потім додайте
  [CLI](/docs/polyglot/cli/) за потреби автоматизації shell.
- Плануйте безпечне розгортання сервісних worker через
  [сумісність і маршрутизацію worker](/docs/polyglot/worker-compatibility-routing/)
  та [оновлення build ID](/docs/polyglot/worker-build-id-rollout/).

Кваліфікацію випуску навмисно відокремлено від цього посібника першого
успішного запуску. [Набір перевірок відповідності платформи](/docs/platform-conformance/)
містить вимоги до перевірки випуску: точну матрицю артефактів, перевірки
публічних джерел, повні журнали виконання, критерії реального часу,
прибирання та машиночитаний контракт quickstart для сертифікації.
