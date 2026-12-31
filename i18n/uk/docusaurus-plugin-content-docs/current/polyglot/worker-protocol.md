---
sidebar_position: 5
title: Worker-протокол
description: Реалізація версійованого протоколу worker plane для polling, leases, replay історії, heartbeats, completion і результатів external tasks.
tags:
  - worker-protocol
  - external-workers
  - polyglot
keywords:
  - worker-протокол
  - polling зовнішнього worker
  - workflow task bridge
---

# Worker-протокол {#worker-protocol}

Durable Workflow надає версійований worker-протокол через два bridge contracts.
Вони визначають повний набір операцій, якими зовнішні workers,
включно з окремим Durable Workflow Server, виконують poll, claim,
execute та complete workflow й activity tasks.

## Версія протоколу {#protocol-version}

Версія протоколу — **1.20**.
Протокол використовує нумерацію за принципами semver:

- **Major** підвищується за несумісної зміни: нові обов'язкові поля,
  видалені операції, змінена семантика пагінації.
- **Minor** підвищується за додаткових змін: нові необов'язкові поля,
  нові нетермінальні типи команд.

Worker надсилає `X-Durable-Workflow-Protocol-Version: 1.20` з кожним запитом, як і всі
SDK. Server відхиляє відсутній заголовок і будь-яку іншу версію. Два види маршрутів
приймають також новішу версію: worker, що зареєстрував `workflow_task_turns`, надсилає
`1.24` на маршрутах цієї capability, а `1.21` належить до `continue_as_new`, що називає
`target_build`.

Worker називає свої необов'язкові capabilities під час реєстрації. Версія протоколу їх не
вмикає. Кожен SDK називає `cooperative_cancellation`, щоб скасований workflow міг виконати
очищення.

Повний опис протоколу можна отримати програмно:

```php
use Workflow\V2\Support\WorkerProtocolVersion;

$summary = WorkerProtocolVersion::describe();
// Returns version, verb lists, command types, and pagination defaults.
```

## Виявлення можливостей {#capability-discovery}

Окремий Server публікує capabilities worker-протоколу в
`GET /api/cluster/info` як два об'єкти:

- `worker_protocol.server_capabilities` — повний набір: кожна capability, яку
  worker може використати або узгодити на цьому сервері. Прочитайте його перед
  реєстрацією, щоб вирішити, що запропонувати.
- `worker_protocol.answer_capabilities` — об'єкт, який відповіді worker plane
  повертають як `server_capabilities`, включно з poll, heartbeat, complete та
  fail, а також відповіддю вкладеного poll. Він однаковий для кожного worker,
  хоч би яку версію протоколу worker надсилав.
  `worker_protocol.answer_capabilities_digest` — його дайджест.

Відповідь на реєстрацію містить те, що узгодила ця реєстрація, тож може
відрізнятися від обох об'єктів. Наприклад, workflow task turns з'являються там
лише для worker, який зареєструвався для них із протоколом 1.24.

Worker може не отримувати цей об'єкт у кожній відповіді. Він надсилає
`X-Durable-Workflow-Server-Capabilities-Digest` у запитах worker plane з
дайджестом capabilities, які він має, або `none`, поки не має жодних. Тоді
кожна копія, яку worker уже має, повертається як рядок дайджесту: `sha256:` і
64 шістнадцяткові цифри в нижньому регістрі. Змінені capabilities
повертаються повністю, з членом `digest`. Запит без заголовка отримує повний
об'єкт. Порожній poll зменшується приблизно з 19 KB до менш ніж 200 байтів.
Worker, який отримав рядок дайджесту, що не може розв'язати, зберігає відповідь
і використовує замість нього `worker_protocol.answer_capabilities` з
`GET /api/cluster/info`. Правила, зокрема як розв'язати дайджест, коли запити
перекриваються, наведено в `x-durable-workflow-server-capabilities-digest` в
[OpenAPI
worker-протоколу](/platform-protocol-specs/worker-protocol-api.openapi.yaml).

Прочитайте ці поля перед надсиланням необов'язкових полів команд:

