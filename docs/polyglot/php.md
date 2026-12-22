---
sidebar_position: 9
title: PHP SDK
description: Connect framework-neutral PHP applications and remote workers to a self-hosted Server.
tags:
  - php
  - sdk
  - workers
  - polyglot
keywords:
  - sample-app
  - Durable Workflow PHP SDK
  - PHP remote worker
  - PHP standalone server client
---

# PHP SDK

Use `durable-workflow/sdk` when a PHP application or remote worker connects to
the standalone Durable Workflow Server. This first-party SDK is framework-neutral: it provides the
control-plane client, authentication, transport, public payload codec, replay
handler, and managed remote-worker lifecycle without requiring Laravel.

## Try the Sample App

The Sample App's [`php-laravel`](https://github.com/durable-workflow/sample-app/tree/main/apps/php-laravel) app is a
standard Laravel application that runs its workflow with the PHP SDK in
service mode. Clone the Sample App or
[open it in GitHub Codespaces](https://codespaces.new/durable-workflow/sample-app?quickstart=1&ref=main)
and run:

<!-- docs-example id="sdk.php.sample-app-php-laravel" -->
```bash
scripts/dev php-laravel
```

The command starts a local Server and Waterline, then the app and its worker.
The app's README lists the files to read first, and
`scripts/dev test php-laravel` runs the shared order-approval scenario against it.

The package-owned quickstart and API reference below remain the direct path for
users who want to add the SDK to an existing project without Sample App.

For step-by-step onboarding, framework paths, testing, deployment, and
troubleshooting, use the authored
[PHP developer portal](https://php.durable-workflow.com/). For exact
constructor signatures, return types, and exception classes, use its distinct
[generated API reference](https://php.durable-workflow.com/api/). The portal's
[machine-readable contract](https://php.durable-workflow.com/quickstart-contract.json)
identifies the package, runtime forms, role credentials, shipped source files,
expected result, and published-artifact smoke as one tested path.

Moving an application from the embedded Laravel library
(`durable-workflow/workflow`) or Workflow v1? Follow
[Move a Laravel app to service mode](/docs/laravel-adoption/).

## Requirements

- PHP 8.1 or later for the framework-neutral SDK
- For the Laravel service-mode bridge in PHP SDK 3.51.0 and later: PHP 8.2 or
  later and Laravel 12.77.0 or later in 12.x, or Laravel 13.46.0 or later in
  13.x with PHP 8.3 or later
- A reachable [self-hosted Server](/docs/polyglot/server/)

## Install

Install the current published PHP SDK. The exact requirement below is generated
from the registry-refreshed published-artifact authority, and Composer records
the resolved package in `composer.lock`:

<!-- docs-example id="php.sdk.install" -->
```bash
composer require %%artifact.publishedPhpSdkComposerPackage%%
```

The SDK uses the official `apache/avro` Composer package for the public payload
envelope. Its production dependency graph excludes Laravel, Illuminate,
`durable-workflow/workflow`, and `durable-workflow/server`.

From 3.61.0, the binary Avro decoder enforces the limits that every Durable
Workflow SDK shares. One payload decodes to at most 1,048,576 values, counting
each value and each map key once, or it is refused with
`avro_value_limit_exceeded`. An array or map block that declares more items
than the bytes left in the payload is refused with
`avro_block_count_exceeds_input` before anything is allocated, and nesting
stays capped at 1,024 levels. Every refusal is a `CodecException` whose message
starts with its code. `new AvroPayloadCodec(maxValues: ..., maxDepth: ...)`,
passed as `Client(codec: ...)`, sets the limits. `maxDepth` can only lower the
nesting cap, for example to 64, and a lower limit also refuses payloads already
recorded in workflow histories.

## Start and inspect a workflow

The SDK-owned quickstart creates a clean Composer project, defines one
attributed workflow and activity, starts the worker, starts a unique workflow,
and waits for the result. The same shipped `bootstrap.php`, `worker.php`, and
`client.php` files are installed from the package and executed by the protected
published-artifact smoke, so this page does not maintain a second code listing.

Choose only the runtime connection value:

| Runtime | Value passed to `Client` | SDK request path behavior |
| --- | --- | --- |
| Self-hosted Server | Bare origin such as `http://localhost:8080` | Adds one `/api` segment; callers do not append `/api`. |

Open the [tested PHP path](https://php.durable-workflow.com/) for the exact
commands and visible source. Client operations read
`DURABLE_WORKFLOW_CLIENT_TOKEN`; worker polling reads
`DURABLE_WORKFLOW_WORKER_TOKEN`. The guide keeps those credentials in separate
processes without echoing or committing either value.

`Worker::register()` discovers `#[Workflow]` and `#[Activity]` handlers in the
same source file. The guide also documents the direct
`registerWorkflow()`/`registerActivity()` alternative for callable-first code.
The bootstrap removes autoloader-path selection from users when those shipped
files run in a standalone project, SDK checkout, installed package, or a
playground/container that places them beside its Composer `vendor/` directory.

`WorkflowHandle` follows the current run after a continue-as-new transition.
Use its selected-run methods when an operation must remain guarded to one
specific run.

## Lifecycle, updates, schedules, and visibility

The current public client is broader than selected-run result handling:

- `WorkflowHandle` exposes `describe`, `result`, `signal`, `query`, `cancel`,
  and `terminate`, with selected-run variants for run-specific safety.
- `Client` exposes `listWorkflows` with server filtering and pagination,
  `workflowHistory`, `updateWorkflow`, `cancelWorkflow`, and
  `terminateWorkflow`.
- `requestCancellation()` requests bounded cleanup from cooperating workers.
  Existing `cancel()` and `cancelWorkflow()` close the run immediately. See
  [cooperative cancellation](/docs/polyglot/cancellation) for the authoring and
  recovery contract. Workflow code cancels part of itself with a
  [cancellation scope](/docs/polyglot/cancellation#cancellation-scopes).
- Schedule methods cover create, describe, list, update, pause, resume,
  trigger, backfill, and delete.
- Operational visibility includes `listNamespaces`, `listWorkers`, and
  `listTaskQueues`, with matching describe methods.

Remote workers register workflow, activity, query, and update handlers through
`registerWorkflow`, `registerActivity`, `registerQuery`, and `registerUpdate`.
Use the generated [PHP SDK API reference](https://php.durable-workflow.com/api/)
for complete parameters and return types.

## Update validators {#update-validators}

PHP SDK 3.32.0 and later let a workflow refuse an update before it is accepted. Put `#[UpdateValidator]` on a method of the workflow class, next to its `#[Update]` handler. The low-level form is `Worker::registerUpdateValidator($workflowType, $updateName, $callable)`, called after `registerUpdate()`.

```php
use DurableWorkflow\Attribute\Update;
use DurableWorkflow\Attribute\UpdateValidator;
use DurableWorkflow\Worker\QueryContext;

final class OrderWorkflow
{
    #[Update('approve')]
    public function approve(QueryContext $context, int $amount): int
    {
        return $amount;
    }

    #[UpdateValidator('approve')]
    public function validateApprove(QueryContext $context, int $amount): void
    {
        if ($amount <= 0) {
            throw new \DomainException('The amount must be positive.');
        }
    }
}
```

The validator takes a `QueryContext` with the run's committed history, followed by the update's arguments. The worker advertises the validator to the Server and polls workflow and update-validation tasks together. Registration is refused with `update_validation_tasks_unavailable` when the Server doesn't advertise synchronous update validation. For each validation task, the worker runs only the validator:

- Returning normally approves the update, and the Server accepts it.
- Throwing, or returning `false`, rejects it with `update_validator_rejected`, the exception message and class, and any field errors from an `errors()` method on the exception. The update is never accepted and its handler never runs. The Server records the rejection only as an `UpdateRejected` audit event.
- Trying to schedule durable work is refused with `UpdateValidatorCommandRefused`, which rejects the update.

On the client, `updateWorkflow()` throws `UpdateFailed`. `rejectedByValidator()` identifies a validator rejection and `validationErrors()` returns its field errors. `validationFailed()` is true when the Server couldn't get a decision in time; nothing was accepted, so retry with the same request ID.

Validators never run during replay. Each validation sees only the history committed before its own task, so two validations running at the same time can both pass a check that only one of them should. A validator worker doesn't use carried workflow polls. Worker interceptors wrap update validation tasks through `executeUpdateValidation()`; they see the validator's decision but can't change it.

## Replay-aware workflow logging {#workflow-logging}

The worker replays a workflow from its history on every workflow task, so an ordinary log call in workflow code repeats once for every completed step. PHP SDK 3.32.0 and later provide `$context->logger()`. It returns a PSR-3 logger that writes through the logger you pass to the `Worker` (the named `logger` argument), and only when the code runs past the run's committed history:

```php
use DurableWorkflow\Worker\WorkflowContext;

function approve(WorkflowContext $context, string $orderId): string
{
    $context->logger()->info('Approval started', ['order_id' => $orderId]);
    $decision = $context->activity('review', [$orderId]);
    $context->logger()->info('Review finished', ['decision' => $decision]);

    return $decision;
}
```

Each line carries `namespace`, `workflow_type`, `workflow_id` and `workflow_run_id`. `$context->replayState()` returns `WorkflowReplayState::Replaying`, `Executing` or `Unavailable`, and `isReplaying()` is its boolean form. Use them for diagnostics only; never choose workflow commands from them.

Lines are written only after the Worker submits the workflow task that ran the code and the Server accepts it. A superseded replay, a speculative replay the Server declines and a refused completion write nothing. Code that parks on a pending child or operation handle without recording a step logs once, in the task that moves past the wait. A `logger()` call inside a side-effect closure writes nothing.

If the worker dies between the Server's acceptance and the write, those lines are lost. This is a process logger, not an outbox for business effects. Keep log handlers fast and non-blocking: a handler that waits on the network stalls the worker and can cost it the task lease. Logger failures are caught and never change the workflow's commands.

## Activity retry context and owning run {#activity-retry-context}

On Native Server 3.35.0 and later, newly scheduled remote activities without a start-to-close, schedule-to-close or heartbeat timeout have a one-hour default attempt deadline. See the [namespace setting and deadline rules](./activity-options.md#default-remote-activity-deadline). Without a retry policy, an activity gets [one attempt](./activity-options.md#default-attempts).

PHP SDK **3.6.1 or later** exposes `$context->retryInfo`, `$context->workflowId` and `$context->runId` in service-mode activities. Check `$context->retryInfo->isLastConfiguredAttempt() === true` for the final configured attempt of a bounded policy. `attemptNumber` preserves the original received attempt number.

The retry snapshot preserves three distinct states: `policyProvided === false` means the claim omitted the policy; a provided root `null` is unknown legacy policy; an object with explicit `max_attempts: null` means unlimited. `maxAttempts()` returning `null` alone does not establish unlimited retries. The SDK does not invent a default budget. Cancellation, non-retryable failure, workflow closure and elapsed deadlines can end execution before the budget is exhausted.

The workflow and run IDs identify the original owning run. Missing legacy identity stays `null`. Local activities retain known parent IDs without inheriting a remote retry policy. To signal the owning workflow, require both IDs, pin the signal to `runId` and reuse a stable business-event request ID across retries.

Keep signal processing idempotent for the business event. A stable request ID alone does not establish once-only signal admission.

See the [complete final-attempt and own-run signal examples](https://php.durable-workflow.com/build/workflows-activities/) in the PHP SDK guide.

## Logical activity execution identity {#activity-identity}

PHP SDK **3.10.0 or later** exposes the read-only nullable `ActivityContext::activityExecutionId` received with an activity claim. It identifies the logical activity across retries. `workflowId` and `runId` identify its owning workflow instance and run; `activityAttemptId` identifies an attempt. Do not substitute a task, attempt or session ID for a missing logical execution ID.

The SDK preserves the received nonempty string exactly. Omitted, null, empty or non-string identity values produce `null`. Use an application-owned business key when it is unavailable. The [SDK-owned service-key example](https://php.durable-workflow.com/build/workflows-activities/#inspect-retry-budget-and-the-owning-workflow) shows that fallback; the [property reference](https://php.durable-workflow.com/api/classes/DurableWorkflow-Worker-ActivityContext.html#property_activityExecutionId) defines the public API. Scope keys to the application and effect, use distinct keys for distinct effects, and reconcile uncertain outcomes with the destination. Identity is public metadata, not claim authority or an exactly-once external-effects guarantee.

Ordinary and cooperatively supervised remote callbacks read the actual claim field. Session callbacks expose it only when their claim includes it. Inline local and Server-free callbacks without Server admission have `null` execution identity, even when their parent workflow/run IDs are known. Historical prepared-local source forwards its validated admission ID; that source behavior does not establish native prepared-local support. These are source/dataflow boundaries, not installed retry observations for every execution mode.

## Activity heartbeats {#activity-heartbeats}

For remote activities, call `ActivityContext::heartbeat($details)` during bounded work, well before the configured heartbeat timeout. The first window starts at runtime claim, not when PHP receives the task. Request latency, pauses and transport retries consume that window. Follow the [cadence guidance](../features/heartbeats.md#heartbeat-cadence-and-receipts).

The method returns `void`. In the direct handler path, a stop reply raises `ActivityCancelled`. HTTP and transport failures from `Client::heartbeatActivityTask()` surface as `ServerException`. A cooperatively supervised worker can stop or abandon its callback when a heartbeat or ownership check fails instead of delivering a normal response to activity code. Do not assume cleanup code always runs. Do not suppress a failure after losing the claim or submit success after losing authority.

### Resume from an acknowledged heartbeat {#resume-activity-checkpoint}

When the worker and Server support heartbeat resume version 1, a heartbeat with application details can commit a checkpoint for the logical activity execution. At the start of a retry, use `$context->lastHeartbeatCheckpoint()` to read the fixed snapshot and its original acknowledgement time. A supported claim with no recorded details returns `null`. A context without the contract reports `ActivityHeartbeatResumeUnavailable`.

If a heartbeat acknowledgement is lost, resume from what Server committed. Activity retry policy and deadlines still apply. Use stable idempotency keys and check the provider’s receipt before repeating an external operation. The external operation has its own commit boundary. [Activity retries and idempotency](../constraints/execution-guarantees.md#activity-execution-is-at-least-once). [SDK checkpoint example](https://github.com/durable-workflow/sdk-php/blob/3.33.0/docs/sdk-reference.md#resume-an-activity-from-its-last-acknowledged-heartbeat).

When an external operation requires exclusive ownership, have the provider reject stale fencing tokens.

## Run a remote PHP worker

Workflow handlers are ordinary callables that run as straight-line code inside
a managed Fiber. Call operations such as `WorkflowContext::activity()`
directly; the SDK suspends the Fiber at durable decisions and returns recorded
results during replay without repeating external activity. Do not declare a
workflow as a Generator or yield `WorkflowContext` commands: Generator results
are rejected. The managed worker registers its workflow and activity type
names, polls the public worker protocol, heartbeats, completes or fails tasks,
and handles graceful shutdown when `pcntl` is available.

### First-completion selection

Use `WorkflowContext::select()` to start two independent members, such as an
activity, a child workflow, a timer, a condition wait or a group of child
workflows, and resume from the first durably committed winner. Native Server
admits only the pairs it lists in `selection_member_pairs` and refuses other
shapes; see [selection pairs](../features/concurrency.md#selection-pairs).
The returned `SelectionResult` contains stable member keys and identities
plus one handle per member:

```php
$selected = $ctx->select([
    'resolver' => fn () => $ctx->activity('resolve-request', [$requestId]),
    'deadline' => fn () => $ctx->sleep(2),
]);

if ($selected->key === 'deadline') {
    $selected->handles['resolver']->cancel();
}
```

Selection does not cancel non-winners. Call `await()` on a handle to consume
its eventual result or `cancel()` to record explicit cancellation. A cold worker
or completed-history replay consumes the recorded winner even when duplicate or
later input and terminal events appear in another delivery order.
`cancel()` returns void and does not report its terminal outcome. Only
`SelectionOperationCancelled` history proves cancellation won; replay advances
past an unmarked cancel request, and if the operation completed first,
`await()` still returns that result.

### Durations {#durations}

From PHP SDK 3.9.0, workflow timers and timeouts take duration strings and
intervals. `sleep()`, `deferTimer()`, the `timeout` of
`waitCondition()` and `deferCondition()`, the activity timeout options, the
child workflow `execution_timeout_seconds` and `run_timeout_seconds` options and
the service operation `wait_timeout_seconds` option accept int or float
seconds, a string such as `'30 minutes'`, or a `DateInterval` or
`CarbonInterval`:

```php
use Carbon\CarbonInterval;

$verified = $ctx->waitCondition(
    static fn (): bool => $ctx->signals('verify') !== [],
    key: 'email-verified',
    timeout: '30 minutes',
);

$ctx->sleep(CarbonInterval::hours(2));

$receipt = $ctx->activity('payments.capture', [$orderId], [
    'start_to_close_timeout' => '30 seconds',
    'schedule_to_close_timeout' => '10 minutes',
]);
```

Each value converts once to whole seconds, rounding up, so `'30 minutes'`,
`1800` and `CarbonInterval::minutes(30)` record the same history. Strings
convert exactly as `timer()` and `await()` in the embedded Laravel library do,
so durations carry over unchanged when you move to service mode. The SDK rejects
ISO 8601 strings such as `'PT30M'` (pass `new DateInterval('PT30M')` instead),
negative values, fractions of a month or a longer calendar unit, parts with more
than 15 integer digits, and unparseable text. A numeric string such as `'30'` keeps its
earlier meaning: timers and condition timeouts round it up to whole seconds,
and activity and child workflow options pass it through unchanged. A zero
duration is valid for timers, condition waits and `wait_timeout_seconds`;
activity and child workflow timeouts need at least one second. Earlier SDK
releases accept seconds only. PHP SDK 3.9.0 adds `nesbot/carbon` as a required
dependency to parse durations. PHP SDK 3.52.0 and later require Carbon 3.15.2 or
later (`^3.15.2`) and drop Carbon 2, which has no fix for
[GHSA-5m4p-gmwq-gpww](https://github.com/advisories/GHSA-5m4p-gmwq-gpww) or
[GHSA-2v85-79j8-g549](https://github.com/advisories/GHSA-2v85-79j8-g549). If
your application's other dependencies hold Carbon at 2.x, move the application to Carbon 3
before you update the SDK. Very large string durations with millisecond or
microsecond parts can convert to different whole seconds on Carbon 3 than on
Carbon 2. Before Carbon 3 workers replay histories recorded on Carbon 2, check
those durations or switch them to integer seconds.
The [PHP SDK duration reference](https://php.durable-workflow.com/build/workflows-activities/#durations)
lists every unit.

## Replay-safe workflow time {#replay-safe-workflow-time}

`WorkflowContext::replayNow()` returns replay-safe UTC business time as a
`DateTimeImmutable`. At ordinary entry it is the run's start (for a redrive successor, the original run's start) from the task's
`replay_clock` (Server 3.6.0 and later). After each supported consumed durable
step (activities, timers, child workflows, validated groups) it is that step's
recorded time. A condition wait marked for the v1 resolution clock returns its
recorded resolution instant when a signal satisfies it (PHP SDK 3.39.0 and
later, with native Server 3.34.0 or Workflow 2.48.0). Any other satisfied
condition wait keeps the previous value, and a condition wait that times out
returns its timeout timer's recorded time (PHP SDK 3.37.0 and later). See
[Condition waits](./python.md#condition-wait-clock).
Repeated reads between durable steps return
the same value, and every replay returns the same values. After `select()`, the
clock returns the recorded selection decision's time (PHP SDK 3.36.0 and later),
even when a losing member finishes later. Order emitted events by stream offset,
outbox sequence or a workflow-local counter, not by this timestamp.

Where the SDK cannot prove the time, it throws
`DurableWorkflow\Exception\ReplayClockUnavailable`. That includes side effects,
version markers and local activities, which stay unavailable until Core defines
a persisted time for them. A clock read right after such a step is not portable
across runners or mixed fleets; see
[Clock reads after inline steps are not portable](./python.md#inline-step-clock-reads).
Query and update handlers read history snapshots and never rebuild the workflow
body. See the
[cross-SDK clock semantics](./python.md#advancing-replay-clock) for the full
list, release status and the upgrade note.

## Timeout cleanup and the history budget {#timeout-cleanup-and-history-budget}

PHP SDK 3.63.0 and later set
[deadline-triggered cleanup](../features/timeouts.md#timeout-cleanup) at start.
`Client::startWorkflow()`, `signalWithStart()` and `prepareSignalWithStart()`
take `timeoutCleanupSeconds`, sent only when set. A child takes the
`timeout_cleanup_seconds` option, in seconds or any duration form. The SDK
refuses an allowance outside 1 to 86,400 seconds, or not shorter than each
timeout you set, before it sends the request. When no live worker on the queue
advertises timeout cleanup, the start throws
`DurableWorkflow\Exception\TimeoutCleanupNotSupported`. That is the Server's
`422 timeout_cleanup_not_supported`, with the queue in `$taskQueue`. A PHP
worker advertises timeout cleanup when it runs with
`enableCooperativeCancellation: true`.

```php
$client->startWorkflow('orders.process', $orderId, 'orders',
    executionTimeoutSeconds: 3600,
    timeoutCleanupSeconds: 120,
);
```

`WorkflowContext::historyBudget()` returns the Server's
[history budget](../features/continue-as-new.md#history-budget) for the current
workflow task: `eventCount`, `sizeBytes`, `fanOut`, `pressure`,
`pressureDimensions` and `continueAsNewRecommended`. The first execution records
the reading in history as a side effect, and every replay returns the recorded
value. A loop that continues as new on the recommendation therefore continues at
the same iteration on every replay. Each call records one event.

## Entry compatibility and recovery {#entry-compatibility-and-recovery}

**Released support.** PHP SDK 2.5.4 introduced the entry safeguard below, with routing and recovery support in Server 2.9.9. These are minimum feature versions; install current stable releases for security fixes.

The managed worker checks the handler's recorded positional input before entering its Fiber. Missing required arguments or incompatible declared PHP types raise `DurableWorkflow\Exception\WorkflowEntryArgumentsMismatch` and report the task reason `workflow_entry_arguments_mismatch`. Optional defaults apply only to omitted input; they never replace an incompatible recorded value. A `TypeError` thrown after successful entry remains an application failure.

The worker advertises `workflow_entry_arguments_validation` automatically. With the matching Server support, a refused task is replay-blocked and the original run stays nonterminal. An older runtime may instead retry the failed task, so an SDK upgrade alone does not establish the complete recovery contract.

Inspect the original with `Client::describeWorkflow($workflowId, $runId)` and the selected-run debug endpoint. Restore compatible code before calling `Client::repairWorkflow($workflowId, $runId)`, then verify that same run resumes without changing input, history, routing identity or deadlines. Do not catch this failure inside the workflow body or repeatedly repair incompatible code. See the [service recovery procedure](../failures-and-recovery.md#service-entry-recovery) and [definition routing](./worker-compatibility-routing.md#definition-fingerprint-evolution).

## Laravel and Symfony bridges {#laravel-and-symfony-bridges}

The same package ships first-party
[Laravel service-mode](https://github.com/durable-workflow/sdk-php#laravel-service-mode)
and
[Symfony service-mode](https://github.com/durable-workflow/sdk-php#symfony-service-mode)
bridges. They retain framework dependency injection, configuration, logging,
console workers, and test fakes while connecting to Server.

From PHP SDK 3.51.0, the Laravel bridge reads the
[environment variables shared by every SDK](./sdk-environment.md) for the
Server URL, credentials, namespace and task queue.

To move an existing Laravel application from Workflow v1 or the embedded
library to this bridge, including drain and rollback, follow
[Move a Laravel app to service mode](/docs/laravel-adoption/).

### Register Laravel bridge handlers {#laravel-bridge-handlers}

The Laravel service-mode worker serves only the classes listed under `handlers` in
`config/durable-workflow.php`. It resolves each listed class from the container and registers
its `#[Workflow]` and `#[Activity]` methods. It does not search the application for attributed
classes, so a class that is not listed is never served, and the worker does not warn about it.
Add each new workflow or activity class to the list in the same change:

```php
// config/durable-workflow.php
'handlers' => [
    App\Workflows\OrderWorkflow::class,
    App\Activities\OrderActivities::class,
],
```

When `php artisan durable-workflow:worker` has registered with the Server, it prints the
workflow and activity types it serves:

```text
Registered and polling: runtime=localhost:8080 namespace=default queue=php-workers workflows=[orders.process] activities=[orders.charge, orders.refund] credential_role=worker.
```

Check that every type the deployment needs appears in `workflows=[...]` or `activities=[...]`,
including activities that Rust or Python workflows call. The worker also logs the same values as
`worker.registered_and_polling`, with `workflow_types` and `activity_types` in the log context,
so a deployment check can read them from the log. With an empty `handlers` list, the worker
refuses to start. [Activity options across SDKs](./activity-options.md) maps the options that
PHP, Python and Rust workflows pass to the same activity.

## Worker interceptors {#worker-interceptors}

Worker interceptors are available in PHP SDK 3.32.0 and later. Pass ordered
`interceptors` to `Worker::create()` (or the `Worker` constructor) to add audit
logging, metric tags, tenant context or tracing around every task once,
instead of in each handler. Each interceptor implements
`DurableWorkflow\Worker\Interceptor\WorkerInterceptor`; extend
`PassthroughWorkerInterceptor` to implement only the hooks you need. The hook
shape matches the [Python](./python.md#worker-interceptors) and
[Rust](./rust.md#worker-interceptors) SDK interceptors.

This audit interceptor logs every workflow task outcome and activity attempt:

```php
use DurableWorkflow\Worker;
use DurableWorkflow\Worker\Interceptor\ActivityInterceptorContext;
use DurableWorkflow\Worker\Interceptor\PassthroughWorkerInterceptor;
use DurableWorkflow\Worker\Interceptor\WorkflowTaskInterceptorContext;
use DurableWorkflow\Worker\Interceptor\WorkflowTaskOutcome;
use Psr\Log\LoggerInterface;

final class AuditInterceptor extends PassthroughWorkerInterceptor
{
    public function __construct(private readonly LoggerInterface $audit)
    {
    }

    public function executeWorkflowTask(WorkflowTaskInterceptorContext $context, callable $next): WorkflowTaskOutcome
    {
        $outcome = $next($context);
        $this->audit->info('workflow task', [
            'workflow_id' => $context->workflowId,
            'workflow_type' => $context->workflowType,
            'attempt' => $context->workflowTaskAttempt,
            'replayed_history' => $context->replaying,
            'commands' => $outcome->commandTypes(),
        ]);

        return $outcome;
    }

    public function executeActivity(ActivityInterceptorContext $context, callable $next): mixed
    {
        $this->audit->info('activity started', [
            'activity_type' => $context->activityType,
            'attempt' => $context->attemptNumber,
            'workflow_id' => $context->workflowId,
        ]);
        try {
            return $next($context);
        } finally {
            $this->audit->info('activity finished', ['activity_type' => $context->activityType]);
        }
    }
}

$worker = Worker::create($client, 'orders', container: $container,
    interceptors: [AuditInterceptor::class]);
```

| Hook | Context | `$next` returns |
| --- | --- | --- |
| `executeWorkflowTask($context, $next)` | `workerId`, `taskQueue`, `namespace`, `task`, `taskId`, `workflowType`, `workflowId`, `runId`, `workflowTaskAttempt`, `historyLength`, `replaying` (also `replayState()`), `updateId`, `observabilitySupported` | `WorkflowTaskOutcome` with a copy of the commands |
| `executeActivity($context, $next)` | `workerId`, `taskQueue`, `namespace`, `task`, `activityType`, `arguments`, `attemptNumber`, `taskId`, `activityAttemptId`, `workflowId`, `runId`, `local`, `activityContext`, `observabilitySupported` | the activity result |
| `executeQueryTask($context, $next)` | `workerId`, `taskQueue`, `namespace`, `task`, `taskId`, `workflowType`, `queryName`, `workflowId`, `runId`, `arguments`, `queryContext`, `observabilitySupported` | the query result |
| `executeUpdateValidation($context, $next)` | `workerId`, `taskQueue`, `namespace`, `task`, `taskId`, `workflowType`, `updateName`, `workflowId`, `runId`, `arguments`, `queryContext`, `observabilitySupported` | `UpdateValidationOutcome` with `approved`, `reason`, `message`, `failureType`, `validationErrors` |

Interceptors run in the order you list them. The first interceptor is the
outermost wrapper: it runs first before the task and last after it. Each hook
calls `$next($context)` to continue the chain. When tracing is configured, the
built-in worker spans stay outermost, so interceptors run inside the active
task span.

Workflow-task interceptors cannot break determinism:

- `executeWorkflowTask` wraps the workflow code that produces one workflow
  task's commands, once per task attempt. `replaying` is `true` when earlier
  workflow tasks already recorded commands, so the workflow code re-ran that
  committed prefix first. The outcome holds only the commands this task adds;
  replayed commands are never resubmitted.
- `replayState()` reports the same thing as the `WorkflowReplayState` that
  `WorkflowContext::replayState()` uses: `Replaying` or `Executing`.
- A retried attempt (`workflowTaskAttempt > 1`) can repeat an outcome whose task
  failed, so make external audit writes idempotent.
- Update tasks (`updateId` set) run the update handler against committed state
  without re-running the workflow body; for them `replaying` only reports that
  earlier commands exist.
- The worker submits exactly the commands the workflow code produced. The
  outcome is a copy; returning a different outcome, or passing a different
  context to `$next`, changes nothing.
- A failure from the workflow code reaches the worker unchanged, even if an
  interceptor catches it and returns normally.
- An exception thrown by an interceptor fails the workflow task. Nothing is
  recorded and the Server retries the task. Skipping `$next`, or calling it more
  than once, fails the task with `WorkflowTaskInterceptorViolation`.

Update-validation interceptors (`executeUpdateValidation()`) wrap the run of an
update's validator before the Server accepts the update. They see the decision
as a read-only `UpdateValidationOutcome` and cannot change the decision, the
update's arguments or the history the validator reads: the validator always
runs read-only in its own Fiber with the worker's copy of the task, and the
worker answers with the validator's own decision. An exception from the
interceptor, or skipping `$next` or calling it more than once
(`UpdateValidationInterceptorViolation`), answers the task with
`update_validation_worker_failed`, so the update is not accepted and the caller
can retry.

Activity and query interceptors may change arguments with
`$context->withArguments(...)` and may change the returned value, because
activity results are recorded once and queries record nothing. Activity
exceptions pass through every interceptor unless one handles them. Activity
interceptors wrap remote and local activities; `local` tells them apart. With
cooperative cancellation, remote, cooperative local and prepared local activity
callbacks and their interceptors run in the activity's child process, so memory
changes there do not reach the worker process.

### Container and framework configuration {#worker-interceptor-configuration}

Pass interceptor instances or class names. Class names are resolved from the
PSR-11 container passed to the worker, the same way attributed handlers are.
Without a container, a class name must have no required constructor arguments.

In Laravel and Symfony service mode, list interceptor classes under
`worker.interceptors`. They are resolved from the framework container in that
order:

```php
// config/durable-workflow.php
'worker' => [
    'interceptors' => [App\Durable\AuditInterceptor::class],
],
```

```yaml
# config/packages/durable_workflow.yaml
durable_workflow:
  worker:
    interceptors:
      - App\Durable\AuditInterceptor
```

The [PHP SDK reference](https://github.com/durable-workflow/sdk-php/blob/main/docs/sdk-reference.md#worker-interceptors)
has the full interceptor contract.

## Query results with binary values {#query-binary-results}

PHP SDK 3.18.2 fixes query completion for valid Avro results containing nested
`AvroBinaryValue` bytes. The `result_envelope` remains authoritative. The SDK
omits only the optional plain `result` projection when it cannot be JSON
encoded; ordinary JSON-compatible results keep that projection.

[Published PHP 3.18.2 / native Server 3.9.1 installed controls](https://github.com/durable-workflow/sdk-php/pull/415#issuecomment-6858062312)
(PHP 8.3.36, linux/amd64, SQLite) verify an actual Worker round-trip for nested
binary bytes, ordinary JSON, signed zero and `null`, plus workflow completion
and graceful Worker deregistration. This is a compatible query fix; it does
not add a capability or establish full request-key or timeout-cleanup support.
See the [PHP query guide](https://php.durable-workflow.com/build/messages/#register-a-read-only-query).

## Read an accepted update later {#read-an-update-outcome}

The selected PHP SDK %%artifact.publishedPhpSdkVersion%% supports reading a retained update by its stable ID
without admitting it again. `Client::updateOutcome($workflowId, $updateId)`
defaults to `waitFor: 'completed'`: pending work throws `UpdateStillPending`;
a completed result may legitimately be `null`. `updateOutcomeReceipt()` defaults
to `waitFor: 'accepted'` and returns the Server receipt so callers can inspect
`update_status` and `wait_timed_out` separately from a completed result.

These GET reads require the `update_outcome_reads` capability (native Server
3.6.0 and later). Without it, the SDK throws `LogicException` and does not
resubmit the update. An initial `updateWorkflow()` pending exception retains
the caller's request ID. A pending GET read retains `updateId`, but its original
request key may be unavailable: `$pending->requestId` is then `''`, meaning
unknown. Continue reading with that update ID; never submit an empty, inferred
or internal hashed key as the original request ID.

The [published PHP guide](https://php.durable-workflow.com/build/messages/#apply-a-tracked-update)
shows the workflow-side handler and client journey. [Installed PHP 3.18.1 /
native Server 3.9.1 controls](https://github.com/durable-workflow/sdk-php/pull/411#issuecomment-6855609359)
verify pending-to-completed-null reads without a second update admission, plus
[completion-size handling](./server-config-reference.md#workflow-task-completion-size).
This evidence does not establish full request-key acceptance under shared #216
or native timeout-cleanup support.

### Update input and replay failures {#update-input-and-replay-failures}

From PHP SDK 3.44.0, a worker that cannot decode or bind a claimed update's
arguments reports `update_argument_decode_failed` with fixed text before
calling the handler. The update fails and the run continues. During replay,
unreadable committed update arguments fault the workflow task with
`payload_type_mismatch` at the history event sequence. A compatible worker
can resume the same run. PHP reads recorded updates through `updates()`
without running the update handlers again.

Without payload protection, Native Server refuses arguments that do not match
the run's handler contract at submission with `invalid_update_arguments`. The
worker never claims that update. With payload protection, the worker checks
the arguments.

On Native Server 3.35.0, the caller's failed update receipt carries a failure
message and ID. The exception type appears in the unprotected
`UpdateCompleted` history event only. With payload protection, Native records
`ProtectedUpdateFailed` and returns the generic message “Protected update
execution failed.” [Server #1508](https://github.com/durable-workflow/server/issues/1508)
tracks preserving the fixed code for protected failures.

## Upgrade to PHP SDK 3.12 through 3.14 {#upgrade-to-3-12-through-3-14}

PHP `^8.1`, the Laravel bridge floors, worker protocol `1.20` and control plane
`2` are unchanged from 3.11. Check these behavior changes before deploying:

- **Updates that outlast their wait.** From 3.13, when a
  `waitFor: 'completed'` update wait ends before the update finishes,
  `Client::updateWorkflow()` and `WorkflowHandle::update()` throw
  `UpdateStillPending`. Earlier releases returned the Server receipt as if it
  were the update's result. To keep waiting, call the update again with
  `$pending->requestId`. That does not apply the update twice.
- **Stale worker registration.** From 3.13, `Worker::run()` registers again
  after `stale_worker_registration` instead of stopping. Tasks the fenced
  worker held are dropped without completing. The Server offers workflow tasks
  again, and gives an activity another attempt if its
  [retry policy](./activity-options.md#default-attempts) allows one.
  Each recovery logs `worker.reregistered` and increments
  `durable_workflow_worker_reregistrations`. Pass
  `stopOnStaleRegistration: true` to keep the old behavior.
- **Local activity backoff.** From 3.13, a local activity with more retries
  than `backoff_seconds` entries repeats the last delay instead of retrying
  immediately, as Server-scheduled activities do.
- **Condition waits in groups on native Server.** Native Server doesn't accept
  a condition or signal wait inside `all()` or `parallel()` yet. From 3.13.1,
  the worker fails that workflow task with `grouped_condition_wait_unsupported`
  and keeps running, instead of exiting. Await the condition outside the group.

New in these releases:

- **Sticky history suffixes (3.14).** Workers advertise
  `sticky_history_suffix`. On Server 3.5.0 or later, a worker that already
  holds a run's history receives only the events after the sequence it cached.
  A suffix that doesn't continue the cached history exactly is dropped and the
  full history is fetched. Older Servers keep sending full history.
- **Schedule origin (3.13).** `WorkflowContext::scheduleOrigin()` returns the
  schedule id, occurrence time and trigger number of the schedule fire that
  started the run, or `null` for an ordinary start. The value is the same on
  replay. From Server 3.5.0, a run that continues as new keeps its schedule
  origin.
- **Activity continuations (3.12).** Pass `enableActivityContinuation: true` to
  the `Worker` constructor to submit the next workflow commands together with a
  successful activity result when the Server advertises
  `activity_workflow_continuation` (native Server 3.4.0 or later). It defaults
  to `false`. Turning it on currently costs throughput: in our benchmark under
  load, workflows ran 24–49% slower with it on and used twice as many database
  transactions ([measurement](https://github.com/durable-workflow/server/issues/1078)). Use 3.12.1 or later if you enable it, and drain or disable
  opted-in workers before downgrading the Server or adding older Server nodes.
  From PHP SDK 3.38.0, an omitted option uses activity continuation version 2
  when the Server negotiates it and otherwise keeps the ordinary completion.
  Pass `false` to opt out ([worker guide](https://github.com/durable-workflow/sdk-php/blob/main/docs/portal/build/workers.md#activity-continuations)).

See the [3.14.0 changelog](https://github.com/durable-workflow/sdk-php/blob/3.14.0/CHANGELOG.md)
for the complete list.

## Upgrade to PHP SDK 3.10 and 3.11 {#upgrade-to-3-10-and-3-11}

Read the [PHP SDK upgrade guide](https://github.com/durable-workflow/sdk-php/blob/3.11.0/docs/portal/operate/upgrading.md)
before deploying. Upgrade every worker that can receive work from a task queue
together, including standby and autoscaling pools.

- **Laravel bridge.** From 3.10, the Laravel service-mode bridge follows
  Workflow 2.21: PHP `^8.2` and patched Laravel `^12.69.0|^13.30.0`. Laravel
  10 and 11 are no longer supported. The provider refuses unsupported or
  unknown framework and PHP versions before registering anything. The bare SDK
  keeps PHP `^8.1` and Symfony 6.4/7/8 support.
- **Condition fingerprints.** From 3.10, new condition waits record v2
  (`dwphp2:sha256:`) predicate fingerprints. Older workers reject them, so
  rolling workers back below 3.10 after v2 waits exist can fail replay. Stop or
  drain older workers before replacements start, deploy PHP sources atomically
  and restart every long-running worker, including workers using OPcache.
  Workers that replay v2 waits need PHP's tokenizer. Existing v1 waits still
  require an exact source-line match.
- **Static credentials.** From 3.10, static credentials are validated as
  given. Malformed UTF-8, Unicode whitespace at either edge and embedded
  control characters now fail instead of being trimmed or ignored. Check shared,
  client, worker and framework process-handoff values before upgrading.
- **Occurrence deadlines.** In 3.11, a new top-level condition wait keeps its
  first deadline across false wakes when the Server advertises
  `condition_wait_occurrence_deadline` (native Server 3.3.0 or later). Without
  that capability, workers send the same commands as before. Grouped condition
  waits do not opt in yet. On an older Server, upgrade every worker on the queue
  to 3.11 before upgrading the Server. On a Server that already advertises the
  capability, drain or stop every older worker before any 3.11 worker consumes
  the queue. Once an anchored wait exists, do not roll that queue's workers back
  below 3.11.

PHP SDK 3.10 also adds `WorkflowContext::startChildWorkflow()`, which returns a
`ChildWorkflowHandle` once the child start commits and needs a runtime that
advertises `child_workflow_start_turn`. Other additions are
`ActivityContext::activityExecutionId`, optional typed declarations for
`upsertSearchAttributes()`, lazy workflow list and history iterators, and the
`enableCompletionPipelining` Worker option, which defaults to `false`.
Completion-carried polls are used only when the runtime advertises them. See
the [3.11.0 changelog](https://github.com/durable-workflow/sdk-php/blob/3.11.0/CHANGELOG.md)
for the complete list.

## Protocol and release boundary

The SDK declares its supported server range, worker protocol version,
control-plane version, and payload codecs in Composer metadata. The server also
publishes its accepted protocol and codec set from `GET /api/cluster/info`.
Check runtime discovery during deployment instead of inferring compatibility
from a server patch version.

The PHP SDK is versioned independently from the Laravel package. Keep the
exact published pin in runnable examples and evaluate release notes when
upgrading SDK releases. Compatibility follows the SDK's declared contract,
not matching package version numbers.

## Related references

- [Standalone Server](/docs/polyglot/server/)
- [Deployment Modes](/docs/polyglot/deployment-modes/)
- [Worker Protocol](/docs/polyglot/worker-protocol/)
- [Capability Index](/docs/capabilities/)
- [PHP developer portal](https://php.durable-workflow.com/)
- [PHP API reference](https://php.durable-workflow.com/api/)
- [PHP executable quickstart contract](https://php.durable-workflow.com/quickstart-contract.json)
- [PHP SDK source](https://github.com/durable-workflow/sdk-php)

## Open runs on a version branch {#workflow-version-usage}

PHP SDK 3.19.0 and later provide `Client::workflowVersionUsage($workflowType, $changeId, $minVersion, $state, $limit, $cursor)`. It returns a typed page of open runs: counts for legacy, current and unknown runs, each run's state, recorded version and unknown reason, and an opaque `nextCursor`. It requires a Server that advertises `capabilities.workflow_version_usage` (Server 3.12.0 or later). Older Servers raise `ServerCapabilityUnavailable` before any usage request is sent. Use it for the [version-usage check](/docs/features/versioning/#check-version-usage) before you retire a version branch.

## Workflow list and history pages {#workflow-list-and-history-pages}

These published calls return **one page**, not an automatic complete read: `Client::listWorkflows(...)` / `Client::workflowHistory(...)`. Continue with the returned opaque token while keeping namespace, filters and selected workflow/run fixed; stop at the final null/empty token and handle page errors explicitly. A partial page is not a replay bundle. Use the SDK history-export API for offline replay. The [published PHP 3.2.0 client source](https://github.com/durable-workflow/sdk-php/blob/3.2.0/src/Client.php) defines the page parameters.

PHP SDK 3.10.0 and later also provide `Client::iterateWorkflows()` and `Client::iterateWorkflowHistory()`. They read a complete workflow listing or exact-run history lazily, one page at a time, keeping the opaque cursor, namespace and filters. Errors on later pages propagate, and malformed continuations or token cycles are refused instead of truncating or looping. See the [published PHP 3.11.0 client source](https://github.com/durable-workflow/sdk-php/blob/3.11.0/src/Client.php).

A normal registry-installed observation on PHP SDK **3.18.2** and native Server **3.8.0** returned 5 filtered workflows over 3 two-item list pages and all 3 original-run history events over 2 two-item pages. It checked lazy construction and first yield, foreign-type exclusion and Worker deregistration. See the [installed proof](https://github.com/durable-workflow/sdk-php/pull/425#issuecomment-6941089985) and [PHP client guide](https://php.durable-workflow.com/getting-started/client-setup/). This evidence stays bound to its named tuple; it does not qualify another binding or runtime.

## Bounded failure reports {#bounded-failure-reports}

PHP SDK **3.5.0** introduced bounded outgoing failure reports. Defaults are **62 KiB UTF-8 for the message**, **128 KiB for the stack**, **64 KiB for combined serialized optional details and diagnostics**, and **1 MiB for the complete JSON-encoded body**. Markers, JSON escaping, claim identity and other commands in the batch count toward that body limit. A lower configured or transport-declared limit takes precedence. Failure type, class, code, retry policy and claim identity are preserved.

`withFailureReportLimit()` returns a new client with a smaller whole-request budget, from 1 to 1,048,576 bytes. Use the returned instance. A lower transport-declared cap also applies.

```php
<?php

use DurableWorkflow\Client;

$client = (new Client(
    baseUri: 'https://workflow.example.com',
    controlToken: 'operator-token',
    workerToken: 'worker-token',
))->withFailureReportLimit(512 * 1024);
```

A visible truncation marker and original byte counts identify shortened fields. Avro details remain intact or are omitted whole. An unrepresentable required envelope raises `DurableWorkflow\Exception\FailureReportRefused` before HTTP submission. Local failures are normalized before workflow code observes them, so first execution and cold replay see the persisted message. An already observed local message remains immutable during final batch fitting.

## Activity failure causes {#activity-failure-causes}

PHP SDK **3.53.0** and later can report why an activity failed with a chain of
portable causes. Chain `FailureCause` exceptions under the `ActivityFailure`
through `previous`, immediate cause first:

```php
use DurableWorkflow\Exception\ActivityFailure;
use DurableWorkflow\Exception\FailureCause;

throw new ActivityFailure('ledger.limit_exceeded', 'The ledger limit was exceeded', 7,
    previous: new FailureCause('ledger.storage_busy', 'Storage busy.',
        new FailureCause('ledger.connection_reset', 'Connection reset.')));
```

Workflow code reads them with `ActivityFailed::causes()`, which returns
`ActivityFailureCause` objects with `failureType` and `message`:

```php
use DurableWorkflow\Exception\ActivityFailed;

$reasons = [];
try {
    $context->activity('ledger.post', [$entry]);
} catch (ActivityFailed $failure) {
    foreach ($failure->causes() as $cause) {
        $reasons[] = $cause->failureType.': '.$cause->message;
    }
}
```

The Worker sends causes only when the Server advertises the
`activity_failure_cause_chain` capability, which needs native Server 3.54.0 or
later with `DW_ACTIVITY_FAILURE_CAUSES_ENABLED=true`. Under payload protection
it sends none. The list stops at the first link that is not a `FailureCause`,
and at the first cause that does not fit the advertised bounds. Strings are
never trimmed or truncated. If the Server refuses the list, the Worker logs
`worker.activity_failure_causes_refused` and reports the same failure once
more without causes. Causes never change the reported type, details or retry
decision.

Workflow workers register `activity_failure_cause_chain_reader`. Upgrade them
before turning the Server setting on. A run that retains causes exports only as
the portable envelope:
`Client::exportPortableWorkflowHistory($workflowId, $runId)` requests and
verifies it, and `Replayer::replayPortableHistory()` replays it. See
[Activity failure cause chains](../failures-and-recovery.md#activity-failure-cause-chains)
for the rollout order.
