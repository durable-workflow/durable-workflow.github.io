---
sidebar_position: 3
title: Seu segundo workflow
description: Vá além dos primeiros passos com retentativas, uma aprovação externa, um reinício do worker e uma mudança segura no código, em Go, PHP, Python, Rust ou TypeScript.
tags:
  - getting-started
  - Go
  - PHP
  - Python
  - Rust
  - TypeScript
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Seu segundo workflow {#your-second-workflow}

Em [Primeiros passos](./quickstart.md), um workflow rodou do início ao fim. Esta
página mostra para que serve um workflow: trabalho que falha e é tentado de
novo, uma decisão que vem de fora, um worker que para no meio do caminho e
código novo enquanto ainda há execuções abertas.

O exemplo é um pedido. O workflow verifica o estoque, espera até alguém aprovar
o pedido e faz o envio.

## Antes de começar {#before-you-begin}

- Siga antes o guia [Primeiros passos](./quickstart.md), mas pule a última etapa,
  a limpeza. Esta página usa o Server e a pasta do projeto de lá.
- Instale a [CLI](./polyglot/cli.mdx) e informe a ela onde está o Server:

```bash
curl -fsSL https://durable-workflow.com/install.sh | sh
export DURABLE_WORKFLOW_SERVER_URL=http://localhost:8080
export DURABLE_WORKFLOW_AUTH_TOKEN=dev-token
```

## 1. Execute o worker {#run-the-worker}

Este programa é só um worker. Ele fica em execução e recebe o trabalho de todos
os pedidos.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

Salve isto como `main.go`:

```go title="main.go"
package main

import (
	"context"
	"errors"
	"fmt"
	"log"
	"os"
	"os/signal"
	"syscall"
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	OrderID string `json:"order_id"`
}

type Approval struct {
	By string `json:"by"`
}

var (
	ProcessOrder = dw.Workflow[Order, string]("orders.process")
	CheckStock   = dw.Activity[Order, string]("orders.check-stock")
	Ship         = dw.Activity[Order, string]("orders.ship")
	Approve      = dw.Signal[Approval]("approve")
)

var options = workflow.ActivityOptions{
	StartToCloseTimeout: 30 * time.Second,
	RetryPolicy: &workflow.ActivityRetryPolicy{
		MaxAttempts: 5,
		Backoff:     []time.Duration{2 * time.Second},
	},
}

func processOrder(ctx workflow.Context, order Order) (string, error) {
	if _, err := workflow.CallActivityWithOptions(ctx, CheckStock, order, options); err != nil {
		return "", err
	}
	approval, err := workflow.AwaitSignal(ctx, Approve)
	if err != nil {
		return "", err
	}
	parcel, err := workflow.CallActivityWithOptions(ctx, Ship, order, options)
	if err != nil {
		return "", err
	}
	return fmt.Sprintf("%s, approved by %s", parcel, approval.By), nil
}

func checkStock(ctx context.Context, order Order) (string, error) {
	info, _ := worker.ActivityInfoFromContext(ctx)
	fmt.Printf("check stock for %s, attempt %d\n", order.OrderID, info.AttemptNumber)
	if info.AttemptNumber < 3 {
		return "", errors.New("the stock service doesn't answer")
	}
	return "in stock", nil
}

func ship(_ context.Context, order Order) (string, error) {
	fmt.Printf("ship %s\n", order.OrderID)
	return order.OrderID + " shipped", nil
}

func main() {
	var registry worker.Registry
	if err := errors.Join(
		worker.RegisterActivity(&registry, CheckStock, checkStock),
		worker.RegisterActivity(&registry, Ship, ship),
		worker.RegisterWorkflow(&registry, ProcessOrder, processOrder),
		// Tells the Server that this workflow accepts the signal.
		worker.RegisterSignal(&registry, ProcessOrder, Approve,
			func(workflow.Context, Approval) error { return nil }),
	); err != nil {
		log.Fatal(err)
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	w := worker.New(&registry, worker.Config{
		Endpoint: "http://localhost:8080", Token: "dev-token",
		TaskQueue: "orders", WorkerID: "orders-worker-1",
	})
	fmt.Println("The worker is running. Stop it with Ctrl+C.")
	if err := w.Run(ctx); err != nil && ctx.Err() == nil {
		log.Fatal(err)
	}
}
```

Execute:

```bash
go run .
```

</TabItem>
<TabItem value="php" label="PHP">

Salve isto como `worker.php`:

```php title="worker.php"
<?php

declare(strict_types=1);

require __DIR__.'/vendor/autoload.php';

use DurableWorkflow\Attribute\Activity;
use DurableWorkflow\Attribute\Signal;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Client;
use DurableWorkflow\Worker;
use DurableWorkflow\Worker\ActivityContext;
use DurableWorkflow\Worker\WorkflowContext;

final class ProcessOrder
{
    private const OPTIONS = [
        'start_to_close_timeout' => 30,
        'retry_policy' => ['max_attempts' => 5, 'backoff_seconds' => [2]],
    ];

    /** @param array{order_id: string} $order */
    #[Workflow('orders.process')]
    public function run(WorkflowContext $context, array $order): string
    {
        $context->activity('orders.check-stock', [$order], self::OPTIONS);

        $context->waitCondition(
            static fn (): bool => $context->signals('approve') !== [],
            key: 'order-approved',
        );
        [$approval] = $context->signals('approve')[0];

        $parcel = $context->activity('orders.ship', [$order], self::OPTIONS);

        return "{$parcel}, approved by {$approval['by']}";
    }

    /**
     * Tells the Server that this workflow accepts the signal.
     *
     * @param array{by: string} $approval
     */
    #[Signal('approve')]
    public function approve(array $approval): void
    {
    }
}

final class OrderActivities
{
    /** @param array{order_id: string} $order */
    #[Activity('orders.check-stock')]
    public function checkStock(ActivityContext $context, array $order): string
    {
        echo "check stock for {$order['order_id']}, attempt {$context->attemptNumber}\n";
        if ($context->attemptNumber < 3) {
            throw new RuntimeException("the stock service doesn't answer");
        }

        return 'in stock';
    }

    /** @param array{order_id: string} $order */
    #[Activity('orders.ship')]
    public function ship(ActivityContext $context, array $order): string
    {
        echo "ship {$order['order_id']}\n";

        return "{$order['order_id']} shipped";
    }
}

echo "The worker is running. Stop it with Ctrl+C.\n";
Worker::create(new Client('http://localhost:8080', token: 'dev-token'), 'orders')
    ->register(ProcessOrder::class, OrderActivities::class)
    ->run();
```

Execute:

```bash
php worker.php
```

</TabItem>
<TabItem value="python" label="Python">

Salve isto como `worker.py`:

```python title="worker.py"
import asyncio

from durable_workflow import ActivityRetryPolicy, Client, Worker, activity, workflow

OPTIONS = {
    "start_to_close_timeout": 30,
    "retry_policy": ActivityRetryPolicy(max_attempts=5, backoff_seconds=[2]),
}


@workflow.defn(name="orders.process")
class ProcessOrder:
    def __init__(self) -> None:
        self.approval: dict | None = None

    @workflow.signal("approve")
    def approve(self, approval: dict) -> None:
        self.approval = approval

    def run(self, ctx: workflow.WorkflowContext, order: dict):
        yield ctx.schedule_activity("orders.check-stock", [order], **OPTIONS)
        yield ctx.wait_condition(lambda: self.approval is not None, key="order-approved")
        parcel = yield ctx.schedule_activity("orders.ship", [order], **OPTIONS)
        return f"{parcel}, approved by {self.approval['by']}"


@activity.defn(name="orders.check-stock")
async def check_stock(order: dict) -> str:
    attempt = activity.context().info.attempt_number
    print(f"check stock for {order['order_id']}, attempt {attempt}")
    if attempt < 3:
        raise RuntimeError("the stock service doesn't answer")
    return "in stock"


@activity.defn(name="orders.ship")
async def ship(order: dict) -> str:
    print(f"ship {order['order_id']}")
    return f"{order['order_id']} shipped"


async def main() -> None:
    async with Client("http://localhost:8080", token="dev-token") as client:
        worker = Worker(
            client,
            task_queue="orders",
            workflows=[ProcessOrder],
            activities=[check_stock, ship],
        )
        print("The worker is running. Stop it with Ctrl+C.")
        await worker.run()


asyncio.run(main())
```

Ative antes o ambiente virtual: `. .venv/bin/activate`.

Execute:

```bash
python worker.py
```

</TabItem>
<TabItem value="rust" label="Rust">

Salve isto como `src/main.rs`:

```rust title="src/main.rs"
use std::time::Duration;

use durable_workflow::{ActivityOptions, ActivityRetryPolicy, Client, Error, Result, Worker, json};

fn options() -> ActivityOptions {
    ActivityOptions::new()
        .start_to_close_timeout(Duration::from_secs(30))
        .retry_policy(ActivityRetryPolicy::new(5).backoff_intervals([Duration::from_secs(2)]))
}

#[tokio::main]
async fn main() -> Result<()> {
    let client = Client::builder("http://localhost:8080")
        .token(Some("dev-token".to_string()))
        .build()?;
    let mut worker = Worker::new(client, "orders");

    worker.register_workflow("orders.process", |ctx, input| async move {
        let order = input[0].clone();
        ctx.activity_with_options("orders.check-stock", options(), json!([order.clone()]))
            .await?;
        let approval = ctx.next_signal("approve").await?;
        let parcel = ctx
            .activity_with_options("orders.ship", options(), json!([order]))
            .await?;
        let by = approval[0]["by"].as_str().unwrap_or_default();
        Ok(json!(format!(
            "{}, approved by {by}",
            parcel.as_str().unwrap_or_default()
        )))
    });
    // Tells the Server that this workflow accepts the signal.
    worker.declare_workflow_signals("orders.process", &["approve"])?;

    worker.register_activity("orders.check-stock", |ctx, input| async move {
        let attempt = ctx.retry_info().attempt_number();
        println!(
            "check stock for {}, attempt {}",
            input[0]["order_id"], attempt
        );
        if attempt < 3 {
            return Err(Error::activity_handler("the stock service doesn't answer"));
        }
        Ok(json!("in stock"))
    });
    worker.register_activity("orders.ship", |_ctx, input| async move {
        let order_id = input[0]["order_id"].as_str().unwrap_or_default();
        println!("ship {order_id}");
        Ok(json!(format!("{order_id} shipped")))
    });

    println!("The worker is running. Stop it with Ctrl+C.");
    worker.run_until(durable_workflow::stop_signal()).await?;
    Ok(())
}
```

Execute:

```bash
cargo run
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

Salve isto como `worker.ts`:

```ts title="worker.ts"
import { implementActivity, Worker } from '@durable-workflow/sdk/worker';
import { defineActivity, defineSignal, defineWorkflow, withActivityOptions } from '@durable-workflow/sdk/workflow';

type Order = { order_id: string };

const options = { startToCloseTimeout: 30, retryPolicy: { maxAttempts: 5, backoffSeconds: [2] } };
const checkStock = defineActivity<[order: Order], string>('orders.check-stock');
const ship = defineActivity<[order: Order], string>('orders.ship');
const approve = defineSignal<[approval: { by: string }]>('approve');

const processOrder = defineWorkflow(
  'orders.process',
  async (ctx, order: Order) => {
    await ctx.activity(withActivityOptions(checkStock, options), order);
    const [approval] = await ctx.waitForSignal(approve);
    const parcel = await ctx.activity(withActivityOptions(ship, options), order);
    return `${parcel}, approved by ${approval.by}`;
  },
  { signals: [approve] },
);

const worker = new Worker({
  endpoint: 'http://localhost:8080',
  token: 'dev-token',
  taskQueue: 'orders',
  workflows: [processOrder],
  activities: [
    implementActivity(checkStock, (ctx, order) => {
      console.log(`check stock for ${order.order_id}, attempt ${ctx.info.attemptNumber}`);
      if (ctx.info.attemptNumber < 3) throw new Error("the stock service doesn't answer");
      return 'in stock';
    }),
    implementActivity(ship, (_ctx, order) => {
      console.log(`ship ${order.order_id}`);
      return `${order.order_id} shipped`;
    }),
  ],
});

const stop = new AbortController();
process.once('SIGINT', () => stop.abort());
console.log('The worker is running. Stop it with Ctrl+C.');
await worker.run({ signal: stop.signal });
```

Execute:

```bash
node worker.ts
```

</TabItem>
</Tabs>

Deixe o worker em execução e use um segundo terminal nos próximos passos. Defina
nele também as duas variáveis acima.

## 2. Inicie um pedido {#start-an-order}

```bash
dw workflow:start --type=orders.process --task-queue=orders \
  --workflow-id=order-1 --input='[{"order_id":"order-1"}]'
```

`--input` é a lista de argumentos do workflow. A fila de tarefas liga o workflow
ao seu worker, então os dois precisam usar o mesmo nome.

O worker mostra como uma atividade que falha é repetida:

```text
check stock for order-1, attempt 1
check stock for order-1, attempt 2
check stock for order-1, attempt 3
```

O programa faz as duas primeiras tentativas falharem. As opções no código
permitem cinco tentativas, com dois segundos de intervalo, e dão 30 segundos a
cada uma. Depois da última tentativa, o erro chegaria ao seu workflow, e um
workflow que não trata o erro falha.

## 3. Reinicie o worker enquanto o pedido espera {#restart-the-worker}

Agora o pedido espera a aprovação:

```bash
dw workflow:describe order-1
```

Pare o worker com Ctrl+C e inicie-o de novo com o mesmo comando. O pedido
continua lá, porque o estado dele fica no Server. O worker também não verifica o
estoque outra vez, porque esse resultado já está registrado.

Se o worker cair enquanto uma atividade está em execução, ela é entregue de novo
a um worker quando os 30 segundos terminam. Para isso é preciso ter uma
política de retentativa: sem ela, a atividade já gastou sua única tentativa.

## 4. Aprove o pedido {#approve-the-order}

```bash
dw workflow:signal order-1 approve --input='[{"by":"Ada"}]'
dw workflow:describe order-1
```

O worker exibe `ship order-1`. O pedido está concluído, e a saída é
`order-1 shipped, approved by Ada`. No
[Waterline](http://localhost:8080/waterline/) você vê cada etapa, inclusive as
duas tentativas que falharam.

Seu próprio programa envia sinais pelo SDK. Consulte
[Sinais](./features/signals.md).

## 5. Mude o código enquanto um pedido espera {#change-the-code}

Inicie um segundo pedido e deixe-o esperando a aprovação:

```bash
dw workflow:start --type=orders.process --task-queue=orders \
  --workflow-id=order-2 --input='[{"order_id":"order-2"}]'
```

Os pedidos novos devem fazer uma pausa de cinco segundos antes da aprovação. Para
continuar uma execução aberta, o worker percorre seu código de novo com os
resultados registrados. Por isso, `order-2` precisa encontrar as mesmas etapas de
antes. É disso que `patched` cuida: devolve true para as execuções novas e false
para uma execução que já passou desse ponto.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

Adicione isto acima da linha com `workflow.AwaitSignal`:

```go
if workflow.Patched(ctx, "pause-before-approval") {
	if err := workflow.Sleep(ctx, 5*time.Second); err != nil {
		return "", err
	}
}
```

</TabItem>
<TabItem value="php" label="PHP">

Adicione isto acima da linha com `$context->waitCondition`:

```php
if ($context->patched('pause-before-approval')) {
    $context->sleep(5);
}
```

</TabItem>
<TabItem value="python" label="Python">

Adicione isto acima da linha com `ctx.wait_condition`:

```python
if (yield ctx.patched("pause-before-approval")):
    yield ctx.sleep(5)
```

</TabItem>
<TabItem value="rust" label="Rust">

Adicione isto acima da linha com `ctx.next_signal`:

```rust
if ctx.patched("pause-before-approval")? {
    ctx.sleep(Duration::from_secs(5)).await?;
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

Adicione isto acima da linha com `ctx.waitForSignal`:

```js
if (await ctx.patched('pause-before-approval')) {
  await ctx.sleep(5);
}
```

</TabItem>
</Tabs>

Reinicie o worker, aprove `order-2` e inicie `order-3`:

```bash
dw workflow:signal order-2 approve --input='[{"by":"Ada"}]'
dw workflow:start --type=orders.process --task-queue=orders \
  --workflow-id=order-3 --input='[{"order_id":"order-3"}]'
```

`order-2` é enviado sem a pausa. `order-3` primeiro faz a pausa e depois espera a
própria aprovação.

Se você esquecer `patched`, `order-2` para no ponto em que o código não
corresponde mais. O Waterline mostra "Replay blocked" e o lugar no seu código.
Corrija o código ou volte ao antigo, reinicie o worker e execute
`dw workflow:repair order-2`.

A execução não continua sozinha. Se ela espera com um limite de tempo, faça o
reparo antes que ele termine, porque depois disso um sinal que chegou nesse
meio-tempo já não conta. O Server 3.74.0 não consegue reparar uma execução
assim. Nessa versão, envie o sinal outra vez antes que o limite termine.
[Versionamento](./features/versioning.md) traz as regras para mudanças maiores.

## Quando algo não avança {#when-something-does-not-move}

```bash
dw debug workflow order-2
```

A resposta diz o que a execução está esperando. O comando também encontra as
causas mais comuns: nenhum worker em execução, um worker em outra fila de tarefas
ou um tipo com outro nome.

## Próximos passos {#next-steps}

- [Opções de atividade](./defining-workflows/activities.md#options): todos os timeouts e
  configurações de retentativa.
- [Falhas e recuperação](./failures-and-recovery.md): o que acontece quando algo
  quebra e como tratar isso no código.
- [Restrições de workflow](./constraints/workflow-constraints.md): o que o código
  de workflow não pode fazer, como ler o relógio.
- O guia da sua linguagem: [Go](./polyglot/go.md), [PHP](./polyglot/php.md),
  [Python](./polyglot/python.md), [Rust](./polyglot/rust.md),
  [TypeScript](./polyglot/typescript.md).
- Quando terminar, remova o Server com os
  [comandos de limpeza](./quickstart.md#clean-up).
