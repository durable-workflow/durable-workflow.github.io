---
sidebar_position: 3
title: Довідник конфігурації Server
description: Довідник змінних середовища Durable Workflow Server, типових значень, старих назв і налаштувань бази даних.
tags:
  - server
  - config
  - reference
  - operations
keywords:
  - конфігурація Durable Workflow Server
  - змінні середовища DW
  - перевірка середовища Server
  - середовище workflow Server
---

# Довідник конфігурації Server {#server-config-reference}

Ця сторінка перелічує операторські змінні середовища `DW_*` Durable Workflow
Server. Використовуйте її для шаблонів розгортання та перевірки
production-конфігурації. Server також читає змінні бази даних із розділу
[Змінні інфраструктури runtime](#runtime-infrastructure-variables).

## Як Server читає налаштування {#native-server-3x}

Server читає середовище один раз під час старту процесу й не має кешу
конфігурації. Щоб змінити налаштування, перезапустіть або замініть процес
Server. Налаштування, яке Server не може виконати, зупиняє старт. Повідомлення
про помилку називає налаштування, прийнятне значення й причину.

Server 3.68.0 і новіші читають `DW_INVOCABLE_CARRIERS_PATH` — шлях до файлу `durable-workflow.invocable-carriers.config`. Файл перелічує єдині endpoint, до яких можуть звертатися сервісні виклики, прив'язані до invocable carrier (`invocable_http`). Server читає його один раз під час старту, а некоректний файл зупиняє старт із повідомленням, що називає carrier і порушене правило. Див. [invocable carriers для сервісних викликів](./invocable-carrier.md#service-call-invocable-carriers) і [Invocable carriers](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#invocable-carriers) у довіднику Server.

Нативний 3.9.1 підтримує опційне керування прийняттям роботи за сховищем через локальне спостереження, опубліковане оператором. Укажіть абсолютний шлях у `DW_STORAGE_ADMISSION_FILE` і очікувану ідентичність джерела в `DW_STORAGE_ADMISSION_SOURCE`; `DW_STORAGE_ADMISSION_MAX_AGE_SECONDS` типово дорівнює 15 (діапазон 1–300). Якщо шлях і джерело не задані, функцію вимкнено. Відсутні, неправильні чи застарілі спостереження відхиляють нову роботу з `503 storage_admission_unavailable`; `draining` або `fenced` відхиляють її з `503 storage_pressure`. Readiness також повертає 503, тоді як стан бази може залишатися 200. [Опубліковані перевірки читача файлу 3.9.1](https://github.com/durable-workflow/server/issues/951#issuecomment-6853859351) підтверджують ці випадки та відновлення після атомарної заміни файлу. Вони не кваліфікують фізичне вимірювання квот. Це керування прийняттям, а не огорожа запису чи резервування байтів.

Нативний 3.9.2 додатково вимагає, щоб уже відкритий дескриптор спостереження належав root або ефективному UID Server. Чужий власник спричиняє `storage_admission_unavailable`; перевірки власника/типу/режиму/вмісту використовують той самий дескриптор. Оператори мають забезпечити довірені батьківські каталоги та потрібне відображення контейнера лише для читання: runtime не перевіряє власність батьківських каталогів. [Опубліковане виправлення 3.9.2](https://github.com/durable-workflow/server/releases/tag/3.9.2#storage-admission-observation-ownership) не підтверджує приймання фізичного збирача й не додає винятку для завантаження завершень під час `draining`.

Кожен процес Server відкриває щонайбільше чотири з'єднання з базою даних. Для
query tasks діє фіксована межа: 16 незавершених або орендованих tasks на
namespace. Понад неї нові queries відхиляються з HTTP `429` і
`query_task_queue_full`. Щоб обмежити паралельність tasks, визначте кількість
slots кожного SDK worker і кількість workers. Див.
[Допуск черги завдань](/docs/polyglot/task-queue-admission).

Server також читає такі налаштування:

- `DW_BIND_ADDRESS`: адреса прослуховування. Бінарний файл типово використовує
  `127.0.0.1:8080`; опублікований образ задає `0.0.0.0:8080`.
- `DW_RUST_MAINTENANCE_LOOP`: `1` або `true` додає прохід відновлення
  (відновлення tasks і тайм-аути activity) до внутрішньопроцесного циклу
  таймерів і розкладів. Опублікований образ задає `1`, бо не має окремого
  scheduler.
- `DW_RUST_EXPERIMENTAL`: потрібне зі значенням `1` лише для development-збірок
  без версії випуску. Образам випуску воно не потрібне.
- `DW_V2_LIMIT_HISTORY_TRANSACTION_ROWS` (стара назва
  `WORKFLOW_V2_LIMIT_HISTORY_TRANSACTION_ROWS`): найбільша кількість рядків,
  яку одне завершення workflow task може записати в одній транзакції.
- `DW_WORKER_LEASE_CREDENTIAL`, `DW_WORKER_REGISTRATION_RETENTION_SECONDS`, `DW_HTTP_ACCESS_LOG`, `DW_HTTP_BODY_READ_TIMEOUT_SECONDS`, `DW_TRANSITION_RUN_SNAPSHOT`, а також пороги попереджень і fan-out для історії. Їх і всі інші налаштування описує [довідник змінних середовища Server](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#environment-variable-reference).
- `DW_VIEWER_TOKEN`: токен `viewer` лише для читання. Він має відрізнятися
  від усіх інших токенів.
- `DW_WATERLINE_ENABLED` (типово `false`), `DW_WATERLINE_PATH` (типово
  `/waterline`), `DW_WATERLINE_COOKIE_SECURE` (типово `true`),
  `DW_WATERLINE_SESSION_TTL_SECONDS` (типово `28800`),
  `DW_WATERLINE_SESSION_IDLE_SECONDS` (типово `1800`),
  `DW_WATERLINE_ENV_NAME` і `DW_WATERLINE_ENV_COLOR` (старі назви
  `WATERLINE_ENV_NAME` і `WATERLINE_ENV_COLOR`):
  [UI Waterline у складі Server](/docs/monitoring#built-in-waterline),
  починаючи з 3.52.1.
- `DW_ACTIVITY_FAILURE_CAUSES_ENABLED` (за замовчуванням `false`, з 3.54.0): `true` або `1` приймає ланцюжок причин у звітах про збої віддалених активностей і оголошує можливість `activity_failure_cause_chain`. З будь-яким значенням, крім `true`, `false`, `1` або `0`, Server не запускається. Після вимкнення збережені ланцюжки та обмеження щодо читачів залишаються. Порядок розгортання описано в розділі [Ланцюжки причин збоїв активностей](/docs/failures-and-recovery#activity-failure-cause-chains).
- Перемикачі Avro JSON, кожен типово `false`:
  `DW_AVRO_JSON_ACTIVITY_ARGUMENTS_ENABLED` (з 3.43.0),
  `DW_AVRO_JSON_SIGNAL_INPUT_ENABLED` (з 3.53.0),
  `DW_AVRO_JSON_SELECTED_RUN_SIGNAL_INPUT_ENABLED` і
  `DW_AVRO_JSON_SIGNAL_WITH_START_INPUT_ENABLED` (з 3.54.0), а з 3.55.0 —
  `DW_AVRO_JSON_ACTIVITY_WORKER_INPUT_ENABLED`,
  `DW_AVRO_JSON_WORKFLOW_WORKER_INPUT_ENABLED`,
  `DW_AVRO_JSON_WORKFLOW_TASK_RESPONSES_ENABLED`,
  `DW_AVRO_JSON_STRICT_ACTIVITY_WORKERS_ENABLED` і
  `DW_AVRO_JSON_STRICT_WORKFLOW_WORKERS_ENABLED`, а з 3.56.0 —
  `DW_AVRO_JSON_UPDATE_INPUT_ENABLED` і
  `DW_AVRO_JSON_MESSAGE_STREAM_INPUT_ENABLED`. Кожен приймає `true`,
  `false`, `1` або `0`. З будь-яким іншим значенням, а також з увімкненим
  перемикачем, перемикачі-вимоги якого вимкнені, Server не запускається.
  [Workers з Avro JSON і строгі workers лише з JSON](/docs/polyglot/avro-json-workers/)
  описує, що робить кожен перемикач, і порядок розгортання.

## Як застосовуються зміни {#how-changes-take-effect}

Під час поступового оновлення кожна репліка застосовує налаштування, з якими
вона стартувала, тому одна репліка API може прийняти запит, а інша відхилити
його. Якщо зміна ліміту має застосуватися узгоджено:

1. Призупиніть нові запити клієнтів і вилучіть відповідні репліки API з ingress.
   Дочекайтеся завершення поточних запитів.
2. Застосуйте однакову конфігурацію до кожної репліки й перезапустіть або
   замініть їх.
3. Перевірте журнали старту на помилки конфігурації, readiness і змінений
   ліміт перед відновленням ingress та нових запитів клієнтів. Дивіться
   [посібник із розгортання та readiness](/docs/deployment#readiness-contract).

Операторські налаштування, що зберігаються в базі даних, мають інший життєвий
цикл. Успішні зміни нижче доступні наступним операціям без перезапуску Server:

| Налаштування | Зміна без перезапуску | Область дії та обмеження |
| --- | --- | --- |
| Опис namespace і retention | [`PUT /api/namespaces/{namespace}`](/docs/polyglot/server-api-reference#namespace-and-storage) або [`dw namespace:update`](/docs/polyglot/cli-reference#namespace-and-search-attribute-commands) | Політика retention керує наступними проходами очищення. Її зміна не відновлює вже видалені дані. Дивіться [retention Server](/docs/polyglot/server#retention). |
| Політика external payload storage namespace | [`PUT /api/namespaces/{namespace}/external-storage`](/docs/features/external-payload-storage#configuring-a-namespace) | Змінює збережену політику namespace. Конфігурація процесу все одно потребує перезапуску за процедурою вище. Збережіть доступ до об'єктів, на які посилаються наявні runs. |
| Визначення search attributes namespace | [`POST` / `DELETE /api/search-attributes`](/docs/polyglot/server-api-reference#schedules-and-search-attributes) | Оновлює реєстрацію для наступних запитів. Не переписує історію workflow і не замінює ліміти розміру та кількості із середовища. |

Стандартні значення та обмеження `DW_*` у цьому довіднику залишаються
конфігурацією процесу, якщо документована операція control plane явно не
змінює збережений стан. Server не опитує конфігураційні файли на зміни.

## Застосування контракту {#how-the-contract-is-enforced}

Під час старту Server попереджає про невідомі змінні `DW_*` та старі назви.
Установіть `DW_ENV_AUDIT_STRICT=1`, щоб він відмовлявся запускатися, а не
стартував із попередженнями.

```bash
DW_ENV_AUDIT_STRICT=1
DW_AUTH_DRIVER=token
DW_AUTH_TOKEN="${DW_AUTH_TOKEN}"
DW_ADMIN_TOKEN="${DW_ADMIN_TOKEN}"
DW_OPERATOR_TOKEN="${DW_OPERATOR_TOKEN}"
DW_WORKER_TOKEN="${DW_WORKER_TOKEN}"
```

Застарілі назви працюють лише як fallback. У кожному новому розгортанні
віддавайте перевагу `DW_*`. Попередження про стару назву означає
незавершену міграцію, навіть якщо Server ще використовує її значення.

## Ідентичність та режим Server {#server-identity-and-mode}

| Змінна | Стандартне значення | Призначення | Застарілий alias |
| --- | --- | --- | --- |
| `DW_SERVER_ID` | ім'я хоста | Ідентифікатор цього процесу Server, який cluster discovery повертає як `server_id`. Дайте кожній репліці власний. | `WORKFLOW_SERVER_ID` |
| `DW_SERVER_KEY` | не задано | Ключ, яким підписуються токени продовження списку schedules. Якщо його не задано, Server використовує `APP_KEY`, а потім `DW_AUTH_TOKEN`. Задайте однакове значення для всіх реплік. | - |

## Автентифікація {#authentication}

| Змінна | Стандартне значення | Призначення | Застарілий alias |
| --- | --- | --- | --- |
| `DW_AUTH_DRIVER` | `token` | Приймається лише `token`. Development-збірки також приймають `none`, який допускає кожен запит як адміністратора. | `WORKFLOW_SERVER_AUTH_DRIVER` |
| `DW_AUTH_TOKEN` | обов'язковий | Обов'язковий спільний bearer token. Якщо токенів ролей не задано, він має повний доступ. Щойно задано токен ролі, він діє як токен адміністратора й більше не має доступу до маршрутів worker. | `WORKFLOW_SERVER_AUTH_TOKEN` |
| `DW_WORKER_TOKEN` | не задано | Bearer token для реєстрації worker, polling, heartbeats і завершення tasks. | `WORKFLOW_SERVER_WORKER_TOKEN` |
| `DW_OPERATOR_TOKEN` | не задано | Bearer token для читання та операторських дій площини керування. | `WORKFLOW_SERVER_OPERATOR_TOKEN` |
| `DW_ADMIN_TOKEN` | не задано | Bearer token для змін namespaces, retention та інших адміністративних дій. | `WORKFLOW_SERVER_ADMIN_TOKEN` |

Для production використовуйте облікові дані з окремими ролями.

## Polling worker та приймання роботи {#worker-polling-and-admission}

Ці значення керують часом long poll і кількістю polls, які утримує вузол.

| Змінна | Стандартне значення | Призначення | Застарілий alias |
| --- | --- | --- | --- |
| `DW_WORKER_POLL_TIMEOUT` | `30` | Типове очікування, якщо запит опитування не містить `timeout_seconds`. SDK перевизначає його; це не максимальне очікування. Дивіться [наскрізні бюджети таймаутів](../deployment.md#worker-long-poll-timeout-budgets). | `WORKFLOW_SERVER_WORKER_POLL_TIMEOUT` |
| `DW_WORKER_LONG_POLL_MAX_CONCURRENT` | не задано | Обмеження утримуваних очікувань poll workflow та activity на весь вузол. Poll, який мав би чекати понад цю межу, одразу отримує `429 long_poll_capacity_exhausted` і `Retry-After: 1`. Якщо не задано, очікування не обмежені. `0` відхиляє кожне очікування. Polls query tasks мають власне обмеження. | `WORKFLOW_SERVER_WORKER_LONG_POLL_MAX_CONCURRENT` |
| `DW_WORKER_LONG_POLL_RESERVED_HTTP_WORKERS` | не задано | З'єднання з базою даних у пулі запитів, які перевірки poll workers залишають вільними для health, readiness і запитів control plane. Якщо не задано, нічого не резервується. | `WORKFLOW_SERVER_WORKER_LONG_POLL_RESERVED_HTTP_WORKERS` |
| `DW_EXPIRED_WORKFLOW_TASK_RECOVERY_SCAN_LIMIT` | `5` | Найбільша кількість workflow tasks, орендованих кожним застарілим worker, яку відновлює одна перевірка poll; щонайменше 1. | `WORKFLOW_SERVER_EXPIRED_WORKFLOW_TASK_RECOVERY_SCAN_LIMIT` |

Sticky execution не має окремих змінних середовища образу Server.
Підтримку sticky execution у кожному SDK описано в
[матриці підтримки сервісного режиму](/docs/polyglot/portable-worker-affinity/).

## Worker-протокол та транспорт query {#worker-protocol-and-query-transport}

| Змінна | Стандартне значення | Призначення | Застарілий alias |
| --- | --- | --- | --- |
| `DW_HISTORY_PAGE_SIZE_DEFAULT` | `500` | Стандартний розмір сторінки читання історії worker. | `WORKFLOW_SERVER_HISTORY_PAGE_SIZE_DEFAULT` |
| `DW_HISTORY_PAGE_SIZE_MAX` | `1000` | Максимальний розмір сторінки читання історії worker. Кожна сторінка містить від 1 до 1000 подій. | `WORKFLOW_SERVER_HISTORY_PAGE_SIZE_MAX` |
| `DW_UPDATE_VALIDATION_TIMEOUT` | `10` | Секунди очікування площиною керування синхронного результату validator update до acceptance. | `WORKFLOW_SERVER_UPDATE_VALIDATION_TIMEOUT` |
| `DW_UPDATE_VALIDATION_LEASE_TIMEOUT` | `5` | Секунди володіння lease task перевірки update, після яких інший worker з підтримкою validator може повторити спробу. | `WORKFLOW_SERVER_UPDATE_VALIDATION_LEASE_TIMEOUT` |
| `DW_QUERY_TASK_TIMEOUT` | `min(max(DW_WORKER_POLL_TIMEOUT + 15, 40), 55)` | Секунди очікування площиною керування відповіді worker на query task. | `WORKFLOW_SERVER_QUERY_TASK_TIMEOUT` |
| `DW_QUERY_TASK_LEASE_TIMEOUT` | `DW_WORKFLOW_TASK_TIMEOUT` | Timeout lease query tasks, переданих workers; щонайменше 1 секунда. Lease ніколи не триває довше за початковий дедлайн query. | `WORKFLOW_SERVER_QUERY_TASK_LEASE_TIMEOUT` |
| `DW_QUERY_TASK_TTL_SECONDS` | `180` | Мінімальний час у секундах, протягом якого Server зберігає рядки результатів query tasks. Він зберігає їх довше, якщо цього потребують timeout query та timeout lease. | `WORKFLOW_SERVER_QUERY_TASK_TTL_SECONDS` |
| `DW_QUERY_TASK_POLL_TIMEOUT` | `5` | Максимальна кількість секунд, яку чекає кожен idle poll query task. | `WORKFLOW_SERVER_QUERY_TASK_POLL_TIMEOUT` |
| `DW_QUERY_TASK_POLL_MAX_CONCURRENT` | не задано | Обмеження утримуваних очікувань poll query tasks і перевірки updates на весь вузол, окреме від `DW_WORKER_LONG_POLL_MAX_CONCURRENT`. Незавершену query task poll усе одно отримує, перш ніж чекати. Якщо не задано, очікування не обмежені. | `WORKFLOW_SERVER_QUERY_TASK_POLL_MAX_CONCURRENT` |
| `DW_WORKFLOW_TASK_TIMEOUT` | `60` | Стандартний timeout lease workflow task у секундах. | `WORKFLOW_TASK_TIMEOUT` |
| `DW_ACTIVITY_TASK_TIMEOUT` | `300` | Стандартний timeout lease activity task, ціле число від 1 до 86400 секунд. З будь-яким іншим значенням Server не запускається. | `ACTIVITY_TASK_TIMEOUT` |
| `DW_WORKER_STALE_AFTER_SECONDS` | `max(DW_WORKER_HEARTBEAT_INTERVAL_SECONDS * 3, 30)` | Секунди після heartbeat worker, коли реєстрація worker стає застарілою. | `WORKFLOW_SERVER_WORKER_STALE_AFTER_SECONDS` |
| `DW_WORKER_HEARTBEAT_INTERVAL_SECONDS` | `10` | Інтервал у секундах, оголошений SDK у підтвердженнях реєстрації та heartbeat worker. | `WORKFLOW_SERVER_WORKER_HEARTBEAT_INTERVAL_SECONDS` |

## Обмеження, retention та метрики {#limits-retention-and-metrics}

Ці налаштування обмежують запити та зростання даних. Якщо застосунок
регулярно наближається до цих значень, віддавайте перевагу меншим payload,
зовнішньому сховищу payload або continue-as-new замість звичного
підвищення обмежень.

| Змінна | Стандартне значення | Призначення | Застарілий alias |
| --- | --- | --- | --- |
| `DW_HISTORY_RETENTION_DAYS` | `30` | Стандартна кількість днів зберігання історії закритих runs, якщо namespace не перевизначає її; ціле число від 1 до 365. З будь-яким іншим значенням Server не запускається. | `WORKFLOW_HISTORY_RETENTION_DAYS` |
| `DW_MAX_PAYLOAD_BYTES` | `2097152` | Максимальна кількість серіалізованих bytes одного payload. | `WORKFLOW_MAX_PAYLOAD_BYTES` |
| `DW_EXTERNAL_PAYLOAD_MAX_BYTES` | `67108864` | Максимальний закодований розмір у bytes (64 MiB), який приймає автентифікований транспорт завантаження та отримання зовнішнього payload. | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_MAX_BYTES` |
| `DW_EXTERNAL_PAYLOAD_REQUEST_TIMEOUT` | `30` | Оголошений Server budget timeout запитів завантаження та отримання для клієнтів у секундах. | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_REQUEST_TIMEOUT` |
| `DW_EXTERNAL_PAYLOAD_UPLOAD_EXPIRY` | `3600` | Секунди, протягом яких завантажений зовнішній payload може залишатися незатребуваним до спливу його непрозорого посилання. | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_UPLOAD_EXPIRY` |
| `DW_MAX_MEMO_BYTES` | `262144` | Максимальна кількість серіалізованих bytes memo schedule. Memo run workflow обмежує `DW_V2_LIMIT_MEMO_SIZE_BYTES`. | `WORKFLOW_MAX_MEMO_BYTES` |
| `DW_MAX_SEARCH_ATTRIBUTES` | `100` | Максимальна кількість search attributes одного workflow. | `WORKFLOW_MAX_SEARCH_ATTRIBUTES` |
| `DW_MAX_SEARCH_ATTRIBUTE_KEY_LENGTH` | `128` | Максимальна довжина ключа search attribute у bytes. | `WORKFLOW_MAX_SEARCH_ATTRIBUTE_KEY_LENGTH` |
| `DW_MAX_SEARCH_ATTRIBUTE_VALUE_BYTES` | `2048` | Максимальний розмір одного рядкового значення search attribute у bytes. | `WORKFLOW_MAX_SEARCH_ATTRIBUTE_VALUE_BYTES` |
| `DW_MAX_PENDING_ACTIVITIES` | `2000` | Cluster discovery повертає це значення як `limits.max_pending_activities`. Обмеження, яке застосовує Server, задає `DW_V2_LIMIT_PENDING_ACTIVITIES`. | `WORKFLOW_MAX_PENDING_ACTIVITIES` |
| `DW_MAX_PENDING_CHILDREN` | `2000` | Cluster discovery повертає це значення як `limits.max_pending_children`. Обмеження, яке застосовує Server, задає `DW_V2_LIMIT_PENDING_CHILDREN`. | `WORKFLOW_MAX_PENDING_CHILDREN` |
| `DW_COMPRESSION_ENABLED` | `true` | Стискати JSON-відповіді від 1024 bytes за допомогою gzip або deflate, якщо це дозволяє `Accept-Encoding` запиту. | `WORKFLOW_SERVER_COMPRESSION_ENABLED` |

## Обмеження на межі запиту Server {#server-request-boundary-limits}

Під час використання окремого Server інший набір меж застосовується на межі
HTTP-запиту до того, як завдання workflow, signal, update чи query потрапляє
до площини керування. Ці межі одразу повертають `422 validation_failed` або
`413 payload_too_large` для перевірки всього тіла. Клієнти дізнаються причину
відхилення без запису сервером будь-якого рядка до бази даних.

| Обмеження | Типове значення | Налаштування | Що обмежує |
|---|---|---|---|
| Розмір тіла | 2 MiB | `DW_MAX_PAYLOAD_BYTES` | Загальна кількість байтів тіла HTTP-запиту, крім завершення завдання workflow (наступний рядок) |
| Розмір завершення завдання workflow | 32 MiB (16 × розмір тіла) | похідне від `DW_MAX_PAYLOAD_BYTES` | Запит, що завершує завдання workflow з командами. Аргументи кожної команди й далі мають вкладатися в ліміт на один payload |
| Розмір memo | 256 KiB | `DW_MAX_MEMO_BYTES` для schedules, `DW_V2_LIMIT_MEMO_SIZE_BYTES` для runs | Серіалізоване memo в `POST /workflows` та `POST /schedules` |
| Кількість атрибутів пошуку | 100 | `DW_MAX_SEARCH_ATTRIBUTES` | Зареєстровані власні атрибути пошуку на простір імен |
| Довжина ключа атрибута пошуку | 128 байтів | `DW_MAX_SEARCH_ATTRIBUTE_KEY_LENGTH` | Довжина одного ключа атрибута пошуку під час запуску |
| Розмір значення атрибута пошуку | 2 KiB | `DW_MAX_SEARCH_ATTRIBUTE_VALUE_BYTES` | Кожне рядкове значення та кожен елемент масиву під час запуску |
| Назва signal / update / query | 256 байтів | фіксоване | Сегмент шляху URL для назв signal/update/query |
| Довжина `workflow_id` | 128 символів | фіксоване | ID workflow в `POST /workflows` |
| `workflow_type` / `task_queue` / `business_key` | 255 символів | фіксоване | Рядкові поля в `POST /workflows` |
| `request_id` | 255 символів | фіксоване | Токен усунення дублікатів для signal/update/cancel/terminate |
| `reason` | 1,000 символів | фіксоване | Текст причини для cancel/terminate/archive |

`DW_MAX_PAYLOAD_BYTES=0` задає нульову межу байтів для звичайних запитів і
завершень workflow task, тому Server відхиляє непорожні тіла.

Нативний 3.9.2 застосовує наявну межу 255 кодових точок Unicode до ключів команд сигналів і оновлень на всьому шляху прийняття. Багатобайтовий `request_id` із 255 символів приймається; 256 символів відхиляються без прийняття. Це виправляє [відмову за кількістю байтів UTF-8 у 3.9.1](https://github.com/durable-workflow/server/issues/934#issuecomment-6853943056). Ключ повтору — `request_id` у тілі; HTTP-заголовок `X-Request-Id` не є ключем команди.

Нові квитанції сигналів із ключем і прийнятих оновлень у 3.9.2 повертають буквальний `request_id` із `retained:false` та `intent_verified:true`. Збережені квитанції повертають цей ключ із `retained:true` і зберігають початкові ідентичності команди, run та оновлення. Сучасний доказ наміру повідомляє `intent_verified:true`; сумісне застаріле читання до появи намірів — `intent_verified:false`. Квитанції без ключа та мосту не змінюються. Відмови через конфлікт і неоднозначність, а також клієнтські релізи, що їх підтримують, описано в [опублікованому виправленні](https://github.com/durable-workflow/server/releases/tag/3.9.2#command-keys-and-receipts) та розділі [ключі команд сигналів і оновлень](./server-api-reference.md#command-keys).

Поточні значення публікуються під `limits` у відповіді `GET /api/cluster/info`,
тому клієнти можуть дізнатися їх під час виконання:

```json
{
  "limits": {
    "max_payload_bytes": 2097152,
    "max_memo_bytes": 262144,
    "max_search_attributes": 100,
    "max_search_attribute_key_length": 128,
    "max_search_attribute_value_bytes": 2048,
    "max_operation_name_length": 256,
    "max_pending_activities": 2000,
    "max_pending_children": 2000
  }
}
```

Помилки валідації повертаються в стандартній оболонці помилок площини керування
з `reason: "validation_failed"` та мапою `validation_errors`, ключами якої є
проблемні поля (`signal_name`, `update_name`, `query_name`, `search_attributes`,
`memo` тощо). Відхилення через розмір даних використовують
`reason: "payload_too_large"` та код стану `413`.

### Імена та ID команд нативних воркерів {#native-worker-command-name-limits}

Таблиця показує межі зберігання в символах. Описані нижче перевірки байтів у
runtime також діють. Рядок ID workflow стосується окремого обмеження API запуску;
поля викликів дочірніх workflow мають суворіші межі, ніж інші команди.

| Поле | Максимум символів | Область застосування |
|---|---|---|
| `workflow_id` | 128 | `POST /api/workflows` |
| `activity_type` | 191 | Команди активностей |
| `signal_name` | 191 | `open_signal_wait` |
| `condition_key` / `condition_definition_fingerprint` | 191 | `open_condition_wait` |
| `connection` | 255 | Команди воркерів |
| `queue` | 255 | Команди воркерів, крім `start_child_workflow` |
| `workflow_type` | 255 | `continue_as_new` |
| `workflow_type` / `queue` | 191 | `start_child_workflow` |

Нативні runtime 3.8.0 та 3.9.1 також зберігають перевірки байтів UTF-8.
`activity_type`, `open_signal_wait.signal_name`, явно задана
`schedule_activity.queue` та `continue_as_new.workflow_type` / `queue`
мають межу парсера у 255 байтів (`422 invalid_request`). Поля `workflow_type`
і `queue` дочірнього workflow додатково мають перевірку 191 байта, що може
повернути `422 unsupported_child_options`. Наприклад, тип активності зі
128 повторень `é` займає 256 байтів і відхиляється, хоча має лише 128 символів.
Нові перевірки символів не скасовують цих перевірок байтів.

Для задовгих імен Server повертає `422 validation_failed` із назвою поля, наприклад `commands.0.activity_type`, ще до запису. Зазначена вище HTTP-межа імен операцій у 256 байтів є окремою.

### Розмір завершення завдання workflow {#workflow-task-completion-size}

Запит, що завершує завдання workflow з командами (`POST /api/worker/workflow-tasks/{id}/complete` і `POST /api/worker/activity-tasks/{id}/continuation/complete`), може бути до 16 разів більшим за `DW_MAX_PAYLOAD_BYTES`: 32 MiB за типових 2 MiB. Власного налаштування ця межа не має. Аргументи кожної команди всередині завершення й далі мають вкладатися в ліміт на один payload.

Cluster info повертає цей бюджет як `limits.max_workflow_task_completion_bytes`. Він охоплює все закодоване тіло запиту разом з оболонками й метаданими. Використовуйте це значення, а не обчислюйте його.

Завершення, що перевищує цю межу, відхиляється з `413 payload_too_large` і `limit_kind: workflow_task_completion_bytes` ще до того, як щось буде записано. Повторне відтворення завдання дає ті самі команди, тож повторне надсилання завершення отримає ту саму відмову. Worker на PHP, Python і Rust не надсилають його повторно: вони один раз завершують запуск помилкою, повідомлення якої починається з `Structural limit exceeded: workflow_task_completion_bytes:` і називає обидва розміри, а Server записує помилку з `failure_category = structural_limit`.

Щоб завершення вкладалося в ліміт:

- Розділіть великий fan-out на менші пакети в кількох завданнях workflow.
- Перенесіть роботу в дочірні workflow або використайте continue-as-new.
- Використовуйте зовнішнє сховище лише для підтримуваних позицій payload. Аргументи команд продовження активності залишаються inline; дозвіл завантаження для активності чи результату не дозволяє посилань у цих аргументах.

## Перевірка під час старту {#startup-audit}

| Змінна | Стандартне значення | Призначення | Застарілий alias |
| --- | --- | --- | --- |
| `DW_ENV_AUDIT_STRICT` | `0` | `1` зупиняє старт, якщо перевірка виявляє невідомі назви `DW_*` або старі назви. | - |

## Налаштування рушія workflow {#workflow-engine-settings}

Ці налаштування рушія workflow мають префікс `DW_V2_*`.

| Змінна | Стандартне значення | Призначення | Застарілий alias |
| --- | --- | --- | --- |
| `DW_V2_CONTINUE_AS_NEW_EVENT_THRESHOLD` | `10000` | Кількість подій історії, за якої рекомендовано continue-as-new. | `WORKFLOW_V2_CONTINUE_AS_NEW_EVENT_THRESHOLD` |
| `DW_V2_CONTINUE_AS_NEW_SIZE_BYTES_THRESHOLD` | `5242880` | Розмір серіалізованої історії у bytes, за якого рекомендовано continue-as-new. | `WORKFLOW_V2_CONTINUE_AS_NEW_SIZE_BYTES_THRESHOLD` |
| `DW_V2_HISTORY_EXPORT_SIGNING_KEY` | не задано | Необов'язковий ключ HMAC для автентифікації архівів експорту історії. | `WORKFLOW_V2_HISTORY_EXPORT_SIGNING_KEY` |
| `DW_V2_HISTORY_EXPORT_SIGNING_KEY_ID` | не задано | Ідентифікатор ключа, записаний поруч із підписаними exports історії. | `WORKFLOW_V2_HISTORY_EXPORT_SIGNING_KEY_ID` |
| `DW_V2_UPDATE_WAIT_COMPLETION_TIMEOUT_SECONDS` | `10` | Секунди очікування Server переходу update до термінальної стадії, якщо в запиті немає `wait_timeout_seconds`. Значення понад 60 вважаються 60. | `WORKFLOW_V2_UPDATE_WAIT_COMPLETION_TIMEOUT_SECONDS` |
| `DW_V2_LIMIT_PENDING_ACTIVITIES` | `2000` | Скільки незавершених або виконуваних activities може мати run. | `WORKFLOW_V2_LIMIT_PENDING_ACTIVITIES` |
| `DW_V2_LIMIT_PENDING_CHILDREN` | `1000` | Скільки відкритих дочірніх workflows може мати run. | `WORKFLOW_V2_LIMIT_PENDING_CHILDREN` |
| `DW_V2_LIMIT_PENDING_TIMERS` | `2000` | Скільки незавершених timers може мати run. | `WORKFLOW_V2_LIMIT_PENDING_TIMERS` |
| `DW_V2_LIMIT_PENDING_SIGNALS` | `5000` | Скільки отриманих signals може мати run. | `WORKFLOW_V2_LIMIT_PENDING_SIGNALS` |
| `DW_V2_LIMIT_PENDING_UPDATES` | `500` | Скільки прийнятих updates може мати run. | `WORKFLOW_V2_LIMIT_PENDING_UPDATES` |
| `DW_V2_LIMIT_PAYLOAD_SIZE_BYTES` | `2097152` | Bytes одного серіалізованого payload. | `WORKFLOW_V2_LIMIT_PAYLOAD_SIZE_BYTES` |
| `DW_V2_LIMIT_MEMO_SIZE_BYTES` | `262144` | Bytes memo одного run workflow. | `WORKFLOW_V2_LIMIT_MEMO_SIZE_BYTES` |
| `DW_V2_LIMIT_HISTORY_TRANSACTION_SIZE` | `5000` | Скільки подій історії може записати одне завершення workflow task. | `WORKFLOW_V2_LIMIT_HISTORY_TRANSACTION_SIZE` |
| `DW_V2_LIMIT_HISTORY_TRANSACTION_BYTES` | `134217728` | Скільки bytes історії може записати одне завершення workflow task. `0` вимикає обмеження. Якщо не задано, воно вчетверо більше за ліміт розміру завершення й ніколи не менше 16 MiB. | `WORKFLOW_V2_LIMIT_HISTORY_TRANSACTION_BYTES` |
| `DW_V2_MATCHING_ROLE_QUEUE_WAKE` | `true` | `false` або `0` вимикає прохід repair у циклі обслуговування, який відновлює прострочені й осиротілі tasks. Окремого процесу repair у Server немає, тому не задавайте це налаштування. | `WORKFLOW_V2_MATCHING_ROLE_QUEUE_WAKE` |
| `DW_V2_TASK_REPAIR_LOOP_THROTTLE_SECONDS` | `5` | Мінімальні секунди між проходами repair tasks, спільні для всіх областей у процесі. `0` вимикає це обмеження. | `WORKFLOW_V2_TASK_REPAIR_LOOP_THROTTLE_SECONDS` |

## Квоти зовнішніх payload {#external-payload-quotas-and-s3}

| Змінна | Типове значення | Призначення | Застарілий псевдонім |
| --- | --- | --- | --- |
| `DW_EXTERNAL_PAYLOAD_COMPLETION_MAX_BYTES` | `unset` | Окремі байти в незмінних upload slots одного leased completion; без значення використовується `DW_EXTERNAL_PAYLOAD_MAX_BYTES`. | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_COMPLETION_MAX_BYTES` |
| `DW_EXTERNAL_PAYLOAD_MAX_BYTES_PER_NAMESPACE` | `unset` | Сумарні байти зовнішніх payload namespace. Враховуються готові й незавершені об’єкти; без значення межі немає. | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_MAX_BYTES_PER_NAMESPACE` |
| `DW_EXTERNAL_PAYLOAD_MAX_OBJECTS_PER_NAMESPACE` | `unset` | Кількість зовнішніх payload-об’єктів namespace. Враховуються готові й незавершені об’єкти; без значення межі немає. | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_MAX_OBJECTS_PER_NAMESPACE` |
| `DW_EXTERNAL_PAYLOAD_HARD_MAX_BYTES_PER_NAMESPACE` | `unset` | Непереборна верхня межа сумарних байтів зовнішніх payload namespace, включно з перевизначеннями. | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_HARD_MAX_BYTES_PER_NAMESPACE` |
| `DW_EXTERNAL_PAYLOAD_HARD_MAX_OBJECTS_PER_NAMESPACE` | `unset` | Непереборна верхня межа кількості зовнішніх payload-об’єктів namespace, включно з перевизначеннями. | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_HARD_MAX_OBJECTS_PER_NAMESPACE` |
| `DW_EXTERNAL_PAYLOAD_NAMESPACE_OVERRIDES` | `{}` | JSON за namespace із перевизначеннями квот `max_bytes` і `max_objects`. | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_NAMESPACE_OVERRIDES` |

## Координація, сховище й runtime {#coordination-storage-and-runtime-controls}

| Змінна | Типове значення | Призначення | Застарілий псевдонім |
| --- | --- | --- | --- |
| `DW_OBSERVABILITY_CONTEXT_ENABLED` | `false` | `true` або `1` приймає W3C `traceparent` викликача під час запуску workflow, signal, update і скасування та передає його в polls, що ввімкнули цю можливість. | - |
| `DW_STORAGE_ADMISSION_FILE` | `unset` | Необов’язковий локальний read-only файл спостереження тиску сховища; невалідні чи застарілі дані блокують записи. | - |
| `DW_STORAGE_ADMISSION_SOURCE` | `unset` | Очікувана ідентичність ресурсу сховища в спостереженні допуску. | - |
| `DW_STORAGE_ADMISSION_MAX_AGE_SECONDS` | `15` | Максимальний вік спостереження сховища в секундах, від 1 до 300. | - |
| `DW_RUNTIME_CREDENTIALS_ENABLED` | `false` | Увімкнути сталі namespace-bound runtime bearer credentials у базі даних, керовані через admin API. | `WORKFLOW_SERVER_RUNTIME_CREDENTIALS_ENABLED` |

## Змінні інфраструктури runtime {#runtime-infrastructure-variables}

Крім налаштувань `DW_*`, Server читає такі змінні.

| Група | Змінні | Використання |
| --- | --- | --- |
| Застосунок | `APP_KEY` | Підписує токени продовження списку schedules, якщо `DW_SERVER_KEY` не задано. |
| База даних | `DB_CONNECTION`, `DB_HOST`, `DB_PORT`, `DB_DATABASE`, `DB_USERNAME`, `DB_PASSWORD`, `DB_SOCKET`, `DB_URL`, `DB_SSLMODE` (`DB_SSL_MODE`), `DB_SSLROOTCERT` (`DB_SSL_ROOT_CERT`), `MYSQL_ATTR_SSL_CA` | З'єднання Server з базою даних. Див. [TLS бази даних](#database-tls). |

## TLS бази даних {#database-tls}

Задайте ці параметри для кожної репліки Server і кожної команди схеми
(`schema-bootstrap`, `schema-upgrade`, `schema-check`), що працює з тією самою
базою даних. PostgreSQL за замовчуванням використовує `prefer`. MySQL і MariaDB
без явного режиму зберігають стандартні налаштування з'єднання. Жоден із цих
варіантів не гарантує автентифіковане зашифроване з'єднання.

| `DB_SSLMODE` | PostgreSQL | MySQL / MariaDB |
| --- | --- | --- |
| `disable` | Без TLS. | Без TLS; суперечливі параметри TLS відхиляються. |
| `allow`, `prefer` | Опортуністичний TLS без гарантії шифрування чи ідентичності. | Відхиляються. |
| `require` | Шифрування обов'язкове. | Шифрування обов'язкове. |
| `verify-ca` | Обов'язкові шифрування та довірений ланцюжок сертифікатів. | Відхиляється: Server не пропонує перевірки ланцюжка без перевірки імені хоста. |
| `verify-full` | Обов'язкові шифрування, довірений ланцюжок та відповідність імені хоста. | Обов'язкові шифрування, довірений ланцюжок та відповідність імені хоста. |

`DB_SSL_MODE` є псевдонімом `DB_SSLMODE`, а `DB_SSL_ROOT_CERT` —
`DB_SSLROOTCERT`. Для перевірки сертифікатів змонтуйте доступний для читання
CA-файл за налаштованим шляхом у кожному контейнері Server.
`MYSQL_ATTR_SSL_CA` може задавати CA для явного `verify-full` у MySQL/MariaDB.
Суперечності між основними параметрами, псевдонімами або URL зупиняють запуск.
Обов'язковий TLS потребує явного TCP-імені хоста; Unix-сокети відхиляються.

```dotenv
DB_CONNECTION=pgsql
DB_HOST=database.example.com
DB_SSLMODE=verify-full
DB_SSLROOTCERT=/run/database-ca/ca.pem
```

Використовуйте DNS-ім'я із сертифіката. У Helm налаштуйте
`externalDatabase.sslMode` та `externalDatabase.tls.existingSecret` / `caKey`.
Створіть Secret до встановлення чи оновлення. Чарт монтує CA в pods Server і в
хуку schema-upgrade.

## Журнали контейнерів {#container-logs}

Server пише журнали в стандартний потік помилок, тож їх можна збирати через
`docker logs` або `kubectl logs`.

## Примітки до міграції {#migration-notes}

Під час міграції старого розгортання спочатку змініть публічну назву
й залиште застарілу назву неналаштованою. Якщо присутні обидві,
оператор має орієнтуватися на значення `DW_*` та прибрати стару назву.

```bash
# Before
WORKFLOW_SERVER_AUTH_DRIVER=token
WORKFLOW_SERVER_OPERATOR_TOKEN=operator-secret

# After
DW_AUTH_DRIVER=token
DW_OPERATOR_TOKEN=operator-secret
```

Після міграції запускайте образ Server з `DW_ENV_AUDIT_STRICT=1`,
щоб виявити помилки в назвах змінних, старі aliases та налаштування,
скопійовані з попередніх runbooks.
