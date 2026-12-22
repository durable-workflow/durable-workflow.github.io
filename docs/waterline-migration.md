---
sidebar_position: 14
title: Moving to the Server's Built-in Waterline
description: Move from the deprecated Waterline service image to the operator UI built into the Server, with every WATERLINE_* setting mapped to its replacement.
tags:
  - Waterline
  - operations
  - migration
keywords:
  - Waterline migration
  - Waterline service image deprecation
  - DW_WATERLINE_ENABLED
  - built-in operator UI
  - WATERLINE_ settings
---

# Moving to the Server's Built-in Waterline

Starting with Server 3.52.1, the Server serves Waterline, the operator UI,
from its own port. You no longer run a separate Waterline container next to
the Server. This guide moves a deployment of the Waterline service image to the
built-in UI.

| Distribution | Status | Support |
| --- | --- | --- |
| Waterline built into the Server (3.52.1 and later) | Current | Supported with each Server release. |
| `durableworkflow/waterline` service image (last release 2.25.12) | **Deprecated** as of Server 3.52.1. Announced on 2026-12-11. | Security fixes until **2027-06-30**. Unsupported after that date. |
| `durable-workflow/waterline` Composer package 2.x (embedded Laravel) | Frozen | Supported. Security fixes continue. No new features, and nothing is removed for existing users. |

Only the service image is deprecated. If you install the Composer package in
a Laravel application, nothing in this guide is required: the package keeps
working as it does today. That also covers the package's Laravel-hosted
service adapter (`WATERLINE_BACKEND=service` inside your own Laravel
application), which you can move to the built-in UI the same way when you are
ready.

The deprecation gives existing users six months, until 2027-06-30, to move.
You can run the image and the built-in UI side by side while you move, because
the image reaches the Server only through its public API.

Until you have moved, run image 2.16.0 or later. 2.14.0 and 2.15.0 contain a
Symfony version with known vulnerabilities (CVE-2026-118514 and
CVE-2026-118516).

## What changes

- **One process.** The UI is compiled into the Server binary. There is no
  Waterline container, database, `/data` volume, `APP_KEY` or PHP SDK hop.
  Embedding the UI adds about 283 KiB to the Server binary.
- **Off by default.** One setting turns it on: `DW_WATERLINE_ENABLED=true`.
  It is served at `/waterline` unless you set `DW_WATERLINE_PATH`.
- **Personal sign-in.** Each person signs in with their own Server token. The
  Server exchanges it for an `HttpOnly` session cookie and never stores the
  token. There is no shared deployment token and no anonymous access.
- **Roles from the Server.** A `viewer` token reads every page and runs
  workflow queries. An `operator` or `admin` token can also signal, update,
  cancel, terminate, repair, redrive, archive and change schedules. The UI
  hides controls the session cannot use, and the Server checks every request.
- **Namespaces in the UI.** You pick the namespace in the UI instead of fixing
  one with `WATERLINE_NAMESPACE`.
- **Browser-local saved views and preferences.** They live in the browser's
  local storage and never hold a token. Views saved in the image's database
  are not carried over; a view is now the list's URL, so share the link
  instead.
- **Cursor paging.** Run and schedule lists page with Next and Previous. The
  image's numbered pages, its 100-page limit and the
  `504 page_replay_budget_exceeded` refusal are gone. A list can show a bounded
  match count of up to 10,000 runs.
- **English only.** The built-in UI has no other interface languages.
- **Self-contained.** It loads nothing from a CDN or any other host, so it
  works on an air-gapped network, and it sends no telemetry. Every response
  under the path carries a strict Content-Security-Policy.
- **Same pages, same bookmarks.** Dashboard, workers and queues, schedules,
  services, version usage, the run lists and run detail keep their paths under
  the base path, for example `/waterline/flows/instances/{id}`.

## Move a deployment

1. **Upgrade the Server to 3.52.1 or later.** 3.52.1 adds the
   `dw_waterline_sessions` table, so run the new image's `schema-upgrade`
   first, as its release notes describe.
2. **Turn the UI on.** Add `DW_WATERLINE_ENABLED=true` to the Server's
   environment. Set `DW_WATERLINE_PATH` only to serve it somewhere other than
   `/waterline`. Carry over the environment badge with `DW_WATERLINE_ENV_NAME`
   and `DW_WATERLINE_ENV_COLOR`.
