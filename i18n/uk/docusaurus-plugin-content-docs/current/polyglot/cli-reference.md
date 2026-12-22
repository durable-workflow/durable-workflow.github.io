---
sidebar_position: 4
title: Довідник команд CLI
description: Команди Durable Workflow CLI, стабільні формати виводу, спільні параметри й поведінка при помилках.
tags:
  - CLI
  - reference
  - control-plane
  - automation
keywords:
  - довідник команд dw
  - вивід CLI
  - bridge webhook
  - команда workflow
---

# Довідник команд CLI {#cli-command-reference}

Ця сторінка описує команди `dw` v2 як контракт для операторів та автоматизації.
Встановлення й налаштування профілів описані в [посібнику CLI](/docs/polyglot/cli).
Цей довідник допоможе підключити скрипти, завдання CI, інструкції операцій чи AI
агентів до точних форм команд.

Усі команди, що працюють із сервером, використовують протокол площини керування
самостійного Server версії `2`. CLI перевіряє опубліковані сервером маніфести
протоколів, перш ніж довіряти канонічним полям запитів і відповідей.

## Глобальні параметри {#global-options}

Команди для сервера приймають ці параметри, якщо не зазначено іншого.

| Параметр | Значення |
| --- | --- |
| `--server`, `-s` | Базовий URL Server. Перевизначає профілі й змінні середовища для цього виклику. |
| `--namespace` | Цільовий namespace. Перевизначає namespace профілю. |
| `--token` | Bearer token для цього виклику. Для збереженої автоматизації краще використовувати профілі з `--token-env`. |
| `--env` | Іменований профіль середовища CLI. Невідоме ім'я спричиняє помилку без резервного вибору. |
| `--output=table\|json\|jsonl` | Контракт виводу: `table` для людини, `json` як один JSON документ, `jsonl` як один JSON об'єкт на рядок для списків. |
| `--json` | Локальний псевдонім JSON виводу в командах, що його надають. |

Команди з даними від користувача використовують спільний контракт вводу:

| Параметр | Значення |
| --- | --- |
| `--input`, `-i` | Документ вводу безпосередньо в параметрі. |
| `--input-file` | Читати ввід із файлу або зі stdin через `-`. Несумісний із `--input`. |
| `--input-encoding=json\|raw\|base64` | Декодувати ввід як JSON, передати сирий текст одним аргументом або декодувати base64 одним аргументом. Типово `json`. |

Ввід JSON для запуску workflow, signal, query, update, schedule та завершення
activity є позиційним масивом аргументів v2. Ввід raw і base64 стає одним
позиційним аргументом, тому сервер завжди отримує канонічний масив `input`.

## З'єднання та діагностика {#connection-and-diagnostics}

