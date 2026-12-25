---
title: Запуск Server у production
description: Встановіть Server для production на одній машині, на кількох або в Kubernetes, з токенами, HTTPS, резервними копіями й оновленнями.
tags:
  - deployment
  - operations
  - kubernetes
  - docker
keywords:
  - production
  - docker compose
  - helm
  - резервна копія
  - оновлення
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Запуск Server у production {#self-hosting-deployments}

Server складається з однієї програми та однієї бази даних. Планувальник, черга
чи Redis йому не потрібні, а свої таблиці він створює під час першого запуску.
Ваші worker-и є окремими програмами, які до нього під'єднуються.

Виберіть, де він працюватиме:

| У вас є | Використайте |
| --- | --- |
| Одна машина | [Docker Compose](#single-node-production) з MySQL. Звичайний вибір для початку |
| Kubernetes | [Helm-чарт](#helm-chart-for-kubernetes) із власною базою даних |
| Кілька машин, бо API має працювати й тоді, коли одна зупиниться | [Кілька Server](#small-clustered-deployments) за балансувальником навантаження |

Щоб спробувати Server на власній машині, скористайтеся коротшими командами зі
[сторінки Server](./polyglot/server.md).

## Вибір бази даних {#database}

| База даних | Версії, які ми перевіряємо | Підходить для |
| --- | --- | --- |
| SQLite | вбудована | Одного Server, щоб спробувати |
| PostgreSQL | 17 і 18 | Production |
| MySQL | 8.0 і 8.4 | Production |
| MariaDB | 10.11 | Випадків, коли ви вже її використовуєте. Спершу перевірте її під своїм навантаженням |

Беріть версію, яку постачальник ще підтримує. TiDB, Vitess, PlanetScale та інші
розподілені бази даних ми не перевіряємо.

## Одна машина {#single-node-production}

1. Завантажте файл Compose:

   ```bash
   curl -fsSLO %%artifact.serverComposeUrl%%
   ```

2. Збережіть свої налаштування як `durable-workflow.prod.env` поза системою
   контролю версій. Замініть кожне значення, що починається з `replace`,
   наприклад виводом `openssl rand -hex 32`:

   ```env
   %%artifact.serverImageEnv%%

   DB_DATABASE=durable_workflow
   DB_USERNAME=workflow
   DB_PASSWORD=replace-with-random-password
   DB_ROOT_PASSWORD=replace-with-random-root-password

   DW_AUTH_TOKEN=replace-with-random-shared-token
   DW_WORKER_TOKEN=replace-with-worker-token
   DW_OPERATOR_TOKEN=replace-with-operator-token
   DW_ADMIN_TOKEN=replace-with-admin-token
   ```

3. Запустіть Server:

   ```bash
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml up -d --wait
   ```

4. Перевірте, що він відповідає:

   ```bash
   curl http://localhost:8080/api/ready
   ```

Server слухає лише `127.0.0.1:8080`, а MySQL недоступна ззовні. Перш ніж ним
користуватимуться інші, зробіть те, що описано у двох наступних розділах.

## Токени та HTTPS {#security}

- **Поставте перед Server зворотний проксі з HTTPS.** Власного HTTPS він не має.
  Дайте проксі достатньо часу для [довгих
  запитів](#worker-long-poll-timeout-budgets) worker-ів.
- **Дайте кожній програмі лише той токен, який їй потрібен:**

  | Токен | Для кого |
  | --- | --- |
  | `DW_WORKER_TOKEN` | Для worker-ів |
  | `DW_OPERATOR_TOKEN` | Для вашого застосунку, `dw` і людей, які запускають workflow, надсилають їм signal-и або скасовують їх |
  | `DW_ADMIN_TOKEN` | Для керування namespace і налаштуваннями |
  | `DW_AUTH_TOKEN` | Ні для кого. Він дає змогу робити все, що й токен адміністратора. Тримайте його в таємниці |

- **Шифруйте з'єднання з базою даних,** якщо вона на іншій машині, див. [TLS
  бази даних](./polyglot/server-config-reference.md#database-tls).
- **Аргументи, результати й повідомлення про помилки зберігаються як є.** Якщо
  вони містять персональні дані, [шифруйте їх в
  SDK](./polyglot/payload-protection.md) і задайте, як довго
  [зберігати](./retention.md) завершені workflow. ID workflow і search
  attributes ніколи не шифруються.

## Резервні копії {#backups}

Копіюйте дві речі разом, перед кожним оновленням і за розкладом:

- **Базу даних.** У ній усі workflow.
- **Том `server_storage`,** змонтований у `/app/storage`. У ньому [великі
  значення](./features/external-payload-storage.md), якщо ви зберігаєте їх поза
  базою даних.

Разом із резервною копією тримайте файл налаштувань і версію образу. Усі кроки
описує [процедура резервного копіювання та
відновлення](https://github.com/durable-workflow/server/blob/main/docs/self-hosted-backup-and-restore.md).
Спробуйте відновлення один раз, перш ніж воно вам знадобиться.

## Оновлення Server {#upgrading}

Прочитайте [примітки до
випуску](https://github.com/durable-workflow/server/releases) кожної версії між
вашою та новою. У них сказано, чи змінюється схема бази даних.
Server 3.77.1 також потребує
[нових worker-ів](./compatibility.md#runtime-protocol-compatibility).
Після Server 3.79.0
[оновіть і worker-и](./compatibility.md#after-server-3-79).

**Схема не змінюється:** зробіть резервну копію, змініть `DW_SERVER_IMAGE` у
налаштуваннях і виконайте:

```bash
docker compose --env-file durable-workflow.prod.env \
  -f docker-compose.published.yml up -d --wait
```

Якщо у вас кілька Server, [замінюйте їх по
одному](./polyglot/worker-build-id-rollout.md#replace-servers).

**Схема змінюється:** потрібно зупинити всі Server.

1. Зупиніть Server, а базу даних залиште працювати:

   ```bash
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml stop server
   ```

2. Зробіть резервну копію. Це єдиний шлях назад, бо старіший Server відхиляє
   нову схему.
3. Змініть `DW_SERVER_IMAGE` у налаштуваннях і запустіть Server, як описано вище.
   Він сам оновить схему.

Версії можна пропускати, якщо немає відкритих запусків. Лише версія, старіша за 3.59.0, спершу потребує
[кроку із Server 3.75.1](https://github.com/durable-workflow/server/blob/main/docs/upgrading.md#from-358-or-older).

## Workflow, які чекають місяцями {#long-waits}

Якщо ваші workflow чекають тижнями чи місяцями, пошукайте старі запуски, перш ніж
оновлювати Server або SDK до нової minor-версії.

**Відкритий запуск продовжується після оновлення до наступної minor-версії,**
наприклад з 3.77 до 3.78, з будь-яким SDK. Запуск, що почався двома minor-версіями
раніше, може зупинитися з помилкою. Patch-версії, як-от з 3.77.1 до 3.77.2, не
враховуються.

Тож шукайте запуски, що почалися до вашого останнього оновлення minor-версії. Вкажіть
його час і зробіть це в кожному namespace:

```bash
dw workflow:list --status=running --query='StartTime < "2026-12-24T18:00:00Z"'
```

Якщо список порожній, оновлюйте. Якщо ні, є два шляхи:

- **Зачекайте з оновленням,** доки ці запуски не завершаться.
- **Продовжте їх новим запуском (continue-as-new).** Новий запуск має свіжу історію від версії, яку ви
  використовуєте зараз, тож він продовжиться й після наступного оновлення.

Для другого шляху workflow має бути готовий. Нехай він чекає на свою дату або на
сигнал, залежно від того, що настане раніше, і
[продовжується новим запуском](./features/continue-as-new.md), коли надійде сигнал.
Передавайте аргументом дату, а не кількість днів. Потім надішліть сигнал запускам зі
списку:

```bash
dw batch:signal renew --manifest=renew.jsonl \
  --query='StartTime < "2026-12-24T18:00:00Z"'
```

Виконайте першу команду ще раз. Якщо вона досі показує запуски, повторіть сигнал із новим
файлом маніфесту. Коли список порожній, можна оновлювати.

### Якщо запуск зупинився після оновлення {#stopped-after-upgrade}

Запуск лишається відкритим, а помилку видно в журналі worker і у
[Waterline](./monitoring.md#built-in-waterline). Worker порівнює кожен крок з історією,
тому зупиняється, а не йде іншим шляхом. Поверніться до версії SDK, якою користувалися
раніше, і запуск продовжиться з того місця, де був. Це працює, доки Server приймає цю
версію.

## Kubernetes {#helm-chart-for-kubernetes}

Потрібна база даних поза чартом і два Secret: один із `DB_USERNAME` і
`DB_PASSWORD`, другий із [токенами](#security).

```bash
helm install durable-workflow \
  %%artifact.helmChartRepository%% \
  --version %%artifact.helmChartVersion%% \
  --namespace durable-workflow --create-namespace \
  -f my-values.yaml
```

Повний `my-values.yaml` є в [README
чарту](https://github.com/durable-workflow/server/tree/main/k8s/helm/durable-workflow).
Що варто знати:

- Чарт %%artifact.helmChartVersion%% встановлює Server
  %%artifact.helmChartAppVersion%%. Вони мають окремі номери версій.
- Типово працює один Server. Щоб мати більше, чарт вимагає том, яким можуть
  користуватися кілька pod-ів, `ReadWriteMany`.
- Перед оновленням прочитайте [примітки до
  оновлення](%%artifact.helmChartUpgradeUrl%%) кожної проміжної версії чарту.
  Коли змінюється схема, зменште кількість Server до нуля, зробіть резервну
  копію й оновіть із `native.schemaUpgrade.enabled=true`.

### Ваші worker-и в Kubernetes {#sdk-workers-on-kubernetes}

Worker — це звичайний Deployment із вашим власним образом. Спочатку створіть
Secret:

```bash
kubectl -n durable-workflow create secret generic orders-worker-auth --from-literal=token="$DW_WORKER_TOKEN"
```

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: orders-worker
  namespace: durable-workflow
spec:
  replicas: 2
  selector:
    matchLabels:
      app: orders-worker
  strategy:
    type: RollingUpdate
    rollingUpdate:
      maxUnavailable: 0
      maxSurge: 1
  template:
    metadata:
      labels:
        app: orders-worker
    spec:
      automountServiceAccountToken: false
      terminationGracePeriodSeconds: 75
      containers:
        - name: worker
          image: registry.example.com/acme/orders-worker:release-id
          env:
            - name: DURABLE_WORKFLOW_SERVER_URL
              value: http://durable-workflow-server.durable-workflow.svc.cluster.local:8080
            - name: DURABLE_WORKFLOW_NAMESPACE
              value: default
            - name: DURABLE_WORKFLOW_TASK_QUEUE
              value: orders
            - name: DURABLE_WORKFLOW_WORKER_ID
              valueFrom:
                fieldRef:
                  fieldPath: metadata.uid
            - name: DURABLE_WORKFLOW_WORKER_TOKEN
              valueFrom:
                secretKeyRef:
                  name: orders-worker-auth
                  key: token
          resources:
            requests:
              cpu: 100m
              memory: 128Mi
            limits:
              cpu: "1"
              memory: 512Mi
```

Go, PHP і Python самі читають [ці змінні](./polyglot/sdk-environment.md). У Rust
і TypeScript їх читає ваша програма. Worker не має HTTP-порту, тож і перевірки
стану в нього немає. Щоб побачити, чи він працює, виконайте
`dw task-queue:describe orders`.

### Як зупинити worker без втрати роботи {#sdk-worker-pod-shutdown}

Docker і Kubernetes надсилають SIGTERM, чекають, а потім примусово зупиняють
контейнер. Після сигналу worker не просить нових завдань і завершує поточні разом з їхніми
локальними activity. Завдання, яке вже було на шляху до нього, не губиться: цей worker ще
виконає його або його отримає інший.

| SDK | Що робите ви | Час на завершення за замовчуванням |
| --- | --- | --- |
| Go | Передайте в `Run` контекст із `signal.NotifyContext(ctx, syscall.SIGTERM)` | 20 секунд |
| PHP | Нічого. Має бути встановлено розширення `pcntl` | Доки не завершиться activity |
| Python | Нічого, про це дбає `await worker.run()` | 30 секунд |
| Rust | `worker.run_until(stop_signal())` | 25 секунд |
| TypeScript | Передайте в `run({ signal })` `AbortSignal`, який спрацьовує на SIGTERM | 25 секунд |

- **Дайте контейнеру більше часу, ніж має worker.** Docker зупиняє його через 10
  секунд, а Kubernetes через 30. Задайте `stop_grace_period` у своєму файлі
  Compose або `terminationGracePeriodSeconds`, як у прикладі вище.
- Запускайте програму напряму, а не через shell, інакше вона ніколи не отримає
  сигнал: `ENTRYPOINT ["python", "worker.py"]`.
- Activity, яка триває довше за цей час, обривається й
  [виконується знову](./defining-workflows/activities.md#options).

### Масштабування worker-ів до нуля {#sdk-workers-from-zero}

KEDA може запускати worker-и, коли надходять завдання. Задайте
`DW_METRICS_TOKEN` на Server, дозвольте Prometheus читати
`/metrics?namespace=default` і масштабуйте за таким запитом:

```promql
(
  sum(dw_task_queue_dispatchable_tasks{namespace="default",task_queue="orders"})
  + sum(dw_task_queue_leased_tasks{namespace="default",task_queue="orders"})
)
or (vector(0) and on() up{job="durable-workflow-server"} == 1)
```

Усе потрібне є в [прикладах
файлів](https://github.com/durable-workflow/server/tree/main/k8s/helm/examples/autoscaling).

## Кілька Server {#small-clustered-deployments}

З кількома Server API працює й тоді, коли один зупиняється. Окремий workflow від
цього не стає швидшим, і
[розклади](./features/schedules.md#pass-size-and-bursts) теж не запускаються
швидше.

| Усім Server потрібні | Інакше |
| --- | --- |
| Та сама база даних PostgreSQL або MySQL. SQLite працює лише з одним Server | Вони не можуть розподілити роботу |
| Той самий том у `/app/storage` | Один не може прочитати великі значення, які зберіг інший |
| Ті самі токени й той самий `DW_SERVER_KEY` | Токен працює на одному Server і не працює на іншому |
| Кожному власний `DW_SERVER_ID`, типово ім'я хоста | Не видно, який із них відповів |
| Балансувальник навантаження, що перевіряє `GET /api/ready` | Запити потрапляють до Server, який втратив свою базу даних |
| Кожному чотири [з'єднання з базою даних](#sql-connection-budgets) | Деякі не можуть під'єднатися |

Балансувальник навантаження може надсилати кожен запит до будь-якого Server.
Створіть схему, перш ніж запускати перший: виконайте образ один раз із командою
`schema-bootstrap`.

**Перевірте том самостійно,** бо `dw storage:test` перевіряє лише той Server,
який відповідає:

```bash
docker exec server-a touch /app/storage/shared-check
docker exec server-b ls /app/storage/shared-check
docker exec server-a rm /app/storage/shared-check
```

Ці обмеження діють для кожного Server окремо, тож сума зростає з їхньою
кількістю: `DW_WORKER_LONG_POLL_MAX_CONCURRENT`,
`DW_QUERY_TASK_POLL_MAX_CONCURRENT` і `DW_AUTH_FAILURE_LIMIT`. Укажіть у
`DW_TRUSTED_PROXIES` свій балансувальник навантаження, інакше всі клієнти
матимуть один спільний лічильник невдалих входів.

Ми перевіряємо це з двома й трьома Server. Під час аварійного перемикання самої
бази даних `/api/ready` повертає помилку, і клієнти отримують помилки, доки вона
не відновиться. **Повного тесту аварійного перемикання ми не публікували,** тож
відрепетируйте своє, перш ніж на нього покладатися. Одна інсталяція не може
працювати в кількох регіонах одночасно. Якщо ваші плани йдуть далі, допоможе
[Підтримка](./support.md).

## Тайм-аути проксі {#worker-long-poll-timeout-budgets}

Коли роботи немає, запит worker-а на роботу лишається відкритим до 60 секунд.
Якщо проксі, балансувальник навантаження або брандмауер закриває його раніше, у
журналі worker-а з'являються помилки 502 і 504, а завдання починаються пізніше.

**Дозвольте щонайменше 75 секунд без даних** на кожній ділянці шляху. У Nginx:

```nginx
proxy_read_timeout 75s;
```

## З'єднання з базою даних {#sql-connection-budgets}

Кожен Server відкриває щонайбільше чотири. Поки ви замінюєте Server по одному,
працює на один більше. Резервному копіюванню та іншим інструментам теж потрібно
кілька. Worker-и й клієнти до бази даних не під'єднуються.

Пул з'єднань між Server і PostgreSQL, як-от PgBouncer, може порушити транзакції
та підготовлені запити. Під'єднуйтеся напряму або спершу перевірте свій пул і
його режим.

## Перевірки стану {#readiness-contract}

| Адреса | Для чого |
| --- | --- |
| `GET /api/ready` | Для балансувальників навантаження і щоб дочекатися нового Server. Відповідає 200, коли базу даних можна прочитати і її схема підходить |
| `GET /api/health` | Для швидкого погляду. Не проходить, коли база даних недоступна, тож не перезапускайте через це Server |

Жодна не потребує токена. Про метрики й сповіщення див.
[Моніторинг](./monitoring.md).
