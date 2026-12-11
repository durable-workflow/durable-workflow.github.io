---
sidebar_position: 22
tags:
  - payloads
  - encryption
---

# Proteger los datos de los flujos de trabajo

:::caution Biblioteca Laravel integrada

Esta página documenta la biblioteca Laravel integrada (`durable-workflow/workflow`), que está congelada: recibe correcciones de seguridad, pero no funciones nuevas. Los proyectos nuevos usan el modo servicio; consulta [Llevar una aplicación Laravel al modo servicio](/docs/laravel-adoption/).

:::

En Laravel integrado, activa la protección para cada flujo con `withPayloadProtection()`. La aplicación cifra de forma autenticada los valores Avro duraderos antes de guardarlos. Cada trama lleva el identificador de su clave. Los procesos que hacen llamadas y los workers de cola obtienen las claves del proveedor de la aplicación para ese espacio de nombres.

Usa V2 de Workflow 2.46.0 o posterior, PHP con `ext-sodium` y la cola y la base de datos de la [guía de inicio rápido de Laravel](../quickstart.md).

## Configurar las claves de la aplicación

Este ejemplo usa el espacio de nombres `default`. Genera la primera clave en una terminal local y compártela mediante el entorno de Tinker y de los workers de cola. En producción, distribuye las claves mediante un almacén de secretos. Ejecuta el ejemplo con la configuración de Laravel sin cachear para que los procesos nuevos lean los cambios del entorno.

```bash
export WORKFLOW_DEMO_KEY_V1="$(php -r 'echo base64_encode(random_bytes(32));')"
export WORKFLOW_DEMO_ACTIVE_KEY=v1
```

Guarda este archivo como `config/payload-protection.php`.

```php
<?php

return [
    'active' => env('WORKFLOW_DEMO_ACTIVE_KEY', 'v1'),
    'keys' => [
        'v1' => env('WORKFLOW_DEMO_KEY_V1'),
        'v2' => env('WORKFLOW_DEMO_KEY_V2'),
    ],
];
```

Añade las importaciones y el enlace de dependencias en `app/Providers/AppServiceProvider.php`. Si el proveedor ya tiene un método `register`, añade el enlace en ese método.

```php
<?php

namespace App\Providers;

use Illuminate\Support\ServiceProvider;
use InvalidArgumentException;
use Workflow\Serializers\PayloadProtection;
use Workflow\V2\Contracts\PayloadProtectionKeys;

final class AppServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->app->singleton(PayloadProtectionKeys::class, function ($app) {
            $settings = $app['config']->get('payload-protection');
            $keys = [];
            foreach ($settings['keys'] as $id => $encoded) {
                if ($encoded === null) {
                    continue;
                }
                $key = base64_decode($encoded, true);
                if ($key === false || strlen($key) !== 32) {
                    throw new InvalidArgumentException('Invalid workflow protection key.');
                }
                $keys[$id] = $key;
            }
            $protection = new PayloadProtection($keys, $settings['active']);

            return new class($protection) implements PayloadProtectionKeys {
                public function __construct(private readonly PayloadProtection $protection)
                {
                }

                public function forNamespace(string $namespace): ?PayloadProtection
                {
                    return $namespace === 'default' ? $this->protection : null;
                }
            };
        });
    }
}
```

## Iniciar un flujo protegido

Guarda esta clase en `app/Workflows/ProtectedOrder.php`. El flujo espera una señal de la aplicación con un argumento entero.

```php
<?php

namespace App\Workflows;

use Workflow\V2\Attributes\Signal;
use Workflow\V2\Workflow;
use function Workflow\V2\await;

#[Signal('approve', [['name' => 'quantity', 'type' => 'int', 'allows_null' => false]])]
final class ProtectedOrder extends Workflow
{
    public function handle(string $order): array
    {
        $quantity = await('approve');

        return ['order' => $order, 'quantity' => $quantity];
    }
}
```

Arranca `php artisan queue:work` con `v1` activa. En otro proceso con las mismas claves, ejecuta `php artisan tinker` e introduce el siguiente código. Espera a que la ejecución llegue a `waiting` antes de rotar la clave. Usa un identificador de flujo nuevo si repites el ejemplo.

```php
use App\Workflows\ProtectedOrder;
use Workflow\V2\WorkflowStub;

$workflow = WorkflowStub::make(ProtectedOrder::class, 'payload-rotation-demo', 'default')
    ->withPayloadProtection();
$workflow->start('private order λ');
```

## Rotar la clave y reanudar la ejecución

Detén el worker del ejemplo. Conserva `WORKFLOW_DEMO_KEY_V1`, añade la segunda clave y arranca un worker nuevo con `v2` activa. En producción, distribuye ambas claves a todos los procesos que hacen llamadas y a todos los workers del espacio de nombres antes de cambiar la clave de escritura. Reinicia los procesos de larga duración después del cambio.

```bash
export WORKFLOW_DEMO_KEY_V2="$(php -r 'echo base64_encode(random_bytes(32));')"
export WORKFLOW_DEMO_ACTIVE_KEY=v2
php artisan queue:work
```

Abre una sesión nueva de Tinker con la nueva configuración y envía la señal. El worker abre la entrada anterior con `v1` y escribe el resultado nuevo con `v2`.

```php
use App\Workflows\ProtectedOrder;
use Workflow\V2\WorkflowStub;

$workflow = WorkflowStub::make(ProtectedOrder::class, 'payload-rotation-demo', 'default');
$workflow->withRequestId('approve-once')->signal('approve', 7);
```

Cuando termine la ejecución, lee el resultado en la misma sesión de Tinker.

```php
$workflow->refresh()->output();
// ['order' => 'private order λ', 'quantity' => 7]
```

## Alcance de la protección y retención

La protección cubre los argumentos y resultados duraderos de flujos y actividades ordinarias, los resultados registrados de efectos secundarios y los valores de señales y actualizaciones de la aplicación. Los flujos hijos y las ejecuciones de continue-as-new heredan la protección. El controlador de [almacenamiento externo de datos](./external-payload-storage.md) recibe los bytes cifrados. Las consultas de la aplicación usan las claves para reconstruir el estado en memoria. La entrada por webhook y las consultas del plano de control rechazan las ejecuciones protegidas.

Los identificadores, nombres, colas, atributos de búsqueda, campos de memo y textos de error de la aplicación siguen visibles. Mantén los datos sensibles fuera de esos campos y de los registros. Los detalles de heartbeat de las actividades, los checkpoints y el puente alojado de tareas de actividad quedan fuera del alcance. Las vistas de operación pueden mostrar un indicador de protección para valores opacos.

Conserva cada clave antigua hasta que caduquen o se eliminen los historiales, los objetos externos y las copias de restauración que la necesitan. Si falta una clave, la aplicación devuelve `payload_key_unavailable` y el valor permanece ilegible. La rotación conserva el cifrado original en el historial retenido.
