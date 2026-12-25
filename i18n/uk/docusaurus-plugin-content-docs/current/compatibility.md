---
sidebar_position: 17
title: Які версії працюють разом
description: Поточні версії Server, команди dw і п'яти SDK, що може змінити новий випуск і як програма може запитати Server, що він підтримує.
tags:
  - compatibility
  - operations
keywords:
  - сумісність версій
  - підтримувані версії
  - семантичне версіонування
  - інформація про кластер
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Які версії працюють разом {#version-compatibility}

## Поточні версії {#last-qualified-reproducible-tuple}

Ці версії ми перевірили разом. Кожен компонент має власний номер версії, тому
вони різні.

| Компонент | Версія | Встановлення |
|-----------|-------------------|------------------|
| Server | `%%artifact.serverVersion%%` | `%%artifact.serverDockerHubImage%%` |
| Helm-чарт | `%%artifact.helmChartVersion%%` | `%%artifact.helmChartInstallIdentity%%` |
| CLI | `%%artifact.cliVersion%%` | `%%artifact.cliInstallerEnv%%` |
| Go SDK | `%%artifact.goModuleVersion%%` | `%%artifact.goModulePin%%` |
| PHP SDK | `%%artifact.phpSdkVersion%%` | `%%artifact.phpSdkComposerPackage%%` |
| Python SDK | `%%artifact.pythonSdkVersion%%` | `%%artifact.pythonPackagePin%%` |
| Rust SDK | `%%artifact.rustSdkVersion%%` | `%%artifact.rustCargoRequirement%%` |
| TypeScript SDK | `%%artifact.typescriptSdkVersion%%` | `%%artifact.typescriptPackagePin%%` |

Той самий список для програм: [`stable-releases.json`](/stable-releases.json).

## Чи потрібно оновлювати все одразу? {#runtime-protocol-compatibility}

Ні. **Спочатку оновіть Server,** а потім worker-и й клієнтів, коли вам буде
зручно.

**Server 3.77.1 потребує нових worker-ів:** Go 1.27.0, PHP 3.70.0, Python 2.64.0,
Rust 6.17.0, TypeScript 0.7.0 або новіших. Зупиніть старі worker-и, оновіть
Server і запустіть нові worker-и. Тим часом workflow чекають. Старіший worker Server
відхиляє з `worker_sdk_too_old`.

- **Старіший SDK працює з новішим Server,** крім цих worker-ів.
- **Новіший SDK працює зі старішим Server,** доки ви не використовуєте функцію,
  якої цей Server не має. Інакше SDK зупиняється з помилкою, яка її називає.
- **Server, занадто старий або занадто новий для SDK,** відхиляє його ще на
  старті з `unsupported_protocol_version`, а не посеред workflow.

Функції перелічено на сторінці [Що підтримує кожен SDK](./capabilities.md),
а кроки описано на сторінці [Розгортання worker-ів і Server без
зупинки](./polyglot/worker-build-id-rollout.md).

### Після Server 3.79.0 оновіть і worker-и {#after-server-3-79}

До нього належать версії Go 1.28.0, PHP 3.71.0, Python 2.65.0, Rust 6.18.0 і
TypeScript 0.8.0.

- **Перш ніж оновлювати worker-и:** скасований workflow тепер скасовує й дочірній workflow, на який
  він чекає. Якщо дочірній workflow має працювати далі,
  [спершу задайте `abandon`](./features/child-workflows.md#child-cancellation-policy).
- **Оновіть усі worker-и черги завдань,** один за одним. Старіший worker не може продовжити кожен
  workflow, який продовжив новий. Такий workflow чекає на новий worker.
- **Деякі workflow стоять відтоді, як скасували область.** В їхній історії є
  `CancellationScopeRequested`, але немає `CancellationScopeDelivered`. З Go і TypeScript вони
  продовжаться, щойно Server матиме 3.79.0. З PHP, Python і Rust нова версія потрібна
  і їхнім worker-ам.

## Що може змінити випуск {#release-rules}

| Випуск | Наприклад | Може |
| --- | --- | --- |
| Patch | з 3.75.0 на 3.75.1 | Виправити помилки |
| Minor | з 3.75 на 3.76 | Додати функції, поля й налаштування. Для Server може знадобитися [оновлення схеми](./deployment.md#upgrading), і про це сказано в примітках до випуску |
| Major | з 3 на 4 | Вилучити або змінити те, чим ви користуєтеся. Кроки описано в примітках до випуску |

- **Відкриті workflow продовжуються після оновлення до наступної minor-версії.** Якщо
  запуски лишаються відкритими довше, прочитайте
  [Workflow, які чекають місяцями](./deployment.md#long-waits).
- **Ігноруйте невідомі вам поля** у виводі `dw --json` та API. Minor-випуски
  додають нові.
- **Не покладайтеся на поля з позначкою `diagnostic_only`.** Вони можуть
  змінитися будь-коли.

Повні правила для програм містить
[`compatibility-contract.json`](/compatibility-contract.json).

## Запитайте Server, що він підтримує {#ask-the-server}

Якщо ваша програма має працювати з різними Server, запитуйте сам Server. Не
робіть висновків за номером версії.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
info, err := c.ClusterInfo(context.Background())
if err != nil {
	log.Fatal(err)
}
if !info.HasCapability("signal_with_start") {
	log.Fatal("this Server has no signal-with-start")
}
```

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

</TabItem>
</Tabs>

- `dw server:info --json` виводить усю відповідь.
- **Функції для клієнтів** містяться в `capabilities`, **функції для worker-ів**
  у `worker_protocol.server_capabilities`, а **розміри** в `limits`.
- Функції немає, якщо її запис дорівнює `false` або відсутній. Запис також може
  бути об'єктом із `"supported": true`.
- Після оновлення запитайте ще раз.

Якщо ви пишете власний worker, прочитайте також [Виявлення
можливостей](./polyglot/worker-protocol.md#capability-discovery).

### Коли Server відхиляє версію {#if-the-server-refuses}

| Причина | Що робити |
| --- | --- |
| `missing_control_plane_version` | Надішліть заголовок `X-Durable-Workflow-Control-Plane-Version` із версією з `supported_version` |
| `unsupported_control_plane_version` | Використайте клієнт, який підтримує цю версію |
| `unsupported_protocol_version` | Оновіть SDK worker-а або Server |
| `worker_sdk_too_old` | Оновіть SDK worker-а до версії з повідомлення |
