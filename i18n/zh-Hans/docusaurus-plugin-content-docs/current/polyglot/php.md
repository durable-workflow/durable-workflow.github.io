---
sidebar_position: 9
title: PHP SDK
description: 安装 PHP SDK，运行并测试 Worker，并了解它与其他语言的不同之处。
tags:
  - php
  - sdk
  - workers
  - polyglot
keywords:
  - sample-app
  - Durable Workflow PHP SDK
  - PHP 远程 Worker
  - PHP 独立 Server 客户端
---

# PHP SDK {#php-sdk}

如果你是新手，请先用 PHP 完成[快速入门](/docs/quickstart/#choose-one-language)和[你的第二个工作流](/docs/second-workflow/)。本页提供一个可用于实际服务的完整 Worker，并说明 PHP 的不同之处。完整的指南以及所有类，请参阅 [PHP 文档](https://php.durable-workflow.com/)。

使用 Laravel 或 Symfony？请从 [Laravel 和 Symfony](#laravel-and-symfony-bridges) 开始。正在使用 `durable-workflow/workflow` 包？请参阅[从 Laravel 包迁移](/docs/laravel-adoption/)。

## 安装 {#install}

```bash
composer require %%artifact.publishedPhpSdkComposerPackage%%
```

该 SDK 需要 PHP 8.1 或更高版本。请为 Worker 安装 `pcntl` 扩展，这样在你停止 Worker 时，它们可以先完成手头的任务。

## 连接并运行 Worker {#worker}

将工作流及其活动放在一个文件中：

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

Worker 是一个持续运行的脚本。SDK 本身不会读取环境变量。请在程序中读取，并使用[所有 SDK 共用的变量名](./sdk-environment.md)：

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

下面的脚本启动一个订单并等待其结果：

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

在一个终端中运行 `php worker.php`，在另一个终端中运行 `php start.php`。

- **名称：** 起作用的是 `orders.process` 和 `orders.ship`。你可以重命名 PHP 类和方法，用其他语言编写的 Worker 也可以使用相同的名称。
- **停止：** 收到 SIGTERM 或 Ctrl+C 后，Worker 会先完成当前任务。请为容器留出比耗时最长的活动更长的时间。参见 [Graceful shutdown](https://php.durable-workflow.com/operate/graceful-shutdown/)。

## 测试 {#testing}

此测试不需要 Server。它检查工作流首先执行哪个步骤，以及活动返回什么：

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

运行它：

```bash
composer require --dev phpunit/phpunit
vendor/bin/phpunit ProcessOrderTest.php
```

## PHP 的不同之处 {#differences}

### 一次一个任务 {#one-task-at-a-time}

PHP Worker 一次只处理一个任务。在它执行耗时较长的活动时，除非有第二个 Worker，否则其任务队列上的其他工作流都不会继续。请用进程管理器运行多个 Worker，或多次启动 `php worker.php`。Server 会在它们之间分配任务。

### 可以重放的代码 {#replay-safe-code}

重启后，Worker 会使用已记录的结果，从头开始重新运行你的工作流。此时，它必须按相同的顺序执行相同的步骤。在工作流中，请这样写：

| 不要使用 | 请使用 |
| --- | --- |
| `time()`, `new DateTimeImmutable()`, `now()` | `$context->replayNow()` |
| `random_int()`, `Str::uuid()` | `$context->sideEffect(fn () => …)` |
| `sleep()` | `$context->sleep('30 minutes')` |
| `Http::pool()`, `Concurrency::run()` | `$context->parallel([…])` |
| HTTP、文件、数据库、Eloquent | 活动 |

如果工作流有未关闭的运行，在更改其步骤之前，请阅读[在运行未关闭时修改工作流](../features/versioning.md)。

### 无需生成器 {#no-generators}

直接调用 `$context->activity()`，不要使用 `yield`。SDK 通过 PHP Fiber 暂停你的方法。

### 时长 {#durations}

时间限制和 `sleep()` 接受秒数、`'30 minutes'` 这样的字符串，或 `DateInterval`。[所有单位](https://php.durable-workflow.com/build/workflows-activities/#durations)见 PHP 文档。

## Laravel 和 Symfony {#laravel-and-symfony-bridges}

同一个包可与这两个框架集成。在框架中，工作流和活动都是普通的类，可以使用依赖注入和你自己的配置，并由一条控制台命令运行 Worker：

- [Laravel](https://php.durable-workflow.com/frameworks/laravel/)，Laravel 12（12.77 或更高版本）需要 PHP 8.2 或更高版本，Laravel 13（13.46 或更高版本）需要 PHP 8.3 或更高版本
- [Symfony](https://php.durable-workflow.com/frameworks/symfony/)

## PHP 文档中的更多内容 {#more}

| 你想了解 | 页面 |
| --- | --- |
| 信号、查询和更新 | [Messages](https://php.durable-workflow.com/build/messages/) |
| 重试、心跳和错误 | [Failures and retries](https://php.durable-workflow.com/build/failures-retries/) |
| 客户端的全部功能 | [Client setup](https://php.durable-workflow.com/getting-started/client-setup/) |
| Worker 的设置 | [Workers](https://php.durable-workflow.com/build/workers/) |
| 如何在每个任务前后运行代码 | [Interceptors](https://php.durable-workflow.com/build/interceptors/) |
| 如何在发布前重放已记录的运行 | [Testing](https://php.durable-workflow.com/build/testing/) |
| 指标和追踪 | [Metrics](https://php.durable-workflow.com/operate/metrics/), [Tracing](https://php.durable-workflow.com/operate/tracing/) |
| 如何加密输入和结果 | [Payload protection](https://php.durable-workflow.com/build/payload-protection/) |
| 如何在生产环境中运行 Worker | [Deployment](https://php.durable-workflow.com/operate/deployment/) |

信号、定时器和子工作流等在各种语言中用法相同的功能，参见[编写工作流](../defining-workflows/workflows.md)，其中附有 PHP 示例。

## 试用 Sample App {#try-the-sample-app}

[`php-laravel`](https://github.com/durable-workflow/sample-app/tree/main/apps/php-laravel) 是一个 Laravel 应用。在 Sample App 的克隆目录中运行：

```bash
scripts/dev php-laravel
```
