---
title: Deploy Workers and Servers Without Stopping
description: Replace workers and Servers one after the other while workflows are open, keep old runs on old worker code with build IDs, and go back when something is wrong.
tags:
  - deployment
  - upgrades
  - workers
  - operations
keywords:
  - rolling upgrade
  - build id
  - rollback
  - drain workers
---

# Deploy Workers and Servers Without Stopping {#worker-build-id-rollout}

Workflows can be open for days, so there is always one that started on the old
code. You don't have to wait for it. Workers and Servers are replaced separately. If the
new workers use a new SDK version, [upgrade the Server first](../compatibility.md#runtime-protocol-compatibility).

## Replace the workers {#replace-workers}

What you need depends on the change:

| The new code | Do this |
| --- | --- |
| Can go on with runs of the old code | Replace the workers one after the other |
| Can't | [Give each version a build ID](#build-ids), so that old runs stay on old workers |

**How do you know?** Replay recorded runs with the new code before you deploy it. See
[Test the change with a recorded run](../features/versioning.md#test). A change
with a [version marker](../features/versioning.md) can go on with old runs, and then
you need no build IDs.

For the first case:

1. Start workers with the new code beside the old ones.
2. Stop the old workers one after the other, with SIGTERM. The SDK takes no new
   tasks and finishes the running ones.
3. Check that an old run goes on: `dw debug workflow <workflow-id>` shows a failed replay
   if it's blocked, and so does Waterline.

Another worker takes over what a worker doesn't finish in time. An activity runs again only if its
[retry policy](../defining-workflows/activities.md#options) allows another attempt.

## Keep old runs on old workers {#build-ids}

Give the workers of each version a build ID, for example the name of the release. A
run then stays on the build it began with, including its retries and child workflows.

| SDK | Setting |
| --- | --- |
| Go | `BuildID` in `worker.Config` |
| PHP | `buildId` of the `Worker` |
| Python | `build_id` of the `Worker` |
| Rust | `.build_id()` on the `Worker` |
| TypeScript | `buildId` of the `Worker` |

A new version is then deployed like this:

1. **Start the new workers** beside the old ones, with a new build ID. Check that both
   are there:

   ```bash
   dw task-queue:build-ids orders
   ```

2. **Send new runs to the new build:**

   ```bash
   dw task-queue:promote orders --build-id orders-v2
   ```

3. **Leave the old workers running** until the old runs have ended. Ask the Server
   whether anything still needs them. It counts the runs that only wait, too:

   ```bash
   dw task-queue:retirement orders --build-id orders-v1
   ```

4. **Retire the old build** when nothing is left, and stop its workers after that. The
   Server refuses this as long as a run needs the build:

   ```bash
   dw task-queue:retire orders --build-id orders-v1
   ```

Don't leave out step 2. When several builds are active and none is promoted, a new run gets no
build ID, and any of the workers can take it. The Server can't send a percentage of the
runs to a build. To try one out with a few runs, give it a task queue of its own.

### Workers without a build ID {#first-cutover-unversioned-to-versioned}

A run that began without a build ID isn't tied to any worker. New workers take it too,
and it's blocked if they can't replay it. So first give a build ID to the code that you
already run:

1. Start workers with the same code and the build ID `orders-v1`, promote it, and stop the
   workers without a build ID.
2. Wait until the runs from before have ended, or make the next version
   [able to go on with them](../features/versioning.md). `--unversioned` in place of
   `--build-id orders-v1` shows them:

   ```bash
   dw task-queue:retirement orders --unversioned
   ```

3. From then on, use the steps above.

### Workflows that never end {#move-a-chain-at-its-next-continuation}

A workflow that goes on with [continue-as-new](../features/continue-as-new.md) also
stays on its old build. To let it move to the promoted build at that moment, choose
this in the call to continue-as-new. The new code must understand the arguments that
the old code passes.

## Go back to the old workers {#roll-back-a-bad-build}

1. Start the old workers again, if they're gone.
2. Send new runs to them, and stop the bad build:

   ```bash
   dw task-queue:promote orders --build-id orders-v1
   dw task-queue:drain orders --build-id orders-v2
   ```

3. Runs that began on the bad build stay there and wait. Fix the code, deploy it under
   the same build ID, and lift the stop with
   `dw task-queue:resume orders --build-id orders-v2`. Or cancel these runs.

`drain` is an emergency stop: the workers of this build get no more tasks at once, and
nobody else takes them over. Don't use it in a normal deployment.

Without build IDs, start the old workers and stop the new ones. A run that has already
done a new step is then [blocked](../features/versioning.md#blocked-run) until the right
code is back. Then it goes on by itself.

## Replace the Servers {#replace-servers}

This needs two or more Servers behind a load balancer, with one MySQL or PostgreSQL
database. **Read the release notes first.** If they announce a new database schema, all
Servers must be stopped for the upgrade, see
[Upgrade the Server](../deployment.md#upgrading). Otherwise, for one Server after the
other:

1. Take it out of the load balancer.
2. Stop it, and start the new version with the same settings.
3. Wait until `GET /api/ready` answers 200. This also checks that the database schema
   fits this version.
4. Put it back.

Workers connect to another Server by themselves. The [Helm chart](../deployment.md#helm-chart-for-kubernetes)
does these four steps for you when it runs two or more Servers.

To go back, do the same with the old version. After an upgrade with a new schema, that
isn't possible: you'd have to restore the backup from before it.

## When something waits {#pending-workflow-tasks-by-cohort}

`dw task-queue:build-ids <queue>` lists each build with its workers and waiting tasks:

| You see | It means | Do this |
| --- | --- | --- |
| `no_compatible_worker` | Tasks wait for a build that has no worker | Start a worker with exactly this build ID |
| `draining` | Somebody has stopped this build | `dw task-queue:resume`, if that wasn't intended |
| `stale_only` | Its workers no longer report | Look at the worker processes |
| A Server answers `native_schema_upgrade_required` | This version needs a new schema | Put the old version back, and plan an upgrade with all Servers stopped |

A task that no worker may take isn't lost. It waits, but the time limits of its workflow
keep running.

The routes behind these commands are in the
[API reference](./server-api-reference.md).
