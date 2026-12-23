---
sidebar_position: 4
title: Laravel パッケージからの移行
description: PHP SDK の Laravel ブリッジを使い、Laravel アプリケーションを Workflow v1 または組み込み 2.0 ライブラリから Server へ段階的に移行します。
tags:
  - laravel
  - migration
keywords:
  - Laravel Durable Workflow の移行
  - v1 から Server へ
  - 組み込みから Server へ
  - durable-workflow/sdk Laravel ブリッジ
---

# Laravel パッケージからの移行

セルフホストの Server が永続状態、タイマー、タスク配送を所有します。Laravel アプリケーションは依存性注入、設定、Artisan、ログ、イベント、テスト用 fake をそのまま使い、PHP SDK の Laravel ブリッジでワークフローを開始し、Worker を実行します。

Laravel 組み込みライブラリ（`durable-workflow/workflow`）は、アプリケーション内でエンジンを実行していました。このライブラリは凍結されています。セキュリティ修正は提供されますが新機能は追加されず、既存のユーザーから機能が削除されることもありません。このページでは、そのライブラリ（Workflow v1 または組み込み 2.0 系列）を使う既存アプリケーションを Server へ移行します。新しいプロジェクトを始める場合は、[クイックスタート](/docs/quickstart/)と [PHP SDK ガイド](/docs/polyglot/php/)に従ってください。

## 出発点を確認する {#starting-point}

