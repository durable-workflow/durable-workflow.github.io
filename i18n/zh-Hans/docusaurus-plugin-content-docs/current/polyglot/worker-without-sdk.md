---
title: 不用 SDK 编写 Worker
description: 让 dw 用 Bash 或 Python 生成一个小型 Worker 或客户端，改动一个函数，就能在不适合使用 SDK 的地方运行。本页还说明了用其他语言编写的 Worker 需要做什么。
tags:
  - workers
  - external-workers
  - polyglot
keywords:
  - bash Worker
  - shell 脚本 Worker
  - Avro JSON Worker
  - 不用 SDK 的 Worker
---

# 不用 SDK 编写 Worker {#worker-without-sdk}

cron 任务、CI 步骤或小型容器里，有时放不下一个 [SDK](../capabilities.md)。针对这些场景，`dw` 可以生成一个脚本。它通过 HTTP 和 JSON 通信，你只需改动其中一个函数。

其他情况请使用 SDK。脚本不支持并行步骤、子工作流、更新、查询和版本化更改，也无法在取消后执行清理。

## 让 dw 生成 {#dw-scaffold}

以下命令会生成一个活动 Worker、一个调用该活动的工作流 Worker，以及一个客户端：

```bash
dw scaffold worker --kind=activity --type=greet --queue=demo
dw scaffold worker --kind=workflow --type=greeting --queue=demo
dw scaffold client --type=greeting --queue=demo
```

启动 Server 和各个 Worker，每个都使用单独的终端：

```bash
dw server:start-dev
```

```bash
./greet-activity-worker.sh
```

```bash
./greeting-workflow-worker.sh
```

然后运行工作流：

```bash
./client.sh start hello-1 '["Ada"]'
./client.sh result hello-1     # "Hello, Ada!"
```

Bash 脚本需要 curl 和 jq 1.7 或更高版本。加上 `--lang=python` 会生成 Python 脚本，只需要 Python 3.9 或更高版本。旁边的 `avro_json.sh` 或 `avro_json.py` 文件也是脚本的一部分，复制时请一并带上。`dw scaffold --help` 会列出所有选项。

