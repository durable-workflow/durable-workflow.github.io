---
sidebar_position: 3
title: Referencia de configuración de Server
description: Variables de entorno, valores predeterminados, alias antiguos y configuración de infraestructura de Durable Workflow Server.
tags:
  - server
  - config
  - referencia
  - operaciones
keywords:
  - configuración de Durable Workflow Server
  - variables de entorno DW
  - auditoría del entorno de Server
  - entorno de Workflow Server
---

# Referencia de configuración de Server {#server-config-reference}

Esta página documenta el contrato de variables de entorno `DW_*` para los operadores de la imagen de Durable Workflow Server. Úsela al crear plantillas de despliegue, revisar la configuración de producción o migrar los nombres antiguos `WORKFLOW_*` / `ACTIVITY_*` al contrato v2 de Server. El Server actual es el Server nativo 3.x; [Server nativo 3.x](#native-server-3x) indica qué ajustes respeta, ignora o rechaza. PHP Server 2.x está congelado en 2.11.8.

## Server nativo 3.x {#native-server-3x}

El Server nativo lee su entorno una sola vez al iniciarse el proceso y no mantiene caché de configuración. Para cambiar un ajuste, reinicie o reemplace el proceso de Server. Al igual que `env:audit` de PHP, la auditoría nativa avisa de nombres `DW_*` desconocidos y de nombres antiguos, y `DW_ENV_AUDIT_STRICT=1` convierte esas advertencias en un rechazo del arranque.

A partir de la versión 3.68.0, el Server nativo lee `DW_INVOCABLE_CARRIERS_PATH`, la ruta de un archivo `durable-workflow.invocable-carriers.config`. El archivo enumera los únicos endpoints a los que pueden acceder las llamadas de servicio vinculadas a un transportador invocable (`invocable_http`). El Server nativo lo lee una sola vez al arrancar, y un archivo no válido impide el arranque con un mensaje que nombra el transportador y la regla. No es una configuración de ejecutor externo: el Server nativo sigue rechazando `DW_EXTERNAL_EXECUTOR_CONFIG_PATH` y `DW_EXTERNAL_EXECUTOR_CONFIG_OVERLAY`, que en PHP 2.x asignaban tareas de actividad a transportadores. Consulte [transportadores invocables de llamadas de servicio](./invocable-carrier.md#service-call-invocable-carriers) e [Invocable carriers](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#invocable-carriers) en la referencia del Server.

El runtime nativo 3.9.1 admite control de admisión de almacenamiento opcional mediante una observación local publicada por el operador. Configure `DW_STORAGE_ADMISSION_FILE` con su ruta absoluta y `DW_STORAGE_ADMISSION_SOURCE` con la identidad de origen esperada; `DW_STORAGE_ADMISSION_MAX_AGE_SECONDS` vale 15 por defecto (rango 1–300). Si ruta y origen no están definidos, se desactiva. Las observaciones ausentes, inválidas o caducadas rechazan trabajo nuevo con `503 storage_admission_unavailable`; `draining` o `fenced` lo rechazan con `503 storage_pressure`. Readiness también devuelve 503 mientras la salud de la base puede seguir en 200. Los [controles publicados del consumidor de archivos 3.9.1](https://github.com/durable-workflow/server/issues/951#issuecomment-6853859351) verifican estos casos y la recuperación tras reemplazar el archivo atómicamente. No cualifican la medición física de cuotas. Esto controla la admisión; no es una barrera de escritura ni una reserva de bytes.

El runtime nativo 3.9.2 exige además que el descriptor de observación ya abierto pertenezca a root o al UID efectivo del Server. Un propietario ajeno provoca `storage_admission_unavailable`; las comprobaciones de propietario/tipo/modo/contenido usan el mismo descriptor. El operador debe proporcionar ancestros de confianza y el mapeo de contenedor de solo lectura previsto: el runtime no valida la propiedad de los ancestros. La [corrección publicada en 3.9.2](https://github.com/durable-workflow/server/releases/tag/3.9.2#storage-admission-observation-ownership) no establece la aceptación de un recolector físico ni añade una excepción para subir completados durante `draining`.

El Server nativo no tiene límites del lado del servidor para leases ni despachos de colas de tareas, grupos de presupuesto, admisión de peticiones por namespace, cuotas de estado duradero por namespace ni límites de sondeos retenidos por namespace, y todavía no existe un equivalente nativo. Sus límites de sondeos retenidos son los de todo el nodo descritos arriba. Cada proceso de Server nativo abre como máximo cuatro conexiones de base de datos. Las tareas de consulta tienen un límite fijo de 16 tareas pendientes o arrendadas por namespace; por encima de él, las nuevas consultas se rechazan con HTTP `429` y `query_task_queue_full`, como en PHP. Este límite no es configurable. Para acotar la concurrencia de tareas en el Server nativo, dimensione los slots de cada worker del SDK y el número de workers. [Admisión en colas de tareas](/docs/polyglot/task-queue-admission) describe los controles de PHP 2.x.

El Server nativo también lee ajustes ajenos al contrato de PHP:

- `DW_BIND_ADDRESS`: la dirección de escucha. El binario usa `127.0.0.1:8080` por defecto; la imagen publicada establece `0.0.0.0:8080`.
- `DW_RUST_MAINTENANCE_LOOP`: `1` o `true` añade la pasada de reparación (reparación de tareas y tiempos de espera de actividades) al bucle en proceso de temporizadores y programaciones. La imagen publicada establece `1` porque no tiene un planificador separado.
- `DW_RUST_EXPERIMENTAL`: solo lo exigen, con valor `1`, las compilaciones de desarrollo sin versión de publicación. Las imágenes de publicación no lo necesitan.
- `DW_V2_LIMIT_HISTORY_TRANSACTION_ROWS` (antiguo `WORKFLOW_V2_LIMIT_HISTORY_TRANSACTION_ROWS`): se respeta antes de su incorporación al contrato de PHP.
- Ajustes exclusivos del Server nativo, como `DW_WORKER_LEASE_CREDENTIAL`, `DW_WORKER_REGISTRATION_RETENTION_SECONDS`, `DW_HTTP_ACCESS_LOG`, `DW_HTTP_BODY_READ_TIMEOUT_SECONDS`, `DW_TRANSITION_RUN_SNAPSHOT`, y los umbrales de aviso y de fan-out del historial. La [referencia de variables de entorno del Server](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#environment-variable-reference) indica cada ajuste que el Server nativo lee, rechaza o ignora.
- `DW_VIEWER_TOKEN`: un token `viewer` de solo lectura. Debe ser distinto de todos los demás tokens.
- `DW_WATERLINE_ENABLED` (por defecto `false`), `DW_WATERLINE_PATH` (por defecto `/waterline`), `DW_WATERLINE_COOKIE_SECURE` (por defecto `true`), `DW_WATERLINE_SESSION_TTL_SECONDS` (por defecto `28800`), `DW_WATERLINE_SESSION_IDLE_SECONDS` (por defecto `1800`), `DW_WATERLINE_ENV_NAME` y `DW_WATERLINE_ENV_COLOR` (antiguos `WATERLINE_ENV_NAME` y `WATERLINE_ENV_COLOR`): la [interfaz Waterline incorporada](/docs/monitoring#built-in-waterline), desde 3.52.1.
- `DW_ACTIVITY_FAILURE_CAUSES_ENABLED` (por defecto `false`, desde 3.54.0): `true` o `1` admite una cadena de causas en los informes de fallos de actividades remotas y anuncia la capacidad `activity_failure_cause_chain`. Cualquier valor distinto de `true`, `false`, `1` o `0` rechaza el arranque. Al desactivarlo se conservan las cadenas guardadas y su restricción de lectores. Consulta el orden de despliegue en [Cadenas de causas de fallos de actividad](/docs/failures-and-recovery#activity-failure-cause-chains).
- Los interruptores de Avro JSON, todos `false` por defecto: `DW_AVRO_JSON_ACTIVITY_ARGUMENTS_ENABLED` (desde 3.43.0), `DW_AVRO_JSON_SIGNAL_INPUT_ENABLED` (desde 3.53.0), `DW_AVRO_JSON_SELECTED_RUN_SIGNAL_INPUT_ENABLED` y `DW_AVRO_JSON_SIGNAL_WITH_START_INPUT_ENABLED` (desde 3.54.0) y, desde 3.55.0, `DW_AVRO_JSON_ACTIVITY_WORKER_INPUT_ENABLED`, `DW_AVRO_JSON_WORKFLOW_WORKER_INPUT_ENABLED`, `DW_AVRO_JSON_WORKFLOW_TASK_RESPONSES_ENABLED`, `DW_AVRO_JSON_STRICT_ACTIVITY_WORKERS_ENABLED` y `DW_AVRO_JSON_STRICT_WORKFLOW_WORKERS_ENABLED` y, desde 3.56.0, `DW_AVRO_JSON_UPDATE_INPUT_ENABLED` y `DW_AVRO_JSON_MESSAGE_STREAM_INPUT_ENABLED`. Cada uno acepta `true`, `false`, `1` o `0`. Cualquier otro valor, o un interruptor activado sin los interruptores que requiere, rechaza el arranque. [Workers Avro JSON y workers estrictos solo JSON](/docs/polyglot/avro-json-workers/) explica qué hace cada uno y el orden de despliegue.

## Cuándo se aplican los cambios {#how-changes-take-effect}

Durante una actualización gradual, cada nodo aplica sus propios límites cargados. Los contadores compartidos de admisión no hacen que nodos con distinta configuración coincidan en un límite. Una solicitud puede aceptarse en una réplica de la API y rechazarse en otra. Para aplicar un cambio de límite de forma coherente:

1. Pause los nuevos envíos de los clientes y retire las réplicas afectadas de la API del tráfico de entrada. Espere a que terminen las solicitudes en curso. Detenga de forma ordenada los roles de cola y del planificador afectados, respetando sus plazos de apagado.
2. Aplique la misma configuración a cada rol afectado y reinícielo o reemplácelo. Deje que el punto de entrada de cada contenedor reconstruya su caché de configuración.
3. Compruebe los registros de arranque para detectar errores de configuración, verifique la disponibilidad y pruebe el límite modificado antes de restaurar el tráfico y los envíos. Consulte la [guía de despliegue y disponibilidad](/docs/deployment#readiness-contract).

La configuración del operador almacenada en la base de datos tiene otro ciclo de vida. Las modificaciones siguientes, cuando se realizan correctamente, están disponibles para las operaciones posteriores sin reiniciar Server:

| Opción | Cambio en vivo | Alcance y límites |
| --- | --- | --- |
| Descripción y retención del namespace | [`PUT /api/namespaces/{namespace}`](/docs/polyglot/server-api-reference#namespace-and-storage), o [`dw namespace:update`](/docs/polyglot/cli-reference#namespace-and-search-attribute-commands) | La política se aplica en las siguientes pasadas de retención. Cambiarla no restaura los datos ya podados. Consulte [Retención de Server](/docs/polyglot/server#retention). |
| Política de almacenamiento externo de cargas del namespace | [`PUT /api/namespaces/{namespace}/external-storage`](/docs/features/external-payload-storage#configuring-a-namespace) | Cambia la política almacenada del namespace. Las credenciales del proveedor, los discos configurados y otras opciones del proceso aún requieren el reinicio descrito arriba. Conserve el acceso a los objetos referenciados por ejecuciones existentes. |
| Definiciones de atributos de búsqueda del namespace | [`POST` / `DELETE /api/search-attributes`](/docs/polyglot/server-api-reference#schedules-and-search-attributes) | Actualiza el registro que usarán las siguientes solicitudes. No reescribe el historial del workflow ni reemplaza los límites de tamaño y cantidad configurados mediante el entorno. |

Los valores predeterminados y los límites `DW_*` de esta referencia siguen siendo configuración del proceso, salvo que una operación documentada del plano de control cambie explícitamente el estado almacenado. Server no sondea los archivos de configuración para detectar cambios.

## Cómo se aplica el contrato {#how-the-contract-is-enforced}

El repositorio de Server conserva el contrato canónico en `config/dw-contract.php`. El Server nativo 3.x ejecuta la auditoría equivalente al arrancar, como se describe en [Server nativo 3.x](#native-server-3x). En PHP 2.x, durante el arranque del contenedor, `php artisan env:audit` avisa si encuentra variables `DW_*` desconocidas o nombres antiguos. Establezca `DW_ENV_AUDIT_STRICT=1` para que el punto de entrada falle en vez de arrancar con advertencias.

```bash
DW_ENV_AUDIT_STRICT=1
DW_AUTH_DRIVER=token
DW_AUTH_TOKEN="${DW_AUTH_TOKEN}"
DW_ADMIN_TOKEN="${DW_ADMIN_TOKEN}"
DW_OPERATOR_TOKEN="${DW_OPERATOR_TOKEN}"
DW_WORKER_TOKEN="${DW_WORKER_TOKEN}"
```

Los nombres antiguos solo se usan como alternativa. Prefiera el nombre `DW_*` en cada despliegue nuevo y trate las advertencias sobre nombres antiguos como una migración pendiente, aunque Server aún respete su valor.

## Identidad y modo de Server {#server-identity-and-mode}

| Variable | Valor predeterminado | Propósito | Alias antiguo |
| --- | --- | --- | --- |
| `DW_SERVER_ID` | `gethostname()` | Identificador único de la instancia de Server usado para la titularidad de leases y el registro de workers. | `WORKFLOW_SERVER_ID` |
| `DW_SERVER_KEY` | generado al arrancar el contenedor | Clave interna opcional del runtime. Las imágenes Docker generan una automáticamente cuando no está definida. | - |

## Autenticación {#authentication}

| Variable | Valor predeterminado | Propósito | Alias antiguo |
| --- | --- | --- | --- |
| `DW_AUTH_DRIVER` | `token` | Controlador de autenticación de PHP 2.x: `none`, `token` o `signature`. El Server nativo 3.x solo acepta `token`. | `WORKFLOW_SERVER_AUTH_DRIVER` |
| `DW_AUTH_TOKEN` | sin definir | PHP 2.x: token bearer compartido cuando no hay un token limitado por rol. Server nativo 3.x: obligatorio y aceptado para todos los roles. | `WORKFLOW_SERVER_AUTH_TOKEN` |
| `DW_WORKER_TOKEN` | sin definir | Token bearer para registro, sondeo, heartbeats y finalización de tareas de workers. | `WORKFLOW_SERVER_WORKER_TOKEN` |
| `DW_OPERATOR_TOKEN` | sin definir | Token bearer para lecturas y operaciones del operador en el plano de control. | `WORKFLOW_SERVER_OPERATOR_TOKEN` |
| `DW_ADMIN_TOKEN` | sin definir | Token bearer para cambios de namespaces, retención y otras operaciones administrativas. | `WORKFLOW_SERVER_ADMIN_TOKEN` |

Use credenciales limitadas por rol en producción. En PHP 2.x, `DW_AUTH_DRIVER=none` sirve solo para pruebas locales básicas porque permite acceder a todos los endpoints sin token bearer ni firma; las imágenes de publicación nativas lo rechazan.

## Sondeo y admisión de los workers {#worker-polling-and-admission}

Estos valores controlan los plazos de long polling, la coordinación del despertar, los límites de admisión de Server y los presupuestos acotados de despacho de tareas.

| Variable | Valor predeterminado | Propósito | Alias antiguo |
| --- | --- | --- | --- |
| `DW_WORKER_POLL_TIMEOUT` | `30` | Espera predeterminada si el poll omite `timeout_seconds`. La espera del SDK prevalece; no es su máximo. Véanse los [presupuestos de timeout completos](../deployment.md#worker-long-poll-timeout-budgets). | `WORKFLOW_SERVER_WORKER_POLL_TIMEOUT` |
| `DW_WORKER_LONG_POLL_MAX_CONCURRENT` | sin definir; derivado de `PHP_CLI_SERVER_WORKERS` | Límite opcional de esperas simultáneas de long polling de tareas de workflow o actividad en este nodo. Los sondeos de consultas tienen un presupuesto separado. El Server nativo 3.x lo aplica como límite de todo el nodo sin valor predeterminado derivado; consulte [Server nativo 3.x](#native-server-3x). | `WORKFLOW_SERVER_WORKER_LONG_POLL_MAX_CONCURRENT` |
| `DW_WORKER_LONG_POLL_RESERVED_HTTP_WORKERS` | `2` | Workers del servidor CLI de PHP reservados para salud y plano de control al calcular el límite de espera del long polling de workflows y actividades. El Server nativo 3.x reserva en su lugar conexiones de base de datos del pool de peticiones, ninguna de forma predeterminada; consulte [Server nativo 3.x](#native-server-3x). | `WORKFLOW_SERVER_WORKER_LONG_POLL_RESERVED_HTTP_WORKERS` |
| `DW_EXPIRED_WORKFLOW_TASK_RECOVERY_SCAN_LIMIT` | `5` | Máximo de tareas de workflow caducadas que se recuperan en cada pasada. | `WORKFLOW_SERVER_EXPIRED_WORKFLOW_TASK_RECOVERY_SCAN_LIMIT` |

La ejecución sticky no tiene variables de entorno independientes en la imagen de Server. Consulte la [matriz de compatibilidad del modo servicio](/docs/polyglot/portable-worker-affinity/) para conocer la ejecución sticky en cada SDK.

## Protocolo de workers y transporte de consultas {#worker-protocol-and-query-transport}

| Variable | Valor predeterminado | Propósito | Alias antiguo |
| --- | --- | --- | --- |
| `DW_HISTORY_PAGE_SIZE_DEFAULT` | `WorkerProtocolVersion::DEFAULT_HISTORY_PAGE_SIZE` | Tamaño de página predeterminado para las lecturas de historial de los workers. | `WORKFLOW_SERVER_HISTORY_PAGE_SIZE_DEFAULT` |
| `DW_HISTORY_PAGE_SIZE_MAX` | `WorkerProtocolVersion::MAX_HISTORY_PAGE_SIZE` | Máximo tamaño de página respetado en las lecturas de historial de los workers. | `WORKFLOW_SERVER_HISTORY_PAGE_SIZE_MAX` |
| `DW_UPDATE_VALIDATION_TIMEOUT` | `10` | Segundos que el plano de control espera el resultado de un validador síncrono antes de aceptar una actualización. | `WORKFLOW_SERVER_UPDATE_VALIDATION_TIMEOUT` |
| `DW_UPDATE_VALIDATION_LEASE_TIMEOUT` | `5` | Segundos durante los que un validador conserva el lease de una tarea antes de que un worker de reemplazo con capacidad de validación pueda reintentarlo. | `WORKFLOW_SERVER_UPDATE_VALIDATION_LEASE_TIMEOUT` |
| `DW_QUERY_TASK_TIMEOUT` | `DW_WORKER_POLL_TIMEOUT` | Segundos que el plano de control espera la respuesta del worker a una tarea de consulta. | `WORKFLOW_SERVER_QUERY_TASK_TIMEOUT` |
| `DW_QUERY_TASK_LEASE_TIMEOUT` | `DW_WORKFLOW_TASK_TIMEOUT` | Plazo del lease de las tareas efímeras de consulta entregadas a los workers. | `WORKFLOW_SERVER_QUERY_TASK_LEASE_TIMEOUT` |
| `DW_QUERY_TASK_TTL_SECONDS` | `180` | Tiempo durante el que Server conserva las filas de resultados de consultas antes de eliminarlas. | `WORKFLOW_SERVER_QUERY_TASK_TTL_SECONDS` |
| `DW_QUERY_TASK_POLL_TIMEOUT` | `5` | Máximo de segundos que espera cada sondeo de consultas inactivo antes de volver a comprobar la presión de tareas de workflow y la disponibilidad del plano de control. | `WORKFLOW_SERVER_QUERY_TASK_POLL_TIMEOUT` |
| `DW_QUERY_TASK_POLL_MAX_CONCURRENT` | sin definir; derivado de `PHP_CLI_SERVER_WORKERS` | Límite opcional de esperas simultáneas de long polling de consultas inactivas en este nodo. Las consultas pendientes aún pueden reclamarse de inmediato antes de que el sondeo empiece a esperar. El Server nativo 3.x lo aplica como límite de todo el nodo sin valor predeterminado derivado; consulte [Server nativo 3.x](#native-server-3x). | `WORKFLOW_SERVER_QUERY_TASK_POLL_MAX_CONCURRENT` |
| `DW_WORKFLOW_TASK_TIMEOUT` | `60` | Plazo predeterminado del lease de una tarea de workflow, en segundos. | `WORKFLOW_TASK_TIMEOUT` |
| `DW_ACTIVITY_TASK_TIMEOUT` | `300` | Plazo predeterminado del lease de una tarea de actividad, en segundos. | `ACTIVITY_TASK_TIMEOUT` |
| `DW_WORKER_STALE_AFTER_SECONDS` | `max(DW_WORKER_HEARTBEAT_INTERVAL_SECONDS * 3, 30)` | Segundos tras el heartbeat de un worker antes de considerar obsoleto su registro. | `WORKFLOW_SERVER_WORKER_STALE_AFTER_SECONDS` |
| `DW_WORKER_HEARTBEAT_INTERVAL_SECONDS` | `10` | Cadencia en segundos anunciada a los SDK en las confirmaciones de registro y heartbeat del worker. | `WORKFLOW_SERVER_WORKER_HEARTBEAT_INTERVAL_SECONDS` |

## Límites, retención y métricas {#limits-retention-and-metrics}

Estas opciones controlan los límites de las solicitudes y el crecimiento acotado. Si una aplicación se acerca habitualmente a estos valores, prefiera cargas más pequeñas, almacenamiento externo de cargas o continue-as-new antes que aumentar los límites de forma predeterminada.

| Variable | Valor predeterminado | Propósito | Alias antiguo |
| --- | --- | --- | --- |
| `DW_HISTORY_RETENTION_DAYS` | `30` | Días de conservación predeterminados del historial de ejecuciones cerradas cuando el namespace no los reemplaza. | `WORKFLOW_HISTORY_RETENTION_DAYS` |
| `DW_MAX_PAYLOAD_BYTES` | `2097152` | Máximo de bytes serializados de una carga. | `WORKFLOW_MAX_PAYLOAD_BYTES` |
| `DW_EXTERNAL_PAYLOAD_MAX_BYTES` | `67108864` | Máximo tamaño codificado en bytes (64 MiB) admitido por el transporte autenticado de carga y descarga de cargas externas. | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_MAX_BYTES` |
| `DW_EXTERNAL_PAYLOAD_REQUEST_TIMEOUT` | `30` | Presupuesto en segundos de las solicitudes de carga y descarga anunciado por Server a los clientes. | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_REQUEST_TIMEOUT` |
| `DW_EXTERNAL_PAYLOAD_UPLOAD_EXPIRY` | `3600` | Segundos que una carga externa subida puede permanecer sin reclamar antes de que caduque su referencia opaca. | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_UPLOAD_EXPIRY` |
| `DW_MAX_MEMO_BYTES` | `262144` | Máximo de bytes serializados del memo de un workflow. | `WORKFLOW_MAX_MEMO_BYTES` |
| `DW_MAX_SEARCH_ATTRIBUTES` | `100` | Máximo de atributos de búsqueda de un workflow. | `WORKFLOW_MAX_SEARCH_ATTRIBUTES` |
| `DW_MAX_SEARCH_ATTRIBUTE_KEY_LENGTH` | `128` | Máxima longitud en bytes de una clave de atributo de búsqueda. | `WORKFLOW_MAX_SEARCH_ATTRIBUTE_KEY_LENGTH` |
| `DW_MAX_SEARCH_ATTRIBUTE_VALUE_BYTES` | `2048` | Máximo tamaño en bytes del valor de texto de un atributo de búsqueda. | `WORKFLOW_MAX_SEARCH_ATTRIBUTE_VALUE_BYTES` |
| `DW_MAX_PENDING_ACTIVITIES` | `2000` | Máximo de actividades pendientes por ejecución antes de rechazar un lote de comandos. | `WORKFLOW_MAX_PENDING_ACTIVITIES` |
| `DW_MAX_PENDING_CHILDREN` | `2000` | Máximo de workflows hijos pendientes por ejecución antes de rechazar un lote de comandos. | `WORKFLOW_MAX_PENDING_CHILDREN` |
| `DW_COMPRESSION_ENABLED` | `true` | Activa la compresión de respuestas JSON que superan el tamaño mínimo. | `WORKFLOW_SERVER_COMPRESSION_ENABLED` |

## Límites de Server en la recepción de solicitudes {#server-request-boundary-limits}

Al utilizar el servidor independiente, se aplica otro conjunto de máximos en el límite de entrada de solicitudes HTTP, antes de que una tarea de workflow, señal, actualización o consulta llegue al plano de control. Estos límites rechazan de inmediato con una respuesta `422 validation_failed` (o `413 payload_too_large` para comprobaciones de todo el cuerpo), de modo que los clientes conocen el motivo sin que el servidor escriba ninguna fila en la base de datos.

| Límite | Valor predeterminado | Clave de configuración | Qué limita |
|---|---|---|---|
| Tamaño del cuerpo | 2 MiB | `server.limits.max_payload_bytes` | Total de bytes del cuerpo de la solicitud HTTP, salvo una finalización de tarea de workflow en el Server nativo 3.6.0 o posterior (fila siguiente) |
| Tamaño de finalización de tarea de workflow | 32 MiB (16 × tamaño del cuerpo) | derivado de `server.limits.max_payload_bytes` | Server nativo 3.6.0 o posterior: una solicitud que finaliza una tarea de workflow con comandos. Los argumentos de cada comando siguen respetando el límite por carga útil |
| Tamaño de memo | 256 KiB | `server.limits.max_memo_bytes` | Memo serializado en `POST /workflows` y `POST /schedules` |
| Número de atributos de búsqueda | 100 | `server.limits.max_search_attributes` | Atributos de búsqueda personalizados registrados por namespace |
| Longitud de clave de atributo de búsqueda | 128 bytes | `server.limits.max_search_attribute_key_length` | Longitud de una clave de atributo de búsqueda al iniciar |
| Tamaño de valor de atributo de búsqueda | 2 KiB | `server.limits.max_search_attribute_value_bytes` | Cada valor de cadena (y cada elemento de un valor de matriz) al iniciar |
| Nombre de señal, actualización o consulta | 256 bytes | `server.limits.max_operation_name_length` | Segmento de ruta URL para los nombres de señales, actualizaciones y consultas |
| Longitud de `workflow_id` | 128 caracteres | Validador del controlador | ID del workflow en `POST /workflows` |
| `workflow_type` / `task_queue` / `business_key` | 255 caracteres | Validador del controlador | Campos de cadena en `POST /workflows` |
| `request_id` | 255 caracteres | Validador del controlador | Token de deduplicación en señales, actualizaciones, cancelación y terminación |
| `reason` | 1,000 caracteres | Validador del controlador | Texto del motivo en cancelación, terminación y archivado |

Use las opciones `DW_*` documentadas para los límites configurables de PHP
Server 2.x. Los límites de validación del controlador son fijos. Native Server
3.x admite las opciones de sus [notas de implementación](#native-server-3x).
En native 3.8.0, `DW_MAX_PAYLOAD_BYTES=0` establece un techo de cero bytes para
solicitudes normales y finalizaciones de tareas de workflow, rechazando
cuerpos no vacíos. El límite de nombres de operación es fijo: 256 bytes.

El runtime nativo 3.9.2 aplica el límite existente de 255 puntos de código Unicode a las claves de comandos de señal y actualización durante toda la admisión. Un `request_id` multibyte de 255 caracteres se acepta; 256 se rechazan sin admisión. Esto corrige el [rechazo por bytes UTF-8 de 3.9.1](https://github.com/durable-workflow/server/issues/934#issuecomment-6853943056). Use el `request_id` del cuerpo como clave de reintento; la cabecera HTTP `X-Request-Id` no es una clave de comando.

Los recibos nuevos de señales con clave y actualizaciones aceptadas en 3.9.2 devuelven el `request_id` literal con `retained:false` e `intent_verified:true`. Los recibos retenidos devuelven esa clave con `retained:true` y conservan las identidades originales de comando, run y actualización. Una prueba moderna de intención indica `intent_verified:true`; una lectura heredada compatible anterior a las intenciones indica `intent_verified:false`. Los recibos sin clave y del puente no cambian. Consulte la [corrección publicada](https://github.com/durable-workflow/server/releases/tag/3.9.2#command-keys-and-receipts) y [claves de comando de señales y actualizaciones](./server-api-reference.md#command-keys) para los rechazos por conflicto y ambigüedad y las versiones de cliente que los admiten.

Los valores configurados actualmente se publican bajo `limits` en la respuesta de `GET /api/cluster/info`, de modo que los clientes pueden descubrirlos durante la ejecución:

```json
{
  "limits": {
    "max_payload_bytes": 2097152,
    "max_memo_bytes": 262144,
    "max_search_attributes": 100,
    "max_search_attribute_key_length": 128,
    "max_search_attribute_value_bytes": 2048,
    "max_operation_name_length": 256,
    "max_pending_activities": 2000,
    "max_pending_children": 2000
  }
}
```

Los errores de validación se devuelven en el sobre de error estándar del plano de control con `reason: "validation_failed"` y un mapa `validation_errors` cuyas claves corresponden al campo que causa el error (`signal_name`, `update_name`, `query_name`, `search_attributes`, `memo`, etc.). Los rechazos por tamaño de carga útil utilizan `reason: "payload_too_large"` y el código de estado `413`.

### Nombres e ID de comandos de workers nativos {#native-worker-command-name-limits}

La tabla muestra límites de almacenamiento en caracteres. También se aplican
las comprobaciones de bytes del runtime descritas abajo. La fila del ID de
workflow corresponde al límite separado de la API de inicio; los campos de
llamadas a hijos tienen límites más estrictos que otros comandos.

| Campo | Máximo de caracteres | Ámbito |
|---|---|---|
| `workflow_id` | 128 | `POST /api/workflows` |
| `activity_type` | 191 | Comandos de actividades |
| `signal_name` | 191 | `open_signal_wait` |
| `condition_key` / `condition_definition_fingerprint` | 191 | `open_condition_wait` |
| `connection` | 255 | Comandos de workers |
| `queue` | 255 | Comandos de workers salvo `start_child_workflow` |
| `workflow_type` | 255 | `continue_as_new` |
| `workflow_type` / `queue` | 191 | `start_child_workflow` |

Los runtimes nativos 3.8.0 y 3.9.1 conservan comprobaciones de bytes UTF-8. `activity_type`, `open_signal_wait.signal_name`, una
`schedule_activity.queue` explícita y `continue_as_new.workflow_type` / `queue`
tienen un límite de análisis de 255 bytes (`422 invalid_request`). Los campos
`workflow_type` y `queue` de un hijo tienen además un límite de 191 bytes que
puede devolver `422 unsupported_child_options`. Por ejemplo, un tipo de
actividad con 128 copias de `é` ocupa 256 bytes y se rechaza aunque solo tenga
128 caracteres. Las nuevas comprobaciones de caracteres no eliminan estos límites de bytes.

El Server nativo 3.9.1 incluye la [corrección publicada](https://github.com/durable-workflow/server/releases/tag/3.9.1#other-changes): rechazos `422 validation_failed` específicos del campo, como `commands.0.activity_type`, antes de escribir. El runtime nativo 3.8.0 no validaba estos límites de caracteres de forma uniforme; SQLite podía guardar nombres demasiado largos sin avisar, mientras otros backends devolvían errores de base de datos. Antes de actualizar, revise tipos de actividad y esperas de señales con nombres de más de 191 caracteres: ahora los comandos nuevos con esos nombres se rechazan. La revisión de los demás identificadores sigue en [Server #607](https://github.com/durable-workflow/server/issues/607). El límite HTTP anterior de 256 bytes para nombres de operaciones es independiente.

### Tamaño de finalización de tarea de workflow {#workflow-task-completion-size}

En el Server nativo 3.6.0 y posteriores, una solicitud que finaliza una tarea de workflow con comandos (`POST /api/worker/workflow-tasks/{id}/complete` y `POST /api/worker/activity-tasks/{id}/continuation/complete`) puede ocupar hasta 16 veces `max_payload_bytes`: 32 MiB con el valor predeterminado de 2 MiB. Sigue a `DW_MAX_PAYLOAD_BYTES` y no tiene un ajuste propio. Los argumentos de cada comando siguen respetando el límite por carga útil dentro de la finalización. El Server PHP 2.x y las versiones nativas anteriores limitan una finalización a un límite de carga útil, como cualquier otra solicitud.

El runtime nativo 3.9.1 publica el presupuesto real como `limits.max_workflow_task_completion_bytes` en cluster info. Mide el cuerpo JSON codificado completo de la solicitud, incluidos envelopes, metadatos y comandos, para ambas rutas de finalización. Use ese valor en vez de inferir un multiplicador a partir de la versión o sumar argumentos decodificados. Los límites por valor y de rutas ordinarias no cambian. El campo no concede permisos adicionales de subida de payloads externos ni de colocación de referencias.

El planificador de finalizaciones de Rust SDK 4.16 respeta un límite positivo publicado incluso si es menor que el ordinario. Si el campo falta, se conserva el fallback conservador; un valor explícitamente mal formado, nulo, cero, negativo o no entero rechaza la planificación antes de subir datos. Las rutas ordinarias ignoran este campo de finalización no utilizado.

Una finalización mayor se rechaza con `413 payload_too_large` y `limit_kind: workflow_task_completion_bytes` antes de registrar nada. Reproducir la tarea genera los mismos comandos, así que reenviar la finalización recibe el mismo rechazo. Cuando PHP SDK 3.17.0 o posterior recibe este rechazo tipado, no reenvía la finalización: el worker hace fallar la ejecución una sola vez con un comando `fail_workflow` cuyo mensaje empieza por `Structural limit exceeded: workflow_task_completion_bytes:` e indica ambos tamaños, y el Server registra el fallo con `failure_category = structural_limit`.

Python SDK 2.17 y Rust SDK 4.15 incluyen el manejo del rechazo tipado. En Server 3.8.0, un control publicado de Python obtuvo `httpx.ReadError` antes de recibir HTTP 413 y dejó el workflow pendiente. El runtime nativo 3.9.1 corrige esa respuesta descartando datos de forma acotada: como máximo 64 MiB de la subida restante durante dos segundos, antes de devolver el rechazo original y cerrar la conexión. Las subidas que superen cualquiera de esos límites aún pueden sufrir errores de transporte.

Python SDK 2.17.1 publicado con Server nativo 3.9.1 cualificado (linux/amd64, SQLite) supera ahora los [controles con el Worker instalado real](https://github.com/durable-workflow/.github/issues/228#issuecomment-6853834512): fan-out de 300 × 10 KB dentro del límite, un único 413 tipado y un único fallo estructural sin actividades parciales para una finalización sobredimensionada, y después una tarea correcta en el mismo Worker. Esto cualifica ese par exacto Python/Server.

Los [controles de PHP SDK 3.18.1 publicado / Server nativo 3.9.1](https://github.com/durable-workflow/.github/issues/228#issuecomment-6855610551) (PHP 8.3.36, linux/amd64, SQLite) también superan 300 × 10 KB sin almacenamiento externo, un único 413 tipado y un fallo estructural sin actividades parciales para una finalización de 60 × 450 KB, y después trabajo nuevo en el mismo Worker. Esto cualifica ese par exacto PHP/Server; Rust 4.16 se cualifica abajo. El cierre entre productos bajo el #228 compartido y la aceptación de claves bajo el #216 compartido siguen siendo independientes.

Para mantener una finalización dentro del límite:

- Divida un fan-out grande en lotes más pequeños repartidos entre tareas de workflow.
- Mueva trabajo a workflows hijos, o use continue-as-new.
- Use almacenamiento externo de payloads solo para ubicaciones admitidas. Los argumentos de comandos de continuación de actividades siguen inline; un permiso de subida de actividad/resultado no autoriza referencias en esos argumentos.

#### Planificación de comandos en Rust {#rust-completion-planning}

Rust SDK 4.16 usa el presupuesto positivo explícito de finalización anunciado por el productor. Los [controles publicados 4.16/native 3.9.1](https://github.com/durable-workflow/sdk-rust/pull/258#issuecomment-6854288671) (linux/amd64, SQLite) superan fan-out inline de 300 × 10 KB sin almacenamiento externo, un lote sobredimensionado de 60 × 450 KB que falla estructuralmente sin actividades parciales y una tarea posterior correcta en el mismo Worker. Sin el campo explícito, los productores antiguos conservan el límite ordinario conservador. El presupuesto mayor no concede nuevos permisos de subida o colocación de referencias; los argumentos de comandos de continuación de actividades siguen inline. Estos controles no cualifican los reintentos con clave del #216 compartido ni la limpieza por timeout nativa.

## Inicialización de Docker {#startup-audit}

| Variable | Valor predeterminado | Propósito | Alias antiguo |
| --- | --- | --- | --- |
| `DW_ENV_AUDIT_STRICT` | `0` | Impide arrancar el contenedor si `env:audit` encuentra variables `DW_*` desconocidas o antiguas. | - |

## Controles del paquete Workflow {#workflow-engine-settings}

| Variable | Valor predeterminado | Propósito | Alias antiguo |
| --- | --- | --- | --- |
| `DW_V2_CONTINUE_AS_NEW_EVENT_THRESHOLD` | `10000` | Número de eventos de historial a partir del que el paquete pide al autor usar continue-as-new. | `WORKFLOW_V2_CONTINUE_AS_NEW_EVENT_THRESHOLD` |
| `DW_V2_CONTINUE_AS_NEW_SIZE_BYTES_THRESHOLD` | `5242880` | Tamaño en bytes del historial serializado a partir del que el paquete pide continue-as-new. | `WORKFLOW_V2_CONTINUE_AS_NEW_SIZE_BYTES_THRESHOLD` |
| `DW_V2_HISTORY_EXPORT_SIGNING_KEY` | sin definir | Clave HMAC opcional para autenticar los archivos de exportación del historial. | `WORKFLOW_V2_HISTORY_EXPORT_SIGNING_KEY` |
| `DW_V2_HISTORY_EXPORT_SIGNING_KEY_ID` | sin definir | Identificador de clave registrado junto con las exportaciones firmadas del historial. | `WORKFLOW_V2_HISTORY_EXPORT_SIGNING_KEY_ID` |
| `DW_V2_UPDATE_WAIT_COMPLETION_TIMEOUT_SECONDS` | `10` | Segundos que Server espera para que una actualización alcance una etapa terminal. | `WORKFLOW_V2_UPDATE_WAIT_COMPLETION_TIMEOUT_SECONDS` |
| `DW_V2_LIMIT_PENDING_ACTIVITIES` | `2000` | Máximo de actividades pendientes del paquete. | `WORKFLOW_V2_LIMIT_PENDING_ACTIVITIES` |
| `DW_V2_LIMIT_PENDING_CHILDREN` | `1000` | Máximo de workflows hijos pendientes del paquete. | `WORKFLOW_V2_LIMIT_PENDING_CHILDREN` |
| `DW_V2_LIMIT_PENDING_TIMERS` | `2000` | Máximo de temporizadores pendientes del paquete. | `WORKFLOW_V2_LIMIT_PENDING_TIMERS` |
| `DW_V2_LIMIT_PENDING_SIGNALS` | `5000` | Máximo de señales pendientes del paquete. | `WORKFLOW_V2_LIMIT_PENDING_SIGNALS` |
| `DW_V2_LIMIT_PENDING_UPDATES` | `500` | Máximo de actualizaciones pendientes del paquete. | `WORKFLOW_V2_LIMIT_PENDING_UPDATES` |
| `DW_V2_LIMIT_PAYLOAD_SIZE_BYTES` | `2097152` | Máximo de bytes por carga del paquete. | `WORKFLOW_V2_LIMIT_PAYLOAD_SIZE_BYTES` |
| `DW_V2_LIMIT_MEMO_SIZE_BYTES` | `262144` | Máximo de bytes del memo de un workflow en el paquete. | `WORKFLOW_V2_LIMIT_MEMO_SIZE_BYTES` |
| `DW_V2_LIMIT_HISTORY_TRANSACTION_SIZE` | `5000` | Máximo de eventos por transacción de historial del paquete. | `WORKFLOW_V2_LIMIT_HISTORY_TRANSACTION_SIZE` |
| `DW_V2_MATCHING_ROLE_QUEUE_WAKE` | `true` | Determina si los workers de cola despiertan el rol de asignación en cada evento Looping. Use `false` para excluir los nodos dedicados a ejecución del despertar por sondeo amplio cuando un daemon dedicado de `php artisan workflow:v2:repair-pass --loop` realiza el barrido. | `WORKFLOW_V2_MATCHING_ROLE_QUEUE_WAKE` |
| `DW_V2_TASK_REPAIR_LOOP_THROTTLE_SECONDS` | `5` | Mínimo de segundos entre pasadas de reparación de tareas por cola. | `WORKFLOW_V2_TASK_REPAIR_LOOP_THROTTLE_SECONDS` |

## Cuotas de payload externo y ajustes S3 {#external-payload-quotas-and-s3}

| Variable | Valor predeterminado | Propósito | Alias anterior |
| --- | --- | --- | --- |
| `DW_EXTERNAL_PAYLOAD_COMPLETION_MAX_BYTES` | `unset` | Bytes distintos entre upload slots inmutables de un completion con lease; sin valor usa `DW_EXTERNAL_PAYLOAD_MAX_BYTES`. | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_COMPLETION_MAX_BYTES` |
| `DW_EXTERNAL_PAYLOAD_MAX_BYTES_PER_NAMESPACE` | `unset` | Bytes acumulados de payloads externos por namespace. Cuenta objetos listos y en curso; sin valor no limita. | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_MAX_BYTES_PER_NAMESPACE` |
| `DW_EXTERNAL_PAYLOAD_MAX_OBJECTS_PER_NAMESPACE` | `unset` | Cantidad de objetos de payload externo por namespace. Cuenta objetos listos y en curso; sin valor no limita. | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_MAX_OBJECTS_PER_NAMESPACE` |
| `DW_EXTERNAL_PAYLOAD_HARD_MAX_BYTES_PER_NAMESPACE` | `unset` | Techo obligatorio de bytes acumulados de payload externo por namespace, incluidas excepciones. | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_HARD_MAX_BYTES_PER_NAMESPACE` |
| `DW_EXTERNAL_PAYLOAD_HARD_MAX_OBJECTS_PER_NAMESPACE` | `unset` | Techo obligatorio de objetos de payload externo por namespace, incluidas excepciones. | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_HARD_MAX_OBJECTS_PER_NAMESPACE` |
| `DW_EXTERNAL_PAYLOAD_NAMESPACE_OVERRIDES` | `{}` | Objeto JSON por namespace con excepciones de cuota `max_bytes` y `max_objects`. | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_NAMESPACE_OVERRIDES` |

## Coordinación, almacenamiento y runtime {#coordination-storage-and-runtime-controls}

| Variable | Valor predeterminado | Propósito | Alias anterior |
| --- | --- | --- | --- |
| `DW_OBSERVABILITY_CONTEXT_ENABLED` | `false` | Activar persistencia y entrega acotadas de trace context y descubrimiento cuando estén instaladas su API y su esquema opcionales. | - |
| `DW_STORAGE_ADMISSION_FILE` | `unset` | Archivo local opcional de observación de presión de almacenamiento, de solo lectura; observaciones inválidas o antiguas bloquean escrituras. | - |
| `DW_STORAGE_ADMISSION_SOURCE` | `unset` | Identidad esperada del recurso de almacenamiento en la observación de admisión. | - |
| `DW_STORAGE_ADMISSION_MAX_AGE_SECONDS` | `15` | Edad máxima de la observación de almacenamiento en segundos, entre 1 y 300. | - |
| `DW_RUNTIME_CREDENTIALS_ENABLED` | `false` | Activar credenciales bearer de runtime duraderas, ligadas al namespace y respaldadas por base de datos, mediante la API admin. | `WORKFLOW_SERVER_RUNTIME_CREDENTIALS_ENABLED` |

## Variables de infraestructura de ejecución {#runtime-infrastructure-variables}

| Grupo | Variables | Uso |
| --- | --- | --- |
| Base de datos | `DB_CONNECTION`, `DB_HOST`, `DB_PORT`, `DB_DATABASE`, `DB_USERNAME`, `DB_PASSWORD`, `DB_SOCKET`, `DB_URL`, `DB_SSLMODE` (`DB_SSL_MODE`), `DB_SSLROOTCERT` (`DB_SSL_ROOT_CERT`), `MYSQL_ATTR_SSL_CA`, juego de caracteres, cotejamiento y claves foráneas | Almacén SQL de estado para tablas de workflows, namespaces, workers y proyecciones. Consulta [TLS de base de datos](#database-tls). |

## TLS de base de datos {#database-tls}

El Server nativo 3.x resuelve estos ajustes igual que PHP 2.x: las mismas entradas, alias, nombres de modo y rechazos. Tiene un único proceso de Server que configurar, además de cualquier comando `schema-upgrade` o de toma de control que se ejecute contra la misma base de datos. En PHP 2.x,
configura los mismos valores TLS en el servidor API, el worker de cola, el
trabajo de inicialización/migración y el planificador. PostgreSQL usa `prefer`
por defecto; MySQL/MariaDB conservan sus valores de conexión si no se indica
modo. Ninguno garantiza una conexión cifrada y autenticada.

| `DB_SSLMODE` | PostgreSQL | MySQL / MariaDB |
| --- | --- | --- |
| `disable` | Sin TLS. | Sin TLS; se rechazan opciones TLS contradictorias. |
| `allow`, `prefer` | TLS oportunista sin garantía de cifrado o identidad. | Rechazados. |
| `require` | Cifrado obligatorio. | Cifrado obligatorio con mysqlnd y OpenSSL. |
| `verify-ca` | Cifrado y cadena de certificados de confianza obligatorios. | Rechazado: PDO mysqlnd no puede verificar solo la cadena sin verificar el hostname. |
| `verify-full` | Cifrado, cadena de confianza y hostname coincidente obligatorios. | Cifrado, cadena de confianza y hostname coincidente obligatorios. |

`DB_SSL_MODE` es alias de `DB_SSLMODE`; `DB_SSL_ROOT_CERT`, de `DB_SSLROOTCERT`.
Para verificar certificados, monta un archivo CA legible en la ruta configurada
en **todos los roles**, incluidas las migraciones. `MYSQL_ATTR_SSL_CA` puede
aportar la CA para `verify-full` explícito en MySQL/MariaDB. Los valores
contradictorios entre nombres canónicos, alias o URL impiden el arranque. TLS
obligatorio requiere un hostname TCP explícito; se rechazan sockets Unix. Los
modos TLS explícitos de MySQL/MariaDB necesitan PDO MySQL con mysqlnd y OpenSSL.

```dotenv
DB_CONNECTION=pgsql
DB_HOST=database.example.com
DB_SSLMODE=verify-full
DB_SSLROOTCERT=/run/database-ca/ca.pem
```

Usa el nombre DNS del certificado. En Helm, configura `externalDatabase.sslMode`
y `externalDatabase.tls.existingSecret` / `caKey`. Crea el Secret antes de instalar
o actualizar; el chart monta su CA en los cuatro roles, incluido el hook de
inicialización. Reinicia los roles persistentes al cambiar el entorno:
la configuración se almacena en caché al arrancar.

## Registros de contenedores {#container-logs}

## Notas de migración {#migration-notes}

Al migrar un despliegue antiguo, cambie primero al nombre público y deje sin definir el nombre antiguo. Si ambos están presentes, los operadores deben considerar el valor `DW_*` y eliminar el nombre antiguo.

```bash
# Before
WORKFLOW_SERVER_AUTH_DRIVER=token
WORKFLOW_SERVER_OPERATOR_TOKEN=operator-secret

# After
DW_AUTH_DRIVER=token
DW_OPERATOR_TOKEN=operator-secret
```

Tras la migración, ejecute la imagen de Server con `DW_ENV_AUDIT_STRICT=1` para detectar variables mal escritas, alias obsoletos y opciones copiadas de procedimientos antiguos.
