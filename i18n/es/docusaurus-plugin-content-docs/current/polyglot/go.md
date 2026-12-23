---
sidebar_position: 6
title: SDK de Go
description: Instala el SDK de Go, ejecuta y prueba un worker, y descubre qué cambia respecto a los demás lenguajes.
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

Si estás empezando, haz primero el [Inicio
rápido](/docs/quickstart/#choose-one-language) y [Tu segundo
workflow](/docs/second-workflow/), ambos en Go. Esta página contiene un worker
completo para un servicio real y explica qué es diferente en Go. La
[documentación de Go](https://go.durable-workflow.com/) contiene todas las
funciones y todos los tipos.

## Instalar {#install}

```sh
%%artifact.goGetCommand%%
```

El SDK necesita Go 1.26 o posterior.

## Conectar y ejecutar un worker {#worker}

El SDK no lee variables de entorno por sí mismo. Léelas en tu programa, con los
[nombres que usan todos los SDK](./sdk-environment.md):

```go title="main.go"
package main

import (
	"context"
	"errors"
	"fmt"
	"log"
	"os"
	"os/signal"
	"syscall"
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/client"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	OrderID string `json:"order_id"`
}

var (
	ProcessOrder = dw.Workflow[Order, string]("orders.process")
	Ship         = dw.Activity[Order, string]("orders.ship")
)

func processOrder(ctx workflow.Context, order Order) (string, error) {
	return workflow.CallActivityWithOptions(ctx, Ship, order, workflow.ActivityOptions{
		StartToCloseTimeout: 30 * time.Second,
		RetryPolicy: &workflow.ActivityRetryPolicy{
			MaxAttempts: 5,
			Backoff:     []time.Duration{2 * time.Second},
		},
	})
}

func ship(ctx context.Context, order Order) (string, error) {
	return "label for " + order.OrderID, nil
}

func main() {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	if len(os.Args) > 1 && os.Args[1] == "start" {
		if err := start(ctx); err != nil {
			log.Fatal(err)
		}
		return
	}

	var registry worker.Registry
	if err := errors.Join(
		worker.RegisterWorkflow(&registry, ProcessOrder, processOrder),
		worker.RegisterActivity(&registry, Ship, ship),
	); err != nil {
		log.Fatal(err)
	}
	host, err := os.Hostname()
	if err != nil {
		log.Fatal(err)
	}
	w := worker.New(&registry, worker.Config{
		Endpoint:  os.Getenv("DURABLE_WORKFLOW_SERVER_URL"),
		Token:     os.Getenv("DURABLE_WORKFLOW_AUTH_TOKEN"),
		Namespace: os.Getenv("DURABLE_WORKFLOW_NAMESPACE"), // "default" if empty
		TaskQueue: "orders",
		WorkerID:  "orders-" + host,
	})
	if err := w.Run(ctx); err != nil && !errors.Is(err, context.Canceled) {
		log.Fatal(err)
	}
}

func start(ctx context.Context) error {
	sdk, err := client.New(client.Config{
		Endpoint:  os.Getenv("DURABLE_WORKFLOW_SERVER_URL"),
		Token:     os.Getenv("DURABLE_WORKFLOW_AUTH_TOKEN"),
		Namespace: os.Getenv("DURABLE_WORKFLOW_NAMESPACE"),
	})
	if err != nil {
		return err
	}
	handle, err := client.Start(ctx, sdk, ProcessOrder, client.StartOptions{
		WorkflowID: "order-1042",
		TaskQueue:  "orders",
	}, Order{OrderID: "order-1042"})
	if err != nil {
		return err
	}
	result, err := handle.Result(ctx)
	if err != nil {
		return err
	}
	fmt.Println(result)
	return nil
}
```

`go run .` inicia el worker, y `go run . start` inicia un pedido y espera su
resultado.

- **Nombres:** cada workflow, actividad, señal, consulta y actualización tiene
  un nombre y tipos de Go, que se definen una sola vez con `dw.Workflow`,
  `dw.Activity`, etc. Lo que cuenta es el nombre. Puedes cambiar el nombre de la
  función de Go, y un worker en otro lenguaje puede usar el mismo nombre.
- **`WorkerID`:** cada proceso en ejecución necesita el suyo. Si tienes dos
  workers en una misma máquina, añade algo más al nombre del host. Si dos
  procesos comparten un ID, cada uno interfiere en las actividades del otro.
- **Cuánto se ejecuta a la vez:** diez tareas de workflow y diez actividades de
  forma predeterminada.
- **Parada:** al recibir SIGTERM o Ctrl+C, el worker deja de aceptar tareas
  nuevas y da 20 segundos a las que están en curso para terminar. Deja a tu
  contenedor un poco más de tiempo antes de forzar su cierre.

## Probar {#testing}

El módulo `workflowtest` inicia un Server real para cada prueba. La primera vez
descarga `dw`:

```sh
go get go.durable-workflow.com/sdk/workflowtest@latest
```

```go title="main_test.go"
package main

import (
	"testing"

	"go.durable-workflow.com/sdk/client"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflowtest"
)

func TestProcessOrder(t *testing.T) {
	server := workflowtest.StartDevServer(t)

	var registry worker.Registry
	if err := worker.RegisterWorkflow(&registry, ProcessOrder, processOrder); err != nil {
		t.Fatal(err)
	}
	if err := worker.RegisterActivity(&registry, Ship, ship); err != nil {
		t.Fatal(err)
	}
	w := worker.New(&registry, worker.Config{
		Endpoint: server.Endpoint(), Token: server.Token(), TaskQueue: "orders", WorkerID: "test",
	})
	go w.Run(t.Context())

	sdk, err := client.New(client.Config{Endpoint: server.Endpoint(), Token: server.Token()})
	if err != nil {
		t.Fatal(err)
	}
	handle, err := client.Start(t.Context(), sdk, ProcessOrder,
		client.StartOptions{WorkflowID: "order-1", TaskQueue: "orders"}, Order{OrderID: "order-1"})
	if err != nil {
		t.Fatal(err)
	}
	result, err := handle.Result(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	if result != "label for order-1" {
		t.Errorf("result is %q", result)
	}
}
```

## Qué es diferente en Go {#differences}

### Código que admite replay {#replay-safe-code}

Después de un reinicio, el worker vuelve a ejecutar tu workflow desde el
principio, con los resultados registrados. Entonces debe dar los mismos pasos en
el mismo orden. En un workflow, escribe:

| En lugar de | Esto |
| --- | --- |
| `time.Now()` | `ctx.Now()` |
| `time.Sleep` | `workflow.Sleep` |
| `rand`, una biblioteca de UUID | `workflow.RandomInt64`, `workflow.RandomUUID`, `workflow.SideEffect` |
| `go`, `sync.WaitGroup` | `workflow.Parallel` |
| `select` | `workflow.Select` |
| un `range` sobre un map que inicia pasos | claves ordenadas |
| HTTP, archivos, una base de datos | una actividad |

Antes de cambiar los pasos de un workflow que tiene ejecuciones abiertas, lee
[Cambiar un workflow con ejecuciones abiertas](../features/versioning.md).

### Encontrar estos errores en CI {#workflowcheck}

`workflowcheck` detecta la mayoría de estos errores. Ejecútalo en los paquetes
que contienen tus workflows:

```sh
go install go.durable-workflow.com/sdk/analyzer/cmd/workflowcheck@latest
go vet -vettool="$(go env GOPATH)/bin/workflowcheck" ./...
```

No ve el código de otros paquetes al que llama tu workflow.

### Un struct como entrada {#typed-references}

Un workflow, una actividad o una señal recibe un struct. Si no hay entrada o no
hay resultado, usa `dw.Unit`. Las etiquetas `json` determinan los nombres de los
campos que ven los workers en otros lenguajes.

### Esperar al primero de varios pasos {#selection}

`workflow.Select` recibe dos pasos, y solo ciertas parejas, como una actividad y
un temporizador. [La lista
completa](https://go.durable-workflow.com/sdk/workflow/#Select) está en la
documentación de Go.

## Más en la documentación de Go {#more}

| Quieres saber | Paquete o función |
| --- | --- |
| Todas las operaciones de un workflow | [`workflow`](https://go.durable-workflow.com/sdk/workflow/) |
| Cómo iniciar y buscar ejecuciones, enviar señales y actualizaciones, y gestionar programaciones y namespaces | [`client`](https://go.durable-workflow.com/sdk/client/) |
| La configuración de un worker y los heartbeats en actividades largas | [`worker`](https://go.durable-workflow.com/sdk/worker/) |
| Los tipos de error y tus propios errores | [`dw`](https://go.durable-workflow.com/sdk/#ApplicationError) |
| Cómo hacer replay de ejecuciones registradas antes de publicar una versión | [`worker.ReplayDirectory`](https://go.durable-workflow.com/sdk/worker/#ReplayDirectory) |
| Métricas | [`metrics`](https://go.durable-workflow.com/sdk/metrics/) |
| Trazas con OpenTelemetry | [`otel`](https://go.durable-workflow.com/sdk/otel/) |
| Cómo cifrar entradas y resultados | [`payloadcrypto`](https://go.durable-workflow.com/sdk/payloadcrypto/) |

Lo que funciona igual en todos los lenguajes, como las señales, los
temporizadores y los workflows hijos, está en [Crear
workflows](../defining-workflows/workflows.md), con ejemplos en Go.

## Laravel Go {#laravel-go}

En una aplicación [Laravel Go](https://laravel.com/go), el instalador añade el
SDK y una función `durable.Register` para tus workflows y actividades. Con
`--dry-run` solo muestra lo que cambiaría:

```sh
go run go.durable-workflow.com/sdk/integrations/laravel/cmd/install@latest --dry-run
go run go.durable-workflow.com/sdk/integrations/laravel/cmd/install@latest
```

Necesita Go 1.27 o posterior.

Ejecuta `dw server:start-dev` en una terminal y `laravel dev` en otra. El worker
se inicia con tu aplicación. El
[README](https://github.com/durable-workflow/sdk-go/tree/main/integrations/laravel#readme)
contiene la configuración y un ejemplo con una aprobación por correo
electrónico.

## Actualizar desde v0 {#upgrade}

[Actualizar a
v1](https://github.com/durable-workflow/sdk-go/blob/v1.0.0/docs/upgrading-to-v1.md)
enumera los cambios desde v0.33.

## Probar la Sample App {#try-the-sample-app}

[`go-nethttp`](https://github.com/durable-workflow/sample-app/tree/main/apps/go-nethttp)
usa solo la biblioteca estándar, y
[`go-laravel`](https://github.com/durable-workflow/sample-app/tree/main/apps/go-laravel)
es una aplicación Laravel Go. En un clon de la Sample App:

```bash
scripts/dev go-nethttp
```
