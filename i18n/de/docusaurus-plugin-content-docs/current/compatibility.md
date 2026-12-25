---
sidebar_position: 17
title: Welche Versionen zusammenpassen
description: Die aktuellen Versionen des Servers, des Befehls dw und der fünf SDKs, was ein Release ändern darf und wie ein Programm einen Server fragt, was er unterstützt.
tags:
  - compatibility
  - operations
keywords:
  - Versionskompatibilität
  - unterstützte Versionen
  - semantische Versionierung
  - Cluster-Info
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Welche Versionen zusammenpassen {#version-compatibility}

## Aktuelle Versionen {#last-qualified-reproducible-tuple}

Diese Versionen haben wir zusammen getestet. Jede Komponente hat ihre eigene
Versionsnummer, deshalb unterscheiden sie sich.

| Komponente | Version | Installation |
|-----------|-------------------|------------------|
| Server | `%%artifact.serverVersion%%` | `%%artifact.serverDockerHubImage%%` |
| Helm-Chart | `%%artifact.helmChartVersion%%` | `%%artifact.helmChartInstallIdentity%%` |
| CLI | `%%artifact.cliVersion%%` | `%%artifact.cliInstallerEnv%%` |
| Go-SDK | `%%artifact.goModuleVersion%%` | `%%artifact.goModulePin%%` |
| PHP-SDK | `%%artifact.phpSdkVersion%%` | `%%artifact.phpSdkComposerPackage%%` |
| Python-SDK | `%%artifact.pythonSdkVersion%%` | `%%artifact.pythonPackagePin%%` |
| Rust-SDK | `%%artifact.rustSdkVersion%%` | `%%artifact.rustCargoRequirement%%` |
| TypeScript-SDK | `%%artifact.typescriptSdkVersion%%` | `%%artifact.typescriptPackagePin%%` |

Dieselbe Liste für Programme: [`stable-releases.json`](/stable-releases.json).

## Muss ich alles auf einmal aktualisieren? {#runtime-protocol-compatibility}

Nein. **Aktualisieren Sie zuerst den Server** und danach die Worker und Clients,
wann es Ihnen passt.

**Server 3.77.1 braucht neue Worker:** Go 1.27.0, PHP 3.70.0, Python 2.64.0,
Rust 6.17.0, TypeScript 0.7.0 oder neuer. Stoppen Sie die alten Worker,
aktualisieren Sie den Server und starten Sie die neuen Worker. Dazwischen warten die
Workflows. Einen älteren Worker weist der Server mit `worker_sdk_too_old` ab.

- **Ein älteres SDK funktioniert mit einem neueren Server,** abgesehen von diesen
  Workern.
- **Ein neueres SDK funktioniert mit einem älteren Server,** solange Sie keine
  Funktion verwenden, die dieser Server nicht hat. Sonst bricht das SDK mit
  einem Fehler ab, der die Funktion nennt.
- **Ein Server, der für ein SDK zu alt oder zu neu ist,** weist es gleich beim
  Start mit `unsupported_protocol_version` ab und nicht mitten in einem
  Workflow.

Die Funktionen stehen unter [Was jedes SDK unterstützt](./capabilities.md), die
einzelnen Schritte in [Worker und Server ohne Unterbrechung
bereitstellen](./polyglot/worker-build-id-rollout.md).

### Nach Server 3.79.0 auch die Worker aktualisieren {#after-server-3-79}

Dazu gehören die Versionen Go 1.28.0, PHP 3.71.0, Python 2.65.0, Rust 6.18.0 und
TypeScript 0.8.0.

- **Bevor Sie die Worker aktualisieren:** Ein abgebrochener Workflow bricht jetzt auch den
  Kind-Workflow ab, auf den er wartet. Soll ein Kind weiterlaufen,
  [setzen Sie vorher `abandon`](./features/child-workflows.md#child-cancellation-policy).
- **Aktualisieren Sie alle Worker einer Task-Queue,** einen nach dem anderen. Ein älterer Worker
  kann nicht jeden Workflow fortsetzen, den ein neuer fortgesetzt hat. Ein solcher Workflow
  wartet auf einen neuen Worker.
- **Manche Workflows stehen still, seit sie einen Bereich abgebrochen haben.** Ihre Historie hat
  `CancellationScopeRequested`, aber kein `CancellationScopeDelivered`. Mit Go und
  TypeScript gehen sie weiter, sobald der Server 3.79.0 hat. Mit PHP, Python und Rust brauchen
  auch ihre Worker die neue Version.

## Was ein Release ändern darf {#release-rules}

| Release | Beispiel | Darf |
| --- | --- | --- |
| Patch | 3.75.0 auf 3.75.1 | Fehler beheben |
| Minor | 3.75 auf 3.76 | Funktionen, Felder und Einstellungen hinzufügen. Beim Server kann ein [Schema-Upgrade](./deployment.md#upgrading) nötig sein. Das steht dann in den Release Notes |
| Major | 3 auf 4 | Etwas entfernen oder ändern, das Sie verwenden. Die nötigen Schritte stehen in den Release Notes |

- **Offene Workflows gehen nach dem Update auf die nächste Minor-Version weiter.**
  Bleiben Läufe länger offen, lesen Sie
  [Workflows, die monatelang warten](./deployment.md#long-waits).
- **Ignorieren Sie unbekannte Felder** in der Ausgabe von `dw --json` und in der
  API. Mit Minor-Releases kommen neue hinzu.
- **Verlassen Sie sich nicht auf Felder mit der Kennzeichnung
  `diagnostic_only`.** Sie können sich jederzeit ändern.

Die vollständigen Regeln für Programme stehen in
[`compatibility-contract.json`](/compatibility-contract.json).

## Einen Server fragen, was er unterstützt {#ask-the-server}

Wenn Ihr Programm mit verschiedenen Servern arbeiten muss, fragen Sie den
Server. Entscheiden Sie nicht anhand seiner Versionsnummer.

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

- `dw server:info --json` gibt die ganze Antwort aus.
- **Funktionen für Clients** stehen in `capabilities`, **Funktionen für Worker**
  in `worker_protocol.server_capabilities` und **Größen** in `limits`.
- Eine Funktion fehlt, wenn ihr Eintrag `false` ist oder nicht vorkommt. Ein
  Eintrag kann auch ein Objekt mit `"supported": true` sein.
- Fragen Sie nach einem Upgrade erneut.

Wenn Sie einen eigenen Worker schreiben, lesen Sie auch [Fähigkeiten
erkennen](./polyglot/worker-protocol.md#capability-discovery).

### Wenn der Server eine Version ablehnt {#if-the-server-refuses}

| Grund | Was zu tun ist |
| --- | --- |
| `missing_control_plane_version` | Senden Sie den Header `X-Durable-Workflow-Control-Plane-Version` mit der Version aus `supported_version` |
| `unsupported_control_plane_version` | Verwenden Sie einen Client, der diese Version spricht |
| `unsupported_protocol_version` | Aktualisieren Sie das SDK des Workers oder den Server |
| `worker_sdk_too_old` | Aktualisieren Sie das SDK des Workers auf die Version aus der Meldung |
