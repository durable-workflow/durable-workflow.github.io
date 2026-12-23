---
sidebar_position: 14
title: Server の組み込み Waterline への移行
description: 非推奨の Waterline サービスイメージから Server に組み込まれた運用 UI へ移行します。すべての WATERLINE_* 設定について置き換え先を示します。
tags:
  - Waterline
  - operations
  - migration
keywords:
  - Waterline の移行
  - Waterline サービスイメージの非推奨化
  - DW_WATERLINE_ENABLED
  - 組み込みの運用 UI
  - WATERLINE_ 設定
---

# Server の組み込み Waterline への移行 {#moving-to-the-servers-built-in-waterline}

Server 3.52.1 から、Server は運用 UI の Waterline を自身のポートから提供します。Server の隣で独立した Waterline コンテナーを動かす必要はなくなりました。このガイドでは、Waterline サービスイメージのデプロイを組み込み UI へ移行します。

| 配布形態 | 状態 | サポート |
| --- | --- | --- |
| Server に組み込まれた Waterline（3.52.1 以降） | 現行 | Server の各リリースとともにサポートされます。 |
| `durableworkflow/waterline` サービスイメージ（最終リリース 2.25.12） | Server 3.52.1 で**非推奨**。2026-12-11 に告知。 | セキュリティ修正は **2027-06-30** まで提供されます。その日以降はサポート対象外です。 |
| `durable-workflow/waterline` Composer パッケージ 2.x（組み込み Laravel） | 凍結 | サポートされます。セキュリティ修正は継続します。新機能はなく、既存ユーザー向けの機能も削除されません。 |

非推奨になったのはサービスイメージだけです。Laravel アプリケーションに Composer パッケージをインストールしている場合、このガイドの作業は不要で、パッケージは現在と同じように動き続けます。パッケージの Laravel ホスト型サービスアダプター（自分の Laravel アプリケーション内での `WATERLINE_BACKEND=service`）も同様で、準備ができたら同じ方法で組み込み UI へ移行できます。

非推奨化により、既存ユーザーには 2027-06-30 までの 6 か月の移行期間があります。イメージは公開 API を通じてのみ Server にアクセスするため、移行中はイメージと組み込み UI を並行して動かせます。

移行が済むまでは、イメージ 2.16.0 以降を使ってください。2.14.0 と 2.15.0 には、既知の脆弱性（CVE-2026-118514 と CVE-2026-118516）がある Symfony が含まれています。

## 変わる点 {#what-changes}

- **単一プロセス。** UI は Server バイナリにコンパイルされています。Waterline のコンテナー、データベース、`/data` ボリューム、`APP_KEY`、PHP SDK を経由する通信はありません。UI の組み込みによる Server バイナリの増加は約 283 KiB です。
- **既定では無効。** `DW_WATERLINE_ENABLED=true` の設定一つで有効になります。`DW_WATERLINE_PATH` を設定しない限り `/waterline` で提供されます。
- **個人ごとのサインイン。** 各利用者は自分の Server トークンでサインインします。Server はそれを `HttpOnly` のセッション Cookie と交換し、トークン自体は保存しません。共有のデプロイトークンも匿名アクセスもありません。
- **ロールは Server から。** `viewer` トークンはすべてのページを読み、ワークフローのクエリを実行できます。`operator` または `admin` トークンでは、さらにシグナル、更新、キャンセル、強制終了、修復、再投入（redrive）、アーカイブ、スケジュールの変更ができます。UI はセッションで使えない操作を隠し、Server はすべてのリクエストを検査します。
- **名前空間は UI で選択。** `WATERLINE_NAMESPACE` で一つに固定する代わりに、UI で名前空間を選びます。
- **保存済みビューと設定はブラウザーに保存。** ブラウザーのローカルストレージに保存され、トークンを保持することはありません。イメージのデータベースに保存したビューは引き継がれません。ビューは一覧の URL そのものになったので、リンクを共有してください。
- **カーソルによるページ送り。** 実行とスケジュールの一覧は「Next」と「Previous」でページを送ります。イメージの番号付きページ、100 ページの上限、`504 page_replay_budget_exceeded` による拒否はなくなりました。一覧には最大 10,000 件までの上限付き一致件数を表示できます。
- **英語のみ。** 組み込み UI には英語以外のインターフェース言語はありません。
- **自己完結。** CDN などの外部ホストから何も読み込まないため、エアギャップ環境でも動作し、テレメトリも送信しません。パス配下のすべてのレスポンスには厳格な Content-Security-Policy が付きます。
- **同じページ、同じブックマーク。** ダッシュボード、Worker とキュー、スケジュール、サービス、バージョン使用状況、実行一覧、実行詳細は、ベースパス配下で同じパスを保ちます。例：`/waterline/flows/instances/{id}`。

