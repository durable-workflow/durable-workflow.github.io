---
sidebar_position: 5
title: SDK de Rust
description: Instala el SDK oficial de Rust y encuentra su crate, código fuente y documentación generada de la API.
tags:
  - Rust
  - SDK
  - workers
  - polyglot
keywords:
  - sample-app
  - SDK de Rust
  - crate durable-workflow
  - worker Rust
  - crates.io
---

# SDK de Rust {#rust-sdk}

Utiliza esta guía para la interfaz del SDK de acceso general y continúa en la referencia generada de la API para tipos y métodos concretos.

¿Vienes de los workflows de Laravel for Rust? Consulta [Migrar desde los workflows de Laravel (Rust)](./rust-coming-from-laravel-workflows.md).

¿Actualizas desde el SDK de Rust 5? Consulta [Migrar del SDK de Rust 5 al 6](./rust-migrate-5-to-6.md). Desde el SDK de Rust 4, consulta primero [Migrar del SDK de Rust 4 al 5](./rust-migrate-4-to-5.md).

El SDK oficial de Rust permite crear workflows, además de ofrecer compatibilidad de protocolo. Rust permite escribir workflows deterministas, actividades y servicios de worker de larga duración con el mismo modelo de ejecución duradera que PHP y Python.

La [página principal de documentación de Rust](https://rust.durable-workflow.com/) ofrece el índice del SDK y los puntos de entrada generales. Para módulos, structs, traits y métodos del crate, continúa en la [referencia generada de la API del SDK de Rust](https://rust.durable-workflow.com/durable_workflow/).

El SDK de Rust 4.12.0 también ofrece [`RawRequest`](https://rust.durable-workflow.com/durable_workflow/struct.RawRequest.html)
para herramientas que necesitan llamar a rutas de Server e inspeccionar los
bytes exactos de la respuesta, sus cabeceras y códigos de estado. Las
solicitudes raw hacen un intento. Usa los métodos tipados del cliente para
el código de aplicación.

El SDK estable de Rust admite temporizadores duraderos, workflows hijos, reintentos y tiempos de espera de actividades, actividades locales, sesiones de worker, ejecución sticky, señales, manejadores de consulta mediante reproducción, cancelación y terminación, plazos de workflow exigidos por el servidor, efectos secundarios tipados, marcadores de versión, actualizaciones, operaciones de servicio, programaciones (desde 6.8.0), administración de espacios de nombres (desde 6.9.0) y fallos tipados terminales y de reproducción. Consulta el [índice de capacidades](/docs/capabilities/) en lugar de suponer que todos los SDK tienen el mismo alcance.

## Probar la Sample App {#try-the-sample-app}

La Sample App tiene dos aplicaciones Rust:
[`rust-axum`](https://github.com/durable-workflow/sample-app/tree/main/apps/rust-axum), una aplicación axum, y
[`rust-laravel`](https://github.com/durable-workflow/sample-app/tree/main/apps/rust-laravel), una aplicación Laravel para Rust. Ambas
ejecutan su workflow con el SDK de Rust. Clona la Sample App o
[ábrela en GitHub Codespaces](https://codespaces.new/durable-workflow/sample-app?quickstart=1&ref=main)
y ejecuta:

<!-- docs-example id="sdk.rust.sample-app-rust-axum" -->
```bash
scripts/dev rust-axum
```

El comando inicia un Server y Waterline locales y, después, la aplicación y su worker. El README de la aplicación indica qué archivos leer primero, y `scripts/dev test rust-axum` ejecuta contra ella el escenario compartido de aprobación de pedidos. Para `rust-laravel`, ejecuta `scripts/dev rust-laravel`.

Para ejemplos centrados en el SDK, continúa con el [ejemplo de entrada/salida tipada](https://github.com/durable-workflow/sdk-rust/blob/4b2440a5618ccc1c98960ea2e1e62127042c3590/examples/hello_world.rs), el [ejemplo de políticas de actividad para reintentos, tiempos de espera, latidos y fallos terminales](https://github.com/durable-workflow/sdk-rust/blob/4b2440a5618ccc1c98960ea2e1e62127042c3590/examples/activity_options.rs) y el [ejemplo de actividad local](https://github.com/durable-workflow/sdk-rust/blob/3.1.0/examples/local_activities.rs) del crate. El paquete, el ejemplo del repositorio y la referencia generada siguen siendo las rutas directas para quienes no quieran Sample App.

## Paquete y código fuente {#package-and-source}

- [Crate en crates.io](https://crates.io/crates/durable-workflow)
- [Repositorio de código fuente](https://github.com/durable-workflow/sdk-rust)

Instala el SDK de Rust de la última combinación de artefactos cualificada satisfactoriamente. El requisito exacto se genera desde la misma autoridad legible por máquinas que el inicio rápido de Server:

<!-- docs-example id="rust.sdk.install" -->
```bash
%%artifact.rustCargoAddCommand%%
```

O declara el mismo requisito cualificado directamente en `Cargo.toml`:

```toml
[dependencies]
%%artifact.rustCargoRequirement%%
```

El crate requiere Rust 1.89 o posterior. Sus metadatos registran la versión de Server utilizada para cualificar esa versión del SDK, el protocolo de workers predeterminado y mínimo y el plano de control 2. La compatibilidad con un Server posterior se verifica por separado. Durante el despliegue, utiliza los manifiestos de protocolo y las capacidades anunciadas por `GET /api/cluster/info`.

El SDK principal no lee variables de entorno: pasa la URL del Server, las
credenciales y el namespace a `Client::builder`. Las aplicaciones que los lean
del entorno deben usar los [nombres compartidos por todos los SDK](./sdk-environment.md).
La [integración `durable-workflow-laravel`](./rust-coming-from-laravel-workflows.md)
lee esos nombres a partir de la versión 0.7.0.

Server negocia las cabeceras del protocolo de workers dentro de la versión principal `1`: si anuncia `1.N`, solo acepta una cabecera de worker `1.M` cuando `M <= N`. El SDK de Rust 3.5.0 utiliza por defecto `X-Durable-Workflow-Protocol-Version: 1.20` y exige un servidor que anuncie `1.20` o posterior. Para un Server anterior compatible, selecciona `WorkerProtocolVersion::V119` mediante `worker_protocol_version` en el builder del cliente. El SDK 3.4.x utiliza `1.19` por defecto. El perfil opcional de cancelación cooperativa exige `1.20` y rechaza una selección explícita de `1.19`.

La negociación rechaza las incompatibilidades. Se rechaza una cabecera ausente o malformada, otra versión principal o una versión menor del worker superior a la anunciada por el servidor. Las versiones del SDK y de Server se gestionan por separado. Sus manifiestos de protocolo en runtime determinan la compatibilidad.

## Actualizar a Rust SDK 4.13 {#upgrade-to-4-13}

- **Tokens estáticos.** La construcción del cliente ahora rechaza un token estático compartido, de control o de worker mal formado, incluidas opciones no usadas o enmascaradas. El diagnóstico solo nombra la opción. Revise los valores de token configurados antes de actualizar. Los tokens vacíos mantienen su precedencia.
- **Backoff de actividades locales.** Los reintentos después del final de la lista de backoff repiten la última entrada en lugar de reintentar de inmediato, como las actividades programadas por el Server.
- **Actividades de una ejecución.** `Client::get_run_activities` devuelve metadatos tipados de actividades e intentos, incluido el progreso de heartbeat.

Consulte el [registro de cambios de 4.13.0](https://github.com/durable-workflow/sdk-rust/blob/4.13.0/CHANGELOG.md).

## Leer resultados de actualizaciones guardados {#read-update-outcome}

Rust SDK 4.15 añade `Client::update_outcome` y
`Client::update_outcome_receipt` para leer una actualización aceptada por ID
sin volver a enviarla. Requieren `capabilities.update_outcome_reads` (Server
nativo 3.6.0 o posterior). `update_outcome` devuelve `Error::UpdateStillPending`
si la actualización no ha terminado. Un resultado null completado es
`Ok(Value::Null)`. Los recibos conservan el `update_status` explícito. Consulte
la [API de Client](https://rust.durable-workflow.com/durable_workflow/struct.Client.html#method.update_outcome)
para conocer la interfaz de Rust.

Rust SDK 4.16 usa el presupuesto explícito del Server `limits.max_workflow_task_completion_bytes` para planificar finalizaciones. Los productores antiguos sin ese campo conservan el límite ordinario conservador. Consulte [planificación de finalizaciones](./server-config-reference.md#rust-completion-planning) para el par cualificado con native 3.9.1 y los límites de ubicación de payloads.

## Plazos de espera de condiciones y actualización de workers {#condition-wait-deadlines}

El SDK Rust 4.11.2 mide el timeout de un `wait_condition` fuera de un grupo
desde su primera apertura. Si un despertar encuentra el predicado todavía
falso, la espera se vuelve a abrir con el tiempo restante, por lo que las
señales ajenas no alargan su plazo. Las esperas en grupos `parallel` o
`select` siguen abriéndose de nuevo con el timeout definido en el código para
mantener la compatibilidad con PHP Server 2.11.8.

Los workers con la versión 4.11.1 o anterior rechazan los historiales que
registran un timeout menor al volver a abrir la espera. Mantén esas
ejecuciones en workers con la versión 4.11.2 o posterior durante los
despliegues graduales y las reversiones. Consulta las
[notas de compatibilidad de la etiqueta 4.11.2](https://github.com/durable-workflow/sdk-rust/blob/4.11.2/CHANGELOG.md#4112).

El SDK de Rust 4.12.0 también reproduce aperturas repetidas registradas
mientras una espera de condición seguía abierta, incluidos los grupos de
condiciones `parallel` o `select` que despierta una sola señal en PHP Server
2.x. Cada miembro consume su propia reapertura, aunque haya un temporizador
entre miembros. Un timeout registrado antes de la siguiente apertura sigue
terminando esa espera lógica. Los workers anteriores pueden rechazar estos
historiales. Mantén las ejecuciones afectadas en 4.12.0 o posterior y prueba
la reproducción con el worker anterior previsto antes de revertir. Consulta las
[notas de compatibilidad de la etiqueta 4.12.0](https://github.com/durable-workflow/sdk-rust/blob/4.12.0/CHANGELOG.md#4120).

## Leer señales en orden de llegada {#next-signal}

El SDK Rust 4.33.0 añade `ctx.next_signal(name)`. Devuelve la primera señal con ese nombre que ninguna llamada anterior a `next_signal` en la ejecución haya devuelto todavía. Las señales entregadas antes de la llamada cuentan, por ejemplo una aprobación enviada mientras una actividad todavía se ejecuta. Si no hay ninguna esperando, la llamada abre una espera de condición duradera con la clave `next_signal:<name>` y se reanuda cuando llega una. Cada llamada esperada devuelve la lista de argumentos de una señal, así que un bucle lee cada señal con ese nombre una vez, en el orden en que la ejecución las recibió:

```rust
use durable_workflow::{json, Worker};
use std::time::Duration;

fn register(worker: &mut Worker) -> durable_workflow::Result<()> {
    worker.register_workflow("expenses.approve", |ctx, _input| async move {
        let mut approvals = 0;
        while approvals < 2 {
            match ctx
                .next_signal("vote")
                .timeout(Duration::from_secs(5 * 86_400))
                .await?
            {
                Some(vote) if vote.first() == Some(&json!(true)) => approvals += 1,
                Some(_) => return Ok(json!("rejected")),
                None => return Ok(json!("expired")),
            }
        }
        Ok(json!("approved"))
    });
    worker.declare_workflow_signals("expenses.approve", &["vote"])
}
```

Qué señal devuelve una llamada depende solo del historial de la ejecución y del orden de sus llamadas a `next_signal`, así que la reproducción devuelve los mismos valores. Una llamada cuyo `timeout` vence devuelve `None` y no consume nada, así que la siguiente llamada devuelve la señal que llega después.

`ctx.wait_signal` mantiene su comportamiento: solo espera una señal entregada después de que se abre la espera. Lee cada nombre de señal o bien con `next_signal` o bien con `wait_signal`, y espera una sola llamada a `next_signal` por nombre a la vez. `ctx.signals(name)` sigue devolviendo todas las señales con ese nombre que ha recibido la ejecución, para usarlas en predicados de `wait_condition!`.

### Conversión de argumentos de señales durante la reproducción {#signal-arguments-on-replay}

Los lectores de señales devuelven los argumentos al código del workflow.
Cualquier deserialización posterior usa los tipos de la aplicación. Al
desplegar un worker nuevo, mantén esa conversión compatible con los
argumentos ya registrados en el historial. Si el workflow propaga un error de
conversión durante la reproducción, el servidor puede dejar la ejecución en
espera con `recorded_commands_unconsumed`.
La ejecución requiere una reparación antes de que un worker compatible pueda
reanudarla.

### Lectura de argumentos de señales tipados {#typed-signal-readers}

Estos métodos requieren la versión 5.5.0 o posterior del SDK de Rust.

Usa `ctx.wait_signal_as::<T>` para esperar una señal y `ctx.signals_as::<T>`
para leer el historial de señales, incluso desde un predicado de condición.
Ambos vinculan toda la lista de argumentos posicionales. Para un único
argumento booleano, usa `(bool,)`. Si un worker no puede vincular una señal
registrada al tipo solicitado, la tarea indica `payload_type_mismatch` en la
secuencia del evento registrado y un worker compatible puede reanudar la
ejecución.

Al reproducir una espera por condición ya satisfecha, se usa el resultado
registrado. Llama también a `ctx.signals_as::<T>` después de la espera para
que la lectura tipada se ejecute al reproducir una condición que ya se
cumplió.

## Listas de workflows e historial completo de una ejecución {#workflow-lists-and-history}

Estas API requieren Rust SDK **4.6.0 o posterior**; revise `Cargo.lock`, pues la combinación de instalación anterior puede seleccionar un crate más antiguo. La [aceptación del paquete instalado normalmente](https://github.com/durable-workflow/sdk-rust/issues/122#issuecomment-6363352910) verifica tres páginas de lista, seis de historial, un payload de 128 KiB, exportación/reproducción y el ejemplo de solo lectura con Server 2.11.0 publicado. Las pruebas sin servidor requieren 4.5.0; estos métodos e iteradores de listas/historial requieren 4.6.0. La combinación seleccionada de Server/SDK no cambia.

`Client::list_workflows(WorkflowListOptions)` y `Client::get_workflow_history(workflow_id, run_id, WorkflowHistoryOptions)` devuelven **una página** cada uno. Continúe manualmente con su `next_page_token` opaco, o use iteradores perezosos para lecturas completas. Conservan validación, filtros y namespace del Server; no añaden campos ni gramática de consulta. Por ejemplo, busque una ejecución abierta con un atributo keyword registrado:

```rust
use durable_workflow::WorkflowListOptions;
async fn find(client: durable_workflow::Client) -> durable_workflow::Result<()> {
let mut matches = client.iter_workflows(
    WorkflowListOptions::new()
        .workflow_type("payments")
        .status("running")
        .query("OrderRef = 'order-42'")
        .page_size(2),
);
match (matches.next().await?, matches.next().await?) {
    (Some(run), None) => println!("open run: {} / {}", run.workflow_id, run.run_id),
    (None, _) => println!("no open run"),
    _ => println!("multiple open runs; refine the query"),
}
Ok(())
}
```

El filtro `status=running` del Server selecciona el **grupo de estados** activo, incluidos los estados originales `pending` y `waiting`. `WorkflowSummary` conserva `status`, `status_bucket`, `is_terminal`, atributos de búsqueda y metadatos desconocidos en `raw`. Los atributos no son únicos: el filtro puede encontrar un padre y los hijos que heredaron su valor. Gestione cero, uno y varios resultados como arriba. Cree el cliente con el namespace deseado antes del iterador; namespace y filtros permanecen fijos entre tokens.

Lea toda una ejecución seleccionada sin cargar todas las páginas a la vez:

```rust
use durable_workflow::WorkflowHistoryOptions;
async fn audit(client: durable_workflow::Client) -> durable_workflow::Result<()> {
let mut events = client.iter_workflow_history(
    "payment-42", "selected-run-id", WorkflowHistoryOptions::new().page_size(100),
);
while let Some(event) = events.next().await? {
    println!("{}", event.event_type);
}
Ok(())
}
```

`iter_workflows(options)` entrega cada `WorkflowSummary` mediante `next().await`. Ambos iteradores admiten `into_stream()` para `futures_util::TryStreamExt`; fije el stream antes de sondearlo. Construirlo no realiza I/O; obtiene otra página solo al agotar la actual. Un token nulo/vacío termina; una página vacía con token continúa. Los tokens repetidos o cíclicos devuelven `Error::Pagination` con estado acotado. Un fallo de página conserva el error tipado original y después termina ese iterador. Gestione el error: una lectura parcial no es completa. Recopilar un stream almacena todos los elementos recopilados.

El historial mantiene la identidad original de workflow/ejecución y enumera eventos disponibles; no sigue continue-as-new ni se suscribe indefinidamente. Conserva metadatos y sobres de payload. Para reproducción sin servidor use `Client::export_workflow_history` con `testing::WorkflowHistory::from_export`, en lugar de una página parcial. Véase [reproducción sin servidor](#rust-replay-export).

Server 2.11 publicado usa por defecto 50 filas de lista (máximo 200) y 100 eventos de historial (máximo 1.000) por página. Envía los tamaños sin modificar para validación del Server. Deténgase cuando tenga suficientes resultados, elija un tamaño adecuado y aplique un timeout de aplicación. La paginación no añade aislamiento de instantánea ante cambios concurrentes. Véanse el [ejemplo publicado de solo lectura](https://github.com/durable-workflow/sdk-rust/blob/4.6.0/examples/workflow_pagination.rs), [API Client](https://rust.durable-workflow.com/durable_workflow/struct.Client.html) y [tipos de paginación](https://rust.durable-workflow.com/durable_workflow/pagination/index.html).

## Administrar espacios de nombres {#namespaces}

Desde la versión 6.9.0, un cliente con una credencial `admin` crea, modifica y
elimina espacios de nombres, sea cual sea el espacio de nombres que use el
propio cliente:

```rust
use durable_workflow::{Client, CreateNamespaceOptions, NamespaceUpdate};

async fn provision(client: &Client) -> durable_workflow::Result<()> {
    let created = client
        .create_namespace(
            "billing",
            CreateNamespaceOptions::new()
                .description("Invoices and refunds")
                .retention_days(14)
                .max_workflow_run_timeout_seconds(86_400),
        )
        .await;
    match created {
        Err(error) if !error.is_namespace_already_exists() => return Err(error),
        _ => {}
    }

    client
        .update_namespace(
            "billing",
            NamespaceUpdate::new()
                .retention_days(30)
                .clear_max_workflow_run_timeout(),
        )
        .await?;
    Ok(())
}
```

| Método | Qué hace |
| --- | --- |
| `list_namespaces`, `describe_namespace` | Leen la configuración. Basta con una credencial `operator`. |
| `create_namespace` | Crea un espacio de nombres. `retention_days` es 30 salvo que lo definas. |
| `update_namespace` | Cambia los ajustes que definas y deja los demás. `reset_default_activity_start_to_close_timeout` y los métodos `clear_…` devuelven un tiempo de espera al valor predeterminado del Server. |
| `set_namespace_external_storage` | Sustituye la política de [almacenamiento externo de cargas útiles](../features/external-payload-storage.md). Native Server acepta el controlador `local`. |
| `delete_namespace` | Elimina el espacio de nombres con sus workflows, historiales, programaciones y cargas útiles almacenadas, y devuelve los recuentos. No se puede deshacer. |

`Error::is_namespace_already_exists` y `Error::is_namespace_not_found`
identifican los rechazos habituales. Los métodos no reintentan. Consulta
[Contrato de espacios de nombres](./namespace-auth-workers.md#namespace-contract).

## Métricas y exportación a Prometheus {#rust-sdk-metrics}

Estas API requieren Rust SDK **4.7.0 o posterior**. Revise `Cargo.lock`: la combinación de instalación anterior puede seleccionar un crate más antiguo. La [aceptación instalada normalmente](https://github.com/durable-workflow/sdk-rust/pull/131#issuecomment-6364178456) verifica cuatro controles HTTP, las seis métricas de un worker real con Server 2.11.0 publicado y el ejemplo de exportación. Este mínimo no cambia la combinación seleccionada.

El recorder predeterminado es **no-op**. Proporcione un `Arc<dyn metrics::MetricsRecorder>` con `increment(name, count, tags)` y `record(name, seconds, tags)`. Cliente, clones y nuevos workers lo heredan. `Worker::metrics_recorder` sustituye las observaciones poll/task del worker; las peticiones conservan el recorder del cliente. Los callbacks deben ser rápidos y gestionar localmente fallos del exporter. Los pánicos con unwinding se aíslan de los resultados del SDK; el hook no corrige exporters bloqueantes ni abortos del proceso.

Cada petición, poll o despacho de tarea obtenida incrementa un contador en uno y registra una duración monotónica no negativa en segundos. Los seis nombres estables son:

| Contador | Histograma de duración |
| --- | --- |
| `durable_workflow_client_requests` | `durable_workflow_client_request_duration_seconds` |
| `durable_workflow_worker_polls` | `durable_workflow_worker_poll_duration_seconds` |
| `durable_workflow_worker_tasks` | `durable_workflow_worker_task_duration_seconds` |

Para los pares de contador/duración anteriores: Las claves del cliente son exactamente `method`, `route`, `plane`, `status_code`, `outcome`; las del worker, `task_kind`, `task_queue`, `outcome`. Los patrones revisados de rutas excluyen ID, consultas, payloads y credenciales; rutas desconocidas usan `unknown`. Las colas dependen de la aplicación: use un conjunto acotado, no una por ejecución.

Los resultados del cliente incluyen `ok`, `http_error`, `bridge_rejected`, `TransportError`, `TimeoutError`, `SdkError` y `pending` para un future cancelado. `status_code` conserva el estado HTTP decimal observado, o `none`. Los nombres de excepciones Rust no tienen que coincidir con otros SDK.

Una observación del cliente incluye reintentos internos de transporte/storage admission y manejo de respuesta/payload; llamadas separadas de aplicación/worker se observan por separado. El iterador perezoso observa cada página solicitada. Los polls incluyen retry/backoff gestionados y distinguen `task`, `empty`, `backpressure`, `error`. Los resultados de tarea `completed`, `failed`, `expired` describen el despacho, no el estado terminal del workflow. Son observaciones del proceso, no contadores duraderos, unidades facturables ni latencia schedule-to-start; la pérdida abrupta del proceso puede omitir la muestra final.

Rust SDK 4.16 añade el séptimo instrumento, `durable_workflow_worker_task_schedule_to_start_seconds`, solo con las etiquetas `task_kind` y `task_queue`. Registra en segundos el retraso entre elegibilidad y claim medido por el Server cuando el productor anuncia `claimed_task_ready_age` y suministra `ready_age_ms` válido. Los datos ausentes, inválidos o no admitidos no generan muestra; el SDK nunca inventa un cero. Los [controles publicados 4.16/native 3.9.1](https://github.com/durable-workflow/sdk-rust/pull/258#issuecomment-6854288671) (linux/amd64, SQLite) cualifican las siete métricas, ready-age de workflows/actividades y el adaptador Prometheus.

Para el adaptador oficial de Prometheus, active el feature opcional Cargo `metrics-prometheus`. El ejemplo usa la receta publicada de dependencias:

```toml
[dependencies]
durable-workflow = { version = "=4.7.0", features = ["metrics-prometheus"] }
tokio = { version = "1", features = ["macros", "rt-multi-thread"] }
```

Guarde el [ejemplo publicado](https://github.com/durable-workflow/sdk-rust/blob/4.7.0/examples/metrics_prometheus.rs) como `examples/metrics_prometheus.rs`. Estos bytes exactos se compilaron y ejecutaron en la aceptación instalada; el ejemplo imprime métricas de una petición de salud:

```rust
//! Preview application-owned Prometheus export; serve `encode()` from your HTTP metrics route.
use durable_workflow::{metrics::PrometheusMetrics, Client};
use std::sync::Arc;

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let recorder = Arc::new(PrometheusMetrics::new()?);
    let client = Client::builder(std::env::var("DURABLE_WORKFLOW_SERVER_URL")?)
        .token(std::env::var("DURABLE_WORKFLOW_AUTH_TOKEN").ok())
        .metrics_recorder(recorder.clone())
        .build()?;
    client.health().await?;
    // Workers inherit this client recorder; Worker::metrics_recorder overrides
    // only worker poll/task observations. Applications own the scrape endpoint.
    print!("{}", String::from_utf8(recorder.encode()?)?);
    Ok(())
}
```

Ejecútelo con su Server autohospedado:

```bash
DURABLE_WORKFLOW_SERVER_URL=http://localhost:8080 \
DURABLE_WORKFLOW_AUTH_TOKEN=your-token \
cargo run --features metrics-prometheus --example metrics_prometheus
```

`PrometheusMetrics::new()` posee un registro dedicado basado en el cliente oficial Prometheus Rust 0.14. Sirva los bytes de `encode()` desde la ruta de métricas de su aplicación con `Content-Type: text/plain; version=0.0.4`. El adaptador no crea listener ni registro global. La aplicación controla acceso/autenticación de scrape, exposición de red, recursos y cierre. Los contadores añaden `_total`; histogramas usan series bucket/sum/count. `registry()` permite colección propia y métricas adicionales.

Para métricas OpenTelemetry, implemente el recorder con su meter existente: contadores de unidad `1` e histogramas de segundos `s`, con nombres/tags exactos. Provider, agregación, etiquetas de recursos y ciclo del exporter pertenecen a la aplicación. Es independiente del tracing de ejecución. Véanse la [API recorder](https://rust.durable-workflow.com/durable_workflow/metrics/trait.MetricsRecorder.html), [API Prometheus](https://rust.durable-workflow.com/durable_workflow/metrics/struct.PrometheusMetrics.html) y [contrato publicado](https://github.com/durable-workflow/sdk-rust/blob/4.7.0/README.md#client-and-worker-metrics).

## Interceptores de worker {#worker-interceptors}

Los interceptores de worker están disponibles a partir del SDK de Rust 4.25.0. Añaden comportamiento transversal, como registros de auditoría,
etiquetas de métricas o contexto de tenant, una sola vez para cada tarea que
ejecuta un worker. Implementa `WorkerInterceptor` y regístralo con
`Worker::interceptor`, o varios con `Worker::interceptors`. Por defecto, cada
hook pasa la llamada al siguiente, así que implementa solo los hooks que
necesites; `PassthroughWorkerInterceptor` es un interceptor que no hace nada. La
forma de los hooks coincide con la de los interceptores de los SDK de
[Python](./python.md#worker-interceptors) y
[PHP](./php.md#worker-interceptors).

Este interceptor de auditoría registra el resultado de cada tarea de workflow y
cada intento de actividad:

```rust
use durable_workflow::interceptors::{
    ActivityInterceptorContext, ActivityNext, InterceptorFuture,
    WorkflowTaskInterceptorContext, WorkflowTaskNext, WorkflowTaskOutcome,
};
use durable_workflow::{AvroValue, Result, Worker, WorkerInterceptor};

struct AuditLog;

impl WorkerInterceptor for AuditLog {
    fn execute_workflow_task<'a>(
        &'a self,
        context: &'a WorkflowTaskInterceptorContext,
        next: WorkflowTaskNext<'a>,
    ) -> InterceptorFuture<'a, Result<WorkflowTaskOutcome>> {
        Box::pin(async move {
            let outcome = next.run().await;
            match &outcome {
                // The commands are new for this task even when it replayed
                // history first. A retry of a failed task has attempt > 1.
                Ok(outcome) => tracing::info!(
                    workflow_id = context.workflow_id(),
                    task_id = context.task_id(),
                    attempt = context.attempt(),
                    commands = outcome.commands().len(),
                    "workflow task completed"
                ),
                Err(error) => tracing::warn!(%error, "workflow task failed"),
            }
            outcome
        })
    }

    fn execute_activity(
        &self,
        context: ActivityInterceptorContext,
        next: ActivityNext,
    ) -> InterceptorFuture<'_, Result<AvroValue>> {
        Box::pin(async move {
            let activity_type = context.activity_type().to_owned();
            let attempt = context.attempt();
            let result = next.run(context).await;
            tracing::info!(%activity_type, attempt, ok = result.is_ok(), "activity attempt");
            result
        })
    }
}

let worker = Worker::new(client, "orders").interceptor(AuditLog);
```

El
[ejemplo `audit_interceptor`](https://github.com/durable-workflow/sdk-rust/blob/main/examples/audit_interceptor.rs)
del repositorio ejecuta el mismo interceptor contra un Server autohospedado.

| Hook | Se ejecuta alrededor de | Contexto | `next` |
| --- | --- | --- | --- |
| `execute_workflow_task` | una tarea de workflow, incluida la reproducción | `WorkflowTaskInterceptorContext` | `next.run()` devuelve un `WorkflowTaskOutcome` de solo lectura |
| `execute_activity` | un intento de actividad o de actividad local | `ActivityInterceptorContext` | `next.run(context)` devuelve el resultado de la actividad |
| `execute_query_task` | una tarea de consulta | `QueryTaskInterceptorContext` | `next.run()` devuelve el resultado de la consulta o `QueryTaskFailure` |
| `execute_update_validation_task` | una tarea de validación de actualización | `UpdateValidationInterceptorContext` | `next.run()` devuelve un `UpdateValidationOutcome` de solo lectura |

Los contextos son de solo lectura. Contienen el id del worker, la cola de
tareas, el espacio de nombres y la identidad de la tarea: id de tarea, id de
workflow, id de ejecución, tipo de workflow o de actividad, intento y, para las
tareas de workflow, la longitud del historial, el portador de trazas de la tarea
y el estado de reproducción. Un contexto de actividad también expone los
argumentos decodificados, si el intento es una actividad local y el
`ActivityContext` que recibe el manejador.
Un contexto de validación de actualización contiene el id y el intento de la
tarea de validación, el id, el id de ejecución y el tipo del workflow, el nombre
de la actualización y el portador de trazas.

Los interceptores se ejecutan en orden de registro. El primero registrado es el
más externo: se ejecuta el primero antes de la tarea y el último después de
ella. Cada hook debe llamar a `next` para continuar la cadena; el `next` más
interno ejecuta el procesamiento propio del SDK. Los errores de la tarea
vuelven a salir a través de todos los interceptores sin cambios, salvo que un
interceptor de actividad o de consulta los maneje deliberadamente. Los
interceptores de actividades pueden cambiar los argumentos con
`context.with_args(..)` y transformar los resultados, y los interceptores de
actividades y consultas pueden responder sin llamar a `next`. Los spans
integrados de `ExecutionTelemetry` siguen siendo los más externos alrededor de
toda la cadena.

Los interceptores de tareas de workflow no pueden cambiar lo que registra un
workflow:

- `next.run()` no recibe ninguna entrada, por lo que la tarea siempre se ejecuta
  tal como se recibió.
- El worker envía exactamente los comandos que produjo el workflow. El resultado
  es una vista de solo lectura de ellos.
- Si la tarea falla, el worker informa de ese fallo aunque un interceptor
  devuelva `Ok`. Los interceptores lo ven como `Error::WorkflowTaskFailed`, una
  descripción de solo lectura con `.kind()`, `.message()` y `.debug()`; el
  worker conserva el error original.
- Un error de un interceptor después de que la tarea haya tenido éxito, o
  devolver sin ejecutar `next`, hace fallar la tarea de workflow con
  `Error::WorkflowTaskInterceptor`. No se registra nada y el Server reintenta la
  tarea. El workflow no falla.
- Los interceptores se ejecutan en cada tarea de workflow.
  `context.replay_state()` es `Replaying` cuando la tarea volvió a ejecutar
  comandos confirmados por tareas anteriores antes de la nueva ejecución, y
  `Executing` para una tarea sin historial confirmado. El worker nunca vuelve a
  enviar comandos reproducidos, por lo que los comandos de un resultado siempre
  son nuevos para esa tarea: audita cada resultado satisfactorio, sea cual sea
  el estado de reproducción.
- Si una tarea falla después de que un interceptor la haya observado, su
  reintento puede repetir el mismo resultado; un `context.attempt()` mayor que 1
  identifica un reintento, así que haz que las escrituras de auditoría externas
  sean idempotentes.

Los interceptores de validación de actualizaciones no pueden cambiar si se
acepta una actualización:

- `next.run()` no recibe ninguna entrada, así que el validador siempre se
  ejecuta sobre la tarea tal como se recibió, y el worker envía la aprobación o
  el rechazo del propio validador. El resultado es una vista de solo lectura:
  `is_approved()`, `is_rejected()`, `is_worker_failure()`, `reason()` y
  `rejection()`.
- Un error del interceptor, volver o fallar sin ejecutar `next`, o abandonar la
  validación a medias hace que el worker informe
  `update_validation_worker_failed` en su lugar. La actualización no se acepta,
  y el reintento de quien llama con el mismo id de solicitud vuelve a consultar
  al validador.

El `WorkflowEnvironment` sin conexión ejecuta los interceptores de actividades
registrados en el worker que envuelve. No tiene tareas de workflow ni de
consulta, por lo que esos hooks no se ejecutan allí. Consulta el
[README del SDK de Rust](https://github.com/durable-workflow/sdk-rust/blob/main/README.md#worker-interceptors)
para ver el contrato completo de los interceptores.

## Concurrencia de tareas del worker {#worker-task-concurrency}

Los carriles acotados descritos aquí requieren Rust SDK **4.3.1 o posterior**. Compruebe la versión de `Cargo.lock`: la instalación fijada arriba pertenece a otra tupla cualificada y puede seleccionar un SDK anterior. La [verificación del paquete publicado](https://github.com/durable-workflow/sdk-rust/issues/107#issuecomment-6360719863) confirma tres slots configurados, una cuarta llamada admitida al liberarse uno, y siete workflows completados, incluido un fallo de actividad manejado. Siguen vigentes los requisitos de protocolo del Server descritos arriba.

`Worker::max_concurrent_workflow_tasks(...)` y `Worker::max_concurrent_activity_tasks(...)` tienen un valor predeterminado de **10** cada uno. `run()` y `run_until()` usan carriles independientes y acotados para workflow y actividad remota. Configure **1** para ejecución secuencial dentro de esa familia de tareas. Por ejemplo, configure un cliente existente antes de registrar sus handlers:

```rust
use durable_workflow::Worker;

let mut worker = Worker::new(client.clone(), "payments")
    .max_concurrent_workflow_tasks(1)
    .max_concurrent_activity_tasks(1);
```

Registre los handlers y después inicie `run()` o `run_until()` normalmente. Dos límites de uno aún permiten ejecutar simultáneamente una tarea de workflow y una actividad remota. Las consultas mantienen su carril de polling separado. Los clones comparten la capacidad configurada, incluso entre llamadas simultáneas a `run_once()`; clonar no crea otro cupo independiente.

La disponibilidad anunciada en heartbeats sigue las tareas realmente reclamadas, incluida la carga de entrada/historial, la ejecución y la confirmación. Un long poll vacío deja capacidad disponible. Éxito, fallo, negativa y cancelación liberan el slot local. Las actividades locales inline ocupan su slot de **tarea de workflow** y evitan el pool remoto; el límite de actividades no acota por separado la ejecución inline entre workflows.

Los handlers son futures async de Tokio y deben ceder el control. Use `tokio::task::spawn_blocking` o un proceso separado para trabajo bloqueante, con límites explícitos de cancelación y apagado. Aumentar concurrencia no aísla CPU ni hace cancelable un thread desacoplado. Consulte la [API de Worker](https://rust.durable-workflow.com/durable_workflow/struct.Worker.html) del SDK instalado.

## Argumentos posicionales de una actividad {#positional-activity-arguments}

Una actividad recibe una lista ordenada de argumentos. Una tupla de Rust
ocupa las mismas posiciones que el array de argumentos de PHP. Las dos
llamadas pasan el identificador del pedido y el importe como dos argumentos.

```rust
let receipt: String = context
    .activity_typed("orders.charge", ("order-42", 500_u64))
    .await?;
```

```php
$receipt = $context->activity('orders.charge', ['order-42', 500]);
```

Usa `Worker::register_typed_activity_args` con una tupla como `(String, u64)`
para leer ambos argumentos en una actividad de Rust. En PHP, declara esos
dos parámetros después del contexto de la actividad.

Si el único argumento es una lista, pasa `(vec![12_u64, 34],)` en Rust o
`[[12, 34]]` en PHP. La API existente `Worker::register_typed_activity`
puede recibir la lista como `Vec<u64>`. Con la API posicional, declara
la entrada como `(Vec<u64>,)`.

## Presupuestos de reintento recibidos por la actividad {#activity-retry-info}

Rust SDK **4.8.0 o posterior** ofrece `ActivityContext::retry_info()` en los manejadores de actividades del servicio. Comprueba el crate instalado en `Cargo.lock`: la versión de instalación seleccionada por separado arriba puede ser anterior. El `ActivityRetryInfo` devuelto conserva el `attempt_number()` original y el JSON de `policy()` recibido, incluidos los campos desconocidos. Es una instantánea inmutable de esta invocación, independiente de los campos de compatibilidad mutables del contexto.

Usa `attempt_limit()` e `is_last_configured_attempt()` para interpretar el presupuesto recibido:

| Política de reintento recibida | `ActivityAttemptLimit` | Último intento configurado |
| --- | --- | --- |
| Objeto con entero positivo `max_attempts: n` | `Bounded(n)`, incluido el primer intento | `Some(true)` cuando el intento original alcanza o supera `n`; en otro caso, `Some(false)` |
| Objeto con `max_attempts: null` | `Unlimited` | `Some(false)` |
| Política omitida, null raíz, campo ausente o límite inválido | `Unknown` | `None` |

El helper también devuelve `None` ante un número de intento cero inválido. El valor predeterminado de planificación del runtime no demuestra los metadatos recibidos: el control publicado de Server 2.11.0 sin política escrita omite la instantánea y devuelve `Unknown`, sin inferir `Bounded(1)`. `policy()` distingue una política omitida de un JSON null recibido sin interpretar ninguno como ilimitado. La [aceptación con instalación normal](https://github.com/durable-workflow/sdk-rust/issues/135#issuecomment-6366200791) incluye este control y la receta siguiente.

Para elegir una alternativa o registrar una alerta de aplicación en el último intento configurado, registra un manejador en tu Worker existente:

```rust
use durable_workflow::{json, Worker};

pub fn register_charge(worker: &mut Worker) {
    worker.register_activity("charge", |ctx, _| async move {
        let retry = ctx.retry_info();
        if retry.is_last_configured_attempt() == Some(true) {
            // Select a final-attempt fallback or record an application alert.
        }
        Ok(json!({"attempt": retry.attempt_number()}))
    });
}
```

`Some(false)` no promete otra ejecución. Un fallo no reintentable, la cancelación, el cierre del workflow y los plazos agotados pueden terminar el trabajo antes de consumir el presupuesto configurado. El helper no cambia la admisión de reintentos ni concede tiempo adicional.

Las actividades locales y las llamadas directas a `testing::WorkflowEnvironment::run_activity` no tienen una instantánea recibida del Server y devuelven política desconocida. Las pruebas nuevas con `run_workflow` exponen la instantánea modelada que registran en su historial generado. Esta semántica de pruebas no demuestra que un Server desplegado envíe una política. Consulta [ActivityRetryInfo](https://rust.durable-workflow.com/durable_workflow/struct.ActivityRetryInfo.html) y [ActivityAttemptLimit](https://rust.durable-workflow.com/durable_workflow/enum.ActivityAttemptLimit.html).

## Identidad estable de actividad e idempotencia externa {#activity-identity}

Rust SDK **4.9.0 o posterior** expone la identidad recibida originalmente mediante `ActivityContext`. Comprueba el crate instalado en `Cargo.lock`: la versión de instalación seleccionada arriba por separado puede ser anterior. Estos métodos devuelven valores inmutables `Option<&str>` capturados del claim original, también para actividades de sesiones de worker.

| Método | Identidad y uso |
| --- | --- |
| `activity_execution_id()` | Una ejecución lógica de actividad a través de sus reintentos; úsala para deduplicar una operación externa. |
| `workflow_id()` | ID de la **instancia** del workflow propietario; úsalo para correlación de negocio. |
| `run_id()` | ID del **run** del workflow propietario; úsalo para correlacionar esa ejecución concreta. |

Deriva una clave para una operación concreta y pásala a una API externa idempotente o a un registro duradero de efectos. Este handler solo construye la clave: no cobra un pago ni implementa la deduplicación externa. Rechaza la ausencia de identidad antes de cualquier efecto; la aplicación puede proporcionar en su lugar una clave de negocio explícitamente estable.

```rust
use durable_workflow::{json, ActivityError, Worker};

pub fn register_charge(worker: &mut Worker) {
    worker.register_activity("charge", |ctx, _| async move {
        let execution_id = ctx.activity_execution_id().ok_or_else(|| {
            ActivityError::new("MissingActivityIdentity", "Server activity identity is required")
                .non_retryable(true)
        })?;
        // Pass this key to an idempotent downstream API or durable effect ledger.
        let key = format!("payments:charge:{execution_id}");
        Ok(json!({
            "idempotency_key": key,
            "workflow_id": ctx.workflow_id(),
            "run_id": ctx.run_id(),
        }))
    });
}
```

Si un Server anterior omite estos campos, permanecen en `None`. Nunca sustituyas el ID lógico ausente por un ID de tarea, ID de intento o número de intento: la clave cambiaría en cada reintento. Las actividades locales inline pueden recibir los ID reales del workflow/run padre, pero no tienen ID de ejecución de actividad del Server antes de que este registre su comando. Las pruebas de actividad sin Server no tienen identidad de claim recibida.

Una clave estable solo permite evitar efectos duplicados si el sistema externo respeta esa clave. La [política de reintentos](./activity-options.md#default-attempts) aún puede volver a ejecutar la actividad; esta API no convierte los efectos externos en exactamente una vez, no restaura el progreso del heartbeat ni implementa checkpoints reanudables de actividad.

Consulta los [métodos de identidad de ActivityContext](https://rust.durable-workflow.com/durable_workflow/struct.ActivityContext.html#method.activity_execution_id) y la [verificación de instalación normal 4.9.0](https://github.com/durable-workflow/sdk-rust/issues/139#issuecomment-6367230500) con controles ordinary/cooperative, locales y de sesiones de worker. El contrato común está en [garantías de ejecución](../constraints/execution-guarantees.md#service-activity-identity).

## Informes de fallo con límites {#bounded-failure-reports}

Estos límites exigen **Rust SDK 4.10.1 o posterior realmente instalado**. Comprueba el `Cargo.lock` del worker: un cliente nuevo o checkout no actualiza un worker antiguo. Se aplican a informes salientes, no al historial recibido ni a payloads de negocio ajenos.

| Campo o envelope | Máximo |
| --- | --- |
| Mensaje UTF-8, incluido su marcador | 62 KiB |
| Stack cuando está soportado | 128 KiB |
| Total serializado de details, diagnostics y metadata opcionales | 64 KiB |
| Cuerpo completo codificado de la petición de fallo | 1 MiB |

El límite efectivo reserva 2 KiB del presupuesto original 64 KiB para prefijos del timeline del Server publicado. Escapes JSON, marcadores, identidad del claim y demás campos cuentan en el cuerpo codificado. Un límite de transporte conocido menor puede reducir estos máximos. Los informes pequeños conservan su contenido original.

El texto excesivo lleva un marcador visible. El campo existente `diagnostics.sdk_failure_truncation`, cuando la estructura lo admite, registra tamaños originales y campos omitidos. Esquemas workflow/query-task sin diagnostics y mensajes simples de comando incluyen esas estadísticas en el marcador. Los details Avro conservan un envelope/referencia runtime completo y válido, o se omiten íntegros con marcador; no se corta base 64 y corrompe el valor.

Se conservan el tipo original de excepción, la decisión de retry y la identidad obligatoria del claim. Los consumidores de bajo nivel pueden usar `Client::fail_activity_task_with_failure` y `Client::fail_workflow_task_with_failure` con el esquema publicado. `Error::FailureReporting` rechaza explícitamente un informe cuyos datos obligatorios no caben; no decide el retry de la aplicación ni inventa una identidad menor.

Los fallos locales se acotan antes de que los observe el workflow, incluida la normalización de espacios/NUL del Server publicado. La comprobación final no reescribe mensajes locales ya observados ni otro payload de negocio; rechaza si esos datos fijos no caben.

Estos límites SDK no demuestran una corrección del almacenamiento de resúmenes de Core, entrega de otro SDK ni adopción en imágenes Server. Los workers antiguos aún pueden no reportar un fallo excesivo. Consulta la [política en el source publicado](https://github.com/durable-workflow/sdk-rust/blob/dd58dd146f1337c3be24ad18fe65e3bb31d78b58/README.md#failure-report-limits) y la [guía común](../failures-and-recovery.md#rust-failure-report-limits).

## Causas de fallos de actividad {#activity-failure-causes}

Rust SDK **5.13.0** y posteriores pueden informar por qué falló una actividad con una cadena de causas portables. Coloca valores `FailureCause` en la cadena de source bajo el `ActivityError` que informa la actividad, primero la causa inmediata:

```rust
use durable_workflow::{ActivityError, Error, FailureCause};

fn ledger_failure() -> Error {
    ActivityError::new("ledger.limit_exceeded", "The ledger limit was exceeded")
        .with_source(
            FailureCause::new("ledger.storage_busy", "Storage busy")
                .with_source(FailureCause::new("ledger.connection_reset", "Connection reset")),
        )
        .into()
}
```

El código de workflow las lee con `ActivityFailure::causes()`, que devuelve valores `ActivityFailureCause` con `failure_type` y `message`:

```rust
match ctx.activity("ledger.post", json!([entry])).await {
    Err(Error::ActivityFailed(failure)) => {
        for cause in failure.causes() {
            tracing::info!(cause_type = cause.failure_type, message = cause.message, "activity failure cause");
        }
    }
    other => { /* handle the result or another error */ }
}
```

El worker envía causas solo cuando su respuesta de registro anuncia la capacidad `activity_failure_cause_chain`, que requiere el Server nativo 3.54.0 o posterior con `DW_ACTIVITY_FAILURE_CAUSES_ENABLED=true`. Las actividades locales nunca envían causas. La lista termina en el primer eslabón que no es una `FailureCause` y en la primera causa que no cabe en los límites anunciados. Las cadenas nunca se recortan ni se truncan. Si el Server rechaza la lista, el worker registra el rechazo sin el texto de las causas e informa el mismo fallo una vez más sin causas. Las causas nunca cambian el tipo informado, los detalles, la marca `non_retryable` ni la decisión de reintento.

Los workers de workflow registran `activity_failure_cause_chain_reader`. Actualízalos antes de activar el ajuste del Server. Una ejecución que guarda causas solo se exporta como sobre portable: `Client::export_portable_workflow_history(workflow_id, run_id, signing_key)` lo solicita y lo verifica, y `WorkflowHistory::from_portable_export` lo reproduce. `Client::export_workflow_history` recibe `409 history_export_portable_envelope_required` para una ejecución así. Consulta el orden de despliegue en [Cadenas de causas de fallos de actividad](../failures-and-recovery.md#activity-failure-cause-chains).

## Backoff de reintentos de actividades {#activity-retry-backoff}

Desde Native Server 3.35.0, las actividades remotas recién programadas sin plazo de inicio a fin, de programación a fin ni de heartbeat tienen un plazo predeterminado de una hora por intento. Consulta la [configuración del namespace y las reglas de plazos](./activity-options.md#default-remote-activity-deadline). Sin una política de reintentos, una actividad tiene [un solo intento](./activity-options.md#default-attempts).

`ActivityRetryPolicy::new(max_attempts)` cuenta los intentos totales, incluido
el primero. Con `exponential_backoff(initial, coefficient, maximum_interval)`,
pasar `None` no establece un límite de intervalo. Pase `Some(maximum)` para
limitar los intervalos explícitamente. La política predeterminada sigue
siendo un intento con una lista de backoff vacía.

Para nueve intentos totales, una demora inicial de un segundo, coeficiente
dos y `None` codifican `1, 2, 4, 8, 16, 32, 64, 128` segundos para los ocho
reintentos. El presupuesto finito de intentos y el plazo original de
schedule-to-close, cuando está configurado, siguen limitando los reintentos.
Un desbordamiento aritmético o del protocolo devuelve
`ActivityOptionsErrorKind::BackoffOverflow` durante la validación.

La reproducción conserva la lista completa de demoras registrada y la
compara, junto con los demás campos conocidos de la política, de forma
exacta. Cambiar solo el máximo es compatible si la lista codificada sigue
siendo idéntica. Un máximo que cambia la lista cambia la política, aunque
la entrada modificada no se haya usado. Añadir un límite de 60 segundos al
ejemplo cambia su lista y puede rechazar la reproducción con
`activity_retry_policy_mismatch`.

Consulte la [receta de políticas de reintento de Rust](https://github.com/durable-workflow/sdk-rust/blob/7325699d7f09e57293d66169541d26efdd484f82/README.md#activity-retry-policies)
y la [API publicada de ActivityRetryPolicy](https://rust.durable-workflow.com/durable_workflow/struct.ActivityRetryPolicy.html#method.exponential_backoff).

## Actividades locales {#local-activities}

El SDK de Rust 3.1.0 añade ejecución local en el propio worker con `Worker::local_activities(true)`. Registra callbacks con los métodos ordinarios de registro de actividades y utiliza los métodos de actividad local del contexto de workflow. Consulta el [ejemplo ejecutable](https://github.com/durable-workflow/sdk-rust/blob/3.1.0/examples/local_activities.rs) y la [referencia de LocalActivityOptions](https://rust.durable-workflow.com/durable_workflow/struct.LocalActivityOptions.html) para configurar reintentos y tiempos de espera.

Server registra el resultado terminal para reproducir desde cero. Los efectos locales sin confirmar pueden repetirse tras perder el worker y deben ser idempotentes. Los callbacks asíncronos deben ceder el control a Tokio. El trabajo bloqueante necesita supervisión en procesos separados. La ejecución local en línea y la supervisión local cooperativa preparada utilizan perfiles de worker separados.

## Sesiones de worker {#worker-sessions}

Habilita `Worker::worker_sessions(true)` y declara los requisitos que satisface el worker mediante `capabilities(...)`. Enruta actividades remotas con `in_worker_session(WorkerSessionOptions::new(session_id))`. El contexto de actividad proporciona el handle compartido mediante `worker_session()`. Los handles explícitos admiten `create()`, `renew()` y `close(reason)` después del registro del worker.

Limita el número de sesiones con `max_concurrent_worker_sessions(...)` y la concurrencia de sus actividades con `max_concurrent_activities(...)`. Renueva explícitamente los handles inactivos. Los latidos de actividad también renuevan la lease del titular, conservando el TTL absoluto original. Un callback asíncrono que ceda el control a Tokio se descarta cuando vence la lease o TTL observado localmente, sin requerir latidos de la aplicación.

Los recursos de sesión viven en el proceso titular. Su sustituto debe reconstruirlos, y los efectos externos interrumpidos necesitan idempotencia y exclusión de intentos antiguos. Los resultados confirmados se reproducen sin repetir el callback. El apagado ordenado cierra las sesiones antes de dar de baja al worker. Las actividades locales no pueden usar enrutamiento de sesiones.

Las sesiones se admiten desde el SDK de Rust 3.2.0. Utiliza Server 2.5.1 o posterior. El [ejemplo ejecutable](https://github.com/durable-workflow/sdk-rust/blob/3.2.0/examples/worker_sessions.rs) reutiliza una caché local del proceso entre dos actividades tipadas e imprime su generación. Consulta [WorkerSessionOptions](https://rust.durable-workflow.com/durable_workflow/struct.WorkerSessionOptions.html) y [WorkerSession](https://rust.durable-workflow.com/durable_workflow/struct.WorkerSession.html) para configuración y métodos del ciclo de vida.

## Ejecución sticky acotada {#bounded-sticky-execution}

Habilita `Worker::sticky_cache(StickyCacheOptions::new(capacity))` para conservar historial codificado inmutable para posteriores reproducciones. La caché está deshabilitada por defecto. Configura `max_history_bytes(...)` y `ttl(...)` para acotar el historial retenido y su duración. Reserva memoria adicional para decodificación y reproducción.

La caché utiliza la identidad de workflow, ejecución y compilación. Sustituir el worker, el vencimiento, el desalojo o un cursor de historial no válido provocan la lectura del historial duradero completo. Los workflows terminales y los workers detenidos descartan sus entradas. El código del workflow debe reproducirse correctamente con la caché vacía.

Se admite desde el SDK de Rust 3.4.0 y la base cualificada de Server. Consulta la [referencia de configuración](https://rust.durable-workflow.com/durable_workflow/struct.StickyCacheOptions.html), el [ejemplo ejecutable](https://github.com/durable-workflow/sdk-rust/blob/3.4.0/examples/sticky_execution.rs) y la [guía de afinidad portable de workers](./portable-worker-affinity.md).

## Preparar el ejemplo publicado del repositorio {#prepare-the-released-repository-example}

El [ejemplo `hello_world`](https://github.com/durable-workflow/sdk-rust/blob/4b2440a5618ccc1c98960ea2e1e62127042c3590/examples/hello_world.rs) registra un worker Rust, inicia un workflow, envía una señal, ejecuta una actividad, comunica un latido de actividad y espera el resultado completado. Como ejecuta cliente y worker en un proceso, la ruta siguiente lo conecta a Server autohospedado.

Para un ejercicio reproducible, obtén el código exacto del crate registrado en la combinación cualificada. El valor siguiente se genera desde esa autoridad legible por máquinas. El directorio del ejemplo es absoluto para que el siguiente paso pueda acceder a él directamente:

<!-- docs-example id="rust.sdk.repository-source" -->
```bash
export DURABLE_WORKFLOW_RUST_VERSION=%%artifact.rustSdkVersion%%
export DURABLE_WORKFLOW_RUST_EXAMPLE_DIR="$PWD/durable-workflow-rust-${DURABLE_WORKFLOW_RUST_VERSION}"
git clone --depth 1 --single-branch --branch "$DURABLE_WORKFLOW_RUST_VERSION" \
  https://github.com/durable-workflow/sdk-rust.git "$DURABLE_WORKFLOW_RUST_EXAMPLE_DIR"
```

## Ejecutar el ejemplo combinado con Server autohospedado {#run-the-combined-example-with-self-hosted-server}

El ejemplo `hello_world` sin modificar acepta un token para un Durable Workflow Server autohospedado cuya política de autenticación permita a la misma credencial enviar comandos de workflow y sondear trabajo:

<!-- docs-example id="rust.sdk.self-hosted" -->
```bash
cd "$DURABLE_WORKFLOW_RUST_EXAMPLE_DIR"
DURABLE_WORKFLOW_SERVER_URL=http://localhost:8080 \
DURABLE_WORKFLOW_AUTH_TOKEN=dev-token \
cargo run --example hello_world
```

El ejemplo utiliza el espacio `default` aprovisionado por el inicio rápido local de Server. Utiliza `DURABLE_WORKFLOW_TASK_QUEUE` para sustituir su cola predeterminada `rust-workers`.

## Iniciar con tiempos de espera exigidos por el servidor {#start-with-server-enforced-workflow-timeouts}

El SDK de Rust ofrece `WorkflowStartOptions` y `Client::start_workflow_with_options` para plazos de workflow que el servidor exige incluso después de que termine el proceso iniciador. El tiempo de espera de ejecución cubre toda la instancia, incluidas las ejecuciones de continuar como nuevo; el tiempo de espera de una ejecución cubre solo esa ejecución y se recalcula al comenzar otra.

<!-- docs-example id="rust.workflow-start-timeouts" -->
```rust
use durable_workflow::{json, Client, Result, WorkflowStartOptions};

async fn start(client: &Client) -> Result<()> {
    let handle = client.start_workflow_with_options(
        "orders.await-payment",
        "orders",
        "order-42",
        WorkflowStartOptions::new()
            .execution_timeout_seconds(300)
            .run_timeout_seconds(30),
        json!([{"order_id": "order-42"}]),
    ).await?;

    println!("workflow={} run={:?}", handle.workflow_id, handle.run_id);
    Ok(())
}
```

`Client::start_workflow` deja ambos tiempos de espera sin configurar. Indica un plazo en segundos enteros o usa `0` para quitar ese valor. Si configuras ambos, el tiempo de espera de una ejecución no puede superar el de la instancia completa. El SDK omite los tiempos sin configurar. El servidor aplica la política del espacio de nombres y, si no hay un límite aplicable, ese tiempo de espera queda sin límite. Consulta [Tiempos de espera](/docs/features/timeouts) para los plazos y el comportamiento al continuar como nuevo.

`WorkflowStartOptions` también fija el memo de la nueva ejecución con `.memo(key, value)`
y sus atributos de búsqueda con `.search_attributes(update)`, a partir de un
`SearchAttributeUpdate` tipado. Cada uno se envía solo cuando tiene alguna entrada, así que una
descripción o una consulta de visibilidad los ve antes de la primera tarea de workflow de la ejecución.
`Client::signal_with_start` los recibe en `SignalWithStartOptions.start`. Un borrado de atributo de búsqueda
no tiene sentido al iniciar y se rechaza antes de enviar nada. Un inicio que
devuelve una ejecución abierta existente conserva el memo y los atributos de búsqueda de esa ejecución.

Son políticas de workflow, no tiempos de espera HTTP ni de sondeo de resultados. En particular, `WorkflowResultOptions::timeout` solo detiene la espera de la llamada local `result()`. No cierra, cancela ni modifica la ejecución. Quien llama puede inspeccionar la identidad devuelta y volver a esperar. Un plazo configurado con `WorkflowStartOptions` es estado duradero del servidor; al vencer, el servidor cierra la ejecución con resultado terminal `timed_out`.

## Grupos paralelos deterministas {#deterministic-parallel-groups}

`WorkflowContext::parallel` y su alias `join` componen actividades, workflows hijos, temporizadores, grupos mixtos y grupos anidados sin añadir comandos nuevos de Server. Los constructores de `ParallelOperation` difieren cada hoja hasta conocer el árbol completo:

```rust
use durable_workflow::{json, ChildWorkflowOptions, ParallelOperation};
use std::time::Duration;

let results = ctx.parallel(vec![
    ParallelOperation::activity("load-profile", json!(["customer-42"])),
    ParallelOperation::group(vec![
        ParallelOperation::child_workflow(
            "quote-shipping",
            ChildWorkflowOptions::new("shipping-workers"),
            json!(["customer-42"]),
        ),
        ParallelOperation::timer(Duration::from_secs(1)),
    ]),
]).await?;
```

Cada hoja contiene la identidad estable compartida del grupo y su ruta completa de fuera hacia dentro. Los resultados satisfactorios conservan la estructura y el orden anidados de entrada. `Error::ParallelFailed` conserva la causa tipada de la hoja, la ruta determinista del miembro, la ruta del grupo y los hermanos completados. Los historiales pendientes y completados se reproducen sin reprogramar; los duplicados exactos y las finalizaciones tardías no cambian el resultado posicional elegido.

## Selección duradera de la primera finalización {#durable-first-completion-selection}

`WorkflowContext::select` y `select_keyed` inician conjuntamente dos miembros,
como una actividad, un workflow hijo, un temporizador, una señal, una espera de
condición o un grupo de workflows hijos, y continúan desde el ganador
registrado por el runtime. Native Server solo admite los pares que lista en
`selection_member_pairs` y rechaza las demás formas con
`development_selection_shape_unqualified`; consulta
[pares de selección](../features/concurrency.md#selection-pairs):

```rust
use durable_workflow::{json, ParallelOperation, SelectionKey};
use std::time::Duration;

let selected = ctx.select_keyed(vec![
    ("resolver", ParallelOperation::activity("resolve-request", json!([request_id]))),
    ("deadline", ParallelOperation::timer(Duration::from_secs(2))),
]).await?;

if selected.key == SelectionKey::Name("deadline".to_string()) {
    if let Some(resolver) = selected.handle(&SelectionKey::Name("resolver".to_string())) {
        resolver.cancel().await?;
    }
}
```

`SelectionResult` conserva clave/índice estable, tipo e identidad de operación, valor o fallo tipado y un `DurableOperationHandle` por miembro. Un miembro que no gana continúa salvo que el workflow espere posteriormente `handle.await_result()` o `handle.cancel()`. El futuro de cancelación devuelve unit; solo el historial confirmado `SelectionOperationCancelled` demuestra que ganó la cancelación. La reproducción avanza más allá de una solicitud sin marca y `await_result()` sigue devolviendo una finalización confirmada antes. El reinicio y la reproducción consumen el ganador persistido; los eventos terminales posteriores o duplicados no lo cambian.

## Operaciones de servicio {#service-operations}

Desde la versión 4.0.0, `ctx.call_nexus_service_with_options` llama a una
operación que un espacio de nombres publica en el catálogo de servicios
(Nexus), y `ctx.call_nexus_service` llama a una del propio espacio de nombres
del workflow. Consulta
[Llamadas de servicio entre espacios de nombres](./service-operations.md) para
publicar una. La reproducción devuelve el resultado registrado sin volver a
llamar:

```rust
use durable_workflow::{NexusServiceOptions, Value, WorkflowContext};

async fn bill(ctx: WorkflowContext, order: Value) -> durable_workflow::Result<Value> {
    let mut options = NexusServiceOptions::new();
    options.target_namespace = Some("billing".into());
    let reply = ctx
        .call_nexus_service_with_options("billing", "invoices", "create", options, order)
        .await?;
    reply.result.deserialize()
}
```

Una llamada fallida devuelve `Error::NexusOperationFailed`, cuyos `status`,
`exception_type` y `message` describen el fallo y cuyo `service_call_id`
identifica la llamada.

La llamada espera el resultado de forma predeterminada. Con `options.wait_for`
establecido en `NexusWaitFor::Accepted`, retorna en cuanto la llamada es
admitida, y su desenlace posterior no llega al workflow. En un Server que no
ejecuta llamadas de servicio, devuelve `Error::ServiceOperationsUnavailable` y
no envía nada.

## Compensación de sagas {#saga-compensation}

Registra una compensación solo cuando haya terminado la actividad de avance correspondiente y pasa el resultado de avance a `Saga::finish`:

```rust
let mut saga = ctx.saga();
let outcome = async {
    let flight = ctx.activity("trip.reserve-flight", json!([])).await?;
    saga.add_compensation("trip.cancel-flight", json!([flight]))?;

    let hotel = ctx.activity("trip.reserve-hotel", json!([])).await?;
    saga.add_compensation("trip.cancel-hotel", json!([hotel]))?;

    ctx.activity("trip.charge", json!([])).await?;
    Ok(json!({"status": "booked"}))
}.await;

saga.finish(outcome).await
```

Un fallo manejado ejecuta el comando de actividad existente en orden inverso de registro, una compensación a la vez. La compensación se detiene en su primer fallo. `Error::SagaCompensationFailed` conserva ambos errores tipados, el tipo de actividad de compensación y su orden de registro durante reinicio y reproducción. La operación terminal `cancel_workflow` no reanuda el código para ejecutar compensaciones.

## Efectos secundarios deterministas y marcadores de versión {#deterministic-side-effects-and-version-markers}

El SDK de Rust registra valores no deterministas pequeños con `WorkflowContext::side_effect` y deriva UUIDv4 deterministas con `WorkflowContext::uuid_v4`. Una reproducción desde cero decodifica el valor registrado sin volver a invocar el callback; marcadores reordenados, ausentes, duplicados o incompatibles con el códec devuelven `Error::NonDeterministicReplay` tipado.

Utiliza `WorkflowContext::get_version(change_id, min_supported, max_supported)` para mantener compatibles con la reproducción las ramas antiguas y nuevas durante un despliegue. Las ejecuciones nuevas registran `max_supported`; las existentes reutilizan el marcador duradero. `patched(change_id)` ofrece la forma booleana del despliegue y `deprecate_patch(change_id)` conserva el marcador tras finalizar la rama heredada. Consulta [Efectos secundarios](/docs/features/side-effects/) y [Versionado](/docs/features/versioning/) para la semántica duradera compartida. Antes de aumentar `min_supported` o eliminar una rama de `patched()`, usa la [comprobación de uso de versiones](/docs/features/versioning/#check-version-usage) para localizar las ejecuciones abiertas que aún dependen de ella; desde 6.8.0, `Client::workflow_version_usage(VersionUsageOptions::new(workflow_type, change_id, min_version))` la lee, una página por llamada. Los marcadores registrados por el SDK de Rust se clasifican igual que los de otros SDK.

## Logging de workflows consciente del replay {#workflow-logging}

Rust SDK 4.17.0 añade `ctx.logger().info("message")` para observaciones desde el código del workflow. Envía los eventos al subscriber `tracing` existente de la aplicación con el target `durable_workflow::workflow` y los campos inmutables vinculados por el SDK `namespace`, `workflow_instance_id` y `workflow_run_id`. Configure el subscriber del host; el SDK no instala uno global.

Las llamadas de log normales vuelven a ejecutarse cuando un worker reconstruye el historial del workflow. El logger del workflow permanece silencioso durante el replay del prefijo confirmado, las consultas/replay offline y los historiales completados, incluso tras reemplazar el worker en frío, y fuera de una invocación activa. Solo puede emitir en ejecución nueva más allá de ese prefijo y con una identidad de run completa y vinculada. `ctx.replay_state()` observa ese límite vivo del historial consumido, en lugar de un booleano fijado al iniciar la tarea:

| `WorkflowReplayState` | Observación |
| --- | --- |
| `Replaying` | Reconstrucción de historial confirmado o de una consulta; se suprimen los logs del workflow. |
| `Executing` | Ejecución nueva más allá del prefijo confirmado; reintentar una tarea no confirmada puede repetir logs. |
| `Unavailable` | Fuera de esta invocación del workflow o sin lectura segura del estado; se suprimen los logs del workflow. |

Mantenga el orden de comandos durables independiente de este estado de observación y de la entrega de logs. Un log de un intento no confirmado puede repetirse tras un fallo o retry; el logger no es un outbox exactamente una vez. Mantenga los handlers de la aplicación acotados y no bloqueantes, por ejemplo con una cola de logging propia. Los panics del subscriber con desenrollado de pila se aíslan del resultado del workflow; los abortos del proceso y handlers bloqueantes siguen siendo responsabilidad de la aplicación.

Consulte la [guía de logging publicada](https://github.com/durable-workflow/sdk-rust/blob/4.17.0/README.md#workflow-logging), la [API WorkflowLogger](https://rust.durable-workflow.com/durable_workflow/struct.WorkflowLogger.html) y la [API WorkflowReplayState](https://rust.durable-workflow.com/durable_workflow/enum.WorkflowReplayState.html). Los [controles de ciclo de vida/deadline desde el registro](https://github.com/durable-workflow/sdk-rust/pull/269#issuecomment-6868388853) y la [aceptación de logging con cuatro procesos](https://github.com/durable-workflow/sdk-rust/pull/269#issuecomment-6868494262) se registraron en la tupla nombrada native Server 3.10.0 linux/amd64. Los demás bindings y la cualificación más amplia de replay/productor mantienen su propio alcance.

## Hora del workflow segura para replay {#replay-safe-workflow-time}

`WorkflowContext::replay_now()` devuelve la hora de negocio UTC segura para
replay como `Result<DateTime<Utc>>`. En la entrada normal es el inicio del run (para un sucesor de redrive, el inicio del run original) tomado del `replay_clock` de la tarea (Server 3.6.0 y posteriores). Después de
cada paso duradero consumido compatible (actividades, temporizadores, workflows
hijos, grupos validados) es la hora registrada de ese paso.
Una espera de condición marcada para el reloj de resolución v1 devuelve su
instante de resolución registrado cuando una señal la satisface (Rust SDK 5.1.0
y posteriores, con Server nativo 3.34.0 o Workflow 2.48.0). Cualquier otra
espera de condición satisfecha conserva el valor anterior, y una espera de
condición que agota su tiempo devuelve la hora registrada de su temporizador de
timeout (Rust SDK 4.31.0 y posteriores). Consulta
[Esperas de condiciones](./python.md#condition-wait-clock). Una espera de
señal satisfecha también conserva el valor anterior (Rust SDK 4.32.0 y
posteriores), porque Server registra `SignalApplied` solo cuando se completa la
tarea de workflow que reanuda la ejecución. Las versiones anteriores reproducen
la hora de `SignalApplied`, que su primera ejecución no podía leer. Las lecturas repetidas entre pasos duraderos devuelven el mismo
valor, y cada replay devuelve los mismos valores. Después de `select()` o `select_keyed()`, el reloj devuelve la hora registrada de la decisión de selección (Rust SDK 4.29.0 y posteriores), aunque un miembro perdedor termine más tarde. Ordena los eventos emitidos por offset del stream, secuencia del outbox o un contador local al workflow, no por esta marca temporal.

Cuando el SDK no puede demostrar la hora, devuelve
`Error::ReplayClockUnavailable`. Eso incluye las operaciones en línea y locales
(efectos secundarios, marcadores de versión, actividades locales, memos), que
siguen sin estar disponibles hasta que Core defina una hora persistida para
ellas. Una lectura del reloj justo después de uno de esos pasos no es portable
entre runners ni en flotas mixtas; consulta
[Las lecturas del reloj tras pasos en línea no son portables](./python.md#inline-step-clock-reads).
El replay sin conexión proporciona un portador con
`WorkflowHistory::replay_clock(carrier)`. Consulta la
[semántica del reloj entre SDK](./python.md#advancing-replay-clock) para ver la
lista completa, la regla para consultas y validaciones, el estado de publicación
y la nota de actualización.

## Reglas de determinismo de Rust {#rust-determinism-rules}

Una reproducción debe generar los mismos comandos duraderos, en el mismo orden, para la entrada y el historial registrados. Las colecciones, relojes y primitivas de concurrencia normales de Rust no mantienen automáticamente ese contrato:

| Patrón en el código del workflow | Sustitución duradera |
| --- | --- |
| Programar mientras se recorre un `HashMap` | Ordene primero las claves o use un `BTreeMap`. |
| Leer el reloj, `thread_rng` o un UUID nuevo | `ctx.replay_now()` para la hora de negocio; registra otros valores con `ctx.side_effect(...)` o usa una actividad. |
| `tokio::time::sleep` o `std::thread::sleep` | `ctx.sleep(...)` o `ctx.start_timer(...)`. |
| `tokio::select!` o carreras de futuros normales | `ctx.select(...)` o `ctx.select_keyed(...)`. |
| Llamadas duraderas concurrentes sin seguimiento | `ctx.parallel(...)` con un orden estable de entrada. |
| Red, archivos o E/S externa mutable | Una actividad registrada. |
| Cambiar el orden de comandos existentes al desplegar | Una rama estable de `ctx.get_version(...)`, probada con el historial registrado. |

Los efectos externos de las actividades aún deben ser idempotentes; el determinismo no hace seguro repetir un pago o una escritura. Consulte [idempotencia y determinismo](../constraints/idempotent-vs-deterministic.md).

## Pruebas sin conexión y reproducción {#offline-testing-and-replay}

Estas API requieren Rust SDK **4.5.0 o posterior**. Compruebe `Cargo.lock`: la combinación de instalación independiente anterior puede seleccionar un crate más antiguo sin ellas. La [validación de la instalación normal de 4.5.0](https://github.com/durable-workflow/sdk-rust/issues/105#issuecomment-6362112580) verifica doce controles sin Server, este ejemplo compilado y exportación/reproducción de un Server 2.11.0 real. No promueve una nueva combinación Server/SDK.

### Pruebas unitarias de actividades y workflows {#rust-activity-workflow-tests}

`testing::WorkflowEnvironment` ejecuta workflows y actividades registrados en el proceso actual. Use `from_worker(worker)` para reutilizar los registros de la aplicación o registre callbacks directamente; `worker_mut()` expone las API tipadas habituales de registro. Los mocks son explícitos: los callbacks reales ejecutan su código, así que sustituya deliberadamente los efectos externos.

Use `durable-workflow = "=4.5.0"` para la receta verificada, Tokio con `macros`, `rt-multi-thread` y `time`, y `serde_json = "1"` para el helper de exportación siguiente. Guarde el ejemplo publicado como `examples/workflow_testing.rs` y ejecute `cargo run --example workflow_testing`:

```rust
//! Run with `cargo run --example workflow_testing`; no Server is required.
use durable_workflow::{
    json,
    testing::{WorkflowEnvironment, WorkflowHistory},
    Result,
};

#[tokio::main]
async fn main() -> Result<()> {
    let mut env = WorkflowEnvironment::new()?;
    env.register_activity("greet", |_, args| async move {
        Ok(json!(format!(
            "Hello, {}!",
            args[0].as_str().unwrap_or("friend")
        )))
    });
    env.register_workflow("hello", |ctx, args| async move {
        ctx.activity("greet", args).await
    });

    // An activity unit test executes the real callback and argument adapters.
    assert_eq!(
        env.run_activity("greet", "Ada").await?,
        json!("Hello, Ada!")
    );
    // A workflow unit test may replace activity callbacks explicitly.
    env.mock_activity("greet", |_, args| async move {
        Ok(json!({"greeting_for":args[0]}))
    });
    assert_eq!(
        env.run_workflow("hello", "Ada").await?,
        json!({"greeting_for":"Ada"})
    );

    // Replay executes the same registered workflow without running activities.
    // In a deployment test, read the JSON produced by dw workflow:history-export
    // or Client::export_workflow_history instead of this captured test history.
    let history = WorkflowHistory::from_export(env.last_history().unwrap().export())?;
    assert!(env.replay(&history)?.completed);
    println!("activity, workflow and offline replay passed");
    Ok(())
}
```

`run_activity` directo ejecuta un intento. En `run_workflow`, la política de reintentos registrada se aplica antes de entregar un fallo definitivo al workflow. Los fallos reales o simulados de actividades remotas/locales usan `Error::ActivityFailed` tipado, con tipo de excepción, número de intento y marca no reintentable; un error de workflow no capturado conserva su variante Rust original. Los heartbeats se capturan localmente. Use las variantes `*_avro_value` cuando JSON no pueda conservar el valor Avro original.

### Reproducir una ejecución exportada {#rust-replay-export}

Registre el workflow candidato y cargue un bundle JSON completo de `dw workflow:history-export` o `Client::export_workflow_history(workflow_id, run_id).await?`. Añada este helper al ejemplo anterior; usa esos imports y espera un fixture completado:

```rust
fn replay(env: WorkflowEnvironment) -> std::result::Result<(), Box<dyn std::error::Error>> {
let export = serde_json::from_slice(&std::fs::read("workflow-history.json")?)?;
let history = WorkflowHistory::from_export(export)?;
let report = env.replay(&history)?;
assert!(report.completed); // A running snapshot can remain durably pending.
Ok(())
}
```

Para el historial sin procesar, combine **todas las páginas** y use `WorkflowHistory::from_history("hello", original_input, response)`, aportando la cola original cuando falte. Conserve la entrada y los resultados registrados; se rechazan payloads podados/redactados, referencias externas sin resolver y tokens de página restantes. El helper de exportación resuelve las referencias al descargar. La reproducción no contacta con Server ni ejecuta callbacks de actividad.

La reproducción usa las rutas del worker para decodificación, efectos laterales, marcadores de versión y resoluciones select registradas. Los comandos cambiados o reordenados devuelven `Error::NonDeterministicReplay(ReplayFailure)` con `sequence`, `expected` y `actual`; el control instalado sobre una exportación real detecta una actividad cambiada en la secuencia 3. Los comandos nuevos más allá de la instantánea también fallan. Una instantánea abierta puede mostrar un prefijo pendiente duradero en vez de completarse: compruebe el resultado esperado y pruebe ramas nuevas con ejecuciones nuevas en el proceso y pruebas de integración. Consulte los [controles publicados de reproducción](https://github.com/durable-workflow/sdk-rust/blob/4.5.0/tests/workflow_testing.rs).

### Límites de ejecución {#rust-test-execution-limits}

Se omiten las esperas de temporizadores y reintentos. Los callbacks paralelos se ejecutan en orden de comandos, así que este entorno no prueba carreras de planificación ni rendimiento. No simula colas, concesiones ni despliegues. Los callbacks deben ceder el control; `max_steps(n)` limita turnos duraderos, comandos e intentos (10 000 por defecto), mientras que `tokio::time::timeout` puede acotar el tiempo de callbacks asíncronos.

La simulación de timeouts de actividad, **nuevas carreras select**, señales, hijos, servicios, sesiones, continue-as-new y cancelación requieren integración; los comandos no soportados devuelven `Error::Testing`. Un ganador select registrado puede reproducirse aunque no se simule una carrera nueva. Mantenga pruebas con runtime real para esos límites. Consulte la [API de pruebas](https://rust.durable-workflow.com/durable_workflow/testing/index.html) y el [contrato de ejecución publicado](https://github.com/durable-workflow/sdk-rust/blob/4.5.0/README.md#testing-without-a-server).

## Compatibilidad de entrada y recuperación {#entry-compatibility-and-recovery}

**Soporte publicado.** El SDK Rust 3.5.6 incorporó la protección de entrada descrita a continuación, con enrutamiento y recuperación en Server 2.9.9. Son las versiones mínimas para estas funciones; instale las versiones estables actuales para recibir correcciones de seguridad.

`Worker::register_typed_workflow` y los adaptadores tipados con estado deserializan la entrada registrada antes de invocar el manejador de aplicación o su fábrica de estado. Una forma de entrada incompatible comunica el tipo de fallo de tarea `WorkflowEntryArgumentsMismatch` y el motivo `workflow_entry_arguments_mismatch`, sin enviar `fail_workflow`. El error local del SDK es `Error::HandlerType` para entrada de workflow, con el workflow y el tipo Rust esperado en vez del valor registrado. Los manejadores de workflow de bajo nivel no reciben nuevas comprobaciones de firma Rust. Un error devuelto después de entrar correctamente en el manejador de aplicación sigue siendo un fallo normal del workflow, aunque su texto se parezca al diagnóstico de entrada.

El worker gestionado anuncia `workflow_entry_arguments_validation` automáticamente. Un Server validado conserva la tarea fallida bloqueada para replay y deja la ejecución original no terminal. Los runtimes anteriores pueden reintentar la tarea, por lo que el SDK solo no establece el contrato completo de recuperación.

Use `Client::describe_workflow_run(workflow_id, run_id)` para inspeccionar el original y el endpoint de depuración de la ejecución seleccionada para consultar el motivo de tarea. Restaure la decodificación de entrada y el código compatibles antes de llamar a `Client::repair_workflow_run(workflow_id, run_id)` en el [procedimiento de recuperación](../failures-and-recovery.md#service-entry-recovery). Devuelve `repair_dispatched` o `repair_not_needed`, y rechaza una ejecución que ya no es la actual con `historical_run_command_rejected`. Conserve la entrada, el historial, el namespace, la cola, el build y los plazos originales; versione los cambios de comandos durables dentro de un manejador compatible y valide el replay en frío. Consulte el [enrutamiento de definiciones](./worker-compatibility-routing.md#definition-fingerprint-evolution).

## Cancelar, terminar y manejar resultados terminales {#cancel-terminate-and-handle-terminal-outcomes}

En modo servicio, `cancel_workflow` y `terminate_workflow` cierran la ejecución inmediatamente. Registran resultados terminales distintos, pero ninguno pide al código realizar limpieza. Utiliza `request_cancellation()` con workers cooperativos para una limpieza acotada. Consulta la [guía de cancelación cooperativa](/docs/polyglot/cancellation) para políticas de operaciones, supervisión y recuperación. Para cancelar una parte de un workflow mientras la ejecución continúa, utiliza un [ámbito de cancelación](/docs/polyglot/cancellation#cancellation-scopes).

```rust
use durable_workflow::{Client, WorkflowCommandOptions};

# async fn cancel(client: &Client) -> durable_workflow::Result<()> {
client.cancel_workflow(
    "order-42",
    WorkflowCommandOptions::new()
        .reason("customer withdrew the order")
        .request_id("cancel-order-42"),
).await?;
# Ok(())
# }
```

`cancel_workflow` y `terminate_workflow` dirigidos a una instancia resuelven la ejecución actual en el servidor. Para restringir la operación a una ejecución seleccionada, utiliza `cancel_workflow_run`, `terminate_workflow_run` o los métodos del handle `cancel_selected_run` y `terminate_selected_run`. Si la ejecución seleccionada ya no es actual, `Error::WorkflowCommandRejected` expone el motivo estable `historical_run_command_rejected` con ID de workflow y ejecución, alcance de destino, estado HTTP y cuerpo de respuesta.

Las llamadas satisfactorias a `WorkflowHandle::result` siguen devolviendo el valor JSON decodificado. Maneja las variantes terminales tipadas para los demás resultados. Decide según los campos estables de motivo y categoría en lugar del texto mostrado:

<!-- docs-example id="rust.typed-workflow-timeouts" -->
```rust
use durable_workflow::{Error, WorkflowHandle, WorkflowResultOptions};

# async fn wait(handle: WorkflowHandle) -> durable_workflow::Result<()> {
match handle.result(WorkflowResultOptions::default()).await {
    Ok(value) => println!("completed: {value}"),
    Err(Error::WorkflowCancelled(outcome)) => {
        println!("cancelled {:?}: {}", outcome.run_id, outcome.reason);
    }
    Err(Error::WorkflowTerminated(outcome)) => {
        println!("terminated: {}", outcome.reason);
    }
    Err(Error::WorkflowFailed(outcome)) => {
        println!("failure {:?}: {:?}", outcome.failure_id, outcome.exception_class);
    }
    Err(Error::WorkflowTimedOut(outcome)) => match (
        outcome.reason.as_str(),
        outcome.failure_category.as_deref(),
    ) {
        ("result_wait_timeout", Some("client_timeout")) => {
            println!(
                "caller deadline for {} / {:?}; the run may still be open",
                outcome.workflow_id, outcome.run_id,
            );
        }
        ("execution_timeout" | "run_timeout", category) => {
            println!(
                "server timeout for {} / {:?}: reason={} category={:?}",
                outcome.workflow_id, outcome.run_id, outcome.reason, category,
            );
        }
        (reason, category) => {
            println!("other typed timeout: reason={reason} category={category:?}");
        }
    }
    Err(error) => return Err(error),
}
# Ok(())
# }
```

Cada resultado terminal contiene las identidades de workflow y ejecución. También conserva motivo público, categoría e identidad del fallo, tipo y clase de excepción, estado no reintentable, mensaje y carga útil de excepción cuando el servidor los proporciona. Un plazo de espera local tiene motivo `result_wait_timeout` y categoría `client_timeout`; un vencimiento del servidor es una ejecución terminal `timed_out` con motivo estable `execution_timeout` o `run_timeout`.

Los handles devueltos por ambos métodos de inicio conservan el `run_id` seleccionado. `WorkflowHandle::result` describe esa ruta específica, por lo que reutilizar el ID de workflow para una ejecución posterior no hace que la espera devuelva silenciosamente el resultado de la nueva. Conserva `outcome.workflow_id` y `outcome.run_id` en registros, métricas y registros de reintento; utiliza búsquedas a nivel de instancia solo si quieres seguir la ejecución actual.

## Actualizaciones de workflow {#workflow-updates}

Rust admite actualizaciones duraderas en las funciones de cliente de aplicación, handle seleccionado y autoría de workers. Utiliza `Client::update_workflow` o `WorkflowHandle::update` para valores compatibles con JSON y sus métodos correspondientes `update_workflow_avro_value` o `update_avro_value` para valores Avro explícitamente tipados.

Los workers registran manejadores con nombre mediante `Worker::register_update`; utiliza `register_update_avro_value` si el manejador consume y devuelve valores Avro directamente. Una actualización modifica el workflow de forma duradera y devuelve un resultado. Es distinta de las señales sin espera y las consultas de solo lectura mediante reproducción.

### Fallos de entrada y reproducción de actualizaciones {#update-input-and-replay-failures}

Este comportamiento está disponible desde la versión 5.4.0 del SDK de Rust.

Si el worker no puede decodificar los argumentos de una actualización
aceptada, la actualización falla con `update_argument_decode_failed` y un
mensaje fijo. La ejecución del workflow continúa. Los clientes pueden llamar a
`Error::update_execution_failure()` para obtener el comprobante del fallo y
los identificadores del workflow, la ejecución, la actualización y el fallo.
Un manejador Avro que asigna sus propios argumentos puede devolver
`Error::UpdateArgumentDecode` si esa asignación falla.

Sin protección de payloads, Native Server rechaza al enviar la actualización los argumentos que no coinciden con el contrato del manejador de la ejecución y devuelve `invalid_update_arguments`. Ningún worker recibe esa actualización. Con protección de payloads, el worker comprueba los argumentos.

En Native Server 3.35.0, el recibo de la actualización fallida incluye un mensaje y un ID de fallo. El tipo de excepción solo aparece en el evento de historial `UpdateCompleted` sin protección. Con protección de payloads, Native registra `ProtectedUpdateFailed` y devuelve el mensaje genérico «Protected update execution failed.». [Server #1508](https://github.com/durable-workflow/server/issues/1508) sigue el trabajo para conservar el código fijo en los fallos protegidos.

Si un worker no puede decodificar la entrada o el resultado de una
actualización persistida, la tarea del workflow informa
`payload_type_mismatch` y la secuencia del evento en el historial. Un worker
compatible puede reanudar la misma ejecución. Durante la reproducción,
el workflow lee los argumentos persistidos mediante `WorkflowContext::updates`
o `updates_avro_value`. Los manejadores solo se ejecutan para actualizaciones
recién asignadas.

### Validadores de actualización {#update-validators}

Rust SDK 4.25.0 y posteriores permiten que un worker rechace una actualización
antes de aceptarla. Registra un validador con `Worker::register_update_validator`,
después del handler de actualización con el mismo nombre:

```rust,ignore
worker.register_update("orders", "approve", |_ctx, args| async move { Ok(args) });
worker.register_update_validator("orders", "approve", |_ctx: QueryContext, args: Value| {
    if args[0].as_u64() == Some(0) {
        return Err(UpdateRejection::new("amount must be positive")
            .with_validation_error("amount", "must be positive"));
    }
    Ok(())
});
```

`register_update_validator_avro_value` recibe valores Avro. Un validador de estado
reproducido, `register_replayed_update_validator::<S>`, lee una copia separada
del estado reproducido del workflow; debe usar el mismo tipo de estado que el
workflow reproducido. El worker anuncia el validador, rechaza el registro cuando
el Server no anuncia la validación síncrona de actualizaciones y consulta juntas
las tareas de workflow y de validación de actualizaciones. Para cada tarea de
validación, ejecuta solo el validador:

- `Ok(())` aprueba la actualización y el Server la acepta.
- Un `UpdateRejection` la rechaza con `update_validator_rejected`, el mensaje,
  el tipo y los errores de validación. La actualización nunca se acepta y su
  handler nunca se ejecuta. El Server registra el rechazo solo como un evento de
  auditoría `UpdateRejected`.
- Un validador que añade un comando de workflow se rechaza con
  `UpdateValidatorCommandRefused`, y un panic o un fallo de reproducción informa
  `update_validation_worker_failed`.

En el cliente, `Error::update_validator_rejection()` devuelve el mensaje, los
errores de validación y los IDs del rechazo, y `Error::is_update_validation_failed()`
cubre los tiempos de espera agotados y los fallos del worker. Una actualización
fallida ordinaria no coincide con ninguno. Los validadores nunca se ejecutan
durante la reproducción. Los interceptores del worker envuelven las tareas de
validación de actualizaciones mediante `execute_update_validation_task`; ven la
decisión del validador, pero no pueden cambiarla.

## Sobre de cargas útiles {#payload-envelope}

Las entradas de workflow, señales, actividades, consultas y resultados utilizan el contrato publicado `PayloadEnvelope`: un `codec` y un `blob` codificado. La ruta predeterminada `avro` del SDK utiliza su dependencia declarada `apache-avro` y el esquema Value fijo y versionado de la plataforma; no construyas el blob manualmente ni sustituyas el sobre por un registro específico de implementación.

<!-- docs-example id="rust.avro-payload-envelope" -->
```rust
use durable_workflow::{decode_payload, json, PayloadEnvelope, Result, Value};

fn round_trip() -> Result<()> {
    let envelope = PayloadEnvelope::avro(&json!({"order_id": "order-42"}))?;
    assert_eq!(envelope.codec, "avro");

    let decoded: Value = decode_payload(&envelope)?;
    assert_eq!(decoded["order_id"], "order-42");
    Ok(())
}
```

`start_workflow` y `start_workflow_with_options` aplican automáticamente este sobre a sus entradas serializables. Utiliza los auxiliares públicos solo si un programa necesita intercambiar directamente un sobre.

Cuando el tipo Serde solicitado es un mapa como `BTreeMap` o `HashMap`, Rust puede decodificar un array PHP vacío (`[]`) como un mapa vacío, incluso en un campo anidado. Una lista con elementos sigue dando error al decodificarse como mapa. Rust codifica un mapa vacío como un mapa Avro, y la decodificación a `serde_json::Value` conserva la distinción entre `[]` y `{}`.

### Límites de decodificación {#avro-decode-limits}

Desde 6.5.0, el decodificador binario de Avro aplica los límites que comparten todos los SDK de Durable Workflow. Una carga útil decodifica como máximo 1.048.576 valores, contando una vez cada valor y cada clave de mapa; si los supera, se rechaza con `avro_value_limit_exceeded`. Un bloque de array o de mapa que declara más elementos que los bytes que quedan en la carga útil se rechaza con `avro_block_count_exceeds_input` antes de reservar memoria, y el anidamiento sigue limitado a 1.024 niveles. Cada rechazo es un `Error::Codec` cuyo mensaje empieza por su código. `AvroDecodeLimits::new().with_max_values(n).with_max_depth(d)` construye los límites, y `set_avro_decode_limits(...)` los fija para todo el proceso antes de que se ejecute cualquier cliente o worker. `with_max_depth` solo puede reducir el límite de anidamiento, por ejemplo a 64, y un límite más bajo también rechaza cargas útiles ya registradas en historiales de workflow.

## Heartbeats de actividad {#activity-heartbeats}

Para actividades remotas, `ActivityContext::heartbeat(...).await` devuelve `Result<ActivityHeartbeatResponse>`. Propague los errores e inspeccione `should_stop()` en una respuesta correcta. Los fallos de peticiones directas incluyen `Error::Transport` y rechazos HTTP tipados como `Error::ActivityTaskRejected`. Una reclamación con supervisión cooperativa puede devolver `Error::ActivityExecutionAbandoned` cuando fallan los heartbeats o las comprobaciones de titularidad. Detenga el trabajo externo al perder autoridad. No suponga que un callback siempre llega al código de limpieza de la aplicación.

La primera ventana de heartbeat empieza al reclamar la actividad en el entorno de ejecución, antes de entregar la tarea. Un heartbeat registrado usa su marca de tiempo del entorno, no la recepción del llamador. Elija una cadencia con margen suficiente dentro del tiempo configurado, limite cada paso de trabajo o E/S y reserve tiempo para pausas, latencia y posibles reintentos de transporte. Siga las [recomendaciones de cadencia](../features/heartbeats.md#heartbeat-cadence-and-receipts). No se promete una programación automática de heartbeats de progreso ni de agrupación.

Al cancelar, libere recursos locales del proceso cuando la ejecución aún lo permita y vuelva con prontitud. El estado duradero rechaza una finalización tardía y no permite convertir una ejecución cancelada o terminada en éxito. Los workers gestionados siguen sondeando tras ese rechazo definitivo y después de reiniciar.

### Reanudar tras un heartbeat confirmado {#resume-activity-checkpoint}

Cuando el worker y el servidor admiten la versión 1 de reanudación por heartbeat, un heartbeat con datos de la aplicación puede guardar un punto de control para la ejecución lógica de la actividad. Al empezar un reintento, usa `ctx.last_heartbeat_checkpoint()` para leer la instantánea fija y su hora de confirmación original. Un intento compatible sin datos guardados devuelve `Ok(None)`. Un contexto incompatible indica `ActivityHeartbeatResumeUnavailable`.

Si se pierde la confirmación, reanuda desde el estado que guardó el servidor. La política de reintentos y los plazos siguen vigentes. Usa claves de idempotencia estables y verifica el recibo del proveedor antes de repetir una operación externa. La operación externa se confirma por separado. [Reintentos de actividades e idempotencia](../constraints/execution-guarantees.md#activity-execution-is-at-least-once). [Ejemplo de punto de control del SDK](https://github.com/durable-workflow/sdk-rust/blob/4.25.0/README.md#acknowledged-activity-checkpoints).

Si una operación externa exige titularidad exclusiva, haz que el proveedor rechace los tokens de cercado obsoletos.

Para imágenes del servidor, autenticación y topología de producción, continúa en la [guía de configuración del servidor](/docs/polyglot/server).
