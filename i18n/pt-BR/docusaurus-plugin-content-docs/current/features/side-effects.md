---
sidebar_position: 7
title: Efeitos colaterais
description: Registre uma única vez um pequeno valor não determinístico no histórico do workflow para que todo replay veja o mesmo valor, nos SDKs de Go, PHP, Python, Rust e TypeScript.
tags:
  - side-effects
  - determinism
  - history
keywords:
  - efeito colateral de workflow
  - valor não determinístico
  - aleatório seguro para replay
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Efeitos colaterais {#side-effects}

Um efeito colateral executa um trecho curto de código não determinístico no
workflow e registra seu resultado no histórico. No replay, o worker devolve o
valor registrado em vez de executar o código de novo, então o workflow segue
o mesmo caminho todas as vezes. Use-o para pequenos valores locais: um token
aleatório, uma leitura da configuração local ou um instantâneo do relógio de
parede.

## O que o Server registra {#what-the-server-records}

O worker executa o callback e devolve um comando `record_side_effect` cujo
`result` é o valor codificado. O Server registra um evento
`SideEffectRecorded` com o resultado e a sequência do efeito colateral na
execução. O valor conta para os limites de payload como qualquer outro
payload; consulte [Limites estruturais](../constraints/structural-limits.md).

O callback roda no worker, durante uma tarefa de workflow. Até que o Server
aceite a conclusão dessa tarefa, nada é registrado. Se o worker falhar ou a
tarefa falhar antes disso, a próxima tentativa executa o callback de novo e
pode obter um valor diferente. Depois que o evento é registrado, todo replay,
consulta e validador de atualização o lê e nunca executa o callback.

## Registre um efeito colateral {#record-a-side-effect}

Cada exemplo lê a região de checkout do deploy uma única vez, quando a
execução chega a esse ponto pela primeira vez, e a passa para uma atividade.
Uma mudança posterior no ambiente não altera a região das execuções que já a
registraram.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package checkout

import (
	"os"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Checkout struct {
	OrderID string
	Region  string
}

var Submit = dw.Activity[Checkout, string]("checkout.submit")

func checkout(ctx workflow.Context, input Checkout) (string, error) {
	region, err := workflow.SideEffect(ctx, func() (string, error) {
		return os.Getenv("CHECKOUT_REGION"), nil
	})
	if err != nil {
		return "", err
	}
	input.Region = region
	return workflow.CallActivity(ctx, Submit, input)
}
```

Para valores aleatórios, `workflow.RandomInt64` e `workflow.RandomUUID`
registram um efeito colateral por você.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class CheckoutWorkflow
{
    #[Workflow('checkout.run')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        $region = $context->sideEffect(
            static fn (): string => (string) getenv('CHECKOUT_REGION'),
        );

        return $context->activity('checkout.submit', [$orderId, $region]);
    }
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
import os

from durable_workflow import workflow


@workflow.defn(name="checkout.run")
class Checkout:
    def run(self, ctx, order_id):
        region = yield ctx.side_effect(lambda: os.environ.get("CHECKOUT_REGION", ""))
        return (yield ctx.schedule_activity("checkout.submit", [order_id, region]))
```

Para valores aleatórios, `ctx.random()`, `ctx.uuid4()` e `ctx.uuid7()` usam
uma semente derivada da execução e não precisam de efeito colateral.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("checkout.run", |ctx, input| async move {
        let order_id = input.get(0).cloned().unwrap_or_default();
        let region: String =
            ctx.side_effect(|| std::env::var("CHECKOUT_REGION").unwrap_or_default())?;
        ctx.activity("checkout.submit", json!([order_id, region])).await
    });
}
```

`ctx.uuid_v4()` registra um UUID como efeito colateral por você.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="checkout.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const submit = defineActivity<[orderId: string, region: string], string>('checkout.submit');

export const checkout = defineWorkflow('checkout.run', async (ctx, orderId: string) => {
  const region = await ctx.sideEffect(() => process.env['CHECKOUT_REGION'] ?? '');
  return await ctx.activity(submit, orderId, region);
});
```

O callback precisa devolver seu valor de forma síncrona.

</TabItem>
</Tabs>

## Quando usar uma atividade em vez disso {#when-to-use-an-activity}

Um efeito colateral não tem política de retentativa, timeout nem heartbeat, e
mantém a tarefa de workflow enquanto roda. Use uma
[atividade](../defining-workflows/activities.md) para qualquer coisa que
possa falhar ou que leve tempo:

| Trabalho | Use |
| --- | --- |
| Gerar um token ou ID aleatório | Um efeito colateral ou o helper de aleatoriedade do SDK |
| Ler a configuração local no momento da decisão | Um efeito colateral |
| Chamar uma API externa | Uma atividade |
| Gravar em um banco de dados ou enviar uma mensagem | Uma atividade |
| Calcular algo lento ou que possa lançar exceção | Uma atividade |

## Regras para efeitos colaterais {#side-effect-rules}

- **Nenhuma escrita externa.** O callback pode rodar mais de uma vez antes de
  seu resultado ser registrado, então não deve alterar nada fora do workflow.
- **Nenhuma chamada durável.** Não inicie atividades, temporizadores,
  workflows filhos nem esperas dentro do callback.
- **Valores pequenos.** O resultado é armazenado no histórico e lido em todo
  replay.
- **Congelado de propósito.** O valor registrado nunca muda para aquela
  execução. Para acompanhar um valor que muda ao longo da vida da execução,
  use um sinal ou uma atividade.

[Restrições de workflow](../constraints/workflow-constraints.md) lista os
helpers seguros para replay de cada SDK para tempo, valores aleatórios e IDs.
