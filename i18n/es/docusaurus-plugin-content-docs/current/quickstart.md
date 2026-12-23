---
sidebar_position: 2
title: Inicio rápido
description: Inicia un Server local de Durable Workflow y completa tu primer workflow con Go, PHP, Python, Rust o TypeScript.
tags:
  - quickstart
  - getting-started
  - Go
  - PHP
  - Python
  - Rust
  - TypeScript
keywords:
  - inicio rápido de Durable Workflow
  - inicio rápido del SDK Go
  - inicio rápido del SDK PHP independiente
  - inicio rápido del SDK Python
  - inicio rápido del SDK Rust
  - inicio rápido del SDK TypeScript
  - inicio rápido de Server independiente con Docker
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Inicio rápido {#quickstart}

Ejecuta tu primer workflow en Go, PHP, Python, Rust o TypeScript. Tardarás unos
minutos, más lo que duren las descargas. Al final, un workflow habrá llamado a una
actividad, tendrás su resultado y podrás ver la ejecución en el navegador.

## Antes de empezar {#before-you-begin}

Necesitas:

- Docker y `curl`
- un lenguaje: Go 1.26 o 1.27, PHP 8.1+ con Composer, Python 3.10+,
  Rust 1.89+ o Node.js 22.18+

:::tip ¿Usas Laravel?

Puedes seguir esta página sin Laravel. Para usar workflows en una aplicación
Laravel, continúa con la
[guía de Laravel](https://php.durable-workflow.com/frameworks/laravel/). Si tu
aplicación ya usa el paquete anterior `durable-workflow/workflow`,
[trasládala al Server](/docs/laravel-adoption/).

:::

## 1. Inicia el Server {#start-the-local-server}

El Server guarda el estado de tus workflows. Es un único contenedor con una base de
datos SQLite en un volumen de Docker.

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

Si no aparece `The Server is ready.`:

- **Docker dice que no puede conectarse al daemon o a la API:** inicia Docker primero.
- **`address already in use` o `port is already allocated`:** otro programa usa el puerto 8080,
  quizá un Server que iniciaste antes. `docker ps` lo muestra. Detenlo y ejecuta el bloque otra vez.
- **No pasa nada durante un minuto:** `docker logs durable-workflow-server` indica por qué.

`dev-token` es la contraseña que usan tus programas. Los dos ajustes `WATERLINE`
activan la página web del paso 3 y te permiten iniciar sesión sin HTTPS. El Server
solo escucha en esta máquina. Para ofrecerlo a otras personas, lee
[Server](/docs/polyglot/server/).

## 2. Ejecuta un workflow {#choose-one-language}

Elige tu lenguaje. Todas las pestañas contienen el mismo programa pequeño: un
workflow que llama a una actividad, un worker que ejecuta ambos y un cliente que
inicia el workflow y espera su resultado.

<Tabs groupId="quickstart-language" className="quickstart-language-tabs">
<TabItem value="go" label="Go" default>

Requisitos: Go 1.26 o 1.27. Este ejemplo ejecuta un worker y un cliente en un
solo proceso Go.

1. **Instala el SDK.**

<!-- docs-example id="quickstart.go.install" -->
```bash
mkdir durable-workflow-go-quickstart
cd durable-workflow-go-quickstart
go mod init durable-workflow-go-quickstart
go get %%artifact.goModulePin%%
```

2. **Crea y ejecuta el worker y el cliente.** Abre el programa completo; su
   último comando lo compila y lo ejecuta.

<details>
<summary>Código Go completo y ejecutable</summary>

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

**Resultado esperado:** `status=completed` y un resultado JSON que contiene
`"greeting":"Hello, Go!"`. El programa espera el resultado del workflow y luego
lee del Server el estado duradero de la ejecución antes de detener su worker.

Continúa con la [guía del SDK de Go](/docs/polyglot/go/).

</TabItem>
<TabItem value="php" label="PHP">

Requisitos: PHP 8.1 o posterior y Composer. Este es el paquete
`durable-workflow/sdk`, independiente del framework.

1. **Instala el SDK.**

<!-- docs-example id="quickstart.php.install" -->
```bash
mkdir durable-workflow-php-quickstart
cd durable-workflow-php-quickstart
composer require %%artifact.phpSdkComposerPackage%%
```

2. **Añade el worker y el cliente.** Abre el código completo y copia los
   dos archivos en el proyecto nuevo.

<details>
<summary>Código PHP completo y ejecutable</summary>

El worker registra un tipo de workflow y un tipo de actividad en su propia
cola de tareas.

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

#### Cliente y lectura del resultado {#client-and-result-reader}

El cliente inicia un workflow con un nombre único, espera a la ejecución
seleccionada y consulta el estado final duradero que guarda el Server.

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

3. **Ejecuta el worker y el cliente.**

<!-- docs-example id="quickstart.php.run" -->
```bash
php worker.php > quickstart-worker.log 2>&1 &
export QUICKSTART_WORKER_PID=$!
trap 'kill "$QUICKSTART_WORKER_PID" 2>/dev/null || true' EXIT

php start.php

kill "$QUICKSTART_WORKER_PID" 2>/dev/null || true
trap - EXIT
```

**Resultado esperado:** `status=completed` y un resultado con
`"greeting":"Hello, PHP!"`. Has ejecutado un worker PHP independiente y
consultado su resultado duradero sin Laravel.

Continúa con la [Guía del SDK PHP](/docs/polyglot/php/).

</TabItem>
<TabItem value="python" label="Python">

Requisitos: Python 3.10 o posterior. Con un Python anterior, pip dice `No matching
distribution found`. El programa ejecuta el worker y el cliente en un proceso. Ambos
se comunican con el Server mediante las API públicas de workers y del plano de
control. En Debian y Ubuntu, instala primero `python3-venv`: `sudo apt install
python3-venv`.

1. **Instala el SDK.**

<!-- docs-example id="quickstart.python.install" -->
```bash
mkdir durable-workflow-python-quickstart
cd durable-workflow-python-quickstart

python3 -m venv .venv
. .venv/bin/activate
pip install %%artifact.pythonPackagePin%%
```

2. **Crea y ejecuta el worker y el cliente.** Abre el programa completo.
   Su último comando lo ejecuta.

<details>
<summary>Código Python completo y ejecutable</summary>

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

**Resultado esperado:** `status=completed` y un resultado con `Hello, Python!`.
Las dos últimas llamadas del SDK leen del Server el resultado y el estado final
duradero de la ejecución seleccionada.

Continúa con la [Guía del SDK Python](/docs/polyglot/python/).

</TabItem>
<TabItem value="rust" label="Rust">

Requisitos: Rust 1.89 o posterior. Este ejemplo ejecuta un worker nativo y un
cliente en un proceso Tokio.

1. **Instala el SDK.**

<!-- docs-example id="quickstart.rust.install" -->
```bash
cargo new durable-workflow-rust-quickstart
cd durable-workflow-rust-quickstart
%%artifact.rustCargoAddCommand%%
cargo add tokio --features macros,rt-multi-thread,time
```

2. **Crea y ejecuta el worker y el cliente.** Abre el programa completo.
   Su último comando lo compila y ejecuta.

<details>
<summary>Código Rust completo y ejecutable</summary>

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

**Resultado esperado:** `status=completed` y un resultado JSON con
`"greeting":"Hello, Rust!"`. El ejemplo espera a que el worker termine la
ejecución y lee su estado duradero y el resultado decodificado.

Continúa con la [Guía del SDK Rust](/docs/polyglot/rust/).

</TabItem>
<TabItem value="typescript" label="TypeScript">

Requisitos: Node.js 22.18 o posterior. Una versión anterior se detiene con `Unknown
file extension ".ts"`. Este ejemplo ejecuta un worker y un cliente en un proceso de
Node.js. Node.js ejecuta el archivo TypeScript directamente eliminando sus tipos,
así que no hay paso de compilación.

1. **Instala el SDK.**

<!-- docs-example id="quickstart.typescript.install" -->
```bash
mkdir durable-workflow-typescript-quickstart
cd durable-workflow-typescript-quickstart
npm init -y
npm pkg set type=module
%%artifact.typescriptNpmInstallCommand%%
```

2. **Crea y ejecuta el worker y el cliente.** Abre el programa completo.
   Su último comando lo ejecuta.

<details>
<summary>Código TypeScript completo y ejecutable</summary>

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

**Resultado esperado:** `status=completed` y un resultado JSON con
`"greeting":"Hello, TypeScript!"`. El programa espera el resultado del
workflow, lee el estado duradero de la ejecución en el Server y después detiene
su worker.

Continúa con la [Guía del SDK TypeScript](/docs/polyglot/typescript/).

</TabItem>
</Tabs>

En todas las pestañas, la actividad tiene 10 segundos por intento y un máximo de
tres intentos. Define ambos valores en tus propias actividades. Sin política de
reintentos, una actividad se intenta una sola vez, y un único fallo o la pérdida de
un worker termina el workflow. Lee
[Opciones de actividad](/docs/defining-workflows/activities/#options) antes de reintentar algo
que no debe ocurrir dos veces.

## 3. Mira la ejecución en el navegador {#waterline}

Abre [http://localhost:8080/waterline/](http://localhost:8080/waterline/) e inicia
sesión con `dev-token`. Waterline muestra tu ejecución como completada. Ábrela para
ver su entrada, su resultado y todos los pasos intermedios.

## 4. Limpieza {#clean-up}

¿Vas a continuar con [tu segundo workflow](/docs/second-workflow/)? Entonces conserva el
Server, porque allí lo necesitas. Si no, esto lo elimina junto con todo lo que ha
almacenado:

```bash
docker rm -f durable-workflow-server
docker volume rm durable-workflow-quickstart
```

## Siguientes pasos {#next-steps}

- Continúa con [tu segundo workflow](/docs/second-workflow/): reintentos, una
  aprobación desde fuera, un reinicio del worker y un cambio de código.
- Lee la guía de tu lenguaje: [Go](/docs/polyglot/go/),
  [PHP](/docs/polyglot/php/), [Python](/docs/polyglot/python/),
  [Rust](/docs/polyglot/rust/) o [TypeScript](/docs/polyglot/typescript/).
- Inicia e inspecciona workflows y envíales señales desde la terminal con la
  [CLI](/docs/polyglot/cli/). Cuando una ejecución no avanza,
  `dw debug workflow <workflow-id>` indica por qué.
- Para un script de shell o un job de CI,
  [`dw scaffold`](/docs/polyglot/worker-without-sdk/) genera un worker en Bash o
  Python que no necesita SDK.
- Ejecuta el [Server](/docs/polyglot/server/) para más de una máquina, con
  PostgreSQL o MySQL.
- Antes de cambiar un workflow que tiene ejecuciones sin terminar, lee [Cambiar un workflow con
  ejecuciones abiertas](/docs/features/versioning/).
