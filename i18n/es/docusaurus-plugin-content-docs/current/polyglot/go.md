---
sidebar_position: 6
title: SDK de Go
description: Usa el SDK de Go para Durable Workflow, su API tipada de workflows, actividades, señales, consultas y actualizaciones, y lo que admite hoy.
tags:
  - Go
  - SDK
  - workers
  - polyglot
keywords:
  - SDK de Go
  - Durable Workflow Go
  - go.durable-workflow.com/sdk
  - worker Go
  - cliente de workflows en Go
---

# SDK de Go {#go-sdk}

El SDK de Go `%%artifact.goModuleVersion%%` es la versión estable actual
([notas de la versión](%%artifact.goReleaseUrl%%)). ¿Actualizas desde v0?
[Actualizar a v1](https://github.com/durable-workflow/sdk-go/blob/v1.0.0/docs/upgrading-to-v1.md)
enumera los cambios desde v0.33.

El SDK de Go permite escribir workflows, actividades y workers en Go con el
mismo modelo de ejecución duradera y el mismo protocolo público que los demás
SDK. El código de workflow es Go sin más: una struct de entrada, un resultado,
un `workflow.Context` y errores que se devuelven a quien llama. El SDK reproduce
cada tarea de workflow a partir del historial, la contrasta con los comandos
registrados e informa de cualquier divergencia como un fallo tipado.

- Ruta del módulo: `go.durable-workflow.com/sdk`
- Sitio de documentación: [go.durable-workflow.com](https://go.durable-workflow.com/)
- Código fuente: [durable-workflow/sdk-go](https://github.com/durable-workflow/sdk-go)
- Versiones de Go: las dos versiones principales más recientes, Go 1.26 y Go 1.27
- Runtime: un Server nativo autohospedado, o `dw server:start-dev`, que
  anuncie el protocolo de workers `1.20`

Usa el [índice de capacidades](/docs/capabilities/) para comparar los
SDK. Esta página solo cubre lo que el SDK de Go admite hoy.

## Paquetes {#packages}

| Ruta de importación | Contenido |
| --- | --- |
| `go.durable-workflow.com/sdk` | Referencias tipadas (`Workflow`, `Activity`, `Signal`, `Query`, `Update`), `Unit`, los errores portables (`ApplicationError`, `ActivityError`, `ChildWorkflowError`) y las cadenas tipadas `RunStatus`, `ClosedReason` y `TimeoutKind`. El nombre del paquete es `durableworkflow`; los ejemplos lo importan como `dw`. |
| `go.durable-workflow.com/sdk/workflow` | Operaciones de workflow seguras para la reproducción, futures, grupos paralelos, selección y `workflow.Context`. |
| `go.durable-workflow.com/sdk/worker` | El registro, el `Worker` gestionado, las utilidades para actividades, el reproductor sin conexión y el ejecutor de pruebas en proceso. |
| `go.durable-workflow.com/sdk/worker/interop` | Adaptadores experimentales que reproducen historiales registrados por otro SDK. |
| `go.durable-workflow.com/sdk/client` | Inicio y selección de ejecuciones, su descripción y la lectura de su historial, el envío de señales, consultas, actualizaciones, cancelaciones y terminaciones, la lectura y escritura de flujos de salida de workflows, el descubrimiento de Server y la administración de programaciones y espacios de nombres. El cliente nunca importa código de worker. |
| `go.durable-workflow.com/sdk/payload` | `Codec` y la interfaz `Protector` para la protección de cargas útiles. |
| `go.durable-workflow.com/sdk/avro` | El códec Avro `Value` compartido y su correspondencia con valores de Go. |
| `go.durable-workflow.com/sdk/metrics` | La interfaz `Recorder`, `NoopRecorder` y los nombres de métricas compartidos. |
| `go.durable-workflow.com/sdk/tracecontext` | Adjuntar un trace parent W3C a una solicitud del cliente. |

El módulo principal solo depende de la biblioteca estándar de Go. Estos módulos
independientes tienen sus propias versiones:

| Módulo | Última versión | Contenido |
| --- | --- | --- |
| `go.durable-workflow.com/sdk/workflowtest` | `v1.19.16` | Inicia un servidor de desarrollo aislado para las pruebas. |
| `go.durable-workflow.com/sdk/payloadcrypto` | `v0.3.0` | Un llavero XChaCha20-Poly1305 para `payload.Codec`. |
| `go.durable-workflow.com/sdk/otel` | `v0.4.0` | Adapta un medidor de OpenTelemetry a `metrics.Recorder` y crea spans de tareas e intentos. |
| `go.durable-workflow.com/sdk/analyzer` | `v0.2.0` | El analizador de vet `workflowcheck` para código de workflow no seguro para la reproducción. |
| `go.durable-workflow.com/sdk/integrations/laravel` | `v0.13.0` | La [integración con Laravel Go](#laravel-go). |

Las cargas útiles usan el formato Avro `Value` compartido, así que un worker de
Go intercambia entradas y resultados con workers de PHP, Python, Rust y TypeScript. Las
structs se codifican como mapas cuyas claves son sus etiquetas de struct
`json`, con las mismas reglas de campos que `encoding/json`. `avro.Marshal`,
`avro.Unmarshal` y `avro.ValueOf` exponen la misma correspondencia.

Desde v1.16.0, el decodificador binario de Avro aplica los límites que comparten
todos los SDK de Durable Workflow. Una carga útil decodifica como máximo
1.048.576 valores, contando una vez cada valor y cada clave de mapa; si los
supera, se rechaza con `avro_value_limit_exceeded`. Un bloque de array o de mapa
que declara más elementos que los bytes que quedan en el frame se rechaza con
`avro_block_count_exceeds_input` antes de reservar memoria, y el anidamiento
sigue limitado a 1.024 niveles. `avro.DecodeOptions{MaxValues, MaxDepth}` fija
los límites para una decodificación, y `payload.Codec.DecodeOptions` los fija
para un cliente, un worker o una reproducción sin conexión. `MaxDepth` solo
puede reducir el límite de anidamiento, y un límite más bajo también rechaza
cargas útiles ya registradas en historiales.

## Instalación {#install}

Instala la versión publicada desde tu módulo de Go:

```sh
%%artifact.goGetCommand%%
```

## Ejecutar el primer workflow {#run-from-source}

¿Es tu primera vez con Durable Workflow? Haz antes el
[Inicio rápido](/docs/quickstart/#choose-one-language): inicia un Server y ejecuta
un programa Go completo en unos minutos. Después,
[Tu segundo workflow](/docs/second-workflow/) añade reintentos, una señal, un
reinicio del worker y un cambio de código.

Un worker de Go necesita un `WorkerID`. Da a cada proceso el suyo y consérvalo
cuando el proceso se reinicie. No es posible ejecutar dos procesos a la vez con el
mismo ID.

## Nombrar workflows y actividades {#typed-references}

Cada workflow, actividad, señal, consulta y actualización tiene un nombre de
protocolo explícito, vinculado a sus tipos de Go mediante una referencia
tipada. Los nombres nunca se derivan de los símbolos de las funciones de Go, de
modo que renombrar una función no cambia el historial. Un workflow o una
actividad escritos con otro SDK se invocan con el mismo nombre.

El SDK recorta los nombres según las reglas del Server antes de enviarlos.

```go
package orders

import dw "go.durable-workflow.com/sdk"

type OrderInput struct {
	OrderID string
}

type ChargeInput struct {
	OrderID string
}

type Approval struct {
	Approved bool
}

var (
	ProcessOrder = dw.Workflow[OrderInput, string]("orders.process")
	ChargeCard   = dw.Activity[ChargeInput, string]("orders.charge")
	Approve      = dw.Signal[Approval]("orders.approve")
	Status       = dw.Query[dw.Unit, string]("orders.status")
	SetNote      = dw.Update[Note, string]("orders.set-note")
)

type Note struct {
	Text string
}
```

Cada entrada es una única struct. Usa `dw.Unit` cuando una operación no recibe
entrada o no devuelve resultado.

## Workflows {#workflows}

Un workflow es una función que recibe un `workflow.Context` y la struct de
entrada. Las operaciones duraderas son funciones del paquete `workflow`:

| Operación | Comportamiento |
| --- | --- |
| `workflow.CallActivity(ctx, ref, input)` | Programa una actividad remota y espera su resultado tipado. |
| `workflow.CallActivityWithOptions(ctx, ref, input, options)` | Define la cola, los tiempos límite, la política de reintentos y la política de cancelación de la actividad para esta llamada. |
| `workflow.CallChildWorkflow(ctx, ref, input)` | Inicia un workflow hijo en la cola del padre y espera su resultado tipado. |
| `workflow.CallChildWorkflowWithOptions(ctx, ref, input, options)` | Inicia un workflow hijo con un ID de workflow, una cola de tareas, una política de reintentos, timeouts y políticas de cancelación y de cierre del padre. Consulta [Opciones de workflows hijos](#child-options) y [Cancelación](#cancellation). |
| `workflow.CallServiceOperation(ctx, ref, input, options)` | Llama a una operación de servicio, normalmente de otro espacio de nombres, y espera su resultado tipado. Consulta [Operaciones de servicio](#service-operations). |
| `workflow.Sleep(ctx, duration)` | Espera en un temporizador duradero. La duración es un número entero positivo de segundos. |
| `workflow.AwaitSignal(ctx, ref)` | Espera la siguiente entrada de una señal. |
| `workflow.AwaitCondition(ctx, options, predicate)` | Espera hasta que un predicado sobre el estado del workflow sea verdadero, con un tiempo de espera opcional. |
| `workflow.SideEffect(ctx, callback)` | Registra una vez un valor no determinista y lo reutiliza en la reproducción. |
| `workflow.RandomInt64(ctx)`, `workflow.RandomUUID(ctx)` | Registra como efecto secundario un `int64` aleatorio o un UUID de versión 4 en minúsculas. |
| `workflow.Patched(ctx, changeID)` | Reproduce una decisión de parche registrada. La activación gradual requiere un servidor nativo que negocie el protocolo 1.24. |
| `workflow.DeprecatePatch(ctx, changeID)` | Conserva el marcador de versión en un punto de parche después de eliminar la rama heredada. |
| `workflow.GetVersion(ctx, changeID, minSupported, maxSupported)` | Devuelve la versión de un punto de cambio: `maxSupported` la primera vez que una ejecución llega a él, la versión registrada durante el replay, y `workflow.DefaultVersion` para una ejecución que lo pasó antes de que existiera el marcador. Consulta [Versiones por rango](../features/versioning.md#get-version). |
| `workflow.ContinueAsNew(ctx, input)` | Cierra la ejecución e inicia una ejecución nueva del mismo workflow en la misma cola. |
| `workflow.ContinueAsNewWithOptions(ctx, options, input)` | Continúa como otro tipo de workflow, en otra cola de tareas o en la compilación promovida de la cola. Consulta [Continuar como nueva ejecución](../features/continue-as-new.md). |
| `workflow.GetHistoryBudget(ctx)` | Registra como efecto secundario el presupuesto de historial del Server para la ejecución, de modo que un bucle pueda continuar como nueva ejecución cuando el Server lo recomiende. Consulta [Presupuesto de historial](../features/continue-as-new.md#history-budget). |
| `workflow.UpsertMemo(ctx, entries)`, `workflow.UpsertSearchAttributes(ctx, updates...)` | Fusionan entradas en el memo o en los atributos de búsqueda de la ejecución. Consulta [Memo y atributos de búsqueda](#memo-and-search-attributes). |
| `workflow.ReceiveMessages(ctx, ref, maxItems)`, `workflow.ReceiveMessage(ctx, ref)` | Esperan los siguientes mensajes de un flujo de mensajes entrante. Consulta [Flujos de mensajes](#message-streams). |
| `workflow.Parallel`, `workflow.All`, `workflow.Select` | Ejecutan juntas un grupo de esperas duraderas. Consulta [Grupos paralelos y futures](#parallel-groups) y [Selección de la primera finalización](#selection). |
| `workflow.AppendStream`, `workflow.CloseStream`, `workflow.FailStream` | Emiten a los flujos de salida con nombre de la ejecución. Consulta [Flujos de salida de workflows](#workflow-streams). |
| `ctx.Now()` | Devuelve la hora reproducida del workflow. |
| `ctx.Logger()` | Devuelve el `*slog.Logger` del worker con la identidad de la ejecución y de la tarea. Descarta los registros mientras se reproduce el historial. |
| `ctx.WorkflowID()` | Devuelve el ID de la instancia de workflow. Todas las ejecuciones de la instancia, incluida cada sucesora de continue-as-new, tienen el mismo ID de workflow. |
| `ctx.RunID()` | Devuelve el ID de la ejecución en curso. Una sucesora de continue-as-new recibe un ID de ejecución nuevo. |
| `workflow.WithValue(ctx, key, value)` | Adjunta un valor con ámbito de workflow que los manejadores de señales, actualizaciones y consultas pueden leer. |
| `ctx.ReadOnly()` | Devuelve un `workflow.ReadOnlyContext` con el mismo reloj, los mismos valores, el mismo ID de workflow y el mismo ID de ejecución. |

`ctx.WorkflowID()` y `ctx.RunID()` provienen de la tarea del Server para la
ejecución, por lo que cada reproducción de la ejecución ve los mismos valores.
Los manejadores de consultas y actualizaciones los leen con los mismos métodos
en `workflow.ReadOnlyContext`. Ambos están vacíos fuera de la ejecución de un
workflow, por ejemplo en un contexto creado por una prueba unitaria.

```go
package orders

import (
	"time"

	"go.durable-workflow.com/sdk/workflow"
)

func processOrder(ctx workflow.Context, input OrderInput) (string, error) {
	approval, err := workflow.AwaitSignal(ctx, Approve)
	if err != nil {
		return "", err
	}
	if !approval.Approved {
		return "rejected", nil
	}
	if err := workflow.Sleep(ctx, 30*time.Second); err != nil {
		return "", err
	}
	return workflow.CallActivityWithOptions(ctx, ChargeCard, ChargeInput{OrderID: input.OrderID},
		workflow.ActivityOptions{
			StartToCloseTimeout: 30 * time.Second,
			RetryPolicy: &workflow.ActivityRetryPolicy{
				MaxAttempts: 5,
				Backoff:     []time.Duration{2 * time.Second},
			},
		})
}
```

Da a cada actividad un límite de tiempo y una política de reintentos, como en el
ejemplo. Sin política se intenta una sola vez, y un único fallo o la pérdida de un
worker termina el workflow. Consulta
[Opciones de actividad](../defining-workflows/activities.md#options).

Devuelve de inmediato el error de cada operación duradera. El SDK lo usa para
suspender el workflow en esa operación y reanudarlo en la siguiente tarea.

El código de workflow debe ser determinista. Lee la hora con `ctx.Now()`, genera
valores aleatorios con `workflow.RandomInt64`, `workflow.RandomUUID` o
`workflow.SideEffect` y realiza la E/S en actividades. La reproducción devuelve
el valor registrado, pero una tarea de workflow que se reintenta antes de
confirmarse puede generar uno nuevo. No inicies goroutines, no uses canales ni
`select` entre operaciones duraderas y no leas el reloj del sistema. El worker
es dueño de las goroutines de cada tarea de workflow y reproduce la tarea en
frío a partir del historial. El [analizador `workflowcheck`](#workflowcheck)
detecta las infracciones habituales.

`AwaitCondition` recibe una `Key` estable, una `Revision` que cambia cuando
cambia el comportamiento de reproducción del predicado y un `Timeout` opcional
en segundos enteros. Devuelve `false` cuando el tiempo de espera vence antes de
que el predicado sea verdadero. Los manejadores de señales registrados con
`worker.RegisterSignal` se ejecutan antes de cada nueva evaluación:

```go
type approvedKey struct{}

func waitForApproval(ctx workflow.Context, _ dw.Unit) (bool, error) {
	approved := false
	ctx = workflow.WithValue(ctx, approvedKey{}, &approved)
	return workflow.AwaitCondition(ctx, workflow.ConditionOptions{
		Key: "orders.approved", Revision: "r1", Timeout: time.Hour,
	}, func() bool { return approved })
}

func applyApproval(ctx workflow.Context, input Approval) error {
	*ctx.Value(approvedKey{}).(*bool) = input.Approved
	return nil
}
```

### Opciones de workflows hijos {#child-options}

`workflow.ChildWorkflowOptions` fija el ID de workflow, la cola de tareas, los
reintentos y los timeouts del hijo, además de sus políticas de cancelación y de
cierre del padre:

```go
receipt, err := workflow.CallChildWorkflowWithOptions(ctx, ChargeOrder, order,
	workflow.ChildWorkflowOptions{
		WorkflowID:       "charge-" + order.ID,
		TaskQueue:        "payments",
		RetryPolicy:      &workflow.ChildWorkflowRetryPolicy{MaxAttempts: 3, Backoff: []time.Duration{10 * time.Second}},
		ExecutionTimeout: time.Hour,
		RunTimeout:       10 * time.Minute,
		TimeoutCleanup:   time.Minute,
	})
```

- `WorkflowID` sustituye al ID asignado por el Server. Necesita un Server que
  anuncie `child_workflow_explicit_id`; de lo contrario, la tarea de workflow
  falla con `child_workflow_explicit_id_unavailable` antes de enviar nada. Un
  ID que ya tiene otro workflow del namespace, abierto o cerrado, hace que el
  Server rechace la finalización con `child_workflow_id_unavailable`, y la
  tarea reintentada se encuentra con el mismo conflicto, así que usa IDs únicos
  para cada llamada.
- `TaskQueue` ejecuta el hijo en otra cola. Si está vacío, se usa la cola del
  padre.
- `RetryPolicy` inicia una nueva ejecución del hijo después de una ejecución
  fallida, hasta `MaxAttempts` ejecuciones, y espera las duraciones de `Backoff`
  entre ejecuciones. El padre solo ve el resultado de la última ejecución.
- `ExecutionTimeout` limita el hijo a lo largo de los reintentos y de las
  ejecuciones de continue-as-new, y `RunTimeout` limita cada ejecución. Un hijo
  que supera su timeout hace fallar la llamada del padre con un
  `*dw.ChildWorkflowError`.
- `TimeoutCleanup` reserva tiempo de limpieza antes del timeout definitivo del
  hijo, igual que `client.StartOptions.TimeoutCleanup` en un inicio. Necesita un
  timeout y un Server que anuncie `timeout_cleanup`; de lo contrario, la tarea
  de workflow falla con `timeout_cleanup_unavailable`.

Las opciones también se aplican a `workflow.PrepareChildWorkflowWithOptions` y,
por tanto, a los hijos de `workflow.Parallel`, `workflow.All` y
`workflow.Select`. Consulta
[Workflows hijos](../features/child-workflows.md#child-options).

### Memo y atributos de búsqueda {#memo-and-search-attributes}

El código de workflow cambia el memo de su ejecución con `workflow.UpsertMemo`
y sus atributos de búsqueda con `workflow.UpsertSearchAttributes`:

```go
if err := workflow.UpsertMemo(ctx, map[string]any{"stage": "shipped", "draft": nil}); err != nil {
	return "", err
}
if err := workflow.UpsertSearchAttributes(ctx,
	workflow.SearchAttributeKeyword("Stage", "shipped"),
	workflow.SearchAttributeDatetime("ShippedAt", ctx.Now()),
	workflow.RemoveSearchAttribute("Attempts"),
); err != nil {
	return "", err
}
```

Cada upsert se fusiona con lo que la ejecución ya tiene. Un valor `nil` del memo
y `workflow.RemoveSearchAttribute` eliminan una clave. Cada atributo de búsqueda
indica su tipo con su constructor: `SearchAttributeString`,
`SearchAttributeKeyword`, `SearchAttributeKeywordList`, `SearchAttributeInt`,
`SearchAttributeFloat`, `SearchAttributeBool` o `SearchAttributeDatetime`. Un
upsert no espera: se une a la finalización de la tarea de workflow y se
registra como `MemoUpserted` o `SearchAttributesUpserted`. El replay compara
cada upsert con el registrado y falla con `memo_update_mismatch`,
`search_attribute_value_mismatch` o `search_attribute_type_mismatch` cuando
difieren. El worker registra `memo_upserts` y `typed_search_attributes` donde
el Server los anuncia (Native 3.71.0); sin ellos, un upsert hace fallar la
tarea de workflow. Las versiones anteriores a v1.20.0 no pueden hacer replay
de un historial con estos eventos. Consulta [Memo](../features/memo.md) y
[Atributos de búsqueda](../features/search-attributes.md).

## Grupos paralelos y futures {#parallel-groups}

`workflow.Parallel` ejecuta las ramas en el orden en que están escritas hasta
sus esperas duraderas, espera a que se completen todas las esperas y después
reanuda las ramas y devuelve sus resultados en el mismo orden. Usa el contexto
de rama que se pasa a cada callback.

```go
results, err := workflow.Parallel(ctx,
	func(ctx workflow.Context) (string, error) {
		return workflow.CallActivity(ctx, ChargeCard, ChargeInput{OrderID: "1042"})
	},
	func(ctx workflow.Context) (string, error) {
		return workflow.CallActivity(ctx, ChargeCard, ChargeInput{OrderID: "1043"})
	},
)
```

Cada rama puede llamar a una actividad, llamar a un workflow hijo, dormir una
vez, esperar una condición, llamar una vez a `workflow.Parallel` para anidar un
grupo o regresar de inmediato. Un grupo puede mezclar actividades, workflows
hijos y temporizadores, pero las esperas de condición no pueden compartir grupo
con ellos. Las esperas de un grupo anidado se unen al grupo que lo contiene, y
sus resultados regresan a la rama que lo llamó. Los reintentos de actividades
permanecen dentro del grupo. El primer fallo definitivo registrado de una
actividad o de un hijo, un `*dw.ActivityError` o un `*dw.ChildWorkflowError`,
se devuelve de inmediato sin reanudar las demás ramas, salvo que el grupo
indique otra [política de fallos](#parallel-failure-policies).

Un `*workflow.Future[T]` es una operación duradera preparada en la ejecución
actual del workflow:

- `workflow.PrepareActivity(ref, input)` y
  `workflow.PrepareActivityWithOptions(ref, input, options)` capturan una
  llamada a una actividad.
- `workflow.PrepareChildWorkflow(ref, input)` y
  `workflow.PrepareChildWorkflowWithOptions(ref, input, options)` capturan una
  llamada a un workflow hijo. El primer `Get`, `All` o `Select` inicia el hijo.
- `workflow.PrepareTimer(duration)` prepara un temporizador duradero con las
  mismas reglas que `Sleep`.
- `workflow.PrepareSignal(ref)` prepara una espera de la siguiente entrada de
  una señal, para `Select`. Su `Get` espera igual que `AwaitSignal`.
- `future.Get(ctx)` inicia la operación y espera a que termine. Las llamadas
  posteriores devuelven el mismo resultado o fallo.
- `workflow.All(ctx, futures...)` inicia los futures pendientes como un solo
  grupo y devuelve sus resultados en el orden de entrada. Los futures pueden
  mezclar actividades, workflows hijos y temporizadores, con las mismas reglas
  que `workflow.Parallel`. Un fallo definitivo termina el grupo y se conserva
  en cada future.

```go
first, err := workflow.PrepareActivity(ChargeCard, ChargeInput{OrderID: "1042"})
if err != nil {
	return "", err
}
second, err := workflow.PrepareActivity(ChargeCard, ChargeInput{OrderID: "1043"})
if err != nil {
	return "", err
}
charges, err := workflow.All(ctx, first, second)
```

Desde la versión 1.11.0, los grupos pueden contener workflows hijos, mezclar
actividades, workflows hijos y temporizadores, y anidarse. Un hijo agrupado no
admite una política de cancelación explícita. Desde la versión 1.6.0, un
workflow con [manejadores de actualizaciones](#updates) puede usar grupos de
actividades, workflows hijos o temporizadores; una actualización se ejecuta en
el grupo, antes de que se reanuden las ramas. Un grupo de esperas de condición
sigue sin poder usarse en un workflow que tiene manejadores de actualizaciones.
Cuando un grupo de actividades o temporizadores recibe una
[cancelación cooperativa](#cancellation), devuelve el
`*workflow.CancellationError`. Un grupo de esperas de condición, o un grupo que
contiene un workflow hijo, no puede recibir cancelación.

### Políticas de fallos {#parallel-failure-policies}

`workflow.ParallelWithOptions` y `workflow.AllWithOptions` aceptan un
`workflow.ParallelOptions` con una `FailurePolicy`, y `workflow.ParallelSettled`
y `workflow.AllSettled` esperan a todos los miembros:

```go
_, err := workflow.ParallelWithOptions(ctx,
	workflow.ParallelOptions{FailurePolicy: workflow.ParallelCancelRemaining},
	reserveStock, chargeCard, holdTimer)

outcomes, err := workflow.ParallelSettled(ctx, quoteUPS, quoteDHL, quoteFedEx)
for _, outcome := range outcomes {
	if outcome.Err == nil {
		best = min(best, outcome.Value)
	}
}
```

| Política | Cuando falla un miembro |
| --- | --- |
| Ninguna, o `workflow.ParallelPropagate` | El grupo devuelve de inmediato el primer fallo registrado. Los demás miembros siguen en ejecución. |
| `workflow.ParallelCancelRemaining` | El Server cancela las actividades y los temporizadores abiertos del grupo, y después el grupo devuelve el primer fallo. Los hijos agrupados no aceptan política de cancelación, así que siguen en ejecución. |
| `workflow.ParallelSettle` | El grupo espera hasta que cada miembro tenga un resultado, y devuelve el resultado o el error de cada miembro como un `workflow.ParallelOutcome`. |

Una política explícita se registra con el grupo y el replay la comprueba, de
modo que `ParallelPropagate` se registra y un grupo sin política no. El worker
registra cada política que el Server anuncia en `parallel_group_policies`; una
política que el worker no registró hace fallar la tarea de workflow con
`parallel_group_policy_unavailable` antes de enviar nada. Una llamada anidada a
`workflow.Parallel` toma la política del grupo más externo y no puede indicar
la suya, y los grupos de esperas de condición no aceptan ninguna. Consulta
[Elegir una política de fallos](../features/concurrency.md#failure-policy).

## Selección de la primera finalización {#selection}

`workflow.Select(ctx, futures...)` inicia sus futures a la vez y devuelve un
`workflow.Selection` en cuanto el Server registra el primero que termina. Un
reintento de actividad mantiene abierta la selección, y la reproducción usa el
ganador registrado.

```go
charge, err := workflow.PrepareActivity(ChargeCard, ChargeInput{OrderID: input.OrderID})
if err != nil {
	return "", err
}
deadline := workflow.PrepareTimer(30 * time.Second)
selection, err := workflow.Select(ctx, charge, deadline)
if err != nil {
	return "", err
}
if selection.Index() == 1 { // the timer won
	if err := selection.CancelLosers(); err != nil {
		return "", err
	}
	return "timed out", nil
}
return charge.Get(ctx)
```

`Index()` es la posición del ganador en la llamada. Lee el resultado o el fallo
del ganador con su propio `Get`. `Get` sobre un future perdedor devuelve
`workflow.ErrSelectionLost`, marcado como `Experimental:` porque una versión
posterior podría hacer que espere el desenlace del perdedor. `CancelLosers()`
cancela los perdedores que siguen abiertos; un perdedor que ya se resolvió
conserva su desenlace. `Select` recibe valores `workflow.Awaitable`, que solo
implementa `*workflow.Future`, de modo que una llamada puede mezclar tipos de
resultado.

`Select` recibe dos futures, en cualquier orden, de estos pares:

- una actividad y un temporizador, que requiere Native Server 3.49.0 o
  posterior (`activity_timer_selection`);
- un workflow hijo y una señal, desde la versión 1.11.0;
- dos señales con nombres distintos, desde la versión 1.11.0;
- un workflow hijo o un grupo de hijos y una condición, desde la versión 1.12.0;
- un grupo de hijos y una señal, desde la versión 1.12.0;
- un workflow hijo o un grupo de hijos y un temporizador, y un temporizador y
  una condición, desde la versión 1.17.0. Estos requieren Native Server 3.67.0
  o posterior, que los lista en `selection_member_pairs`. Con un Server
  anterior, `Select` sobre uno de ellos devuelve un error antes de que se
  inicie nada.

`workflow.PrepareCondition(options, predicate)` devuelve un future de
condición. Su `Get` funciona como `AwaitCondition`: true cuando se cumple el
predicado, false cuando el tiempo de espera vence antes. En una selección, una
señal que deja el predicado en false reabre la misma espera con el resto de su
tiempo de espera, y un predicado que ya es true gana de inmediato.
`workflow.PrepareChildGroup(futures...)` agrupa futures de workflows hijos en
un solo miembro. Gana cuando se completa su último hijo, o en el primer fallo
de un hijo, y su `Get` devuelve los resultados en orden.

```go
approval, err := workflow.PrepareCondition(workflow.ConditionOptions{Timeout: time.Hour}, func() bool { return state.approved })
if err != nil {
	return "", err
}
first, err := workflow.PrepareChildWorkflow(Review, ReviewInput{Reviewer: "a"})
if err != nil {
	return "", err
}
second, err := workflow.PrepareChildWorkflow(Review, ReviewInput{Reviewer: "b"})
if err != nil {
	return "", err
}
reviews, err := workflow.PrepareChildGroup(first, second)
if err != nil {
	return "", err
}
selection, err := workflow.Select(ctx, approval, reviews)
```

Las demás combinaciones devuelven un error antes de que se inicie nada. Un
hijo perdedor, o los hijos de un grupo perdedor, siguen ejecutándose bajo su
política de cierre del padre. Una espera de señal perdedora sigue abierta: el
siguiente `AwaitSignal` de ese nombre recibe la siguiente entrada de la señal.
Una condición perdedora no se vuelve a evaluar. Un temporizador que pierde
frente a un hijo, un grupo o una condición sigue ejecutándose hasta que
`CancelLosers` lo cancela. `CancelLosers` solo cancela actividades y
temporizadores perdedores, y devuelve un error cuando el perdedor es un hijo,
un grupo, una señal o una condición. Desde la versión 1.6.0, el
workflow puede tener manejadores de actualizaciones, salvo en una selección con
un miembro de condición. Una selección de actividad y temporizador que está
esperando cuando la ejecución recibe una [cancelación cooperativa](#cancellation)
devuelve el `*workflow.CancellationError`. Una selección con un miembro hijo,
grupo, señal o condición no puede recibir cancelación.

## Actividades {#activities}

Desde Native Server 3.35.0, las actividades remotas recién programadas sin plazo de inicio a fin, de programación a fin ni de heartbeat tienen un plazo predeterminado de una hora por intento. Consulta la [configuración del namespace y las reglas de plazos](../defining-workflows/activities.md#options). Sin una política de reintentos, una actividad tiene [un solo intento](../defining-workflows/activities.md#options).

Una actividad es una función de Go normal que recibe un `context.Context` y una
struct de entrada. Puede realizar E/S, llamar a otros servicios y bloquearse.

```go
func chargeCard(ctx context.Context, input ChargeInput) (string, error) {
	worker.ActivityLogger(ctx).Info("charging card", "order", input.OrderID)
	if err := worker.RecordActivityHeartbeat(ctx, worker.ActivityProgress{Message: "authorizing"}); err != nil {
		return "", err
	}
	return "charge-" + input.OrderID, nil
}
```

- **Latidos.** `worker.RecordActivityHeartbeat` informa del progreso y renueva
  la lease de la tarea cuando el Server anuncia la renovación de leases. El
  plazo de ejecución del intento no cambia. Devuelve
  `worker.ErrActivityHeartbeatUnavailable` cuando el contexto no tiene un
  emisor de latidos, por ejemplo fuera de una callback de actividad, y
  `worker.ErrActivityHeartbeatTooLarge` cuando el progreso supera el límite de
  carga útil anunciado.
- **Reanudar desde el último heartbeat.** `worker.LastActivityHeartbeat(ctx)`
  devuelve un `*worker.ActivityHeartbeatCheckpoint` con los `Details` y el
  `RecordedAt` del último heartbeat con detalles que registró un intento
  anterior, o nil en un primer intento. El worker declara
  `activity_heartbeat_resume` donde el Server lo anuncia. En otros casos, como
  en una actividad local, la llamada devuelve
  `worker.ErrActivityHeartbeatResumeUnavailable`. Consulta
  [Reanudar desde el último heartbeat](../features/heartbeats.md#acknowledged-checkpoint).
- **Cancelación y plazos.** El contexto de la actividad termina cuando se
  detiene el intento. `context.Cause(ctx)` indica el motivo:
  `worker.ErrActivityCancelled` cuando el Server cancela el intento,
  `worker.ErrActivityWorkerLost` cuando el Server rechaza la reclamación del
  worker, `worker.ErrWorkerShutdown` cuando el worker se detiene, o un
  `*worker.ActivityTimeoutError` con el `Kind` del tiempo de espera.
- **Identidad del intento.** `worker.ActivityInfoFromContext(ctx)` devuelve
  el `TaskID`, el `ExecutionID` (compartido por los reintentos), el
  `AttemptID`, el `AttemptNumber`, el `WorkflowID`, el `RunID` y el
  `WorkerID` del intento actual, para actividades remotas y locales.
  `WorkflowID` y `RunID` nombran el workflow y la ejecución que programaron la
  actividad; `WorkflowID` está vacío cuando el Server lo omite. Por ejemplo,
  `info.WorkflowID + "/" + info.ExecutionID` es una clave para un sistema
  externo que no cambia en ningún reintento. `worker.ActivityLogger(ctx)`
  devuelve un logger con esa identidad.
- **Progreso.** `worker.ActivityProgress` tiene los campos opcionales
  `Message`, `Current`, `Total`, `Unit` y un objeto o array JSON `Details`. Un
  valor cero registra un latido sin progreso.

Define el enrutamiento, los plazos y los reintentos de una llamada con
`workflow.CallActivityWithOptions` o `workflow.PrepareActivityWithOptions`:

```go
receipt, err := workflow.CallActivityWithOptions(ctx, ChargeCard, ChargeInput{OrderID: input.OrderID},
	workflow.ActivityOptions{
		TaskQueue:              "payments",
		StartToCloseTimeout:    30 * time.Second,
		ScheduleToCloseTimeout: 10 * time.Minute,
		RetryPolicy: &workflow.ActivityRetryPolicy{
			MaxAttempts:            5,
			Backoff:                []time.Duration{1 * time.Second, 2 * time.Second, 4 * time.Second, 8 * time.Second},
			NonRetryableErrorTypes: []string{"CardDeclined"},
		},
	})
```

`ActivityOptions` también tiene `ScheduleToStartTimeout`, `HeartbeatTimeout` y
`CancellationPolicy`. Un `TaskQueue` vacío usa la cola del workflow, un tiempo
de espera cero deja ese plazo al Server, y los tiempos de espera y las entradas
de backoff distintos de cero deben ser segundos enteros. `MaxAttempts` cuenta
todos los intentos, y cero significa uno.
[Opciones de actividad entre SDKs](../defining-workflows/activities.md#options) relaciona cada campo
con los demás SDK.

## Actividades locales {#local-activities}

Una actividad local se ejecuta dentro de la tarea de workflow, en el worker que
la tiene, en lugar de pasar por una cola de actividades. Úsala para trabajo
breve que no necesita su propia cola ni su propio worker, como una lectura de
caché o una validación rápida. El worker debe habilitarlas, y la actividad debe
estar registrada en el mismo worker:

```go
running := worker.New(&registry, worker.Config{TaskQueue: "orders", LocalActivities: true})

// In the workflow:
reserved, err := workflow.CallLocalActivityWithOptions(ctx, reserve, order, workflow.LocalActivityOptions{
	StartToCloseTimeout: 10 * time.Second,
	RetryPolicy:         &workflow.ActivityRetryPolicy{MaxAttempts: 3},
})
```

El worker ejecuta cada intento en línea y renueva el lease de la tarea de
workflow mientras se ejecuta. Envía el resultado y cada intento con la
finalización de la tarea. Server registra los mismos eventos de actividad que
recibe una actividad remota, marcados como locales, y una tarea posterior
reproduce el resultado sin volver a ejecutar la actividad. El resultado se
resuelve en la misma tarea, así que una actividad local no avanza `ctx.Now()`.

- Sin tiempo de espera configurado, un intento recibe un start-to-close de una
  hora. `ScheduleToCloseTimeout` limita todos los intentos y su backoff. Una
  política admite como máximo 100 intentos.
- Un fallo llega al workflow como `*dw.ActivityError`, igual que en una
  actividad remota.
- Si el claim termina mientras se ejecuta una actividad, el worker no informa
  nada, y Server entrega la tarea a un worker que la vuelve a ejecutar. Haz que
  las actividades locales se puedan repetir con seguridad.
- El registro falla con `local_activities_unavailable` en un Server que no
  anuncia actividades locales.
- Un worker con un `Protector` de payloads rechaza las actividades locales, y
  un `workflow.Select` no puede contener una.

Desde la versión 1.13.0, una actividad local también puede ejecutarse dentro de
un [ámbito de cancelación](#cancellation-scopes) o de una rama de
`workflow.Parallel`. Estas usan la ruta preparada de Native. Eso requiere un
worker con cancelación cooperativa y un Server que anuncie
`prepared_local_activities`, y `prepared_local_activity_groups` para
`Parallel`.

- **Intentos.** El Server admite cada intento antes de que se ejecute su
  callback, y registra sus heartbeats y su resultado a medida que ocurren. Un
  reintento termina la tarea de workflow, y la siguiente tarea ejecuta el
  siguiente intento tras su espera. Un intento que un worker detenido o
  perdido dejó en ejecución se registra como interrumpido cuando vence su
  lease, y se reintenta si quedan intentos.
- **Cancelación.** `LocalActivityOptions.CancellationPolicy` define qué hace la
  cancelación de un ámbito con una actividad local en ejecución.
  `workflow.ActivityCancellationTryCancel`, el valor predeterminado, cancela el
  contexto del callback sin esperar. `workflow.ActivityCancellationWaitForStop`
  entrega la cancelación después de que el callback retorna.
- **Orden.** Un ámbito o un grupo `Parallel` no puede seguir a una actividad
  local raíz en la misma tarea de workflow. Pon una espera duradera entre
  ambos, o pon la actividad anterior en un ámbito.

## Sesiones de worker {#worker-sessions}

Desde la versión 1.14.0, una sesión de worker ejecuta una serie de actividades
en un mismo worker. Úsala para trabajo que comparte algo que guarda un único
proceso, como archivos de su disco o un modelo en su memoria. Los workers la
habilitan de forma explícita y listan lo que ofrecen:

```go
running := worker.New(&registry, worker.Config{
	TaskQueue:           "documents",
	WorkerSessions:      true,
	SessionCapabilities: []string{"fs:documents"},
})
```

El workflow nombra la sesión en cada actividad que debe ejecutarse allí:

```go
session := &workflow.WorkerSessionOptions{
	ID:           "documents:" + job.ID, // one session per run
	Requirements: []string{"fs:documents"},
}
options := workflow.ActivityOptions{
	StartToCloseTimeout:    time.Minute,
	ScheduleToStartTimeout: 5 * time.Minute,
	WorkerSession:          session,
}
path, err := workflow.CallActivityWithOptions(ctx, download, job, options)
if err != nil {
	return "", err
}
// Runs on the worker that downloaded the file.
return workflow.CallActivityWithOptions(ctx, convert, path, options)
```

Las sesiones de worker necesitan Native 3.62.0 o posterior. El registro falla
cuando `WorkerSessions` está activado y el Server no las anuncia. Actívalo
también en el worker de workflows.

- **Mantener una sesión.** La primera actividad que admite el Server crea la
  sesión para el worker que la sondea. Ese worker mantiene la sesión y renueva
  su lease también entre actividades, hasta que la sesión se cierra o vence su
  TTL. Por defecto el lease es de dos minutos y el TTL de 30 minutos. El Server
  entrega las actividades posteriores de la sesión solo a su titular.
  `MaxConcurrentWorkerSessions` limita las sesiones que mantiene un worker, 10
  por defecto.
- **Cerrar una sesión.** Una actividad cierra su sesión con
  `worker.CloseWorkerSession(ctx)`. El worker la cierra cuando la actividad
  retorna, antes de informar el resultado. Un worker que se detiene cierra las
  sesiones que mantiene antes de darse de baja.
- **Perder al titular.** El lease de la sesión vence, o Native la marca como
  huérfana cuando el registro del worker queda obsoleto. El siguiente worker que
  sondea la siguiente actividad de la sesión la toma y debe reconstruir lo que
  mantenía el worker perdido, salvo que `NoReacquire` esté activado. Una
  actividad en ejecución cuya sesión se pierde se detiene con una causa que
  coincide tanto con `worker.ErrActivityWorkerLost` como con
  `worker.ErrWorkerSessionLost`.
- **Actividades que nunca empiezan.** Una actividad en una sesión cerrada, una
  que superó su TTL o una cuyo titular se perdió con `NoReacquire` activado
  nunca empieza. Termina en su timeout schedule-to-start o schedule-to-close,
  así que da a las actividades de sesión uno de ellos.
- **Replay.** Native registra la sesión de cada actividad, y el replay rechaza
  una sesión cambiada o eliminada con `activity_identity_mismatch`.

## Registrar y ejecutar un worker {#worker}

Vincula cada referencia a su manejador en un `worker.Registry` y después ejecuta
un `worker.Worker` en una cola de tareas. Antes de que el worker empiece a
sondear, el registro rechaza nombres de protocolo no válidos, entradas que no
son structs, manejadores nil, nombres duplicados y colisiones de alias. Un
error de colisión indica los dos puntos de registro.

El SDK de Go no lee variables de entorno. Los ejemplos siguientes leen los
[nombres compartidos por todos los SDK](./sdk-environment.md) y pasan los valores.

```go
package main

import (
	"context"
	"errors"
	"log"
	"os"
	"os/signal"
	"syscall"
	"time"

	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

func main() {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	var registry worker.Registry
	if err := worker.RegisterWorkflow(&registry, ProcessOrder, processOrder); err != nil {
		log.Fatal(err)
	}
	if err := worker.RegisterSignal(&registry, ProcessOrder, Approve, func(workflow.Context, Approval) error { return nil }); err != nil {
		log.Fatal(err)
	}
	if err := worker.RegisterActivity(&registry, ChargeCard, chargeCard); err != nil {
		log.Fatal(err)
	}

	w := worker.New(&registry, worker.Config{
		Endpoint:        os.Getenv("DURABLE_WORKFLOW_SERVER_URL"),
		Token:           os.Getenv("DURABLE_WORKFLOW_AUTH_TOKEN"),
		TaskQueue:       "orders",
		WorkerID:        "orders-worker-1",
		ShutdownTimeout: 20 * time.Second,
	})
	if err := w.Run(ctx); err != nil && !errors.Is(err, context.Canceled) {
		log.Fatal(err)
	}
}
```

`Run` registra el worker, sondea tareas de workflow, de actividad y de
consulta, y regresa cuando el worker ha terminado su trabajo pendiente y ha
cancelado su registro. Ejecuta a la vez hasta `MaxConcurrentWorkflowTasks`
tareas de workflow y `MaxConcurrentActivityTasks` tareas de actividad (10 de
cada tipo de forma predeterminada; usa 1 para la ejecución en serie). Cada tipo
mantiene abierto un long poll y reclama la siguiente tarea mientras se ejecutan
las anteriores, por lo que los manejadores de actividades deben ser seguros
para el uso concurrente. Cuando `ctx` termina o se llama a `Stop(ctx)`, el
worker deja de sondear, concede a las tareas en curso el `ShutdownTimeout` (20
segundos de forma predeterminada) antes de cancelarlas con
`worker.ErrWorkerShutdown`, espera sus informes y cancela su registro. Un
worker solo se ejecuta una vez.

`Config` también acepta:

| Campo | Propósito |
| --- | --- |
| `Namespace` | El espacio de nombres; `default` si está vacío. |
| `BuildID` | Registra el worker con un ID de compilación de hasta 255 bytes. Cuando los workers activos de un tipo de workflow en la cola informan exactamente un ID de compilación, el Server fija cada nueva ejecución de ese tipo a ese ID, y solo los workers con ese ID de compilación reclaman la ejecución. Si está vacío, registra un worker sin versión. Consulta [Mantener las ejecuciones antiguas en los workers antiguos](./worker-build-id-rollout.md#build-ids). |
| `HTTPClient` | Sustituye el transporte HTTP y el tratamiento de las redirecciones. |
| `PollTimeout` | Cuánto tiempo puede mantener abierto el Server un sondeo. Cero usa un segundo, un valor negativo solicita un sondeo inmediato y los demás valores son segundos enteros de hasta un minuto. |
| `Logger`, `Metrics` | Un `*slog.Logger` y un [`metrics.Recorder`](#metrics). |
| `WorkflowWarningAfter` | Registra una advertencia cuando el código de workflow se ejecuta durante más tiempo que este sin llegar a una operación duradera. El valor predeterminado es de cinco segundos. |
| `WorkflowDebugger` | Suprime esas advertencias mientras depuras paso a paso el código de workflow. Los plazos de lease siguen aplicándose. |
| `SupportedPatchIDs` | Los cambios escalonados que este worker puede reproducir. Con nil, la negociación de parches escalonados queda desactivada. |
| `OnRegistered` | Se llama con los nombres de workflows y actividades registrados después de que el Server confirme el registro. |
| `PayloadCodec` | Abre las entradas protegidas y sella las cargas útiles nuevas. Consulta [Protección de cargas útiles](#payload-protection). |
| `Interceptors` | Envuelven cada tarea de workflow y cada intento de actividad, el más externo primero. Un interceptor no puede cambiar lo que registra un workflow ni ocultar un intento fallido. Consulta [Trazas](#tracing). |
| `StartWorkflowTrace` | Recibe el contexto de traza de cada reclamación de workflow. Consulta [Trazas](#tracing). |
| `WorkerSessions`, `MaxConcurrentWorkerSessions`, `SessionCapabilities` | Mantienen sesiones de worker, desde la versión 1.14.0. Consulta [Sesiones de worker](#worker-sessions). |
| `StickyExecution`, `StickyCacheSize` | Conservan el historial de cada ejecución entre tareas de workflow, desde la versión 1.13.0. Consulta [Ejecución sticky](#sticky-execution). |

El registro también informa de la versión del SDK, como
`durable-workflow-go/1.1.0`, leída de la información del módulo del binario. El
Server la muestra en los listados de workers y en la vista de IDs de
compilación de la cola de tareas.

`WorkerID` es obligatorio y pertenece a un solo proceso en ejecución. Si ejecutas
varios workers, da a cada uno su propio ID; de lo contrario, interfieren en las
actividades de los demás.

Reutilizar un `WorkerID` sustituye el fence de la encarnación anterior en el
mismo espacio de nombres. Para scripts y pruebas, `worker.Register` devuelve un
`Registration` cuyos métodos `RunOneWorkflow`, `RunOneActivity`, `RunOneQuery` y
`RunOneUpdateValidation` procesan una tarea cada uno, y `Deregister` lo libera.
`Registry.HandlerTypes` y `Registry.ActivityTypes` enumeran los nombres que
anuncia un registro, incluidos los alias.

Usa `worker.RegisterWorkflowWithOptions` con
`WorkflowRegistrationOptions{Revision: ...}` para asignar a un workflow una
revisión de reproducción definida por ti. Las mismas opciones incluyen
`Aliases`, y `worker.RegisterActivityWithOptions` acepta
`ActivityRegistrationOptions{Aliases: ...}`. Conserva la revisión cuando una
compilación equivalente mueve o vuelve a compilar el workflow, y cámbiala
después de un cambio intencionado en su comportamiento de reproducción.

### Ejecución sticky {#sticky-execution}

Desde la versión 1.13.0, establece `StickyExecution` para conservar en el
worker el historial de cada ejecución entre tareas de workflow. Esto requiere
un Server que anuncie `sticky_execution` y `sticky_history_suffix`. El worker
informa del último evento que reprodujo con cada finalización. La siguiente
tarea de la ejecución en el mismo worker lleva entonces solo los eventos más
recientes.

El worker sigue reproduciendo todo el historial desde el principio, así que los
resultados del workflow no cambian. Vuelve a leer todo el historial en tres
casos:
- los eventos en caché no terminan donde empiezan los nuevos;
- el Server reproduce la ejecución desde cero, porque otro worker la tomó o su
  afinidad venció;
- la entrada de la ejecución fue expulsada.

En un Server sin estas capacidades, el worker lo registra y se ejecuta sin la
caché.

`StickyCacheSize` acota la caché por ejecuciones. El valor predeterminado es
100, y se expulsa primero la ejecución usada menos recientemente. La caché
también conserva como máximo 16 MiB de historial en total, y una entrada vence
a los 300 segundos. La entrada de una ejecución se descarta cuando la
ejecución se cierra, cuando una tarea no se completa y cuando el worker se
detiene.

## Iniciar un workflow con el cliente {#client}

```go
sdk, err := client.New(client.Config{
	Endpoint: os.Getenv("DURABLE_WORKFLOW_SERVER_URL"),
	Token:    os.Getenv("DURABLE_WORKFLOW_AUTH_TOKEN"),
})
if err != nil {
	return err
}
handle, err := client.Start(ctx, sdk, ProcessOrder, client.StartOptions{
	WorkflowID: "order-1042",
	TaskQueue:  "orders",
}, OrderInput{OrderID: "1042"})
if err != nil {
	return err
}
result, err := handle.Result(ctx)
```

`client.Start` devuelve un `*client.Handle` para la ejecución seleccionada, con
su `WorkflowID` y su `RunID`. `Result` espera a que la ejecución se cierre y
decodifica el resultado tipado. `client.Config` también acepta `Namespace`,
`HTTPClient`, `Logger` y `Metrics`. Cuando se omite `HTTPClient`, el cliente
rechaza las redirecciones.

Para iniciar un workflow por su nombre, por ejemplo uno registrado por otro
SDK, usa `sdk.StartNamed(ctx, name, options, arguments...)`, que devuelve un
`*client.Handle[any]`.

### Opciones de inicio {#start-options}

`client.StartOptions` también fija la política de duplicados, los timeouts del
workflow, un memo y atributos de búsqueda para la ejecución que inicia. Cada
campo se envía solo cuando está fijado, así que para los demás se aplican los
valores predeterminados del Server:

```go
handle, err := client.Start(ctx, sdk, ProcessOrder, client.StartOptions{
	WorkflowID:       "order-1042",
	TaskQueue:        "orders",
	DuplicatePolicy:  client.DuplicatePolicyUseExisting,
	ExecutionTimeout: 24 * time.Hour,
	RunTimeout:       time.Hour,
	Memo:             map[string]any{"source": "checkout"},
	SearchAttributes: map[string]any{"Region": "eu"},
}, OrderInput{OrderID: "1042"})
if err != nil {
	return err
}
if handle.StartOutcome == client.StartOutcomeReturnedExistingActive {
	// order-1042 already had an open run, and the handle selects it.
}
```

- `DuplicatePolicy` decide qué ocurre cuando el ID de workflow ya tiene una
  ejecución. `client.DuplicatePolicyFail` (`fail`), el valor predeterminado del
  Server cuando el campo no está fijado, rechaza el inicio con un
  `*client.Error` cuyo `Code` es `instance_already_started` (HTTP 409).
  `client.DuplicatePolicyUseExisting` (`use-existing`) devuelve en su lugar la
  ejecución abierta, que conserva su entrada, sus timeouts, su memo y sus
  atributos de búsqueda. Un ID de workflow cuya ejecución se ha cerrado se
  rechaza con cualquiera de las dos políticas. Consulta
  [Política de duplicados](../defining-workflows/starting-workflows.md#duplicate-policy).
- `ExecutionTimeout` limita toda la ejecución del workflow, en todas sus
  ejecuciones, incluidas las sucesoras de continue-as-new. `RunTimeout` limita
  la ejecución. Cada uno es un `time.Duration` de segundos enteros, de 1 a
  3.153.600.000 segundos. Consulta
  [Timeouts](../features/timeouts.md#workflow-timeouts).
- `Memo` es un `map[string]any` que se registra con la ejecución, pero no se
  indexa. El Server rechaza un memo no válido con
  `workflow_memo_validation_failed`. Consulta [Memo](../features/memo.md).
- `SearchAttributes` es un `map[string]any` que se indexa con la ejecución,
  para que un [filtro de listado](#list-workflows) pueda encontrarla. El Server
  rechaza los valores no válidos con `validation_failed`. Consulta
  [Atributos de búsqueda](../features/search-attributes.md).
- `TimeoutCleanup` reserva la última parte de un timeout para que el workflow
  haga la limpieza, en segundos enteros de 1 a 86.400 y más corto que cada
  timeout que se establezca. El Server necesita un timeout de ejecución del
  workflow o de la ejecución del que reservarlo. Sin un Server que anuncie
  `timeout_cleanup`, el inicio devuelve un `*client.Error` cuyo `Code` es
  `timeout_cleanup_unavailable`. Consulta
  [Limpieza activada por plazo](../features/timeouts.md#timeout-cleanup).

`Handle.StartOutcome` es `client.StartOutcomeStartedNew` para una ejecución
nueva, o `client.StartOutcomeReturnedExistingActive` para una ejecución abierta
que devolvió `use-existing`. Está vacío en un handle obtenido de `SelectRun` o
`SelectWorkflow`.

Cuando Native Server rechaza un inicio duplicado, registra un evento
`StartRejected` en la ejecución abierta. Desde v1.19.0, el replay omite ese
evento, así que la ejecución continúa.

### Seleccionar una ejecución {#select-a-run}

Para dirigirte a una ejecución que no iniciaste en este proceso, selecciónala:

```go
handle, err := client.SelectWorkflow[string](ctx, sdk, "order-1042")
if err != nil {
	return err
}
description, err := handle.Describe(ctx)
if err != nil {
	return err
}
if description.Status == dw.RunStatusWaiting {
	// the run is open and waiting
}
```

`client.SelectWorkflow` resuelve la ejecución actual del workflow con una sola
solicitud. Un workflow desconocido devuelve un `*client.Error` con el `Code`
`instance_not_found`. El handle conserva esa ejecución, así que vuelve a llamar
a `SelectWorkflow` para seguir un continue-as-new.
`client.SelectRun(sdk, workflowID, runID)` vincula identificadores que ya
tienes sin hacer ninguna solicitud.

`Handle.Describe` lee el estado de una ejecución sin esperar a que se cierre.
La `client.Description` tiene `WorkflowID`, `RunID`, `WorkflowType`,
`TaskQueue`, `Status`, `ClosedReason`, `Closed` y `CurrentRun`. `Status` es un
`dw.RunStatus` (`RunStatusPending`, `RunStatusRunning`, `RunStatusWaiting`,
`RunStatusCompleted`, `RunStatusFailed`, `RunStatusCancelled`,
`RunStatusTerminated`), y `ClosedReason` es un `dw.ClosedReason`
(`ClosedReasonCompleted`, `ClosedReasonContinued`, `ClosedReasonFailed`,
`ClosedReasonTimedOut`, `ClosedReasonCancelled`, `ClosedReasonTerminated`).
Un Server más reciente puede informar de un valor que esta versión no nombra.
`description.Memo()` y `description.SearchAttributes()` devuelven el memo y los
atributos de búsqueda actuales de la ejecución, incluidos los upserts desde el
código de workflow.

### Listar workflows {#list-workflows}

`sdk.ListWorkflows(ctx, options)` lee una página de las ejecuciones del espacio
de nombres, de la más reciente a la más antigua. Filtra por `WorkflowType`, por
`Status` (`client.StatusBucketRunning`, `client.StatusBucketCompleted` o
`client.StatusBucketFailed`) o con una `Query` de visibilidad, y elige un
`PageSize` de 1 a 200 (50 por defecto). Pasa el `NextPageToken` de la página en
`client.ListOptions` para obtener la siguiente página, o recorre
`sdk.Workflows` con `range` para seguir todas las páginas:

```go
for summary, err := range sdk.Workflows(ctx, client.ListOptions{Status: client.StatusBucketRunning}) {
	if err != nil {
		return err
	}
	handle, err := client.SelectRun[string](sdk, summary.WorkflowID, summary.RunID)
	if err != nil {
		return err
	}
	// use handle
}
```

Un `client.WorkflowSummary` tiene `WorkflowID`, `RunID`, `WorkflowType`,
`BusinessKey`, `TaskQueue`, `Status`, `StatusBucket`, `Closed`, `BuildID`,
`StartedAt` y `ClosedAt`. `sdk.ListRuns(ctx, workflowID, options)` y
`sdk.Runs` listan las ejecuciones de un workflow, incluidas aquellas con las
que continuó como nuevo, de la más antigua a la más reciente o con
`NewestFirst`. Native Server 3.61.0 rechaza una página de lista completa que
contendría una ejecución fijada a una compilación de worker con un
`*client.Error` cuyo `Code` es `unqualified_build_visibility`
([server#1791](https://github.com/durable-workflow/server/issues/1791));
`ListRuns` sigue listando esas ejecuciones.

### Redrive de una ejecución fallida {#redrive}

`handle.Redrive` continúa una ejecución fallida en una ejecución nueva del
mismo workflow. La ejecución nueva reutiliza los resultados de actividades
completadas, los temporizadores, los efectos secundarios y los marcadores de
versión de la ejecución fallida y, después, vuelve a ejecutar la actividad que
falló:

```go
next, receipt, err := handle.Redrive(ctx, client.RedriveOptions{RequestID: "after-fix-42"})
if err != nil {
	return err
}
result, err := next.Result(ctx) // receipt.ResumeStepSequence is the step that runs again
```

El redrive requiere la versión 1.5.0 o posterior del SDK tanto en el cliente
como en los workers. El Server hace el redrive de una ejecución que falló
porque el workflow devolvió un fallo de actividad, solo o envuelto. Compara las
definiciones de workflow por revisión, así que registra el workflow con
`worker.WorkflowRegistrationOptions.Revision` y mantén esa revisión en los
workers de la cola; si no, el `Code` del rechazo es
`workflow_definition_unavailable_or_changed`. El `RequestID` opcional, de hasta
191 caracteres, hace que un reintento sea seguro: hacer el redrive de la misma
ejecución con el mismo ID de solicitud devuelve su sucesora existente. Los demás
rechazos son un `*client.Error` cuyo `Code` indica el motivo:

| `Code` | Significado |
| --- | --- |
| `run_not_failed` | La ejecución no falló. |
| `service_redrive_history_not_qualified` | La ejecución aplicó una actualización antes de fallar. |
| `unrecorded_failure_boundary` | La ejecución falló en un worker anterior a 1.5.0, que no registró ningún paso fallido. |

### Hacer repair de una ejecución {#repair}

`handle.Repair` pide al Server que recupere la ejecución abierta seleccionada
cuando su progreso depende de una tarea que falta, está atrasada, está retenida
por una lease vencida o está bloqueada en el replay. Úsalo después de desplegar
un worker corregido para una ejecución cuya tarea de workflow falló en el
replay:

```go
receipt, err := handle.Repair(ctx)
if err != nil {
	return err
}
if receipt.Outcome == client.RepairNotNeeded {
	// The run already had the task it needed.
}
```

El recibo tiene el `CommandID` y un `Outcome` de `client.RepairDispatched` o
`client.RepairNotNeeded`. Una ejecución que ya se cerró se rechaza con un
`*client.Error` cuyo `Code` es `run_not_active`, y una ejecución que ya no es
la actual, con `historical_run_command_rejected`. Consulta
[Repair](../failures-and-recovery.md#repair).

### Leer el historial de una ejecución {#run-history}

Desde la versión 1.21.0, `handle.HistoryEvents` entrega todos los eventos
registrados de la ejecución seleccionada y lee las páginas a medida que avanza:

```go
for event, err := range handle.HistoryEvents(ctx, client.HistoryOptions{PageSize: 200}) {
	if err != nil {
		return err
	}
	fmt.Println(event.Sequence, event.EventType, event.FailureType)
}
```

`handle.History(ctx, options)` lee una página. Vuelve a pasar su
`NextPageToken` en `client.HistoryOptions` para obtener la página siguiente.
`PageSize` va de 1 a 1.000, 100 de forma predeterminada. Un
`client.HistoryEvent` tiene el `Sequence`, el `EventType`, el `Timestamp`, el
`Principal` que lo causó y el `Payload` JSON sin procesar, cuyos valores de
workflow y actividad permanecen codificados. En un intento de actividad
fallido, reintentado o con tiempo de espera agotado, `FailureType` indica el
fallo y `TimeoutKind`, el tiempo de espera.

La iteración termina en el último evento registrado hasta el momento, también
mientras la ejecución está abierta. Una ejecución cuyo historial fue depurado
por la retención no tiene eventos, y `History` devuelve `Complete` como false
para ella. Para reproducir una ejecución, expórtala; consulta
[Reproducción](#replay).

### Descubrir el Server {#discover-the-server}

Desde la versión 1.21.0, `sdk.ClusterInfo` lee la versión del Server, las
versiones de protocolo y las capacidades, y si existe el espacio de nombres del
cliente:

```go
info, err := sdk.ClusterInfo(ctx)
if err != nil {
	return err
}
if !info.Namespace.Exists {
	return fmt.Errorf("Server %s has no namespace %s", info.Version, info.Namespace.Name)
}
if info.HasCapability("message_streams") {
	// This Server accepts message stream appends.
}
```

Algunas capacidades son booleanos y otras son objetos o listas, así que
`info.Capabilities` guarda cada una como JSON sin procesar. `HasCapability`
devuelve true para `true` y para un objeto con `"supported": true`. `info.Raw`
contiene la respuesta completa.

### Administrar espacios de nombres {#namespaces}

Desde la versión 1.21.0, un cliente con una credencial `admin` crea, modifica y
elimina espacios de nombres, sea cual sea el espacio de nombres que indique su
propio `Config`:

```go
_, err := sdk.CreateNamespace(ctx, "billing", client.CreateNamespaceOptions{
	Description:           "Invoices and refunds",
	RetentionDays:         14,
	MaxWorkflowRunTimeout: 24 * time.Hour,
})
if err != nil {
	return err
}

noMaximum := time.Duration(0)
namespace, err := sdk.UpdateNamespace(ctx, "billing", client.NamespaceUpdate{
	RetentionDays:         30,
	MaxWorkflowRunTimeout: &noMaximum,
})
```

| Método | Qué hace |
| --- | --- |
| `ListNamespaces`, `DescribeNamespace` | Leen la configuración. Basta con una credencial `operator`. |
| `CreateNamespace` | Crea un espacio de nombres. `RetentionDays` es 30 cuando es cero. |
| `UpdateNamespace` | Cambia los ajustes que definas y deja los demás. Un puntero a una duración cero restaura el tiempo de espera de actividad predeterminado del Server o elimina un máximo de tiempo de espera de workflow. |
| `SetNamespaceExternalStorage` | Sustituye la política de [almacenamiento externo de cargas útiles](../features/external-payload-storage.md). Native Server acepta el controlador `local`. |
| `DeleteNamespace` | Elimina el espacio de nombres con sus workflows, historiales, programaciones y cargas útiles almacenadas, y devuelve los recuentos. No se puede deshacer. |

Un rechazo es un `*client.Error` cuyo `Code` es, por ejemplo,
`namespace_already_exists`, `namespace_not_found` o
`invalid_namespace_definition`. Los métodos no reintentan. Consulta
[Contrato de espacios de nombres](./namespace-auth-workers.md#namespace-contract).

### Programaciones {#schedules}

`sdk.CreateSchedule` crea una programación que inicia un workflow en cada
momento cron o de intervalo de `Spec`. Una `ScheduleAction` indica el workflow,
su cola de tareas y su entrada. Créala con `client.ScheduleWorkflow` para una
referencia tipada, o con `client.ScheduleNamedWorkflow` para un workflow
definido en otro lugar:

```go
action, err := client.ScheduleWorkflow(nightlyReport, "reports", ReportInput{Region: "eu"})
if err != nil {
	return err
}
schedule, err := sdk.CreateSchedule(ctx, client.ScheduleOptions{
	ID:            "nightly-report",
	Spec:          client.ScheduleSpec{CronExpressions: []string{"0 3 * * *"}, Timezone: "Europe/Budapest"},
	Action:        action,
	OverlapPolicy: client.ScheduleOverlapSkip,
})
```

`sdk.Schedule(id)` vincula una programación existente sin hacer ninguna
solicitud. Un handle puede:

- describir la programación con `Describe`, cambiarla con `Update` y eliminarla
  con `Delete`;
- pausarla con `Pause` y reanudarla con `Resume`;
- dispararla ahora con `Trigger`, o recuperar con `Backfill` los disparos de un
  intervalo pasado;
- paginar su historial de auditoría `History`, que sobrevive a la programación.

`sdk.ListSchedules` pagina las programaciones del namespace, filtradas por
estado, tipo de workflow o una consulta de visibilidad. Los intervalos, el
jitter y los tiempos de espera son segundos enteros. Dentro de una ejecución
iniciada por una programación, `workflow.ScheduleOriginOf(ctx)` devuelve el ID
de la programación, la hora de la ocurrencia y el número de disparo. Las
programaciones requieren la versión 1.10.0 del SDK o posterior; los workers
anteriores no podían reproducir una ejecución iniciada por una programación.

### Uso de versiones {#version-usage}

`sdk.WorkflowVersionUsage` informa de qué ejecuciones de un tipo de workflow
registraron una versión de un punto de cambio inferior a un mínimo propuesto.
Úsalo para decidir cuándo puedes eliminar la rama antigua de un punto de
cambio, como una comprobación con `workflow.Patched`:

```go
page, err := sdk.WorkflowVersionUsage(ctx, client.VersionUsageOptions{
	WorkflowType: "orders.approval",
	ChangeID:     "pricing",
	MinVersion:   1,
})
if err != nil {
	return err
}
// page.Counts.Legacy and page.Counts.Unknown runs may still need the old branch.
```

Cada `client.VersionUsageRun` es `legacy` (por debajo del mínimo), `current` o
`unknown` con un `UnknownReason` (`marker_absent`, `history_unavailable` o
`history_invalid`). Trata una ejecución unknown como una que aún puede
necesitar la rama antigua. Filtra con `State`, elige un `PageSize` de 1 a 200
(50 por defecto) y vuelve a pasar el `NextPageToken` para obtener la siguiente
página. El informe es una lectura en vivo. Requiere un Server que anuncie
`workflow_version_usage` (Native 3.12.0 y posteriores) y un token de operador o
de administrador; si no, la llamada devuelve un `*client.Error` cuyo `Code` es
`workflow_version_usage_unavailable`.

## Señales {#signals}

Declara una señal en su workflow con `worker.RegisterSignal` para que el Server
la admita y, después, envíala desde el cliente:

```go
err := client.Signal(ctx, handle, Approve, Approval{Approved: true})
```

En el código de workflow, `workflow.AwaitSignal` devuelve directamente la
siguiente entrada. Un manejador de señales registrado para una espera con
`AwaitCondition` se ejecuta de forma síncrona con los valores del workflow y no
puede emitir operaciones duraderas.

Para que una señal pueda reintentarse con seguridad tras un resultado incierto,
asígnale una clave de solicitud.
`client.SignalWithRequestID(ctx, handle, ref, input, requestID)` devuelve un
`client.SignalReceipt` con el `CommandID`, y `Retained` es verdadero cuando el
Server devolvió el recibo de un envío anterior con la misma clave. El Server
debe conservar las claves de solicitud de los comandos;
`sdk.SupportsCommandRequestKeys(ctx)` lo comprueba y, si no es así, la llamada
devuelve un `*client.Error` con el `Code` `command_request_keys_unavailable`.

Cuando el reintento puede producirse en otro proceso, prepara la señal una vez
y guárdala:

```go
prepared, err := client.PrepareSignal(handle, Approve, Approval{Approved: true}, "approve-1042")
if err != nil {
	return err
}
saved, err := json.Marshal(prepared) // store this before the first Submit
if err != nil {
	return err
}

var restored client.PreparedSignal
if err := json.Unmarshal(saved, &restored); err != nil {
	return err
}
receipt, err := restored.Submit(ctx, sdk)
```

El valor guardado conserva el destino, la clave de solicitud y la entrada
codificada, pero no las credenciales. `Submit` lo envía al Server y al espacio
de nombres originales con el token actual del cliente. Con
[protección de cargas útiles](#payload-protection), una señal con clave debe
prepararse: `SignalWithRequestID` devuelve `client.ErrPreparedCommandRequired`,
para que cada reintento envíe el texto cifrado original.

Una señal puede llegar antes de que el workflow la espere, por ejemplo justo
después de `Start`, o mientras el workflow está en un temporizador o una
actividad. El Server la conserva, y la siguiente espera `AwaitSignal` o
`AwaitCondition` de ese nombre la recibe.

### Signal-with-start {#signal-with-start}

`client.SignalWithStart` inicia el workflow, o reutiliza su ejecución abierta,
y registra una señal en esa ejecución en una sola transacción del Server:

```go
handle, receipt, err := client.SignalWithStart(ctx, sdk, ProcessOrder,
	client.SignalWithStartOptions{
		StartOptions: client.StartOptions{WorkflowID: "order-1042", TaskQueue: "orders"},
	},
	OrderInput{OrderID: "1042"}, Approve, Approval{Approved: true})
```

`receipt.StartOutcome` es `client.StartOutcomeStartedNew` o
`client.StartOutcomeReturnedExistingActive`, y el handle selecciona la
ejecución que recibió la señal. Las `StartOptions` incrustadas aceptan las
mismas [opciones de inicio](#start-options) que `client.Start`. Los timeouts,
el memo y los atributos de búsqueda solo se aplican a una ejecución que inicia
esta llamada; una ejecución reutilizada conserva los suyos. Una
`StartOptions.DuplicatePolicy` fijada rellena un `OpenRunPolicy` vacío, y
ambos deben coincidir cuando los dos están fijados.
`OpenRunPolicy: client.OpenRunFail` rechaza una ejecución abierta con
`instance_already_started`. Una ejecución cerrada se rechaza con
`run_not_active`, salvo que `ClosedRunPolicy` sea `client.ClosedRunStartNew`,
que inicia una ejecución nueva e indica la cerrada en `receipt.ClosedRunID`.
Asigna `RequestID` para que los reintentos sean seguros: un reintento con la
misma clave devuelve el recibo original con `Retained` activado. Requiere un
Server que anuncie `signal_with_start`. Consulta [Iniciar y enviar una señal en
una sola llamada](../features/signals.md#signal-with-start).

### Enviar una señal a otro workflow {#signal-another-workflow}

`workflow.SignalExternalWorkflow` envía una señal a otro workflow del espacio
de nombres desde el código de workflow. El Server registra la solicitud y su
resultado en el historial del remitente, y la reproducción devuelve el
resultado registrado sin volver a enviarla:

```go
err := workflow.SignalExternalWorkflow(ctx, "order-1042", "", Approve, Approval{Approved: true})
var failed *workflow.ExternalSignalError
if errors.As(err, &failed) {
	// failed.Outcome is target_not_found, target_closed or rejected,
	// and failed.Reason says why, for example run_not_active.
}
```

Un ID de ejecución vacío envía la señal a la ejecución actual del destino. Un
destino, una ejecución, un nombre de señal o una entrada distintos hacen fallar
la reproducción con `recorded_command_detail_mismatch`. El worker envía el
comando solo cuando el Server anuncia `signal_external_workflow`, y lo rechaza
con protección de cargas útiles. No se puede llamar desde una rama paralela, un
manejador ni un predicado de condición.

## Operaciones de servicio {#service-operations}

Desde la versión 1.15.0, `workflow.CallServiceOperation` llama a una operación
del catálogo de servicios (Nexus): un endpoint, un servicio y una operación que
publica un espacio de nombres. Consulta
[Llamadas de servicio entre espacios de nombres](./service-operations.md) para
publicar una. La llamada es un comando duradero de workflow. El Server ejecuta
el manejador de la operación en el espacio de nombres de destino, que allí
inicia un workflow, le envía una señal, lo actualiza o lo consulta, o programa
una actividad. El historial del llamante registra `ServiceCallStarted` y
después `ServiceCallCompleted`, `ServiceCallFailed` o `ServiceCallCancelled`.
La reproducción devuelve el resultado registrado sin volver a llamar, también
en un worker que sustituyó a otro detenido a mitad de la llamada:

```go
CreateInvoice := dw.ServiceOperation[Order, Invoice]("pay", "invoices", "create")

result, err := workflow.CallServiceOperation(ctx, CreateInvoice, Order{ID: "o-1"},
	workflow.ServiceOperationOptions{Namespace: "billing"})
var failed *workflow.ServiceOperationError
if errors.As(err, &failed) {
	// failed.Type is the stable failure type, such as unknown_target,
	// invocable_carrier_unavailable, ServiceCallTimedOut or the target's
	// own exception type. failed.Cancelled reports ServiceCallCancelled.
}
// result.Value is the invoice, and result.ServiceCallID the durable call ID.
```

La solicitud es una única struct de entrada. Un `Namespace` vacío llama al
espacio de nombres del propio workflow. La llamada espera el resultado de forma
predeterminada. `WaitFor: workflow.ServiceOperationWaitAccepted` devuelve el
control en cuanto se admite la llamada, con `Completed` en false y sin valor, y
el resultado posterior de la llamada no llega al workflow. `TargetWorkflowID`
nombra el workflow al que se dirige una operación de señal, actualización o
consulta cuando su vinculación no nombra ninguno. `IdempotencyKey`,
`TaskQueue`, las opciones de inicio de una operación `start_workflow` y los
`Metadata` de la llamada son opcionales. El plazo de la llamada es la
`deadline_policy` de la operación en el catálogo. Una operación de señal se
completa sin valor, que recibe `dw.Unit`.

`workflow.PrepareServiceOperation` devuelve un future cuyo `Get` hace la
llamada. `workflow.All` y `workflow.Select` no lo aceptan. La llamada no se
puede hacer en un ámbito de cancelación, una rama paralela, un manejador ni un
predicado de condición, porque el Server ejecuta una llamada de servicio solo
como operación raíz secuencial.

Cuando se solicita la cancelación del workflow mientras espera una llamada, el
Server pide la cancelación del workflow iniciado por la llamada. Cuando ese
workflow se cierra, la llamada devuelve un `*workflow.CancellationError`. Esto
requiere una operación `start_workflow` cuya `cancellation_policy` permita la
cancelación y la propague.

La llamada requiere Native Server 3.64.0 o posterior, que incluye
`start_service_operation` entre sus comandos de tarea de workflow admitidos. En
un Server anterior, la llamada devuelve un
`*workflow.ServiceOperationsUnavailableError` y el worker hace fallar la tarea
sin enviar nada. Un worker con
[protección de cargas útiles](#payload-protection) rechaza la llamada, porque
la solicitud cruza espacios de nombres como Avro sin protección. Un endpoint,
un servicio, una operación, una solicitud, un espacio de nombres de destino o
un `WaitFor` distintos hacen fallar la reproducción con
`recorded_command_detail_mismatch`.

## Consultas {#queries}

Las consultas de Go requieren Native Server 3.30.0 o posterior. El worker
necesita el reloj de replay que se envía con las tareas de consulta. El
servidor de desarrollo de CLI 2.16.0 y posteriores lo envía. El servidor de
desarrollo de CLI 2.15.0 y anteriores responde a las consultas de Go con
HTTP 409 (`query_rejected`).

Registra un manejador de consultas con `worker.RegisterQuery` e invócalo con
`client.Query`:

```go
status, err := client.Query(ctx, handle, Status, dw.Unit{})
```

El worker reproduce el historial de la ejecución antes de llamar al manejador,
y el `workflow.ReadOnlyContext` del manejador devuelve desde `Now()` la hora de
ese historial. También lleva los valores con ámbito de workflow establecidos
con `workflow.WithValue` en ese punto del historial, de modo que una consulta
puede leer el estado que el workflow mantiene en memoria.

## Actualizaciones {#updates}

Un manejador de actualizaciones se ejecuta en una espera duradera registrada,
hereda el reloj y los valores del workflow y devuelve un resultado tipado. No
puede emitir operaciones duraderas. Si devuelve un error, no se registra nada y
la siguiente reproducción descarta sus cambios en memoria. En este ejemplo, el
workflow ha guardado un `*string` bajo `noteKey{}` con `workflow.WithValue`.

```go
type noteKey struct{}

err := worker.RegisterUpdate(&registry, ProcessOrder, SetNote,
	func(ctx workflow.Context, input Note) (string, error) {
		*ctx.Value(noteKey{}).(*string) = input.Text
		return "saved", nil
	})
```

```go
update, err := client.StartUpdate(ctx, handle, SetNote, Note{Text: "gift wrap"}, client.UpdateOptions{})
if err != nil {
	return err
}
result, err := update.Result(ctx)
```

`StartUpdate` espera la admisión y devuelve un `*client.UpdateHandle` con el
`UpdateID` y el `RequestID` que identifica el envío entre reintentos. Asigna
`UpdateOptions.RequestID` para elegirlo tú. `Result` lee el resultado sin
volver a enviarlo, también después de que la ejecución continúe como nueva.

`client.PrepareUpdate(handle, ref, input, options)` devuelve un
`client.PreparedUpdate[Out]` que puedes guardar como JSON y enviar más tarde
con `Submit`, igual que una señal preparada. Con protección de cargas útiles,
las actualizaciones deben prepararse, y `StartUpdate` devuelve
`client.ErrPreparedCommandRequired`.

Si una solicitud falla, `*client.UpdateRequestError` conserva el `RequestID`
para que puedas reintentar el mismo envío. Una actualización fallida devuelve
`*client.UpdateFailedError` con `FailureID` y `FailureMessage`. Una
actualización que nunca se entregó al workflow devuelve
`*client.UpdateRejectedError` con el `UpdateID` registrado en el historial, un
`Reason` (como `update_validator_rejected`, `unknown_update` o
`run_not_active`), el `Message` del validador y los `ValidationErrors` que
haya. Va dentro de `*client.UpdateRequestError` y envuelve el `*client.Error`,
así que el código que comprueba esos tipos sigue funcionando. Cuando el
worker no puede decodificar la entrada de una actualización nueva, hace fallar
esa actualización con `update_argument_decode_failed` antes de llamar al
manejador, y la ejecución continúa.

Para rechazar una actualización antes de que se admita, registra un validador
junto a su manejador:

```go
err := worker.RegisterUpdateValidator(&registry, ProcessOrder, SetNote,
	func(ctx workflow.ReadOnlyContext, input Note) error {
		if input.Text == "" {
			return errors.New("note text is required")
		}
		return nil
	})
```

El validador recibe un `workflow.ReadOnlyContext` con el reloj reproducido y
los valores del workflow. El Server admite la actualización solo después de que
el validador devuelva nil; un error la rechaza y el manejador no se ejecuta. Un
worker con validadores se niega a registrarse, con
`update_validation_tasks_unavailable`, salvo que el Server anuncie tareas de
validación de actualizaciones. Ejecuta una validación cada vez.

Desde la versión 1.6.0, una actualización puede llegar mientras espera un grupo
de actividades o temporizadores de `workflow.Parallel`, `workflow.All` o
`workflow.Select`. El manejador se ejecuta en el grupo y ve el estado del
workflow anterior a que el grupo devuelva. La reproducción aplica cada una de
esas actualizaciones en el grupo, en el orden registrado, de modo que una
actualización posterior ve las anteriores.

## Cancelación {#cancellation}

Solicita desde el cliente la cancelación cooperativa de una ejecución
seleccionada:

```go
receipt, err := handle.RequestCancellation(ctx, client.CancellationOptions{
	Reason:         "customer cancelled",
	CleanupTimeout: 5 * time.Minute,
})
```

El recibo contiene el `RequestID`, `RequestedAt`, `CleanupDeadline` y un
indicador `Duplicate` para una solicitud repetida. Un worker que ejecuta
workflows se acoge a la cancelación cooperativa en Native Server 3.42.0 y
posteriores, que anuncia `workflow_cancellation_turn_release`. Un worker que
también ejecuta actividades necesita además
`activity_cancellation_acknowledgement`. En el código de workflow, una espera
duradera de una actividad, un workflow hijo, una condición, un temporizador o
una señal devuelve entonces un `*workflow.CancellationError`. Ejecuta la
limpieza y devuelve ese error. El `CancellationError` contiene el
`RequestID`, el `Reason`, `RequestedAt` y `CleanupDeadline`. Las actividades
observan la cancelación mediante `worker.ErrActivityCancelled`.

Desde la versión 1.5.0, `workflow.Parallel`, `workflow.All` y `workflow.Select`
también reciben la cancelación. Cuando la solicitud llega mientras espera un
grupo de actividades o temporizadores, el Server cancela todos los miembros
abiertos con esa solicitud, y el grupo devuelve el
`*workflow.CancellationError`:

```go
_, err := workflow.Parallel(ctx, reserveStock, chargeCard)
var cancelled *workflow.CancellationError
if errors.As(err, &cancelled) {
	if _, cleanupErr := workflow.CallActivity(ctx, ReleaseHold, input); cleanupErr != nil {
		return "", cleanupErr
	}
	return "", err
}
```

Un grupo que terminó antes de la solicitud devuelve sus resultados, y la
cancelación llega a la siguiente espera. Un grupo de esperas de condición no
puede recibir cancelación, y el Server se niega a entregarla ahí.

Elige qué ocurre con una actividad o un workflow hijo que el workflow está
esperando cuando se cancela:

| Política | Actividad (`ActivityOptions.CancellationPolicy`) | Hijo (`ChildWorkflowOptions.CancellationPolicy`) |
| --- | --- | --- |
| Pedirle que se detenga y continuar de inmediato | `workflow.ActivityCancellationTryCancel` | `workflow.ChildCancellationTryCancel` |
| Esperar a que se haya detenido | `workflow.ActivityCancellationWaitForStop` | `workflow.ChildCancellationWaitForCompletion` |
| Dejarlo en ejecución | `workflow.ActivityCancellationAbandon`, que necesita un `ScheduleToCloseTimeout` finito | `workflow.ChildCancellationAbandon` |

Una política de actividad vacía usa el valor predeterminado del Server. Una
política de hijo vacía deja el hijo en ejecución, como hace
`CallChildWorkflow`.

`ChildWorkflowOptions.ParentClosePolicy` decide qué ocurre con un hijo que
sigue abierto cuando se cierra la ejecución de su padre, sea cual sea la forma
en que se cierre. `workflow.ParentCloseAbandon`, el valor predeterminado, lo
deja en ejecución. `workflow.ParentCloseRequestCancellation` le pide que se
cancele de forma cooperativa, con la solicitud de cancelación y el plazo de
limpieza del padre. `workflow.ParentCloseRequestCancel` lo cancela de
inmediato, y `workflow.ParentCloseTerminate` lo termina. El Server registra
`ParentClosePolicyApplied` en el historial del padre después de su resultado.

```go
result, err := workflow.CallChildWorkflowWithOptions(ctx, ProcessOrder, OrderInput{OrderID: "1042"},
	workflow.ChildWorkflowOptions{CancellationPolicy: workflow.ChildCancellationWaitForCompletion})
```

### Ámbitos de cancelación {#cancellation-scopes}

`workflow.WithCancellationScope` ejecuta una parte de un workflow en un ámbito
que se puede cancelar sin cancelar la ejecución. Las actividades, los
temporizadores y los workflows hijos que se inician en el cuerpo son miembros
del ámbito. Cuando se cancela el ámbito, el Server detiene sus miembros
abiertos, y la espera del cuerpo devuelve un `*workflow.CancellationError` con
`ScopeID` establecido. El workflow continúa después del ámbito:

```go
err := workflow.WithCancellationScope(ctx, workflow.CancellationScopeOptions{}, func(ctx workflow.Context, scope *workflow.CancellationScope) error {
	_, err := workflow.CallChildWorkflowWithOptions(ctx, review, doc,
		workflow.ChildWorkflowOptions{CancellationPolicy: workflow.ChildCancellationTryCancel})
	return err
})
var cancelled *workflow.CancellationError
if errors.As(err, &cancelled) && cancelled.ScopeID != "" {
	return workflow.CallActivity(ctx, publishDraft, doc) // the run goes on
}
```

- `scope.Cancel(ctx, workflow.ScopeCancelOptions{Reason: "..."})` solicita la
  cancelación desde el cuerpo. Un manejador de actualizaciones puede cancelar
  el ámbito en el que espera el workflow con
  `workflow.CurrentCancellationScope(ctx).Cancel`. La cancelación llega a la
  siguiente espera del ámbito: una actividad, un temporizador o un workflow
  hijo abierto, o el siguiente que inicie el cuerpo. `CleanupTimeout` fija el
  presupuesto de limpieza, en segundos enteros de 1 segundo a 1 hora, con 30
  segundos de forma predeterminada.
- Los ámbitos se anidan. Cancelar un ámbito cancela sus ámbitos internos no
  protegidos. Un ámbito abierto con `CancellationScopeOptions{Shielded: true}`
  no se cancela con su padre ni con la ejecución, así que sus miembros se
  ejecutan hasta completarse.
- La cancelación de la ejecución llega a los ámbitos no protegidos como una
  cancelación de ámbito. Después, el `*workflow.CancellationError` propio de
  la ejecución, con un `ScopeID` vacío, llega a la siguiente espera fuera de
  todos los ámbitos. Devuelve ese error para cerrar la ejecución como
  cancelada. En Server 3.75.0, todavía se puede abrir un ámbito después de la
  solicitud, hasta que llega la cancelación de la ejecución. Para ello necesitas
  Go 1.21.3 o posterior. Después de eso, y en los Server anteriores justo después
  de la solicitud, no se abre ningún ámbito nuevo, y `WithCancellationScope`
  devuelve el motivo `cancellation_scope_run_not_active`.
- Los miembros de un ámbito se ejecutan de uno en uno. `workflow.Parallel`,
  `workflow.All` y `workflow.Select` se rechazan dentro de un ámbito. Los workflows hijos admiten cualquier
  política de cancelación.
- Desde la versión 1.17.0, una actividad en un ámbito puede usar
  `ActivityCancellationAbandon` cuando el Server lista `abandon` en
  `cancellation_scopes.activity_cancellation_policies` (Native 3.67.0 y
  posteriores). La cancelación del ámbito deja la actividad en ejecución hasta
  su `ScheduleToCloseTimeout`. Esperarla devuelve su desenlace si el historial
  registró el desenlace antes de que la cancelación se entregara en esa espera,
  y el `*workflow.CancellationError` del ámbito en caso contrario. Un desenlace
  posterior se registra, pero no cambia lo que devolvió la espera. Si la
  ejecución termina mientras la actividad sigue en ejecución, el Server la
  cancela junto con el resto del trabajo abierto de la ejecución. Con un Server
  anterior, la actividad se rechaza con el motivo
  `cancellation_scope_activity_abandon_not_supported`.
- Desde la versión 1.14.0, `workflow.AwaitSignal`, `workflow.AwaitCondition` y
  los futures preparados de señal y de condición se unen al ámbito cuando el
  Server lista `signal_wait` y `condition_wait` como miembros de ámbito (Native
  3.63.0 y posteriores). La cancelación del ámbito cancela una espera abierta y
  su timeout, y la espera devuelve el `*workflow.CancellationError` del ámbito.
  Una espera que ya había retornado conserva su resultado, y una señal que llega
  después de la cancelación se guarda en búfer para el siguiente `AwaitSignal`
  con su nombre. Con un Server anterior, se rechaza una espera que se abriría en
  un ámbito.
- Una vez entregada la cancelación del ámbito, no empieza ningún paso nuevo en él.
  Desde la versión 1.22.0, cada paso posterior dentro del ámbito devuelve de
  inmediato el mismo `*workflow.CancellationError`. Haz la limpieza después del
  ámbito, o en un ámbito con `Shielded` activado.
- Desde la versión 1.22.0, un paso rechazado no es un error en tu workflow. La
  tarea de workflow falla con un `*workflow.CancellationScopeError`, el worker lo
  registra en su log y el Server reintenta la tarea. Un worker que puede ejecutar
  el paso continúa entonces la ejecución. En versiones anteriores, el workflow
  recibía el error, y una saga ejecutaba su compensación.

Los ámbitos necesitan un Server que anuncie `cancellation_scopes` en la
versión 1 (Native 3.58.0 y posteriores) y un worker que haya
negociado la cancelación cooperativa de workflows. Con un Server anterior,
se rechaza abrir un ámbito, con el motivo
`cancellation_scope_execution_not_supported`. Los historiales registrados con
ámbitos se reproducen con `worker.ReplayExport`. `workflowtest` v1.6.0 y
posteriores ejecutan Native 3.58.0, así que ejecutan ámbitos. Consulta
[ámbitos de cancelación](/docs/features/cancel-and-terminate#cancellation-scopes) para
el comportamiento común a todos los SDK.

Para detener una ejecución de inmediato y sin limpieza, cancélala o termínala:

```go
receipt, err := handle.Cancel(ctx, client.CancelOptions{Reason: "customer withdrew the order"})
// or: receipt, err := handle.Terminate(ctx, client.TerminationOptions{Reason: "duplicate order"})
```

`Cancel` cierra la ejecución con el estado `cancelled` y `Terminate` con el
estado `terminated`. Ninguno de los dos ejecuta el código de limpieza del
workflow. `receipt.CommandID` identifica el comando del servidor. El motivo es
opcional, de hasta 1000 caracteres. Una ejecución que ya se cerró se rechaza
con un `*client.Error` cuyo `Code` es `run_not_active`, y una ejecución que ya
no es la actual, con `historical_run_command_rejected`. Consulta
[Cancelar y terminar](../features/cancel-and-terminate.md).

Cuando una ejecución iniciada con `client.StartOptions.TimeoutCleanup` llega a
su plazo de trabajo, su espera devuelve un `*workflow.CancellationError` cuyo
`Cause` es `workflow.CancellationTimeout`; las demás cancelaciones informan de
`workflow.CancellationRequested`. Consulta
[Limpieza activada por plazo](../features/timeouts.md#timeout-cleanup).

## Flujos de salida de workflows {#workflow-streams}

Un flujo de salida de workflow es un registro de salida con nombre, asociado a
una ejecución, que conserva el Server. Desde la versión 1.11.0, el código del
workflow emite a un flujo y los clientes lo leen. [Flujos de salida de
workflows](/docs/polyglot/workflow-streams/) describe el modelo para todos los
SDK.

```go
// In the workflow:
if err := workflow.AppendStream(ctx, "progress", workflow.StreamItem{Payload: map[string]any{"percent": int64(50)}}); err != nil {
	return "", err
}
if err := workflow.CloseStream(ctx, "progress", 0); err != nil {
	return "", err
}
```

El primer append abre el flujo. Cada emisión se registra con la tarea del
workflow, como `SideEffect`, y la reproducción no la vuelve a emitir. Las
claves de idempotencia de los elementos derivan de la identidad de comando de
la tarea y de la posición de la emisión, de modo que una tarea reintentada
conserva sus offsets. Una emisión no espera y no hace avanzar `ctx.Now()`.
`workflow.AppendStreamWithOptions` fija un límite de backlog, y
`workflow.FailStream` termina el flujo con un motivo que ven los lectores. Un
flujo cerrado se conserva durante su retención: cero mantiene el valor
predeterminado del Server de una hora, y el máximo es de 30 días.

Emitir requiere un Server que anuncie `workflow_stream_directives`, es decir,
Native Server 3.62.0 o posterior. Los Servers anteriores descartaban la
emisión, así que en ellos el worker hace fallar la tarea del workflow con
`workflow_stream_directives_unavailable`.

En el cliente, `sdk.WorkflowStream(workflowID, runID, name)` devuelve un handle
sin hacer ninguna solicitud, y `sdk.ListWorkflowStreams` lista los flujos de
una ejecución:

```go
progress, err := sdk.WorkflowStream(handle.WorkflowID, handle.RunID, "progress")
if err != nil {
	return err
}
page, err := progress.Read(ctx, offset, client.WorkflowStreamReadOptions{Wait: 30 * time.Second})
if err != nil {
	return err
}
for _, item := range page.Items {
	var update map[string]any
	if err := item.Decode(&update); err != nil {
		return err
	}
	// apply the update
}
offset = page.NextOffset // store it once the page's effects are durable
```

`Read` devuelve elementos a partir de un offset inclusivo y, con `Wait`, hace
long polling de hasta 60 segundos en busca de nuevos. Cancelar `ctx` cancela
el sondeo. `page.Terminal` indica que el flujo terminó y que la lectura llegó
a su final. Un handle también puede hacer `Describe`, `Append`, `Close` y
`Fail` sobre el flujo. Un append del cliente es un productor externo: da a
sus elementos claves de idempotencia estables para que un append reintentado
conserve sus primeros offsets. El `PayloadReference` de un elemento es una
referencia externa que el SDK transmite sin abrirla.

## Flujos de mensajes {#message-streams}

Un flujo de mensajes es una bandeja de entrada ordenada en una instancia de
workflow. Los productores añaden mensajes con `client.AppendMessage`, y el
código de workflow los recibe con `workflow.ReceiveMessages` o
`workflow.ReceiveMessage`. Una referencia tipada `dw.MessageStream` nombra el
flujo y su tipo de entrada para ambos lados:

```go
var OrderEvents = dw.MessageStream[OrderEvent]("order-events")

// Producer: the message ID is the producer's key for the message.
appended, err := client.AppendMessage(ctx, handle, OrderEvents, "order-event:77", OrderEvent{SKU: "sku-1"})

// Workflow code: wait for the first message, then take up to 10.
messages, err := workflow.ReceiveMessages(ctx, OrderEvents, 10)
```

Cada `workflow.Message` tiene el `StreamName`, el `MessageID`, la `Position` y
el `Input` tipado. Una recepción espera hasta que el flujo tenga un mensaje que
el workflow no ha recibido, y después devuelve hasta el tamaño del lote, de 1 a
100, en orden de posición. `client.MessageAppend` tiene el `RunID`, la
`Position`, la `CursorPosition` y un indicador `Duplicate` para un ID de
mensaje repetido con la misma entrada. Continue-as-new conserva la posición de
cada flujo y los mensajes que la ejecución no recibió. La recepción necesita
un Server que anuncie `message_streams` (Native 3.71.0 y posteriores); sin él,
o en un worker con un `Protector` de cargas útiles, una recepción hace fallar
la tarea de workflow con `message_streams_unavailable`. Un cliente con un
`Protector` rechaza los appends, porque el Server entrega la entrada de los
mensajes al código de workflow sin proteger. Consulta
[Flujos de mensajes](../features/message-streams.md).

## Compensación de sagas {#saga-compensation}

`workflow.Saga` deshace los pasos completados cuando falla un paso posterior.
Registra una compensación después de que su paso hacia delante tenga éxito.
`Compensate` ejecuta las compensaciones en orden inverso al de registro y
devuelve el error que debe devolver el workflow:

```go
saga := workflow.NewSaga(workflow.SagaOptions{})
if _, err := workflow.CallActivity(ctx, BookFlight, trip); err != nil {
	return "", saga.Compensate(ctx, err)
}
saga.AddCompensation("cancel-flight", func(ctx workflow.Context) error {
	_, err := workflow.CallActivity(ctx, CancelFlight, trip)
	return err
})
if _, err := workflow.CallActivity(ctx, ChargeCard, trip); err != nil {
	return "", saga.Compensate(ctx, err)
}
```

Una compensación es código de workflow ordinario, así que la saga no registra
historial propio y se reproduce como una limpieza escrita a mano. Cuando todas
las compensaciones tienen éxito, `Compensate` devuelve el fallo inicial sin
cambios. Cuando una falla, se detiene y devuelve un
`*workflow.SagaCompensationError`; `SagaOptions.ContinueOnError` ejecuta las
compensaciones restantes e informa de todos los fallos. Los `Failures` del
error indican el `Name`, el `RegistrationOrder` (desde 1) y el `Err` de cada
compensación. El error se desenvuelve en el fallo inicial, de modo que la
ejecución falla con el tipo y el mensaje del `*dw.ApplicationError` de ese
fallo. Las compensaciones se ejecutan de una en una.

La compensación también se ejecuta tras una cancelación cooperativa: pasa el
`*workflow.CancellationError` a `Compensate`. Las esperas posteriores se
ejecutan con normalidad, así que las compensaciones pueden llamar a
actividades, y devolver el resultado cierra la ejecución como cancelada.

## Errores {#errors}

- **Fallos de actividad.** Devuelve un `*dw.ApplicationError` para controlar
  cómo cruza un fallo los límites entre procesos. Su `Type`, su `Message`, su
  indicador `NonRetryable` y sus `Details` se notifican al Server, y `Cause`
  sigue disponible para `errors.Is` y `errors.As` dentro del proceso.
  `NonRetryable` se respeta en cualquier punto de una cadena de errores
  envueltos. Los demás errores se notifican con el tipo `GoActivityFailure`.
- **Resultados de actividad.** En el código del workflow, usa `errors.As` para leer un fallo definitivo o un tiempo de espera agotado registrado como `*dw.ActivityError`. Para los fallos de aplicación, `Cause` contiene el tipo portable, el mensaje, el indicador de reintento y los detalles decodificados, y `Causes` enumera las causas portables registradas (`Type` y `Message`), empezando por la causa inmediata. Un tiempo de espera agotado tiene un `TimeoutKind` y un `TimeoutMessage`, y su `Cause` es `nil`. `TimeoutKind` es un `dw.TimeoutKind`, como `dw.TimeoutStartToClose`, `dw.TimeoutScheduleToStart`, `dw.TimeoutScheduleToClose` o `dw.TimeoutHeartbeat`. Para un fallo de aplicación, usa `errors.As` con un destino de tipo `*dw.ApplicationError`, o `dw.IsApplicationErrorType(err, "CardDeclined")` para comprobar su tipo.
- **Resultados de workflows hijos.** Un hijo que se cerró sin completarse
  devuelve `*dw.ChildWorkflowError` con el `WorkflowType`, el `InstanceID` y el
  `RunID` del hijo, un `dw.ClosedReason` y, si el hijo registró un fallo de
  aplicación, ese fallo en `Cause`.
- **Errores de workflow.** Un error devuelto por un workflow hace fallar la
  ejecución. El `*dw.ApplicationError` más interno de la cadena de errores
  envueltos aporta el tipo, el mensaje y los detalles del fallo, y se conserva
  una decisión `NonRetryable` presente en cualquier punto de la cadena.
  Cualquier otro error hace fallar la ejecución con el tipo
  `GoWorkflowFailure` y el texto del error. Un pánico o una discrepancia de
  reproducción hacen fallar la tarea de workflow, no la ejecución: la ejecución
  sigue abierta y un worker corregido puede reanudarla. Antes de v0.34.0, un
  error devuelto que no fuera un `ApplicationError` solo hacía fallar la tarea.
- **Divergencia de reproducción.** `*worker.ShapeMismatch` informa del comando
  escrito y del registrado, la secuencia del historial, la línea del código
  fuente y un `Reason` estable, como `recorded_command_mismatch`,
  `recorded_command_detail_mismatch`, `timer_delay_mismatch` o
  `activity_identity_mismatch`. Las cargas útiles que no se pueden decodificar
  durante la reproducción producen `payload_type_mismatch` con la secuencia
  registrada del historial.
- **Errores del cliente.** Las solicitudes fallidas devuelven `*client.Error`
  con `Operation`, `Endpoint`, `Code`, `StatusCode` y, si lo hay,
  `RetryAfterSeconds`. `Result` devuelve un `*client.Error` cuyo `Code` es
  `failed`, `cancelled` o `terminated` cuando la ejecución no se completó.
- **Errores de registro.** `*worker.RegistrationError` indica los puntos de
  registro en conflicto.

## Causas de fallos de actividad {#activity-failure-causes}

Desde v1.0.0, una actividad puede informar por qué falló con una cadena de causas portables. Asigna un `*dw.FailureCause` como `Cause` del `ApplicationError` que devuelve la actividad, y encadena más causas mediante su propio `Cause`, primero la causa inmediata:

```go
return dw.Unit{}, &dw.ApplicationError{
	Type:    "ledger.limit_exceeded",
	Message: "The ledger limit was exceeded",
	Cause: &dw.FailureCause{
		Type:    "ledger.storage_busy",
		Message: "Storage busy",
		Cause:   &dw.FailureCause{Type: "ledger.connection_reset", Message: "Connection reset"},
	},
}
```

El código de workflow las lee de `ActivityError.Causes`:

```go
var activityErr *dw.ActivityError
if errors.As(err, &activityErr) {
	for _, cause := range activityErr.Causes {
		ctx.Logger().Info("activity failure cause", "type", cause.Type, "message", cause.Message)
	}
}
```

El worker envía causas solo cuando su respuesta de registro anuncia la capacidad `activity_failure_cause_chain`, que requiere el Server nativo 3.54.0 o posterior con `DW_ACTIVITY_FAILURE_CAUSES_ENABLED=true`. Un worker con un protector de payloads no envía ninguna. La lista termina en el primer eslabón que no es un `*dw.FailureCause`, incluido un envoltorio de `fmt.Errorf` o un `errors.Join`, y en la primera causa que no cabe en los límites anunciados. Las cadenas nunca se recortan ni se truncan. Si el Server rechaza la lista, el worker registra el rechazo sin el texto de las causas e informa el mismo fallo una vez más sin causas. Las causas nunca cambian el tipo informado, los detalles ni la decisión de reintento.

Los workers de workflow registran `activity_failure_cause_chain_reader`. Actualízalos antes de activar el ajuste del Server. Una ejecución que guarda causas solo se exporta como sobre portable: `handle.ExportPortableHistory(ctx, client.PortableHistoryOptions{})` lo solicita y lo verifica, y `worker.ReplayExport` lo reproduce. Consulta el orden de despliegue en [Cadenas de causas de fallos de actividad](../failures-and-recovery.md#activity-failure-cause-chains).

## Protección de cargas útiles {#payload-protection}

La protección de cargas útiles sella los valores de negocio con claves que
custodia tu aplicación, de modo que el Server y sus operadores solo almacenan
texto cifrado. Asigna el mismo `payload.Codec` a `client.Config.PayloadCodec` y
a `worker.Config.PayloadCodec`, con el espacio de nombres escrito exactamente
como está registrado en el Server:

```go
keyring, err := payloadcrypto.NewKeyring("2026-12", []payloadcrypto.Key{
	{ID: "2026-06", Bytes: previousKey},
	{ID: "2026-12", Bytes: currentKey},
})
if err != nil {
	return err
}
codec := payload.Codec{Protector: keyring}

sdk, err := client.New(client.Config{
	Endpoint:     os.Getenv("DURABLE_WORKFLOW_SERVER_URL"),
	Token:        os.Getenv("DURABLE_WORKFLOW_AUTH_TOKEN"),
	Namespace:    "payments",
	PayloadCodec: codec,
})
if err != nil {
	return err
}
w := worker.New(&registry, worker.Config{
	Endpoint:     os.Getenv("DURABLE_WORKFLOW_SERVER_URL"),
	Token:        os.Getenv("DURABLE_WORKFLOW_AUTH_TOKEN"),
	Namespace:    "payments",
	TaskQueue:    "payments",
	WorkerID:     "payments-worker-1",
	PayloadCodec: codec,
})
```

- **Claves.** El módulo `payloadcrypto` (`v0.3.0`) proporciona un `Keyring`
  XChaCha20-Poly1305. Cada `payloadcrypto.Key` tiene un `ID` estable (de 1 a
  128 letras, dígitos, `.`, `_`, `:` o `-`) y 32 `Bytes` de clave procedentes
  de tu almacén de secretos. `NewKeyring(writerID, keys)` sella los valores
  nuevos con la clave de escritura y abre los valores sellados con cualquier
  clave del llavero. Un ID de escritura vacío crea un llavero de solo lectura.
- **Rotación.** Construye un llavero nuevo con las claves antiguas y un ID de
  escritura nuevo, y conserva las claves antiguas mientras algún historial
  conservado siga usándolas.
- **Migración.** `Codec.AllowPlainRead` también lee tramas Avro ordinarias
  mientras las ejecuciones existentes pasan a la protección. Las escrituras con
  un `Protector` siempre se protegen.
- **Tu propio protector.** `payload.Protector` tiene los métodos `Seal` y
  `Open` sobre tramas `avro.ProtectedValue`. `payload.Context` vincula cada
  carga útil a su espacio de nombres y a su `payload.Boundary`, como
  `payload.ActivityInput`, y `Context.AssociatedData(keyID)` devuelve los bytes
  autenticados. Los fallos coinciden con `payload.ErrKeyUnavailable`,
  `ErrAuthenticationFailed`, `ErrProtectionRequired` y los demás errores de
  `payload`.
- **Comandos.** Las señales con clave y todas las actualizaciones deben
  prepararse, como se describe en [Señales](#signals) y
  [Actualizaciones](#updates), para que un reintento envíe el texto cifrado
  original. Un worker con manejadores de señales, actualizaciones o consultas
  comprueba que el Server admite señales, actualizaciones y consultas
  protegidas antes de registrarse.

El protector se ejecuta de forma concurrente en los slots del worker, así que
debe ser seguro para el uso concurrente. Consulta [Protege las cargas
útiles](./payload-protection.md) para saber qué abarca la protección y cómo
rotar claves entre SDK.

## Almacenamiento externo de cargas útiles {#external-payload-storage}

Cuando un espacio de nombres tiene almacenamiento externo de cargas útiles, el
Server guarda las cargas grandes en su almacén de objetos y el historial
contiene una referencia. Los workers de Go y `Handle.Result` resuelven las
referencias y verifican su tamaño y su resumen antes de decodificarlas. Con un
`Protector`, los workers guardan en el almacenamiento externo los resultados
protegidos de actividades y workflows que superan el umbral del espacio de
nombres.

Desde la versión 1.6.0, el cliente y el worker pueden almacenar
automáticamente las cargas grandes. Actívalo en cada configuración:

```go
sdk, err := client.New(client.Config{Endpoint: endpoint, Token: token, OffloadLargePayloads: true})
w := worker.New(&registry, worker.Config{Endpoint: endpoint, Token: token, TaskQueue: "orders", OffloadLargePayloads: true})
```

Con `client.Config.OffloadLargePayloads`, las entradas de `Start`,
`StartNamed`, `Signal`, `SignalWithRequestID`, `SignalWithStart`, `Query` y de
las actualizaciones siguen la política del espacio de nombres de
`GET /api/cluster/info`, con las mismas reglas que los clientes de PHP, Python
y Rust:

- Una entrada codificada mayor que `threshold_bytes` se sube y se envía como
  referencia. El tamaño se mide después de cualquier `Protector`. Una entrada
  exactamente en el umbral se queda en línea.
- Mientras la solicitud siga siendo mayor que el límite de carga del Server,
  también se sube la mayor de las entradas restantes.
- La llamada devuelve un `*client.Error` y no envía nada cuando una entrada es
  mayor que el máximo de almacenamiento (`external_payload_oversized`), cuando
  la solicitud no cabe (`payload_too_large`) o cuando una entrada debe
  almacenarse pero el almacenamiento del espacio de nombres no está disponible
  (`external_payload_unavailable`). No hay alternativa en línea.

El cliente lee la política como máximo una vez por minuto. `Query` también lee
un resultado que un worker almacenó por referencia.

Con `worker.Config.OffloadLargePayloads`, los resultados de actividades y
workflows sin proteger que superan el umbral se almacenan de la misma forma.
Desde Go SDK v1.8.0, los resultados grandes de actualizaciones y de efectos
secundarios también se almacenan de la misma forma cuando el servidor informa
Native Server 3.58.0 o posterior
([server#1805](https://github.com/durable-workflow/server/pull/1805)). Con un SDK anterior o
un servidor más antiguo se quedan en línea cuando no están protegidos, porque
Native Server 3.57.0 solo acepta una referencia ahí para una carga protegida
([server#1802](https://github.com/durable-workflow/server/issues/1802)).

Sin la opción, un cliente solo almacena una entrada cuando se lo pides. Llama a
`Offload` sobre una señal o actualización preparada antes del primer `Submit` y guarda el valor
devuelto para cada reintento:

```go
prepared, err := client.PrepareSignal(handle, Approve, Approval{Approved: true}, "approve-1042")
if err != nil {
	return err
}
prepared, err = prepared.Offload(ctx, sdk)
if err != nil {
	return err
}
receipt, err := prepared.Submit(ctx, sdk)
```

Para la reproducción sin conexión, pasa los bytes
almacenados en `ReplayOptions.ExternalPayloads`, con el ID de referencia como
clave; la reproducción no realiza solicitudes de red.

## Reproducción {#replay}

Reproduce el historial exportado con el código actual antes de desplegar un
cambio en un workflow. Exporta una ejecución con `dw workflow:history-export` o
`workflowtest` y, después, reproduce un directorio de exportaciones:

```go
var registry worker.Registry
if err := worker.RegisterWorkflow(&registry, ProcessOrder, processOrder); err != nil {
	return err
}
root, err := os.OpenRoot("testdata/histories")
if err != nil {
	return err
}
defer root.Close()
if err := worker.ReplayDirectory(ctx, &registry, root.FS()); err != nil {
	return err
}
```

`worker.ReplayExport` reproduce una exportación del historial de Native, y
`worker.ReplayContinuation` reproduce una ejecución continuada con la entrada
registrada de su sucesora. El reproductor sin conexión usa el mismo comparador
de comandos y el mismo registro que el worker en vivo, y se ejecuta con un
plazo de 30 segundos cuando `ctx` no tiene ninguno.

`ReplayExportWithOptions`, `ReplayDirectoryWithOptions` y
`ReplayContinuationWithOptions` aceptan un `worker.ReplayOptions`:

| Campo | Propósito |
| --- | --- |
| `MaxBundleBytes` | La exportación más grande que se acepta, 64 MiB si es cero. Una exportación mayor devuelve `*worker.ExportTooLarge`. |
| `SigningKey` | Exige una firma válida en las exportaciones portables. |
| `PayloadCodec`, `PayloadNamespace` | Abren las cargas útiles protegidas. Toma el espacio de nombres de una configuración de confianza, por ejemplo con un llavero `payloadcrypto` de solo lectura. |
| `ExternalPayloads` | Los bytes almacenados de las cargas útiles referenciadas, con el ID de referencia como clave. |
| `ConditionBindings` | Asocian una condición registrada por otro SDK con un predicado de Go. |

El paquete experimental `worker/interop` reproduce historiales registrados por
otro SDK mientras se porta un workflow a Go: `interop.ReplayActivity` e
`interop.ReplayChildWorkflow` comparan argumentos Avro posicionales,
`interop.RecordedVersion` lee un marcador de versión registrado e
`interop.ConditionBinding` rellena `ReplayOptions.ConditionBindings`. Úsalos
solo en workflows registrados para la reproducción sin conexión.

## Métricas y registros {#metrics}

Asigna un `metrics.Recorder` a `client.Config.Metrics` y a
`worker.Config.Metrics`. Recibe los contadores compartidos del
cliente y del worker y los histogramas en segundos:

- `durable_workflow_client_requests` y
  `durable_workflow_client_request_duration_seconds`, con las etiquetas
  `method`, `route`, `plane`, `status_code` y `outcome`
- `durable_workflow_worker_polls`,
  `durable_workflow_worker_poll_duration_seconds`,
  `durable_workflow_worker_tasks` y
  `durable_workflow_worker_task_duration_seconds`, con las etiquetas
  `task_kind`, `task_queue` y `outcome`
- `durable_workflow_worker_task_schedule_to_start_seconds`, con las etiquetas
  `task_kind` y `task_queue`
- `durable_workflow_worker_sticky_cache`, con las etiquetas `task_queue` y
  `outcome` (`hit`, `miss`, `eviction` o `forced_cold_replay`), desde la
  versión 1.13.0 con la [ejecución sticky](#sticky-execution)

Las rutas son plantillas acotadas, como
`/workflows/{workflow_id}/runs/{run_id}`. Mantén acotados los nombres de las
colas de tareas para controlar la cardinalidad de las etiquetas. Deja `Metrics`
en nil para desactivar el registro de métricas. El paquete `metrics` exporta
los nombres como constantes, como `metrics.WorkerTasks`. Incrusta
`metrics.NoopRecorder` para implementar solo los métodos que necesites. Un
recorder debe ser seguro para el uso concurrente.

El módulo `otel` (`v0.4.0`) informa de los mismos instrumentos a un medidor de
OpenTelemetry:

```go
recorder, err := dwotel.NewRecorder(provider.Meter("durable-workflow"))
if err != nil {
	return err
}
clientConfig.Metrics = recorder
workerConfig.Metrics = recorder
```

El ejemplo importa `go.durable-workflow.com/sdk/otel` como `dwotel`.

El cliente y el worker aceptan un `*slog.Logger`. Los registros de fallos de
tareas del worker incluyen la identidad de la tarea y un código de fallo
tipado, no el texto del error, que podría contener valores de las cargas
útiles. Usa `ctx.Logger()` en el código de workflows y manejadores, y
`worker.ActivityLogger(ctx)` en las actividades.

## Trazas {#tracing}

Para vincular una solicitud del cliente con la traza de tu aplicación, adjunta
un trace parent W3C a su contexto:

```go
ctx = tracecontext.WithTraceParent(ctx, "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01")
handle, err := client.Start(ctx, sdk, ProcessOrder, options, input)
```

El cliente envía un trace parent de la versión 00 con los inicios, las señales,
las actualizaciones y las solicitudes de cancelación cuando Native Server tiene
el contexto de traza activado (`DW_OBSERVABILITY_CONTEXT_ENABLED=true`). Native
3.40.0 añadió los inicios, las señales y las actualizaciones, y 3.41.0 añadió
la cancelación. Un valor no válido borra el parent.
`tracecontext.TraceParent(ctx)` lo vuelve a leer y
`tracecontext.ValidTraceParent` comprueba uno.

Cuando el Server proporciona contexto de traza, `worker.ActivityLogger(ctx)`
añade `trace_id` y `trace_parent_span_id` del contexto de inicio de la
ejecución, y los registros de workflow en vivo llevan los mismos
identificadores.

El módulo `otel` (`v0.4.0`) crea un span para cada tarea de workflow y cada intento de actividad. Pon su interceptor el primero en `worker.Config.Interceptors`:

```go
tracing, err := dwotel.NewTracingInterceptor(provider.Tracer("durable-workflow"))
if err != nil {
	return err
}
workerConfig.Interceptors = []worker.Interceptor{tracing}
```

Los spans se llaman `durable.workflow.task` y `durable.activity.attempt` y llevan los mismos atributos identificadores que los SDK de PHP, Python y Rust, nunca payloads ni textos de error. El padre de un span es el trace parent de la ejecución cuando el Server lo proporcionó; si no, el span inicia una traza nueva. El contexto del callback de la actividad lleva el span del intento.

Para crear en su lugar spans de tareas de workflow con tu propio tracer,
define `worker.Config.StartWorkflowTrace`. Recibe un `worker.WorkflowTrace`
con el `TraceParent` de la ejecución y el `CommandTraceParent` de la señal, la
actualización o la cancelación que despertó la tarea, y puede devolver una
función que finaliza el span. El hook está marcado como `Experimental:` porque
los spans de tarea integrados podrían sustituirlo.

## Probar workflows en proceso {#in-process-tests}

`worker.RunWorkflowInProcess` ejecuta un workflow mediante el motor de
reproducción del worker con un reloj virtual y las actividades simuladas de tu
registro. Los temporizadores saltan a su hora programada, y la ejecución
devuelve un historial que puedes reproducir:

```go
var registry worker.Registry
if err := worker.RegisterWorkflow(&registry, ProcessOrder, processOrder); err != nil {
	t.Fatal(err)
}
if err := worker.RegisterActivity(&registry, ChargeCard, fakeCharge); err != nil {
	t.Fatal(err)
}
start := time.Date(2026, 12, 1, 9, 0, 0, 0, time.UTC)
run, err := worker.RunWorkflowInProcess(t.Context(), &registry, ProcessOrder, OrderInput{OrderID: "1042"}, start)
if err != nil {
	t.Fatal(err)
}
if err := worker.ReplayExport(t.Context(), &registry, run.History); err != nil {
	t.Fatal(err)
}
```

`run.Result` es el resultado tipado. Cuando el workflow devuelve un error, la
llamada lo devuelve junto con el historial de la ejecución fallida. Admite
actividades correctas con las opciones predeterminadas, actividades locales
correctas y temporizadores secuenciales. La simulación de una actividad local
se ejecuta una vez, y el historial la registra como lo hace Native. Una
simulación ausente, una simulación fallida u otro comando devuelven un error
con el historial registrado hasta ese momento. Da a cada prueba paralela su
propio `Registry`.

## Pruebas con un servidor de desarrollo {#testing}

El módulo `workflowtest` (`v1.19.16`) inicia para cada prueba un servidor de
desarrollo `dw` aislado, con un puerto de loopback libre, sus propios datos
SQLite y un token nuevo. En el primer uso descarga y verifica la CLI 2.39.0
fijada, cuyo servidor incluye Native Server 3.74.0:

```go
server := workflowtest.StartDevServer(t)
cfg := client.Config{Endpoint: server.Endpoint(), Token: server.Token()}
```

`server.ExportHistory(ctx, workflowID, runID)` captura una ejecución como una
exportación del historial para `worker.ReplayExport`. `server.Restart(t)` detiene
el servidor y lo vuelve a iniciar en el mismo lugar, con la misma dirección y
los mismos datos, para que una prueba pueda comprobar que una ejecución
sobrevive a un reinicio del Server.

## Comprobar el código de workflow con workflowcheck {#workflowcheck}

El módulo `analyzer` (`v0.2.0`) proporciona `workflowcheck`, un analizador de
`go vet` para código de workflow no seguro para la reproducción. Compílalo y
ejecútalo sobre tus paquetes de workflows:

```sh
go install go.durable-workflow.com/sdk/analyzer/cmd/workflowcheck@v0.2.0
go vet -vettool="$(go env GOPATH)/bin/workflowcheck" ./workflows/...
```

Comprueba las funciones cuyo primer parámetro es un `workflow.Context` o un
`workflow.ReadOnlyContext`, y las llamadas que hacen dentro del paquete, en
busca de hora del reloj del sistema, valores aleatorios, iteración sobre
mapas, goroutines y canales, y E/S habitual de sistema de archivos, HTTP y
bases de datos. También detecta operaciones duraderas en manejadores de solo
lectura, predicados de condición y callbacks de `SideEffect`. Un paquete sin
funciones de workflow produce un diagnóstico, de modo que una selección de
paquetes errónea se ve en CI. El código al que se llega mediante despacho
dinámico o desde otro paquete sigue necesitando revisión y pruebas de
reproducción. `analyzer.WorkflowCheck` es el `*analysis.Analyzer` para tu
propio driver.

## Estabilidad de la API {#api-stability}

El SDK de Go sigue el versionado semántico. En v1, los identificadores
exportados conservan su significado, salvo aquellos cuya documentación tiene un
párrafo `Experimental:`, que pueden cambiar en una versión menor:

- el paquete `worker/interop`
- `workflow.ErrSelectionLost`
- `worker.Config.StartWorkflowTrace` y `worker.WorkflowTrace`
- `worker.ShapeMismatch.ConformanceReport` y `worker.ShapeMismatchReport`

Las opciones son una sola struct, y las operaciones que normalmente no
necesitan ninguna tienen una forma corta y una forma `WithOptions`. Las
duraciones son `time.Duration`. Los valores del Server que pertenecen a un
conjunto cerrado son cadenas tipadas con constantes: `dw.RunStatus`,
`dw.ClosedReason` y `dw.TimeoutKind`. `metrics.Recorder` y `payload.Protector`
no ganarán métodos; las capacidades posteriores llegan como interfaces
opcionales. [Actualizar a v1](https://github.com/durable-workflow/sdk-go/blob/v1.0.0/docs/upgrading-to-v1.md)
enumera todos los cambios desde v0.33.

## Todavía no admitido {#not-yet-supported}

La versión 1.21.0 no ofrece:

- selección de la primera finalización sobre más de dos futures, o sobre pares
  distintos de los que lista `workflow.Select`
- esperas de condición en un grupo con otros tipos, o grupos de esperas de
  condición en un workflow que tiene manejadores de actualizaciones
- entrega de cancelación a un grupo que contiene un workflow hijo, o a una
  selección con un hijo o una señal
- el registro de atributos de búsqueda; consulta
  [Atributos de búsqueda](../features/search-attributes.md)

Cada funcionalidad se incorpora a esta guía cuando está disponible en la rama
principal del SDK.

## Integración con Laravel Go {#laravel-go}

La [integración con Laravel Go](https://github.com/durable-workflow/sdk-go/releases/tag/integrations/laravel/v0.14.0) conecta una aplicación Laravel Go con Durable Workflow. Requiere Go 1.27 o posterior. Crea una aplicación, revisa los cambios del instalador y aplícalos.

```sh
laravel new --go my-app
cd my-app
go run go.durable-workflow.com/sdk/integrations/laravel/cmd/install@v0.14.0 --dry-run
go run go.durable-workflow.com/sdk/integrations/laravel/cmd/install@v0.14.0
```

El instalador registra el paquete y crea una función `durable.Register` para tus workflows y actividades. Añade allí los manejadores y [configura la base de datos de la aplicación Laravel](https://laravel.com/go/docs/installation#databases-and-migrations). Inicia el servidor local de Durable Workflow en una terminal.

```sh
dw server:start-dev
```

Inicia Laravel desde el directorio de la aplicación en una segunda terminal.

```sh
laravel dev
```

La integración lee las [variables de entorno compartidas por los SDK](./sdk-environment.md). Laravel inicia el worker y lo vuelve a cargar cuando cambia el código Go. Al apagarse, el worker deja de consultar la cola y da tiempo a que termine el trabajo en curso. La cola de tareas predeterminada es `default`. Consulta la [configuración manual](https://github.com/durable-workflow/sdk-go/tree/integrations/laravel/v0.14.0/integrations/laravel#manual-setup) y el [ejemplo de aprobación](https://github.com/durable-workflow/sdk-go/tree/integrations/laravel/v0.14.0/integrations/laravel/examples/approval) para las credenciales locales, la inicialización personalizada y los manejadores de solicitudes.

Usa un enlace de señal firmado para las aprobaciones enviadas por correo electrónico. Al abrirlo se muestra un formulario de confirmación. Si se envía varias veces, se registra una sola señal en la ejecución seleccionada. [Enlaces de señal firmados](https://github.com/durable-workflow/sdk-go/blob/integrations/laravel/v0.14.0/integrations/laravel/README.md#signed-signal-links)

## Lecturas adicionales {#further-reading}

- [Sitio del SDK de Go](https://go.durable-workflow.com/)
- [Código fuente y README del SDK de Go](https://github.com/durable-workflow/sdk-go)
- [Índice de capacidades](/docs/capabilities/)
- [Protocolo de workers](./worker-protocol.md)
- [Protocolo Avro Value](./avro-value-protocol.md)
- [Neutralidad de los SDK](/docs/sdk-neutrality/)
