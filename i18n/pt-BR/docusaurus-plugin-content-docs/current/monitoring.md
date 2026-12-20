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
  - ações disponíveis no waterline
  - evidências apenas diagnósticas
  - estado de reparo
---

# Monitoramento {#monitoring}

O [Waterline](https://github.com/durable-workflow/waterline) é a interface
visual e API de operação do estado dos workflows.

O Waterline existe em três formas:

- **Integrado ao Server.** O Server 3.52.1 e versões posteriores servem o
  Waterline na própria porta quando você define `DW_WATERLINE_ENABLED=true`.
  É assim que se executa o Waterline com um
  [Server auto-hospedado](./polyglot/server.md). Consulte
  [Integrado ao Server](#built-in-waterline).
- **A imagem de serviço** `durableworkflow/waterline` lê o estado pertencente
  a um Server independente por meio do SDK PHP. Ela está **obsoleta** a partir
  do Server 3.52.1 e recebe correções de segurança até 2027-06-30. Migre para
  a interface integrada com o [guia de migração](./waterline-migration.md).
- **O pacote Composer** é executado dentro de uma aplicação Laravel embutida
  existente e lê o estado durável dessa aplicação em processo. O pacote 2.x
  está congelado: continua suportado e recebe correções de segurança, mas não
  ganha novos recursos, e nada é removido para os usuários existentes. Para
  migrar a aplicação e suas execuções para o Server, siga
  [Migre uma aplicação Laravel para o modo de serviço](./laravel-adoption.md).

O pacote embutido e a imagem de serviço expõem a mesma interface do Waterline
e as famílias de rotas de operação `/waterline/api/...`. A interface integrada
ao Server lê, em vez disso, a própria API do Server. Nenhuma das formas
combina estados de runtimes: cada visualização limita-se às execuções
pertencentes ao seu runtime e namespace. Para operar o Server auto-hospedado,
a API nativa, CLI e interfaces operacionais dos SDKs continuam disponíveis
com ou sem o Waterline ativado. Use a
[Referência da API do Server](./polyglot/server-api-reference.md) para essas
rotas nativas e a
[Referência da API do operador Waterline](./waterline-operator-api.md) para
as rotas e os contratos de resposta do pacote.

O Durable Workflow tem dois planos de observabilidade:

| Plano | Fonte de verdade | Perguntas típicas |
| --- | --- | --- |
| Estado durável | Banco de dados e API do runtime responsável pelos workflows, projeções do Waterline e exportação de histórico | O workflow iniciou? Qual execução é a atual? Qual sinal, atualização, temporizador, atividade, nova tentativa ou falha foi confirmado? Qual ação operacional é segura agora? |
| Telemetria de workers/runtime | Logs de workers de fila, registradores de métricas dos SDKs, endpoints Prometheus/OpenMetrics e rastreamentos da aplicação | Os workers consultam tarefas? Quanto tempo as tarefas levam? Há um exportador configurado? As métricas personalizadas da aplicação saíram do processo do worker? |

O Waterline intencionalmente não substitui métricas de workers. Se uma
métrica personalizada foi registrada no código de atividade ou worker,
colete-a no endpoint de telemetria do worker. Use o Waterline para
correlacionar esse sinal do runtime com o histórico durável e o estado atual da execução.

A configuração de workers e clientes também permanece separada da interface
de operação. Use a [referência da API do SDK Go](https://pkg.go.dev/go.durable-workflow.com/sdk),
a [referência gerada da API do SDK PHP](https://php.durable-workflow.com/api/),
a [referência da API do SDK Python](https://python.durable-workflow.com/) ou
a [referência da API do SDK Rust](https://rust.durable-workflow.com/) junto
dos guias de linguagem ao conectar clientes de aplicação e workers ao
runtime responsável pelo namespace.

Quando a telemetria dos workers mostrar reservas repetidas, disputas com
conclusões tardias ou leases paradas, leia
[Garantias de execução e idempotência](./constraints/execution-guarantees.md)
junto deste guia. Esse contrato separa a incerteza do transporte pelo menos
uma vez de resultados duráveis duplicados, evitando conclusões operacionais
erradas a partir de evidências que parecem duplicadas.

O SDK Go informa os mesmos instrumentos compartilhados de cliente e worker a um `metrics.Recorder`, e seu módulo separado `otel` os adapta a um meter do OpenTelemetry. Veja [Métricas e logs em Go](./polyglot/go.md#metrics).

Rust SDK **4.7.0 ou posterior** oferece recorders de métricas intercambiáveis e o adaptador opcional `metrics-prometheus`. O padrão é no-op; a aplicação controla endpoint scrape e ciclo do exporter. Veja a [configuração Rust e o exemplo publicado](./polyglot/rust.md#rust-sdk-metrics) para nomes, tags limitados e limites de observação.

## Rastreamento com OpenTelemetry {#opentelemetry-tracing}

Conecte requisições da aplicação, tarefas de workflow e tentativas de atividade entre processos com o rastreamento opcional do OpenTelemetry. Escolha a configuração do runtime que gerencia suas execuções.

### Aplicações Laravel embutidas existentes {#embedded-tracing}

Para relacionar os logs da aplicação a uma execução de workflow e a uma tentativa
de atividade, configure a [integração opcional de rastreamento no modo embutido (em inglês)](https://github.com/durable-workflow/workflow/blob/main/docs/embedded-tracing.md).
Ela preserva o contexto W3C entre workers de fila, novas tentativas e recuperação,
e usa o provedor OpenTelemetry e os canais de log do Laravel da sua aplicação.
O guia explica como habilitar o rastreamento, adicionar o tap de logs, executar
as migrações do esquema e limitar as exportações. Consulte o diagrama de spans
e a matriz de capacidades de runtimes e SDKs antes da implantação.

Para rastrear as mesmas execuções no Server, migre a aplicação para o modo de serviço com [Migre uma aplicação Laravel para o modo de serviço](./laravel-adoption.md) e siga [Rastreamento no modo serviço](#service-mode-tracing).

### Rastreamento no modo serviço {#service-mode-tracing}

Configure o provedor, a amostragem, os propagadores e a exportação limitada antes de ativar a telemetria do SDK. Consulte os [guia de rastreamento Go](./polyglot/go.md#tracing), o [guia PHP](https://php.durable-workflow.com/operate/tracing/), o [guia Python](https://python.durable-workflow.com/telemetry/) ou a [API Rust](https://rust.durable-workflow.com/durable_workflow/telemetry/) em inglês.

| Runtime | Limite de propagação |
| --- | --- |
| Server | Com [`DW_OBSERVABILITY_CONTEXT_ENABLED=true`](./polyglot/server-config-reference.md#native-server-3x), o Server aceita o `traceparent` W3C de quem chama no início, sinal, atualização e cancelamento do workflow, e o entrega nos polls de workflow e de atividade que o solicitam. Ele anuncia `observability_context` nas capacidades de worker de `GET /api/cluster/info`. Ele não guarda `tracestate` nem baggage e não anuncia a capacidade quando a autenticação está desativada. |
| SDK Go | Spans opcionais de tarefa e tentativa pelo interceptor de rastreamento do módulo `otel` (`v0.4.0`). O cliente encaminha um trace parent W3C fornecido explicitamente (`tracecontext.WithTraceParent`), os logs de atividades e workflows levam os IDs de trace da execução, e o hook experimental `worker.Config.StartWorkflowTrace` passa o contexto de trace de cada reserva de workflow ao tracer da aplicação. |
| SDKs PHP, Python e Rust | Spans opcionais de tarefa/tentativa e correlação de logs com escopo. A propagação durável exige a capacidade exata anunciada pelo servidor. Capacidade ausente ou malformada gera traces de tarefa independentes. |

IDs de trace, run, atividade, tentativa e requisição permanecem distintos. Baggage usa lista permitida, vazia por padrão; links não contêm baggage. Provedores e exportadores pertencem à aplicação. Encerramento abrupto pode perder telemetria; replay não garante exportação exatamente uma vez. Use o histórico durável para resultados de negócio.

## Visualizações do Waterline {#waterline-views}

### Visão do painel {#dashboard-view}

![Painel do Waterline](https://raw.githubusercontent.com/durable-workflow/waterline/refs/heads/main/docs/screenshots/dashboard.png)

O painel mostra totais em execução, contadores de execuções recentes e
métricas de toda a frota para identificar rapidamente se o trabalho está
fluindo, parando ou falhando.

Use os [Limites operacionais do operador](./operator-operating-envelope.md)
quando precisar do contrato de implantação e procedimentos para esses fatos:
quais diagnósticos bloqueiam tráfego, quais são consultivos, como os fatos
de saúde das filas se dividem entre Waterline e telemetria dos workers,
e como verificar reconstrução, exportação e arquivamento.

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
| `workflow_task_claim_failed`, `activity_task_claim_failed`, `timer_task_claim_failed` | Um worker tentou reivindicar a tarefa e foi recusado, por exemplo por uma verificação de capacidades do backend. |
| `workflow_task_waiting_for_compatible_worker`, `activity_task_waiting_for_compatible_worker`, `timer_task_waiting_for_compatible_worker` | Nenhum worker registrado é compatível com a execução. |
| `timer_scheduled` | Aguardando um timer. |
| `waiting_for_signal`, `waiting_for_condition`, `waiting_for_child` | Aguardando um sinal, uma mudança de condição ou um workflow filho. |
| `activity_running_without_task` | Uma atividade está em execução sem tarefa aberta. O reparo aguarda para que o trabalho não rode duas vezes. |
| `workflow_replay_blocked` | A tarefa de workflow não consegue reproduzir o histórico registrado, por exemplo após uma mudança de código incompatível. A execução fica aberta até o código ser corrigido. |
| `repair_needed` | A execução não tem um caminho confiável para continuar, por exemplo após um lease expirado, um despacho com falha ou uma tarefa ausente. Inclui tarefas de workflow no modo serviço que os workers continuam falhando. |
| `closed` | A execução está encerrada. |

### Filtro de problemas de tarefa {#task-problem-filter}

Execuções com problemas em tarefas de workflow têm `task_problem = true`. Filtre as listas por `task_problem` (Task Problem no Waterline). `task_problem_badge.code` diz o tipo:

- `replay_blocked` (Task Failure): a tarefa de workflow não consegue ser reproduzida.
- `active` (Task Problem): trabalho da tarefa de workflow está faltando, sendo repetido ou não pode ser entregue agora.
- `history` (Task History): a execução precisou antes de reparo da tarefa de workflow ou de recuperação da reprodução.

### Métricas e saúde {#stuck-run-metrics}

As métricas de operador embutidas (`operator_metrics` nas estatísticas do Waterline) contam as execuções abertas em cada estado de problema. Execuções encerradas não são contadas.

| Campo | Significado |
| --- | --- |
| `operator_metrics.runs.replay_blocked` | Execuções abertas em `workflow_replay_blocked`. |
| `operator_metrics.runs.oldest_replay_blocked_at`, `operator_metrics.runs.max_replay_blocked_age_ms` | A última atualização da execução bloqueada mais antiga e sua idade. |
| `operator_metrics.runs.repair_needed`, `operator_metrics.runs.oldest_repair_needed_at`, `operator_metrics.runs.max_repair_needed_age_ms` | O mesmo para `repair_needed`. |

A verificação de saúde consultiva `replay_blocked_runs` (categoria `correctness`) informa `warning` enquanto houver uma execução aberta bloqueada na reprodução.

O Server nativo informa `replay_blocked` e a verificação `replay_blocked_runs` a partir da 3.6.0.

A partir do Workflow 2.27, `operator_metrics.namespace_scope_refusals` conta o trabalho que a lista de namespaces permitidos do app recusou nos últimos 15 minutos, por namespace e caminho. `job` conta jobs enfileirados ignorados. `repair`, `timeout` e `schedule_tick` contam candidatos a reparo, prazos vencidos e agendamentos devidos que ficaram mais de dois minutos em um namespace fora da lista. A verificação de saúde consultiva `namespace_scope_refusals` avisa enquanto as recusas continuam chegando e é limpa 15 minutos após a última. As contagens ficam no cache padrão, então use um armazenamento compartilhado (Redis, banco de dados ou Memcached) para que o processo web que serve a saúde veja as contagens dos workers.

### Falhas de tarefas de workflow no Server {#workflow-task-failure-metric}

O Server informa tarefas de workflow com falha em `GET /api/system/metrics`, em `metrics.dw_workflow_task_consecutive_failures`:

- `max_consecutive_failures`: o maior número de tentativas entre as tarefas de workflow com falha no namespace. A primeira falha conta como um.
- `failed_task_count`: quantas tarefas de workflow falharam.
- `by_workflow_type`: até 20 tipos de workflow, primeiro o maior `max_consecutive_failures`, cada um com seu próprio `max_consecutive_failures` e `failed_task_count`. `suppressed_workflow_type_count` e `suppressed_failed_task_count` cobrem o restante.

Alerte quando `max_consecutive_failures` continuar subindo: uma tarefa de workflow continua falhando nos workers em vez de concluir.

### Reparo {#repair-stuck-runs}

- `workflow_replay_blocked`: implante código de workflow capaz de reproduzir o histórico registrado (veja [Versionamento](./features/versioning.md)) e depois repare a execução.
- `repair_needed`: repare a execução ou deixe o passe de reparo fazer isso (`workflow:v2:repair-pass` embutido, `dw system:repair-pass` no Server). O Server também aceita `POST /api/workflows/{workflowId}/runs/{runId}/repair`.

Veja [Falhas e recuperação](./failures-and-recovery.md) para saber o que o reparo faz.

### Achados de depuração de execuções no Server nativo {#native-run-debug-findings}

Abra a execução afetada no Waterline e localize o último evento registrado na linha do tempo. Inspecione a mesma execução com `dw debug workflow <workflow-id> --run-id <run-id> --output=json`. Selecione o namespace dela na CLI. `execution.liveness_state` identifica esperas normais e `findings` ajuda a diagnosticar problemas de despacho ou recuperação. A saída inclui uma amostra limitada do trabalho pendente.

Consulte primeiro `diagnostic_status`. Em `waiting`, veja a espera atual e o próximo evento agendado para identificar um sinal ou temporizador aguardado. Em `pending_work`, confira tarefas prontas ou com lease e suas filas. Em `queue_backlog`, confira há quanto tempo o trabalho aguarda e a saúde dos workers. Em `needs_attention`, veja o achado e as falhas recentes antes de reparar. Em `running` ou `terminal`, a linha do tempo mostra o último avanço ou o desfecho.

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
| `workflow_replay_blocked` | Uma tarefa de workflow não consegue reproduzir o histórico. Restaure código compatível e repare a execução selecionada. |
| `no_compatible_worker` | A tarefa exige um marcador de compatibilidade ausente nos workers ativos da fila. Restaure um worker que anuncie o marcador indicado. |
| `no_update_capable_worker` | Uma tarefa pronta carrega uma atualização aceita, mas nenhum worker ativo do tipo da execução na sua fila pode recebê-la. `update_fleet_reason` diz o que falta: `update_capability_missing` (nenhum anuncia `workflow_updates`), `protected_update_capability_missing` (nenhum aceita argumentos de atualização protegidos) ou `update_not_declared` (nenhum declara o nome da atualização). Inicie um worker que registre o handler da atualização. Server 3.71.0 e posteriores informam. |
| `workflow_build_draining` | A tarefa exige um build retirado do despacho. Retome o build se ele deve receber trabalho e confirme que um worker compatível consulta a fila. |
| `no_eligible_workflow_worker` | Nenhum worker ativo atende ao build e ao tipo da tarefa. Inicie um worker compatível e confirme o registro e as consultas à fila. |
| `workflow_definition_routing_blocked` | A tarefa pronta está sem uma rota elegível de definição de workflow. Confira os requisitos de roteamento da execução e as definições anunciadas na fila. |

O achado exige uma medição recente de cada worker elegível. Com medições antigas ou ausentes, a capacidade fica desconhecida. No PHP Server 2.x, use `dw task-queue:describe <queue> --json` para localizar a admissão `throttled` e o limite atingido de leases ou despachos. O Server nativo 3.x usa a concorrência dos workers para essas tarefas. [Admissão de filas](./polyglot/task-queue-admission.md)

## Implantação e acesso ao Waterline {#waterline-deployment-and-access}

### Integrado ao Server {#built-in-waterline}

O Server 3.52.1 e versões posteriores incluem o Waterline. Ele vem desativado
por padrão. Ative-o com uma única configuração no Server:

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
  termine o TLS e encaminhe o caminho sem alterações. Mantenha
  `DW_WATERLINE_COOKIE_SECURE=true`, a menos que os navegadores o acessem por
  HTTP simples em uma máquina de desenvolvimento.
- **Somente em inglês.** A interface integrada não tem outros idiomas.
- **Sem hosts externos.** Ela não carrega nada de uma CDN nem de qualquer outro
  host, portanto funciona em uma rede isolada, e não envia telemetria.

A [referência do Server](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#operator-ui-waterline)
cobre o comportamento completo, incluindo proxies reversos e a API de sessão.
Para sair da imagem de serviço, siga
[Como migrar para o Waterline integrado ao Server](./waterline-migration.md).

### Aplicações Laravel embutidas existentes {#embedded-laravel}

Uma aplicação que executa a biblioteca de workflow embutida instala o pacote
Composer congelado do Waterline ao lado dela e executa suas migrações. Depois
que a aplicação [migrar para o modo de serviço](./laravel-adoption.md), use o
[Waterline integrado ao Server](#built-in-waterline). Consulte
[durable-workflow/waterline](https://github.com/durable-workflow/waterline)
para o guia completo de instalação e configuração.

O modo embutido usa a conexão de banco de dados, middleware de rotas,
gate de autenticação e pacote Workflow da aplicação hospedeira. Continue
operando aplicação Laravel, workers de fila, agendador, migrações e assets
do Waterline como um único limite de implantação. A
[Referência da API do operador Waterline](./waterline-operator-api.md#installation)
inclui o comando Composer atual e a etapa de publicação de assets.

### Permissões de operadores no modo integrado {#embedded-waterline-operator-permissions}

Estes controles opcionais exigem **Waterline 2.13.0**. Preserve o gate de visualização `viewWaterline`: gates de ações não concedem acesso de leitura. Por padrão, quem pode visualizar o Waterline integrado pode executar suas ações de operador; as novas opções são explícitas e preservam esse comportamento quando não configuradas. Confira `composer.lock`: este mínimo do recurso não atualiza a combinação de instalação selecionada separadamente; seus comandos ainda podem fixar um pacote anterior sem estes controles.

Para bloquear gravações de operador para todos, defina `'read_only' => true` em `config/waterline.php` ou mapeie `WATERLINE_READ_ONLY=true` pela configuração do host antes de reconstruir o cache. Visualização, exportações de histórico, consultas e visualizações/preferências pessoais mantêm a autorização existente. Isso não interrompe os workers do host nem altera permissões diretas do SDK/Server.

Para separar permissões por usuário, defina gates Laravel em um service provider e mapeie cada grupo de ações que deseja restringir. Os nomes de permissões abaixo pertencem à política do seu aplicativo:

```php
use Illuminate\Support\Facades\Gate;

Gate::define('waterline-messages', fn ($user) => $user->can('support-workflows'));
Gate::define('waterline-operations', fn ($user) => $user->can('operate-workflows'));
```

Incorpore esta configuração a `config/waterline.php`:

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

`messages` abrange sinais e atualizações; `schedules` abrange pausa, retomada, disparo, backfill e exclusão. Cada gate recebe o usuário atual do host e, opcionalmente, a requisição HTTP como segundo argumento. Um mapeamento nulo ou omitido preserva o acesso padrão. Um gate configurado deve existir e autorizar o usuário; configurações inválidas recusam a ação. As regras normais para convidados e `Gate::before` se aplicam, mas o modo global somente leitura prevalece até sobre exceções de administrador. Nenhum gate ignora restrições de namespace ou runtime.

Implante a configuração resolvida do host e reconstrua o cache com `php artisan config:cache`; mudar apenas o ambiente não atualiza configurações em cache ou literais. Instale o pacote qualificado e publique os assets correspondentes pelas [etapas normais de instalação](./waterline-operator-api.md#installation). Gravações negadas retornam HTTP 403 com `reason=waterline_action_forbidden` ou `reason=waterline_read_only` e uma `capability`. A interface oculta controles de execução indisponíveis e explica ações/controles de agendamento desabilitados; o backend também protege URLs de mutação legadas e de execução exata.

São **controles de usuários do host integrado**. O modo serviço mantém `WATERLINE_ACCESS_MODE=read_only` e permissões do token upstream em vez de gates Laravel do host.

### Serviço Waterline {#waterline-service}

:::warning Obsoleta

A imagem de serviço `durableworkflow/waterline` está obsoleta a partir do Server
3.52.1. Ela recebe correções de segurança até 2027-06-30 e fica sem suporte
depois disso. Use o [Waterline integrado ao Server](#built-in-waterline) e
siga o [guia de migração](./waterline-migration.md), que mapeia cada
configuração `WATERLINE_*`. O pacote Composer embutido não está obsoleto.

:::

A imagem publicada contém seu próprio runtime PHP e Laravel. Ela não exige
PHP, Composer nem o pacote Workflow no host do contêiner, e nunca se conecta
ao banco de dados do servidor independente.

Este exemplo vincula o Waterline ao loopback na porta `8080` do host,
persiste o estado da própria interface em um volume nomeado e o conecta
a um namespace do servidor:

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

Use a imagem 2.16.0 ou posterior. A imagem 2.14.0, e a imagem 2.15.0 que foi publicada no Docker Hub mas nunca anunciada, trazem o Symfony 7.4.21, afetado pelas CVE-2026-118514 e CVE-2026-118516. Um Waterline embutido usa os pacotes Symfony da sua aplicação, então atualize-os lá.

Abra `/waterline` pela URL representada por `APP_URL`. A imagem escuta na
porta `8080` do contêiner; defina `PORT` somente quando mudar essa porta
interna deliberadamente. `WATERLINE_PATH` altera o prefixo padrão de URL
`waterline`. O repositório também publica uma
[definição de serviço Docker Compose](https://github.com/durable-workflow/waterline/blob/main/deploy/docker-compose.service.yml)
com o mesmo limite de conexão.

O modo de serviço tem duas camadas independentes de autenticação:

1. `WATERLINE_SERVER_TOKEN` é a credencial bearer usada pelo Waterline
   quando o SDK PHP chama `WATERLINE_SERVER_ENDPOINT`. Observar workflows,
   workers, filas e agendamentos exige uma função de operador no servidor;
   saúde e métricas de operação do servidor podem exigir função de administrador.
2. O acesso pelo navegador e pela API do Waterline é o limite de entrada
   da implantação. A imagem autossuficiente não tem o diretório de usuários
   de uma aplicação Laravel hospedeira. Assim,
   `WATERLINE_ALLOW_UNAUTHENTICATED=true` só deve ser usado atrás de um proxy
   reverso com autenticação ou em uma interface privada, como o vínculo
   loopback acima. Mantenha `false` até que esse limite externo de autenticação exista.

Defina `WATERLINE_NAMESPACE` com o namespace que os operadores pretendem
inspecionar. O Waterline o envia em cada requisição do SDK.
`WATERLINE_ACCESS_MODE=read_only` é o padrão e bloqueia ações de mutação
no Waterline; use `operator` somente com um token do servidor autorizado
para os comandos necessários.

O volume `/data` mantém visualizações salvas, preferências de exibição e
estado do runtime Laravel pertencentes ao Waterline. Com os padrões,
contém um banco SQLite em arquivo em `/data/waterline.sqlite`. Ele nunca
contém o histórico de workflows do servidor. Use `DATABASE_URL` ou as
configurações comuns `DB_*` quando o estado do próprio Waterline precisar
ficar em MySQL ou PostgreSQL.

#### Saúde e métricas {#health-and-metrics}

Use estas verificações para perguntas distintas:

| Interface | O que comprova |
| --- | --- |
| `GET /up` | O processo HTTP do Waterline iniciou e responde a requisições. A verificação de saúde Docker da imagem usa essa rota. |
| `GET /waterline/api/v2/health` | O Waterline consegue reunir evidências de saúde do servidor, registro de workers e filas de tarefas, limitadas ao namespace, pelo SDK PHP. |
| `GET /waterline/api/stats` | Totais do painel e o resumo operacional baseado no servidor usado pelo Waterline. |
| `GET /api/system/health` e `GET /api/system/operator-metrics` no servidor | Os contratos nativos de saúde e operação do servidor, independentes do Waterline. |

Trate `/waterline/api/stats` como JSON operacional, não como endpoint de
coleta Prometheus. Métricas dos SDKs de workers, logs, rastreamentos e
telemetria personalizada da aplicação continuam vindo dos processos de
worker. Um `/up` saudável com resposta indisponível de saúde ou estatísticas
do Waterline indica o limite de conexão ao servidor, autorização, namespace
ou capacidade do SDK, e não uma falha no processo do Waterline.

#### Visibilidade de workflows e ações do operador {#workflow-visibility-and-operator-actions}

No modo de serviço, listagens, detalhes da execução selecionada, exportação
de histórico, agendamentos, status de workers, evidências de filas, sinais,
atualizações, consultas, reparo, cancelamento, término forçado e arquivamento
são projetados do servidor independente configurado por meio do SDK PHP.
Os formatos de rotas do Waterline continuam sendo os documentados na
[Referência da API do operador Waterline](./waterline-operator-api.md);
os contratos subjacentes do servidor continuam documentados na
[Referência da API do Server](./polyglot/server-api-reference.md).

O Waterline só mostra o namespace configurado e as execuções pertencentes
ao servidor conectado. Execuções embutidas continuam visíveis na implantação
embutida do Waterline, e execuções gerenciadas pelo servidor permanecem
visíveis na implantação de serviço ou nas interfaces nativas do servidor.
Mudar o backend do Waterline não migra nem combina execuções.

#### Limites do diagnóstico de problemas {#troubleshooting-boundaries}

| Sintoma | Limite a verificar |
| --- | --- |
| O contêiner encerra antes de servir `/up` | Verifique `WATERLINE_SERVER_ENDPOINT` obrigatório, `/data` gravável, `PORT` válido, configurações do banco e logs limitados das migrações de inicialização. |
| O Waterline retorna `401` ou `403` em uma visualização baseada no servidor | Verifique `WATERLINE_SERVER_TOKEN` e sua função no servidor. Uma recusa na entrada do Waterline é um problema separado de proxy ou `WATERLINE_ALLOW_UNAUTHENTICATED`. |
| Uma rota de mutação retorna `waterline_read_only` | Mantenha a implantação somente leitura ou defina explicitamente `WATERLINE_ACCESS_MODE=operator`; o token do servidor ainda precisa autorizar o comando. |
| Os workflows esperados não aparecem | Confirme `WATERLINE_NAMESPACE`, o endpoint do servidor e qual runtime aceitou o início. O Waterline não busca em outros namespaces ou runtimes embutidos. |
| `/up` passa, mas saúde, estatísticas ou uma visualização informa capacidade indisponível | Verifique diretamente o endpoint do servidor pela API ou CLI; depois confira as funções do token e se a combinação publicada Waterline/SDK PHP expõe o método necessário. |
| Uma rota de catálogo de serviços informa `backend_capability_unavailable` | O modo de serviço não replica o catálogo de serviços entre namespaces do Waterline embutido. Use os endpoints e a API nativos de serviços do servidor conectado para essa capacidade. |
| Uma métrica personalizada não aparece no Waterline | Inspecione o exportador de métricas do worker. O Waterline informa fatos duráveis de operação, não métricas arbitrárias de processo. |

### Banner de ambiente {#waterline-environment-banner}

Identifique abas de produção e de outros ambientes com o banner do Waterline. O Waterline integrado ao Server lê `DW_WATERLINE_ENV_NAME` e `DW_WATERLINE_ENV_COLOR`, e a cor é um nome: `blue`, `green`, `orange`, `purple`, `red`, `yellow` ou `neutral`. O [guia de migração](./waterline-migration.md#environment-badge-colors) converte os valores hexadecimais abaixo nesses nomes.

Estas variáveis funcionam no Laravel incorporado e na imagem de serviço independente:

```dotenv
WATERLINE_ENV_NAME=production
WATERLINE_ENV_COLOR="#dc3545"
```

`WATERLINE_ENV_COLOR` seleciona uma paleta fixa compatível com CSP:

| Valor aceito | Cor do banner |
| --- | --- |
| `#0d6efd` ou `#2563eb` | Azul |
| `#198754` ou `#28a745` | Verde |
| `#6f42c1` ou `#7746ec` | Roxo |
| `#dc3545` | Vermelho |
| `#fd7e14` | Laranja |
| `#ffc107` | Amarelo |

Os demais valores aparecem em cinza neutro, inclusive cores hex válidas como `#ff0000`. Use um valor listado para obter a cor pretendida.

No Laravel incorporado, os valores resolvidos de `env_name` e `env_color` em `config/waterline.php` são a fonte efetiva. A configuração publicada pode substituir os valores baseados no ambiente. Depois de alterá-los, reconstrua o cache de configuração da aplicação pelo processo normal de deploy:

```bash
php artisan config:cache
```

Se o banner diferir de `.env`, inspecione a configuração resolvida do Waterline. O cache continua valendo até ser reconstruído. No modo serviço independente, atualize o ambiente do deploy do Waterline e recrie ou faça novo deploy do contêiner para carregar os valores. São configurações visuais do Waterline; aplique-as ao serviço Waterline descrito acima.

## API de listagem e detalhes {#list-and-detail-api}

As listagens do Waterline (`/waterline/api/flows/{bucket}`) e o endpoint de
detalhes da execução selecionada (`/waterline/api/flows/{id}`) retornam
contratos JSON tipados que seus próprios painéis ou scripts podem consumir
diretamente. A [Referência da API do operador Waterline](./waterline-operator-api.md)
documenta endpoints, famílias de campos dos detalhes da execução selecionada,
exportação de histórico, ações disponíveis, agendamentos, visualizações salvas,
preferências e o contrato de ações do operador.

### Contrato de ações disponíveis {#actionability-contract}

O Waterline anota linhas de listagem, respostas de detalhes da execução
selecionada e exportações de histórico com um contrato versionado de ações
disponíveis. Consumidores devem tratar
`actionability_contract.schema = waterline.actionability` e
`actionability_contract.version = 1` como o identificador do contrato dos campos abaixo.

O `actionability` no nível da execução informa se a execução selecionada pode ser reparada:

| Campo | Significado |
| --- | --- |
| `repair_state` | Um de `repairable`, `blocked`, `not_needed` ou `unknown`. |
| `repairable` | Atalho booleano para `repair_state = repairable`. |
| `blocked_reason` | Código estável do motivo quando `repair_state = blocked`. |
| `status_bucket` | Categoria do Waterline que definiu a decisão no nível da execução. |
| `closed_reason` | Motivo durável de encerramento quando a execução está fechada. |
| `task_problem` | Se o Waterline identificou um problema de tarefa na execução. |
| `diagnostic_only_evidence` | Verdadeiro quando ao menos uma linha de evidência filha é informativa, mas não é uma fonte para retomada. |

Linhas de evidência em `activities`, `waits`, `timers`, `exceptions`, `logs`
e entradas da linha do tempo/exportação também podem incluir seu próprio
bloco `actionability`:

| Campo | Significado |
| --- | --- |
| `state` | `actionable` quando a linha é uma fonte válida de reparo; caso contrário, `diagnostic_only`. |
| `repair_source` | Verdadeiro somente para linhas sustentadas por uma fonte normativa reparável. |
| `diagnostic_only` | Verdadeiro quando a linha não pode ser usada como fonte para retomada. |
| `history_authority` | Fonte normativa, como `typed_history`, `mutable_open_fallback`, `failure_row_fallback` ou `unsupported_terminal_without_history`. |
| `history_unsupported_reason` | Código estável do motivo de ausência de suporte ao histórico alternativo. |

A automação deve condicionar as opções de reparo, retomada e replay a
`actionability.repair_state`, `actionability.repairable` e ao
`actionability.repair_source` de cada linha. Uma linha com
`diagnostic_only = true` nunca é uma fonte durável para retomada, mesmo com
metadados úteis de falha ou alternativa. Linhas com
`history_authority = unsupported_terminal_without_history` são apenas
evidências diagnósticas: explicam o bloqueio, mas não comprovam histórico
tipado suficiente para reconstruir o progresso com segurança.

## Ações do plano de controle pelo Waterline {#control-plane-actions-from-waterline}

Operadores podem cancelar, terminar, reparar e arquivar workflows diretamente
na visão de detalhes. Cada ação corresponde a um `POST` no mesmo ID de
execução e retorna `200` com o estado resultante ou `409` quando a ação
não é válida para o estado atual da execução.

O Waterline integrado ao Server envia cada comando ao Server com a sessão
autenticada. O papel da sessão decide quais comandos ela oferece, e o Server
verifica cada requisição.

Na imagem de serviço, o Waterline encaminha os comandos suportados pelo SDK PHP.
Mutações exigem tanto `WATERLINE_ACCESS_MODE=operator` quanto uma credencial
do servidor autorizada para o comando. Operadores sempre podem usar diretamente
a API do servidor ou CLI quando o Waterline não estiver implantado.

Clientes não configuram uma credencial
Waterline-Server para a interface gerenciada.

## Guias relacionados {#related-guides}

- [Como migrar para o Waterline integrado ao Server](./waterline-migration.md)
  substitui a imagem de serviço obsoleta.
- [Garantias de execução e idempotência](./constraints/execution-guarantees.md)
  explica o contrato de replay, novas tentativas, expiração de leases e
  resultados duráveis que determina as evidências operacionais.
- [Limites operacionais do operador](./operator-operating-envelope.md)
  reúne saúde, estado de filas, reconstrução, exportação, arquivamento e
  expectativas de topologia em um único contrato operacional.
- [Falhas e recuperação](./failures-and-recovery.md) explica esgotamento
  de tentativas, falhas não repetíveis, tempos limite e comportamento de
  reparo por trás dos fatos mostrados no painel.
- [Desenvolvimento assistido por IA](./ai-assisted-development.md)
  identifica os contratos Server, Waterline, CLI e legíveis por LLM que os
  agentes devem usar para diagnosticar estado de workflows.
