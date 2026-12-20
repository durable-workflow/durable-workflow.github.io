---
sidebar_position: 4
title: Перенесення застосунку Laravel у сервісний режим
description: Перенесення застосунку Laravel із Workflow v1 або вбудованої бібліотеки 2.0 у сервісний режим за допомогою мосту Laravel у PHP SDK і самостійно розгорнутого Server, включно із завершенням поточних запусків, перемиканням і відкатом.
tags:
  - laravel
  - migration
  - service-mode
keywords:
  - міграція Laravel Durable Workflow
  - сервісний режим Laravel
  - перехід із v1 у сервісний режим
  - перехід із вбудованого у сервісний режим
  - міст Laravel у durable-workflow/sdk
---

# Перенесення застосунку Laravel у сервісний режим {#move-a-laravel-app-to-service-mode}

Застосунки Laravel запускають Durable Workflow у сервісному режимі. Стійким
станом, timer і доставкою завдань володіє самостійно розгорнутий Server.
Ваш застосунок Laravel зберігає впровадження залежностей, конфігурацію,
Artisan, логування, події та тестові fake, а для запуску workflow і worker
використовує міст Laravel у PHP SDK.

Вбудована бібліотека Laravel (`durable-workflow/workflow`) виконувала рушій
усередині застосунку. Її заморожено: вона отримує виправлення безпеки, але не
нові функції, і для наявних користувачів нічого не видаляється. Ця сторінка
описує перенесення наявного застосунку з цієї бібліотеки, Workflow v1 або
вбудованої лінійки 2.0, у сервісний режим. Починаєте новий проєкт? Скористайтеся
[швидким стартом](/docs/quickstart/) і [посібником PHP SDK](/docs/polyglot/php/).

## Визначте відправну точку {#starting-point}