| Команда | Призначення | Важливі параметри |
| --- | --- | --- |
| `dw --version` | Показати ідентичність збірки CLI. Якщо `DW_ENV` чи `DURABLE_WORKFLOW_SERVER_URL` вибирає ціль, також виконати коротку перевірку сумісності. | `-V`, `--version` |
| `dw server:health` | Перевірити стан Server і доступність автентифікації. | глобальні параметри, `--json` |
| `dw server:info` | Показати версію Server, маніфест топології ролей, маніфести протоколів, контракт запиту, протокол worker, факти про парк worker і метадані сумісності. | глобальні параметри, `--json` |
| `dw doctor` | Пояснити визначений стан профілю, Server, token і TLS, попередження віддаленої сумісності та наступні дії. | глобальні параметри, `--json` |
| `dw debug workflow <workflow-id>` | Зібрати діагностику застряглого виконання: стан, очікувані завдання, відомості про чергу, помилки й метадані сумісності. | `--run-id`, глобальні параметри, `--json` |
| `dw server:start-dev` | Запустити локальний Server для розробки, вбудований у `dw`, із вбудованою SQLite. Не потребує PHP, Docker чи окремого встановлення Server. | `--port` (типово `8080`; `0` вибирає вільний порт), `--host` (лише loopback, типово `127.0.0.1`), `--data-dir`, `--token-file`, `--token`, `--db=sqlite` |
| `dw scaffold worker`, `dw scaffold client` | Створити на bash або Python [скрипт, якому не потрібен SDK](#scaffold). | `--lang=bash\|python`, `--kind=activity\|workflow`, `--type`, `--queue`, `--out`, `--force` |
| `dw watch workflow <workflow-id>` | Опитувати workflow до термінального стану чи заданої межі опитувань. | `--run-id`, `--interval`, `--max-polls`, глобальні параметри |
| `dw upgrade` | Замінити поточний самостійний бінарний файл `dw` новішим чи зафіксованим релізом. Відмовляється змінювати Composer vendor і Homebrew cellar. | `--tag`, `--dry-run`, `--force`, `--output=table\|json` |

Використовуйте `server:info` для перевірки форми контракту, `doctor` для пояснення
проблем зв'язку CLI із сервером, а `debug workflow` для отримання
машиночитаного знімка виконання для підтримки.

### Локальний Server для розробки {#local-development-server}

`dw server:start-dev` запускає Durable Workflow Server і вбудовану базу даних
SQLite, скомпільовані в `dw`. Запускайте його з будь-якого каталогу: PHP,
Docker, Redis, окреме встановлення Server чи завантаження середовища виконання
не потрібні. Він створює свою схему та namespace `default` і сам виконує
timer та обслуговування. Ваші SDK worker і далі окремо виконують код workflow
та activity. Використовуйте його лише для локальної розробки; для будь-якого
спільного середовища запускайте опублікований Server.

```bash
dw server:start-dev
dw server:start-dev --port=9000 --data-dir=./workflow-data
```

| Параметр | Типово | Поведінка |
| --- | --- | --- |
| `--host` | `127.0.0.1` | Адреса прослуховування. Приймаються лише `127.0.0.1`, `::1` і `localhost`. |
| `--port`, `-p` | `8080` | Порт прослуховування. `--port=0` вибирає вільний порт. |
| `--data-dir` | `dev-server` поруч із файлом конфігурації CLI | Каталог із базою даних SQLite та сховищем payload. |
| `--token-file` | немає | Читає власний bearer-токен із приватного файлу або з переданого через pipe stdin за `--token-file=-`. |
| `--token` | `dev-token` | Власний bearer-токен у командному рядку. Інші локальні користувачі можуть прочитати його у списку процесів, тому краще використовувати `--token-file`. |
| `--db` | `sqlite` | Вбудований драйвер бази даних. `sqlite` — єдине значення. |

Під час запуску команда виводить адресу, яку прослуховує, наприклад
`Durable Workflow development Server listening on http://127.0.0.1:8080`, і
каталог даних. З `--port=0` цей рядок показує вибраний порт. Із типовим токеном
команда також виводить готову до запуску команду `dw env:set` для цієї адреси.
Підключіться з іншого термінала:

```bash
dw env:set local --server=http://127.0.0.1:8080 --token=dev-token --make-default
dw doctor
```

Дані зберігаються між запусками. За типового розташування профілів каталог
даних — `~/.config/dw/dev-server`; він враховує `XDG_CONFIG_HOME` і
`DW_CONFIG_HOME` так само, як файл профілів. Одночасно каталог даних може
використовувати лише один Server для розробки. Каталог даних від старішого `dw`
оновлюється на місці під час першого запуску, а каталог, записаний новішим
`dw`, відхиляється. Ctrl+C або SIGTERM зупиняє Server і зберігає дані.

Автентифікація завжди ввімкнена. Типовий токен — `dev-token`. Власний токен із
`--token` чи `--token-file` ніколи не виводиться, а помилки називають файл
токена, але не його вміст. Створюйте файл токена з правами лише для власника:

```bash
(umask 077; printf '%s\n' "$DEV_TOKEN" > ./dev.token)
dw server:start-dev --port=0 --token-file=./dev.token
printf '%s\n' "$DEV_TOKEN" | dw server:start-dev --token-file=-
```

Файл токена містить лише токен в одному рядку як текст UTF-8; один кінцевий
символ кінця рядка ігнорується. Для stdin пишіть `--token-file=-`, бо
`--token-file -` сприймається як відсутнє значення.

Команда відмовляється запускатися з кодом завершення 2, якщо:

- `--host` не є loopback-адресою або `--db` не дорівнює `sqlite`;
- задано і `--token`, і `--token-file` або токен порожній;
- `--token-file=-` використано, коли stdin є терміналом, який показав би токен;
- файл токена не є звичайним файлом або в Unix належить іншому користувачу чи
  має будь-який біт дозволу для групи або інших (використайте `chmod 600`);
- файл токена не є коректним UTF-8, починається з маркера порядку байтів,
  перевищує 4096 байтів або містить більше одного рядка чи пробіли навколо
  токена.

Проблеми з токеном відхиляються до створення будь-якого каталогу даних чи бази
даних. Команда також відхиляє каталог даних, який використовує інший Server для
розробки, або спільний, зв'язаний чи підмінений каталог.
[Примітки до випуску CLI 2.15.0](https://github.com/durable-workflow/cli/releases/tag/2.15.0)
наводять усі правила для файлу токена.

Випуски `dw` до 2.9.0 мають інший `server:start-dev`: він запускає
`php artisan serve` у наявному налаштованому Laravel-проєкті й потребує PHP у
`PATH`. Оновіть `dw` за [посібником CLI](/docs/polyglot/cli), щоб використовувати
описаний тут Server для розробки.

Для окремого Durable Workflow Server з опублікованих образів скористайтеся
[швидким стартом сервісного режиму](/docs/quickstart).

### Інформація про Server і топологію ролей {#server-info-and-role-topology}

`dw server:info` надає CLI доступ до `GET /api/cluster/info`. Табличний режим
містить розділ `Topology:`, який узагальнює контракт топології ролей,
опублікований сервером для вузла, що відповідає:

- `Supported Shapes` і `Current Shape` визначають дозволені форми розгортання
  та форму, яку зараз обслуговує цей вузол.
- `Current Process Class` і `Current Roles` називають клас процесу та набір ролей вузла.
- `Matching Role`, `Matching Partitions` і `Matching Backpressure` показують
  форму ролі matching, володіння пробудженням, режим доставлення завдань та
  примітиви партицій, що визначають отримання готової роботи.
- `Matching Discovery Limits` узагальнює зафіксований числовий контракт ролі
  matching: `poll_batch_cap`, `availability_ceiling_seconds`,
  `wake_signal_ttl_seconds`, `workflow_task_lease_seconds` і
  `activity_task_lease_seconds`. Оператори можуть перевірити відповідність
  розгортання контракту без пошуку у вихідному коді пакета.
- `Current Write Boundaries` перелічує поверхні надійного запису, якими володіють ролі вузла.
- `Scaling Boundaries` і `Failure Domains` пояснюють джерела навантаження
  та перші ознаки збоїв для кожної ролі.

Використовуйте `--output=json`, якщо скрипту потрібен сам маніфест.
`topology.schema` і `topology.version` фіксують його ревізію для виявлення
зміни форми, а `topology.execution_mode` показує режим доставлення вузла.
Стабільні машинні поля містяться в `topology`: `supported_shapes`,
`current_shape`, `current_process_class`, `current_roles`, `matching_role`,
`role_catalog`, `authority_boundaries`, `authority_surfaces`,
`supported_topologies`, `scaling_boundaries` і `failure_domains`.
Блок `topology.matching_role` також публікує `partition_primitives` і
`backpressure_model`, щоб скрипти перевіряли осі маршрутизації пошуку готових
завдань без розбору тексту. `topology.matching_role.discovery_limits`
надає зафіксований числовий контракт: `poll_batch_cap`,
`availability_ceiling_seconds`, `wake_signal_ttl_seconds`,
`workflow_task_lease_seconds` і `activity_task_lease_seconds`. Скрипти можуть
фіксувати ці числа пакета workflow без читання розділу для людини.

```bash
dw server:info --output=json \
  | jq '.topology | {current_shape, current_process_class, current_roles, matching_role, scaling_boundaries, failure_domains}'
```

Значення цих полів описані в розділі
[Топологія ролей Server](/docs/polyglot/server-role-topology).

### Інформація про Server і стан координації {#server-info-and-coordination-health}

`dw server:info` також публікує висновок про безпечність розгортання для всіх
namespace сервера, щоб оператори могли читати стан координації без окремої
поверхні перевірки здоров'я. Табличний режим показує `Coordination Health:`
під `Topology:`. У `--output=json` ті самі дані містяться в
`coordination_health` зі стабільними машинними полями:

- `coordination_health.schema` і `coordination_health.version` фіксують ревізію контракту маніфесту.
- `coordination_health.namespace_scope` показує, чи висновок охоплює один namespace або весь парк.
- `coordination_health.status` і `coordination_health.http_status` показують
  загальний висновок та HTTP перевірку, яку сервер застосовує до готовності.
- `coordination_health.generated_at` фіксує час знімка.
- `coordination_health.categories` узагальнює кількість перевірок за категоріями,
  наприклад `correctness`, `safety`, `routing`.
- `coordination_health.warning_checks` і `coordination_health.error_checks`
  перелічують перевірки, що перевели висновок у попередження чи помилку.
- `coordination_health.checks[]` містить деталі кожної перевірки з `name`,
  `status`, `category` і `message` для автоматизованого пояснення погіршення.
  Зафіксований перелік завжди містить `worker_compatibility`, `task_transport`,
  `routing_health`, `durable_resume_paths`, перевірки проєкцій і планувальника та
  `activity_path`. `activity_path` є відповідником `task_transport` для activity:
  він показує виконання activity, чиї дедлайни schedule-to-start, start-to-close,
  schedule-to-close або heartbeat минули без примусового застосування, а також
  тривалий backlog повторних спроб activity. Перейменування `activity_path`
  є зміною рівня протоколу.

```bash
dw server:info --output=json \
  | jq '.coordination_health | {status, http_status, namespace_scope, warning_checks, error_checks}'
```

Базовий контракт готовності цих полів описаний у
[довіднику API Server](/docs/polyglot/server-api-reference).

### Самооновлення {#self-upgrade}

`dw upgrade` завантажує відповідний платформі файл із релізу GitHub
`durable-workflow/cli`, перевіряє його за `SHA256SUMS` релізу та замінює
поточний бінарний файл лише після збігу контрольної суми. `--tag` фіксує
конкретний тег релізу, `--dry-run` визначає цільовий реліз і показує URL файлів
без завантаження, а `--force` примусово завантажує й замінює файл навіть
за однакових поточної та цільової версій.

Команда відмовляється змінювати інсталяції, якими керує інший інструмент.
JSON містить стабільне поле `status` для автоматизації без розбору тексту:

| `status` | Значення |
| --- | --- |
| `upgraded` | Бінарний файл замінено на `target_version`. |
| `noop` | `current_version` уже відповідає `target_version`. `--force` обходить цю перевірку. |
| `dry-run` | `--dry-run` визначив `target_version`, `asset_url` і `checksum_url` без завантаження. |
| `refused` | Інсталяція не є самостійним бінарним файлом релізу (Composer vendor чи Homebrew cellar) або для платформи немає опублікованого файлу. |
| `permission-denied` | Каталог інсталяції недоступний для запису. Payload містить `hint` із рекомендованою дією. |
| `error` | Помилка отримання каталогу релізів, невідповідність контрольної суми чи помилка файлової системи. |

У разі відмови `installation.kind` визначає інструмент керування
(`composer-vendor`, `homebrew`, `binary` чи `unknown`), а `reason` називає
належний спосіб оновлення. Лише PHAR 2.x, який виконує власний код 2.x,
повідомляє `phar`. Для публічної автоматизації без вихідного коду
перевстановіть зафіксований реліз через `https://durable-workflow.com/install.sh`.
Для інсталяцій Homebrew використовуйте `brew upgrade durable-workflow/tap/dw`.

## Профілі середовищ {#environment-profiles}

Профілі містяться в `~/.config/dw/config.json` або
`$XDG_CONFIG_HOME/dw/config.json`, якщо змінна задана. Для ізоляції профілів
тестів чи CI задайте `DW_CONFIG_HOME`.

| Команда | Призначення | Важливі параметри |
| --- | --- | --- |
| `dw env:set <name>` | Створити чи оновити іменований профіль. | `--server`, `--namespace`, `--token-env`, `--token`, `--tls-verify=true\|false`, `--profile-output=table\|json\|jsonl`, `--make-default`, `--json` |
| `dw env:list` | Показати профілі з типовим приховуванням буквальних token. | `--show-token`, `--json`, `--output=jsonl` |
| `dw env:show [name]` | Показати один профіль, типово поточний. | `--show-token`, `--json` |
| `dw env:use <name>` | Задати типовий профіль. Невідомі імена спричиняють помилку. | `--json` |
| `dw env:delete <name>` | Видалити профіль. | `--json` |

Для production профілів надавайте перевагу `--token-env=NAME`, щоб секрети
залишалися в середовищі виконання й не потрапляли до файлу профілю.

## Команди workflow {#workflow-commands}

| Команда | Призначення | Важливі параметри |
| --- | --- | --- |
| `dw workflow:start` | Запустити workflow через площину керування. | `--type`, `--workflow-id`, `--business-key`, `--task-queue`, `--duplicate-policy`, `--memo`, `--search-attr key=value`, `--execution-timeout`, `--run-timeout`, `--wait`, параметри вводу, `--json` |
| `dw workflow:list` | Показати екземпляри workflow. | `--type`, `--status`, `--query`, `--limit`, глобальні параметри виводу |
| `dw workflow:describe <workflow-id>` | Описати поточне чи вибране виконання. | `--run-id`, `--follow`, `--json` |
| `dw workflow:list-runs <workflow-id>` | Показати виконання екземпляра workflow. | `--json` |
| `dw workflow:show-run <workflow-id> <run-id>` | Показати одне виконання. | `--follow`, `--json` |
| `dw workflow:history <workflow-id> <run-id>` | Прочитати події історії виконання. | `--follow`, `--page-size`, `--json` |
| `dw workflow:history-export <workflow-id> <run-id>` | Експортувати bundle історії виконання. Зовнішні payload залишаються посиланнями. | `--output-file`, глобальні параметри |
| `dw workflow:history-archive <workflow-id> <run-id> <directory>` | Записати самодостатній перевірений архів закритого виконання, включно з байтами кожного зовнішнього payload (native Server). | `--hold-ttl`, `--json`, глобальні параметри |
| `dw workflow:history-archive-check <directory>` | Перевірити архів історії лише за його файлами. | `--json` |
| `dw workflow:signal <workflow-id> <signal-name>` | Надіслати signal. | `--request-id`, `--run-id`, параметри вводу, `--json` |
| `dw workflow:query <workflow-id> <query-name>` | Виконати query workflow лише для читання. | `--run-id`, параметри вводу, `--json` |
| `dw workflow:update <workflow-id> <update-name>` | Подати чи виконати update workflow. | `--wait=accepted\|completed`, `--request-id`, `--run-id`, параметри вводу, `--json` |
| `dw workflow:update-outcome <workflow-id> <update-id>` | Прочитати збережений результат update без повторного надсилання. | `--wait=accepted\|completed`, `--wait-timeout`, `--json` |
| `dw workflow:cancel [workflow-id]` | Закрити один workflow чи вибрану групу як скасовані без очищення в коді workflow. | `--reason`, `--run-id`, `--all-matching`, `--type`, `--status`, `--limit`, `--yes`, `--json` |
| `dw workflow:terminate <workflow-id>` | Примусово завершити workflow. | `--reason`, `--run-id`, `--json` |
| `dw workflow:repair <workflow-id>` | Попросити сервер відновити застрягле виконання чи виконання, що допускає повторну спробу. | `--json` |
| `dw workflow:redrive <workflow-id> <run-id>` | Продовжити невдалий запуск у новому запуску, який повторно використовує завершені кроки. Див. [Redrive невдалого запуску](../failures-and-recovery.md#redrive). | `--request-id`, `--json` |
| `dw workflow:archive <workflow-id>` | Архівувати закрите виконання. | `--reason`, `--json` |

Приклади:

```bash
dw workflow:start \
  --type=App\\Workflows\\ProcessOrder \
  --workflow-id=order-123 \
  --task-queue=payments \
  --input='["order-123"]' \
  --json

dw workflow:update order-123 approve --wait=completed --input='["manager"]'
dw workflow:cancel --all-matching='WorkflowType = "ImportJob"' --limit=25 --yes
```

`workflow:start`, `workflow:signal`, `workflow:query` і `workflow:update`
перевіряють канонічні поля запиту за контрактом, опублікованим сервером.
Неканонічні застарілі псевдоніми відхиляються до надсилання запиту.

### Повторити signal або update {#retry-a-signal-or-update}

`workflow:signal` і `workflow:update` надсилають ключ команди як `request_id`
у тілі запиту: значення `--request-id` або один ключ `cli-signal-…` чи
`cli-update-…`, згенерований для кожного виклику. CLI надсилає кожну команду
один раз і ніколи не повторює її сам. Після втраченої відповіді використаний
ключ виводиться на екран і міститься в `request_id` JSON-конверта помилки.
Повторіть ту саму команду з тим самим `--request-id`, назвою, вводом і
`--run-id`:

```bash
dw workflow:signal order-123 approve --input='["Grace"]' --request-id=approve-order-123
```

У native Server 3.9.2 і новіших повтор повертає початкову квитанцію
(`Retained: yes`) і нічого не записує. З CLI 2.11.0 і новішими:

- Той самий ключ з іншою назвою, вводом чи ціллю-запуском завершується з кодом
  `9` (`request_id_conflict`).
- Ключ, що збігається з неоднозначною legacy-ідентичністю, завершується з кодом
  `10` (`request_id_ambiguous`).
- Legacy-квитанція виводить `Intent Verified: no (legacy receipt; ...)`. Це
  початкове приймання, а не доказ того, що ввід повтору з ним збігається.

Жодна з цих відмов нічого не записує; не повторюйте таку команду без змін.
CLI 2.10.0 і старіші для обох відмов завершуються з кодом `2`. Ключі мають
довжину від 1 до 255 символів Unicode і порівнюються точно. Контракт Server
описано в розділі [ключі команд signal і update](./server-api-reference.md#command-keys).

### Прочитати результат update {#read-update-outcome}

CLI 2.8 і новіші версії можуть читати прийнятий update за його `update_id`,
якщо Server оголошує `capabilities.update_outcome_reads` (native 3.6.0 або
новіший). Використайте ID із підтвердження прийняття:

```bash
dw workflow:update-outcome order-123 "$UPDATE_ID"
dw workflow:update-outcome order-123 "$UPDATE_ID" --wait=completed --wait-timeout=30
```

Типове значення `--wait=accepted` повертає відповідь одразу. Прийнятий update,
який ще не завершився, залишається в очікуванні, зокрема після завершення часу
очікування. Завершений update може мати результат null. `--json` повертає
перевірене підтвердження. Розрізняйте ці випадки за `update_status`. Кожен
виклик читає результат один раз і ніколи не надсилає update повторно.

`--wait-timeout` потребує `--wait=completed` і цілого числа не менше однієї
секунди. Невдалий update завершується з кодом 2. Невідомий або видалений ID
update дає код 5, що не доводить, ніби update ніколи не приймався. Server без
цієї можливості, зокрема PHP Server 2.x, дає код 8 до надсилання запиту
результату.

### Архіви історії {#history-archives}

`dw workflow:history-archive` (dw 2.13.0 або новіший, native Server
3.0.3 або новіший, облікові дані адміністратора) записує одне закрите
виконання в каталог. Команда використовує маршрути Server для експорту історії,
отримання зовнішніх payload і утримання резервного копіювання. Каталог містить експорт історії від Server, точні байти
кожного зовнішнього payload, на який посилається експорт, файл `manifest.json`
з кодеком, довжиною та SHA-256 кожного об’єкта, а також `receipt.json`.

Копіювання відбувається так:

1. dw отримує утримання резервного копіювання зовнішніх payload на Server, щоб
   жоден payload не було звільнено під час копіювання.
2. dw отримує кожен об’єкт один раз і перевіряє його довжину та дайджест.
3. dw перевіряє весь каталог із диска.
4. dw підтверджує, що утримання жодного разу не спливло.
5. Лише після цього dw записує квитанцію.

Утримання знімається за будь-якого сценарію. Це стосується й Ctrl-C (код
виходу 130) та, в Unix, SIGTERM (код виходу 143). Після сигналу квитанція не
записується.

`--hold-ttl` задає тривалість утримання в секундах: типово 900, від 60 до 3600.
Кожен об’єкт має надійти протягом половини цього часу, тому для великих
об’єктів збільште значення.

Команда повідомляє один із трьох результатів:

| Результат | Код виходу | Значення |
| --- | --- | --- |
| `verified` | 0 | Архів повний. |
| `incomplete` | 1 | Квитанцію не записано. Запустіть ту саму команду ще раз, щоб продовжити. |
| `refused` | 2 | Нічого не скопійовано. Виконання відкрите, очищене або має приховані дані, його історія має пропуск у послідовності, або воно містить посилання, яке транспорт runtime не може отримати. |

Інші резервні копії використовують те саме утримання, тому копіювання
відхиляється з HTTP 409 (код виходу 2), поки утримання зайняте іншою копією;
спробуйте пізніше. Токен без прав адміністратора отримує HTTP 403 (код виходу
4), і нічого не копіюється. Server без маршруту утримання резервного
копіювання або недійсне значення `--hold-ttl` дає код виходу 1. Інші помилки
з’єднання, автентифікації та Server зберігають свої звичайні коди виходу.

`dw workflow:history-archive-check <directory>` не потребує Server. Команда
повторно читає кожен файл і повідомляє `verified`, `incomplete` з кодованим
висновком для кожної невдалої перевірки або `refused`.

Native Server 3.30.0 додає лише офлайн-перевірку командою
`durable-workflow-server history-archive verify <directory>`, яка не потрібна
`dw workflow:history-archive`. Ця команда читає лише
каталог, виводить звіт JSON і завершується з кодом 0 лише тоді, коли результат —
`verified`.

Архів охоплює лише вибране виконання. Це не резервна копія бази даних. Його
записано без шифрування, а строком його зберігання керує застосунок. Формат,
обсяг і коди висновків описано в
[посібнику з архівів історії](https://github.com/durable-workflow/server/blob/main/docs/history-archives.md)
Server.

## Перегляд викликів сервісів {#service-call-inspection}

Використовуйте `dw service-call:describe <endpoint> <service> <operation> <call-id>`
для перегляду одного стійкого виклику Nexus у просторі імен кінцевої точки.
Наприклад, `dw service-call:describe billing invoices create call-42 --namespace=shared --json`
повертає повну відповідь Server.

Відповідь зберігає початкового викликача та пов'язану ціль, строк виклику,
статус, результат операції, записи спроб, типізовану помилку та збережені
посилання на дані. Успішний результат залишається Avro-значенням
`result_envelope` без втрати даних. Прийнятий або розпочатий виклик ще
очікує завершення, а не є успішним завершеним результатом.

Команда робить один запит GET. Вона не запитує повторної спроби, скасування
чи завантаження зовнішнього об'єкта. Під час читання Server може узгодити
виклик із термінальним результатом пов'язаного workflow. Перевіряються
авторизація простору імен та вибір кінцевої точки, сервісу, операції й виклику.

## Команди адаптерів bridge {#bridge-adapter-commands}

Команди bridge є обмеженими інструментами приймання та передавання подій
інтеграції. Вони викликають серверні адаптери bridge і повертають форму
`durable-workflow.v2.bridge-adapter-outcome.contract` у режимі JSON.
Вони не виконують код workflow і не керують переходами стану workflow.

| Команда | Призначення | Важливі параметри |
| --- | --- | --- |
| `dw bridge:webhook <adapter>` | Надіслати одну подію webhook bridge, що запускає workflow, надсилає signal чи update через площину керування. | `--action=start_workflow\|signal_workflow\|update_workflow`, `--idempotency-key`, `--target`, параметри вводу, `--correlation`, `--json` |

Приклади:

```bash
dw bridge:webhook stripe \
  --action=start_workflow \
  --idempotency-key=stripe-event-1001 \
  --target='{"workflow_type":"orders.fulfillment","task_queue":"external-workflows","business_key":"order-1001"}' \
  --input='{"order_id":"order-1001"}' \
  --json

dw bridge:webhook pagerduty \
  --action=signal_workflow \
  --idempotency-key=pd-event-3003 \
  --target='{"workflow_id":"wf-remediation-42","signal_name":"incident_escalated"}' \
  --input='{"severity":"critical"}'
```

Використовуйте поля результату bridge замість висновків лише за HTTP статусом.
`outcome`, `reason`, `control_plane_outcome`, `idempotency_key` та зведення
`target` із прихованими даними є контрактом автоматизації для дублікатів,
відсутніх маршрутів, неправильних payload і прийнятих передавань.

## Команди schedule {#schedule-commands}

| Команда | Призначення | Важливі параметри |
| --- | --- | --- |
| `dw schedule:create` | Створити schedule. | `--schedule-id`, `--workflow-type`, `--cron`, `--interval`, `--task-queue`, `--timezone`, `--execution-timeout`, `--run-timeout`, `--overlap-policy`, `--jitter`, `--max-runs`, `--paused`, `--note`, параметри вводу, `--json` |
| `dw schedule:list` | Показати schedule. | `--status`, `--type`, `--query`, `--limit`, `--next-page-token`, `--json` |
| `dw schedule:describe <schedule-id>` | Описати один schedule. | `--json` |
| `dw schedule:update <schedule-id>` | Оновити специфікацію schedule чи ввід workflow. | параметри створення schedule, параметри вводу, `--json` |
| `dw schedule:pause <schedule-id>` | Призупинити schedule. | `--note`, `--json` |
| `dw schedule:resume <schedule-id>` | Відновити schedule. | `--note`, `--json` |
| `dw schedule:trigger <schedule-id>` | Негайно запустити schedule. | `--overlap-policy`, `--json` |
| `dw schedule:backfill <schedule-id>` | Виконати backfill часового вікна. | `--start-time`, `--end-time`, `--overlap-policy`, `--json` |
| `dw schedule:delete <schedule-id>` | Видалити schedule. | `--json` |

Під час створення schedule використовуйте `--cron` або `--interval`.
`--paused` дозволяє зареєструвати schedule під час розгортання без запуску роботи.

### Фільтрування та сторінки розкладів {#schedule-list-filters}

`dw schedule:list` повертає одну відфільтровану сторінку у визначеному просторі імен. Без `--namespace` вибирається визначений простір імен за замовчуванням, а не всі простори. Статус, тип workflow і предикати видимості поєднуються через `AND`. Ці параметри перевірено на [звичайних опублікованих артефактах CLI та PHP Server](https://github.com/durable-workflow/durable-workflow.github.io/issues/402#issuecomment-6370122227).

| Параметр CLI | Параметр запиту Server | Значення |
| --- | --- | --- |
| `--status` | `status` | `active` або `paused`. |
| `--type` | `workflow_type` | Точний тип workflow. |
| `--query` | `query` | Вираз видимості розкладів. |
| `--limit` | `page_size` | Розмір сторінки від 1 до 200, за замовчуванням 50. |
| `--next-page-token` | `next_page_token` | Непрозорий токен продовження з попередньої відповіді. |

Для наявного простору імен `production` із зареєстрованим атрибутом типу keyword `Region` виведіть призупинені розклади `orders.rollup` регіону `eu` у черзі завдань `orders`:

```bash
dw schedule:list --namespace=production --status=paused --type=orders.rollup \
  --query='Region = "eu" AND TaskQueue = "orders"' --limit=25 --json
```

Прочитайте `next_page_token` із JSON-відповіді та запишіть це значення в `NEXT_PAGE_TOKEN`. Для наступної сторінки повторіть той самий простір імен і фільтри:

```bash
dw schedule:list --namespace=production --status=paused --type=orders.rollup \
  --query='Region = "eu" AND TaskQueue = "orders"' --limit=25 --json \
  --next-page-token="$NEXT_PAGE_TOKEN"
```

Токен належить простору імен і набору фільтрів. Після зміни фільтрів або відмови через застарілий курсор почніть знову без токена. Кожен виклик читає поточну сторінку, а не незмінний знімок. Підтримувану граматику запитів і поля відповіді наведено в [обмеженнях API списку розкладів і причинах відмов](/docs/polyglot/server-api-reference#schedule-list-filters).

## Команди worker і черг завдань {#worker-and-task-queue-commands}

| Команда | Призначення | Важливі параметри |
| --- | --- | --- |
| `dw worker:register [worker-id]` | Зареєструвати worker із місткістю й метаданими сумісності та показати його [токен реєстрації](#worker-registration-token). | `--task-queue`, `--runtime`, `--sdk-version`, `--build-id`, `--workflow-type`, `--activity-type`, `--max-workflow-tasks`, `--max-activity-tasks`, `--capability`, `--json` |
| `dw worker:list` | Показати worker. | `--task-queue`, `--status`, глобальні параметри виводу |
| `dw worker:describe <worker-id>` | Описати одного worker. | `--json` |
| `dw worker:heartbeat <worker-id>` | Повідомити, що зареєстрований worker живий, щоб він не став застарілим, один раз або кожні `--interval` секунд, доки його не перервуть. | `--interval`, `--registration-token`, `--json` |
| `dw worker:deregister <worker-id>` | Скасувати реєстрацію worker. | `--json` |
| `dw task-queue:list` | Показати активні черги завдань і стан допуску. | глобальні параметри виводу |
| `dw task-queue:describe <queue>` | Описати місткість worker, lease, бюджети доставлення й місткість очікуваних завдань query. | `--json` |
| `dw task-queue:build-ids <queue>` | Перевірити стан груп за build-id і розгортання однієї черги. | `--json` |
| `dw task-queue:drain <queue>` | Позначити групу build-id як draining, щоб вона перестала отримувати нові завдання. | `--build-id <value>`, `--unversioned`, `--json` |
| `dw task-queue:resume <queue>` | Зняти попередній drain, щоб група знову отримувала нові завдання. | `--build-id <value>`, `--unversioned`, `--json` |
| `dw task-queue:retirement <queue>` | Показує, що ще блокує виведення когорти збірки або всієї черги, з кількостями, прикладами та кроками відновлення. Лише читання. | `--build-id <value>`, `--unversioned`, `--json` |
| `dw task-queue:retire <queue>` | Виводить когорту збірки або всю чергу, лише коли від неї ніщо не залежить; відмова нічого не змінює. | `--build-id <value>`, `--unversioned`, `--expected-revision <revision>`, `--json` |
| `dw task-queue:pause-activities <queue>` | Затримати диспетчеризацію нових activity в одній черзі завдань до відновлення. | `--reason <text>`, `--json` |
| `dw task-queue:resume-activities <queue>` | Відновити диспетчеризацію activity в призупиненій черзі завдань. | `--json` |
| `dw task-queue:activity-dispatch <queue>` | Показати, чи призупинено диспетчеризацію activity, хто її призупинив або відновив, коли й чому. | `--json` |

Команди черг завдань є рекомендованим операторським оглядом обмеження потоку,
місткості та відсутності worker. Серверну політику цих полів описано в
[допуску черг завдань](/docs/polyglot/task-queue-admission), а повний перехід
від неверсіонованих до версіонованих worker, canary, drain і відкат описано в
[розгортанні build-id worker](/docs/polyglot/worker-build-id-rollout).

`dw task-queue:drain` і `dw task-queue:resume` потребують або
`--build-id <value>` для певної групи збірки, або `--unversioned` для worker,
зареєстрованих без `build_id`. Поєднання цих параметрів одразу спричиняє
помилку параметрів. Обидві команди ідемпотентні: повторний drain не зсуває
записаний час `drained_at`, а resume вже активної групи не змінює стану.

`dw task-queue:retirement` і `dw task-queue:retire` (CLI 2.12.0 і новіші) перевіряють і виводять одну когорту збірки (`--build-id <value>` або `--unversioned`) або, без жодної з цих опцій, усі когорти черги:

```bash
dw task-queue:retirement orders --build-id build-2026.04.20-a3f
dw task-queue:retire orders --build-id build-2026.04.20-a3f --expected-revision=sha256:...
```

Перевірка лише читає дані. Якщо ціль можна вивести, вона друкує відповідну команду `dw task-queue:retire`, прив’язану до перевіреної ревізії інвентарю. Під час виведення сервер повторює перевірку. Відхилене виведення — це HTTP 409, і воно нічого не змінює: `dw` показує кожен блокер із кроком відновлення та завершується з кодом `2`. Обидві команди потребують сервера, що оголошує `capabilities.worker_build_retirement` (нативний сервер 3.14.0 або новіший); з будь-яким іншим сервером `dw` завершується з кодом `8` ще до надсилання запиту. Повний сценарій описано в розділі [Виведення збірки або черги з експлуатації](/docs/polyglot/worker-build-id-rollout#retire-a-build-or-queue).

`dw task-queue:pause-activities`, `dw task-queue:resume-activities` і
`dw task-queue:activity-dispatch` (CLI 2.7.0 і новіші) призупиняють,
відновлюють і показують диспетчеризацію activity в одній черзі завдань
вибраного namespace, наприклад під час збою зовнішнього сервісу:

```bash
dw task-queue:pause-activities orders --reason='payments vendor outage'
dw task-queue:activity-dispatch orders
dw task-queue:resume-activities orders
```

Поки чергу призупинено, жодне завдання activity в ній не отримує lease.
Готові завдання лишаються готовими й зберігають лічильник спроб, activity,
що вже виконуються, завершуються, а дедлайни activity продовжують спливати,
тож тайм-аут schedule-to-start або schedule-to-close усе одно спрацьовує.
Завдання workflow, signal, query та update доставляються як раніше.
`--reason` приймає до 1000 символів. Pause і resume ідемпотентні: `--json`
повертає `outcome` Server (`paused`, `already_paused`, `resumed` або
`not_paused`) разом зі станом `activity_dispatch`. Призупинення — це не drain
build-id: щоб зупинити worker однієї збірки, використовуйте
`dw task-queue:drain`.

Усі три команди потребують Server, який оголошує
`capabilities.task_queue_activity_dispatch_pause` (нативний Server 3.8.0 або
новіший). З будь-яким іншим Server, зокрема з опублікованим PHP Server 2.x,
`dw` завершується з кодом `8`, не надсилаючи запит. `dw task-queue:describe`
і `dw task-queue:list` показують стан диспетчеризації activity, коли Server
його повідомляє.

## Worker і клієнти без SDK {#scaffold}

`dw scaffold` створює невеликий worker або клієнт для випадків, коли SDK не
підходить, наприклад для завдання cron, кроку CI чи мінімального контейнера.
Потрібен `dw` 2.39.0 або новіший:

```bash
# A worker for the activity type greet
dw scaffold worker --kind=activity --type=greet --queue=demo

# A worker for the workflow type greeting, which runs greet and returns its result
dw scaffold worker --kind=workflow --type=greeting --queue=demo

# A script that starts greeting, reads its result, and sends signals, updates and messages
dw scaffold client --type=greeting --queue=demo
```

Запустіть обидва worker, а потім виконайте workflow:

```bash
dw server:start-dev            # in its own terminal
./greet-activity-worker.sh     # in its own terminal
./greeting-workflow-worker.sh  # in its own terminal

./client.sh start hello-1 '["Ada"]'
./client.sh result hello-1     # "Hello, Ada!"
```

| Параметр | Значення |
| --- | --- |
| `--lang` | `bash` (типово) або `python`. В іменах файлів Python використовуються підкреслення, наприклад `greet_activity_worker.py`. |
| `--kind` | Що виконує worker: `activity` або `workflow`. |
| `--type` | Тип activity або workflow. Клієнт запускає workflow цього типу, типово `greeting`. |
| `--queue` | Черга завдань, типово `default`. |
| `--out` | Каталог для запису, типово поточний. |
| `--force` | Замінити файли, які ви змінили. Без цього параметра `dw` їх не чіпає й завершується з кодом 2. |

Кожен скрипт читає `avro_json.sh` або `avro_json.py`, записаний поруч із ним,
тому копіюйте обидва файли разом. Worker, написані різними мовами, можуть
обслуговувати один workflow.

**Вимоги.** Скриптам bash потрібні curl і jq 1.7 або новіший. Скриптам Python
потрібен Python 3.9 або новіший, і нічого встановлювати не треба. І тим, і тим
потрібен Native Server 3.74.0 або новіший; worker, який виявляє старіший
Server, повідомляє про це й зупиняється. Скрипти підключаються за допомогою
`DURABLE_WORKFLOW_SERVER_URL`, `DURABLE_WORKFLOW_AUTH_TOKEN` і
`DURABLE_WORKFLOW_NAMESPACE`, а без них — до `dw server:start-dev`.

**Налаштування Server.** У `dw server:start-dev` налаштування Avro JSON
увімкнено. На будь-якому іншому Server вони вимкнені, доки ви їх
[не ввімкнете](/docs/polyglot/avro-json-workers/#switches-and-capabilities).
Worker activity потребує трьох налаштувань activity, worker workflow — трьох
налаштувань workflow, а команди клієнта `signal`, `update` і `message` — по
одному налаштуванню
[вхідних даних клієнтів](/docs/polyglot/avro-json-workers/#client-input) кожна.
Скрипт називає кожне налаштування, якого йому бракує.

**Функція, яку ви редагуєте.** `handle()` у worker activity отримує аргументи
activity й повертає її результат. У bash функція отримує їх як JSON-масив у
`$1` і виводить результат як JSON, а якщо якась команда завершується помилкою,
activity теж завершується помилкою з повідомленням зі stderr. У Python функція
отримує й повертає значення Python, а activity завершується помилкою, коли
функція викликає виняток. `handle()` у worker workflow отримує аргументи й уже
наявні результати та повертає наступний крок: activity, результат або помилку.

**Повторні спроби.** Скільки разів пробувати виконати activity, вирішує
workflow, а не worker. Без `retry_policy` activity має одну спробу, тож
activity, worker якої примусово зупинено, завершується помилкою. Згенерований
worker workflow показує, як дозволити більше спроб. Поки виконується
`handle()`, worker поновлює свою оренду activity. Після Ctrl+C або SIGTERM він
спершу завершує роботу над нею та повідомляє результат.

**Типи значень.** Значення зберігають свій тип, а map — порядок своїх
елементів. Python використовує `int`, `float`, `str` і `bytes`. У bash і в
командних рядках обох клієнтів:

- `7` — ціле число, а `7.0` — число з рухомою комою. Під час обчислень jq
  відкидає `.0`, тому `14 / 2` — це ціле число `7`. Щоб результат лишався
  числом із рухомою комою, використовуйте функцію `double` з `avro_json.sh`:
  `jq "$AVRO_JSON .[0] / 2 | double"`.
- Байти записуються як `{"$type": "bytes", "base64": "AP8="}`.

Команда клієнта `start` надсилає звичайний JSON. Він не може передавати байти,
а порожній об'єкт, `{}`, надходить у workflow як порожній масив.

**Коли натомість використовувати SDK.** Згенерований worker workflow підходить
для сталої послідовності activity. Він не виконує replay коду workflow, тому
для signal, timer, паралельних кроків, дочірніх workflow і версіонованих змін
потрібен SDK. Він потрібен і для значень, більших за поріг
[зовнішнього сховища payload](/docs/features/external-payload-storage/) у
namespace: ці скрипти не можуть їх прочитати. Натрапивши на таке значення, вони
зупиняються з повідомленням.

## Команди протоколу worker {#worker-protocol-commands}

Ці команди є низькорівневими інструментами протоколу для діагностики,
коротких перевірок і експериментів із worker без SDK. Звичайні worker мають
використовувати цикл worker свого SDK або скрипт від
[`dw scaffold`](#scaffold).

| Команда | Призначення | Важливі параметри |
| --- | --- | --- |
| `dw workflow-task:poll <worker-id>` | Опитати одне завдання workflow. | `--task-queue`, `--build-id`, `--poll-request-id`, `--history-page-size`, `--accept-history-encoding`, `--registration-token`, `--json` |
| `dw workflow-task:history <task-id> <page-token>` | Отримати наступну сторінку історії орендованого завдання workflow. | `--lease-owner`, `--attempt`, `--registration-token`, `--json` |
| `dw workflow-task:complete <task-id> <attempt>` | Завершити одне завдання workflow з JSON-результатом або payload команд, які надсилаються як payload Avro. | `--lease-owner`, `--complete-result`, `--command`, `--registration-token`, `--json` |
| `dw workflow-task:fail <task-id> <attempt>` | Повідомити про помилку виконання завдання workflow для повторної спроби чи діагностики. Відрізняється від завершення завдання командою `fail_workflow`. | `--lease-owner`, `--message`, `--type`, `--stack-trace`, `--registration-token`, `--json` |
| `dw query-task:poll <worker-id>` | Опитати й орендувати одне маршрутизоване завдання query workflow. | `--task-queue`, `--json` |
| `dw query-task:complete <query-task-id> <attempt>` | Завершити орендоване завдання query результатом JSON і відповідною обгорткою. | `--lease-owner`, `--result`, `--registration-token`, `--json` |
| `dw query-task:fail <query-task-id> <attempt>` | Повідомити про помилку орендованого завдання query з машиночитаною причиною. | `--lease-owner`, `--message`, `--reason`, `--type`, `--stack-trace`, `--registration-token`, `--json` |
| `dw activity-task:poll <worker-id>` | Опитати й орендувати одне завдання activity. | `--task-queue`, `--build-id`, `--poll-request-id`, `--registration-token`, `--json` |
| `dw activity:complete <task-id> <attempt-id>` | Завершити одну орендовану спробу activity з JSON-результатом, який надсилається як payload Avro. | `--lease-owner`, параметри вводу, `--registration-token`, `--json` |
| `dw activity:fail <task-id> <attempt-id>` | Завершити одну орендовану спробу activity помилкою. | `--lease-owner`, `--message`, `--type`, `--non-retryable`, `--details`, `--registration-token`, `--json` |

Використовуйте `workflow-task:fail` для помилок виконання на боці worker,
наприклад розбіжностей replay чи помилок десеріалізації. Команда звертається до
`POST /worker/workflow-tasks/{taskId}/fail`. Завершення завдання командою,
що завершує workflow помилкою, є окремою дією через `workflow-task:complete`
з відповідним payload команди.

`query-task:poll`, `query-task:complete` і `query-task:fail` працюють із
маршрутизованими query worker через `/worker/query-tasks/…`. Звичайні worker
отримують завдання query через обробник query SDK. CLI призначений для
діагностики, перевірок паритету CLI/SDK та експериментів без SDK.
Типова причина помилки query: `--reason=query_rejected`. Використовуйте сталу
причину, наприклад `unknown_query`, `decode_failure` чи ідентифікатор runtime,
щоб викликаючий код розрізняв очікувані відхилення та помилки runtime. Native
Server маршрутизує query лише до worker, які реєструють можливість
`query_tasks`, тому зареєструйте CLI worker з `--capability=query_tasks`, перш
ніж він опитуватиме завдання query.

### Токен реєстрації worker {#worker-registration-token}

Native Server 3.50.0 і новіші відхиляють запит lease, якщо він не містить
поточного токена реєстрації worker власника lease. Це стосується й Server для
розробки, який запускає `dw server:start-dev`. Запити lease надсилають команди
`workflow-task:complete`, `workflow-task:fail`, `workflow-task:history`,
`activity:complete`, `activity:fail`, `query-task:complete` і `query-task:fail`;
`worker:heartbeat` теж його потребує.
Без токена Server відповідає `409 lease_credential_mismatch`. CLI 2.17.1 і
новіші надсилають його з `--registration-token` або, якщо параметра немає, зі
змінної середовища `DURABLE_WORKFLOW_WORKER_REGISTRATION_TOKEN`.
`workflow-task:poll` і `activity-task:poll` теж його надсилають.

Токен — це `registration_token`, який повертає `worker:register`. Вивід для
людини показує його, а `--json` його містить:

```bash
export DURABLE_WORKFLOW_WORKER_REGISTRATION_TOKEN=$(dw worker:register cli-worker \
  --task-queue=orders --workflow-type=orders.Checkout --capability=query_tasks \
  --json | jq -r .registration_token)
dw workflow-task:poll cli-worker --task-queue=orders --json
```

Повторна реєстрація того самого ID worker замінює токен, і старий перестає
працювати. Давайте кожному запущеному worker власний ID. Server більше не пропонує завдання реєстрації, яка не звітувала
протягом 30 секунд. Починаючи з CLI 2.18.0, `dw worker:heartbeat` повідомляє,
що worker живий; з `--interval` команда повторюється, доки її не перервуть або
доки heartbeat не буде відхилено. Тримайте її запущеною у фоні, поки керуєте
worker вручну:

```bash
dw worker:heartbeat cli-worker --interval=10 &
```

Результати workflow, аргументи й результати activity, деталі помилок і
результати запитів є payload Avro. Починаючи з CLI 2.18.0, `dw` приймає їх як
JSON і кодує кожен у конверт `{"codec":"avro","blob":"..."}` кодеком Rust SDK,
як це роблять SDK. Це стосується `--complete-result`, полів payload кожного
`--command`, вводу `activity:complete`, `activity:fail --details` і
`query-task:complete --result`. Завдання workflow, завершене без результату,
повертає null. Явний конверт, як-от конверт `arguments` орендованого завдання,
надсилається без змін:

```bash
dw workflow-task:complete TASK_ID ATTEMPT --lease-owner=cli-worker \
  --command='{"type":"schedule_activity","activity_type":"orders.charge","arguments":["order-42"],"queue":"orders"}'
dw activity:complete TASK_ID ATTEMPT_ID --lease-owner=cli-worker --input='{"charged":true}'
dw workflow-task:complete TASK_ID ATTEMPT --lease-owner=cli-worker --complete-result='{"total":42}'
```

### Сторінки історії завдання workflow {#workflow-task-history-pages}

`workflow-task:history` є діагностичною обгорткою CLI для endpoint сторінок
історії worker. Використовуйте її лише після отримання орендованого завдання
workflow з `next_history_page_token` через `workflow-task:poll`.
Звичайні worker мають дозволяти SDK завантажувати додаткові сторінки історії.

<!-- docs-example id="cli.workflow-task-history.command" -->
```bash
dw workflow-task:history workflow-task-01 history-page-2 \
  --lease-owner=python-worker-1 \
  --attempt=2 \
  --json
```

JSON повертає відповідь сервера без перейменування полів:

<!-- docs-example id="cli.workflow-task-history.response" -->
```json
{
  "history_events": [
    {"event_id": 2, "event_type": "ActivityScheduled", "payload": {}}
  ],
  "total_history_events": 4,
  "next_history_page_token": "history-page-3"
}
```

Автоматизація має читати `history_events`, `total_history_events` і
`next_history_page_token`. Endpoint історії worker не використовує поля
`events` чи `next_page_token` історії виконання площини керування.

## Команди namespace й атрибутів пошуку {#namespace-and-search-attribute-commands}

| Команда | Призначення | Важливі параметри |
| --- | --- | --- |
| `dw namespace:list` | Показати namespace. | глобальні параметри виводу |
| `dw namespace:create <name>` | Створити namespace. | `--description`, `--retention`, `--json` |
| `dw namespace:describe <name>` | Описати один namespace. | `--json` |
| `dw namespace:update <name>` | Оновити метадані namespace. | `--description`, `--retention`, `--json` |
| `dw namespace:set-storage-driver <name> <driver>` | Налаштувати політику зовнішнього сховища payload namespace для закодованих payload, що перевищують поріг винесення. | `--threshold-bytes`, `--uri`, `--disable`, `--json` |
| `dw storage:test` | Перевірити запис і читання малого вбудованого й великого винесеного payload через вибрану політику сховища namespace чи перевизначений драйвер. | `--driver=local`, `--small-bytes`, `--large-bytes`, глобальні параметри, `--json` |
| `dw search-attribute:list` | Показати атрибути пошуку. | глобальні параметри виводу |
| `dw search-attribute:create <name> <type>` | Зареєструвати атрибут пошуку. | `--json` |
| `dw search-attribute:delete <name>` | Видалити атрибут пошуку. | `--json` |

Типи атрибутів пошуку є сумісними із сервером значеннями: `keyword`, `text`,
`int`, `double`, `bool`, `datetime` і `keyword_list`.

Команди зовнішнього сховища payload викликають API сховища namespace сервера.
Server зберігає зовнішні payload лише з драйвером `local`, у каталозі файлової
системи, який `--uri` задає як URI `file://`. Без `--uri` Server використовує
`storage/app/external-payloads/<namespace>` у своєму робочому каталозі.
У розгортанні з кількома вузлами змонтуйте один спільний каталог за тим самим
шляхом у кожному процесі Server. `--disable` зберігає запис політики, але
забороняє нове винесення payload.

`dw` приймає як драйвер `namespace:set-storage-driver` і `storage:test --driver`
лише `local`. Починаючи з CLI 2.35.0, він відхиляє будь-який інший драйвер,
зокрема `s3`, `gcs` і `azure`, повідомленням `driver must be one of: local.`, а
також відхиляє значення параметрів `--disk`, `--bucket`, `--prefix`, `--region`,
`--endpoint` або `--auth-profile`. Обидві відмови завершуються з кодом виходу 1
і не надсилають запит. Попередні випуски CLI їх надсилали: Server відхиляє
політику з іншим драйвером із
`422 development_external_storage_driver_unqualified`, зберігає з політики
`local` лише `--uri`, а на `storage:test --driver` з будь-яким драйвером, крім
драйвера namespace, відповідає `storage_driver_unavailable`.

Приклади:

```bash
dw namespace:set-storage-driver billing local \
  --uri=file:///var/lib/durable-workflow/payloads/billing \
  --threshold-bytes=2097152 \
  --json

dw storage:test --namespace=billing --large-bytes=2097152 --json
dw storage:test --namespace=billing --driver=local --small-bytes=128 --large-bytes=3145728 --json
```

У режимі JSON `namespace:set-storage-driver` повертає payload namespace із
політикою `external_payload_storage`. `storage:test` повертає діагностичний
статус і об'єкти результатів `small_payload` та `large_payload`.
Автоматизація має використовувати ці поля замість розбору таблиці для людини.

Ця діагностика також є найшвидшою операторською перевіркою контракту посилань
на payload. Успішна перевірка великого payload доводить, що вибрана політика
може записати закодовані байти, повернути посилання
`durable-workflow.v2.external-payload-reference.v1`, прочитати об'єкт і
перевірити `size_bytes` та `sha256`. Діагностичну помилку розглядайте як
проблему політики сховища до дозволу workflow виносити payload через цей namespace.

## Системні команди {#system-commands}

Системні команди надають явні операції обслуговування сервера для скриптів.

| Команда | Призначення | Важливі параметри |
| --- | --- | --- |
| `dw system:repair-status` | Показати backlog і стан відновлення workflow. | `--json` |
| `dw system:repair-pass` | Виконати один прохід відновлення. | `--run-id`, `--limit`, `--json` |
| `dw system:activity-timeout-status` | Показати backlog і стан тайм-аутів activity. | `--json` |
| `dw system:activity-timeout-pass` | Виконати один прохід тайм-аутів activity. | `--task-id`, `--limit`, `--json` |
| `dw system:retention-status` | Показати backlog і стан retention. | `--json` |
| `dw system:retention-pass` | Виконати один прохід очищення retention. | `--run-id`, `--limit`, `--json` |

В інструкціях операцій спочатку використовуйте команди status, а потім pass,
щоб оператори бачили обсяг очікуваної роботи до зміни стану сервера.

## Команди схем {#schema-commands}

| Команда | Призначення | Важливі параметри |
| --- | --- | --- |
| `dw schema:list` | Показати опубліковані машиночитані схеми. | з'єднання із сервером не потрібне |
| `dw schema:show <command-name>` | Показати вбудовану JSON Schema виводу однієї команди. | `--output=json\|jsonl`; з'єднання із сервером не потрібне |
| `dw schema:manifest` | Показати маніфест схем. | з'єднання із сервером не потрібне |

Команди схем корисні, якщо AI клієнту чи завданню CI потрібен поточний контракт
площини керування, відповіді чи виводу без розбору документації.
[Поточний маніфест v4](https://durable-workflow.github.io/cli-json-envelopes/v4/manifest.json)
прив'язує кожну JSON обгортку та схему записів JSONL через публічний resolver
і digest. Поля payload запуску/виконання workflow та query/update приймають
лише кодек `avro`. Збережені
[маніфест v3](https://durable-workflow.github.io/cli-json-envelopes/v3/manifest.json)
і [маніфест v2](https://durable-workflow.github.io/cli-json-envelopes/v2/manifest.json)
залишаються доступними з початковими байтами для користувачів, що фіксують ревізію.

## Контракт виводу й завершення {#output-and-exit-contract}

Використовуйте `--output=json` для одного об'єкта та `--output=jsonl`, якщо
список передається потоковому процесору. Таблиці для людини можуть
удосконалюватися, а назви полів JSON є контрактом автоматизації.

Усі команди використовують стабільну політику кодів завершення з
[посібника CLI](/docs/polyglot/cli#exit-codes):

| Код | Значення |
| --- | --- |
| `0` | Успіх. |
| `1` | Команда виконалася, але завершилася загальною помилкою. |
| `2` | Неправильне локальне використання чи помилка перевірки. |
| `3` | Помилка мережі чи транспорту. |
| `4` | Помилка автентифікації чи авторизації. |
| `5` | Ресурс не знайдено. |
| `6` | Серверна помилка `5xx`. |
| `7` | Тайм-аут. |
| `8` | Помилка сумісності: команда відмовила до надсилання запиту. |
| `9` | Ключ команди signal або update уже називає іншу команду (`request_id_conflict`, CLI 2.11.0+). |
| `10` | Ключ команди signal або update збігається з неоднозначною legacy-ідентичністю (`request_id_ambiguous`, CLI 2.11.0+). |

Для підтримки зберіть `dw doctor --output=json`,
`dw server:info --output=json` і
`dw debug workflow <workflow-id> --output=json`.

## Пов'язані посібники {#related-guides}

- [CLI](./cli.mdx): встановлення, профілі та коди завершення.
- [Server](./server.md): площина керування HTTP для серверних команд.
- [Можливості клієнтів і worker](./cli-python-parity.md): порівняння
  клієнтів і worker CLI, Go, PHP, Python, Rust та TypeScript.
