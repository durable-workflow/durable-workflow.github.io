---
sidebar_position: 9
title: Testes
description: Teste código do Durable Workflow sem um Server, contra um Server de desenvolvimento local e fazendo o replay de históricos exportados antes de um deploy, com as ferramentas de teste dos SDKs de Go, PHP, Python, Rust e TypeScript.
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

Teste o código de workflow em três níveis:

1. **Sem um Server.** Execute um workflow no próprio processo com atividades
   falsas, para verificar rapidamente seus ramos e resultados.
2. **Contra um Server de desenvolvimento.** Execute workers reais contra um
   Server local, para verificar o que o Server registra, aceita e recusa.
3. **Por replay.** Faça o replay de históricos exportados de execuções reais
   contra o código candidato antes de fazer o deploy dele ou de revertê-lo,
   para comprovar que o novo código toma as mesmas decisões para as
   execuções que já existem.

Cada nível detecta problemas que os outros deixam passar. Uma execução no
próprio processo não exercita as verificações de protocolo do Server, e o
replay cobre apenas os caminhos que as execuções registradas de fato
seguiram.

## Teste sem um Server {#test-without-a-server}

Cada exemplo testa o mesmo workflow, que cobra um pedido por meio de uma
atividade `orders.charge` e devolve o recibo.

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

