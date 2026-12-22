---
sidebar_position: 9
title: PHP SDK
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

Цей офіційний SDK не залежить від фреймворку:
він надає клієнт площини керування, автентифікацію, транспорт, публічний codec
payload, обробник replay та керований життєвий цикл віддаленого worker,
не потребуючи Laravel.

## Спробуйте Sample App {#try-the-sample-app}

Застосунок [`php-laravel`](https://github.com/durable-workflow/sample-app/tree/main/apps/php-laravel) у Sample App — це
стандартний застосунок Laravel, який виконує свій workflow за допомогою PHP SDK
у сервісному режимі. Клонуйте Sample App або
[відкрийте його в GitHub Codespaces](https://codespaces.new/durable-workflow/sample-app?quickstart=1&ref=main)
і виконайте:

<!-- docs-example id="sdk.php.sample-app-php-laravel" -->
```bash
scripts/dev php-laravel
```

Команда запускає локальні Server і Waterline, а потім застосунок та його worker.
README застосунку перелічує файли, з яких варто почати читання, а
`scripts/dev test php-laravel` запускає на ньому спільний сценарій схвалення замовлення.

Наведені нижче quickstart і довідник API самого пакета залишаються прямим шляхом
для тих, хто додає SDK до наявного проєкту без Sample App.

Покрокові настанови щодо початку роботи, інтеграції з фреймворками, тестування,
розгортання й діагностики наведено на
[порталі PHP-розробника](https://php.durable-workflow.com/). Точні сигнатури
конструкторів, типи результатів та класи винятків дивіться в окремому
[згенерованому довіднику API](https://php.durable-workflow.com/api/).
[Машиночитаний контракт](https://php.durable-workflow.com/quickstart-contract.json)
порталу визначає пакет, форми runtime, облікові дані ролей, вихідні файли,
очікуваний результат і smoke-перевірку опублікованого артефакту як єдиний
перевірений шлях.

Приклади нижче показують той самий SDK із локальними значеннями
для самостійно розгорнутого Server.

Переносите застосунок із вбудованої бібліотеки Laravel
(`durable-workflow/workflow`) або з Workflow v1? Виконайте кроки зі сторінки
[Перенесення застосунку Laravel у сервісний режим](/docs/laravel-adoption/).

## Вимоги {#requirements}

- PHP 8.1 або новіший для SDK, не прив'язаного до фреймворку
- Для мосту Laravel сервісного режиму в PHP SDK 3.51.0 і новіших: PHP 8.2 або
  новіший та Laravel 12.77.0 або новіший у 12.x, або Laravel 13.46.0 чи новіший у 13.x
  з PHP 8.3 або новішим
- Доступний [самостійно розгорнутий Server](/docs/polyglot/server/)

## Встановлення {#install}

Установіть поточний опублікований PHP SDK. Точна вимога нижче генерується
з джерела опублікованих артефактів, яке оновлюється з реєстрів.
Composer записує вибраний пакет у `composer.lock`:

<!-- docs-example id="php.sdk.install" -->
```bash
composer require %%artifact.publishedPhpSdkComposerPackage%%
```

SDK використовує офіційний Composer-пакет `apache/avro` для публічної оболонки
payload. Його production-залежності не включають Laravel, Illuminate,
`durable-workflow/workflow` чи `durable-workflow/server`.

Починаючи з 3.61.0, бінарний декодер Avro застосовує обмеження, спільні для
всіх SDK Durable Workflow. Один payload декодується щонайбільше у 1 048 576
значень, причому кожне значення й кожен ключ map враховується один раз;
інакше його відхиляють з `avro_value_limit_exceeded`. Блок масиву або map, що
оголошує більше елементів, ніж залишилося байтів у payload, відхиляється з
`avro_block_count_exceeds_input` ще до будь-якого виділення пам’яті, а
вкладеність, як і раніше, обмежена 1 024 рівнями. Кожна відмова — це
`CodecException`, повідомлення якого починається з її коду.
`new AvroPayloadCodec(maxValues: ..., maxDepth: ...)`, переданий як
`Client(codec: ...)`, задає обмеження. `maxDepth` може лише зменшити обмеження
вкладеності, наприклад до 64, а нижче обмеження також відхиляє payload, уже
записані в історіях workflow.

## Запуск та огляд workflow {#start-and-inspect-a-workflow}

Quickstart SDK створює чистий Composer-проєкт, визначає workflow та activity
з атрибутами, запускає worker, починає workflow з унікальним ідентифікатором
і чекає результату. Ті самі файли `bootstrap.php`, `worker.php` і
`client.php` установлюються з пакета та виконуються захищеною smoke-перевіркою
опублікованого артефакту. Тому ця сторінка не підтримує ще одну копію коду.

Виберіть лише значення підключення до runtime:

| Runtime | Значення для `Client` | Формування шляху запиту SDK |
| --- | --- | --- |
| Самостійно розгорнутий Server | Адреса origin без шляху, наприклад `http://localhost:8080` | Додає один сегмент `/api`. Користувач не додає `/api` самостійно. |

Точні команди й відкритий вихідний код наведено в
[перевіреному PHP-сценарії](https://php.durable-workflow.com/).
Клієнтські операції читають `DURABLE_WORKFLOW_CLIENT_TOKEN`,
а polling worker читає `DURABLE_WORKFLOW_WORKER_TOKEN`.
Настанова зберігає ці облікові дані в окремих процесах, не виводячи
й не додаючи жодне значення до репозиторію.

`Worker::register()` знаходить обробники `#[Workflow]` та `#[Activity]`
в одному вихідному файлі. Настанова також описує пряму альтернативу
`registerWorkflow()`/`registerActivity()` для коду на основі callable.
Bootstrap звільняє користувача від вибору шляху autoloader, коли ці файли
запускаються в окремому проєкті, checkout SDK, установленому пакеті
або playground/контейнері, де вони лежать поруч із Composer-каталогом `vendor/`.

`WorkflowHandle` стежить за поточним run після переходу continue-as-new.
Коли операцію потрібно обмежити конкретним run, використовуйте його
методи для вибраного run.

## Життєвий цикл, update, розклади та огляд стану {#lifecycle-updates-schedules-and-visibility}

Поточний публічний клієнт підтримує більше, ніж отримання результату вибраного run:

- `WorkflowHandle` надає `describe`, `result`, `signal`, `query`,
  `cancel` та `terminate`, з варіантами для безпечної роботи з конкретним run.
- `Client` надає `listWorkflows` із серверними фільтрами та пагінацією,
  `workflowHistory`, `updateWorkflow`, `cancelWorkflow` та `terminateWorkflow`.
- `requestCancellation()` запитує обмежене в часі cleanup у workers,
  які підтримують кооперативне скасування. Наявні `cancel()` та
  `cancelWorkflow()` закривають run негайно. Контракт написання та відновлення
  описано в [кооперативному скасуванні](/docs/polyglot/cancellation). Код
  workflow скасовує частину себе через
  [область скасування](/docs/polyglot/cancellation#cancellation-scopes).
- Методи schedules охоплюють створення, опис, список, зміну, призупинення,
  відновлення, ручний запуск, backfill і видалення.
- Операційний огляд включає `listNamespaces`, `listWorkers` та
  `listTaskQueues` з відповідними методами опису.

Віддалені workers реєструють обробники workflow, activity, query та update
через `registerWorkflow`, `registerActivity`, `registerQuery`
та `registerUpdate`. Повні параметри й типи результатів наведено
у [згенерованому довіднику PHP SDK API](https://php.durable-workflow.com/api/).

## Валідатори update {#update-validators}

Починаючи з PHP SDK 3.32.0, workflow може відхилити update ще до його прийняття. Додайте `#[UpdateValidator]` до методу класу workflow поруч з його обробником `#[Update]`. Низькорівнева форма — `Worker::registerUpdateValidator($workflowType, $updateName, $callable)`, яку викликають після `registerUpdate()`.

```php
use DurableWorkflow\Attribute\Update;
use DurableWorkflow\Attribute\UpdateValidator;
use DurableWorkflow\Worker\QueryContext;

final class OrderWorkflow
{
    #[Update('approve')]
    public function approve(QueryContext $context, int $amount): int
    {
        return $amount;
    }

    #[UpdateValidator('approve')]
    public function validateApprove(QueryContext $context, int $amount): void
    {
        if ($amount <= 0) {
            throw new \DomainException('The amount must be positive.');
        }
    }
}
```

Валідатор отримує `QueryContext` із зафіксованою історією запуску, а за ним — аргументи update. Worker оголошує валідатор Server і опитує задачі workflow та валідації update разом. Реєстрацію відхилено з `update_validation_tasks_unavailable`, якщо Server не оголошує синхронну валідацію update. Для кожної задачі валідації worker виконує лише валідатор:

- Якщо він завершується звичайно, він схвалює update, і Server його приймає.
- Якщо він кидає виняток або повертає `false`, update відхиляється з `update_validator_rejected`, повідомленням і класом винятку та помилками полів із методу `errors()` винятку. Update ніколи не приймається, і його обробник ніколи не виконується. Server записує відхилення лише як аудиторську подію `UpdateRejected`.
- Спробу запланувати довговічну роботу відхилено з `UpdateValidatorCommandRefused`, що відхиляє update.

На клієнті `updateWorkflow()` кидає `UpdateFailed`. `rejectedByValidator()` визначає відхилення валідатором, а `validationErrors()` повертає його помилки полів. `validationFailed()` повертає true, коли Server не зміг вчасно отримати рішення; нічого не прийнято, тож повторіть запит із тим самим ідентифікатором.

Валідатори ніколи не виконуються під час replay. Кожна валідація бачить лише історію, зафіксовану до її власної задачі, тож дві одночасні валідації можуть обидві пройти перевірку, яку мала б пройти лише одна. Worker із валідаторами не використовує перенесені опитування workflow. Interceptor-и worker обгортають задачі валідації update через `executeUpdateValidation()`; вони бачать рішення валідатора, але не можуть його змінити.

## Логування workflow з урахуванням replay {#workflow-logging}

Worker відтворює workflow з історії в кожній задачі workflow, тож звичайний виклик логування в коді workflow повторюється для кожного завершеного кроку. PHP SDK 3.32.0 і новіші надають `$context->logger()`. Він повертає PSR-3 логер, що пише через логер, переданий у `Worker` (іменований аргумент `logger`), і лише тоді, коли код виконується за межами зафіксованої історії запуску:

```php
use DurableWorkflow\Worker\WorkflowContext;

function approve(WorkflowContext $context, string $orderId): string
{
    $context->logger()->info('Approval started', ['order_id' => $orderId]);
    $decision = $context->activity('review', [$orderId]);
    $context->logger()->info('Review finished', ['decision' => $decision]);

    return $decision;
}
```

Кожен рядок містить `namespace`, `workflow_type`, `workflow_id` і `workflow_run_id`. `$context->replayState()` повертає `WorkflowReplayState::Replaying`, `Executing` або `Unavailable`, а `isReplaying()` — його булеву форму. Використовуйте їх лише для діагностики; ніколи не обирайте команди workflow на їхній основі.

Рядки записуються лише після того, як Worker надішле задачу workflow, що виконала код, і Server її прийме. Замінений replay, спекулятивний replay, який Server відхилив, і відхилене завершення нічого не пишуть. Код, що чекає на незавершеному дескрипторі дочірнього workflow чи операції без запису кроку, логує один раз — у задачі, яка проходить це очікування. Виклик `logger()` усередині замикання side effect нічого не пише.

Якщо worker завершиться між прийняттям Server і записом, ці рядки буде втрачено. Це логер процесу, а не outbox для бізнес-ефектів. Тримайте обробники логів швидкими й неблокувальними: обробник, що чекає на мережу, зупиняє worker і може коштувати йому оренди задачі. Збої логера перехоплюються й ніколи не змінюють команди workflow.

## Контекст повторних спроб і вихідний запуск активності {#activity-retry-context}

Починаючи з Native Server 3.35.0, для нових віддалених активностей без тайм-аутів start-to-close, schedule-to-close або heartbeat типовий строк спроби становить одну годину. Див. [параметр простору імен і правила строків виконання](./activity-options.md#default-remote-activity-deadline). Без політики повторних спроб активність має [одну спробу](./activity-options.md#default-attempts).

PHP SDK **3.6.1 або новіший** надає `$context->retryInfo`, `$context->workflowId` і `$context->runId` в активностях у сервісному режимі. Перевірка `$context->retryInfo->isLastConfiguredAttempt() === true` визначає останню налаштовану спробу політики з обмеженням кількості спроб. `attemptNumber` зберігає початковий отриманий номер спроби.

Знімок розрізняє три стани: `policyProvided === false` означає, що отримане завдання не містило політики; передане кореневе значення `null` означає невідому застарілу політику; об’єкт із явно заданим `max_attempts: null` означає необмежені спроби. Саме лише повернення `null` з `maxAttempts()` не доводить відсутності обмеження. SDK не вигадує ліміт за замовчуванням. Скасування, помилка без повторної спроби, завершення workflow та вичерпані строки можуть припинити виконання до досягнення ліміту.

Ідентифікатори workflow і запуску вказують на початковий запуск, якому належить активність. Відсутні застарілі ідентифікатори залишаються `null`. Локальні активності зберігають відомі батьківські ID, не успадковуючи політику повторних спроб віддаленої активності. Щоб надіслати сигнал відповідному workflow, вимагайте обидва ID, явно вкажіть `runId` і повторно використовуйте стабільний ID запиту бізнес-події між спробами.

Обробляйте сигнали ідемпотентно для відповідної бізнес-події. Самого стабільного ID запиту недостатньо для гарантії одноразового прийняття сигналу.

Дивіться [повні приклади перевірки останньої спроби та сигналу власному запуску](https://php.durable-workflow.com/build/workflows-activities/) у посібнику PHP SDK.

## Логічна ідентичність виконання activity {#activity-identity}

PHP SDK **3.10.0 або новіший** надає nullable властивість лише для читання `ActivityContext::activityExecutionId`, отриману з activity claim. Вона ідентифікує логічну activity між повторними спробами. `workflowId` і `runId` позначають екземпляр і запуск workflow-власника; `activityAttemptId` позначає спробу. Не підставляйте ID завдання, спроби чи сесії замість відсутньої логічної ідентичності.

SDK точно зберігає отриманий непорожній рядок. Пропущені, null, порожні або не-рядкові значення ідентичності дають `null`. Якщо вона недоступна, використовуйте бізнес-ключ застосунку. [Приклад service key від SDK](https://php.durable-workflow.com/build/workflows-activities/#inspect-retry-budget-and-the-owning-workflow) показує цей fallback; [довідник властивості](https://php.durable-workflow.com/api/classes/DurableWorkflow-Worker-ActivityContext.html#property_activityExecutionId) визначає публічний API. Обмежуйте ключі застосунком та ефектом, беріть різні ключі для різних ефектів і звіряйте невизначені результати з цільовою системою. Ідентичність є публічними метаданими, а не повноваженням claim чи гарантією зовнішніх ефектів рівно один раз.

Звичайні й кооперативно контрольовані віддалені callbacks читають фактичне поле claim. Сесійні callbacks надають його лише за наявності в їхньому claim. Inline-local і Server-free callbacks без Server admission мають ідентичність виконання `null`, навіть коли ID батьківського workflow/run відомі. Історичний prepared-local код передає перевірений admission ID; така поведінка коду не встановлює підтримку native prepared-local. Це межі коду/потоку даних, а не встановлені спостереження повторних спроб у кожному режимі.

## Heartbeat activity {#activity-heartbeats}

Для віддалених activities викликайте `ActivityContext::heartbeat($details)` під час обмеженої роботи activity, задовго до налаштованого тайм-ауту heartbeat. Перше вікно починається, коли runtime отримує повноваження на завдання, а не коли PHP отримує його. Затримки запитів, паузи й транспортні повтори витрачають це вікно. Дотримуйтеся [порад щодо періодичності](../features/heartbeats.md#heartbeat-cadence-and-receipts).

Метод повертає `void`. У прямому шляху обробника відповідь про зупинку спричиняє `ActivityCancelled`. Помилки HTTP та транспорту з `Client::heartbeatActivityTask()` надходять як `ServerException`. Worker із кооперативним наглядом може зупинити чи покинути свій callback у разі збою heartbeat або перевірки повноважень, замість повернути звичайну відповідь коду activity. Не припускайте, що код очищення завжди виконається, не приховуйте втрату повноважень і не надсилайте успіх після неї.

### Відновлення після підтвердженого heartbeat {#resume-activity-checkpoint}

Якщо воркер і Server підтримують версію 1 відновлення за heartbeat, heartbeat із даними програми може зберегти контрольну точку логічного виконання активності. На початку повторної спроби використовуйте `$context->lastHeartbeatCheckpoint()`, щоб прочитати сталий знімок і початковий час підтвердження. Підтримувана спроба без збережених даних повертає `null`. Контекст без підтримки повідомляє `ActivityHeartbeatResumeUnavailable`.

Якщо підтвердження heartbeat втрачено, відновіть роботу зі стану, який зберіг Server. Політика повторних спроб і строки залишаються чинними. Використовуйте сталі ключі ідемпотентності та звіряйте підтвердження від постачальника перед повтором зовнішньої операції. Зовнішня операція фіксується окремо. [Повторні спроби активностей та ідемпотентність](../constraints/execution-guarantees.md#activity-execution-is-at-least-once). [Приклад контрольної точки в SDK](https://github.com/durable-workflow/sdk-php/blob/3.33.0/docs/sdk-reference.md#resume-an-activity-from-its-last-acknowledged-heartbeat).

Якщо зовнішня операція вимагає виключного володіння, налаштуйте постачальника відхиляти застарілі токени огородження.

## Запуск віддаленого PHP worker {#run-a-remote-php-worker}

Обробники workflow є звичайними callable, які виконуються послідовно
в керованому Fiber. Викликайте такі операції, як
`WorkflowContext::activity()`, безпосередньо. SDK призупиняє Fiber на durable-рішеннях
і під час replay повертає записані результати, не повторюючи зовнішню activity.
Не оголошуйте workflow як Generator і не повертайте команди `WorkflowContext`
через yield: результати Generator відхиляються. Керований worker реєструє
назви типів workflow та activity, опитує публічний worker-протокол,
надсилає heartbeats, завершує tasks успішно або з помилкою та підтримує
коректне завершення процесу, коли доступний `pcntl`.

### Вибір першого завершення {#first-completion-selection}

Використовуйте `WorkflowContext::select()`, щоб почати двох незалежних
учасників, як-от activity, дочірній workflow, timer, очікування умови або
групу дочірніх workflows, і продовжити з першим переможцем, durable-результат
якого вже зафіксовано. Native Server допускає лише пари, які він перелічує в
`selection_member_pairs`, і відхиляє інші форми; див.
[пари вибору](../features/concurrency.md#selection-pairs).
Повернений `SelectionResult` містить сталі ключі й ідентифікатори учасників
та по одному handle для кожного:

```php
$selected = $ctx->select([
    'resolver' => fn () => $ctx->activity('resolve-request', [$requestId]),
    'deadline' => fn () => $ctx->sleep(2),
]);

if ($selected->key === 'deadline') {
    $selected->handles['resolver']->cancel();
}
```

Вибір не скасовує інших учасників. Викличте `await()` на handle,
щоб отримати його майбутній результат, або `cancel()`, щоб записати явне
скасування. Новий worker або replay завершеної історії використовує записаного
переможця навіть за іншого порядку доставки повторних чи пізніших вхідних
і термінальних подій.
`cancel()` повертає void і не повідомляє термінальний результат.
Лише історія `SelectionOperationCancelled` доводить, що скасування перемогло.
Replay проходить запит cancel без такого запису. Якщо операція завершилася
раніше, `await()` усе одно повертає її результат.

### Тривалості {#durations}

Починаючи з PHP SDK 3.9.0, timers і тайм-аути workflow приймають рядки
тривалості та інтервали. `sleep()`, `deferTimer()`, `timeout`
у `waitCondition()` і `deferCondition()`, параметри тайм-аутів activity,
параметри дочірнього workflow `execution_timeout_seconds` і `run_timeout_seconds`
та параметр сервісної операції `wait_timeout_seconds` приймають int або float
секунд, рядок на кшталт `'30 minutes'` або `DateInterval` чи
`CarbonInterval`:

```php
use Carbon\CarbonInterval;

$verified = $ctx->waitCondition(
    static fn (): bool => $ctx->signals('verify') !== [],
    key: 'email-verified',
    timeout: '30 minutes',
);

$ctx->sleep(CarbonInterval::hours(2));

$receipt = $ctx->activity('payments.capture', [$orderId], [
    'start_to_close_timeout' => '30 seconds',
    'schedule_to_close_timeout' => '10 minutes',
]);
```

Кожне значення один раз перетворюється на цілі секунди з округленням угору, тож
`'30 minutes'`, `1800` і `CarbonInterval::minutes(30)` записують однакову історію.
Рядки перетворюються так само, як `timer()` і `await()` у вбудованій бібліотеці
Laravel, тож під час переходу в сервісний режим тривалості переносяться без змін. SDK відхиляє
рядки ISO 8601 на кшталт `'PT30M'` (натомість передавайте `new DateInterval('PT30M')`),
від'ємні значення, частки місяця чи довшої календарної одиниці, частини з понад 15
цілими цифрами та текст, який не вдається розібрати. Числовий рядок на кшталт `'30'` тлумачиться
так само, як раніше: timers і тайм-аути умов округлюють його вгору до цілих секунд,
а параметри activity і дочірніх workflow передають його без змін. Нульова тривалість
допустима для timers, очікувань умов і `wait_timeout_seconds`; тайм-аути activity і дочірніх
workflow потребують щонайменше однієї секунди. Попередні випуски SDK приймають лише секунди.
PHP SDK 3.9.0 додає `nesbot/carbon` як обов'язкову залежність для розбору тривалостей.
PHP SDK 3.52.0 і новіші потребують Carbon 3.15.2 або новішого (`^3.15.2`) і більше не
підтримують Carbon 2, у якому немає виправлень для
[GHSA-5m4p-gmwq-gpww](https://github.com/advisories/GHSA-5m4p-gmwq-gpww) і
[GHSA-2v85-79j8-g549](https://github.com/advisories/GHSA-2v85-79j8-g549). Якщо інші
залежності вашого застосунку утримують Carbon на 2.x, перейдіть на Carbon 3 до оновлення
SDK. Дуже великі рядки тривалості з частинами в мілісекундах або мікросекундах можуть
перетворюватися в Carbon 3 на іншу кількість цілих секунд, ніж у Carbon 2. Перш ніж worker
із Carbon 3 виконуватимуть replay історій, записаних у Carbon 2, перевірте ці тривалості
або замініть їх цілими секундами.
[Довідник тривалостей PHP SDK](https://php.durable-workflow.com/build/workflows-activities/#durations)
перелічує всі одиниці.

## Безпечний для replay час workflow {#replay-safe-workflow-time}

`WorkflowContext::replayNow()` повертає безпечний для replay бізнес-час UTC як
`DateTimeImmutable`. На звичайному вході це початок run (для наступника redrive — початок початкового run) з `replay_clock`
завдання (Server 3.6.0 і новіші). Після кожного підтримуваного спожитого
стійкого кроку (activity, timer, дочірні workflow, перевірені групи) це
записаний час цього кроку. Очікування умови, позначене для годинника
розв'язання v1, повертає свою записану мить розв'язання, коли його задовольняє
signal (PHP SDK 3.39.0 і новіші, із нативним Server 3.34.0 або Workflow 2.48.0).
Будь-яке інше задоволене очікування умови зберігає попереднє значення, а
очікування умови, що завершилося за тайм-аутом, повертає записаний час свого
timer тайм-ауту (PHP SDK 3.37.0 і новіші). Див.
[Очікування умов](./python.md#condition-wait-clock). Повторні читання між стійкими кроками
повертають те саме значення, а кожен replay повертає ті самі значення. Після `select()` годинник повертає записаний час рішення вибору (PHP SDK 3.36.0 і новіші), навіть коли учасник, що програв, завершується пізніше. Упорядковуйте створені події за зміщенням потоку, послідовністю вихідної скриньки або локальним лічильником workflow, а не за цією часовою позначкою.

Якщо SDK не може довести час, він викидає
`DurableWorkflow\Exception\ReplayClockUnavailable`. Це стосується побічних
ефектів, маркерів версій і локальних activity, які лишаються недоступними, доки
Core не визначить для них збережений час. Читання годинника одразу після
такого кроку не переноситься між runner і змішаними флотами; див.
[Читання годинника після вбудованих кроків не переносне](./python.md#inline-step-clock-reads).
Обробники query та оновлень читають
знімки історії й ніколи не відновлюють тіло workflow. Повний перелік, стан
випуску та примітку щодо оновлення див. у
[семантиці годинника для всіх SDK](./python.md#advancing-replay-clock).

## Очищення за тайм-аутом і бюджет історії {#timeout-cleanup-and-history-budget}

PHP SDK 3.63.0 і новіші задають
[очищення за дедлайном](../features/timeouts.md#timeout-cleanup) під час старту.
`Client::startWorkflow()`, `signalWithStart()` і `prepareSignalWithStart()`
приймають `timeoutCleanupSeconds`, який надсилається лише тоді, коли його задано.
Дочірній workflow приймає параметр `timeout_cleanup_seconds` у секундах або в
будь-якій формі тривалості. SDK відхиляє запас часу поза межами від 1 до 86,400
секунд або не коротший за кожен заданий вами тайм-аут ще до надсилання запиту.
Коли жоден живий worker у черзі не оголошує очищення за тайм-аутом, старт
викидає `DurableWorkflow\Exception\TimeoutCleanupNotSupported`. Це відповідь
Server `422 timeout_cleanup_not_supported`, а черга міститься в `$taskQueue`.
PHP worker оголошує очищення за тайм-аутом, коли працює з
`enableCooperativeCancellation: true`.

```php
$client->startWorkflow('orders.process', $orderId, 'orders',
    executionTimeoutSeconds: 3600,
    timeoutCleanupSeconds: 120,
);
```

`WorkflowContext::historyBudget()` повертає
[бюджет історії](../features/continue-as-new.md#history-budget) Server для
поточного workflow task: `eventCount`, `sizeBytes`, `fanOut`, `pressure`,
`pressureDimensions` і `continueAsNewRecommended`. Перше виконання записує
зчитане значення в історію як side effect, а кожен replay повертає записане
значення. Тому цикл, який продовжується як новий за рекомендацією, на кожному
replay продовжується на тій самій ітерації. Кожен виклик записує одну подію.

## Сумісність входу та відновлення {#entry-compatibility-and-recovery}

**Підтримка в опублікованих випусках.** SDK PHP 2.5.4 запровадив наведений нижче захист входу, а Server 2.9.9 додав маршрутизацію та відновлення. Це мінімальні версії для цих можливостей. Установлюйте поточні стабільні випуски, щоб отримувати виправлення безпеки.

Керований worker перевіряє записаний позиційний вхід handler до входу в його Fiber. Відсутній обов’язковий аргумент або несумісний оголошений PHP-тип спричиняє `DurableWorkflow\Exception\WorkflowEntryArgumentsMismatch` і причину task `workflow_entry_arguments_mismatch`. Необов’язкові значення за замовчуванням застосовуються лише до пропущеного входу, а не замінюють несумісне записане значення. `TypeError`, кинутий після успішного входу, залишається помилкою застосунку.

Worker автоматично оголошує `workflow_entry_arguments_validation`. За відповідної підтримки Server відхилений task блокується для replay, а оригінальний run залишається нетермінальним. Старіший runtime може натомість повторювати невдалий task, тому одного оновлення SDK недостатньо для повного контракту відновлення.

Перевірте оригінал через `Client::describeWorkflow($workflowId, $runId)` і debug endpoint вибраного run. Відновіть сумісний код перед `Client::repairWorkflow($workflowId, $runId)`, а потім переконайтеся, що той самий run продовжується без зміни входу, історії, ідентичності маршрутизації чи дедлайнів. Не перехоплюйте цю помилку всередині тіла workflow та не застосовуйте repair до несумісного коду знову і знову. Див. [процедуру сервісного відновлення](../failures-and-recovery.md#service-entry-recovery) та [маршрутизацію визначень](./worker-compatibility-routing.md#definition-fingerprint-evolution).

## Мости Laravel і Symfony {#laravel-and-symfony-bridges}

Той самий пакет містить офіційні інтеграції
[Laravel service mode](https://github.com/durable-workflow/sdk-php#laravel-service-mode)
та [Symfony service mode](https://github.com/durable-workflow/sdk-php#symfony-service-mode).

Починаючи з PHP SDK 3.51.0, міст Laravel читає
[змінні середовища, спільні для всіх SDK](./sdk-environment.md): URL Server,
облікові дані, namespace і task queue.

Щоб перевести наявний Laravel-застосунок із Workflow v1 або вбудованої
бібліотеки на цей міст, включно з drain і rollback, виконайте кроки зі сторінки
[Перенесення застосунку Laravel у сервісний режим](/docs/laravel-adoption/).

### Реєстрація обробників інтеграції Laravel {#laravel-bridge-handlers}

Laravel worker у service mode обслуговує лише класи, перелічені в `handlers` у
`config/durable-workflow.php`. Він отримує кожен перелічений клас із контейнера й реєструє його
методи `#[Workflow]` і `#[Activity]`. Він не шукає класи з атрибутами в застосунку, тому клас,
якого немає в переліку, ніколи не обслуговується, і worker про це не попереджає. Додавайте
кожен новий клас workflow чи activity до переліку в тій самій зміні:

```php
// config/durable-workflow.php
'handlers' => [
    App\Workflows\OrderWorkflow::class,
    App\Activities\OrderActivities::class,
],
```

Коли `php artisan durable-workflow:worker` зареєструється на Server, він виводить типи
workflows і activities, які обслуговує:

```text
Registered and polling: runtime=localhost:8080 namespace=default queue=php-workers workflows=[orders.process] activities=[orders.charge, orders.refund] credential_role=worker.
```

Перевірте, що кожен тип, потрібний розгортанню, є у `workflows=[...]` або `activities=[...]`,
зокрема activities, які викликають workflows на Rust чи Python. Worker також записує ті самі
значення в лог як `worker.registered_and_polling` з `workflow_types` і `activity_types` у
контексті, тож перевірка розгортання може прочитати їх із логу. Якщо перелік `handlers`
порожній, worker не запускається. [Параметри activity у різних SDK](./activity-options.md)
зіставляють параметри, які workflows на PHP, Python і Rust передають тій самій activity.

## Перехоплювачі worker {#worker-interceptors}

Перехоплювачі worker доступні починаючи з PHP SDK 3.32.0. Передайте
впорядкований список `interceptors` у `Worker::create()` (або конструктор `Worker`),
щоб один раз додати журнал аудиту, мітки метрик, контекст tenant чи трасування
навколо кожного завдання, а не в кожному обробнику. Кожен перехоплювач реалізує
`DurableWorkflow\Worker\Interceptor\WorkerInterceptor`; розширте
`PassthroughWorkerInterceptor`, щоб реалізувати лише потрібні hook. Форма hook
відповідає перехоплювачам [Python](./python.md#worker-interceptors) і
[Rust](./rust.md#worker-interceptors) SDK.

Цей перехоплювач аудиту журналює результат кожного завдання workflow і кожну спробу activity:

```php
use DurableWorkflow\Worker;
use DurableWorkflow\Worker\Interceptor\ActivityInterceptorContext;
use DurableWorkflow\Worker\Interceptor\PassthroughWorkerInterceptor;
use DurableWorkflow\Worker\Interceptor\WorkflowTaskInterceptorContext;
use DurableWorkflow\Worker\Interceptor\WorkflowTaskOutcome;
use Psr\Log\LoggerInterface;

final class AuditInterceptor extends PassthroughWorkerInterceptor
{
    public function __construct(private readonly LoggerInterface $audit)
    {
    }

    public function executeWorkflowTask(WorkflowTaskInterceptorContext $context, callable $next): WorkflowTaskOutcome
    {
        $outcome = $next($context);
        $this->audit->info('workflow task', [
            'workflow_id' => $context->workflowId,
            'workflow_type' => $context->workflowType,
            'attempt' => $context->workflowTaskAttempt,
            'replayed_history' => $context->replaying,
            'commands' => $outcome->commandTypes(),
        ]);

        return $outcome;
    }

    public function executeActivity(ActivityInterceptorContext $context, callable $next): mixed
    {
        $this->audit->info('activity started', [
            'activity_type' => $context->activityType,
            'attempt' => $context->attemptNumber,
            'workflow_id' => $context->workflowId,
        ]);
        try {
            return $next($context);
        } finally {
            $this->audit->info('activity finished', ['activity_type' => $context->activityType]);
        }
    }
}

$worker = Worker::create($client, 'orders', container: $container,
    interceptors: [AuditInterceptor::class]);
```

| Hook | Контекст | Повертає `$next` |
| --- | --- | --- |
| `executeWorkflowTask($context, $next)` | `workerId`, `taskQueue`, `namespace`, `task`, `taskId`, `workflowType`, `workflowId`, `runId`, `workflowTaskAttempt`, `historyLength`, `replaying` (також `replayState()`), `updateId`, `observabilitySupported` | `WorkflowTaskOutcome` з копією команд |
| `executeActivity($context, $next)` | `workerId`, `taskQueue`, `namespace`, `task`, `activityType`, `arguments`, `attemptNumber`, `taskId`, `activityAttemptId`, `workflowId`, `runId`, `local`, `activityContext`, `observabilitySupported` | результат activity |
| `executeQueryTask($context, $next)` | `workerId`, `taskQueue`, `namespace`, `task`, `taskId`, `workflowType`, `queryName`, `workflowId`, `runId`, `arguments`, `queryContext`, `observabilitySupported` | результат query |
| `executeUpdateValidation($context, $next)` | `workerId`, `taskQueue`, `namespace`, `task`, `taskId`, `workflowType`, `updateName`, `workflowId`, `runId`, `arguments`, `queryContext`, `observabilitySupported` | `UpdateValidationOutcome` з `approved`, `reason`, `message`, `failureType`, `validationErrors` |

Перехоплювачі працюють у порядку, в якому ви їх перелічили. Перший перехоплювач є
зовнішньою обгорткою: він виконується першим перед завданням і останнім після нього.
Кожен hook викликає `$next($context)`, щоб продовжити ланцюжок. Коли налаштовано
трасування, вбудовані span worker залишаються зовнішніми, тож перехоплювачі
виконуються всередині активного span завдання.

Перехоплювачі завдань workflow не можуть порушити детермінованість:

- `executeWorkflowTask` обгортає код workflow, який створює команди одного
  завдання workflow, один раз на кожну спробу завдання. `replaying` має значення
  `true`, коли попередні завдання workflow уже записали команди, тож код workflow
  спершу повторно виконав цей зафіксований префікс. Результат містить лише команди,
  які додає це завдання; команди з replay ніколи не надсилаються повторно.
- `replayState()` повідомляє те саме у вигляді `WorkflowReplayState`, який
  використовує `WorkflowContext::replayState()`: `Replaying` або `Executing`.
- Повторна спроба (`workflowTaskAttempt > 1`) може повторити результат, завдання
  якого завершилося помилкою, тому робіть зовнішні записи аудиту ідемпотентними.
- Завдання update (із заданим `updateId`) виконують обробник update над
  зафіксованим станом без повторного виконання тіла workflow; для них `replaying`
  лише повідомляє, що попередні команди існують.
- Worker надсилає рівно ті команди, які створив код workflow. Результат є копією;
  повернення іншого результату чи передавання іншого контексту в `$next` нічого
  не змінює.
- Помилка з коду workflow доходить до worker без змін, навіть якщо перехоплювач
  перехоплює її та повертається звичайним чином.
- Виняток, кинутий перехоплювачем, спричиняє збій завдання workflow. Нічого не
  записується, і Server повторює завдання. Пропуск `$next` або його виклик більше
  одного разу спричиняє збій завдання з `WorkflowTaskInterceptorViolation`.

Перехоплювачі валідації update (`executeUpdateValidation()`) обгортають запуск
валідатора update до того, як Server прийме update. Вони бачать рішення як
`UpdateValidationOutcome` лише для читання і не можуть змінити ні рішення, ні
аргументи update, ні історію, яку читає валідатор: валідатор завжди працює лише
для читання у власному Fiber з копією завдання, що належить worker, а worker
відповідає власним рішенням валідатора. Виняток із перехоплювача, пропуск
`$next` або його виклик більше одного разу
(`UpdateValidationInterceptorViolation`) дає відповідь на завдання з
`update_validation_worker_failed`, тож update не приймається, і викликач може
повторити спробу.

Перехоплювачі activity та query можуть змінювати аргументи через
`$context->withArguments(...)` і змінювати повернене значення, оскільки результати
activity записуються один раз, а query нічого не записують. Винятки activity
проходять крізь кожен перехоплювач, якщо жоден із них їх не обробить. Перехоплювачі
activity обгортають віддалені та локальні activity; `local` розрізняє їх. За
кооперативного скасування callback віддалених, кооперативних локальних і
підготовлених локальних activity та їхні перехоплювачі виконуються в дочірньому
процесі activity, тож зміни пам’яті там не доходять до процесу worker.

### Налаштування контейнера й фреймворку {#worker-interceptor-configuration}

Передавайте екземпляри перехоплювачів або назви класів. Назви класів розв’язуються
з PSR-11 контейнера, переданого worker, так само як обробники з атрибутами. Без
контейнера клас не повинен мати обов’язкових аргументів конструктора.

У сервісному режимі Laravel і Symfony перелічіть класи перехоплювачів у
`worker.interceptors`. Вони розв’язуються з контейнера фреймворку в такому порядку:

```php
// config/durable-workflow.php
'worker' => [
    'interceptors' => [App\Durable\AuditInterceptor::class],
],
```

```yaml
# config/packages/durable_workflow.yaml
durable_workflow:
  worker:
    interceptors:
      - App\Durable\AuditInterceptor
```

[Довідник PHP SDK](https://github.com/durable-workflow/sdk-php/blob/main/docs/sdk-reference.md#worker-interceptors)
містить повний контракт перехоплювачів.

## Результати запитів із бінарними значеннями {#query-binary-results}

PHP SDK 3.18.2 виправляє завершення запитів для коректних результатів Avro із вкладеними байтами `AvroBinaryValue`. `result_envelope` залишається авторитетним поданням. SDK пропускає лише необов’язкову просту проєкцію `result`, коли її неможливо закодувати в JSON; звичайні JSON-сумісні результати зберігають цю проєкцію.

[Перевірки встановленого опублікованого PHP 3.18.2 / нативного Server 3.9.1](https://github.com/durable-workflow/sdk-php/pull/415#issuecomment-6858062312) (PHP 8.3.36, linux/amd64, SQLite) підтверджують фактичний обмін через Worker для вкладених бінарних байтів, звичайного JSON, знакового нуля та `null`, а також завершення workflow і коректне зняття Worker з реєстрації. Це сумісне виправлення запитів; воно не додає можливості та не встановлює повну підтримку ключів запитів чи очищення після тайм-ауту. Див. [посібник PHP із запитів](https://php.durable-workflow.com/build/messages/#register-a-read-only-query).

## Прочитати прийняте оновлення пізніше {#read-an-update-outcome}

Вибраний PHP SDK %%artifact.publishedPhpSdkVersion%% дозволяє читати збережене оновлення за сталим ID без повторного прийняття. `Client::updateOutcome($workflowId, $updateId)` типово використовує `waitFor: 'completed'`: незавершена робота породжує `UpdateStillPending`; завершений результат цілком може бути `null`. `updateOutcomeReceipt()` типово використовує `waitFor: 'accepted'` і повертає квитанцію Server, щоб перевіряти `update_status` та `wait_timed_out` окремо від завершеного результату.

Ці GET-читання потребують можливості `update_outcome_reads` (нативний Server 3.6.0 і новіші). Без неї SDK породжує `LogicException` і не надсилає оновлення повторно. Виняток очікування початкового `updateWorkflow()` зберігає ID запиту викликача. Незавершене GET-читання зберігає `updateId`, але початковий ключ запиту може бути недоступним: тоді `$pending->requestId` дорівнює `''`, тобто невідомий. Продовжуйте читати за цим ID оновлення; ніколи не надсилайте порожній, виведений або внутрішній хешований ключ як початковий ID запиту.

[Опублікований посібник PHP](https://php.durable-workflow.com/build/messages/#apply-a-tracked-update) показує обробник і шлях клієнта. [Перевірки встановленого PHP 3.18.1 / нативного Server 3.9.1](https://github.com/durable-workflow/sdk-php/pull/411#issuecomment-6855609359) підтверджують читання від очікування до завершеного null без другого прийняття оновлення та [обробку розміру завершення](./server-config-reference.md#workflow-task-completion-size). Ці докази не встановлюють повну перевірку ключів у спільному #216 або нативну підтримку очищення після тайм-ауту.

### Помилки вхідних даних і відтворення update {#update-input-and-replay-failures}

Починаючи з PHP SDK 3.44.0, worker, який не може декодувати або прив’язати аргументи отриманого update, до виклику обробника повідомляє `update_argument_decode_failed` із фіксованим текстом. Update завершується помилкою, а запуск триває. Під час відтворення нерозбірливі аргументи зафіксованого update завершують задачу workflow з `payload_type_mismatch` і номером події в історії. Сумісний worker може продовжити той самий запуск. PHP читає зафіксовані update через `updates()` без повторного запуску їхніх обробників.

Без захисту payload Native Server під час надсилання відхиляє аргументи, які не відповідають контракту обробника цього запуску, з кодом `invalid_update_arguments`. Жоден worker не отримує такий update. Із захистом payload аргументи перевіряє worker.

У Native Server 3.35.0 квитанція про помилку update для клієнта містить повідомлення та ідентифікатор помилки. Тип винятку є лише в незахищеній події історії `UpdateCompleted`. Із захистом payload Native записує `ProtectedUpdateFailed` і повертає загальне повідомлення «Protected update execution failed.». У [Server #1508](https://github.com/durable-workflow/server/issues/1508) відстежується збереження фіксованого коду для захищених помилок.

## Оновлення до PHP SDK 3.12–3.14 {#upgrade-to-3-12-through-3-14}

PHP `^8.1`, мінімальні вимоги мосту Laravel, протокол workers `1.20` і площина керування `2` не змінилися порівняно з 3.11. Перед розгортанням перевірте ці зміни поведінки:

- **Updates, що тривають довше за очікування.** Починаючи з 3.13, коли очікування `waitFor: 'completed'` завершується раніше за update, `Client::updateWorkflow()` і `WorkflowHandle::update()` викидають `UpdateStillPending`. Попередні версії повертали квитанцію Server так, ніби це результат update. Щоб чекати далі, викличте update ще раз із `$pending->requestId`. Це не застосовує update двічі.
- **Застаріла реєстрація worker.** Починаючи з 3.13, `Worker::run()` реєструється знову після `stale_worker_registration` замість зупинки. Завдання, які тримав відсічений worker, відкидаються без завершення. Завдання workflow Server пропонує знову, а активності дає ще одну спробу, якщо це дозволяє її [політика повторних спроб](./activity-options.md#default-attempts). Кожне відновлення записує в журнал `worker.reregistered` і збільшує `durable_workflow_worker_reregistrations`. Передайте `stopOnStaleRegistration: true`, щоб зберегти стару поведінку.
- **Backoff локальних активностей.** Починаючи з 3.13, локальна активність, у якої спроб більше, ніж записів у `backoff_seconds`, повторює останню затримку замість негайної повторної спроби, як активності, заплановані Server.
- **Очікування умов у групах на нативному Server.** Нативний Server поки що не приймає очікування умови або сигналу всередині `all()` чи `parallel()`. Починаючи з 3.13.1, worker завершує це завдання workflow помилкою `grouped_condition_wait_unsupported` і продовжує роботу замість виходу. Очікуйте умову поза групою.

Нове в цих випусках:

- **Sticky-суфікси історії (3.14).** Workers оголошують `sticky_history_suffix`. На Server 3.5.0 або новішому worker, який уже має історію запуску, отримує лише події після закешованої послідовності. Суфікс, що не продовжує закешовану історію точно, відкидається, і завантажується повна історія. Старіші Server і далі надсилають повну історію.
- **Походження розкладу (3.13).** `WorkflowContext::scheduleOrigin()` повертає id розкладу, час спрацювання та номер запуску розкладу, який стартував цей запуск, або `null` для звичайного старту. Під час replay значення те саме. Починаючи з Server 3.5.0, запуск, продовжений через continue-as-new, зберігає походження розкладу.
- **Продовження активностей (3.12).** Передайте `enableActivityContinuation: true` у конструктор `Worker`, щоб надсилати наступні команди workflow разом з успішним результатом активності, коли Server оголошує `activity_workflow_continuation` (нативний Server 3.4.0 або новіший). Типове значення — `false`. Наразі його ввімкнення знижує пропускну здатність: у нашому бенчмарку під навантаженням workflows виконувалися на 24–49% повільніше з увімкненим параметром і використовували вдвічі більше транзакцій бази даних ([вимірювання](https://github.com/durable-workflow/server/issues/1078)). Якщо вмикаєте, використовуйте 3.12.1 або новішу версію, а перед пониженням Server чи додаванням старіших вузлів Server спорожніть або вимкніть такі workers. Починаючи з PHP SDK 3.38.0, якщо параметр не вказано, використовується версія 2 продовжень активностей, коли Server її узгоджує, а інакше зберігається звичайне завершення. Передайте `false`, щоб вимкнути їх ([посібник із workers](https://github.com/durable-workflow/sdk-php/blob/main/docs/portal/build/workers.md#activity-continuations)).

Повний перелік див. у [журналі змін 3.14.0](https://github.com/durable-workflow/sdk-php/blob/3.14.0/CHANGELOG.md).

## Оновлення до PHP SDK 3.10 і 3.11 {#upgrade-to-3-10-and-3-11}

Перед розгортанням прочитайте [посібник з оновлення PHP SDK](https://github.com/durable-workflow/sdk-php/blob/3.11.0/docs/portal/operate/upgrading.md).
Оновлюйте разом усі workers, які можуть отримувати роботу з task queue,
включно з резервними пулами та пулами автомасштабування.

- **Міст Laravel.** Починаючи з 3.10, міст Laravel сервісного режиму дотримується
  Workflow 2.21: PHP `^8.2` і Laravel із виправленнями `^12.69.0|^13.30.0`.
  Laravel 10 і 11 більше не підтримуються. Provider відмовляє на непідтримуваних
  або невідомих версіях фреймворку та PHP ще до будь-якої реєстрації. Базовий SDK
  зберігає підтримку PHP `^8.1` і Symfony 6.4/7/8.
- **Відбитки умов.** Починаючи з 3.10, нові очікування умов записують відбитки
  предикатів v2 (`dwphp2:sha256:`). Старіші workers їх відхиляють, тож відкат
  workers нижче 3.10 після появи очікувань v2 може зламати replay. Зупиніть або
  завершіть роботу старіших workers до запуску замін, розгортайте PHP-код
  атомарно й перезапускайте кожен довготривалий worker, включно з workers, що
  використовують OPcache. Workers, які відтворюють очікування v2, потребують
  PHP tokenizer. Наявні очікування v1 і далі вимагають точного збігу рядка
  вихідного коду.
- **Статичні облікові дані.** Починаючи з 3.10, статичні облікові дані
  перевіряються в тому вигляді, у якому їх передано. Некоректний UTF-8, пробільні
  символи Unicode на будь-якому краю та вбудовані керівні символи тепер
  спричиняють помилку, а не обрізаються чи ігноруються. Перед оновленням
  перевірте спільні значення, значення клієнта, worker і ті, що фреймворк
  передає між процесами.
- **Дедлайни екземпляра очікування.** У 3.11 нове очікування умови верхнього
  рівня зберігає свій перший дедлайн після хибних пробуджень, якщо Server
  оголошує `condition_wait_occurrence_deadline` (нативний Server 3.3.0 або
  новіший). Без цієї можливості workers надсилають ті самі команди, що й раніше.
  Згруповані очікування умов поки що не вмикають цю поведінку. Зі старішим
  Server спочатку оновіть до 3.11 усі workers черги, а потім Server. На Server,
  який уже оголошує цю можливість, завершіть або зупиніть усі старіші workers,
  перш ніж будь-який worker 3.11 почне обробляти чергу. Щойно з'явиться
  прив'язане очікування, не відкочуйте workers цієї черги нижче 3.11.

PHP SDK 3.10 також додає `WorkflowContext::startChildWorkflow()`, який повертає
`ChildWorkflowHandle` після фіксації старту дочірнього workflow і потребує
runtime, що оголошує `child_workflow_start_turn`. Інші доповнення:
`ActivityContext::activityExecutionId`, необов'язкові типізовані оголошення для
`upsertSearchAttributes()`, ліниві ітератори списку workflow та історії, а також
опція Worker `enableCompletionPipelining`, яка за замовчуванням має значення `false`.
Опитування, передані разом із завершенням, використовуються лише тоді, коли
runtime їх оголошує. Повний перелік наведено в
[журналі змін 3.11.0](https://github.com/durable-workflow/sdk-php/blob/3.11.0/CHANGELOG.md).

## Межі протоколу та випусків {#protocol-and-release-boundary}

SDK оголошує підтримуваний діапазон Server, версію worker-протоколу,
версію площини керування й codecs payload у Composer metadata.
Server також публікує прийняті протоколи та codecs через
`GET /api/cluster/info`. Під час розгортання перевіряйте discovery runtime,
а не виводьте сумісність із patch-версії Server.

PHP SDK має незалежну від Laravel-пакета версію. Зберігайте точну опубліковану
версію у виконуваних прикладах і читайте примітки до випуску під час оновлення
SDK. Сумісність визначає оголошений контракт SDK, а не збіг номерів версій пакетів.

## Пов'язані довідники {#related-references}

- [Окремий Server](/docs/polyglot/server/)
- [Режими розгортання](/docs/polyglot/deployment-modes/)
- [Worker-протокол](/docs/polyglot/worker-protocol/)
- [Каталог можливостей](/docs/capabilities/)
- [Портал PHP-розробника](https://php.durable-workflow.com/)
- [Довідник PHP API](https://php.durable-workflow.com/api/)
- [Виконуваний PHP quickstart-контракт](https://php.durable-workflow.com/quickstart-contract.json)
- [Вихідний код PHP SDK](https://github.com/durable-workflow/sdk-php)

## Відкриті запуски на гілці версії {#workflow-version-usage}

PHP SDK 3.19.0 і новіші версії надають `Client::workflowVersionUsage($workflowType, $changeId, $minVersion, $state, $limit, $cursor)`. Метод повертає типізовану сторінку відкритих запусків: лічильники запусків legacy, current і unknown, стан кожного запуску, записану версію та причину unknown, а також непрозорий `nextCursor`. Він потребує Server, який оголошує `capabilities.workflow_version_usage` (Server 3.12.0 або новіша версія). Старіші Server викидають `ServerCapabilityUnavailable` ще до надсилання будь-якого запиту використання. Використовуйте його для [перевірки використання версій](/docs/features/versioning/#check-version-usage) перед виведенням гілки версії з ужитку.

## Сторінки списку workflow та історії {#workflow-list-and-history-pages}

Ці опубліковані виклики повертають **одну сторінку**, а не автоматично повний результат: `Client::listWorkflows(...)` / `Client::workflowHistory(...)`. Продовжуйте з повернутим непрозорим token, зберігаючи namespace, фільтри та вибрані workflow/run; зупиняйтеся на null/порожньому token й явно обробляйте помилки сторінок. Часткова сторінка не є replay-bundle. Для офлайн-replay використовуйте API експорту історії SDK. [Опублікований клієнт PHP 3.2.0](https://github.com/durable-workflow/sdk-php/blob/3.2.0/src/Client.php) визначає параметри сторінок.

PHP SDK 3.10.0 і новіші також надають `Client::iterateWorkflows()` і `Client::iterateWorkflowHistory()`. Вони ліниво читають повний список workflow або історію точного run, по одній сторінці, зберігаючи непрозорий курсор, namespace і фільтри. Помилки на наступних сторінках поширюються далі, а некоректні продовження чи цикли token відхиляються замість обрізання результату чи зациклення. Див. [опублікований клієнт PHP 3.11.0](https://github.com/durable-workflow/sdk-php/blob/3.11.0/src/Client.php).

Спостереження зі звичайною інсталяцією з реєстру PHP SDK **3.18.2** і нативним Server **3.8.0** повернуло 5 відфільтрованих workflow на 3 сторінках списку по два елементи та всі 3 події початкового запуску на 2 сторінках по два елементи. Перевірено ліниве створення й першу видачу, виключення чужого типу та скасування реєстрації Worker. Дивіться [доказ установленого пакета](https://github.com/durable-workflow/sdk-php/pull/425#issuecomment-6941089985) і [посібник PHP-клієнта](https://php.durable-workflow.com/getting-started/client-setup/). Цей доказ стосується лише зазначеного кортежу й не кваліфікує іншу мовну реалізацію або runtime.

## Обмежені звіти про помилки {#bounded-failure-reports}

У PHP SDK **3.5.0** з’явилися обмеження вихідних звітів про помилки. Типові межі: **62 KiB UTF-8 для повідомлення**, **128 KiB для стека**, **64 KiB для разом серіалізованих необов’язкових деталей і діагностики** та **1 MiB для всього тіла, закодованого в JSON**. До ліміту тіла входять маркери, екранування JSON, ідентичність оренди та інші команди пакета. Нижчий налаштований або заявлений транспортом ліміт має пріоритет. Тип, клас і код помилки, політика повторних спроб та ідентичність оренди зберігаються.

`withFailureReportLimit()` повертає новий клієнт із меншим лімітом усього запиту, від 1 до 1 048 576 байтів. Використовуйте повернений екземпляр. Нижчий ліміт, заявлений транспортом, також діє.

```php
<?php

use DurableWorkflow\Client;

$client = (new Client(
    baseUri: 'https://workflow.example.com',
    controlToken: 'operator-token',
    workerToken: 'worker-token',
))->withFailureReportLimit(512 * 1024);
```

Видимий маркер скорочення та початкові кількості байтів позначають скорочені поля. Деталі Avro зберігаються цілими або пропускаються повністю. Якщо обов’язковий конверт неможливо подати, до надсилання HTTP виникає `DurableWorkflow\Exception\FailureReportRefused`. Локальні помилки нормалізуються до того, як код workflow їх спостерігає. Тому перше виконання й холодне відтворення бачать збережене повідомлення. Уже спостережене локальне повідомлення залишається незмінним під час остаточного підлаштування пакета до ліміту.

## Причини збоїв активностей {#activity-failure-causes}

PHP SDK **3.53.0** і новіші можуть повідомити, чому активність завершилася збоєм, за допомогою ланцюжка переносних причин. Додавайте винятки `FailureCause` під `ActivityFailure` через `previous`, починаючи з безпосередньої причини:

```php
use DurableWorkflow\Exception\ActivityFailure;
use DurableWorkflow\Exception\FailureCause;

throw new ActivityFailure('ledger.limit_exceeded', 'The ledger limit was exceeded', 7,
    previous: new FailureCause('ledger.storage_busy', 'Storage busy.',
        new FailureCause('ledger.connection_reset', 'Connection reset.')));
```

Код workflow читає їх через `ActivityFailed::causes()`, що повертає об’єкти `ActivityFailureCause` з `failureType` і `message`:

```php
use DurableWorkflow\Exception\ActivityFailed;

$reasons = [];
try {
    $context->activity('ledger.post', [$entry]);
} catch (ActivityFailed $failure) {
    foreach ($failure->causes() as $cause) {
        $reasons[] = $cause->failureType.': '.$cause->message;
    }
}
```

Worker надсилає причини лише тоді, коли Server оголошує можливість `activity_failure_cause_chain`. Для цього потрібен нативний Server 3.54.0 або новіший з `DW_ACTIVITY_FAILURE_CAUSES_ENABLED=true`. Із захистом payload-ів він причин не надсилає. Список закінчується на першій ланці, яка не є `FailureCause`, і на першій причині, що не вміщується в оголошені межі. Рядки ніколи не обрізаються й не скорочуються. Якщо Server відхиляє список, Worker записує в журнал `worker.activity_failure_causes_refused` і ще раз повідомляє той самий збій без причин. Причини ніколи не змінюють повідомлений тип, деталі чи рішення щодо повторної спроби.

Workflow-воркери реєструють `activity_failure_cause_chain_reader`. Оновіть їх, перш ніж вмикати налаштування Server. Запуск із збереженими причинами експортується лише як переносний конверт: `Client::exportPortableWorkflowHistory($workflowId, $runId)` запитує й перевіряє його, а `Replayer::replayPortableHistory()` відтворює. Порядок розгортання описано в розділі [Ланцюжки причин збоїв активностей](../failures-and-recovery.md#activity-failure-cause-chains).
