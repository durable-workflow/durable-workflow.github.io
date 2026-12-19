---
sidebar_position: 4
title: Laravel アプリをサービスモードへ移行する
description: PHP SDK の Laravel ブリッジとセルフホスト Server を使い、Laravel アプリケーションを Workflow v1 または組み込み 2.0 ライブラリからサービスモードへ移行します。ドレイン、切り替え、ロールバックも扱います。
tags:
  - laravel
  - migration
  - service-mode
keywords:
  - Laravel Durable Workflow の移行
  - Laravel サービスモード
  - v1 からサービスモードへ
  - 組み込みからサービスモードへ
  - durable-workflow/sdk Laravel ブリッジ
---

# Laravel アプリをサービスモードへ移行する {#move-a-laravel-app-to-service-mode}

Laravel アプリケーションは、Durable Workflow をサービスモードで実行します。セルフホストの Server が永続状態、タイマー、タスク配送を所有します。Laravel アプリケーションは依存性注入、設定、Artisan、ログ、イベント、テスト用 fake をそのまま使い、PHP SDK の Laravel ブリッジでワークフローを開始し、Worker を実行します。

Laravel 組み込みライブラリ（`durable-workflow/workflow`）は、アプリケーション内でエンジンを実行していました。このライブラリは凍結されています。セキュリティ修正は提供されますが新機能は追加されず、既存のユーザーから機能が削除されることもありません。このページでは、そのライブラリ（Workflow v1 または組み込み 2.0 系列）を使う既存アプリケーションをサービスモードへ移行します。新しいプロジェクトを始める場合は、[クイックスタート](/docs/quickstart/)と [PHP SDK ガイド](/docs/polyglot/php/)に従ってください。

## 出発点を確認する {#starting-point}

