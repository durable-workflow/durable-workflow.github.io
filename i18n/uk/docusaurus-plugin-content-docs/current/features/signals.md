---
sidebar_position: 1
title: Signal
description: Надсилайте типізовані зовнішні команди до активних workflow та дізнайтеся про валідацію, маршрутизацію й очікування signal.
tags:
  - commands
  - signals
  - human-in-the-loop
keywords:
  - сигнали workflow
  - команда signal
  - workflow з участю людини
---

import SignalSimulator from '@site/src/components/SignalSimulator';

# Signal {#signals}

:::caution Вбудована бібліотека Laravel

Ця сторінка описує вбудовану бібліотеку Laravel (`durable-workflow/workflow`), яку заморожено: вона отримує виправлення безпеки, але не нові функції. Нові проєкти використовують сервісний режим; див. [Перенесення застосунку Laravel у сервісний режим](/docs/laravel-adoption/).

:::

Signal дозволяють спричиняти події у workflow ззовні. Це корисно для реакції на зовнішні події, втручання *людини в процес* чи повідомлення про завершення зовнішнього завдання. Для повторюваних упорядкованих вхідних даних зі стійким просуванням курсора використовуйте [потоки повідомлень](./message-streams.md).

## Межа namespace {#namespace-boundary}

Звичайний signal адресує workflow в namespace клієнта. Handle дочірнього workflow також зберігає початковий namespace. Для операції, опублікованої в іншому namespace, використовуйте [сервісну операцію](./service-operations.md). Зміна id workflow або черги не надає міжпросторових повноважень.

## Прийняття та закриття {#acceptance-and-closure}

`signal_received` підтверджує стійке прийняття, але не обробку сигналу кодом
workflow. Якщо потрібне підтвердження бізнес-операції, перевірте збережений
стан сигналу та історію.

У Core 2.7.0 і сумісному Server придатні сигнали, прийняті під час віддаленого
завдання workflow, отримують можливість доставки перед успішним закриттям. Прийняті сигнали
для екземпляра, оголошені його контрактом команд, переходять через [continue-as-new](./continue-as-new.md) зі
сталими ідентифікаторами, аргументами та порядком. Сигнал для конкретного
запуску ніколи не переходить до іншого запуску.

Пізніша реєстрація Worker не додає сталого оголошення сигналів до запуску,
створеного без нього.
Якщо runtime не може встановити можливість доставки, прийнятий сигнал отримує
явний стан відхилення, описаний нижче.

Якщо запуск закривається без застосування сигналу, сигнал отримує стан
`rejected`, причину `run_closed_before_signal_applied`, час закриття та подію
`SignalRejected`. Це стосується невикористаного буферизованого сигналу під час
звичайного завершення та сигналів, які неможливо застосувати до помилки,
скасування чи тайм-ауту. Попереднє підтвердження прийняття залишається дійсним.
Коли потрібен збережений результат обробки, використовуйте
[update](./updates.md), а не лише підтвердження прийняття.

Перед оновленням компонента запису до Core 2.7.0 дочекайтеся завершення поточної
роботи й оновіть усі embedded-компоненти та прямі читачі бази даних, зокрема Waterline, якщо він читає ту
саму базу. Старі читачі не розпізнають `SignalRejected`; не залишайте їх поруч
із новим компонентом запису й не повертайте стару версію після збереження події.

## Очікування іменованих signal {#named-signal-waits}

Workflow безпосередньо викликає `await('signal-name')`. Наступна прийнята команда signal із цією назвою продовжує запуск та повертає детерміноване значення призупиненому workflow.

```php
use Workflow\V2\Attributes\Signal;
use Workflow\V2\Attributes\Type;
use Workflow\V2\Workflow;
use function Workflow\V2\await;

#[Type('order-approval')]
#[Signal('approved-by', [
    ['name' => 'approvedBy', 'type' => 'string'],
])]
final class OrderApprovalWorkflow extends Workflow
{
    public function handle(): array
    {
        $approvedBy = await('approved-by');

        return [
            'approved_by' => $approvedBy,
            'workflow_id' => $this->workflowId(),
            'run_id' => $this->runId(),
        ];
    }
}
```

Надішліть signal із PHP за публічним ідентифікатором екземпляра:

