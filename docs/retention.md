---
title: Retention and Archive
description: How the Durable Workflow Server prunes closed run history under namespace retention, how to protect runs by archiving them, and how to export complete histories before they are pruned.
tags:
  - retention
  - history
  - operations
keywords:
  - history retention
  - pruning workflows
  - archive workflow runs
  - history export
  - retention pass
---

# Retention and Archive {#retention-and-archive}

The Server keeps each run's history in its database until the namespace's
retention policy prunes it. Three tools decide how long history lives:

1. **Retention** prunes the details of closed runs older than the
   namespace's retention period.
2. **Archive** marks closed runs that retention must never prune.
3. **Export** copies a run's history out of the Server, for a record that
   outlives the database.

## What the Server prunes {#what-the-server-prunes}

Each namespace has a retention mode:

| Mode | Effect |
| --- | --- |
| `bounded`, with `retention_days` from 1 to 365 | Closed runs older than the cutoff can be pruned. New namespaces use `DW_HISTORY_RETENTION_DAYS`, 30 by default. |
| `forever` | Retention prunes nothing in the namespace. |

The Server's maintenance pass prunes eligible runs every minute, oldest
first, up to 1,000 runs per namespace per minute. A run closed exactly at the
cutoff isn't yet eligible. The pass pauses while the Server refuses new work
under storage pressure.

Pruning removes a run's details in one transaction: its history events,
tasks, activity executions and attempts, commands, updates, signals,
messages, timers, memos, search attributes, links, failures and run summary.
It keeps the run and instance rows, marked with `details_pruned_at`, with the
run's terminal status and its root input and output. Once the summary is
gone, the run no longer appears in workflow lists. The Server also releases
the run's [external payload](./features/external-payload-storage.md#replay-retention-and-cleanup)
references, and deletes an object once nothing else holds it.

A pass skips a run and reports why:

| Reason | Meaning |
| --- | --- |
| `namespace_retention_forever` | The namespace keeps history forever. |
| `run_not_terminal` | The run is still open. |
| `run_archived` | The run is archived. |
| `detached_activity_still_open` | An abandoned activity of the run is still running. |
| `external_payload_cleanup_unavailable`, `external_payload_storage_binding_unavailable` | The Server can't settle one of the run's external payload references. |
| `run_not_found` | No such run exists in the namespace. |

## Change retention {#change-retention}

```bash
dw namespace:update orders-prod --retention=90
```

The change applies at once, **also to runs that have closed already**. If you shorten the time,
older runs can be gone a minute later. If you extend it, runs that were deleted don't come back.

To keep everything, use `--retention-mode=forever` in place of `--retention=7` in the plan below.

### See the effect first {#preview-and-apply-a-retention-change}

Ask for a plan before you shorten the time. It changes nothing:

```bash
dw namespace:retention-plan orders-prod --retention=7 --json > plan.json
```

| In the answer | Meaning |
| --- | --- |
| `retroactive` | `true` when the new time is shorter, so runs that have closed already can be deleted |
| `changes.newly_eligible` | How many, with up to five examples |
| `exclusions` | What stays anyway, for example archived and open runs |
| `policy_revision`, `plan_revision` | You need them for the next step |

A count with `complete: false` is a minimum, because the Server stopped counting.

Then apply exactly this plan. The file has the two revisions:

```bash
dw namespace:retention-apply orders-prod --plan-file=plan.json --confirm-retroactive-pruning
```

| Refused with | What to do |
| --- | --- |
| `retention_policy_revision_stale` | Somebody has changed the namespace. Ask for a new plan |
| `retention_plan_revision_mismatch` | You've sent other values than you planned |
| `retention_pruning_confirmation_required` | Look at the runs that would be deleted, then add `--confirm-retroactive-pruning` |

The plan isn't a fixed list. Runs that close or get old enough later are deleted too.

## Run a retention pass {#run-a-retention-pass}

`GET /api/system/retention`, or `dw system:retention-status`, shows the
policy, the cutoff and the eligible runs. `POST /api/system/retention/pass`,
or `dw system:retention-pass`, runs one pass at once, for up to 100 runs, and
reports each run's outcome as `pruned`, `skipped` with a reason, or `error`.
Both routes need an admin credential.

:::warning Explicit run IDs bypass the age check

A pass given `run_ids` prunes each of those closed runs even when it is
younger than the retention period. Review each target as a destructive
operation, and leave out `run_ids` for ordinary age-based cleanup.

:::

## Archive closed runs {#archive-closed-runs}

Archiving marks a closed run as retained. Retention passes skip it, both the
automatic pass and an explicit one, and archiving deletes nothing.

Send `POST /api/workflows/{workflowId}/archive` for the current run, or
`POST /api/workflows/{workflowId}/runs/{runId}/archive` for a selected run,
with an optional `reason`. The CLI form is
`dw workflow:archive <workflow-id> --reason=<text>`. The Server:

- archives a completed, failed, cancelled or terminated run and sets its
  `archived_at`;
- refuses an open run with `rejected_run_not_closed`;
- answers `archive_not_needed` for a run that is already archived.

There is no unarchive. An archived run stays in the database for good, so
don't use archive as a temporary hold while you export; set the namespace to
`forever` for that instead.

