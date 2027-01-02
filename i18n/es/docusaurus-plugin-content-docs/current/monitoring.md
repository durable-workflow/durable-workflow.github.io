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
  - estado de reparación
---

# Supervisión {#monitoring}

[Waterline](#built-in-waterline) es la página web del Server para ver el estado de
los workflows. Forma parte del Server y se activa con `DW_WATERLINE_ENABLED=true`. La
[CLI](./polyglot/cli.mdx) y la
[API de Server](./polyglot/server-api-reference.md) muestran los mismos datos, esté
Waterline activado o no.

Durable Workflow tiene dos planos de observabilidad:

| Plano | Fuente de referencia | Preguntas habituales |
| --- | --- | --- |
| Estado duradero | La API del Server, Waterline y la exportación del historial | ¿Arrancó el workflow? ¿Qué ejecución es la actual? ¿Qué señal, actualización, temporizador, actividad, reintento o fallo se confirmó? ¿Qué acción de operador es segura ahora? |
| Telemetría del worker/entorno | Registros del worker de colas, registradores de métricas del SDK, endpoints Prometheus/OpenMetrics y trazas de la aplicación | ¿Sondean los workers? ¿Cuánto duran las tareas? ¿Hay un exportador configurado? ¿Salieron las métricas personalizadas del proceso del worker? |

Waterline no sustituye las métricas de workers. Si una métrica personalizada se
registró en una actividad o en código del worker, recógela en su endpoint de
telemetría. Usa Waterline para relacionar esa señal de ejecución con el historial
duradero y el estado de la ejecución actual.

La configuración de workers y clientes también es independiente de la interfaz
de operador. Usa la [referencia de la API del SDK Go](https://pkg.go.dev/go.durable-workflow.com/sdk),
la [referencia generada de la API del SDK PHP](https://php.durable-workflow.com/api/),
la [referencia de la API del SDK Python](https://python.durable-workflow.com/),
la [referencia de la API del SDK Rust](https://rust.durable-workflow.com/) o
la [referencia de la API del SDK TypeScript](https://typescript.durable-workflow.com/), junto
con las guías de cada lenguaje, para conectar clientes y workers al entorno
propietario del namespace.

Si la telemetría muestra reclamaciones repetidas, carreras de finalización tardía
o leases atascadas, lee
[Garantías de ejecución e idempotencia](./constraints/execution-guarantees.md)
junto con esta guía. Ese contrato distingue la incertidumbre del transporte con
entrega al menos una vez de los resultados duraderos duplicados, para evitar
conclusiones operativas incorrectas ante evidencia que parece duplicada.

El SDK Go informa los mismos instrumentos compartidos de cliente y worker a un `metrics.Recorder`, y su módulo `otel` independiente los adapta a un meter de OpenTelemetry. Consulta [métricas y logging en Go](https://go.durable-workflow.com/sdk/metrics/#Recorder).

El SDK de Rust ofrece recorders de métricas intercambiables y el adaptador opcional `metrics-prometheus`. El valor predeterminado es no-op; la aplicación controla el endpoint scrape y el ciclo del exporter. Véanse la [configuración Rust y el ejemplo publicado](https://rust.durable-workflow.com/durable_workflow/guide/observing/index.html#metrics) para nombres, tags acotados y límites de observación.

## Trazas con OpenTelemetry {#opentelemetry-tracing}

Conecte las solicitudes de la aplicación, las tareas de workflow y los intentos de actividad entre procesos con las trazas opcionales de OpenTelemetry. Elija la configuración del runtime que gestiona sus ejecuciones.

### Configurar las trazas {#set-up-tracing}

Configure el proveedor, muestreo, propagadores y exportación acotada antes de activar la telemetría del SDK. Consulte los [guía de trazas de Go](https://go.durable-workflow.com/sdk/otel/), la [guía PHP](https://php.durable-workflow.com/operate/tracing/), la [guía Python](https://python.durable-workflow.com/telemetry/) o la [API Rust](https://rust.durable-workflow.com/durable_workflow/telemetry/) en inglés.

| Runtime | Límite de propagación |
| --- | --- |
| Server | Con [`DW_OBSERVABILITY_CONTEXT_ENABLED=true`](./polyglot/server-config-reference.md#native-server-3x), el Server acepta el `traceparent` W3C del llamante al iniciar un workflow y en señales, actualizaciones y cancelaciones, y lo entrega en los sondeos de workflows y actividades que lo solicitan. Anuncia `observability_context` en las capacidades de workers de `GET /api/cluster/info`. No conserva `tracestate` ni baggage, y no anuncia la capacidad cuando la autenticación está desactivada. |
| SDK Go | Spans opcionales de tarea e intento mediante el interceptor de trazas del módulo `otel`. El cliente reenvía un trace parent W3C proporcionado explícitamente (`tracecontext.WithTraceParent`), los logs de actividades y workflows llevan los IDs de traza de la ejecución, y el hook experimental `worker.Config.StartWorkflowTrace` pasa el contexto de traza de cada reclamación de workflow al tracer de la aplicación. |
| SDK PHP, Python y Rust | Spans opcionales de tarea/intento y correlación acotada de logs. La propagación duradera exige la capacidad exacta anunciada por el servidor. Si falta o es inválida, se usan trazas de tarea independientes. |

Los identificadores de traza, run, actividad, intento y petición siguen separados. Baggage usa una lista permitida, vacía por defecto; los enlaces no contienen baggage. La aplicación controla proveedores y exportadores. Una terminación abrupta puede perder telemetría; el replay no garantiza exportación exactamente una vez. Use el historial duradero para los resultados de negocio.

## Vistas de Waterline {#waterline-views}

### Vista del panel {#dashboard-view}

![Panel de Waterline](https://raw.githubusercontent.com/durable-workflow/waterline/refs/heads/main/docs/screenshots/dashboard.png)

El panel muestra totales de ejecuciones, contadores recientes y métricas de toda
la flota para ver si el trabajo avanza, se atasca o falla.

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
| `workflow_task_claim_failed`, `activity_task_claim_failed`, `timer_task_claim_failed` | El Server [no pudo entregar la tarea a un worker](#hand-out-failed). |
| `workflow_task_waiting_for_compatible_worker`, `activity_task_waiting_for_compatible_worker`, `timer_task_waiting_for_compatible_worker` | Ningún worker registrado es compatible con la ejecución. |
| `timer_scheduled` | Espera un temporizador. |
| `waiting_for_signal`, `waiting_for_condition`, `waiting_for_child` | Espera una señal, un cambio de condición o un workflow hijo. |
| `waiting_for_unknown` | No hay nada abierto que el Server conozca, por ejemplo, porque un workflow de TypeScript espera una promesa propia. Una señal o una actualización hace seguir la ejecución. |
| `activity_running_without_task` | Una actividad se está ejecutando sin tarea abierta. La reparación espera para no ejecutar el trabajo dos veces. |
| `workflow_replay_blocked` | El código del workflow no encaja con la ejecución: [no puede reproducir el historial](./features/versioning.md#blocked-run) o [pide algo no válido](#invalid-step). El Server lo vuelve a intentar por sí solo. |
| `repair_needed` | La ejecución no tiene una forma fiable de continuar, por ejemplo tras un lease vencido, un despacho fallido o una tarea ausente. Incluye las tareas de workflow que los workers siguen fallando. |
| `closed` | La ejecución está cerrada. |

### Una tarea que el Server no puede entregar {#hand-out-failed}

Si no se puede leer algo que está guardado para un workflow, el Server no puede entregar
su tarea a un worker. Los demás workflows continúan. El Server vuelve a intentarlo por sí
solo, con cinco minutos de pausa como máximo. `dw workflow:describe <workflow-id>` y Waterline
dicen qué falla y cuándo será el próximo intento.

**Qué hacer:** si sigue así, termina el workflow con `dw workflow:terminate <workflow-id>`.

En la API del Server, `task_attention` de la ejecución dice lo mismo, con el `reason`
`task_hand_out_failed`. Las ejecuciones cuyo código no encaja tienen ahí
`workflow_replay_blocked`, y aquellas cuyos workers pierden la tarea una y otra vez,
`workflow_task_lease_lost`. `GET /api/workflows?task_attention=true` las muestra todas.

### Un workflow cuyo código pide algo no válido {#invalid-step}

Por ejemplo, una actividad con un límite de tiempo de 0, o un texto en un atributo de búsqueda de
tipo `int`. Ninguna repetición puede hacer válido un paso así. El workflow no falla: se queda
parado y dice qué campo está mal y por qué. `dw workflow:describe <workflow-id>` y Waterline lo
muestran, y en la API del Server es el `message` de `task_attention`:

> The run_timeout_seconds of the child workflow "shipping.parcel" must be a whole number of at least 1. It is 0.

**Qué hacer:** corrige el código y despliégalo. El workflow continúa desde donde está. El Server
vuelve a intentarlo por sí solo, con cinco minutos de pausa como máximo. Para intentarlo
enseguida, usa `dw workflow:repair <workflow-id>`. Las actividades locales que habían terminado
antes del paso no válido no se ejecutan otra vez.

Verás lo mismo en otros dos casos:

- **Un worker no puede leer un valor registrado,** por ejemplo una señal cuyo tipo ha cambiado.
- **La misma tarea ha fallado cinco veces seguidas,** sea cual sea el error. Puede que el propio SDK
  haya rechazado un paso no válido, o que no esté disponible un servicio que el workflow necesita.

**Un nombre no puede empezar ni terminar con un espacio.** Vale para los tipos de actividad, los
tipos de workflow hijo, las claves de condición, los ID de cambio como `patched("fix ")`, los
nombres de una operación de servicio, y el nombre y los ID de una señal a otro workflow.

### Filtro de problemas de tareas {#task-problem-filter}

Las ejecuciones con problemas en tareas de workflow tienen `task_problem = true`. Filtra las listas por `task_problem` (Task Problem en Waterline). `task_problem_badge.code` indica el tipo:

- `replay_blocked` (Task Failure): el código del workflow no encaja con la ejecución.
- `active` (Task Problem): falta trabajo de la tarea del workflow, se está reintentando o no puede entregarse ahora.
- `history` (Task History): la ejecución necesitó antes una reparación de la tarea del workflow o una recuperación de la reproducción.

### Métricas y salud {#stuck-run-metrics}

`dw system:operator-metrics` cuenta las ejecuciones abiertas en cada estado problemático. Las ejecuciones cerradas no se cuentan.

| Campo | Significado |
| --- | --- |
| `operator_metrics.runs.replay_blocked` | Ejecuciones abiertas en `workflow_replay_blocked`. |
| `operator_metrics.runs.oldest_replay_blocked_at`, `operator_metrics.runs.max_replay_blocked_age_ms` | Desde cuándo está bloqueada la ejecución que lleva más tiempo bloqueada, y cuánto tiempo lleva. |
| `operator_metrics.runs.repair_needed`, `operator_metrics.runs.oldest_repair_needed_at`, `operator_metrics.runs.max_repair_needed_age_ms` | Lo mismo para `repair_needed`. |

La comprobación de salud informativa `replay_blocked_runs` (categoría `correctness`) informa `warning` mientras alguna ejecución abierta esté bloqueada en la reproducción.

### Fallos de tareas de workflow en Server {#server-workflow-task-failures}

Server informa de las tareas de workflow fallidas en `GET /api/system/metrics`, bajo `metrics.dw_workflow_task_consecutive_failures`:

- `max_consecutive_failures`: el mayor número de intentos entre las tareas de workflow fallidas del espacio de nombres. El primer fallo cuenta como uno.
- `failed_task_count`: cuántas tareas de workflow han fallado.
- `by_workflow_type`: hasta 20 tipos de workflow, primero el `max_consecutive_failures` más alto, cada uno con su propio `max_consecutive_failures` y `failed_task_count`. `suppressed_workflow_type_count` y `suppressed_failed_task_count` cubren el resto.

Alerta cuando `max_consecutive_failures` siga subiendo: una tarea de workflow sigue fallando en los workers en lugar de completarse.

### Reparación {#repair}

- `workflow_replay_blocked`: despliega código de workflow que pueda reproducir el historial registrado (consulta [Versionado](./features/versioning.md)), o corrige el [paso no válido](#invalid-step), y la ejecución continúa por sí sola. Una reparación lo intenta enseguida.
- `repair_needed`: repara la ejecución o deja que lo haga el pase de reparación (`dw system:repair-pass`). Server también acepta `POST /api/workflows/{workflowId}/runs/{runId}/repair`.

Consulta [Fallos y recuperación](./failures-and-recovery.md) para saber qué hace la reparación.

### Hallazgos de depuración de ejecuciones en el Server nativo {#native-run-debug-findings}

Abre la ejecución afectada en Waterline y localiza el último evento registrado en su línea de tiempo. Inspecciona esa misma ejecución con `dw debug workflow <workflow-id> --run-id <run-id> --output=json`. Selecciona su namespace en la CLI. `execution.liveness_state` indica las esperas normales y `findings` ayuda a diagnosticar problemas de entrega o recuperación. La salida incluye una muestra limitada del trabajo pendiente.

| `diagnostic_status` | Qué revisar |
| --- | --- |
| `waiting` | Lee la espera actual y su próximo evento programado. Una señal o un temporizador puede dejar una ejecución inactiva hasta que llegue lo que espera. |
| `pending_work` | Revisa las tareas listas o bajo lease y sus colas. Los hallazgos permiten distinguir un problema de workers, de enrutamiento o de capacidad. |
| `queue_backlog` | Comprueba la antigüedad del trabajo acumulado y la salud de los workers. El trabajo acumulado por sí solo no explica por qué esta ejecución está inactiva. |
| `needs_attention` | Revisa el hallazgo y el fallo reciente antes de intentar una reparación. |
| `running`, `terminal` | Consulta la línea de tiempo para ver el último avance o el resultado final. |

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
| `workflow_replay_blocked` | El código del workflow no puede reproducir el historial, o pide [algo no válido](#invalid-step). Despliega código que encaje. La ejecución continúa entonces por sí sola. |
| `no_compatible_worker` | La tarea requiere un marcador de compatibilidad que ningún worker activo de la cola anuncia. Restaura un worker que anuncie el marcador indicado. |
| `no_update_capable_worker` | Una tarea lista lleva una actualización aceptada, pero ningún worker activo del tipo de la ejecución en su cola puede tomarla. `update_fleet_reason` indica qué les falta: `update_capability_missing` (ninguno anuncia `workflow_updates`), `protected_update_capability_missing` (ninguno acepta argumentos de actualización protegidos) o `update_not_declared` (ninguno declara el nombre de la actualización). Inicia un worker que registre el manejador de la actualización. |
| `workflow_build_draining` | La tarea requiere un build retirado del despacho. Reanuda el build si debe recibir trabajo y comprueba que un worker compatible consulte la cola. |
| `no_eligible_workflow_worker` | Ningún worker activo atiende el build y el tipo de la tarea. Inicia un worker compatible y comprueba su registro y sus consultas a la cola. |
| `workflow_definition_routing_blocked` | La tarea lista carece de una ruta de definición de workflow elegible. Revisa los requisitos de enrutamiento de la ejecución y las definiciones anunciadas en la cola. |

El hallazgo de slots ocupados requiere un informe de slots reciente de cada worker elegible. Un informe antiguo o ausente deja la capacidad sin confirmar. Consulta [Admisión en colas de tareas](./polyglot/task-queue-admission.md).

## Despliegue y acceso a Waterline {#waterline-deployment-and-access}

### Incorporado en Server {#built-in-waterline}

Waterline forma parte del Server y está desactivado de forma predeterminada.
Actívalo con un solo ajuste:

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
  termine TLS y reenvíe la ruta sin cambios. En
  `http://localhost` funciona sin HTTPS.
- **Solo en inglés:** la interfaz incorporada no tiene otros idiomas.
- **Sin hosts externos:** no carga nada de una CDN ni de ningún otro host, así
  que funciona en redes aisladas, y no envía telemetría.

La [referencia de
Server](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#operator-ui-waterline)
describe el comportamiento completo, incluidos los proxies inversos y la API de sesión.

### Banner de entorno {#waterline-environment-banner}

Dale a producción un color propio para que nadie la confunda con un sistema de
pruebas:

```dotenv
DW_WATERLINE_ENV_NAME=production
DW_WATERLINE_ENV_COLOR=red
```

El color es `blue`, `green`, `orange`, `purple`, `red`, `yellow` o `neutral`.

### Desde la imagen de Waterline {#from-the-image}

`durableworkflow/waterline` es un contenedor aparte, de cuando Waterline aún no
formaba parte del Server. Recibe correcciones de seguridad hasta el 30 de junio
de 2027. Ambos pueden funcionar a la vez mientras haces el cambio:

1. Define `DW_WATERLINE_ENABLED=true` en el Server.
2. Da a cada persona su propio token en lugar del `WATERLINE_SERVER_TOKEN`
   compartido: `DW_VIEWER_TOKEN` para mirar, `DW_OPERATOR_TOKEN` para cambiar
   algo. Nadie entra sin un token.
3. Dirige al Server el nombre de host que la gente ya conoce. No dejes que el
   proxy quite `/waterline` de la ruta.
4. Detén el contenedor y elimina su base de datos y sus opciones `WATERLINE_*`.

Estas opciones tienen un nombre nuevo. Todas las demás desaparecen:

| Imagen | Server |
| --- | --- |
| `WATERLINE_PATH=waterline` | `DW_WATERLINE_PATH=/waterline`, con la barra |
| `WATERLINE_ENV_NAME` | `DW_WATERLINE_ENV_NAME` |
| `WATERLINE_ENV_COLOR` | `DW_WATERLINE_ENV_COLOR`, con un nombre de la lista de arriba, no un número como `#dc3545` |
| `WATERLINE_WORKER_STALE_AFTER_SECONDS` | `DW_WORKER_STALE_AFTER_SECONDS` |

Las vistas guardadas no se trasladan. La dirección de una lista contiene ahora
sus filtros, así que guárdala en marcadores. Los scripts que leen
`/waterline/api/` usan en su lugar la [API del
Server](./polyglot/server-api-reference.md#waterline) con un token.

Si tu aplicación Laravel incluye el paquete Waterline, para ti no cambia nada.

## Acciones del plano de control desde Waterline {#control-plane-actions-from-waterline}

Los operadores pueden cancelar, terminar, reparar y archivar workflows desde
el detalle. Si una acción no es válida para el estado actual de la ejecución,
el Server la rechaza con `409`.

Waterline incorporado en Server envía cada comando a Server con la sesión
iniciada. El rol de la sesión determina qué comandos ofrece, y Server comprueba
cada petición.

[Qué usa Waterline](./polyglot/server-api-reference.md#waterline) enumera la ruta que hay detrás de
cada página.

## Guías relacionadas {#related-guides}

- [Garantías de ejecución e idempotencia](./constraints/execution-guarantees.md)
  explica el contrato de reproducción, reintento, vencimiento de leases y
  resultados duraderos que determina la evidencia del operador.
- [Fallos y recuperación](./failures-and-recovery.md) explica el agotamiento de
  reintentos, fallos no reintentables, tiempos de espera y reparaciones que
  aparecen en el panel.
- [Usar Durable Workflow con un agente de programación](./agent-operating-loop.md) muestra
  los comandos que necesita un agente para averiguar por qué está atascado un workflow.