```php
use Workflow\V2\WorkflowStub;

$workflow = WorkflowStub::load('order-123');

$result = $workflow->attemptSignalWithArguments('approved-by', [
    'approvedBy' => 'Taylor',
]);

$result->accepted();    // true
$result->outcome();     // "signal_received"
$result->commandId();   // Durable signal-command id
$result->instanceId();  // "order-123"
```

Поведінка signal:

- Заздалегідь оголосіть кожну назву зовнішнього signal через повторюваний атрибут класу `#[Signal('signal-name')]`. За потреби додайте впорядкований контракт параметрів.
- Команди signal спрямовані на публічний ідентифікатор екземпляра workflow, а не запуску, тому ланцюжки continue-as-new зберігають той самий публічний маршрут signal.
- За наявності контракту параметрів прийом відхиляє некоректні дані як `rejected_invalid_arguments` із машинозчитуваними `validation_errors`.
- Без контракту `await('name')` повертає `true`, якщо аргументів немає, єдиний аргумент, якщо передано один, або повний масив аргументів, якщо передано кілька.
- Невідомі назви signal відхиляються як `rejected_unknown_signal`. Signal для закритого чи незапущеного екземпляра відхиляються як `rejected_not_active` або `rejected_not_started`.

## Запуск і signal однією операцією {#signal-with-start}

`signalWithStart()` запускає workflow або повторно використовує його відкритий
запуск і записує signal у цей запуск в одній транзакції. Окремий `start()`, за
яким іде `signal()`, залишає проміжок, у якому запуск може закритися, і тоді
signal відхиляється:

```php
use Workflow\V2\StartOptions;
use Workflow\V2\WorkflowStub;

$result = WorkflowStub::make(OrderApprovalWorkflow::class, 'order-123')
    ->signalWithStart('approved-by', ['approvedBy' => 'Taylor'], StartOptions::returnExistingActive());

$result->startOutcome(); // "started_new" or "returned_existing_active"
```

