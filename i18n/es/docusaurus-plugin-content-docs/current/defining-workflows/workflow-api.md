---
sidebar_position: 6
title: API de workflow
sidebar_label: API de workflow
description: Referencia común a todos los SDK de las operaciones durables que puede llamar el código de workflow, los comandos del Server que registran y los nombres de cada una en Go, PHP, Python, Rust y TypeScript.
tags:
  - reference
  - workflows
  - api
keywords:
  - API de workflow
  - comandos de workflow
  - referencia de SDK de durable workflow
---

# API de workflow {#workflow-api}

Esta página relaciona cada operación durable que puede llamar el código de
workflow con el comando del Server que registra y con su nombre en cada SDK.
Para saber cómo se comporta cada operación, lee su página de funcionalidad:

- [Workflows](./workflows.md) para la forma del workflow y el modelo de replay.
- [Actividades](./activities.md) para efectos secundarios, reintentos y
  enrutamiento.
- [Actividades locales](../features/local-activities.md) para trabajo corto de
  actividad en el worker de workflow.
- [Señales](../features/signals.md), [Actualizaciones](../features/updates.md) y
  [Consultas](../features/queries.md) para los mensajes enviados a un workflow.
- [Temporizadores](../features/timers.md),
  [Esperas de condición](../features/condition-waits.md) y
  [Continue As New](../features/continue-as-new.md) para el flujo de control de
  larga duración.

Cada guía de SDK tiene las firmas completas:
[Go](../polyglot/go.md), [PHP](../polyglot/php.md),
[Python](../polyglot/python.md), [Rust](../polyglot/rust.md) y
[TypeScript](../polyglot/typescript.md).

## Qué acepta el Server {#what-the-server-accepts}

