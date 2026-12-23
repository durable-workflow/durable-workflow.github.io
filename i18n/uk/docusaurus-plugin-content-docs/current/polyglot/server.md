---
sidebar_position: 2
title: Встановлення Server
description: Запустіть Durable Workflow Server із SQLite, PostgreSQL або MySQL, задайте його токени й namespace, увімкніть його вебсторінку та розв'яжіть проблеми під час запуску.
tags:
  - server
  - docker
keywords:
  - durable workflow server
  - docker
  - postgresql
  - mysql
---

# Встановлення Server {#server}

Server зберігає стан ваших workflow і роздає роботу вашим worker-ам. Це одна
програма, опублікована як образ контейнера, і все вона зберігає в одній базі
даних.

Якщо ви ще не запускали жодного workflow, почніть зі [Швидкого
старту](/docs/quickstart/). Для production прочитайте [Запуск Server у
production](../deployment.md).

## Запуск {#quick-start}

| Ви хочете | Використайте |
| --- | --- |
| спробувати його на своїй машині | [SQLite](#published-image--sqlite) |
| Server із PostgreSQL | [PostgreSQL](#published-image-postgresql) |
| Server із MySQL | [MySQL](#published-image-mysql) або [файл Compose](#published-image--compose) |

У цих прикладах токен — `dev-token`, а Server доступний лише з вашої власної
машини за адресою `http://localhost:8080`.

### Із SQLite {#published-image--sqlite}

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

База даних — це один файл у томі, тож вона зберігається, коли ви замінюєте
контейнер.

### Із PostgreSQL {#published-image-postgresql}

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

Це працює і з PostgreSQL 18. Його образ тримає дані в іншому місці, тож
використовуйте для нього `-v durable-workflow-db:/var/lib/postgresql`. Щоб
скористатися наявною базою даних, пропустіть другу команду й задайте свої
значення `DB_`.

### Із MySQL {#published-image-mysql}

Використайте команди для PostgreSQL, але з цією базою даних і з
`DB_CONNECTION=mysql` для Server. Якщо ви вже пробували PostgreSQL, спершу
[видаліть її](#clean-up), бо обидва варіанти використовують ті самі імена:

```bash
docker run -d --name durable-workflow-db --network durable-workflow \
  -v durable-workflow-db:/var/lib/mysql \
  -e MYSQL_DATABASE=durable_workflow \
  -e MYSQL_USER=durable_workflow \
  -e MYSQL_PASSWORD=change-me \
  -e MYSQL_RANDOM_ROOT_PASSWORD=yes \
  mysql:8.4 --log-bin-trust-function-creators=1
```

Останнє налаштування потрібне, бо Server створює тригери у своїй базі даних. У
керованій MySQL задайте `log_bin_trust_function_creators` у її групі параметрів.

### Із Compose {#published-image--compose}

Ці команди запускають Server із MySQL:

```bash
curl -fsSLO %%artifact.serverComposeUrl%%

export %%artifact.serverImageEnv%%
export DW_AUTH_TOKEN=dev-token

docker compose -f docker-compose.published.yml up -d --wait
```

### Видалення {#clean-up}

Ці команди видаляють Server і базу даних із цих прикладів разом з усіма даними:

```bash
docker rm -f durable-workflow-server durable-workflow-db
docker volume rm -f durable-workflow-quickstart durable-workflow-db
docker network rm -f durable-workflow
```

## Налаштування {#configuration}

Усі налаштування — це змінні середовища. Більшості інсталяцій потрібні такі:

| Налаштування | Значення |
| --- | --- |
| `DW_AUTH_TOKEN` | Обов'язкове. Токен, який дозволяє все, доки ви не задасте [токени для окремих ролей](#authentication) |
| `DB_CONNECTION` | `sqlite`, `mysql`, `mariadb` або `pgsql` |
| `DB_HOST`, `DB_PORT`, `DB_DATABASE`, `DB_USERNAME`, `DB_PASSWORD` | Ваша база даних |
| `DW_WATERLINE_ENABLED` | `true` вмикає [вебсторінку](#operator-ui-waterline) |
| `DW_HISTORY_RETENTION_DAYS` | Як довго нові namespace зберігають завершені workflow, 30 днів, якщо не задано |

Усі налаштування містить [довідник конфігурації](./server-config-reference.md).

## Токени {#authentication}

Кожен клієнт і кожен worker надсилає токен як `Authorization: Bearer <token>`.
`dw` і SDK для Go, PHP та Python беруть його з `DURABLE_WORKFLOW_AUTH_TOKEN`, а
їхні worker-и спершу перевіряють `DURABLE_WORKFLOW_WORKER_TOKEN`. У Rust і
TypeScript токен передає ваша програма.

Лише з `DW_AUTH_TOKEN` будь-хто може робити все. Перш ніж Server
користуватимуться інші, дайте кожній програмі [лише той токен, який їй
потрібен](../deployment.md#security):

```bash
DW_WORKER_TOKEN=worker-secret      # run tasks
DW_OPERATOR_TOKEN=operator-secret  # start, signal and cancel workflows
DW_ADMIN_TOKEN=admin-secret        # namespaces and settings
```

Щойно ви задасте один із них, з `DW_AUTH_TOKEN` більше не можна запускати
worker-и.

## Namespace {#namespaces}

Namespace відокремлює workflow однієї команди чи застосунку від усіх інших.
Server створює `default`, і все використовує його, якщо ви не вкажете інше. Щоб
мати ще один:

```bash
dw namespace:create production --description="Production workflows" --retention=90
export DURABLE_WORKFLOW_NAMESPACE=production
```

Створіть його, перш ніж ним скористається worker або клієнт, інакше Server
відповість `namespace_not_found`. Докладніше див. [Namespace і
токени](./namespace-auth-workers.md).

## Вебсторінка {#operator-ui-waterline}

Waterline — це вебсторінка Server. Вона показує список ваших workflow і кожен
крок запуску. Увімкніть її, коли запускаєте Server:

```dotenv
DW_WATERLINE_ENABLED=true
```

Потім відкрийте `/waterline/` за адресою Server і ввійдіть з одним із його
токенів.

На власній машині без HTTPS задайте також `DW_WATERLINE_COOKIE_SECURE=false`,
інакше деякі браузери одразу забувають вхід. Тоді сторінка доступна за адресою
`http://localhost:8080/waterline/`. Інші налаштування описує
[Моніторинг](../monitoring.md#built-in-waterline).

## Якщо щось не працює {#troubleshooting}

Спочатку перегляньте журнал Server, наприклад командою
`docker logs durable-workflow-server`.

| Проблема | Причина |
| --- | --- |
| Server зупиняється під час першого запуску з `native_child_checkpoint_trigger_privilege_required` | MySQL потрібне [ще одне налаштування](#published-image-mysql) |
| Він зупиняється з `native_schema_upgrade_required` | База даних від старішої версії. [Оновіть схему](../deployment.md#upgrading) |
| Він зупиняється, бо не впізнає базу даних | База даних від Server 2.x або належить чомусь іншому. Див. [Перехід між середовищами виконання](./runtime-migration.md#php-server-2) |
| На кожен запит надходить 401 | Токена немає або він не збігається з токеном Server |
| Worker отримує 403 | Він використовує `DW_AUTH_TOKEN`, хоча ви задали один із [токенів для окремих ролей](#authentication) |
| Workflow не починає виконуватися | Жоден worker не слухає його чергу завдань. Порівняйте чергу в `dw workflow:list` із `dw worker:list` |
| Worker-и час від часу повідомляють про 502 або 504 | [Проксі](../deployment.md#worker-long-poll-timeout-budgets) зарано закриває їхні запити |
