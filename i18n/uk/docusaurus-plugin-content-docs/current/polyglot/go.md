---
sidebar_position: 6
title: Go SDK (попередня версія)
description: Ознайомтеся з попередньою версією Go SDK для Durable Workflow, її типізованим API для workflow, activity, signal, query та update і з тим, що вона вже підтримує.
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

# Go SDK (попередня версія) {#go-sdk-preview}

:::caution Попередня версія

Go SDK `v0.35.0` — попередня версія для розробки й оцінювання. Її API заморожено для v1: наступні релізи збережуть ці сигнатури, крім ідентифікаторів, позначених як `Experimental:`. [Оновлення до v1](https://github.com/durable-workflow/sdk-go/blob/v0.35.0/docs/upgrading-to-v1.md) перелічує зміни від v0.33. Умови кваліфікації для завершення етапу попередньої версії виконано: replay між релізами, повне відновлення після помилок декодування та життєвий цикл воркерів із встановленим SDK. [Кваліфікація попередньої версії](https://github.com/durable-workflow/sdk-go/issues/1#issuecomment-7640612456) · [Що лишається зробити для v1](https://github.com/durable-workflow/sdk-go/issues/245).

:::

Go SDK дає змогу писати workflows, activities і workers мовою Go з тією самою
моделлю durable-виконання та тим самим публічним протоколом, що й інші SDK.
Код workflow — це звичайний Go: одна вхідна структура, один результат,
`workflow.Context` і помилки, які повертаються викликачу. SDK відтворює кожне
завдання workflow з історії, звіряє його із записаними командами й повідомляє
про розбіжність як про типізовану помилку.

- Шлях модуля: `go.durable-workflow.com/sdk`
- Сайт документації: [go.durable-workflow.com](https://go.durable-workflow.com/)
- Вихідний код: [durable-workflow/sdk-go](https://github.com/durable-workflow/sdk-go)
- Версії Go: два останні мажорні релізи, Go 1.26 і Go 1.27
- Середовище виконання: власний native Server або `dw server:start-dev`, що
  оголошує протокол worker `1.20`

Для порівняння SDK використовуйте [каталог можливостей 2.0](/docs/capabilities/).
Ця сторінка описує лише те, що Go SDK підтримує вже зараз.

## Пакети {#packages}

| Шлях імпорту | Вміст |
| --- | --- |
| `go.durable-workflow.com/sdk` | Типізовані посилання (`Workflow`, `Activity`, `Signal`, `Query`, `Update`), `Unit` і `ApplicationError`. Пакет називається `durableworkflow`; у прикладах його імпортовано як `dw`. |
| `go.durable-workflow.com/sdk/workflow` | Безпечні для replay операції workflow і `workflow.Context`. |
| `go.durable-workflow.com/sdk/worker` | Реєстр, керований `Worker`, допоміжні функції activity та офлайн-replayer. |
| `go.durable-workflow.com/sdk/client` | Запуск runs і надсилання signals, queries, updates та запитів на скасування. Клієнт ніколи не імпортує код worker. |
| `go.durable-workflow.com/sdk/metrics` | Інтерфейс `Recorder` і спільні назви метрик. |
| `go.durable-workflow.com/sdk/payload` | `Codec` та інтерфейс `Protector` для захисту payload. |
| `go.durable-workflow.com/sdk/payloadcrypto` | Окремий модуль із keyring XChaCha20-Poly1305 для `payload.Codec`. |
| `go.durable-workflow.com/sdk/otel` | Окремий модуль, що адаптує meter OpenTelemetry до `metrics.Recorder`. |
| `go.durable-workflow.com/sdk/workflowtest` | Окремий модуль, що запускає ізольований сервер розробки для тестів. |

Основний модуль залежить лише від стандартної бібліотеки Go. Payload
використовують спільний формат Avro `Value`, тому Go worker обмінюється
вхідними даними й результатами з workers на PHP, Python і Rust.

## Встановлення {#install}

Установіть опубліковану попередню версію у своєму модулі Go:

```sh
go get go.durable-workflow.com/sdk@v0.35.0
```

## Запуск першого workflow {#run-from-source}

Вам потрібні Go 1.26 або 1.27, `curl` і
[Durable Workflow CLI](./cli.mdx), який надає сервер розробки. Для цього
прикладу використовуйте CLI 2.17.0. В одному терміналі запустіть сервер
із приватним файлом токена:

```sh
workdir=$(mktemp -d)
printf '%s\n' "$workdir"
(umask 077; openssl rand -hex 24 > "$workdir/token")
dw server:start-dev --host=127.0.0.1 --port=0 --db=sqlite \
  --data-dir="$workdir/data" --token-file="$workdir/token"
```

У другому терміналі відкрийте порожній каталог. Замініть `PORT` на порт, оголошений сервером, а `/path/to/workdir` — на каталог, який було виведено в першому терміналі:

```sh
curl -fsSLo main.go https://raw.githubusercontent.com/durable-workflow/sdk-go/v0.35.0/examples/firstworkflow/main.go
go mod init hello-workflow
go get go.durable-workflow.com/sdk@v0.35.0
DW_ENDPOINT="http://127.0.0.1:PORT" DW_AUTH_TOKEN="$(cat /path/to/workdir/token)" go run .
```

Приклад реєструє Go worker, запускає run, завершує його завдання workflow
і виводить `Hello, Durable Workflow!`.

[Короткий посібник у репозиторії](https://github.com/durable-workflow/sdk-go/tree/v0.35.0#run-your-first-workflow) також показує, як запустити приклад із локальної копії репозиторію.

## Імена workflows та activities {#typed-references}

Кожен workflow, activity, signal, query і update має явне wire-ім'я,
прив'язане до його типів Go через типізоване посилання. Імена ніколи не
беруться із символів функцій Go, тому перейменування функції не змінює
історію. Workflow або activity, написані в іншому SDK, викликаються за тим
самим іменем.

Перед передаванням імен SDK обрізає їх за тими самими правилами, що й Server.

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

Кожен вхід — це одна структура. Використовуйте `dw.Unit`, коли операція не
приймає вхідних даних або не повертає результату.

## Workflows {#workflows}

Workflow — це функція, що приймає `workflow.Context` і вхідну структуру.
Durable-операції — це функції пакета `workflow`:

| Операція | Поведінка |
| --- | --- |
| `workflow.CallActivity(ctx, ref, input)` | Планує віддалену activity й очікує її типізований результат. |
| `workflow.CallActivityWithOptions(ctx, ref, input, options)` | Задає чергу, граничні строки та політику повторних спроб для цього виклику activity. |
| `workflow.CallChildWorkflow(ctx, ref, input)` | Запускає дочірній workflow у черзі батьківського workflow й очікує його типізований результат. |
| `workflow.Sleep(ctx, duration)` | Очікує на durable timer. Тривалість — додатне ціле число секунд. |
| `workflow.AwaitSignal(ctx, ref)` | Очікує наступні вхідні дані signal. |
| `workflow.AwaitCondition(ctx, options, predicate)` | Очікує, доки предикат над станом workflow стане істинним, з необов'язковим тайм-аутом. |
| `workflow.SideEffect(ctx, callback)` | Один раз записує недетерміноване значення й повторно використовує його під час replay. |
| `workflow.Patched(ctx, changeID)` | Відтворює записане рішення щодо патча. Поетапна активація потребує Native Server, який узгоджує протокол 1.24. |
| `workflow.ContinueAsNew(ctx, input)` | Закриває run і запускає новий run того самого workflow у тій самій черзі. |
| `ctx.Now()` | Повертає відтворений час workflow. |
| `workflow.WithValue(ctx, key, value)` | Додає значення в межах workflow, яке можуть читати обробники signal та update. |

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

Одразу повертайте помилку кожної durable-операції. SDK використовує її, щоб
призупинити workflow на цій операції та відновити його в наступному завданні.

Код workflow має бути детермінованим. Читайте час через `ctx.Now()`,
генеруйте випадкові значення всередині `workflow.SideEffect`, а введення-виведення
виконуйте в activities. Не запускайте goroutines, не використовуйте канали чи
`select` між durable-операціями й не читайте системний годинник. Worker
володіє goroutines кожного завдання workflow і щоразу відтворює завдання
з нуля за історією.

`AwaitCondition` приймає сталий `Key`, `Revision`, який змінюється, коли
змінюється поведінка предиката під час replay, і необов'язковий `Timeout`
у цілих секундах. Він повертає `false`, якщо тайм-аут спливає раніше, ніж
предикат стане істинним. Обробники signal, зареєстровані через
`worker.RegisterSignal`, виконуються перед кожним повторним обчисленням:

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

Паралельні групи та вибір першого завершення підтримуються частково. Решту обмежень описано в розділі [Ще не підтримується](#not-yet-supported).

## Activities {#activities}

Починаючи з Native Server 3.35.0, для нових віддалених активностей без тайм-аутів start-to-close, schedule-to-close або heartbeat типовий строк спроби становить одну годину. Див. [параметр простору імен і правила строків виконання](./activity-options.md#default-remote-activity-deadline).

Activity — це звичайна функція Go, що приймає `context.Context` і вхідну
структуру. Вона може виконувати введення-виведення, викликати інші сервіси
й блокуватися.

```go
func chargeCard(ctx context.Context, input ChargeInput) (string, error) {
	worker.ActivityLogger(ctx).Info("charging card", "order", input.OrderID)
	if err := worker.RecordActivityHeartbeat(ctx, worker.ActivityProgress{Message: "authorizing"}); err != nil {
		return "", err
	}
	return "charge-" + input.OrderID, nil
}
```

- **Heartbeats.** `worker.RecordActivityHeartbeat` повідомляє про прогрес
  і подовжує lease завдання, якщо Server оголошує підтримку подовження lease.
  Крайній строк виконання спроби лишається незмінним. Функція повертає
  `worker.ErrActivityHeartbeatUnavailable`, коли контекст не має відправника
  heartbeat, наприклад поза callback activity, і
  `worker.ErrActivityHeartbeatTooLarge`, коли прогрес перевищує оголошений
  ліміт payload.
- **Скасування і крайні строки.** Контекст activity завершується, коли
  спроба зупиняється. `context.Cause(ctx)` повідомляє причину:
  `worker.ErrActivityCancelled`, коли Server скасовує спробу,
  `worker.ErrActivityWorkerLost`, коли Server відхиляє claim worker,
  `worker.ErrWorkerShutdown`, коли worker зупиняється, або
  `*worker.ActivityTimeoutError` із видом тайм-ауту в `Kind`.
- **Повторні спроби й тайм-аути.** Використовуйте `workflow.CallActivityWithOptions(ctx, ref, input, options)`, щоб задати чергу, граничні строки та політику повторних спроб. Тайм-аути й затримки між спробами задаються цілими секундами.

## Реєстрація та запуск worker {#worker}

Прив'яжіть кожне посилання до його обробника в `worker.Registry`, а потім
запустіть `worker.Worker` на task queue. Ще до початку опитування реєстрація
відхиляє недійсні wire-імена, вхідні дані, які не є структурами, nil-обробники,
дублікати імен і колізії псевдонімів. Помилка колізії називає обидва місця
реєстрації.

Go SDK не читає змінних середовища. Наведені нижче приклади читають
[назви, спільні для всіх SDK](./sdk-environment.md), і передають значення явно.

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

`Run` реєструє worker, опитує завдання workflow, activity і query та
повертає керування, коли worker завершить поточну роботу й скасує
реєстрацію. Він виконує одночасно до `MaxConcurrentWorkflowTasks` завдань
workflow і до `MaxConcurrentActivityTasks` завдань activity (типово по 10;
задайте 1 для послідовного виконання). Для кожного виду завдань worker тримає
відкритим одне long poll і бере наступне завдання, поки виконуються
попередні, тому обробники activity мають бути безпечними для одночасного
використання. Коли `ctx` завершується або викликано `Stop(ctx)`, worker
припиняє опитування, дає активним завданням час `ShutdownTimeout`
(типово 20 секунд), перш ніж скасувати їх із `worker.ErrWorkerShutdown`,
чекає на їхні звіти й скасовує реєстрацію. Worker запускається лише один раз.

`Config` також приймає `Namespace` (типово `default`),
`HTTPClient`, `Logger` (`*slog.Logger`), recorder `Metrics` і
`WorkflowWarningAfter`, що записує в журнал попередження, коли код workflow
виконується довше п'яти секунд, не дійшовши до durable-операції.

Повторне використання `WorkerID` замінює fence попереднього екземпляра
worker у тому самому namespace. Для скриптів і тестів `worker.Register`
повертає `Registration`, методи якої `RunOneWorkflow`, `RunOneActivity`
і `RunOneQuery` обробляють по одному завданню, а `Deregister` звільняє
реєстрацію.

Використовуйте `worker.RegisterWorkflowWithOptions` із
`WorkflowRegistrationOptions{Revision: ...}`, щоб задати workflow авторську
ревізію replay. Ті самі параметри передають і `Aliases`. Зберігайте ревізію, коли еквівалентна збірка
переміщує або перекомпільовує workflow, і змінюйте її після навмисної зміни
його поведінки під час replay.

## Запуск workflow через клієнт {#client}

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

`client.Start` повертає `*client.Handle` для вибраного run з його
`WorkflowID` і `RunID`. `Result` очікує закриття run і декодує типізований
результат. `client.Config` також приймає `Namespace`, `HTTPClient`, `Logger`
і `Metrics`. Якщо `HTTPClient` не задано, клієнт відхиляє перенаправлення.

Щоб запустити workflow за іменем, наприклад зареєстрований іншим SDK,
використовуйте `sdk.StartNamed(ctx, name, options, arguments...)`, що
повертає `*client.Handle[any]`.

## Signals {#signals}

Оголосіть signal на його workflow через `worker.RegisterSignal`, щоб Server
його приймав, а потім надішліть його з клієнта:

```go
err := client.Signal(ctx, handle, Approve, Approval{Approved: true})
```

У коді workflow `workflow.AwaitSignal` безпосередньо повертає наступні вхідні
дані. Обробник signal, зареєстрований для очікування `AwaitCondition`,
виконується синхронно зі значеннями workflow і не може виконувати
durable-операції.

## Queries {#queries}

Для запитів Go потрібен Native Server 3.30.0 або новішої версії. Worker
потребує годинника replay, який Server передає разом із завданнями запиту.
Сервер розробки в CLI 2.16.0 і новіших версіях його передає. Сервер розробки
в CLI 2.15.0 і старіших версіях повертає HTTP 409 (`query_rejected`) на
запити Go.

Зареєструйте обробник query через `worker.RegisterQuery` і викликайте його
через `client.Query`:

```go
status, err := client.Query(ctx, handle, Status, dw.Unit{})
```

Перед викликом обробника worker відтворює історію run, а
`workflow.ReadOnlyContext` обробника повертає з `Now()` час цієї історії.
Він також містить значення в межах workflow, задані через
`workflow.WithValue` на цей момент історії, тому query може читати стан, який
workflow зберігає в пам'яті.

## Updates {#updates}

Обробник update виконується в записаній точці durable-очікування, успадковує
годинник і значення workflow та повертає типізований результат. Він не може
виконувати durable-операції. Якщо обробник повертає помилку, нічого не
записується, а наступний replay відкидає його зміни в пам'яті. У цьому
прикладі workflow зберіг `*string` під ключем `noteKey{}` через
`workflow.WithValue`.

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

`StartUpdate` очікує прийняття update й повертає `*client.UpdateHandle`
з `UpdateID` і `RequestID`, який ідентифікує подання між повторними спробами.
Щоб вибрати його самостійно, задайте `UpdateOptions.RequestID`. `Result` читає
результат без повторного подання, зокрема після того, як run продовжиться як
новий.

Якщо запит не вдається, `*client.UpdateRequestError` зберігає `RequestID`,
щоб ви могли повторити те саме подання. Невдалий update повертає
`*client.UpdateFailedError` з `FailureID` і `FailureMessage`. Коли worker не
може декодувати вхідні дані нового update, він завершує цей update з помилкою
`update_argument_decode_failed` ще до виклику обробника, а run продовжується.

## Скасування {#cancellation}

Запросіть кооперативне скасування вибраного run з клієнта:

```go
receipt, err := handle.RequestCancellation(ctx, client.CancellationOptions{
	Reason:         "customer cancelled",
	CleanupTimeout: 30 * time.Second,
})
```

Квитанція містить `RequestID`, `RequestedAt`, `CleanupDeadline` і прапорець
`Duplicate` для повторного запиту. Worker, який виконує workflows, погоджується на
кооперативне скасування на Native Server 3.42.0 і новіших, що оголошує
`workflow_cancellation_turn_release`. Worker, який виконує також activities,
потребує ще й `activity_cancellation_acknowledgement`. У коді workflow
durable-очікування activity, дочірнього workflow, умови, timer або signal тоді
повертає `*workflow.CancellationError`. Виконайте будь-яке прибирання й
поверніть цю помилку. Задайте `CancellationPolicy` у
`workflow.ActivityOptions` або `workflow.ChildWorkflowOptions`, щоб вибрати,
чи чекатиме workflow, доки activity або дочірній workflow зупиниться.
Activities спостерігають скасування через `worker.ErrActivityCancelled`.

Щоб зупинити run негайно й без очищення, примусово завершіть його
(termination):

```go
receipt, err := handle.Terminate(ctx, client.TerminationOptions{Reason: "duplicate order"})
```

Run закривається зі статусом `terminated`, а `receipt.CommandID` ідентифікує
команду сервера. Причина необов’язкова, до 1000 символів. Уже закритий run
відхиляється з `*client.Error`, у якого `Code` дорівнює `run_not_active`, а run,
що вже не є поточним, — з `historical_run_command_rejected`.

## Помилки {#errors}

- **Помилки activity.** Повертайте `*dw.ApplicationError`, щоб керувати тим,
  як помилка перетинає межі процесів. Її `Type`, `Message`, прапорець
  `NonRetryable` і `Details` передаються в Server, а `Cause` лишається
  доступним для `errors.Is` і `errors.As` усередині процесу.
  `NonRetryable` враховується в будь-якому місці ланцюжка обгорток. Інші
  помилки передаються з типом `GoActivityFailure`.
- **Результати activity.** У коді workflow використовуйте `errors.As`, щоб прочитати записаний остаточний збій або тайм-аут як `*dw.ActivityError`. Для помилки застосунку `Cause` містить переносний тип, повідомлення, прапорець повторної спроби й декодовані деталі. Тайм-аут має `TimeoutKind`, а його `Cause` дорівнює `nil`. Для помилки застосунку використовуйте `errors.As` із цільовим типом `*dw.ApplicationError`.
- **Помилки workflow.** Помилка, яку повертає workflow, завершує run збоєм.
  `*dw.ApplicationError` у будь-якому місці ланцюжка обгорток задає тип,
  повідомлення, рішення щодо повторних спроб і деталі збою. Будь-яка інша
  помилка завершує run збоєм із типом `GoWorkflowFailure` і текстом помилки.
  Panic або розбіжність під час replay спричиняють збій завдання workflow, а
  не run: run лишається відкритим, і виправлений worker може його відновити.
  До v0.34.0 повернена помилка, що не була `ApplicationError`, спричиняла
  збій лише завдання.
- **Розбіжність replay.** `*worker.ShapeMismatch` повідомляє авторську
  й записану команди, порядковий номер в історії, рядок вихідного коду та
  сталий `Reason`, наприклад `recorded_command_mismatch`,
  `recorded_command_detail_mismatch`, `timer_delay_mismatch` або
  `activity_identity_mismatch`. Payload, які не вдається декодувати під час
  replay, дають `payload_type_mismatch` із записаним порядковим номером
  в історії.
- **Помилки клієнта.** Невдалі запити повертають `*client.Error` з
  `Operation`, `Endpoint`, `Code`, `StatusCode` і `RetryAfterSeconds`, якщо
  він є. Якщо run не завершився успішно, `Result` повертає `*client.Error`,
  у якого `Code` дорівнює `failed`, `cancelled` або `terminated`.
- **Помилки реєстрації.** `*worker.RegistrationError` називає конфліктні
  місця реєстрації.

## Replay {#replay}

Перед розгортанням зміни workflow відтворіть експортовану історію з поточним
кодом. Експортуйте run через `dw workflow:history-export` або `workflowtest`,
а потім відтворіть каталог експортів:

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

`worker.ReplayExport` відтворює один експорт історії Native. Офлайн-replayer
використовує той самий механізм зіставлення команд і той самий реєстр, що
й робочий worker, а `ReplayOptions.MaxBundleBytes` обмежує розмір експорту.

## Метрики та журналювання {#metrics}

Задайте в `client.Config.Metrics` і `worker.Config.Metrics`
реалізацію `metrics.Recorder`. Вона отримує спільні лічильники клієнта
й worker та гістограми в секундах:

- `durable_workflow_client_requests` і
  `durable_workflow_client_request_duration_seconds` з мітками `method`,
  `route`, `plane`, `status_code` і `outcome`
- `durable_workflow_worker_polls`,
  `durable_workflow_worker_poll_duration_seconds`,
  `durable_workflow_worker_tasks` і
  `durable_workflow_worker_task_duration_seconds` з мітками
  `task_kind`, `task_queue` і `outcome`
- `durable_workflow_worker_task_schedule_to_start_seconds` з мітками
  `task_kind` і `task_queue`

Маршрути — це обмежені шаблони, наприклад
`/workflows/{workflow_id}/runs/{run_id}`. Тримайте кількість назв task queue
обмеженою, щоб контролювати кардинальність міток. Щоб вимкнути запис,
залиште `Metrics` рівним nil. Модуль `otel` надає `NewRecorder` для meter
OpenTelemetry.

Клієнт і worker приймають `*slog.Logger`. Журнали збоїв завдань worker містять
ідентичність завдання й типізований код збою, а не текст помилки, який може
містити значення payload.

## Тестування із сервером розробки {#testing}

Модуль `workflowtest` запускає для кожного тесту ізольований сервер розробки
`dw` зафіксованої версії з вільним loopback-портом, власними даними SQLite
і новим токеном:

```go
server := workflowtest.StartDevServer(t)
cfg := client.Config{Endpoint: server.Endpoint(), Token: server.Token()}
```

`server.ExportHistory(ctx, workflowID, runID)` зберігає run як експорт історії
для `worker.ReplayExport`.

## Ще не підтримується {#not-yet-supported}

Попередня версія поки не надає:

- паралельних груп дочірніх workflows, а також змішаних або вкладених груп.
  `workflow.Parallel` групує activities, timers або очікування умов одного
  виду, а `workflow.All` групує підготовлені activities.
- вибору першого завершення, крім змагання одного future activity з одним
  future timer у `workflow.Select`
- паралельних груп або вибору в workflow, що має обробники update або
  отримує скасування
- локальних activities
- допоміжної функції компенсації saga. Перехоплюйте помилку activity або
  дочірнього workflow і виконуйте компенсації самостійно.
- signal-with-start і надсилання сигналу іншому workflow із коду workflow
- операцій сервісу між namespaces
- операцій list, redrive і використання версій у клієнті
- автоматичного винесення у зовнішнє сховище payload. Викличте `Offload` для
  підготовленого сигналу або update, щоб зберегти його вхідні дані.
- вбудованих tracing spans для tasks і спроб.
  `Config.StartWorkflowTrace` передає контекст трасування claim
  workflow вашому власному tracer.
- потоків workflow, schedules, сеансів worker і sticky execution

Кожна можливість з'являється в цьому посібнику, щойно стає доступною
в основній гілці SDK.

## Інтеграція з Laravel Go {#laravel-go}

[Попередня версія інтеграції з Laravel Go](https://github.com/durable-workflow/sdk-go/releases/tag/integrations/laravel/v0.10.0) підключає застосунок Laravel Go до Durable Workflow. Потрібна версія Go 1.27 або новіша. Створіть застосунок, перегляньте зміни інсталятора й застосуйте їх.

```sh
laravel new --go my-app
cd my-app
go run go.durable-workflow.com/sdk/integrations/laravel/cmd/install@v0.10.0 --dry-run
go run go.durable-workflow.com/sdk/integrations/laravel/cmd/install@v0.10.0
```

Інсталятор реєструє пакет і створює функцію `durable.Register` для ваших робочих процесів і дій. Додайте до неї обробники й [налаштуйте базу даних застосунку Laravel](https://laravel.com/go/docs/installation#databases-and-migrations). Запустіть локальний сервер Durable Workflow в одному терміналі.

```sh
dw server:start-dev
```

У другому терміналі запустіть Laravel із каталогу застосунку.

```sh
laravel dev
```

Інтеграція читає [спільні змінні середовища SDK](./sdk-environment.md). Laravel запускає воркер і перезапускає його після змін у коді Go. Під час завершення роботи воркер припиняє опитування черги й дає поточним завданням час завершитися. Типова черга завдань — `default`. Локальні облікові дані, власну конфігурацію запуску й обробники запитів описано в [посібнику з ручного налаштування](https://github.com/durable-workflow/sdk-go/tree/integrations/laravel/v0.10.0/integrations/laravel#manual-setup) та [прикладі погодження](https://github.com/durable-workflow/sdk-go/tree/integrations/laravel/v0.10.0/integrations/laravel/examples/approval).

Для погоджень, надісланих електронною поштою, можна використовувати підписане посилання на сигнал. Відкриття посилання показує форму підтвердження. Повторне надсилання форми записує лише один сигнал для вибраного запуску. [Підписані посилання на сигнали](https://github.com/durable-workflow/sdk-go/blob/integrations/laravel/v0.10.0/integrations/laravel/README.md#signed-signal-links)

## Дивіться також {#further-reading}

- [Сайт Go SDK](https://go.durable-workflow.com/)
- [Вихідний код і README Go SDK](https://github.com/durable-workflow/sdk-go)
- [Каталог можливостей 2.0](/docs/capabilities/)
- [Worker-протокол](./worker-protocol.md)
- [Протокол Avro Value](./avro-value-protocol.md)
- [Незалежність від SDK](/docs/sdk-neutrality/)
