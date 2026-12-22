---
sidebar_position: 13
title: Découvrir ce qu’un Server prend en charge
description: Demandez à un Durable Workflow Server en cours d’exécution ce qu’il prend en charge, et lisez la réponse d’enregistrement, au lieu de comparer des numéros de version.
tags:
  - server
  - agents
  - compatibility
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Découvrir ce qu’un Server prend en charge {#discover-what-a-server-supports}

Si votre outil, script ou agent a besoin de savoir si un Server prend quelque
chose en charge, demandez-le au Server. Ne le déduisez pas des tableaux de
versions de cette documentation. Ils vous disent quelle version installer. Ils
ne peuvent pas vous dire quelle version est en cours d’exécution, ni comment
son espace de noms est configuré.

Il y a deux réponses à lire :

1. `GET /api/cluster/info` indique ce que le Server propose.
2. La réponse à l’enregistrement d’un worker indique ce que ce worker peut
   utiliser.

## Interroger le Server {#ask-the-server}

Tout jeton worker, viewer, opérateur ou administrateur peut lire
`GET /api/cluster/info` :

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

Un Server 3.73.0 répond :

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

`dw server:info --output=json` affiche le même document.

| Question | Où regarder |
| --- | --- |
| Puis-je appeler l’API ? | `control_plane.version` |
| Quel protocole worker parle-t-il ? | `worker_protocol.version` |
| A-t-il une fonctionnalité client ou opérateur ? | `capabilities` |
| A-t-il une fonctionnalité de workflow ou de worker ? | `worker_protocol.server_capabilities` |
| Mon espace de noms existe-t-il, et peut-il stocker de grandes charges utiles ? | `namespace` |
| Quelle taille une requête peut-elle avoir ? | `limits` |

## Décider d’après la réponse {#decide-from-the-answer}

- **Considérez une entrée absente ou `false` comme non prise en charge.** Un
  Server plus ancien omet les fonctionnalités qu’il ne connaît pas.
- **Attendez-vous à plusieurs formes.** Une entrée peut être `true`, un objet
  avec `"supported": true`, une liste ou un numéro de version.
- **Ne décidez pas d’après le numéro de version.** `version` indique quel build
  est en cours d’exécution. `supported_sdk_versions` liste les versions de SDK
  que le Server attend, mais ce sont les versions de protocole qui décident si
  un client peut se connecter.
- **Interrogez de nouveau le Server après une mise à niveau.** Pendant le
  remplacement des nœuds, deux réponses peuvent provenir de versions
  différentes. `server_id` et `version` indiquent quel nœud a répondu.

Cette vérification s’arrête avant d’utiliser une fonctionnalité que le Server
n’a pas :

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

`ClusterInfo` nécessite le SDK Go 1.21.0 ou une version ultérieure.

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

Le client TypeScript n’a pas de méthode de découverte ; cet exemple appelle
donc l’API.

</TabItem>
</Tabs>

## Lire la réponse d’enregistrement {#read-the-registration-reply}

Si vous utilisez un worker d’un SDK, le SDK s’en charge pour vous. Lisez cette
section si vous écrivez votre propre worker.

Un worker s’enregistre avec `POST /api/worker/register`. La réponse a son
propre `server_capabilities`, qui liste ce que cet enregistrement peut
utiliser. Fiez-vous ensuite à cette liste, car elle peut être plus courte que
celle de `/api/cluster/info`. Par exemple, Server 3.73.0 liste
`workflow_task_turns` dans `/api/cluster/info`, mais l’omet dans la réponse à un
worker qui s’enregistre avec le protocole `1.20`.

Consultez
[Découverte des capacités](./worker-protocol.md#capability-discovery) pour
savoir comment un worker en demande davantage, et comment les réponses
suivantes réduisent la liste à un digest.

## Si le Server refuse {#if-the-server-refuses}

Une incompatibilité de version est un `400` qui nomme la version à utiliser :

| `reason` | Signification |
| --- | --- |
| `missing_control_plane_version` | Envoyez `X-Durable-Workflow-Control-Plane-Version` avec la version indiquée dans `supported_version`. |
| `unsupported_control_plane_version` | Le Server ne parle pas la version que vous avez envoyée. |
| `unsupported_protocol_version` | Le worker a demandé une version de protocole que le Server n’accepte pas. |

Le champ `remediation` indique ce qu’il faut changer. Ne renvoyez pas la même
requête.

## Quand utiliser les tableaux de versions {#when-to-use-the-version-tables}

Le Server ne peut pas vous dire ce que votre SDK sait faire. Utilisez
l’[Index des capacités](../capabilities.md) pour choisir une version de SDK, et
[Compatibilité des versions](../compatibility.md) pour planifier une mise à
niveau. Une fois qu’un Server est en cours d’exécution, c’est sa propre réponse
qu’il faut suivre.

## Voir aussi {#see-also}

- [Référence de l’API Server](./server-api-reference.md#discovery-and-health)
- [Cycle d’exploitation pour agents](../agent-operating-loop.md)
- [Liste de contrôle multi-nœuds](../multi-node-checklist.md)