| 出発点 | 見分け方 | 進行中の実行 | 詳細 |
| --- | --- | --- | --- |
| Workflow v1 | `durable-workflow/workflow` 1.x。ワークフローは `Workflow\Workflow` を継承し、`execute()` ジェネレーターから `yield` します。 | v1 で完了させます。v1 の履歴は Server へインポートできません。 | [Workflow v1 から](#from-v1) |
| 組み込み 2.0 | `durable-workflow/workflow` 2.x。ワークフローは `Workflow\V2\Workflow` を継承し、`handle()` を実装します。 | その場で完了させるか、対象となる実行を Server へインポートします。 | [組み込み 2.0 から](#from-embedded-v2) |

どちらの経路も同じ移行先にたどり着き、以下の手順を共有します。異なるのは、コードの変更点と進行中の実行の扱いだけです。

## 変わること {#what-changes}

| 項目 | 移行前：v1 または組み込み 2.0 | 移行後：サービスモード |
| --- | --- | --- |
| ランタイム所有者 | Laravel アプリケーションがエンジン、履歴、タイマー、リプレイを実行します。 | チームがセルフホスト Server を運用します。Laravel はランタイムではなく、クライアントと Worker を実行します。 |
| Composer パッケージ | `durable-workflow/workflow` | `durable-workflow/sdk`。`durable-workflow/workflow` には依存しません。 |
| プロセス | web・CLI プロセスと、Laravel キュー Worker または Horizon。 | web・CLI プロセスと `php artisan durable-workflow:worker`、そして Server。 |
| 状態とキュー | ワークフロー行はアプリケーション DB に、ワークフロー・アクティビティ・タイマーのジョブは Laravel キューに置かれます。 | 履歴とタスク状態は Server の永続化層に置かれます。`DURABLE_WORKFLOW_TASK_QUEUE` は Laravel キュー接続ではなく、Server のタスクキューを指定します。アプリケーション DB にワークフロー用テーブルは不要です。 |
| ワークフロー・アクティビティの識別 | PHP クラス名（v1）、または `workflows.v2.types` 配下の別名（組み込み 2.0）。 | `#[Workflow('orders.fulfill')]` のような文字列の型キー。どの言語の Worker でも処理できます。 |
| 運用 UI | アプリケーション内の Waterline Composer パッケージ。 | 3.52.1 から [Server に組み込まれた Waterline](/docs/monitoring/#built-in-waterline)。有効にするまでは無効です。 |

## 要件 {#requirements}

PHP SDK 3.51.0 以降の Laravel ブリッジには、12.x 系列なら Laravel 12.77.0 以降と PHP 8.2 以降、13.x 系列なら Laravel 13.46.0 以降と PHP 8.3 以降が必要です。[PHP SDK の要件](/docs/polyglot/php/#requirements)と[公開済みの Laravel 対応](/docs/compatibility/#laravel-support)を参照してください。古い v1 アプリケーションでは、先にフレームワークの更新が必要な場合があります。その更新中は、v1 のランタイムと未完了の実行をそのまま保持してください。

## 1. Server を起動する {#start-a-server}

開発用には、[クイックスタートのローカル Server](/docs/quickstart/#2-start-the-local-server) を起動します。共有環境では、ロール別の認証情報、TLS、バックアップを設定した[セルフホスト Server](/docs/polyglot/server/)をデプロイし、アプリケーションが使う名前空間を作成します（例：`dw namespace:create production`）。Server は既存アプリケーションの隣で実行します。この時点では、アプリケーション側は何も変わりません。

## 2. PHP SDK と Laravel ブリッジをインストールする {#install-the-sdk}

同じアプリケーションに SDK をインストールします。SDK は `DurableWorkflow\` 名前空間を使うため、`durable-workflow/workflow` と並べてインストールでき、移行期間中は両方のランタイムがそれぞれの実行を処理できます。

<!-- docs-example id="laravel.adoption.service.install" -->
```bash
composer require %%artifact.publishedPhpSdkComposerPackage%%
```

対応する Laravel バージョンでは provider が自動検出されます。未対応または不明な Laravel・PHP のバージョンでは、provider は設定、クライアント、Worker を一切登録する前に拒否します。`php artisan vendor:publish --tag=durable-workflow-config` でパッケージ設定を公開し、属性付きハンドラークラスを列挙します。

<!-- docs-example id="laravel.adoption.service.config" -->
```php
<?php

return [
    'runtime_url' => env('DURABLE_WORKFLOW_SERVER_URL', 'http://localhost:8080'),
    'namespace' => env('DURABLE_WORKFLOW_NAMESPACE', 'production'),
    'task_queue' => env('DURABLE_WORKFLOW_TASK_QUEUE', 'orders'),
    'handlers' => [
        App\Workflows\FulfillOrderWorkflow::class,
        App\Activities\ReserveInventoryActivity::class,
    ],
    'poll_timeout_seconds' => 5,
];
```

ブリッジは、[すべての SDK で共通の環境変数](/docs/polyglot/sdk-environment/)を読み取ります。

| 変数 | 設定する値 |
| --- | --- |
| `DURABLE_WORKFLOW_SERVER_URL` | Server のベース URL（例：`https://workflow.example.com`）。 |
| `DURABLE_WORKFLOW_NAMESPACE` | 作成した名前空間。 |
| `DURABLE_WORKFLOW_TASK_QUEUE` | Worker と新規開始で使う既定のタスクキュー。 |
| `DURABLE_WORKFLOW_CLIENT_TOKEN` | ワークフローを開始・確認する web、CLI、キュープロセス用の認証情報。 |
| `DURABLE_WORKFLOW_WORKER_TOKEN` | `durable-workflow:worker` プロセス用の認証情報。 |
| `DURABLE_WORKFLOW_AUTH_TOKEN` | 両方のロールを意図的に許可する場合の、両ロール共通の認証情報。 |

ローカル Server では、`DURABLE_WORKFLOW_SERVER_URL=http://localhost:8080` と `DURABLE_WORKFLOW_AUTH_TOKEN=dev-token` だけで十分です。以前の SDK リリースで `config/durable-workflow.php` を公開したアプリケーションは、公開時の変数名を読み続けます。設定を公開し直してください。

## 3. ワークフローとアクティビティのコードを移植する {#port-the-code}

サービスモードのクラスは、旧クラスの隣に書きます（例：新しい `App\Durable` 名前空間の下）。旧ランタイムで開始した実行はすべて旧クラスをリプレイし続けるため、それらが完了するまで旧クラスを残してください。

| 移行前 | 移行後：PHP SDK |
| --- | --- |
| ワークフロークラスが `Workflow\Workflow`（v1）または `Workflow\V2\Workflow`（組み込み 2.0）を継承します。 | `WorkflowContext` を受け取る `#[Workflow('type.key')]` メソッドを持つ、通常のクラス。 |
| `yield activity(ReserveInventoryActivity::class, $id)`（v1）または `activity(...)`（組み込み 2.0）。 | 型キーで指定する `$context->activity('orders.reserve', [$id])`。 |
| アクティビティが `Activity` を継承し、`execute()`（v1）または `handle()`（組み込み 2.0）を持ちます。 | `ActivityContext` を受け取る `#[Activity('type.key')]` メソッドを持つ、通常のクラス。Laravel がクラスを構築するため、依存関係はコンストラクターで受け取ります。 |
| `WorkflowStub::make(...)->start(...)` | `LaravelWorkflowClientInterface` を注入し、`start()` を呼び出します。 |
| `$connection`、`$queue`、`WorkflowOptions` で Laravel キューを選びます。 | `task_queue` 設定または `DURABLE_WORKFLOW_TASK_QUEUE` で Server のタスクキューを選びます。 |
| `timer()` と `await()` の `'30 minutes'` 形式の文字列。 | PHP SDK 3.9.0 以降は、同じ文字列に加えて `DateInterval` と `CarbonInterval` を使えます。ISO 8601 文字列は `new DateInterval(...)` に書き換えてください。[期間指定](/docs/polyglot/php/#durations)を参照してください。 |
| `WorkflowStub::fake()` | アプリケーションコードには `DurableWorkflow::fake()` を、ハンドラーには SDK の Worker テストハーネスを使います。 |

型キーは意図して選んでください。v1 からの場合は、ワークフローとアクティビティのクラスごとに安定した文字列を決めます。組み込み 2.0 からの場合は、`workflows.v2.types` 配下の別名を再利用して、型キーを変えないようにします。シグナル、クエリ、更新、子ワークフロー、副作用、Saga については [PHP SDK ガイド](/docs/polyglot/php/)で説明しています。

以下の例は、`orders.fulfill` の在庫を予約します。リトライや完了応答の喪失の後にアクティビティが複数回実行され得るため、在庫予約とビジネスイベントの受信側は冪等でなければなりません。移行元のコードを開いて、サービスモード版と比較してください。

<details>
<summary>移行前：Workflow v1 のコード</summary>

<!-- docs-example id="laravel.adoption.v1.handlers" -->
```php
<?php

use App\Contracts\InventoryGateway;
use App\Contracts\OrderPolicy;
use App\Events\InventoryReserved;
use Illuminate\Contracts\Events\Dispatcher;
use Psr\Log\LoggerInterface;
use Workflow\Activity;
use Workflow\Workflow;
use Workflow\WorkflowOptions;
use Workflow\WorkflowStub;
use function Workflow\activity;

final class FulfillOrderWorkflow extends Workflow
{
    public function execute(string $orderId): \Generator
    {
        return yield activity(ReserveInventoryActivity::class, $orderId);
    }
}

final class ReserveInventoryActivity extends Activity
{
    public function execute(
        OrderPolicy $orders,
        InventoryGateway $inventory,
        LoggerInterface $logger,
        Dispatcher $events,
        string $orderId,
    ): array {
        $orders->assertFulfillable($orderId);
        $reservation = $inventory->reserve($orderId);
        $logger->info('Inventory reserved', ['order_id' => $orderId]);
        $events->dispatch(new InventoryReserved($orderId));

        return $reservation;
    }
}

final class StartOrderFulfillment
{
    public function __construct(private readonly LoggerInterface $logger)
    {
    }

    public function start(string $orderId): void
    {
        $workflow = WorkflowStub::make(FulfillOrderWorkflow::class);
        $workflow->start($orderId, new WorkflowOptions('redis', 'orders'));
        $this->logger->info('Order workflow started', ['order_id' => $orderId]);
    }
}
```

</details>

<details>
<summary>移行前：組み込み 2.0 のコード</summary>

<!-- docs-example id="laravel.adoption.v2-embedded.handlers" -->
```php
<?php

use App\Contracts\InventoryGateway;
use App\Contracts\OrderPolicy;
use App\Events\InventoryReserved;
use Illuminate\Contracts\Events\Dispatcher;
use Psr\Log\LoggerInterface;
use Workflow\V2\Activity;
use Workflow\V2\Workflow;
use Workflow\V2\WorkflowStub;
use function Workflow\V2\activity;

final class FulfillOrderWorkflow extends Workflow
{
    public ?string $connection = 'redis';
    public ?string $queue = 'orders';

    public function __construct(private readonly OrderPolicy $orders)
    {
    }

    public function handle(string $orderId): array
    {
        $this->orders->assertFulfillable($orderId);

        return activity(ReserveInventoryActivity::class, $orderId);
    }
}

final class ReserveInventoryActivity extends Activity
{
    public ?string $connection = 'redis';
    public ?string $queue = 'orders';

    public function __construct(
        private readonly OrderPolicy $orders,
        private readonly InventoryGateway $inventory,
        private readonly LoggerInterface $logger,
        private readonly Dispatcher $events,
    ) {
    }

    public function handle(string $orderId): array
    {
        $this->orders->assertFulfillable($orderId);
        $reservation = $this->inventory->reserve($orderId);
        $this->logger->info('Inventory reserved', ['order_id' => $orderId]);
        $this->events->dispatch(new InventoryReserved($orderId));

        return $reservation;
    }
}

final class StartOrderFulfillment
{
    public function __construct(private readonly LoggerInterface $logger)
    {
    }

    public function start(string $orderId): void
    {
        WorkflowStub::make(FulfillOrderWorkflow::class, "order-{$orderId}")
            ->start($orderId);
        $this->logger->info('Order workflow started', ['order_id' => $orderId]);
    }
}
```

</details>

サービスモードのワークフローとアクティビティは、文字列の型キーを使います。Laravel が両方のクラスを構築するため、依存関係は通常のコンストラクターで受け取ります。リプレイされるワークフローが読み取るものは、決定的で設定に基づくものに保ってください。DB、ネットワーク、時計などの副作用はアクティビティに置きます。

<!-- docs-example id="laravel.adoption.service.handlers" -->
```php
<?php

use App\Contracts\InventoryGateway;
use App\Contracts\OrderPolicy;
use App\Events\InventoryReserved;
use DurableWorkflow\Attribute\Activity;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\ActivityContext;
use DurableWorkflow\Worker\WorkflowContext;
use Illuminate\Contracts\Events\Dispatcher;
use Psr\Log\LoggerInterface;

final class FulfillOrderWorkflow
{
    public function __construct(private readonly OrderPolicy $orders)
    {
    }

    #[Workflow('orders.fulfill')]
    public function run(WorkflowContext $context, string $orderId): array
    {
        $this->orders->assertFulfillable($orderId);

        return $context->activity('orders.reserve', [$orderId]);
    }
}

final class ReserveInventoryActivity
{
    public function __construct(
        private readonly OrderPolicy $orders,
        private readonly InventoryGateway $inventory,
        private readonly LoggerInterface $logger,
        private readonly Dispatcher $events,
    ) {
    }

    #[Activity('orders.reserve')]
    public function run(ActivityContext $context, string $orderId): array
    {
        $this->orders->assertFulfillable($orderId);
        $reservation = $this->inventory->reserve($orderId);
        $this->logger->info('Inventory reserved', ['order_id' => $orderId]);
        $this->events->dispatch(new InventoryReserved($orderId));

        return $reservation;
    }
}
```

アプリケーションコードは、ファサード越しに内部へ触れたり転送クライアントを組み立てたりせず、Laravel ネイティブの SDK インターフェースを注入します。属性付きクラスがワークフロー型を、公開した設定が既定のタスクキューを供給します。

<!-- docs-example id="laravel.adoption.service.client" -->
```php
<?php

use DurableWorkflow\Bridge\Laravel\LaravelWorkflowClientInterface;
use DurableWorkflow\WorkflowHandleInterface;

final class StartOrderFulfillment
{
    public function __construct(
        private readonly LaravelWorkflowClientInterface $workflows,
    ) {
    }

    public function start(string $orderId): WorkflowHandleInterface
    {
        return $this->workflows->start(
            FulfillOrderWorkflow::class,
            [$orderId],
            workflowId: "order-{$orderId}",
        );
    }

    public function handle(string $orderId): WorkflowHandleInterface
    {
        return $this->workflows->handle(
            FulfillOrderWorkflow::class,
            "order-{$orderId}",
        );
    }
}
```

同梱のファサード fake は、アプリケーションコードが使うのと同じ注入インターフェースを置き換えます。

<!-- docs-example id="laravel.adoption.service.fake" -->
```php
<?php

use DurableWorkflow\Bridge\Laravel\Facades\DurableWorkflow;

$workflows = DurableWorkflow::fake()
    ->setWorkflowResult('order-1001', ['status' => 'fulfilled']);

app(StartOrderFulfillment::class)->start('1001');
$result = app(StartOrderFulfillment::class)->handle('1001')->result();

$this->assertSame(['status' => 'fulfilled'], $result);
$workflows->assertWorkflowStarted(
    FulfillOrderWorkflow::class,
    ['1001'],
    workflowId: 'order-1001',
);
$workflows->assertResultRequested('order-1001');
```

ワークフローとアクティビティのハンドラーのコマンドをテストするときは、SDK の Worker テストハーネスを使ってください。クライアント fake はリモート Worker のコードを実行しません。

## 4. サービスモードの Worker を実行する {#run-workers}

設定を公開した後は、秘密でない設定だけをキャッシュします。Worker には、Worker ロールの認証情報だけを与えて開始します。

<!-- docs-example id="laravel.adoption.service.worker" -->
```bash
php artisan vendor:publish --tag=durable-workflow-config
env -u DURABLE_WORKFLOW_AUTH_TOKEN \
  -u DURABLE_WORKFLOW_CLIENT_TOKEN \
  -u DURABLE_WORKFLOW_WORKER_TOKEN \
  DURABLE_WORKFLOW_SERVER_URL="$SERVER_URL" \
  DURABLE_WORKFLOW_NAMESPACE=production \
  DURABLE_WORKFLOW_TASK_QUEUE=orders \
  php artisan config:cache
env -u DURABLE_WORKFLOW_CLIENT_TOKEN \
  DURABLE_WORKFLOW_WORKER_TOKEN="$WORKER_SECRET" \
  php artisan durable-workflow:worker
```

`--queue` で上書きしない場合、Artisan Worker は設定済みの `orders` タスクキューをポーリングします。通常のポーリングを始める前に出力される登録・ポーリング診断には、ランタイム、名前空間、キュー、属性付きのワークフロー型とアクティビティ型、Worker 認証情報のロールが表示されます。アプリケーションに必要な型がすべて表示されていることを確認してください。

Worker は、ライフサイクル、リトライ、ハンドラー失敗、終了の診断を Laravel の PSR logger に書き込み、Laravel イベントで `DurableWorkflow\Bridge\Event\WorkerDiagnosticEvent` を配送します。

旧来の Laravel キュー Worker も並行して動かし続けてください。旧ランタイムで開始したすべての実行は、引き続きそれらの Worker が所有します。

## 5. ドレイン、切り替え、ロールバック {#drain-cut-over-roll-back}

Composer 要件を変更しても、処理中のワークフロー、その履歴、遅延タイマー、アクティビティのリトライ、準備済み・予約済みのキュージョブは移動しません。移行期間を通じて、旧ランタイムと Server を別々の永続システムとして扱ってください。

### 1. 復旧時点を確立する {#1-establish-the-recovery-cut}

トラフィックを変更する前に、次を行います。

- v1 または組み込みの DB 接続、設定済みのすべてのワークフロー・アクティビティキュー、キューバックエンドのアカウント・リージョン・接頭辞、キャッシュロック、元の `APP_KEY` の秘密管理上の参照を棚卸しします。
- 移行元を静止させるのに十分な間、新規開始とメッセージの受け付けを止めます。すべての Worker は現在のジョブ境界の後に停止させます。監督プロセスがすぐにプロセスを置き換える場合、`queue:restart` だけでは静止になりません。
- 移行元の実行をすべてドレインするか、SQL と、準備済み・遅延・予約済みのすべてのキュージョブを含む、アプリケーション整合的な復旧時点を取得します。DB だけのバックアップでは、キューに依存するタイマー、リトライ、アクティビティを再作成できません。
- 非終端の各ワークフロー ID をどのランタイムが所有しているかを記録します。シグナル、クエリ、更新、キャンセル、強制終了、修復、結果の読み取りは、引き続きその所有記録に従う必要があります。

### 2. 出発点に応じたルールを適用する {#2-apply-the-rule-for-your-starting-point}

#### Workflow v1 から {#from-v1}

- **進行中の実行**は v1 で完了させます。すべての v1 実行が終端に達するまで、v1 パッケージ、そのテーブル、Laravel キューの消費側とキュー状態、元の `APP_KEY` を保持してください。Server は v1 の履歴をインポートできず、PHP 以外の Worker はそれをリプレイできません。
- **新しい実行**は、カナリアが成功した後に PHP SDK クライアントから開始します。
- **ロールバック**するには、新規開始を v1 の開始処理に戻します。v1 ランタイムはそのまま残っています。すでに Server で開始した実行は Server に残るので、Worker に完了させるかキャンセルします。新しいキュー状態の上に古い SQL を復元しないでください。

#### 組み込み 2.0 から {#from-embedded-v2}

- **進行中の実行**は、組み込みランタイム上でその場で完了させるか、対象となる静止済みの実行について、サポートされたエクスポート、dry-run、原子的インポートで Server へ移します。[対象となる組み込み実行のインポート](/docs/polyglot/embedded-to-server/#phase-e-import-eligible-embedded-v2-runs)に従ってください。インポートは、墨消し済みの履歴、リース中のタスク、実行中のアクティビティ試行など、安全でないスナップショットを拒否します。履歴のエクスポート単独は監査用のデータです。Server 所有の状態を作るのは、検証済みのインポートだけです。
- **新しい実行**は、Server 検出、名前空間、Worker 登録、タスクキューの確認に合格した後、PHP SDK クライアントから開始します。
- **ロールバック**するには、新規開始を組み込みの開始処理に戻します。失敗したインポートは部分的な実行を書き込みません。インポートがコミットされた後は Server がその実行を所有するため、組み込み側のコピーを再開しないでください。

### 3. トラフィックを切り替える前にサービスモードを実証する {#3-prove-service-mode-before-switching-traffic}

1. 一つの名前空間、タスクキュー、安定したワークフロー・アクティビティ型の集合を設定します。
2. 旧ランタイムの隣で、Server とその SDK Worker を起動します。
3. Server 検出、ロール別の認証情報、Worker 登録、通知される型キー、タスクキューの可視性、Laravel の診断を確認します。
4. 一意に識別できるシャドー・カナリア注文を送り、移行先の運用画面で終端結果を待ちます。
5. ワークフロー系統ごとに新規開始を切り替えます。同じビジネスキーが両方のランタイムで開始されないようにしてください。
6. 移行元が所有するすべての実行が終端に達するか、サポートされたセルフホストのインポートを完了するまで、移行元の Worker、キュー状態、認証情報、ログ・イベント、旧運用画面を維持します。

### 4. 旧ランタイムを廃止する {#4-retire-the-old-runtime}

旧ランタイムが所有するすべての実行が終端に達するかインポートされたら、そのキュー Worker を停止し、`durable-workflow/workflow`、旧ワークフロー・アクティビティクラス、Waterline Composer パッケージを削除します。旧ワークフローテーブルは、監査ポリシーが求める期間バックアップを保持してから削除してください。パッケージ、キュー、テーブル、秘密、Waterline デプロイの廃止は最後の手順であり、切り替えの仕組みではありません。

## ほかの言語の Worker {#other-languages}

ワークフロー系統が Server で動くようになれば、Go、Python、Rust、TypeScript の Worker も、Laravel Worker と同じ名前空間、タスクキュー、型キーを処理できます。アクティビティの入出力は、配列、オブジェクト、文字列、数値、真偽値、null といった言語中立な形に保ってください。Go 向け Laravel と Rust 向け Laravel のアプリケーションには、それぞれ専用の連携があります。[Laravel Go 連携](/docs/polyglot/go/#laravel-go)と [Laravel workflows からの移行（Rust）](/docs/polyglot/rust-coming-from-laravel-workflows/)を参照してください。

## 関連ガイド {#related-guides}

- [PHP SDK](/docs/polyglot/php/) とその [Laravel ブリッジのハンドラー](/docs/polyglot/php/#laravel-bridge-handlers)
- [セルフホスト Server](/docs/polyglot/server/)
- [SDK の環境変数](/docs/polyglot/sdk-environment/)
- [組み込みから Server への移行](/docs/polyglot/embedded-to-server/)：対象となる組み込み実行のインポートを含む、Server 側の手順書
- [サービスモードのランタイム間の移行](/docs/polyglot/runtime-migration/)
- 移行元のコードについては [Workflow v1 のドキュメント](https://github.com/durable-workflow/workflow/tree/1.x)
