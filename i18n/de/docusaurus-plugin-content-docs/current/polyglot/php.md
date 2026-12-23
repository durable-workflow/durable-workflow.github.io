---
sidebar_position: 9
title: PHP SDK
description: Installieren Sie das PHP SDK, starten und testen Sie einen Worker, und lesen Sie, was anders ist als in den anderen Sprachen.
tags:
  - php
  - sdk
  - workers
  - polyglot
keywords:
  - sample-app
  - Durable Workflow PHP SDK
  - entfernter PHP-Worker
  - PHP-Client für eigenständigen Server
---

# PHP SDK {#php-sdk}

Wenn Sie neu sind, arbeiten Sie zuerst den
[Schnellstart](/docs/quickstart/#choose-one-language) und [Ihren zweiten
Workflow](/docs/second-workflow/) durch, beide in PHP. Diese Seite enthält einen
vollständigen Worker für einen echten Dienst und erklärt, was in PHP anders ist.
Die [PHP-Dokumentation](https://php.durable-workflow.com/) enthält den ganzen
Leitfaden und alle Klassen.

Sie verwenden Laravel oder Symfony? Beginnen Sie mit [Laravel und
Symfony](#laravel-and-symfony-bridges). Sie kommen vom Paket
`durable-workflow/workflow`? Lesen Sie [Vom Laravel-Paket
umsteigen](/docs/laravel-adoption/).

## Installieren {#install}

```bash
composer require %%artifact.publishedPhpSdkComposerPackage%%
```

Das SDK braucht PHP 8.1 oder neuer. Installieren Sie für Ihre Worker die
Erweiterung `pcntl`, damit sie beim Beenden ihren Task noch abschließen können.

## Verbinden und einen Worker starten {#worker}

Legen Sie den Workflow und seine Aktivität in einer Datei ab:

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

Der Worker ist ein Skript, das dauerhaft läuft. Das SDK liest von sich aus keine
Umgebungsvariablen. Lesen Sie sie in Ihrem Programm, mit den [Namen, die alle
SDKs verwenden](./sdk-environment.md):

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

Dieses Skript startet eine Bestellung und wartet auf ihr Ergebnis:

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

Führen Sie `php worker.php` in einem Terminal aus und `php start.php` in einem
anderen.

- **Namen:** Es zählen `orders.process` und `orders.ship`. Sie können die
  PHP-Klassen und -Methoden umbenennen, und ein Worker in einer anderen Sprache
  kann dieselben Namen verwenden.
- **Beenden:** Bei SIGTERM oder Strg+C schließt der Worker zuerst seinen
  aktuellen Task ab. Geben Sie Ihrem Container mehr Zeit, als Ihre längste
  Aktivität braucht. Siehe [Graceful
  shutdown](https://php.durable-workflow.com/operate/graceful-shutdown/).

## Testen {#testing}

Dieser Test braucht keinen Server. Er prüft, welchen Schritt der Workflow zuerst
macht und was die Aktivität zurückgibt:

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

Führen Sie ihn aus:

```bash
composer require --dev phpunit/phpunit
vendor/bin/phpunit ProcessOrderTest.php
```

## Was in PHP anders ist {#differences}

### Ein Task nach dem anderen {#one-task-at-a-time}

Ein PHP-Worker bearbeitet immer nur einen Task. Während er eine lange Aktivität
ausführt, geht kein anderer Workflow in seiner Task-Queue weiter, es sei denn,
es gibt einen zweiten Worker. Starten Sie mehrere mit Ihrem Prozessmanager oder
indem Sie `php worker.php` mehrmals ausführen. Der Server verteilt die Tasks auf
sie.

### Code, der einen Replay verträgt {#replay-safe-code}

Nach einem Neustart führt der Worker Ihren Workflow noch einmal von vorn aus,
mit den aufgezeichneten Ergebnissen. Dabei muss er dieselben Schritte in
derselben Reihenfolge machen. Schreiben Sie in einem Workflow:

| Statt | So |
| --- | --- |
| `time()`, `new DateTimeImmutable()`, `now()` | `$context->replayNow()` |
| `random_int()`, `Str::uuid()` | `$context->sideEffect(fn () => …)` |
| `sleep()` | `$context->sleep('30 minutes')` |
| `Http::pool()`, `Concurrency::run()` | `$context->parallel([…])` |
| HTTP, Dateien, einer Datenbank, Eloquent | eine Aktivität |

Bevor Sie die Schritte eines Workflows ändern, der offene Läufe hat, lesen Sie
[Einen Workflow ändern, während Läufe offen sind](../features/versioning.md).

### Keine Generatoren {#no-generators}

Rufen Sie `$context->activity()` direkt auf, ohne `yield`. Das SDK hält Ihre
Methode mit einer PHP-Fiber an.

### Dauerangaben {#durations}

Zeitlimits und `sleep()` nehmen Sekunden, einen String wie `'30 minutes'` oder
ein `DateInterval` entgegen. [Alle
Einheiten](https://php.durable-workflow.com/build/workflows-activities/#durations)
stehen in der PHP-Dokumentation.

## Laravel und Symfony {#laravel-and-symfony-bridges}

Dasselbe Paket lässt sich mit beiden Frameworks verbinden. Workflows und
Aktivitäten sind dort normale Klassen, mit Dependency Injection und Ihrer
eigenen Konfiguration, und ein Konsolenbefehl startet den Worker:

- [Laravel](https://php.durable-workflow.com/frameworks/laravel/), mit PHP 8.2 oder
  neuer für Laravel 12 (ab 12.77) und PHP 8.3 oder neuer für Laravel 13 (ab 13.46)
- [Symfony](https://php.durable-workflow.com/frameworks/symfony/)

## Mehr in der PHP-Dokumentation {#more}

| Sie möchten wissen | Seite |
| --- | --- |
| Signale, Abfragen und Updates | [Messages](https://php.durable-workflow.com/build/messages/) |
| Wiederholungen, Heartbeats und Fehler | [Failures and retries](https://php.durable-workflow.com/build/failures-retries/) |
| Alles, was der Client kann | [Client setup](https://php.durable-workflow.com/getting-started/client-setup/) |
| Einstellungen eines Workers | [Workers](https://php.durable-workflow.com/build/workers/) |
| Wie Sie eigenen Code rund um jeden Task ausführen | [Interceptors](https://php.durable-workflow.com/build/interceptors/) |
| Wie Sie aufgezeichnete Läufe vor einem Release erneut abspielen | [Testing](https://php.durable-workflow.com/build/testing/) |
| Metriken und Tracing | [Metrics](https://php.durable-workflow.com/operate/metrics/), [Tracing](https://php.durable-workflow.com/operate/tracing/) |
| Wie Sie Eingaben und Ergebnisse verschlüsseln | [Payload protection](https://php.durable-workflow.com/build/payload-protection/) |
| Wie Sie Worker in Produktion betreiben | [Deployment](https://php.durable-workflow.com/operate/deployment/) |

Was in jeder Sprache gleich funktioniert, etwa Signale, Timer und
Kind-Workflows, steht unter [Workflows
erstellen](../defining-workflows/workflows.md), mit Beispielen in PHP.

## Die Sample App ausprobieren {#try-the-sample-app}

[`php-laravel`](https://github.com/durable-workflow/sample-app/tree/main/apps/php-laravel)
ist eine Laravel-Anwendung. In einem Klon der Sample App:

```bash
scripts/dev php-laravel
```
