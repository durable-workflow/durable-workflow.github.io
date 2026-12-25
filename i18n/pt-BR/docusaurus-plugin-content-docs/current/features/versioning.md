---
sidebar_position: 15
title: Alterar um workflow com execuções abertas
description: Implante código de workflow novo sem quebrar as execuções que já estão abertas. O que é seguro, o que precisa de um marcador de versão, um teste de replay e como remover o código antigo, em Go, PHP, Python, Rust e TypeScript.
tags:
  - versioning
  - testing
  - deployments
keywords:
  - versionamento de workflow
  - alterar a entrada do workflow
  - patched
  - getVersion
  - patches preparados
  - teste de replay
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Alterar um workflow com execuções abertas {#versioning}

Uma execução pode ficar aberta por meses. Quando um worker a continua, ele roda
seu código de workflow de novo desde o início e compara cada etapa com o
histórico registrado. Por isso, o código novo precisa seguir as mesmas etapas,
na mesma ordem, que o código que gravou o histórico. Ele também precisa ler a
entrada e os resultados que o código antigo gravou, porque nada os converte.

Uma mudança pode funcionar em todas as execuções novas e ainda assim parar as
que estão abertas.

Uma nova versão do Server ou de um SDK também afeta essas execuções. Leia
[Workflows que esperam por meses](../deployment.md#long-waits).

## O que cada mudança exige {#decide}

Uma etapa é uma atividade, um temporizador, um workflow filho ou uma espera.

| Mudança | O que fazer |
| --- | --- |
| Adicionar um campo de entrada, ou um argumento no fim | Dê a ele um valor padrão. |
| Renomear um campo de entrada | [Leia os dois nomes](#example). |
| Remover um campo de entrada | Pare de lê-lo. |
| Remover ou reordenar argumentos posicionais | Não faça isso. Os valores registrados iriam parar no parâmetro errado. Deixe o argumento antigo no lugar e ignore-o. |
| Mudar o tipo ou a unidade de um campo | Adicione um campo com um novo nome e trate a mudança como uma renomeação. |
| Adicionar um campo ao resultado de uma atividade | Leia-o com um valor padrão. |
| Adicionar, remover, reordenar ou substituir uma etapa | [Use `patched()`](#example). |
| Mudar as opções de uma etapa, como o atraso de um temporizador, um limite de tempo, uma política de retentativa ou uma fila de tarefas | Basta mudá-las. Uma etapa que uma execução já iniciou mantém as opções antigas. |
| Dar outro ID de workflow a um workflow filho | Use `patched()`. |
| Mudar o que você passa para uma atividade | Em Go, use `patched()`. Nos outros SDKs, uma execução que já passou da etapa mantém o resultado registrado. |
| Mudar o significado da entrada ou do resultado de uma atividade | Adicione uma atividade com um novo nome e escolha entre as duas com `patched()`. |
| Reescrever a maior parte do workflow | [Use um novo tipo de workflow](#new-type). |

Uma atividade que espera pela próxima tentativa também mantém a entrada antiga,
e pode rodar em um worker novo.

## Exemplo: renomeie um campo e adicione uma etapa {#example}

A versão 1 deste workflow recebia um pedido com um `amount` e o cobrava. A
versão 2 chama o campo de `amount_cents` e verifica se há fraude antes de
cobrar. Uma execução aberta tem o nome antigo na entrada, e o pedido talvez já
tenha sido cobrado.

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

Um ponteiro mostra se um campo estava presente. Um `int` simples leria um campo
ausente como `0`.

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

`patched()` registra sua resposta no histórico. Devolve true para execuções
novas, e false para uma execução que passou por este ponto antes de a
verificação existir. A resposta é a mesma em todo replay da execução. Use um
novo ID de mudança, como `orders.fraud-check`, para cada mudança.

Não dê ao novo nome do campo um valor padrão como `0`. Um pedido antigo seria
então processado com valor zero, e nada informaria um erro.

## Teste a mudança com uma execução gravada {#test}

Salve uma execução que a versão 1 concluiu:

```bash
dw workflow:history-export "$WORKFLOW_ID" "$RUN_ID" --output-file=replay/order-1042.json
```

Este teste roda o código novo contra essa gravação. Ele não precisa de um Server
e não chama nenhuma atividade.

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

        // Throws NonDeterministicWorkflow when a step or its arguments differ from the recording.
        $result = (new Replayer($codec))->replay(
            fn (WorkflowContext $context, array $order) => (new ProcessOrderWorkflow())->run($context, $order),
            $export['history_events'],
            $codec->decodeEnvelope($export['payloads']['arguments']['data']),
            'orders',
        );

        // Replay doesn't compare the final result, so the test does.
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

    # Raises NonDeterministicReplayError when a step or its arguments differ from the recording.
    outcome = Replayer(workflows=[ProcessOrder]).replay(export)

    # Replay doesn't compare the final result, so the test does.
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
    // Compares each step, its arguments and the final result with the recording. Contacts no Server.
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
import { replay } from '@durable-workflow/sdk/testing';
import { processOrder } from './process-order.ts';

test('a recorded order still replays', async () => {
  const run = JSON.parse(await readFile('replay/order-1042.json', 'utf8'));

  // Compares each step, its arguments and the final result with the recording.
  const result = await replay(processOrder, run);
  assert.equal(result.outcome, 'completed', JSON.stringify(result));
});
```

</TabItem>
</Tabs>

Para vê-lo falhar, remova a condição `patched()`, de modo que a verificação de
fraude rode sempre. O teste então informa que o workflow pediu
`orders.check-fraud` onde a gravação tem `orders.charge`.

| SDK | Uma etapa diferente | Argumentos de atividade diferentes | Um resultado final diferente | Aceita uma execução aberta |
| --- | --- | --- | --- | --- |
| Go | Sim | Sim | Sim | Não |
| PHP | Sim | Sim | Seu teste compara | Sim |
| Python | Sim | Sim | Seu teste compara | Sim |
| Rust | Sim | Sim | Sim | Sim |
| TypeScript | Sim | Sim | Sim | Sim |

Se o teste informar argumentos que você mudou de propósito, indique o nome da
atividade, ou o do sinal que seu workflow envia a outro. Um worker em execução
também pode comparar os argumentos. Só o Go faz isso por padrão, e ele bloqueia a
execução. Para receber um aviso em vez disso:

| SDK | Aceitar uma mudança em um teste | Avisar em um worker em execução |
| --- | --- | --- |
| Go | `worker.ReplayOptions{AcceptChangedArguments: []string{"orders.charge"}}` | `worker.Config{ChangedArguments: worker.ChangedArgumentsWarn}` |
| PHP | `acceptChangedArguments: ['orders.charge']` | `changedArguments: ChangedArguments::Warn` |
| Python | `Replayer(..., accept_changed_arguments=["orders.charge"])` | `Worker(..., changed_arguments="warn")` |
| Rust | `env.accept_changed_arguments(["orders.charge"])` | `worker.changed_arguments(ChangedArguments::Warn)` |
| TypeScript | `replay(processOrder, run, { acceptChangedArguments: ['orders.charge'] })` | `new Worker({ ..., changedArguments: 'warn' })` |

O worker então registra a etapa no log e prossegue com o resultado gravado. Cada
SDK também tem os valores “off” e “block”. Com “block”, a
[execução para](#blocked-run) até que o código volte a servir.

Uma gravação cobre só o caminho que aquela execução seguiu. Guarde uma para cada
caminho em que suas execuções abertas possam estar. Antes de voltar a uma versão
mais antiga, teste esse código com gravações da mais nova.

## Implante a mudança {#deploy-order}

Durante uma implantação, workers antigos e novos rodam lado a lado, e qualquer
um deles pode receber qualquer execução. Então mude a entrada nesta ordem:

1. Implante workers que leiam tanto a entrada antiga quanto a nova.
2. Quando não restar nenhum worker antigo, comece a enviar a entrada nova.
3. Remova o código da entrada antiga quando nenhuma execução aberta a tiver.

Uma etapa nova tem o mesmo problema: um worker antigo não consegue continuar uma
execução que um worker novo mandou para a nova ramificação. Pare os workers
antigos antes de iniciar os novos, ou use um patch preparado.

### Patches preparados {#staged-patches}

Com um patch preparado, nenhuma execução segue a nova ramificação até você
mandar. O Server só permite isso quando todos os workers em execução da fila de
tarefas conhecem a mudança.

Primeiro, defina `DW_WORKFLOW_TURN_ENROLLMENT=true` em todos os nós do Server.
Só as execuções iniciadas depois disso podem usar um patch preparado.

1. **Informe o ID da mudança nas configurações do worker** e mantenha
   `patched()` no workflow:

   | SDK | Configuração |
   | --- | --- |
   | Go | `worker.Config{SupportedPatchIDs: []string{"orders.fraud-check"}}` |
   | PHP | `Worker::create($client, 'orders', supportedPatchIds: ['orders.fraud-check'])` |
   | Python | `Worker(client, task_queue="orders", supported_patch_ids=["orders.fraud-check"])` |
   | Rust | `Worker::new(client, "orders").supported_patch_ids(&["orders.fraud-check"])?` |
   | TypeScript | `new Worker({ taskQueue: 'orders', supportedPatchIds: ['orders.fraud-check'] })` |

2. **Registre a mudança** para a fila de tarefas, com um token de operador:

   ```bash
   curl -fsS -X POST "$DURABLE_WORKFLOW_SERVER_URL/api/task-queues/orders/staged-workflow-patches" \
     -H "Authorization: Bearer $DW_OPERATOR_TOKEN" \
     -H "X-Namespace: default" \
     -H "X-Durable-Workflow-Control-Plane-Version: 2" \
     -H "Content-Type: application/json" \
     -d '{"change_id": "orders.fraud-check"}'
   ```

3. **Implante os workers novos.** Um `GET` no mesmo endereço mostra a mudança
   como `unready` até que todos os workers de workflow da fila a informem.
   Depois mostra `inactive`. Todas as execuções ainda seguem a ramificação
   antiga.
4. **Ative-a:** envie o mesmo `POST` para
   `.../staged-workflow-patches/activate`. A partir daí, uma execução que chega
   à mudança pela primeira vez segue a nova ramificação. Isso não pode ser
   desfeito.

Se você voltar a workers que não conhecem a mudança, as novas decisões seguem de
novo a ramificação antiga. As execuções que já têm uma decisão esperam por um
worker que a conheça, então mantenha um rodando até que elas terminem.

## Remova a ramificação antiga {#check-version-usage}

Primeiro verifique se nenhuma execução aberta precisa dela:

```bash
dw workflow:version-usage orders.process orders.fraud-check --min-version=1
```

A ramificação antiga pode sair quando **legacy** e **unknown** forem ambos zero.
Unknown são as execuções sem uma resposta registrada: elas passaram pelo ponto
da mudança antes de ela existir, ou ainda não chegaram a ele.

| Onde | Como |
| --- | --- |
| Waterline | A página **Version usage**. |
| CLI | `dw workflow:version-usage <workflow-type> <change-id> --min-version=N`, com `--state`, `--limit`, `--namespace` e `--json`. |
| API do Server | `GET /api/workflow-version-usage` |
| Go | `c.WorkflowVersionUsage(ctx, client.VersionUsageOptions{WorkflowType: "orders.process", ChangeID: "orders.fraud-check", MinVersion: 1})` |
| PHP | `$client->workflowVersionUsage('orders.process', 'orders.fraud-check', 1)` |
| Python | `await client.workflow_version_usage("orders.process", "orders.fraud-check", 1)` |
| Rust | `client.workflow_version_usage(VersionUsageOptions::new("orders.process", "orders.fraud-check", 1)).await?` |
| TypeScript | Não há método no cliente; use a CLI ou a API do Server. |

### Substitua `patched()` {#deprecate-patch}

Exclua a ramificação antiga e coloque `deprecatePatch()` onde estava
`patched()`. Assim, o replay das execuções que têm a resposta no histórico
continua funcionando. Você pode removê-lo quando nenhuma dessas execuções
estiver aberta; até lá, deixe-o no lugar.

| SDK | Chamada |
| --- | --- |
| Go | `workflow.DeprecatePatch(ctx, "orders.fraud-check")` |
| PHP | `$context->deprecatePatch('orders.fraud-check');` |
| Python | `yield ctx.deprecate_patch("orders.fraud-check")` |
| Rust | `ctx.deprecate_patch("orders.fraud-check")?;` |
| TypeScript | `await ctx.deprecatePatch('orders.fraud-check');` |

Em um patch preparado, mantenha o ID da mudança nas configurações do worker
enquanto `deprecatePatch()` estiver lá.

### Uma mudança com várias versões {#get-version}

Quando você muda o mesmo ponto de novo, `getVersion()` recebe a versão mais
antiga e a mais nova que o seu código suporta e devolve a que deve rodar. As
execuções novas recebem a mais nova. As que passaram por este ponto antes da
primeira mudança recebem `-1`.

| SDK | Chamada |
| --- | --- |
| Go | `version, err := workflow.GetVersion(ctx, "orders.pricing", workflow.DefaultVersion, 2)` |
| PHP | `$version = $context->getVersion('orders.pricing', -1, 2);` |
| Python | `version = yield ctx.get_version("orders.pricing", -1, 2)` |
| Rust | `let version = ctx.get_version("orders.pricing", -1, 2)?;` |
| TypeScript | `const version = await ctx.getVersion('orders.pricing', DEFAULT_VERSION, 2);` |

Mantenha uma ramificação para cada versão entre as duas. Para descartar a mais
antiga, aumente o mínimo depois de fazer a mesma verificação, com
`--min-version` definido como o novo mínimo.

## Use um novo tipo de workflow {#new-type}

Quando a maioria das etapas muda, os marcadores de versão deixam o código
difícil de acompanhar. Registre um segundo workflow, como `orders.process.v2`,
ao lado do primeiro:

1. Implante workers que registrem os dois tipos.
2. Inicie as novas execuções com o novo tipo.
3. Remova o tipo antigo quando nenhuma das execuções dele estiver aberta.

Um workflow que usa [continue-as-new](./continue-as-new.md) recomeça com um
histórico vazio. A nova execução não tem marcadores de versão e segue as novas
ramificações, mas a entrada dela vem do código antigo. Continue lendo a entrada
antiga até que todos os workflows tenham continuado no código novo.

## Quando uma execução não consegue seguir o código novo {#blocked-run}

A execução para e continua aberta, com o histórico inalterado. O Waterline
mostra “Replay blocked”. Ali e com `dw workflow:describe <workflow-id>`, você vê o lugar no
código e quando será a próxima tentativa.

**O que fazer:** implante um código que consiga fazer o replay da execução: o
código antigo, ou o novo com uma chamada a `patched()`. A execução então prossegue
sozinha: o Server tenta de novo e de novo, com no máximo cinco minutos de
intervalo, e em cerca de um minuto depois que um novo worker inicia. Para tentar na
hora, rode `dw workflow:repair <workflow-id>`.

Um sinal que chegou enquanto a execução estava bloqueada não se perde. Se a
execução espera com um limite de tempo, o sinal vale desde que tenha chegado
antes desse limite.

Uma exceção no seu código de workflow é diferente, porque pode encerrar a
execução com falha. Em Python, por exemplo, `order["amount_cents"]` lança
`KeyError` para um pedido antigo. O teste de replay também detecta isso. Para
retomar uma execução com falha a partir da última etapa boa, consulte
[Redrive](../failures-and-recovery.md#redrive). Isso exige o mesmo código de
workflow, então faça antes de implantar uma mudança.
