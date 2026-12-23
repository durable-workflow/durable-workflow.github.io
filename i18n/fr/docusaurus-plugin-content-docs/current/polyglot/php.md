---
sidebar_position: 9
title: SDK PHP
description: Installez le SDK PHP, exécutez et testez un worker, et découvrez ce qui change par rapport aux autres langages.
tags:
  - php
  - sdk
  - workers
  - polyglot
keywords:
  - sample-app
  - SDK PHP Durable Workflow
  - worker PHP distant
  - client PHP serveur autonome
---

# SDK PHP {#php-sdk}

Si vous débutez, suivez d’abord le [démarrage
rapide](/docs/quickstart/#choose-one-language) et [Votre deuxième
workflow](/docs/second-workflow/), tous deux en PHP. Cette page présente un
worker complet pour un vrai service et ce qui est différent en PHP. La
[documentation PHP](https://php.durable-workflow.com/) contient le guide complet
et toutes les classes.

Vous utilisez Laravel ou Symfony ? Commencez par [Laravel et
Symfony](#laravel-and-symfony-bridges). Vous venez du paquet
`durable-workflow/workflow` ? Consultez [Migrer depuis le paquet
Laravel](/docs/laravel-adoption/).

## Installer {#install}

```bash
composer require %%artifact.publishedPhpSdkComposerPackage%%
```

Le SDK a besoin de PHP 8.1 ou plus récent. Installez l’extension `pcntl` pour
vos workers, afin qu’ils puissent terminer leur tâche quand vous les arrêtez.

## Se connecter et exécuter un worker {#worker}

Placez le workflow et son activité dans un même fichier :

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

Le worker est un script qui tourne en continu. Le SDK ne lit aucune variable
d’environnement de lui-même. Lisez-les dans votre programme, avec les [noms
communs à tous les SDK](./sdk-environment.md) :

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

Ce script démarre une commande et attend son résultat :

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

Exécutez `php worker.php` dans un terminal et `php start.php` dans un autre.

- **Noms :** ce sont `orders.process` et `orders.ship` qui comptent. Vous pouvez
  renommer les classes et les méthodes PHP, et un worker dans un autre langage
  peut utiliser les mêmes noms.
- **Arrêt :** après un SIGTERM ou Ctrl+C, le worker termine d’abord sa tâche en
  cours. Laissez à votre conteneur plus de temps qu’il n’en faut à votre
  activité la plus longue. Consultez [Graceful
  shutdown](https://php.durable-workflow.com/operate/graceful-shutdown/).

## Tester {#testing}

Ce test n’a pas besoin de Server. Il vérifie quelle étape le workflow suit en
premier et ce que renvoie l’activité :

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

Lancez-le :

```bash
composer require --dev phpunit/phpunit
vendor/bin/phpunit ProcessOrderTest.php
```

## Ce qui est différent en PHP {#differences}

### Une tâche à la fois {#one-task-at-a-time}

Un worker PHP traite une seule tâche à la fois. Pendant qu’il exécute une longue
activité, aucun autre workflow de sa file de tâches n’avance, sauf s’il y a un
deuxième worker. Exécutez-en plusieurs avec votre gestionnaire de processus, ou
en lançant `php worker.php` plusieurs fois. Le Server répartit les tâches entre
eux.

### Du code qui peut être rejoué {#replay-safe-code}

Après un redémarrage, le worker exécute de nouveau votre workflow depuis le
début, avec les résultats enregistrés. Il doit alors suivre les mêmes étapes
dans le même ordre. Dans un workflow, écrivez :

| Au lieu de | Ceci |
| --- | --- |
| `time()`, `new DateTimeImmutable()`, `now()` | `$context->replayNow()` |
| `random_int()`, `Str::uuid()` | `$context->sideEffect(fn () => …)` |
| `sleep()` | `$context->sleep('30 minutes')` |
| `Http::pool()`, `Concurrency::run()` | `$context->parallel([…])` |
| HTTP, des fichiers, une base de données, Eloquent | une activité |

Avant de changer les étapes d’un workflow qui a des exécutions ouvertes, lisez
[Modifier un workflow pendant que des exécutions sont
ouvertes](../features/versioning.md).

### Pas de générateurs {#no-generators}

Appelez `$context->activity()` directement, sans `yield`. Le SDK met votre
méthode en pause avec une Fiber PHP.

### Durées {#durations}

Les limites de temps et `sleep()` acceptent des secondes, une chaîne comme
`'30 minutes'` ou un `DateInterval`. [Toutes les
unités](https://php.durable-workflow.com/build/workflows-activities/#durations)
se trouvent dans la documentation PHP.

## Laravel et Symfony {#laravel-and-symfony-bridges}

Le même paquet s’intègre aux deux frameworks. Les workflows et les activités y
sont des classes ordinaires, avec l’injection de dépendances et votre propre
configuration, et une commande de console exécute le worker :

- [Laravel](https://php.durable-workflow.com/frameworks/laravel/), avec PHP 8.2 ou
  ultérieur pour Laravel 12 (à partir de 12.77) et PHP 8.3 ou ultérieur pour Laravel 13 (à partir de 13.46)
- [Symfony](https://php.durable-workflow.com/frameworks/symfony/)

## Pour aller plus loin dans la documentation PHP {#more}

| Vous voulez savoir | Page |
| --- | --- |
| Les signaux, les requêtes de lecture et les mises à jour | [Messages](https://php.durable-workflow.com/build/messages/) |
| Les relances, les heartbeats et les erreurs | [Failures and retries](https://php.durable-workflow.com/build/failures-retries/) |
| Tout ce que le client peut faire | [Client setup](https://php.durable-workflow.com/getting-started/client-setup/) |
| Les réglages d’un worker | [Workers](https://php.durable-workflow.com/build/workers/) |
| Comment exécuter du code autour de chaque tâche | [Interceptors](https://php.durable-workflow.com/build/interceptors/) |
| Comment rejouer des exécutions enregistrées avant une mise en production | [Testing](https://php.durable-workflow.com/build/testing/) |
| Les métriques et le traçage | [Metrics](https://php.durable-workflow.com/operate/metrics/), [Tracing](https://php.durable-workflow.com/operate/tracing/) |
| Comment chiffrer les entrées et les résultats | [Payload protection](https://php.durable-workflow.com/build/payload-protection/) |
| Comment exécuter des workers en production | [Deployment](https://php.durable-workflow.com/operate/deployment/) |

Ce qui fonctionne de la même façon dans tous les langages, comme les signaux,
les minuteurs et les workflows enfants, se trouve sous [Créer des
workflows](../defining-workflows/workflows.md), avec des exemples en PHP.

## Essayer l’application d’exemple {#try-the-sample-app}

[`php-laravel`](https://github.com/durable-workflow/sample-app/tree/main/apps/php-laravel)
est une application Laravel. Dans un clone de la Sample App :

```bash
scripts/dev php-laravel
```
