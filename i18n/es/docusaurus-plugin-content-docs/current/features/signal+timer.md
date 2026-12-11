---
sidebar_position: 5
---

# Señal + temporizador {#signal--timer}

:::caution Biblioteca Laravel integrada

Esta página documenta la biblioteca Laravel integrada (`durable-workflow/workflow`), que está congelada: recibe correcciones de seguridad, pero no funciones nuevas. Los proyectos nuevos usan el modo servicio; consulta [Llevar una aplicación Laravel al modo servicio](/docs/laravel-adoption/).

:::

`Workflow\V2` admite `await($condition, timeout: $seconds, conditionKey: $key)` para esperas por condición con plazo y `await('signal-name', timeout: $seconds)` para esperas de señales con nombre y plazo.

Úsalo cuando el workflow deba continuar en cuanto un estado duradero reproducido se vuelva verdadero, pero también deba desbloquearse tras un plazo si ese estado nunca cambia.

Los workflows PHP en modo servicio usan el `timeout` de `WorkflowContext::waitCondition()` y `deferCondition()`. Desde PHP SDK 3.9.0 acepta las mismas cadenas de duración e intervalos que `await()` integrado; consulta [duraciones del PHP SDK](../polyglot/php.md#durations).

```php
use Workflow\UpdateMethod;
use function Workflow\V2\await;
use Workflow\V2\Attributes\Type;
use Workflow\V2\Workflow;

use function Workflow\V2\minutes;

#[Type('approval-with-timeout')]
class MyWorkflow extends Workflow
{
    private bool $ready = false;

    public function handle(): string
    {
        $approved = await(fn () => $this->ready, timeout: minutes(5), conditionKey: 'approval.ready');

        return $approved ? 'approved' : 'timed out';
    }

    #[UpdateMethod]
    public function markReady(bool $ready = true): array
    {
        $this->ready = $ready;

        return ['ready' => $this->ready];
    }
}
```

import SignalTimerSimulator from '@site/src/components/SignalTimerSimulator';

<SignalTimerSimulator />

`await()` con un parámetro `timeout:` funciona así:

- El predicado solo debe depender de entradas duraderas reproducidas (resultados de actividades, mutaciones de actualizaciones y resultados de hijos). El estado no duradero no despierta la espera.
- La clave opcional de condición es una etiqueta estable para el operador. La reproducción la valida frente al historial previo para que otro despliegue no reutilice silenciosamente el mismo paso con otro predicado.
- Si el predicado se cumple antes de dispararse el temporizador, `await()` devuelve `true`.
- Si vence primero el plazo, devuelve `false`.

Hay funciones auxiliares para expresar tiempos de espera legibles: `seconds()`, `minutes()`, `hours()`, `days()`, `weeks()`, `months()` y `years()`.

Para cambiar el predicado de forma duradera desde la aplicación, llama a la actualización declarada:

```php
use Workflow\V2\WorkflowStub;

$workflow = WorkflowStub::load('approval-with-timeout');

$workflow->markReady();
```

El modo integrado de Laravel usa el orden de los eventos en el historial de la ejecución. Una actualización aceptada antes del evento `TimerFired` de la espera puede cumplir la condición aunque el worker la aplique después de que se dispare el temporizador. Prevalece el primer estado que cumple la condición. Las actualizaciones fallidas y las aceptadas después de `TimerFired` no pueden cumplir esa condición. Si los eventos comparten una marca de tiempo, su posición en el historial determina el orden. Una vez resuelta la espera, la reproducción usa el resultado registrado.

La misma regla se aplica cuando una condición de `select()` compite con su plazo. Una señal con nombre puede resolver la espera si su recepción precede al evento `TimerFired` correspondiente.

Para señales con nombre, `await('name', timeout: minutes(5))` devuelve la carga de la señal al llegar y `null` si vence el plazo. `null` se reserva para el vencimiento: una señal sin argumentos produce `true`, con un argumento produce ese valor y con varios produce un array. `Workflow\V2` no usa los métodos mutadores heredados `#[SignalMethod]` para cambiar el estado.

Para el orden en modo servicio, consulta [condiciones con plazo en Native Server](../polyglot/workflow-signals.md#timed-condition-order).

## Función auxiliar `awaitWithTimeout()` {#awaitwithtimeout-helper}

`Workflow::awaitWithTimeout($timeout, $condition, $conditionKey = null)` abrevia `await($condition, timeout: $timeout, conditionKey: $conditionKey)`. Coloca el plazo primero para que su intención sea visible en la llamada.

```php
use function Workflow\V2\{await, minutes};
use Workflow\V2\Workflow;

#[Type('approval-with-timeout')]
class MyWorkflow extends Workflow
{
    private bool $ready = false;

    public function handle(): string
    {
        $approved = Workflow::awaitWithTimeout(
            minutes(5),
            fn () => $this->ready,
            'approval.ready',
        );

        return $approved ? 'approved' : 'timed out';
    }

    #[UpdateMethod]
    public function markReady(bool $ready = true): array
    {
        $this->ready = $ready;

        return ['ready' => $this->ready];
    }
}
```

El retorno es el mismo que en `await()` con `timeout:`: `true` si gana la condición, `false` si gana el plazo para un predicado callable, la carga si gana una señal con nombre y `null` si vence el plazo de esa señal.

`awaitWithTimeout()` se lee como «esperar como máximo este tiempo por una condición», frente a «esperar una condición con una opción de tiempo de espera». Elige la forma más clara en cada llamada: el runtime las trata igual y registran el mismo historial.
