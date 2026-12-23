---
sidebar_position: 9
title: SDK PHP
description: Instale o SDK PHP, execute e teste um worker e veja o que muda em relação às outras linguagens.
tags:
  - php
  - sdk
  - workers
  - polyglot
keywords:
  - sample-app
  - SDK PHP Durable Workflow
  - worker PHP remoto
  - cliente PHP do servidor independente
---

# SDK PHP {#php-sdk}

Se você está começando, siga antes [Primeiros
passos](/docs/quickstart/#choose-one-language) e [Seu segundo
workflow](/docs/second-workflow/), ambos em PHP. Esta página traz um worker
completo para um serviço real e o que é diferente em PHP. A [documentação do
PHP](https://php.durable-workflow.com/) tem o guia completo e todas as classes.

Você usa Laravel ou Symfony? Comece por [Laravel e
Symfony](#laravel-and-symfony-bridges). Você vem do pacote
`durable-workflow/workflow`? Veja [Migrar do pacote
Laravel](/docs/laravel-adoption/).

## Instale {#install}

```bash
composer require %%artifact.publishedPhpSdkComposerPackage%%
```

O SDK precisa do PHP 8.1 ou mais recente. Instale a extensão `pcntl` para os
seus workers, para que eles possam terminar a tarefa quando você os encerrar.

## Conecte e execute um worker {#worker}

Coloque o workflow e a atividade dele em um só arquivo:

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

O worker é um script que roda continuamente. O SDK não lê variáveis de ambiente
por conta própria. Leia-as no seu programa, com os [nomes que todos os SDKs
usam](./sdk-environment.md):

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

Este script inicia um pedido e espera o resultado dele:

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

Execute `php worker.php` em um terminal e `php start.php` em outro.

- **Nomes:** o que conta é `orders.process` e `orders.ship`. Você pode renomear
  as classes e os métodos PHP, e um worker em outra linguagem pode usar os
  mesmos nomes.
- **Parada:** ao receber SIGTERM ou Ctrl+C, o worker primeiro termina a tarefa
  atual. Dê ao contêiner mais tempo do que sua atividade mais longa precisa.
  Veja [Graceful
  shutdown](https://php.durable-workflow.com/operate/graceful-shutdown/).

## Teste {#testing}

Este teste não precisa de um Server. Ele verifica qual etapa o workflow segue
primeiro e o que a atividade devolve:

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

Execute-o:

```bash
composer require --dev phpunit/phpunit
vendor/bin/phpunit ProcessOrderTest.php
```

## O que é diferente em PHP {#differences}

### Uma tarefa por vez {#one-task-at-a-time}

Um worker PHP faz uma tarefa por vez. Enquanto ele executa uma atividade longa,
nenhum outro workflow da fila de tarefas dele avança, a menos que haja um
segundo worker. Rode vários com seu gerenciador de processos ou iniciando
`php worker.php` mais de uma vez. O Server distribui as tarefas entre eles.

### Código que aceita replay {#replay-safe-code}

Depois de um reinício, o worker executa seu workflow de novo desde o começo, com
os resultados registrados. Ele então precisa seguir as mesmas etapas na mesma
ordem. Em um workflow, escreva:

| Em vez de | Isto |
| --- | --- |
| `time()`, `new DateTimeImmutable()`, `now()` | `$context->replayNow()` |
| `random_int()`, `Str::uuid()` | `$context->sideEffect(fn () => …)` |
| `sleep()` | `$context->sleep('30 minutes')` |
| `Http::pool()`, `Concurrency::run()` | `$context->parallel([…])` |
| HTTP, arquivos, um banco de dados, Eloquent | uma atividade |

Antes de mudar as etapas de um workflow que tem execuções abertas, leia [Alterar
um workflow com execuções abertas](../features/versioning.md).

### Sem geradores {#no-generators}

Chame `$context->activity()` diretamente, sem `yield`. O SDK pausa seu método
com uma Fiber do PHP.

### Durações {#durations}

Os limites de tempo e `sleep()` aceitam segundos, uma string como `'30 minutes'`
ou um `DateInterval`. [Todas as
unidades](https://php.durable-workflow.com/build/workflows-activities/#durations)
estão na documentação do PHP.

## Laravel e Symfony {#laravel-and-symfony-bridges}

O mesmo pacote se integra aos dois frameworks. Neles, os workflows e as
atividades são classes comuns, com injeção de dependências e a sua própria
configuração, e um comando de console executa o worker:

- [Laravel](https://php.durable-workflow.com/frameworks/laravel/), com PHP 8.2 ou
  mais recente para o Laravel 12 (a partir do 12.77) e PHP 8.3 ou mais recente para o Laravel 13 (a partir do 13.46)
- [Symfony](https://php.durable-workflow.com/frameworks/symfony/)

## Mais na documentação do PHP {#more}

| Você quer saber | Página |
| --- | --- |
| Sinais, consultas e atualizações | [Messages](https://php.durable-workflow.com/build/messages/) |
| Retentativas, heartbeats e erros | [Failures and retries](https://php.durable-workflow.com/build/failures-retries/) |
| Tudo o que o cliente pode fazer | [Client setup](https://php.durable-workflow.com/getting-started/client-setup/) |
| As configurações de um worker | [Workers](https://php.durable-workflow.com/build/workers/) |
| Como executar código em torno de cada tarefa | [Interceptors](https://php.durable-workflow.com/build/interceptors/) |
| Como fazer o replay de execuções registradas antes de lançar uma versão | [Testing](https://php.durable-workflow.com/build/testing/) |
| Métricas e rastreamento | [Metrics](https://php.durable-workflow.com/operate/metrics/), [Tracing](https://php.durable-workflow.com/operate/tracing/) |
| Como criptografar entradas e resultados | [Payload protection](https://php.durable-workflow.com/build/payload-protection/) |
| Como executar workers em produção | [Deployment](https://php.durable-workflow.com/operate/deployment/) |

O que funciona do mesmo jeito em todas as linguagens, como sinais,
temporizadores e workflows filhos, está em [Criar
workflows](../defining-workflows/workflows.md), com exemplos em PHP.

## Experimentar a Sample App {#try-the-sample-app}

[`php-laravel`](https://github.com/durable-workflow/sample-app/tree/main/apps/php-laravel)
é uma aplicação Laravel. Em um clone da Sample App:

```bash
scripts/dev php-laravel
```