| 出発点 | 見分け方 | 進行中の実行 | 詳細 |
| --- | --- | --- | --- |
| Workflow v1 | `durable-workflow/workflow` 1.x。ワークフローは `Workflow\Workflow` を継承し、`execute()` ジェネレーターから `yield` します。 | v1 で完了させます。v1 の履歴は Server へインポートできません。 | [Workflow v1 から](#from-v1) |
| 組み込み 2.0 | `durable-workflow/workflow` 2.x。ワークフローは `Workflow\V2\Workflow` を継承し、`handle()` を実装します。 | その場で完了させるか、対象となる実行を Server へインポートします。 | [組み込み 2.0 から](#from-embedded-v2) |

どちらの経路も同じ移行先にたどり着き、以下の手順を共有します。異なるのは、コードの変更点と進行中の実行の扱いだけです。

## 変わること {#what-changes}

| 項目 | 移行前：v1 または組み込み 2.0 | 移行後：Server |
| --- | --- | --- |
| ランタイム所有者 | Laravel アプリケーションがエンジン、履歴、タイマー、リプレイを実行します。 | チームがセルフホスト Server を運用します。Laravel はランタイムではなく、クライアントと Worker を実行します。 |
| Composer パッケージ | `durable-workflow/workflow` | `durable-workflow/sdk`。`durable-workflow/workflow` には依存しません。 |
| プロセス | web・CLI プロセスと、Laravel キュー Worker または Horizon。 | web・CLI プロセスと `php artisan durable-workflow:work`、そして Server。 |
| 状態とキュー | ワークフロー行はアプリケーション DB に、ワークフロー・アクティビティ・タイマーのジョブは Laravel キューに置かれます。 | 履歴とタスク状態は Server の永続化層に置かれます。`DURABLE_WORKFLOW_TASK_QUEUE` は Laravel キュー接続ではなく、Server のタスクキューを指定します。アプリケーション DB にワークフロー用テーブルは不要です。 |
| ワークフロー・アクティビティの識別 | PHP クラス名（v1）、または `workflows.v2.types` 配下の別名（組み込み 2.0）。 | `#[Workflow('orders.fulfill')]` のような文字列の型キー。どの言語の Worker でも処理できます。 |
| 運用 UI | アプリケーション内の Waterline Composer パッケージ。 | 3.52.1 から [Server に組み込まれた Waterline](/docs/monitoring/#built-in-waterline)。有効にするまでは無効です。 |

## 要件 {#requirements}

PHP SDK 3.51.0 以降の Laravel ブリッジには、12.x 系列なら Laravel 12.77.0 以降と PHP 8.2 以降、13.x 系列なら Laravel 13.46.0 以降と PHP 8.3 以降が必要です。[PHP SDK の要件](/docs/polyglot/php/#install)を参照してください。古い v1 アプリケーションでは、先にフレームワークの更新が必要な場合があります。その更新中は、v1 のランタイムと未完了の実行をそのまま保持してください。

## 1. Server を起動する {#start-a-server}

開発用には、[クイックスタートのローカル Server](/docs/quickstart/#start-the-local-server) を起動します。共有環境では、ロール別の認証情報、TLS、バックアップを設定した[セルフホスト Server](/docs/polyglot/server/)をデプロイし、アプリケーションが使う名前空間を作成します（例：`dw namespace:create production`）。Server は既存アプリケーションの隣で実行します。この時点では、アプリケーション側は何も変わりません。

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
| `DURABLE_WORKFLOW_WORKER_TOKEN` | `durable-workflow:work` プロセス用の認証情報。 |
| `DURABLE_WORKFLOW_AUTH_TOKEN` | 両方のロールを意図的に許可する場合の、両ロール共通の認証情報。 |

ローカル Server では、`DURABLE_WORKFLOW_SERVER_URL=http://localhost:8080` と `DURABLE_WORKFLOW_AUTH_TOKEN=dev-token` だけで十分です。以前の SDK リリースで `config/durable-workflow.php` を公開したアプリケーションは、公開時の変数名を読み続けます。設定を公開し直してください。

## 3. ワークフローとアクティビティのコードを移植する {#port-the-code}

新しいクラスは、旧クラスの隣に書きます（例：新しい `App\Durable` 名前空間の下）。旧ランタイムで開始した実行はすべて旧クラスをリプレイし続けるため、それらが完了するまで旧クラスを残してください。

| 移行前 | 移行後：PHP SDK |
| --- | --- |
| ワークフロークラスが `Workflow\Workflow`（v1）または `Workflow\V2\Workflow`（組み込み 2.0）を継承します。 | `WorkflowContext` を受け取る `#[Workflow('type.key')]` メソッドを持つ、通常のクラス。 |
| `yield activity(ReserveInventoryActivity::class, $id)`（v1）または `activity(...)`（組み込み 2.0）。 | 型キーで指定する `$context->activity('orders.reserve', [$id])`。 |
| アクティビティが `Activity` を継承し、`execute()`（v1）または `handle()`（組み込み 2.0）を持ちます。 | `ActivityContext` を受け取る `#[Activity('type.key')]` メソッドを持つ、通常のクラス。Laravel がクラスを構築するため、依存関係はコンストラクターで受け取ります。 |
| `WorkflowStub::make(...)->start(...)` | `LaravelWorkflowClientInterface` を注入し、`start()` を呼び出します。 |
| `$connection`、`$queue`、`WorkflowOptions` で Laravel キューを選びます。 | `task_queue` 設定または `DURABLE_WORKFLOW_TASK_QUEUE` で Server のタスクキューを選びます。 |
| `timer()` と `await()` の `'30 minutes'` 形式の文字列。 | PHP SDK 3.9.0 以降は、同じ文字列に加えて `DateInterval` と `CarbonInterval` を使えます。ISO 8601 文字列は `new DateInterval(...)` に書き換えてください。[期間指定](https://php.durable-workflow.com/build/workflows-activities/#durations)を参照してください。 |
| `WorkflowStub::fake()` | アプリケーションコードには `DurableWorkflow::fake()` を、ハンドラーには SDK の Worker テストハーネスを使います。 |

型キーは意図して選んでください。v1 からの場合は、ワークフローとアクティビティのクラスごとに安定した文字列を決めます。組み込み 2.0 からの場合は、`workflows.v2.types` 配下の別名を再利用して、型キーを変えないようにします。シグナル、クエリ、更新、子ワークフロー、副作用、Saga については [PHP SDK ガイド](/docs/polyglot/php/)で説明しています。

以下の例は、`orders.fulfill` の在庫を予約します。リトライや完了応答の喪失の後にアクティビティが複数回実行され得るため、在庫予約とビジネスイベントの受信側は冪等でなければなりません。移行元のコードを開いて、新しいコードと比較してください。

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

新しいワークフローとアクティビティは、文字列の型キーを使います。Laravel が両方のクラスを構築するため、依存関係は通常のコンストラクターで受け取ります。リプレイされるワークフローが読み取るものは、決定的で設定に基づくものに保ってください。DB、ネットワーク、時計などの副作用はアクティビティに置きます。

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

## 4. Worker を実行する {#run-workers}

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
  php artisan durable-workflow:work
```

`--queue` で上書きしない場合、Artisan Worker は設定済みの `orders` タスクキューをポーリングします。通常のポーリングを始める前に出力される登録・ポーリング診断には、ランタイム、名前空間、キュー、属性付きのワークフロー型とアクティビティ型、Worker 認証情報のロールが表示されます。アプリケーションに必要な型がすべて表示されていることを確認してください。

Worker は、ライフサイクル、リトライ、ハンドラー失敗、終了の診断を Laravel の PSR logger に書き込み、Laravel イベントで `DurableWorkflow\Bridge\Event\WorkerDiagnosticEvent` を配送します。

旧来の Laravel キュー Worker も並行して動かし続けてください。旧ランタイムで開始したすべての実行は、引き続きそれらの Worker が所有します。

## 5. 段階的に移行する {#drain-cut-over-roll-back}

古いパッケージと Server は、別々のシステムです。実行は開始した場所にとどまり、Composer の依存関係を変更しても何も移動しません。

1. **1 件の注文で試します**。見分けのつくワークフロー ID で実行を開始し、結果を待ちます。`dw workflow:describe <workflow-id>` と Waterline で各ステップを確認できます。
2. **新規の開始を、ワークフローの種類ごとに切り替えます**。同じ注文が両方のシステムで開始されないようにしてください。
3. **シグナル、クエリ、キャンセルは、実行を開始したシステムに送ります**。どちらのシステムかは、アプリケーション側で記録しておく必要があります。
4. **古い実行を完了させます**。最後の実行が終わるまで、古いクラス、Laravel のキュー Worker、キューのデータ、ワークフローのテーブル、元の `APP_KEY` を残しておきます。
5. **開いている実行がなくなったら、古いパッケージを削除します**。キュー Worker を停止してから、`durable-workflow/workflow`、古いクラス、Waterline パッケージを削除します。記録が必要な間は、古いテーブルのバックアップを保管してください。

**元に戻すには**、新規の開始を再び古いコードに向けます。Server で開始した実行は Server に残ります。完了させるか、キャンセルしてください。

### Workflow v1 から {#from-v1}

実行は v1 でしか完了できません。Server はそれらをインポートできず、ほかの言語の Worker は読み取れません。

### 組み込み 2.0 から {#from-embedded-v2}

まもなく終わる実行は、そのままで構いません。それ以外は、開いたまま移せます。シグナル、タイマー、アクティビティを待っている実行は、同じワークフロー ID と履歴のまま、Server で続きます。これには Server 3.75.0 以降が必要です。

Server は最初に、その実行を続けられるかを確認します。続けられない場合は理由を示し、何も保存しません。すべての記録を 1 か所にまとめるために、終了した実行をインポートすることもできます。その場合に必要なのは、手順 2 のエクスポートと、手順 3 と 4 だけです。

1. **Worker を用意します**。[移植したワークフローとアクティビティ](#port-the-code)を同じ型キーで登録し、古いコードと同じステップを同じ順序で実行するようにします。ワークフローに型キーが付く前に開始した実行は、クラス名を持っています。その場合は、ワークフローをその名前で登録します。

   ```php
   #[Workflow('App\\Workflows\\ProcessOrderWorkflow')]
   ```

2. **キュー Worker を停止し、実行をエクスポートします**。Worker には、処理中の作業を終わらせてください。これ以降は、その実行にシグナル、更新、キャンセルを送らないでください。送っても失われます。

   ```bash
   php artisan workflow:v2:history-export order-201 \
     --output=storage/workflow-history/order-201.json
   ```

   エクスポートを墨消ししないでください。Server には実際の入力と結果が必要です。

3. **インポートを試します**。この操作では何も変わりません。`SERVER` は Server のアドレス、`ADMIN_TOKEN` は管理者トークン、`import_id` は自由に決められる名前です。

   ```bash
   curl -X POST "$SERVER/api/workflows/import/embedded-v2?dry_run=true&import_id=orders-cutover" \
     -H "Authorization: Bearer $ADMIN_TOKEN" \
     -H "X-Namespace: production" \
     -H "X-Durable-Workflow-Control-Plane-Version: 2" \
     -H "Content-Type: application/json" \
     --data-binary @storage/workflow-history/order-201.json
   ```

   応答は、`"eligible": true` を含む `200` か、理由ごとに `rule` とメッセージを含む `422` です。

4. **インポートします**。同じリクエストを `dry_run=true&` なしで送ります。応答は `201` です。もう一度送ると `already_imported` を含む `200` が返り、何も変わりません。

5. **古いコピーを終了させます**。キュー Worker を再び起動する前に行ってください。そうしないと、両側が実行を続け、アクティビティを 2 回呼び出します。

   ```php
   use Workflow\V2\WorkflowStub;

   WorkflowStub::load('order-201')->terminate('Imported into the Server');
   ```

6. **実行が続いていることを確認します**。`dw workflow:describe order-201` を使います。これ以降、シグナル、クエリ、更新、キャンセルは Server に送ります。タイマーは元の時刻を保ちます。移行中にその時刻を過ぎた場合、ワークフローはすぐに続行します。

#### Server が引き継がない実行 {#open-runs-not-imported}

次の実行は、アプリケーション側で完了させてください。

| 開いている実行の状態 | 応答の `rule` |
| --- | --- |
| 条件を待っている、または待ったことがある（クロージャーを渡した `await`） | `open_run.condition_wait` |
| 子ワークフローを開始した、または自身が子ワークフローである | `open_run.child_workflow`, `open_run.child_of_parent` |
| タイムアウト付きでシグナルを待っている、または待ったが届かなかった | `open_run.signal_timeout` |
| `select()` を使い、複数の結果のうち最初の一つを待っている | `open_run.selection` |
| アクティビティとタイマー以外を含む並列グループ、またはグループ内のグループがある | `open_run.group_member`, `open_run.nested_group` |
| ワークフロー全体にタイムアウトがある | `open_run.workflow_timeout` |
| キャンセル後の後始末をすでに始めている | `open_run.cancellation_delivered` |
| キャンセルされたタイマーがある | `open_run.timer_cancelled` |
| メッセージストリームを使っている | `open_run.message_stream` |
| 受け付けた更新を、ワークフローがまだ適用していない | `open_run.update_not_applied` |
| 失敗したワークフロータスクまたはアクティビティタスクがある | `open_run.task_failed` |
| Worker の互換性マーカーに固定されている | `open_run.compatibility` |

次の場合は、自分で解決できます。

| 応答の `rule` | 対処方法 |
| --- | --- |
| `tasks.leased_task_present` | キュー Worker にまだタスクが残っていました。Worker を停止し、タスクが終わるのを待ってから、もう一度エクスポートします |
| `bundle.redacted_payloads` | 墨消しせずに、もう一度エクスポートします |
| `bundle.integrity_failed` | エクスポート後にファイルが変更されました。もう一度エクスポートします |
| `workflow.non_terminal_not_current` | ワークフローに、より新しい実行があります。そちらをエクスポートします |
| `workflow.source_runtime_unsupported` | インポートできるのは、組み込み 2.0 パッケージの実行だけです。Workflow v1 や Server の実行はインポートできません |

## ほかの言語の Worker {#other-languages}

ワークフロー系統が Server で動くようになれば、Go、Python、Rust、TypeScript の Worker も、Laravel Worker と同じ名前空間、タスクキュー、型キーを処理できます。アクティビティの入出力は、配列、オブジェクト、文字列、数値、真偽値、null といった言語中立な形に保ってください。Go 向け Laravel と Rust 向け Laravel のアプリケーションには、それぞれ専用の連携があります。[Laravel Go 連携](/docs/polyglot/go/#laravel-go)と [Laravel workflows からの移行（Rust）](/docs/polyglot/rust-coming-from-laravel-workflows/)を参照してください。

## 関連項目 {#related-guides}

- [PHP SDK](/docs/polyglot/php/) とその [Laravel ブリッジのハンドラー](https://php.durable-workflow.com/frameworks/laravel/#choose-an-explicit-list-of-classes)
- [本番環境で Server を運用する](/docs/deployment/)
- 移行元のコードについては [Workflow v1 のドキュメント](https://github.com/durable-workflow/workflow/tree/1.x)
