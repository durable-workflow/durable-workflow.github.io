---
sidebar_position: 4
title: Migrar desde el paquete de Laravel
description: Traslada una aplicación Laravel de Workflow v1 o de la biblioteca integrada 2.0 al Server, paso a paso, con el puente para Laravel del SDK de PHP.
tags:
  - laravel
  - migration
keywords:
  - migración de Durable Workflow en Laravel
  - de v1 al Server
  - de la biblioteca integrada al Server
  - puente Laravel de durable-workflow/sdk
---

# Migrar desde el paquete de Laravel

Un Server autogestionado conserva el estado duradero, los temporizadores y la
entrega de tareas. Tu aplicación Laravel mantiene su inyección de dependencias,
configuración, Artisan, registros, eventos y simulaciones de prueba, y usa el
puente para Laravel del SDK de PHP para iniciar workflows y ejecutar workers.

La biblioteca Laravel integrada (`durable-workflow/workflow`) ejecutaba el motor
dentro de la aplicación. Está congelada: recibe correcciones de seguridad, pero
no funciones nuevas, y no se retira nada para los usuarios existentes. Esta
página traslada una aplicación existente desde esa biblioteca, ya sea Workflow
v1 o la línea integrada 2.0, al Server. ¿Empiezas un proyecto nuevo? Sigue el
[inicio rápido](/docs/quickstart/) y la [guía del SDK de
PHP](/docs/polyglot/php/).

## Identifica tu punto de partida {#starting-point}

