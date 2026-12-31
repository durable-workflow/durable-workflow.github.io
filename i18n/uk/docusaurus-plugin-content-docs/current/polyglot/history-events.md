---
sidebar_position: 7
title: Події історії
description: Кожен тип події історії, який записує Native Server, коли його записано, члени payload, які він містить, і чи дає він run workflow task.
tags:
  - worker-protocol
  - external-workers
  - polyglot
keywords:
  - події історії workflow
  - payload події історії
  - позначка часу recorded_at
  - історія replay воркера
---

# Події історії {#history-events}

Історія run — це впорядкований список подій. Воркери виконують її replay на
кожному workflow task, а площина керування надає її операторам та
інструментам. Ця сторінка перелічує кожен тип події, який записує Native
Server, коли його записано, члени payload, які він містить, і чи дає він run
workflow task. [Довідник команд workflow task](./workflow-task-commands.md)
показує, яка команда записує які події.

Члени payload наведено так, як їх записує Native. Член, позначений як
необов'язковий, пропускається, коли не має значення. До будь-якого payload
можуть додаватися нові члени, тож replayer має ігнорувати члени, яких він
не знає.

## Типи подій, яких воркер не знає {#unknown-event-types}

Новіший Server може записати тип події, якого воркер ще не знає. Воркер
пропускає таку подію й записує в лог один рядок для кожного типу.

Є один виняток. Якщо payload має один із цих членів, подія належить до кроку,
scope або очікування workflow:
`sequence`, `workflow_sequence`, `operation_sequence`, `turn_sequence`,
`activity_execution_id`, `child_call_id`, `condition_wait_id`, `scope_id`,
`selection_group_id`, `service_call_id`, `signal_wait_id` або `timer_id`.
Якщо її пропустити, поведінка workflow може змінитися, тому воркер натомість
завершує workflow task помилкою. Тоді Server пропонує цей task знову, і його
може взяти воркер, який знає цей тип.

## Оболонки подій {#event-envelopes}

Та сама збережена подія доходить до читача в одній із двох оболонок.

**Історія воркера.** Polls workflow task містять `history_events`, а
`POST /api/worker/workflow-tasks/{task_id}/history` надає наступні сторінки.
Кожна подія має такий вигляд:

| Член | Тип | Значення |
| --- | --- | --- |
| `id` | рядок | ID події. |
| `sequence` | ціле число | Позиція події в історії run, починаючи з 1. |
| `event_type` | рядок | Один із типів на цій сторінці. |
| `payload` | об'єкт | Члени події. |
| `recorded_at` | рядок або null | Час RFC 3339 з мікросекундами, наприклад `2026-12-20T10:15:30.123456Z`. Null для імпортованої події без часу. |
| `workflow_task_id` | рядок або null | Task, під яким записано подію. |
| `workflow_command_id` | рядок або null | Команда (start, signal, update, cancel тощо), до якої належить подія. |
| `namespace` | рядок | Namespace цього run. |

