---
title: "Moving between runtimes"
description: "Drain existing runs and move new starts between self-hosted Server deployments."
tags:
  - migration
  - operations
  - polyglot
---

# Moving between runtimes

Move new starts to the destination while existing runs finish on their source. This procedure covers independent service-mode runtimes. A history export preserves evidence; it does not transfer a live Server-sourced run. The supported [embedded-v2 import](./embedded-to-server.md#phase-e-import-eligible-embedded-v2-runs) accepts eligible embedded sources only.

## Choose the destination {#paths}

| Move | Destination preparation |
| --- | --- |
| Self-hosted Server to another self-hosted Server | Deploy the destination with its own authoritative database, payload storage and credentials. Follow the [deployment guide](../deployment.md). |
| PHP Server 2.x to the current Server | [Move from PHP Server 2.x](#php-server-2). |

## Move from PHP Server 2.x {#php-server-2}

PHP Server 2.x ended with 2.11.8 and gets no security fixes. Its image contains
a Laravel version with known vulnerabilities. Until you have moved, block all
`/storage/*` requests in front of it, and read the
[security notice](https://github.com/durable-workflow/server/blob/3f21b754418ffea5e786f2bd48481a35c92ab1a2/docs/security/retired-php-server-2026-11-13.md).

You have two ways:

- **Let it run out.** Start the current Server next to it, send new workflows
  there, and stop the old one when its last run has ended. The rest of this page
  describes that.
- **Take over its database.** `upgrade-takeover` turns the database of PHP Server
  2.11.8 into one for the current Server. It works with SQLite, MySQL 8.0 and
  PostgreSQL 17. Stop every PHP process first and make a backup, because there
  is no way back except restoring it. Rehearse on a copy. The
  [takeover guide](%%artifact.serverTakeoverRunbookUrl%%) has the commands and
  lists what is refused.

The current Server has no Redis, queue worker, scheduler or bootstrap command,
and it doesn't accept HMAC signatures. Give your clients and workers a
[token](./server.md#authentication) instead.

### Settings from Server 2.x that stop the start {#settings-that-stop-the-start}

Remove these settings from the environment before you start the current Server.
It refuses to start and names the setting when one of them has a value other
than its default. The
[Server reference](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#settings-native-refuses)
lists the accepted values.

| Area | Settings |
| --- | --- |
| Process roles | `DW_MODE`, `DW_SERVER_PROCESS_CLASS`, `DW_SERVER_TOPOLOGY_SHAPE`, `DW_TASK_DISPATCH_MODE`, `DW_V2_MULTI_NODE` |
| Sign-in | `DW_AUTH_DRIVER=signature`, `DW_AUTH_PROVIDER`, `DW_PRINCIPAL_TOKENS`, `DW_AUTH_BACKWARD_COMPATIBLE=false`, `DW_TRUST_FORWARDED_ATTRIBUTION_HEADERS` |
| Namespaces and protocol | `DW_DEFAULT_NAMESPACE`, `DW_WORKER_PROTOCOL_VERSION` |
| Activity handler mappings | `DW_EXTERNAL_EXECUTOR_CONFIG_PATH`, `DW_EXTERNAL_EXECUTOR_CONFIG_OVERLAY` |
| Task limits | `DW_WORKFLOW_TASK_MAX_*`, `DW_ACTIVITY_TASK_MAX_*`, `DW_TASK_QUEUE_ADMISSION_OVERRIDES`, `DW_QUERY_TASK_MAX_PENDING_PER_QUEUE` |
| Namespace limits | `DW_NAMESPACE_MAX_*`, `DW_NAMESPACE_HARD_MAX_*`, `DW_NAMESPACE_ADMISSION_OVERRIDES`, `DW_NAMESPACE_DURABLE_*` |
| Service limits | `DW_SERVICE_BOUNDARY_*`, `DW_MAX_NEXUS_OPERATIONS_PER_CALLER`, `DW_MAX_OPERATION_NAME_LENGTH` |
| Storage | `DW_EXTERNAL_PAYLOAD_S3_BUCKET`, `DW_STORAGE_CONNECTION`, `DW_SERIALIZER`, `DW_V2_LEGACY_SCHEDULE_STORAGE_TIMEZONE`, `DW_WORKFLOW_MEMO_MIGRATION_RECOVERY` |
| Worker compatibility | `DW_V2_NAMESPACE`, `DW_V2_CURRENT_COMPATIBILITY`, `DW_V2_SUPPORTED_COMPATIBILITIES`, `DW_V2_COMPATIBILITY_*`, `DW_V2_PIN_TO_RECORDED_FINGERPRINT`, `DW_V2_FLEET_VALIDATION_MODE` |
| Engine and metrics | `DW_V1_ENABLED`, `DW_V2_LIMIT_COMMAND_BATCH_SIZE`, `DW_V2_TASK_REPAIR_REDISPATCH_AFTER_SECONDS`, `DW_V2_TASK_REPAIR_SCAN_LIMIT`, `DW_V2_TASK_REPAIR_FAILURE_BACKOFF_MAX_SECONDS`, `DW_METRICS_PROMETHEUS_*`, `DW_METRICS_WORKFLOW_TASK_FAILURE_TYPE_LIMIT`, `DW_EXPOSE_PACKAGE_PROVENANCE` |

### Moving a PHP Server 2.x mapping {#moving-a-php-server-2x-mapping}

Remove `DW_EXTERNAL_EXECUTOR_CONFIG_PATH` and
`DW_EXTERNAL_EXECUTOR_CONFIG_OVERLAY` before you start the native Server. To
keep the HTTPS endpoint, move it to a service-call carrier:

- Copy the carrier into the carriers file. Carriers and `auth_refs` use the
  same field names as in `durable-workflow.external-executor.config`. Add
  `namespaces`, and set `auth_ref` on the carrier itself, because the
  carriers file has no `defaults`, `mappings` or overlays.
- Use an `env`, `token_file` or `hmac_sha256` auth reference. The native
  Server refuses `profile`, `mtls` and `signed_headers`.
- Publish a service operation for each former mapping. Put the mapping's
  `handler` in the operation's `handler_binding`, and call the operation from
  the workflow instead of scheduling an activity.

The endpoint keeps receiving an `external-task-input` envelope and returning
an `external-task-result` envelope.

### Moving a Helm release {#moving-a-helm-release}

Chart 5.12.0 is the last chart that can run PHP Server 2.x with
`runtime: php`. Move the release to the current Server on chart 5.x first,
then upgrade to chart 6.

## Prepare both runtimes {#prepare}

Record each source endpoint, namespace, workflow instance and run ID, task queue, workflow/activity type and payload-store dependency. Preserve a tested recovery path for self-hosted storage. Verify the actual destination release and capabilities, role credentials, worker registrations and advertised types.

## Switch new starts in small groups {#cutover}

1. Run the destination and its workers beside the source. Complete a uniquely identified canary with representative activities and results. Keep its side effects isolated from real business work.
2. Inventory every start producer: application calls, schedules, webhook/bridge adapters and service calls. Choose a cutover point for one workflow family. Coordinate schedule pauses and destination registration so both runtimes do not start the same occurrence.
3. Route that family’s new starts to the destination. Keep an application-owned record of which endpoint and namespace accepted each workflow. Reusing a business key on another runtime does not provide cross-runtime deduplication.
4. Keep signals, approvals, updates, queries, cancellation and result/history reads pointed at the runtime owning the run. Keep source workers, queues, timers, credentials and payload access available. Changing a client URL does not move accepted work or its activity leases.
5. Check outcomes and failures before moving the next family. If a start has an uncertain transport outcome, resolve it at the original runtime before submitting it elsewhere. A long-lived run that never reaches terminal state has not drained.

## Preserve evidence before retirement {#preserve-evidence}

Export the history you must retain, including every required continuation run, original payload bytes and codecs. Check completeness and integrity with a compatible consumer, and retain the exact producer identity. [History export and replay guidance](../testing.md#service-sdk-replay) explains the separate checks. Audit exports do not make Server-sourced runs eligible for live import.

Use the producer actually serving the export. Core 2.11.4 alone does not qualify Server, bundled CLI, SDK HTTP exports. Follow the separate [Server HTTP producer/image qualification](https://github.com/durable-workflow/server/issues/692). Old lossy bundles remain invalid. Do not change numbers or checksums to force acceptance, and do not destroy the authoritative source while required evidence is unavailable or unverifiable.

## Retire the source last {#retire-source}

Confirm that no source-owned nonterminal runs remain across every relevant namespace and all list pages. Include waiting parents/children and runs created by remaining start producers. A healthy endpoint, an empty first page or unavailable metrics does not prove zero open work. Confirm that no callers, callbacks or workers still depend on the source and that required archives are readable.

Deprovisioning removes active runtime data and credentials and is not pause/resume.

## Roll back routing without moving runs {#rollback}

Route future starts back only to a healthy, compatible source. Runs already accepted by the destination remain destination-owned and need its workers and command routing until terminal. Preserve both ownership records and prevent duplicate starts. Do not restore old source storage over newer accepted state or resume a second live copy of a run.
