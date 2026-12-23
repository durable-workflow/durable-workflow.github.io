---
sidebar_position: 21
title: Stockage externe des charges utiles
description: Tenir les grandes charges utiles encodées hors de l’historique du workflow grâce à la politique de stockage de l’espace de noms et au transport authentifié que détient le Durable Workflow Server, et voir comment les SDK Go, PHP, Python, Rust et TypeScript les téléversent et les récupèrent.
tags:
  - payloads
  - storage
  - history
keywords:
  - stockage externe des charges utiles
  - grandes charges utiles
  - externalisation des charges utiles
  - transport des charges externes du runtime
  - référence de charge utile
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Stockage externe des charges utiles {#external-payload-storage}

Le stockage externe des charges utiles tient les grandes valeurs encodées
hors de l’historique du workflow. Quand un espace de noms l’active, un client
ou un worker téléverse vers le Server toute valeur qui dépasse le seuil de
l’espace de noms, et l’historique conserve à sa place une petite référence.
Les workers et les clients récupèrent les octets auprès du Server quand ils
ont besoin de la valeur.

Le Server détient le stockage, son emplacement, les contrôles d’intégrité, la
rétention et la suppression. Les SDK utilisent leur URL de Server, leur
espace de noms et leur identifiant habituels ; ils ne reçoivent jamais
d’emplacement de stockage ni d’identifiant de stockage.

L’externalisation ne supprime pas les limites. Le Server borne toujours la
taille de chaque charge utile, chaque requête et le stockage total de chaque
espace de noms, et l’historique compte toujours chaque référence.

## Ce que le Server stocke et refuse {#what-the-server-stores-and-refuses}

### La politique de l’espace de noms {#namespace-policy}

Chaque espace de noms a une seule politique de stockage : un pilote,
l’indication qu’elle est activée ou non, un `threshold_bytes` et un
emplacement facultatif. `GET /api/cluster/info` rapporte la politique de
l’espace de noms sélectionné sous `namespace.external_payload_storage`, avec
un `status` :

| Statut | Signification |
| --- | --- |
| `unconfigured` | L’espace de noms n’a pas de politique. Toutes les valeurs restent intégrées. |
| `disabled` | La politique existe mais est désactivée. Les références existantes restent lisibles. |
| `available` | Les nouvelles valeurs au-dessus du seuil peuvent être stockées par référence. |
| `driver_unavailable` | La politique nomme un pilote que ce Server ne peut pas utiliser. |

Le Server stocke les charges utiles externes avec le pilote `local`, dans un
répertoire du système de fichiers. Une politique qui nomme un autre pilote
est refusée avec `422 development_external_storage_driver_unqualified`.
Chaque processus Server qui sert l’espace de noms doit atteindre le
répertoire ; un déploiement multi-nœuds a donc besoin d’un stockage partagé
monté au même chemin.

Une valeur encodée dont la taille est **supérieure** à `threshold_bytes` va
dans le stockage ; une valeur égale ou inférieure reste intégrée. Sans seuil,
le Server utilise sa limite de charge utile. Les SDK peuvent aussi stocker
par référence une valeur plus petite quand la requête dépasserait sinon la
limite de requête du Server.

### La référence {#the-reference}

Une valeur stockée est remplacée par une enveloppe de référence :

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

La référence ne transporte aucun emplacement. Les octets sont les octets
UTF-8 de la chaîne base64 `blob` de l’enveloppe Avro, et `size_bytes` et
`sha256` couvrent exactement ces octets. Le Server refuse une enveloppe
`external_storage` propre à un fournisseur ou un URI de stockage dans
n’importe quel emplacement de charge utile.

### Téléversement et récupération {#upload-and-fetch}

`POST /api/external-payloads/v1` téléverse des octets, et
`GET /api/external-payloads/v1/{referenceId}` les récupère. Les deux
acceptent un identifiant de worker, d’opérateur ou d’administrateur et
`X-Namespace`, ainsi que les en-têtes `X-Durable-Workflow-Payload-Codec`,
`X-Durable-Workflow-Payload-Size` et `X-Durable-Workflow-Payload-SHA256`. Le
Server :

- compare la taille déclarée à son maximum, 64 Mio par défaut
  (`DW_EXTERNAL_PAYLOAD_MAX_BYTES`), avant de lire le corps ;
- vérifie la taille observée et le SHA-256 avant de valider une référence, et
  renvoie la même référence pour les mêmes octets dans le même espace de
  noms ;
- lie chaque recherche à l’espace de noms authentifié ; une référence d’un
  autre espace de noms est donc introuvable et son existence n’est pas
  révélée ;
- vérifie à nouveau les octets stockés avant de les renvoyer ;
- laisse expirer un téléversement si aucun état de workflow ne le revendique
  dans la fenêtre des téléversements abandonnés, 3 600 secondes par défaut
  (`DW_EXTERNAL_PAYLOAD_UPLOAD_EXPIRY`). La première requête acceptée qui
  stocke la référence la revendique, et une référence revendiquée vit aussi
  longtemps que l’état de workflow qui la détient ;
- applique les quotas d’octets et d’objets de l’espace de noms quand ils sont
  configurés.

Détenir un ID de référence n’accorde à lui seul aucun accès, et il n’existe
aucune route de suppression côté client.

| Statut | Raison | Que faire |
| --- | --- | --- |
| `401`, `403` | `external_payload_unauthorized` | Corrigez l’identifiant, le rôle ou l’espace de noms. |
| `404` | `external_payload_not_found`, `namespace_not_found` | Restaurez l’objet ou corrigez la référence ou l’espace de noms. Ne décodez jamais une valeur absente comme `null`. |
| `409`, `422` | `external_payload_integrity_mismatch`, `external_payload_completion_conflict` et les autres raisons liées aux références | Corrigez la taille, l’empreinte ou le codec déclarés. Ne relancez pas une complétion avec une identité de tâche inventée. |
| `410` | `external_payload_expired` | Le téléversement n’a pas été revendiqué à temps. Téléversez-le à nouveau. |
| `413` | `external_payload_oversized` | Réduisez la valeur encodée. |
| `415` | `external_payload_unsupported` | Envoyez `application/octet-stream` et le codec `avro`. |
| `424` | `external_payload_storage_access_denied` | Le stockage a refusé l’accès propre du Server. Donnez à l’utilisateur du Server un accès en lecture et en écriture au répertoire ; réessayer plus tôt n’aide pas. |
| `429` | `external_payload_namespace_bytes_exhausted`, `external_payload_namespace_objects_exhausted`, `external_payload_completion_budget_exhausted` | Libérez de la capacité, puis réessayez dans le budget de l’opération d’origine. |
| `503` | `external_payload_unavailable`, `external_payload_namespace_quota_unavailable`, `storage_pressure`, `storage_admission_unavailable` | Rétablissez le stockage, ou attendez l’admission au stockage, puis réessayez. |

Le contrat complet, en version 2, est publié sous la forme de
[`external-payload-transport.openapi.yaml`](/platform-protocol-specs/external-payload-transport.openapi.yaml).
Consultez [Transport des charges externes du runtime](../polyglot/server-api-reference.md#runtime-external-payload-transport)
pour un exemple complet de téléversement et de récupération avec `curl`.

### Où apparaissent les références {#where-references-appear}

Les charges utiles de workflow, d’activité, de workflow enfant, de signal, de
requête, de mise à jour, d’effet de bord, de planification, de flux et de
résultat peuvent toutes contenir des références. Une description de workflow
conserve les `input_envelope` et `output_envelope` complets, mais son `input`
ou son `output` décodé vaut `null` pour une valeur trop grande pour être
affichée ; `payload_previews.input_omitted` et `output_omitted` distinguent
ce cas d’un véritable `null`. Lisez la valeur complète au moyen d’un SDK ou
de la route de récupération.

## Configurer un espace de noms {#configuring-a-namespace}

Un administrateur active le stockage pour un espace de noms avec
`PUT /api/namespaces/{namespace}/external-storage` ou la CLI. Cet exemple
stocke les valeurs de plus de 256 Kio dans un répertoire monté :

```bash
dw namespace:set-storage-driver billing local \
  --uri=file:///var/lib/durable-workflow/payloads/billing \
  --threshold-bytes=262144
dw storage:test --namespace=billing --json
```

Sans `--uri`, le Server utilise `storage/app/external-payloads/<namespace>` sous son
répertoire de travail. `dw storage:test` écrit, lit, vérifie et supprime une petite et
une grande charge utile de test au moyen de la politique, et rapporte l’étape qui a
échoué. Il vérifie le chemin de stockage, pas l’exécution des workflows de chaque SDK
ni la restauration d’une sauvegarde. De plus, il ne teste que le nœud qui répond ; il
réussit donc même quand vos nœuds ne partagent pas de volume. Consultez [Plusieurs
Servers](../deployment.md#small-clustered-deployments).

Désactiver la politique laisse les références existantes lisibles. La faire
pointer vers un nouveau répertoire y envoie les nouveaux objets, tandis que
les objets existants restent dans le répertoire où ils ont été écrits ;
gardez monté chaque répertoire qui contient encore des objets jusqu’à ce que
ces objets soient récupérés. Un répertoire absent répond
`external_payload_storage_binding_unavailable`. Consultez
[Espaces de noms et stockage](../polyglot/server-api-reference.md#namespace-and-storage)
et les [commandes CLI d’espace de noms et de stockage](../polyglot/cli-reference.md#namespace-set-storage-driver).

## L’utiliser depuis un SDK {#use-it-from-an-sdk}

Le code de workflow et d’activité ne voit jamais de référence : un SDK
récupère et vérifie les octets avant de décoder la valeur. Les SDK diffèrent
quant au moment où ils téléversent.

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

Les workers Go et `Handle.Result` récupèrent toujours les références. Le
téléversement est facultatif : `client.Config.OffloadLargePayloads` stocke les
grandes entrées de démarrage, de signal, de requête et de mise à jour, et
`worker.Config.OffloadLargePayloads` stocke les grands résultats d’activité et
de workflow (et, à partir de 1.8.0 sur Native 3.58.0 ou ultérieur, les résultats
de mise à jour et d’effet de bord). Sans cette option, un client ne téléverse
une entrée que lorsque vous appelez `Offload` sur un signal ou une mise à jour
préparés. Consultez [Stockage externe des charges
utiles](https://go.durable-workflow.com/sdk/client/#Config) dans la
documentation Go.

</TabItem>
<TabItem value="php" label="PHP">

Le `Client` et le `Worker` PHP téléversent et récupèrent automatiquement dès
que le stockage de l’espace de noms est `available` ; il n’y a rien à
configurer. Ils lisent la politique depuis `GET /api/cluster/info`,
téléversent les valeurs au-dessus du seuil ou nécessaires pour qu’une requête
tienne dans les limites, et gardent les téléversements du worker dans le bail
de la tâche.

</TabItem>
<TabItem value="python" label="Python">

Le `Client` et le `Worker` Python téléversent et récupèrent automatiquement
dès que le stockage de l’espace de noms est `available` ; il n’y a rien à
configurer. Les utilitaires `ExternalStorageDriver` du paquet écrivent dans
un stockage que détient l’application, et le Server refuse les enveloppes
qu’ils produisent. Consultez
[Stockage externe des charges utiles](https://python.durable-workflow.com/guides/values/#large-values)
dans la documentation du SDK Python.

</TabItem>
<TabItem value="rust" label="Rust">

Le `Client` et le `Worker` Rust téléversent et récupèrent automatiquement dès
que le stockage de l’espace de noms est `available` ; il n’y a rien à
configurer. Ils actualisent périodiquement la politique découverte et
gardent les téléversements du worker dans le bail de la tâche.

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

Les clients et workers TypeScript récupèrent toujours les références. Le
téléversement est facultatif : `externalPayloads: { offload: true }` suit le
seuil de l’espace de noms, et `thresholdBytes` en définit un plus bas. Une
requête qui ne peut pas être envoyée est refusée avec
`external_payload_oversized`, `payload_too_large` ou
`external_payload_unavailable` ; elle ne se replie jamais sur une valeur
intégrée.

</TabItem>
</Tabs>

Les éléments de [flux de workflow](../polyglot/workflow-streams.md) diffèrent :
le SDK Python résout leurs références avec son pilote de stockage configuré,
tandis que les SDK Go, PHP et Rust les renvoient comme des références
opaques.

## Choisir un seuil {#choose-a-threshold}

Le seuil s’applique aux octets encodés, pas à la taille du fichier ou du JSON
d’origine. Gardez une marge sous les limites de charge utile et de requête du
Server, et lisez les limites qu’utilisent les SDK dans
`limits.max_payload_bytes` du transport découvert. Un seuil très bas ajoute
un téléversement et un objet stocké pour de petites valeurs. Consultez
[Limites structurelles](../constraints/structural-limits.md#payload-size).

## Frontière de confiance du décodage {#decode-trust-boundary}

Stockage et décodage sont distincts. Le Server conserve des octets encodés,
mais tout worker, client ou outil d’export qui les décode voit les valeurs de
l’application. Les empreintes et les tailles prouvent l’intégrité, pas la
confidentialité. Pour que les valeurs restent illisibles en dehors de vos
workers, utilisez la
[protection des charges utiles](../polyglot/payload-protection.md), qui
chiffre la valeur avant son téléversement.

## Relecture, rétention et nettoyage {#replay-retention-and-cleanup}

- **Relecture.** Un worker ne décode une valeur stockée qu’après en avoir
  récupéré et vérifié les octets. Un objet absent ou modifié fait échouer la
  tâche ; il n’est jamais remplacé par `null`.
- **Rétention.** L’historique du workflow, les planifications, les mises à
  jour, les éléments de flux et l’état des activités détiennent leurs
  références. Quand la rétention supprime une exécution, le Server libère ses
  références et supprime un objet dès que plus rien, dans aucun espace de
  noms, ne le détient. La suppression a lieu après la validation de
  l’élagage ; une défaillance du stockage laisse donc la suppression en
  attente pour une passe ultérieure.
  `GET /api/system/external-payload-cleanup` rapporte l’arriéré, et
  `POST /api/system/external-payload-cleanup/pass` exécute une passe.
- **Caches.** Les caches SDK des octets récupérés sont bornés. Évincer une
  entrée de cache ne supprime jamais l’objet.
- **Export d’historique.** Un export conserve les références, pas les octets ;
  sa somme de contrôle ne prouve donc pas que les objets existent encore.
  `dw workflow:history-archive` copie chaque objet référencé, sous un
  verrou de sauvegarde, dans une
  [archive vérifiée et autonome](../polyglot/cli-reference.md#workflow-history-archive).
  Consultez [Rétention et archivage](../retention.md#export-before-pruning).
- **Redrive.** Le [redrive](../failures-and-recovery.md#redrive) refuse une
  exécution dont les résultats réutilisés ou l’entrée sont conservés dans le
  stockage externe.
- **Sauvegardes.** Un point de restauration a besoin de la base de données et
  de tous les répertoires de stockage ensemble.

## Voir aussi {#see-also}

- [Transmettre des données](../defining-workflows/passing-data.md)
- [Limites structurelles : taille de charge utile](../constraints/structural-limits.md#payload-size)
- [API Server : transport des charges externes du runtime](../polyglot/server-api-reference.md#runtime-external-payload-transport)
- [Protection des charges utiles](../polyglot/payload-protection.md)
