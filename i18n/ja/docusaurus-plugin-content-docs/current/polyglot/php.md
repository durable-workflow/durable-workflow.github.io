---
sidebar_position: 9
title: PHP SDK
description: PHP SDK をインストールして Worker を実行し、テストする方法と、ほかの言語との違いを説明します。
tags:
  - php
  - sdk
  - workers
  - polyglot
keywords:
  - sample-app
  - Durable Workflow PHP SDK
  - PHP リモート Worker
  - PHP スタンドアロン Server クライアント
---

# PHP SDK {#php-sdk}

初めての場合は、先に[クイックスタート](/docs/quickstart/#choose-one-language)と [2 つ目のワークフロー](/docs/second-workflow/)を PHP で進めてください。このページでは、実際のサービスで使える Worker の完全な例と、PHP で異なる点を説明します。ガイド全体とすべてのクラスは [PHP ドキュメント](https://php.durable-workflow.com/)にあります。

Laravel または Symfony を使っている場合は、[Laravel と Symfony](#laravel-and-symfony-bridges) から始めてください。`durable-workflow/workflow` パッケージから移行する場合は、[Laravel パッケージからの移行](/docs/laravel-adoption/)を参照してください。

## インストール {#install}

```bash
composer require %%artifact.publishedPhpSdkComposerPackage%%
```

この SDK には PHP 8.1 以降が必要です。Worker を停止するときに実行中のタスクを終えられるように、Worker の環境には `pcntl` 拡張をインストールしてください。

## 接続して Worker を実行する {#worker}

ワークフローとそのアクティビティを 1 つのファイルに書きます。

```php title="handlers.php"
<?php

declare(strict_types=1);

require __DIR__.'/vendor/autoload.php';

use DurableWorkflow\Attribute\Activity;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\ActivityContext;
use DurableWorkflow\Worker\WorkflowContext;

final class ProcessOrder
{
    /** @param array{order_id: string} $order */
    #[Workflow('orders.process')]
    public function run(WorkflowContext $context, array $order): string
    {
        return $context->activity('orders.ship', [$order], [
            'start_to_close_timeout' => '30 seconds',
            'retry_policy' => ['max_attempts' => 5, 'backoff_seconds' => [2]],
        ]);
    }
}

final class OrderActivities
{
    /** @param array{order_id: string} $order */
    #[Activity('orders.ship')]
    public function ship(ActivityContext $context, array $order): string
    {
        return "label for {$order['order_id']}";
    }
}
```

Worker は、動き続けるスクリプトです。SDK 自体は環境変数を読み取りません。[すべての SDK で共通の名前](./sdk-environment.md)を使い、プログラムの中で読み取ってください。

```php title="worker.php"
<?php

declare(strict_types=1);

require __DIR__.'/handlers.php';

use DurableWorkflow\Client;
use DurableWorkflow\Worker;

$client = new Client(
    getenv('DURABLE_WORKFLOW_SERVER_URL') ?: 'http://localhost:8080',
    namespace: getenv('DURABLE_WORKFLOW_NAMESPACE') ?: 'default',
    token: getenv('DURABLE_WORKFLOW_AUTH_TOKEN') ?: null,
);

Worker::create($client, 'orders')
    ->register(ProcessOrder::class, OrderActivities::class)
    ->run();
```

次のスクリプトは注文を開始し、その結果を待ちます。

```php title="start.php"
<?php

declare(strict_types=1);

require __DIR__.'/vendor/autoload.php';

use DurableWorkflow\Client;

$client = new Client(
    getenv('DURABLE_WORKFLOW_SERVER_URL') ?: 'http://localhost:8080',
    namespace: getenv('DURABLE_WORKFLOW_NAMESPACE') ?: 'default',
    token: getenv('DURABLE_WORKFLOW_AUTH_TOKEN') ?: null,
);

$handle = $client->startWorkflow(
    workflowType: 'orders.process',
    workflowId: 'order-1042',
    taskQueue: 'orders',
    input: [['order_id' => 'order-1042']],
);

echo $handle->result(timeoutSeconds: 60), PHP_EOL;
```

1 つのターミナルで `php worker.php` を、別のターミナルで `php start.php` を実行します。

- **名前：** 識別に使われるのは `orders.process` と `orders.ship` です。PHP のクラス名とメソッド名は変更でき、別の言語の Worker も同じ名前を使えます。
- **停止：** SIGTERM または Ctrl+C を受けると、Worker は現在のタスクを終えてから停止します。コンテナが強制終了されるまでの時間は、最も長いアクティビティの所要時間より長くしてください。[Graceful shutdown](https://php.durable-workflow.com/operate/graceful-shutdown/) を参照してください。

## テストする {#testing}

このテストに Server は必要ありません。ワークフローが最初に進むステップと、アクティビティの戻り値を確認します。

```php title="ProcessOrderTest.php"
<?php

declare(strict_types=1);

require_once __DIR__.'/handlers.php';

use DurableWorkflow\Client;
use DurableWorkflow\Testing\InMemoryTransport;
use DurableWorkflow\Testing\WorkerTestHarness;
use DurableWorkflow\Worker;
use PHPUnit\Framework\TestCase;

final class ProcessOrderTest extends TestCase
{
    public function testShipsTheOrder(): void
    {
        $order = ['order_id' => 'order-1042'];
        $client = new Client('http://test', transport: new InMemoryTransport());
        $harness = new WorkerTestHarness(
            Worker::create($client, 'orders')->register(ProcessOrder::class, OrderActivities::class),
        );

        $harness->assertWorkflowEmits('orders.process', 'schedule_activity', [$order]);
        self::assertSame('label for order-1042', $harness->runActivity('orders.ship', [$order]));
    }
}
```

実行します。

```bash
composer require --dev phpunit/phpunit
vendor/bin/phpunit ProcessOrderTest.php
```

## PHP で異なる点 {#differences}

### タスクは一度に 1 つ {#one-task-at-a-time}

PHP の Worker が一度に処理するタスクは 1 つです。長いアクティビティを実行している間、2 つ目の Worker がなければ、同じタスクキューのほかのワークフローは進みません。プロセスマネージャーを使うか、`php worker.php` を複数回起動して、複数の Worker を動かしてください。Server がタスクを各 Worker に振り分けます。

### リプレイできるコード {#replay-safe-code}

再起動すると、Worker は記録済みの結果を使って、ワークフローを最初からもう一度実行します。このとき、同じステップを同じ順序でたどる必要があります。ワークフローの中では、次のように書きます。

| これの代わりに | これを使う |
| --- | --- |
| `time()`, `new DateTimeImmutable()`, `now()` | `$context->replayNow()` |
| `random_int()`, `Str::uuid()` | `$context->sideEffect(fn () => …)` |
| `sleep()` | `$context->sleep('30 minutes')` |
| `Http::pool()`, `Concurrency::run()` | `$context->parallel([…])` |
| HTTP、ファイル、データベース、Eloquent | アクティビティ |

開いている実行があるワークフローのステップを変更する前に、[実行が開いている間にワークフローを変更する](../features/versioning.md)を読んでください。

### ジェネレーターは不要 {#no-generators}

`$context->activity()` は、`yield` を付けずに直接呼び出します。SDK は PHP の Fiber を使ってメソッドを一時停止します。

### 期間の指定 {#durations}

制限時間と `sleep()` には、秒数、`'30 minutes'` のような文字列、または `DateInterval` を指定できます。[使えるすべての単位](https://php.durable-workflow.com/build/workflows-activities/#durations)は PHP ドキュメントにあります。

## Laravel と Symfony {#laravel-and-symfony-bridges}

同じパッケージを両方のフレームワークで使えます。ワークフローとアクティビティは通常のクラスとして書け、依存性注入やアプリの設定も使えます。Worker はコンソールコマンドで実行します。

- [Laravel](https://php.durable-workflow.com/frameworks/laravel/)：Laravel 12（12.77 以降）には PHP 8.2 以降、Laravel 13（13.46 以降）には PHP 8.3 以降が必要です
- [Symfony](https://php.durable-workflow.com/frameworks/symfony/)

## PHP ドキュメントで詳しく知る {#more}

| 知りたいこと | ページ |
| --- | --- |
| シグナル、クエリ、更新 | [Messages](https://php.durable-workflow.com/build/messages/) |
| リトライ、ハートビート、エラー | [Failures and retries](https://php.durable-workflow.com/build/failures-retries/) |
| クライアントでできるすべてのこと | [Client setup](https://php.durable-workflow.com/getting-started/client-setup/) |
| Worker の設定 | [Workers](https://php.durable-workflow.com/build/workers/) |
| すべてのタスクの前後でコードを実行する方法 | [Interceptors](https://php.durable-workflow.com/build/interceptors/) |
| リリース前に、記録された実行をリプレイする方法 | [Testing](https://php.durable-workflow.com/build/testing/) |
| メトリクスとトレース | [Metrics](https://php.durable-workflow.com/operate/metrics/), [Tracing](https://php.durable-workflow.com/operate/tracing/) |
| 入力と結果の暗号化 | [Payload protection](https://php.durable-workflow.com/build/payload-protection/) |
| 本番環境での Worker の運用 | [Deployment](https://php.durable-workflow.com/operate/deployment/) |

シグナル、タイマー、子ワークフローなど、どの言語でも同じように動く機能は、[ワークフローの作成](../defining-workflows/workflows.md)で PHP の例とともに説明しています。

## Sample App を試す {#try-the-sample-app}

[`php-laravel`](https://github.com/durable-workflow/sample-app/tree/main/apps/php-laravel) は Laravel のアプリです。Sample App をクローンしたディレクトリで、次を実行します。

```bash
scripts/dev php-laravel
```
