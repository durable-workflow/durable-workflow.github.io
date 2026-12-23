---
sidebar_position: 6
title: Go SDK
description: Встановіть Go SDK, запустіть і протестуйте worker та дізнайтеся, чим він відрізняється від інших мов.
tags:
  - Go
  - SDK
  - workers
  - polyglot
keywords:
  - Go SDK
  - Durable Workflow Go
  - go.durable-workflow.com/sdk
  - Go worker
  - Go workflow client
---

# Go SDK {#go-sdk}

Якщо ви тільки починаєте, спершу пройдіть [швидкий
старт](/docs/quickstart/#choose-one-language) і [ваш другий
workflow](/docs/second-workflow/), обидва на Go. На цій сторінці наведено повний
worker для справжнього сервісу й описано, що в Go інакше. Усі функції й типи
містить [документація Go](https://go.durable-workflow.com/).

## Встановлення {#install}

```sh
%%artifact.goGetCommand%%
```

SDK потребує Go 1.26 або новішого.

## Підключення й запуск worker {#worker}

Сам SDK не читає змінних середовища. Читайте їх у своїй програмі, використовуючи
[спільні для всіх SDK назви](./sdk-environment.md):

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

`go run .` запускає worker, а `go run . start` запускає замовлення й чекає на
його результат.

- **Назви:** кожен workflow, activity, signal, query та update має назву й типи
  Go, які ви один раз задаєте через `dw.Workflow`, `dw.Activity` тощо. Значення
  має саме назва. Функцію Go можна перейменувати, а worker іншою мовою може
  використовувати ту саму назву.
- **`WorkerID`:** кожному запущеному процесу потрібен власний. Якщо на одній
  машині працюють два worker-и, додайте до імені хоста ще щось. Якщо два процеси
  мають однаковий ID, вони заважають activity одне одного.
- **Скільки виконується одночасно:** типово десять завдань workflow і десять
  activity.
- **Зупинка:** після SIGTERM або Ctrl+C worker не бере нових завдань і дає
  поточним 20 секунд на завершення. Дайте контейнеру трохи більше часу, перш ніж
  його буде примусово зупинено.

## Тестування {#testing}

Модуль `workflowtest` запускає справжній Server для кожного тесту. Першого разу
він завантажує `dw`:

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

## Що в Go інакше {#differences}

### Код, що витримує replay {#replay-safe-code}

Після перезапуску worker виконує ваш workflow знову від початку, із записаними
результатами. При цьому він має пройти ті самі кроки в тому самому порядку. У
workflow пишіть:

| Замість | Це |
| --- | --- |
| `time.Now()` | `ctx.Now()` |
| `time.Sleep` | `workflow.Sleep` |
| `rand`, бібліотека UUID | `workflow.RandomInt64`, `workflow.RandomUUID`, `workflow.SideEffect` |
| `go`, `sync.WaitGroup` | `workflow.Parallel` |
| `select` | `workflow.Select` |
| цикл `range` по map, який запускає кроки | відсортовані ключі |
| HTTP, файли, база даних | activity |

Перш ніж змінювати кроки workflow, який має відкриті запуски, прочитайте [Зміна
workflow, поки запуски відкриті](../features/versioning.md).

### Пошук таких помилок у CI {#workflowcheck}

`workflowcheck` повідомляє про більшість таких помилок. Запускайте його для
пакетів із вашими workflow:

```sh
go install go.durable-workflow.com/sdk/analyzer/cmd/workflowcheck@latest
go vet -vettool="$(go env GOPATH)/bin/workflowcheck" ./...
```

Він не бачить коду в інших пакетах, який викликає ваш workflow.

### Одна структура на вході {#typed-references}

Workflow, activity або signal приймає одну структуру. Якщо вхідних даних або
результату немає, використовуйте `dw.Unit`. Теги `json` визначають назви полів,
які бачать worker-и іншими мовами.

### Очікування першого з кількох кроків {#selection}

`workflow.Select` приймає два кроки, і лише певні пари, наприклад activity й
таймер. [Повний список](https://go.durable-workflow.com/sdk/workflow/#Select) є
в документації Go.

## Більше в документації Go {#more}

| Ви хочете дізнатися | Пакет або функція |
| --- | --- |
| Про всі операції у workflow | [`workflow`](https://go.durable-workflow.com/sdk/workflow/) |
| Як створювати й знаходити запуски, надсилати signal та update, керувати розкладами й namespace | [`client`](https://go.durable-workflow.com/sdk/client/) |
| Про налаштування worker і heartbeat у довгих activity | [`worker`](https://go.durable-workflow.com/sdk/worker/) |
| Про типи помилок і ваші власні помилки | [`dw`](https://go.durable-workflow.com/sdk/#ApplicationError) |
| Як виконувати replay записаних запусків перед релізом | [`worker.ReplayDirectory`](https://go.durable-workflow.com/sdk/worker/#ReplayDirectory) |
| Про метрики | [`metrics`](https://go.durable-workflow.com/sdk/metrics/) |
| Про трасування з OpenTelemetry | [`otel`](https://go.durable-workflow.com/sdk/otel/) |
| Як шифрувати вхідні дані й результати | [`payloadcrypto`](https://go.durable-workflow.com/sdk/payloadcrypto/) |

Те, що працює однаково в кожній мові, як-от signal, таймери й дочірні workflow,
описано в розділі [Створення workflow](../defining-workflows/workflows.md), з
прикладами на Go.

## Laravel Go {#laravel-go}

У застосунку [Laravel Go](https://laravel.com/go) інсталятор додає SDK і функцію
`durable.Register` для ваших workflow та activity. З `--dry-run` він лише
показує, що змінив би:

```sh
go run go.durable-workflow.com/sdk/integrations/laravel/cmd/install@latest --dry-run
go run go.durable-workflow.com/sdk/integrations/laravel/cmd/install@latest
```

Потрібен Go 1.27 або новіший.

Запустіть `dw server:start-dev` в одному терміналі, а `laravel dev` в іншому.
Worker запускається разом із вашим застосунком. У
[README](https://github.com/durable-workflow/sdk-go/tree/main/integrations/laravel#readme)
описано налаштування й наведено приклад із погодженням через електронну пошту.

## Оновлення з v0 {#upgrade}

[Оновлення до
v1](https://github.com/durable-workflow/sdk-go/blob/v1.0.0/docs/upgrading-to-v1.md)
містить перелік змін від v0.33.

## Спробуйте Sample App {#try-the-sample-app}

[`go-nethttp`](https://github.com/durable-workflow/sample-app/tree/main/apps/go-nethttp)
використовує лише стандартну бібліотеку, а
[`go-laravel`](https://github.com/durable-workflow/sample-app/tree/main/apps/go-laravel)
є застосунком на Laravel Go. У клоні Sample App:

```bash
scripts/dev go-nethttp
```
