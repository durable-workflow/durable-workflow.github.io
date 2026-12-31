---
title: Як написати worker без SDK
description: Нехай dw створить невеликий worker або клієнт на Bash чи Python. Змініть одну функцію й запускайте його там, де SDK не підходить. Також про те, що має робити worker іншою мовою.
tags:
  - workers
  - external-workers
  - polyglot
keywords:
  - worker на bash
  - worker як shell-скрипт
  - worker з Avro JSON
  - worker без SDK
---

# Як написати worker без SDK {#worker-without-sdk}

У завданні cron, кроці CI чи невеликому контейнері іноді немає місця для
[SDK](../capabilities.md). Для таких випадків `dw` створює скрипт. Він працює
через HTTP і JSON, а змінити в ньому треба лише одну функцію.

Для всього іншого використовуйте SDK. Скрипт не вміє виконувати паралельні
кроки, дочірні workflow, update, query та версійовані зміни, а також прибирати
за собою після скасування.

## Нехай dw його напише {#dw-scaffold}

Ці команди створюють worker для activity, worker для workflow, який її викликає,
і клієнт:

```bash
dw scaffold worker --kind=activity --type=greet --queue=demo
dw scaffold worker --kind=workflow --type=greeting --queue=demo
dw scaffold client --type=greeting --queue=demo
```

Запустіть Server і worker-и, кожен в окремому терміналі:

```bash
dw server:start-dev
```

```bash
./greet-activity-worker.sh
```

```bash
./greeting-workflow-worker.sh
```

Потім запустіть workflow:

```bash
./client.sh start hello-1 '["Ada"]'
./client.sh result hello-1     # "Hello, Ada!"
```

Скриптам на Bash потрібні curl і jq 1.7 або новіший. З `--lang=python` ви
отримаєте скрипти на Python, яким потрібен лише Python 3.9 або новіший. Файл
`avro_json.sh` або `avro_json.py` поруч є їхньою частиною, тож копіюйте і його.
`dw scaffold --help` показує параметри.