## デプロイを移行する {#move-a-deployment}

1. **Server を 3.52.1 以降にアップグレードします。** 3.52.1 では `dw_waterline_sessions` テーブルが追加されるため、リリースノートの説明どおり、まず新しいイメージの `schema-upgrade` を実行します。
2. **UI を有効にします。** Server の環境に `DW_WATERLINE_ENABLED=true` を追加します。`/waterline` 以外で提供する場合だけ `DW_WATERLINE_PATH` を設定します。環境バッジは `DW_WATERLINE_ENV_NAME` と `DW_WATERLINE_ENV_COLOR` で引き継ぎます。
3. **利用者にトークンを配布します。** イメージを `WATERLINE_ACCESS_MODE=read_only` で動かしていた場合は `DW_VIEWER_TOKEN` を使います。運用者は `DW_OPERATOR_TOKEN` または `DW_ADMIN_TOKEN` でサインインします。利用者ごとに個別の認証情報を渡すには、ランタイム認証情報を有効にし、`viewer` または `operator` ロールで一人に一つずつ発行します。
4. **ブラウザーの接続先を Server に向けます。** イメージに使っていたホスト名を Server に向けます。できれば専用のオリジンにしてください。[リバースプロキシとベースパス](#reverse-proxy-and-base-path)を参照してください。
5. **サインインしてページを確認します。** 利用している各名前空間で、必要なページを確認します。
6. **保存済みビューを作り直します。** 絞り込んだ各一覧を開き、ブックマークするかブラウザーに保存します。
7. **イメージを撤去します。** Waterline コンテナーを停止し、その `/data` ボリュームまたはデータベースを削除し、すべての `WATERLINE_*` 設定を削除します。Server の環境にある `DW_WATERLINE_DB_*` や `DW_WV_WATERLINE_DB_*` の名前もすべて削除してください。Server はこれらを読まず、未知の `DW_*` 名として警告し、`DW_ENV_AUDIT_STRICT=1` のときは起動を拒否します。

## Docker Compose {#docker-compose}

移行前は、イメージの [Compose サービス定義](https://github.com/durable-workflow/waterline/blob/main/deploy/docker-compose.service.yml)を使っています。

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

移行後は、`waterline` サービスとそのボリュームがなくなり、Server サービスに次の設定が加わります。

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

`https://<server>/waterline/` を開き、これらのトークンのいずれかでサインインします。開発マシンで平文の `http://` を使って試す場合は、`DW_WATERLINE_COOKIE_SECURE: "false"` も設定してください。HTTPS の背後では `true` のままにします。

## Kubernetes {#kubernetes}

移行前は、独自の Service とストレージを持つイメージの Deployment を使っています。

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

移行後は、その Deployment、Service、PersistentVolumeClaim、Secret を削除し、Server に設定を追加します。

Server の Helm チャートを使う場合は、Server 3.52.1 以降を実行するチャートリリースを使います。チャートに Waterline 専用の値は不要です。`config.extraEnv` は共有 ConfigMap を通じてすべての Server Pod に届き、`auth.extra` はチャートの Secret にエントリーを追加します。`auth.existingSecret` を使う場合は、代わりに自分の Secret に `DW_VIEWER_TOKEN` キーを追加してください。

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

チャートを使わない場合は、同じ変数を Server コンテナーの `env`、またはコンテナーが読む ConfigMap と Secret に追加します。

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

セッションは Server のデータベースに保存されるため、別のレプリカが作成したセッションもすべてのレプリカで受け付けられます。liveness と readiness のチェックは引き続き Server の `/api/health` と `/api/ready` を使います。イメージの `/up` ルートはなくなりました。

## リバースプロキシとベースパス {#reverse-proxy-and-base-path}

- **パスの形式。** `DW_WATERLINE_PATH` は、先頭にスラッシュがあり末尾にスラッシュのない絶対パスです。例：`/waterline`、`/ops/waterline`。イメージの `WATERLINE_PATH` には先頭のスラッシュがありませんでした（`waterline`）。パスを `/api` や `/metrics` の配下にすることはできません。
- **プレフィックスを取り除かない。** Server はパスをページ、アセットの URL、Cookie の `Path` に書き込みます。Waterline を `https://ops.example.com/ops/waterline/` で提供するには、`DW_WATERLINE_PATH=/ops/waterline` を設定し、そのパスを変更せずに転送します。

  ```nginx
  location /ops/waterline/ {
      proxy_pass http://durable-workflow-server:8080;
      proxy_set_header Host $host;
      proxy_set_header X-Forwarded-Proto $scheme;
  }
  ```

  Traefik では、strip-prefix ミドルウェアを使わずに `PathPrefix(/ops/waterline)` をルーティングします。
- **専用のホスト名。** `WATERLINE_DOMAIN` はなくなりました。UI に専用のホスト名を割り当てるには、そのホストを Server に送るプロキシまたは ingress のルールを使います。Waterline には、他の Web アプリケーションと共有しない専用のオリジン（スキーム、ホスト、ポート）を推奨します。同じオリジン上のどのページも、ブラウザーのセッション Cookie を使えるためです。
- **TLS はプロキシで。** Server は TLS を終端しません。HTTPS プロキシの背後では `DW_WATERLINE_COOKIE_SECURE=true`（既定）のままにしてください。
- **UI のパスだけ。** UI が呼び出すのは `{path}/session` と `{path}/api/*` だけです。UI のために Server の `/api` をブラウザーへ公開する必要はありません。
- **ポリシーを維持する。** プロキシは `Strict-Transport-Security` などのヘッダーを追加してもかまいませんが、Server が送る Content-Security-Policy を緩めるべきではありません。

パス配下で提供されるものすべては [Server リファレンス（英語）](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#operator-ui-waterline)に記載されています。

## サインインとロール {#sign-in-and-roles}

イメージは共有の `WATERLINE_SERVER_TOKEN` 一つで Server を呼び出し、書き込みを `WATERLINE_ACCESS_MODE` で自ら制限していました。組み込み UI ではどちらも廃止されています。

- 各利用者はサインインページで Server トークンを貼り付けます。使えるのは `viewer`、`operator`、`admin` のいずれかのトークン、それらのロールを持つランタイム認証情報、または `DW_AUTH_TOKEN` です。Worker 用とメトリクス用の認証情報ではサインインできません。
- Server はトークンをセッション Cookie（`__Secure-dw_waterline_session`、`HttpOnly`、`SameSite=Strict`）と交換します。`dw_waterline_sessions` に保存するのはセッション ID のハッシュだけです。ブラウザーがトークンを保持することはありません。
- サインインページの「Read only for this session」を選ぶと、トークンのロールにかかわらず viewer としてサインインします。`WATERLINE_ACCESS_MODE=read_only` と同じ動作です。
- viewer は、イメージの読み取り専用モードと同様にワークフローのクエリを実行できます。
- セッションは、`DW_WATERLINE_SESSION_TTL_SECONDS`（既定 8 時間）の経過後、`DW_WATERLINE_SESSION_IDLE_SECONDS`（既定 30 分）使われなかったとき、サインアウト時、またはサインインに使った認証情報が変わったときに終了します。`DW_OPERATOR_TOKEN` をローテーションするかランタイム認証情報を失効させると、そのセッションは次のリクエストで終了します。
- テナントに紐付いたランタイム認証情報は、自身の名前空間だけを参照できます。`WATERLINE_NAMESPACE` のように利用者を一つの名前空間に固定するには、これを使います。ただし、このような認証情報では、Server 全体のシステムルートを読むダッシュボードとヘルスのページは表示されません。それらには `DW_VIEWER_TOKEN` などの静的なロールトークンが必要です。
- 変更を伴うリクエストには、セッションの CSRF トークンが必要です。UI がこれを送信します。クロスサイトのリクエストは拒否されます。

`WATERLINE_ALLOW_UNAUTHENTICATED` に代わるものはありません。認証プロキシでイメージを保護していた場合は、Server の前にもそのプロキシを置いてください。その背後でも、利用者は Server トークンでサインインします。

## 設定 {#settings}

サービスイメージ、その Compose ファイル、内部のパッケージ設定は、44 個の `WATERLINE_*` 設定を読みます。そのうち 4 個には Server 側の置き換えがあります。残りの 40 個は廃止されました。その多くは、設定対象だったプロセス、データベース、組み込みモードがもう存在しないためです。

| 設定 | 置き換え | 理由 |
| --- | --- | --- |
| `WATERLINE_PATH` | `DW_WATERLINE_PATH`（既定 `/waterline`） | 目的は同じです。先頭にスラッシュを付けます。`DW_WATERLINE_ENABLED=true` も必要です。 |
| `WATERLINE_ENV_NAME` | `DW_WATERLINE_ENV_NAME` | 同じバッジで、最大 64 文字です。新しい名前が未設定の場合、旧名も警告付きで読まれます。 |
| `WATERLINE_ENV_COLOR` | `DW_WATERLINE_ENV_COLOR` | 十六進数値ではなく色の名前を指定します。[環境バッジの色](#environment-badge-colors)を参照してください。旧名も警告付きで読まれます。 |
| `WATERLINE_WORKER_STALE_AFTER_SECONDS` | `DW_WORKER_STALE_AFTER_SECONDS` | Worker が古くなったかどうかは Server が判断します。イメージはもともとこの設定を無視していました。 |
| `WATERLINE_BACKEND` | 廃止 | Server が UI を自ら提供するため、選ぶべきバックエンドアダプターはありません。 |
| `WATERLINE_SERVER_ENDPOINT` | 廃止 | UI は、読み取り対象の Server から同じオリジンで提供されます。 |
| `WATERLINE_SERVER_TOKEN` | 廃止 | 共有トークンはありません。各利用者が自分の `DW_VIEWER_TOKEN`、`DW_OPERATOR_TOKEN`、`DW_ADMIN_TOKEN`、またはランタイム認証情報でサインインします。 |
| `WATERLINE_NAMESPACE` | 廃止 | セッションごとに UI で選びます。テナントに紐付いたランタイム認証情報は一つの名前空間に固定します。 |
| `WATERLINE_ACCESS_MODE` | 廃止 | トークンのロールで決まります。`read_only` には `viewer` トークンまたは「Read only for this session」を、`operator` には `operator` または `admin` トークンを使います。 |
| `WATERLINE_ALLOW_UNAUTHENTICATED` | 廃止 | 匿名アクセスはありません。 |
| `WATERLINE_READ_ONLY` | 廃止 | 組み込みホストの設定です。`viewer` トークンを使ってください。 |
| `WATERLINE_DOMAIN` | 廃止 | UI は Server のホストで提供されます。別のホスト名にはプロキシを使います。 |
| `WATERLINE_LOCALE` | 廃止 | 組み込み UI は英語のみです。 |
| `WATERLINE_SERVER_REQUEST_TIMEOUT` | 廃止 | PHP から Server への通信はありません。 |
| `WATERLINE_BROWSER_REQUEST_TIMEOUT` | 廃止 | UI は固定のリクエスト時間枠を使います。更新の待機には、それ自身の `wait_timeout_seconds` に余裕を加えた時間を使います。 |
| `WATERLINE_MIGRATION_TIMEOUT_SECONDS` | 廃止 | 移行すべき Waterline のデータベースはありません。セッションは Server のデータベースとその `schema-upgrade` を使います。 |
| `WATERLINE_RUNTIME_ENVIRONMENT_OVERRIDES` | 廃止 | Laravel の設定キャッシュの動作に関するものです。 |
| `WATERLINE_ENGINE_SOURCE` | 廃止 | Workflow 1 と 2 のテーブルを選ぶ組み込み用の設定です。Workflow 1 の履歴は `POST /api/workflows/import/waterline-v1` で Server にインポートします。 |
| `WATERLINE_HYBRID_MIGRATION_VIEW` | 廃止 | Workflow 1 と 2 を統合した組み込み用の一覧です。 |
| `WATERLINE_WORKFLOW_SORT_COLUMN` | 廃止 | 組み込みの Workflow 1 一覧の並び順です。Server は実行を開始時刻、次に ID の順に並べます。 |
| `WATERLINE_HEALTH_TASK_DISPATCH_MODE` | 廃止 | 組み込みの Laravel キューの準備状態に関するものです。 |
| `WATERLINE_SOURCE_CONTEXT` | 廃止 | 組み込みの例外ソース抜粋で、この機能は削除されました。 |
| `WATERLINE_SAVED_VIEWS_ENABLED` | 廃止 | 保存済みビューは常に利用でき、ブラウザーに保存されます。 |
| `WATERLINE_SAVED_VIEW_SCOPE` | 廃止 | 保存済みビューはブラウザーごとです。 |
| `WATERLINE_PREFERENCES_SCOPE` | 廃止 | 設定はブラウザーごとです。 |
| `WATERLINE_RUN_DIAGNOSTICS_ACTIVITY_FAILURE_REPEAT_THRESHOLD` | 廃止 | UI で 3 回の繰り返しに固定されています。 |
| `WATERLINE_RUN_DIAGNOSTICS_WORKFLOW_TASK_FAILURE_ATTEMPT_THRESHOLD` | 廃止 | UI で 3 回の試行に固定されています。 |
| `WATERLINE_RUN_DIAGNOSTICS_HISTORY_BUDGET_WARNING_RATIO` | 廃止 | 履歴量の逼迫は Server が報告します。そのしきい値は `DW_V2_CONTINUE_AS_NEW_EVENT_THRESHOLD` と `DW_V2_CONTINUE_AS_NEW_SIZE_BYTES_THRESHOLD` に従います。 |
| `WATERLINE_RUN_DIAGNOSTICS_CONDITION_WAIT_SLA_SECONDS` | 廃止 | UI で 300 秒に固定されています。 |
| `WATERLINE_CAPACITY_EVIDENCE_TENANT` | 廃止 | 容量証拠のエンドポイントは削除されました。 |
| `WATERLINE_CAPACITY_PLAN_VERSION` | 廃止 | 容量証拠のエンドポイントは削除されました。 |
| `WATERLINE_WORKFLOW_STORAGE_CONNECTION` | 廃止 | 組み込みのワークフローデータベース接続です。Server は自身のデータベース設定を使います。 |
| `WATERLINE_WORKFLOW_DB_CONNECTION`、`WATERLINE_WORKFLOW_DB_DRIVER`、`WATERLINE_WORKFLOW_DB_HOST`、`WATERLINE_WORKFLOW_DB_PORT`、`WATERLINE_WORKFLOW_DB_DATABASE`、`WATERLINE_WORKFLOW_DB_USERNAME`、`WATERLINE_WORKFLOW_DB_PASSWORD`、`WATERLINE_WORKFLOW_DB_SOCKET`（8 個） | 廃止 | 上と同じく、組み込みのワークフローデータベース接続です。これらの別名 `DW_WATERLINE_DB_*` と `DW_WV_WATERLINE_DB_*` も廃止されたので、Server の環境から削除してください。 |
| `WATERLINE_IMAGE`、`WATERLINE_PORT`、`WATERLINE_APP_URL` | 廃止 | イメージ用の Compose ファイルの入力です。UI は Server のイメージとポートで提供されます。 |
| `WATERLINE_VERSION` | 廃止 | イメージのビルド引数です。UI は Server のバージョンで識別します。 |

イメージのその他の入力もなくなりました。

- `APP_URL`、`APP_KEY`、その他の Laravel 設定（`APP_*`、`CACHE_*`、`LOG_*`、`SESSION_*`）。
- Waterline 独自のデータベース用の `DATABASE_URL`、`DB_CONNECTION`、`DB_*`、および `/data` ボリューム。Server 自身の `DB_*` 設定は残るので、混同しないでください。
- `PORT`。UI は Server のポートで待ち受けます。
- Compose ファイルの `DURABLE_WORKFLOW_SERVER_ENDPOINT`、`DURABLE_WORKFLOW_SERVER_TOKEN`、`DURABLE_WORKFLOW_NAMESPACE`。
- 環境変数のない設定キー：`middleware`、`api_middleware`、`authorization.gates.*`、`observability.workflow_types`、`source_context.additional_roots`、`capacity_evidence.*`。

イメージに相当するもののない、新しい Server 設定は次のとおりです。

| 設定 | 既定値 | 意味 |
| --- | --- | --- |
| `DW_WATERLINE_ENABLED` | `false` | UI を提供します。 |
| `DW_WATERLINE_COOKIE_SECURE` | `true` | セッション Cookie に `Secure` を付けます。`false` にするのは、開発マシンで平文の HTTP を使う場合だけです。 |
| `DW_WATERLINE_SESSION_TTL_SECONDS` | `28800` | セッションの絶対的な有効期間です。300 から 86400 秒までです。 |
| `DW_WATERLINE_SESSION_IDLE_SECONDS` | `1800` | セッションが使われないまま維持される最長時間です。60 秒から有効期間までです。 |
| `DW_VIEWER_TOKEN` | 未設定 | 閲覧だけを行う利用者のための読み取り専用トークンです。他のどのトークンとも異なる値にする必要があります。 |

### 環境バッジの色 {#environment-badge-colors}

イメージは十六進数値を受け付け、認識できない値はニュートラルな灰色で表示していました。Server は次の名前だけを受け付け、UI が有効で色がそれ以外の値の場合は起動を拒否します。Server が引き続き読む `WATERLINE_ENV_COLOR` に十六進数値が残っている場合も同様です。次のように変換してください。

| イメージの値 | Server の値 |
| --- | --- |
| `#0d6efd` または `#2563eb` | `blue` |
| `#198754` または `#28a745` | `green` |
| `#6f42c1` または `#7746ec` | `purple` |
| `#dc3545` | `red` |
| `#fd7e14` | `orange` |
| `#ffc107` | `yellow` |
| その他の値 | `neutral`（既定） |

色には名前も必要です。Server は `DW_WATERLINE_ENV_NAME` のない `DW_WATERLINE_ENV_COLOR` を拒否します。

## 削除された機能 {#what-was-dropped}

イメージの次の機能は組み込み UI にはありません。

| 機能 | 理由 |
| --- | --- |
| 英語以外のインターフェース言語 | 組み込み UI は英語のみです。 |
| 例外のソースコード抜粋 | 組み込み Laravel ホストから PHP ソースを読んでいました。Server にはアプリケーションのソースがありません。 |
| Workflow 1 の PHP シリアライズ形式の例外とログ | 組み込みの Workflow 1 テーブル専用です。イメージでは常に空で表示されていました。 |
| ワークフロー型ごとのアプリケーションコンテキストとエンティティリンク | ホストの PHP 設定でのみ設定でき、環境変数はありませんでした。検索属性は引き続き実行ページに表示されます。 |
| 名前付きのワークフロー分類グループ | ホストの PHP 設定に由来していました。代わりにワークフロー型の完全一致で絞り込みます。 |
| 組み込みの「labels」と「indexed metadata」フィルター | 組み込み専用です。Server のクエリ言語で検索属性を使って絞り込みます。 |
| 名前空間スコープの拒否パネル | 組み込みのアプリケーションごとの名前空間許可リストでのみ意味がありました。Server は誤った名前空間をリクエストごとに拒否します。 |
| 名前空間をまたぐクラスター全体のビュー | Server の読み取りは名前空間ごとです。UI で名前空間を切り替えてください。 |
| 名前空間の容量証拠エンドポイント | どのページも使っていませんでした。Server は引き続き `GET /api/system/operator-metrics` で証拠を公開します。 |
| バックエンド、メンテナンスモード、古いアセットのバナー | バックエンドは一つでデプロイトークンもなく、Laravel のメンテナンスモードは該当せず、アセットはバイナリに組み込まれています。代わりにセッションのロールが表示されます。 |
| Server 側の保存済みビューと設定 | Waterline のデータベースはありません。ブラウザーに保存されます。 |
| Waterline 独自の JSON API（`/waterline/api/*`） | [スクリプトと API の利用者](#scripts-and-api-consumers)を参照してください。 |
| 暗号化したシグナル入力の書き込み | イメージは PHP SDK で入力を暗号化していました。ブラウザーは保護されたペイロードを保護済みとして表示しますが、暗号化した入力は書き込めません。 |

今後の Server で JSON プレビューが追加されるまで、実行ページとサービスカタログは、エンコード済みペイロードとして保存されたアクティビティやサービス呼び出しの結果を表示できません。値を表示する代わりに、その旨を示します。

## スクリプトと API の利用者 {#scripts-and-api-consumers}

イメージ独自の `/waterline/api/*` 配下の JSON API は、組み込み UI には含まれません。Server 上の `{path}/api/*` は Server 自身の API で、ブラウザーのセッションで認証され、CSRF トークンで保護されます。応答は Waterline の形式ではなく Server のレスポンス形式です。`Authorization` ヘッダーは拒否されます。

スクリプト、ダッシュボード、エージェントは、代わりにベアラートークンを使って Server の `/api/*` に接続してください。各ページに対応するルートは、[Waterline が使うルート](./polyglot/server-api-reference.md#waterline)にまとめてあります。ヘルスプローブは、イメージの `/up` から Server の `/api/health` と `/api/ready` に移ります。

## 関連ガイド {#related-guides}

- [監視](./monitoring.md)は、Waterline のビューと組み込み UI を説明します。
- [Server](./polyglot/server.md)は、Server の運用を扱います。
- [互換性](./compatibility.md)は、サポートする Waterline のリリースを一覧にしています。
