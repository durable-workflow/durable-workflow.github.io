---
sidebar_position: 6
title: Vindo dos workflows do Laravel (Rust)
description: Mova workflows do Laravel for Rust para o Durable Workflow com o crate durable-workflow-laravel e associe cada conceito de workflow ao seu equivalente no Durable Workflow.
tags:
  - Rust
  - Laravel
  - migration
  - workers
keywords:
  - Laravel for Rust
  - laravel-rust
  - durable-workflow-laravel
  - migração de workflows em Rust
  - durable-workflow:work
---

# Vindo dos workflows do Laravel (Rust) {#coming-from-laravel-workflows-rust}

O Laravel for Rust (`laravel-rust`) inclui workflows duráveis. O método `handle` de uma struct
`#[workflow]` grava cada `run.step` em um armazenamento e retoma a partir do último passo
gravado. Isso atende muitas aplicações. Esta página é para o momento em que você precisa de mais
do que uma sequência de passos, esperas e pausas em uma fila. Alguns exemplos são workflows
filhos, sinais e consultas, passos em paralelo, continue-as-new, heartbeats de atividades,
versionamento, workers em outras linguagens ou um runtime com histórico e interface próprios.

O Durable Workflow roda na mesma aplicação. O crate `durable-workflow-laravel` adiciona um
service provider, um ponto de entrada `DurableWorkflow` injetável, um comando
`durable-workflow:work` e um fake para testes. Os dois tipos de workflow podem rodar lado a lado
enquanto você os migra um de cada vez.

## Conceitos lado a lado {#concepts-side-by-side}

