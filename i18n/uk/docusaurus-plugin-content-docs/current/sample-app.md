---
sidebar_position: 8
tags:
  - sample-app
  - Laravel
  - message-streams
  - Waterline
keywords:
  - sample app
  - застосунок Laravel
  - приклад workflow AI
  - панель Waterline
---

# Приклад застосунку {#sample-app}

https://github.com/durable-workflow/sample-app

Sample App містить стандартні застосунки, по одному для кожної мови та
фреймворку. Кожен застосунок використовує Durable Workflow SDK своєї мови
разом із Durable Workflow Server, і всі вони реалізують той самий workflow
схвалення замовлення, тож їх можна порівнювати.

| Застосунок | Мова | Фреймворк |
| --- | --- | --- |
| [`go-laravel`](https://github.com/durable-workflow/sample-app/tree/main/apps/go-laravel) | Go | Laravel for Go |
| [`go-nethttp`](https://github.com/durable-workflow/sample-app/tree/main/apps/go-nethttp) | Go | `net/http` |
| [`php-laravel`](https://github.com/durable-workflow/sample-app/tree/main/apps/php-laravel) | PHP | Laravel, сервісний режим |
| [`python-django`](https://github.com/durable-workflow/sample-app/tree/main/apps/python-django) | Python | Django |
| [`rust-axum`](https://github.com/durable-workflow/sample-app/tree/main/apps/rust-axum) | Rust | axum |
| [`rust-laravel`](https://github.com/durable-workflow/sample-app/tree/main/apps/rust-laravel) | Rust | Laravel for Rust |

Клонуйте репозиторій або
[відкрийте його в GitHub Codespaces](https://codespaces.new/durable-workflow/sample-app?quickstart=1&ref=main),
а потім запустіть застосунок через `scripts/dev`:

```bash
scripts/dev list           # the apps and their ports
scripts/dev python-django  # Server + Waterline, then the app and its worker
```

README кожного застосунку перелічує файли, з яких варто почати читання.
[README каталогу apps](https://github.com/durable-workflow/sample-app/blob/main/apps/README.md)
описує спільний сценарій і контракт, який реалізує кожен застосунок. Щоб
написати перший workflow в одному SDK, скористайтеся
[швидким стартом Durable Workflow 2.0](/docs/quickstart/).

## Галерея вбудованого Laravel {#embedded-laravel-gallery}

Решта цієї сторінки описує галерею вбудованого Laravel: застосунок Laravel 13
на вбудованому рушії Durable Workflow 2.0. Її вилучено з гілки main
репозиторію, тому ці інструкції використовують коміт
[`181454c`](https://github.com/durable-workflow/sample-app/tree/181454c522448ea756ef1dc4e40137585f296ce2),
останній коміт, який її містить. Галерея більше не змінюється. Вбудовану
бібліотеку Laravel, на якій вона працює, заморожено: вона отримує виправлення
безпеки, але не нові функції. Щоб перенести вбудований застосунок у сервісний
режим, виконайте кроки зі сторінки [Перенесення застосунку Laravel у сервісний режим](/docs/laravel-adoption/).

> Шукаєте версію Laravel 12 / Durable Workflow 1.x? Її збережено на [гілці `Laravel-12`](https://github.com/durable-workflow/sample-app/tree/Laravel-12). Старі дописи й посібники з шаблонами v1, як `Workflow\Workflow`, `yield activity(...)`, `Workflow\Activity`, стосуються цієї гілки.

### Галерея прикладів {#sample-gallery}

Кожен запис називає шаблон, який викладає приклад, клас workflow,
що його виконує, команду Artisan для запуску й екран Waterline,
що доводить фіксацію run.

| Шаблон | Клас workflow | Команда | Екран Waterline |
|---------|----------------|---------|------------------|
| Найменший детермінований workflow v2 | `App\Workflows\Simple\SimpleWorkflow` | `php artisan app:workflow` | Список run → деталі run із двома подіями activity та подією `WorkflowCompleted` |
| Стійке вимірювання тривалості без розбіжностей replay | `App\Workflows\Elapsed\ElapsedTimeWorkflow` | `php artisan app:elapsed` | Деталі run із двома `SideEffectRecorded` для читання часу `sideEffect` навколо події `TimerFired` |
| Координація між Laravel-застосунками | `App\Workflows\Microservice\MicroserviceWorkflow` | `php artisan app:microservice` | Деталі run із подіями activity та маршрутизацією черг між worker застосунку й мікросервісу |
| Автоматизація браузера зі збереженими результатами | `App\Workflows\Playwright\CheckConsoleErrorsWorkflow` | `php artisan app:playwright` | Деталі run з activity Playwright, activity FFmpeg і activity очищення в порядку виконання |
| Запуск workflow webhook з очікуванням signal | `App\Workflows\Webhooks\WebhookWorkflow` | `php artisan app:webhook` | Деталі run із `WorkflowStarted` від входу webhook і подією `SignalReceived` для `ready` |
| Цикл activity AI зі стійкою повторною спробою/перевіркою | `App\Workflows\Prism\PrismWorkflow` | `php artisan app:prism` | Деталі run із повторними спробами activity та `ActivityCompleted`, що задовольняє валідатор |
| AI-агент із signal та компенсацією saga | `App\Workflows\Ai\AiWorkflow` | `php artisan app:ai` | Деталі run із посиланням потоку повідомлень, історією update та activity компенсації після помилки saga |
| Тривала розмова зі схваленням людиною та continue-as-new | `App\Workflows\Conversation\ConversationWorkflow` | `php artisan app:conversation` | Список run з одним run на покоління; деталі run із подіями `SignalReceived` для `message` і `decision`, activity моделі та відповіді й продовженим run |

Стовпець екрана Waterline називає очікувані події здорового run.
Якщо однієї немає локально, ця прогалина допомагає швидко знайти
проблему worker або середовища.

### Посилання зі сторінок шаблонів {#pattern-page-cross-links}

Сторінки шаблонів цього сайту ведуть прямо до workflow прикладу,
який виконує відповідну можливість. Використовуйте таблицю для переходу
від сторінки шаблону до виконуваного workflow.

| Сторінка шаблону | Workflow прикладу |
|--------------|-----------------|
| [Saga](/docs/features/sagas) | `App\Workflows\Ai\AiWorkflow` (`php artisan app:ai`) |
| [Signal](/docs/features/signals) | `App\Workflows\Webhooks\WebhookWorkflow` (`php artisan app:webhook`) |
| [Потоки повідомлень](/docs/features/message-streams) | `App\Workflows\Ai\AiWorkflow` (`php artisan app:ai`) |
| [Continue As New](/docs/features/continue-as-new) | `App\Workflows\Conversation\ConversationWorkflow` (`php artisan app:conversation`) |
| [Еталонний розмовний workflow](/docs/conversational-workflows) | `App\Workflows\Conversation\ConversationWorkflow` (`php artisan app:conversation`) |
| [Дочірні workflow](/docs/features/child-workflows) | Окремого запису галереї ще немає. Використовуйте посібник дочірніх workflow. |
| [Side effect](/docs/features/side-effects) | `App\Workflows\Elapsed\ElapsedTimeWorkflow` (`php artisan app:elapsed`) |
| [Webhook](/docs/features/webhooks) | `App\Workflows\Webhooks\WebhookWorkflow` (`php artisan app:webhook`) |
| [Workflow MCP](/docs/mcp-workflows) | Усі записи галереї відкриті через `config/workflow_mcp.php` |

**Крок 1**

Створіть форк цього репозиторію. Надішліть у свій форк гілку, що вказує на коміт
`181454c`, а потім створіть codespace у своєму форку з цієї гілки.

```bash
git clone https://github.com/<your-account>/sample-app.git
cd sample-app
git push origin 181454c522448ea756ef1dc4e40137585f296ce2:refs/heads/embedded-laravel
```

![Створення codespace](https://user-images.githubusercontent.com/1130888/233664377-f300ad50-5436-4bb8-b172-c52e12047264.png)

**Крок 2**

Після створення codespace дочекайтеся його збірки. Зазвичай це
триває від 5 до 10 хвилин.

**Крок 3**

Після завершення ви побачите редактор і термінал унизу.

![Редактор і термінал](https://user-images.githubusercontent.com/1130888/233665550-1a4f2098-2919-4108-ac9f-bef1a9f2f47c.png)

**Крок 4**

Виконайте composer install.

```bash
composer install
```

**Крок 5**

Виконайте init для налаштування застосунку, встановлення додаткових
залежностей і міграцій.

```bash
php artisan app:init
```

Шлях `php artisan migrate` sample-app безпосередньо підхоплює міграції
пакетів Workflow і Waterline, тому всі таблиці та збережені подання
Waterline готові після звичайного встановлення.

**Крок 6**

Запустіть worker черги. Це дозволить обробляти workflow та activity.

```bash
php artisan queue:work
```

У власному застосунку налаштуйте тайм-аут job для worker, як описано в розділі
[Тайм-аут worker](/docs/installation/#worker-timeout).

Для перевірки самого циклу відновлення без очікування наступного
циклу `Looping` зайнятого worker виконайте один явний прохід відновлення
з другого термінала:

```bash
php artisan workflow:v2:repair-pass
```

Команда використовує ту саму політику пошуку й backoff, що й цикл
worker. Вона корисна після виправлення локальної проблеми черги/backend,
для перевірки сценарію втраченого завдання або codespace з малим
трафіком, що довго очікує наступний прохід. Додайте `--run-id=...`
для обмеження одним або кількома обраними run під час експерименту
чи `--instance-id=...` для всього екземпляра.

**Крок 7**

Створіть нове вікно термінала.

![Новий термінал](https://user-images.githubusercontent.com/1130888/233666917-029247c7-9e6c-46de-b304-27473fd34517.png)

**Крок 8**

Запустіть workflow прикладу в новому терміналі.

```bash
php artisan app:workflow
```

**Крок 9**

Панель Waterline доступна за адресою https://[your-codespace-name]-80.preview.app.github.dev/waterline/dashboard.

![Панель Waterline](https://user-images.githubusercontent.com/1130888/233669600-3340ada6-5f73-4602-8d82-a81a9d43f883.png)

Waterline показує стійкий стан: чи почався workflow, який run поточний,
які типізовані події історії зафіксовані, які очікування відкриті та
які дії оператора доступні. Телеметрія worker окрема: затримка
опитування, тривалість завдань, налаштування exporter, власні метрики
застосунку та помилки процесу походять із журналів worker PHP або
endpoint метрик SDK зовнішнього worker.

| Інтерфейс | На що відповідає | Перевірка прикладу |
| --- | --- | --- |
| Waterline та експорт історії | Стійкий статус workflow, історія, повторні спроби, очікування, signal, update, помилки й дії оператора | Відкрийте `/waterline/dashboard` і експортуйте історію обраного run |
| Журнали worker | Помилки процесу worker черги PHP та рядки журналу застосунку | Переглядайте `storage/logs/laravel.log` під час роботи `php artisan queue:work` |
| Метрики SDK | Кількість запитів зовнішнього worker/клієнта, затримка опитування й тривалість завдань | Зчитайте endpoint Prometheus/OpenMetrics worker SDK |

Для worker Python встановіть додаткову підтримку Prometheus і
відкрийте метрики з його процесу:

```bash
pip install 'durable-workflow[prometheus]'
```

```python
from prometheus_client import start_http_server

from durable_workflow import Client, PrometheusMetrics, Worker

metrics = PrometheusMetrics()
start_http_server(9102)

async with Client("http://localhost:8080", token="secret", metrics=metrics) as client:
    worker = Worker(
        client,
        task_queue="default",
        workflows=[GreeterWorkflow],
        activities=[greet],
        metrics=metrics,
    )
    await worker.run()
```

Замініть `GreeterWorkflow` і `greet` на обробники workflow та activity,
зареєстровані цим worker.

Зчитуйте `:9102/metrics` для рядів `durable_workflow_worker_*` і
`durable_workflow_client_*`. Вони пояснюють продуктивність runtime
worker, а Waterline визначає зафіксовану історію workflow.

Екран деталей Waterline має дію «Export History» для обраного run.
Коли показаний поточний run екземпляра, кнопка використовує маршрут
експорту поточного run екземпляра. Деталі історичного run використовують
явний `/runs/{runId}/history-export`. Той самий пакет replay/налагодження
можна експортувати з термінала sample-app:

```bash
php artisan workflow:v2:history-export {workflow-instance-id} --run-id={workflow-run-id} --output=storage/app/workflow-history/example.json --pretty
```

Експорт містить контрольну суму цілісності SHA-256. Задайте
`DW_V2_HISTORY_EXPORT_SIGNING_KEY` і `DW_V2_HISTORY_EXPORT_SIGNING_KEY_ID`
у середовищі застосунку, якщо іншій системі потрібно перевіряти пакет
підписом HMAC.

Експортований блок `selected_run` містить `waits_projection_source`,
`timeline_projection_source`, `timers_projection_source` і
`lineage_projection_source`. Блок `links` також містить `projection_source`.
Розділи `links.parents` / `links.children` спочатку походять із типізованої
історії лінії походження обраного run. Зв’язки дочірніх workflow та
continue-as-new залишаються видимими в пакеті, навіть якщо змінювані
рядки зв’язків розійшлися під час локального експерименту. Коли рядок
лінії походження зберігається лише через старі змінювані дані сумісності,
пакет позначає його `history_authority = mutable_open_fallback` і
`diagnostic_only = true` без прихованого відновлення додаткових
метаданих зв’язків під час експорту.

### Потоки повідомлень AI workflow {#ai-workflow-message-streams}

Workflow з повторюваним вводом AI або людини мають використовувати
основний фасад потоків повідомлень v2 як шаблон написання:

```php
$reply = $this->inbox('ai.assistant')->receiveOne();

$this->outbox('ai.assistant')->sendReference(
    targetInstanceId: $this->workflowId(),
    payloadReference: $storedReplyReference,
    correlationId: $requestId,
);
```

Великі тіла запитів/відповідей залишайте у сховищі payload застосунку,
передаючи збережене посилання через потік. Нові приклади workflow
не повинні прямо записувати `workflow_messages`, `MessageStreamCursor`
або викликати `MessageService`. Стабільний контракт вхідної/вихідної
скриньки v2 наведено в [потоках повідомлень](/docs/features/message-streams).

**Крок 10**

Виконайте тести workflow та activity.

```bash
vendor/bin/phpunit
```

Тепер ви можете створювати й тестувати workflow.

### MCP-сервер AI-клієнта {#ai-client-mcp-server}

Sample App також надає сервер Laravel MCP за `/mcp/workflows`.
Це еталонний інтерфейс AI-клієнта Durable Workflow v2: він надає агентам
структуроване виявлення workflow, запуск, статус, вивід, недавню
типізовану історію та факти помилок без зчитування Waterline.

Докладний контракт endpoint та інструментів наведено в
[інтерфейсі workflow MCP](/docs/mcp-workflows). Ширший контракт
розробки за допомогою AI, зокрема маніфести LLM v2, коди завершення
CLI, експорти Waterline та довідники SDK, наведено в
[розробці за допомогою AI](/docs/ai-assisted-development).

Пакет Laravel MCP реєструє сервер у `routes/ai.php`. Відкриті ключі
workflow задані в `config/workflow_mcp.php`. Кожен запис може містити
клас workflow та метадані виявлення: опис, вимоги до облікових даних
і очікувані аргументи.

Типові інструменти:

| Інструмент | Призначення |
| --- | --- |
| `list_workflows` | Перелічує налаштовані ключі workflow, вимоги до облікових даних, значення статусу v2 і за потреби недавні run. |
| `start_workflow` | Запускає налаштований workflow v2 і повертає `workflow_id`, `run_id`, статус, бізнес-ключ і результат команди. |
| `get_workflow_result` | Опитує поточний або обраний run і повертає статус, вивід, метадані видимості й останній опис помилки. |
| `get_workflow_history` | Повертає обмежений кінець типізованої історії v2 та останні стійкі помилки для діагностики. |
| `diagnose_workflow` | Класифікує обраний run зі структурованими фактами, першопричиною, способом усунення й наступними діями. |
| `repair_workflow` | Запитує вбудовану команду відновлення v2 та повертає структурований результат зміни: прийнято, відмовлено або не потрібно. |

Типовий цикл агента:

```json
{"tool": "list_workflows", "arguments": {"show_recent": true, "limit": 5}}
{"tool": "start_workflow", "arguments": {"workflow": "simple", "business_key": "demo-001"}}
{"tool": "get_workflow_result", "arguments": {"workflow_id": "<workflow_id>"}}
{"tool": "get_workflow_history", "arguments": {"run_id": "<run_id>", "limit": 25}}
```

Використовуйте `simple` або `elapsed` для smoke-тестів без облікових
даних. Workflow `prism` відкритий як приклад AI, але потребує
`OPENAI_API_KEY` для завершення worker.
