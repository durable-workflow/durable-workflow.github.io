---
sidebar_position: 8
---

# Heartbeats

:::caution Embedded Laravel library

This page documents the embedded Laravel library (`durable-workflow/workflow`), which is frozen: it gets security fixes but no new features. New projects use service mode; see [Move a Laravel app to service mode](/docs/laravel-adoption/).

:::

Heartbeats let a long-running activity report that its current attempt is still alive.

`heartbeat()` updates the currently claimed `activity_attempts` row with the heartbeat time and latest progress, mirrors the latest heartbeat onto the live activity execution, and renews that activity task's lease. It writes an `ActivityHeartbeatRecorded` history event only when progress changed, at most once per recording interval (see below). Waterline selected-run detail and history exports read the latest heartbeat and progress from the attempt row, and rebuild attempt status, task id, worker, lease, cancellation, and close timestamps from typed `ActivityStarted`, `ActivityHeartbeatRecorded`, `ActivityRetryScheduled`, `ActivityCompleted`, `ActivityFailed`, and `ActivityCancelled` history, with attempt rows as fallback for older data.

```php
use Workflow\V2\Activity;

final class PollRemoteJob extends Activity
{
    public function handle(string $jobId): array
    {
        do {
            sleep(1);

            $status = RemoteService::status($jobId);

            $this->heartbeat([
                'message' => 'Polling remote job',
                'current' => $status['completed'] ?? null,
                'total' => $status['total'] ?? null,
                'unit' => 'steps',
                'details' => [
                    'remote_state' => $status['state'] ?? 'running',
                ],
            ]);
        } while ($status['state'] === 'running');

        return $status;
    }
}
```

Inside the activity, `activityId()`, `attemptId()`, and `attemptCount()` expose the durable execution and current-attempt identity if you need correlation keys for external work. Use `activityId()` as the default remote idempotency key; use `attemptId()` only for systems that need to distinguish separate tries of the same durable activity execution.

Polyglot workers can heartbeat via the HTTP worker bridge without constructing the PHP activity class — see the [worker protocol](/docs/polyglot/worker-protocol) for the endpoints.

A single blocking call may need a separate heartbeat helper. This reports
liveness, not progress: give the call its own finite deadline and stop the
helper when the call finishes or loses authority. Python workers should follow
the [captured-context and cancellation recipe](../polyglot/python.md#heartbeat-helper-thread).

## Cadence and receipts {#heartbeat-cadence-and-receipts}

For a queued activity, the first heartbeat deadline starts when the runtime claims it, before task delivery and user code. A recorded heartbeat sets the next deadline to its runtime timestamp plus `heartbeatTimeout`. Sending the request or receiving its response does not start another full window. See [Heartbeat timeout](./timeouts.md#heartbeat-timeout).

Choose a cadence well inside that window and bound the work between calls. With a 15-second timeout, a target around five seconds can be a starting point only if delivery, each batch or I/O call, scheduling pauses, network latency and transport retries fit the remaining budget. Measure those delays and leave margin. This is planning guidance, not a guaranteed safe interval. An expired or replaced attempt cannot recover its lease by sending a late heartbeat.

There is no automatic progress-heartbeat schedule or SDK batching guarantee. Worker-registration heartbeats and ownership-status probes do not publish activity progress. Every accepted heartbeat renews the lease and moves the heartbeat deadline. A history event is written only when the progress differs from the last recorded progress and at least the larger of the heartbeat timeout and 60 seconds has passed since that event. A heartbeat without progress only proves liveness and writes no history. Progress held back by the interval is recorded once when the attempt closes. A heartbeat every second for an hour with unchanged progress writes one event. Older histories keep the per-heartbeat events they already recorded.

Embedded `Activity::heartbeat()` returns `void`. Invalid progress and storage failures can throw. A normal return is not an acknowledgement object: a closed, expired or replaced attempt can return without recording another heartbeat. Service-mode error behavior differs between direct client calls and supervised workers. See the [PHP](../polyglot/php.md#activity-heartbeats), [Python](../polyglot/python.md#activity-heartbeat-requests) and [Rust](../polyglot/rust.md#activity-heartbeats) guides.

## Resume from an acknowledged checkpoint {#acknowledged-checkpoint}

In Workflow 2.43.0 and later, a queued embedded V2 activity can call `$this->heartbeatCheckpoint($details)` with a JSON-compatible PHP array. A successful return confirms that the checkpoint was committed for the logical activity execution. Apply the package migration before starting workers that use this API. Use `heartbeat()` for operator progress.

Read `$this->lastHeartbeatCheckpoint()` when an attempt starts. Its snapshot stays fixed for that attempt. The checkpoint provides `details()` and the original `acknowledgedAt` timestamp. A supported attempt without a checkpoint gets `null`. A context without checkpoint support throws `ActivityHeartbeatResumeUnavailable`. Use `heartbeatResumeVersion()` to check whether the context supports version 1.

If a worker stops before it sees the acknowledgement, a later attempt reads what storage actually committed. The retry still uses the activity's existing policy and deadlines. For external operations, reuse a stable idempotency key and reconcile the provider's receipt before repeating the operation. A checkpoint acknowledges the workflow storage write. The external operation has its own commit boundary. See [activity retries and idempotency](../constraints/execution-guarantees.md#activity-execution-is-at-least-once).

When an external operation requires exclusive ownership, have the provider reject stale fencing tokens.

## Progress Snapshots

Both `Activity::heartbeat()` and `ActivityTaskBridge::heartbeat()` accept an optional bounded progress snapshot:

- `message`
  - non-empty string up to 280 characters
- `current`
  - non-negative integer or float
- `total`
  - non-negative integer or float
- `unit`
  - non-empty string up to 64 characters
- `details`
  - flat map of up to 20 `key => scalar|null` entries, where keys match `[A-Za-z0-9_.:-]{1,64}`

Use that payload for operator-facing progress like `"Downloading chunk"` or `2 / 5 chunks`, not for large logs or arbitrary nested state. Waterline selected-run detail, the timeline heartbeat entry, and history export surface it back as `last_heartbeat_progress` on the activity and current attempt, while the raw typed `ActivityHeartbeatRecorded` history event keeps the same normalized payload under `progress`.

## Durable Attempt Tracking

The runtime records one first-class durable row per activity attempt, including attempt number, status, started time, latest heartbeat and progress, lease expiry, and close time. It also records typed attempt history as activities start, heartbeat, retry, complete, fail, or cancel, so historical attempt detail survives if mutable attempt or task rows drift later. A recorded heartbeat adds a compact `ActivityHeartbeatRecorded` timeline point with the activity execution id, activity attempt id, heartbeat timestamp, lease expiry, progress, and event-era activity snapshot. If a cancel or terminate command closes the run, the bridge records `ActivityCancelled` when the worker observes the stop and rejects later completion or failure as stale instead of turning cancellation into a result.

Heartbeats are operational liveness signals. Heartbeat as often as your timeout and recovery needs require. Liveness-only heartbeats add no history, and changing progress is recorded at most once per interval. Keep the optional progress snapshot compact enough for operator diagnostics instead of treating it like a streaming event feed.
