---
sidebar_position: 10
title: SDK TypeScript
description: Instale o SDK TypeScript, execute e teste um worker completo para um serviço real e veja o que é diferente em TypeScript.
tags:
  - TypeScript
  - SDK
  - workers
  - polyglot
keywords:
  - SDK TypeScript
  - '@durable-workflow/sdk'
  - worker TypeScript
  - workflow em Node.js
  - npm
---

# SDK TypeScript {#typescript-sdk}

Se você está começando, siga antes [Primeiros
passos](/docs/quickstart/#choose-one-language) e [Seu segundo
workflow](/docs/second-workflow/), ambos em TypeScript. Esta página traz um
worker completo para um serviço real e o que é diferente em TypeScript. A
[documentação do SDK de TypeScript](https://typescript.durable-workflow.com/)
tem todas as funções e todos os tipos.

## Instale {#install}

Em um diretório vazio, crie primeiro um projeto. Com `type=module`, o Node.js lê
seus arquivos como módulos ES:

```bash
npm init -y
npm pkg set type=module
%%artifact.typescriptNpmInstallCommand%%
```

| Ambiente de execução | O que roda nele |
| --- | --- |
| Node.js 22.18 ou mais recente, Bun, Deno | Workers e clientes |
| Cloudflare Workers, Vercel Edge Functions, navegadores | O cliente |

O Node.js executa arquivos TypeScript diretamente. Para o seu editor e para
verificar os tipos com `npx tsc`, instale dois pacotes e salve este arquivo:

```bash
npm install --save-dev typescript @types/node
```

```json title="tsconfig.json"
{
  "compilerOptions": {
    "module": "nodenext",
    "target": "es2023",
    "types": ["node"],
    "strict": true,
    "noEmit": true,
    "allowImportingTsExtensions": true,
    "erasableSyntaxOnly": true
  }
}
```

Se o seu build gera JavaScript, troque `noEmit` por `outDir`, e
`allowImportingTsExtensions` por `"rewriteRelativeImportExtensions": true`.

## Conecte e execute um worker {#worker}

Coloque o workflow e a definição da atividade dele em um só arquivo. Tanto os
workers quanto os clientes o importam:

```ts title="orders.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

export type Order = { order_id: string };

export const ship = defineActivity<[order: Order], string>('orders.ship', {
  startToCloseTimeout: 30,
  retryPolicy: { maxAttempts: 5, backoffSeconds: [2] },
});

export const processOrder = defineWorkflow('orders.process', async (ctx, order: Order) => {
  return await ctx.activity(ship, order);
});
```

O SDK não lê variáveis de ambiente por conta própria. Leia-as no seu programa,
com os [nomes que todos os SDKs usam](./sdk-environment.md):

```ts title="worker.ts"
import { implementActivity, Worker } from '@durable-workflow/sdk/worker';
import { processOrder, ship } from './orders.ts';

const worker = new Worker({
  endpoint: process.env.DURABLE_WORKFLOW_SERVER_URL ?? 'http://localhost:8080',
  token: process.env.DURABLE_WORKFLOW_AUTH_TOKEN,
  namespace: process.env.DURABLE_WORKFLOW_NAMESPACE ?? 'default',
  taskQueue: 'orders',
  workflows: [processOrder],
  activities: [
    implementActivity(ship, async (_ctx, order) => `label for ${order.order_id}`),
  ],
});

const stop = new AbortController();
process.once('SIGINT', () => stop.abort());
process.once('SIGTERM', () => stop.abort());
await worker.run({ signal: stop.signal });
```

Este programa inicia um pedido e espera o resultado dele:

```ts title="start.ts"
import { Client } from '@durable-workflow/sdk/client';
import { processOrder } from './orders.ts';

const client = new Client({
  endpoint: process.env.DURABLE_WORKFLOW_SERVER_URL ?? 'http://localhost:8080',
  token: process.env.DURABLE_WORKFLOW_AUTH_TOKEN,
  namespace: process.env.DURABLE_WORKFLOW_NAMESPACE ?? 'default',
});

const handle = await client.start(processOrder, {
  workflowId: 'order-1042',
  taskQueue: 'orders',
  args: [{ order_id: 'order-1042' }],
});
console.log(await handle.result());
```

Execute `node worker.ts` em um terminal e `node start.ts` em outro.

- **Nomes:** o que conta é `orders.process` e `orders.ship`. Você pode renomear
  as constantes, e um worker em outra linguagem pode usar os mesmos nomes.
- **Quanto roda ao mesmo tempo:** quatro tarefas de workflow e oito atividades,
  por padrão.
- **Parada:** ao receber Ctrl+C ou `SIGTERM`, o worker deixa de aceitar novas
  tarefas e dá 25 segundos para as atividades em andamento terminarem.
  `activityShutdownGraceMs` altera esse tempo. O tempo limite de parada do seu
  contêiner precisa ser maior que o do worker.

## Teste {#testing}

Este teste não precisa de um Server nem de um worker. Uma função substitui a
atividade, e uma espera como `ctx.sleep()` não leva tempo nenhum:

```ts title="orders.test.ts"
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { WorkflowTestEnvironment } from '@durable-workflow/sdk/testing';
import { processOrder, ship } from './orders.ts';

test('an order gets its label', async () => {
  const env = new WorkflowTestEnvironment();
  env.mockActivity(ship, (_ctx, order) => `label for ${order.order_id}`);

  const handle = await env.start(processOrder, { args: [{ order_id: 'order-7' }] });
  assert.equal(await handle.result(), 'label for order-7');
});
```

Execute-o com `node --test`. [Testes](../testing.md) mostra como testar sinais,
esperas longas e falhas, e como verificar código alterado com uma execução
registrada.

## O que é diferente em TypeScript {#differences}

### Código que aceita replay {#define}

Depois de um reinício, o worker executa seu workflow de novo desde o começo, com
os resultados registrados. Ele então precisa seguir as mesmas etapas na mesma
ordem. Em um workflow, escreva:

| Em vez de | Isto |
| --- | --- |
| `Date.now()`, `new Date()` | `ctx.now()` |
| `Math.random()`, `crypto.randomUUID()` | `await ctx.sideEffect(() => …)` |
| `setTimeout` | `await ctx.sleep(…)` |
| `fetch`, arquivos, um banco de dados | uma atividade |

`Promise.all`, `Promise.allSettled`, `Promise.race` e `Promise.any` funcionam com
etapas, e cada ramo pode ter várias. Use `ctx.all` ou `ctx.race` se você espera uma
condição, se as outras etapas devem ser canceladas quando uma falha ou se o
histórico deve dizer qual etapa venceu.

Antes de mudar as etapas de um workflow que tem execuções abertas, leia [Alterar
um workflow com execuções abertas](../features/versioning.md).

### Escreva `await` antes de cada etapa {#unhandled-rejections}

Se um workflow termina logo depois de uma etapa sem `await`, essa etapa não pode
mais ser executada. O SDK então faz a tarefa de workflow falhar, e o log do
worker informa a etapa e a linha dela. Corrija o código e reinicie o worker, e a
execução continua. O mesmo acontece quando você usa a promise de uma etapa como
se fosse o resultado, como em `` `Hello ${name}` ``. Se o workflow espera outra
coisa depois da etapa esquecida, ela talvez seja executada, e o log traz apenas
um aviso.

Se uma etapa pode ser omitida, por exemplo preencher um cache, escreva
`ctx.activity(warmUpCache, orderId).ignore()`. Não é certo que ela seja
executada: se o workflow terminar antes, a etapa é cancelada ou nem chega a
começar. Para iniciar um workflow filho e continuar sem o resultado dele, escreva
`ctx.child(sendInvoice, { args: [orderId] }).ignore()`. Use sempre `await` em uma etapa que precisa acontecer, como uma última
notificação.

Use `await` também nas funções `async` que você mesmo escreve. Se uma falhar e
nada tratar o erro dela, a tarefa de workflow falha, e o worker registra o erro
no log.

### Números e datas {#payloads}

Um `number` sem casas decimais chega às outras linguagens como um inteiro. Para
um valor como um preço de 7.0, envie `avroDouble(7)`. Um inteiro acima de 2^53
precisa da opção `longs: 'bigint'` no worker ou no cliente. Envie datas como
strings ISO 8601, porque um `Date` é recusado.

## Se algo não funcionar {#troubleshooting}

| O que você vê | O que fazer |
| --- | --- |
| `Cannot use import statement outside a module` | Execute `npm pkg set type=module`. |
| `HTTP 401 (unauthorized)` | Defina o token com que o Server foi iniciado. |
| `no answer from http://...` | Inicie o Server ou corrija o `endpoint` no seu código. |
| `HTTP 409 (instance_already_started)` | Inicie cada workflow com um novo `workflowId`. |
| `workflow "..." waits: no worker ...` | Inicie o worker. Se ele já está rodando, compare os nomes da mensagem com os seus: a `taskQueue` e o nome do workflow ou da atividade. |
| O cliente espera, e o worker mostra `workflow task failed` | Corrija o que a mensagem aponta e reinicie o worker. A execução continua sozinha. |
| `workflow task failed` com `NondeterminismError` | Você mudou o código de um workflow que tem execuções abertas. Mantenha para elas as etapas antigas com [`ctx.patched()`](../features/versioning.md) e reinicie o worker. [A execução continua sozinha](../features/versioning.md#blocked-run). |
| O worker mostra `activity attempt failed` | `next` na mensagem informa se haverá outra tentativa. A `retryPolicy` da atividade define quantas ela tem. |

## Mais na documentação do SDK de TypeScript {#more}

| Você quer saber | Página |
| --- | --- |
| Todas as operações de um workflow, com um exemplo | [`WorkflowContext`](https://typescript.durable-workflow.com/api/sdk/workflow/WorkflowContext/) |
| Como iniciar e encontrar execuções, agendamentos e namespaces | [`Client`](https://typescript.durable-workflow.com/api/sdk/client/Client/) |
| Sinais, consultas e atualizações para uma execução | [`WorkflowHandle`](https://typescript.durable-workflow.com/api/sdk/client/WorkflowHandle/) |
| As configurações de um worker | [`WorkerOptions`](https://typescript.durable-workflow.com/api/sdk/worker/WorkerOptions/) |
| As retentativas e os limites de tempo de uma atividade | [`ActivityOptions`](https://typescript.durable-workflow.com/api/sdk/workflow/ActivityOptions/) |
| Os heartbeats em atividades longas | [`ActivityContext`](https://typescript.durable-workflow.com/api/sdk/worker/ActivityContext/#heartbeat) |
| Como desfazer etapas concluídas | [`Saga`](https://typescript.durable-workflow.com/api/sdk/workflow/Saga/) |
| Como testar sem um Server e fazer o replay de execuções registradas | [`testing`](https://typescript.durable-workflow.com/api/sdk/testing/) |

O que funciona do mesmo jeito em todas as linguagens, como sinais,
temporizadores e workflows filhos, está em [Criar
workflows](../defining-workflows/workflows.md), com exemplos em TypeScript. [O
que cada SDK suporta](../capabilities.md) mostra o que o TypeScript não tem.

## Experimentar a Sample App {#try-the-sample-app}

[`typescript-fastify`](https://github.com/durable-workflow/sample-app/tree/main/apps/typescript-fastify)
é uma aplicação [Fastify](https://fastify.dev). Em um clone da Sample App:

```bash
scripts/dev typescript-fastify
```
