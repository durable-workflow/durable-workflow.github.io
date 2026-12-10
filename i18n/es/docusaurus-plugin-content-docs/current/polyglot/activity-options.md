---
sidebar_position: 6
title: Opciones de actividad entre SDKs
description: Relaciona las opciones de cola, reintentos y timeouts de las actividades entre los SDKs de PHP, Python y Rust, con sus unidades y el campo del Server que fija cada una.
tags:
  - PHP
  - Python
  - Rust
  - activities
keywords:
  - opciones de actividad
  - política de reintentos
  - backoff_seconds
  - backoff_intervals
  - start_to_close_timeout
---

# Opciones de actividad entre SDKs {#activity-options-across-sdks}

Un workflow escrito en un lenguaje puede llamar a una actividad que ejecuta un worker en otro
lenguaje. Los SDKs de PHP, Python y Rust nombran algunas opciones de actividad de forma distinta
y usan unidades distintas, pero cada opción fija el mismo campo del comando `schedule_activity`.
El Server aplica ese campo igual, sea cual sea el SDK que lo envió.

## La misma llamada a una actividad en cada SDK {#the-same-call}

Cada llamada de abajo ejecuta `payments.capture` en la cola `payments`. Permite cinco intentos
con esperas de 1, 2, 4 y 8 segundos entre reintentos, nunca reintenta un fallo `CardDeclined` y
limita un intento a 30 segundos y la actividad completa a 10 minutos.

```php
$receipt = $context->activity('payments.capture', [$orderId], [
    'queue' => 'payments',
    'start_to_close_timeout' => 30,
    'schedule_to_close_timeout' => '10 minutes',
    'retry_policy' => [
        'max_attempts' => 5,
        'backoff_seconds' => [1, 2, 4, 8],
        'non_retryable_error_types' => ['CardDeclined'],
    ],
]);
```

```python
from durable_workflow import ActivityRetryPolicy

receipt = yield ctx.schedule_activity(
    "payments.capture",
    [order_id],
    queue="payments",
    start_to_close_timeout=30,
    schedule_to_close_timeout=600,
    retry_policy=ActivityRetryPolicy(
        max_attempts=5,
        backoff_seconds=[1, 2, 4, 8],
        non_retryable_error_types=["CardDeclined"],
    ),
)
```

```rust
use std::time::Duration;

use durable_workflow::{ActivityOptions, ActivityRetryPolicy};

let receipt: String = ctx
    .activity_typed_with_options(
        "payments.capture",
        ActivityOptions::new()
            .task_queue("payments")
            .start_to_close_timeout(Duration::from_secs(30))
            .schedule_to_close_timeout(Duration::from_secs(10 * 60))
            .retry_policy(
                ActivityRetryPolicy::new(5)
                    .backoff_intervals([1, 2, 4, 8].map(Duration::from_secs))
                    .non_retryable_error_type("CardDeclined"),
            ),
        order_id,
    )
    .await?;
```

## Correspondencia de opciones {#option-mapping}

