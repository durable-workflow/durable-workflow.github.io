---
sidebar_position: 15
title: Cambiar un workflow con ejecuciones abiertas
description: Despliega código de workflow nuevo sin romper las ejecuciones que ya están abiertas. Qué cambios no tienen riesgo, cuáles necesitan un marcador de versión, una prueba de replay y cómo quitar el código antiguo, en Go, PHP, Python, Rust y TypeScript.
tags:
  - versioning
  - testing
  - deployments
keywords:
  - versionado de workflows
  - cambiar la entrada de un workflow
  - patched
  - getVersion
  - parches escalonados
  - prueba de replay
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Cambiar un workflow con ejecuciones abiertas {#versioning}

Una ejecución puede seguir abierta durante meses. Cuando un worker la continúa,
vuelve a ejecutar tu código de workflow desde el principio y compara cada paso
con el historial registrado. Por eso el código nuevo debe dar los mismos pasos,
en el mismo orden, que el código que escribió el historial. También tiene que
leer la entrada y los resultados que escribió el código antiguo, porque nada los
convierte.

Un cambio puede funcionar en todas las ejecuciones nuevas y aun así detener las
que están abiertas.

Una nueva versión del Server o de un SDK también afecta a estas ejecuciones. Lee
[Workflows que esperan durante meses](../deployment.md#long-waits).

## Qué necesita cada cambio {#decide}

Un paso es una actividad, un temporizador, un workflow hijo o una espera.

| Cambio | Qué hacer |
| --- | --- |
| Añadir un campo de entrada, o un argumento al final | Dale un valor predeterminado. |
| Renombrar un campo de entrada | [Lee los dos nombres](#example). |
| Quitar un campo de entrada | Deja de leerlo. |
| Quitar o reordenar argumentos posicionales | No lo hagas. Los valores registrados acabarían en el parámetro equivocado. Deja el argumento antiguo en su sitio e ignóralo. |
| Cambiar el tipo o la unidad de un campo | Añade un campo con un nombre nuevo y trátalo como un cambio de nombre. |
| Añadir un campo al resultado de una actividad | Léelo con un valor predeterminado. |
| Añadir, quitar, reordenar o sustituir un paso | [Usa `patched()`](#example). |
| Cambiar las opciones de un paso, como la demora de un temporizador, un límite de tiempo, una política de reintentos o una cola de tareas | Cámbialas sin más. Un paso que una ejecución ya inició conserva sus opciones anteriores. |
| Dar a un workflow hijo otro ID de workflow | Usa `patched()`. |
| Cambiar lo que pasas a una actividad | En Go, usa `patched()`. En los demás SDK, una ejecución que ya pasó ese paso conserva su resultado registrado. |
| Cambiar lo que significa la entrada o el resultado de una actividad | Añade una actividad con un nombre nuevo y elige entre las dos con `patched()`. |
| Reescribir la mayor parte del workflow | [Usa un tipo de workflow nuevo](#new-type). |

Una actividad que espera su siguiente intento también conserva su entrada
antigua, y puede ejecutarse en un worker nuevo.

## Ejemplo: renombrar un campo y añadir un paso {#example}

La versión 1 de este workflow recibía un pedido con un `amount` y lo cobraba. La
versión 2 llama al campo `amount_cents` y comprueba si hay fraude antes de
cobrar. Una ejecución abierta tiene el nombre antiguo en su entrada, y puede que
ya se haya cobrado.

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

Un puntero muestra si un campo estaba presente. Un `int` normal leería un campo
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

`patched()` registra su respuesta en el historial. Devuelve true para las
ejecuciones nuevas, y false para una ejecución que pasó por este punto antes de
que existiera la comprobación. La respuesta es la misma en cada replay de la
ejecución. Usa un ID de cambio nuevo, como `orders.fraud-check`, para cada
cambio.

No des al nuevo nombre del campo un valor predeterminado como `0`. Un pedido
antiguo se procesaría entonces con un importe de cero, y nada avisaría de un
error.

## Probar el cambio con una ejecución registrada {#test}

Guarda una ejecución que completó la versión 1:

```bash
dw workflow:history-export "$WORKFLOW_ID" "$RUN_ID" --output-file=replay/order-1042.json
```

Esta prueba ejecuta el código nuevo contra esa grabación. No necesita un Server
ni llama a ninguna actividad.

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

Para verla fallar, quita la condición `patched()` de modo que la comprobación de
fraude se ejecute siempre. La prueba informa entonces de que el workflow pidió
`orders.check-fraud` donde la grabación tiene `orders.charge`.

| SDK | Un paso distinto | Argumentos de actividad distintos | Un resultado final distinto | Acepta una ejecución abierta |
| --- | --- | --- | --- | --- |
| Go | Sí | Sí | Sí | No |
| PHP | Sí | Sí | Lo compara tu prueba | Sí |
| Python | Sí | Sí | Lo compara tu prueba | Sí |
| Rust | Sí | Sí | Sí | Sí |
| TypeScript | Sí | Sí | Sí | Sí |

Si la prueba informa de argumentos que cambiaste a propósito, indica el nombre de
la actividad, o el de la señal que tu workflow envía a otro. Un worker en
ejecución también puede comparar los argumentos. Solo Go lo hace de forma
predeterminada, y bloquea la ejecución. Para recibir un aviso en su lugar:

| SDK | Aceptar un cambio en una prueba | Avisar en un worker en ejecución |
| --- | --- | --- |
| Go | `worker.ReplayOptions{AcceptChangedArguments: []string{"orders.charge"}}` | `worker.Config{ChangedArguments: worker.ChangedArgumentsWarn}` |
| PHP | `acceptChangedArguments: ['orders.charge']` | `changedArguments: ChangedArguments::Warn` |
| Python | `Replayer(..., accept_changed_arguments=["orders.charge"])` | `Worker(..., changed_arguments="warn")` |
| Rust | `env.accept_changed_arguments(["orders.charge"])` | `worker.changed_arguments(ChangedArguments::Warn)` |
| TypeScript | `replay(processOrder, run, { acceptChangedArguments: ['orders.charge'] })` | `new Worker({ ..., changedArguments: 'warn' })` |

El worker registra entonces el paso en el log y continúa con el resultado
registrado. Cada SDK tiene también los valores «off» y «block». Con «block», la
[ejecución se detiene](#blocked-run) hasta que el código vuelva a encajar.

Una grabación cubre solo el camino que siguió esa ejecución. Guarda una por cada
camino en el que puedan estar tus ejecuciones abiertas. Antes de volver a una
versión anterior, prueba ese código con grabaciones de la más nueva.

## Desplegar el cambio {#deploy-order}

Durante un despliegue conviven workers antiguos y nuevos, y cualquiera de ellos
puede recibir cualquier ejecución. Cambia entonces la entrada en este orden:

1. Despliega workers que lean tanto la entrada antigua como la nueva.
2. Cuando no quede ningún worker antiguo, empieza a enviar la entrada nueva.
3. Quita el código de la entrada antigua cuando ninguna ejecución abierta la
   tenga.

Un paso nuevo tiene el mismo problema: un worker antiguo no puede continuar una
ejecución que un worker nuevo ha enviado a la rama nueva. Detén los workers
antiguos antes de arrancar los nuevos, o usa un parche escalonado.

### Parches escalonados {#staged-patches}

Con un parche escalonado, ninguna ejecución toma la rama nueva hasta que tú lo
digas. El Server solo lo permite cuando todos los workers en marcha de la cola
de tareas conocen el cambio.

Antes de nada, pon `DW_WORKFLOW_TURN_ENROLLMENT=true` en todos los nodos del
Server. Solo las ejecuciones que se inicien después pueden tomar un parche
escalonado.

1. **Indica el ID de cambio en los ajustes del worker** y deja `patched()` en el
   workflow:

   | SDK | Ajuste |
   | --- | --- |
   | Go | `worker.Config{SupportedPatchIDs: []string{"orders.fraud-check"}}` |
   | PHP | `Worker::create($client, 'orders', supportedPatchIds: ['orders.fraud-check'])` |
   | Python | `Worker(client, task_queue="orders", supported_patch_ids=["orders.fraud-check"])` |
   | Rust | `Worker::new(client, "orders").supported_patch_ids(&["orders.fraud-check"])?` |
   | TypeScript | `new Worker({ taskQueue: 'orders', supportedPatchIds: ['orders.fraud-check'] })` |

2. **Registra el cambio** para la cola de tareas, con un token de operador:

   ```bash
   curl -fsS -X POST "$DURABLE_WORKFLOW_SERVER_URL/api/task-queues/orders/staged-workflow-patches" \
     -H "Authorization: Bearer $DW_OPERATOR_TOKEN" \
     -H "X-Namespace: default" \
     -H "X-Durable-Workflow-Control-Plane-Version: 2" \
     -H "Content-Type: application/json" \
     -d '{"change_id": "orders.fraud-check"}'
   ```

3. **Despliega los workers nuevos.** Un `GET` a la misma dirección muestra el
   cambio como `unready` hasta que todos los workers de workflow de la cola lo
   indiquen. Después muestra `inactive`. Todas las ejecuciones siguen tomando la
   rama antigua.
4. **Actívalo:** envía el mismo `POST` a `.../staged-workflow-patches/activate`.
   Desde ese momento, una ejecución que llega al cambio por primera vez toma la
   rama nueva. Esto no se puede deshacer.

Si vuelves a workers que no conocen el cambio, las decisiones nuevas toman otra
vez la rama antigua. Las ejecuciones que ya tienen una decisión esperan a un
worker que lo conozca, así que mantén uno en marcha hasta que terminen.

## Quitar la rama antigua {#check-version-usage}

Comprueba primero que ninguna ejecución abierta la necesita:

```bash
dw workflow:version-usage orders.process orders.fraud-check --min-version=1
```

La rama antigua se puede quitar cuando **legacy** y **unknown** son cero.
Unknown son las ejecuciones sin una respuesta registrada: pasaron por el punto
del cambio antes de que este existiera, o todavía no han llegado a él.

| Dónde | Cómo |
| --- | --- |
| Waterline | La página **Version usage**. |
| CLI | `dw workflow:version-usage <workflow-type> <change-id> --min-version=N`, con `--state`, `--limit`, `--namespace` y `--json`. |
| API del Server | `GET /api/workflow-version-usage` |
| Go | `c.WorkflowVersionUsage(ctx, client.VersionUsageOptions{WorkflowType: "orders.process", ChangeID: "orders.fraud-check", MinVersion: 1})` |
| PHP | `$client->workflowVersionUsage('orders.process', 'orders.fraud-check', 1)` |
| Python | `await client.workflow_version_usage("orders.process", "orders.fraud-check", 1)` |
| Rust | `client.workflow_version_usage(VersionUsageOptions::new("orders.process", "orders.fraud-check", 1)).await?` |
| TypeScript | No hay método en el cliente; usa la CLI o la API del Server. |

### Sustituir `patched()` {#deprecate-patch}

Borra la rama antigua y pon `deprecatePatch()` donde estaba `patched()`. Así
sigue funcionando el replay de las ejecuciones que tienen la respuesta en su
historial. Puedes quitarlo cuando ninguna de esas ejecuciones esté abierta;
hasta entonces, déjalo en su sitio.

| SDK | Llamada |
| --- | --- |
| Go | `workflow.DeprecatePatch(ctx, "orders.fraud-check")` |
| PHP | `$context->deprecatePatch('orders.fraud-check');` |
| Python | `yield ctx.deprecate_patch("orders.fraud-check")` |
| Rust | `ctx.deprecate_patch("orders.fraud-check")?;` |
| TypeScript | `await ctx.deprecatePatch('orders.fraud-check');` |

En un parche escalonado, conserva el ID de cambio en los ajustes del worker
mientras `deprecatePatch()` siga ahí.

### Un cambio con varias versiones {#get-version}

Cuando vuelves a cambiar el mismo punto, `getVersion()` recibe la versión más
antigua y la más nueva que admite tu código, y devuelve la que hay que ejecutar.
Las ejecuciones nuevas reciben la más nueva. Las que pasaron por este punto
antes del primer cambio reciben `-1`.

| SDK | Llamada |
| --- | --- |
| Go | `version, err := workflow.GetVersion(ctx, "orders.pricing", workflow.DefaultVersion, 2)` |
| PHP | `$version = $context->getVersion('orders.pricing', -1, 2);` |
| Python | `version = yield ctx.get_version("orders.pricing", -1, 2)` |
| Rust | `let version = ctx.get_version("orders.pricing", -1, 2)?;` |
| TypeScript | `const version = await ctx.getVersion('orders.pricing', DEFAULT_VERSION, 2);` |

Conserva una rama para cada versión entre las dos. Para eliminar la más antigua,
sube el mínimo después de hacer la misma comprobación, con `--min-version`
puesto en el nuevo mínimo.

## Usar un tipo de workflow nuevo {#new-type}

Cuando cambia la mayoría de los pasos, los marcadores de versión hacen que el
código sea difícil de seguir. Registra un segundo workflow, como
`orders.process.v2`, junto al primero:

1. Despliega workers que registren los dos tipos.
2. Inicia las ejecuciones nuevas con el tipo nuevo.
3. Quita el tipo antiguo cuando ninguna de sus ejecuciones esté abierta.

Un workflow que usa [continue-as-new](./continue-as-new.md) vuelve a empezar con
un historial vacío. La nueva ejecución no tiene marcadores de versión y toma las
ramas nuevas, pero su entrada viene del código antiguo. Sigue leyendo la entrada
antigua hasta que todos los workflows hayan continuado con el código nuevo.

## Cuando una ejecución no puede seguir el código nuevo {#blocked-run}

La ejecución se detiene y sigue abierta, con su historial intacto. Waterline
muestra «Replay blocked». Ahí y con `dw workflow:describe <workflow-id>` ves el lugar en el
código y cuándo será el próximo intento.

**Qué hacer:** despliega código que pueda hacer el replay de la ejecución: el
código antiguo, o el nuevo con una llamada a `patched()`. La ejecución continúa
entonces por sí sola: el Server lo intenta una y otra vez, con cinco minutos de
pausa como máximo, y más o menos en el minuto siguiente al arranque de un worker
nuevo. Para intentarlo enseguida, ejecuta `dw workflow:repair <workflow-id>`.

Una señal que llegó mientras la ejecución estaba bloqueada no se pierde. Si la
ejecución espera con un límite de tiempo, la señal cuenta siempre que haya
llegado antes de ese límite.

Una excepción en tu código de workflow es distinta, porque puede terminar la
ejecución como fallida. En Python, por ejemplo, `order["amount_cents"]` lanza
`KeyError` con un pedido antiguo. La prueba de replay también detecta esto. Para
volver a ejecutar una ejecución fallida desde su último paso correcto, consulta
[Redrive](../failures-and-recovery.md#redrive). Necesita el mismo código de
workflow, así que hazlo antes de desplegar un cambio.
