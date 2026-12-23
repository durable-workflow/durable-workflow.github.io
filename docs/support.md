---
sidebar_position: 15
---

# Support

Durable Workflow is an open-source project and is free to use under the MIT license. You do not need a commercial agreement to run it, ship it, or build production systems with it.

## Community Support

The primary way to get help with Durable Workflow is through the community. Community support is best for public questions, design discussion, bug reports, and shared operational patterns.

This is the best place for:

- Usage questions
- Workflow modeling advice
- Help understanding determinism and replay
- Sharing ideas and patterns
- Reporting bugs or unexpected behavior

### GitHub Discussions

GitHub Discussions is the preferred place for longer-form questions, design discussions, and issues that may benefit others.

https://github.com/durable-workflow/workflow/discussions

### Discord

Discord is best for:

- Quick questions
- Informal discussion
- Early feedback
- Community collaboration

https://discord.gg/xu5aDDpqVy

Community support is provided on a best-effort basis and is often sufficient for development, experimentation, and many production use cases.

## What you can run without us {#deployment-support-boundary}

The documentation covers these fully:

- **[One Server](./deployment.md#single-node-production)** on your machine or in production, with
  Docker Compose
- **[Two or three Servers](./deployment.md#small-clustered-deployments)** with one database
- **[Kubernetes](./deployment.md#helm-chart-for-kubernetes)** with the Helm chart

Talk to us first if you need several regions, automatic failover of the database, or your own
service-level agreement. These depend on your environment, and we have no recipe that fits all.

## Commercial Support (Optional)

For teams that need additional assurance or maintainer-level expertise, commercial support and consultancy are available.

Using Durable Workflow does **not** require a commercial agreement, and all functionality remains fully open source regardless of whether commercial support is used.

Commercial support is intended for teams running Durable Workflow in production systems where correctness, upgrade safety, deployment topology, and long-running execution semantics matter.

## What Commercial Support Covers

Commercial support engagements are led by the project maintainer and typically include:

- **Production deployment planning**  
  Guidance on choosing between single-node, narrow small-cluster, Kubernetes, and support-led deployment models, including database, shared storage, reverse proxy, load balancer, and worker topology.

- **Sizing, reliability, and upgrade planning**  
  Help with capacity assumptions, backup and restore strategy, bootstrap and migration order, rollout safety, and operational runbooks.

- **Security review**  
  Assistance with role-scoped credentials, network exposure, internal versus public endpoints, TLS termination, and access boundaries for operators and workers.

- **Workflow architecture & design reviews**  
  Guidance on modeling workflows correctly, including activity boundaries, signals, inbox/outbox usage, and long-running execution patterns.

- **Determinism & replay safety guidance**  
  Help identifying and avoiding non-deterministic behavior, replay issues, and subtle correctness problems that can surface over time.

- **Upgrade & versioning strategy**  
  Assistance with safe upgrades, workflow versioning, and determining when patterns like `continue-as-new` are required.

- **Debugging complex workflow behavior**  
  Support with diagnosing stuck workflows, unexpected loops, signal handling issues, and other hard-to-reason-about runtime behavior.

- **Backports & patches**  
  Access to fixes and backports for supported versions to help avoid maintaining private forks.

- **Custom integrations (by arrangement)**  
  Help integrating Durable Workflow with existing systems such as chat platforms, approval systems, internal APIs, or observability tooling.

## Who Commercial Support Is For

Commercial support is typically a good fit if you are:

- Running Durable Workflow in **production**
- Deploying the standalone server for **multiple teams or services**
- Building **long-running or human-in-the-loop workflows**
- Designing a **clustered, provider-specific or customized Kubernetes/Helm, active/passive or active/active multi-region, or self-hosted automatic-failover topology** beyond the proven single-region operating envelope
- Operating in an environment where **correctness and upgrade safety matter**
- Looking for **maintainer-level expertise** rather than generic consulting
- Wanting to avoid forks and long-term maintenance risk

## Contact

To discuss commercial support or consultancy, please contact:

**support@durable-workflow.com**

We’re happy to start with a short introductory conversation to understand your use case and determine next steps.
