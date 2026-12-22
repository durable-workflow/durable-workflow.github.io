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
import PythonPackageReleaseLink from '@site/src/components/PythonPackageReleaseLink';

# Inicio rápido {#quickstart}

## Antes de empezar {#before-you-begin}

**Objetivo:** ejecutar un workflow en modo servicio y leer su resultado
duradero con Go, PHP, Python, Rust o TypeScript.

**Tiempo estimado:** unos 15 minutos una vez disponible el entorno de ejecución.

**Resultado final:** el SDK elegido inicia un worker y un workflow, e imprime
el ID del workflow, `status=completed` y `Hello, <language>!`.

**Requisitos:**

- `curl` y una terminal.
- Docker para la ruta local autogestionada.
- Las herramientas de un lenguaje: Go 1.26 o 1.27, PHP 8.1+ con Composer,
  Python 3.10+, Rust 1.86+ o Node.js 22.18+.

El modo servicio no requiere Laravel.

:::tip ¿Vienes del modo integrado de Laravel o de Workflow v1?

Este inicio rápido usa el modo servicio: tus workers se conectan a un Server de
Durable Workflow. La biblioteca Laravel integrada (`durable-workflow/workflow`)
está congelada: recibe correcciones de seguridad, pero no funciones nuevas.
Para trasladar una aplicación Laravel existente, sigue
[Llevar una aplicación Laravel al modo servicio](/docs/laravel-adoption/).
Las ejecuciones que ya están en curso terminan donde empezaron.

:::

## 1. Prepara el modo servicio local {#1-prepare-for-local-service-mode}

Usa el Server autogestionado. Desde Server 3.52.1, define
`DW_WATERLINE_ENABLED=true` para activar su interfaz de operador Waterline
incorporada.

El código ejecutable siguiente usa un Server local autogestionado, de modo que
puedes probarlo sin cuenta ni descarga del código fuente.

## 2. Inicia el Server local {#2-start-the-local-server}

Despliega y ejecuta la configuración fijada. Inicia un Server nativo con SQLite
y un token de desarrollo, sin descargar el código fuente.

<details>
<summary>Iniciar la imagen fijada de Server</summary>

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

La API solo escucha en la dirección de loopback de esta máquina. `dev-token`
es exclusivo de este ejercicio local. Para acceso remoto, usa el
[despliegue Compose](/docs/polyglot/server/#published-image--compose) con
credenciales propias, TLS y controles de acceso de red.

El Server nativo es un único proceso. En el primer arranque crea su esquema
SQLite y el namespace `default` en el volumen montado, y él mismo dispara los
temporizadores duraderos y las programaciones y ejecuta sus pasadas de
mantenimiento, aunque los workers SDK estén detenidos. No hay ningún comando de
inicialización, worker de cola ni programador que ejecutar. El Server se niega a
arrancar sin `DW_AUTH_TOKEN`.

**Resultado esperado:** la comprobación de disponibilidad responde
correctamente y la información del clúster indica `"implementation":"rust"` con
la versión `%%artifact.serverVersion%%`. Déjalo en ejecución mientras completas
la ruta de un lenguaje.

## 3. Elige un lenguaje {#choose-one-language}

Cada pestaña ejecuta el mismo workflow de saludo contra el Server que acabas
de iniciar. Solo se muestra la pestaña seleccionada, para que sigas una ruta
sin desplazarte por los demás programas.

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

**Resultado esperado:** `status=completed` y un resultado JSON que contiene
`"greeting":"Hello, Go!"`. El programa espera el resultado del workflow y luego
lee del Server el estado duradero de la ejecución antes de detener su worker.

Continúa con la [guía del SDK de Go](/docs/polyglot/go/).

</TabItem>
<TabItem value="php" label="PHP">

Requisitos: PHP 8.1 o posterior y Composer. Esta ruta usa
`durable-workflow/sdk`, independiente del framework, no el motor Laravel integrado.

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
        $greeting = $context->activity('quickstart.greet', [$name]);

        return ['greeting' => $greeting, 'language' => 'php'];
    },
);

