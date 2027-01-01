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
  - стан відновлення
---

# Моніторинг {#monitoring}

[Waterline](#built-in-waterline) — це вебсторінка Server, яка показує стан
workflow. Вона входить до складу Server і вмикається параметром
`DW_WATERLINE_ENABLED=true`. [CLI](./polyglot/cli.mdx) і
[Server API](./polyglot/server-api-reference.md) показують ті самі факти
незалежно від того, чи ввімкнено Waterline.

Durable Workflow має дві площини спостереження:

| Площина | Джерело істини | Типові питання |
| --- | --- | --- |
| Стійкий стан | Server API, Waterline й експорт історії | Чи почався workflow? Який run поточний? Які signal, update, timer, activity, повторна спроба або помилка зафіксовані? Яка дія оператора зараз безпечна? |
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
[Python SDK API](https://python.durable-workflow.com/),
[Rust SDK API](https://rust.durable-workflow.com/) або
[TypeScript SDK API](https://typescript.durable-workflow.com/) разом із мовними
посібниками.

Коли телеметрія worker показує повторні claims, змагання пізніх завершень
або застряглі оренди, читайте
[гарантії виконання й ідемпотентність](./constraints/execution-guarantees.md)
разом із цим посібником. Контракт розрізняє невизначеність транспорту
щонайменше один раз і повторні стійкі результати, щоб схожі на дублікати
докази не призвели до неправильного операційного висновку.

Go SDK передає ті самі спільні інструменти клієнта й worker до `metrics.Recorder`, а його окремий модуль `otel` адаптує їх до meter OpenTelemetry. Див. [метрики й журналювання Go](https://go.durable-workflow.com/sdk/metrics/#Recorder).

Rust SDK надає змінні recorder метрик і необов’язковий adapter `metrics-prometheus`. Типово це no-op; scrape endpoint і життєвий цикл exporter належать застосунку. Див. [налаштування Rust та опублікований приклад](https://rust.durable-workflow.com/durable_workflow/guide/observing/index.html#metrics): точні назви, обмежені теги й межі спостережень процесу.

## Трасування OpenTelemetry {#opentelemetry-tracing}

Пов’язуйте запити застосунку, завдання workflow та спроби activity між процесами за допомогою необов’язкового трасування OpenTelemetry. Виберіть налаштування для середовища виконання, яке керує вашими запусками.

### Налаштування трасування {#set-up-tracing}

Налаштуйте провайдер, семплювання, пропагатори та обмежений експорт перед увімкненням телеметрії SDK. Використовуйте [посібник із трасування Go](https://go.durable-workflow.com/sdk/otel/), [посібник PHP](https://php.durable-workflow.com/operate/tracing/), [посібник Python](https://python.durable-workflow.com/telemetry/) або [API Rust](https://rust.durable-workflow.com/durable_workflow/telemetry/) англійською.

| Runtime | Межа поширення контексту |
| --- | --- |
| Server | Якщо задано [`DW_OBSERVABILITY_CONTEXT_ENABLED=true`](./polyglot/server-config-reference.md#native-server-3x), Server приймає W3C `traceparent` викликача під час старту workflow, сигналу, оновлення й скасування та передає його в опитуваннях workflow і activity, які це явно запитують. Він заявляє `observability_context` у можливостях worker відповіді `GET /api/cluster/info`. Він не зберігає `tracestate` чи baggage і не заявляє цю можливість, коли автентифікацію вимкнено. |
| SDK Go | Spans задач і спроб на вибір через interceptor трасування модуля `otel`. Клієнт передає явно вказаний батьківський trace W3C (`tracecontext.WithTraceParent`), журнали activity і workflow містять ID трас run, а експериментальний хук `worker.Config.StartWorkflowTrace` передає контекст трасування кожного claim workflow трасувальнику застосунку. |
| SDK PHP, Python і Rust | Необов'язкові spans задач/спроб і кореляція логів у межах виконання. Надійне поширення контексту виклику вимагає точної заявленої можливості сервера. Відсутня або некоректна можливість дає незалежні траси задач. |

Ідентифікатори trace, run, активності, спроби та запиту залишаються окремими. Baggage обмежений списком дозволених ключів, порожнім за замовчуванням; links не містять baggage. Провайдери й експортери належать застосунку. Раптова зупинка може втратити телеметрію; replay не гарантує експорт рівно один раз. Для бізнес-результатів використовуйте надійну історію.

## Подання Waterline {#waterline-views}

### Панель огляду {#dashboard-view}

![Панель Waterline](https://raw.githubusercontent.com/durable-workflow/waterline/refs/heads/main/docs/screenshots/dashboard.png)

Панель показує поточні підсумки, лічильники недавніх run і загальні
метрики, щоб одразу побачити рух, затримку чи помилки роботи.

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
| `workflow_task_claim_failed`, `activity_task_claim_failed`, `timer_task_claim_failed` | Server [не зміг передати завдання worker](#hand-out-failed). |
| `workflow_task_waiting_for_compatible_worker`, `activity_task_waiting_for_compatible_worker`, `timer_task_waiting_for_compatible_worker` | Жоден зареєстрований воркер не сумісний із запуском. |
| `timer_scheduled` | Чекає на таймер. |
| `waiting_for_signal`, `waiting_for_condition`, `waiting_for_child` | Чекає на сигнал, зміну умови або дочірній workflow. |
| `waiting_for_unknown` | Server не знає нічого, що ще відкрите, наприклад тому, що workflow на TypeScript чекає на власний promise. Сигнал або update продовжує run. |
| `activity_running_without_task` | Активність виконується без відкритого завдання. Відновлення чекає, щоб робота не виконалася двічі. |
| `workflow_replay_blocked` | Код workflow не підходить до запуску: він [не може відтворити історію](./features/versioning.md#blocked-run) або [вимагає чогось недійсного](#invalid-step). Server пробує знову сам. |
| `repair_needed` | Запуск не має надійного способу продовжити, наприклад після простроченої оренди, невдалої доставки або відсутнього завдання. Сюди входять і завдання workflow, які раз у раз зазнають збою у worker. |
| `closed` | Запуск закрито. |

### Завдання, яке Server не може передати {#hand-out-failed}

Якщо щось зі збереженого для workflow не вдається прочитати, Server не може передати його
завдання жодному worker. Інші workflow виконуються далі. Server сам пробує ще раз,
щонайбільше за п’ять хвилин. `dw workflow:describe <workflow-id>` і Waterline показують, що не так
і коли буде наступна спроба.

**Що робити:** якщо це не минає, завершіть workflow командою
`dw workflow:terminate <workflow-id>`.

У Server API те саме є в `task_attention` запуску, з `reason` `task_hand_out_failed`.
Запуски, код яких не підходить, мають там `workflow_replay_blocked`,
а запуски, чиї worker раз у раз втрачають завдання, мають `workflow_task_lease_lost`.
`GET /api/workflows?task_attention=true` показує їх усі.

### Workflow, код якого вимагає чогось недійсного {#invalid-step}

Наприклад, activity з часовим лімітом 0 або текст у пошуковому атрибуті типу `int`. Жодне
повторення не зробить такий крок дійсним. Workflow не завершується помилкою: він стоїть і
показує, яке поле неправильне й чому. Це видно в `dw workflow:describe <workflow-id>` і Waterline,
а в Server API це `message` у `task_attention`:

> The run_timeout_seconds of the child workflow "shipping.parcel" must be a whole number of at least 1. It is 0.

**Що робити:** виправте код і розгорніть його. Workflow продовжиться з того місця, де він є. Server
сам пробує ще раз, щонайбільше за п’ять хвилин. Щоб спробувати одразу, виконайте
`dw workflow:repair <workflow-id>`. Локальні activity, які завершилися до недійсного кроку, не
виконуються вдруге.

Те саме ви побачите ще у двох випадках:

- **Worker не може прочитати записане значення,** наприклад signal, тип якого змінився.
- **Те саме завдання п’ять разів поспіль завершилося помилкою,** байдуже якою. Можливо, SDK сам
  відхилив недійсний крок або недоступний сервіс, потрібний workflow.

**Назва не може починатися або закінчуватися пробілом.** Це стосується типів activity, типів
дочірніх workflow, ключів умов, ID змін, як-от `patched("fix ")`, назв сервісної операції, а також
назви та ID signal до іншого workflow.

### Фільтр проблем із завданнями {#task-problem-filter}

Запуски з проблемами в завданнях workflow мають `task_problem = true`. Фільтруйте списки за `task_problem` (Task Problem у Waterline). `task_problem_badge.code` вказує вид:

- `replay_blocked` (Task Failure): код workflow не підходить до запуску.
- `active` (Task Problem): роботи завдання workflow бракує, вона повторюється або зараз не може бути доставлена.
- `history` (Task History): раніше запуск потребував відновлення завдання workflow або відтворення.

### Метрики та стан {#stuck-run-metrics}

`dw system:operator-metrics` рахує відкриті запуски в кожному проблемному стані. Закриті запуски не враховуються.

| Поле | Значення |
| --- | --- |
| `operator_metrics.runs.replay_blocked` | Відкриті запуски в `workflow_replay_blocked`. |
| `operator_metrics.runs.oldest_replay_blocked_at`, `operator_metrics.runs.max_replay_blocked_age_ms` | Відколи заблоковано запуск, який заблокований найдовше, і як довго це триває. |
| `operator_metrics.runs.repair_needed`, `operator_metrics.runs.oldest_repair_needed_at`, `operator_metrics.runs.max_repair_needed_age_ms` | Те саме для `repair_needed`. |

Дорадча перевірка стану `replay_blocked_runs` (категорія `correctness`) повідомляє `warning`, доки будь-який відкритий запуск заблоковано на відтворенні.

### Збої завдань workflow у Server {#server-workflow-task-failures}

Server повідомляє про невдалі завдання workflow у `GET /api/system/metrics`, у полі `metrics.dw_workflow_task_consecutive_failures`:

- `max_consecutive_failures`: найбільша кількість спроб серед невдалих завдань workflow у просторі імен. Перший збій рахується як один.
- `failed_task_count`: скільки завдань workflow завершилися невдачею.
- `by_workflow_type`: до 20 типів workflow, спочатку з найбільшим `max_consecutive_failures`, кожен із власними `max_consecutive_failures` і `failed_task_count`. `suppressed_workflow_type_count` і `suppressed_failed_task_count` охоплюють решту.

Сповіщайте, коли `max_consecutive_failures` зростає: завдання workflow раз у раз провалюється на воркерах замість завершення.

### Відновлення {#repair}

- `workflow_replay_blocked`: розгорніть код workflow, який може відтворити записану історію (див. [Версіонування](./features/versioning.md)), або виправте [недійсний крок](#invalid-step), і запуск продовжиться сам. Repair пробує його одразу.
- `repair_needed`: відновіть запуск або дайте це зробити проходу відновлення (`dw system:repair-pass`). Server також приймає `POST /api/workflows/{workflowId}/runs/{runId}/repair`.

Що робить відновлення, описано в [Збоях і відновленні](./failures-and-recovery.md).

### Діагностичні ознаки запусків у нативному Server {#native-run-debug-findings}

Відкрийте потрібний запуск у Waterline та знайдіть останню записану подію на шкалі часу. Виберіть його простір імен у CLI й перевірте той самий запуск командою `dw debug workflow <workflow-id> --run-id <run-id> --output=json`. `execution.liveness_state` показує звичайні очікування, а `findings` допомагає з’ясувати причини проблем з видачею роботи чи відновленням. Вивід містить обмежену вибірку завдань в очікуванні.

| `diagnostic_status` | Що перевірити |
| --- | --- |
| `waiting` | Прочитайте поточне очікування й наступну заплановану подію. Запуск, що чекає на signal або таймер, може простоювати до очікуваної події. |
| `pending_work` | Перевірте готові й орендовані завдання та їхні черги. Так ви відрізните проблему worker від проблеми маршрутизації чи місткості. |
| `queue_backlog` | Перевірте вік беклогу черги та стан worker. Сам беклог не пояснює, чому простоює саме цей запуск. |
| `needs_attention` | Перегляньте ознаку й нещодавній збій, перш ніж відновлювати запуск. |
| `running`, `terminal` | Перевірте на шкалі часу останній поступ або остаточний результат. |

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
| `workflow_replay_blocked` | Код workflow не може відтворити історію або вимагає [чогось недійсного](#invalid-step). Розгорніть код, який підходить. Далі запуск продовжиться сам. |
| `no_compatible_worker` | Завданню потрібен маркер сумісності, якого не оголошують активні воркери черги. Відновіть воркер із потрібним маркером. |
| `no_update_capable_worker` | Готове завдання несе прийняте оновлення, але жоден активний воркер для типу запуску в його черзі не може його взяти. `update_fleet_reason` каже, чого бракує: `update_capability_missing` (жоден не оголошує `workflow_updates`), `protected_update_capability_missing` (жоден не приймає захищені аргументи оновлення) або `update_not_declared` (жоден не оголошує назву оновлення). Запустіть воркер, який реєструє обробник оновлення. |
| `workflow_build_draining` | Завданню потрібна збірка, приймання роботи для якої призупинено. Відновіть видачу для збірки за потреби й перевірте, що сумісний воркер опитує чергу. |
| `no_eligible_workflow_worker` | Активного воркера для збірки й типу завдання немає. Запустіть сумісний воркер і перевірте його реєстрацію й опитування черги. |
| `workflow_definition_routing_blocked` | Для готового завдання немає придатного маршруту до визначення workflow. Перевірте вимоги маршрутизації запуску та визначення, які оголошують воркери черги. |

Для ознаки зайнятих слотів потрібен свіжий звіт про слоти від кожного придатного worker. Якщо звіт застарів або його немає, доступна місткість невідома. Див. [Допуск завдань до черги](./polyglot/task-queue-admission.md).

## Розгортання й доступ Waterline {#waterline-deployment-and-access}

### У складі Server {#built-in-waterline}

Waterline входить до складу Server, і типово його вимкнено. Увімкніть його
одним параметром:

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
  завершує TLS і передає шлях без змін. На
  `http://localhost` він працює без HTTPS.
- **Лише англійська.** UI у складі Server не має інших мов інтерфейсу.
- **Жодних зовнішніх хостів.** Він нічого не завантажує з CDN чи інших
  хостів, тож працює в ізольованій від інтернету мережі, і не надсилає
  телеметрії.

[Довідник
Server](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#operator-ui-waterline)
описує повну поведінку, зокрема зворотні проксі та API сесій.

### Позначка середовища {#waterline-environment-banner}

Дайте production окремий колір, щоб ніхто не сплутав його з тестовою системою:

```dotenv
DW_WATERLINE_ENV_NAME=production
DW_WATERLINE_ENV_COLOR=red
```

Доступні кольори: `blue`, `green`, `orange`, `purple`, `red`, `yellow` і `neutral`.

### Перехід з образу Waterline {#from-the-image}

`durableworkflow/waterline` — окремий контейнер із часів, коли Waterline ще не
був частиною Server. Він отримує виправлення безпеки до 30 червня 2027 року. Під
час переходу обидва можуть працювати поруч:

1. Задайте `DW_WATERLINE_ENABLED=true` на Server.
2. Дайте кожному власний токен замість спільного `WATERLINE_SERVER_TOKEN`:
   `DW_VIEWER_TOKEN` для перегляду, `DW_OPERATOR_TOKEN` для змін. Без токена
   ніхто не ввійде.
3. Спрямуйте на Server ім’я хоста, яке всі вже знають. Проксі не повинен
   вилучати `/waterline` зі шляху.
4. Зупиніть контейнер і видаліть його базу даних та його налаштування
   `WATERLINE_*`.

Ці налаштування мають нову назву. Усіх інших більше немає:

| Образ | Server |
| --- | --- |
| `WATERLINE_PATH=waterline` | `DW_WATERLINE_PATH=/waterline`, зі скісною рискою |
| `WATERLINE_ENV_NAME` | `DW_WATERLINE_ENV_NAME` |
| `WATERLINE_ENV_COLOR` | `DW_WATERLINE_ENV_COLOR`, з назвою зі списку вище, а не числом на зразок `#dc3545` |
| `WATERLINE_WORKER_STALE_AFTER_SECONDS` | `DW_WORKER_STALE_AFTER_SECONDS` |

Збережені подання не переносяться. Адреса списку тепер містить його фільтри, тож
додайте її в закладки. Скрипти, які читають `/waterline/api/`, використовують
натомість [API Server](./polyglot/server-api-reference.md#waterline) з токеном.

Якщо ваш застосунок Laravel містить пакет Waterline, для вас нічого не
змінюється.

## Дії площини керування з Waterline {#control-plane-actions-from-waterline}

Оператори можуть скасувати, припинити, відновити й архівувати workflow
безпосередньо з деталей. Якщо дія недопустима для поточного стану run, Server
відхиляє її з `409`.

Waterline у складі Server надсилає кожну команду до Server від імені сесії,
у якій виконано вхід. Роль сесії визначає, які команди UI пропонує, а Server
перевіряє кожен запит.

[Що використовує Waterline](./polyglot/server-api-reference.md#waterline) показує, який маршрут
стоїть за кожною сторінкою.

## Пов’язані посібники {#related-guides}

- [Гарантії виконання й ідемпотентність](./constraints/execution-guarantees.md)
  пояснюють контракт replay, повторних спроб, спливання оренди та стійких
  результатів, що визначає докази оператора.
- [Помилки й відновлення](./failures-and-recovery.md) пояснюють вичерпання
  повторних спроб, помилки non-retryable, тайм-аути й поведінку відновлення
  за фактами панелі.
- [Використання Durable Workflow з агентом для програмування](./agent-operating-loop.md)
  показує команди, за допомогою яких агент з’ясує, чому workflow застряг.
