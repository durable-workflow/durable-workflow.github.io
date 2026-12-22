---
title: Avro JSON 与仅限严格 JSON 的 Worker
sidebar_label: Avro JSON Worker
description: 运行以 Avro JSON 而非二进制 Avro 读写负载的轻量 Worker，以及永远不会收到二进制负载的严格 Worker。
tags:
  - worker-protocol
  - external-workers
  - polyglot
keywords:
  - Avro JSON Worker
  - 仅 JSON Worker
  - 严格 Worker
  - 无需 Avro 库的 Worker
---

# Avro JSON 与仅限严格 JSON 的 Worker {#avro-json-and-strict-json-only-workers}

Durable Workflow 中的每个负载都是固定 [Avro Value schema](/docs/polyglot/avro-value-protocol/) 的一个值。官方 SDK 以二进制 Avro 收发它，即 `{"codec":"avro","blob":"…"}`，除非它们[选择启用 Avro JSON](#first-party-sdks)。轻量 Worker（例如用没有 Avro 库的语言编写的脚本）可以改用以 Avro JSON 写出的相同值：

```json
{"codec": "avro-json", "value": {"value": {"durable_workflow.protocol.StringValue": {"string": "Ada"}}}}
```

原生 Server 3.55.0 及更高版本支持两类这样的 Worker：

- **选择启用的 Worker** 请求 Avro JSON 并写入 Avro JSON。响应无法转换时，Server 会发送二进制，因此这类 Worker 仍须能够解码二进制 Avro。
- **严格 Worker** 永远不会收到二进制 Avro。Server 要么向它发送 Avro JSON，要么什么也不发送，把任务留给能读取二进制的 Worker。严格 Worker 完全不需要 Avro 库。

两种情况下，存储、历史、导出和重放都保持二进制。Server 在 HTTP 边界进行转换，并存储与 SDK 写入相同的字节，每个映射都保持其写入方发送的顺序。参见[映射顺序](#map-order)。

## 用 `dw scaffold` 生成脚本 {#dw-scaffold}

要得到一个严格 Worker，最快的方法是让 `dw` 2.39.0 或更高版本来编写，可以选择 bash，也可以选择只用标准库的 Python：

```bash
dw scaffold worker --lang=python --kind=activity --type=greet --queue=demo
dw scaffold worker --lang=bash --kind=workflow --type=greeting --queue=demo
dw scaffold client --lang=python --type=greeting --queue=demo
```

你只需编辑一个函数 `handle()`。脚本的其余部分遵循本页的规则：以严格 Worker 的身份注册，每次注册都检查确认，在活动运行期间续租，并且每次需要重新注册时都等待更长的时间。这些脚本需要原生 Server 3.74.0 或更高版本，并打开下文的设置；`dw server:start-dev` 中这些设置已经打开。如果有设置未打开，脚本会指出是哪一项。所有选项参见[不使用 SDK 的 Worker 和客户端](/docs/polyglot/cli-reference/#scaffold)。

如果要用其他语言编写 Worker，或想了解这些脚本为什么这样做，请继续阅读。

## 开关与能力 {#switches-and-capabilities}

每个开关都是原生 Server 的启动设置，默认关闭，接受 `true`、`false`、`1` 或 `0`。任何其他值都会导致拒绝启动；开关已打开而其依赖的开关未打开时，同样拒绝启动。

| 设置 | 起始版本 | 启用的内容 | 依赖 |
| --- | --- | --- | --- |
| `DW_AVRO_JSON_ACTIVITY_ARGUMENTS_ENABLED` | 3.43.0 | 在临时活动轮询中以 Avro JSON 发送活动的 `task.arguments`。 | — |
| `DW_AVRO_JSON_ACTIVITY_WORKER_INPUT_ENABLED` | 3.55.0 | 活动 Worker 写入的内容可使用 Avro JSON：完成请求的 `result`、失败请求的 `failure.details` 以及心跳的 `details`。 | — |
| `DW_AVRO_JSON_STRICT_ACTIVITY_WORKERS_ENABLED` | 3.55.0 | 严格活动 Worker。 | 上面两个活动开关 |
| `DW_AVRO_JSON_WORKFLOW_WORKER_INPUT_ENABLED` | 3.55.0 | 工作流 Worker 写入的每个负载都可使用 Avro JSON：工作流任务完成和检查点命令、活动续接的结果和命令，以及查询的 `result_envelope`。 | — |
| `DW_AVRO_JSON_WORKFLOW_TASK_RESPONSES_ENABLED` | 3.55.0 | 以 Avro JSON 发送工作流任务响应中的每个负载：轮询、历史页、查询和更新验证任务、附带轮询以及续接历史。 | `DW_AVRO_JSON_WORKFLOW_WORKER_INPUT_ENABLED` |
| `DW_AVRO_JSON_STRICT_WORKFLOW_WORKERS_ENABLED` | 3.55.0 | 严格工作流 Worker。 | 上面两个工作流开关 |

Worker 通过 `POST /api/worker/register` 的 `capabilities` 数组中的扁平标志选择启用：

| 标志 | 含义 |
| --- | --- |
| `avro_json_activity_arguments_v2` | 以 Avro JSON 发送活动参数，每个映射都按存储顺序。与临时投递契约 `activity_delivery_release_v1` 一起使用。 |
| `avro_json_workflow_task_responses_v2` | 以 Avro JSON 发送工作流任务响应，每个映射都按存储顺序。 |
| `avro_json_activity_arguments_v1`、`avro_json_workflow_task_responses_v1` | 相同的投影，来自早于版本 2 的 Server。 |
| `avro_json_strict_v1` | 永不向此 Worker 发送二进制 Avro。 |

写入不需要标志：输入开关打开后，Server 接受任何已认证 Worker 在这些成员中使用 `avro-json` 封装。开关打开且强制身份验证时，集群发现（`GET /api/cluster/info`）在 `capabilities` 下通告 `avro_json_activity_worker_input_v1` 和 `avro_json_workflow_worker_input_v1`，在 `worker_protocol.server_capabilities` 下通告 `avro_json_activity_arguments` 和 `avro_json_workflow_task_responses` 描述符。通告版本 2 的 Server 也会通告版本 1，Worker 仅在其描述符已被通告时才列出版本 2 标志。严格模式没有发现成员，注册响应是 Worker 唯一可以依赖的答复。

### 客户端输入 {#client-input}

其他开关允许发送信号、更新和流消息的客户端使用 Avro JSON。它们与 Worker 开关相互独立，彼此之间也相互独立。

| 设置 | 起始版本 | 路由和成员 | 发现成员 |
| --- | --- | --- | --- |
| `DW_AVRO_JSON_SIGNAL_INPUT_ENABLED` | 3.53.0 | `POST /api/workflows/{id}/signal/{name}` 上的 `input` | `avro_json_signal_input_v1` |
| `DW_AVRO_JSON_SELECTED_RUN_SIGNAL_INPUT_ENABLED` | 3.54.0 | `POST /api/workflows/{id}/runs/{runId}/signal/{name}` 上的 `input` | `avro_json_selected_run_signal_input_v1` |
| `DW_AVRO_JSON_SIGNAL_WITH_START_INPUT_ENABLED` | 3.54.0 | `POST /api/workflows/{id}/signal-with-start/{name}` 上的 `signal_input`。启动 `input` 仍为二进制。 | `avro_json_signal_with_start_input_v1` |
| `DW_AVRO_JSON_UPDATE_INPUT_ENABLED` | 3.56.0 | `POST /api/workflows/{id}/update/{name}` 和 `POST /api/workflows/{id}/runs/{runId}/update/{name}` 上的 `input` | `avro_json_update_input_v1` |
| `DW_AVRO_JSON_MESSAGE_STREAM_INPUT_ENABLED` | 3.56.0 | `POST /api/workflows/{id}/message-streams/{stream}/messages` 上的 `input` | `avro_json_message_stream_input_v1` |

每个发现成员仅在其开关打开且强制身份验证时才出现在 `capabilities` 下。否则，请在该路由上发送二进制 Avro。调用方必须以操作员或管理员身份认证。`none` 认证驱动会得到 `403 avro_json_requires_identity`。

- **键。** 信号和更新需要 `request_id`。流消息以其 `message_id` 为键。
- **拒绝。** 格式错误、名称重复和成员重复的输入会在写入任何内容之前以 `422` 拒绝。
- **重试。** 信号和更新比较类型化的值，因此以任一编码、任意映射顺序进行的重试都会返回原始回执。流消息比较存储的字节：映射顺序相同的 Avro JSON 与二进制是同一条消息，但同一映射在同一 `message_id` 下使用其他顺序，则无论哪种编码都返回 `409 message_identity_conflict`。
- **带启动信号。** 键涵盖信号名称、类型化的信号参数和工作流类型，不包含启动输入。使用其他启动输入的重试会返回原始回执，运行保留其最初的输入。若要进行不同的启动，请使用新的 `request_id`。

## 映射顺序 {#map-order}

映射的存储顺序就是其写入方发送的顺序，两种编码都是如此。二进制 blob 按发送原样存储。Avro JSON 存储时，每个映射的条目按 JSON 对象成员的顺序排列，每一层深度都是如此。每个 Avro JSON 响应都按存储的二进制中条目的顺序写出每个映射的成员。

因此，记录副作用或本地活动结果 `{"b": 1, "a": 2}` 的工作流，在每次重放时都先读到 `b`，无论经由二进制 Worker 还是 Avro JSON Worker。一次运行可以在两者之间切换，例如在混合集群中或回滚之后，其映射仍保持同一顺序。

- **读取。** 按收到的顺序保留成员。Python 的 `json` 模块和 PHP 的 `json_decode` 都是如此。把 Avro JSON 转换回二进制的 Worker 按该顺序写入成员，就能得到存储的字节。
- **写入。** 按映射自身的顺序发送成员，不要排序。
- **版本 2。** `avro_json_workflow_task_responses_v2` 和 `avro_json_activity_arguments_v2` 描述符是 Server 对此顺序的承诺，双向有效。描述符被通告时，请注册版本 2 标志。Native 3.56.0 及之前的 Server 以 UTF-8 键顺序写入 Avro JSON 输入，因此在这些 Server 上，映射保持插入顺序的 Worker 应把它在进程内读回的值（例如副作用和本地活动的结果）以二进制写入。
- **普通 JSON。** 这一顺序适用于负载封装。`GET /api/workflows/{id}` 的普通 JSON `output` 会按排序后的顺序显示映射的键。
- **重试。** 重试必须按第一次请求的顺序发送其映射：流消息和工作流任务完成请求比较存储的字节。

## 三道关卡 {#three-gates}

只有三道关卡全部满足时，Worker 才会收到 Avro JSON 或被视为严格 Worker：

1. **该接口的 Server 开关**已打开。
2. **Worker 已通过身份验证**，使用 worker、operator 或 admin 凭据。使用 `none` 身份验证驱动时不进行任何转换，严格注册也会被拒绝。
3. **注册记录为当前实例存储了该标志**，且请求在 JSON 请求体中携带该注册的 `registration_token`。不带令牌的请求以二进制答复，严格 Worker 不带令牌的轮询会被拒绝。

除此之外，没有任何东西能授予这种权限：请求头、发现结果、保存的轮询回执或能力摘要都不能。

## 注册严格 Worker {#registering-a-strict-worker}

严格注册需要哪些标志，取决于它运行的内容：

| 注册列出的类型 | 标志 |
| --- | --- |
| 仅活动类型 | `avro_json_strict_v1`、`avro_json_activity_arguments_v2`（或 `_v1`）、`activity_delivery_release_v1` |
| 仅工作流类型 | `avro_json_strict_v1`、`avro_json_workflow_task_responses_v2`（或 `_v1`） |
| 两者都有 | 全部四个标志，且两个严格开关都已打开 |

早于版本 2 的 Server 会以 `missing_capability` 拒绝只列出版本 2 标志的严格注册，因此 Worker 绝不会轮询可能对映射排序的 Server。

只有当 Server 能在该类 Worker 使用的每条路由上兑现承诺时，才会接受严格注册。否则 Server 返回 `409` 和 `reason: "avro_json_strict_unavailable"`，不写入任何注册，并在 `detail` 中指明原因：

| `detail` | 条件 |
| --- | --- |
| `strict_switch_off` | 注册所需的严格开关未打开。 |
| `identity_required` | 正在使用 `none` 身份验证驱动。 |
| `workflow_phase_reserved` | 注册列出了工作流类型，但只打开了活动严格开关。 |
| `missing_capability` | 缺少上表中的某个标志。 |
| `task_delivery_offers_unsupported` | 标志中包含 `task_delivery_offers`。Offer 以二进制投递。 |
| `worker_sessions_unsupported` | 能力清单声明支持 `worker_sessions`。会话投递没有 Avro JSON 形式。 |

被接受的注册响应带有严格确认。只打开活动严格开关时，确认如下：

```json
{"avro_json_strict": {"capability": "avro_json_strict_v1", "version": 1, "phase": "activity"}}
```

打开工作流严格开关时，确认为版本 2。注册列出了工作流类型时 `phase` 为 `workflow`，否则为 `activity`；`phases` 列出此 Server 支持的每个阶段：

```json
{"avro_json_strict": {"capability": "avro_json_strict_v1", "version": 2, "phase": "workflow", "phases": ["activity", "workflow"]}}
```

**响应未带此确认时不要轮询**，且 `capability` 必须等于 `avro_json_strict_v1`。每次注册都要检查，包括 Server 重启或滚动部署后的重新注册。响应中的 `capabilities` 列表不是确认：每个 Server 都会回传它存储的标志，包括从未听说过严格模式、会发送二进制的旧版 Server。旧版 Server 不会发送 `avro_json_strict` 成员，因此遵循此规则的 Worker 会在任何二进制负载到达之前停下。

## 严格 Worker 可以预期的行为 {#what-a-strict-worker-can-expect}

**永不发送二进制**。每个答复中的每个负载都是 `{"codec":"avro-json","value":…}`。Worker 仍应读取每个负载的 `codec`。如果某个负载是二进制（例如降级之后），Worker 不得解码它。请检查 `codec`，而不是检查是否存在 `blob` 键，因为你自己数据中的映射也可能有同名的键。Worker 应通过 `POST /api/worker/activity-tasks/{task_id}/release` 释放活动投递（无需负载），然后停止轮询。

**放弃投递，而不是失败**。严格 Worker 无法读取的任务不会投递给它。Server 把投递退回队列，不消耗尝试次数，任务保持待处理状态，同一队列上任何能处理二进制的 Worker 都可以接手。严格模式绝不会让用户工作失败、重试、超时或丢失。任务的常规截止时间仍然适用，与没有 Worker 轮询的任务相同。

- **临时性**放弃投递（编解码器争用、权限读取超时、编码期间注册被替换）不会标记任务。之后的轮询可能会投递它。
- **确定性**放弃投递会将任务标记为不适合严格模式，并附带原因。之后的严格轮询在认领前跳过它，因此不会再提供给严格 Worker。预算标记会记录测量时所依据的上限。运维人员提高上限后，该任务会再次提供给严格 Worker；如果仍然超出，会再次被标记。

**保持轮询**。放弃投递的轮询不会立即返回。它会继续认领并跳过已标记的任务，直到投递出一个任务，或自身的等待时间（`timeout_seconds` 或 Server 默认值）结束。临时性放弃投递之后，它会短暂等待再认领。空答复就是普通的空轮询，绝不表示应立即再次轮询。

**工作流任务在认领时检查**。严格工作流 Worker 租用工作流任务之前，Server 会读取该运行的完整历史，并检查每个负载都能在上限内完成转换。因此，严格 Worker 绝不会持有一个之后无法读取其历史页的租约。查询和更新验证任务以同样方式检查，检查的是它们自己的参数。无法读取的此类任务会被跳过且不加标记，由能处理二进制的 Worker 答复，或在其自身截止时间到达时结束。

**可见的标记**。不适合严格模式的任务在三处可见：

- **Describe**。`GET /api/workflows/{id}/runs/{runId}/activities` 中活动的条目带有 `"avro_json_strict": {"eligible": false, "reason": "…"}`。运行中就绪的工作流任务在 `GET /api/workflows/{id}/runs/{runId}` 中显示为 `"avro_json_strict": {"workflow_task": {"eligible": false, "reason": "…", "task_id": "…"}}`。
- **任务队列诊断**。`GET /api/task-queues/{name}` 带有 `avro_json_strict`，其中包含 `ineligible_ready_activity_tasks`、`ineligible_ready_workflow_tasks` 以及按原因划分的计数。
- **指标**。`GET /metrics` 带有 `dw_avro_json_strict_declines_total{reason}`，统计每次放弃投递，包括临时性（`reason="transient"`）和确定性两类。

| `reason` | 原因 | 如何提高上限 |
| --- | --- | --- |
| `arguments_not_inline` | 任务参数是外部负载引用或其他非内联封装。 | — |
| `arguments_not_value` | 参数不是一个完整的内联 Value，例如受保护的帧。 | — |
| `arguments_over_budget` | 参数的二进制或 Avro JSON 封装超出内联上限，或响应超出 `DW_MAX_PAYLOAD_BYTES`。 | `DW_V2_LIMIT_PAYLOAD_SIZE_BYTES` 或 `DW_MAX_PAYLOAD_BYTES` |
| `response_over_budget` | 响应在 `DW_MAX_PAYLOAD_BYTES` 之内，但超出扣除 Worker 能力摘要头之后的剩余空间。对工作流任务而言，即使把第一页缩短到一个事件也仍然放不下。 | `DW_MAX_PAYLOAD_BYTES`，或缩小摘要头 |
| `history_not_inline` | 运行历史中的某个负载是外部引用或其他非内联封装。 | — |
| `history_not_value` | 某个历史负载不是一个完整的内联 Value，例如受保护的帧。 | — |
| `history_over_budget` | 某个历史负载或某个历史事件超出内联上限或历史页预算。 | `DW_V2_LIMIT_PAYLOAD_SIZE_BYTES` 或 `DW_MAX_PAYLOAD_BYTES` |
| `transient` | 仅出现在指标中：之后的轮询未必会重复的放弃投递。 | — |

确定上限大小时，两个预算原因的区别很重要。`arguments_over_budget` 表示负载本身以 Avro JSON 表示时过大。`response_over_budget` 表示负载本身放得下，只有加上 Worker 自己的摘要头之后的整个答复放不下。

**其他路由**。

- Offer 和 Worker 会话在注册时即被拒绝。严格注册的认领如果不是来自它自己的严格轮询（例如完成请求上附带的活动轮询），会以 `409 avro_json_strict_route_unsupported` 被拒绝。
- 严格 Worker 的 `…/history` 页如果无法以 Avro JSON 发送，会以 `503 avro_json_strict_unavailable`（`detail: "projection_unavailable"`）被拒绝。请重试该页。
- 完成请求会先提交。如果它附带的工作流轮询无法转换，任务会退回队列，答复中不带 `workflow_poll`。照常轮询即可。
- 如果活动续接所恢复的工作流任务是严格 Worker 无法读取的，会以 `reason: "avro_json_projection"` 放弃投递，活动结果照常记录。无法转换的续接历史以相同原因答复 `eligible: false`。接纳活动会记录 `ActivityStarted`，因此在版本 2 续接之前，严格 Worker 从续接历史中读取 `history_through_sequence` 和 `history_last_event_id`。

在严格 Worker 服务的每个队列上，至少保留一个能处理二进制的 Worker。如果某个队列只有严格 Worker，已标记的任务会一直等待（且可以看到），直到有能处理二进制的 Worker 轮询，或运维人员提高上限。

## 推出与回滚 {#rollout-and-rollback}

按依赖顺序推出：

1. 将每个 Server 节点升级到原生 3.55.0 或更高版本，所有开关保持关闭。
2. 打开输入开关 `DW_AVRO_JSON_ACTIVITY_WORKER_INPUT_ENABLED` 和 `DW_AVRO_JSON_WORKFLOW_WORKER_INPUT_ENABLED`。读取 Avro JSON 的 Worker 必须能够写入 Avro JSON。
3. 打开响应开关 `DW_AVRO_JSON_ACTIVITY_ARGUMENTS_ENABLED` 和 `DW_AVRO_JSON_WORKFLOW_TASK_RESPONSES_ENABLED`。选择启用的 Worker 现在会收到 Avro JSON，并可回退到二进制。
4. 打开严格开关 `DW_AVRO_JSON_STRICT_ACTIVITY_WORKERS_ENABLED` 和 `DW_AVRO_JSON_STRICT_WORKFLOW_WORKERS_ENABLED`。
5. 启动严格 Worker，每个队列上仍保留一个能处理二进制的 Worker。

每一步都是使用新环境重启。启动时会拒绝依赖未打开的开关，因此在单个节点上无法打乱步骤顺序。在集群上，应在所有节点完成一步之后再进行下一步：到达开关未打开节点的严格轮询会以 `strict_switch_off` 被拒绝，不会发送任何二进制内容。

按相反顺序回滚，并在同一数据库上重启：

1. 关闭严格开关。已存储严格注册的轮询会在任何认领之前以 `409 avro_json_strict_unavailable`（`strict_switch_off`）被拒绝，新的严格注册在注册时即被拒绝。标记保留在任务上但会被忽略：二进制 Worker 会认领所有任务，无论是否已标记。
2. 关闭响应开关。选择启用的 Worker 重新收到二进制。
3. 停止写入 Avro JSON 的 Worker，然后关闭输入开关。输入开关关闭后，其成员中的 `avro-json` 封装会以 `422` 被拒绝，且不写入任何内容。

两个方向都不需要转换任何行。早于 3.55.0 的 Server 不发送严格确认，因此检查确认的严格 Worker 永远不会向它轮询。

## 官方 SDK {#first-party-sdks}

SDK 默认写入和读取二进制 Avro。每个 SDK 都可以在 Server 通告的路由上选择启用 Avro JSON。请使用以下版本或更高版本：

| SDK | 版本 | 选项 |
| --- | --- | --- |
| Go | v1.4.0 | 客户端使用 `client.Config{AvroJSON: true}`，Worker 使用 `worker.Config{AvroJSON: true}` |
| PHP | 3.57.0 | `new Client(..., avroJson: true)`。`Worker` 使用其客户端的设置。Laravel 桥接读取 `DURABLE_WORKFLOW_AVRO_JSON`，Symfony bundle 读取 `durable_workflow.avro_json`。 |
| Python | 2.49.0 | `Client(..., avro_json=True)`。`Worker` 使用其客户端的设置。 |
| Rust | 5.16.0 | `Client::builder(url).avro_json(true)`。`Worker` 使用其客户端的设置。 |
| TypeScript | 0.1.1 | 在 `Client` 或 `Worker` 的选项中设置 `avroJson: true` |

该选项最早随 Go v1.1.0、PHP 3.55.0、Python 2.47.0 和 Rust 5.15.0 提供。PHP 3.55.0 和 Python 2.47.0 会对以 Avro JSON 读取的工作流任务响应中的映射排序，PHP 3.55.1 和 Python 2.47.1 则以二进制读取这些响应。在打开 `DW_AVRO_JSON_WORKFLOW_TASK_RESPONSES_ENABLED` 之前，请先升级它们。

选择启用的 SDK 会做四件事：

- **读取发现信息。** 它只在成员已通告的路由上发送 Avro JSON：带 `request_id` 的信号和更新、带启动信号的 `signal_input`、流消息追加，以及 Worker 的写入。启动输入和查询参数没有开关，因此保持二进制。受保护的负载和外部引用永远不会转换。PHP 和 Python SDK 还会让副作用和本地活动的结果保持二进制，因为工作流代码已经按这些值自身的键顺序读取过它们。
- **按存储顺序请求 Avro JSON 响应。** Server 通告 `avro_json_workflow_task_responses_v2` 时，每个 SDK 都会注册它；Native 3.57.0 及更高版本会通告（[Server #1794](https://github.com/durable-workflow/server/issues/1794)）。SDK 按成员到达的顺序把收到的每个 Avro JSON 负载转换回二进制，因此在工作流代码、重放或历史检查看到它之前，它持有的就是存储的字节，与二进制 Worker 相同（[映射顺序](#map-order)）。Native 3.56.0 及之前的 Server 只通告版本 1，并以排序后的键顺序存储 Avro JSON 输入。在这些 Server 上，映射保持插入顺序的 PHP 和 Python SDK 不注册任何标志，读取二进制。映射始终有序的 Go 和 Rust SDK 则改为注册 `avro_json_workflow_task_responses_v1`。
- **请求 Avro JSON 活动参数。** 活动参数只在临时活动轮询中以 Avro JSON 到达，因此这需要临时活动投递（`activity_delivery_release_v1`）。每个带活动的 SDK Worker 默认都会协商它，无论该选项是否打开：Go 自 v1.4.0 起，PHP 自 3.57.0 起，Python 自 2.49.0 起，Rust 本来就是如此。Worker 会在活动运行之前接纳每次投递。正在关闭的 Worker 会释放尚未开始的投递，未应答的预留则会在 Server 上过期；两种情况下，下一个 Worker 都会把它作为第 1 次尝试运行，不记录任何失败或重试。选项打开后，SDK 会在 Server 通告 `avro_json_activity_arguments_v2` 的地方注册它；Native 3.57.0 及更高版本在设置了 `DW_AVRO_JSON_ACTIVITY_ARGUMENTS_ENABLED` 时会通告。SDK 会在活动读取参数之前，按成员顺序把它们转换回二进制。在只通告版本 1 的 Server 上，Go 和 Rust SDK 注册 `avro_json_activity_arguments_v1`，PHP 和 Python SDK 不注册任何标志。活动读取到的值与二进制 Worker 相同。在 PHP 和 Python 中，`{"b":1,"a":2}` 到达活动时是 `b, a`。Go 和 Rust 的映射本身没有成员顺序。
- **自行回退到二进制。** 如果某个负载无法在本地转换，SDK 会发送二进制。如果 Server 以 `422` 和 `unsupported_payload_codec` 答复（例如滚动部署期间开关仍未打开的节点），SDK 会以二进制、在同一个键或租约下把同一请求重新发送一次。那次 `422` 没有写入任何内容，因此重新发送就是第一次写入。之后，该路由保持二进制，直到 SDK 再次读取发现信息。

SDK Worker 是选择启用的 Worker，永远不是严格 Worker。它们保留二进制编解码器，因此 Server 的二进制回退总能送达它们。严格模式面向没有 Avro 库的 Worker，例如下面的示例。

无论 SDK 是否选择启用，结果、历史和导出都相同，因此打开或关闭该选项不需要迁移，也不影响重放。

## 示例：仅用标准库的 Python Worker {#example-standard-library-python-workers}

这个示例是 [`dw scaffold`](#dw-scaffold) 所生成脚本的精简版，展示严格 Worker 发出的请求。它省略了续租、连接断开后的重试和正常关闭，因此实际工作请使用生成的脚本。

这些 Worker 只使用 Python 标准库，不使用 `avro` 或 `fastavro` 模块。活动 Worker 运行 `greet`。工作流 Worker 运行 `greeting`，它以工作流的输入调度 `greet`，并以活动的结果完成。两者都不会收到二进制 Avro。它们注册版本 2 标志，因此需要原生 Server 3.57.0 或更高版本。

启动一个打开所有开关的 Server。已发布镜像将数据存储在容器内的 SQLite 中：

```bash
docker run --rm -p 8080:8080 \
  -e DW_AUTH_TOKEN=dev-token \
  -e DW_AVRO_JSON_ACTIVITY_ARGUMENTS_ENABLED=true \
  -e DW_AVRO_JSON_ACTIVITY_WORKER_INPUT_ENABLED=true \
  -e DW_AVRO_JSON_STRICT_ACTIVITY_WORKERS_ENABLED=true \
  -e DW_AVRO_JSON_WORKFLOW_WORKER_INPUT_ENABLED=true \
  -e DW_AVRO_JSON_WORKFLOW_TASK_RESPONSES_ENABLED=true \
  -e DW_AVRO_JSON_STRICT_WORKFLOW_WORKERS_ENABLED=true \
  %%artifact.serverDockerHubImage%%
```

将共享辅助代码保存为 `strict_json.py`。它们在 Python 值和 Avro JSON 之间转换，并且只在 Server 确认严格模式时才注册 Worker：

```python
"""Avro JSON helpers and a strict worker's HTTP client, standard library only."""
import http.client
import json
import os
import time
import urllib.parse
import uuid

SERVER = urllib.parse.urlparse(os.environ.get("DW_SERVER_URL", "http://localhost:8080"))
TOKEN = os.environ["DW_AUTH_TOKEN"]
QUEUE = os.environ.get("DW_TASK_QUEUE", "json-only")
P = "durable_workflow.protocol."


def call(path, body):
    """POST a worker-protocol request and return (status, answer)."""
    connection = http.client.HTTPConnection(SERVER.hostname, SERVER.port or 80, timeout=60)
    connection.request("POST", path, body=json.dumps(body), headers={
        "authorization": "Bearer " + TOKEN, "content-type": "application/json",
        "accept": "application/json", "x-namespace": "default",
        "x-durable-workflow-protocol-version": "1.20"})
    response = connection.getresponse()
    raw = response.read().decode()
    return response.status, (json.loads(raw) if raw else None)


def register(body, phase):
    """Register, and refuse to poll without the strict confirmation."""
    # Strict workers declare no worker sessions: their delivery is binary.
    body["capability_manifest"] = {feature: {"supported": False, "minimum_protocol_version": "1.18"}
                                   for feature in ("local_activities", "worker_sessions", "sticky_execution")}
    status, answer = call("/api/worker/register", body)
    assert status == 201, (status, answer)
    confirmation = answer.get("avro_json_strict") or {}
    if confirmation.get("capability") != "avro_json_strict_v1" or confirmation.get("phase") != phase:
        raise SystemExit(f"no strict confirmation, so no poll: {answer}")
    return answer["registration_token"]


def poll(kind, registration, token):
    """Poll once and return (task, token). A stale registration registers again,
    which checks the strict confirmation again."""
    status, answer = call(f"/api/worker/{kind}-tasks/poll", {
        "worker_id": registration["worker_id"], "task_queue": QUEUE, "timeout_seconds": 30,
        "poll_request_id": str(uuid.uuid4()), "registration_token": token})
    assert status == 200, (status, answer)
    if answer.get("poll_status") == "stale_worker_registration":
        time.sleep(5)
        return None, register(registration, kind)
    return answer.get("task"), token


def binary_payloads(node):
    """Paths of binary Avro payloads in an answer. A strict worker gets none."""
    found = []
    if isinstance(node, dict):
        if node.get("codec") == "avro":
            return ["$"]
        for key, value in node.items():
            # The Server describes its features under this key, and some of the
            # descriptions name the codec "avro". They aren't payloads.
            if key != "server_capabilities":
                found += [f"{key}.{path}" for path in binary_payloads(value)]
    elif isinstance(node, list):
        for index, value in enumerate(node):
            found += [f"{index}.{path}" for path in binary_payloads(value)]
    return found


def decode(envelope):
    """An {"codec":"avro-json","value":...} envelope as a Python value."""
    assert envelope["codec"] == "avro-json", envelope
    return _from_datum(envelope["value"])


def _from_datum(datum):
    inner = datum["value"]
    if inner is None:
        return None
    (branch, record), = inner.items()
    kind = branch[len(P):]
    if kind == "BooleanValue":
        return record["boolean"]
    if kind == "LongValue":
        return int(record["long"])
    if kind == "DoubleValue":
        return float(record["double"])
    if kind == "StringValue":
        return record["string"]
    if kind == "BytesValue":
        return record["bytes"].encode("latin-1")
    if kind == "ArrayValue":
        return [_from_datum(item) for item in record["items"]]
    if kind == "MapValue":
        return {key: _from_datum(item) for key, item in record["entries"].items()}
    raise ValueError(f"unknown Value branch {branch}")


def encode(value):
    """A Python value as an {"codec":"avro-json","value":...} envelope."""
    return {"codec": "avro-json", "value": _to_datum(value)}


def _to_datum(value):
    if value is None:
        return {"value": None}
    if isinstance(value, bool):
        return {"value": {P + "BooleanValue": {"boolean": value}}}
    if isinstance(value, int):
        return {"value": {P + "LongValue": {"long": value}}}
    if isinstance(value, float):
        return {"value": {P + "DoubleValue": {"double": value}}}
    if isinstance(value, str):
        return {"value": {P + "StringValue": {"string": value}}}
    if isinstance(value, bytes):
        return {"value": {P + "BytesValue": {"bytes": value.decode("latin-1")}}}
    if isinstance(value, (list, tuple)):
        return {"value": {P + "ArrayValue": {"items": [_to_datum(item) for item in value]}}}
    if isinstance(value, dict):
        return {"value": {P + "MapValue": {"entries": {str(key): _to_datum(item) for key, item in value.items()}}}}
    raise TypeError(f"{type(value).__name__} has no Value branch")
```

将活动 Worker 保存为 `activity_worker.py`：

```python
"""A strict activity worker: it never receives binary Avro."""
import uuid

from strict_json import QUEUE, binary_payloads, call, decode, encode, poll, register

registration = {
    # One ID per process. Two processes that share one take each other's work.
    "worker_id": f"json-only-activities-{uuid.uuid4()}", "task_queue": QUEUE, "runtime": "python",
    "supported_workflow_types": [], "supported_activity_types": ["greet"],
    "capabilities": ["avro_json_strict_v1", "avro_json_activity_arguments_v2", "activity_delivery_release_v1"],
}
token = register(registration, phase="activity")
print("registered for greet", flush=True)

while True:
    task, token = poll("activity", registration, token)
    if not task:
        continue  # an empty answer is an ordinary empty poll
    path = f"/api/worker/activity-tasks/{task['task_id']}"
    fence = {"lease_owner": task["lease_owner"], "activity_attempt_id": task["activity_attempt_id"],
             "registration_token": token}
    if binary_payloads(task):
        # Never decode binary: release the delivery and stop polling.
        call(path + "/release", fence)
        raise SystemExit("binary payload: released and stopped")
    status, admitted = call(path + "/admit", fence)
    assert status == 200, (status, admitted)
    name, = decode(task["arguments"])
    status, done = call(path + "/complete", {**fence, "result": encode(f"Hello, {name}!")})
    assert status == 200 and done["recorded"], (status, done)
    print("completed", task["activity_type"], "for", name, flush=True)
```

将工作流 Worker 保存为 `workflow_worker.py`：

```python
"""A strict workflow worker: it reads and writes Avro JSON only."""
import uuid

from strict_json import QUEUE, binary_payloads, call, poll, register

registration = {
    "worker_id": f"json-only-workflows-{uuid.uuid4()}", "task_queue": QUEUE, "runtime": "python",
    "supported_workflow_types": ["greeting"], "supported_activity_types": [],
    "capabilities": ["avro_json_strict_v1", "avro_json_workflow_task_responses_v2"],
}
token = register(registration, phase="workflow")
print("registered for greeting", flush=True)


def history(task):
    """Every history event of the task, following the page token."""
    events, page_token = list(task.get("history_events", [])), task.get("next_history_page_token")
    while page_token:
        status, page = call(f"/api/worker/workflow-tasks/{task['task_id']}/history", {
            "lease_owner": task["lease_owner"], "workflow_task_attempt": task["workflow_task_attempt"],
            "next_history_page_token": page_token, "registration_token": token})
        assert status == 200 and not binary_payloads(page), (status, page)
        events += page["history_events"]
        page_token = page.get("next_history_page_token")
    return events


while True:
    task, token = poll("workflow", registration, token)
    if not task:
        continue
    assert not binary_payloads(task), "a strict worker is never sent binary"
    completed = [event for event in history(task) if event["event_type"] == "ActivityCompleted"]
    if completed:
        # The activity's result is already an Avro JSON envelope: return it.
        commands = [{"type": "complete_workflow", "result": completed[-1]["payload"]["result"]}]
    else:
        # The workflow's arguments are already Avro JSON: pass them on.
        commands = [{"type": "schedule_activity", "activity_type": "greet", "arguments": task["arguments"]}]
    status, done = call(f"/api/worker/workflow-tasks/{task['task_id']}/complete", {
        "lease_owner": task["lease_owner"], "workflow_task_attempt": task["workflow_task_attempt"],
        "commands": commands, "registration_token": token})
    assert status == 200 and done["recorded"], (status, done)
    print("completed", task["workflow_id"], "with", commands[0]["type"], flush=True)
```

在存放这三个文件的目录中，分别在各自的终端运行每个 Worker：

```bash
export DW_AUTH_TOKEN=dev-token
python3 activity_worker.py
```

```bash
export DW_AUTH_TOKEN=dev-token
python3 workflow_worker.py
```

`DW_SERVER_URL`（默认 `http://localhost:8080`）和 `DW_TASK_QUEUE`（默认 `json-only`）用于选择其他 Server 或队列。启动一个工作流并读取其结果：

```bash
curl -sS -X POST http://localhost:8080/api/workflows \
  -H 'Authorization: Bearer dev-token' \
  -H 'X-Durable-Workflow-Control-Plane-Version: 2' \
  -H 'Content-Type: application/json' \
  -d '{"workflow_id":"hello-ada","workflow_type":"greeting","task_queue":"json-only","input":["Ada"]}'

curl -sS http://localhost:8080/api/workflows/hello-ada \
  -H 'Authorization: Bearer dev-token' \
  -H 'X-Durable-Workflow-Control-Plane-Version: 2'
```

运行的 `status` 为 `completed`，其 `output` 为 `Hello, Ada!`。Worker 输出：

```text
registered for greet
completed greet for Ada
```

```text
registered for greeting
completed hello-ada with schedule_activity
completed hello-ada with complete_workflow
```

真正的工作流 Worker 会像 SDK 一样在每个任务上重放完整历史。这个 Worker 只查找活动的结果，对于两步工作流已经足够。

## 契约 {#contracts}

Server 仓库包含规范性契约：

- [Avro JSON 严格模式](https://github.com/durable-workflow/server/blob/main/docs/contracts/avro-json-strict-mode.md)
- [临时活动轮询中的 Avro JSON 参数](https://github.com/durable-workflow/server/blob/main/docs/contracts/avro-json-activity-poll.md)
- [Avro JSON 工作流任务响应](https://github.com/durable-workflow/server/blob/main/docs/contracts/avro-json-workflow-task-responses.md)
- [Avro JSON 入口](https://github.com/durable-workflow/server/blob/main/docs/contracts/avro-json-ingress.md)：用于 Worker、信号、更新和流输入

## 相关指南 {#related-guides}

- [Worker 协议](/docs/polyglot/worker-protocol/)：定义这些 Worker 使用的轮询、租约和完成请求。
- [Avro Value 协议](/docs/polyglot/avro-value-protocol/)：定义两种编码所承载的 Value schema。
- [Server 配置参考](/docs/polyglot/server-config-reference/#native-server-3x)：列出每项原生 Server 设置。
