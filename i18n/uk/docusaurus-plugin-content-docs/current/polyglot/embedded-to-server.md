---
sidebar_position: 1
title: Міграція з embedded до Server
description: Перехід Laravel embedded v2 на окремий Durable Workflow Server.
---

# Міграція з embedded до Server {#embedded-to-server-migration}

Це runbook для боку Server під час перенесення вбудованого розгортання Laravel
(`durable-workflow/workflow`) на Server. Вбудовану бібліотеку заморожено: вона
отримує виправлення безпеки, але не нові функції.

Почніть із посібника [Перехід із пакета Laravel](/docs/laravel-adoption/). Він
охоплює обидві відправні точки, Workflow v1 і embedded 2.0, а також зміни в
застосунку: встановлення PHP SDK і його мосту для Laravel, перенесення коду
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
- Імпорт runs embedded v2 у Server, зокрема й ще відкритих. Server відхиляє ті,
  які не може продовжити, і називає причину.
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
- Зупиніть embedded queue workers, перш ніж експортувати run, і закрийте в
  Laravel-застосунку кожен імпортований відкритий run, перш ніж знову їх запускати.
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
DW_AUTH_TOKEN=shared-secret
DW_WORKER_TOKEN=worker-secret
DW_OPERATOR_TOKEN=operator-secret
DW_ADMIN_TOKEN=admin-secret
```

Server вимагає `DW_AUTH_TOKEN`. Поводьтеся з ним як із токеном адміністратора.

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

Workers мають зареєструватися перед polling. Реєстрація оголошує runtime, task
queue та ключі типів, які worker може виконувати. У Laravel-застосунку команда
`php artisan durable-workflow:work` із мосту Laravel у PHP SDK сама виконує
реєстрацію та polling; див. [запуск
workers](/docs/laravel-adoption/#run-workers). Запит нижче показує ту саму
реєстрацію на рівні протоколу.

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

Потім запустіть workers для тих самих namespace і task queue. Workers Go, Python,
Rust і TypeScript однаково реєструються й виконують poll через свої SDK. Власні
workers можуть безпосередньо використовувати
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

Runs, які скоро завершаться, найпростіше залишити там, де вони є. Решту Server може
перейняти посеред виконання: run, який чекає на signal, timer чи activity, продовжується
там із тим самим workflow ID і тією самою історією. Для цього потрібен Server
3.75.0 або новіший.

Import або вдається повністю, або не відбувається взагалі. Server спочатку
перевіряє, чи може продовжити run. Якщо не може, він відхиляє import, називає
причину й нічого не зберігає.

### 1. Підготуйте worker на Server {#1-have-a-worker-ready-on-the-server}

Workflow та його activities уже мають бути перенесені й зареєстровані під тими
самими ключами типів, що й у embedded-застосунку (етапи A і C). Новий код має
виконувати ті самі кроки в тому самому порядку, що й старий.

Run, який почався до того, як його workflow отримав ключ типу, містить натомість
назву класу. Зареєструйте перенесений workflow під цією назвою:

```php
#[Workflow('App\\Workflows\\ProcessOrderWorkflow')]
```

### 2. Зупиніть embedded queue workers та експортуйте run {#2-stop-the-embedded-queue-workers-and-export-the-run}

Зупиніть queue workers, які виконують workflows та activities, і дайте їм
завершити поточну роботу. Потім експортуйте кожен run у Laravel-застосунку:

```bash
php artisan workflow:v2:history-export order-201 \
  --output=storage/workflow-history/order-201.json
```

```text
Exported workflow history for run [01mafzetvgjrkzhp9teac9mgnq] to [storage/workflow-history/order-201.json].
```

Експортуйте без приховування даних. Server відхиляє пакети з прихованими даними, бо
йому потрібні справжні вхідні дані й результати.

Доки не виконано крок 5, не надсилайте цьому run signals, updates чи скасування.
Вони не потраплять в експортований файл і будуть втрачені.

### 3. Спробуйте import {#3-try-the-import}

З `dry_run=true` Server перевіряє все й нічого не зберігає. `import_id` — це назва,
яку ви самі обираєте для цієї міграції. Імпортований run зберігає її.

```bash
curl -X POST "$SERVER/api/workflows/import/embedded-v2?dry_run=true&import_id=orders-cutover" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "X-Namespace: production" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  --data-binary @storage/workflow-history/order-201.json
```

Відповідь — `200` із `"eligible": true` або `422` із причинами:

```json
"eligibility": {
  "eligible": false,
  "errors": [
    {
      "rule": "open_run.condition_wait",
      "message": "The open run waits, or has waited, on a condition, and this Server can't continue such a run. Let the run finish in the source application, then import it."
    }
  ],
  "warnings": []
}
```

### 4. Імпортуйте run {#4-import-the-run}

Надішліть той самий запит без `dry_run=true`:

```bash
curl -X POST "$SERVER/api/workflows/import/embedded-v2?import_id=orders-cutover" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "X-Namespace: production" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  --data-binary @storage/workflow-history/order-201.json
```

Відповідь — `201`. Якщо надіслати той самий файл ще раз, відповідь буде `200` з
`already_imported`, і нічого не зміниться.

### 5. Закрийте run у Laravel-застосунку {#5-close-the-run-in-the-laravel-application}

Import не змінює embedded-копію. Без цього кроку обидві сторони продовжили б run і
викликали б його activities двічі. Перш ніж знову запускати queue workers, примусово
завершіть (terminate) кожен імпортований run, який ще був відкритий:

```php
use Workflow\V2\WorkflowStub;

