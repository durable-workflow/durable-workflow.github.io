---
sidebar_position: 7
title: Eventos de historial
description: Todos los tipos de evento de historial que registra Native Server, cuándo se escriben, los miembros de carga útil que llevan y si dan a la ejecución una tarea de workflow.
tags:
  - worker-protocol
  - external-workers
  - polyglot
keywords:
  - eventos de historial de workflow
  - carga útil de eventos de historial
  - marca de tiempo recorded_at
  - historial de reproducción del worker
---

# Eventos de historial {#history-events}

El historial de una ejecución es una lista ordenada de eventos. Los workers lo
reproducen en cada tarea de workflow, y el plano de control lo sirve a
operadores y herramientas. Esta página enumera todos los tipos de evento que
registra Native Server, cuándo se escriben, los miembros de carga útil que
llevan y si dan a la ejecución una tarea de workflow. La
[referencia de comandos de tareas de workflow](./workflow-task-commands.md)
indica qué comando registra qué eventos.

Los miembros de carga útil se enumeran tal como los escribe Native. Un miembro
marcado como opcional se omite cuando no tiene valor. Se pueden añadir miembros
nuevos a cualquier carga útil, así que un reproductor debe ignorar los miembros
que no conoce.

## Tipos de evento que un worker no conoce {#unknown-event-types}

Un Server más reciente puede registrar un tipo de evento que un worker todavía
no conoce. El worker pasa por alto ese evento y escribe una línea de log por
cada tipo.

Hay una excepción. Si la carga útil tiene uno de estos miembros, el evento
pertenece a un paso, un ámbito o una espera del workflow:
`sequence`, `workflow_sequence`, `operation_sequence`, `turn_sequence`,
`activity_execution_id`, `child_call_id`, `condition_wait_id`, `scope_id`,
`selection_group_id`, `service_call_id`, `signal_wait_id` o `timer_id`.
Pasarlo por alto podría cambiar lo que hace el workflow, así que el worker hace
fallar la tarea de workflow. El Server la ofrece entonces de nuevo, y puede
tomarla un worker que conozca el tipo.

## Sobres de eventos {#event-envelopes}

El mismo evento almacenado llega al lector en uno de dos sobres.

**Historial del worker.** Los sondeos de tareas de workflow llevan
`history_events`, y `POST /api/worker/workflow-tasks/{task_id}/history` sirve
las páginas siguientes. Cada evento es:

| Miembro | Tipo | Significado |
| --- | --- | --- |
| `id` | cadena | El ID del evento. |
| `sequence` | entero | La posición del evento en el historial de la ejecución, desde 1. |
| `event_type` | cadena | Uno de los tipos de esta página. |
| `payload` | objeto | Los miembros del evento. |
| `recorded_at` | cadena o null | Hora RFC 3339 con microsegundos, como `2026-12-20T10:15:30.123456Z`. Null para un evento importado sin hora. |
| `workflow_task_id` | cadena o null | La tarea con la que se registró el evento. |
| `workflow_command_id` | cadena o null | El comando (inicio, señal, actualización, cancelación, etc.) al que pertenece el evento. |
| `namespace` | cadena | El espacio de nombres de la ejecución. |