$worker->run();
PHP
```

#### Cliente y lectura del resultado {#client-and-result-reader}

El cliente inicia un workflow con un nombre único, espera a la ejecución
seleccionada y consulta el estado terminal duradero guardado por Server.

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

Requisitos: Python 3.10 o posterior. El programa ejecuta el worker y el cliente
en un proceso. Ambos se comunican con Server mediante las API públicas de
workers y del plano de control.

1. **Instala el SDK.**

   Usa la <PythonPackageReleaseLink authority="qualified">versión estable
   del SDK Python</PythonPackageReleaseLink> del manifiesto. El requisito
   exacto generado mantiene esta ruta en la versión estable documentada.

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

**Resultado esperado:** `status=completed` y un resultado con
`Hello, Python!`. Las dos últimas llamadas del SDK leen de Server el resultado
y el estado terminal duradero de la ejecución seleccionada.

Continúa con la [Guía del SDK Python](/docs/polyglot/python/).

</TabItem>
<TabItem value="rust" label="Rust">

Requisitos: Rust 1.86 o posterior. Este ejemplo ejecuta un worker nativo y un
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

**Resultado esperado:** `status=completed` y un resultado JSON con
`"greeting":"Hello, Rust!"`. El ejemplo espera a que el worker termine la
ejecución y lee su estado duradero y el resultado decodificado.

Continúa con la [Guía del SDK Rust](/docs/polyglot/rust/).

</TabItem>
<TabItem value="typescript" label="TypeScript">

Requisitos: Node.js 22.18 o posterior. Este ejemplo ejecuta un worker y un
cliente en un proceso de Node.js. Node.js ejecuta el archivo TypeScript
directamente eliminando sus tipos, así que no hay paso de compilación.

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

**Resultado esperado:** `status=completed` y un resultado JSON con
`"greeting":"Hello, TypeScript!"`. El programa espera el resultado del
workflow, lee el estado duradero de la ejecución en el Server y después detiene
su worker.

Continúa con la [Guía del SDK TypeScript](/docs/polyglot/typescript/).

</TabItem>
</Tabs>

## 4. Elimina los recursos del Server local {#4-clean-up-the-local-server}

Al terminar el ejercicio autogestionado:

```bash
docker rm -f durable-workflow-server
docker volume rm durable-workflow-quickstart
```

## Siguientes pasos {#next-steps}

- Define una [política de reintentos](/docs/polyglot/activity-options/#default-attempts)
  en cada actividad que pueda repetirse sin riesgo. Sin ella, una actividad tiene un
  solo intento.
- Consulta el [Índice de capacidades](/docs/capabilities/) para comprobar las
  funciones del entorno y SDK elegidos.
- Sigue la guía del [SDK de Go](/docs/polyglot/go/),
  [SDK de PHP](/docs/polyglot/php/), [SDK de Python](/docs/polyglot/python/),
  [SDK de Rust](/docs/polyglot/rust/) o
  [SDK de TypeScript](/docs/polyglot/typescript/) en modo servicio.
- ¿Vas a trasladar una aplicación Laravel existente? Sigue
  [Llevar una aplicación Laravel al modo servicio](/docs/laravel-adoption/).
- Compara el ciclo de vida, los mensajes, las programaciones, la visibilidad y
  la ejecución de workers en [Capacidades de clientes y workers](/docs/polyglot/cli-python-parity/).
- Opera el runtime correspondiente con el
  [Server autogestionado](/docs/polyglot/server/) y añade después el
  [CLI](/docs/polyglot/cli/) cuando necesites automatización en la terminal.
- Planifica el despliegue seguro con
  [Compatibilidad y enrutamiento de workers](/docs/polyglot/worker-compatibility-routing/)
  y [Despliegue por build ID](/docs/polyglot/worker-build-id-rollout/).

La [Suite de conformidad de la plataforma](/docs/platform-conformance/)
documenta la validación de versiones: matriz exacta de artefactos,
comprobaciones del código público, registros completos, criterios de tiempo,
limpieza y contrato de inicio rápido legible por máquinas.
