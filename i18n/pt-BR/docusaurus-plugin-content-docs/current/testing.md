---
sidebar_position: 9
title: Testes
description: Teste workflows sem um Server, com um Server de desenvolvimento e fazendo o replay de execuções registradas antes do deploy, em Go, PHP, Python, Rust e TypeScript.
tags:
  - testing
  - replay
  - operations
keywords:
  - testes de workflow
  - testes de replay
  - exportação de histórico
  - Server de desenvolvimento
  - não determinismo
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Testes {#testing}

Há três tipos de teste, e cada um encontra erros diferentes:

1. **[Sem um Server.](#test-without-a-server)** Verifique os caminhos e o
   resultado de um workflow em milissegundos, com atividades simuladas.
2. **[Com um Server de desenvolvimento.](#test-against-a-development-server)**
   Execute seu worker de verdade, para o que o primeiro tipo não consegue fazer.
3. **[Replay.](#replay-before-deployment)** Antes do deploy de código de
   workflow alterado, verifique se as execuções abertas conseguem continuar com
   ele.

## Teste sem um Server {#test-without-a-server}

Todos os exemplos testam o mesmo workflow. Ele cobra um pedido com a atividade
`orders.charge` e devolve o recibo.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"
	"testing"
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID     string
	Amount int
}

var (
	ChargeOrder = dw.Workflow[Order, string]("orders.charge-order")
	Charge      = dw.Activity[Order, string]("orders.charge")
)

func chargeOrder(ctx workflow.Context, order Order) (string, error) {
	return workflow.CallActivity(ctx, Charge, order)
}

func TestChargeOrder(t *testing.T) {
	var registry worker.Registry
	if err := worker.RegisterWorkflow(&registry, ChargeOrder, chargeOrder); err != nil {
		t.Fatal(err)
	}
	fakeCharge := func(_ context.Context, order Order) (string, error) {
		return "receipt-" + order.ID, nil
	}
	if err := worker.RegisterActivity(&registry, Charge, fakeCharge); err != nil {
		t.Fatal(err)
	}
	start := time.Date(2026, 12, 1, 9, 0, 0, 0, time.UTC)
	run, err := worker.RunWorkflowInProcess(t.Context(), &registry, ChargeOrder, Order{ID: "1042", Amount: 4200}, start)
	if err != nil {
		t.Fatal(err)
	}
	if run.Result != "receipt-1042" {
		t.Fatalf("result = %q", run.Result)
	}
	if err := worker.ReplayExport(t.Context(), &registry, run.History); err != nil {
		t.Fatal(err)
	}
}
```

O teste tem seu próprio relógio, então um temporizador de um dia não leva tempo
nenhum. Informe na chamada o que acontece e quando: com
`worker.InProcessSignal(Approve, Approval{By: "ada"}, time.Hour)` como último
argumento, o sinal chega depois de uma hora no tempo do workflow.
`worker.InProcessCancellation` cancela a execução, e `worker.InProcessChild`
fornece o resultado de um workflow filho. Se nada encerra uma espera, o erro diz
o que o workflow está esperando.

As últimas linhas fazem o replay da execução, o que encontra código que [não
aceita replay](./polyglot/go.md#replay-safe-code). Dê a cada teste paralelo seu
próprio `Registry`. Todas as opções estão na [documentação do
Go](https://go.durable-workflow.com/sdk/worker/#RunWorkflowInProcess).

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Activity;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Client;
use DurableWorkflow\Testing\InMemoryTransport;
use DurableWorkflow\Testing\WorkerTestHarness;
use DurableWorkflow\Worker;
use DurableWorkflow\Worker\ActivityContext;
use DurableWorkflow\Worker\WorkflowContext;
use PHPUnit\Framework\TestCase;

final class ChargeOrder
{
    #[Workflow('orders.charge-order')]
    public function run(WorkflowContext $context, string $orderId, int $amount): string
    {
        return $context->activity('orders.charge', [$orderId, $amount]);
    }
}

final class PaymentActivities
{
    #[Activity('orders.charge')]
    public function charge(ActivityContext $context, string $orderId, int $amount): string
    {
        return "receipt-{$orderId}";
    }
}

final class ChargeOrderTest extends TestCase
{
    public function testChargesTheOrder(): void
    {
        $client = new Client('http://test', transport: new InMemoryTransport());
        $harness = new WorkerTestHarness(
            Worker::create($client, 'orders')->register(ChargeOrder::class, PaymentActivities::class),
        );

        $harness->assertWorkflowEmits('orders.charge-order', 'schedule_activity', ['1042', 4200]);
        self::assertSame('receipt-1042', $harness->runActivity('orders.charge', ['1042', 4200]));
    }
}
```

`assertWorkflowEmits()` verifica a próxima etapa que o workflow segue. Para
verificar uma etapa posterior, passe a `runWorkflow()` o histórico até aquele
ponto. `runActivity()`, `runQuery()` e `runUpdate()` chamam esses métodos
diretamente. Para testar o código que inicia workflows e envia sinais, use
`WorkflowClientFake`. Consulte
[Testing](https://php.durable-workflow.com/build/testing/) na documentação do
PHP.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow
from durable_workflow.testing import WorkflowEnvironment


@workflow.defn(name="orders.charge-order")
class ChargeOrder:
    def run(self, ctx, order_id, amount):
        return (yield ctx.schedule_activity("orders.charge", [order_id, amount]))


def test_charge_order():
    env = WorkflowEnvironment()
    env.register_activity("orders.charge", lambda order_id, amount: "receipt-" + order_id)
    assert env.execute_workflow(ChargeOrder, "1042", 4200) == "receipt-1042"
```

O teste tem seu próprio relógio, então um temporizador de um dia não leva tempo
nenhum. Informe antes da execução o que acontece e quando: com
`env.signal("approve", ["ada"], after=3600)`, o sinal chega depois de uma hora
no tempo do workflow. `env.cancel(after=60)` cancela a execução, e
`env.register_child_workflow_result` define o resultado de um workflow filho. Se
nada encerra uma espera, o erro diz o que o workflow está esperando. Consulte
[Testes](https://python.durable-workflow.com/guides/testing/#without-a-server) na documentação do SDK de Python.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{Result, json, testing::{WorkflowEnvironment, WorkflowHistory}};

#[tokio::test]
async fn charges_the_order() -> Result<()> {
    let mut env = WorkflowEnvironment::new()?;
    env.register_workflow("orders.charge-order", |ctx, input| async move {
        ctx.activity("orders.charge", input).await
    });
    env.mock_activity("orders.charge", |_, input| async move {
        Ok(json!(format!("receipt-{}", input[0].as_str().unwrap_or_default())))
    });

    assert_eq!(env.run_workflow("orders.charge-order", json!(["1042", 4200])).await?, json!("receipt-1042"));

    let history = WorkflowHistory::from_export(env.last_history().unwrap().export())?;
    assert!(env.replay(&history)?.completed);
    Ok(())
}
```

O teste tem seu próprio relógio, então um temporizador de um dia não leva tempo
nenhum. Informe antes da execução o que acontece e quando: com
`env.signal_after(Duration::from_secs(3600), "approve", json!(["ada"]))?`, o
sinal chega depois de uma hora no tempo do workflow. `env.cancel_after` cancela
a execução, e `env.mock_child_workflow` fornece o resultado de um workflow
filho. Se nada encerra uma espera, o erro diz o que o workflow está esperando.
As últimas linhas do exemplo fazem o replay da execução, o que encontra código
que [não aceita replay](./polyglot/rust.md#rust-determinism-rules).

`WorkflowEnvironment::from_worker(worker)` assume os workflows e as atividades
do seu worker. Consulte
[Testing](https://rust.durable-workflow.com/durable_workflow/guide/testing/index.html)
na documentação do Rust.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="charge-order.test.ts"
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { WorkflowTestEnvironment } from '@durable-workflow/sdk/testing';
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const charge = defineActivity<[orderId: string, amount: number], string>('orders.charge');
const chargeOrder = defineWorkflow('orders.charge-order', async (ctx, orderId: string, amount: number) => ctx.activity(charge, orderId, amount));

test('charges the order', async () => {
  const env = new WorkflowTestEnvironment();
  env.mockActivity(charge, (_ctx, orderId) => `receipt-${orderId}`);
  const handle = await env.start(chargeOrder, { args: ['1042', 4200] });
  assert.equal(await handle.result(), 'receipt-1042');
});
```

`WorkflowTestEnvironment` executa um workflow e seus workflows filhos em um único
processo e pula os atrasos de temporizadores e de retentativas. O handle envia
sinais, consultas, atualizações e cancelamentos. Uma atividade sem implementação e
sem versão falsa faz o teste falhar. Consulte
[`WorkflowTestEnvironment`](https://typescript.durable-workflow.com/api/sdk/testing/WorkflowTestEnvironment/)
na referência da API de TypeScript.

</TabItem>
</Tabs>

## Teste com um Server de desenvolvimento {#test-against-a-development-server}

Algumas coisas precisam de um Server: consultas, atualizações, os limites de
tempo das atividades, sessões de worker, o cancelamento de um escopo e workers
em linguagens diferentes que trabalham juntos.

`dw server:start-dev` inicia um sem Docker. Inicie-o uma vez para todos os
testes, conecte a ele seu cliente e seu worker e encerre-o no final:

```bash
dw server:start-dev --port=0 --data-dir="$(mktemp -d)"
```

Com `--port=0`, ele usa uma porta livre e mostra o endereço. O token é
`dev-token`. Com um diretório de dados novo a cada vez, os testes não veem
execuções antigas. [Todas as opções](./polyglot/cli.mdx#server-start-dev)

Em Go, o módulo `workflowtest` faz isso por você e inicia um Server para cada
teste. O guia de Go tem [um teste completo](./polyglot/go.md#testing).

## Replay antes do deploy ou do rollback {#replay-before-deployment}

O replay executa seu novo código de workflow com o histórico registrado de uma
execução. Nenhuma atividade é executada. Se o código segue uma etapa diferente
da registrada, o teste falha e informa a etapa. Em produção, essa execução
ficaria parada nessa etapa até você fazer o deploy de um código compatível. Para
mudar o código sem que isso aconteça, leia [Alterar um workflow com execuções
abertas](./features/versioning.md).

### Colete históricos {#collect-histories}

Exporte execuções do seu Server:

```bash
dw workflow:history-export "$WORKFLOW_ID" "$RUN_ID" --output-file="replay/$RUN_ID.json"
```

Escolha execuções que seguiram caminhos diferentes: com uma retentativa, um
sinal, um limite de tempo esgotado. O replay verifica só as etapas que essas
execuções seguiram. Guarde os arquivos junto com seus testes e rode o replay na
CI. Antes de um rollback, faça também o replay de execuções do código novo com o
código antigo.

- O SDK Go só faz o replay de execuções fechadas.
- Não é possível fazer o replay de uma execução cujo histórico foi removido pela
  [retenção](./retention.md#export-before-pruning). A exportação dela informa
  `history_complete: false`.
- Se uma atividade falhou com uma lista de causas, a execução precisa de [outro
  formato de exportação](./failures-and-recovery.md#cause-chain-export).
- Se você guarda payloads grandes em [armazenamento
  externo](./features/external-payload-storage.md), o replay precisa ter acesso
  a eles.

### Replay com cada SDK {#service-sdk-replay}

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"os"
	"testing"

	"go.durable-workflow.com/sdk/worker"
)

func TestReplayRecordedRuns(t *testing.T) {
	var registry worker.Registry
	if err := worker.RegisterWorkflow(&registry, ChargeOrder, chargeOrder); err != nil {
		t.Fatal(err)
	}
	if err := worker.ReplayDirectory(t.Context(), &registry, os.DirFS("replay")); err != nil {
		t.Fatal(err)
	}
}
```

`worker.ReplayDirectory` faz o replay de todos os arquivos do diretório. Se uma
etapa for diferente, o erro é um `*worker.ShapeMismatch` com a etapa registrada,
a nova etapa e a linha no seu código. Para uma execução que continuou com
continue-as-new, use
[`worker.ReplayContinuation`](https://go.durable-workflow.com/sdk/worker/#ReplayContinuation).

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Codec\AvroPayloadCodec;
use DurableWorkflow\Exception\NonDeterministicWorkflow;
use DurableWorkflow\Worker;
use DurableWorkflow\Worker\Replayer;
use DurableWorkflow\Worker\ReplayResult;

function replayRecordedRun(Worker $worker, string $exportPath): ReplayResult
{
    $export = json_decode(file_get_contents($exportPath), true);
    $codec = new AvroPayloadCodec();

    try {
        return (new Replayer($codec))->replay(
            $worker->registeredHandler('workflow', 'orders.charge-order'),
            $export['history_events'],
            $codec->decodeEnvelope($export['payloads']['arguments']['data']),
            $worker->taskQueue,
        );
    } catch (NonDeterministicWorkflow $divergence) {
        throw new RuntimeException('Replay diverged: '.$divergence->getMessage(), previous: $divergence);
    }
}
```

Use o codec de payload da sua aplicação. Se uma etapa for diferente, você recebe
uma `NonDeterministicWorkflow`, e o `workflowSource()` dela informa o arquivo e
a linha. `Replayer::replayPortableHistory()` recebe a exportação de
`Client::exportPortableWorkflowHistory()` e também verifica se ela não foi
alterada. Consulte [Testing](https://php.durable-workflow.com/build/testing/) na
documentação do PHP.

</TabItem>
<TabItem value="python" label="Python">

```python
import json
from pathlib import Path

from durable_workflow import Replayer


def test_replay_recorded_runs():
    replayer = Replayer(workflows=[ChargeOrder])
    for path in sorted(Path("replay").glob("*.json")):
        replayer.replay(json.loads(path.read_text()))
```

Se uma etapa for diferente, você recebe um `NonDeterministicReplayError`.
`verify_replay()` devolve, em vez disso, um relatório com a função, o arquivo e
a linha. Consulte [Testes de replay com histórico de
produção](https://python.durable-workflow.com/guides/testing/#replay-a-recorded-run) na
documentação do SDK de Python.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::testing::{WorkflowEnvironment, WorkflowHistory};

pub fn replay_recorded_run(env: &WorkflowEnvironment, path: &str) -> Result<(), Box<dyn std::error::Error>> {
    let export = serde_json::from_slice(&std::fs::read(path)?)?;
    let history = WorkflowHistory::from_export(export)?;
    let report = env.replay(&history)?;
    assert!(report.completed);
    Ok(())
}
```

Se uma etapa for diferente, você recebe um `Error::NonDeterministicReplay` com a
etapa, o que foi registrado e o que seu código faz agora. Na exportação de uma
execução que ainda está aberta, `report.completed` é `false`, então omita essa
linha. Consulte
[Testing](https://rust.durable-workflow.com/durable_workflow/guide/testing/index.html)
na documentação do Rust.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="replay-charge-order.ts"
import { readFile } from 'node:fs/promises';
import { replay } from '@durable-workflow/sdk/testing';
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const charge = defineActivity<[orderId: string, amount: number], string>('orders.charge', {
  startToCloseTimeout: 30,
});

export const chargeOrder = defineWorkflow('orders.charge-order', async (ctx, orderId: string, amount: number) => {
  return await ctx.activity(charge, orderId, amount);
});

const run = JSON.parse(await readFile('replay/order-1042.json', 'utf8'));
const result = await replay(chargeOrder, run);
if (result.outcome === 'nondeterminism') {
  throw new Error(result.nondeterminism.message);
}
```

Se uma etapa for diferente, `outcome` é `nondeterminism`, e a mensagem informa a
etapa registrada. `replay()` também aceita o que `WorkflowHandle.history()`
devolve. Consulte [`replay()`](https://typescript.durable-workflow.com/api/sdk/testing/) no guia do
SDK TypeScript.

</TabItem>
</Tabs>

## Mantenha rápidos os testes com atrasos {#keeping-delay-tests-fast}

Sem um Server, os temporizadores e as pausas entre retentativas não levam tempo
nenhum. Um Server de desenvolvimento espera de verdade, e sempre segundos
inteiros: 100 ms viram um segundo. Por isso, faça do atraso uma entrada ou uma
configuração do seu workflow e use um valor curto no teste. Mudar o relógio no
seu processo de teste não muda o relógio do Server.

## Veja também {#see-also}

- [Falhas e recuperação](./failures-and-recovery.md)
- [Alterar um workflow com execuções abertas](./features/versioning.md)
- [Implantar workers e Servers sem
  interrupção](./polyglot/worker-build-id-rollout.md)
