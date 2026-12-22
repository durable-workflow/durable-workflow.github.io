---
sidebar_position: 3
title: Довідник API Server
description: HTTP довідник endpoint площини керування, worker, namespace, сховища, schedule і системних операцій Durable Workflow Server.
tags:
  - server
  - API
  - reference
  - control-plane
keywords:
  - API Durable Workflow Server
  - заголовок версії control-plane
  - endpoint протоколу worker
  - API зовнішнього сховища payload
---

# Довідник API Server {#server-api-reference}

Самостійний Server надає версіонований HTTP+JSON API. Використовуйте цей довідник
для SDK, скриптів, адаптерів bridge та операторських інструкцій, які звертаються
безпосередньо до Server. Розгортання й конфігурацію описано в
[посібнику Server](/docs/polyglot/server), а виклики `dw` в оболонці в
[довіднику команд CLI](/docs/polyglot/cli-reference).

## Заголовки й версіонування {#headers-and-versioning}

Усі автентифіковані запити використовують bearer token, якщо Server
не налаштований на інший драйвер автентифікації:

```http
Authorization: Bearer <token>
X-Namespace: default
Content-Type: application/json
Accept: application/json
```

Маршрути площини керування вимагають:

```http
X-Durable-Workflow-Control-Plane-Version: 2
```

Маршрути площини worker вимагають:

```http
X-Durable-Workflow-Protocol-Version: 1.0
```

Server публікує підтримувані версії та машиночитані контракти через
`GET /api/cluster/info`. Клієнти мають визначати версії там перед запуском
тривалої автоматизації. Відсутня чи непідтримувана версія control-plane
відхиляється з іменованою причиною, наприклад `missing_control_plane_version`
чи `unsupported_control_plane_version`.

Для перевірки, генерації коду й контролю відхилень використовуйте нормативний
каталог [специфікацій протоколів платформи](/docs/platform-protocol-specs).
Він посилається на OpenAPI площини керування, OpenAPI й AsyncAPI протоколу
worker, JSON Schema `cluster_info` та суміжні схеми історії, Waterline
і repair/actionability.

## Виявлення й здоров'я {#discovery-and-health}

Ці маршрути використовують балансувальники, початкове налаштування SDK
та перевірки сумісності.

| Метод | Шлях | Автентифікація | Призначення |
| --- | --- | --- | --- |
| `GET` | `/api/health` | ні | Перевірка життя: `status` і перевірка бази даних. |
| `GET` | `/api/ready` | ні | Перевірка готовності: `status` і перевірки бази даних, які його визначають. |
| `GET` | `/api/cluster/info` | так | Ідентичність Server, діапазони SDK, контракти control-plane і worker, кодеки payload, ліміти та можливості функцій. |

Приклад:

<!-- docs-example id="server.cluster-info.curl" -->
```bash
curl -sS "$DURABLE_WORKFLOW_SERVER_URL/api/cluster/info" \
  -H "Authorization: Bearer $DURABLE_WORKFLOW_AUTH_TOKEN" \
  -H "X-Namespace: default" | jq '.control_plane.version, .worker_protocol.version'
```

`/api/cluster/info` навмисно не вимагає заголовка версії control-plane,
адже саме цей endpoint оголошує підтримувані версії. Про те, як ухвалити рішення за відповіддю, див.
[Як дізнатися, що підтримує Server](./discover-server-support.md).

:::note PHP Server 2.x
Решта цього розділу описує PHP Server 2.x. Нативний Server 3.x не надсилає
`topology`, `coordination_health`, `checks.migrations` чи `checks.workflow_v2` і
ніколи не відповідає `topology_role_unavailable`.
:::

### Публічне зведення топології {#public-topology-summary}

`GET /api/health` і `GET /api/ready` повертають об'єкт верхнього рівня
`topology` за контрактом зведення здоров'я. Він визначає вузол, який відповів
на probe, до успішної автентифікації control-plane, визначення namespace
чи повного виявлення `/api/cluster/info`.

Публічне зведення завжди містить:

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
matching. `poll_batch_cap` задає максимальну кількість готових рядків на poll,
`availability_ceiling_seconds` є допуском `available_at` між бекендами для
нових готових завдань за розбіжності часових позначок менш ніж секунду,
`wake_signal_ttl_seconds` є типовим TTL сигналу `CacheLongPollWakeStore`,
а `workflow_task_lease_seconds` і `activity_task_lease_seconds` є типовими
тривалостями lease завдань workflow і activity. Зменшення цих значень є зміною
протоколу, адже worker і сторонні інструменти читають їх як авторитетний
контракт matching. Перейменування поля також порушує протокол.

`/api/ready` повертає той самий `topology`, навіть якщо загальний `status`
дорівнює `not_ready`. Probe можуть розрізняти відповіді `server_http_node`,
`scheduler_node`, `matching_node`, `execution_node` за активних перешкод bootstrap.

Приклад:

<!-- docs-example id="server.health.topology.curl" -->
```bash
curl -sS "$DURABLE_WORKFLOW_SERVER_URL/api/health" | jq '{
  status,
  topology: {
    schema: .topology.schema,
    version: .topology.version,
    current_shape: .topology.current_shape,
    current_process_class: .topology.current_process_class,
    current_roles: .topology.current_roles,
    execution_mode: .topology.execution_mode,
    matching_role: .topology.matching_role
  }
}'
```

### Перешкоди готовності {#readiness-blockers}

`GET /api/ready` повертає `status` і машиночитані `checks`.
Дві перевірки визначають безпечність оцінювання розгортання Server:

- `checks.migrations` є перевіркою bootstrap і міграцій. Вона публікує
  `repository_exists`, `pending_migrations`, `adoptable_migrations`,
  `blocking_migrations`, `missing_tables`, `operator_surface`, `readiness_contract`.
- `adoptable_migrations` означає, що наявним таблицям workflow потрібне лише
  прийняття історії міграцій. Server залишається готовим зі `status: "warning"`,
  щоб оператор запланував прийняття до наступного проходу міграцій.
- `blocking_migrations` означає, що записи міграцій безпечного розгортання ще
  потрібні. Server відхиляє роботу зі `status: "pending"` і `remediation`,
  замість удавати актуальність парку.
- `operator_surface.available` і `operator_surface.required_tables` показують,
  чи операторська поверхня v2 має потрібні надійні таблиці після запуску.
- `readiness_contract.version` фіксує ревізію контракту інсталяції й прийняття,
  яку мають очікувати скрипти під час читання готовності.
- `checks.workflow_v2` відображає висновок для всіх namespace. За відсутніх
  передумов готовності повертає `status: "blocked"`, `blocked_by`, `message`
  і `remediation`, замість повідомляти про здоровий парк.

Приклад:

<!-- docs-example id="server.ready.blockers.curl" -->
```bash
curl -sS "$DURABLE_WORKFLOW_SERVER_URL/api/ready" | jq '{
  status,
  migrations: {
    status: .checks.migrations.status,
    adoptable_migrations: .checks.migrations.adoptable_migrations,
    blocking_migrations: (.checks.migrations.blocking_migrations | map(.migration)),
    missing_tables: .checks.migrations.missing_tables,
    operator_surface: .checks.migrations.operator_surface,
    readiness_contract: .checks.migrations.readiness_contract
  },
  workflow_v2: {
    status: .checks.workflow_v2.status,
    blocked_by: .checks.workflow_v2.blocked_by,
    remediation: .checks.workflow_v2.remediation
  }
}'
```

### Маніфест топології кластера {#cluster-topology-manifest}

`/api/cluster/info` також повертає маніфест `topology` вузла зі схемою
`durable-workflow.v2.role-topology`. Це підтримуваний спосіб визначити
поточну форму `standalone_server`, `embedded` чи `split_control_execution`,
ролі вузла та очікування Server від `matching_role`, `shape_assignments`,
`authority_boundaries`, `failure_domains`, `scaling_boundaries`, `migration_path`.
Відповідь також публікує поточний стан безпечності розгортання цього вузла.

Читайте маніфест так:

- `topology.current_shape`, `topology.current_process_class`,
  `topology.current_roles`, `topology.execution_mode` визначають фактичну
  форму ролей вузла. Це опис вузла, що відповідає, а не всього парку.
- `topology.role_vocabulary` є фіксованим переліком допустимих ролей v2.
- `topology.matching_role.queue_wake_enabled`, `topology.matching_role.shape`,
  `topology.matching_role.wake_owner`, `topology.matching_role.task_dispatch_mode`,
  `topology.matching_role.partition_primitives`, `topology.matching_role.backpressure_model`
  показують, чи широкий пошук готових завдань працює у worker або окремим
  проходом matching, хто ним володіє, сталі осі маршрутизації та поточну межу допуску v2.
- `topology.matching_role.discovery_limits` публікує числовий контракт:
  `poll_batch_cap`, `availability_ceiling_seconds`, `wake_signal_ttl_seconds`,
  `workflow_task_lease_seconds`, `activity_task_lease_seconds`. Перевіряйте
  відповідність розгортання цим значенням. Пакет надає ті самі ідентифікатори
  в `dw server:info`, знімку метрик оператора й здоров'ї namespace.
- `topology.role_catalog` і `topology.authority_surfaces` зіставляють ролі
  з інтерфейсами, надійними записами й шляхами читання для автоматизації вузла.
