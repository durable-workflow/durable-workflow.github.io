---
sidebar_position: 6
title: Admisión en colas de tareas
description: Dimensiona los slots de workers, limita los sondeos retenidos y averigua por qué una cola de tareas está esperando en el Server.
tags:
  - admission
  - operations
  - task-queues
  - bounded-growth
keywords:
  - admisión en colas de tareas
  - slots de workers
  - colas de workers acotadas
---

# Admisión en colas de tareas {#task-queue-admission}

La admisión en colas de tareas impide que una cola, un inquilino o una dependencia posterior consuma toda la flota de workers. Tiene tres partes:

- los registros de workers anuncian slots locales para workflows y actividades
- cada nodo de Server puede limitar cuántos sondeos de workers mantiene abiertos
- las tareas de consulta tienen una cola de pendientes acotada para que las lecturas síncronas fallen rápidamente en lugar de crecer sin límite

La admisión se aplica sobre el contrato de asignación. Consulta
[Asignación y despacho de tareas](/docs/polyglot/task-matching-dispatch) para
entender cómo se descubre el trabajo listo y se entrega bajo lease.

## Cómo se aplica el presupuesto {#how-the-budget-is-applied}

El sondeo de workflows y actividades parte de los workers registrados actualmente para un espacio de nombres y una cola de tareas. Cada worker anuncia `max_concurrent_workflow_tasks` y `max_concurrent_activity_tasks`; el Server suma los workers activos y no obsoletos para obtener la capacidad de slots registrada de la cola. El número de slots y de workers es lo que limita cuántas tareas se ejecutan a la vez. El Server no tiene límites propios de leases ni de tasa de despacho.