| Laravel for Rust | Durable Workflow | Observações |
| --- | --- | --- |
| `#[workflow] impl Checkout { async fn handle(self, run: &Run) }` | `worker.register_typed_workflow("orders.checkout", checkout)` | O corpo do workflow é reexecutado a partir do histórico do Server, então precisa ser determinístico. |
| `run.step("charge card", work)` | `ctx.activity_typed("orders.charge", input)` | Uma atividade roda em qualquer worker que consulte sua fila de tarefas, com política de novas tentativas e timeouts próprios (`ActivityOptions`). |
| `Step::tries` / `Step::backoff` / `Step::timeout` | `ActivityOptions::retry_policy`, `start_to_close_timeout`, `schedule_to_close_timeout`, `heartbeat_timeout` | Atividades podem informar progresso por heartbeat e retomar a partir de um checkpoint. |
| `run.sleep(3.days())` | `ctx.sleep(Duration::from_secs(3 * 86_400))` | Um temporizador durável mantido pelo Server. |
| `run.wait_for::<T>(token)` e `workflow::resume(token, value)` | Um sinal: `workflows.signal(id, "approve", value)` e, no workflow, `ctx.next_signal("approve")` | Sinais são endereçados pelo ID do workflow e pelo nome, não por um token. |
| `run.inbox_for::<T>(token)` e `Inbox::next` | `ctx.next_signal(name)` em um loop, ou um fluxo de mensagens (`ctx.message_stream(name)`) | Cada chamada retorna o próximo sinal na ordem de chegada, incluindo sinais enviados antes de o workflow chegar à chamada. |
| `Wait::resume_url` | `DurableWorkflow::signal_url(id, run_id, name, value, expires)` e `signal_url::routes` | Um link assinado para um sinal a uma execução. `GET` pede confirmação, e `POST` envia o sinal uma vez. |
| `webhook_url` | Uma rota da sua aplicação que chama `DurableWorkflow::signal` ou `update` | Você escolhe a URL, a autenticação e a validação. |
| `Wait::timeout(5.days())` | `ctx.next_signal("approve").timeout(Duration::from_secs(5 * 86_400))` | Retorna `None` quando o prazo passa, como no Laravel. |
| `workflow::cancel(run_id)` | `workflows.cancel(id, Some("reason"))` | Escopos de cancelamento cooperativo também estão disponíveis. |
| `workflow::find(run_id)` / `RunInfo` | `client.describe_workflow(id)`, o histórico da execução e o Waterline | |
| `OnboardUser { .. }.start().await` | `workflows.start("users.onboard", input).await` | Inicia na fila de tarefas configurada com um ID gerado, a menos que `StartOptions` defina outros valores. |
| `workflow::fake()` e `assert_started` | `DurableWorkflow::fake(&app)` e `assert_workflow_started` | Veja [Testar com o fake](#test-with-the-fake). |
| `laravel queue:work` executa os avanços | `laravel durable-workflow:work` | Workers consultam o Server. Seu banco de dados não precisa de tabelas de workflow. |

### Esperar uma aprovação {#waiting-for-an-approval}

Um workflow do Laravel espera um token e retoma a partir de uma URL:

```rust
let decision = run.wait::<Decision>();
let approve = decision.resume_url(Decision::Approved)?.to_string();
run.step("email the manager", email(approve)).await?;
let decision = decision.timeout(3.days()).await?;
```

No Durable Workflow, o workflow espera um sinal, e uma rota comum o envia:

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

### Sinais que chegam antes da espera {#signals-before-the-wait}

`ctx.next_signal` também retorna um sinal que chegou antes de o workflow alcançar a chamada,
como pode acontecer com uma aprovação enquanto a atividade de e-mail ainda está em execução.
Como em uma inbox do Laravel, cada chamada retorna o próximo sinal com esse nome na ordem de
chegada, e uma chamada que atinge o timeout não consome nada. Um token do Laravel mantém
valores somente depois que uma execução o reivindica. Uma execução do Durable Workflow mantém
todos os sinais enviados a ela enquanto está aberta.

`ctx.wait_signal` é diferente. Ele espera apenas um sinal entregue depois que a espera é
aberta. Leia cada nome de sinal ou com `next_signal` ou com `wait_signal`. `ctx.next_signal`
requer o SDK Rust 4.33.0 ou posterior.

### Enviar a decisão por um link de e-mail {#send-a-signal-from-a-link}

`DurableWorkflow::signal_url` substitui `resume_url`. Ele gera um link assinado que envia um
sinal com argumentos fixos a uma execução, até expirar:

```rust
let approve = workflows
    .signal_url(workflow.id(), run_id, "decide", Decision::Approved, 3.days())?
    .build()?;
```

Registre `durable_workflow_laravel::signal_url::routes` fora de grupos que exigem sessão ou
token CSRF, porque a assinatura é a autorização. O Laravel assina o ID do workflow, o ID da
execução, o nome do sinal, os argumentos, o ID da requisição e a expiração com `APP_KEY`,
então um link alterado ou expirado recebe `403`.

- Um `GET` do link mostra uma página de confirmação e não envia nada, então scanners de e-mail
  que abrem links não aprovam nada. O botão da página faz um POST para o link, que envia o
  sinal.
- Todo POST de um mesmo link leva o mesmo ID de requisição, então o Server registra o sinal uma
  vez. Por isso, URLs de sinal precisam de um Server que deduplique IDs de requisição
  (`capabilities.command_request_keys`, Server nativo 3.9.0 e posteriores). Com qualquer outro
  Server, um POST é recusado com `501 Not Implemented` e não envia nada.
  `workflows.signal_urls_supported()` informa qual caso se aplica.
- Um link que já foi usado continua respondendo `202 Accepted`, mesmo depois que a execução é
  encerrada, porque o Server devolve o recibo armazenado para o ID de requisição dele. Um link não
  usado responde `410 Gone` depois que a execução termina ou continua como nova.
- Qualquer pessoa com o link pode enviar o sinal até ele expirar e pode ler seus argumentos.
  Escolha uma expiração curta e não coloque segredos nos argumentos, que são limitados a 2 KiB
  de JSON.
- O parâmetro de consulta `signature` do link é a credencial. Oculte-o nos logs de acesso do
  proxy reverso e do balanceador de carga. A integração nunca o registra em log.
- As rotas permitem 30 requisições por minuto por endereço IP de cliente (por usuário para
  usuários autenticados). Atrás de um balanceador de carga ou proxy, configure os proxies
  confiáveis do Laravel (`MiddlewareConfig::trust_proxies`) para que o limite conte cada
  cliente, e não o proxy.

## O que você ganha {#what-you-gain}

- **Workflows filhos** com histórico, novas tentativas, políticas de encerramento do pai e
  cancelamento próprios.
- **Sinais, consultas e atualizações**. Envie dados, leia o estado atual e altere o estado com
  um resultado validado e confirmado.
- **Passos em paralelo** com `ctx.parallel`, `join` e `select`, com uma política de falha por
  grupo, e sagas com compensação.
- **Continue-as-new** para workflows longos e em loop, com orçamentos de tamanho de histórico.
- **Heartbeats e checkpoints confirmados** para atividades longas.
- **Versionamento** com `ctx.patched` e testes de replay (`durable_workflow::testing`) antes de
  implantar código de workflow alterado.
- **Padrões inbox e outbox**. Fluxos de mensagens levam mensagens recebidas em ordem, e efeitos
  colaterais são gravados uma única vez.
- **Workers poliglotas**. O mesmo workflow pode chamar atividades escritas em Go, PHP, Python,
  Rust ou TypeScript, porque os payloads usam um único esquema de valores Avro.
  execução, seu histórico e suas falhas.

## Instalação {#install}

Adicione o Durable Workflow ao aplicativo Laravel para Rust.

```sh
cargo add durable-workflow-laravel
```

A integração reexporta o SDK principal como `durable_workflow_laravel::durable_workflow`. Um aplicativo criado com `laravel new --rust` já inclui Laravel para Rust e Serde com `derive`. A integração 0.9.0 exige Laravel para Rust 0.4.0. Atualize o requisito do framework de `0.3` para `=0.4.0` e mantenha as funcionalidades habilitadas no aplicativo. Em um aplicativo criado manualmente, adicione as dependências necessárias.

```sh
cargo add laravel-rust@=0.4.0 --rename laravel
cargo add serde --features derive
```

Ative os recursos opcionais do SDK principal pela integração. Escolha `payload-protection`, `telemetry` ou `metrics-prometheus`. Por exemplo, execute `cargo add durable-workflow-laravel --features payload-protection`.

## Registrar o provider {#register-the-provider}

Importe os tipos comuns de workflows, atividades e handlers pelo prelude da integração. Registre `DurableWorkflowServiceProvider` e adicione os workflows e as atividades no callback `worker`.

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

`register_typed_laravel_activity` executa cada tentativa no escopo do aplicativo Laravel. A atividade pode usar `laravel::resolve`, o banco de dados e a configuração. Para um handler JSON dinâmico, use `register_laravel_activity`. Um `laravel::Error` vira um `LaravelActivityError` que permite novas tentativas e tem a mensagem fixa `Laravel activity failed`. Retorne um `ActivityError` para escolher o tipo público, a mensagem e o sinalizador de nova tentativa. Se o worker perde a atribuição de uma atividade, o SDK mantém o tratamento habitual dessa tentativa.

Configure a conexão com as [variáveis de ambiente compartilhadas por todos os SDKs](./sdk-environment.md):
`DURABLE_WORKFLOW_SERVER_URL`, `DURABLE_WORKFLOW_NAMESPACE`, `DURABLE_WORKFLOW_TASK_QUEUE`
e as variáveis de credenciais `DURABLE_WORKFLOW_AUTH_TOKEN`, `DURABLE_WORKFLOW_CLIENT_TOKEN`
e `DURABLE_WORKFLOW_WORKER_TOKEN`. A integração 0.7.0 e posteriores leem esses nomes.
A integração 0.8.0 e posteriores também leem `DURABLE_WORKFLOW_AVRO_JSON`, que faz os dois clientes
e o worker aderirem a payloads Avro JSON quando o Server os anuncia. As
configurações formam a seção `DurableWorkflowConfig`. O cliente da aplicação nunca recebe o token do worker, então um
processo web pode rodar sem a credencial do worker. O
[README do crate](https://github.com/durable-workflow/sdk-rust/tree/main/integrations/laravel)
lista cada configuração e seu valor padrão.

## Desenvolvimento local {#local-development}

Inicie o servidor de desenvolvimento em um terminal.

```sh
dw server:start-dev
```

Execute a aplicação Laravel e inicie o worker em outro terminal.

```sh
laravel durable-workflow:work
```

Com `APP_ENV=local` e o servidor em um endereço de loopback, a integração usa a
credencial de desenvolvimento quando nenhuma das três configurações de credenciais
do Durable Workflow foi definida. Para um servidor remoto, configure
`DURABLE_WORKFLOW_SERVER_URL` e a credencial de cada processo. Um erro de autenticação
informa o servidor, o namespace e a configuração de credencial a verificar.

## Executar um worker {#run-a-worker}

Durante o desenvolvimento, execute o worker com a CLI `laravel`:

```sh
laravel durable-workflow:work
laravel durable-workflow:work --queue orders --poll-timeout 10 --worker-id web-1
```

Sem a CLI `laravel`, execute-o pelo Cargo com `cargo run -- durable-workflow:work`. Em
produção, passe o comando ao binário de release, que tem o nome do seu projeto:
`./example-app durable-workflow:work`.

O comando cria um worker com a credencial do worker, executa os callbacks `worker` e consulta o
Server. Ctrl+C ou SIGTERM para o worker depois das tarefas em andamento. O comando se recusa a
iniciar sem workflows ou atividades registrados, ou com um nome de handler registrado duas
vezes.

O provider registra o próprio `durable-workflow:work`, então o comando fica disponível
qualquer que seja o nome do seu crate. Com as suas próprias funções `#[command]`, como um
comando que inicia workflows, é diferente: o Laravel for Rust só as descobre no crate de
biblioteca da aplicação chamado `app`. Uma aplicação criada com `laravel new` já usa esse nome.
Se a sua biblioteca tiver outro nome, defina `name = "app"` na seção `[lib]` do `Cargo.toml`,
ou escreva esses comandos como structs de comando e registre-os com `commands.add`.

## Iniciar workflows e interagir com eles {#start-and-interact}

Os handlers recebem `Inject<DurableWorkflow>`:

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

`start` usa a fila de tarefas configurada e um ID de workflow gerado, como
`orders-checkout-<uuid>`. `start_with` aceita `StartOptions` para o ID, a fila de tarefas e os
timeouts. Ambos retornam uma `WorkflowInstance`, que envia sinais, consultas e atualizações,
cancela e espera o resultado tipado com `result::<T>()`. `DurableWorkflow::workflow(id)`
retorna uma `WorkflowInstance` para um ID de workflow existente. Esperar um resultado funciona
tanto com a instância de `start` quanto com uma de `workflow(id)`.
`DurableWorkflow::client()` retorna o cliente do SDK para todo o resto.

Fora de um handler, por exemplo em um job ou em uma tarefa agendada, resolva o mesmo ponto de
entrada com `durable_workflow_laravel::workflows()`:

```rust
durable_workflow_laravel::workflows()
    .await?
    .signal("order-42", "approve", ())
    .await?;
```

## Testar com o fake {#test-with-the-fake}

`DurableWorkflow::fake(&app)` coloca um fake no contêiner e o retorna. Coloque o fake antes das
requisições ou comandos que usam o serviço:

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

O fake grava inícios, sinais, consultas, atualizações, esperas de resultado e cancelamentos. Ele
responde a consultas, atualizações e resultados com os valores definidos por
`set_query_result`, `set_update_result` e `set_workflow_result`. Suas asserções são
`assert_workflow_started`, `assert_workflow_started_with`, `assert_workflow_started_where`,
`assert_workflow_started_times`, `assert_workflow_not_started`, `assert_nothing_started`,
`assert_signal_sent`, `assert_signal_sent_with`, `assert_signal_not_sent`,
`assert_query_requested`, `assert_query_requested_with`, `assert_update_requested`,
`assert_update_requested_with`, `assert_result_requested` e `assert_cancel_requested`. Cada
asserção retorna o fake, então as asserções podem ser encadeadas.

Teste o próprio código do workflow com `durable_workflow_laravel::durable_workflow::testing::WorkflowEnvironment`, que
executa workflows e atividades sem um Server e reexecuta históricos gravados. Veja
[Testes offline e replay](./rust.md#offline-testing-and-replay).

## Migrar um workflow {#move-a-workflow-over}

1. Registre a versão do Durable Workflow com um novo tipo de workflow e direcione novos inícios
   para ela.
2. Deixe terminar as execuções do Laravel em andamento. Os dois tipos rodam lado a lado.
3. Substitua closures de `run.step` por atividades, `run.sleep` por `ctx.sleep`, e tokens e URLs
   de retomada por sinais e rotas próprias.
4. Mude os testes de `workflow::fake()` para `DurableWorkflow::fake(&app)`.

## Referência {#reference}

- [Guia do SDK de Rust](./rust.md)
- [Opções de atividade entre SDKs](./activity-options.md)
- [Referência da API de Rust](https://rust.durable-workflow.com/)
- [Código-fonte e README do `durable-workflow-laravel`](https://github.com/durable-workflow/sdk-rust/tree/main/integrations/laravel)
