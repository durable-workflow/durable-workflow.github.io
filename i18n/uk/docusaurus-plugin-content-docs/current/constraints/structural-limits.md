---
sidebar_position: 5
description: Обмеження для кожного запуску, які Durable Workflow Server застосовує до незавершеної роботи, payload, memo, search attributes, транзакцій історії та розміру запиту, їхні налаштування і як повідомляється про кожну відмову.
---

# Структурні обмеження {#structural-limits}

Структурні обмеження визначають, скільки один запуск workflow може утримувати
або записати за раз. Вони захищають Server від необмеженого fan-out,
завеликих payload і розростання метаданих. Server перевіряє кожне обмеження
там, де робота надходить, ще до того, як щось записати, і повідомляє про
відмову з машиночитаним видом обмеження, поточним значенням і налаштованим
обмеженням.

## Обмеження та налаштування {#limits-and-settings}

| Вид обмеження | Типове значення | Налаштування | Що обмежує |
| --- | --- | --- | --- |
| `pending_activity_count` | 2 000 | `DW_V2_LIMIT_PENDING_ACTIVITIES` | Незавершені або виконувані activity одного запуску |
| `pending_child_count` | 1 000 | `DW_V2_LIMIT_PENDING_CHILDREN` | Відкриті дочірні workflow одного запуску |
| `pending_timer_count` | 2 000 | `DW_V2_LIMIT_PENDING_TIMERS` | Незавершені timer-и одного запуску |
| `pending_signal_count` | 5 000 | `DW_V2_LIMIT_PENDING_SIGNALS` | Отримані signal-и, які запуск ще не застосував |
| `pending_update_count` | 500 | `DW_V2_LIMIT_PENDING_UPDATES` | Прийняті update, які запуск ще не закрив |
| `payload_size` | 2 MiB | `DW_V2_LIMIT_PAYLOAD_SIZE_BYTES` | Один серіалізований payload |
| Вкладеність payload | 1 024 рівні | Фіксоване | Списки й мапи, вкладені одні в одних в одному payload |
| `memo_size` | 256 KiB | `DW_V2_LIMIT_MEMO_SIZE_BYTES` | Закодована мапа memo запуску |
| `history_transaction_size` | 5 000 подій | `DW_V2_LIMIT_HISTORY_TRANSACTION_SIZE` | Події історії, які записує одне завершення workflow task |
| `history_transaction_bytes` | 128 MiB | `DW_V2_LIMIT_HISTORY_TRANSACTION_BYTES` | Байти історії, які записує одне завершення workflow task; типове значення вчетверо більше за обмеження розміру завершення |
| `history_transaction_rows` | 20 000 | `DW_V2_LIMIT_HISTORY_TRANSACTION_ROWS` | Рядки, які записує одне завершення workflow task |
| Розмір паралельної групи | 1 000 | Фіксоване | Учасники однієї паралельної групи |

Значення `0` або менше вимикає відповідне обмеження. Memo та search attributes також мають фіксовані обмеження, описані
нижче.

