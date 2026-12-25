---
sidebar_position: 17
title: Qué versiones funcionan juntas
description: Las versiones actuales del Server, del comando dw y de los cinco SDK, qué puede cambiar una versión nueva y cómo pregunta un programa a un Server qué admite.
tags:
  - compatibility
  - operations
keywords:
  - compatibilidad de versiones
  - versiones admitidas
  - versionado semántico
  - información del clúster
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Qué versiones funcionan juntas {#version-compatibility}

## Versiones actuales {#last-qualified-reproducible-tuple}

Hemos probado estas versiones juntas. Cada componente tiene su propio número de
versión, por eso son distintos.

| Componente | Versión | Instalación |
|-----------|-------------------|------------------|
| Server | `%%artifact.serverVersion%%` | `%%artifact.serverDockerHubImage%%` |
| Chart de Helm | `%%artifact.helmChartVersion%%` | `%%artifact.helmChartInstallIdentity%%` |
| CLI | `%%artifact.cliVersion%%` | `%%artifact.cliInstallerEnv%%` |
| SDK de Go | `%%artifact.goModuleVersion%%` | `%%artifact.goModulePin%%` |
| SDK de PHP | `%%artifact.phpSdkVersion%%` | `%%artifact.phpSdkComposerPackage%%` |
| SDK de Python | `%%artifact.pythonSdkVersion%%` | `%%artifact.pythonPackagePin%%` |
| SDK de Rust | `%%artifact.rustSdkVersion%%` | `%%artifact.rustCargoRequirement%%` |
| SDK de TypeScript | `%%artifact.typescriptSdkVersion%%` | `%%artifact.typescriptPackagePin%%` |

La misma lista para programas: [`stable-releases.json`](/stable-releases.json).

## ¿Tengo que actualizarlo todo a la vez? {#runtime-protocol-compatibility}

No. **Actualiza primero el Server** y después los workers y los clientes, cuando
te venga bien.

**Server 3.77.1 necesita workers nuevos:** Go 1.27.0, PHP 3.70.0, Python 2.64.0,
Rust 6.17.0, TypeScript 0.7.0 o posteriores. Detén los workers antiguos,
actualiza el Server e inicia los workers nuevos. Mientras tanto, los workflows esperan.
El Server rechaza un worker más antiguo con `worker_sdk_too_old`.

- **Un SDK más antiguo funciona con un Server más nuevo,** salvo en el caso de
  estos workers.
- **Un SDK más nuevo funciona con un Server más antiguo** mientras no uses una
  función que ese Server no tiene. Si la usas, el SDK se detiene con un error
  que la nombra.
- **Un Server demasiado antiguo o demasiado nuevo para un SDK** lo rechaza al
  arrancar con `unsupported_protocol_version`, no en mitad de un workflow.

[Qué admite cada SDK](./capabilities.md) enumera las funciones, y [Desplegar
workers y Servers sin interrupciones](./polyglot/worker-build-id-rollout.md)
explica los pasos.

### Después del Server 3.79.0, actualiza también los workers {#after-server-3-79}

Las versiones que le corresponden son Go 1.28.0, PHP 3.71.0, Python 2.65.0, Rust 6.18.0 y
TypeScript 0.8.0.

- **Antes de actualizar los workers:** un workflow cancelado ahora cancela también el workflow hijo
  al que espera. Si un hijo tiene que seguir,
  [pon antes `abandon`](./features/child-workflows.md#child-cancellation-policy).
- **Actualiza todos los workers de una cola de tareas,** uno tras otro. Un worker antiguo no puede
  continuar todos los workflows que ha continuado uno nuevo. Un workflow así espera a un worker
  nuevo.
- **Algunos workflows están parados desde que cancelaron un ámbito.** Su historial tiene
  `CancellationScopeRequested`, pero no `CancellationScopeDelivered`. Con Go y TypeScript,
  continúan en cuanto el Server tiene 3.79.0. Con PHP, Python y Rust, sus workers también
  necesitan la versión nueva.

## Qué puede cambiar una versión nueva {#release-rules}

| Versión | Por ejemplo | Puede |
| --- | --- | --- |
| De parche | De 3.75.0 a 3.75.1 | Corregir errores |
| Menor | De 3.75 a 3.76 | Añadir funciones, campos y ajustes. Un Server puede necesitar una [actualización del esquema](./deployment.md#upgrading), y sus notas de versión lo avisan |
| Mayor | De 3 a 4 | Quitar o cambiar algo que usas. Las notas de versión explican los pasos |

- **Los workflows abiertos continúan tras actualizar a la siguiente versión menor.**
  Si las ejecuciones siguen abiertas más tiempo, lee
  [Workflows que esperan durante meses](./deployment.md#long-waits).
- **Ignora los campos que no conozcas** en la salida de `dw --json` y de la API.
  Las versiones menores traen campos nuevos.
- **No dependas de los campos marcados como `diagnostic_only`.** Pueden cambiar
  en cualquier momento.

Las reglas completas, para programas, están en
[`compatibility-contract.json`](/compatibility-contract.json).

## Preguntar a un Server qué admite {#ask-the-server}

Si tu programa tiene que trabajar con distintos Servers, pregunta al Server. No
decidas por su número de versión.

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

- `dw server:info --json` muestra la respuesta completa.
- **Las funciones para clientes** están en `capabilities`, **las funciones para
  workers** en `worker_protocol.server_capabilities` y **los tamaños** en
  `limits`.
- Una función falta cuando su entrada es `false` o no aparece. Una entrada
  también puede ser un objeto con `"supported": true`.
- Vuelve a preguntar después de una actualización.

Si escribes tu propio worker, lee también [Descubrimiento de
capacidades](./polyglot/worker-protocol.md#capability-discovery).

### Cuando el Server rechaza una versión {#if-the-server-refuses}

| Motivo | Qué hacer |
| --- | --- |
| `missing_control_plane_version` | Envía el encabezado `X-Durable-Workflow-Control-Plane-Version` con la versión de `supported_version` |
| `unsupported_control_plane_version` | Usa un cliente que hable esta versión |
| `unsupported_protocol_version` | Actualiza el SDK del worker, o el Server |
| `worker_sdk_too_old` | Actualiza el SDK del worker a la versión que indica el mensaje |
