---
sidebar_position: 5
description: Durable Workflow Server 对每次运行在待处理工作、负载、memo、搜索属性、历史事务和请求大小方面强制执行的限制、相应的设置，以及每种拒绝的报告方式。
---

# 结构限制 {#structural-limits}

结构限制约束单次工作流运行一次能够持有或写入的内容。它们保护 Server 免受
无界扇出、过大负载和元数据膨胀的影响。Server 会在工作进入的位置、
记录任何内容之前检查每项限制，并在报告拒绝时附上机器可读的限制类型、
当前值和配置的限制值。

## 限制与设置 {#limits-and-settings}

| 限制类型 | 默认值 | 设置 | 约束对象 |
| --- | --- | --- | --- |
| `pending_activity_count` | 2,000 | `DW_V2_LIMIT_PENDING_ACTIVITIES` | 单次运行上待处理或运行中的活动 |
| `pending_child_count` | 1,000 | `DW_V2_LIMIT_PENDING_CHILDREN` | 单次运行上打开的子工作流 |
| `pending_timer_count` | 2,000 | `DW_V2_LIMIT_PENDING_TIMERS` | 单次运行上待处理的定时器 |
| `pending_signal_count` | 5,000 | `DW_V2_LIMIT_PENDING_SIGNALS` | 运行已收到但尚未应用的信号 |
| `pending_update_count` | 500 | `DW_V2_LIMIT_PENDING_UPDATES` | 运行已接受但尚未关闭的更新 |
| `payload_size` | 2 MiB | `DW_V2_LIMIT_PAYLOAD_SIZE_BYTES` | 单个序列化后的负载 |
| 负载嵌套 | 1,024 层 | 固定 | 单个负载中相互嵌套的列表和映射 |
| `memo_size` | 256 KiB | `DW_V2_LIMIT_MEMO_SIZE_BYTES` | 运行编码后的 memo 映射 |
| `history_transaction_size` | 5,000 个事件 | `DW_V2_LIMIT_HISTORY_TRANSACTION_SIZE` | 单次工作流任务完成写入的历史事件 |
| `history_transaction_bytes` | 128 MiB | `DW_V2_LIMIT_HISTORY_TRANSACTION_BYTES` | 单次工作流任务完成写入的历史字节数；默认值是完成大小限制的四倍 |
| `history_transaction_rows` | 20,000 | `DW_V2_LIMIT_HISTORY_TRANSACTION_ROWS` | 单次工作流任务完成写入的行数 |
| 并行组大小 | 1,000 | 固定 | 单个并行组的成员 |

值为 `0` 或更小会关闭该项限制。memo 和搜索属性还有下文所述的固定上限。

