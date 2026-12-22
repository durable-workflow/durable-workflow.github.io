---
sidebar_position: 14
title: Перехід на Waterline у складі Server
description: Перехід із застарілого сервісного образу Waterline на операторський UI у складі Server, з відповідником для кожного параметра WATERLINE_*.
tags:
  - Waterline
  - operations
  - migration
keywords:
  - перехід Waterline
  - застарілий сервісний образ Waterline
  - DW_WATERLINE_ENABLED
  - вбудований операторський UI
  - параметри WATERLINE_
---

# Перехід на Waterline у складі Server {#moving-to-the-servers-built-in-waterline}

Починаючи з Server 3.52.1, Server обслуговує Waterline — операторський
інтерфейс — на власному порту. Окремий контейнер Waterline поруч із Server
більше не потрібен. Цей посібник переводить розгортання сервісного образу
Waterline на UI у складі Server.

| Дистрибутив | Статус | Підтримка |
| --- | --- | --- |
| Waterline у складі Server (3.52.1 і новіші) | Поточний | Підтримується з кожним випуском Server. |
| Сервісний образ `durableworkflow/waterline` (останній випуск 2.25.12) | **Застарілий** починаючи з Server 3.52.1. Оголошено 2026-12-11. | Виправлення безпеки до **2027-06-30**. Після цієї дати не підтримується. |
| Пакет Composer `durable-workflow/waterline` 2.x (вбудований Laravel) | Заморожений | Підтримується. Виправлення безпеки тривають. Нових функцій немає, і для наявних користувачів нічого не прибирають. |

Застарілим визнано лише сервісний образ. Якщо ви встановлюєте пакет Composer
у Laravel-застосунок, нічого з цього посібника робити не потрібно: пакет
працює так само, як і зараз. Це стосується й сервісного адаптера пакета, який
працює в Laravel (`WATERLINE_BACKEND=service` у вашому власному
Laravel-застосунку); коли будете готові, його можна так само перевести на UI у
складі Server.

Визнання застарілим дає наявним користувачам шість місяців, до 2027-06-30, на
перехід. Під час переходу образ і UI у складі Server можуть працювати
паралельно, бо образ звертається до Server лише через його публічний API.

Доки ви не перейшли, використовуйте образ 2.16.0 або новіший. Версії 2.14.0 і
2.15.0 містять версію Symfony з відомими вразливостями (CVE-2026-118514 і
CVE-2026-118516).

## Що змінюється {#what-changes}

- **Один процес.** UI скомпільовано в бінарний файл Server. Немає контейнера
  Waterline, бази даних, тому `/data`, `APP_KEY` чи проміжного кроку через PHP
  SDK. Вбудований UI додає до бінарного файлу Server приблизно 283 KiB.
- **Типово вимкнений.** Його вмикає один параметр: `DW_WATERLINE_ENABLED=true`.
  Він доступний за адресою `/waterline`, якщо не задано `DW_WATERLINE_PATH`.
- **Особистий вхід.** Кожна людина входить із власним токеном Server. Server
  обмінює його на cookie сесії `HttpOnly` і ніколи не зберігає токен. Немає
  спільного токена розгортання й анонімного доступу.
- **Ролі від Server.** Токен `viewer` читає всі сторінки й виконує query
  workflow. Токен `operator` або `admin` також може надсилати signal і update,
  скасовувати, припиняти, відновлювати, повторно запускати (redrive),
  архівувати й змінювати розклади. UI приховує елементи керування, недоступні
  сесії, а Server перевіряє кожен запит.
- **Простори імен в UI.** Простір імен обирають в UI, а не фіксують через
  `WATERLINE_NAMESPACE`.
- **Збережені подання й налаштування в браузері.** Вони зберігаються в
  локальному сховищі браузера й ніколи не містять токена. Подання, збережені в
  базі даних образу, не переносяться; тепер подання — це URL списку, тож
  діліться посиланням.
- **Курсорне гортання.** Списки run і розкладів гортаються кнопками Next і
  Previous. Нумеровані сторінки образу, його обмеження в 100 сторінок і
  відмова `504 page_replay_budget_exceeded` зникли. Список може показувати
  обмежену кількість збігів — до 10 000 run.
