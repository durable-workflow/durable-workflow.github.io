---
sidebar_position: 4
title: Llevar una aplicación Laravel al modo servicio
description: Traslada una aplicación Laravel de Workflow v1 o de la biblioteca integrada 2.0 al modo servicio, con el puente para Laravel del SDK de PHP y un Server autogestionado, incluidos el drenaje, la transición y la reversión.
tags:
  - laravel
  - migration
  - service-mode
keywords:
  - migración de Durable Workflow en Laravel
  - modo servicio en Laravel
  - de v1 a modo servicio
  - de integrado a modo servicio
  - puente Laravel de durable-workflow/sdk
---

# Llevar una aplicación Laravel al modo servicio {#move-a-laravel-app-to-service-mode}

Las aplicaciones Laravel ejecutan Durable Workflow en modo servicio. Un Server
autogestionado conserva el estado duradero, los temporizadores y la entrega de
tareas. Tu aplicación Laravel mantiene su inyección de dependencias,
configuración, Artisan, registros, eventos y simulaciones de prueba, y usa el
puente para Laravel del SDK de PHP para iniciar workflows y ejecutar workers.

La biblioteca Laravel integrada (`durable-workflow/workflow`) ejecutaba el motor
dentro de la aplicación. Está congelada: recibe correcciones de seguridad, pero
no funciones nuevas, y no se retira nada para los usuarios existentes. Esta
página traslada una aplicación existente desde esa biblioteca, ya sea Workflow
v1 o la línea integrada 2.0, al modo servicio. ¿Empiezas un proyecto nuevo?
Sigue el [inicio rápido](/docs/quickstart/) y la
[guía del SDK de PHP](/docs/polyglot/php/).

## Identifica tu punto de partida {#starting-point}

