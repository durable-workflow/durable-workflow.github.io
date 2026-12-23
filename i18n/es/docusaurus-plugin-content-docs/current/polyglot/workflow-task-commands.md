---
sidebar_position: 6
title: Comandos de tareas de workflow
description: Todos los comandos que un worker puede enviar al completar una tarea de workflow en Native Server, con cada campo, su tipo, los rechazos y el historial que registra.
tags:
  - worker-protocol
  - external-workers
  - polyglot
keywords:
  - comandos de tareas de workflow
  - referencia de comandos del protocolo de workers
  - metadatos de grupos paralelos
  - campos de miembros de selección
---

# Comandos de tareas de workflow {#workflow-task-commands}

Un worker completa una tarea de workflow con
`POST /api/worker/workflow-tasks/{task_id}/complete` y una lista de comandos.
Esta página describe, campo por campo, todos los comandos que acepta Native
Server: qué registra cada uno en el historial, qué crea y cuándo se rechaza. La
página [Protocolo de workers](./worker-protocol.md) trata el sondeo, los leases
y el recibo de finalización. La [referencia de eventos de historial](./history-events.md)
describe cada evento que registran estos comandos.

El Server en ejecución enumera los comandos que acepta en
`server_capabilities.supported_workflow_task_commands`. Envía solo comandos de
esa lista.

## Cómo lee el Server una finalización {#how-the-server-reads-a-completion}

Native Server comprueba la finalización completa antes de cambiar nada. Una
finalización rechazada no registra nada, y la tarea sigue con lease para el
worker.

1. **Reglas de campos.** El Server comprueba los campos de nivel superior y los
   tipos y límites de los campos de cada comando. Un fallo es `422` con
   `reason: "validation_failed"` y un objeto `errors` indexado por campo, por
   ejemplo `commands.0.delay_seconds`. Los campos enteros también aceptan una
   cadena de dígitos, como `"7"`.
2. **Ámbito de los campos.** Un campo que pertenece a otro comando se rechaza
   con `422`, por ejemplo `timeout_seconds` en `schedule_activity` o
   `retry_policy` en `start_timer`. El mensaje nombra el comando que lo admite.
