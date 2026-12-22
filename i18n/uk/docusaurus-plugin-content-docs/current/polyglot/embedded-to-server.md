---
sidebar_position: 1
title: Міграція з embedded до Server
description: Перехід Laravel embedded v2 на окремий Durable Workflow Server.
---

# Міграція з embedded до Server {#embedded-to-server-migration}

Це runbook для боку Server під час перенесення вбудованого розгортання Laravel
(`durable-workflow/workflow`) у сервісний режим. Вбудовану бібліотеку заморожено:
вона отримує виправлення безпеки, але не нові функції.

Почніть із посібника [Перенесення застосунку Laravel у сервісний режим](/docs/laravel-adoption/).
Він охоплює обидві відправні точки, Workflow v1 і embedded 2.0, а також зміни
в застосунку: встановлення PHP SDK і його мосту для Laravel, перенесення коду
workflow та activity, план drain, cutover і відкату. Ця сторінка описує деталі
на боці Server: розгортання Server поруч із застосунком, перевірку реєстрації
workers, спрямування нових запусків та імпорт допустимих runs embedded 2.0.
Застосунок v1 переходить так само, але його наявні runs v1 завершуються на v1:
їх не можна імпортувати.

Міграція є шляхом інтеграції, а не переміщенням бази даних на місці.
Окремий Server відповідає за нові запуски площини керування, durable-історію,
schedules, реєстрацію workers і доставку tasks через HTTP.
Workers вашого застосунку й далі відповідають за код workflow та activity.

<div
  data-public-payload-codec-contract="avro-only"
  data-payload-codec="avro"
  data-authority-manifest="https://durable-workflow.github.io/sdk-neutrality-contract.json"
  data-legacy-v1-import-drain="internal">
  Durable Workflow має один публічний codec payload: <code data-payload-codec-field="codec">avro</code>.
  JSON є транспортом HTTP-документа, а не codec durable payload. PHP-only readers v1
  залишаються внутрішньою частиною import/drain і не можуть використовуватися
  для нових runs v2. Дивіться <a href="/docs/polyglot/avro-value-protocol/">протокол Avro Value</a>.
</div>

Ця настанова описує самостійно розгорнуту міграцію.

## Поточні межі {#current-boundary}

Зараз підтримується:

- Запуск нових workflows через API площини керування Server або CLI.
- Реєстрація Go, PHP, Python, Rust, TypeScript чи власних HTTP workers на Server.
- Polling та завершення workflow й activity tasks через worker-протокол.
- Імпорт допустимих exports історії embedded v2 у Server як стан workflow,
  керований Server.
- Експорт історії закритих runs embedded v2 або Server v2 для аудиту,
  налагодження та передачі до архіву.