En PHP, las opciones son claves del array de opciones que se pasa a `$context->activity()`. En
Python, son argumentos con nombre de `ctx.schedule_activity()`, y los campos de reintento están
en `ActivityRetryPolicy`. En Rust, son métodos de `ActivityOptions` y `ActivityRetryPolicy` que
se pasan a `ctx.activity_with_options` o `ctx.activity_typed_with_options`.
Cada opción fija el [campo de `schedule_activity`](./worker-protocol.md#command-types) de la
última columna.

| Opción | PHP | Python | Rust | Campo del Server |
| --- | --- | --- | --- | --- |
| Cola de tareas | `'queue' => 'payments'` | `queue="payments"` | `.task_queue("payments")` | `queue` |
| Intentos, incluido el primero | `'retry_policy' => ['max_attempts' => 5]` | `ActivityRetryPolicy(max_attempts=5)` | `ActivityRetryPolicy::new(5)` | `retry_policy.max_attempts` |
| Esperas entre reintentos | `'backoff_seconds' => [1, 2, 4]` en `retry_policy`, segundos enteros | `backoff_seconds=[1, 2, 4]`, segundos enteros, o `ActivityRetryPolicy.exponential(..)` | `.backoff_intervals([..])` con valores `Duration`, o `.exponential_backoff(initial, coefficient, maximum)` | `retry_policy.backoff_seconds` |
| Tipos de fallo que no se reintentan | `'non_retryable_error_types' => [..]` en `retry_policy` | `non_retryable_error_types=[..]` | `.non_retryable_error_types([..])` o `.non_retryable_error_type(..)` | `retry_policy.non_retryable_error_types` |
| Un intento, de principio a fin | `'start_to_close_timeout' => 30` | `start_to_close_timeout=30` | `.start_to_close_timeout(Duration)` | `start_to_close_timeout` |
| Espera en la cola antes de que empiece un intento | `'schedule_to_start_timeout' => 60` | `schedule_to_start_timeout=60` | `.schedule_to_start_timeout(Duration)` | `schedule_to_start_timeout` |
| La actividad completa, en todos los intentos | `'schedule_to_close_timeout' => 600` | `schedule_to_close_timeout=600` | `.schedule_to_close_timeout(Duration)` | `schedule_to_close_timeout` |
| Intervalo máximo entre heartbeats | `'heartbeat_timeout' => 15` | `heartbeat_timeout=15` | `.heartbeat_timeout(Duration)` | `heartbeat_timeout` |

La opción de cola se llama `queue` en PHP y Python, y `task_queue` en Rust. Las tres fijan el
mismo campo `queue`.

## Plazo predeterminado para las actividades remotas {#default-remote-activity-deadline}

Desde Native Server 3.35.0, las actividades remotas recién programadas tienen un plazo de una hora desde el inicio hasta la finalización si omiten los plazos de inicio a fin, de programación a fin y de heartbeat. El plazo de programación a inicio limita la espera en cola y deja vigente ese valor predeterminado. Esta regla también se aplica a las actividades remotas independientes.

Al crear o actualizar un namespace, asigna un entero positivo a `default_activity_start_to_close_timeout_seconds`. Usa `null` para restablecer los 3600 segundos. El servidor guarda el plazo efectivo al programar la actividad y lo usa en cada intento, incluidos los reintentos. Las actividades ya programadas conservan su política registrada.

## Unidades {#units}

El Server guarda cada timeout y cada espera entre reintentos en segundos enteros.

- En **PHP**, los timeouts aceptan segundos como entero o decimal, una cadena como
  `'10 minutes'`, o un `DateInterval` o `CarbonInterval`. Las formas de duración distintas de
  los segundos requieren PHP SDK 3.9.0 o posterior. Cada valor se redondea hacia arriba a
  segundos enteros, y el timeout de una actividad debe ser de al menos un segundo.
  `backoff_seconds` es una lista de segundos enteros.
- En **Python**, los timeouts son segundos enteros y deben ser de al menos un segundo.
  `backoff_seconds` es una lista de segundos enteros. `ActivityRetryPolicy.exponential(..)` y
  los campos `initial_interval_seconds` y `maximum_interval_seconds` aceptan fracciones de
  segundo, y cada espera generada se redondea hacia arriba a segundos enteros.
- En **Rust**, los timeouts y las esperas son valores `std::time::Duration`. Cada uno se
  redondea hacia arriba a segundos enteros, así que `Duration::from_millis(100)` se convierte en
  un segundo. Un timeout debe ser mayor que cero.

`max_attempts` cuenta todos los intentos, incluido el primero. Cuando hay más reintentos que
esperas, se repite la última: cinco intentos con `backoff_seconds` `[1, 2]` esperan 1, 2, 2 y 2
segundos. El Server guarda la política al programar la actividad, y los reintentos conservan
esa política guardada aunque el código del workflow cambie después.

## Clasificar un fallo en varios SDK {#portable-activity-failures}

Un periodo contable cerrado es un fallo de negocio. Informa del mismo tipo y mensaje en cada manejador de actividades en modo servicio. Estos ejemplos indican al worker que detenga los reintentos.

**PHP**

```php
use DurableWorkflow\Exception\ActivityFailure;

throw ActivityFailure::nonRetryable('ledger.period_closed', 'The ledger period is closed.');
```

**Python**

```python
from durable_workflow import ActivityFailure

raise ActivityFailure("ledger.period_closed", "The ledger period is closed.", non_retryable=True)
```

**Rust**

```rust
use durable_workflow::ActivityError;

return Err(ActivityError::new("ledger.period_closed", "The ledger period is closed.")
    .non_retryable(true)
    .into());
```

Una actividad también puede comunicar el mismo tipo sin activar la marca de no reintento. Para detener los reintentos desde el workflow, incluye `ledger.period_closed` en `non_retryable_error_types`. Tanto las actividades remotas como las locales comparan el tipo completo y distinguen mayúsculas y minúsculas. Consulta `exception_type` y `non_retryable` en el evento terminal `ActivityFailed` del historial.

Las pruebas con los SDK instalados confirmaron el tipo informado y un único intento. [PHP y Rust](https://github.com/durable-workflow/.github/issues/530#issuecomment-7358919036) · [Python](https://github.com/durable-workflow/.github/issues/530#issuecomment-7357036617)

## Páginas relacionadas {#related-pages}

- [Duraciones en el SDK de PHP](./php.md#durations)
- [SDK de Python](./python.md)
- [Esperas entre reintentos de actividades en el SDK de Rust](./rust.md#activity-retry-backoff)
- [Tipos de comando del protocolo de workers](./worker-protocol.md#command-types)
- [Registrar los handlers del puente de Laravel](./php.md#laravel-bridge-handlers), para que el
  worker de PHP atienda las actividades que llaman otros lenguajes
