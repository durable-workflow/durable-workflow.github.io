---
sidebar_position: 2
title: Індекс можливостей
description: Канали сервісного режиму, мінімальні версії SDK, контракти протоколів та індекс можливостей Durable Workflow для Go, PHP, Python, Rust і TypeScript.
tags:
  - capabilities
  - compatibility
  - polyglot
keywords:
  - можливості Durable Workflow
  - SDK Go PHP Python Rust TypeScript
  - Go SDK v1
  - матриця можливостей рушія workflow
  - мінімальні версії можливостей
---

# Індекс можливостей {#capability-index}

Це індекс можливостей Durable Workflow.
Durable Workflow працює в сервісному режимі: стійким станом володіє самостійно
розгорнутий Server, а worker будь-якою підтримуваною мовою підключаються до
нього через HTTP.

## Підтримувані канали встановлення {#supported-installable-channels}

Точні ідентифікатори артефактів визначають реєстри пакетів і метадані
випусків, а не цей огляд можливостей.

| Інтерфейс | Підтримуваний канал | Роль в індексі |
| --- | --- | --- |
| Server | Стабільний (3.x) | Самостійно розгорнутий нативний runtime для протоколів площини керування й worker v2. |
| CLI | Стабільний (2.x) | Машиночитаний клієнт для операторів і діагностики. |
| Go SDK | Стабільний (v1) | Клієнт `go.durable-workflow.com/sdk` і worker workflow/activity сервісного режиму для самостійно розгорнутого нативного Server. Потрібен Go 1.26 або 1.27. |
| PHP SDK | Стабільний (3.x) | Клієнт і worker сервісного режиму, незалежні від фреймворку, з мостами для Laravel і Symfony. |
| Python SDK | Стабільний (2.x) | Клієнт і worker сервісного режиму. |
| Rust SDK | Стабільний (6.x) | Клієнт і worker сервісного режиму. |
| TypeScript SDK | Стабільний (0.4) | Клієнт `@durable-workflow/sdk` і worker для workflow та activity сервісного режиму. Потребує Node.js 22.18 або новішого, Bun чи Deno; клієнт також працює в Cloudflare Workers і в браузерах. |
| Waterline | Вбудований у Server | Операторський UI, вбудований у Server починаючи з 3.52.1, типово вимкнений. Сервісний образ `durableworkflow/waterline` визнано застарілим, виправлення безпеки він отримує до 2027-06-30; див. [посібник із переходу](/docs/waterline-migration/). |

Go, PHP, Python, Rust і TypeScript — п’ять стабільних мов офіційних SDK
сервісного режиму.
Вони використовують стабільні рядкові назви типів, одну модель стійких команд
та історії, версію площини керування `2`, основну версію протоколу worker `1`
і публічний конверт payload. Rust — повноцінний SDK workflow: він виконує
детермінований код workflow, activity та служби worker, а не лише
низькорівневі виклики протоколу. Python поєднує написання workflow
з клієнтськими операціями просторів імен, розкладів, worker, черг, історії,
відновлення та іншими операційними інтерфейсами.

Go SDK має власну лінійку версій, що починається з `v1.0.0`. Він використовує
ті самі протоколи та формат payload, тож worker Go обмінюється вхідними даними
й результатами з worker PHP, Python і Rust. Кожен рядок нижче вказує підтримку
Go SDK та її обмеження, а [посібник Go SDK](/docs/polyglot/go/) документує його API.

TypeScript SDK також має власну лінійку версій. Його workflow — це
`async`-функції, що відтворюються з історії, його worker реєструються з
протоколом worker `1.20`, і він обмінюється вхідними даними й результатами з
worker Go, PHP, Python і Rust. Кожен рядок нижче вказує його підтримку та
обмеження, а [посібник TypeScript SDK](/docs/polyglot/typescript/) документує його API.

Наведені нижче
докази можливостей застосовуються лише там, де обраний runtime оголошує
потрібний контракт.

