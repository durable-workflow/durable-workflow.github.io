---
sidebar_position: 9.1
title: Ciclo de operação de agentes
description: Um roteiro para agentes de IA descobrirem, alterarem, executarem, diagnosticarem e repararem workflows em um Durable Workflow Server.
tags:
  - ai
  - agents
  - operations
keywords:
  - ciclo de agentes do durable workflow
  - depuração de workflows com IA
  - exportação de histórico do waterline
  - saída JSON do dw
---

# Ciclo de operação de agentes {#agent-operating-loop}

Fica mais fácil para agentes operarem o Durable Workflow quando cada etapa tem um identificador estável no Server. O ciclo abaixo começa com a mesma invariante que uma pessoa aprende e depois usa contratos legíveis por máquina para descoberta, execução, diagnóstico e reparo.

## 1. Use a linha de documentação certa {#1-use-the-right-docs-line}

Para o trabalho estável com 2.0, use o pacote canônico. Ele acompanha o mesmo caminho padrão sem versão que os leitores acessam pelo site público:

```text
https://durable-workflow.com/llms-full.txt
```

Use o pacote específico de 2.0 quando a própria URL precisar nomear a versão principal atual:

```text
https://durable-workflow.com/llms-full-2.0.txt
```

Use a fixação explícita 1.x apenas ao manter uma aplicação 1.x:

```text
https://durable-workflow.com/llms-full-1.x.txt
```

## 2. Descubra o Server {#2-discover-the-local-workflow-surface}

Conecte-se primeiro a um Server. Para trabalho local, `dw server:start-dev` executa um em `127.0.0.1:8080` sem outra configuração. Depois leia o que ele oferece:

```bash
dw doctor --output=json
dw server:info --output=json
dw workflow:list --output=json
dw task-queue:list --output=json
```

Esses comandos retornam a versão do Server, os manifestos de protocolo e capacidades, o contexto de namespace, a visibilidade dos workflows e a saúde das filas de tarefas. `GET /api/cluster/info` retorna os mesmos fatos por HTTP. Consulte o [índice de capacidades](./capabilities.md) do SDK em uso antes de depender de um recurso.

## 3. Faça a menor alteração {#3-make-the-smallest-change}

Ao editar código de workflow, preserve a fronteira durável:

- mantenha as decisões de orquestração no código do workflow
- coloque E/S, aleatoriedade, chamadas de rede e credenciais externas em atividades
- use sinais, atualizações, consultas, temporizadores e fluxos de mensagens em vez de tabelas improvisadas ou jobs de fila
- mantenha entradas repetidas de pessoas ou de IA em sinais ou atualizações, e saídas duráveis em [Workflow Streams](./polyglot/workflow-streams.md)

Essa fronteira importa mais que a linguagem. Os SDKs de Go, PHP, Python, Rust e TypeScript, o `dw` e os workers externos descrevem as mesmas operações do plano de controle.

Quando nenhuma edição de código é necessária, a etapa "alterar" pode ser uma escolha operacional explícita: escolher o tipo de workflow e a fila de tarefas, dar ao início um `--workflow-id` estável para que uma nova tentativa não inicie uma segunda execução, ou enviar com um `--request-id` a entrada de sinal ou atualização que o workflow aguarda.

## 4. Execute por identificadores estruturados {#4-run-through-structured-handles}

Use o identificador mais específico disponível:

| Tarefa | Identificador preferido |
| --- | --- |
| Iniciar ou comandar um workflow | `dw workflow:start`, `dw workflow:signal`, `dw workflow:update` ou o cliente do SDK |
| Aguardar um resultado | `dw workflow:describe <id> --output=json`, `dw workflow:update --wait=completed` ou o handle do SDK |
| Verificar compatibilidade | `dw server:info --output=json` e `/api/cluster/info` |
| Inspecionar a saúde de uma fila | `dw task-queue:describe <queue> --output=json` |
| Comparar interfaces de cliente e worker | [Capacidades de clientes e workers](./polyglot/cli-python-parity.md) |
| Implementar um worker em outra linguagem | [Protocolo de workers](./polyglot/worker-protocol.md) |
| Implementar um handler externo | [Interface de execução externa](./polyglot/external-execution.md) |

Prefira saídas JSON ou JSONL em ciclos de agentes. Tabelas de terminal são para pessoas.

## 5. Diagnostique antes de reparar {#5-diagnose-before-repairing}

Colete fatos antes de alterar código ou repetir comandos:

```bash
dw doctor --output=json
dw debug workflow <workflow-id> --output=json
dw workflow:history <workflow-id> <run-id> --output=json
dw task-queue:describe <queue> --output=json
```

`dw debug workflow` coleta em uma chamada o estado de execução, as tarefas de workflow e de atividade pendentes, o acúmulo e os pollers da fila de tarefas, as falhas recentes e os metadados de compatibilidade. Se o Waterline estiver ativado no Server, a exportação do histórico da execução selecionada acrescenta esperas, temporizadores, linhagem, metadados da fonte de projeção e verificações de integridade.

Com esses fatos, um agente diferencia um bug do workflow de um worker indisponível, uma credencial ausente, uma queda da fila de tarefas, um cliente incompatível ou uma ação pendente de um operador. Repare apenas quando os fatos apontarem para estado de tarefas travado, e não para o código ou para uma entrada ausente:

```bash
dw workflow:repair <workflow-id> --output=json
```

## 6. Relate com contratos {#6-report-with-contracts}

Os relatórios de agentes devem citar fatos estáveis, não capturas de tela:

- versão da documentação e pacote LLM usado
- versão do Server segundo `server:info` ou `/api/cluster/info`
- id do workflow, id da execução, namespace e fila de tarefas
- comando ou método do SDK chamado
- status JSON, código de saída ou motivo de falha nomeado
- se um reparo foi solicitado e qual foi o resultado
- eventos recentes do histórico tipado e a última falha durável

Esse formato de relatório é o mesmo para um Server de desenvolvimento local e para uma implantação de produção, seja qual for o SDK dos workers.

## 7. Verifique a alteração {#7-published-proof}

Depois de uma alteração ou reparo, execute de novo a descoberta e os identificadores de execução. Confirme que o status e o histórico da execução avançaram como esperado, que workers e filas de tarefas estão saudáveis e que a falha diagnosticada sumiu ou mudou como previsto. Relate o que foi verificado, não só o que foi tentado.

## Páginas relacionadas {#related-pages}

- [Desenvolvimento assistido por IA](./ai-assisted-development.md)
- [Contrato de ferramentas para agentes](./agent-tooling-contract.md)
- [Server independente](./polyglot/server.md)
- [Referência de comandos da CLI](./polyglot/cli-reference.md)
- [Protocolo de workers](./polyglot/worker-protocol.md)
- [Interface de execução externa](./polyglot/external-execution.md)
