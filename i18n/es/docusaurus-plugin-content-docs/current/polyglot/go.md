---
sidebar_position: 6
title: SDK de Go (versión preliminar)
description: Prueba la versión preliminar del SDK de Go para Durable Workflow, su API tipada de workflows, actividades, señales, consultas y actualizaciones, y lo que admite hoy.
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

# SDK de Go (versión preliminar)

:::caution Versión preliminar

El SDK de Go `v0.35.0` es una versión preliminar para desarrollo y evaluación. Su API está congelada para v1: las versiones posteriores mantienen estas firmas, salvo los identificadores documentados como `Experimental:`. [Actualizar a v1](https://github.com/durable-workflow/sdk-go/blob/v0.35.0/docs/upgrading-to-v1.md) enumera los cambios desde v0.33. Se cumplen los requisitos de calificación para salir de la fase preliminar: las pruebas de replay entre versiones, de recuperación ante errores de decodificación y del ciclo de vida de workers con el SDK instalado. [Calificación de la versión preliminar](https://github.com/durable-workflow/sdk-go/issues/1#issuecomment-7640612456) · [Trabajo restante para v1](https://github.com/durable-workflow/sdk-go/issues/245).

:::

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

Usa el [índice de capacidades de 2.0](/docs/capabilities/) para comparar los
SDK. Esta página solo cubre lo que el SDK de Go admite hoy.

## Paquetes {#packages}

| Ruta de importación | Contenido |
| --- | --- |
| `go.durable-workflow.com/sdk` | Referencias tipadas (`Workflow`, `Activity`, `Signal`, `Query`, `Update`), `Unit` y `ApplicationError`. El nombre del paquete es `durableworkflow`; los ejemplos lo importan como `dw`. |
| `go.durable-workflow.com/sdk/workflow` | Operaciones de workflow seguras para la reproducción y `workflow.Context`. |
| `go.durable-workflow.com/sdk/worker` | El registro, el `Worker` gestionado, las utilidades para actividades y el reproductor sin conexión. |
| `go.durable-workflow.com/sdk/client` | Inicio de ejecuciones y envío de señales, consultas, actualizaciones y solicitudes de cancelación. El cliente nunca importa código de worker. |
| `go.durable-workflow.com/sdk/metrics` | La interfaz `Recorder` y los nombres de métricas compartidos. |
| `go.durable-workflow.com/sdk/payload` | `Codec` y la interfaz `Protector` para la protección de cargas útiles. |
| `go.durable-workflow.com/sdk/payloadcrypto` | Un módulo independiente con un llavero XChaCha20-Poly1305 para `payload.Codec`. |
| `go.durable-workflow.com/sdk/otel` | Un módulo independiente que adapta un medidor de OpenTelemetry a `metrics.Recorder`. |
| `go.durable-workflow.com/sdk/workflowtest` | Un módulo independiente que inicia un servidor de desarrollo aislado para las pruebas. |

El módulo principal solo depende de la biblioteca estándar de Go. Las cargas
útiles usan el formato Avro `Value` compartido, así que un worker de Go
intercambia entradas y resultados con workers de PHP, Python y Rust.

## Instalación {#install}

Instala la versión preliminar publicada desde tu módulo de Go:

```sh
go get go.durable-workflow.com/sdk@v0.35.0
```

## Ejecutar el primer workflow {#run-from-source}

Necesitas Go 1.26 o 1.27, `curl` y la
[CLI de Durable Workflow](./cli.mdx), que proporciona el servidor de desarrollo.
Usa la CLI 2.17.0 para este ejemplo. Inicia el servidor en
un terminal con un archivo de token privado:

```sh
workdir=$(mktemp -d)
printf '%s\n' "$workdir"
(umask 077; openssl rand -hex 24 > "$workdir/token")
dw server:start-dev --host=127.0.0.1 --port=0 --db=sqlite \
  --data-dir="$workdir/data" --token-file="$workdir/token"
```

En una segunda terminal, abre un directorio vacío. Sustituye `PORT` por el puerto que anuncia el servidor y `/path/to/workdir` por el directorio que imprime la primera terminal:

```sh
curl -fsSLo main.go https://raw.githubusercontent.com/durable-workflow/sdk-go/v0.35.0/examples/firstworkflow/main.go
go mod init hello-workflow
go get go.durable-workflow.com/sdk@v0.35.0
DW_ENDPOINT="http://127.0.0.1:PORT" DW_AUTH_TOKEN="$(cat /path/to/workdir/token)" go run .
```

El ejemplo registra un worker de Go, inicia una ejecución, completa su tarea de
workflow e imprime `Hello, Durable Workflow!`.

La [guía de inicio rápido del repositorio](https://github.com/durable-workflow/sdk-go/tree/v0.35.0#run-your-first-workflow) también explica cómo ejecutar el ejemplo desde una copia local del repositorio.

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
| `workflow.CallActivityWithOptions(ctx, ref, input, options)` | Define la cola, los tiempos límite y la política de reintentos de la actividad para esta llamada. |
| `workflow.CallChildWorkflow(ctx, ref, input)` | Inicia un workflow hijo en la cola del padre y espera su resultado tipado. |
| `workflow.Sleep(ctx, duration)` | Espera en un temporizador duradero. La duración es un número entero positivo de segundos. |
| `workflow.AwaitSignal(ctx, ref)` | Espera la siguiente entrada de una señal. |
| `workflow.AwaitCondition(ctx, options, predicate)` | Espera hasta que un predicado sobre el estado del workflow sea verdadero, con un tiempo de espera opcional. |
| `workflow.SideEffect(ctx, callback)` | Registra una vez un valor no determinista y lo reutiliza en la reproducción. |
| `workflow.Patched(ctx, changeID)` | Reproduce una decisión de parche registrada. La activación gradual requiere un servidor nativo que negocie el protocolo 1.24. |
| `workflow.ContinueAsNew(ctx, input)` | Cierra la ejecución e inicia una ejecución nueva del mismo workflow en la misma cola. |
| `ctx.Now()` | Devuelve la hora reproducida del workflow. |
| `workflow.WithValue(ctx, key, value)` | Adjunta un valor con ámbito de workflow que los manejadores de señales y actualizaciones pueden leer. |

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
	return workflow.CallActivity(ctx, ChargeCard, ChargeInput{OrderID: input.OrderID})
}
```

Devuelve de inmediato el error de cada operación duradera. El SDK lo usa para
suspender el workflow en esa operación y reanudarlo en la siguiente tarea.

El código de workflow debe ser determinista. Lee la hora con `ctx.Now()`, genera
valores aleatorios dentro de `workflow.SideEffect` y realiza la E/S en
actividades. No inicies goroutines, no uses canales ni `select` entre
operaciones duraderas y no leas el reloj del sistema. El worker es dueño de las
goroutines de cada tarea de workflow y reproduce la tarea en frío a partir del
historial.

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

Los grupos paralelos y la selección de la primera finalización se admiten en parte. Consulta [Todavía no admitido](#not-yet-supported) para ver las limitaciones restantes.

## Actividades {#activities}

Desde Native Server 3.35.0, las actividades remotas recién programadas sin plazo de inicio a fin, de programación a fin ni de heartbeat tienen un plazo predeterminado de una hora por intento. Consulta la [configuración del namespace y las reglas de plazos](./activity-options.md#default-remote-activity-deadline).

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
- **Cancelación y plazos.** El contexto de la actividad termina cuando se
  detiene el intento. `context.Cause(ctx)` indica el motivo:
  `worker.ErrActivityCancelled` cuando el Server cancela el intento,
  `worker.ErrActivityWorkerLost` cuando el Server rechaza la reclamación del
  worker, `worker.ErrWorkerShutdown` cuando el worker se detiene, o un
  `*worker.ActivityTimeoutError` con el `Kind` del tiempo de espera.
- **Reintentos y tiempos de espera.** Usa `workflow.CallActivityWithOptions(ctx, ref, input, options)` para definir la cola, los tiempos límite y la política de reintentos. Los tiempos de espera y los intervalos entre reintentos se indican en segundos enteros.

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

`Config` también acepta `Namespace` (de forma predeterminada
`default`), un `HTTPClient`, un `Logger` (`*slog.Logger`), un registrador
`Metrics` y `WorkflowWarningAfter`, que registra una advertencia cuando el
código de workflow se ejecuta durante más de cinco segundos sin llegar a una
operación duradera.

Reutilizar un `WorkerID` sustituye el fence de la encarnación anterior en el
mismo espacio de nombres. Para scripts y pruebas, `worker.Register` devuelve un
`Registration` cuyos métodos `RunOneWorkflow`, `RunOneActivity` y `RunOneQuery`
procesan una tarea cada uno, y `Deregister` lo libera.

Usa `worker.RegisterWorkflowWithOptions` con
`WorkflowRegistrationOptions{Revision: ...}` para asignar a un workflow una
revisión de reproducción definida por ti. Las mismas opciones incluyen
`Aliases`. Conserva la revisión cuando una
compilación equivalente mueve o vuelve a compilar el workflow, y cámbiala
después de un cambio intencionado en su comportamiento de reproducción.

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

Si una solicitud falla, `*client.UpdateRequestError` conserva el `RequestID`
para que puedas reintentar el mismo envío. Una actualización fallida devuelve
`*client.UpdateFailedError` con `FailureID` y `FailureMessage`. Cuando el
worker no puede decodificar la entrada de una actualización nueva, hace fallar
esa actualización con `update_argument_decode_failed` antes de llamar al
manejador, y la ejecución continúa.

## Cancelación {#cancellation}

Solicita desde el cliente la cancelación cooperativa de una ejecución
seleccionada:

```go
receipt, err := handle.RequestCancellation(ctx, client.CancellationOptions{
	Reason:         "customer cancelled",
	CleanupTimeout: 30 * time.Second,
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
limpieza y devuelve ese error. Define `CancellationPolicy` en
`workflow.ActivityOptions` o `workflow.ChildWorkflowOptions` para elegir si el
workflow espera a que la actividad o el hijo se detengan. Las actividades
observan la cancelación mediante `worker.ErrActivityCancelled`.

Para detener una ejecución de inmediato y sin limpieza, termínala:

```go
receipt, err := handle.Terminate(ctx, client.TerminationOptions{Reason: "duplicate order"})
```

La ejecución se cierra con el estado `terminated` y `receipt.CommandID`
identifica el comando del servidor. El motivo es opcional, de hasta 1000
caracteres. Una ejecución que ya se cerró se rechaza con un `*client.Error`
cuyo `Code` es `run_not_active`, y una ejecución que ya no es la actual, con
`historical_run_command_rejected`.

## Errores {#errors}

- **Fallos de actividad.** Devuelve un `*dw.ApplicationError` para controlar
  cómo cruza un fallo los límites entre procesos. Su `Type`, su `Message`, su
  indicador `NonRetryable` y sus `Details` se notifican al Server, y `Cause`
  sigue disponible para `errors.Is` y `errors.As` dentro del proceso.
  `NonRetryable` se respeta en cualquier punto de una cadena de errores
  envueltos. Los demás errores se notifican con el tipo `GoActivityFailure`.
- **Resultados de actividad.** En el código del workflow, usa `errors.As` para leer un fallo definitivo o un tiempo de espera agotado registrado como `*dw.ActivityError`. Para los fallos de aplicación, `Cause` contiene el tipo portable, el mensaje, el indicador de reintento y los detalles decodificados. Un tiempo de espera agotado tiene un `TimeoutKind` y su `Cause` es `nil`. Para un fallo de aplicación, usa `errors.As` con un destino de tipo `*dw.ApplicationError`.
- **Errores de workflow.** Un error devuelto por un workflow hace fallar la
  ejecución. Un `*dw.ApplicationError` en cualquier punto de la cadena de
  errores envueltos aporta el tipo, el mensaje, la decisión de reintento y los
  detalles del fallo. Cualquier otro error hace fallar la ejecución con el tipo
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

`worker.ReplayExport` reproduce una exportación del historial de Native. El
reproductor sin conexión usa el mismo comparador de comandos y el mismo
registro que el worker en vivo, y `ReplayOptions.MaxBundleBytes` limita el
tamaño de la exportación.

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

Las rutas son plantillas acotadas, como
`/workflows/{workflow_id}/runs/{run_id}`. Mantén acotados los nombres de las
colas de tareas para controlar la cardinalidad de las etiquetas. Deja `Metrics`
en nil para desactivar el registro de métricas. El módulo `otel` proporciona
`NewRecorder` para un medidor de OpenTelemetry.

El cliente y el worker aceptan un `*slog.Logger`. Los registros de fallos de
tareas del worker incluyen la identidad de la tarea y un código de fallo
tipado, no el texto del error, que podría contener valores de las cargas
útiles.

## Pruebas con un servidor de desarrollo {#testing}

El módulo `workflowtest` inicia para cada prueba un servidor de desarrollo `dw`
aislado y con versión fijada, con un puerto de loopback libre, sus propios datos
SQLite y un token nuevo:

```go
server := workflowtest.StartDevServer(t)
cfg := client.Config{Endpoint: server.Endpoint(), Token: server.Token()}
```

`server.ExportHistory(ctx, workflowID, runID)` captura una ejecución como una
exportación del historial para `worker.ReplayExport`.

## Todavía no admitido {#not-yet-supported}

La versión preliminar todavía no ofrece:

- grupos paralelos de workflows hijos, ni grupos mixtos o anidados.
  `workflow.Parallel` agrupa actividades, temporizadores o esperas de
  condición de un mismo tipo, y `workflow.All` agrupa actividades preparadas.
- selección de la primera finalización distinta de un future de actividad
  frente a un future de temporizador en `workflow.Select`
- grupos paralelos ni selección en un workflow que tiene manejadores de
  actualizaciones o recibe cancelación
- actividades locales
- un asistente de compensación de sagas. Captura el error de la actividad o del
  workflow hijo y ejecuta tú mismo las compensaciones.
- signal-with-start, ni enviar señales a otro workflow desde código de workflow
- operaciones de servicio entre namespaces
- operaciones de listado, redrive y uso de versiones en el cliente
- descarga automática a almacenamiento externo de payloads. Llama a `Offload`
  en una señal o actualización preparada para almacenar su entrada.
- spans de trazado integrados para tareas e intentos.
  `Config.StartWorkflowTrace` pasa el contexto de traza de la
  reclamación de un workflow a tu propio tracer.
- Workflow Streams, programaciones, sesiones de worker ni ejecución sticky

Cada funcionalidad se incorpora a esta guía cuando está disponible en la rama
principal del SDK.

## Integración con Laravel Go {#laravel-go}

La [versión preliminar de la integración con Laravel Go](https://github.com/durable-workflow/sdk-go/releases/tag/integrations/laravel/v0.10.0) conecta una aplicación Laravel Go con Durable Workflow. Requiere Go 1.27 o posterior. Crea una aplicación, revisa los cambios del instalador y aplícalos.

```sh
laravel new --go my-app
cd my-app
go run go.durable-workflow.com/sdk/integrations/laravel/cmd/install@v0.10.0 --dry-run
go run go.durable-workflow.com/sdk/integrations/laravel/cmd/install@v0.10.0
```

El instalador registra el paquete y crea una función `durable.Register` para tus workflows y actividades. Añade allí los manejadores y [configura la base de datos de la aplicación Laravel](https://laravel.com/go/docs/installation#databases-and-migrations). Inicia el servidor local de Durable Workflow en una terminal.

```sh
dw server:start-dev
```

Inicia Laravel desde el directorio de la aplicación en una segunda terminal.

```sh
laravel dev
```

La integración lee las [variables de entorno compartidas por los SDK](./sdk-environment.md). Laravel inicia el worker y lo vuelve a cargar cuando cambia el código Go. Al apagarse, el worker deja de consultar la cola y da tiempo a que termine el trabajo en curso. La cola de tareas predeterminada es `default`. Consulta la [configuración manual](https://github.com/durable-workflow/sdk-go/tree/integrations/laravel/v0.10.0/integrations/laravel#manual-setup) y el [ejemplo de aprobación](https://github.com/durable-workflow/sdk-go/tree/integrations/laravel/v0.10.0/integrations/laravel/examples/approval) para las credenciales locales, la inicialización personalizada y los manejadores de solicitudes.

Usa un enlace de señal firmado para las aprobaciones enviadas por correo electrónico. Al abrirlo se muestra un formulario de confirmación. Si se envía varias veces, se registra una sola señal en la ejecución seleccionada. [Enlaces de señal firmados](https://github.com/durable-workflow/sdk-go/blob/integrations/laravel/v0.10.0/integrations/laravel/README.md#signed-signal-links)

## Lecturas adicionales

- [Sitio del SDK de Go](https://go.durable-workflow.com/)
- [Código fuente y README del SDK de Go](https://github.com/durable-workflow/sdk-go)
- [Índice de capacidades de 2.0](/docs/capabilities/)
- [Protocolo de workers](./worker-protocol.md)
- [Protocolo Avro Value](./avro-value-protocol.md)
- [Neutralidad de los SDK](/docs/sdk-neutrality/)