El código de workflow nunca llama directamente al Server. Una llamada durable
hace que el SDK añada un comando a la finalización de la tarea de workflow, y el
Server valida y registra la lista completa en una sola transacción. Consulta
[Tipos de comando](../polyglot/worker-protocol.md#command-types) para los campos
de cada comando.

| Comando | Efecto registrado |
| --- | --- |
| `schedule_activity` | Programa una tarea de actividad con su cola, su política de reintentos y sus timeouts. |
| `record_local_activity` | Registra el resultado de una actividad que el worker ejecutó durante la tarea de workflow. |
| `start_timer` | Programa un temporizador durable. |
| `start_child_workflow` | Inicia una ejecución de workflow hijo con su propio ID de workflow. |
| `open_signal_wait`, `open_condition_wait` | Registra que la ejecución espera una señal o una condición, con un timeout opcional. |
| `signal_external_workflow` | Envía una señal a otro workflow. |
| `record_side_effect` | Registra un valor calculado una sola vez por el código de workflow. |
| `record_version_marker` | Registra una decisión de versionado o de parche. |
| `upsert_memo`, `upsert_search_attributes` | Actualiza el memo de la ejecución o sus atributos de búsqueda indexados. |
| `complete_update`, `fail_update` | Cierra una actualización aceptada con un resultado o un fallo. |
| `complete_workflow`, `fail_workflow`, `continue_as_new` | Cierra la ejecución. Una finalización lleva como máximo uno de ellos. |

El Server rechaza la finalización completa, y no registra nada de ella, cuando
un tipo de comando es desconocido (`422`, `unsupported_workflow_command`), un
comando no es válido (`422` con los campos que fallan) o los comandos
superarían un [límite estructural](../constraints/structural-limits.md).

## Operaciones durables por SDK {#durable-operations-by-sdk}

<span id="durable-command-surface"></span>

| Operación | Go | PHP | Python | Rust | TypeScript |
| --- | --- | --- | --- | --- | --- |
| Llamar a una actividad | `workflow.CallActivity`, `workflow.CallActivityWithOptions` | `$context->activity()` | `ctx.schedule_activity()` | `ctx.activity()`, `ctx.activity_with_options()`, `ctx.activity_typed()` | `ctx.activity()` |
| Ejecutar una actividad local | `workflow.CallLocalActivity` | `$context->localActivity()` | `ctx.local_activity()` | `ctx.local_activity()` | `ctx.localActivity()` |
| Iniciar un workflow hijo | `workflow.CallChildWorkflow` | `$context->childWorkflow()` | `ctx.start_child_workflow()` | `ctx.start_child_workflow()` | `ctx.child()` |
| Esperar un tiempo | `workflow.Sleep` | `$context->sleep()` | `ctx.sleep()`, `ctx.start_timer()` | `ctx.sleep()`, `ctx.start_timer()` | `ctx.sleep()` |
| Esperar una condición | `workflow.AwaitCondition` | `$context->waitCondition()` | `ctx.wait_condition()` | `ctx.wait_condition()` | `ctx.condition()` |
| Recibir una señal | `workflow.AwaitSignal`, `worker.RegisterSignal` | método `#[Signal]`, `$context->signals()` | método `@workflow.signal` | `ctx.next_signal()`, `ctx.signals()` | `ctx.waitForSignal()`, `ctx.setSignalHandler()` |
| Responder a una consulta | `worker.RegisterQuery` | método `#[Query]` | método `@workflow.query` | `Worker::register_query` | `ctx.setQueryHandler()` |
| Gestionar una actualización | `worker.RegisterUpdate`, `worker.RegisterUpdateValidator` | métodos `#[Update]` y `#[UpdateValidator]` | métodos `@workflow.update` y `@workflow.update_validator` | `Worker::register_update`, `Worker::register_update_validator` | `ctx.setUpdateHandler()` |
| Enviar una señal a otro workflow | `workflow.SignalExternalWorkflow` | `$context->signalExternalWorkflow()` | `ctx.signal_external_workflow()` | `ctx.signal_external_workflow()` | `ctx.signalExternalWorkflow()` |
| Ejecutar ramas a la vez | `workflow.Parallel`, `workflow.All` | `$context->all()`, `$context->parallel()` | `ctx.parallel()` | `ctx.parallel()`, `ctx.join()` | `ctx.all()`, `ctx.allSettled()` |
| Quedarse con la primera en terminar | `workflow.Select` | `$context->select()` | `ctx.select()` | `ctx.select()`, `ctx.select_keyed()` | `ctx.race()`, `ctx.any()` |
| Registrar un efecto secundario | `workflow.SideEffect` | `$context->sideEffect()` | `ctx.side_effect()` | `ctx.side_effect()` | `ctx.sideEffect()` |
| Valores aleatorios seguros ante el replay | `workflow.RandomInt64`, `workflow.RandomUUID` | `$context->sideEffect()` | `ctx.random()`, `ctx.uuid4()`, `ctx.uuid7()` | `ctx.uuid_v4()` | `ctx.sideEffect()` |
| Hora segura ante el replay | `ctx.Now()` | `$context->replayNow()` | `ctx.replay_now()` | `ctx.replay_now()` | No se proporciona; pasa las horas como entrada |
| Versionar un cambio de código | `workflow.Patched`, `workflow.DeprecatePatch` | `$context->getVersion()`, `$context->patched()`, `$context->deprecatePatch()` | `ctx.get_version()`, `ctx.patched()`, `ctx.deprecate_patch()` | `ctx.get_version()`, `ctx.patched()`, `ctx.deprecate_patch()` | `ctx.getVersion()`, `ctx.patched()` |
| Actualizar el memo | No se proporciona | `$context->upsertMemo()` | `ctx.upsert_memo()` | `ctx.upsert_memo()` | `ctx.upsertMemo()` |
| Actualizar atributos de búsqueda | No se proporciona | `$context->upsertSearchAttributes()` | `ctx.upsert_search_attributes()` | `ctx.upsert_search_attributes()` | `ctx.upsertSearchAttributes()` |
| Continuar como nuevo | `workflow.ContinueAsNew` | `$context->continueAsNew()` | `ctx.continue_as_new()` | `ctx.continue_as_new()` | `ctx.continueAsNew()` |
| Leer los ID de workflow y de ejecución | No se proporciona | `$context->workflowId`, `$context->runId` | `ctx.workflow_id`, `ctx.run_id` | `ctx.workflow_identity()` | `ctx.workflowId`, `ctx.runId` |
| Registrar logs sin duplicados en el replay | `ctx.Logger()` | `$context->logger()` | `ctx.logger` | `ctx.logger()` | `ctx.logger` |
| Compensar con una saga | `workflow.NewSaga` | `$context->saga()` | `ctx.saga()` | `ctx.saga()` | No se proporciona |

Volver de la función de workflow registra `complete_workflow`, y un fallo no
capturado registra `fail_workflow`. Los ámbitos de cancelación, los streams de
workflow y las operaciones de servicio se tratan en sus propias páginas:
[Cancelación](../features/cancel-and-terminate.md),
[Streams de workflow](../polyglot/workflow-streams.md) y
[Operaciones de servicio](../polyglot/service-operations.md).

El [Índice de capacidades](/docs/capabilities/) enumera el soporte de cada SDK
para cada funcionalidad, incluidas las que esta tabla marca como no
proporcionadas.
