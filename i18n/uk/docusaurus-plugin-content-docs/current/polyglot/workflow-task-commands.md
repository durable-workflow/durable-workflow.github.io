---
sidebar_position: 6
title: Команди workflow task
description: Кожна команда, яку воркер може надіслати під час завершення workflow task у Native Server, з кожним полем, його типом, відмовами та історією, яку вона записує.
tags:
  - worker-protocol
  - external-workers
  - polyglot
keywords:
  - команди workflow task
  - довідник команд worker-протоколу
  - метадані паралельної групи
  - поля учасника selection
---

# Команди workflow task {#workflow-task-commands}

Воркер завершує workflow task запитом
`POST /api/worker/workflow-tasks/{task_id}/complete` зі списком команд.
Ця сторінка описує кожну команду, яку приймає Native Server, поле за полем:
що кожна з них записує в історію, що створює і коли її відхиляють. Сторінка
[Worker-протокол](./worker-protocol.md) описує polling, leases і квитанцію
завершення. [Довідник подій історії](./history-events.md) описує кожну подію,
яку записують ці команди.

Запущений Server перелічує команди, які він приймає, у
`server_capabilities.supported_workflow_task_commands`. Надсилайте лише
команди з цього списку.

## Як Server читає завершення {#how-the-server-reads-a-completion}

Native Server перевіряє все завершення, перш ніж щось змінити. Відхилене
завершення нічого не записує, а task лишається в lease воркера, який повідомляє про
невдалий task через маршрут `fail`.

Завершені локальні activity зберігаються, тож жодна не виконується ще раз: якщо `409`
або `422` відхиляє команду, Server записує команди до останньої завершеної локальної
activity перед нею. На цьому claim закінчується. Task одразу пропонується знову, а
будь-який наступний запит старого claim отримує `409` і нічого не записує.