## Keeping history beyond database retention {#keeping-history-beyond-database-retention}

Choose where the history you need will live before you rely on retention:

| Requirement | Option | Storage and cleanup consequence |
| --- | --- | --- |
| Keep recent history in the Server | Bounded retention, from 1 to 365 days | Closed runs can be pruned after the cutoff. Export sooner if you need a longer record. |
| Keep all of a namespace's history | Retention mode `forever` | History stays in the database until you return the namespace to bounded retention. |
| Keep selected closed runs | Archive them | Retention never prunes them. There is no unarchive. |
| Keep a longer independent record | Export each closed run with its external payload bytes | Your application owns scheduling, verification, access control and eventual deletion of the copy. There is no built-in continuous exporter. |

`forever` and archive keep rows in the primary database rather than moving
them to cheaper storage. Plan for the accumulated history, payload bytes,
indexes, backups and restore time. A history export supports replay and
investigation; it isn't a database backup, and a run can't be resumed from
the file alone.

### Export before pruning {#export-before-pruning}

1. **Establish a safe window.** Export well inside the retention period, with
   time for retries, outages and a verification backlog. For a first export
   or before shortening retention, set the namespace to `forever` and restore
   the earlier policy only after the copies are verified.
2. **Inventory closed runs.** Fix a UTC upper boundary and select runs that
   closed before it. Include failed, cancelled, terminated and
   continued-as-new runs, since an instance can have several runs. Record
   namespace, workflow ID, run ID and close time for each, and follow every
   result page. See [Selecting and exporting Server runs](#selecting-and-exporting-server-runs).
3. **Export each selected run** with the run-scoped route or command, not
   whichever run is current when the job runs.
4. **Verify the stored copy.** Read it back from the destination. Check the
   run's identity, schema version, last history sequence, integrity checksum
   and any signature. Require `history_complete: true` and
   `workflow.details_state: retained`; see
   [Recognizing an export of a pruned run](#recognizing-an-export-of-a-pruned-run).
5. **Keep the external bytes.** An export keeps external payload references,
   not the objects. `dw workflow:history-archive <workflow-id> <run-id> <directory>`
   writes a [self-contained verified archive](./polyglot/cli-reference.md#workflow-history-archive)
   instead: it copies every referenced object under the Server's backup
   hold and verifies the bytes, and it stays readable after the run is pruned.
6. **Reconcile before cleanup.** Compare the inventory with the verified
   copies, and alert on missing runs, failed verification and a backlog near
   the cutoff. Advance the export checkpoint only when every run is accounted
   for, and never replace a verified complete copy with a later incomplete
   export.

:::warning Pruning can't be undone

An export taken after pruning can't rebuild the deleted events, and a run
leaves workflow lists once its summary is pruned. Keep the inventory taken
before cleanup, and investigate gaps from a recovery copy.

:::

### Recognizing an export of a pruned run {#recognizing-an-export-of-a-pruned-run}

An export reports whether the run's details were retained:

| Field | Retained run | Pruned run |
| --- | --- | --- |
| `workflow.details_state` | `retained` | `pruned` |
| `workflow.details_pruned_at` | `null` | When pruning committed, in UTC |
| `history_complete` | `true` for a closed run | `false` |
| `dedupe_key` | The export's key | The same key followed by `:details-pruned:{details_pruned_at}` |

A pruned run keeps its terminal status. Its `dedupe_key` never matches the
export taken before pruning, so an archive that deduplicates by key doesn't
replace the complete copy with the empty one. Treat `history_complete: false`
or `details_state: pruned` as a failed export, and keep the earlier copy.

### Selecting and exporting Server runs {#selecting-and-exporting-server-runs}

The workflow list supports `CloseTime` comparisons in its `query` parameter.
This example selects a fixed half-open UTC interval:

```bash
curl --fail-with-body --get "$DURABLE_WORKFLOW_SERVER_URL/api/workflows" \
  -H "Authorization: Bearer $DW_AUTH_TOKEN" \
  -H "X-Namespace: orders-prod" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  --data-urlencode "query=CloseTime >= '2026-10-01T00:00:00Z' AND CloseTime < '2026-10-02T00:00:00Z'" \
  --data-urlencode "page_size=200"
```

Read each entry's `workflow_id`, `run_id` and `closed_at` from `workflows`.
Repeat the request with `next_page_token` until the response returns
`next_page_token: null`. Don't filter on `status=completed` alone, which
misses failed and other closed runs, and keep the window unchanged while you
page.

Export and store each selected run:

```bash
curl --fail-with-body "$DURABLE_WORKFLOW_SERVER_URL/api/workflows/$WORKFLOW_ID/runs/$RUN_ID/history/export" \
  -H "Authorization: Bearer $DW_AUTH_TOKEN" \
  -H "X-Namespace: orders-prod" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  --output "$RUN_ID.candidate.json"
```

`dw workflow:history-export <workflow-id> <run-id> --output-file=<path>`
does the same. A run that holds an activity failure cause chain exports only
in the [portable history envelope](./failures-and-recovery.md#cause-chain-export).
Once every copy is verified, restore the intended retention policy.

## See also {#see-also}

- [External Payload Storage](./features/external-payload-storage.md)
- [Testing: replay before deployment](./testing.md#replay-before-deployment)
