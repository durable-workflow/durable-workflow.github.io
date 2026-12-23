---
sidebar_position: 5
title: SDK environment variables
description: The environment variable names that the Go, PHP, Python, Rust and TypeScript SDKs and their framework integrations read for the Server URL, credentials, namespace and task queue.
tags:
  - Go
  - PHP
  - Python
  - Rust
  - TypeScript
  - config
  - reference
keywords:
  - DURABLE_WORKFLOW_SERVER_URL
  - DURABLE_WORKFLOW_AUTH_TOKEN
  - DURABLE_WORKFLOW_NAMESPACE
  - DURABLE_WORKFLOW_TASK_QUEUE
  - SDK environment variables
---

# SDK environment variables {#sdk-environment-variables}

Every first-party SDK and framework integration uses the same environment
variable names to connect to Server. Set these names once and any Durable
Workflow application can read them, whatever its language.

| Setting | Variable | Default |
| --- | --- | --- |
| Server URL | `DURABLE_WORKFLOW_SERVER_URL` | `http://localhost:8080` in the framework integrations |
| Shared token | `DURABLE_WORKFLOW_AUTH_TOKEN` | none |
| Client token | `DURABLE_WORKFLOW_CLIENT_TOKEN` (optional) | `DURABLE_WORKFLOW_AUTH_TOKEN` |
| Worker token | `DURABLE_WORKFLOW_WORKER_TOKEN` (optional) | `DURABLE_WORKFLOW_AUTH_TOKEN` |
| Namespace | `DURABLE_WORKFLOW_NAMESPACE` | `default` |
| Task queue | `DURABLE_WORKFLOW_TASK_QUEUE` | the SDK's or integration's default |

The Server URL is the bare origin, such as `https://workflow.example.com`. The
SDKs add the `/api` path themselves.

## How values resolve {#resolution}

- Configuration passed in code always wins over the environment.
- An empty value counts as unset.
- `DURABLE_WORKFLOW_AUTH_TOKEN` is one credential for both roles. Set
  `DURABLE_WORKFLOW_CLIENT_TOKEN` for the processes that start and inspect
  workflows, and `DURABLE_WORKFLOW_WORKER_TOKEN` for the processes that poll for
  tasks, when each role has its own credential. A role-specific token overrides
  the shared token for that role only.
- Each process needs only the credential for its role. A web process can run
  without the worker token.

## Which SDKs read them {#sdk-support}

| SDK | Reads the environment | Earliest release with these names |
| --- | --- | --- |
| Go | The [Laravel Go integration](./go.md#laravel-go). The core SDK reads no environment: pass the values to `client.Config` and `worker.Config`. | Laravel Go integration v0.10.0 |
| PHP | The [Laravel bridge](./php.md#laravel-and-symfony-bridges) through its published `config/durable-workflow.php`. A framework-neutral `Client` reads no environment. | PHP SDK 3.51.0 |
| Python | [`Client.from_env()`](https://python.durable-workflow.com/guides/client/#settings-from-the-environment) and `EnvironmentConfig.from_env()`. Constructing `Client(...)` directly reads no environment. | Python SDK 2.44.0 |
| Rust | The [`durable-workflow-laravel` integration](./rust-coming-from-laravel-workflows.md). The core SDK reads no environment: pass the values to `Client::builder`. | `durable-workflow-laravel` 0.7.0 |
| TypeScript | None. Pass the values to `Client` and `Worker`, reading these names from `process.env` or your runtime's equivalent if you want them. | Not applicable |

A PHP Laravel application whose `config/durable-workflow.php` was published by
an earlier SDK release keeps reading the names it was published with.
Republish the configuration, or copy its `runtime_url` and `namespace` entries
from the package configuration.

## Accepted aliases {#aliases}

Earlier releases read some settings under other names. They are still accepted.
When both are set, the name in the table above wins.

| Variable | Accepted alias |
| --- | --- |
| `DURABLE_WORKFLOW_SERVER_URL` | `DURABLE_WORKFLOW_RUNTIME_URL` |
| `DURABLE_WORKFLOW_AUTH_TOKEN` | `DURABLE_WORKFLOW_TOKEN` |
| `DURABLE_WORKFLOW_NAMESPACE` | `DURABLE_WORKFLOW_RUNTIME_NAMESPACE` |

These are the names read by applications and workers. The Server's own
`DW_*` settings are listed in the [Server Config Reference](./server-config-reference.md),
and the `dw` CLI's settings in the [CLI guide](./cli.mdx#configure).
