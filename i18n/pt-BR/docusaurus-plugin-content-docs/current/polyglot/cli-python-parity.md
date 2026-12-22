---
title: Capacidades de clientes e workers
description: Compare as capacidades de clientes e workers da CLI e dos SDKs Go, PHP, Python, Rust e TypeScript.
---

# Capacidades de clientes e workers {#client-and-worker-capabilities}

Escolha a interface de acordo com o que o processo precisa fazer. A CLI
`dw` e os SDKs oficiais Go, PHP, Python, Rust e TypeScript compartilham os contratos v2
do plano de controle e de workers, mas seus papéis de operador, cliente
e worker não são idênticos.

Este guia de todos os clientes permanece na rota original
`/docs/polyglot/cli-python-parity/` para preservar os links existentes.

## Comparação de capacidades {#capability-comparison}

| Capacidade | CLI `dw` | SDK Go | SDK PHP | SDK Python | SDK Rust | SDK TypeScript |
| --- | --- | --- | --- | --- | --- | --- |
| Ciclo de vida de workflows | **Suportado:** comandos operacionais para iniciar, listar, inspecionar, aguardar, cancelar, terminar e arquivar. [Comandos](./cli-reference.md#workflow-commands) | **Parcial:** iniciar (tipado ou por nome), selecionar uma execução pelo ID do workflow, descrever, aguardar resultados, cancelar e terminar por `client` e `Handle`. Lista workflows e execuções com iteradores de páginas. Não arquiva execuções. [Cliente](./go.md#client) | **Suportado:** iniciar, descrever, listar, aguardar resultados, cancelar, terminar e arquivar por `Client` e `WorkflowHandle`. [Evidências de ciclo de vida](./php.md#lifecycle-updates-schedules-and-visibility) | **Suportado:** iniciar, listar/descrever, aguardar resultados, cancelar, terminar e arquivar pelo cliente assíncrono. [Operações de workflow](./python.md#workflow-operations) | **Parcial:** iniciar, descrever, aguardar resultados, cancelar e terminar por `Client` e `WorkflowHandle`. Não arquiva execuções. [Operações terminais](./rust.md#cancel-terminate-and-handle-terminal-outcomes) | **Parcial:** iniciar, selecionar uma execução pelo ID do workflow, descrever, aguardar resultados, cancelar, solicitar cancelamento, encerrar e ler o histórico por meio de `Client` e `WorkflowHandle`, e listar workflows. Não arquiva execuções. [Cliente](./typescript.md#client) |
| Sinais | **Suportado:** enviar pelo ID do workflow ou execução selecionada. [Comandos](./cli-reference.md#workflow-commands) | **Suportado:** envios tipados pelo cliente, chaves de requisição com novas tentativas preparadas e salvas, signal-with-start, esperas e handlers de sinais no workflow, e sinais para outros workflows a partir do código de workflow. [Sinais](./go.md#signals) | **Suportado:** métodos de envio do cliente e handle, signal-with-start, histórico de sinais do worker e sinais a outros workflows a partir do código do workflow. [API PHP](./php.md#lifecycle-updates-schedules-and-visibility) | **Suportado:** envio pelo cliente assíncrono, signal-with-start, handlers de sinais no workflow e sinais a outros workflows a partir do código do workflow. [Mensagens](./python.md#signals-queries-and-updates) | **Suportado:** envio por cliente e handle, signal-with-start, tratamento de sinais no worker e sinais a outros workflows a partir do código do workflow. [API Rust](https://rust.durable-workflow.com/) | **Suportado:** envios pelo handle com chaves de requisição, signal-with-start, esperas e handlers de sinais no workflow, e sinais para outros workflows a partir do código de workflow. [Sinais](./typescript.md#signals) |
| Consultas | **Suportado:** executar uma consulta nomeada somente leitura com saída estruturada. [Comandos](./cli-reference.md#workflow-commands) | **Suportado:** consultas tipadas pelo cliente e handlers de consulta por replay no worker no Native Server 3.30.0 ou posterior. [Consultas](./go.md#queries) | **Suportado:** consultas por cliente e handle, além de handlers registrados no worker. [API PHP](./php.md#lifecycle-updates-schedules-and-visibility) | **Suportado:** consultas pelo cliente assíncrono e handlers de consulta por replay no worker. [Mensagens](./python.md#signals-queries-and-updates) | **Suportado:** consultas pelo cliente e handlers de consulta por replay no worker quando a descoberta do runtime anuncia suporte a tarefas de consulta. [API Rust](https://rust.durable-workflow.com/) | **Suportado:** consultas pelo handle e handlers de consulta do worker reproduzidos pelo replay. [Consultas](./typescript.md#queries) |
| Atualizações | **Suportado:** enviar e aguardar resultados aceitos ou concluídos. [Comandos](./cli-reference.md#workflow-commands) | **Suportado:** `client.StartUpdate`, atualizações preparadas, `worker.RegisterUpdate` e validadores somente leitura por `worker.RegisterUpdateValidator`. [Atualizações](./go.md#updates) | **Suportado:** `updateWorkflow`, `registerUpdate` e, a partir da 3.32.0, validadores por `#[UpdateValidator]` ou `Worker::registerUpdateValidator()`. [Validadores de atualizações](./php.md#update-validators) | **Suportado:** clientes, handlers de workflow e validadores declarados síncronos quando a descoberta anuncia o contrato anterior à aceitação. Workers com validadores recusam runtimes sem suporte. [Mensagens](./python.md#signals-queries-and-updates) | **Suportado:** cliente, handle, payloads Avro e handlers de atualização registrados no worker e, a partir da 4.25.0, validadores por `Worker::register_update_validator`. [Atualizações](./rust.md#workflow-updates) | **Suportado:** atualizações pelo handle com chaves de requisição, handlers de atualização do worker concluídos sem aguardar chamadas duráveis e validadores declarados quando a descoberta anuncia validação síncrona de atualizações. [Atualizações](./typescript.md#updates) |
| Agendamentos | **Suportado:** ciclo de vida completo, preenchimento retroativo e histórico de auditoria. [Comandos](./cli-reference.md#schedule-commands) | **Suportado:** ciclo de vida completo de agendamentos, backfill e histórico de auditoria via `Client` e `ScheduleHandle` desde 1.10.0. [Agendamentos](./go.md#schedules) | **Suportado:** ciclo de vida completo e listagem por `Client`. [API PHP](./php.md#lifecycle-updates-schedules-and-visibility) | **Suportado:** ciclo de vida assíncrono completo e paginação do histórico de auditoria. [Agendamentos](./python.md#schedules) | **Suportado:** ciclo de vida completo de agendamentos, preenchimento retroativo e histórico de auditoria por meio de `Client::create_schedule` e `ScheduleHandle` desde 6.8.0. [SDK Rust](./rust.md) | **Parcial:** criar, listar, descrever, atualizar, pausar, retomar, disparar, fazer backfill e excluir por meio de `Client` e `ScheduleHandle`; não lê o histórico de auditoria dos agendamentos. [Cliente](./typescript.md#client) |
| Visibilidade | **Suportado:** busca de workflows/execuções, workers, filas de tarefas, histórico e JSON diagnóstico. [Comandos](./cli-reference.md#workflow-commands) | **Parcial:** o cliente Go lista workflows e as execuções de um workflow com iteradores de páginas e descreve uma execução selecionada. A partir da 1.21.0, também lê o histórico da execução e a descoberta do Server, e administra namespaces. Não lê workers nem filas de tarefas; use a CLI ou outro SDK para isso. [Listar workflows](./go.md#list-workflows), [histórico da execução](./go.md#run-history), [namespaces](./go.md#namespaces) | **Suportado:** listas filtradas de workflows e iteradores sob demanda de listas e do histórico de uma execução exata, namespaces, workers e filas de tarefas. [Paginação](./php.md#workflow-list-and-history-pages) | **Suportado:** interfaces de cliente para workflows, agendamentos, namespaces, workers, filas, histórico e atributos de busca, incluindo iteradores sob demanda para listas de workflows e histórico de uma execução explícita. [Paginação](./python.md#workflow-list-and-history-pages) | **Parcial:** listas filtradas de workflows, iteradores sob demanda de listas e do histórico de uma execução exata e, a partir da 6.9.0, administração de namespaces. Não lê workers nem filas de tarefas. [Namespaces](./rust.md#namespaces), [API Rust](https://rust.durable-workflow.com/durable_workflow/struct.Client.html#method.iter_workflow_history) | **Parcial:** lista workflows com uma consulta de visibilidade, descreve uma execução e lê seu histórico, lê sessões de worker e, a partir da 0.4.0, administra namespaces, mas não lê workers ou filas de tarefas. [Listar workflows](./typescript.md#list-workflows) |
| Execução de workers | **Intencionalmente diferente:** comandos de baixo nível do protocolo de workers servem para diagnóstico e conformidade; `dw` não é um runtime de worker de aplicação. [Comandos de workers](./cli-reference.md#worker-protocol-commands) | **Suportado:** handlers determinísticos de workflow, atividade, atividade local, consulta, atualização e validação de atualizações por `worker`. [Worker Go](./go.md#worker) | **Suportado:** handlers remotos de workflow, atividade, atividade local, consulta, atualização e validação de atualizações por `durable-workflow/sdk`. [Worker PHP](./php.md#run-a-remote-php-worker) | **Suportado:** handlers determinísticos de workflow, atividade, atividade local, consulta, atualização e validação de atualizações. [Worker Python](./python.md#worker) | **Suportado:** handlers nativos de workflow, atividade, atividade local, consulta, atualização e validação de atualizações. [API de worker Rust](https://rust.durable-workflow.com/) | **Suportado:** handlers de workflows reproduzidos pelo replay, atividades, atividades locais, consultas, atualizações e validação de atualizações no Node.js, Bun ou Deno. [Worker TypeScript](./typescript.md#worker) |

**Suportado** significa que a interface do release atual indicado expõe a
capacidade. **Parcial** significa que ela expõe parte da capacidade e indica o
que falta. **Intencionalmente diferente** identifica um limite deliberado de escopo.
**Não suportado** é uma lacuna atual explícita, não uma promessa oculta.
A descoberta de protocolo em runtime continua normativa quando uma
capacidade depende de um protocolo de workers negociado.

## Evidências por interface do produto {#evidence-by-product-surface}

### CLI {#cli}

A [visão geral da CLI](./cli.mdx) define instalação, perfis, saída estruturada
e comportamento de saída. A [referência de comandos](./cli-reference.md)
é a interface completa de operação, incluindo ciclo de vida, mensagens,
agendamentos, visibilidade e comandos de baixo nível do protocolo de workers,
que intencionalmente não são um laço de worker de SDK.

### SDK Go {#go-sdk}

O pacote `client` do SDK Go inicia workflows tipados ou por nome, seleciona uma
execução pelo ID do workflow, lista workflows e as execuções de um workflow,
descreve uma execução, aguarda seu resultado e envia sinais, signal-with-start,
consultas, atualizações, cancelamento e término. Sinais e atualizações
preparados podem ser salvos e repetidos a partir de outro processo. O pacote
`worker` executa handlers de workflow, atividade, consulta, atualização e
validação de atualizações. O cliente gerencia agendamentos
e, a partir da 1.21.0, lê o histórico da execução e a descoberta do Server e
administra namespaces. Consulte o [guia do SDK Go](./go.md) e a
[referência da API Go](https://pkg.go.dev/go.durable-workflow.com/sdk).

### SDK PHP {#php-sdk}

O SDK PHP com versão fixada expõe APIs de cliente e worker remoto independentes
de framework. Sua interface pública atual inclui ciclo de vida de workflows
e handles de resultado, sinais, consultas, atualizações, agendamentos,
filtragem/histórico de workflows, visibilidade de namespaces, workers e filas
de tarefas, além de handlers registrados de workflow, atividade, consulta,
atualização e validação de atualizações. Consulte o [guia do SDK PHP](./php.md) e a
[referência gerada da API PHP](https://php.durable-workflow.com/api/).

### SDK Python {#python-sdk}

O SDK Python combina um cliente assíncrono do plano de controle com workers
determinísticos de workflows e atividades. Seu guia publica
[operações do cliente](./python.md#client-api-reference),
[handlers de mensagens](./python.md#signals-queries-and-updates),
[execução de workers](./python.md#worker) e
[gestão de agendamentos](./python.md#schedules). A
[referência gerada da API Python](https://python.durable-workflow.com/)
contém assinaturas e tipos de resultado exatos.

### SDK Rust {#rust-sdk}

O SDK Rust publicado oferece operações do plano de controle e do ciclo de vida de execuções selecionadas, sinais, consultas reproduzidas, atualizações e workers nativos de workflows e atividades. `Client::iter_workflows` e `Client::iter_workflow_history` leem listas e o histórico de uma execução exata sob demanda. As APIs de atualização incluem `Client::update_workflow`, `WorkflowHandle::update`, `Worker::register_update` e suas variantes com valores Avro; `Worker::register_update_validator` declara validadores. A partir da 6.8.0, `Client::create_schedule` e `ScheduleHandle` gerenciam agendamentos. A partir da 6.9.0, `Client::create_namespace` e os métodos relacionados administram namespaces. Consulte o [guia do SDK Rust](./rust.md) e a [referência gerada da API Rust](https://rust.durable-workflow.com/).

### SDK TypeScript {#typescript-sdk}

O `Client` do SDK TypeScript inicia workflows, lista-os, envia sinais a eles
com ou sem signal-with-start, acrescenta mensagens aos seus fluxos de
mensagens, faz consultas e atualizações, descreve uma execução, lê seu
resultado e histórico, cancela ou solicita cancelamento, encerra, faz redrive
e reparo de execuções e gerencia agendamentos e namespaces. Seu `Worker`
executa workflows como funções `async` reproduzidas pelo replay, com
atividades, atividades locais, sessões de worker, consultas, atualizações e
validadores de atualização. O cliente também roda no Cloudflare Workers e em
navegadores. O histórico de auditoria de agendamentos não faz parte dele.
Consulte o
[guia do SDK TypeScript](./typescript.md) e a
[referência gerada da API TypeScript](https://typescript.durable-workflow.com/).

## Evidências do contrato compartilhado {#shared-contract-evidence}

Os seis produtos usam o mesmo plano de controle HTTP+JSON versionado e
envelope público de payload. As evidências se dividem pelo que comprovam:

- o [Índice de capacidades](/docs/capabilities/) registra as versões mínimas
  exatas dos artefatos e a abrangência atual;
- a [Suíte de conformidade da plataforma](/docs/platform-conformance/)
  registra cenários de runtime entre clientes e workers;
- repositórios CLI e Python mantêm fixtures de requisições compartilhadas
  para operações cujos corpos semânticos são hoje comparados byte a byte;
- referências públicas das APIs Go, PHP, Rust e TypeScript e testes de release estabelecem
  os métodos adicionais suportados listados acima.

A existência de uma fixture compartilhada em dois repositórios não implica
que outros SDKs não tenham a operação. Da mesma forma, um endpoint comum
não implica que todo produto exponha o mesmo papel de operador ou worker.

## Adicionar ou estender uma interface de cliente {#adding-or-extending-a-client-surface}

Ao adicionar uma operação de CLI ou SDK:

1. Mantenha caminhos, métodos, campos semânticos, envelopes de payload e
   resultados de erro neutros em relação à linguagem.
2. Adicione evidências de requisições e runtime para cada cliente ou worker participante.
3. Documente sintaxes deliberadamente diferentes ou limites de papéis.
4. Identifique explicitamente os produtos sem suporte.
5. Trate serialização específica de linguagem, caminhos de arquivo, nomes
   de classe ou formatos de erro como bugs no contrato público.
