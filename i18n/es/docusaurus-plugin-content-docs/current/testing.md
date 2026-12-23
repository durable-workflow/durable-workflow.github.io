---
sidebar_position: 9
title: Pruebas
description: Prueba workflows sin Server, con un Server de desarrollo y haciendo replay de ejecuciones registradas antes de desplegar, en Go, PHP, Python, Rust y TypeScript.
tags:
  - testing
  - replay
  - operations
keywords:
  - pruebas de workflows
  - pruebas de replay
  - exportación del historial
  - servidor de desarrollo
  - no determinismo
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Pruebas {#testing}

Hay tres tipos de pruebas, y cada uno encuentra errores distintos:

1. **[Sin Server.](#test-without-a-server)** Comprueba las ramas y el resultado
   de un workflow en milisegundos, con simulaciones de sus actividades.
2. **[Con un Server de desarrollo.](#test-against-a-development-server)**
   Ejecuta tu worker real, para lo que el primer tipo no puede hacer.
3. **[Replay.](#replay-before-deployment)** Antes de desplegar código de
   workflow modificado, comprueba que las ejecuciones abiertas pueden continuar
   con él.

## Probar sin Server {#test-without-a-server}

Todos los ejemplos prueban el mismo workflow. Cobra un pedido con la actividad
`orders.charge` y devuelve el recibo.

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

La prueba tiene su propio reloj, así que un temporizador de un día no tarda
nada. Indica en la llamada qué ocurre y cuándo: con
`worker.InProcessSignal(Approve, Approval{By: "ada"}, time.Hour)` como último
argumento, la señal llega después de una hora en el tiempo del workflow.
`worker.InProcessCancellation` cancela la ejecución, y `worker.InProcessChild`
proporciona el resultado de un workflow hijo. Si nada pone fin a una espera, el
error dice a qué espera el workflow.

Las últimas líneas hacen replay de la ejecución, lo que detecta el código que
[no admite replay](./polyglot/go.md#replay-safe-code). Da a cada prueba paralela
su propio `Registry`. Todas las opciones están en la [documentación de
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

`assertWorkflowEmits()` comprueba el siguiente paso que da el workflow. Para
comprobar un paso posterior, pasa a `runWorkflow()` el historial hasta ese
punto. `runActivity()`, `runQuery()` y `runUpdate()` llaman directamente a esos
métodos. Para probar el código que inicia workflows y envía señales, usa
`WorkflowClientFake`. Consulta
[Testing](https://php.durable-workflow.com/build/testing/) en la documentación
de PHP.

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

La prueba tiene su propio reloj, así que un temporizador de un día no tarda
nada. Indica antes de la ejecución qué ocurre y cuándo: con
`env.signal("approve", ["ada"], after=3600)`, la señal llega después de una hora
en el tiempo del workflow. `env.cancel(after=60)` cancela la ejecución, y
`env.register_child_workflow_result` define el resultado de un workflow hijo. Si
nada pone fin a una espera, el error dice a qué espera el workflow. Consulta
[Pruebas](https://python.durable-workflow.com/guides/testing/#without-a-server) en la documentación del SDK de Python.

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

La prueba tiene su propio reloj, así que un temporizador de un día no tarda
nada. Indica antes de la ejecución qué ocurre y cuándo: con
`env.signal_after(Duration::from_secs(3600), "approve", json!(["ada"]))?`, la
señal llega después de una hora en el tiempo del workflow. `env.cancel_after`
cancela la ejecución, y `env.mock_child_workflow` proporciona el resultado de un
workflow hijo. Si nada pone fin a una espera, el error dice a qué espera el
workflow. Las últimas líneas del ejemplo hacen replay de la ejecución, lo que
detecta el código que [no admite
replay](./polyglot/rust.md#rust-determinism-rules).

`WorkflowEnvironment::from_worker(worker)` adopta los workflows y las
actividades de tu worker. Consulta
[Testing](https://rust.durable-workflow.com/durable_workflow/guide/testing/index.html)
en la documentación de Rust.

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

`WorkflowTestEnvironment` ejecuta un workflow y sus workflows hijos en un solo
proceso y omite las esperas de temporizadores y reintentos. El handle envía
señales, consultas, actualizaciones y cancelaciones. Una actividad que no tiene ni
implementación ni simulación hace fallar la prueba. Consulta
[`WorkflowTestEnvironment`](https://typescript.durable-workflow.com/api/sdk/testing/WorkflowTestEnvironment/)
en la referencia de la API de TypeScript.

</TabItem>
</Tabs>

## Probar con un Server de desarrollo {#test-against-a-development-server}

Algunas cosas necesitan un Server: las consultas, las actualizaciones, los
límites de tiempo de las actividades, las sesiones de worker, la cancelación de
un ámbito y los workers en distintos lenguajes que trabajan juntos.

`dw server:start-dev` inicia uno sin Docker. Inícialo una vez para todas las
pruebas, conecta a él tu cliente y tu worker, y detenlo al final:

```bash
dw server:start-dev --port=0 --data-dir="$(mktemp -d)"
```

Con `--port=0` toma un puerto libre e imprime la dirección. El token es
`dev-token`. Si usas cada vez un directorio de datos nuevo, las pruebas no ven
ejecuciones anteriores. [Todas las
opciones](./polyglot/cli.mdx#server-start-dev)

En Go, el módulo `workflowtest` lo hace por ti e inicia un Server para cada
prueba. La guía de Go contiene [una prueba completa](./polyglot/go.md#testing).

## Replay antes de desplegar o revertir {#replay-before-deployment}

El replay ejecuta tu nuevo código de workflow con el historial registrado de una
ejecución. No se ejecuta ninguna actividad. Si el código da un paso distinto del
registrado, la prueba falla e indica el paso. En producción, esa ejecución se
detendría en ese paso hasta que desplegaras código que encaje. Cómo cambiar el
código sin que esto ocurra se explica en [Cambiar un workflow con ejecuciones
abiertas](./features/versioning.md).

### Reunir historiales {#collect-histories}

Exporta ejecuciones de tu Server:

```bash
dw workflow:history-export "$WORKFLOW_ID" "$RUN_ID" --output-file="replay/$RUN_ID.json"
```

Elige ejecuciones que hayan seguido caminos distintos: con un reintento, con una
señal, con un límite de tiempo agotado. El replay solo comprueba los pasos que
dieron esas ejecuciones. Guarda los archivos junto a tus pruebas y ejecuta el
replay en CI. Antes de revertir, haz también replay de ejecuciones del código
nuevo con el código anterior.

- El SDK de Go solo hace replay de ejecuciones cerradas.
- No se puede hacer replay de una ejecución cuyo historial haya eliminado la
  [retención](./retention.md#export-before-pruning). Su exportación indica
  `history_complete: false`.
- Si una actividad falló con una lista de causas, la ejecución necesita [otro
  formato de exportación](./failures-and-recovery.md#cause-chain-export).
- Si guardas payloads grandes en [almacenamiento
  externo](./features/external-payload-storage.md), el replay necesita acceso a
  ellos.

### Replay con cada SDK {#service-sdk-replay}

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

`worker.ReplayDirectory` hace replay de todos los archivos del directorio. Si un
paso difiere, el error es un `*worker.ShapeMismatch` con el paso registrado, el
paso nuevo y la línea de tu código. Para una ejecución que continuó con
continue-as-new, usa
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

Usa el códec de payloads de tu aplicación. Si un paso difiere, recibes una
`NonDeterministicWorkflow`, y su `workflowSource()` indica el archivo y la
línea. `Replayer::replayPortableHistory()` recibe la exportación de
`Client::exportPortableWorkflowHistory()` y comprueba además que no se haya
modificado. Consulta [Testing](https://php.durable-workflow.com/build/testing/)
en la documentación de PHP.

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

Si un paso difiere, recibes un `NonDeterministicReplayError`. `verify_replay()`
devuelve en su lugar un informe con la función, el archivo y la línea. Consulta
[Pruebas de reproducción con historial de
producción](https://python.durable-workflow.com/guides/testing/#replay-a-recorded-run) en
la documentación del SDK de Python.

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

Si un paso difiere, recibes un `Error::NonDeterministicReplay` con el paso, lo
que se registró y lo que tu código hace ahora. En la exportación de una
ejecución que sigue abierta, `report.completed` es `false`, así que omite esa
línea. Consulta
[Testing](https://rust.durable-workflow.com/durable_workflow/guide/testing/index.html)
en la documentación de Rust.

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

Si un paso difiere, `outcome` es `nondeterminism`, y el mensaje indica el paso
registrado. `replay()` también acepta lo que devuelve
`WorkflowHandle.history()`. Consulta [`replay()`](https://typescript.durable-workflow.com/api/sdk/testing/) en la referencia de la API de TypeScript.

</TabItem>
</Tabs>

## Pruebas rápidas con retrasos {#keeping-delay-tests-fast}

Sin Server, los temporizadores y las pausas entre reintentos no tardan nada. Un
Server de desarrollo espera de verdad, y siempre segundos enteros: 100 ms se
convierten en un segundo. Por eso, haz que el retraso sea una entrada o un
ajuste de tu workflow, y usa un valor corto en la prueba. Cambiar el reloj en tu
proceso de prueba no cambia el reloj del Server.

## Véase también {#see-also}

- [Fallos y recuperación](./failures-and-recovery.md)
- [Cambiar un workflow con ejecuciones abiertas](./features/versioning.md)
- [Desplegar workers y Servers sin
  interrupciones](./polyglot/worker-build-id-rollout.md)
