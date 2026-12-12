---
sidebar_position: 2
title: Índice de capacidades 2.0
description: Canais do modo de serviço, versões mínimas dos SDKs, contratos de protocolo e índice de capacidades do Durable Workflow 2.0 para Go, PHP, Python e Rust.
tags:
  - capabilities
  - compatibility
  - polyglot
keywords:
  - capacidades Durable Workflow 2.0
  - SDK Go PHP Python Rust
  - prévia do SDK Go
  - matriz de recursos da engine de workflow
  - versões mínimas exatas dos recursos
---

# Índice de capacidades do Durable Workflow 2.0 {#durable-workflow-20-capability-index}

Este é o índice de capacidades da linha estável Durable Workflow 2.0.
O Durable Workflow funciona no modo de serviço: um Server auto-hospedado é
responsável pelo estado durável, e workers em qualquer linguagem suportada se
conectam a ele por HTTP.

## Canais suportados para instalação {#supported-installable-channels}

As identidades exatas dos artefatos pertencem aos registros de pacotes e aos
metadados de release, não a este resumo de capacidades.

| Interface | Canal suportado | Papel neste índice |
| --- | --- | --- |
| Server | 2.0 estável | Runtime nativo auto-hospedado para os protocolos v2 do plano de controle e de workers. |
| CLI | 2.0 estável | Cliente de operação e diagnóstico legível por máquina. |
| SDK Go | Prévia `v0.34.0` | Cliente e worker de workflows/atividades `go.durable-workflow.com/sdk` no modo de serviço para um Server nativo auto-hospedado. Não deve ser usado em produção. Exige Go 1.26 ou 1.27. |
| SDK PHP | 2.0 estável | Cliente e worker no modo de serviço, independentes de framework, com pontes para Laravel e Symfony. |
| SDK Python | 2.0 estável | Cliente e worker no modo de serviço. |
| SDK Rust | 2.0 estável | Cliente e worker no modo de serviço. |
| Waterline | 2.0 estável | Interface de operação integrada ao Server a partir da 3.52.1, desativada por padrão. A imagem de serviço `durableworkflow/waterline` está obsoleta, com correções de segurança até 2027-06-30; consulte o [guia de migração](/docs/waterline-migration/). |

PHP, Python e Rust são as três linguagens estáveis com SDKs oficiais no modo
de serviço. Eles compartilham nomes de tipo estáveis em string, um modelo de
comandos/histórico duráveis, plano de controle versão `2`, protocolo de
workers versão principal `1` e o envelope público de payload. Rust é um SDK de
workflows: executa código determinístico de workflow, atividades e serviços de
worker, não apenas chamadas brutas de protocolo. Python combina autoria de
workflows com interfaces de cliente para namespaces, agendamentos, workers,
filas, histórico, reparo e outras operações.