PHP SDK 2.3.2, Python SDK 2.5.7 та Rust SDK 3.5.0 за замовчуванням
використовують протокол worker `1.20`. Стандартні worker потребують Server,
який оголошує `1.20` або новішу версію в межах основної версії `1`. Кожен SDK також
підтримує явний вибір `1.19` для старішого сумісного Server. Кооперативне
скасування потребує `1.20` та явного ввімкнення відповідної можливості.
Сумісність визначають виявлення середовища виконання та опубліковані метадані обраного SDK.
Дивіться [сумісність версій](/docs/compatibility/) та
[протокол worker](/docs/polyglot/worker-protocol/).

## Наявні вбудовані розгортання та розгортання v1 {#existing-embedded-or-v1-deployments}

Вбудована бібліотека Laravel (`durable-workflow/workflow`) і Workflow v1 не є
каналами сервісного режиму, і цей індекс їх не охоплює. Бібліотеку заморожено:
вона отримує виправлення безпеки, але не нові функції, і для наявних
користувачів нічого не видаляється. Щоб перенести наявний застосунок
у сервісний режим, скористайтеся посібником
[Перенесення застосунку Laravel у сервісний режим](/docs/laravel-adoption/).
[Runbook переходу з вбудованого режиму на Server](/docs/polyglot/embedded-to-server/)
описує кроки на боці Server, зокрема імпорт придатних вбудованих run.

## Можливості й мінімальні версії SDK {#capability-and-sdk-floors}

Кожен рядок описує сервісний режим: runtime володіє самостійно розгорнутий
Server, а код workflow та activity виконують worker офіційних SDK.
Стовпець SDK навмисно фіксує відмінності. Порожнє або обмежене покриття SDK
не означає паритету.