3. **Cargas útiles.** Cada campo de carga útil debe contener un único valor Avro
   completo, como un sobre `{"codec": "avro", "blob": "<base64>"}` sin otros
   miembros o, donde se indica, como el blob base64 sin sobre. Un códec distinto
   de `avro` es `422 unsupported_payload_codec`. Un blob vacío o demasiado
   grande (más de 2 MiB) es `422 invalid_payload_envelope`. Una
   [referencia a carga útil externa](./server-api-reference.md#external-payload-reference-envelope)
   verificada puede sustituir a una carga útil grande.
4. **Cada comando.** Un `type` desconocido es `422 unsupported_workflow_command`.
   Después, cada comando ejecuta sus propias comprobaciones, descritas abajo. Un
   miembro que un comando no admite se ignora, salvo los miembros que cada
   sección indica como rechazados con `422 unsupported_request_field`.
5. **El lote.** Puede aparecer como máximo un comando terminal
   (`complete_workflow`, `fail_workflow` o `continue_as_new`), en cualquier
   posición de la lista. Dos son `409 invalid_commands`. El Server aplica los
   demás comandos en el orden de la lista y el comando terminal al final.

Mientras la ejecución tiene una solicitud de cancelación, una finalización solo
puede llevar `schedule_activity`, `start_timer`, `record_local_activity`,
`record_side_effect`, `complete_workflow` y `fail_workflow`. Cualquier otro
comando es `422 cancellation_cleanup_command_not_available`. Consulta
[cancelación cooperativa](../features/cancel-and-terminate.md).

### Secuencias de pasos {#step-sequences}

La mayoría de los comandos registran un paso, y cada paso toma la siguiente
secuencia de paso de la ejecución en el orden de la lista: actividades,
temporizadores, hijos, esperas, efectos secundarios, marcadores de versión,
upserts de atributos de búsqueda y de memo, señales externas, solicitudes de
cancelación de ámbito, llamadas a servicios y resultados de actualizaciones. La
reproducción empareja cada paso con el historial por su secuencia, registrada
como `sequence` en el evento del paso. `resolve_condition_wait` y
`cancel_selection_operation` no toman secuencia.

### Campos de nivel superior {#top-level-fields}

| Campo | Tipo | Obligatorio | Significado |
| --- | --- | --- | --- |
| `lease_owner` | cadena | sí | El titular del lease del sondeo o la reclamación. |
| `workflow_task_attempt` | entero ≥ 1 | sí | El intento del sondeo o la reclamación. |
| `registration_token` | cadena | cuando el registro devolvió uno | Consulta [Token de registro del lease](./worker-protocol.md#lease-registration-token). |
| `commands` | array | sí | Al menos un comando, salvo lo indicado abajo. |
| `sticky_cache` | objeto | no | `worker_id`, `workflow_id`, `run_id`, `build_id`, `ttl_seconds` (de 1 a 3600) y, opcionalmente, `history_last_sequence` y `metrics` (`hit`, `miss`, `eviction`, `forced_cold_replay`). Requiere el protocolo 1.18 y la capacidad `sticky_execution`. |
| `continuation_tail` | objeto | no | `{"version": 1}` pide la cola del historial junto con el recibo. Requiere `sticky_cache.history_last_sequence`. |
| `selection_handle` | objeto | no | El estado de espera de un miembro de selección que es un hijo o un grupo de hijos. Consulta [Selecciones](#selections). |
| `activity_poll`, `workflow_poll` | objeto | no | Un sondeo incluido en la finalización. Sus capacidades son `workflow_task_completion_activity_poll` y `workflow_task_completion_workflow_poll`. |
| `message_stream_cursors`, `message_stream_waits` | array | no | Avances de cursor y esperas de flujos de mensajes. Requiere el protocolo 1.15. |
| `sdk_behavior_flags` | array de cadenas | no | Nuevos [flags de comportamiento del SDK](./server-api-reference.md#sdk-behavior-flags) que activar. |
| `condition_wait_resolution_clock_wait_id` | cadena | no | Confirma una espera de condición abierta con un reloj de resolución. |

`commands` solo puede estar vacío cuando el cuerpo lleva `sdk_behavior_flags` o
`condition_wait_resolution_clock_wait_id`. En otro caso, una lista vacía se
rechaza con `422`. Un turno sin nada que registrar termina en su lugar con un
[fallo de espera de historial](./worker-protocol.md#completion-heartbeat-and-fail-requests).

Enviar de nuevo el mismo cuerpo devuelve el primer recibo con `recorded: false`
y `reason: "already_completed"`, y no registra nada.

## Resumen de comandos {#command-summary}

| Comando | Terminal | Registra |
| --- | --- | --- |
| [`schedule_activity`](#schedule_activity) | no | `ActivityScheduled` y una tarea de actividad |
| [`start_timer`](#start_timer) | no | `TimerScheduled` y un temporizador |
| [`start_child_workflow`](#start_child_workflow) | no | `ChildWorkflowScheduled` y `ChildRunStarted`, y la ejecución hija |
| [`open_signal_wait`](#open_signal_wait) | no | `SignalWaitOpened` y su temporizador de tiempo de espera |
| [`open_condition_wait`](#open_condition_wait) | no | `ConditionWaitOpened` y su temporizador de tiempo de espera |
| [`resolve_condition_wait`](#resolve_condition_wait) | no | `ConditionWaitSatisfied`, `ConditionWaitTimedOut` o `SelectionResolved` |
| [`cancel_selection_operation`](#cancel_selection_operation) | no | `ActivityCancelled` o `TimerCancelled` y, después, `SelectionOperationCancelled` |
| [`complete_update`](#complete_update) | no | `UpdateApplied` y `UpdateCompleted` |
| [`fail_update`](#fail_update) | no | `UpdateCompleted` con el fallo |
| [`record_side_effect`](#record_side_effect) | no | `SideEffectRecorded` |
| [`record_version_marker`](#record_version_marker) | no | `VersionMarkerRecorded` |
| [`record_local_activity`](#record_local_activity) | no | Los eventos `Activity*` de la actividad local |
| [`upsert_search_attributes`](#upsert_search_attributes) | no | `SearchAttributesUpserted` |
| [`upsert_memo`](#upsert_memo) | no | `MemoUpserted` |
| [`signal_external_workflow`](#signal_external_workflow) | no | `ExternalSignalRequested` y, después, `ExternalSignalDelivered` o `ExternalSignalFailed` |
| [`request_scope_cancellation`](#request_scope_cancellation) | no | `ScopeCancellationRequested` y `CancellationScopeRequested` |
| [`start_service_operation`](#start_service_operation) | no | `ServiceCallStarted` o `ServiceCallFailed` |
| [`complete_workflow`](#complete_workflow) | sí | `WorkflowCompleted` |
| [`fail_workflow`](#fail_workflow) | sí | `WorkflowFailed` |
| [`continue_as_new`](#continue_as_new) | sí | `WorkflowContinuedAsNew` y la siguiente ejecución |

## Comandos {#commands}

### `schedule_activity` {#schedule_activity}

Programa una actividad. El Server registra `ActivityScheduled` y crea la
primera tarea de la actividad en su cola.

| Campo | Tipo | Obligatorio | Significado |
| --- | --- | --- | --- |
| `activity_type` | cadena, hasta 191 caracteres | sí | El tipo de actividad que anuncian los workers. |
| `arguments` | sobre de carga útil o blob sin sobre | sí | La lista de argumentos de la actividad. |
| `queue` | cadena, hasta 255 caracteres | no | Cola de tareas. Por defecto, la cola de la sesión del worker y, si no, la de la ejecución. |
| `connection` | cadena, hasta 255 caracteres | no | Nombre de la conexión. Por defecto, la de la sesión del worker. |
| `retry_policy` | objeto | no | `max_attempts` (entero ≥ 1, por defecto 1, cuenta el primer intento), `backoff_seconds` (hasta 1000 enteros ≥ 0) y `non_retryable_error_types` (hasta 1000 cadenas de 1 a 255 caracteres). Los demás miembros se ignoran. Una política incorrecta es `422 invalid_activity_retry_policy`. |
| `start_to_close_timeout` | entero de segundos ≥ 1 | no | Límite de un intento. |
| `schedule_to_start_timeout` | entero de segundos ≥ 1 | no | Límite de la espera en cola antes de que empiece un intento. |
| `schedule_to_close_timeout` | entero de segundos ≥ 1 | no | Límite de la ejecución completa, reintentos incluidos. |
| `heartbeat_timeout` | entero de segundos ≥ 1 | no | Intervalo máximo entre latidos. |
| `worker_session` | objeto | no | Fija los intentos a una sesión de worker: `session_id`, `connection`, `queue`, `requirements`, `lease_seconds`, `ttl_seconds`, `max_concurrent_activities`, `create_if_missing`, `allow_reacquire_after_failure`. Consulta [Sesiones de worker](../features/worker-sessions.md). |
| `cancellation_policy` | `try_cancel`, `wait_cancellation_completed` o `abandon` | no | Cómo gestiona un workflow que espera la cancelación de la actividad. Requiere el protocolo 1.20 y una reclamación de un worker cooperativo; en otro caso, `409 activity_cancellation_policy_not_supported`. `abandon` también requiere `schedule_to_close_timeout`. |
| `cancellation_scope_id` | cadena | no | Consulta [Pertenencia a un ámbito de cancelación](#cancellation-scope-membership). |
| campos de grupo y de selección | | no | Consulta [Grupos paralelos](#parallel-groups) y [Selecciones](#selections). |

Los tiempos de espera deben anidarse: `heartbeat_timeout` ≤
`start_to_close_timeout` ≤ `schedule_to_close_timeout`, y
`schedule_to_start_timeout` ≤ `schedule_to_close_timeout`. Un tiempo de espera
que no es un entero positivo es `422 invalid_activity_timeout`. `payload_codec`
se rechaza con `422 unsupported_request_field`, e `input` con un `422` que
nombra `arguments`. Demasiadas actividades pendientes en la ejecución es
`409 structural_limit_exceeded`.

### `start_timer` {#start_timer}

Inicia un temporizador duradero. El Server registra `TimerScheduled` con el
`timer_id` y el `fire_at` del temporizador. Cuando el temporizador se dispara,
registra `TimerFired` y crea una tarea de workflow.

| Campo | Tipo | Obligatorio | Significado |
| --- | --- | --- | --- |
| `delay_seconds` | entero ≥ 0 | sí | Demora. Dentro de una selección debe ser al menos 1. |
| `cancellation_scope_id` | cadena | no | Consulta [Pertenencia a un ámbito de cancelación](#cancellation-scope-membership). |
| `cancellation_cleanup` | objeto | con un temporizador de ámbito protegido | `scope_id`, `request_id` y `delivery_history_event_id`: la solicitud del ámbito y la entrega a las que pertenece el temporizador de limpieza. Solo se admite junto con `cancellation_scope_id`. Se rechaza un temporizador que se dispararía después del plazo de limpieza. |
| campos de grupo y de selección | | no | Consulta [Grupos paralelos](#parallel-groups) y [Selecciones](#selections). |

Una demora negativa, o demasiado grande para calcular a partir de ella una hora
de disparo, es `422 invalid_timer_delay`. `cancellation_cleanup` sin
`cancellation_scope_id` es `422 unsupported_request_field`. Demasiados
temporizadores pendientes es `409 structural_limit_exceeded`.

### `start_child_workflow` {#start_child_workflow}

Inicia una ejecución de workflow hijo. El Server registra
`ChildWorkflowScheduled` y `ChildRunStarted` en el padre y `WorkflowStarted` en
el hijo, y crea la primera tarea de workflow del hijo.

| Campo | Tipo | Obligatorio | Significado |
| --- | --- | --- | --- |
| `workflow_type` | cadena, hasta 191 caracteres | sí | El tipo de workflow del hijo. |
| `arguments` | sobre de carga útil o blob sin sobre | sí | La lista de argumentos del hijo. |
| `workflow_id` | cadena segura para URL, hasta 128 caracteres | no | El ID de workflow del hijo. Uno que ya está en uso es `409 child_workflow_id_unavailable`. |
| `queue` | cadena, hasta 191 caracteres | no | La cola de tareas del hijo. Por defecto, la del padre. |
| `payload_codec` | `avro` | no | Cualquier otro valor es `422 invalid_child_payload_codec`. |
| `parent_close_policy` | `abandon`, `request_cancel`, `request_cancellation` o `terminate` | no | Qué le ocurre al hijo cuando se cierra el padre. Por defecto, `abandon`. |
| `cancellation_policy` | `try_cancel`, `wait_cancellation_completed` o `abandon` | no | Cómo llega al hijo la cancelación del padre. Por defecto, `abandon`. |
| `retry_policy` | objeto | no | La misma estructura que en `schedule_activity`. Los reintentos siguen a una ejecución hija fallida. |
| `execution_timeout_seconds` | entero ≥ 1 | no | Límite de la ejecución completa del hijo. |
| `run_timeout_seconds` | entero ≥ 1 | no | Límite de una ejecución hija. No debe superar `execution_timeout_seconds`. |
| `timeout_cleanup_seconds` | entero ≥ 1 | no | El margen de [limpieza por timeout](../features/cancel-and-terminate.md) propio del hijo. |
| `await` | `result` o `started` | no | `result`, el valor por defecto, da al padre su siguiente turno cuando el hijo se resuelve. `started` le da un turno en cuanto se confirma el inicio. |
| `cancellation_scope_id` | cadena | no | Consulta [Pertenencia a un ámbito de cancelación](#cancellation-scope-membership). |
| campos de grupo y de selección | | no | Consulta [Grupos paralelos](#parallel-groups) y [Selecciones](#selections). |

`parent_close_policy: "request_cancellation"`, o una `cancellation_policy`
distinta de `abandon`, requiere el protocolo 1.20 y una reclamación de un worker
cooperativo; en otro caso, `409 child_cancellation_policy_not_supported`. Un
`queue` o `workflow_type` incorrecto es `422 unsupported_child_options`, un
tiempo de espera incorrecto `422 invalid_child_timeout`, y `await: "started"`
dentro de un grupo paralelo `422 development_parallel_group_unqualified`.
`connection` se rechaza con `422 unsupported_request_field`. Demasiados hijos
pendientes es `409 structural_limit_exceeded`.

### `open_signal_wait` {#open_signal_wait}

Espera una señal con nombre. El Server registra `SignalWaitOpened` con un
`signal_wait_id`. Con un tiempo de espera, también registra `TimerScheduled` con
`timer_kind: "signal_timeout"`. Una señal con ese nombre crea entonces una tarea
de workflow; consulta [Cuándo una señal crea una tarea de workflow](./worker-protocol.md#signal-delivery-tasks).

| Campo | Tipo | Obligatorio | Significado |
| --- | --- | --- | --- |
| `signal_name` | cadena, hasta 191 caracteres | sí | La señal que se espera. |
| `timeout_seconds` | entero ≥ 0 | no | Tiempo de espera. `0` se dispara de inmediato: `TimerFired` se registra en la misma finalización y le sigue una tarea de workflow. Dentro de una selección debe ser al menos 1. |
| `cancellation_scope_id` | cadena | no | Consulta [Pertenencia a un ámbito de cancelación](#cancellation-scope-membership). |
| campos de selección | | no | Una espera de señal puede ser miembro de una selección, no de un grupo paralelo. Consulta [Selecciones](#selections). |

Si la ejecución ya tiene una señal recibida y sin aplicar con ese nombre, la
espera toma la identidad de espera de esa señal, de modo que se resuelve con
esa señal, y no se programa ningún temporizador de tiempo de espera. Un tiempo
de espera incorrecto es `422 invalid_signal_timeout`.

Una señal ya aplicada no resuelve una espera nueva. Antes de enviar este
comando, el worker tiene que comprobar si el workflow ya tiene la señal;
consulta
[Buscar una señal antes de abrir una espera](./worker-protocol.md#signal-before-wait).

### `open_condition_wait` {#open_condition_wait}

Espera hasta que el código de workflow encuentra verdadera su condición,
opcionalmente con un tiempo de espera. El Server registra `ConditionWaitOpened`
con un `condition_wait_id` y, con un tiempo de espera, `TimerScheduled` con
`timer_kind: "condition_timeout"`. Mientras la espera está abierta y su tiempo
de espera no ha vencido, cualquier señal crea una tarea de workflow, para que el
worker pueda evaluar de nuevo la condición.

| Campo | Tipo | Obligatorio | Significado |
| --- | --- | --- | --- |
| `condition_key` | cadena, hasta 191 caracteres | no | Una etiqueta estable para la condición. |
| `condition_definition_fingerprint` | cadena, hasta 191 caracteres | no | Una huella de la definición del predicado. |
| `condition_wait_occurrence_id` | cadena | no | La identidad estable que da el SDK a una espera lógica a lo largo de sus reaperturas. Un valor que no es cadena es `422 invalid_request`. |
| `timeout_seconds` | entero ≥ 0 | no | Tiempo de espera. Dentro de una selección debe ser al menos 1. |
| `deadline_policy` | `occurrence` | no | Conserva el plazo de la primera apertura a lo largo de las reaperturas de la misma ocurrencia. Requiere `condition_wait_occurrence_id`, `condition_wait_timeout_budget_seconds` y un `timeout_seconds` no mayor que el presupuesto. |
| `condition_wait_timeout_budget_seconds` | entero ≥ 0 | con `deadline_policy` | El tiempo de espera escrito en el código para la ocurrencia. |
| `condition_wait_input_order` | `durable_receipt_order` | no | Ordena por recepción las entradas que la espera puede consumir. Requiere `deadline_policy: "occurrence"` y la capacidad de worker `condition_wait_input_order`. La espera se resuelve entonces con [`resolve_condition_wait`](#resolve_condition_wait). |
| `condition_wait_resolution_clock_policy` | `task_start_v1` | no | Registra un reloj de resolución para la espera. Requiere `condition_wait_occurrence_id`, una espera raíz fuera de cualquier grupo o ámbito, y la capacidad de worker `condition_wait_resolution_clock`. |
| `cancellation_scope_id` | cadena | no | Consulta [Pertenencia a un ámbito de cancelación](#cancellation-scope-membership). |
| campos de grupo y de selección | | no | Consulta [Grupos paralelos](#parallel-groups) y [Selecciones](#selections). |

Reabrir una ocurrencia que sigue abierta no registra nada. Los rechazos de
ocurrencia son `409`: `condition_wait_occurrence_mismatch` (difiere la identidad
o el presupuesto), `condition_wait_occurrence_timed_out` (su tiempo de espera ya
venció), `condition_wait_occurrence_cancelled` y
`condition_wait_anchor_unavailable`. Las estructuras incorrectas son `422`:
`invalid_condition_timeout`, `invalid_condition_deadline_policy`,
`invalid_condition_wait_input_order` e
`invalid_condition_wait_resolution_clock_policy`. Una capacidad de worker que
falta es `409 condition_wait_input_order_not_supported` o
`409 condition_wait_resolution_clock_authoring_required`.

Cuando el worker ve que la condición se cumple en un turno posterior, registra
el resultado al completar ese turno; el Server registra `ConditionWaitSatisfied`.
Un vencimiento aparece en el historial como `TimerFired` con
`timer_kind: "condition_timeout"`.

### `resolve_condition_wait` {#resolve_condition_wait}

Registra el resultado de una espera de condición ordenada por recepción, o de
una espera de condición que satisfizo una actualización. No toma secuencia de
paso.

| Campo | Tipo | Obligatorio | Significado |
| --- | --- | --- | --- |
| `condition_wait_id` | cadena, de 1 a 191 caracteres | sí | La espera que se resuelve. |
| `satisfied` | booleano | sí | `true` cuando la condición se cumplió, `false` cuando ganó su tiempo de espera. |
| `input_receipt_sequence` | entero ≥ 1 | no, solo con `satisfied: true` | La recepción de la entrada aplicada que satisfizo primero la condición. |
| `competing_resolution_event_id` | cadena, de 1 a 191 caracteres | no, solo con `satisfied: false` | Selecciona el evento del miembro competidor que nombra `SelectionCandidateReady`. La espera de condición sigue sin resolver. |

Para una espera ordenada por recepción, el worker necesita la capacidad
`condition_wait_input_order`. El Server registra `ConditionWaitSatisfied` o
`ConditionWaitTimedOut`, con `timer_fired_sequence` y `timer_id` en caso de
vencimiento. Con `competing_resolution_event_id`, registra en su lugar
`SelectionResolved` para el miembro competidor. Una selección que esto decide da
a la ejecución su siguiente tarea de workflow. Una entrada aún pendiente antes
del límite es `409 condition_wait_input_pending`.

Para una espera ordinaria, el worker necesita la capacidad
`condition_wait_update_settlement`, y solo se acepta `satisfied: true` con
`input_receipt_sequence` en el turno que aplicó una actualización para esa
espera. Cualquier otra cosa es `409 condition_wait_outcome_mismatch`. Una
estructura incorrecta es `422 invalid_condition_wait_outcome`.

### `cancel_selection_operation` {#cancel_selection_operation}

Cancela la actividad o el temporizador perdedor de una selección de dos miembros
después de que ganara el otro miembro. No toma secuencia de paso. Todos los
campos son obligatorios.

| Campo | Tipo | Significado |
| --- | --- | --- |
| `selection_group_id` | `select-calls:<base>:<size>` | La selección. |
| `member_key` | cadena no vacía o entero ≥ 0 | La clave del miembro perdedor. |
| `member_index` | `0` o `1` | El miembro perdedor. |
| `member_base_sequence` | entero | La primera secuencia de la selección para el miembro 0, la última para el miembro 1. |
| `member_size` | `1` | |
| `operation_kind` | `activity` o `timer` | El tipo del perdedor. |
| `operation_identity` | cadena | El ID de ejecución de actividad o el ID de temporizador del perdedor. |

El Server exige un `SelectionResolved` registrado cuyo ganador sea el otro
miembro, y un perdedor de un tipo que el ganador pueda cancelar: un temporizador
pierde frente a una actividad, un hijo, un grupo de hijos o una espera de
condición, y una actividad pierde frente a un temporizador. En otro caso, el
comando es `409 selection_cancellation_member_mismatch`. Una estructura
incorrecta es `422 invalid_selection_cancellation`. Un perdedor aún abierto se
cancela con `ActivityCancelled` o `TimerCancelled` y, después, se registra
`SelectionOperationCancelled`. Un perdedor que ya se cerró conserva su
resultado, y no se registra nada.

### `complete_update` {#complete_update}

Aplica y completa la actualización aceptada que entrega esta tarea. El Server
registra `UpdateApplied` y `UpdateCompleted` con el resultado. Quien espera con
`wait_for: "completed"` recibe el resultado.

| Campo | Tipo | Obligatorio | Significado |
| --- | --- | --- | --- |
| `update_id` | cadena, hasta 255 caracteres | sí | El `workflow_update_id` de la tarea. |
| `result` | sobre de carga útil o blob sin sobre | sí | El resultado del manejador. Una actualización protegida requiere un resultado protegido (`422 protected_update_result_required`). |

La actualización debe ser la propia de la tarea y seguir `accepted`, aparecer
una sola vez en el lote y no tener por delante ninguna señal anterior sin
aplicar; en otro caso, `409 invalid_commands`. Otros rechazos son `409`:
`update_command_unavailable`, `update_not_pending`,
`update_worker_unavailable` y `update_queued_behind_signal`. Una finalización
rechazada con `update_queued_behind_wake` libera la tarea y no registra nada.
`payload_codec` se rechaza con `422 unsupported_request_field`.

### `fail_update` {#fail_update}

Hace fallar la actualización aceptada que entrega esta tarea. El Server registra
`UpdateCompleted` con los campos del fallo; no hay un evento de fallo aparte.

| Campo | Tipo | Obligatorio | Significado |
| --- | --- | --- | --- |
| `update_id` | cadena | sí | El `workflow_update_id` de la tarea. |
| `message` | cadena | sí | El mensaje del fallo. |
| `exception_class` | cadena, hasta 255 caracteres | no | Por defecto, `RuntimeException`. |
| `exception_type` | cadena, hasta 255 caracteres | no | Un tipo de fallo independiente del lenguaje. |
| `non_retryable` | booleano | no | |

Una estructura incorrecta es `422 invalid_update_failure`. También se aplican
los rechazos `409` de `complete_update`.

### `record_side_effect` {#record_side_effect}

Registra un valor que el código de workflow calculó una vez, para que la
reproducción lo devuelva. El Server registra `SideEffectRecorded` con `result`.

| Campo | Tipo | Obligatorio | Significado |
| --- | --- | --- | --- |
| `result` | sobre de carga útil o blob sin sobre | sí | El valor. |
| `payload_codec` | `avro` | no | |
| `workflow_stream` | objeto | no | Una directiva de [flujo de workflow](./workflow-streams.md) que se confirma junto con el efecto secundario. Requiere el protocolo 1.15. |

Una directiva `workflow_stream` tiene `operation` (`append`, `close` o
`error`), `stream_name`, `command_identity`, `command_ordinal` y, según la
operación, `items` (hasta 100, cada uno con `payload` o `payload_reference`,
`payload_codec`, `idempotency_key`, `item_type` y `content_type`),
`max_pending_items` (de 1 a 10.000), `error_reason` y `retention_seconds`
(de 1 a 2.592.000). Sus rechazos son `422 invalid_workflow_stream_command`,
`429 stream_full`, `409 stream_closed`, `409 stream_errored` y
`404 stream_not_found`.

### `record_version_marker` {#record_version_marker}

Registra una decisión de versionado para un cambio. El Server registra
`VersionMarkerRecorded`.

| Campo | Tipo | Obligatorio | Significado |
| --- | --- | --- | --- |
| `change_id` | cadena no vacía | sí | El cambio. |
| `version` | entero | sí | La versión elegida. |
| `min_supported` | entero | sí | La versión más antigua que admite el código. |
| `max_supported` | entero | sí | La versión más reciente que admite el código. |

Una versión fuera del intervalo de `min_supported` a `max_supported`, o un
mínimo mayor que el máximo, es `409 invalid_commands`. Se rechaza un campo que
pertenece a otro comando. Un marcador de un
[parche escalonado](../features/versioning.md#staged-patches) también puede rechazarse con
`409 staged_workflow_patch_already_recorded`,
`staged_workflow_patch_unready` o `staged_workflow_patch_marker_mismatch`.

### `record_local_activity` {#record_local_activity}

Informa de una actividad local que el worker ejecutó dentro de esta tarea de
workflow, con todos sus intentos. El Server registra todo el ciclo de vida de la
actividad en un solo lote: `ActivityScheduled`, después, para cada intento,
`ActivityStarted`, sus eventos `ActivityHeartbeatRecorded` y, entre intentos,
`ActivityRetryScheduled`, y finalmente `ActivityCompleted`, `ActivityFailed`,
`ActivityTimedOut` o `ActivityCancelled`. Cada uno lleva
`execution_mode: "local"`. No se crea ninguna tarea de actividad.

Requiere el protocolo 1.18 y un registro cuyo `capability_manifest` incluya
`local_activities` con `supported: true`. El campo
`server_capabilities.local_activities` del Server describe la estructura
aceptada y sus límites.

| Campo | Tipo | Obligatorio | Significado |
| --- | --- | --- | --- |
| `activity_type` | cadena | sí | El tipo de actividad. |
| `outcome` | `completed`, `failed`, `timed_out` o `cancelled` | sí | El resultado final. |
| `attempts` | array de 1 a 100 informes de intento | sí desde el protocolo 1.19 | `attempt_number` contiguo desde 1. El resultado del último intento coincide con `outcome`; los anteriores son `failed` o `timed_out`. |
| `arguments` | sobre de carga útil o blob sin sobre | no | La lista de argumentos. |
| `result` | sobre de carga útil o blob sin sobre | con `completed` | El resultado. |
| `message` | cadena | salvo con `completed` | El mensaje del fallo. |
| `exception_type` | cadena, hasta 255 caracteres | no | |
| `non_retryable` | booleano | no, no con `completed` | |
| `timeout_kind` | `start_to_close`, `schedule_to_close` o `heartbeat` | con `timed_out` | |
| `failure_details` | sobre Avro | no, solo con `failed` | Detalles del fallo en línea, registrados en `exception.details`. |
| `retry_policy`, `start_to_close_timeout`, `schedule_to_close_timeout`, `heartbeat_timeout` | como en `schedule_activity` | no | `max_attempts` limita `attempts`; por defecto es 1. |
| `payload_codec` | `avro` | no | |
| `execution_mode` | `local` | no | |
| `cancellation_scope_id` | cadena | no | Requiere el protocolo 1.20. |

Un informe de intento tiene `attempt_number` y `outcome` y, opcionalmente,
`attempt_id`, `duration_ms`, `message`, `exception_type`, `non_retryable`,
`timeout_kind`, `retry_reason` (`failure`, `timeout` o `cold_replay`),
`backoff_seconds` y `heartbeats` (cada uno con `details` y `elapsed_ms`; como
máximo 1000 en total). Desde el protocolo 1.19 se rechaza un miembro desconocido
dentro de un intento, un latido o una política de reintentos. Se rechazan los
campos de grupo paralelo. Una capacidad que falta es
`409 worker_capability_not_supported`.

### `upsert_search_attributes` {#upsert_search_attributes}

Define o elimina atributos de búsqueda indexados de la ejecución. El Server
registra `SearchAttributesUpserted` con el cambio y el resultado `merged`.

| Campo | Tipo | Obligatorio | Significado |
| --- | --- | --- | --- |
| `attributes` | objeto | sí | De clave a valor. Un valor `null` elimina la clave. Las claves empiezan por una letra y contienen letras, dígitos y `_`. |
| `attribute_types` | objeto | no | De clave a `string`, `keyword`, `keyword_list`, `int`, `float`, `bool` o `datetime`. Cada clave también debe estar en `attributes`. Requiere el protocolo 1.16; en otro caso, `409 typed_search_attributes_unavailable`. |

Una ejecución contiene como máximo 100 atributos y 65.536 bytes de ellos. El
registro del worker debe incluir la capacidad `typed_search_attributes`; en otro
caso, `409 workflow_metadata_capability_not_advertised`. Un valor que no
coincide con su tipo es `422 invalid_commands`.

### `upsert_memo` {#upsert_memo}

Define o elimina entradas de memo no indexadas. El Server registra
`MemoUpserted` con el cambio y el memo `merged`. Native Server anuncia el
comando, y `server_capabilities.workflow_memo_updates` con sus límites, solo
donde las actualizaciones de memo están disponibles; en otros casos es `409
workflow_memo_updates_unavailable`.

| Campo | Tipo | Obligatorio | Significado |
| --- | --- | --- | --- |
| `entries` | sobre Avro | sí | Un mapa no vacío de clave a valor. Un valor `null` elimina la clave. Las claves coinciden con `^(?!-?[0-9]+$)[A-Za-z0-9_.:-]{1,64}$`. Se rechaza un blob sin sobre. |

Requiere el protocolo 1.14 y la capacidad de worker `memo_upserts`. Un memo
contiene como máximo 100 claves, 10.240 bytes por valor y 65.536 bytes en total.
Los rechazos son `422 workflow_memo_validation_failed` y
`422 structural_limit_exceeded` con `limit_kind: "memo_size"`.

### `signal_external_workflow` {#signal_external_workflow}

Envía una señal a otro workflow del mismo espacio de nombres. El Server admite
la señal en el destino en la misma transacción, registra
`ExternalSignalRequested` y, después, `ExternalSignalDelivered` o
`ExternalSignalFailed`, y da al emisor un turno para leer el resultado. Consulta
[Enviar una señal a otro workflow](../features/signals.md#signal-another-workflow).

| Campo | Tipo | Obligatorio | Significado |
| --- | --- | --- | --- |
| `workflow_id` | cadena, hasta 191 caracteres | sí | El workflow de destino. |
| `run_id` | cadena, hasta 191 caracteres | no | Una ejecución de destino concreta. |
| `signal_name` | cadena, hasta 191 caracteres | sí | La señal. |
| `arguments` | sobre Avro | sí | La lista de argumentos de la señal. Se rechaza un blob sin sobre. |

Un problema con el destino es un resultado, no un rechazo:
`ExternalSignalFailed` registra `outcome` `rejected`, `target_not_found` o
`target_closed` con un `reason`. Los rechazos de estructura son `422`:
`invalid_signal_external_target`, `invalid_signal_name`,
`invalid_signal_arguments` y, para cualquier otro miembro,
`unsupported_request_field`.

### `request_scope_cancellation` {#request_scope_cancellation}

Cancela un ámbito de cancelación abierto antes en la ejecución. El Server
registra `ScopeCancellationRequested` como paso y `CancellationScopeRequested`
para el ámbito, o `CancellationScopeRequestConflicted`. Cuando la solicitud es
nueva y la ejecución no tiene ninguna tarea de workflow abierta, le sigue una
tarea de workflow con `resume_source_kind: "cancellation_scope_request"`.

| Campo | Tipo | Obligatorio | Significado |
| --- | --- | --- | --- |
| `scope_id` | cadena, hasta 255 caracteres | sí | El ámbito, tomado de la respuesta de la ruta `open`. |
| `reason` | cadena, hasta 1000 caracteres | no | |
| `cleanup_timeout_seconds` | entero, de 1 a 3600 | no | Presupuesto de limpieza. Por defecto, 30. |

Requiere el protocolo 1.20 y una reclamación de un worker cooperativo; en otro
caso, `409 cancellation_scope_membership_unavailable` con `unavailable`
indicando lo que falta. `root` es `409 root_scope_requires_run_cancellation`;
cancela la ejecución en su lugar. Un ámbito no abierto antes de este lote es
`409 operation_scope_not_recorded`. Cualquier otro miembro es
`422 invalid_scope_cancellation_request`.

### `start_service_operation` {#start_service_operation}

Llama a una [operación de servicio](./service-operations.md). El Server admite
la llamada en la misma finalización y registra `ServiceCallStarted`, o
`ServiceCallFailed` cuando la frontera, el destino o el manejador la rechazan.
Cuando la llamada se cierra, la ejecución que llama registra
`ServiceCallCompleted`, `ServiceCallFailed` o `ServiceCallCancelled` en la misma
secuencia.

| Campo | Tipo | Obligatorio | Significado |
| --- | --- | --- | --- |
| `endpoint_name`, `service_name`, `operation_name` | cadena, hasta 191 caracteres | sí | La operación. |
| `request_payload` | sobre de carga útil o blob sin sobre | sí | La solicitud. |
| `namespace` | cadena | no | El espacio de nombres de destino. |
| `caller_namespace` | cadena | no | Debe ser el espacio de nombres de la ejecución. |
| `service_call_id`, `idempotency_key`, `business_key`, `request_payload_reference` | cadena, hasta 191 caracteres | no | |
| `target_workflow_instance_id`, `target_workflow_run_id` | cadena, hasta 191 caracteres | no | Una ejecución de destino concreta. |
| `connection`, `queue` | cadena | no | |
| `duplicate_start_policy` | `reject_duplicate` o `return_existing_active` | no | |
| `mode_override` | `sync` o `async` | no | |
| `wait_for` | `accepted` o `completed` | no | |
| `wait_timeout_seconds` | entero, de 0 a 60 | no | |
| `labels`, `memo`, `search_attributes`, `metadata` | objeto | no | |

Se rechazan `principal_subject`, `principal_method`, `principal_roles`,
`principal_tenant` y `principal_claims`; el Server registra el worker
autenticado. Una llamada sin worker autenticado, o entre tenants distintos, es
`403 service_operation_forbidden`.

### `complete_workflow` {#complete_workflow}

Completa la ejecución. El Server registra `WorkflowCompleted` con el resultado
como `output`, cancela las actividades y temporizadores abiertos de la
ejecución, cierra las actualizaciones pendientes y aplica las
[políticas de cierre del padre](../features/cancel-and-terminate.md) a sus hijos.

| Campo | Tipo | Obligatorio | Significado |
| --- | --- | --- | --- |
| `result` | sobre de carga útil o blob sin sobre | sí | El resultado del workflow. |

`payload_codec` se rechaza con `422 unsupported_request_field`; el códec siempre
es `avro`. Si una señal que recibió la ejecución no ha tenido su turno de
entrega, el Server aplaza el cierre: no registra nada terminal, mantiene abierta
la ejecución y crea una tarea de entrega. Consulta
[Tipos de comando](./worker-protocol.md#command-types). Una ejecución con una
solicitud de cancelación se cierra como cancelada en su lugar.

### `fail_workflow` {#fail_workflow}

Hace fallar la ejecución. El Server registra `WorkflowFailed`. Una ejecución con
una solicitud de cancelación se cierra como cancelada, y una ejecución en
[limpieza por timeout](../features/cancel-and-terminate.md) se cierra como vencida. Una señal sin
entregar no aplaza este cierre.

| Campo | Tipo | Obligatorio | Significado |
| --- | --- | --- | --- |
| `message` | cadena | sí, salvo que se defina `exception.message` | El mensaje del fallo. |
| `exception_class` | cadena, hasta 255 caracteres | no | Por defecto, `RuntimeException`. |
| `exception_type` | cadena | no | Un tipo de fallo independiente del lenguaje. |
| `non_retryable` | booleano | no | |
| `exception` | objeto | no | Un fallo estructurado: `class`, `type`, `message` y otros miembros. |
| `failed_step_sequence` | entero ≥ 1 | con `failed_activity_execution_id` | El paso de actividad cuyo fallo no capturado hizo fallar la ejecución. |
| `failed_activity_execution_id` | cadena | con `failed_step_sequence` | |
| `failure` | objeto | no | `{"interruption": "timeout_cleanup"}` termina la limpieza por timeout de una ejecución. |

Los rechazos son `422 invalid_workflow_failure`,
`422 invalid_activity_failure_identity`,
`422 invalid_workflow_failure_interruption`,
`409 timeout_cleanup_interruption_not_active` y
`409 timeout_cleanup_not_supported`.

### `continue_as_new` {#continue_as_new}

Cierra la ejecución e inicia la siguiente ejecución del mismo ID de workflow. El
Server registra `WorkflowContinuedAsNew` en la ejecución que se cierra y
`WorkflowStarted` en la siguiente, y traslada el memo, los atributos de
búsqueda, los vínculos con hijos y las señales sin aplicar enviadas al ID de
workflow. Consulta [Continue-As-New](../features/continue-as-new.md).

| Campo | Tipo | Obligatorio | Significado |
| --- | --- | --- | --- |
| `arguments` | sobre de carga útil o blob sin sobre | no | Los argumentos de la siguiente ejecución. Si falta o es `null`, se conservan los de la ejecución actual. |
| `workflow_type` | cadena, hasta 255 caracteres | no | Por defecto, el tipo de la ejecución. |
| `queue` | cadena, hasta 255 caracteres | no | Por defecto, la cola de la ejecución. |
| `target_build` | `inherited` o `promoted` | no | Requiere el protocolo 1.21 y un registro que declare `continue_as_new_target_build`. |

Una señal sin entregar aplaza este cierre igual que en `complete_workflow`. Los
rechazos son `422 invalid_target_build`, `422 unsupported_target_build`,
`409 promoted_build_unavailable` (reintentable),
`409 continue_as_new_run_not_current` y `409 run_sequence_exhausted`.
`payload_codec` se rechaza con `422 unsupported_request_field`.

## Grupos paralelos {#parallel-groups}

Un grupo paralelo es un conjunto de comandos hoja que el código de workflow
espera juntos, como `all()` sobre actividades. `schedule_activity`,
`start_timer`, `start_child_workflow` y `open_condition_wait` pueden ser
miembros de un grupo. Estos campos describen la pertenencia. Cada uno va plano
en el comando, y `parallel_group_path` los repite como marcos, del más externo
al más interno:

| Campo | Tipo | Significado |
| --- | --- | --- |
| `parallel_group_id` | cadena | `<prefix>:<base>:<size>`, descrito abajo. |
| `parallel_group_kind` | `activity`, `timer`, `child`, `condition` o `mixed` | El tipo de los miembros, o `mixed`. |
| `parallel_group_mode` | `all` o `select` | Por defecto, `all`. |
| `parallel_group_base_sequence` | entero ≥ 1 | La secuencia de paso del primer miembro del grupo. |
| `parallel_group_size` | entero, de 1 a 1000 | El número de miembros. |
| `parallel_group_index` | entero, de 0 a size − 1 | La posición de este miembro. |
| `parallel_group_policy` | `propagate`, `cancel_remaining` o `settle` | Política de fallo opcional de un grupo `all`. |
| `parallel_group_path` | array de marcos | Todos los grupos que lo contienen, del más externo al más interno. Cada marco tiene los campos anteriores. |

El prefijo del ID se deduce del modo y del tipo: `select-calls` para una
selección, `parallel-activities` para actividades, `parallel-children` para
hijos, `parallel-timers` para temporizadores y `parallel-calls` para `mixed` y
`condition`. Por ejemplo, tres actividades en las secuencias 4 a 6 son
`parallel-activities:4:3` con índices de 0 a 2.

El Server rechaza un grupo con `422 validation_failed` salvo que:

- un comando con cualquier campo de grupo tenga los campos planos completos y un
  `parallel_group_path` no vacío;
- cada marco esté completo y sea válido, y el marco más interno sea igual a los
  campos planos, política incluida;
- `parallel_group_base_sequence + parallel_group_index` sea la propia secuencia
  de paso del miembro en cada marco, y un marco anidado quede dentro de su
  padre;
- todos los miembros de un grupo nuevo estén en la misma finalización. Una
  espera de condición reabierta con un ID de ocurrencia es la única excepción.

Un miembro en una secuencia incorrecta es `409 parallel_sequence_mismatch`. Los
demás problemas de estructura son `422 development_parallel_group_unqualified`.
Se rechazan los campos de grupo en cualquier otro comando.

Cada evento de miembro registra los campos planos y la ruta. Un grupo `all` da a
la ejecución su siguiente tarea de workflow cuando se han cerrado todos los
miembros, o cuando un miembro falla con `propagate`. Con `cancel_remaining`, el
primer fallo cancela los hermanos abiertos (`ActivityCancelled`,
`TimerCancelled`, `ConditionWaitCancelled`, `ChildCancellationRequested`). Con
`settle`, el grupo espera a todos los miembros sea cual sea su resultado.
Combinar `cancel_remaining` con
`cancellation_policy: "wait_cancellation_completed"` es
`422 parallel_group_wait_cancellation_unqualified`.

Una política requiere la capacidad `parallel_group_policies` del Server, que
enumera las políticas que ejecuta, y un registro de worker con la capacidad
plana `parallel_group_policies` y la entrada de manifiesto
`{"supported": true, "version": 1, "policies": [...]}`. Una política que una de
las dos partes no admite es `409 parallel_group_policy_not_supported` con
`unsupported_by` definido como `server` o `worker`.

## Selecciones {#selections}

Una selección es un grupo en modo `select` con exactamente dos miembros: el
código de workflow toma el que se resuelva primero. Su ID es
`select-calls:<base>:2`. Cada miembro lleva además:

| Campo | Tipo | Significado |
| --- | --- | --- |
| `selection_member_key` | cadena no vacía o entero ≥ 0 | La clave del miembro. Las dos claves son distintas. |
| `selection_member_index` | `0` o `1` | La posición del miembro. |
| `selection_member_base_sequence` | entero | La primera secuencia de paso del miembro, dentro de la selección. |
| `selection_member_size` | entero ≥ 1 | El número de pasos del miembro: 1, o el tamaño de un grupo de hijos. |
| `selection_member_kind` | `activity`, `child`, `timer`, `signal`, `condition` o `group` | El tipo del miembro. |

Un miembro que es un solo comando tiene `selection_member_size: 1`, un tipo que
coincide con el comando y una ruta con un marco igual a sus campos planos. Un
miembro `group` es un grupo `all` de hijos dentro de la selección: sus campos
planos describen el grupo de hijos interno, sin `selection_member_*`, y su ruta
tiene el marco de la selección y el marco del grupo de hijos. El
`parallel_group_kind` de la selección es `mixed`, o `signal` cuando ambos
miembros son esperas de señal. Una selección no lleva `parallel_group_policy`.

El Server anuncia los pares de miembros que acepta en
`server_capabilities.selection_member_pairs`, una lista de listas de dos
elementos. Native Server acepta actividad y temporizador, hijo y señal, hijo y
condición, grupo y señal, grupo y condición, señal y señal, hijo y temporizador,
grupo y temporizador, y temporizador y condición, en cualquier orden. Ambos
miembros llegan en la misma finalización, primero el miembro 0, y una
finalización contiene como máximo una selección nueva. Los temporizadores y las
esperas de una selección necesitan un tiempo de espera de al menos 1 segundo.
Las demás estructuras son `422 development_selection_shape_unqualified`, y un
miembro en una secuencia incorrecta es `409 selection_sequence_mismatch`. Una
ejecución con una solicitud de cancelación rechaza grupos y selecciones nuevos.

Cuando un miembro se cierra primero, el Server registra `SelectionResolved` con
los `member_key`, `member_index`, `operation_kind`, `operation_identity` y
`outcome` del ganador y los `resolution_event_id` y `resolution_event_type` del
evento que lo decidió, y da a la ejecución su siguiente tarea de workflow.
Cuando un hijo o un temporizador se cierra mientras un miembro de condición
ordenado por recepción sigue abierto, registra en su lugar
`SelectionCandidateReady`, y el worker decide con
[`resolve_condition_wait`](#resolve_condition_wait). Cancela al perdedor con
[`cancel_selection_operation`](#cancel_selection_operation).

`selection_handle` en la finalización informa del estado de espera de un
miembro que es un hijo o un grupo de hijos. Tiene exactamente
`selection_group_id`, `operation_identity`, `member_base_sequence`,
`member_size`, `await_position` y `status` (`waiting` o `resumed`), y el Server
registra `ChildWorkflowAwaited` con él. Un handle malformado, un handle
`waiting` junto con un comando terminal, o un handle `resumed` sin su registro
`waiting` es `422 invalid_child_selection_await`.

## Pertenencia a un ámbito de cancelación {#cancellation-scope-membership}

`cancellation_scope_id` coloca un `schedule_activity`, `start_timer`,
`start_child_workflow`, `open_signal_wait` u `open_condition_wait` en un ámbito
de cancelación que la ejecución abrió antes. Sin él, la operación pertenece al
ámbito raíz de la ejecución. Requiere el protocolo 1.20 y un backend de ámbitos
instalado; el Server anuncia `server_capabilities.cancellation_scopes`.

Los rechazos son `409` con `recorded: false` y `reason`
`cancellation_scope_membership_unavailable` (con `unavailable` indicando el
protocolo o la capacidad que falta), `invalid_cancellation_scope_command` (el
campo en cualquier otro comando), `operation_scope_not_recorded`,
`operation_scope_cancellation_prepared` u
`operation_cancellation_delivery_reserved`. Un temporizador de limpieza
protegido cuyo `cancellation_cleanup` no coincide con la solicitud y la entrega
registradas es `409 cancellation_scope_cleanup_authority_mismatch`.

El ID del ámbito se registra en los eventos del miembro: `ActivityScheduled`,
`TimerScheduled`, `ChildWorkflowScheduled`, `ChildRunStarted`,
`SignalWaitOpened` y `ConditionWaitOpened`.

### Rutas de ámbitos de cancelación {#cancellation-scope-routes}

Los ámbitos se abren, y su cancelación se entrega, mediante cuatro rutas bajo
`POST /api/worker/workflow-tasks/{task_id}/cancellation-scopes/`, cada una con
el `lease_owner`, el `workflow_task_attempt` y el `registration_token` de la
tarea. Requieren el protocolo 1.20; en otro caso,
`409 cancellation_scope_requires_protocol_1_20`.

| Ruta | Cuerpo | Registra |
| --- | --- | --- |
| `open` | `sequence` (la siguiente secuencia de paso) y, opcionalmente, `parent_scope_id` (por defecto `root`) y `shield_parent` (booleano) | `CancellationScopeOpened`. La respuesta lleva el nuevo `scope_id`. Repetir la solicitud devuelve el ámbito registrado. |
| `prepare` | `scope_id`, `request_id`, `sequence`, `call_kind` (`activity`, `local_activity`, `timer`, `condition`, `signal`, `child`, `parallel` o `selection_handle`) y, opcionalmente, `sequence_span` (por defecto 1), `operation_sequence` y `operation_sequence_span` | `CancellationScopeDeliveryPrepared`, con los miembros del ámbito. |
| `deliver` | Los mismos campos que `prepare` | `CancellationScopeDelivered` y las cancelaciones de los miembros: `ActivityCancelled`, `TimerCancelled`, `SignalWaitCancelled`, `ConditionWaitCancelled`, `ChildCancellationRequested`. Sin una preparación se rechaza con `cancellation_scope_delivery_not_prepared`. |
| `checkpoint` | Un cuerpo de finalización más `checkpoint_id` (hasta 255 caracteres) y `start_sequence` | Aplica los comandos con la misma reclamación, sin terminarla. Se rechazan las esperas, los comandos terminales, `record_local_activity`, `cancel_selection_operation`, `request_scope_cancellation`, `signal_external_workflow`, `start_service_operation` y `start_child_workflow` con `await: "started"`. |

Una entrega que espera a que una actividad confirme su detención responde con
`cancellation_scope_activity_stop_not_acknowledged` hasta que el worker de la
actividad llama a `POST /api/worker/activity-tasks/{task_id}/acknowledge-cancellation`
o informa de su resultado.

## Páginas relacionadas {#related-pages}

- [Protocolo de workers](./worker-protocol.md): sondeo, leases, finalización y
  el contexto de reanudación de cada tarea.
- [Referencia de eventos de historial](./history-events.md): todos los tipos de
  evento y su carga útil.
- [OpenAPI del protocolo de workers](/platform-protocol-specs/worker-protocol-api.openapi.yaml):
  los esquemas legibles por máquina de solicitudes y respuestas.