- `supported_workflow_task_commands`: типи команд, прийняті completion workflow task.
- `poll_status`: відповіді poll містять машиночитаний статус навіть без виданого
  task, тому клієнту не треба вгадувати стан черги за `task: null`. Див.
  [Статус poll-відповіді](#poll-response-status).
- `activity_retry_policy` і `activity_timeouts`: retry та timeout options activity.
- `worker_session_verbs` і `worker_sessions`: операції життєвого циклу
  worker session, поля команд activity, поновлення, виявлення відмов
  і термінальні статуси. Runtime-форму worker sessions визначає
  [`worker-sessions-runtime.schema.json`](/platform-protocol-specs/worker-sessions-runtime.schema.json).
- `child_workflow_retry_policy` і `child_workflow_timeouts`: retry та timeout options child workflow.
- `parent_close_policy`: підтримка політики закриття parent для child workflow.
- `query_tasks`: спрямовані Server query tasks workflow зовнішніх runtimes.
- `non_retryable_failures`: підтримка metadata помилок workflow та activity.

Перед polling кожен worker має зареєструвати namespace, task queue, runtime,
підтримувані ключі типів та локальну місткість через `POST /api/worker/register`.
[Namespace, автентифікація та реєстрація
worker](/docs/polyglot/namespace-auth-workers) закріплює цей payload і контракт
auth ролей. Ширший контракт пошуку готових tasks та призначення leases описано в
розділі [Як завдання потрапляє до
worker-а](/docs/polyglot/task-queue-admission#task-matching). Як виконувати кілька
activity на одному worker, описано на сторінці [Сесії
worker](/docs/features/worker-sessions/).

`runtime` — це назва SDK, на якому побудований worker: `go`, `php`, `python`,
`rust` чи `typescript`, або ж `other` для worker, написаного без SDK.
Будь-який worker може додати `runtime_detail` — довільний текст завдовжки до
128 символів:

```json
{"runtime": "other", "runtime_detail": "bash 5.2, curl, jq 1.7"}
```

Списки workers, відомості про task queue та Waterline показують цей текст поруч
із runtime. Server не інтерпретує його та відхиляє керівні символи, символи
нульової ширини й символи двонапрямленого форматування. Текст написав worker,
тож екрануйте його всюди, де показуєте. `GET /api/cluster/info` перелічує
прийнятні назви у `worker_protocol.worker_runtimes`. Server, який не надсилає
цього поля, відхиляє `other` з `422`.

## Семантика виконання {#execution-semantics}

Транспорт worker є розподіленою координацією at-least-once,
а не доставкою exactly-once:

- replay workflow task відновлює стан із зафіксованої історії
  та не є retry цілого workflow
- коли спливає lease activity task, спробу витрачено, і Server планує ще одну,
  лише якщо це дозволяє
  [політика повторних спроб](../defining-workflows/activities.md#options)
- пізні reports completion чи failure можуть відхилятися як застарілі,
  бо їхню спробу вже закрито

Використовуйте `activity_execution_id` як стандартний ключ віддаленої
ідемпотентності під час звернення worker чи carrier до іншої системи.
Використовуйте `activity_attempt_id` лише якщо downstream-система
має розрізняти окремі спроби того самого логічного виконання activity.

Авторитетний контракт replay, retry, lease expiry, повторної доставки
та exactly-once durable-історії описано в
[гарантіях виконання та ідемпотентності](/docs/constraints/execution-guarantees).

## Міст завдань workflow {#workflow-task-bridge}

Контракт `WorkflowTaskBridge` визначає взаємодію зовнішнього worker
з durable workflow tasks:

| Операція | Опис |
|------|-------------|
| `poll` | Пошук готових workflow tasks за чергою та критеріями сумісності |
| `claim` / `claimStatus` | Claim конкретного task з отриманням lease, який завершується в `lease_expires_at` відповіді, якщо `heartbeat` його не продовжить |
| `historyPayload` | Отримання повної історії replay leased task |
| `historyPayloadPaginated` | Отримання історії сторінками для великих workflows |
| `execute` | Claim та виконання task у процесі через executor пакета |
| `complete` | Подання команд зовнішнього worker для завершення task |
| `fail` | Запис помилки task зовнішнім worker |
| `heartbeat` | Подовження lease отриманого task |

### Історія зі сторінками {#paginated-history}

Для workflows з великою історією отримуйте події сторінками
через `historyPayloadPaginated`:

```php
use Workflow\V2\Contracts\WorkflowTaskBridge;

$bridge = app(WorkflowTaskBridge::class);

$afterSequence = 0;
$allEvents = [];

do {
    $page = $bridge->historyPayloadPaginated($taskId, $afterSequence, 500);
    $allEvents = array_merge($allEvents, $page['history_events']);
    $afterSequence = $page['next_after_sequence'] ?? $afterSequence;
} while ($page['has_more']);
```

Стандартний розмір сторінки — 500 подій, що відповідає
`WorkerProtocolVersion::DEFAULT_HISTORY_PAGE_SIZE` і
`default_history_page_size` capabilities worker-протоколу Server.
Максимум — 1000. Server може оголосити інше дієве стандартне значення
в worker-protocol manifest, тому читайте capability замість жорсткого
задання числа. Відповідь містить `has_more` та `next_after_sequence`
для cursor pagination.
Сторінка також закінчується на 8 MiB payload-ів, але завжди містить щонайменше одну подію.

Історія worker-а може показувати одну подію інакше, ніж власна історія
запуску. Щойно історія, яку читає worker, містить застосування signal-у, подія
`SignalReceived` цього signal-у несе ще один член payload — `workflow_sequence`.
Він містить sequence події `SignalApplied`, яка
застосувала signal. Збережена подія ніколи не змінюється, а маршрут історії
запуску та експорт історії показують її без цього члена. Щойно член з'явився,
він ніколи не змінюється. Worker, який порівнює кешований `SignalReceived` зі
свіжою сторінкою, мусить вважати обидві форми однією подією. Правило —
`x-durable-workflow-signal-received-late-sequence` в
[OpenAPI worker-протоколу](/platform-protocol-specs/worker-protocol-api.openapi.yaml).

У Native Server сторінка історії може закінчуватися подіями, записаними вже після
отримання task, тобто далі за `last_history_sequence`, що надійшов разом із ним.
Тоді сторінка містить новий `last_history_sequence` цього run. Воркер може
використовувати ці події, і Server приймає команди, які з них випливають.
Читайте сторінки, доки `next_history_page_token` не стане `null`, і перевіряйте,
що в послідовності немає пропусків.

Наступний task цього run може повідомити про результат, який воркер уже
використав. Якщо такий task не приносить нічого нового, завершіть його через
[`WorkflowTaskWaitingForHistory`](#completion-heartbeat-and-fail-requests). Лише
воркер, зареєстрований для `workflow_task_turns`, отримує сторінки, які
закінчуються там, де закінчувалася історія в момент отримання task.

### Стиснення історії {#history-compression}

Для workflows з дуже великою історією bridge чи Server може стиснути
payload подій для зменшення передачі. Стиснення явно вмикається
ініціатором через параметр на зразок `Accept-Encoding`.

Коли кількість подій відповіді перевищує поріг стиснення 50,
bridge може повернути:

- `history_events`: `[]`, порожній масив, що вказує на події у стисненому полі
- `history_events_compressed`: стиснений payload у base64
- `history_events_encoding`: алгоритм `gzip` або `deflate`

Ініціатор декодує base64, розпаковує вказаним алгоритмом і декодує JSON
для відновлення початкового масиву `history_events`.

```php
use Workflow\V2\Support\HistoryPayloadCompression;

// Compress a history payload for transfer (bridge/server side).
$compressed = HistoryPayloadCompression::compress($payload, 'gzip');

// Decompress on the worker side.
$original = HistoryPayloadCompression::decompress($compressed);
```

Якщо ініціатор не запитує стиснення або кількість подій нижча за поріг,
відповідь містить стандартний нестиснений масив `history_events`.

### Семантика long poll {#long-poll-semantics}

Обидві операції `poll` підтримують необов'язковий long-poll mode.
За параметра `timeout_seconds` bridge чи Server утримує підключення
до вказаного часу в очікуванні готового відповідного task
замість негайного порожнього результату.

| Параметр | Стандартне значення | Мінімум | Максимум |
|-----------|---------|-----|-----|
| `timeout_seconds` | 30 | 1 | 60 |

Native Server приймає `timeout_seconds` від 0 до 60. `0` повертає відповідь одразу.
Без цього параметра Server чекає `DW_WORKER_POLL_TIMEOUT` секунд, за замовчуванням 30.

Поведінка:

- Якщо task стає готовим під час очікування, він повертається негайно.
- Якщо timeout спливає без task, відповідь зберігає звичайну poll-оболонку
  та повертає `task: null` із `poll_status: "empty"`.
- Після порожньої long-poll відповіді клієнт має повторити запит негайно,
  якщо не завершує роботу.
- HTTP timeouts транспорту мають перевищувати 60 секунд
  для запобігання передчасному disconnect.

Перевіряйте `poll_status`, перш ніж вважати, що порожній poll означає
вільну місткість. [Статус poll-відповіді](#poll-response-status) містить
усі значення.

```php
use Workflow\V2\Support\WorkerProtocolVersion;

$semantics = WorkerProtocolVersion::longPollSemantics();
// ['default_timeout_seconds' => 30, 'min_timeout_seconds' => 1, 'max_timeout_seconds' => 60]

// Clamp a caller-supplied timeout to the valid range.
$clamped = WorkerProtocolVersion::clampLongPollTimeout($userTimeout);
```

### Статус poll-відповіді {#poll-response-status}

Server зберігає один контракт poll-відповіді для polling
workflow tasks, activity tasks і query tasks:

- `task`: payload leased task або `null`, якщо lease не видано.
- `poll_status`: машиночитаний результат спроби poll.
- `protocol_version` та `server_capabilities`: повернуті поля
  worker-protocol manifest.

Workers мають перевіряти `poll_status` перед припущеннями
щодо `task` для конкретного маршруту:

| `poll_status` | Типовий HTTP status | Значення |
| --- | --- | --- |
| `leased` | `200` | Server видав lease роботи, `task` містить payload. |
| `empty` | `200` | До повернення poll не було готового відповідного task. Poll для activity повертає це значення й тоді, коли видачу з черги призупинено. |
| `task_queue_changed` | `200` | Лише для worker, зареєстрованого з можливістю `cross_kind_poll_wake`: у черзі з'явилася інша робота. Знову виконайте poll для кожного виду task. |
| `workflow_task_pending` | `200` | Лише для poll query tasks. Спершу треба обробити workflow task цього запуску, а потім query. Виконайте poll для workflow tasks. |
| `workflow_task_leased` | `200` | Лише для poll query tasks. Worker обробляє workflow task цього запуску, і query чекає на нього. Виконайте poll ще раз. |
| `stale_worker_registration` | `200` | Реєстрацію воркера замінено, або воркер надто довго не виходив на зв'язок. Див. [Heartbeat воркера](#worker-heartbeats). |
| `no_workflow_capability` | `200` | Poll для workflow tasks запитав також tasks перевірки update, але worker не зареєстрував жодного типу workflow. |
| `draining` | `409` | Група build ID worker у drain. Server відмовляє в новому lease і повертає `reason: "worker_draining"`. |
| `conflict` | `409` | Цей `poll_request_id` уже використано для інших видів task. Подробиці є в `reason`. |
| `unsupported` | `409` | Poll запитав tasks перевірки update, але worker не зареєстрував цієї можливості. |
| `long_poll_capacity_exhausted` | `429` | Server уже утримує стільки poll в очікуванні, скільки дозволено. Зачекайте час, указаний у `Retry-After`, і виконайте poll ще раз. |
| `storage_pressure`, `storage_admission_unavailable` | `503` | Сховищу Server бракує місця, або його стан невідомий. Зачекайте `retry_after_seconds` і виконайте poll ще раз із тим самим `poll_request_id`. |

Інші відмови можуть надходити без `poll_status`, наприклад
`worker_not_registered` або `backend_unavailable`. Тоді перевіряйте `reason`.

### Запити completion, heartbeat і fail {#completion-heartbeat-and-fail-requests}

Endpoints workflow-task `complete`, `heartbeat` та `fail` вимагають
повторення worker двох полів ідентичності lease з відповіді poll чи claim:

| Поле | Тип | Опис |
|------|------|-------------|
| `lease_owner` | string | Ідентичність worker-власника lease task. Має збігатися з `lease_owner` із `poll` чи `claim`. |
| `workflow_task_attempt` | integer ≥ 1 | Номер спроби leased task. Має збігатися з `workflow_task_attempt` із `poll` чи `claim`. |

Застарілі спроби чи неправильні власники lease відхиляються перед
застосуванням команд. Worker зі спливлим lease не може зафіксувати
команди replay для task, який уже отримав інший claim.

Workflow-task `complete` має містити принаймні одну команду; порожній масив `commands` відхиляється з `422`. Коли task не має нічого нового для запису, наприклад task із сигналом, обробник якого нічого не планує, або хід, у якому всі відкриті очікування ще тривають, завершіть його через `fail` з `failure.type: "WorkflowTaskWaitingForHistory"`:

```json
{
  "lease_owner": "py-worker-1",
  "workflow_task_attempt": 1,
  "registration_token": "<registration-token>",
  "failure": {
    "message": "No new commands",
    "type": "WorkflowTaskWaitingForHistory"
  }
}
```

Native Server відповідає `outcome: "waiting_for_history"` і не повторює task. Run чекає на наступне стійке пробудження. Якщо task застосував update, натомість завершіть task відповіддю на цей update. Будь-який інший тип збою повторює workflow task з наступним `workflow_task_attempt`.

Endpoints і тіла запитів:

- `POST /api/worker/workflow-tasks/{task_id}/complete` — потребує
  `lease_owner`, `workflow_task_attempt` та непорожнього масиву `commands`.
  Форми команд наведено в [типах команд](#command-types).
- `POST /api/worker/workflow-tasks/{task_id}/heartbeat` — потребує
  `lease_owner` та `workflow_task_attempt`. Повертає поновлений expiry lease
  та поточний статус run.
- `POST /api/worker/workflow-tasks/{task_id}/fail` — потребує
  `lease_owner`, `workflow_task_attempt` та об'єкта `failure`
  з обов'язковим `message` і необов'язковими `type` та `stack_trace`.
  Якщо аргументи сигналу не підходять до workflow, задайте
  `failure.reason` значення `invalid_signal_arguments`, а `failure.sequence` —
  послідовність його `SignalReceived`. Тоді Server відхиляє сигнал, і запуск
  продовжується без нього. Робіть це лише під час першого читання сигналу й лише
  якщо workflow відтоді нічого не записав.

Приклад запиту complete:

```json
{
  "lease_owner": "py-worker-1",
  "workflow_task_attempt": 1,
  "commands": [
    { "type": "complete_workflow" }
  ]
}
```

Приклад запиту heartbeat:

```json
{
  "lease_owner": "py-worker-1",
  "workflow_task_attempt": 1
}
```

Приклад запиту fail:

```json
{
  "lease_owner": "py-worker-1",
  "workflow_task_attempt": 1,
  "failure": {
    "message": "Replay mismatch at event 7",
    "type": "DeterminismFailed"
  }
}
```

### Реєстраційний токен lease {#lease-registration-token}

Власника lease та номер спроби бачать інші воркери, тож вони не доводять, яка реєстрація тримає lease. Реєстрація воркера повертає `registration_token`, а відповідь реєстрації оголошує `server_capabilities.lease_registration_token` з `field: "registration_token"`. Надсилайте цей токен як `registration_token` у таких запитах:

- кожен запит lease: завершення, збої та heartbeat задач workflow, activity, query і валідації оновлень;
- подовження lease, звіти про скасування та про області скасування;
- історія задач workflow та історія продовження (continuation);
- heartbeat флоту (`POST /api/worker/heartbeat`);
- створення, heartbeat і закриття сесій воркера.

Кожен воркер має його надсилати. Відсутній або застарілий токен відхиляється з `409 lease_credential_mismatch` (сесії воркера: `409 stale_worker_registration`), і нічого не змінюється. Воркер, який має токен, знімає реєстрацію через `POST /api/worker/registrations/{worker_id}/deregister`. Повторна реєстрація змінює токен. `worker_id` належить одному живому процесу: ніколи не використовуйте його для двох запущених процесів.

Коли воркер реєструється знову:

- Його workflow task одразу повертаються в чергу.
- Activity, що виконується, зберігає свій lease. Доки lease не закінчився, воркер може повідомити результат activity та подовжити її lease за допомогою токена, з яким її отримано, або нового токена. Якщо lease закінчується без результату, рішення визначає [політика повторних спроб](../defining-workflows/activities.md#options).

SDK надсилають токен самостійно.

### Heartbeat воркера {#worker-heartbeats}

Воркер підтримує свою реєстрацію активною через `POST /api/worker/heartbeat`:

```json
{
  "worker_id": "py-worker-1",
  "registration_token": "<registration-token>",
  "process_metrics": {
    "process_id": 4711,
    "host": "orders-7f9c",
    "process_started_at": "2026-12-22T08:00:00Z"
  }
}
```

`process_metrics` необов'язковий, і реєстрація також його приймає. Недійсне значення відхиляється з `422 invalid_worker_definition`.

| Член | Тип | Значення |
| --- | --- | --- |
| `process_id` | ціле число ≥ 0 | Разом із двома наступними ідентифікує процес. |
| `host` | рядок до 255 символів | Ім'я хоста або pod. |
| `process_started_at` | рядок до 64 символів | Коли процес запущено. |
| `cpu_percent`, `memory_bytes`, `process_uptime_seconds` | число ≥ 0 | Показуються операторам. |

`GET /api/workers/{workerId}` показує, що воркер повідомив востаннє. Відповідь на heartbeat містить, зокрема:

```json
{
  "worker_id": "py-worker-1",
  "acknowledged": true,
  "heartbeat_interval_seconds": 10,
  "stale_after_seconds": 30
}
```

- `heartbeat_interval_seconds`: як часто надсилати heartbeat. Відповідь на реєстрацію також його містить.
- `stale_after_seconds`: як довго воркер може не виходити на зв'язок, перш ніж його реєстрація застаріє. Значення задає [`DW_WORKER_STALE_AFTER_SECONDS`](./server-config-reference.md).

**Після перерви у зв'язку.** Poll із поточним `registration_token` зараховується як heartbeat. Тому після збою воркер може продовжувати poll без повторної реєстрації. Poll без токена повертає `task: null` з `poll_status: "stale_worker_registration"`, доки воркер не надішле heartbeat або не зареєструється знову.

**Поки poll відкритий:**

| Подія | Poll із `registration_token` | Poll без нього |
| --- | --- | --- |
| Воркер надсилає heartbeat. | Залишається відкритим | Залишається відкритим |
| Heartbeat для того самого `worker_id` називає інший процес у `process_metrics`. | Залишається відкритим | Завершується з `stale_worker_registration` |
| Той самий `worker_id` реєструється знову. | Завершується з `stale_worker_registration` | Завершується з `stale_worker_registration` |

Надсилайте токен з кожним poll. Якщо poll із токеном завершується з `stale_worker_registration`, ця реєстрація закінчилася, і воркер має зареєструватися знову. Heartbeat, відхилений з `409 worker_registration_superseded`, означає те саме, але тоді воркеру потрібен новий `worker_id`.

**Після 401 або 403** Server не приймає API-токен worker. Якщо це сталося з першим запитом,
worker зупиняється з помилкою. Пізніше він записує помилку в журнал і пробує знову, з дедалі
більшими паузами. Він зупиняється, коли один вид запитів, наприклад poll або heartbeat,
відхиляють уже 5 хвилин. Так діють усі SDK, а ці 5 хвилин можна змінити в налаштуваннях.

### Типи команд {#command-types}

Під час completion workflow task зовнішній воркер подає список
типізованих команд. Один completion може мати не більше однієї
термінальної команди, і Server застосовує її після решти команд.
[Довідник команд workflow task](./workflow-task-commands.md) описує
поля кожної команди, її відмови та історію, яку вона записує.

| Тип | Термінальна | Обов'язкові поля | Опис |
|------|----------|-----------------|-------------|
| `schedule_activity` | ні | `activity_type`, `arguments` | Планування activity task |
| `start_timer` | ні | `delay_seconds` | Планування durable timer |
| `start_child_workflow` | ні | `workflow_type`, `arguments` | Запуск child workflow run |
| `open_signal_wait` | ні | `signal_name` | Очікування іменованого сигналу як учасника selection |
| `open_condition_wait` | ні | немає | Очікування condition, за потреби з тайм-аутом |
| `resolve_condition_wait` | ні | `sequence` | Завершення очікування condition, коли той істинний |
| `cancel_selection_operation` | ні | усі поля | Скасування учасника selection, що програв |
| `complete_update` | ні | `update_id`, `result` | Відповідь на застосований update його результатом |
| `fail_update` | ні | `update_id`, `message` | Відповідь на застосований update помилкою |
| `record_side_effect` | ні | `result` | Запис детермінованого результату side effect |
| `record_version_marker` | ні | `change_id`, `version`, `min_supported`, `max_supported` | Запис рішення версіювання |
| `record_local_activity` | ні | `activity_type`, `outcome`, `attempts` | Звіт про local activity та її спроби |
| `upsert_search_attributes` | ні | `attributes` | Upsert індексованих metadata run |
| `upsert_memo` | ні | `entries` | Upsert неіндексованих записів memo |
| `signal_external_workflow` | ні | `workflow_id`, `signal_name`, `arguments` | Надсилання сигналу іншому workflow |
| `request_scope_cancellation` | ні | `scope_id` | Скасування cancellation scope |
| `start_service_operation` | ні | `endpoint_name`, `service_name`, `operation_name`, `request_payload` | Виклик service operation |
| `complete_workflow` | так | `result` | Завершення run |
| `fail_workflow` | так | `message` | Позначення run невдалим |
| `continue_as_new` | так | немає | Закриття run та запуск наступного, необов'язкові `arguments`, `workflow_type` |

Server перелічує команди, які він приймає, у
`server_capabilities.supported_workflow_task_commands`. Паралельні групи та
selections описуються полями команд-учасників; дивіться
[Паралельні групи](./workflow-task-commands.md#parallel-groups).

`schedule_activity` приймає необов'язкові `queue`, `retry_policy`,
`start_to_close_timeout`, `schedule_to_start_timeout`,
`schedule_to_close_timeout` та `heartbeat_timeout`.
`retry_policy` використовує `max_attempts`, `backoff_seconds`
і `non_retryable_error_types`.

`max_attempts` рахує загальну кількість спроб, включно з першою. Без нього обмеження немає. Без `backoff_seconds` затримки становлять 1, 2, 4, 8, 16, 32, 64, а далі завжди 100 секунд. Коли `backoff_seconds` вичерпано, його останнє значення повторюється. Для `max_attempts: 5` і `backoff_seconds: [1, 2]` чотири затримки перед повторними спробами становлять `[1, 2, 2, 2]` секунди. Порожній список `backoff_seconds: []` запитує негайні повторні спроби без backoff у межах обмежень кількості спроб і часу.

Політика записується під час планування activity. Зберігайте записані затримки для цієї activity, зокрема під час replay з пізнішим SDK. Не перераховуйте їх із нових типових значень.

`start_child_workflow` приймає необов'язкові `parent_close_policy`,
`retry_policy`, `execution_timeout_seconds` та `run_timeout_seconds`.
`parent_close_policy` є `abandon`, `request_cancellation` або `terminate`. Дивіться
[політику закриття батьківського workflow](/docs/features/child-workflows/#parent-close-policy).
Child retry policy використовує той самий об'єкт `max_attempts`,
`backoff_seconds` та `non_retryable_error_types`, що й activities.
Retry backoff діє після невдалого child run. Некоректні child start commands
є помилками протоколу та не витрачають child retry attempts.

`complete_update` закриває застосований update з `update_id` після того, як воркер
виконав його обробник. Його `result` використовує ту саму оболонку
`{codec, blob}`, що й результати completion workflow.
`fail_update` закриває update як невдалий і приймає
необов'язкові `exception_class`, `exception_type` та `non_retryable`
разом з обов'язковим `message`.

Workflow бачить кожен сигнал, який він забирає, перш ніж [закритися](../features/signals.md#what-the-server-records-and-refuses). Якщо такий сигнал надійшов після видачі task, а завершення містить термінальну команду, Native Server відкладає закриття. Квитанція завершення все одно містить `outcome: "completed"` і `recorded: true`, але `run_status` лишається відкритим (наприклад, `"waiting"`), а `created_task_ids` називає новий workflow task, історія якого застосовує сигнал. Термінальна команда не записується в історію. Воркер ухвалює рішення знову на цьому task і повторно надсилає термінальну команду, якщо вона досі актуальна. Щоб дізнатися, чи закрився run, читайте `run_status`, а не `outcome`. Так відкладаються `complete_workflow` і `continue_as_new`; `fail_workflow` — ні.

### Сигнали та updates у workflow task {#signal-delivery-tasks}

Server записує сигнал як `SignalReceived`, а update як `UpdateAccepted`, щойно їх
приймає. Якщо run забирає повідомлення й не має відкритого workflow task, Server створює
його. Якщо воркер уже має task цього run, повідомлення чекає наступного.

Видаючи workflow task, Server спершу застосовує кожен сигнал і кожен update, що надійшли
раніше, хоч би що розбудило run. У порядку надходження він записує:

- [`SignalApplied`](./history-events.md#signalapplied) для сигналу. Якщо сигнал забирає
  відкрите очікування сигналу, подія містить його `signal_wait_id` і `sequence`. Якщо
  очікування належить до selection, далі йде `SelectionResolved`.
- [`UpdateApplied`](./history-events.md#updateapplied) для update, з його аргументами й
  `sequence` — кроком workflow, перед яким стоїть update.

Воркер читає їх в історії task. Жодне інше поле task не називає сигнал чи update. Місце
цих подій показує, коли workflow побачив повідомлення: перед наступним кроком, який
записує історія. Під час replay обробники виконуються саме там, у тому самому порядку,
перш ніж workflow продовжиться.

**Які сигнали забирає run.** Run забирає сигнал, коли для нього відкрите очікування, коли
відкритий будь-який condition або коли workflow оголошує для нього обробник. Оголошення
беруться з `workflow_command_contracts` у реєстрації воркера. На старті це
`declared_signals` у події `WorkflowStarted` цього run. Від першого завершення, яке приймає
Server, враховуються оголошення воркера, що завершив останній workflow task. Воркер, який
нічого не оголошує для типу workflow, залишає їх без змін.

Для пізнішого task лишаються:

- сигнал, який у run ще ніщо не забирає;
- update, для якого воркер, що отримує claim, не має обробника, і те, що надійшло після
  нього;
- те, що надійшло після ліміту часу, доки раніше повідомлення ще може вчасно завершити це
  очікування;
- те, що лишилося після 200 повідомлень; його отримує наступний task, у тому самому порядку;
- update, що надійшов після того, як workflow отримав своє скасування. Він закривається
  разом із run.

**Відповідайте на кожен update.** Update з `UpdateApplied` і без `UpdateCompleted`
відкритий. Воркер виконує його обробник і відповідає командою
[`complete_update`](./workflow-task-commands.md#complete_update) або
[`fail_update`](./workflow-task-commands.md#fail_update). Workflow продовжується в тому
самому завершенні. Якщо воркер зупиняється або позначає task невдалим, наступний воркер
знаходить ті самі updates застосованими й відкритими.

Якщо cancel чи terminate закриває run під час lease workflow task,
виклики task `history`, `heartbeat`, `complete` і `fail` зберігають
оболонку worker-протоколу, але відхиляються з `reason: "run_closed"`.
Відповідь також містить `can_continue: false`, `cancel_requested: true`
та конкретний `stop_reason`, наприклад `run_cancelled` чи `run_terminated`.
Workers можуть відрізнити спостереження cancellation від загальної lease error.
`run_closed_reason` і `run_closed_at` із durable-запису run
дають workers змогу логувати точний стан закриття, який зупинив leased task.

Poll-відповіді workflow task містять сталий контекст resume,
скопійований із durable payload task:

| Поле | Значення |
|------|---------|
| `workflow_wait_kind` | Очікування, результат якого розбудив task: `activity`, `child`, `condition` або `timer`. `null` для старту, звичайного replay, сигналу та update |
| `open_wait_id` | Стала ідентичність очікування, наприклад `activity:{id}` чи `timer:{id}` |
| `resume_source_kind` / `resume_source_id` | Durable-джерело wake task, наприклад `activity_execution`, `timer` чи `child_workflow_run` |
| `workflow_command_id` | ID команди площини керування, яка створила task, за наявності |
| `activity_execution_id` / `activity_attempt_id` / `activity_type` | Ідентифікатори activity після успішного чи невдалого completion activity |
| `child_call_id` / `child_workflow_run_id` | Ідентифікатори очікування child під час визначення результату child workflow |
| `timer_id` / `condition_wait_id` | Ідентифікатори чистого timer та timer-backed condition під час resume після timer |
| `condition_key` / `condition_definition_fingerprint` | Стала мітка condition та fingerprint predicate, записані timer-backed очікуванням condition |
| `workflow_sequence` / `workflow_event_type` | Sequence історії та тип події event-backed tasks результату activity, child чи timer |

Незастосовні поля мають значення `null`. За ними воркер може пов'язати task із
результатом, який його розбудив. Що робить workflow, вирішує історія.

`started_at` — це час claim. Після
[очікування condition](./workflow-task-commands.md#resolve_condition_wait) це час
workflow.

### Перевірка сигналу перед відкриттям очікування {#signal-before-wait}

Server застосовує кожен сигнал один раз. Якщо workflow оголошує для нього обробник або
чекає на condition, сигнал може бути застосований, перш ніж workflow дійде до свого
очікування цього сигналу. Server не поєднує застосований сигнал з очікуванням, відкритим
пізніше. Таке очікування лишилося б відкритим.

Тому, перш ніж надіслати `open_signal_wait`, воркер шукає в усій історії `SignalApplied` з
цим іменем, якого workflow ще не використав. Перш ніж надіслати selection, він шукає
сигнал, на який чекає один з учасників. Якщо такий є, workflow отримує його, а воркер не
надсилає очікування. Replay має дійти з історії до того самого рішення.

Сигнал, що має лише `SignalReceived`, — інший випадок. Воркер відкриває очікування, а
Server застосовує до нього сигнал, коли видає наступний task.

### Читання потоку повідомлень {#message-stream-signals}

Повідомлення з [потоку повідомлень](../features/message-streams.md) надходить до воркера
як сигнал з іменем `__durable_workflow_message_stream`. Поле `schema` його аргументу каже,
що це:

| `schema` | Значення |
| --- | --- |
| `durable-workflow.v2.message-stream.message` | Повідомлення з його `position` у потоці `stream_name`. Як і будь-який сигнал, workflow бачить його, починаючи з його `SignalApplied`. |
| `durable-workflow.v2.message-stream.cursor` | Позиція, з якої починається запуск після continue-as-new: `through_position` у потоці `stream_name`. **Вона діє, починаючи з її `SignalReceived`.** У першому task запуску вона ще не має `SignalApplied`. |

Workflow читає повідомлення в порядку `position`. Завершення повідомляє в
`message_stream_cursors`, що прочитано, а в `message_stream_waits` з `after_position` — що
workflow чекає на наступне повідомлення.

Воркер, який чекає на `SignalApplied` початкової позиції, починає новий запуск з 0. Server
відхиляє його завершення з `422`: "The pending wait must start after the durable stream
cursor." Тоді запуск стоїть на місці.

### Обчислення conditions у кожному task {#condition-after-signal}

Сигнал чи update не завершує очікування condition, бо лише воркер може сказати, чи
condition істинний. У кожному task, після виконання обробників, воркер обчислює кожен
відкритий condition. Для істинного він надсилає
[`resolve_condition_wait`](./workflow-task-commands.md#resolve_condition_wait), для
хибного — нічого. Він ніколи не відкриває очікування повторно.

## Завдання query {#query-tasks}

Коли query площини керування спрямований до workflow, чий код належить
зовнішньому runtime, окремий Server не може replay його в PHP-процесі.
Натомість він створює тимчасовий query task і чекає активного worker
з підтримкою query на task queue workflow. Це включає віддалені
PHP SDK workers, чий код workflow перебуває поза процесом Server.

Query tasks є read-only. Workers replay надану історію,
викликають зареєстрований query handler і complete чи fail query task.
Вони не записують durable-події історії та не повторюються
після timeout query площини керування в ініціатора.

| Endpoint | Опис |
|----------|-------------|
| `POST /api/worker/query-tasks/poll` | Long poll query task зареєстрованої task queue worker |
| `POST /api/worker/query-tasks/{query_task_id}/complete` | Подання результату query |
| `POST /api/worker/query-tasks/{query_task_id}/fail` | Відхилення чи помилка query |

Poll-запит:

```json
{
  "worker_id": "py-worker-1",
  "task_queue": "orders"
}
```

Poll-відповідь:

```json
{
  "poll_status": "leased",
  "task": {
    "query_task_id": "01J...",
    "query_task_attempt": 1,
    "workflow_id": "order-123",
    "run_id": "01J...",
    "workflow_type": "order-processing",
    "query_name": "status",
    "payload_codec": "avro",
    "workflow_arguments": { "codec": "avro", "blob": "<base64-avro-bytes>" },
    "query_arguments": { "codec": "avro", "blob": "<base64-avro-bytes>" },
    "history_events": [],
    "task_queue": "orders",
    "lease_owner": "py-worker-1",
    "lease_expires_at": "2026-04-18T12:00:00.000000Z"
  },
  "protocol_version": "1.20",
  "server_capabilities": { "query_tasks": true }
}
```

`task` дорівнює `null`, якщо poll не видав lease. Використовуйте
`poll_status`, щоб розрізняти звичайне порожнє очікування, throttling
та тимчасову недоступність черги. Worker має повторити `lease_owner`
і `query_task_attempt` під час completion чи failure.
Застарілі спроби та неправильні власники leases відхиляються.

Запит complete:

```json
{
  "lease_owner": "py-worker-1",
  "query_task_attempt": 1,
  "result": { "status": "ready" },
  "result_envelope": { "codec": "avro", "blob": "<base64-avro-bytes>" }
}
```

Запит fail:

```json
{
  "lease_owner": "py-worker-1",
  "query_task_attempt": 1,
  "failure": {
    "reason": "rejected_unknown_query",
    "message": "unknown query 'status'",
    "type": "QueryFailed"
  }
}
```

Використовуйте `reason: "rejected_unknown_query"`, якщо тип workflow
не має відповідного query handler. Ініціатор площини керування отримує `404`.
Коли контракт run оголошує queries (`declared_queries` у `WorkflowStarted`),
Native Server сам відповідає на неоголошене ім'я query кодом `404` і
`reason: "rejected_unknown_query"` та не створює query task. Аргументи,
що не відповідають оголошеному контракту query, відхиляються з `422` і
`reason: "invalid_query_arguments"`. Коли run не оголошує queries, кожен
query надходить до воркера, який і вирішує. Інші query failures worker мають використовувати `reason: "query_rejected"`
і повертати `409`. За відсутності активного worker, який може прийняти query,
площина керування повертає `query_worker_unavailable`.
Без результату до налаштованого timeout вона повертає `query_worker_timeout`.

## Міст завдань activity {#activity-task-bridge}

Контракт `ActivityTaskBridge` визначає взаємодію зовнішнього worker
з activity tasks:

| Операція | Опис |
|------|-------------|
| `poll` | Пошук готових activity tasks за чергою та критеріями сумісності |
| `claim` / `claimStatus` | Claim конкретного activity task з lease |
| `complete` | Запис completion activity з результатом |
| `fail` | Запис failure activity з необов'язковими `failure.details` із codec |
| `status` | Перевірка liveness та стану cancellation без поновлення lease |
| `heartbeat` | Подовження lease та повідомлення необов'язкового прогресу |
| `renew-lease` | Подовження lease без повідомлення прогресу |

Відповіді heartbeat activity містять `can_continue` та `cancel_requested`,
щоб довготривалі activities могли реагувати на запити скасування.
Коли cancel чи terminate рівня run зупиняє leased activity,
відповіді heartbeat, complete та fail також містять
`run_closed_reason` і `run_closed_at`.

`POST /api/worker/activity-tasks/{task_id}/heartbeat` передає обмеження спроби з відповіді poll для activity, `lease_owner` і `activity_attempt_id`, а також `registration_token`, якщо реєстрація його повернула. Поля [знімка прогресу](../features/heartbeats.md#progress-snapshots) (`message`, `current`, `total`, `unit`, `details`) розміщуються на верхньому рівні тіла:

```json
{
  "lease_owner": "worker-1",
  "activity_attempt_id": "01J...",
  "registration_token": "<registration-token>",
  "message": "chunk 2",
  "current": 2,
  "total": 5
}
```

Server відхиляє поле `worker_id` або вкладений об'єкт `progress` з `422` і `reason: "unsupported_request_field"`.

`POST /api/worker/activity-tasks/{task_id}/renew-lease` приймає `lease_owner`,
`activity_attempt_id` і `registration_token`. Lease закінчується в момент
`lease_expires_at`: типово через п'ять хвилин, або щонайбільше через 60 секунд,
якщо worker узяв activity під час очищення скасованого запуску. Подовжуйте його раніше, поки activity виконується.
Інакше Server запустить activity ще раз.

`POST /api/worker/activity-tasks/{task_id}/fail` передає те саме обмеження
й розміщує failure в об'єкті `failure`. Native Server читає лише `failure`;
члени верхнього рівня `message`, `exception_type` чи `non_retryable`
ігноруються.

```json
{
  "lease_owner": "worker-1",
  "activity_attempt_id": "01J...",
  "registration_token": "<registration-token>",
  "failure": {
    "message": "card declined",
    "type": "CardDeclined",
    "non_retryable": true
  }
}
```

`failure.message` обов'язковий. Необов'язкові члени: `type`, `class`,
`code` (ціле число), `stack_trace`, `non_retryable`, `retryable`, `kind`,
`timeout_type` (`schedule_to_start`, `start_to_close`, `schedule_to_close`,
`heartbeat` або `deadline_exceeded`), `cancelled`, `malformed_output`,
`details` (оболонка `{codec, blob}`), `diagnostics` і
`runtime_diagnostics`. Failure повторюється за retry policy activity,
якщо тільки `non_retryable` не дорівнює `true` або його `type` чи `class`
не входить до `non_retryable_error_types` цієї політики.

## Кодеки даних {#payload-codecs}

Кожен рядок bytes payload через межу worker-протоколу позначений
**`payload_codec`**, що визначає формат blob. V2 використовує один
мовно-незалежний codec **`avro`**, щоб будь-який SDK (Go, PHP, Python,
Rust, TypeScript) міг кодувати та декодувати payload без спільного
runtime чи app key. Активний Server оголошує підтримку codecs у
**`capabilities.payload_codecs`** відповіді `GET /api/cluster/info`.

### Кодек `avro` {#the-avro-codec}

`avro` є кодеком типізованих значень v2. Кожен payload використовує
закріплену рекурсивну схему `durable_workflow.protocol.Value`
та стандартне обрамлення Avro single-object. Іменовані гілки зберігають
булеві значення, знакові 64-бітові цілі числа, скінченні числа подвійної точності,
байти, рядки UTF-8, списки та мапи з рядковими ключами без схем окремих workflows
чи реєстру.
Дивіться [протокол Avro Value](/docs/polyglot/avro-value-protocol/).

Server також може обмінюватися payload з worker в Avro JSON, тобто тим самим
Value, записаним як JSON: `{"codec":"avro-json","value":…}`. Кожна поверхня має
окремий перемикач, типово вимкнений, а строгому worker бінарний формат не
надсилається взагалі, тож бібліотека Avro йому не потрібна. Дивіться [Як написати
worker без SDK](/docs/polyglot/worker-without-sdk/).

### Формат передачі: оболонка payload {#wire-format-payload-envelope}

Поля з bytes payload (`arguments`, `result`, `payload` тощо)
надають codec поруч із непрозорим рядком. Poll-відповіді мають вигляд:

```json
{
  "task_id": "...",
  "payload_codec": "avro",
  "arguments": {
    "codec": "avro",
    "blob": "<base64-avro-bytes>"
  },
  "history_events": [ ... ]
}
```

Worker читає `payload_codec` і підтверджує `avro` перед декодуванням.
Невідомий codec є помилкою. Worker не має визначати формат за вмістом чи вгадувати.

Completions activity надсилають `result` у тій самій оболонці `{codec, blob}`.
Failures activity можуть надсилати структуровані діагностичні payload
під `failure.details`. За наявності це також оболонка `{codec, blob}`.
Server зберігає details blob без змін і записує `details_payload_codec`
з durable payload помилки, щоб workers не на PHP могли передавати
діагностичні дані в обидва боки без PHP serialization.

Сталий міжмовний контракт помилки включає `activity_type`,
`failure_category`, `exception_type`, `message`, `code`, `non_retryable`
та `details` із codec. Runtime-поля, зокрема назви класів винятків,
шляхи source files, номери рядків і stack traces, є лише діагностикою.
SDK не мають надавати їх у стандартному `exception_payload`.
Вони можуть показувати їх лише якщо worker чи Server явно записав
оболонку `diagnostics` або `runtime_diagnostics`.

### Запуск workflow {#starting-a-workflow}

`POST /api/workflows` приймає `input` у двох формах:

1. **Звичайний JSON-масив** — Server перетворює кожне JSON-значення
   на закріплену Avro Value schema. JSON input не може виразити bytes branch.
   Клієнти, яким потрібні bytes, надсилають явну Avro envelope.

   ```json
   { "workflow_type": "MyWorkflow", "input": ["hello", 42] }
   ```

2. **Явна оболонка** — для клієнтів із уже закодованими bytes:

   ```json
   {
     "workflow_type": "MyWorkflow",
     "input": { "codec": "avro", "blob": "<base64-avro-bytes>" }
   }
   ```

Server зберігає blob без змін і позначає run codec `avro`.

Codec зберігається на `WorkflowRun` і **діє протягом життя run**:
аргументи activities, результати, аргументи signals/updates
та вхідні дані child workflows кодуються Avro.

## Отримання мостів {#resolving-the-bridges}

Обидва bridges зареєстровані в контейнері Laravel
та доступні безпосередньо:

```php
use Workflow\V2\Contracts\WorkflowTaskBridge;
use Workflow\V2\Contracts\ActivityTaskBridge;

$workflowBridge = app(WorkflowTaskBridge::class);
$activityBridge = app(ActivityTaskBridge::class);
```

## Пов'язані настанови {#related-guides}

- [Server](./server.md) описує endpoints площини керування
  та форму розгортання, які надають цей протокол.
- [Як написати worker без SDK](./worker-without-sdk.md) показує, як `dw` створює
  невеликий worker, який можна взяти за зразок для вашої мови.
