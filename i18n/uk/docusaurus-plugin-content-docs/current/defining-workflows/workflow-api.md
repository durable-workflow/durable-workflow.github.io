---
sidebar_position: 6
title: Workflow API
sidebar_label: Workflow API
description: Довідник для всіх SDK щодо durable операцій, які може викликати код workflow, команд Server, які вони записують, і назв кожної з них у Go, PHP, Python, Rust і TypeScript.
tags:
  - reference
  - workflows
  - api
keywords:
  - API workflow
  - команди workflow
  - довідник SDK durable workflow
---

# Workflow API {#workflow-api}

Ця сторінка зіставляє кожну durable операцію, яку може викликати код
workflow, з командою Server, яку вона записує, і з її назвою в кожному SDK.
Як поводиться кожна операція, читайте на сторінці відповідної функції:

- [Workflow](./workflows.md) — форма workflow і модель replay.
- [Activity](./activities.md) — побічні ефекти, повторні спроби та
  маршрутизація.
- [Локальні activity](../features/local-activities.md) — коротка робота
  activity у worker workflow.
- [Signal](../features/signals.md), [Update](../features/updates.md) і
  [Query](../features/queries.md) — повідомлення, які надсилаються у workflow.
- [Timer](../features/timers.md),
  [Очікування умов](../features/condition-waits.md) і
  [Continue-as-new](../features/continue-as-new.md) — потік керування для
  довготривалих процесів.

Повні сигнатури наведено в посібнику кожного SDK:
[Go](../polyglot/go.md), [PHP](../polyglot/php.md),
[Python](../polyglot/python.md), [Rust](../polyglot/rust.md) і
[TypeScript](../polyglot/typescript.md).

## Що приймає Server {#what-the-server-accepts}

