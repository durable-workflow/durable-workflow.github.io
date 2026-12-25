---
title: Run the Server in Production
description: Install the Server for production on one machine, on several, or on Kubernetes, with tokens, HTTPS, backups and upgrades.
tags:
  - deployment
  - operations
  - kubernetes
  - docker
keywords:
  - production
  - docker compose
  - helm
  - backup
  - upgrade
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Run the Server in Production {#self-hosting-deployments}

The Server is one program and one database. It has no scheduler, queue or Redis beside it,
and it creates its tables at the first start. Your workers are separate programs that
connect to it.

Choose where it runs:

| You have | Use |
| --- | --- |
| One machine | [Docker Compose](#single-node-production) with MySQL. The usual choice to begin with |
| Kubernetes | [The Helm chart](#helm-chart-for-kubernetes) with your own database |
| Several machines, because the API must stay up when one stops | [Several Servers](#small-clustered-deployments) behind a load balancer |

To try the Server on your own machine, the [Server page](./polyglot/server.md) has shorter
commands.

## Choose a database {#database}

| Database | Versions we test | Good for |
| --- | --- | --- |
| SQLite | built in | One Server, trying things out |
| PostgreSQL | 17 and 18 | Production |
| MySQL | 8.0 and 8.4 | Production |
| MariaDB | 10.11 | When you already run it. Test it with your load first |

Take a version that its vendor still maintains. We don't test TiDB, Vitess, PlanetScale and
other distributed databases.

## One machine {#single-node-production}

1. Download the Compose file:

   ```bash
   curl -fsSLO %%artifact.serverComposeUrl%%
   ```

2. Save your settings as `durable-workflow.prod.env`, outside of source control. Replace
   each value that starts with `replace`, for example with the output of
   `openssl rand -hex 32`:

   ```env
   %%artifact.serverImageEnv%%

   DB_DATABASE=durable_workflow
   DB_USERNAME=workflow
   DB_PASSWORD=replace-with-random-password
   DB_ROOT_PASSWORD=replace-with-random-root-password

   DW_AUTH_TOKEN=replace-with-random-shared-token
   DW_WORKER_TOKEN=replace-with-worker-token
   DW_OPERATOR_TOKEN=replace-with-operator-token
   DW_ADMIN_TOKEN=replace-with-admin-token
   ```

3. Start it:

   ```bash
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml up -d --wait
   ```

4. Check that it answers:

   ```bash
   curl http://localhost:8080/api/ready
   ```

The Server listens on `127.0.0.1:8080` only, and MySQL can't be reached from outside. Now do
what's in the next two sections before others use it.

## Tokens and HTTPS {#security}

- **Put a reverse proxy with HTTPS in front of the Server.** It has no HTTPS of its own. Give
  the proxy enough time for the workers' [long requests](#worker-long-poll-timeout-budgets).
- **Give each program only the token it needs:**

  | Token | For |
  | --- | --- |
  | `DW_WORKER_TOKEN` | Workers |
  | `DW_OPERATOR_TOKEN` | Your application, `dw`, and people who start, signal or cancel workflows |
  | `DW_ADMIN_TOKEN` | Namespaces and settings |
  | `DW_AUTH_TOKEN` | Nobody. It can do everything an admin token can. Keep it secret |

- **Encrypt the connection to the database** if it's on another machine, see
  [database TLS](./polyglot/server-config-reference.md#database-tls).
- **Arguments, results and error messages are stored as they are.** If they contain personal
  data, [encrypt them in the SDK](./polyglot/payload-protection.md), and set how long finished
  workflows are [kept](./retention.md). Workflow IDs and search attributes are never encrypted.

## Backups {#backups}

Back up two things together, before each upgrade and on a schedule:

- **The database.** It has every workflow.
- **The volume `server_storage`,** mounted at `/app/storage`. It has
  [large values](./features/external-payload-storage.md), if you store them outside the database.

Keep the settings file and the version of the image with the backup. The
[backup and restore procedure](https://github.com/durable-workflow/server/blob/main/docs/self-hosted-backup-and-restore.md)
has every step. Try the restore once before you need it.

## Upgrade the Server {#upgrading}

Read the [release notes](https://github.com/durable-workflow/server/releases) of every version
between yours and the new one. They say whether the database schema changes.
Server 3.77.1 also needs [new workers](./compatibility.md#runtime-protocol-compatibility).
After Server 3.79.0, [upgrade the workers too](./compatibility.md#after-server-3-79).

**The schema stays the same:** make a backup, change `DW_SERVER_IMAGE` in the settings, and run

```bash
docker compose --env-file durable-workflow.prod.env \
  -f docker-compose.published.yml up -d --wait
```

With several Servers, [replace one after the other](./polyglot/worker-build-id-rollout.md#replace-servers).

**The schema changes:** all Servers have to stop.

1. Stop the Server, and leave the database running:

   ```bash
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml stop server
   ```

2. Make a backup. It's the only way back, because an older Server refuses the new schema.
3. Change `DW_SERVER_IMAGE` in the settings, and start the Server as above. It upgrades the
   schema itself.

You can skip versions if no run is open. Only a version before 3.59.0 first needs
[a step with Server 3.75.1](https://github.com/durable-workflow/server/blob/main/docs/upgrading.md#from-358-or-older).

## Workflows that wait for months {#long-waits}

If your workflows wait for weeks or months, check for old runs before you upgrade the
Server or an SDK to a new minor version.

**An open run goes on after an upgrade to the next minor version,** for example from 3.77 to
3.78, with every SDK. A run that began two minor versions earlier may stop with an error.
Patch versions, such as 3.77.1 to 3.77.2, don't count.

So look for runs that began before your last upgrade to a minor version. Put in its time, and
do this in each namespace:

```bash
dw workflow:list --status=running --query='StartTime < "2026-12-24T18:00:00Z"'
```

If the list is empty, upgrade. If it isn't, you have two ways:

- **Wait with the upgrade** until these runs have ended.
- **Let them continue as new.** The new run has a fresh history from the version you use now,
  so it goes on after the next upgrade too.

For the second way, the workflow has to be ready for it. Let it wait for its date or for a
signal, whichever comes first, and [continue as new](./features/continue-as-new.md) when the
signal arrives. Pass the date as an argument, not the number of days. Then send the signal to
the runs in the list:

```bash
dw batch:signal renew --manifest=renew.jsonl \
  --query='StartTime < "2026-12-24T18:00:00Z"'
```

Run the first command again. If it still shows runs, repeat the signal with a new manifest file.
When the list is empty, you can upgrade.

### If a run stops after an upgrade {#stopped-after-upgrade}

The run stays open, and you find the error in the worker's log and in
[Waterline](./monitoring.md#built-in-waterline). The worker compares each step with the history,
so it stops instead of taking another path. Go back to the SDK version you used before, and the
run goes on where it was. That works as long as the Server accepts this version.

## Kubernetes {#helm-chart-for-kubernetes}

You need a database outside of the chart, and two Secrets: one with `DB_USERNAME` and
`DB_PASSWORD`, one with the [tokens](#security).

```bash
helm install durable-workflow \
  %%artifact.helmChartRepository%% \
  --version %%artifact.helmChartVersion%% \
  --namespace durable-workflow --create-namespace \
  -f my-values.yaml
```

The [chart's README](https://github.com/durable-workflow/server/tree/main/k8s/helm/durable-workflow)
has a complete `my-values.yaml`. Good to know:

- Chart %%artifact.helmChartVersion%% installs Server %%artifact.helmChartAppVersion%%. The two
  have separate version numbers.
- One Server runs by default. For more, the chart asks for a volume that several pods can use,
  `ReadWriteMany`.
- Before an upgrade, read the
  [upgrade notes](%%artifact.helmChartUpgradeUrl%%) of every chart version in between. When the
  schema changes, scale the Server to zero, make a backup, and upgrade with
  `native.schemaUpgrade.enabled=true`.

### Your workers on Kubernetes {#sdk-workers-on-kubernetes}

A worker is an ordinary Deployment with your own image. Create the Secret first:

```bash
kubectl -n durable-workflow create secret generic orders-worker-auth --from-literal=token="$DW_WORKER_TOKEN"
```

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: orders-worker
  namespace: durable-workflow
spec:
  replicas: 2
  selector:
    matchLabels:
      app: orders-worker
  strategy:
    type: RollingUpdate
    rollingUpdate:
      maxUnavailable: 0
      maxSurge: 1
  template:
    metadata:
      labels:
        app: orders-worker
    spec:
      automountServiceAccountToken: false
      terminationGracePeriodSeconds: 75
      containers:
        - name: worker
          image: registry.example.com/acme/orders-worker:release-id
          env:
            - name: DURABLE_WORKFLOW_SERVER_URL
              value: http://durable-workflow-server.durable-workflow.svc.cluster.local:8080
            - name: DURABLE_WORKFLOW_NAMESPACE
              value: default
            - name: DURABLE_WORKFLOW_TASK_QUEUE
              value: orders
            - name: DURABLE_WORKFLOW_WORKER_ID
              valueFrom:
                fieldRef:
                  fieldPath: metadata.uid
            - name: DURABLE_WORKFLOW_WORKER_TOKEN
              valueFrom:
                secretKeyRef:
                  name: orders-worker-auth
                  key: token
          resources:
            requests:
              cpu: 100m
              memory: 128Mi
            limits:
              cpu: "1"
              memory: 512Mi
```

Go, PHP and Python read [these variables](./polyglot/sdk-environment.md) themselves. In Rust and
TypeScript, your program reads them. A worker has no HTTP port, so it has no health check either. To see whether it works, run
`dw task-queue:describe orders`.

### Stop a worker without losing work {#sdk-worker-pod-shutdown}

Docker and Kubernetes send SIGTERM, wait, and then kill the container. When the signal arrives,
the worker asks for no new tasks and finishes the running ones, with their local activities. A
task that was already on its way isn't lost: this worker still does it, or another one gets it.

| SDK | What you do | Time to finish, by default |
| --- | --- | --- |
| Go | Pass a context from `signal.NotifyContext(ctx, syscall.SIGTERM)` to `Run` | 20 seconds |
| PHP | Nothing. The `pcntl` extension must be installed | Until the activity ends |
| Python | Nothing, `await worker.run()` does it | 30 seconds |
| Rust | `worker.run_until(stop_signal())` | 25 seconds |
| TypeScript | Pass `run({ signal })` an `AbortSignal` that aborts on SIGTERM | 25 seconds |

- **Give the container more time than the worker.** Docker kills it after 10 seconds, and
  Kubernetes after 30. Set `stop_grace_period` in your Compose file, or
  `terminationGracePeriodSeconds` as in the example above.
- Start your program directly, not through a shell, or it never gets the signal:
  `ENTRYPOINT ["python", "worker.py"]`.
- An activity that takes longer than this time is cut off, and
  [runs again](./defining-workflows/activities.md#options).

### Scale workers to zero {#sdk-workers-from-zero}

KEDA can start workers when tasks arrive. Set `DW_METRICS_TOKEN` on the Server, let Prometheus read
`/metrics?namespace=default`, and scale by this query:

```promql
(
  sum(dw_task_queue_dispatchable_tasks{namespace="default",task_queue="orders"})
  + sum(dw_task_queue_leased_tasks{namespace="default",task_queue="orders"})
)
or (vector(0) and on() up{job="durable-workflow-server"} == 1)
```

The [example files](https://github.com/durable-workflow/server/tree/main/k8s/helm/examples/autoscaling)
have all of it.

## Several Servers {#small-clustered-deployments}

More Servers keep the API up when one stops. They don't make a single workflow faster, and
[schedules](./features/schedules.md#pass-size-and-bursts) don't start faster either.

| All Servers need | Or this happens |
| --- | --- |
| The same PostgreSQL or MySQL database. SQLite works for one Server only | They can't share the work |
| The same volume at `/app/storage` | One can't read the large values that another has stored |
| The same tokens and the same `DW_SERVER_KEY` | A token works on one Server and fails on another |
| Each its own `DW_SERVER_ID`, by default the host name | You can't see which one has answered |
| A load balancer that asks `GET /api/ready` | Requests go to a Server that has lost its database |
| Four [database connections](#sql-connection-budgets) each | Some can't connect |

The load balancer may send each request to any Server. Create the schema before you start the first one:
run the image once with the command `schema-bootstrap`.

**Check the volume,** because `dw storage:test` only tests the Server that answers:

```bash
docker exec server-a touch /app/storage/shared-check
docker exec server-b ls /app/storage/shared-check
docker exec server-a rm /app/storage/shared-check
```

These limits count for each Server, so the total grows with their number:
`DW_WORKER_LONG_POLL_MAX_CONCURRENT`, `DW_QUERY_TASK_POLL_MAX_CONCURRENT` and
`DW_AUTH_FAILURE_LIMIT`. Set `DW_TRUSTED_PROXIES` to your load balancer, or all clients share one
count of failed sign-ins.

We test this with two and three Servers. During a failover of the database itself, `/api/ready`
fails and clients get errors until it's back. **We haven't published a complete failover test,**
so rehearse yours before you depend on it. One installation can't run in several regions at once.
[Support](./support.md) can help with plans that go further.

## Timeouts of proxies {#worker-long-poll-timeout-budgets}

A worker's request for work stays open for up to 60 seconds when there's nothing to do. A proxy,
load balancer or firewall that closes it earlier causes 502 and 504 errors in the worker's log, and
tasks start later.

**Allow at least 75 seconds without data** on every hop. In Nginx:

```nginx
proxy_read_timeout 75s;
```

## Database connections {#sql-connection-budgets}

Each Server opens at most four. While you replace Servers one after the other, one more is running.
Backups and other tools need some as well. Workers and clients don't connect to the database.

Between the Server and PostgreSQL, a connection pooler such as PgBouncer can break transactions and
prepared statements. Connect directly, or test your pooler and its mode first.

## Health checks {#readiness-contract}

| Address | Use it for |
| --- | --- |
| `GET /api/ready` | Load balancers, and to wait for a new Server. It answers 200 when the database can be read and its schema fits |
| `GET /api/health` | A quick look. It fails when the database is away, so don't restart the Server because of it |

Neither needs a token. For metrics and alerts, see [Monitoring](./monitoring.md).