`DW_WORKER_LONG_POLL_MAX_CONCURRENT` limita los sondeos de workflows y actividades que un nodo mantiene abiertos, y `DW_QUERY_TASK_POLL_MAX_CONCURRENT`, los de tareas de consulta. Un sondeo que tendría que esperar por encima del límite recibe HTTP `429` con `long_poll_capacity_exhausted` y `Retry-After: 1`. Sin un valor no hay límite. Consulta la [referencia de configuración](./server-config-reference.md#native-server-3x).

El Server retiene una consulta hasta que un worker la responde. Un espacio de nombres puede tener 16 tareas de consulta pendientes o bajo lease. Las siguientes consultas reciben HTTP `429` con `query_task_queue_full`.

## Carga de reintentos y presupuestos del servicio dependiente {#retry-load-and-downstream-budgets}

Tanto los primeros intentos como los reintentos ocupan un slot de worker. Cuando todos los slots están ocupados, el trabajo elegible espera. La espera no hace fallar la actividad, pero los relojes schedule-to-start y schedule-to-close y los plazos del workflow siguen corriendo, así que puede agotar un timeout.

Para proteger una API con límite de peticiones, pon sus actividades en una cola de tareas propia y da pocos slots de actividad a los workers de esa cola. Los slots limitan cuántas llamadas se ejecutan a la vez, no cuántas por minuto. Además, un intento de actividad puede hacer varias llamadas HTTP si tu actividad o tu cliente HTTP reintenta internamente, así que acota esas llamadas por separado.

Combina los slots con intentos de actividad y backoff acotados. Este ejemplo de Python SDK 2.9.0 supone que tu aplicación proporciona, mediante `myapp.payments`, un breaker asíncrono compartido y un cliente de pagos; configura en ese cliente I/O acotado e idempotencia estable. Registra `charge` en el worker de `payments` de `production`, y `PaymentWorkflow` en su worker de workflows:

```python
from durable_workflow import NonRetryableError, activity, workflow
from myapp.payments import breaker, payment_api

@activity.defn(name="payments.charge")
async def charge(order):
    if await breaker.is_open("payment-api"):
        raise NonRetryableError("payment-api breaker is open")
    return await payment_api.charge(order, idempotency_key=order["id"])

@workflow.defn(name="payments.order")
class PaymentWorkflow:
    def run(self, ctx, order):
        return (yield ctx.schedule_activity(
            "payments.charge", [order], queue="payments",
            retry_policy={"max_attempts": 3, "backoff_seconds": [2, 5]},
            start_to_close_timeout=10,
            schedule_to_start_timeout=30,
            schedule_to_close_timeout=90,
        ))
```

Un breaker de aplicación abierto lanza `NonRetryableError` antes del pago; fallos de pago reintentables pueden usar como máximo tres intentos con el backoff definido. Los timeouts originales pueden vencer antes. El workflow puede capturar el fallo final según la lógica de negocio; un fallo final sin capturar puede cerrar el workflow. Elija aparte su plazo global.

Mantén las llamadas protegidas a sistemas externos en **actividades en cola normales**. Una [actividad local](../features/local-activities.md) se ejecuta dentro del worker de workflows y no usa la cola de actividades, así que los slots de esa cola no la limitan.

## Registro de slots de workers {#worker-slot-registration}

Para dar a los manejadores Python de workflows y actividades recursos de proceso
independientes, utiliza el [ejemplo de procesos de worker separados](https://python.durable-workflow.com/guides/separate-workers/).
Separa las funciones mediante las listas de manejadores registrados. Mantén
positivos ambos valores de concurrencia.

Los workers de Python ofrecen semáforos locales mediante `Worker(...)` y envían esos mismos valores al registrarse:

```python
worker = Worker(
    client,
    task_queue="payments",
    workflows=[PaymentWorkflow],
    activities=[charge_card, send_receipt],
    max_concurrent_workflow_tasks=8,
    max_concurrent_activity_tasks=12,
)
```

Para workers HTTP propios, envía los campos de slots a `POST /api/worker/register`:

```json
{
  "worker_id": "payments-python-1",
  "task_queue": "payments",
  "runtime": "python",
  "supported_workflow_types": ["payments.PaymentWorkflow"],
  "supported_activity_types": ["payments.charge_card", "payments.send_receipt"],
  "max_concurrent_workflow_tasks": 8,
  "max_concurrent_activity_tasks": 12
}
```

Los slots de workers describen lo que pueden procesar ahora los workers activos. Más workers significan más slots, así que planifica juntos los slots por proceso y el número de procesos cuando una cola necesite un tope.

## Inspeccionar la admisión {#inspect-admission}

Utiliza la CLI para diagnosticar problemas:

```bash
dw task-queue:list
dw task-queue:describe payments
dw task-queue:describe payments --json | jq '.admission'
```

El servidor ofrece los mismos datos mediante:

- `GET /api/task-queues`
- `GET /api/task-queues/{name}`

La carga útil de admisión tiene tres secciones. Este ejemplo omite los campos `server_*`, cuyos límites son siempre `null`:

```json
{
  "workflow_tasks": {
    "status": "accepting",
    "active_worker_count": 3,
    "configured_slot_count": 24,
    "leased_count": 8,
    "ready_count": 0,
    "available_slot_count": 16,
    "budget_source": "worker_registration.max_concurrent_workflow_tasks"
  },
  "activity_tasks": {
    "status": "saturated",
    "active_worker_count": 3,
    "configured_slot_count": 36,
    "leased_count": 36,
    "ready_count": 5,
    "available_slot_count": 0,
    "budget_source": "worker_registration.max_concurrent_activity_tasks"
  },
  "query_tasks": {
    "status": "accepting",
    "max_pending_per_queue": 16,
    "approximate_pending_count": 7,
    "remaining_pending_capacity": 9,
    "lock_supported": true,
    "budget_source": "server.query_tasks.max_pending_per_queue"
  }
}
```

## Referencia de estados {#status-reference}

| Sección | Estado | Significado |
|---------|--------|---------|
| Workflow/actividad | `accepting` | Los workers activos tienen slots disponibles. |
| Workflow/actividad | `saturated` | Todos los slots registrados están ocupados por leases. |
| Workflow/actividad | `no_slots` | Los workers activos registraron cero slots para ese tipo de tarea. |
| Workflow/actividad | `no_active_workers` | Ningún worker activo y no obsoleto está sondeando esa cola. |
| Consulta | `accepting` | La cola de tareas de consulta pendientes tiene capacidad restante. |
| Consulta | `full` | El espacio de nombres tiene 16 tareas de consulta pendientes o bajo lease. Las nuevas consultas devuelven HTTP `429`. |

## Patrón de ajuste {#tuning-pattern}

1. Dimensiona los slots del worker según el proceso: las tareas de workflow limitadas por CPU suelen requerir menos que las actividades con mucha E/S.
2. Da una cola de tareas propia y pocos slots de actividad al trabajo que llama a una API con límite de peticiones o a una base de datos compartida.
3. Inspecciona `dw task-queue:describe <queue>` bajo carga. `saturated` indica que debes añadir capacidad de workers o reducir el paralelismo del workflow. `no_active_workers` indica que ningún worker activo sondea la cola.
4. Retén el trabajo de actividades nuevo con `dw task-queue:pause-activities <queue>` mientras una dependencia esté caída y libéralo con `dw task-queue:resume-activities <queue>`.

## Guías relacionadas {#related-guides}

- [Servidor](/docs/polyglot/server)
- [CLI](/docs/polyglot/cli)
- [SDK de Python](/docs/polyglot/python)
- [Protocolo de workers](/docs/polyglot/worker-protocol)
