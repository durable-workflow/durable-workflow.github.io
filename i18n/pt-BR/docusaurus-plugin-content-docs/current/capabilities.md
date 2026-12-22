---
sidebar_position: 2
title: Índice de capacidades
description: Canais do modo de serviço, versões mínimas dos SDKs, contratos de protocolo e índice de capacidades do Durable Workflow para Go, PHP, Python, Rust e TypeScript.
tags:
  - capabilities
  - compatibility
  - polyglot
keywords:
  - capacidades Durable Workflow
  - SDK Go PHP Python Rust TypeScript
  - SDK Go v1
  - matriz de recursos da engine de workflow
  - versões mínimas exatas dos recursos
---

import SdkSupport from '@site/src/components/SdkSupport';

# Índice de capacidades {#capability-index}

Este é o índice de capacidades do Durable Workflow.
O Durable Workflow funciona no modo de serviço: um Server auto-hospedado é
responsável pelo estado durável, e workers em qualquer linguagem suportada se
conectam a ele por HTTP.

## Canais suportados para instalação {#supported-installable-channels}

As identidades exatas dos artefatos pertencem aos registros de pacotes e aos
metadados de release, não a este resumo de capacidades.

| Interface | Canal suportado | Papel neste índice |
| --- | --- | --- |
| Server | Estável (3.x) | Runtime nativo auto-hospedado para os protocolos v2 do plano de controle e de workers. |
| CLI | Estável (2.x) | Cliente de operação e diagnóstico legível por máquina. |
| SDK Go | Estável (v1) | Cliente e worker de workflows/atividades `go.durable-workflow.com/sdk` no modo de serviço para um Server nativo auto-hospedado. Exige Go 1.26 ou 1.27. |
| SDK PHP | Estável (3.x) | Cliente e worker no modo de serviço, independentes de framework, com pontes para Laravel e Symfony. |
| SDK Python | Estável (2.x) | Cliente e worker no modo de serviço. |
| SDK Rust | Estável (6.x) | Cliente e worker no modo de serviço. |
| SDK TypeScript | Estável (0.4) | Cliente `@durable-workflow/sdk` e worker de workflows e atividades no modo de serviço. Requer Node.js 22.18 ou mais recente, Bun ou Deno; o cliente também roda no Cloudflare Workers e em navegadores. |
| Waterline | Integrado ao Server | Interface de operação integrada ao Server a partir da 3.52.1, desativada por padrão. A imagem de serviço `durableworkflow/waterline` está obsoleta, com correções de segurança até 2027-06-30; consulte o [guia de migração](/docs/waterline-migration/). |

Go, PHP, Python, Rust e TypeScript são as cinco linguagens estáveis com SDKs
oficiais no modo de serviço. Eles compartilham nomes de tipo estáveis em string, um modelo de
comandos/histórico duráveis, plano de controle versão `2`, protocolo de
workers versão principal `1` e o envelope público de payload. Rust é um SDK de
workflows: executa código determinístico de workflow, atividades e serviços de
worker, não apenas chamadas brutas de protocolo. Python combina autoria de
workflows com interfaces de cliente para namespaces, agendamentos, workers,
filas, histórico, reparo e outras operações.

O SDK Go tem sua própria linha de versões, a partir da `v1.0.0`. Ele usa os
mesmos protocolos e o mesmo formato de payload, então um worker Go troca
entradas e resultados com workers PHP, Python e Rust. Cada linha abaixo indica
o suporte do SDK Go e seus limites, e o [guia do SDK Go](/docs/polyglot/go/)
documenta sua API.

O SDK TypeScript também tem sua própria linha de versões. Seus workflows são
funções `async` reproduzidas pelo replay, seus workers se registram com o
protocolo de workers `1.20` e ele troca entradas e resultados com workers Go,
PHP, Python e Rust. Cada linha abaixo indica seu suporte e seus limites, e o
[guia do SDK TypeScript](/docs/polyglot/typescript/) documenta sua API.

As evidências de capacidade
abaixo se aplicam somente quando o runtime selecionado anuncia o contrato exigido.