运行的历史事件数没有固定上限，但长运行的每个步骤都会更慢。Server 在达到 5,000 个事件
（`DW_V2_CONTINUE_AS_NEW_EVENT_THRESHOLD`）或历史达到 5 MiB
（`DW_V2_CONTINUE_AS_NEW_SIZE_BYTES_THRESHOLD`）时建议使用
[continue-as-new](../features/continue-as-new.md)。最好在固定的步骤数之后继续为新运行；
参见[历史预算](../features/continue-as-new.md#history-budget)。

## 强制执行 {#enforcement}

### 待处理的活动、子工作流和定时器 {#pending-activities-children-and-timers}

当运行已达到限制，而某次工作流任务完成还要调度活动、子工作流或定时器时，
Server 会以 `422`、`reason: "structural_limit_exceeded"`、`limit_kind`、
`current_value` 和 `configured_limit` 拒绝整个完成。该完成中的任何内容都不会被记录。
重放该任务会产生相同的命令，因此拒绝会重复发生：请让扇出保持有界，
例如分批处理条目，等每批完成后再调度下一批，或者把工作移到子工作流中。

### 待处理的信号和更新 {#pending-signals-and-updates}

如果运行已持有 `pending_signal_count` 个已收到的信号，再发送给它的信号会以
`409` 和 `reason: "structural_limit_exceeded"` 被拒绝。如果运行已持有
`pending_update_count` 个已接受的更新，再发送给它的更新会以
`structural_limit_exceeded`、`structural_limit_kind`、
`structural_limit_value` 和 `structural_limit_configured` 被拒绝。
运行保持打开状态，等工作流处理完积压后，调用方可以重试。

带有 `request_id` 发送的信号或更新一旦被拒绝，就会保留该拒绝结果：
复用该键会返回原来的拒绝，即使容量已经释放也是如此。新的尝试请使用新的键。参见
[命令键](../polyglot/server-api-reference.md#command-keys)。

等待同一个运行的[流消息](../features/message-streams.md)应少于大约 4,900 条。Go 工作流可以在一个任务中
读取全部消息，并为每条消息写入一个事件，而一次完成最多只能写入 5,000 个事件
（`history_transaction_size`）。

### 负载大小 {#payload-size}

`payload_size` 限制单个序列化后的负载，默认为 2 MiB：

- 参数超过限制的信号会以 `409` 和 `structural_limit_exceeded` 被拒绝，
  更新则以 `structural_limit_exceeded` 被拒绝。
- 超过限制的活动结果会让该活动失败且不重试，并带有
  `failure_category = structural_limit`。
- 每个请求体还受 `DW_MAX_PAYLOAD_BYTES` 限制，因此大于该值的启动或命令参数
  会在[请求边界](#server-request-boundary-limits)处被拒绝。

要保持在限制之内，请按照
[传递数据](../defining-workflows/passing-data.md#keep-payloads-small)中所述，
把大型数据存放在别处并传递引用，或者在命名空间上启用
[外部负载存储](../features/external-payload-storage.md)。这样，SDK
会上传超过命名空间阈值的负载，并在历史中记录一个可验证的引用信封，
因此该限制衡量的是引用，而不是原始字节。

### Memo 大小 {#memo-size}

运行的 memo 有固定上限：最多 100 个键，每个值编码后最多 10,240 字节，
总计 65,536 字节。`memo_size` 衡量编码后的映射（包括键），并且只能收紧总量限制。
在其默认值 256 KiB 下，固定的总量上限会先生效。一个值最多可以嵌套 24 层列表和映射。

启动请求或工作流代码发出的 `upsert_memo` 命令，会在写入任何内容之前，
按照写入后运行上将留下的 memo 进行检查。超过 `memo_size` 的 memo 会以 `422`、
`reason: "structural_limit_exceeded"` 和 `limit_kind: "memo_size"` 被拒绝；
违反固定上限的 memo 会以 `422` 和 `workflow_memo_validation_failed` 被拒绝。
参见 [Memo](../features/memo.md)。

### 历史事务大小 {#history-transaction-size}

一次工作流任务完成会在一个事务中写入其所有命令的历史事件、字节和行。
超过任何一项历史事务限制的完成都会以 `409`、
`reason: "history_transaction_limit_exceeded"`、`limit_kind`、`current_value`
和 `configured_limit` 被拒绝，并且其中的任何内容都不会被记录。
重放期间读取的事件不计入；只有新事件才计入。

这项限制可以拦住在一个任务中调度数千个操作的工作流。请把大批量工作分成有界的块来处理，
让每一块由单独的工作流任务记录。

### 搜索属性大小 {#search-attribute-size}

搜索属性有固定上限：每次运行最多 100 个属性，字符串值最多 2,048 个字符，keyword 和 keyword-list 值最多 255 个字符，总计 65,536 字节。在启动时，每个键限制为 `DW_MAX_SEARCH_ATTRIBUTE_KEY_LENGTH` 字节（128），每个字符串值限制为 `DW_MAX_SEARCH_ATTRIBUTE_VALUE_BYTES`（2,048）。一个命名空间最多可以注册 `DW_MAX_SEARCH_ATTRIBUTES` 个自定义属性（100）。

启动请求或 `upsert_search_attributes` 命令会在写入任何内容之前接受检查，
无效的值会以 `422` 被拒绝，并附带出错的字段。
参见[搜索属性](../features/search-attributes.md)。

## 达到限制时运行会怎样 {#failure-taxonomy}

运行保持打开。如果 Server 因某个限制而拒绝工作流任务的步骤，Worker 会把该任务报告为失败，
并说明是哪个限制以及任务需要多少。Server 会自行重试，
[运行会说明哪里有问题](../monitoring.md#invalid-step)。每次尝试需要的量都相同，因此请更正工作流代码，
例如使用更小的批次。之后运行会从当前位置继续。

超过负载限制的活动结果则不同：它会让该活动以 `failure_category = structural_limit` 失败，
工作流会像接收任何其他活动失败一样接收它。

## Server 请求边界限制 {#server-request-boundary-limits}

在上述任何检查之前，Server 还会限制每个 HTTP 请求。超过
`DW_MAX_PAYLOAD_BYTES`（2 MiB）的请求体会以 `413` 和
`reason: "payload_too_large"` 被拒绝，违反字段边界（例如
[128 个字符的工作流 ID](../defining-workflows/starting-workflows.md#choosing-a-caller-supplied-id)）
的请求会以 `422` 被拒绝。当前值发布在 `GET /api/cluster/info` 的 `limits` 下。参见
[Server 请求参考](../polyglot/server-config-reference.md#server-request-boundary-limits)
和 [Worker 命令字段边界](../polyglot/server-config-reference.md#native-worker-command-name-limits)。

### 工作流任务完成大小 {#workflow-task-completion-size}

一次工作流任务完成最大可以是 `DW_MAX_PAYLOAD_BYTES` 的 16 倍，默认为 32 MiB，
Server 会以 `limits.max_workflow_task_completion_bytes` 公布确切值。
更大的完成会在记录任何内容之前以 `413` 和
`limit_kind: "workflow_task_completion_bytes"` 被拒绝。每个命令的参数仍须满足单个负载的限制。
如何保持在限制之内，参见
[工作流任务完成大小](../polyglot/server-config-reference.md#workflow-task-completion-size)。