En el historial del worker, los valores de carga útil (`arguments`, `result`,
`output`, `value`, `command.payload`, `activity.arguments`, `activity.result` y
`exception.details`) son siempre
[sobres de carga útil](./avro-value-protocol.md), `{"codec": "avro", "blob": ...}`,
o [referencias a cargas útiles externas](./server-api-reference.md#external-payload-reference-envelope).

**Historial del plano de control.** `GET /api/workflows/{workflow_id}/runs/{run_id}/history`
responde `{workflow_id, run_id, events, next_page_token}`, y cada evento es:

| Miembro | Tipo | Significado |
| --- | --- | --- |
| `sequence` | entero | La posición del evento. |
| `event_type` | cadena | El tipo de evento. |
| `timestamp` | cadena o null | La misma hora que el historial del worker llama `recorded_at`. |
| `principal` | objeto o null | `{type, id, label}` de quien llamó con el comando que registra el evento. |
| `payload` | objeto | Los miembros del evento. |

El historial del plano de control no tiene `id`, `workflow_task_id`,
`workflow_command_id` ni `namespace`. Para obtener la
página siguiente, envía el `next_page_token` de la respuesta como parámetro de
consulta con el mismo nombre.

**Historial de programaciones.** Los eventos del ciclo de vida de una
programación no están en el historial de ninguna ejecución.
`GET /api/schedules/{schedule_id}/history` los sirve como
`{schedule_id, namespace, events, next_cursor, has_more}`, cada evento con
`id, sequence, event_type, payload, workflow_instance_id, workflow_run_id,
recorded_at`. `ScheduleTriggered` se escribe en ambos: en el historial de la
programación y en el historial de la ejecución que inició.

### Instantáneas {#snapshots}

Algunas cargas útiles también llevan instantáneas, que los lectores usan para
mostrar información. La reproducción no las necesita.

- `task`: la tarea de workflow, de actividad o de temporizador con la que se
  registró el evento, con `id`, `type`, `status`, `attempt_count`,
  `repair_count`, `queue`, `connection` y, cuando están definidos, los tiempos
  del lease y del despacho.
- `command`: el comando del plano de control que registra el evento, con `id`,
  `sequence`, `type`, `status`, `outcome`, el sobre `payload` cuando el comando
  llevaba entrada, y los miembros `principal_*`, `request_*` y `correlation_id`
  de quien llamó.

### El miembro tardío `workflow_sequence` {#late-workflow-sequence}

En el historial del worker, un evento `SignalReceived` cuya señal ya se aplicó
lleva un miembro de carga útil más, `workflow_sequence`: la secuencia del evento
`SignalApplied` que la aplicó. El miembro aparece en
cuanto el historial que lee un worker contiene esa aplicación, y no cambia
después. El evento almacenado en sí nunca cambia, así que el historial del plano
de control y la exportación del historial lo muestran sin el miembro. Un worker
que compara un `SignalReceived` en caché con una página nueva trata las dos
formas como un mismo evento. Consulta
[Historial paginado](./worker-protocol.md#paginated-history).

### Tareas de workflow {#wakes}

«Da a la ejecución una tarea de workflow», más abajo, significa que el Server
crea una tarea de workflow para la ejecución o se une a una que ya está lista.
Los eventos escritos mientras se completa una tarea de workflow forman parte de
ese turno y no dan una tarea propia.

Dentro de un [grupo paralelo](./workflow-task-commands.md#parallel-groups)
`all`, el evento de cierre de un miembro da una tarea solo cuando el grupo
queda decidido. El evento de un miembro lleva los campos de grupo
`parallel_group_id`, `parallel_group_kind`, `parallel_group_mode`,
`parallel_group_base_sequence`, `parallel_group_size`,
`parallel_group_index`, `parallel_group_path` y, cuando están definidos,
`parallel_group_policy` y los campos `selection_member_*`. Más abajo se llaman
los campos de grupo.

## Inicio y cierre {#start-and-close}

### `StartAccepted` {#startaccepted}

Se escribe cuando se acepta una solicitud de inicio: se inicia una ejecución
nueva, un inicio `use_existing` devuelve la ejecución activa o se hace redrive
de una ejecución.

Carga útil: `workflow_instance_id`, `workflow_run_id`, `workflow_type`,
`workflow_class`, `workflow_command_id`, `memo`, `business_key`,
`visibility_labels`, `search_attributes` y `outcome` (`started_new`,
`returned_existing_active` o `redriven`). Una ejecución devuelta también tiene
`rejection_reason: null`. No da una tarea de workflow propia.

### `StartRejected` {#startrejected}

Se escribe en la ejecución existente cuando un inicio con el mismo ID de
workflow se rechaza como duplicado.

Carga útil: los miembros de `StartAccepted` con
`outcome: "rejected_duplicate"` y
`rejection_reason: "instance_already_started"`.

No da una tarea de workflow.

`StartRejected` y un segundo `StartAccepted` no son pasos, y la reproducción
pasa por alto ambos. Pueden aparecer en cualquier punto del historial de una
ejecución abierta, también entre los eventos de un mismo paso. Un inicio
rechazado después de cerrarse la ejecución añade un `StartRejected` detrás del
evento de cierre.

### `WorkflowStarted` {#workflowstarted}

Se escribe como primer evento de una ejecución, junto con su primera tarea de
workflow.

Carga útil: `workflow_instance_id`, `workflow_run_id`, `workflow_type`,
`workflow_class`, `workflow_command_id` y, cuando están definidos, `memo`,
`business_key`, `search_attributes`, `visibility_labels`, `compatibility`,
`execution_timeout_seconds`, `run_timeout_seconds`, `execution_deadline_at`,
`run_deadline_at`, `workflow_timeout_limits`, `timeout_cleanup`
(`{allowance_seconds, work_deadlines}`) y
`workflow_definition_fingerprint`.

Cuando los workers de la ejecución registraron un contrato de comandos, el
contrato de la ejecución se registra aquí: `declared_signals`,
`declared_signal_contracts`, `declared_queries`, `declared_query_contracts`,
`declared_updates`, `declared_update_contracts`,
`declared_update_validators`, `declared_entry_method`, `declared_entry_mode` y
`declared_entry_declaring_class`. Consulta
[Señales y actualizaciones en una tarea de workflow](./worker-protocol.md#signal-delivery-tasks).

Una ejecución hija añade `parent_workflow_instance_id`,
`parent_workflow_run_id`, `parent_sequence`, `workflow_link_id`,
`child_call_id`, `retry_policy` y `timeout_policy`; un hijo reintentado añade
`retry_attempt` y `retry_of_child_workflow_run_id`. Una ejecución continuada
añade `continued_from_run_id`, `workflow_link_id` y `build_transition`
opcional. Una ejecución con redrive añade `continued_from_run_id`,
`resume_step_sequence`, `recovery_kind: "redrive"` y `replayed_started_at`.

### `WorkflowCompleted` {#workflowcompleted}

Lo escribe [`complete_workflow`](./workflow-task-commands.md#complete_workflow).
Cierra la ejecución.

Carga útil: `output` (sobre), `payload_codec: "avro"` y `command` con
`type: "complete_workflow"`, `source: "worker_protocol"` y el principal del
worker.

Si la cancelación de la ejecución [llegó demasiado tarde](../features/cancel-and-terminate.md#status-and-history),
`cancellation_too_late` tiene su `request_id`, `requested_at` y `reason`.

### `WorkflowFailed` {#workflowfailed}

Lo escribe [`fail_workflow`](./workflow-task-commands.md#fail_workflow).
Cierra la ejecución.

Carga útil: `failure_id`, `source_kind: "workflow_run"`, `source_id`,
`failure_category`, `non_retryable`, `exception_type`, `exception_class`,
`message`, `exception` y el `command` de atribución del worker con
`type: "fail_workflow"`. Opcional: `failed_step_sequence` con
`failed_step_kind: "activity"`.

Si la cancelación de la ejecución [llegó demasiado tarde](../features/cancel-and-terminate.md#status-and-history),
`cancellation_too_late` tiene su `request_id`, `requested_at` y `reason`.

### `WorkflowContinuedAsNew` {#workflowcontinuedasnew}

Lo escribe [`continue_as_new`](./workflow-task-commands.md#continue_as_new).
Cierra la ejecución; la siguiente ejecución empieza con su propio
`WorkflowStarted`.

Carga útil: `sequence`, `continued_to_run_id`, `continued_to_run_number`,
`workflow_link_id`, `closed_reason: "continued"` y `build_transition`
opcional.

### `WorkflowTimedOut` {#workflowtimedout}

Se escribe cuando vence el plazo de la ejecución completa o de la ejecución
actual: en la siguiente llamada de un worker para la ejecución después del
plazo, en el barrido en segundo plano para ejecuciones con
[limpieza por timeout](../features/cancel-and-terminate.md), o cuando termina la limpieza por
timeout. Cierra la ejecución.

Carga útil: `failure_id`, `timeout_kind` (`execution_timeout` o
`run_timeout`), `failure_category: "timeout"`, `message`, `exception_type: "workflow_timed_out"`,
`execution_deadline_at`, `run_deadline_at` y, opcionalmente,
`timeout_cleanup` y `cancellation_cleanup`.

### `WorkflowTimeoutCleanupStarted` {#workflowtimeoutcleanupstarted}

Se escribe cuando una ejecución con margen de limpieza por timeout alcanza su
plazo de trabajo. La ejecución recibe una solicitud de cancelación y tiempo de
limpieza en lugar de cerrarse de inmediato.

Carga útil: `workflow_command_id`, `timeout_kind`, `work_deadline_at`,
`cleanup_deadline_at`, `hard_deadline_at` y `detected_at`.

### `CancelRequested` {#cancelrequested}

Se escribe cuando una ejecución cancelada no tiene nada que limpiar: ningún worker
la ha tomado aún, o es una actividad que se inició por sí sola. Le sigue de
inmediato `WorkflowCancelled`.

Carga útil: `workflow_command_id`, `workflow_instance_id`, `workflow_run_id`,
`command_type: "cancel"` y `reason` opcional.

### `WorkflowCancelled` {#workflowcancelled}

Se escribe cuando la ejecución se cierra como cancelada: justo después de
`CancelRequested`, o cuando la limpieza ha terminado. Cierra la
ejecución.

Carga útil: `workflow_instance_id`, `workflow_run_id`, `failure_id`,
`failure_category`, `closed_reason`, `exception_type: "workflow_cancelled"`,
`message` y `reason` opcional. `closed_reason` es `cancelled`,
`cleanup_timed_out` si se agotó el límite de tiempo, o `cleanup_failed` si la
limpieza terminó con un error. Un cierre tras una limpieza añade
`cancellation_cleanup` con `request_id`, `outcome` (`completed`,
`deadline_expired`, `failed`, `not_delivered` o `unavailable`),
`cleanup_deadline_at`, `delivery_history_event_id`, `delivery_sequence` y
`finished_at`. Con el resultado `failed` lleva también `failure`, con `type` y
`message` del error y, si lo causó una actividad, `activity_execution_id`,
`activity_type` y `sequence`.

### `TerminateRequested` {#terminaterequested}

Lo escribe `POST /api/workflows/{workflow_id}/terminate`, o la política de
cierre del padre `terminate` de un padre. Le sigue de inmediato
`WorkflowTerminated`.

Carga útil: `workflow_command_id`, `workflow_instance_id`, `workflow_run_id`,
`command_type: "terminate"` y `reason` opcional.

### `WorkflowTerminated` {#workflowterminated}

Se escribe justo después de `TerminateRequested`. Cierra la ejecución sin
limpieza.

Carga útil: `workflow_instance_id`, `workflow_run_id`, `failure_id`,
`failure_category`, `closed_reason: "terminated"`, `exception_type: "workflow_terminated"`,
`message` y `reason` opcional.

### `ArchiveRequested` {#archiverequested}

Lo escribe `POST /api/workflows/{workflow_id}/runs/{run_id}/archive` en una
ejecución cerrada.

Carga útil: `workflow_command_id`, `workflow_instance_id`, `workflow_run_id`,
`command_type: "archive"`, `outcome` (`archived` o `archive_not_needed`) y
`reason` opcional.

### `WorkflowArchived` {#workflowarchived}

Se escribe después de `ArchiveRequested` cuando la ejecución no estaba ya
archivada.

Carga útil: `workflow_instance_id`, `workflow_run_id`, `archive_command_id` y
`reason` opcional.

### `RepairRequested` {#repairrequested}

Lo escribe una solicitud de reparación, o se escribe cuando un worker se apaga
y se repara su tarea con lease.

Carga útil: `workflow_command_id`, `workflow_instance_id`, `workflow_run_id`,
`command_type: "repair"`, `outcome` (`repair_dispatched` o
`repair_not_needed`), `liveness_state`, `wait_kind`, `task_id` y
`task_type`.

## Cancelación cooperativa {#cooperative-cancellation}

Consulta [Cancelación cooperativa](../features/cancel-and-terminate.md).

### `CooperativeCancellationRequested` {#cooperativecancellationrequested}

Lo escribe `POST /api/workflows/{workflow_id}/cancel`, la cancelación o el cierre de
un padre al llegar a un hijo, o una programación con `cancel_other`, o se escribe cuando empieza la
limpieza por timeout. Da a la ejecución una tarea de workflow.

Carga útil: `workflow_command_id`, `workflow_instance_id`, `workflow_run_id`,
`command_type: "request_cancellation"`, `cleanup_deadline_at`, `reason`
opcional y `cancellation`: el contexto de cancelación con `schema`,
`request_id`, `root_request_id`, `root_workflow_instance_id`,
`root_workflow_run_id`, `parent_request_id`, `reason`, `requester`,
`source`, `requested_at`, `cleanup_deadline_at`, `lineage` y, para un
vencimiento, `cause`.

### `CooperativeCancellationDelivered` {#cooperativecancellationdelivered}

Lo escribe `POST /api/worker/workflow-tasks/{task_id}/deliver-cancellation`,
cuando el worker entrega la cancelación a una operación que se está esperando, o donde el error de un
ámbito cancelado sale del ámbito más externo (`call_kind: "cancellation_scope"`).

Carga útil: `workflow_command_id`, `workflow_run_id`, `sequence`, `call_kind`,
`cancellation` y, opcionalmente, `sequence_span`, `operation_sequence` y
`operation_sequence_span`.

### `ParentCloseCancellationRequested` {#parentclosecancellationrequested}

Se escribe una vez en un padre que se cierra sin una solicitud de cancelación
propia, antes de que aplique las políticas de cierre del padre
`request_cancellation`.

Carga útil: `parent_terminal_history_event_id`, `parent_terminal_event_type`
y `cancellation` con `source: "parent_close_policy"`.

### `ParentClosePolicyApplied` {#parentclosepolicyapplied}

Se escribe en un padre que se cerró al completarse, al fallar, por
cancelación, por terminación o por vencimiento, una vez por cada hijo abierto
al que se aplicó la política de cierre del padre. Continue-as-new no aplica
ninguna política.

Carga útil: `child_instance_id`, `child_run_id`, `policy` y `reason`. Con
`request_cancellation`, también `request_id` y `cancellation`.

### `ParentClosePolicyFailed` {#parentclosepolicyfailed}

Se escribe en lugar de `ParentClosePolicyApplied` cuando no se pudo aplicar la
política.

Carga útil: `child_instance_id`, `child_run_id`, `policy`, `reason` y
`error`. Con `request_cancellation`, también `request_id`,
`request_diagnostics` y `cancellation: null`.

## Ámbitos de cancelación {#cancellation-scopes}

Consulta [Rutas de ámbitos de cancelación](./workflow-task-commands.md#cancellation-scope-routes).
El `schema` de cada carga útil nombra su versión.

### `CancellationScopeOpened` {#cancellationscopeopened}

Lo escribe la ruta `cancellation-scopes/open`. Una solicitud repetida no
registra nada.

Carga útil: `schema: "durable-workflow.cancellation-scope/v1"`,
`workflow_run_id`, `sequence`, `scope_id`, `parent_scope_id` (`root` por
defecto) y `shield_parent`.

### `ScopeCancellationRequested` {#scopecancellationrequested}

Lo escribe
[`request_scope_cancellation`](./workflow-task-commands.md#request_scope_cancellation)
como paso del comando.

Carga útil: `schema: "durable-workflow.scope-cancellation-request/v1"`,
`workflow_run_id`, `sequence`, `scope_id`, `request_outcome` (`accepted` o
`existing`), `request_id`, `request_history_event_id`, `reason`,
`cleanup_timeout_seconds` y, si lo pidió el manejador de una actualización,
`update_id`. Una solicitud `accepted` da a la ejecución una tarea
de workflow cuando no tiene ninguna abierta.

### `CancellationScopeRequested` {#cancellationscoperequested}

Se escribe para cada ámbito al que llega una cancelación: el ámbito que nombra
un `request_scope_cancellation`, los ámbitos no protegidos dentro de un ámbito
que se está preparando, los ámbitos dentro de la raíz cuando la ejecución
recibe una solicitud de cancelación cooperativa, y los ámbitos a los que llega
la limpieza por timeout.

Carga útil: `schema: "durable-workflow.cancellation-scope-request/v1"`,
`workflow_run_id`, `scope_id`, `parent_scope_id` (null para una solicitud
directa), `request_id`, `cancellation` y, si el workflow canceló este ámbito o
uno que lo contiene, `cleanup_timeout_seconds`. Da a la ejecución una tarea de
workflow con `resume_source_kind: "cancellation_scope_request"` cuando no tiene
ninguna lista o con lease.

### `CancellationScopeRequestConflicted` {#cancellationscoperequestconflicted}

Se escribe cuando un ámbito que ya tiene una solicitud de cancelación hereda
otra de una solicitud raíz distinta. La primera solicitud sigue vigente.

Carga útil: `schema`, `workflow_run_id`, `scope_id`, `parent_scope_id`,
`reason: "cancellation_root_conflict"`, `accepted_cancellation` e
`incoming_cancellation`.

### `CancellationScopeDeliveryPrepared` {#cancellationscopedeliveryprepared}

Lo escribe la ruta `cancellation-scopes/prepare`. Fija los miembros que
cancelará la entrega.

Carga útil: `schema: "durable-workflow.cancellation-scope-preparation/v5"`,
`workflow_run_id`, `scope_id`, `request_id`, `cancellation`, `sequence`,
`call_kind`, `sequence_span`, `operation_sequence`,
`operation_sequence_span`, `authority_deadline_at`, `cleanup_ends_at` si el
worker [lo pidió](./workflow-task-commands.md#cancellation-scope-routes), y las listas de miembros
`activity_members`, `timer_members`, `wait_members`, `child_members` y
`descendant_members`.

### `CancellationScopeDelivered` {#cancellationscopedelivered}

Lo escribe la ruta `cancellation-scopes/deliver`, después de los eventos de
cancelación de los miembros.

Carga útil: los miembros de la preparación sin las listas de miembros, con
`schema: "durable-workflow.cancellation-scope-delivery/v1"` y
`preparation_history_event_id`.

## Actividades {#activities}

Los eventos de actividad comparten una carga útil de actividad:
`activity_execution_id`, `activity_type`, `activity_class`, `sequence` y un
objeto `activity` con `id`, `idempotency_key`, `sequence`, `type`, `class`,
`activity_type`, `status`, `attempt_count`, `attempt_id`, `queue`,
`payload_codec`, `closed_at`, `exception`, `local_activity` y, cuando están
definidos, `arguments`, `retry_policy`, `cancellation_policy`,
`cancellation_scope_id`, `worker_session`, `started_at`, `last_heartbeat_at` y
los plazos. Para un miembro de grupo se añaden los campos de grupo. Los eventos
de [`record_local_activity`](./workflow-task-commands.md#record_local_activity)
también llevan `execution_mode: "local"`, `local_activity: true` y
`workflow_task_id`.

### `ActivityScheduled` {#activityscheduled}

Lo escribe
[`schedule_activity`](./workflow-task-commands.md#schedule_activity), el inicio
de una actividad independiente, y se escribe para una actividad local. Crea una
tarea de actividad, no una tarea de workflow.

Carga útil: la carga útil de actividad y
`grouped_workflow_turn_inputs_required: true` opcional.

### `ActivityStarted` {#activitystarted}

Se escribe cuando empieza un intento: un sondeo de actividad le concede un
lease, o la ruta `admit` lo admite.

Carga útil: la carga útil de actividad con `status: "running"`, más
`activity_attempt_id` y `attempt_number`.

### `ActivityHeartbeatRecorded` {#activityheartbeatrecorded}

Se escribe por cada latido de actividad aceptado. Un latido rechazado no
registra nada.

Carga útil: la carga útil de actividad, `activity_attempt_id`,
`attempt_number`, `heartbeat_at`, `lease_expires_at`, `progress` (`message`,
`unit`, `current`, `total` y `details`, todos opcionales) y `activity_attempt`
(`id`, `attempt_number`, `status`, `task_id`, `lease_owner`,
`last_heartbeat_at`, `lease_expires_at`, `started_at`).

### `ActivityRetryScheduled` {#activityretryscheduled}

Se escribe cuando un intento falla o vence y la política de reintentos permite
otro. El reintento de una actividad ordinaria crea una nueva tarea de actividad,
no una tarea de workflow.

El historial guarda los diez primeros intentos de una actividad y el último. El último
`ActivityStarted` indica los intentos intermedios en `attempts_not_recorded` (`first`,
`last`), y el evento que cierra la actividad lleva el último error en `last_failure`
(`attempt`, `kind`, `type`, `message`, `at`).

Carga útil: la carga útil de actividad, `activity_attempt_id`,
`retry_task_id`, `retry_of_task_id`, `retry_available_at`,
`retry_backoff_seconds`, `retry_after_attempt_id`, `retry_after_attempt`,
`max_attempts`, `retry_policy`, `exception_type`, `exception_class`,
`message`, `code`, `exception` y `activity_attempt`. Un vencimiento añade
`timeout_kind`; un lease perdido añade `failure_reason`, `lease_expires_at`,
`lease_owner` y `retry_reason`.

### `ActivityCompleted` {#activitycompleted}

Se escribe cuando un worker de actividad informa de un resultado, o cuando se
completa una actividad local. Da a la ejecución una tarea de workflow.

Carga útil: la carga útil de actividad con `status: "completed"`,
`activity_attempt_id`, `attempt_number`, `result` (sobre) y
`payload_codec: "avro"`.

### `ActivityFailed` {#activityfailed}

Se escribe cuando un intento falla y no le sigue ningún reintento: un fallo no
reintentable, el último intento, un resultado que supera un límite estructural
o un lease perdido. Da a la ejecución una tarea de workflow.

Carga útil: la carga útil de actividad, `activity_attempt_id`,
`attempt_number`, `failure_id`, `failure_category` (`activity`,
`structural_limit` o `internal`), `non_retryable`, `exception_type`,
`exception_class`, `message`, `code` y `exception`, con
`exception.causes` opcional.

Si se perdió el worker de la actividad, `failure_reason` es `lease_expired` o `worker_deregistered`, y `exception_type` es `activity_lease_expired`. En una actividad local, `exception_type` es `interrupted`.

### `ActivityTimedOut` {#activitytimedout}

Se escribe cuando vence un tiempo de espera de la actividad y no le sigue
ningún reintento. Da a la ejecución una tarea de workflow.

Carga útil: la carga útil de actividad, `activity_attempt_id`,
`attempt_number`, `failure_id`, `failure_category: "timeout"`, `timeout_kind`
(`schedule_to_start`, `start_to_close`, `schedule_to_close` o
`heartbeat`), `message`, `exception_type: "activity_timed_out"`, `schedule_deadline_at`,
`close_deadline_at`, `schedule_to_close_deadline_at` y
`heartbeat_deadline_at`.

### `ActivityCancelled` {#activitycancelled}

Se escribe cuando se cancela una actividad abierta: la ejecución se cancela, se
termina, vence o se cierra por sí misma, se le entrega una cancelación
cooperativa, la cancela un grupo `cancel_remaining` o
[`cancel_selection_operation`](./workflow-task-commands.md#cancel_selection_operation),
o le llega la entrega de un ámbito de cancelación. No da una tarea de workflow
propia.

Carga útil: la carga útil de actividad con `status: "cancelled"`,
`activity_attempt_id`, `attempt_number`, `cancelled_at`, `activity_attempt`
y, según la causa, `workflow_command_id`, `cancellation_reason` (`run_closed`
para un cierre propio), `cancellation_scope` o `parallel_group_cancellation`.

### `ActivityCancellationAcknowledged` {#activitycancellationacknowledged}

Se escribe cuando un worker de actividad confirma una cancelación con
`POST /api/worker/activity-tasks/{task_id}/acknowledge-cancellation`, o informa
de un resultado después de que se cancelara el intento. Una entrega de
cancelación retenida que lo esperaba puede continuar entonces.

Carga útil: `sequence`, `activity_execution_id`, `activity_attempt_id`,
`lease_owner`, `cancellation_history_event_id`, `request_id`,
`root_request_id`, `cleanup_deadline_at`, `callback_state: "stopped"`,
`evidence_source`, `acknowledged_at`, `cleanup_ends_at` y
`received_after_deadline`, que se mide respecto a `cleanup_ends_at`.

`evidence_source` dice por qué terminó la espera:

- **La actividad se ha detenido:** `activity_worker`, `activity_result` o `workflow_worker`.
- **Nadie confirmó la detención,** así que la actividad puede seguir en marcha: `lease_expired`,
  `heartbeat_timeout`, `start_to_close_timeout`, `schedule_to_close_timeout` o `wait_limit`. Consulta
  [Cuánto espera el workflow](../features/cancel-and-terminate.md#wait-limit).

## Temporizadores {#timers}

### `TimerScheduled` {#timerscheduled}

Lo escribe [`start_timer`](./workflow-task-commands.md#start_timer), y se
escribe para el tiempo de espera de una espera de señal o de condición. Crea un
temporizador, no una tarea de workflow.

Carga útil: `timer_id`, `sequence`, `delay_seconds`, `fire_at` y, cuando están
definidos, `cancellation_scope_id`, `cancellation_cleanup` y los campos de
grupo. El tiempo de espera de una espera añade `timer_kind` (`signal_timeout` o
`condition_timeout`) y los miembros de identidad de la espera.

### `TimerFired` {#timerfired}

Se escribe cuando vence un temporizador, o de inmediato para el tiempo de
espera `0` de una espera. Da a la ejecución una tarea de workflow.

Carga útil: `timer_id`, `sequence`, `delay_seconds`, `fire_at`, `fired_at` y,
para el tiempo de espera de una espera, `timer_kind`, `signal_wait_id`,
`signal_name` y los miembros de identidad de la espera, además de los campos de
grupo.

### `TimerCancelled` {#timercancelled}

Se escribe cuando se cancela un temporizador abierto: su espera se satisfizo o
recibió su señal, lo canceló un grupo `cancel_remaining` o
`cancel_selection_operation`, la ejecución se cerró o se canceló, terminó o
venció, o le llegó la entrega de un ámbito de cancelación.

Carga útil: `timer_id`, `sequence`, `delay_seconds`, `fire_at`, `cancelled_at`
y, cuando están definidos, `timer_kind`, los miembros de identidad de la
espera, los campos de grupo, `parallel_group_cancellation` y
`cancellation_scope`.

## Señales {#signals}

### `SignalReceived` {#signalreceived}

Se escribe cuando la ejecución acepta una señal: desde el plano de control,
desde
[`signal_external_workflow`](./workflow-task-commands.md#signal_external_workflow)
o trasladada a la siguiente ejecución por continue-as-new. Una señal rechazada
en la admisión no registra nada. Si le sigue o no una tarea de workflow se
describe en
[Señales y actualizaciones en una tarea de workflow](./worker-protocol.md#signal-delivery-tasks).

Carga útil: `workflow_command_id`, `signal_id`, `workflow_instance_id`,
`workflow_run_id`, `signal_name`, `signal_wait_id`, `arguments` (sobre) y
`payload_codec`. En el historial del worker, también el miembro tardío
[`workflow_sequence`](#late-workflow-sequence).

### `SignalApplied` {#signalapplied}

Se escribe cuando el Server entrega una tarea de workflow, por cada señal que llegó
antes y que la ejecución toma. Consulta
[Señales y actualizaciones en una tarea de workflow](./worker-protocol.md#signal-delivery-tasks).

Carga útil: `workflow_command_id`, `signal_id` y `signal_name`. Si una espera de
señal abierta toma la señal, se añaden `signal_wait_id`, `sequence` y los campos de
grupo. Los argumentos están en el `SignalReceived` con el mismo `signal_id`.

### `SignalRejected` {#signalrejected}

Se escribe para una señal que el workflow no recibe. Hay dos casos:

- **La ejecución se cerró antes de aplicar la señal.** `rejection_reason` es
  `run_closed_before_signal_applied`, y `terminal_reason` es `completed`,
  `continued`, `failed`, `cancelled`, `terminated` o `timed_out`.
- **Un worker informó de que la señal no encaja con el workflow.**
  `rejection_reason` es `invalid_signal_arguments`, y
  `withdrawn_history_sequences` enumera los eventos que ya no cuentan. Una
  reproducción los omite.

Una señal rechazada en la admisión no se registra aquí.

Carga útil: `workflow_command_id`, `signal_id`, `signal_name`,
`signal_wait_id`, `command_sequence`, `rejection_reason`, y
`terminal_reason` o `withdrawn_history_sequences`.

### `SignalWaitOpened` {#signalwaitopened}

Lo escribe [`open_signal_wait`](./workflow-task-commands.md#open_signal_wait).

Carga útil: `signal_name`, `signal_wait_id`, `sequence` y, cuando están
definidos, `timeout_seconds`, `cancellation_scope_id` y los campos de grupo.

### `SignalWaitCancelled` {#signalwaitcancelled}

Se escribe cuando la entrega de un ámbito de cancelación cancela una espera de
señal abierta.

Carga útil: `signal_name`, `signal_wait_id`, `sequence`, `timeout_seconds`,
`timer_id` opcional, `cancelled_at` y `cancellation_scope`
(`schema: "durable-workflow.scoped-wait-cancellation/v1"`,
`workflow_run_id`, `scope_id`, `request_id`, `request_history_event_id`,
`preparation_history_event_id`, `cancellation`, `authority_deadline_at`).

### `ExternalSignalRequested` {#externalsignalrequested}

Lo escribe
[`signal_external_workflow`](./workflow-task-commands.md#signal_external_workflow).

Carga útil: `sequence`, `target_workflow_instance_id`,
`target_workflow_run_id`, `signal_name`, `arguments` (sobre),
`payload_codec: "avro"` y `request_id`.

### `ExternalSignalDelivered` {#externalsignaldelivered}

Se escribe en la misma finalización cuando el destino aceptó la señal. Da al
emisor una tarea de workflow.

Carga útil: `sequence`, `target_workflow_instance_id`,
`target_workflow_run_id`, `signal_name`, `request_id`,
`outcome: "delivered"`, `target_command_id`, `target_signal_id` y
`retained`.

### `ExternalSignalFailed` {#externalsignalfailed}

Se escribe en la misma finalización cuando el destino no aceptó la señal. Da
al emisor una tarea de workflow.

Carga útil: los miembros de identidad de `ExternalSignalDelivered`, `outcome`
(`rejected`, `target_not_found` o `target_closed`), `reason` (por ejemplo
`self_target`, `instance_not_found`, `run_not_found`, `run_not_active` o
`runtime_reserved_signal`), `message` y `target_command_id`.

### `MessageCursorAdvanced` {#messagecursoradvanced}

Se escribe cuando el Server entrega una tarea de workflow que aplica señales o
actualizaciones, cuando una finalización avanza el cursor de un flujo de workflow y
cuando una ejecución que se cierra completa una actualización pendiente.

Carga útil: `stream_key` (`instance:{workflow_id}` para señales y actualizaciones, el
nombre del flujo para un flujo de workflow), `previous_position` y `new_position`.

## Actualizaciones {#updates}

### `UpdateAccepted` {#updateaccepted}

Se escribe cuando la ejecución acepta una actualización, o cuando continue-as-new la
traslada a la ejecución siguiente. La ejecución recibe una tarea de workflow si no
tiene ninguna abierta. La siguiente tarea que entrega el Server aplica la
actualización.

Carga útil: `workflow_command_id`, `update_id`, `workflow_instance_id`,
`workflow_run_id`, `update_name`, `arguments` (sobre) y, opcionalmente,
`request_id`.

### `UpdateRejected` {#updaterejected}

Se escribe cuando se rechaza una actualización: la ejecución está cerrada, el
nombre de la actualización no está declarado, sus argumentos no son válidos, se
alcanza un límite estructural o su validador la rechaza.

Carga útil: `workflow_command_id`, `update_id`, `workflow_instance_id`,
`workflow_run_id`, `update_name`, `arguments` y `validation_errors`
opcional.

### `UpdateApplied` {#updateapplied}

Se escribe cuando el Server entrega una tarea de workflow, por cada actualización que
llegó antes. Consulta
[Señales y actualizaciones en una tarea de workflow](./worker-protocol.md#signal-delivery-tasks).

Carga útil: `workflow_command_id`, `update_id`, `workflow_instance_id`,
`workflow_run_id`, `update_name`, `arguments` (sobre) y `sequence`, el paso del
workflow antes del cual va la actualización.

### `UpdateCompleted` {#updatecompleted}

Lo escribe [`complete_update`](./workflow-task-commands.md#complete_update) con
`result` (sobre), [`fail_update`](./workflow-task-commands.md#fail_update) con el
fallo, y se escribe cuando una ejecución se cierra con una actualización pendiente.

Carga útil: `workflow_command_id`, `update_id`, `workflow_instance_id`,
`workflow_run_id`, `update_name`, `sequence` y, según el caso, `result` o
`failure_id`, `failure_category`, `non_retryable`, `exception_type`,
`exception_class`, `message`, `code` y `exception`. Una actualización cerrada con su
ejecución no tiene `sequence` y lleva `failure_category: "application"`,
`non_retryable: true` y `terminal_reason`.

## Esperas y selecciones {#waits-and-selections}

### `ConditionWaitOpened` {#conditionwaitopened}

Lo escribe
[`open_condition_wait`](./workflow-task-commands.md#open_condition_wait).

Carga útil: `condition_wait_id`, `sequence` y, cuando están definidos,
`condition_key`, `condition_definition_fingerprint`, `timeout_seconds`,
`cancellation_scope_id` y los campos de grupo.

### `ConditionWaitSatisfied` {#conditionwaitsatisfied}

Lo escribe
[`resolve_condition_wait`](./workflow-task-commands.md#resolve_condition_wait). Se
cancela el temporizador del límite de tiempo de la espera.

Carga útil: `condition_wait_id`, `sequence`, `history_sequence`, `resolved_at` y,
cuando están definidos, `condition_key`, `condition_definition_fingerprint`,
`timer_id`, `timeout_seconds` y los campos de grupo.

- `history_sequence` es el último evento del historial que tenía el worker cuando
  decidió.
- `resolved_at` es el `started_at` de su tarea de workflow. Después de la espera, esa
  es la hora del workflow.

En un historial de Server 3.76.0, este evento también puede seguir a una señal que
dejó falsa la condición. Entonces va seguido de un `ConditionWaitOpened` con el mismo
`condition_wait_occurrence_id`. Esa espera siguió abierta.

### `ConditionWaitTimedOut` {#conditionwaittimedout}

El Server ya no escribe este evento. Server 3.76.0 lo escribía para algunas esperas
cuyo límite de tiempo había pasado. Un límite de tiempo que pasa aparece como
`TimerFired` con `timer_kind: "condition_timeout"`.

### `ConditionWaitCancelled` {#conditionwaitcancelled}

Se escribe cuando la entrega de un ámbito de cancelación o un grupo
`cancel_remaining` cancela una espera de condición abierta.

Carga útil: los miembros de identidad de la espera, `sequence`,
`timeout_seconds`, `timer_id` opcional, los campos de grupo, y `cancelled_at`
con `cancellation_scope` para un ámbito, o `parallel_group_cancellation`
(`schema: "durable-workflow.parallel-group-cancellation/v1"`,
`policy: "cancel_remaining"`, `failure_event_sequence`,
`failed_member_index`) para un grupo.

### `SelectionResolved` {#selectionresolved}

Se escribe cuando se cierra el primer miembro de una
[selección](./workflow-task-commands.md#selections). Da a la ejecución una tarea de
workflow. Si gana una condición, o una señal que el Server aplica al entregar una
tarea, el workflow continúa en esa tarea.

Carga útil: `selection_group_id`, `selection_group_base_sequence`,
`selection_group_size`, `member_key`, `member_index`,
`member_base_sequence`, `member_size`, `operation_kind`,
`operation_identity`, `outcome` (`completed` o `failed`),
`resolution_event_id` y `resolution_event_type`.

### `SelectionCandidateReady` {#selectioncandidateready}

El Server ya no escribe este evento. Server 3.76.0 lo escribía cuando un hijo o un
temporizador se cerraba mientras el otro miembro de la selección, una espera de
condición, seguía abierto.

### `SelectionOperationCancelled` {#selectionoperationcancelled}

Lo escribe
[`cancel_selection_operation`](./workflow-task-commands.md#cancel_selection_operation),
después del `ActivityCancelled` o `TimerCancelled` del perdedor.

Carga útil: `selection_group_id`, `member_key`, `member_index`,
`member_base_sequence`, `member_size: 1`, `operation_kind`,
`operation_identity` y `cancelled_at`.

## Workflows hijos {#child-workflows}

Los eventos de hijos en el padre comparten `sequence`, `workflow_link_id`,
`child_call_id`, `child_workflow_instance_id`, `child_workflow_run_id`,
`child_workflow_class`, `child_workflow_type` y los campos de grupo.

### `ChildWorkflowScheduled` {#childworkflowscheduled}

Lo escribe
[`start_child_workflow`](./workflow-task-commands.md#start_child_workflow).

Carga útil: los miembros compartidos de hijo, `parent_close_policy`,
`cancellation_policy`, `retry_policy`, `timeout_policy` y, cuando están
definidos, `cancellation_scope_id` y `requested_child_id`.

### `ChildRunStarted` {#childrunstarted}

Se escribe cuando se inicia una ejecución hija: junto con
`ChildWorkflowScheduled`, cuando se reintenta un hijo fallido y cuando un hijo
continúa como nuevo. Un hijo iniciado con `await: "started"` da al padre una
tarea de workflow.

Carga útil: los miembros compartidos de hijo, `child_run_number`,
`parent_close_policy` y, cuando están definidos, `timeout_policy`,
`execution_timeout_seconds`, `run_timeout_seconds`, `execution_deadline_at`,
`run_deadline_at`, `retry_backoff_seconds`, `retry_attempt` y
`retry_of_child_workflow_run_id`.

### `ChildWorkflowAwaited` {#childworkflowawaited}

Se escribe cuando una finalización lleva `selection_handle` para un miembro de
selección que es un hijo.

Carga útil: `selection_handle`.

### `ChildRunCompleted` {#childruncompleted}

Se escribe en el padre cuando se completa una ejecución hija. Da al padre una
tarea de workflow.

Carga útil: los miembros compartidos de hijo, `child_run_number`,
`child_status`, `closed_reason`, `closed_at`, `output` y `result` (ambos
sobres) y `payload_codec: "avro"`.

### `ChildRunFailed` {#childrunfailed}

Se escribe en el padre cuando una ejecución hija falla o vence y su política de
reintentos no permite ningún reintento. Da al padre una tarea de workflow.

Carga útil: los miembros compartidos de hijo, `child_run_number`,
`child_status`, `closed_reason` (`timed_out` para un vencimiento),
`closed_at`, `failure_id`, `failure_category`, `exception_class`, `message`
y, cuando están definidos, `non_retryable`, `exception_type` y `exception`.

### `ChildRunCancelled` {#childruncancelled}

Se escribe en el padre cuando se cancela una ejecución hija. Da al padre una
tarea de workflow.

Carga útil: como `ChildRunFailed`.
`closed_reason` es el de la propia ejecución hija, por ejemplo `cleanup_failed`.

### `ChildRunTerminated` {#childrunterminated}

Se escribe en el padre cuando se termina una ejecución hija. Da al padre una
tarea de workflow.

Carga útil: como `ChildRunFailed`.

### `ChildCancellationRequested` {#childcancellationrequested}

Se escribe en el padre cuando se transmite una cancelación a un hijo: mediante
la ruta `deliver-cancellation`, un grupo `cancel_remaining` o la entrega de un
ámbito de cancelación.

Carga útil: `sequence`, `policy`, `parent_request_id`, `root_request_id`,
`cleanup_deadline_at`, `child_workflow_instance_id`,
`child_workflow_run_id`, `child_request_id`, `child_root_request_id`,
`child_cleanup_deadline_at`, `request_outcome` (`accepted`, `abandoned` o
`already_terminal`), `rejection_reason` y, según la causa,
`parallel_group_cancellation` o `cancellation_scope`.

### `ChildCancellationResolved` {#childcancellationresolved}

Se escribe en lugar de `ChildCancellationRequested` cuando el hijo ya se había
cerrado.

Carga útil: los miembros de solicitud de `ChildCancellationRequested`,
`child_status` (`completed`, `failed`, `cancelled` o `terminated`),
`child_terminal_history_event_id`, `child_terminal_event_type`, `reason` y,
para un ámbito, `cancellation_scope`.

## Operaciones de servicio {#service-operations}

Consulta [Operaciones de servicio](./service-operations.md). Las cargas útiles
de las llamadas de servicio comparten `sequence`, `service_call_id`,
`workflow_instance_id`, `workflow_run_id`, `caller_workflow_instance_id`,
`caller_workflow_run_id`, `caller_sdk_language`, `endpoint_name`,
`service_name`, `operation_name`, `service_sdk_language`, `request_payload`,
`response_payload`, `payload_codec: "avro"`, `operation_mode`, `wait_for`,
`status`, `outcome`, `resolved_binding_kind`, `resolved_target_reference`,
los miembros `linked_workflow_*`, `service_call` y
`response_or_failure_surface`. Un evento de cierre lleva la misma `sequence`
que el `ServiceCallStarted` de la llamada.

### `ServiceCallStarted` {#servicecallstarted}

Lo escribe
[`start_service_operation`](./workflow-task-commands.md#start_service_operation)
cuando se admite la llamada.

### `ServiceCallCompleted` {#servicecallcompleted}

Se escribe en la ejecución que llama cuando se completa la llamada. Da a quien
llama una tarea de workflow.

### `ServiceCallFailed` {#servicecallfailed}

Se escribe cuando la llamada se rechaza en la admisión, o en la ejecución que
llama cuando falla más tarde. Un fallo posterior da a quien llama una tarea de
workflow. Añade `exception_type`, `exception_class`, `message`, `code` y
`exception`.

### `ServiceCallCancelled` {#servicecallcancelled}

Se escribe en la ejecución que llama cuando se cancela la llamada. Da a quien
llama una tarea de workflow. Añade los mismos miembros de fallo que
`ServiceCallFailed`.

## Marcadores y metadatos {#markers-and-metadata}

### `SideEffectRecorded` {#sideeffectrecorded}

Lo escribe
[`record_side_effect`](./workflow-task-commands.md#record_side_effect).

Carga útil: `sequence` y `result` (sobre).

### `VersionMarkerRecorded` {#versionmarkerrecorded}

Lo escribe
[`record_version_marker`](./workflow-task-commands.md#record_version_marker).

Carga útil: `sequence`, `change_id`, `version`, `min_supported`,
`max_supported` y, para un parche escalonado, `staged_workflow_patch: true`.

### `SearchAttributesUpserted` {#searchattributesupserted}

Lo escribe
[`upsert_search_attributes`](./workflow-task-commands.md#upsert_search_attributes).

Carga útil: `sequence`, `attributes`, `attribute_types` y `merged`. Un objeto
vacío se escribe como `[]`.

### `MemoUpserted` {#memoupserted}

Lo escribe [`upsert_memo`](./workflow-task-commands.md#upsert_memo).

Carga útil: `sequence`, `entries` y `merged`.

### `SdkBehaviorFlagsActivated` {#sdkbehaviorflagsactivated}

Se escribe cuando el `sdk_behavior_flags` de una finalización añade flags que
la ejecución no tenía. Consulta
[Flags de comportamiento del SDK](./server-api-reference.md#sdk-behavior-flags).

Carga útil: `schema_version: 1`, `turn_sequence`,
`effective_history_sequence` y `added_sdk_behavior_flags`.

### `FailureHandled` {#failurehandled}

Native Server nunca escribe este evento. Solo aparece en historiales importados
del paquete PHP, donde marca un fallo que capturó el código de workflow. Los
reproductores deben aceptarlo y omitirlo.

## Programaciones {#schedules}

Estos eventos están en el historial de programaciones, no en el historial de
ejecuciones, salvo `ScheduleTriggered`. Cada carga útil lleva además
`schedule`, una instantánea con `id`, `schedule_id`, `status`,
`overlap_policy`, `fires_count`, `skipped_trigger_count` y, cuando están
definidos, `namespace`, `next_fire_at`, `last_fired_at`, `paused_at`,
`deleted_at`, `last_skipped_at`, `last_skip_reason`,
`latest_workflow_instance_id` y `note`. Un cambio hecho a través de la API
añade `command_context`.

### `ScheduleCreated` {#schedulecreated}

Se escribe cuando se crea una programación. Carga útil: `spec`, `action`,
`overlap_policy` y `next_fire_at`.

### `ScheduleUpdated` {#scheduleupdated}

Se escribe cuando cambia una programación. Carga útil: `changed_fields`,
`spec`, `action`, `overlap_policy` y `next_fire_at`.

### `SchedulePaused` {#schedulepaused}

Se escribe cuando se pausa una programación. Carga útil: `paused_at` y
`reason` opcional.

### `ScheduleResumed` {#scheduleresumed}

Se escribe cuando se reanuda una programación. Carga útil: `next_fire_at`.

### `ScheduleDeleted` {#scheduledeleted}

Se escribe cuando se elimina una programación, o cuando agota sus ejecuciones.
Carga útil: `reason` (`deleted` o `max_runs_exhausted`) y `deleted_at`.

### `ScheduleTriggered` {#scheduletriggered}

Se escribe cuando se dispara una programación. En el historial de la
programación, la carga útil tiene `workflow_instance_id`, `workflow_run_id`,
`outcome`, `effective_overlap_policy`, `trigger_number` y
`occurrence_time` opcional. El historial de la ejecución iniciada también
recibe uno, con `schedule_id`, `schedule_ulid`, `overlap_policy`,
`trigger_number` y, opcionalmente, `cron_expression`, `timezone` y
`occurrence_time`, y lo conserva a lo largo de continue-as-new.

### `ScheduleTriggerSkipped` {#scheduletriggerskipped}

Se escribe cuando la política de solapamiento omite un disparo. Carga útil:
`reason`, `skipped_trigger_count` y `last_skipped_at`.

## Historial importado {#imported-history}

Las ejecuciones importadas del paquete PHP también pueden contener
`ActivityOutcomeRejected` y `ServiceOperationScheduled`. Native Server los
conserva como importados y nunca los escribe por sí mismo.

## Páginas relacionadas {#related-pages}

- [Comandos de tareas de workflow](./workflow-task-commands.md): los comandos
  que registran estos eventos.
- [Protocolo de workers](./worker-protocol.md): sondeo, páginas de historial y
  el contexto de reanudación de cada tarea.
- [OpenAPI del protocolo de workers](/platform-protocol-specs/worker-protocol-api.openapi.yaml)
  y [OpenAPI del plano de control](/platform-protocol-specs/control-plane-api.openapi.yaml):
  los esquemas de los sobres de eventos.
