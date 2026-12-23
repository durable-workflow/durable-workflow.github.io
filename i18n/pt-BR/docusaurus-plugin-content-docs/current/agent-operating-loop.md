---
sidebar_position: 9.1
title: Use o Durable Workflow com um agente de programação
description: Dê a um agente de programação a documentação, um Server local e o comando dw, para que ele possa escrever, executar, depurar e reparar workflows sozinho.
tags:
  - ai
  - agents
  - operations
keywords:
  - agente do durable workflow
  - depuração de workflows com IA
  - llms.txt
  - saída JSON do dw
---

# Use o Durable Workflow com um agente de programação {#agent-operating-loop}

Um agente de programação pode escrever, iniciar e reparar workflows sozinho. Ele
precisa de três coisas: a documentação, um Server e o comando `dw`. Não há
plugin para instalar.

## Prepare o ambiente {#prompt-shape}

1. [Instale o `dw`](./polyglot/cli.mdx#install) na máquina em que o agente
   trabalha.
2. Coloque isto nas instruções do agente, por exemplo em `AGENTS.md` ou
   `CLAUDE.md`:

   ```text
   This project uses Durable Workflow.
   Documentation: https://durable-workflow.com/llms.txt lists all pages,
   https://durable-workflow.com/llms-full.txt has them in one file.

   - Start a local Server with `dw server:start-dev`. Connect `dw` to it once:
     `dw env:set local --server=http://127.0.0.1:8080 --token=dev-token --make-default`
   - Use `dw` with --output=json. Don't parse its tables or the web page.
   - Workflow code must do the same on every replay. Network calls, files, random
     values and the time belong in activities.
   - Give every start a --workflow-id, so that a second try can't start a second run.
   - When a workflow is stuck, run `dw debug workflow <workflow-id> --output=json`
     before you change or repair anything.
   - After a change, run the workflow again with a new --workflow-id, and check its
     status and history.
   ```

O Server de `dw server:start-dev` só pode ser acessado desta máquina. Se você
também o usa nela, dê ao agente um próprio com
`--data-dir=./agent-data --port=8081` e use essa porta na linha de
`dw env:set`. Suas atividades continuam fazendo o que fazem em qualquer lugar, então deixe o
agente usar contas de teste.

## Deixe-o trabalhar em um Server real {#2-discover-the-local-workflow-surface}

Dê ao agente um token próprio, com o menor papel que seja suficiente:

| Papel | O agente pode |
| --- | --- |
| `viewer` | Ver workflows, histórico e filas |
| `operator` | Também iniciar, cancelar e reparar workflows e enviar sinais a eles |

`dw doctor --output=json` informa se o endereço, o token e as versões estão
certos. Argumentos, resultados e mensagens de erro podem conter dados pessoais,
e o agente pode lê-los.

## O que ele usa {#4-run-through-structured-handles}

| Tarefa | Comando |
| --- | --- |
| Iniciar um workflow | `dw workflow:start --type=order --task-queue=orders --workflow-id=order-1042 --output=json` |
| Ver o status e o resultado dele | `dw workflow:describe order-1042 --output=json` |
| Responder a um workflow que está esperando | `dw workflow:signal order-1042 approve --output=json` |
| Descobrir por que ele está travado | `dw debug workflow order-1042 --output=json` |
| Ver cada etapa | `dw workflow:history order-1042 --output=json` |
| Ver se há workers | `dw task-queue:describe orders --output=json` |
| Tentar de novo uma etapa bloqueada, depois de corrigir o código | `dw workflow:repair order-1042 --output=json` |

Todos os comandos têm [códigos de saída](./polyglot/cli.mdx#exit-codes) fixos. A
[API HTTP](./polyglot/server-api-reference.md) pode fazer o mesmo.

## Quando o agente relata um problema {#6-report-with-contracts}

Peça fatos que você possa verificar: o ID do workflow e o da execução, o status,
o último erro, se há um worker escutando na fila, as versões do Server e do SDK
e o que o agente alterou. Com os IDs, você encontra a mesma execução no
[Waterline](./monitoring.md#built-in-waterline).

## Crie suas próprias ferramentas para agentes {#mcp-tool-design}

Se você colocar o Durable Workflow em ferramentas para um agente, por exemplo em
um servidor MCP:

- Separe consulta e alteração, com ferramentas e tokens diferentes.
- Retorne os IDs e os status com os nomes que o Server usa.
- Limite a quantidade de histórico que uma ferramenta retorna.
- Nunca coloque um token em uma descrição ou em um resultado.

Para executar um agente **como** workflow, para que ele sobreviva a uma queda
entre dois turnos, consulte [Padrões de workflow](./workflow-patterns.md).