O SDK Go `v0.34.0` é uma prévia para desenvolvimento e avaliação. Ele usa os
mesmos protocolos e o mesmo formato de payload, então um worker Go troca
entradas e resultados com workers PHP, Python e Rust. O
[guia do SDK Go](/docs/polyglot/go/) descreve o que ele suporta hoje e o que
ainda não oferece; as linhas abaixo não o abrangem.
[Qualificação da prévia](https://github.com/durable-workflow/sdk-go/issues/1#issuecomment-7388055739).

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

| Capacidade | Contrato atual 2.0 e versão mínima oficial | Evidências explícitas 2.0 |
| --- | --- | --- |
| Workflows | Workers remotos PHP, Python e Rust permitem criar workflows determinísticos. | [SDK PHP](/docs/polyglot/php/), [SDK Python](/docs/polyglot/python/), [SDK Rust](/docs/polyglot/rust/) |
| Atividades e serviços | Os três SDKs no modo de serviço permitem criar atividades. Workflows e atividades Rust executam em serviços oficiais de worker; Python e PHP também expõem clientes oficiais de controle/serviço. | [Opções de atividade entre SDKs](/docs/polyglot/activity-options/), [SDK PHP](/docs/polyglot/php/), [Execução externa](/docs/polyglot/external-execution/) |
| Chamadas de serviço entre namespaces | O SDK PHP e o SDK Python criam operações de serviço duráveis registradas com espera por conclusão ou somente admissão e resultados registrados. O namespace de destino no PHP em modo de serviço usa atualmente a opção de array `namespace`. A autoria de chamadas Rust está indisponível até [sdk-rust #86](https://github.com/durable-workflow/sdk-rust/issues/86). | [Catálogo compartilhado e suporte dos SDKs](/docs/polyglot/service-operations/) |
| Sinais | A mutação durável assíncrona está disponível nas interfaces de workflow PHP, Python e Rust em suas versões mínimas atuais. | [Sinais de workflow](/docs/polyglot/workflow-signals/), [SDK Python](/docs/polyglot/python/), [SDK Rust](/docs/polyglot/rust/) |
| Consultas | Há suporte a consultas somente leitura por replay. PHP, Python e Rust expõem handlers/clientes de consulta; tarefas de consulta por replay em Rust exigem protocolo de workers `1.8` ou mais recente. | [SDK PHP](/docs/polyglot/php/), [SDK Python](/docs/polyglot/python/), [SDK Rust](/docs/polyglot/rust/) |
| Atualizações | PHP, Python e Rust expõem interfaces de cliente e handlers de atualização nos workers. Validadores declarados em Python usam validação síncrona antes da aceitação quando a descoberta do Server anuncia esse contrato exato: a aceitação ocorre após aprovação, enquanto rejeição, perda do worker, tempo limite e conclusão impedida por fencing falham explicitamente. PHP e Rust não expõem autoria de validadores e não declaram validadores. | [SDK Python](/docs/polyglot/python/), [SDK Rust](/docs/polyglot/rust/#workflow-updates) |
| Temporizadores | Temporizadores duráveis mantidos pelo runtime de serviço são reproduzidos no replay em PHP, Python e Rust. | [Durações no SDK PHP](/docs/polyglot/php/#durations), [SDK Rust](/docs/polyglot/rust/) |
| Novas tentativas | A política durável de novas tentativas de atividades é registrada com o comando. PHP, Python e Rust expõem opções de novas tentativas de atividades nas versões mínimas atuais. | [Opções de atividade entre SDKs](/docs/polyglot/activity-options/), [SDK Python](/docs/polyglot/python/), [SDK Rust](/docs/polyglot/rust/) |
| Tempos limite | Os runtimes do modo de serviço no Server auto-hospedado aplicam as famílias de tempo limite de atividades e de workflows. Rust inclui opções de atividade e prazos de execução/início de execução de workflow. | [Opções de atividade entre SDKs](/docs/polyglot/activity-options/), [SDK Rust](/docs/polyglot/rust/) |
| Workflows filhos | PHP, Python e Rust iniciam e aguardam filhos duráveis. A identidade de tipo entre linguagens é uma string estável, e os payloads dos filhos usam o envelope compartilhado. | [SDK Python](/docs/polyglot/python/), [SDK Rust](/docs/polyglot/rust/) |
| Composição paralela determinística | `all()`/`parallel()` em PHP, list-yield aninhado em Python e `WorkflowContext::parallel()`/`join()` em Rust agendam grupos de atividades, workflows filhos, temporizadores, grupos mistos e aninhados por comandos comuns. Os três publicam metadados compartilhados de identidade/caminho de grupo e restauram resultados na ordem aninhada da entrada. | [SDK Python](/docs/polyglot/python/#fan-out), [SDK Rust](/docs/polyglot/rust/#deterministic-parallel-groups) |
| <span id="durable-first-completion-selection-capability">Seleção durável da primeira conclusão</span> | Os SDKs de serviço PHP, Python e Rust iniciam membros independentes de atividade, workflow filho, temporizador, espera por entrada externa e grupo aninhado. Um vencedor é persistido com identidade estável de membro; os demais continuam e mantêm handles para aguardar/cancelar. | [SDK PHP](/docs/polyglot/php/#first-completion-selection), [SDK Python](/docs/polyglot/python/#first-completion-selection), [SDK Rust](/docs/polyglot/rust/#durable-first-completion-selection) |
| Compensação de sagas | Os auxiliares Saga do PHP, `WorkflowContext.saga()` do Python e `WorkflowContext::saga()` do Rust registram compensações duráveis após o sucesso da operação principal e as executam sequencialmente em ordem inversa por padrão. Python e Rust param na primeira falha de compensação e preservam tanto a falha inicial quanto a de compensação; PHP também expõe políticas opcionais de paralelismo e continuação após erro. | [SDK Python](/docs/polyglot/python/#saga-compensation), [SDK Rust](/docs/polyglot/rust/#saga-compensation) |
| Cancelamento | PHP, Python e Rust no modo de serviço aceitam solicitações de cancelamento cooperativo com uma identidade raiz, prazo imutável e limpeza limitada em workers com habilitação explícita. O cancelamento terminal imediato continua disponível com segurança para a execução selecionada e resultados tipados. | [Cancelamento no modo de serviço](/docs/polyglot/cancellation/), [SDK Rust](/docs/polyglot/rust/) |
| Término forçado | O término forçado encerra uma execução imediatamente com um resultado terminal distinto; ele é exposto pelos runtimes do Server auto-hospedado e pelas interfaces de controle da CLI, de PHP, de Python e de Rust. | [API do Server](/docs/polyglot/server-api-reference/), [Referência da CLI](/docs/polyglot/cli-reference/) |
| Efeitos colaterais | PHP, Python e Rust registram valores não determinísticos exatamente uma vez e decodificam o valor registrado no replay. | [SDK Python](/docs/polyglot/python/), [SDK Rust](/docs/polyglot/rust/) |
| Workflow Streams | PHP, Python e Rust expõem operações tipadas de listagem, descrição, assinatura/retomada por offset, acréscimo, fechamento e erro para fluxos de saída pertencentes ao Server e limitados a uma execução. Os três permitem emissões seguras para replay a partir de uma identidade durável de comando. Python resolve payloads externos com seu driver de armazenamento configurado; PHP e Rust preservam referências opacas. | [Workflow Streams](/docs/polyglot/workflow-streams/), [matriz exata de SDKs](/workflow-stream-capabilities.json), [cenários de runtime](/platform-conformance/workflow-stream-runtime-scenarios.json) |
| Marcadores de versão | PHP, Python e Rust expõem marcadores duráveis de versão para evolução compatível do código. | [Implantação por build ID de workers](/docs/polyglot/worker-build-id-rollout/), [SDK Python](/docs/polyglot/python/), [SDK Rust](/docs/polyglot/rust/) |
| Replay determinístico | Workers de workflow PHP, Python e Rust reconstroem decisões pelo histórico durável e relatam não determinismo tipado, em vez de executar novamente o trabalho externo. | [Protocolo de workers](/docs/polyglot/worker-protocol/), [Conformidade da plataforma](/docs/platform-conformance/), [SDK Rust](/docs/polyglot/rust/) |
| Agendamentos | Os runtimes do Server auto-hospedado são responsáveis pelos agendamentos duráveis. PHP, Python e a CLI expõem operações de agendamento. Rust não declara uma API de gerenciamento de agendamentos. | [Referência da CLI](/docs/polyglot/cli-reference/), [SDK Python](/docs/polyglot/python/#schedules) |
| Namespaces | Runtimes no modo de serviço são limitados por namespace. Clientes PHP/Python e CLI gerenciam namespaces onde o runtime selecionado expõe a operação; workers/clientes Rust usam um namespace, mas não declaram administração de namespaces na versão mínima atual. | [Namespace, autenticação e workers](/docs/polyglot/namespace-auth-workers/), [API do Server](/docs/polyglot/server-api-reference/) |
| Atributos de busca | Os runtimes do Server auto-hospedado indexam atributos de busca tipados. PHP e Python expõem interfaces de autoria/controle; a CLI e as APIs de operação expõem descoberta e filtragem estruturadas. | [Linguagem de consulta de visibilidade](/docs/polyglot/visibility-query-language/), [SDK Python](/docs/polyglot/python/#search-attributes) |
| Compatibilidade de workers | SDKs registram runtime, versão do SDK, build ID, tipos suportados, versão de protocolo e capacidade; o servidor publica versões aceitas e fatos de roteamento. | [Compatibilidade](/docs/compatibility/), [Compatibilidade e roteamento de workers](/docs/polyglot/worker-compatibility-routing/) |
| Atividades locais | Disponíveis nos SDKs de serviço PHP e Python e no SDK Rust 3.1.0 com habilitação explícita no worker. | [Matriz de suporte no modo de serviço](/docs/polyglot/portable-worker-affinity/) |
| Sessões de worker | Disponíveis nos SDKs de serviço PHP e Python e no SDK Rust 3.2.0 com habilitação explícita no worker. | [Matriz de suporte no modo de serviço](/docs/polyglot/portable-worker-affinity/), [SDK Python](/docs/polyglot/python/#worker-sessions) |
| Execução sticky | Disponível no SDK de serviço PHP. Python e Rust também oferecem caches opcionais de histórico com tamanho limitado e habilitação explícita no worker. Todo worker deve preservar o comportamento correto de replay a frio. | [Matriz de suporte no modo de serviço](/docs/polyglot/portable-worker-affinity/) |
| Interoperabilidade de codecs | PHP, Python e Rust usam o envelope público `codec` + `blob` e um esquema recursivo fixo Avro Value. Variantes nomeadas preservam inteiros versus doubles, texto versus bytes, booleanos versus inteiros e listas versus mapas. | [Protocolo Avro Value](/docs/polyglot/avro-value-protocol/), [Protocolo de workers](/docs/polyglot/worker-protocol/), [SDK Rust](/docs/polyglot/rust/) |
| Diagnósticos | O Server, a CLI, os clientes dos SDKs e o Waterline expõem o histórico da execução, o estado de tarefas e workers e falhas tipadas. | [Monitoramento](/docs/monitoring/), [Referência da CLI](/docs/polyglot/cli-reference/), [API do operador Waterline](/docs/waterline-operator-api/) |
| Ferramentas para agentes | Descobrir -> Alterar -> Executar -> Diagnosticar -> Reparar está disponível por manifestos públicos, esquemas, operações HTTP, JSON da CLI, clientes dos SDKs, histórico/diagnósticos tipados e mutações seguras. MCP é uma interface opcional, não a definição. | [Contrato de ferramentas para agentes](/docs/agent-tooling-contract/), [Ciclo operacional do agente](/docs/agent-operating-loop/) |

## Limites de interoperabilidade de payloads {#payload-interoperability-boundary}

Chamadas de workflows e atividades entre linguagens não transferem objetos
PHP serializados, pickles Python ou tipos de implementação Rust. Elas
transferem nomes de tipos registrados em string e um envelope público de
payload. Com `avro`, cada SDK oficial usa a implementação oficial da linguagem
e o mesmo esquema fixo Value; mapas, listas, strings, bytes, inteiros, doubles,
booleanos e nulos decodificados preservam seu tipo primitivo. Uma classe
específica da linguagem só é reconstruída dentro do SDK ao qual pertence.

Esse contrato vale para entrada e resultado de workflow, workflows filhos,
entrada e resultado de atividade, sinais, consultas, atualizações e execução
externa. As implantações ainda precisam verificar os codecs anunciados por
`GET /api/cluster/info` antes de admitir um worker.

## Limites de release e maturidade {#release-and-maturity-boundary}

Os contratos da plataforma indexados aqui são a interface estável do produto 2.0.
Use a [avaliação para agentes de IA](/docs/ai-agent-workflow-engine/) para
uma decisão concisa de adequação.