Код workflow ніколи не звертається до Server напряму. Durable виклик змушує
SDK додати команду до завершення workflow task, а Server перевіряє й записує
весь список в одній транзакції. Поля кожної команди описано в розділі
[Типи команд](../polyglot/worker-protocol.md#command-types).

| Команда | Записаний ефект |
| --- | --- |
| `schedule_activity` | Планує activity task з його чергою, політикою повторних спроб і тайм-аутами. |
| `record_local_activity` | Записує результат activity, яку worker виконав під час workflow task. |
| `start_timer` | Планує durable timer. |
| `start_child_workflow` | Стартує запуск дочірнього workflow з власним ідентифікатором workflow. |
| `open_signal_wait`, `open_condition_wait` | Записує, що запуск чекає на signal або умову, з необов'язковим тайм-аутом. |
| `signal_external_workflow` | Надсилає signal іншому workflow. |
| `record_side_effect` | Записує значення, один раз обчислене кодом workflow. |
| `record_version_marker` | Записує рішення щодо версіонування або патча. |
| `upsert_memo`, `upsert_search_attributes` | Оновлює memo запуску або його індексовані search attributes. |
| `complete_update`, `fail_update` | Закриває прийнятий update з результатом або невдачею. |
| `complete_workflow`, `fail_workflow`, `continue_as_new` | Закриває запуск. Завершення містить щонайбільше одну з цих команд. |

Server відхиляє все завершення й нічого з нього не записує, коли тип команди
невідомий (`422`, `unsupported_workflow_command`), команда недійсна (`422` з
полями, що не пройшли перевірку) або команди перевищили б
[структурне обмеження](../constraints/structural-limits.md).

## Durable операції за SDK {#durable-operations-by-sdk}

<span id="durable-command-surface"></span>

| Операція | Go | PHP | Python | Rust | TypeScript |
| --- | --- | --- | --- | --- | --- |
| Виклик activity | `workflow.CallActivity`, `workflow.CallActivityWithOptions` | `$context->activity()` | `ctx.schedule_activity()` | `ctx.activity()`, `ctx.activity_with_options()`, `ctx.activity_typed()` | `ctx.activity()` |
| Виконання локальної activity | `workflow.CallLocalActivity` | `$context->localActivity()` | `ctx.local_activity()` | `ctx.local_activity()` | `ctx.localActivity()` |
| Старт дочірнього workflow | `workflow.CallChildWorkflow` | `$context->childWorkflow()` | `ctx.start_child_workflow()` | `ctx.start_child_workflow()` | `ctx.child()` |
| Очікування часу | `workflow.Sleep` | `$context->sleep()` | `ctx.sleep()`, `ctx.start_timer()` | `ctx.sleep()`, `ctx.start_timer()` | `ctx.sleep()` |
| Очікування умови | `workflow.AwaitCondition` | `$context->waitCondition()` | `ctx.wait_condition()` | `ctx.wait_condition()` | `ctx.condition()` |
| Отримання signal | `workflow.AwaitSignal`, `worker.RegisterSignal` | метод `#[Signal]`, `$context->signals()` | метод `@workflow.signal` | `ctx.next_signal()`, `ctx.signals()` | `ctx.waitForSignal()`, `ctx.setSignalHandler()` |
| Відповідь на query | `worker.RegisterQuery` | метод `#[Query]` | метод `@workflow.query` | `Worker::register_query` | `ctx.setQueryHandler()` |
| Обробка update | `worker.RegisterUpdate`, `worker.RegisterUpdateValidator` | методи `#[Update]` і `#[UpdateValidator]` | методи `@workflow.update` і `@workflow.update_validator` | `Worker::register_update`, `Worker::register_update_validator` | `ctx.setUpdateHandler()` |
| Signal іншому workflow | `workflow.SignalExternalWorkflow` | `$context->signalExternalWorkflow()` | `ctx.signal_external_workflow()` | `ctx.signal_external_workflow()` | `ctx.signalExternalWorkflow()` |
| Паралельне виконання гілок | `workflow.Parallel`, `workflow.All` | `$context->all()`, `$context->parallel()` | `ctx.parallel()` | `ctx.parallel()`, `ctx.join()` | `ctx.all()`, `ctx.allSettled()` |
| Перший завершений результат | `workflow.Select` | `$context->select()` | `ctx.select()` | `ctx.select()`, `ctx.select_keyed()` | `ctx.race()`, `ctx.any()` |
| Запис side effect | `workflow.SideEffect` | `$context->sideEffect()` | `ctx.side_effect()` | `ctx.side_effect()` | `ctx.sideEffect()` |
| Безпечні для replay випадкові значення | `workflow.RandomInt64`, `workflow.RandomUUID` | `$context->sideEffect()` | `ctx.random()`, `ctx.uuid4()`, `ctx.uuid7()` | `ctx.uuid_v4()` | `ctx.sideEffect()` |
| Безпечний для replay час | `ctx.Now()` | `$context->replayNow()` | `ctx.replay_now()` | `ctx.replay_now()` | Не надається; передавайте час у вхідних даних |
| Версіонування зміни коду | `workflow.Patched`, `workflow.DeprecatePatch` | `$context->getVersion()`, `$context->patched()`, `$context->deprecatePatch()` | `ctx.get_version()`, `ctx.patched()`, `ctx.deprecate_patch()` | `ctx.get_version()`, `ctx.patched()`, `ctx.deprecate_patch()` | `ctx.getVersion()`, `ctx.patched()` |
| Оновлення memo | Не надається | `$context->upsertMemo()` | `ctx.upsert_memo()` | `ctx.upsert_memo()` | `ctx.upsertMemo()` |
| Оновлення search attributes | Не надається | `$context->upsertSearchAttributes()` | `ctx.upsert_search_attributes()` | `ctx.upsert_search_attributes()` | `ctx.upsertSearchAttributes()` |
| Continue-as-new | `workflow.ContinueAsNew` | `$context->continueAsNew()` | `ctx.continue_as_new()` | `ctx.continue_as_new()` | `ctx.continueAsNew()` |
| Читання ідентифікаторів workflow і запуску | Не надається | `$context->workflowId`, `$context->runId` | `ctx.workflow_id`, `ctx.run_id` | `ctx.workflow_identity()` | `ctx.workflowId`, `ctx.runId` |
| Журналювання без дублікатів під час replay | `ctx.Logger()` | `$context->logger()` | `ctx.logger` | `ctx.logger()` | `ctx.logger` |
| Компенсація за допомогою saga | `workflow.NewSaga` | `$context->saga()` | `ctx.saga()` | `ctx.saga()` | Не надається |

Повернення з функції workflow записує `complete_workflow`, а неперехоплена
невдача записує `fail_workflow`. Області скасування, потоки workflow і
сервісні операції описано на окремих сторінках:
[Скасування](../features/cancel-and-terminate.md),
[Потоки workflow](../polyglot/workflow-streams.md) і
[Сервісні операції](../polyglot/service-operations.md).

[Індекс можливостей](/docs/capabilities/) перелічує підтримку кожної функції
в кожному SDK, зокрема тих, які ця таблиця позначає як ненадані.
