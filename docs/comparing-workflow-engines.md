---
sidebar_position: 2.4
title: Compare Workflow Engines
description: How durable execution differs from Airflow, Camunda, n8n and AWS Step Functions, and how Durable Workflow compares with Temporal, Restate, DBOS and Inngest, including when to choose them instead.
tags:
  - concepts
  - evaluation
  - workflows
keywords:
  - workflow engine comparison
  - durable execution engines
  - Temporal alternative self-hosted
  - Airflow vs durable execution
  - Camunda vs workflow as code
  - Restate DBOS Inngest comparison
---

# Compare workflow engines {#compare-workflow-engines}

"Workflow engine" covers several kinds of tool that solve different problems. This
page sorts them out, then compares Durable Workflow with its closest neighbors.

We make Durable Workflow, so read this as one side's view. Every statement about
another product links to that product's own documentation, checked on
21 December 2026. Products change; follow the links before you decide.

## Which one do you need? {#choose}

| Your situation | Look at |
| --- | --- |
| Scheduled batch pipelines that move and transform data | [Airflow](#data-orchestrators) |
| Business analysts and developers share a process diagram | [Camunda](#bpmn-engines) |
| Connect SaaS apps on a visual canvas | [n8n](#visual-automation) |
| Everything runs on AWS, and you want nothing to operate | [Step Functions or Lambda durable functions](#cloud-state-machines) |
| Long-running code, with a managed cloud, an SLA or proof at very large scale | [Temporal](#temporal) |
| Long-running code as a library, using the Postgres you already run | [DBOS](#dbos) |
| Durable steps in functions that an engine calls over HTTP | [Restate](#restate) or [Inngest](#inngest) |
| Long-running code in Go, PHP, Python, Rust or TypeScript, on one server you host, over plain HTTP | Durable Workflow |
| Single background jobs | [Your job queue](./queues-vs-workflows.md#when-a-queue-is-enough) |

## Different tools that share the name {#categories}

### Data orchestrators: Airflow {#data-orchestrators}

[Airflow](https://airflow.apache.org/docs/apache-airflow/stable/index.html) describes
itself as a platform for orchestrating batch workflows. You define them as Python code,
and it brings a wide range of built-in operators, a scheduler and backfills. Its docs call
it a great fit for workflows with a clear start and end that run on a schedule.

A durable execution engine works at another scale: one run per order, per customer or per
agent. Runs start when something happens, and wait for people and other systems.

**Choose Airflow** for nightly loads, reports and training pipelines. **Choose durable
execution** when each user action starts a process of its own.

### BPMN engines: Camunda {#bpmn-engines}

[Camunda 8](https://docs.camunda.io/docs/components/concepts/processes/) runs processes
modeled in BPMN, a standard diagram notation. The diagram is what executes, and
[job workers](https://docs.camunda.io/docs/components/concepts/job-workers/) carry out its
tasks. [User tasks](https://docs.camunda.io/docs/components/modeler/bpmn/user-tasks/) bring
assignments and forms for the work that people do.

In Durable Workflow the process is code. There's no diagram to edit and no built-in task
inbox: you build the approval screen and send a [signal](./features/signals.md).

**Choose Camunda** when people who don't write code must read and change the process, or
when you need forms and task lists. Running it yourself in production needs a
[paid Enterprise license](https://docs.camunda.io/docs/reference/licenses/).

### Visual automation: n8n {#visual-automation}

[n8n](https://docs.n8n.io/) is a workflow automation tool: you connect nodes on a canvas,
[in its cloud or on your own server](https://docs.n8n.io/choose-how-to-use-n8n). Its license is
["fair-code"](https://docs.n8n.io/n8n-community-license).

**Choose n8n** to connect existing services quickly, with little code. **Choose durable
execution** when the process is part of your product, and belongs in your repository with
its tests and code review.

### Cloud state machines: AWS {#cloud-state-machines}

[AWS Step Functions](https://docs.aws.amazon.com/step-functions/latest/dg/welcome.html) is a
managed service. You describe a state machine in JSON or a visual designer, and it calls other
AWS services directly. Its
[Standard workflows](https://docs.aws.amazon.com/step-functions/latest/dg/choosing-workflow-type.html)
can run for up to a year.

[Lambda durable functions](https://docs.aws.amazon.com/lambda/latest/dg/durable-functions.html)
bring checkpoints and replay to ordinary Lambda code, with waits of up to a year.

**Choose these** if you're settled on AWS and want nothing to operate. **Choose a self-hosted
engine** if you run in several places, or want to move without rewriting your workflows.

## Durable execution engines {#durable-engines}

These are the closest neighbors. All of them record the progress of ordinary code and resume it
after a failure.

| | Where it runs | How your code connects | First-party languages | Managed service | License |
| --- | --- | --- | --- | --- | --- |
| **Durable Workflow** | One [Server](./polyglot/server.md) process with SQLite, MySQL, MariaDB or PostgreSQL | Workers poll over [HTTP and JSON](./polyglot/worker-protocol.md) | Go, PHP, Python, Rust, TypeScript | No | [MIT](https://github.com/durable-workflow/server/blob/main/LICENSE) |
| **Temporal** | [Four services](https://docs.temporal.io/temporal-service/temporal-server), which can share [one process](https://docs.temporal.io/self-hosted-guide/small-deployment), with [Cassandra, PostgreSQL or MySQL](https://docs.temporal.io/temporal-service/persistence) | Workers poll over [gRPC](https://docs.temporal.io/self-hosted-guide/server-frontend-api-reference) | [Go, Java, .NET, PHP, Python, Ruby, Rust, TypeScript](https://docs.temporal.io/encyclopedia/architecture/temporal-sdks) | [Yes](https://docs.temporal.io/evaluate/cloud) | [MIT](https://github.com/temporalio/temporal/blob/main/LICENSE) |
| **Restate** | [One binary](https://docs.restate.dev/foundations/key-concepts), alone or as a cluster, with its own storage | The server [opens a stream](https://docs.restate.dev/references/architecture) to your service | [Go, Java, Kotlin, Python, Ruby, Rust, TypeScript](https://docs.restate.dev/foundations/key-concepts) | [Yes](https://docs.restate.dev/cloud/getting-started) | [BSL 1.1](https://github.com/restatedev/restate/blob/main/LICENSE) |
| **DBOS** | [A library in your app](https://docs.dbos.dev/architecture), with Postgres | Your app talks to Postgres | [Go, Java, Python, Rust, TypeScript](https://docs.dbos.dev/) | [Conductor](https://docs.dbos.dev/production/conductor), a control plane | [MIT](https://github.com/dbos-inc/dbos-transact-py/blob/main/LICENSE) (Python library) |
| **Inngest** | Its cloud, or [one self-hosted binary](https://www.inngest.com/docs/self-hosting) with SQLite or Postgres | Inngest [calls your HTTP endpoint](https://www.inngest.com/docs/durable-execution/deploying-functions), or your app opens a WebSocket | [Go, Python, TypeScript](https://www.inngest.com/docs) | [Yes](https://www.inngest.com/docs) | [SSPL, later Apache 2.0](https://github.com/inngest/inngest/blob/main/LICENSE.md) |

Running as a single process isn't what sets Durable Workflow apart: Temporal, Restate and Inngest
can do it too. The differences are in how workers connect, which languages are covered, and who can
run it for you.

### Durable Workflow and Temporal {#temporal}

The programming model is close. Both have workflows, activities,
[signals, queries, updates](https://docs.temporal.io/encyclopedia/workflow-message-passing),
[timers](https://docs.temporal.io/workflow-execution/timers-delays) and
[child workflows](https://docs.temporal.io/child-workflows). Both replay
[deterministic workflow code](https://docs.temporal.io/workflow-definition), and both ask you to make
[activities idempotent](https://docs.temporal.io/activities). If you know one, you can read the
other.

| | Durable Workflow | Temporal |
| --- | --- | --- |
| **Worker protocol** | Documented HTTP and JSON requests | gRPC, defined in [protobuf files](https://docs.temporal.io/self-hosted-guide/server-frontend-api-reference) |
| **Adding a language** | Write an HTTP client and pass the [conformance checks](https://github.com/durable-workflow/.github/tree/main/conformance) | Generate gRPC stubs, or build on the shared [Core SDK](https://github.com/temporalio/sdk-rust) |
| **SDK internals** | Each SDK is written in its own language | The .NET, Python, Ruby and TypeScript SDKs [share a core written in Rust](https://github.com/temporalio/sdk-rust) |
| **Smallest production setup** | One container and its database. The Server creates its own tables | [One server container, PostgreSQL or MySQL, a schema tool and a UI container](https://docs.temporal.io/self-hosted-guide/small-deployment) |
| **SQLite** | Supported for a single Server | [Development and testing only](https://docs.temporal.io/self-hosted-guide/small-deployment) |
| **Scaling out** | [Two or three Servers](./deployment.md#small-clustered-deployments) sharing MySQL or PostgreSQL, to add capacity. [Failover isn't self-serve](#our-limits) | Each service scales separately, across [up to 128K shards](https://docs.temporal.io/temporal-service/temporal-server#history-shard) |
| **Managed service** | None | [Temporal Cloud](https://docs.temporal.io/evaluate/cloud), with a contractual SLA |

**Choose Temporal** when you want a managed service with an SLA, need proof at very large scale, write
Java, .NET or Ruby, or want the larger ecosystem.

**Choose Durable Workflow** when you want one server you can run beside your app, a worker protocol you
can read and debug with ordinary HTTP tools, or a worker in a language that has no SDK yet.

"Plain HTTP" has one catch. Payloads travel inside the JSON as
[Avro](./polyglot/avro-value-protocol.md) by default. The five SDKs handle that for you. A worker in
another language needs an Avro library, or you can turn on the
[JSON option](./polyglot/worker-without-sdk.md) on the Server.

### Restate {#restate}

[Restate](https://docs.restate.dev/foundations/key-concepts) sits in front of your services, passes
requests to them and journals each step. It also offers
[virtual objects](https://docs.restate.dev/foundations/services), which keep state per key and run one
writer at a time.

**Choose Restate** for durable request handling between services, or for keyed state. It can also
suspend a [function on AWS Lambda](https://docs.restate.dev/foundations/key-concepts) while it waits.
Durable Workflow can't run a worker inside a short-lived function: workers call the Server, and keep
polling.

### DBOS {#dbos}

[DBOS](https://docs.dbos.dev/architecture) is a library. It saves the progress of your functions in
Postgres, and there's no separate orchestration server.

**Choose DBOS** when one application, or a few, already use Postgres and you'd rather not run another
service. **Choose Durable Workflow** when several services in several languages share a process, or when
you need PHP.

### Inngest {#inngest}

[Inngest](https://www.inngest.com/docs) runs functions in response to events, and saves the result of
each step. It can call functions you deploy to a serverless platform.

**Choose Inngest** for event-driven steps in a serverless app, with a hosted service behind it. **Choose
Durable Workflow** when you want workers inside your own network, an MIT-licensed server, or PHP and
Rust.

## What to know about Durable Workflow first {#our-limits}

- **You run it.** There's no managed cloud and no SLA. The project is open source and
  [supported by sponsors](https://github.com/sponsors/durable-workflow).
- **It's younger than Temporal,** with a smaller ecosystem: fewer integrations, courses and answered
  questions.
- **Activities can run more than once.** They need to be
  [idempotent](./constraints/execution-guarantees.md). By default an activity gets
  [one attempt](./defining-workflows/activities.md#options), so set a retry policy if
  it should outlive its worker.
- **Workflow code must be deterministic.** See
  [Workflow constraints](./constraints/workflow-constraints.md).
- **Large payloads need a shared disk.** The Server stores
  [external payloads](./features/external-payload-storage.md) in a directory. Several Servers need one
  mount that they all share.
- **Failover isn't self-serve, even in one region.** No published Server release has passed the full
  failover test. You can run [several Servers](./deployment.md#small-clustered-deployments), but
  rehearse a failover first. Switching to a standby database is yours to set up and run.
- **One region.** Running active in several regions isn't supported. See
  [Deployment](./deployment.md).

## Test the failure, not the demo {#evaluate}

Every engine looks good on the happy path. Take one real process, build it in the two engines you like
best, and then:

1. Kill the worker in the middle of a step. What ran twice?
2. Restart the server during a long wait. Did the wait survive?
3. Deploy changed workflow code while a run is open. What happens to that run?
4. Find a stuck run. How long does it take to see why?
5. Restore the database from a backup. What did you lose?

To start with Durable Workflow, take the [Quickstart](./quickstart.md) and one of the
[workflow patterns](./workflow-patterns.md).

*Product names belong to their owners. Durable Workflow isn't affiliated with or endorsed by any of the
products on this page.*