В історії воркера значення payload (`arguments`, `result`, `output`, `value`,
`command.payload`, `activity.arguments`, `activity.result` і
`exception.details`) завжди є
[оболонками payload](./avro-value-protocol.md), `{"codec": "avro", "blob": ...}`,
або [посиланнями на зовнішній payload](./server-api-reference.md#external-payload-reference-envelope).

**Історія площини керування.** `GET /api/workflows/{workflow_id}/runs/{run_id}/history`
відповідає `{workflow_id, run_id, events, next_page_token}`, і кожна подія має
такий вигляд:

| Член | Тип | Значення |
| --- | --- | --- |
| `sequence` | ціле число | Позиція події. |
| `event_type` | рядок | Тип події. |
| `timestamp` | рядок або null | Той самий час, який історія воркера називає `recorded_at`. |
| `principal` | об'єкт або null | `{type, id, label}` викликача, команду якого записує подія. |
| `payload` | об'єкт | Члени події. |

Історія площини керування не має `id`, `workflow_task_id`,
`workflow_command_id` чи `namespace`. Щоб отримати
наступну сторінку, надішліть `next_page_token` із відповіді як однойменний
параметр запиту.

**Історія schedule.** Події життєвого циклу schedule не входять до історії
жодного run. `GET /api/schedules/{schedule_id}/history` надає їх як
`{schedule_id, namespace, events, next_cursor, has_more}`, кожну подію з
`id, sequence, event_type, payload, workflow_instance_id, workflow_run_id,
recorded_at`. `ScheduleTriggered` записується в обидві: в історію schedule
та в історію run, який він запустив.

### Знімки {#snapshots}

Деякі payloads також містять знімки, які читачі використовують для
відображення. Replay вони не потрібні.

- `task`: workflow, activity чи timer task, під яким записано подію, з `id`,
  `type`, `status`, `attempt_count`, `repair_count`, `queue`, `connection` і,
  коли задано, часом lease та dispatch.
- `command`: команда площини керування, яку записує подія, з `id`,
  `sequence`, `type`, `status`, `outcome`, оболонкою `payload`, коли команда
  мала вхідні дані, і членами `principal_*`, `request_*` та `correlation_id`
  викликача.

### Пізній член `workflow_sequence` {#late-workflow-sequence}

В історії воркера подія `SignalReceived`, сигнал якої вже застосовано,
містить ще один член payload, `workflow_sequence`: послідовність події
`SignalApplied`, яка його застосувала. Член
з'являється, щойно історія, яку читає воркер, містить це застосування, і
після цього ніколи не змінюється. Сама збережена подія ніколи не змінюється,
тому історія площини керування та експорт історії показують її без цього
члена. Воркер, який порівнює кешований `SignalReceived` зі свіжою сторінкою,
вважає обидві форми однією подією. Дивіться
[Історію зі сторінками](./worker-protocol.md#paginated-history).

### Workflow tasks {#wakes}

«Дає run workflow task» нижче означає, що Server створює workflow task для
run або приєднується до наявного готового. Події, записані під час
завершення workflow task, є частиною цього ходу й не дають власного task.

Усередині [паралельної групи](./workflow-task-commands.md#parallel-groups)
`all` подія закриття учасника дає task лише тоді, коли групу вирішено. Подія
учасника містить поля групи `parallel_group_id`, `parallel_group_kind`,
`parallel_group_mode`, `parallel_group_base_sequence`, `parallel_group_size`,
`parallel_group_index`, `parallel_group_path` і, коли задано,
`parallel_group_policy` та поля `selection_member_*`. Нижче вони називаються
полями групи.

## Запуск і закриття {#start-and-close}

### `StartAccepted` {#startaccepted}

Записується, коли запит на запуск прийнято: стартує новий run, запуск
`use_existing` повертає активний run або для run виконується redrive.

Payload: `workflow_instance_id`, `workflow_run_id`, `workflow_type`,
`workflow_class`, `workflow_command_id`, `memo`, `business_key`,
`visibility_labels`, `search_attributes` і `outcome` (`started_new`,
`returned_existing_active` або `redriven`). Повернутий run також має
`rejection_reason: null`. Власного workflow task не дає.

### `StartRejected` {#startrejected}

Записується в наявному run, коли запуск із тим самим workflow ID відхилено
як дублікат.

Payload: члени `StartAccepted` з `outcome: "rejected_duplicate"` і
`rejection_reason: "instance_already_started"`.

Не дає workflow task.

`StartRejected` і другий `StartAccepted` не є кроками, і replay пропускає
обидва. Вони можуть з'явитися будь-де в історії відкритого run, навіть між
подіями одного кроку. Якщо запуск відхилено після закриття run, `StartRejected`
додається після події закриття.

### `WorkflowStarted` {#workflowstarted}

Записується як перша подія run разом із його першим workflow task.

Payload: `workflow_instance_id`, `workflow_run_id`, `workflow_type`,
`workflow_class`, `workflow_command_id` і, коли задано, `memo`,
`business_key`, `search_attributes`, `visibility_labels`, `compatibility`,
`execution_timeout_seconds`, `run_timeout_seconds`, `execution_deadline_at`,
`run_deadline_at`, `workflow_timeout_limits`, `timeout_cleanup`
(`{allowance_seconds, work_deadlines}`) і
`workflow_definition_fingerprint`.

Коли воркери run зареєстрували контракт команд, тут записується контракт
run: `declared_signals`, `declared_signal_contracts`, `declared_queries`,
`declared_query_contracts`, `declared_updates`, `declared_update_contracts`,
`declared_update_validators`, `declared_entry_method`, `declared_entry_mode`
і `declared_entry_declaring_class`. Дивіться
[Сигнали та updates у workflow task](./worker-protocol.md#signal-delivery-tasks).

Child run додає `parent_workflow_instance_id`, `parent_workflow_run_id`,
`parent_sequence`, `workflow_link_id`, `child_call_id`, `retry_policy` і
`timeout_policy`; повторений child додає `retry_attempt` і
`retry_of_child_workflow_run_id`. Продовжений run додає
`continued_from_run_id`, `workflow_link_id` і необов'язковий
`build_transition`. Run після redrive додає `continued_from_run_id`,
`resume_step_sequence`, `recovery_kind: "redrive"` і `replayed_started_at`.

### `WorkflowCompleted` {#workflowcompleted}

Записується командою [`complete_workflow`](./workflow-task-commands.md#complete_workflow).
Закриває run.

Payload: `output` (оболонка), `payload_codec: "avro"` і `command` з
`type: "complete_workflow"`, `source: "worker_protocol"` та principal
воркера.

Якщо скасування run [надійшло запізно](../features/cancel-and-terminate.md#status-and-history),
`cancellation_too_late` містить його `request_id`, `requested_at` і `reason`.

### `WorkflowFailed` {#workflowfailed}

Записується командою [`fail_workflow`](./workflow-task-commands.md#fail_workflow).
Закриває run.

Payload: `failure_id`, `source_kind: "workflow_run"`, `source_id`,
`failure_category`, `non_retryable`, `exception_type`, `exception_class`,
`message`, `exception` і атрибуція воркера `command` з
`type: "fail_workflow"`. Необов'язково: `failed_step_sequence` з
`failed_step_kind: "activity"`.

Якщо скасування run [надійшло запізно](../features/cancel-and-terminate.md#status-and-history),
`cancellation_too_late` містить його `request_id`, `requested_at` і `reason`.

### `WorkflowContinuedAsNew` {#workflowcontinuedasnew}

Записується командою [`continue_as_new`](./workflow-task-commands.md#continue_as_new).
Закриває run; наступний run стартує з власним `WorkflowStarted`.

Payload: `sequence`, `continued_to_run_id`, `continued_to_run_number`,
`workflow_link_id`, `closed_reason: "continued"` і необов'язковий
`build_transition`.

### `WorkflowTimedOut` {#workflowtimedout}

Записується, коли минає дедлайн виконання або дедлайн run: під час
наступного виклику воркера після дедлайну, фоновим sweep для runs із
[cleanup після тайм-ауту](../features/cancel-and-terminate.md) або коли cleanup після
тайм-ауту завершується. Закриває run.

Payload: `failure_id`, `timeout_kind` (`execution_timeout` або
`run_timeout`), `failure_category: "timeout"`, `message`, `exception_type: "workflow_timed_out"`,
`execution_deadline_at`, `run_deadline_at` і необов'язкові `timeout_cleanup`
та `cancellation_cleanup`.

### `WorkflowTimeoutCleanupStarted` {#workflowtimeoutcleanupstarted}

Записується, коли run із запасом часу на cleanup після тайм-ауту досягає
свого робочого дедлайну. Run отримує запит на скасування й час на cleanup
замість негайного закриття.

Payload: `workflow_command_id`, `timeout_kind`, `work_deadline_at`,
`cleanup_deadline_at`, `hard_deadline_at` і `detected_at`.

### `CancelRequested` {#cancelrequested}

Записується, коли скасованому run нема чого очищати: його ще не взяв жоден worker
або це activity, запущена окремо. Одразу за нею йде `WorkflowCancelled`.

Payload: `workflow_command_id`, `workflow_instance_id`, `workflow_run_id`,
`command_type: "cancel"` і необов'язковий `reason`.

### `WorkflowCancelled` {#workflowcancelled}

Записується, коли run закривається як скасований: одразу після
`CancelRequested` або коли завершилося очищення. Закриває
run.

Payload: `workflow_instance_id`, `workflow_run_id`, `failure_id`,
`failure_category`, `closed_reason`, `exception_type: "workflow_cancelled"`,
`message` і необов'язковий `reason`. `closed_reason` дорівнює `cancelled`,
`cleanup_timed_out`, якщо час вийшов, або `cleanup_failed`, якщо очищення
завершилося помилкою. Закриття після очищення додає
`cancellation_cleanup` з `request_id`, `outcome` (`completed`,
`deadline_expired`, `failed`, `not_delivered` або `unavailable`),
`cleanup_deadline_at`, `delivery_history_event_id`, `delivery_sequence` і
`finished_at`. З результатом `failed` там є також `failure` з `type` і
`message` помилки та, якщо її спричинила activity, `activity_execution_id`,
`activity_type` і `sequence`.

### `TerminateRequested` {#terminaterequested}

Записується запитом `POST /api/workflows/{workflow_id}/terminate` або
parent-close policy `terminate` батьківського run. Одразу за нею йде
`WorkflowTerminated`.

Payload: `workflow_command_id`, `workflow_instance_id`, `workflow_run_id`,
`command_type: "terminate"` і необов'язковий `reason`.

### `WorkflowTerminated` {#workflowterminated}

Записується одразу після `TerminateRequested`. Закриває run без cleanup.

Payload: `workflow_instance_id`, `workflow_run_id`, `failure_id`,
`failure_category`, `closed_reason: "terminated"`, `exception_type: "workflow_terminated"`,
`message` і необов'язковий `reason`.

### `ArchiveRequested` {#archiverequested}

Записується запитом `POST /api/workflows/{workflow_id}/runs/{run_id}/archive`
для закритого run.

Payload: `workflow_command_id`, `workflow_instance_id`, `workflow_run_id`,
`command_type: "archive"`, `outcome` (`archived` або `archive_not_needed`)
і необов'язковий `reason`.

### `WorkflowArchived` {#workflowarchived}

Записується після `ArchiveRequested`, коли run ще не було заархівовано.

Payload: `workflow_instance_id`, `workflow_run_id`, `archive_command_id` і
необов'язковий `reason`.

### `RepairRequested` {#repairrequested}

Записується запитом repair або коли воркер завершує роботу і його task у
lease виправляється.

Payload: `workflow_command_id`, `workflow_instance_id`, `workflow_run_id`,
`command_type: "repair"`, `outcome` (`repair_dispatched` або
`repair_not_needed`), `liveness_state`, `wait_kind`, `task_id` і
`task_type`.

## Кооперативне скасування {#cooperative-cancellation}

Дивіться [Кооперативне скасування](../features/cancel-and-terminate.md).

### `CooperativeCancellationRequested` {#cooperativecancellationrequested}

Записується запитом `POST /api/workflows/{workflow_id}/cancel`, коли скасування або
закриття батьківського run доходить до child, розкладом із `cancel_other` або коли починається
cleanup після тайм-ауту. Дає run workflow task.

Payload: `workflow_command_id`, `workflow_instance_id`, `workflow_run_id`,
`command_type: "request_cancellation"`, `cleanup_deadline_at`, необов'язковий
`reason` і `cancellation`: контекст скасування з `schema`, `request_id`,
`root_request_id`, `root_workflow_instance_id`, `root_workflow_run_id`,
`parent_request_id`, `reason`, `requester`, `source`, `requested_at`,
`cleanup_deadline_at`, `lineage` і, для тайм-ауту, `cause`.

### `CooperativeCancellationDelivered` {#cooperativecancellationdelivered}

Записується запитом `POST /api/worker/workflow-tasks/{task_id}/deliver-cancellation`,
коли воркер доставляє скасування операції, на яку чекають, або там, де помилка
скасованої області виходить із найзовнішньої області (`call_kind: "cancellation_scope"`).

Payload: `workflow_command_id`, `workflow_run_id`, `sequence`, `call_kind`,
`cancellation` і необов'язкові `sequence_span`, `operation_sequence` та
`operation_sequence_span`.

### `ParentCloseCancellationRequested` {#parentclosecancellationrequested}

Записується один раз у батьківському run, що закривається і не мав власного
запиту на скасування, перед тим як він застосує parent-close policies
`request_cancellation`.

Payload: `parent_terminal_history_event_id`, `parent_terminal_event_type`
і `cancellation` з `source: "parent_close_policy"`.

### `ParentClosePolicyApplied` {#parentclosepolicyapplied}

Записується в батьківському run, що закрився через завершення, невдачу,
скасування, примусове завершення або тайм-аут, один раз для кожного
відкритого child, до якого застосовано parent-close policy. Continue-as-new
не застосовує жодної політики.

Payload: `child_instance_id`, `child_run_id`, `policy` і `reason`. З
`request_cancellation` також `request_id` і `cancellation`.

### `ParentClosePolicyFailed` {#parentclosepolicyfailed}

Записується замість `ParentClosePolicyApplied`, коли політику не вдалося
застосувати.

Payload: `child_instance_id`, `child_run_id`, `policy`, `reason` і
`error`. З `request_cancellation` також `request_id`,
`request_diagnostics` і `cancellation: null`.

## Cancellation scopes {#cancellation-scopes}

Дивіться [Маршрути cancellation scope](./workflow-task-commands.md#cancellation-scope-routes).
`schema` кожного payload називає його версію.

### `CancellationScopeOpened` {#cancellationscopeopened}

Записується маршрутом `cancellation-scopes/open`. Повторний запит нічого не
записує.

Payload: `schema: "durable-workflow.cancellation-scope/v1"`,
`workflow_run_id`, `sequence`, `scope_id`, `parent_scope_id` (за
замовчуванням `root`) і `shield_parent`.

### `ScopeCancellationRequested` {#scopecancellationrequested}

Записується командою
[`request_scope_cancellation`](./workflow-task-commands.md#request_scope_cancellation)
як крок цієї команди.

Payload: `schema: "durable-workflow.scope-cancellation-request/v1"`,
`workflow_run_id`, `sequence`, `scope_id`, `request_outcome` (`accepted` або
`existing`), `request_id`, `request_history_event_id`, `reason`,
`cleanup_timeout_seconds` і, якщо запит надіслав обробник update, `update_id`. Запит `accepted` дає run workflow task, коли run
не має відкритого.

### `CancellationScopeRequested` {#cancellationscoperequested}

Записується для кожного scope, до якого доходить скасування: scope, який
називає `request_scope_cancellation`, незахищені scopes усередині scope, що
готується, scopes усередині кореня, коли run отримує запит на кооперативне
скасування, і scopes, до яких доходить cleanup після тайм-ауту.

Payload: `schema: "durable-workflow.cancellation-scope-request/v1"`,
`workflow_run_id`, `scope_id`, `parent_scope_id` (null для прямого запиту),
`request_id`, `cancellation` і, якщо workflow сам скасував цей scope або
scope навколо нього, `cleanup_timeout_seconds`. Дає run workflow task з
`resume_source_kind: "cancellation_scope_request"`, коли run не має
готового чи leased task.

### `CancellationScopeRequestConflicted` {#cancellationscoperequestconflicted}

Записується, коли scope, що вже має запит на скасування, успадковує інший
запит від іншого кореневого запиту. Перший запит лишається чинним.

Payload: `schema`, `workflow_run_id`, `scope_id`, `parent_scope_id`,
`reason: "cancellation_root_conflict"`, `accepted_cancellation` і
`incoming_cancellation`.

### `CancellationScopeDeliveryPrepared` {#cancellationscopedeliveryprepared}

Записується маршрутом `cancellation-scopes/prepare`. Фіксує учасників, яких
скасує доставка.

Payload: `schema: "durable-workflow.cancellation-scope-preparation/v5"`,
`workflow_run_id`, `scope_id`, `request_id`, `cancellation`, `sequence`,
`call_kind`, `sequence_span`, `operation_sequence`,
`operation_sequence_span`, `authority_deadline_at`, `cleanup_ends_at`, якщо
воркер [про нього просив](./workflow-task-commands.md#cancellation-scope-routes), і списки учасників
`activity_members`, `timer_members`, `wait_members`, `child_members` та
`descendant_members`.

### `CancellationScopeDelivered` {#cancellationscopedelivered}

Записується маршрутом `cancellation-scopes/deliver` після подій скасування
учасників.

Payload: члени підготовки без списків учасників, з
`schema: "durable-workflow.cancellation-scope-delivery/v1"` і
`preparation_history_event_id`.

## Activities {#activities}

Події activity мають спільний payload activity: `activity_execution_id`,
`activity_type`, `activity_class`, `sequence` і об'єкт `activity` з `id`,
`idempotency_key`, `sequence`, `type`, `class`, `activity_type`, `status`,
`attempt_count`, `attempt_id`, `queue`, `payload_codec`, `closed_at`,
`exception`, `local_activity` і, коли задано, `arguments`, `retry_policy`,
`cancellation_policy`, `cancellation_scope_id`, `worker_session`,
`started_at`, `last_heartbeat_at` і дедлайнами. Для учасника групи
додаються поля групи. Події з
[`record_local_activity`](./workflow-task-commands.md#record_local_activity)
також містять `execution_mode: "local"`, `local_activity: true` і
`workflow_task_id`.

### `ActivityScheduled` {#activityscheduled}

Записується командою
[`schedule_activity`](./workflow-task-commands.md#schedule_activity),
окремим запуском activity і для local activity. Створює activity task, а не
workflow task.

Payload: payload activity і необов'язковий
`grouped_workflow_turn_inputs_required: true`.

### `ActivityStarted` {#activitystarted}

Записується, коли починається спроба: poll activity бере її в lease або
маршрут `admit` її допускає.

Payload: payload activity зі `status: "running"`, а також
`activity_attempt_id` і `attempt_number`.

### `ActivityHeartbeatRecorded` {#activityheartbeatrecorded}

Записується для кожного прийнятого heartbeat activity. Відхилений heartbeat
нічого не записує.

Payload: payload activity, `activity_attempt_id`, `attempt_number`,
`heartbeat_at`, `lease_expires_at`, `progress` (`message`, `unit`,
`current`, `total` і `details`, кожен необов'язковий) і `activity_attempt`
(`id`, `attempt_number`, `status`, `task_id`, `lease_owner`,
`last_heartbeat_at`, `lease_expires_at`, `started_at`).

### `ActivityRetryScheduled` {#activityretryscheduled}

Записується, коли спроба зазнає невдачі або тайм-ауту, а retry policy
дозволяє ще одну. Повторна спроба звичайної activity створює новий
activity task, а не workflow task.

Історія містить перші десять спроб activity й останню. Останній `ActivityStarted` називає
спроби між ними в `attempts_not_recorded` (`first`, `last`), а подія, що завершує activity,
має останню помилку в `last_failure` (`attempt`, `kind`, `type`, `message`, `at`).

Payload: payload activity, `activity_attempt_id`, `retry_task_id`,
`retry_of_task_id`, `retry_available_at`, `retry_backoff_seconds`,
`retry_after_attempt_id`, `retry_after_attempt`, `max_attempts`,
`retry_policy`, `exception_type`, `exception_class`, `message`, `code`,
`exception` і `activity_attempt`. Тайм-аут додає `timeout_kind`; утрачений
lease додає `failure_reason`, `lease_expires_at`, `lease_owner` і
`retry_reason`.

### `ActivityCompleted` {#activitycompleted}

Записується, коли воркер activity повідомляє результат або local activity
завершується. Дає run workflow task.

Payload: payload activity зі `status: "completed"`,
`activity_attempt_id`, `attempt_number`, `result` (оболонка) і
`payload_codec: "avro"`.

### `ActivityFailed` {#activityfailed}

Записується, коли спроба зазнає невдачі і повторної спроби не буде:
failure без повторів, остання спроба, результат понад структурний ліміт або
втрачений lease. Дає run workflow task.

Payload: payload activity, `activity_attempt_id`, `attempt_number`,
`failure_id`, `failure_category` (`activity`, `structural_limit` або
`internal`), `non_retryable`, `exception_type`, `exception_class`,
`message`, `code` і `exception` з необов'язковим `exception.causes`.

Якщо worker activity втрачено, `failure_reason` має значення `lease_expired` або `worker_deregistered`, а `exception_type` — `activity_lease_expired`. Для локальної activity `exception_type` — `interrupted`.

### `ActivityTimedOut` {#activitytimedout}

Записується, коли спрацьовує тайм-аут activity і повторної спроби не буде.
Дає run workflow task.

Payload: payload activity, `activity_attempt_id`, `attempt_number`,
`failure_id`, `failure_category: "timeout"`, `timeout_kind`
(`schedule_to_start`, `start_to_close`, `schedule_to_close` або
`heartbeat`), `message`, `exception_type: "activity_timed_out"`, `schedule_deadline_at`,
`close_deadline_at`, `schedule_to_close_deadline_at` і
`heartbeat_deadline_at`.

### `ActivityCancelled` {#activitycancelled}

Записується, коли відкриту activity скасовано: run скасовано, примусово
завершено, він вичерпав тайм-аут або закривається сам, до activity
доставлено кооперативне скасування, її скасовує група `cancel_remaining` або
[`cancel_selection_operation`](./workflow-task-commands.md#cancel_selection_operation),
або до неї доходить доставка cancellation scope. Власного workflow task не
дає.

Payload: payload activity зі `status: "cancelled"`,
`activity_attempt_id`, `attempt_number`, `cancelled_at`, `activity_attempt`
і, залежно від причини, `workflow_command_id`, `cancellation_reason`
(`run_closed` для самозакриття), `cancellation_scope` або
`parallel_group_cancellation`.

### `ActivityCancellationAcknowledged` {#activitycancellationacknowledged}

Записується, коли воркер activity підтверджує скасування запитом
`POST /api/worker/activity-tasks/{task_id}/acknowledge-cancellation` або
повідомляє результат після скасування спроби. Утримана доставка скасування,
яка на це чекала, тоді може продовжитися.

Payload: `sequence`, `activity_execution_id`, `activity_attempt_id`,
`lease_owner`, `cancellation_history_event_id`, `request_id`,
`root_request_id`, `cleanup_deadline_at`, `callback_state: "stopped"`,
`evidence_source`, `acknowledged_at`, `cleanup_ends_at` і
`received_after_deadline`, який відлічується від `cleanup_ends_at`.

`evidence_source` каже, чому очікування завершилося:

- **Activity зупинилася:** `activity_worker`, `activity_result` або `workflow_worker`.
- **Ніхто не підтвердив зупинку,** тож activity може ще виконуватися: `lease_expired`,
  `heartbeat_timeout`, `start_to_close_timeout`, `schedule_to_close_timeout` або `wait_limit`. Див.
  [Скільки workflow чекає](../features/cancel-and-terminate.md#wait-limit).

## Timers {#timers}

### `TimerScheduled` {#timerscheduled}

Записується командою [`start_timer`](./workflow-task-commands.md#start_timer)
і для тайм-ауту очікування сигналу чи condition. Створює timer, а не
workflow task.

Payload: `timer_id`, `sequence`, `delay_seconds`, `fire_at` і, коли задано,
`cancellation_scope_id`, `cancellation_cleanup` та поля групи. Тайм-аут
очікування додає `timer_kind` (`signal_timeout` або `condition_timeout`) і
члени ідентичності очікування.

### `TimerFired` {#timerfired}

Записується, коли настає час timer, або одразу для тайм-ауту очікування
`0`. Дає run workflow task.

Payload: `timer_id`, `sequence`, `delay_seconds`, `fire_at`, `fired_at` і,
для тайм-ауту очікування, `timer_kind`, `signal_wait_id`, `signal_name` та
члени ідентичності очікування, а також поля групи.

### `TimerCancelled` {#timercancelled}

Записується, коли відкритий timer скасовано: його очікування задоволено чи
воно отримало свій сигнал, група `cancel_remaining` або
`cancel_selection_operation` його скасували, run закрився або його
скасовано, примусово завершено чи він вичерпав тайм-аут, або до timer
дійшла доставка cancellation scope.

Payload: `timer_id`, `sequence`, `delay_seconds`, `fire_at`, `cancelled_at`
і, коли задано, `timer_kind`, члени ідентичності очікування, поля групи,
`parallel_group_cancellation` та `cancellation_scope`.

## Сигнали {#signals}

### `SignalReceived` {#signalreceived}

Записується, коли run приймає сигнал: із площини керування, від
[`signal_external_workflow`](./workflow-task-commands.md#signal_external_workflow)
або перенесений до наступного run через continue-as-new. Сигнал, відхилений
під час приймання, нічого не записує. Чи з'явиться після цього workflow
task, описано в
[Сигнали та updates у workflow task](./worker-protocol.md#signal-delivery-tasks).

Payload: `workflow_command_id`, `signal_id`, `workflow_instance_id`,
`workflow_run_id`, `signal_name`, `signal_wait_id`, `arguments` (оболонка)
і `payload_codec`. В історії воркера також пізній
[`workflow_sequence`](#late-workflow-sequence).

### `SignalApplied` {#signalapplied}

Записується, коли Server видає workflow task, для кожного сигналу, що надійшов раніше і
який run забирає. Дивіться
[Сигнали та updates у workflow task](./worker-protocol.md#signal-delivery-tasks).

Payload: `workflow_command_id`, `signal_id` і `signal_name`. Якщо сигнал забирає
відкрите очікування сигналу, додаються `signal_wait_id`, `sequence` і поля групи.
Аргументи містяться в `SignalReceived` з тим самим `signal_id`.

### `SignalRejected` {#signalrejected}

Записується для сигналу, якого workflow не отримує. Є два випадки:

- **Run закрився, перш ніж застосував сигнал.** `rejection_reason` має значення
  `run_closed_before_signal_applied`, а `terminal_reason` — `completed`,
  `continued`, `failed`, `cancelled`, `terminated` або `timed_out`.
- **Воркер повідомив, що сигнал не підходить до workflow.**
  `rejection_reason` має значення `invalid_signal_arguments`, а
  `withdrawn_history_sequences` перелічує події, які більше не враховуються.
  Replay їх пропускає.

Сигнал, відхилений під час приймання, тут не записується.

Payload: `workflow_command_id`, `signal_id`, `signal_name`,
`signal_wait_id`, `command_sequence`, `rejection_reason` і
`terminal_reason` або `withdrawn_history_sequences`.

### `SignalWaitOpened` {#signalwaitopened}

Записується командою [`open_signal_wait`](./workflow-task-commands.md#open_signal_wait).

Payload: `signal_name`, `signal_wait_id`, `sequence` і, коли задано,
`timeout_seconds`, `cancellation_scope_id` та поля групи.

### `SignalWaitCancelled` {#signalwaitcancelled}

Записується, коли доставка cancellation scope скасовує відкрите очікування
сигналу.

Payload: `signal_name`, `signal_wait_id`, `sequence`, `timeout_seconds`,
необов'язковий `timer_id`, `cancelled_at` і `cancellation_scope`
(`schema: "durable-workflow.scoped-wait-cancellation/v1"`,
`workflow_run_id`, `scope_id`, `request_id`, `request_history_event_id`,
`preparation_history_event_id`, `cancellation`, `authority_deadline_at`).

### `ExternalSignalRequested` {#externalsignalrequested}

Записується командою
[`signal_external_workflow`](./workflow-task-commands.md#signal_external_workflow).

Payload: `sequence`, `target_workflow_instance_id`,
`target_workflow_run_id`, `signal_name`, `arguments` (оболонка),
`payload_codec: "avro"` і `request_id`.

### `ExternalSignalDelivered` {#externalsignaldelivered}

Записується в тому самому завершенні, коли ціль прийняла сигнал. Дає
відправникові workflow task.

Payload: `sequence`, `target_workflow_instance_id`,
`target_workflow_run_id`, `signal_name`, `request_id`,
`outcome: "delivered"`, `target_command_id`, `target_signal_id` і
`retained`.

### `ExternalSignalFailed` {#externalsignalfailed}

Записується в тому самому завершенні, коли ціль не прийняла сигнал. Дає
відправникові workflow task.

Payload: члени ідентичності `ExternalSignalDelivered`, `outcome`
(`rejected`, `target_not_found` або `target_closed`), `reason` (наприклад,
`self_target`, `instance_not_found`, `run_not_found`, `run_not_active` або
`runtime_reserved_signal`), `message` і `target_command_id`.

### `MessageCursorAdvanced` {#messagecursoradvanced}

Записується, коли Server видає workflow task, який застосовує сигнали чи updates, коли
завершення просуває курсор workflow stream і коли run, що закривається, завершує
відкладений update.

Payload: `stream_key` (`instance:{workflow_id}` для сигналів і updates, назва stream для
workflow stream), `previous_position` і `new_position`.

## Updates {#updates}

### `UpdateAccepted` {#updateaccepted}

Записується, коли run приймає update або коли continue-as-new переносить його до
наступного run. Run отримує workflow task, якщо не має відкритого. Наступний task, який
видає Server, застосовує update.

Payload: `workflow_command_id`, `update_id`, `workflow_instance_id`,
`workflow_run_id`, `update_name`, `arguments` (оболонка) і необов'язковий
`request_id`.

### `UpdateRejected` {#updaterejected}

Записується, коли update відхилено: run закрито, ім'я update не оголошено,
його аргументи некоректні, досягнуто структурного ліміту або його validator
його відхиляє.

Payload: `workflow_command_id`, `update_id`, `workflow_instance_id`,
`workflow_run_id`, `update_name`, `arguments` і необов'язковий
`validation_errors`.

### `UpdateApplied` {#updateapplied}

Записується, коли Server видає workflow task, для кожного update, що надійшов раніше.
Дивіться
[Сигнали та updates у workflow task](./worker-protocol.md#signal-delivery-tasks).

Payload: `workflow_command_id`, `update_id`, `workflow_instance_id`,
`workflow_run_id`, `update_name`, `arguments` (оболонка) і `sequence` — крок workflow,
перед яким стоїть update.

### `UpdateCompleted` {#updatecompleted}

Записується командою [`complete_update`](./workflow-task-commands.md#complete_update) із
`result` (оболонка), командою [`fail_update`](./workflow-task-commands.md#fail_update) із
failure, а також коли run закривається з update, що досі чекає.

Payload: `workflow_command_id`, `update_id`, `workflow_instance_id`,
`workflow_run_id`, `update_name`, `sequence` і, залежно від випадку, `result` або
`failure_id`, `failure_category`, `non_retryable`, `exception_type`,
`exception_class`, `message`, `code` і `exception`. Update, закритий разом зі своїм run,
не має `sequence` і містить `failure_category: "application"`, `non_retryable: true` та
`terminal_reason`.

## Очікування та selections {#waits-and-selections}

### `ConditionWaitOpened` {#conditionwaitopened}

Записується командою
[`open_condition_wait`](./workflow-task-commands.md#open_condition_wait).

Payload: `condition_wait_id`, `sequence` і, коли задано, `condition_key`,
`condition_definition_fingerprint`, `timeout_seconds`, `cancellation_scope_id` та поля
групи.

### `ConditionWaitSatisfied` {#conditionwaitsatisfied}

Записується командою
[`resolve_condition_wait`](./workflow-task-commands.md#resolve_condition_wait). Timer
ліміту часу цього очікування скасовується.

Payload: `condition_wait_id`, `sequence`, `history_sequence`, `resolved_at` і, коли
задано, `condition_key`, `condition_definition_fingerprint`, `timer_id`,
`timeout_seconds` та поля групи.

- `history_sequence` — остання подія історії, яку воркер мав, коли вирішував.
- `resolved_at` — `started_at` його workflow task. Після очікування це час workflow.

В історії Server 3.76.0 ця подія може стояти також після сигналу, після якого condition
лишився хибним. Тоді за нею йде `ConditionWaitOpened` з тим самим
`condition_wait_occurrence_id`. Таке очікування лишалося відкритим.

### `ConditionWaitTimedOut` {#conditionwaittimedout}

Server більше не записує цю подію. Server 3.76.0 записував її для деяких очікувань, ліміт
часу яких минув. Ліміт часу, що минув, має вигляд `TimerFired` із
`timer_kind: "condition_timeout"`.

### `ConditionWaitCancelled` {#conditionwaitcancelled}

Записується, коли доставка cancellation scope або група `cancel_remaining`
скасовує відкрите очікування condition.

Payload: члени ідентичності очікування, `sequence`, `timeout_seconds`,
необов'язковий `timer_id`, поля групи і `cancelled_at` з
`cancellation_scope` для scope або `parallel_group_cancellation`
(`schema: "durable-workflow.parallel-group-cancellation/v1"`,
`policy: "cancel_remaining"`, `failure_event_sequence`,
`failed_member_index`) для групи.

### `SelectionResolved` {#selectionresolved}

Записується, коли закривається перший учасник
[selection](./workflow-task-commands.md#selections). Дає run workflow task. Якщо
перемагає condition або сигнал, який Server застосовує під час видачі task, workflow
продовжується в цьому task.

Payload: `selection_group_id`, `selection_group_base_sequence`,
`selection_group_size`, `member_key`, `member_index`,
`member_base_sequence`, `member_size`, `operation_kind`,
`operation_identity`, `outcome` (`completed` або `failed`),
`resolution_event_id` і `resolution_event_type`.

### `SelectionCandidateReady` {#selectioncandidateready}

Server більше не записує цю подію. Server 3.76.0 записував її, коли child або timer
закривався, а інший учасник selection, очікування condition, був досі відкритий.

### `SelectionOperationCancelled` {#selectionoperationcancelled}

Записується командою
[`cancel_selection_operation`](./workflow-task-commands.md#cancel_selection_operation)
після `ActivityCancelled` або `TimerCancelled` учасника, що програв.

Payload: `selection_group_id`, `member_key`, `member_index`,
`member_base_sequence`, `member_size: 1`, `operation_kind`,
`operation_identity` і `cancelled_at`.

## Child workflows {#child-workflows}

Події child у батьківському run мають спільні `sequence`, `workflow_link_id`,
`child_call_id`, `child_workflow_instance_id`, `child_workflow_run_id`,
`child_workflow_class`, `child_workflow_type` і поля групи.

### `ChildWorkflowScheduled` {#childworkflowscheduled}

Записується командою
[`start_child_workflow`](./workflow-task-commands.md#start_child_workflow).

Payload: спільні члени child, `parent_close_policy`,
`cancellation_policy`, `retry_policy`, `timeout_policy` і, коли задано,
`cancellation_scope_id` та `requested_child_id`.

### `ChildRunStarted` {#childrunstarted}

Записується, коли стартує child run: разом із `ChildWorkflowScheduled`,
коли невдалий child повторюється, і коли child продовжується як новий.
Child, запущений з `await: "started"`, дає батьківському run workflow task.

Payload: спільні члени child, `child_run_number`, `parent_close_policy`
і, коли задано, `timeout_policy`, `execution_timeout_seconds`,
`run_timeout_seconds`, `execution_deadline_at`, `run_deadline_at`,
`retry_backoff_seconds`, `retry_attempt` та
`retry_of_child_workflow_run_id`.

### `ChildWorkflowAwaited` {#childworkflowawaited}

Записується, коли завершення містить `selection_handle` для учасника
selection, що є child.

Payload: `selection_handle`.

### `ChildRunCompleted` {#childruncompleted}

Записується в батьківському run, коли child run завершується. Дає
батьківському run workflow task.

Payload: спільні члени child, `child_run_number`, `child_status`,
`closed_reason`, `closed_at`, `output` і `result` (обидва — оболонки) та
`payload_codec: "avro"`.

### `ChildRunFailed` {#childrunfailed}

Записується в батьківському run, коли child run зазнає невдачі або тайм-ауту
і його retry policy не дозволяє повторної спроби. Дає батьківському run
workflow task.

Payload: спільні члени child, `child_run_number`, `child_status`,
`closed_reason` (`timed_out` для тайм-ауту), `closed_at`, `failure_id`,
`failure_category`, `exception_class`, `message` і, коли задано,
`non_retryable`, `exception_type` та `exception`.

### `ChildRunCancelled` {#childruncancelled}

Записується в батьківському run, коли child run скасовано. Дає
батьківському run workflow task.

Payload: як у `ChildRunFailed`.
`closed_reason` — це причина самого child run, наприклад `cleanup_failed`.

### `ChildRunTerminated` {#childrunterminated}

Записується в батьківському run, коли child run примусово завершено. Дає
батьківському run workflow task.

Payload: як у `ChildRunFailed`.

### `ChildCancellationRequested` {#childcancellationrequested}

Записується в батьківському run, коли скасування передається child:
маршрутом `deliver-cancellation`, групою `cancel_remaining` або доставкою
cancellation scope.

Payload: `sequence`, `policy`, `parent_request_id`, `root_request_id`,
`cleanup_deadline_at`, `child_workflow_instance_id`,
`child_workflow_run_id`, `child_request_id`, `child_root_request_id`,
`child_cleanup_deadline_at`, `request_outcome` (`accepted`, `abandoned` або
`already_terminal`), `rejection_reason` і, залежно від причини,
`parallel_group_cancellation` або `cancellation_scope`.

### `ChildCancellationResolved` {#childcancellationresolved}

Записується замість `ChildCancellationRequested`, коли child уже закрився.

Payload: члени запиту `ChildCancellationRequested`, `child_status`
(`completed`, `failed`, `cancelled` або `terminated`),
`child_terminal_history_event_id`, `child_terminal_event_type`, `reason`
і, для scope, `cancellation_scope`.

## Service operations {#service-operations}

Дивіться [Service operations](./service-operations.md). Payloads викликів
сервісів мають спільні `sequence`, `service_call_id`, `workflow_instance_id`,
`workflow_run_id`, `caller_workflow_instance_id`, `caller_workflow_run_id`,
`caller_sdk_language`, `endpoint_name`, `service_name`, `operation_name`,
`service_sdk_language`, `request_payload`, `response_payload`,
`payload_codec: "avro"`, `operation_mode`, `wait_for`, `status`, `outcome`,
`resolved_binding_kind`, `resolved_target_reference`, члени
`linked_workflow_*`, `service_call` і `response_or_failure_surface`. Подія
закриття має ту саму `sequence`, що й `ServiceCallStarted` цього виклику.

### `ServiceCallStarted` {#servicecallstarted}

Записується командою
[`start_service_operation`](./workflow-task-commands.md#start_service_operation),
коли виклик прийнято.

### `ServiceCallCompleted` {#servicecallcompleted}

Записується в run викликача, коли виклик завершується. Дає викликачеві
workflow task.

### `ServiceCallFailed` {#servicecallfailed}

Записується, коли виклик відхилено під час приймання, або в run викликача,
коли він пізніше зазнає невдачі. Пізніша невдача дає викликачеві workflow
task. Додає `exception_type`, `exception_class`, `message`, `code` і
`exception`.

### `ServiceCallCancelled` {#servicecallcancelled}

Записується в run викликача, коли виклик скасовано. Дає викликачеві
workflow task. Додає ті самі члени failure, що й `ServiceCallFailed`.

## Markers і метадані {#markers-and-metadata}

### `SideEffectRecorded` {#sideeffectrecorded}

Записується командою
[`record_side_effect`](./workflow-task-commands.md#record_side_effect).

Payload: `sequence` і `result` (оболонка).

### `VersionMarkerRecorded` {#versionmarkerrecorded}

Записується командою
[`record_version_marker`](./workflow-task-commands.md#record_version_marker).

Payload: `sequence`, `change_id`, `version`, `min_supported`,
`max_supported` і, для staged patch, `staged_workflow_patch: true`.

### `SearchAttributesUpserted` {#searchattributesupserted}

Записується командою
[`upsert_search_attributes`](./workflow-task-commands.md#upsert_search_attributes).

Payload: `sequence`, `attributes`, `attribute_types` і `merged`. Порожній
об'єкт записується як `[]`.

### `MemoUpserted` {#memoupserted}

Записується командою [`upsert_memo`](./workflow-task-commands.md#upsert_memo).

Payload: `sequence`, `entries` і `merged`.

### `SdkBehaviorFlagsActivated` {#sdkbehaviorflagsactivated}

Записується, коли `sdk_behavior_flags` завершення додає flags, яких run ще
не мав. Дивіться [SDK behavior flags](./server-api-reference.md#sdk-behavior-flags).

Payload: `schema_version: 1`, `turn_sequence`,
`effective_history_sequence` і `added_sdk_behavior_flags`.

### `FailureHandled` {#failurehandled}

Native Server ніколи не записує цю подію. Вона з'являється лише в історії,
імпортованій з PHP-пакета, де позначає failure, який перехопив код
workflow. Replayers мають приймати її та пропускати.

## Schedules {#schedules}

Ці події містяться в історії schedule, а не в історії run, за винятком
`ScheduleTriggered`. Кожен payload також містить `schedule` — знімок з `id`,
`schedule_id`, `status`, `overlap_policy`, `fires_count`,
`skipped_trigger_count` і, коли задано, `namespace`, `next_fire_at`,
`last_fired_at`, `paused_at`, `deleted_at`, `last_skipped_at`,
`last_skip_reason`, `latest_workflow_instance_id` та `note`. Зміна, внесена
через API, додає `command_context`.

### `ScheduleCreated` {#schedulecreated}

Записується, коли schedule створено. Payload: `spec`, `action`,
`overlap_policy` і `next_fire_at`.

### `ScheduleUpdated` {#scheduleupdated}

Записується, коли schedule змінюється. Payload: `changed_fields`, `spec`,
`action`, `overlap_policy` і `next_fire_at`.

### `SchedulePaused` {#schedulepaused}

Записується, коли schedule призупинено. Payload: `paused_at` і
необов'язковий `reason`.

### `ScheduleResumed` {#scheduleresumed}

Записується, коли schedule відновлено. Payload: `next_fire_at`.

### `ScheduleDeleted` {#scheduledeleted}

Записується, коли schedule видалено або коли в нього закінчилися запуски.
Payload: `reason` (`deleted` або `max_runs_exhausted`) і `deleted_at`.

### `ScheduleTriggered` {#scheduletriggered}

Записується, коли schedule спрацьовує. В історії schedule payload має
`workflow_instance_id`, `workflow_run_id`, `outcome`,
`effective_overlap_policy`, `trigger_number` і необов'язковий
`occurrence_time`. Історія запущеного run також отримує цю подію з
`schedule_id`, `schedule_ulid`, `overlap_policy`, `trigger_number` і
необов'язковими `cron_expression`, `timezone` та `occurrence_time` і зберігає
її після continue-as-new.

### `ScheduleTriggerSkipped` {#scheduletriggerskipped}

Записується, коли overlap policy пропускає спрацювання. Payload: `reason`,
`skipped_trigger_count` і `last_skipped_at`.

## Імпортована історія {#imported-history}

Runs, імпортовані з PHP-пакета, можуть також містити `ActivityOutcomeRejected`
і `ServiceOperationScheduled`. Native Server зберігає їх як імпортовані й
ніколи не записує їх сам.

## Пов'язані сторінки {#related-pages}

- [Команди workflow task](./workflow-task-commands.md): команди, які
  записують ці події.
- [Worker-протокол](./worker-protocol.md): polling, сторінки історії та
  контекст resume кожного task.
- [OpenAPI worker-протоколу](/platform-protocol-specs/worker-protocol-api.openapi.yaml)
  і [OpenAPI площини керування](/platform-protocol-specs/control-plane-api.openapi.yaml):
  схеми оболонок подій.