| Відправна точка | Як її розпізнати | Поточні запуски | Подробиці |
| --- | --- | --- | --- |
| Workflow v1 | `durable-workflow/workflow` 1.x. Workflow розширюють `Workflow\Workflow` і використовують `yield` у генераторі `execute()`. | Завершуються на v1. Історію v1 не можна імпортувати в Server. | [З Workflow v1](#from-v1) |
| Вбудований 2.0 | `durable-workflow/workflow` 2.x. Workflow розширюють `Workflow\V2\Workflow` і реалізують `handle()`. | Завершуються на місці, або придатні запуски імпортуються в Server. | [З вбудованого 2.0](#from-embedded-v2) |

Обидва шляхи ведуть до одного результату й мають спільні кроки, описані нижче.
Відрізняються лише зміни в коді та поводження з поточними запусками.

## Що змінюється {#what-changes}

| Аспект | До: v1 або вбудований 2.0 | Після: сервісний режим |
| --- | --- | --- |
| Власник runtime | Рушій, історію, timer і replay виконує застосунок Laravel. | Ваша команда обслуговує самостійно розгорнутий Server. Laravel запускає клієнти та worker, а не runtime. |
| Пакет Composer | `durable-workflow/workflow` | `durable-workflow/sdk`. Він не залежить від `durable-workflow/workflow`. |
| Процеси | Web- і CLI-процеси, а також worker черг Laravel або Horizon. | Web- і CLI-процеси, `php artisan durable-workflow:worker` і Server. |
| Стан і черги | Рядки workflow у базі даних застосунку; завдання workflow, activity і timer у чергах Laravel. | Історія та стан завдань у сховищі Server. `DURABLE_WORKFLOW_TASK_QUEUE` називає task queue Server, а не підключення черги Laravel. Вашій базі даних не потрібні таблиці workflow. |
| Ідентичність workflow та activity | Імена PHP-класів (v1) або aliases у `workflows.v2.types` (вбудований 2.0). | Рядкові ключі типів, як-от `#[Workflow('orders.fulfill')]`, які можуть обслуговувати worker будь-якою мовою. |
| Операторський UI | Пакет Composer Waterline усередині застосунку. | [Waterline, вбудований у Server](/docs/monitoring/#built-in-waterline) починаючи з 3.52.1, вимкнений, доки ви його не ввімкнете. |

## Вимоги {#requirements}

Міст Laravel у PHP SDK 3.51.0 і новіших потребує Laravel 12.77.0 або новішого
в лінійці 12.x із PHP 8.2 або новішим, або Laravel 13.46.0 або новішого в
лінійці 13.x із PHP 8.3 або новішим. Див. [вимоги PHP SDK](/docs/polyglot/php/#requirements)
та [опубліковану підтримку Laravel](/docs/compatibility/#laravel-support). Старому
застосунку v1 може спершу знадобитися оновлення фреймворку. Збережіть його
runtime v1 і незавершені запуски під час цього оновлення.

## 1. Запустіть Server {#start-a-server}

Для розробки запустіть [локальний Server зі швидкого старту](/docs/quickstart/#2-start-the-local-server).
Для спільних середовищ розгорніть [власний Server](/docs/polyglot/server/)
з обліковими даними ролей, TLS і резервними копіями та створіть namespace,
який використовуватиме застосунок, наприклад командою `dw namespace:create production`.
Запустіть Server поруч із наявним застосунком: у самому застосунку поки що
нічого не змінюється.

## 2. Встановіть PHP SDK і міст Laravel {#install-the-sdk}

Встановіть SDK у той самий застосунок. Він використовує namespace
`DurableWorkflow\`, тож встановлюється поруч із `durable-workflow/workflow`,
і під час переходу кожен runtime може обслуговувати власні запуски:

<!-- docs-example id="laravel.adoption.service.install" -->
```bash
composer require %%artifact.publishedPhpSdkComposerPackage%%
```

Підтримувані версії Laravel автоматично знаходять provider. На непідтримуваній
або невідомій версії Laravel чи PHP provider відмовляє ще до реєстрації будь-якої
конфігурації, клієнтів чи worker. Опублікуйте конфігурацію пакета командою
`php artisan vendor:publish --tag=durable-workflow-config`, а потім перелічіть
класи обробників з атрибутами:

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

Міст читає [змінні середовища, спільні для всіх SDK](/docs/polyglot/sdk-environment/):

| Змінна | Значення |
| --- | --- |
| `DURABLE_WORKFLOW_SERVER_URL` | Базова URL-адреса Server, наприклад `https://workflow.example.com`. |
| `DURABLE_WORKFLOW_NAMESPACE` | Створений вами namespace. |
| `DURABLE_WORKFLOW_TASK_QUEUE` | Типова task queue для worker і нових запусків. |
| `DURABLE_WORKFLOW_CLIENT_TOKEN` | Облікові дані для web-, CLI- і queue-процесів, які запускають і переглядають workflow. |
| `DURABLE_WORKFLOW_WORKER_TOKEN` | Облікові дані для процесів `durable-workflow:worker`. |
| `DURABLE_WORKFLOW_AUTH_TOKEN` | Одні облікові дані для обох ролей, якщо їх навмисно дозволено для обох. |

Для локального Server достатньо `DURABLE_WORKFLOW_SERVER_URL=http://localhost:8080`
і `DURABLE_WORKFLOW_AUTH_TOKEN=dev-token`. Застосунок, у якому
`config/durable-workflow.php` опубліковано попереднім випуском SDK, і далі
читає назви, з якими його було опубліковано; опублікуйте його повторно.

## 3. Перенесіть код workflow та activity {#port-the-code}

Пишіть класи сервісного режиму поруч зі старими, наприклад у новому namespace
`App\Durable`. Зберігайте старі класи, доки не завершиться кожен запуск,
розпочатий на старому runtime, бо ці запуски досі їх відтворюють через replay.

| До | Після: PHP SDK |
| --- | --- |
| Клас workflow розширює `Workflow\Workflow` (v1) або `Workflow\V2\Workflow` (вбудований 2.0). | Звичайний клас із методом `#[Workflow('type.key')]`, який отримує `WorkflowContext`. |
| `yield activity(ReserveInventoryActivity::class, $id)` (v1) або `activity(...)` (вбудований 2.0). | `$context->activity('orders.reserve', [$id])` з адресацією за ключем типу. |
| Activity розширює `Activity` і має `execute()` (v1) або `handle()` (вбудований 2.0). | Звичайний клас із методом `#[Activity('type.key')]`, який отримує `ActivityContext`. Його створює Laravel, тож залежності передаються через конструктор. |
| `WorkflowStub::make(...)->start(...)` | Впровадьте `LaravelWorkflowClientInterface` і викличте `start()`. |
| `$connection`, `$queue` або `WorkflowOptions` вибирають чергу Laravel. | Налаштування `task_queue` або `DURABLE_WORKFLOW_TASK_QUEUE` вибирає task queue Server. |
| Рядки `'30 minutes'` у `timer()` і `await()`. | Ті самі рядки, а також `DateInterval` і `CarbonInterval`, починаючи з PHP SDK 3.9.0. Переписуйте рядки ISO 8601 як `new DateInterval(...)`. Див. [тривалості](/docs/polyglot/php/#durations). |
| `WorkflowStub::fake()` | `DurableWorkflow::fake()` для коду застосунку та worker test harness SDK для обробників. |

Обирайте ключі типів свідомо. Для v1 визначте сталий рядок для кожного класу
workflow та activity. Для вбудованого 2.0 використайте aliases із
`workflows.v2.types`, щоб ключі типів не змінилися. Signal, query, update,
дочірні workflow, побічні ефекти та saga описано в
[посібнику PHP SDK](/docs/polyglot/php/).

Приклад нижче резервує inventory для `orders.fulfill`. Резервування inventory
та будь-який споживач бізнес-подій мають бути ідемпотентними, бо activity може
виконатися більше одного разу після retry або втраченого підтвердження
завершення. Розгорніть код, з якого ви починаєте, щоб порівняти його з
версією для сервісного режиму.

<details>
<summary>До: код Workflow v1</summary>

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
<summary>До: код вбудованого 2.0</summary>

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

Workflow та activity сервісного режиму використовують рядкові ключі типів.
Laravel створює обидва класи, тож їхні залежності передаються через звичайні
конструктори. Усе, що читає workflow під час replay, має бути детермінованим
і визначеним конфігурацією; база даних, мережа, годинник та інші побічні
ефекти належать activity:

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

Код застосунку отримує Laravel-native інтерфейс SDK через впровадження
залежностей замість доступу через facade або побудови транспортного клієнта.
Клас з атрибутом визначає тип workflow, а опублікована конфігурація —
типову task queue:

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

Fake facade, що постачається з пакетом, замінює той самий впроваджений
інтерфейс, який використовує код застосунку:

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

Для тестування команд обробників workflow та activity використовуйте worker
test harness SDK; fake клієнта не виконує код віддаленого worker.

## 4. Запустіть worker сервісного режиму {#run-workers}

Після публікації конфігурації кешуйте лише несекретні налаштування. Запускайте
worker лише з обліковими даними ролі worker:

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

Без перевизначення `--queue` Artisan worker опитує налаштовану task queue
`orders`. Перед звичайним polling діагностика registered-and-polling
називає runtime, namespace, чергу, типи workflow та activity з атрибутами
та роль облікових даних worker. Перевірте, що в переліку є кожен тип,
потрібний застосунку.

Worker записує діагностику життєвого циклу, retry, помилок обробників
і зупинки через PSR logger Laravel та надсилає
`DurableWorkflow\Bridge\Event\WorkerDiagnosticEvent` через події Laravel.

Залиште старі worker черг Laravel працювати поруч: вони й далі володіють
кожним запуском, розпочатим на старому runtime.

## 5. Завершення поточних запусків, перемикання та відкат {#drain-cut-over-roll-back}

Зміна вимоги Composer не переміщує активний workflow, його історію,
відкладений timer, retry activity чи готове або зарезервоване завдання черги.
Протягом усього переходу розглядайте старий runtime і Server як окремі стійкі
системи.

### 1. Визначте точку відновлення {#1-establish-the-recovery-cut}

Перед зміною трафіку:

- Зберіть дані про підключення бази даних v1 або вбудованого режиму, кожну
  налаштовану чергу workflow та activity, обліковий запис/регіон/префікс
  бекенда черг, блокування кешу та посилання в менеджері секретів на
  початковий `APP_KEY`.
- Заблокуйте нові запуски та вхідні повідомлення на час, достатній для
  приведення джерела до спокійного стану. Зупиніть кожен worker після межі
  поточного завдання; сам `queue:restart` не забезпечує спокійного стану,
  якщо supervisor негайно замінює процес.
- Або завершіть усі запуски джерела, або створіть узгоджену на рівні
  застосунку точку відновлення, що містить SQL і кожне готове, відкладене та
  зарезервоване завдання черги. Резервна копія лише бази даних не відтворює
  timer, retry чи activity, що зберігаються в чергах.
- Запишіть, який runtime володіє кожним нетермінальним workflow ID. Signal,
  query, update, скасування, припинення, відновлення та читання результатів
  мають і далі відповідати цьому запису про власника.

### 2. Застосуйте правило для своєї відправної точки {#2-apply-the-rule-for-your-starting-point}

#### З Workflow v1 {#from-v1}

- **Поточні запуски** завершуються на v1. Зберігайте пакет v1, його таблиці,
  споживачів черг Laravel і стан черг, а також початковий `APP_KEY`, доки
  кожен запуск v1 не стане термінальним. Server не може імпортувати історію v1,
  а worker не на PHP не можуть відтворити її через replay.
- **Нові запуски** стартують через клієнт PHP SDK після успішного canary.
- **Відкат**: спрямуйте нові запуски назад до стартера v1, адже runtime v1
  лишається цілим. Запуски, які вже розпочалися на Server, залишаються там;
  дайте їхнім worker завершити їх або скасуйте їх. Не відновлюйте SQL поверх
  новішого стану черг.

#### З вбудованого 2.0 {#from-embedded-v2}

- **Поточні запуски** завершуються на місці у вбудованому runtime або
  переходять на Server через підтримувані експорт, dry run та атомарний імпорт
  придатного запуску в спокійному стані. Дотримуйтеся розділу
  [імпорт придатних вбудованих запусків](/docs/polyglot/embedded-to-server/#phase-e-import-eligible-embedded-v2-runs).
  Імпорт відхиляє історію з redaction, leased tasks, активні спроби activity
  та інші небезпечні snapshots. Сам експорт історії є лише даними для аудиту;
  стан, яким володіє Server, створює тільки перевірений імпорт.
- **Нові запуски** стартують через клієнт PHP SDK після успішних перевірок
  discovery Server, namespace, реєстрації worker і task queue.
- **Відкат**: спрямуйте нові запуски назад до вбудованого стартера. Невдалий
  імпорт не записує часткового запуску. Після зафіксованого імпорту запуском
  володіє Server; не відновлюйте вбудовану копію.

### 3. Перевірте сервісний режим перед зміною трафіку {#3-prove-service-mode-before-switching-traffic}

1. Налаштуйте один namespace, task queue та сталий набір типів workflow/activity.
2. Запустіть Server і його SDK worker поруч зі старим runtime.
3. Перевірте discovery Server, облікові дані ролей, реєстрацію worker,
   оголошені ключі типів, видимість task queue та діагностику Laravel.
4. Надішліть shadow/canary-замовлення з унікальним ідентифікатором і дочекайтеся
   термінального результату в операторському інтерфейсі цільового середовища.
5. Переводьте нові запуски по одному сімейству workflow. Не допускайте запуску
   того самого бізнес-ключа в обох runtime.
6. Зберігайте worker джерела, стан черг, облікові дані, логи/події та старий
   операторський інтерфейс, доки кожен запуск, яким володіє джерело, не стане
   термінальним або не пройде підтримуваний імпорт у власний Server.

### 4. Виведіть старий runtime з експлуатації {#4-retire-the-old-runtime}

Коли кожен запуск, яким володіє старий runtime, стане термінальним або буде
імпортований, зупиніть його worker черг, а потім видаліть `durable-workflow/workflow`,
старі класи workflow та activity і пакет Composer Waterline. Перед видаленням
старих таблиць workflow зберігайте їхню резервну копію стільки, скільки вимагає
ваша політика аудиту. Виведення з експлуатації пакета, черги, таблиці, секрету
чи розгортання Waterline є останнім кроком, а не механізмом перемикання.

## Worker іншими мовами {#other-languages}

Коли сімейство workflow працює на Server, worker на Go, Python, Rust або TypeScript можуть
обслуговувати ті самі namespace, task queue і ключі типів, що й ваші worker
Laravel. Зберігайте вхідні дані та результати activity мовно-нейтральними:
масиви, об’єкти, рядки, числа, булеві значення та null. Застосунки Laravel for Go
і Laravel for Rust мають власні інтеграції: див. [інтеграцію Laravel для Go](/docs/polyglot/go/#laravel-go)
і [Перехід із Laravel workflows (Rust)](/docs/polyglot/rust-coming-from-laravel-workflows/).

## Пов’язані посібники {#related-guides}

- [PHP SDK](/docs/polyglot/php/) і його [обробники мосту Laravel](/docs/polyglot/php/#laravel-bridge-handlers)
- [Власний Server](/docs/polyglot/server/)
- [Змінні середовища SDK](/docs/polyglot/sdk-environment/)
- [Міграція з вбудованого режиму на Server](/docs/polyglot/embedded-to-server/): runbook
  для боку Server, зокрема імпорт придатних вбудованих запусків
- [Перехід між runtime сервісного режиму](/docs/polyglot/runtime-migration/)
- [Документація Workflow v1](https://github.com/durable-workflow/workflow/tree/1.x) для коду, з якого ви
  переходите
