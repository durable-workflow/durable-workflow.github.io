---
sidebar_position: 10
title: TypeScript SDK
description: Instale o SDK TypeScript de primeira parte, escreva workflows como funções async reproduzidas, execute workers e inicie workflows a partir de um cliente.
tags:
  - TypeScript
  - SDK
  - workers
  - polyglot
keywords:
  - SDK TypeScript
  - "@durable-workflow/sdk"
  - worker TypeScript
  - workflow em Node.js
  - npm
---

# TypeScript SDK {#typescript-sdk}

`@durable-workflow/sdk` é o SDK TypeScript de primeira parte de cliente e
worker para o Durable Workflow Server. Workflows são funções `async` comuns que
o worker reproduz a partir do histórico durável. Workflows, atividades, sinais,
consultas e atualizações têm nomes de wire explícitos, e os payloads usam o
envelope Avro compartilhado, então workers TypeScript trocam entradas e
resultados com workers Go, PHP, Python e Rust.

O pacote é composto de módulos ES simples com declarações TypeScript. Ele não
tem dependências em tempo de execução, sandbox, addon nativo nem decorators.

- [Pacote no npm](https://www.npmjs.com/package/@durable-workflow/sdk)
- [Repositório do código-fonte](https://github.com/durable-workflow/sdk-typescript)
- [Referência da API](https://typescript.durable-workflow.com/), gerada para
  cada ponto de entrada

É sua primeira vez com o Durable Workflow? Siga antes o guia
[Primeiros passos](/docs/quickstart/#choose-one-language). Ele inicia um Server e
executa um programa TypeScript completo em poucos minutos. Depois,
[Seu segundo workflow](/docs/second-workflow/) acrescenta retentativas, um sinal,
um reinício do worker e uma mudança no código.

## Experimentar a Sample App {#try-the-sample-app}

A aplicação [`typescript-fastify`](https://github.com/durable-workflow/sample-app/tree/main/apps/typescript-fastify) da Sample App é uma
aplicação [Fastify](https://fastify.dev) que executa seu workflow com o SDK TypeScript. Clone a Sample App ou
[abra-a no GitHub Codespaces](https://codespaces.new/durable-workflow/sample-app?quickstart=1&ref=main)
e execute:

<!-- docs-example id="sdk.typescript.sample-app-typescript-fastify" -->
```bash
scripts/dev typescript-fastify
```

O comando inicia um Server e um Waterline locais e, em seguida, a aplicação e
seu worker. O README da aplicação lista os arquivos para ler primeiro, e
`scripts/dev test typescript-fastify` executa nela o cenário compartilhado de aprovação de pedidos.

## Instalação {#install}

Em um diretório vazio, crie primeiro um projeto. Com `type=module`, o Node.js lê
seus arquivos como módulos ES:

```bash
npm init -y
npm pkg set type=module
```

Instale a versão estável:

```bash
%%artifact.typescriptNpmInstallCommand%%
```

O SDK usa apenas APIs web (`fetch`, `AbortSignal`, `TextDecoder` e Web
Crypto), então funciona em vários runtimes:

| Runtime | O que executa |
| --- | --- |
| Node.js 22.18 ou mais recente | Workers e clientes. Node.js 22.18 é a primeira versão 22.x que remove tipos por padrão, então `node worker.ts` executa um arquivo TypeScript diretamente. |
| Bun e Deno | Workers e clientes. |
| Cloudflare Workers, Vercel Edge Functions e navegadores | Os pontos de entrada do cliente e dos workflows, que são empacotados sem módulos internos do Node.js. |

Projetos TypeScript precisam de `moduleResolution` definido como `nodenext`,
`node16` ou `bundler`, que leem o mapa `exports` do pacote. Código CommonJS
pode carregar o pacote com `require()`.

O Node.js executa arquivos TypeScript sem um `tsconfig.json`. Para o seu editor e
para verificar os tipos com `npx tsc`, instale dois pacotes e salve este arquivo:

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

Se o seu projeto tem um build que gera JavaScript, substitua `noEmit` por
`outDir` e `allowImportingTsExtensions` por
`"rewriteRelativeImportExtensions": true`.

Cada parte do SDK tem seu próprio ponto de entrada:

| Importação | Para |
| --- | --- |
| `@durable-workflow/sdk/workflow` | Definir workflows, atividades, sinais, consultas e atualizações, e escrever código de workflow com `WorkflowContext` |
| `@durable-workflow/sdk/worker` | Executar um worker e implementar atividades |
| `@durable-workflow/sdk/client` | Iniciar workflows e enviar a eles sinais, consultas e atualizações |
| `@durable-workflow/sdk/testing` | Testar um workflow sem Server e reproduzir históricos gravados |
| `@durable-workflow/sdk` | Tudo acima, mais o codec de payloads e `ApplicationFailure` |

O SDK fala o protocolo de worker `1.20` e a versão `2` do plano de controle, então precisa de um
Server que anuncie o protocolo de worker `1.20` ou mais recente. Um worker envia `1.21` apenas nas
requisições que levam um [build de destino de continue-as-new](#continue-as-new), e usa `1.24` para
as tarefas de workflow de um worker com [patches
preparados](../features/versioning.md#staged-patches). A [Platform Conformance
Suite](/docs/platform-conformance/) registra o Server com o qual cada versão é qualificada, e a
página [Quais versões funcionam juntas](/docs/compatibility/) lista as versões suportadas.

O SDK não lê variáveis de ambiente. Passe a URL do Server, o token e o
namespace para `Worker` e `Client`. Aplicações que os leem do ambiente devem
usar os [nomes compartilhados por todos os SDKs](./sdk-environment.md).

## Definir workflows e atividades {#define}

Um workflow é uma função `async` que recebe um `WorkflowContext` e seus
argumentos. Uma referência de atividade nomeia uma atividade e os tipos de seus
argumentos e resultado; o worker fornece a implementação.

```ts title="workflows.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

// Wire names are explicit strings, shared with workers in any language.
export const charge = defineActivity<[orderId: string, amount: number], string>('orders.charge', {
  startToCloseTimeout: 30,
  retryPolicy: { maxAttempts: 5, backoffSeconds: [1, 5, 30] },
});

export const fulfil = defineWorkflow('orders.fulfil', async (ctx, orderId: string, amount: number) => {
  const receipt = await ctx.activity(charge, orderId, amount);
  await ctx.sleep(5); // a durable timer, in whole seconds
  return { orderId, receipt };
});
```

Cada workflow, atividade, sinal, consulta e atualização recebe um nome de wire
de 1 a 255 caracteres, sem caracteres de controle nem espaços no início ou no
fim. O SDK nunca lê `Function.name`, então minificadores e bundlers não podem
alterar um nome de wire.

O código de workflow roda sem sandbox, e o worker o reproduz a partir do
histórico em cada tarefa. Mantenha-o determinístico:

- Chame sistemas externos a partir de atividades, não do código de workflow.
- Espere com `ctx.sleep()` e `ctx.condition()`, não com `setTimeout`.
- Registre valores como números aleatórios ou IDs com `ctx.sideEffect()`.
- Leia o horário com `ctx.now()`, não com `Date.now()`. Veja
  [Tempo do workflow](#workflow-time).

Execute chamadas duráveis concorrentes somente pelos combinadores do SDK
([`ctx.all()`, `ctx.race()` e os demais](#parallel-groups)). O worker recusa
uma tarefa que aguarda duas ou mais chamadas duráveis por meio de
`Promise.all()` ou `Promise.race()`, com a recusa `ungrouped_concurrent_await`,
porque a ordem delas dependeria então do tempo.

## Executar um worker {#worker}

Um worker consulta uma fila de tarefas, reproduz os workflows que registra e
executa as atividades que implementa.

```ts title="worker.ts"
import { implementActivity, Worker } from '@durable-workflow/sdk/worker';
import { charge, fulfil } from './workflows.ts';

const worker = new Worker({
  endpoint: 'http://localhost:8080',
  token: process.env.DW_WORKER_TOKEN,
  namespace: 'default',
  taskQueue: 'orders',
  workflows: [fulfil],
  activities: [
    implementActivity(charge, async (ctx, orderId, amount) => {
      await ctx.heartbeat({ message: 'charging' });
      ctx.signal.throwIfAborted();
      return `receipt-${orderId}-${amount}`;
    }),
  ],
});

const shutdown = new AbortController();
process.once('SIGINT', () => shutdown.abort()); // Ctrl+C
process.once('SIGTERM', () => shutdown.abort());
await worker.run({ signal: shutdown.signal });
```

`worker.run()` registra o worker com seu runtime (`typescript`), a versão do
SDK, o `buildId` opcional, os nomes de wire e os sinais, consultas e
atualizações que cada workflow declara. Depois consulta a fila até o sinal ser
abortado. No desligamento, conclui o trabalho em andamento e cancela o
registro. Um worker a quem o Server responde com
`unsupported_protocol_version` para, porque tentar de novo não resolve. Ele também
para se o token for recusado com `401` ou `403` na inicialização. Se isso
acontecer depois, ele registra um erro e continua tentando; ele para quando um tipo
de requisição tiver sido recusado por `refusedTokenTimeout` segundos.

As opções do worker incluem:

| Opção | Padrão | Significado |
| --- | --- | --- |
| `maxConcurrentWorkflowTasks` | `4` | Tarefas de workflow que o worker executa ao mesmo tempo. |
| `maxConcurrentActivityTasks` | `8` | Tarefas de atividade que o worker executa ao mesmo tempo. |
| `stickyCacheSize` | `100` | Execuções aquecidas mantidas neste processo entre tarefas. `0` não mantém nenhuma e desativa a [execução sticky](../features/sticky-execution.md). |
| `stickyCacheTtlSeconds` | `300` | Por quanto tempo o Server trata este worker como o dono sticky de uma execução depois de uma tarefa, de 1 a 3.600 segundos. |
| `workerSessions` | desligado | Mantém [sessões de worker](#worker-sessions). `true`, ou `capabilities` e `maxConcurrentSessions` (10). |
| `supportedPatchIds` | desligado | Os [patches preparados](../features/versioning.md#staged-patches) que o código deste worker suporta. |
| `buildId` | | O build ID que o worker registra, para [rollouts por build ID](./worker-build-id-rollout.md). |
| `longs` | `'number'` | `'bigint'` decodifica cada long Avro como `bigint`. |
| `externalPayloads` | desligado | Descarrega payloads grandes; veja [Payloads](#payloads). |
| `unhandledRejections` | `'task'` | O que acontece quando o código de um workflow ou de uma atividade deixa para trás uma promise rejeitada. Veja [Rejeições não tratadas](#unhandled-rejections). |
| `activityShutdownGraceMs` | `25000` | Quantos milissegundos as atividades em execução têm para terminar quando o worker é encerrado. Veja o parágrafo abaixo da tabela. |
| `refusedTokenTimeout` | `300` | Por quantos segundos um worker em execução continua tentando quando o Server recusa o token. `0` para na primeira recusa. |
| `changedArguments` | `'off'` | O que acontece quando o código alterado dá a um passo gravado [outros argumentos](../features/versioning.md#test). `'warn'` registra isso no log, e `'block'` interrompe a execução até que você a repare. |
| `logger` | | Recebe os eventos `debug`, `info`, `warn` e `error` do worker e os registros de `ctx.logger` do código de workflow. Por padrão, tudo exceto `debug` vai para a saída de erro padrão. `{}` não imprime nada. |

Quando o worker é encerrado, as atividades em execução têm 25 segundos para
terminar. Depois disso, o `ctx.signal` delas é abortado. Se uma atividade parar por
causa disso, ela falha, e a política de novas tentativas decide se ela é executada de novo. Se
não for, o workflow vê a falha e uma saga compensa. Altere o tempo com
`activityShutdownGraceMs` e mantenha-o alguns segundos abaixo do tempo após o qual
sua plataforma mata o processo. No Kubernetes, é `terminationGracePeriodSeconds`,
30 segundos por padrão.

O resultado de uma atividade concluída ainda precisa chegar ao Server. Se o Server
não responder enquanto o worker é encerrado, o worker repete o envio até que os 25
segundos acabem. Para uma atividade concluída no último momento, ele continua por
até 5 segundos a mais. Se o resultado se perder, o worker
registra no log a atividade, o workflow dela e a tentativa, e `worker.run()`
rejeita com um `ActivityOutcomesLostError`, então o processo termina com um erro.
O Server então executa a atividade de novo, se a política de novas tentativas dela
permitir outra tentativa.

O worker mantém execuções aquecidas em um cache local do processo com tamanho
limitado. Quando ele pega a próxima tarefa de uma execução, o Server envia
apenas os eventos registrados desde então. Qualquer outro worker da fila também
pode pegar essa tarefa, e nesse caso reproduz o histórico inteiro.

### Rejeições não tratadas {#unhandled-rejections}

Aguarde cada promise que o seu código cria ou adicione um `catch`. Por padrão, o
Node.js encerra o processo quando uma promise é rejeitada e nada trata a
rejeição. O worker evita isso para o código que executa. Ele registra o erro com
a pilha, e somente a tarefa de origem falha:

- **Código de workflow:** a tarefa de workflow falha. O Server a oferece de novo
  com um intervalo crescente, então a execução continua assim que você implantar
  uma versão corrigida.
- **Código de atividade:** se a função ainda estiver em execução, a
  tentativa falha, e a política de novas tentativas da atividade decide se a
  atividade é executada de novo. Uma rejeição posterior chega ao Node.js, que
  encerra o processo.

Isso também acontece quando o workflow espera antes por outra coisa. Aqui, nada
trata a rejeição de `p` durante a espera:

```ts title="late-catch.ts"
import { defineWorkflow, type WorkflowContext } from '@durable-workflow/sdk';

async function reserve(ctx: WorkflowContext): Promise<void> {
  throw new Error('out of stock');
}

export const lateCatch = defineWorkflow('late-catch', async (ctx) => {
  const p = reserve(ctx);
  await ctx.sleep(1);
  await p; // too late
});
```

Inicie a função depois da espera ou adicione um `catch` à promise
imediatamente. Uma promise retornada por um método de `ctx`, como
`ctx.activity()`, não precisa de nenhum dos dois.

As rejeições no restante do processo chegam ao Node.js como de costume. Com
`unhandledRejections: 'process'`, as do worker também chegam. Um erro lançado em
um callback de `setTimeout` ou de evento não é uma rejeição e sempre encerra o
processo.

## Atividades {#activities}

`implementActivity(reference, fn)` associa uma implementação a uma referência
de atividade. A função recebe um `ActivityContext` e os argumentos da
atividade:

- `ctx.info` tem o tipo da atividade, o número da tentativa, a fila de tarefas,
  o ID, o run ID e o tipo do workflow chamador, e uma `idempotencyKey` para
  chamadas posteriores.
- `ctx.signal` é um `AbortSignal` que é abortado quando a atividade é
  cancelada, o worker é desligado, seu lease é perdido ou o tempo dela se
  esgota. Passe-o para `fetch` e outras chamadas canceláveis.
- `ctx.heartbeat(progress)` registra o progresso (`message`, `current`,
  `total`, `unit`, `details`) e evita que um timeout de heartbeat expire.
- `ctx.lastHeartbeatCheckpoint()` retorna os últimos detalhes de heartbeat que
  uma tentativa anterior registrou, para que uma nova tentativa possa retomar a
  partir deles, ou `null` em uma primeira tentativa e em uma nova tentativa
  cujas tentativas anteriores não registraram detalhes.

Lance `ApplicationFailure` para informar um tipo de falha portável, uma flag de
não repetível e detalhes. Os outros SDKs veem o mesmo tipo e a mesma mensagem.
Para informar ao workflow por que isso aconteceu, veja
[Causas de falhas](#failure-causes).

```ts title="activities.ts"
import { ApplicationFailure } from '@durable-workflow/sdk';
import { defineActivity } from '@durable-workflow/sdk/workflow';
import { implementActivity } from '@durable-workflow/sdk/worker';

export const reserve = defineActivity<[sku: string, quantity: number], string>('inventory.reserve', {
  scheduleToCloseTimeout: 600,
  heartbeatTimeout: 30,
  retryPolicy: { maxAttempts: 3, nonRetryableErrorTypes: ['OutOfStock'] },
});

export const reserveActivity = implementActivity(reserve, async (ctx, sku, quantity) => {
  const response = await fetch(`https://inventory.example.com/reserve/${sku}`, {
    method: 'POST',
    headers: { 'Idempotency-Key': ctx.info.idempotencyKey ?? ctx.info.activityExecutionId },
    body: JSON.stringify({ quantity }),
    signal: ctx.signal,
  });
  if (response.status === 409) {
    throw ApplicationFailure.nonRetryable(`${sku} is out of stock`, 'OutOfStock', { sku });
  }
  const { reservationId } = (await response.json()) as { reservationId: string };
  return reservationId;
});
```

O worker declara `activity_heartbeat_resume` quando o Server o anuncia
(Native 3.71.0 e posteriores), e o Server então leva o checkpoint na
reivindicação de cada nova tentativa. O checkpoint tem `details()`, que
retorna uma cópia nova, e `acknowledgedAt`, o horário em que o Server
registrou o heartbeat. Quando a reivindicação não traz nenhuma informação de
checkpoint, o que sempre acontece em uma atividade local,
`lastHeartbeatCheckpoint()` lança `ActivityHeartbeatResumeUnavailable`.

```ts title="resume.ts"
import { defineActivity } from '@durable-workflow/sdk/workflow';
import { implementActivity } from '@durable-workflow/sdk/worker';

export const importRows = defineActivity<[rows: string[]], number>('imports.import-rows', {
  startToCloseTimeout: 3_600,
  heartbeatTimeout: 30,
  retryPolicy: { maxAttempts: 5 },
});

export const importRowsActivity = implementActivity(importRows, async (ctx, rows) => {
  const details = ctx.lastHeartbeatCheckpoint()?.details();
  const start = details !== undefined && !Array.isArray(details) && typeof details['next'] === 'number' ? details['next'] : 0;
  for (let index = start; index < rows.length; index++) {
    // Write rows[index] idempotently, then record the next row to import.
    await ctx.heartbeat({ current: index + 1, total: rows.length, details: { next: index + 1 } });
  }
  return rows.length;
});
```

Veja [Retome a partir do último heartbeat](../features/heartbeats.md#acknowledged-checkpoint).

As opções de atividade são em segundos inteiros. Defina-as na referência com
`defineActivity(name, options)` ou para uma chamada com
`withActivityOptions(reference, options)`:

| Opção | Campo do Server |
| --- | --- |
| `taskQueue` | `queue` |
| `startToCloseTimeout` | `start_to_close_timeout` |
| `scheduleToStartTimeout` | `schedule_to_start_timeout` |
| `scheduleToCloseTimeout` | `schedule_to_close_timeout` |
| `heartbeatTimeout` | `heartbeat_timeout` |
| `retryPolicy` (`maxAttempts`, `backoffSeconds`, `nonRetryableErrorTypes`) | `retry_policy` |
| `cancellationPolicy` (`try_cancel`, `wait_cancellation_completed`, `abandon`) | `cancellation_policy` |
| `workerSession` | `worker_session`; veja [Sessões de worker](#worker-sessions) |

[Opções de atividade entre SDKs](../defining-workflows/activities.md#options) as compara com as dos
outros SDKs.
Sem uma política de novas tentativas, uma atividade tem
[uma única tentativa](../defining-workflows/activities.md#options).

### Causas de falhas {#failure-causes}

Dê a um `ApplicationFailure` uma `FailureCause` como `cause`. Essa causa pode ter,
por sua vez, a própria causa, e assim por diante. O workflow encontra os tipos e as
mensagens de todas elas em `causes` do `ActivityFailure` que captura, com a causa
imediata primeiro:

```ts title="ledger.ts"
import { ApplicationFailure, FailureCause } from '@durable-workflow/sdk';
import { implementActivity } from '@durable-workflow/sdk/worker';
import { ActivityFailure, defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

export const post = defineActivity<[entry: string], void>('ledger.post', { startToCloseTimeout: 30 });

export const postActivity = implementActivity(post, async () => {
  const reset = new FailureCause('Connection reset', { type: 'ledger.connection_reset' });
  const busy = new FailureCause('Storage is busy', { type: 'ledger.storage_busy', cause: reset });
  throw new ApplicationFailure('The entry was not posted', { type: 'ledger.not_posted', cause: busy });
});

export const book = defineWorkflow('ledger.book', async (ctx, entry: string) => {
  try {
    await ctx.activity(post, entry);
    return 'posted';
  } catch (error) {
    if (error instanceof ActivityFailure && error.causes.some((cause) => cause.type === 'ledger.storage_busy')) {
      return 'try again later';
    }
    throw error;
  }
});
```

As causas nunca influenciam as novas tentativas. Elas precisam de uma configuração do
Server que vem desativada por padrão; sem essa configuração, a falha chega sem as
causas. Uma `cause` de outro tipo fica no worker, e as causas de uma atividade
local não são enviadas. Veja
[Cadeias de causas de falhas de atividade](/docs/failures-and-recovery#activity-failure-cause-chains).

### Atividades locais {#local-activities}

`ctx.localActivity(reference, ...args)` executa uma atividade curta dentro do
worker de workflows durante a tarefa de workflow, sem tarefa de atividade. Ela
precisa da capacidade `local_activities` do Server. Uma atividade local roda
apenas no escopo raiz e fora dos combinadores, e não aceita `taskQueue` nem
`scheduleToStartTimeout`. Cada nova tentativa aguarda seu backoff mantendo a
tarefa de workflow, e um worker perdido executa a atividade de novo a partir da
tentativa 1, então mantenha as atividades locais curtas e idempotentes. Use
`ctx.activity()` para agendas de novas tentativas longas.

### Sessões de worker {#worker-sessions}

Uma [sessão de worker](../features/worker-sessions.md) executa uma série de
atividades no único worker que mantém o lease dela. Defina `workerSession` nas
opções de cada atividade e `workerSessions` nos workers, inclusive nos que
executam o workflow. Os campos da sessão são `id`, `taskQueue`, `requirements`,
`leaseSeconds`, `ttlSeconds` e `maxConcurrentActivities`. `mustExist: true`
executa a atividade somente em uma sessão que já existe, e `noReacquire: true`
impede que outro worker assuma a sessão.

O worker renova suas sessões, inclusive durante a drenagem, e as fecha ao ser
desligado. Em uma atividade, `ctx.info.workerSessionId` identifica a sessão, e
`ctx.closeWorkerSession(reason)` a fecha antes que o resultado da tentativa
seja informado. Se o worker perder a sessão, `ctx.signal` é abortado com o
motivo `session_lost`. `client.workerSessions()` lista as sessões do namespace,
e `client.workerSession(id)` descreve uma delas.

## Iniciar um workflow com o cliente {#client}

`Client` é o cliente do plano de controle. Ele inicia workflows e retorna um
`WorkflowHandle` vinculado à execução.

```ts title="client.ts"
import { Client } from '@durable-workflow/sdk/client';
import { fulfil } from './workflows.ts';

const client = new Client({ endpoint: 'http://localhost:8080', token: process.env.DW_OPERATOR_TOKEN });
const orderId = `order-${crypto.randomUUID().slice(0, 8)}`;

const handle = await client.start(fulfil, {
  workflowId: orderId, // each workflow ID can be used once
  taskQueue: 'orders', // the worker's task queue
  args: [orderId, 1999],
  executionTimeoutSeconds: 86_400,
});
const { receipt } = await handle.result();
console.log(receipt); // receipt-order-…-1999

const description = await handle.describe();
console.log(description.status, description.runId);
```

Para executar os dois arquivos com o Server local de
[Primeiros passos](/docs/quickstart/), inicie o worker em um terminal. Ctrl+C o
encerra:

```bash
DW_WORKER_TOKEN=dev-token node worker.ts
```

Inicie o cliente em outro. Ele imprime o recibo depois de cerca de cinco segundos:

```bash
DW_OPERATOR_TOKEN=dev-token node client.ts
```

`client.start()` também aceita `runTimeoutSeconds`, `timeoutCleanupSeconds`
(veja [Limpeza acionada pelo prazo](#timeout-cleanup)), `duplicatePolicy`,
`businessKey`, `memo` e `searchAttributes`. Com `duplicatePolicy: 'fail'`, o
padrão, um segundo início com o mesmo ID de workflow é recusado com um
`ServerError` cujo `reason` é `instance_already_started`, mesmo depois que a
execução foi fechada. `'use-existing'` retorna a execução se ela ainda estiver
aberta. `handle.result()` espera o fim da execução, segue o continue-as-new
até a execução atual e lança `WorkflowFailedError` ou `WorkflowClosedError`
quando a execução não foi concluída. `client.handle(workflowId, runId?)`
retorna um handle para uma execução que outro processo iniciou.

`handle.result({ timeoutMs: 30_000 })` para de esperar após 30 segundos com um
`ResultTimeoutError`. A execução continua. Quando nenhum worker da fila de tarefas
executa o workflow ou a próxima atividade, muitas vezes por causa de um nome digitado
errado, o cliente mostra um aviso após 5 segundos e mais uma vez após 30. A opção
`logger` de `Client` envia o aviso para outro lugar.

Um handle também cancela e encerra a execução, lê seu histórico com
`handle.history()`, acrescenta mensagens aos seus
[fluxos de mensagens](#message-streams) e faz o
[redrive e o reparo](#redrive-and-repair) dela. `client.createSchedule()` cria
um agendamento e retorna um `ScheduleHandle` que o descreve, atualiza, pausa,
retoma, dispara, preenche retroativamente e exclui, e lê o histórico de
auditoria dele com `history()`.

### Listar workflows {#list-workflows}

`client.listWorkflows()` lê uma página das execuções do namespace, das mais
recentes para as mais antigas, e `client.workflows()` percorre todas as páginas
como um iterador assíncrono:

```ts title="list.ts"
import { Client } from '@durable-workflow/sdk/client';

const client = new Client({ endpoint: 'http://localhost:8080', token: process.env.DW_OPERATOR_TOKEN });

const page = await client.listWorkflows({
  query: 'WorkflowType = "orders.fulfil" AND OrderStage = "packed"',
  pageSize: 50,
});
for (const run of page.workflows) {
  console.log(run.workflowId, run.runId, run.status, run.searchAttributes['OrderStage']);
}
console.log(page.nextPageToken); // null on the last page

for await (const run of client.workflows({ workflowType: 'orders.fulfil', status: 'running' })) {
  console.log(run.workflowId, run.startedAt);
}
```

`query` é uma [consulta de visibilidade](./visibility-query-language.md) sobre
os campos da execução e os atributos de busca registrados; um termo simples
corresponde, em vez disso, a IDs de workflow e chaves de negócio. `status` é
`running`, `completed`, `failed`, `cancelled` ou `terminated`, e `pageSize` vai
de 1 a 200 (o padrão do Server é 50). Passe de volta o `nextPageToken` de uma
página com os mesmos filtros para ler a página seguinte. Cada `WorkflowSummary`
tem os IDs do workflow e da execução, o tipo, a chave de negócio, a fila de
tarefas, o status, os horários de início e de encerramento e os atributos de
busca, além da entrada completa do Server em `raw`. A listagem usa apenas
`fetch`, então roda onde quer que o cliente rode, inclusive no Cloudflare
Workers.

### Namespaces {#namespaces}

O cliente administra namespaces com um token `admin`:

```ts title="namespaces.ts"
import { Client } from '@durable-workflow/sdk/client';

const admin = new Client({ endpoint: 'http://localhost:8080', token: process.env.DW_ADMIN_TOKEN });

await admin.createNamespace('orders-prod', {
  description: 'Production order workflows',
  retentionDays: 14,
  maxWorkflowRunTimeoutSeconds: 86_400,
});
await admin.updateNamespace('orders-prod', { retentionDays: 30 }); // the other settings stay
await admin.setNamespaceExternalStorage('orders-prod', { driver: 'local', thresholdBytes: 65_536 });

for (const namespace of await admin.listNamespaces()) {
  console.log(namespace.name, namespace.retentionDays);
}
```

`createNamespace()` mantém as execuções encerradas por 30 dias, a menos que
você defina `retentionDays`. Em `updateNamespace()`, um timeout definido como
`null` volta ao timeout de atividade padrão do Server ou, no caso de um máximo
de workflow, remove esse máximo. `describeNamespace(name)` lê um namespace.
`deleteNamespace(name)` exclui o namespace e tudo o que há nele, inclusive as
execuções abertas, e não pode ser desfeito.

### Limpeza acionada pelo prazo {#timeout-cleanup}

`timeoutCleanupSeconds` (de 1 a 86.400) em `client.start()`,
`client.signalWithStart()` e `ctx.child()` reserva o fim do timeout de
execução do workflow ou de cada execução para a limpeza. No prazo do
trabalho, a chamada que o workflow está aguardando rejeita com um
`CancelledError` cujo `cancellationCause` é `'timeout'`. O workflow pode fazer
a limpeza, por exemplo executar as compensações da sua [saga](#sagas), e a
execução então fecha por timeout.

```ts title="timeout-cleanup.ts"
import { CancelledError, defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const releaseHold = defineActivity<[orderId: string], void>('orders.release-hold');

export const awaitPayment = defineWorkflow('orders.await-payment', async (ctx, orderId: string) => {
  try {
    await ctx.sleep(86_400);
    return 'expired';
  } catch (error) {
    if (error instanceof CancelledError && error.cancellationCause === 'timeout') {
      await ctx.activity(releaseHold, orderId);
    }
    throw error;
  }
});
```

O cliente define o timeout e a margem de limpeza ao iniciar a execução:

```ts title="start-with-timeout.ts"
import { Client } from '@durable-workflow/sdk/client';
import { awaitPayment } from './timeout-cleanup.ts';

const client = new Client({ endpoint: 'http://localhost:8080', token: process.env.DW_OPERATOR_TOKEN });
await client.start(awaitPayment, {
  workflowId: 'order-42',
  taskQueue: 'orders',
  args: ['order-42'],
  runTimeoutSeconds: 3_600,
  timeoutCleanupSeconds: 300,
});
```

A reserva precisa de `executionTimeoutSeconds` ou `runTimeoutSeconds`, cada um
maior que a reserva, e o cliente a verifica antes de enviar. O Server só
admite o início quando um worker ativo na fila de tarefas anuncia a limpeza
acionada pelo prazo, o que todo worker TypeScript que executa workflows faz;
caso contrário, o início lança `TimeoutCleanupNotSupportedError`, com o
`taskQueue`, e nada é iniciado. Veja
[Limpeza acionada pelo prazo](../features/timeouts.md#timeout-cleanup).

### Redrive e reparo {#redrive-and-repair}

`handle.redrive({ requestId })` continua uma execução com falha em uma nova
execução que reutiliza os resultados dos passos anteriores à falha, e
`handle.repair()` recupera uma execução aberta cuja tarefa de workflow foi
perdida ou ficou bloqueada. O redrive precisa de um handle para a execução com
falha, e a execução precisa ter começado a partir de um workflow definido com
uma `revision`:

```ts title="redrive.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const charge = defineActivity<[orderId: string], string>('orders.charge');

export const checkout = defineWorkflow(
  'orders.checkout',
  async (ctx, orderId: string) => ctx.activity(charge, orderId),
  { revision: 'v2' },
);
```

Um programa separado faz o redrive ou o reparo de uma execução:

```ts title="redrive-order.ts"
import { Client } from '@durable-workflow/sdk/client';

const client = new Client({ endpoint: 'http://localhost:8080', token: process.env.DW_OPERATOR_TOKEN });

const redriven = await client.handle('order-45', 'run-id-of-the-failed-run').redrive({ requestId: 'incident-42' });
console.log(redriven.runId, redriven.resumeStepSequence);

const repaired = await client.handle('order-46').repair();
console.log(repaired.outcome); // 'repair_dispatched' or 'repair_not_needed'
```

Uma revisão tem de 1 a 128 letras ASCII, dígitos, pontos, sublinhados ou
hifens, começando com uma letra ou um dígito. O worker a registra como a
impressão digital de definição de workflow `revision:v1:<revision>`, a mesma
que um worker Go registra para a mesma revisão. O Native registra a impressão
digital em cada execução que inicia e a compara antes de um redrive. Mantenha
a revisão quando o código mudar de forma compatível, como em uma refatoração
ou um novo build, e altere-a quando o código passar a reproduzir os
históricos existentes de outra forma. Um workflow definido sem revisão não
registra impressão digital, e o Server se recusa a fazer o redrive das suas
execuções com `workflow_definition_unavailable_or_changed`.

O `RedriveReceipt` tem `sourceRunId`, `runId`, `resumeStepSequence`, `taskId`
e um `handle` para a nova execução; fazer o redrive de uma execução que já
passou por redrive retorna a nova execução dela. `handle.repair()` repara a
execução que o handle seleciona, ou a execução atual quando o handle não tem
ID de execução, e o seu `RepairReceipt` tem `runId`, `commandId`, `outcome` e
o `definitionRouting` do Server. As recusas são um `ServerError` com o motivo
do Server. Nenhuma das duas requisições é repetida. Veja
[Redrive de uma execução com falha](../failures-and-recovery.md#redrive) e
[Reparo](../failures-and-recovery.md#repair).

## Sinais {#signals}

Um workflow declara os sinais que aceita em `defineWorkflow` e então aguarda um
com `ctx.waitForSignal()` ou trata cada um com `ctx.setSignalHandler()`. O
Server recusa um sinal que o worker não declarou.

```ts title="signals.ts"
import { defineSignal, defineWorkflow } from '@durable-workflow/sdk/workflow';

export const approve = defineSignal<[approver: string]>('orders.approve');
export const addNote = defineSignal<[note: string]>('orders.add-note');

export const review = defineWorkflow(
  'orders.review',
  async (ctx, orderId: string) => {
    const notes: string[] = [];
    ctx.setSignalHandler(addNote, (note) => {
      notes.push(note);
    });
    // Resolves with the signal's arguments, or null after 24 hours.
    const approval = await ctx.waitForSignal(approve, { timeout: 86_400 });
    return { orderId, approvedBy: approval?.[0] ?? null, notes };
  },
  { signals: [approve, addNote] },
);
```

Registre `review` no worker. O cliente é um programa separado:

```ts title="send-signals.ts"
import { Client } from '@durable-workflow/sdk/client';
import { addNote, approve, review } from './signals.ts';

const client = new Client({ endpoint: 'http://localhost:8080', token: process.env.DW_OPERATOR_TOKEN });
const handle = await client.start(review, { workflowId: 'review-42', taskQueue: 'orders', args: ['order-42'] });
await handle.signal(addNote, 'Gift wrap');
await handle.signal(approve, 'carol');

// Start the workflow, or reuse its open run, and signal it in one operation.
const { receipt } = await client.signalWithStart(review, approve, {
  workflowId: 'review-43',
  taskQueue: 'orders',
  args: ['order-43'],
  signalArgs: ['dave'],
});
console.log(receipt.startOutcome);
```

`client.signalWithStart()` precisa da capacidade `signal_with_start` do
Server; veja [Sinais de workflow](../features/signals.md#signal-with-start).

Todo sinal leva uma chave de requisição, aleatória a menos que você passe a sua
própria com `handle.signalWithOptions()`. Reenvie a mesma chave depois de um
resultado incerto e o Server admite o sinal uma única vez e retorna o recibo
original com `retained: true`. A mesma chave com um sinal diferente é recusada
com `request_id_conflict`.

```ts title="signal-retry.ts"
import { Client } from '@durable-workflow/sdk/client';
import { defineSignal } from '@durable-workflow/sdk/workflow';

const approve = defineSignal<[approver: string]>('orders.approve');

const client = new Client({ endpoint: 'http://localhost:8080', token: process.env.DW_OPERATOR_TOKEN });
const receipt = await client.handle('review-42').signalWithOptions(approve, ['carol'], { requestId: 'approve-review-42' });
console.log(receipt.requestId, receipt.retained);
```

### Sinalizar outro workflow {#signal-external}

`ctx.signalExternalWorkflow(target, signal, ...args)` envia um sinal a outro
workflow do namespace a partir do código de workflow. `target` é um ID de
workflow, ou `{ workflowId, runId }` para sinalizar apenas essa execução.

```ts title="escalate.ts"
import { defineSignal, defineWorkflow } from '@durable-workflow/sdk/workflow';

const escalated = defineSignal<[orderId: string, reason: string]>('support.escalated');

export const escalate = defineWorkflow('orders.escalate', async (ctx, orderId: string, ticketId: string) => {
  const sent = await ctx.signalExternalWorkflow(ticketId, escalated, orderId, 'payment declined');
  if (!sent.delivered) {
    // target_not_found, target_closed or rejected, with a reason.
    ctx.logger.warn('escalation not delivered', { outcome: sent.outcome, reason: sent.reason });
  }
  return sent.delivered;
});
```

O Server entrega o sinal na mesma transação que o registra, com a chave
formada pela execução que envia e pela sequência do comando, então o destino o
admite uma única vez. Quem envia retoma na sua próxima tarefa de workflow com
um `ExternalSignalResult`. Um destino que não existe, que foi encerrado ou que
recusa o sinal é um resultado (`delivered: false`, com `outcome` e `reason`), e
não uma exceção. O replay retorna o resultado registrado e nunca envia o sinal
de novo. O Server precisa anunciar `signal_external_workflow`. Um sinal não pode
ser enviado em um escopo de cancelamento, enquanto a execução faz a limpeza
após o seu cancelamento ou como membro de `ctx.all()` ou `ctx.race()`, e dois
sinais não são aguardados ao mesmo tempo com `Promise.all()`. O SDK recusa
essas formas antes de enviar qualquer coisa.

## Fluxos de mensagens {#message-streams}

Um fluxo de mensagens é uma caixa de entrada ordenada e sem duplicatas em um
workflow. Um produtor acrescenta mensagens com
`handle.appendMessage(stream, messageId, ...args)`, e o código de workflow lê
com `ctx.messageStream(stream).receive(maxItems)` ou `.receiveOne()`.

```ts title="message-streams.ts"
import { defineWorkflow } from '@durable-workflow/sdk/workflow';

export const assistant = defineWorkflow('support.assistant', async (ctx, ticketId: string) => {
  const turns = ctx.messageStream('chat-turns');
  const transcript: unknown[] = [];
  while (transcript.length < 20) {
    // Waits for the next message, then returns up to five in position order.
    for (const message of await turns.receive(5)) {
      transcript.push(message.args[0]);
    }
  }
  return { ticketId, transcript };
});
```

O cliente acrescenta mensagens a partir do próprio programa:

```ts title="append-message.ts"
import { Client } from '@durable-workflow/sdk/client';

const client = new Client({ endpoint: 'http://localhost:8080', token: process.env.DW_OPERATOR_TOKEN });
const receipt = await client.handle('ticket-9').appendMessage('chat-turns', 'turn-1', { text: 'Where is my order?' });
console.log(receipt.position, receipt.duplicate);
```

O Server dá a cada mensagem a próxima posição do fluxo e descarta um ID de
mensagem repetido: acrescentar o mesmo ID com os mesmos argumentos retorna a
posição original com `duplicate: true` e não entrega nada, e com outros
argumentos é um `ServerError` com o motivo `message_identity_conflict`. Uma
chamada de recebimento retorna cada mensagem uma vez, na ordem das posições,
através de replay, de um worker substituído e de continue-as-new. Ela é
aguardada sozinha, não como membro de `ctx.all()` ou `ctx.race()`. Nomes de
fluxo têm de 1 a 128 e IDs de mensagem de 1 a 191 letras, dígitos, `.`, `_`,
`:` ou `-`, verificados antes do envio, e os argumentos são sempre enviados
inline. Veja [Fluxos de mensagens](../features/message-streams.md).

## Streams de workflow {#workflow-streams}

Um workflow grava o progresso, linhas de log ou os tokens de um modelo em um
stream de saída nomeado, e os clientes o leem enquanto o workflow é executado:

```ts title="import-orders.ts"
import type { Client } from '@durable-workflow/sdk/client';
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const importRows = defineActivity<[batch: number], number>('orders.import');

export const importOrders = defineWorkflow('orders.import-all', async (ctx, batches: number) => {
  for (let batch = 1; batch <= batches; batch++) {
    const rows = await ctx.activity(importRows, batch);
    ctx.appendWorkflowStream('progress', [{ payload: { batch, rows } }]);
  }
  ctx.closeWorkflowStream('progress');
});

export async function follow(client: Client): Promise<void> {
  const handle = await client.start(importOrders, { workflowId: 'import-1', taskQueue: 'orders', args: [3] });
  for await (const item of handle.workflowStream('progress').items()) {
    console.log(item.offset, item.payload);
  }
}
```

O loop espera o primeiro item do stream, depois os novos, e termina quando o
stream é fechado ou o workflow é concluído. Se antes disso o workflow falhar ou
for cancelado, o loop lança o mesmo erro que `handle.result()` lança. Se o
produtor encerrou o stream com `ctx.failWorkflowStream()`, o loop lança um
`WorkflowStreamFailedError`. Quando uma execução passa para a seguinte por
continue-as-new e deixa o stream aberto, o loop continua com o stream da próxima
execução.

- **Continuar após um reinício:** os offsets começam em 0 em cada execução.
  Armazene `item.runId` e `item.offset` junto com o efeito do item. Depois
  continue a leitura com
  `client.handle(workflowId, runId).workflowStream('progress').items({ from: offset + 1 })`.
- **O replay** não grava um item de novo.
- **Itens grandes:** um item que o Server mantém em armazenamento externo tem uma
  `payloadReference` no lugar do seu `payload`.

Veja [Streams de workflow](./workflow-streams.md) para a entrega, os limites e os
outros SDKs.

## Consultas {#queries}

Um handler de consulta lê o estado do workflow e retorna um valor de forma
síncrona. Uma tarefa de consulta reproduz o histórico da execução em uma
execução limpa e chama o handler, então um handler não deve alterar o estado.

```ts title="queries.ts"
import { defineQuery, defineSignal, defineWorkflow } from '@durable-workflow/sdk/workflow';

export const addItem = defineSignal<[sku: string]>('cart.add-item');
export const checkout = defineSignal<[]>('cart.checkout');
export const itemCount = defineQuery<[], number>('cart.item-count');

export const cart = defineWorkflow(
  'cart.session',
  async (ctx) => {
    const items: string[] = [];
    ctx.setQueryHandler(itemCount, () => items.length);
    ctx.setSignalHandler(addItem, (sku) => {
      items.push(sku);
    });
    await ctx.waitForSignal(checkout);
    return items;
  },
  { signals: [addItem, checkout], queries: [itemCount] },
);
```

O cliente faz a consulta a partir do próprio programa:

```ts title="query-cart.ts"
import { Client } from '@durable-workflow/sdk/client';
import { itemCount } from './queries.ts';

const client = new Client({ endpoint: 'http://localhost:8080', token: process.env.DW_OPERATOR_TOKEN });
const handle = client.handle<string[]>('cart-7');
console.log(await handle.query(itemCount));
```

Uma consulta sem handler falha com `WorkflowQueryFailedError` e o motivo
`rejected_unknown_query`.

## Atualizações {#updates}

Uma atualização altera o estado do workflow e retorna um resultado a quem a
chamou. Declare-a em `defineWorkflow`, defina um handler com
`ctx.setUpdateHandler()` e chame-a com `handle.update(reference, args)`.

```ts title="updates.ts"
import { defineUpdate, defineWorkflow } from '@durable-workflow/sdk/workflow';

export const addItem = defineUpdate<[sku: string, quantity: number], number>('orders.add-item');
export const close = defineUpdate<[], void>('orders.close');

export const order = defineWorkflow(
  'orders.collect',
  async (ctx, orderId: string) => {
    const items = new Map<string, number>();
    let closed = false;
    ctx.setUpdateHandler(
      addItem,
      (sku, quantity) => {
        items.set(sku, (items.get(sku) ?? 0) + quantity);
        return items.size;
      },
      {
        validator: (sku, quantity) => {
          if (closed) throw new Error('the order is closed');
          if (!Number.isInteger(quantity) || quantity < 1) throw new Error(`invalid quantity for ${sku}`);
        },
      },
    );
    ctx.setUpdateHandler(close, () => {
      closed = true;
    });
    await ctx.condition('order-closed', () => closed);
    return { orderId, items: Object.fromEntries(items) };
  },
  { updates: [addItem, close], updateValidators: [addItem] },
);
```

O cliente envia atualizações a partir do próprio programa:

```ts title="update-order.ts"
import { Client } from '@durable-workflow/sdk/client';
import { addItem, close, order } from './updates.ts';

const client = new Client({ endpoint: 'http://localhost:8080', token: process.env.DW_OPERATOR_TOKEN });
const handle = await client.start(order, { workflowId: 'order-44', taskQueue: 'orders', args: ['order-44'] });
console.log(await handle.update(addItem, ['sku-1', 2], { requestId: 'add-sku-1' })); // 1
await handle.update(close, []);
```

`handle.update()` envia um `requestId` (aleatório, a menos que você passe um);
reenviar a mesma chave retorna o resultado original. Uma atualização que falha
ou é rejeitada lança `WorkflowUpdateFailedError`.

Um `validator` roda antes de o Server aceitar a atualização quando o workflow a
lista em `updateValidators` e o Server anuncia validação síncrona de
atualizações. Um validador que lança uma exceção rejeita a atualização antes
de o Server aceitá-la.

Um handler de atualização não pode aguardar uma atividade, um temporizador, um
workflow filho ou outra chamada durável. Ele precisa ser resolvido antes de a
tarefa de workflow terminar, e um que aguarda uma chamada durável é recusado
com `update_handler_not_settled`. Altere o estado no handler e deixe o código
principal do workflow fazer o trabalho durável, como o exemplo acima faz com
`ctx.condition()`.

## Temporizadores e condições {#timers}

- `ctx.sleep(seconds)` inicia um temporizador durável de um número inteiro de
  segundos.
- `ctx.condition(key, predicate, { timeout })` aguarda até `predicate()` ser
  verdadeiro. Handlers de sinal e atualizações o acordam. Resolve com `true`,
  ou `false` quando o timeout opcional (em segundos inteiros) dispara antes. A
  `key`, não o código-fonte do predicado, identifica a espera no histórico;
  passe outra `revision` quando o significado do predicado mudar.
- `ctx.waitForSignal(reference, { timeout })` resolve com os argumentos do
  sinal, ou `null` no timeout.

### Tempo do workflow {#workflow-time}

`ctx.now()` retorna um `Date` que é o mesmo em todo replay, então o código de
workflow pode compará-lo com um prazo:

```ts title="collect.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const countReplies = defineActivity<[surveyId: string], number>('surveys.count-replies', { startToCloseTimeout: 30 });

export const collect = defineWorkflow('surveys.collect', async (ctx, surveyId: string) => {
  const deadline = ctx.now().getTime() + 24 * 60 * 60 * 1000;
  let replies = 0;
  while (replies < 100 && ctx.now().getTime() < deadline) {
    await ctx.sleep(600);
    replies = await ctx.activity(countReplies, surveyId);
  }
  return replies;
});
```

Ele começa no horário em que a execução foi iniciada. Depois avança com cada
resultado que o workflow recebe: o de uma atividade, de um temporizador, de um
workflow filho, de uma operação de serviço ou de um timeout. Depois de
`ctx.waitForSignal()`, é o horário em que o sinal chegou, a menos que o workflow
já tivesse recebido um resultado com horário posterior. Depois de um grupo, é o
horário do último membro a terminar e, depois de uma corrida, o horário em que
ela foi decidida.

- Uma condição que se tornou verdadeira, o handler de um sinal, um efeito
  colateral e uma atividade local não o fazem avançar. Para registrar o horário
  depois de um deles, use `await ctx.sideEffect(() => Date.now())`.

## Workflows filhos {#child-workflows}

`ctx.child(workflow, options)` inicia um workflow filho e resolve com o
resultado dele. Rejeita com `ChildWorkflowFailure` quando o filho falha, é
cancelado ou é encerrado. O workflow pode ser uma definição ou um nome de wire
em string, então o filho pode rodar em um worker escrito em qualquer
linguagem.

```ts title="children.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

export const shipParcel = defineWorkflow('shipping.parcel', async (ctx, parcelId: string) => {
  await ctx.sleep(1);
  return `${parcelId}-shipped`;
});

export const shipOrder = defineWorkflow('shipping.order', async (ctx, orderId: string) => {
  const parcel = await ctx.child(shipParcel, {
    args: [`${orderId}-1`],
    workflowId: `${orderId}-parcel-1`,
    parentClosePolicy: 'request_cancellation',
  });
  // A child in another language, by wire name.
  const invoice = await ctx.child<[string], string>('billing.invoice', { args: [orderId], taskQueue: 'billing' });
  return { parcel, invoice };
});

const trackingStatus = defineActivity<[trackingId: string], string>('shipping.tracking-status');

export const track = defineWorkflow('shipping.track', async (ctx, trackingId: string, checks: number) => {
  if ((await ctx.activity(trackingStatus, trackingId)) === 'delivered') {
    return checks;
  }
  await ctx.sleep(3_600);
  // Carry on in a fresh run with the same workflow ID, so history stays short.
  return ctx.continueAsNew([trackingId, checks + 1]);
});
```

As opções do filho são `args`, `workflowId`, `taskQueue`, `parentClosePolicy`,
`cancellationPolicy`, `executionTimeoutSeconds`, `runTimeoutSeconds`,
`retryPolicy` e `timeoutCleanupSeconds` (veja
[Limpeza acionada pelo prazo](#timeout-cleanup)). O Server recusa um ID de
workflow filho que outro workflow do namespace já usou
(`child_workflow_id_unavailable`). Derive-o de algo único da execução, ou
omita-o e o Server atribui um.

`retryPolicy` aceita `maxAttempts`, `backoffSeconds` e
`nonRetryableErrorTypes`, verificados como na política de novas tentativas de
uma atividade. Depois de cada falha repetível, o Server inicia uma nova
execução com o mesmo ID de workflow filho, e o pai vê apenas o resultado ou a
falha da última execução. Um novo filho com uma política precisa da
capacidade `child_workflow_retry_policy` do Server, e, sem ela, o SDK o recusa
antes de enviar qualquer coisa.

### Operações de serviço {#service-operations}

Um workflow chama uma operação que outro namespace publica e recebe o resultado
dela:

```ts title="checkout.ts"
import { defineServiceOperation, defineWorkflow, ServiceOperationFailure } from '@durable-workflow/sdk';

const createInvoice = defineServiceOperation<[{ amount: number }], { id: string }>('billing', 'invoices', 'create', {
  namespace: 'billing',
});

export const checkout = defineWorkflow('orders.checkout', async (ctx, amount: number) => {
  try {
    const invoice = await ctx.serviceOperation(createInvoice, { args: [{ amount }] });
    return invoice.id;
  } catch (error) {
    if (error instanceof ServiceOperationFailure && error.failureType === 'NoCredit') {
      return null;
    }
    throw error;
  }
});
```

`ctx.startServiceOperation()` retorna o ID da chamada assim que ela é admitida, e
não espera o resultado. `duplicatePolicy` define o que acontece quando o workflow
que a operação inicia já está em execução: `'fail'`, o padrão, ou `'use-existing'`
para esperar essa execução. Veja
[Chamadas de serviço entre namespaces](./service-operations.md) para saber como
publicar uma operação.

### Continue-as-new {#continue-as-new}

`ctx.continueAsNew(args, { workflowType, taskQueue, targetBuild })` fecha a
execução e inicia outra limpa com o mesmo ID de workflow. O `handle.result()`
do cliente segue a cadeia até a última execução. `targetBuild: 'promoted'`
inicia a próxima execução no build promovido da fila de tarefas, e
`'inherited'`, o padrão do Server, mantém o build desta execução. Quando a
fila não tem build promovido, o worker faz falhar a tarefa de workflow com
`promoted_build_unavailable`, e o Server a tenta de novo mais tarde. Veja
[Continuar em um build promovido](../features/continue-as-new.md#continue-on-a-promoted-build).

`ctx.historyBudget()` lê a contagem de eventos, o tamanho, o fan-out e a
pressão do Server para a execução e registra a leitura como um efeito
colateral, então um loop que continua seguindo a recomendação do Server
decide da mesma forma no replay:

```ts title="history-budget.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const processBatch = defineActivity<[cursor: string], string>('feeds.process-batch');

export const drain = defineWorkflow('feeds.drain', async (ctx, start: string) => {
  let cursor = start;
  while (cursor !== '') {
    cursor = await ctx.activity(processBatch, cursor);
    const budget = await ctx.historyBudget();
    if (budget.continueAsNewRecommended) {
      return ctx.continueAsNew([cursor], { targetBuild: 'promoted' });
    }
  }
  return 'drained';
});
```

Cada chamada registra uma leitura. Veja
[Orçamento de histórico](../features/continue-as-new.md#history-budget).

## Grupos paralelos e seleção {#parallel-groups}

Os combinadores agrupam chamadas duráveis para que a ordem delas no histórico
nunca dependa do tempo:

| Chamada | Resultado |
| --- | --- |
| `ctx.all(members)` | Os valores na ordem dos membros. Rejeita com a primeira falha que o histórico registra. `{ onFailure: 'cancel_remaining' }` cancela os membros abertos em caso de falha. |
| `ctx.allSettled(members)` | Valores `PromiseSettledResult` na ordem dos membros. |
| `ctx.race({ a, b })` | O primeiro membro a ser resolvido, como `{ key, value }`. A falha dele rejeita a corrida. |
| `ctx.any({ a, b })` | O primeiro membro a ter sucesso. Rejeita com um `AggregateError` quando todos os membros falham. |

Um membro é uma chamada durável feita no mesmo escopo, ou um ramo `(m) => ...`
que pode aguardar primeiro auxiliares não duráveis e depois faz exatamente uma
chamada durável por meio de `m`.

```ts title="parallel.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const quote = defineActivity<[carrier: string, orderId: string], number>('shipping.quote');
const ship = defineActivity<[orderId: string], string>('shipping.ship');

export const cheapestShipping = defineWorkflow('shipping.cheapest', async (ctx, orderId: string) => {
  const [ups, dhl] = await ctx.all([ctx.activity(quote, 'ups', orderId), (m) => m.activity(quote, 'dhl', orderId)]);

  const selection = await ctx.race({ shipped: ctx.activity(ship, orderId), timeout: ctx.sleep(3_600) });
  await selection.cancelLosers();
  return { cheapest: Math.min(ups, dhl), outcome: selection.key };
});
```

Uma seleção tem dois membros, e o par precisa ser um dos que o Server lista em
sua capacidade `selection_member_pairs`. `cancelLosers()` cancela uma atividade
ou um temporizador perdedor que ainda esteja aberto. Um ramo de membro que faz
uma segunda chamada durável é recusado com `group_member_extra_call`, porque o
Server admite as chamadas de um grupo juntas. Para mais de um passo por
membro, transforme cada membro em um workflow filho ou execute os passos depois
que o combinador for resolvido.

Se um membro já está decidido quando a corrida começa, ele vence imediatamente e
a corrida não inicia nada. É o caso de um sinal que já chegou ou de uma condição
que é verdadeira. Assim, um pagamento que disputa a corrida com um cancelamento
não começa se o cancelamento já chegou. Se ambos estão decididos, o primeiro
membro vence.

Você ainda pode aguardar o membro que perdeu. Se ele nunca foi iniciado, começa
nesse momento, e `waitForSignal()` ou `condition()` inicia uma nova espera.

## Cancelamento {#cancellation}

`handle.cancel()` fecha a execução como cancelada imediatamente.
`handle.requestCancellation()` pede ao workflow que cancele de forma
cooperativa: a chamada que o workflow está aguardando rejeita com
`CancelledError`, `ctx.signal` é abortado, e o workflow pode fazer a limpeza
antes de fechar como cancelado.

`ctx.cancellationScope(body)` abre um escopo cujas chamadas você pode cancelar
juntas com `scope.cancel(reason)`. `{ shieldParent: true }` impede que o
cancelamento do escopo externo o alcance.

```ts title="cancellation.ts"
import { CancelledError, defineActivity, defineSignal, defineWorkflow, type ScopeContext } from '@durable-workflow/sdk/workflow';

const enrich = defineActivity<[orderId: string], void>('orders.enrich', { cancellationPolicy: 'try_cancel' });
const ship = defineActivity<[orderId: string], string>('orders.ship');
const releaseStock = defineActivity<[orderId: string], void>('inventory.release');
export const skipEnrichment = defineSignal<[]>('orders.skip-enrichment');

export const deliver = defineWorkflow(
  'orders.deliver',
  async (ctx, orderId: string) => {
    let enrichment: ScopeContext | undefined;
    ctx.setSignalHandler(skipEnrichment, () => enrichment?.cancel('skipped by operator'));
    try {
      await ctx.cancellationScope(async (scope) => {
        enrichment = scope;
        await scope.activity(enrich, orderId);
      });
    } catch (error) {
      // Carry on without enrichment, unless the whole run is being cancelled.
      if (!(error instanceof CancelledError) || ctx.signal.aborted) throw error;
    }

    try {
      return await ctx.activity(ship, orderId);
    } catch (error) {
      if (error instanceof CancelledError) {
        // The run's cancellation was requested: release stock, then close as cancelled.
        await ctx.activity(releaseStock, orderId);
      }
      throw error;
    }
  },
  { signals: [skipEnrichment] },
);
```

O cancelamento cooperativo e os escopos precisam da capacidade
`cancellation_scopes` do Server. Um escopo não pode ser aberto depois de uma
espera de sinal ou de condição, ou de uma atividade local, na mesma tarefa, e um
workflow filho dentro de um grupo não pode pertencer a um escopo. Veja
[Cancelamento](../features/cancel-and-terminate.md).

Se a execução é cancelada enquanto o workflow espera dentro de um escopo de
cancelamento, uma chamada de limpeza comum depois do escopo nunca começa.
`ctx.cancellationShield(body)` retém o cancelamento da execução enquanto `body` é
executado. Use-o para fazer a limpeza depois de um escopo. Consulte
[Fazer a limpeza em torno de um escopo](../features/cancel-and-terminate.md#cleanup-around-scope). Desde o
SDK de TypeScript 0.5.1, ele também protege um escopo que você abre dentro dele.

## Sagas {#sagas}

`ctx.saga()` retorna uma `Saga`. Registre uma compensação depois que cada
passo de avanço tiver sucesso, com `addCompensation(activity, ...args)` ou
`addCompensation(name, fn)`, em que `fn` recebe o contexto do workflow e faz
as suas próprias chamadas duráveis. `saga.run(forward)` executa `forward` com
a saga e, quando `forward` lança uma exceção, compensa e a relança;
`saga.compensate(failure)` faz o mesmo para uma falha que você mesmo
capturou.

```ts title="sagas.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const reserve = defineActivity<[orderId: string], string>('inventory.reserve');
const release = defineActivity<[reservationId: string], void>('inventory.release');
const charge = defineActivity<[orderId: string], string>('payments.charge');
const refund = defineActivity<[chargeId: string], void>('payments.refund');
const ship = defineActivity<[orderId: string], string>('shipping.ship');

export const placeOrder = defineWorkflow('orders.place', async (ctx, orderId: string) => {
  return await ctx.saga().run(async (saga) => {
    const reservationId = await ctx.activity(reserve, orderId);
    saga.addCompensation(release, reservationId);

    const chargeId = await ctx.activity(charge, orderId);
    saga.addCompensation(refund, chargeId);

    return await ctx.activity(ship, orderId);
  });
});
```

As compensações rodam na ordem inversa de registro, uma de cada vez, no
escopo raiz com o cancelamento da execução retido, então uma execução ou um
escopo cancelado ainda compensa. A primeira compensação que falha interrompe
as demais com um `SagaCompensationFailed`, que guarda a `initiatingFailure`,
a `compensationFailure` e o nome, o tipo de atividade e a ordem de registro
da compensação. A saga vive na memória do workflow e não registra nada por
conta própria; o replay a reconstrói. Veja [Sagas](../features/sagas.md).

## Identidade e logs do workflow {#identity-and-logging}

`ctx.workflowId` e `ctx.runId` leem a identidade da execução. Os dois são os
mesmos em todo replay, e uma execução iniciada por continue-as-new mantém o ID
do workflow e tem o seu próprio ID de execução. `ctx.logger` tem os métodos
`debug`, `info`, `warn` e `error`:

```ts title="identity.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const bill = defineActivity<[orderId: string], string>('orders.bill');

export const billing = defineWorkflow('orders.billing', async (ctx, orderId: string) => {
  ctx.logger.info('billing order', { orderId });
  const invoice = await ctx.activity(bill, orderId);
  ctx.logger.info('billed', { invoice });
  return { invoice, workflowId: ctx.workflowId, runId: ctx.runId };
});
```

O logger escreve na opção `logger` do worker e acrescenta `workflowId`, `runId`
e `workflowType` a cada registro. Ele descarta os registros enquanto a execução
faz o replay do histórico, então cada linha é escrita uma vez, e não a cada
tarefa de workflow. Handlers de consulta e validadores de atualização leem a
identidade, mas não registram logs. Uma tarefa de workflow que falha e é
tentada de novo executa o seu código novo outra vez, então pode repetir essas
linhas. Offline, `replay()` aceita as opções `workflowId`, `runId` e `logger`
e, caso contrário, lê a identidade do evento `WorkflowStarted` do histórico.

## Efeitos colaterais, versionamento e metadados {#versioning}

- `ctx.sideEffect(fn)` registra o valor de `fn()` uma vez; o replay retorna o
  valor registrado sem chamar `fn`. Retorne um valor que o codec preserve sem
  alterações na ida e volta.
- `ctx.patched(changeId)` retorna `true` para execuções que chegam ao ponto de
  mudança com código que tem o patch, e `false` para execuções gravadas antes
  dele. `ctx.getVersion(changeId, min, max)` é a forma com intervalo, e retorna
  `DEFAULT_VERSION` (`-1`) para execuções gravadas sem marcador. Veja
  [Versionamento](../features/versioning.md).
- `ctx.deprecatePatch(changeId)` substitui `ctx.patched(changeId)` no mesmo
  lugar quando nenhuma execução aberta segue mais a ramificação legada e você
  a exclui. Uma nova execução registra o mesmo marcador, e as execuções que o
  registraram continuam fazendo replay. Não retorna nenhuma decisão.
- `ctx.scheduleOrigin()` retorna o disparo do agendamento que iniciou a
  execução (`scheduleId`, `occurrenceTime` e `triggerNumber`), lido do seu
  evento `ScheduleTriggered` registrado, ou `null` quando nenhum agendamento a
  iniciou. Veja
  [Leia a ocorrência no código de workflow](../features/schedules.md#reading-the-occurrence).
- `ctx.upsertMemo(entries)` e `ctx.upsertSearchAttributes(attributes, types)`
  alteram o memo e os atributos de pesquisa tipados da execução.

```ts title="versioning.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const priceV1 = defineActivity<[orderId: string], number>('orders.price');
const priceV2 = defineActivity<[orderId: string], number>('orders.price-v2');

export const price = defineWorkflow('orders.process', async (ctx, orderId: string) => {
  const quoteId = await ctx.sideEffect(() => crypto.randomUUID());
  const total = (await ctx.patched('pricing-v2')) ? await ctx.activity(priceV2, orderId) : await ctx.activity(priceV1, orderId);
  ctx.upsertSearchAttributes({ OrderTotal: total }, { OrderTotal: 'float' });
  return { quoteId, total };
});
```

Quando nenhuma execução aberta seguir mais a ramificação legada, exclua-a e
mantenha o ponto de mudança:

```ts title="deprecate-patch.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const priceV2 = defineActivity<[orderId: string], number>('orders.price-v2');

export const price = defineWorkflow('orders.process', async (ctx, orderId: string) => {
  const quoteId = await ctx.sideEffect(() => crypto.randomUUID());
  await ctx.deprecatePatch('pricing-v2');
  const total = await ctx.activity(priceV2, orderId);
  ctx.upsertSearchAttributes({ OrderTotal: total }, { OrderTotal: 'float' });
  return { quoteId, total };
});
```

Para que um operador possa ativar um patch depois que todos os workers o
tiverem, liste o ID de mudança dele em `supportedPatchIds` do worker.
`ctx.patched()` então segue a implantação descrita em
[Patches preparados](../features/versioning.md#staged-patches). Um ID de mudança preparado não pode
ser usado com `ctx.getVersion()`.

## Payloads {#payloads}

Cada payload é um frame Avro de objeto único em base64 do esquema
compartilhado `durable_workflow.protocol.Value`, então os valores fazem a ida e
volta com os outros SDKs. O codec não tem dependências:

```ts title="payloads.ts"
import { avroDouble, decodePayload, encodePayload } from '@durable-workflow/sdk';

const blob = encodePayload({ id: 42, ratio: avroDouble(7), tags: ['a'] });
console.log(decodePayload(blob)); // { id: 42, ratio: 7, tags: ['a'] }
console.log(decodePayload(blob, { longs: 'bigint' })); // { id: 42n, ratio: 7, tags: ['a'] }
```

- Um `number` inteiro seguro ou um `bigint` de 64 bits com sinal é codificado
  como long, e os demais números finitos e `avroDouble(n)`, como double.
- Um long é decodificado como `number`. Um valor fora de ±(2^53−1) é recusado
  com `unsafe_integer`, a menos que o worker ou o cliente decodifique com
  `longs: 'bigint'`.
- Instâncias de classe (incluindo `Date`), funções, símbolos, `undefined`
  dentro de um valor, ciclos, arrays esparsos, `NaN` e `±Infinity` são
  recusados com um `CodecError`. Envie datas como strings ISO 8601.
- A decodificação para ao passar de 1.048.576 valores ou 1.024 níveis de
  aninhamento.

Com `externalPayloads: { offload: true }` no cliente ou no worker, payloads
maiores que o limite da política de armazenamento do namespace são enviados
para o armazenamento e transmitidos como referências; veja
[Armazenamento externo de payloads](../features/external-payload-storage.md).
O descarregamento fica desligado por padrão, e o SDK sempre busca e verifica as
referências que recebe. `avroJson: true` envia Avro JSON nas rotas em que o
Server o anuncia; veja [Workers Avro JSON](./avro-json-workers.md).

## Erros {#errors}

| Erro | Onde | Significado |
| --- | --- | --- |
| `ApplicationFailure` | Atividades e workflows | Uma falha com `type` portável, flag `nonRetryable` e `details`. |
| `ActivityFailure` | Código de workflow | Uma atividade falhou depois das novas tentativas. `failureType`, `nonRetryable`, `details`, `timeoutKind` e [`causes`](#failure-causes) a descrevem. |
| `ServiceOperationFailure` | Código de workflow | Uma [operação de serviço](#service-operations) falhou, foi recusada ou foi cancelada. `failureType`, `outcome` e `closedReason` descrevem a falha. |
| `ChildWorkflowFailure` | Código de workflow | Um workflow filho falhou, foi cancelado ou foi encerrado. |
| `CancelledError` | Código de workflow | Um escopo ou a execução foi cancelado na chamada aguardada. `cancellationCause` é `'timeout'` quando a [limpeza acionada pelo prazo](#timeout-cleanup) da execução começou. |
| `SagaCompensationFailed` | Código de workflow | Uma compensação de [saga](#sagas) falhou. |
| `ActivityHeartbeatResumeUnavailable` | Atividades | A reivindicação da tentativa não traz nenhuma informação de checkpoint de heartbeat. |
| `WorkflowFailedError` | Cliente | A execução falhou. |
| `WorkflowClosedError` | Cliente | A execução foi cancelada, encerrada ou atingiu o timeout. |
| `WorkflowQueryFailedError` | Cliente | A consulta não tinha handler ou o handler lançou uma exceção. |
| `WorkflowUpdateFailedError` | Cliente | A atualização falhou ou foi rejeitada. |
| `WorkflowStreamFailedError` | Cliente | O produtor encerrou com um erro o [stream](#workflow-streams) que o cliente lê. `reason` é o motivo informado pelo produtor. |
| `ActivityOutcomesLostError` | `worker.run()` | O worker foi encerrado enquanto o Server não respondia, e o resultado de uma atividade concluída se perdeu. `activities` indica cada uma delas. |
| `UnsupportedWorkflowPatchError` | `replay()` | O histórico registra um [patch preparado](../features/versioning.md#staged-patches) que `stagedPatchIds` não lista. |
| `TimeoutCleanupNotSupportedError` | Cliente | Nenhum worker ativo na fila de tarefas anuncia a limpeza acionada pelo prazo, então o início foi recusado. |
| `ServerError`, `TransportError` | Cliente e worker | O Server recusou uma requisição, ou ela não pôde ser enviada ou lida. |

Um workflow que lança uma exceção faz a execução falhar. Uma forma que o
protocolo não consegue expressar, como uma espera concorrente não agrupada,
faz falhar a tarefa de workflow com uma recusa tipada. A execução continua
aberta. Implante o código corrigido e depois
[repare a execução](../features/versioning.md#blocked-run).

## Se algo não funcionar {#troubleshooting}

| O que você vê | O que fazer |
| --- | --- |
| `Cannot use import statement outside a module` | Execute `npm pkg set type=module`. |
| `HTTP 401 (unauthorized)` | Informe o token com que o Server foi iniciado. |
| `no answer from http://...` | O Server não está em execução nesse endereço, o `endpoint`. |
| `HTTP 409 (instance_already_started)` | Inicie cada workflow com um novo `workflowId`. |
| `workflow "..." waits: no worker ...` | Os nomes na mensagem não coincidem: a `taskQueue`, ou o nome do workflow ou da atividade. |
| O cliente espera, e o worker exibe `workflow task failed` | Corrija o que a mensagem indica e reinicie o worker. A execução continua sozinha. |
| `workflow task failed` com `NondeterminismError` | Você alterou o código de um workflow que tem execuções abertas. Mantenha os passos antigos para elas com [`ctx.patched()`](../features/versioning.md), reinicie o worker e [repare a execução](../features/versioning.md#blocked-run). |
| O worker exibe `activity attempt failed` | `next` na mensagem informa se haverá outra tentativa. A `retryPolicy` da atividade define quantas ela tem. |

## Teste workflows no próprio processo {#in-process-tests}

`WorkflowTestEnvironment` executa um workflow no seu teste, sem Server e sem
worker. As esperas não levam tempo, porque o relógio do ambiente salta para o
próximo temporizador:

```ts title="fulfil.test.ts"
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { WorkflowTestEnvironment } from '@durable-workflow/sdk/testing';
import { charge, fulfil } from './workflows.ts';

test('an order is charged', async () => {
  const env = new WorkflowTestEnvironment();
  env.mockActivity(charge, (_ctx, orderId) => `receipt-${orderId}`);

  const handle = await env.start(fulfil, { args: ['order-7', 1999] });
  assert.deepEqual(await handle.result(), { orderId: 'order-7', receipt: 'receipt-order-7' });
});
```

- `mockActivity()` substitui uma atividade. Passe implementações reais em
  `activities`. As novas tentativas e os timeouts seguem as opções da atividade, e
  `{ takesSeconds: 40 }` faz uma atividade falsa levar 40 segundos no relógio do
  ambiente.
- Os workflows filhos listados em `workflows` também são executados.
  `mockChildWorkflow()` e `mockServiceOperation()` substituem workflows filhos e
  operações de serviço por uma função.
- O handle envia sinais, consultas, atualizações e cancelamentos.
  `env.sleep(3600)` adianta o relógio em uma hora.
- Código que não é determinístico faz o teste falhar, assim como uma execução que
  espera algo que ninguém envia.

O ambiente não tem sessões de worker, fluxos de mensagens, streams de workflow nem
patches preparados, e não aplica timeouts de heartbeat. Teste esses recursos
contra um
[Server de desenvolvimento](/docs/testing/#test-against-a-development-server).

## Testes de replay {#replay}

`replay(definition, history)` de `@durable-workflow/sdk/testing` executa uma
definição de workflow com o histórico gravado de uma execução, sem Server e sem
worker, e retorna os passos que o código enviaria. Faça isso antes de implantar
uma mudança de workflow. Um `outcome` `nondeterminism` significa que o código
alterado não corresponde mais à execução e indica a sequência e o evento gravado.
Um passo com [argumentos diferentes](../features/versioning.md#test) dos gravados
também não corresponde, por exemplo depois que você renomeia um campo de entrada.

O histórico é um destes:

- O arquivo que `dw workflow:history-export` grava, já parseado. Ele contém
  tudo de que `replay()` precisa.
  [Replay com cada SDK](/docs/testing/#service-sdk-replay) traz um exemplo.
- Os eventos de `await client.handle('order-7').history()`. Eles contêm a entrada
  de uma execução que um cliente iniciou. Para um workflow filho, uma execução
  iniciada por um agendamento ou uma execução após continue-as-new, passe a
  entrada na opção `input`, por exemplo `{ input: ['order-7', 1999] }`. Se o
  workflow lê `ctx.now()` antes do seu primeiro resultado, passe também `startedAt`
  da descrição da execução.

Se você criptografa payloads, passe seu decodificador como `decodePayload`. Com
a opção `longs: 'bigint'` do worker, passe ali
`(payload) => fromEnvelope(payload, { longs: 'bigint' })`. Um payload que não
pode ser decodificado lança um erro que informa isso.

Para uma execução com [patches preparados](../features/versioning.md#staged-patches), passe os IDs
deles como `stagedPatchIds` e faça o replay de uma exportação obtida com
`?schema_version=3` na
[rota de exportação](/docs/testing/#replay-before-deployment).

## O que o SDK não oferece {#not-provided}

- Handlers de atualização que aguardam chamadas duráveis, e ramos de membros
  de combinadores que fazem mais de uma chamada durável; veja
  [Atualizações](#updates) e [Grupos paralelos e seleção](#parallel-groups).
- Chamadas de redrive e reparo no nível do cliente por ID de workflow; faça o
  redrive e o reparo por meio de um [handle](#redrive-and-repair).
- Um método de cliente de [uso de versões](../features/versioning.md#check-version-usage).

[O que cada SDK suporta](/docs/capabilities/) compara o suporte de cada SDK.

## Leitura adicional {#further-reading}

- [Referência da API do SDK TypeScript](https://typescript.durable-workflow.com/)
- [Notas de design](https://github.com/durable-workflow/sdk-typescript/tree/main/docs/design)
  sobre o modelo de autoria, o worker, o cliente, os payloads e o
  empacotamento
- [Opções de atividade entre SDKs](../defining-workflows/activities.md#options)
- [Server auto-hospedado](./server.md)
