---
sidebar_position: 2
title: Server
description: Розгортання й налаштування самостійного Durable Workflow Server.
tags:
  - server
  - control-plane
  - operations
  - polyglot
keywords:
  - Durable Workflow Server
  - самостійний Server
  - API площини керування
  - міжмовні workflow
---

# Server {#server}

Опублікований Durable Workflow Server є самостійним сервісом оркестрації
workflow. Server 3.x — це нативна реалізація (Rust), яка працює як один процес
і надає незалежні від мови HTTP+JSON площину керування та протокол worker.
Мова реалізації не є вимогою до мови застосунку. PHP Server 2.x, який виконував
вбудований рушій PHP за цією межею, заморожено на версії 2.11.8, і нових
випусків він не отримуватиме.

:::note Наявні встановлення PHP Server 2.x

Репозиторій Server більше не постачає й не документує шлях встановлення PHP 2.x; нові розгортання використовують нативний Server через [`docker-compose.published.yml`](%%artifact.serverComposeSourceUrl%%) або [чарт Helm](/docs/deployment#helm-chart-for-kubernetes).
Наявні встановлення PHP 2.x можуть перейти на нативний Server за допомогою `upgrade-takeover`, дотримуючись [runbook нативного перехоплення](%%artifact.serverTakeoverRunbookUrl%%).
Перехоплення кваліфіковано на опублікованому образі 3.0.4 (arm64) для баз, записаних PHP 2.11.8 на SQLite, MySQL 8.0 і PostgreSQL 17. MariaDB, amd64 і бази з інших випусків PHP (схеми 2.8.0–2.11.8) мають лише покриття CI зі збірками з вихідного коду. Перехоплення одностороннє, потребує попередньої резервної копії й вимагає, щоб PHP було зупинено. Воно відмовляє для баз і станів, які не може перейняти; [таблиці відмов](%%artifact.serverTakeoverRunbookUrl%%#refusals) runbook перелічують кожен випадок. Спершу відрепетируйте його на відновленій копії резервної копії. Після перехоплення відкату до PHP немає, і перехоплення планують оголосити застарілим у лінійці 3.1.x.
Конфігурація, позначена нижче як PHP 2.x, не стосується нативного Server.

:::

## Безпека виведеного з підтримки PHP Server {#retired-php-server-security}

:::warning Підтримку завершено, виправлення немає

PHP Server 2.11.8 виведено з підтримки, і він залишається невиправленим щодо листопадових рекомендацій Laravel. Його опублікований образ містить Laravel 13.34.0. Оновлення залежностей Composer у копії вихідного коду не виправляє цей установлений образ. Перевірені умови наведено в [повідомленні про безпеку від 13 листопада 2026 року](https://github.com/durable-workflow/server/blob/3f21b754418ffea5e786f2bd48481a35c92ab1a2/docs/security/retired-php-server-2026-11-13.md).

Laravel реєструє підписані маршрути `GET /storage/{path}` і `PUT /storage/{path}`. Поставлений застосунок не видає їхніх тимчасових підписаних URL і не викликає `Concurrency::run()`. Виявлена проблема залежності не доводить можливість експлуатації типового сценарію Server. Експозиція маршрутів сховища залежить від отримання або видачі дійсного тимчасового підписаного URL та умов розбору запиту з рекомендації. Власні маршрути й розширення перевіряйте окремо.

Припиніть зовнішній доступ до виведеного з підтримки PHP-сервісу та плануйте перехід на native. До виведення з експлуатації:

- Блокуйте на ingress усі запити `/storage/*`, зокрема GET і PUT, та перевірте правило на фактичній кінцевій точці. Ці маршрути окремі від автентифікованого транспорту `/api/external-payloads/v1`.
- Припиніть видавати й повторно використовувати тимчасові URL завантаження з локального диска та на нього. Перевірте розширення, які створюють підписані маршрути або викликають Laravel Concurrency.
- Збережіть придатну до відновлення резервну копію бази даних і зовнішнього сховища payload. Зупиніть усі ролі PHP під час міграції, що записує дані в базу.

Ці заходи зменшують виявлену експозицію маршрутів сховища; вони не встановлюють виправлень і не доводять безпечності власних розширень. Native використовує Rust runtime поза цією проблемою залежності Laravel. Дотримуйтеся [runbook takeover із попереднім резервуванням](%%artifact.serverTakeoverRunbookUrl%%) лише в точних межах версій, backend і стану та проведіть репетицію на відновленій копії. Запуск native не перетворює базу PHP, а найновіший випуск native не надає нової кваліфікації takeover. Подальші оновлення native зберігають [явні вимоги до схеми й відновлення](../deployment.md#native-schema-upgrade-3-10).

:::

## Це лише для команд PHP? {#is-this-only-for-php-teams}

Ні. [Go](./go.md), PHP, Python, Rust і [TypeScript](./typescript.md) мають офіційні SDK. Команда
застосунку лише на Go, Python, Rust чи TypeScript може розгорнути опублікований Server як інфраструктуру, писати
workflow й activity своїм SDK та спілкуватися публічним протоколом.
Її застосунок не вбудовує Laravel і не стає застосунком Laravel.

Оператори розгортають опублікований образ Server і його базу. Команди
застосунків запускають worker Go, PHP, Python, Rust чи TypeScript проти цього endpoint.
Server володіє станом оркестрації та публічною межею control-plane/worker.
Laravel-застосунки використовують міст Laravel із PHP SDK; більше ніде
встановлювати Laravel не потрібно.

Використовуйте самостійний Server, якщо потрібні:
- **Міжмовні workflow:** worker workflow й activity Go, PHP, Python, Rust і TypeScript зі спільним runtime
- **Оркестрація мікросервісів:** сервіси різними мовами
- **Централізований runtime workflow:** кілька застосунків на одному рушії
- **Середовища без Laravel:** Durable Workflow поза Laravel

Якщо зараз ви використовуєте вбудовану бібліотеку Laravel або Workflow v1,
виконайте кроки зі сторінки [Перенесення застосунку Laravel у сервісний режим](/docs/laravel-adoption/):
розгорніть Server поруч із наявним застосунком, підключіть worker і направляйте
лише нові запуски workflow до Server.

[Сумісність і маршрутизація worker](/docs/polyglot/worker-compatibility-routing)
допомагають розгортати групи збірок, виконувати drain старих груп і
зберігати прив'язку тривалих виконань до сумісних виконавців під час відкату.

[Топологія ролей Server](/docs/polyglot/server-role-topology) визначає
словник ролей, класи процесів, повноваження, області відмов і шлях міграції,
які PHP Server 2.x публікує з `GET /api/cluster/info`. Нативний Server 3.x
працює як один процес і не публікує маніфест топології.

## Швидкий початок {#quick-start}

:::info Керована альтернатива

Ціни в USD за середовище виконання. Dev не має SLA доступності. Плани HA заплановані, але ще недоступні для надання.

:::

### Опублікований образ і SQLite {#published-image--sqlite}

Найшвидший спосіб запуску без вихідного коду: опублікований образ Docker.
Нативний образ типово використовує SQLite у `/app/database/database.sqlite`;
змонтуйте `/app/database` на том, щоб база пережила заміну контейнера:

```bash
server_image=%%artifact.serverDockerHubImage%%
export DW_AUTH_TOKEN=dev-token

docker volume create durable-workflow-server-quickstart

docker rm -f durable-workflow-server >/dev/null 2>&1 || true
docker run -d --name durable-workflow-server \
  -p 127.0.0.1:8080:8080 \
  -v durable-workflow-server-quickstart:/app/database \
  -e DW_AUTH_TOKEN="$DW_AUTH_TOKEN" \
  "$server_image"

until curl -sf http://localhost:8080/api/ready >/dev/null; do sleep 1; done
curl http://localhost:8080/api/health
curl -H "Authorization: Bearer $DW_AUTH_TOKEN" \
  http://localhost:8080/api/cluster/info \
  | jq '{version, implementation}'
```

Під час першого запуску Server створює схему й namespace `default`. Той самий
процес обробляє спрацювання стійких timer і розкладів та виконує проходи
обслуговування, зокрема застосування тайм-аутів activity, навіть коли worker
SDK зупинені. Команди bootstrap, queue worker чи планувальника немає. Server
відмовляється запускатися без `DW_AUTH_TOKEN`.

API прив’язаний до loopback, а `dev-token` призначений для цього локального
прикладу. Для віддаленого доступу використовуйте розгортання Compose із
власними обліковими даними, TLS та контролем мережевого доступу.

Після завершення видаліть контейнер і базу даних локального прикладу:

```bash
docker rm -f durable-workflow-server
docker volume rm durable-workflow-server-quickstart
```

### Опублікований образ і Compose {#published-image--compose}

Використовуйте опублікований Compose для стека з MySQL без вихідного коду.
Завантажте його з вибраного випуску й закріпіть образ:

```bash
curl -fsSLO %%artifact.serverComposeUrl%%

export %%artifact.serverImageEnv%%
export DW_AUTH_TOKEN=dev-token

docker compose -f docker-compose.published.yml up -d --wait
curl -H "Authorization: Bearer $DW_AUTH_TOKEN" \
  http://localhost:8080/api/cluster/info \
  | jq '{version, implementation}'
```

Стек складається з нативного Server і MySQL. Compose не запуститься, доки не
задано `DW_AUTH_TOKEN`. [Посібник розгортання](/docs/deployment#single-node-production)
описує production-файл env, резервні копії та оновлення.

Оновлення до native 3.10.0, зокрема з 3.9.x, потребує [явного оновлення схеми](../deployment.md#native-schema-upgrade-3-10) до перезапуску. Старіші версії також потребують проміжних кроків. Створіть резервні копії бази та зовнішнього сховища payload; відкат відновлює ці копії.

### Порти {#ports}

| Сервіс | Порт | Призначення |
|---------|------|---------|
| Server API | 8080 | Endpoint площини керування й протоколу worker; типово публікується на `127.0.0.1` (`SERVER_BIND_ADDRESS`, `SERVER_PORT`) |
| MySQL | 3306 | База даних, доступна лише в мережі Compose |

## Конфігурація {#configuration}

Server налаштовується змінними середовища. Основні параметри наведені нижче,
а повний операторський контракт `DW_*` описано в
[довіднику конфігурації Server](/docs/polyglot/server-config-reference).

### База даних {#database}

```bash
DB_CONNECTION=mysql
DB_HOST=mysql
DB_PORT=3306
DB_DATABASE=workflow
DB_USERNAME=workflow
DB_PASSWORD=secret
```

Заявлені базові версії: MySQL 8.0, PostgreSQL 13 і SQLite 3.35. [Таблиця баз даних](./database-support.md) відрізняє ці заяви сумісності від точних тестів коду й кваліфікації випущених образів. Нативний Server приймає `DB_CONNECTION=sqlite` (типово), `mysql`, `mariadb` або `pgsql` та очікує MySQL чи PostgreSQL, що ще не приймає з’єднань.

### Кеш і черга (лише PHP 2.x) {#cache-and-queue-php-2x-only}

Нативний Server не має сховища кешу, черги Laravel чи з'єднання Redis; ці
параметри стосуються лише PHP Server 2.x.

```bash
CACHE_STORE=redis
QUEUE_CONNECTION=redis

REDIS_HOST=redis
REDIS_PORT=6379
REDIS_PASSWORD=null
REDIS_DB=0
```

Кеш має підтримувати [атомарні блокування](https://laravel.com/docs/12.x/cache#atomic-locks).
Драйвери черг: Redis, Amazon SQS, Beanstalkd, database.

У PHP 2.x атомарні блокування кешу потрібні для серверних
[лімітів допуску черг](/docs/polyglot/task-queue-admission) і зворотного тиску
query. Використовуйте Redis у багатовузловому розгортанні PHP, якщо допуск
workflow, activity чи query має діяти між усіма процесами Server.

### Автентифікація {#authentication}

Нативний Server використовує автентифікацію за токеном. Спільний
`DW_AUTH_TOKEN` обов’язковий: без нього Server відмовляється запускатися, а
сам токен приймається для кожної ролі.

```bash
DW_AUTH_DRIVER=token
DW_AUTH_TOKEN=your-secret-token-here
```

Усі запити мають надсилати `Authorization: Bearer your-secret-token-here`.

Для клієнтів із мінімальними повноваженнями додайте токени окремих ролей і
видайте worker та застосункам вужчий токен. Тримайте спільний токен у
секреті, як і токен admin: нативний Server відхиляє
`DW_AUTH_BACKWARD_COMPATIBLE=false`, тому вимкнути спільний токен не можна.

```bash
DW_AUTH_DRIVER=token
DW_AUTH_TOKEN=shared-secret
DW_WORKER_TOKEN=worker-secret
DW_OPERATOR_TOKEN=operator-secret
DW_ADMIN_TOKEN=admin-secret
```

Токени worker дають змогу реєструвати worker, опитувати черги завдань,
надсилати heartbeat і завершувати роботу. Токени operator дають змогу
запускати workflow, отримувати їх список, надсилати signal, виконувати query
та update, ремонтувати, скасовувати, примусово завершувати, архівувати й
спостерігати workflow. Токени admin відкривають адміністративні endpoint,
наприклад керування namespace і строками зберігання історії.

Нативний Server відхиляє драйвер `signature`. Образ випуску також відхиляє
`DW_AUTH_DRIVER=none`, який допускав би кожен запит як адміністратора.

**Лише PHP 2.x — підпис HMAC:**

```bash
DW_AUTH_DRIVER=signature
DW_SIGNATURE_KEY=your-signature-secret
```

Запити мають містити `X-Signature`, обчислений як
`hash_hmac('sha256', request_body, DW_SIGNATURE_KEY)`.
PHP 2.x також приймає ключі підпису окремих ролей:

```bash
DW_AUTH_DRIVER=signature
DW_WORKER_SIGNATURE_KEY=worker-signature-secret
DW_OPERATOR_SIGNATURE_KEY=operator-signature-secret
DW_ADMIN_SIGNATURE_KEY=admin-signature-secret
```

**Лише PHP 2.x — без автентифікації** (лише для розробки):

```bash
DW_AUTH_DRIVER=none
```

⚠️ **Не використовуйте `none` у production.** Усі endpoint стають публічно доступними.

### Пакет Workflow (лише PHP 2.x) {#workflow-package-php-2x-only}

Образ Docker PHP 2.x встановлює `durable-workflow/workflow`. Нативний образ
цього не робить. Вибір версії для збірок PHP 2.x:

```bash
# Build-time arg (set in docker-compose.yml or pass to docker build)
WORKFLOW_PACKAGE_REF=v2        # branch, tag, or commit
WORKFLOW_PACKAGE_SOURCE=       # custom Git remote (optional)
```

### Retention {#retention}

PHP Server використовує retention namespace, щоб вибирати історію закритих
виконань для очищення. Типову обмежену тривалість задає:

```bash
DW_HISTORY_RETENTION_DAYS=30
```

Кожне сканування використовує **поточну** політику namespace. Зміна тривалості
стосується також історії, закритої до зміни; новий строк від дати оновлення
для кожного виконання не починається.

| Зміна політики | Наслідок для збережених закритих виконань |
| --- | --- |
| Скоротити обмежений строк | Старіші виконання можуть потрапити до наступного сканування. |
| Збільшити обмежений строк | Збережені виконання можуть перестати підлягати очищенню. Уже видалена історія не відновлюється. |
| Перейти на `forever` | Сканування не вибирає виконань, явні проходи retention їх пропускають. |
| Перейти з `forever` на `bounded` | Передайте `retention_days`; наявну закриту історію оцінять за цим строком. |

Наприклад, **19 жовтня о 12:00 UTC** виконанню, закритому **1 жовтня
о 12:00 UTC**, 18 днів. Воно поза 7-денним і в межах 90-денного вікна.
Зміна 90 днів на 7 одразу робить його придатним до очищення; наступний прохід
може його обробити. Виконання, закрите точно на часовій межі, ще не вибирається:
порівняння вимагає часу строго раніше за межу.

#### Перевірка зміни retention {#review-a-retention-change}

Перед скороченням retention перевірте час закриття й збережіть потрібну історію.
Експортуйте важливі виконання через [API експорту історії](./server-api-reference.md#workflow-control-plane)
та підготуйте відновлювані резервні копії бази й зовнішніх payload.
Replay-експорт потребує збереження об'єктів, на які він посилається; він не
замінює резервну копію бази та сховища.

##### Попередній перегляд і застосування зміни retention {#preview-and-apply-a-retention-change}

Нативний Server 3.30.0 і новіші можуть показати вплив запропонованої політики до того, як вона набуде чинності, а потім застосувати її лише доти, доки цей попередній перегляд залишається чинним. Обидва маршрути вимагають облікових даних admin. PHP Server 2.x і ранні нативні випуски їх не пропонують. `PUT /api/namespaces/{namespace}`, описаний нижче, не змінився. Він і далі активує політику одразу, без плану чи підтвердження, тож наявні клієнти працюють як раніше.

Запросіть план із запропонованими `retention_mode` і `retention_days`. Поля підпорядковуються правилам оновлення namespace, а пропущене поле зберігає поточне значення. Необов'язковий `scan_limit` (типово 1000, не більше 10000) обмежує кожен підрахунок. Необов'язковий `hold_scan_limit` (типово 100, не більше 1000) обмежує кількість виконань, які перевіряються на утримання.

```bash
curl -sS -X POST "$DURABLE_WORKFLOW_SERVER_URL/api/namespaces/orders-prod/retention-plan" \
  -H "Authorization: Bearer $DW_ADMIN_TOKEN" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{"retention_mode":"bounded","retention_days":7}'
```

План нічого не записує. Він не змінює політику, не позначає виконання, не отримує об'єкти payload і нічого не видаляє. Перед застосуванням перегляньте такі поля відповіді `durable-workflow.v2.retention-plan.v1`:

| Поле | Що воно показує |
| --- | --- |
| `current_policy`, `proposed_policy` | Кожна політика з її межею відсікання. |
| `retroactive` | `true`, коли пропозиція робить придатними до видалення закриті виконання, які поточна політика зберігає, наприклад через меншу кількість днів або обмежену політику замість `forever`. |
| `changes` | Закриті неархівовані виконання, які стають придатними до видалення (`newly_eligible`), перестають бути придатними (`no_longer_eligible`), залишаються придатними (`unchanged_eligible`) або залишаються збереженими (`unchanged_retained`). Кожна група містить до п'яти прикладів виконань, від найстаріших. |
| `exclusions` | Архівовані виконання за запропонованою межею (`archived`), закриті виконання, які зберігає пропозиція `forever` (`forever`), і відкриті виконання (`not_terminal`). Також придатні виконання, які видалення зараз пропустило б через відкриту покинуту activity (`detached_activity_hold`), посилання на payload, яке Server не може врегулювати (`external_payload_cleanup_unavailable`), або активне утримання онлайн-резервного копіювання (`backup_hold`). |
| `policy_revision`, `plan_revision` | Значення, які застосування має надіслати назад. `policy_revision` ідентифікує поточну політику namespace. `plan_revision` прив'язує план до цієї політики й саме цієї пропозиції. |

Кожен підрахунок містить `count`, `lower_bound` і `complete`. Підрахунок, що досяг межі сканування, має `count: null` і `complete: false`, а список `incomplete` плану називає його. Вважайте такий підрахунок мінімумом, а не точним числом. Будь-яка зміна режиму чи кількості днів retention створює нову `policy_revision`. Інші оновлення namespace, наприклад зміна опису, теж змінюють `updated_at`, тому зазвичай створюють нову ревізію, але лише зі збереженою точністю. PostgreSQL і MySQL округлюють `updated_at` до найближчої цілої секунди, а MariaDB відкидає частки секунди, тож оновлення, яке зберігає ту саму секунду, що й попередній запис namespace, залишає ревізію незмінною. Server записує час у SQLite з мілісекундами.

План є скануванням на певну мить, а не набором для видалення. Він читає один знімок і описує лише той момент. До наступного проходу retention виконання можуть закритися, перейти межу відсікання, бути архівованими або отримати й втратити утримання, а сама політика може змінитися. План не є фіксованим списком виконань, які видалить подальший прохід.

Щоб застосувати план, надішліть ту саму пропозицію з `policy_revision` і `plan_revision` плану. Ретроактивна пропозиція також потребує `"confirm_retroactive_pruning": true`, бо видалення незворотне. Замініть дві ревізії в цьому прикладі значеннями з вашого плану:

```bash
curl -sS -X POST "$DURABLE_WORKFLOW_SERVER_URL/api/namespaces/orders-prod/retention-plan/apply" \
  -H "Authorization: Bearer $DW_ADMIN_TOKEN" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{"retention_mode":"bounded","retention_days":7,"policy_revision":"sha256:…","plan_revision":"sha256:…","confirm_retroactive_pruning":true}'
```

Перевірки й оновлення політики виконуються в одній транзакції запису, тож жодна інша зміна політики не може вклинитися між ними. Застосування нічого не змінює і відхиляється, коли:

| Статус і код причини | Пояснення | Наступний крок |
| --- | --- | --- |
| `409 retention_policy_revision_stale` | Namespace змінився після плану. Відповідь містить поточну `policy_revision`. | Запросіть і перегляньте новий план. |
| `409 retention_plan_revision_mismatch` | Надіслана політика не та, яку планували. | Надішліть заплановану політику або спершу сплануйте цю. |
| `422 retention_pruning_confirmation_required` | Пропозиція ретроактивна, а `confirm_retroactive_pruning` не дорівнює `true`. | Перегляньте нові придатні виконання й резервні копії, потім підтвердьте. |
| Помилки валідації `422`, `422 invalid_namespace_definition` | Бракує ревізії, або пропозиція порушує правила оновлення namespace. | Виправте запит і сплануйте знову, якщо пропозиція змінюється. |

Прийняте застосування відповідає за схемою `durable-workflow.v2.retention-apply.v1`. Воно повідомляє `applied_at`, `retroactive`, `confirmed_retroactive_pruning`, `previous_policy` з її `previous_policy_revision` і застосовану `policy` з новою `policy_revision`. План, що змінює режим чи кількість днів retention, не можна застосувати двічі, бо його застосування змінює ревізію. План, що пропонує поточні режим і кількість днів, залишає політику незмінною, але все одно змінює `updated_at`, через що інші незастосовані плани для namespace можуть застаріти. Повторне застосування приймається, лише якщо збережене `updated_at` не змінилося (у PostgreSQL, MySQL і MariaDB це та сама збережена секунда), і тоді перезаписує ту саму політику. Інакше його відхиляють як застаріле.

Застосування змінює лише політику namespace. Воно не позначає, не архівує й не видаляє жодного виконання і не запускає пільговий період. Політика діє з `applied_at`. Кожен подальший прохід retention видаляє закриті неархівовані виконання за межею відсікання, чинною під час цього проходу. Це може охопити виконання, які закрилися або постаріли після плану, і пропускає виконання, архівовані чи утримувані на той момент.

##### Пряме оновлення політики {#update-the-retention-policy-directly}

Без плану оновіть namespace з обліковими даними admin. Нова політика діє одразу:

```bash
curl -sS -X PUT "$DURABLE_WORKFLOW_SERVER_URL/api/namespaces/orders-prod" \
  -H "Authorization: Bearer $DW_ADMIN_TOKEN" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{"retention_mode":"bounded","retention_days":7}'
```

Для `forever` передайте `{"retention_mode":"forever","retention_days":null}`.
Повернення до bounded вимагає явного строку від 1 до 365 днів.

Перегляньте поточну політику namespace й обмежений список придатних виконань:

```bash
curl -sS "$DURABLE_WORKFLOW_SERVER_URL/api/system/retention?limit=100" \
  -H "Authorization: Bearer $DW_ADMIN_TOKEN" \
  -H "X-Namespace: orders-prod" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2"
```

`cutoff` описує поточне сканування. `expired_run_count` рахує повернуті ID
до `scan_limit`, а не весь backlog. `scan_pressure: true` означає, що межу
досягнуто. Цей запит не видаляє історію.

Оновлення не є попереднім переглядом очищення чи пільговим періодом: звичайні
heartbeat worker уже можуть запустити малий обмежений прохід після зміни
політики. Запланований `history:prune` та явні системні проходи також
обробляють придатні виконання. Резервуйте й перевіряйте **до** скорочення.

#### Очищення й захист {#retention-cleanup-and-protections}

`POST /api/system/retention/pass` без `run_ids` вибирає прострочені виконання
за поточною політикою до межі проходу. Перевіряйте `pruned`, `skipped`,
`failed` та причини окремих виконань, щоб відрізнити відбір від видалення.

:::warning Явні run ID обходять перевірку віку

У PHP Server переданий `run_ids` безпосередньо вибирає закриті виконання,
зокрема молодші за поточне bounded-вікно. Це не перетин зі списком прострочених
виконань. Розглядайте кожну ціль як операцію видалення; для звичайного
очищення за віком не передавайте `run_ids`.

:::

Проходи retention пропускають архівовані виконання й namespace з `forever`.
Архів зберігає історію в тій самій базі та не є незалежною резервною копією.
Інші умови, наприклад незавершена detached activity, теж можуть блокувати
видалення. Перевіряйте причину відповіді, перш ніж вважати виконання видаленим.

Для зберігання довше за bounded-вікно від 1 до 365 днів виберіть між історією
в базі даних і незалежними перевіреними експортами.
[Процедура довгострокового зберігання](../configuration/pruning-workflows.md#keeping-history-beyond-database-retention)
описує відбір через `CloseTime`, сторінки результатів, зовнішні байти й звірку
перед очищенням. Опублікований API не має операції скасування архівування.
Тому проходи retention Server не можуть згодом видалити архівоване виконання.

Pruning видаляє історію, пов'язані деталі й придатні зовнішні payload.
Подальше збільшення строку їх не поверне. Для іншого runtime спочатку перевірте його
retention-поведінку, перш ніж застосовувати цю процедуру PHP Server.

Експорт історії зберігає зовнішні посилання, а не незалежні копії їхніх об’єктів. На native Server 3.0.3 або новішому `dw workflow:history-archive` (dw 2.13.0 або новіший, облікові дані адміністратора) записує самодостатній перевірений архів. Він містить експорт, точні байти кожного зовнішнього об’єкта, на який посилається експорт, маніфест їхніх дайджестів і квитанцію. Архів залишається придатним для читання після того, як політика зберігання очистить виконання, а також без Server чи його сховища payload. Див. [команди архівів історії](./cli-reference.md#history-archives) і [посібник із формату архіву](https://github.com/durable-workflow/server/blob/main/docs/history-archives.md) Server. Native Server 3.30.0 додає лише офлайн-перевірку `durable-workflow-server history-archive verify`. Також відхиляйте вже очищену історію, а не довіряйте ознаці `history_complete`: відомий випадок хибної повноти залишається відкритим у [Workflow #856](https://github.com/durable-workflow/workflow/issues/856).

### Namespace {#namespaces}

Нативний Server створює namespace `default` разом зі схемою під час запуску,
а запит без заголовка namespace використовує `default`. Нативний Server
відмовляється запускатися, якщо `DW_DEFAULT_NAMESPACE` має будь-яке значення,
крім `default`. У PHP 2.x команда `server-bootstrap` виконує міграції й
створює namespace, а `DW_DEFAULT_NAMESPACE` змінює namespace запитів без
заголовка:

```bash
DW_DEFAULT_NAMESPACE=default
```

Створюйте namespace через API:

```bash
curl -X POST http://localhost:8080/api/namespaces \
  -H "Authorization: Bearer $TOKEN" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "production",
    "description": "Production workflows",
    "retention_days": 90
  }'
```

## Перевірки здоров'я {#health-checks}

Нативний Server публікує три endpoint виявлення. `GET /api/health` і
`GET /api/ready` не потребують облікових даних. `GET /api/cluster/info`
потребує токена worker, operator або admin. Жоден із трьох не вимагає
заголовка версії площини керування.

### Здоров'я API {#api-health}

```bash
curl http://localhost:8080/api/health
```

Повертає `200 OK`, коли Server може виконати тривіальний запит до своєї бази
даних:

```json
{"status":"serving","checks":{"database":true}}
```

Якщо запит не вдається, повертає `503 Service Unavailable` із
`"status":"degraded"` і `"database":false`. Оскільки збій бази даних провалює
цю перевірку, не використовуйте її як liveness-пробу, що запускає перезапуск.
Helm chart використовує TCP liveness-пробу, а готовність перевіряє через
`/api/ready`.

### Готовність {#readiness}

```bash
curl http://localhost:8080/api/ready
```

`/api/ready` є умовою допуску розгортання до роботи. Він повертає `200 OK`
лише якщо внутрішньопроцесний цикл таймерів і обслуговування працює справно,
а Server може читати кожну таблицю, потрібну його схемі:

```json
{
  "status": "ready",
  "development": false,
  "checks": {
    "database": {
      "status": "ok",
      "mode": "schema_read",
      "write_capacity_verified": false,
      "tls": {
        "mode": null,
        "encrypted": null,
        "ca_verified": null,
        "hostname_verified": null,
        "evidence": "not_verified",
        "scope": "rust_to_configured_database_endpoint"
      }
    }
  },
  "qualification": "release"
}
```

Інакше повертає `503 Service Unavailable` із `"status":"not_ready"` і
`checks.database.status: "failed"`, без блоку `tls`.

- `checks.database.mode: "schema_read"` і `write_capacity_verified: false`
  означають, що готовність підтверджує можливість читати схему, а не
  здатність бази даних приймати записи.
- `checks.database.tls` показує, що гарантують для з'єднання налаштування
  [TLS бази даних](/docs/polyglot/server-config-reference#database-tls).
  Приклад показує SQLite, де TLS не застосовується.
- `development` має значення `false`, а `qualification` — `"release"` в
  опублікованому образі. Збірка з вихідного коду без версії релізу повідомляє
  `true` і `"unpublished_execution_slice"`.

Нативний Server не має перевірок міграцій, висновку щодо безпеки розгортання
чи перевірки bootstrap. Він створює або перевіряє свою схему під час запуску
й відмовляється запускатися з базою даних PHP чи невідомою базою, доки не
виконано [перехід на нативний Server](%%artifact.serverTakeoverRunbookUrl%%).

### Можливості Server {#server-capabilities}

```bash
curl http://localhost:8080/api/cluster/info \
  -H "Authorization: Bearer $TOKEN"
```

Повертає ідентичність збірки, прапорці можливостей, маніфести протоколів,
ліміти та дані виявлення для namespace, названого в `X-Namespace` (або в
параметрі запиту `namespace`, інакше `default`). Скорочений вивід образу 3.5.0:

```json
{
  "version": "3.5.0",
  "implementation": "rust",
  "development": false,
  "server_id": "2145ce2abb12",
  "default_namespace": "default",
  "supported_sdk_versions": {
    "php": ">=3.8.1,<4.0.0",
    "python": ">=2.13.0,<3.0.0",
    "rust": ">=4.10.3,<5.0.0",
    "cli": ">=2.0.0,<3.0.0"
  },
  "client_compatibility": {
    "schema": "durable-workflow.v2.client-compatibility",
    "version": 2,
    "authority": "protocol_manifests",
    "fail_closed": true,
    "...": "..."
  },
  "capabilities": {
    "workflow_tasks": true,
    "activity_tasks": true,
    "signals": true,
    "queries": true,
    "updates": true,
    "schedules": true,
    "child_workflow_start_turn": true,
    "condition_wait_occurrence_deadline": true,
    "timer_runtime_contract": false,
    "payload_codecs": ["avro"],
    "response_compression": []
  },
  "control_plane": {
    "version": "2",
    "request_contract": { "schema": "durable-workflow.v2.control-plane-request.contract", "version": 1, "...": "..." }
  },
  "worker_protocol": {
    "version": "1.20",
    "server_capabilities": {
      "supported_workflow_task_commands": ["schedule_activity", "start_timer", "complete_workflow", "..."],
      "query_tasks": true,
      "workflow_updates": true,
      "sticky_execution": { "supported": true, "...": "..." },
      "sticky_history_suffix": { "supported": true, "version": 1 },
      "activity_workflow_continuation": { "version": 1, "...": "..." },
      "...": "..."
    }
  },
  "namespace": { "name": "default", "exists": true, "status": "active", "...": "..." },
  "limits": { "max_payload_bytes": 2097152, "...": "..." },
  "structural_limits": { "...": "..." },
  "discovery": {
    "mode": "compatibility",
    "operator_metrics_path": "/api/system/operator-metrics",
    "task_repair_path": "/api/system/repair"
  },
  "native_unqualified": {
    "topology": "Native runs as one process role and publishes no topology manifest.",
    "...": "..."
  },
  "payload_codec": "avro",
  "qualified_for_php_takeover": false
}
```

Ключові поля для клієнтського коду:

- Версія збірки міститься в `version`, а не в `server_version`. На нативному
  Server `implementation` має значення `"rust"`.
- Перевіряйте `control_plane.version` і `worker_protocol.version` перед
  викликами API. Нативний 3.5.0 обслуговує площину керування `2` і протокол
  worker `1.20`, а також приймає запити worker із будь-якою версією протоколу
  від `1.0` до `1.20`.
- Команди workflow-task містяться в
  `worker_protocol.server_capabilities.supported_workflow_task_commands`.
- Починаючи з 3.5.0, `worker_protocol.server_capabilities` оголошує `sticky_execution` і `sticky_history_suffix`. Починаючи з 3.4.0, воно оголошує `activity_workflow_continuation`. Починаючи з 3.31.2, цей об'єкт також містить `2` у `supported_versions` і член `v2`. Workers PHP SDK 3.38.0 і новіших версій за замовчуванням використовують версію 2, коли Server її оголошує, а інакше завершують activities звичайним способом. Workers старіших версій PHP SDK використовують цю можливість лише після власного ввімкнення. У нашому бенчмарку з 200 workflows по п'ять кроків версія 2 скоротила медіанний час виконання на 27–29% ([вимірювання](https://github.com/durable-workflow/server/issues/1181#issuecomment-7236357754)).
- Прапорець можливості зі значенням `false` позначає функцію чи опублікований
  контракт, який нативний Server не обслуговує. `response_compression`
  порожній, бо нативний Server надсилає нестиснені відповіді.
- `native_unqualified` перелічує кожен член відповіді PHP 2.x, який нативний
  Server пропускає, разом із причиною. Серед них `topology`.
- Починаючи з 3.1.0, нативний Server також обслуговує `supported_sdk_versions`
  і `client_compatibility`, які читають `server:info` і `doctor` CLI.
  `client_compatibility.authority` має значення `"protocol_manifests"`:
  перед викликами API перевіряйте маніфести протоколів, а не діапазони SDK.
- Єдиний кодек payload — Avro: `capabilities.payload_codecs` дорівнює точно
  `["avro"]`.
- `qualified_for_php_takeover` завжди дорівнює `false`. Поле описує запущений
  Server, який під час запуску ніколи не перебирає на себе базу даних, а не те,
  чи прийме `upgrade-takeover` вашу.
- Відповідь також містить маніфести `auth_composition_contract`,
  `principal_attribution_contract`, `service_catalog_read_contract` і
  `message_streams_contract`.
- `worker_protocol` містить лише `version`, `server_capabilities` і, починаючи
  з 3.31.5, `negotiation`, що описує типове допущення заголовків worker.
  Нативний Server не публікує жодного маніфесту зовнішнього виконання PHP 2.x:
  немає `external_execution_surface_contract`, `external_task_input_contract`, `external_task_result_contract`, `invocable_carrier_contract` чи
  `external_executor_config_contract`, а `capabilities.external_executor_config_contract` і
  `capabilities.invocable_carrier_contract` мають значення `false`. Див.
  [зовнішнє виконання](/docs/polyglot/external-execution).

## Здоров'я, готовність і топологія PHP Server 2.x {#php-server-2x-health-readiness-and-topology}

PHP Server 2.x, зафіксований на версії 2.11.8, публікує ширшу поверхню
виявлення, ніж нативний Server. Усе в цьому розділі стосується лише PHP 2.x;
нативний Server нічого з цього не публікує.

### Здоров'я API PHP 2.x {#php-2x-api-health}

`GET /api/health` повертає `200 OK` зі зведенням топології вузла:

```json
{
  "status": "serving",
  "timestamp": "2026-04-15T12:00:00Z",
  "checks": {
    "database": "ok"
  },
  "topology": {
    "schema": "durable-workflow.v2.role-topology",
    "version": 4,
    "current_shape": "standalone_server",
    "current_process_class": "server_http_node",
    "current_roles": ["api_ingress", "control_plane", "matching", "history_projection"],
    "execution_mode": "remote_worker_protocol",
    "matching_role": {
      "queue_wake_enabled": true,
      "shape": "in_worker",
      "wake_owner": "worker_loop",
      "task_dispatch_mode": "poll",
      "partition_primitives": ["connection", "queue", "compatibility", "namespace"],
      "backpressure_model": "lease_ownership",
      "discovery_limits": {
        "poll_batch_cap": 100,
        "availability_ceiling_seconds": 1,
        "wake_signal_ttl_seconds": 60,
        "workflow_task_lease_seconds": 300,
        "activity_task_lease_seconds": 300
      }
    }
  }
}
```

### Публічне зведення топології {#public-topology-summary}

Неавтентифіковані `GET /api/health` і `GET /api/ready` публікують зведення
`topology` вузла, що відповів. Цей публічний блок навмисно менший за
`/api/cluster/info`, але містить поля для визначення вузлів розділених ролей
до автентифікації площини керування або визначення namespace:

- `topology.schema`
- `topology.version`
- `topology.current_shape`
- `topology.current_process_class`
- `topology.current_roles`
- `topology.execution_mode`
- `topology.matching_role.queue_wake_enabled`
- `topology.matching_role.shape`
- `topology.matching_role.wake_owner`
- `topology.matching_role.task_dispatch_mode`
- `topology.matching_role.partition_primitives`
- `topology.matching_role.backpressure_model`
- `topology.matching_role.discovery_limits.poll_batch_cap`
- `topology.matching_role.discovery_limits.availability_ceiling_seconds`
- `topology.matching_role.discovery_limits.wake_signal_ttl_seconds`
- `topology.matching_role.discovery_limits.workflow_task_lease_seconds`
- `topology.matching_role.discovery_limits.activity_task_lease_seconds`

`topology.matching_role.discovery_limits` є зафіксованим числовим контрактом
matching пакета workflow. `poll_batch_cap` задає максимальну кількість готових
рядків на poll, `availability_ceiling_seconds` є допуском `available_at`
між бекендами для нових готових завдань за розбіжності часу менш ніж секунду,
`wake_signal_ttl_seconds` є типовим TTL сигналу `CacheLongPollWakeStore`,
`workflow_task_lease_seconds` і `activity_task_lease_seconds` є типовими
тривалостями lease завдань workflow і activity. Зменшення будь-якого з цих
значень є зміною протоколу,
адже worker та сторонні інструменти читають цей авторитетний контракт.

Те саме зведення є в `/api/ready` навіть за неготового розгортання.
Проби можуть розрізняти відповіді `server_http_node`, `scheduler_node`,
`matching_node`, `execution_node` за активних перешкод bootstrap.

### Готовність PHP 2.x {#php-2x-readiness}

```bash
curl http://localhost:8080/api/ready
```

`/api/ready` є умовою допуску розгортання до роботи. Він повертає `200 OK`
лише якщо передумови bootstrap і перевірки безпеки розгортання мають стан
готовності або попередження.

Тлумачте машиночитані поля так:

- `checks.migrations.repository_exists` і `checks.migrations.pending_migrations`
  показують наявність сховища міграцій і перелік ще не застосованих записів міграцій.
- `checks.migrations.adoptable_migrations` перелічує міграції створення таблиць,
  яким потрібне лише прийняття в історію міграцій. Це `warning`, тож Server
  залишається готовим, поки оператор планує прийняття.
- `checks.migrations.blocking_migrations` перелічує записи безпечності
  розгортання, потрібні до допуску трафіку. Непорожній масив блокує готовність
  із `checks.migrations.status = "pending"`.
- `checks.migrations.missing_tables` показує відсутні таблиці стійкого стану,
  а `checks.migrations.operator_surface` показує, чи достатньо доступна
  операторська поверхня v2 для пояснення безпеки розгортання після запуску Server.
- `checks.migrations.readiness_contract.version` фіксує ревізію контракту
  запуску й прийняття міграцій для скриптів.
- `checks.workflow_v2` відображає висновок щодо безпеки розгортання для всіх
  namespace. Якщо оцінювання ще неможливе, повертає `status: "blocked"`, `blocked_by`, `message`,
  `remediation`, щоб оператор виправив передумову замість симптомів черги.

### Перевірка bootstrap workflow {#workflow-bootstrap-gate}

`checks.workflow_v2.status: "blocked"` також блокує маршрути, а не лише
сигналізує готовність. Під час блокування bootstrap v2 Server відхиляє
маршрути запуску й зміни workflow, зміни розкладів, адаптерів bridge та
протоколу worker з HTTP `503` і машиночитаним payload
`reason: "workflow_v2_blocked"`. Перевірка відбувається після перевірки ролі
й версії протоколу, але до визначення namespace, тому заблоковані запити не
розкривають його існування.

Відповідь перевірки завжди містить:

- `reason: "workflow_v2_blocked"` для перевірки машинного імені замість тексту.
- `blocked_by`: впорядкований список перешкод для готовності, наприклад `migrations`.
- `remediation`: інструкція для оператора з усунення перелічених перешкод із
  `/api/ready` поля `checks.workflow_v2.remediation`.

Сімейства маршрутів із перевіркою bootstrap:

- **Запуск і зміна workflow:** маршрути start, команд і команд вибраного
  виконання `/api/workflows`.
- **Зміна schedule:** `POST /api/schedules`, `PUT /api/schedules/{scheduleId}`,
  `DELETE /api/schedules/{scheduleId}`, `POST /api/schedules/{scheduleId}/pause`,
  `POST /api/schedules/{scheduleId}/resume`, `POST /api/schedules/{scheduleId}/trigger`,
  `POST /api/schedules/{scheduleId}/backfill`.
- **Адаптери bridge:** `POST /api/bridge-adapters/webhook/{adapter}`.
- **Протокол worker:** усі `/api/worker` і `/api/worker/*`, включно з register,
  heartbeat і діями workflow-task, query-task, activity-task. Payload
  повертається в обгортці worker зі збереженням заголовка
  `X-Durable-Workflow-Protocol-Version`, щоб SDK читав той самий
  `reason: "workflow_v2_blocked"`, що й у площині керування.

**Читання** schedule навмисно виключене для перевірки стану під час відновлення:
`GET /api/schedules`, `GET /api/schedules/{scheduleId}` і
`GET /api/schedules/{scheduleId}/history` працюють за блокування інших маршрутів.

### Можливості Server PHP 2.x {#php-2x-server-capabilities}

```bash
curl http://localhost:8080/api/cluster/info \
  -H "Authorization: Bearer $TOKEN"
```

Повертає версію збірки, підтримувані SDK, можливості рушія, політику
сумісності клієнтів та незалежно версіоновані маніфести control-plane і worker:

```json
{
  "server_id": "server-1",
  "version": "2.0.0",
  "default_namespace": "default",
  "supported_sdk_versions": {
    "php": ">=1.0",
    "python": ">=0.2,<1.0",
    "cli": ">=0.1,<1.0"
  },
  "client_compatibility": {
    "schema": "durable-workflow.v2.client-compatibility",
    "version": 1,
    "authority": "protocol_manifests",
    "top_level_version_role": "informational",
    "fail_closed": true
  },
  "capabilities": {
    "workflow_tasks": true,
    "activity_tasks": true,
    "signals": true,
    "queries": true,
    "updates": true,
    "schedules": true,
    "child_workflow_retry_policy": true,
    "child_workflow_timeouts": true,
    "payload_codecs": ["avro"],
    "response_compression": ["gzip", "deflate"]
  },
  "control_plane": {
    "version": "2",
    "header": "X-Durable-Workflow-Control-Plane-Version",
    "request_contract": { "schema": "durable-workflow.v2.control-plane-request.contract", "version": 1, "...": "..." },
    "response_contract": { "schema": "durable-workflow.v2.control-plane-response.contract", "version": 1, "...": "..." }
  },
  "worker_protocol": {
    "version": "1.0",
    "server_capabilities": {
      "long_poll_timeout": 30,
      "supported_workflow_task_commands": [
        "complete_workflow",
        "fail_workflow",
        "continue_as_new",
        "schedule_activity",
        "start_timer",
        "start_child_workflow"
      ],
      "workflow_task_poll_request_idempotency": true,
      "poll_status": true,
      "history_page_size_default": 500,
      "history_page_size_max": 1000,
      "activity_retry_policy": true,
      "activity_timeouts": true,
      "child_workflow_retry_policy": true,
      "child_workflow_timeouts": true,
      "parent_close_policy": true,
      "non_retryable_failures": true,
      "response_compression": ["gzip", "deflate"],
      "history_compression": {
        "supported_encodings": ["gzip"],
        "compression_threshold": 8192
      }
    }
  }
}
```

`client_compatibility.authority: "protocol_manifests"` є правилом перевірки
клієнтів. Верхній `version` є ідентичністю збірки. CLI та SDK мають відхиляти
роботу за відсутніх чи непідтримуваних `control_plane.version`,
`control_plane.request_contract` або `worker_protocol.version`.

### Топологія ролей і форма розгортання {#role-topology-and-deployment-shape}

Довідник кожного поля маніфесту міститься в
[топології ролей Server](/docs/polyglot/server-role-topology). Цей розділ
зберігає приклад `cluster/info`. Окрема сторінка збирає форми, повноваження,
області відмов, межі масштабування й контракт шляху міграції.

У PHP Server 2.x `GET /api/cluster/info` також публікує маніфест `topology`:
машиночитану мапу ролей вузла, що відповів. Оператор та автоматизація читають
один контракт замість виведення обов'язків із назв контейнерів чи інструкцій.
Нативний Server не публікує маніфест `topology`: `native_unqualified.topology`
фіксує, що він працює як одна роль процесу.

```json
{
  "topology": {
    "schema": "durable-workflow.v2.role-topology",
    "version": 2,
    "supported_shapes": [
      "embedded",
      "standalone_server",
      "split_control_execution"
    ],
    "role_vocabulary": [
      "api_ingress",
      "control_plane",
      "matching",
      "history_projection",
      "scheduler",
      "execution_plane"
    ],
    "current_shape": "standalone_server",
    "current_process_class": "server_http_node",
    "current_roles": [
      "api_ingress",
      "control_plane",
      "matching",
      "history_projection"
    ],
    "execution_mode": "remote_worker_protocol",
    "matching_role": {
      "queue_wake_enabled": true,
      "shape": "in_worker",
      "wake_owner": "worker_loop",
      "task_dispatch_mode": "poll",
      "partition_primitives": [
        "connection",
        "queue",
        "compatibility",
        "namespace"
      ],
      "backpressure_model": "lease_ownership",
      "discovery_limits": {
        "poll_batch_cap": 100,
        "availability_ceiling_seconds": 1,
        "wake_signal_ttl_seconds": 60,
        "workflow_task_lease_seconds": 300,
        "activity_task_lease_seconds": 300
      }
    },
    "shape_assignments": {
      "embedded": {
        "process_classes": [
          {
            "name": "application_process",
            "roles": [
              "control_plane",
              "matching",
              "history_projection",
              "scheduler",
              "execution_plane"
            ]
          }
        ]
      },
      "standalone_server": {
        "process_classes": [
          {
            "name": "server_http_node",
            "roles": [
              "api_ingress",
              "control_plane",
              "matching",
              "history_projection"
            ]
          },
          {
            "name": "scheduler_node",
            "roles": ["scheduler"]
          },
          {
            "name": "worker_node",
            "roles": ["execution_plane"]
          }
        ]
      },
      "split_control_execution": {
        "process_classes": [
          {
            "name": "ingress_node",
            "roles": ["api_ingress"]
          },
          {
            "name": "control_plane_node",
            "roles": ["control_plane", "history_projection"]
          },
          {
            "name": "scheduler_node",
            "roles": ["scheduler"]
          },
          {
            "name": "matching_node",
            "roles": ["matching"]
          },
          {
            "name": "execution_node",
            "roles": ["execution_plane"]
          }
        ]
      }
    },
    "authority_boundaries": {
      "control_plane": {
        "writes": [
          "workflow_instances",
          "workflow_runs.status",
          "workflow_tasks.lifecycle"
        ]
      },
      "execution_plane": {
        "writes": [
          "workflow_tasks.outcomes",
          "activity_attempts",
          "worker_compatibility_heartbeats"
        ]
      },
      "matching": {
        "writes": [
          "workflow_tasks.leases",
          "activity_tasks.leases"
        ]
      },
      "history_projection": {
        "writes": [
          "history_events",
          "workflow_run_summaries",
          "workflow_history_exports"
        ]
      },
      "scheduler": {
        "writes": [
          "workflow_schedules.fire_state",
          "workflow_starts.scheduled"
        ]
      },
      "api_ingress": {
        "writes": ["worker_registrations"]
      }
    },
   "failure_domains": {
      "control_plane_down": {
        "effect": "workers_continue_claimed_tasks_only_until_lease_expiry",
        "operator_signal": "operator_commands_fail_fast"
      },
      "execution_plane_down": {
        "effect": "ready_tasks_accumulate_without_loss",
        "operator_signal": "operators_see_ready_depth_growth"
      },
      "matching_down": {
        "effect": "claim_falls_back_to_direct_ready_task_discovery",
        "operator_signal": "ready_depth_rises_while_claim_rate_falls"
      },
      "history_projection_down": {
        "effect": "projection_reads_may_stale_while_durable_writes_continue",
        "operator_signal": "projection_lag_seconds_may_increase"
      },
      "scheduler_down": {
        "effect": "scheduled_workflows_stop_firing_and_record_missed_runs",
        "operator_signal": "operators_see_missed_schedule_state"
      },
      "api_ingress_down": {
        "effect": "external_http_traffic_stops_at_the_edge",
        "operator_signal": "embedded_in_process_calls_may_continue"
      }
    },
    "scaling_boundaries": {
      "api_ingress": "incoming_http_request_rate",
      "control_plane": "operator_commands_and_run_lifecycle_transitions",
      "matching": "ready_task_rate_and_poller_count",
      "history_projection": "durable_event_rate",
      "scheduler": "active_schedule_count",
      "execution_plane": "workflow_and_activity_task_rate"
    },
    "migration_path": [
      {
        "step": "audit_role_boundaries",
        "result": "tooling flags cross-role writes before runtime shape changes",
        "reversible": true
      },
      {
        "step": "expose_role_bindings",
        "result": "container seams allow out-of-process adapters without patching the package",
        "reversible": true
      },
      {
        "step": "introduce_dedicated_matching_shape",
        "result": "matching can run as its own process class without changing the claim contract",
        "reversible": true
      },
      {
        "step": "split_history_projection",
        "result": "history and projections can move out of process without introducing a second writer",
        "reversible": true
      },
      {
        "step": "split_scheduler",
        "result": "schedule firing can move behind leader election while single-replica deployments stay legal",
        "reversible": true
      },
      {
        "step": "optional_execution_partitioning",
        "result": "workers can partition by namespace, connection, queue, and compatibility",
        "reversible": true
      }
    ],
    "kernel_invariants": [
      {
        "id": "single_persistence_engine",
        "summary": "one workflow database backs every topology shape; role split does not introduce a second persistence engine",
        "applies_to": ["embedded", "standalone_server", "split_control_execution"]
      },
      {
        "id": "single_worker_protocol",
        "summary": "one HTTP worker protocol carries claim, complete, fail, and heartbeat traffic across every topology; role split does not fork the worker contract",
        "applies_to": ["embedded", "standalone_server", "split_control_execution"]
      },
      {
        "id": "single_history_writer",
        "summary": "history_events has exactly one durable writer per logical event regardless of where the history/projection role runs",
        "applies_to": ["embedded", "standalone_server", "split_control_execution"]
      },
      {
        "id": "single_control_authority_per_run",
        "summary": "every mutation of a given workflow run routes through one control-plane authority; per-run row locks serialise transitions across replicas",
        "applies_to": ["embedded", "standalone_server", "split_control_execution"]
      },
      {
        "id": "embedded_topology_remains_supported",
        "summary": "the embedded shape where one process fills every role MUST stay legal; existing embedded hosts are never forced to migrate",
        "applies_to": ["embedded", "standalone_server", "split_control_execution"]
      },
      {
        "id": "role_split_is_topology_only",
        "summary": "splitting roles is a topology change, not a product fork; collapsing the roles back onto a single process is always a legal topology",
        "applies_to": ["embedded", "standalone_server", "split_control_execution"]
      }
    ]
  },
  "coordination_health": {
    "schema": "durable-workflow.v2.coordination-health.contract",
    "version": 2,
    "namespace_scope": "all_namespaces",
    "status": "ok",
    "http_status": 200,
    "warning_checks": [],
    "error_checks": [],
    "categories": {
      "correctness": "ok"
    },
    "checks": [
      {
        "name": "worker_compatibility",
        "status": "ok",
        "category": "correctness",
        "message": null
      },
      {
        "name": "activity_path",
        "status": "ok",
        "category": "correctness",
        "message": null
      }
    ],
    "routing_drains": {
      "queues_with_drains": 0,
      "draining_build_id_count": 0,
      "active_worker_count": 0,
      "draining_worker_count": 0,
      "stale_worker_count": 0,
      "queues": []
    }
  }
}
```

`topology.version` є версією схеми ролей, а не верхньою версією збірки
Server. Перевіряйте її до використання полів новішої ревізії. Поточний
контракт містить `supported_shapes`, `role_vocabulary`, `current_shape`,
`current_process_class`, `current_roles`, `execution_mode`, `matching_role`,
`role_catalog`, `shape_assignments`, `authority_boundaries`,
`authority_surfaces`, `failure_domains`, `supported_topologies`,
`scaling_boundaries`, `migration_path`, `kernel_invariants`.

Читайте поля так:

- `supported_shapes` називає дозволені топології продукту.
- `role_vocabulary` є фіксованим словником ролей v2 для автоматизації й діагностики.
- `current_shape`, `current_process_class`, `current_roles` описують поточний
  вузол. Використовуйте `current_process_class` як його оголошену ідентичність
  і порівнюйте ролі з `shape_assignments` для її перевірки.
- `execution_mode` розрізняє вбудовану локальну чергу `local_queue_worker`
  та протокол worker самостійного Server `remote_worker_protocol`.
- `matching_role.queue_wake_enabled`, `matching_role.shape`,
  `matching_role.wake_owner`, `matching_role.task_dispatch_mode`,
  `matching_role.partition_primitives`, `matching_role.backpressure_model`
  показують, чи вузол ще виконує прохід пробудження всередині worker, чи
  очікує, що цим проходом керуватиме окремий цикл ремонту або зіставлення
  завдань. Вони також визначають сталі осі маршрутизації та межу допуску
  до стійкого виконання, яку зараз забезпечує шар зіставлення.
- `matching_role.discovery_limits` фіксує числові значення пакета:
  `poll_batch_cap` (максимальна кількість готових рядків на poll),
  `availability_ceiling_seconds` (допуск `available_at` між бекендами
  за розбіжності часу менш ніж секунду), `wake_signal_ttl_seconds`
  (типовий TTL пробудження long-poll), `workflow_task_lease_seconds`
  і `activity_task_lease_seconds` (типові тривалості lease завдань workflow
  та activity відповідно). Оператор перевіряє
  відповідність розгортання контракту без пошуку в коді пакета.
  Зменшення значення є зміною протоколу.
- `role_catalog` і `authority_surfaces` визначають інтерфейси й шляхи внесення
  змін до стійкого стану, якими володіє кожна роль у поточній ревізії маніфесту.
- `shape_assignments` зіставляє форми з допустимими класами процесів і ролями.
- `supported_topologies` узагальнює сімейства розгортання й потрібні класи вузлів.
- `authority_boundaries` називає поверхні запису кожної ролі для виявлення
  відхилень повноважень до розділення розгортання.
- `failure_domains` описує першу видиму оператору ознаку погіршення за втрати ролі.
- `scaling_boundaries` називає основний вимір навантаження кожної окремої ролі.
- Автентифіковані маршрути відхиляють запити, якщо вузол, що відповідає,
  не обслуговує потрібну HTTP-поверхню керування. Server повертає
  `503`, `reason: "topology_role_unavailable"`, `current_shape`,
  `current_process_class`, `current_roles`, `required_roles`, `missing_roles`.
  Клієнт може направити запит на вузол із потрібною поверхнею.
- `coordination_health` є зведенням безпечності розгортання всього парку
  зі scope `all_namespaces`, статусом і HTTP станом, нормалізованими назвами
  warning/error перевірок готовності та `blocked_by`, `message`, `remediation`
  за блокування оцінювання попередніми проблемами готовності.
- `coordination_health.checks[]` завжди містить зафіксований `activity_path`
  поруч із `worker_compatibility`, `task_transport`, `routing_health`,
  `durable_resume_paths` і проєкціями/планувальником. Це відповідник
  `task_transport` для activity: він показує виконання activity, у яких
  минув дедлайн schedule-to-start, start-to-close, schedule-to-close чи
  heartbeat, але тайм-аут ще не застосовано
  (`timeout_overdue`, `oldest_timeout_overdue_at`, `max_timeout_overdue_age_ms`)
  та тривалий backlog retry (`retrying`, `oldest_retrying_started_at`,
  `max_retrying_age_ms`). Перейменування перевірки є зміною протоколу.
- `coordination_health.routing_drains` узагальнює draining групи build-id
  черг і namespace. `queues_with_drains` понад нуль означає навмисне
  утримання трафіку від хоча б однієї draining групи.
- `migration_path` перелічує впорядковані кроки переходу від поточного самостійного дистрибутива
  до ізольованіших ролей зі збереженням одного рушія. `reversible: true`
  дозволяє повернення до менш ізольованої форми.
- `kernel_invariants` перелічує гарантії ядра для всіх форм:
  `single_persistence_engine`, `single_worker_protocol`, `single_history_writer`,
  `single_control_authority_per_run`, `embedded_topology_remains_supported`,
  `role_split_is_topology_only`. `applies_to` називає відповідні форми.
  Автоматизація МОЖЕ перевіряти збереження ядра до зміни топології.

У PHP Server 2.x розділення ролей так залишається зміною топології зі спільними рушієм і
control-plane API. Під час переходу від вузького парку `standalone_server`
до явнішого `split_control_execution` оператор читає ту саму поверхню.
`current_shape`, `current_roles`, `execution_mode`, `matching_role`,
`shape_assignments`, `authority_boundaries`, `failure_domains`,
`scaling_boundaries`, `migration_path` версіонуються одним маніфестом,
щоб інструменти розгортання оцінювали ту саму топологію, яку надає Server.

PHP Server 2.x також надає це обмеження машиночитано через `topology.kernel_invariants`.
Автоматизація може до зміни перевірити відсутність другого рушія зберігання,
розгалуженого протоколу worker, другого записувача історії чи незворотної міграції.

У PHP Server 2.x перевірка ролі маршруту стосується лише автентифікованих API й worker.
`GET /api/health`, `GET /api/ready` та автентифікований `GET /api/cluster/info`
залишаються доступними для виявлення, перевірки працездатності й огляду
топології навіть у процесах `scheduler_node`,
`matching_node`, `execution_node` без поточної HTTP поверхні керування.

Для незалежних від carrier зовнішніх обробників PHP Server 2.x також публікував
`worker_protocol.external_execution_surface_contract`. Маніфест визначає
[зовнішнє виконання рівня activity](/docs/polyglot/external-execution),
посилається на обгортки вводу/результату та залишає replay, `ContinueAsNew`,
порядок signal/update/query й тлумачення історії справжнім runtime.
Нативний Server не публікує ні його, ні контракт invocable carrier і відхиляє
зіставлення обробників activity. Починаючи з релізу 3.68.0, він надсилає
сервісні виклики
[invocable carriers](/docs/polyglot/invocable-carrier#service-call-invocable-carriers),
які налаштовує оператор.

Примітки щодо полів для клієнтського коду PHP 2.x (для нативного Server див. [можливості Server](#server-capabilities)):

- Версія застосунку: `version`, а не `server_version`.
- Команди завдань workflow містяться в
  `worker_protocol.server_capabilities.supported_workflow_task_commands`,
  а не на верхньому рівні `worker_protocol`. Той самий об'єкт повертається
  в кожній відповіді worker як `server_capabilities`.
- `worker_protocol.server_capabilities.poll_status` означає наявність
  `poll_status` навіть без lease. Worker розрізняє `empty`, `throttled`,
  `unavailable`, `draining` без розбору тексту помилок.
- Підтримка параметрів retry, тайм-аутів, parent-close та неповторюваних помилок
  також повертається в `server_capabilities` для узгодження без окремого cluster-info.
- Єдиний кодек v2 міститься в `capabilities.payload_codecs`: точно `['avro']`.
  PHP серіалізатори імпорту/завершення v1 є внутрішніми механізмами міграції
  та ніколи не відображаються в можливостях runtime.

## Підключення worker {#connecting-workers}

Worker опитують Server і виконують код workflow чи activity.
[Протокол worker](/docs/polyglot/worker-protocol) визначає повний API.
Матриця ролей маршрутів, правила namespace і точний payload реєстрації
наведені в [namespace, автентифікації та реєстрації worker](/docs/polyglot/namespace-auth-workers).

### Worker PHP {#php-workers}

PHP застосунки без фреймворку й віддалені worker використовують SDK Server.
Їм не потрібен Laravel:

<!-- docs-example id="server.php-sdk.install" -->
```bash
composer require %%artifact.phpSdkComposerPackage%%
```

Створіть клієнт і зареєструйте функції workflow чи activity у worker:

```php
use DurableWorkflow\Client;
use DurableWorkflow\Worker;
use DurableWorkflow\Worker\WorkflowContext;

$client = new Client(
    'http://localhost:8080',
    token: getenv('DURABLE_WORKFLOW_AUTH_TOKEN') ?: null,
    namespace: 'default',
);

$worker = new Worker($client, taskQueue: 'polyglot-php');
$worker->registerWorkflow(
    'invoice',
    static function (WorkflowContext $context, string $invoiceId): array {
        $context->activity('charge-card', [$invoiceId]);

        return ['invoice_id' => $invoiceId, 'status' => 'paid'];
    },
);
$worker->run();
```

[Посібник PHP SDK](/docs/polyglot/php/) описує клієнт, автентифікацію, payload
і життєвий цикл worker, а також його міст Laravel для Laravel-застосунків.

### Worker Python {#python-workers}

Worker Python використовують SDK `durable-workflow`:

```bash
pip install %%artifact.pythonPackagePin%%
```

Налаштування worker описано в [посібнику Python SDK](/docs/polyglot/python).

### Worker власною мовою {#custom-language-workers}

Будь-яка мова може реалізувати worker:
1. Реєстрація через `POST /api/worker/register`
2. Long-poll через `POST /api/worker/workflow-tasks/poll`, `POST /api/worker/activity-tasks/poll` чи `POST /api/worker/query-tasks/poll`
3. Завершення через `POST /api/worker/workflow-tasks/{id}/complete`, `POST /api/worker/activity-tasks/{id}/complete` чи `POST /api/worker/query-tasks/{id}/complete`

Усі запити вимагають:
- `Authorization: Bearer $TOKEN`
- `X-Namespace: your-namespace`
- `X-Durable-Workflow-Protocol-Version: 1.0`

Server перевіряє існування namespace. Зареєструйте його через
`POST /api/namespaces` до направлення worker чи клієнтів, інакше
Server поверне `404` із `reason: "namespace_not_found"`.

Приклад із curl є в [README Server](https://github.com/durable-workflow/server#getting-started-end-to-end-workflow).

[Допуск черг завдань](/docs/polyglot/task-queue-admission) описує слоти worker,
ліміти активних lease, хвилинні бюджети dispatch і зворотний тиск query.

## CLI {#cli}

[Durable Workflow CLI](/docs/polyglot/cli) надає інтерфейс оболонки до Server:

```bash
# Install — Linux and macOS
curl -fsSL https://durable-workflow.com/install.sh | sh

# Install — macOS (Homebrew alternative)
brew install durable-workflow/tap/dw

# Install — Windows (PowerShell)
# irm https://durable-workflow.com/install.ps1 | iex

# Configure
export DURABLE_WORKFLOW_SERVER_URL=http://localhost:8080
export DURABLE_WORKFLOW_AUTH_TOKEN=your-token
export DURABLE_WORKFLOW_NAMESPACE=default

# Use
dw server:health
dw workflow:list
dw workflow:start --type=my-workflow --input='["value"]'
dw workflow:start --type=my-workflow --input-file=input.json
```

[Встановлення CLI](/docs/polyglot/cli#install) містить інсталятор із
визначенням платформи й прямі завантаження бінарних файлів.

Команди черг містять стан допуску workflow, activity і query.
Вони розрізняють відсутніх worker, насичені слоти, ліміти активних lease
чи швидкості dispatch та переповнення query.

## Операторський UI (Waterline) {#operator-ui-waterline}

Server 3.52.1 і новіші обслуговують Waterline — операторський інтерфейс — на
власному порту. Типово його вимкнено. Увімкніть його одним параметром:

```dotenv
DW_WATERLINE_ENABLED=true
```

Потім відкрийте `https://<server>/waterline/` і увійдіть із токеном `viewer`,
`operator` або `admin`. `DW_WATERLINE_PATH` переносить його за інший абсолютний
шлях. UI доступний лише англійською, нічого не завантажує з інших хостів і не
надсилає телеметрії. [Моніторинг](/docs/monitoring#built-in-waterline) коротко
описує вхід, сесії та проксі.

Окремий сервісний образ `durableworkflow/waterline` визнано застарілим
починаючи з 3.52.1, і він отримує виправлення безпеки до 2027-06-30.
Переходьте з нього за посібником
[Перехід на Waterline у складі Server](/docs/waterline-migration/).

## Розгортання {#deployment}

Скористайтеся [посібником із самостійного розгортання](/docs/deployment), щоб обрати підтримувану топологію перед розгортанням виробничого трафіку. Він розрізняє локальну розробку, одновузлове виробниче середовище, невеликі кластерні розгортання, чарт Helm для Kubernetes і топології за участю підтримки.

Самостійний контракт невеликого кластера навмисно вузький: 2–3 нативні репліки Server за балансувальником без стану, спільна зовнішня база MySQL або PostgreSQL, спільний том для зовнішніх об’єктів payload і незалежно масштабовані worker. Кожна репліка виконує API та обслуговування, тож немає Redis, worker черги чи планувальника. Замінюйте репліки по одній у межах нативної мінорної лінійки за [контрактом поступового оновлення](/docs/rolling-upgrades) і зупиняйте всі репліки для випуску, що потребує `schema-upgrade`. Кластеризація SQLite, active/active між регіонами й перемикання конкретного провайдера лишаються поза цим контрактом, доки їх не перевірено окремо. Розділ [Невеликі кластерні розгортання](/docs/deployment#small-clustered-deployments) містить повний контракт, а чарт Helm охоплює Kubernetes. Матеріали щодо активного й резервного регіонів у [посібнику самостійного розгортання](/docs/deployment#activepassive-multi-region) є оцінювальним посібником за участю підтримки, а не доведеним самостійним контрактом 2.0; кожен кандидатний регіон і далі має починатися з задокументованої форми одного регіону чи невеликого кластера.

Для самостійно розміщених серверів починайте з опублікованих образів, а не зі збірок із дерева вихідного коду:

- Docker Hub: `%%artifact.serverDockerHubImage%%`
- GitHub Container Registry: `%%artifact.serverGhcrImage%%`
- Compose з опублікованим образом: [`docker-compose.published.yml`](%%artifact.serverComposeSourceUrl%%)
- Чарт Helm: `%%artifact.helmChartInstallIdentity%%`

Виробничі розгортання мають фіксувати тег версії чи digest образу, використовувати облікові дані з обмеженнями за ролями, давати нативному Server перевірити схему під час запуску до обслуговування трафіку й доводити готовність через `/api/ready`, `/api/cluster/info` і реєстрацію worker. Не переводьте виробничий трафік лише на підставі `/api/health`.

## Довідник API {#api-reference}

Повний довідник endpoint, заголовків, ролей, протоколу worker, зовнішнього
сховища payload та іменованих помилок є в
[довіднику API Server](/docs/polyglot/server-api-reference).

Server надає три поверхні API:

### Площина керування {#control-plane}

Запускайте, описуйте, надсилайте signal/query/update, скасовуйте й примусово
завершуйте workflow, керуйте namespace, чергами, schedule, атрибутами пошуку
та worker. Кожен запит control-plane вимагає
`X-Durable-Workflow-Control-Plane-Version: 2`. Без нього запит відхиляється
з `missing_control_plane_version`.

Основні endpoint:
- `POST /api/workflows`: запуск workflow
- `GET /api/workflows/{id}`: опис workflow
- `POST /api/workflows/{id}/signal/{name}`: signal
- `POST /api/workflows/{id}/query/{name}`: query
- `POST /api/workflows/{id}/update/{name}`: update
- `POST /api/workflows/{id}/cancel`: негайне закриття як скасованого
- `POST /api/workflows/{id}/terminate`: негайне примусове завершення
- `GET /api/workflows/{id}/runs/{runId}/history`: події історії
- `GET /api/workflows/{id}/runs/{runId}/history/export`: експорт набору replay
- `GET /api/namespaces`, `POST /api/namespaces`, `GET|PUT /api/namespaces/{namespace}`: керування namespace
- `GET /api/workers`, `GET|DELETE /api/workers/{id}`: керування парком worker
- `GET /api/task-queues`, `GET /api/task-queues/{taskQueue}`: backlog, poller, lease і допуск черг
- `GET|POST /api/schedules`, `GET|PUT|DELETE /api/schedules/{id}`, `POST /api/schedules/{id}/{pause|resume|trigger|backfill}`: керування schedule
- `GET|POST|DELETE /api/search-attributes`: керування атрибутами пошуку
- `GET|POST|PUT|DELETE /api/service-endpoints...`: доступні лише admin endpoint каталогу сервісів, вкладені сервіси, прив'язки операцій і збережені знімки викликів сервісів
- `POST /api/system/repair/pass`, `POST /api/system/activity-timeouts/pass`, `POST /api/system/retention/pass`: операторські проходи

Відповіді workflow control-plane, включно зі списками історії, містять
вкладені метадані `control_plane` для ідентифікації операції й версії
контракту відповіді. Експорт історії навмисно повертає набір replay без
обгортки та без змін, щоб контрольна сума цілісності й необов'язковий підпис
покривали точний артефакт, отриманий клієнтом.

Помилки перевірки повертають HTTP 422 із `reason: validation_failed`,
`errors`, `validation_errors`. Маршрути workflow також відображають причину
й деталі в `control_plane.reason` і `control_plane.validation_errors`.
Поточні команди вибраного виконання повертають значення `run_id` із URL у відповіді й
`control_plane.run_id` для розрізнення команд екземпляра й вибраного виконання.

Видимість черги допомагає визначити, чи відставання спричинене зростанням
черги збережених невиконаних завдань, відсутністю доступних слотів worker чи
лімітами допуску Server.
`GET /api/task-queues` повертає зведення кожної черги, а
`GET /api/task-queues/{taskQueue}` додає `pollers` і `current_leases`.
Обидва надають `stats.approximate_backlog_count`,
`stats.approximate_backlog_age_seconds` і лічильники готовності/lease
`stats.workflow_tasks.*` та `stats.activity_tasks.*`. Детальний маршрут
містить `admission` для розрізнення місткості worker і обмежень Server.
Швидкості надходження й dispatch усього парку містяться в
`operator_metrics.backlog.tasks_added_last_minute` і
`operator_metrics.backlog.tasks_dispatched_last_minute`. Маршрути черг
також надають `stats.tasks_added_last_minute` і
`stats.tasks_dispatched_last_minute` для тієї самої оцінки окремої черги.

### Протокол worker {#worker-protocol}

Worker виконують register, poll, heartbeat і complete.
Потрібен `X-Durable-Workflow-Protocol-Version: 1.0`.

Основні endpoint:
- `POST /api/worker/register`: реєстрація worker
- `POST /api/worker/workflow-tasks/poll`: long-poll завдань workflow
- `POST /api/worker/workflow-tasks/{id}/complete`: завершення завдання workflow
- `POST /api/worker/query-tasks/poll`: long-poll маршрутизованих query workflow
- `POST /api/worker/query-tasks/{id}/complete`: завершення query
- `POST /api/worker/query-tasks/{id}/fail`: помилка чи відмова query
- `POST /api/worker/activity-tasks/poll`: long-poll activity
- `POST /api/worker/activity-tasks/{id}/complete`: завершення activity

Докладніше в [протоколі worker](/docs/polyglot/worker-protocol).

### Виявлення без версії {#discovery-unversioned}

Лише endpoint виявлення й здоров'я не вимагають
`X-Durable-Workflow-Control-Plane-Version`:

- `GET /api/health`: перевірка життя бази даних без автентифікації
- `GET /api/ready`: умова готовності без автентифікації
- `GET /api/cluster/info`: можливості Server, версії протоколів і єдиний
  кодек Avro. Клієнт має спочатку визначити тут версії control-plane й worker.

## Усунення проблем {#troubleshooting}

### Worker не отримують завдання {#workers-not-receiving-tasks}

**Перевірте:**
1. Worker зареєстровані? `curl http://localhost:8080/api/workers -H "Authorization: Bearer $TOKEN" -H "X-Durable-Workflow-Control-Plane-Version: 2" -H "X-Namespace: default"`
2. Worker опитують правильну чергу?
3. Workflow запущений із тією самою чергою?
4. Лише PHP 2.x: бекенд кешу спільний між екземплярами Server?

### Long-poll одразу завершується тайм-аутом {#long-poll-connections-timing-out-immediately}

**Перевірте:**
1. Тайм-аут балансувальника вищий за тайм-аут long-poll (типово 60 с)?
2. Лише PHP 2.x: драйвер кешу підтримує атомарні блокування? Виконайте `php artisan workflow:v2:doctor --strict`
3. Лише PHP 2.x: Redis доступний із Server?

### Помилки з'єднання з базою {#database-connection-errors}

**Перевірте:**
1. Хост і порт бази правильні?
2. Облікові дані чинні?
3. База існує?
4. Нативний Server: чи журналює Server відмову через схему під час запуску?
   Він відхиляє базу PHP або невідому базу, доки не виконано
   [перехід на нативний Server](%%artifact.serverTakeoverRunbookUrl%%).
   PHP 2.x: міграції виконані? `php artisan migrate:status`

### Помилки автентифікації {#auth-failures}

**Перевірте:**
1. `DW_AUTH_DRIVER` відповідає методу клієнта?
2. Токен (або, у PHP 2.x, секрет HMAC) однаковий на Server і клієнті?
3. Є заголовки автентифікації `Authorization: Bearer $TOKEN` чи підпису HMAC?

## Докладніше {#learn-more}

- [Довідник протоколу worker](/docs/polyglot/worker-protocol): повний API worker
- [Перенесення застосунку Laravel у сервісний режим](/docs/laravel-adoption/): перенесення вбудованого Laravel-застосунку або застосунку на v1 на Server
- [Python SDK](/docs/polyglot/python): створення worker Python
- [CLI](/docs/polyglot/cli): інтерфейс командного рядка
- [Репозиторій Server](https://github.com/durable-workflow/server): код, issues, релізи