- **Лише англійська.** UI у складі Server не має інших мов інтерфейсу.
- **Самодостатність.** Він нічого не завантажує з CDN чи інших хостів, тож
  працює в ізольованій від інтернету мережі, і не надсилає телеметрії. Кожна
  відповідь під цим шляхом містить сувору Content-Security-Policy.
- **Ті самі сторінки, ті самі закладки.** Панель огляду, worker і черги,
  розклади, служби, використання версій, списки run і деталі run зберігають
  свої шляхи під базовим шляхом, наприклад `/waterline/flows/instances/{id}`.

## Перенесіть розгортання {#move-a-deployment}

1. **Оновіть Server до 3.52.1 або новішої версії.** 3.52.1 додає таблицю
   `dw_waterline_sessions`, тож спершу виконайте `schema-upgrade` нового
   образу, як описано в його примітках до випуску.
2. **Увімкніть UI.** Додайте `DW_WATERLINE_ENABLED=true` до середовища
   Server. Задавайте `DW_WATERLINE_PATH` лише тоді, коли UI має бути доступний
   не за адресою `/waterline`. Перенесіть позначку середовища через
   `DW_WATERLINE_ENV_NAME` і `DW_WATERLINE_ENV_COLOR`.
3. **Видайте людям токени.** Використовуйте `DW_VIEWER_TOKEN` там, де образ
   працював із `WATERLINE_ACCESS_MODE=read_only`. Оператори входять із
   `DW_OPERATOR_TOKEN` або `DW_ADMIN_TOKEN`. Щоб кожна людина мала власні
   облікові дані, увімкніть облікові дані runtime і видайте кожному окремі з
   роллю `viewer` або `operator`.
