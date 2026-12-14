---
title: Перехід з Rust SDK 5 на 6
description: Оновлення коду Rust SDK 5 для Rust 1.89, упакованих payload в Error, TransportError, non-exhaustive типів і builder-ів параметрів у Rust SDK 6.
---

Rust SDK 6.0.0 змінює форму деяких публічних типів, щоб наступні випуски 6.x
могли розширювати їх без нової основної версії. Він не змінює того, як
workflows відтворюються, які payload записуються чи що надсилається до Server.
Воркер 6.0.0 відтворює історії, записані 5.x, а 5.x відтворює історії 6.0.0, тому
обидві версії можуть працювати в одному парку воркерів під час поетапного оновлення.

Оновіть `durable-workflow` до основної версії 6, а потім внесіть ті зміни нижче,
які потрібні вашому коду. Компілятор вкаже на кожну з них.

## Rust 1.89 або новіша {#rust-189-or-newer}

Мінімальна підтримувана версія Rust — 1.89. Feature `msrv-1-86`
видалено. Якщо ваш маніфест містить `features = ["msrv-1-86"]`, видаліть його.
SDK більше не нав’язує вашому застосунку точні версії `uuid`, `icu_*`, `yoke-derive` чи
`bon`.

## Упаковані payload в `Error` {#boxed-error-payloads}

`durable_workflow::Error` тепер займає 120 байтів замість 440, тому функція, що
повертає `Result` SDK, більше не спричиняє спрацювання lint Clippy `result_large_err`.
Ці варіанти містять `Box` із тим самим типом payload, що й раніше:

- `ActivityFailed`, `ActivityTaskRejected`, `CancellationScopeRequested`,
  `ChildWorkflowFailed` і `CooperativeCancellationRequested`;
- `PayloadTypeMismatch`, `Protocol`, `QueryFailed` і `UpdateStillPending`;
- `WorkflowCancelled`, `WorkflowCommandRejected`, `WorkflowFailed`,
  `WorkflowTerminated` і `WorkflowTimedOut`;
- `WorkflowTaskCompletionTooLarge` і `WorkflowTaskHistoryLimitExceeded`.

`UnrecognizedUpdateOutcome::receipt` має тип `Box<serde_json::Value>`.

Код, який зіставляє варіант і читає дані через прив’язку, компілюється без змін:

```rust
match error {
    Error::ActivityFailed(failure) => eprintln!("{}", failure.reason),
    _ => {}
}
```

| Версія 5 | Версія 6 |
| --- | --- |
| `Error::WorkflowFailed(outcome)` для створення помилки | `Error::WorkflowFailed(Box::new(outcome))` |
| `let failure: ActivityFailure = failure;` для переміщення payload | `let failure: ActivityFailure = *failure;` |
| `Error::ActivityFailed(ActivityFailure { kind, .. })` | `Error::ActivityFailed(failure)`, потім `failure.kind` |

Якщо ви дозволили `clippy::result_large_err` лише через цей SDK, можете
знову ввімкнути цей lint.

## `Error::Transport` містить `TransportError` {#error-transport-carries-transporterror}

`Error::Transport` містить `durable_workflow::TransportError` замість
`reqwest::Error`, тому HTTP-клієнт більше не є частиною API SDK.
`TransportError` зберігає `is_timeout()`, `is_connect()`, `is_request()`,
`is_body()` і `is_decode()`. Він додає `status()` типу `Option<u16>` і
`url()` типу `Option<&str>`. Він відображає повідомлення HTTP-клієнта, а його
`source()` — це власна причина тієї помилки, наприклад збій з’єднання, тому
засіб виведення ланцюжка помилок показує кожне повідомлення один раз. Код, який приводив
`error.source()` до `reqwest::Error`, має натомість викликати наведені вище методи.

`From<reqwest::Error> for durable_workflow::Error` видалено. Якщо ваш власний
код перетворював `reqwest::Error` на помилку SDK за допомогою `?`, перетворюйте її натомість
на тип помилки вашого застосунку.

## Non-exhaustive типи {#non-exhaustive-types}

Типи, які розширюються, коли Server додає поле чи різновид, тепер мають атрибут
`#[non_exhaustive]`.

- **Enums.** `match` поза SDK потребує wildcard-гілки. Це стосується
  різновидів, результатів і режимів, які розширює Server, наприклад
  `ActivityFailureKind`, `ChildWorkflowFailureKind`, `WorkflowTerminalKind`,
  `ParentClosePolicy`, `WorkerPollOutcome`, `SearchAttributeValue`,
  `WorkflowCommandKind`, `NexusOperationMode` і `NexusWaitFor`.
- **Tasks, результати та помилки, які повертає SDK.** Читайте їхні поля, як
  і раніше. Додайте `..` до шаблонів struct. Приклади: `WorkflowTask`,
  `ActivityTask`, `QueryTask`, `WorkflowDescription`, `HistoryEvent`,
  `ActivityFailure`, `WorkflowTerminalOutcome` і типи `Poll*Response`.
  Щоб створити заглушку такого типу у власних тестах, використовуйте `WorkflowTask::new`,
  `ActivityTask::new`, `QueryTask::new`, `ActivityFailure::new` або
  `CancellationRequest::new`, а потім присвойте решту полів.
- **Параметри.** Створюйте їх за допомогою `new()` або `Default::default()` і їхніх
  builder-методів чи присвоюйте їхні поля замість літерала struct.
  Це стосується `ActivityOptions`, `ActivityRetryPolicy`,
  `ChildWorkflowOptions`, `ChildWorkflowRetryPolicy`, `ContinueAsNewOptions`,
  `CooperativeCancellationOptions`, `LocalActivityOptions`,
  `NexusServiceOptions`, `WorkerRetryPolicy`, `WorkflowCommandOptions`,
  `WorkflowResultOptions` і `WorkflowStartOptions`.

```rust
// Version 5
let wait = WorkflowResultOptions {
    poll_interval: Duration::from_millis(100),
    timeout: Duration::from_secs(10),
};

// Version 6
let wait = WorkflowResultOptions::new()
    .poll_interval(Duration::from_millis(100))
    .timeout(Duration::from_secs(10));
```

`AvroValue`, `ConditionWaitResult`, `SelectionKey`, `ParallelSettledResult`
і вхідні типи, які ви створюєте самостійно, як-от `PayloadEnvelope` і
`ActivityError`, залишаються exhaustive.

## Інтеграція Laravel 0.8.0 {#laravel-integration-080}

`durable-workflow-laravel` 0.8.0 потребує `durable-workflow` 6.

- `DurableWorkflowConfig::avro_json`, що читається з `DURABLE_WORKFLOW_AVRO_JSON`
  і типово вимкнений, вмикає для обох клієнтів і worker payload
  у форматі Avro JSON там, де Server їх оголошує.
- `DurableWorkflowConfig` має атрибут `#[non_exhaustive]`. Почніть із
  `DurableWorkflowConfig::default()` або `DurableWorkflowConfig::from_env` і
  присвойте поля.
- `Error::Runtime::sdk_error` має тип `Box<durable_workflow::Error>`.
  `Error::sdk()` і далі повертає `Option<&durable_workflow::Error>`.