Якщо `422` називає лише поля `commands`, жодне повторення не зробить їх дійсними. Тоді
Server [позначає запуск як заблокований](../monitoring.md#invalid-step) з текстом відмови, а
наступна спроба настає після паузи, що зростає.

1. **Правила полів.** Server перевіряє поля верхнього рівня, а також типи
   й межі полів кожної команди. Помилка — це `422` з
   `reason: "validation_failed"` та об'єктом `errors` з ключами за полями,
   наприклад `commands.0.delay_seconds`. Цілочислові поля також приймають
   рядок із цифр, наприклад `"7"`.
2. **Належність полів.** Поле, що належить іншій команді, відхиляється з
   `422`, наприклад `timeout_seconds` у `schedule_activity` або
   `retry_policy` у `start_timer`. Повідомлення називає команду, яка
   приймає це поле.
3. **Payloads.** Кожне поле payload має містити одне повне значення Avro у
   вигляді оболонки `{"codec": "avro", "blob": "<base64>"}` без інших членів
   або, де це зазначено, як голий base64 blob. Кодек, відмінний від `avro`, —
   це `422 unsupported_payload_codec`. Порожній або завеликий blob (понад
   2 MiB) — це `422 invalid_payload_envelope`. Перевірене
   [посилання на зовнішній payload](./server-api-reference.md#external-payload-reference-envelope)
   може замінити великий payload.
4. **Кожна команда.** Невідомий `type` — це `422 unsupported_workflow_command`.
   Далі кожна команда виконує власні перевірки, описані нижче. Член, який
   команда не приймає, ігнорується, окрім членів, які кожен розділ називає
   відхиленими з `422 unsupported_request_field`.
5. **Пакет.** Може бути не більше однієї термінальної команди
   (`complete_workflow`, `fail_workflow` або `continue_as_new`) у будь-якому
   місці списку. Дві такі команди — це `409 invalid_commands`. Server
   застосовує інші команди в порядку списку, а термінальну — останньою.

Очищення скасованого run може містити будь-яку команду. `continue_as_new` там
закриває run як `cancelled` і не запускає нового.

Скасування можуть запросити й тоді, коли worker виконує завдання, не знаючи про
це. Якщо завершення тоді містить крок, до якого скасування має дійти раніше,
наприклад паралельну групу, дочірній workflow або очікування, що лишається
відкритим, Server завершує claim. Відповідь — `409 task_not_leased` з
`refused_reason: "cancellation_requested"`, і завдання одразу пропонується знову,
вже зі скасуванням. Worker відкидає завдання й не повідомляє про помилку. Дивіться
[кооперативне скасування](../features/cancel-and-terminate.md).

### Послідовності кроків {#step-sequences}

Більшість команд записує крок, і кожен крок отримує наступну послідовність
кроку run у порядку списку: activities, timers, children, очікування, side
effects, version markers, upsert search attributes і memo, зовнішні сигнали,
запити скасування scope і виклики сервісів. Replay
зіставляє кожен крок з історією за його послідовністю, записаною як
`sequence` у події кроку. `resolve_condition_wait`,
`cancel_selection_operation`, `complete_update` і `fail_update` не отримують
послідовності.

### Поля верхнього рівня {#top-level-fields}

| Поле | Тип | Обов'язкове | Значення |
| --- | --- | --- | --- |
| `lease_owner` | рядок | так | Власник lease з poll чи claim. |
| `workflow_task_attempt` | ціле число ≥ 1 | так | Спроба з poll чи claim. |
| `registration_token` | рядок | коли реєстрація його повернула | Дивіться [Реєстраційний токен lease](./worker-protocol.md#lease-registration-token). |
| `commands` | масив | так | Щонайменше одна команда, крім випадків, зазначених нижче. |
| `sticky_cache` | об'єкт | ні | `worker_id`, `workflow_id`, `run_id`, `build_id`, `ttl_seconds` (від 1 до 3600) і необов'язкові `history_last_sequence` та `metrics` (`hit`, `miss`, `eviction`, `forced_cold_replay`). Потребує capability `sticky_execution`. |
| `continuation_tail` | об'єкт | ні | `{"version": 1}` запитує хвіст історії разом із квитанцією. Потребує `sticky_cache.history_last_sequence`. |
| `selection_handle` | об'єкт | ні | Стан очікування учасника selection, що є child чи групою children. Дивіться [Selections](#selections). |
| `activity_poll`, `workflow_poll` | об'єкт | ні | Poll, переданий разом із завершенням. Їхні capabilities — `workflow_task_completion_activity_poll` і `workflow_task_completion_workflow_poll`. |
| `message_stream_cursors`, `message_stream_waits` | масив | ні | Просування курсорів і очікування message streams. |
| `sdk_behavior_flags` | масив рядків | ні | Нові [SDK behavior flags](./server-api-reference.md#sdk-behavior-flags) для активації. |

`commands` може бути порожнім лише тоді, коли тіло містить `sdk_behavior_flags`.
Інакше порожній список відхиляється з `422`. Хід, якому нічого записати, натомість
завершується
[failure очікування історії](./worker-protocol.md#completion-heartbeat-and-fail-requests).

Повторне надсилання того самого тіла повертає першу квитанцію з
`recorded: false` і `reason: "already_completed"` та нічого не записує.

## Огляд команд {#command-summary}

| Команда | Термінальна | Записує |
| --- | --- | --- |
| [`schedule_activity`](#schedule_activity) | ні | `ActivityScheduled` і activity task |
| [`start_timer`](#start_timer) | ні | `TimerScheduled` і timer |
| [`start_child_workflow`](#start_child_workflow) | ні | `ChildWorkflowScheduled` і `ChildRunStarted`, а також child run |
| [`open_signal_wait`](#open_signal_wait) | ні | `SignalWaitOpened` і його timer тайм-ауту |
| [`open_condition_wait`](#open_condition_wait) | ні | `ConditionWaitOpened` і його timer тайм-ауту |
| [`resolve_condition_wait`](#resolve_condition_wait) | ні | `ConditionWaitSatisfied`, а в selection також `SelectionResolved` |
| [`cancel_selection_operation`](#cancel_selection_operation) | ні | `ActivityCancelled` або `TimerCancelled`, потім `SelectionOperationCancelled` |
| [`complete_update`](#complete_update) | ні | `UpdateCompleted` з результатом |
| [`fail_update`](#fail_update) | ні | `UpdateCompleted` із failure |
| [`record_side_effect`](#record_side_effect) | ні | `SideEffectRecorded` |
| [`record_version_marker`](#record_version_marker) | ні | `VersionMarkerRecorded` |
| [`record_local_activity`](#record_local_activity) | ні | Події `Activity*` local activity |
| [`upsert_search_attributes`](#upsert_search_attributes) | ні | `SearchAttributesUpserted` |
| [`upsert_memo`](#upsert_memo) | ні | `MemoUpserted` |
| [`signal_external_workflow`](#signal_external_workflow) | ні | `ExternalSignalRequested`, потім `ExternalSignalDelivered` або `ExternalSignalFailed` |
| [`request_scope_cancellation`](#request_scope_cancellation) | ні | `ScopeCancellationRequested` і `CancellationScopeRequested` |
| [`start_service_operation`](#start_service_operation) | ні | `ServiceCallStarted` або `ServiceCallFailed` |
| [`complete_workflow`](#complete_workflow) | так | `WorkflowCompleted` |
| [`fail_workflow`](#fail_workflow) | так | `WorkflowFailed` |
| [`continue_as_new`](#continue_as_new) | так | `WorkflowContinuedAsNew` і наступний run |

## Команди {#commands}

### `schedule_activity` {#schedule_activity}

Планує activity. Server записує `ActivityScheduled` і створює перший task
activity у її черзі.

| Поле | Тип | Обов'язкове | Значення |
| --- | --- | --- | --- |
| `activity_type` | рядок до 191 символу | так | Тип activity, який оголошують воркери. |
| `arguments` | оболонка payload або голий blob | так | Список аргументів activity. |
| `queue` | рядок до 255 символів | ні | Черга task. За замовчуванням — черга сесії воркера, потім черга run. |
| `connection` | рядок до 255 символів | ні | Назва з'єднання. За замовчуванням — з'єднання сесії воркера. |
| `retry_policy` | об'єкт | ні | `max_attempts` (ціле число ≥ 1, враховує першу спробу, без обмеження, якщо його немає або він `null`), `backoff_seconds` (до 1000 цілих чисел ≥ 0, за замовчуванням 1, 2, 4 і так далі до 100) і `non_retryable_error_types` (до 1000 рядків від 1 до 255 символів). Інші члени ігноруються. Некоректна політика — це `422 invalid_activity_retry_policy`. |
| `start_to_close_timeout` | ціле число секунд ≥ 1 | ні | Ліміт однієї спроби. |
| `schedule_to_start_timeout` | ціле число секунд ≥ 1 | ні | Ліміт очікування в черзі до початку спроби. |
| `schedule_to_close_timeout` | ціле число секунд ≥ 1 | ні | Ліміт усього виконання разом із повторними спробами. |
| `heartbeat_timeout` | ціле число секунд ≥ 1 | ні | Найдовший проміжок між heartbeats. |
| `worker_session` | об'єкт | ні | Прив'язує спроби до сесії воркера: `session_id`, `connection`, `queue`, `requirements`, `lease_seconds`, `ttl_seconds`, `max_concurrent_activities`, `create_if_missing`, `allow_reacquire_after_failure`. Дивіться [Сесії worker](../features/worker-sessions.md). |
| `cancellation_policy` | `try_cancel`, `wait_cancellation_completed` або `abandon` | ні | Як workflow, що чекає, обробляє скасування activity. Потребує claim від кооперативного воркера; інакше `409 activity_cancellation_policy_not_supported`. `abandon` також потребує `schedule_to_close_timeout`. |
| `cancellation_scope_id` | рядок | ні | Дивіться [Належність до cancellation scope](#cancellation-scope-membership). |
| поля групи та selection | | ні | Дивіться [Паралельні групи](#parallel-groups) і [Selections](#selections). |

Тайм-аути мають бути вкладеними: `heartbeat_timeout` ≤ `start_to_close_timeout` ≤
`schedule_to_close_timeout`, і `schedule_to_start_timeout` ≤
`schedule_to_close_timeout`. Тайм-аут, що не є додатним цілим числом, — це
`422 invalid_activity_timeout`. `payload_codec` відхиляється з
`422 unsupported_request_field`, а `input` — з `422`, що називає
`arguments`. Забагато activities в очікуванні в run — це
`409 structural_limit_exceeded`.

### `start_timer` {#start_timer}

Запускає durable timer. Server записує `TimerScheduled` з `timer_id` і
`fire_at` таймера. Коли timer спрацьовує, Server записує `TimerFired` і
створює workflow task.

| Поле | Тип | Обов'язкове | Значення |
| --- | --- | --- | --- |
| `delay_seconds` | ціле число ≥ 0 | так | Затримка. Усередині selection має бути щонайменше 1. |
| `cancellation_scope_id` | рядок | ні | Дивіться [Належність до cancellation scope](#cancellation-scope-membership). |
| `cancellation_cleanup` | об'єкт | для захищеного (shielded) timer у scope | `scope_id`, `request_id` і `delivery_history_event_id`: запит scope і доставка, до яких належить cleanup timer. Дозволено лише з `cancellation_scope_id`. Timer, який спрацював би після дедлайну cleanup, відхиляється. |
| поля групи та selection | | ні | Дивіться [Паралельні групи](#parallel-groups) і [Selections](#selections). |

Від'ємна затримка або затримка, завелика для обчислення часу спрацювання, —
це `422 invalid_timer_delay`. `cancellation_cleanup` без
`cancellation_scope_id` — це `422 unsupported_request_field`. Забагато
timers в очікуванні — це `409 structural_limit_exceeded`.

### `start_child_workflow` {#start_child_workflow}

Запускає child workflow run. Server записує `ChildWorkflowScheduled` і
`ChildRunStarted` у батьківському run, `WorkflowStarted` у child і створює
перший workflow task child.

| Поле | Тип | Обов'язкове | Значення |
| --- | --- | --- | --- |
| `workflow_type` | рядок до 191 символу | так | Тип workflow child. |
| `arguments` | оболонка payload або голий blob | так | Список аргументів child. |
| `workflow_id` | URL-безпечний рядок до 128 символів | ні | Workflow ID child. Уже використаний ID — це `409 child_workflow_id_unavailable`. |
| `queue` | рядок до 191 символу | ні | Черга task child. За замовчуванням — черга батьківського run. |
| `payload_codec` | `avro` | ні | Будь-яке інше значення — це `422 invalid_child_payload_codec`. |
| `parent_close_policy` | `abandon`, `request_cancellation` або `terminate` | ні | Що стається з child, коли батьківський run закривається. За замовчуванням `abandon`. |
| `cancellation_policy` | `try_cancel`, `wait_cancellation_completed` або `abandon` | ні | Як скасування батьківського run доходить до child. За замовчуванням `abandon`. SDK надсилають `try_cancel`, якщо програма не називає політики. |
| `retry_policy` | об'єкт | ні | Та сама форма, що й у `schedule_activity`. Повторні спроби йдуть після невдалого child run. |
| `execution_timeout_seconds` | ціле число ≥ 1 | ні | Ліміт усього виконання child. |
| `run_timeout_seconds` | ціле число ≥ 1 | ні | Ліміт одного child run. Не може перевищувати `execution_timeout_seconds`. |
| `timeout_cleanup_seconds` | ціле число ≥ 1 | ні | Власний запас часу child на [cleanup після тайм-ауту](../features/cancel-and-terminate.md). |
| `await` | `result` або `started` | ні | `result`, значення за замовчуванням, дає батьківському run наступний хід, коли child визначиться. `started` дає хід, щойно запуск закомічено. |
| `cancellation_scope_id` | рядок | ні | Дивіться [Належність до cancellation scope](#cancellation-scope-membership). |
| поля групи та selection | | ні | Дивіться [Паралельні групи](#parallel-groups) і [Selections](#selections). |

`parent_close_policy: "request_cancellation"` або `cancellation_policy`,
відмінна від `abandon`, потребує claim від кооперативного
воркера; інакше `409 child_cancellation_policy_not_supported`. Некоректні
`queue` чи `workflow_type` — це `422 unsupported_child_options`, некоректний
тайм-аут — `422 invalid_child_timeout`, а `await: "started"` усередині
паралельної групи — `422 development_parallel_group_unqualified`.
`connection` відхиляється з `422 unsupported_request_field`. Забагато children
в очікуванні — це `409 structural_limit_exceeded`.

### `open_signal_wait` {#open_signal_wait}

Чекає на іменований сигнал. Server записує `SignalWaitOpened` із
`signal_wait_id`. З тайм-аутом він також записує `TimerScheduled` з
`timer_kind: "signal_timeout"`. Сигнал із цим іменем потім створює workflow
task; дивіться [Сигнали та updates у workflow task](./worker-protocol.md#signal-delivery-tasks).

| Поле | Тип | Обов'язкове | Значення |
| --- | --- | --- | --- |
| `signal_name` | рядок до 191 символу | так | Сигнал, на який слід чекати. |
| `timeout_seconds` | ціле число ≥ 0 | ні | Тайм-аут. `0` спрацьовує одразу: `TimerFired` записується в тому самому завершенні, і далі йде workflow task. Усередині selection має бути щонайменше 1. |
| `cancellation_scope_id` | рядок | ні | Дивіться [Належність до cancellation scope](#cancellation-scope-membership). |
| поля selection | | ні | Очікування сигналу може бути учасником selection, але не учасником паралельної групи. Дивіться [Selections](#selections). |

Якщо run уже містить отриманий, але не застосований сигнал із цим іменем,
очікування бере ідентичність очікування цього сигналу, тож розв'язується цим
сигналом, і timer тайм-ауту не планується. Некоректний тайм-аут — це
`422 invalid_signal_timeout`.

Уже застосований сигнал не розв'язує нового очікування. Перш ніж надсилати цю
команду, worker має перевірити, чи workflow уже має цей сигнал; див.
[Перевірка сигналу перед відкриттям очікування](./worker-protocol.md#signal-before-wait).

### `open_condition_wait` {#open_condition_wait}

Чекає, доки код workflow визнає свій condition істинним, з необов'язковим лімітом
часу. Server записує `ConditionWaitOpened` із `condition_wait_id`, а за наявності
ліміту часу — `TimerScheduled` із `timer_kind: "condition_timeout"`.

| Поле | Тип | Обов'язкове | Значення |
| --- | --- | --- | --- |
| `condition_key` | рядок до 191 символу | ні | Стабільна мітка condition. |
| `condition_definition_fingerprint` | рядок до 191 символу | ні | Відбиток визначення предиката. |
| `timeout_seconds` | ціле число ≥ 0 | ні | Ліміт часу. Ніщо не запускає його наново. Усередині selection має бути не менше 1. |
| `cancellation_scope_id` | рядок | ні | Дивіться [Належність до cancellation scope](#cancellation-scope-membership). |
| поля групи та selection | | ні | Дивіться [Паралельні групи](#parallel-groups) і [Selections](#selections). |

Очікування відкривається один раз і завершується один раз. У кожному workflow task
воркер спершу виконує обробники сигналів і updates з історії, а потім обчислює кожен
condition, який досі відкритий:

- **Істинний:** він надсилає [`resolve_condition_wait`](#resolve_condition_wait).
- **Хибний:** він нічого не надсилає. Очікування лишається відкритим зі своїм лімітом
  часу.

Якщо condition уже істинний, коли workflow доходить до нього, воркер відкриває
очікування й розв'язує його в тому самому завершенні.

Очікування завершує те, що записано першим: його condition
(`ConditionWaitSatisfied`), його ліміт часу (`TimerFired` із
`timer_kind: "condition_timeout"`), інший учасник його selection
(`SelectionResolved`) або скасування. Сигнал чи update, що надійшов до ліміту часу,
обчислюється першим. Некоректний ліміт часу — це `422 invalid_condition_timeout`.

### `resolve_condition_wait` {#resolve_condition_wait}

Завершує відкрите очікування condition, коли той істинний. Сама команда не отримує
послідовності кроку.

| Поле | Тип | Обов'язкове | Значення |
| --- | --- | --- | --- |
| `sequence` | ціле число ≥ 1 | так | `sequence` події `ConditionWaitOpened` цього очікування. Якщо те саме завершення відкриває очікування, це послідовність, яку воно отримує. |

Server записує `ConditionWaitSatisfied`, скасовує ліміт часу й вирішує selection
очікування, якщо воно до неї належить. Workflow продовжується в тому самому task, а
його наступні кроки йдуть у тому самому завершенні. Для завершення condition Server не
створює task.

Якщо в selection істинні кілька conditions, назвіть перший за порядком учасників. Якщо
один із них уже істинний на початку selection, відкрийте й розв'яжіть лише цей
condition, без полів selection. Тоді жоден інший учасник не стартує.

| Відмова | Значення |
| --- | --- |
| `409 condition_wait_ended` | Очікування завершилося після того, як воркер отримав claim на task. Нічого не записується, а task пропонується знову з новою історією. |
| `409 condition_wait_not_open` | В історії воркера це очікування не було відкрите, або завершення називає його двічі. |
| `422 invalid_condition_wait_sequence` | Команда не називає послідовності. |

### `cancel_selection_operation` {#cancel_selection_operation}

Скасовує activity чи timer, що програли, у selection із двох учасників після
того, як переміг інший учасник. Не отримує послідовності кроку. Усі поля,
крім `operation_identity`, обов'язкові.

| Поле | Тип | Значення |
| --- | --- | --- |
| `selection_group_id` | `select-calls:<base>:<size>` | Selection. |
| `member_key` | непорожній рядок або ціле число ≥ 0 | Ключ учасника, що програв. |
| `member_index` | `0` або `1` | Учасник, що програв. |
| `member_base_sequence` | ціле число | Перша послідовність selection для учасника 0, остання — для учасника 1. |
| `member_size` | `1` | |
| `operation_kind` | `activity` або `timer` | Вид учасника, що програв. |
| `operation_identity` | рядок | ID виконання activity або ID timer учасника, що програв. Не вказуйте його, якщо учасника, що програв, запускає те саме завершення. |

Server вимагає записаного `SelectionResolved`, переможцем у якому є інший
учасник, і такого учасника, що програв, вид якого переможець може скасувати:
timer програє activity, child, групі children або очікуванню condition, а
activity програє timer. Інакше команда — це
`409 selection_cancellation_member_mismatch`. Некоректна форма — це
`422 invalid_selection_cancellation`. Учасник, що програв і ще відкритий,
скасовується з `ActivityCancelled` або `TimerCancelled`, після чого
записується `SelectionOperationCancelled`. Учасник, що програв і вже
закрився, зберігає свій результат, і нічого не записується.

### `complete_update` {#complete_update}

Відповідає на update, який застосовано і який досі відкритий. Server записує
`UpdateCompleted` з результатом. Викликач, що чекає з `wait_for: "completed"`, отримує
результат.

| Поле | Тип | Обов'язкове | Значення |
| --- | --- | --- | --- |
| `update_id` | рядок до 255 символів | так | `update_id` події `UpdateApplied`. |
| `result` | оболонка payload або простий blob | так | Результат обробника. Захищений update потребує захищеного результату (`422 protected_update_result_required`). |

Завершення відповідає на кожен відкритий update перед своїми іншими командами й у
порядку updates. Далі workflow продовжується в тому самому завершенні. Якщо обробник
скасовує scope, `request_scope_cancellation` стоїть безпосередньо перед відповіддю на
цей update і називає його в `update_id`, а завершення закінчується відповідями.

| Відмова | Значення |
| --- | --- |
| `409 update_not_answered` | Застосований update не має відповіді. Лишити його відкритим може тільки завершення з `fail_workflow`. |
| `409 invalid_commands` | Update не є застосованим і відкритим, або завершення відповідає на нього двічі. |

В обох випадках нічого не записується, а воркер зберігає свій task. `payload_codec`
відхиляється з `422 unsupported_request_field`.

### `fail_update` {#fail_update}

Позначає невдалим update, який застосовано і який досі відкритий. Server записує
`UpdateCompleted` з полями failure; окремої події failure немає.

| Поле | Тип | Обов'язкове | Значення |
| --- | --- | --- | --- |
| `update_id` | рядок | так | `update_id` події `UpdateApplied`. |
| `message` | рядок | так | Повідомлення failure. |
| `exception_class` | рядок до 255 символів | ні | Клас, який викинув ваш код. |
| `exception_type` | рядок до 255 символів | ні | Мовно-незалежний тип failure. |
| `non_retryable` | boolean | ні | |

Некоректна форма — це `422 invalid_update_failure`. Відмови `409` команди
`complete_update` також застосовуються.

### `record_side_effect` {#record_side_effect}

Записує значення, яке код workflow обчислив один раз, щоб replay повертав
його. Server записує `SideEffectRecorded` з `result`.

| Поле | Тип | Обов'язкове | Значення |
| --- | --- | --- | --- |
| `result` | оболонка payload або голий blob | так | Значення. |
| `payload_codec` | `avro` | ні | |
| `workflow_stream` | об'єкт | ні | Директива [workflow stream](./workflow-streams.md), яка комітиться разом із side effect. |

Директива `workflow_stream` має `operation` (`append`, `close` або `error`),
`stream_name`, `command_identity`, `command_ordinal` і, залежно від
операції, `items` (до 100, кожен із `payload` або `payload_reference`,
`payload_codec`, `idempotency_key`, `item_type` і `content_type`),
`max_pending_items` (від 1 до 10 000), `error_reason` і `retention_seconds`
(від 1 до 2 592 000). Її відмови — `422 invalid_workflow_stream_command`,
`429 stream_full`, `409 stream_closed`, `409 stream_errored` і
`404 stream_not_found`.

### `record_version_marker` {#record_version_marker}

Записує рішення версіювання для зміни. Server записує
`VersionMarkerRecorded`.

| Поле | Тип | Обов'язкове | Значення |
| --- | --- | --- | --- |
| `change_id` | непорожній рядок | так | Зміна. |
| `version` | ціле число | так | Обрана версія. |
| `min_supported` | ціле число | так | Найстаріша версія, яку підтримує код. |
| `max_supported` | ціле число | так | Найновіша версія, яку підтримує код. |

Версія поза межами від `min_supported` до `max_supported` або мінімум,
більший за максимум, — це `409 invalid_commands`. Поле, що належить іншій
команді, відхиляється. Marker для
[staged patch](../features/versioning.md#staged-patches) також може бути відхилений з
`409 staged_workflow_patch_already_recorded`,
`staged_workflow_patch_unready` або `staged_workflow_patch_marker_mismatch`.

### `record_local_activity` {#record_local_activity}

Повідомляє про local activity, яку воркер виконав усередині цього workflow
task, з усіма спробами. Server записує весь життєвий цикл activity одним
пакетом: `ActivityScheduled`, потім для кожної спроби `ActivityStarted`, її
події `ActivityHeartbeatRecorded` і, між спробами, `ActivityRetryScheduled`,
а потім `ActivityCompleted`, `ActivityFailed`, `ActivityTimedOut` або
`ActivityCancelled`. Кожна з них містить `execution_mode: "local"`. Activity
task не створюється.

Команда потребує реєстрації, `capability_manifest` якої
містить `local_activities` із `supported: true`. `server_capabilities.local_activities`
сервера описує прийнятну форму та її ліміти.

| Поле | Тип | Обов'язкове | Значення |
| --- | --- | --- | --- |
| `activity_type` | рядок | так | Тип activity. |
| `outcome` | `completed`, `failed`, `timed_out` або `cancelled` | так | Остаточний результат. |
| `attempts` | масив від 1 до 100 звітів про спроби | так | Неперервні `attempt_number` від 1. Результат останньої спроби збігається з `outcome`; попередні мають `failed` або `timed_out`. |
| `arguments` | оболонка payload або голий blob | ні | Список аргументів. |
| `result` | оболонка payload або голий blob | з `completed` | Результат. |
| `message` | рядок | якщо не `completed` | Повідомлення failure. |
| `exception_type` | рядок до 255 символів | ні | |
| `non_retryable` | boolean | ні, не з `completed` | |
| `timeout_kind` | `start_to_close`, `schedule_to_close` або `heartbeat` | з `timed_out` | |
| `failure_details` | оболонка Avro | ні, лише з `failed` | Вбудовані деталі failure, записані в `exception.details`. |
| `retry_policy`, `start_to_close_timeout`, `schedule_to_close_timeout`, `heartbeat_timeout` | як у `schedule_activity` | ні | `max_attempts` обмежує `attempts`; за замовчуванням 1. |
| `payload_codec` | `avro` | ні | |
| `execution_mode` | `local` | ні | |
| `cancellation_scope_id` | рядок | ні | Дивіться [Належність до cancellation scope](#cancellation-scope-membership). |

Звіт про спробу має `attempt_number` і `outcome`, а також необов'язкові
`attempt_id`, `duration_ms`, `message`, `exception_type`, `non_retryable`,
`timeout_kind`, `retry_reason` (`failure`, `timeout` або `cold_replay`),
`backoff_seconds` і `heartbeats` (кожен із `details` і `elapsed_ms`;
загалом не більше 1000). Невідомий член
усередині спроби, heartbeat або retry policy відхиляється. Поля паралельної
групи відхиляються. Відсутня capability — це
`409 worker_capability_not_supported`.

### `upsert_search_attributes` {#upsert_search_attributes}

Задає або видаляє індексовані search attributes у run. Server записує
`SearchAttributesUpserted` зі зміною та результатом `merged`.

| Поле | Тип | Обов'язкове | Значення |
| --- | --- | --- | --- |
| `attributes` | об'єкт | так | Ключ і значення. Значення `null` видаляє ключ. Ключі починаються з літери й містять літери, цифри та `_`. |
| `attribute_types` | об'єкт | ні | Ключ і `string`, `keyword`, `keyword_list`, `int`, `float`, `bool` або `datetime`. Кожен ключ також має бути в `attributes`. |

Run містить не більше 100 атрибутів і 65 536 байтів їхніх даних. Реєстрація
воркера має містити capability `typed_search_attributes`; інакше
`409 workflow_metadata_capability_not_advertised`. Значення, яке не
відповідає своєму типу, — це `422 invalid_commands`.

### `upsert_memo` {#upsert_memo}

Задає або видаляє неіндексовані записи memo. Server записує `MemoUpserted`
зі зміною та memo `merged`. Native Server оголошує цю команду, а також
`server_capabilities.workflow_memo_updates` з її лімітами, лише там, де
оновлення memo доступні; в інших випадках це `409
workflow_memo_updates_unavailable`.

| Поле | Тип | Обов'язкове | Значення |
| --- | --- | --- | --- |
| `entries` | оболонка Avro | так | Непорожня мапа ключів і значень. Значення `null` видаляє ключ. Ключі відповідають `^(?!-?[0-9]+$)[A-Za-z0-9_.:-]{1,64}$`. Голий blob відхиляється. |

Команда потребує capability воркера `memo_upserts`. Memo
містить не більше 100 ключів, 10 240 байтів на значення і 65 536 байтів
загалом. Відмови — `422 workflow_memo_validation_failed` і
`422 structural_limit_exceeded` з `limit_kind: "memo_size"`.

### `signal_external_workflow` {#signal_external_workflow}

Надсилає сигнал іншому workflow в тому самому namespace. Server приймає
сигнал на цілі в тій самій транзакції, записує `ExternalSignalRequested`, а
потім `ExternalSignalDelivered` або `ExternalSignalFailed`, і дає
відправникові хід, щоб прочитати результат. Дивіться
[Сигнал іншому workflow](../features/signals.md#signal-another-workflow).

| Поле | Тип | Обов'язкове | Значення |
| --- | --- | --- | --- |
| `workflow_id` | рядок до 191 символу | так | Цільовий workflow. |
| `run_id` | рядок до 191 символу | ні | Конкретний цільовий run. |
| `signal_name` | рядок до 191 символу | так | Сигнал. |
| `arguments` | оболонка Avro | так | Список аргументів сигналу. Голий blob відхиляється. |

Проблема з ціллю — це результат, а не відмова: `ExternalSignalFailed`
записує `outcome` `rejected`, `target_not_found` або `target_closed` з
`reason`. Відмови через форму мають код `422`:
`invalid_signal_external_target`, `invalid_signal_name`,
`invalid_signal_arguments` і, для будь-якого іншого члена,
`unsupported_request_field`.

### `request_scope_cancellation` {#request_scope_cancellation}

Скасовує cancellation scope, відкритий раніше в run. Server записує
`ScopeCancellationRequested` як крок і `CancellationScopeRequested` для
scope або `CancellationScopeRequestConflicted`. Коли запит новий і run не
має відкритого workflow task, далі йде workflow task з
`resume_source_kind: "cancellation_scope_request"`.

| Поле | Тип | Обов'язкове | Значення |
| --- | --- | --- | --- |
| `scope_id` | рядок до 255 символів | так | Scope з відповіді маршруту `open`. |
| `reason` | рядок до 1000 символів | ні | |
| `cleanup_timeout_seconds` | ціле число від 1 до 3600 | ні | Бюджет cleanup. За замовчуванням 30. |
| `update_id` | рядок | ні | Update, обробник якого надсилає запит. Він має бути застосований і ще відкритий, інакше `409 scope_cancellation_update_not_open`. |

Команда потребує claim від кооперативного воркера; інакше
`409 cancellation_scope_membership_unavailable`, де `unavailable` називає, чого
бракує. `root` — це `409 root_scope_requires_run_cancellation`; натомість
скасуйте run. Scope, не відкритий до цього пакета, — це
`409 operation_scope_not_recorded`. Будь-який інший член — це
`422 invalid_scope_cancellation_request`.

### `start_service_operation` {#start_service_operation}

Викликає [service operation](./service-operations.md). Server приймає виклик
у тому самому завершенні та записує `ServiceCallStarted` або
`ServiceCallFailed`, коли межа, ціль чи handler його відхиляють. Коли виклик
закривається, run викликача записує `ServiceCallCompleted`,
`ServiceCallFailed` або `ServiceCallCancelled` з тією самою послідовністю.

| Поле | Тип | Обов'язкове | Значення |
| --- | --- | --- | --- |
| `endpoint_name`, `service_name`, `operation_name` | рядок до 191 символу | так | Операція. |
| `request_payload` | оболонка payload або голий blob | так | Запит. |
| `namespace` | рядок | ні | Цільовий namespace. |
| `caller_namespace` | рядок | ні | Має бути namespace цього run. |
| `service_call_id`, `idempotency_key`, `business_key`, `request_payload_reference` | рядок до 191 символу | ні | |
| `target_workflow_instance_id`, `target_workflow_run_id` | рядок до 191 символу | ні | Конкретний цільовий run. |
| `connection`, `queue` | рядок | ні | |
| `duplicate_start_policy` | `reject_duplicate` або `return_existing_active` | ні | |
| `mode_override` | `sync` або `async` | ні | |
| `wait_for` | `accepted` або `completed` | ні | |
| `wait_timeout_seconds` | ціле число від 0 до 60 | ні | |
| `labels`, `memo`, `search_attributes`, `metadata` | об'єкт | ні | |

`principal_subject`, `principal_method`, `principal_roles`,
`principal_tenant` і `principal_claims` відхиляються; Server записує
автентифікованого воркера. Виклик без автентифікованого воркера або між
різними tenants — це `403 service_operation_forbidden`.

### `complete_workflow` {#complete_workflow}

Завершує run. Server записує `WorkflowCompleted` з результатом як
`output`, скасовує відкриті activities і timers цього run, закриває updates
в очікуванні та застосовує до його children
[parent-close policies](../features/cancel-and-terminate.md).

| Поле | Тип | Обов'язкове | Значення |
| --- | --- | --- | --- |
| `result` | оболонка payload або голий blob | так | Результат workflow. |

`payload_codec` відхиляється з `422 unsupported_request_field`; кодек
завжди `avro`. Якщо сигнал, який забирає run, надійшов після видачі task,
Server відкладає закриття: він не записує нічого термінального, тримає run
відкритим і створює ще один task. Дивіться
[Типи команд](./worker-protocol.md#command-types). Run із запитом на
скасування натомість закривається як скасований.

### `fail_workflow` {#fail_workflow}

Позначає run невдалим. Server записує `WorkflowFailed`. Run із запитом на
скасування закривається як скасований, а run у стані
[cleanup після тайм-ауту](../features/cancel-and-terminate.md) закривається з тайм-аутом.
Недоставлений сигнал не відкладає це закриття.

| Поле | Тип | Обов'язкове | Значення |
| --- | --- | --- | --- |
| `message` | рядок | так, якщо не задано `exception.message` | Повідомлення failure. |
| `exception_class` | рядок до 255 символів | ні | Клас, який викинув ваш код. |
| `exception_type` | рядок | ні | Мовно-незалежний тип failure. |
| `non_retryable` | boolean | ні | |
| `exception` | об'єкт | ні | Структурований failure: `class`, `type`, `message` та інші члени. |
| `failed_step_sequence` | ціле число ≥ 1 | з `failed_activity_execution_id` | Крок activity, неперехоплений failure якого спричинив невдачу run. |
| `failed_activity_execution_id` | рядок | з `failed_step_sequence` | |
| `failure` | об'єкт | ні | `{"interruption": "timeout_cleanup"}` завершує cleanup run після тайм-ауту. `{"interruption": "cancellation"}` означає, що workflow завершило саме доставлене скасування. Без цього run, який просили скасувати, закривається з причиною `cleanup_failed`. Не надсилайте його, якщо крок очищення зазнав невдачі. |

Відмови — `422 invalid_workflow_failure`,
`422 invalid_activity_failure_identity`,
`422 invalid_workflow_failure_interruption`,
`409 cancellation_interruption_not_active`,
`409 timeout_cleanup_interruption_not_active` і
`409 timeout_cleanup_not_supported`.

### `continue_as_new` {#continue_as_new}

Закриває run і запускає наступний run з тим самим workflow ID. Server
записує `WorkflowContinuedAsNew` у run, що закривається, і `WorkflowStarted`
у наступному, а також переносить memo, search attributes, зв'язки з children
і незастосовані сигнали, надіслані на workflow ID. Дивіться [Continue-As-New](../features/continue-as-new.md).

| Поле | Тип | Обов'язкове | Значення |
| --- | --- | --- | --- |
| `arguments` | оболонка payload або голий blob | ні | Аргументи наступного run. Відсутнє значення або `null` зберігає аргументи поточного run. |
| `workflow_type` | рядок до 255 символів | ні | За замовчуванням — тип цього run. |
| `queue` | рядок до 255 символів | ні | За замовчуванням — черга цього run. |
| `target_build` | `inherited` або `promoted` | ні | Потребує протоколу 1.21 і реєстрації, яка оголошує `continue_as_new_target_build`. |

Недоставлений сигнал відкладає це закриття так само, як для
`complete_workflow`. Відмови — `422 invalid_target_build`,
`422 unsupported_target_build`, `409 promoted_build_unavailable` (можна
повторити), `409 continue_as_new_run_not_current` і
`409 run_sequence_exhausted`. `payload_codec` відхиляється з
`422 unsupported_request_field`.

## Паралельні групи {#parallel-groups}

Паралельна група — це набір листових команд, на які код workflow чекає
разом, наприклад `all()` над activities. Учасниками групи можуть бути
`schedule_activity`, `start_timer`, `start_child_workflow` і
`open_condition_wait`. Ці поля описують належність до групи. Кожне з них
пласко розміщене в команді, а `parallel_group_path` повторює їх як фрейми,
починаючи з найзовнішнього:

| Поле | Тип | Значення |
| --- | --- | --- |
| `parallel_group_id` | рядок | `<prefix>:<base>:<size>`, описано нижче. |
| `parallel_group_kind` | `activity`, `timer`, `child`, `condition` або `mixed` | Вид учасників або `mixed`. |
| `parallel_group_mode` | `all` або `select` | За замовчуванням `all`. |
| `parallel_group_base_sequence` | ціле число ≥ 1 | Послідовність кроку першого учасника групи. |
| `parallel_group_size` | ціле число від 1 до 1000 | Кількість учасників. |
| `parallel_group_index` | ціле число від 0 до size − 1 | Позиція цього учасника. |
| `parallel_group_policy` | `propagate`, `cancel_remaining` або `settle` | Необов'язкова політика failure для групи `all`. |
| `parallel_group_path` | масив фреймів | Кожна охопна група, починаючи з найзовнішньої. Кожен фрейм має наведені вище поля. |

Префікс ID випливає з режиму та виду: `select-calls` для selection,
`parallel-activities` для activities, `parallel-children` для children,
`parallel-timers` для timers і `parallel-calls` для `mixed` і `condition`.
Наприклад, три activities з послідовностями від 4 до 6 — це
`parallel-activities:4:3` з індексами від 0 до 2.

Server відхиляє групу з `422 validation_failed`, якщо не виконуються такі
умови:

- команда з будь-яким полем групи має повні пласкі поля й непорожній
  `parallel_group_path`;
- кожен фрейм повний і коректний, а найвнутрішніший фрейм дорівнює пласким
  полям, включно з політикою;
- `parallel_group_base_sequence + parallel_group_index` є власною
  послідовністю кроку учасника в кожному фреймі, а вкладений фрейм лежить
  усередині батьківського;
- кожен учасник нової групи міститься в тому самому завершенні. Єдиний
  виняток — повторно відкрите очікування condition з occurrence ID.

Учасник із неправильною послідовністю — це `409 parallel_sequence_mismatch`.
Інші проблеми з формою — це `422 development_parallel_group_unqualified`.
Поля групи в будь-якій іншій команді відхиляються.

Кожна подія учасника записує пласкі поля та шлях. Група `all` дає run його
наступний workflow task, щойно всі учасники закрилися або коли учасник
зазнає невдачі за `propagate`. З `cancel_remaining` перша невдача скасовує
відкритих сусідів (`ActivityCancelled`, `TimerCancelled`,
`ConditionWaitCancelled`, `ChildCancellationRequested`). З `settle` група
чекає на всіх учасників незалежно від їхніх результатів. Поєднання
`cancel_remaining` з `cancellation_policy: "wait_cancellation_completed"` —
це `422 parallel_group_wait_cancellation_unqualified`.

Політика потребує capability Server `parallel_group_policies`, яка перелічує
політики, що він виконує, і реєстрації воркера з пласкою capability
`parallel_group_policies` і записом маніфесту
`{"supported": true, "version": 1, "policies": [...]}`. Політика, яку не
підтримує будь-яка зі сторін, — це `409 parallel_group_policy_not_supported`
з `unsupported_by`, що дорівнює `server` або `worker`.

## Selections {#selections}

Selection — це група в режимі `select` рівно з двома учасниками: код
workflow бере того, хто визначиться першим. Її ID — `select-calls:<base>:2`.
Кожен учасник також містить:

| Поле | Тип | Значення |
| --- | --- | --- |
| `selection_member_key` | непорожній рядок або ціле число ≥ 0 | Ключ учасника. Два ключі відрізняються. |
| `selection_member_index` | `0` або `1` | Позиція учасника. |
| `selection_member_base_sequence` | ціле число | Перша послідовність кроку учасника всередині selection. |
| `selection_member_size` | ціле число ≥ 1 | Кількість кроків учасника: 1 або розмір групи children. |
| `selection_member_kind` | `activity`, `child`, `timer`, `signal`, `condition` або `group` | Вид учасника. |

Учасник, що є однією командою, має `selection_member_size: 1`, вид, який
відповідає команді, і шлях з одним фреймом, що дорівнює його пласким полям.
Учасник `group` — це група `all` з children усередині selection: його пласкі
поля описують внутрішню групу children без `selection_member_*`, а його шлях
містить фрейм selection і фрейм групи children. `parallel_group_kind`
selection — це `mixed` або `signal`, коли обидва учасники є очікуваннями
сигналу. Selection не містить `parallel_group_policy`.

Server оголошує пари учасників, які він приймає, у
`server_capabilities.selection_member_pairs` — списку двоелементних списків.
Native Server приймає activity і timer, child і signal, child і condition,
group і signal, group і condition, signal і signal, child і timer, group і
timer, а також timer і condition, у будь-якому порядку. Обидва учасники
надходять у тому самому завершенні, учасник 0 першим, і завершення містить
не більше однієї нової selection. Timers і очікування в selection потребують
тайм-ауту щонайменше 1 секунду. Інші форми — це
`422 development_selection_shape_unqualified`, а учасник із неправильною
послідовністю — `409 selection_sequence_mismatch`. Run із запитом на
скасування відхиляє нові групи та selections.

Коли учасник закривається першим, Server записує `SelectionResolved` з
`member_key`, `member_index`, `operation_kind`, `operation_identity`,
`outcome` переможця та `resolution_event_id` і `resolution_event_type`
події, яка це вирішила, і дає run його наступний workflow task. Коли child
або timer закривається, поки учасник-condition, упорядкований за отриманням,
ще відкритий, Server натомість записує `SelectionCandidateReady`, і воркер
вирішує через [`resolve_condition_wait`](#resolve_condition_wait).
Скасуйте учасника, що програв, через
[`cancel_selection_operation`](#cancel_selection_operation).

`selection_handle` у завершенні повідомляє про стан очікування учасника, що
є child чи групою children. Він містить рівно `selection_group_id`,
`operation_identity`, `member_base_sequence`, `member_size`,
`await_position` і `status` (`waiting` або `resumed`), і Server записує з
ним `ChildWorkflowAwaited`. Некоректний handle, handle `waiting` з
термінальною командою або handle `resumed` без свого запису `waiting` — це
`422 invalid_child_selection_await`.

## Належність до cancellation scope {#cancellation-scope-membership}

`cancellation_scope_id` поміщає `schedule_activity`, `start_timer`,
`start_child_workflow`, `open_signal_wait` або `open_condition_wait` у
cancellation scope, який run відкрив раніше. Без нього операція належить до
кореневого scope run. Server оголошує `server_capabilities.cancellation_scopes`.

Відмови мають код `409` з `recorded: false` і `reason`
`cancellation_scope_membership_unavailable` (де `unavailable` називає
відсутній протокол або capability), `invalid_cancellation_scope_command`
(поле в будь-якій іншій команді), `operation_scope_not_recorded`,
`operation_scope_cancellation_prepared` або
`operation_cancellation_delivery_reserved`. Захищений cleanup timer, чий
`cancellation_cleanup` не відповідає записаному запиту й доставці, — це
`409 cancellation_scope_cleanup_authority_mismatch`.

ID scope записується в подіях учасника: `ActivityScheduled`,
`TimerScheduled`, `ChildWorkflowScheduled`, `ChildRunStarted`,
`SignalWaitOpened` і `ConditionWaitOpened`.

### Маршрути cancellation scope {#cancellation-scope-routes}

Scopes відкриваються, а їхнє скасування доставляється через чотири маршрути
під `POST /api/worker/workflow-tasks/{task_id}/cancellation-scopes/`, кожен
із `lease_owner`, `workflow_task_attempt` і `registration_token` цього task.

| Маршрут | Тіло | Записує |
| --- | --- | --- |
| `open` | `sequence` (наступна послідовність кроку), необов'язкові `parent_scope_id` (за замовчуванням `root`) і `shield_parent` (boolean) | `CancellationScopeOpened`. Відповідь містить новий `scope_id`. Повторення запиту повертає записаний scope. |
| `prepare` | `scope_id`, `request_id`, `sequence`, `call_kind` (`activity`, `local_activity`, `timer`, `condition`, `signal`, `child`, `parallel` або `selection_handle`), необов'язкові `sequence_span` (за замовчуванням 1), `operation_sequence` і `operation_sequence_span` | `CancellationScopeDeliveryPrepared` з учасниками scope. |
| `deliver` | Ті самі поля, що й у `prepare` | `CancellationScopeDelivered` і скасування учасників: `ActivityCancelled`, `TimerCancelled`, `SignalWaitCancelled`, `ConditionWaitCancelled`, `ChildCancellationRequested`. Без підготовки відхиляється з `cancellation_scope_delivery_not_prepared`. |
| `checkpoint` | Тіло завершення плюс `checkpoint_id` (до 255 символів) і `start_sequence` | Застосовує команди в межах того самого claim, не завершуючи його. Приймає `record_local_activity`, а очікування — лише разом із `resolve_condition_wait`. Термінальні команди, `cancel_selection_operation`, `request_scope_cancellation`, `signal_external_workflow`, `start_service_operation` і `start_child_workflow` з `await: "started"` відхиляються. |

Доставка, що чекає, доки activity підтвердить свою зупинку, відповідає
`cancellation_scope_activity_stop_not_acknowledged`, доки воркер activity не
викличе `POST /api/worker/activity-tasks/{task_id}/acknowledge-cancellation`
або не повідомить свій результат, або доки не мине час очищення scope.

**Доставка ніколи не запізнюється.** Час очищення починається з `prepare` і триває стільки,
скільки вказує `cleanup_timeout_seconds` у `CancellationScopeRequested`. Він не обмежує ні
доставки, ні кроків очищення. Щоб дізнатися його кінець, надсилайте
`accepts_cleanup_ends_at: true` з `prepare` і `deliver`. Тоді кінець — це `cleanup_ends_at` в
обох відповідях і в `CancellationScopeDelivered`. Читайте його з події, щоб replay знайшов той
самий час. `authority_deadline_at` не є кінцем: це власний дедлайн run або один рік, якщо
дедлайну немає. Server, який працює так, оголошує `cancellation_scopes.late_delivery`.

## Пов'язані сторінки {#related-pages}

- [Worker-протокол](./worker-protocol.md): polling, leases, завершення та
  контекст resume кожного task.
- [Довідник подій історії](./history-events.md): кожен тип події та його
  payload.
- [OpenAPI worker-протоколу](/platform-protocol-specs/worker-protocol-api.openapi.yaml):
  машиночитані схеми запитів і відповідей.
