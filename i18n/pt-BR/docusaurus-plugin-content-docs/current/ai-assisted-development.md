---
sidebar_position: 9
title: Desenvolvimento assistido por IA
description: Direcione agentes de programação para um Durable Workflow Server, sua API HTTP, o JSON da CLI dw, os SDKs e o Waterline em vez de capturas de tela e suposições.
tags:
  - ai
  - agents
  - llms
keywords:
  - documentação de IA do durable workflow
  - llms.txt
  - assistentes de programação com IA
---

# Desenvolvimento assistido por IA {#ai-assisted-development}

Um agente de programação trabalha melhor com o Durable Workflow quando conversa com um [Durable Workflow Server](/docs/polyglot/server/) por interfaces documentadas e legíveis por máquina: a API HTTP do Server, a saída JSON da CLI `dw`, os SDKs de Go, PHP, Python, Rust e TypeScript e o Waterline. Nenhum plugin ou servidor específico para agentes é necessário. Um agente que execute um comando de shell ou faça uma requisição HTTP pode usar tudo isso.

## Interfaces de consulta {#retrieval-surfaces}

Ancore o agente na documentação com estes artefatos para LLM:

| Interface | URL | Uso |
| --- | --- | --- |
| manifesto canônico | `https://durable-workflow.com/llms.txt` | Índice estável da documentação 2.0. Acompanha o caminho padrão sem versão da documentação. |
| pacote completo canônico | `https://durable-workflow.com/llms-full.txt` | Documentação em um único arquivo, correspondente ao manifesto canônico. |
| manifesto v1 | `https://durable-workflow.com/llms-1.x.txt` | Arquivo 1.x fixado por versão. |
| pacote completo v1 | `https://durable-workflow.com/llms-full-1.x.txt` | Pacote estável 1.x fixado por versão. |
| manifesto v2 | `https://durable-workflow.com/llms-2.0.txt` | Índice 2.0 fixado por versão, equivalente ao manifesto canônico. |
| pacote completo v2 | `https://durable-workflow.com/llms-full-2.0.txt` | Pacote 2.0 fixado por versão. |

Os prompts padrão de agentes devem buscar `/llms.txt` ou `/llms-full.txt` para o trabalho estável com 2.0. Fixe as URLs `-1.x.txt` apenas ao manter uma aplicação 1.x.

## Dê um Server ao agente {#give-the-agent-a-server}

Para trabalho local, `dw server:start-dev` executa o Server nativo com SQLite embutido em `127.0.0.1:8080`. Ele não precisa de Docker nem de instalação separada, cria o namespace padrão e aceita apenas endereços de loopback, então um agente pode iniciá-lo e descartá-lo com segurança. Os workers de SDK da aplicação rodam separadamente.

Para trabalhar com um Server implantado, salve-o como ambiente do `dw` e dê ao agente um token com o papel mais restrito que atenda à tarefa: `viewer` para inspecionar, `operator` para iniciar e comandar workflows. Depois confirme a conexão:

```bash
dw doctor --output=json
dw server:info --output=json
```

`dw doctor` informa a conexão resolvida, a autenticação e a compatibilidade entre cliente e Server como campos nomeados, para que o agente diferencie um problema de configuração de um problema do workflow antes de mudar qualquer coisa.

## Interfaces de operação {#operating-surfaces}

Os agentes devem preferir estas interfaces a capturas de tela ou texto livre:

- **API HTTP do Server.** `GET /api/cluster/info` publica a versão do Server, os manifestos de protocolo, as capacidades e o contrato de execução externa. A [referência da API HTTP do Server](/docs/polyglot/server-api-reference/) cobre as rotas do plano de controle.
- **CLI `dw`.** Todo comando aceita `--output=json` e retorna [códigos de saída estáveis](/docs/polyglot/cli#exit-codes). A [referência da CLI](/docs/polyglot/cli-reference/) os lista.
- **Clientes de SDK.** Os SDKs de Go, PHP, Python, Rust e TypeScript compartilham os contratos do plano de controle e de workers. [Capacidades de clientes e workers](/docs/polyglot/cli-python-parity/) mostra onde seus papéis diferem.
- **Waterline.** O Server pode servir o Waterline, a interface de operação. O detalhe da execução selecionada e a exportação de histórico trazem eventos de histórico tipados, esperas, temporizadores, linhagem, verificações de integridade e falhas duráveis. Use-o como evidência, não como API de mutação.
- **Esquemas de protocolo.** O [catálogo de especificações de protocolo](/docs/platform-protocol-specs/) publica os esquemas JSON dessas interfaces.

Quando um agente editar código de workflow, aponte-o para sinais ou atualizações para entradas repetidas de pessoas ou de IA e para [Workflow Streams](/docs/polyglot/workflow-streams/) para saídas duráveis, pela API pública do SDK escolhido.

O [ciclo de operação de agentes](/docs/agent-operating-loop) transforma essas interfaces em um roteiro repetível para descobrir, alterar, executar, diagnosticar e reparar. O [contrato de ferramentas para agentes](/docs/agent-tooling-contract) define como elas se encaixam.

## Fatos a coletar {#facts-to-collect}

Quando um agente precisar explicar um workflow travado, colete primeiro estes fatos:

1. `workflow_id` e `run_id`
2. status atual da execução e resumo da última falha
3. eventos recentes do histórico tipado
4. esperas, temporizadores e tarefas pendentes
5. saúde dos workers e das filas de tarefas
6. a versão do Server e a versão da documentação, usando `2.0` para o trabalho atual no produto

`dw debug workflow <workflow-id> --output=json` coleta a maioria deles em uma chamada. Esse conjunto basta para diferenciar um bug do workflow de um worker indisponível, uma credencial ausente, uma queda da fila de tarefas, um cliente incompatível ou uma ação pendente de um operador.

## Formato do prompt {#prompt-shape}

Dê aos agentes de programação restrições e identificadores explícitos:

```text
Use Durable Workflow docs from https://durable-workflow.com/llms-full.txt.
Work against the Durable Workflow Server configured in dw (run `dw doctor
--output=json` first), or start a local one with `dw server:start-dev`.
Use dw commands with --output=json, the Server HTTP API, and the SDK's
public client for discovery, starts, results, history, and repair.
Diagnose with `dw debug workflow` before repairing, and re-check status and
history afterwards. Never scrape Waterline or parse terminal tables.
```

O objetivo é simples: pessoas aprendem a invariante de workflow, atividade e replay, e as ferramentas operam o Server por contratos documentados em vez de comportamento deduzido.
