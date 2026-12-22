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

### Retention {#retention}

Server використовує retention namespace, щоб вибирати історію закритих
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
політики. Цикл обслуговування Server, який запускається щохвилини, і явні
системні проходи також обробляють придатні виконання. Резервуйте й перевіряйте **до** скорочення.

#### Очищення й захист {#retention-cleanup-and-protections}

`POST /api/system/retention/pass` без `run_ids` вибирає прострочені виконання
за поточною політикою до межі проходу. Перевіряйте `pruned`, `skipped`,
`failed` та причини окремих виконань, щоб відрізнити відбір від видалення.

:::warning Явні run ID обходять перевірку віку

Переданий `run_ids` безпосередньо вибирає закриті виконання,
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
[Процедура довгострокового зберігання](../retention.md#keeping-history-beyond-database-retention)
описує відбір через `CloseTime`, сторінки результатів, зовнішні байти й звірку
перед очищенням. Опублікований API не має операції скасування архівування.
Тому проходи retention Server не можуть згодом видалити архівоване виконання.

Pruning видаляє історію, пов'язані деталі й придатні зовнішні payload.
Подальше збільшення строку їх не поверне.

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

Самостійний контракт невеликого кластера навмисно вузький: 2–3 нативні репліки Server за балансувальником без стану, спільна зовнішня база MySQL або PostgreSQL, спільний том для зовнішніх об’єктів payload і незалежно масштабовані worker. Кожна репліка виконує API та обслуговування, тож немає Redis, worker черги чи планувальника. Замінюйте репліки по одній у межах нативної мінорної лінійки за [контрактом поступового оновлення](/docs/rolling-upgrades) і зупиняйте всі репліки для випуску, що потребує `schema-upgrade`. Кластеризація SQLite, active/active між регіонами й перемикання конкретного провайдера лишаються поза цим контрактом, доки їх не перевірено окремо. Розділ [Невеликі кластерні розгортання](/docs/deployment#small-clustered-deployments) містить повний контракт, а чарт Helm охоплює Kubernetes. Матеріали щодо активного й резервного регіонів у [посібнику самостійного розгортання](/docs/deployment#activepassive-multi-region) є оцінювальним посібником за участю підтримки, а не доведеним самостійним контрактом; кожен кандидатний регіон і далі має починатися з задокументованої форми одного регіону чи невеликого кластера.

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
