---
sidebar_position: 6
title: Patches preparados
description: Implante um patch de workflow em todos os workers antes que qualquer execução siga a nova ramificação e, depois, ative, descontinue e remova o patch.
tags: [Go, PHP, Python, Rust, TypeScript, versioning, rollouts, operations]
keywords: [patches preparados, staged patches, staged workflow patches, implantação gradual, patched, descontinuar patch, versionamento de workflows, ativar patch]
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Patches preparados {#staged-patches}

Um patch preparado permite que uma implantação conheça uma mudança de workflow
antes que qualquer execução a adote. Você publica código que contém as duas
ramificações, espera até que todos os workers da fila de tarefas consigam fazer
replay da nova ramificação e, então, a ativa com uma única ação de operador.

Esta página trata do modo de serviço: um Native Server com workers Go, PHP,
Python, Rust ou TypeScript. Para IDs de mudança, marcadores e a verificação de
uso de versões, consulte [Versionamento](../features/versioning.md).

## Por que preparar um patch {#why-stage}

Durante uma implantação gradual, workers antigos e novos consultam a mesma fila
de tarefas. Com uma chamada comum de `patched()`, o primeiro worker novo a
chegar ao ponto de mudança registra a nova ramificação. Se um worker antigo
assumir a próxima tarefa dessa execução, ele não consegue fazer replay de uma
ramificação que não tem, e a tarefa falha com um erro de replay. Uma reversão
tem o mesmo problema no sentido inverso.

Um patch preparado elimina essa janela:

- A nova ramificação só é escolhida depois que todos os workers de workflow
  ativos na fila declaram que suportam a mudança.
- A ativação é uma etapa explícita e auditada do operador, separada da
  implantação.
- Um worker que não consegue fazer replay de um patch registrado libera a
  tarefa para um worker compatível. A execução continua aberta; ela não é
  enviada para reparo de replay.

## Requisitos {#requirements}

- Um Native Server com `DW_WORKFLOW_TURN_ENROLLMENT=true` em todos os nós de
  atendimento. O suporte foi lançado no Server 3.37.0. Atualize o esquema e
  todos os nós de atendimento antes de ativar a inscrição; consulte as notas
  do Server sobre
  [patches de workflow preparados](https://github.com/durable-workflow/server/blob/3.53.0/docs/native-crate.md#staged-workflow-patches).
- Workers que negociam o protocolo de workers 1.24 e declaram os IDs de patch
  que suportam. O suporte foi lançado no SDK Go v0.3.0, no SDK PHP 3.47.0, no
  SDK Python 2.40.0, no SDK Rust 5.8.0 e no SDK TypeScript 0.4.0. Os exemplos
  desta página usam o SDK Go v1.0.0, o SDK PHP 3.52.0, o SDK Python 2.44, o SDK
  Rust 5.12.1 e o SDK TypeScript 0.4.0.
- Um token `operator` ou `admin` para as requisições de preparação e ativação.

Só execuções que usam turnos lógicos de workflow podem adotar um patch
preparado. Uma nova execução é inscrita quando a inscrição está ativada, pelo
menos um worker de workflow ativo atende a fila e todos os workers de workflow
ativos nela suportam turnos de workflow. Uma execução que começa em uma fila
vazia ou mista mantém o formato de histórico mais antigo durante toda a sua
vida, e nela um patch preparado sempre segue a ramificação legada.

## Declarar e ramificar {#declare-and-branch}

Um ID de mudança se torna um patch preparado quando o worker o inclui nos IDs
de patch que suporta. Mantenha as duas ramificações no workflow e chame
`patched()` com o mesmo ID. Use a forma booleana `patched()`, não
`getVersion()`, porque um patch preparado sempre usa o intervalo de `-1` a `1`.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

const PricingPatch = "pricing-v2"

type Order struct {
	ID string
}

var (
	ProcessOrder = dw.Workflow[Order, string]("orders.process")
	PriceV1      = dw.Activity[Order, string]("orders.price-v1")
	PriceV2      = dw.Activity[Order, string]("orders.price-v2")
)

func processOrder(ctx workflow.Context, order Order) (string, error) {
	if workflow.Patched(ctx, PricingPatch) {
		return workflow.CallActivity(ctx, PriceV2, order)
	}
	return workflow.CallActivity(ctx, PriceV1, order)
}

func NewWorker(endpoint, token string) (*worker.Worker, error) {
	var registry worker.Registry
	if err := worker.RegisterWorkflow(&registry, ProcessOrder, processOrder); err != nil {
		return nil, err
	}
	return worker.New(&registry, worker.Config{
		Endpoint:          endpoint,
		Token:             token,
		TaskQueue:         "orders",
		SupportedPatchIDs: []string{PricingPatch},
	}), nil
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Client;
use DurableWorkflow\Worker;
use DurableWorkflow\Worker\WorkflowContext;

final class OrderWorkflow
{
    public const PRICING_PATCH = 'pricing-v2';

    #[Workflow('orders.process')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        if ($context->patched(self::PRICING_PATCH)) {
            return $context->activity('orders.price-v2', [$orderId]);
        }

        return $context->activity('orders.price-v1', [$orderId]);
    }
}

$client = new Client(
    baseUri: getenv('DURABLE_WORKFLOW_SERVER_URL'),
    token: getenv('DURABLE_WORKFLOW_AUTH_TOKEN'),
);

Worker::create($client, 'orders', supportedPatchIds: [OrderWorkflow::PRICING_PATCH])
    ->register(OrderWorkflow::class)
    ->run();
```

</TabItem>
<TabItem value="python" label="Python">

```python
import asyncio
import os

from durable_workflow import Client, Worker, workflow

PRICING_PATCH = "pricing-v2"


@workflow.defn(name="orders.process")
class OrderWorkflow:
    def run(self, ctx, order_id):
        if (yield ctx.patched(PRICING_PATCH)):
            return (yield ctx.schedule_activity("orders.price-v2", [order_id]))
        return (yield ctx.schedule_activity("orders.price-v1", [order_id]))


async def main():
    async with Client(
        os.environ["DURABLE_WORKFLOW_SERVER_URL"],
        token=os.environ["DURABLE_WORKFLOW_AUTH_TOKEN"],
    ) as client:
        worker = Worker(
            client,
            task_queue="orders",
            workflows=[OrderWorkflow],
            supported_patch_ids=[PRICING_PATCH],
        )
        await worker.run()


asyncio.run(main())
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{Client, Worker};

const PRICING_PATCH: &str = "pricing-v2";

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let client = Client::builder(std::env::var("DURABLE_WORKFLOW_SERVER_URL")?)
        .token(std::env::var("DURABLE_WORKFLOW_AUTH_TOKEN").ok())
        .build()?;
    let mut worker = Worker::new(client, "orders").supported_patch_ids(&[PRICING_PATCH])?;
    worker.register_workflow("orders.process", |ctx, input| async move {
        if ctx.patched(PRICING_PATCH)? {
            ctx.activity("orders.price-v2", input).await
        } else {
            ctx.activity("orders.price-v1", input).await
        }
    });
    worker.run().await?;
    Ok(())
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="staged.ts"
import { Worker } from '@durable-workflow/sdk/worker';
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const PRICING_PATCH = 'pricing-v2';
const priceV1 = defineActivity<[orderId: string], string>('orders.price-v1');
const priceV2 = defineActivity<[orderId: string], string>('orders.price-v2');

const processOrder = defineWorkflow('orders.process', async (ctx, orderId: string) => {
  if (await ctx.patched(PRICING_PATCH)) {
    return ctx.activity(priceV2, orderId);
  }
  return ctx.activity(priceV1, orderId);
});

const worker = new Worker({
  endpoint: process.env.DURABLE_WORKFLOW_SERVER_URL ?? 'http://localhost:8080',
  token: process.env.DURABLE_WORKFLOW_AUTH_TOKEN,
  taskQueue: 'orders',
  workflows: [processOrder],
  supportedPatchIds: [PRICING_PATCH],
});

await worker.run();
```

</TabItem>
</Tabs>

Os IDs de mudança são comparados de forma exata. Eles não podem ser vazios nem
começar ou terminar com espaço em branco ou com um caractere NUL. Uma lista
vazia (`[]string{}` em Go) inscreve o worker em turnos de workflow antes que ele
suporte qualquer patch. Omitir a opção mantém o registro comum. Em um Server
que não negocia patches preparados, como o Native anterior à 3.37.0, um patch
declarado segue a ramificação legada e não registra nada. Versões do SDK PHP
anteriores à 3.52.1 recorrem ali ao `patched()` comum, então não dependa de um
patch declarado com elas.

## Ciclo de vida {#lifecycle}

| Etapa | O que você faz | Estado da fila | Uma execução que chega ao ponto de mudança pela primeira vez |
| --- | --- | --- | --- |
| 1. Preparar | Registre o ID de mudança na fila. | `unready` | Segue a ramificação legada e não registra nada. |
| 2. Implantar | Implante workers que declaram o ID. Substitua ou pare os demais. | `unready` enquanto algum worker ativo não tiver o ID; depois, `inactive` | `unready`: como acima. `inactive`: registra a versão `-1` e segue a ramificação legada. |
| 3. Ativar | Ative a mudança na fila. | `active` | Registra a versão `1` e segue a nova ramificação. |
| 4. Descontinuar | Substitua `patched()` por `deprecatePatch()` e exclua a ramificação legada. | `active` | Registra a versão `1`. |
| 5. Remover | Exclua a chamada e a declaração quando nenhum histórico precisar mais delas. | | O ponto de mudança deixa de existir. |

Em todas as etapas, uma execução que já tem uma decisão a mantém:

- Um marcador registrado decide a ramificação em todo replay, seja qual for o
  estado atual da fila. Uma execução que registrou `-1` permanece na
  ramificação legada após a ativação.
- Uma execução cujo histórico confirmado passou pelo ponto de mudança sem
  marcador seguiu a ramificação legada. O replay a mantém ali, também após a
  ativação e quando a execução chega novamente ao mesmo ID de mudança.
- Uma execução toma uma única decisão por ID de mudança. Chamadas posteriores
  de `patched()` com o mesmo ID retornam a primeira resposta.
- O estado da fila é congelado quando um worker reivindica a tarefa. Uma
  tarefa reivindicada logo antes da ativação ainda decide como `inactive`; a
  reivindicação seguinte vê `active`.

### 1. Preparar a mudança {#stage}

A preparação registra o ID de mudança para um namespace e uma fila de tarefas.
Nada muda ainda para nenhuma execução.

```bash
curl -fsS -X POST "$DURABLE_WORKFLOW_SERVER_URL/api/task-queues/orders/staged-workflow-patches" \
  -H "Authorization: Bearer $DW_OPERATOR_TOKEN" \
  -H "X-Namespace: orders-prod" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{"change_id": "pricing-v2"}'
```

A resposta traz um `outcome` igual a `staged`, ou `already_staged` quando você
repete a requisição, e o patch com seu `state`. A requisição é recusada com
`409 workflow_turn_enrollment_disabled` enquanto a inscrição estiver
desativada.

### 2. Implantar workers que o declaram {#roll-out}

Implante o build que contém as duas ramificações e declara o ID. Workers
antigos e novos podem executar lado a lado. Enquanto algum worker de workflow
ativo na fila não tiver o ID, o patch permanece `unready`, e novas decisões
seguem a ramificação legada sem gravar um marcador.

Acompanhe o estado:

```bash
curl -fsS "$DURABLE_WORKFLOW_SERVER_URL/api/task-queues/orders/staged-workflow-patches" \
  -H "Authorization: Bearer $DW_OPERATOR_TOKEN" \
  -H "X-Namespace: orders-prod" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2"
```

Cada entrada em `patches` tem `change_id`, `state` (`unready`, `inactive` ou
`active`), o indicador permanente `active` e quem preparou e ativou o patch, e
quando.

O patch passa a `inactive` quando pelo menos um worker de workflow ativo atende
a fila e todos os workers de workflow ativos declaram o ID. Workers que só
executam atividades não contam. Um worker ocupado ainda conta. Um worker que
parou sem cancelar o registro conta até que seu heartbeat fique desatualizado.
Enquanto o patch estiver `inactive`, uma nova decisão registra `-1`, para que a
escolha legada dessa execução seja durável antes que qualquer coisa seja
ativada.

### 3. Ativar {#activate}

```bash
curl -fsS -X POST "$DURABLE_WORKFLOW_SERVER_URL/api/task-queues/orders/staged-workflow-patches/activate" \
  -H "Authorization: Bearer $DW_OPERATOR_TOKEN" \
  -H "X-Namespace: orders-prod" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{"change_id": "pricing-v2"}'
```

O Server verifica a prontidão na mesma transação. Ele recusa com
`409 staged_workflow_patch_unready` se nenhum worker de workflow estiver ativo
ou se algum worker de workflow ativo não tiver o ID, e com
`404 staged_workflow_patch_not_found` para um ID que não foi preparado. Uma
repetição responde `already_active`.

Após a ativação, novas reivindicações veem `active`, e uma execução que chega
ao ponto de mudança pela primeira vez registra `1` e segue a nova ramificação.
A ativação é permanente. O Server registra o operador e o horário.

### 4. Descontinuar a ramificação legada {#deprecate}

Antes de excluir a ramificação legada, execute a
[verificação de uso de versões](../features/versioning.md#check-version-usage)
com versão mínima `1`:

```bash
dw workflow:version-usage orders.process pricing-v2 --min-version=1 --namespace=orders-prod
```

Continue somente quando **legacy** e **unknown** forem ambos zero. Legacy conta
as execuções abertas que registraram `-1`. Unknown inclui execuções que
seguiram a ramificação legada sem marcador e execuções que ainda não chegaram
ao ponto de mudança.

Depois, substitua `patched()` por `deprecatePatch()` no mesmo lugar, com o
mesmo ID, e exclua a ramificação legada. Mantenha o ID nos IDs de patch
suportados pelo worker: os workers ainda precisam dele para fazer replay das
execuções que registraram um marcador.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go">

```go
func processOrder(ctx workflow.Context, order Order) (string, error) {
	workflow.DeprecatePatch(ctx, PricingPatch)
	return workflow.CallActivity(ctx, PriceV2, order)
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
#[Workflow('orders.process')]
public function run(WorkflowContext $context, string $orderId): string
{
    $context->deprecatePatch(self::PRICING_PATCH);

    return $context->activity('orders.price-v2', [$orderId]);
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
@workflow.defn(name="orders.process")
class OrderWorkflow:
    def run(self, ctx, order_id):
        yield ctx.deprecate_patch(PRICING_PATCH)
        return (yield ctx.schedule_activity("orders.price-v2", [order_id]))
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
worker.register_workflow("orders.process", |ctx, input| async move {
    ctx.deprecate_patch(PRICING_PATCH)?;
    ctx.activity("orders.price-v2", input).await
});
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="staged-deprecated.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const PRICING_PATCH = 'pricing-v2';
const priceV2 = defineActivity<[orderId: string], string>('orders.price-v2');

export const processOrder = defineWorkflow('orders.process', async (ctx, orderId: string) => {
  await ctx.deprecatePatch(PRICING_PATCH);
  return ctx.activity(priceV2, orderId);
});
```

</TabItem>
</Tabs>

`deprecatePatch()` mantém o ponto de mudança no workflow, para que os
marcadores registrados ainda correspondam a uma chamada. Ele não retorna
nenhuma decisão de ramificação.

### 5. Remover a chamada {#remove}

Remova a chamada `deprecatePatch()` e o ID dos IDs de patch suportados somente
quando nenhuma execução aberta e nenhum histórico que você ainda reproduz
contiverem um marcador para ele. Isso inclui consultas, testes de replay
offline e históricos exportados. Um worker que não declara o ID libera qualquer
tarefa cujo histórico tenha um marcador preparado para ele. A maioria dos
workflows pode manter `deprecatePatch()` indefinidamente.

O Server mantém a mudança preparada na fila. Não reutilize o ID de mudança para
uma mudança diferente.

## Reverter {#roll-back}

Mantenha o suporte a turnos de workflow em todo build para o qual você possa
reverter. Execuções que usam turnos de workflow precisam de um worker que os
suporte. Um build de reversão que se inscreve com uma lista de patches vazia
pode assumir o trabalho comum da fila enquanto um build que declara o patch
atende as execuções que o registraram.

**Antes da ativação.** Reverta livremente. Um worker ativo sem o ID torna o
patch `unready` novamente, então novas decisões seguem a ramificação legada sem
marcador. Execuções que registraram `-1` precisam de um worker que declare o
ID. Um worker sem o ID libera essa tarefa com o motivo
`unsupported_workflow_patch`, e a tarefa espera até que um worker compatível
faça polling. Mantenha pelo menos um worker que declare o ID até que essas
execuções terminem.

**Após a ativação.** A ativação não pode ser desfeita. Reverter para workers
sem o ID torna o patch `unready`: novas decisões voltam a seguir a ramificação
legada, e execuções que registraram `1` ou `-1` ainda precisam de um worker que
declare o ID. Quando todos os workers ativos voltarem a declará-lo, novas
decisões seguem a nova ramificação, porque a ativação continua em vigor.
Mantenha a ramificação legada em todo build até descontinuá-la, já que decisões
tomadas no estado `unready` ainda a usam. Se a própria nova ramificação estiver
errada, corrija para a frente com um novo ID de mudança, que você prepara e
ativa da mesma forma.

**Parar de inscrever novas execuções.** Definir
`DW_WORKFLOW_TURN_ENROLLMENT=false` nos nós de atendimento impede que novas
execuções sejam inscritas e recusa requisições de preparação e ativação.
Execuções que começam enquanto a opção está desativada usam o formato de
histórico mais antigo, então seguem a ramificação legada. Execuções
rastreadas mantêm suas decisões registradas e ainda precisam de workers
compatíveis.

Uma tarefa liberada nunca se torna uma falha de replay. Uma divergência real de
histórico, como um código de workflow alterado, continua seguindo o caminho
normal de [falha e reparo de replay](../failures-and-recovery.md).

## Relacionados {#related}

- [Versionamento](../features/versioning.md): IDs de mudança, marcadores e a
  verificação de uso de versões.
- [Compatibilidade e roteamento dos workers](./worker-compatibility-routing.md)
- [Implantação de identificadores de build dos workers](./worker-build-id-rollout.md)
- [Contrato de patches de workflow preparados](https://github.com/durable-workflow/workflow/blob/main/docs/architecture/staged-workflow-patches.md)
