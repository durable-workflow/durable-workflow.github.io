---
sidebar_position: 15
title: Versionado
description: Cambia el código de workflow mientras hay ejecuciones abiertas, con marcadores de parche y de versión que registra el Durable Workflow Server, parches escalonados, la comprobación de uso de versiones y argumentos de workflow y de actividad compatibles, en los SDK de Go, PHP, Python, Rust y TypeScript.
tags:
  - versioning
  - determinism
  - deployments
keywords:
  - versionado de workflows
  - patched
  - getVersion
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Versionado {#versioning}

Los workflows pueden permanecer abiertos durante meses mientras su código sigue
cambiando. Un worker hace el replay de cada ejecución a partir de su historial,
así que el código nuevo debe hacer las mismas llamadas durables, en el mismo
orden, que el código que registró ese historial. De lo contrario, un cambio que
añade, elimina o reordena una actividad, un temporizador, un workflow hijo o
una espera haría fallar el replay de todas las ejecuciones que ya lo hayan
pasado.

Un marcador de versión resuelve esto. La primera vez que una ejecución llega a
un punto de cambio, registra qué rama tomó. Durante el replay, la ejecución lee
la elección registrada en lugar de volver a decidir, de modo que las ejecuciones
antiguas mantienen su camino antiguo y las nuevas toman el nuevo.

## Qué registra el Server {#what-the-server-records}

Un punto de cambio envía un comando `record_version_marker` con un `change_id`
y los valores enteros `version`, `min_supported` y `max_supported`. El Server
rechaza la finalización de la tarea de workflow si el ID de cambio está vacío o
si una versión no es un entero. En caso contrario, registra un evento
`VersionMarkerRecorded`.

Es el worker, no el Server, quien decide qué versión registrar y comprueba el
replay contra ella:

- Una ejecución que llega por primera vez a un punto de cambio registra la
  versión admitida más reciente.
- Una ejecución que registró un marcador hace el replay con esa versión.
- Una ejecución que pasó el punto de cambio antes de que existiera no tiene
  marcador. Hace el replay con la versión por defecto, `-1`, que selecciona la
  rama heredada.
- Una versión registrada fuera del rango admitido por el código hace fallar el
  replay de esa ejecución.

Usa un ID de cambio por cada cambio lógico y nunca lo reutilices para un cambio
distinto. Un marcador pertenece a su ejecución: una ejecución iniciada al
continuar como nueva ejecución empieza sin marcadores.

## Aplicar un parche a un cambio {#patched}

`patched()` es la forma habitual: registra la versión `1` para las ejecuciones
nuevas y devuelve true para ellas, y devuelve false para las ejecuciones que
pasaron el punto de cambio antes de que existiera. Cada ejemplo añade una
comprobación de fraude antes de cobrar un pedido.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID string
}

var (
	CheckFraud = dw.Activity[Order, bool]("orders.check-fraud")
	Charge     = dw.Activity[Order, string]("orders.charge")
)

func processOrder(ctx workflow.Context, order Order) (string, error) {
	if workflow.Patched(ctx, "orders.fraud-check") {
		if _, err := workflow.CallActivity(ctx, CheckFraud, order); err != nil {
			return "", err
		}
	}
	return workflow.CallActivity(ctx, Charge, order)
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class ProcessOrderWorkflow
{
    #[Workflow('orders.process')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        if ($context->patched('orders.fraud-check')) {
            $context->activity('orders.check-fraud', [$orderId]);
        }

        return $context->activity('orders.charge', [$orderId]);
    }
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="orders.process")
class ProcessOrder:
    def run(self, ctx, order_id):
        if (yield ctx.patched("orders.fraud-check")):
            yield ctx.schedule_activity("orders.check-fraud", [order_id])
        return (yield ctx.schedule_activity("orders.charge", [order_id]))
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("orders.process", |ctx, input| async move {
        let order_id = input.get(0).cloned().unwrap_or_default();
        if ctx.patched("orders.fraud-check")? {
            ctx.activity("orders.check-fraud", json!([order_id.clone()])).await?;
        }
        ctx.activity("orders.charge", json!([order_id])).await
    });
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="process-order.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const checkFraud = defineActivity<[orderId: string], boolean>('orders.check-fraud');
const charge = defineActivity<[orderId: string], string>('orders.charge');

