---
sidebar_position: 4
title: CLI Command Reference
description: Reference for Durable Workflow CLI commands, stable output modes, common options, and failure behavior.
tags:
  - CLI
  - reference
  - control-plane
  - automation
keywords:
  - dw command reference
  - CLI output
  - bridge webhook
  - workflow command
---

# CLI Command Reference

This page documents the v2 `dw` command surface as an operator and automation
contract. Use the [CLI guide](/docs/polyglot/cli) for installation and
profile setup; use this page when wiring scripts, CI jobs, runbooks, or AI
agents to exact command shapes.

All server-backed commands target the standalone server control-plane protocol
version `2`. The CLI validates the server-published protocol manifests before
trusting canonical request and response fields.

## Global Options

Server-backed commands accept these options unless noted otherwise.

| Option | Meaning |
| --- | --- |
| `--server`, `-s` | Server base URL. Overrides profiles and environment variables for this invocation. |
| `--namespace` | Target namespace. Overrides the profile namespace. |
| `--token` | Bearer token for this invocation. Prefer profiles with `--token-env` for stored automation. |
| `--env` | Named CLI environment profile. Unknown profile names fail instead of falling back. |
| `--output=table\|json\|jsonl` | Output contract. `table` is human-readable, `json` is one JSON document, and `jsonl` is one JSON object per line for list commands. |
| `--json` | Command-local alias for JSON output on commands that expose it. |

Commands that accept caller payloads use one shared input contract:

| Option | Meaning |
| --- | --- |
| `--input`, `-i` | Inline input document. |
| `--input-file` | Read input from a file, or `-` for stdin. Mutually exclusive with `--input`. |
| `--input-encoding=json\|raw\|base64` | Decode input as JSON, pass raw text as one argument, or decode base64 as one argument. Defaults to `json`. |

