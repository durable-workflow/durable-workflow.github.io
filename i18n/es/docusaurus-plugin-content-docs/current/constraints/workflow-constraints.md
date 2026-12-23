---
sidebar_position: 2
title: Reglas para el código de workflow
description: Qué puede y qué no puede hacer el código de workflow, por qué, y qué usar en lugar del reloj, los valores aleatorios, los hilos y los logs normales, en Go, PHP, Python, Rust y TypeScript.
tags:
  - determinism
  - replay
  - logging
keywords:
  - workflow determinista
  - restricciones de workflows
  - reloj seguro para replay
  - logs de workflow
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Reglas para el código de workflow {#workflow-constraints}

Un workflow sobrevive a una caída porque el worker puede reconstruirlo. El
worker vuelve a ejecutar tu función de workflow desde el principio y le entrega
el resultado registrado de cada paso ya hecho. Para eso, la función tiene que
dar siempre los mismos pasos en el mismo orden. Debe ser **determinista**.

Las actividades siguen otra regla. No se ejecutan de nuevo cuando se reconstruye
un workflow, pero tras un fallo una actividad puede ejecutarse por segunda vez.
Por eso tienen que [poder repetirse sin riesgo](./execution-guarantees.md).

| | Código de workflow | Código de actividad |
| --- | --- | --- |
| Red, archivos, bases de datos | No | Sí |
| El reloj, valores aleatorios, ID nuevos | Solo a través del SDK | Sí |
| Esperar | Solo con los temporizadores del SDK | Sí, dentro de los límites de tiempo de la actividad |
| Hilos, goroutines, tareas sin await | No, usa las llamadas en paralelo del SDK | Sí |
| Estado global que cambia, variables de entorno | No | Sí |
| Logs | Con el logger del SDK | Sí |

## Qué usar en su lugar {#replacements}

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

| En lugar de | Usa |
| --- | --- |
| `time.Now()` | `ctx.Now()` |
| `time.Sleep`, `time.After` | `workflow.Sleep` |
| `math/rand`, un UUID nuevo | `workflow.RandomInt64`, `workflow.RandomUUID`, `workflow.SideEffect` |
| Goroutines, canales, `select` | `workflow.Parallel`, `workflow.All`, `workflow.Select` |
| Recorrer un map para programar trabajo | Claves ordenadas |

El [analizador `workflowcheck`](../polyglot/go.md#workflowcheck) encuentra en
las funciones de workflow lecturas del reloj, valores aleatorios, recorridos de
maps, goroutines, canales y la E/S habitual.

</TabItem>
<TabItem value="php" label="PHP">

| En lugar de | Usa |
| --- | --- |
| `time()`, `new DateTimeImmutable()` | `$context->replayNow()` |
| `sleep()`, `usleep()` | `$context->sleep()` |
| `random_int()`, `uniqid()` | `$context->sideEffect()` |
| Llamadas directas a HTTP, base de datos o caché | `$context->activity()` |
| Llamadas durables concurrentes | `$context->all()`, `$context->select()` |

`replayNow()` lanza `ReplayClockUnavailable` cuando el SDK no puede demostrar la
hora; consulta [Hora del workflow segura para
replay](https://php.durable-workflow.com/build/workflows-activities/#read-replay-safe-workflow-time).

</TabItem>
<TabItem value="python" label="Python">

| En lugar de | Usa |
| --- | --- |
| `datetime.now()`, `time.time()` | `ctx.replay_now()`; `ctx.now()` es la hora fija de inicio de la ejecución |
| `time.sleep()`, `asyncio.sleep()` | `yield ctx.start_timer()` |
| `random.random()`, `uuid.uuid4()` | `ctx.random()`, `ctx.uuid4()`, `ctx.uuid7()` |
| Llamadas directas a HTTP, archivos o base de datos | `yield ctx.schedule_activity()` |
| Hilos o tareas | `ctx.parallel()`, `ctx.select()`, o un yield con una lista de comandos |

Consulta las [Reglas de determinismo](../polyglot/python.md#replay-safe-code).

</TabItem>
<TabItem value="rust" label="Rust">

| En lugar de | Usa |
| --- | --- |
| `SystemTime::now()` | `ctx.replay_now()` |
| `tokio::time::sleep` | `ctx.sleep()`, `ctx.start_timer()` |
| `thread_rng`, un UUID nuevo | `ctx.uuid_v4()`, `ctx.side_effect()` |
| `tokio::select!`, `tokio::spawn` | `ctx.select()`, `ctx.parallel()` |
| Recorrer un `HashMap` para programar trabajo | Un `BTreeMap` o claves ordenadas |

Consulta las [Reglas de determinismo de
Rust](../polyglot/rust.md#rust-determinism-rules).

</TabItem>
<TabItem value="typescript" label="TypeScript">

| En lugar de | Usa |
| --- | --- |
| `Date.now()`, `new Date()` | No disponible: el SDK de TypeScript no tiene un reloj seguro para replay. Pasa la hora como entrada o regístrala con `ctx.sideEffect()`. |
| `setTimeout` | `ctx.sleep()`, `ctx.condition()` |
| `Math.random()`, `crypto.randomUUID()` | `ctx.sideEffect()` |
| `Promise.all()`, `Promise.race()` sobre llamadas durables | `ctx.all()`, `ctx.race()`, `ctx.any()`, `ctx.allSettled()` |

El worker rechaza con `ungrouped_concurrent_await` una tarea que espera dos o
más llamadas durables mediante `Promise.all()` o `Promise.race()`. El código de
workflow se ejecuta sin sandbox; consulta [Definir workflows y
actividades](../polyglot/typescript.md#define).

</TabItem>
</Tabs>

Lo que el workflow necesite saber, pásaselo como entrada o léelo en una
actividad. Cuando cambies los pasos de un workflow que tiene ejecuciones
abiertas, consulta [Cambiar un workflow con ejecuciones
abiertas](../features/versioning.md).

Un worker que no puede hacer coincidir el código con el historial no adivina. La
ejecución se detiene y sigue abierta hasta que [despliegues código que
encaje](../features/versioning.md#blocked-run). Las [pruebas de
replay](../testing.md) detectan ese código antes de que lo despliegues.

## Logs {#workflow-logging}

Una llamada normal al log vuelve a escribir su línea cada vez que se reconstruye
el workflow. El logger del SDK la escribe solo la primera vez:

| SDK | Logger que tiene en cuenta el replay |
| --- | --- |
| Go | `ctx.Logger()` devuelve el `*slog.Logger` del worker con la identidad de la ejecución y de la tarea, y descarta los registros durante el replay. Consulta [Métricas y registros](https://go.durable-workflow.com/sdk/metrics/#Recorder). |
| PHP | `$context->logger()` escribe con el logger PSR-3 del worker, con la identidad de la ejecución, después de que el Server acepte la tarea de workflow. Consulta [Logging de workflow consciente de la reproducción](https://php.durable-workflow.com/build/workflows-activities/#log-from-workflow-code). |
| Python | `ctx.logger` calla durante el replay y no añade la identidad de la ejecución. Consulta [Registros conscientes de la reproducción](https://python.durable-workflow.com/guides/observing/#log-from-a-workflow). |
| Rust | `ctx.logger()` escribe en el suscriptor de `tracing` de la aplicación con la identidad de la ejecución. Consulta [Logging de workflows consciente del replay](https://rust.durable-workflow.com/durable_workflow/guide/observing/index.html#log-from-a-workflow). |
| TypeScript | `ctx.logger` escribe en el `logger` del worker con la identidad de la ejecución, y descarta los registros durante el replay. Consulta [Identidad del workflow y logs](../polyglot/typescript.md#identity-and-logging). |

Aun así, una línea puede faltar o aparecer dos veces cuando un worker se cae. Si
algo tiene que ocurrir justo cuando el workflow llega a ese punto, ponlo en una
actividad.
