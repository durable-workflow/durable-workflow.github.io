---
title: Migrar do SDK Rust 5 para o 6
description: Atualize o código do SDK Rust 5 para o Rust 1.89, payloads de Error em Box, TransportError, tipos não exaustivos e builders de opções no SDK Rust 6.
---

O SDK Rust 6.0.0 muda a forma de alguns tipos públicos para que versões 6.x
posteriores possam ampliá-los sem outra versão principal. Ele não muda o replay
dos workflows, os payloads que escreve nem o que envia ao Server.
Um worker 6.0.0 faz o replay de históricos escritos pela 5.x, e a 5.x faz o
replay dos históricos da 6.0.0, então as duas podem rodar na mesma frota
durante uma atualização gradual.

Atualize `durable-workflow` para a versão principal 6 e depois faça as
mudanças abaixo de que o seu código precisa. O compilador aponta cada uma.

## Rust 1.89 ou mais recente {#rust-189-or-newer}

A versão mínima suportada do Rust é 1.89. O recurso `msrv-1-86` foi
removido. Se o seu manifesto lista `features = ["msrv-1-86"]`, apague-o. O
SDK não impõe mais versões exatas de `uuid`, `icu_*`, `yoke-derive` ou
`bon` à sua aplicação.

## Payloads de `Error` em Box {#boxed-error-payloads}

`durable_workflow::Error` agora ocupa 120 bytes em vez de 440, então uma função
que retorna o `Result` do SDK não dispara mais o lint `result_large_err` do Clippy.
Estas variantes guardam um `Box` do mesmo tipo de payload de antes:

- `ActivityFailed`, `ActivityTaskRejected`, `CancellationScopeRequested`,
  `ChildWorkflowFailed` e `CooperativeCancellationRequested`;
- `PayloadTypeMismatch`, `Protocol`, `QueryFailed` e `UpdateStillPending`;
- `WorkflowCancelled`, `WorkflowCommandRejected`, `WorkflowFailed`,
  `WorkflowTerminated` e `WorkflowTimedOut`;
- `WorkflowTaskCompletionTooLarge` e `WorkflowTaskHistoryLimitExceeded`.

`UnrecognizedUpdateOutcome::receipt` é um `Box<serde_json::Value>`.

O código que faz match de uma variante e lê pelo binding compila sem mudanças:

```rust
match error {
    Error::ActivityFailed(failure) => eprintln!("{}", failure.reason),
    _ => {}
}
```

| Versão 5 | Versão 6 |
| --- | --- |
| `Error::WorkflowFailed(outcome)` para construir o erro | `Error::WorkflowFailed(Box::new(outcome))` |
| `let failure: ActivityFailure = failure;` para mover o payload para fora | `let failure: ActivityFailure = *failure;` |
| `Error::ActivityFailed(ActivityFailure { kind, .. })` | `Error::ActivityFailed(failure)` e depois `failure.kind` |

Se você liberou `clippy::result_large_err` só por causa deste SDK, pode
reativar o lint.

## `Error::Transport` carrega `TransportError` {#error-transport-carries-transporterror}

`Error::Transport` guarda `durable_workflow::TransportError` em vez de
`reqwest::Error`, então o cliente HTTP não faz mais parte da API do SDK.
`TransportError` mantém `is_timeout()`, `is_connect()`, `is_request()`,
`is_body()` e `is_decode()`. Ele acrescenta `status()`, um `Option<u16>`, e
`url()`, um `Option<&str>`. Ele exibe a mensagem do cliente HTTP, e o seu
`source()` é a causa desse próprio erro, como a falha de conexão, então quem
imprime a cadeia de erros mostra cada mensagem uma vez. O código que fazia
downcast de `error.source()` para `reqwest::Error` deve chamar os métodos acima.

`From<reqwest::Error> for durable_workflow::Error` foi removido. Se o seu
próprio código convertia um `reqwest::Error` no erro do SDK com `?`, converta-o
no tipo de erro da sua aplicação.

## Tipos não exaustivos {#non-exhaustive-types}

Os tipos que crescem quando o Server acrescenta um campo ou um tipo agora são
`#[non_exhaustive]`.

- **Enums.** Um `match` fora do SDK precisa de um braço curinga. Isso abrange
  os tipos, resultados e modos que o Server amplia, como
  `ActivityFailureKind`, `ChildWorkflowFailureKind`, `WorkflowTerminalKind`,
  `ParentClosePolicy`, `WorkerPollOutcome`, `SearchAttributeValue`,
  `WorkflowCommandKind`, `NexusOperationMode` e `NexusWaitFor`.
- **Tarefas, resultados e falhas que o SDK retorna.** Leia os campos como
  antes. Acrescente `..` aos padrões de struct. Exemplos são `WorkflowTask`,
  `ActivityTask`, `QueryTask`, `WorkflowDescription`, `HistoryEvent`,
  `ActivityFailure`, `WorkflowTerminalOutcome` e os tipos `Poll*Response`.
  Para criar um stub nos seus próprios testes, use `WorkflowTask::new`,
  `ActivityTask::new`, `QueryTask::new`, `ActivityFailure::new` ou
  `CancellationRequest::new` e depois atribua os outros campos.
- **Opções.** Construa-as com `new()` ou `Default::default()` e os seus
  métodos builder, ou atribua os seus campos, em vez de escrever um literal
  de struct. Isso vale para `ActivityOptions`, `ActivityRetryPolicy`,
  `ChildWorkflowOptions`, `ChildWorkflowRetryPolicy`, `ContinueAsNewOptions`,
  `CooperativeCancellationOptions`, `LocalActivityOptions`,
  `NexusServiceOptions`, `WorkerRetryPolicy`, `WorkflowCommandOptions`,
  `WorkflowResultOptions` e `WorkflowStartOptions`.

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
e os tipos de entrada que você mesmo constrói, como `PayloadEnvelope` e
`ActivityError`, continuam exaustivos.

## Integração Laravel 0.8.0 {#laravel-integration-080}

`durable-workflow-laravel` 0.8.0 exige `durable-workflow` 6.

- `DurableWorkflowConfig::avro_json`, lido de `DURABLE_WORKFLOW_AVRO_JSON`
  e desativado por padrão, faz os dois clientes e o worker aderirem a payloads
  Avro JSON quando o Server os anuncia.
- `DurableWorkflowConfig` é `#[non_exhaustive]`. Parta de
  `DurableWorkflowConfig::default()` ou `DurableWorkflowConfig::from_env` e
  atribua os campos.
- `Error::Runtime::sdk_error` é um `Box<durable_workflow::Error>`.
  `Error::sdk()` continua retornando `Option<&durable_workflow::Error>`.