O SDK PHP 2.3.2, o SDK Python 2.5.7 e o SDK Rust 3.5.0 usam por padrão o
protocolo de workers `1.20`. Os workers padrão exigem um Server que anuncie
`1.20` ou mais recente dentro da versão principal `1`. Cada SDK também
permite selecionar explicitamente `1.19` para um Server compatível mais
antigo. O cancelamento cooperativo exige `1.20` e a habilitação explícita
da capacidade. A descoberta do runtime e os metadados publicados do SDK
selecionado determinam a compatibilidade. Consulte
[Compatibilidade de versões](/docs/compatibility/) e
[Protocolo de workers](/docs/polyglot/worker-protocol/).

## Implantações existentes embutidas ou v1 {#existing-embedded-or-v1-deployments}

A biblioteca Laravel embutida (`durable-workflow/workflow`) e o Workflow v1 não
são canais do modo de serviço, e este índice não os abrange. A biblioteca está
congelada: recebe correções de segurança, mas nenhum recurso novo, e nada é
removido para os usuários existentes. Para migrar uma aplicação existente para
o modo de serviço, siga
[Migre uma aplicação Laravel para o modo de serviço](/docs/laravel-adoption/). O
[runbook de migração do modo embutido para o Server](/docs/polyglot/embedded-to-server/)
cobre as etapas do lado do Server, incluindo a importação de execuções
embutidas elegíveis.

## Capacidades e versões mínimas dos SDKs {#capability-and-sdk-floors}

Cada linha descreve o modo de serviço: um Server auto-hospedado é responsável
pelo runtime, e workers dos SDKs oficiais executam o código de workflows e
atividades. A coluna dos SDKs registra deliberadamente as diferenças; uma
entrada em branco ou limitada não implica paridade.

