---
sidebar_position: 25
title: Ejecución sticky
description: Permite que un worker conserve el historial de un run en una caché acotada entre tareas de workflow, con la afinidad orientativa, los modos de replay y los sufijos de historial que registra el Durable Workflow Server, en los SDK de Go, PHP, Python, Rust y TypeScript.
tags:
  - sticky-execution
  - replay
  - operations
keywords:
  - ejecución sticky
  - caché de replay sticky
  - recurso al replay en frío
  - enrutamiento por worker_id
  - diagnóstico de la caché sticky
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Ejecución sticky {#sticky-execution}

La ejecución sticky permite que un worker conserve el historial de un run en
una caché acotada y local del proceso después de completar una tarea de
workflow. Cuando el mismo worker reclama la siguiente tarea del run, el Server
envía solo los eventos registrados desde entonces, y el worker hace replay
desde su caché en lugar de volver a descargar todo el historial.

La ejecución sticky ahorra trabajo de transferencia y de decodificación. No
cambia nada en cuanto a corrección: el progreso solo se confirma mediante el
historial durable, y un replay desde el historial completo, llamado replay en
frío, siempre es válido. El código de workflow debe dar los mismos resultados
con la caché vacía.

## Qué registra el Server {#what-the-server-records}

Un worker que completa una tarea de workflow puede reclamar el run con un
objeto `sticky_cache` en su finalización. La reclamación nombra el worker, el
workflow, el run y la build del worker, el TTL que quiere el worker, el último
evento del historial que contiene la caché y las métricas de caché del worker.
El Server:

- exige la versión `1.18` o posterior del protocolo de workers y, en caso
  contrario, rechaza la finalización con
  `409 portable_worker_affinity_protocol_floor_unavailable`;
- exige que el worker haya registrado la capacidad `sticky_execution` y la haya
  marcado como soportada en su manifiesto de capacidades y, en caso contrario,
  rechaza con `409 worker_capability_not_supported`;
- exige que la reclamación nombre exactamente el worker que retiene la tarea,
  el workflow y el run de la tarea, y el ID de build registrado del worker (o
  su versión del SDK cuando no registró ningún ID de build) y, en caso
  contrario, rechaza con `409 sticky_cache_identity_mismatch`;
- rechaza con `422 sticky_history_suffix_not_supported` una reclamación que
  informa de un límite en caché desde un worker que no registró
  `sticky_history_suffix`;
- registra el worker como `sticky_worker_id` del run hasta `sticky_until`, que
  es el momento de la finalización más el TTL reclamado. Un run que la
  finalización cierra o continúa como nuevo no conserva ninguna afinidad;
- guarda con su registro las métricas de caché que informa el worker.

### Identidad de enrutamiento {#routing-identity}

La afinidad sticky es orientativa. No reserva una tarea lista para su
propietario, no da prioridad al propietario ni retrasa a otros workers. Las
tareas de workflow listas se asignan como de costumbre, por prioridad,
disponibilidad y equidad, y se siguen aplicando las comprobaciones habituales
de compatibilidad, tipo de workflow, cola, capacidad y lease. Cualquier worker
apto puede reclamar la siguiente tarea, también mientras la afinidad del
propietario está activa y cuando el propietario no tiene ranuras de workflow
libres. Aumentar el TTL no crea una reserva más larga.

Cuando un worker reclama una tarea de workflow, el Server registra en el
`sticky_replay_mode` de la tarea el replay que debe esperar:

| Modo de replay | Cuándo |
| --- | --- |
| `sticky_hit_expected` | El propietario sticky del run reclamó la tarea antes de `sticky_until`. |
| `forced_cold_replay` | El run tiene propietario, pero otro worker reclamó la tarea, o la afinidad venció. |
| `cold_replay` | El run no tiene propietario sticky. |

Un `forced_cold_replay` no es un fallo. Significa que la optimización no se
aplicó a esa tarea, lo cual es normal durante despliegues, escalados y
reinicios de workers.

### Sufijos de historial {#history-suffixes}

Un worker que registra tanto `sticky_execution` como `sticky_history_suffix`
informa con cada finalización del último evento del historial que contiene su
caché. Cuando ese worker reclama la siguiente tarea del run como
`sticky_hit_expected`, el Server envía solo los eventos posteriores a ese
límite, con `history_after_sequence` y `history_last_sequence` en la tarea. En
cualquier otra reclamación envía el historial completo desde el principio. Un
worker cuya caché no termina exactamente donde empieza el sufijo descarta la
entrada y lee el historial completo.

## Activar la caché {#turn-on-the-cache}

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import "go.durable-workflow.com/sdk/worker"

func newWorker(registry *worker.Registry) *worker.Worker {
	return worker.New(registry, worker.Config{
		TaskQueue:       "orders",
		StickyExecution: true,
		StickyCacheSize: 200,
	})
}
```

Go SDK 1.13.0 y posteriores, en un Server que anuncia `sticky_execution` y
`sticky_history_suffix`; en otro Server, el worker lo registra en el log y se
ejecuta sin la caché. `StickyCacheSize` acota la caché por runs (100 de forma
predeterminada, expulsando primero los usados menos recientemente), la caché
guarda como máximo 16 MiB de historial y una entrada vence a los 300 segundos.
Consulta [Ejecución sticky](../polyglot/go.md#sticky-execution) en la guía del
SDK de Go.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Client;
use DurableWorkflow\Worker;

function ordersWorker(Client $client): Worker
{
    return new Worker(
        $client,
        'orders',
        stickyCacheCapacity: 200,
        stickyCacheTtlSeconds: 300,
    );
}
```

Todos los workers de PHP mantienen una caché sticky y registran
`sticky_execution` y `sticky_history_suffix`. La caché contiene 100 runs
durante 300 segundos de forma predeterminada; ambos valores deben ser
positivos. `Worker::stickyCacheMetrics()` devuelve sus recuentos de `hit`,
`miss`, `eviction` y `forced_cold_replay`.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Worker


def orders_worker(client, workflows, activities):
    return Worker(
        client,
        task_queue="orders",
        workflows=workflows,
        activities=activities,
        sticky_cache_capacity=200,
        sticky_cache_max_bytes=16 * 1024 * 1024,
        sticky_cache_ttl_seconds=300,
    )
```

La caché está desactivada de forma predeterminada; un `sticky_cache_capacity`
mayor que cero la activa. Almacena el historial codificado, acotado por número
de runs, bytes totales y TTL, así que reserva memoria adicional para la
decodificación y el replay. Consulta la
[guía de ejecución sticky de Python](https://python.durable-workflow.com/guides/sticky-execution/).

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{Result, StickyCacheOptions, Worker};
use std::time::Duration;

pub fn configure(worker: Worker) -> Result<Worker> {
    worker.sticky_cache(
        StickyCacheOptions::new(200)
            .max_history_bytes(16 * 1024 * 1024)
            .ttl(Duration::from_secs(300)),
    )
}
```

Rust SDK 3.4.0 y posteriores. La caché está desactivada de forma
predeterminada. Contiene historial codificado, no instancias de workflow vivas,
y cada replay decodifica una instantánea nueva.
`Worker::sticky_cache_metrics()` devuelve sus recuentos. Consulta
[Ejecución sticky acotada](../polyglot/rust.md#bounded-sticky-execution) en la
guía del SDK de Rust.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="sticky-worker.ts"
import { type ActivityImplementation, Worker } from '@durable-workflow/sdk/worker';
import type { WorkflowDefinition } from '@durable-workflow/sdk/workflow';

export function ordersWorker(
  workflows: WorkflowDefinition<readonly never[], unknown>[],
  activities: ActivityImplementation<readonly never[], unknown>[],
): Worker {
  return new Worker({
    endpoint: 'http://localhost:8080',
    token: process.env.DW_WORKER_TOKEN,
    taskQueue: 'orders',
    workflows,
    activities,
    stickyCacheSize: 200,
    stickyCacheTtlSeconds: 300,
  });
}
```

SDK de TypeScript 0.4.0 y posteriores. La ejecución sticky está activada de
forma predeterminada, con 100 runs y un TTL de 300 segundos;
`stickyCacheSize: 0` la desactiva. El worker conserva en memoria el propio
workflow en ejecución, de modo que una tarea en caliente lo continúa solo con
los eventos nuevos. Los historiales que conserva de esos runs están acotados a
unos 16 MiB por worker. Consulta
[Ejecutar un worker](../polyglot/typescript.md#worker) en la guía del SDK de
TypeScript.

</TabItem>
</Tabs>

Una entrada de caché tiene como clave el ID de workflow, el ID de run y el ID
de build. Cuando una entrada falta, se expulsó, venció o no coincide con la
tarea, el worker hace replay del historial completo.

## Despliegues, drenaje y actualizaciones {#deployments-drain-and-rollout}

Los workers de reemplazo no heredan cachés, de modo que un despliegue aumenta
los `forced_cold_replay` hasta que los nuevos workers calientan las suyas. Da a
cada proceso de worker un ID de worker único, para que los diagnósticos puedan
distinguir a un antiguo propietario de caché de un proceso nuevo. Un worker en
drenaje deja de reclamar tareas nuevas, y otros workers hacen replay en frío de
sus runs sin esperar a que venza su afinidad.

La compatibilidad de build y el enrutamiento por definición de workflow siguen
decidiendo si un worker puede ejecutar una tarea de workflow. La ejecución
sticky nunca enruta un run hacia código que no puede reproducirlo con replay;
consulta [Enrutamiento por compatibilidad de workers](../polyglot/worker-compatibility-routing.md).

## Métricas y diagnósticos {#metrics-and-diagnostics}

Las métricas del operador informan de la ejecución sticky del namespace en
`sticky_execution`:

| Métrica | Significado |
| --- | --- |
| `active_sticky_runs` | Runs abiertos cuya afinidad no ha vencido. |
| `ready_sticky_tasks` | Tareas de workflow listas de esos runs. No se reservan para sus propietarios. |
| `leased_sticky_tasks` | Tareas de workflow en lease reclamadas con una afinidad registrada. |
| `hit_expected_last_minute` | Reclamaciones etiquetadas como `sticky_hit_expected` en el último minuto. |
| `forced_cold_replay_last_minute`, `miss_last_minute` | Reclamaciones etiquetadas como `forced_cold_replay` en el último minuto. |
| `cold_replay_last_minute` | Reclamaciones etiquetadas como `cold_replay` en el último minuto. |
| `hit_rate_last_minute`, `miss_rate_last_minute` | Aciertos esperados y replays en frío forzados como proporción de ambos. |
| `capacity_pressure_tasks` | El mismo recuento que `ready_sticky_tasks`. |

Una tasa de aciertos baja puede deberse a que otros workers reclaman tareas, al
vencimiento del TTL, al reemplazo de workers o a la expulsión de entradas de la
caché. Compara los ID de los workers que reclaman y las métricas de caché que
informan los workers antes de cambiar un TTL o el tamaño de la caché. Una tasa
alta de replays en frío forzados significa que la caché no está ahorrando
trabajo, no que algo vaya mal.

## Código seguro para replay {#replay-safe-code}

El código de workflow debe comportarse igual con una caché caliente y con un
replay en frío. Basa las decisiones solo en el historial durable: entradas,
resultados de actividades, temporizadores, señales, actualizaciones, efectos
secundarios y marcadores de versión. No dependas de variables globales
mutables, archivos locales, sockets abiertos, identidad de objetos, valores
aleatorios ni el reloj del sistema. Una caché caliente podría conservar ese
estado por casualidad durante una tarea y perderlo en la siguiente. Consulta
[Restricciones de workflow](../constraints/workflow-constraints.md) y
[Efectos secundarios](./side-effects.md).

## Soporte por SDK {#support-by-sdk}

| SDK | Ejecución sticky |
| --- | --- |
| Go | 1.13.0 y posteriores, con `worker.Config.StickyExecution`. |
| PHP | Todos los workers, con tamaño y TTL configurables. |
| Python | Con `sticky_cache_capacity` mayor que cero. |
| Rust | 3.4.0 y posteriores, con `Worker::sticky_cache(...)`. |
| TypeScript | 0.4.0 y posteriores, salvo que `stickyCacheSize` sea 0. |

Consulta [Afinidad portable de workers](../polyglot/portable-worker-affinity.md)
para ver cómo los workers declaran la capacidad.
