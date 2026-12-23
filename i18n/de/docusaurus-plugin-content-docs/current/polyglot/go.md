---
sidebar_position: 6
title: Go SDK
description: Installieren Sie das Go SDK, starten und testen Sie einen Worker, und lesen Sie, was anders ist als in den anderen Sprachen.
tags:
  - Go
  - SDK
  - workers
  - polyglot
keywords:
  - Go SDK
  - Durable Workflow Go
  - go.durable-workflow.com/sdk
  - Go-Worker
  - Go-Workflow-Client
---

# Go SDK {#go-sdk}

Wenn Sie neu sind, arbeiten Sie zuerst den
[Schnellstart](/docs/quickstart/#choose-one-language) und [Ihren zweiten
Workflow](/docs/second-workflow/) durch, beide in Go. Diese Seite enthält einen
vollständigen Worker für einen echten Dienst und erklärt, was in Go anders ist.
Die [Go-Dokumentation](https://go.durable-workflow.com/) enthält alle Funktionen
und Typen.

## Installieren {#install}

```sh
%%artifact.goGetCommand%%
```

Das SDK braucht Go 1.26 oder neuer.

## Verbinden und einen Worker starten {#worker}

Das SDK liest von sich aus keine Umgebungsvariablen. Lesen Sie sie in Ihrem
Programm, mit den [Namen, die alle SDKs verwenden](./sdk-environment.md):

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

`go run .` startet den Worker, `go run . start` startet eine Bestellung und
wartet auf ihr Ergebnis.

- **Namen:** Jeder Workflow, jede Aktivität, jedes Signal, jede Abfrage und
  jedes Update hat einen Namen und Go-Typen, die Sie einmal mit `dw.Workflow`,
  `dw.Activity` und so weiter festlegen. Es zählt der Name. Sie können die
  Go-Funktion umbenennen, und ein Worker in einer anderen Sprache kann denselben
  Namen verwenden.
- **`WorkerID`:** Jeder laufende Prozess braucht eine eigene. Laufen zwei Worker
  auf einem Rechner, ergänzen Sie den Hostnamen um etwas Eindeutiges. Haben zwei
  Prozesse dieselbe ID, stören sie gegenseitig ihre Aktivitäten.
- **Wie viel gleichzeitig läuft:** standardmäßig zehn Workflow-Tasks und zehn
  Aktivitäten.
- **Beenden:** Bei SIGTERM oder Strg+C nimmt der Worker keine neuen Tasks mehr
  an und lässt den laufenden 20 Sekunden Zeit, fertig zu werden. Geben Sie Ihrem
  Container etwas mehr Zeit, bevor er zwangsweise beendet wird.

## Testen {#testing}

Das Modul `workflowtest` startet für jeden Test einen echten Server. Beim ersten
Mal lädt es `dw` herunter:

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

## Was in Go anders ist {#differences}

### Code, der einen Replay verträgt {#replay-safe-code}

Nach einem Neustart führt der Worker Ihren Workflow noch einmal von vorn aus,
mit den aufgezeichneten Ergebnissen. Dabei muss er dieselben Schritte in
derselben Reihenfolge machen. Schreiben Sie in einem Workflow:

| Statt | So |
| --- | --- |
| `time.Now()` | `ctx.Now()` |
| `time.Sleep` | `workflow.Sleep` |
| `rand`, einer UUID-Bibliothek | `workflow.RandomInt64`, `workflow.RandomUUID`, `workflow.SideEffect` |
| `go`, `sync.WaitGroup` | `workflow.Parallel` |
| `select` | `workflow.Select` |
| einer `range`-Schleife über eine Map, die Schritte startet | sortierte Schlüssel |
| HTTP, Dateien, einer Datenbank | eine Aktivität |

Bevor Sie die Schritte eines Workflows ändern, der offene Läufe hat, lesen Sie
[Einen Workflow ändern, während Läufe offen sind](../features/versioning.md).

### Solche Fehler in der CI finden {#workflowcheck}

`workflowcheck` meldet die meisten dieser Fehler. Führen Sie es für die Pakete
mit Ihren Workflows aus:

```sh
go install go.durable-workflow.com/sdk/analyzer/cmd/workflowcheck@latest
go vet -vettool="$(go env GOPATH)/bin/workflowcheck" ./...
```

Code in anderen Paketen, den Ihr Workflow aufruft, sieht es nicht.

### Eine Struct als Eingabe {#typed-references}

Ein Workflow, eine Aktivität oder ein Signal nimmt eine Struct entgegen. Gibt es
keine Eingabe oder kein Ergebnis, verwenden Sie `dw.Unit`. Die `json`-Tags
bestimmen die Feldnamen, die Worker in anderen Sprachen sehen.

### Auf den ersten von mehreren Schritten warten {#selection}

`workflow.Select` nimmt zwei Schritte entgegen, und nur bestimmte Paare, zum
Beispiel eine Aktivität und einen Timer. [Die vollständige
Liste](https://go.durable-workflow.com/sdk/workflow/#Select) steht in der
Go-Dokumentation.

## Mehr in der Go-Dokumentation {#more}

| Sie möchten wissen | Paket oder Funktion |
| --- | --- |
| Alles, was ein Workflow tun kann | [`workflow`](https://go.durable-workflow.com/sdk/workflow/) |
| Wie Sie Läufe starten und finden, Signale und Updates senden und Zeitpläne und Namespaces verwalten | [`client`](https://go.durable-workflow.com/sdk/client/) |
| Einstellungen eines Workers und Heartbeats in langen Aktivitäten | [`worker`](https://go.durable-workflow.com/sdk/worker/) |
| Fehlertypen und Ihre eigenen Fehler | [`dw`](https://go.durable-workflow.com/sdk/#ApplicationError) |
| Wie Sie aufgezeichnete Läufe vor einem Release erneut abspielen | [`worker.ReplayDirectory`](https://go.durable-workflow.com/sdk/worker/#ReplayDirectory) |
| Metriken | [`metrics`](https://go.durable-workflow.com/sdk/metrics/) |
| Tracing mit OpenTelemetry | [`otel`](https://go.durable-workflow.com/sdk/otel/) |
| Wie Sie Eingaben und Ergebnisse verschlüsseln | [`payloadcrypto`](https://go.durable-workflow.com/sdk/payloadcrypto/) |

Was in jeder Sprache gleich funktioniert, etwa Signale, Timer und
Kind-Workflows, steht unter [Workflows
erstellen](../defining-workflows/workflows.md), mit Beispielen in Go.

## Laravel Go {#laravel-go}

In einer Anwendung mit [Laravel Go](https://laravel.com/go) fügt das
Installationsprogramm das SDK und eine Funktion `durable.Register` für Ihre
Workflows und Aktivitäten hinzu. Mit `--dry-run` zeigt es nur, was es ändern
würde:

```sh
go run go.durable-workflow.com/sdk/integrations/laravel/cmd/install@latest --dry-run
go run go.durable-workflow.com/sdk/integrations/laravel/cmd/install@latest
```

Dafür brauchen Sie Go 1.27 oder neuer.

Führen Sie `dw server:start-dev` in einem Terminal aus und `laravel dev` in
einem anderen. Der Worker startet zusammen mit Ihrer Anwendung. Die
[README](https://github.com/durable-workflow/sdk-go/tree/main/integrations/laravel#readme)
beschreibt die Einstellungen und enthält ein Beispiel mit einer Freigabe per
E-Mail.

## Von v0 umsteigen {#upgrade}

[Upgrade auf
v1](https://github.com/durable-workflow/sdk-go/blob/v1.0.0/docs/upgrading-to-v1.md)
listet die Änderungen seit v0.33 auf.

## Die Sample App ausprobieren {#try-the-sample-app}

[`go-nethttp`](https://github.com/durable-workflow/sample-app/tree/main/apps/go-nethttp)
verwendet nur die Standardbibliothek,
[`go-laravel`](https://github.com/durable-workflow/sample-app/tree/main/apps/go-laravel)
ist eine Anwendung mit Laravel Go. In einem Klon der Sample App:

```bash
scripts/dev go-nethttp
```