- `topology.shape_assignments` є машиночитаним переліком класів процесів
  кожної форми. Порівнюйте поточний набір ролей із ним для визначення класу вузла.
- `topology.supported_topologies` узагальнює підтримувані сімейства розгортання
  та потрібні їм класи вузлів.
- `coordination_health` узагальнює ризик розгортання й сумісності всього парку.
  Окрім `status` і `http_status`, може містити `blocked_by`, `message`,
  `remediation`, якщо оцінювання заблоковане міграціями чи доступністю бази.
- `coordination_health.checks[]` завжди містить зафіксований `activity_path`
  поруч із `worker_compatibility`, `task_transport`, `routing_health`,
  `durable_resume_paths` і перевірками проєкцій/планувальника. Це відповідник
  `task_transport` для activity: він показує минулі дедлайни schedule-to-start,
  start-to-close, schedule-to-close чи heartbeat без застосування тайм-ауту
  (`timeout_overdue`, `oldest_timeout_overdue_at`, `max_timeout_overdue_age_ms`)
  та тривалий backlog retry (`retrying`, `oldest_retrying_started_at`,
  `max_retrying_age_ms`). Перейменування перевірки є зміною протоколу.
- `coordination_health.routing_drains` узагальнює draining групи build-id
  namespace і черг. `queues_with_drains` і записи `build_ids` показують,
  де трафік навмисно не направляється до draining worker.
- `execution_mode` розрізняє вбудоване `local_queue_worker` і виконання
  через протокол `remote_worker_protocol`.
- `split_control_execution` є підтримуваною топологією продукту, а не окремим
  серверним продуктом чи іншим API.

Приклад:

<!-- docs-example id="server.cluster-info.topology.curl" -->
```bash
curl -sS "$DURABLE_WORKFLOW_SERVER_URL/api/cluster/info" \
  -H "Authorization: Bearer $DURABLE_WORKFLOW_AUTH_TOKEN" \
  -H "X-Namespace: default" \
  | jq '{
    current_shape: .topology.current_shape,
    current_roles: .topology.current_roles,
    execution_mode: .topology.execution_mode,
    matching_role: .topology.matching_role,
    coordination_health: {
      status: .coordination_health.status,
      http_status: .coordination_health.http_status,
      blocked_by: .coordination_health.blocked_by,
      queues_with_drains: .coordination_health.routing_drains.queues_with_drains
    }
  }'
```

Поняття цих полів, словник ролей і шлях міграції описані в
[топології ролей Server](/docs/polyglot/server-role-topology).

### Відмова неправильному вузлу топології {#wrong-node-topology-rejections}

Автентифіковані маршрути відхиляють запит, якщо вузол не має HTTP поверхні
керування цього endpoint. Перевірка працює після перевірки ролі й версії
протоколу, але до визначення namespace, тому не розкриває його існування.

У такому разі Server повертає `503` із `reason: "topology_role_unavailable"` та:

- `current_shape`: оголошена форма топології вузла.
- `current_process_class`: оголошений клас, наприклад `scheduler_node` чи `execution_node`.
- `current_roles`: фактично наявні ролі вузла.
- `required_roles`: потрібні endpoint ролі маршруту.
- `missing_roles`: відсутня на вузлі підмножина `required_roles`.

Маршрути control-plane повертають цей payload в обгортці площини керування.
Маршрути worker повертають ті самі поля в обгортці протоколу worker і
зберігають звичайний заголовок версії worker.

Приклад відповіді `GET /api/workflows` від вузла лише з планувальником:

```json
{
  "reason": "topology_role_unavailable",
  "message": "This node does not host the topology roles required for this endpoint.",
  "current_shape": "standalone_server",
  "current_process_class": "scheduler_node",
  "current_roles": ["scheduler"],
  "required_roles": ["api_ingress", "control_plane"],
  "missing_roles": ["api_ingress", "control_plane"]
}
```

`GET /api/health`, `GET /api/ready` та автентифікований `GET /api/cluster/info`
залишаються доступними для перевірки життя й виявлення навіть без поточної
HTTP поверхні керування на вузлі.

### Перевірка bootstrap workflow {#workflow-bootstrap-gate}

Автентифіковані маршрути зміни чи обслуговування трафіку workflow v2 також
відхиляють запити, коли `checks.workflow_v2.status` на вузлі має значення `blocked`.
Перевірка працює після ролі й версії протоколу, але до namespace, тому запит
під час заблокованого розгортання не дізнається про існування namespace.

У такому разі Server повертає `503` із `reason: "workflow_v2_blocked"` та:

- `blocked_by`: впорядкований перелік попередніх перешкод готовності,
  наприклад `migrations`, що заважають безпечному обслуговуванню v2.
- `remediation`: коротка інструкція усунення перешкод для оператора,
  відображена з `/api/ready` поля `checks.workflow_v2.remediation`.

Сімейства маршрутів із перевіркою bootstrap:

- **Запуск і зміна workflow:** усі маршрути `/api/workflows` груп запуску,
  опису, команд і команд вибраного виконання, наприклад `POST /api/workflows`,
  `POST /api/workflows/{workflowId}/signal/{signalName}`,
  `POST /api/workflows/{workflowId}/runs/{runId}/cancel`.
- **Зміна schedule:** `POST /api/schedules`, `PUT /api/schedules/{scheduleId}`,
  `DELETE /api/schedules/{scheduleId}`, `POST /api/schedules/{scheduleId}/pause`,
  `POST /api/schedules/{scheduleId}/resume`, `POST /api/schedules/{scheduleId}/trigger`,
  `POST /api/schedules/{scheduleId}/backfill`.
- **Адаптери bridge:** `POST /api/bridge-adapters/webhook/{adapter}`.
- **Протокол worker:** усі маршрути `/api/worker` і `/api/worker/*`, включно
  з register, heartbeat і poll/complete/fail/heartbeat завдань workflow, query й activity.

**Читання** schedule навмисно виключене для перевірки стану під час відновлення.
`GET /api/schedules`, `GET /api/schedules/{scheduleId}` і
`GET /api/schedules/{scheduleId}/history` працюють за блокування інших маршрутів.

Control-plane повертає payload в обгортці площини керування із заголовком
`X-Durable-Workflow-Control-Plane-Version`. Worker повертає ті самі `reason`,
`blocked_by`, `remediation` в обгортці worker із заголовком
`X-Durable-Workflow-Protocol-Version`, щоб worker використовував машинну
причину замість висновків про чергу лише з `503`.

Приклад відповіді `POST /api/workflows` за відсутньої міграції безпечності розгортання:

```json
{
  "reason": "workflow_v2_blocked",
  "message": "This node is not ready to serve workflow v2 traffic until bootstrap blockers are cleared.",
  "blocked_by": ["migrations"],
  "remediation": "Restore database connectivity and migrate the workflow tables before relying on workflow v2 rollout-safety health."
}
```

Той самий payload повертається в обгортці worker для `/api/worker/*`.
SDK worker можуть перевіряти `reason` і повторювати спроби після усунення перешкоди.

### Системне здоров'я namespace {#namespace-scoped-system-health}

`GET /api/system/health` є автентифікованою поверхнею безпечності розгортання
й координації одного namespace. Вимагає admin і
`X-Durable-Workflow-Control-Plane-Version: 2`, визначає namespace за
звичайними правилами запиту control-plane й повертає точний оцінений
namespace та поточний знімок `health`:

<!-- docs-example id="server.system-health.curl" -->
```bash
curl -sS "$DURABLE_WORKFLOW_SERVER_URL/api/system/health" \
  -H "Authorization: Bearer $DW_ADMIN_TOKEN" \
  -H "X-Namespace: orders-prod" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  | jq '{namespace, status: .health.status, healthy: .health.healthy}'
```

Тлумачте payload так:

- `namespace`: namespace, чий стан розгортання/координації оцінено.
- `health.status` і `health.healthy`: загальний машиночитаний висновок здоров'я namespace.
- `health.checks` і `health.categories`: готовність, сумісність, проєкції й координація поверхонь.
- `health.operator_metrics`: поточні метрики черг, worker і repair namespace в тому самому знімку.
- `health.structural_limits`: фактичні структурні межі й пов'язана діагностика namespace.

## Площина керування workflow {#workflow-control-plane}

Маршрути workflow належать операторам і площині керування. Вони вимагають
ролі operator чи admin та `X-Durable-Workflow-Control-Plane-Version: 2`.

| Метод | Шлях | Призначення |
| --- | --- | --- |
| `GET` | `/api/workflows` | Показати запуски workflow в namespace зі станом, типом, query видимості, `page_size` і `next_page_token`. |
| `POST` | `/api/workflows` | Запустити екземпляр workflow. |
| `GET` | `/api/workflows/{workflowId}` | Описати поточне виконання ID workflow. |
| `GET` | `/api/workflows/{workflowId}/debug` | Повернути обмежену діагностику застряглого виконання. |
| `GET` | `/api/workflows/{workflowId}/runs` | Показати виконання ID workflow. |
| `GET` | `/api/workflows/{workflowId}/runs/{runId}` | Описати конкретне виконання. |
| `GET` | `/api/workflows/{workflowId}/runs/{runId}/debug` | Повернути обмежену діагностику вибраного виконання. |
| `GET` | `/api/workflows/{workflowId}/runs/{runId}/history` | Прочитати події історії сторінками. |
| `GET` | `/api/workflows/{workflowId}/runs/{runId}/history/export` | Експортувати архівний набір replay виконання. |

