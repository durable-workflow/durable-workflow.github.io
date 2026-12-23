---
sidebar_position: 9
title: PHP SDK
description: Install the PHP SDK, run and test a worker, and see what's different from the other languages.
tags:
  - php
  - sdk
  - workers
  - polyglot
keywords:
  - sample-app
  - Durable Workflow PHP SDK
  - PHP remote worker
  - PHP standalone server client
---

# PHP SDK

If you're new, do the [Quickstart](/docs/quickstart/#choose-one-language) and
[Your second workflow](/docs/second-workflow/) first, both in PHP. This page has a complete worker for a real
service, and what's different in PHP. The [PHP documentation](https://php.durable-workflow.com/) has the full
guide and every class.

You use Laravel or Symfony? Start with [Laravel and Symfony](#laravel-and-symfony-bridges). You come from the
package `durable-workflow/workflow`? See [Move from the Laravel package](/docs/laravel-adoption/).

## Install {#install}

```bash
composer require %%artifact.publishedPhpSdkComposerPackage%%
```

The SDK needs PHP 8.1 or newer. Install the extension `pcntl` for your workers, so that they can finish their
task when you stop them.

## Connect, and run a worker {#worker}

Put the workflow and its activity in one file:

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

The worker is a script that keeps running. The SDK reads no environment variables by itself. Read them in your
program, with the [names that every SDK uses](./sdk-environment.md):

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

This script starts an order and waits for its result:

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

Run `php worker.php` in one terminal and `php start.php` in another.

- **Names:** `orders.process` and `orders.ship` are what counts. You can rename the PHP classes and methods, and
  a worker in another language can use the same names.
- **Stopping:** on SIGTERM or Ctrl+C, the worker finishes its current task first. Give your container more time
  than your longest activity needs. See
  [Graceful shutdown](https://php.durable-workflow.com/operate/graceful-shutdown/).

## Test it {#testing}

This test needs no Server. It checks which step the workflow takes first, and what the activity returns:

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

Run it:

```bash
composer require --dev phpunit/phpunit
vendor/bin/phpunit ProcessOrderTest.php
```

## What's different in PHP {#differences}

### One task at a time {#one-task-at-a-time}

A PHP worker does one task at a time. While it runs a long activity, no other workflow on its task queue goes
on, unless there is a second worker. Run several with your process manager, or by starting `php worker.php` more
than once. The Server shares the tasks between them.

### Code that can be replayed {#replay-safe-code}

After a restart, the worker runs your workflow again from the beginning, with the recorded results. It must
then take the same steps in the same order. In a workflow, write:

| Instead of | This |
| --- | --- |
| `time()`, `new DateTimeImmutable()`, `now()` | `$context->replayNow()` |
| `random_int()`, `Str::uuid()` | `$context->sideEffect(fn () => …)` |
| `sleep()` | `$context->sleep('30 minutes')` |
| `Http::pool()`, `Concurrency::run()` | `$context->parallel([…])` |
| HTTP, files, a database, Eloquent | an activity |

Before you change the steps of a workflow that has open runs, read [Versioning](../features/versioning.md).

### No generators {#no-generators}

Call `$context->activity()` directly, without `yield`. The SDK pauses your method with a PHP Fiber.

### Durations {#durations}

Time limits and `sleep()` take seconds, a string such as `'30 minutes'`, or a `DateInterval`.
[All units](https://php.durable-workflow.com/build/workflows-activities/#durations) are in the PHP documentation.

## Laravel and Symfony {#laravel-and-symfony-bridges}

The same package connects to both frameworks. Workflows and activities are ordinary classes there, with
dependency injection and your own configuration, and a console command runs the worker:

- [Laravel](https://php.durable-workflow.com/frameworks/laravel/), with PHP 8.2 or newer for Laravel 12 (from
  12.77), and PHP 8.3 or newer for Laravel 13 (from 13.46)
- [Symfony](https://php.durable-workflow.com/frameworks/symfony/)

## More in the PHP documentation {#more}

| You want to know | Page |
| --- | --- |
| Signals, queries and updates | [Messages](https://php.durable-workflow.com/build/messages/) |
| Retries, heartbeats and errors | [Failures and retries](https://php.durable-workflow.com/build/failures-retries/) |
| Everything the client can do | [Client setup](https://php.durable-workflow.com/getting-started/client-setup/) |
| Settings of a worker | [Workers](https://php.durable-workflow.com/build/workers/) |
| Run code around every task | [Interceptors](https://php.durable-workflow.com/build/interceptors/) |
| Replay recorded runs before a release | [Testing](https://php.durable-workflow.com/build/testing/) |
| Metrics, and tracing | [Metrics](https://php.durable-workflow.com/operate/metrics/), [Tracing](https://php.durable-workflow.com/operate/tracing/) |
| Encrypt inputs and results | [Payload protection](https://php.durable-workflow.com/build/payload-protection/) |
| Run workers in production | [Deployment](https://php.durable-workflow.com/operate/deployment/) |

What works the same in every language, such as signals, timers and child workflows, is under
[Building workflows](../defining-workflows/workflows.md), with PHP examples.

## Try the Sample App

[`php-laravel`](https://github.com/durable-workflow/sample-app/tree/main/apps/php-laravel) is a Laravel app. In a
clone of the Sample App:

```bash
scripts/dev php-laravel
```
