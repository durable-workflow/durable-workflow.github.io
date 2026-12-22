---
sidebar_position: 2
title: Modos de implantação
description: Execute o Durable Workflow em modo serviço com um Server sob sua administração e veja o que muda quando uma implantação Laravel integrada passa para ele.
tags:
  - deployment
  - server
  - laravel
  - polyglot
keywords:
  - modos de implantação Durable Workflow
  - modo serviço
  - migrar do modo integrado
---

# Modos de implantação {#deployment-modes}

O Durable Workflow é executado em modo serviço: aplicações e workers se
conectam por SDKs a um [Server sob sua administração](/docs/polyglot/server/),
que é dono do estado durável. O Server inclui o Waterline, a interface de
operação, a partir da 3.52.1. Ative-o com `DW_WATERLINE_ENABLED=true`.

A biblioteca Laravel integrada (`durable-workflow/workflow`), na qual uma
aplicação Laravel operava o runtime diretamente, está congelada: recebe
correções de segurança, mas não novos recursos. Equipes Laravel que migram uma
aplicação existente, a partir do Workflow v1 ou da biblioteca integrada, devem
seguir [Migre uma aplicação Laravel para o modo de serviço](/docs/laravel-adoption/), incluindo a
integração publicada do SDK PHP e seu fake de testes para Laravel.

## Escolha um runtime em modo serviço {#choose-a-service-mode-runtime}

| Runtime | Quem opera o estado durável | O que sua equipe executa | Comece aqui |
| --- | --- | --- | --- |
| Server sob sua administração | Sua equipe implanta, protege, escala, faz backup e atualiza o Server e sua persistência. | Server, clientes da aplicação e workers Go, PHP, Python, Rust ou TypeScript. Se quiser, ative a interface Waterline integrada ao Server. | [Server sob sua administração](/docs/polyglot/server/) |

## O que muda quando uma implantação integrada é migrada {#same-durable-model-different-boundary}

A biblioteca integrada e o modo serviço usam o mesmo núcleo v2. O que muda
quando uma implantação integrada existente passa para o modo serviço é a
fronteira de hospedagem, autenticação e transporte ao redor dele. O modo serviço
expõe o mesmo núcleo por APIs HTTP+JSON para o plano de controle e os workers.
Não há gRPC obrigatório nem um segundo mecanismo.

| Recurso | Modo integrado | Modo serviço | O que permanece igual |
| --- | --- | --- | --- |
| Modelo de workflow durável | A aplicação Laravel hospeda o pacote e grava o estado no runtime da aplicação. | Um Server sob sua administração mantém o estado do workflow por trás da API de serviço. | Identificadores de workflow e execução, histórico tipado, resultados de comandos, novas tentativas, regras de reparo e exportação de histórico seguem o mesmo contrato v2. |
| Plano de controle | Inícios e comandos vêm do código da aplicação ou das ferramentas locais de operação. | Inícios e comandos passam pela API do Server, CLI ou SDKs em HTTP+JSON, com autenticação e cabeçalhos de protocolo explícitos. Clientes PHP independentes de framework usam `DurableWorkflow\Client` do pacote `durable-workflow/sdk`. | Política de início duplicado, seleção de execução, identificadores de comando e resultados nomeados permanecem iguais. Envie os comandos seguintes ao runtime que aceitou o início. |
| Transporte dos workers | Workers de fila do Laravel executam tarefas de workflow e atividade na implantação da aplicação. | Workers se registram, fazem long polling, enviam heartbeats e concluem trabalho pelo protocolo HTTP+JSON. Workers PHP remotos usam `DurableWorkflow\Worker` do pacote `durable-workflow/sdk`. | Leases de tarefas, marcadores de compatibilidade, regras de replay e políticas de novas tentativas de atividades permanecem iguais. |
| Despacho padrão de tarefas | Normalmente, as tarefas são enviadas à fila Laravel no processo da aplicação. | O runtime de serviço usa despacho por polling para que workers externos encontrem trabalho por HTTP. Operadores de Server sob sua administração podem alterar esse padrão explicitamente. | O ciclo de tarefa pronta, adquirida e reparada e o modelo de tarefa durável permanecem iguais. |
| Chaves de tipos de workflow e atividade | Aliases PHP podem apontar para classes locais da aplicação. | Workers anunciam as chaves de tipos suportadas no registro. | As chaves públicas devem ser estáveis e independentes de linguagem. Nomes de classe PHP totalmente qualificados ou tipos PHP espelhados não devem ser o contrato público. |
| Ferramentas de operação | O pacote Waterline integrado ou as ferramentas locais leem o estado durável da aplicação Laravel no próprio processo. | Ative a interface Waterline integrada ao Server (3.52.1 e posteriores) com `DW_WATERLINE_ENABLED=true`. | Atributos de busca, memos, estado da execução, diagnóstico de filas e exportação de histórico são fatos duráveis no runtime que possui a execução. Waterline não combina runtimes nem namespaces. |
| Autenticação e isolamento | A aplicação Laravel define a autenticação de suas próprias rotas e sessões. | A seleção de namespace e os tokens de autenticação do Server são fronteiras obrigatórias da API. | Nomes de namespace, filas de tarefas, marcadores de compatibilidade e contrato fixo de payload Avro devem permanecer estáveis na transição. |
| Descoberta do runtime | A aplicação resolve serviços no processo ou pela configuração local. | Workers e clientes usam uma URL base remota explícita. | Não dependa de `APP_URL` ou `APP_KEY` compartilhados, de pressupostos sobre localhost nem de descoberta no mesmo container. |
| Migração | Execuções integradas existentes continuam onde começaram. | Novas execuções começam no Server de destino. | Não há migração automática de execuções em andamento entre modos. A exportação serve para auditoria e diagnóstico, não para importar estado vivo. |

