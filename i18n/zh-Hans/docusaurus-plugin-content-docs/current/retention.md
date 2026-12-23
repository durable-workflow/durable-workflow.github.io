---
title: 保留与归档
description: Durable Workflow Server 如何按命名空间保留策略清理已关闭运行的历史，如何通过归档保护运行，以及如何在历史被清理之前导出完整历史。
tags:
  - retention
  - history
  - operations
keywords:
  - 历史保留
  - 清理工作流
  - 归档工作流运行
  - 历史导出
  - 保留流程
---

# 保留与归档 {#retention-and-archive}

Server 把每个运行的历史保存在其数据库中，直到命名空间的保留策略将其清理。有三种工具决定历史存续多久：

1. **保留**会清理早于命名空间保留期的已关闭运行的详情。
2. **归档**会标记保留策略永远不得清理的已关闭运行。
3. **导出**会把运行的历史复制到 Server 之外，形成一份比数据库存续更久的记录。

## Server 清理什么 {#what-the-server-prunes}

每个命名空间都有一种保留模式：

| 模式 | 效果 |
| --- | --- |
| `bounded`，`retention_days` 为 1 到 365 | 早于截止点的已关闭运行可以被清理。新命名空间使用 `DW_HISTORY_RETENTION_DAYS`，默认为 30。 |
| `forever` | 保留策略不清理该命名空间中的任何内容。 |

Server 的维护流程每分钟清理一次符合条件的运行，从最旧的开始，每个命名空间每分钟最多 1,000 个运行。
恰好在截止点关闭的运行尚不符合条件。当 Server 因存储压力而拒绝新工作时，该流程会暂停。