- Спостереження за керованими Server workflows через API Server, CLI
  та SDK, які читають стан Server, або через
  [UI Waterline у складі Server](/docs/monitoring#built-in-waterline)
  (3.52.1 і новіші), який можна ввімкнути. Пакет Waterline в початковому
  Laravel-застосунку продовжує читати лише стан того embedded runtime.

Зараз не підтримується як автоматична операція:

- Переміщення runs v1 до Server.
- Replay історії v1 workers, що не використовують PHP.

Плануйте cutover так, щоб runs v1 завершилися там, де почалися.
Runs embedded v2 можна завершити на місці або перемістити
через процедуру import нижче.

## Контракт режимів розгортання {#deployment-mode-contract}

Закріплене порівняння embedded і service наведено в
[режимах розгортання](/docs/polyglot/deployment-modes).
Ця настанова додає до спільного контракту чотири правила cutover:

- Наявні embedded runs продовжують виконання там, де почалися.
- Нові керовані Server runs використовують сталі ключі типів, назви
  namespaces, task queues і контракт payload Avro від першого cutover.
- Signals, queries, updates, repair, cancel, terminate та archive
  мають спрямовуватися до runtime, який володіє цільовим run.
- Кожне розгортання Waterline має залишатися підключеним до runtime
  та namespace, які спостерігає. Воно не об'єднує embedded і Server runs.

## Інваріанти cutover {#cutover-invariants}

Зберігайте ці правила протягом усієї міграції:

- Налаштуйте Server як явну віддалену залежність: задайте base URL,
  namespace, task queue та облікові дані прямо замість виведення
  їх із локальних налаштувань Laravel-застосунку.
- Зберігайте сталі workflow IDs, правила вибору run, ключі типів workflow/activity,
  тег codec payload (`avro`) та маркери сумісності в обох runtimes.
- Спрямовуйте signals, queries, updates, repair, cancel, terminate та archive
  до runtime, який володіє цільовим run.
- Перед імпортом embedded run призупиніть embedded workers на час експорту
  спокійного стану без leased workflow/activity tasks і активної спроби activity.
- Мовна незалежність є частиною контракту міграції: керовані Server workflows
  використовують сталі aliases і закріплену schema Avro Value замість
  PHP-only назв класів чи форматів payload.

## Етап A: підготовка embedded v2 {#phase-a-prepare-embedded-v2}

Перед розгортанням Server переведіть embedded-застосунок на мовно-незалежні
контракти. Це зменшує обсяг змін коду під час cutover.

1. Визначте сталі ключі типів workflow та activity.

   ```php
   // config/workflows.php
   'v2' => [
       'types' => [
           'workflows' => [
               'orders.process' => App\Workflows\ProcessOrderWorkflow::class,
           ],
           'activities' => [
               'orders.reserve-inventory' => App\Activities\ReserveInventory::class,
               'orders.capture-payment' => App\Activities\CapturePayment::class,
           ],
       ],
   ],
   ```

2. Використовуйте ці ключі на кожній зовнішній межі.

   Клієнти Server надсилають `workflow_type: "orders.process"`, а workers
   реєструють `supported_workflow_types` / `supported_activity_types`
   із тими самими рядками. Не робіть PHP FQCNs durable-публічним контрактом.

3. Використовуйте контракт payload Avro v2.

   ```php
   // config/workflows.php
   'serializer' => 'avro',
   ```

   Avro обов'язковий для нових embedded і керованих Server workflows v2.
   Старий PHP reader можна залишити лише всередині import/drain v1,
   поки завершуються старі runs v1.

4. Виберіть назви namespace і task queue.

   Виберіть назви, які залишатимуться сталими протягом переходу з embedded до Server:

   ```bash
   export DURABLE_WORKFLOW_NAMESPACE=production
   export DURABLE_WORKFLOW_TASK_QUEUE=orders
   ```

5. Вирішіть, чи потрібні маркери сумісності.

   Розгортання з одним fleet може не задавати сумісність.
   Стандартні механізми rollout v2: canary, drain, rollback і replay-debug,
   діють у межах одного сталого контракту v2. Окремого шляху інтеграції
   «mixed-fleet v2» немає. Якщо під час переходу embedded до Server
   з'являється вікно різних builds, установіть `DW_V2_CURRENT_COMPATIBILITY`
   і `DW_V2_SUPPORTED_COMPATIBILITIES` до cutover, щоб новий build
   не отримував runs несумісного build протягом цього вікна.

## Етап B: розгортання Server поруч із embedded {#phase-b-deploy-the-server-beside-embedded}

Запустіть окремий Server поруч із Laravel-застосунком,
поки застосунок продовжує обробляти наявні embedded runs. Розгорніть його
з опублікованого образу, як описано в
[посібнику з власного Server](/docs/polyglot/server/#published-image--compose).
Для локальної розробки достатньо одного `DW_AUTH_TOKEN`.
У спільних середовищах використовуйте облікові дані з окремими ролями:

```bash
DW_AUTH_DRIVER=token
DW_WORKER_TOKEN=worker-secret
DW_OPERATOR_TOKEN=operator-secret
DW_ADMIN_TOKEN=admin-secret
```

Перевірте discovery і створіть namespace:

```bash
export SERVER=http://localhost:8080
export ADMIN_TOKEN=admin-secret
export OPERATOR_TOKEN=operator-secret

curl "$SERVER/api/health"

curl "$SERVER/api/cluster/info" \
  -H "Authorization: Bearer $OPERATOR_TOKEN"

curl -X POST "$SERVER/api/namespaces" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{"name":"production","description":"Production workflows","retention_days":30}'
```

Server відхиляє запити площини керування без
`X-Durable-Workflow-Control-Plane-Version: 2`.
Workers використовують окремий заголовок
`X-Durable-Workflow-Protocol-Version: 1.0`.

## Етап C: підключення workers {#phase-c-connect-workers}

Workers мають зареєструватися перед polling.
Реєстрація оголошує runtime, task queue та ключі типів,
які worker може виконувати. У Laravel-застосунку команда
`php artisan durable-workflow:worker` із мосту Laravel у PHP SDK сама виконує
реєстрацію та polling; див.
[запуск workers сервісного режиму](/docs/laravel-adoption/#run-workers).
Запит нижче показує ту саму реєстрацію на рівні протоколу.

```bash
export WORKER_TOKEN=worker-secret

curl -X POST "$SERVER/api/worker/register" \
  -H "Authorization: Bearer $WORKER_TOKEN" \
  -H "X-Namespace: production" \
  -H "X-Durable-Workflow-Protocol-Version: 1.0" \
  -H "Content-Type: application/json" \
  -d '{
    "worker_id": "orders-php-1",
    "task_queue": "orders",
    "runtime": "php",
    "sdk_version": "<installed-sdk-version>",
    "supported_workflow_types": ["orders.process"],
    "supported_activity_types": [
      "orders.reserve-inventory",
      "orders.capture-payment"
    ],
    "max_concurrent_workflow_tasks": 10,
    "max_concurrent_activity_tasks": 50
  }'
```

Потім запустіть workers у Server mode для тих самих namespace і task queue.
Workers Go, Python і Rust дотримуються того самого контракту реєстрації та poll
через свої SDK. Власні workers можуть безпосередньо використовувати
[worker-протокол](/docs/polyglot/worker-protocol).

Перевірте огляд стану перед cutover:

```bash
curl "$SERVER/api/workers" \
  -H "Authorization: Bearer $OPERATOR_TOKEN" \
  -H "X-Namespace: production" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2"

curl "$SERVER/api/task-queues/orders" \
  -H "Authorization: Bearer $OPERATOR_TOKEN" \
  -H "X-Namespace: production" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2"
```

## Етап D: спрямування нових запусків до Server {#phase-d-route-new-starts-to-the-server}

Переводьте по одному сімейству workflow. Залишайте embedded-застосунок
і queue workers активними для старих runs до їхнього завершення.

Спочатку запустіть shadow workflow:

```bash
curl -X POST "$SERVER/api/workflows" \
  -H "Authorization: Bearer $OPERATOR_TOKEN" \
  -H "X-Namespace: production" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{
    "workflow_id": "orders-shadow-1001",
    "workflow_type": "orders.process",
    "task_queue": "orders",
    "input": [{"order_id":"1001","mode":"shadow"}]
  }'
```

Спостерігайте за run:

```bash
curl "$SERVER/api/workflows/orders-shadow-1001" \
  -H "Authorization: Bearer $OPERATOR_TOKEN" \
  -H "X-Namespace: production" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2"
```

Після успішної перевірки shadow-сценарію переведіть production-ініціатора
з `WorkflowStub::start()` на клієнт PHP SDK
(`LaravelWorkflowClientInterface` у Laravel), CLI або HTTP API.
Залиште signals, queries, updates, cancel і terminate спрямованими
до runtime, який почав workflow. Embedded workflow має отримувати
embedded-команди, а workflow Server — команди площини керування Server.

## Етап E: імпорт допустимих runs embedded v2 {#phase-e-import-eligible-embedded-v2-runs}

:::warning Перед імпортом перевірте, на що чекає run

У Server 3.73.0 і раніших версіях import приймає деякі відкриті runs, які Server потім не може продовжити.

- Можна імпортувати завершені runs і відкриті runs, які чекають лише на signal або timer.
- Якщо run має заплановану activity або потребує updates, дайте йому завершитися в початковому застосунку. Після import ця activity ніколи не виконується, а PHP worker, який її отримує, завершує роботу, і так після кожного перезапуску. Server відхиляє кожен update до імпортованого run.
- Import — це HTTP-запит `POST /api/workflows/import/embedded-v2`, а не команда Artisan.

:::

Використовуйте export історії як формат імпорту.
Embedded runtime залишається джерелом істини для набору.
Server перевіряє його, записує durable-рядки в одній транзакції
та відновлює з них свої projections.

Допустимість:

- Schema набору має бути `durable-workflow.v2.history-export`
  із `schema_version: 2`.
- Початковий run має належати embedded v2, а export має містити
  `workflow.source_runtime: "embedded"`. Історія v1 не входить до області.
- Нетермінальний run має бути поточним embedded run.
- Термінальний run має містити `history_complete: true`.
- Набори з redaction відхиляються.
- Leased workflow tasks, leased activity tasks та активні спроби activity
  відхиляються. Призупиніть workers або дочекайтеся спливу leases
  й експортуйте знову.

Правила джерела істини import:

- `history_events` копіюються як авторитетний журнал replay та аудиту.
- Ідентичність workflow, payload, команди, signals, updates, tasks,
  виконання activities, timers, помилки й зв'язки lineage відновлюються з набору.
- Projections зведень, waits, timers, timeline та lineage Server відновлюються
  після import. Рядки projection не є джерелом повноважень import.
- Незавершені workflow tasks залишаються доступними для claim сумісним workers Server.
- Незавершені виконання activity та готові activity tasks залишаються
  доступними для claim сумісним activity workers Server.
- Незавершені timers зберігають timestamp `fire_at` і доступні
  для repair/recovery timers Server.

Помилки та rollback:

- Import повністю виконується або не виконується в одній транзакції бази.
- Якщо процес завершується або перевірка не проходить до commit,
  на Server не залишається часткового стану run.
- Повторний import того самого набору ідемпотентний за `run_id` та `dedupe_key`.
- Якщо інший run Server уже володіє тим самим `run_id`, import відхиляється.

Огляд та аудит:

- Імпортовані runs надають `engine_source: embedded_v2_import`
  у списках і деталях Server.
- Durable-рядок run записує `import_source=embedded_v2`, `import_id`,
  `import_dedupe_key`, `import_contract_version` та `imported_at`.

Процедура оператора:

Для runs embedded v2:

```bash
php artisan workflow:v2:history-export order-123 \
  --output=storage/workflow-history/order-123.json \
  --pretty
```

Виконайте dry run import на Server:

```bash
curl -X POST "$SERVER/api/workflows/import/embedded-v2?dry_run=true&import_id=orders-cutover-2026-05-05" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "X-Namespace: production" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  --data-binary @storage/workflow-history/order-123.json
```

Імпортуйте набір:

```bash
curl -X POST "$SERVER/api/workflows/import/embedded-v2?import_id=orders-cutover-2026-05-05" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "X-Namespace: production" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  --data-binary @storage/workflow-history/order-123.json
```

Для керованих Server runs, які потрібно лише зберегти або перевірити:

```bash
curl "$SERVER/api/workflows/order-123/runs/$RUN_ID/history/export" \
  -H "Authorization: Bearer $OPERATOR_TOKEN" \
  -H "X-Namespace: production" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  > order-123-history.json
```

Архівуйте термінальні runs Server після export, щоб
виключити їх з retention pruning:

```bash
curl -X POST "$SERVER/api/workflows/order-123/archive" \
  -H "Authorization: Bearer $OPERATOR_TOKEN" \
  -H "X-Namespace: production" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{"reason":"history exported to archive storage"}'
```

## Етап F: додавання polyglot workers {#phase-f-add-polyglot-workers}

Коли сімейство workflow працює через Server, додайте Go, Python, Rust
чи власні workers, зареєструвавши ті самі namespace, task queue та ключі типів.
Кожен публічний payload v2 використовує `avro`.
Зберігайте вхідні дані й результати activity мовно-незалежними:
масиви, об'єкти, рядки, числа, булеві значення та null.

Використовуйте [настанову Go SDK](/docs/polyglot/go), [настанову Python SDK](/docs/polyglot/python)
або [настанову Rust SDK](/docs/polyglot/rust).
Для прямих HTTP-реалізацій використовуйте
[довідник worker-протоколу](/docs/polyglot/worker-protocol).

## Перевірка cutover {#cutover-checklist}

- [ ] Runs v1 завершені або навмисно залишені на рушії v1.
- [ ] Embedded v2 використовує сталі ключі типів, а не PHP FQCNs, на зовнішніх межах.
- [ ] Кожен новий workflow v2 використовує єдиний публічний codec `avro`.
- [ ] `/api/health` та `/api/cluster/info` Server доступні й успішні з мережі розгортання.
- [ ] Цільовий namespace існує на Server.
- [ ] Workers реєструють очікувану task queue та підтримувані ключі типів.
- [ ] Shadow workflow запускається, отримується worker і досягає очікуваного стану.
- [ ] Оператори можуть перелічити workflows, оглянути task queues і реєстрації workers.
- [ ] Старі embedded-ініціатори призупинені чи переведені, щоб однакові бізнес-ключі
  не починалися в обох runtimes.
- [ ] Вибрані для import runs embedded v2 експортовані зі спокійного embedded runtime
  та проходять `POST /api/workflows/import/embedded-v2?dry_run=true`.
- [ ] Імпортовані runs показують `engine_source: embedded_v2_import`
  та очікуваний `import_id` у деталях і списках Server.
- [ ] Закриті старі runs, яким потрібне лише зберігання, експортовані до durable-сховища.

## Діагностика {#troubleshooting}

| Симптом | Імовірна причина | Виправлення |
| --- | --- | --- |
| `missing_control_plane_version` | Клієнт викликав маршрут площини керування без заголовка v2 | Надсилайте `X-Durable-Workflow-Control-Plane-Version: 2` |
| `missing_protocol_version` | Worker викликав маршрут worker без заголовка worker-протоколу | Надсилайте `X-Durable-Workflow-Protocol-Version: 1.0` |
| `namespace_not_found` | Namespace не створений на Server | Створіть його через `POST /api/namespaces` |
| Polls worker не повертають task | Task queue, ключ типу, namespace чи маркер сумісності не збігається | Порівняйте payload запуску workflow, реєстрацію worker та огляд task queue |
| Worker не на PHP не може декодувати payload v1 | Run містить PHP-native історію v1 | Залиште run на внутрішньому PHP import/drain v1. Не спрямовуйте його до worker v2 |
| Старий workflow не відповідає на signal/query/update Server | Run почався в embedded mode | Надсилайте команди через embedded-застосунок до завершення run |
| Import відхиляє `tasks.leased_task_present` | Embedded export містить leased task | Призупиніть embedded workers, дочекайтеся звільнення чи завершення leases та експортуйте знову |
| Import повертає `already_imported` | Ті самі `run_id` і `dedupe_key` уже присутні на Server | Вважайте повторення успішним і перевірте run Server |
| Імпортований run видимий, але не отримує claim | Ключ типу worker, task queue, namespace чи маркер сумісності не відповідає імпортованому рядку | Порівняйте звіт import, деталі run і реєстрацію worker |

## Пов'язані настанови {#related-guides}

- [Перенесення застосунку Laravel у сервісний режим](/docs/laravel-adoption/)
- [Налаштування Server](/docs/polyglot/server)
- [PHP SDK](/docs/polyglot/php)
- [Змінні середовища SDK](/docs/polyglot/sdk-environment)
- [Worker-протокол](/docs/polyglot/worker-protocol)
