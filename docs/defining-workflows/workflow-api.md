---
sidebar_position: 6
title: Workflow API
sidebar_label: Workflow API
description: Cross-SDK reference for the durable operations workflow code can call, the Server commands they record, and the Go, PHP, Python, Rust and TypeScript names for each.
tags:
  - reference
  - workflows
  - api
keywords:
  - workflow API
  - workflow commands
  - durable workflow SDK reference
---

# Workflow API {#workflow-api}

This page maps each durable operation that workflow code can call to the
Server command it records and to its name in each SDK. For how each operation
behaves, read its feature page:

- [Workflows](./workflows.md) for the workflow shape and replay model.
- [Activities](./activities.md) for side effects, retries and routing.
- [Local Activities](../features/local-activities.md) for short activity work
  in the workflow worker.
- [Signals](../features/signals.md), [Updates](../features/updates.md) and
  [Queries](../features/queries.md) for messages sent to a workflow.
- [Timers](../features/timers.md),
  [Condition Waits](../features/condition-waits.md) and
  [Continue As New](../features/continue-as-new.md) for long-running control
  flow.

Each SDK guide has the full signatures:
[Go](../polyglot/go.md), [PHP](../polyglot/php.md),
[Python](../polyglot/python.md), [Rust](../polyglot/rust.md) and
[TypeScript](../polyglot/typescript.md).

## What the Server accepts {#what-the-server-accepts}

