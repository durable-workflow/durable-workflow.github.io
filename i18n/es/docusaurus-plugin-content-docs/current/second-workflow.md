---
sidebar_position: 3
title: Tu segundo workflow
description: Amplía el inicio rápido con reintentos, una aprobación desde fuera, un reinicio del worker y un cambio de código seguro, en Go, PHP, Python, Rust o TypeScript.
tags:
  - getting-started
  - Go
  - PHP
  - Python
  - Rust
  - TypeScript
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Tu segundo workflow {#your-second-workflow}

El [Inicio rápido](./quickstart.md) ejecutó un workflow de principio a fin. Esta
página muestra para qué se usa un workflow: trabajo que falla y se reintenta, una
decisión que llega de fuera, un worker que se detiene a mitad de camino y código
nuevo mientras aún hay ejecuciones abiertas.

El ejemplo es un pedido. El workflow comprueba las existencias, espera a que alguien
apruebe el pedido y lo envía.

## Antes de empezar {#before-you-begin}

- Haz primero el [Inicio rápido](./quickstart.md), pero sáltate el último paso, la
  limpieza. Esta página usa su Server y la carpeta de su proyecto.
- Instala la [CLI](./polyglot/cli.mdx) e indícale dónde está el Server:

```bash
curl -fsSL https://durable-workflow.com/install.sh | sh
export DURABLE_WORKFLOW_SERVER_URL=http://localhost:8080
export DURABLE_WORKFLOW_AUTH_TOKEN=dev-token
```

Si el instalador pide un paso más, hazlo antes de continuar.

## 1. Ejecuta el worker {#run-the-worker}

Este programa es solo un worker. Permanece en marcha y se encarga del trabajo de
todos los pedidos.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

Guarda esto como `main.go`:

```go title="main.go"
package main

import (
	"context"
	"crypto/rand"
	"errors"
	"fmt"
	"log"
	"os"
	"os/signal"
	"syscall"
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	OrderID string `json:"order_id"`
}

type Approval struct {
	By string `json:"by"`
}

var (
	ProcessOrder = dw.Workflow[Order, string]("orders.process")
	CheckStock   = dw.Activity[Order, string]("orders.check-stock")
	Ship         = dw.Activity[Order, string]("orders.ship")
	Approve      = dw.Signal[Approval]("approve")
)

var options = workflow.ActivityOptions{
	StartToCloseTimeout: 30 * time.Second,
	RetryPolicy: &workflow.ActivityRetryPolicy{
		MaxAttempts: 5,
		Backoff:     []time.Duration{2 * time.Second},
	},
}

func processOrder(ctx workflow.Context, order Order) (string, error) {
	if _, err := workflow.CallActivityWithOptions(ctx, CheckStock, order, options); err != nil {
		return "", err
	}
	approval, err := workflow.AwaitSignal(ctx, Approve)
	if err != nil {
		return "", err
	}
	parcel, err := workflow.CallActivityWithOptions(ctx, Ship, order, options)
	if err != nil {
		return "", err
	}
	return fmt.Sprintf("%s, approved by %s", parcel, approval.By), nil
}

func checkStock(ctx context.Context, order Order) (string, error) {
	info, _ := worker.ActivityInfoFromContext(ctx)
	fmt.Printf("check stock for %s, attempt %d\n", order.OrderID, info.AttemptNumber)
	if info.AttemptNumber < 3 {
		return "", errors.New("the stock service doesn't answer")
	}
	return "in stock", nil
}

func ship(_ context.Context, order Order) (string, error) {
	fmt.Printf("ship %s\n", order.OrderID)
	return order.OrderID + " shipped", nil
}

func main() {
	var registry worker.Registry
	if err := errors.Join(
		worker.RegisterActivity(&registry, CheckStock, checkStock),
		worker.RegisterActivity(&registry, Ship, ship),
		worker.RegisterWorkflow(&registry, ProcessOrder, processOrder),
		// Tells the Server that this workflow accepts the signal.
		worker.RegisterSignal(&registry, ProcessOrder, Approve,
			func(workflow.Context, Approval) error { return nil }),
	); err != nil {
		log.Fatal(err)
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	w := worker.New(&registry, worker.Config{
		Endpoint: "http://localhost:8080", Token: "dev-token",
		TaskQueue: "orders", WorkerID: "orders-" + rand.Text(),
	})
	fmt.Println("The worker is running. Stop it with Ctrl+C.")
	if err := w.Run(ctx); err != nil && ctx.Err() == nil {
		log.Fatal(err)
	}
}
```

Ejecútalo:

```bash
go run .
```

</TabItem>
<TabItem value="php" label="PHP">

Guarda esto como `worker.php`:

```php title="worker.php"
<?php

declare(strict_types=1);

require __DIR__.'/vendor/autoload.php';

use DurableWorkflow\Attribute\Activity;
use DurableWorkflow\Attribute\Signal;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Client;
use DurableWorkflow\Worker;
use DurableWorkflow\Worker\ActivityContext;
use DurableWorkflow\Worker\WorkflowContext;

final class ProcessOrder
{
    private const OPTIONS = [
        'start_to_close_timeout' => 30,
        'retry_policy' => ['max_attempts' => 5, 'backoff_seconds' => [2]],
    ];

    /** @param array{order_id: string} $order */
    #[Workflow('orders.process')]
    public function run(WorkflowContext $context, array $order): string
    {
        $context->activity('orders.check-stock', [$order], self::OPTIONS);

        $context->waitCondition(
            static fn (): bool => $context->signals('approve') !== [],
            key: 'order-approved',
        );
        [$approval] = $context->signals('approve')[0];

        $parcel = $context->activity('orders.ship', [$order], self::OPTIONS);

        return "{$parcel}, approved by {$approval['by']}";
    }

    /**
     * Tells the Server that this workflow accepts the signal.
     *
     * @param array{by: string} $approval
     */
    #[Signal('approve')]
    public function approve(array $approval): void
    {
    }
}

final class OrderActivities
{
    /** @param array{order_id: string} $order */
    #[Activity('orders.check-stock')]
    public function checkStock(ActivityContext $context, array $order): string
    {
        echo "check stock for {$order['order_id']}, attempt {$context->attemptNumber}\n";
        if ($context->attemptNumber < 3) {
            throw new RuntimeException("the stock service doesn't answer");
        }

        return 'in stock';
    }

    /** @param array{order_id: string} $order */
    #[Activity('orders.ship')]
    public function ship(ActivityContext $context, array $order): string
    {
        echo "ship {$order['order_id']}\n";

        return "{$order['order_id']} shipped";
    }
}

echo "The worker is running. Stop it with Ctrl+C.\n";
Worker::create(new Client('http://localhost:8080', token: 'dev-token'), 'orders')
    ->register(ProcessOrder::class, OrderActivities::class)
    ->run();
```

Ejecútalo:

```bash
php worker.php
```

</TabItem>
<TabItem value="python" label="Python">

Guarda esto como `worker.py`:

```python title="worker.py"
import asyncio

from durable_workflow import ActivityRetryPolicy, Client, Worker, activity, workflow

OPTIONS = {
    "start_to_close_timeout": 30,
    "retry_policy": ActivityRetryPolicy(max_attempts=5, backoff_seconds=[2]),
}


@workflow.defn(name="orders.process")
class ProcessOrder:
    def __init__(self) -> None:
        self.approval: dict | None = None

    @workflow.signal("approve")
    def approve(self, approval: dict) -> None:
        self.approval = approval

    def run(self, ctx: workflow.WorkflowContext, order: dict):
        yield ctx.schedule_activity("orders.check-stock", [order], **OPTIONS)
        yield ctx.wait_condition(lambda: self.approval is not None, key="order-approved")
        parcel = yield ctx.schedule_activity("orders.ship", [order], **OPTIONS)
        return f"{parcel}, approved by {self.approval['by']}"


@activity.defn(name="orders.check-stock")
async def check_stock(order: dict) -> str:
    attempt = activity.context().info.attempt_number
    print(f"check stock for {order['order_id']}, attempt {attempt}")
    if attempt < 3:
        raise RuntimeError("the stock service doesn't answer")
    return "in stock"


@activity.defn(name="orders.ship")
async def ship(order: dict) -> str:
    print(f"ship {order['order_id']}")
    return f"{order['order_id']} shipped"


async def main() -> None:
    async with Client("http://localhost:8080", token="dev-token") as client:
        worker = Worker(
            client,
            task_queue="orders",
            workflows=[ProcessOrder],
            activities=[check_stock, ship],
        )
        print("The worker is running. Stop it with Ctrl+C.")
        await worker.run()


asyncio.run(main())
```

Activa antes el entorno virtual: `. .venv/bin/activate`.

Ejecútalo:

```bash
python worker.py
```

</TabItem>
<TabItem value="rust" label="Rust">

Guarda esto como `src/main.rs`:

```rust title="src/main.rs"
use std::time::Duration;

use durable_workflow::{ActivityOptions, ActivityRetryPolicy, Client, Error, Result, Worker, json};

fn options() -> ActivityOptions {
    ActivityOptions::new()
        .start_to_close_timeout(Duration::from_secs(30))
        .retry_policy(ActivityRetryPolicy::new(5).backoff_intervals([Duration::from_secs(2)]))
}

#[tokio::main]
async fn main() -> Result<()> {
    let client = Client::builder("http://localhost:8080")
        .token(Some("dev-token".to_string()))
        .build()?;
    let mut worker = Worker::new(client, "orders");

    worker.register_workflow("orders.process", |ctx, input| async move {
        let order = input[0].clone();
        ctx.activity_with_options("orders.check-stock", options(), json!([order.clone()]))
            .await?;
        let approval = ctx.next_signal("approve").await?;
        let parcel = ctx
            .activity_with_options("orders.ship", options(), json!([order]))
            .await?;
        let by = approval[0]["by"].as_str().unwrap_or_default();
        Ok(json!(format!(
            "{}, approved by {by}",
            parcel.as_str().unwrap_or_default()
        )))
    });
    // Tells the Server that this workflow accepts the signal.
    worker.declare_workflow_signals("orders.process", &["approve"])?;

    worker.register_activity("orders.check-stock", |ctx, input| async move {
        let attempt = ctx.retry_info().attempt_number();
        let order_id = input[0]["order_id"].as_str().unwrap_or_default();
        println!("check stock for {order_id}, attempt {attempt}");
        if attempt < 3 {
            return Err(Error::activity_handler("the stock service doesn't answer"));
        }
        Ok(json!("in stock"))
    });
    worker.register_activity("orders.ship", |_ctx, input| async move {
        let order_id = input[0]["order_id"].as_str().unwrap_or_default();
        println!("ship {order_id}");
        Ok(json!(format!("{order_id} shipped")))
    });

    println!("The worker is running. Stop it with Ctrl+C.");
    worker.run_until(durable_workflow::stop_signal()).await?;
    Ok(())
}
```

Ejecútalo:

```bash
cargo run
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

Guarda esto como `worker.ts`:

```ts title="worker.ts"
import { implementActivity, Worker } from '@durable-workflow/sdk/worker';
import { defineActivity, defineSignal, defineWorkflow, withActivityOptions } from '@durable-workflow/sdk/workflow';

type Order = { order_id: string };

const options = { startToCloseTimeout: 30, retryPolicy: { maxAttempts: 5, backoffSeconds: [2] } };
const checkStock = defineActivity<[order: Order], string>('orders.check-stock');
const ship = defineActivity<[order: Order], string>('orders.ship');
const approve = defineSignal<[approval: { by: string }]>('approve');

const processOrder = defineWorkflow(
  'orders.process',
  async (ctx, order: Order) => {
    await ctx.activity(withActivityOptions(checkStock, options), order);
    const [approval] = await ctx.waitForSignal(approve);
    const parcel = await ctx.activity(withActivityOptions(ship, options), order);
    return `${parcel}, approved by ${approval.by}`;
  },
  { signals: [approve] },
);

const worker = new Worker({
  endpoint: 'http://localhost:8080',
  token: 'dev-token',
  taskQueue: 'orders',
  workflows: [processOrder],
  activities: [
    implementActivity(checkStock, (ctx, order) => {
      console.log(`check stock for ${order.order_id}, attempt ${ctx.info.attemptNumber}`);
      if (ctx.info.attemptNumber < 3) throw new Error("the stock service doesn't answer");
      return 'in stock';
    }),
    implementActivity(ship, (_ctx, order) => {
      console.log(`ship ${order.order_id}`);
      return `${order.order_id} shipped`;
    }),
  ],
});

const stop = new AbortController();
process.once('SIGINT', () => stop.abort());
console.log('The worker is running. Stop it with Ctrl+C.');
await worker.run({ signal: stop.signal });
```

Ejecútalo:

```bash
node worker.ts
```

</TabItem>
</Tabs>

Déjalo en marcha y usa una segunda terminal para los pasos siguientes. Define
también en ella las dos variables anteriores.

## 2. Inicia un pedido {#start-an-order}

```bash
dw workflow:start --type=orders.process --task-queue=orders \
  --workflow-id=order-1 --input='[{"order_id":"order-1"}]'
```

`--input` es la lista de los argumentos del workflow. La cola de tareas conecta el
workflow con tu worker, así que ambos deben usar el mismo nombre.

El worker muestra cómo se repite una actividad que falla:

```text
check stock for order-1, attempt 1
check stock for order-1, attempt 2
check stock for order-1, attempt 3
```

El programa hace fallar los dos primeros intentos, así que el worker también registra
dos errores. Las opciones del código permiten cinco intentos, separados por dos
segundos, y dan a cada uno 30 segundos. Tras el último intento, el error llegaría a tu
workflow, y un workflow que no lo gestiona falla.

## 3. Reinicia el worker mientras el pedido espera {#restart-the-worker}

El pedido espera ahora su aprobación:

```bash
dw workflow:describe order-1
```

Detén el worker con Ctrl+C y vuelve a iniciarlo con el mismo comando. El pedido sigue
ahí, porque su estado está en el Server. El worker tampoco vuelve a comprobar las
existencias, porque ese resultado ya está registrado.

Si un worker muere mientras ejecuta una actividad, esta se entrega de nuevo a un
worker cuando pasan sus 30 segundos. Para eso hace falta la política de reintentos:
sin ella, la actividad ya ha gastado su único intento.

## 4. Aprueba el pedido {#approve-the-order}

```bash
dw workflow:signal order-1 approve --input='[{"by":"Ada"}]'
dw workflow:describe order-1
```

El worker imprime `ship order-1`. El pedido queda completado y su salida es
`order-1 shipped, approved by Ada`. En
[Waterline](http://localhost:8080/waterline/) ves todos los pasos, incluidos los
dos intentos fallidos.

Tus propios programas envían señales con su SDK. Consulta
[Señales](./features/signals.md).

## 5. Cambia el código mientras un pedido espera {#change-the-code}

Inicia un segundo pedido y déjalo esperando su aprobación:

```bash
dw workflow:start --type=orders.process --task-queue=orders \
  --workflow-id=order-2 --input='[{"order_id":"order-2"}]'
```

Los pedidos nuevos deben hacer una pausa de cinco segundos antes de la aprobación. Un
worker continúa una ejecución abierta recorriendo de nuevo tu código con los
resultados registrados, así que `order-2` tiene que encontrar los mismos pasos que
antes. De eso se ocupa `patched`: es verdadero para las ejecuciones nuevas y falso
para una ejecución que ya ha pasado por ese punto.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

Añade esto encima de la línea con `workflow.AwaitSignal`:

```go
if workflow.Patched(ctx, "pause-before-approval") {
	if err := workflow.Sleep(ctx, 5*time.Second); err != nil {
		return "", err
	}
}
```

</TabItem>
<TabItem value="php" label="PHP">

Añade esto encima de la línea con `$context->waitCondition`:

```php
if ($context->patched('pause-before-approval')) {
    $context->sleep(5);
}
```

</TabItem>
<TabItem value="python" label="Python">

Añade esto encima de la línea con `ctx.wait_condition`:

```python
if (yield ctx.patched("pause-before-approval")):
    yield ctx.sleep(5)
```

</TabItem>
<TabItem value="rust" label="Rust">

Añade esto encima de la línea con `ctx.next_signal`:

```rust
if ctx.patched("pause-before-approval")? {
    ctx.sleep(Duration::from_secs(5)).await?;
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

Añade esto encima de la línea con `ctx.waitForSignal`:

```js
if (await ctx.patched('pause-before-approval')) {
  await ctx.sleep(5);
}
```

</TabItem>
</Tabs>

Reinicia el worker, aprueba `order-2` e inicia `order-3`:

```bash
dw workflow:signal order-2 approve --input='[{"by":"Ada"}]'
dw workflow:start --type=orders.process --task-queue=orders \
  --workflow-id=order-3 --input='[{"order_id":"order-3"}]'
```

`order-2` se envía sin la pausa. `order-3` hace primero la pausa y después espera su
propia aprobación.

Si olvidas `patched`, `order-2` se detiene donde el código deja de encajar. Waterline
muestra "Replay blocked" y el punto de tu código. Corrige el código o vuelve al
anterior y reinicia el worker. La ejecución continúa entonces por sí sola, como
mucho tras un minuto. Para intentarlo enseguida, ejecuta
`dw workflow:repair order-2`.

Una señal que llega mientras tanto no se pierde.
[Versionado](./features/versioning.md) contiene las reglas para cambios mayores.

## Cuando algo no avanza {#when-something-does-not-move}

```bash
dw debug workflow order-2
```

Esto indica a qué espera la ejecución. También detecta las causas más comunes: no hay
ningún worker en marcha, el worker usa otra cola de tareas o el tipo tiene otro
nombre.

## Siguientes pasos {#next-steps}

- [Opciones de actividad](./defining-workflows/activities.md#options): todos los timeouts y
  ajustes de reintento.
- [Fallos y recuperación](./failures-and-recovery.md): qué ocurre cuando algo se
  rompe y cómo lo gestionas en el código.
- [Restricciones de los workflows](./constraints/workflow-constraints.md): lo que no
  puede hacer el código de workflow, como leer el reloj.
- La guía de tu lenguaje: [Go](./polyglot/go.md), [PHP](./polyglot/php.md),
  [Python](./polyglot/python.md), [Rust](./polyglot/rust.md),
  [TypeScript](./polyglot/typescript.md).
- Cuando termines, elimina el Server con los
  [comandos de limpieza](./quickstart.md#clean-up).
