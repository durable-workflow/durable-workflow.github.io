---
sidebar_position: 17
title: Quais versões funcionam juntas
description: As versões atuais do Server, do comando dw e dos cinco SDKs, o que um release pode mudar e como um programa pergunta a um Server o que ele suporta.
tags:
  - compatibility
  - operations
keywords:
  - compatibilidade de versões
  - versões suportadas
  - versionamento semântico
  - informações do cluster
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Quais versões funcionam juntas {#version-compatibility}

## Versões atuais {#last-qualified-reproducible-tuple}

Testamos estas versões juntas. Cada componente tem seu próprio número de versão,
por isso eles são diferentes.

| Componente | Versão | Instalação |
|-----------|-------------------|------------------|
| Server | `%%artifact.serverVersion%%` | `%%artifact.serverDockerHubImage%%` |
| Chart do Helm | `%%artifact.helmChartVersion%%` | `%%artifact.helmChartInstallIdentity%%` |
| CLI | `%%artifact.cliVersion%%` | `%%artifact.cliInstallerEnv%%` |
| SDK de Go | `%%artifact.goModuleVersion%%` | `%%artifact.goModulePin%%` |
| SDK de PHP | `%%artifact.phpSdkVersion%%` | `%%artifact.phpSdkComposerPackage%%` |
| SDK de Python | `%%artifact.pythonSdkVersion%%` | `%%artifact.pythonPackagePin%%` |
| SDK de Rust | `%%artifact.rustSdkVersion%%` | `%%artifact.rustCargoRequirement%%` |
| SDK de TypeScript | `%%artifact.typescriptSdkVersion%%` | `%%artifact.typescriptPackagePin%%` |

A mesma lista para programas: [`stable-releases.json`](/stable-releases.json).

## Preciso atualizar tudo de uma vez? {#runtime-protocol-compatibility}

Não. **Atualize primeiro o Server** e depois os workers e clientes, quando for
conveniente.

**O Server 3.77.1 precisa de workers novos:** Go 1.27.0, PHP 3.70.0,
Python 2.64.0, Rust 6.17.0, TypeScript 0.7.0 ou mais recentes. Pare os workers
antigos, atualize o Server e inicie os workers novos. Enquanto isso, os workflows
esperam. O Server recusa um worker mais antigo com `worker_sdk_too_old`.

- **Um SDK mais antigo funciona com um Server mais novo,** exceto no caso desses
  workers.
- **Um SDK mais novo funciona com um Server mais antigo,** desde que você não
  use um recurso que esse Server não tem. Se usar, o SDK para com um erro que
  informa o nome do recurso.
- **Um Server antigo demais ou novo demais para um SDK** o recusa logo na
  inicialização com `unsupported_protocol_version`, e não no meio de um
  workflow.

[O que cada SDK suporta](./capabilities.md) lista os recursos, e [Implantar
workers e Servers sem interrupção](./polyglot/worker-build-id-rollout.md) traz
os passos.

### Depois do Server 3.79.0, atualize também os workers {#after-server-3-79}

As versões que o acompanham são Go 1.28.0, PHP 3.71.0, Python 2.65.0, Rust 6.18.0 e
TypeScript 0.8.0.

- **Antes de atualizar os workers:** um workflow cancelado agora cancela também o workflow filho
  pelo qual espera. Se um filho precisa continuar,
  [defina `abandon`](./features/child-workflows.md#child-cancellation-policy) antes.
- **Atualize todos os workers de uma fila de tarefas,** um depois do outro. Um worker mais antigo
  não consegue continuar todos os workflows que um novo continuou. Um workflow assim espera por um
  worker novo.
- **Alguns workflows estão parados desde que cancelaram um escopo.** O histórico deles tem
  `CancellationScopeRequested`, mas não `CancellationScopeDelivered`. Com Go e TypeScript, eles
  continuam assim que o Server tem a 3.79.0. Com PHP, Python e Rust, os workers deles também
  precisam da versão nova.

## O que um release pode mudar {#release-rules}

| Release | Por exemplo | Pode |
| --- | --- | --- |
| Patch | 3.75.0 para 3.75.1 | Corrigir bugs |
| Minor | 3.75 para 3.76 | Adicionar recursos, campos e configurações. Um Server pode precisar de uma [atualização do esquema](./deployment.md#upgrading), e as notas de versão avisam disso |
| Major | 3 para 4 | Remover ou mudar algo que você usa. As notas de versão trazem os passos |

- **Workflows abertos continuam depois da atualização para a próxima versão minor.**
  Se houver execuções abertas por mais tempo, leia
  [Workflows que esperam por meses](./deployment.md#long-waits).
- **Ignore os campos que você não conhece** na saída de `dw --json` e da API.
  Releases minor trazem campos novos.
- **Não dependa de campos marcados como `diagnostic_only`.** Eles podem mudar a
  qualquer momento.

As regras completas, para programas, estão em
[`compatibility-contract.json`](/compatibility-contract.json).

## Pergunte a um Server o que ele suporta {#ask-the-server}

Se o seu programa precisa funcionar com Servers diferentes, pergunte ao Server.
Não decida pelo número da versão.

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

- `dw server:info --json` mostra a resposta completa.
- **Os recursos para clientes** ficam em `capabilities`, **os recursos para
  workers** em `worker_protocol.server_capabilities` e **os tamanhos** em
  `limits`.
- Um recurso está ausente quando a entrada dele é `false` ou não existe. Uma
  entrada também pode ser um objeto com `"supported": true`.
- Pergunte de novo depois de uma atualização.

Se você escreve seu próprio worker, leia também [Descoberta de
capacidades](./polyglot/worker-protocol.md#capability-discovery).

### Quando o Server recusa uma versão {#if-the-server-refuses}

| Motivo | O que fazer |
| --- | --- |
| `missing_control_plane_version` | Envie o cabeçalho `X-Durable-Workflow-Control-Plane-Version` com a versão informada em `supported_version` |
| `unsupported_control_plane_version` | Use um cliente que fale essa versão |
| `unsupported_protocol_version` | Atualize o SDK do worker, ou o Server |
| `worker_sdk_too_old` | Atualize o SDK do worker para a versão informada na mensagem |
