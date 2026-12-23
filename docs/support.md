---
sidebar_position: 15
description: Where to ask questions about Durable Workflow, what you can run by yourself, commercial support, and how to sponsor the project.
---

# Support

Durable Workflow is open source under the MIT license. You don't need a contract to build with it or
to run it in production.

## Ask the community {#community-support}

- **[GitHub Discussions](https://github.com/durable-workflow/workflow/discussions)** for questions
  and ideas. Others with the same question can find the answer later.
- **[Discord](https://discord.gg/xu5aDDpqVy)** for quick questions.
- **An issue** in the [repository](https://github.com/durable-workflow) of the Server, the CLI or your
  SDK for a bug. Say which versions you use, and add the output of `dw debug workflow <workflow-id>`
  if a workflow doesn't do what you expect.

Volunteers answer, so there's no guaranteed time.

## What you can run without us {#deployment-support-boundary}

The documentation covers these fully:

- **[One Server](./deployment.md#single-node-production)** on your machine or in production, with
  Docker Compose
- **[Two or three Servers](./deployment.md#small-clustered-deployments)** with one database
- **[Kubernetes](./deployment.md#helm-chart-for-kubernetes)** with the Helm chart

Talk to us first if you need several regions, automatic failover of the database, or your own
service-level agreement. These depend on your environment, and we have no recipe that fits all.

## Commercial support {#commercial-support-optional}

The maintainer of the project offers paid help. Typical subjects:

- **Before you start:** review of your workflows and of the deployment, including its security
- **Growth:** sizing, backups, upgrades and larger installations
- **Problems:** stuck workflows, replay errors and other behavior that's hard to explain
- **Changes for you:** fixes for the version you run, and integrations with your systems

Write to **support@durable-workflow.com** and describe what you're building. We're happy to start with
a short conversation.

## Sponsors {#sponsors}

Sponsors and volunteers keep the project going. Thank you:

- <a href="https://freispace.com" target="_blank" rel="noopener sponsored">Freispace Resource Scheduling</a>
- <a href="https://translateabook.com" target="_blank" rel="noopener sponsored">Translate a Book</a>

You can join them through [GitHub Sponsors](https://github.com/sponsors/durable-workflow).