脚本会连接到 `dw server:start-dev`。如需连接其他 Server，请设置 `DURABLE_WORKFLOW_SERVER_URL`、`DURABLE_WORKFLOW_AUTH_TOKEN` 和 `DURABLE_WORKFLOW_NAMESPACE`，并[开启该 Server 的 JSON 设置](#server-settings)。

## 改动函数 {#handle}

**活动的 `handle()`** 从 `$1` 获取 JSON 数组形式的参数，并以 JSON 输出结果。其中的命令失败时，活动也会失败，错误输出会成为失败消息。在 Python 中，它接收值并返回值，抛出异常会使活动失败。

**工作流的 `handle()`** 从 `$1` 获取 `{"arguments": [...], "results": [...]}`，其中每个已完成的步骤对应一个结果。它返回下一个步骤：

| 步骤 | 下次调用时得到的结果 |
| --- | --- |
| `{"activity": "charge", "arguments": [25]}` | 活动的返回值 |
| `{"signal": "approval"}` | 信号的参数，例如 `[true]` |
| `{"signal": "approval", "timeout_seconds": 300}` | 同上；超时则为 `null` |
| `{"sleep_seconds": 60}` | `null` |
| `{"complete": value}` 或 `{"fail": "message"}` | 工作流结束 |

下面的工作流在有人批准后对订单收费。请为它生成脚本：

```bash
mkdir approval && cd approval
dw scaffold worker --kind=workflow --type=approval --queue=approvals
dw scaffold worker --kind=activity --type=charge --queue=approvals
dw scaffold client --type=approval --queue=approvals
```

将此函数放入 `approval-workflow-worker.sh`：

```bash
handle() {
  jq -c '.arguments[0] as $order | .results as $results
    | if ($results | length) == 0 then {signal: "approval", timeout_seconds: 300}
      elif $results[0] != [true] then {complete: "not approved"}
      elif ($results | length) == 1 then {activity: "charge", arguments: [$order]}
      else {complete: $results[1]} end' <<<"$1"
}
```

启动两个 Worker。然后启动一个订单并批准它：

```bash
./client.sh start order-1 '[25]'
./client.sh signal order-1 approval '[true]'
./client.sh result order-1     # "Hello, 25!", from the example activity
```

Worker 会针对已完成的步骤再次调用 `handle()`，以检查这些步骤是否保持不变。因此，请只根据 `$1` 做出判断，并将 HTTP 请求等耗时的工作交给活动。即使信号在对应步骤之前到达，也不会丢失。Worker 重新启动后，等待会继续。

## 须知 {#good-to-know}

- **重试：** 活动会一直重试，直到成功，或通过 `give_up`（Python 中为 `GiveUp`）放弃。对于付款等不能执行两次的工作，请在其步骤中加入 `"retry_policy": {"max_attempts": 1}`。
- **更改步骤：** 未关闭的运行会保留开始时的步骤。如果 `handle()` 现在返回了不同的步骤，Worker 会指出是哪一步，并停止处理该运行。请恢复原来的步骤，或使用新的工作流类型。
- **取消：** Worker 会立即结束运行。正在执行的活动会执行完，但其结果会被丢弃。
- **数字：** `7` 是整数，`7.0` 是小数。jq 在计算时会去掉 `.0`。如需保留，请写成 `jq "$AVRO_JSON .[0] / 2 | double"`。函数 `double` 位于 `avro_json.sh` 中。
- **字节：** 写作 `{"$type": "bytes", "base64": "AP8="}`。
- **较大的值：** 这些脚本无法读取[外部存储](../features/external-payload-storage.md)中的值，遇到时会停止并给出提示。请在同一队列上保留一个使用 SDK 的 Worker，由它处理这类任务。

## Server 设置 {#server-settings}

`dw server:start-dev` 已开启以下设置。在其他 Server 上，这些设置默认关闭，脚本会指出缺少哪一项。请将你用到的设置设为 `true`：

| 你运行的内容 | 设置 |
| --- | --- |
| 活动 Worker | `DW_AVRO_JSON_ACTIVITY_ARGUMENTS_ENABLED`, `DW_AVRO_JSON_ACTIVITY_WORKER_INPUT_ENABLED`, `DW_AVRO_JSON_STRICT_ACTIVITY_WORKERS_ENABLED` |
| 工作流 Worker | `DW_AVRO_JSON_WORKFLOW_WORKER_INPUT_ENABLED`, `DW_AVRO_JSON_WORKFLOW_TASK_RESPONSES_ENABLED`, `DW_AVRO_JSON_STRICT_WORKFLOW_WORKERS_ENABLED` |
| `client.sh signal` | `DW_AVRO_JSON_SIGNAL_INPUT_ENABLED` |
| `client.sh update` | `DW_AVRO_JSON_UPDATE_INPUT_ENABLED` |
| `client.sh message` | `DW_AVRO_JSON_MESSAGE_STREAM_INPUT_ENABLED` |

如果有多个 Server，请先在所有 Server 上完成设置，再启动第一个脚本。Server 必须设置[令牌](./server.md#authentication)。没有令牌的 Server 会拒绝这些脚本。

## 用其他语言编写 Worker {#another-language}

生成的 Python Worker 是一个完整的示例，由两个文件组成，共约 400 行，可以作为范本。[Worker 协议](./worker-protocol.md)描述了每个请求。对于只读取 JSON 的 Worker，要点如下：

1. **注册为严格模式：** 在 `capabilities` 中加入 `avro_json_strict_v1`。活动 Worker 还需加入 `avro_json_activity_arguments_v2` 和 `activity_delivery_release_v1`，工作流 Worker 还需加入 `avro_json_workflow_task_responses_v2`。
2. **检查响应：** 每次注册时都要检查。只有当响应中的 `avro_json_strict` 包含相同的能力时，才能请求任务。
3. **发送 `registration_token`：** 每个请求都要带上该响应中的这个值。
4. **申报活动：** 执行活动前先调用 `/admit`。
5. **续订租约：** 执行期间，在代码运行的同时每五秒调用一次 `/renew-lease`。在已取消运行的清理过程中，租约最长 60 秒；如果清理更早结束，则更短。如果不续订，活动仍在执行时，Server 就会再次启动它。如果工作流设置了心跳超时，还要发送 `/heartbeat`。
6. **读取历史的每一页：** 直到 `next_history_page_token` 为 `null`。
7. **保持映射成员的顺序：** 读取和写入时都是如此，不要排序。

值的形式如下，每种类型都有一个名称：

```json
{"codec": "avro-json", "value": {"value": {"durable_workflow.protocol.StringValue": {"string": "Ada"}}}}
```

[值格式](./avro-value-protocol.md)列出了所有类型。Server 绝不会向这类 Worker 发送其无法读取的值。遇到这种情况时，任务会等待使用 SDK 的 Worker，所有原因都列在[契约](https://github.com/durable-workflow/server/blob/main/docs/contracts/avro-json-strict-mode.md)中。

## SDK 中的 JSON {#first-party-sdks}

SDK 发送的是二进制值。如果想在代理或日志中看到可读的值，请在 SDK 中开启 JSON，并在 Server 上开启上述设置。存储的数据不会改变，因此可以随时关闭。

| SDK | 选项 |
| --- | --- |
| Go | `client.Config` 和 `worker.Config` 中的 `AvroJSON: true` |
| PHP | `Client` 的 `avroJson: true` |
| Python | `Client` 的 `avro_json=True` |
| Rust | `Client::builder` 的 `.avro_json(true)` |
| TypeScript | `Client` 和 `Worker` 的 `avroJson: true` |
