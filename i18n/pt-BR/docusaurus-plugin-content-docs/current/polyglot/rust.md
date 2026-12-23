---
sidebar_position: 5
title: SDK Rust
description: Instale o SDK Rust, execute um worker e veja o que muda em relação às outras linguagens.
tags:
  - Rust
  - SDK
  - workers
  - polyglot
keywords:
  - sample-app
  - SDK Rust
  - crate durable-workflow
  - worker Rust
  - crates.io
---

# SDK Rust {#rust-sdk}

Se você está começando, siga antes [Primeiros
passos](/docs/quickstart/#choose-one-language) e [Seu segundo
workflow](/docs/second-workflow/), ambos em Rust. Esta página traz um worker
completo para um serviço real e o que é diferente em Rust. A [documentação do
Rust](https://rust.durable-workflow.com/) tem o guia completo e todos os tipos e
métodos.

Você conhece workflows do Laravel para Rust? Veja [Vindo dos workflows do Laravel
(Rust)](./rust-coming-from-laravel-workflows.md).

## Instale {#install}

```bash
%%artifact.rustCargoAddCommand%%
```

O SDK precisa do Rust 1.89 ou mais recente. O exemplo abaixo também precisa de
`tokio` com as features `macros`, `rt-multi-thread` e `time`, e de `serde` com
`derive`.

## Conecte e execute um worker {#worker}

O SDK não lê variáveis de ambiente por conta própria. Leia-as no seu programa,
com os [nomes que todos os SDKs usam](./sdk-environment.md):

```rust title="src/main.rs"
use std::{env, time::Duration};

use durable_workflow::{
    ActivityOptions, ActivityRetryPolicy, Client, Error, Result, Worker, WorkflowResultOptions,
    WorkflowStartOptions, json,
};
use serde::{Deserialize, Serialize};

#[derive(Serialize, Deserialize)]
struct Order {
    order_id: String,
}

#[tokio::main]
async fn main() -> Result<()> {
    let url = env::var("DURABLE_WORKFLOW_SERVER_URL")
        .unwrap_or_else(|_| "http://localhost:8080".to_string());
    let namespace =
        env::var("DURABLE_WORKFLOW_NAMESPACE").unwrap_or_else(|_| "default".to_string());
    let client = Client::builder(url)
        .token(env::var("DURABLE_WORKFLOW_AUTH_TOKEN").ok())
        .namespace(namespace)
        .build()?;

    if env::args().nth(1).as_deref() == Some("start") {
        let handle = client
            .start_workflow_with_options(
                "orders.process",
                "orders",
                "order-1042",
                WorkflowStartOptions::new().execution_timeout_seconds(3600),
                json!([{"order_id": "order-1042"}]),
            )
            .await?;
        let result = handle.result(WorkflowResultOptions::default()).await?;
        println!("{result}");
        return Ok(());
    }

    let mut worker = Worker::new(client, "orders");
    worker.register_typed_workflow("orders.process", |ctx, order: Order| async move {
        let options = ActivityOptions::new()
            .start_to_close_timeout(Duration::from_secs(30))
            .retry_policy(
                ActivityRetryPolicy::new(5).backoff_intervals([Duration::from_secs(2)]),
            );
        ctx.activity_with_options("orders.ship", options, json!([order]))
            .await
    });
    worker.register_typed_activity("orders.ship", |_ctx, order: Order| async move {
        let label = tokio::task::spawn_blocking(move || format!("label for {}", order.order_id))
            .await
            .map_err(|error| Error::activity_handler(error.to_string()))?;
        Ok(label)
    });
    worker.run_until(durable_workflow::stop_signal()).await
}
```

`cargo run` inicia o worker, e `cargo run -- start` inicia um pedido e espera o
resultado dele.

- **Tipos:** `register_typed_workflow` e `register_typed_activity` convertem a
  entrada nos seus próprios tipos. Se uma entrada registrada não combina com o
  tipo, a execução fica aberta e espera o código ser corrigido.
- **Quanto roda ao mesmo tempo:** dez tarefas de workflow e dez atividades, por
  padrão.
- **Parada:** com `stop_signal()`, o worker deixa de aceitar novas tarefas ao
  receber SIGTERM ou Ctrl+C e dá 25 segundos para as que estão em andamento
  terminarem. Dê ao contêiner um pouco mais de tempo antes de forçar o
  encerramento. Com `run()`, as atividades em andamento são interrompidas.

## O que é diferente em Rust {#differences}

### Código que aceita replay {#rust-determinism-rules}

Depois de um reinício, o worker executa seu workflow de novo desde o começo, com
os resultados registrados. Ele então precisa seguir as mesmas etapas na mesma
ordem. Em um workflow, escreva:

| Em vez de | Isto |
| --- | --- |
| `SystemTime::now()`, `Utc::now()` | `ctx.replay_now()` |
| `Uuid::new_v4()`, `rand` | `ctx.uuid_v4()`, `ctx.side_effect(…)` |
| `tokio::time::sleep` | `ctx.sleep(…)` |
| `tokio::join!`, `tokio::spawn` | `ctx.parallel(…)` |
| `tokio::select!` | `ctx.select(…)`, `ctx.select_keyed(…)` |
| um loop sobre um `HashMap` que inicia etapas | um `BTreeMap` ou chaves ordenadas |
| HTTP, arquivos, um banco de dados | uma atividade |

Antes de mudar as etapas de um workflow que tem execuções abertas, leia [Alterar
um workflow com execuções abertas](../features/versioning.md).

### Código que bloqueia uma thread {#blocking-code}

As atividades rodam no Tokio. Um cálculo longo ou uma biblioteca bloqueante
interrompe as outras tarefas do worker, e também os heartbeats dele. Coloque
esse código em `tokio::task::spawn_blocking`, como no exemplo.

### Listas vazias vindas do PHP {#empty-php-arrays}

O PHP não distingue uma lista vazia de um mapa vazio. Se o seu tipo é um
`HashMap` ou um `BTreeMap`, o SDK aceita uma lista vazia como um mapa vazio.

### Um Server mais antigo {#older-server}

O SDK fala a versão 1.20 do protocolo de workers. Para um Server que só oferece
a 1.19, defina `WorkerProtocolVersion::V119` com `worker_protocol_version` no
builder do cliente.

## Mais na documentação do Rust {#more}

| Você quer saber | Página |
| --- | --- |
| Como enviar sinais e atualizações e lê-los com seus próprios tipos | [Messages](https://rust.durable-workflow.com/durable_workflow/guide/messages/index.html) |
| Retentativas e atividades com mais de um argumento | [Activities](https://rust.durable-workflow.com/durable_workflow/guide/activities/index.html) |
| Seus próprios tipos de erro e causas que um workflow pode ler | [Errors](https://rust.durable-workflow.com/durable_workflow/guide/errors/index.html) |
| Limites para um worker | [Workers](https://rust.durable-workflow.com/durable_workflow/guide/workers/index.html#how-many-tasks-run-at-once) |
| Logs, métricas e código em torno de cada tarefa | [Observing](https://rust.durable-workflow.com/durable_workflow/guide/observing/index.html) |
| Como encontrar execuções, ler o histórico delas e gerenciar namespaces | [Operations](https://rust.durable-workflow.com/durable_workflow/guide/operations/index.html) |
| O tempo em um workflow | [Versioning](https://rust.durable-workflow.com/durable_workflow/guide/versioning/index.html#the-time-in-a-workflow) |
| Como testar workflows sem um Server e fazer o replay de execuções registradas | [Testing](https://rust.durable-workflow.com/durable_workflow/guide/testing/index.html) |

O que funciona do mesmo jeito em todas as linguagens, como sinais,
temporizadores e workflows filhos, está em [Criar
workflows](../defining-workflows/workflows.md), com exemplos em Rust.

## Atualize a partir de uma versão principal mais antiga {#upgrade}

[Da 5 para a 6](https://github.com/durable-workflow/sdk-rust/blob/main/docs/migrate-5-to-6.md)
e [da 4 para a 5](https://github.com/durable-workflow/sdk-rust/blob/main/docs/migrate-4-to-5.md).

## Experimentar a Sample App {#try-the-sample-app}

[`rust-axum`](https://github.com/durable-workflow/sample-app/tree/main/apps/rust-axum)
é uma aplicação axum, e
[`rust-laravel`](https://github.com/durable-workflow/sample-app/tree/main/apps/rust-laravel),
uma aplicação Laravel for Rust. Em um clone da Sample App:

```bash
scripts/dev rust-axum
```
