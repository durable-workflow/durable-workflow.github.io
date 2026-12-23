---
sidebar_position: 9
title: SDK de PHP
description: Instala el SDK de PHP, ejecuta y prueba un worker, y descubre qué cambia respecto a los demás lenguajes.
tags:
  - php
  - sdk
  - workers
  - polyglot
keywords:
  - sample-app
  - SDK de PHP de Durable Workflow
  - worker remoto PHP
  - cliente PHP del servidor independiente
---

# SDK de PHP {#php-sdk}

Si estás empezando, haz primero el [Inicio
rápido](/docs/quickstart/#choose-one-language) y [Tu segundo
workflow](/docs/second-workflow/), ambos en PHP. Esta página contiene un worker
completo para un servicio real y explica qué es diferente en PHP. La
[documentación de PHP](https://php.durable-workflow.com/) contiene la guía
completa y todas las clases.

¿Usas Laravel o Symfony? Empieza por [Laravel y
Symfony](#laravel-and-symfony-bridges). ¿Vienes del paquete
`durable-workflow/workflow`? Consulta [Migrar desde el paquete de
Laravel](/docs/laravel-adoption/).

## Instalar {#install}

```bash
composer require %%artifact.publishedPhpSdkComposerPackage%%
```

El SDK necesita PHP 8.1 o posterior. Instala la extensión `pcntl` para tus
workers, de modo que puedan terminar su tarea cuando los detengas.

## Conectar y ejecutar un worker {#worker}

Pon el workflow y su actividad en un solo archivo:

```php title="handlers.php"
<?php

declare(strict_types=1);

require __DIR__.'/vendor/autoload.php';

use DurableWorkflow\Attribute\Activity;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\ActivityContext;
use DurableWorkflow\Worker\WorkflowContext;

final class ProcessOrder
{
    /** @param array{order_id: string} $order */
    #[Workflow('orders.process')]
    public function run(WorkflowContext $context, array $order): string
    {
        return $context->activity('orders.ship', [$order], [
            'start_to_close_timeout' => '30 seconds',
            'retry_policy' => ['max_attempts' => 5, 'backoff_seconds' => [2]],
        ]);
    }
}

final class OrderActivities
{
    /** @param array{order_id: string} $order */
    #[Activity('orders.ship')]
    public function ship(ActivityContext $context, array $order): string
    {
        return "label for {$order['order_id']}";
    }
}
```

El worker es un script que se ejecuta de forma continua. El SDK no lee variables
de entorno por sí mismo. Léelas en tu programa, con los [nombres que usan todos
los SDK](./sdk-environment.md):

```php title="worker.php"
<?php

declare(strict_types=1);

require __DIR__.'/handlers.php';

use DurableWorkflow\Client;
use DurableWorkflow\Worker;

$client = new Client(
    getenv('DURABLE_WORKFLOW_SERVER_URL') ?: 'http://localhost:8080',
    namespace: getenv('DURABLE_WORKFLOW_NAMESPACE') ?: 'default',
    token: getenv('DURABLE_WORKFLOW_AUTH_TOKEN') ?: null,
);

Worker::create($client, 'orders')
    ->register(ProcessOrder::class, OrderActivities::class)
    ->run();
```

Este script inicia un pedido y espera su resultado:

```php title="start.php"
<?php

declare(strict_types=1);

require __DIR__.'/vendor/autoload.php';

use DurableWorkflow\Client;

$client = new Client(
    getenv('DURABLE_WORKFLOW_SERVER_URL') ?: 'http://localhost:8080',
    namespace: getenv('DURABLE_WORKFLOW_NAMESPACE') ?: 'default',
    token: getenv('DURABLE_WORKFLOW_AUTH_TOKEN') ?: null,
);

$handle = $client->startWorkflow(
    workflowType: 'orders.process',
    workflowId: 'order-1042',
    taskQueue: 'orders',
    input: [['order_id' => 'order-1042']],
);

echo $handle->result(timeoutSeconds: 60), PHP_EOL;
```

Ejecuta `php worker.php` en una terminal y `php start.php` en otra.

- **Nombres:** lo que cuenta es `orders.process` y `orders.ship`. Puedes cambiar
  el nombre de las clases y los métodos de PHP, y un worker en otro lenguaje
  puede usar los mismos nombres.
- **Parada:** al recibir SIGTERM o Ctrl+C, el worker termina primero su tarea
  actual. Da a tu contenedor más tiempo del que necesita tu actividad más larga.
  Consulta [Graceful
  shutdown](https://php.durable-workflow.com/operate/graceful-shutdown/).

## Probar {#testing}

Esta prueba no necesita ningún Server. Comprueba qué paso da primero el workflow
y qué devuelve la actividad:

```php title="ProcessOrderTest.php"
<?php

declare(strict_types=1);

require_once __DIR__.'/handlers.php';

use DurableWorkflow\Client;
use DurableWorkflow\Testing\InMemoryTransport;
use DurableWorkflow\Testing\WorkerTestHarness;
use DurableWorkflow\Worker;
use PHPUnit\Framework\TestCase;

final class ProcessOrderTest extends TestCase
{
    public function testShipsTheOrder(): void
    {
        $order = ['order_id' => 'order-1042'];
        $client = new Client('http://test', transport: new InMemoryTransport());
        $harness = new WorkerTestHarness(
            Worker::create($client, 'orders')->register(ProcessOrder::class, OrderActivities::class),
        );

        $harness->assertWorkflowEmits('orders.process', 'schedule_activity', [$order]);
        self::assertSame('label for order-1042', $harness->runActivity('orders.ship', [$order]));
    }
}
```

Ejecútala:

```bash
composer require --dev phpunit/phpunit
vendor/bin/phpunit ProcessOrderTest.php
```

## Qué es diferente en PHP {#differences}

### Una tarea a la vez {#one-task-at-a-time}

Un worker de PHP hace una sola tarea a la vez. Mientras ejecuta una actividad
larga, ningún otro workflow de su cola de tareas avanza, a menos que haya un
segundo worker. Ejecuta varios con tu gestor de procesos o lanzando
`php worker.php` más de una vez. El Server reparte las tareas entre ellos.

### Código que admite replay {#replay-safe-code}

Después de un reinicio, el worker vuelve a ejecutar tu workflow desde el
principio, con los resultados registrados. Entonces debe dar los mismos pasos en
el mismo orden. En un workflow, escribe:

| En lugar de | Esto |
| --- | --- |
| `time()`, `new DateTimeImmutable()`, `now()` | `$context->replayNow()` |
| `random_int()`, `Str::uuid()` | `$context->sideEffect(fn () => …)` |
| `sleep()` | `$context->sleep('30 minutes')` |
| `Http::pool()`, `Concurrency::run()` | `$context->parallel([…])` |
| HTTP, archivos, una base de datos, Eloquent | una actividad |

Antes de cambiar los pasos de un workflow que tiene ejecuciones abiertas, lee
[Cambiar un workflow con ejecuciones abiertas](../features/versioning.md).

### Sin generadores {#no-generators}

Llama a `$context->activity()` directamente, sin `yield`. El SDK pausa tu método
con una Fiber de PHP.

### Duraciones {#durations}

Los límites de tiempo y `sleep()` aceptan segundos, una cadena como
`'30 minutes'` o un `DateInterval`. [Todas las
unidades](https://php.durable-workflow.com/build/workflows-activities/#durations)
están en la documentación de PHP.

## Laravel y Symfony {#laravel-and-symfony-bridges}

El mismo paquete se integra con ambos frameworks. Allí los workflows y las
actividades son clases normales, con inyección de dependencias y tu propia
configuración, y un comando de consola ejecuta el worker:

- [Laravel](https://php.durable-workflow.com/frameworks/laravel/), con PHP 8.2 o
  posterior para Laravel 12 (desde 12.77) y PHP 8.3 o posterior para Laravel 13 (desde 13.46)
- [Symfony](https://php.durable-workflow.com/frameworks/symfony/)

## Más en la documentación de PHP {#more}

| Quieres saber | Página |
| --- | --- |
| Señales, consultas y actualizaciones | [Messages](https://php.durable-workflow.com/build/messages/) |
| Reintentos, heartbeats y errores | [Failures and retries](https://php.durable-workflow.com/build/failures-retries/) |
| Todo lo que puede hacer el cliente | [Client setup](https://php.durable-workflow.com/getting-started/client-setup/) |
| La configuración de un worker | [Workers](https://php.durable-workflow.com/build/workers/) |
| Cómo ejecutar código alrededor de cada tarea | [Interceptors](https://php.durable-workflow.com/build/interceptors/) |
| Cómo hacer replay de ejecuciones registradas antes de publicar una versión | [Testing](https://php.durable-workflow.com/build/testing/) |
| Métricas y trazas | [Metrics](https://php.durable-workflow.com/operate/metrics/), [Tracing](https://php.durable-workflow.com/operate/tracing/) |
| Cómo cifrar entradas y resultados | [Payload protection](https://php.durable-workflow.com/build/payload-protection/) |
| Cómo ejecutar workers en producción | [Deployment](https://php.durable-workflow.com/operate/deployment/) |

Lo que funciona igual en todos los lenguajes, como las señales, los
temporizadores y los workflows hijos, está en [Crear
workflows](../defining-workflows/workflows.md), con ejemplos en PHP.

## Probar la Sample App {#try-the-sample-app}

[`php-laravel`](https://github.com/durable-workflow/sample-app/tree/main/apps/php-laravel)
es una aplicación Laravel. En un clon de la Sample App:

```bash
scripts/dev php-laravel
```