| Punto de partida | Cómo reconocerlo | Ejecuciones en curso | Detalles |
| --- | --- | --- | --- |
| Workflow v1 | `durable-workflow/workflow` 1.x. Los workflows extienden `Workflow\Workflow` y usan `yield` desde un generador `execute()`. | Terminan en v1. El historial v1 no se puede importar a Server. | [Desde Workflow v1](#from-v1) |
| 2.0 integrado | `durable-workflow/workflow` 2.x. Los workflows extienden `Workflow\V2\Workflow` e implementan `handle()`. | Terminan donde están o se importan a Server si reúnen los requisitos. | [Desde 2.0 integrado](#from-embedded-v2) |

Las dos rutas llegan al mismo destino y comparten los pasos siguientes. Solo
cambian el código y el tratamiento de las ejecuciones en curso.

## Qué cambia {#what-changes}

| Aspecto | Antes: v1 o 2.0 integrado | Después: Server |
| --- | --- | --- |
| Propietario del runtime | La aplicación Laravel ejecuta el motor, el historial, los temporizadores y la reproducción. | Tu equipo opera un Server autogestionado. Laravel ejecuta clientes y workers, no el runtime. |
| Paquete Composer | `durable-workflow/workflow` | `durable-workflow/sdk`. No depende de `durable-workflow/workflow`. |
| Procesos | Procesos web y CLI, más workers de colas Laravel u Horizon. | Procesos web y CLI, más `php artisan durable-workflow:work` y el Server. |
| Estado y colas | Filas de workflow en la base de datos de la aplicación; trabajos de workflow, actividad y temporizador en colas Laravel. | Historial y estado de tareas en la persistencia de Server. `DURABLE_WORKFLOW_TASK_QUEUE` nombra una cola de tareas de Server, no una conexión de colas Laravel. Tu base de datos no necesita tablas de workflow. |
| Identidad de workflows y actividades | Nombres de clase PHP (v1) o alias bajo `workflows.v2.types` (2.0 integrado). | Claves de tipo de cadena como `#[Workflow('orders.fulfill')]`, que pueden atender workers de cualquier lenguaje. |
| Interfaz de operador | El paquete Composer de Waterline dentro de la aplicación. | [Waterline incorporado en Server](/docs/monitoring/#built-in-waterline) desde 3.52.1, desactivado hasta que lo actives. |

## Requisitos {#requirements}

El puente para Laravel del SDK de PHP 3.51.0 y posteriores necesita Laravel
12.77.0 o posterior en 12.x con PHP 8.2 o posterior, o Laravel 13.46.0 o
posterior en 13.x con PHP 8.3 o posterior. Consulta los [requisitos del SDK de
PHP](/docs/polyglot/php/#install). Una aplicación v1 antigua puede
necesitar antes una actualización del framework. Conserva su runtime v1 y sus
ejecuciones abiertas durante esa actualización.

## 1. Inicia un Server {#start-a-server}

Para desarrollo, inicia el [Server local del inicio rápido](/docs/quickstart/#start-the-local-server).
En entornos compartidos, despliega el [Server autogestionado](/docs/polyglot/server/)
con credenciales por rol, TLS y copias de seguridad, y crea el namespace que
usará la aplicación, por ejemplo con `dw namespace:create production`. Ejecuta
Server junto a la aplicación existente: en la aplicación todavía no cambia
nada.

## 2. Instala el SDK de PHP y el puente para Laravel {#install-the-sdk}

Instala el SDK en la misma aplicación. Usa el namespace `DurableWorkflow\`, así
que se instala junto a `durable-workflow/workflow` y cada runtime puede atender
sus propias ejecuciones durante la transición:

<!-- docs-example id="laravel.adoption.service.install" -->
```bash
composer require %%artifact.publishedPhpSdkComposerPackage%%
```

Las versiones compatibles de Laravel descubren automáticamente el proveedor. Con
una versión de Laravel o PHP no compatible o desconocida, el proveedor la
rechaza antes de registrar ninguna configuración, cliente ni worker. Publica la
configuración del paquete con
`php artisan vendor:publish --tag=durable-workflow-config` y enumera después las
clases de manejadores con atributos:

<!-- docs-example id="laravel.adoption.service.config" -->
```php
<?php

return [
    'runtime_url' => env('DURABLE_WORKFLOW_SERVER_URL', 'http://localhost:8080'),
    'namespace' => env('DURABLE_WORKFLOW_NAMESPACE', 'production'),
    'task_queue' => env('DURABLE_WORKFLOW_TASK_QUEUE', 'orders'),
    'handlers' => [
        App\Workflows\FulfillOrderWorkflow::class,
        App\Activities\ReserveInventoryActivity::class,
    ],
    'poll_timeout_seconds' => 5,
];
```

El puente lee las [variables de entorno compartidas por todos los SDK](/docs/polyglot/sdk-environment/):

| Variable | Valor |
| --- | --- |
| `DURABLE_WORKFLOW_SERVER_URL` | La URL base de Server, como `https://workflow.example.com`. |
| `DURABLE_WORKFLOW_NAMESPACE` | El namespace que creaste. |
| `DURABLE_WORKFLOW_TASK_QUEUE` | La cola de tareas predeterminada para los workers y los nuevos inicios. |
| `DURABLE_WORKFLOW_CLIENT_TOKEN` | La credencial de los procesos web, CLI y de colas que inician e inspeccionan workflows. |
| `DURABLE_WORKFLOW_WORKER_TOKEN` | La credencial de los procesos `durable-workflow:work`. |
| `DURABLE_WORKFLOW_AUTH_TOKEN` | Una sola credencial para ambos roles, cuando se autoriza deliberadamente para los dos. |

Para el Server local bastan `DURABLE_WORKFLOW_SERVER_URL=http://localhost:8080`
y `DURABLE_WORKFLOW_AUTH_TOKEN=dev-token`. Una aplicación cuyo
`config/durable-workflow.php` se publicó con una versión anterior del SDK sigue
leyendo los nombres con los que se publicó; vuelve a publicarlo.

## 3. Porta el código de workflows y actividades {#port-the-code}

Escribe las clases nuevas junto a las antiguas, por ejemplo en un namespace
nuevo `App\Durable`. Conserva las clases antiguas hasta que termine cada
ejecución iniciada en el runtime antiguo, porque esas ejecuciones todavía las
reproducen.

| Antes | Después: SDK de PHP |
| --- | --- |
| Una clase de workflow extiende `Workflow\Workflow` (v1) o `Workflow\V2\Workflow` (2.0 integrado). | Una clase normal con un método `#[Workflow('type.key')]` que recibe un `WorkflowContext`. |
| `yield activity(ReserveInventoryActivity::class, $id)` (v1) o `activity(...)` (2.0 integrado). | `$context->activity('orders.reserve', [$id])`, direccionada por clave de tipo. |
| Una actividad extiende `Activity`, con `execute()` (v1) o `handle()` (2.0 integrado). | Una clase normal con un método `#[Activity('type.key')]` que recibe un `ActivityContext`. Laravel la construye, así que las dependencias usan el constructor. |
| `WorkflowStub::make(...)->start(...)` | Inyecta `LaravelWorkflowClientInterface` y llama a `start()`. |
| `$connection`, `$queue` o `WorkflowOptions` seleccionan una cola Laravel. | La opción `task_queue` o `DURABLE_WORKFLOW_TASK_QUEUE` selecciona una cola de tareas de Server. |
| Cadenas `'30 minutes'` en `timer()` y `await()`. | Las mismas cadenas, `DateInterval` y `CarbonInterval`, desde el SDK de PHP 3.9.0. Reescribe las cadenas ISO 8601 como `new DateInterval(...)`. Consulta [duraciones](https://php.durable-workflow.com/build/workflows-activities/#durations). |
| `WorkflowStub::fake()` | `DurableWorkflow::fake()` para el código de aplicación, y el banco de pruebas de workers del SDK para los manejadores. |

Elige las claves de tipo con cuidado. Desde v1, asigna una cadena estable a cada
clase de workflow y actividad. Desde 2.0 integrado, reutiliza los alias de
`workflows.v2.types` para que las claves de tipo no cambien. Las señales,
consultas, actualizaciones, workflows hijos, side effects y sagas se explican en
la [guía del SDK de PHP](/docs/polyglot/php/).

El ejemplo siguiente reserva inventario para `orders.fulfill`. La reserva de
inventario y cualquier consumidor de eventos de negocio deben ser idempotentes,
porque una actividad puede ejecutarse más de una vez tras un reintento o la
pérdida de la confirmación de finalización. Abre el código del que partes para
compararlo con la versión nueva.

<details>
<summary>Antes: código de Workflow v1</summary>

<!-- docs-example id="laravel.adoption.v1.handlers" -->
```php
<?php

use App\Contracts\InventoryGateway;
use App\Contracts\OrderPolicy;
use App\Events\InventoryReserved;
use Illuminate\Contracts\Events\Dispatcher;
use Psr\Log\LoggerInterface;
use Workflow\Activity;
use Workflow\Workflow;
use Workflow\WorkflowOptions;
use Workflow\WorkflowStub;
use function Workflow\activity;

final class FulfillOrderWorkflow extends Workflow
{
    public function execute(string $orderId): \Generator
    {
        return yield activity(ReserveInventoryActivity::class, $orderId);
    }
}

final class ReserveInventoryActivity extends Activity
{
    public function execute(
        OrderPolicy $orders,
        InventoryGateway $inventory,
        LoggerInterface $logger,
        Dispatcher $events,
        string $orderId,
    ): array {
        $orders->assertFulfillable($orderId);
        $reservation = $inventory->reserve($orderId);
        $logger->info('Inventory reserved', ['order_id' => $orderId]);
        $events->dispatch(new InventoryReserved($orderId));

        return $reservation;
    }
}

final class StartOrderFulfillment
{
    public function __construct(private readonly LoggerInterface $logger)
    {
    }

    public function start(string $orderId): void
    {
        $workflow = WorkflowStub::make(FulfillOrderWorkflow::class);
        $workflow->start($orderId, new WorkflowOptions('redis', 'orders'));
        $this->logger->info('Order workflow started', ['order_id' => $orderId]);
    }
}
```

</details>

<details>
<summary>Antes: código de 2.0 integrado</summary>

<!-- docs-example id="laravel.adoption.v2-embedded.handlers" -->
```php
<?php

use App\Contracts\InventoryGateway;
use App\Contracts\OrderPolicy;
use App\Events\InventoryReserved;
use Illuminate\Contracts\Events\Dispatcher;
use Psr\Log\LoggerInterface;
use Workflow\V2\Activity;
use Workflow\V2\Workflow;
use Workflow\V2\WorkflowStub;
use function Workflow\V2\activity;

final class FulfillOrderWorkflow extends Workflow
{
    public ?string $connection = 'redis';
    public ?string $queue = 'orders';

    public function __construct(private readonly OrderPolicy $orders)
    {
    }

    public function handle(string $orderId): array
    {
        $this->orders->assertFulfillable($orderId);

        return activity(ReserveInventoryActivity::class, $orderId);
    }
}

final class ReserveInventoryActivity extends Activity
{
    public ?string $connection = 'redis';
    public ?string $queue = 'orders';

    public function __construct(
        private readonly OrderPolicy $orders,
        private readonly InventoryGateway $inventory,
        private readonly LoggerInterface $logger,
        private readonly Dispatcher $events,
    ) {
    }

    public function handle(string $orderId): array
    {
        $this->orders->assertFulfillable($orderId);
        $reservation = $this->inventory->reserve($orderId);
        $this->logger->info('Inventory reserved', ['order_id' => $orderId]);
        $this->events->dispatch(new InventoryReserved($orderId));

        return $reservation;
    }
}

final class StartOrderFulfillment
{
    public function __construct(private readonly LoggerInterface $logger)
    {
    }

    public function start(string $orderId): void
    {
        WorkflowStub::make(FulfillOrderWorkflow::class, "order-{$orderId}")
            ->start($orderId);
        $this->logger->info('Order workflow started', ['order_id' => $orderId]);
    }
}
```

</details>

El workflow nuevo y la actividad nueva usan claves de tipo de cadena. Laravel
construye ambas clases, así que sus dependencias usan constructores normales.
Toda lectura de un workflow reproducido debe ser determinista y respaldada por
configuración; base de datos, red, reloj y otros efectos secundarios pertenecen
a las actividades:

<!-- docs-example id="laravel.adoption.service.handlers" -->
```php
<?php

use App\Contracts\InventoryGateway;
use App\Contracts\OrderPolicy;
use App\Events\InventoryReserved;
use DurableWorkflow\Attribute\Activity;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\ActivityContext;
use DurableWorkflow\Worker\WorkflowContext;
use Illuminate\Contracts\Events\Dispatcher;
use Psr\Log\LoggerInterface;

final class FulfillOrderWorkflow
{
    public function __construct(private readonly OrderPolicy $orders)
    {
    }

    #[Workflow('orders.fulfill')]
    public function run(WorkflowContext $context, string $orderId): array
    {
        $this->orders->assertFulfillable($orderId);

        return $context->activity('orders.reserve', [$orderId]);
    }
}

final class ReserveInventoryActivity
{
    public function __construct(
        private readonly OrderPolicy $orders,
        private readonly InventoryGateway $inventory,
        private readonly LoggerInterface $logger,
        private readonly Dispatcher $events,
    ) {
    }

    #[Activity('orders.reserve')]
    public function run(ActivityContext $context, string $orderId): array
    {
        $this->orders->assertFulfillable($orderId);
        $reservation = $this->inventory->reserve($orderId);
        $this->logger->info('Inventory reserved', ['order_id' => $orderId]);
        $this->events->dispatch(new InventoryReserved($orderId));

        return $reservation;
    }
}
```

El código de aplicación inyecta la interfaz del SDK nativa de Laravel en vez de
acceder por una fachada o construir un cliente de transporte. La clase con
atributos aporta el tipo de workflow, y la configuración publicada, la cola de
tareas predeterminada:

<!-- docs-example id="laravel.adoption.service.client" -->
```php
<?php

use DurableWorkflow\Bridge\Laravel\LaravelWorkflowClientInterface;
use DurableWorkflow\WorkflowHandleInterface;

final class StartOrderFulfillment
{
    public function __construct(
        private readonly LaravelWorkflowClientInterface $workflows,
    ) {
    }

    public function start(string $orderId): WorkflowHandleInterface
    {
        return $this->workflows->start(
            FulfillOrderWorkflow::class,
            [$orderId],
            workflowId: "order-{$orderId}",
        );
    }

    public function handle(string $orderId): WorkflowHandleInterface
    {
        return $this->workflows->handle(
            FulfillOrderWorkflow::class,
            "order-{$orderId}",
        );
    }
}
```

La simulación de fachada incluida sustituye la misma interfaz inyectada que usa
el código de aplicación:

<!-- docs-example id="laravel.adoption.service.fake" -->
```php
<?php

use DurableWorkflow\Bridge\Laravel\Facades\DurableWorkflow;

$workflows = DurableWorkflow::fake()
    ->setWorkflowResult('order-1001', ['status' => 'fulfilled']);

app(StartOrderFulfillment::class)->start('1001');
$result = app(StartOrderFulfillment::class)->handle('1001')->result();

$this->assertSame(['status' => 'fulfilled'], $result);
$workflows->assertWorkflowStarted(
    FulfillOrderWorkflow::class,
    ['1001'],
    workflowId: 'order-1001',
);
$workflows->assertResultRequested('order-1001');
```

Usa el banco de pruebas de workers del SDK para probar los comandos de los
manejadores de workflows y actividades; la simulación del cliente no ejecuta
código de workers remotos.

## 4. Ejecuta workers {#run-workers}

Tras publicar la configuración, guarda en caché solo las opciones sin secretos.
Inicia el worker solo con su credencial de rol worker:

<!-- docs-example id="laravel.adoption.service.worker" -->
```bash
php artisan vendor:publish --tag=durable-workflow-config
env -u DURABLE_WORKFLOW_AUTH_TOKEN \
  -u DURABLE_WORKFLOW_CLIENT_TOKEN \
  -u DURABLE_WORKFLOW_WORKER_TOKEN \
  DURABLE_WORKFLOW_SERVER_URL="$SERVER_URL" \
  DURABLE_WORKFLOW_NAMESPACE=production \
  DURABLE_WORKFLOW_TASK_QUEUE=orders \
  php artisan config:cache
env -u DURABLE_WORKFLOW_CLIENT_TOKEN \
  DURABLE_WORKFLOW_WORKER_TOKEN="$WORKER_SECRET" \
  php artisan durable-workflow:work
```

Sin `--queue`, el worker Artisan sondea la cola de tareas `orders` configurada.
Antes del sondeo normal, su diagnóstico de registro y sondeo identifica el
runtime, el namespace, la cola, los tipos de workflow y actividad con atributos
y el rol de la credencial del worker. Comprueba que aparezcan todos los tipos
que necesita la aplicación.

El worker escribe diagnósticos de ciclo de vida, reintentos, fallos de
manejadores y cierre mediante el logger PSR de Laravel y despacha
`DurableWorkflow\Bridge\Event\WorkerDiagnosticEvent` por los eventos de Laravel.

Mantén los workers de colas Laravel antiguos en ejecución junto a él: siguen
siendo responsables de cada ejecución iniciada en el runtime antiguo.

## 5. Cambia paso a paso {#drain-cut-over-roll-back}

El paquete antiguo y el Server son dos sistemas separados. Una ejecución se
queda donde empezó, y cambiar una dependencia de Composer no traslada nada.

1. **Pruébalo con un pedido.** Inicia una ejecución con un ID de workflow que
   reconozcas y espera su resultado. `dw workflow:describe <workflow-id>` y
   Waterline muestran cada paso.
2. **Traslada los nuevos inicios, un tipo de workflow cada vez.** Asegúrate de
   que el mismo pedido no pueda iniciarse en ambos sistemas.
3. **Envía las señales, consultas y cancelaciones al sistema donde empezó la
   ejecución.** Tu aplicación tiene que recordar cuál es.
4. **Deja que terminen las ejecuciones antiguas.** Hasta que acabe la última,
   conserva las clases antiguas, los workers de colas de Laravel, los datos de
   la cola, las tablas de workflows y la `APP_KEY` original.
5. **Elimina el paquete antiguo** cuando ya no quede ninguna ejecución abierta:
   detén sus workers de colas y elimina después `durable-workflow/workflow`, las
   clases antiguas y el paquete Waterline. Guarda una copia de seguridad de las
   tablas antiguas mientras necesites los registros.

**Para volver atrás,** dirige de nuevo los nuevos inicios al código antiguo. Las
ejecuciones que empezaron en el Server se quedan allí. Deja que terminen o
cancélalas.

### Desde Workflow v1 {#from-v1}

Las ejecuciones solo pueden terminar en v1. El Server no puede importarlas, y
los workers en otros lenguajes no pueden leerlas.

### Desde 2.0 integrado {#from-embedded-v2}

Las ejecuciones que acaban pronto pueden quedarse donde están. Las demás pueden
trasladarse mientras siguen abiertas: una ejecución que espera una señal, un
temporizador o una actividad continúa en el Server, con el mismo ID de workflow
y el mismo historial. Para esto necesitas Server 3.75.0 o posterior.

El Server comprueba primero si puede continuar la ejecución. Si no puede, dice
por qué y no guarda nada. Las ejecuciones que ya han terminado también se pueden
importar, para tener todos los registros en un solo lugar. Para ellas bastan la
exportación del paso 2 y los pasos 3 y 4.

1. **Ten un worker listo.** Tiene el [workflow y las actividades
   portados](#port-the-code) con las mismas claves de tipo, y siguen los mismos
   pasos en el mismo orden que el código antiguo. Una ejecución que empezó antes
   de que su workflow tuviera una clave de tipo lleva el nombre de la clase, así
   que registra el workflow con ese nombre:

   ```php
   #[Workflow('App\\Workflows\\ProcessOrderWorkflow')]
   ```

2. **Detén los workers de colas y exporta la ejecución.** Deja que los workers
   terminen lo que están haciendo. A partir de ahora no envíes señales,
   actualizaciones ni cancelaciones a la ejecución: se perderían.

   ```bash
   php artisan workflow:v2:history-export order-201 \
     --output=storage/workflow-history/order-201.json
   ```

   No ocultes datos en la exportación. El Server necesita las entradas y los
   resultados reales.

3. **Prueba la importación.** Esto no cambia nada. `SERVER` es la dirección del
   Server, `ADMIN_TOKEN` un token de administrador e `import_id` un nombre que
   eliges tú:

   ```bash
   curl -X POST "$SERVER/api/workflows/import/embedded-v2?dry_run=true&import_id=orders-cutover" \
     -H "Authorization: Bearer $ADMIN_TOKEN" \
     -H "X-Namespace: production" \
     -H "X-Durable-Workflow-Control-Plane-Version: 2" \
     -H "Content-Type: application/json" \
     --data-binary @storage/workflow-history/order-201.json
   ```

   La respuesta es `200` con `"eligible": true`, o `422` con una `rule` y un
   mensaje por cada motivo.

4. **Impórtala.** Envía la misma solicitud sin `dry_run=true&`. La respuesta es
   `201`. Si la envías otra vez, es `200` con `already_imported` y no cambia
   nada.

5. **Termina la copia antigua.** Hazlo antes de volver a iniciar los workers de
   colas. Si no, ambos lados continúan la ejecución y llaman dos veces a sus
   actividades:

   ```php
   use Workflow\V2\WorkflowStub;

   WorkflowStub::load('order-201')->terminate('Imported into the Server');
   ```

6. **Comprueba que la ejecución continúa** con `dw workflow:describe order-201`.
   A partir de ahora, las señales, consultas, actualizaciones y cancelaciones
   van al Server. Un temporizador conserva su hora original. Si esa hora pasó
   durante el traslado, el workflow continúa de inmediato.

#### Ejecuciones que el Server no asume {#open-runs-not-imported}

Deja que estas ejecuciones terminen en tu aplicación:

| La ejecución abierta | `rule` en la respuesta |
| --- | --- |
| espera, o ha esperado, una condición (`await` con una closure) | `open_run.condition_wait` |
| ha iniciado un workflow hijo, o es uno de ellos | `open_run.child_workflow`, `open_run.child_of_parent` |
| espera una señal con tiempo límite, o la ha esperado en vano | `open_run.signal_timeout` |
| usa `select()` para esperar el primero de varios resultados | `open_run.selection` |
| tiene un grupo paralelo con miembros que no son actividades ni temporizadores, o un grupo dentro de otro | `open_run.group_member`, `open_run.nested_group` |
| tiene un tiempo límite para todo el workflow | `open_run.workflow_timeout` |
| ya está haciendo la limpieza tras una cancelación | `open_run.cancellation_delivered` |
| tiene un temporizador cancelado | `open_run.timer_cancelled` |
| usa un flujo de mensajes | `open_run.message_stream` |
| ha aceptado una actualización que el workflow aún no ha aplicado | `open_run.update_not_applied` |
| tiene una tarea de workflow o de actividad fallida | `open_run.task_failed` |
| está fijada a un marcador de compatibilidad de workers | `open_run.compatibility` |

Estos casos los puedes resolver tú:

| `rule` en la respuesta | Qué hacer |
| --- | --- |
| `tasks.leased_task_present` | Un worker de colas aún tenía una tarea. Detén los workers, espera a que termine y exporta de nuevo |
| `bundle.redacted_payloads` | Exporta de nuevo sin ocultar datos |
| `bundle.integrity_failed` | El archivo se modificó después de la exportación. Exporta de nuevo |
| `workflow.non_terminal_not_current` | El workflow tiene una ejecución más reciente. Exporta esa |
| `workflow.source_runtime_unsupported` | Solo se pueden importar ejecuciones del paquete integrado 2.0, no las de Workflow v1 ni las de un Server |

## Workers en otros lenguajes {#other-languages}

Cuando una familia de workflows se ejecuta en Server, los workers Go, Python, Rust o
TypeScript pueden atender el mismo namespace, la misma cola de tareas y las mismas
claves de tipo que tus workers Laravel. Mantén las entradas y salidas de las
actividades independientes del lenguaje: arrays, objetos, cadenas, números,
booleanos y nulos. Las aplicaciones Laravel para Go y Laravel para Rust tienen
sus propias integraciones: consulta la [integración de Laravel con Go](/docs/polyglot/go/#laravel-go)
y [Si vienes de Laravel Workflow (Rust)](/docs/polyglot/rust-coming-from-laravel-workflows/).

## Véase también {#related-guides}

- [SDK de PHP](/docs/polyglot/php/) y sus [manejadores del puente para Laravel](https://php.durable-workflow.com/frameworks/laravel/#choose-an-explicit-list-of-classes)
- [Ejecutar el Server en producción](/docs/deployment/)
- [Documentación de Workflow v1](https://github.com/durable-workflow/workflow/tree/1.x), para el código del
  que partes