Скрипти підключаються до `dw server:start-dev`. Для іншого Server задайте
`DURABLE_WORKFLOW_SERVER_URL`, `DURABLE_WORKFLOW_AUTH_TOKEN` і
`DURABLE_WORKFLOW_NAMESPACE` та [увімкніть на ньому налаштування
JSON](#server-settings).

## Змініть функцію {#handle}

**`handle()` для activity** отримує аргументи як масив JSON у `$1` і виводить
результат у JSON. Якщо команда в ній завершується помилкою, activity теж
завершується помилкою, а повідомленням стає вивід помилок. У Python функція
отримує і повертає значення, а виняток призводить до помилки activity.

**`handle()` для workflow** отримує `{"arguments": [...], "results": [...]}` у
`$1`, з одним результатом для кожного завершеного кроку. У відповідь вона
називає наступний крок:

| Крок | Його результат під час наступного виклику |
| --- | --- |
| `{"activity": "charge", "arguments": [25]}` | Те, що повернула activity |
| `{"signal": "approval"}` | Аргументи signal, наприклад `[true]` |
| `{"signal": "approval", "timeout_seconds": 300}` | Те саме або `null`, коли час вийшов |
| `{"sleep_seconds": 60}` | `null` |
| `{"complete": value}` або `{"fail": "message"}` | Workflow завершується |

Цей workflow списує кошти за замовлення, щойно хтось його схвалить. Створіть для
нього скрипти:

```bash
mkdir approval && cd approval
dw scaffold worker --kind=workflow --type=approval --queue=approvals
dw scaffold worker --kind=activity --type=charge --queue=approvals
dw scaffold client --type=approval --queue=approvals
```

Вставте цю функцію в `approval-workflow-worker.sh`:

```bash
handle() {
  jq -c '.arguments[0] as $order | .results as $results
    | if ($results | length) == 0 then {signal: "approval", timeout_seconds: 300}
      elif $results[0] != [true] then {complete: "not approved"}
      elif ($results | length) == 1 then {activity: "charge", arguments: [$order]}
      else {complete: $results[1]} end' <<<"$1"
}
```

Запустіть обидва worker-и. Потім запустіть замовлення та схваліть його:

```bash
./client.sh start order-1 '[25]'
./client.sh signal order-1 approval '[true]'
./client.sh result order-1     # "Hello, 25!", from the example activity
```

Worker знову викликає `handle()` для завершених кроків, щоб перевірити, чи вони
не змінилися. Тому приймайте рішення лише на основі `$1`, а повільну роботу,
як-от HTTP-запити, залишайте для activity. Signal, який надходить раніше за свій
крок, не губиться, а очікування триває й після перезапуску worker.

## Варто знати {#good-to-know}

- **Повторні спроби.** Activity виконується, доки не завершиться успішно або не
  відмовиться через `give_up` (у Python: `GiveUp`). Для роботи, яка не повинна
  виконатися двічі, як-от платіж, додайте до її кроку
  `"retry_policy": {"max_attempts": 1}`.
- **Змінені кроки.** Відкритий запуск зберігає кроки, з якими почався. Якщо
  `handle()` тепер повертає інший крок, worker називає його й припиняє роботу
  над цим запуском. Поверніть старий крок або використайте новий тип workflow.
- **Скасування.** Worker одразу завершує запуск. Activity, яка вже виконується,
  доходить до кінця, але її результат відкидається.
- **Числа.** `7` є цілим числом, а `7.0` десятковим. Під час обчислень jq
  відкидає `.0`. Щоб зберегти його, пишіть `jq "$AVRO_JSON .[0] / 2 | double"`.
  Функція `double` міститься в `avro_json.sh`.
- **Байти** записують як `{"$type": "bytes", "base64": "AP8="}`.
- **Великі значення** у [зовнішньому
  сховищі](../features/external-payload-storage.md) ці скрипти прочитати не
  можуть. Вони зупиняються й повідомляють про це. Тримайте на тій самій черзі
  worker із SDK, і такі завдання виконає він.

## Налаштування Server {#server-settings}

У `dw server:start-dev` ці налаштування ввімкнені. На будь-якому іншому Server
вони вимкнені, і скрипт називає те, якого йому бракує. Задайте `true` для того,
що використовуєте:

| Ви запускаєте | Налаштування |
| --- | --- |
| Worker-и для activity | `DW_AVRO_JSON_ACTIVITY_ARGUMENTS_ENABLED`, `DW_AVRO_JSON_ACTIVITY_WORKER_INPUT_ENABLED`, `DW_AVRO_JSON_STRICT_ACTIVITY_WORKERS_ENABLED` |
| Worker-и для workflow | `DW_AVRO_JSON_WORKFLOW_WORKER_INPUT_ENABLED`, `DW_AVRO_JSON_WORKFLOW_TASK_RESPONSES_ENABLED`, `DW_AVRO_JSON_STRICT_WORKFLOW_WORKERS_ENABLED` |
| `client.sh signal` | `DW_AVRO_JSON_SIGNAL_INPUT_ENABLED` |
| `client.sh update` | `DW_AVRO_JSON_UPDATE_INPUT_ENABLED` |
| `client.sh message` | `DW_AVRO_JSON_MESSAGE_STREAM_INPUT_ENABLED` |

Якщо у вас кілька Server, задайте їх на всіх, перш ніж запускати перший скрипт.
Server повинен мати [токен](./server.md#authentication). Якщо він працює без
токена, то відхиляє ці скрипти.

## Worker іншою мовою {#another-language}

Створений worker на Python є повним прикладом із двох файлів, разом близько 400
рядків. Візьміть його за зразок. Кожен запит описує
[worker-протокол](./worker-protocol.md). Ось що важливо для worker, який читає
лише JSON:

1. **Зареєструйте його як строгий,** з `avro_json_strict_v1` у `capabilities`.
   Worker-и для activity додають `avro_json_activity_arguments_v2` і
   `activity_delivery_release_v1`. Worker-и для workflow додають
   `avro_json_workflow_task_responses_v2`.
2. **Перевіряйте відповідь** під час кожної реєстрації. Запитуйте завдання,
   лише якщо в ній є `avro_json_strict` із тією самою можливістю.
3. **Надсилайте `registration_token`** із цієї відповіді з кожним запитом.
4. **Заявіть про початок activity** через `/admit`, перш ніж виконувати її.
5. **Подовжуйте її lease** кожні п'ять секунд через `/renew-lease`, поки вона
   виконується, паралельно з вашим кодом. Під час очищення скасованого запуску
   lease триває щонайбільше 60 секунд, і менше, якщо очищення закінчується раніше. Без подовження Server запустить activity
   ще раз, поки вона ще виконується. Надсилайте також `/heartbeat`, якщо workflow
   задав heartbeat timeout.
6. **Читайте всі сторінки історії,** доки `next_history_page_token` не стане
   `null`.
7. **Зберігайте порядок елементів map** під час читання й запису. Не сортуйте
   їх.

Значення має такий вигляд, з окремою назвою для кожного типу:

```json
{"codec": "avro-json", "value": {"value": {"durable_workflow.protocol.StringValue": {"string": "Ada"}}}}
```

Типи перелічено у [форматі значень](./avro-value-protocol.md). Server ніколи не
надсилає такому worker значення, якого той не може прочитати. Тоді завдання
чекає на worker із SDK, а всі причини перелічує
[контракт](https://github.com/durable-workflow/server/blob/main/docs/contracts/avro-json-strict-mode.md).

## JSON в SDK {#first-party-sdks}

SDK надсилають двійкові значення. Щоб бачити зрозумілі значення в проксі або
журналі, увімкніть JSON в SDK та наведені вище налаштування на Server. Збережені
дані не змінюються, тож ви можете вимкнути це будь-коли.

| SDK | Параметр |
| --- | --- |
| Go | `AvroJSON: true` у `client.Config` і `worker.Config` |
| PHP | `avroJson: true` у `Client` |
| Python | `avro_json=True` у `Client` |
| Rust | `.avro_json(true)` у `Client::builder` |
| TypeScript | `avroJson: true` у `Client` і `Worker` |
