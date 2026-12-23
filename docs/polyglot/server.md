---
sidebar_position: 2
title: Install the Server
description: Start the Durable Workflow Server with SQLite, PostgreSQL or MySQL, set its tokens and namespaces, turn on its web page, and solve problems at the start.
tags:
  - server
  - docker
keywords:
  - durable workflow server
  - docker
  - postgresql
  - mysql
---

# Install the Server {#server}

The Server keeps the state of your workflows and hands work to your workers. It is one program,
published as a container image, and it stores everything in one database.

If you haven't run a workflow yet, start with the [Quickstart](/docs/quickstart/). For production,
read [Run the Server in Production](../deployment.md).

## Start it {#quick-start}

| You want | Use |
| --- | --- |
| to try it on your machine | [SQLite](#published-image--sqlite) |
| a Server with PostgreSQL | [PostgreSQL](#published-image-postgresql) |
| a Server with MySQL | [MySQL](#published-image-mysql), or the [Compose file](#published-image--compose) |

In these examples the token is `dev-token`, and the Server can only be reached from your own
machine, at `http://localhost:8080`.

### With SQLite {#published-image--sqlite}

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

The database is one file in the volume, so it survives a new container.

### With PostgreSQL {#published-image-postgresql}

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
`-v durable-workflow-db:/var/lib/postgresql` for it. To use a database that you already have,
leave out the second command and set the `DB_` values to yours.

### With MySQL {#published-image-mysql}

Use the commands for PostgreSQL with this database instead, and with `DB_CONNECTION=mysql` for the
Server. If you've tried PostgreSQL before, [remove it](#clean-up) first, because both use the same
names:

```bash
docker run -d --name durable-workflow-db --network durable-workflow \
  -v durable-workflow-db:/var/lib/mysql \
  -e MYSQL_DATABASE=durable_workflow \
  -e MYSQL_USER=durable_workflow \
  -e MYSQL_PASSWORD=change-me \
  -e MYSQL_RANDOM_ROOT_PASSWORD=yes \
  mysql:8.4 --log-bin-trust-function-creators=1
```

The last setting is necessary because the Server creates triggers in its database. On a managed
MySQL, set `log_bin_trust_function_creators` in its parameter group.

### With Compose {#published-image--compose}

This starts the Server with MySQL:

```bash
curl -fsSLO %%artifact.serverComposeUrl%%

export %%artifact.serverImageEnv%%
export DW_AUTH_TOKEN=dev-token

docker compose -f docker-compose.published.yml up -d --wait
```

### Remove it {#clean-up}

This removes the Server and the database from these examples, with all data:

```bash
docker rm -f durable-workflow-server durable-workflow-db
docker volume rm -f durable-workflow-quickstart durable-workflow-db
docker network rm -f durable-workflow
```

## Settings {#configuration}

All settings are environment variables. These are the ones that most installations need:

| Setting | Meaning |
| --- | --- |
| `DW_AUTH_TOKEN` | Required. The token that can do everything, until you set [tokens for each role](#authentication) |
| `DB_CONNECTION` | `sqlite`, `mysql`, `mariadb` or `pgsql` |
| `DB_HOST`, `DB_PORT`, `DB_DATABASE`, `DB_USERNAME`, `DB_PASSWORD` | Your database |
| `DW_WATERLINE_ENABLED` | `true` turns on the [web page](#operator-ui-waterline) |
| `DW_HISTORY_RETENTION_DAYS` | How long new namespaces keep finished workflows, 30 days if you don't set it |

The [settings reference](./server-config-reference.md) has all of them.

## Tokens {#authentication}

Every client and worker sends a token as `Authorization: Bearer <token>`. `dw` and
the SDKs for Go, PHP and Python take it from `DURABLE_WORKFLOW_AUTH_TOKEN`, and their workers look at
`DURABLE_WORKFLOW_WORKER_TOKEN` first. In Rust and TypeScript, your program passes the token.

With `DW_AUTH_TOKEN` alone, everybody can do everything. Before others use the Server, give each
program [only the token it needs](../deployment.md#security):

```bash
DW_WORKER_TOKEN=worker-secret      # run tasks
DW_OPERATOR_TOKEN=operator-secret  # start, signal and cancel workflows
DW_ADMIN_TOKEN=admin-secret        # namespaces and settings
```

As soon as you set one of them, `DW_AUTH_TOKEN` can't run workers any more.

## Namespaces {#namespaces}

A namespace separates the workflows of one team or application from all others. The Server creates
`default`, and everything uses it unless you say otherwise. For another one:

```bash
dw namespace:create production --description="Production workflows" --retention=90
export DURABLE_WORKFLOW_NAMESPACE=production
```

Create it before a worker or client uses it, or the Server answers `namespace_not_found`.
[Namespaces and tokens](./namespace-auth-workers.md) has the details.

## The web page {#operator-ui-waterline}

Waterline is the Server's web page. It lists your workflows and shows every step of a run. Turn it
on when you start the Server:

```dotenv
DW_WATERLINE_ENABLED=true
```

Then open `/waterline/` at the Server's address, and sign in with one of its tokens.

On your own machine without HTTPS, also set `DW_WATERLINE_COOKIE_SECURE=false`, or some browsers
forget the sign-in at once. The page is then at `http://localhost:8080/waterline/`.
[Monitoring](../monitoring.md#built-in-waterline) has more settings.

## If something doesn't work {#troubleshooting}

First look at the Server's log, for example with `docker logs durable-workflow-server`.

| Problem | Reason |
| --- | --- |
| The Server stops at the first start with `native_child_checkpoint_trigger_privilege_required` | MySQL needs [one more setting](#published-image-mysql) |
| It stops with `native_schema_upgrade_required` | The database is from an older version. [Upgrade the schema](../deployment.md#upgrading) |
| It stops because it doesn't know the database | The database is from Server 2.x, or belongs to something else. See [Moving between runtimes](./runtime-migration.md#php-server-2) |
| Every request answers 401 | The token is missing or is another one than the Server's |
| A worker gets 403 | It uses `DW_AUTH_TOKEN` although you've set one of the [tokens for each role](#authentication) |
| A workflow doesn't start to run | No worker listens on its task queue. Compare the queue in `dw workflow:list` with `dw worker:list` |
| Workers report 502 or 504 now and then | A [proxy](../deployment.md#worker-long-poll-timeout-budgets) closes their requests too early |