Поля, типізовані порівняння, лапки, пріоритет, помилки й приклади пагінації описує [мова запитів видимості](./visibility-query-language.md). Ця граматика списків відрізняється від іменованих query-обробників workflow і фільтрів списку schedule.

Запити запуску використовують незалежну від мови форму control-plane:

<!-- docs-example id="server.workflow-start.curl" -->
```bash
curl -sS -X POST "$DURABLE_WORKFLOW_SERVER_URL/api/workflows" \
  -H "Authorization: Bearer $DURABLE_WORKFLOW_AUTH_TOKEN" \
  -H "X-Namespace: default" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{
    "workflow_type": "orders.fulfillment",
    "workflow_id": "order-1001",
    "task_queue": "orders",
    "input": ["order-1001"],
    "memo": {"source": "api-reference"},
    "search_attributes": {"CustomerId": "cust-42"},
    "duplicate_policy": "fail"
  }'
```

`duplicate_policy` приймає лише `fail` та `use-existing`. Якщо поле пропущено
або передано `null`, використовується `fail`. Обидві політики створюють запуск,
якщо ідентифікатор workflow ще не використовувався.

| Політика | Активний запуск уже існує | Наявний запуск уже закрито |
| --- | --- | --- |
| `fail` (типово) | Відхилити повторний старт. | Відхилити повторний старт. |
| `use-existing` | Повернути наявний запуск у стані pending, running або waiting, не створюючи нового. | Відхилити повторний старт. |

Жодна політика не відкриває закритий запуск повторно. Для нового виконання
використовуйте новий ідентифікатор workflow. `reject` не є допустимим значенням
і спричиняє відповідь HTTP 422.

### Команди workflow {#workflow-commands}

Server також надає кооперативні маршрути `request-cancellation`.
[Кооперативне скасування](/docs/polyglot/cancellation/) описує контракт
обмеженого очищення й вимоги worker.

Команди екземпляра діють на поточне виконання ID workflow:

| Метод | Шлях | Призначення |
| --- | --- | --- |
| `POST` | `/api/workflows/{workflowId}/signal/{signalName}` | Надіслати signal. |
| `POST` | `/api/workflows/{workflowId}/query/{queryName}` | Виконати query лише для читання. |
| `POST` | `/api/workflows/{workflowId}/update/{updateName}` | Подати чи виконати update. |
| `POST` | `/api/workflows/{workflowId}/cancel` | Негайно закрити виконання як скасоване без продовження очищення workflow. |
| `POST` | `/api/workflows/{workflowId}/terminate` | Примусово завершити. |
| `POST` | `/api/workflows/{workflowId}/repair` | Попросити Server виправити застряглий стан, придатний до retry. |
| `POST` | `/api/workflows/{workflowId}/archive` | Архівувати закрите виконання workflow. |

Команди вибраного виконання явно відхиляють історичне чи неправильне виконання:

