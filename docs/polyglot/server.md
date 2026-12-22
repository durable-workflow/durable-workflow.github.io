---
sidebar_position: 2
title: Server
description: Deploy and configure the Durable Workflow standalone server.
tags:
  - server
  - control-plane
  - operations
  - polyglot
keywords:
  - Durable Workflow server
  - standalone server
  - control plane API
  - polyglot workflows
---

# Server

The Server keeps the state of your workflows and hands work to your workers.
It is one program, published as a container image, and it stores everything in
one database. Your clients and workers talk to it over HTTP, in
[Go](./go.md), [PHP](./php.md), [Python](./python.md), [Rust](./rust.md),
[TypeScript](./typescript.md), or any mix of them.

If you haven't run a workflow yet, start with the [Quickstart](/docs/quickstart/).
To move from the `durable-workflow/workflow` Laravel package, read
[Move a Laravel app to service mode](/docs/laravel-adoption/). To move from PHP
Server 2.x, read [Moving between runtimes](./runtime-migration.md#php-server-2).

## Quick Start

| You want | Use |
| --- | --- |
| to try it on your machine | [SQLite](#published-image--sqlite) |
| a Server with PostgreSQL | [PostgreSQL](#published-image-postgresql) |
| a Server with MySQL | [MySQL](#published-image-mysql), or the [Compose file](#published-image--compose) |
| production | the [deployment guide](/docs/deployment/) |

On its first start, the Server creates its tables and the `default` namespace.
It doesn't start without `DW_AUTH_TOKEN`. Your clients and workers send that
token. In these examples it is `dev-token`, and the Server can only be reached
from your own machine.

### Published Image + SQLite

```bash
docker rm -f durable-workflow-server >/dev/null 2>&1 || true
docker run -d --name durable-workflow-server \
  -p 127.0.0.1:8080:8080 \
  -v durable-workflow-quickstart:/app/database \
  -e DW_AUTH_TOKEN=dev-token \
  %%artifact.serverDockerHubImage%%

until curl -sf http://localhost:8080/api/ready >/dev/null; do sleep 1; done
echo "The Server is ready."
```

The database is one file in the volume, so it survives a new container. If the
Server isn't ready after a minute, `docker logs durable-workflow-server` says
why.

### Published Image + PostgreSQL {#published-image-postgresql}

```bash
docker network create durable-workflow

docker run -d --name durable-workflow-db --network durable-workflow \
  -v durable-workflow-db:/var/lib/postgresql/data \
  -e POSTGRES_DB=durable_workflow \
  -e POSTGRES_USER=durable_workflow \
  -e POSTGRES_PASSWORD=change-me \
  postgres:17

docker run -d --name durable-workflow-server --network durable-workflow \
  -p 127.0.0.1:8080:8080 \
  -e DW_AUTH_TOKEN=dev-token \
  -e DB_CONNECTION=pgsql \
  -e DB_HOST=durable-workflow-db \
  -e DB_DATABASE=durable_workflow \
  -e DB_USERNAME=durable_workflow \
  -e DB_PASSWORD=change-me \
  %%artifact.serverDockerHubImage%%

until curl -sf http://localhost:8080/api/ready >/dev/null; do sleep 1; done
echo "The Server is ready."
```

This also works with PostgreSQL 18. Its image keeps the data elsewhere, so use
`-v durable-workflow-db:/var/lib/postgresql` for it. To use a database that you
already have, leave out the second command and set the `DB_` values to yours.

### Published Image + MySQL {#published-image-mysql}

Use the commands for PostgreSQL with this database instead, and with
`DB_CONNECTION=mysql` for the Server:

```bash
docker run -d --name durable-workflow-db --network durable-workflow \
  -v durable-workflow-db:/var/lib/mysql \
  -e MYSQL_DATABASE=durable_workflow \
  -e MYSQL_USER=durable_workflow \
  -e MYSQL_PASSWORD=change-me \
  -e MYSQL_RANDOM_ROOT_PASSWORD=yes \
  mysql:8.4 --log-bin-trust-function-creators=1
```

The Server creates triggers in its database. When MySQL writes a binary log,
which MySQL 8 does by default, an ordinary user may only do that with
`log_bin_trust_function_creators=1`. Without it, the Server stops at its first
start with `native_child_checkpoint_trigger_privilege_required`. On a managed
MySQL, set `log_bin_trust_function_creators` in its parameter group.

### Published Image + Compose

The published Compose file starts the Server with MySQL 8.0:

```bash
curl -fsSLO %%artifact.serverComposeUrl%%

export %%artifact.serverImageEnv%%
export DW_AUTH_TOKEN=dev-token

docker compose -f docker-compose.published.yml up -d --wait
```

The [deployment guide](/docs/deployment#single-node-production) covers the
settings for production, backups and upgrades. Before you upgrade an existing
Server, read [schema upgrades](../deployment.md#native-schema-upgrade-3-10).

### Clean up {#clean-up}

This removes the Server and the database from these examples, with all data:

```bash
docker rm -f durable-workflow-server durable-workflow-db
docker volume rm -f durable-workflow-quickstart durable-workflow-db
docker network rm -f durable-workflow
```

### Ports

| Service | Port | Purpose |
|---------|------|---------|
| Server API and Waterline | 8080 | Clients, workers and the web page. The Compose file publishes it on `127.0.0.1` (`SERVER_BIND_ADDRESS`, `SERVER_PORT`) |
| Database | 3306 or 5432 | Only reachable from the Docker network in the examples above |

## Configuration

The server uses environment variables for configuration. Key settings are
summarized below; the full operator-facing `DW_*` contract is documented in
the [server config reference](/docs/polyglot/server-config-reference).

### Database

```bash
DB_CONNECTION=mysql
DB_HOST=mysql
DB_PORT=3306
DB_DATABASE=workflow
DB_USERNAME=workflow
DB_PASSWORD=secret
```

`DB_CONNECTION` is `sqlite` (the default), `mysql`, `mariadb` or `pgsql`. `DB_PORT`
is only needed when your database doesn't use its usual port. The Server waits
for a database that isn't accepting connections yet.
[Database compatibility](./database-support.md) lists the versions.

### Authentication

The native Server uses token authentication. A shared `DW_AUTH_TOKEN` is
required: the Server refuses to start without it, and it accepts that token for
every role.

```bash
DW_AUTH_DRIVER=token
DW_AUTH_TOKEN=your-secret-token-here
```

All requests must send `Authorization: Bearer your-secret-token-here`.

For least-privilege clients, add role-scoped tokens and give workers and
applications the narrower token. Keep the shared token secret, like the admin
token; native refuses `DW_AUTH_BACKWARD_COMPATIBLE=false`, so it cannot be
disabled.

```bash
DW_AUTH_DRIVER=token
DW_AUTH_TOKEN=shared-secret
DW_WORKER_TOKEN=worker-secret
DW_OPERATOR_TOKEN=operator-secret
DW_ADMIN_TOKEN=admin-secret
```

Worker tokens can register workers, poll tasks, heartbeat, and complete work.
Operator tokens can start, list, signal, query, update, repair, cancel,
terminate, archive, and observe workflows. Admin tokens can use administrative
endpoints such as namespace and retention management.

The native Server refuses the `signature` driver. A release image also refuses
`DW_AUTH_DRIVER=none`, which would admit every request as an administrator.

### Retention

The Server uses namespace retention to select closed run history for
cleanup. The default bounded duration is configured with:

```bash
DW_HISTORY_RETENTION_DAYS=30
```

Each scan uses the namespace's **current** policy. Changing the duration also
affects history that was already closed before the change; it does not give
each run a new retention period starting on the update date.

| Policy change | Effect on retained closed runs |
| --- | --- |
| Shorten bounded retention | Older runs can become eligible at the next scan. |
| Extend bounded retention | Runs still retained may stop being eligible. Previously pruned history is not restored. |
| Change to `forever` | Retention scans select no runs, and explicit retention passes skip them. |
| Change from `forever` to `bounded` | Supply `retention_days`; existing closed history is assessed against that duration. |

For example, at **19 October, 12:00 UTC**, a run closed on **1 October,
12:00 UTC** is 18 days old. It is outside a 7-day window and inside a 90-day
window. Changing 90 days to 7 makes it eligible immediately; cleanup can
process it on a later pass. A run closed exactly at the cutoff remains outside
that scan's selection, which uses a strict earlier-than comparison.

#### Review a retention change {#review-a-retention-change}

Before shortening retention, review close times and preserve the history you
need. Export important runs through the [history export API](./server-api-reference.md#workflow-control-plane)
and keep recoverable database and external-payload backups. A replay export
must retain its referenced payload objects; it does not replace a database
and storage backup.

##### Preview and apply a retention change {#preview-and-apply-a-retention-change}

Native Server 3.30.0 and later can show the impact of a proposed policy before
it takes effect, then apply it only while that preview still holds. Both
routes need an admin credential. `PUT /api/namespaces/{namespace}`, described below, is
unchanged. It still activates a policy at once, with no plan or confirmation,
so existing clients keep working.

Request a plan with the proposed `retention_mode` and `retention_days`. The
fields follow the namespace update's rules, and a field left out keeps its
current value. Optional `scan_limit` (default 1000, at most 10000) bounds each
count. Optional `hold_scan_limit` (default 100, at most 1000) bounds how many
runs are checked for holds.

```bash
curl -sS -X POST "$DURABLE_WORKFLOW_SERVER_URL/api/namespaces/orders-prod/retention-plan" \
  -H "Authorization: Bearer $DW_ADMIN_TOKEN" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{"retention_mode":"bounded","retention_days":7}'
```

The plan makes no writes. It changes no policy, marks no run, fetches no
payload object and prunes nothing. Review these fields of the
`durable-workflow.v2.retention-plan.v1` answer before you apply it:

| Field | What it tells you |
| --- | --- |
| `current_policy`, `proposed_policy` | Each policy with its cutoff. |
| `retroactive` | `true` when the proposal makes closed runs eligible for pruning that the current policy keeps, such as fewer days or a bounded policy replacing `forever`. |
| `changes` | Closed, unarchived runs that become eligible (`newly_eligible`), stop being eligible (`no_longer_eligible`), stay eligible (`unchanged_eligible`) or stay retained (`unchanged_retained`). Each lists up to five example runs, oldest first. |
| `exclusions` | Archived runs past the proposed cutoff (`archived`), closed runs a `forever` proposal keeps (`forever`) and open runs (`not_terminal`). Also eligible runs that a prune would currently skip because of an open abandoned activity (`detached_activity_hold`), a payload reference the Server cannot settle (`external_payload_cleanup_unavailable`) or an active online backup hold (`backup_hold`). |
| `policy_revision`, `plan_revision` | The values the apply must send back. `policy_revision` identifies the namespace's current policy. `plan_revision` binds the plan to that policy and to this exact proposal. |

Each count carries `count`, `lower_bound` and `complete`. A count that reaches
its scan bound has `count: null` and `complete: false`, and the plan's
`incomplete` list names it. Treat such a count as a minimum, not an exact
figure. Any change to retention mode or days produces a new `policy_revision`.
Other namespace updates, such as a description change, move `updated_at` too,
so they usually produce a new revision, but only at the stored precision.
PostgreSQL and MySQL round `updated_at` to the nearest whole second and
MariaDB truncates it to the second, so an update that stores the same second
as the previous namespace write leaves the revision unchanged. The Server
writes SQLite times with milliseconds.

The plan is a point-in-time scan, not a deletion set. It reads one snapshot
and describes that moment only. Before the next retention pass, runs can
close, age past the cutoff, be archived or gain and lose holds, and the policy
itself can change. The plan is not a fixed list of the runs a later prune will
delete.

To apply the plan, send the same proposal with the plan's `policy_revision`
and `plan_revision`. A retroactive proposal also needs
`"confirm_retroactive_pruning": true`, because pruning is irreversible.
Replace the two revisions in this example with the values from your plan:

```bash
curl -sS -X POST "$DURABLE_WORKFLOW_SERVER_URL/api/namespaces/orders-prod/retention-plan/apply" \
  -H "Authorization: Bearer $DW_ADMIN_TOKEN" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{"retention_mode":"bounded","retention_days":7,"policy_revision":"sha256:…","plan_revision":"sha256:…","confirm_retroactive_pruning":true}'
```

The checks and the policy update run in one write transaction, so no other
policy change can land in between. The apply changes nothing and refuses when:

| Status and reason | Cause | Next step |
| --- | --- | --- |
| `409 retention_policy_revision_stale` | The namespace changed after the plan. The answer carries the current `policy_revision`. | Request and review a new plan. |
| `409 retention_plan_revision_mismatch` | The policy sent is not the policy that was planned. | Send the planned policy, or plan this policy first. |
| `422 retention_pruning_confirmation_required` | The proposal is retroactive and `confirm_retroactive_pruning` is not `true`. | Review the newly eligible runs and your backups, then confirm. |
| `422` validation errors, `422 invalid_namespace_definition` | A revision is missing, or the proposal breaks the namespace update's rules. | Correct the request and plan again if the proposal changes. |

An accepted apply answers with schema `durable-workflow.v2.retention-apply.v1`.
It reports `applied_at`, `retroactive`, `confirmed_retroactive_pruning`, the
`previous_policy` with its `previous_policy_revision`, and the applied
`policy` with its new `policy_revision`. A plan that changes the retention
mode or days cannot be applied twice, because applying it changes the
revision. A plan that proposes the current mode and days leaves the policy
unchanged but still moves `updated_at`, which can make other outstanding
plans for the namespace stale. Applying it again is accepted only if the
stored `updated_at` did not change (on PostgreSQL, MySQL and MariaDB, the
same stored second), and then rewrites the same policy. Otherwise it is
refused as stale.

The apply changes only the namespace's policy. It marks, archives and prunes
no run, and it does not start a grace period. The policy is active from
`applied_at`. Each later retention pass prunes the closed, unarchived runs
past the cutoff as it stands at that pass. That can include runs that closed
or aged after the plan, and it skips runs that are archived or held at that
time.

##### Update the policy directly {#update-the-retention-policy-directly}

Without a plan, update the namespace with an admin credential. The new policy
is active at once:

```bash
curl -sS -X PUT "$DURABLE_WORKFLOW_SERVER_URL/api/namespaces/orders-prod" \
  -H "Authorization: Bearer $DW_ADMIN_TOKEN" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{"retention_mode":"bounded","retention_days":7}'
```

For `forever`, send `{"retention_mode":"forever","retention_days":null}`.
Returning to bounded retention requires an explicit duration from 1 to 365 days.

Inspect the current namespace policy and bounded eligible-run list:

```bash
curl -sS "$DURABLE_WORKFLOW_SERVER_URL/api/system/retention?limit=100" \
  -H "Authorization: Bearer $DW_ADMIN_TOKEN" \
  -H "X-Namespace: orders-prod" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2"
```

`cutoff` describes the current scan. `expired_run_count` counts the returned
IDs, up to `scan_limit`, rather than the entire backlog. `scan_pressure: true`
means that limit was reached. This read does not delete history.

The update is not a cleanup preview or a grace period: ordinary worker
heartbeats can already trigger a small throttled retention pass after the
policy changes. The Server's maintenance loop, which runs every minute, and
explicit system passes can also process eligible runs. Back up and review **before** shortening the policy.

#### Cleanup and protections {#retention-cleanup-and-protections}

`POST /api/system/retention/pass` without `run_ids` selects expired runs under
the current policy, up to its limit. Inspect the response's `pruned`, `skipped`,
`failed` and per-run reasons to distinguish selection from completed deletion.

:::warning Explicit run IDs bypass the age scan

Supplying `run_ids` directly targets those closed runs,
including runs younger than the current bounded retention window. It is not
an intersection with the expired-run list. Review each target as a destructive
operation; omit `run_ids` for ordinary age-based cleanup.

:::

Retention passes skip archived runs and namespaces configured as `forever`.
Archive marks history retained in the same database; it is not an independent
backup. Other retention holds, such as unfinished detached activity work, can
also prevent deletion. Check the reported reason rather than assuming a
selected run was removed.

For a record longer than the bounded 1-to-365-day window, choose between
retaining history in the database and maintaining independent verified exports.
The [long-term history procedure](../retention.md#keeping-history-beyond-database-retention)
covers `CloseTime` selection, pagination, external bytes and export-before-prune
reconciliation. The published API has no unarchive operation. An archived run
therefore cannot later be removed through Server retention passes.

A history export preserves external references, not an independent copy of
their objects. On native Server 3.0.3 or later, `dw workflow:history-archive`
(dw 2.13.0 or later, admin credential) writes a self-contained verified
archive. It holds the export, the exact bytes of every external object it
references, a manifest of their digests and a receipt. The archive stays
readable after retention prunes the run, and without the Server or its payload
store. See the [history archive commands](./cli-reference.md#history-archives)
and the Server's
[archive format guide](https://github.com/durable-workflow/server/blob/main/docs/history-archives.md).
Native Server 3.30.0 adds only the offline verifier
`durable-workflow-server history-archive verify`. Also reject already-pruned
history rather than trusting its `history_complete` flag; the known
false-complete case remains open in [Workflow #856](https://github.com/durable-workflow/workflow/issues/856).

Pruning removes history, related details and eligible external payloads. A
later policy extension cannot recover them.

### Namespaces

The native Server creates the `default` namespace when it creates its schema at
startup, and a request that omits the namespace header uses `default`. Native
refuses to start if `DW_DEFAULT_NAMESPACE` is set to anything other than
`default`.

Create namespaces via the API:

```bash
curl -X POST http://localhost:8080/api/namespaces \
  -H "Authorization: Bearer $TOKEN" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "production",
    "description": "Production workflows",
    "retention_days": 90
  }'
```

## Health Checks

The native Server publishes three discovery endpoints. `GET /api/health` and
`GET /api/ready` need no credentials. `GET /api/cluster/info` needs a worker,
operator or admin token. None of the three requires the control-plane version
header.

### API Health

```bash
curl http://localhost:8080/api/health
```

Returns `200 OK` when the Server can run a trivial query against its database:

```json
{"status":"serving","checks":{"database":true}}
```

When that query fails, it returns `503 Service Unavailable` with
`"status":"degraded"` and `"database":false`. Because a database outage fails
this check, do not use it as a restart-triggering liveness probe. The Helm
chart uses a TCP liveness probe and puts readiness on `/api/ready`.

### Readiness

```bash
curl http://localhost:8080/api/ready
```

`/api/ready` is the deployment gate. It returns `200 OK` only when the
in-process timer and maintenance loop is running and healthy and the Server can
read every table its schema needs:

```json
{
  "status": "ready",
  "development": false,
  "checks": {
    "database": {
      "status": "ok",
      "mode": "schema_read",
      "write_capacity_verified": false,
      "tls": {
        "mode": null,
        "encrypted": null,
        "ca_verified": null,
        "hostname_verified": null,
        "evidence": "not_verified",
        "scope": "rust_to_configured_database_endpoint"
      }
    }
  },
  "qualification": "release"
}
```

Otherwise it returns `503 Service Unavailable` with `"status":"not_ready"` and
`checks.database.status: "failed"`, without the `tls` block.

- `checks.database.mode: "schema_read"` and `write_capacity_verified: false`
  mean readiness proves the schema can be read, not that the database has
  write capacity.
- `checks.database.tls` reports what the [database TLS](/docs/polyglot/server-config-reference#database-tls)
  settings guarantee for the connection. The example shows SQLite, where no
  TLS applies.
- `development` is `false` and `qualification` is `"release"` on a published
  image. A source build without a release version reports `true` and
  `"unpublished_execution_slice"`.

Native has no migration checks, rollout-safety verdict or bootstrap gate. It
creates or checks its schema at startup, and it refuses to start against a PHP
or unknown database until the [native takeover](%%artifact.serverTakeoverRunbookUrl%%)
has run.

### Server Capabilities

```bash
curl http://localhost:8080/api/cluster/info \
  -H "Authorization: Bearer $TOKEN"
```

Returns the build identity, capability flags, protocol manifests, limits and
discovery for the namespace named by `X-Namespace` (or the `namespace` query
parameter, else `default`). Abridged output from the 3.5.0 image:

```json
{
  "version": "3.5.0",
  "implementation": "rust",
  "development": false,
  "server_id": "2145ce2abb12",
  "default_namespace": "default",
  "supported_sdk_versions": {
    "php": ">=3.8.1,<4.0.0",
    "python": ">=2.13.0,<3.0.0",
    "rust": ">=4.10.3,<5.0.0",
    "cli": ">=2.0.0,<3.0.0"
  },
  "client_compatibility": {
    "schema": "durable-workflow.v2.client-compatibility",
    "version": 2,
    "authority": "protocol_manifests",
    "fail_closed": true,
    "...": "..."
  },
  "capabilities": {
    "workflow_tasks": true,
    "activity_tasks": true,
    "signals": true,
    "queries": true,
    "updates": true,
    "schedules": true,
    "child_workflow_start_turn": true,
    "condition_wait_occurrence_deadline": true,
    "timer_runtime_contract": false,
    "payload_codecs": ["avro"],
    "response_compression": []
  },
  "control_plane": {
    "version": "2",
    "request_contract": { "schema": "durable-workflow.v2.control-plane-request.contract", "version": 1, "...": "..." }
  },
  "worker_protocol": {
    "version": "1.20",
    "server_capabilities": {
      "supported_workflow_task_commands": ["schedule_activity", "start_timer", "complete_workflow", "..."],
      "query_tasks": true,
      "workflow_updates": true,
      "sticky_execution": { "supported": true, "...": "..." },
      "sticky_history_suffix": { "supported": true, "version": 1 },
      "activity_workflow_continuation": { "version": 1, "...": "..." },
      "...": "..."
    }
  },
  "namespace": { "name": "default", "exists": true, "status": "active", "...": "..." },
  "limits": { "max_payload_bytes": 2097152, "...": "..." },
  "structural_limits": { "...": "..." },
  "discovery": {
    "mode": "compatibility",
    "operator_metrics_path": "/api/system/operator-metrics",
    "task_repair_path": "/api/system/repair"
  },
  "native_unqualified": {
    "topology": "Native runs as one process role and publishes no topology manifest.",
    "...": "..."
  },
  "payload_codec": "avro",
  "qualified_for_php_takeover": false
}
```

Key field notes for client code:

- The build version is `version`, not `server_version`. `implementation` is
  `"rust"` on the native Server.
- Check `control_plane.version` and `worker_protocol.version` before calling
  the API. Native 3.5.0 serves control plane `2` and worker protocol `1.20`,
  and accepts worker requests that send any protocol version from `1.0` to
  `1.20`.
- Workflow-task commands live under
  `worker_protocol.server_capabilities.supported_workflow_task_commands`.
- Since 3.5.0, `worker_protocol.server_capabilities` advertises
  `sticky_execution` and `sticky_history_suffix`. Since 3.4.0 it advertises
  `activity_workflow_continuation`. Since 3.31.2 that object also lists `2` in
  `supported_versions` and carries a `v2` member. PHP SDK 3.38.0 and later
  workers use version 2 by default when the Server advertises it, and
  otherwise complete activities the ordinary way. Older PHP SDK workers use the
  capability only after their own opt-in. In our benchmark of 200 five-step
  workflows, version 2 cut median wall time by 27–29% ([measurement](https://github.com/durable-workflow/server/issues/1181#issuecomment-7236357754)).
- A capability flag set to `false` names a feature or published contract that
  native does not serve. `response_compression` is empty because native sends
  uncompressed responses.
- `native_unqualified` lists parts of the response that this Server leaves out,
  with the reason.
- Since 3.1.0, native also serves `supported_sdk_versions` and
  `client_compatibility`, which the CLI's `server:info` and `doctor` read.
  `client_compatibility.authority` is `"protocol_manifests"`: check the
  protocol manifests, not the SDK ranges, before calling the API.
- The sole payload codec is Avro: `capabilities.payload_codecs` is exactly
  `["avro"]`.
- The response also carries `auth_composition_contract`,
  `principal_attribution_contract`, `service_catalog_read_contract` and
  `message_streams_contract` manifests.
- `worker_protocol` holds only `version`, `server_capabilities` and, since
  3.31.5, `negotiation`, which describes default worker header admission.
## Connecting Workers

Workers poll the server for tasks and execute workflow code or activities. See the [Worker Protocol](/docs/polyglot/worker-protocol) reference for the full API contract.
For the route role matrix, namespace lookup rules, and exact worker
registration payload, see
[Namespace, Auth, And Worker Registration](/docs/polyglot/namespace-auth-workers).

### PHP Workers

Framework-neutral PHP applications and remote workers use the standalone-server
SDK. They do not need Laravel:

<!-- docs-example id="server.php-sdk.install" -->
```bash
composer require %%artifact.phpSdkComposerPackage%%
```

Create a client and register workflow or activity callables with a worker:

```php
use DurableWorkflow\Client;
use DurableWorkflow\Worker;
use DurableWorkflow\Worker\WorkflowContext;

$client = new Client(
    'http://localhost:8080',
    token: getenv('DURABLE_WORKFLOW_AUTH_TOKEN') ?: null,
    namespace: 'default',
);

$worker = new Worker($client, taskQueue: 'polyglot-php');
$worker->registerWorkflow(
    'invoice',
    static function (WorkflowContext $context, string $invoiceId): array {
        $context->activity('charge-card', [$invoiceId]);

        return ['invoice_id' => $invoiceId, 'status' => 'paid'];
    },
);
$worker->run();
```

See the [PHP SDK guide](/docs/polyglot/php/) for the client, authentication,
payload, and worker lifecycle, and its Laravel bridge for Laravel
applications.

### Python Workers

Python workers use the `durable-workflow` SDK:

```bash
pip install %%artifact.pythonPackagePin%%
```

See the [Python SDK](/docs/polyglot/python) guide for worker setup.

### Custom Language Workers

Any language can implement a worker by:
1. Registering with `POST /api/worker/register`
2. Long-polling for tasks with `POST /api/worker/workflow-tasks/poll`, `POST /api/worker/activity-tasks/poll`, or `POST /api/worker/query-tasks/poll`
3. Completing tasks with `POST /api/worker/workflow-tasks/{id}/complete`, `POST /api/worker/activity-tasks/{id}/complete`, or `POST /api/worker/query-tasks/{id}/complete`

All requests require:
- `Authorization: Bearer $TOKEN`
- `X-Namespace: your-namespace`
- `X-Durable-Workflow-Protocol-Version: 1.0`

The server validates that the namespace exists. Register it via
`POST /api/namespaces` before directing workers or clients at it, or the
server returns `404` with `reason: "namespace_not_found"`.

See the [server README](https://github.com/durable-workflow/server#getting-started-end-to-end-workflow) for a curl-based walkthrough.

See [Task Queue Admission](/docs/polyglot/task-queue-admission) to tune
worker registration slots, server-side active lease caps, per-minute dispatch
budgets, and query-task backpressure.

## CLI

The [Durable Workflow CLI](/docs/polyglot/cli) provides a shell interface to the server:

```bash
# Install — Linux and macOS
curl -fsSL https://durable-workflow.com/install.sh | sh

# Install — macOS (Homebrew alternative)
brew install durable-workflow/tap/dw

# Install — Windows (PowerShell)
# irm https://durable-workflow.com/install.ps1 | iex

# Configure
export DURABLE_WORKFLOW_SERVER_URL=http://localhost:8080
export DURABLE_WORKFLOW_AUTH_TOKEN=your-token
export DURABLE_WORKFLOW_NAMESPACE=default

# Use
dw server:health
dw workflow:list
dw workflow:start --type=my-workflow --input='["value"]'
dw workflow:start --type=my-workflow --input-file=input.json
```

See the [CLI install page](/docs/polyglot/cli#install) for a platform-detecting installer and direct binary downloads.

Task queue commands include admission status for workflow tasks, activity
tasks, and query tasks. Use them to distinguish missing workers, saturated
worker slots, server-side active lease or dispatch-rate throttling, and
query-task overflow.

## Operator UI (Waterline) {#operator-ui-waterline}

Waterline is the Server's web page. It lists your workflows and shows every
step of a run. It is off by default. Turn it on when you start the Server:

```dotenv
DW_WATERLINE_ENABLED=true
```

Then open `/waterline/` at the Server's own address, for example
`https://server.example.com/waterline/`, and sign in with a `viewer`,
`operator` or `admin` token, or with `DW_AUTH_TOKEN`. While Waterline is off,
that address only answers `Invalid or missing authentication token.`

On your own machine without HTTPS, also set `DW_WATERLINE_COOKIE_SECURE=false`,
or some browsers drop the sign-in. Then open
`http://localhost:8080/waterline/`.

`DW_WATERLINE_PATH` moves the page to another absolute path. It is in English
only, loads nothing from other hosts and sends no telemetry.
[Monitoring](/docs/monitoring#built-in-waterline) covers sessions and proxies.

The separate `durableworkflow/waterline` service image is deprecated as of
3.52.1 and gets security fixes until 2027-06-30. Move from it with
[Moving to the Server's built-in Waterline](/docs/waterline-migration/).

## Deployment

Use the [self-hosting deployment guide](/docs/deployment) to choose a
supported topology before deploying production traffic. It separates local
development, single-node production, small clustered deployments, the Helm
chart for Kubernetes, and support-led topologies.

The self-serve small-cluster contract is deliberately narrow: 2-3 native
Server replicas behind a stateless load balancer, one shared external MySQL or
PostgreSQL database, one shared volume for external payload objects, and
independently scaled workers. Each replica runs the API and its maintenance,
so there is no Redis, queue worker or scheduler. Replace replicas one at a
time within a native minor line under the
[rolling-upgrade contract](/docs/rolling-upgrades), and stop every replica for
a release that needs `schema-upgrade`. SQLite clustering, active/active
multi-region, and provider-specific failover are outside that contract until
separately validated. The
[small-clustered deployments](/docs/deployment#small-clustered-deployments)
section has the full contract, and the Helm chart covers Kubernetes. Active/passive
multi-region material in the
[self-hosting guide](/docs/deployment#activepassive-multi-region) is
support-led evaluation guidance, not a proven self-serve contract; each
candidate region must still start from the documented single-region or
small-cluster shape.

For self-hosted server deployments, start from published images rather than
source-tree builds:

- Docker Hub: `%%artifact.serverDockerHubImage%%`
- GitHub Container Registry: `%%artifact.serverGhcrImage%%`
- Published-image Compose:
  [`docker-compose.published.yml`](%%artifact.serverComposeSourceUrl%%)
- Helm chart: `%%artifact.helmChartInstallIdentity%%`

Production deployments should pin a version tag or image digest, use
role-scoped credentials, let the native Server check its schema at startup
before serving traffic, and prove readiness with `/api/ready`, `/api/cluster/info`, and worker
registration. Do not shift production traffic based on `/api/health` alone.

## API Reference

For a complete endpoint-by-endpoint reference, including required headers,
roles, worker-protocol routes, external payload storage routes, and named error
reasons, see the [Server API Reference](/docs/polyglot/server-api-reference).

The server exposes three API surfaces:

### Control Plane

Start, describe, signal, query, update, cancel, and terminate workflows; manage namespaces, task queues, schedules, search attributes, and workers. Every control-plane request requires `X-Durable-Workflow-Control-Plane-Version: 2`. Requests without it are rejected with `missing_control_plane_version`.

Key endpoints:
- `POST /api/workflows` — Start a workflow
- `GET /api/workflows/{id}` — Describe a workflow
- `POST /api/workflows/{id}/signal/{name}` — Send a signal
- `POST /api/workflows/{id}/query/{name}` — Execute a query
- `POST /api/workflows/{id}/update/{name}` — Execute an update
- `POST /api/workflows/{id}/cancel` — close the run as cancelled immediately
- `POST /api/workflows/{id}/terminate` — Terminate immediately
- `GET /api/workflows/{id}/runs/{runId}/history` — List run history events
- `GET /api/workflows/{id}/runs/{runId}/history/export` — Export a replay bundle
- `GET /api/namespaces`, `POST /api/namespaces`, `GET|PUT /api/namespaces/{namespace}` — Namespace management
- `GET /api/workers`, `GET|DELETE /api/workers/{id}` — Worker fleet management
- `GET /api/task-queues`, `GET /api/task-queues/{taskQueue}` — Task queue backlog, pollers, leases, and admission visibility
- `GET|POST /api/schedules`, `GET|PUT|DELETE /api/schedules/{id}`, `POST /api/schedules/{id}/{pause|resume|trigger|backfill}` — Schedule management
- `GET|POST|DELETE /api/search-attributes` — Search attribute management
- `GET|POST|PUT|DELETE /api/service-endpoints...` — Admin-only service catalog endpoints, nested services, operation bindings, and durable service-call snapshots
- `POST /api/system/repair/pass`, `POST /api/system/activity-timeouts/pass`, `POST /api/system/retention/pass` — Operator passes

Workflow control-plane responses, including run-history listing responses,
include the nested `control_plane` contract metadata that identifies the
operation and response contract version. History export is intentionally not
wrapped in that envelope; it returns the replay bundle unchanged so the bundle
integrity checksum and optional signature cover the exact artifact received by
the client.

Validation failures return HTTP 422 with `reason: validation_failed` plus
`errors` and `validation_errors`. Workflow operation routes also project that
reason and validation detail into `control_plane.reason` and
`control_plane.validation_errors`. Current run-targeted command routes project
the URL `run_id` in the response and `control_plane.run_id`, so clients can
distinguish instance-level commands from explicit selected-run commands.

Task queue visibility is the operator surface for deciding whether a queue is
falling behind because durable backlog is growing, workers have no available
slots, or the server is enforcing admission limits. `GET /api/task-queues`
returns one summary entry per queue; `GET /api/task-queues/{taskQueue}`
expands one queue with `pollers` and `current_leases`. Both routes expose
`stats.approximate_backlog_count`, `stats.approximate_backlog_age_seconds`,
and the per-kind `stats.workflow_tasks.*` / `stats.activity_tasks.*` readiness
and lease counters. The detailed route also includes the `admission` object so
automation can separate worker-capacity pressure from server-side queue or
query-task throttling. Fleet-level durable inflow versus dispatch rates live on
the operator-metrics surfaces (`operator_metrics.backlog.tasks_added_last_minute`
and `operator_metrics.backlog.tasks_dispatched_last_minute`). The task-queue
routes also expose `stats.tasks_added_last_minute` and
`stats.tasks_dispatched_last_minute` for the same comparison within one queue.

### Worker Protocol

Workers register, poll for tasks, heartbeat, and complete tasks. Requires `X-Durable-Workflow-Protocol-Version: 1.0`.

Key endpoints:
- `POST /api/worker/register` — Register a worker
- `POST /api/worker/workflow-tasks/poll` — Long-poll for workflow tasks
- `POST /api/worker/workflow-tasks/{id}/complete` — Complete workflow task
- `POST /api/worker/query-tasks/poll` — Long-poll for server-routed workflow query tasks
- `POST /api/worker/query-tasks/{id}/complete` — Complete workflow query task
- `POST /api/worker/query-tasks/{id}/fail` — Fail or reject workflow query task
- `POST /api/worker/activity-tasks/poll` — Long-poll for activity tasks
- `POST /api/worker/activity-tasks/{id}/complete` — Complete activity task

See the [Worker Protocol](/docs/polyglot/worker-protocol) reference for details.

### Discovery (unversioned)

The only endpoints that do **not** require `X-Durable-Workflow-Control-Plane-Version` are discovery and health probes:

- `GET /api/health` — Database liveness check (no auth required)
- `GET /api/ready` — Readiness gate (no auth required)
- `GET /api/cluster/info` — Server capabilities, protocol versions, and the sole Avro payload codec. Clients should hit this first to discover which control-plane and worker-protocol versions the server supports.

## Troubleshooting

### Workers not receiving tasks

**Check:**
1. Workers registered? `curl http://localhost:8080/api/workers -H "Authorization: Bearer $TOKEN" -H "X-Durable-Workflow-Control-Plane-Version: 2" -H "X-Namespace: default"`
2. Workers polling correct task queue?
3. Workflow started with matching task queue?

### Long-poll connections timing out immediately

**Check:**
1. Load balancer timeout set higher than long-poll timeout (default: 60s)?

### Database connection errors

**Check:**
1. Database host and port correct?
2. Credentials valid?
3. Database exists?
4. Does the Server log `native_child_checkpoint_trigger_privilege_required`? Then
   MySQL needs [one more setting](#published-image-mysql).
5. Does the Server log a schema refusal at startup? It refuses a PHP or unknown
   database until the [native takeover](%%artifact.serverTakeoverRunbookUrl%%)
   has run.

### Auth failures

**Check:**
1. `DW_AUTH_DRIVER` matches client auth method?
2. Token matches between server and client?
3. Auth header present? `Authorization: Bearer $TOKEN`

## Learn More

- [Worker Protocol Reference](/docs/polyglot/worker-protocol) — Full API contract for workers
- [Move a Laravel app to service mode](/docs/laravel-adoption/) — Move an embedded or v1 Laravel application to the server
- [Python SDK](/docs/polyglot/python) — Build Python workers
- [CLI](/docs/polyglot/cli) — Command-line interface
- [Server Repository](https://github.com/durable-workflow/server) — Source code, issues, releases