Якщо поточний запуск закрився, вбудований signal-with-start запускає новий
запуск після нього, а закритий запуск зберігає свій результат. Клієнти
сервісного режиму використовують signal-with-start у Server, що потребує native
Server 3.15.0 або новішого й відхиляє закритий запуск, якщо викликач не попросив
новий. Виклики PHP, Python і Rust SDK описано в розділі [signal-with-start](/docs/polyglot/workflow-signals#signal-with-start).

## Signal іншому workflow {#signal-another-workflow}

:::note Експериментально
Довговічний signal-external для вбудованих workflow доступний починаючи з
Workflow 2.35.0. Його API експериментальний.
:::

Код workflow може надіслати signal іншому workflow у своєму namespace через
`signalExternalWorkflow()`. Цей workflow один раз записує запит і чекає. Після
фіксації цього запису runtime приймає signal у цілі та записує результат в
історію цього workflow, повторюючи спроби при конфліктах бази даних, а не
завершуючи помилкою жоден із workflow. Replay повертає записаний результат без
повторного надсилання:

```php
use Workflow\V2\Attributes\Type;
use Workflow\V2\Workflow;
use function Workflow\V2\signalExternalWorkflow;

#[Type('order-approver')]
final class OrderApproverWorkflow extends Workflow
{
    public function handle(string $orderId): array
    {
        $result = signalExternalWorkflow($orderId, 'approved-by', ['Taylor']);

        if (! $result->delivered()) {
            // target_not_found, target_closed or rejected, with a reason
            return ['skipped' => $result->outcome->value, 'reason' => $result->reason];
        }

        return ['delivered_to' => $result->targetRunId];
    }
}
```

- Відсутня, закрита чи відмовна ціль дає повернутий `ExternalSignalResult`, а не
  виняток. Результати й причини збігаються з тими, що повертає Server; їх
  перелічено в [посібнику для сервісного режиму](/docs/polyglot/workflow-signals#signal-another-workflow).
- Передайте ID запуску четвертим аргументом, щоб надіслати signal лише цьому
  запуску. Handle дочірнього workflow має `signalDurably()`, наприклад
  `$this->lastChild()->signalDurably('approved-by', 'Taylor')`. Метод `signal()`
  handle і далі надсилає напряму, поза історією батьківського workflow, і може
  надіслати повторно під час replay батьківського workflow.
- У цілі це звичайний signal з атрибуцією запуску-відправнику та ключем
  `workflow-signal:<sender run id>:<sequence>`. Застосунки не можуть
  використовувати цей префікс ідентифікатора запиту.
- Назва signal відповідає правилам Server (не порожня, без керівних символів,
  не більше 191 символу та 255 байтів). Відхилена назва спричиняє
  `InvalidExternalSignalException` у коді workflow ще до будь-якого запису.
- Зміна цілі, запуску, назви signal чи аргументів на записаному кроці блокує
  replay як невідповідність структури історії.

Signal залишаються в межах namespace. Щоб звернутися до іншого namespace,
використовуйте [сервісну операцію](./service-operations.md). Використовуйте
activity, коли потрібен signal-with-start із коду workflow, і передавайте їй
стабільний ідентифікатор запиту, щоб повторна спроба activity не надіслала
signal двічі.

## Сумісна еволюція даних сигналу {#evolve-a-signal-payload}

Використовуйте один оголошений аргумент-мапу для даних застосунку, які потребують сумісних доповнень. У цьому прикладі додавання необов’язкової інформаційної `note` зберігає `schema_version: 1`. Старий відправник не передає це поле, а новіший читач використовує `null`. Старий читач може його проігнорувати, не змінюючи рішення про схвалення. Не використовуйте ігнороване поле для зміни, що має впливати на авторизацію або бізнес-поведінку.

```php
use Workflow\V2\Attributes\Signal;
use Workflow\V2\Attributes\Type;
use Workflow\V2\Workflow;
use function Workflow\V2\await;

#[Type('map-approval')]
#[Signal('reviewed', [
    ['name' => 'payload', 'type' => 'array', 'allows_null' => false],
])]
final class MapApprovalWorkflow extends Workflow
{
    public function handle(): array
    {
        $payload = await('reviewed');
        if (! is_array($payload) || array_is_list($payload)
            || ($payload['schema_version'] ?? null) !== 1) {
            return ['status' => 'rejected_payload', 'reason' => 'unsupported_shape_or_version'];
        }
        if (! in_array($payload['decision'] ?? null, ['approved', 'rejected'], true)) {
            return ['status' => 'rejected_payload', 'reason' => 'invalid_decision'];
        }
        $note = $payload['note'] ?? null;
        if ($note !== null && ! is_string($note)) {
            return ['status' => 'rejected_payload', 'reason' => 'invalid_note'];
        }

        return ['status' => 'processed', 'decision' => $payload['decision'], 'note' => $note];
    }
}
```

Обидва відправники використовують той самий оголошений параметр `payload`:

```php
use Workflow\V2\WorkflowStub;

$oldPayload = ['schema_version' => 1, 'decision' => 'approved'];
$newPayload = [...$oldPayload, 'note' => 'review λ'];

$receipt = WorkflowStub::load('review-123')->attemptSignalWithArguments(
    'reviewed',
    ['payload' => $newPayload], // An old sender passes $oldPayload here.
);
```

Оголошення перевіряє зовнішній аргумент. Скаляр замість `payload` відхиляється під час приймання. Тип `array` не перевіряє вкладені поля й не відрізняє список PHP від мапи з рядковими ключами. Workflow перевіряє ці правила застосунку до виконання бізнес-роботи. Тому непідтримувана версія або некоректна `note` може бути довговічно прийнята, а згодом дати `rejected_payload` як результат workflow. Цей результат відокремлений від квитанції `signal_received`.

Зберігайте обов’язкові поля та їхню семантику. Визначте, чи означають відсутнє поле й явний `null` те саме; тут для `note` це так. Зберігайте декодери старих записаних значень. Несумісна структура або зміна значення потребує нової версії формату застосунку та явного плану сумісності, а не просто ще одного необов’язкового поля.

Запуск зберігає оголошення сигналів і типові значення, записані на момент старту. Зміна поточної сигнатури обробника чи типового значення не переписує цей контракт. Додавання ще одного аргументу сигналу верхнього рівня відрізняється від додавання ключа в наявну мапу. Не вважайте, що старий запуск прийме його або перейме нове типове значення. Нові запуски можуть записати нове оголошення, тоді як старі зберігають своє.

Цей формат застосунку відокремлений від фіксованої [транспортної схеми Avro Value](/docs/polyglot/avro-value-protocol). Клієнти PHP, Python і Rust у сервісному режимі кодують підтримувані мапи, списки та скалярні значення через свої SDK. Доменний об’єкт PHP, dataclass Python або struct Rust потребує відповідного явного адаптера значень. Поле версії застосунку не є реєстром схем. API сервісного режиму наведено в [довідниках SDK](/docs/sdk-neutrality).

Сумісність даних також не дозволяє зміненому визначенню workflow отримати наявний запуск. Залишайте доступним потрібний сумісний worker або build. Обмеження відбитка вихідного коду в Server 2.9.7 відстежується окремо в [Server #518](https://github.com/durable-workflow/server/issues/518). Цей рецепт не обходить його й не обіцяє, що поточний обробник замінить код старого запуску. Використовуйте [версіонування workflow](./versioning.md) для безпечних щодо replay змін коду в межах підтримуваного контракту маршрутизації runtime.

Та сама межа записаних значень поширюється на аргументи та результати активностей: повторні спроби й replay можуть зустрічати старі структури. Підтримуйте сумісність їхніх адаптерів із цими значеннями замість переписування історії або покладання на поточні типові значення моделі.

## Після невизначеної відповіді {#after-an-uncertain-response}

Тайм-аут чи втрата відповіді можливі після durable-приймання сигналу.
Подальша відповідь про закрите чи відсутнє виконання описує пізніший запит;
вона не доводить, чи застосовано початковий сигнал. Між перевіркою статусу
та надсиланням workflow теж може закритися чи перейти до нового виконання.

Для розслідування зберігайте початкові namespace, workflow ID, назву сигналу,
аргументи й ключ операції застосунку. Відмова повтору сама по собі
не є підставою запускати новий workflow.

### Повтор із тим самим ключем команди {#retry-with-the-same-command-key}

Ключ команди робить безпечним сам повтор. Виберіть один ключ для кожного
логічного signal, наприклад `approve-order-123`, і збережіть його в записі
операції до надсилання. У Workflow 2.18.0 і новіших версіях додайте його через
`withRequestId()`. Після втраченої відповіді надішліть той самий signal ще раз
із тим самим ключем, назвою, аргументами та ціллю:

```php
use Workflow\V2\WorkflowStub;

$result = WorkflowStub::load('order-123')
    ->withRequestId('approve-order-123')
    ->attemptSignalWithArguments('approved-by', ['approvedBy' => 'Taylor']);

if ($result->requestIdConflict()) {
    // The key already names a different signal. Nothing was recorded.
    $retainedCommandId = $result->conflict()['retained_command_id'];
} elseif ($result->retained() && ! $result->intentVerified()) {
    // A legacy receipt: the original admission, not proof that this retry matches it.
} else {
    $result->commandId(); // The same signal command on every matching retry.
}
```

- Повтор із тим самим ключем, назвою signal, типізованими аргументами та явною
  ціллю-запуском повертає початкову квитанцію й нічого не записує. `retained()`
  дорівнює true. Це працює й після того, як запуск закрився або перейшов до
  нового виконання через continue-as-new, доки зберігається початкова команда.
- Той самий ключ з іншою назвою, аргументами чи ціллю-запуском відхиляється:
  `requestIdConflict()` дорівнює true, а `outcome()` —
  `rejected_request_id_conflict`. `conflict()` називає збережену команду та
  частини, що відрізняються. Нічого не записується, і ключ зберігає свою
  початкову квитанцію. Надішліть початкові вхідні дані, щоб прочитати цю
  квитанцію, або використайте новий ключ для нових вхідних даних.
- Квитанція, прийнята до того, як Workflow почав записувати намір команди,
  читається з `retained()` true та `intentVerified()` false. Це початкове
  приймання, а не доказ того, що аргументи цього повтору з ним збігаються.
  Перевірте її ідентифікатори, перш ніж вважати її своїм signal.
- Ключі мають довжину від 1 до 255 символів Unicode і порівнюються точно, без
  зведення регістру чи нормалізації. Порожній, задовгий або некоректний UTF-8
  ключ спричиняє `InvalidCommandRequestIdException` ще до приймання. Signal,
  надісланий без ключа, завжди є новим signal.

Перед оновленням застосуйте міграцію Workflow `intent_digest`, а потім
спорожніть і оновіть усі процеси, що пишуть у вбудовану базу даних, одночасно.
Старіші релізи не порівнюють намір: повторний ключ signal там записує другий
signal.

Клієнти сервісного режиму надсилають ключ як `request_id` у тілі запиту.
Native Server 3.9.2 і новіші застосовують ті самі правила та додають відмову
`request_id_ambiguous` для деяких legacy-ключів. Дивіться
[ключі команд signal і update](/docs/polyglot/server-api-reference#command-keys),
де описано HTTP-контракт і виклики Go, PHP, Python, Rust та CLI.

Ключ команди приймає signal один раз. Він не гарантує, що activity, запущені
цим signal, виконаються рівно один раз. Дивіться
[відновлення невизначеної команди](./updates.md#recover-after-an-uncertain-response)
для перевірки збережених update та звіряння стану в застосунку.

## Особа відправника та авторизація {#sender-identity-and-authorization}

`approvedBy` — це дані застосунку. Рядок `Taylor` у прикладі не підтверджує
особу автентифікованого відправника. Контракт `#[Signal]` перевіряє назву та
аргументи signal. Ваш Laravel-застосунок має автентифікувати користувача й
перевірити його право на операцію до приймання signal.

Наприклад, endpoint погодження може використовувати автентифікованого
користувача та policy замовлення. У цьому застосунку модель `Order` зберігає
поля `workflow_instance_id` і `workflow_namespace`, а зареєстрована policy
`approve` перевіряє доступ користувача до замовлення. Endpoint не бере особу
відправника чи маршрут workflow з тіла запиту:

```php
use App\Models\Order;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Route;
use Workflow\V2\CommandContext;
use Workflow\V2\WorkflowStub;

Route::post('/orders/{order}/approve', function (Request $request, Order $order) {
    $user = $request->user();
    Gate::forUser($user)->authorize('approve', $order);

    $actorId = (string) $user->getAuthIdentifier();
    $context = CommandContext::phpApi()->withPrincipal('user', $actorId);

    $result = WorkflowStub::load(
        $order->workflow_instance_id,
        $order->workflow_namespace,
    )->withCommandContext($context)->attemptSignalWithArguments('approved-by', [
        'approvedBy' => $actorId,
    ]);

    return response()->json([
        'accepted' => $result->accepted(),
        'outcome' => $result->outcome(),
        'command_id' => $result->commandId(),
    ], $result->accepted() ? 202 : 409);
})->middleware('auth');
```

Policy перевіряється до завантаження workflow та надсилання signal. Таку саму
policy мають застосовувати всі точки погодження, зокрема webhook та
адміністративні endpoints, які можуть надіслати цей signal. Усередині workflow
`await('approved-by')` повертає записаний аргумент. Він не повертає об'єкт
автентифікованого відправника й не виконує додаткової перевірки дозволів.

Аудитна особа команди зберігається окремо від аргументу.
`withCommandContext()` записує контекст у `WorkflowCommand`, визначений через
`commandId()`. Поле `context.principal` та методи `principalType()`,
`principalId()` і `principalLabel()` доступні для аудиту в коді host-застосунку.
Пов'язані історія та операторські подання можуть показувати записану особу
команди. Відсутність цих даних не підтверджує особу відправника.

`CommandContext::withPrincipal()` записує дані, надані довіреним кодом
host-застосунку. Він не автентифікує користувача й не надає права на signal.
Не формуйте цей контекст із довільного вводу клієнта та не звертайтеся до
поточної HTTP-сесії чи актуальних дозволів у базі даних під час
детермінованого replay workflow.

SDK-виклики в service mode використовують HTTP-авторизацію Server замість
цього embedded-маршруту. Дивіться
[авторизацію та атрибуцію signal](/docs/polyglot/namespace-auth-workers#signal-authorization-and-attribution),
щоб налаштувати облікові дані, довірені шлюзи й аудитну особу.

<SignalSimulator />

**Важливо:** функцію `await()` слід використовувати лише у workflow, а не в activity.

Для очікування умов, коли предикат над стійким станом має стати істинним, дивіться [очікування умов](./condition-waits.md). Для `await` із тайм-аутом дивіться [signal + timer](./signal+timer.md). Для повторюваних потоків inbox/outbox дивіться [потоки повідомлень](./message-streams.md).

## Запуск цього шаблону {#run-this-pattern}

Workflow, що запускається через webhook у [вбудованій галереї Sample App](/docs/sample-app#embedded-laravel-gallery), — виконуваний приклад шаблону очікування іменованого signal із цієї сторінки:

```bash
php artisan app:webhook
```

`App\Workflows\Webhooks\WebhookWorkflow` запускається через вхідний HTTP webhook і зупиняється на `await('ready')` до надходження відповідного signal. Відкрийте Waterline під час очікування: подія `SignalReceived` з’явиться в момент прийняття signal.