| Метод | Шлях | Призначення |
| --- | --- | --- |
| `POST` | `/api/workflows/{workflowId}/runs/{runId}/signal/{signalName}` | Надіслати signal лише для поточного вибраного виконання. |
| `POST` | `/api/workflows/{workflowId}/runs/{runId}/query/{queryName}` | Виконати query вибраного виконання. |
| `POST` | `/api/workflows/{workflowId}/runs/{runId}/update/{updateName}` | Подати чи виконати update лише для поточного вибраного виконання. |
| `POST` | `/api/workflows/{workflowId}/runs/{runId}/cancel` | Скасувати лише поточне вибране виконання. |
| `POST` | `/api/workflows/{workflowId}/runs/{runId}/terminate` | Примусово завершити лише поточне вибране виконання. |
| `POST` | `/api/workflows/{workflowId}/runs/{runId}/repair` | Виправити лише поточне вибране виконання. |
| `POST` | `/api/workflows/{workflowId}/runs/{runId}/redrive` | Запустити redrive для вибраного невдалого запуску: стартує наступник, який повторно використовує завершені кроки. Запуск, для якого вже зроблено redrive, повертає наявного наступника, а `request_id`, уже використаний для іншого redrive, відхиляється. Відмова повертає `reason`. Див. [Redrive невдалого запуску](../failures-and-recovery.md#redrive). |
| `POST` | `/api/workflows/{workflowId}/runs/{runId}/archive` | Архівувати лише поточне й закрите вибране виконання. |

### Тіла запитів signal, query і update {#command-request-bodies}

Маршрути signal, query і update приймають один об'єкт JSON. Native Server читає
ці члени й ігнорує будь-які інші:

| Член | Signal | Query | Update | Значення |
| --- | --- | --- | --- | --- |
| `input` | так | так | так | Аргументи, описані нижче. Відсутнє значення, `null` або порожнє значення означає відсутність аргументів. |
| `request_id` | так | ні | так | [Ключ команди](#command-keys): рядок до 255 символів. Ключ, що починається з `dw-bridge:` у будь-якому регістрі, відхиляється з `422`. |
| `wait_for` | ні | ні | так | `accepted` або `completed`. |
| `wait_timeout_seconds` | ні | ні | так | Ціле число від 1 до 60: скільки виклик чекає на `wait_for`. |
| `dry_run` | так | ні | ні | `true` відхиляється з `501` і `reason: "signal_dry_run_unavailable"`, і нічого не записується. |

`input` має одну з таких форм:

- **Список JSON позиційних аргументів.** Server кодує кожен елемент як
  значення Avro: ціле число JSON стає `long`, число з дробовою частиною —
  `double`, масив — списком, а об'єкт — мапою з рядковими ключами. Звичайний
  JSON не може виразити bytes.
- **Об'єкт JSON, що не є конвертом.** Значення його членів — це позиційні
  аргументи в порядку документа.
- **Avro-конверт** `{"codec": "avro", "blob": "<base64>"}`, чиє Value є
  списком аргументів. Використовуйте його для bytes або для значень, які ви
  закодували самостійно.
- **Конверт Avro JSON** `{"codec": "avro-json", "value": …}` на маршрутах,
  для яких `GET /api/cluster/info` оголошує член вхідних даних Avro JSON. Див.
  [Workers з Avro JSON і строгі workers лише з JSON](./avro-json-workers.md).
- **Посилання runtime на зовнішній payload**, описане нижче, для аргументів,
  що перевищують поріг зовнішнього payload у namespace.

```json
{
  "input": ["Ada"],
  "request_id": "approve-order-1042"
}
```

Update також відхиляє застарілий член `wait_policy` з `422`. Зовнішній
HTTP-документ є JSON, але Server зберігає кожен аргумент як значення Avro.
`arguments` і `idempotency_key` не є членами цих тіл; Server їх ігнорує.

### Ключі команд signal і update {#command-keys}

`request_id` у тілі запиту signal або update є ключем команди в екземплярі
workflow. Native Server 3.9.2 і новіші застосовують цей контракт і оголошують
його як `capabilities.command_request_keys` у `GET /api/cluster/info`. Заголовки
`X-Request-Id` і `X-Correlation-Id` слугують лише для кореляції. Запит без
`request_id` у тілі завжди є новою командою.

- **Той самий намір.** Повтор із тим самим ключем, операцією, назвою,
  типізованими аргументами та ціллю-запуском повертає початкову квитанцію й
  нічого не записує. Квитанція зберігає початкові `command_id`, `run_id` і, для
  update, `update_id`, а також містить `retained: true` та
  `intent_verified: true`. Нове приймання повідомляє `retained: false`. Server
  знаходить квитанцію до перевірки запуску, тому повтор після того, як запуск
  закрився або перейшов до нового виконання через continue-as-new, усе одно її
  отримує. Типізовані значення порівнюються точно: `1`, `1.0` і `"1"`
  відрізняються, а порядок ключів у мапі не має значення.
- **Інший намір.** Той самий ключ з іншою назвою, аргументами чи
  ціллю-запуском відхиляється з `409`, `reason: "request_id_conflict"` і
  `outcome: "rejected_request_id_conflict"`. `retained_command_id` називає
  початкову команду, а `conflict` перелічує частини, що відрізняються (`name`,
  `arguments` або `target_or_arguments`). Нічого не записується, і ключ зберігає
  свою початкову квитанцію. Ніколи не надсилайте такий запит повторно без змін:
  надішліть початкові вхідні дані, щоб прочитати квитанцію, або використайте
  новий ключ для нових вхідних даних.
- **Неоднозначний ключ.** Ключ, що збігається з legacy-ідентичністю збереженої
  команди, яку Server не може безпечно вибрати, відхиляється з `409`,
  `reason: "request_id_ambiguous"` і `retryable: false`. Приклади: сирий
  legacy-ключ, схожий на хешований токен іншого ключа, або ключі, що
  відрізняються лише регістром, у базі даних, нечутливій до регістру. Нічого не
  записується, і жодну квитанцію не вибрано. Перевірте початкову команду в
  історії workflow, перш ніж надсилати вхідні дані з новим ключем.
- **Legacy-квитанція.** Команда, прийнята до того, як Server почав записувати
  намір, читається як `retained: true` з `intent_verified: false`, якщо ключ,
  назва та будь-яка явна ціль-запуск збігаються. Це початкове приймання, а не
  доказ того, що аргументи цього повтору з ним збігаються.
- **Формат ключа.** Ключі мають довжину від 1 до 255 символів Unicode, є
  непрозорими й чутливими до регістру, без нормалізації. Порожні або довші
  ключі відхиляються без приймання.
- **Строк дії.** Відхилений signal, наприклад із `run_not_active`, не резервує
  свій ключ. Ключ діє, доки зберігається його команда. Коли політика зберігання
  видаляє подробиці запуску, пізніший запит із цим ключем стає новою командою.

До 3.9.0 повторний ключ signal записував другий signal, а update, повторений зі
зміненими аргументами, повертав початкову квитанцію.

Офіційні клієнти вибирають або генерують ключ до надсилання, тому ключ
переживає втрату відповіді:

| Клієнт | Як передати ключ | Відмови |
| --- | --- | --- |
| Go SDK 1.0.0+ | `client.SignalWithRequestID()` і `client.PrepareSignal()` приймають ключ; `client.Signal()` не надсилає жодного. `UpdateOptions.RequestID` у `client.StartUpdate()` і `client.PrepareUpdate()`. Інакше `StartUpdate()` генерує один ключ `sdk-go-update-…` на виклик. | `*client.Error` з `Code` `request_id_conflict` чи `request_id_ambiguous`. `*client.UpdateRequestError` зберігає `RequestID` update. |
| PHP SDK 3.17.0+ | Аргумент `requestId` у `Client::signalWorkflow()`, `updateWorkflow()` і `updateWorkflowReceipt()` або в методах handle `signal()` і `update()`. Інакше — один ключ `sdk-php-signal-…` чи `sdk-php-update-…` на виклик. | `SignalFailed` або `UpdateFailed`: `isRequestIdConflict()` з `conflict()` і `retainedCommandId()`; `isRequestIdAmbiguous()` з PHP SDK 3.21.0 |
| Python SDK 2.19.1+ | `request_id=` у `Client.signal_workflow()`, `update_workflow()`, `handle.signal()` і `handle.update()`. Інакше — один ключ `sdk-python-signal-…` чи `sdk-python-update-…` на виклик. | `SignalFailed` або `UpdateFailed` з `reason` `request_id_conflict` чи `request_id_ambiguous`, а також `request_id` і `details` |
| Rust SDK 4.20.0+ | `Client::signal_workflow_with_request_id()`, `update_workflow()`, `update_workflow_receipt()` і відповідні методи `WorkflowHandle`. `Client::generate_signal_request_id()` і `generate_update_request_id()` повертають ключ заздалегідь. | `Error::request_id_conflict()` і `Error::request_id_ambiguous()` |
| TypeScript SDK 0.1.1+ | `requestId` в параметрах `handle.update()`, `client.signalWithStart()` і, починаючи з 0.2.0, `handle.signalWithOptions()`. Інакше один ключ `sdk-typescript-…` на виклик. До 0.2.0 `handle.signal()` не надсилає жодного. | `ServerError` з `reason` `request_id_conflict` або `request_id_ambiguous` |
| CLI 2.11.0+ | `--request-id` у `workflow:signal` і `workflow:update`. Інакше — один ключ `cli-signal-…` чи `cli-update-…` на виклик. | Код виходу `9` для `request_id_conflict` і `10` для `request_id_ambiguous` |

Go, PHP, Rust, TypeScript і CLI надсилають кожен signal або update один раз і ніколи не
повторюють його самостійно. Політика транспортних повторів Python повторно
надсилає той самий ключ. Згенерований ключ існує лише в межах цього виклику,
тому зберігайте власний ключ, якщо повтор має пережити перезапуск процесу.
Повторюйте з тим самим ключем і тими самими вхідними даними:

```php
use DurableWorkflow\Exception\SignalFailed;

try {
    $receipt = $client->signalWorkflow('order-123', 'approve', ['Grace'], requestId: 'approve-order-123');
} catch (SignalFailed $failed) {
    if (!$failed->isRequestIdConflict() && !$failed->isRequestIdAmbiguous()) {
        throw $failed; // Retry a transport failure with $failed->requestId().
    }
    // Nothing was recorded. Don't resend unchanged.
}
```

```python
from durable_workflow.errors import SignalFailed

try:
    receipt = await client.signal_workflow(
        "order-123", "approve", args=["Grace"], request_id="approve-order-123",
    )
except SignalFailed as failed:
    if failed.reason not in ("request_id_conflict", "request_id_ambiguous"):
        raise  # Retry a transport failure with failed.request_id.
    # Nothing was recorded. Don't resend unchanged.
```

```rust
let request_id = durable_workflow::Client::generate_update_request_id();
// Save request_id with your operation record before sending.
match client
    .update_workflow_receipt("order-123", "mark-ready", [true], Some(request_id.as_str()))
    .await
{
    Ok(receipt) if receipt["intent_verified"] == false => {
        // A legacy receipt: the original update, not a verified match.
    }
    Ok(receipt) => println!("update {}", receipt["update_id"]),
    Err(error) if error.is_request_id_conflict() || error.is_request_id_ambiguous() => {
        // Nothing was recorded. Don't resend unchanged.
    }
    Err(error) => return Err(error), // Retry a transport failure with request_id.
}
```

```bash
dw workflow:signal order-123 approve --input='["Grace"]' --request-id=approve-order-123
```

Для збереженої квитанції CLI виводить `Retained: yes`. Починаючи з CLI 2.11.0,
для legacy-квитанції виводиться
`Intent Verified: no (legacy receipt; the Server did not compare this command's intent with it)`.
Ключ команди приймає signal або update один раз. Він не робить ефекти activity
у workflow одноразовими, тому зберігайте ідемпотентність застосунку для
зовнішніх ефектів.

### Native redrive спрацьованих timer і годинники replay {#native-redrive-timers}

:::note Доступно з native Server 3.11.0

Native Server [3.11.0](https://github.com/durable-workflow/server/releases/tag/3.11.0) приймає завершені прості timer і записує описані в цьому розділі годинники replay. Попередні native-релізи відхиляють спрацьовані timer з `unsupported_history`.

:::

Для інакше придатного запуску, який завершився помилкою в activity, новий код приймає простий timer, завершений перед помилкою. Його унікальний крок повинен містити рівно одну впорядковану пару `TimerScheduled` / `TimerFired` з однаковим початковим `timer_id`. Наступник записує пару з одним новим спільним timer ID, не створює timer-рядка чи timer-завдання й продовжує з activity, що зазнала помилки, без повторного очікування timer. Початкова історія не змінюється.

Повторно використаний `TimerFired` називає безпосереднього попередника в `reused_from_run_id`. Його `reused_recorded_at` зберігає початковий час timer-події під час повторних redrive. Повторно використані activity та маркери також зберігають усю доступну дробову точність при першому записі fallback-годинника. Початковий якір replay походить зі збереженого часу початку вихідного запуску й передається в `replayed_started_at`; спожиті кроки використовують авторитетний час своїх подій. Повторні redrive зберігають уже записані часові рядки й наявний початковий якір. Пропущені старим producer частки неможливо відновити. Формат deadline не змінюється.

| Відмова | Межа timer, збережена новим кодом |
| --- | --- |
| `unsupported_timer` | Timer scope, паралельної групи, очищення скасування, умови чи timeout очікування signal не входить до цього обсягу простих timer. |
| `incomplete_timer_step` | У кроці timer бракує події, події переставлені або повторені, або початкові timer ID відсутні, не є рядками чи не збігаються. |

Скасовані timer залишаються `unsupported_history`. Колізії кроків, пропуски й недійсні межі помилки зберігають свої явні відмови. [Коли для невдалого запуску можливий redrive](../failures-and-recovery.md#redrive-eligibility) перелічує інші кроки, які redrive використовує повторно, і всі відмови. Describe і redrive мають спільну структурну придатність; при запиті redrive також діє порівняння fingerprint worker.

[Фактична когорта холодних PHP/Python/Rust worker](https://github.com/durable-workflow/server/issues/980#issuecomment-6865541932) має зберігати те саме визначення/fingerprint workflow під час холодної заміни й повторних redrive. Вона порівнює розібрані UTC-моменти повної точності зі спостереженим початковим `TimerFired` із ненульовою часткою, зберігає початкову історію та перевіряє початкову кількість callbacks, нову timer-ідентичність і відсутність повторної timer-роботи. Відображення цілих секунд не доводить такої точності; встановлену історію не можна переписувати заради результату. Source-тести з керованими часовими позначками є окремим доказом.

Встановлені cold-worker-результати з опублікованими SDK пройшли на native Server 3.11.0 для PHP SDK 3.18.3, Python SDK 2.17.2 і Rust SDK 4.18.0 ([Server #980](https://github.com/durable-workflow/server/issues/980)). Server зберігає ці годинники з мілісекундною точністю. [Супровід точності/посилань Core](https://github.com/durable-workflow/workflow/issues/992) залишається окремим під [Server #980](https://github.com/durable-workflow/server/issues/980). Зміна не додає підтримки годинника ordinary-entry до SDK, який її не оголошує; незміненим SDK не потрібен реліз лише для вирівнювання номерів. Форми протоколу, OpenAPI й каталогу не змінюються.

## Запуск автономних активностей {#standalone-activities}

Автономна активність виконується безпосередньо у воркері SDK. Нативний Server підтримує ці правила дублікатів починаючи з 3.14.0. Запустіть зареєстрований тип через `POST /api/activities`. `GET /api/activities` повертає список задач, а `GET /api/activities/{activity_id}` описує поточне виконання. Опитуйте цей маршрут до кінцевого стану, щоб отримати результат або помилку.

```bash
curl -X POST "$SERVER/api/activities" \
  -H "Authorization: Bearer $OPERATOR_TOKEN" \
  -H "Content-Type: application/json" \
  -H "X-Namespace: default" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -d '{
    "activity_id": "invoice-42",
    "activity_type": "billing.send_invoice",
    "task_queue": "billing",
    "input": ["invoice-42"],
    "duplicate_policy": "use-existing"
  }'
```

Нове виконання повертає HTTP 201. Для активного ID типова політика `fail` повертає HTTP 409 з `activity_already_started`. Повтор з тим самим ID і `use-existing` повертає HTTP 200 та початкові ID запуску й виконання. Початкові тип і вхідні дані зберігаються. Закритий ID створює новий запуск за будь-якою політикою. Для кожної окремої задачі використовуйте унікальний ID.

Типове обмеження розміру запиту становить 2 МіБ. Завеликі запити повертають HTTP 413 `payload_too_large`. Для великих вхідних даних використовуйте зовнішнє сховище payload відповідного простору імен. Діють правила допуску сховища, завершення роботи черги та збереження Server. Невідомий ID повертає HTTP 404. [Поля, строки та збереження](https://github.com/durable-workflow/server/blob/3.19.0/docs/server-reference.md#standalone-activities)

## Namespace і сховище {#namespace-and-storage}

Маршрути namespace вимагають operator чи admin. Зміни namespace та
зовнішнього сховища вимагають admin.

| Метод | Шлях | Призначення |
| --- | --- | --- |
| `GET` | `/api/namespaces` | Показати namespace. |
| `POST` | `/api/namespaces` | Створити namespace. |
| `GET` | `/api/namespaces/{namespace}` | Описати retention, метадані й політику сховища namespace. |
| `PUT` | `/api/namespaces/{namespace}` | Оновити метадані чи retention namespace. |
| `POST` | `/api/namespaces/{namespace}/retention-plan` | Попередньо переглянути запропоновану політику retention без застосування. Нативний Server 3.30.0 і новіші. |
| `POST` | `/api/namespaces/{namespace}/retention-plan/apply` | Застосувати сплановану політику retention, лише поки план чинний. Нативний Server 3.30.0 і новіші. |
| `PUT` | `/api/namespaces/{namespace}/external-storage` | Налаштувати політику зовнішнього сховища payload namespace. |
| `POST` | `/api/storage/test` | Перевірити запис і читання малого й великого payload через налаштований драйвер сховища. |

Маршрути плану й застосування retention вимагають ролі admin. План нічого не записує. Застосування відхиляє застарілий чи невідповідний план і вимагає явного підтвердження ретроактивного видалення. `PUT /api/namespaces/{namespace}` і далі активує політику retention одразу. Процес, поля відповіді й відмови описано в розділі [Попередній перегляд і застосування зміни retention](./server.md#preview-and-apply-a-retention-change).

Політики зовнішнього сховища payload дозволяють великим обгорткам містити
сталі посилання замість байтів. Server зберігає їх із драйвером `local` у
каталозі файлової системи, який задає `config.uri` політики. Політику з іншим
драйвером, як-от `s3`, `gcs` чи `azure`, відхилено з
`422 development_external_storage_driver_unqualified`.

### Обгортка посилання на зовнішній payload {#external-payload-reference-envelope}

Server приймає посилання **runtime**, а не посилання з URI провайдера, які використовують вбудовані допоміжні функції сховища. Запит із `external_storage` відхиляється з HTTP `422` і `external_payload_unsupported`. Не копіюйте посилання провайдера `file://`, `s3://`, `gs://` чи `azure://` у запит до Server.

Конверт runtime містить рівно `codec` і `external_payload`:

```json
{
  "codec": "avro",
  "external_payload": {
    "schema": "durable-workflow.v2.runtime-external-payload-reference.v1",
    "reference_id": "ep_01ARZ3NDEKTSV4RRFFQ69G5FAV",
    "codec": "avro",
    "size_bytes": 1048576,
    "sha256": "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
  }
}
```

ID і хеш вище наведені для ілюстрації. Використовуйте без змін посилання, повернуте фактичним завантаженням. Вкладене посилання містить рівно п’ять полів:

| Поле | Обов’язкове | Значення |
| --- | --- | --- |
| `schema` | так | `durable-workflow.v2.runtime-external-payload-reference.v1`. |
| `reference_id` | так | Непрозорий ID Server: `ep_` і 26 великих символів ULID. Це не URI провайдера. |
| `codec` | так | `avro`, як у зовнішньому конверті. |
| `size_bytes` | так | Невід’ємний цілий розмір завантажених закодованих байтів. |
| `sha256` | так | SHA-256 тих самих байтів, повернутий у шістнадцятковому нижньому регістрі. |

### Транспорт зовнішніх даних runtime {#runtime-external-payload-transport}

Виявляйте `namespace.external_payload_storage.transport` через `GET /api/cluster/info`. Його схема — `durable-workflow.v2.runtime-external-payload-transport.v1`, версія `1`. Використовуйте оголошені маршрути й ліміти лише коли стан сховища namespace — `available`. Server володіє сховищем і не повертає адрес сховища. Повний контракт, версія 2, опубліковано як
[`external-payload-transport.openapi.yaml`](/platform-protocol-specs/external-payload-transport.openapi.yaml).

| Метод | Шлях | Результат |
| --- | --- | --- |
| `POST` | `/api/external-payloads/v1` | Завантаження обмежених закодованих байтів. `201` повертає схему `durable-workflow.v2.runtime-external-payload-upload.v1`, `transport_version: 1` і `reference`. |
| `GET` | `/api/external-payloads/v1/{referenceId}` | Отримання й перевірка закодованих байтів за посиланням. `200` повертає `application/octet-stream`. |

Обидва маршрути використовують звичайні облікові дані runtime з роллю `worker`, `operator` або `admin` і `X-Namespace`. Обидва потребують `X-Durable-Workflow-Payload-Codec`, `X-Durable-Workflow-Payload-Size` та `X-Durable-Workflow-Payload-SHA256`. Для завантаження також потрібен `Content-Type: application/octet-stream`. Пошук в іншому namespace повертає «не знайдено», не розкриваючи наявності його об’єкта. Сам ID не надає доступу чи повноважень завершити workflow.

Завантажувані байти — це **UTF-8 байти base64-рядка `blob` офіційного Avro-конверта** без доданого переведення рядка. Це не декодований бінарний Avro і не бізнес-JSON. Обчислюйте довжину й SHA-256 саме цих байтів. Наприклад, після встановлення Python SDK:

```bash
python - <<'PY'
from pathlib import Path
from durable_workflow.serializer import encode

Path("payload.avro.txt").write_bytes(
    encode([{"message": "large value", "optional": None}]).encode("utf-8")
)
PY

PAYLOAD_SIZE=$(wc -c < payload.avro.txt | tr -d ' ')
PAYLOAD_SHA256=$(sha256sum payload.avro.txt | cut -d ' ' -f 1)

curl --fail-with-body -sS -X POST "$DURABLE_WORKFLOW_SERVER_URL/api/external-payloads/v1" \
  -H "Authorization: Bearer $DURABLE_WORKFLOW_AUTH_TOKEN" \
  -H "X-Namespace: billing" \
  -H "Content-Type: application/octet-stream" \
  -H "X-Durable-Workflow-Payload-Codec: avro" \
  -H "X-Durable-Workflow-Payload-Size: $PAYLOAD_SIZE" \
  -H "X-Durable-Workflow-Payload-SHA256: $PAYLOAD_SHA256" \
  --data-binary @payload.avro.txt > upload.json

REFERENCE_ID=$(jq -r '.reference.reference_id' upload.json)
curl --fail-with-body -sS "$DURABLE_WORKFLOW_SERVER_URL/api/external-payloads/v1/$REFERENCE_ID" \
  -H "Authorization: Bearer $DURABLE_WORKFLOW_AUTH_TOKEN" \
  -H "X-Namespace: billing" \
  -H "X-Durable-Workflow-Payload-Codec: avro" \
  -H "X-Durable-Workflow-Payload-Size: $PAYLOAD_SIZE" \
  -H "X-Durable-Workflow-Payload-SHA256: $PAYLOAD_SHA256" \
  -o fetched.avro.txt
cmp payload.avro.txt fetched.avro.txt
```

Завантаження перевіряє цілісність байтів перед збереженням посилання. Воно не виконує workflow і не доводить коректності збережених байтів як бізнес-даних. Перший перевірений запит, що змінює стан, закріплює посилання. Перевірка даних та звичайні обмеження запиту, namespace, спроби task і lease залишаються чинними. Для завантаження результатів worker використовуйте офіційний SDK і виявлений ним контекст завершення, а не вигадуйте дозвіл lease у прямому клієнті.

Читайте `limits.max_payload_bytes`, `request_timeout_seconds` і `abandoned_upload_expiry_seconds` із маніфесту транспорту. Також діють квоти байтів і об’єктів namespace, звичайний ліміт запиту та ліміти завантаження завершення. За порогом значення, рівне порогу namespace, залишається вбудованим. SDK виносять більші значення й можуть виносити додаткові, щоб умістити сукупний запит.

| Результат | HTTP-статус | Дія |
| --- | --- | --- |
| Посилання відсутнє чи прострочене або namespace невідомий | `404` / `410` | Відновіть потрібний об’єкт або виправте посилання чи namespace. Не декодуйте відсутнє значення як `null`. |
| Немає дозволу | `401` / `403` | Виправте облікові дані, роль або дозвіл namespace. |
| Непідтримуваний конверт чи порушення цілісності | `415` / `422` | Виправте кодек, поля, розмір, хеш або закодовані байти. |
| Завеликий payload | `413` | Зменште закодоване значення або використайте дозволену більшу політику. |
| Сховище відмовило Server у доступі | `424` | `external_payload_storage_access_denied`. Виправте дозволи сховища для ідентичності Server; повтор раніше не допоможе. |
| Квота namespace, дозвіл завантаження чи бюджет завершення вичерпані | `429` | Перевірте місткість і повторюйте лише в початковому бюджеті операції. |
| Сховище недоступне або допуск до сховища відхилено | `503` | Відновіть доступність сховища або дочекайтеся, поки зникне відмова `storage_pressure` чи `storage_admission_unavailable`, перед повтором у межах того самого бюджету. |
| Застаріле чи конфліктне завершення | `409` | Не повторюйте з вигаданою ідентичністю task чи новим lease. |

Server керує зберіганням. Клієнтського маршруту видалення немає. Витіснення з кешу не повинно видаляти об’єкт. Незакріплені завантаження можуть прострочитися. Утримувані власники, спільні об’єкти, збої сховища й блокування резервних копій впливають на очищення. Експорт історії з посиланням не є самодостатньою резервною копією його байтів.

### Підтримка зовнішніх даних за режимами {#external-payload-support-by-mode}

| Клієнт або worker | Шлях зберігання | Облікові дані провайдера |
| --- | --- | --- |
| Go SDK | Автоматичне отримання runtime з перевіреними посиланнями; завантаження, коли на клієнті чи worker задано `OffloadLargePayloads`. | Server. |
| PHP SDK | Автоматичне виявлене завантаження й отримання runtime з непрозорими посиланнями. | Server. |
| Python SDK | Автоматичне виявлене завантаження й отримання runtime з непрозорими посиланнями. | Server. |
| Rust SDK | Автоматичне виявлене завантаження й отримання runtime з непрозорими посиланнями. | Server. |
| TypeScript SDK | Автоматичне отримання runtime з перевіреними посиланнями; завантаження, коли ввімкнено винесення `externalPayloads`. | Server. |
| Прямий HTTP | Явне завантаження й отримання runtime та повернуте посилання в підтримуваному полі даних. | Server. |

Усі рядки SDK потребують доступного сумісного транспорту runtime. Допоміжні функції драйверів провайдера в SDK обслуговують сховище, яким володіє застосунок. Їхня наявність не робить конверти провайдера підтримуваним вхідним форматом Server.

Повний контракт повноважень запитів, розв’язання namespace, облікові дані ролей і поля реєстрації worker наведені в розділі [Namespace, автентифікація та реєстрація worker](/docs/polyglot/namespace-auth-workers).

## Адміністративні API каталогу сервісів {#service-catalog-admin-apis}

Маршрути каталогу сервісів є автентифікованими admin маршрутами control-plane.
Вони використовують ті самі визначення namespace, перевірку ролі топології й
вимогу `X-Durable-Workflow-Control-Plane-Version: 2`.

Реєструйте метадані endpoint, сервісів і операцій у namespace для каталогу
викликів між namespace. Ввід назв нечутливий до регістру, а відповіді й
пошук нормалізують назви до нижнього регістру.

| Метод | Шлях | Призначення |
| --- | --- | --- |
| `GET` | `/api/service-endpoints` | Показати endpoint сервісів поточного namespace. |
| `POST` | `/api/service-endpoints` | Створити endpoint сервісу. |
| `GET` | `/api/service-endpoints/{endpointName}` | Описати endpoint. |
| `PUT` | `/api/service-endpoints/{endpointName}` | Оновити опис чи метадані endpoint. |
| `DELETE` | `/api/service-endpoints/{endpointName}` | Видалити невикористаний endpoint. |
| `GET` | `/api/service-endpoints/{endpointName}/services` | Показати сервіси одного endpoint. |
| `POST` | `/api/service-endpoints/{endpointName}/services` | Створити сервіс endpoint. |
| `GET` | `/api/service-endpoints/{endpointName}/services/{serviceName}` | Описати сервіс. |
| `PUT` | `/api/service-endpoints/{endpointName}/services/{serviceName}` | Оновити опис чи метадані сервісу. |
| `DELETE` | `/api/service-endpoints/{endpointName}/services/{serviceName}` | Видалити невикористаний сервіс. |
| `GET` | `/api/service-endpoints/{endpointName}/services/{serviceName}/operations` | Показати операції сервісу. |
| `POST` | `/api/service-endpoints/{endpointName}/services/{serviceName}/operations` | Створити прив'язку операції. |
| `GET` | `/api/service-endpoints/{endpointName}/services/{serviceName}/operations/{operationName}` | Описати операцію. |
| `GET` | `/api/service-endpoints/{endpointName}/services/{serviceName}/operations/{operationName}/service-calls/{serviceCallId}` | Описати надійний знімок виклику сервісу. |
| `PUT` | `/api/service-endpoints/{endpointName}/services/{serviceName}/operations/{operationName}` | Оновити прив'язку операції. |
| `DELETE` | `/api/service-endpoints/{endpointName}/services/{serviceName}/operations/{operationName}` | Видалити невикористану операцію. |

Колекції відповіді використовують масиви `service_endpoints`, `services` чи
`operations`. Окремі ресурси містять сталі назви нижнім регістром, метадані й час:

- Endpoint повертають `id`, `namespace`, `endpoint_name`, `description`,
  `metadata`, `created_at`, `updated_at`.
- Сервіси додають `endpoint_id` і `service_name`.
- Операції додають `service_id`, `operation_name`, `operation_mode`,
  `handler_binding_kind`, `handler_target_reference`, `handler_binding`,
  `deadline_policy`, `idempotency_policy`, `cancellation_policy`,
  `retry_policy`, `boundary_policy`, `metadata`.
- Знімки викликів сервісів додають `caller_namespace`, ID workflow викликача
  й пов'язаного workflow, `status`, `resolved_binding_kind`,
  `resolved_target_reference`, посилання payload, знімки політик і час
  життєвого циклу: `accepted_at`, `started_at`, `completed_at`, `failed_at`, `cancelled_at`.

Запити create/update операцій мають ті самі поля JSON, що й відповіді.
`operation_mode` має бути `sync` чи `async`. `handler_binding_kind`:
`start_workflow`, `signal_workflow`, `update_workflow`, `query_workflow`,
`activity_execution` чи `invocable_http`. Нова операція має містити
`handler_target_reference` або непорожній payload `handler_binding`.

Вкладені деталі виклику сервісу також містять `service_call_attempts`,
`retry_attempt_count`, початковий `call_deadline_at`, типізовані метадані
помилок і збережений Avro `result_envelope`. Прийнятий або розпочатий виклик
ще не є термінальним. Workflow, що очікує завершення виклику, отримує
фактичний результат пов'язаного workflow або його термінальну помилку чи
скасування зі збереженням початкової ідентичності та строку виклику.

Для перегляду початкового виклику використовуйте
[огляд викликів сервісів у CLI](./cli-reference.md#service-call-inspection)
або каталог сервісів Waterline. Перегляд не запитує нового виконання сервісу.

Delete відхиляється з HTTP `409` та іменованою причиною за наявних залежностей:
`endpoint_has_services`, `service_has_operations`, `operation_has_service_calls`.

## Адаптери bridge {#bridge-adapters}

Адаптери bridge є обмеженими endpoint приймання даних. Вони передають події
до площини керування й повертають іменований результат без виконання коду workflow.

| Метод | Шлях | Призначення |
| --- | --- | --- |
| `POST` | `/api/bridge-adapters/webhook/{adapter}` | Запустити workflow, надіслати signal чи update з події формату webhook. |

Приклад:

```bash
curl -sS -X POST "$DURABLE_WORKFLOW_SERVER_URL/api/bridge-adapters/webhook/stripe" \
  -H "Authorization: Bearer $DURABLE_WORKFLOW_AUTH_TOKEN" \
  -H "X-Namespace: default" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{
    "action": "start_workflow",
    "idempotency_key": "evt_1001",
    "target": {
      "workflow_type": "orders.fulfillment",
      "task_queue": "orders",
      "business_key": "order-1001"
    },
    "input": {"order_id": "order-1001"}
  }'
```

Використовуйте `outcome`, `reason`, `idempotency_key`, `control_plane_outcome`
замість висновків про поведінку лише за HTTP статусом.

## Протокол worker {#worker-protocol}

Маршрути worker вимагають ролі worker та
`X-Durable-Workflow-Protocol-Version: 1.0`. SDK worker використовують їх
усередині, а власні worker інших мов можуть реалізувати той самий протокол.

| Метод | Шлях | Призначення |
| --- | --- | --- |
| `POST` | `/api/worker/register` | Зареєструвати ідентичність worker, черги, типи workflow/activity, місткість, runtime і метадані збірки. |
| `POST` | `/api/worker/heartbeat` | Оновити видимість парку worker і факти сумісності. |
| `POST` | `/api/worker/workflow-tasks/poll` | Довго опитувати завдання workflow. |
| `POST` | `/api/worker/workflow-tasks/{taskId}/history` | Отримати історію орендованого завдання workflow сторінками. |
| `POST` | `/api/worker/workflow-tasks/{taskId}/heartbeat` | Надіслати heartbeat орендованого завдання workflow. |
| `POST` | `/api/worker/workflow-tasks/{taskId}/complete` | Завершити завдання workflow командами. |
| `POST` | `/api/worker/workflow-tasks/{taskId}/fail` | Повідомити помилку завдання workflow. |
| `POST` | `/api/worker/query-tasks/poll` | Довго опитувати завдання query, маршрутизовані Server. |
| `POST` | `/api/worker/query-tasks/{queryTaskId}/complete` | Завершити завдання query. |
| `POST` | `/api/worker/query-tasks/{queryTaskId}/fail` | Повідомити помилку чи відхилити завдання query. |
| `POST` | `/api/worker/activity-tasks/poll` | Довго опитувати завдання activity. |
| `POST` | `/api/worker/activity-tasks/{taskId}/heartbeat` | Надіслати heartbeat орендованого завдання activity. |
| `POST` | `/api/worker/activity-tasks/{taskId}/complete` | Завершити завдання activity. |
| `POST` | `/api/worker/activity-tasks/{taskId}/fail` | Повідомити помилку завдання activity. |

Worker мають сприймати ID lease, спроб, завдань та endpoint heartbeat як
непрозорі значення, видані Server. Застарілий lease чи неправильний ID
повертає іменовану помилку протоколу worker замість мовчазного завершення роботи.

Якщо `worker_protocol.server_capabilities.poll_status` має значення `true`, кожна відповідь
poll завдань workflow, activity і query містить машиночитаний `poll_status`.
Перевіряйте його перед полями payload конкретного маршруту:

| `poll_status` | Типовий HTTP статус | Значення |
| --- | --- | --- |
| `leased` | `200` | Server орендував завдання, `task` містить його payload. |
| `empty` | `200` | До повернення poll не було готового відповідного завдання. |
| `throttled` | `200` | Черга видима, але ліміти допуску lease чи dispatch не дали нового завдання. |
| `unavailable` | `503` або `200` | Server не зміг безпечно скоординувати poll черги й повернув типізовану недоступність замість удавати порожню чергу. |
| `draining` | `409` | Зареєстрована група worker у drain. Server відхиляє новий lease з `reason: "worker_draining"`. |

### Прапорці поведінки SDK {#sdk-behavior-flags}

Прапорець поведінки SDK фіксує в історії виконання, що SDK змінив правило
впорядкування runtime, починаючи з певного логічного ходу workflow. Тоді
replay дотримується записаного прапорця, а не поточного коду worker, тож
виправлення ніколи не змінює значення вже наявної історії.

**Читачі.** Worker читає прапорці, якщо пропонує `sdk_behavior_flags_reader`
у `capability_manifest` своєї реєстрації разом із `workflow_task_turns` на
протоколі worker 1.24, а відповідь на реєстрацію це підтверджує. Завдання
workflow, query чи валідація update з прапорцями надходять лише до такої
реєстрації. Читачі постачаються в Go SDK v0.18.0, PHP SDK 3.54.0, Python SDK
2.46.0 і Rust SDK 5.14.0.

**Коли доступне створення.** Релізи Server до 3.56.0 включно зберігають,
відтворюють у replay, експортують та імпортують прапорці, але відхиляють
кожну пропозицію. Пізніші релізи приймають пропозиції й оголошують
`sdk_behavior_flags_authoring` у `worker_protocol.server_capabilities` окремо
від можливості читача. Відповідь на реєстрацію містить її лише поруч із
підтвердженням читача. Server записує пропозицію лише тоді, коли:

- вона надходить із завершенням завдання workflow, що просуває виконання, а не
  з checkpoint;
- отримане завдання є логічним ходом workflow, тобто виконання використовує
  відстежувані ходи;
- завдання отримала жива реєстрація worker, і ця реєстрація підтвердила
  читача.

Завершення містить `sdk_behavior_flags` — список ID прапорців. Server записує
`SdkBehaviorFlagsActivated` у межах цього ходу й повертає його як
`sdk_behavior_flags_activation`; прапорці діють із наступного ходу. Будь-яке
інше отримане завдання дістає `409` з
`reason: "sdk_behavior_flags_reader_required"`, і нічого не записується.

**Життєвий цикл.** Кожен SDK запроваджує власні прапорці:

1. Випустіть і кваліфікуйте читача в кожному релізі SDK, що обслуговує чергу.
2. Оновіть кожен worker у черзі до релізу з читачем.
3. Пропонуйте прапорець лише доки discovery оголошує
   `sdk_behavior_flags_authoring`. Наразі жоден опублікований SDK не пропонує
   прапорців.
4. Щоб вивести прапорець з ужитку, припиніть його пропонувати, але збережіть
   обидва шляхи replay, доки збережені історії можуть вибрати будь-який із них.
   Ніколи не використовуйте ID прапорця повторно.

## Видимість парку й черг завдань {#fleet-and-task-queue-visibility}

Ці маршрути надають операторську діагностику парку worker і допуску черг.
Вони належать площині керування.

| Метод | Шлях | Призначення |
| --- | --- | --- |
| `GET` | `/api/workers` | Показати зареєстровані worker. |
| `GET` | `/api/workers/{workerId}` | Описати worker. |
| `DELETE` | `/api/workers/{workerId}` | Скасувати реєстрацію worker. |
| `GET` | `/api/task-queues` | Показати черги завдань і стан допуску. |
| `GET` | `/api/task-queues/{taskQueue}` | Описати місткість workflow/activity/query черги. |
| `GET` | `/api/task-queues/{taskQueue}/build-ids` | Показати build ID черги. |
| `POST` | `/api/task-queues/{taskQueue}/build-ids/drain` | Позначити групу build-id як draining для припинення отримання нових завдань. |
| `POST` | `/api/task-queues/{taskQueue}/build-ids/resume` | Зняти попередній drain для відновлення отримання нових завдань. |

Відповіді черг розрізняють відсутність worker, насичені слоти, ліміти
активних lease, бюджети dispatch і зворотний тиск query. Drain і resume
приймають JSON `{"build_id": "..."}` (або `{"build_id": null}` для
неверсіонованої групи), є ідемпотентними та зберігають намір оператора,
навіть після вилучення worker. Коли heartbeat worker бачить
`drain_intent: "draining"`, poll повертає HTTP `409` із `poll_status: "draining"`
і `reason: "worker_draining"` без оренди нових завдань.
[Розгортання build-id worker](/docs/polyglot/worker-build-id-rollout) описує
повний перехід від неверсіонованих до версіонованих worker, canary, drain і відкат.

## Schedule й атрибути пошуку {#schedules-and-search-attributes}

Маршрути schedule належать площині керування.

| Метод | Шлях | Призначення |
| --- | --- | --- |
| `GET` | `/api/schedules` | Показати schedule. |
| `POST` | `/api/schedules` | Створити schedule. |
| `GET` | `/api/schedules/{scheduleId}` | Описати schedule. |
| `PUT` | `/api/schedules/{scheduleId}` | Оновити специфікацію, дію, примітку, memo чи атрибути пошуку schedule. |
| `DELETE` | `/api/schedules/{scheduleId}` | Видалити schedule. |
| `POST` | `/api/schedules/{scheduleId}/pause` | Призупинити майбутні запуски. |
| `POST` | `/api/schedules/{scheduleId}/resume` | Відновити призупинений schedule. |
| `POST` | `/api/schedules/{scheduleId}/trigger` | Негайно запустити schedule. |
| `POST` | `/api/schedules/{scheduleId}/backfill` | Виконати backfill часового вікна. |
| `GET` | `/api/search-attributes` | Показати зареєстровані атрибути пошуку. |
| `POST` | `/api/search-attributes` | Зареєструвати атрибут пошуку. |
| `DELETE` | `/api/search-attributes/{name}` | Видалити атрибут пошуку. |

Назви й типи атрибутів пошуку є контрактом namespace. Не використовуйте
атрибути з великою кількістю унікальних значень для панелей чи міток метрик.

### Авторитетність підсумку dispatch розкладу {#schedule-dispatch-summary}

Опублікований нативний Server 3.10.0 додає повний `dispatch_summary` із `version: 1`, `state`, `last_outcome` та `buffered_actions_count` до елементів списку й відповідей describe розкладів. Старіші producer пропускають його; порожній список не підтверджує підтримки. Перевіряйте ціле поле замість висновку з версії. [Контракт розкладів із тега](https://github.com/durable-workflow/server/blob/3.10.0/docs/server-reference.md#schedules) визначає точну форму.

| Стан | Останній результат | Поточна кількість у буфері |
|---|---|---|
| `known` | Повний записаний dispatch | Ціле від 0 до 9007199254740991 |
| `never` | `null`, підтверджується лише створенням | `0` |
| `unavailable` | `null`, включно зі старою чи некоректною збереженою авторитетністю | `null` |

Відомі результати — `started`, `buffered`, `skipped` або `failed` із повними ID результату, часом запису, причиною та застосовними workflow/run ID. Поточна кількість у буфері окрема: після спорожнення записаний buffered-результат може співіснувати з нульовою кількістю. Стан виконання останнього workflow теж окремий: dispatch Started може вказувати на workflow, який пізніше Failed.

Кожен підсумок обмежено 4096 серіалізованими байтами UTF-8. Перехід, що не може записати цілий контракт, зберігає недоступну авторитетність, не обрізаючи причину й не змінюючи операцію розкладу. Відсутні, null, часткові чи непідтримувані дані не є авторитетністю v1. Коректний unavailable-підсумок переважає старі докази. Пізніший describe володіє цілим підсумком, включно з відсутністю чи null; ніколи не зливайте його по полях зі старішим списком. Оновлення схеми не відновлює авторитетність зі старих масивів. Обмежене читання сторінки не потребує describe для кожного рядка. Це поведінка producer; опублікований consumer Waterline і видиме оновлення перевіряються окремо.

### Фільтри списку розкладів і продовження {#schedule-list-filters}

`GET /api/schedules` читає простір імен запиту. [Перевірка звичайного опублікованого PHP Server](https://github.com/durable-workflow/durable-workflow.github.io/issues/402#issuecomment-6370122227) підтверджує поєднання фільтрів і продовження. Передавайте такі параметри запиту зі звичайним URL-кодуванням:

| Параметр | Допустиме значення |
| --- | --- |
| `status` | `active` або `paused`. |
| `workflow_type` | Непорожній тип workflow, не більше 255 символів. Самі пробіли недопустимі. |
| `query` | Непорожній вираз видимості, не більше 2048 символів. |
| `page_size` | Ціле число від 1 до 200, за замовчуванням 50. |
| `next_page_token` | Непорожній непрозорий токен, не більше 8192 символів. |

Статус, тип workflow і предикати запиту поєднуються через `AND`. Запит видимості розкладів підтримує предикати рівності, поєднані через `AND`, наприклад `Region = "eu" AND TaskQueue = "orders"`. Вбудовані поля: `ScheduleId`, `Status`, `WorkflowType`, `TaskQueue` і `Note`. Інші поля мають бути зареєстрованими атрибутами пошуку в просторі імен запиту, а літерали мають відповідати їхнім типам. Рівність для атрибута `keyword_list` перевіряє наявність елемента. Оператори `OR`, `NOT`, `IN`, `LIKE` та порівняння діапазонів не підтримуються й повертають `422`.

Відповідь містить `namespace`, `schedules`, `schedule_count` для цієї сторінки та `next_page_token`. Продовжуйте лише за наявності токена. Передавайте його без змін із тим самим простором імен, статусом, типом workflow і запитом. Токен прив’язаний до розібраного набору фільтрів. Сторінки читаються зі змінюваних даних, а не зі знімка. Якщо курсор видалено або він більше не відповідає фільтрам, почніть новий обхід без токена.

| HTTP / причина | Наступна дія |
| --- | --- |
| `422` / `unsupported_schedule_list_filter` | Видаліть непідтримувані назви параметрів. |
| `422` / `validation_failed` | Виправте помилки перевірки полів. |
| `422` / `unsupported_schedule_visibility_field` | Використайте вбудоване поле або зареєстрований атрибут у цьому просторі імен. |
| `422` / `unsupported_schedule_visibility_predicate` | Використайте предикати рівності, поєднані через `AND`. |
| `400` / `malformed_schedule_page_token` | Передайте отриманий токен без змін або почніть знову без нього. |
| `403` / `schedule_page_token_namespace_mismatch` | Використайте початковий простір імен або почніть знову в потрібному. |
| `409` / `schedule_page_token_filter_mismatch` | Після зміни фільтрів почніть знову без токена. |
| `409` / `stale_schedule_page_token` | Почніть знову без токена для поточного відфільтрованого набору. |

[Приклади фільтрування та сторінок розкладів у CLI](/docs/polyglot/cli-reference#schedule-list-filters) використовують той самий контракт. Відмова списку містить відповідне поле `field` і подробиці перевірки. Перевірте причину перед повторною спробою.

## Системні операції {#system-operations}

Системні маршрути вимагають admin. Це явні операторські проходи.
В автоматизації спочатку використовуйте status, а потім pass.

| Метод | Шлях | Призначення |
| --- | --- | --- |
| `GET` | `/api/system/health` | Повернути знімок безпечності розгортання й координації namespace у `health`. |
| `GET` | `/api/system/metrics` | Повернути обмежені метрики JSON. |
| `GET` | `/api/system/operator-metrics` | Повернути метрики оператора namespace для виконань, завдань, backlog, repair, worker і структурних меж. |
| `GET` | `/api/system/repair` | Перевірити backlog repair workflow. |
| `POST` | `/api/system/repair/pass` | Виконати один прохід repair workflow. |
| `GET` | `/api/system/activity-timeouts` | Перевірити backlog тайм-аутів activity. |
| `POST` | `/api/system/activity-timeouts/pass` | Виконати один прохід застосування тайм-аутів activity. |
| `GET` | `/api/system/retention` | Перевірити backlog очищення retention. |
| `POST` | `/api/system/retention/pass` | Виконати один прохід очищення retention. |

Для retention маршрут статусу читає поточну політику namespace
і повертає обмежений список придатних виконань. Зміни політики впливають
і на наявну закриту історію. Без фільтра прохід вибирає прострочені виконання;
явний `run_ids` безпосередньо задає закриті виконання без перевірки bounded-віку.
Захист `forever` та архівованих виконань зберігається. Перед зміною політики
чи очищенням перегляньте [процедуру retention та резервування](./server.md#retention).

`/api/system/health` найшвидше показує достатність здоров'я namespace для
подальшого трафіку. Повертає `{namespace, health}`, де `health` містить
категоризовані перевірки безпечності розгортання, вкладений знімок
`health.operator_metrics` і зведення структурних меж.

`/api/system/operator-metrics` доповнює `/api/cluster/info` для namespace,
якщо потрібні точні backlog, вік блокування сумісності, деталі парку worker
чи інші метрики за зведеною поверхнею здоров'я.

`/api/system/metrics` є операторською поверхнею JSON, а не endpoint збору
Prometheus. Назви й виміри метрик обмежені політикою обмеженого росту Server.

## Контракт помилок {#error-contract}

Відповіді помилок мають HTTP статус і машиночитану іменовану причину.
Клієнти мають перевіряти `reason` чи вкладені причини control-plane/worker,
а не текст повідомлення.

Поширені статуси:

| Статус | Значення |
| --- | --- |
| `400` | Відсутній чи непідтримуваний заголовок протоколу/версії, неправильний query чи непідтримуваний метод маршруту. |
| `401` | Відсутня чи неправильна автентифікація. |
| `403` | Автентифікований token не має потрібної ролі. |
| `404` | Namespace, workflow, виконання, schedule, worker чи атрибут пошуку не знайдено. |
| `409` | Дублікат чи конфлікт, наприклад уже запущений workflow, неправильне цільове виконання або повторно використаний [ключ команди](#command-keys) (`request_id_conflict` чи `request_id_ambiguous`). |
| `422` | Перевірка не пройшла. Відповідь містить деталі полів. |
| `429` | Місткість допуску чи черги завдань вичерпана. |
| `503` | Запит потрапив на вузол без потрібних ролей топології. Повертає `reason: "topology_role_unavailable"` та `current_shape`, `current_process_class`, `current_roles`, `required_roles`, `missing_roles`. Той самий статус із `reason: "workflow_v2_blocked"`, `blocked_by`, `remediation` охоплює start/mutation workflow, зміни schedule, bridge-adapter і worker за блокування bootstrap v2. Читання schedule (`GET /api/schedules`, `GET /api/schedules/{scheduleId}`, `GET /api/schedules/{scheduleId}/history`) доступне для перевірки під час відновлення. |
| `500` | Помилка Server. Повторюйте лише ідемпотентну операцію чи операцію з ключем ідемпотентності. |

Відповіді перевірки містять `reason: "validation_failed"` і `errors` чи
`validation_errors`. Відповіді команд workflow також відображають деталі
перевірки й операції у вкладеному `control_plane`.

## Дивіться також {#see-also}

- [Посібник Server](/docs/polyglot/server)
- [Namespace, автентифікація та реєстрація worker](/docs/polyglot/namespace-auth-workers)
- [Протокол worker](/docs/polyglot/worker-protocol)
- [Допуск черг завдань](/docs/polyglot/task-queue-admission)
- [Зовнішнє виконання](/docs/polyglot/external-execution)
- [Довідник команд CLI](/docs/polyglot/cli-reference)
