---
sidebar_position: 5
title: Protocolo de workers
description: Implementa el protocolo versionado del plano de workers para sondeo, leases, reproducción de historial, latidos, finalización y resultados de tareas externas.
tags:
  - worker-protocol
  - external-workers
  - polyglot
keywords:
  - protocolo de workers
  - sondeo de workers externos
  - puente de tareas de workflow
---

# Protocolo de workers {#worker-protocol}

Durable Workflow ofrece un protocolo versionado de workers mediante dos contratos puente. Definen el conjunto completo de operaciones que los workers externos, incluido el servidor independiente de Durable Workflow, utilizan para sondear, reclamar, ejecutar y completar tareas de workflow y actividad.

## Versión del protocolo {#protocol-version}

La versión actual anunciada por el servidor es **1.20**. El protocolo utiliza una numeración de estilo semver:

- La versión **principal** aumenta ante cambios incompatibles (nuevos campos obligatorios, operaciones eliminadas o semántica de paginación modificada).
- La versión **menor** aumenta con cambios aditivos (nuevos campos opcionales o tipos de comando no terminales).

Los workers pueden utilizar una versión menor anterior dentro de la misma principal. Un servidor que anuncia `1.N` acepta `X-Durable-Workflow-Protocol-Version: 1.M` si `M <= N` y devuelve su `1.N` anunciado en la respuesta. Por tanto, el servidor predeterminado `1.20` acepta solicitudes de `1.0` a `1.20`. Descubre la versión menor necesaria de cada SDK y su perfil opcional de capacidades antes de desplegar. Se rechazan cabeceras ausentes o malformadas, versiones principales distintas y versiones menores del worker superiores a la del servidor.

PHP SDK 2.3.2, Python SDK 2.5.7 y Rust SDK 3.5.0 utilizan `1.20` por defecto. También permiten seleccionar explícitamente `1.19` para un Server anterior compatible. Las capacidades opcionales, incluida la cancelación cooperativa, requieren habilitación explícita. Elegir una versión de protocolo no las habilita. La página de cada [SDK](/docs/capabilities/) muestra cómo activarlas.

Puedes recuperar la descripción completa mediante programación:

```php
use Workflow\V2\Support\WorkerProtocolVersion;

$summary = WorkerProtocolVersion::describe();
// Returns version, verb lists, command types, and pagination defaults.
```

## Descubrimiento de capacidades {#capability-discovery}

El servidor independiente publica capacidades del protocolo de workers en `GET /api/cluster/info`, como dos objetos:

- `worker_protocol.server_capabilities` es el conjunto completo: cada capacidad que un worker puede usar o negociar en este servidor. Léalo antes de registrar el worker, para decidir qué ofrecer.
- `worker_protocol.answer_capabilities` es el objeto que las respuestas del plano de workers devuelven como `server_capabilities`, incluidos sondeos, latidos, finalizaciones y fallos, y la respuesta de un sondeo acompañante. Es el mismo para todos los workers, sea cual sea la versión de protocolo que envíe el worker. `worker_protocol.answer_capabilities_digest` es su digest.

Una respuesta de registro contiene lo que negoció ese registro, así que puede diferir de ambos objetos. Por ejemplo, los turnos de tareas de workflow solo aparecen ahí para un worker que se registró para ellos con el protocolo 1.24.

Un worker puede dejar de recibir ese objeto en cada respuesta. Envía `X-Durable-Workflow-Server-Capabilities-Digest` en las solicitudes del plano de workers, con el digest de las capacidades que tiene, o `none` mientras no tenga ninguna. Cada copia que el worker ya tiene vuelve entonces como la cadena del digest: `sha256:` y 64 dígitos hexadecimales en minúsculas. Las capacidades que cambiaron vuelven completas, con un miembro `digest`. Una solicitud sin la cabecera recibe el objeto completo. Un sondeo vacío baja de unos 19 KB a menos de 200 bytes. Un worker que recibe una cadena de digest que no puede resolver conserva la respuesta y usa en su lugar `worker_protocol.answer_capabilities` de `GET /api/cluster/info`. Los servidores anteriores a 3.72.0 no envían ese miembro; con ellos, use `worker_protocol.server_capabilities`. Las reglas, incluida la forma de resolver un digest cuando las solicitudes se solapan, están en `x-durable-workflow-server-capabilities-digest` del [OpenAPI del protocolo de workers](/platform-protocol-specs/worker-protocol-api.openapi.yaml).

Lee estos campos antes de enviar campos opcionales de comandos:

- `supported_workflow_task_commands`: tipos de comando aceptados al completar tareas de workflow.
- `poll_status`: estado legible por máquinas incluso sin tarea asignada, que distingue `leased`, `empty`, `throttled` y `unavailable` sin inferir el estado de `task: null`.
- `activity_retry_policy` y `activity_timeouts`: opciones de reintento y tiempos de espera de comandos de actividad.
- `worker_session_verbs` y `worker_sessions`: operaciones de sesión, campos de comando de actividad, renovación, detección de fallos y estados terminales. La estructura del runtime de sesiones está especificada en [`worker-sessions-runtime.schema.json`](/platform-protocol-specs/worker-sessions-runtime.schema.json).
- `child_workflow_retry_policy` y `child_workflow_timeouts`: opciones de reintento y tiempos de espera de workflows hijos.
- `parent_close_policy`: políticas de cierre del padre para hijos.
- `query_tasks`: consultas de workflow enrutadas por el servidor a runtimes externos.
- `non_retryable_failures`: metadatos de fallos de workflow y actividad.