| Можливість | Поточний контракт і мінімальна офіційна підтримка | Докази |
| --- | --- | --- |
| Workflow | Віддалені worker Go, PHP, Python, Rust і TypeScript виконують детерміновані workflow. Код workflow у Go, PHP, Python і Rust читає ідентифікатор свого workflow та ідентифікатор run, безпечний для replay годинник і журнал з урахуванням replay. Код workflow у TypeScript читає ідентифікатор свого workflow та ідентифікатор run і має журнал з урахуванням replay, але не має безпечного для replay годинника. | [Go SDK](/docs/polyglot/go/#workflows), [PHP SDK](/docs/polyglot/php/), [Python SDK](/docs/polyglot/python/), [Rust SDK](/docs/polyglot/rust/), [TypeScript SDK](/docs/polyglot/typescript/#identity-and-logging) |
| Activity та служби | Усі п’ять SDK сервісного режиму підтримують написання activity. Workflow та activity Go, Rust і TypeScript виконуються в офіційних службах worker. Python і PHP також мають офіційні клієнти керування/служб. | [Параметри activity у різних SDK](/docs/polyglot/activity-options/), [Activity у Go SDK](/docs/polyglot/go/#activities), [PHP SDK](/docs/polyglot/php/), [Activity у TypeScript SDK](/docs/polyglot/typescript/#activities), [Зовнішнє виконання](/docs/polyglot/external-execution/) |
| Сервісні виклики між namespace | Go SDK 1.15.0 і новіших версій, PHP SDK, Python SDK і Rust SDK 4.0.0 і новіших версій підтримують стійкі зареєстровані сервісні операції з очікуванням завершення або лише прийняття та записаними результатами. У сервісному PHP цільовий namespace наразі задається параметром масиву `namespace`. TypeScript SDK не підтримує написання сервісних викликів. | [Спільний каталог і підтримка SDK](/docs/polyglot/service-operations/), [Сервісні операції в Go SDK](/docs/polyglot/go/#service-operations), [Сервісні операції в Rust SDK](/docs/polyglot/rust/#service-operations) |
| Signal | Стійка асинхронна зміна доступна для workflow Go, PHP, Python, Rust і TypeScript за поточних мінімальних версій. Клієнти Go надсилають signal із ключами запитів і підготовленими повторними спробами та виконують signal-with-start. Workflow Go очікують signal і надсилають signal іншим workflow. Клієнти TypeScript надсилають signal із ключами запитів і виконують signal-with-start; workflow TypeScript очікують і обробляють signal та надсилають signal іншим workflow. Клієнти PHP, Python і Rust теж виконують signal-with-start, а їхні workflow теж надсилають signal іншим workflow. | [Signal](/docs/features/signals/), [Signal у Go SDK](/docs/polyglot/go/#signals), [Signal у TypeScript SDK](/docs/polyglot/typescript/#signals), [Signal workflow](/docs/polyglot/workflow-signals/), [Python SDK](/docs/polyglot/python/), [Rust SDK](/docs/polyglot/rust/) |
| Потоки повідомлень | Самостійно розгорнутий Server зберігає впорядковані вхідні потоки повідомлень без дублікатів для кожного екземпляра workflow з курсором, яким володіє Server і який continue-as-new переносить до наступного запуску. Workflow Go (`workflow.ReceiveMessages()`), PHP (`WorkflowContext::messageStream()`), Python (`ctx.message_stream()`), Rust (`ctx.message_stream()`) і TypeScript (`ctx.messageStream()`) отримують повідомлення пакетами, а їхні клієнти додають їх. | [Потоки повідомлень](/docs/features/message-streams/), [Go SDK](/docs/polyglot/go/#message-streams), [TypeScript SDK](/docs/polyglot/typescript/#message-streams) |
| Query | Підтримуються query лише для читання через replay. Go, PHP, Python, Rust і TypeScript мають обробники/клієнти query. Завдання query Rust через replay потребують протоколу worker `1.8` або новішого, а query Go потребують Native Server 3.30.0 або новішого. | [Query](/docs/features/queries/), [Query у Go SDK](/docs/polyglot/go/#queries), [Query у TypeScript SDK](/docs/polyglot/typescript/#queries), [PHP SDK](/docs/polyglot/php/), [Python SDK](/docs/polyglot/python/), [Rust SDK](/docs/polyglot/rust/) |
| Update | Go, PHP, Python, Rust і TypeScript мають клієнтські інтерфейси update та обробники worker. Go `worker.RegisterUpdateValidator`, оголошені валідатори Python і TypeScript `updateValidators` синхронно перевіряють update перед прийняттям, якщо виявлення Server оголошує саме цей контракт: прийняття йде після схвалення, а відхилення, втрата worker, тайм-аут і відсічене завершення явно завершуються помилкою. PHP SDK 3.32.0 і новіші (`#[UpdateValidator]`) та Rust SDK 4.25.0 і новіші (`Worker::register_update_validator`) також підтримують написання валідаторів. Обробники update у TypeScript мають завершуватися, не очікуючи стійкого виклику. | [Update](/docs/features/updates/), [Update у Go SDK](/docs/polyglot/go/#updates), [Update у TypeScript SDK](/docs/polyglot/typescript/#updates), [Python SDK](/docs/polyglot/python/), [Rust SDK](/docs/polyglot/rust/#workflow-updates) |
| Timer | Стійкі timer сервісного runtime відтворюються через replay у Go, PHP, Python, Rust і TypeScript. Timer Go і TypeScript приймають цілі секунди. Усі п’ять SDK відкривають стійкі очікування умов із необов’язковим тайм-аутом. | [Timer](/docs/features/timers/), [Очікування умов](/docs/features/condition-waits/), [Workflow у Go SDK](/docs/polyglot/go/#workflows), [Тривалості в PHP SDK](/docs/polyglot/php/#durations), [Rust SDK](/docs/polyglot/rust/), [Timer у TypeScript SDK](/docs/polyglot/typescript/#timers) |
| Повторні спроби | Стійка політика повторних спроб activity записується разом із командою. Go, PHP, Python, Rust і TypeScript мають параметри повторних спроб activity за поточних мінімальних версій. | [Параметри activity у різних SDK](/docs/polyglot/activity-options/), [Activity у Go SDK](/docs/polyglot/go/#activities), [Python SDK](/docs/polyglot/python/), [Rust SDK](/docs/polyglot/rust/) |
| Тайм-аути | Сервісні runtime у самостійно розгорнутому Server застосовують сімейства тайм-аутів activity та workflow. Усі п’ять SDK задають тайм-аути activity, і всі п’ять також задають тайм-аути виконання workflow і run під час старту; дія розкладу Go теж може їх задати. Worker Go, PHP, Python, Rust і TypeScript підтримують очищення за тайм-аутом, яке запускає дедлайн. SDK Go (від 1.20.0), PHP (від 3.63.0), Python (від 2.56.0), Rust (від 6.8.0) і TypeScript (від 0.3.0) задають `timeout_cleanup_seconds` під час старту та старту дочірнього workflow. | [Тайм-аути](/docs/features/timeouts/), [Параметри activity у різних SDK](/docs/polyglot/activity-options/), [Activity у Go SDK](/docs/polyglot/go/#activities), [Rust SDK](/docs/polyglot/rust/), [Очищення за тайм-аутом і бюджет історії в PHP SDK](/docs/polyglot/php/#timeout-cleanup-and-history-budget) |
| Continue-as-new | Go, PHP, Python, Rust і TypeScript продовжують run як новий зі свіжою історією. Усі п’ять можуть змінити тип workflow і task queue, і всі п’ять можуть перенести ланцюжок на просунуту збірку. Усі п’ять надають коду workflow бюджет історії Server; Go SDK 1.20.0, PHP SDK 3.63.0, Python SDK 2.56.0 і TypeScript SDK 0.3.0 записують зчитане значення, тож воно безпечне для replay. | [Continue as new](/docs/features/continue-as-new/), [Поетапне розгортання build ID worker](/docs/polyglot/worker-build-id-rollout/#move-a-chain-at-its-next-continuation), [Очищення за тайм-аутом і бюджет історії в PHP SDK](/docs/polyglot/php/#timeout-cleanup-and-history-budget) |
| Дочірні workflow | Go, PHP, Python, Rust і TypeScript запускають стійкі дочірні workflow та очікують їх. Ідентичність типу між мовами є стабільним рядком, а payload дочірнього workflow використовує спільний конверт. Усі п’ять задають ідентифікатор дочірнього workflow, task queue, тайм-аути виконання й run, політики скасування та закриття батьківського workflow, а також політику повторних спроб дочірнього workflow. | [Дочірні workflow](/docs/features/child-workflows/#child-options), [Параметри дочірніх workflow у Go SDK](/docs/polyglot/go/#child-options), [Дочірні workflow у TypeScript SDK](/docs/polyglot/typescript/#child-workflows), [Python SDK](/docs/polyglot/python/), [Rust SDK](/docs/polyglot/rust/) |
| Детермінована паралельна композиція | PHP `all()`/`parallel()`, вкладений list-yield Python і Rust `WorkflowContext::parallel()`/`join()` планують activity, дочірні workflow, timer, змішані та вкладені групи через звичайні команди. Усі три публікують спільні метадані ідентичності/шляху групи й відновлюють результати у вкладеному порядку входу. Go 1.11.0 `workflow.Parallel` і `workflow.All` групують activity, дочірні workflow і timer, змішані та вкладені, й повертають результати в порядку входу. Очікування умов групуються лише одне з одним. Групи activity або timer приймають updates і доставку скасування; групи з дочірнім workflow приймають лише updates; групи очікувань умов не приймають ні того, ні іншого. TypeScript `ctx.all()` і `ctx.allSettled()` групують activity, дочірні workflow, timer і очікування умов у порядку учасників; кожен учасник робить рівно один стійкий виклик, а SDK відхиляє `Promise.all()` над стійкими викликами. Worker-и PHP, Python і Rust, які явно вмикають `parallel_group_policies`, а також worker-и Go і TypeScript використовують політики невдач `cancel_remaining` і `settle`; Go приймає їх через `workflow.ParallelWithOptions`, `workflow.ParallelSettled`, `workflow.AllWithOptions` і `workflow.AllSettled`. | [Go SDK](/docs/polyglot/go/#parallel-groups), [TypeScript SDK](/docs/polyglot/typescript/#parallel-groups), [Python SDK](/docs/polyglot/python/#fan-out), [Rust SDK](/docs/polyglot/rust/#deterministic-parallel-groups) |
| <span id="durable-first-completion-selection-capability">Стійкий вибір першого завершення</span> | Native Server допускає вибори з двох учасників із пар, які він перелічує в `selection_member_pairs`, і зберігає одного переможця; учасник, що програв, продовжує роботу й зберігає дескриптор очікування/скасування. Go `workflow.Select` змагає будь-яку перелічену пару: activity і timer (Native Server 3.49.0 або новіший), дочірній workflow і signal або два signals (Go 1.11.0), дочірній workflow або групу дочірніх workflow з умовою (condition), або групу дочірніх workflow із signal (Go 1.12.0), а також дочірній workflow або групу дочірніх workflow із timer, або timer з умовою (Go 1.17.0, Native Server 3.67.0 або новіший). `CancelLosers` скасовує activity або timer, що програли, і лише вибір activity і timer приймає доставку скасування. Rust `select()`/`select_keyed()` може побудувати кожну перелічену пару; PHP і Python `select()` будують пари без учасника-очікування signal. PHP, Python і Rust залишають перевірку пари Server, який відхиляє інші форми. TypeScript `ctx.race()` і `ctx.any()` вибирають між двома учасниками з одним викликом із перелічених пар, а `cancelLosers()` скасовує activity або timer, що програли. | [Go SDK](/docs/polyglot/go/#selection), [TypeScript SDK](/docs/polyglot/typescript/#parallel-groups), [PHP SDK](/docs/polyglot/php/#first-completion-selection), [Python SDK](/docs/polyglot/python/#first-completion-selection), [Rust SDK](/docs/polyglot/rust/#durable-first-completion-selection) |
| Компенсація saga | Go `workflow.Saga`, PHP `WorkflowContext::saga()`, Python `WorkflowContext.saga()`, Rust `WorkflowContext::saga()` і TypeScript `ctx.saga()` реєструють стійкі компенсації після успіху прямої дії та виконують їх по одній у зворотному порядку. Усі п’ять зупиняються після першої помилки компенсації та зберігають початкову помилку разом із помилками компенсації; Go також має політику продовження після помилки за явним увімкненням. Жоден помічник не виконує компенсації паралельно. | [Saga](/docs/features/sagas/), [Go SDK](/docs/polyglot/go/#saga-compensation), [Python SDK](/docs/polyglot/python/#saga-compensation), [Rust SDK](/docs/polyglot/rust/#saga-compensation), [TypeScript SDK](/docs/polyglot/typescript/#sagas) |
| Скасування | Сервісні Go, PHP, Python, Rust і TypeScript підтримують запити кооперативного скасування з однією кореневою ідентичністю, незмінним дедлайном і обмеженим часом очищення на явно увімкнених worker. Негайне термінальне скасування залишається доступним із безпечним вибором run і типізованими результатами в клієнтах Go, PHP, Python, Rust і TypeScript та в CLI. Worker Go потребують Native Server 3.42.0 або новішого, а групи очікувань умов у Go не отримують скасування. Worker TypeScript оголошують кооперативне скасування без увімкнення, а його області скасування потребують можливості Server `cancellation_scopes`. | [Скасування в сервісному режимі](/docs/polyglot/cancellation/), [Go SDK](/docs/polyglot/go/#cancellation), [TypeScript SDK](/docs/polyglot/typescript/#cancellation), [Rust SDK](/docs/polyglot/rust/) |
| Припинення | Припинення негайно закриває run з окремим термінальним результатом. Воно доступне через runtime самостійно розгорнутого Server, CLI та інтерфейси керування Go, PHP, Python, Rust і TypeScript. | [Server API](/docs/polyglot/server-api-reference/), [Довідник CLI](/docs/polyglot/cli-reference/), [Go SDK](/docs/polyglot/go/#cancellation) |
| Side effect | Go, PHP, Python, Rust і TypeScript записують недетерміноване значення в історію та повертають записане значення під час replay. Callback може виконатися знову, якщо його workflow task завершиться невдачею до того, як Server запише значення. Go також записує випадкові цілі числа та UUID, а Rust — UUID. | [Side effects](/docs/features/side-effects/), [Workflow у Go SDK](/docs/polyglot/go/#workflows), [TypeScript SDK](/docs/polyglot/typescript/#versioning), [Python SDK](/docs/polyglot/python/), [Rust SDK](/docs/polyglot/rust/) |
| Workflow Streams | Go (від 1.11.0), PHP, Python і Rust мають типізовані операції списку, опису, підписки/відновлення зі зміщення, додавання, закриття й помилки для вихідних потоків окремого run, якими володіє Server. Усі чотири підтримують безпечні для replay emits зі стійкої ідентичності команди; emits Go потребують Native Server 3.62.0 або новішого. Python розв’язує зовнішні payload через налаштований драйвер сховища. Go, PHP і Rust зберігають непрозорі посилання. TypeScript SDK не надає Workflow Streams. | [Workflow Streams](/docs/polyglot/workflow-streams/), [точна матриця SDK](/workflow-stream-capabilities.json), [сценарії runtime](/platform-conformance/workflow-stream-runtime-scenarios.json) |
| Маркери версій | Go, PHP, Python, Rust і TypeScript мають стійкі маркери версій для сумісної еволюції коду. Go використовує `workflow.Patched`, `workflow.GetVersion` і `workflow.DeprecatePatch`. PHP, Python і Rust мають `patched`, `getVersion` і `deprecatePatch`. TypeScript використовує `ctx.patched()`, `ctx.getVersion()` і `ctx.deprecatePatch()`. Worker Go, PHP, Python, Rust і TypeScript (від 0.4.0) оголошують поетапні патчі. Клієнти Go, PHP, Python (від 2.56.0) і Rust (від 6.8.0), CLI та Server API читають використання версій. | [Керування версіями](/docs/features/versioning/), [Поетапні патчі](/docs/polyglot/staged-patches/), [Поетапне розгортання build ID worker](/docs/polyglot/worker-build-id-rollout/), [Workflow у Go SDK](/docs/polyglot/go/#workflows), [TypeScript SDK](/docs/polyglot/typescript/#versioning), [Python SDK](/docs/polyglot/python/), [Rust SDK](/docs/polyglot/rust/) |
| Детермінований replay | Worker workflow Go, PHP, Python, Rust і TypeScript відновлюють рішення зі стійкої історії та повідомляють типізовану недетермінованість замість повторного виконання зовнішньої роботи. Усі п’ять також офлайн відтворюють експортовані історії: Go — за допомогою `worker.ReplayExport`, PHP і Python — за допомогою свого `Replayer`, Rust — за допомогою `WorkflowEnvironment::replay()`, а TypeScript — за допомогою `replay()` з `@durable-workflow/sdk/testing`. | [Тестування](/docs/testing/#service-sdk-replay), [Протокол worker](/docs/polyglot/worker-protocol/), [Відповідність платформи](/docs/platform-conformance/), [Replay у Go SDK](/docs/polyglot/go/#replay), [Replay у TypeScript SDK](/docs/polyglot/typescript/#replay), [Rust SDK](/docs/polyglot/rust/#offline-testing-and-replay) |
| Тестування | Go виконує workflow у процесі з фіктивними activity та віртуальним годинником, а його модуль `workflowtest` запускає Server для розробки для кожного тесту. PHP надає тестову обв’язку worker і фіктивний клієнт, а Python і Rust — середовища виконання workflow у процесі. TypeScript надає офлайн replay, але не має засобу виконання в процесі. Будь-який SDK можна тестувати з `dw server:start-dev`. | [Тестування](/docs/testing/) |
| Розклади | Стійкими розкладами володіють runtime самостійно розгорнутого Server. Go (з 1.10.0), PHP, Python, Rust (з 6.8.0), TypeScript і CLI мають операції з розкладами. TypeScript не читає історію аудиту розкладів. Native Server 3.71.0 і новіші копіюють пошукові атрибути розкладу в запуски, які він стартує; ранніші релізи їх відхиляють. Код workflow Go, PHP, Python, Rust і TypeScript читає походження з розкладу. | [Розклади](/docs/features/schedules/), [Довідник CLI](/docs/polyglot/cli-reference/), [Go SDK](/docs/polyglot/go/#schedules), [Python SDK](/docs/polyglot/python/#schedules) |
| Простори імен | Сервісні runtime обмежені простором імен. Клієнти Go (з 1.21.0), PHP, Python, Rust (з 6.9.0) і TypeScript (з 0.4.0) та CLI виводять список просторів імен, описують, створюють, змінюють і видаляють їх. | [Простори імен, автентифікація та worker](/docs/polyglot/namespace-auth-workers/), [Server API](/docs/polyglot/server-api-reference/) |
| Пошукові атрибути | Runtime самостійно розгорнутого Server індексують типізовані пошукові атрибути. PHP і Python реєструють їх, задають під час старту та з коду workflow і фільтрують за ними списки workflow. Go задає їх під час старту та з коду workflow через `workflow.UpsertSearchAttributes` і фільтрує списки workflow за запитом видимості, але не реєструє їх. Rust задає їх під час старту та з коду workflow і фільтрує списки. TypeScript задає їх під час старту та з коду workflow через `ctx.upsertSearchAttributes()` і фільтрує списки workflow за запитом видимості. CLI та операторські API надають реєстрацію й фільтрацію. | [Search attributes](/docs/features/search-attributes/), [Мова запитів видимості](/docs/polyglot/visibility-query-language/), [Python SDK](/docs/polyglot/python/#search-attributes) |
| Memo | Runtime самостійно розгорнутого Server зберігають неіндексований memo для кожного запуску, який об’єднується через upsert і успадковується через continue-as-new і дочірніми workflow. Go, PHP, Python, Rust і TypeScript задають його під час старту та з коду workflow; Go також задає його для запусків, які стартує розклад, і читає його через `client.Description.Memo()`. | [Memo](/docs/features/memo/) |
| Сумісність worker | SDK реєструють runtime, версію SDK, build ID, підтримувані типи, версію протоколу й місткість. Server публікує прийняті версії та факти маршрутизації. Go SDK реєструє свій runtime, версію SDK, необов’язковий build ID, підтримувані типи, відбитки визначень workflow, версію протоколу та місткість слотів. TypeScript SDK реєструє runtime `typescript`, версію SDK, необов’язковий build ID, підтримувані типи з оголошеними signal, query та update, відбитки визначень workflow для workflow, визначених з revision, і версію протоколу. | [Сумісність](/docs/compatibility/), [Сумісність і маршрутизація worker](/docs/polyglot/worker-compatibility-routing/) |
| Локальні activity | Доступні в Go SDK 1.10.0 і Rust SDK 3.1.0 за явного увімкнення worker, а також на кожному worker PHP і Python. Go SDK 1.13.0 також виконує їх в областях скасування та паралельних групах. TypeScript SDK виконує їх без увімкнення, поза областями скасування й комбінаторами. | [Локальні activity](/docs/features/local-activities/), [Матриця підтримки сервісного режиму](/docs/polyglot/portable-worker-affinity/) |
| Сеанси worker | Доступні в Go SDK 1.14.0 і Rust SDK 3.2.0 за явного увімкнення worker, а також на кожному worker PHP і Python. Worker PHP SDK 3.63.0 оголошують можливості для вимог, які вони задовольняють, через `sessionCapabilities`; раніші worker PHP утримують лише сеанси без вимог. TypeScript SDK 0.4.0 надає їх за явного увімкнення worker. | [Сеанси worker](/docs/features/worker-sessions/), [Матриця підтримки сервісного режиму](/docs/polyglot/portable-worker-affinity/), [Python SDK](/docs/polyglot/python/#worker-sessions) |
| Sticky execution | Типово увімкнене на кожному worker PHP. Go (з 1.13.0), Python і Rust також надають необов’язкові кеші історії з обмеженим розміром, які worker вмикають явно. TypeScript (від 0.4.0) тримає активні run в обмеженому кеші процесу, типово увімкненому. Кожен worker має зберігати коректну поведінку холодного відтворення. | [Sticky execution](/docs/features/sticky-execution/), [Матриця підтримки сервісного режиму](/docs/polyglot/portable-worker-affinity/) |
| Зовнішнє сховище payload | Server зберігає закодовані значення, більші за поріг простору імен, у своїй локальній файловій системі, тримає непрозорі посилання в історії та віддає байти через автентифікований транспорт, прив’язаний до простору імен. Go, PHP, Python, Rust і TypeScript отримують і перевіряють посилання. PHP, Python і Rust завантажують автоматично, коли простір імен вмикає сховище; Go і TypeScript завантажують, коли клієнт або worker це явно вмикає. | [Зовнішнє сховище payload](/docs/features/external-payload-storage/), [Server API](/docs/polyglot/server-api-reference/#runtime-external-payload-transport) |
| Repair і redrive | Server виконує repair утраченого або заблокованого workflow task відкритого run і redrive невдалого run у наступника, який повторно використовує його завершені activity, side effect, маркери версій і timer, що спрацювали. Клієнти Go, PHP, Python, Rust і TypeScript виконують redrive і repair; worker TypeScript повідомляють відбиток визначення лише для workflow, визначеного з revision, тож redrive можливий лише для таких run. CLI робить і те, і інше. | [Помилки й відновлення](/docs/failures-and-recovery/#redrive), [TypeScript SDK](/docs/polyglot/typescript/#redrive-and-repair) |
| Сумісність кодеків | Go, PHP, Python, Rust і TypeScript використовують публічний конверт `codec` + `blob` і одну фіксовану рекурсивну схему Avro Value. Іменовані гілки зберігають відмінності цілих чисел і double, тексту й bytes, boolean і цілих чисел, списків і мап. Кодек Go написано вручну й перевірено на спільних еталонних векторах. Кодек TypeScript не має залежностей і проходить спільні фікстури відповідності payload. | [Протокол Avro Value](/docs/polyglot/avro-value-protocol/), [Протокол worker](/docs/polyglot/worker-protocol/), [Пакети Go SDK](/docs/polyglot/go/#packages), [Rust SDK](/docs/polyglot/rust/) |
| Діагностика | Server, CLI, клієнти SDK і Waterline показують історію run, стан завдань і worker та типізовані помилки. Клієнт Go виводить списки workflow і run окремого workflow, описує run, читає його результат і, з 1.21.0, його історію. Клієнт TypeScript виводить списки workflow, описує run і читає його результат та історію. | [Моніторинг](/docs/monitoring/), [Довідник CLI](/docs/polyglot/cli-reference/), [API оператора Waterline](/docs/waterline-operator-api/) |
| Інструменти агентів | Виявити -> Змінити -> Виконати -> Діагностувати -> Відновити доступно через публічні маніфести, схеми, HTTP-операції, JSON CLI, клієнти SDK, типізовану історію/діагностику та безпечні зміни. Клієнт Go охоплює виявлення й читання історії з 1.21.0, а також операції запуску, виведення списків, опису, повідомлень, скасування, припинення й відновлення. | [Контракт інструментів агентів](/docs/agent-tooling-contract/), [Операційний цикл агента](/docs/agent-operating-loop/) |

## Межа сумісності payload {#payload-interoperability-boundary}

Міжмовні виклики workflow та activity не передають серіалізовані об’єкти
PHP, pickle Python або типи реалізації Rust. Вони передають зареєстровані
рядкові назви типів і публічний конверт payload. З `avro` SDK PHP, Python
і Rust використовують офіційну реалізацію своєї мови, Go SDK використовує
власний кодек, перевірений на спільних еталонних векторах, TypeScript SDK
використовує власний кодек без залежностей, перевірений на спільних фікстурах
payload, і всі п’ять використовують ту саму фіксовану схему Value. Декодовані мапи, списки, рядки, bytes, цілі числа, double, boolean
та null зберігають свої примітивні типи. Мовний клас відновлюється лише
в SDK, якому він належить.

Цей контракт діє для входу й результату workflow, дочірніх workflow,
входу й результату activity, signal, query, update та зовнішнього виконання.
Перед допуском worker розгортання все одно має перевірити кодеки,
оголошені `GET /api/cluster/info`.

## Межа випуску й зрілості {#release-and-maturity-boundary}

Наведені тут контракти платформи є стабільним публічним інтерфейсом
продукту. Для стислого рішення про відповідність задачі скористайтеся
[оцінюванням для AI-агентів](/docs/ai-agent-workflow-engine/).
