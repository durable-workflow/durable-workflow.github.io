---
sidebar_position: 9
title: Pruebas
description: Prueba el código de Durable Workflow sin Server, contra un Server de desarrollo local y haciendo replay de historiales exportados antes de un despliegue, con las herramientas de pruebas de los SDK de Go, PHP, Python, Rust y TypeScript.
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

Prueba el código de workflow en tres niveles:

1. **Sin Server.** Ejecuta un workflow en el mismo proceso con actividades
   simuladas, para comprobar rápidamente sus ramas y sus resultados.
2. **Contra un Server de desarrollo.** Ejecuta workers reales contra un Server
   local, para comprobar lo que el Server registra, acepta y rechaza.
3. **Mediante replay.** Haz replay de historiales exportados de runs reales
   contra el código candidato antes de desplegarlo o revertirlo, para demostrar
   que el código nuevo toma las mismas decisiones para los runs que ya existen.

Cada nivel detecta problemas que los otros pasan por alto. Una ejecución en el
mismo proceso no ejercita las comprobaciones de protocolo del Server, y el
replay solo cubre los caminos que realmente siguieron los runs registrados.

## Probar sin Server {#test-without-a-server}

Cada ejemplo prueba el mismo workflow, que cobra un pedido mediante una
actividad `orders.charge` y devuelve el recibo.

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

