---
sidebar_position: 14
title: 迁移到 Server 内置的 Waterline
description: 从已弃用的 Waterline 服务镜像迁移到 Server 内置的操作界面，并将每个 WATERLINE_* 设置映射到其替代项。
tags:
  - Waterline
  - operations
  - migration
keywords:
  - Waterline 迁移
  - Waterline 服务镜像弃用
  - DW_WATERLINE_ENABLED
  - 内置操作界面
  - WATERLINE_ 设置
---

# 迁移到 Server 内置的 Waterline {#moving-to-the-servers-built-in-waterline}

从 Server 3.52.1 开始，Server 从自己的端口提供操作界面 Waterline。你不再需要在 Server 旁边运行单独的 Waterline 容器。本指南说明如何将 Waterline 服务镜像的部署迁移到内置 UI。

| 发行形式 | 状态 | 支持 |
| --- | --- | --- |
| 内置于 Server 的 Waterline（3.52.1 及更高版本） | 当前形式 | 随每个 Server 发布受支持。 |
| `durableworkflow/waterline` 服务镜像（最后发布 2.25.12） | 自 Server 3.52.1 起**弃用**，于 2026-12-11 公告。 | 安全修复持续到 **2027-06-30**。此日期之后不再受支持。 |
| `durable-workflow/waterline` Composer 软件包 2.x（嵌入式 Laravel） | 已冻结 | 受支持。安全修复继续提供。不再添加新功能，也不会为现有用户移除任何功能。 |

只有服务镜像被弃用。如果你在 Laravel 应用中安装 Composer 软件包，则无需执行本指南中的任何步骤：该软件包会像现在一样继续工作。这也包括该软件包在 Laravel 中托管的服务适配器（在你自己的 Laravel 应用中设置 `WATERLINE_BACKEND=service`），准备就绪时，你可以用同样的方式将其迁移到内置 UI。

此次弃用为现有用户留出六个月（至 2027-06-30）完成迁移。迁移期间，你可以让镜像和内置 UI 并行运行，因为镜像只通过公开 API 访问 Server。

迁移完成之前，请运行 2.16.0 或更高版本的镜像。2.14.0 和 2.15.0 包含的 Symfony 版本有已知漏洞（CVE-2026-118514 和 CVE-2026-118516）。

## 变化内容 {#what-changes}

- **单一进程**：UI 编译进 Server 二进制文件。不再有 Waterline 容器、数据库、`/data` 卷、`APP_KEY` 或 PHP SDK 中转。嵌入该 UI 使 Server 二进制文件增大约 283 KiB。
- **默认关闭**：一个设置即可启用：`DW_WATERLINE_ENABLED=true`。除非设置 `DW_WATERLINE_PATH`，否则它在 `/waterline` 提供。
- **个人登录**：每个人用自己的 Server 令牌登录。Server 将其换成 `HttpOnly` 会话 Cookie，且从不存储该令牌。不再有共享的部署令牌，也没有匿名访问。
- **角色来自 Server**：`viewer` 令牌可以读取所有页面并运行工作流查询。`operator` 或 `admin` 令牌还可以发送信号、更新、取消、终止、修复、重新驱动、归档和更改计划。UI 会隐藏会话无法使用的控件，Server 会检查每个请求。
- **在 UI 中选择命名空间**：你在 UI 中选择命名空间，而不是用 `WATERLINE_NAMESPACE` 固定一个命名空间。
- **浏览器本地的已保存视图和偏好**：它们存放在浏览器的本地存储中，从不包含令牌。保存在镜像数据库中的视图不会迁移过来；视图现在就是列表的 URL，因此请改为分享链接。
- **游标分页**：运行列表和计划列表使用“下一页”和“上一页”翻页。镜像的编号分页、100 页上限以及 `504 page_replay_budget_exceeded` 拒绝都已取消。列表最多可显示 10,000 个运行实例的有界匹配计数。
- **仅英文**：内置 UI 没有其他界面语言。
- **自包含**：它不从 CDN 或任何其他主机加载内容，因此可在隔离网络中运行，也不发送遥测数据。该路径下的每个响应都带有严格的 Content-Security-Policy。
- **相同的页面，相同的书签**：仪表板、Worker 与队列、计划、服务、版本使用情况、运行列表和运行详情在基础路径下保持原有路径，例如 `/waterline/flows/instances/{id}`。

