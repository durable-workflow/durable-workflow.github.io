---
sidebar_position: 13
title: Waterline 与 Server API
description: 每个 Waterline 页面和操作背后的 Server API 路由，供需要相同数据的脚本和仪表板使用。
tags:
  - Waterline
  - observability
  - API
  - reference
keywords:
  - Waterline API
  - 工作流运维操作
  - 历史导出
---

# Waterline 与 Server API {#waterline-and-the-server-api}

Waterline 没有自己的 API。它的页面读取 Server 的 API，因此你在那里看到的一切，脚本也都能取得。每个请求都要带上 Server 令牌：

```bash
curl -H "Authorization: Bearer $TOKEN" http://localhost:8080/api/workflows
```

[Server API 参考](./polyglot/server-api-reference.md)说明了路由、标头和角色。对大多数任务来说，使用带 `--json` 的 [CLI](./polyglot/cli.mdx) 更简短。

## 各页面读取的内容 {#pages}

| Waterline 页面 | Server 路由 |
| --- | --- |
| 仪表板 | `GET /api/system/operator-dashboard/bounded`、`GET /api/system/health` |
| 工作流 | `GET /api/workflows` |
| 单个运行 | `GET /api/workflows/{id}/runs/{runId}` |
| 运行的历史 | `GET /api/workflows/{id}/runs/{runId}/history` |
| 运行的活动 | `GET /api/workflows/{id}/runs/{runId}/activities` |
| 运行为何没有进展 | `GET /api/workflows/{id}/runs/{runId}/debug` |
| Worker 与队列 | `GET /api/workers`、`GET /api/task-queues` |
| 计划 | `GET /api/schedules` |

要把运行的历史保存为文件，请使用 `GET /api/workflows/{id}/runs/{runId}/history/export`。其中包含该运行的载荷，因此请像对待生产数据一样对待这个文件。

## 各操作发送的请求 {#actions}

| 操作 | Server 路由 |
| --- | --- |
| 查询 | `POST /api/workflows/{id}/query/{name}` |
| 信号 | `POST /api/workflows/{id}/signal/{name}` |
| 更新 | `POST /api/workflows/{id}/update/{name}` |
| 取消、终止、修复、归档 | `POST /api/workflows/{id}/cancel`，其余操作把 `cancel` 换成 `terminate`、`repair` 或 `archive` |
| 重新驱动失败的运行 | `POST /api/workflows/{id}/runs/{runId}/redrive` |

viewer 可以读取数据和发送查询。其他操作需要 operator 或 admin 令牌。

你的脚本还在调用旧 Waterline 镜像的 `/waterline/api/…` 吗？请参阅迁移指南中的[脚本和 API 使用方](./waterline-migration.md#scripts-and-api-consumers)。
