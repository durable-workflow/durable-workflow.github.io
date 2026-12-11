---
sidebar_position: 18
tags:
  - message-streams
  - workflows
  - continue-as-new
  - AI
keywords:
  - потоки повідомлень
  - вхідний потік Workflow
  - вихідний потік Workflow
  - MessageStream
  - повторювані повідомлення workflow
---

# Потоки повідомлень {#message-streams}

Потоки повідомлень — це API v2 для повторюваних повідомлень workflow:
циклів введення користувачем, відповідей асистента, сповіщень між workflow
та інших упорядкованих повідомлень, які мають зберігатися після replay
і continue-as-new.

Ця сторінка описує вбудований Laravel API inbox/outbox. Серверні
[Workflow Streams](/docs/polyglot/workflow-streams/) використовують ті самі
поняття потоку, зміщення, кількості елементів, що чекають на обробку, життєвого циклу
й помилок там, де їхня семантика збігається, але працюють лише на вихід.
Вони не додають вхідних повідомлень workflow або перенесення курсора
continue-as-new до сервісного режиму.

Автори workflow мають використовувати повноцінний фасад:

- `$this->inbox('stream-key')`
- `$this->outbox('stream-key')`
- `$this->messages('stream-key')`
- `Workflow\V2\MessageStream`

Не записуйте рядки `workflow_messages` або курсорів безпосередньо з коду
workflow застосунку. Фасад є стабільним контрактом. Сервіси повідомлень нижчого
рівня призначені для інтеграції пакета та runtime.

:::warning Потоки повідомлень до Workflow 2.20.3