export const processOrder = defineWorkflow('orders.process', async (ctx, orderId: string) => {
  if (await ctx.patched('orders.fraud-check')) {
    await ctx.activity(checkFraud, orderId);
  }
  return await ctx.activity(charge, orderId);
});
```

</TabItem>
</Tabs>

Una ejecución mantiene su primera decisión para un ID de cambio, de modo que las
llamadas posteriores con el mismo ID en esa ejecución devuelven la misma
respuesta.

## Versiones por rango {#get-version}

Cuando un punto de cambio pasa por varias versiones, `getVersion()` recibe la
versión más antigua y la más reciente que admite el código y devuelve la que
debe ejecutarse. Las ejecuciones nuevas registran la más reciente; las
ejecuciones sin marcador obtienen `-1`.

| SDK | Llamada |
| --- | --- |
| Go | `version, err := workflow.GetVersion(ctx, "orders.pricing", workflow.DefaultVersion, 2)` |
| PHP | `$version = $context->getVersion('orders.pricing', -1, 2);` |
| Python | `version = yield ctx.get_version("orders.pricing", -1, 2)` |
| Rust | `let version = ctx.get_version("orders.pricing", -1, 2)?;` |
| TypeScript | `const version = await ctx.getVersion('orders.pricing', DEFAULT_VERSION, 2);` |

Ramifica según el valor devuelto y conserva una rama para cada versión entre el
mínimo y el máximo. Para añadir una versión, sube el máximo y añade su rama.
Para eliminar la rama más antigua, sube el mínimo, después de que la
[comprobación de uso de versiones](#check-version-usage) muestre que ninguna
ejecución abierta la sigue necesitando. Una ejecución cuya versión registrada
quede por debajo del nuevo mínimo fallará entonces en el replay.

## Eliminar la rama heredada {#deprecate-patch}

Cuando ninguna ejecución abierta pueda tomar ya la rama heredada, elimínala y
sustituye la llamada a `patched()` por `deprecatePatch()` en la misma posición.
La llamada mantiene el marcador en su sitio para las ejecuciones que lo
registraron, y las ejecuciones nuevas lo siguen registrando, de modo que los
historiales de ambos lados de la limpieza pueden hacer el replay. Elimina la
propia llamada cuando ninguna ejecución abierta tenga ese marcador.

| SDK | Llamada |
| --- | --- |
| Go | `workflow.DeprecatePatch(ctx, "orders.fraud-check")` |
| PHP | `$context->deprecatePatch('orders.fraud-check');` |
| Python | `yield ctx.deprecate_patch("orders.fraud-check")` |
| Rust | `ctx.deprecate_patch("orders.fraud-check")?;` |
| TypeScript | `await ctx.deprecatePatch('orders.fraud-check');` |

## Cuando una ejecución no puede seguir el código nuevo {#blocked-run}

Una ejecución se detiene cuando un worker no puede hacer su replay con el código
que tiene. Conserva su historial, pero no continúa por sí sola, ni siquiera
después de volver al código anterior. Waterline muestra "Replay blocked" y el
punto del código.

1. Despliega código que pueda hacer el replay de la ejecución: el anterior, o el
   nuevo con una llamada a `patched()`.
2. Ejecuta `dw workflow:repair <workflow-id>` para cada ejecución bloqueada.
   Server 3.74.0 no puede hacerlo si la ejecución espera con un plazo. Con esa
   versión, envía su señal una segunda vez.

Hazlo antes de que venza el plazo de una espera. Cuando vence, el workflow toma
el camino de "plazo agotado", aunque la señal llegara a tiempo mientras la
ejecución estaba bloqueada.

## Parches escalonados para despliegues graduales {#staged-patches}

Durante un despliegue gradual, los workers antiguos y los nuevos sondean la
misma cola. Con una llamada simple a `patched()`, el primer worker nuevo
registra la rama nueva, y un worker antiguo que tome la siguiente tarea de la
ejecución no puede hacer su replay. Un parche escalonado cierra esa ventana: los
workers declaran los ID de cambio que pueden reproducir, las decisiones nuevas
mantienen la rama heredada hasta que un operador activa el cambio, y un worker
que no puede reproducir un parche registrado entrega la tarea a otro que sí
puede.

Los parches escalonados requieren Native Server 3.37.0 o posterior con
`DW_WORKFLOW_TURN_ENROLLMENT=true`, y workers con el protocolo 1.24. Los workers
de Go, PHP, Python, Rust y TypeScript (0.4.0 y posteriores) declaran los ID de
parche admitidos. [Parches escalonados](../polyglot/staged-patches.md) cubre el
ciclo de vida (escalonar, desplegar, activar, retirar y eliminar), la reversión
y ejemplos.

## Comprobar las ejecuciones abiertas antes de retirar una rama {#check-version-usage}

Antes de subir una versión mínima o eliminar una rama heredada de `patched()`,
encuentra las ejecuciones abiertas que aún dependen de ella. Consulta por un
tipo de workflow, un ID de cambio y la versión mínima que quieres conservar.
Para un punto de cambio de `patched()`, usa un mínimo de `1`.

Cada ejecución abierta queda en uno de tres estados:

- **legacy:** registró una versión inferior al mínimo, por lo que haría el
  replay por la rama que quieres eliminar.
- **current:** registró una versión igual o superior al mínimo.
- **unknown:** no registró ningún marcador para este ID de cambio
  (`marker_absent`), o su historial no está disponible (`history_unavailable`)
  o no es válido (`history_invalid`).

Una ejecución que empezó antes de que existiera el punto de cambio hace el
replay de la rama heredada sin registrar un marcador, así que aparece como
**unknown**, no como legacy. Una ejecución que aún no ha llegado al punto de
cambio también es unknown, y todavía puede registrar la versión heredada. Retira
una rama solo cuando **legacy y unknown sean ambos cero**, después de haber
detenido los inicios nuevos que aún podrían tomar el camino antiguo.

Los recuentos cubren todas las ejecuciones abiertas, antes de cualquier filtro
de estado o límite de página, y no incluyen las ejecuciones cerradas. La
respuesta es la misma sea cual sea el SDK que registró los marcadores. Los
resultados se paginan por ID de ejecución; reinicia la consulta después de
cambiar cualquier cosa.

| Dónde | Cómo |
| --- | --- |
| Waterline | La página **Version usage**. |
| CLI | `dw workflow:version-usage <workflow-type> <change-id> --min-version=N`, con `--state`, `--limit`, `--namespace` y `--json`. |
| API del Server | `GET /api/workflow-version-usage` en Server 3.12.0 o posterior, que anuncia `capabilities.workflow_version_usage`. |
| Go | `c.WorkflowVersionUsage(ctx, client.VersionUsageOptions{WorkflowType: "orders.process", ChangeID: "orders.fraud-check", MinVersion: 1})` |
| PHP | `$client->workflowVersionUsage('orders.process', 'orders.fraud-check', 1)` |
| Python | `await client.workflow_version_usage("orders.process", "orders.fraud-check", 1)`, desde 2.56.0 |
| Rust | `client.workflow_version_usage(VersionUsageOptions::new("orders.process", "orders.fraud-check", 1)).await?`, desde 6.8.0 |
| TypeScript | Sin método de cliente; usa la CLI o la API del Server. |

Un Server más antiguo informa de que la comprobación no está disponible; nunca
devuelve un resultado vacío. La comprobación es una observación en vivo, no una
barrera de despliegue.

## Replay antes de cambiar de compilación {#replay-before-changing-builds}

Antes de promover una compilación nueva, haz el replay de historiales
representativos, abiertos y cerrados recientemente, contra su código exacto.
Antes de una reversión, haz el replay de los historiales escritos por la
compilación más nueva contra la más antigua. Sigue la
[comprobación de replay](../testing.md#replay-before-deployment). Una cohorte
de compilaciones compatible o una huella de definición no demuestra la
compatibilidad de replay.

[Despliegue por build ID de workers](../polyglot/worker-build-id-rollout.md)
cubre las cohortes de compilaciones, la promoción, el drenaje y el paso de una
cadena de larga duración a una compilación nueva en su siguiente
[continuación como nueva ejecución](./continue-as-new.md#continue-on-a-promoted-build).

## Evolucionar los argumentos de entrada registrados {#evolving-recorded-entry-arguments}

Una ejecución conserva los argumentos registrados cuando se inició, y un
despliegue no los reescribe. Durante el replay, el worker vincula esos valores
registrados al punto de entrada actual del workflow **antes de que se ejecute
ningún código de workflow**, de modo que una rama de `patched()` dentro del
cuerpo no puede rescatar una firma incompatible.

| Cambio en la entrada | Efecto en una ejecución registrada con `[7]` |
| --- | --- |
| Añadir un argumento final opcional con un valor por defecto | El argumento antiguo sigue vinculándose; el nuevo toma su valor por defecto. |
| Añadir un argumento final obligatorio | La ejecución antigua no tiene valor para él. |
| Insertar, eliminar o reordenar argumentos iniciales | Los valores registrados pasan al parámetro equivocado. |
| Cambiar el tipo de un argumento, por ejemplo de entero a cadena | El entero registrado no se convierte en cadena. |
| En Rust, añadir un campo obligatorio al tipo de entrada | La entrada registrada no se decodifica. Añade en su lugar un campo opcional o uno con un valor por defecto de Serde. |

Prefiere un argumento final opcional y aditivo, o un tipo de workflow nuevo para
un contrato de entrada distinto. Prueba las entradas almacenadas de ejecuciones
reales contra la nueva definición, incluido un replay en frío tras una espera
durable.

[Cambiar la entrada de un workflow de forma segura](./changing-workflow-input.md) incluye un
ejemplo completo con una prueba de replay para cada SDK.

### Protección de entrada de los SDK de servicio {#service-sdk-entry-safeguard}

Los SDK de PHP, Python y Rust comprueban los argumentos de entrada registrados
antes de que se ejecute el código de workflow. Una entrada incompatible hace
fallar la **tarea de workflow** con
`failure_reason: workflow_entry_arguments_mismatch`; el worker no envía
`fail_workflow`, así que la **ejecución** sigue abierta con su entrada, su
historial, su fijación de compilación y sus plazos sin cambios. PHP comprueba
los argumentos posicionales obligatorios y sus tipos declarados. Python
comprueba la aridad y los valores por defecto; las anotaciones no se aplican.
Los adaptadores tipados de Rust comprueban que la entrada se decodifique. Los
SDK de Go y TypeScript no informan de este motivo.

Inspecciona `latest_workflow_task_failure.reason` en la respuesta de depuración
de la ejecución, restaura código que acepte la entrada original y después sigue
[Rechazo de entrada del servicio y recuperación](../failures-and-recovery.md#service-entry-recovery).
No sustituyas la entrada, no alteres el historial ni reinicies un plazo. El
código de aplicación que se vincula correctamente y después lanza una excepción
sigue haciendo fallar la ejecución como de costumbre. El enrutamiento seguro de
los workers de reemplazo también usa la
[capacidad de validación de entrada del worker](../polyglot/worker-compatibility-routing.md#definition-fingerprint-evolution).

## Evolucionar argumentos y resultados de actividades {#evolving-activity-arguments-and-results}

Una actividad tiene dos contratos almacenados: los argumentos registrados cuando
se programó y el resultado registrado cuando se completó. Un despliegue no migra
ninguno de los dos. Un intento o reintento pendiente recibe los argumentos
originales y se ejecuta en el worker que lo reclame, posiblemente uno con la
compilación antigua. Durante el replay, el código de workflow recibe el
resultado registrado sin volver a ejecutar la actividad. Que coincidan el tipo y
la posición de la actividad no es una comprobación de esquema, así que un cambio
en la forma del payload puede hacer fallar el código de aplicación sin un error
de replay.

### Añadir entradas opcionales {#additive-activity-input}

Conserva los argumentos posicionales existentes y su significado, y añade la
entrada nueva como un argumento final opcional con un valor por defecto (PHP,
Python, TypeScript) o como un campo opcional de la estructura de entrada (Go,
Rust). Un valor por defecto rellena un valor ausente; no convierte un valor
registrado incompatible ni repara un argumento reordenado. Mantén la actividad
idempotente: un reintento puede ejecutarse después del despliegue.

### Leer resultados anteriores con un valor de reserva {#additive-activity-result}

Cuando un resultado nuevo añade un campo, el código de workflow debe seguir
aceptando resultados registrados anteriores que no lo tengan. Lee el campo con
un valor de reserva que conserve el significado de negocio antiguo, como una
moneda por defecto, y mantén ese valor de reserva para todo historial que aún
pueda reproducirse, incluidas las consultas. Despliega lectores compatibles
antes que los escritores que emiten la forma nueva.

### Usar un tipo nuevo para un contrato diferente {#incompatible-activity-contract}

Para un campo renombrado, una representación distinta o un significado
cambiado, mantén registrado el tipo de actividad antiguo y añade uno nuevo. Pon
el cambio detrás de `patched()` en la llamada de programación, de modo que los
historiales antiguos conserven su actividad antigua y las ejecuciones nuevas
programen el tipo nuevo. Una rama dentro de la actividad no puede corregir
argumentos que fallan antes de que se ejecute su cuerpo, y un marcador no
reescribe los resultados que ya están en el historial.

Prueba ambos límites de despliegue con los paquetes reales: programa con el
código antiguo y ejecuta la actividad con el código nuevo; después, completa con
el código de actividad antiguo y haz el replay con el código de workflow nuevo.
Revisa también la
[receta de evolución del payload de una señal](./signals.md#evolve-a-signal-payload).

Si ejecutas workflows con la biblioteca Laravel integrada, consulta
[Llevar una aplicación Laravel al modo servicio](/docs/laravel-adoption/).
