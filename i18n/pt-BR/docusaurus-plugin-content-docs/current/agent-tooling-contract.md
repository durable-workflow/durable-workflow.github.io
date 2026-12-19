---
sidebar_position: 9.3
title: Contrato de ferramentas para agentes
description: A API HTTP do Server, o JSON da CLI dw, os diagnósticos do Server, as exportações do Waterline e as fixtures de SDK formam um único contrato do Durable Workflow operável por máquina.
tags:
  - ai
  - agents
  - operations
keywords:
  - ferramentas para agentes do durable workflow
  - contrato de ferramentas de IA
  - diagnóstico de workflows para agentes
  - operações de workflow legíveis por máquina
---

# Contrato de ferramentas para agentes {#agent-tooling-contract}

O Durable Workflow torna a operação assistida por IA previsível ao expor os fatos do Server por contratos estáveis. Uma ferramenta não deve inferir o estado de um workflow a partir de HTML, tratar logs como fonte de verdade nem adivinhar qual comportamento do SDK corresponde a um comando da CLI. Ela deve ler a versão da documentação, descobrir o Server, chamar operações documentadas e relatar fatos nomeados.

Esta página define o formato de contrato que agentes, scripts, SDKs e qualquer ferramenta construída sobre eles devem preservar.

## Camadas do contrato {#contract-layers}

| Camada | Identificador estável | Expectativa do contrato |
| --- | --- | --- |
| Consulta à documentação | `llms.txt` e `llms-full.txt` canônicos acompanham a documentação estável 2.0. `llms-2.0.txt` e `llms-full-2.0.txt` são aliases fixados da mesma linha. | Use URLs canônicas para o trabalho de produto 2.0. Fixe `-1.x.txt` quando uma URL precisar nomear a linha 1.x arquivada, ou `-2.0.txt` quando um consumidor exigir uma URL com versão principal explícita. |
| Descoberta do Server | `GET /api/cluster/info`, `dw server:info --output=json`, `dw doctor --output=json` | Versão, manifestos de protocolo e capacidades, autenticação e compatibilidade do cliente são campos nomeados. |
| Operações de workflow | Rotas do plano de controle do Server; comandos JSON do `dw`; clientes dos SDKs Go, PHP, Python, Rust e TypeScript | Todo cliente relata id do workflow, id da execução, namespace, fila de tarefas, status do comando e campos de falha nomeados sem extrair dados de uma interface. |
| Diagnóstico | `dw debug workflow --output=json`, `dw workflow:history --output=json`, `dw task-queue:describe --output=json` | Fatos de execuções travadas, histórico, filas de tarefas, workers e compatibilidade são legíveis por máquina e limitados. |
| Evidência durável | Detalhe e exportação do histórico da execução selecionada no Waterline | Replay, esperas, temporizadores, linhagem, fonte de projeção, verificações de integridade, falhas duráveis e possibilidade de ação do operador vêm de estado tipado. |
| Paridade entre linguagens | Fixtures de requisições compartilhadas e testes de SDK | As operações compartilhadas do plano de controle mantêm o mesmo formato de requisição na CLI e nos SDKs. |

Cada camada deve funcionar sozinha. Juntas, dão a um agente contexto suficiente para fazer uma pequena alteração, prová-la e explicar o resultado.

## Design de ferramentas {#mcp-tool-design}

Uma ferramenta para agentes construída sobre o Server, como um script de encapsulamento ou a integração de agentes da própria aplicação, deve expor diretamente os conceitos do Durable Workflow:

- Use substantivos do produto como workflow, execução, fila de tarefas, agendamento, histórico, falha, worker, namespace e compatibilidade.
- Retorne identificadores estáveis e campos de status nomeados em vez de resumos só em prosa.
- Inclua arrays e prévias limitados para histórico, falhas e payloads, para que um cliente os inspecione sem baixar um rastro ilimitado.
- Separe descoberta de mutação. Um cliente deve poder perguntar o que existe e o que pode fazer antes de iniciar ou comandar um workflow.
- Encaminhe mutações pelas operações documentadas do Server, como `workflow:repair`, para que suas recusas continuem estruturadas.
- Use o papel do Server mais restrito que atenda: `viewer` para inspecionar, `operator` para comandos.
- Nunca inclua valores secretos, nomes de host de clientes nem credenciais de contas específicas em descrições de ferramentas ou metadados de resultados.

