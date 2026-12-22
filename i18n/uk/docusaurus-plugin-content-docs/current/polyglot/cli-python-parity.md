---
title: Можливості клієнтів і worker
description: Порівняння можливостей клієнтів і worker CLI, Go SDK, PHP SDK, Python SDK, Rust SDK та TypeScript SDK.
---

# Можливості клієнтів і worker {#client-and-worker-capabilities}

Оберіть інтерфейс за потребами процесу. CLI `dw` та офіційні SDK Go, PHP,
Python, Rust і TypeScript використовують спільні контракти площини керування v2
та worker, але їхні ролі оператора, клієнта й worker відрізняються.

Цей посібник для всіх клієнтів залишається за початковим маршрутом
`/docs/polyglot/cli-python-parity/`, щоб наявні посилання працювали.

## Порівняння можливостей {#capability-comparison}

| Можливість | CLI `dw` | Go SDK | PHP SDK | Python SDK | Rust SDK | TypeScript SDK |
| --- | --- | --- | --- | --- | --- | --- |
| Життєвий цикл workflow | **Підтримується:** команди оператора для запуску, списку, перегляду, очікування, скасування, припинення й архівування. [Команди](./cli-reference.md#workflow-commands) | **Частково:** запуск (типізований або за назвою), вибір run за ID workflow, опис, очікування результатів, скасування й припинення через `client` і `Handle`. Виводить списки workflow і run за допомогою посторінкових ітераторів. Не архівує run. [Клієнт](./go.md#client) | **Підтримується:** запуск, опис, список, очікування результатів, скасування, припинення й архівування через `Client` і `WorkflowHandle`. [Докази життєвого циклу](./php.md#lifecycle-updates-schedules-and-visibility) | **Підтримується:** запуск, список/опис, очікування результатів, скасування, припинення й архівування через async-клієнт. [Операції workflow](./python.md#workflow-operations) | **Частково:** запуск, опис, очікування результатів, скасування й припинення через `Client` і `WorkflowHandle`. Не архівує run. [Термінальні операції](./rust.md#cancel-terminate-and-handle-terminal-outcomes) | **Частково:** старт, вибір run за ID workflow, опис, очікування результатів, скасування, запит на скасування, припинення й читання історії через `Client` і `WorkflowHandle`, а також виводить списки workflow. Не архівує run. [Клієнт](./typescript.md#client) |
| Signal | **Підтримується:** надсилання за ID workflow або обраним run. [Команди](./cli-reference.md#workflow-commands) | **Підтримується:** типізоване надсилання клієнтом, ключі запитів зі збереженими підготовленими повторними спробами, signal-with-start, очікування й обробники signal у workflow, а також signal іншим workflow з коду workflow. [Signal](./go.md#signals) | **Підтримується:** методи надсилання клієнта й handle, signal-with-start, історія signal worker, а також signal іншим workflow із коду workflow. [PHP API](./php.md#lifecycle-updates-schedules-and-visibility) | **Підтримується:** надсилання async-клієнтом, signal-with-start, обробники signal у workflow, а також signal іншим workflow із коду workflow. [Повідомлення](./python.md#signals-queries-and-updates) | **Підтримується:** надсилання клієнтом і handle, signal-with-start, обробка signal worker, а також signal іншим workflow із коду workflow. [Rust API](https://rust.durable-workflow.com/) | **Підтримується:** надсилання через handle з ключами запитів, signal-with-start, очікування й обробники signal у workflow, а також signal іншим workflow з коду workflow. [Signal](./typescript.md#signals) |
| Query | **Підтримується:** виконання іменованого query лише для читання зі структурованим виводом. [Команди](./cli-reference.md#workflow-commands) | **Підтримується:** типізовані query клієнта та обробники query worker через replay на Native Server 3.30.0 або новішому. [Query](./go.md#queries) | **Підтримується:** query клієнта й handle та зареєстровані обробники query worker. [PHP API](./php.md#lifecycle-updates-schedules-and-visibility) | **Підтримується:** query async-клієнта та обробники query worker через replay. [Повідомлення](./python.md#signals-queries-and-updates) | **Підтримується:** query клієнта та обробники query worker через replay, коли виявлення runtime оголошує підтримку завдань query. [Rust API](https://rust.durable-workflow.com/) | **Підтримується:** query через handle і обробники query worker з replay. [Query](./typescript.md#queries) |
| Update | **Підтримується:** подання й очікування прийнятого або завершеного результату. [Команди](./cli-reference.md#workflow-commands) | **Підтримується:** `client.StartUpdate`, підготовлені update, `worker.RegisterUpdate` і валідатори лише для читання через `worker.RegisterUpdateValidator`. [Update](./go.md#updates) | **Підтримується:** `updateWorkflow`, `registerUpdate` і, з 3.32.0, валідатори через `#[UpdateValidator]` або `Worker::registerUpdateValidator()`. [Валідатори update](./php.md#update-validators) | **Підтримується:** клієнти, обробники workflow та синхронні оголошені валідатори, коли виявлення оголошує контракт перевірки перед прийняттям. Worker із валідаторами відхиляють непідтримувані runtime. [Повідомлення](./python.md#signals-queries-and-updates) | **Підтримується:** клієнт, handle, payload Avro, зареєстровані обробники update worker і, з 4.25.0, валідатори через `Worker::register_update_validator`. [Update](./rust.md#workflow-updates) | **Підтримується:** update через handle з ключами запитів, обробники update worker, що завершуються без очікування стійких викликів, і оголошені валідатори, якщо виявлення оголошує синхронну валідацію update. [Update](./typescript.md#updates) |
| Розклади | **Підтримується:** повний життєвий цикл розкладу, backfill та історія аудиту. [Команди](./cli-reference.md#schedule-commands) | **Підтримується:** повний життєвий цикл розкладів, backfill та журнал аудиту через `Client` і `ScheduleHandle` з версії 1.10.0. [Розклади](./go.md#schedules) | **Підтримується:** повний життєвий цикл розкладу та список через `Client`. [PHP API](./php.md#lifecycle-updates-schedules-and-visibility) | **Підтримується:** повний async-життєвий цикл розкладу та посторінкова історія аудиту. [Розклади](./python.md#schedules) | **Підтримується:** повний життєвий цикл розкладу, backfill та історія аудиту через `Client::create_schedule` і `ScheduleHandle` з 6.8.0. [Rust SDK](./rust.md) | **Частково:** створення, список, опис, оновлення, пауза, відновлення, запуск, backfill і видалення через `Client` і `ScheduleHandle`; не читає історію аудиту розкладів. [Клієнт](./typescript.md#client) |
| Видимість | **Підтримується:** пошук workflow/run, worker, черги завдань, історія та JSON діагностики. [Команди](./cli-reference.md#workflow-commands) | **Частково:** клієнт Go виводить списки workflow і run окремого workflow за допомогою посторінкових ітераторів та описує вибраний run. З 1.21.0 він також читає історію run і виявлення Server та адмініструє простори імен. Він не читає worker чи черги завдань; для цього використовуйте CLI або інший SDK. [Список workflow](./go.md#list-workflows), [історія run](./go.md#run-history), [простори імен](./go.md#namespaces) | **Підтримується:** відфільтровані списки workflow та ліниві ітератори списків й історії точного запуску, простори імен, Worker і черги завдань. [Пагінація](./php.md#workflow-list-and-history-pages) | **Підтримується:** клієнтські інтерфейси workflow, розкладів, просторів імен, worker, черг, історії та пошукових атрибутів, зокрема ліниві ітератори списку workflow та історії явно вибраного run. [Посторінковий обхід](./python.md#workflow-list-and-history-pages) | **Частково:** відфільтровані списки workflow, ліниві ітератори списків й історії точного запуску та, з 6.9.0, адміністрування просторів імен. Не читає worker чи черги завдань. [Простори імен](./rust.md#namespaces), [Rust API](https://rust.durable-workflow.com/durable_workflow/struct.Client.html#method.iter_workflow_history) | **Частково:** виводить списки workflow за запитом видимості, описує run і читає його історію, читає сеанси worker і, з 0.4.0, адмініструє простори імен, але не читає worker чи черги завдань. [Список workflow](./typescript.md#list-workflows) |
| Виконання worker | **Навмисно відрізняється:** низькорівневі команди протоколу worker підтримують діагностику й перевірку відповідності. `dw` не є runtime worker застосунку. [Команди worker](./cli-reference.md#worker-protocol-commands) | **Підтримується:** детерміновані обробники workflow, activity, локальних activity, query, update та перевірки update через `worker`. [Worker Go](./go.md#worker) | **Підтримується:** віддалені обробники workflow, activity, локальних activity, query, update та перевірки update через `durable-workflow/sdk`. [Worker PHP](./php.md#run-a-remote-php-worker) | **Підтримується:** детерміновані обробники workflow, activity, локальних activity, query, update та перевірки update. [Worker Python](./python.md#worker) | **Підтримується:** власні обробники workflow, activity, локальних activity, query, update та перевірки update. [API worker Rust](https://rust.durable-workflow.com/) | **Підтримується:** обробники workflow з replay, activity, локальних activity, query, update і валідації update на Node.js, Bun або Deno. [Worker TypeScript](./typescript.md#worker) |

**Підтримується** означає, що названий інтерфейс поточного випуску має
можливість. **Частково** означає, що інтерфейс надає частину можливості
й називає, чого бракує. **Навмисно відрізняється** позначає навмисну межу ролі.
**Не підтримується** є явною поточною прогалиною без прихованої обіцянки.
Виявлення протоколу runtime залишається джерелом істини, коли можливість
залежить від узгодженого протоколу worker.

## Докази за інтерфейсами продукту {#evidence-by-product-surface}

### CLI {#cli}

[Огляд CLI](./cli.mdx) визначає встановлення, профілі, структурований
вивід і поведінку кодів завершення.
[Довідник команд](./cli-reference.md) містить повний інтерфейс оператора:
життєвий цикл, повідомлення, розклади, видимість і низькорівневі команди
протоколу worker, які не є циклом worker SDK.

### Go SDK {#go-sdk}

Пакет `client` Go SDK запускає типізовані або іменовані workflow, вибирає run
за ID workflow, виводить списки workflow і run окремого workflow, описує
run, очікує його результат і надсилає signal, signal-with-start, query,
update, скасування й припинення. Підготовлені signal і update можна
зберегти й повторити з іншого процесу. Пакет `worker` виконує обробники
workflow, activity, query, update та перевірки update. Клієнт керує
розкладами і, з 1.21.0, читає історію run і виявлення Server та адмініструє
простори імен. Дивіться [посібник Go SDK](./go.md) і
[довідник Go API](https://pkg.go.dev/go.durable-workflow.com/sdk).

### PHP SDK {#php-sdk}

Зафіксований PHP SDK має API клієнта та віддаленого worker, незалежні
від фреймворку. Його поточний публічний інтерфейс містить життєвий цикл
workflow й handle результатів, signal, query, update, розклади,
фільтрування/історію workflow, видимість просторів імен, worker і черг
завдань, а також зареєстровані обробники workflow, activity, query,
update та перевірки update.
Дивіться [посібник PHP SDK](./php.md) і згенерований
[довідник PHP API](https://php.durable-workflow.com/api/).

### Python SDK {#python-sdk}

Python SDK поєднує async-клієнт площини керування з детермінованими worker
workflow та activity. Його посібник описує
[операції клієнта](./python.md#client-api-reference),
[обробники повідомлень](./python.md#signals-queries-and-updates),
[виконання worker](./python.md#worker) і
[керування розкладами](./python.md#schedules). Згенерований
[довідник Python API](https://python.durable-workflow.com/) містить точні
сигнатури й типи результатів.

### Rust SDK {#rust-sdk}

Опублікований Rust SDK надає операції площини керування й життєвого циклу вибраних запусків, сигнали, запити з відтворенням, оновлення та нативні Worker для workflow і activity. `Client::iter_workflows` і `Client::iter_workflow_history` ліниво читають списки та історію точного запуску. API оновлень містять `Client::update_workflow`, `WorkflowHandle::update`, `Worker::register_update` та їхні варіанти зі значеннями Avro; `Worker::register_update_validator` оголошує валідатори. Починаючи з 6.8.0, `Client::create_schedule` і `ScheduleHandle` керують розкладами. Починаючи з 6.9.0, `Client::create_namespace` і пов’язані з ним методи адмініструють простори імен. Дивіться [посібник Rust SDK](./rust.md) і згенерований [довідник Rust API](https://rust.durable-workflow.com/).

### TypeScript SDK {#typescript-sdk}

`Client` TypeScript SDK запускає workflow, виводить їх списки, надсилає їм
signal зі signal-with-start або без нього, додає повідомлення до їхніх потоків
повідомлень, виконує query та update, описує run, читає його результат та
історію, скасовує або запитує скасування, припиняє run, виконує redrive і
repair run і керує розкладами та просторами імен. Його `Worker` виконує workflow як
`async`-функції, що відтворюються з історії, з activity, локальними activity,
сеансами worker, query, update і валідаторами update. Клієнт також працює в
Cloudflare Workers і в браузерах. Історія аудиту розкладів до нього не
входить. Дивіться [посібник TypeScript SDK](./typescript.md) і
згенерований [довідник TypeScript API](https://typescript.durable-workflow.com/).

## Докази спільного контракту {#shared-contract-evidence}

Усі шість продуктів працюють з однаковою версійованою площиною керування
HTTP+JSON та публічним конвертом payload. Докази поділено за тим, що вони
підтверджують:

- [Індекс можливостей](/docs/capabilities/) фіксує точні мінімальні
  версії артефактів і поточний набір підтримки.
- [Набір перевірок відповідності платформи](/docs/platform-conformance/)
  фіксує сценарії runtime між клієнтами та worker.
- Репозиторії CLI й Python зберігають спільні фікстури запитів операцій,
  для яких семантичні тіла запитів зараз порівнюються байт у байт.
- Публічні довідники API Go, PHP, Rust та TypeScript і тести випусків підтверджують
  додаткові підтримувані методи, перелічені вище.

Наявність спільної фікстури у двох репозиторіях не означає відсутності
операції в інших SDK. Так само спільний endpoint не означає, що кожен
продукт має однакову роль оператора чи worker.

## Додавання або розширення клієнтського інтерфейсу {#adding-or-extending-a-client-surface}

Під час додавання нової операції CLI або SDK:

1. Зберігайте шляхи, методи, семантичні поля, конверти payload і результати
   помилок незалежними від мови.
2. Додавайте докази запитів і runtime для кожного клієнта чи worker-учасника.
3. Документуйте навмисні відмінності синтаксису або межі ролей.
4. Явно позначайте непідтримувані продукти.
5. Вважайте мовну серіалізацію, шляхи файлів, назви класів або форми
   помилок дефектами публічного контракту.
