---
title: Colas de tareas
description: Cómo llegan las tareas a tus workers, cómo limitar lo que se ejecuta a la vez y qué hacer cuando una cola de tareas espera.
tags:
  - task-queues
  - workers
  - operations
keywords:
  - cola de tareas
  - slots de workers
  - límite de concurrencia
  - sin workers activos
---

# Colas de tareas {#task-queue-admission}

Una cola de tareas es un nombre, como `orders`. Un workflow o una actividad se
pone en una cola, y un worker toma tareas de las colas para las que lo arrancas.
No tienes que crear una cola: existe en cuanto alguien usa su nombre.

Usa una sola cola hasta que tengas un motivo para una segunda:

- **Otro programa u otro lenguaje ejecuta la actividad.** Da a cada uno su
  propia cola.
- **Un sistema externo solo admite unas pocas llamadas a la vez.** Consulta [más
  abajo](#retry-load-and-downstream-budgets).
- **Hay trabajo que no debe esperar detrás de otro,** por ejemplo detrás de una
  importación nocturna.

Para separar clientes o entornos, usa [namespaces](./namespace-auth-workers.md).

## Cómo llega una tarea a un worker {#task-matching}

Un worker pide al Server tareas de su cola. El Server le da una que pueda
ejecutar: el tipo de workflow o de actividad debe estar registrado en ese
worker, y su [ID de compilación](./worker-build-id-rollout.md) debe coincidir.
El worker conserva la tarea durante un tiempo limitado y lo prolonga mientras
trabaja.

Si el worker deja de funcionar, ese tiempo se agota. Una tarea de workflow pasa a
otro worker. Una actividad recibe otro intento, salvo que su [política de
reintentos](../defining-workflows/activities.md#options) no permita más.

## Limitar lo que se ejecuta a la vez {#worker-slots}

Cada proceso worker tiene un número de slots para tareas de workflow y para
actividades. Cuando todos están ocupados, las tareas esperan en la cola.

| SDK | Tareas de workflow | Actividades |
| --- | --- | --- |
| Go | `MaxConcurrentWorkflowTasks`, 10 | `MaxConcurrentActivityTasks`, 10 |
| PHP | Una tarea a la vez por proceso, así que arranca más procesos | Igual |
| Python | `max_concurrent_workflow_tasks`, 10 | `max_concurrent_activity_tasks`, 10 |
| Rust | `.max_concurrent_workflow_tasks()`, 10 | `.max_concurrent_activity_tasks()`, 10 |
| TypeScript | `maxConcurrentWorkflowTasks`, 4 | `maxConcurrentActivityTasks`, 8 |

Más procesos significan más slots. Si una cola no debe superar un límite,
multiplica ambos números.

## Proteger un sistema externo {#retry-load-and-downstream-budgets}

Un proveedor de pagos permite diez llamadas a la vez. Pon la actividad en una
cola propia, `payments`, y arranca para ella workers con diez slots en total.
Todos los workflows pueden usar esta cola, y entre todos nunca hacen más de diez
llamadas a la vez.

- **Los slots limitan las llamadas simultáneas, no las llamadas por minuto.**
  Para eso, usa un limitador de tasa en la actividad.
- **Esperar no es un fallo,** pero los límites de tiempo para el inicio de la
  actividad y para la actividad completa siguen corriendo.
- **Una [actividad local](../features/local-activities.md) no respeta este
  límite,** porque se ejecuta en el worker de workflows.

Cuando el sistema externo no funcione, retén sus actividades y déjalas continuar
más tarde:

```bash
dw task-queue:pause-activities payments --reason='payment provider is down'
dw task-queue:resume-activities payments
```

## Cuando las tareas esperan {#status-reference}

```bash
dw task-queue:describe payments
```

| Estado | Significado | Qué hacer |
| --- | --- | --- |
| `accepting` | Los workers tienen slots libres | Si una tarea sigue esperando, comprueba que un worker haya registrado su tipo |
| `saturated` | Todos los slots están ocupados | Arranca más workers o dales más slots |
| `no_slots` | Los workers no tienen slots para este tipo de tarea | Revisa los ajustes del worker |
| `no_active_workers` | Ningún worker pide tareas de esta cola | Arranca uno y compara el nombre de la cola, el namespace y la dirección del Server |
| `full` | Hay 16 [consultas](../features/queries.md) abiertas. Las demás esperan un lugar y reciben `query_task_queue_full` si ninguno queda libre a tiempo | Envía menos consultas o arranca más workers |

`dw debug workflow <workflow-id>` indica qué cola y qué tipo espera un workflow
abierto.

## Mover una actividad a otra cola {#recorded-activity-queues}

La cola queda registrada cuando se programa un paso. Por eso, un cambio en tu
código solo se aplica a los pasos nuevos. Para los que ya están esperando,
mantén un worker en la cola antigua:

1. Arranca workers para la cola nueva.
2. Despliega el código del workflow que nombra la cola nueva.
3. Mantén los workers antiguos hasta que `dw task-queue:retirement <old queue>`
   diga que nada los necesita.

Si los has detenido demasiado pronto, vuelve a arrancar uno para la cola
antigua. Reparar el workflow no mueve la actividad.
