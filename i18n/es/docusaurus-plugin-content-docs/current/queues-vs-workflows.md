---
sidebar_position: 2.2
title: Colas o workflows
description: Cuándo basta con una cola de trabajos como Sidekiq, Celery, BullMQ o SQS, qué señales indican que un proceso se le ha quedado grande y qué cambia al pasarlo a un workflow duradero.
tags:
  - concepts
  - queues
  - workflows
keywords:
  - cola de trabajos en segundo plano o motor de workflows
  - alternativa a Sidekiq, Celery, BullMQ y SQS
  - trabajos en segundo plano de varios pasos
  - fallos parciales en una cola de trabajos
  - orquestación o coreografía de workflows
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Colas o workflows {#queues-vs-workflows}

Una cola de trabajos ejecuta una tarea más tarde, en otra máquina, y vuelve a
intentarlo si falla. Un workflow duradero recuerda hasta dónde ha llegado un
proceso de varios pasos y continúa desde ahí después de una caída, un despliegue
o una espera larga.

**Quédate con la cola** cuando cada trabajo se vale por sí mismo. **Usa un
workflow** cuando te importa el proceso completo y ya estás escribiendo código
para recordar por dónde va cada uno.

Muchos equipos usan ambos. No hace falta que sustituyas una cola que funciona.

## Cuándo basta con una cola {#when-a-queue-is-enough}

Sigue con tu cola si se cumple la mayoría de estos puntos:

- **Un trabajo, un efecto.** Enviar un correo, cambiar el tamaño de una imagen,
  refrescar una caché, entregar un webhook.
- **Repetirlo entero no causa daños.** Ejecutar otra vez todo el trabajo da el
  mismo resultado.
- **Nadie espera el resultado.** Ningún paso posterior depende de lo que devolvió
  el trabajo.
- **Necesitas volumen más que historial.** Un workflow registra cada paso en una
  base de datos, así que un paso cuesta más que encolar un mensaje.

Las colas también van más allá de los trabajos sueltos. Los
[lotes de Sidekiq](https://github.com/sidekiq/sidekiq/wiki/Batches) (una función
de Sidekiq Pro) ejecutan un callback cuando termina un conjunto de trabajos,
[canvas de Celery](https://docs.celeryq.dev/en/stable/userguide/canvas.html)
construye cadenas, grupos y «chords», y los
[flows de BullMQ](https://docs.bullmq.io/guide/flows/) hacen que un trabajo padre
espere a sus hijos. Si tu proceso es una cadena fija, o varios trabajos en paralelo
con un solo callback al final, quizá no necesites nada más.

## Señales de que la cola se te queda corta {#tipping-points}

| Lo que notas | Lo que falta | Sigue leyendo |
| --- | --- | --- |
| Un reintento repite pasos que ya habían salido bien | Un registro de cada paso terminado | [Fallos parciales](#partial-failures) |
| Una columna `status` y un cron que la repasa | Un proceso que se despierte solo | [Columnas de estado y tareas de barrido](#status-and-cron) |
| Trabajos que duermen, sondean o se vuelven a encolar durante días | Una espera que no ocupe ningún worker | [Esperas largas y aprobaciones](#long-waits) |
| Una función a la que se le acaba el tiempo | Trabajo que no dependa de una sola invocación | [Límites de tiempo en serverless](#serverless-timeouts) |
| Nadie sabe decir por qué un pedido está atascado | Un único lugar con el proceso completo | [Coreografía y orquestación](#choreography-vs-orchestration) |

### Fallos parciales {#partial-failures}

Un trabajo cobra una tarjeta, reserva existencias y contrata un mensajero. El
servicio de inventario está caído, así que el trabajo falla y la cola lo reintenta
desde el principio. Y el cobro se ejecuta otra vez.

Las colas no lo ocultan. [Sidekiq](https://github.com/sidekiq/sidekiq/wiki/Best-Practices)
ejecuta cada trabajo al menos una vez y te pide que lo hagas idempotente.
[BullMQ](https://docs.bullmq.io/patterns/idempotent-jobs) recomienda trabajos tan
atómicos y simples como sea posible. Las
[colas estándar de Amazon SQS](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/standard-queues-at-least-once-delivery.html)
pueden entregar un mensaje más de una vez.

Entonces divides el trabajo, o guardas un número de paso y te saltas lo que ya está
hecho. BullMQ documenta esta segunda opción como
[process step jobs](https://docs.bullmq.io/patterns/process-step-jobs): el trabajo
guarda el paso actual en sus propios datos y decide qué hacer según su valor. Eso
funciona bien con dos o tres pasos. A partir de ahí, estás manteniendo un pequeño
motor de workflows.

Un workflow guarda por ti cada paso terminado. Un reintento repite solo el paso que
falló, hasta el límite que definas.

### Columnas de estado y tareas de barrido {#status-and-cron}

A la tabla `orders` se le añade una columna `status`. Luego llegan
`status_changed_at`, `attempts` y `locked_by`. Un cron busca filas que llevan
demasiado tiempo en `pending`. Otro encuentra las que se le escaparon al primero.

El proceso vive ahora en los huecos entre esas consultas, y cada regla nueva añade
otro. En un workflow, la espera y el plazo son líneas de código junto al paso al
que pertenecen. Consulta
[Sustituye una columna de estado y su cron](./workflow-patterns.md#status-column-and-cron).

### Esperas largas y aprobaciones {#long-waits}

«Envíale un recordatorio dentro de tres días, salvo que ya haya respondido» es
difícil para una cola, porque el mensaje tiene que estar en algún sitio hasta
entonces:

- La [documentación de Celery](https://docs.celeryq.dev/en/stable/userguide/calling.html#eta-and-countdown)
  no recomienda `eta` ni `countdown` para fechas lejanas, porque los workers
  recogen esas tareas de inmediato y las mantienen en memoria.
- Los [temporizadores de mensajes de SQS](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-message-timers.html)
  retrasan un mensaje minutos, no días. Para plazos más largos, AWS remite a
  EventBridge Scheduler.
- [Sidekiq](https://github.com/sidekiq/sidekiq/wiki/Scheduled-Jobs) y
  [BullMQ](https://docs.bullmq.io/guide/jobs/delayed) pueden programar un trabajo
  para más tarde, pero la parte de «salvo que ya haya respondido» la sigues
  escribiendo tú.

Un workflow espera un [temporizador duradero](./features/timers.md), una
[señal](./features/signals.md) o
[lo que llegue primero](./features/condition-waits.md#wait-with-a-time-limit). La espera la mantiene el
Server, así que no ocupa ningún worker. Consulta
[Aprobaciones con plazo](./workflow-patterns.md#approval-with-deadline).

### Límites de tiempo en serverless {#serverless-timeouts}

Una función serverless tiene un tiempo máximo de ejecución. En
[AWS Lambda](https://docs.aws.amazon.com/lambda/latest/dg/configuration-timeout.html)
defines tú el timeout, hasta un límite fijo. Lo que tarde más hay que cortarlo en
trozos que luego sepan volver a encontrarse.

Con un workflow, la función inicia el proceso y responde. Consulta
[Delega el trabajo que una función no puede terminar](./workflow-patterns.md#serverless-timeout).
Si quieres quedarte por completo dentro de AWS, mira también Lambda durable
functions y Step Functions; la
[comparativa](./comparing-workflow-engines.md#cloud-state-machines) trata ambos.

### Coreografía y orquestación {#choreography-vs-orchestration}

En la **coreografía**, cada servicio reacciona a eventos y publica los suyos.
Facturación recibe `order.placed` y emite `payment.captured`; el almacén lo recibe y
emite `stock.reserved`. Los servicios siguen siendo independientes, y eso encaja bien
cuando de verdad lo son: la analítica, el índice de búsqueda y las notificaciones
pueden reaccionar a un pedido sin que al pedido le importe.

Se complica cuando unos pasos dependen de otros. El proceso solo existe como la suma
de sus suscripciones, así que responder a «¿qué pasa después del pago?» o «¿por qué se
paró este pedido?» obliga a leer varios repositorios.

En la **orquestación**, un solo workflow llama a cada paso y decide cuál es el
siguiente. El orden de los pasos está en una función y cada ejecución tiene un único
historial. El precio es que el workflow conoce todos los pasos a los que llama.

Puedes combinarlas: orquesta los pasos que tienen que cuadrar entre sí y publica
eventos para todos los demás.

## Mira la diferencia {#example}

Este pedido tiene tres pasos: cobrar, reservar y enviar. La primera vez el almacén
está «desconectado», así que `orders.reserve` falla una vez. Con un único trabajo en
una cola, el reintento volvería a cobrar al cliente. Aquí solo se reintenta la reserva.

Inicia el Server local e instala un SDK como explica la
[Guía de inicio rápido](./quickstart.md#start-the-local-server), y después ejecuta
uno de estos programas. Cada ejemplo reúne el workflow, sus actividades, un worker y un
cliente en un solo programa, o en dos en el caso de PHP.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package main

import (
	"context"
	"crypto/rand"
	"errors"
	"fmt"
	"log"
	"sync/atomic"
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/client"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID string `json:"id"`
}

var (
	FulfillOrder = dw.Workflow[Order, string]("orders.fulfill")
	Charge       = dw.Activity[Order, string]("orders.charge")
	Reserve      = dw.Activity[Order, string]("orders.reserve")
	Ship         = dw.Activity[Order, string]("orders.ship")

	charges, reservations, shipments atomic.Int32
)

func fulfillOrder(ctx workflow.Context, order Order) (string, error) {
	retry := workflow.ActivityOptions{RetryPolicy: &workflow.ActivityRetryPolicy{
		MaxAttempts: 5, Backoff: []time.Duration{time.Second},
	}}
	if _, err := workflow.CallActivityWithOptions(ctx, Charge, order, retry); err != nil {
		return "", err
	}
	if _, err := workflow.CallActivityWithOptions(ctx, Reserve, order, retry); err != nil {
		return "", err
	}
	return workflow.CallActivityWithOptions(ctx, Ship, order, retry)
}

func charge(_ context.Context, order Order) (string, error) {
	charges.Add(1)
	return "payment-" + order.ID, nil
}

func reserve(_ context.Context, order Order) (string, error) {
	if reservations.Add(1) == 1 {
		return "", errors.New("the warehouse is offline")
	}
	return "stock-" + order.ID, nil
}

func ship(_ context.Context, order Order) (string, error) {
	shipments.Add(1)
	return "parcel-" + order.ID, nil
}

func main() {
	ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
	defer cancel()
	const endpoint, token, queue = "http://localhost:8080", "dev-token", "orders-go"

	var registry worker.Registry
	if err := errors.Join(
		worker.RegisterWorkflow(&registry, FulfillOrder, fulfillOrder),
		worker.RegisterActivity(&registry, Charge, charge),
		worker.RegisterActivity(&registry, Reserve, reserve),
		worker.RegisterActivity(&registry, Ship, ship),
	); err != nil {
		log.Fatal(err)
	}
	w := worker.New(&registry, worker.Config{
		Endpoint: endpoint, Token: token, TaskQueue: queue, WorkerID: "orders-" + rand.Text(),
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
	handle, err := client.Start(ctx, sdk, FulfillOrder, client.StartOptions{
		WorkflowID: "order-" + rand.Text()[:8], TaskQueue: queue,
	}, Order{ID: "1042"})
	if err != nil {
		log.Fatal(err)
	}
	result, err := handle.Result(ctx)
	if err != nil {
		log.Fatal(err)
	}
	fmt.Printf("%s: charged %d, reserved %d, shipped %d\n",
		result, charges.Load(), reservations.Load(), shipments.Load())
}
```

</TabItem>
<TabItem value="php" label="PHP">

El worker y el cliente son programas separados. Guarda el worker como `worker.php`:

```php
<?php

declare(strict_types=1);

require __DIR__.'/vendor/autoload.php';

use DurableWorkflow\Client;
use DurableWorkflow\Worker;
use DurableWorkflow\Worker\ActivityContext;
use DurableWorkflow\Worker\WorkflowContext;

$client = new Client('http://localhost:8080', token: 'dev-token');
$worker = new Worker($client, 'orders-php');

$worker->registerWorkflow(
    'orders.fulfill',
    static function (WorkflowContext $context, string $orderId): string {
        $retry = ['retry_policy' => ['max_attempts' => 5, 'backoff_seconds' => [1]]];
        $context->activity('orders.charge', [$orderId], $retry);
        $context->activity('orders.reserve', [$orderId], $retry);

        return $context->activity('orders.ship', [$orderId], $retry);
    },
);

$worker->registerActivity('orders.charge', static function (ActivityContext $context, string $orderId): string {
    echo "charge {$orderId}\n";

    return "payment-{$orderId}";
});

$reservations = 0;
$worker->registerActivity('orders.reserve', static function (ActivityContext $context, string $orderId) use (&$reservations): string {
    echo "reserve {$orderId}\n";
    if (++$reservations === 1) {
        throw new RuntimeException('the warehouse is offline');
    }

    return "stock-{$orderId}";
});

$worker->registerActivity('orders.ship', static function (ActivityContext $context, string $orderId): string {
    echo "ship {$orderId}\n";

    return "parcel-{$orderId}";
});

$worker->run();
```

Guarda el cliente como `start.php` y ejecútalo mientras `php worker.php` está en marcha:

```php
<?php

declare(strict_types=1);

require __DIR__.'/vendor/autoload.php';

use DurableWorkflow\Client;

$client = new Client('http://localhost:8080', token: 'dev-token');
$handle = $client->startWorkflow(
    workflowType: 'orders.fulfill',
    workflowId: 'order-'.bin2hex(random_bytes(4)),
    taskQueue: 'orders-php',
    input: ['1042'],
);

echo $handle->result(timeoutSeconds: 60)."\n";
```

El worker imprime `charge` una vez, `reserve` dos veces y `ship` una vez.

</TabItem>
<TabItem value="python" label="Python">

```python
import asyncio
import uuid
from collections import Counter

from durable_workflow import ActivityRetryPolicy, Client, Worker, activity, workflow

calls = Counter()


@activity.defn(name="orders.charge")
async def charge(order_id: str) -> str:
    calls["charged"] += 1
    return f"payment-{order_id}"


@activity.defn(name="orders.reserve")
async def reserve(order_id: str) -> str:
    calls["reserved"] += 1
    if calls["reserved"] == 1:
        raise RuntimeError("the warehouse is offline")
    return f"stock-{order_id}"


@activity.defn(name="orders.ship")
async def ship(order_id: str) -> str:
    calls["shipped"] += 1
    return f"parcel-{order_id}"


@workflow.defn(name="orders.fulfill")
class FulfillOrder:
    def run(self, ctx, order_id):
        retry = ActivityRetryPolicy(max_attempts=5, backoff_seconds=[1])
        yield ctx.schedule_activity("orders.charge", [order_id], retry_policy=retry)
        yield ctx.schedule_activity("orders.reserve", [order_id], retry_policy=retry)
        return (yield ctx.schedule_activity("orders.ship", [order_id], retry_policy=retry))


async def main():
    workflow_id = f"order-{uuid.uuid4().hex[:8]}"
    async with Client("http://localhost:8080", token="dev-token") as client:
        handle = await client.start_workflow(
            workflow_type="orders.fulfill",
            task_queue="orders-python",
            workflow_id=workflow_id,
            input=["1042"],
        )
        worker = Worker(
            client,
            task_queue="orders-python",
            workflows=[FulfillOrder],
            activities=[charge, reserve, ship],
        )
        await worker.run_until(workflow_id=workflow_id, timeout=60.0)
        print(await handle.result(timeout=10.0), dict(calls))


asyncio.run(main())
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use std::sync::atomic::{AtomicU32, Ordering::SeqCst};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use durable_workflow::{
    json, ActivityError, ActivityOptions, ActivityRetryPolicy, Client, Result, Worker,
    WorkflowResultOptions,
};

static CHARGES: AtomicU32 = AtomicU32::new(0);
static RESERVATIONS: AtomicU32 = AtomicU32::new(0);
static SHIPMENTS: AtomicU32 = AtomicU32::new(0);

#[tokio::main]
async fn main() -> Result<()> {
    let client = Client::builder("http://localhost:8080")
        .token(Some("dev-token".to_string()))
        .build()?;
    let mut worker = Worker::new(client.clone(), "orders-rust");

    worker.register_workflow("orders.fulfill", |ctx, order| async move {
        let retry = ActivityOptions::new().retry_policy(
            ActivityRetryPolicy::new(5).backoff_intervals([Duration::from_secs(1)]),
        );
        ctx.activity_with_options("orders.charge", retry.clone(), order.clone()).await?;
        ctx.activity_with_options("orders.reserve", retry.clone(), order.clone()).await?;
        ctx.activity_with_options("orders.ship", retry, order).await
    });
    worker.register_activity("orders.charge", |_ctx, _order| async move {
        CHARGES.fetch_add(1, SeqCst);
        Ok(json!("payment-1042"))
    });
    worker.register_activity("orders.reserve", |_ctx, _order| async move {
        if RESERVATIONS.fetch_add(1, SeqCst) == 0 {
            return Err(ActivityError::new("Offline", "the warehouse is offline").into());
        }
        Ok(json!("stock-1042"))
    });
    worker.register_activity("orders.ship", |_ctx, _order| async move {
        SHIPMENTS.fetch_add(1, SeqCst);
        Ok(json!("parcel-1042"))
    });
    worker.register().await?;

    let suffix = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_millis();
    let handle = client
        .start_workflow("orders.fulfill", "orders-rust", &format!("order-{suffix}"), json!(["1042"]))
        .await?;
    let watcher = handle.clone();
    worker
        .run_until(async move {
            while !watcher.describe().await.is_ok_and(|run| run.is_terminal()) {
                tokio::time::sleep(Duration::from_millis(500)).await;
            }
        })
        .await?;

    println!(
        "{}: charged {}, reserved {}, shipped {}",
        handle.result(WorkflowResultOptions::default()).await?,
        CHARGES.load(SeqCst),
        RESERVATIONS.load(SeqCst),
        SHIPMENTS.load(SeqCst),
    );
    Ok(())
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="fulfill-order.ts"
import { Client } from '@durable-workflow/sdk/client';
import { implementActivity, Worker } from '@durable-workflow/sdk/worker';
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const retry = { retryPolicy: { maxAttempts: 5, backoffSeconds: [1] } };
const charge = defineActivity<[orderId: string], string>('orders.charge', retry);
const reserve = defineActivity<[orderId: string], string>('orders.reserve', retry);
const ship = defineActivity<[orderId: string], string>('orders.ship', retry);

const fulfillOrder = defineWorkflow('orders.fulfill', async (ctx, orderId: string) => {
  await ctx.activity(charge, orderId);
  await ctx.activity(reserve, orderId);
  return ctx.activity(ship, orderId);
});

const calls = { charged: 0, reserved: 0, shipped: 0 };
const connection = { endpoint: 'http://localhost:8080', token: 'dev-token' };
const taskQueue = 'orders-typescript';

const worker = new Worker({
  ...connection,
  taskQueue,
  workflows: [fulfillOrder],
  activities: [
    implementActivity(charge, (_ctx, orderId) => {
      calls.charged += 1;
      return `payment-${orderId}`;
    }),
    implementActivity(reserve, (_ctx, orderId) => {
      calls.reserved += 1;
      if (calls.reserved === 1) throw new Error('the warehouse is offline');
      return `stock-${orderId}`;
    }),
    implementActivity(ship, (_ctx, orderId) => {
      calls.shipped += 1;
      return `parcel-${orderId}`;
    }),
  ],
});
const stop = new AbortController();
const running = worker.run({ signal: stop.signal });

try {
  const handle = await new Client(connection).start(fulfillOrder, {
    workflowId: `order-${crypto.randomUUID().slice(0, 8)}`,
    taskQueue,
    args: ['1042'],
  });
  console.log(await handle.result({ timeoutMs: 60_000 }), calls);
} finally {
  stop.abort();
  await running;
}
```

</TabItem>
</Tabs>

**Resultado esperado:** `parcel-1042`, con un cobro, dos intentos de reserva y un
envío. El cobro no se repite porque el Server ya había registrado su resultado.

Si detienes el programa a la mitad, su pedido queda abierto en el Server. El worker de
la siguiente ejecución del programa termina también ese pedido, y entonces los
recuentos incluyen los dos.

## Lo que un workflow no resuelve {#what-stays-your-job}

- **Las actividades siguen teniendo que ser idempotentes.** Si un worker cobra
  la tarjeta y muere antes de informar, la política de reintentos anterior entrega el
  cobro a otro worker.
  [Sin una política](./defining-workflows/activities.md#options), la actividad falla,
  aunque la tarjeta ya se haya cobrado. Pasa el
  [ID de ejecución de la actividad](./constraints/execution-guarantees.md#default-idempotency-surfaces)
  al proveedor de pagos como clave de idempotencia.
- **El código del workflow debe ser determinista.** El SDK lo reproduce para
  reconstruir su estado, así que los relojes, los valores aleatorios y las llamadas de
  red van en actividades. Consulta
  [Restricciones de workflows](./constraints/workflow-constraints.md).
- **Tienes un servicio más que operar.** Hay que desplegar, respaldar y actualizar el
  [Server](./polyglot/server.md) y su base de datos.
- **Los cambios de código requieren cuidado.** Las ejecuciones que ya están abiertas se
  reproducen con tu código nuevo. Consulta [Versionado](./features/versioning.md).

## Migra los procesos de uno en uno {#move-one-process}

1. **Empieza por el proceso que más problemas te da.** Busca el que tiene una columna de
   estado, una tarea de barrido y su propio procedimiento de emergencia para la guardia.
   Deja en la cola los trabajos de un solo paso.
2. **Convierte sus pasos en actividades.** Normalmente, el cuerpo de cada trabajo se
   traslada sin cambios.
3. **Escribe el orden de los pasos como un workflow.** Da a cada ejecución un ID que
   salga de tus propios datos, como `order-1042`, para que un segundo inicio de un
   proceso abierto se
   [rechace o se reutilice](./defining-workflows/starting-workflows.md#instance-ids-and-run-ids) en lugar de duplicarse.
4. **Envíale solo el trabajo nuevo.** Tu aplicación web o un trabajo de la cola actual
   pueden iniciar el workflow. Deja que los trabajos antiguos terminen donde están.
5. **Borra la tarea de barrido** cuando se haya cerrado la última fila antigua.

## Siguientes pasos {#next-steps}

- [Patrones de workflows](./workflow-patterns.md): aprobaciones, bucles de agentes,
  tablas de estado, sagas y trabajo delegado desde serverless.
- [Comparativa de motores de workflows](./comparing-workflow-engines.md): dónde encaja
  Durable Workflow y cuándo elegir otra cosa.
- [Guía de inicio rápido](./quickstart.md): ejecuta tu primer workflow.
