---
sidebar_position: 4
tags:
  - Python
  - SDK
  - workers
  - polyglot
keywords:
  - sample-app
  - SDK Python
  - Client durable_workflow
  - worker Python
  - client de workflow asynchrone
---

import PythonPackageReleaseLink from '@site/src/components/PythonPackageReleaseLink';

# SDK Python {#python-sdk}

Il permet aux processus Python de démarrer, observer, signaler et annuler
des workflows via l'API du plan de contrôle, et de s'enregistrer comme workers
qui exécutent des tâches de workflow et des activités.

## Essayer la Sample App {#try-the-sample-app}

Dans la Sample App, [`python-django`](https://github.com/durable-workflow/sample-app/tree/main/apps/python-django) est un
projet Django qui exécute son workflow avec le SDK Python. Clonez la Sample App ou
[ouvrez-la dans GitHub Codespaces](https://codespaces.new/durable-workflow/sample-app?quickstart=1&ref=main)
et exécutez :

<!-- docs-example id="sdk.python.sample-app-python-django" -->
```bash
scripts/dev python-django
```

La commande démarre un Server et Waterline en local, puis l'application et son
worker. Le README de l'application indique les fichiers à lire en premier, et
`scripts/dev test python-django` exécute contre elle le scénario commun d'approbation
de commande.

Installation du paquet, démarrage rapide présenté ci-dessous, référence API et exemple de
dépôt ci-dessous restent les parcours directs sans Sample App.

Le SDK cible le même modèle durable que le paquet PHP : identifiants d'instance
et d'exécution, événements d'historique, files et clés de type sont partagés
entre langages. Un worker Python peut servir les activités d'un workflow PHP,
et inversement.

Pour comparer les SDK PHP, Python, Rust et `dw`, consultez les
[capacités des clients et workers](/docs/polyglot/cli-python-parity/).

Pour les signatures de constructeur, types de retour, classes d'exception et
noms de métriques, consultez la
[référence API SDK Python](https://python.durable-workflow.com/) générée.

Le SDK Python 2.5.0 ajoute un cache d'historique borné facultatif pour l'exécution
avec affinité. Utilisez Server 2.5.10 ou ultérieur et activez-le sur chaque worker.
Consultez l'[affinité portable des workers](/docs/polyglot/portable-worker-affinity)
et le [guide Python avec exemple exécutable](https://python.durable-workflow.com/guides/sticky-execution/).

Le démarrage rapide ci-dessous utilise des valeurs auto-hébergées locales.

## Prérequis {#requirements}

- Python 3.10 ou ultérieur
- Docker pour le Server local de ce démarrage rapide, ou un
  [Server auto-hébergé](/docs/polyglot/server) existant

## Installation {#installation}

Installez la <PythonPackageReleaseLink authority="qualified">version stable du
SDK Python</PythonPackageReleaseLink>. La dépendance exacte est générée depuis
le même tuple que le démarrage rapide Server. Un fichier de verrouillage ou de
contraintes peut la conserver pour la reproductibilité.

<!-- docs-example id="python.sdk.install" -->
```bash
pip install %%artifact.pythonPackagePin%%
```

Le SDK dépend de [httpx](https://www.python-httpx.org/) pour HTTP et du paquet
Python `fastavro` pour encoder le format Apache Avro du seul codec public v2.
Les métriques Prometheus sont facultatives.

## Mettre les workers à niveau {#upgrading-workers}

Le SDK Python 2.14.1 corrige les empreintes de `wait_condition()` qui changeaient
entre versions de Python ou après le redémarrage d'un worker. Mettez à niveau
ensemble tous les workers qui partagent une file de tâches. Dès qu'une
exécution enregistre une empreinte d'attente v2, gardez tous les workers
susceptibles de la relire en version 2.14.1 ou ultérieure. Ne redéployez pas de
SDK antérieur à 2.14.1 sur les workers de cette file.

Les anciennes empreintes v1 qui ne correspondent plus sont acceptées comme
invérifiables, si bien que cette voie de compatibilité ne détecte pas les
changements du prédicat. Les lambdas de `wait_condition()` situées sur une même
ligne et contenant des compréhensions de `list`, `dict` ou `set` partagent une
empreinte combinée. Dans les nouvelles définitions de workflow, placez ces
prédicats sur des lignes distinctes pour détecter le passage de l'un à l'autre.
Consultez les [notes de compatibilité du tag 2.14.1](https://github.com/durable-workflow/sdk-python/blob/2.14.1/CHANGELOG.md#2141---2026-11-04).

Les versions 2.15 et 2.16 du SDK Python ajoutent :

- **Suffixes d'historique sticky (2.16).** Les workers dotés d'un cache sticky (`sticky_cache_capacity > 0`) annoncent `sticky_history_suffix`. Sur Server 3.5.0 ou ultérieur, un succès sticky ne reçoit que l'historique postérieur à la séquence en cache. Un suffixe qui ne prolonge pas exactement l'historique en cache est ignoré et l'historique complet est récupéré.
- **Valeurs de workflow typées (2.15).** `@workflow.defn(..., typed=True)` décode les arguments de `run` et des handlers selon leurs annotations, et `result_type=` décode les résultats des workflows enfants et du client. Les workflows non typés reçoivent des valeurs simples comme avant, donc les historiques en cours se rejouent sans changement.
- **Pages paresseuses (2.15).** `Client.iter_workflows`, `Client.iter_history` et `WorkflowHandle.iter_history` suivent les jetons de page en ne conservant qu'une page.
  Voir les [pages de liste et d’historique des workflows](#workflow-list-and-history-pages) pour le parcours, la reprise et la gestion des erreurs.
- **Activités d'une exécution (2.15).** `Client.get_run_activities` et `WorkflowHandle.get_activities` renvoient des métadonnées typées d'activités et de tentatives, et `ActivityInfo.activity_execution_id` expose l'identité logique de l'activité.
- **Backoff des activités locales (2.15.1).** Les tentatives au-delà de la fin de la liste de backoff répètent la dernière entrée au lieu de réessayer immédiatement.

Voir le [journal des modifications 2.16.0](https://github.com/durable-workflow/sdk-python/blob/2.16.0/CHANGELOG.md) pour la liste complète.

Python SDK 2.17 ajoute `Client.update_outcome` et
`Client.update_outcome_receipt` pour lire plus tard une mise à jour acceptée
sans la soumettre de nouveau. Ces méthodes exigent
`capabilities.update_outcome_reads` (Server natif 3.6.0 ou ultérieur).
`update_outcome` attend la fin par défaut et lève `UpdateStillPending` si la mise
à jour n'est pas terminée. Un `None` renvoyé est un résultat null terminé.
`update_outcome_receipt` utilise par défaut l'étape d'acceptation et conserve
le `update_status` explicite. Consultez le
[guide du SDK Python](https://python.durable-workflow.com/reference/client/#read-an-update-outcome)
pour les exemples propres au langage.

Python SDK 2.18 ajoute :

- **Tentatives générées plafonnées.** `ActivityRetryPolicy.exponential(...)` génère les délais entre les tentatives d'activité avec un intervalle maximal de 60 secondes par défaut. Voir [tentatives et délais d'activité](#activity-retries-and-timeouts).
- **Les refus de budget d'historique font échouer l'exécution.** Lorsque le Server refuse l'achèvement d'une tâche de workflow qui dépasse son budget de transaction d'historique, le worker fait échouer l'exécution une seule fois avec un échec `structural_limit` (`WorkflowTaskHistoryLimitExceeded`) au lieu de la laisser bloquée au rejeu.

## Démarrage rapide {#quickstart}

Ce programme Python complet définit un workflow avec une activité, le démarre
sur un serveur Durable Workflow local et attend son résultat :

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

### Exécuter sur un serveur local {#running-against-a-local-server}

Le programme suppose un serveur à `http://localhost:8080` avec le jeton local
`dev-token`. Pour en lancer un sans sources, utilisez l'image serveur publiée :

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

Le Server natif crée son schéma SQLite et l'espace de noms `default` au premier
démarrage : il n'y a donc pas d'étape d'amorçage séparée. Pour la production,
notamment authentification, base et TLS, consultez le
[guide d'installation Server](/docs/polyglot/server).

Pour un exemple plus complet, le dépôt SDK inclut
[`examples/order_processing`](https://github.com/durable-workflow/sdk-python/tree/main/examples/order_processing),
une pile Docker Compose qui exécute de bout en bout un workflow de commande
avec un worker Python.

## Référence API du client {#client-api-reference}

Le client asynchrone `durable_workflow.Client` est l'entrée publique des appels
HTTP des plans de contrôle et worker. Utilisez-le comme gestionnaire de contexte
asynchrone pour fermer proprement le pool de connexions `httpx.AsyncClient`.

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

### Constructeur {#constructor}

| Argument | Type | Défaut | Usage |
| --- | --- | --- | --- |
| `base_url` | `str` | obligatoire | Origine Server sans `/api`. |
| `token` | `str \| None` | `None` | Un jeton porteur autorise les appels des deux plans. |
| `control_token` | `str \| None` | `None` | Les appels de contrôle nécessitent un autre jeton que les interrogations worker. |
| `worker_token` | `str \| None` | `None` | Les appels worker nécessitent un autre jeton que les appels opérateur. |
| `namespace` | `str` | `"default"` | Cibler un espace de noms via `X-Namespace`. |
| `timeout` | `float` | `60.0` | Surcharger le délai HTTP. |
| `retry_policy` | `TransportRetryPolicy \| None` | politique par défaut | Ajuster les nouvelles tentatives de transport pour les échecs HTTP transitoires. |
| `metrics` | `MetricsRecorder \| None` | sans effet | Émettre les métriques client et worker vers un enregistreur personnalisé. |
| `payload_size_limit_bytes` | `int` | défaut SDK | Respecter le contrat maximal d'octets du serveur. |
| `payload_size_warning_threshold_percent` | `int` | défaut SDK | Avertir avant d'atteindre la limite configurée. |
| `payload_size_warnings` | `bool` | `True` | Désactiver les avertissements locaux de taille dans les tests ou scripts contrôlés. |
| `failure_report_limit_bytes` | `int` | `1048576` | Réduire la taille maximale du rapport d’échec entièrement encodé. Voir les [rapports d’échec bornés](#bounded-failure-reports). |

`token` est l'option la plus simple. Si `control_token` et `worker_token` sont
tous deux définis, les méthodes du plan de contrôle utilisent `control_token`
et celles du plan worker utilisent `worker_token`.

### Rapports d’échec bornés {#bounded-failure-reports}

Le SDK Python **2.11.0** a introduit des rapports d’échec sortants bornés. Les limites par défaut sont de **62 KiB UTF-8 pour le message**, **128 KiB pour la pile**, **64 KiB pour l’ensemble des détails et diagnostics facultatifs sérialisés** et **1 MiB pour le corps complet encodé par HTTPX**. Les marqueurs, l’échappement JSON, l’identité du bail et les autres commandes du lot comptent dans cette limite du corps. Une limite de transport configurée ou découverte plus basse est prioritaire. Le type, la classe et le code de l’échec, la politique de nouvelle tentative et l’identité du bail sont conservés.

Configurez un budget plus faible pour le corps si nécessaire. Les paramètres d’avertissement sur la taille des données restent indicatifs.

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

Un marqueur de troncature visible et les tailles originales en octets identifient les champs raccourcis. Les détails Avro sont conservés intégralement ou omis en entier. Une enveloppe obligatoire impossible à représenter déclenche `FailureReportTooLarge` avant l’envoi HTTP. Les échecs locaux sont normalisés avant que le code du workflow les observe. La première exécution et la relecture à froid voient donc le même message persistant. Un message local déjà observé reste immuable lors de l’ajustement final du lot.

### Stockage externe des charges utiles {#external-payload-storage}

Les opérations ordinaires de `Client` et `Worker` utilisent automatiquement le transport authentifié du runtime Server. Le SDK découvre politique et limites via `GET /api/cluster/info`, téléverse les valeurs encodées supérieures au seuil ou nécessaires pour respecter la limite de requête, puis récupère les références avant décodage. Le code du workflow et de l’activité reçoit la valeur décodée. Les identifiants fournisseur restent sur Server. Les workers distants n’ont besoin ni de boto3, ni de clients fournisseur, ni d’accès au répertoire local de Server.

La référence du runtime utilise le schéma `durable-workflow.v2.runtime-external-payload-reference.v1` et un `reference_id` opaque. Elle ne contient aucun `uri` fournisseur. Téléversement et récupération utilisent les identifiants ordinaires du rôle et l’espace de noms, vérifient taille et SHA-256 et préservent les barrières de tentative de tâche et de bail lors de la terminaison. Le [contrat HTTP](./server-api-reference.md#runtime-external-payload-transport) décrit routes, limites et refus typés. La prise en charge exige un transport compatible disponible, pas seulement un pilote configuré.

Les **utilitaires fournisseur directs** suivants servent au stockage et aux tests d’applications accédant délibérément à leur propre fournisseur. Ils utilisent un autre schéma avec URI. Server refuse les enveloppes fournisseur `external_storage` avec HTTP `422` et `external_payload_unsupported`.

| API | Rôle | Échecs possibles |
| --- | --- | --- |
| `ExternalStorageDriver` | Protocole `put(data, sha256=..., codec=...)`, `get(uri)` et `delete(uri)`. | Erreurs de stockage levées par le pilote. |
| `LocalFilesystemExternalStorage` | Pilote `file://` sans dépendance pour développement et tests. | `ValueError` si l'URI sort de la racine configurée. |
| `S3ExternalStorage` | Adaptateur d'un client compatible boto3. | `ValueError` pour des références de bucket/préfixe étrangers ou réponses autres que des octets. |
| `GCSExternalStorage` | Adaptateur d'un client de type google-cloud-storage. | `ValueError` pour des références de bucket/préfixe étrangers ou réponses autres que des octets. |
| `AzureBlobExternalStorage` | Adaptateur d'un client de conteneur Azure. | `ValueError` pour des références de conteneur/préfixe étrangers ou réponses autres que des octets. |
| `ExternalPayloadReference` | Référence d'échange immuable avec `uri`, `sha256`, `size_bytes`, `codec` et schéma. | `ValueError` si `from_dict()` reçoit un schéma non pris en charge ou des champs mal formés. |
| `ExternalPayloadCache` | Cache de relecture borné d'octets externes déjà vérifiés. | Le constructeur rejette les limites d'entrées ou d'octets non positives. |
| `store_external_payload()` | Stocke les octets encodés via un pilote et renvoie `ExternalPayloadReference`. | Erreurs du pilote. |
| `fetch_external_payload()` | Récupère les octets et vérifie taille et SHA-256 avant décodage. | `ExternalPayloadIntegrityError` si taille ou empreinte divergent. |
| `delete_external_payload()` | Supprime l'objet référencé et son entrée de cache. | Erreurs de stockage du pilote. |
| `external_storage_envelope()` | Encode la valeur dans l'enveloppe jusqu'au seuil, puis écrit les octets via le pilote. | `ValueError` si seuil invalide ou aucun pilote ne peut résoudre une référence. |
| `external_storage_driver_from_policy()` | Crée un pilote direct à partir d’une politique fournie explicitement et de clients fournisseur appartenant à l’application. Cela n’autorise pas l’accès direct au fournisseur sur Server. | `ValueError` si la politique est désactivée, non prise en charge ou si client/bucket/conteneur manque. |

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

Pour ces utilitaires directs, le schéma est `EXTERNAL_PAYLOAD_REFERENCE_SCHEMA` (`durable-workflow.v2.external-payload-reference.v1`). Les adaptateurs n’ajoutent aucune dépendance aux SDK cloud dans `durable-workflow` ; l’application fournit ses clients S3, GCS ou Azure configurés.

Leur référence fournisseur contient les champs suivants. Ce n’est pas la référence du runtime acceptée par les routes HTTP Server :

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

`ExternalPayloadReference.from_dict()` refuse les schémas inconnus et champs incorrects. `fetch_external_payload()` vérifie `size_bytes` et `sha256` avant de renvoyer les octets et lève `ExternalPayloadIntegrityError` si taille ou empreinte diffèrent. Un objet absent peut aussi provoquer l’erreur du pilote fournisseur. Utilisez `ExternalPayloadCache` uniquement pour les octets vérifiés. L’éviction du cache n’autorise pas à supprimer un objet géré par Server. `delete_external_payload()` est une opération directe du fournisseur, pas une API de nettoyage des références du runtime.

Utilisez `external_storage_driver_from_policy()` dans du code accédant délibérément au stockage fournisseur de l’application et possédant le client requis. Lire une politique ne rend pas les enveloppes fournisseur valides dans les requêtes Server. Les clients restent à la charge de l’application. Les adaptateurs facultatifs n’ajoutent pas boto3, google-cloud-storage ou azure-storage-blob comme dépendances du runtime :

```python
from durable_workflow.external_storage import external_storage_driver_from_policy

namespace = await client.describe_namespace("billing")
driver = external_storage_driver_from_policy(
    namespace.external_payload_storage,
    s3_client=application_owned_s3_client,
)
```

La fabrique lève `ValueError` si la politique est désactivée, le pilote non pris en charge ou le client requis absent. Une politique désactivée ne renvoie pas de pilote vide. Vérifiez `policy.enabled` avant l’appel.

### Espaces de noms {#namespaces}

Les espaces de noms séparent les locataires pour workflows, planifications,
attributs de recherche et stockage externe. Le client en cible un à la fois via
`namespace=` au constructeur. Les opérations ci-dessous s'appliquent à tout
espace autorisé pour le jeton porteur.

| Méthode | Retour | Échecs possibles |
| --- | --- | --- |
| `await client.list_namespaces()` | `NamespaceList` | Erreurs d'authentification/serveur. |
| `await client.describe_namespace(name)` | `NamespaceDescription` | `NamespaceNotFound`, erreurs d'authentification/serveur. |
| `await client.create_namespace(name, description=None, retention_days=30)` | `NamespaceDescription` | `InvalidArgument` pour noms dupliqués ou rétention invalide, erreurs d'authentification/serveur. |
| `await client.update_namespace(name, description=None, retention_days=None)` | `NamespaceDescription` | `NamespaceNotFound`, `InvalidArgument`, erreurs d'authentification/serveur. Seuls les champs fournis sont envoyés. |
| `await client.set_namespace_external_storage(name, driver=..., enabled=True, threshold_bytes=None, config=None)` | `NamespaceDescription` | `InvalidArgument` si la validation serveur échoue, erreurs d'authentification/serveur. |
| `await client.test_external_storage(driver=None, small_payload_bytes=None, large_payload_bytes=None)` | `StorageTestResult` | `InvalidArgument` si la politique liée manque de champs requis, erreurs d'authentification/serveur. |

`set_namespace_external_storage` correspond à `dw namespace:set-storage-driver`.
Son premier argument positionnel est `name`, comme `describe_namespace`,
`create_namespace` et `update_namespace`. L'alias obsolète `namespace=` émet un
`DeprecationWarning`. Le nouveau code doit utiliser `name` positionnel. Le
Server n'accepte que `driver="local"` et ne conserve de `config` que l'URI du
répertoire, sous la forme `{"uri": "file:///..."}`. Le client envoie `driver`
et `config` tels quels, et le Server refuse tout autre pilote avec
`422 development_external_storage_driver_unqualified`, levé sous la forme
`InvalidArgument`.
`NamespaceDescription` reflète la politique réellement persistée, y compris
le seuil de repli serveur si l'appelant n'en fournit pas.

`test_external_storage` correspond à `dw storage:test`. Le serveur écrit et relit
une petite et une grande charge utile via le pilote lié et renvoie
`StorageTestResult`. Ses enregistrements `StoragePayloadTestResult` par charge
exposent `status`, `bytes`, `sha256` et `reference_identity_sha256`. Un
`driver` autre que `local` est refusé avec `422 storage_driver_unavailable`,
levé sous la forme `InvalidArgument`.

`NamespaceDescription` contient la politique `external_payload_storage` décrite dans [Stockage externe des charges utiles](#external-payload-storage). Les clients ordinaires utilisent automatiquement le transport découvert du runtime. Les utilitaires directs nécessitent l’accès fournisseur de l’application ; décrire une politique ne rend pas les enveloppes fournisseur valides dans les requêtes Server.

### Cluster et files de tâches {#cluster-and-task-queues}

| Méthode | Retour | Remarques |
| --- | --- | --- |
| `await client.health()` | `dict[str, Any]` | Appelle la sonde de santé pour vérifier la vie du processus. |
| `await client.get_cluster_info()` | `dict[str, Any]` | Lit version serveur, protocole, capacités et métadonnées de compatibilité. |
| `await client.list_task_queues()` | `TaskQueueList` | Liste les files visibles dans l'espace de noms. |
| `await client.describe_task_queue(name)` | `TaskQueueDescription` | Renvoie capacité worker, baux courants, admission des requêtes de lecture et budget de distribution. |
| `await client.list_task_queue_build_ids(task_queue)` | `TaskQueueBuildIdRollout` | Instantané des cohortes par build-id, y compris workers sans version sous la cohorte `build_id` à `None`. |
| `await client.drain_task_queue_build_id(task_queue, build_id)` | `TaskQueueBuildIdRolloutState` | Marque une cohorte en drainage pour arrêter la prise de nouvelles tâches. Passez `build_id=None` pour les workers sans version. Idempotent. |
| `await client.resume_task_queue_build_id(task_queue, build_id)` | `TaskQueueBuildIdRolloutState` | Annule un drainage et autorise de nouveau le travail. Passez `build_id=None` pour les workers sans version. Idempotent. |

Les retours exposent les dataclasses imbriquées `TaskQueueAdmission`,
`TaskQueueTaskAdmission`, `TaskQueueQueryAdmission`, `TaskQueueBuildIdCohort`,
`TaskQueueBuildIdRollout` et `TaskQueueBuildIdRolloutState` pour vérifier capacité
serveur et déploiement par build-id sans analyser de prose. Le
[déploiement par build-id](/docs/polyglot/worker-build-id-rollout) détaille le
parcours complet. Les équivalents CLI sont `dw task-queue:build-ids`,
`dw task-queue:drain` et `dw task-queue:resume`.

### Opérations de workflow {#workflow-operations}

| Méthode | Retour | Échecs possibles |
| --- | --- | --- |
| `await client.start_workflow(...)` | `WorkflowHandle` | `WorkflowAlreadyStarted`, `InvalidArgument`, `Unauthorized`, `ServerError` |
| `await client.describe_workflow(workflow_id)` | `WorkflowExecution` | `WorkflowNotFound`, erreurs d'authentification/serveur |
| `await client.list_workflows(...)` | `WorkflowList` (une page) | Erreurs d'authentification/serveur |
| `client.iter_workflows(...)` | `AsyncIterator[WorkflowExecution]` | Les erreurs de page et l’annulation se propagent pendant l’itération. [Pagination](#workflow-list-and-history-pages). |
| `await client.list_workflow_runs(workflow_id)` | `WorkflowRunList` | `WorkflowNotFound`, erreurs d'authentification/serveur |
| `await client.describe_workflow_run(workflow_id, run_id)` | `WorkflowRun` | `WorkflowNotFound`, erreurs d'authentification/serveur |
| `await client.get_history(workflow_id, run_id, ...)` | une page d’historique décodé | `WorkflowNotFound`, erreurs d'authentification/serveur |
| `client.iter_history(workflow_id, run_id, ...)` | `AsyncIterator[dict[str, Any]]` | Les erreurs de page et l’annulation se propagent pendant l’itération. |
| `handle.iter_history(...)` | `AsyncIterator[dict[str, Any]]` | Même parcours de l’historique. Nécessite un handle avec un `run_id` explicite. |
| `await client.export_history(workflow_id, run_id)` | historique d'archivage décodé | `WorkflowNotFound`, erreurs d'authentification/serveur |
| `await client.signal_workflow(workflow_id, signal_name, args=None)` | reçu d’admission (`dict`) | `WorkflowNotFound`, `InvalidArgument`, erreurs d'authentification/serveur |
| `await client.query_workflow(workflow_id, query_name, args=None)` | reçu de requête (`dict`) | `QueryFailed`, `WorkflowNotFound`, erreurs d'authentification/serveur |
| `await client.update_workflow(workflow_id, update_name, args=None, ...)` | accusé de mise à jour (`dict`) | `UpdateRejected`, `UpdateValidationFailed`, `UpdateFailed`, `WorkflowNotFound`, erreurs d'authentification/serveur |
| `await client.cancel_workflow(workflow_id, reason=None)` | `None` | `WorkflowNotFound`, erreurs d'authentification/serveur |
| `await client.terminate_workflow(workflow_id, reason=None)` | `None` | `WorkflowNotFound`, erreurs d'authentification/serveur |
| `await client.repair_workflow(workflow_id)` | `WorkflowCommandResult` | `WorkflowNotFound`, erreurs d'authentification/serveur |
| `await client.archive_workflow(workflow_id, reason=None)` | `WorkflowCommandResult` | `WorkflowNotFound`, erreurs d'authentification/serveur |
| `await client.get_result(handle, poll_interval=0.5, timeout=30.0)` | sortie de workflow décodée | `WorkflowFailed`, `WorkflowCancelled`, `WorkflowTerminated`, `TimeoutError` |

`signal_workflow` renvoie le reçu d’admission avec son `request_id`. `query_workflow` et `WorkflowHandle.query` renvoient un reçu de requête ; lisez `receipt["result"]` pour la valeur décodée du handler, y compris lorsque celui-ci renvoie `None` avec succès. Voir le [guide du client Python](https://python.durable-workflow.com/reference/client/#read-a-query-result).

Le Python SDK 2.17.2 corrige les résultats Avro valides de requêtes contenant des octets. `result_envelope` reste la représentation de référence ; seule une projection JSON simple facultative impossible à encoder est omise. Les [contrôles sur installation du 2.17.2 publié / Server natif 3.9.1](https://github.com/durable-workflow/sdk-python/pull/318#issuecomment-6857958320) (linux/amd64, SQLite) vérifient les reçus de requête avec octets imbriqués et `None`, le remplacement à froid du Worker et les lectures de mise à jour d’attente à un résultat terminé null. La forme des retours de requête reste celle décrite ci-dessus. Ce patch n’annonce aucune capacité de nettoyage après timeout ni de politique de parallélisme. Les preuves antérieures de taille de finalisation de 2.17.1 gardent leur périmètre exact de version et d’expérience.

`update_workflow` utilise `wait_for="accepted"` par défaut. Son accusé peut
contenir `update_status="accepted"` et `result=None`. Avec
`wait_for="completed"`, `wait_timeout_seconds` borne l'attente. À son expiration,
l'accusé reste accepté et définit `wait_timed_out=True`. Seul
`update_status="completed"` identifie un résultat terminé, y compris `None`.
Conservez `update_id` pour [lire le résultat plus tard](https://python.durable-workflow.com/reference/client/#read-an-update-outcome).

`start_workflow` prend `workflow_type`, `task_queue` et un `workflow_id`
obligatoire, ainsi que les paramètres facultatifs `input`, `duplicate_policy`,
`memo`, `search_attributes`, `execution_timeout_seconds`, `run_timeout_seconds`,
`priority`, `fairness_key`, `fairness_weight` et `build_id`. Il n'a pas de
paramètre `business_key`. Toutes les données de
l'appelant sont enveloppées en Avro avant de traverser HTTP.

Utilisez `client.get_workflow_handle(workflow_id, run_id=None, workflow_type="")`
si un script connaît déjà l'identifiant et souhaite les méthodes d'un handle.

| Méthode `WorkflowHandle` | Méthode client équivalente |
| --- | --- |
| `await handle.result(...)` | `client.get_result(handle, ...)` |
| `await handle.describe()` | `client.describe_workflow(handle.workflow_id)` |
| `await handle.signal(name, args=None)` | `client.signal_workflow(...)` |
| `await handle.query(name, args=None)` | `client.query_workflow(...)` |
| `await handle.update(name, args=None, ...)` | `client.update_workflow(...)` |
| `await handle.cancel(reason=None)` | `client.cancel_workflow(...)` |
| `await handle.terminate(reason=None)` | `client.terminate_workflow(...)` |

Les deux opérations ferment immédiatement l'exécution Server avec des résultats
terminaux distincts. `cancel_workflow` n'envoie pas de demande coopérative au
code du workflow et n'exécute aucun nettoyage saga/finally. Utilisez
`request_cancellation()` avec des workers coopératifs pour un nettoyage borné.
Le [guide d'annulation coopérative](/docs/polyglot/cancellation) décrit politiques,
supervision et reprise. Pour annuler une partie d'un workflow pendant que
l'exécution se poursuit, utilisez une
[portée d'annulation](/docs/polyglot/cancellation#cancellation-scopes).

### Identité du workflow courant {#workflow-identity}

Depuis Python SDK 2.9.0, le code du workflow peut lire les propriétés en lecture
seule `ctx.workflow_id` et `ctx.run_id`. Ce sont des chaînes issues de la tâche
courante, identiques lors du rejeu. Après continue-as-new, l'identifiant du
workflow reste le même et le successeur reçoit son propre identifiant de run.
Ne le remplacez pas par un identifiant du prédécesseur passé en argument.

```python
from durable_workflow import workflow

@workflow.defn(name="identity")
class IdentityWorkflow:
    def run(self, ctx):
        identity = {"workflow_id": ctx.workflow_id, "run_id": ctx.run_id}
        yield ctx.schedule_activity("record_identity", [identity])
        return identity
```

Ces propriétés lisent l'identité locale de la tâche sans requête HTTP. Pour
consulter l'état hors du code du workflow, utilisez
`await client.describe_workflow(workflow_id)`. Utilisez
`await client.query_workflow(workflow_id, query_name)` pour l'état exposé par un
gestionnaire de requêtes enregistré. Les propriétés d'identité ne remplacent
aucune de ces opérations.

### Planifications {#schedules}

Les planifications utilisent `ScheduleSpec` pour les règles de calendrier ou
d'intervalle, et `ScheduleAction` pour le démarrage de workflow à chaque déclenchement.

| Méthode | Retour | Remarques |
| --- | --- | --- |
| `await client.create_schedule(...)` | `ScheduleHandle` | Crée une planification et renvoie un handle. |
| `await client.list_schedules()` | `ScheduleList` | Liste les planifications visibles. |
| `await client.describe_schedule(schedule_id)` | `ScheduleDescription` | Lit état, action, prochain déclenchement et compteurs. |
| `await client.update_schedule(schedule_id, ...)` | `None` | Modifie règles, action, chevauchement, dispersion temporelle, mémo, attributs de recherche ou note. |
| `await client.pause_schedule(schedule_id, note=None)` | `None` | Suspend les déclenchements futurs. |
| `await client.resume_schedule(schedule_id, note=None)` | `None` | Reprend une planification suspendue. |
| `await client.trigger_schedule(schedule_id, overlap_policy=None)` | `ScheduleTriggerResult` | Demande un déclenchement immédiat. |
| `await client.backfill_schedule(schedule_id, start_time=..., end_time=..., overlap_policy=None)` | `ScheduleBackfillResult` | Rattrape les fenêtres de déclenchement manquées. |
| `await client.get_schedule_history(schedule_id, *, limit=None, after_sequence=None)` | `ScheduleHistoryPage` | Renvoie une page d'audit ordonnée par `sequence` croissante. `limit` est borné côté serveur entre 1 et 500 (100 par défaut). `after_sequence` est un curseur non négatif issu du `next_cursor` précédent. Lève `ScheduleNotFound` si l'identifiant est inconnu. L'historique survit à `delete_schedule` pour auditer la suppression. |
| `client.iter_schedule_history(schedule_id, *, limit=None, after_sequence=None)` | `AsyncIterator[ScheduleHistoryEvent]` | Produit tous les événements d'audit en paginant jusqu'à `has_more=False`. Mêmes échecs que `get_schedule_history`. |
| `await client.delete_schedule(schedule_id)` | `None` | Supprime la planification. |

`client.get_schedule_handle(schedule_id)` renvoie `ScheduleHandle` avec méthodes
`describe`, `update`, `pause`, `resume`, `trigger`, `backfill`, `history`,
`iter_history` et `delete`, qui appellent leurs équivalents client.
`ScheduleHandle.history(...)` renvoie `ScheduleHistoryPage` et
`ScheduleHandle.iter_history(...)` un `AsyncIterator[ScheduleHistoryEvent]`.

`ScheduleHistoryPage` porte la liste ordonnée `events`, le drapeau `has_more`,
un entier `next_cursor` (ou `None` en dernière page), `schedule_id` et le
`namespace` propriétaire. Chaque `ScheduleHistoryEvent` porte `sequence`,
`event_type` (`ScheduleCreated`, `SchedulePaused`, `ScheduleResumed`,
`ScheduleUpdated`, `ScheduleTriggered`, `ScheduleTriggerSkipped` ou
`ScheduleDeleted`), `recorded_at`, les éventuels `workflow_instance_id` et
`workflow_run_id` des déclenchements, et le dictionnaire `payload` brut enregistré
par le plan de contrôle pour la transition.

### Événements de pont et méthodes du plan worker {#bridge-events-and-worker-plane-methods}

`await client.send_webhook_bridge_event(adapter, action=..., target=..., input=..., idempotency_key=..., correlation=None)`
renvoie `BridgeAdapterOutcome`, le même contrat de résultat lisible par machine
que `dw bridge:webhook`. C'est l'entrée Python pour une ingestion bornée depuis
des systèmes de type webhook.

Les méthodes worker bas niveau sont publiques pour les workers personnalisés
et tests de protocole. Les applications ordinaires doivent utiliser `Worker` :

| Groupe | Méthodes |
| --- | --- |
| Enregistrement worker | `register_worker` |
| Tâches de workflow | `poll_workflow_task`, `complete_workflow_task`, `fail_workflow_task`, `workflow_task_history` |
| Tâches de requête de lecture | `poll_query_task`, `complete_query_task`, `fail_query_task` |
| Tâches d'activité | `poll_activity_task`, `complete_activity_task`, `fail_activity_task`, `heartbeat_activity_task` |

Ces méthodes envoient `X-Durable-Workflow-Protocol-Version` et utilisent
`worker_token` s'il est configuré. Préférez `Worker`, sauf pour écrire un
adaptateur SDK ou un test de conformité du protocole.

`workflow_task_history(...)` pagine l'historique d'une tâche de workflow déjà
sous bail. Appelez-la uniquement après que `poll_workflow_task(...)` renvoie
`next_history_page_token` :

```python
page = await client.workflow_task_history(
    task_id="workflow-task-01",
    next_history_page_token="history-page-2",
    lease_owner="python-worker-1",
    workflow_task_attempt=2,
)
```

La requête utilise `next_history_page_token`, `lease_owner` et
`workflow_task_attempt`. La réponse décodée utilise les champs worker
`history_events`, `total_history_events` et `next_history_page_token`, pas les
noms d'historique d'exécution du contrôle `events` ou `next_page_token`.

### Workers {#workers}

Le registre expose les workers vus récemment et ce qu'ils peuvent exécuter.
Utilisez-le pour les déploiements par build-id, repérer les workers périmés à
retirer et réconcilier la capacité dans les scripts opérateur.

| Méthode | Retour | Échecs possibles |
| --- | --- | --- |
| `await client.list_workers(task_queue=None, status=None)` | `WorkerList` | Erreurs d'authentification/serveur. |
| `await client.describe_worker(worker_id)` | `WorkerDescription` | `WorkerNotFound`, erreurs d'authentification/serveur. |
| `await client.deregister_worker(worker_id)` | `dict[str, Any]` | `WorkerNotFound`, erreurs d'authentification/serveur. |

`list_workers` filtre côté serveur : `task_queue` limite à une file, `status`
à une chaîne d'état reconnue. Par défaut, tous les workers enregistrés de
l'espace de noms sont renvoyés.

`WorkerDescription` porte runtime, version SDK, build-id, types déclarés,
dernier battement de cœur et admission courante pour décider quelle cohorte
drainer ou quels workers retirer.

`deregister_worker` est idempotente côté serveur et retire un worker qui n'envoie
plus de battement de cœur pour garder capacité et `list_workers` à jour. Elle
n'interrompt pas les baux en cours.

### Attributs de recherche {#search-attributes}

Les attributs de recherche sont des métadonnées typées de l'espace de noms,
présentes sur les exécutions pour filtrage et indexation. Le client Python
reproduit la même interface de contrôle que la CLI.

| Méthode | Retour | Échecs possibles |
| --- | --- | --- |
| `await client.list_search_attributes()` | `SearchAttributeList` | Erreurs d'authentification/serveur. |
| `await client.create_search_attribute(name, attribute_type)` | `dict[str, Any]` | `InvalidArgument` pour doublon ou type non pris en charge, erreurs d'authentification/serveur. |
| `await client.delete_search_attribute(name)` | `dict[str, Any]` | `SearchAttributeNotFound`, `InvalidArgument` pour un attribut système, erreurs d'authentification/serveur. |

`SearchAttributeList` sépare définitions `system` et `custom` pour que les scripts
vérifient les clés du moteur (identifiant, état, type, début, etc.) avant de
refuser une clé personnalisée conflictuelle. Les valeurs `attribute_type`
acceptées sont `keyword`, `text`, `int`, `double`, `bool`, `datetime`, `keyword_list`.

### Maintenance système {#system-maintenance}

Scripts opérateur et automatisation d'astreinte pilotent les mêmes boucles que
`dw system:*` via le client. Chaque méthode exige un jeton administrateur,
sinon le serveur renvoie `Unauthorized`.

| Méthode | Retour | Équivalent CLI |
| --- | --- | --- |
| `await client.repair_status()` | `dict[str, Any]` | `dw system:repair-status` |
| `await client.repair_pass(run_ids=None, instance_id=None)` | `dict[str, Any]` | `dw system:repair-pass` |
| `await client.retention_status()` | `dict[str, Any]` | `dw system:retention-status` |
| `await client.retention_pass(run_ids=None, limit=None)` | `dict[str, Any]` | `dw system:retention-pass` |
| `await client.activity_timeout_status()` | `dict[str, Any]` | `dw system:activity-timeout-status` |
| `await client.activity_timeout_pass(execution_ids=None, limit=None)` | `dict[str, Any]` | `dw system:activity-timeout-pass` |

`repair_pass` effectue un passage de réparation. Sans filtre, il couvre tout
l'espace de noms. `run_ids` limite à une liste d'exécutions, `instance_id` à
une seule instance en cours.

Sans `run_ids`, `retention_pass` demande au Server de purger les exécutions
terminales expirées selon la politique, dans sa limite de balayage. Des
`run_ids` explicites ciblent directement les exécutions fermées et contournent
l'âge : ils peuvent purger un historique plus récent que la rétention bornée.
La rétention infinie et les protections d'exécutions archivées restent actives.
`retention_status()` décrit politique, seuil et liste éligible bornée sans
supprimer. Consultez la [procédure de rétention](./server.md#retention) avant
de raccourcir une politique ou de soumettre des cibles explicites.

`activity_timeout_pass` applique les échéances start-to-close et schedule-to-close
dépassées. Sans filtre, le serveur traite les exécutions expirées dans sa limite.
`execution_ids` cible une liste et `limit` borne un passage.

Ces méthodes ne lèvent pas d'erreur sans travail : les appels en période calme
renvoient les mêmes compteurs `passes` / `repaired` / `pruned` sans variation.
Elles peuvent être appelées sans risque depuis des scripts cron opérateur.

## Définir des workflows {#defining-workflows}

Les workflows sont des classes Python décorées avec `@workflow.defn`. La méthode `run` est une fonction synchrone ordinaire ou un générateur synchrone qui émet des commandes durables vers le serveur avec yield. Utilisez la forme générateur lorsque le workflow a besoin de travail durable ; `async def run` n’est pas pris en charge.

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

Le `name` de `@workflow.defn(name="...")` est la clé de type commune aux langages.
Il doit être une chaîne simple, pas un chemin de module ou une référence de classe Python.

### Signaux, requêtes de lecture et mises à jour {#signals-queries-and-updates}

Les signaux sont enregistrés dans l'historique durable et transmis aux
gestionnaires Python pendant la relecture :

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

L’attente appartient au workflow, pas à une activité. Son prédicat lit l’état du gestionnaire de signal reconstruit par rejeu ; le worker ne réserve aucun slot d’activité pour cette approbation. Le délai de la condition est distinct des échéances finies de l’exécution individuelle et de l’exécution logique du workflow. Pour terminer un travail externe, utilisez une activité courte qui soumet puis revient, ainsi qu’un [rappel corrélé](./polling-patterns.md#callback-and-signal-completion).

Les décorateurs de réception de requête et de mise à jour permettent de publier
des noms de gestionnaire stables. Les workers Python exécutent les requêtes
routées par le serveur en relisant l'historique validé puis en appelant le
gestionnaire sur cet état. Ils appliquent aussi les mises à jour acceptées
livrées par les tâches de workflow :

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

Le worker termine une requête routée en renvoyant son résultat au serveur.
Pour un validateur de mise à jour déclaré, il reçoit plutôt une tâche de
validation dédiée, relit l'état de référence et appelle uniquement le
validateur. Le serveur n'enregistre aucune acceptation et ne distribue aucun
gestionnaire avant réussite de la validation. Les workers avec validateurs
refusent l'enregistrement si la découverte n'annonce pas le contrat synchrone
de préacceptation. Rejet, worker absent ou incompatible, perte worker, délai
dépassé et achèvement dupliqué ou périmé rejeté par la protection de bail
restent des résultats typés explicites. Les workers Go, PHP, Rust et
TypeScript écrivent aussi des validateurs ; consultez
[Valider les mises à jour avant l’acceptation](../features/updates.md#validate-updates-before-acceptance).

### Échecs d’entrée et de relecture des mises à jour {#update-input-and-replay-failures}

Depuis la version 2.37.0 du SDK Python, si un worker ne peut pas décoder les arguments d’une mise à jour qui vient de lui être attribuée ou les associer à un gestionnaire typé, il fait échouer la mise à jour avant d’appeler le gestionnaire. Le worker signale `update_argument_decode_failed` avec un message fixe et l’exécution du workflow se poursuit.

Sans protection des payloads, Native Server refuse à la soumission les arguments qui ne respectent pas le contrat du gestionnaire de l’exécution et renvoie `invalid_update_arguments`. Aucun worker ne reçoit cette mise à jour. Avec la protection des payloads, le worker vérifie les arguments.

Sur Native Server 3.35.0, le reçu d’échec renvoyé à l’appelant contient un message et un identifiant d’échec. Le type d’exception apparaît uniquement dans l’événement d’historique `UpdateCompleted` sans protection. Avec la protection des charges utiles, Native enregistre `ProtectedUpdateFailed` et renvoie le message générique « Protected update execution failed. ». [Server #1508](https://github.com/durable-workflow/server/issues/1508) suit la conservation du code fixe pour les échecs protégés.

Si l’entrée ou le résultat d’une mise à jour enregistrée est illisible pendant la relecture, la tâche de workflow échoue avec `payload_type_mismatch` et le numéro de séquence de l’événement d’historique. Si le gestionnaire est absent, elle échoue avec `update_handler_unavailable`. Dans les deux cas, un worker compatible peut reprendre la même exécution. Lors de la relecture d’un succès enregistré, une exception du gestionnaire, un échec d’encodage ou un résultat différent produit `recorded_command_detail_mismatch`, qui bloque la relecture et nécessite une réparation.

### Cycle de vie des handlers {#handler-lifecycle}

**Validation publiée.** Le SDK Python 2.6.2 a introduit les contrôles de handlers ci-dessous. Les requêtes asynchrones et les validateurs d’updates routés par le serveur restent pris en charge. Consultez [SDK #177](https://github.com/durable-workflow/sdk-python/issues/177#issuecomment-6296781770) pour le périmètre corrigé.

Chaque relecture construit une nouvelle instance de workflow avant d’exécuter `run()`. Les signaux déjà enregistrés au démarrage du workflow sont appliqués après que `run()` atteint son premier `yield` ; le constructeur et l’initialisation précédant ce `yield` passent donc en premier. Les handlers de signaux et d’updates modifient cet état reconstitué. Les requêtes l’inspectent sans changer l’état durable ; les validateurs d’updates inspectent avant l’acceptation un état reconstitué qui ne sera pas conservé. Placez les commandes durables d’activités, de timers et de workflows enfants dans `run()`, pas dans un handler.

| Handler | Forme prise en charge et résultat d’un échec |
| --- | --- |
| `@workflow.signal` | Fonction synchrone. Une exception lors de l’application du signal pendant la relecture fait échouer l’exécution du workflow. |
| `@workflow.update` | Fonction synchrone. Une exception du gestionnaire d’une mise à jour qui vient d’être attribuée fait échouer cette mise à jour. |
| `@workflow.update_validator` ou `@update_method.validator` | Fonction synchrone ou `async def` sous le Worker. Une exception rejette l’update avant son acceptation. |
| `@workflow.query` | Fonction synchrone ou `async def` sous le Worker. Une exception du handler fait échouer la requête, pas l’exécution du workflow. |

La validation refuse les fonctions coroutine pour les signaux et les updates, ainsi que les fonctions génératrices ou génératrices asynchrones pour **tous** les types de handlers décorés, y compris les requêtes et les validateurs. Elle lève `InvalidWorkflowDefinition` à la définition, à l’enregistrement ou à la relecture, y compris pour les handlers hérités et les outils hors ligne. Les wrappers synchrones de signaux et d’updates ne peuvent pas contourner ces contrôles en renvoyant des valeurs asynchrones. Le renvoi de générateurs ou de générateurs asynchrones est refusé pour chaque type de handler. Ces restrictions n’interdisent pas le générateur synchrone utilisé par `run()`.

Pour une requête routée par le serveur, le Worker attend explicitement le résultat asynchrone sous l’échéance d’origine de la requête et l’autorité de prise de tâche et d’annulation. Cette attente n’accorde pas de nouveau budget et n’autorise pas de résultat après la perte de l’autorité. Pour la validation précédant l’acceptation, le Worker attend aussi le résultat asynchrone d’un validateur travaillant sur un état reconstitué qui ne sera pas conservé.

Les utilitaires locaux synchrones ne peuvent pas attendre de résultat asynchrone. `workflow.query_state()` refuse un résultat asynchrone avec `QueryFailed` et `workflow.validate_update()` le refuse avec `UpdateRejected`. Ils ferment les coroutines renvoyées au lieu de les laisser devenir des résultats d’opération.

### Contexte de workflow {#workflow-context}

Le `WorkflowContext` transmis à `run` fournit des opérations déterministes :

| Méthode | Description |
|--------|-------------|
| `ctx.schedule_activity(type, args)` | Planifier une activité, avec éventuellement une politique de tentative et des délais par appel |
| `ctx.start_timer(seconds)` | Attente durable |
| `ctx.start_child_workflow(type, args)` | Démarrer un enfant, avec éventuellement des tentatives et délais de workflow par appel |
| `yield [command, [...]]` | Joindre un groupe déterministe imbriqué d'activités, enfants, temporisateurs ou mixte dans l'ordre des entrées |
| `yield ctx.select({key: command, ...})` | Reprendre avec le premier membre validé durablement en gardant les handles des autres |
| `ctx.saga()` | Enregistrer et exécuter des compensations durables d'activité dans l'ordre inverse |
| `ctx.side_effect(fn)` | Capturer une valeur non déterministe |
| `ctx.get_version(change_id, min, max)` | Versionner le code du workflow sans risque |
| `ctx.upsert_search_attributes(attrs)` | Mettre à jour les attributs de recherche |
| `ctx.continue_as_new(*args)` | Redémarrer le workflow avec de nouvelles entrées |
| `ctx.now()` | Heure de début persistée du workflow, fixe pour ce run |
| `ctx.replay_now()` | Heure UTC sûre pour le replay qui avance : le début du run à l'entrée, puis l'heure enregistrée de chaque étape durable consommée |
| `ctx.random()` | Générateur pseudoaléatoire à graine fixée |
| `ctx.uuid4()` | UUID déterministe |
| `ctx.logger` | Logger silencieux pendant la relecture |

Avant d’augmenter `min` dans `ctx.get_version(...)` ou de supprimer une ancienne branche,
utilisez la [vérification de l’utilisation des versions](/docs/features/versioning/#check-version-usage)
pour identifier les exécutions ouvertes qui en dépendent encore. À partir de 2.56.0,
`await client.workflow_version_usage(workflow_type, change_id, min_version)`
la lit et renvoie une `WorkflowVersionUsagePage` ; passez son `next_cursor`
comme `cursor=` pour obtenir la page suivante.

### Nettoyage à l’expiration et budget d’historique {#timeout-cleanup-and-history-budget}

Le SDK Python 2.56.0 et ultérieur définit au démarrage le
[nettoyage déclenché par l’échéance](../features/timeouts.md#timeout-cleanup).
`Client.start_workflow()`, `signal_with_start()` et
`prepare_signal_with_start()` acceptent `timeout_cleanup_seconds`, envoyé
uniquement s’il est défini, et `ctx.start_child_workflow()` l’accepte pour un
enfant. Le SDK lève `ValueError` pour une marge hors de 1 à 86 400 secondes, ou
qui n’est pas plus courte que chaque délai d’expiration défini, avant
d’envoyer la requête. Lorsqu’aucun worker actif de la file n’annonce le
nettoyage à l’expiration, le démarrage lève `TimeoutCleanupNotSupported`, le
`422 timeout_cleanup_not_supported` du Server, avec la file dans `task_queue`.
Un worker Python annonce le nettoyage à l’expiration lorsqu’il s’exécute avec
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

`budget = yield ctx.history_budget()` renvoie le
[budget d’historique](../features/continue-as-new.md#history-budget) du Server
pour la tâche de workflow courante sous forme de `HistoryBudget` :
`event_count`, `size_bytes`, `fan_out`, `pressure`, `pressure_dimensions` et
`continue_as_new_recommended`. La première exécution enregistre la lecture dans
l’historique comme effet de bord, et chaque replay renvoie la valeur
enregistrée. Une boucle qui continue dans une nouvelle exécution sur
recommandation continue donc à la même itération à chaque replay. Chaque appel
enregistre un événement.

### Compatibilité à l’entrée et récupération {#entry-compatibility-and-recovery}

**Prise en charge publiée.** Le SDK Python 2.6.2 a introduit la protection d’entrée ci-dessous, avec le routage et la récupération dans Server 2.9.9. Ce sont les versions minimales pour ces fonctions. Installez les versions stables actuelles pour bénéficier des correctifs de sécurité.

Avant d’appeler `run(ctx, *start_input)`, le worker lie les arguments enregistrés à la signature d’entrée. Un argument obligatoire absent ou une arité incompatible lève `WorkflowEntryArgumentsMismatchError` avec le motif `workflow_entry_arguments_mismatch`, avant l’exécution du corps. Les valeurs par défaut ne complètent que les arguments omis. Les annotations Python ne sont toujours pas imposées : changer une annotation ne valide ni ne convertit les données enregistrées. Un `TypeError` levé dans un corps ordinaire ou générateur après une entrée réussie reste un échec applicatif.

Le worker annonce automatiquement `workflow_entry_arguments_validation`. Avec un Server qualifié, la tâche en échec est bloquée pour la relecture et l’exécution d’origine reste non terminale. Les anciens runtimes peuvent relancer cette tâche ; le refus côté SDK seul n’établit pas le contrat complet de récupération.

Inspectez l’exécution exacte avec `await client.describe_workflow_run(workflow_id, run_id)` et l’endpoint de débogage ciblant l’exécution. Après avoir restauré une méthode d’entrée compatible, utilisez la route HTTP de réparation ciblant l’exécution décrite dans la [procédure de récupération](../failures-and-recovery.md#service-entry-recovery). `await client.repair_workflow(workflow_id)` et `handle.repair()` résolvent au contraire l’exécution actuelle de l’instance ; aucun n’accepte d’argument d’identifiant d’exécution. Préservez l’entrée, l’historique, le namespace, la file, le build et les échéances d’origine. Pour les changements de commandes, placez `ctx.get_version` dans cette méthode compatible et qualifiez la relecture à froid avec le [routage des définitions](./worker-compatibility-routing.md#definition-fingerprint-evolution).

### Temps du workflow et attentes durables {#workflow-time-and-durable-waits}

Pendant la relecture par le worker, `ctx.now()` renvoie **l'heure de début
persistée du run**. Elle n'avance pas après une activité, un temporisateur, un
signal ou une autre étape durable. Les relectures à froid du même historique
renvoient cette même valeur initiale. Un successeur continue-as-new possède sa
propre heure de début, sans conserver l'ancrage de l'horloge du prédécesseur.

L'[implémentation Python publiée](https://github.com/durable-workflow/sdk-python/blob/150c6f6bc14e3516f75cc615b2f75f093ed84ea1/src/durable_workflow/workflow.py#L2594-L2601)
utilise `WorkflowStarted.payload.timestamp` s'il est présent, sinon la valeur
canonique `WorkflowStarted.recorded_at`. Une heure persistée absente ou invalide
produit une erreur d'horloge explicite, sans autoriser la lecture de l'horloge
murale du worker. C'est le contrat à début fixe établi dans
[SDK #146](https://github.com/durable-workflow/sdk-python/issues/146).

Attendez une opération durable plutôt que de boucler jusqu'à ce que `ctx.now()` change :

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

La fin durable du temporisateur reprend le workflow. Les deux horodatages
renvoyés sont la même heure de début. Une boucle comme
`while ctx.now() < deadline` ne devient pas fausse simplement parce que des
temporisateurs se déclenchent.

Pour un délai relatif, utilisez `yield ctx.start_timer(seconds)` ou
`yield ctx.sleep(seconds)`. Utilisez la [sélection de la première fin](#first-completion-selection)
pour mettre un travail en concurrence avec un temporisateur durable. Définissez
`execution_timeout_seconds` et `run_timeout_seconds` dans
`client.start_workflow(...)` lorsque Server doit imposer une échéance au
workflow, y compris lorsque les workers sont arrêtés. Le délai d'attente HTTP
ou de `get_result()` limite seulement cette requête locale ; il ne remplace
pas l'échéance persistée du workflow. Transmettez explicitement une échéance
applicative en entrée de continue-as-new pour la conserver, sans remplacer
l'échéance d'exécution initiale de Server.

Pour mesurer le temps écoulé au sein d'un appel d'activité, lisez une horloge
monotone dans cette activité et renvoyez la durée dans son résultat. Pour une
échéance UTC externe, faites vérifier l'horloge externe faisant autorité par une
activité et renvoyez sa décision ; le workflow relit ce résultat enregistré.
Ne comparez jamais des horodatages UTC à des valeurs monotones et ne soustrayez
pas des mesures monotones de processus ou d'hôtes différents. La soustraction
de `ctx.now()` ne mesure en Python ni le temps de traitement actif ni le temps
mural écoulé.

#### Horloge de replay qui avance {#advancing-replay-clock}

`ctx.replay_now()` est une horloge UTC supplémentaire qui avance avec
l'historique consommé. Les SDK Rust (`WorkflowContext::replay_now()`) et PHP en
mode service (`WorkflowContext::replayNow()`) fournissent la même horloge.

- À l'entrée ordinaire du workflow, avant toute étape durable, elle renvoie le
  début canonique du run (pour un successeur de redrive, le début du run d'origine). Server 3.6.0 et versions ultérieures envoient cet
  instant avec chaque tâche de workflow sous la forme `replay_clock`. Les heures
  d'insertion dans l'historique, de distribution et de bail ne sont jamais
  utilisées à la place.
- Après une étape durable prise en charge, elle renvoie l'heure enregistrée de
  cette étape : activités, temporisateurs, workflows enfants, groupes validés et
  sélections durables dans chaque SDK.
- Une attente de condition marquée pour l'horloge de résolution v1 renvoie son
  instant de résolution enregistré lorsqu'un signal la satisfait. Toute autre
  attente de condition satisfaite conserve la valeur précédente. Une attente de
  condition qui expire renvoie l'heure enregistrée de son temporisateur
  d'expiration. Voir [Attentes de conditions](#condition-wait-clock).
  Une attente de signal satisfaite dans Rust (Rust SDK 4.32.0 et ultérieur)
  conserve aussi la valeur précédente, pour la même raison.
- Les lectures répétées entre étapes durables renvoient la même valeur, et chaque replay du run renvoie les mêmes valeurs. L'horloge n'est pas garantie monotone : une limite prouvée ultérieure peut porter une heure enregistrée antérieure.

En Python, un groupe parallèle terminé qui ne contient que des temporisateurs
durables simples utilise l'heure de déclenchement enregistrée la plus récente,
à la milliseconde près. En cas d'égalité, l'horloge renvoie l'heure enregistrée
du premier temporisateur déclaré, avec sa précision d'origine.

Les versions publiées des SDK PHP, Python et Rust et de l'exécuteur Workflow
pour workers externes ont renvoyé la même heure de replay pour un groupe mêlant
une activité et un temporisateur. Si les heures enregistrées s'arrondissent à
la même milliseconde canonique, l'horloge renvoie celle du premier élément
déclaré avec sa précision d'origine.
[Test de replay des versions publiées](https://github.com/durable-workflow/.github/issues/215#issuecomment-7317452326)

Après une sélection durable validée, chaque SDK et l'exécuteur Workflow pour
les workers externes renvoient l'heure enregistrée de `SelectionResolved`.
Elle garde toute sa précision si un autre membre se termine plus tard. Il faut
pour cela PHP SDK 3.36.0, Python SDK 2.30.0, Rust SDK 4.29.0 ou Workflow
2.46.5 ; les versions antérieures signalent l'horloge comme indisponible après
une sélection.
[Vérification PHP](https://github.com/durable-workflow/.github/issues/215#issuecomment-7309831205) · [Vérification Python](https://github.com/durable-workflow/.github/issues/215#issuecomment-7317452326) · [Vérification Rust](https://github.com/durable-workflow/.github/issues/215#issuecomment-7310763814) · [Vérification Workflow](https://github.com/durable-workflow/.github/issues/215#issuecomment-7311923901)

##### Attentes de conditions {#condition-wait-clock}

Ce que renvoie l'horloge après une attente de condition satisfaite dépend du
marquage de l'attente pour l'horloge de résolution v1.

**Attentes marquées.** Un worker qui enregistre la capacité
`condition_wait_resolution_clock` marque chaque nouvelle attente de condition
racine qu'il ouvre avec `condition_wait_resolution_clock_policy: "task_start_v1"`,
lorsque le Server l'autorise sur cette tâche de workflow. L'ouverture enregistre
la politique, et chaque réouverture de la même attente la conserve. Une attente
située dans une portée d'annulation ou dans une sélection n'est pas marquée.

Lorsqu'un signal satisfait une attente marquée, la lecture après l'attente
renvoie l'instant que le Server a fixé pour cette résolution. Le Server le fixe
lorsqu'il crée la tâche de workflow pour le signal ou pour l'évaluation du
prédicat qui le suit, avant l'exécution de tout code du workflow. Il conserve
cet instant à travers les nouvelles tentatives de poll, les nouveaux baux et
les nouvelles tentatives de tâche ; la première exécution peut donc le lire. Le
worker confirme l'attente dans la première tâche qui s'exécute au-delà de
celle-ci, et le Server enregistre le même instant sur `ConditionWaitSatisfied` :

```json
{
  "condition_wait_resolution_clock": {
    "schema": "durable-workflow.condition-wait-resolution-clock/v1",
    "resolved_at": "2026-11-12T10:00:00.123456Z"
  }
}
```

Le replay lit cette charge utile : la première exécution, un worker de
remplacement et un replay hors ligne de l'historique exporté lisent donc le même
instant. Le `recorded_at` de l'événement enregistre toujours le moment où
l'événement a été inséré. Sur le Server natif, une mise à jour qui satisfait une
attente marquée à entrées ordonnées utilise le même instant via la résolution
explicite de l'attente. Une mise à jour ne fait pas avancer l'horloge après
toute autre attente.

Une attente marquée conserve la valeur précédente, et sa satisfaction est
enregistrée sans horloge, lorsqu'aucun instant ne lui est associé :

- un temporisateur, un résultat d'activité ou toute autre tâche qui n'est pas
  le signal de cette attente est la première tâche à s'exécuter au-delà de
  l'attente ;
- plus d'une attente marquée est ouverte au moment où la tâche est prise à bail ;
- l'instant fixé est antérieur à l'ouverture de l'attente.

Un réveil qui laisse le prédicat faux n'enregistre aucune satisfaction et ne
fait pas avancer l'horloge. Si le `condition_wait_resolution_clock` enregistré
est présent mais invalide, par exemple avec une version de schéma inconnue ou un
`resolved_at` qui n'est pas en UTC canonique avec six décimales, l'horloge est
indisponible à partir de ce point.

**Autres attentes satisfaites.** Une attente sans la politique, ainsi que toute
satisfaction enregistrée sans l'horloge, laisse l'horloge là où elle était : la
lecture après l'attente renvoie la valeur que le workflow a lue juste avant, y
compris une valeur indisponible. Il en va de même à la première exécution et à
chaque replay. Cela couvre les historiques enregistrés avant l'horloge v1, les
attentes ouvertes par des workers ou des Servers plus anciens, un prédicat déjà
vrai et une attente rouverte avant d'être satisfaite. Sans l'instant fixé, le
Server écrit `ConditionWaitSatisfied` seulement quand la tâche de workflow qui a
évalué le prédicat se termine. Le code qui suit l'attente s'est alors déjà
exécuté : la première exécution ne peut donc pas lire cette heure.

**Expirations.** Une attente de condition qui expire renvoie l'heure enregistrée de son
`TimerFired` d'expiration de condition. Le Server enregistre cet événement
quand le temporisateur se déclenche, avant la tâche de workflow qui reprend le
code ; la première exécution et chaque replay lisent donc le même instant. Un
événement Core `ConditionWaitTimedOut` n'est utilisé que s'il porte ce même
instant. Une expiration enregistrée à un autre moment conserve la valeur
précédente. Cela inclut une attente à entrées ordonnées, dont le worker écrit
l'expiration quand sa tâche se termine.

**Versions.** L'horloge des attentes marquées nécessite PHP SDK 3.39.0, Python
SDK 2.32.0 ou Rust SDK 5.1.0, avec Server natif 3.34.0 ou Workflow 2.48.0. La
règle d'expiration et la règle de la valeur précédente nécessitent PHP SDK
3.37.0, Python SDK 2.31.0 ou Rust SDK 4.31.0. L'horloge versionnée de l'exécuteur
Workflow pour les workers externes suit les mêmes règles. L'exécution intégrée
sur Workflow 2.48.0 enregistre le même `condition_wait_resolution_clock`
lorsqu'une attente de condition racine est satisfaite, à l'instant que lit
`Workflow::now()` ; un SDK en mode service qui rejoue cet historique lit donc la
même valeur. Les historiques intégrés antérieurs n'ont pas d'horloge
enregistrée, et les SDK du mode service conservent la valeur précédente après
ces attentes.

**Flottes de workers mixtes.** Un run qui enregistre la politique ou une
horloge de résolution nécessite la capacité `condition_wait_resolution_clock`
pour ses tâches de workflow, ses requêtes et ses validations de mise à jour, y
compris après l'import d'un historique intégré doté d'une horloge enregistrée.
Tant que la file de tâches du run n'a aucun worker actif doté de cette capacité
pour son type de workflow, la tâche attend et les diagnostics du run signalent
`condition_wait_resolution_clock_worker_unavailable`. Mettez à niveau chaque
réplique du Server qui sert la file avant de déployer des workers qui écrivent
la politique. Sur Workflow, exécutez `php artisan migrate` et mettez d'abord à
niveau chaque réplique de Core.

**Mise à niveau.** Une attente conserve le choix enregistré à son ouverture :
les runs en cours sont donc rejoués sans changement. Après la mise à niveau,
une attente satisfaite par un signal et ouverte par un worker doté de la
capacité renvoie son instant de résolution au lieu de la valeur précédente. Les
versions de Python antérieures à 2.31.0 signalent l'horloge comme indisponible
après une attente de condition. Les versions de PHP antérieures à 3.37.0 et de
Rust antérieures à 4.31.0 rejouent l'heure de `ConditionWaitSatisfied`, que
leur première exécution ne pouvait pas lire. Un workflow en cours qui bifurque
selon la lecture faite après une attente de condition prend l'autre branche
lorsqu'il est rejoué sous une règle différente. Placez ce code derrière une
vérification de version ou laissez d'abord ces runs se terminer.
[Cas de conformité partagé](https://github.com/durable-workflow/.github/tree/main/conformance/replay-clock) ·
[Vérification publiée](https://github.com/durable-workflow/.github/pull/526#issuecomment-7357693913)

Une boucle à échéance autour d'un temporisateur durable se termine donc, et
l'écart entre des lectures effectuées après deux étapes durables mesure leur
temps écoulé enregistré :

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

Lorsque le SDK ne peut pas prouver l'heure, `ctx.replay_now()` lève
`ReplayClockUnavailable` au lieu d'utiliser une autre heure :

- à l'entrée avec une tâche sans porteur : Servers antérieurs à 3.6.0, ou run
  dont Server ne peut pas prouver le début ;
- après des opérations en ligne et locales, comme les effets de bord, les
  marqueurs de version, les mises à jour de mémo et d'attributs de recherche,
  et les activités locales. Elles restent indisponibles jusqu'à ce que Core
  définisse une heure persistée pour ces étapes ;
- après d'autres modes de groupe et dans les portées d'annulation ;
- après une attente de condition satisfaite dont l'horloge de résolution
  enregistrée est présente mais invalide ;
- dans les gestionnaires de requête : toujours en PHP, et en Python et Rust sauf si l'historique interrogé se termine sur une limite scalaire prise en charge (les limites groupées ne donnent pas d'heure de requête).

Une `ReplayClockUnavailable` non gérée fait échouer le workflow comme toute
autre exception.

##### Les lectures d'horloge après une étape en ligne ne sont pas portables {#inline-step-clock-reads}

Les étapes en ligne sont les effets de bord, les marqueurs de version, les mises
à jour de mémo et d'attributs de recherche, et les activités locales. Tant que
Core ne définit pas d'heure persistée pour elles, une lecture d'horloge
immédiatement après l'une d'elles n'est portable ni entre runners ni dans des
flottes mixtes :

- Les SDK en mode service (le SDK PHP, Python et Rust) y signalent l'horloge
  comme indisponible.
- Dans le moteur intégré, `Workflow::now()` passe à l'heure enregistrée de
  l'étape.
- Dans le runner des workers externes (le `WorkflowFiberRunner` du protocole
  worker du paquet intégré, que les workers PHP externes utilisent via le
  bridge), les effets de bord, les mises à jour de mémo et d'attributs de
  recherche et les marqueurs de version se comportent de la même façon : une
  première exécution conserve l'heure de la limite précédente, tandis qu'une
  relecture lit l'heure enregistrée de l'étape. Pour les marqueurs de version,
  cette divergence est conservée délibérément : remplacer la fixture de
  relecture épinglée `repeated-version-legacy-clock-boundaries` modifierait la
  sortie de relecture des runs déjà en cours.
- La lecture diffère donc chaque fois que la première exécution a eu lieu dans
  le runner des workers externes, y compris dans une flotte composée uniquement
  de workers externes, et chaque fois qu'un run peut passer d'un runner à
  l'autre, car les premières exécutions intégrées et externes lisent des heures
  différentes.

Ne vous fiez pas à une lecture d'horloge immédiatement après une étape en
ligne : lisez l'horloge après l'étape durable suivante.

Python et Rust reconstruisent le workflow à partir de l'historique pour
répondre à une requête ou à une validation de mise à jour avant acceptation. Si
le workflow reconstruit lit l'horloge à l'entrée et que la tâche n'a pas de
`replay_clock` (les Servers antérieurs à 3.30.0 ne
l'envoient jamais sur ces tâches), la requête ou la validation échoue au lieu de
répondre avec un état que la tâche de workflow n'a jamais calculé. Le SDK PHP ne
reconstruit jamais le corps du workflow pour les requêtes ou les mises à jour.

Le replay hors ligne (`replay()`, `Replayer.replay()`, `replay_history()`) reçoit l'objet de la tâche sous la forme `replay_clock_entry`. Le `WorkflowEnvironment` en mémoire ne fournit pas de porteur ; les lectures d'entrée y sont donc indisponibles.

**État de publication.** La valeur d'entrée (les trois SDK) et la règle pour les requêtes et les validations (Python et Rust) arrivent dans le SDK PHP 3.32.0, le SDK Python 2.24.0 et
le SDK Rust 4.25.0 et nécessitent Server 3.6.0 ou ultérieur. Le porteur sur les tâches de
requête et de validation arrive dans Server 3.30.0. Le runner du protocole worker
du paquet embarqué (`WorkflowFiberRunner`) accepte le porteur à partir de
Workflow 2.42.0 : dès que le code qui construit le runner le lui transmet,
`Workflow::now()` à l'entrée renvoie le début canonique de l'exécution. Les
versions antérieures des SDK signalent l'entrée comme indisponible.

**Mise à niveau.** Un workflow en cours dont le code bifurque selon que la
lecture d'entrée est indisponible, par exemple en interceptant
`ReplayClockUnavailable`, prend l'autre branche au replay après la mise à niveau, pendant un déploiement progressif qui mélange anciens et nouveaux workers, ou après une mise à niveau de Server vers 3.6.0. Placez ce code derrière `ctx.get_version(...)` ou laissez ces runs se
terminer d'abord. `ctx.now()` conserve son heure de début fixe : les runs qui le
lisent sont rejoués sans changement.

#### Différences d'horloge entre SDK {#clock-differences-across-sdks}

Ces API sont déterministes lorsqu'elles existent, mais ne partagent pas une même horloge :

| Surface d'écriture | Appels répétés et étapes durables | Successeur continue-as-new |
| --- | --- | --- |
| PHP en mode service `WorkflowContext::replayNow()` | Renvoie l'heure enregistrée aux étapes prises en charge. | Commence au début propre du run successeur. |
| Python `ctx.now()` | Fixe l'heure de début persistée de ce run, même après un temporisateur ou une activité. | Utilise l'ancrage initial du run successeur. |
| Python `ctx.replay_now()` | Commence au début du run et avance jusqu'à l'heure enregistrée de chaque étape consommée prise en charge. Voir [Horloge de replay qui avance](#advancing-replay-clock). | Commence au début propre du run successeur. |
| Rust en mode service `WorkflowContext::replay_now()` | Renvoie l'heure enregistrée aux étapes prises en charge. | Commence au début propre du run successeur. |

Les horloges du mode service partagent un contrat. Si vous portez un workflow depuis
la bibliothèque Laravel intégrée, notez que son `Workflow::now()` passe aussi à l'heure enregistrée d'une étape en ligne comme un effet
de bord, là où les horloges du mode service signalent l'heure comme
indisponible ; une telle lecture n'est donc pas portable (voir
[Les lectures d'horloge après une étape en ligne ne sont pas portables](#inline-step-clock-reads)).
Il passe aussi à l'heure de résolution d'une attente de condition satisfaite.
Les horloges du mode service ne lisent cette heure que lorsque la satisfaction
enregistre une horloge de résolution v1, et conservent sinon la valeur
précédente (voir
[Attentes de conditions](#condition-wait-clock)). Transposez l'opération durable et la politique d'échéance plutôt
que de supposer que chaque assistant d'horloge se comporte de la même façon.

#### Ordonner les événements émis avec des séquences {#order-emitted-events-with-sequence-values}

Un horodatage de workflow n'est pas une clé d'ordre des événements. Tous les
événements Python horodatés avec `ctx.now()` peuvent avoir la même heure.
Utilisez les [offsets des Workflow Streams](./workflow-streams.md) ou un
compteur déterministe local au workflow. Associez un compteur local au run à
`run_id` ; transmettez-le explicitement via continue-as-new si l'application
a besoin d'une séquence logique unique. Les horodatages ne donnent pas d'ordre
global aux streams ou runs indépendants.

Les lectures répétées de `ctx.replay_now()` entre étapes durables renvoient elles aussi une seule valeur ; ne l'utilisez donc pas non plus pour ordonner des événements.

### Tentatives et délais d'activité {#activity-retries-and-timeouts}

Depuis Native Server 3.35.0, les activités distantes nouvellement planifiées sans délai start-to-close, schedule-to-close ou de heartbeat disposent d’une heure par tentative. Consultez les [règles de délai et le paramètre de namespace](./activity-options.md#default-remote-activity-deadline). Sans politique de nouvelle tentative, une activité n’a droit qu’à [une tentative](./activity-options.md#default-attempts).

Utilisez `ActivityRetryPolicy` et les arguments nommés de délai de
`ctx.schedule_activity(...)` si un appel nécessite un budget ou une échéance
différents du comportement par défaut à tentative unique :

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

`ActivityRetryPolicy.exponential(...)` (Python SDK 2.18.0 et versions ultérieures) génère les délais avec un intervalle maximal de 60 secondes par défaut. Pour neuf tentatives au total, les nouvelles tentatives attendent `1, 2, 4, 8, 16, 32, 60, 60` secondes. Passez une valeur finie de `maximum_interval_seconds` pour choisir un autre plafond ; `None`, les infinis et NaN sont refusés. Le constructeur `ActivityRetryPolicy(...)` conserve son comportement antérieur : sans `maximum_interval_seconds`, ou avec `None`, aucun plafond ne s'applique. Les délais générés sont enregistrés avec l'activité planifiée ; les historiques enregistrés par des versions antérieures du SDK sont donc rejoués avec leurs délais d'origine. Pour une activité locale, passez `ActivityRetryPolicy.exponential(...).to_dict()` comme `retry_policy`.

`start_to_close_timeout` borne une tentative après démarrage par le worker.
`schedule_to_close_timeout` borne toute l'exécution d'activité à travers les
tentatives. `heartbeat_timeout` exige que les activités longues appellent
`activity.context().heartbeat(...)` avant expiration de l'intervalle. La
politique est figée dans l'exécution durable à sa planification. Les déploiements
ultérieurs ne changent donc pas les tentatives en cours.

`ctx.schedule_activity(..., queue="payments-v2")` choisit la file d’une nouvelle exécution d’activité. Les activités déjà enregistrées, leurs nouvelles tentatives et tâches réparées conservent la file d’origine. Modifier `Worker.task_queue` ne déplace ni ces tâches ni la file de workflow des exécutions existantes. Gardez l’ancien pool compatible disponible jusqu’à avoir pris en compte toutes les dépendances ; voir les [files d’activité enregistrées](./task-matching-dispatch.md#recorded-activity-queues).

### Règles de déterminisme {#determinism-rules}

Le code du workflow est relu depuis l'historique. Il ne doit effectuer aucune
opération non déterministe directement :

- Aucune entrée/sortie : appels HTTP, fichiers, requêtes de base
- Aucun `datetime.now()` ou `time.time()` : utilisez `ctx.now()` uniquement comme ancrage fixe du début du run et des temporisateurs durables pour les attentes.
- Aucun `random.random()` : utilisez `ctx.random()`
- Aucun `uuid.uuid4()` : utilisez `ctx.uuid4()`

Tout non-déterminisme doit passer par le contexte ou être capturé avec `ctx.side_effect()`.

#### Blocs finally et gestionnaires de contexte {#workflow-cleanup}

**SDK 2.12.2 et versions ultérieures.** Une suspension n'est pas une sortie du
workflow. Lors de la libération d'une relecture suspendue, Python peut exécuter
les blocs `finally` et les sorties de `with`. Le SDK ignore les commandes
durables et les messages de `ctx.logger` produits uniquement par cette
libération ; les requêtes de lecture observent l'état au niveau de la commande
en attente. Une fin, un échec ou une annulation coopérative réels exécutent le
nettoyage via l'historique normal ; la relecture à froid utilise les résultats enregistrés.

Évitez les E/S directes dans ces blocs. Planifiez le nettoyage externe comme
une activité avec `yield ctx.schedule_activity(...)` et encadrez cette activité
par `with ctx.cancellation_shield():` si elle doit se terminer après l'annulation coopérative.

### Distribution parallèle {#fan-out}

Émettez une liste de commandes avec yield pour les exécuter simultanément :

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

Le worker émet une commande ordinaire par feuille durable et ajoute les champs
stables partagés `parallel_group_*` et le chemin complet de l'extérieur vers
l'intérieur. L'historique peut fermer les membres dans tout ordre. La relecture
associe toujours résultats et échecs à leur position d'entrée durable. Un
doublon terminal exact est ignoré. L'historique en attente après redémarrage et
l'historique entièrement terminé reconstruisent le même groupe sans replanifier
le travail terminé.

### Sélection du premier achèvement {#first-completion-selection}

Utilisez `ctx.select()` si deux membres indépendants doivent démarrer
ensemble mais que le workflow peut avancer après l’achèvement de l’un d’eux.
Native Server n’admet que les paires qu’il liste dans `selection_member_pairs`,
comme une activité et un temporisateur ou une condition et un temporisateur,
et refuse les autres formes ; consultez
[les paires de sélection](../features/concurrency.md#selection-pairs) :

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

`SelectionResult` inclut clé stable, index d'entrée, nature d'opération et
identité durable du gagnant, son résultat typé et toutes les instances
`DurableOperationHandle`. `yield handle.await_result()` attend plus tard un
autre membre. `yield handle.cancel()` enregistre une demande explicite sans
résultat. Seul l'historique validé `SelectionOperationCancelled` prouve que
l'annulation a gagné. La relecture dépasse une demande non marquée et
`await_result()` renvoie encore un achèvement validé avant elle. Elle consomme
le gagnant persisté même si un historique ultérieur contient d'abord un autre
achèvement. Livraisons externes dupliquées ou désordonnées ne remplacent pas
un gagnant déjà validé.

### Compensation saga {#saga-compensation}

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

Après échec, la saga exécute des commandes d'activité ordinaires séquentiellement
dans l'ordre inverse d'enregistrement. Le `cancel_workflow` terminal ne reprend
pas le workflow pour compenser. La fonction utilitaire s'arrête au premier échec de
compensation. `SagaCompensationFailed` conserve échec initial, échec de
compensation, type d'activité et ordre d'enregistrement déterministe comme
diagnostics structurés.

### Workflows enfants {#child-workflows}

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

`execution_timeout_seconds` borne l'exécution logique de l'enfant à travers
tentatives et exécutions continue-as-new. `run_timeout_seconds` borne chaque
tentative d'exécution enfant. Le délai de nouvelle tentative s'applique après
échec d'une exécution. Une commande de démarrage invalide est une erreur de
protocole, sans nouvelle tentative enfant.

Passez `workflow_id="order-42-shipment"` pour donner cet identifiant à
l'enfant au lieu d'un identifiant attribué par le Server. L'identifiant compte
de 1 à 128 lettres ASCII, chiffres ou `._:-`, et n'est ni `.` ni `..` ; toute
autre valeur lève `ValueError`. Le Server doit annoncer
`child_workflow_explicit_id` ; sinon le Worker fait échouer la tâche de
workflow avec `child_workflow_explicit_id_unavailable` avant toute soumission.
Un identifiant qui nomme déjà un workflow du namespace est refusé avec
`409 child_workflow_id_unavailable`. Le replay refuse un identifiant modifié
avec `child_workflow_id_changed`. Consultez
[Workflows enfants](../features/child-workflows.md#child-options).

### Continue-as-new {#continue-as-new}

Pour les workflows longs, continue-as-new remet l'historique à zéro :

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

## Définir des activités {#defining-activities}

Les activités sont des fonctions Python asynchrones décorées par `@activity.defn`.
Contrairement aux workflows, elles peuvent effectuer des entrées/sorties librement.

```python
from durable_workflow import activity

@activity.defn(name="send_email")
async def send_email(to: str, subject: str, body: str) -> dict:
    # Activities can do I/O: HTTP calls, database queries, etc.
    response = await some_email_client.send(to=to, subject=subject, body=body)
    return {"message_id": response.id, "sent": True}
```

Le `name` est la clé commune aux langages. Un workflow PHP peut planifier une
activité `"send_email"` exécutée par un worker Python, et inversement.

### Contexte d'activité {#activity-context}

Dans une activité, accédez aux métadonnées et au battement de cœur avec `activity.context()` :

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

#### Identité de l’exécution logique d’une activité {#activity-identity}

Python SDK 2.15.0 et les versions suivantes exposent le champ facultatif en
lecture seule `activity.context().info.activity_execution_id`. Il identifie
une exécution logique d’activité à travers ses nouvelles tentatives.
`info.workflow_id` et `info.run_id` identifient l’instance de workflow et le run
auxquels elle appartient. Utilisez cet identifiant logique comme clé
d’idempotence du service externe. Les identifiants de tâche et de tentative
changent lors d’une nouvelle tentative et ne doivent pas le remplacer.

Les identifiants d’exécution absents, invalides ou blancs restent `None`, y
compris dans les anciens claims. Les chaînes reçues non blanches conservent
leur forme exacte. Si une opération exige cette clé, refusez-la avant l’effet
externe lorsque l’identifiant est indisponible. Les activités acheminées vers
une session utilisent l’identité de leur claim ordinaire. Les activités locales
préparées utilisent l’identifiant d’exécution de leur reçu d’admission validé.
Les activités locales inline n’ont pas d’identifiant d’exécution admis et
exposent `None`, tout en conservant les identifiants du workflow et du run
parents. Les mocks sans Server ne créent pas d’identité d’activité Server.

L’exemple en mode service se trouve dans le [guide du SDK sur le helper de clé d’idempotence et l’identité d’activité](https://python.durable-workflow.com/sdk-reference/#activity-execution-identity).
Attribuez des suffixes d’opération stables aux différentes opérations externes
et vérifiez que le service destinataire respecte la clé. Un identifiant
d’exécution est une métadonnée publique, pas une preuve d’un claim actif ni
une autorisation d’effet externe. Conservez les identifiants d’accès, le
fencing de la tentative courante et la réconciliation des résultats. Le
[reçu de nouvelle tentative ordinaire avec le paquet publié](https://github.com/durable-workflow/.github/issues/211#issuecomment-6869562527)
lie Python SDK 2.17.2 à Server natif 3.9.2. Il prouve une identité logique
d’exécution, de workflow et de run stable, avec des identifiants de tâche et
de tentative distincts entre les tentatives 1 et 2. Les comportements locaux
et de session gardent leur portée définie séparément. Consultez les
[garanties d’exécution](../constraints/execution-guarantees.md#service-activity-identity)
pour le contrat d’idempotence commun.

#### Politique de reprise reçue et tentative initiale {#activity-retry-metadata}

Nécessite Python SDK **2.12.0 ou ultérieur**. `info = activity.context().info`
expose le `attempt_number` initial et un instantané immuable `retry_info`.
`info.retry_info.policy()` renvoie une nouvelle copie, y compris les champs inconnus.

Une politique absente et `retry_policy: null` à la racine ont une limite inconnue.
`policy_provided` distingue les deux cas (`False` et `True`).
Un objet de politique reçu avec `max_attempts: null` signifie explicitement
des tentatives illimitées : `is_unlimited()` renvoie `True`, tandis que
`max_attempts()` reste `None`. Pour une limite entière positive,
`max_attempts()` renvoie cette limite et `is_last_configured_attempt()` la
compare à la tentative initiale. Si la limite est inconnue, ce dernier test
renvoie `None`.

Ce test décrit le budget reçu. Une annulation, une échéance, la fermeture du
workflow ou un échec sans reprise peuvent arrêter l'exécution plus tôt.
Les callbacks distants ordinaires et supervisés reçoivent l'instantané initial.
Les callbacks locaux inline et préparés n'héritent pas de la politique distante du parent.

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

#### Envoyer un signal à l'exécution initiale {#signal-originating-run}

`info.workflow_id` et `info.run_id` conservent les identités initiales reçues
et peuvent valoir `None`. Les callbacks locaux héritent uniquement des identités
parentes connues. Le SDK ne les remplace jamais par un ID de tâche.
Passez un client applicatif autorisé à cet utilitaire. Le handle reste lié au run initial :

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

Gardez `business_event_id` stable entre les tentatives et limitez la clé
complète à 255 caractères Unicode. Avec le Server natif 3.9.2 et les versions
ultérieures, une nouvelle tentative avec la même clé et les mêmes arguments
renvoie le reçu initial au lieu d’enregistrer un autre signal. La même clé avec
d’autres arguments lève `SignalFailed` avec `reason == "request_id_conflict"`,
et rien n’est enregistré. Les Servers plus anciens ne conservent pas ces clés
pour tous les chemins de signal. Traitez les événements métier de façon
idempotente et réconciliez les livraisons incertaines. Consultez
[la référence canonique des activités](https://python.durable-workflow.com/reference/activity/)
et les [clés de commande des signaux et des mises à jour](./server-api-reference.md#command-keys).

### Requêtes de heartbeat {#activity-heartbeat-requests}

Pour les activités distantes, appelez `await ctx.heartbeat(...)` pendant un travail d’activité borné, bien avant `heartbeat_timeout`. La première fenêtre commence lorsque le moteur réclame l’activité, avant que Python reçoive la tâche. Chaque heartbeat enregistré utilise le moment de son enregistrement par le moteur, pas celui où sa réponse atteint Python. Les pauses, la latence et les nouvelles tentatives de transport consomment le budget. Suivez les [conseils de fréquence](../features/heartbeats.md#heartbeat-cadence-and-receipts).

L’appel direct à `Client.heartbeat_activity_task()` utilise la `TransportRetryPolicy` configurée. Après cette politique, les erreurs de transport peuvent se propager comme `httpx.TransportError`, et les refus HTTP deviennent des exceptions du SDK telles que `ServerError`. Il s’agit de nouvelles tentatives HTTP, pas d’une autre tentative d’activité ni de temps supplémentaire pour le heartbeat. `ActivityContext.heartbeat()` peut lever `ActivityCancelled` lorsque le worker demande à l’activité de s’arrêter. Lorsque la supervision coopérative des processus est activée, un échec de heartbeat ou de vérification de possession peut arrêter ou abandonner le callback. Ne supposez pas que chaque échec revient dans un gestionnaire d’exception ou que le nettoyage s’exécute toujours.

Ne masquez pas les échecs de heartbeat ou de possession pour poursuivre le travail externe ou annoncer une réussite.

#### Reprendre après un heartbeat confirmé {#resume-activity-checkpoint}

Lorsque le worker et le serveur prennent en charge la version 1 de la reprise par heartbeat, un heartbeat contenant des données applicatives peut enregistrer un point de reprise pour l’exécution logique de l’activité. Au début d’une nouvelle tentative, utilisez `ctx.last_heartbeat_checkpoint()` pour lire l’instantané fixe et son horodatage de confirmation d’origine. Une tentative compatible sans données enregistrées renvoie `None`. Un contexte incompatible signale `ActivityHeartbeatResumeUnavailable`.

Si la confirmation du heartbeat est perdue, reprenez à partir de l’état enregistré par le serveur. La politique de nouvelle tentative et les échéances continuent de s’appliquer. Utilisez des clés d’idempotence stables et vérifiez le reçu du prestataire avant de répéter une opération externe. L’opération externe est validée séparément. [Nouvelles tentatives d’activité et idempotence](../constraints/execution-guarantees.md#activity-execution-is-at-least-once). [Exemple de point de reprise dans le SDK](https://github.com/durable-workflow/sdk-python/blob/2.24.0/examples/checkpointed_batch.py).

Si une opération externe exige une possession exclusive, demandez au prestataire de refuser les jetons de clôture périmés.

### Refus du heartbeat et sortie du callback {#heartbeat-refusals-and-callback-exit}

Avec le **SDK Python 2.9.0**, `ctx.heartbeat()` et `ctx.heartbeat_sync()` lèvent `ActivityLeaseAuthorityLost` lorsqu’une réponse de heartbeat indique `can_continue=false`. L’exception conserve le motif initial du Server, par exemple `activity_deadline_elapsed`, `attempt_closed` ou `run_closed`. Une demande d’annulation lève plutôt `ActivityCancelled`. Consultez la [qualification du SDK publié](https://github.com/durable-workflow/sdk-python/issues/186#issuecomment-6361330674).

Le heartbeat qui constate le refus constitue un point de sortie coopérative. Arrêtez le travail externe et propagez l’exception ; ne l’interceptez pas pour renvoyer un succès. Le code qui n’envoie jamais de heartbeat peut continuer jusqu’à son retour. Un heartbeat auxiliaire ne peut pas interrompre de force un appel de bibliothèque bloqué : utilisez des échéances d’E/S finies et le mécanisme d’annulation propre à l’appel.

Le créneau physique de l’activité reste occupé jusqu’à la sortie du callback/thread. La perte d’autorité de la tentative ne libère pas ce thread pour un autre travail, et le worker ne publie pas de résultat tardif pour la tentative fermée. L’application du timeout par le runtime et l’arrêt du code applicatif sont des limites distinctes. Consultez les [timeouts d’activité](../features/timeouts.md#activity-timeouts) et les [conseils pour le thread auxiliaire](#heartbeat-helper-thread).

### Erreurs non réessayables {#non-retryable-errors}

Levez `NonRetryableError` pour faire échouer l'activité sans nouvelle tentative :

```python
from durable_workflow import NonRetryableError

@activity.defn(name="validate")
async def validate(data: dict) -> dict:
    if "required_field" not in data:
        raise NonRetryableError("Missing required_field")
    return data
```

### Erreurs métier terminales {#terminal-business-errors}

`non_retryable_error_types` correspond exactement au nom court (`exception_type`) ou au nom de classe qualifié (`exception_class`) de l’exception **extérieure**. Par exemple, `ValidationError` ne correspond pas à `SpecificValidationError`, même si c’est une sous-classe. Un nom qualifié comme `app.errors.ValidationError` doit correspondre à la classe enregistrée. La politique ne parcourt ni les sous-classes ni les causes. `raise RuntimeError(...) from NonRetryableError(...)` signale le `RuntimeError` extérieur et peut encore être retenté.

Pour convertir une exception métier connue, levez `NonRetryableError` comme exception extérieure et conservez la cause Python d’origine avec `cause=error`. L’échec de l’activité devient non réessayable sans liste de noms. Cela ne fait pas automatiquement échouer tout le workflow : son code reçoit `ActivityFailed` quand l’activité n’a plus de tentatives, soit parce que l’erreur est non réessayable, soit parce que le budget est épuisé.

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

Pour l’entrée `{"id": "order-123", "amount": 0}`, l’activité échoue une fois et le workflow termine normalement avec `status: rejected`. Traitez seulement l’échec métier prévu ; l’exemple relance les autres. Poursuivez avec d’autres étapes durables si le parcours métier l’exige. Un `ActivityFailed` non intercepté fait échouer le workflow. Conserver une cause Python ne signifie ni que la politique inspecte cette chaîne ni que tous les SDK exposent le même objet de cause.

### Causes des échecs d’activité {#activity-failure-causes}

Python SDK **2.45.0** et ultérieur peut signaler pourquoi une activité a échoué avec une chaîne de causes portables. Chaînez des enregistrements `FailureCause` sous l’`ActivityFailure` avec `raise ... from`, la cause immédiate en premier :

```python
from durable_workflow import ActivityFailure, FailureCause

busy = FailureCause(
    "ledger.storage_busy", "Storage busy",
    cause=FailureCause("ledger.connection_reset", "Connection reset"),
)
raise ActivityFailure("ledger.limit_exceeded", "The ledger limit was exceeded") from busy
```

Le code de workflow les lit dans `ActivityFailed.causes`, un tuple de valeurs `ActivityFailureCause` avec `failure_type` et `message` :

```python
try:
    yield ctx.schedule_activity("post-ledger", [entry])
except ActivityFailed as error:
    for cause in error.causes:  # immediate cause first
        reasons.append(f"{cause.failure_type}: {cause.message}")
```

Le worker n’envoie des causes que lorsque le Server annonce la capacité `activity_failure_cause_chain`, ce qui nécessite le Server natif 3.54.0 ou ultérieur avec `DW_ACTIVITY_FAILURE_CAUSES_ENABLED=true`. La liste s’arrête au premier maillon qui n’est pas une `FailureCause` et à la première cause qui ne tient pas dans les limites annoncées. Les chaînes ne sont jamais rognées ni tronquées. Si le Server refuse la liste, le worker signale le même échec une fois de plus sans causes. Les causes ne changent jamais le type signalé, l’indicateur `non_retryable`, les détails ni la décision de nouvelle tentative ; ajouter le type d’une cause à `non_retryable_error_types` n’a donc aucun effet.

Les workers de workflow enregistrent `activity_failure_cause_chain_reader`. Mettez-les à niveau avant d’activer le réglage du Server. Une exécution qui conserve des causes ne s’exporte que sous forme d’enveloppe portable : `client.export_portable_history(workflow_id, run_id)` la demande et la vérifie, et `Replayer.replay()` la rejoue. `export_history()` lève `PortableHistoryExportRequired` pour une telle exécution. L’ordre de déploiement est décrit dans [Chaînes de causes des échecs d’activité](../failures-and-recovery.md#activity-failure-cause-chains).

### Activités synchrones et asynchrones {#activity-execution}

Les activités distantes ordinaires définies avec `def` s’exécutent dans un pool
de threads dédié, limité par `max_concurrent_activity_tasks`. Chaque fonction
conserve son contexte d’activité. Le polling, les tâches de workflow et les
heartbeats du worker peuvent progresser pendant qu’une fonction est bloquée.
Les activités `async def` s’exécutent dans la boucle événementielle et doivent
utiliser des E/S non bloquantes. Un appel bloquant dans une fonction asynchrone
bloque toujours cette boucle.

Dans une fonction synchrone, appelez
`activity.context().heartbeat_sync(details)` pour transmettre la progression
par la boucle événementielle responsable, avec les identités d’origine de la
tâche, de la tentative et du worker. Les fonctions asynchrones utilisent
`await activity.context().heartbeat(details)`.

Annuler une attente n’arrête pas un thread Python déjà en cours d’exécution.
Son slot physique reste occupé jusqu’au retour de la fonction. Un retour tardif
ne transmet aucun résultat après l’annulation. Si une fonction tourne encore
après `shutdown_timeout`, l’arrêt lève `RuntimeError` et conserve
l’enregistrement du worker. Fixez des délais pour les E/S vers les services appelés
et utilisez des processus de worker isolés pour les calculs intensifs.
Consultez la [référence du SDK sur l’exécution et l’arrêt](https://python.durable-workflow.com/reference/worker/).

### Heartbeats depuis un thread auxiliaire {#heartbeat-helper-thread}

Pour un long appel bloquant, capturez `ctx = activity.context()` dans
l’activité synchrone, puis transmettez ce contexte au thread auxiliaire. Un
nouveau thread n’hérite pas automatiquement du contexte d’activité. Appelez
`ctx.heartbeat_sync(details)` depuis ce thread, jamais depuis la boucle
événementielle du worker. Consultez l’[exemple complet](https://python.durable-workflow.com/reference/activity/#heartbeats-during-one-blocking-call)
dans la référence du SDK.

Arrêtez le thread et attendez sa fin avec `join()` quand l’appel retourne ou
lève une exception. Si un heartbeat lève `ActivityCancelled` ou
`ActivityLeaseAuthorityLost`, signalez l’annulation coopérative à l’appel et
relancez l’exception d’origine avant de retourner un résultat. Une exception
dans le thread auxiliaire ne peut pas interrompre de force un appel bloqué.
Prévoyez un délai fini et un mécanisme d’annulation pour cet appel, et bornez
les délais et tentatives des requêtes de heartbeat. Sinon, le thread peut
continuer à signaler que le processus vit alors que le travail est bloqué.

## Worker {#worker}

`Worker` s'enregistre auprès du serveur, interroge les tâches et les transmet
à vos implémentations de workflow et d'activité.

Pour des processus indépendants, suivez le
[guide exécutable de séparation des processus](https://python.durable-workflow.com/guides/separate-workers/)
du SDK Python. Il couvre enregistrements distincts, files communes ou séparées,
tentatives, emplacements par rôle et arrêt propre.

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

Pour les tests rapides ou exemples à un workflow,
`await worker.run_until(workflow_id="...", timeout=60.0)` enregistre le même
worker et le pilote jusqu'à l'état terminal par interrogation séquentielle.
Utilisez `run()` pour les workers déployés qui doivent continuer à interroger.

| Paramètre | Défaut | Description |
|-----------|---------|-------------|
| `task_queue` | obligatoire | File à interroger |
| `workflows` | `()` | Classes de workflow à enregistrer |
| `activities` | `()` | Fonctions d'activité à enregistrer |
| `worker_id` | généré automatiquement | Identifiant unique du worker. Il appartient à un seul processus en cours d’exécution : ne le partagez jamais entre des workers actifs |
| `poll_timeout` | `35.0` | Délai d'interrogation longue en secondes |
| `max_concurrent_workflow_tasks` | `10` | Maximum de tâches de workflow parallèles |
| `max_concurrent_activity_tasks` | `10` | Maximum de tâches d'activité parallèles |
| `shutdown_timeout` | `30.0` | Secondes de drainage des tâches en cours à l'arrêt |
| `metrics` | enregistreur du client | Enregistreur facultatif des compteurs/histogrammes d'interrogation et de tâches |
| `interceptors` | `()` | Enveloppes de tâches ordonnées pour instrumentation, traçage et politiques |

Les deux valeurs `max_concurrent_*` sont annoncées à l'enregistrement et dans
les diagnostics d'admission. Elles représentent la capacité locale du worker.
Utilisez les plafonds serveur d'[admission des files](/docs/polyglot/task-queue-admission)
pour imposer un budget partagé entre plusieurs workers à un espace de noms,
une file ou un groupe de dépendances en aval.

### Référence API du worker {#worker-api-reference}

| Méthode | Retour | Usage |
| --- | --- | --- |
| `await worker.run()` | `None` | Processus long supervisé par systemd, Docker, Kubernetes ou un shell local. S'enregistre une fois puis interroge workflow, activité et requête jusqu'à arrêt ou annulation. |
| `await worker.run_until(workflow_id=..., timeout=60.0, poll_interval=0.5)` | `WorkflowExecution` | Tests rapides et exemples démarrant un workflow que le même processus pilote jusqu'à un état terminal. |
| `await worker.stop()` | `None` | Arrêt coopératif. Cesse les nouvelles interrogations et draine les tâches en cours jusqu'à `shutdown_timeout`. |

`run()` valide la compatibilité avant l'interrogation. Le worker exige que
`control_plane.version`, `control_plane.request_contract`,
`worker_protocol.version` et `auth_composition_contract` publiés correspondent
aux contrats du SDK. Un manifeste absent ou incompatible lève `RuntimeError`
à l'enregistrement. Les superviseurs échouent ainsi rapidement plutôt que
d'exécuter un worker incapable de terminer les tâches sans risque.

`run_until()` utilise les mêmes enregistrement et distribution que `run()`, mais
interroge séquentiellement et renvoie le `WorkflowExecution` final du workflow
nommé. Il lève `TimeoutError` si le délai expire avant son état terminal.

Pendant l'exécution des tâches :

- les types de workflow ou d'activité inconnus sont signalés au serveur comme
  échecs de tâche, sans rester cachés dans les journaux locaux
- `NonRetryableError` marque les échecs d'activité comme non réessayables
- `ActivityCancelled` se propage comme résultat d'annulation
- les exceptions d'activité non gérées sont réessayables sauf indication
  contraire de la politique ou de l'échéance serveur
- les exceptions de gestionnaire de requête sont signalées comme `QueryFailed`

### Intercepteurs worker {#worker-interceptors}

Passez `interceptors=[...]` pour traçage, métriques, audit ou contrôles de
politique autour des tâches. Ils s'exécutent dans l'ordre fourni. Le premier
est l'enveloppe extérieure et doit appeler `next` pour poursuivre.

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

| Hook | Champs du contexte | Retour de `next` |
| --- | --- | --- |
| `execute_workflow_task(context, next)` | `worker_id`, `task_queue`, `task` | commandes de workflow ou `None` |
| `execute_activity(context, next)` | `worker_id`, `task_queue`, `task`, `activity_type`, `args` | résultat d'activité décodé |
| `execute_query_task(context, next)` | `worker_id`, `task_queue`, `task` | chaîne de résultat de requête encodée |

Utilisez `PassthroughWorkerInterceptor` comme base pour un seul hook. Implémentez
directement `WorkerInterceptor` si les vérificateurs de types doivent imposer
la présence de tous les hooks.

### Sessions de worker {#worker-sessions}

Utilisez `WorkerSessionOptions` lorsque des activités distantes séquentielles doivent utiliser une ressource locale du même worker. Cet exemple est vérifié avec le SDK Python **2.9.0** et Server **2.11.0** ; consultez les [versions requises pour l’affinité portable](./portable-worker-affinity.md). Utilisez un `job_id` unique par exécution de workflow afin qu’une nouvelle exécution ne réutilise pas l’identifiant d’une session terminale.

Le cache ci-dessous est jetable. Chaque activité peut le reconstruire à partir de l’entrée métier durable ; le nouveau détenteur ne dépend donc pas de la mémoire du processus précédent :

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

Enregistrez les deux activités et déclarez la capacité requise sur le worker :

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

Démarrez `inspect_document_workflow` dans la file de tâches `documents` avec `[job_id]` en entrée. La première activité acquiert la session à la demande ; la seconde utilise le même détenteur tant que son bail reste valide. `max_concurrent_activities=1` limite les activités simultanées dans cette session. Le routage de file et les contrôles de capacité s’appliquent toujours. Ces baux et timeouts courts illustrent un comportement borné ; dimensionnez-les pour le travail réel et envoyez les heartbeats bien avant l’expiration.

Après la perte du détenteur ou l’expiration du bail, `allow_reacquire_after_failure=True` permet à un autre worker admissible de réacquérir la session. Il doit reconstruire la ressource locale. Les résultats d’activité déjà validés sont relus, mais les effets non validés peuvent se répéter : utilisez des identifiants durables et des opérations externes idempotentes. Une session ne migre ni mémoire, ni fichiers, ni descripteurs ouverts.

La fermeture explicite et l’expiration du TTL absolu sont terminales pour cet identifiant de session. Une activité ultérieure ne peut pas le rouvrir et peut rester sans admission jusqu’à l’application du timeout configuré. Le Server natif applique les timeouts d’activité dans sa propre boucle de maintenance, que l’image publiée active. Sur PHP Server 2.x, exécutez le rôle d’ordonnancement/maintenance de la [recette de déploiement PHP](https://github.com/durable-workflow/server/blob/2.11.8/docker-compose.published.yml) ; un processus API PHP seul ne suffit pas à appliquer les timeouts. Le workflow traite l’échec définitif d’activité avec `ActivityFailed` et renvoie `resource_unavailable` ; l’application peut ensuite choisir une nouvelle session et reconstruire depuis l’entrée métier. Cet exemple ne promet ni exception immédiate de session fermée, ni réouverture automatique d’une session terminale.

Pour gérer explicitement le cycle de vie du détenteur, utilisez `worker.worker_session(options)` et ses méthodes `create()`, `renew()` et `close(reason)`. L’arrêt normal du worker ferme les sessions qu’il détient. Consultez le [contrat de cycle de vie commun](../features/worker-sessions.md#lifecycle).

## Journalisation {#logging}

Le SDK utilise le module standard `logging` avec des noms de logger structurés :

| Nom | Contenu |
|-------------|--------------|
| `durable_workflow.worker` | Enregistrement, interrogations, achèvements et erreurs worker |
| `durable_workflow.workflow.replay` | Événements de relecture, silencieux pendant celle-ci |

### Configurer la journalisation {#configuring-logging}

Définissez le niveau au point d'entrée de l'application :

```python
import logging

# Show INFO-level worker events (registration, task completion)
logging.basicConfig(level=logging.INFO)

# Or configure specific loggers
logging.getLogger("durable_workflow.worker").setLevel(logging.DEBUG)
logging.getLogger("durable_workflow.workflow.replay").setLevel(logging.INFO)
```

### Niveaux de journalisation {#log-levels}

- **INFO** : enregistrement worker, débuts/fins de tâche, achèvement de workflow
- **DEBUG** : charges utiles détaillées tronquées, cycles d'interrogation
- **WARNING** : erreurs réessayables, appels API échoués, types inconnus
- **ERROR** : échecs non réessayables, arrêts anormaux de relecture

### Journalisation consciente de la relecture {#replay-aware-logging}

Dans les workflows, utilisez `ctx.logger` pour adapter la journalisation à la relecture :

```python
@workflow.defn(name="order_processor")
class OrderProcessor:
    def run(self, ctx, order_id: str):
        ctx.logger.info("Processing order %s", order_id)  # Only logs during execution, not replay
        result = yield ctx.schedule_activity("process_order", [order_id])
        ctx.logger.info("Order processed: %s", result)
        return result
```

Les journaux sont **silencieux pendant la relecture** pour éviter les doublons
lors de la reprise ou de la poursuite des workflows.

### Journalisation structurée {#structured-logging}

Pour des journaux JSON, configurez le logger racine avec un formateur JSON :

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

## Métriques {#metrics}

`Client(metrics=...)` et `Worker(metrics=...)` acceptent tout enregistreur avec
ces deux méthodes :

```python
def increment(name: str, value: float = 1.0, tags: dict[str, str] | None = None) -> None: ...
def record(name: str, value: float, tags: dict[str, str] | None = None) -> None: ...
```

L'enregistreur par défaut ne fait rien : la collecte n'impose aucun coût de
configuration. Utilisez `InMemoryMetrics` pour les tests ou boucles d'export :

```python
from durable_workflow import Client, InMemoryMetrics, Worker

metrics = InMemoryMetrics()

async with Client("http://localhost:8080", token="secret", metrics=metrics) as client:
    worker = Worker(client, task_queue="default", workflows=[GreeterWorkflow], activities=[greet])
```

Pour Prometheus, installez l'option facultative et passez `PrometheusMetrics` :

```bash
pip install 'durable-workflow[prometheus]'
```

```python
from durable_workflow import Client, PrometheusMetrics

metrics = PrometheusMetrics()
client = Client("http://localhost:8080", token="secret", metrics=metrics)
```

Le SDK enregistre :

| Métrique | Type | Étiquettes |
|--------|------|------|
| `durable_workflow_client_requests` | Compteur | `method`, `route`, `plane`, `status_code`, `outcome` |
| `durable_workflow_client_request_duration_seconds` | Histogramme | `method`, `route`, `plane`, `status_code`, `outcome` |
| `durable_workflow_worker_polls` | Compteur | `task_kind`, `task_queue`, `outcome` |
| `durable_workflow_worker_poll_duration_seconds` | Histogramme | `task_kind`, `task_queue`, `outcome` |
| `durable_workflow_worker_tasks` | Compteur | `task_kind`, `task_queue`, `outcome` |
| `durable_workflow_worker_task_duration_seconds` | Histogramme | `task_kind`, `task_queue`, `outcome` |

L’histogramme distinct `durable_workflow_worker_task_schedule_to_start_seconds` ne figure pas dans le paquet stable sélectionné. Son [hook source SDK](https://github.com/durable-workflow/sdk-python/pull/264) est intégré mais non publié. La publication du Server et l’acceptation installée/exportée restent en attente dans [#188](https://github.com/durable-workflow/sdk-python/issues/188). Les six métriques ci-dessus ne fournissent pas cette mesure. Utilisez provisoirement les [signaux d’âge de file du guide opérateur](/docs/operator-operating-envelope#worker-and-sdk-telemetry).

## Planifications {#schedules-1}

Créez et gérez des workflows planifiés via le client :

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

## Client synchrone {#synchronous-client}

Pour scripts, notebooks et contextes non asynchrones, utilisez l'enveloppe synchrone :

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

Le client synchrone reproduit l'API asynchrone en enveloppant chaque appel dans `asyncio.run`.

## Gestion des erreurs {#error-handling}

Le SDK associe les codes serveur à des exceptions Python typées :

| Exception | Condition |
|-----------|------|
| `WorkflowNotFound` | Identifiant de workflow inexistant |
| `WorkflowAlreadyStarted` | Identifiant dupliqué avec politique conflictuelle |
| `WorkflowFailed` | Échec de l'exécution du workflow |
| `WorkflowCancelled` | Workflow annulé, hérite de `BaseException` et non `Exception` |
| `WorkflowTerminated` | Workflow terminé de force |
| `ActivityCancelled` | Activité annulée pendant son exécution, hérite de `BaseException` et non `Exception` |
| `ChildWorkflowFailed` | Échec d'un enfant |
| `QueryFailed` | Erreur du gestionnaire de requête |
| `UpdateRejected` | Mise à jour rejetée par le workflow |
| `ScheduleNotFound` | Identifiant de planification inexistant |
| `ScheduleAlreadyExists` | Identifiant de planification dupliqué |
| `NamespaceNotFound` | Espace de noms inexistant |
| `InvalidArgument` | Paramètres de requête invalides |
| `Unauthorized` | Échec d'authentification |
| `ServerError` | Erreur serveur inattendue |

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

### L'annulation échappe volontairement à `except Exception` {#cancellation-is-intentionally-uncatchable-by-except-exception}

`WorkflowCancelled` et `ActivityCancelled` héritent de `BaseException`, pas
`Exception`. Un bloc générique `except Exception:` dans une activité ou du code
attendant `client.get_result()` ne les intercepte **pas**. C'est délibéré :
l'annulation est un résultat du plan de contrôle. L'absorber silencieusement
permettrait à une activité d'annoncer un succès alors que le workflow lui a
demandé de s'arrêter.

Si une activité doit nettoyer localement à l'annulation, interceptez la classe
par son nom puis relevez l'exception. Cela ne reprend pas le workflow fermé
pour compenser :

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

Ce choix suit le précédent de `asyncio.CancelledError` et `KeyboardInterrupt`
dans la bibliothèque standard.

## Tests {#testing}

Les auteurs doivent pouvoir tester un workflow sans serveur ni worker actif.
Le module `durable_workflow.testing` fournit deux entrées :

- `WorkflowEnvironment` conduit un workflow à son terme dans un processus
  Python unique avec des activités simulées enregistrées par l'utilisateur.
- `replay_history` et `replay_history_file` relisent un historique de production
  capturé contre le code actuel et lèvent une erreur en cas de non-déterminisme.

Les deux réutilisent le mécanisme `durable_workflow.workflow.replay` du worker.
Un workflow validé par son banc de test se comporte donc de la même manière
avec un vrai worker.

### WorkflowEnvironment {#workflowenvironment}

`WorkflowEnvironment` distribue les commandes émises avec yield aux simulations
enregistrées et déclenche automatiquement temporisateurs, effets de bord et
insertions/mises à jour d'attributs de recherche. Les tests n'ont besoin ni
d'horloge réelle, ni Redis, ni serveur.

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

| Méthode | Rôle |
| --- | --- |
| `register_activity_result(name, result)` | Renvoie `result` à chaque appel d'activité `name`, si les arguments n'importent pas au test. |
| `register_activity(name, fn)` | Appelle `fn(*arguments)` à chaque invocation de `name`, pour varier selon les arguments ou capturer les appels. |
| `register_child_workflow_result(workflow_type, result)` | Renvoie `result` quand le workflow démarre un enfant de type `workflow_type`. |
| `signal(name, args=None, run=None)` | Met un signal en attente avant la prochaine relecture. Le banc injecte `SignalReceived` et le transmet au gestionnaire `@workflow.signal`. Passez `run=N` pour le maillon `N` d'une chaîne continue-as-new. |
| `register_workflow(workflow_cls)` | Rend une autre classe résoluble par nom. Requis si `continue_as_new(workflow_type=...)` utilise un type différent du workflow initial. |
| `execute_workflow(workflow_cls, *args, run_id="test-run")` | Conduit le workflow à un état terminal et renvoie son résultat. Suit les liens `continue_as_new` jusqu'au dernier résultat. Lève `WorkflowFailed` si le workflow se termine en échec. |
| `runs` / `run_count` | Après `execute_workflow`, exposent un `WorkflowRunRecord` par maillon, avec entrée, type, événements et commande terminale pour vérifier la chaîne entière. |

Le banc échoue explicitement si une fixture manque :

- planifier une activité sans simulation enregistrée lève `KeyError`
- démarrer un enfant sans simulation enregistrée lève `KeyError`
- ne pas atteindre d'état terminal dans la limite d'itérations (`1000` par
  défaut) lève `RuntimeError`

Passez `iteration_limit=...` à `WorkflowEnvironment(...)` pour les workflows
qui nécessitent légitimement davantage d'itérations.

#### Simulations d'activité par fonction {#callable-activity-mocks}

Utilisez `register_activity` pour répondre selon les arguments ou enregistrer les appels :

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

#### Signaux {#signals}

Les signaux de `env.signal(...)` sont distribués avant la prochaine relecture.
Leur charge utile est enveloppée dans le même `{codec, blob}` que voit le worker,
puis transmise au gestionnaire `@workflow.signal` enregistré :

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

#### Temporisateurs, effets de bord et attributs de recherche {#timers-side-effects-and-search-attributes}

Le banc déclenche automatiquement l'événement correspondant à chaque commande.
Les workflows ne bloquent donc pas sur le temps réel en test :

- `ctx.sleep(seconds)` → `TimerFired`
- `ctx.side_effect(...)` → `SideEffectRecorded`
- `ctx.upsert_search_attributes(...)` → `SearchAttributesUpserted`
- marqueurs `workflow.version(...)` → `VersionMarkerRecorded`

#### Chaînes continue-as-new {#continue-as-new-chains}

Quand un workflow renvoie `ctx.continue_as_new(...)`, le banc ajoute
`WorkflowContinuedAsNew` à l'exécution qui se termine, remet l'historique à zéro
et démarre une exécution avec les arguments de la commande. `execute_workflow`
renvoie le résultat terminal du dernier maillon.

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

Si la chaîne change de type, enregistrez d'abord la classe suivante :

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

Ciblez un maillon précis avec `run=N` :

```python
env.signal("approve", ["alice"], run=2)  # delivered to the second run
```

La longueur est bornée par `continue_as_new_limit`, `50` par défaut. Dépasser la
limite lève `RuntimeError` pour détecter les continuations incontrôlées plutôt
que boucler indéfiniment. Ajustez-la avec
`WorkflowEnvironment(continue_as_new_limit=...)` si une chaîne plus longue est légitime.

#### Assertions d'échec {#failure-assertions}

Un workflow levant une exception Python produit `WorkflowFailed` :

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

### Tester la relecture d'un historique de production {#replay-testing-against-production-history}

Utilisez `replay_history` pour tester une modification contre un historique réel
capturé du serveur. Le moteur exécute le code actuel sur les événements
enregistrés et lève une erreur s'il émet une autre commande que celle enregistrée,
ce qui définit un bogue de non-déterminisme.

```python
from durable_workflow import Client
from durable_workflow.testing import replay_history

async with Client("http://localhost:8080") as client:
    history = await client.get_history("order-42", run_id="...")

replay_history(OrderWorkflow, history["events"], start_input=["order-42"])
```

Un workflow précédemment terminé doit toujours terminer avec le même historique.
Si le code diverge, par réordre d'appels, retrait de branches ou changement de
types d'activité, `replay_history` lève une erreur pour détecter la régression
en CI plutôt qu'en production.

`replay_history_file` lit un fichier JSON sous deux formes : liste d'événements
racine, ou dictionnaire avec clé `events` conforme à la réponse `get_history` :

```python
from durable_workflow.testing import replay_history_file

replay_history_file(
    OrderWorkflow,
    "tests/histories/order-42.json",
    start_input=["order-42"],
)
```

Les deux fonctions acceptent l'indication de validation facultative
`payload_codec`. Laissez-la absente pour utiliser l'étiquette enregistrée.
Toute étiquette explicite ou enregistrée doit être `avro`. Les charges durables
`json`, inconnues ou non étiquetées échouent avant décodage.

#### Moteur de relecture par classe {#class-based-replayer}

Pour relire plusieurs types de workflow dans un même test, ou laisser l'événement
`WorkflowStarted` capturé choisir le type, utilisez `Replayer`. Enregistrez les
classes en amont et appelez `replay(...)` pour chaque historique :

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

`Replayer(workflows=[...])` rejette un ensemble vide ou un enregistrement dupliqué
avec `ValueError`. `replay(...)` lève `ValueError` si le type demandé n'est pas
enregistré, ou si plusieurs workflows sont enregistrés sans `workflow_type`
fourni ni événement `WorkflowStarted` dans l'historique.

`ReplayOutcome.commands` est la même liste de commandes que renvoient les
fonctions `replay_history`. La classe permet de partager un enregistrement
entre de nombreux historiques d'une suite de tests.

### Référence du banc de test {#test-harness-reference}

| Symbole | Rôle |
| --- | --- |
| `durable_workflow.testing.WorkflowEnvironment` | Banc dans le processus qui conduit un workflow à son terme avec simulations d'activités et d'enfants. |
| `durable_workflow.testing.replay_history(workflow_cls, events, start_input=None, *, run_id="", payload_codec=None)` | Relit une séquence contre le code actuel. Lève une erreur en cas de non-déterminisme. |
| `durable_workflow.testing.replay_history_file(workflow_cls, path, start_input=None, *, run_id="", payload_codec=None)` | Charge et relit un historique JSON sur disque, liste racine ou dictionnaire avec `events`. |
| `durable_workflow.Replayer(*, workflows=[...])` | Moteur par classe. Enregistrez les classes puis appelez `replay(history, start_input=None, *, workflow_type=None, workflow_id=None, run_id="", payload_codec=None)` pour chaque historique. Déduit `workflow_type` et `start_input` d'un `WorkflowStarted` s'il est présent. |
| `durable_workflow.ReplayOutcome` | Dataclass renvoyée par `Replayer.replay`, portant `commands: list[Command]`, les prochaines commandes qu'aurait émises le workflow relu. |
| `durable_workflow.errors.WorkflowFailed` | Levée par `execute_workflow` si le workflow termine en échec. |
| `durable_workflow.errors.WorkflowCancelled` | État terminal d'un workflow annulé. Hérite de `BaseException`. |
| `durable_workflow.errors.WorkflowTerminated` | État terminal après terminaison par le serveur. Hérite de `BaseException`. |

## Codec des charges utiles {#payload-codec}

<div
  data-public-payload-codec-contract="avro-only"
  data-payload-codec="avro"
  data-authority-manifest="https://durable-workflow.github.io/sdk-neutrality-contract.json"
  data-legacy-v1-import-drain="none">
  Chaque charge utile traversant la frontière du protocole worker porte une étiquette de codec.
  Durable Workflow a un seul codec public : <code data-payload-codec-field="codec">avro</code>.
  Le SDK Python rejette les charges durables JSON, inconnues et non étiquetées
  au lieu de choisir un autre décodeur. Consultez le <a href="/docs/polyglot/avro-value-protocol/">protocole Avro Value</a>.
</div>

### Avro est inclus {#avro-support-is-built-in}

L'artefact SDK 2.0 fixé installe `fastavro` comme dépendance runtime. Chaque
sortie (`start_workflow`, `signal_workflow`, `query_workflow`, `update_workflow`,
encodage de résultats d'activité, actions de planification) émet donc des
charges Avro par le parcours optimisé de production. Aucune option de codec
supplémentaire n'est à installer.

### Limites de décodage {#avro-decode-limits}

Depuis 2.52.0, le SDK décode chaque payload Avro binaire, y compris les
résultats du client, les arguments des tâches du worker, la relecture de
l'historique et les payloads protégés et externes, dans les limites que
partagent tous les SDK Durable Workflow. Un payload qui déclare plus de
1 048 576 valeurs (la valeur de premier niveau, chaque élément de tableau et
chaque clé et valeur de map comptent une fois chacun), ou un bloc de tableau ou
de map qui annonce plus d'éléments qu'il ne reste d'octets, lève
`AvroDecodeLimitExceeded`, une `ValueError` dont le `codec_error` vaut
`avro_value_limit_exceeded` ou `avro_block_count_exceeds_input`. Les tableaux
et maps imbriqués sur plus de 1 024 niveaux sont refusés comme
`invalid_payload_framing`. Modifiez les limites pour le processus avec
`serializer.set_avro_decode_limits(AvroDecodeLimits(...))`, ou pour un bloc de
code avec `serializer.avro_decode_limits(...)`. `max_depth` ne peut qu'être
abaissé, et des limites plus basses refusent aussi les valeurs déjà
enregistrées dans les historiques de workflow.

### Valeurs typées fixes {#fixed-typed-values}

Le SDK sélectionne explicitement des branches nommées du schéma partagé
`durable_workflow.protocol.Value`. Il n'encode pas la valeur en JSON dans Avro.
Entiers/doubles, chaînes/octets, booléens/entiers et listes/tables de
correspondance restent donc distincts entre SDK. Le format utilise l'encadrement
Avro à objet unique et l'empreinte du schéma. Une empreinte inconnue échoue avec
`unsupported_payload_schema`.

Chaque interface client et worker fonctionne de bout en bout avec Avro par défaut :

- **Démarrages, signaux, requêtes de lecture et mises à jour client** :
  `start_workflow`, `signal_workflow`, `query_workflow` et `update_workflow`
  émettent `payload_codec = "avro"` via le schéma Value fixe. Un client Python
  peut piloter les workflows relus par PHP et les autres SDK, et inversement.
- **Worker d'activité** : les arguments Avro se décodent automatiquement. Le
  worker encode les résultats en Avro pour une frontière commune à PHP, Python
  et aux futurs SDK.
- **Échecs d'activité** : `fail_activity_task(..., details=...)` envoie
  `failure.details` dans une enveloppe `{codec, blob}`. Le serveur enregistre
  le blob et `details_payload_codec` pour garder les diagnostics Python
  indépendants du langage dans les exports et vues d'observabilité.
- **Relecture d'historique worker** : entrée de démarrage et résultats d'activité
  Avro sont décodés pendant la relecture. Un workflow Python participe ainsi
  à une exécution encodée en Avro.
- **Tâches de requête de lecture** : les tâches routées portent arguments de
  workflow, arguments de requête et historique en Avro. Le worker renvoie
  le résultat dans une enveloppe Avro.

### Exécuter un worker d'activité Python sur une exécution v2 {#running-a-python-activity-worker-against-a-v2-run}

Aucune configuration de codec n'est nécessaire. Le SDK valide `payload_codec`
avant chaque décodage, n'accepte que `avro`, exécute l'activité et renvoie un
résultat Avro. Toute autre étiquette est refusée avec `unsupported_payload_codec`.
Le worker ne tente jamais de détecter ou deviner le format.

### Types conservés à l'aller-retour entre Python et PHP {#types-that-round-trip-cleanly-across-python-and-php}

| Type Python | Branche Avro Value | Type PHP |
|-------------|------|----------|
| `str` | `StringValue` | `string` |
| `bytes` | `BytesValue` | `AvroBinaryValue` |
| `int` | `LongValue` | `int` |
| `float` | `DoubleValue` | `float` |
| `bool` | `BooleanValue` | `bool` |
| `None` | `null` | `null` |
| `list` | `ArrayValue` | `array` (liste) |
| `dict[str, ...]` | `MapValue` | `array` (table à clés de chaîne) |

### Valeurs typées des activités {#typed-activity-values}

Le SDK stable sélectionné prend en charge les dataclasses et enums aux frontières des activités. Il envoie une dataclass comme table de ses champs à clés de chaîne et un `Enum` comme `.value`, avec les mêmes octets Avro que des valeurs neutres explicites.

| Frontière | Comportement publié sur activation explicite |
| --- | --- |
| Arguments d’activité | `@activity.defn(..., typed=True)` décode les arguments positionnels selon les annotations des paramètres. |
| Résultats d’activité | `ctx.schedule_activity(..., result_type=T)` décode le résultat terminé au yield du workflow, y compris dans les groupes parallèles et `ctx.select(...)`. |
| Valeurs de workflow, enfant, client, signal, requête, mise à jour et validateur | Les adaptateurs étendus de [SDK #255](https://github.com/durable-workflow/sdk-python/pull/255) sont intégrés mais non publiés. Conservez une conversion explicite en valeurs neutres à ces frontières. |

Les annotations de réception prises en charge sont les dataclasses, `Enum` (dont `IntEnum` et `StrEnum`), `Optional[T]` / `T | None`, `list[T]`, `dict[str, T]`, `str`, `int`, `float`, `bool`, `bytes` et `Any`. Toute autre annotation, dont une union de deux types autres que `None`, lève `TypeError` à la déclaration ou à l’appel. Le décodage reste explicite. `result_type` est local : jamais envoyé, comparé ou inscrit dans l’historique. La [référence publiée du SDK](https://github.com/durable-workflow/sdk-python/blob/2.14.1/docs/sdk-reference.md#typed-activity-values) détaille les valeurs par défaut, champs inconnus et erreurs `TypedValueError`.

Les ensembles, tuples et objets datetime, UUID, Decimal, pydantic et attrs nécessitent encore un adaptateur explicite vers des chaînes, nombres, tables ou listes canoniques. Modifier cette forme durable change la compatibilité du workflow.

## Utiliser un serveur partagé {#running-against-a-shared-server}

Le [démarrage rapide](#quickstart) montre comment lancer un serveur local avec
l'image Docker publiée. En équipe, le worker vise généralement un serveur
existant, en préproduction, production ou développement partagé :

```python
from durable_workflow import Client

client = Client(
    "https://workflow.example.internal",
    control_token="team-orders-operator-token",
    worker_token="team-orders-worker-token",
    namespace="team-orders",
)
```

Définissez `namespace` sur l'espace provisionné pour votre équipe et utilisez
ses identifiants. L'opérateur Server gère sa création. Consultez le
[guide Server](/docs/polyglot/server).

Pour garder l'URL, les identifiants et l'espace de noms hors du code, définissez
les [variables d'environnement communes à tous les SDK](./sdk-environment.md) et
construisez le client avec `Client.from_env()`. Il nécessite le SDK Python 2.44.0
ou ultérieur. `EnvironmentConfig.from_env()` renvoie les valeurs résolues, y
compris la file de tâches :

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

Les arguments passés à `from_env()` l'emportent sur l'environnement, et les
autres arguments nommés sont transmis au constructeur.
`durable_workflow.sync.Client.from_env()` fait de même pour le client synchrone.
Construire `Client(...)` directement ne lit aucune variable d'environnement.

Définissez `control_token` sur l'identifiant
runtime client et `worker_token` sur celui du worker. Ne remplacez pas son adresse par un Server auto-hébergé.

## Pages de liste et d’historique des workflows {#workflow-list-and-history-pages}

Le SDK Python stable sélectionné fournit les itérateurs paresseux `Client.iter_workflows`, `Client.iter_history` et `WorkflowHandle.iter_history`. Utilisez `async for` pour lire les exécutions de workflows ou les dictionnaires d’événements d’historique dans l’ordre du serveur. Consultez les [exemples et la référence de pagination du SDK](https://python.durable-workflow.com/sdk-reference/#whole-run-histories-and-workflow-lists) et le [code publié du client](https://github.com/durable-workflow/sdk-python/blob/2.17.2/src/durable_workflow/client.py).

Chaque itérateur charge une page à la fois sans conserver les pages de résultats précédentes. Il suit les pages vides qui ont une continuation et s’arrête si la continuation est absente, vaut `None` ou est vide. L’arrêt de l’itération ne charge aucune page suivante. Les erreurs HTTP, l’annulation, les pages d’historique dont le champ `events` n’est pas une liste de dictionnaires et les continuations mal formées ou cycliques se propagent. Les éléments déjà fournis ne sont pas annulés. Traitez donc tout parcours interrompu comme incomplet.

Conservez le même espace de noms, les mêmes filtres et la même taille de page pendant le parcours. L’historique exige aussi les mêmes `workflow_id` et `run_id` explicites. Le helper du handle refuse un handle sans `run_id`. Un changement d’espace de noms est refusé avant la requête suivante. Fournissez `next_page_token` pour reprendre à une continuation opaque de la même sélection. Ne l’analysez pas, ne le modifiez pas et ne le réutilisez pas pour d’autres filtres, espaces de noms ou exécutions. Parcourir une liste de workflows qui évolue ne crée pas un instantané.

Les appels existants `await client.list_workflows(...)` et `await client.get_history(workflow_id, run_id, ...)` renvoient toujours **une page**. Pour paginer manuellement, transmettez le `next_page_token` reçu à l’appel suivant et arrêtez-vous au jeton final absent, nul ou vide. Une page partielle ou une suite de dictionnaires d’événements n’est pas un bundle de relecture. Utilisez `await client.export_history(workflow_id, run_id)` ou `await handle.export_history()` pour la relecture hors ligne.

La [vérification de pagination avec le SDK 2.17.2 installé / Server natif 3.9.2](https://github.com/durable-workflow/sdk-python/pull/332#issuecomment-6877331165) a couvert les listes filtrées, l’historique d’une exécution sélectionnée, la reprise opaque, la fermeture anticipée et le refus d’un changement d’espace de noms, avec [acceptation indépendante](https://github.com/durable-workflow/sdk-python/pull/332#issuecomment-6877373099).