`worker.RunWorkflowInProcess` ejecuta el workflow mediante el motor de replay
del worker con un reloj virtual, de modo que los temporizadores se completan al
instante. Soporta actividades que terminan con éxito con las opciones
predeterminadas, actividades locales que terminan con éxito y temporizadores
secuenciales; cualquier otro comando devuelve un error con el historial
registrado hasta ese momento. `run.History` es una exportación del historial que
acepta `worker.ReplayExport`. Da a cada prueba paralela su propio `Registry`.
Consulta [Probar workflows en el mismo
proceso](https://go.durable-workflow.com/sdk/worker/#RunWorkflowInProcess) en la
documentación de Go, y ejecuta [`workflowcheck`](./polyglot/go.md#workflowcheck)
en CI para encontrar llamadas que no son seguras para el replay.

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

`WorkerTestHarness` ejecuta los handlers de un worker registrado sin sondear
ningún Server. `runWorkflow()` ejecuta una tarea de workflow contra el
historial que le pasas y devuelve los comandos que enviaría; `runActivity()`,
`runQuery()` y `runUpdate()` llaman directamente a esos handlers, y cada uno
tiene su equivalente `assert…`. `WorkflowClientFake` registra los inicios,
señales y actualizaciones que el código de la aplicación envía mediante un
cliente. Consulta la
[guía de pruebas de PHP](https://php.durable-workflow.com/build/testing/).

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

`WorkflowEnvironment` lleva un workflow hasta su finalización en un solo
proceso. Resuelve las actividades y los workflows hijos a partir de los
resultados o funciones que registras, dispara al instante los temporizadores y
los efectos secundarios, entrega las señales en cola y sigue los
continue-as-new. Una actividad sin resultado registrado lanza `KeyError`, de
modo que un fixture ausente falla de forma visible. `env.runs` conserva el
historial de cada run para aserciones posteriores. Consulta
[Pruebas](./polyglot/python.md#testing) en la guía del SDK de Python.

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

`testing::WorkflowEnvironment` ejecuta los workflows y actividades registrados
en el proceso actual, sin Server. `run_activity()` ejecuta un intento de
actividad, `mock_activity()` sustituye explícitamente una actividad y
`run_workflow()` ejecuta un workflow hasta su finalización, omitiendo las
esperas de temporizadores y reintentos. `from_worker(worker)` reutiliza los
registros de una aplicación. Las señales, los hijos, las sesiones de worker,
continue-as-new y la cancelación necesitan pruebas de integración; el entorno
devuelve `Error::Testing` para ellos. Consulta
[Pruebas sin conexión y replay](./polyglot/rust.md#offline-testing-and-replay)
en la guía del SDK de Rust.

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
[Probar workflows en el mismo proceso](./polyglot/typescript.md#in-process-tests)
en la guía del SDK de TypeScript.

</TabItem>
</Tabs>

## Probar contra un Server de desarrollo {#test-against-a-development-server}

`dw server:start-dev` ejecuta un Server local con una base de datos SQLite
incluida y no necesita Docker ni una instalación aparte. Inicia uno por cada
ejecución de pruebas, apunta a él el cliente y el worker del SDK, y detenlo
después:

```bash
dw server:start-dev --port=0 --data-dir=./workflow-test-data --token-file=./dev.token
```

`--port=0` elige un puerto libre e imprime el endpoint. Usa un directorio de
datos nuevo en cada ejecución, para que las pruebas no vean los workflows de
las demás. Consulta
[`dw server:start-dev`](./polyglot/cli-reference.md#local-development-server)
para ver sus opciones.

Un Server de desarrollo prueba lo que una ejecución en el mismo proceso no
puede: las comprobaciones de protocolo y de capacidades, los leases y
reintentos de tareas, los temporizadores con el reloj del Server, las señales,
las actualizaciones, los workflows hijos, las sesiones de worker, el
almacenamiento externo de payloads y la exportación del historial.

En Go, el módulo `workflowtest` (`go.durable-workflow.com/sdk/workflowtest`
v1.19.16) inicia ese Server para cada prueba. En el primer uso descarga y
verifica la CLI fijada 2.39.0, cuyo Server es Native Server 3.74.0, y da a
cada prueba un puerto loopback libre, su propio directorio de datos y un token
nuevo:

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

`server.ExportHistory(ctx, workflowID, runID)` devuelve la exportación del
historial del run para `worker.ReplayExport`, y `server.Restart(t)` reinicia el
Server en el mismo lugar, con la misma dirección y los mismos datos. Consulta
[Probar con un servidor de desarrollo](./polyglot/go.md#testing) en la guía
del SDK de Go.

## Replay antes de desplegar o revertir {#replay-before-deployment}

El replay ejecuta el código de workflow candidato contra un historial
registrado, sin ejecutar ninguna actividad. Si el código toma una decisión
distinta de la registrada, como llamar a otra actividad o llamarlas en otro
orden, el replay informa de no determinismo en ese paso. Un run en producción
fallaría su siguiente tarea de workflow de la misma manera. Consulta
[Restricciones de workflow](./constraints/workflow-constraints.md) para ver las
reglas que mantienen el código determinista, y
[Versionado](./features/versioning.md) para cambiar código que los runs
abiertos siguen reproduciendo con replay.

### Reunir historiales {#collect-histories}

Exporta runs representativos desde el Server:

```bash
dw workflow:history-export "$WORKFLOW_ID" "$RUN_ID" --output-file="replay/$RUN_ID.json"
```

`GET /api/workflows/{workflowId}/runs/{runId}/history/export` devuelve el
mismo paquete. Elige runs abiertos y runs cerrados recientemente que cubran los
caminos de actividades, reintentos, señales, actualizaciones, workflows hijos,
temporizadores y marcadores de versión que pueda encontrar el candidato, y
conserva cada generación de un run que continuó como nuevo.
El SDK de Go solo hace replay de runs cerrados.

Usa historiales completos. El Server marca la exportación de un run depurado
con `history_complete: false` y `workflow.details_state: pruned`, y esa
exportación no puede reproducirse con replay. Un run que contiene una cadena de
causas de fallo de actividad solo se exporta en el sobre de historial portable;
consulta [Exportar un run con causas](./failures-and-recovery.md#cause-chain-export).
Una exportación conserva las referencias a payloads externos, de modo que el
replay también necesita los objetos referenciados; consulta
[Retención y archivo](./retention.md#export-before-pruning).

Ejecuta el replay en CI con la build exacta que vas a desplegar y sin
credenciales de producción. Antes de una reversión, haz replay también contra
la build anterior de los historiales que escribió la build más reciente. Un
replay superado solo cubre los caminos registrados y el prefijo registrado de
un run abierto, no las ramas que ningún run ha seguido todavía.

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

`worker.ReplayDirectory` hace replay de cada exportación de un directorio,
`worker.ReplayExport` hace replay de una, y `worker.ReplayContinuation` hace
replay de un run que continuó como nuevo. Una divergencia se informa como un
`*worker.ShapeMismatch` con los comandos registrados y los escritos, la
secuencia del historial y la línea de código fuente. Consulta
[Replay](https://go.durable-workflow.com/sdk/worker/#ReplayDirectory) en la
documentación de Go.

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

`Replayer::replay()` acepta los eventos de historial de la exportación, la entrada
original y la cola. `Replayer::replayPortableHistory()` acepta un run cerrado exportado con
`Client::exportPortableWorkflowHistory()`, y además lo verifica. Construye el
`Replayer` con el códec de payloads de la aplicación. Una divergencia lanza
`NonDeterministicWorkflow`, cuyo `workflowSource()` nombra el método escrito,
el archivo y la línea. Consulta la
[guía de pruebas de PHP](https://php.durable-workflow.com/build/testing/).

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

`Replayer.replay()` verifica una exportación de historial portable y hace
replay de ella, o acepta eventos de historial sin procesar con la entrada de
inicio original. Una divergencia lanza `NonDeterministicReplayError`.
`verify_replay()` devuelve en su lugar un informe, con la función escrita, el
archivo y la línea de una divergencia. Consulta
[Pruebas de replay contra el historial de producción](./polyglot/python.md#replay-testing-against-production-history)
en la guía del SDK de Python.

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

`WorkflowEnvironment::replay` ejecuta el workflow registrado contra la
exportación sin llamar a las actividades. Una divergencia devuelve
`Error::NonDeterministicReplay` con la secuencia del paso y los comandos
esperados y reales. La exportación de un run abierto puede informar de un
prefijo pendiente en lugar de una finalización; comprueba el resultado que
esperas. Consulta [Hacer replay de un run exportado](./polyglot/rust.md#rust-replay-export)
en la guía del SDK de Rust.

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

`replay()` ejecuta una definición de workflow contra un run exportado, sin Server
y sin worker, y devuelve los pasos que el código enviaría a continuación. Un
`outcome` de `nondeterminism` nombra la secuencia y el evento registrado con los
que el código ya no coincide. `replay()` también acepta los eventos que devuelve
`WorkflowHandle.history()`. Consulta
[Pruebas de replay](./polyglot/typescript.md#replay) en la guía del SDK de
TypeScript.

</TabItem>
</Tabs>

## Pruebas rápidas con retrasos {#keeping-delay-tests-fast}

Las esperas de los temporizadores y entre reintentos en el Server usan segundos
enteros, de modo que un retraso fraccionario no hace más rápida una prueba: un
SDK que acepta 100 ms lo redondea hacia arriba a un segundo.

- Los ejecutores en el mismo proceso no esperan. El reloj virtual de Go
  completa los temporizadores al instante, el `WorkflowEnvironment` de Python
  dispara los temporizadores inmediatamente y el `WorkflowEnvironment` de Rust
  omite las esperas de temporizadores y reintentos.
- Un Server de desarrollo espera en tiempo real. Haz que el retraso sea una
  entrada o un ajuste del workflow, mantenlo corto en las pruebas de
  integración y conserva una prueba aparte del calendario real.
- Mantén finitos los presupuestos de reintentos. Una espera de cero segundos
  entre reintentos en una prueba ejercita los resultados de los reintentos sin
  esperar.
- Cambiar el reloj de un proceso de pruebas no cambia el reloj del Server.

## Véase también {#see-also}

- [Fallos y recuperación](./failures-and-recovery.md)
- [Versionado](./features/versioning.md)
- [Desplegar workers y Servers sin interrupciones](./polyglot/worker-build-id-rollout.md)