Antes de sondear, cada worker debe registrar espacio de nombres, cola, runtime, claves de tipos y capacidad local con `POST /api/worker/register`. La referencia de [Espacios de nombres, autenticación y registro de workers](/docs/polyglot/namespace-auth-workers) fija esa carga y el contrato de autenticación por rol. Para el descubrimiento de tareas listas y asignación de leases subyacente, consulta [Cómo llega una tarea a un worker](/docs/polyglot/task-queue-admission#task-matching). Para ejecutar varias actividades en el mismo worker, consulta [Sesiones de worker](/docs/features/worker-sessions/).

`runtime` es el nombre del SDK en el que se basa el worker: `go`, `php`, `python`, `rust` o `typescript`. Native Server 3.74.0 y versiones posteriores también aceptan `other`, para un worker escrito sin SDK. Cualquier worker puede añadir `runtime_detail`, un texto libre de 128 caracteres como máximo:

```json
{"runtime": "other", "runtime_detail": "bash 5.2, curl, jq 1.7"}
```

Las listas de workers, los detalles de las colas de tareas y Waterline muestran el texto junto al runtime. El servidor no lo interpreta y rechaza los caracteres de control, de ancho cero y de formato bidireccional. Lo escribió un worker, así que escápalo dondequiera que lo muestres. `GET /api/cluster/info` enumera los nombres aceptados en `worker_protocol.worker_runtimes`. Un servidor que no envía ese campo rechaza `other` con `422`.

## Semántica de ejecución {#execution-semantics}

El transporte de workers es coordinación distribuida al menos una vez, no entrega exactamente una vez:

- la reproducción de tareas reconstruye el estado desde historial confirmado; no es un reintento del workflow completo
- cuando vence la lease de una tarea de actividad, el intento queda consumido, y el servidor programa otro solo si la [política de reintentos](../defining-workflows/activities.md#options) lo permite
- los informes tardíos de finalización o fallo pueden rechazarse como obsoletos porque su intento ya está cerrado

Utiliza `activity_execution_id` como clave remota predeterminada de idempotencia al comunicar con otro sistema desde un worker o transportador. Utiliza `activity_attempt_id` solo si el sistema posterior debe distinguir intentos separados de la misma ejecución lógica de actividad.

Consulta [Garantías de ejecución e idempotencia](/docs/constraints/execution-guarantees) para el contrato autoritativo de reproducción, reintentos, vencimiento de leases, nueva entrega e historial duradero exactamente una vez.

## Puente de tareas de workflow {#workflow-task-bridge}

`WorkflowTaskBridge` define cómo interactúa un worker externo con tareas duraderas:

| Operación | Descripción |
|------|-------------|
| `poll` | Encontrar tareas listas coincidentes con cola y compatibilidad |
| `claim` / `claimStatus` | Reclamar una tarea concreta y obtener su lease, que termina en el `lease_expires_at` de la respuesta salvo que `heartbeat` lo amplíe |
| `historyPayload` | Recuperar el historial completo de reproducción de una tarea reclamada |
| `historyPayloadPaginated` | Recuperar historial paginado para workflows grandes |
| `execute` | Reclamar y ejecutar en el proceso mediante el ejecutor del paquete |
| `complete` | Enviar comandos de un worker externo para completar una tarea |
| `fail` | Registrar un fallo de tarea desde un worker externo |
| `heartbeat` | Ampliar la lease de una tarea reclamada |

### Historial paginado {#paginated-history}

Para historiales grandes, utiliza `historyPayloadPaginated` para recuperar páginas:

```php
use Workflow\V2\Contracts\WorkflowTaskBridge;

$bridge = app(WorkflowTaskBridge::class);

$afterSequence = 0;
$allEvents = [];

do {
    $page = $bridge->historyPayloadPaginated($taskId, $afterSequence, 500);
    $allEvents = array_merge($allEvents, $page['history_events']);
    $afterSequence = $page['next_after_sequence'] ?? $afterSequence;
} while ($page['has_more']);
```

El tamaño predeterminado es 500 eventos (coincide con `WorkerProtocolVersion::DEFAULT_HISTORY_PAGE_SIZE` y `default_history_page_size` publicado por el servidor); el máximo es 1000. El servidor puede anunciar otro valor predeterminado efectivo en el manifiesto, así que prefiere la capacidad publicada a fijar cualquiera de esos números. La respuesta incluye `has_more` y `next_after_sequence` para paginar por cursor.

El historial de un worker puede mostrar un evento de forma distinta al historial propio de la ejecución. Cuando el historial que lee un worker incluye la aplicación de una señal, el evento `SignalReceived` de esa señal lleva un miembro más en el payload, `workflow_sequence`. Contiene la secuencia del evento `SignalApplied` o `ConditionWaitSatisfied` que aplicó la señal. El evento almacenado nunca cambia, y la ruta del historial de la ejecución y la exportación del historial lo muestran sin el miembro. Una vez presente, el miembro nunca cambia. Un worker que compara un `SignalReceived` en caché con una página nueva debe tratar ambas formas como el mismo evento. La regla es `x-durable-workflow-signal-received-late-sequence` en el [OpenAPI del protocolo de workers](/platform-protocol-specs/worker-protocol-api.openapi.yaml).

En Native Server, una página del historial puede terminar con eventos registrados después de reclamar la tarea, más allá del `last_history_sequence` que llegó con ella. La página lleva entonces el nuevo `last_history_sequence` de la ejecución. Un worker puede usar esos eventos, y el servidor acepta los comandos que se derivan de ellos. Lee páginas hasta que `next_history_page_token` sea `null` y comprueba que no falte ninguna secuencia.

La siguiente tarea de la ejecución puede anunciar entonces un resultado que el worker ya ha usado. Si esa tarea no aporta nada nuevo, termínala con [`WorkflowTaskWaitingForHistory`](#completion-heartbeat-and-fail-requests). Solo un worker que se registró para `workflow_task_turns` recibe páginas que terminan donde terminaba el historial al reclamar la tarea.

### Compresión del historial {#history-compression}

Para historiales muy grandes, el puente o servidor puede comprimir eventos y reducir la transferencia. Es opcional: quien llama debe solicitarla con un parámetro de estilo `Accept-Encoding`.

Cuando el número de eventos supera el umbral de compresión (50 eventos), el puente puede devolver:

- `history_events`: `[]` (array vacío que indica que los eventos están en la clave comprimida)
- `history_events_compressed`: carga comprimida codificada en base64
- `history_events_encoding`: algoritmo utilizado (`gzip` o `deflate`)

Quien llama decodifica base64, descomprime con el algoritmo indicado y decodifica JSON para recuperar el array original `history_events`.

```php
use Workflow\V2\Support\HistoryPayloadCompression;

// Compress a history payload for transfer (bridge/server side).
$compressed = HistoryPayloadCompression::compress($payload, 'gzip');

// Decompress on the worker side.
$original = HistoryPayloadCompression::decompress($compressed);
```

Si no se solicita compresión o el número de eventos queda bajo el umbral, se devuelve el array normal `history_events` sin comprimir.

### Semántica de sondeo largo {#long-poll-semantics}

Ambas operaciones `poll` admiten sondeo largo opcional. Con `timeout_seconds`, el puente o servidor mantiene la conexión hasta esa duración esperando una tarea coincidente lista, en lugar de devolver un resultado vacío inmediatamente.

| Parámetro | Predeterminado | Mínimo | Máximo |
|-----------|---------|-----|-----|
| `timeout_seconds` | 30 | 1 | 60 |

Native Server acepta `timeout_seconds` de 0 a 60. `0` responde de inmediato. Sin el parámetro espera `DW_WORKER_POLL_TIMEOUT` segundos, 30 por defecto.

Comportamiento:

- Si una tarea queda lista durante la espera, se devuelve inmediatamente.
- Si vence sin tarea, se conserva el sobre normal con `task: null` y `poll_status: "empty"`.
- El cliente debe reintentar inmediatamente tras un sondeo largo vacío salvo que se esté apagando.
- Los tiempos de espera HTTP del transporte deben superar 60 segundos para evitar desconexiones prematuras.

Todas las respuestas de sondeo incluyen `poll_status`:

| Valor | Significado |
|------|---------|
| `leased` | El servidor concedió una lease de tarea a este worker. |
| `empty` | No hubo tarea coincidente lista antes de terminar el sondeo corto o la espera larga. |
| `throttled` | Los límites de admisión impidieron conceder trabajo aunque pueda haber tareas listas. |
| `unavailable` | La cola o ruta de asignación no estaba disponible temporalmente; el worker debe tratarlo como fallo transitorio de infraestructura. |

Decide según `poll_status` antes de suponer que un sondeo vacío significa capacidad ociosa. `task: null` con `poll_status: "throttled"` es contrapresión, no ausencia de trabajo.

```php
use Workflow\V2\Support\WorkerProtocolVersion;

$semantics = WorkerProtocolVersion::longPollSemantics();
// ['default_timeout_seconds' => 30, 'min_timeout_seconds' => 1, 'max_timeout_seconds' => 60]

// Clamp a caller-supplied timeout to the valid range.
$clamped = WorkerProtocolVersion::clampLongPollTimeout($userTimeout);
```

### Estado de respuesta al sondeo {#poll-response-status}

El servidor conserva un contrato común para sondeo de workflow, actividad y consulta:

- `task`: carga de la tarea con lease, o `null` si no se asignó trabajo.
- `poll_status`: resultado legible por máquinas del intento de sondeo.
- `protocol_version` y `server_capabilities`: campos devueltos del manifiesto de workers.

Los workers deben decidir según `poll_status` antes de hacer suposiciones de ruta sobre `task`:

| `poll_status` | Estado HTTP habitual | Significado |
| --- | --- | --- |
| `leased` | `200` | Se asignó trabajo mediante lease y `task` contiene la carga. |
| `empty` | `200` | No hubo tarea coincidente lista antes de devolver el sondeo. |
| `throttled` | `200` | La admisión de cola impidió una nueva lease en este intento. |
| `unavailable` | `503` o `200` | No se pudo coordinar la cola con seguridad y se devuelve indisponibilidad tipada. |
| `draining` | `409` | La cohorte por build id está drenando; se rechaza trabajo nuevo con `reason: "worker_draining"`. |
| `stale_worker_registration` | `200` | El registro del worker fue reemplazado, o el worker estuvo demasiado tiempo sin dar señales. Consulta [Heartbeats del worker](#worker-heartbeats). |

### Solicitudes de finalización, latido y fallo {#completion-heartbeat-and-fail-requests}

Los endpoints `complete`, `heartbeat` y `fail` exigen que el worker repita dos campos de identidad de lease del sondeo o reclamación:

| Campo | Tipo | Descripción |
|------|------|-------------|
| `lease_owner` | string | Identidad del worker titular de la lease. Debe coincidir con `lease_owner` de `poll` o `claim`. |
| `workflow_task_attempt` | integer ≥ 1 | Número de intento de la tarea con lease. Debe coincidir con `workflow_task_attempt` de `poll` o `claim`. |

Se rechazan intentos obsoletos o titulares incorrectos antes de aplicar comandos, para impedir que un worker cuya lease venció confirme comandos de reproducción sobre una tarea reclamada de nuevo.

Un `complete` de tarea de workflow debe llevar al menos un comando; un array `commands` vacío se rechaza con `422`. Cuando una tarea no tiene nada nuevo que registrar, como el turno de entrega de una señal cuyo manejador no programa nada o un turno cuyas esperas abiertas siguen todas pendientes, termínala con `fail` y `failure.type: "WorkflowTaskWaitingForHistory"`:

```json
{
  "lease_owner": "py-worker-1",
  "workflow_task_attempt": 1,
  "registration_token": "<registration-token>",
  "failure": {
    "message": "No new commands",
    "type": "WorkflowTaskWaitingForHistory"
  }
}
```

Native Server responde con `outcome: "waiting_for_history"`, registra la entrega que llevaba la tarea (en un turno de entrega de señal, `SignalApplied`) y no reintenta la tarea. La ejecución espera su siguiente activación duradera. Cualquier otro tipo de fallo reintenta la tarea de workflow con el siguiente `workflow_task_attempt`.

Endpoints y cuerpos:

- `POST /api/worker/workflow-tasks/{task_id}/complete`: requiere `lease_owner`, `workflow_task_attempt` y un array no vacío `commands`. Consulta [Tipos de comando](#command-types) para sus estructuras.
- `POST /api/worker/workflow-tasks/{task_id}/heartbeat`: requiere `lease_owner` y `workflow_task_attempt`. Devuelve el vencimiento renovado y el estado actual de ejecución.
- `POST /api/worker/workflow-tasks/{task_id}/fail`: requiere `lease_owner`, `workflow_task_attempt` y `failure` con `message` obligatorio y `type` y `stack_trace` opcionales.

Ejemplo de finalización:

```json
{
  "lease_owner": "py-worker-1",
  "workflow_task_attempt": 1,
  "commands": [
    { "type": "complete_workflow" }
  ]
}
```

Ejemplo de latido:

```json
{
  "lease_owner": "py-worker-1",
  "workflow_task_attempt": 1
}
```

Ejemplo de fallo:

```json
{
  "lease_owner": "py-worker-1",
  "workflow_task_attempt": 1,
  "failure": {
    "message": "Replay mismatch at event 7",
    "type": "DeterminismFailed"
  }
}
```

### Token de registro del lease {#lease-registration-token}

El propietario del lease y el número de intento son visibles para otros workers, así que no prueban qué registro tiene un lease. El registro del worker devuelve un `registration_token`, y la respuesta de registro anuncia `server_capabilities.lease_registration_token` con `field: "registration_token"`. Envíe ese token como `registration_token` en estas solicitudes:

- cada solicitud de lease: finalizaciones, fallos y heartbeats de tareas de workflow, de actividad, de consulta y de validación de actualizaciones;
- la renovación del lease y los informes de cancelación y de ámbito de cancelación;
- el historial de tareas de workflow y de continuación;
- el heartbeat de la flota (`POST /api/worker/heartbeat`);
- la creación, el heartbeat y el cierre de sesiones de worker.

Desde Native Server 3.50.0, todos los workers deben enviarlo de forma predeterminada (`DW_WORKER_LEASE_CREDENTIAL=required`). Un token ausente u obsoleto se rechaza con `409 lease_credential_mismatch` (sesiones de worker: `409 stale_worker_registration`) y no cambia nada. Un worker que tiene un token se da de baja mediante `POST /api/worker/registrations/{worker_id}/deregister`. Registrarse de nuevo rota el token. Un `worker_id` pertenece a un solo proceso en ejecución: nunca lo comparta entre dos procesos activos.

Cuando un worker se registra de nuevo:

- Sus tareas de workflow vuelven a la cola de inmediato.
- Una actividad en curso conserva su lease. Hasta que el lease termine, el worker puede informar de la actividad y renovarla con el token que la reclamó o con el nuevo. Si el lease termina sin resultado, decide la [política de reintentos](../defining-workflows/activities.md#options).

:::note Server 3.74.0 y anteriores

Registrarse de nuevo también devuelve a la cola las actividades en curso. Se ejecutan entonces otra vez, diga lo que diga su política de reintentos.

:::

Los SDK oficiales envían el token desde Go v0.32.0, PHP 3.49.0, Python 2.42.0 y Rust 5.11.0. Actualice los workers antes que el servidor. `DW_WORKER_LEASE_CREDENTIAL=declared` es un ajuste temporal de reversión que exige el token solo a los workers que declaran la capacidad `lease_registration_token`.

Use Native Server 3.50.1 o posterior con workers de Rust en namespaces con nombre, y Rust SDK 5.11.1 o posterior para actividades con tiempo de espera de heartbeat. Ambas versiones corrigen la entrega provisional de actividades a los workers que envían el token.

### Heartbeats del worker {#worker-heartbeats}

Un worker mantiene activo su registro con `POST /api/worker/heartbeat`:

```json
{
  "worker_id": "py-worker-1",
  "registration_token": "<registration-token>",
  "process_metrics": {
    "process_id": 4711,
    "host": "orders-7f9c",
    "process_started_at": "2026-12-22T08:00:00Z"
  }
}
```

`process_metrics` es opcional, y el registro también lo acepta. Un valor no válido se rechaza con `422 invalid_worker_definition`.

| Miembro | Tipo | Significado |
| --- | --- | --- |
| `process_id` | entero ≥ 0 | Identifica el proceso, junto con los dos siguientes. |
| `host` | cadena de hasta 255 caracteres | El nombre del host o del pod. |
| `process_started_at` | cadena de hasta 64 caracteres | Cuándo se inició el proceso. |
| `cpu_percent`, `memory_bytes`, `process_uptime_seconds` | número ≥ 0 | Se muestran a los operadores. |

`GET /api/workers/{workerId}` muestra lo último que informó el worker. La respuesta a un heartbeat incluye:

```json
{
  "worker_id": "py-worker-1",
  "acknowledged": true,
  "heartbeat_interval_seconds": 10,
  "stale_after_seconds": 30
}
```

- `heartbeat_interval_seconds`: cada cuánto enviar un heartbeat. La respuesta al registro también lo incluye.
- `stale_after_seconds`: cuánto tiempo puede estar un worker sin dar señales antes de que su registro quede obsoleto. Lo fija [`DW_WORKER_STALE_AFTER_SECONDS`](./server-config-reference.md).

**Después de un silencio.** Un sondeo que lleva el `registration_token` actual cuenta como heartbeat, así que tras una interrupción un worker puede seguir sondeando sin registrarse de nuevo. Un sondeo sin el token devuelve `task: null` con `poll_status: "stale_worker_registration"` hasta que el worker envía un heartbeat o se registra de nuevo.

**Mientras un sondeo está abierto:**

| Suceso | Sondeo con `registration_token` | Sondeo sin él |
| --- | --- | --- |
| El worker envía un heartbeat. | Sigue abierto | Sigue abierto |
| Un heartbeat del mismo `worker_id` nombra otro proceso en `process_metrics`. | Sigue abierto | Termina con `stale_worker_registration` |
| El mismo `worker_id` se registra de nuevo. | Termina con `stale_worker_registration` | Termina con `stale_worker_registration` |

Envíe el token con cada sondeo. Cuando un sondeo que lo lleva termina con `stale_worker_registration`, ese registro ha terminado y el worker tiene que registrarse de nuevo. Un heartbeat rechazado con `409 worker_registration_superseded` significa lo mismo, pero entonces el worker necesita un `worker_id` nuevo.

:::note Server 3.73.0 y anteriores

Un heartbeat sin `process_metrics` termina los sondeos abiertos del propio worker, y un registro obsoleto rechaza también los sondeos que llevan el token. En ambos casos, registre el worker de nuevo.

:::

### Tipos de comando {#command-types}

Al completar una tarea de workflow, el worker externo envía una lista de comandos tipados. Se permite como máximo un comando terminal por finalización, y el Server lo aplica después de los demás. La [referencia de comandos de tareas de workflow](./workflow-task-commands.md) describe los campos, los rechazos y el historial que registra cada comando.

| Tipo | Terminal | Campos obligatorios | Descripción |
|------|----------|-----------------|-------------|
| `schedule_activity` | no | `activity_type`, `arguments` | Programar una tarea de actividad |
| `start_timer` | no | `delay_seconds` | Programar un temporizador duradero |
| `start_child_workflow` | no | `workflow_type`, `arguments` | Iniciar una ejecución de workflow hijo |
| `open_signal_wait` | no | `signal_name` | Esperar una señal con nombre, como miembro de una selección |
| `open_condition_wait` | no | ninguno | Esperar una condición, opcionalmente con un tiempo de espera |
| `resolve_condition_wait` | no | `condition_wait_id`, `satisfied` | Registrar el resultado de una espera de condición |
| `cancel_selection_operation` | no | todos los campos | Cancelar el miembro perdedor de una selección |
| `complete_update` | no | `update_id`, `result` | Aplicar y completar una actualización aceptada |
| `fail_update` | no | `update_id`, `message` | Hacer fallar una actualización aceptada |
| `record_side_effect` | no | `result` | Registrar un resultado de efecto secundario determinista |
| `record_version_marker` | no | `change_id`, `version`, `min_supported`, `max_supported` | Registrar una decisión de versionado |
| `record_local_activity` | no | `activity_type`, `outcome`, `attempts` | Informar de una actividad local y sus intentos |
| `upsert_search_attributes` | no | `attributes` | Insertar o actualizar metadatos indexados de la ejecución |
| `upsert_memo` | no | `entries` | Insertar o actualizar entradas de memo no indexadas |
| `signal_external_workflow` | no | `workflow_id`, `signal_name`, `arguments` | Enviar una señal a otro workflow |
| `request_scope_cancellation` | no | `scope_id` | Cancelar un ámbito de cancelación |
| `start_service_operation` | no | `endpoint_name`, `service_name`, `operation_name`, `request_payload` | Llamar a una operación de servicio |
| `complete_workflow` | sí | `result` | Completar la ejecución |
| `fail_workflow` | sí | `message` | Hacer fallar la ejecución |
| `continue_as_new` | sí | ninguno | Cerrar la ejecución e iniciar la siguiente (`arguments` y `workflow_type` opcionales) |

El Server enumera los comandos que acepta en `server_capabilities.supported_workflow_task_commands`. Los grupos paralelos y las selecciones se describen con campos de los comandos miembro; consulta [Grupos paralelos](./workflow-task-commands.md#parallel-groups).

`schedule_activity` acepta campos opcionales `queue`, `retry_policy`, `start_to_close_timeout`, `schedule_to_start_timeout`, `schedule_to_close_timeout` y `heartbeat_timeout`. `retry_policy` utiliza `max_attempts`, `backoff_seconds` y `non_retryable_error_types`.

`max_attempts` cuenta los intentos totales, incluido el primero. Al agotarse `backoff_seconds`, se repite su última entrada. Con `max_attempts: 5` y `backoff_seconds: [1, 2]`, las cuatro demoras de reintento son `[1, 2, 2, 2]` segundos. Una lista vacía, `backoff_seconds: []`, solicita reintentos inmediatos sin espera, sujetos a los límites de intentos y tiempo.

La política se registra al programar la actividad. Conserve sus demoras registradas para esa actividad, incluso al reproducirla con un SDK posterior. No las recalcule a partir de valores predeterminados nuevos.

`start_child_workflow` acepta `parent_close_policy`, `retry_policy`, `execution_timeout_seconds` y `run_timeout_seconds` opcionales. `parent_close_policy` es `abandon`, `request_cancel`, `request_cancellation` o `terminate`. `request_cancel` cierra al hijo inmediatamente; `request_cancellation` solicita limpieza cooperativa con identidad y plazo de cancelación originales. Consulta [cancelación cooperativa](/docs/features/cancel-and-terminate). Los reintentos del hijo utilizan la misma estructura `max_attempts`, `backoff_seconds` y `non_retryable_error_types` que las actividades. La espera se aplica tras fallar una ejecución hija; comandos de inicio no válidos son errores de protocolo y no consumen intentos de reintento del hijo.

`complete_update` cierra la actualización aceptada identificada por `update_id` tras aplicar el manejador. Su `result` usa el mismo sobre `{codec, blob}` que los resultados de workflow. `fail_update` la cierra como fallida y acepta `exception_class`, `exception_type` y `non_retryable` opcionales además del `message` obligatorio.

Las señales aptas tienen un turno de entrega antes del [cierre](../features/signals.md#what-the-server-records-and-refuses) satisfactorio. Si una señal aceptada para la ejecución aún no ha tenido su turno de entrega cuando una finalización lleva un comando terminal, Native Server aplaza el cierre. Por ejemplo, una señal recibida antes de la primera tarea del worker ya figura en el historial de esa tarea como `SignalReceived`, sin `SignalApplied`. El recibo de finalización sigue indicando `outcome: "completed"` y `recorded: true`, pero `run_status` sigue abierto (por ejemplo, `"waiting"`) y `created_task_ids` nombra una nueva tarea de workflow que entrega la señal, con `resume_source_kind: "workflow_signal"` y `workflow_signal_id` definido. El comando terminal no se registra en el historial. El worker vuelve a decidir en esa tarea con la señal entregada y envía de nuevo el comando terminal si sigue siendo aplicable. Lee `run_status`, no `outcome`, para saber si la ejecución se cerró. `complete_workflow` y `continue_as_new` se aplazan de esta forma; `fail_workflow` no.

### Cuándo una señal crea una tarea de workflow {#signal-delivery-tasks}

Native Server registra de inmediato cada señal aceptada como `SignalReceived`. Crea una tarea de workflow para entregar la señal solo cuando la ejecución no tiene ninguna tarea de workflow lista o con lease y la señal puede hacer avanzar la ejecución. Si ya hay una tarea de workflow lista o con lease, la señal espera a que esa tarea termine, y el Server vuelve a comprobarlo entonces. Una tarea sin reclamar que solo evalúa una actualización puede sustituirse por la tarea de entrega.

Una señal recibida puede hacer avanzar la ejecución cuando se cumple cualquiera de estas condiciones:

1. La ejecución tiene una espera de condición abierta cuyo tiempo de espera no ha vencido. Entonces cualquier señal es válida, para que el worker pueda evaluar de nuevo la condición.
2. La ejecución tiene una espera de señal abierta para ese nombre de señal, procedente de [`open_signal_wait`](./workflow-task-commands.md#open_signal_wait), o una espera de señal reservada para esa señal.
3. El contrato de la ejecución declara el nombre de la señal. El contrato es `declared_signals` en el evento `WorkflowStarted` de la ejecución, tomado de `workflow_command_contracts` en el registro del worker para el tipo de workflow. Una ejecución que se inició antes de que ningún worker registrara un contrato toma el contrato del primer worker cuya finalización acepta el Server. Declarar consultas o actualizaciones sin contratos de manejador no afecta a qué señales se declaran.

Una señal que no cumple ninguna de estas condiciones queda recibida y se aplica en la siguiente tarea de workflow de la ejecución, la cree lo que la cree. Las señales se entregan de una en una, primero la recibida antes. Una actualización aceptada se entrega primero, salvo que siga sin aplicar una señal recibida antes que ella.

La tarea de entrega lleva `workflow_wait_kind: "signal"`, `open_wait_id: "signal-application:{signal_id}"`, `resume_source_kind: "workflow_signal"`, `resume_source_id` y `workflow_signal_id` con el ID de la señal, `signal_name`, `workflow_command_id` y, cuando la señal resuelve una espera, `signal_wait_id`. Su finalización registra `SignalApplied` (o `ConditionWaitSatisfied` cuando la señal satisface una espera de condición). A partir de entonces, el evento `SignalReceived` del historial del worker lleva el miembro tardío [`workflow_sequence`](./history-events.md#late-workflow-sequence). Consulta la [referencia de eventos de historial](./history-events.md#signals) para la carga útil de cada evento.

Si cancelar o terminar cierra la ejecución mientras una tarea tiene lease, sus llamadas `history`, `heartbeat`, `complete` y `fail` conservan el sobre pero rechazan con `reason: "run_closed"`. Incluyen `can_continue: false`, `cancel_requested: true` y un `stop_reason` concreto como `run_cancelled` o `run_terminated`, para distinguir cancelación de un error genérico de lease. También incluyen `run_closed_reason` y `run_closed_at` del registro duradero para registrar el estado exacto de cierre que detuvo la tarea.

Las respuestas de sondeo incluyen contexto estable de reanudación copiado de la carga duradera:

| Campo | Significado |
|------|---------|
| `workflow_wait_kind` | Espera aplicada: `update`, `signal`, `activity`, `child`, `condition`, `timer` o `null` para reproducción/inicio ordinarios |
| `open_wait_id` | Identidad estable de espera como `update:{id}` o `signal-application:{id}` |
| `resume_source_kind` / `resume_source_id` | Origen duradero que despertó la tarea, como `workflow_update`, `workflow_signal`, `activity_execution`, `timer` o `child_workflow_run` |
| `workflow_update_id` | ID de actualización aceptada que aplica la tarea |
| `workflow_signal_id` | ID de señal aceptada que aplica la tarea |
| `signal_name` / `signal_wait_id` | Destino de señal e identidad estable al aplicar una señal o espera de señal con temporizador |
| `workflow_command_id` | ID de comando del plano de control que produjo la tarea, si existe |
| `activity_execution_id` / `activity_attempt_id` / `activity_type` | Identificadores de actividad al reanudar tras actividad completada o fallida |
| `child_call_id` / `child_workflow_run_id` | Identificadores de espera hija al resolver un workflow hijo |
| `timer_id` / `condition_wait_id` | Identificadores de temporizador puro y condición con temporizador al reanudar tras un temporizador |
| `condition_key` / `condition_definition_fingerprint` | Etiqueta estable y huella del predicado si la espera de condición con temporizador las registró |
| `workflow_sequence` / `workflow_event_type` | Secuencia y tipo de evento de historial para tareas de resolución de actividad, hijo o temporizador basadas en eventos |

Los campos no aplicables son `null`. Los workers SDK deben preferirlos a recorrer el historial para correlacionar una tarea con una actualización o señal aceptada, resultado de actividad, resolución de hijo o espera con temporizador. Las reanudaciones de temporizador puro fijan `workflow_wait_kind: "timer"`, `open_wait_id: "timer:{timer_id}"`, `resume_source_kind: "timer"` y `timer_id`. Las de señal fijan `workflow_wait_kind: "signal"` y `signal_name`; las de aplicación de señal aceptada añaden `workflow_signal_id`, y las esperas de señal con temporizador fijan `signal_wait_id` con el `timer_id` disparado. Los vencimientos de condición fijan `workflow_wait_kind: "condition"`, `condition_wait_id` y, para esperas con clave, `condition_key` y `condition_definition_fingerprint`.

Las reanudaciones de actividad fijan `workflow_wait_kind: "activity"`, `open_wait_id: "activity:{activity_execution_id}"`, `resume_source_kind: "activity_execution"`, `resume_source_id` y `activity_execution_id` con la ejecución de la actividad, `activity_attempt_id` y `activity_type`, además de `workflow_sequence` y `workflow_event_type` (`ActivityCompleted`, `ActivityFailed` o `ActivityTimedOut`).

### Buscar una señal antes de abrir una espera {#signal-before-wait}

El Server ofrece cada señal una sola vez, en su tarea de entrega. Si el workflow
no tiene entonces ninguna espera abierta, el worker completa la tarea sin ningún
comando y tiene que guardar la señal para una espera posterior. El Server no
conecta una señal aplicada con una espera que se abre después. Esa espera
quedaría abierta.

Por eso, antes de enviar `open_signal_wait`, el worker busca una señal de ese
nombre que el workflow aún no haya usado. Antes de enviar una selección, busca una
señal que un miembro espera, o una que hace verdadera la condición de un miembro:

1. **En todo el historial.** `SignalApplied` se registra cuando se completa la
   tarea de entrega. El resultado de una actividad o de un temporizador que
   llega mientras esa tarea está bajo lease se registra antes que ese evento. El workflow continúa entonces a partir de
   ese resultado, y su señal aparece más adelante en el historial:

   ```text
   SignalReceived      go
   ActivityScheduled   sequence 1
   ActivityCompleted   sequence 1   the workflow comes to its wait here
   SignalApplied       go           the signal that the wait needs
   ```

2. **En la propia tarea.** Una tarea de entrega indica su señal en
   `workflow_signal_id`. El historial todavía no contiene su `SignalApplied`.

Si hay una, el workflow la recibe y el worker no envía ninguna espera. La
reproducción tiene que llegar a la misma decisión a partir del historial.

Una selección tiene un tercer caso: `SignalReceived` está en el historial, pero
la tarea de entrega de la señal aún no se ha ejecutado. El worker completa
entonces su tarea sin ningún comando, para que no se inicie ningún miembro.
Después llega la tarea de entrega y decide la selección.

### Volver a abrir una condición después de una señal {#condition-after-signal}

Cuando el Server aplica una señal, cierra una espera de condición abierta: de
aquellas cuyo tiempo de espera no ha vencido, la última que se abrió. Si esa
espera es miembro de un grupo paralelo, también se cierran las demás esperas de
condición del grupo. Todas las demás esperas de condición siguen abiertas,
incluida una que perdió una selección.

Después de una señal, el worker evalúa todas las condiciones que espera el
workflow. De las que siguen siendo falsas, envía `open_condition_wait` solo para
las esperas que cerró el Server. El Server ignora el comando para una espera que
sigue abierta; la reconoce por su
[`condition_wait_occurrence_id`](./workflow-task-commands.md#open_condition_wait).

## Tareas de consulta {#query-tasks}

Si una consulta del plano de control apunta a un workflow cuyo código pertenece a un runtime externo, el servidor no puede reproducirlo en su proceso PHP. Crea una tarea de consulta efímera y espera a un worker activo con capacidad de consulta en la cola del workflow. Esto incluye workers remotos del SDK de PHP cuyo código está fuera del proceso Server.

Las consultas son de solo lectura. Los workers reproducen el historial suministrado, invocan el manejador registrado y completan o fallan la tarea. No escriben eventos duraderos y no se reintentan después de vencer la consulta del llamante.

| Endpoint | Descripción |
|----------|-------------|
| `POST /api/worker/query-tasks/poll` | Sondear con espera larga una consulta en la cola registrada del worker |
| `POST /api/worker/query-tasks/{query_task_id}/complete` | Enviar el resultado |
| `POST /api/worker/query-tasks/{query_task_id}/fail` | Rechazar o fallar la consulta |

Solicitud de sondeo:

```json
{
  "worker_id": "py-worker-1",
  "task_queue": "orders"
}
```

Respuesta de sondeo:

```json
{
  "poll_status": "leased",
  "task": {
    "query_task_id": "01J...",
    "query_task_attempt": 1,
    "workflow_id": "order-123",
    "run_id": "01J...",
    "workflow_type": "order-processing",
    "query_name": "status",
    "payload_codec": "avro",
    "workflow_arguments": { "codec": "avro", "blob": "<base64-avro-bytes>" },
    "query_arguments": { "codec": "avro", "blob": "<base64-avro-bytes>" },
    "history_events": [],
    "task_queue": "orders",
    "lease_owner": "py-worker-1",
    "lease_expires_at": "2026-04-18T12:00:00.000000Z"
  },
  "protocol_version": "1.13",
  "server_capabilities": { "query_tasks": true }
}
```

`task` es `null` si no se concede una lease. Utiliza `poll_status` para distinguir espera vacía normal, limitación e indisponibilidad temporal. El worker debe repetir `lease_owner` y `query_task_attempt` al completar o fallar; se rechazan intentos obsoletos y titulares incorrectos.

Solicitud de finalización:

```json
{
  "lease_owner": "py-worker-1",
  "query_task_attempt": 1,
  "result": { "status": "ready" },
  "result_envelope": { "codec": "avro", "blob": "<base64-avro-bytes>" }
}
```

Solicitud de fallo:

```json
{
  "lease_owner": "py-worker-1",
  "query_task_attempt": 1,
  "failure": {
    "reason": "rejected_unknown_query",
    "message": "unknown query 'status'",
    "type": "QueryFailed"
  }
}
```

Utiliza `reason: "rejected_unknown_query"` si no hay manejador coincidente; quien llama recibe `404`. Cuando el contrato de la ejecución declara consultas (`declared_queries` en `WorkflowStarted`), Native Server responde él mismo a un nombre de consulta no declarado con `404` y `reason: "rejected_unknown_query"`, y no crea ninguna tarea de consulta. Los argumentos que no coinciden con el contrato de consulta declarado se rechazan con `422` y `reason: "invalid_query_arguments"`. Cuando la ejecución no declara consultas, toda consulta va a un worker, que decide. Otros fallos de consulta del worker deben usar `reason: "query_rejected"` y devuelven `409`. Sin worker activo capaz, el plano de control devuelve `query_worker_unavailable`; si no llega un resultado antes del tiempo configurado, devuelve `query_worker_timeout`.

## Puente de tareas de actividad {#activity-task-bridge}

`ActivityTaskBridge` define la interacción del worker externo con actividades:

| Operación | Descripción |
|------|-------------|
| `poll` | Encontrar actividades listas coincidentes con cola y compatibilidad |
| `claim` / `claimStatus` | Reclamar una actividad concreta con lease |
| `complete` | Registrar finalización con resultado |
| `fail` | Registrar fallo, con `failure.details` opcional etiquetado con códec |
| `status` | Comprobar actividad y cancelación sin renovar la lease |
| `heartbeat` | Ampliar la lease e informar opcionalmente del progreso |

Los latidos de actividad incluyen `can_continue` y `cancel_requested` para responder a cancelaciones en actividades largas. Si cancelar o terminar una ejecución detiene una actividad con lease, las respuestas de latido, finalización y fallo también incluyen `run_closed_reason` y `run_closed_at`.

`POST /api/worker/activity-tasks/{task_id}/heartbeat` lleva la barrera del intento de la respuesta del sondeo de actividad, `lease_owner` y `activity_attempt_id`, más `registration_token` cuando el registro devolvió uno. Los campos de la [instantánea de progreso](../features/heartbeats.md#progress-snapshots) (`message`, `current`, `total`, `unit`, `details`) van en el nivel superior del cuerpo:

```json
{
  "lease_owner": "worker-1",
  "activity_attempt_id": "01J...",
  "registration_token": "<registration-token>",
  "message": "chunk 2",
  "current": 2,
  "total": 5
}
```

Native Server 3.69.0 rechaza un campo `worker_id` o un objeto `progress` anidado con `422` y `reason: "unsupported_request_field"`.

`POST /api/worker/activity-tasks/{task_id}/fail` lleva la misma barrera y pone el fallo en un objeto `failure`. Native Server solo lee `failure`; los miembros `message`, `exception_type` o `non_retryable` de nivel superior se ignoran.

```json
{
  "lease_owner": "worker-1",
  "activity_attempt_id": "01J...",
  "registration_token": "<registration-token>",
  "failure": {
    "message": "card declined",
    "type": "CardDeclined",
    "non_retryable": true
  }
}
```

`failure.message` es obligatorio. Los miembros opcionales son `type`, `class`, `code` (entero), `stack_trace`, `non_retryable`, `retryable`, `kind`, `timeout_type` (`schedule_to_start`, `start_to_close`, `schedule_to_close`, `heartbeat` o `deadline_exceeded`), `cancelled`, `malformed_output`, `details` (un sobre `{codec, blob}`), `diagnostics` y `runtime_diagnostics`. Un fallo se reintenta según la política de reintentos de la actividad, salvo que `non_retryable` sea `true` o que su `type` o `class` figure en `non_retryable_error_types` de la política.

## Códecs de cargas útiles {#payload-codecs}

Toda cadena de bytes que cruza el protocolo lleva **`payload_codec`**, que identifica el formato del blob. V2 utiliza un único códec independiente del lenguaje, **`avro`**, para que cualquier SDK (Go, PHP, Python, Rust, TypeScript) pueda codificar y decodificar sin compartir runtime ni clave de aplicación. El servidor anuncia sus códecs en **`capabilities.payload_codecs`** de `GET /api/cluster/info`.

### El códec `avro` {#the-avro-codec}

`avro` es el códec de valores tipados v2. Toda carga utiliza el esquema recursivo fijo `durable_workflow.protocol.Value` y tramas estándar de objeto único Avro. Sus ramas con nombre conservan booleanos, enteros de 64 bits con signo, doubles finitos, bytes, cadenas UTF-8, listas y mapas con claves de cadena sin esquemas por workflow ni registro. Consulta el [protocolo Avro Value](/docs/polyglot/avro-value-protocol/).

Native Server 3.55.0 y posteriores también pueden intercambiar cargas con un worker como Avro JSON, el mismo Value escrito como JSON: `{"codec":"avro-json","value":…}`. Cada superficie tiene su propio interruptor, desactivado por defecto, y a un worker estricto nunca se le envía binario, así que no necesita ninguna biblioteca Avro. Consulta [Workers Avro JSON y workers estrictos solo JSON](/docs/polyglot/avro-json-workers/).

### Formato de transmisión: sobre de cargas útiles {#wire-format-payload-envelope}

En campos con bytes (`arguments`, `result`, `payload`, etc.), el protocolo expone el códec junto a la cadena opaca. Las respuestas de sondeo tienen este aspecto:

```json
{
  "task_id": "...",
  "payload_codec": "avro",
  "arguments": {
    "codec": "avro",
    "blob": "<base64-avro-bytes>"
  },
  "history_events": [ ... ]
}
```

El worker lee `payload_codec` y confirma que sea `avro` antes de decodificar. Un valor desconocido es un error; no debe intentar detectar ni adivinar el formato.

Las finalizaciones de actividad envían `result` con el mismo sobre `{codec, blob}`. Los fallos pueden enviar diagnósticos estructurados en `failure.details`, también como `{codec, blob}`. El servidor guarda el blob literalmente y registra `details_payload_codec` con el fallo duradero para intercambiar diagnósticos con workers no PHP sin serialización PHP.

La interfaz estable de fallos entre lenguajes es `activity_type`, `failure_category`, `exception_type`, `message`, `code`, `non_retryable` y `details` etiquetado con códec. Los nombres de clase de excepción, rutas de archivos, líneas y trazas son solo diagnósticos. Los SDK no deben exponerlos en su `exception_payload` predeterminado; solo pueden mostrarlos si un worker o servidor registra explícitamente un sobre `diagnostics` o `runtime_diagnostics`.

### Iniciar un workflow {#starting-a-workflow}

`POST /api/workflows` acepta dos formas de `input`:

1. **Array JSON simple**: el servidor adapta cada valor al esquema fijo Avro Value. JSON no expresa la rama de bytes; los clientes que necesiten bytes envían un sobre Avro explícito.

   ```json
   { "workflow_type": "MyWorkflow", "input": ["hello", 42] }
   ```

2. **Sobre explícito**: para clientes que ya tengan bytes codificados:

   ```json
   {
     "workflow_type": "MyWorkflow",
     "input": { "codec": "avro", "blob": "<base64-avro-bytes>" }
   }
   ```

El servidor guarda el blob literalmente y etiqueta la ejecución con `avro`.

El códec se guarda en `WorkflowRun` y **se propaga durante toda la vida de la ejecución**: argumentos y resultados de actividad, argumentos de señal/actualización y entradas de hijos se codifican en Avro.

## Resolver los puentes {#resolving-the-bridges}

Ambos puentes están registrados en el contenedor Laravel y pueden resolverse directamente:

```php
use Workflow\V2\Contracts\WorkflowTaskBridge;
use Workflow\V2\Contracts\ActivityTaskBridge;

$workflowBridge = app(WorkflowTaskBridge::class);
$activityBridge = app(ActivityTaskBridge::class);
```

## Guías relacionadas {#related-guides}

- [Servidor](./server.md) documenta los endpoints del plano de control y la forma de despliegue que aloja este protocolo.
- [Interfaz de ejecución externa](./external-execution.md) explica los contratos de workers, puentes y manejadores con garantías de actividad construidos sobre el protocolo.
- [Workers Avro JSON y workers estrictos solo JSON](./avro-json-workers.md) muestra un worker que lee y escribe las cargas como Avro JSON, con un ejemplo que solo usa la biblioteca estándar.
