---
sidebar_position: 15.5
title: Altere a entrada do workflow com segurança
description: Adicione, renomeie ou remova entradas de workflow, etapas e resultados de atividades enquanto há execuções abertas. O que é seguro, o que precisa de um marcador de versão, o que precisa de um novo tipo de workflow, e um teste de replay para Go, PHP, Python, Rust e TypeScript.
tags:
  - versioning
  - payloads
  - testing
keywords:
  - change workflow input
  - schema evolution
  - rename a workflow argument
  - patched
  - replay test
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Altere a entrada do workflow com segurança {#change-workflow-input-safely}

Uma execução mantém a entrada com que começou e o resultado de cada etapa que
terminou. Quando você implanta código novo, nada converte esses dados. O código novo
precisa ler o que o código antigo gravou.

Por isso, uma mudança pode funcionar em todas as execuções novas e ainda assim quebrar
as que já estão abertas.

## Do que cada mudança precisa {#decide}

Uma etapa é uma atividade, um temporizador, um workflow filho ou uma espera.

| Mudança | O que fazer |
| --- | --- |
| Adicionar um campo de entrada, ou um argumento no final | Dê a ele um valor padrão. |
| Renomear um campo de entrada | [Leia os dois nomes](#example). |
| Remover um campo de entrada | Pare de lê-lo. As execuções abertas ainda o têm, e isso não causa problema. |
| Remover ou reordenar argumentos posicionais | Não faça isso. Os valores registrados cairiam no parâmetro errado. Deixe o argumento antigo no lugar e ignore-o. |
| Mudar o tipo ou a unidade de um campo | Adicione um campo com um nome novo e trate-o como uma renomeação. |
| Adicionar um campo ao resultado de uma atividade | Leia-o com um valor padrão. |
| Adicionar, remover, reordenar ou substituir uma etapa | [Use `patched()`](#example). |
| Mudar quanto tempo um temporizador espera | Use `patched()`. |
| Mudar o que você passa para uma atividade | Em Go, use `patched()`. Nos outros SDKs, uma execução que já passou pela etapa mantém o resultado registrado. |
| Dar outro significado à entrada, ou reescrever a maior parte do workflow | [Use um novo tipo de workflow](#new-type). |

## Exemplo: renomear um campo e adicionar uma etapa {#example}

A versão 1 deste workflow recebia um pedido com um `amount` e fazia a cobrança. A
versão 2 chama o campo de `amount_cents` e verifica fraude antes de cobrar. Uma execução
que já está aberta tem o nome antigo na entrada, e talvez já tenha sido cobrada.

O código lê os dois nomes. A etapa nova fica atrás de `patched()`, que retorna false para
uma execução que passou por esse ponto antes de a etapa existir.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go title="process_order.go"
package orders

import (
	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID          string `json:"id"`
	AmountCents *int   `json:"amount_cents,omitempty"`
	Amount      *int   `json:"amount,omitempty"` // the old name, in recorded runs
}

type Charge struct {
	OrderID string `json:"order_id"`
	Cents   int    `json:"cents"`
}

type Receipt struct {
	Number string `json:"number"`
	Cents  int    `json:"cents"`
}

var (
	ProcessOrder = dw.Workflow[Order, Receipt]("orders.process")
	checkFraud   = dw.Activity[Charge, bool]("orders.check-fraud")
	charge       = dw.Activity[Charge, string]("orders.charge")
)

func processOrder(ctx workflow.Context, order Order) (Receipt, error) {
	cents := order.AmountCents
	if cents == nil {
		cents = order.Amount
	}
	payment := Charge{OrderID: order.ID, Cents: *cents}

	if workflow.Patched(ctx, "orders.fraud-check") {
		if _, err := workflow.CallActivity(ctx, checkFraud, payment); err != nil {
			return Receipt{}, err
		}
	}
	number, err := workflow.CallActivity(ctx, charge, payment)
	if err != nil {
		return Receipt{}, err
	}
	return Receipt{Number: number, Cents: payment.Cents}, nil
}
```

Um ponteiro mostra se o campo estava presente. Um `int` comum leria um campo ausente como
`0`.

</TabItem>
<TabItem value="php" label="PHP">

```php title="src/ProcessOrderWorkflow.php"
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class ProcessOrderWorkflow
{
    #[Workflow('orders.process')]
    public function run(WorkflowContext $context, array $order): array
    {
        // Recorded runs have the old name, 'amount'.
        $payment = [
            'order_id' => $order['id'],
            'cents' => $order['amount_cents'] ?? $order['amount'],
        ];

        if ($context->patched('orders.fraud-check')) {
            $context->activity('orders.check-fraud', [$payment]);
        }
        $number = $context->activity('orders.charge', [$payment]);

        return ['number' => $number, 'cents' => $payment['cents']];
    }
}
```

</TabItem>
<TabItem value="python" label="Python">

```python title="process_order.py"
from durable_workflow import workflow


@workflow.defn(name="orders.process")
class ProcessOrder:
    def run(self, ctx, order):
        # Recorded runs have the old name, "amount".
        cents = order["amount_cents"] if "amount_cents" in order else order["amount"]
        payment = {"order_id": order["id"], "cents": cents}

        if (yield ctx.patched("orders.fraud-check")):
            yield ctx.schedule_activity("orders.check-fraud", [payment])
        number = yield ctx.schedule_activity("orders.charge", [payment])
        return {"number": number, "cents": cents}
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust title="src/lib.rs"
use durable_workflow::{json, Error, Worker};
use serde::{Deserialize, Serialize};

#[derive(Deserialize)]
struct Order {
    id: String,
    #[serde(alias = "amount")] // the old name, in recorded runs
    amount_cents: i64,
}

#[derive(Serialize)]
struct Receipt {
    number: String,
    cents: i64,
}

pub fn register(worker: &mut Worker) {
    worker.register_typed_workflow("orders.process", |ctx, order: Order| async move {
        let payment = json!([{ "order_id": order.id, "cents": order.amount_cents }]);

        if ctx.patched("orders.fraud-check")? {
            ctx.activity("orders.check-fraud", payment.clone()).await?;
        }
        let number: String = ctx.activity_typed("orders.charge", payment).await?;
        Ok::<_, Error>(Receipt { number, cents: order.amount_cents })
    });
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="process-order.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

// Recorded runs have the old name, `amount`.
type Order = { id: string; amount_cents: number } | { id: string; amount: number };
type Payment = { order_id: string; cents: number };

const checkFraud = defineActivity<[payment: Payment], boolean>('orders.check-fraud');
const charge = defineActivity<[payment: Payment], string>('orders.charge');

export const processOrder = defineWorkflow('orders.process', async (ctx, order: Order) => {
  const cents = 'amount_cents' in order ? order.amount_cents : order.amount;
  const payment = { order_id: order.id, cents };

  if (await ctx.patched('orders.fraud-check')) {
    await ctx.activity(checkFraud, payment);
  }
  const number = await ctx.activity(charge, payment);
  return { number, cents };
});
```

</TabItem>
</Tabs>

Não dê ao nome novo um valor padrão como `0`. Um pedido antigo seria processado com valor
zero, e nada informaria um erro.

[Versionamento](./versioning.md) tem a referência completa: mudanças com várias versões,
remoção de um ramo antigo e implantações graduais.

## Teste com uma execução gravada {#test}

Salve uma execução que a versão 1 concluiu:

```bash
dw workflow:history-export "$WORKFLOW_ID" "$RUN_ID" --output-file=replay/order-1042.json
```

Este teste executa o código novo com essa gravação. Ele não precisa de um Server e não
chama nenhuma atividade.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go title="process_order_test.go"
package orders

import (
	"os"
	"testing"

	"go.durable-workflow.com/sdk/worker"
)

func TestRecordedOrderStillReplays(t *testing.T) {
	var registry worker.Registry
	if err := worker.RegisterWorkflow(&registry, ProcessOrder, processOrder); err != nil {
		t.Fatal(err)
	}
	export, err := os.ReadFile("replay/order-1042.json")
	if err != nil {
		t.Fatal(err)
	}
	// Compares each step, its arguments and the final result with the recording.
	if err := worker.ReplayExport(t.Context(), &registry, export); err != nil {
		t.Fatal(err)
	}
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php title="tests/ProcessOrderReplayTest.php"
<?php

use DurableWorkflow\Codec\AvroPayloadCodec;
use DurableWorkflow\Worker\Replayer;
use DurableWorkflow\Worker\WorkflowContext;
use PHPUnit\Framework\TestCase;

final class ProcessOrderReplayTest extends TestCase
{
    public function test_a_recorded_order_still_replays(): void
    {
        $export = json_decode(file_get_contents('replay/order-1042.json'), true);
        $codec = new AvroPayloadCodec();

        // Throws NonDeterministicWorkflow when a step differs from the recording.
        $result = (new Replayer($codec))->replay(
            fn (WorkflowContext $context, array $order) => (new ProcessOrderWorkflow())->run($context, $order),
            $export['history_events'],
            $codec->decodeEnvelope($export['payloads']['arguments']['data']),
            'orders',
        );

        // Replay doesn't compare the values, so the test does.
        $this->assertSame(
            ['number' => 'receipt-1', 'cents' => 4200],
            $codec->decodeEnvelope($result->commands[0]['result']),
        );
    }
}
```

</TabItem>
<TabItem value="python" label="Python">

```python title="test_process_order.py"
import json
from pathlib import Path

from durable_workflow import Replayer

from process_order import ProcessOrder


def test_a_recorded_order_still_replays():
    export = json.loads(Path("replay/order-1042.json").read_text())

    # Raises NonDeterministicReplayError when a step differs from the recording.
    outcome = Replayer(workflows=[ProcessOrder]).replay(export)

    # Replay doesn't compare the values, so the test does.
    assert outcome.commands[0].result == {"number": "receipt-1", "cents": 4200}
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust title="tests/replay.rs"
use durable_workflow::testing::{WorkflowEnvironment, WorkflowHistory};
use durable_workflow::{Client, Worker};

#[test]
fn a_recorded_order_still_replays() -> Result<(), Box<dyn std::error::Error>> {
    let mut worker = Worker::new(Client::new("http://localhost:8080")?, "orders");
    orders::register(&mut worker);

    let export = serde_json::from_slice(&std::fs::read("replay/order-1042.json")?)?;
    // Compares each step and the final result with the recording. Contacts no Server.
    let report = WorkflowEnvironment::from_worker(worker).replay(&WorkflowHistory::from_export(export)?)?;
    assert!(report.completed);
    Ok(())
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="process-order.test.ts"
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { fromEnvelope } from '@durable-workflow/sdk';
import { type HistoryEvent, replay } from '@durable-workflow/sdk/testing';
import { processOrder } from './process-order.ts';

test('a recorded order still replays', async () => {
  const run = JSON.parse(await readFile('replay/order-1042.json', 'utf8'));
  // An export calls the field `type`; replay() reads `event_type`.
  const events: HistoryEvent[] = run.history_events.map((event: { type: string }) => ({
    ...event,
    event_type: event.type,
  }));

  // Compares each step and the final result with the recording.
  const result = await replay(processOrder, events, {
    input: [{ id: '1042', amount: 4200 }],
    decodePayload: (payload) => fromEnvelope(payload),
  });
  assert.equal(result.outcome, 'completed', JSON.stringify(result));
});
```

</TabItem>
</Tabs>

Para vê-lo falhar, remova a verificação de `patched()` para que a verificação de fraude
sempre seja executada. O teste informa então que o workflow pediu `orders.check-fraud` onde
a gravação tem `orders.charge`. Ele também falha se você ler apenas o nome novo com `0` como
valor padrão.

### O que o teste detecta {#what-replay-catches}

| SDK | Uma etapa diferente | Argumentos de atividade diferentes | Um resultado final diferente | Aceita uma execução aberta |
| --- | --- | --- | --- | --- |
| Go | Sim | Sim | Sim | Não |
| PHP | Sim | Não | Seu teste compara | Sim |
| Python | Sim | Não | Seu teste compara | Sim |
| Rust | Sim | Não | Sim | Sim |
| TypeScript | Sim | Não | Sim | Sim |

Uma execução aberta não tem resultado final para comparar, então o teste cobre apenas as
etapas que ela já executou. Um valor errado que nunca chega ao resultado final passa em
todos os SDKs, menos no de Go. Verifique esses valores em um
[teste com atividades falsas](../testing.md#test-without-a-server) que comece com a
entrada antiga.

Uma gravação cobre apenas o caminho que aquela execução seguiu. Guarde uma para cada
caminho em que suas execuções abertas possam estar.

## Use um novo tipo de workflow {#new-type}

Quando a entrada passa a significar outra coisa, ou a maioria das etapas muda, os marcadores
deixam o código difícil de acompanhar. Registre um segundo workflow, como
`orders.process.v2`, ao lado do primeiro:

1. Implante workers que registrem os dois tipos.
2. Inicie as execuções novas com o tipo novo.
3. Remova o tipo antigo quando nenhuma das execuções dele estiver aberta.

## Implante nesta ordem {#deploy-order}

Durante uma implantação, workers antigos e novos funcionam lado a lado, e um worker antigo
pode receber uma execução iniciada com a entrada nova.

1. Implante workers que leiam tanto a entrada antiga quanto a nova.
2. Quando não restar nenhum worker antigo, comece a enviar a entrada nova.
3. Remova o código da entrada antiga quando nenhuma execução aberta a tiver.

Uma etapa nova atrás de `patched()` tem o mesmo problema: um worker antigo não consegue
continuar uma execução que seguiu o ramo novo. Os
[patches preparados](../polyglot/staged-patches.md) resolvem isso.

## Continue-as-new e redrive {#continue-as-new-and-redrive}

**[Continue-as-new](./continue-as-new.md)** inicia uma execução com um histórico vazio. Os
marcadores de versão antigos deixam de existir, então a execução nova segue os ramos novos.
A entrada dela foi escrita pelo código que rodou antes. Continue lendo a entrada antiga até
que todas as cadeias tenham continuado com o código novo.

**[Redrive](../failures-and-recovery.md#redrive)** reutiliza as etapas registradas de uma
execução com falha e precisa do mesmo código de workflow. Depois que você implanta código de
workflow alterado, o Server recusa o redrive com `workflow_definition_unavailable_or_changed`. Faça o
redrive das execuções com falha antes de implantar a mudança. Mudar apenas o código das
atividades não impede um redrive.

## Se uma mudança quebrar execuções abertas {#recover}

Uma execução cujo histórico não corresponde mais ao código não está perdida. Ela continua
aberta, com a entrada e o histórico inalterados, mas não avança. Para colocá-la em movimento:

1. Implante código que consiga ler a execução, como a versão anterior.
2. [Repare](../failures-and-recovery.md#repair) a execução, para que o Server tente de novo:

   ```bash
   dw workflow:repair "$WORKFLOW_ID"
   ```

Uma exceção no seu código de workflow é diferente: ela pode fazer a execução falhar de
vez. Nem um reparo nem um redrive a recupera. Em Python, por exemplo,
`order["amount_cents"]` lança `KeyError` para um pedido antigo. O teste de replay também
detecta isso.
