---
title: Migrar del SDK de Rust 5 al 6
description: Actualiza el código del SDK de Rust 5 para Rust 1.89, los payloads de Error en Box, TransportError, los tipos no exhaustivos y los builders de opciones del SDK de Rust 6.
---

El SDK de Rust 6.0.0 cambia la forma de algunos tipos públicos para que las
versiones 6.x posteriores puedan ampliarlos sin otra versión principal. No
cambia cómo se reproducen los workflows, qué payloads escribe ni qué envía al
Server. Un worker 6.0.0 reproduce los historiales que escribió 5.x, y 5.x
reproduce los de 6.0.0, así que ambos pueden ejecutarse en la misma flota
durante una actualización gradual.

Actualiza `durable-workflow` a la versión principal 6 y aplica los cambios
siguientes que necesite tu código. El compilador señala cada uno.

## Rust 1.89 o posterior {#rust-189-or-newer}

La versión mínima de Rust admitida es 1.89. Se elimina la funcionalidad
`msrv-1-86`. Si tu manifiesto incluye `features = ["msrv-1-86"]`, bórrala. El
SDK ya no impone a tu aplicación versiones exactas de `uuid`, `icu_*`,
`yoke-derive` ni `bon`.

## Payloads de `Error` en Box {#boxed-error-payloads}

`durable_workflow::Error` ocupa ahora 120 bytes en lugar de 440, así que una
función que devuelve el `Result` del SDK ya no activa el lint
`result_large_err` de Clippy. Estas variantes contienen un `Box` del mismo
tipo de payload que antes:

- `ActivityFailed`, `ActivityTaskRejected`, `CancellationScopeRequested`,
  `ChildWorkflowFailed` y `CooperativeCancellationRequested`;
- `PayloadTypeMismatch`, `Protocol`, `QueryFailed` y `UpdateStillPending`;
- `WorkflowCancelled`, `WorkflowCommandRejected`, `WorkflowFailed`,
  `WorkflowTerminated` y `WorkflowTimedOut`;
- `WorkflowTaskCompletionTooLarge` y `WorkflowTaskHistoryLimitExceeded`.

`UnrecognizedUpdateOutcome::receipt` es un `Box<serde_json::Value>`.

El código que hace coincidir una variante y lee a través del enlace compila
sin cambios:

```rust
match error {
    Error::ActivityFailed(failure) => eprintln!("{}", failure.reason),
    _ => {}
}
```

| Versión 5 | Versión 6 |
| --- | --- |
| `Error::WorkflowFailed(outcome)` para construir el error | `Error::WorkflowFailed(Box::new(outcome))` |
| `let failure: ActivityFailure = failure;` para extraer el payload | `let failure: ActivityFailure = *failure;` |
| `Error::ActivityFailed(ActivityFailure { kind, .. })` | `Error::ActivityFailed(failure)` y después `failure.kind` |

Si permitías `clippy::result_large_err` solo por este SDK, puedes volver a
activar el lint.

## `Error::Transport` contiene `TransportError` {#error-transport-carries-transporterror}

`Error::Transport` contiene `durable_workflow::TransportError` en lugar de
`reqwest::Error`, así que el cliente HTTP ya no forma parte de la API del SDK.
`TransportError` conserva `is_timeout()`, `is_connect()`, `is_request()`,
`is_body()` e `is_decode()`. Añade `status()`, un `Option<u16>`, y `url()`, un
`Option<&str>`. Muestra el mensaje del cliente HTTP, y su `source()` es la
causa propia de ese error, como el fallo de conexión, de modo que una
herramienta que imprime la cadena de errores muestra cada mensaje una sola
vez. El código que convertía `error.source()` a `reqwest::Error` con downcast
debe llamar en su lugar a los métodos anteriores.

Se elimina `From<reqwest::Error> for durable_workflow::Error`. Si tu propio
código convertía un `reqwest::Error` en el error del SDK con `?`, conviértelo
en su lugar al tipo de error de tu aplicación.

## Tipos no exhaustivos {#non-exhaustive-types}

Los tipos que crecen cuando el Server añade un campo o un tipo son ahora
`#[non_exhaustive]`.

- **Enums.** Un `match` fuera del SDK necesita un brazo comodín. Esto incluye
  los tipos, resultados y modos que amplía el Server, como
  `ActivityFailureKind`, `ChildWorkflowFailureKind`, `WorkflowTerminalKind`,
  `ParentClosePolicy`, `WorkerPollOutcome`, `SearchAttributeValue`,
  `WorkflowCommandKind`, `NexusOperationMode` y `NexusWaitFor`.
- **Tareas, resultados y fallos que devuelve el SDK.** Lee sus campos como
  antes. Añade `..` a los patrones de struct. Algunos ejemplos son
  `WorkflowTask`, `ActivityTask`, `QueryTask`, `WorkflowDescription`,
  `HistoryEvent`, `ActivityFailure`, `WorkflowTerminalOutcome` y los tipos
  `Poll*Response`. Para simular uno en tus propias pruebas, usa
  `WorkflowTask::new`, `ActivityTask::new`, `QueryTask::new`,
  `ActivityFailure::new` o `CancellationRequest::new` y después asigna los
  demás campos.
- **Opciones.** Constrúyelas con `new()` o `Default::default()` y sus métodos
  builder, o asigna sus campos, en lugar de escribir un literal de struct.
  Esto se aplica a `ActivityOptions`, `ActivityRetryPolicy`,
  `ChildWorkflowOptions`, `ChildWorkflowRetryPolicy`, `ContinueAsNewOptions`,
  `CooperativeCancellationOptions`, `LocalActivityOptions`,
  `NexusServiceOptions`, `WorkerRetryPolicy`, `WorkflowCommandOptions`,
  `WorkflowResultOptions` y `WorkflowStartOptions`.

```rust
// Version 5
let wait = WorkflowResultOptions {
    poll_interval: Duration::from_millis(100),
    timeout: Duration::from_secs(10),
};

// Version 6
let wait = WorkflowResultOptions::new()
    .poll_interval(Duration::from_millis(100))
    .timeout(Duration::from_secs(10));
```

`AvroValue`, `ConditionWaitResult`, `SelectionKey`, `ParallelSettledResult`
y los tipos de entrada que construyes tú mismo, como `PayloadEnvelope` y
`ActivityError`, siguen siendo exhaustivos.

## Integración de Laravel 0.8.0 {#laravel-integration-080}

`durable-workflow-laravel` 0.8.0 requiere `durable-workflow` 6.

- `DurableWorkflowConfig::avro_json`, que se lee de `DURABLE_WORKFLOW_AVRO_JSON`
  y está desactivado por defecto, activa en ambos clientes y en el worker los
  payloads Avro JSON cuando el Server los anuncia.
- `DurableWorkflowConfig` es `#[non_exhaustive]`. Parte de
  `DurableWorkflowConfig::default()` o `DurableWorkflowConfig::from_env` y
  asigna los campos.
- `Error::Runtime::sdk_error` es un `Box<durable_workflow::Error>`.
  `Error::sdk()` sigue devolviendo `Option<&durable_workflow::Error>`.
