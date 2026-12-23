---
sidebar_position: 9
title: PHP SDK
description: Встановіть PHP SDK, запустіть і протестуйте worker та дізнайтеся, чим він відрізняється від інших мов.
tags:
  - php
  - sdk
  - workers
  - polyglot
keywords:
  - sample-app
  - Durable Workflow PHP SDK
  - віддалений PHP worker
  - PHP клієнт окремого Server
---

# PHP SDK {#php-sdk}

Якщо ви тільки починаєте, спершу пройдіть [швидкий
старт](/docs/quickstart/#choose-one-language) і [ваш другий
workflow](/docs/second-workflow/), обидва на PHP. На цій сторінці наведено
повний worker для справжнього сервісу й описано, що в PHP інакше. Повний
посібник і всі класи містить [документація
PHP](https://php.durable-workflow.com/).

Використовуєте Laravel або Symfony? Почніть із розділу [Laravel і
Symfony](#laravel-and-symfony-bridges). Переходите з пакета
`durable-workflow/workflow`? Див. [Перехід із пакета
Laravel](/docs/laravel-adoption/).

## Встановлення {#install}

```bash
composer require %%artifact.publishedPhpSdkComposerPackage%%
```

SDK потребує PHP 8.1 або новішого. Встановіть для своїх worker-ів розширення
`pcntl`, щоб вони могли завершити поточне завдання, коли ви їх зупиняєте.

## Підключення й запуск worker {#worker}

Помістіть workflow та його activity в один файл:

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

Worker є скриптом, який працює постійно. Сам SDK не читає змінних середовища.
Читайте їх у своїй програмі, використовуючи [спільні для всіх SDK
назви](./sdk-environment.md):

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

Цей скрипт запускає замовлення й чекає на його результат:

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

Запустіть `php worker.php` в одному терміналі, а `php start.php` в іншому.

- **Назви:** значення мають саме `orders.process` і `orders.ship`. Класи й
  методи PHP можна перейменувати, а worker іншою мовою може використовувати ті
  самі назви.
- **Зупинка:** після SIGTERM або Ctrl+C worker спершу завершує поточне завдання.
  Дайте контейнеру більше часу, ніж потребує ваша найдовша activity. Див.
  [Graceful
  shutdown](https://php.durable-workflow.com/operate/graceful-shutdown/).

## Тестування {#testing}

Цей тест не потребує Server. Він перевіряє, який крок workflow виконує першим і
що повертає activity:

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

Запустіть його:

```bash
composer require --dev phpunit/phpunit
vendor/bin/phpunit ProcessOrderTest.php
```

## Що в PHP інакше {#differences}

### Одне завдання за раз {#one-task-at-a-time}

PHP worker виконує одне завдання за раз. Поки він виконує довгу activity, жоден
інший workflow у його черзі завдань не просувається, якщо немає другого worker.
Запускайте кілька через свій менеджер процесів або виконавши `php worker.php`
кілька разів. Server розподіляє завдання між ними.

### Код, що витримує replay {#replay-safe-code}

Після перезапуску worker виконує ваш workflow знову від початку, із записаними
результатами. При цьому він має пройти ті самі кроки в тому самому порядку. У
workflow пишіть:

| Замість | Це |
| --- | --- |
| `time()`, `new DateTimeImmutable()`, `now()` | `$context->replayNow()` |
| `random_int()`, `Str::uuid()` | `$context->sideEffect(fn () => …)` |
| `sleep()` | `$context->sleep('30 minutes')` |
| `Http::pool()`, `Concurrency::run()` | `$context->parallel([…])` |
| HTTP, файли, база даних, Eloquent | activity |

Перш ніж змінювати кроки workflow, який має відкриті запуски, прочитайте [Зміна
workflow, поки запуски відкриті](../features/versioning.md).

### Без генераторів {#no-generators}

Викликайте `$context->activity()` напряму, без `yield`. SDK призупиняє ваш метод
за допомогою PHP Fiber.

### Тривалості {#durations}

Обмеження часу й `sleep()` приймають секунди, рядок на зразок `'30 minutes'` або
`DateInterval`. [Усі
одиниці](https://php.durable-workflow.com/build/workflows-activities/#durations)
описано в документації PHP.

## Laravel і Symfony {#laravel-and-symfony-bridges}

Той самий пакет працює з обома фреймворками. Workflow та activity там є
звичайними класами, із впровадженням залежностей і вашою власною конфігурацією,
а worker запускається консольною командою:

- [Laravel](https://php.durable-workflow.com/frameworks/laravel/), з PHP 8.2 або
  новішим для Laravel 12 (від 12.77) і PHP 8.3 або новішим для Laravel 13 (від 13.46)
- [Symfony](https://php.durable-workflow.com/frameworks/symfony/)

## Більше в документації PHP {#more}

| Ви хочете дізнатися | Сторінка |
| --- | --- |
| Про signal, query та update | [Messages](https://php.durable-workflow.com/build/messages/) |
| Про повторні спроби, heartbeat і помилки | [Failures and retries](https://php.durable-workflow.com/build/failures-retries/) |
| Про все, що вміє клієнт | [Client setup](https://php.durable-workflow.com/getting-started/client-setup/) |
| Про налаштування worker | [Workers](https://php.durable-workflow.com/build/workers/) |
| Як виконувати код навколо кожного завдання | [Interceptors](https://php.durable-workflow.com/build/interceptors/) |
| Як виконувати replay записаних запусків перед релізом | [Testing](https://php.durable-workflow.com/build/testing/) |
| Про метрики й трасування | [Metrics](https://php.durable-workflow.com/operate/metrics/), [Tracing](https://php.durable-workflow.com/operate/tracing/) |
| Як шифрувати вхідні дані й результати | [Payload protection](https://php.durable-workflow.com/build/payload-protection/) |
| Як запускати worker-и у продакшені | [Deployment](https://php.durable-workflow.com/operate/deployment/) |

Те, що працює однаково в кожній мові, як-от signal, таймери й дочірні workflow,
описано в розділі [Створення workflow](../defining-workflows/workflows.md), з
прикладами на PHP.

## Спробуйте Sample App {#try-the-sample-app}

[`php-laravel`](https://github.com/durable-workflow/sample-app/tree/main/apps/php-laravel)
є застосунком на Laravel. У клоні Sample App:

```bash
scripts/dev php-laravel
```
