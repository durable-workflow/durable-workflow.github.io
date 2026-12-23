---
sidebar_position: 6
title: Go SDK
description: Використовуйте Go SDK для Durable Workflow, його типізований API для workflow, activity, signal, query та update і те, що він уже підтримує.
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

Go SDK `%%artifact.goModuleVersion%%` — поточний стабільний реліз
([примітки до релізу](%%artifact.goReleaseUrl%%)). Оновлюєтеся з v0? [Оновлення
до v1](https://github.com/durable-workflow/sdk-go/blob/v1.0.0/docs/upgrading-to-v1.md)
перелічує зміни від v0.33.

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

Порівняти SDK можна на сторінці [Що підтримує кожен SDK](/docs/capabilities/).
Ця сторінка описує лише те, що Go SDK підтримує вже зараз.

## Пакети {#packages}

| Шлях імпорту | Вміст |
| --- | --- |
| `go.durable-workflow.com/sdk` | Типізовані посилання (`Workflow`, `Activity`, `Signal`, `Query`, `Update`), `Unit`, переносні помилки (`ApplicationError`, `ActivityError`, `ChildWorkflowError`) і типізовані рядки `RunStatus`, `ClosedReason` та `TimeoutKind`. Пакет називається `durableworkflow`; у прикладах його імпортовано як `dw`. |
| `go.durable-workflow.com/sdk/workflow` | Безпечні для replay операції workflow, futures, паралельні групи, вибір і `workflow.Context`. |
| `go.durable-workflow.com/sdk/worker` | Реєстр, керований `Worker`, допоміжні функції activity, офлайн-replayer і внутрішньопроцесний запускач тестів. |
| `go.durable-workflow.com/sdk/worker/interop` | Експериментальні адаптери, що відтворюють історії, записані іншим SDK. |
| `go.durable-workflow.com/sdk/client` | Запуск і вибір runs, їх опис і читання їхньої історії, надсилання signals, queries, updates, скасування й примусового завершення, читання й запис потоків workflow, виявлення Server та адміністрування schedules і namespaces. Клієнт ніколи не імпортує код worker. |
| `go.durable-workflow.com/sdk/payload` | `Codec` та інтерфейс `Protector` для захисту payload. |
| `go.durable-workflow.com/sdk/avro` | Спільний кодек Avro `Value` і його відображення на значення Go. |
| `go.durable-workflow.com/sdk/metrics` | Інтерфейс `Recorder`, `NoopRecorder` і спільні назви метрик. |
| `go.durable-workflow.com/sdk/tracecontext` | Додавання батьківського trace W3C до запиту клієнта. |

Основний модуль залежить лише від стандартної бібліотеки Go. Ці окремі
модулі мають власні версії:

| Модуль | Остання версія | Вміст |
| --- | --- | --- |
| `go.durable-workflow.com/sdk/workflowtest` | `v1.19.16` | Запускає ізольований сервер розробки для тестів. |
| `go.durable-workflow.com/sdk/payloadcrypto` | `v0.3.0` | Keyring XChaCha20-Poly1305 для `payload.Codec`. |
| `go.durable-workflow.com/sdk/otel` | `v0.4.0` | Адаптує meter OpenTelemetry до `metrics.Recorder` і створює spans завдань і спроб. |
| `go.durable-workflow.com/sdk/analyzer` | `v0.2.0` | Аналізатор vet `workflowcheck` для небезпечного для replay коду workflow. |
| `go.durable-workflow.com/sdk/integrations/laravel` | `v0.13.0` | [Інтеграція з Laravel Go](#laravel-go). |

Payload використовують спільний формат Avro `Value`, тому Go worker
обмінюється вхідними даними й результатами з workers на PHP, Python, Rust і TypeScript.
Структури кодуються як мапи з ключами за їхніми тегами структур `json`,
за тими самими правилами полів, що й `encoding/json`. `avro.Marshal`,
`avro.Unmarshal` і `avro.ValueOf` надають те саме відображення.

Починаючи з v1.16.0, двійковий декодер Avro застосовує обмеження, спільні для
всіх SDK Durable Workflow. Один payload декодується щонайбільше в 1 048 576
значень, і кожне значення та кожен ключ map рахуються один раз; інакше payload
відхиляється з `avro_value_limit_exceeded`. Блок масиву або map, що оголошує
більше елементів, ніж залишилося байтів у фреймі, відхиляється з
`avro_block_count_exceeds_input` ще до будь-якого виділення пам’яті, а
вкладеність, як і раніше, обмежена 1 024 рівнями.
`avro.DecodeOptions{MaxValues, MaxDepth}` задає обмеження для одного
декодування, а `payload.Codec.DecodeOptions` — для клієнта, worker або
офлайн-replay. `MaxDepth` може лише зменшити обмеження вкладеності, а нижче
обмеження також відхиляє payload, уже записані в історіях.

## Встановлення {#install}

Установіть опублікований реліз у своєму модулі Go:

```sh
%%artifact.goGetCommand%%
```

## Запуск першого workflow {#run-from-source}

Уперше працюєте з Durable Workflow? Спершу пройдіть
[швидкий старт](/docs/quickstart/#choose-one-language). За кілька хвилин ви
запустите Server і повну програму на Go. Далі
[ваш другий workflow](/docs/second-workflow/) додає повторні спроби, signal,
перезапуск worker і зміну коду.

Worker на Go потребує `WorkerID`. Дайте кожному процесу власний і зберігайте
його після перезапуску. Два процеси з однаковим ID одночасно не працюватимуть.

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
| `workflow.CallActivityWithOptions(ctx, ref, input, options)` | Задає чергу, граничні строки, політику повторних спроб і політику скасування для цього виклику activity. |
| `workflow.CallChildWorkflow(ctx, ref, input)` | Запускає дочірній workflow у черзі батьківського workflow й очікує його типізований результат. |
| `workflow.CallChildWorkflowWithOptions(ctx, ref, input, options)` | Запускає дочірній workflow з ідентифікатором workflow, task queue, політикою повторних спроб, тайм-аутами, а також політиками скасування та закриття батьківського workflow. Див. [Параметри дочірніх workflow](#child-options) і [Скасування](#cancellation). |
| `workflow.CallServiceOperation(ctx, ref, input, options)` | Викликає сервісну операцію, зазвичай в іншому namespace, й очікує її типізований результат. Див. [Сервісні операції](#service-operations). |
| `workflow.Sleep(ctx, duration)` | Очікує на durable timer. Тривалість — додатне ціле число секунд. |
| `workflow.AwaitSignal(ctx, ref)` | Очікує наступні вхідні дані signal. |
| `workflow.AwaitCondition(ctx, options, predicate)` | Очікує, доки предикат над станом workflow стане істинним, з необов'язковим тайм-аутом. |
| `workflow.SideEffect(ctx, callback)` | Один раз записує недетерміноване значення й повторно використовує його під час replay. |
| `workflow.RandomInt64(ctx)`, `workflow.RandomUUID(ctx)` | Записує випадкове `int64` або UUID версії 4 у нижньому регістрі як side effect. |
| `workflow.Patched(ctx, changeID)` | Відтворює записане рішення щодо патча. Поетапна активація потребує Native Server, який узгоджує протокол 1.24. |
| `workflow.DeprecatePatch(ctx, changeID)` | Зберігає маркер версії в місці патча після видалення застарілої гілки. |
| `workflow.GetVersion(ctx, changeID, minSupported, maxSupported)` | Повертає версію точки зміни: `maxSupported`, коли run уперше доходить до неї, записану версію під час replay і `workflow.DefaultVersion` для run, який пройшов її до появи маркера. Див. [Діапазони версій](../features/versioning.md#get-version). |
| `workflow.ContinueAsNew(ctx, input)` | Закриває run і запускає новий run того самого workflow у тій самій черзі. |
| `workflow.ContinueAsNewWithOptions(ctx, options, input)` | Продовжує як інший тип workflow, в іншій task queue або на просунутій збірці черги. Див. [Continue As New](../features/continue-as-new.md). |
| `workflow.GetHistoryBudget(ctx)` | Записує бюджет історії Server для run як side effect, тож цикл може виконати continue-as-new, коли Server це рекомендує. Див. [Бюджет історії](../features/continue-as-new.md#history-budget). |
| `workflow.UpsertMemo(ctx, entries)`, `workflow.UpsertSearchAttributes(ctx, updates...)` | Об’єднують записи з memo або search attributes run. Див. [Memo і search attributes](#memo-and-search-attributes). |
| `workflow.ReceiveMessages(ctx, ref, maxItems)`, `workflow.ReceiveMessage(ctx, ref)` | Очікують наступні повідомлення у вхідному потоці повідомлень. Див. [Потоки повідомлень](#message-streams). |
| `workflow.Parallel`, `workflow.All`, `workflow.Select` | Виконують групу durable-очікувань разом. Див. [Паралельні групи та futures](#parallel-groups) і [Вибір першого завершення](#selection). |
| `workflow.AppendStream`, `workflow.CloseStream`, `workflow.FailStream` | Створюють елементи в іменованих вихідних потоках run. Див. [Потоки workflow](#workflow-streams). |
| `ctx.Now()` | Повертає відтворений час workflow. |
| `ctx.Logger()` | Повертає `*slog.Logger` worker з ідентичністю run і завдання. Під час replay історії він відкидає записи. |
| `ctx.WorkflowID()` | Повертає ідентифікатор екземпляра workflow. Кожен run екземпляра, зокрема кожен наступник continue-as-new, має той самий ідентифікатор workflow. |
| `ctx.RunID()` | Повертає ідентифікатор run, що виконується. Наступник continue-as-new отримує новий ідентифікатор run. |
| `workflow.WithValue(ctx, key, value)` | Додає значення в межах workflow, яке можуть читати обробники signal, update та query. |
| `ctx.ReadOnly()` | Повертає `workflow.ReadOnlyContext` з тим самим годинником, значеннями, ідентифікатором workflow та ідентифікатором run. |

`ctx.WorkflowID()` і `ctx.RunID()` надходять із завдання Server для run, тому
кожен replay run бачить ті самі значення. Обробники query та update читають їх
тими самими методами на `workflow.ReadOnlyContext`. Обидва порожні поза
виконанням workflow, наприклад у контексті, створеному модульним тестом.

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

Задавайте кожній activity обмеження часу й політику повторних спроб, як у
прикладі вище. Без політики спроба лише одна, тож один збій або одна втрата
worker завершує workflow. Див. [Параметри activity](../defining-workflows/activities.md#options).

Одразу повертайте помилку кожної durable-операції. SDK використовує її, щоб
призупинити workflow на цій операції та відновити його в наступному завданні.

Код workflow має бути детермінованим. Читайте час через `ctx.Now()`,
генеруйте випадкові значення через `workflow.RandomInt64`, `workflow.RandomUUID`
або `workflow.SideEffect`, а введення-виведення виконуйте в activities. Replay
повертає записане значення, але завдання workflow, повторене до фіксації, може
згенерувати нове. Не запускайте goroutines, не використовуйте канали чи
`select` між durable-операціями й не читайте системний годинник. Worker
володіє goroutines кожного завдання workflow і щоразу відтворює завдання
з нуля за історією. [Аналізатор `workflowcheck`](#workflowcheck) знаходить
типові порушення.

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

### Параметри дочірніх workflow {#child-options}

`workflow.ChildWorkflowOptions` задає ідентифікатор workflow, task queue,
повторні спроби й тайм-аути дочірнього workflow, а також його політики
скасування та закриття батьківського workflow:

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

- `WorkflowID` замінює ідентифікатор, який призначає Server. Він потребує
  Server, що оголошує `child_workflow_explicit_id`; інакше workflow task
  завершується невдачею з `child_workflow_explicit_id_unavailable` ще до
  будь-якого надсилання. Якщо ідентифікатор утримує інший workflow у namespace,
  відкритий чи закритий, Server відхиляє завершення з
  `child_workflow_id_unavailable`, а повторений task натрапляє на той самий
  конфлікт, тож використовуйте ідентифікатори, унікальні для виклику.
- `TaskQueue` запускає дочірній workflow в іншій черзі. Порожнє значення
  використовує чергу батьківського workflow.
- `RetryPolicy` запускає новий run дочірнього workflow після невдалого run, до
  `MaxAttempts` run, очікуючи між run тривалості з `Backoff`. Батьківський
  workflow бачить лише результат останнього run.
- `ExecutionTimeout` обмежує дочірній workflow на всіх повторних спробах і run
  після continue-as-new, а `RunTimeout` обмежує кожен run. Дочірній workflow,
  що перевищив тайм-аут, завершує виклик батьківського невдачею з
  `*dw.ChildWorkflowError`.
- `TimeoutCleanup` резервує час на очищення перед жорстким тайм-аутом
  дочірнього workflow, так само як `client.StartOptions.TimeoutCleanup` для
  запуску. Він потребує тайм-ауту й Server, що оголошує `timeout_cleanup`;
  інакше workflow task завершується невдачею з `timeout_cleanup_unavailable`.

Ці параметри застосовуються й до `workflow.PrepareChildWorkflowWithOptions`, а
отже й до дочірніх workflow у `workflow.Parallel`, `workflow.All` і
`workflow.Select`. Див.
[Дочірні workflow](../features/child-workflows.md#child-options).

### Memo і search attributes {#memo-and-search-attributes}

Код workflow змінює memo свого run через `workflow.UpsertMemo`, а його search
attributes — через `workflow.UpsertSearchAttributes`:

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

Кожен upsert об’єднується з тим, що run уже має. Значення memo `nil` і
`workflow.RemoveSearchAttribute` видаляють ключ. Кожен search attribute
називає свій тип своїм конструктором: `SearchAttributeString`,
`SearchAttributeKeyword`, `SearchAttributeKeywordList`, `SearchAttributeInt`,
`SearchAttributeFloat`, `SearchAttributeBool` або `SearchAttributeDatetime`.
Upsert не очікує: він входить до завершення workflow task і записується як
`MemoUpserted` або `SearchAttributesUpserted`. Replay порівнює кожен upsert із
записаним і завершується невдачею з `memo_update_mismatch`,
`search_attribute_value_mismatch` або `search_attribute_type_mismatch`, коли
вони відрізняються. Worker реєструє `memo_upserts` і `typed_search_attributes`
там, де Server їх оголошує (Native 3.71.0); без них upsert завершує workflow
task невдачею. Релізи до v1.20.0 не можуть відтворити історію з цими подіями.
Див. [Memo](../features/memo.md) і
[Search attributes](../features/search-attributes.md).

## Паралельні групи та futures {#parallel-groups}

`workflow.Parallel` виконує гілки в авторському порядку до їхніх
durable-очікувань, чекає, доки завершиться кожне очікування, потім відновлює
гілки й повертає їхні результати в тому самому порядку. Використовуйте
контекст гілки, переданий у кожен callback.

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

Кожна гілка може викликати одну activity, викликати один дочірній workflow,
один раз виконати sleep, очікувати одну умову, один раз викликати
`workflow.Parallel`, щоб вкласти групу, або одразу повернути результат. Група
може змішувати activities, дочірні workflows і timers, але очікування умов не
можуть бути в одній групі з ними. Очікування вкладеної групи приєднуються до
зовнішньої групи, а її результати повертаються гілці, що її викликала.
Повторні спроби activity залишаються всередині групи. Перший записаний
остаточний збій activity або дочірнього workflow, `*dw.ActivityError` чи
`*dw.ChildWorkflowError`, повертається одразу, не відновлюючи інші гілки,
якщо група не називає іншої [політики невдач](#parallel-failure-policies).

`*workflow.Future[T]` — це durable-операція, підготовлена в поточному
виконанні workflow:

- `workflow.PrepareActivity(ref, input)` і
  `workflow.PrepareActivityWithOptions(ref, input, options)` фіксують знімок
  виклику activity.
- `workflow.PrepareChildWorkflow(ref, input)` і
  `workflow.PrepareChildWorkflowWithOptions(ref, input, options)` фіксують
  знімок виклику дочірнього workflow. Перший `Get`, `All` або `Select`
  запускає дочірній workflow.
- `workflow.PrepareTimer(duration)` готує durable timer за тими самими
  правилами, що й `Sleep`.
- `workflow.PrepareSignal(ref)` готує очікування наступного входу signal для
  `Select`. Його `Get` очікує так само, як `AwaitSignal`.
- `future.Get(ctx)` запускає операцію й очікує її. Подальші виклики
  повертають той самий результат або збій.
- `workflow.All(ctx, futures...)` запускає ще не запущені futures однією групою
  й повертає їхні результати в порядку входу. Futures можуть змішувати
  activities, дочірні workflows і timers за тими самими правилами, що й
  `workflow.Parallel`. Остаточний збій завершує групу й зберігається
  в кожному future.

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

Починаючи з версії 1.11.0, групи можуть містити дочірні workflows, змішувати
activities, дочірні workflows і timers та бути вкладеними. Згрупований
дочірній workflow не приймає явної політики скасування. Починаючи з версії
1.6.0, workflow з [обробниками update](#updates) може використовувати групи
activities, дочірніх workflows або timers; update виконується на рівні групи,
перш ніж гілки відновляться. Група очікувань умов і далі не може
використовуватися у workflow, що має обробники update. Коли група activities
або timers отримує [кооперативне скасування](#cancellation), вона повертає
`*workflow.CancellationError`. Група очікувань умов або група з дочірнім
workflow не може отримати скасування.

### Політики невдач {#parallel-failure-policies}

`workflow.ParallelWithOptions` і `workflow.AllWithOptions` приймають
`workflow.ParallelOptions` з `FailurePolicy`, а `workflow.ParallelSettled` і
`workflow.AllSettled` очікують на кожного учасника:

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

| Політика | Коли учасник зазнає невдачі |
| --- | --- |
| Немає або `workflow.ParallelPropagate` | Група одразу повертає першу записану невдачу. Інші учасники продовжують виконуватися. |
| `workflow.ParallelCancelRemaining` | Server скасовує відкриті activities і timers групи, після чого група повертає першу невдачу. Згруповані дочірні workflows не приймають політики скасування, тож продовжують виконуватися. |
| `workflow.ParallelSettle` | Група очікує, доки кожен учасник не матиме результату, і повертає результат або помилку кожного учасника як `workflow.ParallelOutcome`. |

Явна політика записується разом із групою, і replay її перевіряє, тож
`ParallelPropagate` записується там, де група без політики не записується.
Worker реєструє кожну політику, яку Server оголошує в
`parallel_group_policies`; політика, яку worker не зареєстрував, завершує
workflow task невдачею з `parallel_group_policy_unavailable` ще до будь-якого
надсилання. Вкладений виклик `workflow.Parallel` бере політику найзовнішньої
групи й не може назвати власну, а групи очікувань умов не приймають жодної.
Див. [Вибір політики невдач](../features/concurrency.md#failure-policy).

## Вибір першого завершення {#selection}

`workflow.Select(ctx, futures...)` запускає свої futures разом і повертає
`workflow.Selection`, щойно Server запише перший завершений. Повторна спроба
activity залишає вибір відкритим, а replay використовує записаного
переможця.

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

`Index()` — це позиція переможця у виклику. Читайте результат або збій
переможця через його власний `Get`. `Get` для future, що програв, повертає
`workflow.ErrSelectionLost`, позначений як `Experimental:`, бо наступний реліз
може дозволити йому чекати на результат того, хто програв. `CancelLosers()`
скасовує ще відкриті futures, що програли; future, що вже завершився, зберігає
свій результат. `Select` приймає значення `workflow.Awaitable`, які реалізує
лише `*workflow.Future`, тому один виклик може поєднувати різні типи
результатів.

`Select` приймає два futures, в будь-якому порядку, з таких пар:

- activity і timer, що потребує Native Server 3.49.0 або новішого
  (`activity_timer_selection`);
- дочірній workflow і signal, починаючи з версії 1.11.0;
- два signals з різними іменами, починаючи з версії 1.11.0;
- дочірній workflow або група дочірніх workflow і condition, починаючи з
  версії 1.12.0;
- група дочірніх workflow і signal, починаючи з версії 1.12.0;
- дочірній workflow або група дочірніх workflow і timer, а також timer
  і condition, починаючи з версії 1.17.0. Вони потребують Native Server 3.67.0
  або новішого, який перелічує їх у `selection_member_pairs`. Зі старішим
  Server `Select` над однією з них повертає помилку ще до запуску.

`workflow.PrepareCondition(options, predicate)` повертає future умови. Його
`Get` працює так само, як `AwaitCondition`: true, коли предикат виконується,
false, коли тайм-аут спливає раніше. У виборі signal, після якого предикат
лишається false, знову відкриває те саме очікування із залишком його
тайм-ауту, а предикат, що вже true, перемагає одразу.
`workflow.PrepareChildGroup(futures...)` об’єднує futures дочірніх workflow в
одного учасника. Він перемагає, коли завершується його останній дочірній
workflow, або при першій невдачі дочірнього, а його `Get` повертає результати
по порядку.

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

Інші комбінації повертають помилку ще до запуску. Дочірній workflow, що
програв, або дочірні workflow групи, що програла, продовжують працювати за
своєю політикою parent-close. Очікування signal, що програло, залишається
відкритим: наступний `AwaitSignal` з тим самим іменем отримає наступний вхід
signal. Condition, що програла, більше не обчислюється. Timer, що програв
дочірньому workflow, групі або condition, продовжує працювати, доки
`CancelLosers` його не скасує. `CancelLosers` скасовує лише activities і timers,
що програли, і повертає помилку, коли програв дочірній workflow, група, signal
або condition. Починаючи з версії 1.6.0, workflow
може мати обробники update, окрім вибору з учасником condition. Вибір activity
і timer, що очікує, коли run отримує [кооперативне скасування](#cancellation),
повертає `*workflow.CancellationError`. Вибір з учасником-дочірнім workflow,
групою, signal або condition не може отримати скасування.

## Activities {#activities}

Починаючи з Native Server 3.35.0, для нових віддалених активностей без тайм-аутів start-to-close, schedule-to-close або heartbeat типовий строк спроби становить одну годину. Див. [параметр простору імен і правила строків виконання](../defining-workflows/activities.md#options). Без політики повторних спроб активність має [одну спробу](../defining-workflows/activities.md#options).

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
- **Відновлення з останнього heartbeat.** `worker.LastActivityHeartbeat(ctx)`
  повертає `*worker.ActivityHeartbeatCheckpoint` з `Details` і `RecordedAt`
  останнього heartbeat із деталями, який записала попередня спроба, або nil
  для першої спроби. Worker оголошує `activity_heartbeat_resume` там, де Server
  його оголошує. Деінде, наприклад у local activity, виклик повертає
  `worker.ErrActivityHeartbeatResumeUnavailable`. Див.
  [Відновлення з останнього heartbeat](../features/heartbeats.md#acknowledged-checkpoint).
- **Скасування і крайні строки.** Контекст activity завершується, коли
  спроба зупиняється. `context.Cause(ctx)` повідомляє причину:
  `worker.ErrActivityCancelled`, коли Server скасовує спробу,
  `worker.ErrActivityWorkerLost`, коли Server відхиляє claim worker,
  `worker.ErrWorkerShutdown`, коли worker зупиняється, або
  `*worker.ActivityTimeoutError` із видом тайм-ауту в `Kind`.
- **Ідентичність спроби.** `worker.ActivityInfoFromContext(ctx)` повертає
  `TaskID`, `ExecutionID` (спільний для повторних спроб), `AttemptID`,
  `AttemptNumber`, `WorkflowID`, `RunID` і `WorkerID` поточної спроби, для
  віддалених і локальних activity. `WorkflowID` і `RunID` називають workflow і
  run, які запланували activity; `WorkflowID` порожній, коли Server його не
  передає. Наприклад, `info.WorkflowID + "/" + info.ExecutionID` — це ключ
  для зовнішньої системи, який залишається тим самим під час кожної повторної
  спроби. `worker.ActivityLogger(ctx)` повертає logger із цією ідентичністю.
- **Прогрес.** `worker.ActivityProgress` має необов'язкові `Message`,
  `Current`, `Total`, `Unit` і `Details` — об'єкт або масив JSON. Нульове
  значення записує heartbeat без прогресу.

Задайте маршрутизацію, граничні строки й повторні спроби для одного виклику
через `workflow.CallActivityWithOptions` або
`workflow.PrepareActivityWithOptions`:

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

`ActivityOptions` також має `ScheduleToStartTimeout`, `HeartbeatTimeout` і
`CancellationPolicy`. Порожній `TaskQueue` використовує чергу workflow,
нульовий тайм-аут залишає цей строк на розсуд Server, а ненульові тайм-аути
й елементи затримок мають бути цілими секундами. `MaxAttempts` рахує всі
спроби, а нуль означає одну. [Параметри activity у різних SDK](../defining-workflows/activities.md#options)
зіставляють кожне поле з іншими SDK.

## Локальні activities {#local-activities}

Локальна activity виконується всередині завдання workflow на worker, який його
тримає, а не через чергу activities. Використовуйте її для короткої роботи, якій
не потрібні власна черга чи worker, наприклад читання кешу або швидкої
перевірки. Worker має явно ввімкнути їх, а activity має бути зареєстрована на
тому самому worker:

```go
running := worker.New(&registry, worker.Config{TaskQueue: "orders", LocalActivities: true})

// In the workflow:
reserved, err := workflow.CallLocalActivityWithOptions(ctx, reserve, order, workflow.LocalActivityOptions{
	StartToCloseTimeout: 10 * time.Second,
	RetryPolicy:         &workflow.ActivityRetryPolicy{MaxAttempts: 3},
})
```

Worker виконує кожну спробу на місці й поновлює оренду завдання workflow, поки
вона триває. Результат і кожну спробу він надсилає разом із завершенням
завдання. Server записує ті самі події activity, що й для віддаленої activity,
із позначкою local, а пізніше завдання відтворює результат без повторного
запуску activity. Результат визначається в тому самому завданні, тому локальна
activity не просуває `ctx.Now()`.

- Без заданого тайм-ауту спроба отримує start-to-close тайм-аут в одну годину.
  `ScheduleToCloseTimeout` обмежує всі спроби та їхній backoff. Політика
  дозволяє щонайбільше 100 спроб.
- Збій доходить до workflow як `*dw.ActivityError`, як і для віддаленої
  activity.
- Якщо claim завершується під час виконання activity, worker нічого не
  повідомляє, а Server передає завдання worker, який виконає її знову. Робіть
  локальні activities безпечними для повторення.
- Реєстрація завершується помилкою `local_activities_unavailable` на Server, що
  не оголошує локальні activities.
- Worker із `Protector` для payload відхиляє локальні activities, а
  `workflow.Select` не може містити жодної.

Починаючи з версії 1.13.0, локальна activity також може виконуватися всередині
[області скасування](#cancellation-scopes) або гілки `workflow.Parallel`. Вони
використовують підготовлений шлях Native. Для цього потрібен worker із
кооперативним скасуванням і Server, що оголошує `prepared_local_activities`, а
для `Parallel` ще й `prepared_local_activity_groups`.

- **Спроби.** Server допускає кожну спробу до запуску її callback і записує її
  heartbeats та результат у міру появи. Повторна спроба завершує завдання
  workflow, а наступне завдання виконує наступну спробу після її backoff.
  Спроба, яку зупинений або втрачений worker залишив виконуватися, записується
  як перервана, коли спливає її оренда, і повторюється, якщо спроби залишилися.
- **Скасування.** `LocalActivityOptions.CancellationPolicy` задає, що робить
  скасування області з локальною activity, яка виконується.
  `workflow.ActivityCancellationTryCancel`, типове значення, скасовує контекст
  callback без очікування. `workflow.ActivityCancellationWaitForStop` доставляє
  скасування після повернення callback.
- **Порядок.** Область або група `Parallel` не може йти після кореневої
  локальної activity в тому самому завданні workflow. Поставте між ними durable-
  очікування або помістіть ранішу activity в область.

## Сеанси worker {#worker-sessions}

Починаючи з версії 1.14.0, сеанс worker виконує серію activity в одному worker.
Використовуйте його для роботи, яка спільно використовує те, що тримає один
процес, як-от файли на його диску або модель у його пам'яті. Worker вмикають
його явно й перелічують, що пропонують:

```go
running := worker.New(&registry, worker.Config{
	TaskQueue:           "documents",
	WorkerSessions:      true,
	SessionCapabilities: []string{"fs:documents"},
})
```

Workflow вказує сеанс у кожній activity, яка має виконуватися там:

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

Сеанси worker потребують Native 3.62.0 або новішого. Реєстрація не вдається,
якщо задано `WorkerSessions`, а Server їх не оголошує. Задайте його також у
worker workflow.

- **Утримання сеансу.** Перша activity, яку приймає Server, створює сеанс для
  worker, що її опитує. Цей worker утримує сеанс і поновлює його lease також між
  activity, доки сеанс не буде закрито або не мине його TTL. Типово lease
  становить дві хвилини, а TTL — 30 хвилин. Server віддає наступні activity
  сеансу лише його власнику. `MaxConcurrentWorkerSessions` обмежує кількість
  сеансів, які утримує worker; типово 10.
- **Закриття сеансу.** Activity закриває свій сеанс через
  `worker.CloseWorkerSession(ctx)`. Worker закриває його, коли activity
  завершується, до того як повідомить результат. Worker, що зупиняється,
  закриває утримувані сеанси, перш ніж скасує реєстрацію.
- **Втрата власника.** Lease сеансу спливає, або Native позначає його як
  осиротілий, коли реєстрація worker застаріває. Наступний worker, що опитує
  наступну activity сеансу, перебирає його й має відновити те, що тримав
  втрачений worker, якщо не задано `NoReacquire`. Activity, що виконується і чий
  сеанс втрачено, зупиняється з причиною, яка відповідає і
  `worker.ErrActivityWorkerLost`, і `worker.ErrWorkerSessionLost`.
- **Activity, що ніколи не стартують.** Activity у закритому сеансі, після
  спливу його TTL або з власником, втраченим за заданого `NoReacquire`, ніколи
  не стартує. Вона завершується за своїм тайм-аутом schedule-to-start або
  schedule-to-close, тож задайте activity сеансу один із них.
- **Replay.** Native записує сеанс кожної activity, а replay відхиляє змінений
  або вилучений сеанс із `activity_identity_mismatch`.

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

`Config` також приймає:

| Поле | Призначення |
| --- | --- |
| `Namespace` | Namespace; якщо порожнє, `default`. |
| `BuildID` | Реєструє worker із build ID розміром до 255 байтів. Коли активні worker для типу workflow у черзі повідомляють рівно один build ID, Server закріплює за ним кожен новий run цього типу, і claim такого run виконують лише worker із цим build ID. Порожнє значення реєструє worker без версії. Див. [Старі запуски на старих worker-ах](./worker-build-id-rollout.md#build-ids). |
| `HTTPClient` | Перевизначає HTTP-транспорт і обробку перенаправлень. |
| `PollTimeout` | Як довго Server може тримати poll відкритим. Нуль означає одну секунду, від'ємне значення запитує негайний poll, а інші значення — цілі секунди до однієї хвилини. |
| `Logger`, `Metrics` | `*slog.Logger` і [`metrics.Recorder`](#metrics). |
| `WorkflowWarningAfter` | Записує в журнал попередження, коли код workflow виконується довше цього часу, не дійшовши до durable-операції. Типово п'ять секунд. |
| `WorkflowDebugger` | Вимикає ці попередження, поки ви покроково проходите код workflow. Граничні строки lease усе одно діють. |
| `SupportedPatchIDs` | Поетапні зміни, які цей worker може відтворити. Nil залишає узгодження поетапних патчів вимкненим. |
| `OnRegistered` | Викликається з іменами зареєстрованих workflows і activities після того, як Server підтвердить реєстрацію. |
| `PayloadCodec` | Відкриває захищені вхідні дані й запечатує нові payload. Див. [Захист payload](#payload-protection). |
| `Interceptors` | Обгортають кожне завдання workflow і кожну спробу activity, зовнішній — першим. Interceptor не може змінити те, що записує workflow, чи приховати невдалу спробу. Див. [Трасування](#tracing). |
| `StartWorkflowTrace` | Отримує контекст трасування кожного claim workflow. Див. [Трасування](#tracing). |
| `WorkerSessions`, `MaxConcurrentWorkerSessions`, `SessionCapabilities` | Утримують сеанси worker, починаючи з версії 1.14.0. Див. [Сеанси worker](#worker-sessions). |
| `StickyExecution`, `StickyCacheSize` | Зберігають історію кожного run між завданнями workflow, починаючи з версії 1.13.0. Див. [Sticky execution](#sticky-execution). |

Реєстрація також повідомляє версію SDK, наприклад
`durable-workflow-go/1.1.0`, яку зчитано з інформації про модуль у бінарному
файлі. Server показує її у списках worker і в поданні build ID черги завдань.

`WorkerID` обов'язковий і належить одному живому процесу. Якщо ви запускаєте
кілька worker, дайте кожному власний ID, інакше вони заважатимуть activity один
одного.

Повторне використання `WorkerID` замінює fence попереднього екземпляра
worker у тому самому namespace. Для скриптів і тестів `worker.Register`
повертає `Registration`, методи якої `RunOneWorkflow`, `RunOneActivity`,
`RunOneQuery` і `RunOneUpdateValidation` обробляють по одному завданню, а
`Deregister` звільняє реєстрацію. `Registry.HandlerTypes` і
`Registry.ActivityTypes` перелічують імена, які оголошує реєстр, зокрема
псевдоніми.

Використовуйте `worker.RegisterWorkflowWithOptions` із
`WorkflowRegistrationOptions{Revision: ...}`, щоб задати workflow авторську
ревізію replay. Ті самі параметри передають і `Aliases`, а
`worker.RegisterActivityWithOptions` приймає `ActivityRegistrationOptions{Aliases: ...}`.
Зберігайте ревізію, коли еквівалентна збірка
переміщує або перекомпільовує workflow, і змінюйте її після навмисної зміни
його поведінки під час replay.

### Sticky execution {#sticky-execution}

Починаючи з версії 1.13.0, задайте `StickyExecution`, щоб зберігати в worker
історію кожного run між завданнями workflow. Для цього потрібен Server, що
оголошує `sticky_execution` і `sticky_history_suffix`. З кожним завершенням
worker повідомляє останню подію, яку відтворив. Наступне завдання run на тому
самому worker тоді містить лише новіші події.

Worker, як і раніше, відтворює всю історію з початку, тож результати workflow
не змінюються. Він читає всю історію знову у трьох випадках:
- події в кеші не закінчуються там, де починаються нові;
- Server відтворює run холодно, бо його перейняв інший worker або сплив його
  affinity;
- запис run було витіснено.

На Server без цих можливостей worker записує це в лог і працює без кешу.

`StickyCacheSize` обмежує кеш кількістю run. Типове значення — 100, і першим
витісняється run, що найдовше не використовувався. Кеш також зберігає не
більше 16 MiB історії загалом, а запис спливає через 300 секунд. Запис run
відкидається, коли run закривається, коли завдання не завершується і коли
worker зупиняється.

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

### Параметри запуску {#start-options}

`client.StartOptions` також задає політику дублікатів, тайм-аути workflow,
memo і search attributes для run, який він запускає. Кожне поле надсилається
лише тоді, коли його задано, тож для решти застосовуються типові значення
Server:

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

- `DuplicatePolicy` визначає, що відбувається, коли ідентифікатор workflow
  уже має run. `client.DuplicatePolicyFail` (`fail`), типове значення Server,
  коли поле не задано, відхиляє запуск із `*client.Error`, чий `Code` —
  `instance_already_started` (HTTP 409). `client.DuplicatePolicyUseExisting`
  (`use-existing`) натомість повертає відкритий run, який зберігає свої вхідні
  дані, тайм-аути, memo і search attributes. Ідентифікатор workflow, чий run
  закрито, відхиляється за будь-якої політики. Див.
  [Політика дублікатів](../defining-workflows/starting-workflows.md#duplicate-policy).
- `ExecutionTimeout` обмежує все виконання workflow, на всіх run, зокрема на
  наступниках continue-as-new. `RunTimeout` обмежує run. Кожен із них — це
  `time.Duration` у цілих секундах, від 1 до 3 153 600 000 секунд. Див.
  [Тайм-аути](../features/timeouts.md#workflow-timeouts).
- `Memo` — це `map[string]any`, що записується разом із run, але не
  індексується. Server відхиляє недійсний memo з
  `workflow_memo_validation_failed`. Див. [Memo](../features/memo.md).
- `SearchAttributes` — це `map[string]any`, що індексується разом із run, тож
  [фільтр списку](#list-workflows) може його знайти. Server відхиляє недійсні
  значення з `validation_failed`. Див.
  [Search attributes](../features/search-attributes.md).
- `TimeoutCleanup` резервує останню частину тайм-ауту, щоб workflow виконав
  очищення, у цілих секундах від 1 до 86 400, і має бути коротшим за кожен
  заданий тайм-аут. Server потребує тайм-ауту виконання або run, з якого його
  резервувати. Без Server, що оголошує `timeout_cleanup`, запуск повертає
  `*client.Error`, у якого `Code` дорівнює `timeout_cleanup_unavailable`. Див.
  [Очищення за дедлайном](../features/timeouts.md#timeout-cleanup).

`Handle.StartOutcome` дорівнює `client.StartOutcomeStartedNew` для нового run
або `client.StartOutcomeReturnedExistingActive` для відкритого run, який
повернула `use-existing`. Він порожній для handle з `SelectRun` або
`SelectWorkflow`.

Коли Native Server відхиляє дубльований запуск, він записує подію
`StartRejected` у відкритий run. Починаючи з v1.19.0, replay пропускає цю
подію, тож run продовжується.

### Вибір run {#select-a-run}

Щоб звернутися до run, який ви запустили не в цьому процесі, виберіть його:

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

`client.SelectWorkflow` визначає поточний run workflow одним запитом.
Для невідомого workflow повертається `*client.Error`, у якого `Code`
дорівнює `instance_not_found`. Handle зберігає цей run, тому, щоб перейти
за continue-as-new, викличте `SelectWorkflow` ще раз.
`client.SelectRun(sdk, workflowID, runID)` прив'язує вже відомі вам ID без
запиту.

`Handle.Describe` читає статус run, не чекаючи його закриття.
`client.Description` має `WorkflowID`, `RunID`, `WorkflowType`, `TaskQueue`,
`Status`, `ClosedReason`, `Closed` і `CurrentRun`. `Status` має тип
`dw.RunStatus` (`RunStatusPending`, `RunStatusRunning`, `RunStatusWaiting`,
`RunStatusCompleted`, `RunStatusFailed`, `RunStatusCancelled`,
`RunStatusTerminated`), а `ClosedReason` — тип `dw.ClosedReason`
(`ClosedReasonCompleted`, `ClosedReasonContinued`, `ClosedReasonFailed`,
`ClosedReasonTimedOut`, `ClosedReasonCancelled`, `ClosedReasonTerminated`).
Новіший Server може повідомити значення, якого цей реліз не називає.
`description.Memo()` і `description.SearchAttributes()` повертають поточні memo
і search attributes run, зокрема upsert-и з коду workflow.

### Список workflows {#list-workflows}

`sdk.ListWorkflows(ctx, options)` читає одну сторінку run у namespace,
починаючи з найновіших. Фільтруйте за `WorkflowType`, за `Status`
(`client.StatusBucketRunning`, `client.StatusBucketCompleted` або
`client.StatusBucketFailed`) або visibility-запитом `Query` і виберіть
`PageSize` від 1 до 200 (типово 50). Передайте `NextPageToken` сторінки назад
у `client.ListOptions`, щоб отримати наступну сторінку, або пройдіть циклом
`range` по `sdk.Workflows`, щоб обійти всі сторінки:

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

`client.WorkflowSummary` має `WorkflowID`, `RunID`, `WorkflowType`,
`BusinessKey`, `TaskQueue`, `Status`, `StatusBucket`, `Closed`, `BuildID`,
`StartedAt` і `ClosedAt`. `sdk.ListRuns(ctx, workflowID, options)` і
`sdk.Runs` перелічують run одного workflow, зокрема ті, у які він продовжився
через continue-as-new, починаючи з найстаріших або з `NewestFirst`. Native
Server 3.61.0 відхиляє всю сторінку списку, яка містила б run, закріплений за
build worker, повертаючи `*client.Error`, у якого `Code` дорівнює
`unqualified_build_visibility`
([server#1791](https://github.com/durable-workflow/server/issues/1791));
`ListRuns` усе одно перелічує такі run.

### Redrive невдалого run {#redrive}

`handle.Redrive` продовжує невдалий run у новому run того самого workflow.
Новий run повторно використовує результати завершених activities, timers,
побічні ефекти й маркери версій невдалого run, а потім знову виконує
activity, що зазнала збою:

```go
next, receipt, err := handle.Redrive(ctx, client.RedriveOptions{RequestID: "after-fix-42"})
if err != nil {
	return err
}
result, err := next.Result(ctx) // receipt.ResumeStepSequence is the step that runs again
```

Redrive потребує SDK версії 1.5.0 або новішої і на клієнті, і на workers.
Server виконує redrive для run, що завершився збоєм, бо workflow повернув
збій activity, сам по собі або обгорнутий. Він порівнює визначення workflow
за ревізією, тож реєструйте workflow з
`worker.WorkflowRegistrationOptions.Revision` і зберігайте цю ревізію на
workers черги; інакше `Code` відмови дорівнює
`workflow_definition_unavailable_or_changed`. Необов'язковий `RequestID`, до
191 символу, робить повторну спробу безпечною: redrive того самого run із тим
самим ID запиту повертає вже наявного наступника. Інші відмови — це
`*client.Error`, у якого `Code` називає причину:

| `Code` | Значення |
| --- | --- |
| `run_not_failed` | Run не завершився збоєм. |
| `service_redrive_history_not_qualified` | Run застосував update, перш ніж зазнав збою. |
| `unrecorded_failure_boundary` | Run зазнав збою на worker, старішому за 1.5.0, який не записав крок зі збоєм. |

### Repair run {#repair}

`handle.Repair` просить Server відновити вибраний відкритий run, коли його
поступ залежить від task, який відсутній, прострочений, утримується
простроченим lease або заблокований на replay. Використовуйте його після
розгортання виправленого worker для run, чий workflow task не пройшов replay:

```go
receipt, err := handle.Repair(ctx)
if err != nil {
	return err
}
if receipt.Outcome == client.RepairNotNeeded {
	// The run already had the task it needed.
}
```

Квитанція містить `CommandID` і `Outcome` зі значенням
`client.RepairDispatched` або `client.RepairNotNeeded`. Уже закритий run
відхиляється з `*client.Error`, у якого `Code` дорівнює `run_not_active`, а
run, що вже не є поточним, — з `historical_run_command_rejected`. Див.
[Repair](../failures-and-recovery.md#repair).

### Читання історії run {#run-history}

Починаючи з версії 1.21.0, `handle.HistoryEvents` видає кожну записану подію
вибраного run і читає сторінки поступово:

```go
for event, err := range handle.HistoryEvents(ctx, client.HistoryOptions{PageSize: 200}) {
	if err != nil {
		return err
	}
	fmt.Println(event.Sequence, event.EventType, event.FailureType)
}
```

`handle.History(ctx, options)` читає одну сторінку. Щоб отримати наступну,
передайте її `NextPageToken` назад у `client.HistoryOptions`. `PageSize` — від
1 до 1 000, за замовчуванням 100. `client.HistoryEvent` має `Sequence`,
`EventType`, `Timestamp`, `Principal`, який спричинив подію, і необроблений
JSON `Payload`, у якому значення workflow та activity залишаються
закодованими. Для спроби activity, яка зазнала збою, повторюється чи
перевищила тайм-аут, `FailureType` називає збій, а `TimeoutKind` — тайм-аут.

Ітерація закінчується на останній записаній на цей момент події, навіть коли
run відкритий. Run, історію якого видалено за політикою retention, не має
подій, і `History` повідомляє для нього `Complete`, що дорівнює false. Щоб
відтворити run, натомість експортуйте його; див. [Replay](#replay).

### Виявлення Server {#discover-the-server}

Починаючи з версії 1.21.0, `sdk.ClusterInfo` читає версію Server, версії
протоколів і можливості, а також чи існує namespace клієнта:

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

Деякі можливості — булеві значення, а інші — об'єкти чи списки, тому
`info.Capabilities` зберігає кожну з них як необроблений JSON.
`HasCapability` повертає true для `true` і для об'єкта з
`"supported": true`. `info.Raw` містить усю відповідь.

### Адміністрування namespaces {#namespaces}

Починаючи з версії 1.21.0, клієнт з обліковими даними `admin` створює, змінює
та видаляє namespaces, хоч який namespace указано в його власному `Config`:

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

| Метод | Що робить |
| --- | --- |
| `ListNamespaces`, `DescribeNamespace` | Читають конфігурацію. Достатньо облікових даних `operator`. |
| `CreateNamespace` | Створює namespace. `RetentionDays` дорівнює 30, коли задано нуль. |
| `UpdateNamespace` | Змінює задані вами параметри й залишає решту. Вказівник на нульову тривалість відновлює типовий тайм-аут activity Server або знімає максимум тайм-ауту workflow. |
| `SetNamespaceExternalStorage` | Замінює політику [зовнішнього сховища payload](../features/external-payload-storage.md). Native Server приймає драйвер `local`. |
| `DeleteNamespace` | Видаляє namespace разом з його workflows, історіями, schedules і збереженими payload та повертає кількості. Це не можна скасувати. |

Відмова — це `*client.Error`, у якого `Code` дорівнює, наприклад,
`namespace_already_exists`, `namespace_not_found` або
`invalid_namespace_definition`. Ці методи не повторюють спроби. Див.
[Контракт namespace](./namespace-auth-workers.md#namespace-contract).

### Розклади {#schedules}

`sdk.CreateSchedule` створює розклад, що запускає workflow у кожен момент cron
або інтервалу зі `Spec`. `ScheduleAction` визначає workflow, його чергу завдань і
вхідні дані. Створіть її через `client.ScheduleWorkflow` для типізованого
посилання або через `client.ScheduleNamedWorkflow` для workflow, визначеного
в іншому місці:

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

`sdk.Schedule(id)` прив’язує наявний розклад без запиту. Handle може:

- описати розклад через `Describe`, змінити через `Update` і видалити через
  `Delete`;
- призупинити його через `Pause` і відновити через `Resume`;
- запустити негайно через `Trigger` або надолужити через `Backfill` запуски
  за минулий проміжок часу;
- читати сторінками журнал аудиту `History`, який переживає сам розклад.

`sdk.ListSchedules` повертає сторінками розклади namespace з фільтром за
статусом, типом workflow або запитом видимості. Інтервали, jitter і тайм-аути
задаються цілими секундами. Усередині run, запущеного розкладом,
`workflow.ScheduleOriginOf(ctx)` повертає ID розкладу, час спрацювання і номер
запуску. Розклади потребують SDK версії 1.10.0 або новішої: старіші worker не
могли відтворити run, запущений розкладом.

### Використання версій {#version-usage}

`sdk.WorkflowVersionUsage` повідомляє, які run типу workflow записали версію
однієї точки зміни, нижчу за запропонований мінімум. Використовуйте його, щоб
вирішити, коли можна видалити стару гілку точки зміни, наприклад перевірку
`workflow.Patched`:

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

Кожен `client.VersionUsageRun` має стан `legacy` (нижче мінімуму), `current`
або `unknown` з `UnknownReason` (`marker_absent`, `history_unavailable` або
`history_invalid`). Вважайте unknown run таким, якому ще може знадобитися
стара гілка. Фільтруйте за `State`, виберіть `PageSize` від 1 до 200 (типово
50) і передайте `NextPageToken` назад, щоб отримати наступну сторінку. Звіт
читає поточні дані. Він потребує Server, що оголошує `workflow_version_usage`
(Native 3.12.0 і новіші), і токена оператора або адміністратора; інакше
виклик повертає `*client.Error`, у якого `Code` дорівнює
`workflow_version_usage_unavailable`.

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

Щоб signal можна було безпечно повторити після невизначеного результату,
задайте йому ключ запиту. `client.SignalWithRequestID(ctx, handle, ref, input, requestID)`
повертає `client.SignalReceipt` з `CommandID`, а `Retained` дорівнює true,
коли Server повернув квитанцію попереднього подання з тим самим ключем.
Server має зберігати ключі запитів команд; `sdk.SupportsCommandRequestKeys(ctx)`
перевіряє це, а без цієї підтримки виклик повертає `*client.Error`, у якого
`Code` дорівнює `command_request_keys_unavailable`.

Якщо повторна спроба може відбутися в іншому процесі, підготуйте signal один
раз і збережіть його:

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

Збережене значення містить адресата, ключ запиту й закодовані вхідні дані,
але не облікові дані. `Submit` надсилає його на початковий Server і namespace
з поточним токеном клієнта. Із [захистом payload](#payload-protection)
signal із ключем має бути підготовлений: `SignalWithRequestID` повертає
`client.ErrPreparedCommandRequired`, щоб кожна повторна спроба надсилала
початковий шифротекст.

Signal може надійти раніше, ніж workflow почне його очікувати, наприклад
одразу після `Start` або поки workflow перебуває в timer чи activity. Server
зберігає його, і наступне очікування `AwaitSignal` або `AwaitCondition` для
цього імені його отримує.

### Signal-with-start {#signal-with-start}

`client.SignalWithStart` запускає workflow або повторно використовує його
відкритий run і записує один signal у цей run в одній транзакції Server:

```go
handle, receipt, err := client.SignalWithStart(ctx, sdk, ProcessOrder,
	client.SignalWithStartOptions{
		StartOptions: client.StartOptions{WorkflowID: "order-1042", TaskQueue: "orders"},
	},
	OrderInput{OrderID: "1042"}, Approve, Approval{Approved: true})
```

`receipt.StartOutcome` дорівнює `client.StartOutcomeStartedNew` або
`client.StartOutcomeReturnedExistingActive`, а handle вибирає run, який
отримав signal. Вбудовані `StartOptions` приймають ті самі
[параметри запуску](#start-options), що й `client.Start`. Тайм-аути, memo і
search attributes застосовуються лише до run, який запускає цей виклик;
повторно використаний run зберігає власні. Задана
`StartOptions.DuplicatePolicy` заповнює порожню `OpenRunPolicy`, і якщо задано
обидві, вони мають збігатися. `OpenRunPolicy: client.OpenRunFail` відхиляє відкритий run
з `instance_already_started`. Закритий run відхиляється з `run_not_active`,
якщо `ClosedRunPolicy` не дорівнює `client.ClosedRunStartNew`: тоді
запускається новий run, а закритий указується в `receipt.ClosedRunID`.
Задайте `RequestID`, щоб повторні спроби були безпечними: повтор із тим самим
ключем повертає початкову квитанцію з установленим `Retained`. Потрібен
Server, що оголошує `signal_with_start`. Див. [Запуск і signal одним викликом](../features/signals.md#signal-with-start).

### Signal іншому workflow {#signal-another-workflow}

`workflow.SignalExternalWorkflow` надсилає signal іншому workflow у namespace
з коду workflow. Server записує запит і його результат в історію відправника,
а replay повертає записаний результат без повторного надсилання:

```go
err := workflow.SignalExternalWorkflow(ctx, "order-1042", "", Approve, Approval{Approved: true})
var failed *workflow.ExternalSignalError
if errors.As(err, &failed) {
	// failed.Outcome is target_not_found, target_closed or rejected,
	// and failed.Reason says why, for example run_not_active.
}
```

Порожній ID run надсилає signal поточному run цілі. Змінені ціль, run, ім'я
signal або вхідні дані спричиняють збій replay з
`recorded_command_detail_mismatch`. Worker надсилає команду лише тоді, коли
Server оголошує `signal_external_workflow`, і відхиляє її, якщо ввімкнено
захист payload. Її не можна викликати з паралельної гілки, обробника чи
предиката умови.

## Сервісні операції {#service-operations}

Починаючи з версії 1.15.0, `workflow.CallServiceOperation` викликає операцію
з каталогу сервісів (Nexus): endpoint, сервіс і операцію, які публікує
namespace. Як її опублікувати, див. у розділі [Виклики сервісів між namespace](./service-operations.md).
Виклик є durable-командою workflow. Server виконує обробник операції в
цільовому namespace, і той запускає workflow там, надсилає йому signal,
виконує update чи query або планує activity. Історія викликача записує
`ServiceCallStarted`, а потім `ServiceCallCompleted`, `ServiceCallFailed` або
`ServiceCallCancelled`. Replay повертає записаний результат без повторного
виклику, зокрема на worker, який замінив інший, зупинений посеред виклику:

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

Запит — це одна вхідна структура. Порожній `Namespace` викликає власний
namespace workflow. За замовчуванням виклик очікує результат.
`WaitFor: workflow.ServiceOperationWaitAccepted` повертається, щойно виклик
прийнято, з `Completed`, що дорівнює false, і без значення, а подальший
результат виклику до workflow не доходить. `TargetWorkflowID` указує workflow,
якому адресована операція signal, update або query, коли її прив'язка не
вказує жодного. `IdempotencyKey`, `TaskQueue`, параметри запуску операції
`start_workflow` і `Metadata` виклику необов'язкові. Граничний строк виклику —
це `deadline_policy` операції в каталозі. Операція signal завершується без
значення, яке приймає `dw.Unit`.

`workflow.PrepareServiceOperation` повертає future, чий `Get` виконує виклик.
`workflow.All` і `workflow.Select` його не приймають. Виклик не можна
виконати в області скасування, паралельній гілці, обробнику чи предикаті
умови, бо Server виконує сервісний виклик лише як послідовну кореневу
операцію.

Коли для workflow запитано скасування, поки він очікує на виклик, Server
просить скасувати workflow, запущений цим викликом. Щойно той workflow
закривається, виклик повертає `*workflow.CancellationError`. Для цього
потрібна операція `start_workflow`, чия `cancellation_policy` дозволяє
скасування й поширює його.

Для виклику потрібен Native Server 3.64.0 або новішої версії, який перелічує
`start_service_operation` серед підтримуваних команд завдань workflow. На
старішому Server виклик повертає `*workflow.ServiceOperationsUnavailableError`,
а worker завершує завдання збоєм, нічого не надсилаючи. Worker із
[захистом payload](#payload-protection) відхиляє виклик, бо запит перетинає
межі namespace як звичайний Avro. Змінені endpoint, сервіс, операція, запит,
цільовий namespace або `WaitFor` спричиняють збій replay з
`recorded_command_detail_mismatch`.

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

`client.PrepareUpdate(handle, ref, input, options)` повертає
`client.PreparedUpdate[Out]`, який можна зберегти як JSON і пізніше виконати
`Submit`, так само як підготовлений signal. Із захистом payload updates мають
бути підготовлені, а `StartUpdate` повертає `client.ErrPreparedCommandRequired`.

Якщо запит не вдається, `*client.UpdateRequestError` зберігає `RequestID`,
щоб ви могли повторити те саме подання. Невдалий update повертає
`*client.UpdateFailedError` з `FailureID` і `FailureMessage`. Update, який
так і не було доставлено до workflow, повертає `*client.UpdateRejectedError`
з `UpdateID`, записаним в історії, `Reason` (наприклад,
`update_validator_rejected`, `unknown_update` або `run_not_active`),
`Message` валідатора та `ValidationErrors`, якщо вони є. Ця помилка
міститься всередині `*client.UpdateRequestError` і обгортає `*client.Error`,
тому код, що зіставляє ці типи, і далі працює. Коли worker не
може декодувати вхідні дані нового update, він завершує цей update з помилкою
`update_argument_decode_failed` ще до виклику обробника, а run продовжується.

Щоб відхилити update ще до його допуску, зареєструйте для нього валідатор
поруч з обробником:

```go
err := worker.RegisterUpdateValidator(&registry, ProcessOrder, SetNote,
	func(ctx workflow.ReadOnlyContext, input Note) error {
		if input.Text == "" {
			return errors.New("note text is required")
		}
		return nil
	})
```

Валідатор отримує `workflow.ReadOnlyContext` з відтвореним годинником і
значеннями workflow. Server допускає update лише після того, як валідатор
поверне nil; помилка відхиляє його, і обробник не виконується. Worker із
валідаторами відмовляється реєструватися з `update_validation_tasks_unavailable`,
якщо Server не оголошує завдання перевірки update. Він виконує одну перевірку
за раз.

Починаючи з версії 1.6.0, update може надійти, поки очікує група activities або
timers у `workflow.Parallel`, `workflow.All` чи `workflow.Select`. Обробник
виконується на групі й бачить стан workflow до повернення групи. Replay
застосовує кожен такий update на групі в записаному порядку, тож пізніший
update бачить попередні.

## Скасування {#cancellation}

Запросіть кооперативне скасування вибраного run з клієнта:

```go
receipt, err := handle.RequestCancellation(ctx, client.CancellationOptions{
	Reason:         "customer cancelled",
	CleanupTimeout: 5 * time.Minute,
})
```

Квитанція містить `RequestID`, `RequestedAt`, `CleanupDeadline` і прапорець
`Duplicate` для повторного запиту. Worker, який виконує workflows, погоджується на
кооперативне скасування на Native Server 3.42.0 і новіших, що оголошує
`workflow_cancellation_turn_release`. Worker, який виконує також activities,
потребує ще й `activity_cancellation_acknowledgement`. У коді workflow
durable-очікування activity, дочірнього workflow, умови, timer або signal тоді
повертає `*workflow.CancellationError`. Виконайте будь-яке прибирання й
поверніть цю помилку. `CancellationError` містить `RequestID`, `Reason`,
`RequestedAt` і `CleanupDeadline`. Activities спостерігають скасування через
`worker.ErrActivityCancelled`.

Починаючи з версії 1.5.0, `workflow.Parallel`, `workflow.All` і
`workflow.Select` теж отримують скасування. Коли запит надходить, поки група
activities або timers очікує, Server скасовує кожного відкритого учасника в
межах запиту, а група повертає `*workflow.CancellationError`:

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

Група, що завершилася до запиту, повертає свої результати, а скасування
доходить до наступного очікування. Група очікувань умов не може отримати
скасування, і Server відмовляється доставляти його туди.

Виберіть, що станеться з activity або дочірнім workflow, на які чекає
workflow, коли його скасовують:

| Політика | Activity (`ActivityOptions.CancellationPolicy`) | Дочірній workflow (`ChildWorkflowOptions.CancellationPolicy`) |
| --- | --- | --- |
| Попросити зупинитися й одразу продовжити | `workflow.ActivityCancellationTryCancel` | `workflow.ChildCancellationTryCancel` |
| Чекати, доки зупиниться | `workflow.ActivityCancellationWaitForStop` | `workflow.ChildCancellationWaitForCompletion` |
| Залишити виконуватися | `workflow.ActivityCancellationAbandon`, що потребує скінченного `ScheduleToCloseTimeout` | `workflow.ChildCancellationAbandon` |

Порожня політика activity використовує типове значення Server. Порожня
політика дочірнього workflow залишає його виконуватися, як і
`CallChildWorkflow`.

`ChildWorkflowOptions.ParentClosePolicy` визначає, що станеться з дочірнім
workflow, який ще відкритий, коли закривається run батьківського, незалежно
від того, як той закривається. `workflow.ParentCloseAbandon`, типове
значення, залишає його виконуватися.
`workflow.ParentCloseRequestCancellation` просить його кооперативно
скасуватися в межах запиту скасування й дедлайну очищення батьківського workflow.
`workflow.ParentCloseRequestCancel` скасовує його одразу, а
`workflow.ParentCloseTerminate` примусово завершує його. Server записує
`ParentClosePolicyApplied` в історію батьківського workflow після запису
його результату.

```go
result, err := workflow.CallChildWorkflowWithOptions(ctx, ProcessOrder, OrderInput{OrderID: "1042"},
	workflow.ChildWorkflowOptions{CancellationPolicy: workflow.ChildCancellationWaitForCompletion})
```

### Області скасування {#cancellation-scopes}

`workflow.WithCancellationScope` виконує частину workflow в області, яку можна
скасувати без скасування run. Activities, timers і дочірні workflows,
запущені в тілі, є учасниками області. Коли область скасовано, Server зупиняє
її відкритих учасників, а очікування в тілі повертає
`*workflow.CancellationError` із заданим `ScopeID`. Workflow продовжується
після області:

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

- `scope.Cancel(ctx, workflow.ScopeCancelOptions{Reason: "..."})` запитує
  скасування з тіла. Обробник update може скасувати область, у якій чекає
  workflow, через `workflow.CurrentCancellationScope(ctx).Cancel`. Скасування
  доходить до наступного очікування області: відкритої activity, timer чи
  дочірнього workflow або наступного, який запустить тіло. `CleanupTimeout`
  задає бюджет очищення в цілих секундах, від 1 секунди до 1 години, типово
  30 секунд.
- Області можуть бути вкладеними. Скасування області скасовує її незахищені
  внутрішні області. Область, відкрита з
  `CancellationScopeOptions{Shielded: true}`, не скасовується разом із
  батьківською областю чи з run, тож її учасники виконуються до завершення.
- Скасування run доходить до незахищених областей як скасування області.
  Потім власна `*workflow.CancellationError` run із порожнім `ScopeID` доходить
  до наступного очікування поза всіма областями. Поверніть цю помилку, щоб
  закрити run як скасований. У Server 3.75.0 область ще може відкритися після
  запиту, доки не надійде скасування run. Для цього потрібен Go 1.21.3 або
  новіший. Після цього, а в раніших версіях Server одразу після запиту, нові
  області не відкриваються, а `WithCancellationScope` повертає причину
  `cancellation_scope_run_not_active`.
- Учасники області виконуються по одному. `workflow.Parallel`, `workflow.All`
  і `workflow.Select` відхиляються всередині області. Дочірні workflows приймають будь-яку
  політику скасування.
- Починаючи з версії 1.17.0, activity в області може використовувати
  `ActivityCancellationAbandon`, коли Server перелічує `abandon` у
  `cancellation_scopes.activity_cancellation_policies` (Native 3.67.0
  і новіші). Скасування області залишає activity виконуватися до її
  `ScheduleToCloseTimeout`. Очікування на неї повертає її результат, якщо
  історія записала цей результат до того, як скасування було доставлено в цьому
  очікуванні, а інакше — `*workflow.CancellationError` області. Пізніший
  результат записується, але не змінює того, що повернуло очікування. Якщо run
  завершується, поки activity ще виконується, Server скасовує її разом з іншою
  відкритою роботою run. Зі старішим Server activity відхиляється з причиною
  `cancellation_scope_activity_abandon_not_supported`.
- Починаючи з версії 1.14.0, `workflow.AwaitSignal`, `workflow.AwaitCondition`
  та підготовлені futures signal і умов долучаються до області, коли Server
  перелічує `signal_wait` і `condition_wait` як учасників області (Native 3.63.0
  і новіші). Скасування області скасовує відкрите очікування та його тайм-аут, і
  очікування повертає `*workflow.CancellationError` області. Очікування, що
  завершилося раніше, зберігає свій результат, а signal, що надходить після
  скасування, буферизується для наступного `AwaitSignal` з його іменем. Зі
  старішим Server очікування, що відкрилося б в області, відхиляється.
- Після доставки скасування області в ній не починається жоден новий крок.
  Починаючи з версії 1.22.0, кожен наступний крок у ній одразу повертає ту саму
  `*workflow.CancellationError`. Виконуйте очищення після області або в області,
  де задано `Shielded`.
- Починаючи з версії 1.22.0, відхилений крок не є помилкою у вашому workflow.
  Завдання workflow завершується помилкою `*workflow.CancellationScopeError`,
  worker записує її в журнал, а Server повторює завдання. Потім worker, який може
  виконати цей крок, продовжує run. У попередніх версіях workflow отримував
  помилку, і saga виконувала свою компенсацію.

Області потребують Server, що оголошує `cancellation_scopes` версії 1
(Native 3.58.0 і новіші), і worker, що узгодив кооперативне скасування
workflow. Зі старішим Server відкриття області відхиляється з
причиною `cancellation_scope_execution_not_supported`. Записані історії з областями
відтворюються через `worker.ReplayExport`. `workflowtest` v1.6.0 і
новіші запускають Native 3.58.0, тож виконують області. Поведінку, спільну для всіх SDK, описано в розділі
[області скасування](/docs/features/cancel-and-terminate#cancellation-scopes).

Щоб зупинити run негайно й без очищення, скасуйте його (cancel) або примусово
завершіть (termination):

```go
receipt, err := handle.Cancel(ctx, client.CancelOptions{Reason: "customer withdrew the order"})
// or: receipt, err := handle.Terminate(ctx, client.TerminationOptions{Reason: "duplicate order"})
```

`Cancel` закриває run зі статусом `cancelled`, а `Terminate` — зі статусом
`terminated`. Жоден із них не виконує код очищення workflow.
`receipt.CommandID` ідентифікує команду сервера. Причина необов’язкова, до 1000
символів. Уже закритий run відхиляється з `*client.Error`, у якого `Code`
дорівнює `run_not_active`, а run, що вже не є поточним, — з
`historical_run_command_rejected`. Див.
[Скасування та примусове завершення](../features/cancel-and-terminate.md).

Коли run, запущений із `client.StartOptions.TimeoutCleanup`, досягає свого
робочого дедлайну, його очікування повертає `*workflow.CancellationError`, чий
`Cause` — `workflow.CancellationTimeout`; інші скасування повідомляють
`workflow.CancellationRequested`. Див.
[Очищення за дедлайном](../features/timeouts.md#timeout-cleanup).

## Потоки workflow {#workflow-streams}

Потік workflow — це іменований вихідний журнал окремого run, який веде
Server. Починаючи з версії 1.11.0, код workflow створює елементи потоку, а
клієнти їх читають. [Workflow Streams](/docs/polyglot/workflow-streams/)
описує модель для кожного SDK.

```go
// In the workflow:
if err := workflow.AppendStream(ctx, "progress", workflow.StreamItem{Payload: map[string]any{"percent": int64(50)}}); err != nil {
	return "", err
}
if err := workflow.CloseStream(ctx, "progress", 0); err != nil {
	return "", err
}
```

Перше додавання відкриває потік. Кожен emit записується разом із завданням
workflow, як `SideEffect`, а replay не створює його повторно. Ключі
ідемпотентності елементів утворюються з ідентичності команди завдання та
позиції emit, тож повторне завдання зберігає свої зміщення. Emit не очікує й
не просуває `ctx.Now()`. `workflow.AppendStreamWithOptions` задає межу
незавершених елементів, а `workflow.FailStream` завершує потік причиною, яку
бачать читачі. Закритий потік зберігається протягом свого строку: нуль
залишає типове значення Server — одну годину, а найдовший строк — 30 днів.

Для emit потрібен Server, що оголошує `workflow_stream_directives`, — Native
Server 3.62.0 або новіший. Раніші Servers відкидали emit, тож на них worker
завершує завдання workflow помилкою `workflow_stream_directives_unavailable`.

На боці клієнта `sdk.WorkflowStream(workflowID, runID, name)` повертає
дескриптор без запиту, а `sdk.ListWorkflowStreams` перелічує потоки run:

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

`Read` повертає елементи з включного зміщення та, з `Wait`, виконує
long-poll до 60 секунд у пошуку нових. Скасування `ctx` скасовує опитування.
`page.Terminal` повідомляє, що потік завершився й читання досягло його кінця.
Дескриптор також може виконувати `Describe`, `Append`, `Close` і `Fail` для
потоку. Додавання від клієнта — це зовнішній виробник: надайте його елементам
стабільні ключі ідемпотентності, щоб повторне додавання зберігало їхні перші
зміщення. `PayloadReference` елемента — це зовнішнє посилання, яке SDK
передає далі, не відкриваючи.

## Потоки повідомлень {#message-streams}

Потік повідомлень — це впорядкована вхідна скринька екземпляра workflow.
Виробники додають повідомлення через `client.AppendMessage`, а код workflow
отримує їх через `workflow.ReceiveMessages` або `workflow.ReceiveMessage`.
Типізоване посилання `dw.MessageStream` називає потік і його тип вхідних даних
для обох сторін:

```go
var OrderEvents = dw.MessageStream[OrderEvent]("order-events")

// Producer: the message ID is the producer's key for the message.
appended, err := client.AppendMessage(ctx, handle, OrderEvents, "order-event:77", OrderEvent{SKU: "sku-1"})

// Workflow code: wait for the first message, then take up to 10.
messages, err := workflow.ReceiveMessages(ctx, OrderEvents, 10)
```

Кожне `workflow.Message` містить `StreamName`, `MessageID`, `Position` і
типізований `Input`. Отримання очікує, доки в потоці не з’явиться
повідомлення, якого workflow ще не отримав, а потім повертає до розміру
пакета, від 1 до 100, у порядку позицій. `client.MessageAppend` містить
`RunID`, `Position`, `CursorPosition` і прапорець `Duplicate` для повтореного
ідентифікатора повідомлення з тими самими вхідними даними. Continue-as-new
зберігає позицію кожного потоку й повідомлення, яких run не отримав. Для
отримання потрібен Server, що оголошує `message_streams` (Native 3.71.0 і
новіші); без цього, або на worker із payload-`Protector`, отримання завершує
workflow task невдачею з `message_streams_unavailable`. Клієнт із `Protector`
відхиляє додавання, бо Server передає вхідні дані повідомлень коду workflow
незахищеними. Див. [Потоки повідомлень](../features/message-streams.md).

## Компенсація saga {#saga-compensation}

`workflow.Saga` скасовує завершені кроки, коли пізніший крок завершується
збоєм. Реєструйте компенсацію після того, як її пряма дія завершилася
успішно. `Compensate` виконує компенсації у зворотному порядку реєстрації й
повертає помилку, яку workflow має повернути:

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

Компенсація — це звичайний код workflow, тому saga не записує власної
історії й відтворюється так само, як написане вручну очищення. Коли всі
компенсації успішні, `Compensate` повертає початковий збій без змін. Коли одна
з них завершується збоєм, `Compensate` зупиняється й повертає
`*workflow.SagaCompensationError`; `SagaOptions.ContinueOnError` виконує решту
компенсацій і повідомляє про кожен збій. `Failures` цієї помилки перелічують
для кожної компенсації `Name`, `RegistrationOrder` (від 1) і `Err`. Помилка
розгортається до початкового збою, тому run завершується збоєм із типом і
повідомленням його `*dw.ApplicationError`. Компенсації виконуються по одній.

Компенсація виконується й після кооперативного скасування: передайте
`*workflow.CancellationError` у `Compensate`. Подальші очікування виконуються
звичайно, тому компенсації можуть викликати activities, а повернення
результату закриває run як скасований.

## Помилки {#errors}

- **Помилки activity.** Повертайте `*dw.ApplicationError`, щоб керувати тим,
  як помилка перетинає межі процесів. Її `Type`, `Message`, прапорець
  `NonRetryable` і `Details` передаються в Server, а `Cause` лишається
  доступним для `errors.Is` і `errors.As` усередині процесу.
  `NonRetryable` враховується в будь-якому місці ланцюжка обгорток. Інші
  помилки передаються з типом `GoActivityFailure`.
- **Результати activity.** У коді workflow використовуйте `errors.As`, щоб прочитати записаний остаточний збій або тайм-аут як `*dw.ActivityError`. Для помилки застосунку `Cause` містить переносний тип, повідомлення, прапорець повторної спроби й декодовані деталі, а `Causes` перелічує записані переносні причини (`Type` і `Message`), починаючи з безпосередньої. Тайм-аут має `TimeoutKind` і `TimeoutMessage`, а його `Cause` дорівнює `nil`. `TimeoutKind` має тип `dw.TimeoutKind`, наприклад `dw.TimeoutStartToClose`, `dw.TimeoutScheduleToStart`, `dw.TimeoutScheduleToClose` або `dw.TimeoutHeartbeat`. Для помилки застосунку використовуйте `errors.As` із цільовим типом `*dw.ApplicationError` або `dw.IsApplicationErrorType(err, "CardDeclined")`, щоб зіставити її тип.
- **Результати дочірніх workflow.** Дочірній workflow, що закрився без
  успішного завершення, повертає `*dw.ChildWorkflowError` з `WorkflowType`,
  `InstanceID`, `RunID` дочірнього workflow, `dw.ClosedReason` і помилкою
  застосунку в `Cause`, якщо дочірній workflow її записав.
- **Помилки workflow.** Помилка, яку повертає workflow, завершує run збоєм.
  Найглибший `*dw.ApplicationError` у ланцюжку обгорток задає тип,
  повідомлення й деталі збою, а рішення `NonRetryable` у будь-якому місці
  ланцюжка зберігається. Будь-яка інша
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

## Причини збоїв активностей {#activity-failure-causes}

Починаючи з v1.0.0, активність може повідомити, чому вона завершилася збоєм, за допомогою ланцюжка переносних причин. Задайте `*dw.FailureCause` як `Cause` для `ApplicationError`, який повертає активність, і додавайте наступні причини через його власне поле `Cause`, починаючи з безпосередньої причини:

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

Код workflow читає їх з `ActivityError.Causes`:

```go
var activityErr *dw.ActivityError
if errors.As(err, &activityErr) {
	for _, cause := range activityErr.Causes {
		ctx.Logger().Info("activity failure cause", "type", cause.Type, "message", cause.Message)
	}
}
```

Воркер надсилає причини лише тоді, коли його відповідь на реєстрацію оголошує можливість `activity_failure_cause_chain`. Для цього потрібен нативний Server 3.54.0 або новіший з `DW_ACTIVITY_FAILURE_CAUSES_ENABLED=true`. Воркер із захистом payload-ів причин не надсилає. Список закінчується на першій ланці, яка не є `*dw.FailureCause`, зокрема на обгортці `fmt.Errorf` чи `errors.Join`, і на першій причині, що не вміщується в оголошені межі. Рядки ніколи не обрізаються й не скорочуються. Якщо Server відхиляє список, воркер записує відмову в журнал без тексту причин і ще раз повідомляє той самий збій без причин. Причини ніколи не змінюють повідомлений тип, деталі чи рішення щодо повторної спроби.

Workflow-воркери реєструють `activity_failure_cause_chain_reader`. Оновіть їх, перш ніж вмикати налаштування Server. Запуск із збереженими причинами експортується лише як переносний конверт: `handle.ExportPortableHistory(ctx, client.PortableHistoryOptions{})` запитує й перевіряє його, а `worker.ReplayExport` відтворює. Порядок розгортання описано в розділі [Ланцюжки причин збоїв активностей](../failures-and-recovery.md#activity-failure-cause-chains).

## Захист payload {#payload-protection}

Захист payload запечатує бізнес-значення ключами, які зберігає ваш застосунок,
тож Server і його оператори зберігають лише шифротекст. Задайте той самий
`payload.Codec` у `client.Config.PayloadCodec` і
`worker.Config.PayloadCodec`, указавши namespace точно так, як його
зареєстровано на Server:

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

- **Ключі.** Модуль `payloadcrypto` (`v0.3.0`) надає `Keyring`
  XChaCha20-Poly1305. Кожен `payloadcrypto.Key` має сталий `ID` (від 1 до 128
  літер, цифр, `.`, `_`, `:` або `-`) і 32 байти ключа `Bytes` з вашого
  сховища секретів. `NewKeyring(writerID, keys)` запечатує нові значення ключем
  запису й відкриває значення, запечатані будь-яким ключем із keyring.
  Порожній ID ключа запису створює keyring лише для читання.
- **Заміна ключів.** Створіть новий keyring зі старими ключами й новим ID
  ключа запису та зберігайте старі ключі, доки їх використовує будь-яка
  збережена історія.
- **Міграція.** `Codec.AllowPlainRead` також читає звичайні кадри Avro, поки
  наявні runs переходять на захист. Записи з `Protector` завжди захищені.
- **Власний protector.** `payload.Protector` має методи `Seal` і `Open` над
  кадрами `avro.ProtectedValue`. `payload.Context` прив'язує кожен payload до
  його namespace і `payload.Boundary`, наприклад `payload.ActivityInput`, а
  `Context.AssociatedData(keyID)` повертає автентифіковані байти. Збої
  відповідають `payload.ErrKeyUnavailable`, `ErrAuthenticationFailed`,
  `ErrProtectionRequired` та іншим помилкам `payload`.
- **Команди.** Signals із ключем і всі updates мають бути підготовлені, як
  описано в розділах [Signals](#signals) і [Updates](#updates), щоб повторна
  спроба надсилала початковий шифротекст. Worker з обробниками signal, update
  або query перед реєстрацією перевіряє, що Server підтримує захищені signals,
  updates і queries.

Protector виконується одночасно в слотах worker, тому має бути безпечним для
одночасного використання. Що охоплює захист і як замінювати ключі в різних SDK,
див. у розділі [Захист даних](./payload-protection.md).

## Зовнішнє сховище payload {#external-payload-storage}

Коли namespace має зовнішнє сховище payload, Server зберігає великі payload
у своєму сховищі об'єктів, а історія містить посилання. Go workers і
`Handle.Result` розв'язують посилання й перевіряють їхній розмір і дайджест
перед декодуванням. З `Protector` workers зберігають захищені результати
activity і workflow, що перевищують поріг namespace, у зовнішньому сховищі.

Починаючи з версії 1.6.0, клієнт і worker можуть автоматично зберігати великі
payload. Увімкніть це в кожній конфігурації:

```go
sdk, err := client.New(client.Config{Endpoint: endpoint, Token: token, OffloadLargePayloads: true})
w := worker.New(&registry, worker.Config{Endpoint: endpoint, Token: token, TaskQueue: "orders", OffloadLargePayloads: true})
```

З `client.Config.OffloadLargePayloads` вхідні дані `Start`, `StartNamed`,
`Signal`, `SignalWithRequestID`, `SignalWithStart`, `Query` і updates
дотримуються політики namespace з `GET /api/cluster/info` за тими самими
правилами, що й клієнти PHP, Python і Rust:

- Закодовані вхідні дані, більші за `threshold_bytes`, завантажуються й
  надсилаються як посилання. Розмір вимірюється після будь-якого `Protector`.
  Вхідні дані рівно на порозі залишаються inline.
- Поки запит усе ще більший за ліміт payload Server, завантажуються також
  найбільші з решти вхідних даних.
- Виклик повертає `*client.Error` і нічого не надсилає, коли вхідні дані
  перевищують максимум сховища (`external_payload_oversized`), коли запит не
  вміщується (`payload_too_large`) або коли вхідні дані потрібно зберегти, а
  сховище namespace недоступне (`external_payload_unavailable`). Резервного
  inline-варіанта немає.

Клієнт читає політику щонайбільше раз на хвилину. `Query` також читає
результат, який worker зберіг за посиланням.

З `worker.Config.OffloadLargePayloads` незахищені результати activity і
workflow, що перевищують поріг, зберігаються так само. Починаючи з Go SDK
v1.8.0, великі результати update і side-effect теж зберігаються так само,
коли сервер повідомляє Native Server 3.58.0 або новіший
([server#1805](https://github.com/durable-workflow/server/pull/1805)). Зі старішим SDK або
старішим сервером вони залишаються inline, якщо вони незахищені, бо Native
Server 3.57.0 приймає там посилання лише для захищеного payload
([server#1802](https://github.com/durable-workflow/server/issues/1802)).

Без цього параметра клієнт зберігає вхідні дані лише тоді, коли ви про це
просите. Викличте `Offload` для підготовленого signal або update перед першим
`Submit` і збережіть повернене значення для кожної повторної спроби:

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

Для офлайн-replay передайте збережені байти в `ReplayOptions.ExternalPayloads`
з ключами за ID посилання; replay не виконує мережевих запитів.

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

`worker.ReplayExport` відтворює один експорт історії Native, а
`worker.ReplayContinuation` відтворює продовжений run із записаними вхідними
даними його наступника. Офлайн-replayer використовує той самий механізм
зіставлення команд і той самий реєстр, що й робочий worker, і працює
з граничним строком 30 секунд, якщо `ctx` його не має.

`ReplayExportWithOptions`, `ReplayDirectoryWithOptions` і
`ReplayContinuationWithOptions` приймають `worker.ReplayOptions`:

| Поле | Призначення |
| --- | --- |
| `MaxBundleBytes` | Найбільший прийнятний експорт; якщо нуль, 64 MiB. Більший експорт повертає `*worker.ExportTooLarge`. |
| `SigningKey` | Вимагає дійсного підпису для переносних експортів. |
| `PayloadCodec`, `PayloadNamespace` | Відкривають захищені payload. Беріть namespace з довіреної конфігурації, наприклад із keyring `payloadcrypto` лише для читання. |
| `ExternalPayloads` | Збережені байти payload за посиланнями з ключами за ID посилання. |
| `ConditionBindings` | Зіставляють умову, записану іншим SDK, із предикатом Go. |

Експериментальний пакет `worker/interop` відтворює історії, записані іншим
SDK, поки workflow переноситься на Go: `interop.ReplayActivity` і
`interop.ReplayChildWorkflow` зіставляють позиційні аргументи Avro,
`interop.RecordedVersion` читає записаний маркер версії, а
`interop.ConditionBinding` заповнює `ReplayOptions.ConditionBindings`.
Використовуйте їх лише у workflows, зареєстрованих для офлайн-replay.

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
- `durable_workflow_worker_sticky_cache` з мітками `task_queue` і
  `outcome` (`hit`, `miss`, `eviction` або `forced_cold_replay`), починаючи з
  версії 1.13.0 зі [sticky execution](#sticky-execution)

Маршрути — це обмежені шаблони, наприклад
`/workflows/{workflow_id}/runs/{run_id}`. Тримайте кількість назв task queue
обмеженою, щоб контролювати кардинальність міток. Щоб вимкнути запис,
залиште `Metrics` рівним nil. Пакет `metrics` експортує назви як константи,
наприклад `metrics.WorkerTasks`. Вбудуйте `metrics.NoopRecorder`, щоб
реалізувати лише потрібні методи. Recorder має бути безпечним для одночасного
використання.

Модуль `otel` (`v0.4.0`) передає ті самі інструменти до meter
OpenTelemetry:

```go
recorder, err := dwotel.NewRecorder(provider.Meter("durable-workflow"))
if err != nil {
	return err
}
clientConfig.Metrics = recorder
workerConfig.Metrics = recorder
```

Приклад імпортує `go.durable-workflow.com/sdk/otel` як `dwotel`.

Клієнт і worker приймають `*slog.Logger`. Журнали збоїв завдань worker містять
ідентичність завдання й типізований код збою, а не текст помилки, який може
містити значення payload. Використовуйте `ctx.Logger()` у коді workflow
й обробників і `worker.ActivityLogger(ctx)` в activities.

## Трасування {#tracing}

Щоб пов'язати запит клієнта з трасою вашого застосунку, додайте до його
контексту батьківський trace W3C:

```go
ctx = tracecontext.WithTraceParent(ctx, "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01")
handle, err := client.Start(ctx, sdk, ProcessOrder, options, input)
```

Клієнт надсилає батьківський trace версії 00 разом із запусками, signals,
updates і запитами на скасування, коли в Native Server увімкнено контекст
трасування (`DW_OBSERVABILITY_CONTEXT_ENABLED=true`). Native 3.40.0 додав
запуски, signals і updates, а 3.41.0 — скасування. Недійсне значення очищує
батьківський trace. `tracecontext.TraceParent(ctx)` читає його назад, а
`tracecontext.ValidTraceParent` перевіряє значення.

Коли Server передає контекст трасування, `worker.ActivityLogger(ctx)` додає
`trace_id` і `trace_parent_span_id` з контексту запуску run, а живі журнали
workflow містять ті самі ідентифікатори.

Модуль `otel` (`v0.4.0`) створює span для кожного завдання workflow і кожної спроби activity. Поставте його interceptor першим у `worker.Config.Interceptors`:

```go
tracing, err := dwotel.NewTracingInterceptor(provider.Tracer("durable-workflow"))
if err != nil {
	return err
}
workerConfig.Interceptors = []worker.Interceptor{tracing}
```

Spans мають назви `durable.workflow.task` і `durable.activity.attempt` та несуть ті самі атрибути-ідентифікатори, що й SDK для PHP, Python і Rust, але ніколи не payloads чи тексти помилок. Батьком span є trace parent run, якщо Server його надав; інакше span починає нове трасування. Контекст callback activity містить span спроби.

Щоб натомість створювати spans завдань workflow власним tracer, задайте
`worker.Config.StartWorkflowTrace`. Хук отримує `worker.WorkflowTrace` з
`TraceParent` run і `CommandTraceParent` signal, update або скасування, що
розбудили завдання, і може повернути функцію, яка завершує span. Хук
позначено як `Experimental:`, бо вбудовані spans завдань можуть його замінити.

## Тестування workflows у процесі {#in-process-tests}

`worker.RunWorkflowInProcess` виконує workflow через механізм replay worker
з віртуальним годинником і фейками activity з вашого реєстру. Timers
переходять одразу до запланованого часу, а run повертає історію, яку можна
відтворити:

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

`run.Result` — це типізований результат. Коли workflow повертає помилку,
виклик повертає її разом з історією невдалого run. Підтримуються успішні
activities з типовими параметрами, успішні локальні activities та послідовні
timers. Фейк локальної activity виконується один раз, а історія записує її так
само, як Native. Відсутній фейк, невдалий фейк або інша команда повертають
помилку з історією, записаною на той момент. Дайте кожному паралельному тесту
власний `Registry`.

## Тестування із сервером розробки {#testing}

Модуль `workflowtest` (`v1.19.16`) запускає для кожного тесту ізольований
сервер розробки `dw` з вільним loopback-портом, власними даними SQLite
і новим токеном. Під час першого використання він завантажує й перевіряє
зафіксований CLI 2.39.0, сервер якого містить Native Server 3.74.0:

```go
server := workflowtest.StartDevServer(t)
cfg := client.Config{Endpoint: server.Endpoint(), Token: server.Token()}
```

`server.ExportHistory(ctx, workflowID, runID)` зберігає run як експорт історії
для `worker.ReplayExport`. `server.Restart(t)` зупиняє сервер і знову запускає
його на місці, з тією самою адресою й даними, тож тест може перевірити, що run
переживає перезапуск Server.

## Перевірка коду workflow через workflowcheck {#workflowcheck}

Модуль `analyzer` (`v0.2.0`) надає `workflowcheck` — аналізатор `go vet`
для небезпечного для replay коду workflow. Зберіть його, а потім запустіть
для своїх пакетів workflow:

```sh
go install go.durable-workflow.com/sdk/analyzer/cmd/workflowcheck@v0.2.0
go vet -vettool="$(go env GOPATH)/bin/workflowcheck" ./workflows/...
```

Він перевіряє функції, перший параметр яких — `workflow.Context` або
`workflow.ReadOnlyContext`, і виклики, які вони роблять у межах пакета, на
системний час, випадкові значення, ітерацію мапами, goroutines і канали, а
також типове введення-виведення з файловою системою, HTTP і базами даних.
Він також перевіряє durable-операції в обробниках лише для читання,
предикатах умов і callbacks `SideEffect`. Пакет без функцій workflow дає
діагностику, тож неправильний вибір пакета видно в CI. Код, до якого
доходять через динамічну диспетчеризацію або з іншого пакета, усе одно
потребує перевірки й тестів replay. `analyzer.WorkflowCheck` — це
`*analysis.Analyzer` для вашого власного драйвера.

## Стабільність API {#api-stability}

Go SDK дотримується семантичного версіонування. У v1 експортовані ідентифікатори
зберігають своє значення, крім тих, документація яких містить абзац
`Experimental:` — вони можуть змінитися в мінорному релізі:

- пакет `worker/interop`
- `workflow.ErrSelectionLost`
- `worker.Config.StartWorkflowTrace` і `worker.WorkflowTrace`
- `worker.ShapeMismatch.ConformanceReport` і `worker.ShapeMismatchReport`

Параметри — це одна структура, а операції, яким зазвичай параметри не
потрібні, мають коротку форму й форму `WithOptions`. Тривалості мають тип
`time.Duration`. Значення Server із закритого набору — це типізовані рядки
з константами: `dw.RunStatus`, `dw.ClosedReason` і `dw.TimeoutKind`.
`metrics.Recorder` і `payload.Protector` не отримають нових методів; пізніші
можливості з'являтимуться як необов'язкові інтерфейси.
[Оновлення до v1](https://github.com/durable-workflow/sdk-go/blob/v1.0.0/docs/upgrading-to-v1.md)
перелічує всі зміни від v0.33.

## Ще не підтримується {#not-yet-supported}

Версія 1.21.0 не надає:

- вибору першого завершення понад два futures або для пар, інших, ніж
  перелічені для `workflow.Select`
- очікувань умов у групі з іншими видами або груп очікувань умов у workflow,
  що має обробники update
- доставки скасування до групи з дочірнім workflow або до вибору з
  учасником-дочірнім workflow чи signal
- реєстрації search attributes; див.
  [Search attributes](../features/search-attributes.md)

Кожна можливість з'являється в цьому посібнику, щойно стає доступною
в основній гілці SDK.

## Інтеграція з Laravel Go {#laravel-go}

[Інтеграція з Laravel Go](https://github.com/durable-workflow/sdk-go/releases/tag/integrations/laravel/v0.14.0) підключає застосунок Laravel Go до Durable Workflow. Потрібна версія Go 1.27 або новіша. Створіть застосунок, перегляньте зміни інсталятора й застосуйте їх.

```sh
laravel new --go my-app
cd my-app
go run go.durable-workflow.com/sdk/integrations/laravel/cmd/install@v0.14.0 --dry-run
go run go.durable-workflow.com/sdk/integrations/laravel/cmd/install@v0.14.0
```

Інсталятор реєструє пакет і створює функцію `durable.Register` для ваших робочих процесів і дій. Додайте до неї обробники й [налаштуйте базу даних застосунку Laravel](https://laravel.com/go/docs/installation#databases-and-migrations). Запустіть локальний сервер Durable Workflow в одному терміналі.

```sh
dw server:start-dev
```

У другому терміналі запустіть Laravel із каталогу застосунку.

```sh
laravel dev
```

Інтеграція читає [спільні змінні середовища SDK](./sdk-environment.md). Laravel запускає воркер і перезапускає його після змін у коді Go. Під час завершення роботи воркер припиняє опитування черги й дає поточним завданням час завершитися. Типова черга завдань — `default`. Локальні облікові дані, власну конфігурацію запуску й обробники запитів описано в [посібнику з ручного налаштування](https://github.com/durable-workflow/sdk-go/tree/integrations/laravel/v0.14.0/integrations/laravel#manual-setup) та [прикладі погодження](https://github.com/durable-workflow/sdk-go/tree/integrations/laravel/v0.14.0/integrations/laravel/examples/approval).

Для погоджень, надісланих електронною поштою, можна використовувати підписане посилання на сигнал. Відкриття посилання показує форму підтвердження. Повторне надсилання форми записує лише один сигнал для вибраного запуску. [Підписані посилання на сигнали](https://github.com/durable-workflow/sdk-go/blob/integrations/laravel/v0.14.0/integrations/laravel/README.md#signed-signal-links)

## Дивіться також {#further-reading}

- [Сайт Go SDK](https://go.durable-workflow.com/)
- [Вихідний код і README Go SDK](https://github.com/durable-workflow/sdk-go)
- [Що підтримує кожен SDK](/docs/capabilities/)
- [Worker-протокол](./worker-protocol.md)
- [Протокол Avro Value](./avro-value-protocol.md)
- [Незалежність від SDK](/docs/sdk-neutrality/)