清理会在一个事务中删除运行的详情：其历史事件、任务、活动执行和尝试、命令、更新、信号、消息、定时器、
备忘录、搜索属性、链接、失败和运行摘要。它会保留运行行和实例行（标记有 `details_pruned_at`），
以及运行的终态状态和其根输入与输出。摘要一旦删除，该运行就不再出现在工作流列表中。Server 还会释放该运行的
[外部载荷](./features/external-payload-storage.md#replay-retention-and-cleanup)引用，
并在没有其他东西持有某个对象时删除该对象。

清理流程会跳过某些运行，并报告原因：

| 原因 | 含义 |
| --- | --- |
| `namespace_retention_forever` | 该命名空间永久保留历史。 |
| `run_not_terminal` | 该运行仍处于打开状态。 |
| `run_archived` | 该运行已归档。 |
| `detached_activity_still_open` | 该运行的某个被放弃的活动仍在运行。 |
| `external_payload_cleanup_unavailable`, `external_payload_storage_binding_unavailable` | Server 无法处理该运行的某个外部载荷引用。 |
| `run_not_found` | 命名空间中不存在该运行。 |

## 更改保留策略 {#change-retention}

```bash
dw namespace:update orders-prod --retention=90
```

更改会立即生效，**对已经关闭的运行也同样适用**。如果缩短时长，较旧的运行可能一分钟后就会消失。如果延长时长，已删除的运行不会恢复。

要保留所有内容，请在下面的计划中使用 `--retention-mode=forever` 代替 `--retention=7`。

### 先查看影响 {#preview-and-apply-a-retention-change}

在缩短时长之前，请先请求一份计划。它不会更改任何内容：

```bash
dw namespace:retention-plan orders-prod --retention=7 --json > plan.json
```

| 响应中的字段 | 含义 |
| --- | --- |
| `retroactive` | 新时长更短时为 `true`，此时已经关闭的运行可能会被删除 |
| `changes.newly_eligible` | 有多少个这样的运行，最多附带五个示例 |
| `exclusions` | 仍会保留的内容，例如已归档的运行和未关闭的运行 |
| `policy_revision`、`plan_revision` | 下一步需要用到 |

带有 `complete: false` 的数量是最小值，因为 Server 停止了计数。

然后原样应用这份计划。文件中已包含两个修订版本：

```bash
dw namespace:retention-apply orders-prod --plan-file=plan.json --confirm-retroactive-pruning
```

| 拒绝原因 | 处理方法 |
| --- | --- |
| `retention_policy_revision_stale` | 有人更改了命名空间。请重新请求计划 |
| `retention_plan_revision_mismatch` | 你发送的值与计划中的不同 |
| `retention_pruning_confirmation_required` | 查看将被删除的运行，然后添加 `--confirm-retroactive-pruning` |

计划并不是固定的列表。之后才关闭或达到时长的运行也会被删除。

## 运行一轮保留清理 {#run-a-retention-pass}

`GET /api/system/retention` 或 `dw system:retention-status` 显示策略、截止点和符合条件的运行。
`POST /api/system/retention/pass` 或 `dw system:retention-pass` 会立即运行一轮清理，最多处理 100 个运行，
并把每个运行的结果报告为 `pruned`、带原因的 `skipped` 或 `error`。这两个路由都需要管理员凭据。

:::warning 显式运行 ID 会绕过时长检查

传入了 `run_ids` 的清理流程会清理其中每个已关闭的运行，即使它比保留期更新。请把每个目标都当作破坏性操作来审查，
普通的按时长清理请不要传入 `run_ids`。

:::

## 归档已关闭的运行 {#archive-closed-runs}

归档会把一个已关闭的运行标记为保留。保留清理流程会跳过它，无论是自动流程还是显式流程；归档不会删除任何内容。

对当前运行发送 `POST /api/workflows/{workflowId}/archive`，对选定的运行发送
`POST /api/workflows/{workflowId}/runs/{runId}/archive`，可附带一个可选的 `reason`。CLI 形式为
`dw workflow:archive <workflow-id> --reason=<text>`。Server 会：

- 归档已完成、已失败、已取消或已终止的运行，并设置其 `archived_at`；
- 以 `rejected_run_not_closed` 拒绝打开的运行；
- 对已经归档的运行回复 `archive_not_needed`。

不存在取消归档。已归档的运行会永久保留在数据库中，因此不要在导出期间把归档用作临时保留措施；
这种情况请把命名空间设为 `forever`。

## 在数据库保留期之外保存历史 {#keeping-history-beyond-database-retention}

在依赖保留策略之前，请先决定你需要的历史将保存在哪里：

| 需求 | 选项 | 存储和清理方面的后果 |
| --- | --- | --- |
| 在 Server 中保存最近的历史 | 有界保留，1 到 365 天 | 已关闭的运行在截止点之后可能被清理。如果需要更长的记录，请更早导出。 |
| 保存命名空间的全部历史 | 保留模式 `forever` | 历史会一直保存在数据库中，直到你把命名空间改回有界保留。 |
| 保存选定的已关闭运行 | 归档它们 | 保留策略永远不会清理它们。不存在取消归档。 |
| 保存一份更长期的独立记录 | 导出每个已关闭的运行及其外部载荷字节 | 由你的应用负责副本的调度、验证、访问控制和最终删除。没有内置的持续导出器。 |

`forever` 和归档会把行保留在主数据库中，而不是把它们移到更便宜的存储中。请为累积的历史、载荷字节、索引、
备份和恢复时间做好规划。历史导出支持重放和调查；它不是数据库备份，也无法仅凭该文件恢复运行。

### 清理前导出 {#export-before-pruning}

1. **确定一个安全窗口。** 请在保留期内留有充分余量地导出，为重试、故障和验证积压预留时间。
   对于首次导出或在缩短保留期之前，请把命名空间设为 `forever`，并且只有在副本经过验证之后才恢复之前的策略。
2. **清点已关闭的运行。** 固定一个 UTC 上界，选择在其之前关闭的运行。由于一个实例可能有多个运行，
   请包括已失败、已取消、已终止和以 continue-as-new 继续的运行。为每个运行记录命名空间、工作流 ID、运行 ID
   和关闭时间，并遍历每一页结果。参见[选择并导出 Server 运行](#selecting-and-exporting-server-runs)。
3. **导出每个选定的运行**，使用针对具体运行的路由或命令，而不是作业运行时恰好为当前运行的那个运行。
4. **验证存储的副本。** 从目标位置读回副本。检查运行的标识、模式版本、最后的历史序号、完整性校验和以及任何签名。
   要求 `history_complete: true` 和 `workflow.details_state: retained`；参见
   [识别已清理运行的导出](#recognizing-an-export-of-a-pruned-run)。
5. **保存外部字节。** 导出保留的是外部载荷引用，而不是对象本身。
   `dw workflow:history-archive <workflow-id> <run-id> <directory>`
   则会写出一个[自包含且经过验证的归档](./polyglot/cli-reference.md#workflow-history-archive)：
   它在 Server 的备份保留下复制每个被引用的对象并验证字节，并且在运行被清理之后仍然可读。
6. **清理之前进行核对。** 把清单与经过验证的副本进行比较，并在出现缺失的运行、验证失败以及接近截止点的积压时发出告警。
   只有在每个运行都有着落时才推进导出检查点，并且永远不要用之后的不完整导出替换一份经过验证的完整副本。

:::warning 清理无法撤销

清理之后进行的导出无法重建已删除的事件，而且运行的摘要一旦被清理，它就会离开工作流列表。
请保留清理之前生成的清单，并从恢复副本中调查缺口。

:::

### 识别已清理运行的导出 {#recognizing-an-export-of-a-pruned-run}

导出会报告运行的详情是否被保留：

| 字段 | 已保留的运行 | 已清理的运行 |
| --- | --- | --- |
| `workflow.details_state` | `retained` | `pruned` |
| `workflow.details_pruned_at` | `null` | 清理提交的时间（UTC） |
| `history_complete` | 对于已关闭的运行为 `true` | `false` |
| `dedupe_key` | 该导出的键 | 同一个键后接 `:details-pruned:{details_pruned_at}` |

已清理的运行保留其终态状态。它的 `dedupe_key` 永远不会与清理前进行的导出匹配，
因此按键去重的归档不会用空副本替换完整副本。请把 `history_complete: false` 或
`details_state: pruned` 视为导出失败，并保留之前的副本。

### 选择并导出 Server 运行 {#selecting-and-exporting-server-runs}

工作流列表在其 `query` 参数中支持 `CloseTime` 比较。这个示例选择一个固定的左闭右开 UTC 区间：

```bash
curl --fail-with-body --get "$DURABLE_WORKFLOW_SERVER_URL/api/workflows" \
  -H "Authorization: Bearer $DW_AUTH_TOKEN" \
  -H "X-Namespace: orders-prod" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  --data-urlencode "query=CloseTime >= '2026-10-01T00:00:00Z' AND CloseTime < '2026-10-02T00:00:00Z'" \
  --data-urlencode "page_size=200"
```

从 `workflows` 中读取每个条目的 `workflow_id`、`run_id` 和 `closed_at`。使用
`next_page_token` 重复该请求，直到响应返回 `next_page_token: null`。不要只按
`status=completed` 过滤，那样会漏掉已失败的和其他已关闭的运行；并且在分页期间保持窗口不变。

导出并存储每个选定的运行：

```bash
curl --fail-with-body "$DURABLE_WORKFLOW_SERVER_URL/api/workflows/$WORKFLOW_ID/runs/$RUN_ID/history/export" \
  -H "Authorization: Bearer $DW_AUTH_TOKEN" \
  -H "X-Namespace: orders-prod" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  --output "$RUN_ID.candidate.json"
```

`dw workflow:history-export <workflow-id> <run-id> --output-file=<path>`
具有相同的作用。持有活动失败原因链的运行只能以
[可移植历史封装](./failures-and-recovery.md#cause-chain-export)导出。
每个副本都经过验证之后，再恢复预期的保留策略。

## 另请参阅 {#see-also}

- [外部载荷存储](./features/external-payload-storage.md)
- [测试：部署前进行重放](./testing.md#replay-before-deployment)