WorkflowStub::load('order-201')->terminate('Imported into the Server');
```

Відтепер надсилайте signals, queries, updates і скасування цього run до Server.

### 6. Перевірте, що run продовжується {#6-check-that-the-run-goes-on}

```bash
curl "$SERVER/api/workflows/order-201" \
  -H "Authorization: Bearer $OPERATOR_TOKEN" \
  -H "X-Namespace: production" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2"
```

`status` показує, на якому етапі run. В імпортованого run `engine_source` дорівнює
`embedded_v2_import`, а `import_id` — це обрана вами назва. Timer зберігає
визначений раніше час спрацювання. Якщо він минув під час перенесення, workflow продовжується одразу.

### Runs, які Server не переймає {#runs-that-the-server-doesnt-take-over}

Дайте цим runs завершитися в Laravel-застосунку. Щойно run завершено, ці обмеження
більше не діють, і його можна імпортувати, щоб зберегти історію.

| Відкритий run | `rule` у відповіді |
| --- | --- |
| чекає або вже чекав на умову (`await` із closure) | `open_run.condition_wait` |
| запустив дочірній workflow або сам є дочірнім | `open_run.child_workflow`, `open_run.child_of_parent` |
| чекає на signal з обмеженням часу або даремно на нього чекав | `open_run.signal_timeout` |
| чекає через `select()` на перший із кількох результатів | `open_run.selection` |
| має паралельну групу з іншими учасниками, ніж activities і timers, або групу в групі | `open_run.group_member`, `open_run.nested_group` |
| має обмеження часу для всього workflow | `open_run.workflow_timeout` |
| уже виконує очищення після скасування | `open_run.cancellation_delivered` |
| має скасований timer | `open_run.timer_cancelled` |
| використовує потік повідомлень | `open_run.message_stream` |
| прийняв update, який workflow ще не застосував | `open_run.update_not_applied` |
| має невдалий workflow task або activity task | `open_run.task_failed` |
| прив'язаний до маркера сумісності worker | `open_run.compatibility` |

Ці випадки ви можете вирішити самі:

| `rule` у відповіді | Що робити |
| --- | --- |
| `tasks.leased_task_present` | Під час експорту queue worker ще мав task. Зупиніть workers, дочекайтеся завершення task і експортуйте ще раз. |
| `bundle.redacted_payloads` | Експортуйте ще раз без приховування даних. |
| `bundle.integrity_failed` | Файл змінено після експорту. Експортуйте ще раз. |
| `workflow.non_terminal_not_current` | Workflow має новіший run. Експортуйте його. |
| `workflow.source_runtime_unsupported` | Файл походить із Server або з Workflow v1. Імпортувати можна лише runs embedded-пакета 2.0. |

## Етап F: додавання polyglot workers {#phase-f-add-polyglot-workers}

Коли сімейство workflow працює через Server, додайте Go, Python, Rust,
TypeScript чи власні workers, зареєструвавши ті самі namespace, task queue та ключі типів.
Кожен публічний payload v2 використовує `avro`.
Зберігайте вхідні дані й результати activity мовно-незалежними:
масиви, об'єкти, рядки, числа, булеві значення та null.

Використовуйте настанову для [Go](/docs/polyglot/go), [Python](/docs/polyglot/python),
[Rust](/docs/polyglot/rust) або [TypeScript](/docs/polyglot/typescript).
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
- [ ] Runs для import експортовано, коли embedded queue workers були зупинені,
  і Server приймає їх із `dry_run=true`.
- [ ] Кожен імпортований відкритий run примусово завершено (terminate) в Laravel-застосунку.
- [ ] Імпортовані runs показують `engine_source: embedded_v2_import` і ваш `import_id`.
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
| Import відповідає `422` | Server не може продовжити цей run, або експорт непридатний | Знайдіть `rule` в [етапі E](#phase-e-import-eligible-embedded-v2-runs) |
| Імпортований run видно, але нічого не відбувається | Жоден worker не зареєстрував тип цього run у його task queue | Порівняйте `workflow_type` і `task_queue` цього run із `GET /api/workers` |
| Activity виконалася двічі після import | Embedded-копія ще була відкрита, коли її queue workers запустилися знову | Примусово завершіть (terminate) імпортований run у Laravel-застосунку, див. [етап E](#phase-e-import-eligible-embedded-v2-runs) |

## Пов'язані настанови {#related-guides}

- [Перехід із пакета Laravel](/docs/laravel-adoption/)
- [Налаштування Server](/docs/polyglot/server)
- [PHP SDK](/docs/polyglot/php)
- [Змінні середовища SDK](/docs/polyglot/sdk-environment)
- [Worker-протокол](/docs/polyglot/worker-protocol)
