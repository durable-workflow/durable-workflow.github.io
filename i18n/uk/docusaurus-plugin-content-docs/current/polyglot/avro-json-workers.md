---
title: Workers з Avro JSON і строгі workers лише з JSON
sidebar_label: Workers з Avro JSON
description: Запуск легкого worker, який читає й записує Avro JSON замість бінарного Avro, і строгого worker, якому бінарний Avro не надсилається ніколи.
tags:
  - worker-protocol
  - external-workers
  - polyglot
keywords:
  - worker з Avro JSON
  - worker лише з JSON
  - строгий worker
  - worker без бібліотеки Avro
---

# Workers з Avro JSON і строгі workers лише з JSON {#avro-json-and-strict-json-only-workers}

Кожен payload у Durable Workflow є значенням фіксованої
[схеми Avro Value](/docs/polyglot/avro-value-protocol/). Офіційні SDK
надсилають і отримують його як бінарний Avro, `{"codec":"avro","blob":"…"}`, якщо не
[вмикають opt-in для Avro JSON](#first-party-sdks).
Легкий worker, наприклад скрипт мовою без бібліотеки Avro, може натомість
використовувати ті самі значення, записані як Avro JSON:

```json
{"codec": "avro-json", "value": {"value": {"durable_workflow.protocol.StringValue": {"string": "Ada"}}}}
```

Native Server 3.55.0 і новіші обслуговують два види таких workers:

- **Worker з opt-in** запитує Avro JSON і записує Avro JSON. Server надсилає
  бінарний формат щоразу, коли відповідь не вдається перетворити, тому такий
  worker усе одно має вміти декодувати бінарний Avro.
- **Строгому worker** бінарний Avro не надсилається ніколи. Server надсилає
  йому Avro JSON або не надсилає нічого й залишає task для worker, який читає
  бінарний формат. Строгому worker бібліотека Avro зовсім не потрібна.

Сховище, історія, експорти та replay в обох випадках залишаються бінарними.
Server перетворює дані на межі HTTP і зберігає ті самі байти, які записав би
SDK, з кожною map у тому порядку, в якому її надіслав записувач. Див.
[Порядок map](#map-order).

## Згенеруйте скрипт за допомогою `dw scaffold` {#dw-scaffold}

Найшвидший шлях до строгого worker — доручити його написання `dw` 2.39.0 або
новішої версії, на bash або на Python лише зі стандартною бібліотекою:

```bash
dw scaffold worker --lang=python --kind=activity --type=greet --queue=demo
dw scaffold worker --lang=bash --kind=workflow --type=greeting --queue=demo
dw scaffold client --lang=python --type=greeting --queue=demo
```

Ви редагуєте одну функцію, `handle()`. Решта скрипту дотримується правил цієї
сторінки: він реєструється як строгий worker, перевіряє підтвердження під час
кожної реєстрації, поновлює свій lease, поки виконується activity, і щоразу
чекає довше, коли мусить реєструватися знову. Скриптам потрібен Native Server
3.74.0 або новіший з увімкненими налаштуваннями, описаними нижче; у
`dw server:start-dev` їх уже ввімкнено. Скрипт називає кожне вимкнене
налаштування. Усі параметри описано в розділі
[Worker і клієнти без SDK](/docs/polyglot/cli-reference/#scaffold).

Читайте далі, щоб написати worker іншою мовою або дізнатися, чому скрипти
працюють саме так.

## Перемикачі та capabilities {#switches-and-capabilities}

Кожен перемикач є стартовим налаштуванням Native. Кожен типово вимкнений і
приймає `true`, `false`, `1` або `0`. З будь-яким іншим значенням Server не
запускається, як і з увімкненим перемикачем, перемикачі-вимоги якого вимкнені.

| Налаштування | З версії | Що вмикає | Потребує |
| --- | --- | --- | --- |
| `DW_AVRO_JSON_ACTIVITY_ARGUMENTS_ENABLED` | 3.43.0 | `task.arguments` activity як Avro JSON у provisional poll activity. | — |
| `DW_AVRO_JSON_ACTIVITY_WORKER_INPUT_ENABLED` | 3.55.0 | Avro JSON у записах activity worker: `result` у completion, `failure.details` у failure та `details` у heartbeat. | — |
| `DW_AVRO_JSON_STRICT_ACTIVITY_WORKERS_ENABLED` | 3.55.0 | Строгі activity workers. | Обидва перемикачі activity вище |
| `DW_AVRO_JSON_WORKFLOW_WORKER_INPUT_ENABLED` | 3.55.0 | Avro JSON у кожному payload, який записує workflow worker: команди completion і checkpoint workflow task, результат і команди activity continuation та `result_envelope` query. | — |
| `DW_AVRO_JSON_WORKFLOW_TASK_RESPONSES_ENABLED` | 3.55.0 | Кожен payload відповіді workflow task як Avro JSON: polls, сторінки історії, tasks query та валідації update, carried polls та історія continuation. | `DW_AVRO_JSON_WORKFLOW_WORKER_INPUT_ENABLED` |
| `DW_AVRO_JSON_STRICT_WORKFLOW_WORKERS_ENABLED` | 3.55.0 | Строгі workflow workers. | Обидва перемикачі workflow вище |

Worker вмикає opt-in плоскими прапорцями в масиві `capabilities` запиту
`POST /api/worker/register`:

| Прапорець | Значення |
| --- | --- |
| `avro_json_activity_arguments_v2` | Надсилати аргументи activity як Avro JSON, з кожною map у збереженому порядку. Використовується разом з `activity_delivery_release_v1`, контрактом provisional delivery. |
| `avro_json_workflow_task_responses_v2` | Надсилати відповіді workflow task як Avro JSON, з кожною map у збереженому порядку. |
| `avro_json_activity_arguments_v1`, `avro_json_workflow_task_responses_v1` | Ті самі проєкції від Servers, що з'явилися до версії 2. |
| `avro_json_strict_v1` | Ніколи не надсилати цьому worker бінарний Avro. |

Для записів прапорець не потрібен: з увімкненим перемикачем input Server
приймає оболонку `avro-json` у цих полях від будь-якого автентифікованого
worker. З увімкненим перемикачем і обов'язковою автентифікацією cluster
discovery (`GET /api/cluster/info`) оголошує `avro_json_activity_worker_input_v1`
і `avro_json_workflow_worker_input_v1` у `capabilities`, а дескриптори
`avro_json_activity_arguments` і `avro_json_workflow_task_responses` — у
`worker_protocol.server_capabilities`. Server, що оголошує версію 2, оголошує
також версію 1, а worker зазначає прапорець версії 2, лише коли його дескриптор
оголошено. Строгий режим не має поля в discovery. Єдина відповідь, на яку
покладається worker, — відповідь на його реєстрацію.

### Вхідні дані клієнтів {#client-input}

Інші перемикачі допускають Avro JSON від клієнтів, які надсилають signals,
updates і повідомлення stream. Вони не залежать від перемикачів workers і одне
від одного.

| Налаштування | З версії | Маршрут і поле | Поле discovery |
| --- | --- | --- | --- |
| `DW_AVRO_JSON_SIGNAL_INPUT_ENABLED` | 3.53.0 | `input` у `POST /api/workflows/{id}/signal/{name}` | `avro_json_signal_input_v1` |
| `DW_AVRO_JSON_SELECTED_RUN_SIGNAL_INPUT_ENABLED` | 3.54.0 | `input` у `POST /api/workflows/{id}/runs/{runId}/signal/{name}` | `avro_json_selected_run_signal_input_v1` |
| `DW_AVRO_JSON_SIGNAL_WITH_START_INPUT_ENABLED` | 3.54.0 | `signal_input` у `POST /api/workflows/{id}/signal-with-start/{name}`. Початковий `input` лишається бінарним. | `avro_json_signal_with_start_input_v1` |
| `DW_AVRO_JSON_UPDATE_INPUT_ENABLED` | 3.56.0 | `input` у `POST /api/workflows/{id}/update/{name}` і `POST /api/workflows/{id}/runs/{runId}/update/{name}` | `avro_json_update_input_v1` |
| `DW_AVRO_JSON_MESSAGE_STREAM_INPUT_ENABLED` | 3.56.0 | `input` у `POST /api/workflows/{id}/message-streams/{stream}/messages` | `avro_json_message_stream_input_v1` |

Кожне поле discovery з'являється в `capabilities`, лише поки його перемикач
увімкнено й автентифікацію примусово застосовано. Без нього надсилайте на цей
маршрут бінарний Avro. Викликач має автентифікуватися як operator або admin.
Драйвер автентифікації `none` отримує `403 avro_json_requires_identity`.

- **Ключі.** Signals і updates потребують `request_id`. Повідомлення stream
  має ключ `message_id`.
- **Відмови.** Некоректні вхідні дані, дубльовані імена й повторені поля
  відхиляються з `422` до того, як щось буде записано.
- **Повторні спроби.** Signals і updates порівнюють типізовані значення, тож
  повтор в будь-якому кодуванні й з будь-яким порядком map повертає початкову
  квитанцію. Повідомлення stream порівнює збережені байти: Avro JSON і
  бінарний формат з однаковим порядком map — те саме повідомлення, але та сама
  map в іншому порядку з тим самим `message_id` дає
  `409 message_identity_conflict` в обох кодуваннях.
- **Signal-with-start.** Ключ охоплює ім'я signal, типізовані аргументи signal
  і тип workflow, але ніколи не вхідні дані запуску. Повтор з іншими вхідними
  даними запуску повертає початкові квитанції, а run зберігає свої перші
  вхідні дані. Для іншого запуску використайте новий `request_id`.

## Порядок map {#map-order}

Збережений порядок map — це порядок, у якому її надіслав записувач, в обох
кодуваннях. Бінарний blob зберігається як надіслано. Avro JSON зберігається з
елементами кожної map у порядку полів JSON-об'єкта, на кожній глибині. Кожна
відповідь Avro JSON записує поля кожної map у порядку елементів збереженого
бінарного формату.

Тож workflow, що записує результат side effect або local activity
`{"b": 1, "a": 2}`, при кожному replay читає спочатку `b`, через бінарний worker
чи worker Avro JSON. Run може переходити між ними, у змішаному парку або після
відкату, і його map зберігають один порядок.

- **Читання.** Зберігайте поля в порядку отримання. Модуль `json` у Python і
  `json_decode` у PHP так і роблять. Worker, що перетворює Avro JSON назад на
  бінарний формат, записує поля в цьому порядку й отримує збережені байти.
- **Запис.** Надсилайте поля в порядку вашої map. Не сортуйте їх.
- **Версія 2.** Дескриптори `avro_json_workflow_task_responses_v2` і
  `avro_json_activity_arguments_v2` — це обіцянка Server щодо цього порядку в
  обидва боки. Реєструйте прапорці версії 2, коли їх оголошено. Servers до
  Native 3.56.0 включно записували вхідні дані Avro JSON у порядку ключів
  UTF-8, тож на таких Servers worker, чиї map зберігають порядок вставлення, має
  записувати бінарним значення, які він читає назад у процесі, як-от результати
  side effect і local activity.
- **Звичайний JSON.** Цей порядок діє для оболонок payload. Поле `output` у
  відповіді `GET /api/workflows/{id}`, записане звичайним JSON, показує ключі
  map відсортованими.
- **Повторні спроби.** Повтор має надсилати свої map у порядку першого запиту:
  повідомлення stream і завершення workflow task порівнюють збережені байти.

## Три умови {#three-gates}

Worker отримує Avro JSON або вважається строгим, лише коли виконуються всі
три умови:

1. **Перемикач Server** для цієї поверхні ввімкнено.
2. **Worker автентифікується** обліковими даними worker, operator або admin.
   З auth driver `none` нічого не перетворюється, а строга реєстрація
   відхиляється.
3. **Рядок реєстрації зберігає прапорець** для поточної incarnation, а запит
   містить `registration_token` цієї реєстрації у своєму JSON-тілі. На запит
   без токена Server відповідає в бінарному форматі, а poll строгого worker
   без токена відхиляється.

Ніщо інше не створює цього повноваження: ні заголовок запиту, ні результат
discovery, ні збережена квитанція poll, ні digest capabilities.

## Реєстрація строгого worker {#registering-a-strict-worker}

Прапорці, потрібні строгій реєстрації, залежать від того, що вона виконує:

| Реєстрація містить | Прапорці |
| --- | --- |
| Лише типи activity | `avro_json_strict_v1`, `avro_json_activity_arguments_v2` (або `_v1`), `activity_delivery_release_v1` |
| Лише типи workflow | `avro_json_strict_v1`, `avro_json_workflow_task_responses_v2` (або `_v1`) |
| Обидва | Усі чотири, і обидва строгі перемикачі ввімкнено |

Server, що з'явився до версії 2, відхиляє строгу реєстрацію, яка містить лише
прапорці версії 2, з `missing_capability`, тож worker ніколи не опитує Server,
який може сортувати свої map.

Строга реєстрація приймається, лише коли Server може дотримати обіцянки для
кожного маршруту, яким користується такий вид worker. Інакше Server відповідає
`409` з `reason: "avro_json_strict_unavailable"`, не записує реєстрацію й
називає умову в `detail`:

| `detail` | Умова |
| --- | --- |
| `strict_switch_off` | Строгий перемикач, потрібний реєстрації, вимкнено. |
| `identity_required` | Використовується auth driver `none`. |
| `workflow_phase_reserved` | Реєстрація містить типи workflow, а ввімкнено лише строгий перемикач activity. |
| `missing_capability` | Бракує прапорця з таблиці вище. |
| `task_delivery_offers_unsupported` | Прапорці містять `task_delivery_offers`. Offers доставляють бінарний формат. |
| `worker_sessions_unsupported` | Маніфест capabilities оголошує підтримку `worker_sessions`. Доставка через сесії не має форми Avro JSON. |

Прийнята відповідь на реєстрацію містить строге підтвердження. Коли ввімкнено
лише строгий перемикач activity, воно таке:

```json
{"avro_json_strict": {"capability": "avro_json_strict_v1", "version": 1, "phase": "activity"}}
```

Коли ввімкнено строгий перемикач workflow, це версія 2. `phase` дорівнює
`workflow`, коли реєстрація містить типи workflow, інакше `activity`, а
`phases` перелічує кожну фазу, яку обслуговує цей Server:

```json
{"avro_json_strict": {"capability": "avro_json_strict_v1", "version": 2, "phase": "workflow", "phases": ["activity", "workflow"]}}
```

**Не виконуйте poll, якщо відповідь не містить цього підтвердження** з
`capability`, що дорівнює `avro_json_strict_v1`. Перевіряйте його під час
кожної реєстрації, зокрема повторної реєстрації після перезапуску Server або
поступового розгортання. Список `capabilities` у відповіді не є
підтвердженням: кожен Server повертає збережені прапорці, зокрема старіший
Server, який нічого не знає про строгий режим і надсилатиме бінарний формат.
Старіший Server не надсилає поля `avro_json_strict`, тому worker, який
дотримується цього правила, зупиняється раніше, ніж може надійти будь-який
бінарний payload.

## Чого може очікувати строгий worker {#what-a-strict-worker-can-expect}

**Жодного бінарного формату.** Кожен payload у кожній відповіді має вигляд
`{"codec":"avro-json","value":…}`. Worker усе одно має читати `codec` кожного
payload. Якщо якийсь із них виявиться бінарним, наприклад після downgrade,
worker не повинен його декодувати. Перевіряйте `codec`, а не наявність ключа
`blob`, бо map у ваших власних даних може мати ключ із таким ім'ям. Worker
звільняє доставку activity через
`POST /api/worker/activity-tasks/{task_id}/release`, якому payload не
потрібен, і припиняє poll.

**Відмови, а не failures.** Task, який строгий worker не може прочитати, йому
не доставляється. Server повертає доставку в чергу без витрати спроби, і task
залишається pending і готовим для будь-якого worker на тій самій черзі, що
читає бінарний формат. Строгий режим ніколи не спричиняє failure, retry,
timeout чи втрату роботи користувача. Звичайні deadlines task усе одно діють,
як і для task, для якого жоден worker не виконує poll.

- **Тимчасова** відмова (конкуренція за codec, читання повноважень, що
  перевищило timeout, реєстрація, замінена під час кодування) залишає task
  непозначеним. Пізніший poll може його доставити.
- **Детермінована** відмова позначає task як strict-ineligible із причиною.
  Пізніші строгі polls пропускають його ще до claim, тож строгому worker його
  більше не пропонують. Позначка бюджету записує межі, відносно яких її
  виміряно. Після того як оператор їх підвищить, task знову пропонують строгим
  workers, і його позначають знову, якщо він усе ще не вміщується.

**Утримувані polls.** Poll із відмовою не відповідає одразу. Він знову виконує
claim, пропускаючи позначені tasks, доки не доставить task або не закінчиться
його власне очікування (`timeout_seconds` чи типове значення Server). Після
тимчасової відмови він коротко чекає перед наступним claim. Порожня відповідь
є звичайним порожнім poll, а не сигналом негайно виконати poll знову.

**Workflow tasks перевіряються під час claim.** Перш ніж строгий workflow
worker отримає lease на workflow task, Server читає всю історію run і
перевіряє, що кожен payload перетворюється в межах лімітів. Тому строгий
worker ніколи не тримає lease, пізнішу сторінку історії якого не може
прочитати. Tasks query та валідації update перевіряються так само, з їхніми
власними аргументами. Такий task, який строгий worker не може прочитати,
пропускається без позначки, і на нього відповідає worker, що читає бінарний
формат, або він завершується за власним deadline.

**Видимі позначки.** Task, позначений як strict-ineligible, видно в трьох
місцях:

- **Describe.** Запис activity у
  `GET /api/workflows/{id}/runs/{runId}/activities` містить
  `"avro_json_strict": {"eligible": false, "reason": "…"}`. Готовий workflow
  task run видно в `GET /api/workflows/{id}/runs/{runId}` як
  `"avro_json_strict": {"workflow_task": {"eligible": false, "reason": "…", "task_id": "…"}}`.
- **Діагностика task queue.** `GET /api/task-queues/{name}` містить
  `avro_json_strict` з `ineligible_ready_activity_tasks`,
  `ineligible_ready_workflow_tasks` і кількістю для кожної причини.
- **Метрика.** `GET /metrics` містить
  `dw_avro_json_strict_declines_total{reason}`, яка рахує кожну відмову,
  тимчасову (`reason="transient"`) чи детерміновану.

| `reason` | Причина | Що підвищує ліміт |
| --- | --- | --- |
| `arguments_not_inline` | Аргументи task є посиланням на external payload або іншою не-inline оболонкою. | — |
| `arguments_not_value` | Аргументи не є одним повним inline Value, наприклад це захищений фрейм. | — |
| `arguments_over_budget` | Бінарна оболонка аргументів або їхня оболонка Avro JSON перевищує inline-межу, або відповідь перевищує `DW_MAX_PAYLOAD_BYTES`. | `DW_V2_LIMIT_PAYLOAD_SIZE_BYTES` або `DW_MAX_PAYLOAD_BYTES` |
| `response_over_budget` | Відповідь вміщується в `DW_MAX_PAYLOAD_BYTES`, але не в місце, що залишається після заголовків capabilities-digest worker. Для workflow task: його перша сторінка, скорочена до однієї події, все одно не вміщується. | `DW_MAX_PAYLOAD_BYTES` або менші заголовки digest |
| `history_not_inline` | Payload в історії run є зовнішнім посиланням або іншою не-inline оболонкою. | — |
| `history_not_value` | Payload історії не є одним повним inline Value, наприклад це захищений фрейм. | — |
| `history_over_budget` | Payload історії або одна подія історії перевищує inline-межу чи бюджет сторінки історії. | `DW_V2_LIMIT_PAYLOAD_SIZE_BYTES` або `DW_MAX_PAYLOAD_BYTES` |
| `transient` | Лише в метриці: відмова, яку пізніший poll може не повторити. | — |

Різниця між двома причинами, пов'язаними з бюджетом, важлива під час вибору
лімітів. `arguments_over_budget` означає, що сам payload завеликий як Avro
JSON. `response_over_budget` означає, що payload вміщується, а не вміщується
лише вся відповідь разом із власними заголовками digest worker.

**Інші маршрути.**

- Offers і сесії worker відхиляються під час реєстрації. Claim для строгої
  реєстрації, що надходить не з її власного строгого poll, наприклад carried
  poll activity у completion, відхиляється з
  `409 avro_json_strict_route_unsupported`.
- Сторінка `…/history` строгого worker, яку не можна надіслати як Avro JSON,
  відхиляється з `503 avro_json_strict_unavailable`
  (`detail: "projection_unavailable"`). Повторіть запит сторінки.
- Completion фіксується першим. Якщо його carried workflow poll не вдається
  перетворити, task повертається в чергу, а відповідь надходить без
  `workflow_poll`. Виконуйте poll як зазвичай.
- Activity continuation, відновлений workflow task якого строгий worker не
  може прочитати, відмовляє з `reason: "avro_json_projection"`, а результат
  activity записується як зазвичай. Історія continuation, яку не вдається
  перетворити, відповідає `eligible: false` з тією самою причиною. Admit
  activity записує `ActivityStarted`, тому перед continuation версії 2 строгий
  worker читає `history_through_sequence` і `history_last_event_id` з історії
  continuation.

Тримайте щонайменше один worker, що читає бінарний формат, на кожній черзі,
яку обслуговують строгі workers. Якщо на черзі лише строгі workers, позначений
task чекає, і це видно, доки poll не виконає worker, що читає бінарний формат,
або оператор не підвищить ліміти.

## Розгортання та відкат {#rollout-and-rollback}

Розгортайте в порядку залежностей:

1. Оновіть кожен вузол Server до Native 3.55.0 або новішої версії, з усіма
   вимкненими перемикачами.
2. Увімкніть перемикачі input, `DW_AVRO_JSON_ACTIVITY_WORKER_INPUT_ENABLED`
   і `DW_AVRO_JSON_WORKFLOW_WORKER_INPUT_ENABLED`. Worker, який читає Avro
   JSON, має вміти його записувати.
3. Увімкніть перемикачі відповідей, `DW_AVRO_JSON_ACTIVITY_ARGUMENTS_ENABLED`
   і `DW_AVRO_JSON_WORKFLOW_TASK_RESPONSES_ENABLED`. Workers з opt-in тепер
   отримують Avro JSON із fallback на бінарний формат.
4. Увімкніть строгі перемикачі, `DW_AVRO_JSON_STRICT_ACTIVITY_WORKERS_ENABLED`
   і `DW_AVRO_JSON_STRICT_WORKFLOW_WORKERS_ENABLED`.
5. Запустіть строгі workers, залишивши на кожній черзі worker, що читає
   бінарний формат.

Кожен крок — це перезапуск із новим середовищем. Під час старту Server
відхиляє перемикач, вимоги якого вимкнені, тож на одному вузлі крок не можна
виконати не за порядком. У кластері завершіть крок на кожному вузлі перед
наступним: строгий poll, що потрапляє на вузол із вимкненим перемикачем,
відхиляється з `strict_switch_off`, і нічого бінарного не надсилається.

Відкочуйте у зворотному порядку, перезапускаючи на тій самій базі даних:

1. Вимкніть строгі перемикачі. Polls збереженої строгої реєстрації
   відхиляються з `409 avro_json_strict_unavailable` (`strict_switch_off`)
   до будь-якого claim, а нову строгу реєстрацію Server не приймає. Позначки
   залишаються на своїх tasks і ігноруються: бінарні workers виконують claim
   кожного task, позначеного чи ні.
2. Вимкніть перемикачі відповідей. Workers з opt-in знову отримують бінарний
   формат.
3. Зупиніть workers, які записують Avro JSON, а потім вимкніть перемикачі
   input. З вимкненим перемикачем input оболонка `avro-json` у його полях
   відхиляється з `422` і нічого не записується.

Перетворювати рядки не потрібно в жодному напрямку. Server, старіший за
3.55.0, не надсилає строгого підтвердження, тож строгий worker, який його
перевіряє, ніколи не виконує poll до такого Server.

## Офіційні SDK {#first-party-sdks}

Типово SDK записують і читають бінарний Avro. Кожен SDK може ввімкнути opt-in
для Avro JSON на маршрутах, які оголошує Server. Використовуйте ці релізи або
новіші:

| SDK | Реліз | Опція |
| --- | --- | --- |
| Go | v1.4.0 | `client.Config{AvroJSON: true}` для клієнта і `worker.Config{AvroJSON: true}` для worker |
| PHP | 3.57.0 | `new Client(..., avroJson: true)`. `Worker` використовує налаштування свого клієнта. Laravel bridge читає `DURABLE_WORKFLOW_AVRO_JSON`, а Symfony bundle читає `durable_workflow.avro_json`. |
| Python | 2.49.0 | `Client(..., avro_json=True)`. `Worker` використовує налаштування свого клієнта. |
| Rust | 5.16.0 | `Client::builder(url).avro_json(true)`. `Worker` використовує налаштування свого клієнта. |
| TypeScript | 0.1.1 | `avroJson: true` у параметрах `Client` або `Worker` |

Опція вперше з’явилася в Go v1.1.0, PHP 3.55.0, Python 2.47.0 і Rust 5.15.0.
PHP 3.55.0 і Python 2.47.0 сортують maps у відповідях workflow task, які
читають як Avro JSON, а PHP 3.55.1 і Python 2.47.1 читають ці відповіді в
бінарному форматі. Оновіть їх, перш ніж вмикати
`DW_AVRO_JSON_WORKFLOW_TASK_RESPONSES_ENABLED`.

SDK з opt-in робить чотири речі:

- **Читає discovery.** Він надсилає Avro JSON лише на маршрут, поле якого
  оголошено: signals і updates з `request_id`, `signal_input` у
  signal-with-start, додавання повідомлень stream і записи worker. Вхідні дані
  запуску та аргументи query не мають перемикача, тож лишаються бінарними.
  Захищені payloads і зовнішні посилання ніколи не перетворюються. SDK для PHP
  і Python також лишають бінарними результати побічних ефектів і локальних
  activity, бо код workflow уже прочитав ці значення в їхньому власному
  порядку ключів.
- **Запитує відповіді Avro JSON у збереженому порядку.** Кожен SDK реєструє
  `avro_json_workflow_task_responses_v2`, коли Server його оголошує, як це
  роблять Native 3.57.0 і новіші
  ([Server #1794](https://github.com/durable-workflow/server/issues/1794)). Він
  перетворює кожен отриманий payload Avro JSON назад у бінарний формат у тому
  порядку, в якому надійшли члени, тож має збережені байти, як і бінарний
  worker, перш ніж їх побачать код workflow, replay або перевірки історії
  ([Порядок map](#map-order)). Servers до Native 3.56.0 включно оголошують лише
  версію 1 і зберігали вхідні дані Avro JSON у відсортованому порядку ключів. З
  ними SDK для PHP і Python, чиї maps зберігають порядок вставлення, нічого не
  реєструють і читають бінарний формат. SDK для Go і Rust, чиї maps завжди
  відсортовані, натомість реєструють `avro_json_workflow_task_responses_v1`.
- **Запитує аргументи activity як Avro JSON.** Аргументи activity надходять як
  Avro JSON лише в provisional poll activity, тож для цього потрібна
  provisional delivery activity (`activity_delivery_release_v1`). Кожен worker
  SDK з activities типово її погоджує, незалежно від того, ввімкнено опцію чи
  ні: Go з v1.4.0, PHP з 3.57.0 і Python з 2.49.0, як це вже робив Rust.
  Worker підтверджує кожну доставку, перш ніж activity запуститься. Worker, що
  завершує роботу, повертає доставку, яку ще не почав виконувати, а
  непідтверджене резервування спливає на Server; в обох випадках наступний
  worker запускає її як спробу 1, без запису збою чи повтору. Коли опцію
  ввімкнено, SDK далі реєструє `avro_json_activity_arguments_v2`, якщо Server
  його оголошує, як це роблять Native 3.57.0 і новіші з увімкненим
  `DW_AVRO_JSON_ACTIVITY_ARGUMENTS_ENABLED`. Він перетворює аргументи назад у
  бінарний формат у порядку членів, перш ніж їх прочитає activity. На Servers,
  які оголошують лише версію 1, SDK для Go і Rust реєструють
  `avro_json_activity_arguments_v1`, а SDK для PHP і Python нічого не
  реєструють. Activity читає ті самі значення, що й на бінарному worker. У PHP
  і Python `{"b":1,"a":2}` надходить в activity як `b, a`. Maps у Go і Rust
  власного порядку членів не мають.
- **Сам переходить на бінарний fallback.** Якщо payload не вдається
  перетворити локально, SDK надсилає бінарний формат. Якщо Server відповідає
  `422` з `unsupported_payload_codec`, наприклад вузол, перемикач якого ще
  вимкнений під час поступового розгортання, SDK один раз повторно надсилає
  той самий запит у бінарному форматі з тим самим ключем або lease. Цей `422`
  нічого не записав, тож повторне надсилання — перший запис. Після цього
  маршрут лишається бінарним, доки SDK знову не прочитає discovery.

Workers SDK — це workers з opt-in, а не строгі workers. Вони зберігають свій
бінарний codec, тож бінарний fallback Server завжди до них доходить. Строгий
режим призначений для workers без бібліотеки Avro, як у прикладі нижче.

Результати, історії та експорти однакові незалежно від того, чи ввімкнув SDK
opt-in, тож вмикання або вимикання опції не потребує міграції й не впливає на
replay.

## Приклад: Python workers лише зі стандартною бібліотекою {#example-standard-library-python-workers}

Ця коротша версія того, що створює [`dw scaffold`](#dw-scaffold), показує
запити, які робить строгий worker. У ній немає поновлення lease, повторних
спроб після втрати з'єднання та коректного завершення роботи, тому для
справжньої роботи використовуйте згенеровані скрипти.

Ці workers використовують лише стандартну бібліотеку Python, без модуля `avro`
чи `fastavro`. Activity worker виконує `greet`. Workflow worker виконує
`greeting`, який планує `greet` із вхідними даними workflow і завершується з
результатом activity. Жоден із них ніколи не отримує бінарний Avro. Вони
реєструють прапорці версії 2, тому потребують Native Server 3.57.0 або новішого.

Запустіть Server з усіма ввімкненими перемикачами. Опублікований образ
зберігає дані в SQLite усередині контейнера:

```bash
docker run --rm -p 8080:8080 \
  -e DW_AUTH_TOKEN=dev-token \
  -e DW_AVRO_JSON_ACTIVITY_ARGUMENTS_ENABLED=true \
  -e DW_AVRO_JSON_ACTIVITY_WORKER_INPUT_ENABLED=true \
  -e DW_AVRO_JSON_STRICT_ACTIVITY_WORKERS_ENABLED=true \
  -e DW_AVRO_JSON_WORKFLOW_WORKER_INPUT_ENABLED=true \
  -e DW_AVRO_JSON_WORKFLOW_TASK_RESPONSES_ENABLED=true \
  -e DW_AVRO_JSON_STRICT_WORKFLOW_WORKERS_ENABLED=true \
  %%artifact.serverDockerHubImage%%
```

Збережіть спільні допоміжні функції як `strict_json.py`. Вони перетворюють
значення Python на Avro JSON і навпаки та реєструють worker, лише коли Server
підтверджує строгий режим:

```python
"""Avro JSON helpers and a strict worker's HTTP client, standard library only."""
import http.client
import json
import os
import time
import urllib.parse
import uuid

SERVER = urllib.parse.urlparse(os.environ.get("DW_SERVER_URL", "http://localhost:8080"))
TOKEN = os.environ["DW_AUTH_TOKEN"]
QUEUE = os.environ.get("DW_TASK_QUEUE", "json-only")
P = "durable_workflow.protocol."


def call(path, body):
    """POST a worker-protocol request and return (status, answer)."""
    connection = http.client.HTTPConnection(SERVER.hostname, SERVER.port or 80, timeout=60)
    connection.request("POST", path, body=json.dumps(body), headers={
        "authorization": "Bearer " + TOKEN, "content-type": "application/json",
        "accept": "application/json", "x-namespace": "default",
        "x-durable-workflow-protocol-version": "1.20"})
    response = connection.getresponse()
    raw = response.read().decode()
    return response.status, (json.loads(raw) if raw else None)


def register(body, phase):
    """Register, and refuse to poll without the strict confirmation."""
    # Strict workers declare no worker sessions: their delivery is binary.
    body["capability_manifest"] = {feature: {"supported": False, "minimum_protocol_version": "1.18"}
                                   for feature in ("local_activities", "worker_sessions", "sticky_execution")}
    status, answer = call("/api/worker/register", body)
    assert status == 201, (status, answer)
    confirmation = answer.get("avro_json_strict") or {}
    if confirmation.get("capability") != "avro_json_strict_v1" or confirmation.get("phase") != phase:
        raise SystemExit(f"no strict confirmation, so no poll: {answer}")
    return answer["registration_token"]


def poll(kind, registration, token):
    """Poll once and return (task, token). A stale registration registers again,
    which checks the strict confirmation again."""
    status, answer = call(f"/api/worker/{kind}-tasks/poll", {
        "worker_id": registration["worker_id"], "task_queue": QUEUE, "timeout_seconds": 30,
        "poll_request_id": str(uuid.uuid4()), "registration_token": token})
    assert status == 200, (status, answer)
    if answer.get("poll_status") == "stale_worker_registration":
        time.sleep(5)
        return None, register(registration, kind)
    return answer.get("task"), token


def binary_payloads(node):
    """Paths of binary Avro payloads in an answer. A strict worker gets none."""
    found = []
    if isinstance(node, dict):
        if node.get("codec") == "avro":
            return ["$"]
        for key, value in node.items():
            # The Server describes its features under this key, and some of the
            # descriptions name the codec "avro". They aren't payloads.
            if key != "server_capabilities":
                found += [f"{key}.{path}" for path in binary_payloads(value)]
    elif isinstance(node, list):
        for index, value in enumerate(node):
            found += [f"{index}.{path}" for path in binary_payloads(value)]
    return found


def decode(envelope):
    """An {"codec":"avro-json","value":...} envelope as a Python value."""
    assert envelope["codec"] == "avro-json", envelope
    return _from_datum(envelope["value"])


def _from_datum(datum):
    inner = datum["value"]
    if inner is None:
        return None
    (branch, record), = inner.items()
    kind = branch[len(P):]
    if kind == "BooleanValue":
        return record["boolean"]
    if kind == "LongValue":
        return int(record["long"])
    if kind == "DoubleValue":
        return float(record["double"])
    if kind == "StringValue":
        return record["string"]
    if kind == "BytesValue":
        return record["bytes"].encode("latin-1")
    if kind == "ArrayValue":
        return [_from_datum(item) for item in record["items"]]
    if kind == "MapValue":
        return {key: _from_datum(item) for key, item in record["entries"].items()}
    raise ValueError(f"unknown Value branch {branch}")


def encode(value):
    """A Python value as an {"codec":"avro-json","value":...} envelope."""
    return {"codec": "avro-json", "value": _to_datum(value)}


def _to_datum(value):
    if value is None:
        return {"value": None}
    if isinstance(value, bool):
        return {"value": {P + "BooleanValue": {"boolean": value}}}
    if isinstance(value, int):
        return {"value": {P + "LongValue": {"long": value}}}
    if isinstance(value, float):
        return {"value": {P + "DoubleValue": {"double": value}}}
    if isinstance(value, str):
        return {"value": {P + "StringValue": {"string": value}}}
    if isinstance(value, bytes):
        return {"value": {P + "BytesValue": {"bytes": value.decode("latin-1")}}}
    if isinstance(value, (list, tuple)):
        return {"value": {P + "ArrayValue": {"items": [_to_datum(item) for item in value]}}}
    if isinstance(value, dict):
        return {"value": {P + "MapValue": {"entries": {str(key): _to_datum(item) for key, item in value.items()}}}}
    raise TypeError(f"{type(value).__name__} has no Value branch")
```

Збережіть activity worker як `activity_worker.py`:

```python
"""A strict activity worker: it never receives binary Avro."""
import uuid

from strict_json import QUEUE, binary_payloads, call, decode, encode, poll, register

registration = {
    # One ID per process. Two processes that share one take each other's work.
    "worker_id": f"json-only-activities-{uuid.uuid4()}", "task_queue": QUEUE, "runtime": "python",
    "supported_workflow_types": [], "supported_activity_types": ["greet"],
    "capabilities": ["avro_json_strict_v1", "avro_json_activity_arguments_v2", "activity_delivery_release_v1"],
}
token = register(registration, phase="activity")
print("registered for greet", flush=True)

while True:
    task, token = poll("activity", registration, token)
    if not task:
        continue  # an empty answer is an ordinary empty poll
    path = f"/api/worker/activity-tasks/{task['task_id']}"
    fence = {"lease_owner": task["lease_owner"], "activity_attempt_id": task["activity_attempt_id"],
             "registration_token": token}
    if binary_payloads(task):
        # Never decode binary: release the delivery and stop polling.
        call(path + "/release", fence)
        raise SystemExit("binary payload: released and stopped")
    status, admitted = call(path + "/admit", fence)
    assert status == 200, (status, admitted)
    name, = decode(task["arguments"])
    status, done = call(path + "/complete", {**fence, "result": encode(f"Hello, {name}!")})
    assert status == 200 and done["recorded"], (status, done)
    print("completed", task["activity_type"], "for", name, flush=True)
```

Збережіть workflow worker як `workflow_worker.py`:

```python
"""A strict workflow worker: it reads and writes Avro JSON only."""
import uuid

from strict_json import QUEUE, binary_payloads, call, poll, register

registration = {
    "worker_id": f"json-only-workflows-{uuid.uuid4()}", "task_queue": QUEUE, "runtime": "python",
    "supported_workflow_types": ["greeting"], "supported_activity_types": [],
    "capabilities": ["avro_json_strict_v1", "avro_json_workflow_task_responses_v2"],
}
token = register(registration, phase="workflow")
print("registered for greeting", flush=True)


def history(task):
    """Every history event of the task, following the page token."""
    events, page_token = list(task.get("history_events", [])), task.get("next_history_page_token")
    while page_token:
        status, page = call(f"/api/worker/workflow-tasks/{task['task_id']}/history", {
            "lease_owner": task["lease_owner"], "workflow_task_attempt": task["workflow_task_attempt"],
            "next_history_page_token": page_token, "registration_token": token})
        assert status == 200 and not binary_payloads(page), (status, page)
        events += page["history_events"]
        page_token = page.get("next_history_page_token")
    return events


while True:
    task, token = poll("workflow", registration, token)
    if not task:
        continue
    assert not binary_payloads(task), "a strict worker is never sent binary"
    completed = [event for event in history(task) if event["event_type"] == "ActivityCompleted"]
    if completed:
        # The activity's result is already an Avro JSON envelope: return it.
        commands = [{"type": "complete_workflow", "result": completed[-1]["payload"]["result"]}]
    else:
        # The workflow's arguments are already Avro JSON: pass them on.
        commands = [{"type": "schedule_activity", "activity_type": "greet", "arguments": task["arguments"]}]
    status, done = call(f"/api/worker/workflow-tasks/{task['task_id']}/complete", {
        "lease_owner": task["lease_owner"], "workflow_task_attempt": task["workflow_task_attempt"],
        "commands": commands, "registration_token": token})
    assert status == 200 and done["recorded"], (status, done)
    print("completed", task["workflow_id"], "with", commands[0]["type"], flush=True)
```

Запустіть кожен worker в окремому терміналі, у каталозі з цими трьома
файлами:

```bash
export DW_AUTH_TOKEN=dev-token
python3 activity_worker.py
```

```bash
export DW_AUTH_TOKEN=dev-token
python3 workflow_worker.py
```

`DW_SERVER_URL` (типово `http://localhost:8080`) і `DW_TASK_QUEUE`
(типово `json-only`) вибирають інший Server або чергу. Запустіть workflow і
прочитайте його результат:

```bash
curl -sS -X POST http://localhost:8080/api/workflows \
  -H 'Authorization: Bearer dev-token' \
  -H 'X-Durable-Workflow-Control-Plane-Version: 2' \
  -H 'Content-Type: application/json' \
  -d '{"workflow_id":"hello-ada","workflow_type":"greeting","task_queue":"json-only","input":["Ada"]}'

curl -sS http://localhost:8080/api/workflows/hello-ada \
  -H 'Authorization: Bearer dev-token' \
  -H 'X-Durable-Workflow-Control-Plane-Version: 2'
```

`status` run дорівнює `completed`, а його `output` — `Hello, Ada!`. Workers
виводять:

```text
registered for greet
completed greet for Ada
```

```text
registered for greeting
completed hello-ada with schedule_activity
completed hello-ada with complete_workflow
```

Справжній workflow worker виконує replay усієї історії для кожного task, як
це робить SDK. Цей лише шукає результат activity, чого достатньо для
двокрокового workflow.

## Контракти {#contracts}

Репозиторій Server містить нормативні контракти:

- [Строгий режим Avro JSON](https://github.com/durable-workflow/server/blob/main/docs/contracts/avro-json-strict-mode.md)
- [Аргументи Avro JSON у provisional polls activity](https://github.com/durable-workflow/server/blob/main/docs/contracts/avro-json-activity-poll.md)
- [Відповіді workflow task в Avro JSON](https://github.com/durable-workflow/server/blob/main/docs/contracts/avro-json-workflow-task-responses.md)
- [Вхідні дані Avro JSON](https://github.com/durable-workflow/server/blob/main/docs/contracts/avro-json-ingress.md) для вхідних даних workers, signals, updates і stream

## Пов'язані настанови {#related-guides}

- [Worker-протокол](/docs/polyglot/worker-protocol/) визначає polls,
  leases і completions, якими користуються ці workers.
- [Протокол Avro Value](/docs/polyglot/avro-value-protocol/) визначає схему
  Value, яку передають обидва кодування.
- [Довідник конфігурації Server](/docs/polyglot/server-config-reference/#native-server-3x)
  перелічує всі налаштування Native.