4. **Спрямуйте браузер на Server.** Спрямуйте ім’я хоста, яким люди
   користувалися для образу, на Server, бажано на окремий origin. Див.
   [зворотні проксі та базовий шлях](#reverse-proxy-and-base-path).
5. **Увійдіть і перевірте сторінки**, на які ви покладаєтеся, у кожному
   просторі імен, яким користуєтеся.
6. **Відтворіть збережені подання**: відкрийте кожен відфільтрований список і
   додайте його в закладки або збережіть у браузері.
7. **Приберіть образ.** Зупиніть контейнер Waterline, видаліть його том
   `/data` або базу даних і приберіть усі параметри `WATERLINE_*`. Також
   приберіть із середовища Server усі назви `DW_WATERLINE_DB_*` і
   `DW_WV_WATERLINE_DB_*`: Server їх не читає, попереджає про них як про
   невідомі назви `DW_*` і відмовляється запускатися з ними, коли
   `DW_ENV_AUDIT_STRICT=1`.

## Docker Compose {#docker-compose}

Раніше, з
[визначенням служби Compose](https://github.com/durable-workflow/waterline/blob/main/deploy/docker-compose.service.yml)
для образу:

```yaml
services:
  waterline:
    image: durableworkflow/waterline:2.25.12
    restart: unless-stopped
    ports:
      - "127.0.0.1:8080:8080"
    environment:
      APP_URL: https://waterline.example.com
      WATERLINE_SERVER_ENDPOINT: https://workflow.example.com
      WATERLINE_SERVER_TOKEN: ${DURABLE_WORKFLOW_SERVER_TOKEN}
      WATERLINE_NAMESPACE: orders
      WATERLINE_ACCESS_MODE: read_only
      WATERLINE_ALLOW_UNAUTHENTICATED: "true"
      WATERLINE_ENV_NAME: production
      WATERLINE_ENV_COLOR: "#dc3545"
      DB_CONNECTION: sqlite
      DB_DATABASE: /data/waterline.sqlite
    volumes:
      - waterline-data:/data

volumes:
  waterline-data:
```

Тепер служби `waterline` і її тому немає, а служба Server отримує такі
параметри:

```yaml
services:
  server:
    image: durableworkflow/server:3.52.1
    environment:
      # ...the Server's existing settings...
      DW_WATERLINE_ENABLED: "true"
      DW_WATERLINE_ENV_NAME: production
      DW_WATERLINE_ENV_COLOR: red
      DW_VIEWER_TOKEN: ${DW_VIEWER_TOKEN}
      DW_OPERATOR_TOKEN: ${DW_OPERATOR_TOKEN}
```

Відкрийте `https://<server>/waterline/` і увійдіть з одним із цих токенів.
Якщо пробуєте це на машині розробника через звичайний `http://`, також задайте
`DW_WATERLINE_COOKIE_SECURE: "false"`; за HTTPS залишайте `true`.

## Kubernetes {#kubernetes}

Раніше — Deployment образу з власними Service і сховищем:

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: waterline
spec:
  replicas: 1
  selector:
    matchLabels:
      app: waterline
  template:
    metadata:
      labels:
        app: waterline
    spec:
      containers:
        - name: waterline
          image: durableworkflow/waterline:2.25.12
          ports:
            - containerPort: 8080
          env:
            - name: WATERLINE_SERVER_ENDPOINT
              value: http://durable-workflow-server:8080
            - name: WATERLINE_SERVER_TOKEN
              valueFrom:
                secretKeyRef:
                  name: waterline
                  key: server-token
            - name: WATERLINE_NAMESPACE
              value: orders
            - name: WATERLINE_ACCESS_MODE
              value: read_only
          volumeMounts:
            - name: data
              mountPath: /data
      volumes:
        - name: data
          persistentVolumeClaim:
            claimName: waterline-data
```

Тепер видаліть цей Deployment, його Service, PersistentVolumeClaim і Secret та
додайте параметри до Server.

З Helm chart Server використовуйте випуск chart, який запускає Server 3.52.1
або новіший. Chart не потребує власних значень для Waterline: `config.extraEnv`
потрапляє в кожен pod Server через спільний ConfigMap, а `auth.extra` додає
записи до Secret chart. З `auth.existingSecret` натомість додайте ключ
`DW_VIEWER_TOKEN` до власного Secret.

```yaml
config:
  extraEnv:
    DW_WATERLINE_ENABLED: "true"
    DW_WATERLINE_ENV_NAME: production
    DW_WATERLINE_ENV_COLOR: red
auth:
  extra:
    DW_VIEWER_TOKEN: replace-with-a-long-random-token
server:
  ingress:
    enabled: true
    hosts:
      # Keep your existing API host entries next to this one.
      - host: waterline.example.com
        paths:
          - path: /waterline
            pathType: Prefix
    tls:
      - secretName: waterline-tls
        hosts:
          - waterline.example.com
```

Без chart додайте ті самі змінні до `env` контейнера Server або до ConfigMap і
Secret, які він читає:

```yaml
env:
  - name: DW_WATERLINE_ENABLED
    value: "true"
  - name: DW_VIEWER_TOKEN
    valueFrom:
      secretKeyRef:
        name: durable-workflow
        key: DW_VIEWER_TOKEN
```

Сесії зберігаються в базі даних Server, тож кожна репліка приймає сесію,
створену іншою реплікою. Перевірки liveness і readiness залишаються на
`/api/health` і `/api/ready` Server; маршрут образу `/up` зник.

## Зворотний проксі та базовий шлях {#reverse-proxy-and-base-path}

- **Формат шляху.** `DW_WATERLINE_PATH` — абсолютний шлях із початковою
  скісною рискою й без кінцевої, наприклад `/waterline` або `/ops/waterline`.
  `WATERLINE_PATH` образу не мав початкової скісної риски (`waterline`). Шлях
  не може бути під `/api` або `/metrics`.
- **Не відрізайте префікс.** Server записує шлях у сторінку, URL ресурсів і
  `Path` cookie. Щоб обслуговувати Waterline за адресою
  `https://ops.example.com/ops/waterline/`, задайте
  `DW_WATERLINE_PATH=/ops/waterline` і передавайте цей шлях без змін:

  ```nginx
  location /ops/waterline/ {
      proxy_pass http://durable-workflow-server:8080;
      proxy_set_header Host $host;
      proxy_set_header X-Forwarded-Proto $scheme;
  }
  ```

  У Traefik маршрутизуйте `PathPrefix(/ops/waterline)` без middleware
  strip-prefix.
- **Окреме ім’я хоста.** `WATERLINE_DOMAIN` зник. Дайте UI власне ім’я хоста
  через правило проксі або ingress, яке спрямовує цей хост на Server.
  Віддавайте перевагу окремому origin (схема, хост і порт) для Waterline, а не
  спільному з іншими вебзастосунками: будь-яка сторінка на тому самому origin
  може використовувати cookie сесії браузера.
- **TLS на проксі.** Server не завершує TLS. За HTTPS-проксі залишайте
  `DW_WATERLINE_COOKIE_SECURE=true` (типове значення).
- **Лише шлях UI.** UI викликає тільки `{path}/session` і `{path}/api/*`.
  Для нього проксі не мусить відкривати браузерам `/api` Server.
- **Зберігайте політику.** Проксі може додавати заголовки на кшталт
  `Strict-Transport-Security`, але не повинен послаблювати
  Content-Security-Policy, яку надсилає Server.

[Довідник Server](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#operator-ui-waterline)
описує все, що обслуговується під цим шляхом.

## Вхід і ролі {#sign-in-and-roles}

Образ звертався до Server з одним спільним `WATERLINE_SERVER_TOKEN` і сам
обмежував записи через `WATERLINE_ACCESS_MODE`. UI у складі Server відмовляється
від обох:

- Кожна людина вставляє токен Server на сторінці входу: токен `viewer`,
  `operator` або `admin`, облікові дані runtime з однією з цих ролей або
  `DW_AUTH_TOKEN`. Облікові дані worker і метрик для входу не підходять.
- Server обмінює токен на cookie сесії
  (`__Secure-dw_waterline_session`, `HttpOnly`, `SameSite=Strict`). У
  `dw_waterline_sessions` він зберігає лише хеш ідентифікатора сесії. Браузер
  ніколи не зберігає токен.
- Параметр "Read only for this session" на сторінці входу виконує вхід як
  глядач незалежно від ролі токена, як це робив
  `WATERLINE_ACCESS_MODE=read_only`.
- Глядач може виконувати query workflow, як дозволяв режим лише для читання в
  образі.
- Сесія завершується через `DW_WATERLINE_SESSION_TTL_SECONDS` (типово 8
  годин), через `DW_WATERLINE_SESSION_IDLE_SECONDS` без використання (типово
  30 хвилин), під час виходу або коли змінюються облікові дані, з якими
  виконано вхід. Ротація `DW_OPERATOR_TOKEN` або відкликання облікових даних
  runtime завершує їхні сесії під час наступного запиту.
- Облікові дані runtime, прив’язані до орендаря, бачать лише свій простір
  імен. Використовуйте їх, щоб закріпити людей за простором імен, як це робив
  `WATERLINE_NAMESPACE`. Такі облікові дані не бачать панелі огляду й сторінок
  здоров’я, які читають системні маршрути всього Server; для них потрібен
  статичний рольовий токен, наприклад `DW_VIEWER_TOKEN`.
- Запити, що щось змінюють, потребують CSRF-токена сесії, який надсилає UI.
  Міжсайтові запити відхиляються.

`WATERLINE_ALLOW_UNAUTHENTICATED` не має заміни. Якщо образ захищав проксі з
автентифікацією, залиште його й перед Server; за ним люди однаково входять із
токеном Server.

## Параметри {#settings}

Сервісний образ, його файл Compose і конфігурація пакета всередині нього
читають 44 параметри `WATERLINE_*`. Чотири мають заміну в Server. Решта 40
зникли, переважно тому, що процесу, бази даних чи вбудованого режиму, які вони
налаштовували, більше немає.

| Параметр | Заміна | Причина |
| --- | --- | --- |
| `WATERLINE_PATH` | `DW_WATERLINE_PATH` (типово `/waterline`) | Те саме призначення. Додайте початкову скісну риску. Також потрібен `DW_WATERLINE_ENABLED=true`. |
| `WATERLINE_ENV_NAME` | `DW_WATERLINE_ENV_NAME` | Та сама позначка, не більше 64 символів. Стара назва ще читається з попередженням, якщо нову не задано. |
| `WATERLINE_ENV_COLOR` | `DW_WATERLINE_ENV_COLOR` | Приймає назву кольору, а не hex-значення; див. [кольори позначки середовища](#environment-badge-colors). Стара назва ще читається з попередженням. |
| `WATERLINE_WORKER_STALE_AFTER_SECONDS` | `DW_WORKER_STALE_AFTER_SECONDS` | Server вирішує, коли worker застарів. Образ уже ігнорував цей параметр у сервісному режимі. |
| `WATERLINE_BACKEND` | Зник | Server сам обслуговує UI; немає backend-адаптера, який треба обирати. |
| `WATERLINE_SERVER_ENDPOINT` | Зник | UI обслуговує той самий Server, який він читає, на тому самому origin. |
| `WATERLINE_SERVER_TOKEN` | Зник | Спільного токена немає. Кожна людина входить із власним `DW_VIEWER_TOKEN`, `DW_OPERATOR_TOKEN`, `DW_ADMIN_TOKEN` або обліковими даними runtime. |
| `WATERLINE_NAMESPACE` | Зник | Обирається в UI для кожної сесії. Облікові дані runtime, прив’язані до орендаря, закріплюють один простір імен. |
| `WATERLINE_ACCESS_MODE` | Зник | Вирішує роль токена. Для `read_only` використовуйте токен `viewer` або "Read only for this session"; для `operator` — токен `operator` або `admin`. |
| `WATERLINE_ALLOW_UNAUTHENTICATED` | Зник | Анонімного доступу немає. |
| `WATERLINE_READ_ONLY` | Зник | Параметр вбудованого хоста. Використовуйте токен `viewer`. |
| `WATERLINE_DOMAIN` | Зник | UI обслуговується на хості Server. Для окремого імені хоста використовуйте проксі. |
| `WATERLINE_LOCALE` | Зник | UI у складі Server доступний лише англійською. |
| `WATERLINE_SERVER_REQUEST_TIMEOUT` | Зник | Проміжного кроку PHP→Server немає. |
| `WATERLINE_BROWSER_REQUEST_TIMEOUT` | Зник | UI використовує фіксований бюджет запиту. Очікування update використовує власний `wait_timeout_seconds` із запасом. |
| `WATERLINE_MIGRATION_TIMEOUT_SECONDS` | Зник | Бази даних Waterline для міграції немає. Сесії використовують базу даних Server і її `schema-upgrade`. |
| `WATERLINE_RUNTIME_ENVIRONMENT_OVERRIDES` | Зник | Поведінка кешу конфігурації Laravel. |
| `WATERLINE_ENGINE_SOURCE` | Зник | Вибір у вбудованому режимі між таблицями Workflow 1 і 2. Імпортуйте історію Workflow 1 у Server через `POST /api/workflows/import/waterline-v1`. |
| `WATERLINE_HYBRID_MIGRATION_VIEW` | Зник | Об’єднаний список Workflow 1 і 2 у вбудованому режимі. |
| `WATERLINE_WORKFLOW_SORT_COLUMN` | Зник | Порядок списку Workflow 1 у вбудованому режимі. Server упорядковує run за часом запуску, потім за ID. |
| `WATERLINE_HEALTH_TASK_DISPATCH_MODE` | Зник | Готовність черги Laravel у вбудованому режимі. |
| `WATERLINE_SOURCE_CONTEXT` | Зник | Фрагменти вихідного коду винятків у вбудованому режимі, від яких відмовилися. |
| `WATERLINE_SAVED_VIEWS_ENABLED` | Зник | Збережені подання доступні завжди й зберігаються в браузері. |
| `WATERLINE_SAVED_VIEW_SCOPE` | Зник | Збережені подання прив’язані до браузера. |
| `WATERLINE_PREFERENCES_SCOPE` | Зник | Налаштування прив’язані до браузера. |
| `WATERLINE_RUN_DIAGNOSTICS_ACTIVITY_FAILURE_REPEAT_THRESHOLD` | Зник | В UI зафіксовано 3 повтори. |
| `WATERLINE_RUN_DIAGNOSTICS_WORKFLOW_TASK_FAILURE_ATTEMPT_THRESHOLD` | Зник | В UI зафіксовано 3 спроби. |
| `WATERLINE_RUN_DIAGNOSTICS_HISTORY_BUDGET_WARNING_RATIO` | Зник | Тиск на бюджет історії повідомляє Server. Його пороги відповідають `DW_V2_CONTINUE_AS_NEW_EVENT_THRESHOLD` і `DW_V2_CONTINUE_AS_NEW_SIZE_BYTES_THRESHOLD`. |
| `WATERLINE_RUN_DIAGNOSTICS_CONDITION_WAIT_SLA_SECONDS` | Зник | В UI зафіксовано 300 секунд. |
| `WATERLINE_CAPACITY_EVIDENCE_TENANT` | Зник | Від endpoint доказів місткості відмовилися. |
| `WATERLINE_CAPACITY_PLAN_VERSION` | Зник | Від endpoint доказів місткості відмовилися. |
| `WATERLINE_WORKFLOW_STORAGE_CONNECTION` | Зник | Підключення до бази даних workflow у вбудованому режимі. Server використовує власні параметри бази даних. |
| `WATERLINE_WORKFLOW_DB_CONNECTION`, `WATERLINE_WORKFLOW_DB_DRIVER`, `WATERLINE_WORKFLOW_DB_HOST`, `WATERLINE_WORKFLOW_DB_PORT`, `WATERLINE_WORKFLOW_DB_DATABASE`, `WATERLINE_WORKFLOW_DB_USERNAME`, `WATERLINE_WORKFLOW_DB_PASSWORD`, `WATERLINE_WORKFLOW_DB_SOCKET` (8 параметрів) | Зник | Підключення до бази даних workflow у вбудованому режимі, як вище. Їхні псевдоніми `DW_WATERLINE_DB_*` і `DW_WV_WATERLINE_DB_*` теж зникли; приберіть їх із середовища Server. |
| `WATERLINE_IMAGE`, `WATERLINE_PORT`, `WATERLINE_APP_URL` | Зник | Вхідні дані файлу Compose для образу. UI постачається з образом і портом Server. |
| `WATERLINE_VERSION` | Зник | Аргумент збірки образу. UI ідентифікує версія Server. |

Інші вхідні дані образу теж зникли:

- `APP_URL`, `APP_KEY` та інші параметри Laravel (`APP_*`, `CACHE_*`,
  `LOG_*`, `SESSION_*`).
- `DATABASE_URL`, `DB_CONNECTION` і `DB_*` для власної бази даних Waterline,
  а також том `/data`. Не плутайте їх із власними параметрами `DB_*` Server,
  які залишаються.
- `PORT`. UI слухає порт Server.
- `DURABLE_WORKFLOW_SERVER_ENDPOINT`, `DURABLE_WORKFLOW_SERVER_TOKEN` і
  `DURABLE_WORKFLOW_NAMESPACE` з файлу Compose.
- Ключі конфігурації без змінної середовища: `middleware`,
  `api_middleware`, `authorization.gates.*`, `observability.workflow_types`,
  `source_context.additional_roots` і `capacity_evidence.*`.

Нові параметри Server без відповідника в образі:

| Параметр | Типово | Значення |
| --- | --- | --- |
| `DW_WATERLINE_ENABLED` | `false` | Обслуговувати UI. |
| `DW_WATERLINE_COOKIE_SECURE` | `true` | Позначати cookie сесії як `Secure`. Задавайте `false` лише для звичайного HTTP на машині розробника. |
| `DW_WATERLINE_SESSION_TTL_SECONDS` | `28800` | Абсолютний строк життя сесії, від 300 до 86400 секунд. |
| `DW_WATERLINE_SESSION_IDLE_SECONDS` | `1800` | Скільки сесія може залишатися невикористаною, від 60 секунд до строку життя. |
| `DW_VIEWER_TOKEN` | не задано | Токен лише для читання для людей, які тільки переглядають. Він має відрізнятися від усіх інших токенів. |

### Кольори позначки середовища {#environment-badge-colors}

Образ приймав hex-значення й показував усе нерозпізнане нейтральним сірим.
Server приймає лише наведені назви й відмовляється запускатися, коли UI
ввімкнено, а колір інший. Це стосується й hex-значення, залишеного в
`WATERLINE_ENV_COLOR`, яке Server досі читає. Перетворіть його:

| Значення в образі | Значення в Server |
| --- | --- |
| `#0d6efd` або `#2563eb` | `blue` |
| `#198754` або `#28a745` | `green` |
| `#6f42c1` або `#7746ec` | `purple` |
| `#dc3545` | `red` |
| `#fd7e14` | `orange` |
| `#ffc107` | `yellow` |
| Будь-яке інше значення | `neutral` (типове) |

Колір також потребує назви: Server відхиляє `DW_WATERLINE_ENV_COLOR` без
`DW_WATERLINE_ENV_NAME`.

## Від чого відмовилися {#what-was-dropped}

Цих можливостей образу немає в UI у складі Server:

| Можливість | Причина |
| --- | --- |
| Мови інтерфейсу, крім англійської | UI у складі Server доступний лише англійською. |
| Фрагменти вихідного коду винятків | Вони читали PHP-код із вбудованого Laravel-хоста. Server не має вихідного коду застосунку. |
| Серіалізовані PHP винятки й журнали Workflow 1 | Лише вбудовані таблиці Workflow 1. Образ завжди показував їх порожніми. |
| Контекст застосунку й посилання на сутності для кожного типу workflow | Налаштовувалися лише в PHP-конфігурації хоста, без змінної середовища. Пошукові атрибути залишаються видимими на сторінці run. |
| Іменовані групи класифікації workflow | Вони бралися з PHP-конфігурації хоста. Натомість фільтруйте за точним типом workflow. |
| Фільтри "labels" та "indexed metadata" вбудованого режиму | Лише вбудований режим. Фільтруйте за пошуковими атрибутами мовою запитів Server. |
| Панель відмов за областю простору імен | Мала сенс лише для списку дозволених просторів імен окремого вбудованого застосунку. Server відхиляє неправильний простір імен у кожному запиті. |
| Подання всього кластера через усі простори імен | Читання Server виконуються в межах простору імен. Перемикайте простори імен в UI. |
| Endpoint доказів місткості простору імен | Жодна сторінка ним не користувалася. Server і далі публікує ці докази в `GET /api/system/operator-metrics`. |
| Банери backend, режиму обслуговування й застарілих ресурсів | Backend один, токена розгортання немає, режим обслуговування Laravel не застосовується, а ресурси вбудовано в бінарний файл. Натомість показано роль сесії. |
| Збережені на сервері подання й налаштування | Бази даних Waterline немає. Вони зберігаються в браузері. |
| Власний JSON API Waterline (`/waterline/api/*`) | Див. [скрипти й споживачі API](#scripts-and-api-consumers). |
| Запис зашифрованих вхідних даних signal | Образ шифрував вхідні дані через PHP SDK. Браузер показує захищені payload як захищені, але не може записувати зашифровані вхідні дані. |

Доки пізніший Server не додасть JSON-попередній перегляд, сторінка run і
каталог служб не можуть показати результат activity чи виклику служби, що
зберігається як закодований payload. Замість значення вони повідомляють про
це.

## Скрипти й споживачі API {#scripts-and-api-consumers}

Власний JSON API образу під `/waterline/api/*` не входить до UI у складі Server.
На Server `{path}/api/*` — це власний API Server, автентифікований сесією
браузера й захищений CSRF-токеном. Він відповідає у форматах відповідей Server,
а не Waterline, і відхиляє заголовок `Authorization`.

Натомість спрямовуйте scripts, dashboards та агентів на `/api/*` Server із
bearer-токеном. Який маршрут стоїть за кожною сторінкою й дією, показує
[Waterline і Server API](./waterline-operator-api.md). Перевірки здоров’я
переходять із `/up` образу на `/api/health` і `/api/ready` Server.

## Пов’язані посібники {#related-guides}

- [Моніторинг](./monitoring.md) описує подання Waterline та UI у складі
  Server.
- [Server](./polyglot/server.md) описує роботу Server.
- [Сумісність](./compatibility.md) перелічує підтримувані випуски Waterline.
