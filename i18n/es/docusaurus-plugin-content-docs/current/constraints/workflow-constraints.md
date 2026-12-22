---
sidebar_position: 2
description: Las reglas de determinismo para el código de workflow en los SDK de Go, PHP, Python, Rust y TypeScript, los helpers seguros ante el replay que sustituyen a relojes, aleatoriedad y E/S, y los logs conscientes del replay.
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Restricciones de workflows {#workflow-constraints}

Cada tarea de workflow entrega a un worker el historial de la ejecución, y el
SDK vuelve a ejecutar la función de workflow desde el principio, emparejando
cada llamada durable que hace con los eventos registrados. La función de
workflow debe hacer las mismas llamadas durables, en el mismo orden, cada vez
que ve el mismo historial. Cuando no lo hace, el SDK no puede emparejar el
historial, la tarea de workflow falla y el Server registra el fallo y reintenta
la tarea en lugar de registrar comandos nuevos.

Por tanto, el código de workflow no debe depender de nada que pueda cambiar
entre ejecuciones del mismo historial:

- **El reloj.** Usa el reloj seguro ante el replay del SDK cuando lo tenga, pasa
  la hora como argumento o regístrala con un
  [efecto secundario](../features/side-effects.md). Espera con temporizadores
  durables, nunca durmiendo el hilo.
- **La aleatoriedad y los ID nuevos.** Usa los helpers seguros ante el replay
  del SDK o un efecto secundario.
- **La E/S y el estado en vivo.** Las llamadas de red, los archivos, las bases
  de datos, las cachés, las variables de entorno, el usuario actual y el estado
  global mutable pertenecen a las actividades. Pasa como argumentos los valores
  que necesita el workflow, o léelos en una actividad.
- **La concurrencia.** Ejecuta llamadas durables de forma concurrente solo
  mediante los helpers de paralelismo y selección del SDK. Los hilos, las
  goroutines y las carreras de promesas ordinarias terminan en un orden que
  depende de los tiempos.
- **La iteración sin orden.** Ordena las claves de un mapa antes de programar
  trabajo a partir de él.
- **Los cambios de código.** Cambiar las llamadas durables que hace un workflow
  en ejecución requiere un [marcador de versión](../features/versioning.md).

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

| En lugar de | Usa |
| --- | --- |
| `time.Now()` | `ctx.Now()` |
| `time.Sleep`, `time.After` | `workflow.Sleep` |
| `math/rand`, un UUID nuevo | `workflow.RandomInt64`, `workflow.RandomUUID`, `workflow.SideEffect` |
| Goroutines, canales, `select` | `workflow.Parallel`, `workflow.All`, `workflow.Select` |
| Recorrer un mapa para programar trabajo | Claves ordenadas |

El [analizador `workflowcheck`](../polyglot/go.md#workflowcheck) encuentra
lecturas del reloj, valores aleatorios, iteración de mapas, goroutines, canales
y E/S habitual en las funciones de workflow.

</TabItem>
<TabItem value="php" label="PHP">

| En lugar de | Usa |
| --- | --- |
| `time()`, `new DateTimeImmutable()` | `$context->replayNow()` |
| `sleep()`, `usleep()` | `$context->sleep()` |
| `random_int()`, `uniqid()` | `$context->sideEffect()` |
| Llamadas directas HTTP, a base de datos o a caché | `$context->activity()` |
| Llamadas durables concurrentes | `$context->all()`, `$context->select()` |

`replayNow()` lanza `ReplayClockUnavailable` donde el SDK no puede demostrar la
hora; consulta [Hora del workflow segura ante el replay](../polyglot/php.md#replay-safe-workflow-time).

</TabItem>
<TabItem value="python" label="Python">

| En lugar de | Usa |
| --- | --- |
| `datetime.now()`, `time.time()` | `ctx.replay_now()`; `ctx.now()` es la hora de inicio fija de la ejecución |
| `time.sleep()`, `asyncio.sleep()` | `yield ctx.start_timer()` |
| `random.random()`, `uuid.uuid4()` | `ctx.random()`, `ctx.uuid4()`, `ctx.uuid7()` |
| Llamadas directas HTTP, a archivos o a base de datos | `yield ctx.schedule_activity()` |
| Hilos o tareas | `ctx.parallel()`, `ctx.select()`, o hacer `yield` de una lista de comandos |

Consulta [Reglas de determinismo](../polyglot/python.md#determinism-rules).

</TabItem>
<TabItem value="rust" label="Rust">

| En lugar de | Usa |
| --- | --- |
| `SystemTime::now()` | `ctx.replay_now()` |
| `tokio::time::sleep` | `ctx.sleep()`, `ctx.start_timer()` |
| `thread_rng`, un UUID nuevo | `ctx.uuid_v4()`, `ctx.side_effect()` |
| `tokio::select!`, `tokio::spawn` | `ctx.select()`, `ctx.parallel()` |
| Iterar un `HashMap` para programar trabajo | Un `BTreeMap` o claves ordenadas |

Consulta [Reglas de determinismo de Rust](../polyglot/rust.md#rust-determinism-rules).

</TabItem>
<TabItem value="typescript" label="TypeScript">

| En lugar de | Usa |
| --- | --- |
| `Date.now()`, `new Date()` | No se proporciona: el SDK de TypeScript no tiene reloj seguro ante el replay. Pasa la hora como entrada o regístrala con `ctx.sideEffect()`. |
| `setTimeout` | `ctx.sleep()`, `ctx.condition()` |
| `Math.random()`, `crypto.randomUUID()` | `ctx.sideEffect()` |
| `Promise.all()`, `Promise.race()` sobre llamadas durables | `ctx.all()`, `ctx.race()`, `ctx.any()`, `ctx.allSettled()` |

El worker rechaza con `ungrouped_concurrent_await` una tarea que espera dos o
más llamadas durables mediante `Promise.all()` o `Promise.race()`. El código de
workflow se ejecuta sin sandbox; consulta [Definir workflows y actividades](../polyglot/typescript.md#define).

</TabItem>
</Tabs>

Las [pruebas de replay](../testing.md) contra historiales registrados detectan
lo que se les escapa a estas reglas y herramientas.

## Logs desde el código de workflow {#workflow-logging}

El SDK hace el replay de un workflow a partir de su historial en cada tarea de
workflow, así que una llamada de log ordinaria en el código de workflow vuelve a
escribir en cada tarea. Un workflow de 50 pasos escribe su primera línea 50
veces. Usa en su lugar el logger consciente del replay del SDK. Solo escribe
cuando el código se ejecuta por primera vez.

| SDK | Logger consciente del replay |
| --- | --- |
| Go | `ctx.Logger()` devuelve el `*slog.Logger` del worker con la identidad de la ejecución y de la tarea, y descarta los registros durante el replay. Consulta [Métricas y logs](../polyglot/go.md#metrics). |
| PHP | `$context->logger()` escribe mediante el logger PSR-3 del worker, con la identidad de la ejecución, después de que el Server acepte la tarea de workflow. Consulta [Logs de workflow conscientes del replay](../polyglot/php.md#workflow-logging). |
| Python | `ctx.logger` permanece en silencio durante el replay y no añade la identidad de la ejecución. Consulta [Logs conscientes del replay](../polyglot/python.md#replay-aware-logging). |
| Rust | `ctx.logger()` escribe en el subscriber de `tracing` de la aplicación con la identidad de la ejecución. Consulta [Logs de workflow conscientes del replay](../polyglot/rust.md#workflow-logging). |
| TypeScript | `ctx.logger` escribe en el `logger` del worker con la identidad de la ejecución, y descarta los registros durante el replay. Consulta [Identidad del workflow y logs](../polyglot/typescript.md#identity-and-logging). |

Un log es una observación del proceso, no un efecto durable. Mantén las
decisiones del workflow independientes del estado del replay y de la entrega de
los logs. Un logger consciente del replay no es un outbox exactamente una vez:
un worker que muere entre que el Server acepta la tarea y la escritura pierde
esas líneas, y el logger de Rust puede repetir un mensaje de un intento que
nunca se confirmó. Pon los efectos de negocio durables detrás de una actividad.
