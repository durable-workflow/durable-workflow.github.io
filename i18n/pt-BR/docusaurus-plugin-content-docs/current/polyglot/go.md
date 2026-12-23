---
sidebar_position: 6
title: SDK Go
description: Instale o SDK Go, execute e teste um worker e veja o que muda em relação às outras linguagens.
tags:
  - Go
  - SDK
  - workers
  - polyglot
keywords:
  - SDK Go
  - Durable Workflow Go
  - go.durable-workflow.com/sdk
  - worker Go
  - cliente de workflow Go
---

# SDK Go {#go-sdk}

Se você está começando, siga antes [Primeiros
passos](/docs/quickstart/#choose-one-language) e [Seu segundo
workflow](/docs/second-workflow/), ambos em Go. Esta página traz um worker
completo para um serviço real e o que é diferente em Go. A [documentação do
Go](https://go.durable-workflow.com/) tem todas as funções e todos os tipos.

## Instale {#install}

```sh
%%artifact.goGetCommand%%
```

O SDK precisa do Go 1.26 ou mais recente.

## Conecte e execute um worker {#worker}

O SDK não lê variáveis de ambiente por conta própria. Leia-as no seu programa,
com os [nomes que todos os SDKs usam](./sdk-environment.md):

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

`go run .` inicia o worker, e `go run . start` inicia um pedido e espera o
resultado dele.

- **Nomes:** cada workflow, atividade, sinal, consulta e atualização tem um nome
  e tipos Go, definidos uma única vez com `dw.Workflow`, `dw.Activity` e assim
  por diante. O que conta é o nome. Você pode renomear a função Go, e um worker
  em outra linguagem pode usar o mesmo nome.
- **`WorkerID`:** cada processo em execução precisa do seu. Com dois workers na
  mesma máquina, acrescente algo mais ao nome do host. Se dois processos usam o
  mesmo ID, um interfere nas atividades do outro.
- **Quanto roda ao mesmo tempo:** dez tarefas de workflow e dez atividades, por
  padrão.
- **Parada:** ao receber SIGTERM ou Ctrl+C, o worker deixa de aceitar novas
  tarefas e dá 20 segundos para as que estão em andamento terminarem. Dê ao
  contêiner um pouco mais de tempo antes de forçar o encerramento.

## Teste {#testing}

O módulo `workflowtest` inicia um Server de verdade para cada teste. Na primeira
vez, ele baixa o `dw`:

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

## O que é diferente em Go {#differences}

### Código que aceita replay {#replay-safe-code}

Depois de um reinício, o worker executa seu workflow de novo desde o começo, com
os resultados registrados. Ele então precisa seguir as mesmas etapas na mesma
ordem. Em um workflow, escreva:

| Em vez de | Isto |
| --- | --- |
| `time.Now()` | `ctx.Now()` |
| `time.Sleep` | `workflow.Sleep` |
| `rand`, uma biblioteca de UUID | `workflow.RandomInt64`, `workflow.RandomUUID`, `workflow.SideEffect` |
| `go`, `sync.WaitGroup` | `workflow.Parallel` |
| `select` | `workflow.Select` |
| um `range` sobre um map que inicia etapas | chaves ordenadas |
| HTTP, arquivos, um banco de dados | uma atividade |

Antes de mudar as etapas de um workflow que tem execuções abertas, leia [Alterar
um workflow com execuções abertas](../features/versioning.md).

### Encontre esses erros na CI {#workflowcheck}

O `workflowcheck` aponta a maioria desses erros. Execute-o nos pacotes que
contêm seus workflows:

```sh
go install go.durable-workflow.com/sdk/analyzer/cmd/workflowcheck@latest
go vet -vettool="$(go env GOPATH)/bin/workflowcheck" ./...
```

Ele não vê o código de outros pacotes que seu workflow chama.

### Uma struct como entrada {#typed-references}

Um workflow, uma atividade ou um sinal recebe uma única struct. Se não há
entrada ou não há resultado, use `dw.Unit`. As tags `json` definem os nomes dos
campos que os workers em outras linguagens veem.

### Esperar a primeira de várias etapas {#selection}

`workflow.Select` recebe duas etapas, e só certos pares, como uma atividade e um
temporizador. [A lista
completa](https://go.durable-workflow.com/sdk/workflow/#Select) está na
documentação do Go.

## Mais na documentação do Go {#more}

| Você quer saber | Pacote ou função |
| --- | --- |
| Todas as operações de um workflow | [`workflow`](https://go.durable-workflow.com/sdk/workflow/) |
| Como iniciar e encontrar execuções, enviar sinais e atualizações e gerenciar agendamentos e namespaces | [`client`](https://go.durable-workflow.com/sdk/client/) |
| As configurações de um worker e os heartbeats em atividades longas | [`worker`](https://go.durable-workflow.com/sdk/worker/) |
| Os tipos de erro e seus próprios erros | [`dw`](https://go.durable-workflow.com/sdk/#ApplicationError) |
| Como fazer o replay de execuções registradas antes de lançar uma versão | [`worker.ReplayDirectory`](https://go.durable-workflow.com/sdk/worker/#ReplayDirectory) |
| Métricas | [`metrics`](https://go.durable-workflow.com/sdk/metrics/) |
| Rastreamento com OpenTelemetry | [`otel`](https://go.durable-workflow.com/sdk/otel/) |
| Como criptografar entradas e resultados | [`payloadcrypto`](https://go.durable-workflow.com/sdk/payloadcrypto/) |

O que funciona do mesmo jeito em todas as linguagens, como sinais,
temporizadores e workflows filhos, está em [Criar
workflows](../defining-workflows/workflows.md), com exemplos em Go.

## Laravel Go {#laravel-go}

Em uma aplicação [Laravel Go](https://laravel.com/go), o instalador adiciona o
SDK e uma função `durable.Register` para seus workflows e atividades. Com
`--dry-run`, ele só mostra o que mudaria:

```sh
go run go.durable-workflow.com/sdk/integrations/laravel/cmd/install@latest --dry-run
go run go.durable-workflow.com/sdk/integrations/laravel/cmd/install@latest
```

É necessário o Go 1.27 ou mais recente.

Execute `dw server:start-dev` em um terminal e `laravel dev` em outro. O worker
inicia junto com a sua aplicação. O
[README](https://github.com/durable-workflow/sdk-go/tree/main/integrations/laravel#readme)
traz as configurações e um exemplo com aprovação por e-mail.

## Atualize a partir da v0 {#upgrade}

[Atualização para a
v1](https://github.com/durable-workflow/sdk-go/blob/v1.0.0/docs/upgrading-to-v1.md)
lista as mudanças desde a v0.33.

## Experimentar a Sample App {#try-the-sample-app}

[`go-nethttp`](https://github.com/durable-workflow/sample-app/tree/main/apps/go-nethttp)
usa só a biblioteca padrão, e
[`go-laravel`](https://github.com/durable-workflow/sample-app/tree/main/apps/go-laravel)
é uma aplicação Laravel Go. Em um clone da Sample App:

```bash
scripts/dev go-nethttp
```
