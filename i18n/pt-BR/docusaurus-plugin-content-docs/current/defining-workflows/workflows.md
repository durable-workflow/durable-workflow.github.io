---
sidebar_position: 1
title: Workflows
description: Defina um tipo de workflow no SDK de Go, PHP, Python, Rust ou TypeScript, registre-o em um worker e mantenha seu código seguro para replay no Durable Workflow Server.
tags:
  - authoring
  - workflows
  - determinism
keywords:
  - definição de workflow durável
  - nome de tipo de workflow
  - código de workflow determinístico
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Workflows {#workflows}

Um workflow é código de orquestração durável. Você o escreve em qualquer um
dos SDKs de Go, PHP, Python, Rust ou TypeScript e o executa no seu próprio
worker. O Server auto-hospedado nunca executa código de workflow. Ele
armazena o histórico de cada execução, entrega tarefas de workflow aos
workers que consultam a fila de tarefas da execução e registra os comandos
que esses workers devolvem.

## O que o Server registra {#what-the-server-records}

- **Um nome de tipo.** Todo workflow é registrado e iniciado sob um nome de
  tipo em string, de 1 a 255 bytes, como `orders.process`. O histórico
  armazena esse nome, nunca um caminho de classe, função ou módulo. Por
  isso, um workflow escrito em um SDK pode ser iniciado, ou chamado como
  filho, a partir de qualquer outro SDK pelo mesmo nome.
- **O histórico de uma execução.** Iniciar um workflow registra um evento
  `WorkflowStarted` com o tipo, a fila de tarefas e a entrada codificada, e
  cria a primeira tarefa de workflow. Cada tarefa de workflow que o worker
  conclui adiciona os comandos que ele devolveu, como agendar uma atividade
  ou iniciar um temporizador, como eventos tipados do histórico.
- **Tarefas de workflow, não código de workflow.** Uma tarefa de workflow
  carrega o histórico da execução. O worker faz o replay da função de
  workflow contra esse histórico até a próxima chamada durável e então
  devolve os novos comandos. Quando uma atividade termina ou um temporizador
  dispara, o Server cria a próxima tarefa de workflow, e qualquer worker da
  fila que registre o tipo pode assumi-la.

O Server recusa a conclusão de uma tarefa de workflow que viole suas regras,
por exemplo uma grande demais ou que excederia um
[limite estrutural](../constraints/structural-limits.md). Uma conclusão
recusada não registra nada.

## Defina e registre um workflow {#define-and-register}

Cada exemplo define um workflow `orders.process` que chama uma atividade
`orders.charge` e depois registra os dois em um worker que consulta a fila
de tarefas `orders`. O worker se conecta ao Server com as
[variáveis de ambiente compartilhadas](../polyglot/sdk-environment.md).

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

Um workflow em Go é uma função que recebe um `workflow.Context` e uma struct
de entrada. Uma referência tipada vincula o nome no wire aos tipos de Go.

```go
package orders

import (
	"context"
	"os"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID     string
	Amount int64
}

var (
	ProcessOrder = dw.Workflow[Order, string]("orders.process")
	Charge       = dw.Activity[Order, string]("orders.charge")
)

func processOrder(ctx workflow.Context, order Order) (string, error) {
	return workflow.CallActivity(ctx, Charge, order)
}

func charge(_ context.Context, order Order) (string, error) {
	return "receipt-" + order.ID, nil
}

func Run(ctx context.Context) error {
	var registry worker.Registry
	if err := worker.RegisterWorkflow(&registry, ProcessOrder, processOrder); err != nil {
		return err
	}
	if err := worker.RegisterActivity(&registry, Charge, charge); err != nil {
		return err
	}
	w := worker.New(&registry, worker.Config{
		Endpoint:  os.Getenv("DURABLE_WORKFLOW_SERVER_URL"),
		Token:     os.Getenv("DURABLE_WORKFLOW_AUTH_TOKEN"),
		TaskQueue: "orders",
	})
	return w.Run(ctx)
}
```

Consulte [Workflows](https://go.durable-workflow.com/sdk/workflow/) na documentação do
Go.

</TabItem>
<TabItem value="php" label="PHP">

Um workflow em PHP é um método marcado com `#[Workflow]`. Seu primeiro
parâmetro é o `WorkflowContext`; os parâmetros restantes recebem os
argumentos do workflow em ordem.

```php
<?php

use DurableWorkflow\Attribute\Activity;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Client;
use DurableWorkflow\Worker;
use DurableWorkflow\Worker\ActivityContext;
use DurableWorkflow\Worker\WorkflowContext;

final class OrderWorkflow
{
    #[Workflow('orders.process')]
    public function run(WorkflowContext $context, string $orderId, int $amount): string
    {
        return $context->activity('orders.charge', [$orderId, $amount]);
    }
}

final class OrderActivities
{
    #[Activity('orders.charge')]
    public function charge(ActivityContext $context, string $orderId, int $amount): string
    {
        return "receipt-{$orderId}";
    }
}

$client = new Client(
    baseUri: getenv('DURABLE_WORKFLOW_SERVER_URL'),
    token: getenv('DURABLE_WORKFLOW_AUTH_TOKEN'),
);

Worker::create($client, 'orders')
    ->register(OrderWorkflow::class, OrderActivities::class)
    ->run();
```

`Worker::registerWorkflow()` e `registerActivity()`, por sua vez, registram um
callable sob um nome de tipo. Consulte a documentação
do PHP para [Laravel](https://php.durable-workflow.com/frameworks/laravel/#choose-an-explicit-list-of-classes) e [Symfony](https://php.durable-workflow.com/frameworks/symfony/).

</TabItem>
<TabItem value="python" label="Python">

Um workflow em Python é uma classe decorada com `@workflow.defn`. Seu método
`run` é um gerador: ele faz yield de cada comando durável e recebe o
resultado do comando.

```python
import asyncio
import os

from durable_workflow import Client, Worker, activity, workflow


@workflow.defn(name="orders.process")
class OrderWorkflow:
    def run(self, ctx, order_id, amount):
        return (yield ctx.schedule_activity("orders.charge", [order_id, amount]))


@activity.defn(name="orders.charge")
async def charge(order_id: str, amount: int) -> str:
    return f"receipt-{order_id}"


async def main():
    async with Client(
        os.environ["DURABLE_WORKFLOW_SERVER_URL"],
        token=os.environ["DURABLE_WORKFLOW_AUTH_TOKEN"],
    ) as client:
        worker = Worker(
            client,
            task_queue="orders",
            workflows=[OrderWorkflow],
            activities=[charge],
        )
        await worker.run()


asyncio.run(main())
```

`async def run` não é suportado. Consulte
[Definindo workflows](https://python.durable-workflow.com/guides/workflows/) na documentação do
SDK de Python.

</TabItem>
<TabItem value="rust" label="Rust">

Um workflow em Rust é uma closure assíncrona registrada sob seu nome de
tipo. Ela recebe um `WorkflowContext` e os argumentos do workflow como um
array JSON.

```rust
use durable_workflow::{json, Client, Worker};

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let client = Client::builder(std::env::var("DURABLE_WORKFLOW_SERVER_URL")?)
        .token(std::env::var("DURABLE_WORKFLOW_AUTH_TOKEN").ok())
        .build()?;
    let mut worker = Worker::new(client, "orders");

    worker.register_workflow("orders.process", |ctx, input| async move {
        ctx.activity("orders.charge", input).await
    });
    worker.register_activity("orders.charge", |_ctx, arguments| async move {
        let order_id = arguments.get(0).and_then(|value| value.as_str()).unwrap_or_default();
        Ok(json!(format!("receipt-{order_id}")))
    });

    worker.run().await?;
    Ok(())
}
```

`Worker::register_typed_workflow` e `register_typed_activity_args` decodificam
os argumentos em tipos de Rust. Consulte a [documentação do
Rust](https://rust.durable-workflow.com/durable_workflow/guide/activities/index.html#more-than-one-argument).

</TabItem>
<TabItem value="typescript" label="TypeScript">

Um workflow em TypeScript é uma função `async` que recebe um
`WorkflowContext` e os argumentos do workflow. `defineWorkflow` dá a ela um
nome no wire.

```ts title="workflows.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

export const charge = defineActivity<[orderId: string, amount: number], string>('orders.charge');

export const processOrder = defineWorkflow('orders.process', async (ctx, orderId: string, amount: number) => {
  return ctx.activity(charge, orderId, amount);
});
```

```ts title="worker.ts"
import { implementActivity, Worker } from '@durable-workflow/sdk/worker';
import { charge, processOrder } from './workflows.ts';

const worker = new Worker({
  endpoint: process.env.DURABLE_WORKFLOW_SERVER_URL ?? 'http://localhost:8080',
  token: process.env.DURABLE_WORKFLOW_AUTH_TOKEN,
  taskQueue: 'orders',
  workflows: [processOrder],
  activities: [implementActivity(charge, (_ctx, orderId, _amount) => `receipt-${orderId}`)],
});

await worker.run();
```

Consulte [Defina workflows e atividades](../polyglot/typescript.md#define) no
guia do SDK de TypeScript.

</TabItem>
</Tabs>

Um worker registra os nomes de tipo que atende quando inicia. Uma execução
espera na sua fila de tarefas até que um worker que registre seu tipo
consulte essa fila.

## Mantenha o código de workflow seguro para replay {#replay-safe}

O worker faz o replay de um workflow desde o início do seu histórico em toda
tarefa de workflow, e qualquer worker pode assumir a próxima tarefa. Por
isso, o código de workflow precisa fazer as mesmas chamadas duráveis na
mesma ordem toda vez que vê o mesmo histórico:

- Chame sistemas externos a partir de [atividades](./activities.md), não do
  workflow.
- Espere com os temporizadores duráveis e as esperas por condição do SDK,
  não com o sleep da linguagem.
- Leia hora, valores aleatórios e IDs pelos helpers seguros para replay do
  SDK ou por um [efeito colateral](../features/side-effects.md).

[Restrições de workflow](../constraints/workflow-constraints.md) lista as
regras e os helpers de cada SDK, e [Como funciona](../how-it-works.md)
mostra uma execução do início ao fim.

Se você executa workflows com a biblioteca Laravel integrada, consulte [Migrar
do pacote Laravel](/docs/laravel-adoption/).
