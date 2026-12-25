---
sidebar_position: 17
title: Quelles versions fonctionnent ensemble
description: Les versions actuelles du Server, de la commande dw et des cinq SDK, ce qu’une nouvelle version peut changer, et comment un programme demande à un Server ce qu’il prend en charge.
tags:
  - compatibility
  - operations
keywords:
  - compatibilité des versions
  - versions prises en charge
  - gestion sémantique des versions
  - informations du cluster
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Quelles versions fonctionnent ensemble {#version-compatibility}

## Versions actuelles {#last-qualified-reproducible-tuple}

Nous avons testé ces versions ensemble. Chaque composant a son propre numéro de
version, c’est pourquoi ils diffèrent.

| Composant | Version | Installation |
|-----------|-------------------|------------------|
| Server | `%%artifact.serverVersion%%` | `%%artifact.serverDockerHubImage%%` |
| Chart Helm | `%%artifact.helmChartVersion%%` | `%%artifact.helmChartInstallIdentity%%` |
| CLI | `%%artifact.cliVersion%%` | `%%artifact.cliInstallerEnv%%` |
| SDK Go | `%%artifact.goModuleVersion%%` | `%%artifact.goModulePin%%` |
| SDK PHP | `%%artifact.phpSdkVersion%%` | `%%artifact.phpSdkComposerPackage%%` |
| SDK Python | `%%artifact.pythonSdkVersion%%` | `%%artifact.pythonPackagePin%%` |
| SDK Rust | `%%artifact.rustSdkVersion%%` | `%%artifact.rustCargoRequirement%%` |
| SDK TypeScript | `%%artifact.typescriptSdkVersion%%` | `%%artifact.typescriptPackagePin%%` |

La même liste pour les programmes :
[`stable-releases.json`](/stable-releases.json).

## Faut-il tout mettre à niveau en même temps ? {#runtime-protocol-compatibility}

Non. **Mettez d’abord le Server à niveau,** puis les workers et les clients
quand cela vous convient.

**Server 3.77.1 a besoin de nouveaux workers :** Go 1.27.0, PHP 3.70.0,
Python 2.64.0, Rust 6.17.0, TypeScript 0.7.0 ou plus récents. Arrêtez les anciens
workers, mettez le Server à niveau, puis démarrez les nouveaux workers. Entre-temps,
les workflows attendent. Le Server refuse un worker plus ancien avec
`worker_sdk_too_old`.

- **Un SDK plus ancien fonctionne avec un Server plus récent,** à l’exception de
  ces workers.
- **Un SDK plus récent fonctionne avec un Server plus ancien** tant que vous
  n’utilisez pas une fonctionnalité absente de ce Server. Sinon, le SDK s’arrête
  avec une erreur qui la nomme.
- **Un Server trop ancien ou trop récent pour un SDK** le refuse dès le
  démarrage avec `unsupported_protocol_version`, et non au milieu d’un workflow.

[Ce que prend en charge chaque SDK](./capabilities.md) énumère les
fonctionnalités, et [Déployer workers et Servers sans
interruption](./polyglot/worker-build-id-rollout.md) donne les étapes.

### Après le Server 3.79.0, mettez aussi à jour les workers {#after-server-3-79}

Les versions qui vont avec sont Go 1.28.0, PHP 3.71.0, Python 2.65.0, Rust 6.18.0 et
TypeScript 0.8.0.

- **Avant de mettre à jour les workers :** un workflow annulé annule désormais aussi le workflow
  enfant qu’il attend. Si un enfant doit continuer,
  [définissez d’abord `abandon`](./features/child-workflows.md#child-cancellation-policy).
- **Mettez à jour tous les workers d’une file de tâches,** l’un après l’autre. Un ancien worker ne
  peut pas poursuivre tous les workflows qu’un nouveau a poursuivis. Un tel workflow attend un
  nouveau worker.
- **Certains workflows sont arrêtés depuis qu’ils ont annulé une portée.** Leur historique a
  `CancellationScopeRequested`, mais pas `CancellationScopeDelivered`. Avec Go et TypeScript,
  ils continuent dès que le Server est en 3.79.0. Avec PHP, Python et Rust, leurs workers ont
  aussi besoin de la nouvelle version.

## Ce qu’une nouvelle version peut changer {#release-rules}

| Version | Par exemple | Peut |
| --- | --- | --- |
| Corrective | 3.75.0 vers 3.75.1 | Corriger des bogues |
| Mineure | 3.75 vers 3.76 | Ajouter des fonctionnalités, des champs et des paramètres. Un Server peut nécessiter une [mise à niveau du schéma](./deployment.md#upgrading) ; ses notes de version le signalent |
| Majeure | 3 vers 4 | Supprimer ou changer quelque chose que vous utilisez. Les notes de version donnent les étapes |

- **Les workflows ouverts se poursuivent après le passage à la version mineure
  suivante.** Si des exécutions restent ouvertes plus longtemps, lisez
  [Workflows qui attendent pendant des mois](./deployment.md#long-waits).
- **Ignorez les champs que vous ne connaissez pas** dans la sortie de
  `dw --json` et dans celle de l’API. Les versions mineures en apportent de
  nouveaux.
- **Ne vous fiez pas aux champs marqués `diagnostic_only`.** Ils peuvent changer
  à tout moment.

Les règles complètes, pour les programmes, se trouvent dans
[`compatibility-contract.json`](/compatibility-contract.json).

## Demander à un Server ce qu’il prend en charge {#ask-the-server}

Si votre programme doit fonctionner avec différents Servers, interrogez le
Server. Ne décidez pas d’après son numéro de version.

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

- `dw server:info --json` affiche la réponse complète.
- **Les fonctionnalités pour les clients** se trouvent dans `capabilities`,
  **celles pour les workers** dans `worker_protocol.server_capabilities`, et
  **les tailles** dans `limits`.
- Une fonctionnalité manque quand son entrée vaut `false` ou n’existe pas. Une
  entrée peut aussi être un objet avec `"supported": true`.
- Interrogez à nouveau le Server après une mise à niveau.

Si vous écrivez votre propre worker, lisez aussi [Découverte des
capacités](./polyglot/worker-protocol.md#capability-discovery).

### Quand le Server refuse une version {#if-the-server-refuses}

| Raison | Que faire |
| --- | --- |
| `missing_control_plane_version` | Envoyez l’en-tête `X-Durable-Workflow-Control-Plane-Version` avec la version donnée par `supported_version` |
| `unsupported_control_plane_version` | Utilisez un client qui parle cette version |
| `unsupported_protocol_version` | Mettez à niveau le SDK du worker, ou le Server |
| `worker_sdk_too_old` | Mettez à niveau le SDK du worker vers la version indiquée dans le message |