## 迁移部署 {#move-a-deployment}

1. **将 Server 升级到 3.52.1 或更高版本。** 3.52.1 新增 `dw_waterline_sessions` 表，因此请按照发布说明，先运行新镜像的 `schema-upgrade`。
2. **启用 UI。** 将 `DW_WATERLINE_ENABLED=true` 添加到 Server 的环境中。只有在需要在 `/waterline` 以外的位置提供它时，才设置 `DW_WATERLINE_PATH`。使用 `DW_WATERLINE_ENV_NAME` 和 `DW_WATERLINE_ENV_COLOR` 保留环境标识。
3. **为人员分配令牌。** 镜像原先以 `WATERLINE_ACCESS_MODE=read_only` 运行的场景，改用 `DW_VIEWER_TOKEN`。运维人员使用 `DW_OPERATOR_TOKEN` 或 `DW_ADMIN_TOKEN` 登录。要为每个人提供各自的凭据，请启用运行时凭据，并为每人签发一个具有 `viewer` 或 `operator` 角色的凭据。
4. **将浏览器流量路由到 Server。** 将人们访问镜像时使用的主机名指向 Server，最好使用独立的源。参见[反向代理和基础路径](#reverse-proxy-and-base-path)。
5. **登录并检查**你依赖的页面，覆盖你使用的每个命名空间。
6. **重新创建已保存视图**：打开每个筛选后的列表，在浏览器中添加书签或保存。
7. **移除镜像。** 停止 Waterline 容器，删除其 `/data` 卷或数据库，并移除所有 `WATERLINE_*` 设置。同时从 Server 的环境中移除所有 `DW_WATERLINE_DB_*` 或 `DW_WV_WATERLINE_DB_*` 名称：Server 不读取它们，会将其作为未知 `DW_*` 名称发出警告，并在 `DW_ENV_AUDIT_STRICT=1` 时拒绝带着它们启动。

## Docker Compose {#docker-compose}

迁移前，使用镜像的 [Compose 服务定义](https://github.com/durable-workflow/waterline/blob/main/deploy/docker-compose.service.yml)：

```yaml
services:
  waterline:
    image: durableworkflow/waterline:2.25.12
    restart: unless-stopped
    ports:
      - "127.0.0.1:8080:8080"
    environment:
      APP_URL: https://waterline.example.com
      WATERLINE_SERVER_ENDPOINT: https://workflow.example.com
      WATERLINE_SERVER_TOKEN: ${DURABLE_WORKFLOW_SERVER_TOKEN}
      WATERLINE_NAMESPACE: orders
      WATERLINE_ACCESS_MODE: read_only
      WATERLINE_ALLOW_UNAUTHENTICATED: "true"
      WATERLINE_ENV_NAME: production
      WATERLINE_ENV_COLOR: "#dc3545"
      DB_CONNECTION: sqlite
      DB_DATABASE: /data/waterline.sqlite
    volumes:
      - waterline-data:/data

volumes:
  waterline-data:
```

迁移后，`waterline` 服务及其卷都已移除，Server 服务新增以下设置：

```yaml
services:
  server:
    image: durableworkflow/server:3.52.1
    environment:
      # ...the Server's existing settings...
      DW_WATERLINE_ENABLED: "true"
      DW_WATERLINE_ENV_NAME: production
      DW_WATERLINE_ENV_COLOR: red
      DW_VIEWER_TOKEN: ${DW_VIEWER_TOKEN}
      DW_OPERATOR_TOKEN: ${DW_OPERATOR_TOKEN}
```

打开 `https://<server>/waterline/`，使用其中一个令牌登录。在开发机上通过纯 `http://` 试用时，还需设置 `DW_WATERLINE_COOKIE_SECURE: "false"`；在 HTTPS 之后请保持为 `true`。

## Kubernetes {#kubernetes}

迁移前，镜像以 Deployment 运行，并有自己的 Service 和存储：

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: waterline
spec:
  replicas: 1
  selector:
    matchLabels:
      app: waterline
  template:
    metadata:
      labels:
        app: waterline
    spec:
      containers:
        - name: waterline
          image: durableworkflow/waterline:2.25.12
          ports:
            - containerPort: 8080
          env:
            - name: WATERLINE_SERVER_ENDPOINT
              value: http://durable-workflow-server:8080
            - name: WATERLINE_SERVER_TOKEN
              valueFrom:
                secretKeyRef:
                  name: waterline
                  key: server-token
            - name: WATERLINE_NAMESPACE
              value: orders
            - name: WATERLINE_ACCESS_MODE
              value: read_only
          volumeMounts:
            - name: data
              mountPath: /data
      volumes:
        - name: data
          persistentVolumeClaim:
            claimName: waterline-data
```

迁移后，删除该 Deployment、其 Service、PersistentVolumeClaim 和 Secret，并将设置添加到 Server。

使用 Server 的 Helm chart 时，请选用运行 Server 3.52.1 或更高版本的 chart 发布。该 chart 不需要自己的 Waterline 值：`config.extraEnv` 通过共享 ConfigMap 传递到每个 Server Pod，`auth.extra` 向 chart 的 Secret 添加条目。使用 `auth.existingSecret` 时，请改为在你自己的 Secret 中添加 `DW_VIEWER_TOKEN` 键。

```yaml
config:
  extraEnv:
    DW_WATERLINE_ENABLED: "true"
    DW_WATERLINE_ENV_NAME: production
    DW_WATERLINE_ENV_COLOR: red
auth:
  extra:
    DW_VIEWER_TOKEN: replace-with-a-long-random-token
server:
  ingress:
    enabled: true
    hosts:
      # Keep your existing API host entries next to this one.
      - host: waterline.example.com
        paths:
          - path: /waterline
            pathType: Prefix
    tls:
      - secretName: waterline-tls
        hosts:
          - waterline.example.com
```

不使用 chart 时，将相同的变量添加到 Server 容器的 `env`，或添加到它读取的 ConfigMap 和 Secret：

```yaml
env:
  - name: DW_WATERLINE_ENABLED
    value: "true"
  - name: DW_VIEWER_TOKEN
    valueFrom:
      secretKeyRef:
        name: durable-workflow
        key: DW_VIEWER_TOKEN
```

会话存储在 Server 的数据库中，因此每个副本都接受由其他副本创建的会话。存活检查和就绪检查仍使用 Server 的 `/api/health` 和 `/api/ready`；镜像的 `/up` 路由已取消。

## 反向代理和基础路径 {#reverse-proxy-and-base-path}

- **路径格式**：`DW_WATERLINE_PATH` 是以斜杠开头、不以斜杠结尾的绝对路径，例如 `/waterline` 或 `/ops/waterline`。镜像的 `WATERLINE_PATH` 没有开头的斜杠（`waterline`）。该路径不能位于 `/api` 或 `/metrics` 之下。
- **不要剥离前缀**：Server 会将该路径写入页面、资源 URL 和 Cookie 的 `Path`。要在 `https://ops.example.com/ops/waterline/` 提供 Waterline，请设置 `DW_WATERLINE_PATH=/ops/waterline`，并原样转发该路径：

  ```nginx
  location /ops/waterline/ {
      proxy_pass http://durable-workflow-server:8080;
      proxy_set_header Host $host;
      proxy_set_header X-Forwarded-Proto $scheme;
  }
  ```

  使用 Traefik 时，路由 `PathPrefix(/ops/waterline)`，不要使用剥离前缀的中间件。
- **独立主机名**：`WATERLINE_DOMAIN` 已取消。通过将该主机发送到 Server 的代理或 ingress 规则，为 UI 提供独立的主机名。Waterline 最好使用专用的源（协议、主机和端口），不要与其他 Web 应用共享：同一源上的任何页面都能使用浏览器的会话 Cookie。
- **在代理上终止 TLS**：Server 不终止 TLS。在 HTTPS 代理之后，保持 `DW_WATERLINE_COOKIE_SECURE=true`（默认值）。
- **只需 UI 路径**：UI 只调用 `{path}/session` 和 `{path}/api/*`。代理无需为此向浏览器公开 Server 的 `/api`。
- **保留安全策略**：代理可以添加 `Strict-Transport-Security` 等标头，但不应放宽 Server 发送的 Content-Security-Policy。

[Server 参考（英文）](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#operator-ui-waterline)说明了该路径下提供的全部内容。

## 登录和角色 {#sign-in-and-roles}

镜像使用一个共享的 `WATERLINE_SERVER_TOKEN` 调用 Server，并自行用 `WATERLINE_ACCESS_MODE` 控制写入。内置 UI 两者都不再使用：

- 每个人在登录页粘贴一个 Server 令牌：`viewer`、`operator` 或 `admin` 令牌，具有其中某个角色的运行时凭据，或 `DW_AUTH_TOKEN`。Worker 凭据和指标凭据无法登录。
- Server 将令牌换成会话 Cookie（`__Secure-dw_waterline_session`，`HttpOnly`，`SameSite=Strict`）。它只在 `dw_waterline_sessions` 中存储会话 ID 的哈希。浏览器从不保存令牌。
- 登录页上的“Read only for this session”会以 viewer 身份登录，无论令牌是什么角色，效果与 `WATERLINE_ACCESS_MODE=read_only` 相同。
- viewer 可以运行工作流查询，与镜像的只读模式允许的一样。
- 会话在以下情况结束：达到 `DW_WATERLINE_SESSION_TTL_SECONDS`（默认 8 小时）；闲置达到 `DW_WATERLINE_SESSION_IDLE_SECONDS`（默认 30 分钟）；退出登录；或用于登录的凭据发生变化。轮换 `DW_OPERATOR_TOKEN` 或吊销运行时凭据后，其会话会在下一次请求时结束。
- 绑定到租户的运行时凭据只能看到自己的命名空间。可以用它将人员限定在某个命名空间，就像 `WATERLINE_NAMESPACE` 所做的那样。这类凭据看不到仪表板和健康页面，因为这些页面读取 Server 级系统路由；它们需要 `DW_VIEWER_TOKEN` 等静态角色令牌。
- 会产生变更的请求需要会话的 CSRF 令牌，UI 会自动发送。跨站请求会被拒绝。

`WATERLINE_ALLOW_UNAUTHENTICATED` 没有替代项。如果原先有身份验证代理保护镜像，请同样将其保留在 Server 之前；在它之后，人们仍需用 Server 令牌登录。

## 设置 {#settings}

服务镜像、其 Compose 文件以及其中的软件包配置共读取 44 个 `WATERLINE_*` 设置。其中 4 个有 Server 替代项。其余 40 个已取消，大多是因为它们所配置的进程、数据库或嵌入模式已不复存在。

| 设置 | 替代项 | 原因 |
| --- | --- | --- |
| `WATERLINE_PATH` | `DW_WATERLINE_PATH`（默认 `/waterline`） | 用途相同。需添加开头的斜杠。还需要 `DW_WATERLINE_ENABLED=true`。 |
| `WATERLINE_ENV_NAME` | `DW_WATERLINE_ENV_NAME` | 相同的标识，最多 64 个字符。未设置新名称时，仍会读取旧名称并发出警告。 |
| `WATERLINE_ENV_COLOR` | `DW_WATERLINE_ENV_COLOR` | 取颜色名称，而不是十六进制值；参见[环境标识颜色](#environment-badge-colors)。仍会读取旧名称并发出警告。 |
| `WATERLINE_WORKER_STALE_AFTER_SECONDS` | `DW_WORKER_STALE_AFTER_SECONDS` | 由 Server 判断 Worker 何时过时。镜像本就忽略此设置。 |
| `WATERLINE_BACKEND` | 已取消 | Server 自行提供 UI；没有需要选择的后端适配器。 |
| `WATERLINE_SERVER_ENDPOINT` | 已取消 | UI 由它所读取的 Server 在同一源上提供。 |
| `WATERLINE_SERVER_TOKEN` | 已取消 | 没有共享令牌。每个人使用自己的 `DW_VIEWER_TOKEN`、`DW_OPERATOR_TOKEN`、`DW_ADMIN_TOKEN` 或运行时凭据登录。 |
| `WATERLINE_NAMESPACE` | 已取消 | 每个会话在 UI 中选择。绑定租户的运行时凭据可固定一个命名空间。 |
| `WATERLINE_ACCESS_MODE` | 已取消 | 由令牌的角色决定。`read_only` 对应 `viewer` 令牌或“Read only for this session”；`operator` 对应 `operator` 或 `admin` 令牌。 |
| `WATERLINE_ALLOW_UNAUTHENTICATED` | 已取消 | 没有匿名访问。 |
| `WATERLINE_READ_ONLY` | 已取消 | 嵌入式宿主设置。请使用 `viewer` 令牌。 |
| `WATERLINE_DOMAIN` | 已取消 | UI 在 Server 的主机上提供。如需单独的主机名，请使用代理。 |
| `WATERLINE_LOCALE` | 已取消 | 内置 UI 仅提供英文。 |
| `WATERLINE_SERVER_REQUEST_TIMEOUT` | 已取消 | 不再有 PHP 到 Server 的中转。 |
| `WATERLINE_BROWSER_REQUEST_TIMEOUT` | 已取消 | UI 使用固定的请求时间预算。更新等待使用其自身的 `wait_timeout_seconds` 加上余量。 |
| `WATERLINE_MIGRATION_TIMEOUT_SECONDS` | 已取消 | 没有需要迁移的 Waterline 数据库。会话使用 Server 的数据库及其 `schema-upgrade`。 |
| `WATERLINE_RUNTIME_ENVIRONMENT_OVERRIDES` | 已取消 | Laravel 配置缓存行为。 |
| `WATERLINE_ENGINE_SOURCE` | 已取消 | 嵌入式下在 Workflow 1 和 2 表之间的选择。使用 `POST /api/workflows/import/waterline-v1` 将 Workflow 1 历史导入 Server。 |
| `WATERLINE_HYBRID_MIGRATION_VIEW` | 已取消 | 嵌入式下合并 Workflow 1 和 2 的列表。 |
| `WATERLINE_WORKFLOW_SORT_COLUMN` | 已取消 | 嵌入式 Workflow 1 列表的排序。Server 按启动时间、再按 ID 排序运行实例。 |
| `WATERLINE_HEALTH_TASK_DISPATCH_MODE` | 已取消 | 嵌入式 Laravel 队列就绪状态。 |
| `WATERLINE_SOURCE_CONTEXT` | 已取消 | 嵌入式异常源代码摘录，该功能已移除。 |
| `WATERLINE_SAVED_VIEWS_ENABLED` | 已取消 | 已保存视图始终可用，并存储在浏览器中。 |
| `WATERLINE_SAVED_VIEW_SCOPE` | 已取消 | 已保存视图按浏览器区分。 |
| `WATERLINE_PREFERENCES_SCOPE` | 已取消 | 偏好按浏览器区分。 |
| `WATERLINE_RUN_DIAGNOSTICS_ACTIVITY_FAILURE_REPEAT_THRESHOLD` | 已取消 | 在 UI 中固定为 3 次重复。 |
| `WATERLINE_RUN_DIAGNOSTICS_WORKFLOW_TASK_FAILURE_ATTEMPT_THRESHOLD` | 已取消 | 在 UI 中固定为 3 次尝试。 |
| `WATERLINE_RUN_DIAGNOSTICS_HISTORY_BUDGET_WARNING_RATIO` | 已取消 | 由 Server 报告历史预算压力。其阈值遵循 `DW_V2_CONTINUE_AS_NEW_EVENT_THRESHOLD` 和 `DW_V2_CONTINUE_AS_NEW_SIZE_BYTES_THRESHOLD`。 |
| `WATERLINE_RUN_DIAGNOSTICS_CONDITION_WAIT_SLA_SECONDS` | 已取消 | 在 UI 中固定为 300 秒。 |
| `WATERLINE_CAPACITY_EVIDENCE_TENANT` | 已取消 | 容量证据端点已移除。 |
| `WATERLINE_CAPACITY_PLAN_VERSION` | 已取消 | 容量证据端点已移除。 |
| `WATERLINE_WORKFLOW_STORAGE_CONNECTION` | 已取消 | 嵌入式工作流数据库连接。Server 使用自己的数据库设置。 |
| `WATERLINE_WORKFLOW_DB_CONNECTION`、`WATERLINE_WORKFLOW_DB_DRIVER`、`WATERLINE_WORKFLOW_DB_HOST`、`WATERLINE_WORKFLOW_DB_PORT`、`WATERLINE_WORKFLOW_DB_DATABASE`、`WATERLINE_WORKFLOW_DB_USERNAME`、`WATERLINE_WORKFLOW_DB_PASSWORD`、`WATERLINE_WORKFLOW_DB_SOCKET`（8 个设置） | 已取消 | 嵌入式工作流数据库连接，同上。它们的 `DW_WATERLINE_DB_*` 和 `DW_WV_WATERLINE_DB_*` 别名也已取消；请从 Server 的环境中移除。 |
| `WATERLINE_IMAGE`、`WATERLINE_PORT`、`WATERLINE_APP_URL` | 已取消 | 镜像的 Compose 文件输入。UI 随 Server 的镜像和端口提供。 |
| `WATERLINE_VERSION` | 已取消 | 镜像构建参数。由 Server 的版本标识 UI。 |

镜像的其他输入也已取消：

- `APP_URL`、`APP_KEY` 及其他 Laravel 设置（`APP_*`、`CACHE_*`、`LOG_*`、`SESSION_*`）。
- 用于 Waterline 自有数据库的 `DATABASE_URL`、`DB_CONNECTION` 和 `DB_*`，以及 `/data` 卷。不要将它们与 Server 自己的 `DB_*` 设置混淆，后者保持不变。
- `PORT`。UI 监听 Server 的端口。
- Compose 文件中的 `DURABLE_WORKFLOW_SERVER_ENDPOINT`、`DURABLE_WORKFLOW_SERVER_TOKEN` 和 `DURABLE_WORKFLOW_NAMESPACE`。
- 没有环境变量的配置键：`middleware`、`api_middleware`、`authorization.gates.*`、`observability.workflow_types`、`source_context.additional_roots` 和 `capacity_evidence.*`。

镜像中没有对应项的新 Server 设置：

| 设置 | 默认值 | 含义 |
| --- | --- | --- |
| `DW_WATERLINE_ENABLED` | `false` | 提供 UI。 |
| `DW_WATERLINE_COOKIE_SECURE` | `true` | 将会话 Cookie 标记为 `Secure`。仅在开发机上使用纯 HTTP 时设为 `false`。 |
| `DW_WATERLINE_SESSION_TTL_SECONDS` | `28800` | 会话的绝对有效期，取值 300 至 86400 秒。 |
| `DW_WATERLINE_SESSION_IDLE_SECONDS` | `1800` | 会话允许闲置的时长，从 60 秒到有效期上限。 |
| `DW_VIEWER_TOKEN` | 未设置 | 供只查看的人员使用的只读令牌。它必须与其他所有令牌都不同。 |

### 环境标识颜色 {#environment-badge-colors}

镜像接受十六进制值，并将无法识别的值显示为中性灰色。Server 只接受以下名称；启用 UI 且颜色为其他任何值时，Server 拒绝启动。这也包括遗留在 `WATERLINE_ENV_COLOR` 中的十六进制值，Server 仍会读取该设置。请按下表转换：

| 镜像值 | Server 值 |
| --- | --- |
| `#0d6efd` 或 `#2563eb` | `blue` |
| `#198754` 或 `#28a745` | `green` |
| `#6f42c1` 或 `#7746ec` | `purple` |
| `#dc3545` | `red` |
| `#fd7e14` | `orange` |
| `#ffc107` | `yellow` |
| 其他任何值 | `neutral`（默认值） |

颜色还需要搭配名称：没有 `DW_WATERLINE_ENV_NAME` 时，Server 拒绝 `DW_WATERLINE_ENV_COLOR`。

## 已移除的功能 {#what-was-dropped}

镜像的以下功能不在内置 UI 中：

| 功能 | 原因 |
| --- | --- |
| 英文以外的界面语言 | 内置 UI 仅提供英文。 |
| 异常源代码摘录 | 它们从嵌入式 Laravel 宿主读取 PHP 源代码。Server 没有应用源代码。 |
| Workflow 1 的 PHP 序列化异常和日志 | 仅限嵌入式 Workflow 1 表。镜像中它们始终为空。 |
| 按工作流类型配置的应用上下文和实体链接 | 只能在宿主 PHP 配置中设置，没有环境变量。搜索属性仍显示在运行页面上。 |
| 命名的工作流分类组 | 它们来自宿主 PHP 配置。请改为按精确的工作流类型筛选。 |
| 嵌入式“labels”和“indexed metadata”筛选器 | 仅限嵌入式。请在 Server 的查询语言中使用搜索属性筛选。 |
| 命名空间范围拒绝面板 | 仅对嵌入式按应用配置的命名空间允许列表有意义。Server 会在每个请求中拒绝错误的命名空间。 |
| 跨命名空间的集群级视图 | Server 按命名空间读取。请在 UI 中切换命名空间。 |
| 命名空间容量证据端点 | 没有页面使用它。Server 仍在 `GET /api/system/operator-metrics` 中发布这些证据。 |
| 后端、维护模式和过期资源横幅 | 只有一个后端且没有部署令牌，Laravel 维护模式不适用，资源也已内置于二进制文件中。改为显示会话的角色。 |
| 服务端已保存视图和偏好 | 没有 Waterline 数据库。它们存储在浏览器中。 |
| Waterline 自己的 JSON API（`/waterline/api/*`） | 参见[脚本和 API 使用方](#scripts-and-api-consumers)。 |
| 写入加密的信号输入 | 镜像使用 PHP SDK 加密输入。浏览器会将受保护的载荷显示为受保护，但无法写入加密输入。 |

在后续 Server 版本加入 JSON 预览之前，运行页面和服务目录无法显示以编码载荷存储的活动结果或服务调用结果。它们会明确说明这一点，而不是显示该值。

## 脚本和 API 使用方 {#scripts-and-api-consumers}

镜像自己位于 `/waterline/api/*` 下的 JSON API 不属于内置 UI。在 Server 上，`{path}/api/*` 是 Server 自己的 API，通过浏览器会话进行身份验证，并受 CSRF 令牌保护。它以 Server 响应结构作答，而不是 Waterline 的结构。它会拒绝 `Authorization` 标头。

请改为让脚本、仪表板和智能体使用 bearer 令牌访问 Server 的 `/api/*`。[Waterline 使用的路由](./polyglot/server-api-reference.md#waterline)列出了每个页面背后的路由。健康探针从镜像的 `/up` 改为 Server 的 `/api/health` 和 `/api/ready`。

## 相关指南 {#related-guides}

- [监控](./monitoring.md)介绍 Waterline 视图和内置 UI。
- [Server](./polyglot/server.md)介绍如何运行 Server。
- [兼容性](./compatibility.md)列出受支持的 Waterline 发布。
