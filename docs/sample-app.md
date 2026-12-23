---
sidebar_position: 8
tags:
  - sample-app
  - Laravel
  - message-streams
  - Waterline
keywords:
  - sample app
  - Laravel consumer
  - AI workflow sample
  - Waterline dashboard
---

# Sample App

https://github.com/durable-workflow/sample-app

The Sample App holds standard applications, one for each language and
framework. Each app uses its language's Durable Workflow SDK against a
Durable Workflow Server, and every app implements the same order-approval
workflow, so you can compare them.

| App | Language | Framework |
| --- | --- | --- |
| [`go-laravel`](https://github.com/durable-workflow/sample-app/tree/main/apps/go-laravel) | Go | Laravel for Go |
| [`go-nethttp`](https://github.com/durable-workflow/sample-app/tree/main/apps/go-nethttp) | Go | `net/http` |
| [`php-laravel`](https://github.com/durable-workflow/sample-app/tree/main/apps/php-laravel) | PHP | Laravel |
| [`python-django`](https://github.com/durable-workflow/sample-app/tree/main/apps/python-django) | Python | Django |
| [`rust-axum`](https://github.com/durable-workflow/sample-app/tree/main/apps/rust-axum) | Rust | axum |
| [`rust-laravel`](https://github.com/durable-workflow/sample-app/tree/main/apps/rust-laravel) | Rust | Laravel for Rust |
| [`typescript-fastify`](https://github.com/durable-workflow/sample-app/tree/main/apps/typescript-fastify) | TypeScript | Fastify |

Each workflow also undoes what it has done. When the payment fails or the order
is cancelled, it releases the reserved inventory. See
[Sagas](/docs/features/sagas/).

Clone the repository or
[open it in GitHub Codespaces](https://codespaces.new/durable-workflow/sample-app?quickstart=1&ref=main),
then run an app with `scripts/dev`:

```bash
scripts/dev list           # the apps and their ports
scripts/dev python-django  # the Server, then the app and its worker
```

The Server also serves Waterline, the workflow UI, on
`http://localhost:8080/waterline/`. Sign in with the token `dev-token`.

The repository also has a [worker in bash, curl and
jq](https://github.com/durable-workflow/sample-app/tree/main/scaffold), made
with [`dw scaffold`](/docs/polyglot/cli-reference/#scaffold), to show that any
language that can speak HTTP can run workflows. It runs the same order workflow,
without a web page. It doesn't release the inventory after a failed payment or a
cancellation, because that takes an SDK. Run it with `scripts/dev scaffold`.

Each app's README lists the files to read first. The
[apps README](https://github.com/durable-workflow/sample-app/blob/main/apps/README.md)
describes the shared scenario and the contract every app implements. For a
first workflow in one SDK, use the
[Quickstart](/docs/quickstart/).
