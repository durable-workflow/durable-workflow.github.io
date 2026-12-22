---
sidebar_position: 5
title: SDK Rust
description: Instale o SDK Rust de primeira parte e encontre seu crate, código-fonte e documentação gerada da API.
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

Use este guia para a interface do SDK disponível ao público e depois consulte
a referência gerada da API para tipos e métodos individuais.

Vem dos workflows do Laravel for Rust? Veja [Vindo dos workflows do Laravel
(Rust)](./rust-coming-from-laravel-workflows.md).

Vai atualizar a partir do SDK Rust 5? Veja [Migrar do SDK Rust 5 para o 6](./rust-migrate-5-to-6.md). A partir do SDK Rust 4, veja antes [Migrar do SDK Rust 4 para o 5](./rust-migrate-4-to-5.md).

O SDK Rust de primeira parte é uma interface de autoria de workflows, não
apenas um cliente de compatibilidade de protocolo. Rust permite criar
workflows determinísticos, atividades e serviços worker de longa duração no
mesmo modelo de execução durável usado por PHP e Python.

A [página inicial da documentação Rust](https://rust.durable-workflow.com/)
fornece o índice do SDK e entradas gerais. Para módulos, structs, traits e
métodos do crate, prossiga para a
[referência gerada da API do SDK Rust](https://rust.durable-workflow.com/durable_workflow/).

O SDK Rust 4.12.0 também oferece [`RawRequest`](https://rust.durable-workflow.com/durable_workflow/struct.RawRequest.html)
para ferramentas que precisam chamar rotas do Server e inspecionar os bytes
exatos da resposta, seus cabeçalhos e códigos de status. Solicitações raw
fazem uma tentativa. Use os métodos tipados do cliente no código da aplicação.

O SDK Rust estável suporta temporizadores duráveis, workflows filhos, novas
tentativas e timeouts de atividades, atividades locais, sessões de worker,
execução sticky, sinais, handlers de consulta com replay, cancelamento e
terminação, prazos de workflow aplicados pelo servidor, efeitos colaterais
tipados, marcadores de versão, atualizações, operações de serviço,
agendamentos (a partir da 6.8.0), administração de namespaces (a partir da 6.9.0)
e falhas tipadas de término/replay. Use o
[Índice de capacidades](/docs/capabilities/) em vez de presumir que todos
os SDKs têm a mesma abrangência de recursos.

## Experimentar a Sample App {#try-the-sample-app}

A Sample App tem duas aplicações Rust:
[`rust-axum`](https://github.com/durable-workflow/sample-app/tree/main/apps/rust-axum), uma aplicação axum, e
[`rust-laravel`](https://github.com/durable-workflow/sample-app/tree/main/apps/rust-laravel), uma aplicação Laravel para Rust. Ambas
executam seu workflow com o SDK Rust. Clone a Sample App ou
[abra-a no GitHub Codespaces](https://codespaces.new/durable-workflow/sample-app?quickstart=1&ref=main)
e execute:

<!-- docs-example id="sdk.rust.sample-app-rust-axum" -->
```bash
scripts/dev rust-axum
```

O comando inicia um Server e um Waterline locais e, em seguida, a aplicação e
seu worker. O README da aplicação lista os arquivos para ler primeiro, e
`scripts/dev test rust-axum` executa nela o cenário compartilhado de aprovação de pedidos.
Para `rust-laravel`, execute `scripts/dev rust-laravel`.

Para exemplos focados no SDK, continue com o
[exemplo existente de entrada/saída tipada](https://github.com/durable-workflow/sdk-rust/blob/4b2440a5618ccc1c98960ea2e1e62127042c3590/examples/hello_world.rs),
o [exemplo de política de atividade com novas tentativas, timeout, heartbeat e falha terminal](https://github.com/durable-workflow/sdk-rust/blob/4b2440a5618ccc1c98960ea2e1e62127042c3590/examples/activity_options.rs)
e o [exemplo de atividade local](https://github.com/durable-workflow/sdk-rust/blob/3.1.0/examples/local_activities.rs)
do crate. O pacote, exemplo do repositório e referência gerada da API abaixo
continuam sendo os caminhos diretos para quem não deseja a Sample App.

## Pacote e código-fonte {#package-and-source}

- [Crate no crates.io](https://crates.io/crates/durable-workflow)
- [Repositório do código-fonte](https://github.com/durable-workflow/sdk-rust)

Instale o SDK Rust da última tupla qualificada aprovada. O requisito exato é
gerado pela mesma fonte de autoridade legível por máquina do início rápido do Server:

<!-- docs-example id="rust.sdk.install" -->
```bash
%%artifact.rustCargoAddCommand%%
```

Ou declare o mesmo requisito qualificado diretamente em `Cargo.toml`:

```toml
[dependencies]
%%artifact.rustCargoRequirement%%
```

O crate exige Rust 1.89 ou posterior. Os metadados do pacote registram a versão
do Server usada para qualificar o release, o padrão e mínimo do protocolo de
workers e plano de controle 2. A compatibilidade com Server mais recente é
verificada separadamente. Na implantação, use os manifestos de protocolo e
capacidades anunciados por `GET /api/cluster/info`.

O SDK principal não lê variáveis de ambiente: passe a URL do Server, as
credenciais e o namespace para `Client::builder`. Aplicações que leem esses
valores do ambiente devem usar os [nomes compartilhados por todos os SDKs](./sdk-environment.md).
A [integração `durable-workflow-laravel`](./rust-coming-from-laravel-workflows.md)
lê esses nomes a partir da versão 0.7.0.

O Server negocia cabeçalhos do protocolo de workers dentro da major `1`: um
servidor anunciando `1.N` aceita um cabeçalho de worker `1.M` somente quando
`M <= N`. O SDK Rust 3.5.0 usa por padrão
`X-Durable-Workflow-Protocol-Version: 1.20` e exige um servidor anunciando
`1.20` ou posterior. Para um Server antigo compatível, selecione
`WorkerProtocolVersion::V119` na configuração `worker_protocol_version` do
builder do cliente. O SDK 3.4.x usa `1.19` por padrão. O perfil opcional de
cancelamento cooperativo exige `1.20` e recusa uma seleção explícita de `1.19`.

A negociação rejeita por segurança. Um cabeçalho ausente ou malformado, uma
major diferente ou uma minor de worker mais nova que a minor anunciada pelo
servidor é rejeitada. Versões de release do SDK e Server são controladas
independentemente. Seus manifestos de protocolo em runtime determinam a compatibilidade.

## Atualizar para o SDK Rust 4.13 {#upgrade-to-4-13}

- **Tokens estáticos.** A construção do cliente agora rejeita um token estático compartilhado, de controle ou de worker malformado, inclusive em opções não usadas ou mascaradas. O diagnóstico nomeia só a opção. Verifique os valores de token configurados antes de atualizar. Tokens vazios mantêm sua precedência.
- **Backoff de atividades locais.** Tentativas após o fim da lista de backoff repetem a última entrada em vez de tentar de novo imediatamente, como as atividades agendadas pelo Server.
- **Atividades de uma execução.** `Client::get_run_activities` retorna metadados tipados de atividades e tentativas, incluindo o progresso de heartbeat.

Veja o [changelog da 4.13.0](https://github.com/durable-workflow/sdk-rust/blob/4.13.0/CHANGELOG.md).

## Ler resultados retidos de atualizações {#read-update-outcome}

O Rust SDK 4.15 adiciona `Client::update_outcome` e
`Client::update_outcome_receipt` para ler uma atualização aceita pelo ID sem
enviá-la novamente. Esses métodos exigem `capabilities.update_outcome_reads`
(Server nativo 3.6.0 ou posterior). `update_outcome` retorna
`Error::UpdateStillPending` para uma atualização ainda não concluída. Um
resultado null concluído é `Ok(Value::Null)`. Os recibos preservam o
`update_status` explícito. Veja a [API de Client](https://rust.durable-workflow.com/durable_workflow/struct.Client.html#method.update_outcome)
para a interface de Rust.

Rust SDK 4.16 usa o orçamento explícito do Server `limits.max_workflow_task_completion_bytes` para planejar conclusões. Produtores antigos sem esse campo mantêm o limite comum conservador. Veja o [planejamento de conclusões](./server-config-reference.md#rust-completion-planning) para o par qualificado com native 3.9.1 e os limites de posicionamento de payloads.

## Prazos de espera de condições e atualização de workers {#condition-wait-deadlines}

O SDK Rust 4.11.2 mede o timeout de um `wait_condition` fora de um grupo
desde sua primeira abertura. Quando um despertar encontra o predicado ainda
falso, a espera é reaberta com o tempo restante, de modo que sinais sem
relação com a condição não prolongam seu prazo. Esperas em grupos `parallel`
ou `select` continuam sendo reabertas com o timeout definido no código para
manter a compatibilidade com PHP Server 2.11.8.

Workers na versão 4.11.1 ou anterior recusam históricos que registram um
timeout menor na reabertura. Mantenha essas execuções em workers com a versão
4.11.2 ou posterior durante implantações graduais e reversões. Veja as
[notas de compatibilidade da tag 4.11.2](https://github.com/durable-workflow/sdk-rust/blob/4.11.2/CHANGELOG.md#4112).

O SDK Rust 4.12.0 também reproduz aberturas repetidas registradas enquanto
uma espera por condição ainda estava aberta, incluindo grupos de condições
`parallel` ou `select` despertados por um único sinal no PHP Server 2.x. Cada
membro consome sua própria reabertura, mesmo com um temporizador entre os
membros. Um timeout registrado antes da próxima abertura continua encerrando
essa espera lógica. Workers anteriores podem recusar esses históricos.
Mantenha as execuções afetadas em 4.12.0 ou posterior e teste o replay com o
worker anterior pretendido antes de reverter. Veja as
[notas de compatibilidade da tag 4.12.0](https://github.com/durable-workflow/sdk-rust/blob/4.12.0/CHANGELOG.md#4120).

## Ler sinais na ordem de chegada {#next-signal}

O SDK Rust 4.33.0 adiciona `ctx.next_signal(name)`. Ele retorna o sinal mais
antigo com esse nome que nenhuma chamada anterior de `next_signal` na execução
retornou. Sinais entregues antes da chamada contam, por exemplo uma aprovação
enviada enquanto uma atividade ainda está em execução. Se nenhum estiver
aguardando, a chamada abre uma espera de condição durável com a chave
`next_signal:<name>` e retoma quando um sinal chega. Cada chamada aguardada
retorna a lista de argumentos de um sinal, então um loop lê cada sinal com esse
nome uma vez, na ordem em que a execução os recebeu:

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

Qual sinal uma chamada retorna depende apenas do histórico da execução e da
ordem das suas chamadas de `next_signal`, então o replay retorna os mesmos
valores. Uma chamada cujo `timeout` expira retorna `None` e não consome nada,
então a próxima chamada retorna o sinal que chegar depois.

`ctx.wait_signal` mantém seu comportamento: espera apenas um sinal entregue
depois que a espera é aberta. Leia cada nome de sinal ou com `next_signal` ou
com `wait_signal`, e aguarde uma chamada de `next_signal` por nome de cada vez.
`ctx.signals(name)` continua retornando todos os sinais com esse nome recebidos
pela execução, para uso em predicados de `wait_condition!`.

### Conversão de argumentos de sinais durante o replay {#signal-arguments-on-replay}

Os leitores de sinais devolvem os argumentos ao código do workflow. Qualquer
desserialização posterior usa os tipos da aplicação. Ao implantar um novo
worker, mantenha essa conversão compatível com os argumentos já gravados no
histórico. Se o workflow propagar um erro de conversão durante o replay, o
Server pode suspender a execução com `recorded_commands_unconsumed`.
A execução precisa de reparo antes que um worker compatível possa retomá-la.

### Leitura de argumentos de sinais com tipo {#typed-signal-readers}

Esses métodos exigem a versão 5.5.0 ou posterior do SDK Rust.

Use `ctx.wait_signal_as::<T>` para aguardar um sinal e `ctx.signals_as::<T>`
para ler o histórico de sinais, inclusive em um predicado de condição. Ambos
vinculam toda a lista de argumentos posicionais. Para um único argumento
booleano, use `(bool,)`. Se um worker não conseguir vincular um sinal
registrado ao tipo solicitado, a tarefa informa `payload_type_mismatch` na
sequência do evento, e um worker compatível pode retomar a execução.

O replay usa o resultado registrado quando a condição já foi satisfeita.
Chame `ctx.signals_as::<T>` também depois da espera para que a leitura tipada
seja executada no replay após a condição ter sido satisfeita.

## Listas de workflows e histórico completo de uma execução {#workflow-lists-and-history}

Estas APIs exigem Rust SDK **4.6.0 ou posterior**; confira `Cargo.lock`, pois a combinação de instalação acima pode selecionar um crate mais antigo. A [aceitação do pacote instalado normalmente](https://github.com/durable-workflow/sdk-rust/issues/122#issuecomment-6363352910) verifica três páginas de lista, seis de histórico, payload de 128 KiB, exportação/replay e o exemplo somente leitura com Server 2.11.0 publicado. Testes sem servidor exigem 4.5.0; estes métodos e iteradores de lista/histórico exigem 4.6.0. A combinação selecionada Server/SDK não muda.

`Client::list_workflows(WorkflowListOptions)` e `Client::get_workflow_history(workflow_id, run_id, WorkflowHistoryOptions)` retornam **uma página** cada. Continue manualmente com o `next_page_token` opaco ou use iteradores preguiçosos para leituras completas. Preservam validação, filtros e namespace do Server; não acrescentam campos nem gramática de consulta. Por exemplo, encontre uma execução aberta por um atributo keyword registrado:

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

O filtro `status=running` do Server seleciona o **grupo de estados** ativo, incluindo os estados brutos `pending` e `waiting`. `WorkflowSummary` preserva `status`, `status_bucket`, `is_terminal`, atributos de busca e metadados desconhecidos em `raw`. Atributos não são únicos: o filtro pode encontrar um pai e filhos que herdaram o valor. Trate zero, um e vários resultados como acima. Crie o cliente no namespace desejado antes do iterador; namespace e filtros permanecem fixos entre tokens.

Leia toda a execução selecionada sem carregar todas as páginas juntas:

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

`iter_workflows(options)` fornece cada `WorkflowSummary` por `next().await`. Ambos os iteradores oferecem `into_stream()` para `futures_util::TryStreamExt`; fixe o stream antes do polling. Construí-lo não realiza I/O; outra página é buscada somente ao esgotar a atual. Token nulo/vazio encerra; página vazia com token continua. Tokens repetidos ou cíclicos retornam `Error::Pagination` com estado limitado. Falha de página preserva o erro tipado original e depois encerra esse iterador. Trate o erro: leitura parcial não é resultado completo. Coletar um stream armazena todos os itens coletados.

A iteração do histórico mantém a identidade original de workflow/execução e enumera eventos disponíveis; não segue continue-as-new nem assina indefinidamente. Preserva metadados e envelopes de payload. Para replay sem servidor use `Client::export_workflow_history` com `testing::WorkflowHistory::from_export`, em vez de uma página parcial. Veja [replay sem servidor](#rust-replay-export).

Server 2.11 publicado usa por padrão 50 linhas de lista (máximo 200) e 100 eventos de histórico (máximo 1.000) por página. Os tamanhos seguem sem alteração para validação do Server. Pare quando houver resultados suficientes, escolha tamanho adequado e aplique timeout da aplicação. Paginação não acrescenta isolamento de snapshot diante de mudanças concorrentes. Veja o [exemplo publicado somente leitura](https://github.com/durable-workflow/sdk-rust/blob/4.6.0/examples/workflow_pagination.rs), a [API Client](https://rust.durable-workflow.com/durable_workflow/struct.Client.html) e os [tipos de paginação](https://rust.durable-workflow.com/durable_workflow/pagination/index.html).

## Administrar namespaces {#namespaces}

A partir da versão 6.9.0, um cliente com uma credencial `admin` cria, altera e
exclui namespaces, seja qual for o namespace que o próprio cliente usa:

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

| Método | O que faz |
| --- | --- |
| `list_namespaces`, `describe_namespace` | Leem a configuração. Uma credencial `operator` é suficiente. |
| `create_namespace` | Cria um namespace. `retention_days` é 30, a menos que você o defina. |
| `update_namespace` | Altera as configurações que você definir e mantém as demais. `reset_default_activity_start_to_close_timeout` e os métodos `clear_…` devolvem um tempo limite ao padrão do Server. |
| `set_namespace_external_storage` | Substitui a política de [armazenamento externo de payloads](../features/external-payload-storage.md). O Native Server aceita o driver `local`. |
| `delete_namespace` | Exclui o namespace com seus workflows, históricos, agendamentos e payloads armazenados e devolve as contagens. Não pode ser desfeito. |

`Error::is_namespace_already_exists` e `Error::is_namespace_not_found`
identificam as recusas comuns. Os métodos não fazem novas tentativas. Consulte
o [Contrato de namespace](./namespace-auth-workers.md#namespace-contract).

## Métricas e exportação Prometheus {#rust-sdk-metrics}

Estas APIs exigem Rust SDK **4.7.0 ou posterior**. Confira `Cargo.lock`: a combinação de instalação acima pode selecionar um crate anterior. A [aceitação instalada normalmente](https://github.com/durable-workflow/sdk-rust/pull/131#issuecomment-6364178456) verifica quatro controles HTTP, as seis métricas de um worker real com Server 2.11.0 publicado e o exemplo de exportação. Esse mínimo não altera a combinação selecionada.

O recorder padrão é **no-op**. Forneça um `Arc<dyn metrics::MetricsRecorder>` com `increment(name, count, tags)` e `record(name, seconds, tags)`. Cliente, clones e novos workers herdam esse recorder. `Worker::metrics_recorder` substitui observações poll/task do worker; requisições mantêm o recorder do cliente. Callbacks devem ser rápidos e tratar falhas do exporter localmente. Pânicos com unwinding são isolados dos resultados do SDK; o hook não corrige exporters bloqueantes ou abortos do processo.

Cada requisição, poll ou despacho de tarefa obtida incrementa um contador em um e registra duração monotônica não negativa em segundos. Os seis nomes estáveis são:

| Contador | Histograma de duração |
| --- | --- |
| `durable_workflow_client_requests` | `durable_workflow_client_request_duration_seconds` |
| `durable_workflow_worker_polls` | `durable_workflow_worker_poll_duration_seconds` |
| `durable_workflow_worker_tasks` | `durable_workflow_worker_task_duration_seconds` |

Para os pares de contador/duração acima: As chaves do cliente são exatamente `method`, `route`, `plane`, `status_code`, `outcome`; as do worker, `task_kind`, `task_queue`, `outcome`. Padrões revisados de rotas excluem IDs, consultas, payloads e credenciais; caminhos desconhecidos usam `unknown`. Nomes de fila pertencem à aplicação: use um conjunto limitado, não uma fila por execução.

Resultados do cliente incluem `ok`, `http_error`, `bridge_rejected`, `TransportError`, `TimeoutError`, `SdkError` e `pending` para um future cancelado. `status_code` mantém o status HTTP decimal observado ou `none`. Os nomes de exceções Rust podem diferir de outros SDKs.

Uma observação do cliente inclui repetições internas de transporte/storage admission e tratamento de resposta/payload; chamadas separadas da aplicação/worker são observadas separadamente. Um iterador preguiçoso observa cada página buscada. Polls incluem retry/backoff gerenciados e distinguem `task`, `empty`, `backpressure`, `error`. Resultados `completed`, `failed`, `expired` descrevem o despacho, não o estado terminal do workflow. São observações de processo, não contagens duráveis, unidades de cobrança ou latência schedule-to-start; perda abrupta pode omitir a amostra final.

Rust SDK 4.16 adiciona o sétimo instrumento, `durable_workflow_worker_task_schedule_to_start_seconds`, apenas com as tags `task_kind` e `task_queue`. Ele registra em segundos a demora entre elegibilidade e claim medida pelo Server quando o produtor anuncia `claimed_task_ready_age` e fornece `ready_age_ms` válido. Dados ausentes, inválidos ou não suportados não geram amostra; o SDK nunca inventa zero. Os [controles publicados 4.16/native 3.9.1](https://github.com/durable-workflow/sdk-rust/pull/258#issuecomment-6854288671) (linux/amd64, SQLite) qualificam as sete métricas, ready-age de workflow/atividade e o adaptador Prometheus.

Para o adaptador oficial Prometheus, habilite o feature Cargo opcional `metrics-prometheus`. O exemplo usa a receita publicada de dependências:

```toml
[dependencies]
durable-workflow = { version = "=4.7.0", features = ["metrics-prometheus"] }
tokio = { version = "1", features = ["macros", "rt-multi-thread"] }
```

Salve o [exemplo publicado](https://github.com/durable-workflow/sdk-rust/blob/4.7.0/examples/metrics_prometheus.rs) como `examples/metrics_prometheus.rs`. Esses bytes exatos foram compilados e executados na aceitação instalada; o exemplo imprime métricas de uma requisição de saúde:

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

Execute com seu Server auto-hospedado:

```bash
DURABLE_WORKFLOW_SERVER_URL=http://localhost:8080 \
DURABLE_WORKFLOW_AUTH_TOKEN=your-token \
cargo run --features metrics-prometheus --example metrics_prometheus
```

`PrometheusMetrics::new()` possui registro dedicado baseado no cliente oficial Prometheus Rust 0.14. Sirva os bytes de `encode()` pela rota de métricas da aplicação com `Content-Type: text/plain; version=0.0.4`. O adaptador não cria listener ou registro global. A aplicação controla acesso/autenticação de scrape, exposição de rede, recursos e encerramento. Contadores acrescentam `_total`; histogramas usam séries bucket/sum/count. `registry()` permite coleta própria e métricas adicionais.

Para métricas OpenTelemetry, implemente o recorder com seu meter existente: contadores de unidade `1` e histogramas em segundos `s`, com nomes/tags exatos. Provider, agregação, rótulos de recursos e ciclo do exporter pertencem à aplicação. É separado do tracing de execução. Veja a [API recorder](https://rust.durable-workflow.com/durable_workflow/metrics/trait.MetricsRecorder.html), [API Prometheus](https://rust.durable-workflow.com/durable_workflow/metrics/struct.PrometheusMetrics.html) e [contrato publicado](https://github.com/durable-workflow/sdk-rust/blob/4.7.0/README.md#client-and-worker-metrics).

## Interceptadores de worker {#worker-interceptors}

Os interceptadores de worker estão disponíveis a partir do SDK Rust 4.25.0. Eles adicionam
comportamento transversal, como logs de auditoria, tags de métricas ou contexto de tenant,
uma única vez para cada tarefa que um worker executa. Implemente `WorkerInterceptor` e registre-o
com `Worker::interceptor`, ou vários com `Worker::interceptors`. Todo hook
repassa a chamada por padrão, então implemente apenas os hooks de que precisar;
`PassthroughWorkerInterceptor` é um interceptador que não faz nada. O formato dos hooks corresponde
aos interceptadores dos SDKs [Python](./python.md#worker-interceptors) e
[PHP](./php.md#worker-interceptors).

Este interceptador de auditoria registra em log o resultado de cada tarefa de workflow e cada tentativa de atividade:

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

O
[exemplo `audit_interceptor`](https://github.com/durable-workflow/sdk-rust/blob/main/examples/audit_interceptor.rs)
do repositório executa o mesmo interceptador contra um Server auto-hospedado.

| Hook | Executa em torno de | Contexto | `next` |
| --- | --- | --- | --- |
| `execute_workflow_task` | uma tarefa de workflow, incluindo o replay | `WorkflowTaskInterceptorContext` | `next.run()` retorna um `WorkflowTaskOutcome` somente leitura |
| `execute_activity` | uma tentativa de atividade ou de atividade local | `ActivityInterceptorContext` | `next.run(context)` retorna o resultado da atividade |
| `execute_query_task` | uma tarefa de consulta | `QueryTaskInterceptorContext` | `next.run()` retorna o resultado da consulta ou `QueryTaskFailure` |
| `execute_update_validation_task` | uma tarefa de validação de atualização | `UpdateValidationInterceptorContext` | `next.run()` retorna um `UpdateValidationOutcome` somente leitura |

Os contextos são somente leitura. Eles carregam o id do worker, a fila de tarefas, o namespace e a
identidade da tarefa: id da tarefa, id do workflow, id da execução, tipo do workflow ou da atividade,
tentativa e, para tarefas de workflow, o tamanho do histórico, o carrier de trace da tarefa e o
estado de replay. Um contexto de atividade também expõe os argumentos decodificados, se
a tentativa é de uma atividade local e o `ActivityContext` que o handler recebe.
Um contexto de validação de atualização carrega o id e a tentativa da tarefa de
validação, o id, o id da execução e o tipo do workflow, o nome da atualização e
o carrier de trace.

Os interceptadores executam na ordem de registro. O primeiro registrado é o
mais externo: ele executa primeiro antes da tarefa e por último depois dela. Cada hook precisa chamar
`next` para continuar a cadeia; o `next` mais interno executa o tratamento próprio do SDK.
Erros da tarefa voltam por todos os interceptadores inalterados, a menos que
um interceptador de atividade ou de consulta os trate deliberadamente. Interceptadores
de atividade podem alterar argumentos com `context.with_args(..)` e transformar
resultados, e interceptadores de atividade e de consulta podem responder sem chamar `next`.
Os spans internos de `ExecutionTelemetry` permanecem como os mais externos em torno de toda a cadeia.

Interceptadores de tarefa de workflow não conseguem alterar o que um workflow registra:

- `next.run()` não recebe entrada, então a tarefa sempre executa como foi recebida.
- O worker envia exatamente os comandos que o workflow produziu. O resultado é
  uma visão somente leitura deles.
- Se a tarefa falhar, o worker relata essa falha mesmo quando um interceptador
  retorna `Ok`. Os interceptadores a veem como `Error::WorkflowTaskFailed`, uma
  descrição somente leitura com `.kind()`, `.message()` e `.debug()`; o worker mantém o
  erro original.
- Um erro de interceptador depois que a tarefa teve sucesso, ou retornar sem executar
  `next`, faz a tarefa de workflow falhar com `Error::WorkflowTaskInterceptor`. Nada
  é registrado e o Server tenta executar a tarefa novamente. O workflow não falha.
- Os interceptadores executam em toda tarefa de workflow. `context.replay_state()` é
  `Replaying` quando a tarefa reexecutou comandos confirmados por tarefas anteriores antes
  da nova execução, e `Executing` para uma tarefa sem histórico confirmado. O
  worker nunca reenvia comandos reproduzidos, então os comandos de um resultado são sempre
  novos para aquela tarefa: audite todo resultado bem-sucedido, qualquer que seja o estado de replay.
- Se uma tarefa falhar depois que um interceptador a observou, sua nova tentativa pode repetir o
  mesmo resultado; `context.attempt()` acima de 1 identifica uma nova tentativa, portanto torne
  idempotentes as gravações de auditoria externas.

Interceptadores de validação de atualização não conseguem alterar se uma
atualização é aceita:

- `next.run()` não recebe entrada, então o validador sempre executa sobre a
  tarefa como foi recebida, e o worker envia a aprovação ou a rejeição do
  próprio validador. O resultado é uma visão somente leitura: `is_approved()`,
  `is_rejected()`, `is_worker_failure()`, `reason()` e `rejection()`.
- Um erro do interceptador, retornar ou falhar sem executar `next`, ou abandonar
  a validação no meio faz o worker reportar `update_validation_worker_failed` em
  vez disso. A atualização não é aceita, e a nova tentativa de quem chamou com o
  mesmo id de requisição consulta o validador de novo.

O `WorkflowEnvironment` offline executa os interceptadores de atividade registrados no
worker que ele envolve. Ele não tem tarefas de workflow nem de consulta, então esses hooks não executam
ali. Consulte o
[README do SDK Rust](https://github.com/durable-workflow/sdk-rust/blob/main/README.md#worker-interceptors)
para o contrato completo dos interceptadores.

## Concorrência de tarefas do worker {#worker-task-concurrency}

As faixas limitadas descritas aqui exigem Rust SDK **4.3.1 ou posterior**. Confira a versão em `Cargo.lock`: a instalação fixada acima pertence a outra tupla qualificada e pode selecionar um SDK anterior. A [aceitação do pacote publicado](https://github.com/durable-workflow/sdk-rust/issues/107#issuecomment-6360719863) verifica três slots configurados, uma quarta chamada admitida após a liberação de um slot e sete workflows concluídos, incluindo uma falha de atividade tratada. Os requisitos de protocolo do Server descritos acima continuam valendo.

`Worker::max_concurrent_workflow_tasks(...)` e `Worker::max_concurrent_activity_tasks(...)` têm padrão **10** cada. `run()` e `run_until()` usam faixas independentes e limitadas para workflow e atividade remota. Defina **1** para execução sequencial dentro da família de tarefas. Por exemplo, configure um cliente existente antes de registrar seus handlers:

```rust
use durable_workflow::Worker;

let mut worker = Worker::new(client.clone(), "payments")
    .max_concurrent_workflow_tasks(1)
    .max_concurrent_activity_tasks(1);
```

Registre os handlers e depois execute `run()` ou `run_until()` normalmente. Os dois limites em um ainda permitem uma tarefa de workflow e uma atividade remota simultâneas. Consultas mantêm uma faixa separada de polling. Clones do worker compartilham a capacidade configurada, inclusive chamadas simultâneas de `run_once()`; clonar não cria outra cota independente.

A disponibilidade dos heartbeats acompanha as tarefas realmente adquiridas, incluindo carregamento de entrada/histórico, execução e confirmação. Um long poll vazio mantém capacidade disponível. Sucesso, falha, recusa e cancelamento liberam o slot local. Atividades locais inline ocupam seu slot de **tarefa de workflow** e não usam o pool remoto; o limite de atividades não restringe separadamente a execução inline entre workflows.

Handlers são futures async do Tokio e precisam ceder o controle. Use `tokio::task::spawn_blocking` ou outro processo para trabalho bloqueante, com limites explícitos de cancelamento e encerramento. Aumentar concorrência não fornece isolamento de CPU nem torna cancelável uma thread desacoplada. Veja a [API de Worker](https://rust.durable-workflow.com/durable_workflow/struct.Worker.html) do SDK instalado.

## Argumentos posicionais de uma atividade {#positional-activity-arguments}

Uma atividade recebe uma lista ordenada de argumentos. Uma tupla em Rust
usa as mesmas posições que o array de argumentos em PHP. As duas chamadas
passam o ID do pedido e o valor como dois argumentos.

```rust
let receipt: String = context
    .activity_typed("orders.charge", ("order-42", 500_u64))
    .await?;
```

```php
$receipt = $context->activity('orders.charge', ['order-42', 500]);
```

Use `Worker::register_typed_activity_args` com uma tupla como `(String, u64)`
para ler os dois argumentos em uma atividade Rust. Em PHP, declare esses
dois parâmetros depois do contexto da atividade.

Quando o único argumento for uma lista, passe `(vec![12_u64, 34],)` em
Rust ou `[[12, 34]]` em PHP. A API existente `Worker::register_typed_activity`
pode receber essa lista como `Vec<u64>`. Com a API posicional, declare a
entrada como `(Vec<u64>,)`.

## Orçamentos de tentativas recebidos pela atividade {#activity-retry-info}

Rust SDK **4.8.0 ou posterior** oferece `ActivityContext::retry_info()` nos handlers de atividades em modo de serviço. Confira o crate instalado em `Cargo.lock`: a versão de instalação selecionada separadamente acima pode ser anterior. O `ActivityRetryInfo` retornado preserva o `attempt_number()` original e o JSON de `policy()` recebido, inclusive campos desconhecidos. É um snapshot imutável dessa invocação, independente dos campos de compatibilidade mutáveis do contexto.

Use `attempt_limit()` e `is_last_configured_attempt()` para interpretar o orçamento recebido:

| Política de tentativas recebida | `ActivityAttemptLimit` | Última tentativa configurada |
| --- | --- | --- |
| Objeto com inteiro positivo `max_attempts: n` | `Bounded(n)`, incluindo a primeira tentativa | `Some(true)` quando a tentativa original alcança ou ultrapassa `n`; caso contrário, `Some(false)` |
| Objeto com `max_attempts: null` | `Unlimited` | `Some(false)` |
| Política omitida, null na raiz, campo ausente ou limite inválido | `Unknown` | `None` |

O helper também retorna `None` para um número de tentativa zero inválido. O padrão de agendamento do runtime não comprova os metadados recebidos: o controle publicado do Server 2.11.0 sem política definida pelo autor omite o snapshot e informa `Unknown`, sem inferir `Bounded(1)`. `policy()` distingue uma política omitida de um JSON null recebido sem tratar nenhum deles como ilimitado. A [aceitação com instalação normal](https://github.com/durable-workflow/sdk-rust/issues/135#issuecomment-6366200791) inclui esse controle e a receita abaixo.

Para escolher um fallback ou registrar um alerta da aplicação na última tentativa configurada, registre um handler no Worker existente:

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

`Some(false)` não promete outra execução. Falha não repetível, cancelamento, fechamento do workflow e prazos esgotados podem encerrar o trabalho antes de consumir o orçamento configurado. O helper não altera a admissão de tentativas nem concede tempo extra.

Atividades locais e chamadas diretas a `testing::WorkflowEnvironment::run_activity` não têm snapshot recebido do Server e informam política desconhecida. Testes novos de `run_workflow` expõem o snapshot modelado registrado no histórico gerado. Essa semântica de testes não comprova que um Server implantado envie uma política. Veja [ActivityRetryInfo](https://rust.durable-workflow.com/durable_workflow/struct.ActivityRetryInfo.html) e [ActivityAttemptLimit](https://rust.durable-workflow.com/durable_workflow/enum.ActivityAttemptLimit.html).

## Identidade estável da atividade e idempotência externa {#activity-identity}

Rust SDK **4.9.0 ou posterior** expõe a identidade recebida originalmente por `ActivityContext`. Confira o crate instalado em `Cargo.lock`: a versão de instalação selecionada acima de forma independente pode ser mais antiga. Os métodos retornam valores imutáveis `Option<&str>` capturados do claim original, inclusive para atividades de sessões de worker.

| Método | Identidade e uso |
| --- | --- |
| `activity_execution_id()` | Uma execução lógica de atividade ao longo das tentativas; use para deduplicar uma operação externa. |
| `workflow_id()` | ID da **instância** do workflow proprietário; use para correlação de negócio. |
| `run_id()` | ID do **run** do workflow proprietário; use para correlacionar essa execução específica. |

Derive uma chave para uma operação específica e passe-a a uma API externa idempotente ou a um registro durável de efeitos. Este handler apenas cria a chave: não cobra um pagamento nem implementa deduplicação externa. Ele recusa a identidade ausente antes de qualquer efeito; a aplicação pode fornecer sua própria chave de negócio explicitamente estável.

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

Quando um Server antigo omite esses campos, eles permanecem `None`. Nunca substitua o ID lógico ausente por ID de tarefa, ID de tentativa ou número da tentativa: a chave mudaria no retry. Atividades locais inline podem receber os IDs reais do workflow/run pai, mas não têm um ID de execução de atividade do Server antes de ele registrar o comando. Testes de atividade sem Server não têm identidade de claim recebida.

Uma chave estável só permite impedir efeitos duplicados quando o sistema externo respeita essa chave. A [política de novas tentativas](./activity-options.md#default-attempts) ainda pode executar a atividade de novo; esta API não torna efeitos externos exatamente uma vez, não restaura progresso de heartbeat nem implementa checkpoints retomáveis de atividade.

Consulte os [métodos de identidade de ActivityContext](https://rust.durable-workflow.com/durable_workflow/struct.ActivityContext.html#method.activity_execution_id) e a [verificação da instalação normal 4.9.0](https://github.com/durable-workflow/sdk-rust/issues/139#issuecomment-6367230500) com controles ordinary/cooperative, locais e de sessões de worker. O contrato compartilhado está em [garantias de execução](../constraints/execution-guarantees.md#service-activity-identity).

## Relatórios de falha com limites {#bounded-failure-reports}

Estes limites exigem **Rust SDK 4.10.1 ou posterior realmente instalado**. Confira o `Cargo.lock` do worker: cliente novo ou checkout não atualiza worker antigo. Valem para relatos de falha enviados, não para histórico recebido nem outros payloads de negócio.

| Campo ou envelope | Máximo |
| --- | --- |
| Mensagem UTF-8, incluindo marcador | 62 KiB |
| Stack quando suportado | 128 KiB |
| Total serializado de details, diagnostics e metadata opcionais | 64 KiB |
| Corpo completo codificado da requisição de falha | 1 MiB |

O limite efetivo reserva 2 KiB dos 64 KiB originais para prefixos do timeline do Server publicado. Escapes JSON, marcadores, identidade do claim e todos os campos contam no corpo codificado. Um limite de transporte conhecido menor pode reduzir os máximos. Relatos pequenos preservam o conteúdo original.

Texto excessivo recebe marcador visível. O campo existente `diagnostics.sdk_failure_truncation`, quando suportado pelo schema, registra tamanhos originais e campos omitidos. Schemas workflow/query-task sem diagnostics e mensagens simples de comando levam as estatísticas no marcador. Details Avro permanecem envelope/referência runtime completo e válido ou são omitidos inteiros com marcador; base 64 nunca é cortado e corrompido.

Tipo original da exceção, decisão de retry e identidade obrigatória do claim são preservados. Consumidores de baixo nível podem usar `Client::fail_activity_task_with_failure` e `Client::fail_workflow_task_with_failure` com o schema publicado. `Error::FailureReporting` recusa explicitamente relato cujos dados obrigatórios não cabem; não decide o retry da aplicação nem inventa identidade menor.

Falhas locais são limitadas antes da observação pelo workflow, incluindo a normalização de espaços/NUL do Server publicado. A verificação final não reescreve mensagem local já observada nem outro payload de negócio; recusa se esses dados fixos não couberem.

Estes limites SDK não comprovam correção de armazenamento de resumo Core, entrega de outro SDK ou adoção em imagem Server. Workers antigos ainda podem não enviar uma falha excessiva. Veja a [política no source publicado](https://github.com/durable-workflow/sdk-rust/blob/dd58dd146f1337c3be24ad18fe65e3bb31d78b58/README.md#failure-report-limits) e a [orientação comum](../failures-and-recovery.md#rust-failure-report-limits).

## Causas de falhas de atividade {#activity-failure-causes}

O Rust SDK **5.13.0** e posteriores podem informar por que uma atividade falhou com uma cadeia de causas portáveis. Coloque valores `FailureCause` na cadeia de source sob o `ActivityError` que a atividade informa, com a causa imediata primeiro:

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

O código de workflow as lê com `ActivityFailure::causes()`, que retorna valores `ActivityFailureCause` com `failure_type` e `message`:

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

O worker só envia causas quando sua resposta de registro anuncia a capacidade `activity_failure_cause_chain`, o que exige o Server nativo 3.54.0 ou posterior com `DW_ACTIVITY_FAILURE_CAUSES_ENABLED=true`. Atividades locais nunca enviam causas. A lista para no primeiro elo que não é uma `FailureCause` e na primeira causa que não cabe nos limites anunciados. As strings nunca são aparadas nem truncadas. Se o Server recusar a lista, o worker registra a recusa sem o texto das causas e informa a mesma falha mais uma vez sem causas. As causas nunca mudam o tipo informado, os detalhes, o indicador `non_retryable` nem a decisão de nova tentativa.

Os workers de workflow registram `activity_failure_cause_chain_reader`. Atualize-os antes de ativar a configuração do Server. Uma execução que guarda causas só é exportada como envelope portável: `Client::export_portable_workflow_history(workflow_id, run_id, signing_key)` o solicita e o verifica, e `WorkflowHistory::from_portable_export` o reproduz. `Client::export_workflow_history` recebe `409 history_export_portable_envelope_required` para uma execução assim. Veja a ordem de implantação em [Cadeias de causas de falhas de atividade](../failures-and-recovery.md#activity-failure-cause-chains).

## Backoff de novas tentativas de atividade {#activity-retry-backoff}

A partir do Native Server 3.35.0, atividades remotas recém-agendadas sem prazo de início à conclusão, de agendamento à conclusão ou de heartbeat têm um prazo padrão de uma hora por tentativa. Consulte a [configuração do namespace e as regras de prazo](./activity-options.md#default-remote-activity-deadline). Sem uma política de novas tentativas, uma atividade tem [uma única tentativa](./activity-options.md#default-attempts).

`ActivityRetryPolicy::new(max_attempts)` conta todas as tentativas, incluindo
a primeira. Com `exponential_backoff(initial, coefficient, maximum_interval)`,
passar `None` não define um limite de intervalo. Passe `Some(maximum)` para
limitar os intervalos explicitamente. A política padrão continua sendo uma
tentativa com uma lista de backoff vazia.

Para nove tentativas no total, um atraso inicial de um segundo, coeficiente
dois e `None` codificam `1, 2, 4, 8, 16, 32, 64, 128` segundos para as oito
novas tentativas. O orçamento finito de tentativas e o prazo original de
schedule-to-close, quando configurado, continuam limitando as tentativas.
Um estouro aritmético ou dos limites do protocolo retorna
`ActivityOptionsErrorKind::BackoffOverflow` durante a validação.

O replay preserva a lista completa de atrasos registrada e a compara
exatamente, junto com os outros campos conhecidos da política. Alterar apenas
o máximo é compatível se a lista codificada continuar idêntica. Um máximo
que muda a lista muda a política, mesmo que a entrada alterada não tenha
sido usada. Adicionar um limite de 60 segundos ao exemplo muda sua lista
e pode levar à recusa do replay com `activity_retry_policy_mismatch`.

Veja a [receita Rust de políticas de nova tentativa](https://github.com/durable-workflow/sdk-rust/blob/7325699d7f09e57293d66169541d26efdd484f82/README.md#activity-retry-policies)
e a [API publicada de ActivityRetryPolicy](https://rust.durable-workflow.com/durable_workflow/struct.ActivityRetryPolicy.html#method.exponential_backoff).

## Atividades locais {#local-activities}

O SDK Rust 3.1.0 adiciona execução local inline em workers configurados com
`Worker::local_activities(true)`. Registre callbacks com os métodos comuns de
registro de atividade e use os métodos de atividade local do contexto do workflow.
Veja o [exemplo executável](https://github.com/durable-workflow/sdk-rust/blob/3.1.0/examples/local_activities.rs)
e a [referência de LocalActivityOptions](https://rust.durable-workflow.com/durable_workflow/struct.LocalActivityOptions.html)
para configurar novas tentativas e timeouts.

O Server registra o resultado terminal para replay frio. Efeitos locais não
confirmados podem executar novamente após a perda do worker e devem ser
idempotentes. Callbacks assíncronos devem ceder execução ao Tokio. Trabalho
bloqueante precisa de supervisão de processo separada. Execução local inline
e supervisão local cooperativa preparada usam perfis separados de worker.

## Sessões de worker {#worker-sessions}

Habilite `Worker::worker_sessions(true)` e declare os requisitos atendidos pelo
worker com `capabilities(...)`. Roteie atividades remotas com
`in_worker_session(WorkerSessionOptions::new(session_id))`. O contexto da
atividade fornece o handle compartilhado por `worker_session()`. Handles
explícitos suportam `create()`, `renew()` e `close(reason)` após o registro do worker.

Limite a contagem de sessões com `max_concurrent_worker_sessions(...)` e a
concorrência de atividades da sessão com `max_concurrent_activities(...)`.
Renove handles ociosos explicitamente. Heartbeats de atividades também renovam
o lease do detentor, preservando o TTL absoluto original. Um callback
assíncrono que cede ao Tokio é descartado quando seu lease observado localmente
ou TTL expira sem exigir heartbeats da aplicação.

Recursos da sessão vivem no processo detentor. Um substituto deve reconstruí-los,
e efeitos externos interrompidos precisam de idempotência e fencing de
tentativas. Resultados confirmados são reproduzidos sem repetir o callback.
O encerramento gracioso fecha sessões mantidas antes de remover o registro.
Atividades locais não podem usar roteamento de sessão.

O suporte a sessões começa no SDK Rust 3.2.0. Use Server 2.5.1 ou posterior.
O [exemplo executável](https://github.com/durable-workflow/sdk-rust/blob/3.2.0/examples/worker_sessions.rs)
reutiliza um cache local do processo entre duas atividades tipadas e imprime
sua geração. Veja [WorkerSessionOptions](https://rust.durable-workflow.com/durable_workflow/struct.WorkerSessionOptions.html)
e [WorkerSession](https://rust.durable-workflow.com/durable_workflow/struct.WorkerSession.html)
para configuração e métodos de ciclo de vida.

## Execução sticky limitada {#bounded-sticky-execution}

Habilite `Worker::sticky_cache(StickyCacheOptions::new(capacity))` para reter
histórico codificado imutável para replay posterior. O cache é desabilitado
por padrão. Defina `max_history_bytes(...)` e `ttl(...)` para limitar o
histórico retido e sua vida útil. Reserve memória adicional para decodificação e replay.

O cache usa a identidade de workflow, execução e build. Substituição do
worker, expiração, expulsão ou cursor de histórico inválido fazem recorrer ao
histórico durável completo. Workflows terminais e workers parados descartam
suas entradas. O código do workflow deve reproduzir corretamente com cache vazio.

O suporte começa no SDK Rust 3.4.0 e no baseline qualificado do Server. Veja a
[referência de configuração](https://rust.durable-workflow.com/durable_workflow/struct.StickyCacheOptions.html),
o [exemplo executável](https://github.com/durable-workflow/sdk-rust/blob/3.4.0/examples/sticky_execution.rs)
e o [guia de afinidade portátil de workers](./portable-worker-affinity.md).

## Preparar o exemplo publicado do repositório {#prepare-the-released-repository-example}

O [exemplo `hello_world`](https://github.com/durable-workflow/sdk-rust/blob/4b2440a5618ccc1c98960ea2e1e62127042c3590/examples/hello_world.rs)
registra um worker Rust, inicia um workflow, envia um sinal, executa uma
atividade, informa um heartbeat de atividade e aguarda o resultado concluído. Como esse exemplo executa cliente e worker da aplicação em um processo, o
caminho abaixo o conecta a um Server sob sua administração.

Para um exercício reproduzível de código-fonte, obtenha o código exato do crate
registrado pela tupla qualificada. O valor abaixo é gerado dessa fonte de
autoridade legível por máquina. O diretório do exemplo é absoluto para que
o próximo passo possa acessá-lo diretamente:

<!-- docs-example id="rust.sdk.repository-source" -->
```bash
export DURABLE_WORKFLOW_RUST_VERSION=%%artifact.rustSdkVersion%%
export DURABLE_WORKFLOW_RUST_EXAMPLE_DIR="$PWD/durable-workflow-rust-${DURABLE_WORKFLOW_RUST_VERSION}"
git clone --depth 1 --single-branch --branch "$DURABLE_WORKFLOW_RUST_VERSION" \
  https://github.com/durable-workflow/sdk-rust.git "$DURABLE_WORKFLOW_RUST_EXAMPLE_DIR"
```

## Executar o exemplo combinado com Server sob sua administração {#run-the-combined-example-with-self-hosted-server}

O exemplo `hello_world` sem modificações aceita um token para um Durable
Workflow Server sob sua administração cuja política de autenticação permite
que a mesma credencial faça comandos de workflow e poll por trabalho:

<!-- docs-example id="rust.sdk.self-hosted" -->
```bash
cd "$DURABLE_WORKFLOW_RUST_EXAMPLE_DIR"
DURABLE_WORKFLOW_SERVER_URL=http://localhost:8080 \
DURABLE_WORKFLOW_AUTH_TOKEN=dev-token \
cargo run --example hello_world
```

O exemplo usa o namespace `default` provisionado pelo início rápido local do
Server. Use `DURABLE_WORKFLOW_TASK_QUEUE` para substituir sua fila padrão `rust-workers`.

## Iniciar com timeouts de workflow aplicados pelo servidor {#start-with-server-enforced-workflow-timeouts}

O SDK Rust fornece `WorkflowStartOptions` e
`Client::start_workflow_with_options` para prazos de workflow aplicados pelo
servidor mesmo após o processo iniciador sair. O timeout de execução cobre
toda a instância do workflow, incluindo execuções de continuar como novo; o
timeout de run cobre uma execução e é recalculado quando uma nova começa.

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

`Client::start_workflow` deixa os dois timeouts sem valor. Defina o prazo em segundos inteiros ou passe `0` para limpar a opção. Quando ambos estiverem definidos, o timeout do run não pode exceder o timeout da execução. O SDK omite os timeouts sem valor. O servidor aplica a política do namespace, e um timeout sem limite aplicável fica sem prazo. Veja [Timeouts](/docs/features/timeouts) para os prazos e o comportamento de continue-as-new.

`WorkflowStartOptions` também define o memo da nova execução com `.memo(key, value)`
e seus atributos de busca com `.search_attributes(update)`, a partir de um
`SearchAttributeUpdate` tipado. Cada um só é enviado quando tem uma entrada, então
um describe ou uma consulta de visibilidade os vê antes da primeira tarefa de
workflow da execução. `Client::signal_with_start` os recebe em
`SignalWithStartOptions.start`. Uma exclusão de atributo de busca não tem sentido
no início e é recusada antes de qualquer envio. Um início que devolve uma
execução aberta existente mantém o memo e os atributos de busca dessa execução.

Esses são parâmetros de política do workflow, não timeouts HTTP ou de polling
de resultado. Em particular, `WorkflowResultOptions::timeout` apenas faz a
chamada local `result()` parar de esperar. Não fecha, cancela nem altera a
execução do workflow. O chamador pode inspecionar a identidade retornada e
aguardar novamente. Um prazo configurado com `WorkflowStartOptions` é estado
durável do servidor; quando expira, o servidor fecha a execução com resultado terminal `timed_out`.

## Grupos paralelos determinísticos {#deterministic-parallel-groups}

`WorkflowContext::parallel` e seu alias `join` compõem atividades, workflows
filhos, temporizadores, grupos mistos e aninhados sem adicionar um comando ao
Server. Construtores em `ParallelOperation` adiam cada folha até que a árvore
inteira seja conhecida:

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

Cada folha carrega a identidade estável compartilhada do grupo e seu caminho
completo de fora para dentro. Resultados bem-sucedidos mantêm formato e ordem
aninhados da entrada. `Error::ParallelFailed` preserva a causa tipada da folha,
caminho determinístico do membro, caminho do grupo e irmãos concluídos.
Históricos pendentes e concluídos são reproduzidos sem reagendamento;
duplicatas exatas e conclusões tardias não alteram o resultado posicional escolhido.

## Seleção durável da primeira conclusão {#durable-first-completion-selection}

`WorkflowContext::select` e `select_keyed` iniciam dois membros juntos, como
uma atividade, um workflow filho, um temporizador, um sinal, uma espera por
condição ou um grupo de workflows filhos, e então retomam a partir do vencedor
registrado pelo runtime. O Native Server admite apenas os pares que lista em
`selection_member_pairs` e recusa outras formas com
`development_selection_shape_unqualified`; consulte
[pares de seleção](../features/concurrency.md#selection-pairs):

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

`SelectionResult` preserva chave/índice estável, tipo e identidade da operação,
valor ou falha tipados e um `DurableOperationHandle` para cada membro. Um
perdedor continua a menos que o código depois aguarde `handle.await_result()`
ou `handle.cancel()`. A future de cancelamento resolve para unit; somente o
histórico confirmado `SelectionOperationCancelled` prova que o cancelamento
venceu. O replay avança além de uma solicitação sem marcação, e
`await_result()` ainda retorna uma conclusão confirmada primeiro. Reinício e
replay consomem o vencedor persistido; eventos terminais posteriores ou
duplicados não podem alterá-lo.

## Operações de serviço {#service-operations}

A partir da versão 4.0.0, `ctx.call_nexus_service_with_options` chama uma
operação que um namespace publica no catálogo de serviços (Nexus), e
`ctx.call_nexus_service` chama uma no próprio namespace do workflow. Consulte
[Chamadas de serviço entre namespaces](./service-operations.md) para saber como
publicar uma. O replay devolve o resultado registrado sem chamar novamente:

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

Uma chamada que falha devolve `Error::NexusOperationFailed`, cujos campos
`status`, `exception_type` e `message` descrevem a falha e cujo
`service_call_id` identifica a chamada.

Por padrão, a chamada aguarda o resultado. Com `options.wait_for` definido como
`NexusWaitFor::Accepted`, ela retorna assim que a chamada é admitida, e o
resultado posterior da chamada não chega ao workflow. Em um Server que não
executa chamadas de serviço, ela devolve `Error::ServiceOperationsUnavailable`
e não envia nada.

## Compensação de saga {#saga-compensation}

Registre uma compensação somente depois de a atividade direta correspondente
concluir e então passe o resultado direto a `Saga::finish`:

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

Uma falha tratada executa o comando de atividade existente na ordem inversa de
registro, uma compensação por vez. A compensação para na primeira falha.
`Error::SagaCompensationFailed` preserva ambos os erros tipados, o tipo da
atividade de compensação e sua ordem de registro durante reinício e replay.
O `cancel_workflow` terminal não retoma o código do workflow para executar compensações.

## Efeitos colaterais determinísticos e marcadores de versão {#deterministic-side-effects-and-version-markers}

O SDK Rust registra pequenos valores não determinísticos com
`WorkflowContext::side_effect` e deriva valores UUIDv4 determinísticos com
`WorkflowContext::uuid_v4`. Um replay frio decodifica o valor registrado em vez
de invocar o callback novamente; marcadores reordenados, ausentes, duplicados
ou incompatíveis com o codec retornam `Error::NonDeterministicReplay` tipado.

Use `WorkflowContext::get_version(change_id, min_supported, max_supported)`
para manter ramos antigos e novos compatíveis com replay durante um rollout.
Novas execuções registram `max_supported`; existentes reutilizam o marcador
durável. `patched(change_id)` fornece a forma booleana de rollout, e
`deprecate_patch(change_id)` preserva o marcador depois que o ramo legado foi
drenado. Veja [Efeitos colaterais](/docs/features/side-effects/) e
[Versionamento](/docs/features/versioning/) para a semântica durável compartilhada.
Antes de aumentar `min_supported` ou remover um ramo `patched()`, use a
[verificação de uso de versões](/docs/features/versioning/#check-version-usage) para encontrar
as execuções abertas que ainda dependem dele; a partir da 6.8.0,
`Client::workflow_version_usage(VersionUsageOptions::new(workflow_type, change_id, min_version))`
faz essa leitura, uma página por chamada. Marcadores registrados pelo SDK Rust
são classificados da mesma forma que marcadores de outros SDKs.

## Logging de workflow consciente de replay {#workflow-logging}

O Rust SDK 4.17.0 adiciona `ctx.logger().info("message")` para observações no código do workflow. Os eventos vão para o subscriber `tracing` existente da aplicação, com target `durable_workflow::workflow` e os campos imutáveis vinculados pelo SDK `namespace`, `workflow_instance_id` e `workflow_run_id`. Configure o subscriber do host; o SDK não instala um subscriber global.

Chamadas comuns de log executam novamente quando um worker reconstrói o histórico do workflow. O logger fica silencioso no replay do prefixo confirmado, de consultas/offline e de históricos concluídos, inclusive após substituição a frio do worker, e fora de uma invocação ativa. Ele só pode emitir em execução nova além desse prefixo com uma identidade de run completa e vinculada. `ctx.replay_state()` observa essa fronteira viva do histórico consumido, em vez de um booleano fixado no início da tarefa:

| `WorkflowReplayState` | Observação |
| --- | --- |
| `Replaying` | Reconstrução de histórico confirmado ou consulta; logs do workflow são suprimidos. |
| `Executing` | Execução nova além do prefixo confirmado; repetir uma tarefa não confirmada pode repetir logs. |
| `Unavailable` | Fora desta invocação do workflow ou sem leitura segura do estado; os logs são suprimidos. |

Mantenha a ordem de comandos duráveis independente desse estado de observação e da entrega de logs. Um log de tentativa não confirmada pode repetir após falha ou retry; o logger não é um outbox exatamente uma vez. Mantenha os handlers da aplicação limitados e não bloqueantes, por exemplo com uma fila de logging própria. Panics do subscriber com desempilhamento são isolados do resultado do workflow; abortos do processo e handlers bloqueantes continuam sendo responsabilidade da aplicação.

Veja o [guia publicado de logging](https://github.com/durable-workflow/sdk-rust/blob/4.17.0/README.md#workflow-logging), a [API WorkflowLogger](https://rust.durable-workflow.com/durable_workflow/struct.WorkflowLogger.html) e a [API WorkflowReplayState](https://rust.durable-workflow.com/durable_workflow/enum.WorkflowReplayState.html). Os [controles de lifecycle/deadline do registro](https://github.com/durable-workflow/sdk-rust/pull/269#issuecomment-6868388853) e a [aceitação de logging com quatro processos](https://github.com/durable-workflow/sdk-rust/pull/269#issuecomment-6868494262) foram registrados na tupla nomeada native Server 3.10.0 linux/amd64. Outros bindings e qualificações mais amplas de replay/produtor mantêm seus próprios escopos.

## Horário do workflow seguro para replay {#replay-safe-workflow-time}

`WorkflowContext::replay_now()` retorna o horário de negócio UTC seguro para
replay como `Result<DateTime<Utc>>`. Na entrada normal, é o início do run (para um sucessor de redrive, o início do run original) vindo do `replay_clock` da tarefa (Server 3.6.0 e posteriores). Depois de cada passo
durável consumido compatível (atividades, temporizadores, workflows filhos,
grupos validados), é o horário registrado desse passo. Uma espera de condição
marcada para o relógio de resolução v1 retorna seu instante de resolução
registrado quando um sinal a satisfaz (Rust SDK 5.1.0 e posteriores, com o
Server nativo 3.34.0 ou o Workflow 2.48.0). Qualquer outra espera de condição
satisfeita mantém o valor anterior, e uma espera de condição que expira retorna
o horário registrado do seu temporizador de timeout (Rust SDK 4.31.0 e
posteriores). Veja [Esperas de condições](./python.md#condition-wait-clock).
Uma espera de sinal
satisfeita também mantém o valor anterior (Rust SDK 4.32.0 e posteriores),
porque o Server registra `SignalApplied` somente quando a tarefa de workflow que
retoma a execução é concluída. Versões anteriores reproduzem o horário de
`SignalApplied`, que a primeira execução delas não conseguia ler. Leituras repetidas entre passos duráveis retornam o mesmo valor, e cada
replay retorna os mesmos valores. Depois de `select()` ou `select_keyed()`, o relógio retorna o horário registrado da decisão de seleção (Rust SDK 4.29.0 e posteriores), mesmo quando um membro perdedor termina mais tarde. Ordene os eventos emitidos por offset do stream, sequência da outbox ou um contador local ao workflow, não por este horário.

Quando o SDK não consegue comprovar o horário, ele retorna
`Error::ReplayClockUnavailable`. Isso inclui operações inline e locais (efeitos
colaterais, marcadores de versão, atividades locais, memos), que continuam
indisponíveis até que o Core defina um horário persistido para elas. Uma
leitura do relógio logo depois de um desses passos não é portável entre runners
nem em frotas mistas; veja
[Leituras do relógio após passos inline não são portáveis](./python.md#inline-step-clock-reads).
O replay offline fornece um portador com `WorkflowHistory::replay_clock(carrier)`. Veja a
[semântica de relógio entre SDKs](./python.md#advancing-replay-clock) para a
lista completa, a regra de consultas e validações, o status de lançamento e a
nota de atualização.

## Regras de determinismo do Rust {#rust-determinism-rules}

Um replay deve produzir os mesmos comandos duráveis, na mesma ordem, para a entrada e o histórico registrados. Coleções, relógios e primitivas de concorrência comuns do Rust não preservam automaticamente esse contrato:

| Padrão no código do workflow | Substituição durável |
| --- | --- |
| Agendar durante a iteração de um `HashMap` | Ordene as chaves antes ou use `BTreeMap`. |
| Relógio do sistema, `thread_rng` ou UUID novo | `ctx.replay_now()` para o horário de negócio; registre outros valores com `ctx.side_effect(...)` ou use uma atividade. |
| `tokio::time::sleep` ou `std::thread::sleep` | `ctx.sleep(...)` ou `ctx.start_timer(...)`. |
| `tokio::select!` ou disputa de futures comuns | `ctx.select(...)` ou `ctx.select_keyed(...)`. |
| Chamadas duráveis concorrentes sem rastreamento | `ctx.parallel(...)` com ordem estável de entrada. |
| Rede, arquivos ou E/S externa mutável | Uma atividade registrada. |
| Alterar a ordem de comandos existentes na implantação | Uma ramificação estável de `ctx.get_version(...)`, testada com o histórico registrado. |

Os efeitos externos das atividades ainda precisam ser idempotentes; determinismo não torna seguro repetir um pagamento ou gravação. Consulte [idempotência e determinismo](../constraints/idempotent-vs-deterministic.md).

## Testes offline e replay {#offline-testing-and-replay}

Estas APIs exigem Rust SDK **4.5.0 ou mais recente**. Confira `Cargo.lock`: a combinação de instalação separada acima pode selecionar um crate antigo sem elas. A [verificação da instalação normal de 4.5.0](https://github.com/durable-workflow/sdk-rust/issues/105#issuecomment-6362112580) valida doze controles sem Server, este exemplo compilado e exportação/replay de um Server 2.11.0 real. Isso não promove uma nova combinação Server/SDK.

### Testes unitários de atividades e workflows {#rust-activity-workflow-tests}

`testing::WorkflowEnvironment` executa workflows e atividades registrados no processo atual. Use `from_worker(worker)` para reutilizar os registros da aplicação ou registre callbacks diretamente; `worker_mut()` expõe as APIs tipadas normais de registro. Mocks são explícitos: callbacks reais executam seu próprio código, então substitua deliberadamente os efeitos externos.

Use `durable-workflow = "=4.5.0"` na receita qualificada, Tokio com `macros`, `rt-multi-thread` e `time`, e `serde_json = "1"` para o helper de exportação abaixo. Salve o exemplo publicado como `examples/workflow_testing.rs` e execute `cargo run --example workflow_testing`:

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

O `run_activity` direto executa uma tentativa. Em `run_workflow`, a política registrada de novas tentativas se aplica antes de entregar uma falha definitiva ao código do workflow. Falhas reais ou simuladas de atividades remotas/locais usam `Error::ActivityFailed` tipado, com tipo de exceção, número da tentativa e marcador não repetível; um erro de workflow não capturado mantém sua variante Rust original. Heartbeats são capturados localmente. Use as variantes `*_avro_value` quando JSON não preservar o valor Avro original.

### Reproduzir uma execução exportada {#rust-replay-export}

Registre o workflow candidato e carregue um bundle JSON completo de `dw workflow:history-export` ou `Client::export_workflow_history(workflow_id, run_id).await?`. Adicione este helper ao exemplo anterior; ele usa os mesmos imports e espera um fixture concluído:

```rust
fn replay(env: WorkflowEnvironment) -> std::result::Result<(), Box<dyn std::error::Error>> {
let export = serde_json::from_slice(&std::fs::read("workflow-history.json")?)?;
let history = WorkflowHistory::from_export(export)?;
let report = env.replay(&history)?;
assert!(report.completed); // A running snapshot can remain durably pending.
Ok(())
}
```

Para o histórico bruto, combine **todas as páginas** e use `WorkflowHistory::from_history("hello", original_input, response)`, fornecendo a fila original quando ausente. Preserve a entrada e os resultados registrados; payloads removidos/ocultados, referências externas não resolvidas e tokens de página restantes são recusados. O helper de exportação resolve referências ao baixar. O replay não contata Server nem executa callbacks de atividade.

O replay usa os caminhos do worker para decodificação, side effects, marcadores de versão e resoluções select registradas. Comandos alterados ou reordenados retornam `Error::NonDeterministicReplay(ReplayFailure)` com `sequence`, `expected` e `actual`; o controle instalado com exportação real encontra uma atividade alterada na sequência 3. Novos comandos além do snapshot também falham. Um snapshot aberto pode indicar um prefixo duravelmente pendente em vez de conclusão: verifique o resultado esperado e teste novas ramificações com execuções novas no processo e testes de integração. Consulte os [controles publicados de replay](https://github.com/durable-workflow/sdk-rust/blob/4.5.0/tests/workflow_testing.rs).

### Limites de execução {#rust-test-execution-limits}

Atrasos de timers e novas tentativas são pulados. Callbacks paralelos executam na ordem dos comandos, então o ambiente não testa disputas de agendamento ou desempenho. Ele não simula filas, leases ou implantação. Callbacks devem ceder o controle; `max_steps(n)` limita turnos duráveis, comandos e tentativas (10.000 por padrão), enquanto `tokio::time::timeout` pode limitar o tempo de callbacks assíncronos.

Simulação de timeouts de atividade, **novas disputas select**, sinais, filhos, serviços, sessões, continue-as-new e cancelamento exigem integração; comandos não suportados retornam `Error::Testing`. Um vencedor select registrado pode ser reproduzido mesmo sem simular uma disputa nova. Mantenha testes com runtime real para esses limites. Consulte a [API de testes](https://rust.durable-workflow.com/durable_workflow/testing/index.html) e o [contrato de execução publicado](https://github.com/durable-workflow/sdk-rust/blob/4.5.0/README.md#testing-without-a-server).

## Compatibilidade de entrada e recuperação {#entry-compatibility-and-recovery}

**Suporte publicado.** O SDK Rust 3.5.6 introduziu a proteção de entrada abaixo, com roteamento e recuperação no Server 2.9.9. Essas são as versões mínimas para esses recursos; instale as versões estáveis atuais para receber correções de segurança.

`Worker::register_typed_workflow` e os adaptadores tipados com estado desserializam a entrada registrada antes de invocar o handler da aplicação ou sua fábrica de estado. Um formato de entrada incompatível informa o tipo de falha de tarefa `WorkflowEntryArgumentsMismatch` e o motivo `workflow_entry_arguments_mismatch`, sem enviar `fail_workflow`. O erro local do SDK é `Error::HandlerType` para entrada de workflow, com o workflow e o tipo Rust esperado em vez do valor registrado. Handlers de workflow de baixo nível não recebem novas verificações de assinatura Rust. Um erro retornado pelo handler da aplicação após a entrada bem-sucedida continua sendo uma falha normal de workflow, mesmo que o texto se pareça com o diagnóstico de entrada.

O worker gerenciado anuncia `workflow_entry_arguments_validation` automaticamente. Um Server qualificado mantém a tarefa com falha bloqueada para replay e deixa a execução original não terminal. Runtimes antigos podem repetir a tarefa, portanto somente o SDK não estabelece o contrato completo de recuperação.

Use `Client::describe_workflow_run(workflow_id, run_id)` para inspecionar o original e o endpoint de depuração da execução selecionada para consultar o motivo da tarefa. Restaure a decodificação de entrada e o código compatíveis antes de chamar `Client::repair_workflow_run(workflow_id, run_id)` no [procedimento de recuperação](../failures-and-recovery.md#service-entry-recovery). Ele devolve `repair_dispatched` ou `repair_not_needed`, e recusa uma execução que não é mais a atual com `historical_run_command_rejected`. Mantenha entrada, histórico, namespace, fila, build e prazos originais; versione as alterações de comandos duráveis dentro de um handler compatível e valide o replay a frio. Consulte o [roteamento de definições](./worker-compatibility-routing.md#definition-fingerprint-evolution).

## Cancelar, terminar e tratar resultados terminais {#cancel-terminate-and-handle-terminal-outcomes}

No modo de serviço, `cancel_workflow` e `terminate_workflow` fecham a execução
imediatamente. Registram resultados terminais distintos, mas nenhum pede ao
código do workflow para executar limpeza. Use `request_cancellation()` com
workers cooperantes para limpeza limitada. Veja o
[guia de cancelamento cooperativo](/docs/polyglot/cancellation) para políticas
de operações, supervisão e recuperação. Para cancelar parte de um workflow
enquanto a execução continua, use um
[escopo de cancelamento](/docs/polyglot/cancellation#cancellation-scopes).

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

`cancel_workflow` e `terminate_workflow` direcionados à instância resolvem a
execução atual no servidor. Para segurança de execução selecionada, chame
`cancel_workflow_run` ou `terminate_workflow_run`, ou use os métodos
`cancel_selected_run` e `terminate_selected_run` de um handle. Se uma execução
selecionada for antiga, `Error::WorkflowCommandRejected` expõe o motivo estável
`historical_run_command_rejected` com ID de workflow, ID de execução, escopo de
destino, status HTTP e corpo da resposta.

Chamadas bem-sucedidas a `WorkflowHandle::result` continuam retornando o valor
JSON decodificado. Trate as variantes terminais tipadas de cada outro resultado.
Decida pelos campos estáveis de motivo e categoria em vez de texto de exibição:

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

Cada resultado terminal contém identidade de workflow e execução. Também
preserva motivo público, categoria e identidade da falha, tipo e classe de
exceção, estado não retentável, mensagem e payload de exceção quando fornecidos
pelo servidor. Um prazo local de espera tem motivo `result_wait_timeout` e
categoria `client_timeout`; um timeout do servidor é uma execução terminal
`timed_out` cujo motivo estável é `execution_timeout` ou `run_timeout`.

Handles retornados por qualquer método de início mantêm o `run_id`
selecionado. `WorkflowHandle::result` descreve essa rota específica, portanto
reutilizar o mesmo ID de workflow para uma execução mais nova não faz uma
espera informar silenciosamente o resultado da nova execução. Preserve
`outcome.workflow_id` e `outcome.run_id` em logs, métricas e registros de novas
tentativas; use buscas no nível da instância somente quando seguir a execução
atual for intencional.

## Atualizações de workflow {#workflow-updates}

Rust suporta atualizações duráveis nos papéis de cliente da aplicação, handle
selecionado e autoria de worker. Use `Client::update_workflow` ou
`WorkflowHandle::update` para valores compatíveis com JSON e os métodos
correspondentes `update_workflow_avro_value` ou `update_avro_value` para valores
Avro explicitamente tipados.

Workers registram handlers nomeados com `Worker::register_update`; use
`register_update_avro_value` quando o handler consumir e retornar valores Avro
diretamente. Uma atualização é uma mutação durável de workflow com resultado.
É separada dos sinais sem espera de resposta e das consultas somente leitura com replay.

### Falhas de entrada e replay de atualizações {#update-input-and-replay-failures}

Esse comportamento vale a partir do SDK Rust 5.4.0.

Se o worker não conseguir decodificar os argumentos de uma atualização
aceita, a atualização falha com `update_argument_decode_failed` e uma
mensagem fixa. A execução do workflow continua. Os clientes podem chamar
`Error::update_execution_failure()` para ler o recibo da falha e os
identificadores do workflow, da execução, da atualização e da falha. Um
handler Avro que faz a conversão dos próprios argumentos pode retornar
`Error::UpdateArgumentDecode` se essa conversão falhar.

Sem proteção de payload, o Native Server recusa, no envio, argumentos que não correspondem ao contrato do handler da execução e retorna `invalid_update_arguments`. A atualização não é atribuída a nenhum worker. Com proteção de payload, o worker verifica os argumentos.

No Native Server 3.35.0, o recibo de falha entregue ao chamador contém uma mensagem e um ID de falha. O tipo de exceção aparece somente no evento de histórico `UpdateCompleted` sem proteção. Com proteção de payload, o Native registra `ProtectedUpdateFailed` e devolve a mensagem genérica “Protected update execution failed.”. [Server #1508](https://github.com/durable-workflow/server/issues/1508) acompanha a preservação do código fixo em falhas protegidas.

Se um worker não conseguir decodificar a entrada ou o resultado de uma
atualização persistida, a tarefa do workflow informa `payload_type_mismatch`
e a sequência do evento no histórico. Um worker compatível pode retomar a
mesma execução. Durante o replay, o workflow lê os argumentos persistidos
com `WorkflowContext::updates` ou `updates_avro_value`. Os handlers são
executados somente para atualizações recém-atribuídas.

### Validadores de atualização {#update-validators}

A partir do Rust SDK 4.25.0, um worker pode recusar uma atualização antes que ela
seja aceita. Registre um validador com `Worker::register_update_validator`,
depois do handler de atualização com o mesmo nome:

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

`register_update_validator_avro_value` recebe valores Avro. Um validador de
estado reconstruído, `register_replayed_update_validator::<S>`, lê uma cópia
separada do estado do workflow após o replay; ele precisa usar o mesmo tipo de
estado do workflow reconstruído. O worker anuncia o validador, recusa o registro
quando o Server não anuncia a validação síncrona de atualizações e consulta
juntas as tarefas de workflow e de validação de atualização. Para cada tarefa de
validação, ele executa apenas o validador:

- `Ok(())` aprova a atualização e o Server a aceita.
- Um `UpdateRejection` a rejeita com `update_validator_rejected`, a mensagem, o
  tipo e os erros de validação. A atualização nunca é aceita e seu handler nunca
  é executado. O Server registra a rejeição apenas como um evento de auditoria
  `UpdateRejected`.
- Um validador que adiciona um comando de workflow é recusado com
  `UpdateValidatorCommandRefused`, e um panic ou uma falha de replay informa
  `update_validation_worker_failed`.

No cliente, `Error::update_validator_rejection()` retorna a mensagem, os erros de
validação e os IDs da rejeição, e `Error::is_update_validation_failed()` cobre
timeouts e falhas do worker. Uma atualização com falha comum não corresponde a
nenhum dos dois. Validadores nunca são executados durante o replay. Os interceptadores
do worker envolvem as tarefas de validação de atualização por meio de
`execute_update_validation_task`; eles veem a decisão do validador, mas não podem
alterá-la.

## Envelope de payload {#payload-envelope}

Entradas de workflow, sinais, atividades, consultas e resultados usam o
contrato publicado `PayloadEnvelope`: um `codec` e um `blob` codificado. O
caminho padrão `avro` do SDK usa sua dependência declarada `apache-avro` e o
schema Value fixo e versionado da plataforma; não implemente o blob manualmente
nem substitua o envelope por um registro específico da implementação.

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

`start_workflow` e `start_workflow_with_options` aplicam esse envelope
automaticamente à entrada serializável. Use os auxiliares públicos somente
quando um programa precisar trocar um envelope diretamente.

Quando o tipo Serde solicitado é um mapa como `BTreeMap` ou `HashMap`, o Rust pode decodificar um array PHP vazio (`[]`) como um mapa vazio, inclusive em campos aninhados. A decodificação de uma lista com elementos como mapa continua falhando. O Rust codifica um mapa vazio como mapa Avro, e a decodificação em `serde_json::Value` mantém a distinção entre `[]` e `{}`.

### Limites de decodificação {#avro-decode-limits}

Desde a 6.5.0, o decodificador binário de Avro aplica os limites que todos os SDKs do Durable Workflow compartilham. Um payload decodifica no máximo 1.048.576 valores, contando uma vez cada valor e cada chave de mapa; se passar disso, é recusado com `avro_value_limit_exceeded`. Um bloco de array ou de mapa que declara mais itens do que os bytes restantes no payload é recusado com `avro_block_count_exceeds_input` antes de qualquer alocação, e o aninhamento continua limitado a 1.024 níveis. Toda recusa é um `Error::Codec` cuja mensagem começa pelo seu código. `AvroDecodeLimits::new().with_max_values(n).with_max_depth(d)` monta os limites, e `set_avro_decode_limits(...)` os define para todo o processo antes de qualquer cliente ou worker executar. `with_max_depth` só pode reduzir o limite de aninhamento, por exemplo para 64, e um limite menor também recusa payloads já registrados em históricos de workflow.

## Heartbeats de atividade {#activity-heartbeats}

Para atividades remotas, `ActivityContext::heartbeat(...).await` retorna `Result<ActivityHeartbeatResponse>`. Propague erros e inspecione `should_stop()` em uma resposta bem-sucedida. Falhas de requisições diretas incluem `Error::Transport` e recusas HTTP tipadas como `Error::ActivityTaskRejected`. Uma reivindicação com supervisão cooperativa pode retornar `Error::ActivityExecutionAbandoned` quando heartbeats ou verificações de posse falham. Pare o trabalho externo ao perder autoridade. Não suponha que um callback sempre alcance o código de limpeza da aplicação.

A primeira janela de heartbeat começa na reivindicação pelo runtime, antes da entrega da tarefa. Um heartbeat registrado usa seu horário no runtime, não a recepção pelo chamador. Escolha uma cadência com bastante margem dentro do tempo limite configurado, limite cada etapa de trabalho ou E/S e reserve tempo para pausas, latência e eventuais novas tentativas de transporte. Siga as [orientações de cadência](../features/heartbeats.md#heartbeat-cadence-and-receipts). Não há promessa de agendamento automático de heartbeats de progresso ou agrupamento.

No cancelamento, libere recursos locais do processo quando a execução ainda permitir e retorne prontamente. O estado durável rejeita uma conclusão tardia e não permite transformar uma execução cancelada ou terminada em sucesso. Workers gerenciados continuam fazendo polling após essa recusa definitiva e depois de reiniciar.

### Retomar após um heartbeat confirmado {#resume-activity-checkpoint}

Quando o worker e o servidor oferecem a versão 1 da retomada por heartbeat, um heartbeat com dados da aplicação pode gravar um checkpoint para a execução lógica da atividade. No início de uma nova tentativa, use `ctx.last_heartbeat_checkpoint()` para ler o snapshot fixo e o horário original de confirmação. Uma tentativa compatível sem dados gravados retorna `Ok(None)`. Um contexto incompatível informa `ActivityHeartbeatResumeUnavailable`.

Se a confirmação do heartbeat se perder, retome a partir do estado que o servidor gravou. A política de novas tentativas e os prazos continuam valendo. Use chaves de idempotência estáveis e confira o comprovante do provedor antes de repetir uma operação externa. A operação externa tem seu próprio commit. [Novas tentativas de atividades e idempotência](../constraints/execution-guarantees.md#activity-execution-is-at-least-once). [Exemplo de checkpoint do SDK](https://github.com/durable-workflow/sdk-rust/blob/4.25.0/README.md#acknowledged-activity-checkpoints).

Quando uma operação externa exige posse exclusiva, faça o provedor rejeitar tokens de fencing obsoletos.

Para imagens do servidor, autenticação e topologia de produção, continue com o
[guia de configuração do servidor](/docs/polyglot/server).
