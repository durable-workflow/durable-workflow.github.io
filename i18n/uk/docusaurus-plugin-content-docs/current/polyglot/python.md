---
sidebar_position: 4
tags:
  - Python
  - SDK
  - workers
  - polyglot
keywords:
  - sample-app
  - Python SDK
  - durable_workflow Client
  - worker Python
  - асинхронний клієнт workflow
---

import PythonPackageReleaseLink from '@site/src/components/PythonPackageReleaseLink';

# Python SDK {#python-sdk}

Він дозволяє процесам Python запускати, спостерігати, надсилати signal і
скасовувати workflow через control-plane API та реєструватися як worker
для виконання завдань workflow й activity.

## Спробуйте Sample App {#try-the-sample-app}

Застосунок [`python-django`](https://github.com/durable-workflow/sample-app/tree/main/apps/python-django) у Sample App — це
проєкт Django, який виконує свій workflow за допомогою Python SDK. Клонуйте Sample App або
[відкрийте його в GitHub Codespaces](https://codespaces.new/durable-workflow/sample-app?quickstart=1&ref=main)
і виконайте:

<!-- docs-example id="sdk.python.sample-app-python-django" -->
```bash
scripts/dev python-django
```

Команда запускає локальні Server і Waterline, а потім застосунок та його worker.
README застосунку перелічує файли, з яких варто почати читання, а
`scripts/dev test python-django` запускає на ньому спільний сценарій схвалення замовлення.

Встановлення пакета, quickstart, довідник API й приклад репозиторію нижче
залишаються прямими шляхами для користувачів без Sample App.

SDK використовує ту саму надійну модель, що й пакет PHP: спільні ID
екземплярів і виконань, події історії, черги й ключі типів.
Worker Python може виконувати activity для workflow PHP і навпаки.

Порівняння PHP SDK, Python SDK, Rust SDK і `dw` наведено в
[можливостях клієнтів і worker](/docs/polyglot/cli-python-parity/).

Сигнатури конструкторів, типи результатів, класи винятків і назви метрик є
в згенерованому [довіднику API Python SDK](https://python.durable-workflow.com/).

Python SDK 2.5.0 додає необов'язковий обмежений кеш історії для sticky execution.
Використовуйте Server 2.5.10 або новіший і вмикайте кеш для кожного worker.
Дивіться [переносну спорідненість workers](/docs/polyglot/portable-worker-affinity) та
[посібник Python і готовий приклад](https://python.durable-workflow.com/guides/sticky-execution/).

Quickstart нижче використовує локальні значення самостійного Server.

## Вимоги {#requirements}

- Python 3.10 чи новіший
- Docker для локального Server цього quickstart або наявний
  [самостійний Server](/docs/polyglot/server)

## Встановлення {#installation}

Встановіть <PythonPackageReleaseLink authority="qualified">стабільний реліз
Python SDK</PythonPackageReleaseLink>. Точна вимога генерується з того
самого кортежу, що й quickstart Server. Файл lock чи constraints
може зберегти її для відтворюваності.

<!-- docs-example id="python.sdk.install" -->
```bash
pip install %%artifact.pythonPackagePin%%
```

SDK залежить від [httpx](https://www.python-httpx.org/) для HTTP та пакета
`fastavro` для кодування Apache Avro єдиного публічного кодека payload v2.
Підтримка метрик Prometheus необов'язкова.

## Оновлення worker {#upgrading-workers}

Python SDK 2.14.1 виправляє відбитки `wait_condition()`, які змінювалися між
версіями Python або після перезапуску worker. Оновлюйте разом усі worker, що
використовують одну чергу завдань. Щойно запуск запише відбиток очікування v2,
усі worker, які можуть виконувати його replay, мають залишатися на 2.14.1 або
новішій версії. Не повертайте worker цієї черги до версії SDK нижче 2.14.1.

Застарілі відбитки v1, які більше не збігаються, приймаються як такі, що
неможливо перевірити, тому цей механізм сумісності не виявляє змін предиката.
Лямбда-вирази `wait_condition()` з виразами включення `list`, `dict` або `set`,
розміщені на одному рядку, мають спільний об'єднаний відбиток. У нових
визначеннях workflow розміщуйте такі предикати на окремих рядках, щоб можна
було виявити перемикання між ними. Див.
[примітки щодо сумісності для тегу 2.14.1](https://github.com/durable-workflow/sdk-python/blob/2.14.1/CHANGELOG.md#2141---2026-11-04).

Python SDK 2.15 і 2.16 додають:

- **Sticky-суфікси історії (2.16).** Workers зі sticky-кешем (`sticky_cache_capacity > 0`) оголошують `sticky_history_suffix`. На Server 3.5.0 або новішому sticky-влучання отримує лише історію після закешованої послідовності. Суфікс, що не продовжує закешовану історію точно, відкидається, і завантажується повна історія.
- **Типізовані значення workflow (2.15).** `@workflow.defn(..., typed=True)` декодує аргументи `run` і handlers за їхніми анотаціями, а `result_type=` декодує результати дочірніх workflows і клієнта. Нетипізовані workflows, як і раніше, отримують прості значення, тож поточні історії відтворюються без змін.
- **Ліниві сторінки (2.15).** `Client.iter_workflows`, `Client.iter_history` і `WorkflowHandle.iter_history` переходять за токенами сторінок, тримаючи лише одну сторінку.
  Див. [сторінки списку workflow та історії](#workflow-list-and-history-pages) щодо обходу, відновлення та обробки помилок.
- **Активності запуску (2.15).** `Client.get_run_activities` і `WorkflowHandle.get_activities` повертають типізовані метадані активностей і спроб, а `ActivityInfo.activity_execution_id` надає логічну ідентичність активності.
- **Backoff локальних активностей (2.15.1).** Повторні спроби після кінця списку backoff повторюють останній запис замість негайної повторної спроби.

Повний перелік див. у [журналі змін 2.16.0](https://github.com/durable-workflow/sdk-python/blob/2.16.0/CHANGELOG.md).

Python SDK 2.17 додає `Client.update_outcome` і
`Client.update_outcome_receipt`, щоб читати прийнятий update пізніше без
повторного надсилання. Ці методи потребують `capabilities.update_outcome_reads`
(native Server 3.6.0 або новіший). `update_outcome` за замовчуванням чекає
завершення й піднімає `UpdateStillPending`, якщо update ще не завершився.
Повернене `None` є завершеним результатом null. `update_outcome_receipt` за
замовчуванням використовує етап прийняття й зберігає явний `update_status`.
Приклади для цієї мови наведено в [посібнику Python SDK](https://python.durable-workflow.com/reference/client/#read-an-update-outcome).

Python SDK 2.18 додає:

- **Згенеровані повторні спроби з обмеженням.** `ActivityRetryPolicy.exponential(...)` генерує затримки між повторними спробами activity зі стандартним максимальним інтервалом 60 секунд. Див. [повторні спроби й тайм-аути activity](#activity-retries-and-timeouts).
- **Відмова через бюджет історії завершує запуск помилкою.** Коли Server відхиляє завершення workflow task через перевищення бюджету транзакції історії, worker один раз завершує запуск помилкою `structural_limit` (`WorkflowTaskHistoryLimitExceeded`), а не залишає його заблокованим для replay.

## Швидкий початок {#quickstart}

Ця повна програма Python визначає workflow з однією activity,
запускає його на локальному Durable Workflow Server і чекає результату:

<!-- docs-example id="python.quickstart.worker" -->
```python
import asyncio
import uuid

from durable_workflow import Client, Worker, workflow, activity

@activity.defn(name="greet")
async def greet(name: str) -> dict:
    return {"greeting": f"Hello, {name}!", "length": len(name)}

@workflow.defn(name="greeter")
class GreeterWorkflow:
    def run(self, ctx, *args):
        result = yield ctx.schedule_activity("greet", list(args))
        return result

async def main():
    workflow_id = f"greeting-{uuid.uuid4().hex}"

    async with Client("http://localhost:8080", token="dev-token", namespace="default") as client:
        handle = await client.start_workflow(
            workflow_type="greeter",
            task_queue="default",
            workflow_id=workflow_id,
            input=["world"],
        )

        worker = Worker(
            client,
            task_queue="default",
            workflows=[GreeterWorkflow],
            activities=[greet],
        )

        await worker.run_until(workflow_id=workflow_id, timeout=30.0)
        result = await handle.result(timeout=10.0)

    print(result)  # {"greeting": "Hello, world!", "length": 5}

asyncio.run(main())
```

### Запуск із локальним Server {#running-against-a-local-server}

Програма вище очікує Server на `http://localhost:8080` з локальним
`dev-token`. Найшвидший запуск без вихідного коду: опублікований образ Server:

```bash
export DW_SERVER_IMAGE=%%artifact.serverDockerHubImage%%
export DW_AUTH_TOKEN=dev-token

docker volume create durable-workflow-python-quickstart

docker rm -f durable-workflow-server >/dev/null 2>&1 || true
docker run -d --name durable-workflow-server \
  -p 127.0.0.1:8080:8080 \
  -v durable-workflow-python-quickstart:/app/database \
  -e DW_AUTH_TOKEN="$DW_AUTH_TOKEN" \
  "$DW_SERVER_IMAGE"

until curl -sf http://localhost:8080/api/ready > /dev/null; do sleep 1; done
```

Нативний Server створює схему SQLite та namespace `default` під час
першого запуску, тому окремого кроку bootstrap немає. Production розгортання,
автентифікацію, налаштування бази й TLS описано в
[посібнику налаштування Server](/docs/polyglot/server).

Більший приклад: [`examples/order_processing`](https://github.com/durable-workflow/sdk-python/tree/main/examples/order_processing)
у репозиторії SDK. Стек Docker Compose запускає worker Python і виконує
workflow замовлення наскрізно.

## Довідник API клієнта {#client-api-reference}

Асинхронний `durable_workflow.Client` є публічною точкою входу до HTTP
control-plane і worker. Використовуйте його як async context manager,
щоб пул з'єднань `httpx.AsyncClient` коректно закривався.

```python
from durable_workflow import Client

async with Client(
    "https://workflow.example.com",
    token="shared-token",
    namespace="default",
    timeout=60.0,
) as client:
    info = await client.get_cluster_info()
```

### Конструктор {#constructor}

| Аргумент | Тип | Типове значення | Призначення |
| --- | --- | --- | --- |
| `base_url` | `str` | обов'язковий | Origin Server без `/api`. |
| `token` | `str \| None` | `None` | Один bearer token для control-plane і worker. |
| `control_token` | `str \| None` | `None` | Окремий bearer token control-plane від poll worker. |
| `worker_token` | `str \| None` | `None` | Окремий bearer token worker від операторських викликів. |
| `namespace` | `str` | `"default"` | Цільовий namespace Server через `X-Namespace`. |
| `timeout` | `float` | `60.0` | Перевизначення типового HTTP тайм-ауту. |
| `retry_policy` | `TransportRetryPolicy \| None` | типова політика | Налаштування retry тимчасових помилок HTTP. |
| `metrics` | `MetricsRecorder \| None` | без дій | Метрики клієнта й worker через власний recorder. |
| `payload_size_limit_bytes` | `int` | типове SDK | Відповідність максимальному розміру payload Server. |
| `payload_size_warning_threshold_percent` | `int` | типове SDK | Попередження до досягнення межі payload. |
| `payload_size_warnings` | `bool` | `True` | Вимкнення локальних попереджень розміру в тестах чи контрольованих скриптах. |
| `failure_report_limit_bytes` | `int` | `1048576` | Зменшити ліміт повністю закодованого звіту про помилку. Див. [обмежені звіти про помилки](#bounded-failure-reports). |

`token` є найпростішим варіантом. Якщо задані `control_token` і
`worker_token`, методи control-plane використовують перший, а worker другий.

### Обмежені звіти про помилки {#bounded-failure-reports}

У Python SDK **2.11.0** з’явилися обмеження вихідних звітів про помилки. Типові межі: **62 KiB UTF-8 для повідомлення**, **128 KiB для стека**, **64 KiB для разом серіалізованих необов’язкових деталей і діагностики** та **1 MiB для всього тіла, закодованого HTTPX**. До ліміту тіла входять маркери, екранування JSON, ідентичність оренди та інші команди пакета. Нижчий налаштований або виявлений транспортний ліміт має пріоритет. Тип, клас і код помилки, політика повторних спроб та ідентичність оренди зберігаються.

За потреби задайте менший ліміт тіла. Налаштування попереджень про розмір даних залишаються лише інформаційними.

```python
from durable_workflow import Client

async with Client(
    "https://workflow.example.com",
    worker_token="worker-token",
    control_token="operator-token",
    failure_report_limit_bytes=512 * 1024,
) as client:
    info = await client.get_cluster_info()
```

Видимий маркер скорочення та початкові кількості байтів позначають скорочені поля. Деталі Avro зберігаються цілими або пропускаються повністю. Якщо обов’язковий конверт неможливо подати, до надсилання HTTP виникає `FailureReportTooLarge`. Локальні помилки нормалізуються до того, як код workflow їх спостерігає. Тому перше виконання й холодне відтворення бачать збережене повідомлення. Уже спостережене локальне повідомлення залишається незмінним під час остаточного підлаштування пакета до ліміту.

### Зовнішнє сховище payload {#external-payload-storage}

Звичайні операції `Client` і `Worker` автоматично використовують автентифікований транспорт runtime Server. SDK виявляє політику namespace й ліміти через `GET /api/cluster/info`, завантажує закодовані значення понад поріг або потрібні для вміщення запиту й отримує байти посилань перед декодуванням. Код workflow та activity отримує декодоване значення. Облікові дані провайдера залишаються на Server. Віддаленим worker не потрібні boto3, клієнти провайдерів або доступ до локального каталогу Server.

Посилання runtime має схему `durable-workflow.v2.runtime-external-payload-reference.v1` і непрозорий `reference_id`. Воно не містить `uri` провайдера. Завантаження й отримання використовують звичайні облікові дані ролі й namespace, перевіряють розмір закодованих байтів і SHA-256 та зберігають обмеження спроби task і lease під час завершення worker. [HTTP-контракт runtime](./server-api-reference.md#runtime-external-payload-transport) описує маршрути, ліміти й типізовані відмови. Підтримка SDK залежить від доступного сумісного транспорту, а не лише налаштованого драйвера.

Наведені нижче **допоміжні функції прямого доступу до провайдера** призначені для сховища застосунку й тестових прикладів, які свідомо звертаються до свого провайдера. Вони використовують іншу схему з URI. Конверт провайдера `external_storage` відхиляється Server із HTTP `422` та `external_payload_unsupported`.

| API | Роль | Помилки |
| --- | --- | --- |
| `ExternalStorageDriver` | Протокол `put(data, sha256=..., codec=...)`, `get(uri)`, `delete(uri)`. | Помилки сховища драйвера. |
| `LocalFilesystemExternalStorage` | Драйвер `file://` без залежностей для локальної розробки й тестів. | `ValueError` за URI поза налаштованим коренем. |
| `S3ExternalStorage` | Адаптер клієнта, сумісного з boto3. | `ValueError` за сторонній bucket/prefix чи небайтову відповідь. |
| `GCSExternalStorage` | Адаптер клієнта стилю google-cloud-storage. | `ValueError` за сторонній bucket/prefix чи небайтову відповідь. |
| `AzureBlobExternalStorage` | Адаптер клієнта контейнера Azure. | `ValueError` за сторонній container/prefix чи небайтову відповідь. |
| `ExternalPayloadReference` | Незмінне посилання з `uri`, `sha256`, `size_bytes`, `codec` і схемою. | `ValueError`, якщо `from_dict()` отримує непідтримувану схему чи неправильні поля. |
| `ExternalPayloadCache` | Обмежений кеш replay вже перевірених зовнішніх байтів. | Конструктор відхиляє недодатні межі кількості записів чи байтів. |
| `store_external_payload()` | Зберігає закодовані байти драйвером і повертає `ExternalPayloadReference`. | Помилки драйвера. |
| `fetch_external_payload()` | Отримує байти й перевіряє розмір та SHA-256 до декодування. | `ExternalPayloadIntegrityError` за невідповідності розміру/hash. |
| `delete_external_payload()` | Видаляє об'єкт і запис кешу. | Помилки сховища драйвера. |
| `external_storage_envelope()` | Кодує значення всередині до перевищення порогу, потім пише драйвером. | `ValueError` за неправильного порогу чи відсутнього драйвера посилання. |
| `external_storage_driver_from_policy()` | Створює прямий драйвер із явно переданої політики та клієнтів провайдера, що належать застосунку. Це не дає дозволу на прямий доступ до провайдера на Server. | `ValueError`, якщо політику вимкнено, драйвер не підтримується або немає потрібного клієнта/bucket/контейнера. |

```python
from durable_workflow import (
    ExternalPayloadCache,
    LocalFilesystemExternalStorage,
    external_storage_envelope,
    to_avro_payload_value,
)
from durable_workflow.serializer import encode
from durable_workflow.external_storage import fetch_external_payload, store_external_payload

storage = LocalFilesystemExternalStorage("/var/lib/durable-workflow/payloads")
cache = ExternalPayloadCache(max_entries=256, max_bytes=32 * 1024 * 1024)

payload = to_avro_payload_value({"invoice_pdf": "x" * 1_000_000})
envelope = external_storage_envelope(
    payload,
    external_storage=storage,
    threshold_bytes=64 * 1024,
)

reference = store_external_payload(
    storage,
    encode({"archived": True}).encode("utf-8"),
    codec="avro",
)
payload_bytes = fetch_external_payload(storage, reference, cache=cache)
```

Для цих прямих допоміжних функцій схема посилання — `EXTERNAL_PAYLOAD_REFERENCE_SCHEMA` (`durable-workflow.v2.external-payload-reference.v1`). Адаптери не додають залежностей від хмарних SDK до `durable-workflow`: застосунок передає вже налаштовані клієнти S3, GCS чи Azure.

Їхнє посилання провайдера має такі поля. Це не посилання runtime, яке приймають HTTP-маршрути Server:

```json
{
  "schema": "durable-workflow.v2.external-payload-reference.v1",
  "uri": "s3://dw-payloads/billing/run-001/input.avro",
  "sha256": "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
  "size_bytes": 1048576,
  "codec": "avro",
  "expires_at": "2026-05-22T00:00:00Z"
}
```

`ExternalPayloadReference.from_dict()` відхиляє невідомі схеми й некоректні поля. `fetch_external_payload()` перевіряє `size_bytes` і `sha256` перед поверненням байтів та піднімає `ExternalPayloadIntegrityError` у разі розбіжності розміру чи хешу. Відсутній об’єкт може також спричинити помилку драйвера провайдера. Використовуйте `ExternalPayloadCache` лише для перевірених байтів. Витіснення кешу не дає права видаляти об’єкт Server. `delete_external_payload()` — пряма операція провайдера, а не API очищення посилань runtime.

Використовуйте `external_storage_driver_from_policy()` у коді, що свідомо звертається до сховища провайдера застосунку й володіє потрібним клієнтом. Читання політики namespace не робить конверти провайдера припустимими запитами Server. Клієнти залишаються власністю застосунку. Необов’язкові адаптери не додають boto3, google-cloud-storage чи azure-storage-blob як runtime-залежності:

```python
from durable_workflow.external_storage import external_storage_driver_from_policy

namespace = await client.describe_namespace("billing")
driver = external_storage_driver_from_policy(
    namespace.external_payload_storage,
    s3_client=application_owned_s3_client,
)
```

Фабрика піднімає `ValueError`, якщо політику вимкнено, драйвер не підтримується або потрібний клієнт відсутній. Вимкнена політика не повертає порожній драйвер. Перевірте `policy.enabled` перед викликом.

### Простори імен {#namespaces}

Namespace є межею орендарів workflow, schedule, атрибутів пошуку й
зовнішнього сховища payload. Client вибирає один namespace через аргумент
конструктора `namespace=`, але операторська поверхня нижче діє для
кожного namespace, дозволеного bearer token.

| Метод | Результат | Помилки |
| --- | --- | --- |
| `await client.list_namespaces()` | `NamespaceList` | Помилки автентифікації/Server. |
| `await client.describe_namespace(name)` | `NamespaceDescription` | `NamespaceNotFound`, помилки автентифікації/Server. |
| `await client.create_namespace(name, description=None, retention_days=30)` | `NamespaceDescription` | `InvalidArgument` за дубліката назви чи неправильного retention, помилки автентифікації/Server. |
| `await client.update_namespace(name, description=None, retention_days=None)` | `NamespaceDescription` | `NamespaceNotFound`, `InvalidArgument`, помилки автентифікації/Server. Надсилаються лише задані поля. |
| `await client.set_namespace_external_storage(name, driver=..., enabled=True, threshold_bytes=None, config=None)` | `NamespaceDescription` | `InvalidArgument` за відхилення політики перевіркою Server, помилки автентифікації/Server. |
| `await client.test_external_storage(driver=None, small_payload_bytes=None, large_payload_bytes=None)` | `StorageTestResult` | `InvalidArgument` за відсутніх потрібних полів політики, помилки автентифікації/Server. |

`set_namespace_external_storage` відповідає `dw namespace:set-storage-driver`.
Перший позиційний аргумент є `name` namespace, як у `describe_namespace`,
`create_namespace`, `update_namespace`. Застарілий псевдонім `namespace=`
дає `DeprecationWarning`. Новий код має використовувати позиційний `name`.
Server приймає лише `driver="local"` і зберігає з `config` тільки URI
каталогу у вигляді `{"uri": "file:///..."}`. Клієнт надсилає `driver` і
`config` як є, а Server відхиляє будь-який інший драйвер із
`422 development_external_storage_driver_unqualified`, що піднімається як
`InvalidArgument`.
`NamespaceDescription` відображає фактично збережену політику, включно
з типовим порогом сервера, якщо викликач не задав значення.

`test_external_storage` відповідає `dw storage:test`. Server перевіряє
запис і читання малого й великого payload через прив'язаний драйвер
та повертає `StorageTestResult` із записами `StoragePayloadTestResult`
і полями `status`, `bytes`, `sha256`, `reference_identity_sha256`.
`driver`, відмінний від `local`, відхиляється з
`422 storage_driver_unavailable`, що піднімається як `InvalidArgument`.

`NamespaceDescription` містить політику namespace `external_payload_storage`, описану в [зовнішньому сховищі payload](#external-payload-storage). Звичайні клієнти автоматично використовують виявлений транспорт runtime. Прямі допоміжні функції провайдера потребують доступу, яким володіє застосунок. Опис політики не робить конверти провайдера припустимими запитами Server.

### Кластер і черги завдань {#cluster-and-task-queues}

| Метод | Результат | Примітки |
| --- | --- | --- |
| `await client.health()` | `dict[str, Any]` | Викликає endpoint здоров'я для перевірки життя. |
| `await client.get_cluster_info()` | `dict[str, Any]` | Читає версію Server, протокол, можливості й метадані сумісності. |
| `await client.list_task_queues()` | `TaskQueueList` | Показує видимі черги namespace. |
| `await client.describe_task_queue(name)` | `TaskQueueDescription` | Повертає місткість worker, lease, допуск query та бюджет dispatch. |
| `await client.list_task_queue_build_ids(task_queue)` | `TaskQueueBuildIdRollout` | Знімок груп build-id черги, включно з неверсіонованими worker групи `build_id=None`. |
| `await client.drain_task_queue_build_id(task_queue, build_id)` | `TaskQueueBuildIdRolloutState` | Позначає групу build-id як draining без нових завдань. `build_id=None` виконує drain неверсіонованих worker. Ідемпотентний. |
| `await client.resume_task_queue_build_id(task_queue, build_id)` | `TaskQueueBuildIdRolloutState` | Знімає drain для відновлення роботи групи. `build_id=None` відновлює неверсіонованих worker. Ідемпотентний. |

Результати черг надають вкладені dataclass `TaskQueueAdmission`,
`TaskQueueTaskAdmission`, `TaskQueueQueryAdmission`, `TaskQueueBuildIdCohort`,
`TaskQueueBuildIdRollout`, `TaskQueueBuildIdRolloutState` для перевірки
місткості Server і розгортання build-id без розбору тексту.
[Розгортання build-id worker](/docs/polyglot/worker-build-id-rollout)
описує наскрізний процес. Відповідні CLI команди:
`dw task-queue:build-ids`, `dw task-queue:drain`, `dw task-queue:resume`.

### Операції workflow {#workflow-operations}

| Метод | Результат | Помилки |
| --- | --- | --- |
| `await client.start_workflow(...)` | `WorkflowHandle` | `WorkflowAlreadyStarted`, `InvalidArgument`, `Unauthorized`, `ServerError` |
| `await client.describe_workflow(workflow_id)` | `WorkflowExecution` | `WorkflowNotFound`, помилки автентифікації/Server |
| `await client.list_workflows(...)` | `WorkflowList` (одна сторінка) | Помилки автентифікації/Server |
| `client.iter_workflows(...)` | `AsyncIterator[WorkflowExecution]` | Помилки сторінок і скасування поширюються під час ітерації. [Посторінковий обхід](#workflow-list-and-history-pages). |
| `await client.list_workflow_runs(workflow_id)` | `WorkflowRunList` | `WorkflowNotFound`, помилки автентифікації/Server |
| `await client.describe_workflow_run(workflow_id, run_id)` | `WorkflowRun` | `WorkflowNotFound`, помилки автентифікації/Server |
| `await client.get_history(workflow_id, run_id, ...)` | одна сторінка декодованої історії | `WorkflowNotFound`, помилки автентифікації/Server |
| `client.iter_history(workflow_id, run_id, ...)` | `AsyncIterator[dict[str, Any]]` | Помилки сторінок і скасування поширюються під час ітерації. |
| `handle.iter_history(...)` | `AsyncIterator[dict[str, Any]]` | Той самий обхід історії. Потрібен handle з явним `run_id`. |
| `await client.export_history(workflow_id, run_id)` | декодований архівний payload історії | `WorkflowNotFound`, помилки автентифікації/Server |
| `await client.signal_workflow(workflow_id, signal_name, args=None)` | квитанція прийняття (`dict`) | `WorkflowNotFound`, `InvalidArgument`, помилки автентифікації/Server |
| `await client.query_workflow(workflow_id, query_name, args=None)` | квитанція запиту (`dict`) | `QueryFailed`, `WorkflowNotFound`, помилки автентифікації/Server |
| `await client.update_workflow(workflow_id, update_name, args=None, ...)` | підтвердження update (`dict`) | `UpdateRejected`, `UpdateValidationFailed`, `UpdateFailed`, `WorkflowNotFound`, помилки автентифікації/Server |
| `await client.cancel_workflow(workflow_id, reason=None)` | `None` | `WorkflowNotFound`, помилки автентифікації/Server |
| `await client.terminate_workflow(workflow_id, reason=None)` | `None` | `WorkflowNotFound`, помилки автентифікації/Server |
| `await client.repair_workflow(workflow_id)` | `WorkflowCommandResult` | `WorkflowNotFound`, помилки автентифікації/Server |
| `await client.archive_workflow(workflow_id, reason=None)` | `WorkflowCommandResult` | `WorkflowNotFound`, помилки автентифікації/Server |
| `await client.get_result(handle, poll_interval=0.5, timeout=30.0)` | декодований результат workflow | `WorkflowFailed`, `WorkflowCancelled`, `WorkflowTerminated`, `TimeoutError` |

`signal_workflow` повертає квитанцію прийняття разом із `request_id`. `query_workflow` і `WorkflowHandle.query` повертають квитанцію запиту; читайте `receipt["result"]` для декодованого значення обробника, навіть коли він успішно повертає `None`. Дивіться [посібник клієнта Python](https://python.durable-workflow.com/reference/client/#read-a-query-result).

Python SDK 2.17.2 виправляє коректні результати Avro-запитів, що містять байти. `result_envelope` залишається авторитетним поданням; пропускається лише необов’язкова проста JSON-проєкція, яку неможливо закодувати. [Перевірки встановленого опублікованого 2.17.2 / нативного Server 3.9.1](https://github.com/durable-workflow/sdk-python/pull/318#issuecomment-6857958320) (linux/amd64, SQLite) підтверджують квитанції запитів із вкладеними байтами та `None`, холодну заміну Worker і читання оновлень від очікування до завершеного null. Форма повернення запитів залишається описаною вище. Цей патч не оголошує можливостей очищення після тайм-ауту чи політик паралелізму. Попередні докази розміру завершення для 2.17.1 зберігають точний обсяг версії та експерименту.

`update_workflow` за замовчуванням використовує `wait_for="accepted"`.
Підтвердження може містити `update_status="accepted"` і `result=None`. З
`wait_for="completed"` параметр `wait_timeout_seconds` обмежує час очікування.
Після його спливу підтвердження залишається прийнятим і встановлює
`wait_timed_out=True`. Лише `update_status="completed"` означає завершений
результат, зокрема `None`. Збережіть `update_id`, щоб
[прочитати результат пізніше](https://python.durable-workflow.com/reference/client/#read-an-update-outcome).

`start_workflow` приймає `workflow_type`, `task_queue` і обов'язковий
`workflow_id`, а також необов'язкові `input`, `duplicate_policy`, `memo`,
`search_attributes`, `execution_timeout_seconds`, `run_timeout_seconds`,
`priority`, `fairness_key`, `fairness_weight` і `build_id`. Параметра
`business_key` він не має. Усі дані викликача отримують Avro обгортку до перетину HTTP межі.

Використовуйте `client.get_workflow_handle(workflow_id, run_id=None, workflow_type="")`,
якщо скрипт уже знає ID workflow та потребує методів handle.

| Метод `WorkflowHandle` | Еквівалентний метод клієнта |
| --- | --- |
| `await handle.result(...)` | `client.get_result(handle, ...)` |
| `await handle.describe()` | `client.describe_workflow(handle.workflow_id)` |
| `await handle.signal(name, args=None)` | `client.signal_workflow(...)` |
| `await handle.query(name, args=None)` | `client.query_workflow(...)` |
| `await handle.update(name, args=None, ...)` | `client.update_workflow(...)` |
| `await handle.cancel(reason=None)` | `client.cancel_workflow(...)` |
| `await handle.terminate(reason=None)` | `client.terminate_workflow(...)` |

Обидві операції негайно закривають виконання Server з різними термінальними
результатами. `cancel_workflow` не доставляє кооперативного запиту до коду
workflow й не запускає очищення saga/finally. Для обмеженого очищення
використовуйте `request_cancellation()` із кооперативними worker.
[Посібник кооперативного скасування](/docs/polyglot/cancellation) описує
політики операцій, нагляд і відновлення. Щоб скасувати частину workflow, поки run
продовжує роботу, використайте
[область скасування](/docs/polyglot/cancellation#cancellation-scopes).

### Ідентичність поточного workflow {#workflow-identity}

Починаючи з Python SDK 2.9.0 код workflow може читати властивості
`ctx.workflow_id` і `ctx.run_id`, доступні лише для читання. Це рядки з поточного
завдання, які не змінюються під час replay. Після continue-as-new ID workflow
лишається тим самим, а наступний run отримує власний ID. Не підміняйте його
ID попереднього run, переданим як аргумент.

```python
from durable_workflow import workflow

@workflow.defn(name="identity")
class IdentityWorkflow:
    def run(self, ctx):
        identity = {"workflow_id": ctx.workflow_id, "run_id": ctx.run_id}
        yield ctx.schedule_activity("record_identity", [identity])
        return identity
```

Ці властивості читають локальну ідентичність завдання без HTTP-запиту. Для
опитування стану поза кодом workflow використовуйте
`await client.describe_workflow(workflow_id)`. Стан, який надає зареєстрований
query-обробник, читайте через `await client.query_workflow(workflow_id, query_name)`.
Властивості ідентичності не замінюють жодну з цих операцій.

### Розклади {#schedules}

Schedule використовують `ScheduleSpec` для календаря/інтервалів і
`ScheduleAction` для запиту запуску workflow за спрацювання.

| Метод | Результат | Примітки |
| --- | --- | --- |
| `await client.create_schedule(...)` | `ScheduleHandle` | Створює schedule і повертає handle. |
| `await client.list_schedules()` | `ScheduleList` | Показує видимі schedule. |
| `await client.describe_schedule(schedule_id)` | `ScheduleDescription` | Читає стан, дію, наступне спрацювання й лічильники. |
| `await client.update_schedule(schedule_id, ...)` | `None` | Оновлює специфікацію, дію, overlap, jitter, memo, атрибути пошуку чи примітку. |
| `await client.pause_schedule(schedule_id, note=None)` | `None` | Призупиняє майбутні запуски. |
| `await client.resume_schedule(schedule_id, note=None)` | `None` | Відновлює призупинений schedule. |
| `await client.trigger_schedule(schedule_id, overlap_policy=None)` | `ScheduleTriggerResult` | Просить негайного запуску. |
| `await client.backfill_schedule(schedule_id, start_time=..., end_time=..., overlap_policy=None)` | `ScheduleBackfillResult` | Повторює пропущені вікна запуску. |
| `await client.get_schedule_history(schedule_id, *, limit=None, after_sequence=None)` | `ScheduleHistoryPage` | Повертає сторінку історії аудиту schedule за зростанням `sequence`. Server обмежує `limit` між 1 і 500 (типово 100). `after_sequence` є невід'ємним курсором попереднього `next_cursor`. Піднімає `ScheduleNotFound` за невідомого ID. Історія зберігається після `delete_schedule` для аудиту причини вилучення. |
| `client.iter_schedule_history(schedule_id, *, limit=None, after_sequence=None)` | `AsyncIterator[ScheduleHistoryEvent]` | Видає всі події аудиту, читаючи сторінки до `has_more=False`. Помилки як у `get_schedule_history`. |
| `await client.delete_schedule(schedule_id)` | `None` | Видаляє schedule. |

`client.get_schedule_handle(schedule_id)` повертає `ScheduleHandle` із
методами `describe`, `update`, `pause`, `resume`, `trigger`, `backfill`,
`history`, `iter_history`, `delete`, що викликають відповідні методи клієнта.
`ScheduleHandle.history(...)` повертає `ScheduleHistoryPage`, а
`ScheduleHandle.iter_history(...)` повертає `AsyncIterator[ScheduleHistoryEvent]`.

`ScheduleHistoryPage` містить упорядковані `events`, прапорець `has_more`,
цілий `next_cursor` (чи `None` на останній сторінці), `schedule_id` та
власника `namespace`. `ScheduleHistoryEvent` містить `sequence`,
`event_type` (`ScheduleCreated`, `SchedulePaused`, `ScheduleResumed`,
`ScheduleUpdated`, `ScheduleTriggered`, `ScheduleTriggerSkipped`, `ScheduleDeleted`),
`recorded_at`, необов'язкові `workflow_instance_id`, `workflow_run_id`
запущених workflow та сирий словник `payload` переходу control-plane.

### Події bridge й методи площини worker {#bridge-events-and-worker-plane-methods}

`await client.send_webhook_bridge_event(adapter, action=..., target=..., input=..., idempotency_key=..., correlation=None)`
повертає `BridgeAdapterOutcome` за тим самим машиночитаним контрактом,
що й `dw bridge:webhook`. Це точка входу Python для обмеженого
приймання даних із систем формату webhook.

Низькорівневі методи worker публічні для власних worker і тестів протоколу,
але звичайні застосунки мають використовувати `Worker`:

| Група методів | Методи |
| --- | --- |
| Реєстрація worker | `register_worker` |
| Завдання workflow | `poll_workflow_task`, `complete_workflow_task`, `fail_workflow_task`, `workflow_task_history` |
| Завдання query | `poll_query_task`, `complete_query_task`, `fail_query_task` |
| Завдання activity | `poll_activity_task`, `complete_activity_task`, `fail_activity_task`, `heartbeat_activity_task` |

Ці методи надсилають `X-Durable-Workflow-Protocol-Version` і використовують
`worker_token`, якщо він заданий. Надавайте перевагу `Worker`, якщо
не пишете адаптер SDK чи тест відповідності протоколу.

`workflow_task_history(...)` читає історію replay сторінками для вже
орендованого завдання. Викликайте лише після повернення
`next_history_page_token` методом `poll_workflow_task(...)`:

```python
page = await client.workflow_task_history(
    task_id="workflow-task-01",
    next_history_page_token="history-page-2",
    lease_owner="python-worker-1",
    workflow_task_attempt=2,
)
```

Тіло запиту містить `next_history_page_token`, `lease_owner`,
`workflow_task_attempt`. Декодована відповідь містить поля протоколу worker
`history_events`, `total_history_events`, `next_history_page_token`,
а не поля історії control-plane `events` чи `next_page_token`.

### Worker {#workers}

Реєстр worker показує нещодавно видимих Server worker та їхні можливості.
Використовуйте його для розгортання build-id, вилучення застарілих worker
і узгодження місткості парку скриптами оператора.

| Метод | Результат | Помилки |
| --- | --- | --- |
| `await client.list_workers(task_queue=None, status=None)` | `WorkerList` | Помилки автентифікації/Server. |
| `await client.describe_worker(worker_id)` | `WorkerDescription` | `WorkerNotFound`, помилки автентифікації/Server. |
| `await client.deregister_worker(worker_id)` | `dict[str, Any]` | `WorkerNotFound`, помилки автентифікації/Server. |

`list_workers` фільтрує на сервері: `task_queue` обмежує чергу, `status`
вибирає один підтримуваний статус. Типово повертає всіх зареєстрованих
worker namespace.

`WorkerDescription` містить runtime, версію SDK, build ID, оголошені типи
workflow/activity, останній heartbeat і поточний допуск завдань для
вибору групи drain чи worker для вилучення.

`deregister_worker` ідемпотентний на Server. Він вилучає worker без heartbeat
для чистого обліку місткості й `list_workers`, але не перериває активні lease.

### Атрибути пошуку {#search-attributes}

Атрибути пошуку є типізованими метаданими namespace на виконаннях workflow
для фільтрації й індексування. Python клієнт відображає ту саму
поверхню control-plane, що й CLI.

| Метод | Результат | Помилки |
| --- | --- | --- |
| `await client.list_search_attributes()` | `SearchAttributeList` | Помилки автентифікації/Server. |
| `await client.create_search_attribute(name, attribute_type)` | `dict[str, Any]` | `InvalidArgument` за дублікатів чи непідтримуваного типу, помилки автентифікації/Server. |
| `await client.delete_search_attribute(name)` | `dict[str, Any]` | `SearchAttributeNotFound`, `InvalidArgument` за системного атрибута, помилки автентифікації/Server. |

`SearchAttributeList` розділяє визначення `system` і `custom` для перевірки
наявності ключів рушія (ID workflow, статус, тип, початок тощо) до відмови
створення конфліктного власного ключа. `attribute_type` підтримує
`keyword`, `text`, `int`, `double`, `bool`, `datetime`, `keyword_list`.

### Системне обслуговування {#system-maintenance}

Операторські скрипти й чергова автоматизація керують через Client тими самими
циклами обслуговування, що й `dw system:*`. Кожен метод вимагає admin scope
bearer token, інакше Server повертає `Unauthorized`.

| Метод | Результат | Відповідник CLI |
| --- | --- | --- |
| `await client.repair_status()` | `dict[str, Any]` | `dw system:repair-status` |
| `await client.repair_pass(run_ids=None, instance_id=None)` | `dict[str, Any]` | `dw system:repair-pass` |
| `await client.retention_status()` | `dict[str, Any]` | `dw system:retention-status` |
| `await client.retention_pass(run_ids=None, limit=None)` | `dict[str, Any]` | `dw system:retention-pass` |
| `await client.activity_timeout_status()` | `dict[str, Any]` | `dw system:activity-timeout-status` |
| `await client.activity_timeout_pass(execution_ids=None, limit=None)` | `dict[str, Any]` | `dw system:activity-timeout-pass` |

`repair_pass` виконує один прохід виправлення завдань. Без фільтрів охоплює
namespace. `run_ids` обмежує список виконань, `instance_id` обмежує
один активний екземпляр.

Без `run_ids` метод `retention_pass` просить Server видалити прострочені
термінальні виконання за поточною політикою namespace до межі сканування.
Явний `run_ids` безпосередньо задає закриті виконання й обходить перевірку
віку; він може видалити історію молодшу за bounded-вікно. Захист `forever`
та архівованих виконань зберігається. `retention_status()` показує поточну
політику, часову межу й обмежений список без видалення історії. Перед
скороченням політики чи передаванням цілей перегляньте [процедуру retention](./server.md#retention).

`activity_timeout_pass` застосовує start-to-close і schedule-to-close
до activity з минулим дедлайном. Без фільтрів обробляє прострочені виконання
до межі сканування. `execution_ids` вибирає список, `limit` обмежує прохід.

Ці методи не піднімають винятків за порожньої роботи. Повторні виклики
у тихий період повертають ті самі `passes` / `repaired` / `pruned`
з нульовими змінами, тому придатні для скриптів cron.

## Визначення workflow {#defining-workflows}

Workflow є класами Python з `@workflow.defn`. Метод `run` — це звичайна синхронна функція або синхронний генератор, який передає durable-команди Server через yield. Коли workflow потребує durable-операцій, використовуйте генератор; `async def run` не підтримується.

```python
from durable_workflow import workflow

@workflow.defn(name="order-processing")
class OrderWorkflow:
    def run(self, ctx, *args):
        order = args[0] if args else {}

        # Schedule an activity and wait for the result
        validated = yield ctx.schedule_activity(
            "validate_order", [order]
        )

        # Start a timer (durable sleep)
        yield ctx.start_timer(seconds=60)

        # Schedule another activity
        receipt = yield ctx.schedule_activity(
            "process_payment", [validated]
        )

        return receipt
```

`name` у `@workflow.defn(name="...")` є ключем типу для всіх мов.
Це має бути звичайний рядок, а не шлях модуля Python чи посилання на клас.

### Signal, query й update {#signals-queries-and-updates}

Signal записуються в надійну історію й передаються обробникам Python під час replay:

```python
@workflow.defn(name="approval")
class ApprovalWorkflow:
    def __init__(self) -> None:
        self.approved = False
        self.approved_by = None

    @workflow.signal("approve")
    def approve(self, by: str) -> None:
        self.approved = True
        self.approved_by = by

    def run(self, ctx, *args):
        ready = yield ctx.wait_condition(
            lambda: self.approved, key="approval.approved", timeout=60,
        )
        return {
            "status": "approved" if ready else "timed_out",
            "approved": self.approved,
            "approved_by": self.approved_by,
        }
```

Очікування належить workflow, а не activity. Предикат читає стан обробника сигналу, відновлений під час replay; worker не утримує слот activity, доки очікує схвалення. Тайм-аут умови відокремлений від скінченних дедлайнів run і всього виконання workflow. Для завершення зовнішнього завдання використовуйте коротку activity, яка надсилає запит і повертається, та [корельований зворотний виклик](./polling-patterns.md#callback-and-signal-completion).

Декоратори query й update дозволяють класам публікувати сталі назви обробників.
Worker Python виконують маршрутизовані Server query через replay зафіксованої
історії й виклик зареєстрованого обробника зі станом replay. Вони також
застосовують прийняті update, доставлені через завдання workflow:

```python
@workflow.defn(name="approval")
class ApprovalWorkflow:
    def __init__(self) -> None:
        self.approved = False

    @workflow.query("status")
    def status(self) -> dict:
        return {"approved": self.approved}

    @workflow.update("set_approval")
    def set_approval(self, approved: bool) -> dict:
        self.approved = approved
        return {"approved": self.approved}

    @set_approval.validator
    def validate_set_approval(self, approved: bool) -> None:
        if not isinstance(approved, bool):
            raise ValueError("approved must be boolean")
```

Worker Python завершують маршрутизовані query поверненням результату завдання
Server. Для оголошеного валідатора update worker отримує окреме завдання
валідації, відновлює авторитетний стан і викликає лише валідатор.
Server не записує прийнятий update й не направляє його обробнику до успішної
валідації. Worker із валідатором відмовляється реєструватися без оголошеного
контракту синхронної перевірки до прийняття. Відмова, відсутні чи несумісні
worker, втрата worker, тайм-аут і відгороджені дублікати чи старі завершення
залишаються явними типізованими результатами. Worker Go, PHP, Rust і
TypeScript також підтримують написання валідаторів; див.
[Валідація update до приймання](../features/updates.md#validate-updates-before-acceptance).

### Помилки вхідних даних і відтворення update {#update-input-and-replay-failures}

Починаючи з Python SDK 2.37.0, якщо worker не може декодувати аргументи щойно отриманого update або прив’язати їх до типізованого обробника, він завершує update помилкою до виклику обробника. Worker повідомляє `update_argument_decode_failed` із фіксованим повідомленням, а запуск workflow триває.

Без захисту payload Native Server під час надсилання відхиляє аргументи, які не відповідають контракту обробника цього запуску, з кодом `invalid_update_arguments`. Жоден worker не отримує такий update. Із захистом payload аргументи перевіряє worker.

У Native Server 3.35.0 квитанція про помилку update для клієнта містить повідомлення та ідентифікатор помилки. Тип винятку є лише в незахищеній події історії `UpdateCompleted`. Із захистом payload Native записує `ProtectedUpdateFailed` і повертає загальне повідомлення «Protected update execution failed.». У [Server #1508](https://github.com/durable-workflow/server/issues/1508) відстежується збереження фіксованого коду для захищених помилок.

Якщо під час відтворення не вдається прочитати вхідні дані або результат зафіксованого update, задача workflow завершується з `payload_type_mismatch` і номером події в історії. Якщо обробника немає, задача завершується з `update_handler_unavailable`. В обох випадках сумісний worker може продовжити той самий запуск. Під час відтворення зафіксованого успіху виняток обробника, помилка кодування або інший результат спричиняє `recorded_command_detail_mismatch`, що блокує відтворення й потребує відновлення.

### Життєвий цикл обробників {#handler-lifecycle}

**Опублікована перевірка.** SDK Python 2.6.2 запровадив наведені нижче захисні перевірки обробників. Асинхронні query та валідатори update, спрямовані Server, і далі підтримуються. Виправлений обсяг описано в [SDK #177](https://github.com/durable-workflow/sdk-python/issues/177#issuecomment-6296781770).

Кожен replay створює новий екземпляр workflow перед виконанням `run()`. Signal, уже записані на початку workflow, застосовуються після першого `yield` у `run()`, тому конструктор та ініціалізація до yield виконуються першими. Обробники signal та update змінюють відтворений стан. Query читають його, не змінюючи durable-стан, а валідатори update перевіряють окремий відтворений стан, який потім відкидається, до прийняття запиту. Durable-команди activity, timer і дочірніх workflow розміщуйте в `run()`, а не в обробнику.

| Обробник | Підтримувана форма та наслідок помилки |
| --- | --- |
| `@workflow.signal` | Синхронна функція. Виняток під час застосування signal у replay завершує run workflow помилкою. |
| `@workflow.update` | Синхронна функція. Виняток обробника під час щойно отриманого update завершує цей update помилкою. |
| `@workflow.update_validator` або `@update_method.validator` | Синхронна функція або `async def` у Worker. Виняток відхиляє update до прийняття. |
| `@workflow.query` | Синхронна функція або `async def` у Worker. Виняток обробника завершує query помилкою, але не run workflow. |

Перевірка відхиляє корутинні функції для signal та update, а функції-генератори й асинхронні генератори — для **всіх** видів декорованих обробників, включно з query та валідаторами. Вона піднімає `InvalidWorkflowDefinition` під час визначення, реєстрації або replay, також для успадкованих обробників та офлайн-інструментів. Синхронні обгортки signal та update не можуть обійти захист, повернувши асинхронне значення. Повернення генератора чи асинхронного генератора відхиляється для кожного виду обробника. Ці обмеження не забороняють синхронний генератор, який використовує `run()`.

Для query, спрямованого Server, Worker явно очікує асинхронний результат у межах початкового дедлайну query та повноважень claim/скасування. Очікування не надає нового бюджету й не дозволяє надсилати результат після втрати повноважень. Під час перевірки до прийняття Worker також очікує асинхронний результат валідатора, що працює з окремим відтвореним станом, який потім відкидається.

Локальні синхронні допоміжні функції не можуть очікувати асинхронне виконання. `workflow.query_state()` відхиляє асинхронний результат із `QueryFailed`, а `workflow.validate_update()` — з `UpdateRejected`. Вони закривають повернені корутини, замість віддавати їх як результати операцій.

### Контекст workflow {#workflow-context}

`WorkflowContext`, переданий до `run`, надає детерміновані операції:

| Метод | Опис |
|--------|-------------|
| `ctx.schedule_activity(type, args)` | Планування activity з необов'язковими retry й тайм-аутами виклику |
| `ctx.start_timer(seconds)` | Надійний сон |
| `ctx.start_child_workflow(type, args)` | Запуск дочірнього workflow з необов'язковими retry й тайм-аутами |
| `yield [command, [...]]` | Очікування вкладеної детермінованої групи activity, дочірніх workflow, timer чи змішаної групи в порядку вводу |
| `yield ctx.select({key: command, ...})` | Продовження після першого надійно зафіксованого члена зі збереженням handle інших |
| `ctx.saga()` | Реєстрація й виконання надійних компенсацій activity у зворотному порядку |
| `ctx.side_effect(fn)` | Фіксація недетермінованого значення |
| `ctx.get_version(change_id, min, max)` | Безпечне версіонування коду workflow |
| `ctx.upsert_search_attributes(attrs)` | Оновлення атрибутів пошуку |
| `ctx.continue_as_new(*args)` | Перезапуск workflow з новим вводом |
| `ctx.now()` | Збережений час початку workflow, фіксований для цього run |
| `ctx.replay_now()` | Безпечний для replay час UTC, що просувається: на вході — початок run, далі — записаний час кожного спожитого стійкого кроку |
| `ctx.random()` | Генератор випадкових чисел зі сталим seed |
| `ctx.uuid4()` | Детермінований UUID |
| `ctx.logger` | Logger, що мовчить під час replay |

Перш ніж підвищити `min` у `ctx.get_version(...)` або видалити стару гілку,
скористайтеся [перевіркою використання версій](/docs/features/versioning/#check-version-usage),
щоб знайти відкриті запуски, які досі від неї залежать. Починаючи з 2.56.0,
`await client.workflow_version_usage(workflow_type, change_id, min_version)`
читає її та повертає `WorkflowVersionUsagePage`; щоб отримати наступну
сторінку, передайте його `next_cursor` як `cursor=`.

### Очищення за тайм-аутом і бюджет історії {#timeout-cleanup-and-history-budget}

Python SDK 2.56.0 і новіші задають
[очищення за дедлайном](../features/timeouts.md#timeout-cleanup) під час старту.
`Client.start_workflow()`, `signal_with_start()` і
`prepare_signal_with_start()` приймають `timeout_cleanup_seconds`, який
надсилається лише тоді, коли його задано, а `ctx.start_child_workflow()`
приймає його для дочірнього workflow. SDK викидає `ValueError` для запасу часу
поза межами від 1 до 86,400 секунд або не коротшого за кожен заданий вами
тайм-аут ще до надсилання запиту. Коли жоден живий worker у черзі не оголошує
очищення за тайм-аутом, старт викидає `TimeoutCleanupNotSupported`. Це
відповідь Server `422 timeout_cleanup_not_supported`, а черга міститься в
`task_queue`. Python worker оголошує очищення за тайм-аутом, коли працює з
`capabilities=["cooperative_cancellation"]`.

```python
handle = await client.start_workflow(
    workflow_type="orders.process",
    task_queue="orders",
    workflow_id=f"order-{order_id}",
    input=[order_id],
    execution_timeout_seconds=3600,
    timeout_cleanup_seconds=120,
)
```

`budget = yield ctx.history_budget()` повертає
[бюджет історії](../features/continue-as-new.md#history-budget) Server для
поточного workflow task як `HistoryBudget`: `event_count`, `size_bytes`,
`fan_out`, `pressure`, `pressure_dimensions` і `continue_as_new_recommended`.
Перше виконання записує зчитане значення в історію як side effect, а кожен
replay повертає записане значення. Тому цикл, який продовжується як новий за
рекомендацією, на кожному replay продовжується на тій самій ітерації. Кожен
виклик записує одну подію.

### Сумісність входу та відновлення {#entry-compatibility-and-recovery}

**Підтримка в опублікованих випусках.** SDK Python 2.6.2 запровадив наведений нижче захист входу, а Server 2.9.9 додав маршрутизацію та відновлення. Це мінімальні версії для цих можливостей. Установлюйте поточні стабільні випуски, щоб отримувати виправлення безпеки.

До виклику `run(ctx, *start_input)` worker зіставляє записані аргументи із сигнатурою входу. Відсутній обов’язковий аргумент або несумісна кількість аргументів спричиняє `WorkflowEntryArgumentsMismatchError` із причиною `workflow_entry_arguments_mismatch` до виконання тіла. Значення за замовчуванням заповнюють лише пропущені аргументи. Анотації Python не перевіряються: зміна анотації не перевіряє і не перетворює записані дані. `TypeError` у звичайному або генераторному тілі після успішного входу залишається помилкою застосунку.

Worker автоматично оголошує `workflow_entry_arguments_validation`. Із перевіреним Server невдалий task блокується для replay, а оригінальний run залишається нетермінальним. Старіші runtime можуть натомість повторювати цей task; однієї відмови на боці SDK недостатньо для повного контракту відновлення.

Перевірте точний run через `await client.describe_workflow_run(workflow_id, run_id)` і debug endpoint вибраного run. Відновивши сумісний метод входу, використайте HTTP-маршрут repair вибраного run із [процедури відновлення](../failures-and-recovery.md#service-entry-recovery). `await client.repair_workflow(workflow_id)` та `handle.repair()` натомість адресують поточний run екземпляра; жоден не приймає аргумент run id. Збережіть початкові вхід, історію, namespace, queue, build і дедлайни. Для зміни команд розмістіть `ctx.get_version` усередині сумісного методу та перевірте холодний replay через [маршрутизацію визначень](./worker-compatibility-routing.md#definition-fingerprint-evolution).

### Час workflow та стійкі очікування {#workflow-time-and-durable-waits}

Під час replay у worker `ctx.now()` повертає **збережений час початку run**.
Він не просувається після activity, timer, signal чи іншого стійкого кроку.
Повторні холодні replay тієї самої історії повертають те саме початкове
значення. Наступник continue-as-new має власний час початку й не зберігає
часову опору попередника.

[Опублікована реалізація Python](https://github.com/durable-workflow/sdk-python/blob/150c6f6bc14e3516f75cc615b2f75f093ed84ea1/src/durable_workflow/workflow.py#L2594-L2601)
використовує `WorkflowStarted.payload.timestamp`, якщо він наявний, інакше
канонічний `WorkflowStarted.recorded_at`. Відсутній чи некоректний збережений
час replay спричиняє явну помилку годинника, а не дозволяє читати реальний
годинник worker. Це контракт фіксованого початку, узгоджений у
[SDK #146](https://github.com/durable-workflow/sdk-python/issues/146).

Очікуйте стійкої операції замість циклу до зміни `ctx.now()`:

```python
from durable_workflow import workflow


@workflow.defn(name="wait_without_clock_loop")
class WaitWithoutClockLoop:
    def run(self, ctx):
        started_at = ctx.now()
        yield ctx.start_timer(30)
        return {
            "run_started_at": started_at.isoformat(),
            "after_wait": ctx.now().isoformat(),
        }
```

Стійке завершення timer відновлює workflow. Обидві повернені часові позначки
є тим самим часом початку. Умова циклу на кшталт `while ctx.now() < deadline`
не стане хибною лише через спрацювання timer.

Для відносної затримки використовуйте `yield ctx.start_timer(seconds)` або
`yield ctx.sleep(seconds)`. Використовуйте
[вибір першого завершення](#first-completion-selection), коли робота має
змагатися зі стійким timer. Задайте `execution_timeout_seconds` і
`run_timeout_seconds` у `client.start_workflow(...)`, якщо Server має
забезпечувати строк виконання workflow, зокрема за зупинених worker.
Тайм-аут HTTP чи очікування `get_result()` обмежує лише локальний запит;
він не замінює збереженого строку workflow. Щоб зберегти строк застосунку
через continue-as-new, явно передайте його як вхідні дані, не замінюючи
початкового строку виконання Server.

Для вимірювання тривалості всередині одного виклику activity читайте там
монотонний годинник і повертайте тривалість як результат activity. Для
зовнішнього строку UTC нехай activity перевіряє авторитетний зовнішній
годинник і повертає рішення; workflow відтворює цей записаний результат.
Ніколи не порівнюйте часові позначки UTC з монотонними значеннями та не
віднімайте покази монотонних годинників різних процесів чи машин. Різниця
`ctx.now()` у Python не вимірює ні активного часу обробки, ні реальної
тривалості.

#### Годинник replay, що просувається {#advancing-replay-clock}

`ctx.replay_now()` — це додатковий годинник UTC, який просувається разом зі
спожитою історією. SDK для Rust (`WorkflowContext::replay_now()`) і для PHP у
сервісному режимі (`WorkflowContext::replayNow()`) надають той самий годинник.

- На звичайному вході у workflow, до будь-якого стійкого кроку, він повертає
  канонічний початок run (для наступника redrive — початок початкового run). Server 3.6.0 і новіші надсилають цю мить із кожним
  завданням workflow як `replay_clock`. Час вставлення в історію, диспетчеризації
  чи lease ніколи не використовується замість нього.
- Після підтримуваного стійкого кроку він повертає записаний час цього кроку:
  activity, timer, дочірні workflow, перевірені групи та стійкі вибори в кожному
  SDK.
- Очікування умови, позначене для годинника розв'язання v1, повертає свою
  записану мить розв'язання, коли його задовольняє signal. Будь-яке інше
  задоволене очікування умови зберігає попереднє значення. Очікування умови, що
  завершилося за тайм-аутом, повертає записаний час свого timer тайм-ауту. Див.
  [Очікування умов](#condition-wait-clock). Задоволене очікування signal у
  Rust (Rust SDK 4.32.0 і новіші) з тієї самої причини також зберігає
  попереднє значення.
- Повторні читання між стійкими кроками повертають те саме значення, а кожен replay цього run повертає ті самі значення. Монотонність годинника не гарантується: пізніша доведена межа може мати раніший записаний час.

У Python завершена паралельна група з одних лише простих стійких таймерів
використовує найпізніший записаний час спрацювання з точністю до мілісекунди.
Якщо ці значення збігаються, годинник повертає час спрацювання першого
визначеного таймера з початковою точністю.

Опубліковані версії PHP SDK, Python SDK, Rust SDK і виконавця Workflow для
зовнішніх worker-процесів повернули той самий час replay для змішаної групи з
activity і timer. Якщо записані значення округлюються до тієї самої канонічної
мілісекунди, годинник повертає час першого визначеного елемента з початковою
точністю. [Перевірка replay опублікованих версій](https://github.com/durable-workflow/.github/issues/215#issuecomment-7317452326)

Після перевіреного стійкого вибору кожен SDK і виконавець Workflow для
зовнішніх worker-процесів повертають записаний час події `SelectionResolved`.
Час зберігає початкову точність, коли інший учасник завершується пізніше.
Для цього потрібні PHP SDK 3.36.0, Python SDK 2.30.0, Rust SDK 4.29.0 або
Workflow 2.46.5; раніші випуски повідомляють, що годинник недоступний після
вибору.
[Перевірка PHP](https://github.com/durable-workflow/.github/issues/215#issuecomment-7309831205) · [Перевірка Python](https://github.com/durable-workflow/.github/issues/215#issuecomment-7317452326) · [Перевірка Rust](https://github.com/durable-workflow/.github/issues/215#issuecomment-7310763814) · [Перевірка Workflow](https://github.com/durable-workflow/.github/issues/215#issuecomment-7311923901)

##### Очікування умов {#condition-wait-clock}

Що повертає годинник після задоволеного очікування умови, залежить від того,
чи позначене очікування для годинника розв'язання v1.

**Позначені очікування.** Worker, який реєструє можливість
`condition_wait_resolution_clock`, позначає кожне нове кореневе очікування
умови, яке відкриває, значенням
`condition_wait_resolution_clock_policy: "task_start_v1"`, коли Server дозволяє
це в цьому завданні workflow. Відкриття записує політику, і кожне повторне
відкриття того самого очікування її зберігає. Очікування в області скасування
або у виборі не позначається.

Коли signal задовольняє позначене очікування, читання після очікування повертає
мить, яку Server зафіксував для цього розв'язання. Server фіксує її, коли
створює завдання workflow для signal або для наступного за ним обчислення
предиката, ще до виконання будь-якого коду workflow. Він зберігає цю мить під
час повторних спроб poll, повторних lease і повторних спроб завдання, тож перше
виконання може її прочитати. Worker підтверджує очікування в завданні, яке
першим виконується далі за нього, а Server записує ту саму мить у
`ConditionWaitSatisfied`:

```json
{
  "condition_wait_resolution_clock": {
    "schema": "durable-workflow.condition-wait-resolution-clock/v1",
    "resolved_at": "2026-11-12T10:00:00.123456Z"
  }
}
```

Replay читає це корисне навантаження, тож перше виконання, worker на заміну й
офлайн-replay експортованої історії читають ту саму мить. Поле `recorded_at`
події, як і раніше, фіксує момент вставлення події. На нативному Server update,
що задовольняє позначене очікування впорядкованого входу, використовує ту саму
мить через явне розв'язання цього очікування. Після будь-якого іншого
очікування update не зсуває годинник.

Позначене очікування зберігає попереднє значення, а його задоволення
записується без годинника, коли з ним не пов'язано жодної миті:

- першим далі за очікування виконується timer, результат activity або будь-яке
  інше завдання, яке не є signal цього очікування;
- на момент lease завдання відкрито більше ніж одне позначене очікування;
- зафіксована мить передує відкриттю очікування.

Пробудження, після якого предикат лишається хибним, не записує задоволення і не
зсуває годинник. Якщо записаний `condition_wait_resolution_clock` присутній, але
недійсний, наприклад має невідому версію схеми або `resolved_at`, який не є
канонічним UTC із шістьма дробовими цифрами, годинник стає недоступним із цього
моменту.

**Інші задоволені очікування.** Очікування без політики, а також кожне
задоволення, записане без годинника, лишає годинник там, де він був: читання
після очікування повертає значення, яке workflow прочитав безпосередньо перед
ним, зокрема недоступне значення. Так само відбувається під час першого
виконання й під час кожного replay. Це стосується історій, записаних до
годинника v1, очікувань, відкритих старішими worker чи Server, предиката, який
уже був істинним, і очікування, яке було повторно відкрите до того, як його
задоволено. Без зафіксованої миті Server записує `ConditionWaitSatisfied` лише
тоді, коли завершується завдання workflow, яке обчислило предикат. На той
момент код після очікування вже виконався, тож перше виконання не може
прочитати цей час.

**Тайм-аути.** Очікування умови, що завершилося за тайм-аутом, повертає
записаний час свого `TimerFired` для тайм-ауту умови. Server записує цю подію,
коли timer спрацьовує, ще до завдання workflow, яке відновлює код, тож перше
виконання й кожен replay читають ту саму мить. Подія Core
`ConditionWaitTimedOut` використовується лише тоді, коли вона несе ту саму
мить. Тайм-аут, записаний в інший час, зберігає попереднє значення. Це
стосується й очікування впорядкованого входу, worker якого записує тайм-аут,
коли завершується його завдання.

**Версії.** Годинник позначених очікувань потребує PHP SDK 3.39.0, Python SDK
2.32.0 або Rust SDK 5.1.0 разом із нативним Server 3.34.0 або Workflow 2.48.0.
Правило тайм-ауту та правило попереднього значення потребують PHP SDK
3.37.0, Python SDK 2.31.0 або Rust SDK 4.31.0. Версійований годинник виконавця
Workflow для зовнішніх worker-процесів дотримується тих самих правил. Вбудоване
виконання у Workflow 2.48.0 записує той самий `condition_wait_resolution_clock`,
коли задовольняється кореневе очікування умови, з миттю, яку читає
`Workflow::now()`, тож SDK сервісного режиму, що відтворює цю історію, читає те
саме значення. Раніші вбудовані історії не мають записаного годинника, і SDK
сервісного режиму зберігають попереднє значення після таких очікувань.

**Змішані пули worker.** Run, який записує політику або годинник розв'язання,
потребує можливості `condition_wait_resolution_clock` для своїх завдань
workflow, query та перевірок update, зокрема після імпорту вбудованої історії із
записаним годинником. Доки черга завдань цього run не має активного worker із
цією можливістю для його типу workflow, завдання чекає, а діагностика run
повідомляє `condition_wait_resolution_clock_worker_unavailable`. Оновіть кожну
репліку Server, що обслуговує цю чергу, перш ніж розгортати worker, які
задають політику. У Workflow спершу виконайте `php artisan migrate` і оновіть
кожну репліку Core.

**Оновлення.** Очікування зберігає вибір, записаний під час його відкриття, тож
run, які вже виконуються, відтворюються без змін. Після оновлення очікування,
задоволене signal і відкрите worker із цією можливістю, повертає свою мить
розв'язання замість попереднього значення. Випуски Python до 2.31.0
повідомляють, що годинник недоступний після очікування умови. Випуски PHP до
3.37.0 і Rust до 4.31.0 відтворюють час `ConditionWaitSatisfied`, який їхнє
перше виконання не могло прочитати. Запущений workflow, що розгалужується за
читанням після очікування умови, під час replay за іншим правилом піде іншою
гілкою. Сховайте такий код за перевіркою версії або спершу дайте цим run
завершитися.
[Спільний випадок відповідності](https://github.com/durable-workflow/.github/tree/main/conformance/replay-clock) ·
[Опублікована перевірка](https://github.com/durable-workflow/.github/pull/526#issuecomment-7357693913)

Тож цикл із крайнім терміном довкола стійкого timer завершується, а різниця між
читаннями після двох стійких кроків вимірює записаний час, що минув між ними:

```python
from datetime import timedelta

from durable_workflow import workflow


@workflow.defn(name="poll_until_deadline")
class PollUntilDeadline:
    def run(self, ctx):
        deadline = ctx.replay_now() + timedelta(minutes=10)
        while ctx.replay_now() < deadline:
            yield ctx.schedule_activity("check_status", [])
            yield ctx.start_timer(60)
        return "deadline reached"
```

Якщо SDK не може довести час, `ctx.replay_now()` викидає
`ReplayClockUnavailable` замість використання будь-якого іншого часу:

- на вході із завданням без носія: Server до 3.6.0 або run, початок якого
  Server не може довести;
- після вбудованих і локальних операцій, як-от побічні ефекти, маркери версій,
  оновлення memo й атрибутів пошуку та локальні activity. Вони лишаються
  недоступними, доки Core не визначить для цих кроків збережений час;
- після інших режимів груп і в областях скасування;
- після задоволеного очікування умови, записаний годинник розв'язання якого
  присутній, але недійсний;
- в обробниках query: завжди в PHP, а в Python і Rust — якщо запитувана історія не закінчується на підтримуваній скалярній межі (згруповані межі не дають часу для query).

Необроблений `ReplayClockUnavailable` спричиняє збій workflow, як і будь-який
інший виняток.

##### Читання годинника після вбудованих кроків не переносне {#inline-step-clock-reads}

Вбудовані кроки — це побічні ефекти, маркери версій, оновлення memo й атрибутів
пошуку та локальні activity. Доки Core не визначить для них збережений час,
читання годинника одразу після такого кроку не переноситься між runner і не
працює однаково в змішаних флотах:

- SDK сервісного режиму (PHP SDK, Python і Rust) повідомляють, що годинник там
  недоступний.
- У вбудованому рушії `Workflow::now()` переходить до записаного часу кроку.
- У runner зовнішніх worker (`WorkflowFiberRunner` протоколу worker із
  вбудованого пакета, який зовнішні PHP worker використовують через bridge)
  побічні ефекти, оновлення memo й атрибутів пошуку та маркери версій
  поводяться однаково: перше виконання зберігає час попередньої межі, тоді як
  replay читає записаний час кроку. Для маркерів версій цю розбіжність залишено
  свідомо: заміна закріпленого replay-фікстура
  `repeated-version-legacy-clock-boundaries` змінила б результат replay для run,
  які вже виконуються.
- Тому результат читання відрізняється щоразу, коли перше виконання відбулося в
  runner зовнішніх worker, зокрема у флоті лише із зовнішніх worker, і щоразу,
  коли run може переходити між runner, бо перші виконання у вбудованому та
  зовнішньому runner читають різний час.

Не покладайтеся на читання годинника одразу після вбудованого кроку: читайте
годинник після наступного стійкого кроку.

Python і Rust відновлюють workflow з історії, щоб відповісти на query або на
перевірку оновлення до прийняття. Якщо відновлений workflow читає годинник на
вході, а завдання не має `replay_clock` (Server до 3.30.0
ніколи не надсилають його в цих завданнях), query чи перевірка завершується
помилкою замість відповіді станом, якого завдання workflow ніколи не обчислювало.
SDK для PHP ніколи не відновлює тіло workflow для query чи оновлень.

Офлайн-replay (`replay()`, `Replayer.replay()`, `replay_history()`) приймає об'єкт завдання як `replay_clock_entry`. `WorkflowEnvironment` у пам'яті не надає носія, тож читання на вході там недоступні.

**Стан випуску.** Значення на вході (усі три SDK) та правило для query і перевірок (Python і Rust) з'являються
в PHP SDK 3.32.0, Python SDK 2.24.0 і Rust SDK 4.25.0 і потребують Server 3.6.0 або
новішого. Носій у завданнях query та перевірки з'являється в Server 3.30.0.
Runner протоколу worker у вбудованому пакеті (`WorkflowFiberRunner`) приймає носій
починаючи з Workflow 2.42.0: щойно код, що створює runner, передає його,
`Workflow::now()` на вході повертає канонічний початок запуску.
Попередні випуски SDK повідомляють, що значення на вході недоступне.

**Оновлення.** Запущений workflow, код якого розгалужується залежно від того,
чи недоступне читання на вході (наприклад, перехоплюючи
`ReplayClockUnavailable`), після оновлення, під час поступового розгортання зі старими й новими worker або після оновлення Server до 3.6.0 під час replay піде іншою гілкою.
Сховайте такий код за `ctx.get_version(...)` або спершу дочекайтеся завершення
цих run. `ctx.now()` зберігає фіксований час початку, тож run, які його читають,
відтворюються без змін.

#### Відмінності годинників SDK {#clock-differences-across-sdks}

Ці API детерміновані, коли вони надаються, але не мають одного спільного годинника:

| Інтерфейс написання | Повторні виклики та стійкі кроки | Наступник continue-as-new |
| --- | --- | --- |
| PHP у сервісному режимі `WorkflowContext::replayNow()` | Повертає записаний час для підтримуваних кроків. | Починається з власного початку наступного run. |
| Python `ctx.now()` | Фіксований збережений час початку цього run, зокрема після timer чи activity. | Використовує початкову часову опору наступного run. |
| Python `ctx.replay_now()` | Починається з початку run і просувається до записаного часу кожного підтримуваного спожитого кроку. Див. [Годинник replay, що просувається](#advancing-replay-clock). | Починається з власного початку наступного run. |
| Rust у сервісному режимі `WorkflowContext::replay_now()` | Повертає записаний час для підтримуваних кроків. | Починається з власного початку наступного run. |

Годинники сервісного режиму мають спільний контракт. Переносячи workflow із
вбудованої бібліотеки Laravel, зважайте, що її `Workflow::now()` також переходить до записаного часу вбудованого кроку, як-от
побічного ефекту, де годинники сервісного режиму повідомляють, що час
недоступний, тож таке читання не переносне (див.
[Читання годинника після вбудованих кроків не переносне](#inline-step-clock-reads)).
Він також переходить до часу розв'язання задоволеного очікування умови.
Годинники сервісного режиму читають цей час лише тоді, коли задоволення записує
годинник розв'язання v1, а інакше зберігають попереднє значення (див.
[Очікування умов](#condition-wait-clock)). Переносьте стійку операцію та політику крайніх термінів, а не
припускайте, що кожен помічник годинника поводиться однаково.

#### Упорядковуйте створені події за послідовністю {#order-emitted-events-with-sequence-values}

Часова позначка workflow не є ключем порядку подій. Усі події Python,
позначені `ctx.now()`, можуть мати той самий час. Використовуйте
[зміщення Workflow Streams](./workflow-streams.md) або детермінований локальний лічильник workflow. Поєднуйте лічильник run з
`run_id`; явно передавайте його через continue-as-new, якщо застосунку
потрібна одна логічна послідовність. Незалежні потоки чи run не отримують
глобального порядку зі своїх часових позначок.

Повторні читання `ctx.replay_now()` між стійкими кроками також повертають одне значення, тож не використовуйте його і для впорядкування подій.

### Повторні спроби й тайм-аути activity {#activity-retries-and-timeouts}

Починаючи з Native Server 3.35.0, для нових віддалених активностей без тайм-аутів start-to-close, schedule-to-close або heartbeat типовий строк спроби становить одну годину. Див. [параметр простору імен і правила строків виконання](./activity-options.md#default-remote-activity-deadline). Без політики повторних спроб активність має [одну спробу](./activity-options.md#default-attempts).

Використовуйте `ActivityRetryPolicy` і параметри тайм-ауту
`ctx.schedule_activity(...)`, якщо виклик потребує іншого бюджету retry
чи дедлайну замість типової однієї спроби:

```python
from durable_workflow import ActivityRetryPolicy

receipt = yield ctx.schedule_activity(
    "process_payment",
    [validated],
    retry_policy=ActivityRetryPolicy.exponential(
        max_attempts=4,
        initial_interval_seconds=1,
        backoff_coefficient=2,
        maximum_interval_seconds=30,
        non_retryable_error_types=["ValidationError"],
    ),
    start_to_close_timeout=120,
    schedule_to_close_timeout=300,
    heartbeat_timeout=15,
)
```

`ActivityRetryPolicy.exponential(...)` (Python SDK 2.18.0 і новіші) генерує затримки зі стандартним максимальним інтервалом 60 секунд. Для дев'яти спроб загалом повторні спроби чекають `1, 2, 4, 8, 16, 32, 60, 60` секунд. Передайте скінченне `maximum_interval_seconds`, щоб вибрати інше обмеження; `None`, нескінченності й NaN відхиляються. Конструктор `ActivityRetryPolicy(...)` зберігає попередню поведінку: якщо пропустити `maximum_interval_seconds` або передати `None`, обмеження не застосовується. Згенеровані затримки записуються разом із запланованою activity, тому історії, записані попередніми версіями SDK, відтворюються з початковими затримками. Для локальної activity передайте `ActivityRetryPolicy.exponential(...).to_dict()` як `retry_policy`.

`start_to_close_timeout` обмежує одну спробу після початку worker.
`schedule_to_close_timeout` обмежує все виконання activity між спробами.
`heartbeat_timeout` вимагає виклику `activity.context().heartbeat(...)`
до завершення інтервалу для тривалих activity. Політика retry фіксується
на надійному виконанні під час планування, тому наступні розгортання
не змінюють активних спроб.

`ctx.schedule_activity(..., queue="payments-v2")` вибирає чергу нового виконання activity. Уже записані activity, їхні повторні спроби та відновлені завдання зберігають початкову чергу. Зміна `Worker.task_queue` не переміщує ці завдання або чергу workflow наявних запусків. Залишайте сумісний старий пул доступним, доки не врахуєте всі залежності; див. [зафіксовані черги activity](./task-matching-dispatch.md#recorded-activity-queues).

### Правила детермінізму {#determinism-rules}

Код workflow відтворюється з історії та не має напряму виконувати
недетерміновані операції:

- Без I/O: HTTP викликів, читання файлів, запитів бази
- Без `datetime.now()` чи `time.time()`: використовуйте `ctx.now()` лише як фіксовану часову опору початку run, а для очікувань — стійкі timer.
- Без `random.random()`: використовуйте `ctx.random()`
- Без `uuid.uuid4()`: використовуйте `ctx.uuid4()`

Уся недетермінованість має проходити через контекст або фіксуватися `ctx.side_effect()`.

#### Блоки finally та контекстні менеджери {#workflow-cleanup}

**SDK 2.12.2 і новіші.** Призупинення не є виходом із workflow. Під час знищення
призупиненого replay Python може виконати блоки `finally` і виходи з `with`.
SDK відкидає стійкі команди й повідомлення `ctx.logger`, що виникли лише через
це знищення; query бачить стан на команді очікування. Справжнє завершення,
помилка або кооперативне скасування виконують очищення через звичайну історію,
а холодний replay використовує записані результати.

Не виконуйте прямий I/O в цих обробниках. Плануйте зовнішнє очищення як activity
через `yield ctx.schedule_activity(...)` та обгорніть цю activity у
`with ctx.cancellation_shield():`, якщо вона має завершитися після кооперативного скасування.

### Паралельне розгалуження {#fan-out}

Передайте через yield список команд для паралельного виконання:

```python
@workflow.defn(name="fan-out-example")
class FanOutWorkflow:
    def run(self, ctx, *args):
        items = args[0]

        # Nested lists may mix activities, children, and timers.
        results = yield [
            ctx.schedule_activity("process_item", [items[0]]),
            [
                ctx.start_child_workflow("process-batch", [items[1:]]),
                ctx.start_timer(1),
            ],
        ]

        return results  # same nested shape and input order
```

Worker видає одну звичайну команду на надійний листок і додає спільні сталі
поля `parallel_group_*` та повний шлях від зовнішньої до внутрішньої групи.
Історія може завершувати членів у будь-якому порядку, але replay прив'язує
результати й помилки за надійною позицією вводу. Точні дублікати термінального
доставлення ігноруються. Очікувана історія після restart worker і повністю
завершена історія відновлюють ту саму групу без повторного планування завершеної роботи.

### Вибір першого завершення {#first-completion-selection}

Використовуйте `ctx.select()`, коли два незалежні члени мають почати разом,
але workflow може просуватися після завершення одного з них. Native Server
допускає лише пари, які він перелічує в `selection_member_pairs`, як-от
activity і timer або умова й timer, і відхиляє інші форми; див.
[пари вибору](../features/concurrency.md#selection-pairs):

```python
selected = yield ctx.select({
    "resolver": ctx.schedule_activity("resolve-request", [request_id]),
    "deadline": ctx.start_timer(2),
})

if selected.key == "deadline":
    yield selected.handles["resolver"].cancel()
    return {"status": "timed_out"}

yield selected.handles["deadline"].cancel()
return {"status": "resolved", "value": selected.result()}
```

`SelectionResult` містить сталий ключ переможця, індекс вводу, вид операції
та надійну ідентичність, типізований результат і всі `DurableOperationHandle`.
`yield handle.await_result()` дозволяє пізніше дочекатися іншого члена.
`yield handle.cancel()` записує явний запит без результату. Лише зафіксована
історія `SelectionOperationCancelled` доводить перемогу скасування.
Replay просувається після запиту без позначки, а `await_result()` повертає
завершення, що зафіксувалося першим. Replay використовує збереженого переможця,
навіть якщо пізніша історія спочатку містить інше завершення.
Дублікати й зовнішнє доставлення поза порядком не заміняють переможця.

### Компенсація saga {#saga-compensation}

```python
def forward(saga):
    flight = yield ctx.schedule_activity("trip.reserve-flight", [])
    saga.add_compensation("trip.cancel-flight", [flight])

    hotel = yield ctx.schedule_activity("trip.reserve-hotel", [])
    saga.add_compensation("trip.cancel-hotel", [hotel])

    yield ctx.schedule_activity("trip.charge", [])
    return {"status": "booked"}

return (yield from ctx.saga().run(forward))
```

Після помилки saga виконує звичайні команди activity послідовно у зворотному
порядку реєстрації. Термінальний `cancel_workflow` не відновлює workflow
для компенсацій. Помічник зупиняється на першій помилці компенсації.
`SagaCompensationFailed` зберігає початкову помилку, помилку компенсації,
її тип activity і детермінований порядок як структуровану діагностику.

### Дочірні workflow {#child-workflows}

```python
from durable_workflow import ChildWorkflowRetryPolicy

result = yield ctx.start_child_workflow(
    "child-workflow-type",
    [{"input": "data"}],
    task_queue="child-queue",
    parent_close_policy="terminate",
    retry_policy=ChildWorkflowRetryPolicy(
        max_attempts=3,
        initial_interval_seconds=2,
        backoff_coefficient=2,
        non_retryable_error_types=["ValidationError"],
    ),
    execution_timeout_seconds=600,
    run_timeout_seconds=120,
)
```

`execution_timeout_seconds` обмежує логічне дочірнє виконання між retry й
continue-as-new. `run_timeout_seconds` обмежує кожну спробу run.
Retry backoff застосовується після помилки дочірнього виконання.
Неправильні команди запуску є помилками протоколу й не повторюються як дочірні спроби.

Передайте `workflow_id="order-42-shipment"`, щоб дочірній workflow отримав цей
ідентифікатор замість призначеного Server. Ідентифікатор містить від 1 до 128
ASCII-літер, цифр або символів `._:-` і не може бути `.` чи `..`; будь-яке
інше значення піднімає `ValueError`. Server має оголошувати
`child_workflow_explicit_id`; інакше Worker завершує workflow task невдачею з
`child_workflow_explicit_id_unavailable`, нічого не надсилаючи. Ідентифікатор,
який уже належить workflow у namespace, відхиляється з
`409 child_workflow_id_unavailable`. Replay відхиляє змінений ідентифікатор із
`child_workflow_id_changed`. Див.
[Дочірні workflow](../features/child-workflows.md#child-options).

### Continue-as-new {#continue-as-new}

Для тривалих workflow використовуйте continue-as-new для скидання історії:

```python
from durable_workflow import ContinueAsNew

@workflow.defn(name="polling-workflow")
class PollingWorkflow:
    def run(self, ctx, *args):
        iteration = args[0] if args else 0

        result = yield ctx.schedule_activity("poll_source", [])

        if result.get("done"):
            return result

        # Continue with incremented iteration
        return ContinueAsNew(arguments=[iteration + 1])
```

## Визначення activity {#defining-activities}

Activity є асинхронними функціями Python з `@activity.defn`.
На відміну від workflow, вони можуть вільно виконувати I/O.

```python
from durable_workflow import activity

@activity.defn(name="send_email")
async def send_email(to: str, subject: str, body: str) -> dict:
    # Activities can do I/O: HTTP calls, database queries, etc.
    response = await some_email_client.send(to=to, subject=subject, body=body)
    return {"message_id": response.id, "sent": True}
```

`name` є ключем типу для всіх мов. PHP workflow може планувати activity
`"send_email"`, яку отримає worker Python, і навпаки.

### Контекст activity {#activity-context}

Усередині activity використовуйте `activity.context()` для метаданих
виконання й heartbeat:

```python
@activity.defn(name="long_running_task")
async def long_running_task(items: list) -> dict:
    ctx = activity.context()

    print(f"Attempt #{ctx.info.attempt_number}")
    print(f"Task queue: {ctx.info.task_queue}")

    for i, item in enumerate(items):
        # Check for cancellation
        if ctx.is_cancelled:
            return {"partial": True, "processed": i}

        await process(item)

        # Heartbeat to keep the task alive
        await ctx.heartbeat({"progress": i + 1, "total": len(items)})

    return {"processed": len(items)}
```

#### Ідентичність логічного виконання activity {#activity-identity}

Python SDK 2.15.0 і новіші версії надають необов’язкове поле лише для читання
`activity.context().info.activity_execution_id`. Воно ідентифікує одне
логічне виконання activity між повторними спробами. `info.workflow_id`
та `info.run_id` ідентифікують його екземпляр workflow і запуск. Використовуйте
ID логічного виконання як ключ ідемпотентності зовнішнього сервісу. ID задачі
та спроби змінюються під час повторної спроби й не можуть його замінювати.

Відсутні, некоректні або порожні ID виконання залишаються `None`, зокрема
в старих claims. Отримані рядки, що містять непробільні символи, зберігаються
точно. Якщо операція потребує цього ключа, відмовтеся від неї до зовнішнього
ефекту, коли ID недоступний. Activity, спрямовані до сесії, використовують
ідентичність свого звичайного claim. Підготовлені локальні activity
використовують ID виконання зі своєї перевіреної квитанції допуску. Локальні
activity inline не мають допущеного ID виконання й надають `None`, але
зберігають ID батьківського workflow та запуску. Моки без Server не створюють
ідентичності activity Server.

Приклад для сервісного режиму наведено в [посібнику SDK із допоміжною функцією ключа ідемпотентності та ідентичності activity](https://python.durable-workflow.com/sdk-reference/#activity-execution-identity).
Додавайте різним зовнішнім операціям сталі суфікси операцій і переконайтеся,
що зовнішній сервіс враховує ключ. ID виконання є публічними метаданими,
а не доказом активного claim чи дозволом на зовнішній ефект. Зберігайте
облікові дані, fencing поточної спроби та узгодження результатів.
[Квитанція звичайної повторної спроби з опублікованим пакетом](https://github.com/durable-workflow/.github/issues/211#issuecomment-6869562527)
пов’язує Python SDK 2.17.2 із нативним Server 3.9.2. Вона доводить сталість
ідентичності логічного виконання, workflow та запуску і різні ID задачі та
спроби між спробами 1 і 2. Локальна й сесійна поведінка зберігають окремо
визначені межі. Спільний контракт ідемпотентності див. у
[гарантіях виконання](../constraints/execution-guarantees.md#service-activity-identity).

#### Отримана retry policy та початкова спроба {#activity-retry-metadata}

Потрібен Python SDK **2.12.0 або новіший**. `info = activity.context().info`
надає початковий `attempt_number` і незмінний знімок `retry_info`.
`info.retry_info.policy()` повертає нову копію, включно з невідомими полями.

Відсутня policy та кореневе `retry_policy: null` мають невідомий ліміт
спроб. `policy_provided` розрізняє їх (`False` і `True`).
Отриманий об’єкт policy з `max_attempts: null` явно означає необмежені спроби:
`is_unlimited()` повертає `True`, а `max_attempts()` залишається `None`.
Для додатного цілого ліміту `max_attempts()` повертає цей ліміт, а
`is_last_configured_attempt()` порівнює його з початковим номером спроби.
Для невідомого ліміту перевірка останньої спроби повертає `None`.

Перевірка описує отриманий бюджет. Скасування, строки, закриття workflow та
помилки без повторних спроб можуть завершити виконання раніше. Звичайні й
supervised віддалені callback отримують початковий знімок. Локальні inline
та prepared callback не успадковують віддалену retry policy батьківського workflow.

```python
from durable_workflow import activity


@activity.defn(name="inspect_retry_budget")
async def inspect_retry_budget() -> dict:
    retry = activity.context().info.retry_info
    return {
        "attempt": retry.attempt_number,
        "max_attempts": retry.max_attempts(),
        "last_configured_attempt": retry.is_last_configured_attempt(),
    }
```

#### Надіслати signal до початкового run {#signal-originating-run}

`info.workflow_id` і `info.run_id` зберігають початкові отримані ідентифікатори
й можуть бути `None`. Локальні callback успадковують лише відомі ідентифікатори
батьківського workflow. SDK ніколи не підставляє task ID. Передайте до helper
авторизований клієнт застосунку. Handle прив’язаний до початкового run:

```python
from durable_workflow import Client, activity


async def signal_originating_run(client: Client, business_event_id: str) -> dict:
    info = activity.context().info
    if info.workflow_id is None or info.run_id is None:
        raise RuntimeError("This activity has no known originating workflow run")
    handle = client.get_workflow_handle(info.workflow_id, run_id=info.run_id)
    return await handle.signal(
        "payment_recorded",
        [business_event_id],
        request_id=f"payment-recorded:{business_event_id}",
    )
```

Зберігайте `business_event_id` незмінним між спробами, а весь ключ — у межах
255 символів Unicode. У native Server 3.9.2 і новіших повтор із тим самим
ключем і аргументами повертає початкову квитанцію замість запису ще одного
signal. Той самий ключ з іншими аргументами спричиняє `SignalFailed` з
`reason == "request_id_conflict"`, і нічого не записується. Старіші Server
зберігають ці ключі не для всіх шляхів signal. Обробляйте бізнес-події
ідемпотентно й узгоджуйте невизначені результати доставки. Див.
[основний довідник activity](https://python.durable-workflow.com/reference/activity/)
і [ключі команд signal і update](./server-api-reference.md#command-keys).

### Запити heartbeat {#activity-heartbeat-requests}

Для віддалених activities викликайте `await ctx.heartbeat(...)` під час обмеженої роботи activity, задовго до `heartbeat_timeout`. Перше вікно починається під час отримання runtime повноважень на завдання, ще до доставлення в Python. Кожен записаний heartbeat використовує час запису в runtime, а не час отримання відповіді Python. Паузи, затримки запитів і транспортні повтори витрачають бюджет. Дотримуйтеся [порад щодо періодичності](../features/heartbeats.md#heartbeat-cadence-and-receipts).

Прямий виклик `Client.heartbeat_activity_task()` використовує налаштовану `TransportRetryPolicy`. Після цієї політики транспортні помилки можуть поширюватися як `httpx.TransportError`, а відмови HTTP перетворюються на відповідні винятки SDK, зокрема `ServerError`. Це повтори HTTP, а не нова спроба activity чи додатковий час heartbeat. `ActivityContext.heartbeat()` може спричинити `ActivityCancelled`, коли worker наказує activity зупинитися. Коли ввімкнено кооперативний нагляд за процесами, збої heartbeat або перевірки повноважень можуть зупинити чи покинути callback. Не припускайте, що кожен збій повернеться до обробника винятків або що очищення завжди виконається.

Не приховуйте збоїв heartbeat чи повноважень, щоб продовжити зовнішню роботу або повідомити про успіх.

#### Відновлення після підтвердженого heartbeat {#resume-activity-checkpoint}

Якщо воркер і Server підтримують версію 1 відновлення за heartbeat, heartbeat із даними програми може зберегти контрольну точку логічного виконання активності. На початку повторної спроби використовуйте `ctx.last_heartbeat_checkpoint()`, щоб прочитати сталий знімок і початковий час підтвердження. Підтримувана спроба без збережених даних повертає `None`. Контекст без підтримки повідомляє `ActivityHeartbeatResumeUnavailable`.

Якщо підтвердження heartbeat втрачено, відновіть роботу зі стану, який зберіг Server. Політика повторних спроб і строки залишаються чинними. Використовуйте сталі ключі ідемпотентності та звіряйте підтвердження від постачальника перед повтором зовнішньої операції. Зовнішня операція фіксується окремо. [Повторні спроби активностей та ідемпотентність](../constraints/execution-guarantees.md#activity-execution-is-at-least-once). [Приклад контрольної точки в SDK](https://github.com/durable-workflow/sdk-python/blob/2.24.0/examples/checkpointed_batch.py).

Якщо зовнішня операція вимагає виключного володіння, налаштуйте постачальника відхиляти застарілі токени огородження.

### Відмова heartbeat і завершення callback {#heartbeat-refusals-and-callback-exit}

У **Python SDK 2.9.0** `ctx.heartbeat()` і `ctx.heartbeat_sync()` піднімають `ActivityLeaseAuthorityLost`, коли відповідь heartbeat містить `can_continue=false`. Виняток зберігає початкову причину Server, наприклад `activity_deadline_elapsed`, `attempt_closed` або `run_closed`. Натомість запит скасування піднімає `ActivityCancelled`. Див. [кваліфікацію опублікованого SDK](https://github.com/durable-workflow/sdk-python/issues/186#issuecomment-6361330674).

Heartbeat, який отримав відмову, є точкою кооперативного завершення. Припиніть зовнішню роботу й передайте виняток далі; не перехоплюйте його, щоб повернути успіх. Код без heartbeat може працювати до свого повернення. Допоміжний heartbeat не може примусово перервати заблокований виклик бібліотеки: задавайте скінченні дедлайни I/O та використовуйте механізм скасування самого виклику.

Фізичний слот activity зайнятий до завершення callback/потоку. Втрата повноважень спроби не звільняє цей потік для іншої роботи, а worker не публікує запізнілий результат закритої спроби. Застосування таймауту runtime й зупинка прикладного коду — окремі межі. Див. [таймаути activity](../features/timeouts.md#activity-timeouts) і [поради щодо допоміжного потоку](#heartbeat-helper-thread).

### Неповторювані помилки {#non-retryable-errors}

Підніміть `NonRetryableError`, щоб завершити activity помилкою без retry:

```python
from durable_workflow import NonRetryableError

@activity.defn(name="validate")
async def validate(data: dict) -> dict:
    if "required_field" not in data:
        raise NonRetryableError("Missing required_field")
    return data
```

### Термінальні бізнесові помилки {#terminal-business-errors}

`non_retryable_error_types` точно зіставляє коротку назву (`exception_type`) або повну назву класу (`exception_class`) **зовнішнього** винятку. Наприклад, `ValidationError` не відповідає `SpecificValidationError`, навіть якщо це підклас. Повна назва на кшталт `app.errors.ValidationError` має точно збігатися із записаним класом. Політика не обходить підкласи чи причини винятків. `raise RuntimeError(...) from NonRetryableError(...)` повідомляє зовнішній `RuntimeError`, тому спроба може повторюватися.

Перетворюючи відомий бізнесовий виняток, піднімайте `NonRetryableError` як зовнішній виняток і зберігайте початкову причину Python через `cause=error`. Це позначає помилку activity як неповторювану без списку назв. Сам workflow не завершується з помилкою автоматично: він отримує `ActivityFailed`, коли повторів activity більше не буде через неповторювану помилку або вичерпаний бюджет спроб.

```python
from durable_workflow import ActivityFailed, NonRetryableError, activity, workflow

@activity.defn(name="validate_order")
async def validate_order(order: dict) -> dict:
    try:
        if order.get("amount", 0) <= 0:
            raise ValueError("amount must be positive")
    except ValueError as error:
        raise NonRetryableError("Order validation failed", cause=error) from error
    return order

@workflow.defn(name="place_order")
class PlaceOrderWorkflow:
    def run(self, ctx, order: dict):
        try:
            yield ctx.schedule_activity("validate_order", [order])
        except ActivityFailed as failure:
            if (
                failure.activity_type != "validate_order"
                or failure.exception_type != "NonRetryableError"
                or not failure.non_retryable
            ):
                raise
            return {"order_id": order["id"], "status": "rejected"}
        return {"order_id": order["id"], "status": "accepted"}
```

Для аргументу `{"id": "order-123", "amount": 0}` activity помиляється один раз, а workflow нормально завершується зі `status: rejected`. Обробляйте лише потрібну бізнесову помилку; приклад повторно піднімає інші помилки. За потреби продовжуйте іншими довговічними кроками. Необроблений `ActivityFailed` завершує workflow з помилкою. Збереження причини Python не означає, що політика повторів аналізує цей ланцюжок або що кожний SDK надає однаковий об’єкт причини.

### Причини збоїв активностей {#activity-failure-causes}

Python SDK **2.45.0** і новіші можуть повідомити, чому активність завершилася збоєм, за допомогою ланцюжка переносних причин. Додавайте записи `FailureCause` під `ActivityFailure` через `raise ... from`, починаючи з безпосередньої причини:

```python
from durable_workflow import ActivityFailure, FailureCause

busy = FailureCause(
    "ledger.storage_busy", "Storage busy",
    cause=FailureCause("ledger.connection_reset", "Connection reset"),
)
raise ActivityFailure("ledger.limit_exceeded", "The ledger limit was exceeded") from busy
```

Код workflow читає їх з `ActivityFailed.causes`, кортежу значень `ActivityFailureCause` з `failure_type` і `message`:

```python
try:
    yield ctx.schedule_activity("post-ledger", [entry])
except ActivityFailed as error:
    for cause in error.causes:  # immediate cause first
        reasons.append(f"{cause.failure_type}: {cause.message}")
```

Воркер надсилає причини лише тоді, коли Server оголошує можливість `activity_failure_cause_chain`. Для цього потрібен нативний Server 3.54.0 або новіший з `DW_ACTIVITY_FAILURE_CAUSES_ENABLED=true`. Список закінчується на першій ланці, яка не є `FailureCause`, і на першій причині, що не вміщується в оголошені межі. Рядки ніколи не обрізаються й не скорочуються. Якщо Server відхиляє список, воркер ще раз повідомляє той самий збій без причин. Причини ніколи не змінюють повідомлений тип, позначку `non_retryable`, деталі чи рішення щодо повторної спроби, тому додавання типу причини до `non_retryable_error_types` не має ефекту.

Workflow-воркери реєструють `activity_failure_cause_chain_reader`. Оновіть їх, перш ніж вмикати налаштування Server. Запуск із збереженими причинами експортується лише як переносний конверт: `client.export_portable_history(workflow_id, run_id)` запитує й перевіряє його, а `Replayer.replay()` відтворює. Для такого запуску `export_history()` викидає `PortableHistoryExportRequired`. Порядок розгортання описано в розділі [Ланцюжки причин збоїв активностей](../failures-and-recovery.md#activity-failure-cause-chains).

### Синхронні та асинхронні активності {#activity-execution}

Звичайні віддалені активності з `def` виконуються в окремому пулі потоків,
обмеженому параметром `max_concurrent_activity_tasks`. Кожна функція зберігає
свій контекст активності. Опитування, завдання workflow та heartbeat воркера
можуть виконуватися, поки функція заблокована. Активності з `async def`
виконуються в циклі подій і мають використовувати неблокувальний ввід-вивід.
Блокувальний виклик усередині асинхронної функції також зупиняє цей цикл.

Із синхронної функції викликайте
`activity.context().heartbeat_sync(details)`, щоб надсилати прогрес через
відповідний цикл подій зі збереженням початкових ідентичностей завдання,
спроби та воркера. Асинхронні функції використовують
`await activity.context().heartbeat(details)`.

Скасування очікування не зупиняє потік Python, який уже виконується. Його
фізичний слот залишається зайнятим до повернення функції, а запізніле повернення
не надсилає результат після скасування. Якщо функція досі виконується після
`shutdown_timeout`, завершення роботи піднімає `RuntimeError` і зберігає
реєстрацію воркера. Обмежуйте таймаути вводу-виводу до зовнішніх сервісів і
використовуйте окремі ізольовані процеси воркерів для обчислень, що інтенсивно
навантажують CPU. Див. [довідник SDK щодо виконання та завершення роботи](https://python.durable-workflow.com/reference/worker/).

### Heartbeat із допоміжного потоку {#heartbeat-helper-thread}

Для тривалого блокувального виклику отримайте `ctx = activity.context()`
усередині синхронної активності й передайте цей контекст допоміжному потоку.
Новий потік не успадковує контекст активності автоматично. Викликайте
`ctx.heartbeat_sync(details)` із допоміжного потоку, ніколи з циклу подій
воркера. Повний [приклад](https://python.durable-workflow.com/reference/activity/#heartbeats-during-one-blocking-call)
наведено в довіднику SDK.

Зупиняйте допоміжний потік і чекайте його завершення через `join()`, коли
виклик повертає результат або піднімає виняток. Якщо heartbeat піднімає
`ActivityCancelled` чи `ActivityLeaseAuthorityLost`, подайте виклику сигнал
кооперативного скасування та повторно підніміть початковий виняток до повернення
результату. Виняток у допоміжному потоці не може примусово перервати блокувальний
виклик. Задайте йому власний скінченний термін і механізм скасування, а також
обмежте таймаути й повтори heartbeat-запитів. Інакше потік може надалі повідомляти
про життєздатність процесу, хоча робота зависла.

## Worker {#worker}

`Worker` реєструється на Server, опитує завдання й направляє їх до ваших
реалізацій workflow та activity.

Щоб виконувати workflow та activity в окремих процесах, скористайтеся
[готовим прикладом Python SDK](https://python.durable-workflow.com/guides/separate-workers/)
англійською мовою. Він охоплює окремі реєстрації, спільні або різні черги
завдань, повторні спроби, слоти для кожної ролі та коректне завершення процесів.

```python
from durable_workflow import Client, Worker

async with Client("http://localhost:8080", token="secret") as client:
    worker = Worker(
        client,
        task_queue="default",
        workflows=[GreeterWorkflow, OrderWorkflow],
        activities=[greet, send_email, validate],
        max_concurrent_workflow_tasks=10,
        max_concurrent_activity_tasks=10,
    )

    await worker.run()  # blocks until worker.stop() is called
```

Для коротких тестів і прикладів одного workflow
`await worker.run_until(workflow_id="...", timeout=60.0)` реєструє того самого
worker та веде workflow до термінального стану послідовним опитуванням.
Для постійно розгорнутих worker використовуйте `run()`.

| Параметр | Типове значення | Опис |
|-----------|---------|-------------|
| `task_queue` | обов'язковий | Черга завдань для poll |
| `workflows` | `()` | Класи workflow для реєстрації |
| `activities` | `()` | Функції activity для реєстрації |
| `worker_id` | автоматичний | Унікальний ID worker. Він належить одному живому процесу: ніколи не використовуйте його для кількох запущених worker |
| `poll_timeout` | `35.0` | Тайм-аут long-poll у секундах |
| `max_concurrent_workflow_tasks` | `10` | Максимум паралельних завдань workflow |
| `max_concurrent_activity_tasks` | `10` | Максимум паралельних завдань activity |
| `shutdown_timeout` | `30.0` | Секунди drain активних завдань під час stop |
| `metrics` | recorder клієнта | Необов'язковий recorder лічильників/гістограм poll і завдань |
| `interceptors` | `()` | Упорядковані обгортки завдань для інструментування, трасування й політик |

Два значення `max_concurrent_*` оголошуються Server під час реєстрації й
відображаються в діагностиці допуску. Це локальна місткість worker.
Використовуйте серверні [ліміти допуску черг](/docs/polyglot/task-queue-admission),
якщо namespace, черга чи downstream група бюджету потребує жорсткого
спільного обмеження для кількох worker.

### Довідник API worker {#worker-api-reference}

| Метод | Результат | Призначення |
| --- | --- | --- |
| `await worker.run()` | `None` | Тривалий процес під systemd, Docker, Kubernetes чи оболонкою розробки. Реєструється раз і опитує workflow, activity та query до зупинки чи скасування. |
| `await worker.run_until(workflow_id=..., timeout=60.0, poll_interval=0.5)` | `WorkflowExecution` | Короткі тести й приклади одного workflow, який той самий процес має вести до термінального стану. |
| `await worker.stop()` | `None` | Кооперативне завершення процесу. Зупиняє нові poll і чекає активні завдання до `shutdown_timeout`. |

`run()` перевіряє сумісність Server перед poll. Worker вимагає відповідності
`control_plane.version`, `control_plane.request_contract`,
`worker_protocol.version`, `auth_composition_contract` підтримуваним версіям SDK.
Відсутній чи несумісний маніфест піднімає `RuntimeError` під час реєстрації,
щоб менеджер процесів одразу бачив неспроможність безпечно завершувати завдання.

`run_until()` використовує ту саму реєстрацію й dispatch, але опитує
послідовно та повертає остаточний `WorkflowExecution` названого workflow.
Піднімає `TimeoutError`, якщо workflow не термінальний після тайм-ауту.

Під час виконання завдань:

- невідомі типи workflow чи activity повертаються Server як помилки завдань,
  а не ховаються лише в локальних журналах
- `NonRetryableError` позначає помилку activity як неповторювану
- `ActivityCancelled` поширюється як результат скасування
- необроблені винятки activity є повторюваними помилками, якщо політика
  retry чи дедлайн Server не визначають іншого
- винятки query повертаються як `QueryFailed`

### Перехоплювачі worker {#worker-interceptors}

Передайте `interceptors=[...]` для трасування, метрик, журналу аудиту чи
локальних перевірок політики навколо завдань. Вони працюють у переданому
порядку: перший є зовнішньою обгорткою й має викликати `next` для продовження.

```python
from durable_workflow import (
    ActivityInterceptorContext,
    PassthroughWorkerInterceptor,
)

class AuditInterceptor(PassthroughWorkerInterceptor):
    async def execute_activity(self, context: ActivityInterceptorContext, next):
        print("activity started", context.activity_type, context.worker_id)
        return await next(context)

worker = Worker(
    client,
    task_queue="orders",
    workflows=[OrderWorkflow],
    activities=[charge_card],
    interceptors=[AuditInterceptor()],
)
```

| Hook | Поля контексту | Результат next |
| --- | --- | --- |
| `execute_workflow_task(context, next)` | `worker_id`, `task_queue`, `task` | Команди workflow або `None` |
| `execute_activity(context, next)` | `worker_id`, `task_queue`, `task`, `activity_type`, `args` | Декодований результат activity |
| `execute_query_task(context, next)` | `worker_id`, `task_queue`, `task` | Закодований рядок результату query |

Використовуйте `PassthroughWorkerInterceptor` як базовий клас для одного hook.
Реалізуйте `WorkerInterceptor` напряму, якщо перевірка типів має вимагати
наявності всіх hook.

### Worker sessions {#worker-sessions}

Використовуйте `WorkerSessionOptions`, коли послідовним віддаленим activity потрібен локальний ресурс одного worker. Приклад перевірено з Python SDK **2.9.0** і Server **2.11.0**; див. [вимоги версій для переносимої прив’язки](./portable-worker-affinity.md). Задавайте унікальний `job_id` для кожного запуску workflow, щоб новий запуск не використовував завершений ідентифікатор сесії.

Кеш нижче є тимчасовим. Кожна activity може відновити його з надійно збережених бізнес-вхідних даних, тому новий власник не залежить від пам’яті попереднього процесу:

```python
from durable_workflow import ActivityFailed, WorkerSessionOptions, activity, workflow

# Disposable process-local state. Rebuild it from durable business input.
documents = {}

def ensure_document(job_id):
    rebuilt = job_id not in documents
    if rebuilt:
        documents[job_id] = {"text": "document:" + job_id}
    return documents[job_id], rebuilt

@activity.defn(name="prepare_document")
async def prepare_document(job_id):
    document, rebuilt = ensure_document(job_id)
    return {"holder": activity.context().info.worker_id, "rebuilt": rebuilt}

@activity.defn(name="inspect_document")
async def inspect_document(job_id):
    document, rebuilt = ensure_document(job_id)
    return {"holder": activity.context().info.worker_id,
            "rebuilt": rebuilt, "text": document["text"]}

@workflow.defn(name="inspect_document_workflow")
class InspectDocumentWorkflow:
    def run(self, ctx, job_id):
        session = WorkerSessionOptions(
            session_id="documents:" + job_id,
            requirements=("fs:documents",),
            lease_seconds=5,
            ttl_seconds=60,
            max_concurrent_activities=1,
            allow_reacquire_after_failure=True,
        )
        options = dict(worker_session=session,
                       start_to_close_timeout=5,
                       schedule_to_start_timeout=12,
                       schedule_to_close_timeout=20,
                       retry_policy={"max_attempts": 1})
        try:
            prepared = yield ctx.schedule_activity("prepare_document", [job_id], **options)
            inspected = yield ctx.schedule_activity("inspect_document", [job_id], **options)
        except ActivityFailed as error:
            if error.activity_type not in {"prepare_document", "inspect_document"}:
                raise
            return {"status": "resource_unavailable", "job_id": job_id}
        return {"status": "inspected", "prepared": prepared, "inspected": inspected}
```

Зареєструйте обидві activity й оголосіть потрібну capability на worker:

```python
from durable_workflow import Worker

worker = Worker(
    client,
    task_queue="documents",
    workflows=[InspectDocumentWorkflow],
    activities=[prepare_document, inspect_document],
    capabilities=["fs:documents"],
)
await worker.run()
```

Запустіть `inspect_document_workflow` у task queue `documents`, передавши `[job_id]`. Перша activity ліниво отримує сесію; друга використовує того самого власника, доки lease дійсний. `max_concurrent_activities=1` обмежує одночасні activity в сесії. Маршрутизація черги й перевірки capability залишаються чинними. Короткі lease і таймаути демонструють обмежену поведінку; підбирайте їх для реальної роботи й надсилайте heartbeat задовго до завершення строку.

Після втрати власника або завершення lease параметр `allow_reacquire_after_failure=True` дозволяє іншому придатному worker отримати сесію повторно. Він має відновити локальний ресурс. Уже зафіксовані результати activity відтворюються, але незафіксовані ефекти можуть повторитися: використовуйте надійні ідентифікатори ресурсів та ідемпотентні зовнішні операції. Сесія не переносить пам’ять, файли чи відкриті дескриптори.

Явне закриття та завершення абсолютного TTL є остаточними для цього ідентифікатора сесії. Наступна activity не відкриє його повторно й може залишатися недопущеною, доки runtime не застосує налаштований таймаут. Нативний Server застосовує таймаути activity у власному циклі обслуговування, який увімкнено в опублікованому образі. Для PHP Server 2.x запускайте роль scheduler/maintenance з [рецепта розгортання PHP](https://github.com/durable-workflow/server/blob/2.11.8/docker-compose.published.yml); лише API-процесу PHP недостатньо для застосування таймаутів. Workflow обробляє остаточну помилку activity через `ActivityFailed` і повертає `resource_unavailable`; тоді застосунок може вибрати нову сесію й відновити ресурс із бізнес-вхідних даних. Приклад не обіцяє негайного винятку закритої сесії чи автоматичного відкриття завершеної сесії.

Для явного життєвого циклу власника використовуйте `worker.worker_session(options)` та методи `create()`, `renew()` і `close(reason)`. Коректне завершення worker закриває утримувані ним сесії. Див. [спільний контракт життєвого циклу](../features/worker-sessions.md#lifecycle).

## Журналювання {#logging}

SDK використовує стандартний модуль `logging` Python зі структурованими назвами:

| Назва logger | Записи |
|-------------|--------------|
| `durable_workflow.worker` | Реєстрація worker, poll, завершення завдань, помилки |
| `durable_workflow.workflow.replay` | Події replay workflow, без записів під час replay |

### Налаштування журналювання {#configuring-logging}

Задайте рівень журналювання в точці входу застосунку:

```python
import logging

# Show INFO-level worker events (registration, task completion)
logging.basicConfig(level=logging.INFO)

# Or configure specific loggers
logging.getLogger("durable_workflow.worker").setLevel(logging.DEBUG)
logging.getLogger("durable_workflow.workflow.replay").setLevel(logging.INFO)
```

### Рівні журналювання {#log-levels}

- **INFO:** реєстрація worker, початок/завершення завдань і завершення workflow
- **DEBUG:** детальні обрізані payload завдань, цикли poll
- **WARNING:** повторювані помилки, невдалі API виклики, невідомі типи workflow
- **ERROR:** неповторювані помилки, збої replay

### Журналювання з урахуванням replay {#replay-aware-logging}

У workflow використовуйте `ctx.logger` для журналювання з урахуванням replay:

```python
@workflow.defn(name="order_processor")
class OrderProcessor:
    def run(self, ctx, order_id: str):
        ctx.logger.info("Processing order %s", order_id)  # Only logs during execution, not replay
        result = yield ctx.schedule_activity("process_order", [order_id])
        ctx.logger.info("Order processed: %s", result)
        return result
```

Журнали **мовчать під час replay**, щоб уникати дублікатів під час відновлення
чи продовження workflow.

### Структуроване журналювання {#structured-logging}

Для структурованих журналів JSON задайте JSON formatter кореневого logger застосунку:

```python
import logging
import json

class JSONFormatter(logging.Formatter):
    def format(self, record):
        return json.dumps({
            "timestamp": self.formatTime(record),
            "level": record.levelname,
            "logger": record.name,
            "message": record.getMessage(),
        })

handler = logging.StreamHandler()
handler.setFormatter(JSONFormatter())
logging.getLogger("durable_workflow").addHandler(handler)
logging.getLogger("durable_workflow").setLevel(logging.INFO)
```

## Метрики {#metrics}

`Client(metrics=...)` і `Worker(metrics=...)` приймають recorder із двома методами:

```python
def increment(name: str, value: float = 1.0, tags: dict[str, str] | None = None) -> None: ...
def record(name: str, value: float, tags: dict[str, str] | None = None) -> None: ...
```

Типовий recorder не виконує дій, тому збір метрик не потребує налаштування.
Для тестів чи власних циклів експорту використовуйте `InMemoryMetrics`:

```python
from durable_workflow import Client, InMemoryMetrics, Worker

metrics = InMemoryMetrics()

async with Client("http://localhost:8080", token="secret", metrics=metrics) as client:
    worker = Worker(client, task_queue="default", workflows=[GreeterWorkflow], activities=[greet])
```

Для Prometheus встановіть необов'язкове доповнення й передайте `PrometheusMetrics`:

```bash
pip install 'durable-workflow[prometheus]'
```

```python
from durable_workflow import Client, PrometheusMetrics

metrics = PrometheusMetrics()
client = Client("http://localhost:8080", token="secret", metrics=metrics)
```

SDK записує:

| Метрика | Тип | Мітки |
|--------|------|------|
| `durable_workflow_client_requests` | Лічильник | `method`, `route`, `plane`, `status_code`, `outcome` |
| `durable_workflow_client_request_duration_seconds` | Гістограма | `method`, `route`, `plane`, `status_code`, `outcome` |
| `durable_workflow_worker_polls` | Лічильник | `task_kind`, `task_queue`, `outcome` |
| `durable_workflow_worker_poll_duration_seconds` | Гістограма | `task_kind`, `task_queue`, `outcome` |
| `durable_workflow_worker_tasks` | Лічильник | `task_kind`, `task_queue`, `outcome` |
| `durable_workflow_worker_task_duration_seconds` | Гістограма | `task_kind`, `task_queue`, `outcome` |

Окремої гістограми `durable_workflow_worker_task_schedule_to_start_seconds` немає у вибраному стабільному пакеті. Її [вихідний hook SDK](https://github.com/durable-workflow/sdk-python/pull/264) злитий, але не випущений. Публікація Server і перевірка встановленого пакета та експорту очікуються в [#188](https://github.com/durable-workflow/sdk-python/issues/188). Шість метрик вище не дають цього виміру. Поки що використовуйте [сигнали віку черги з посібника оператора](/docs/operator-operating-envelope#worker-and-sdk-telemetry).

## Розклади {#schedules-1}

Створюйте й керуйте запланованими workflow через клієнт:

```python
from durable_workflow import ScheduleSpec, ScheduleAction

# Create a schedule
handle = await client.create_schedule(
    schedule_id="hourly-report",
    spec=ScheduleSpec(cron_expressions=["0 * * * *"]),
    action=ScheduleAction(
        workflow_type="generate-report",
        task_queue="default",
        input=[{"format": "pdf"}],
    ),
    overlap_policy="skip",
    jitter_seconds=30,
)

# List all schedules
schedule_list = await client.list_schedules()

# Describe a schedule
desc = await handle.describe()
print(f"Next fire: {desc.next_fire_at}")
print(f"Total fires: {desc.fires_count}")

# Pause and resume
await handle.pause(note="maintenance window")
await handle.resume(note="maintenance complete")

# Trigger immediately
result = await handle.trigger()

# Backfill missed runs
backfill = await handle.backfill(
    start_time="2024-01-01T00:00:00Z",
    end_time="2024-01-02T00:00:00Z",
)

# Update the schedule
await handle.update(
    spec=ScheduleSpec(cron_expressions=["*/30 * * * *"]),
    note="Changed to every 30 minutes",
)

# Read the audit history stream (paused/resumed/triggered/updated events)
page = await handle.history(limit=100)
for event in page.events:
    print(event.sequence, event.event_type, event.recorded_at)
while page.has_more and page.next_cursor is not None:
    page = await handle.history(limit=100, after_sequence=page.next_cursor)
    for event in page.events:
        print(event.sequence, event.event_type, event.recorded_at)

# Or iterate every event without managing cursors
async for event in handle.iter_history():
    print(event.sequence, event.event_type)

# Delete the schedule (history survives the delete for audit)
await handle.delete()
```

## Синхронний клієнт {#synchronous-client}

Для скриптів, notebook і неасинхронних контекстів використовуйте синхронну обгортку:

<!-- docs-example id="python.sync-client" -->
```python
import uuid

from durable_workflow.sync import Client as SyncClient

client = SyncClient("http://localhost:8080", token="secret")
workflow_id = f"sync-greeting-{uuid.uuid4().hex}"

handle = client.start_workflow(
    workflow_type="greeter",
    task_queue="default",
    workflow_id=workflow_id,
    input=["world"],
)

execution = client.describe_workflow(workflow_id)
print(execution.status)
```

Синхронний клієнт відображає async API, але обгортає кожен виклик в `asyncio.run`.

## Обробка помилок {#error-handling}

SDK зіставляє коди помилок Server із типізованими винятками Python:

| Виняток | Умова |
|-----------|------|
| `WorkflowNotFound` | ID workflow не існує |
| `WorkflowAlreadyStarted` | Дублікат ID workflow з конфліктною політикою |
| `WorkflowFailed` | Виконання workflow завершилося помилкою |
| `WorkflowCancelled` | Workflow скасований, успадковує `BaseException`, а не `Exception` |
| `WorkflowTerminated` | Workflow примусово завершений |
| `ActivityCancelled` | Activity скасована під час виконання, успадковує `BaseException`, а не `Exception` |
| `ChildWorkflowFailed` | Дочірній workflow завершився помилкою |
| `QueryFailed` | Обробник query повернув помилку |
| `UpdateRejected` | Workflow відхилив update |
| `ScheduleNotFound` | ID schedule не існує |
| `ScheduleAlreadyExists` | Дублікат ID schedule |
| `NamespaceNotFound` | Namespace не існує |
| `InvalidArgument` | Неправильні параметри запиту |
| `Unauthorized` | Автентифікація не пройшла |
| `ServerError` | Server повернув неочікувану помилку |

<!-- docs-example id="python.duplicate-start-recovery" -->
```python
from durable_workflow import WorkflowNotFound, WorkflowAlreadyStarted

try:
    handle = await client.start_workflow(
        workflow_type="greeter",
        task_queue="default",
        workflow_id="existing-id",
        input=["world"],
    )
except WorkflowAlreadyStarted:
    handle = client.get_workflow_handle("existing-id")
except WorkflowNotFound:
    print("Workflow type not registered on any worker")
```

### Скасування навмисно не перехоплюється `except Exception` {#cancellation-is-intentionally-uncatchable-by-except-exception}

`WorkflowCancelled` і `ActivityCancelled` успадковують `BaseException`, а не
`Exception`. Загальний `except Exception:` усередині activity чи коду, що
чекає `client.get_result()`, їх **не перехопить**. Це навмисно: скасування
є результатом control-plane. Мовчазне поглинання в загальному catch могло
б дозволити activity повідомити успіх після запиту workflow зупинитися.

Якщо activity потребує локального очищення за скасування завдання,
перехопіть конкретний клас і підніміть виняток знову.
Це не відновлює закритий workflow для компенсації:

```python
from durable_workflow import ActivityCancelled, activity

@activity.defn(name="long_task")
async def long_task(items: list) -> dict:
    ctx = activity.context()
    try:
        for i, item in enumerate(items):
            await process(item)
            await ctx.heartbeat({"progress": i + 1})
        return {"done": True}
    except ActivityCancelled:
        await cleanup_partial_state()
        raise
```

Це відповідає прецедентам стандартної бібліотеки `asyncio.CancelledError` і `KeyboardInterrupt`.

## Тестування {#testing}

Автор має мати змогу тестувати workflow без Server чи worker.
Модуль `durable_workflow.testing` надає два способи:

- `WorkflowEnvironment` виконує workflow в одному процесі Python із
  зареєстрованими користувачем mock activity.
- `replay_history` і `replay_history_file` відтворюють збережену production
  історію проти поточного коду й піднімають виняток за недетермінізму.

Обидва способи використовують той самий механізм `durable_workflow.workflow.replay`,
що й worker, тому тест перевіряє таку саму поведінку replay, як у runtime.

### WorkflowEnvironment {#workflowenvironment}

`WorkflowEnvironment` виконує команди через зареєстровані mock та автоматично
створює timer, side effect і upsert атрибутів пошуку. Тестам не потрібні
справжній годинник, Redis чи Server.

```python
from durable_workflow import workflow
from durable_workflow.testing import WorkflowEnvironment

@workflow.defn(name="greeter")
class Greeter:
    def run(self, ctx, name: str):
        greeting = yield ctx.schedule_activity("greet", [name])
        return greeting


def test_greeter_returns_activity_result() -> None:
    env = WorkflowEnvironment()
    env.register_activity_result("greet", "hello, world")

    result = env.execute_workflow(Greeter, "world")

    assert result == "hello, world"
```

| Метод | Призначення |
| --- | --- |
| `register_activity_result(name, result)` | Повертає `result` для кожної activity `name`, якщо аргументи неважливі тесту. |
| `register_activity(name, fn)` | Викликає `fn(*arguments)` для кожної activity `name`, якщо mock залежить від аргументів чи має фіксувати виклики. |
| `register_child_workflow_result(workflow_type, result)` | Повертає `result` для дочірнього workflow типу `workflow_type`. |
| `signal(name, args=None, run=None)` | Ставить signal перед наступним replay. Harness додає `SignalReceived` і викликає `@workflow.signal`. `run=N` вибирає ланку `N` continue-as-new. |
| `register_workflow(workflow_cls)` | Реєструє додатковий клас за назвою. Потрібно для `continue_as_new(workflow_type=...)` з іншим типом. |
| `execute_workflow(workflow_cls, *args, run_id="test-run")` | Веде workflow до термінального стану й повертає результат. Продовжує ланцюг `continue_as_new` до останнього виконання. Піднімає `WorkflowFailed` за failed. |
| `runs` / `run_count` | Після `execute_workflow` надає `WorkflowRunRecord` кожної ланки (ввід, тип, історія, термінальна команда) для перевірки всього ланцюга. |

Harness явно повідомляє відсутні fixture:

- activity без зареєстрованого mock піднімає `KeyError`
- дочірній workflow без mock піднімає `KeyError`
- workflow без термінального стану за ліміту ітерацій (типово `1000`)
  піднімає `RuntimeError`

Передайте `iteration_limit=...` у `WorkflowEnvironment(...)` для workflow,
які правомірно потребують більше ітерацій.

#### Підміни activity як функції {#callable-activity-mocks}

Використовуйте `register_activity`, якщо mock має відповідати за
аргументами чи фіксувати виклики:

```python
def test_callable_mock_captures_arguments() -> None:
    captured: list[str] = []

    def record_greet(name: str) -> str:
        captured.append(name)
        return f"greeted:{name}"

    env = WorkflowEnvironment()
    env.register_activity("greet", record_greet)

    assert env.execute_workflow(Greeter, "alice") == "greeted:alice"
    assert captured == ["alice"]
```

#### Signal {#signals}

Signal, поставлені через `env.signal(...)`, доставляються перед наступною
ітерацією replay. Payload отримує ту саму обгортку `{codec, blob}`,
що й у runtime, і передається зареєстрованому обробнику `@workflow.signal`:

```python
@workflow.defn(name="approval")
class Approval:
    def __init__(self) -> None:
        self.approved_by: str | None = None

    @workflow.signal("approve")
    def on_approve(self, by: str) -> None:
        self.approved_by = by

    def run(self, ctx):
        yield ctx.schedule_activity("wait", [])
        return {"approved_by": self.approved_by}


def test_signal_is_delivered_before_run_returns() -> None:
    env = WorkflowEnvironment()
    env.register_activity_result("wait", None)
    env.signal("approve", ["alice"])

    result = env.execute_workflow(Approval)

    assert result == {"approved_by": "alice"}
```

#### Timer, побічні ефекти й атрибути пошуку {#timers-side-effects-and-search-attributes}

Harness автоматично створює відповідну подію історії для кожної команди,
тому workflow не блокується на реальному часі в тесті:

- `ctx.sleep(seconds)` → `TimerFired`
- `ctx.side_effect(...)` → `SideEffectRecorded`
- `ctx.upsert_search_attributes(...)` → `SearchAttributesUpserted`
- `workflow.version(...)` маркери → `VersionMarkerRecorded`

#### Ланцюги continue-as-new {#continue-as-new-chains}

Коли workflow повертає `ctx.continue_as_new(...)`, harness додає
`WorkflowContinuedAsNew` до завершуваного виконання, скидає історію й
починає нове з аргументами команди. `execute_workflow` повертає
термінальний результат останньої ланки.

```python
@workflow.defn(name="countdown")
class Countdown:
    def run(self, ctx, counter: int):
        yield ctx.schedule_activity("emit", [counter])
        if counter > 0:
            return ctx.continue_as_new(counter - 1)
        return {"final_counter": counter}


def test_chain_returns_final_run_result() -> None:
    env = WorkflowEnvironment()
    env.register_activity_result("emit", None)

    result = env.execute_workflow(Countdown, 3)

    assert result == {"final_counter": 0}
    assert env.run_count == 4
    assert [r.input for r in env.runs] == [[3], [2], [1], [0]]
```

Якщо ланцюг змінює тип workflow, спочатку зареєструйте наступний клас:

```python
@workflow.defn(name="stage-one")
class StageOne:
    def run(self, ctx):
        yield ctx.schedule_activity("stage_one", [])
        return ctx.continue_as_new(workflow_type="stage-two")


@workflow.defn(name="stage-two")
class StageTwo:
    def run(self, ctx):
        return (yield ctx.schedule_activity("stage_two", []))


def test_chain_can_switch_workflow_type() -> None:
    env = WorkflowEnvironment()
    env.register_workflow(StageTwo)
    env.register_activity_result("stage_one", None)
    env.register_activity_result("stage_two", "done")

    assert env.execute_workflow(StageOne) == "done"
    assert [r.workflow_type for r in env.runs] == ["stage-one", "stage-two"]
```

Направляйте signal конкретній ланці через `run=N`:

```python
env.signal("approve", ["alice"], run=2)  # delivered to the second run
```

Довжина ланцюга обмежена `continue_as_new_limit` (типово `50`).
Перевищення піднімає `RuntimeError` для виявлення нескінченних продовжень
замість безкінечного циклу. Для правомірно довшого ланцюга задайте
`WorkflowEnvironment(continue_as_new_limit=...)`.

#### Перевірка помилок {#failure-assertions}

Workflow, що піднімає виняток Python, повертає `WorkflowFailed`:

```python
import pytest
from durable_workflow.errors import WorkflowFailed

@workflow.defn(name="failing")
class Failing:
    def run(self, ctx):
        yield ctx.schedule_activity("step", [])
        raise RuntimeError("boom")


def test_workflow_failure_surfaces_as_workflow_failed() -> None:
    env = WorkflowEnvironment()
    env.register_activity_result("step", None)

    with pytest.raises(WorkflowFailed) as exc_info:
        env.execute_workflow(Failing)

    assert "boom" in str(exc_info.value)
```

### Перевірка відтворення історії виробничого середовища {#replay-testing-against-production-history}

Використовуйте `replay_history` для регресійної перевірки зміни коду
проти справжньої історії Server. Replayer виконує поточний код за
записаною послідовністю й піднімає виняток за команди, що відрізняється
від записаної. Це визначення помилки недетермінізму.

```python
from durable_workflow import Client
from durable_workflow.testing import replay_history

async with Client("http://localhost:8080") as client:
    history = await client.get_history("order-42", run_id="...")

replay_history(OrderWorkflow, history["events"], start_input=["order-42"])
```

Workflow, що раніше завершився, має завершитися при replay тієї самої
історії. Якщо код розходиться із записаною послідовністю (інший порядок
activity, вилучені гілки, змінені типи), `replay_history` піднімає виняток
для виявлення регресії в CI до production.

`replay_history_file` читає JSON файл однієї з двох форм: верхній список
подій чи словник із ключем `events`, що відповідає `get_history`:

```python
from durable_workflow.testing import replay_history_file

replay_history_file(
    OrderWorkflow,
    "tests/histories/order-42.json",
    start_input=["order-42"],
)
```

Обидві функції приймають необов'язкову підказку `payload_codec`.
Без неї використовується записаний тег історії. Явний чи записаний тег
має бути `avro`. `json`, невідомий чи відсутній тег надійного payload
відхиляється до декодування.

#### Відтворювач як клас {#class-based-replayer}

Для кількох типів workflow за один тест або вибору типу через збережену
подію `WorkflowStarted` використовуйте клас `Replayer`.
Зареєструйте всі класи заздалегідь і викличте `replay(...)` для кожної історії:

```python
from durable_workflow import Replayer, ReplayOutcome

replayer = Replayer(workflows=[OrderWorkflow, RefundWorkflow])

# Explicit type and input — equivalent to replay_history(OrderWorkflow, ...).
outcome: ReplayOutcome = replayer.replay(
    history["events"],
    start_input=["order-42"],
    workflow_type="order",
)

# Type and start input inferred from a WorkflowStarted event in the history.
outcome = replayer.replay(history)  # history may be an events list or a
                                    # dict with an "events" key

for command in outcome.commands:
    # Inspect commands the replayed workflow would have emitted next.
    ...
```

`Replayer(workflows=[...])` відхиляє порожній набір чи дублікати з `ValueError`.
`replay(...)` піднімає `ValueError` за незареєстрованого типу історії або
кількох зареєстрованих workflow без `workflow_type` викликача й без
події `WorkflowStarted` в історії.

`ReplayOutcome.commands` є тим самим списком команд, що й результат
`replay_history`. Клас дозволяє тестам використовувати одну реєстрацію
для багатьох історій.

### Довідник тестового середовища {#test-harness-reference}

| Символ | Призначення |
| --- | --- |
| `durable_workflow.testing.WorkflowEnvironment` | Тестовий harness у процесі для завершення workflow з mock activity й дочірніх workflow. |
| `durable_workflow.testing.replay_history(workflow_cls, events, start_input=None, *, run_id="", payload_codec=None)` | Replay послідовності подій проти поточного коду з винятком за недетермінізму. |
| `durable_workflow.testing.replay_history_file(workflow_cls, path, start_input=None, *, run_id="", payload_codec=None)` | Завантаження історії JSON із диска й replay. Приймає список подій чи словник `events`. |
| `durable_workflow.Replayer(*, workflows=[...])` | Replayer як клас. Реєструйте workflow, потім викликайте `replay(history, start_input=None, *, workflow_type=None, workflow_id=None, run_id="", payload_codec=None)` для історій. Визначає `workflow_type` і `start_input` з `WorkflowStarted` за наявності. |
| `durable_workflow.ReplayOutcome` | Dataclass результату `Replayer.replay` з `commands: list[Command]`, наступними командами відтвореного workflow. |
| `durable_workflow.errors.WorkflowFailed` | Виняток `execute_workflow` за завершення failed. |
| `durable_workflow.errors.WorkflowCancelled` | Термінальний стан скасованого workflow, успадковує `BaseException`. |
| `durable_workflow.errors.WorkflowTerminated` | Термінальний стан workflow, примусово завершеного Server, успадковує `BaseException`. |

## Кодек payload {#payload-codec}

<div
  data-public-payload-codec-contract="avro-only"
  data-payload-codec="avro"
  data-authority-manifest="https://durable-workflow.github.io/sdk-neutrality-contract.json"
  data-legacy-v1-import-drain="none">
  Кожен payload межі протоколу worker має тег кодека.
  Durable Workflow має один публічний кодек: <code data-payload-codec-field="codec">avro</code>.
  Python SDK відхиляє JSON, невідомі й нетеговані надійні payload
  замість вибору іншого декодера. Див. <a href="/docs/polyglot/avro-value-protocol/">протокол Avro Value</a>.
</div>

### Avro вбудовано {#avro-support-is-built-in}

Зафіксований артефакт SDK 2.0 встановлює `fastavro` як залежність runtime.
Тому `start_workflow`, `signal_workflow`, `query_workflow`, `update_workflow`,
кодування результату activity й дії schedule надсилають Avro payload
оптимізованим production шляхом. Додатковий codec пакет не потрібен.

### Обмеження декодування {#avro-decode-limits}

Починаючи з 2.52.0, SDK декодує кожен двійковий payload Avro, зокрема
результати клієнта, аргументи завдань worker, replay історії, а також захищені
й зовнішні payload, у межах обмежень, спільних для всіх SDK Durable Workflow.
Payload, що оголошує понад 1 048 576 значень (значення верхнього рівня, кожен
елемент масиву і кожен ключ і значення map рахуються по одному разу), або блок
масиву чи map, що оголошує більше елементів, ніж залишилося байтів, викликає
`AvroDecodeLimitExceeded` — `ValueError`, у якого `codec_error` дорівнює
`avro_value_limit_exceeded` або `avro_block_count_exceeds_input`. Масиви й map
із вкладеністю понад 1 024 рівні відхиляються як `invalid_payload_framing`.
Змініть обмеження для процесу через
`serializer.set_avro_decode_limits(AvroDecodeLimits(...))` або для одного
блоку коду через `serializer.avro_decode_limits(...)`. `max_depth` можна лише
зменшити, а нижчі обмеження також відхиляють значення, уже записані в історіях
workflow.

### Фіксовані типізовані значення {#fixed-typed-values}

SDK явно вибирає іменовані гілки спільної схеми `durable_workflow.protocol.Value`.
Значення не кодуються як JSON усередині Avro. Цілі й дробові числа,
рядки й байти, bool і цілі, списки й мапи залишаються різними між SDK.
Мережевий формат використовує Avro single-object і fingerprint схеми.
Невідомі fingerprint відхиляються з `unsupported_payload_schema`.

Кожна поверхня клієнта й worker працює наскрізно з типовим Avro:

- **Запуск, signal, query, update клієнта:** `start_workflow`, `signal_workflow`,
  `query_workflow`, `update_workflow` надсилають `payload_codec = "avro"`
  через фіксовану Value. Python клієнт може керувати workflow, які
  відтворюють PHP та інші SDK, і навпаки.
- **Worker activity:** Avro аргументи прозоро декодуються, а результати
  кодуються як Avro для спільної межі PHP, Python і майбутніх SDK.
- **Помилки activity:** `fail_activity_task(..., details=...)` надсилає
  `failure.details` як `{codec, blob}`. Server записує blob і
  `details_payload_codec`, зберігаючи незалежність діагностики від мови
  в експорті історії й оглядах спостережуваності.
- **Replay історії workflow:** Avro ввід запуску й події результату activity
  декодуються під час replay для участі Python workflow в Avro виконанні.
- **Завдання query workflow:** маршрутизовані query містять Avro аргументи
  workflow, query та історію replay. Результат повертається в Avro обгортці.

### Worker activity Python для виконання v2 {#running-a-python-activity-worker-against-a-v2-run}

Налаштування кодека не потрібне. SDK перевіряє `payload_codec` перед
декодуванням кожного отриманого завдання, приймає лише `avro`, виконує
activity й повертає Avro результат. Інший тег відхиляється з
`unsupported_payload_codec`. Worker не вгадує формат за вмістом.

### Типи, що зберігаються між Python і PHP {#types-that-round-trip-cleanly-across-python-and-php}

| Тип Python | Гілка Avro Value | Тип PHP |
|-------------|------|----------|
| `str` | `StringValue` | `string` |
| `bytes` | `BytesValue` | `AvroBinaryValue` |
| `int` | `LongValue` | `int` |
| `float` | `DoubleValue` | `float` |
| `bool` | `BooleanValue` | `bool` |
| `None` | `null` | `null` |
| `list` | `ArrayValue` | `array` (список) |
| `dict[str, ...]` | `MapValue` | `array` (мапа з рядковими ключами) |

### Типізовані значення activity {#typed-activity-values}

Вибраний стабільний SDK підтримує dataclass та enum на межах activity. Dataclass надсилається як мапа полів із рядковими ключами, а `Enum` як `.value`. Байти Avro збігаються з явними нейтральними значеннями.

| Межа | Опублікована поведінка з явним увімкненням |
| --- | --- |
| Аргументи activity | `@activity.defn(..., typed=True)` декодує позиційні аргументи за анотаціями параметрів. |
| Результати activity | `ctx.schedule_activity(..., result_type=T)` декодує завершений результат у yield workflow, зокрема в паралельних групах та `ctx.select(...)`. |
| Значення workflow, дочірніх workflow, client, signal, query, update та validator | Розширені адаптери [SDK #255](https://github.com/durable-workflow/sdk-python/pull/255) злиті, але не випущені. На цих межах зберігайте явне перетворення на нейтральні значення. |

Підтримувані анотації отримання: dataclass, `Enum` (також `IntEnum` і `StrEnum`), `Optional[T]` / `T | None`, `list[T]`, `dict[str, T]`, `str`, `int`, `float`, `bool`, `bytes` та `Any`. Інші анотації, зокрема об'єднання двох типів, відмінних від `None`, спричиняють `TypeError` під час оголошення чи виклику. Декодування залишається явним. `result_type` є локальним: його не надсилають, не порівнюють і не записують в історію. [Опублікований довідник SDK](https://github.com/durable-workflow/sdk-python/blob/2.14.1/docs/sdk-reference.md#typed-activity-values) пояснює типові значення, невідомі поля й `TypedValueError`.

Множини, кортежі та об'єкти datetime, UUID, Decimal, pydantic і attrs досі потребують явного адаптера до канонічних рядків, чисел, мап чи списків. Зміна цієї надійно збереженої форми змінює сумісність workflow.

## Запуск зі спільним Server {#running-against-a-shared-server}

[Quickstart](#quickstart) вище запускає локальний Server з опублікованим
образом Docker. У командному середовищі worker Python зазвичай
підключається до наявного Server (тестового, production чи спільного dev):

```python
from durable_workflow import Client

client = Client(
    "https://workflow.example.internal",
    control_token="team-orders-operator-token",
    worker_token="team-orders-worker-token",
    namespace="team-orders",
)
```

Задайте `namespace` орендаря, наданий команді спільним Server, та видані
для нього облікові дані. Namespace створює оператор Server.
Докладніше в [посібнику Server](/docs/polyglot/server).

Щоб не тримати URL, облікові дані й namespace у коді, задайте
[змінні середовища, спільні для всіх SDK](./sdk-environment.md), і створіть
клієнт через `Client.from_env()`. Для цього потрібен Python SDK 2.44.0 або новіший.
`EnvironmentConfig.from_env()` повертає розв'язані значення, зокрема task queue:

```python
from durable_workflow import Client, EnvironmentConfig, Worker

config = EnvironmentConfig.from_env()
async with Client.from_env() as client:
    worker = Worker(
        client,
        task_queue=config.task_queue or "orders",
        workflows=[OrderWorkflow],
    )
```

Аргументи, передані в `from_env()`, мають пріоритет над середовищем, а інші
іменовані аргументи передаються конструктору. `durable_workflow.sync.Client.from_env()`
робить те саме для синхронного клієнта. Пряме створення `Client(...)` не читає
середовище.

Не заміняйте URL адресою самостійного Server. Див.

## Сторінки списку workflow та історії {#workflow-list-and-history-pages}

Вибраний стабільний Python SDK надає ліниві ітератори `Client.iter_workflows`, `Client.iter_history` і `WorkflowHandle.iter_history`. Використовуйте `async for`, щоб читати запуски workflow або словники подій історії в порядку Server. Див. [приклади та довідник посторінкового обходу SDK](https://python.durable-workflow.com/sdk-reference/#whole-run-histories-and-workflow-lists) і [опублікований код клієнта](https://github.com/durable-workflow/sdk-python/blob/2.17.2/src/durable_workflow/client.py).

Кожен ітератор отримує одну сторінку за раз і не зберігає попередні сторінки результатів. Він проходить порожні сторінки з продовженням і завершується, коли продовження відсутнє, дорівнює `None` або порожнє. Зупинка ітерації не отримує наступні сторінки. Помилки HTTP, скасування, сторінки історії, чиє поле `events` не є списком словників, а також некоректні або циклічні продовження поширюються до викликача. Уже видані елементи не відкочуються, тому перерваний обхід слід вважати неповним.

Протягом обходу зберігайте незмінними namespace, фільтри та розмір сторінки. Історія також потребує тих самих явних `workflow_id` і `run_id`. Допоміжний метод handle відмовляє для handle без `run_id`. Зміна namespace відхиляється перед наступним запитом. Передайте `next_page_token`, щоб відновити обхід із непрозорого продовження того самого вибору. Не розбирайте, не змінюйте й не використовуйте його для інших фільтрів, namespace або run. Обхід списку workflow, який змінюється, не створює знімка.

Наявні виклики `await client.list_workflows(...)` і `await client.get_history(workflow_id, run_id, ...)` і далі повертають **одну сторінку**. Для ручного обходу передавайте отриманий `next_page_token` до наступного виклику й завершуйтеся, коли останній токен відсутній, null або порожній. Часткова сторінка або послідовність словників подій не є replay-bundle. Для офлайн-replay використовуйте `await client.export_history(workflow_id, run_id)` або `await handle.export_history()`.

[Перевірка пагінації зі встановленим SDK 2.17.2 / native Server 3.9.2](https://github.com/durable-workflow/sdk-python/pull/332#issuecomment-6877331165) охопила фільтровані списки, історію вибраного run, відновлення за непрозорим токеном, дострокове закриття та відмову при зміні namespace, з [незалежним підтвердженням](https://github.com/durable-workflow/sdk-python/pull/332#issuecomment-6877373099).
