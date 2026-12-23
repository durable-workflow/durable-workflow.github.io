---
sidebar_position: 6
title: Migrar desde los workflows de Laravel (Rust)
description: Mueve los workflows de Laravel for Rust a Durable Workflow con el crate durable-workflow-laravel y relaciona cada concepto de workflow con su equivalente en Durable Workflow.
tags:
  - Rust
  - Laravel
  - migration
  - workers
keywords:
  - Laravel for Rust
  - laravel-rust
  - durable-workflow-laravel
  - migración de workflows en Rust
  - durable-workflow:work
---

# Migrar desde los workflows de Laravel (Rust) {#coming-from-laravel-workflows-rust}

Laravel for Rust (`laravel-rust`) incluye workflows duraderos. El método `handle` de una struct
`#[workflow]` registra cada `run.step` en un almacén y continúa desde el último paso registrado.
Eso cubre muchas aplicaciones. Esta página es para el momento en que necesitas algo más que una
secuencia de pasos, esperas y pausas en una cola. Algunos ejemplos son workflows hijos, señales
y consultas, pasos en paralelo, continue-as-new, heartbeats de actividades, versionado, workers
en otros lenguajes o un runtime con su propio historial e interfaz.

Durable Workflow se ejecuta en la misma aplicación. El crate `durable-workflow-laravel` añade un
service provider, un punto de entrada `DurableWorkflow` que se puede inyectar, un comando
`durable-workflow:work` y un fake para pruebas. Los dos tipos de workflow pueden convivir
mientras los migras de uno en uno.

## Conceptos lado a lado {#concepts-side-by-side}