Workflow code never calls the Server directly. A durable call makes the SDK
add a command to the workflow-task completion, and the Server validates and
records the whole list in one transaction. See
[Command Types](../polyglot/worker-protocol.md#command-types) for each
command's fields.

| Command | Recorded effect |
| --- | --- |
| `schedule_activity` | Schedules an activity task with its queue, retry policy and timeouts. |
| `record_local_activity` | Records the outcome of an activity the worker ran during the workflow task. |
| `start_timer` | Schedules a durable timer. |
| `start_child_workflow` | Starts a child workflow run with its own workflow ID. |
| `open_signal_wait`, `open_condition_wait` | Records that the run waits for a signal or a condition, with an optional timeout. |
| `signal_external_workflow` | Sends a signal to another workflow. |
| `record_side_effect` | Records a value computed once by workflow code. |
| `record_version_marker` | Records a versioning or patch decision. |
| `upsert_memo`, `upsert_search_attributes` | Updates the run's memo or its indexed search attributes. |
| `complete_update`, `fail_update` | Closes an accepted update with a result or a failure. |
| `complete_workflow`, `fail_workflow`, `continue_as_new` | Closes the run. A completion carries at most one of these. |

The Server refuses the whole completion, and records none of it, when a
command type is unknown (`422`, `unsupported_workflow_command`), a command is
invalid (`422` with the failing fields), or the commands would exceed a
[structural limit](../constraints/structural-limits.md).

## Durable operations by SDK {#durable-operations-by-sdk}

<span id="durable-command-surface"></span>

| Operation | Go | PHP | Python | Rust | TypeScript |
| --- | --- | --- | --- | --- | --- |
| Call an activity | `workflow.CallActivity`, `workflow.CallActivityWithOptions` | `$context->activity()` | `ctx.schedule_activity()` | `ctx.activity()`, `ctx.activity_with_options()`, `ctx.activity_typed()` | `ctx.activity()` |
| Run a local activity | `workflow.CallLocalActivity` | `$context->localActivity()` | `ctx.local_activity()` | `ctx.local_activity()` | `ctx.localActivity()` |
| Start a child workflow | `workflow.CallChildWorkflow` | `$context->childWorkflow()` | `ctx.start_child_workflow()` | `ctx.start_child_workflow()` | `ctx.child()` |
| Wait for time | `workflow.Sleep` | `$context->sleep()` | `ctx.sleep()`, `ctx.start_timer()` | `ctx.sleep()`, `ctx.start_timer()` | `ctx.sleep()` |
| Wait for a condition | `workflow.AwaitCondition` | `$context->waitCondition()` | `ctx.wait_condition()` | `ctx.wait_condition()` | `ctx.condition()` |
| Receive a signal | `workflow.AwaitSignal`, `worker.RegisterSignal` | `#[Signal]` method, `$context->signals()` | `@workflow.signal` method | `ctx.next_signal()`, `ctx.signals()` | `ctx.waitForSignal()`, `ctx.setSignalHandler()` |
| Answer a query | `worker.RegisterQuery` | `#[Query]` method | `@workflow.query` method | `Worker::register_query` | `ctx.setQueryHandler()` |
| Handle an update | `worker.RegisterUpdate`, `worker.RegisterUpdateValidator` | `#[Update]` and `#[UpdateValidator]` methods | `@workflow.update` and `@workflow.update_validator` methods | `Worker::register_update`, `Worker::register_update_validator` | `ctx.setUpdateHandler()` |
| Signal another workflow | `workflow.SignalExternalWorkflow` | `$context->signalExternalWorkflow()` | `ctx.signal_external_workflow()` | `ctx.signal_external_workflow()` | `ctx.signalExternalWorkflow()` |
| Run branches together | `workflow.Parallel`, `workflow.All` | `$context->all()`, `$context->parallel()` | `ctx.parallel()` | `ctx.parallel()`, `ctx.join()` | `ctx.all()`, `ctx.allSettled()` |
| Take the first to finish | `workflow.Select` | `$context->select()` | `ctx.select()` | `ctx.select()`, `ctx.select_keyed()` | `ctx.race()`, `ctx.any()` |
| Record a side effect | `workflow.SideEffect` | `$context->sideEffect()` | `ctx.side_effect()` | `ctx.side_effect()` | `ctx.sideEffect()` |
| Replay-safe random values | `workflow.RandomInt64`, `workflow.RandomUUID` | `$context->sideEffect()` | `ctx.random()`, `ctx.uuid4()`, `ctx.uuid7()` | `ctx.uuid_v4()` | `ctx.sideEffect()` |
| Replay-safe time | `ctx.Now()` | `$context->replayNow()` | `ctx.replay_now()` | `ctx.replay_now()` | Not provided; pass times in |
| Version a code change | `workflow.Patched`, `workflow.DeprecatePatch` | `$context->getVersion()`, `$context->patched()`, `$context->deprecatePatch()` | `ctx.get_version()`, `ctx.patched()`, `ctx.deprecate_patch()` | `ctx.get_version()`, `ctx.patched()`, `ctx.deprecate_patch()` | `ctx.getVersion()`, `ctx.patched()` |
| Update the memo | Not provided | `$context->upsertMemo()` | `ctx.upsert_memo()` | `ctx.upsert_memo()` | `ctx.upsertMemo()` |
| Update search attributes | Not provided | `$context->upsertSearchAttributes()` | `ctx.upsert_search_attributes()` | `ctx.upsert_search_attributes()` | `ctx.upsertSearchAttributes()` |
| Continue as new | `workflow.ContinueAsNew` | `$context->continueAsNew()` | `ctx.continue_as_new()` | `ctx.continue_as_new()` | `ctx.continueAsNew()` |
| Read the workflow and run IDs | Not provided | `$context->workflowId`, `$context->runId` | `ctx.workflow_id`, `ctx.run_id` | `ctx.workflow_identity()` | `ctx.workflowId`, `ctx.runId` |
| Log without duplicates on replay | `ctx.Logger()` | `$context->logger()` | `ctx.logger` | `ctx.logger()` | `ctx.logger` |
| Compensate with a saga | `workflow.NewSaga` | `$context->saga()` | `ctx.saga()` | `ctx.saga()` | Not provided |

Returning from the workflow function records `complete_workflow`, and an
uncaught failure records `fail_workflow`. Cancellation scopes, workflow
streams and service operations are covered on their own pages:
[Cancellation](../features/cancel-and-terminate.md),
[Workflow Streams](../polyglot/workflow-streams.md) and
[Service Operations](../polyglot/service-operations.md).

The [Capability Index](/docs/capabilities/) lists each SDK's support for
every feature, including the ones this table marks as not provided.
