---
sidebar_position: 3
---

# Update {#updates}

:::caution Вбудована бібліотека Laravel

Ця сторінка описує вбудовану бібліотеку Laravel (`durable-workflow/workflow`), яку заморожено: вона отримує виправлення безпеки, але не нові функції. Нові проєкти використовують сервісний режим; див. [Перенесення застосунку Laravel у сервісний режим](/docs/laravel-adoption/).

:::

Update дають змогу одночасно отримати інформацію про поточний стан workflow і змінити його. По суті, це поєднання query та signal в одному виклику.

## Явні команди update {#explicit-update-commands}

Кожен прийнятий update:

- Є викликом запит–відповідь до активного workflow. `attemptUpdate*()` очікує на завершення обробника, а `submitUpdate*()` повертається відразу після стійкого прийняття команди й надає `inspectUpdate($updateId)` для подальшого опитування.
- Використовує оголошену стійку назву update в історії команд і маршрутизації webhook. `#[UpdateMethod('mark-approved')]` зберігає публічну назву виклику за перейменування PHP-методу.
- Відхиляється для історичних або вже закритих запусків замість непомітної зміни поточного запуску.
- До виконання обробника відхиляє неоголошені назви методів як `rejected_unknown_update`, а аргументи, що порушують контракт, як `rejected_invalid_arguments` із машиночитаними `validation_errors`.
- Відхиляє як `update_validator_rejected` ще до прийняття запит, який відхиляє ваш [валідатор update](#validate-updates-before-acceptance).

Як і query, update спочатку відтворюють зафіксовану історію. На відміну від query, update можуть змінювати безпечний щодо replay стан workflow і повертати значення.

Щоб визначити метод update у workflow, використовуйте анотацію `UpdateMethod`. Необов’язковий рядковий аргумент фіксує публічну стійку назву, яка зберігається за перейменування PHP-методу:

```php
use Workflow\UpdateMethod;
use Workflow\V2\Workflow;

final class MyWorkflow extends Workflow
{
    private bool $ready = false;

    #[UpdateMethod('mark-ready')]
    public function updateReady(bool $ready): bool
    {
        $this->ready = $ready;

        return $this->ready;
    }
}
```

Викликайте метод update безпосередньо, якщо потрібне лише повернене значення:

```php
use Workflow\V2\WorkflowStub;

$workflow = WorkflowStub::load('order-123');

$ready = $workflow->updateReady(true);
```

Прямий PHP-виклик і далі використовує назву методу. Стійка ціль команди залишається `mark-ready`.

Використовуйте `attemptUpdate()`, якщо також потрібен результат стійкої команди. Передайте йому стійку назву update:

```php
use Workflow\V2\WorkflowStub;

$workflow = WorkflowStub::load('order-123');

$result = $workflow->attemptUpdate('mark-ready', true);

$result->accepted();        // true
$result->completed();       // true when the update body ran successfully
$result->updateStatus();    // "accepted", "completed", "failed", or "rejected"
$result->updateId();        // Durable update lifecycle id
$result->result();          // Raw update return value when completed
$result->failureMessage();  // Failure message when the update body threw
```

`attemptUpdate()` спочатку записує прийнятий update, а потім очікує, доки worker workflow застосує його й закриє життєвий цикл update. Час очікування обмежено `workflows.v2.update_wait.completion_timeout_seconds`. Якщо до спливу бюджету worker не закрив update, `attemptUpdate()` повертає прийнятий життєвий цикл із `waitTimedOut() === true` та `updateStatus() === 'accepted'`.

Використовуйте `withUpdateWaitTimeout()`, якщо одному виклику потрібен інший бюджет очікування завершення:

```php
use Workflow\V2\WorkflowStub;

$workflow = WorkflowStub::load('order-123')
    ->withUpdateWaitTimeout(5);

$result = $workflow->attemptUpdate('mark-ready', true);
```

Використовуйте `attemptUpdateWithArguments()`, якщо код виклику вже має позиційний список або мапу іменованих параметрів:

```php
$result = $workflow->attemptUpdateWithArguments('mark-ready', [
    'ready' => true,
]);
```

Іменовані мапи перевіряються за стійко зафіксованим контрактом update й нормалізуються в порядку оголошення до прийняття.

Використовуйте `submitUpdate()` або `submitUpdateWithArguments()`, якщо потрібне лише стійке прийняття, а worker workflow може застосувати update пізніше:

```php
$accepted = $workflow->submitUpdate('mark-ready', true);

$accepted->accepted();     // true
$accepted->completed();    // false
$accepted->updateStatus(); // "accepted"
$accepted->result();       // null until the worker records UpdateCompleted
```

Використовуйте `inspectUpdate()`, якщо вже маєте `update_id` і хочете пізніше прочитати збережений життєвий цикл без повторного очікування:

```php
$latest = $workflow->inspectUpdate($accepted->updateId());

$latest->updateStatus(); // "accepted"
$latest->closedAt();     // null until the lifecycle closes
```

`inspectUpdate()` не очікує на виконання workflow. Він повторно завантажує збережений стійкий життєвий цикл і повертає поточний `UpdateResult`.

## Валідація update до прийняття {#validate-updates-before-acceptance}

Без валідатора update, що порушує бізнес-правило, спочатку приймається, а потім завершується помилкою. Він записується як невдалий update, і викликач не може відрізнити хибний запит від невдалої операції. Оголосіть валідатор, щоб відхилити запит ще до прийняття. Валідатори потребують Workflow 2.42.0 або новішої версії.

```php
use Workflow\UpdateMethod;
use Workflow\UpdateValidator;
use Workflow\V2\Workflow;

final class CartWorkflow extends Workflow
{
    private array $items = [];

    #[UpdateMethod('add-item')]
    public function addItem(string $item): array
    {
        $this->items[] = $item;

        return $this->items;
    }

    #[UpdateValidator('add-item')]
    public function validateAddItem(string $item): void
    {
        if (count($this->items) >= 10) {
            throw new \RuntimeException('The cart is full.');
        }
    }
}
```

`#[UpdateValidator]` вказує update за його довговічним іменем або за іменем методу, якщо update не має псевдоніма. Валідатор отримує ті самі аргументи, що й update. Перед прийняттям update рушій відновлює стан запуску з його історії та викликає лише валідатор:

- Якщо він завершується звичайно, update приймається й застосовується як завжди.
- Якщо він кидає виняток або повертає `false`, update відхиляється з причиною `update_validator_rejected` і результатом `rejected_invalid_arguments`. `rejectedByValidator()` повертає true, `rejectionMessage()` повертає повідомлення винятку, а `validationErrors()` повертає помилки Laravel `ValidationException`. `update()` кидає `LogicException`, що містить причину й повідомлення валідатора.
- Відхилений update ніколи не приймається, його обробник ніколи не виконується, і workflow не пробуджується. Як і будь-яке інше відхилення, він записується лише як аудиторська подія `UpdateRejected`, яку replay ігнорує.

Валідатори доступні лише для читання. Вони можуть читати відновлений стан workflow, але будь-який довговічний виклик (activity, timer, дочірній workflow, signal, side effect, `await`, `getVersion()`, `patched()`, continue-as-new або upsert memo чи атрибутів пошуку) кидає `UpdateValidatorCommandException` і відхиляє update. Зміни, які валідатор вносить у відновлений стан, відкидаються. Валідатор-генератор відхиляється, бо його тіло ніколи не виконується.

Валідатори не записуються в історію й ніколи не виконуються під час replay, тож не впливають на детермінізм. Вони бачать стан із зафіксованої історії: update, який уже прийнято, але ще не застосовано, для них невидимий. Replay і валідатор виконуються, поки прийняття update утримує блокування запуску, тому валідатори мають бути швидкими.

Якщо стан не вдається відновити або валідатор натрапляє на помилку бази даних, кидається `UpdateValidationFailedException` і нічого не записується. Webhook-маршрути update відповідають на це повторюваним `503` з `update_validation_failed`. Повторіть запит із тим самим ідентифікатором запиту.

Повторний запит із ключем для відхиленого update повертає збережене відхилення без повторного виконання валідатора.

Interceptor-и worker обгортають валідацію update через `executeUpdateValidation()`. Вони бачать рішення валідатора, але не можуть його змінити.

## Відновлення після невизначеної відповіді {#recover-after-an-uncertain-response}

Durable-приймання, завершення обробника й зовнішній бізнес-ефект є окремими
фактами. Тайм-аут виклику може залишити прийнятий update активним, а втрачена
відповідь може приховати вже зафіксований результат. Подальша відмова новому
update не визначає результат початкового.

Якщо застосунок зберіг update ID, перевірте його lifecycle замість нового
надсилання. Зберігайте початковий run ID, щоб continue-as-new не перенаправив
перевірку до іншого виконання:

```php
use Workflow\V2\WorkflowStub;

$latest = WorkflowStub::loadRun($savedRunId, $savedNamespace)->inspectUpdate($savedUpdateId);

$latest->updateStatus();
$latest->result(); // Available when that retained update completed.
```

Збережені ID належать початковій операції. Перевірка читає збережений запис
і може працювати після закриття чи переходу виконання в історичний стан.
Відсутні або видалені дані залишають результат невизначеним і не дозволяють
повторювати бізнес-ефект. Зберігайте власний запис операції для звіряння,
якщо початкова відповідь і згенерований update ID були втрачені.

### Request ID та збережені квитанції {#request-ids-and-retained-receipts}

Зберігайте namespace, instance ID, початковий run ID, update ID, назву операції
та її незмінний зміст у записі застосунку. Квитанція accepted підтверджує стійке
приймання. Завершений lifecycle містить записаний результат обробника. Жоден із
цих фактів не доводить одноразове виконання окремого платежу, листа чи запису в БД.

Вбудовані Laravel-webhook для update беруть ключ викликача з `X-Request-Id`.
Зберігайте цей заголовок під час проходження через проксі. HTTP-update окремого
Server беруть ключ лише з `request_id` у JSON-тілі; їхній заголовок
`X-Request-Id` використовується для кореляції. Без ключа в тілі update не має
ключа дедуплікації, навіть якщо запити мають однаковий заголовок.

Ключ команди ідентифікує один update в одному екземплярі workflow у всіх його
запусках. У Workflow 2.18.0 і новіших версіях додайте його через
`withRequestId()`. Після втраченої відповіді надішліть той самий update ще раз
із тим самим ключем:

```php
use Workflow\V2\WorkflowStub;

$result = WorkflowStub::load('order-123')
    ->withRequestId('mark-ready-order-123')
    ->attemptUpdate('mark-ready', true);

$result->retained();          // True when this call returned an earlier admission
$result->intentVerified();    // False only for a legacy receipt
$result->requestIdConflict(); // True when the key already names a different update
$result->updateId();          // The original update on every matching retry
```

- Повтор із тим самим ключем, назвою update, типізованими аргументами та явною
  ціллю-запуском повертає початкову квитанцію разом з її update ID і нічого не
  записує. Після закриття або continue-as-new повтор однаково повертає
  початковий update. Він не приймає новий update в наступному запуску.
- Той самий ключ з іншою назвою update, аргументами чи ціллю-запуском
  відхиляється як `rejected_request_id_conflict`. `conflict()` називає збережену
  команду та частини, що відрізняються. Нічого не записується, і ключ зберігає
  свою початкову квитанцію.
- Квитанція, прийнята до того, як Workflow почав записувати намір команди,
  читається з `retained()` true та `intentVerified()` false. Це початкове
  приймання, а не доказ того, що аргументи цього повтору з ним збігаються.
- Ключі мають довжину від 1 до 255 символів Unicode і порівнюються точно.
  Некоректний ключ спричиняє `InvalidCommandRequestIdException` ще до приймання.

Використовуйте один ключ для однієї логічної операції й ніколи не змінюйте її
аргументи. Для нової операції використовуйте новий ключ, зокрема після того, як
ви переконалися, що update за ключем було відхилено. Релізи до Workflow 2.18.0
та native Server 3.9.0 не порівнюють намір: там ключ, повторно використаний з
іншими аргументами чи іншою назвою update, повертає квитанцію першого update.

Клієнти сервісного режиму надсилають ключ як `request_id` у тілі запиту. Native
Server 3.9.2 і новіші застосовують ті самі правила та додають відмову
`request_id_ambiguous` для деяких legacy-ключів. Дивіться
[ключі команд signal і update](/docs/polyglot/server-api-reference#command-keys),
де описано HTTP-контракт і виклики Go, PHP, Python, Rust, TypeScript та CLI.

Відновлення квитанції залежить від збережених команд, update та історії. Коли
політика зберігання видаляє подробиці запуску, разом із ними зникають і його
ключі, а пізніший запит із таким ключем приймається як нова команда. Тут не
обіцяється універсальний строк дедуплікації. Перегляньте
[зберігання історії](../configuration/pruning-workflows.md) та зберігайте бізнес-журнал
стільки, скільки потрібно застосунку. За відсутності доказів результат залишається
невідомим.

### Захист бізнес-ефекту {#protect-the-business-effect}

Для операції на кшталт оплати рахунку:

1. Перед командою збережіть ключ операції, наприклад
   `tenant-1:charge:invoice-123`, і її незмінний зміст. Під час відновлення
   використовуйте той самий ключ.
2. В activity, що застосовує ефект, установіть у БД унікальне обмеження для
   tenant і ключа операції. В одній транзакції перевірте збережений зміст,
   застосуйте локальний ефект і запишіть результат. Для дубліката з тим самим
   змістом повертайте збережений результат. Інший зміст відхиляйте.
3. Для зовнішнього провайдера використовуйте його контракт ідемпотентності або
   outbox і звіряння. Транзакція вашої БД не робить окремий виклик провайдера
   атомарним.
4. Після невизначеної відповіді звірте запис операції, початковий lifecycle update
   і докази провайдера. Перед наступною дією зафіксуйте, чи ефект очікується,
   застосований, неуспішний або все ще невідомий.

Між query та наступною командою залишається можливість гонки. Дублікат signal
може запустити ще одну activity після приймання початкової. Захист застосунку
має витримувати повторну доставку. Перевірений приклад виконує дві activity з
одним ключем, але фіксує один локальний ефект у БД. Це не доводить exactly-once
виконання для довільних зовнішніх систем.

Правила update:

- `load($instanceId)` оновлює найновіший стійкий запуск екземпляра, зокрема після continue-as-new.
- Нові update через `loadRun($runId)` відхиляються з `rejected_not_current`, щойно вибраний запуск стає історичним. Перевірка збереженої квитанції є окремою дією.
- Нові update закритих запусків відхиляються з `rejected_not_active`. Повернення збереженої квитанції за ключем є окремою дією.
- Update, прийнятий під час виконання workflow-завдання, яке завершує запуск, отримує один хід доставки перед закриттям запуску, як і signal. Його обробник виконується, а викликач отримує результат. Update, що ще очікують, коли запуск завершується помилкою, скасовується або примусово зупиняється, закриваються з явною помилкою.
- Помилки тіла update не закривають запуск workflow. Вони записуються як помилки рівня update й залишають запуск відкритим для наступного завдання replay.
- Query відтворюють завершені update, а відхилені чи неуспішні update залишаються лише фактами команд та історії, які не відтворюються.