Код workflow відтворюється під час кожного наступного завдання workflow і кожного
query. У релізах Workflow до 2.20.0 включно `outbox()->sendReference()` записує
нове вихідне та вхідне повідомлення під час кожного відтворення, а
`inbox()->receive()` та `receiveOne()` під час відтворення можуть повернути інше
повідомлення або жодного
([workflow#1010](https://github.com/durable-workflow/workflow/issues/1010)).
Workflow 2.20.1 записує надсилання й отримання для відтворення та не дозволяє
query записувати чи споживати повідомлення. Порожні отримання й потоки, збережені
між кроками, потребують додаткових виправлень відтворення у 2.20.3, описаних нижче.

- Рядки, які продублювали попередні релізи, не видаляються. Задайте кожному
  логічному надсиланню сталий `idempotencyKey`, наприклад `reply:{turn}`, і
  усувайте дублікати за `idempotency_key` під час споживання потоку, який записав
  попередній реліз. Повідомлення, які попередній реліз спожив не на тому кроці,
  залишаються спожитими.
- Signals, updates і всі потоки використовують один спільний курсор
  повідомлень. До 2.20.2 включно signal, update або отримання з іншого потоку
  можуть пересунути його за повідомлення, що чекають на обробку, і приховати їх
  ([workflow#1011](https://github.com/durable-workflow/workflow/issues/1011)).
  Для цього випадку з порядком signal у тих версіях надсилайте signal перед
  повідомленням і отримуйте лише після того, як signal або умова вказує, що
  повідомлення є.

:::

## Оновлення потоків і відкочування {#stream-upgrades}

У Workflow 2.20.3 спільний курсор більше не приховує повідомлення, що чекають
на обробку, від `receive()`, `receiveOne()`, `peek()`, `pendingCount()` або
`hasPending()`. Отримання зберігають порядок номерів і обмеження розміру пакета.
Після оновлення цикл отримання може спершу повернути старіші повідомлення, які
раніше приховував спільний курсор, а вже потім новіші.

Відтворене отримання повертає те, що спожив початковий крок. Якщо початковий
виклик нічого не знайшов, відтворення знову нічого не повертає. Обробник update,
що виконується вперше, і далі може отримувати повідомлення. Потік, збережений
у властивості, тепер записує отримання на поточному кроці workflow, а не на
кроці відкриття потоку. Отримання, які попередні релізи записали на кроці
відкриття, і далі відтворюються.

Перед відкочуванням вбудованого застосунку до версії нижче 2.20.3 виконайте
[перевірку відтворення](../testing.md#replay-before-deployment) на історіях,
записаних новішим пакетом. Попередні версії шукають отримання збереженого потоку
на кроці відкриття та можуть інакше відтворювати такі запуски. Відкочування
також повертає помилки спільного курсора, відтворення порожніх отримань і
точності виконання завдань fake. Див.
[примітки щодо сумісності для тегу](https://github.com/durable-workflow/workflow/blob/2.20.3/CHANGELOG.md#2203---2026-11-04).

Обмеження query у
[workflow#1024](https://github.com/durable-workflow/workflow/issues/1024)
залишається: query може нічого не повернути для повідомлення, яке отримав
обробник update, бо відтворює обробник не на тому кроці. Query не змінює рядків
повідомлень. Власне відтворення workflow та результат завершеного запуску й
далі повертають те, що отримав обробник.

## Отримання повідомлень {#receiving-messages}

Використовуйте `peek()`, коли workflow має перевірити вхідні повідомлення,
що чекають на обробку, без переміщення стійкого курсора. Використовуйте `receive()` або
`receiveOne()`, коли workflow готовий спожити повідомлення й записати
переміщення курсора в історію.

```php
use Workflow\V2\Workflow;

final class ApprovalInboxWorkflow extends Workflow
{
    public function handle(): array
    {
        $pending = $this->inbox('approval.requests')->peek(limit: 10);

        if ($pending->isEmpty()) {
            return ['status' => 'waiting'];
        }

        $message = $this->inbox('approval.requests')->receiveOne();

        return [
            'status' => 'received',
            'payload_reference' => $message?->payload_reference,
            'correlation_id' => $message?->correlation_id,
        ];
    }
}
```

`peek()` лише читає дані. `receive()` та `receiveOne()` позначають повідомлення
спожитими й переміщують стійкий курсор повідомлень поточного запуску.
Переміщення курсора є фактом історії, тому replay, експорт Waterline і передача
continue-as-new можуть визначити, які вхідні повідомлення вже спожито.

## Надсилання посилань {#sending-references}

Використовуйте `outbox(...)->sendReference(...)`, коли workflow має
опублікувати впорядковане вихідне повідомлення. Таблиця повідомлень зберігає
метадані маршрутизації та посилання на дані. Великий вміст або вміст, який
належить застосунку, залишається в його сховищі даних.

```php
use Workflow\V2\Workflow;

final class AssistantReplyWorkflow extends Workflow
{
    public function handle(string $targetWorkflowId, string $replyReference): array
    {
        $message = $this->outbox('ai.assistant')->sendReference(
            targetInstanceId: $targetWorkflowId,
            payloadReference: $replyReference,
            correlationId: $this->workflowId(),
            metadata: ['kind' => 'assistant_reply'],
        );

        return [
            'status' => 'sent',
            'stream' => $message->stream_key,
            'sequence' => $message->sequence,
        ];
    }
}
```

Це зберігає малий розмір історії workflow й дає споживачам змогу перевіряти
сховище даних окремо від стійкого порядку повідомлень.

## Continue-As-New {#continue-as-new}

Потоки повідомлень насамперед належать екземпляру. Під час continue-as-new
вхідні повідомлення, які ще чекають на обробку, переходять до продовженого
запуску, позиція курсора переноситься, а спожиті повідомлення залишаються
прив’язаними до початкового запуску як історичні свідчення. Workflow 2.20.1 і
раніші версії переносили лише курсор: повідомлення, які ще чекали на обробку в
момент continue-as-new, залишалися в закритому запуску, і продовжений запуск
ніколи їх не отримував
([workflow#1018](https://github.com/durable-workflow/workflow/issues/1018),
виправлено в 2.20.2). У цих випусках отримайте повідомлення, що чекають на
обробку, перед викликом `continueAsNew()` або надсилайте вхідні дані, які мають
пережити передачу, як [сигнал](./signals.md): прийняті сигнали, які запуск ще
не застосував, переходять до продовженого запуску.

Тому тривалий workflow може звільнятися від історії, зберігаючи той самий
публічний маршрут повідомлень:

```php
use function Workflow\V2\continueAsNew;
use Workflow\V2\Workflow;

final class HumanInputLoopWorkflow extends Workflow
{
    public function handle(int $iteration = 0): array
    {
        $message = $this->inbox('human.replies')->receiveOne();

        if ($message === null) {
            return ['status' => 'waiting', 'iteration' => $iteration];
        }

        if ($this->shouldContinueAsNew()) {
            return continueAsNew($iteration + 1);
        }

        return [
            'status' => 'processed',
            'iteration' => $iteration,
            'payload_reference' => $message->payload_reference,
        ];
    }
}
```

Ініціатор продовжує адресувати ID екземпляра workflow. Йому не потрібно знати,
який запуск зараз володіє курсором потоку.

## Правила написання коду {#authoring-rules}

- Використовуйте змістовні ключі потоків, наприклад `ai.assistant`,
  `human.replies` або `approval.requests`, як частину публічного контракту workflow.
- Використовуйте `peek()` для перевірки, а `receive()` / `receiveOne()` —
  для стійкого споживання.
- Використовуйте `sendReference()` для вихідних повідомлень. Зберігайте великі
  дані в сховищі застосунку й передавайте посилання.
- Код застосунку має використовувати `Workflow::inbox()`, `Workflow::outbox()`
  та `MessageStream`, а не залежати від `MessageService`, `WorkflowMessage`
  або прямого запису рядків курсора.
- Для одноразових зовнішніх подій використовуйте [Signal](./signals.md).
  Для зміни стану з поверненням результату — [Update](./updates.md). Обирайте
  потоки повідомлень, коли повторюваним упорядкованим повідомленням потрібна
  семантика курсора.

## Запуск цього прикладу {#run-this-pattern}

Workflow туристичного агента у
[вбудованій галереї Sample App](/docs/sample-app#embedded-laravel-gallery) — це виконуваний приклад структури
inbox/outbox, описаної на цій сторінці:

```bash
php artisan app:ai
```

`App\Workflows\Ai\AiWorkflow` зберігає великі дані асистента в таблиці
застосунку `ai_workflow_messages` і публікує лише стійке посилання у вихідному
потоці `ai.assistant`. Відповіді надходять через відповідний вхідний потік
за допомогою update `receive`. Перегляньте клас workflow разом із цією
сторінкою, щоб побачити наскрізне використання тих самих викликів `inbox()`,
`outbox()` та `sendReference()`, що й у наведених прикладах.