| Punto de partida | Cómo reconocerlo | Ejecuciones en curso | Detalles |
| --- | --- | --- | --- |
| Workflow v1 | `durable-workflow/workflow` 1.x. Los workflows extienden `Workflow\Workflow` y usan `yield` desde un generador `execute()`. | Terminan en v1. El historial v1 no se puede importar a Server. | [Desde Workflow v1](#from-v1) |
| 2.0 integrado | `durable-workflow/workflow` 2.x. Los workflows extienden `Workflow\V2\Workflow` e implementan `handle()`. | Terminan donde están o se importan a Server si reúnen los requisitos. | [Desde 2.0 integrado](#from-embedded-v2) |

Las dos rutas llegan al mismo destino y comparten los pasos siguientes. Solo
cambian el código y el tratamiento de las ejecuciones en curso.

## Qué cambia {#what-changes}

| Aspecto | Antes: v1 o 2.0 integrado | Después: modo servicio |
| --- | --- | --- |
| Propietario del runtime | La aplicación Laravel ejecuta el motor, el historial, los temporizadores y la reproducción. | Tu equipo opera un Server autogestionado. Laravel ejecuta clientes y workers, no el runtime. |
| Paquete Composer | `durable-workflow/workflow` | `durable-workflow/sdk`. No depende de `durable-workflow/workflow`. |
| Procesos | Procesos web y CLI, más workers de colas Laravel u Horizon. | Procesos web y CLI, más `php artisan durable-workflow:worker` y Server. |
| Estado y colas | Filas de workflow en la base de datos de la aplicación; trabajos de workflow, actividad y temporizador en colas Laravel. | Historial y estado de tareas en la persistencia de Server. `DURABLE_WORKFLOW_TASK_QUEUE` nombra una cola de tareas de Server, no una conexión de colas Laravel. Tu base de datos no necesita tablas de workflow. |
| Identidad de workflows y actividades | Nombres de clase PHP (v1) o alias bajo `workflows.v2.types` (2.0 integrado). | Claves de tipo de cadena como `#[Workflow('orders.fulfill')]`, que pueden atender workers de cualquier lenguaje. |
| Interfaz de operador | El paquete Composer de Waterline dentro de la aplicación. | [Waterline incorporado en Server](/docs/monitoring/#built-in-waterline) desde 3.52.1, desactivado hasta que lo actives. |

## Requisitos {#requirements}

El puente para Laravel del SDK de PHP 3.51.0 y posteriores necesita Laravel
12.77.0 o posterior en 12.x con PHP 8.2 o posterior, o Laravel 13.46.0 o
posterior en 13.x con PHP 8.3 o posterior. Consulta los
[requisitos del SDK de PHP](/docs/polyglot/php/#requirements) y las
[versiones de Laravel compatibles publicadas](/docs/compatibility/#laravel-support).
Una aplicación v1 antigua puede necesitar antes una actualización del
framework. Conserva su runtime v1 y sus ejecuciones abiertas durante esa
actualización.

## 1. Inicia un Server {#start-a-server}

Para desarrollo, inicia el [Server local del inicio rápido](/docs/quickstart/#2-start-the-local-server).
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
| `DURABLE_WORKFLOW_WORKER_TOKEN` | La credencial de los procesos `durable-workflow:worker`. |
| `DURABLE_WORKFLOW_AUTH_TOKEN` | Una sola credencial para ambos roles, cuando se autoriza deliberadamente para los dos. |

Para el Server local bastan `DURABLE_WORKFLOW_SERVER_URL=http://localhost:8080`
y `DURABLE_WORKFLOW_AUTH_TOKEN=dev-token`. Una aplicación cuyo
`config/durable-workflow.php` se publicó con una versión anterior del SDK sigue
leyendo los nombres con los que se publicó; vuelve a publicarlo.

## 3. Porta el código de workflows y actividades {#port-the-code}

Escribe las clases de modo servicio junto a las antiguas, por ejemplo en un
namespace nuevo `App\Durable`. Conserva las clases antiguas hasta que termine
cada ejecución iniciada en el runtime antiguo, porque esas ejecuciones todavía
las reproducen.

| Antes | Después: SDK de PHP |
| --- | --- |
| Una clase de workflow extiende `Workflow\Workflow` (v1) o `Workflow\V2\Workflow` (2.0 integrado). | Una clase normal con un método `#[Workflow('type.key')]` que recibe un `WorkflowContext`. |
| `yield activity(ReserveInventoryActivity::class, $id)` (v1) o `activity(...)` (2.0 integrado). | `$context->activity('orders.reserve', [$id])`, direccionada por clave de tipo. |
| Una actividad extiende `Activity`, con `execute()` (v1) o `handle()` (2.0 integrado). | Una clase normal con un método `#[Activity('type.key')]` que recibe un `ActivityContext`. Laravel la construye, así que las dependencias usan el constructor. |
| `WorkflowStub::make(...)->start(...)` | Inyecta `LaravelWorkflowClientInterface` y llama a `start()`. |
| `$connection`, `$queue` o `WorkflowOptions` seleccionan una cola Laravel. | La opción `task_queue` o `DURABLE_WORKFLOW_TASK_QUEUE` selecciona una cola de tareas de Server. |
| Cadenas `'30 minutes'` en `timer()` y `await()`. | Las mismas cadenas, `DateInterval` y `CarbonInterval`, desde el SDK de PHP 3.9.0. Reescribe las cadenas ISO 8601 como `new DateInterval(...)`. Consulta [duraciones](/docs/polyglot/php/#durations). |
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
compararlo con la versión de modo servicio.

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

El workflow y la actividad de modo servicio usan claves de tipo de cadena.
Laravel construye ambas clases, así que sus dependencias usan constructores
normales. Toda lectura de un workflow reproducido debe ser determinista y
respaldada por configuración; base de datos, red, reloj y otros efectos
secundarios pertenecen a las actividades:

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

## 4. Ejecuta workers en modo servicio {#run-workers}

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
  php artisan durable-workflow:worker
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

## 5. Drenar, cambiar de entorno y revertir {#drain-cut-over-roll-back}

Cambiar un requisito de Composer no mueve un workflow en curso, su historial,
un temporizador diferido, un reintento de actividad ni un trabajo de cola listo
o reservado. Trata el runtime antiguo y Server como sistemas duraderos
separados durante toda la transición.

### 1. Establecer el punto de recuperación {#1-establish-the-recovery-cut}

Antes de cambiar tráfico:

- Inventaría la conexión de base de datos v1 o integrada, todas las colas de
  workflow y actividad configuradas, la cuenta, región y prefijo del backend de
  colas, los bloqueos de caché y la referencia del gestor de secretos a la
  `APP_KEY` original.
- Bloquea los nuevos inicios y la entrada de mensajes el tiempo necesario para
  dejar el origen en reposo. Detén cada worker al terminar su trabajo actual;
  `queue:restart` por sí solo no deja el origen en reposo si un supervisor
  sustituye el proceso de inmediato.
- Drena todas las ejecuciones de origen o captura un punto de recuperación
  coherente con la aplicación que incluya SQL y todos los trabajos de cola
  listos, diferidos y reservados. Una copia de seguridad solo de la base de
  datos no recrea temporizadores, reintentos ni actividades respaldados por
  colas.
- Registra qué runtime posee cada ID de workflow no terminal. Señales,
  consultas, actualizaciones, cancelación, terminación, reparación y lecturas de
  resultados deben seguir respetando ese registro de propiedad.

### 2. Aplicar la regla de tu punto de partida {#2-apply-the-rule-for-your-starting-point}

#### Desde Workflow v1 {#from-v1}

- **Las ejecuciones en curso** terminan en v1. Conserva el paquete v1, sus
  tablas, los consumidores de colas Laravel y el estado de las colas, y la
  `APP_KEY` original, hasta que todas las ejecuciones v1 sean terminales. Server
  no puede importar historial v1, y los workers que no son PHP no pueden
  reproducirlo.
- **Las nuevas ejecuciones** se inician con el cliente del SDK de PHP cuando
  supera una prueba canaria.
- **Para revertir**, vuelve a dirigir los nuevos inicios al iniciador v1: el
  runtime v1 sigue intacto. Las ejecuciones que ya empezaron en Server se quedan
  allí; deja que sus workers las terminen o cancélalas. No restaures SQL sobre un
  estado de colas más reciente.

#### Desde 2.0 integrado {#from-embedded-v2}

- **Las ejecuciones en curso** terminan donde están en el runtime integrado, o
  pasan a Server mediante la exportación, la simulación y la importación atómica
  admitidas de una ejecución elegible y en reposo. Sigue
  [importar ejecuciones integradas elegibles](/docs/polyglot/embedded-to-server/#phase-e-import-eligible-embedded-v2-runs).
  La importación rechaza el historial con datos eliminados, las tareas con
  lease, los intentos de actividad en curso y otras instantáneas inseguras.
  Exportar historial por sí solo aporta datos de auditoría; solo la importación
  validada crea estado propiedad de Server.
- **Las nuevas ejecuciones** se inician con el cliente del SDK de PHP una vez
  superadas las comprobaciones de descubrimiento de Server, namespace, registro
  de workers y cola de tareas.
- **Para revertir**, vuelve a dirigir los nuevos inicios al iniciador integrado.
  Una importación fallida no escribe una ejecución parcial. Tras confirmarse una
  importación, Server es propietario de esa ejecución; no reanudes la copia
  integrada.

### 3. Demostrar el modo servicio antes de cambiar tráfico {#3-prove-service-mode-before-switching-traffic}

1. Configura un namespace, una cola de tareas y un conjunto estable de tipos de
   workflow y actividad.
2. Inicia Server y sus workers SDK junto al runtime antiguo.
3. Verifica el descubrimiento de Server, las credenciales por rol, el registro
   de workers, las claves de tipo anunciadas, la visibilidad de la cola de
   tareas y los diagnósticos de Laravel.
4. Envía un pedido canario o de sombra con identidad única y espera un
   resultado terminal en la interfaz de operador del destino.
5. Cambia los nuevos inicios familia de workflow a familia de workflow. Impide
   que la misma clave de negocio se inicie en ambos runtimes.
6. Conserva los workers de origen, el estado de las colas, las credenciales, los
   registros y eventos y la interfaz de operador antigua hasta que cada
   ejecución propiedad del origen sea terminal o haya completado una importación
   autogestionada admitida.

### 4. Retirar el runtime antiguo {#4-retire-the-old-runtime}

Cuando todas las ejecuciones propiedad del runtime antiguo sean terminales o se
hayan importado, detén sus workers de colas y elimina después
`durable-workflow/workflow`, las clases antiguas de workflows y actividades y el
paquete Composer de Waterline. Conserva una copia de seguridad de las tablas de
workflow antiguas durante el tiempo que exija tu política de auditoría antes de
eliminarlas. Retirar un paquete, cola, tabla, secreto o despliegue de Waterline
es el último paso, nunca el mecanismo de transición.

## Workers en otros lenguajes {#other-languages}

Cuando una familia de workflows se ejecuta en Server, los workers Go, Python, Rust o
TypeScript pueden atender el mismo namespace, la misma cola de tareas y las mismas
claves de tipo que tus workers Laravel. Mantén las entradas y salidas de las
actividades independientes del lenguaje: arrays, objetos, cadenas, números,
booleanos y nulos. Las aplicaciones Laravel para Go y Laravel para Rust tienen
sus propias integraciones: consulta la [integración de Laravel con Go](/docs/polyglot/go/#laravel-go)
y [Si vienes de Laravel Workflow (Rust)](/docs/polyglot/rust-coming-from-laravel-workflows/).

## Guías relacionadas {#related-guides}

- [SDK de PHP](/docs/polyglot/php/) y sus [manejadores del puente para Laravel](/docs/polyglot/php/#laravel-bridge-handlers)
- [Server autogestionado](/docs/polyglot/server/)
- [Variables de entorno del SDK](/docs/polyglot/sdk-environment/)
- [Migración de integrado a Server](/docs/polyglot/embedded-to-server/): el
  runbook del lado de Server, incluida la importación de ejecuciones integradas
  elegibles
- [Traslado entre runtimes en modo servicio](/docs/polyglot/runtime-migration/)
- [Documentación de Workflow v1](https://github.com/durable-workflow/workflow/tree/1.x), para el código del
  que partes
