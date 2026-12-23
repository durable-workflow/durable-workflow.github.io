---
sidebar_position: 13.5
title: Multi-Node Checklist
description: What to check before you run more than one Durable Workflow Server node, including the shared payload volume, schedule throughput and per-node limits.
tags:
  - server
  - deployment
  - operations
---

# Multi-Node Checklist

Read this before you run a second Server node. More nodes keep the API up when
one node stops. They don't start schedules faster, and they need one payload
volume that every node can reach.

If one node meets your needs, stay with the
[single-node setup](./deployment.md#single-node-production).

## Before you add a node {#before-you-add-a-node}

| Check | If you skip it | Reference |
| --- | --- | --- |
| Every node uses one external MySQL or PostgreSQL database. | SQLite serves one node only. | [Small clusters](./deployment.md#small-clustered-deployments) |
| Every node mounts the same volume at `/app/storage`. | A node can't read external payloads that another node stored. | [Check the volume](#check-the-payload-volume) |
| Every node has the same `DW_AUTH_TOKEN`, role tokens and `DW_SERVER_KEY`. | A token works on one node and fails on another. With different server keys, one node refuses the page token that another node gave for a list of schedules. | [Tokens](./polyglot/server-config-reference.md#authentication), [server key](./polyglot/server-config-reference.md#server-identity-and-mode) |
| Every node has its own `DW_SERVER_ID`. It defaults to the host name. | You can't tell which node answered. | [Server config](./polyglot/server-config-reference.md#server-identity-and-mode) |
| The database allows four connections for each node, including nodes that overlap during an upgrade. | Nodes fail to connect during an upgrade. | [Connection budgets](./deployment.md#sql-connection-budgets) |
| The load balancer checks `GET /api/ready` and allows long polls. It doesn't need sticky sessions. | Traffic reaches a node that has lost its database, or idle polls are cut off. | [Poll timeouts](./deployment.md#worker-long-poll-timeout-budgets) |
| You have a plan for releases that change the database schema. | Those upgrades stop every node, so more nodes don't avoid the downtime. | [Rolling upgrades](./rolling-upgrades.md) |

## Check the payload volume {#check-the-payload-volume}

The Server stores [external payloads](./features/external-payload-storage.md)
as files, and `local` is its only storage driver. Workers can reach any node
through the load balancer, so every node must see the same files. If your
platform can't share a volume between nodes, run one node.

`dw storage:test` doesn't check this. It tests only the node that answers, so
it passes on every node even when each one has its own volume. Write a file on
one node and look for it on each of the others:

```bash
docker exec server-a touch /app/storage/shared-check
docker exec server-b ls /app/storage/shared-check
docker exec server-a rm /app/storage/shared-check
```

If the second command says that there is no such file, the nodes don't share a
volume. If a namespace's storage policy names another directory with `--uri`,
check that directory as well.

Without a shared volume, a payload that one node stored can't be fetched
through another. The other node answers `404` with
`external_payload_not_found`, or `409` with
`external_payload_storage_binding_unavailable`.

On Kubernetes, the [Helm chart](./deployment.md#helm-chart-for-kubernetes)
refuses to run more than one replica until you set
`native.storage.existingClaim`. The claim must allow `ReadWriteMany` access.

## What more nodes don't speed up {#what-more-nodes-dont-speed-up}

**Schedules.** Every node looks for due schedules, but only one node at a time
can start them. In our test on Server 3.73.0 with PostgreSQL 17, one node
started about 90 schedules a second and three nodes together started about 54.
Each schedule still started once per occurrence. If many schedules are due at
the same moment, spread their times out. See
[Pass size and bursts](./features/schedules.md#pass-size-and-bursts).

**Timers.** Each node handles timers and schedules in the same loop. While a
node is working through many due schedules, the timers it would fire wait.

**Waking a worker.** A worker that polls the node where new work arrives gets
it at once. On any other node, the poll finds the work at its next database
read, normally within 250 ms.

## What each node counts for itself {#what-each-node-counts-for-itself}

These limits aren't shared, so the total for the cluster grows with the number
of nodes:

- **Waiting polls.** `DW_WORKER_LONG_POLL_MAX_CONCURRENT` and
  `DW_QUERY_TASK_POLL_MAX_CONCURRENT` limit one node.
- **Failed sign-ins.** Each node counts the failures from one client address
  and answers `429` after 30 in a minute. `DW_AUTH_FAILURE_LIMIT` changes the
  number. Behind a load balancer, set `DW_TRUSTED_PROXIES` to its address.
  Otherwise, all clients share one count, because the node sees only the load
  balancer.

## What the whole Server shares {#what-the-whole-server-shares}

A workflow ID belongs to one namespace on the whole Server, however many nodes
you run. If another namespace already uses the ID, the start is refused with
`workflow_id_reserved_in_namespace`. If several teams share a Server, give
their IDs different prefixes. See
[Choosing a caller-supplied ID](./defining-workflows/starting-workflows.md#choosing-a-caller-supplied-id).

## See also {#see-also}

- [Small clustered deployments](./deployment.md#small-clustered-deployments)
- [Discover What a Server Supports](./polyglot/discover-server-support.md)
- [Monitoring](./monitoring.md)
