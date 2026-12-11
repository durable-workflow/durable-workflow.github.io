---
sidebar_position: 14
tags:
  - continue-as-new
  - history
  - message-streams
  - workflows
keywords:
  - continue as new
  - зростання історії workflow
  - передача виконання новому запуску
  - перенесення потоку повідомлень
---

# Continue As New {#continue-as-new}

:::caution Вбудована бібліотека Laravel

Ця сторінка описує вбудовану бібліотеку Laravel (`durable-workflow/workflow`), яку заморожено: вона отримує виправлення безпеки, але не нові функції. Нові проєкти використовують сервісний режим; див. [Перенесення застосунку Laravel у сервісний режим](/docs/laravel-adoption/).

:::

Шаблон **Continue As New** дає активному workflow змогу перезапустити себе з новими аргументами.
Він корисний, коли потрібно:

* Запобігти необмеженому зростанню історії workflow.
* Моделювати цикли або рекурсивні workflow.
* Розділити тривалі workflow на менші керовані виконання зі збереженням безперервності.

## Використання `continueAsNew` {#using-continueasnew}

Щоб почати workflow як новий запуск, викличте допоміжну функцію `continueAsNew(...)` усередині методу `handle()` workflow. `continueAsNew()` є повноцінним переходом між запусками.

```php
use function Workflow\V2\activity;
use function Workflow\V2\continueAsNew;
use Workflow\V2\Workflow;

class CounterWorkflow extends Workflow
{
    public function handle(int $count = 0, int $max = 3)
    {
        $result = activity(CountActivity::class, $count);

        if ($count >= $max) {
            return [
                'count' => $result,
                'workflow_id' => $this->workflowId(),
                'run_id' => $this->runId(),
            ];
        }

        return continueAsNew($count + 1, $max);
    }
}
```

У цьому прикладі:

* Workflow виконує activity на кожній ітерації.
* Якщо максимального лічильника ще не досягнуто, він продовжується новим запуском зі збільшеними аргументами.
* Остаточний результат повертається лише після завершення циклу.

Під час continue-as-new:

- ID екземпляра залишається сталим у всьому ланцюжку, а `WorkflowStub::runId()` переходить до найновішого запуску.
- Продовжений запуск закривається як `completed` / `continued`, а наступний одразу починається з новим ID запуску.
- Signal, query, update та команди оператора для екземпляра знаходять найновіший стійкий запуск. Команди для конкретного запуску залишаються прив'язаними до нього.

Core 2.7.0 і сумісні Server зберігають прийняті сигнали для екземпляра, обробник
яких оголошений контрактом команд запуску і які попередній запуск ще не
застосував. Вони переходять разом із прийнятими
незастосованими update у початковому порядку команд. Ідентифікатори сигналів
і команд, байти аргументів та час прийняття не змінюються. Уже застосований
сигнал не доставляється наступному запуску повторно. Передавайте потрібний
бізнес-стан через аргументи `continueAsNew()`: довільний локальний стан
автоматично не копіюється.