Os resultados devem citar fatos duráveis do workflow que uma pessoa possa reproduzir com `dw`, Waterline ou um SDK.

## Paridade entre comandos e SDKs {#command-and-sdk-parity}

A automação deve poder trocar de cliente sem desvio semântico:

| Família de operações | Sinal de paridade exigido |
| --- | --- |
| start, signal, update, query, repair, cancel, terminate, archive | Os corpos de requisição da CLI e do SDK seguem o formato documentado do plano de controle. |
| history, describe, list, result | As respostas preservam identificadores estáveis, nomes de status, carimbos de data/hora e campos de falha. |
| filas de tarefas e workers | Capacidade, leases, slots, compatibilidade e ids de worker continuam como fatos estruturados. |
| execução externa | Envelopes de entrada e resultado continuam neutros quanto à linguagem e carregam resultados de bridge nomeados. |

Ao adicionar um comando da CLI ou um método de SDK para uma ação do plano de controle, prefira uma fixture compartilhada ou um exemplo JSON documentado que outro cliente possa verificar. Tabelas para pessoas podem existir, mas JSON ou JSONL é o contrato de automação.

## Formato do relatório de diagnóstico {#diagnosis-report-shape}

Quando uma ferramenta explica uma execução com falha ou travada, o relatório deve incluir:

- versão da documentação e página de origem usada
- versão do Server
- comando ou método do SDK chamado
- id do workflow, id da execução, namespace e fila de tarefas
- status atual e resumo da última falha durável
- nomes de eventos recentes do histórico tipado
- esperas, temporizadores, tarefas ou leases de atividades externas pendentes
- fatos de compatibilidade de workers e filas de tarefas, quando disponíveis
- código de saída, status HTTP, erro de validação ou motivo de bloqueio nomeado
- se um reparo foi solicitado e se foi despachado, recusado ou desnecessário

Esse formato mantém os relatórios portáveis entre implantações do Server e todos os SDKs.

## Diagnosticar e reparar {#root-cause-and-remediation}

Use o contrato JSON da CLI `dw` e as rotas do plano de controle do Server para inspecionar e reparar uma execução:

```bash
dw debug workflow <workflow-id> --output=json
dw workflow:history <workflow-id> <run-id> --output=json
dw workflow:repair <workflow-id> --output=json
dw system:repair-status --output=json
dw system:repair-pass --output=json
```

Esses comandos são o contrato suportado para inspeção, mutação segura, diagnóstico e automação de reparos. Diagnostique antes de reparar e, depois de um reparo, leia de novo o status e o histórico da execução para confirmar a transição esperada.

## Limites para agentes {#guardrails-for-agents}

Permita que agentes automatizem a burocracia, não que contornem o modelo durável:

- Mantenha a orquestração do workflow determinística.
- Coloque E/S, aleatoriedade, chamadas a APIs externas e credenciais em atividades ou handlers externos.
- Use sinais, atualizações, consultas, agendamentos, temporizadores e fluxos de mensagens em vez de tabelas de estado improvisadas para controlar workflows.
- Trate a exportação de histórico do Waterline como evidência, não como API de mutação.
- Trate tabelas de banco de dados e rotas internas do Server como detalhes de implementação, a menos que a documentação pública as nomeie explicitamente.

A invariante continua legível por pessoas: workflows registram decisões duráveis, atividades fazem o trabalho sujeito a falhas e o replay precisa conseguir explicar o que aconteceu. O contrato de ferramentas dá aos agentes identificadores estáveis para o resto.

## Páginas relacionadas {#related-pages}

- [Desenvolvimento assistido por IA](./ai-assisted-development.md)
- [Ciclo de operação de agentes](./agent-operating-loop.md)
- [Capacidades de clientes e workers](./polyglot/cli-python-parity.md)
- [Referência da API HTTP do Server](./polyglot/server-api-reference.md)
- [Monitoramento](./monitoring.md)
