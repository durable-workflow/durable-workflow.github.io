---
sidebar_position: 12
tags:
  - observability
  - operations
  - Waterline
keywords:
  - Waterline
  - supervisión de workflows
  - historial duradero
  - telemetría de ejecución
  - acciones disponibles de waterline
  - evidencia solo de diagnóstico
  - estado de reparación
---

# Supervisión {#monitoring}

[Waterline](https://github.com/durable-workflow/waterline) es la interfaz de
operador y API del estado de los workflows.

Waterline se ofrece de tres formas:

- **Incorporado en Server:** Server 3.52.1 y posteriores sirven Waterline desde
  su propio puerto cuando defines `DW_WATERLINE_ENABLED=true`. Es la forma de
  usar Waterline con un [Server autogestionado](./polyglot/server.md). Consulta
  [Incorporado en Server](#built-in-waterline).
- **La imagen de servicio** `durableworkflow/waterline` lee el estado de un
  Server independiente mediante el SDK PHP. Está **obsoleta** desde Server
  3.52.1 y recibe correcciones de seguridad hasta 2027-06-30. Pasa a la
  interfaz incorporada con la [guía de migración](./waterline-migration.md).
- **El paquete Composer** se ejecuta dentro de una aplicación Laravel integrada
  existente y lee su estado duradero dentro del proceso. El paquete 2.x está
  congelado: sigue teniendo soporte y recibe correcciones de seguridad, pero no
  funciones nuevas, y no se elimina nada para los usuarios existentes. Para
  llevar la aplicación y sus ejecuciones a Server, sigue
  [Llevar una aplicación Laravel al modo servicio](./laravel-adoption.md).

El paquete integrado y la imagen de servicio exponen la misma interfaz de
Waterline y las mismas familias de rutas de operador `/waterline/api/...`. La
interfaz incorporada en Server lee en su lugar la propia API de Server. Ninguna
forma combina estados de entornos: cada vista se limita a las ejecuciones de su
entorno y namespace. Para Server autogestionado, las interfaces nativas API, CLI
y SDK de operador siguen disponibles tengas o no Waterline activado. Consulta la
[referencia de la API de Server](./polyglot/server-api-reference.md) para esas
rutas, y la [referencia de la API de operadores de Waterline](./waterline-operator-api.md)
para las rutas y contratos de respuesta del paquete.

Durable Workflow tiene dos planos de observabilidad:

| Plano | Fuente de referencia | Preguntas habituales |
| --- | --- | --- |
| Estado duradero | Base de datos y API del entorno propietario, proyecciones de Waterline y exportación del historial | ¿Arrancó el workflow? ¿Qué ejecución es la actual? ¿Qué señal, actualización, temporizador, actividad, reintento o fallo se confirmó? ¿Qué acción de operador es segura ahora? |
| Telemetría del worker/entorno | Registros del worker de colas, registradores de métricas del SDK, endpoints Prometheus/OpenMetrics y trazas de la aplicación | ¿Sondean los workers? ¿Cuánto duran las tareas? ¿Hay un exportador configurado? ¿Salieron las métricas personalizadas del proceso del worker? |

Waterline no sustituye las métricas de workers. Si una métrica personalizada se
registró en una actividad o en código del worker, recógela en su endpoint de
telemetría. Usa Waterline para relacionar esa señal de ejecución con el historial
duradero y el estado de la ejecución actual.

La configuración de workers y clientes también es independiente de la interfaz
de operador. Usa la [referencia de la API del SDK Go](https://pkg.go.dev/go.durable-workflow.com/sdk),
la [referencia generada de la API del SDK PHP](https://php.durable-workflow.com/api/),
la [referencia de la API del SDK Python](https://python.durable-workflow.com/) o
la [referencia de la API del SDK Rust](https://rust.durable-workflow.com/), junto
con las guías de cada lenguaje, para conectar clientes y workers al entorno
propietario del namespace.

Si la telemetría muestra reclamaciones repetidas, carreras de finalización tardía
o leases atascadas, lee
[Garantías de ejecución e idempotencia](./constraints/execution-guarantees.md)
junto con esta guía. Ese contrato distingue la incertidumbre del transporte con
entrega al menos una vez de los resultados duraderos duplicados, para evitar
conclusiones operativas incorrectas ante evidencia que parece duplicada.

El SDK Go informa los mismos instrumentos compartidos de cliente y worker a un `metrics.Recorder`, y su módulo `otel` independiente los adapta a un meter de OpenTelemetry. Consulta [métricas y logging en Go](./polyglot/go.md#metrics).

Rust SDK **4.7.0 o posterior** ofrece recorders de métricas intercambiables y el adaptador opcional `metrics-prometheus`. El valor predeterminado es no-op; la aplicación controla el endpoint scrape y el ciclo del exporter. Véanse la [configuración Rust y el ejemplo publicado](./polyglot/rust.md#rust-sdk-metrics) para nombres, tags acotados y límites de observación.

## Trazas con OpenTelemetry {#opentelemetry-tracing}

Conecte las solicitudes de la aplicación, las tareas de workflow y los intentos de actividad entre procesos con las trazas opcionales de OpenTelemetry. Elija la configuración del runtime que gestiona sus ejecuciones.

### Aplicaciones Laravel integradas existentes {#embedded-tracing}

Para relacionar los logs de la aplicación con una ejecución de workflow y un
intento de actividad, configura la [integración opcional de trazas del modo embebido (en inglés)](https://github.com/durable-workflow/workflow/blob/main/docs/embedded-tracing.md).
Conserva el contexto W3C entre workers de cola, reintentos y recuperación, y usa
el proveedor OpenTelemetry y los canales de logs de Laravel de tu aplicación.
La guía explica cómo activar las trazas, añadir el tap de logs, ejecutar las
migraciones del esquema y limitar las exportaciones. Revisa el diagrama de spans
y la matriz de capacidades de runtimes y SDKs antes del despliegue.

Para trazar esas mismas ejecuciones en el Server, lleva la aplicación al modo servicio con [Llevar una aplicación Laravel al modo servicio](./laravel-adoption.md) y sigue después [Trazas en modo servicio](#service-mode-tracing).

### Trazas en modo servicio {#service-mode-tracing}

Configure el proveedor, muestreo, propagadores y exportación acotada antes de activar la telemetría del SDK. Consulte los [guía de trazas de Go](./polyglot/go.md#tracing), la [guía PHP](https://php.durable-workflow.com/operate/tracing/), la [guía Python](https://python.durable-workflow.com/telemetry/) o la [API Rust](https://rust.durable-workflow.com/durable_workflow/telemetry/) en inglés.

| Runtime | Límite de propagación |
| --- | --- |
| Server | Con [`DW_OBSERVABILITY_CONTEXT_ENABLED=true`](./polyglot/server-config-reference.md#native-server-3x), el Server acepta el `traceparent` W3C del llamante al iniciar un workflow y en señales, actualizaciones y cancelaciones, y lo entrega en los sondeos de workflows y actividades que lo solicitan. Anuncia `observability_context` en las capacidades de workers de `GET /api/cluster/info`. No conserva `tracestate` ni baggage, y no anuncia la capacidad cuando la autenticación está desactivada. |
| SDK Go | Spans opcionales de tarea e intento mediante el interceptor de trazas del módulo `otel` (`v0.4.0`). El cliente reenvía un trace parent W3C proporcionado explícitamente (`tracecontext.WithTraceParent`), los logs de actividades y workflows llevan los IDs de traza de la ejecución, y el hook experimental `worker.Config.StartWorkflowTrace` pasa el contexto de traza de cada reclamación de workflow al tracer de la aplicación. |
| SDK PHP, Python y Rust | Spans opcionales de tarea/intento y correlación acotada de logs. La propagación duradera exige la capacidad exacta anunciada por el servidor. Si falta o es inválida, se usan trazas de tarea independientes. |

Los identificadores de traza, run, actividad, intento y petición siguen separados. Baggage usa una lista permitida, vacía por defecto; los enlaces no contienen baggage. La aplicación controla proveedores y exportadores. Una terminación abrupta puede perder telemetría; el replay no garantiza exportación exactamente una vez. Use el historial duradero para los resultados de negocio.

## Vistas de Waterline {#waterline-views}

### Vista del panel {#dashboard-view}

![Panel de Waterline](https://raw.githubusercontent.com/durable-workflow/waterline/refs/heads/main/docs/screenshots/dashboard.png)

El panel muestra totales de ejecuciones, contadores recientes y métricas de toda
la flota para ver si el trabajo avanza, se atasca o falla.

Consulta el [ámbito operativo del operador](./operator-operating-envelope.md)
para conocer el contrato de despliegue y procedimientos: qué diagnósticos
bloquean tráfico, cuáles son informativos, cómo se reparte la salud de colas entre
Waterline y la telemetría de workers, y cómo verificar reconstrucción,
exportación y archivado.

### Vista del workflow {#workflow-view}

![Detalle de workflow en Waterline](https://raw.githubusercontent.com/durable-workflow/waterline/refs/heads/main/docs/screenshots/workflow-detail.png)

El detalle muestra la cronología duradera de una ejecución: actividades, señales,
temporizadores y workflows hijos, en orden, con sus entradas, salidas y tiempos.

## Ejecuciones atascadas {#stuck-runs}

Cada ejecución abierta tiene un `liveness_state` que indica qué espera y una frase en `liveness_reason`. Ambos aparecen en el detalle de la ejecución, en las filas de las listas y en las exportaciones del historial.

| Estado | Significado |
| --- | --- |
| `workflow_task_ready`, `activity_task_ready`, `timer_task_ready` | Una tarea está lista para un worker. |
| `workflow_task_leased`, `activity_task_leased`, `timer_task_leased` | Un worker tiene la tarea. |
| `workflow_task_claim_failed`, `activity_task_claim_failed`, `timer_task_claim_failed` | Un worker intentó reclamar la tarea y fue rechazado, por ejemplo por una comprobación de capacidades del backend. |
| `workflow_task_waiting_for_compatible_worker`, `activity_task_waiting_for_compatible_worker`, `timer_task_waiting_for_compatible_worker` | Ningún worker registrado es compatible con la ejecución. |
| `timer_scheduled` | Espera un temporizador. |
| `waiting_for_signal`, `waiting_for_condition`, `waiting_for_child` | Espera una señal, un cambio de condición o un workflow hijo. |
| `activity_running_without_task` | Una actividad se está ejecutando sin tarea abierta. La reparación espera para no ejecutar el trabajo dos veces. |
| `workflow_replay_blocked` | La tarea del workflow no puede reproducir el historial registrado, por ejemplo tras un cambio de código incompatible. La ejecución sigue abierta hasta que se corrija el código. |
| `repair_needed` | La ejecución no tiene una forma fiable de continuar, por ejemplo tras un lease vencido, un despacho fallido o una tarea ausente. Incluye las tareas de workflow en modo servicio que los workers siguen fallando. |
| `closed` | La ejecución está cerrada. |

### Filtro de problemas de tareas {#task-problem-filter}

Las ejecuciones con problemas en tareas de workflow tienen `task_problem = true`. Filtra las listas por `task_problem` (Task Problem en Waterline). `task_problem_badge.code` indica el tipo:

- `replay_blocked` (Task Failure): la tarea del workflow no puede reproducirse.
- `active` (Task Problem): falta trabajo de la tarea del workflow, se está reintentando o no puede entregarse ahora.
- `history` (Task History): la ejecución necesitó antes una reparación de la tarea del workflow o una recuperación de la reproducción.

### Métricas y salud {#stuck-run-metrics}

Las métricas de operador embebidas (`operator_metrics` en las estadísticas de Waterline) cuentan las ejecuciones abiertas en cada estado problemático. Las ejecuciones cerradas no se cuentan.

| Campo | Significado |
| --- | --- |
| `operator_metrics.runs.replay_blocked` | Ejecuciones abiertas en `workflow_replay_blocked`. |
| `operator_metrics.runs.oldest_replay_blocked_at`, `operator_metrics.runs.max_replay_blocked_age_ms` | La última actualización de la ejecución bloqueada más antigua y su antigüedad. |
| `operator_metrics.runs.repair_needed`, `operator_metrics.runs.oldest_repair_needed_at`, `operator_metrics.runs.max_repair_needed_age_ms` | Lo mismo para `repair_needed`. |

La comprobación de salud informativa `replay_blocked_runs` (categoría `correctness`) informa `warning` mientras alguna ejecución abierta esté bloqueada en la reproducción.

El Server nativo informa `replay_blocked` y la comprobación `replay_blocked_runs` desde la 3.6.0.

Desde Workflow 2.27, `operator_metrics.namespace_scope_refusals` cuenta el trabajo que la lista de espacios de nombres permitidos de la aplicación rechazó en los últimos 15 minutos, por espacio de nombres y por ruta. `job` cuenta los jobs en cola omitidos. `repair`, `timeout` y `schedule_tick` cuentan candidatos a reparación, plazos vencidos y programaciones pendientes que quedaron más de dos minutos en un espacio de nombres fuera de la lista. La comprobación de salud consultiva `namespace_scope_refusals` avisa mientras sigan llegando rechazos y se borra 15 minutos después del último. Los contadores se guardan en el almacén de caché predeterminado, así que use un almacén compartido (Redis, base de datos o Memcached) para que el proceso web que sirve la salud vea los contadores de los workers.

### Fallos de tareas de workflow en Server {#workflow-task-failure-metric}

Server informa de las tareas de workflow fallidas en `GET /api/system/metrics`, bajo `metrics.dw_workflow_task_consecutive_failures`:

- `max_consecutive_failures`: el mayor número de intentos entre las tareas de workflow fallidas del espacio de nombres. El primer fallo cuenta como uno.
- `failed_task_count`: cuántas tareas de workflow han fallado.
- `by_workflow_type`: hasta 20 tipos de workflow, primero el `max_consecutive_failures` más alto, cada uno con su propio `max_consecutive_failures` y `failed_task_count`. `suppressed_workflow_type_count` y `suppressed_failed_task_count` cubren el resto.

Alerta cuando `max_consecutive_failures` siga subiendo: una tarea de workflow sigue fallando en los workers en lugar de completarse.

### Reparación {#repair-stuck-runs}

- `workflow_replay_blocked`: despliega código de workflow que pueda reproducir el historial registrado (consulta [Versionado](./features/versioning.md)) y luego repara la ejecución.
- `repair_needed`: repara la ejecución o deja que lo haga el pase de reparación (`workflow:v2:repair-pass` embebido, `dw system:repair-pass` en Server). Server también acepta `POST /api/workflows/{workflowId}/runs/{runId}/repair`.

Consulta [Fallos y recuperación](./failures-and-recovery.md) para saber qué hace la reparación.

### Hallazgos de depuración de ejecuciones en el Server nativo {#native-run-debug-findings}

Abre la ejecución afectada en Waterline y localiza el último evento registrado en su línea de tiempo. Inspecciona esa misma ejecución con `dw debug workflow <workflow-id> --run-id <run-id> --output=json`. Selecciona su namespace en la CLI. `execution.liveness_state` indica las esperas normales y `findings` ayuda a diagnosticar problemas de entrega o recuperación. La salida incluye una muestra limitada del trabajo pendiente.

Consulta primero `diagnostic_status`. En `waiting`, revisa la espera actual y el próximo evento programado para saber si se espera una señal o un temporizador. En `pending_work`, comprueba las tareas listas o bajo lease y sus colas. En `queue_backlog`, revisa la antigüedad del trabajo y la salud de los workers. En `needs_attention`, revisa el hallazgo y los fallos recientes antes de reparar. En `running` o `terminal`, la línea de tiempo muestra el último avance o el resultado.

| Hallazgo | Significado y siguiente paso |
| --- | --- |
| `no_active_pollers` | Hay trabajo pendiente y ningún poller activo en la cola de la ejecución. Comprueba el namespace y la cola, y arranca el worker correspondiente. |
| `pending_workflow_type_unsupported` | El tipo de workflow pendiente no figura entre los registros de pollers activos. Comprueba el nombre exacto, incluidas mayúsculas y minúsculas, y registra un worker en la cola indicada. |
| `pending_activity_queue_without_active_pollers` | La cola propia de la actividad carece de pollers activos. Arranca allí un worker de actividades. |
| `pending_activity_type_unsupported` | Los pollers activos de la cola de la actividad anuncian otros tipos. Registra el tipo indicado en esa cola. |
| `eligible_worker_slots_busy` | Todos los workers elegibles comunicaron recientemente cero slots libres para esa clase de tarea. En Waterline, abre los detalles completos y el diagnóstico de la ejecución. En la CLI, consulta la cola, el tipo y el número de workers del hallazgo. Revisa el trabajo en curso y añade un worker compatible si persiste el retraso. |
| `expired_leases` | La cola contiene leases vencidos. Antes de reparar, comprueba la salud del worker y los leases y fallos de las tareas afectadas. |
| `task_problem` | La ejecución tiene un problema activo con una tarea de workflow. Inspecciona la tarea pendiente y sus fallos recientes. |
| `task_recovery_history` | Se registró la recuperación de un problema anterior con una tarea de workflow. Consulta ese historial y comprueba el estado actual. |
| `repair_attention` | La ejecución necesita reparación. Revisa el trabajo ausente o fallido y sigue el procedimiento de reparación anterior. |
| `workflow_replay_blocked` | Una tarea de workflow no puede reproducir su historial. Restaura código compatible y repara la ejecución seleccionada. |
| `no_compatible_worker` | La tarea requiere un marcador de compatibilidad que ningún worker activo de la cola anuncia. Restaura un worker que anuncie el marcador indicado. |
| `no_update_capable_worker` | Una tarea lista lleva una actualización aceptada, pero ningún worker activo del tipo de la ejecución en su cola puede tomarla. `update_fleet_reason` indica qué les falta: `update_capability_missing` (ninguno anuncia `workflow_updates`), `protected_update_capability_missing` (ninguno acepta argumentos de actualización protegidos) o `update_not_declared` (ninguno declara el nombre de la actualización). Inicia un worker que registre el manejador de la actualización. Server 3.71.0 y posteriores lo informan. |
| `workflow_build_draining` | La tarea requiere un build retirado del despacho. Reanuda el build si debe recibir trabajo y comprueba que un worker compatible consulte la cola. |
| `no_eligible_workflow_worker` | Ningún worker activo atiende el build y el tipo de la tarea. Inicia un worker compatible y comprueba su registro y sus consultas a la cola. |
| `workflow_definition_routing_blocked` | La tarea lista carece de una ruta de definición de workflow elegible. Revisa los requisitos de enrutamiento de la ejecución y las definiciones anunciadas en la cola. |

El hallazgo requiere informes recientes de todos los workers elegibles. Los informes antiguos o ausentes dejan la capacidad sin confirmar. En PHP Server 2.x, usa `dw task-queue:describe <queue> --json` para identificar la admisión `throttled` y el límite agotado de leases o despachos. El Server nativo 3.x usa la concurrencia de los workers para estas tareas. [Admisión en colas](./polyglot/task-queue-admission.md)

## Despliegue y acceso a Waterline {#waterline-deployment-and-access}

### Incorporado en Server {#built-in-waterline}

Server 3.52.1 y posteriores incluyen Waterline. Está desactivado de forma
predeterminada. Actívalo con un solo ajuste en Server:

```dotenv
DW_WATERLINE_ENABLED=true
```

Abre `https://<server>/waterline/` e inicia sesión con un token de Server.
Define `DW_WATERLINE_PATH` para servirlo en otra ruta absoluta, como
`/ops/waterline`. Todas las imágenes publicadas de Server incluyen la interfaz;
añade unos 283 KiB al binario.

- **Inicio de sesión:** cada persona pega un token `viewer`, `operator` o
  `admin`, o una credencial de runtime con uno de esos roles. Server lo
  intercambia por una cookie de sesión `HttpOnly` y nunca almacena el token. Un
  viewer (`DW_VIEWER_TOKEN`) lee todas las páginas y ejecuta consultas de
  workflows; los cambios requieren un rol operator o admin. Las credenciales de
  workers y de métricas no pueden iniciar sesión.
- **Las sesiones** duran como máximo `DW_WATERLINE_SESSION_TTL_SECONDS` (8 horas
  por defecto) y terminan tras `DW_WATERLINE_SESSION_IDLE_SECONDS` sin uso (30
  minutos por defecto). Se guardan en la base de datos de Server, así que
  cualquier nodo las acepta.
- **Origen:** sirve Waterline en un origen propio, detrás de un proxy que
  termine TLS y reenvíe la ruta sin cambios. Mantén
  `DW_WATERLINE_COOKIE_SECURE=true` salvo que los navegadores accedan por HTTP
  sin cifrar en una máquina de desarrollo.
- **Solo en inglés:** la interfaz incorporada no tiene otros idiomas.
- **Sin hosts externos:** no carga nada de una CDN ni de ningún otro host, así
  que funciona en redes aisladas, y no envía telemetría.

La [referencia de Server](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#operator-ui-waterline)
describe el comportamiento completo, incluidos los proxies inversos y la API de
sesión. Para dejar la imagen de servicio, sigue
[Migrar a Waterline incorporado en Server](./waterline-migration.md).

### Aplicaciones Laravel integradas existentes {#embedded-laravel}

Una aplicación que ejecuta la biblioteca de workflows integrada instala junto a
ella el paquete Composer congelado de Waterline y ejecuta sus migraciones.
Cuando la aplicación [pase al modo servicio](./laravel-adoption.md), usa en su
lugar [Waterline incorporado en Server](#built-in-waterline). Consulta
[durable-workflow/waterline](https://github.com/durable-workflow/waterline)
para la guía completa de instalación y configuración.

El modo integrado usa la conexión de base de datos, middleware de rutas, control
de autenticación y paquete Workflow de la aplicación anfitriona. Opera la
aplicación Laravel, workers de colas, programador, migraciones y recursos de
Waterline como una sola unidad de despliegue. La
[referencia de la API de operadores de Waterline](./waterline-operator-api.md#installation)
incluye el comando Composer actual y el paso de publicación de recursos.

### Permisos de operadores en modo integrado {#embedded-waterline-operator-permissions}

Estos controles opcionales requieren **Waterline 2.13.0**. Mantenga el gate de visualización `viewWaterline`: los gates de acciones no conceden acceso de lectura. De forma predeterminada, quienes pueden ver Waterline integrado pueden usar sus acciones de operador; los ajustes son opcionales y conservan ese comportamiento cuando no se configuran. Revise `composer.lock`: este mínimo de la función no actualiza la combinación de instalación seleccionada por separado, cuyos comandos pueden fijar un paquete anterior sin estos controles.

Para impedir escrituras de operador a todos los usuarios, establezca `'read_only' => true` en `config/waterline.php`, o vincule `WATERLINE_READ_ONLY=true` mediante la configuración del host antes de reconstruir la caché. La visualización, exportación de historial, consultas y vistas/preferencias personales conservan su autorización existente. Esto no detiene los workers del host ni cambia los permisos directos del SDK/Server.

Para separar los permisos por usuario, defina gates de Laravel en un service provider y asigne cada grupo de acciones que quiera restringir. Los nombres de permisos siguientes pertenecen a la política de su aplicación:

```php
use Illuminate\Support\Facades\Gate;

Gate::define('waterline-messages', fn ($user) => $user->can('support-workflows'));
Gate::define('waterline-operations', fn ($user) => $user->can('operate-workflows'));
```

Incorpore esta configuración a `config/waterline.php`:

```php
'authorization' => [
    'gates' => [
        'messages' => 'waterline-messages',
        'repair' => 'waterline-operations',
        'cancel' => 'waterline-operations',
        'terminate' => 'waterline-operations',
        'archive' => 'waterline-operations',
        'schedules' => 'waterline-operations',
    ],
],
```

`messages` abarca señales y actualizaciones; `schedules` abarca pausa, reanudación, activación, backfill y eliminación. Cada gate recibe el usuario actual del host y, opcionalmente, la petición HTTP como segundo argumento. Una asignación nula u omitida conserva el acceso predeterminado. Un gate configurado debe existir y autorizar al usuario; una configuración inválida rechaza la acción. Se aplican las reglas normales de invitados y `Gate::before`, pero el modo global de solo lectura prevalece incluso sobre excepciones de administrador. Ningún gate evita las restricciones del namespace o runtime.

Despliegue la configuración resuelta del host y reconstruya su caché con `php artisan config:cache`; cambiar solo el entorno no actualiza ajustes en caché o literales. Instale el paquete cualificado y publique sus assets correspondientes mediante los [pasos de instalación](./waterline-operator-api.md#installation). Las escrituras denegadas devuelven HTTP 403 con `reason=waterline_action_forbidden` o `reason=waterline_read_only` y una `capability`. La interfaz oculta controles de ejecución no disponibles y explica las acciones/controles de programación deshabilitados; el backend también protege las URL de mutación antiguas y de ejecución exacta.

Son **controles de usuarios del host integrado**. El modo servicio mantiene `WATERLINE_ACCESS_MODE=read_only` y los permisos del token upstream en lugar de gates Laravel del host.

### Servicio Waterline {#waterline-service}

:::warning Obsoleta

La imagen de servicio `durableworkflow/waterline` está obsoleta desde Server
3.52.1. Recibe correcciones de seguridad hasta 2027-06-30 y después deja de
tener soporte. Usa en su lugar [Waterline incorporado en Server](#built-in-waterline)
y sigue la [guía de migración](./waterline-migration.md), que asigna cada ajuste
`WATERLINE_*`. El paquete Composer integrado no está obsoleto.

:::

La imagen publicada contiene su propio entorno PHP y Laravel. No requiere PHP,
Composer ni el paquete Workflow en la máquina anfitriona y nunca se conecta a la
base de datos del servidor independiente.

Este ejemplo limita Waterline a la interfaz de bucle local en el puerto `8080`,
persiste su estado de interfaz en un volumen con nombre y lo conecta a un namespace:

```bash
export WATERLINE_SERVER_ENDPOINT=https://workflow.example.com
export WATERLINE_SERVER_TOKEN=replace-with-a-server-token

docker run --detach \
  --name waterline \
  --restart unless-stopped \
  --publish 127.0.0.1:8080:8080 \
  --volume waterline-data:/data \
  --env WATERLINE_SERVER_ENDPOINT \
  --env WATERLINE_SERVER_TOKEN \
  --env WATERLINE_NAMESPACE=orders \
  --env WATERLINE_ACCESS_MODE=read_only \
  --env WATERLINE_ALLOW_UNAUTHENTICATED=true \
  --env APP_URL=https://waterline.example.com \
  durableworkflow/waterline:%%artifact.waterlineVersion%%
```

Use la imagen 2.16.0 o posterior. La imagen 2.14.0, y la imagen 2.15.0 que se publicó en Docker Hub pero nunca se anunció, incluyen Symfony 7.4.21, afectado por CVE-2026-118514 y CVE-2026-118516. Un Waterline integrado usa los paquetes Symfony de su propia aplicación, así que actualícelos allí.

Abre `/waterline` mediante la URL de `APP_URL`. La imagen escucha en el puerto
interno `8080`. Configura `PORT` solo si cambias ese puerto deliberadamente.
`WATERLINE_PATH` cambia el prefijo de URL predeterminado `waterline`.
El repositorio también publica una
[definición de servicio Docker Compose](https://github.com/durable-workflow/waterline/blob/main/deploy/docker-compose.service.yml)
con el mismo límite de conexión.

El modo servicio tiene dos capas independientes de autenticación:

1. `WATERLINE_SERVER_TOKEN` es la credencial bearer que usa Waterline cuando el
   SDK PHP llama a `WATERLINE_SERVER_ENDPOINT`. Observar workflows, workers,
   colas y programaciones requiere un rol de operador del servidor. La salud y
   las métricas de operador del servidor pueden requerir un rol de administrador.
2. El acceso del navegador y de la API de Waterline es el límite de entrada del
   despliegue. La imagen autónoma no tiene un directorio de usuarios Laravel
   anfitrión. Por tanto, `WATERLINE_ALLOW_UNAUTHENTICATED=true` solo debe usarse
   tras un proxy inverso que autentique, o en una interfaz privada como el bucle
   local anterior. Déjalo en `false` salvo que exista ese límite de autenticación.

Configura `WATERLINE_NAMESPACE` con el namespace que se quiere inspeccionar.
Waterline lo envía en todas las peticiones SDK. `WATERLINE_ACCESS_MODE=read_only`
es el valor predeterminado y bloquea mutaciones en Waterline. Usa `operator` solo
con un token del servidor autorizado para los comandos necesarios.

El volumen `/data` contiene vistas guardadas, preferencias de visualización y
estado de Laravel propiedad de Waterline. Por defecto usa una base de datos
SQLite en `/data/waterline.sqlite`. Nunca contiene el historial de workflows del
servidor. Usa `DATABASE_URL` o las opciones normales `DB_*` si el estado propio
de Waterline debe estar en MySQL o PostgreSQL.

#### Salud y métricas {#health-and-metrics}

Usa estas sondas para responder a preguntas diferentes:

| Interfaz | Qué demuestra |
| --- | --- |
| `GET /up` | El proceso HTTP de Waterline arrancó y responde. La comprobación de salud Docker de la imagen usa esta ruta. |
| `GET /waterline/api/v2/health` | Waterline puede reunir datos de salud del servidor, registros de workers y colas de tareas limitados al namespace mediante el SDK PHP. |
| `GET /waterline/api/stats` | Totales del panel y resumen de operador respaldado por el servidor que usa Waterline. |
| `GET /api/system/health` y `GET /api/system/operator-metrics` del servidor | Contratos nativos de salud y operador del servidor, independientes de Waterline. |

Trata `/waterline/api/stats` como JSON de operador, no como endpoint de recogida
de Prometheus. Métricas SDK, registros, trazas y telemetría personalizada siguen
procediendo de los procesos de workers. Si `/up` funciona pero salud o estadísticas
no están disponibles, revisa la conexión al servidor, autorización, namespace o
capacidades del SDK, en vez de asumir que falló el proceso de Waterline.

#### Visibilidad de workflows y acciones de operador {#workflow-visibility-and-operator-actions}

En modo servicio, listas, detalle de ejecución seleccionada, exportación,
programaciones, estado de workers, evidencia de colas, señales, actualizaciones,
consultas, reparación, cancelación, terminación y archivado se proyectan desde
el servidor configurado mediante el SDK PHP. Las rutas siguen las estructuras de
la [referencia de la API de operadores de Waterline](./waterline-operator-api.md).
Los contratos del servidor siguen documentados en la
[referencia de la API de Server](./polyglot/server-api-reference.md).

Waterline solo muestra el namespace configurado y las ejecuciones del servidor
conectado. Las ejecuciones integradas siguen visibles en su Waterline integrado,
y las gestionadas por Server en el despliegue de servicio o sus interfaces
nativas. Cambiar el backend de Waterline no migra ni combina ejecuciones.

#### Límites de diagnóstico de problemas {#troubleshooting-boundaries}

| Síntoma | Límite que se debe comprobar |
| --- | --- |
| El contenedor termina antes de servir `/up` | Comprueba `WATERLINE_SERVER_ENDPOINT`, permisos de escritura en `/data`, un `PORT` válido, configuración de base de datos y registros acotados de migración inicial. |
| Waterline devuelve `401` o `403` desde una vista respaldada por Server | Comprueba `WATERLINE_SERVER_TOKEN` y su rol. Un rechazo de entrada de Waterline es un problema independiente del proxy o de `WATERLINE_ALLOW_UNAUTHENTICATED`. |
| Una ruta de mutación devuelve `waterline_read_only` | Conserva el modo de solo lectura o establece explícitamente `WATERLINE_ACCESS_MODE=operator`. El token debe autorizar el comando igualmente. |
| Faltan workflows esperados | Confirma `WATERLINE_NAMESPACE`, el endpoint y qué entorno aceptó el inicio. Waterline no busca en otros namespaces ni entornos integrados. |
| `/up` funciona pero salud, estadísticas o una vista indican una capacidad no disponible | Verifica el servidor directamente con API o CLI. Después comprueba roles y que la combinación publicada Waterline/SDK PHP expone el método necesario. |
| Una ruta del catálogo de servicios indica `backend_capability_unavailable` | El modo servicio no refleja el catálogo integrado de Waterline entre namespaces. Usa los endpoints y API nativos de servicios del servidor conectado. |
| Falta una métrica personalizada en Waterline | Inspecciona el exportador del worker. Waterline informa de hechos operativos duraderos, no de métricas arbitrarias de procesos. |

### Banner de entorno {#waterline-environment-banner}

Distinga las pestañas de producción y otros entornos con el banner de Waterline. Waterline incorporado en Server lee `DW_WATERLINE_ENV_NAME` y `DW_WATERLINE_ENV_COLOR`, y el color es un nombre: `blue`, `green`, `orange`, `purple`, `red`, `yellow` o `neutral`. La [guía de migración](./waterline-migration.md#environment-badge-colors) convierte los valores hexadecimales siguientes a esos nombres.

Estas variables funcionan en Laravel integrado y en la imagen de servicio independiente:

```dotenv
WATERLINE_ENV_NAME=production
WATERLINE_ENV_COLOR="#dc3545"
```

`WATERLINE_ENV_COLOR` selecciona una paleta fija compatible con CSP:

| Valor aceptado | Color del banner |
| --- | --- |
| `#0d6efd` o `#2563eb` | Azul |
| `#198754` o `#28a745` | Verde |
| `#6f42c1` o `#7746ec` | Morado |
| `#dc3545` | Rojo |
| `#fd7e14` | Naranja |
| `#ffc107` | Amarillo |

Los demás valores se muestran en gris neutro, incluidos colores hex válidos como `#ff0000`. Use un valor de la tabla para obtener el color deseado.

En Laravel integrado, los valores resueltos de `env_name` y `env_color` en `config/waterline.php` son los que mandan. La configuración publicada puede sobrescribir los valores basados en entorno. Tras modificarlos, reconstruya la caché de configuración de la aplicación mediante su despliegue habitual:

```bash
php artisan config:cache
```

Si el banner difiere de `.env`, inspeccione la configuración resuelta de Waterline. La caché sigue vigente hasta reconstruirla. En modo servicio independiente, actualice el entorno del despliegue de Waterline y vuelva a crear o desplegar su contenedor para cargar los nuevos valores. Son ajustes visuales de Waterline; aplíquelos al servicio Waterline descrito arriba.

## API de listas y detalle {#list-and-detail-api}

Las listas (`/waterline/api/flows/{bucket}`) y el detalle de ejecución seleccionada
(`/waterline/api/flows/{id}`) devuelven contratos JSON tipados consumibles por
paneles o scripts propios. La
[referencia de la API de operadores de Waterline](./waterline-operator-api.md)
documenta los endpoints, familias de campos, exportación, acciones disponibles,
programaciones, vistas guardadas, preferencias y contrato de acciones de operador.

### Contrato de acciones disponibles {#actionability-contract}

Waterline anota las filas de listas, respuestas de detalle y exportaciones con
un contrato versionado de acciones disponibles. Los consumidores deben usar
`actionability_contract.schema = waterline.actionability` y
`actionability_contract.version = 1` como identificador de los campos siguientes.

`actionability` a nivel de ejecución indica si la ejecución seleccionada se puede reparar:

| Campo | Significado |
| --- | --- |
| `repair_state` | Uno de `repairable`, `blocked`, `not_needed` o `unknown`. |
| `repairable` | Abreviatura booleana de `repair_state = repairable`. |
| `blocked_reason` | Código de motivo estable cuando `repair_state = blocked`. |
| `status_bucket` | Grupo de Waterline que determinó la decisión de la ejecución. |
| `closed_reason` | Motivo duradero de cierre si la ejecución está cerrada. |
| `task_problem` | Si Waterline detectó un problema de tarea en la ejecución. |
| `diagnostic_only_evidence` | Verdadero cuando al menos una fila de evidencia hija informa pero no es fuente de reanudación. |

Las filas de evidencia bajo `activities`, `waits`, `timers`, `exceptions`, `logs`
y las entradas de cronología/exportación pueden incluir su propio bloque `actionability`:

| Campo | Significado |
| --- | --- |
| `state` | `actionable` cuando la fila es fuente válida de reparación; de lo contrario, `diagnostic_only`. |
| `repair_source` | Verdadero solo para filas respaldadas por una fuente autorizada reparable. |
| `diagnostic_only` | Verdadero cuando la fila no debe usarse como fuente de reanudación. |
| `history_authority` | Autoridad de origen, como `typed_history`, `mutable_open_fallback`, `failure_row_fallback` o `unsupported_terminal_without_history`. |
| `history_unsupported_reason` | Código estable de motivo para historial alternativo no admitido. |

La automatización debe habilitar reparación, reanudación y reproducción según
`actionability.repair_state`, `actionability.repairable` y el
`actionability.repair_source` de cada fila. Una fila con `diagnostic_only = true`
nunca es una fuente duradera de reanudación, aunque contenga metadatos útiles de
fallo o recuperación alternativa. Las filas con
`history_authority = unsupported_terminal_without_history` son solo diagnósticas:
explican el bloqueo pero no demuestran suficiente historial tipado para
reconstruir el progreso con seguridad.

## Acciones del plano de control desde Waterline {#control-plane-actions-from-waterline}

Los operadores pueden cancelar, terminar, reparar y archivar workflows desde
el detalle. Cada acción corresponde a un `POST` sobre el mismo identificador de
ejecución y devuelve `200` con el estado resultante, o `409` si no es válida para
el estado actual.

Waterline incorporado en Server envía cada comando a Server con la sesión
iniciada. El rol de la sesión determina qué comandos ofrece, y Server comprueba
cada petición.

En la imagen de servicio, Waterline reenvía comandos admitidos mediante el SDK PHP.
Las mutaciones requieren tanto `WATERLINE_ACCESS_MODE=operator` como una
credencial del servidor autorizada para el comando. Sin Waterline, los operadores
siempre pueden usar directamente la API o la CLI del servidor.

Los clientes no configuran una credencial de conexión
de Waterline a Server para la interfaz gestionada.

## Guías relacionadas {#related-guides}

- [Migrar a Waterline incorporado en Server](./waterline-migration.md)
  sustituye a la imagen de servicio obsoleta.
- [Garantías de ejecución e idempotencia](./constraints/execution-guarantees.md)
  explica el contrato de reproducción, reintento, vencimiento de leases y
  resultados duraderos que determina la evidencia del operador.
- [Ámbito operativo del operador](./operator-operating-envelope.md) reúne salud,
  colas, reconstrucción, exportación, archivado y topología en un contrato.
- [Fallos y recuperación](./failures-and-recovery.md) explica el agotamiento de
  reintentos, fallos no reintentables, tiempos de espera y reparaciones que
  aparecen en el panel.
- [Desarrollo asistido por IA](./ai-assisted-development.md) identifica los
  contratos de Server, Waterline, CLI y formatos para LLM que deben usar los agentes
  al diagnosticar el estado de workflows.