Сигнал для конкретного запуску не переспрямовується. Якщо його неможливо
застосувати до закриття цього запуску, він отримує явний стан відмови,
описаний у розділі [прийняття та закриття сигналів](./signals.md#acceptance-and-closure).
Відсутні оголошення старого запуску не дають права на передачу; такі сигнали
явно закриваються в попередньому запуску.

Тривалі цикли можуть звільнятися від накопиченої історії без створення нового публічного ID workflow за кожного переходу запуску.

Починаючи з Workflow 2.28, активності й таймери, на які запуск, що закривається, ніколи не чекав, скасовуються під час continue-as-new; дочірні workflow натомість передаються продовженому запуску. Див. [Учасники, що програли, під час закриття запуску](./concurrency.md#selection-losers-at-close).

## Продовження на просунутій збірці {#continue-on-a-promoted-build}

Викликайте `continueAsNewWithTarget('promoted', ...)` у точці, де наступний запуск може початися на просунутій збірці. Він починає нову історію. Передайте потрібний стан в аргументах і переконайтеся, що їх приймає сигнатура workflow на цій збірці та декодує її кодек даних. Викликайте `continueAsNew()`, щоб зберегти маркер сумісності поточного запуску.

```php
use function Workflow\V2\continueAsNewWithTarget;

return continueAsNewWithTarget('promoted', $nextState);
```

Оновіть пакет і виконайте міграції. Установіть `DW_V2_CONTINUE_AS_NEW_TARGET_BUILD=true` та задайте вибраний маркер у `DW_V2_PROMOTED_COMPATIBILITY` для всіх вбудованих worker, зокрема тих, що ще обробляють запуски старої збірки. Налаштуйте простори імен, які обслуговує кожен worker, та оголосіть тип workflow у `workflows.v2.types.workflows`. Worker черги Laravel на просунутій збірці повинен мати свіжий heartbeat для відповідного простору імен, черги й типу workflow.

За відсутності придатного worker поточний запуск лишається відкритим, а наступний не створюється. Worker записує `promoted_build_unavailable` і повторює спробу за політикою вихідного завдання workflow. Waterline показує поточну відмову та час запланованої спроби, якщо вона є. Після переходу в історії обох запусків і в ланцюжку запусків у Waterline видно записані маркери обох збірок.

## Бюджет історії {#history-budget}

Код workflow може перевіряти поточну довжину історії та прапорець рекомендації continue-as-new через явний контекст runtime. Це дає тривалим циклам змогу свідомо передавати виконання до досягнення граничного бюджету історії.

У Workflow 2.26 і новіших використовуйте `shouldContinueAsNewAtStep()` і `historyBudgetAtStep()`. Вони враховують лише історію, записану до поточного кроку workflow, тож той самий рядок повертає ту саму відповідь під час кожного відтворення. Цикл, який перевіряє бюджет на кожній ітерації, продовжується як новий запуск один раз — на першій ітерації, що перетинає поріг.

Старіші методи читають усю поточну історію. У циклі попередня ітерація під час відтворення може побачити пізнішу загальну кількість і піти іншою гілкою, ніж уперше. Ці методи не змінено, тож запуски, які вже ухвалили рішення з їхньою допомогою, і далі відтворюються.

```php
use function Workflow\V2\activity;
use function Workflow\V2\continueAsNew;
use Workflow\V2\Workflow;

class PollingWorkflow extends Workflow
{
    public function handle(int $iteration = 0)
    {
        $result = activity(PollActivity::class);

        if ($this->shouldContinueAsNew()) {
            return continueAsNew($iteration + 1);
        }

        return ['result' => $result, 'iteration' => $iteration];
    }
}
```

### Доступні методи {#available-methods}

| Метод | Тип результату | Опис |
| --- | --- | --- |
| `$this->historyLength()` | `int` | Кількість подій історії поточного запуску |
| `$this->historySize()` | `int` | Загальний розмір подій історії в байтах |
| `$this->shouldContinueAsNew()` | `bool` | `true`, коли запуск перевищує налаштований бюджет кількості подій або розміру в байтах |
| `$this->historyBudgetAtStep()` | `array` | Бюджет станом на поточний крок: `history_event_count`, `history_size_bytes`, `history_fan_out`, `continue_as_new_recommended`, `pressure`, `pressure_dimensions` і `observation` (`step_prefix.v1`). Workflow 2.26 і новіші. |
| `$this->shouldContinueAsNewAtStep()` | `bool` | `continue_as_new_recommended` з `historyBudgetAtStep()`. Використовуйте в циклах. Workflow 2.26 і новіші. |

### Налаштування {#configuration}

Пороги рекомендації continue-as-new можна налаштувати:

```php
// config/workflows.php
'v2' => [
    'history_budget' => [
        'continue_as_new_event_threshold' => 10000,
        'continue_as_new_size_bytes_threshold' => 5242880, // 5 MB
    ],
],
```

`shouldContinueAsNew()` і `shouldContinueAsNewAtStep()` повертають `true` після перетину будь-якого порога. Стислі представлення запусків також відстежують `history_event_count`, `history_size_bytes` та `continue_as_new_recommended`, щоб Waterline міг позначати тривалі запуски в загальних представленнях.

## Перенесення метаданих {#metadata-carry-forward}

Під час continue-as-new новий запуск автоматично успадковує метадані попереднього:

| Метадані | Правила перенесення |
| --- | --- |
| Атрибути пошуку | Переноситься повна об’єднана мапа, включно з оновленнями під час запуску |
| Memo | Переноситься повна об’єднана мапа, включно з оновленнями під час запуску |
| Позначки видимості | Переносяться без змін, задаються один раз на початку |
| Бізнес-ключ | Переноситься без змін |
| Маркер сумісності | Типово успадковується. [Продовження на просунутій збірці](#continue-on-a-promoted-build) визначає маркер наступного запуску під час прийняття переходу. |
| Позиція курсора повідомлень | Переноситься, щоб новий запуск знав, які вхідні повідомлення вже спожито через [Потоки повідомлень](./message-streams.md) |

Новий запуск починається з успадкованих метаданих і може продовжувати оновлення атрибутів пошуку й memo. Тому тривалий workflow опитування може накопичувати метадані між поколіннями, не втрачаючи стан під час звільнення від історії.

```php
use function Workflow\V2\{activity, continueAsNew, upsertMemo, upsertSearchAttributes};
use Workflow\V2\Workflow;

class PollingWorkflow extends Workflow
{
    public function handle(int $iteration = 0)
    {
        $result = activity(PollActivity::class);

        upsertSearchAttributes(['iteration' => (string) $iteration, 'status' => 'polling']);
        upsertMemo(['last_result' => $result, 'iteration' => $iteration]);

        if ($this->shouldContinueAsNew()) {
            // The new run inherits all search attributes and memo
            return continueAsNew($iteration + 1);
        }

        return ['result' => $result, 'iteration' => $iteration];
    }
}
```

Батьківський workflow, який продовжується як новий запуск, поки запущені ним дочірні workflow ще відкриті, передає їх продовженому запуску. Див. [Continue-as-new і відкриті дочірні workflow](./child-workflows.md#continue-as-new-and-open-children).

Для тривалих циклів введення користувачем або роботи асистента обирайте
повноцінний фасад `$this->inbox()` / `$this->outbox()`
[Потоків повідомлень](./message-streams.md). Повідомлення потоку, які ще чекають
на обробку, і позиція курсора переходять до продовженого запуску, а спожиті
повідомлення залишаються в початковому запуску як свідчення історії. Workflow
2.20.1 і раніші версії залишали повідомлення потоку, які ще чекали на обробку, в
закритому запуску
([workflow#1018](https://github.com/durable-workflow/workflow/issues/1018),
виправлено в 2.20.2); див. [Потоки повідомлень](./message-streams.md#continue-as-new).