Запуск не має фіксованого обмеження на кількість подій в історії, але кожен крок довгого
запуску триває довше. Server рекомендує
[continue-as-new](../features/continue-as-new.md) на 5 000 подій
(`DW_V2_CONTINUE_AS_NEW_EVENT_THRESHOLD`) або на 5 MiB історії
(`DW_V2_CONTINUE_AS_NEW_SIZE_BYTES_THRESHOLD`). Найкраще продовжувати після фіксованої
кількості кроків; див. [Бюджет історії](../features/continue-as-new.md#history-budget).

## Застосування {#enforcement}

### Незавершені activity, дочірні workflow і timer-и {#pending-activities-children-and-timers}

Коли завершення workflow task запланувало б activity, дочірній workflow чи
timer, а запуск уже досяг обмеження, Server відхиляє все завершення з `422`,
`reason: "structural_limit_exceeded"`, `limit_kind`, `current_value` і
`configured_limit`. Нічого з цього завершення не записується. Replay task
створює ті самі команди, тож відмова повторюється: тримайте fan-out
обмеженим, наприклад обробляючи елементи пакетами й чекаючи на кожен пакет,
перш ніж планувати наступний, або переносячи роботу в дочірні workflow.

### Незавершені signal-и та update {#pending-signals-and-updates}

Signal, надісланий у запуск, який уже утримує `pending_signal_count`
отриманих signal-ів, відхиляється з `409` і
`reason: "structural_limit_exceeded"`. Update, надісланий у запуск, який
утримує `pending_update_count` прийнятих update, відхиляється з
`structural_limit_exceeded`, `structural_limit_kind`,
`structural_limit_value` і `structural_limit_configured`. Запуск залишається
відкритим, і клієнт може повторити спробу, щойно workflow наздожене.

Відхилений signal чи update, надісланий з `request_id`, зберігає цю відмову:
повторне використання ключа повертає початкову відмову навіть після того, як
місткість звільниться. Для нової спроби використовуйте новий ключ. Див.
[ключі команд](../polyglot/server-api-reference.md#command-keys).

Тримайте менш як приблизно 4 900 [повідомлень потоку](../features/message-streams.md), що
чекають на один запуск. Workflow на Go може прочитати їх усі в одному task і записує подію для
кожного, а одне завершення може записати щонайбільше 5 000 подій
(`history_transaction_size`).

### Розмір payload {#payload-size}

`payload_size` обмежує один серіалізований payload, типово 2 MiB:

- Signal, аргументи якого перевищують обмеження, відхиляється з `409` і
  `structural_limit_exceeded`, а update відхиляється з
  `structural_limit_exceeded`.
- Результат activity, що перевищує обмеження, завершує activity невдачею без
  повторної спроби з `failure_category = structural_limit`.
- Тіло кожного запиту також обмежене `DW_MAX_PAYLOAD_BYTES`, тож запуск або
  аргумент команди, більший за це значення, відхиляється на
  [межі запиту](#server-request-boundary-limits).

Щоб не виходити за обмеження, зберігайте великі дані деінде й передавайте
посилання, як описано в
[Передаванні даних](../defining-workflows/passing-data.md#keep-payloads-small),
або увімкніть для namespace
[Зовнішнє сховище payload](../features/external-payload-storage.md). Тоді SDK
завантажує payload, що перевищують поріг namespace, і записує в історію
обгортку з посиланням, яке можна перевірити, тож обмеження вимірює посилання,
а не байти.

### Розмір memo {#memo-size}

Memo запуску має фіксовані обмеження: щонайбільше 100 ключів, кожне значення
до 10 240 байтів у закодованому вигляді та 65 536 байтів загалом. `memo_size`
вимірює закодовану мапу разом із ключами й може лише посилити загальне
обмеження. За типового значення 256 KiB першим діє фіксоване загальне
обмеження.
Значення може містити щонайбільше 24 вкладені списки й мапи.

Запуск або команда `upsert_memo` з коду workflow перевіряється щодо memo,
який залишився б у запуску після запису, ще до того, як щось буде записано.
Memo, що перевищує `memo_size`, відхиляється з `422`,
`reason: "structural_limit_exceeded"` і `limit_kind: "memo_size"`; memo, що
порушує фіксоване обмеження, відхиляється з `422` і
`workflow_memo_validation_failed`. Див. [Memo](../features/memo.md).

### Розмір транзакції історії {#history-transaction-size}

Одне завершення workflow task записує події, байти й рядки історії всіх своїх
команд в одній транзакції. Завершення, що перевищує будь-яке обмеження
транзакції історії, відхиляється з `409`,
`reason: "history_transaction_limit_exceeded"`, `limit_kind`, `current_value`
і `configured_limit`, і нічого з нього не записується. Події, прочитані під
час replay, не враховуються; враховуються лише нові події.

Це виявляє workflow, який планує тисячі операцій в одному task. Обробляйте
великі пакети обмеженими частинами, щоб кожну частину записував окремий
workflow task.

### Розмір search attributes {#search-attribute-size}

Search attributes мають фіксовані обмеження: щонайбільше 100 атрибутів у
запуску, рядкові значення до 2 048 символів, значення keyword і keyword-list
до 255 символів та 65 536 байтів загалом. Під час запуску кожен ключ
обмежено `DW_MAX_SEARCH_ATTRIBUTE_KEY_LENGTH` байтами (128), а кожне рядкове
значення — `DW_MAX_SEARCH_ATTRIBUTE_VALUE_BYTES` (2 048). Namespace може
зареєструвати щонайбільше `DW_MAX_SEARCH_ATTRIBUTES` власних атрибутів (100).

Запуск або команда `upsert_search_attributes` перевіряється до того, як щось
буде записано, а недійсне значення відхиляється з `422` і полями, що не
пройшли перевірку. Див. [Search attributes](../features/search-attributes.md).

## Що стається із запуском на межі {#failure-taxonomy}

Запуск залишається відкритим. Якщо Server відхиляє кроки workflow task через обмеження,
worker повідомляє, що task завершився невдачею, і називає обмеження та те, скільки
потребував task. Server пробує знову сам, а
[запуск показує, що не так](../monitoring.md#invalid-step). Кожна спроба потребує стільки ж,
тож виправте код workflow, наприклад зменшіть пакети. Тоді запуск продовжиться з того місця,
де він є.

З результатом activity, що перевищує обмеження payload, інакше: activity завершується
невдачею з `failure_category = structural_limit`, і workflow отримує її як будь-яку іншу
невдачу activity.

## Обмеження на межі запиту Server {#server-request-boundary-limits}

Server також обмежує кожен HTTP-запит ще до будь-якої з перевірок вище. Тіло,
більше за `DW_MAX_PAYLOAD_BYTES` (2 MiB), відхиляється з `413` і
`reason: "payload_too_large"`, а порушення меж полів, як-от
[ідентифікатора workflow до 128 символів](../defining-workflows/starting-workflows.md#choosing-a-caller-supplied-id),
відхиляються з `422`. Поточні значення публікуються в `limits` у
`GET /api/cluster/info`. Див.
[довідник запитів Server](../polyglot/server-config-reference.md#server-request-boundary-limits)
і [межі полів команд worker](../polyglot/server-config-reference.md#native-worker-command-name-limits).

### Розмір завершення workflow task {#workflow-task-completion-size}

Завершення workflow task може бути в 16 разів більшим за
`DW_MAX_PAYLOAD_BYTES`, типово 32 MiB, і Server оголошує точне значення як
`limits.max_workflow_task_completion_bytes`. Більше завершення відхиляється з
`413` і `limit_kind: "workflow_task_completion_bytes"` ще до того, як щось
буде записано. Аргументи кожної команди однаково мають відповідати обмеженню
на один payload. Як не перевищити цю межу, див. у розділі
[Розмір завершення workflow task](../polyglot/server-config-reference.md#workflow-task-completion-size).