| Laravel for Rust | Durable Workflow | Notas |
| --- | --- | --- |
| `#[workflow] impl Checkout { async fn handle(self, run: &Run) }` | `worker.register_typed_workflow("orders.checkout", checkout)` | El cuerpo del workflow se reproduce a partir del historial del Server, así que debe ser determinista. |
| `run.step("charge card", work)` | `ctx.activity_typed("orders.charge", input)` | Una actividad se ejecuta en cualquier worker que consulte su cola de tareas, con su propia política de reintentos y sus propios tiempos límite (`ActivityOptions`). |
| `Step::tries` / `Step::backoff` / `Step::timeout` | `ActivityOptions::retry_policy`, `start_to_close_timeout`, `schedule_to_close_timeout`, `heartbeat_timeout` | Las actividades pueden informar su progreso con heartbeats y continuar desde un punto de control. |
| `run.sleep(3.days())` | `ctx.sleep(Duration::from_secs(3 * 86_400))` | Un temporizador duradero que mantiene el Server. |
| `run.wait_for::<T>(token)` y `workflow::resume(token, value)` | Una señal: `workflows.signal(id, "approve", value)` y, en el workflow, `ctx.next_signal("approve")` | Las señales se dirigen por ID de workflow y nombre, no por un token. |
| `run.inbox_for::<T>(token)` y `Inbox::next` | `ctx.next_signal(name)` en un bucle, o un flujo de mensajes (`ctx.message_stream(name)`) | Cada llamada devuelve la siguiente señal en orden de llegada, incluidas las señales enviadas antes de que el workflow llegara a la llamada. |
| `Wait::resume_url` | `DurableWorkflow::signal_url(id, run_id, name, value, expires)` y `signal_url::routes` | Un enlace firmado para una señal a una ejecución. `GET` pide confirmación y `POST` envía la señal una vez. |
| `webhook_url` | Una ruta de tu aplicación que llama a `DurableWorkflow::signal` o `update` | Tú eliges la URL, su autenticación y su validación. |
| `Wait::timeout(5.days())` | `ctx.next_signal("approve").timeout(Duration::from_secs(5 * 86_400))` | Devuelve `None` cuando vence el plazo, como hace Laravel. |
| `workflow::cancel(run_id)` | `workflows.cancel(id, Some("reason"))` | También hay ámbitos de cancelación cooperativa. |
| `workflow::find(run_id)` / `RunInfo` | `client.describe_workflow(id)`, el historial de ejecución y Waterline | |
| `OnboardUser { .. }.start().await` | `workflows.start("users.onboard", input).await` | Inicia en la cola de tareas configurada con un ID generado, salvo que `StartOptions` indique otros valores. |
| `workflow::fake()` y `assert_started` | `DurableWorkflow::fake(&app)` y `assert_workflow_started` | Consulta [Probar con el fake](#test-with-the-fake). |
| `laravel queue:work` ejecuta los avances | `laravel durable-workflow:work` | Los workers consultan el Server. Tu base de datos no necesita tablas de workflows. |

### Esperar una aprobación {#waiting-for-an-approval}

Un workflow de Laravel espera un token y continúa desde una URL:

```rust
let decision = run.wait::<Decision>();
let approve = decision.resume_url(Decision::Approved)?.to_string();
run.step("email the manager", email(approve)).await?;
let decision = decision.timeout(3.days()).await?;
```

En Durable Workflow el workflow espera una señal, y una ruta normal la envía:

```rust
worker.register_typed_workflow("expenses.approve", |ctx, expense: Expense| async move {
    ctx.activity_typed::<_, ()>("expenses.email_manager", expense.clone()).await?;

    let decision = ctx
        .next_signal("decide")
        .timeout(Duration::from_secs(3 * 86_400))
        .await?;

    Ok(decision.is_none())
});
worker.declare_workflow_signals("expenses.approve", &["decide"])?;
```

```rust
async fn decide(
    workflows: Inject<DurableWorkflow>,
    Params(id): Params<String>,
    Json(decision): Json<Decision>,
) -> laravel::Result<StatusCode> {
    workflows.signal(&id, "decide", decision).await?;

    Ok(StatusCode::ACCEPTED)
}
```

### Señales que llegan antes de la espera {#signals-before-the-wait}

`ctx.next_signal` también devuelve una señal que llegó antes de que el workflow alcanzara la
llamada, como puede pasar con una aprobación mientras la actividad de correo todavía se
ejecuta. Como un inbox de Laravel, cada llamada devuelve la siguiente señal con ese nombre en
orden de llegada, y una llamada que agota su timeout no consume nada. Un token de Laravel
conserva valores solo después de que una ejecución lo haya reclamado. Una ejecución de Durable
Workflow conserva todas las señales que se le envían mientras está abierta.

`ctx.wait_signal` hace lo mismo sin timeout, a partir del SDK Rust 6.11.1. Lee cada nombre de señal o bien con `next_signal` o bien con `wait_signal`.
`ctx.next_signal` requiere el SDK Rust 4.33.0 o posterior.

### Enviar la decisión desde un enlace de correo {#send-a-signal-from-a-link}

`DurableWorkflow::signal_url` ocupa el lugar de `resume_url`. Construye un enlace firmado que
envía una señal con argumentos fijos a una ejecución, hasta que caduca:

```rust
let approve = workflows
    .signal_url(workflow.id(), run_id, "decide", Decision::Approved, 3.days())?
    .build()?;
```

Registra `durable_workflow_laravel::signal_url::routes` fuera de los grupos que necesitan una
sesión o un token CSRF, porque la firma es la autorización. Laravel firma el ID del workflow,
el ID de la ejecución, el nombre de la señal, los argumentos, el ID de solicitud y la caducidad
con `APP_KEY`, así que un enlace modificado o caducado recibe `403`.

- Un `GET` del enlace muestra una página de confirmación y no envía nada, así que los
  escáneres de correo que abren enlaces no aprueban nada. El botón de la página hace un POST
  al enlace, que envía la señal.
- Cada POST de un mismo enlace lleva el mismo ID de solicitud, así que el Server registra la
  señal una vez. Por eso las URL de señal necesitan un Server que deduplique los ID de
  solicitud (`capabilities.command_request_keys`, Server nativo 3.9.0 y posteriores). Con
  cualquier otro Server, un POST se rechaza con `501 Not Implemented` y no envía nada.
  `workflows.signal_urls_supported()` indica qué caso aplica.
- Un enlace que ya se usó sigue respondiendo `202 Accepted`, incluso después de que la ejecución
  se cierre, porque el Server devuelve el recibo guardado para su ID de solicitud. Un enlace sin
  usar responde `410 Gone` cuando la ejecución ha terminado o ha continuado como nueva.
- Cualquiera que tenga el enlace puede enviar la señal hasta que caduque y puede leer sus
  argumentos. Elige una caducidad corta y no pongas secretos en los argumentos, que están
  limitados a 2 KiB de JSON.
- El parámetro de consulta `signature` del enlace es la credencial. Ocúltalo en los registros de
  acceso del proxy inverso y del balanceador de carga. La integración nunca lo registra.
- Las rutas permiten 30 solicitudes por minuto por dirección IP de cliente (por usuario para los
  usuarios que han iniciado sesión). Detrás de un balanceador de carga o proxy, configura los
  proxies de confianza de Laravel (`MiddlewareConfig::trust_proxies`) para que el límite cuente
  cada cliente y no el proxy.

## Lo que ganas {#what-you-gain}

- **Workflows hijos** con su propio historial, reintentos, políticas de cierre del padre y
  cancelación.
- **Señales, consultas y actualizaciones**. Envía datos, lee el estado actual y cambia el estado
  con un resultado validado y confirmado.
- **Pasos en paralelo** con `ctx.parallel`, `join` y `select`, con una política de fallos por
  grupo, y sagas con compensación.
- **Continue-as-new** para workflows de larga duración y en bucle, con límites de tamaño de
  historial.
- **Heartbeats y puntos de control confirmados** para actividades largas.
- **Versionado** con `ctx.patched` y pruebas de replay (`durable_workflow::testing`) antes de
  desplegar código de workflow modificado.
- **Patrones inbox y outbox**. Los flujos de mensajes transportan mensajes entrantes en orden, y
  los efectos secundarios se registran una sola vez.
- **Workers políglotas**. El mismo workflow puede llamar a actividades escritas en Go, PHP, Python,
  Rust o TypeScript, porque los payloads usan un único esquema de valores Avro.

## Instalación {#install}

Añade Durable Workflow a tu aplicación de Laravel para Rust.

```sh
cargo add durable-workflow-laravel
```

La integración reexporta el SDK principal como `durable_workflow_laravel::durable_workflow`. Una aplicación creada con `laravel new --rust` ya incluye Laravel para Rust y Serde con `derive`. La integración 0.9.0 requiere Laravel para Rust 0.4.0. Si tu aplicación tiene el requisito `0.3`, cámbialo a `=0.4.0` y conserva las funcionalidades activadas. Si creaste la aplicación a mano, añade las dependencias que le falten.

```sh
cargo add laravel-rust@=0.4.0 --rename laravel
cargo add serde --features derive
```

Activa las funciones opcionales del SDK principal desde la integración. Elige `payload-protection`, `telemetry` o `metrics-prometheus`. Por ejemplo, ejecuta `cargo add durable-workflow-laravel --features payload-protection`.

## Registrar el provider {#register-the-provider}

Importa los tipos habituales de workflows, actividades y handlers desde el preludio de la integración. Registra `DurableWorkflowServiceProvider` y añade tus workflows y actividades en su callback `worker`.

```rust
use durable_workflow_laravel::prelude::*;

async fn charge(_ctx: ActivityContext, order_id: u64) -> laravel::Result<String> {
    Ok(format!("charged order {order_id}"))
}

fn main() -> std::process::ExitCode {
    laravel::Application::configure()
        .with_providers(|providers| {
            providers.add(DurableWorkflowServiceProvider::new().worker(|mut worker, app| {
                worker.register_typed_workflow("orders.checkout", |ctx, order_id: u64| async move {
                    ctx.activity_typed::<_, String>("orders.charge", order_id).await
                });
                worker.register_typed_laravel_activity("orders.charge", app, charge);
                Ok(worker)
            }));
        })
        .run()
}
```

`register_typed_laravel_activity` ejecuta cada intento dentro del ámbito de la aplicación Laravel. La actividad puede usar `laravel::resolve`, la base de datos y la configuración. Para un handler dinámico con JSON, usa `register_laravel_activity`. Un `laravel::Error` se convierte en un `LaravelActivityError` reintentable con el mensaje fijo `Laravel activity failed`. Devuelve un `ActivityError` para elegir el tipo y el mensaje públicos y el indicador de reintento. Si se pierde la asignación de una actividad, el SDK conserva su forma habitual de resolver ese intento.

Configura la conexión con las [variables de entorno compartidas por todos los SDK](./sdk-environment.md):
`DURABLE_WORKFLOW_SERVER_URL`, `DURABLE_WORKFLOW_NAMESPACE`, `DURABLE_WORKFLOW_TASK_QUEUE`
y las variables de credenciales `DURABLE_WORKFLOW_AUTH_TOKEN`, `DURABLE_WORKFLOW_CLIENT_TOKEN`
y `DURABLE_WORKFLOW_WORKER_TOKEN`. La integración 0.7.0 y posteriores leen estos nombres.
La integración 0.8.0 y posteriores también leen `DURABLE_WORKFLOW_AVRO_JSON`, que activa en ambos clientes
y en el worker los payloads Avro JSON cuando el Server los anuncia. Los
ajustes forman la sección `DurableWorkflowConfig`. El cliente de la aplicación nunca recibe el token del worker, así que
un proceso web puede ejecutarse sin la credencial del worker. El
[README del crate](https://github.com/durable-workflow/sdk-rust/tree/main/integrations/laravel)
enumera cada ajuste y su valor predeterminado.

## Desarrollo local {#local-development}

Inicia el servidor de desarrollo en una terminal.

```sh
dw server:start-dev
```

Ejecuta tu aplicación Laravel e inicia su worker en otra terminal.

```sh
laravel durable-workflow:work
```

Con `APP_ENV=local` y un servidor en la interfaz de bucle local, la integración usa la
credencial de desarrollo si ninguna de las tres opciones de credenciales de Durable Workflow
está configurada. Para un servidor remoto, configura `DURABLE_WORKFLOW_SERVER_URL` y
la credencial de cada proceso. Un error de autenticación indica el servidor, el espacio
de nombres y la opción de credenciales que debes revisar.

## Ejecutar un worker {#run-a-worker}

Durante el desarrollo, ejecuta el worker con la CLI `laravel`:

```sh
laravel durable-workflow:work
laravel durable-workflow:work --queue orders --poll-timeout 10 --worker-id web-1
```

Sin la CLI `laravel`, ejecútalo con Cargo mediante `cargo run -- durable-workflow:work`. En
producción, pasa el comando al binario de release, que lleva el nombre de tu proyecto:
`./example-app durable-workflow:work`.

El comando crea un worker con la credencial del worker, ejecuta los callbacks `worker` y
consulta el Server. Ctrl+C o SIGTERM detiene el worker después de sus tareas en curso. El
comando no arranca si no hay workflows ni actividades registrados, o si un nombre de handler
está registrado dos veces.

El provider registra `durable-workflow:work` por sí mismo, así que el comando está
disponible se llame como se llame tu crate. Con tus propias funciones `#[command]`, como un
comando que inicia workflows, no ocurre lo mismo: Laravel for Rust solo las descubre en el
crate de biblioteca de la aplicación llamado `app`. Una aplicación creada con `laravel new` ya
usa ese nombre. Si tu biblioteca tiene otro nombre, define `name = "app"` en la sección `[lib]`
de `Cargo.toml`, o escribe esos comandos como structs de comando y regístralos con
`commands.add`.

## Iniciar workflows e interactuar con ellos {#start-and-interact}

Los handlers reciben `Inject<DurableWorkflow>`:

```rust
use durable_workflow_laravel::{DurableWorkflow, StartOptions};
use laravel::prelude::*;

async fn checkout(workflows: Inject<DurableWorkflow>, Params(order_id): Params<u64>) -> laravel::Result<String> {
    let workflow = workflows
        .start_with("orders.checkout", order_id, StartOptions::new().id(format!("order-{order_id}")))
        .await?;

    Ok(workflow.id().to_owned())
}

async fn approve(workflows: Inject<DurableWorkflow>, Params(id): Params<String>) -> laravel::Result<()> {
    workflows.signal(&id, "approve", ()).await?;
    let status: String = workflows.query(&id, "status", ()).await?;
    let note: String = workflows.update(&id, "note", "gift wrap").await?;

    Ok(())
}

async fn receipt(workflows: Inject<DurableWorkflow>, Params(id): Params<String>) -> laravel::Result<String> {
    let receipt: String = workflows.workflow(id).result().await?;

    Ok(receipt)
}
```

`start` usa la cola de tareas configurada y un ID de workflow generado, como
`orders-checkout-<uuid>`. `start_with` acepta `StartOptions` para el ID, la cola de tareas y los
tiempos límite. Ambos devuelven una `WorkflowInstance`, que envía señales, consultas y
actualizaciones, cancela y espera el resultado tipado con `result::<T>()`.
`DurableWorkflow::workflow(id)` devuelve una `WorkflowInstance` para un ID de workflow
existente. Esperar un resultado funciona tanto con la instancia de `start` como con una de
`workflow(id)`. `DurableWorkflow::client()` devuelve el cliente del SDK para todo lo demás.

Fuera de un handler, por ejemplo en un job o una tarea programada, resuelve el mismo punto de
entrada con `durable_workflow_laravel::workflows()`:

```rust
durable_workflow_laravel::workflows()
    .await?
    .signal("order-42", "approve", ())
    .await?;
```

## Probar con el fake {#test-with-the-fake}

`DurableWorkflow::fake(&app)` coloca un fake en el contenedor y lo devuelve. Coloca el fake antes
de las peticiones o comandos que usan el servicio:

```rust
use durable_workflow_laravel::prelude::{DurableWorkflow, json};
use laravel::testing::prelude::*;


#[laravel::test]
async fn checkout_starts_the_workflow(app: Application) {
    let workflows = DurableWorkflow::fake(&app);
    workflows.set_query_result("order-42", "status", "approved");

    app.post("/api/orders/42/checkout").await.assert_ok();

    workflows
        .assert_workflow_started_with("orders.checkout", json!(42))
        .assert_workflow_started_where("orders.checkout", |started| started.workflow_id == "order-42");
}
```

El fake registra inicios, señales, consultas, actualizaciones, esperas de resultado y
cancelaciones. Responde a consultas, actualizaciones y resultados con los valores definidos por
`set_query_result`, `set_update_result` y `set_workflow_result`. Sus aserciones son
`assert_workflow_started`, `assert_workflow_started_with`, `assert_workflow_started_where`,
`assert_workflow_started_times`, `assert_workflow_not_started`, `assert_nothing_started`,
`assert_signal_sent`, `assert_signal_sent_with`, `assert_signal_not_sent`,
`assert_query_requested`, `assert_query_requested_with`, `assert_update_requested`,
`assert_update_requested_with`, `assert_result_requested` y `assert_cancel_requested`. Cada
aserción devuelve el fake, así que las aserciones se pueden encadenar.

Prueba el código del workflow con `durable_workflow_laravel::durable_workflow::testing::WorkflowEnvironment`, que ejecuta
workflows y actividades sin un Server y reproduce historiales grabados. Consulta
[Pruebas sin conexión y replay](https://rust.durable-workflow.com/durable_workflow/guide/testing/index.html).

## Migrar un workflow {#move-a-workflow-over}

1. Registra la versión de Durable Workflow con un tipo de workflow nuevo y dirige allí los
   nuevos inicios.
2. Deja que terminen las ejecuciones de Laravel en curso. Los dos tipos conviven.
3. Sustituye los closures de `run.step` por actividades, `run.sleep` por `ctx.sleep`, y los
   tokens y URL de reanudación por señales y tus propias rutas.
4. Pasa las pruebas de `workflow::fake()` a `DurableWorkflow::fake(&app)`.

## Referencia {#reference}

- [Guía del SDK de Rust](./rust.md)
- [Opciones de actividad entre SDKs](../defining-workflows/activities.md#options)
- [Referencia de la API de Rust](https://rust.durable-workflow.com/)
- [Código fuente y README de `durable-workflow-laravel`](https://github.com/durable-workflow/sdk-rust/tree/main/integrations/laravel)
