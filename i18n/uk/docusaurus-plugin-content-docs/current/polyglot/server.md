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

Server зберігає стан ваших workflow і роздає роботу вашим worker. Це одна
програма, опублікована як образ контейнера, і все вона зберігає в одній базі
даних. Клієнти й worker спілкуються з нею через HTTP мовами
[Go](./go.md), [PHP](./php.md), [Python](./python.md), [Rust](./rust.md),
[TypeScript](./typescript.md) у будь-якому поєднанні.

Якщо ви ще не запускали жодного workflow, почніть зі [швидкого старту](/docs/quickstart/).
Щоб перейти з Laravel-пакета `durable-workflow/workflow`, прочитайте
[Перенесення застосунку Laravel у сервісний режим](/docs/laravel-adoption/). Для
переходу з PHP Server 2.x є сторінка
[Перехід між середовищами виконання](./runtime-migration.md#php-server-2).

## Швидкий початок {#quick-start}

| Що вам потрібно | Що використати |
| --- | --- |
| спробувати на своєму комп’ютері | [SQLite](#published-image--sqlite) |
| Server із PostgreSQL | [PostgreSQL](#published-image-postgresql) |
| Server із MySQL | [MySQL](#published-image-mysql) або [файл Compose](#published-image--compose) |
| production | [посібник із розгортання](/docs/deployment/) |

Під час першого запуску Server створює свої таблиці та namespace `default`. Без
`DW_AUTH_TOKEN` він не запускається. Цей токен надсилають ваші клієнти й worker.
У прикладах нижче це `dev-token`, а Server доступний лише з вашого комп’ютера.

### Опублікований образ і SQLite {#published-image--sqlite}

```bash
docker rm -f durable-workflow-server >/dev/null 2>&1 || true
docker run -d --name durable-workflow-server \
  -p 127.0.0.1:8080:8080 \
  -v durable-workflow-quickstart:/app/database \
  -e DW_AUTH_TOKEN=dev-token \
  %%artifact.serverDockerHubImage%%

until curl -sf http://localhost:8080/api/ready >/dev/null; do sleep 1; done
echo "The Server is ready."
```

База даних — це один файл у томі, тому вона переживе заміну контейнера. Якщо
за хвилину Server ще не готовий, причину покаже
`docker logs durable-workflow-server`.

### Опублікований образ і PostgreSQL {#published-image-postgresql}

```bash
docker network create durable-workflow

docker run -d --name durable-workflow-db --network durable-workflow \
  -v durable-workflow-db:/var/lib/postgresql/data \
  -e POSTGRES_DB=durable_workflow \
  -e POSTGRES_USER=durable_workflow \
  -e POSTGRES_PASSWORD=change-me \
  postgres:17

docker run -d --name durable-workflow-server --network durable-workflow \
  -p 127.0.0.1:8080:8080 \
  -e DW_AUTH_TOKEN=dev-token \
  -e DB_CONNECTION=pgsql \
  -e DB_HOST=durable-workflow-db \
  -e DB_DATABASE=durable_workflow \
  -e DB_USERNAME=durable_workflow \
  -e DB_PASSWORD=change-me \
  %%artifact.serverDockerHubImage%%

until curl -sf http://localhost:8080/api/ready >/dev/null; do sleep 1; done
echo "The Server is ready."
```

Це працює і з PostgreSQL 18, але його образ зберігає дані в іншому місці, тому
вкажіть для нього `-v durable-workflow-db:/var/lib/postgresql`. Щоб використати
наявну базу даних, пропустіть другу команду й задайте свої значення `DB_`.

### Опублікований образ і MySQL {#published-image-mysql}

Виконайте ті самі команди, що й для PostgreSQL, але з цією базою даних і з
`DB_CONNECTION=mysql` для Server:

```bash
docker run -d --name durable-workflow-db --network durable-workflow \
  -v durable-workflow-db:/var/lib/mysql \
  -e MYSQL_DATABASE=durable_workflow \
  -e MYSQL_USER=durable_workflow \
  -e MYSQL_PASSWORD=change-me \
  -e MYSQL_RANDOM_ROOT_PASSWORD=yes \
  mysql:8.4 --log-bin-trust-function-creators=1
```

Server створює у своїй базі даних тригери. Коли MySQL веде бінарний журнал
(MySQL 8 робить це типово), звичайний користувач може створювати тригери лише з
`log_bin_trust_function_creators=1`. Без цього Server під час першого запуску
зупиняється з `native_child_checkpoint_trigger_privilege_required`. Для MySQL у
хмарного провайдера задайте `log_bin_trust_function_creators` у групі параметрів.

### Опублікований образ і Compose {#published-image--compose}

Опублікований файл Compose запускає Server із MySQL 8.0:

```bash
curl -fsSLO %%artifact.serverComposeUrl%%

export %%artifact.serverImageEnv%%
export DW_AUTH_TOKEN=dev-token

docker compose -f docker-compose.published.yml up -d --wait
```

[Посібник із розгортання](/docs/deployment#single-node-production) описує
налаштування для production, резервні копії та оновлення. Перш ніж оновлювати
наявний Server, прочитайте про [оновлення схеми](../deployment.md#native-schema-upgrade-3-10).

### Прибирання {#clean-up}

Ці команди видаляють Server і базу даних із прикладів разом з усіма даними:

```bash
docker rm -f durable-workflow-server durable-workflow-db
docker volume rm -f durable-workflow-quickstart durable-workflow-db
docker network rm -f durable-workflow
```

### Порти {#ports}

| Сервіс | Порт | Призначення |
|---------|------|---------|
| Server API і Waterline | 8080 | Клієнти, worker і вебсторінка. Файл Compose публікує порт на `127.0.0.1` (`SERVER_BIND_ADDRESS`, `SERVER_PORT`) |
| База даних | 3306 або 5432 | У прикладах вище доступна лише з мережі Docker |

## Конфігурація {#configuration}

Server налаштовується змінними середовища. Основні параметри наведені нижче, а
всі параметри `DW_*` для операторів описано в [довіднику конфігурації
Server](/docs/polyglot/server-config-reference).

### База даних {#database}

```bash
DB_CONNECTION=mysql
DB_HOST=mysql
DB_PORT=3306
DB_DATABASE=workflow
DB_USERNAME=workflow
DB_PASSWORD=secret
```

`DB_CONNECTION` — це `sqlite` (типово), `mysql`, `mariadb` або `pgsql`. `DB_PORT`
потрібен, лише якщо ваша база працює на нестандартному порту. Якщо база даних ще
не приймає з’єднань, Server чекає на неї. Версії перелічено на сторінці
[Сумісність баз даних](./database-support.md).

### Автентифікація {#authentication}

Нативний Server використовує автентифікацію за токеном. Спільний
`DW_AUTH_TOKEN` обов’язковий: без нього Server відмовляється запускатися. Поки
це єдиний токен, він має всі повноваження.

```bash
DW_AUTH_DRIVER=token
DW_AUTH_TOKEN=your-secret-token-here
```

Усі запити мають надсилати `Authorization: Bearer your-secret-token-here`.

Для клієнтів із мінімальними повноваженнями додайте токени окремих ролей і
видайте worker та застосункам вужчий токен. Тоді спільний токен діє як токен
admin і не може опитувати черги завдань. Тримайте його в секреті.

```bash
DW_AUTH_DRIVER=token
DW_AUTH_TOKEN=shared-secret
DW_WORKER_TOKEN=worker-secret
DW_OPERATOR_TOKEN=operator-secret
DW_ADMIN_TOKEN=admin-secret
```

Токени worker дають змогу реєструвати worker, опитувати черги завдань, надсилати
heartbeat і завершувати роботу. Токени operator дають змогу запускати workflow,
отримувати їх список, надсилати їм signal, виконувати query та update,
відновлювати, скасовувати, примусово завершувати й архівувати workflow та
спостерігати за ними. Токени admin відкривають адміністративні endpoint,
наприклад керування namespace і строками зберігання історії.

Образ випуску відхиляє `DW_AUTH_DRIVER=none`, який допускав би кожен запит як
адміністратора.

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

Нативний Server 3.30.0 і новіші можуть показати вплив запропонованої політики до того, як вона набуде чинності, а потім застосувати її лише доти, доки цей попередній перегляд залишається чинним. Обидва маршрути вимагають облікових даних admin. `PUT /api/namespaces/{namespace}`, описаний нижче, не змінився. Він і далі активує політику одразу, без плану чи підтвердження, тож наявні клієнти працюють як раніше.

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

Перевірки й оновлення політики виконуються в одній транзакції запису, тож жодна інша зміна політики не може вклинитися між ними. Server відмовляється застосувати план і нічого не змінює, коли:

| Статус і код причини | Пояснення | Наступний крок |
| --- | --- | --- |
| `409 retention_policy_revision_stale` | Namespace змінився після плану. Відповідь містить поточну `policy_revision`. | Запросіть і перегляньте новий план. |
| `409 retention_plan_revision_mismatch` | Надіслана політика не та, яку планували. | Надішліть заплановану політику або спершу сплануйте цю. |
| `422 retention_pruning_confirmation_required` | Пропозиція ретроактивна, а `confirm_retroactive_pruning` не дорівнює `true`. | Перегляньте нові придатні виконання й резервні копії, потім підтвердьте. |
| Помилки валідації `422`, `422 invalid_namespace_definition` | Бракує ревізії, або пропозиція порушує правила оновлення namespace. | Виправте запит і сплануйте знову, якщо пропозиція змінюється. |

Коли план застосовано, відповідь має схему `durable-workflow.v2.retention-apply.v1`. Вона містить `applied_at`, `retroactive`, `confirmed_retroactive_pruning`, `previous_policy` з її `previous_policy_revision` і застосовану `policy` з її новою `policy_revision`. План, що змінює режим чи кількість днів retention, не можна застосувати двічі, бо його застосування змінює ревізію. План, що пропонує поточні режим і кількість днів, залишає політику незмінною, але все одно змінює `updated_at`, через що інші незастосовані плани для namespace можуть застаріти. Повторне застосування приймається, лише якщо збережене `updated_at` не змінилося (у PostgreSQL, MySQL і MariaDB це та сама збережена секунда), і тоді перезаписує ту саму політику. Інакше його відхиляють як застаріле.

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
Щоб повернутися до обмеженого строку, явно вкажіть від 1 до 365 днів.

Перегляньте поточну політику namespace й обмежений список придатних виконань:

```bash
curl -sS "$DURABLE_WORKFLOW_SERVER_URL/api/system/retention?limit=100" \
  -H "Authorization: Bearer $DW_ADMIN_TOKEN" \
  -H "X-Namespace: orders-prod" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2"
```

`cutoff` описує поточне сканування. `expired_run_count` рахує повернуті ID до
`scan_limit`, а не всі виконання, що чекають на очищення. `scan_pressure: true`
означає, що межу досягнуто. Цей запит не видаляє історію.

Оновлення не є попереднім переглядом очищення чи пільговим періодом: звичайні
heartbeat worker уже можуть запустити малий обмежений прохід після зміни
політики. Цикл обслуговування Server, який запускається щохвилини, і явні
системні проходи також обробляють придатні виконання. Резервуйте й перевіряйте **до** скорочення.

#### Очищення й захист {#retention-cleanup-and-protections}

`POST /api/system/retention/pass` без `run_ids` вибирає прострочені виконання
за поточною політикою до межі проходу. Перевіряйте `pruned`, `skipped`,
`failed` та причини окремих виконань, щоб відрізнити відбір від видалення.

:::warning Явно вказані ID виконань обходять перевірку віку

Переданий `run_ids` безпосередньо вибирає закриті виконання, зокрема молодші за
поточний обмежений строк. Server не перевіряє, чи минув їхній строк. Видалення
незворотне, тому перевірте кожне вказане виконання; для звичайного очищення за
віком не передавайте `run_ids`.

:::

Проходи retention пропускають архівовані виконання й namespace з `forever`.
Архів зберігає історію в тій самій базі та не є незалежною резервною копією.
Інші умови, наприклад незавершена робота покинутої activity, теж можуть
блокувати видалення. Перевіряйте причину відповіді, перш ніж вважати виконання
видаленим.

Щоб зберігати записи довше за обмежений строк (від 1 до 365 днів), виберіть між
історією в базі даних і незалежними перевіреними експортами. [Процедура
довгострокового
зберігання](../retention.md#keeping-history-beyond-database-retention) описує
відбір через `CloseTime`, сторінки результатів, зовнішні байти й звірку перед
очищенням. Опублікований API не має операції скасування архівування. Тому
проходи retention Server не можуть згодом видалити архівоване виконання.

Експорт історії зберігає зовнішні посилання, а не незалежні копії їхніх об’єктів. На нативному Server 3.0.3 або новішому `dw workflow:history-archive` (dw 2.13.0 або новіший, облікові дані адміністратора) записує самодостатній перевірений архів. Він містить експорт, точні байти кожного зовнішнього об’єкта, на який посилається експорт, маніфест їхніх дайджестів і квитанцію. Архів залишається придатним для читання після того, як політика зберігання очистить виконання, а також без Server чи його сховища payload. Див. [команди архівів історії](./cli-reference.md#history-archives) і [посібник із формату архіву](https://github.com/durable-workflow/server/blob/main/docs/history-archives.md) Server. Нативний Server 3.30.0 додає лише офлайн-перевірку `durable-workflow-server history-archive verify`. Також відхиляйте вже очищену історію, а не довіряйте ознаці `history_complete`: відомий випадок хибної повноти залишається відкритим у [Workflow #856](https://github.com/durable-workflow/workflow/issues/856).

Очищення видаляє історію, пов'язані деталі й придатні зовнішні payload. Подальше
збільшення строку їх не поверне.

### Namespace {#namespaces}

Нативний Server створює namespace `default` разом зі схемою під час запуску,
а запит без заголовка namespace використовує `default`.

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

Server створює або перевіряє свою схему під час запуску й відмовляється
запускатися з невідомою йому базою даних.

### Можливості Server {#server-capabilities}

```bash
curl http://localhost:8080/api/cluster/info \
  -H "Authorization: Bearer $TOKEN"
```

Повертає ідентичність збірки, прапорці можливостей, маніфести протоколів,
ліміти та дані виявлення для namespace, названого в `X-Namespace` (або в
параметрі запиту `namespace`, інакше `default`). Скорочений вивід:

```json
{
  "version": "3.74.0",
  "implementation": "rust",
  "default_namespace": "default",
  "supported_sdk_versions": {
    "go": ">=1.0.0,<2.0.0",
    "php": ">=3.8.1,<4.0.0",
    "python": ">=2.13.0,<3.0.0",
    "rust": ">=4.10.3,<7.0.0",
    "typescript": ">=0.1.1,<1.0.0",
    "cli": ">=2.0.0,<3.0.0"
  },
  "capabilities": {
    "workflow_tasks": true,
    "signals": true,
    "schedules": true,
    "payload_codecs": ["avro"],
    "response_compression": ["gzip", "deflate"],
    "...": "..."
  },
  "control_plane": { "version": "2", "...": "..." },
  "worker_protocol": {
    "version": "1.20",
    "server_capabilities": { "query_tasks": true, "workflow_updates": true, "...": "..." },
    "...": "..."
  },
  "namespace": { "name": "default", "exists": true, "status": "active", "...": "..." },
  "limits": { "max_payload_bytes": 2097152, "...": "..." },
  "...": "..."
}
```

SDK читають це за вас. Якщо ви пишете власний клієнт:

- Версія Server міститься в `version`. Орієнтуйтеся не на неї, а на
  `control_plane.version`, `worker_protocol.version` і прапорці можливостей.
- Server приймає запити worker з версією протоколу від `1.0` до вказаної в
  `worker_protocol.version`.
- Можливості зі значенням `false` цей Server не має.
- `worker_protocol.server_capabilities.supported_workflow_task_commands`
  перелічує команди, якими можна завершити workflow task.
- Payload завжди в Avro.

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

[Допуск черг завдань](/docs/polyglot/task-queue-admission) пояснює, як
перевірити, чи мають worker вільні слоти, і як виконувати менше завдань
одночасно.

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

Команди черг показують стан допуску workflow, activity і query. З нього видно,
чи бракує worker, чи зайняті всі їхні слоти або чи забагато query в очікуванні.

## Операторський UI (Waterline) {#operator-ui-waterline}

Waterline — це вебсторінка Server. Вона показує список ваших workflow і кожен
крок виконання. Типово її вимкнено. Увімкніть її під час запуску Server:

```dotenv
DW_WATERLINE_ENABLED=true
```

Потім відкрийте `/waterline/` за адресою самого Server, наприклад
`https://server.example.com/waterline/`, і увійдіть із токеном `viewer`,
`operator` або `admin` чи з `DW_AUTH_TOKEN`. Поки Waterline вимкнено, ця адреса
відповідає лише `Invalid or missing authentication token.`

На власному комп’ютері без HTTPS задайте також `DW_WATERLINE_COOKIE_SECURE=false`,
інакше деякі браузери не збережуть вхід. Потім відкрийте
`http://localhost:8080/waterline/`.

`DW_WATERLINE_PATH` переносить сторінку за інший абсолютний шлях. Вона доступна
лише англійською, нічого не завантажує з інших хостів і не надсилає телеметрії.
[Моніторинг](/docs/monitoring#built-in-waterline) описує сесії та проксі.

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
черги збережених невиконаних завдань, чи відсутністю вільних слотів worker.
`GET /api/task-queues` повертає зведення кожної черги, а
`GET /api/task-queues/{taskQueue}` додає `pollers` і `current_leases`.
Обидва надають `stats.approximate_backlog_count`,
`stats.approximate_backlog_age_seconds` і лічильники готовності/lease
`stats.workflow_tasks.*` та `stats.activity_tasks.*`. Детальний маршрут
містить також об'єкт `admission`, з якого автоматизація бачить, чи досягли межі
worker або query. Швидкості надходження й dispatch усього парку містяться в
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

### Long-poll одразу завершується тайм-аутом {#long-poll-connections-timing-out-immediately}

**Перевірте:**
1. Тайм-аут вашого проксі або балансувальника довший за опитування worker? Див.
   [бюджети тайм-аутів](../deployment.md#worker-long-poll-timeout-budgets).

### Помилки з'єднання з базою {#database-connection-errors}

**Перевірте:**
1. Хост і порт бази правильні?
2. Облікові дані чинні?
3. База існує?
4. У журналі Server є `native_child_checkpoint_trigger_privilege_required`? Тоді
   MySQL потребує [ще одного налаштування](#published-image-mysql).
5. Server під час запуску записує в журнал відмову через схему? Він відхиляє
   невідому йому базу даних. Якщо це база Server 2.x, див.
   [Перехід між середовищами виконання](./runtime-migration.md#php-server-2).

### Помилки автентифікації {#auth-failures}

**Перевірте:**
1. `DW_AUTH_DRIVER` відповідає методу клієнта?
2. Токен однаковий на Server і клієнті?
3. Є заголовок автентифікації? `Authorization: Bearer $TOKEN`

## Докладніше {#learn-more}

- [Довідник протоколу worker](/docs/polyglot/worker-protocol): повний API worker
- [Перенесення застосунку Laravel у сервісний режим](/docs/laravel-adoption/): перенесення вбудованого Laravel-застосунку або застосунку на v1 на Server
- [Python SDK](/docs/polyglot/python): створення worker Python
- [CLI](/docs/polyglot/cli): інтерфейс командного рядка
- [Репозиторій Server](https://github.com/durable-workflow/server): код, issues, релізи
