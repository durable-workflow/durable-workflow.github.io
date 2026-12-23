---
sidebar_position: 21
title: Зовнішнє сховище payload
description: Тримайте великі закодовані payload поза історією workflow за допомогою політики сховища простору імен і автентифікованого транспорту, якими володіє Durable Workflow Server, і дізнайтеся, як Go, PHP, Python, Rust і TypeScript SDK завантажують і отримують їх.
tags:
  - payloads
  - storage
  - history
keywords:
  - зовнішнє сховище payload
  - великі payload
  - винесення payload
  - транспорт зовнішніх payload runtime
  - посилання на payload
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Зовнішнє сховище payload {#external-payload-storage}

Зовнішнє сховище payload тримає великі закодовані значення поза історією
workflow. Коли простір імен його вмикає, клієнт або worker завантажує
значення, більше за поріг простору імен, на Server, а історія містить на його
місці невелике посилання. Worker-и та клієнти отримують байти назад через
Server, коли їм потрібне значення.

Server володіє сховищем, його розташуванням, перевірками цілісності,
зберіганням і видаленням. SDK використовують свої звичайні URL Server,
простір імен і облікові дані; вони ніколи не отримують розташування сховища
чи облікових даних сховища.

Винесення не скасовує обмежень. Server і далі обмежує розмір кожного payload,
кожного запиту й загальний обсяг сховища кожного простору імен, а історія і
далі враховує кожне посилання.

## Що Server зберігає і що відхиляє {#what-the-server-stores-and-refuses}

### Політика простору імен {#namespace-policy}

Кожен простір імен має одну політику сховища: драйвер, ознаку ввімкнення,
`threshold_bytes` і необов'язкове розташування. `GET /api/cluster/info`
показує політику вибраного простору імен у
`namespace.external_payload_storage` зі `status`:

| Статус | Значення |
| --- | --- |
| `unconfigured` | Простір імен не має політики. Кожне значення залишається вбудованим. |
| `disabled` | Політика існує, але вимкнена. Наявні посилання залишаються доступними для читання. |
| `available` | Нові значення, більші за поріг, можна зберігати за посиланням. |
| `driver_unavailable` | Політика вказує драйвер, який цей Server не може використовувати. |

Server зберігає зовнішні payload драйвером `local` у каталозі файлової
системи. Політика, що вказує інший драйвер, відхиляється з
`422 development_external_storage_driver_unqualified`. Кожен процес Server,
що обслуговує простір імен, мусить мати доступ до каталогу, тож розгортанню з
кількома вузлами потрібне спільне сховище, змонтоване за тим самим шляхом.

Закодоване значення, розмір якого **більший за** `threshold_bytes`, іде до
сховища; значення, що дорівнює порогу або менше, залишається вбудованим. Без
порогу Server використовує своє обмеження payload. SDK також можуть зберігати
менше значення за посиланням, коли інакше запит перевищив би обмеження
запиту Server.

### Посилання {#the-reference}

Збережене значення замінюється конвертом посилання:

```json
{
  "codec": "avro",
  "external_payload": {
    "schema": "durable-workflow.v2.runtime-external-payload-reference.v1",
    "reference_id": "ep_01JFXQ5V8M3TQ2N6Z4R7B9C1DE",
    "codec": "avro",
    "size_bytes": 4194304,
    "sha256": "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
  }
}
```

Посилання не містить розташування. Байти — це UTF-8 байти рядка base64
`blob` конверта Avro, а `size_bytes` і `sha256` покривають саме ці байти.
Server відхиляє специфічний для провайдера конверт `external_storage` або
URI сховища в будь-якому слоті payload.

### Завантаження та отримання {#upload-and-fetch}

`POST /api/external-payloads/v1` завантажує байти, а
`GET /api/external-payloads/v1/{referenceId}` отримує їх. Обидва маршрути
приймають облікові дані worker, оператора або адміністратора і
`X-Namespace`, а також заголовки `X-Durable-Workflow-Payload-Codec`,
`X-Durable-Workflow-Payload-Size` і `X-Durable-Workflow-Payload-SHA256`.
Server:

- перевіряє заявлений розмір щодо свого максимуму, типово 64 MiB
  (`DW_EXTERNAL_PAYLOAD_MAX_BYTES`), перш ніж читати тіло;
- перевіряє фактичний розмір і SHA-256, перш ніж зафіксувати посилання, і
  повертає те саме посилання для тих самих байтів у тому самому просторі
  імен;
- прив'язує кожен пошук до автентифікованого простору імен, тож посилання з
  іншого простору імен не знаходиться, і його існування не розкривається;
- ще раз перевіряє збережені байти, перш ніж їх повернути;
- дає завантаженню закінчитися, якщо жоден стан workflow не заявить на нього
  права протягом вікна покинутих завантажень, типово 3 600 секунд
  (`DW_EXTERNAL_PAYLOAD_UPLOAD_EXPIRY`). Перший прийнятий запит, що зберігає
  посилання, заявляє на нього права, і заявлене посилання живе стільки ж,
  скільки стан workflow, який його містить;
- застосовує квоти простору імен на байти й об'єкти, коли їх налаштовано.

Саме лише володіння ID посилання не надає доступу, а маршруту видалення для
клієнтів немає.

| Статус | Причина | Що робити |
| --- | --- | --- |
| `401`, `403` | `external_payload_unauthorized` | Виправте облікові дані, роль або простір імен. |
| `404` | `external_payload_not_found`, `namespace_not_found` | Відновіть об'єкт або виправте посилання чи простір імен. Ніколи не декодуйте відсутнє значення як `null`. |
| `409`, `422` | `external_payload_integrity_mismatch`, `external_payload_completion_conflict` та інші причини, пов'язані з посиланням | Виправте заявлені розмір, хеш або кодек. Не повторюйте завершення з вигаданою ідентичністю task. |
| `410` | `external_payload_expired` | На завантаження не заявили права вчасно. Завантажте його знову. |
| `413` | `external_payload_oversized` | Зменште закодоване значення. |
| `415` | `external_payload_unsupported` | Надсилайте `application/octet-stream` і кодек `avro`. |
| `424` | `external_payload_storage_access_denied` | Сховище відмовило в доступі самому Server. Надайте користувачу Server доступ до каталогу на читання й запис; повторна спроба раніше не допоможе. |
| `429` | `external_payload_namespace_bytes_exhausted`, `external_payload_namespace_objects_exhausted`, `external_payload_completion_budget_exhausted` | Звільніть місце, потім повторіть у межах бюджету початкової операції. |
| `503` | `external_payload_unavailable`, `external_payload_namespace_quota_unavailable`, `storage_pressure`, `storage_admission_unavailable` | Відновіть сховище або дочекайтеся допуску до сховища, потім повторіть. |

Повний контракт, версія 2, опубліковано як
[`external-payload-transport.openapi.yaml`](/platform-protocol-specs/external-payload-transport.openapi.yaml).
Див. [Транспорт зовнішніх payload runtime](../polyglot/server-api-reference.md#runtime-external-payload-transport),
де є приклад завантаження й отримання через `curl`.

### Де з'являються посилання {#where-references-appear}

Посилання можуть містити payload workflow, activity, дочірнього workflow,
signal, query, update, побічного ефекту, розкладу, потоку й результату. Опис
workflow зберігає повні `input_envelope` і `output_envelope`, але його
декодоване `input` або `output` дорівнює `null` для значення, завеликого для
показу; `payload_previews.input_omitted` і `output_omitted` дозволяють
відрізнити це від справжнього `null`. Читайте повне значення через SDK або
маршрут отримання.

## Налаштування простору імен {#configuring-a-namespace}

Адміністратор вмикає сховище для простору імен через
`PUT /api/namespaces/{namespace}/external-storage` або CLI. Цей приклад
зберігає значення, більші за 256 KiB, у змонтованому каталозі:

```bash
dw namespace:set-storage-driver billing local \
  --uri=file:///var/lib/durable-workflow/payloads/billing \
  --threshold-bytes=262144
dw storage:test --namespace=billing --json
```

Без `--uri` Server використовує `storage/app/external-payloads/<namespace>` у
своєму робочому каталозі. `dw storage:test` записує, читає, перевіряє й видаляє
малий і великий тестові payload через політику та повідомляє крок, що завершився
невдачею. Він перевіряє шлях сховища, а не виконання workflow у кожному SDK чи
відновлення з резервної копії. Крім того, він тестує лише той вузол, який
відповідає, тому проходить, навіть коли ваші вузли не мають спільного тому. Див.
[Кілька Server](../deployment.md#small-clustered-deployments).

Вимкнення політики залишає наявні посилання доступними для читання. Якщо
спрямувати політику на новий каталог, нові об'єкти потраплятимуть туди, а
наявні об'єкти залишаться в каталозі, у який їх записано; тримайте кожен
каталог, що ще містить об'єкти, змонтованим, доки ці об'єкти не буде
звільнено. Відсутній каталог відповідає
`external_payload_storage_binding_unavailable`. Див.
[Простір імен і сховище](../polyglot/server-api-reference.md#namespace-and-storage)
і [команди CLI для просторів імен і сховища](../polyglot/cli-reference.md#namespace-set-storage-driver).

## Використання з SDK {#use-it-from-an-sdk}

Код workflow та activity ніколи не бачить посилання: SDK отримує й перевіряє
байти, перш ніж декодувати значення. SDK відрізняються тим, коли вони
завантажують дані.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package payloads

import (
	"go.durable-workflow.com/sdk/client"
	"go.durable-workflow.com/sdk/worker"
)

func newClient(endpoint, token string) (*client.Client, error) {
	return client.New(client.Config{Endpoint: endpoint, Token: token, OffloadLargePayloads: true})
}

func newWorker(registry *worker.Registry, endpoint, token string) *worker.Worker {
	return worker.New(registry, worker.Config{
		Endpoint:             endpoint,
		Token:                token,
		TaskQueue:            "billing",
		OffloadLargePayloads: true,
	})
}
```

Go worker-и та `Handle.Result` завжди отримують дані за посиланнями.
Завантаження вмикається явно: `client.Config.OffloadLargePayloads` зберігає
великі вхідні дані старту, signal, query та update, а
`worker.Config.OffloadLargePayloads` зберігає великі результати activity та
workflow (а починаючи з 1.8.0 на Native 3.58.0 або новішому — також результати
update і побічних ефектів). Без цього клієнт завантажує вхідні дані, лише коли
ви викликаєте `Offload` для підготовленого signal або update. Див. [Зовнішнє
сховище payload](https://go.durable-workflow.com/sdk/client/#Config) у
документації Go.

</TabItem>
<TabItem value="php" label="PHP">

PHP `Client` і `Worker` автоматично завантажують і отримують дані щоразу, коли
сховище простору імен має статус `available`; налаштовувати нічого не
потрібно. Вони читають політику з `GET /api/cluster/info`, завантажують
значення, більші за поріг або такі, що потрібні, щоб запит умістився в
обмеження, і тримають завантаження worker у межах оренди task.

</TabItem>
<TabItem value="python" label="Python">

Python `Client` і `Worker` автоматично завантажують і отримують дані щоразу,
коли сховище простору імен має статус `available`; налаштовувати нічого не
потрібно. Допоміжні засоби `ExternalStorageDriver` у пакеті записують у
сховище, яким володіє застосунок, і Server відхиляє конверти, які вони
створюють. Див.
[Зовнішнє сховище payload](https://python.durable-workflow.com/guides/values/#large-values) у
документації Python SDK.

</TabItem>
<TabItem value="rust" label="Rust">

Rust `Client` і `Worker` автоматично завантажують і отримують дані щоразу, коли
сховище простору імен має статус `available`; налаштовувати нічого не
потрібно. Вони періодично оновлюють виявлену політику й тримають
завантаження worker у межах оренди task.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="payload-offload.ts"
import { Client } from '@durable-workflow/sdk/client';
import { Worker } from '@durable-workflow/sdk/worker';

export const client = new Client({
  endpoint: 'http://localhost:8080',
  token: process.env.DW_OPERATOR_TOKEN,
  externalPayloads: { offload: true },
});

export const worker = new Worker({
  endpoint: 'http://localhost:8080',
  token: process.env.DW_WORKER_TOKEN,
  taskQueue: 'billing',
  externalPayloads: { offload: true },
});
```

Клієнти й worker-и TypeScript завжди отримують дані за посиланнями.
Завантаження вмикається явно: `externalPayloads: { offload: true }` дотримується
порогу простору імен, а `thresholdBytes` задає нижчий поріг. Запит, який не
можна надіслати, відхиляється з `external_payload_oversized`,
`payload_too_large` або `external_payload_unavailable`; він ніколи не
повертається до вбудованих значень.

</TabItem>
</Tabs>

Елементи [потоків workflow](../polyglot/workflow-streams.md) відрізняються:
Python SDK розв'язує їхні посилання своїм налаштованим драйвером сховища, тоді
як Go, PHP і Rust SDK повертають їх як непрозорі посилання.

## Вибір порогу {#choose-a-threshold}

Поріг застосовується до закодованих байтів, а не до розміру початкового файлу
чи JSON. Залишайте запас під обмеженнями payload і запиту Server, а
обмеження, які використовують SDK, читайте з `limits.max_payload_bytes` у
виявленому транспорті. Дуже низький поріг додає завантаження та збережений
об'єкт для малих значень. Див.
[Структурні обмеження](../constraints/structural-limits.md#payload-size).

## Межа довіри під час декодування {#decode-trust-boundary}

Зберігання й декодування розділені. Server зберігає закодовані байти, але
будь-який worker, клієнт або інструмент експорту, що їх декодує, бачить
значення застосунку. Хеші й розміри доводять цілісність, а не
конфіденційність. Щоб значення залишалися нечитабельними поза вашими
worker-ами, використовуйте [захист payload](../polyglot/payload-protection.md),
який шифрує значення до завантаження.

## Replay, зберігання й очищення {#replay-retention-and-cleanup}

- **Replay.** Worker декодує збережене значення лише після того, як отримає й
  перевірить байти. Відсутній або змінений об'єкт призводить до невдачі task;
  його ніколи не замінюють на `null`.
- **Зберігання.** Історія workflow, розклади, update, елементи потоків і стан
  activity володіють своїми посиланнями. Коли політика зберігання очищує
  запуск, Server звільняє його посилання й видаляє об'єкт, щойно його більше
  не утримує ніщо в жодному просторі імен. Видалення виконується після
  фіксації очищення, тож збій сховища залишає видалення відкладеним до
  пізнішого проходу. `GET /api/system/external-payload-cleanup` показує
  чергу, а `POST /api/system/external-payload-cleanup/pass` запускає прохід.
- **Кеші.** Кеші отриманих байтів у SDK обмежені. Витіснення запису з кешу
  ніколи не видаляє об'єкт.
- **Експорт історії.** Експорт зберігає посилання, а не байти, тож його
  контрольна сума не доводить, що об'єкти ще існують.
  `dw workflow:history-archive` копіює кожен об'єкт, на який є посилання, під
  утриманням резервної копії в
  [самодостатній перевірений архів](../polyglot/cli-reference.md#workflow-history-archive).
  Див. [Зберігання та архівування](../retention.md#export-before-pruning).
- **Redrive.** [Redrive](../failures-and-recovery.md#redrive) відхиляє запуск,
  повторно використані результати або вхідні дані якого зберігаються в
  зовнішньому сховищі.
- **Резервні копії.** Точці відновлення потрібні база даних і кожен каталог
  сховища разом.

## Див. також {#see-also}

- [Передавання даних](../defining-workflows/passing-data.md)
- [Структурні обмеження: розмір payload](../constraints/structural-limits.md#payload-size)
- [Server API: транспорт зовнішніх payload runtime](../polyglot/server-api-reference.md#runtime-external-payload-transport)
- [Захист payload](../polyglot/payload-protection.md)