3. **Give people tokens.** Use `DW_VIEWER_TOKEN` where the image ran with
   `WATERLINE_ACCESS_MODE=read_only`. Operators sign in with
   `DW_OPERATOR_TOKEN` or `DW_ADMIN_TOKEN`. To give each person their own
   credential, enable runtime credentials and issue one per person with the
   `viewer` or `operator` role.
4. **Route the browser to the Server.** Point the hostname people used for
   the image at the Server, preferably on an origin of its own. See
   [reverse proxies and the base path](#reverse-proxy-and-base-path).
5. **Sign in and check the pages** you rely on, in each namespace you use.
6. **Re-create saved views** by opening each filtered list and bookmarking or
   saving it in the browser.
7. **Remove the image.** Stop the Waterline container, delete its `/data`
   volume or database, and remove every `WATERLINE_*` setting. Also remove any
   `DW_WATERLINE_DB_*` or `DW_WV_WATERLINE_DB_*` name from the Server's
   environment: the Server does not read them, warns about them as unknown
   `DW_*` names, and refuses to start with them when `DW_ENV_AUDIT_STRICT=1`.

## Docker Compose

Before, with the image's
[Compose service definition](https://github.com/durable-workflow/waterline/blob/main/deploy/docker-compose.service.yml):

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

After, the `waterline` service and its volume are gone, and the Server
service gains these settings:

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

Open `https://<server>/waterline/` and sign in with one of those tokens. When
you try it on a development machine over plain `http://`, also set
`DW_WATERLINE_COOKIE_SECURE: "false"`; keep it `true` behind HTTPS.

## Kubernetes

Before, a Deployment of the image with its own Service and storage:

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

After, delete that Deployment, its Service, its PersistentVolumeClaim and its
Secret, and add the settings to the Server.

With the Server's Helm chart, use a chart release that runs Server 3.52.1 or
later. The chart needs no Waterline values of its own: `config.extraEnv`
reaches every Server pod through the shared ConfigMap, and `auth.extra` adds
entries to the chart's Secret. With `auth.existingSecret`, add a
`DW_VIEWER_TOKEN` key to your own Secret instead.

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

Without the chart, add the same variables to the Server container's `env` or
to the ConfigMap and Secret it reads:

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

Sessions live in the Server's database, so every replica accepts a session
that another replica created. Liveness and readiness checks stay on the
Server's `/api/health` and `/api/ready`; the image's `/up` route is gone.

## Reverse proxy and base path {#reverse-proxy-and-base-path}

- **Path format.** `DW_WATERLINE_PATH` is an absolute path with a leading
  slash and no trailing slash, such as `/waterline` or `/ops/waterline`. The
  image's `WATERLINE_PATH` had no leading slash (`waterline`). The path cannot
  be under `/api` or `/metrics`.
- **Do not strip the prefix.** The Server writes the path into the page, the
  asset URLs and the cookie's `Path`. To serve Waterline at
  `https://ops.example.com/ops/waterline/`, set
  `DW_WATERLINE_PATH=/ops/waterline` and forward that path unchanged:

  ```nginx
  location /ops/waterline/ {
      proxy_pass http://durable-workflow-server:8080;
      proxy_set_header Host $host;
      proxy_set_header X-Forwarded-Proto $scheme;
  }
  ```

  With Traefik, route `PathPrefix(/ops/waterline)` without a strip-prefix
  middleware.
- **A hostname of its own.** `WATERLINE_DOMAIN` is gone. Give the UI its own
  hostname with a proxy or ingress rule that sends that host to the Server.
  Prefer a dedicated origin (scheme, host and port) for Waterline, not one
  shared with other web applications: any page on the same origin can use the
  browser's session cookie.
- **TLS on the proxy.** The Server does not terminate TLS. Keep
  `DW_WATERLINE_COOKIE_SECURE=true` (the default) behind an HTTPS proxy.
- **Only the UI path.** The UI calls only `{path}/session` and `{path}/api/*`.
  The proxy does not need to expose the Server's `/api` to browsers for it.
- **Keep the policy.** A proxy may add headers such as
  `Strict-Transport-Security`, but should not loosen the
  Content-Security-Policy the Server sends.

The [Server reference](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#operator-ui-waterline)
describes everything served under the path.

## Sign-in and roles

The image called the Server with one shared `WATERLINE_SERVER_TOKEN` and gated
writes itself with `WATERLINE_ACCESS_MODE`. The built-in UI drops both:

- Each person pastes a Server token on the sign-in page: a `viewer`,
  `operator` or `admin` token, a runtime credential with one of those roles, or
  `DW_AUTH_TOKEN`. Worker and metrics credentials cannot sign in.
- The Server exchanges the token for a session cookie
  (`__Secure-dw_waterline_session`, `HttpOnly`, `SameSite=Strict`). It stores
  only a hash of the session id in `dw_waterline_sessions`. The browser never
  keeps the token.
- "Read only for this session" on the sign-in page signs in as a viewer
  whatever the token's role, the way `WATERLINE_ACCESS_MODE=read_only` did.
- A viewer can run workflow queries, as the image's read-only mode allowed.
- A session ends after `DW_WATERLINE_SESSION_TTL_SECONDS` (default 8 hours),
  after `DW_WATERLINE_SESSION_IDLE_SECONDS` without use (default 30 minutes),
  at sign-out, or when the credential that signed in changes. Rotating
  `DW_OPERATOR_TOKEN` or revoking a runtime credential ends its sessions at
  their next request.
- A runtime credential bound to a tenant sees only its own namespace. Use one
  to pin people to a namespace, as `WATERLINE_NAMESPACE` did. Such a
  credential does not see the dashboard and health pages, which read
  Server-wide system routes; those need a static role token such as
  `DW_VIEWER_TOKEN`.
- Requests that change something need the session's CSRF token, which the UI
  sends. Cross-site requests are refused.

`WATERLINE_ALLOW_UNAUTHENTICATED` has no replacement. If an authenticating
proxy guarded the image, keep it in front of the Server as well; people still
sign in with a Server token behind it.

## Settings

The service image, its Compose file and the package configuration inside it
read 44 `WATERLINE_*` settings. Four have a Server replacement. The other 40
are gone, most of them because the process, database or embedded mode they
configured no longer exists.

| Setting | Replacement | Why |
| --- | --- | --- |
| `WATERLINE_PATH` | `DW_WATERLINE_PATH` (default `/waterline`) | Same purpose. Add the leading slash. It also needs `DW_WATERLINE_ENABLED=true`. |
| `WATERLINE_ENV_NAME` | `DW_WATERLINE_ENV_NAME` | Same badge, at most 64 characters. The old name is still read, with a warning, when the new one is unset. |
| `WATERLINE_ENV_COLOR` | `DW_WATERLINE_ENV_COLOR` | Takes a color name, not a hex value; see [environment badge colors](#environment-badge-colors). The old name is still read, with a warning. |
| `WATERLINE_WORKER_STALE_AFTER_SECONDS` | `DW_WORKER_STALE_AFTER_SECONDS` | The Server decides when a worker is stale. The image already ignored this setting in service mode. |
| `WATERLINE_BACKEND` | Gone | The Server serves the UI itself; there is no backend adapter to choose. |
| `WATERLINE_SERVER_ENDPOINT` | Gone | The UI is served by the Server it reads, on the same origin. |
| `WATERLINE_SERVER_TOKEN` | Gone | No shared token. Each person signs in with their own `DW_VIEWER_TOKEN`, `DW_OPERATOR_TOKEN`, `DW_ADMIN_TOKEN` or runtime credential. |
| `WATERLINE_NAMESPACE` | Gone | Chosen in the UI for each session. A tenant-bound runtime credential pins one namespace. |
| `WATERLINE_ACCESS_MODE` | Gone | The token's role decides. Use a `viewer` token, or "Read only for this session", for `read_only`; an `operator` or `admin` token for `operator`. |
| `WATERLINE_ALLOW_UNAUTHENTICATED` | Gone | There is no anonymous access. |
| `WATERLINE_READ_ONLY` | Gone | Embedded host setting. Use a `viewer` token. |
| `WATERLINE_DOMAIN` | Gone | The UI is served on the Server's host. Use a proxy for a separate hostname. |
| `WATERLINE_LOCALE` | Gone | The built-in UI is English only. |
| `WATERLINE_SERVER_REQUEST_TIMEOUT` | Gone | There is no PHP-to-Server hop. |
| `WATERLINE_BROWSER_REQUEST_TIMEOUT` | Gone | The UI uses a fixed request budget. An update wait uses its own `wait_timeout_seconds` plus headroom. |
| `WATERLINE_MIGRATION_TIMEOUT_SECONDS` | Gone | There is no Waterline database to migrate. Sessions use the Server's database and its `schema-upgrade`. |
| `WATERLINE_RUNTIME_ENVIRONMENT_OVERRIDES` | Gone | Laravel configuration-cache behavior. |
| `WATERLINE_ENGINE_SOURCE` | Gone | Embedded choice between Workflow 1 and 2 tables. Import Workflow 1 history into the Server with `POST /api/workflows/import/waterline-v1`. |
| `WATERLINE_HYBRID_MIGRATION_VIEW` | Gone | Embedded merged Workflow 1 and 2 list. |
| `WATERLINE_WORKFLOW_SORT_COLUMN` | Gone | Embedded Workflow 1 list order. The Server orders runs by start time, then ID. |
| `WATERLINE_HEALTH_TASK_DISPATCH_MODE` | Gone | Embedded Laravel queue readiness. |
| `WATERLINE_SOURCE_CONTEXT` | Gone | Embedded exception source excerpts, which were dropped. |
| `WATERLINE_SAVED_VIEWS_ENABLED` | Gone | Saved views are always available and stored in the browser. |
| `WATERLINE_SAVED_VIEW_SCOPE` | Gone | Saved views are per browser. |
| `WATERLINE_PREFERENCES_SCOPE` | Gone | Preferences are per browser. |
| `WATERLINE_RUN_DIAGNOSTICS_ACTIVITY_FAILURE_REPEAT_THRESHOLD` | Gone | Fixed at 3 repeats in the UI. |
| `WATERLINE_RUN_DIAGNOSTICS_WORKFLOW_TASK_FAILURE_ATTEMPT_THRESHOLD` | Gone | Fixed at 3 attempts in the UI. |
| `WATERLINE_RUN_DIAGNOSTICS_HISTORY_BUDGET_WARNING_RATIO` | Gone | The Server reports history budget pressure. Its thresholds follow `DW_V2_CONTINUE_AS_NEW_EVENT_THRESHOLD` and `DW_V2_CONTINUE_AS_NEW_SIZE_BYTES_THRESHOLD`. |
| `WATERLINE_RUN_DIAGNOSTICS_CONDITION_WAIT_SLA_SECONDS` | Gone | Fixed at 300 seconds in the UI. |
| `WATERLINE_CAPACITY_EVIDENCE_TENANT` | Gone | The capacity-evidence endpoint was dropped. |
| `WATERLINE_CAPACITY_PLAN_VERSION` | Gone | The capacity-evidence endpoint was dropped. |
| `WATERLINE_WORKFLOW_STORAGE_CONNECTION` | Gone | Embedded workflow database connection. The Server uses its own database settings. |
| `WATERLINE_WORKFLOW_DB_CONNECTION`, `WATERLINE_WORKFLOW_DB_DRIVER`, `WATERLINE_WORKFLOW_DB_HOST`, `WATERLINE_WORKFLOW_DB_PORT`, `WATERLINE_WORKFLOW_DB_DATABASE`, `WATERLINE_WORKFLOW_DB_USERNAME`, `WATERLINE_WORKFLOW_DB_PASSWORD`, `WATERLINE_WORKFLOW_DB_SOCKET` (8 settings) | Gone | Embedded workflow database connection, as above. Their `DW_WATERLINE_DB_*` and `DW_WV_WATERLINE_DB_*` aliases are gone too; remove them from the Server's environment. |
| `WATERLINE_IMAGE`, `WATERLINE_PORT`, `WATERLINE_APP_URL` | Gone | Compose file inputs for the image. The UI comes with the Server's image and port. |
| `WATERLINE_VERSION` | Gone | Image build argument. The Server's version identifies the UI. |

The image's other inputs are gone too:

- `APP_URL`, `APP_KEY` and the other Laravel settings (`APP_*`, `CACHE_*`,
  `LOG_*`, `SESSION_*`).
- `DATABASE_URL`, `DB_CONNECTION` and `DB_*` for Waterline's own database, and
  the `/data` volume. Don't confuse them with the Server's own `DB_*`
  settings, which stay.
- `PORT`. The UI listens on the Server's port.
- The Compose file's `DURABLE_WORKFLOW_SERVER_ENDPOINT`,
  `DURABLE_WORKFLOW_SERVER_TOKEN` and `DURABLE_WORKFLOW_NAMESPACE`.
- Configuration keys without an environment variable: `middleware`,
  `api_middleware`, `authorization.gates.*`, `observability.workflow_types`,
  `source_context.additional_roots` and `capacity_evidence.*`.

New Server settings with no image equivalent:

| Setting | Default | Meaning |
| --- | --- | --- |
| `DW_WATERLINE_ENABLED` | `false` | Serve the UI. |
| `DW_WATERLINE_COOKIE_SECURE` | `true` | Mark the session cookie `Secure`. Set `false` only for plain HTTP on a development machine. |
| `DW_WATERLINE_SESSION_TTL_SECONDS` | `28800` | A session's absolute lifetime, from 300 to 86400 seconds. |
| `DW_WATERLINE_SESSION_IDLE_SECONDS` | `1800` | How long a session may go unused, from 60 seconds up to the lifetime. |
| `DW_VIEWER_TOKEN` | unset | A read-only token for people who only look. It must differ from every other token. |

### Environment badge colors {#environment-badge-colors}

The image accepted hex values and drew anything it did not recognize as
neutral gray. The Server accepts only these names, and refuses to start when
the UI is enabled and the color is anything else. That includes a hex value
left in `WATERLINE_ENV_COLOR`, which the Server still reads. Convert it:

| Image value | Server value |
| --- | --- |
| `#0d6efd` or `#2563eb` | `blue` |
| `#198754` or `#28a745` | `green` |
| `#6f42c1` or `#7746ec` | `purple` |
| `#dc3545` | `red` |
| `#fd7e14` | `orange` |
| `#ffc107` | `yellow` |
| Any other value | `neutral` (the default) |

A color also needs a name: the Server refuses `DW_WATERLINE_ENV_COLOR` without
`DW_WATERLINE_ENV_NAME`.

## What was dropped

These capabilities of the image are not in the built-in UI:

| Capability | Why |
| --- | --- |
| Interface languages other than English | The built-in UI is English only. |
| Exception source-code excerpts | They read PHP source from the embedded Laravel host. The Server has no application source. |
| Workflow 1 PHP-serialized exceptions and logs | Embedded Workflow 1 tables only. The image always showed them empty. |
| Per-workflow-type application context and entity links | Configured only in host PHP configuration, with no environment variable. Search attributes stay visible on the run page. |
| Named workflow classification groups | They came from host PHP configuration. Filter by exact workflow type instead. |
| Embedded "labels" and "indexed metadata" filters | Embedded only. Filter with search attributes in the Server's query language. |
| Namespace-scope refusals panel | Only meaningful for an embedded per-application namespace allowlist. The Server refuses a wrong namespace on each request. |
| Cluster-wide view across namespaces | Server reads are per namespace. Switch namespaces in the UI. |
| Namespace capacity-evidence endpoint | No page used it. The Server still publishes the evidence in `GET /api/system/operator-metrics`. |
| Backend, maintenance-mode and stale-asset banners | There is one backend and no deployment token, Laravel maintenance mode does not apply, and the assets are built into the binary. The session's role is shown instead. |
| Server-side saved views and preferences | There is no Waterline database. They are stored in the browser. |
| Waterline's own JSON API (`/waterline/api/*`) | See [scripts and API consumers](#scripts-and-api-consumers). |
| Writing encrypted signal input | The image encrypted input with the PHP SDK. The browser shows protected payloads as protected but cannot write encrypted input. |

Until a later Server adds JSON previews, the run page and the service catalog
cannot show an activity or service-call result that is stored as an encoded
payload. They say so instead of showing the value.

## Scripts and API consumers {#scripts-and-api-consumers}

The image's own JSON API under `/waterline/api/*` is not part of the built-in
UI. On the Server, `{path}/api/*` is the Server's own API,
authenticated by the browser session and protected by the CSRF token. It
answers with Server response shapes, not Waterline's. It refuses an
`Authorization` header.

Point scripts, dashboards and agents at the Server's `/api/*` with a bearer
token instead. [Waterline and the Server API](./waterline-operator-api.md) lists
the route behind each page and action. Health probes move
from the image's `/up` to the Server's `/api/health` and `/api/ready`.

## Related guides

- [Monitoring](./monitoring.md) describes the Waterline views and the built-in
  UI.
- [Server](./polyglot/server.md) covers running the Server.
- [Compatibility](./compatibility.md) lists supported Waterline releases.