| Capacidade | Contrato atual e versão mínima oficial | Evidências |
| --- | --- | --- |
| Workflows | Workers remotos Go, PHP, Python, Rust e TypeScript permitem criar workflows determinísticos. O código de workflow em Go, PHP, Python e Rust lê seu ID de workflow e seu ID de execução, um relógio seguro para replay e um logger ciente de replay. O código de workflow em TypeScript lê seu ID de workflow e seu ID de execução e tem um logger ciente de replay, mas nenhum relógio seguro para replay. | [SDK Go](/docs/polyglot/go/#workflows), [SDK PHP](/docs/polyglot/php/), [SDK Python](/docs/polyglot/python/), [SDK Rust](/docs/polyglot/rust/), [SDK TypeScript](/docs/polyglot/typescript/#identity-and-logging) |
| Atividades e serviços | Os cinco SDKs no modo de serviço permitem criar atividades. Workflows e atividades Go, Rust e TypeScript executam em serviços oficiais de worker; Python e PHP também expõem clientes oficiais de controle/serviço. | [Opções de atividade entre SDKs](/docs/polyglot/activity-options/), [Atividades no SDK Go](/docs/polyglot/go/#activities), [SDK PHP](/docs/polyglot/php/), [Atividades no SDK TypeScript](/docs/polyglot/typescript/#activities), [Execução externa](/docs/polyglot/external-execution/) |
| Chamadas de serviço entre namespaces | O código de workflow chama de forma durável operações de serviço registradas, com espera por conclusão ou somente admissão e resultados gravados. Suporte: <SdkSupport feature="service_calls" />. O namespace de destino no PHP em modo de serviço usa atualmente a opção de array `namespace`. | [Catálogo compartilhado e suporte dos SDKs](/docs/polyglot/service-operations/), [Operações de serviço no SDK Go](/docs/polyglot/go/#service-operations), [Operações de serviço no SDK Rust](/docs/polyglot/rust/#service-operations) |
| Sinais | A mutação durável assíncrona está disponível nas interfaces de workflow Go, PHP, Python, Rust e TypeScript em suas versões mínimas atuais. Clientes Go enviam sinais, com chaves de requisição e novas tentativas preparadas, e usam signal-with-start; workflows Go aguardam sinais e enviam sinais a outros workflows. Clientes TypeScript enviam sinais, com chaves de requisição, e usam signal-with-start; workflows TypeScript aguardam e tratam sinais e enviam sinais a outros workflows. Clientes PHP, Python e Rust também usam signal-with-start, e seus workflows também enviam sinais a outros workflows. | [Sinais](/docs/features/signals/), [Sinais no SDK Go](/docs/polyglot/go/#signals), [Sinais no SDK TypeScript](/docs/polyglot/typescript/#signals), [Sinais de workflow](/docs/polyglot/workflow-signals/), [SDK Python](/docs/polyglot/python/), [SDK Rust](/docs/polyglot/rust/) |
| Fluxos de mensagens | O Server auto-hospedado mantém fluxos de mensagens de entrada ordenados e sem duplicatas para cada instância de workflow, com um cursor mantido pelo Server que o continue-as-new leva para a próxima execução. Workflows Go (`workflow.ReceiveMessages()`), PHP (`WorkflowContext::messageStream()`), Python (`ctx.message_stream()`), Rust (`ctx.message_stream()`) e TypeScript (`ctx.messageStream()`) recebem mensagens em lotes, e seus clientes as acrescentam. | [Fluxos de mensagens](/docs/features/message-streams/), [SDK Go](/docs/polyglot/go/#message-streams), [SDK TypeScript](/docs/polyglot/typescript/#message-streams) |
| Consultas | Há suporte a consultas somente leitura por replay. Go, PHP, Python, Rust e TypeScript expõem handlers/clientes de consulta; tarefas de consulta por replay em Rust exigem protocolo de workers `1.8` ou mais recente, e consultas em Go exigem o Native Server 3.30.0 ou mais recente. | [Consultas](/docs/features/queries/), [Consultas no SDK Go](/docs/polyglot/go/#queries), [Consultas no SDK TypeScript](/docs/polyglot/typescript/#queries), [SDK PHP](/docs/polyglot/php/), [SDK Python](/docs/polyglot/python/), [SDK Rust](/docs/polyglot/rust/) |
| Atualizações | Go, PHP, Python, Rust e TypeScript expõem interfaces de cliente e handlers de atualização nos workers. Validadores de atualizações: <SdkSupport feature="update_validators" />. Eles usam validação síncrona antes da aceitação quando a descoberta do Server anuncia esse contrato exato: a aceitação ocorre após aprovação, enquanto rejeição, perda do worker, tempo limite e conclusão impedida por fencing falham explicitamente. Handlers de atualização em TypeScript precisam ser concluídos sem aguardar uma chamada durável. | [Atualizações](/docs/features/updates/), [Atualizações no SDK Go](/docs/polyglot/go/#updates), [Atualizações no SDK TypeScript](/docs/polyglot/typescript/#updates), [SDK Python](/docs/polyglot/python/), [SDK Rust](/docs/polyglot/rust/#workflow-updates) |
| Temporizadores | Temporizadores duráveis mantidos pelo runtime de serviço são reproduzidos no replay em Go, PHP, Python, Rust e TypeScript. Temporizadores Go e TypeScript aceitam apenas segundos inteiros. Os cinco abrem esperas de condição duráveis com um tempo limite opcional. | [Temporizadores](/docs/features/timers/), [Esperas de condição](/docs/features/condition-waits/), [Workflows no SDK Go](/docs/polyglot/go/#workflows), [Durações no SDK PHP](/docs/polyglot/php/#durations), [SDK Rust](/docs/polyglot/rust/), [Temporizadores no SDK TypeScript](/docs/polyglot/typescript/#timers) |
| Novas tentativas | A política durável de novas tentativas de atividades é registrada com o comando. Go, PHP, Python, Rust e TypeScript expõem opções de novas tentativas de atividades nas versões mínimas atuais. | [Opções de atividade entre SDKs](/docs/polyglot/activity-options/), [Atividades no SDK Go](/docs/polyglot/go/#activities), [SDK Python](/docs/polyglot/python/), [SDK Rust](/docs/polyglot/rust/) |
| Tempos limite | Os runtimes do modo de serviço no Server auto-hospedado aplicam as famílias de tempo limite de atividades e de workflows. Os cinco SDKs definem tempos limite de atividade, e os cinco também definem tempos limite de execução de workflow e de execução individual no início; uma ação de agendamento em Go também pode defini-los. Workers Go, PHP, Python, Rust e TypeScript oferecem suporte à limpeza de tempo limite disparada por prazo. Definição de `timeout_cleanup_seconds` em inícios e inícios de filhos: <SdkSupport feature="timeout_cleanup_on_start" />. | [Tempos limite](/docs/features/timeouts/), [Opções de atividade entre SDKs](/docs/polyglot/activity-options/), [Atividades no SDK Go](/docs/polyglot/go/#activities), [SDK Rust](/docs/polyglot/rust/), [Limpeza de tempo limite e orçamento de histórico no SDK PHP](/docs/polyglot/php/#timeout-cleanup-and-history-budget) |
| Continuar como novo | Go, PHP, Python, Rust e TypeScript continuam uma execução como nova com histórico novo. Os cinco podem mudar o tipo de workflow e a fila de tarefas, e os cinco podem mover a cadeia para o build promovido. Os cinco expõem o orçamento de histórico do Server ao código de workflow; o SDK Go 1.20.0, o SDK PHP 3.63.0, o SDK Python 2.56.0 e o SDK TypeScript 0.3.0 registram a leitura, então ela é segura para replay. | [Continuar como novo](/docs/features/continue-as-new/), [Implantação por build ID de workers](/docs/polyglot/worker-build-id-rollout/#move-a-chain-at-its-next-continuation), [Limpeza de tempo limite e orçamento de histórico no SDK PHP](/docs/polyglot/php/#timeout-cleanup-and-history-budget) |
| Workflows filhos | Go, PHP, Python, Rust e TypeScript iniciam e aguardam filhos duráveis. A identidade de tipo entre linguagens é uma string estável, e os payloads dos filhos usam o envelope compartilhado. Os cinco definem um ID de workflow filho, a fila de tarefas, tempos limite de execução de workflow e de execução individual, políticas de cancelamento e de encerramento do pai e uma política de retentativa do filho. | [Workflows filhos](/docs/features/child-workflows/#child-options), [Opções de workflow filho no SDK Go](/docs/polyglot/go/#child-options), [Workflows filhos no SDK TypeScript](/docs/polyglot/typescript/#child-workflows), [SDK Python](/docs/polyglot/python/), [SDK Rust](/docs/polyglot/rust/) |
| Composição paralela determinística | `all()`/`parallel()` em PHP, list-yield aninhado em Python e `WorkflowContext::parallel()`/`join()` em Rust agendam grupos de atividades, workflows filhos, temporizadores, grupos mistos e aninhados por comandos comuns. Os três publicam metadados compartilhados de identidade/caminho de grupo e restauram resultados na ordem aninhada da entrada. `workflow.Parallel` e `workflow.All` do Go 1.11.0 agrupam atividades, workflows filhos e temporizadores, mistos e aninhados, e retornam os resultados na ordem da entrada. Esperas por condição só se agrupam entre si. Grupos de atividades ou temporizadores aceitam atualizações e entrega de cancelamento; grupos com um filho aceitam apenas atualizações; grupos de esperas por condição não aceitam nenhuma das duas. `ctx.all()` e `ctx.allSettled()` em TypeScript agrupam atividades, workflows filhos, temporizadores e esperas por condição na ordem dos membros; cada membro faz exatamente uma chamada durável, e o SDK recusa `Promise.all()` sobre chamadas duráveis. Workers de PHP, Python e Rust que habilitam `parallel_group_policies`, e os workers de Go e TypeScript, usam as políticas de falha `cancel_remaining` e `settle`; Go as recebe com `workflow.ParallelWithOptions`, `workflow.ParallelSettled`, `workflow.AllWithOptions` e `workflow.AllSettled`. | [SDK Go](/docs/polyglot/go/#parallel-groups), [SDK TypeScript](/docs/polyglot/typescript/#parallel-groups), [SDK Python](/docs/polyglot/python/#fan-out), [SDK Rust](/docs/polyglot/rust/#deterministic-parallel-groups) |
| <span id="durable-first-completion-selection-capability">Seleção durável da primeira conclusão</span> | O Native Server admite seleções de dois membros dentre os pares que lista em `selection_member_pairs` e persiste um vencedor; o perdedor continua e mantém um handle para aguardar/cancelar. `workflow.Select` em Go coloca para competir qualquer par listado: uma atividade e um temporizador (Native Server 3.49.0 ou mais recente), um workflow filho e um sinal, ou dois sinais (Go 1.11.0), um workflow filho ou um grupo de filhos com uma condição, ou um grupo de filhos com um sinal (Go 1.12.0), e um workflow filho ou um grupo de filhos com um temporizador, ou um temporizador com uma condição (Go 1.17.0, Native Server 3.67.0 ou mais recente). `CancelLosers` cancela uma atividade ou um temporizador perdedor, e apenas uma seleção de atividade e temporizador aceita entrega de cancelamento. `select()`/`select_keyed()` em Rust consegue construir todos os pares listados; `select()` em PHP e Python constrói os pares sem membro de espera por sinal. PHP, Python e Rust deixam a verificação do par para o Server, que recusa outras formas. `ctx.race()` e `ctx.any()` em TypeScript selecionam entre dois membros de chamada única dentre os pares listados, e `cancelLosers()` cancela uma atividade ou um temporizador perdedor. | [SDK Go](/docs/polyglot/go/#selection), [SDK TypeScript](/docs/polyglot/typescript/#parallel-groups), [SDK PHP](/docs/polyglot/php/#first-completion-selection), [SDK Python](/docs/polyglot/python/#first-completion-selection), [SDK Rust](/docs/polyglot/rust/#durable-first-completion-selection) |
| Compensação de sagas | `workflow.Saga` do Go, `WorkflowContext::saga()` do PHP, `WorkflowContext.saga()` do Python, `WorkflowContext::saga()` do Rust e `ctx.saga()` do TypeScript registram compensações duráveis após o sucesso da etapa de avanço e as desfazem uma de cada vez, em ordem inversa. Os cinco param na primeira falha de compensação e preservam tanto a falha que iniciou a compensação quanto a falha da compensação; Go também oferece uma política opcional de continuação após erro. Nenhum auxiliar executa compensações em paralelo. | [Sagas](/docs/features/sagas/), [SDK Go](/docs/polyglot/go/#saga-compensation), [SDK Python](/docs/polyglot/python/#saga-compensation), [SDK Rust](/docs/polyglot/rust/#saga-compensation), [SDK TypeScript](/docs/polyglot/typescript/#sagas) |
| Cancelamento | Go, PHP, Python, Rust e TypeScript no modo de serviço aceitam solicitações de cancelamento cooperativo com uma identidade raiz, prazo imutável e limpeza limitada em workers com habilitação explícita. O cancelamento terminal imediato continua disponível com segurança para a execução selecionada e resultados tipados nos clientes Go, PHP, Python, Rust e TypeScript e na CLI. Workers Go exigem o Native Server 3.42.0 ou mais recente, e grupos de esperas de condição em Go não recebem o cancelamento. Workers TypeScript declaram o cancelamento cooperativo sem habilitação, e seus escopos de cancelamento exigem a capacidade `cancellation_scopes` do Server. | [Cancelamento no modo de serviço](/docs/polyglot/cancellation/), [SDK Go](/docs/polyglot/go/#cancellation), [SDK TypeScript](/docs/polyglot/typescript/#cancellation), [SDK Rust](/docs/polyglot/rust/) |
| Término forçado | O término forçado encerra uma execução imediatamente com um resultado terminal distinto; ele é exposto pelos runtimes do Server auto-hospedado e pelas interfaces de controle da CLI, de Go, de PHP, de Python, de Rust e de TypeScript. | [API do Server](/docs/polyglot/server-api-reference/), [Referência da CLI](/docs/polyglot/cli-reference/), [SDK Go](/docs/polyglot/go/#cancellation) |
| Efeitos colaterais | Go, PHP, Python, Rust e TypeScript registram um valor não determinístico no histórico e devolvem o valor registrado no replay. Um callback pode ser executado de novo se a sua tarefa de workflow falhar antes que o Server o registre. Go também registra inteiros aleatórios e UUIDs, e Rust, UUIDs. | [Efeitos colaterais](/docs/features/side-effects/), [Workflows no SDK Go](/docs/polyglot/go/#workflows), [SDK TypeScript](/docs/polyglot/typescript/#versioning), [SDK Python](/docs/polyglot/python/), [SDK Rust](/docs/polyglot/rust/) |
| Workflow Streams | Go (a partir da 1.11.0), PHP, Python e Rust expõem operações tipadas de listagem, descrição, assinatura/retomada por offset, acréscimo, fechamento e erro para fluxos de saída pertencentes ao Server e limitados a uma execução. Os quatro permitem emissões seguras para replay a partir de uma identidade durável de comando; as emissões do Go exigem o Native Server 3.62.0 ou mais recente. Python resolve payloads externos com seu driver de armazenamento configurado; Go, PHP e Rust preservam referências opacas. O SDK TypeScript não expõe Workflow Streams. | [Workflow Streams](/docs/polyglot/workflow-streams/), [matriz exata de SDKs](/workflow-stream-capabilities.json), [cenários de runtime](/platform-conformance/workflow-stream-runtime-scenarios.json) |
| Marcadores de versão | Go, PHP, Python, Rust e TypeScript expõem marcadores duráveis de versão para evolução compatível do código. Go usa `workflow.Patched`, `workflow.GetVersion` e `workflow.DeprecatePatch`. PHP, Python e Rust expõem `patched`, `getVersion` e `deprecatePatch`. TypeScript usa `ctx.patched()`, `ctx.getVersion()` e `ctx.deprecatePatch()`. Workers Go, PHP, Python, Rust e TypeScript (a partir de 0.4.0) declaram patches preparados. Os clientes Go, PHP, Python (a partir de 2.56.0) e Rust (a partir de 6.8.0), a CLI e a API do Server leem o uso de versões. | [Versionamento](/docs/features/versioning/), [Patches em etapas](/docs/polyglot/staged-patches/), [Implantação por build ID de workers](/docs/polyglot/worker-build-id-rollout/), [Workflows no SDK Go](/docs/polyglot/go/#workflows), [SDK TypeScript](/docs/polyglot/typescript/#versioning), [SDK Python](/docs/polyglot/python/), [SDK Rust](/docs/polyglot/rust/) |
| Replay determinístico | Workers de workflow Go, PHP, Python, Rust e TypeScript reconstroem decisões pelo histórico durável e relatam não determinismo tipado, em vez de executar novamente o trabalho externo. Os cinco também fazem replay offline de históricos exportados: Go com `worker.ReplayExport`, PHP e Python com o seu `Replayer`, Rust com `WorkflowEnvironment::replay()` e TypeScript com `replay()` de `@durable-workflow/sdk/testing`. | [Testes](/docs/testing/#service-sdk-replay), [Protocolo de workers](/docs/polyglot/worker-protocol/), [Conformidade da plataforma](/docs/platform-conformance/), [Replay no SDK Go](/docs/polyglot/go/#replay), [Replay no SDK TypeScript](/docs/polyglot/typescript/#replay), [SDK Rust](/docs/polyglot/rust/#offline-testing-and-replay) |
| Testes | Go executa um workflow no próprio processo com atividades falsas e um relógio virtual, e seu módulo `workflowtest` inicia um Server de desenvolvimento para cada teste. PHP oferece um harness de teste de worker e um cliente falso, e Python e Rust oferecem ambientes de workflow no próprio processo. TypeScript oferece replay offline, mas nenhum executor no próprio processo. Qualquer SDK pode testar contra `dw server:start-dev`. | [Testes](/docs/testing/) |
| Agendamentos | Os runtimes do Server auto-hospedado são responsáveis pelos agendamentos duráveis. Go (desde 1.10.0), PHP, Python, Rust (desde 6.8.0), TypeScript e a CLI expõem operações de agendamento. TypeScript não lê o histórico de auditoria dos agendamentos. O Native Server 3.71.0 e posteriores copiam os atributos de busca de um agendamento para as execuções que ele inicia; versões anteriores os recusam. O código de workflow em Go, PHP, Python, Rust e TypeScript lê a origem do agendamento. | [Agendamentos](/docs/features/schedules/), [Referência da CLI](/docs/polyglot/cli-reference/), [SDK Go](/docs/polyglot/go/#schedules), [SDK Python](/docs/polyglot/python/#schedules) |
| Namespaces | Runtimes no modo de serviço são limitados por namespace. Os clientes Go (a partir da 1.21.0), PHP, Python, Rust (a partir da 6.9.0) e TypeScript (a partir da 0.4.0) e a CLI listam, descrevem, criam, atualizam e excluem namespaces. | [Namespace, autenticação e workers](/docs/polyglot/namespace-auth-workers/), [API do Server](/docs/polyglot/server-api-reference/) |
| Atributos de busca | Os runtimes do Server auto-hospedado indexam atributos de busca tipados. PHP e Python os registram, os definem no início e a partir do código do workflow, e filtram listas de workflows por eles. Go os define no início e a partir do código do workflow com `workflow.UpsertSearchAttributes`, e filtra listas de workflows com uma consulta de visibilidade, mas não os registra. Rust os define no início e a partir do código do workflow, e filtra listas. TypeScript os define no início e a partir do código do workflow com `ctx.upsertSearchAttributes()`, e filtra listas de workflows com uma consulta de visibilidade. A CLI e as APIs de operação expõem registro e filtragem. | [Atributos de busca](/docs/features/search-attributes/), [Linguagem de consulta de visibilidade](/docs/polyglot/visibility-query-language/), [SDK Python](/docs/polyglot/python/#search-attributes) |
| Memo | Os runtimes do Server auto-hospedado armazenam um memo não indexado em cada execução, mesclado por upserts e herdado por continue-as-new e por workflows filhos. Go, PHP, Python, Rust e TypeScript o definem no início e a partir do código do workflow; Go também o define nas execuções que um agendamento inicia, e o lê com `client.Description.Memo()`. | [Memo](/docs/features/memo/) |
| Compatibilidade de workers | SDKs registram runtime, versão do SDK, build ID, tipos suportados, versão de protocolo e capacidade; o servidor publica versões aceitas e fatos de roteamento. O SDK Go registra seu runtime, versão do SDK, build ID opcional, tipos suportados, impressões digitais das definições de workflow, versão de protocolo e capacidade de slots. O SDK TypeScript registra o runtime `typescript`, a versão do SDK, um build ID opcional, os tipos suportados com seus sinais, consultas e atualizações declarados, impressões digitais das definições de workflow para workflows definidos com uma revisão e a versão de protocolo. | [Compatibilidade](/docs/compatibility/), [Compatibilidade e roteamento de workers](/docs/polyglot/worker-compatibility-routing/) |
| Atividades locais | <SdkSupport feature="local_activities" />. O SDK Go 1.13.0 também as executa em escopos de cancelamento e grupos paralelos. O SDK TypeScript as executa fora de escopos de cancelamento e combinadores. | [Atividades locais](/docs/features/local-activities/), [Matriz de suporte no modo de serviço](/docs/polyglot/portable-worker-affinity/) |
| Sessões de worker | <SdkSupport feature="worker_sessions" />. Os workers do SDK PHP 3.63.0 declaram as capacidades de requisito que atendem com `sessionCapabilities`; workers PHP anteriores só mantêm sessões sem requisitos. | [Sessões de worker](/docs/features/worker-sessions/), [Matriz de suporte no modo de serviço](/docs/polyglot/portable-worker-affinity/), [SDK Python](/docs/polyglot/python/#worker-sessions) |
| Execução sticky | <SdkSupport feature="sticky_execution" />. Ela vem ativada por padrão em PHP e TypeScript. O cache tem tamanho limitado e é local ao processo do worker. Todo worker deve preservar o comportamento correto de replay a frio. | [Execução sticky](/docs/features/sticky-execution/), [Matriz de suporte no modo de serviço](/docs/polyglot/portable-worker-affinity/) |
| Armazenamento externo de payloads | O Server armazena os valores codificados acima do limiar de um namespace no seu sistema de arquivos local, mantém referências opacas no histórico e serve os bytes por um transporte autenticado e vinculado ao namespace. Go, PHP, Python, Rust e TypeScript buscam e verificam as referências. PHP, Python e Rust enviam automaticamente quando o namespace ativa o armazenamento; Go e TypeScript enviam quando o cliente ou o worker opta por isso. | [Armazenamento externo de payloads](/docs/features/external-payload-storage/), [API do Server](/docs/polyglot/server-api-reference/#runtime-external-payload-transport) |
| Reparo e redrive | O Server repara a tarefa de workflow perdida ou bloqueada de uma execução aberta, e faz o redrive de uma execução com falha para uma sucessora que reutiliza suas atividades concluídas, efeitos colaterais, marcadores de versão e temporizadores disparados. Os clientes Go, PHP, Python, Rust e TypeScript fazem redrive e reparo; os workers TypeScript informam uma impressão digital de definição apenas para um workflow definido com uma revisão, então só essas execuções podem passar por redrive. A CLI faz os dois. | [Falhas e recuperação](/docs/failures-and-recovery/#redrive), [SDK TypeScript](/docs/polyglot/typescript/#redrive-and-repair) |
| Interoperabilidade de codecs | Go, PHP, Python, Rust e TypeScript usam o envelope público `codec` + `blob` e um esquema recursivo fixo Avro Value. Variantes nomeadas preservam inteiros versus doubles, texto versus bytes, booleanos versus inteiros e listas versus mapas. O codec do Go é escrito à mão e verificado com os vetores golden compartilhados. O codec do TypeScript não tem dependências e passa nas fixtures compartilhadas de conformidade de payloads. | [Protocolo Avro Value](/docs/polyglot/avro-value-protocol/), [Protocolo de workers](/docs/polyglot/worker-protocol/), [Pacotes do SDK Go](/docs/polyglot/go/#packages), [SDK Rust](/docs/polyglot/rust/) |
| Diagnósticos | O Server, a CLI, os clientes dos SDKs e o Waterline expõem o histórico da execução, o estado de tarefas e workers e falhas tipadas. O cliente Go lista workflows e as execuções de um workflow, descreve uma execução, lê seu resultado e, a partir da 1.21.0, seu histórico. O cliente TypeScript lista workflows, descreve uma execução e lê seu resultado e seu histórico. | [Monitoramento](/docs/monitoring/), [Referência da CLI](/docs/polyglot/cli-reference/), [Waterline e a API do Server](/docs/waterline-operator-api/) |
| Ferramentas para agentes | Descobrir -> Alterar -> Executar -> Diagnosticar -> Reparar está disponível por manifestos públicos, esquemas, operações HTTP, JSON da CLI, clientes dos SDKs, histórico/diagnósticos tipados e mutações seguras. O cliente Go cobre a descoberta e a leitura do histórico a partir da 1.21.0, além das operações de execução, listagem, descrição, mensagens, cancelamento, término forçado e reparo. | [Contrato de ferramentas para agentes](/docs/agent-tooling-contract/), [Ciclo operacional do agente](/docs/agent-operating-loop/) |

## Limites de interoperabilidade de payloads {#payload-interoperability-boundary}

Chamadas de workflows e atividades entre linguagens não transferem objetos
PHP serializados, pickles Python ou tipos de implementação Rust. Elas
transferem nomes de tipos registrados em string e um envelope público de
payload. Com `avro`, os SDKs PHP, Python e Rust usam a implementação oficial
da linguagem, o SDK Go usa seu próprio codec verificado com os vetores golden
compartilhados, o SDK TypeScript usa seu próprio codec sem dependências,
verificado com as fixtures compartilhadas de payload, e os cinco usam o mesmo
esquema fixo Value; mapas, listas,
strings, bytes, inteiros, doubles, booleanos e nulos decodificados preservam
seu tipo primitivo. Uma classe
específica da linguagem só é reconstruída dentro do SDK ao qual pertence.

Esse contrato vale para entrada e resultado de workflow, workflows filhos,
entrada e resultado de atividade, sinais, consultas, atualizações e execução
externa. As implantações ainda precisam verificar os codecs anunciados por
`GET /api/cluster/info` antes de admitir um worker.

## Limites de release e maturidade {#release-and-maturity-boundary}

Os contratos da plataforma indexados aqui são a interface estável do produto.
Use a [avaliação para agentes de IA](/docs/ai-agent-workflow-engine/) para
uma decisão concisa de adequação.