`worker.RunWorkflowInProcess` executa o workflow pelo motor de replay do worker
com um relógio virtual, então os temporizadores terminam imediatamente. Ele
oferece suporte a atividades bem-sucedidas com opções padrão, atividades locais
bem-sucedidas e temporizadores sequenciais; qualquer outro comando devolve um
erro com o histórico registrado até então. `run.History` é uma exportação de
histórico que `worker.ReplayExport` aceita. Dê a cada teste paralelo o seu
próprio `Registry`. Consulte [Teste workflows no próprio
processo](https://go.durable-workflow.com/sdk/worker/#RunWorkflowInProcess) na
documentação do Go, e execute o
[`workflowcheck`](./polyglot/go.md#workflowcheck) no CI para encontrar chamadas
inseguras para replay.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Client;
use DurableWorkflow\Testing\InMemoryTransport;
use DurableWorkflow\Testing\WorkerTestHarness;
use DurableWorkflow\Worker;
use PHPUnit\Framework\TestCase;

final class ChargeOrderWorkflowTest extends TestCase
{
    public function testChargesTheOrder(): void
    {
        $client = new Client('http://durable-workflow.test', transport: new InMemoryTransport());
        $worker = (new Worker($client, 'orders'))
            ->register(ChargeOrderWorkflow::class, PaymentActivities::class);
        $harness = new WorkerTestHarness($worker);

        $harness->assertWorkflowEmits('orders.charge-order', 'schedule_activity', ['1042', 4200]);
        $harness->assertActivityResult('orders.charge', 'receipt-1042', ['1042', 4200]);
    }
}
```

`WorkerTestHarness` executa os handlers de um worker registrado sem fazer
polling em um Server. `runWorkflow()` executa uma tarefa de workflow contra o
histórico que você passa e devolve os comandos que ela enviaria;
`runActivity()`, `runQuery()` e `runUpdate()` chamam esses handlers
diretamente, e cada um tem um equivalente `assert…`. `WorkflowClientFake`
registra os inícios, sinais e atualizações que o código da aplicação envia
por meio de um cliente. Consulte o
[guia de testes de PHP](https://php.durable-workflow.com/build/testing/).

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

`WorkflowEnvironment` conduz um workflow até a conclusão em um único
processo. Ele resolve atividades e workflows filhos a partir dos resultados
ou das funções que você registra, dispara temporizadores e efeitos colaterais
imediatamente, entrega sinais enfileirados e acompanha continue-as-new. Uma
atividade sem resultado registrado lança `KeyError`, então uma fixture
ausente falha de forma evidente. `env.runs` guarda o histórico de cada
execução para outras asserções. Consulte
[Testes](./polyglot/python.md#testing) no guia do SDK de Python.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{Result, json, testing::{WorkflowEnvironment, WorkflowHistory}};

pub async fn test_charge_order() -> Result<()> {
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

`testing::WorkflowEnvironment` executa workflows e atividades registrados no
processo atual, sem Server. `run_activity()` executa uma tentativa de
atividade, `mock_activity()` substitui uma atividade explicitamente e
`run_workflow()` executa um workflow até a conclusão, pulando os atrasos de
temporizadores e de retentativas. `from_worker(worker)` reutiliza os
registros de uma aplicação. Sinais, filhos, sessões de worker,
continue-as-new e cancelamento precisam de testes de integração; o ambiente
devolve `Error::Testing` para eles. Consulte
[Testes offline e replay](./polyglot/rust.md#offline-testing-and-replay) no
guia do SDK de Rust.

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
[Teste workflows no próprio processo](./polyglot/typescript.md#in-process-tests)
no guia do SDK de TypeScript.

</TabItem>
</Tabs>

## Teste contra um Server de desenvolvimento {#test-against-a-development-server}

`dw server:start-dev` executa um Server local com um banco de dados SQLite
embutido e não precisa de Docker nem de uma instalação separada. Inicie um
por execução de testes, aponte para ele o cliente e o worker do SDK e pare-o
depois:

```bash
dw server:start-dev --port=0 --data-dir=./workflow-test-data --token-file=./dev.token
```

`--port=0` escolhe uma porta livre e imprime o endpoint. Use um diretório de
dados novo a cada execução, para que os testes não vejam os workflows uns
dos outros. Consulte
[`dw server:start-dev`](./polyglot/cli-reference.md#local-development-server)
para ver suas opções.

Um Server de desenvolvimento testa o que uma execução no próprio processo
não consegue: verificações de protocolo e de capacidades, leases e
retentativas de tarefas, temporizadores no relógio do Server, sinais,
atualizações, workflows filhos, sessões de worker, armazenamento externo de
payloads e exportação de histórico.

Em Go, o módulo `workflowtest` (`go.durable-workflow.com/sdk/workflowtest`
v1.19.16) inicia esse Server para cada teste. Ele baixa e verifica a CLI
2.39.0 fixada no primeiro uso, cujo Server é o Native Server 3.74.0, e dá a
cada teste uma porta de loopback livre, seu próprio diretório de dados e um
token novo:

```go
package orders

import (
	"testing"

	"go.durable-workflow.com/sdk/client"
	"go.durable-workflow.com/sdk/workflowtest"
)

func TestChargeOrderOnServer(t *testing.T) {
	server := workflowtest.StartDevServer(t)
	sdk, err := client.New(client.Config{Endpoint: server.Endpoint(), Token: server.Token()})
	if err != nil {
		t.Fatal(err)
	}
	_ = sdk // Start a worker and the workflow, then check the result.
}
```

`server.ExportHistory(ctx, workflowID, runID)` devolve a exportação de
histórico da execução para `worker.ReplayExport`, e `server.Restart(t)`
reinicia o Server no lugar, com o mesmo endereço e os mesmos dados. Consulte
[Teste com um servidor de desenvolvimento](./polyglot/go.md#testing) no guia
do SDK de Go.

## Replay antes do deploy ou do rollback {#replay-before-deployment}

O replay executa o código de workflow candidato contra um histórico
registrado, sem executar nenhuma atividade. Se o código tomar uma decisão
diferente da registrada, como chamar outra atividade ou chamá-las em outra
ordem, o replay informa não determinismo naquela etapa. Uma execução em
produção falharia na sua próxima tarefa de workflow da mesma forma. Consulte
[Restrições de workflow](./constraints/workflow-constraints.md) para as
regras que mantêm o código determinístico, e
[Versionamento](./features/versioning.md) para alterar código que execuções
abertas ainda reproduzem por replay.

### Colete históricos {#collect-histories}

Exporte execuções representativas do Server:

```bash
dw workflow:history-export "$WORKFLOW_ID" "$RUN_ID" --output-file="replay/$RUN_ID.json"
```

`GET /api/workflows/{workflowId}/runs/{runId}/history/export` devolve o
mesmo pacote. Escolha execuções abertas e fechadas recentemente que cubram
os caminhos de atividade, retentativa, sinal, atualização, workflow filho,
temporizador e marcador de versão que o candidato pode encontrar, e guarde
cada geração de uma execução que continuou como nova.
O SDK de Go só faz replay de execuções fechadas.

Use históricos completos. O Server marca a exportação de uma execução
removida com `history_complete: false` e `workflow.details_state: pruned`, e
essa exportação não pode passar por replay. Uma execução que contém uma
cadeia de causas de falha de atividade só é exportada no envelope de
histórico portátil; consulte
[Exporte uma execução com causas](./failures-and-recovery.md#cause-chain-export).
Uma exportação mantém as referências de payloads externos, então o replay
também precisa dos objetos referenciados; consulte
[Retenção e arquivamento](./retention.md#export-before-pruning).

Execute o replay no CI com exatamente o build que você vai implantar, e sem
credenciais de produção. Antes de um rollback, faça também o replay, contra
o build mais antigo, dos históricos que o build mais novo gravou. Um replay
aprovado cobre apenas os caminhos registrados e o prefixo registrado de uma
execução aberta, não os ramos que nenhuma execução seguiu ainda.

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

`worker.ReplayDirectory` faz o replay de cada exportação em um diretório,
`worker.ReplayExport` faz o replay de uma e `worker.ReplayContinuation` faz o
replay de uma execução que continuou como nova. Uma divergência é informada como
um `*worker.ShapeMismatch` com os comandos registrados e os escritos no código,
a sequência do histórico e a linha do código-fonte. Consulte
[Replay](https://go.durable-workflow.com/sdk/worker/#ReplayDirectory) na
documentação do Go.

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

`Replayer::replay()` recebe os eventos de histórico da exportação, a entrada
original e a fila. `Replayer::replayPortableHistory()` recebe uma execução fechada exportada
por `Client::exportPortableWorkflowHistory()` e também a verifica. Crie o `Replayer` com o codec
de payload da aplicação. Uma divergência lança `NonDeterministicWorkflow`,
cujo `workflowSource()` nomeia o método escrito, o arquivo e a linha.
Consulte o
[guia de testes de PHP](https://php.durable-workflow.com/build/testing/).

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

`Replayer.replay()` verifica uma exportação de histórico portátil e faz o
replay dela, ou recebe os eventos brutos do histórico com a entrada de início
original. Uma divergência lança `NonDeterministicReplayError`.
`verify_replay()` devolve um relatório em vez disso, com a função escrita, o
arquivo e a linha de uma divergência. Consulte
[Testes de replay contra o histórico de produção](./polyglot/python.md#replay-testing-against-production-history)
no guia do SDK de Python.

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

`WorkflowEnvironment::replay` executa o workflow registrado contra a
exportação sem chamar atividades. Uma divergência devolve
`Error::NonDeterministicReplay` com a sequência da etapa e os comandos
esperados e reais. A exportação de uma execução aberta pode informar um
prefixo pendente em vez da conclusão; verifique o resultado que você espera.
Consulte [Faça o replay de uma execução exportada](./polyglot/rust.md#rust-replay-export)
no guia do SDK de Rust.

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

`replay()` executa uma definição de workflow contra uma execução exportada, sem
Server e sem worker, e devolve as etapas que o código enviaria em seguida. Um
`outcome` igual a `nondeterminism` nomeia a sequência e o evento registrado aos
quais o código não corresponde mais. `replay()` também aceita os eventos que
`WorkflowHandle.history()` devolve. Consulte
[Testes de replay](./polyglot/typescript.md#replay) no guia do SDK de TypeScript.

</TabItem>
</Tabs>

## Mantenha rápidos os testes com atrasos {#keeping-delay-tests-fast}

Os atrasos de temporizadores e o backoff de retentativas no Server usam
segundos inteiros, então um atraso fracionário não deixa um teste mais
rápido: um SDK que aceita 100 ms arredonda para um segundo.

- Os executores no próprio processo não esperam. O relógio virtual de Go
  conclui os temporizadores imediatamente, o `WorkflowEnvironment` de Python
  dispara os temporizadores imediatamente, e o `WorkflowEnvironment` de Rust
  pula os atrasos de temporizadores e de retentativas.
- Um Server de desenvolvimento espera em tempo real. Torne o atraso uma
  entrada ou configuração do workflow, mantenha-o curto nos testes de
  integração e mantenha um teste separado do cronograma real.
- Mantenha os orçamentos de retentativa finitos. Um backoff de zero segundo
  em um teste exercita os resultados das retentativas sem esperar.
- Alterar o relógio de um processo de teste não altera o relógio do Server.

## Veja também {#see-also}

- [Falhas e recuperação](./failures-and-recovery.md)
- [Versionamento](./features/versioning.md)
- [Implantar workers e Servers sem interrupção](./polyglot/worker-build-id-rollout.md)
