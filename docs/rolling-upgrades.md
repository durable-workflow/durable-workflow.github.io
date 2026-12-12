---
sidebar_position: 15
title: Rolling Upgrades
description: Run a self-serve rolling upgrade across native Durable Workflow Server replicas and workers without stopping live traffic.
tags:
  - operations
  - upgrades
  - rollouts
  - rollback
keywords:
  - rolling upgrade
  - rolling safety
  - worker drain
  - schema fencing
  - readiness contract
  - rollback workflow
---

# Rolling Upgrades

## Replay before changing builds {#replay-before-changing-builds}

Before promoting a candidate, replay representative open and recently closed histories against its exact application code. Before rollback, replay histories written by the newer build against the older artifact. Follow the [replay testing gate](./testing.md#replay-before-deployment); a compatible routing cohort or successful integrity check alone does not prove replay compatibility.

Run a rolling upgrade when you want to replace native Server replicas or
workers without taking the deployment offline. This contract covers the
small clustered shape from the [self-hosting deployments](/docs/deployment)
guide and the Helm chart: two or more native Server replicas behind a load
balancer, one shared external MySQL or PostgreSQL database, one shared payload
volume, and independently scaled workers.

A rolling upgrade is supported when every guarantee on this page holds.
Outside that envelope, use the stop-the-world upgrade in the deployment guide
instead.

## What rolling upgrade means here

A **rolling upgrade** replaces processes one at a time, draining each one
before stopping it, while the rest of the fleet keeps serving traffic. The
result is zero downtime for the deployment as a whole and a bounded overlap
window where old and new processes coexist.

The contract covers two process classes, each with its own rollout posture:

- **Server replicas**: native Server processes. Each one serves the HTTP API
  and runs its own maintenance passes, so there is no separate scheduler,
  queue worker or bootstrap process to roll.
- **Workers**: SDK processes that poll the worker plane and execute activity
  and workflow tasks.

Server replicas and workers roll independently.

## Compatible version-skew rules

The rolling-upgrade overlap window is the time during which more than one
Server image or worker build is live. The window must satisfy every rule in
this section.

### Server image

- **Same native minor line only.** Patch releases within a native minor line
  keep the schema, so their replicas can serve one database together. A
  release whose notes announce a schema change needs `schema-upgrade`, which
  requires every Server stopped: use the stop-the-world upgrade for that
  release. Replicas refuse a database whose schema does not match their
  binary, with `native_schema_upgrade_required` or
  `native_schema_newer_than_binary`.
- **Adjacent control-plane and worker-protocol versions.** Every replica
  publishes its supported `control_plane.version` and
  `worker_protocol.version` from `GET /api/cluster/info`. The new image's
  supported range must overlap with every live old replica's range. Discover
  the range before the rollout, and abort if it does not overlap.
- **Same configuration.** Keep auth tokens, payload codecs, the database
  connection and the payload volume identical on old and new replicas.

### Worker SDK and build identity

- **Workers tag every build.** Every worker that may participate in a
  rolling upgrade must register through `POST /api/worker/register`
  with a stable `build_id`. The unversioned cohort
  (`build_id: null`) is the pre-rollout default; the
  [worker build-id rollout guide](/docs/polyglot/worker-build-id-rollout)
  explains the first cutover.
- **Preserve original routing and qualify changed definitions.** A run keeps
  its build pin and the fingerprint recorded at `WorkflowStarted`. The native
  Server always prefers eligible recorded-definition workers. If none remains,
  a replacement with `workflow_entry_arguments_validation` may claim under the
  original namespace, queue, type, build and replay guards. The SDK must still
  validate original entry input and replay committed commands. Follow
  [definition routing](./polyglot/worker-compatibility-routing.md#definition-fingerprint-evolution)
  and [entry compatibility](./features/versioning.md#service-sdk-entry-safeguard),
  and retain rollback artifacts until the new path is qualified.

## Drain and admission during the overlap window

To keep the worker overlap window short, drain old worker cohorts as new
workers come online. Use the
[worker build-id rollout](/docs/polyglot/worker-build-id-rollout) flow:

```bash
dw task-queue:drain orders-critical --build-id orders-worker-2026-04-21-z9
```

The cohort's `drain_intent` flips to `draining`. Workers under that
build keep finishing in-flight work but stop claiming new tasks. Wait
for the cohort's `active_worker_count` and `draining_worker_count` to
reach zero before stopping the old worker processes.

A ready task whose required compatibility has no live worker is preserved and
counted under the `compatibility_blocked_runs` backlog metric, and the
`worker_compatibility` health check reports a warning. Routing safety never
silently escalates to task loss; the at-least-once execution guarantee still
applies after a routing drain.

## Readiness and cutover

Use the readiness contract — not just the liveness probe — to decide
when traffic flows to a replica.

- `GET /api/health` proves the process is serving HTTP.
- `GET /api/ready` proves the process can use its database and that the schema
  matches its binary.
- `GET /api/cluster/info` proves an authenticated client can discover
  build identity, control-plane protocol, worker protocol, payload
  codecs, and server capabilities.
- `POST /api/worker/register` proves workers can authenticate into the
  expected namespace and task queue.

Cutover sequence for one Server replica:

1. Take the replica out of the load balancer rotation.
2. Drain in-flight HTTP requests. Most clients retry on connection
   reset; long-running connections (worker long-polls) reconnect
   against the rest of the fleet.
3. Stop the old container and start the new one on the new image.
4. Wait for `GET /api/ready` to return 200 and for
   `GET /api/cluster/info` to advertise the new build identity.
5. Return the replica to rotation.

Repeat one replica at a time. Do not roll the next replica until the
previous one is back in rotation and serving traffic cleanly. On Kubernetes,
the Helm chart's `maxUnavailable: 0` rolling update follows the same order.

For workers, the cutover is per-cohort:

1. Bring the new worker cohort online with a new `build_id`.
2. Confirm both cohorts report `rollout_status: "active"` and non-zero
   `active_worker_count` from `dw task-queue:build-ids <queue> --json`.
3. Drain the old cohort with `dw task-queue:drain`.
4. Wait until the old cohort's `active_worker_count` and
   `draining_worker_count` reach zero.
5. Stop the old worker processes.

## Rollback

Plan for rollback before you start.

- **Replica rollback.** Within one native minor line the schema does not
  change, so rolling back is an image change: replace each new replica with
  the previous image, one at a time, under the same cutover sequence.
- **Schema rollback.** There is no schema downgrade. After a stop-the-world
  `schema-upgrade`, going back means restoring the backup taken before it,
  which discards everything written after it.
- **Worker rollback.** Resume the previously drained cohort, drain
  the bad cohort, and scale the known-good build back up:

  ```bash
  dw task-queue:resume orders-critical --build-id orders-worker-2026-04-21-z9
  dw task-queue:drain  orders-critical --build-id orders-worker-2026-04-22
  ```

  Resume clears `drain_intent` and `drained_at`, and any worker
  heartbeating under the resumed `build_id` flips back to `active` on
  the next poll. Both calls are idempotent.

## Operator verification

Verify each phase of the rollout from operator surfaces, not from logs.

| Question | Surface |
| --- | --- |
| Is the new replica ready? | `GET /api/ready` returns 200; `GET /api/cluster/info` reports the new build. |
| Is compatibility healthy? | `GET /api/system/operator-metrics` `workers.active_workers` and `workers.active_workers_supporting_required` agree on a non-zero supporter count for the required compatibility marker. |
| Is the worker drain progressing? | `dw task-queue:build-ids <queue> --json` shows `active_worker_count` and `draining_worker_count` falling for the draining cohort. |
| Is routing safe? | `GET /api/system/operator-metrics` `backlog.compatibility_blocked_runs` stays near zero; the `worker_compatibility` health check is not in `warning`. |
| Are schedules caught up? | `GET /api/system/operator-metrics` `schedules.missed` is zero. |
| Are stuck runs piling up? | `GET /api/system/operator-metrics` `runs.repair_needed` stays near its pre-rollout baseline. |

`dw system:operator-metrics --json` exposes the same operator-metrics snapshot
on the console. The server API and CLI are documented in the
[Operator Operating Envelope](/docs/operator-operating-envelope).

## Failure modes and what to do

| Symptom | Likely cause | Action |
| --- | --- | --- |
| New replica fails `GET /api/ready` with `native_schema_upgrade_required` | The new release changes the schema | Put the old image back on that replica and plan a stop-the-world upgrade with `schema-upgrade`. |
| `worker_compatibility` health check reports `warning` mid-rollout | The required compatibility marker has no live supporting worker | Bring more workers under a supporting `build_id` online; resume a previously drained cohort if rollback is the right call. |
| `backlog.compatibility_blocked_runs` climbs | Tasks are queued for a marker no live worker supports | Same as above; tasks are preserved and will redispatch automatically once a compatible worker heartbeats. |
| `dw task-queue:drain` returns success but workers keep claiming tasks | The worker process did not heartbeat after the drain | Wait one heartbeat cycle; if the cohort stays active, restart the worker process so it picks up the drain intent. |

If a symptom is not on this list, treat the rollout as failed: stop
adding new processes, drain whatever new cohorts you started, and
restore the previous build before debugging further.

## Related references

- [Self-Hosting Deployments](/docs/deployment) for the deployment
  shapes this contract assumes and the stop-the-world schema upgrades.
- [Worker Build-Id Rollout](/docs/polyglot/worker-build-id-rollout)
  for the per-cohort drain and resume calls.
- [Operator Operating Envelope](/docs/operator-operating-envelope)
  for the diagnostic, queue, and rebuild contract that operators read
  alongside the rollout signals.
- [Server API Reference](/docs/polyglot/server-api-reference) for
  the readiness, cluster info, and operator-metrics endpoints used to
  verify each phase of the rollout.