## Comece com o modo serviço {#get-started}

- Um único Server pode atender várias aplicações e equipes.
- Workers, clientes do plano de controle e operadores podem usar qualquer
  linguagem suportada.
- Namespaces e tokens de autenticação criam uma fronteira remota explícita
  entre clientes e o mecanismo de workflow.
- Os nós do Server e os workers escalam de forma independente.
- O Waterline, integrado ao Server, é a interface de operação dos namespaces
  pertencentes ao Server.

Comece pelo [início rápido](/docs/quickstart/), depois por
[Server](/docs/polyglot/server/) e
[Implantações sob sua administração](/docs/deployment/). Em seguida, escolha o
[SDK Go](/docs/polyglot/go/), [SDK PHP](/docs/polyglot/php/),
[SDK Python](/docs/polyglot/python/), [SDK Rust](/docs/polyglot/rust/) ou
[SDK TypeScript](/docs/polyglot/typescript/). Operadores de Server podem consultar a
[Referência da API do Server](/docs/polyglot/server-api-reference/) e
[Monitoramento](/docs/monitoring#built-in-waterline) ao ativar a interface
Waterline integrada.

## Ferramentas de migração para modo serviço sob sua administração {#migration-tooling-to-self-hosted-service-mode}

O caminho suportado do modo integrado para serviço é a adoção em etapas, sem
transferência de estado de execuções em andamento:

- Siga [Migre uma aplicação Laravel para o modo de serviço](/docs/laravel-adoption/) para as
  mudanças na aplicação e
  [Migração do modo integrado para Server](/docs/polyglot/embedded-to-server)
  para a transição no lado do Server.
- Use `GET /api/cluster/info` para confirmar o build e as capacidades do
  Server de destino antes de mudar o tráfego.
- Use `POST /api/worker/register` e o protocolo de workers para verificar que
  workers externos atendem às chaves de tipos estáveis escolhidas.
- Use `GET /api/system/operator-metrics`, `dw worker:list` ou as telas de operação
  do Waterline para verificar o registro de workers e a cobertura da frota
  compatível antes de mudar o tráfego de produção.
- Consulte [Capacidades de clientes e workers](/docs/polyglot/cli-python-parity/)
  ao substituir chamadas locais do plano de controle por automação via Server.
- Use o Waterline ou a exportação de histórico nativa do Server como evidência de
  auditoria. As execuções existentes terminam no runtime de origem.

Três regras de migração são obrigatórias:

1. Execuções existentes permanecem no runtime onde começaram.
2. Novas execuções gerenciadas pelo Server usam chaves de tipos, namespaces,
   filas de tarefas e o contrato fixo de payload Avro estáveis desde a primeira
   etapa da transição.
3. Sinais, consultas, atualizações, reparos, cancelamentos, terminações e
   arquivamentos devem ir ao runtime que possui a execução de destino.

## Referências relacionadas {#related-references}

[Mover cargas entre runtimes](/docs/polyglot/runtime-migration/) explica como drenar a origem e direcionar novos inícios a um Server de destino.

- [Migre uma aplicação Laravel para o modo de serviço](/docs/laravel-adoption/)
- [Server](/docs/polyglot/server)
- [SDK PHP](/docs/polyglot/php)
- [Migração do modo integrado para Server](/docs/polyglot/embedded-to-server)
- [Referência de configuração do Server](/docs/polyglot/server-config-reference)
