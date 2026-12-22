---
sidebar_position: 13
title: Як дізнатися, що підтримує Server
description: Запитайте запущений Durable Workflow Server, що він підтримує, і прочитайте відповідь на реєстрацію замість того, щоб порівнювати номери версій.
tags:
  - server
  - agents
  - compatibility
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Як дізнатися, що підтримує Server {#discover-what-a-server-supports}

Якщо вашому інструменту, скрипту чи агенту потрібно знати, чи підтримує Server
певну можливість, запитайте сам Server. Не виводьте це з таблиць версій у цій
документації. Вони кажуть, який реліз установити. Вони не можуть сказати, який
реліз запущено і як налаштовано його namespace.

Прочитати треба дві відповіді:

1. `GET /api/cluster/info` каже, що пропонує Server.
2. Відповідь на реєстрацію worker каже, що може використовувати цей worker.

## Запитайте Server {#ask-the-server}

Прочитати `GET /api/cluster/info` можна з будь-яким токеном worker, viewer,
operator або admin:

```bash
curl -sS "$DURABLE_WORKFLOW_SERVER_URL/api/cluster/info" \
  -H "Authorization: Bearer $DURABLE_WORKFLOW_AUTH_TOKEN" \
  -H "X-Namespace: default" \
  | jq '{
    control_plane: .control_plane.version,
    worker_protocol: .worker_protocol.version,
    signal_with_start: .capabilities.signal_with_start,
    timeout_cleanup: .worker_protocol.server_capabilities.timeout_cleanup,
    payload_storage: .namespace.external_payload_storage.status,
    max_payload_bytes: .limits.max_payload_bytes
  }'
```

Server 3.73.0 відповідає:

```json
{
  "control_plane": "2",
  "worker_protocol": "1.20",
  "signal_with_start": true,
  "timeout_cleanup": {
    "supported": true,
    "version": 1
  },
  "payload_storage": "available",
  "max_payload_bytes": 2097152
}
```

`dw server:info --output=json` виводить той самий документ.

| Питання | Де дивитися |
| --- | --- |
| Чи можу я викликати API? | `control_plane.version` |
| Яку версію worker-протоколу він підтримує? | `worker_protocol.version` |
| Чи має він певну можливість для клієнта або оператора? | `capabilities` |
| Чи має він певну можливість для workflow або worker? | `worker_protocol.server_capabilities` |
| Чи існує мій namespace і чи може він зберігати великі payload? | `namespace` |
| Наскільки великим може бути запит? | `limits` |

## Вирішуйте за відповіддю {#decide-from-the-answer}

- **Вважайте відсутній запис або `false` непідтримуваним.** Старіший Server не
  згадує можливостей, про які не знає.
- **Очікуйте різних форм.** Запис може бути `true`, об’єктом із
  `"supported": true`, списком або номером версії.
- **Не вирішуйте за номером релізу.** `version` каже, яку збірку запущено.
  `supported_sdk_versions` перелічує релізи SDK, на які розраховує Server, але чи
  може клієнт під’єднатися, визначають версії протоколів.
- **Запитайте знову після оновлення.** Поки вузли замінюються, дві відповіді можуть
  надійти від різних релізів. `server_id` і `version` кажуть, який вузол відповів.

Ця перевірка зупиняється, перш ніж використати можливість, якої Server не має:

<Tabs groupId="sdk">
<TabItem value="go" label="Go">

```go
info, err := c.ClusterInfo(context.Background())
if err != nil {
	log.Fatal(err)
}
if !info.HasCapability("signal_with_start") {
	log.Fatal("this Server has no signal-with-start")
}
```

Для `ClusterInfo` потрібен Go SDK 1.21.0 або новіший.

</TabItem>
<TabItem value="php" label="PHP">

```php
$info = $client->clusterInfo();
if (! ($info->capabilities['signal_with_start'] ?? false)) {
    throw new RuntimeException('This Server has no signal-with-start.');
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
info = await client.get_cluster_info()
if info["capabilities"].get("signal_with_start") is not True:
    raise SystemExit("This Server has no signal-with-start.")
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
let info = client.cluster_info().await?;
if info["capabilities"]["signal_with_start"] != true {
    return Err("this Server has no signal-with-start".into());
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```typescript
const response = await fetch(`${process.env.DURABLE_WORKFLOW_SERVER_URL}/api/cluster/info`, {
  headers: {
    Authorization: `Bearer ${process.env.DURABLE_WORKFLOW_AUTH_TOKEN}`,
    'X-Namespace': 'default',
  },
});
if (!response.ok) throw new Error(`Discovery failed with ${response.status}`);
const info = (await response.json()) as { capabilities: Record<string, unknown> };
if (info.capabilities.signal_with_start !== true) {
  throw new Error('This Server has no signal-with-start.');
}
```

Клієнт TypeScript не має методу виявлення, тому цей приклад викликає API.

</TabItem>
</Tabs>

## Прочитайте відповідь на реєстрацію {#read-the-registration-reply}

Якщо ви використовуєте worker на SDK, SDK робить це за вас. Читайте цей розділ,
якщо пишете власний worker.

Worker реєструється через `POST /api/worker/register`. Відповідь має власний
`server_capabilities`, який перелічує те, що може використовувати ця реєстрація.
Надалі спирайтеся на цей перелік, бо він може бути коротшим за той, що в
`/api/cluster/info`. Наприклад, Server 3.73.0 наводить `workflow_task_turns` у
`/api/cluster/info`, але не включає його у відповідь worker, який реєструється з
протоколом `1.20`.

Про те, як worker просить більше і як подальші відповіді скорочують перелік до
дайджесту, див. [Виявлення можливостей](./worker-protocol.md#capability-discovery).

## Якщо Server відмовляє {#if-the-server-refuses}

Невідповідність версій — це `400`, у якому названо потрібну версію:

| `reason` | Значення |
| --- | --- |
| `missing_control_plane_version` | Надішліть `X-Durable-Workflow-Control-Plane-Version` з версією із `supported_version`. |
| `unsupported_control_plane_version` | Server не підтримує версію, яку ви надіслали. |
| `unsupported_protocol_version` | Worker запросив версію протоколу, якої Server не приймає. |

Поле `remediation` каже, що змінити. Не повторюйте той самий запит.

## Коли користуватися таблицями версій {#when-to-use-the-version-tables}

Server не може сказати, що вміє ваш SDK. Користуйтеся
[Індексом можливостей](../capabilities.md), щоб вибрати реліз SDK, і сторінкою
[Сумісність версій](../compatibility.md), щоб спланувати оновлення. Коли Server уже
запущено, орієнтуйтеся на його власну відповідь.

## Див. також {#see-also}

- [Довідник API Server](./server-api-reference.md#discovery-and-health)
- [Робочий цикл агента](../agent-operating-loop.md)
- [Контрольний список для кількох вузлів](../multi-node-checklist.md)
