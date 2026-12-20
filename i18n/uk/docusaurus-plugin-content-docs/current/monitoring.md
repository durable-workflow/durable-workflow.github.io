---
sidebar_position: 12
tags:
  - observability
  - operations
  - Waterline
keywords:
  - Waterline
  - моніторинг workflow
  - стійка історія
  - телеметрія runtime
  - доступні дії waterline
  - суто діагностичні докази
  - стан відновлення
---

# Моніторинг {#monitoring}

[Waterline](https://github.com/durable-workflow/waterline) — UI та API
оператора для стану workflow.

Waterline існує у трьох формах:

- **У складі Server.** Server 3.52.1 і новіші обслуговують Waterline на
  власному порту, якщо задати `DW_WATERLINE_ENABLED=true`. Саме так
  Waterline запускають із [власним Server](./polyglot/server.md). Див.
  [У складі Server](#built-in-waterline).
- **Сервісний образ** `durableworkflow/waterline` читає стан окремого
  Server через PHP SDK. Його **визнано застарілим** починаючи з Server
  3.52.1; виправлення безпеки він отримує до 2027-06-30. Перейдіть на UI у
  складі Server за [посібником із переходу](./waterline-migration.md).
- **Пакет Composer** працює всередині наявного Laravel-застосунку з вбудованим
  рушієм і читає стійкий стан цього застосунку в процесі. Пакет 2.x
  заморожено: він і далі підтримується й отримує виправлення безпеки, але не
  отримує нових функцій, і для наявних користувачів нічого не прибирають. Щоб
  перенести застосунок і його run на Server, виконайте кроки зі сторінки
  [Перенесення застосунку Laravel у сервісний режим](./laravel-adoption.md).

Вбудований пакет і сервісний образ надають той самий UI Waterline та
сімейства маршрутів оператора `/waterline/api/...`. UI у складі Server
натомість читає власний API Server. Жодна з форм не об’єднує стан runtime:
кожне подання обмежене run свого runtime та простору імен. Для операцій
власного Server його API, CLI та операторські інтерфейси SDK доступні
незалежно від того, чи ввімкнено Waterline. Використовуйте
[довідник Server API](./polyglot/server-api-reference.md) для власних
маршрутів Server і [довідник API оператора Waterline](./waterline-operator-api.md)
для маршрутів пакета та контрактів відповідей.

Durable Workflow має дві площини спостереження:

| Площина | Джерело істини | Типові питання |
| --- | --- | --- |
| Стійкий стан | База даних workflow та API runtime-власника, проєкції Waterline й експорт історії | Чи почався workflow? Який run поточний? Які signal, update, timer, activity, повторна спроба або помилка зафіксовані? Яка дія оператора зараз безпечна? |
| Телеметрія worker/runtime | Журнали worker черг, реєстратори метрик SDK, endpoint Prometheus/OpenMetrics і трасування застосунку | Чи worker опитують черги? Скільки тривають завдання? Чи налаштований exporter? Чи власні метрики застосунку вийшли з процесу worker? |

Waterline навмисно не замінює метрики worker.
Власні метрики, записані кодом activity або worker, зчитуйте з endpoint
телеметрії worker. Використовуйте Waterline для зіставлення такого
сигналу runtime зі стійкою історією workflow та поточним станом run.

Налаштування worker і клієнтів також відокремлене від інтерфейсу оператора.
Під час підключення клієнтів застосунку та worker до runtime-власника
простору імен використовуйте
[Go SDK API](https://pkg.go.dev/go.durable-workflow.com/sdk), згенеровані
[PHP SDK API](https://php.durable-workflow.com/api/),
[Python SDK API](https://python.durable-workflow.com/) або
[Rust SDK API](https://rust.durable-workflow.com/) разом із мовними
посібниками.

Коли телеметрія worker показує повторні claims, змагання пізніх завершень
або застряглі оренди, читайте
[гарантії виконання й ідемпотентність](./constraints/execution-guarantees.md)
разом із цим посібником. Контракт розрізняє невизначеність транспорту
щонайменше один раз і повторні стійкі результати, щоб схожі на дублікати
докази не призвели до неправильного операційного висновку.

Go SDK передає ті самі спільні інструменти клієнта й worker до `metrics.Recorder`, а його окремий модуль `otel` адаптує їх до meter OpenTelemetry. Див. [метрики й журналювання Go](./polyglot/go.md#metrics).

Rust SDK **4.7.0 або новіший** надає змінні recorder метрик і необов’язковий adapter `metrics-prometheus`. Типово це no-op; scrape endpoint і життєвий цикл exporter належать застосунку. Див. [налаштування Rust та опублікований приклад](./polyglot/rust.md#rust-sdk-metrics): точні назви, обмежені теги й межі спостережень процесу.

## Трасування OpenTelemetry {#opentelemetry-tracing}

Пов’язуйте запити застосунку, завдання workflow та спроби activity між процесами за допомогою необов’язкового трасування OpenTelemetry. Виберіть налаштування для середовища виконання, яке керує вашими запусками.

### Наявні застосунки з вбудованим Laravel {#embedded-tracing}

Щоб пов'язати журнали застосунку із запуском workflow та спробою activity,
налаштуйте [необов'язкову інтеграцію трасування для вбудованого режиму (англійською)](https://github.com/durable-workflow/workflow/blob/main/docs/embedded-tracing.md).
Вона зберігає контекст W3C між worker черги, повторними спробами й відновленням
та використовує провайдер OpenTelemetry і канали журналювання Laravel вашого
застосунку. Посібник пояснює, як увімкнути трасування, додати tap журналів,
виконати міграції схеми й обмежити експорт. Перед розгортанням перегляньте
діаграму span і матрицю можливостей runtime та SDK.

Щоб натомість трасувати ті самі запуски на Server, переведіть застосунок у сервісний режим за посібником [Перенесення застосунку Laravel у сервісний режим](./laravel-adoption.md), а потім виконайте кроки з розділу [Трасування в сервісному режимі](#service-mode-tracing).

### Трасування в сервісному режимі {#service-mode-tracing}

Налаштуйте провайдер, семплювання, пропагатори та обмежений експорт перед увімкненням телеметрії SDK. Використовуйте [посібник із трасування Go](./polyglot/go.md#tracing), [посібник PHP](https://php.durable-workflow.com/operate/tracing/), [посібник Python](https://python.durable-workflow.com/telemetry/) або [API Rust](https://rust.durable-workflow.com/durable_workflow/telemetry/) англійською.

| Runtime | Межа поширення контексту |
| --- | --- |
| Server | Якщо задано [`DW_OBSERVABILITY_CONTEXT_ENABLED=true`](./polyglot/server-config-reference.md#native-server-3x), Server приймає W3C `traceparent` викликача під час старту workflow, сигналу, оновлення й скасування та передає його в опитуваннях workflow і activity, які це явно запитують. Він заявляє `observability_context` у можливостях worker відповіді `GET /api/cluster/info`. Він не зберігає `tracestate` чи baggage і не заявляє цю можливість, коли автентифікацію вимкнено. |
| SDK Go | Spans задач і спроб на вибір через interceptor трасування модуля `otel` (`v0.4.0`). Клієнт передає явно вказаний батьківський trace W3C (`tracecontext.WithTraceParent`), журнали activity і workflow містять ID трас run, а експериментальний хук `worker.Config.StartWorkflowTrace` передає контекст трасування кожного claim workflow трасувальнику застосунку. |
| SDK PHP, Python і Rust | Необов'язкові spans задач/спроб і кореляція логів у межах виконання. Надійне поширення контексту виклику вимагає точної заявленої можливості сервера. Відсутня або некоректна можливість дає незалежні траси задач. |

Ідентифікатори trace, run, активності, спроби та запиту залишаються окремими. Baggage обмежений списком дозволених ключів, порожнім за замовчуванням; links не містять baggage. Провайдери й експортери належать застосунку. Раптова зупинка може втратити телеметрію; replay не гарантує експорт рівно один раз. Для бізнес-результатів використовуйте надійну історію.

## Подання Waterline {#waterline-views}

### Панель огляду {#dashboard-view}

![Панель Waterline](https://raw.githubusercontent.com/durable-workflow/waterline/refs/heads/main/docs/screenshots/dashboard.png)

Панель показує поточні підсумки, лічильники недавніх run і загальні
метрики, щоб одразу побачити рух, затримку чи помилки роботи.

Використовуйте [операційні межі оператора](./operator-operating-envelope.md)
для контракту розгортання й операційного посібника: які діагностичні
факти блокують трафік, які є рекомендаційними, як факти здоров’я черг
поділені між Waterline і телеметрією worker, як перевіряти відновлення
проєкцій, експорт та архівування.

### Подання workflow {#workflow-view}

![Деталі workflow Waterline](https://raw.githubusercontent.com/durable-workflow/waterline/refs/heads/main/docs/screenshots/workflow-detail.png)

Деталі workflow показують стійку часову шкалу одного run: activity,
signal, timer і дочірні workflow в порядку подій, кожен із входами,
виходами й часом.

## Завислі запуски {#stuck-runs}

Кожен відкритий запуск має `liveness_state`, який показує, на що він чекає, і речення в `liveness_reason`. Обидва поля є в деталях запуску, рядках списків і експорті історії.

| Стан | Значення |
| --- | --- |
| `workflow_task_ready`, `activity_task_ready`, `timer_task_ready` | Завдання готове для воркера. |
| `workflow_task_leased`, `activity_task_leased`, `timer_task_leased` | Завдання утримує воркер. |
| `workflow_task_claim_failed`, `activity_task_claim_failed`, `timer_task_claim_failed` | Воркер спробував взяти завдання й отримав відмову, наприклад через перевірку можливостей бекенду. |
| `workflow_task_waiting_for_compatible_worker`, `activity_task_waiting_for_compatible_worker`, `timer_task_waiting_for_compatible_worker` | Жоден зареєстрований воркер не сумісний із запуском. |
| `timer_scheduled` | Чекає на таймер. |
| `waiting_for_signal`, `waiting_for_condition`, `waiting_for_child` | Чекає на сигнал, зміну умови або дочірній workflow. |
| `activity_running_without_task` | Активність виконується без відкритого завдання. Відновлення чекає, щоб робота не виконалася двічі. |
| `workflow_replay_blocked` | Завдання workflow не може відтворити записану історію, наприклад після несумісної зміни коду. Запуск лишається відкритим, доки код не виправлено. |
| `repair_needed` | Запуск не має надійного способу продовжити, наприклад після простроченої оренди, невдалої доставки або відсутнього завдання. Сюди входять і завдання workflow у сервісному режимі, які воркери раз у раз провалюють. |
| `closed` | Запуск закрито. |

### Фільтр проблем із завданнями {#task-problem-filter}

Запуски з проблемами в завданнях workflow мають `task_problem = true`. Фільтруйте списки за `task_problem` (Task Problem у Waterline). `task_problem_badge.code` вказує вид:

- `replay_blocked` (Task Failure): завдання workflow не може відтворитися.
- `active` (Task Problem): роботи завдання workflow бракує, вона повторюється або зараз не може бути доставлена.
- `history` (Task History): раніше запуск потребував відновлення завдання workflow або відтворення.

### Метрики та стан {#stuck-run-metrics}

Вбудовані операторські метрики (`operator_metrics` у статистиці Waterline) рахують відкриті запуски в кожному проблемному стані. Закриті запуски не враховуються.

| Поле | Значення |
| --- | --- |
| `operator_metrics.runs.replay_blocked` | Відкриті запуски в `workflow_replay_blocked`. |
| `operator_metrics.runs.oldest_replay_blocked_at`, `operator_metrics.runs.max_replay_blocked_age_ms` | Останнє оновлення найдавнішого заблокованого запуску та його вік. |
| `operator_metrics.runs.repair_needed`, `operator_metrics.runs.oldest_repair_needed_at`, `operator_metrics.runs.max_repair_needed_age_ms` | Те саме для `repair_needed`. |

Дорадча перевірка стану `replay_blocked_runs` (категорія `correctness`) повідомляє `warning`, доки будь-який відкритий запуск заблоковано на відтворенні.

Нативний Server повідомляє `replay_blocked` і перевірку `replay_blocked_runs` починаючи з 3.6.0.

Починаючи з Workflow 2.27, `operator_metrics.namespace_scope_refusals` рахує роботу, яку список дозволених просторів імен застосунку відхилив за останні 15 хвилин, за простором імен і шляхом. `job` рахує пропущені завдання в черзі. `repair`, `timeout` і `schedule_tick` рахують кандидатів на відновлення, прострочені дедлайни й розклади до виконання, що понад дві хвилини лишалися в просторі імен поза списком. Рекомендаційна перевірка стану `namespace_scope_refusals` попереджає, поки відмови надходять, і скидається через 15 хвилин після останньої. Лічильники зберігаються в типовому сховищі кешу, тож використовуйте спільне сховище (Redis, базу даних або Memcached), щоб вебпроцес, який віддає стан, бачив лічильники worker-процесів.

### Збої завдань workflow у Server {#workflow-task-failure-metric}

Server повідомляє про невдалі завдання workflow у `GET /api/system/metrics`, у полі `metrics.dw_workflow_task_consecutive_failures`:

- `max_consecutive_failures`: найбільша кількість спроб серед невдалих завдань workflow у просторі імен. Перший збій рахується як один.
- `failed_task_count`: скільки завдань workflow завершилися невдачею.
- `by_workflow_type`: до 20 типів workflow, спочатку з найбільшим `max_consecutive_failures`, кожен із власними `max_consecutive_failures` і `failed_task_count`. `suppressed_workflow_type_count` і `suppressed_failed_task_count` охоплюють решту.

Сповіщайте, коли `max_consecutive_failures` зростає: завдання workflow раз у раз провалюється на воркерах замість завершення.

### Відновлення {#repair-stuck-runs}

- `workflow_replay_blocked`: розгорніть код workflow, який може відтворити записану історію (див. [Версіонування](./features/versioning.md)), а потім відновіть запуск.
- `repair_needed`: відновіть запуск або дайте це зробити проходу відновлення (`workflow:v2:repair-pass` у вбудованому режимі, `dw system:repair-pass` у Server). Server також приймає `POST /api/workflows/{workflowId}/runs/{runId}/repair`.

Що робить відновлення, описано в [Збоях і відновленні](./failures-and-recovery.md).

### Діагностичні ознаки запусків у нативному Server {#native-run-debug-findings}

Відкрийте потрібний запуск у Waterline та знайдіть останню записану подію на шкалі часу. Виберіть його простір імен у CLI й перевірте той самий запуск командою `dw debug workflow <workflow-id> --run-id <run-id> --output=json`. `execution.liveness_state` показує звичайні очікування, а `findings` допомагає з’ясувати причини проблем з видачею роботи чи відновленням. Вивід містить обмежену вибірку завдань в очікуванні.

Спочатку перевірте `diagnostic_status`. Для `waiting` поточне очікування і наступна запланована подія покажуть, чи запуск чекає сигналу або таймера. Для `pending_work` перевірте готові й орендовані завдання та їхні черги. Для `queue_backlog` перевірте, скільки часу завдання чекають, і стан воркерів. Для `needs_attention` перед відновленням перегляньте ознаку й нещодавні збої. Для `running` або `terminal` останній поступ чи результат видно на шкалі часу.

| Ознака | Значення та наступна дія |
| --- | --- |
| `no_active_pollers` | Є невиконана робота, але чергу запуску не опитує жоден активний воркер. Перевірте простір імен і чергу та запустіть відповідний воркер. |
| `pending_workflow_type_unsupported` | Тип workflow в очікуванні відсутній у реєстраціях активних воркерів. Перевірте точну назву з урахуванням регістру та зареєструйте воркер у вказаній черзі. |
| `pending_activity_queue_without_active_pollers` | Власну чергу активності не опитує жоден активний воркер. Запустіть у ній воркер активностей. |
| `pending_activity_type_unsupported` | Активні воркери черги активності оголошують інші типи. Зареєструйте в ній вказаний тип активності. |
| `eligible_worker_slots_busy` | Усі придатні воркери нещодавно повідомили про нуль вільних слотів для цього виду завдання. У Waterline відкрийте повні відомості й діагностику запуску. У CLI перевірте чергу, тип завдання і кількість воркерів у діагностичній ознаці. Перегляньте поточні завдання й додайте сумісний воркер, якщо черга й далі зростає. |
| `expired_leases` | У черзі є оренди зі спливлим строком. Перед відновленням перевірте стан воркерів, оренди та збої відповідних завдань. |
| `task_problem` | У запуску є активна проблема із завданням workflow. Перевірте завдання в очікуванні та його останні збої. |
| `task_recovery_history` | В історії записано відновлення після попередньої проблеми із завданням workflow. Перегляньте цей запис і перевірте поточний стан. |
| `repair_attention` | Запуск потребує відновлення. Перевірте відсутню або невдалу роботу й виконайте процедуру відновлення вище. |
| `workflow_replay_blocked` | Завдання workflow не може відтворити історію. Відновіть сумісний код, а потім відновіть вибраний запуск. |
| `no_compatible_worker` | Завданню потрібен маркер сумісності, якого не оголошують активні воркери черги. Відновіть воркер із потрібним маркером. |
| `no_update_capable_worker` | Готове завдання несе прийняте оновлення, але жоден активний воркер для типу запуску в його черзі не може його взяти. `update_fleet_reason` каже, чого бракує: `update_capability_missing` (жоден не оголошує `workflow_updates`), `protected_update_capability_missing` (жоден не приймає захищені аргументи оновлення) або `update_not_declared` (жоден не оголошує назву оновлення). Запустіть воркер, який реєструє обробник оновлення. Server 3.71.0 і новіші повідомляють про це. |
| `workflow_build_draining` | Завданню потрібна збірка, приймання роботи для якої призупинено. Відновіть видачу для збірки за потреби й перевірте, що сумісний воркер опитує чергу. |
| `no_eligible_workflow_worker` | Активного воркера для збірки й типу завдання немає. Запустіть сумісний воркер і перевірте його реєстрацію й опитування черги. |
| `workflow_definition_routing_blocked` | Для готового завдання немає придатного маршруту до визначення workflow. Перевірте вимоги маршрутизації запуску та визначення, які оголошують воркери черги. |

Для цієї ознаки потрібні свіжі звіти всіх придатних воркерів. За відсутності свіжого звіту доступна місткість невідома. У PHP Server 2.x команда `dw task-queue:describe <queue> --json` показує стан `throttled` і вичерпане обмеження видачі або оренди. Нативний Server 3.x для цих завдань використовує паралельність воркерів. [Допуск завдань до черги](./polyglot/task-queue-admission.md)

## Розгортання й доступ Waterline {#waterline-deployment-and-access}

### У складі Server {#built-in-waterline}

Server 3.52.1 і новіші містять Waterline. Типово його вимкнено. Увімкніть
його одним параметром Server:

```dotenv
DW_WATERLINE_ENABLED=true
```

Відкрийте `https://<server>/waterline/` і увійдіть із токеном Server. Задайте
`DW_WATERLINE_PATH`, щоб обслуговувати його за іншим абсолютним шляхом,
наприклад `/ops/waterline`. UI є в кожному опублікованому образі Server; він
додає до бінарного файлу приблизно 283 KiB.

- **Вхід.** Кожна людина вставляє токен `viewer`, `operator` або `admin` чи
  облікові дані runtime з однією з цих ролей. Server обмінює їх на cookie
  сесії `HttpOnly` і ніколи не зберігає токен. Глядач (`DW_VIEWER_TOKEN`)
  читає всі сторінки й виконує query workflow; для змін потрібна роль
  operator або admin. Облікові дані worker і метрик для входу не підходять.
- **Сесії** тривають не довше за `DW_WATERLINE_SESSION_TTL_SECONDS` (типово
  8 годин) і завершуються після `DW_WATERLINE_SESSION_IDLE_SECONDS` без
  використання (типово 30 хвилин). Вони зберігаються в базі даних Server,
  тож їх приймає кожен вузол.
- **Origin.** Обслуговуйте Waterline на окремому origin за проксі, який
  завершує TLS і передає шлях без змін. Залишайте
  `DW_WATERLINE_COOKIE_SECURE=true`, хіба що браузери звертаються до нього
  через звичайний HTTP на машині розробника.
- **Лише англійська.** UI у складі Server не має інших мов інтерфейсу.
- **Жодних зовнішніх хостів.** Він нічого не завантажує з CDN чи інших
  хостів, тож працює в ізольованій від інтернету мережі, і не надсилає
  телеметрії.

[Довідник Server](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#operator-ui-waterline)
описує повну поведінку, зокрема зворотні проксі та API сесій. Щоб перейти
із сервісного образу, скористайтеся посібником
[Перехід на Waterline у складі Server](./waterline-migration.md).

### Наявні застосунки з вбудованим Laravel {#embedded-laravel}

Застосунок, що використовує вбудовану бібліотеку workflow, встановлює поруч
із нею заморожений пакет Composer Waterline і виконує його міграції. Після того
як застосунок [перейде в сервісний режим](./laravel-adoption.md), натомість
використовуйте [Waterline у складі Server](#built-in-waterline). Повний посібник встановлення й налаштування
наведено в [durable-workflow/waterline](https://github.com/durable-workflow/waterline).

Вбудований режим використовує підключення до бази даних, middleware
маршрутів, шлюз автентифікації та пакет Workflow хост-застосунку.
Обслуговуйте Laravel-застосунок, його worker черг, scheduler, міграції
та ресурси Waterline як одну межу розгортання.
[Довідник API оператора Waterline](./waterline-operator-api.md#installation)
містить поточну команду Composer і крок публікації ресурсів.

### Права операторів у вбудованому режимі {#embedded-waterline-operator-permissions}

Ці необов’язкові засоби потребують **Waterline 2.13.0**. Зберігайте gate `viewWaterline` для перегляду: gate дій не надає доступу до перегляду. Типово користувачі, які бачать вбудований Waterline, можуть виконувати операторські дії; нові параметри застосовуються лише явно й без налаштувань зберігають цю поведінку. Перевіряйте `composer.lock`: ця мінімальна версія функції не змінює окрему вибрану комбінацію встановлення; її команди ще можуть фіксувати старіший пакет без цих засобів.

Щоб заборонити операторські записи всім глядачам, задайте `'read_only' => true` у `config/waterline.php` або підключіть `WATERLINE_READ_ONLY=true` через конфігурацію застосунку перед перебудовою кешу. Перегляд, експорт історії, query та особисті збережені подання/налаштування зберігають чинну авторизацію. Це не зупиняє workflow worker застосунку й не змінює прямі права SDK/Server.

Для окремих прав користувачів визначте Laravel gates у service provider і зіставте кожну групу дій, яку потрібно обмежити. Назви дозволів у прикладі належать політиці вашого застосунку:

```php
use Illuminate\Support\Facades\Gate;

Gate::define('waterline-messages', fn ($user) => $user->can('support-workflows'));
Gate::define('waterline-operations', fn ($user) => $user->can('operate-workflows'));
```

Додайте цю конфігурацію до `config/waterline.php`:

```php
'authorization' => [
    'gates' => [
        'messages' => 'waterline-messages',
        'repair' => 'waterline-operations',
        'cancel' => 'waterline-operations',
        'terminate' => 'waterline-operations',
        'archive' => 'waterline-operations',
        'schedules' => 'waterline-operations',
    ],
],
```

`messages` охоплює signal і update; `schedules` — pause, resume, trigger, backfill і delete. Кожен gate отримує поточного користувача застосунку, а за потреби — HTTP request другим аргументом. Відсутнє або null-зіставлення зберігає типовий доступ до дій. Налаштований gate має існувати й авторизувати користувача; неправильні параметри відхиляють дію. Звичайні правила Laravel для гостей і `Gate::before` діють, але глобальний read-only переважає навіть адміністраторські винятки. Gate не обходить обмеження namespace чи runtime.

Розгорніть розв’язану конфігурацію застосунку й перебудуйте кеш через `php artisan config:cache`; сама зміна середовища не оновлює кешовані чи буквальні параметри. Встановіть перевірений пакет і опублікуйте відповідні assets за звичайними [кроками встановлення](./waterline-operator-api.md#installation). Заборонені записи повертають HTTP 403 із `reason=waterline_action_forbidden` або `reason=waterline_read_only` і `capability`. UI приховує недоступні дії запуску та пояснює вимкнені дії/елементи schedule; backend також захищає старі й exact-run URL змін.

Це **права користувачів вбудованого застосунку**. Service mode зберігає `WATERLINE_ACCESS_MODE=read_only` та права upstream token замість Laravel gates застосунку.

### Служба Waterline {#waterline-service}

:::warning Застаріло

Сервісний образ `durableworkflow/waterline` визнано застарілим починаючи з
Server 3.52.1. Він отримує виправлення безпеки до 2027-06-30, а після цього
не підтримується. Використовуйте натомість
[Waterline у складі Server](#built-in-waterline) і дотримуйтеся
[посібника з переходу](./waterline-migration.md), де зіставлено кожен
параметр `WATERLINE_*`. Вбудований пакет Composer застарілим не визнано.

:::

Опублікований образ містить власні PHP і Laravel runtime. Він не потребує
PHP, Composer або пакета Workflow на хості контейнера й ніколи
не підключається до бази даних окремого Server.

Цей приклад прив’язує Waterline до loopback порту хоста `8080`, зберігає
його власний стан UI в іменованому томі й підключає до одного простору
імен Server:

```bash
export WATERLINE_SERVER_ENDPOINT=https://workflow.example.com
export WATERLINE_SERVER_TOKEN=replace-with-a-server-token

docker run --detach \
  --name waterline \
  --restart unless-stopped \
  --publish 127.0.0.1:8080:8080 \
  --volume waterline-data:/data \
  --env WATERLINE_SERVER_ENDPOINT \
  --env WATERLINE_SERVER_TOKEN \
  --env WATERLINE_NAMESPACE=orders \
  --env WATERLINE_ACCESS_MODE=read_only \
  --env WATERLINE_ALLOW_UNAUTHENTICATED=true \
  --env APP_URL=https://waterline.example.com \
  durableworkflow/waterline:%%artifact.waterlineVersion%%
```

Використовуйте образ 2.16.0 або новіший. Образ 2.14.0, а також образ 2.15.0, опублікований на Docker Hub, але так і не анонсований, містять Symfony 7.4.21, уразливий до CVE-2026-118514 і CVE-2026-118516. Вбудований Waterline використовує пакети Symfony вашого застосунку, тож оновіть їх там.

Відкрийте `/waterline` через URL-адресу, задану `APP_URL`. Образ слухає
порт контейнера `8080`. Задавайте `PORT` лише за свідомої зміни внутрішнього
порту. `WATERLINE_PATH` змінює типовий префікс URL `waterline`.
Репозиторій також публікує
[визначення служби Docker Compose](https://github.com/durable-workflow/waterline/blob/main/deploy/docker-compose.service.yml)
з тією самою межею підключення.

Сервісний режим має два незалежні шари автентифікації:

1. `WATERLINE_SERVER_TOKEN` — bearer-облікові дані Waterline для викликів
   PHP SDK до `WATERLINE_SERVER_ENDPOINT`. Спостереження workflow, worker,
   черг і розкладів потребує ролі оператора Server. Здоров’я Server та
   метрики оператора можуть потребувати ролі admin.
2. Доступ браузера й Waterline API є зовнішньою межею розгортання.
   Самодостатній образ не має каталогу користувачів хост-застосунку
   Laravel. Тому `WATERLINE_ALLOW_UNAUTHENTICATED=true` допустимий лише
   за reverse proxy з автентифікацією або на приватному інтерфейсі,
   як прив’язка loopback вище. Залишайте `false`, доки така зовнішня
   межа автентифікації не налаштована.

Задайте `WATERLINE_NAMESPACE` відповідно до простору імен, який оператори
мають переглядати. Waterline надсилає його з кожним запитом SDK.
`WATERLINE_ACCESS_MODE=read_only` є типовим і блокує зміни в Waterline.
Використовуйте `operator` лише з токеном Server, авторизованим для
потрібних команд.

Том `/data` містить збережені подання Waterline, налаштування відображення
й стан runtime Laravel. За типових налаштувань він містить файлову базу
SQLite `/data/waterline.sqlite`. Він ніколи не містить історії workflow
Server. Використовуйте `DATABASE_URL` або звичайні `DB_*`, якщо власний
стан Waterline має зберігатися в MySQL чи PostgreSQL.

#### Здоров’я й метрики {#health-and-metrics}

Ці перевірки відповідають на різні питання:

| Інтерфейс | Що доводить |
| --- | --- |
| `GET /up` | Процес HTTP Waterline запустився й відповідає на запити. Docker health check образу використовує цей маршрут. |
| `GET /waterline/api/v2/health` | Waterline може зібрати здоров’я Server у межах простору імен, реєстрацію worker та докази черг завдань через PHP SDK. |
| `GET /waterline/api/stats` | Підсумки панелі та огляд оператора на основі Server, який використовує Waterline. |
| `GET /api/system/health` і `GET /api/system/operator-metrics` на Server | Власні контракти здоров’я й оператора Server, незалежні від Waterline. |

`/waterline/api/stats` є JSON оператора, а не endpoint збору Prometheus.
Метрики SDK worker, журнали, трасування й власна телеметрія застосунку
надходять із процесів worker. Здоровий `/up` за недоступної відповіді
здоров’я чи stats Waterline вказує на підключення Server, авторизацію,
простір імен або можливості SDK, а не падіння процесу Waterline.

#### Видимість workflow і дії оператора {#workflow-visibility-and-operator-actions}

У сервісному режимі списки, деталі обраного run, експорт історії,
розклади, статус worker, докази черг завдань, signal, update, query,
відновлення, скасування, припинення та архівування проєктуються з
налаштованого окремого Server через PHP SDK. Форми маршрутів Waterline
відповідають [довіднику API оператора Waterline](./waterline-operator-api.md),
а базові контракти Server описані в
[довіднику Server API](./polyglot/server-api-reference.md).

Waterline показує лише налаштований простір імен і run підключеного
Server. Вбудовані run залишаються видимими через своє вбудоване
розгортання Waterline, а run Server — через сервісне розгортання або
власні інтерфейси Server. Зміна backend Waterline не мігрує та
не об’єднує run.

#### Межі діагностики {#troubleshooting-boundaries}

| Симптом | Що перевірити |
| --- | --- |
| Контейнер завершується до обслуговування `/up` | Обов’язковий `WATERLINE_SERVER_ENDPOINT`, доступний для запису `/data`, допустимий `PORT`, налаштування бази даних і обмежені журнали міграцій запуску. |
| Подання на основі Server повертає `401` або `403` | `WATERLINE_SERVER_TOKEN` і його роль Server. Відмова зовнішнього доступу Waterline є окремим питанням proxy або `WATERLINE_ALLOW_UNAUTHENTICATED`. |
| Маршрут зміни повертає `waterline_read_only` | Залиште лише читання або явно задайте `WATERLINE_ACCESS_MODE=operator`. Токен Server усе одно має авторизувати команду. |
| Очікувані workflow відсутні | `WATERLINE_NAMESPACE`, endpoint Server і runtime, який прийняв запуск. Waterline не шукає в інших просторах імен чи вбудованих runtime. |
| `/up` успішний, але здоров’я, stats або подання повідомляє недоступну можливість | Безпосередньо перевірте endpoint Server через API чи CLI, потім ролі токена й наявність потрібного методу в опублікованому наборі Waterline/PHP SDK. |
| Маршрут каталогу служб повідомляє `backend_capability_unavailable` | Сервісний режим не відтворює вбудований каталог служб Waterline між просторами імен. Для цієї можливості використовуйте власні endpoint служб і API підключеного Server. |
| Власної метрики немає в Waterline | Перегляньте exporter метрик worker. Waterline повідомляє стійкі факти оператора, а не довільні метрики процесу. |

### Позначка середовища {#waterline-environment-banner}

Позначайте вкладки production та інших середовищ банером Waterline. Waterline у складі Server читає `DW_WATERLINE_ENV_NAME` і `DW_WATERLINE_ENV_COLOR`, а колір задають назвою: `blue`, `green`, `orange`, `purple`, `red`, `yellow` або `neutral`. [Посібник із переходу](./waterline-migration.md#environment-badge-colors) перетворює наведені нижче hex-значення на ці назви.

Ці змінні працюють у вбудованому Laravel і окремому сервісному образі:

```dotenv
WATERLINE_ENV_NAME=production
WATERLINE_ENV_COLOR="#dc3545"
```

`WATERLINE_ENV_COLOR` обирає колір із фіксованої палітри, сумісної з CSP:

| Прийняте значення | Колір банера |
| --- | --- |
| `#0d6efd` або `#2563eb` | Синій |
| `#198754` або `#28a745` | Зелений |
| `#6f42c1` або `#7746ec` | Фіолетовий |
| `#dc3545` | Червоний |
| `#fd7e14` | Помаранчевий |
| `#ffc107` | Жовтий |

Інші значення дають нейтральний сірий колір, зокрема коректні hex-кольори на кшталт `#ff0000`. Для потрібного кольору використовуйте значення з таблиці.

У вбудованому Laravel визначальними є розв’язані ключі `env_name` та `env_color` у `config/waterline.php`. Опублікована конфігурація може перевизначати значення зі змінних середовища. Після зміни такої конфігурації перебудуйте кеш конфігурації застосунку звичайним шляхом розгортання:

```bash
php artisan config:cache
```

Якщо банер відрізняється від `.env`, перевірте розв’язану конфігурацію Waterline. Кешовані значення діють до перебудови. У standalone service mode оновіть середовище розгортання Waterline та створіть контейнер заново або повторно розгорніть його, щоб завантажити нові значення. Це налаштування відображення Waterline; задавайте їх для описаного вище сервісу Waterline.

## API списку й деталей {#list-and-detail-api}

Списки Waterline (`/waterline/api/flows/{bucket}`) та endpoint деталей
обраного run (`/waterline/api/flows/{id}`) повертають типізовані контракти
JSON для прямого використання власними панелями чи скриптами.
[Довідник API оператора Waterline](./waterline-operator-api.md) описує
endpoint, сімейства полів обраного run, експорт історії, доступні дії,
розклади, збережені подання, налаштування та контракт дій оператора.

### Контракт доступних дій {#actionability-contract}

Waterline додає версійований контракт доступних дій до рядків списку,
відповідей деталей обраного run та експорту історії. Для полів нижче
ідентифікатором контракту є
`actionability_contract.schema = waterline.actionability` і
`actionability_contract.version = 1`.

`actionability` рівня run відповідає, чи можна відновити обраний run:

| Поле | Значення |
| --- | --- |
| `repair_state` | Одне з `repairable`, `blocked`, `not_needed` або `unknown`. |
| `repairable` | Boolean-скорочення `repair_state = repairable`. |
| `blocked_reason` | Стабільний код причини за `repair_state = blocked`. |
| `status_bucket` | Категорія Waterline, що визначила рішення рівня run. |
| `closed_reason` | Стійка причина закриття закритого run. |
| `task_problem` | Чи Waterline виявив проблему завдання run. |
| `diagnostic_only_evidence` | True, якщо хоча б один дочірній рядок доказів інформативний, але не є джерелом відновлення виконання. |

Рядки доказів у `activities`, `waits`, `timers`, `exceptions`, `logs`
і записи часової шкали/експорту також можуть мати власний блок
`actionability`:

| Поле | Значення |
| --- | --- |
| `state` | `actionable`, якщо рядок є допустимим джерелом відновлення, інакше `diagnostic_only`. |
| `repair_source` | True лише для рядків із джерелом істини, придатним до відновлення. |
| `diagnostic_only` | True, якщо рядок не можна використовувати як джерело продовження виконання. |
| `history_authority` | Джерело істини, як `typed_history`, `mutable_open_fallback`, `failure_row_fallback` або `unsupported_terminal_without_history`. |
| `history_unsupported_reason` | Стабільний код причини непідтримуваної запасної історії. |

Автоматизація має визначати доступність відновлення, продовження та replay
за `actionability.repair_state`, `actionability.repairable` і
`actionability.repair_source` рівня рядка. Рядок із
`diagnostic_only = true` ніколи не є стійким джерелом продовження, навіть
якщо містить корисні метадані помилки чи запасного джерела. Рядки з
`history_authority = unsupported_terminal_without_history` є лише
діагностичними доказами: пояснюють блокування run, але не доводять
достатньої типізованої історії для безпечного відновлення поступу.

## Дії площини керування з Waterline {#control-plane-actions-from-waterline}

Оператори можуть скасувати, припинити, відновити й архівувати workflow
безпосередньо з деталей. Кожна дія відповідає `POST` для того самого ID
run і повертає `200` з отриманим станом або `409`, коли дія недопустима
для поточного стану run.

Waterline у складі Server надсилає кожну команду до Server від імені сесії,
у якій виконано вхід. Роль сесії визначає, які команди UI пропонує, а Server
перевіряє кожен запит.

У сервісному образі Waterline передає підтримувані команди через PHP SDK.
Для змін потрібні `WATERLINE_ACCESS_MODE=operator` та облікові дані Server,
авторизовані для команди. За відсутності Waterline оператори завжди можуть
використовувати Server API або CLI безпосередньо.

Клієнти не налаштовують облікові дані Waterline→Server
для керованого інтерфейсу.

## Пов’язані посібники {#related-guides}

- [Перехід на Waterline у складі Server](./waterline-migration.md)
  замінює застарілий сервісний образ.
- [Гарантії виконання й ідемпотентність](./constraints/execution-guarantees.md)
  пояснюють контракт replay, повторних спроб, спливання оренди та стійких
  результатів, що визначає докази оператора.
- [Операційні межі оператора](./operator-operating-envelope.md) поєднують
  здоров’я, стан черг, відновлення проєкцій, експорт, архівування та
  очікування топології в один контракт оператора.
- [Помилки й відновлення](./failures-and-recovery.md) пояснюють вичерпання
  повторних спроб, помилки non-retryable, тайм-аути й поведінку відновлення
  за фактами панелі.
- [Розробка за допомогою AI](./ai-assisted-development.md) називає
  контракти Server, Waterline, CLI та читання LLM, які агенти мають
  використовувати для діагностики стану workflow.
