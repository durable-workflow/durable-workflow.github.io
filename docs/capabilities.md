---
sidebar_position: 2
title: What Each SDK Supports
description: The features that all five Durable Workflow SDKs have, the ones that differ, and the language versions each SDK needs.
tags:
  - capabilities
  - compatibility
  - polyglot
keywords:
  - Durable Workflow capabilities
  - Go PHP Python Rust TypeScript SDK
  - workflow engine feature matrix
---

import SdkSupport from '@site/src/components/SdkSupport';

# What Each SDK Supports {#capability-index}

The five SDKs use the same Server, and a workflow in one language can call activities and workflows
in another. Most features exist in all of them.

## What you need {#supported-installable-channels}

| SDK | Runs with |
| --- | --- |
| [Go](./polyglot/go.md) | Go 1.26 or newer |
| [PHP](./polyglot/php.md) | PHP 8.1 or newer. For Laravel 12, PHP 8.2 or newer, and for Laravel 13, PHP 8.3 or newer |
| [Python](./polyglot/python.md) | Python 3.10 or newer |
| [Rust](./polyglot/rust.md) | Rust 1.89 or newer |
| [TypeScript](./polyglot/typescript.md) | Node.js 22.18 or newer, Bun, or Deno. The client also runs on Cloudflare Workers and in browsers |

[Which Versions Work Together](./compatibility.md) has the current version of each.

## In all five SDKs {#capability-and-sdk-floors}

| | |
| --- | --- |
| **Steps** | [Activities](./defining-workflows/activities.md) with retries and timeouts, [child workflows](./features/child-workflows.md), [several steps at once or a race between two](./features/concurrency.md), [side effects](./features/side-effects.md) |
| **Waiting** | [Timers](./features/timers.md), [conditions](./features/condition-waits.md), [schedules](./features/schedules.md) |
| **Messages** | [Signals](./features/signals.md), [queries](./features/queries.md), [updates](./features/updates.md), [message streams](./features/message-streams.md) |
| **When things go wrong** | [Cancellation](./features/cancel-and-terminate.md) with cleanup, [sagas](./features/sagas.md), [repair and redrive](./failures-and-recovery.md) |
| **Long-lived workflows** | [Version markers](./features/versioning.md), [continue-as-new](./features/continue-as-new.md), [build IDs](./polyglot/worker-build-id-rollout.md#build-ids) |
| **Data** | [Search attributes](./features/search-attributes.md), [memos](./features/memo.md), [large values](./features/external-payload-storage.md), [encryption](./polyglot/payload-protection.md) |
| **Tests** | [Replay of recorded runs](./testing.md#service-sdk-replay), and tests against `dw server:start-dev` |

## Where they differ {#differences}

These features came later or must be turned on:

<SdkSupport features="local_activities worker_sessions sticky_execution update_validators service_calls timeout_cleanup_on_start" />

| | Go | PHP | Python | Rust | TypeScript |
| --- | --- | --- | --- | --- | --- |
| [Workflow streams](./polyglot/workflow-streams.md) | Yes | Yes | Yes | Yes | Yes |
| Run a workflow [in a test without a Server](./testing.md) | Yes | Yes | Yes | Yes | Yes |
| Read the time in a workflow | Yes | Yes | Yes | Yes | Yes |
| Register [search attributes](./features/search-attributes.md) | With `dw` | Yes | Yes | With `dw` | With `dw` |

If a feature needs a recent version, its page says which one. A program can also
[ask the Server](./compatibility.md#ask-the-server) what it supports.
