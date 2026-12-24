---
sidebar_position: 2.2
title: Filas vs. workflows
description: Quando uma fila de jobs como Sidekiq, Celery, BullMQ ou SQS é a ferramenta certa, os sinais de que um processo não cabe mais nela e o que muda quando você o leva para um workflow durável.
tags:
  - concepts
  - queues
  - workflows
keywords:
  - fila de jobs em segundo plano ou motor de workflows
  - alternativa a Sidekiq Celery BullMQ SQS
  - jobs em segundo plano com várias etapas
  - falha parcial em fila de jobs
  - orquestração vs coreografia de workflows
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Filas vs. workflows {#queues-vs-workflows}

Uma fila de jobs executa um trabalho mais tarde, em outra máquina, e tenta de
novo se ele falhar. Um workflow durável lembra até onde chegou um processo de
várias etapas e continua dali depois de uma queda, de um deploy ou de uma longa
espera.

**Fique com a fila** quando cada job se basta. **Use um workflow** quando o que
importa é o processo inteiro e você já está escrevendo código para lembrar em
que ponto cada um está.

Muitas equipes usam os dois. Você não precisa trocar uma fila que funciona.

## Quando uma fila é a ferramenta certa {#when-a-queue-is-enough}

Continue com a sua fila quando a maior parte disto for verdade:

- **Um job, um efeito.** Enviar um e-mail, redimensionar uma imagem, atualizar
  um cache, entregar um webhook.
- **Repetir tudo não causa problema.** Rodar o job inteiro de novo dá o mesmo
  resultado.
- **Ninguém espera pelo resultado.** Nenhuma etapa posterior depende do que o job
  devolveu.
- **Volume importa mais do que histórico.** Um workflow registra cada etapa em um
  banco de dados, então uma etapa custa mais do que publicar uma mensagem.

As filas também vão além de jobs isolados. Os [batches do Sidekiq](https://github.com/sidekiq/sidekiq/wiki/Batches)
(um recurso do Sidekiq Pro) executam um callback quando um conjunto de jobs termina,
o [canvas do Celery](https://docs.celeryq.dev/en/stable/userguide/canvas.html)
monta chains, groups e chords, e os
[flows do BullMQ](https://docs.bullmq.io/guide/flows/) fazem um job pai esperar pelos
filhos. Se o seu processo é uma cadeia fixa, ou um fan-out com um único callback, um
desses recursos pode ser tudo de que você precisa.

## Sinais de que a fila ficou pequena {#tipping-points}

| O que você percebe | O que falta | Leia a seguir |
| --- | --- | --- |
| Uma nova tentativa repete etapas que já deram certo | Um registro de cada etapa concluída | [Falhas parciais](#partial-failures) |
| Uma coluna `status` e um cron job que passa varrendo | Um processo que acorda sozinho | [Colunas de status e jobs de varredura](#status-and-cron) |
| Jobs que dormem, fazem polling ou voltam para a fila durante dias | Uma espera que não ocupa nenhum worker | [Esperas longas e aprovações](#long-waits) |
| Uma função que estoura o tempo limite | Trabalho que não fica preso a uma única invocação | [Limites de tempo em serverless](#serverless-timeouts) |
| Ninguém sabe dizer por que um pedido travou | Um lugar que reúna o processo inteiro | [Coreografia e orquestração](#choreography-vs-orchestration) |

### Falhas parciais {#partial-failures}

Um job cobra o cartão, reserva o estoque e agenda a transportadora. O serviço de
estoque está fora do ar, então o job falha e a fila o executa de novo desde o começo.
Agora a cobrança roda outra vez.

As filas não escondem isso. O [Sidekiq](https://github.com/sidekiq/sidekiq/wiki/Best-Practices)
executa um job pelo menos uma vez e pede que você o torne idempotente.
O [BullMQ](https://docs.bullmq.io/patterns/idempotent-jobs) recomenda jobs tão
atômicos e simples quanto possível. As
[filas padrão do Amazon SQS](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/standard-queues-at-least-once-delivery.html)
podem entregar uma mensagem mais de uma vez.

Então você divide o job, ou salva o número da etapa e pula o que já foi feito. O
BullMQ documenta essa segunda abordagem como
[process step jobs](https://docs.bullmq.io/patterns/process-step-jobs): o job
guarda a etapa atual nos próprios dados e decide o que fazer a partir dela. Funciona
bem para duas ou três etapas. Depois disso, você está mantendo um pequeno motor de
workflows.

Um workflow salva cada etapa concluída para você. Uma nova tentativa repete só a
etapa que falhou, até o limite que você definir.

### Colunas de status e jobs de varredura {#status-and-cron}

Uma tabela `orders` ganha uma coluna `status`. Depois vêm `status_changed_at`,
`attempts` e `locked_by`. Um cron job procura linhas que estão em `pending` há tempo
demais. Um segundo encontra as linhas que o primeiro deixou passar.

Agora o processo está espalhado entre essas consultas, e cada regra nova acrescenta
mais uma. Em um workflow, a espera e o prazo são linhas de código ao lado da etapa a
que pertencem. Consulte
[Substitua uma coluna de status e seu cron job](./workflow-patterns.md#status-column-and-cron).

### Esperas longas e aprovações {#long-waits}

"Mande um lembrete em três dias, a menos que a pessoa já tenha respondido" é difícil
para uma fila, porque a mensagem precisa ficar guardada em algum lugar até lá:

- A [documentação do Celery](https://docs.celeryq.dev/en/stable/userguide/calling.html#eta-and-countdown)
  diz que `eta` e `countdown` não são recomendados para um futuro distante, porque
  os workers buscam essas tarefas na hora e as mantêm na memória.
- Os [temporizadores de mensagens do SQS](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-message-timers.html)
  atrasam uma mensagem por minutos, não por dias. Para prazos maiores, a AWS indica o
  EventBridge Scheduler.
- O [Sidekiq](https://github.com/sidekiq/sidekiq/wiki/Scheduled-Jobs) e o
  [BullMQ](https://docs.bullmq.io/guide/jobs/delayed) conseguem agendar um job para
  mais tarde, mas a parte do "a menos que já tenha respondido" continua por sua conta.

Um workflow espera por um [temporizador durável](./features/timers.md), por um
[sinal](./features/signals.md) ou pelo que
[chegar primeiro](./features/condition-waits.md#wait-with-a-time-limit). Quem guarda a espera é o Server, então
nenhum worker fica ocupado. Consulte
[Aprovações com prazo](./workflow-patterns.md#approval-with-deadline).

### Limites de tempo em serverless {#serverless-timeouts}

Uma função serverless tem um tempo máximo de execução. No
[AWS Lambda](https://docs.aws.amazon.com/lambda/latest/dg/configuration-timeout.html),
você define o timeout, até um limite fixo. Um trabalho mais demorado precisa ser
cortado em pedaços que depois se reencontrem.

Com um workflow, a função inicia o processo e retorna. Consulte
[Repasse o trabalho que não cabe em uma função](./workflow-patterns.md#serverless-timeout).
Se você quer ficar inteiramente dentro da AWS, veja também as Lambda durable functions
e o Step Functions; o
[guia de comparação](./comparing-workflow-engines.md#cloud-state-machines) fala dos dois.

### Coreografia e orquestração {#choreography-vs-orchestration}

Na **coreografia**, cada serviço reage a eventos e publica os seus. A cobrança ouve
`order.placed` e emite `payment.captured`; o armazém ouve esse evento e emite
`stock.reserved`. Os serviços continuam independentes, e isso é ótimo quando eles
realmente são: análise de dados, indexação de busca e notificações podem reagir a um
pedido sem que o pedido se importe.

Fica mais difícil quando as etapas dependem umas das outras. O processo só existe como
a soma das assinaturas de eventos, então responder "o que acontece depois do pagamento?"
ou "por que este pedido parou?" exige ler o código de vários projetos.

Na **orquestração**, um workflow chama cada etapa e decide o que vem depois. A ordem
das etapas fica em uma única função, e cada execução tem um único histórico. O preço é
que o workflow conhece todas as etapas que chama.

Dá para combinar: orquestre as etapas que precisam concordar entre si e publique eventos
para todo o resto.

## Veja a diferença {#example}

Este pedido tem três etapas: cobrar, reservar e enviar. O armazém está "fora do ar" na
primeira vez, então `orders.reserve` falha uma vez. Em um único job de fila, a nova
tentativa cobraria o cliente outra vez. Aqui, só a reserva é repetida.

Inicie o Server local e instale um SDK como mostra o guia
[Primeiros passos](./quickstart.md#start-the-local-server) e depois rode um destes
programas. Cada exemplo reúne o workflow, suas atividades, um worker e um
cliente em um só programa, ou em dois no caso do PHP.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package main

import (
	"context"
	"crypto/rand"
	"errors"
	"fmt"
	"log"
	"sync/atomic"
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/client"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID string `json:"id"`
}

var (
	FulfillOrder = dw.Workflow[Order, string]("orders.fulfill")
	Charge       = dw.Activity[Order, string]("orders.charge")
	Reserve      = dw.Activity[Order, string]("orders.reserve")
	Ship         = dw.Activity[Order, string]("orders.ship")

	charges, reservations, shipments atomic.Int32
)

func fulfillOrder(ctx workflow.Context, order Order) (string, error) {
	retry := workflow.ActivityOptions{RetryPolicy: &workflow.ActivityRetryPolicy{
		MaxAttempts: 5, Backoff: []time.Duration{time.Second},
	}}
	if _, err := workflow.CallActivityWithOptions(ctx, Charge, order, retry); err != nil {
		return "", err
	}
	if _, err := workflow.CallActivityWithOptions(ctx, Reserve, order, retry); err != nil {
		return "", err
	}
	return workflow.CallActivityWithOptions(ctx, Ship, order, retry)
}

func charge(_ context.Context, order Order) (string, error) {
	charges.Add(1)
	return "payment-" + order.ID, nil
}

func reserve(_ context.Context, order Order) (string, error) {
	if reservations.Add(1) == 1 {
		return "", errors.New("the warehouse is offline")
	}
	return "stock-" + order.ID, nil
}

func ship(_ context.Context, order Order) (string, error) {
	shipments.Add(1)
	return "parcel-" + order.ID, nil
}

func main() {
	ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
	defer cancel()
	const endpoint, token, queue = "http://localhost:8080", "dev-token", "orders-go"

	var registry worker.Registry
	if err := errors.Join(
		worker.RegisterWorkflow(&registry, FulfillOrder, fulfillOrder),
		worker.RegisterActivity(&registry, Charge, charge),
		worker.RegisterActivity(&registry, Reserve, reserve),
		worker.RegisterActivity(&registry, Ship, ship),
	); err != nil {
		log.Fatal(err)
	}
	w := worker.New(&registry, worker.Config{
		Endpoint: endpoint, Token: token, TaskQueue: queue, WorkerID: "orders-" + rand.Text(),
	})
	go func() {
		if err := w.Run(ctx); err != nil && ctx.Err() == nil {
			log.Print(err)
		}
	}()
	defer w.Stop(context.Background())

	sdk, err := client.New(client.Config{Endpoint: endpoint, Token: token})
	if err != nil {
		log.Fatal(err)
	}
	handle, err := client.Start(ctx, sdk, FulfillOrder, client.StartOptions{
		WorkflowID: "order-" + rand.Text()[:8], TaskQueue: queue,
	}, Order{ID: "1042"})
	if err != nil {
		log.Fatal(err)
	}
	result, err := handle.Result(ctx)
	if err != nil {
		log.Fatal(err)
	}
	fmt.Printf("%s: charged %d, reserved %d, shipped %d\n",
		result, charges.Load(), reservations.Load(), shipments.Load())
}
```

</TabItem>
<TabItem value="php" label="PHP">

O worker e o cliente são programas separados. Salve o worker como `worker.php`:

```php
<?php

declare(strict_types=1);

require __DIR__.'/vendor/autoload.php';

use DurableWorkflow\Client;
use DurableWorkflow\Worker;
use DurableWorkflow\Worker\ActivityContext;
use DurableWorkflow\Worker\WorkflowContext;

$client = new Client('http://localhost:8080', token: 'dev-token');
$worker = new Worker($client, 'orders-php');

$worker->registerWorkflow(
    'orders.fulfill',
    static function (WorkflowContext $context, string $orderId): string {
        $retry = ['retry_policy' => ['max_attempts' => 5, 'backoff_seconds' => [1]]];
        $context->activity('orders.charge', [$orderId], $retry);
        $context->activity('orders.reserve', [$orderId], $retry);

        return $context->activity('orders.ship', [$orderId], $retry);
    },
);

$worker->registerActivity('orders.charge', static function (ActivityContext $context, string $orderId): string {
    echo "charge {$orderId}\n";

    return "payment-{$orderId}";
});

$reservations = 0;
$worker->registerActivity('orders.reserve', static function (ActivityContext $context, string $orderId) use (&$reservations): string {
    echo "reserve {$orderId}\n";
    if (++$reservations === 1) {
        throw new RuntimeException('the warehouse is offline');
    }

    return "stock-{$orderId}";
});

$worker->registerActivity('orders.ship', static function (ActivityContext $context, string $orderId): string {
    echo "ship {$orderId}\n";

    return "parcel-{$orderId}";
});

$worker->run();
```

Salve o cliente como `start.php` e rode-o enquanto `php worker.php` estiver em execução:

```php
<?php

declare(strict_types=1);

require __DIR__.'/vendor/autoload.php';

use DurableWorkflow\Client;

$client = new Client('http://localhost:8080', token: 'dev-token');
$handle = $client->startWorkflow(
    workflowType: 'orders.fulfill',
    workflowId: 'order-'.bin2hex(random_bytes(4)),
    taskQueue: 'orders-php',
    input: ['1042'],
);

echo $handle->result(timeoutSeconds: 60)."\n";
```

O worker imprime `charge` uma vez, `reserve` duas vezes e `ship` uma vez.

</TabItem>
<TabItem value="python" label="Python">

```python
import asyncio
import uuid
from collections import Counter

from durable_workflow import ActivityRetryPolicy, Client, Worker, activity, workflow

calls = Counter()


@activity.defn(name="orders.charge")
async def charge(order_id: str) -> str:
    calls["charged"] += 1
    return f"payment-{order_id}"


@activity.defn(name="orders.reserve")
async def reserve(order_id: str) -> str:
    calls["reserved"] += 1
    if calls["reserved"] == 1:
        raise RuntimeError("the warehouse is offline")
    return f"stock-{order_id}"


@activity.defn(name="orders.ship")
async def ship(order_id: str) -> str:
    calls["shipped"] += 1
    return f"parcel-{order_id}"


@workflow.defn(name="orders.fulfill")
class FulfillOrder:
    def run(self, ctx, order_id):
        retry = ActivityRetryPolicy(max_attempts=5, backoff_seconds=[1])
        yield ctx.schedule_activity("orders.charge", [order_id], retry_policy=retry)
        yield ctx.schedule_activity("orders.reserve", [order_id], retry_policy=retry)
        return (yield ctx.schedule_activity("orders.ship", [order_id], retry_policy=retry))


async def main():
    workflow_id = f"order-{uuid.uuid4().hex[:8]}"
    async with Client("http://localhost:8080", token="dev-token") as client:
        handle = await client.start_workflow(
            workflow_type="orders.fulfill",
            task_queue="orders-python",
            workflow_id=workflow_id,
            input=["1042"],
        )
        worker = Worker(
            client,
            task_queue="orders-python",
            workflows=[FulfillOrder],
            activities=[charge, reserve, ship],
        )
        await worker.run_until(workflow_id=workflow_id, timeout=60.0)
        print(await handle.result(timeout=10.0), dict(calls))


asyncio.run(main())
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use std::sync::atomic::{AtomicU32, Ordering::SeqCst};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use durable_workflow::{
    json, ActivityError, ActivityOptions, ActivityRetryPolicy, Client, Result, Worker,
    WorkflowResultOptions,
};

static CHARGES: AtomicU32 = AtomicU32::new(0);
static RESERVATIONS: AtomicU32 = AtomicU32::new(0);
static SHIPMENTS: AtomicU32 = AtomicU32::new(0);

#[tokio::main]
async fn main() -> Result<()> {
    let client = Client::builder("http://localhost:8080")
        .token(Some("dev-token".to_string()))
        .build()?;
    let mut worker = Worker::new(client.clone(), "orders-rust");

    worker.register_workflow("orders.fulfill", |ctx, order| async move {
        let retry = ActivityOptions::new().retry_policy(
            ActivityRetryPolicy::new(5).backoff_intervals([Duration::from_secs(1)]),
        );
        ctx.activity_with_options("orders.charge", retry.clone(), order.clone()).await?;
        ctx.activity_with_options("orders.reserve", retry.clone(), order.clone()).await?;
        ctx.activity_with_options("orders.ship", retry, order).await
    });
    worker.register_activity("orders.charge", |_ctx, _order| async move {
        CHARGES.fetch_add(1, SeqCst);
        Ok(json!("payment-1042"))
    });
    worker.register_activity("orders.reserve", |_ctx, _order| async move {
        if RESERVATIONS.fetch_add(1, SeqCst) == 0 {
            return Err(ActivityError::new("Offline", "the warehouse is offline").into());
        }
        Ok(json!("stock-1042"))
    });
    worker.register_activity("orders.ship", |_ctx, _order| async move {
        SHIPMENTS.fetch_add(1, SeqCst);
        Ok(json!("parcel-1042"))
    });
    worker.register().await?;

    let suffix = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_millis();
    let handle = client
        .start_workflow("orders.fulfill", "orders-rust", &format!("order-{suffix}"), json!(["1042"]))
        .await?;
    let watcher = handle.clone();
    worker
        .run_until(async move {
            while !watcher.describe().await.is_ok_and(|run| run.is_terminal()) {
                tokio::time::sleep(Duration::from_millis(500)).await;
            }
        })
        .await?;

    println!(
        "{}: charged {}, reserved {}, shipped {}",
        handle.result(WorkflowResultOptions::default()).await?,
        CHARGES.load(SeqCst),
        RESERVATIONS.load(SeqCst),
        SHIPMENTS.load(SeqCst),
    );
    Ok(())
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="fulfill-order.ts"
import { Client } from '@durable-workflow/sdk/client';
import { implementActivity, Worker } from '@durable-workflow/sdk/worker';
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const retry = { retryPolicy: { maxAttempts: 5, backoffSeconds: [1] } };
const charge = defineActivity<[orderId: string], string>('orders.charge', retry);
const reserve = defineActivity<[orderId: string], string>('orders.reserve', retry);
const ship = defineActivity<[orderId: string], string>('orders.ship', retry);

const fulfillOrder = defineWorkflow('orders.fulfill', async (ctx, orderId: string) => {
  await ctx.activity(charge, orderId);
  await ctx.activity(reserve, orderId);
  return ctx.activity(ship, orderId);
});

const calls = { charged: 0, reserved: 0, shipped: 0 };
const connection = { endpoint: 'http://localhost:8080', token: 'dev-token' };
const taskQueue = 'orders-typescript';

const worker = new Worker({
  ...connection,
  taskQueue,
  workflows: [fulfillOrder],
  activities: [
    implementActivity(charge, (_ctx, orderId) => {
      calls.charged += 1;
      return `payment-${orderId}`;
    }),
    implementActivity(reserve, (_ctx, orderId) => {
      calls.reserved += 1;
      if (calls.reserved === 1) throw new Error('the warehouse is offline');
      return `stock-${orderId}`;
    }),
    implementActivity(ship, (_ctx, orderId) => {
      calls.shipped += 1;
      return `parcel-${orderId}`;
    }),
  ],
});
const stop = new AbortController();
const running = worker.run({ signal: stop.signal });

try {
  const handle = await new Client(connection).start(fulfillOrder, {
    workflowId: `order-${crypto.randomUUID().slice(0, 8)}`,
    taskQueue,
    args: ['1042'],
  });
  console.log(await handle.result({ timeoutMs: 60_000 }), calls);
} finally {
  stop.abort();
  await running;
}
```

</TabItem>
</Tabs>

**Resultado esperado:** `parcel-1042`, com uma cobrança, duas tentativas de reserva e
um envio. A cobrança não se repete, porque o Server já tinha registrado o resultado
dela.

Se você parar o programa no meio, o pedido dele continua aberto no Server. Quando você
rodar o programa de novo, o worker também termina esse pedido, e as contagens passam a
incluir os dois.

## O que um workflow não resolve {#what-stays-your-job}

- **As atividades ainda precisam ser idempotentes.** Se um worker cobra o
  cartão e morre antes de avisar o Server, a política de retentativa acima entrega a
  cobrança a outro worker.
  [Sem uma política](./defining-workflows/activities.md#options), a atividade
  falha, embora o cartão tenha sido cobrado. Passe o
  [ID de execução da atividade](./constraints/execution-guarantees.md#default-idempotency-surfaces)
  ao provedor de pagamento como chave de idempotência.
- **O código de workflow precisa ser determinístico.** O SDK faz o replay dele para
  reconstruir o estado, então relógio, valores aleatórios e chamadas de rede ficam nas
  atividades. Consulte
  [Restrições de workflow](./constraints/workflow-constraints.md).
- **Você opera um serviço a mais.** O [Server](./polyglot/server.md) e o banco de dados
  dele precisam de deploy, backup e atualização.
- **Mudanças no código pedem cuidado.** As execuções que já estão abertas fazem o replay
  com o código novo. Consulte [Versionamento](./features/versioning.md).

## Migre um processo por vez {#move-one-process}

1. **Escolha o processo que mais dá trabalho.** Procure aquele que tem uma coluna de
   status, um job de varredura e instruções escritas para quando algo trava. Deixe na
   fila os jobs de uma etapa só.
2. **Transforme as etapas em atividades.** O corpo de cada job normalmente é aproveitado
   sem mudanças.
3. **Escreva a ordem das etapas como um workflow.** Dê a cada execução um ID que venha
   dos seus próprios dados, como `order-1042`. Assim, uma segunda tentativa de iniciar um
   processo aberto é
   [recusada ou reaproveitada](./defining-workflows/starting-workflows.md#instance-ids-and-run-ids), em vez de duplicada.
4. **Mande para ele só o trabalho novo.** Sua aplicação web ou um job de fila que já
   existe pode iniciar o workflow. Deixe os jobs antigos terminarem onde estão.
5. **Apague o job de varredura** quando a última linha antiga estiver encerrada.

## Próximos passos {#next-steps}

- [Padrões de workflow](./workflow-patterns.md): aprovações, loops de agentes, tabelas
  de status, sagas e trabalho repassado por funções serverless.
- [Compare motores de workflow](./comparing-workflow-engines.md): onde o Durable
  Workflow se encaixa e quando escolher outra ferramenta.
- [Primeiros passos](./quickstart.md): rode seu primeiro workflow.
