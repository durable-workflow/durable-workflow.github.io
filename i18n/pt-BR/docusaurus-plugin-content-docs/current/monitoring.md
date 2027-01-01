---
sidebar_position: 12
tags:
  - observability
  - operations
  - Waterline
keywords:
  - Waterline
  - monitoramento de workflows
  - histórico durável
  - telemetria do runtime
  - estado de reparo
---

# Monitoramento {#monitoring}

O [Waterline](#built-in-waterline) é a página web do Server para o estado dos
workflows. Ele faz parte do Server, e você o ativa com
`DW_WATERLINE_ENABLED=true`. A [CLI](./polyglot/cli.mdx) e a
[API do Server](./polyglot/server-api-reference.md) mostram os mesmos fatos, com
ou sem o Waterline ativado.

O Durable Workflow tem dois planos de observabilidade:

| Plano | Fonte de verdade | Perguntas típicas |
| --- | --- | --- |
| Estado durável | A API do Server e o Waterline, além da exportação de histórico | O workflow iniciou? Qual execução é a atual? Qual sinal, atualização, temporizador, atividade, nova tentativa ou falha foi confirmado? Qual ação operacional é segura agora? |
| Telemetria de workers/runtime | Logs de workers de fila, registradores de métricas dos SDKs, endpoints Prometheus/OpenMetrics e rastreamentos da aplicação | Os workers consultam tarefas? Quanto tempo as tarefas levam? Há um exportador configurado? As métricas personalizadas da aplicação saíram do processo do worker? |

O Waterline intencionalmente não substitui métricas de workers. Se uma
métrica personalizada foi registrada no código de atividade ou worker,
colete-a no endpoint de telemetria do worker. Use o Waterline para
correlacionar esse sinal do runtime com o histórico durável e o estado atual da execução.

A configuração de workers e clientes também permanece separada da interface
de operação. Use a [referência da API do SDK Go](https://pkg.go.dev/go.durable-workflow.com/sdk),
a [referência gerada da API do SDK PHP](https://php.durable-workflow.com/api/),
a [referência da API do SDK Python](https://python.durable-workflow.com/),
a [referência da API do SDK Rust](https://rust.durable-workflow.com/) ou
a [referência da API do SDK TypeScript](https://typescript.durable-workflow.com/) junto
dos guias de linguagem ao conectar clientes de aplicação e workers ao
runtime responsável pelo namespace.

Quando a telemetria dos workers mostrar reservas repetidas, disputas com
conclusões tardias ou leases paradas, leia
[Garantias de execução e idempotência](./constraints/execution-guarantees.md)
junto deste guia. Esse contrato separa a incerteza do transporte pelo menos
uma vez de resultados duráveis duplicados, evitando conclusões operacionais
erradas a partir de evidências que parecem duplicadas.

O SDK Go informa os mesmos instrumentos compartilhados de cliente e worker a um `metrics.Recorder`, e seu módulo separado `otel` os adapta a um meter do OpenTelemetry. Veja [Métricas e logs em Go](https://go.durable-workflow.com/sdk/metrics/#Recorder).

O SDK de Rust oferece recorders de métricas intercambiáveis e o adaptador opcional `metrics-prometheus`. O padrão é no-op; a aplicação controla endpoint scrape e ciclo do exporter. Veja a [configuração Rust e o exemplo publicado](https://rust.durable-workflow.com/durable_workflow/guide/observing/index.html#metrics) para nomes, tags limitados e limites de observação.

## Rastreamento com OpenTelemetry {#opentelemetry-tracing}

Conecte requisições da aplicação, tarefas de workflow e tentativas de atividade entre processos com o rastreamento opcional do OpenTelemetry. Escolha a configuração do runtime que gerencia suas execuções.

### Configurar o rastreamento {#set-up-tracing}

Configure o provedor, a amostragem, os propagadores e a exportação limitada antes de ativar a telemetria do SDK. Consulte o [guia de rastreamento Go](https://go.durable-workflow.com/sdk/otel/), o [guia PHP](https://php.durable-workflow.com/operate/tracing/), o [guia Python](https://python.durable-workflow.com/telemetry/) ou a [API Rust](https://rust.durable-workflow.com/durable_workflow/telemetry/) em inglês.

| Runtime | Limite de propagação |
| --- | --- |
| Server | Com [`DW_OBSERVABILITY_CONTEXT_ENABLED=true`](./polyglot/server-config-reference.md#native-server-3x), o Server aceita o `traceparent` W3C de quem chama no início, sinal, atualização e cancelamento do workflow, e o entrega nos polls de workflow e de atividade que o solicitam. Ele anuncia `observability_context` nas capacidades de worker de `GET /api/cluster/info`. Ele não guarda `tracestate` nem baggage e não anuncia a capacidade quando a autenticação está desativada. |
| SDK Go | Spans opcionais de tarefa e tentativa pelo interceptor de rastreamento do módulo `otel`. O cliente encaminha um trace parent W3C fornecido explicitamente (`tracecontext.WithTraceParent`), os logs de atividades e workflows levam os IDs de trace da execução, e o hook experimental `worker.Config.StartWorkflowTrace` passa o contexto de trace de cada reserva de workflow ao tracer da aplicação. |
| SDKs PHP, Python e Rust | Spans opcionais de tarefa/tentativa e correlação de logs com escopo. A propagação durável exige a capacidade exata anunciada pelo servidor. Capacidade ausente ou malformada gera traces de tarefa independentes. |

IDs de trace, run, atividade, tentativa e requisição permanecem distintos. Baggage usa lista permitida, vazia por padrão; links não contêm baggage. Provedores e exportadores pertencem à aplicação. Encerramento abrupto pode perder telemetria; replay não garante exportação exatamente uma vez. Use o histórico durável para resultados de negócio.

## Visualizações do Waterline {#waterline-views}

### Visão do painel {#dashboard-view}

![Painel do Waterline](https://raw.githubusercontent.com/durable-workflow/waterline/refs/heads/main/docs/screenshots/dashboard.png)

O painel mostra totais em execução, contadores de execuções recentes e
métricas de toda a frota para identificar rapidamente se o trabalho está
fluindo, parando ou falhando.

### Visão do workflow {#workflow-view}

![Detalhes de workflow no Waterline](https://raw.githubusercontent.com/durable-workflow/waterline/refs/heads/main/docs/screenshots/workflow-detail.png)

A visão de detalhes do workflow mostra a linha do tempo durável de uma
execução: atividades, sinais, temporizadores e workflows filhos na ordem
em que ocorreram, cada um com entradas, saídas e informações de tempo.

## Execuções travadas {#stuck-runs}

Toda execução aberta tem um `liveness_state` que diz pelo que ela espera e uma frase em `liveness_reason`. Ambos aparecem no detalhe da execução, nas linhas das listas e nas exportações de histórico.

| Estado | Significado |
| --- | --- |
| `workflow_task_ready`, `activity_task_ready`, `timer_task_ready` | Uma tarefa está pronta para um worker. |
| `workflow_task_leased`, `activity_task_leased`, `timer_task_leased` | Um worker está com a tarefa. |
| `workflow_task_claim_failed`, `activity_task_claim_failed`, `timer_task_claim_failed` | O Server [não conseguiu entregar a tarefa a um worker](#hand-out-failed). |
| `workflow_task_waiting_for_compatible_worker`, `activity_task_waiting_for_compatible_worker`, `timer_task_waiting_for_compatible_worker` | Nenhum worker registrado é compatível com a execução. |
| `timer_scheduled` | Aguardando um timer. |
| `waiting_for_signal`, `waiting_for_condition`, `waiting_for_child` | Aguardando um sinal, uma mudança de condição ou um workflow filho. |
| `waiting_for_unknown` | Não há nada aberto que o Server conheça, por exemplo, porque um workflow TypeScript espera por uma promise própria. Um sinal ou uma atualização faz a execução continuar. |
| `activity_running_without_task` | Uma atividade está em execução sem tarefa aberta. O reparo aguarda para que o trabalho não rode duas vezes. |
| `workflow_replay_blocked` | O código do workflow não serve para a execução: ele [não consegue reproduzir o histórico](./features/versioning.md#blocked-run) ou [pede algo inválido](#invalid-step). O Server tenta de novo sozinho. |
| `repair_needed` | A execução não tem um caminho confiável para continuar, por exemplo após um lease expirado, um despacho com falha ou uma tarefa ausente. Inclui tarefas de workflow que os workers continuam falhando. |
| `closed` | A execução está encerrada. |

### Uma tarefa que o Server não consegue entregar {#hand-out-failed}

Se algo que está armazenado para um workflow não puder ser lido, o Server não consegue
entregar a tarefa dele a um worker. Os outros workflows continuam. O Server tenta de novo
sozinho, com no máximo cinco minutos de pausa. `dw workflow:describe <workflow-id>` e o
Waterline dizem o que está errado e quando será a próxima tentativa.

**O que fazer:** se continuar assim, encerre o workflow com
`dw workflow:terminate <workflow-id>`.

Na API do Server, o `task_attention` da execução diz o mesmo, com o `reason`
`task_hand_out_failed`. Execuções cujo código não serve têm ali
`workflow_replay_blocked`, e aquelas cujos workers perdem a tarefa repetidamente,
`workflow_task_lease_lost`. `GET /api/workflows?task_attention=true` lista todas elas.

### Um workflow cujo código pede algo inválido {#invalid-step}

Por exemplo, uma atividade com um limite de tempo de 0, ou um texto em um atributo de busca do tipo
`int`. Nenhuma repetição pode tornar uma etapa assim válida. O workflow não falha: ele fica parado
e diz qual campo está errado e por quê. `dw workflow:describe <workflow-id>` e o Waterline mostram
isso, e na API do Server é a `message` em `task_attention`:

> The run_timeout_seconds of the child workflow "shipping.parcel" must be a whole number of at least 1. It is 0.

**O que fazer:** corrija o código e implante-o. O workflow continua de onde está. O Server tenta de
novo sozinho, com no máximo cinco minutos de pausa. Para tentar na hora, use
`dw workflow:repair <workflow-id>`. As atividades locais que tinham terminado antes da etapa
inválida não rodam de novo.

Você vê o mesmo em mais dois casos:

- **Um worker não consegue ler um valor registrado,** por exemplo um sinal cujo tipo mudou.
- **A mesma tarefa falhou cinco vezes seguidas,** qualquer que seja o erro. Talvez o próprio SDK tenha
  recusado uma etapa inválida, ou um serviço de que o workflow precisa esteja fora do ar.

**Um nome não pode começar nem terminar com um espaço.** Isso vale para tipos de atividade, tipos de
workflow filho, chaves de condição, IDs de mudança como `patched("fix ")`, os nomes de uma operação
de serviço, e o nome e os IDs de um sinal para outro workflow.

### Filtro de problemas de tarefa {#task-problem-filter}

Execuções com problemas em tarefas de workflow têm `task_problem = true`. Filtre as listas por `task_problem` (Task Problem no Waterline). `task_problem_badge.code` diz o tipo:

- `replay_blocked` (Task Failure): o código do workflow não serve para a execução.
- `active` (Task Problem): trabalho da tarefa de workflow está faltando, sendo repetido ou não pode ser entregue agora.
- `history` (Task History): a execução precisou antes de reparo da tarefa de workflow ou de recuperação da reprodução.

### Métricas e saúde {#stuck-run-metrics}

`dw system:operator-metrics` conta as execuções abertas em cada estado de problema. Execuções encerradas não são contadas.

| Campo | Significado |
| --- | --- |
| `operator_metrics.runs.replay_blocked` | Execuções abertas em `workflow_replay_blocked`. |
| `operator_metrics.runs.oldest_replay_blocked_at`, `operator_metrics.runs.max_replay_blocked_age_ms` | Desde quando a execução bloqueada há mais tempo está bloqueada, e há quanto tempo. |
| `operator_metrics.runs.repair_needed`, `operator_metrics.runs.oldest_repair_needed_at`, `operator_metrics.runs.max_repair_needed_age_ms` | O mesmo para `repair_needed`. |

A verificação de saúde consultiva `replay_blocked_runs` (categoria `correctness`) informa `warning` enquanto houver uma execução aberta bloqueada na reprodução.

### Falhas de tarefas de workflow no Server {#server-workflow-task-failures}

O Server informa tarefas de workflow com falha em `GET /api/system/metrics`, em `metrics.dw_workflow_task_consecutive_failures`:

- `max_consecutive_failures`: o maior número de tentativas entre as tarefas de workflow com falha no namespace. A primeira falha conta como um.
- `failed_task_count`: quantas tarefas de workflow falharam.
- `by_workflow_type`: até 20 tipos de workflow, primeiro o maior `max_consecutive_failures`, cada um com seu próprio `max_consecutive_failures` e `failed_task_count`. `suppressed_workflow_type_count` e `suppressed_failed_task_count` cobrem o restante.

Alerte quando `max_consecutive_failures` continuar subindo: uma tarefa de workflow continua falhando nos workers em vez de concluir.

### Reparo {#repair}

- `workflow_replay_blocked`: implante código de workflow capaz de reproduzir o histórico registrado (veja [Versionamento](./features/versioning.md)), ou corrija a [etapa inválida](#invalid-step), e a execução prossegue sozinha. Um reparo tenta na hora.
- `repair_needed`: repare a execução ou deixe o passe de reparo fazer isso (`dw system:repair-pass`). O Server também aceita `POST /api/workflows/{workflowId}/runs/{runId}/repair`.

Veja [Falhas e recuperação](./failures-and-recovery.md) para saber o que o reparo faz.

### Achados de depuração de execuções no Server nativo {#native-run-debug-findings}

Abra a execução afetada no Waterline e localize o último evento registrado na linha do tempo. Inspecione a mesma execução com `dw debug workflow <workflow-id> --run-id <run-id> --output=json`. Selecione o namespace dela na CLI. `execution.liveness_state` identifica esperas normais e `findings` ajuda a diagnosticar problemas de despacho ou recuperação. A saída inclui uma amostra limitada do trabalho pendente.

| `diagnostic_status` | O que verificar |
| --- | --- |
| `waiting` | Veja a espera atual e o próximo evento agendado. Um sinal ou temporizador pode deixar uma execução parada até o gatilho esperado. |
| `pending_work` | Confira as tarefas prontas ou com lease e suas filas. Use os achados para distinguir um problema de worker, de roteamento ou de capacidade. |
| `queue_backlog` | Confira há quanto tempo o trabalho aguarda na fila e a saúde dos workers. O acúmulo por si só não explica por que esta execução está parada. |
| `needs_attention` | Veja o achado e a falha recente antes de tentar um reparo. |
| `running`, `terminal` | Veja na linha do tempo o avanço recente ou o desfecho. |

| Achado | Significado e próxima ação |
| --- | --- |
| `no_active_pollers` | Há trabalho pendente e nenhum poller ativo na fila da execução. Confira o namespace e a fila, depois inicie o worker responsável. |
| `pending_workflow_type_unsupported` | O tipo de workflow pendente está ausente dos registros dos pollers ativos. Confira o nome exato, incluindo maiúsculas e minúsculas, e registre um worker na fila indicada. |
| `pending_activity_queue_without_active_pollers` | A fila própria da atividade está sem pollers ativos. Inicie um worker de atividades nessa fila. |
| `pending_activity_type_unsupported` | Os pollers ativos da fila da atividade anunciam outros tipos. Registre o tipo indicado nessa fila. |
| `eligible_worker_slots_busy` | Todos os workers elegíveis informaram recentemente zero slots livres para essa categoria de tarefa. No Waterline, abra os detalhes completos e veja o diagnóstico da execução. Na CLI, confira a fila, o tipo e a contagem de workers do achado. Revise o trabalho em andamento e acrescente um worker compatível se o acúmulo persistir. |
| `expired_leases` | A fila tem leases vencidos. Confira a saúde dos workers e os leases e falhas das tarefas afetadas antes do reparo. |
| `task_problem` | A execução tem um problema ativo em uma tarefa de workflow. Examine a tarefa pendente e suas falhas recentes. |
| `task_recovery_history` | A recuperação de um problema anterior em uma tarefa de workflow está registrada. Consulte o histórico e confira o estado atual. |
| `repair_attention` | A execução precisa de reparo. Examine o trabalho ausente ou com falha e siga o procedimento de reparo acima. |
| `workflow_replay_blocked` | O código do workflow não consegue reproduzir o histórico, ou pede [algo inválido](#invalid-step). Implante um código que sirva. A execução então prossegue sozinha. |
| `no_compatible_worker` | A tarefa exige um marcador de compatibilidade ausente nos workers ativos da fila. Restaure um worker que anuncie o marcador indicado. |
| `no_update_capable_worker` | Uma tarefa pronta carrega uma atualização aceita, mas nenhum worker ativo do tipo da execução na sua fila pode recebê-la. `update_fleet_reason` diz o que falta: `update_capability_missing` (nenhum anuncia `workflow_updates`), `protected_update_capability_missing` (nenhum aceita argumentos de atualização protegidos) ou `update_not_declared` (nenhum declara o nome da atualização). Inicie um worker que registre o handler da atualização. |
| `workflow_build_draining` | A tarefa exige um build retirado do despacho. Retome o build se ele deve receber trabalho e confirme que um worker compatível consulta a fila. |
| `no_eligible_workflow_worker` | Nenhum worker ativo atende ao build e ao tipo da tarefa. Inicie um worker compatível e confirme o registro e as consultas à fila. |
| `workflow_definition_routing_blocked` | A tarefa pronta está sem uma rota elegível de definição de workflow. Confira os requisitos de roteamento da execução e as definições anunciadas na fila. |

O achado de slots ocupados exige uma medição recente de cada worker elegível. Com medições antigas ou ausentes, a capacidade fica desconhecida. Consulte [Admissão de filas](./polyglot/task-queue-admission.md).

## Implantação e acesso ao Waterline {#waterline-deployment-and-access}

### Integrado ao Server {#built-in-waterline}

O Waterline faz parte do Server e vem desativado por padrão. Ative-o com uma
única configuração:

```dotenv
DW_WATERLINE_ENABLED=true
```

Abra `https://<server>/waterline/` e entre com um token do Server. Defina
`DW_WATERLINE_PATH` para servi-lo em outro caminho absoluto, como
`/ops/waterline`. Toda imagem publicada do Server inclui a interface; ela
acrescenta cerca de 283 KiB ao binário.

- **Login.** Cada pessoa cola um token `viewer`, `operator` ou `admin`, ou
  uma credencial de runtime com um desses papéis. O Server o troca por um
  cookie de sessão `HttpOnly` e nunca armazena o token. Um viewer
  (`DW_VIEWER_TOKEN`) lê todas as páginas e executa consultas de workflow;
  alterações exigem o papel operator ou admin. Credenciais de worker e de
  métricas não podem entrar.
- **Sessões** duram até `DW_WATERLINE_SESSION_TTL_SECONDS` (padrão de 8 horas)
  e terminam após `DW_WATERLINE_SESSION_IDLE_SECONDS` sem uso (padrão de 30
  minutos). Elas ficam no banco de dados do Server, então todos os nós as
  aceitam.
- **Origem.** Sirva o Waterline em uma origem própria, atrás de um proxy que
  termine o TLS e encaminhe o caminho sem alterações. Em
  `http://localhost`, ele funciona sem HTTPS.
- **Somente em inglês.** A interface integrada não tem outros idiomas.
- **Sem hosts externos.** Ela não carrega nada de uma CDN nem de qualquer outro
  host, portanto funciona em uma rede isolada, e não envia telemetria.

A [referência do
Server](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#operator-ui-waterline)
cobre o comportamento completo, incluindo proxies reversos e a API de sessão.

### Banner de ambiente {#waterline-environment-banner}

Dê à produção uma cor própria, para que ninguém a confunda com um sistema de
testes:

```dotenv
DW_WATERLINE_ENV_NAME=production
DW_WATERLINE_ENV_COLOR=red
```

A cor é `blue`, `green`, `orange`, `purple`, `red`, `yellow` ou `neutral`.

### A partir da imagem do Waterline {#from-the-image}

`durableworkflow/waterline` é um contêiner separado, da época em que o Waterline
ainda não fazia parte do Server. Ele recebe correções de segurança até 30 de
junho de 2027. Os dois podem funcionar lado a lado durante a mudança:

1. Defina `DW_WATERLINE_ENABLED=true` no Server.
2. Dê a cada pessoa um token próprio no lugar do `WATERLINE_SERVER_TOKEN`
   compartilhado: `DW_VIEWER_TOKEN` para ver, `DW_OPERATOR_TOKEN` para alterar
   algo. Ninguém entra sem um token.
3. Aponte para o Server o nome de host que as pessoas já conhecem. Não deixe o
   proxy remover `/waterline` do caminho.
4. Pare o contêiner e exclua o banco de dados e as configurações `WATERLINE_*`
   dele.

Estas configurações têm um nome novo. Todas as outras deixaram de existir:

| Imagem | Server |
| --- | --- |
| `WATERLINE_PATH=waterline` | `DW_WATERLINE_PATH=/waterline`, com a barra |
| `WATERLINE_ENV_NAME` | `DW_WATERLINE_ENV_NAME` |
| `WATERLINE_ENV_COLOR` | `DW_WATERLINE_ENV_COLOR`, com um nome da lista acima, não um número como `#dc3545` |
| `WATERLINE_WORKER_STALE_AFTER_SECONDS` | `DW_WORKER_STALE_AFTER_SECONDS` |

As visualizações salvas não são transferidas. O endereço de uma lista agora
contém os filtros, então salve-o nos favoritos. Scripts que leem
`/waterline/api/` usam a [API do
Server](./polyglot/server-api-reference.md#waterline) com um token.

Se a sua aplicação Laravel inclui o pacote Waterline, nada muda para você.

## Ações do plano de controle pelo Waterline {#control-plane-actions-from-waterline}

Operadores podem cancelar, terminar, reparar e arquivar workflows diretamente
na visão de detalhes. Quando uma ação não é válida para o estado atual da
execução, o Server a recusa com `409`.

O Waterline integrado ao Server envia cada comando ao Server com a sessão
autenticada. O papel da sessão decide quais comandos ela oferece, e o Server
verifica cada requisição.

A página [O que o Waterline usa](./polyglot/server-api-reference.md#waterline) lista a rota por
trás de cada página.

## Guias relacionados {#related-guides}

- [Garantias de execução e idempotência](./constraints/execution-guarantees.md)
  explica o contrato de replay, novas tentativas, expiração de leases e
  resultados duráveis que determina as evidências operacionais.
- [Falhas e recuperação](./failures-and-recovery.md) explica esgotamento
  de tentativas, falhas não repetíveis, tempos limite e comportamento de
  reparo por trás dos fatos mostrados no painel.
- [Use o Durable Workflow com um agente de programação](./agent-operating-loop.md) mostra
  os comandos de que um agente precisa para descobrir por que um workflow está travado.