For workflow starts, signals, queries, updates and schedules, JSON input is the
list of the arguments. From CLI 2.40.0, an object without brackets is one
argument. For an activity completion, it is the result. Raw and base64 input
become one argument. The Server [changes some values in JSON input](./server-api-reference.md#json-input).

## Connection And Diagnostics

| Command | Purpose | Important options |
| --- | --- | --- |
| `dw --version` | Print CLI build identity. When `DW_ENV` or `DURABLE_WORKFLOW_SERVER_URL` selects a target, also performs a short compatibility probe. | `-V`, `--version` |
| `dw server:health` | Check server health and auth reachability. | global options, `--json` |
| `dw server:info` | Show server version, the role-topology manifest, protocol manifests, request contract, worker protocol, worker-fleet facts, and compatibility metadata. | global options, `--json` |
| `dw doctor` | Explain the resolved profile/server/token/TLS state, remote compatibility warnings, and next steps. | global options, `--json` |
| `dw debug workflow <workflow-id>` | Capture stuck-run diagnostics for one workflow: state, pending tasks, queue facts, failures, and compatibility metadata. | `--run-id`, global options, `--json` |
| `dw server:start-dev` | Run a local development Server built into `dw`, with bundled SQLite. Needs no PHP, Docker or separate Server installation. | `--port` (default `8080`; `0` picks a free port), `--host` (loopback only, default `127.0.0.1`), `--data-dir`, `--token-file`, `--token`, `--db=sqlite` |
| `dw scaffold worker`, `dw scaffold client` | Write a bash or Python [script that needs no SDK](#scaffold). | `--lang=bash\|python`, `--kind=activity\|workflow`, `--type`, `--queue`, `--out`, `--force` |
| `dw watch workflow <workflow-id>` | Poll a workflow until terminal or until a configured polling limit. | `--run-id`, `--interval`, `--max-polls`, global options |
| `dw upgrade` | Replace the running standalone `dw` binary with a newer (or pinned) release. Refuses to rewrite Composer vendor and Homebrew cellar installs. | `--tag`, `--dry-run`, `--force`, `--output=table\|json` |

Use `server:info` when validating contract shape, `doctor` when explaining why
a CLI cannot talk to a server, and `debug workflow` when support needs one
machine-readable run capture.

### Local Development Server

`dw server:start-dev` runs a Durable Workflow Server and a bundled SQLite
database that are compiled into `dw`. Start it from any directory; PHP, Docker,
Redis, a separate Server installation and runtime downloads are not needed. It
creates its schema and the `default` namespace, and runs its own timers and
maintenance. Your SDK workers still run workflow and activity code separately.
Use it for local development only; for anything shared, run a published Server.

```bash
dw server:start-dev
dw server:start-dev --port=9000 --data-dir=./workflow-data
```

| Option | Default | Behavior |
| --- | --- | --- |
| `--host` | `127.0.0.1` | Bind address. Only `127.0.0.1`, `::1` and `localhost` are accepted. |
| `--port`, `-p` | `8080` | Listen port. `--port=0` picks a free port. |
| `--data-dir` | `dev-server` beside the CLI config file | Directory that holds the SQLite database and payload storage. |
| `--token-file` | none | Read a custom bearer token from a private file, or from piped stdin with `--token-file=-`. |
| `--token` | `dev-token` | Custom bearer token on the command line. Other local users can read it in the process list, so prefer `--token-file`. |
| `--db` | `sqlite` | Bundled database driver. `sqlite` is the only value. |

On startup the command prints the address it is listening on, for example
`Durable Workflow development Server listening on http://127.0.0.1:8080`, and
the data directory. With `--port=0`, that line shows the port it picked. With
the default token, it also prints a ready-to-run `dw env:set` command for that
address. Connect from another terminal:

```bash
dw env:set local --server=http://127.0.0.1:8080 --token=dev-token --make-default
dw doctor
```

Data persists between runs. With the default profile location the data
directory is `~/.config/dw/dev-server`; it follows `XDG_CONFIG_HOME` and
`DW_CONFIG_HOME` like the profile file. Only one development Server can use a
data directory at a time. A data directory from an older `dw` is upgraded in
place on first start, and one written by a newer `dw` is refused. Ctrl+C or
SIGTERM stops the Server and keeps the data.

Authentication is always on. The default token is `dev-token`. A custom token
from `--token` or `--token-file` is never printed, and errors name the token
file but not its contents. Create the token file with owner-only permissions:

```bash
(umask 077; printf '%s\n' "$DEV_TOKEN" > ./dev.token)
dw server:start-dev --port=0 --token-file=./dev.token
printf '%s\n' "$DEV_TOKEN" | dw server:start-dev --token-file=-
```

The token file holds the token alone on one line, as UTF-8 text; one trailing
line ending is ignored. Write the stdin form as `--token-file=-`, because
`--token-file -` is read as a missing value.

The command refuses to start, with exit code 2, when:

- `--host` is not a loopback address, or `--db` is not `sqlite`;
- `--token` and `--token-file` are both given, or the token is empty;
- `--token-file=-` is used while stdin is a terminal, which would echo the token;
- the token file is not a regular file, or, on Unix, is owned by another user
  or has any group or world permission bit (use `chmod 600`);
- the token file is not valid UTF-8, starts with a byte order mark, is larger
  than 4096 bytes, or holds more than one line or surrounding spaces.

Token problems are refused before any data directory or database is created.
It also refuses a data directory that another development Server is using, or
one that is shared, linked or replaced. The
[CLI 2.15.0 release notes](https://github.com/durable-workflow/cli/releases/tag/2.15.0)
list every token-file rule.

`dw` releases before 2.9.0 have a different `server:start-dev`: it runs
`php artisan serve` in an existing, configured Laravel project and needs PHP on
`PATH`. Upgrade `dw` with the [CLI guide](/docs/polyglot/cli) to use the
development Server described here.

For a standalone Durable Workflow Server using published images, follow the
[service quickstart](/docs/quickstart).

### Server Info And Role Topology

`dw server:info` is the CLI surface for `GET /api/cluster/info`. In table mode
it includes a `Topology:` section that summarizes the role-topology contract
the server published for the responding node:

- `Supported Shapes` and `Current Shape` identify which deployment shapes are
  legal and which one this node is serving right now.
- `Current Process Class` and `Current Roles` name the process class and role
  bundle on the responding node.
- `Matching Role`, `Matching Partitions`, and `Matching Backpressure` expose
  the matching-role shape, wake ownership, task-dispatch mode, and partition
  primitives that determine how ready work is claimed.
- `Matching Discovery Limits` summarizes the frozen numeric matching-role
  contract — `poll_batch_cap`, `availability_ceiling_seconds`,
  `wake_signal_ttl_seconds`, `workflow_task_lease_seconds`, and
  `activity_task_lease_seconds` — so operators can verify the deployment
  matches the documented matching-role contract without grepping the package
  source.
- `Current Write Boundaries` lists the durable write surfaces currently owned
  by the roles on this node.
- `Scaling Boundaries` and `Failure Domains` tell operators what load driver
  or first failure signal to expect for each role.

Use `--output=json` when scripts need the raw manifest. `topology.schema` and
`topology.version` pin the manifest contract revision so scripts can detect
shape drift; `topology.execution_mode` reports the dispatch mode the
responding node serves. The stable machine fields live under `topology`,
including `supported_shapes`, `current_shape`, `current_process_class`,
`current_roles`, `matching_role`, `role_catalog`, `authority_boundaries`,
`authority_surfaces`, `supported_topologies`, `scaling_boundaries`, and
`failure_domains`. The `topology.matching_role` block also publishes
`partition_primitives` and `backpressure_model` so scripts can check which
routing axes the responding node uses for ready-task discovery without
parsing prose. `topology.matching_role.discovery_limits` exposes the frozen
numeric matching-role contract — `poll_batch_cap`,
`availability_ceiling_seconds`, `wake_signal_ttl_seconds`,
`workflow_task_lease_seconds`, and `activity_task_lease_seconds` — so scripts
can pin the workflow package's matching-role numbers without scraping a
human-readable section.

```bash
dw server:info --output=json \
  | jq '.topology | {current_shape, current_process_class, current_roles, matching_role, scaling_boundaries, failure_domains}'
```

For the meaning of those fields, see
[Server Role Topology](/docs/polyglot/server-role-topology).

### Server Info And Coordination Health

`dw server:info` also publishes the server's all-namespaces rollout-safety
verdict so operators can read coordination health without standing up a
separate health surface. In table mode the CLI renders a
`Coordination Health:` section under `Topology:`. In `--output=json` the same
data lives under `coordination_health`, with these stable machine fields:

- `coordination_health.schema` and `coordination_health.version` pin the
  manifest contract revision.
- `coordination_health.namespace_scope` reports whether the verdict covers
  one namespace or the whole fleet.
- `coordination_health.status` and `coordination_health.http_status` report
  the top-level verdict and HTTP gate the server applies to readiness.
- `coordination_health.generated_at` records when the snapshot was taken.
- `coordination_health.categories` summarizes per-category counts (such as
  `correctness`, `safety`, `routing`).
- `coordination_health.warning_checks` and `coordination_health.error_checks`
  list the check names that pushed the verdict to warning or error so
  scripts can branch on the failing surfaces.
- `coordination_health.checks[]` is the per-check detail array, where each
  entry pins `name`, `status`, `category`, and `message` automation can use
  to explain a degraded verdict. The frozen check inventory always includes
  `worker_compatibility`, `task_transport`, `routing_health`,
  `durable_resume_paths`, the projection/scheduler checks, and `activity_path`.
  `activity_path` is the activity-side counterpart of `task_transport`: it
  surfaces activity executions whose schedule-to-start, start-to-close,
  schedule-to-close, or heartbeat deadline has passed without enforcement, plus
  the sustained activity retry backlog. Renaming `activity_path` is a
  protocol-level change.

```bash
dw server:info --output=json \
  | jq '.coordination_health | {status, http_status, namespace_scope, warning_checks, error_checks}'
```

For the underlying readiness contract behind these fields, see the
[Server API Reference](/docs/polyglot/server-api-reference).

### Self-Upgrade

`dw upgrade` downloads the matching platform asset from the
`durable-workflow/cli` GitHub release, verifies it against the release's
`SHA256SUMS`, and replaces the running binary only on a successful checksum
match. Use `--tag` to pin to a specific release tag, `--dry-run` to resolve
the target release and print the asset URLs without downloading, and `--force`
to re-download and replace even when the current and target versions match.

The command refuses to rewrite installations managed by another tool. JSON
output uses a stable `status` field so automation can branch without parsing
prose:

| `status` | Meaning |
| --- | --- |
| `upgraded` | Binary replaced with `target_version`. |
| `noop` | `current_version` already matches `target_version`; `--force` bypasses this. |
| `dry-run` | `--dry-run` resolved `target_version`, `asset_url`, and `checksum_url` without downloading. |
| `refused` | Install kind is not a standalone release binary (Composer vendor or Homebrew cellar), or the platform has no published asset. |
| `permission-denied` | The install directory is not writable; the payload includes a `hint` with the recommended next step. |
| `error` | Release catalog fetch, checksum mismatch, or filesystem error. |

For refusals, the JSON payload's `installation.kind` identifies the managing
tool (`composer-vendor`, `homebrew`, `binary`, or `unknown`) and `reason` names
the right owner to use instead. Only a 2.x PHAR, running its own 2.x code,
reports `phar`. For public, source-free automation, reinstall
a pinned release through `https://durable-workflow.com/install.sh`; for
tap-managed Homebrew installs, use `brew upgrade durable-workflow/tap/dw`.

## Environment Profiles

Profiles live under `~/.config/dw/config.json`, or
`$XDG_CONFIG_HOME/dw/config.json` when set. Set `DW_CONFIG_HOME` to isolate a
test or CI profile directory.

| Command | Purpose | Important options |
| --- | --- | --- |
| `dw env:set <name>` | Create or update a named profile. | `--server`, `--namespace`, `--token-env`, `--token`, `--tls-verify=true\|false`, `--profile-output=table\|json\|jsonl`, `--make-default`, `--json` |
| `dw env:list` | List profiles with literal tokens redacted by default. | `--show-token`, `--json`, `--output=jsonl` |
| `dw env:show [name]` | Show one profile, defaulting to the current profile. | `--show-token`, `--json` |
| `dw env:use <name>` | Set the default profile. Unknown names fail. | `--json` |
| `dw env:delete <name>` | Delete a profile. | `--json` |

Prefer `--token-env=NAME` for production profiles so secrets stay in the
runtime environment and not in the profile file.

## Workflow Commands

| Command | Purpose | Important options |
| --- | --- | --- |
| `dw workflow:start` | Start a workflow through the control plane. | `--type`, `--workflow-id`, `--business-key`, `--task-queue`, `--duplicate-policy`, `--memo`, `--search-attr key=value`, `--execution-timeout`, `--run-timeout`, `--wait`, input options, `--json` |
| `dw workflow:list` | List workflow instances. | `--type`, `--status`, `--query`, `--limit`, global output options |
| `dw workflow:describe <workflow-id>` | Describe the current or selected run. | `--run-id`, `--follow`, `--json` |
| `dw workflow:list-runs <workflow-id>` | List runs for a workflow instance. | `--json` |
| `dw workflow:show-run <workflow-id> <run-id>` | Show one run. | `--follow`, `--json` |
| `dw workflow:history <workflow-id> <run-id>` | Read run history events. | `--follow`, `--page-size`, `--json` |
| `dw workflow:history-export <workflow-id> <run-id>` | Export the run-history bundle. External payloads stay references. | `--output-file`, global options |
| `dw workflow:history-archive <workflow-id> <run-id> <directory>` | Write a self-contained verified archive of a closed run, including every external payload's bytes (native Server). | `--hold-ttl`, `--json`, global options |
| `dw workflow:history-archive-check <directory>` | Verify a history archive from its files alone. | `--json` |
| `dw workflow:signal <workflow-id> <signal-name>` | Send a signal. | `--request-id`, `--run-id`, input options, `--json` |
| `dw workflow:query <workflow-id> <query-name>` | Execute a read-only workflow query. | `--run-id`, input options, `--json` |
| `dw workflow:update <workflow-id> <update-name>` | Submit or execute a workflow update. | `--wait=accepted\|completed`, `--request-id`, `--run-id`, input options, `--json` |
| `dw workflow:update-outcome <workflow-id> <update-id>` | Read a retained update outcome without submitting it again. | `--wait=accepted\|completed`, `--wait-timeout`, `--json` |
| `dw workflow:cancel [workflow-id]` | Close one workflow or a selected batch as cancelled; no workflow-code cleanup runs. | `--reason`, `--run-id`, `--all-matching`, `--type`, `--status`, `--limit`, `--yes`, `--json` |
| `dw workflow:terminate <workflow-id>` | Force terminate a workflow. | `--reason`, `--run-id`, `--json` |
| `dw workflow:repair <workflow-id>` | Ask the server to repair a stuck or retryable run. | `--json` |
| `dw workflow:redrive <workflow-id> <run-id>` | Redrive a failed run in a new run that reuses its completed steps. See [Redrive a failed run](../failures-and-recovery.md#redrive). | `--request-id`, `--json` |
| `dw workflow:archive <workflow-id>` | Archive a closed run. | `--reason`, `--json` |

Examples:

```bash
dw workflow:start \
  --type=App\\Workflows\\ProcessOrder \
  --workflow-id=order-123 \
  --task-queue=payments \
  --input='["order-123"]' \
  --json

dw workflow:update order-123 approve --wait=completed --input='["manager"]'
dw workflow:cancel --all-matching='WorkflowType = "ImportJob"' --limit=25 --yes
```

`workflow:start`, `workflow:signal`, `workflow:query`, and `workflow:update`
validate canonical request fields against the server-published request
contract. Non-canonical legacy aliases are rejected before the request is sent.

### Retry a signal or update {#retry-a-signal-or-update}

`workflow:signal` and `workflow:update` send a command key as the body
`request_id`: the `--request-id` value, or one `cli-signal-…` or `cli-update-…`
key generated per invocation. The CLI sends each command once and never resends
it. After a lost response, the key it used is printed and is in the JSON error
envelope's `request_id`. Repeat the same command with the same
`--request-id`, name, input and `--run-id`:

```bash
dw workflow:signal order-123 approve --input='["Grace"]' --request-id=approve-order-123
```

On native Server 3.9.2 and later, the retry returns the original receipt
(`Retained: yes`) and records nothing. With CLI 2.11.0 and later:

- The same key with a different name, input or run target exits `9`
  (`request_id_conflict`).
- A key that matches an ambiguous legacy identity exits `10`
  (`request_id_ambiguous`).
- A legacy receipt prints `Intent Verified: no (legacy receipt; ...)`. It is the
  original admission, not proof that the retry's input matches it.

Neither refusal records anything; do not repeat it unchanged. CLI 2.10.0 and
earlier exit `2` for both refusals. Keys are 1 to 255 Unicode characters and
are compared exactly. See
[signal and update command keys](./server-api-reference.md#command-keys) for
the Server contract.

### Read an update outcome {#read-update-outcome}

CLI 2.8 and later can read an accepted update by its `update_id` on a Server
that advertises `capabilities.update_outcome_reads` (native 3.6.0 or later).
Use the ID from the accepted receipt:

```bash
dw workflow:update-outcome order-123 "$UPDATE_ID"
dw workflow:update-outcome order-123 "$UPDATE_ID" --wait=completed --wait-timeout=30
```

The default `--wait=accepted` answers immediately. An accepted update that has
not finished stays pending, including when a completion wait expires. A
completed update can have a null result. `--json` returns the checked receipt,
so use its `update_status` to distinguish these cases. Each invocation makes
one outcome read and never resubmits the update.

`--wait-timeout` requires `--wait=completed` and an integer of at least one
second. A failed update exits 2. An unknown or pruned update ID exits 5, which
does not prove the update was never admitted. A Server without the capability,
including PHP Server 2.x, exits 8 before an outcome request is sent.

### History archives {#history-archives}

`dw workflow:history-archive` (dw 2.13.0 or later, native Server 3.0.3 or
later, admin credential) writes one closed run to a directory. It uses the
Server's history export, external payload fetch and backup hold routes. The
directory holds the Server's history export, the exact bytes of every external
payload the export references, a `manifest.json` with each object's codec,
length and SHA-256, and a `receipt.json`.

The copy works like this:

1. dw acquires the Server's external payload backup hold, so no payload is
   reclaimed during the copy.
2. dw fetches each object once and checks its length and digest.
3. dw verifies the whole directory from disk.
4. dw confirms that the hold never lapsed.
5. Only then does dw write the receipt.

The hold is released on every path. That includes Ctrl-C (exit 130) and, on
Unix, SIGTERM (exit 143). No receipt is written after a signal.

`--hold-ttl` sets the hold lease in seconds: 900 by default, from 60 to 3600.
Each object must arrive within half the lease, so raise it for large objects.

The command reports one of three outcomes:

| Outcome | Exit | Meaning |
| --- | --- | --- |
| `verified` | 0 | The archive is complete. |
| `incomplete` | 1 | No receipt was written. Run the same command again to resume. |
| `refused` | 2 | Nothing was copied. The run is open, pruned or redacted, its history has a sequence gap, or it holds a reference the runtime transport cannot fetch. |

Other backups use the same hold, so a copy is refused with HTTP 409 (exit 2)
while one holds it; retry later. A non-admin token gets HTTP 403 (exit 4), and
nothing is copied. A Server without the backup hold route, or an invalid
`--hold-ttl`, exits 1. Other connection, authentication and Server errors keep
their usual exit codes.

`dw workflow:history-archive-check <directory>` needs no Server. It reads every
file back and reports `verified`, `incomplete` with a coded finding for each
failed check, or `refused`.

Native Server 3.30.0 adds only an offline verifier,
`durable-workflow-server history-archive verify <directory>`, which
`dw workflow:history-archive` does not need. The verifier reads only the
directory, prints the JSON report and exits 0 only when the outcome is
`verified`.

An archive covers the selected run only. It is not a database backup. It is
written unencrypted, and its lifetime is application-owned. The format, scope
and finding codes are in the Server's
[history archive guide](https://github.com/durable-workflow/server/blob/main/docs/history-archives.md).

## Service Call Inspection

Use `dw service-call:describe <endpoint> <service> <operation> <call-id>`
to inspect one durable Nexus call in the endpoint's namespace. For example,
`dw service-call:describe billing invoices create call-42 --namespace=shared --json`
returns the complete Server response.

The response preserves the original caller and linked target, call deadline,
status, outcome, attempt records, typed failure and retained payload references.
Successful results remain lossless Avro `result_envelope` values. An accepted
or started call is still pending, rather than a successful completed result.

The command requests a single GET. It does not request a retry, cancellation
or external-object download. The Server can reconcile a call with its linked
workflow's terminal outcome while serving the read. Namespace authorization and
the endpoint, service, operation and call selectors all apply.

## Bridge Adapter Commands

Bridge commands are bounded ingress and handoff tools for integration events.
They call the server bridge-adapter surface and return the
`durable-workflow.v2.bridge-adapter-outcome.contract` shape in JSON mode.
They do not execute workflow code or own workflow state transitions.

| Command | Purpose | Important options |
| --- | --- | --- |
| `dw bridge:webhook <adapter>` | Send one webhook bridge event that starts, signals, or updates a workflow through the control plane. | `--action=start_workflow\|signal_workflow\|update_workflow`, `--idempotency-key`, `--target`, input options, `--correlation`, `--json` |

Examples:

```bash
dw bridge:webhook stripe \
  --action=start_workflow \
  --idempotency-key=stripe-event-1001 \
  --target='{"workflow_type":"orders.fulfillment","task_queue":"external-workflows","business_key":"order-1001"}' \
  --input='{"order_id":"order-1001"}' \
  --json

dw bridge:webhook pagerduty \
  --action=signal_workflow \
  --idempotency-key=pd-event-3003 \
  --target='{"workflow_id":"wf-remediation-42","signal_name":"incident_escalated"}' \
  --input='{"severity":"critical"}'
```

Use the bridge outcome fields instead of inferring behavior from HTTP status
alone. `outcome`, `reason`, `control_plane_outcome`, `idempotency_key`, and
the redacted `target` summary are the automation contract for duplicates,
routing misses, malformed payloads, and accepted handoffs.

## Schedule Commands

| Command | Purpose | Important options |
| --- | --- | --- |
| `dw schedule:create` | Create a schedule. | `--schedule-id`, `--workflow-type`, `--cron`, `--interval`, `--task-queue`, `--timezone`, `--execution-timeout`, `--run-timeout`, `--overlap-policy`, `--jitter`, `--max-runs`, `--paused`, `--note`, input options, `--json` |
| `dw schedule:list` | List schedules. | `--status`, `--type`, `--query`, `--limit`, `--next-page-token`, `--json` |
| `dw schedule:describe <schedule-id>` | Describe one schedule. | `--json` |
| `dw schedule:update <schedule-id>` | Update schedule spec or workflow input. | schedule create options, input options, `--json` |
| `dw schedule:pause <schedule-id>` | Pause a schedule. | `--note`, `--json` |
| `dw schedule:resume <schedule-id>` | Resume a schedule. | `--note`, `--json` |
| `dw schedule:trigger <schedule-id>` | Trigger a schedule immediately. | `--overlap-policy`, `--json` |
| `dw schedule:backfill <schedule-id>` | Backfill a time window. | `--start-time`, `--end-time`, `--overlap-policy`, `--json` |
| `dw schedule:delete <schedule-id>` | Delete a schedule. | `--json` |

Use either `--cron` or `--interval` when creating interval-based schedules.
Use `--paused` for deploy-time registration that should not start work yet.

### Filter and page schedules {#schedule-list-filters}

`dw schedule:list` returns one filtered page in the resolved namespace. Omitting `--namespace` selects the resolved default namespace, not every namespace. Status, workflow type and visibility predicates combine with `AND`. The [normal published CLI and PHP Server qualification](https://github.com/durable-workflow/durable-workflow.github.io/issues/402#issuecomment-6370122227) verifies these options.

| CLI option | Server query parameter | Meaning |
| --- | --- | --- |
| `--status` | `status` | `active` or `paused`. |
| `--type` | `workflow_type` | Exact workflow type. |
| `--query` | `query` | Schedule visibility expression. |
| `--limit` | `page_size` | Page size from 1 to 200, default 50. |
| `--next-page-token` | `next_page_token` | Opaque continuation from the previous response. |

For an existing `production` namespace with a registered keyword attribute `Region`, list paused `orders.rollup` schedules in region `eu` on task queue `orders`:

```bash
dw schedule:list --namespace=production --status=paused --type=orders.rollup \
  --query='Region = "eu" AND TaskQueue = "orders"' --limit=25 --json
```

Read `next_page_token` from the JSON response and set `NEXT_PAGE_TOKEN` to that value. Repeat the same namespace and filters for the next page:

```bash
dw schedule:list --namespace=production --status=paused --type=orders.rollup \
  --query='Region = "eu" AND TaskQueue = "orders"' --limit=25 --json \
  --next-page-token="$NEXT_PAGE_TOKEN"
```

Tokens belong to the namespace and filter selection. Start again without a token after changing filters or receiving a stale-cursor refusal. Each call reads a live page, not a frozen snapshot. See [schedule-list API constraints and refusal reasons](/docs/polyglot/server-api-reference#schedule-list-filters) for the supported query grammar and response fields.

## Worker And Task Queue Commands

| Command | Purpose | Important options |
| --- | --- | --- |
| `dw worker:register [worker-id]` | Register a worker with capacity and compatibility metadata, and print its [registration token](#worker-registration-token). | `--task-queue`, `--runtime`, `--sdk-version`, `--build-id`, `--workflow-type`, `--activity-type`, `--max-workflow-tasks`, `--max-activity-tasks`, `--capability`, `--json` |
| `dw worker:list` | List workers. | `--task-queue`, `--status`, global output options |
| `dw worker:describe <worker-id>` | Describe one worker. | `--json` |
| `dw worker:heartbeat <worker-id>` | Report a registered worker alive so it does not go stale, once or every `--interval` seconds until interrupted. | `--interval`, `--registration-token`, `--json` |
| `dw worker:deregister <worker-id>` | Deregister one worker. | `--json` |
| `dw task-queue:list` | List active task queues and admission status. | global output options |
| `dw task-queue:describe <queue>` | Describe worker capacity, leases, dispatch budgets, and pending query-task capacity. | `--json` |
| `dw task-queue:build-ids <queue>` | Inspect per-build-id cohort state and rollout status for one queue. | `--json` |
| `dw task-queue:drain <queue>` | Mark a build-id cohort as draining so it stops claiming new tasks. | `--build-id <value>`, `--unversioned`, `--json` |
| `dw task-queue:resume <queue>` | Clear a previous drain so the cohort can claim new tasks again. | `--build-id <value>`, `--unversioned`, `--json` |
| `dw task-queue:retirement <queue>` | Show what still blocks retiring one build cohort or the whole queue, with counts, samples and recovery steps. Read-only. | `--build-id <value>`, `--unversioned`, `--json` |
| `dw task-queue:retire <queue>` | Retire one build cohort or the whole queue only when nothing depends on it; a refusal changes nothing. | `--build-id <value>`, `--unversioned`, `--expected-revision <revision>`, `--json` |
| `dw task-queue:pause-activities <queue>` | Hold new activity dispatch on one task queue until it is resumed. | `--reason <text>`, `--json` |
| `dw task-queue:resume-activities <queue>` | Resume activity dispatch on a paused task queue. | `--json` |
| `dw task-queue:activity-dispatch <queue>` | Show whether activity dispatch is paused, and who paused or resumed it, when and why. | `--json` |

The task queue commands are the preferred operator view for throttling,
capacity, and no-worker diagnoses. See
[Task Queue Admission](/docs/polyglot/task-queue-admission) for the
server-side policy behind those fields and
[Worker Build-Id Rollout](/docs/polyglot/worker-build-id-rollout) for the
full unversioned-to-versioned cutover, canary, drain, and rollback lifecycle.

`dw task-queue:drain` and `dw task-queue:resume` both require either
`--build-id <value>` to target a specific build cohort or `--unversioned` to
target the cohort of workers registered without a `build_id`. Combining the
two fails fast with an invalid-option error. Both commands are idempotent:
repeated drains do not shift the recorded `drained_at` timestamp, and
resuming an already-active cohort is a no-op.

`dw task-queue:retirement` and `dw task-queue:retire` (CLI 2.12.0 and later)
inspect and retire one build cohort (`--build-id <value>` or `--unversioned`)
or, with neither option, every cohort on the queue:

```bash
dw task-queue:retirement orders --build-id build-2026.04.20-a3f
dw task-queue:retire orders --build-id build-2026.04.20-a3f --expected-revision=sha256:...
```

The inspection is read-only. When the target is retirable, it prints the
matching `dw task-queue:retire` command bound to the inspected inventory
revision. The Server repeats the check when it retires. A refused retire is
HTTP 409 and changes nothing: `dw` prints each blocker with its recovery step
and exits with code `2`. Both commands need a Server that advertises
`capabilities.worker_build_retirement` (native Server 3.14.0 or later); on any
other Server, `dw` exits with code `8` before sending the request. See
[Retire A Build Or Queue](/docs/polyglot/worker-build-id-rollout#retire-a-build-or-queue)
for the full journey.

`dw task-queue:pause-activities`, `dw task-queue:resume-activities` and
`dw task-queue:activity-dispatch` (CLI 2.7.0 and later) pause, resume and show
activity dispatch on one task queue of the selected namespace, for example
during a downstream outage:

```bash
dw task-queue:pause-activities orders --reason='payments vendor outage'
dw task-queue:activity-dispatch orders
dw task-queue:resume-activities orders
```

While a queue is paused, no activity task on it is leased. Ready tasks stay
ready and keep their attempt count, activities already running finish, and
activity deadlines keep running, so a schedule-to-start or schedule-to-close
timeout still fires. Workflow tasks, signals, queries and updates are
delivered as before. `--reason` takes up to 1000 characters. Pause and resume
are idempotent: `--json` returns the Server's `outcome` (`paused`,
`already_paused`, `resumed` or `not_paused`) with the `activity_dispatch`
state. A pause is not a build-id drain: to stop one build's workers, use
`dw task-queue:drain`.

The three commands need a Server that advertises
`capabilities.task_queue_activity_dispatch_pause` (native Server 3.8.0 or
later). On any other Server, including published PHP Server 2.x, `dw` exits
with code `8` before sending the request. `dw task-queue:describe` and
`dw task-queue:list` show the activity dispatch state when the Server reports
it.

## Workers And Clients Without An SDK {#scaffold}

`dw scaffold` writes a small worker or client for a place where an SDK doesn't
fit, such as a cron job, a CI step or a minimal container. It needs `dw` 2.39.0
or later:

```bash
# A worker for the activity type greet
dw scaffold worker --kind=activity --type=greet --queue=demo

# A worker for the workflow type greeting, which runs greet and returns its result
dw scaffold worker --kind=workflow --type=greeting --queue=demo

# A script that starts greeting, reads its result, and sends signals, updates and messages
dw scaffold client --type=greeting --queue=demo
```

Start both workers, then run the workflow:

```bash
dw server:start-dev            # in its own terminal
./greet-activity-worker.sh     # in its own terminal
./greeting-workflow-worker.sh  # in its own terminal

./client.sh start hello-1 '["Ada"]'
./client.sh result hello-1     # "Hello, Ada!"
```

| Option | Meaning |
| --- | --- |
| `--lang` | `bash` (default) or `python`. Python file names use underscores, such as `greet_activity_worker.py`. |
| `--kind` | What a worker runs: `activity` or `workflow`. |
| `--type` | The activity or workflow type. A client starts this workflow type, `greeting` by default. |
| `--queue` | The task queue, `default` by default. |
| `--out` | The directory to write to, the current one by default. |
| `--force` | Replace files you changed. Without it, `dw` leaves them alone and exits with code 2. |

Each script reads `avro_json.sh` or `avro_json.py`, which is written beside it,
so copy the two together. Workers in both languages can serve one workflow.

**Requirements.** Bash scripts need curl and jq 1.7 or later. Python scripts
need Python 3.9 or later and nothing installed. Both need Native Server 3.74.0
or later, and a worker that finds an earlier one says so and stops. They connect
with `DURABLE_WORKFLOW_SERVER_URL`, `DURABLE_WORKFLOW_AUTH_TOKEN` and
`DURABLE_WORKFLOW_NAMESPACE`, and without these to `dw server:start-dev`.

**Server settings.** `dw server:start-dev` has the Avro JSON settings on. On any
other Server they're off until you
[turn them on](/docs/polyglot/avro-json-workers/#switches-and-capabilities). An
activity worker needs the three activity settings, a workflow worker the three
workflow settings, and the client's `signal`, `update` and `message` one
[client input](/docs/polyglot/avro-json-workers/#client-input) setting each. A
script names any setting it misses.

**The function you edit.** An activity worker's `handle()` gets the activity's
arguments and gives back its result. In bash it gets them as a JSON array in
`$1` and prints the result as JSON, and the activity fails when a command fails,
with stderr as the message. In Python it gets and returns Python values, and the
activity fails when it raises an exception. A workflow worker's `handle()` gets
the arguments and the results so far, and gives back the next step: an activity,
a result or a failure.

**Changing the steps.** Let open runs finish before you change the steps in a
workflow worker's `handle()`, or give the changed workflow another type. The file
counts the results to find the next step, so an open run that meets other steps
can repeat an activity and finish with a wrong result.

**Retries.** The workflow decides how often an activity is tried, not the
worker. Without a `retry_policy` an activity gets one attempt, so an activity
whose worker is killed fails. The generated workflow worker shows how to allow
more. While `handle()` runs, the worker renews its claim on the activity. Ctrl+C
or SIGTERM lets it finish and report first.

**Value types.** Values keep their type, and maps the order of their members.
Python uses `int`, `float`, `str` and `bytes`. In bash, and on both clients'
command lines:

- `7` is a whole number and `7.0` a decimal one. jq drops the `.0` when it
  calculates, so `14 / 2` is the whole number `7`. Use the `double` function
  from `avro_json.sh` to keep a result decimal:
  `jq "$AVRO_JSON .[0] / 2 | double"`.
- Bytes are written as `{"$type": "bytes", "base64": "AP8="}`.

A client's `start` sends plain JSON. It can't carry bytes, and an empty object,
`{}`, reaches the workflow as an empty array.

**When to use an SDK instead.** A generated workflow worker suits a fixed series
of activities. It doesn't replay workflow code, so signals, timers, parallel
steps, child workflows and versioned changes need an SDK. So do values larger
than the namespace's
[external payload storage](/docs/features/external-payload-storage/) threshold,
which these scripts can't read. They stop with a message when they meet one.

## Worker Protocol Commands

These commands are low-level protocol tools for diagnostics, smoke tests, and
non-SDK worker experiments. Normal workers should use their SDK's worker loop,
or a script from [`dw scaffold`](#scaffold).

| Command | Purpose | Important options |
| --- | --- | --- |
| `dw workflow-task:poll <worker-id>` | Poll one workflow task. | `--task-queue`, `--build-id`, `--poll-request-id`, `--history-page-size`, `--accept-history-encoding`, `--registration-token`, `--json` |
| `dw workflow-task:history <task-id> <page-token>` | Fetch the next history page for a leased workflow task. | `--lease-owner`, `--attempt`, `--registration-token`, `--json` |
| `dw workflow-task:complete <task-id> <attempt>` | Complete one workflow task with a JSON result or command payloads, sent as Avro payloads. | `--lease-owner`, `--complete-result`, `--command`, `--registration-token`, `--json` |
| `dw workflow-task:fail <task-id> <attempt>` | Report workflow-task execution failure for retry or diagnosis. Distinct from completing a task with a `fail_workflow` command. | `--lease-owner`, `--message`, `--type`, `--stack-trace`, `--registration-token`, `--json` |
| `dw query-task:poll <worker-id>` | Poll and lease one routed workflow query task. | `--task-queue`, `--json` |
| `dw query-task:complete <query-task-id> <attempt>` | Complete a leased query task with a JSON result and matching envelope. | `--lease-owner`, `--result`, `--registration-token`, `--json` |
| `dw query-task:fail <query-task-id> <attempt>` | Report a leased query task failure with a machine-readable reason. | `--lease-owner`, `--message`, `--reason`, `--type`, `--stack-trace`, `--registration-token`, `--json` |
| `dw activity-task:poll <worker-id>` | Poll and lease one activity task. | `--task-queue`, `--build-id`, `--poll-request-id`, `--registration-token`, `--json` |
| `dw activity:complete <task-id> <attempt-id>` | Complete one leased activity attempt with a JSON result, sent as an Avro payload. | `--lease-owner`, input options, `--registration-token`, `--json` |
| `dw activity:fail <task-id> <attempt-id>` | Fail one leased activity attempt. | `--lease-owner`, `--message`, `--type`, `--non-retryable`, `--details`, `--registration-token`, `--json` |

Use `workflow-task:fail` for worker-side execution failures such as replay
mismatches or deserialization errors; it targets
`POST /worker/workflow-tasks/{taskId}/fail`. Completing a task with a workflow
command that fails the workflow is a separate concern and goes through
`workflow-task:complete` with the appropriate command payload.

`query-task:poll`, `query-task:complete`, and `query-task:fail` drive the
routed-query worker surface at `/worker/query-tasks/…`. Normal workers pull
query tasks through their SDK query handler; the CLI surface is for
diagnostics, CLI/SDK parity checks, and non-SDK worker experiments. Query-task
failures default to `--reason=query_rejected`; use a stable reason string such
as `unknown_query`, `decode_failure`, or a runtime-specific identifier so
callers can distinguish expected rejections from runtime errors. Native
routes queries only to workers that register the `query_tasks` capability, so
register a CLI worker with `--capability=query_tasks` before it polls query
tasks.

### Worker registration token {#worker-registration-token}

Native Server 3.50.0 and later refuse a lease request unless it carries the
lease owner's current worker registration token. That includes the development
Server that `dw server:start-dev` runs. The commands that send lease requests
are `workflow-task:complete`, `workflow-task:fail`, `workflow-task:history`,
`activity:complete`, `activity:fail`, `query-task:complete` and
`query-task:fail`; `worker:heartbeat` needs it too. Without the token the Server answers
`409 lease_credential_mismatch`. CLI 2.17.1 and later send it from
`--registration-token`, or from the `DURABLE_WORKFLOW_WORKER_REGISTRATION_TOKEN`
environment variable when the option is absent. `workflow-task:poll` and
`activity-task:poll` send it too.

The token is the `registration_token` that `worker:register` returns. Its
human output prints it, and `--json` includes it:

```bash
export DURABLE_WORKFLOW_WORKER_REGISTRATION_TOKEN=$(dw worker:register cli-worker \
  --task-queue=orders --workflow-type=orders.Checkout --capability=query_tasks \
  --json | jq -r .registration_token)
dw workflow-task:poll cli-worker --task-queue=orders --json
```

Registering the same worker ID again replaces the token, and the old one stops
working. Give every running worker its own ID. The Server stops offering tasks
to a registration that has not reported for 30 seconds. From CLI 2.18.0, `dw worker:heartbeat` reports the
worker alive; with `--interval` it repeats until it is interrupted or a
heartbeat is refused. Keep one running in the background while you drive the
worker by hand:

```bash
dw worker:heartbeat cli-worker --interval=10 &
```

Workflow results, activity arguments and results, failure details and query
results are Avro payloads. From CLI 2.18.0, `dw` takes them as JSON and
encodes each into a `{"codec":"avro","blob":"..."}` envelope with the Rust
SDK's codec, as the SDKs do. That covers `--complete-result`, the payload
fields of each `--command`, `activity:complete` input,
`activity:fail --details` and `query-task:complete --result`. A workflow task
completed without a result returns null. An explicit envelope, such as the `arguments`
envelope of a leased task, is sent unchanged:

```bash
dw workflow-task:complete TASK_ID ATTEMPT --lease-owner=cli-worker \
  --command='{"type":"schedule_activity","activity_type":"orders.charge","arguments":["order-42"],"queue":"orders"}'
dw activity:complete TASK_ID ATTEMPT_ID --lease-owner=cli-worker --input='{"charged":true}'
dw workflow-task:complete TASK_ID ATTEMPT --lease-owner=cli-worker --complete-result='{"total":42}'
```

### Workflow Task History Pages

`workflow-task:history` is the CLI diagnostic wrapper around the worker-plane
history-page endpoint. Use it only after `workflow-task:poll` returns a leased
workflow task with `next_history_page_token`; normal workers should let their
SDK fetch extra history pages.

<!-- docs-example id="cli.workflow-task-history.command" -->
```bash
dw workflow-task:history workflow-task-01 history-page-2 \
  --lease-owner=python-worker-1 \
  --attempt=2 \
  --json
```

JSON output is the server response without field renaming:

<!-- docs-example id="cli.workflow-task-history.response" -->
```json
{
  "history_events": [
    {"event_id": 2, "event_type": "ActivityScheduled", "payload": {}}
  ],
  "total_history_events": 4,
  "next_history_page_token": "history-page-3"
}
```

Automation should read `history_events`, `total_history_events`, and
`next_history_page_token`. The worker-history endpoint does not use the
control-plane run-history fields `events` or `next_page_token`.

## Namespace And Search Attribute Commands

| Command | Purpose | Important options |
| --- | --- | --- |
| `dw namespace:list` | List namespaces. | global output options |
| `dw namespace:create <name>` | Create a namespace. | `--description`, `--retention`, `--json` |
| `dw namespace:describe <name>` | Describe one namespace. | `--json` |
| `dw namespace:update <name>` | Update namespace metadata. | `--description`, `--retention`, `--json` |
| `dw namespace:set-storage-driver <name> <driver>` | Configure the namespace external payload storage policy used when encoded payloads exceed the offload threshold. | `--threshold-bytes`, `--uri`, `--disable`, `--json` |
| `dw storage:test` | Round-trip a small inline payload and a large offloaded payload through the selected namespace storage policy or driver override. | `--driver=local`, `--small-bytes`, `--large-bytes`, global options, `--json` |
| `dw search-attribute:list` | List search attributes. | global output options |
| `dw search-attribute:create <name> <type>` | Register a search attribute. | `--json` |
| `dw search-attribute:delete <name>` | Delete a search attribute. | `--json` |

Search attribute types are server-compatible values such as `keyword`, `text`,
`int`, `double`, `bool`, `datetime`, and `keyword_list`.

External payload storage commands call the server's namespace storage API. The
Server stores external payloads only with the `local` driver, in a filesystem
directory that `--uri` names as a `file://` URI. Without `--uri`, the Server
uses `storage/app/external-payloads/<namespace>` under its working directory.
In a multi-node deployment, mount one shared directory at the same path on
every Server process. Use `--disable` to keep the policy record while
preventing new offloads.

`dw` accepts only `local` as the driver of `namespace:set-storage-driver` and
`storage:test --driver`. From CLI 2.35.0 it refuses any other driver, including
`s3`, `gcs` and `azure`, with `driver must be one of: local.`, and refuses a
value for `--disk`, `--bucket`, `--prefix`, `--region`, `--endpoint` or
`--auth-profile`. Both refusals exit 1 and send no request. Earlier CLI
releases sent them: the Server refuses a policy that names another driver with
`422 development_external_storage_driver_unqualified`, keeps only `--uri` from
a `local` policy, and answers `storage:test --driver` with
`storage_driver_unavailable` for any driver but the namespace's.

Examples:

```bash
dw namespace:set-storage-driver billing local \
  --uri=file:///var/lib/durable-workflow/payloads/billing \
  --threshold-bytes=2097152 \
  --json

dw storage:test --namespace=billing --large-bytes=2097152 --json
dw storage:test --namespace=billing --driver=local --small-bytes=128 --large-bytes=3145728 --json
```

In JSON mode, `namespace:set-storage-driver` returns the namespace payload with
its `external_payload_storage` policy. `storage:test` returns the diagnostic
status plus `small_payload` and `large_payload` result objects; automation
should branch on those fields instead of parsing the human table.

The diagnostic is also the fastest operator check for the reference-envelope
contract. A passing large-payload result proves the selected policy can write
encoded bytes, return a `durable-workflow.v2.external-payload-reference.v1`
reference, read the object back, and verify `size_bytes` plus `sha256`. A failed
diagnostic should be treated as a storage-policy problem before workflows are
allowed to offload payloads through that namespace.

## System Commands

System commands expose server maintenance passes as explicit, scriptable
operations.

| Command | Purpose | Important options |
| --- | --- | --- |
| `dw system:repair-status` | Show workflow repair backlog/status. | `--json` |
| `dw system:repair-pass` | Run one repair pass. | `--run-id`, `--limit`, `--json` |
| `dw system:activity-timeout-status` | Show activity timeout backlog/status. | `--json` |
| `dw system:activity-timeout-pass` | Run one activity timeout pass. | `--task-id`, `--limit`, `--json` |
| `dw system:retention-status` | Show retention backlog/status. | `--json` |
| `dw system:retention-pass` | Run one retention cleanup pass. | `--run-id`, `--limit`, `--json` |

Prefer status commands before pass commands in runbooks so operators can see
the pending scope before mutating server state.

## Schema Commands

| Command | Purpose | Important options |
| --- | --- | --- |
| `dw schema:list` | List published machine-readable schemas. | no server connection required |
| `dw schema:show <command-name>` | Show the bundled JSON Schema for one command output. | `--output=json\|jsonl`; no server connection required |
| `dw schema:manifest` | Show the schema manifest. | no server connection required |

Schema commands are useful when an AI client or CI job needs the current
control-plane, response, or output contract without scraping prose docs.
The [current v4 manifest](https://durable-workflow.github.io/cli-json-envelopes/v4/manifest.json)
binds every JSON envelope and record-level JSONL schema by public resolver and
digest. Its workflow start/run and query/update payload fields accept only the
`avro` codec. The retained
[v3 manifest](https://durable-workflow.github.io/cli-json-envelopes/v3/manifest.json)
and [v2 manifest](https://durable-workflow.github.io/cli-json-envelopes/v2/manifest.json)
remain available with their original bytes for revision-pinned consumers.

## Output And Exit Contract

Use `--output=json` when a command returns one object and `--output=jsonl` when
a list command feeds a stream processor. Human tables are allowed to improve
over time; JSON field names are the automation contract.

All commands use the stable exit-code policy documented in the
[CLI guide](/docs/polyglot/cli#exit-codes):

| Code | Meaning |
| --- | --- |
| `0` | Success. |
| `1` | Command ran but failed generically. |
| `2` | Invalid local usage or validation error. |
| `3` | Network or transport failure. |
| `4` | Authentication or authorization failure. |
| `5` | Resource not found. |
| `6` | Server-side `5xx` failure. |
| `7` | Timeout. |
| `8` | Compatibility failure: the command refused before sending the request. |
| `9` | A signal or update command key already names a different command (`request_id_conflict`, CLI 2.11.0+). |
| `10` | A signal or update command key matches an ambiguous legacy identity (`request_id_ambiguous`, CLI 2.11.0+). |

For support bundles, collect `dw doctor --output=json`,
`dw server:info --output=json`, and
`dw debug workflow <workflow-id> --output=json`.

## Related Guides

- [CLI](./cli.mdx) covers installation, profile setup, and exit-code behavior.
- [Server](./server.md) documents the HTTP control plane that server-backed
  commands call.
- [Client and Worker Capabilities](./cli-python-parity.md) compares
  CLI, Go, PHP, Python, Rust, and TypeScript client and worker surfaces.
