---
sidebar_position: 3
title: Référence de l'API Server
description: Référence HTTP des points de terminaison du plan de contrôle, du plan worker, des espaces de noms, du stockage, des planifications et du système de Durable Workflow Server.
tags:
  - server
  - API
  - reference
  - control-plane
keywords:
  - API Durable Workflow Server
  - en-tête de version du plan de contrôle
  - points de terminaison du protocole worker
  - API de stockage externe des charges utiles
---

# Référence de l'API Server {#server-api-reference}

Le serveur autonome expose une API HTTP+JSON versionnée. Utilisez cette page
pour construire des SDK, scripts, adaptateurs de passerelle ou procédures
d'exploitation appelant directement le serveur. Consultez le
[guide Server](/docs/polyglot/server) pour le déploiement et la configuration,
et la [référence des commandes CLI](/docs/polyglot/cli-reference) pour appeler `dw`.

## En-têtes et versionnement {#headers-and-versioning}

Toutes les requêtes authentifiées utilisent des jetons Bearer sauf si le
serveur est configuré avec un autre pilote d'authentification :

```http
Authorization: Bearer <token>
X-Namespace: default
Content-Type: application/json
Accept: application/json
```

Les routes du plan de contrôle exigent :

```http
X-Durable-Workflow-Control-Plane-Version: 2
```

Les routes du plan worker exigent :

```http
X-Durable-Workflow-Protocol-Version: 1.0
```

Le serveur publie les versions prises en charge et contrats lisibles par
machine via `GET /api/cluster/info`. Les clients devraient y découvrir les
versions avant de démarrer une automatisation de longue durée. Les versions
de plan de contrôle absentes ou incompatibles sont rejetées avec un motif
nommé comme `missing_control_plane_version` ou `unsupported_control_plane_version`.

Pour la validation, la génération de code et les contrôles de dérive, utilisez
le catalogue normatif des [spécifications des protocoles de la plateforme](/docs/platform-protocol-specs)
plutôt que cette référence en prose. Il lie le document OpenAPI du plan de
contrôle, les documents OpenAPI et AsyncAPI du protocole worker, le JSON Schema
`cluster_info` et les schémas associés d'historique, Waterline et de
réparation/actions possibles.

## Découverte et santé {#discovery-and-health}

Ces routes servent aux répartiteurs de charge, à l'initialisation des SDK et
aux contrôles de compatibilité.

| Méthode | Chemin | Authentification | Rôle |
| --- | --- | --- | --- |
| `GET` | `/api/health` | non | Sonde de présence : `status` et un contrôle de la base de données. |
| `GET` | `/api/ready` | non | Sonde de disponibilité : `status` et les contrôles de la base de données qui le déterminent. |
| `GET` | `/api/cluster/info` | oui | Identité du serveur, plages de SDK prises en charge, contrats du plan de contrôle et du protocole worker, codecs des charges utiles, limites et capacités fonctionnelles. |

Exemple :

<!-- docs-example id="server.cluster-info.curl" -->
```bash
curl -sS "$DURABLE_WORKFLOW_SERVER_URL/api/cluster/info" \
  -H "Authorization: Bearer $DURABLE_WORKFLOW_AUTH_TOKEN" \
  -H "X-Namespace: default" | jq '.control_plane.version, .worker_protocol.version'
```

`/api/cluster/info` n'exige volontairement pas l'en-tête de version du plan de
contrôle, car c'est lui qui annonce les versions prises en charge. Consultez
[Découvrir ce qu’un Server prend en charge](./discover-server-support.md) pour
savoir comment décider d'après la réponse.

:::note PHP Server 2.x
Le reste de cette section décrit PHP Server 2.x. Le Server natif 3.x n'envoie
pas `topology`, `coordination_health`, `checks.migrations` ni
`checks.workflow_v2`, et ne répond jamais `topology_role_unavailable`.
:::

### Résumé public de topologie {#public-topology-summary}

`GET /api/health` et `GET /api/ready` renvoient tous deux un objet `topology`
de premier niveau issu du contrat livré de résumé de santé. Utilisez-le pour
identifier le nœud ayant répondu avant la réussite de l'authentification du
plan de contrôle, de la résolution de l'espace de noms ou de la découverte
plus large `/api/cluster/info`.

Le résumé public inclut toujours :

- `topology.schema`
- `topology.version`
- `topology.current_shape`
- `topology.current_process_class`
- `topology.current_roles`
- `topology.execution_mode`
- `topology.matching_role.queue_wake_enabled`
- `topology.matching_role.shape`
- `topology.matching_role.wake_owner`
- `topology.matching_role.task_dispatch_mode`
- `topology.matching_role.partition_primitives`
- `topology.matching_role.backpressure_model`
- `topology.matching_role.discovery_limits.poll_batch_cap`
- `topology.matching_role.discovery_limits.availability_ceiling_seconds`
- `topology.matching_role.discovery_limits.wake_signal_ttl_seconds`
- `topology.matching_role.discovery_limits.workflow_task_lease_seconds`
- `topology.matching_role.discovery_limits.activity_task_lease_seconds`

`topology.matching_role.discovery_limits` est le contrat numérique figé du
rôle d'appariement : `poll_batch_cap` est le lot maximal de lignes de tâches
prêtes renvoyé par interrogation ; `availability_ceiling_seconds` est la
tolérance entre moteurs de stockage appliquée à `available_at`, pour que les
tâches nouvellement disponibles résistent aux écarts d'horodatage inférieurs
à une seconde ; `wake_signal_ttl_seconds` est le TTL par défaut des signaux
`CacheLongPollWakeStore` ; `workflow_task_lease_seconds` et
`activity_task_lease_seconds` sont les durées de bail par défaut des tâches de
workflow et d'activité. Resserrer ces valeurs change le protocole, car workers
et outils aval les utilisent comme contrat de référence de l'appariement.
Renommer un champ est aussi une rupture de protocole.

`/api/ready` renvoie le même bloc `topology` même lorsque le `status` de
disponibilité global vaut `not_ready`. Les sondes peuvent donc distinguer les
réponses de `server_http_node`, `scheduler_node`, `matching_node` et
`execution_node` pendant les blocages d'initialisation.

Exemple :

<!-- docs-example id="server.health.topology.curl" -->
```bash
curl -sS "$DURABLE_WORKFLOW_SERVER_URL/api/health" | jq '{
  status,
  topology: {
    schema: .topology.schema,
    version: .topology.version,
    current_shape: .topology.current_shape,
    current_process_class: .topology.current_process_class,
    current_roles: .topology.current_roles,
    execution_mode: .topology.execution_mode,
    matching_role: .topology.matching_role
  }
}'
```

### Blocages de disponibilité {#readiness-blockers}

`GET /api/ready` renvoie un `status` global et des `checks` lisibles par
machine. Deux contrôles déterminent si le serveur peut évaluer sans risque la
santé de sûreté du déploiement :

- `checks.migrations` est le contrôle d'initialisation et de migration. Il publie
  `repository_exists`, `pending_migrations`, `adoptable_migrations`,
  `blocking_migrations`, `missing_tables`, `operator_surface` et
  `readiness_contract`.
- `adoptable_migrations` indique que les tables de workflow existantes ne
  nécessitent que l'adoption de l'historique des migrations. Le serveur reste
  disponible avec `status: "warning"` pour planifier l'adoption avant la
  prochaine passe de migration.
- `blocking_migrations` indique que des enregistrements de migration de sûreté
  du déploiement sont encore requis. Le serveur refuse avec `status: "pending"`
  et une chaîne `remediation` au lieu de servir comme si la flotte était à jour.
- `operator_surface.available` et `operator_surface.required_tables` indiquent
  si l'interface opérateur v2 dispose des tables durables nécessaires pour
  expliquer la sûreté du déploiement après démarrage.
- `readiness_contract.version` fixe la révision du contrat d'installation et
  d'adoption attendue par les scripts analysant ces champs.
- `checks.workflow_v2` reflète le verdict de sûreté sur tous les espaces de
  noms. Si les prérequis de disponibilité manquent, il annonce
  `status: "blocked"` avec `blocked_by`, `message` et `remediation` au lieu de
  prétendre la flotte saine.

Exemple :

<!-- docs-example id="server.ready.blockers.curl" -->
```bash
curl -sS "$DURABLE_WORKFLOW_SERVER_URL/api/ready" | jq '{
  status,
  migrations: {
    status: .checks.migrations.status,
    adoptable_migrations: .checks.migrations.adoptable_migrations,
    blocking_migrations: (.checks.migrations.blocking_migrations | map(.migration)),
    missing_tables: .checks.migrations.missing_tables,
    operator_surface: .checks.migrations.operator_surface,
    readiness_contract: .checks.migrations.readiness_contract
  },
  workflow_v2: {
    status: .checks.workflow_v2.status,
    blocked_by: .checks.workflow_v2.blocked_by,
    remediation: .checks.workflow_v2.remediation
  }
}'
```

### Manifeste de topologie du cluster {#cluster-topology-manifest}

`/api/cluster/info` renvoie aussi le manifeste `topology` du nœud sous le
schéma `durable-workflow.v2.role-topology`. C'est le moyen pris en charge de
découvrir si le nœud agit actuellement comme `standalone_server`, `embedded`
ou `split_control_execution`, les rôles qu'il détient et les attentes du
serveur pour `matching_role`, `shape_assignments`, `authority_boundaries`,
`failure_domains`, `scaling_boundaries` et `migration_path`. La même réponse
publie l'état actuel de sûreté du déploiement de ce nœud.

Lisez le manifeste ainsi :

- `topology.current_shape`, `topology.current_process_class`,
  `topology.current_roles` et `topology.execution_mode` indiquent la forme de
  rôles effectivement servie par le nœud. Ces champs décrivent le répondant,
  pas toute la flotte.
- `topology.role_vocabulary` est la liste fixe des noms de rôles v2 valides.
- `topology.matching_role.queue_wake_enabled`,
  `topology.matching_role.shape`, `topology.matching_role.wake_owner`,
  `topology.matching_role.task_dispatch_mode`,
  `topology.matching_role.partition_primitives` et
  `topology.matching_role.backpressure_model` indiquent si la découverte
  générale des tâches prêtes s'effectue dans le worker ou par un balayage
  dédié, le processus responsable, les axes de routage stables et la
  frontière d'admission durable appliquée actuellement par v2.
- `topology.matching_role.discovery_limits` publie les valeurs numériques
  figées du contrat d'appariement : `poll_batch_cap`,
  `availability_ceiling_seconds`, `wake_signal_ttl_seconds`,
  `workflow_task_lease_seconds` et `activity_task_lease_seconds`. Vérifiez ainsi
  le déploiement avec le contrat documenté. Le paquet émet les mêmes
  identifiants dans `dw server:info`, l'instantané operator-metrics et la
  santé limitée à un espace de noms.
- `topology.role_catalog` et `topology.authority_surfaces` associent ces rôles
  aux interfaces, surfaces d'écriture durable et chemins de lecture attendus
  par l'automatisation sur le nœud répondant.
- `topology.shape_assignments` est l'inventaire lisible par machine des classes
  de processus pour chaque forme prise en charge. Comparez-y les rôles
  actuels pour rattacher le nœud à une classe de processus documentée.
- `topology.supported_topologies` résume les familles de déploiement prises
  en charge et les classes de nœuds attendues par chacune.
- `coordination_health` résume les risques de déploiement et de compatibilité
  de la flotte dans un bloc lisible par machine. Outre `status` et
  `http_status`, il peut publier `blocked_by`, `message` et `remediation` quand
  l'évaluation est bloquée par des problèmes de disponibilité préalables,
  comme des migrations manquantes ou une base de données inaccessible.
- `coordination_health.checks[]` inclut toujours le contrôle figé `activity_path`
  à côté de `worker_compatibility`, `task_transport`, `routing_health`,
  `durable_resume_paths` et des contrôles de projection/planificateur.
  Équivalent côté activité de `task_transport`, `activity_path` expose les
  exécutions dont le délai schedule-to-start, start-to-close,
  schedule-to-close ou de heartbeat a été dépassé sans application de la limite
  (`timeout_overdue`, `oldest_timeout_overdue_at`,
  `max_timeout_overdue_age_ms`) et le retard persistant de nouvelles tentatives
  (`retrying`, `oldest_retrying_started_at`, `max_retrying_age_ms`). Renommer ce
  contrôle change le protocole.
- `coordination_health.routing_drains` résume les cohortes build-id en drainage
  entre espaces de noms et files. `queues_with_drains` et les entrées
  `build_ids` par file indiquent où le trafic est volontairement éloigné des
  workers en drainage.
- `execution_mode` distingue l'exécution embarquée `local_queue_worker` de
  l'exécution par protocole worker `remote_worker_protocol`.
- `split_control_execution` est une topologie du produit prise en charge, pas
  un second produit serveur ni une autre API.

Exemple :

<!-- docs-example id="server.cluster-info.topology.curl" -->
```bash
curl -sS "$DURABLE_WORKFLOW_SERVER_URL/api/cluster/info" \
  -H "Authorization: Bearer $DURABLE_WORKFLOW_AUTH_TOKEN" \
  -H "X-Namespace: default" \
  | jq '{
    current_shape: .topology.current_shape,
    current_roles: .topology.current_roles,
    execution_mode: .topology.execution_mode,
    matching_role: .topology.matching_role,
    coordination_health: {
      status: .coordination_health.status,
      http_status: .coordination_health.http_status,
      blocked_by: .coordination_health.blocked_by,
      queues_with_drains: .coordination_health.routing_drains.queues_with_drains
    }
  }'
```

Pour le contrat conceptuel de ces champs, dont le vocabulaire des rôles et le
chemin de migration, consultez la
[topologie des rôles de Server](/docs/polyglot/server-role-topology).

### Rejets de topologie sur un mauvais nœud {#wrong-node-topology-rejections}

Les routes hébergées authentifiées rejettent les requêtes si le nœud répondant
n'héberge pas l'interface de contrôle HTTP requise. Le contrôle intervient
après validation du rôle et de la version du protocole, avant résolution de
l'espace de noms, pour ne pas révéler son existence sur un mauvais nœud.

Lors d'un blocage, le serveur renvoie `503` avec
`reason: "topology_role_unavailable"` et :

- `current_shape` : forme de topologie annoncée du nœud répondant.
- `current_process_class` : classe de processus déclarée, comme
  `scheduler_node` ou `execution_node`.
- `current_roles` : rôles effectivement hébergés par ce nœud.
- `required_roles` : rôles des routes hébergées requis par le point de terminaison.
- `missing_roles` : sous-ensemble de `required_roles` absent du nœud répondant.

Les routes du plan de contrôle renvoient cette charge dans son enveloppe. Les
routes du protocole worker renvoient les mêmes champs dans l'enveloppe worker
et conservent l'en-tête normal de version du protocole worker.

Exemple de réponse à `GET /api/workflows` reçu par un nœud limité au planificateur :

```json
{
  "reason": "topology_role_unavailable",
  "message": "This node does not host the topology roles required for this endpoint.",
  "current_shape": "standalone_server",
  "current_process_class": "scheduler_node",
  "current_roles": ["scheduler"],
  "required_roles": ["api_ingress", "control_plane"],
  "missing_roles": ["api_ingress", "control_plane"]
}
```

`GET /api/health`, `GET /api/ready` et `GET /api/cluster/info` authentifié
restent disponibles pour la présence et la découverte même sur les nœuds
n'hébergeant pas l'interface actuelle de contrôle HTTP.

### Contrôle d'initialisation des workflows {#workflow-bootstrap-gate}

Les routes authentifiées qui modifient ou servent le trafic workflow v2
rejettent aussi les requêtes si `checks.workflow_v2.status` du nœud répondant
vaut `blocked`. Le contrôle intervient après validation du rôle et de la
version du protocole, avant résolution de l'espace de noms. Une requête
pendant un déploiement bloqué n'observe donc jamais son existence.

Lors d'un blocage, le serveur renvoie `503` avec `reason: "workflow_v2_blocked"` et :

- `blocked_by` : liste ordonnée des blocages préalables de disponibilité (par
  exemple `migrations`) empêchant le service sûr de workflow v2.
- `remediation` : instruction courte destinée à l'opérateur pour lever les
  blocages, reprise du champ `checks.workflow_v2.remediation` de `/api/ready`.

Les familles de routes soumises à ce contrôle sont :

- **Démarrage et modification de workflows** : toutes les routes
  `/api/workflows` des groupes démarrage, description, commande et commande
  ciblant une exécution (par exemple
  `POST /api/workflows`, `POST /api/workflows/{workflowId}/signal/{signalName}`,
  `POST /api/workflows/{workflowId}/runs/{runId}/cancel`).
- **Modification des planifications** : `POST /api/schedules`,
  `PUT /api/schedules/{scheduleId}`, `DELETE /api/schedules/{scheduleId}`,
  `POST /api/schedules/{scheduleId}/pause`,
  `POST /api/schedules/{scheduleId}/resume`,
  `POST /api/schedules/{scheduleId}/trigger` et
  `POST /api/schedules/{scheduleId}/backfill`.
- **Adaptateurs de passerelle** : `POST /api/bridge-adapters/webhook/{adapter}`.
- **Protocole worker** : toutes les routes `/api/worker` et `/api/worker/*`,
  dont l'inscription, le heartbeat et les opérations d'interrogation,
  finalisation, échec et heartbeat des tâches de workflow, de requête et d'activité.

Les **lectures** des planifications sont volontairement exemptées pour
inspecter leur état pendant une reprise : `GET /api/schedules`,
`GET /api/schedules/{scheduleId}` et `GET /api/schedules/{scheduleId}/history`
restent accessibles tandis que le contrôle bloque les autres routes.

Les routes du plan de contrôle renvoient la charge de blocage dans leur
enveloppe, avec l'en-tête `X-Durable-Workflow-Control-Plane-Version`. Les
routes worker renvoient les mêmes champs `reason`, `blocked_by` et
`remediation` dans leur enveloppe et conservent
`X-Durable-Workflow-Protocol-Version`, pour réagir au motif machine au lieu de
déduire l'état de la file d'un simple `503`.

Exemple de réponse de blocage de `POST /api/workflows` lorsqu'une migration de
sûreté du déploiement manque :

```json
{
  "reason": "workflow_v2_blocked",
  "message": "This node is not ready to serve workflow v2 traffic until bootstrap blockers are cleared.",
  "blocked_by": ["migrations"],
  "remediation": "Restore database connectivity and migrate the workflow tables before relying on workflow v2 rollout-safety health."
}
```

La même charge est renvoyée dans l'enveloppe worker pour `/api/worker/*`.
Les SDK peuvent continuer à se baser sur `reason` et réessayer après levée du
blocage préalable.

### Santé système par espace de noms {#namespace-scoped-system-health}

`GET /api/system/health` est l'interface authentifiée de santé de sûreté du
déploiement et de coordination d'un espace de noms. Elle exige
l'authentification admin et `X-Durable-Workflow-Control-Plane-Version: 2`,
résout l'espace de noms selon les règles normales du plan de contrôle et
renvoie l'espace exact évalué avec l'instantané `health` actuel :

<!-- docs-example id="server.system-health.curl" -->
```bash
curl -sS "$DURABLE_WORKFLOW_SERVER_URL/api/system/health" \
  -H "Authorization: Bearer $DW_ADMIN_TOKEN" \
  -H "X-Namespace: orders-prod" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  | jq '{namespace, status: .health.status, healthy: .health.healthy}'
```

Interprétez la charge ainsi :

- `namespace` : espace dont l'état de déploiement/coordination a été évalué.
- `health.status` et `health.healthy` : verdict global de santé lisible par
  machine pour cet espace de noms.
- `health.checks` et `health.categories` : faits par interface de disponibilité,
  compatibilité, projection et coordination.
- `health.operator_metrics` : métriques actuelles des files, workers et
  réparations de cet espace incluses dans le même instantané.
- `health.structural_limits` : limites structurelles effectives et diagnostics
  associés appliqués par le serveur à cet espace de noms.

## Plan de contrôle des workflows {#workflow-control-plane}

Les routes de workflow relèvent de l'opérateur/du plan de contrôle. Elles
exigent un rôle operator ou admin et `X-Durable-Workflow-Control-Plane-Version: 2`.

| Méthode | Chemin | Rôle |
| --- | --- | --- |
| `GET` | `/api/workflows` | Lister les exécutions du namespace, avec état, type, requête de visibilité, `page_size` et `next_page_token`. |
| `POST` | `/api/workflows` | Démarrer une instance de workflow. |
| `GET` | `/api/workflows/{workflowId}` | Décrire l'exécution actuelle d'un identifiant de workflow. |
| `GET` | `/api/workflows/{workflowId}/debug` | Renvoyer des diagnostics bornés pour examiner une exécution bloquée. |
| `GET` | `/api/workflows/{workflowId}/runs` | Lister les exécutions d'un identifiant de workflow. |
| `GET` | `/api/workflows/{workflowId}/runs/{runId}` | Décrire une exécution précise. |
| `GET` | `/api/workflows/{workflowId}/runs/{runId}/debug` | Renvoyer des diagnostics bornés pour une exécution sélectionnée. |
| `GET` | `/api/workflows/{workflowId}/runs/{runId}/history` | Parcourir par pages les événements d'historique d'une exécution. |
| `GET` | `/api/workflows/{workflowId}/runs/{runId}/history/export` | Exporter l'ensemble de relecture archivable d'une exécution. |

Pour les champs, comparaisons typées, guillemets, priorités, erreurs et exemples de pagination, voir le [Langage de requêtes de visibilité](./visibility-query-language.md). Cette grammaire diffère des gestionnaires de requêtes nommés du workflow et des filtres de liste des schedules.

Les requêtes de démarrage suivent la forme du plan de contrôle indépendante du langage :

<!-- docs-example id="server.workflow-start.curl" -->
```bash
curl -sS -X POST "$DURABLE_WORKFLOW_SERVER_URL/api/workflows" \
  -H "Authorization: Bearer $DURABLE_WORKFLOW_AUTH_TOKEN" \
  -H "X-Namespace: default" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{
    "workflow_type": "orders.fulfillment",
    "workflow_id": "order-1001",
    "task_queue": "orders",
    "input": ["order-1001"],
    "memo": {"source": "api-reference"},
    "search_attributes": {"CustomerId": "cust-42"},
    "duplicate_policy": "fail"
  }'
```

`duplicate_policy` accepte uniquement `fail` et `use-existing`. Si le champ est
omis ou vaut `null`, la politique est `fail`. Les deux politiques créent une
exécution si l'identifiant du workflow n'a pas encore été utilisé.

| Politique | Une exécution active existe déjà | L'exécution existante est clôturée |
| --- | --- | --- |
| `fail` (par défaut) | Refuser le démarrage en double. | Refuser le démarrage en double. |
| `use-existing` | Renvoyer l'exécution existante en attente, en cours ou en sommeil, sans en démarrer une autre. | Refuser le démarrage en double. |

Aucune politique ne rouvre une exécution clôturée. Utilisez un nouvel identifiant
de workflow pour une nouvelle exécution. `reject` n'est pas une valeur acceptée
et entraîne une réponse HTTP 422.

### Commandes de workflow {#workflow-commands}

Le serveur fournit aussi les routes coopératives `request-cancellation`.
Consultez l'[annulation coopérative](/docs/polyglot/cancellation/) pour le
contrat de nettoyage borné et les exigences des workers.

Les commandes ciblant une instance opèrent sur l'exécution actuelle de
l'identifiant de workflow :

| Méthode | Chemin | Rôle |
| --- | --- | --- |
| `POST` | `/api/workflows/{workflowId}/signal/{signalName}` | Envoyer un signal. |
| `POST` | `/api/workflows/{workflowId}/query/{queryName}` | Exécuter une requête de lecture. |
| `POST` | `/api/workflows/{workflowId}/update/{updateName}` | Soumettre ou exécuter une mise à jour. |
| `POST` | `/api/workflows/{workflowId}/cancel` | Fermer immédiatement l'exécution comme annulée ; ne reprend pas le nettoyage du workflow. |
| `POST` | `/api/workflows/{workflowId}/terminate` | Forcer la terminaison. |
| `POST` | `/api/workflows/{workflowId}/repair` | Demander au serveur de réparer un état bloqué réessayable. |
| `POST` | `/api/workflows/{workflowId}/archive` | Archiver une exécution de workflow fermée. |

Les commandes ciblant une exécution rejettent explicitement les cibles
historiques ou les mauvaises exécutions :

| Méthode | Chemin | Rôle |
| --- | --- | --- |
| `POST` | `/api/workflows/{workflowId}/runs/{runId}/signal/{signalName}` | Envoyer un signal uniquement si l'exécution sélectionnée est actuelle. |
| `POST` | `/api/workflows/{workflowId}/runs/{runId}/query/{queryName}` | Exécuter une requête sur l'exécution sélectionnée. |
| `POST` | `/api/workflows/{workflowId}/runs/{runId}/update/{updateName}` | Soumettre ou exécuter une mise à jour uniquement sur l'exécution actuelle. |
| `POST` | `/api/workflows/{workflowId}/runs/{runId}/cancel` | Annuler uniquement l'exécution actuelle sélectionnée. |
| `POST` | `/api/workflows/{workflowId}/runs/{runId}/terminate` | Terminer uniquement l'exécution actuelle sélectionnée. |
| `POST` | `/api/workflows/{workflowId}/runs/{runId}/repair` | Réparer uniquement l'exécution actuelle sélectionnée. |
| `POST` | `/api/workflows/{workflowId}/runs/{runId}/redrive` | Faire un redrive de l’exécution échouée sélectionnée : démarre un successeur qui réutilise ses étapes terminées. Une exécution qui a déjà fait l’objet d’un redrive renvoie son successeur existant, et un `request_id` déjà utilisé pour un autre redrive est refusé. Un refus renvoie `reason`. Voir [Faire un redrive d’une exécution échouée](../failures-and-recovery.md#redrive). |
| `POST` | `/api/workflows/{workflowId}/runs/{runId}/archive` | Archiver uniquement l'exécution sélectionnée actuelle et fermée. |

### Corps des requêtes de signal, de requête et de mise à jour {#command-request-bodies}

Les routes de signal, de requête et de mise à jour prennent un seul objet
JSON. Le Server natif lit ces membres et ignore tous les autres :

| Membre | Signal | Requête | Mise à jour | Valeur |
| --- | --- | --- | --- | --- |
| `input` | oui | oui | oui | Les arguments, décrits ci-dessous. Absent, `null` ou vide signifie aucun argument. |
| `request_id` | oui | non | oui | La [clé de commande](#command-keys) : une chaîne de 255 caractères au plus. Une clé qui commence par `dw-bridge:`, quelle que soit la casse, est refusée avec `422`. |
| `wait_for` | non | non | oui | `accepted` ou `completed`. |
| `wait_timeout_seconds` | non | non | oui | Un entier de 1 à 60 : la durée pendant laquelle l’appel attend `wait_for`. |
| `dry_run` | oui | non | non | `true` est refusé avec `501` et `reason: "signal_dry_run_unavailable"`, et rien n’est enregistré. |

`input` prend l’une de ces formes :

- **Une liste JSON d’arguments positionnels.** Le Server encode chaque élément
  comme une valeur Avro : un entier JSON devient un `long`, un nombre avec une
  partie décimale un `double`, un tableau une liste et un objet une table à
  clés de type chaîne. Le JSON simple ne peut pas exprimer des octets.
- **Un objet JSON qui n’est pas une enveloppe.** Les valeurs de ses membres
  sont les arguments positionnels, dans l’ordre du document.
- **Une enveloppe Avro**, `{"codec": "avro", "blob": "<base64>"}`, dont la
  valeur est la liste des arguments. Utilisez-la pour des octets ou pour des
  valeurs que vous avez encodées vous-même.
- **Une enveloppe Avro JSON**, `{"codec": "avro-json", "value": …}`, sur les
  routes dont `GET /api/cluster/info` annonce le membre d’entrée Avro JSON.
  Consultez [Avro JSON et workers strictement JSON](./avro-json-workers.md).
- **Une référence de charge utile externe du runtime**, décrite ci-dessous,
  pour les arguments qui dépassent le seuil de charge utile externe de
  l’espace de noms.

```json
{
  "input": ["Ada"],
  "request_id": "approve-order-1042"
}
```

Une mise à jour refuse aussi l’ancien membre `wait_policy` avec `422`. Le
document HTTP extérieur reste JSON, mais le Server stocke chaque argument
comme une valeur Avro. `arguments` et `idempotency_key` ne sont pas des
membres de ces corps ; le Server les ignore.

### Clés de commande des signaux et des mises à jour {#command-keys}

La propriété `request_id` du corps d’un signal ou d’une mise à jour est une clé
de commande sur l’instance de workflow. Le Server natif 3.9.2 et les versions
ultérieures appliquent ce contrat et l’annoncent sous
`capabilities.command_request_keys` dans `GET /api/cluster/info`. Les en-têtes
`X-Request-Id` et `X-Correlation-Id` servent uniquement à la corrélation. Une
requête sans `request_id` dans le corps est toujours une nouvelle commande.

- **Même intention.** Une nouvelle tentative avec la même clé, la même
  opération, le même nom, les mêmes arguments typés et la même exécution cible
  renvoie le reçu initial et n’écrit rien. Le reçu conserve les `command_id` et
  `run_id` initiaux et, pour une mise à jour, l’`update_id`, avec
  `retained: true` et `intent_verified: true`. Une nouvelle admission indique
  `retained: false`. Le Server recherche le reçu avant de vérifier l’exécution :
  une nouvelle tentative après la clôture de l’exécution ou sa continuation dans
  une nouvelle exécution l’obtient donc toujours. Les valeurs typées sont
  comparées exactement : `1`, `1.0` et `"1"` diffèrent, tandis que l’ordre des
  clés d’une map n’a pas d’importance.
- **Intention différente.** La même clé avec un autre nom, d’autres arguments ou
  une autre exécution cible est refusée avec `409`,
  `reason: "request_id_conflict"` et `outcome: "rejected_request_id_conflict"`.
  `retained_command_id` désigne la commande initiale et `conflict` liste les
  éléments qui diffèrent (`name`, `arguments` ou `target_or_arguments`). Rien
  n’est écrit et la clé conserve son reçu initial. Ne renvoyez jamais cette
  requête sans modification : envoyez l’entrée initiale pour lire le reçu, ou
  utilisez une nouvelle clé pour une nouvelle entrée.
- **Clé ambiguë.** Une clé qui correspond à une ancienne identité conservée que
  le Server ne peut pas sélectionner en toute sécurité est refusée avec `409`,
  `reason: "request_id_ambiguous"` et `retryable: false`. C’est le cas, par
  exemple, d’une ancienne clé brute qui ressemble au jeton haché d’une autre clé,
  ou de clés qui ne diffèrent que par la casse sur une base de données
  insensible à la casse. Rien n’est écrit et aucun reçu n’est sélectionné.
  Inspectez la commande initiale dans l’historique du workflow avant d’envoyer
  l’entrée sous une nouvelle clé.
- **Ancien reçu.** Une commande admise avant que le Server n’enregistre
  l’intention est relue avec `retained: true` et `intent_verified: false`
  lorsque la clé, le nom et toute exécution cible explicite correspondent. Il
  s’agit de l’admission initiale, et non de la preuve que les arguments de cette
  nouvelle tentative lui correspondent.
- **Format des clés.** Les clés comportent de 1 à 255 caractères Unicode ; elles
  sont opaques et sensibles à la casse, sans normalisation. Les clés vides ou
  plus longues sont refusées sans admission.
- **Durée de vie.** Un signal refusé, par exemple avec `run_not_active`, ne
  réserve pas sa clé. Une clé dure aussi longtemps que sa commande est
  conservée. Lorsque la rétention purge les détails d’une exécution, une requête
  ultérieure portant cette clé est une nouvelle commande.

Avant 3.9.0, une clé de signal répétée enregistrait un second signal, et une
mise à jour réessayée avec des arguments modifiés renvoyait le reçu initial.

Les clients officiels choisissent ou génèrent une clé avant l’envoi, afin que la
clé survive à une perte de réponse :

| Client | Fournir une clé | Refus |
| --- | --- | --- |
| Go SDK 1.0.0+ | `client.SignalWithRequestID()` et `client.PrepareSignal()` acceptent une clé ; `client.Signal()` n’en envoie aucune. `UpdateOptions.RequestID` sur `client.StartUpdate()` et `client.PrepareUpdate()`. Sinon, `StartUpdate()` génère une clé `sdk-go-update-…` par appel. | `*client.Error` avec `Code` valant `request_id_conflict` ou `request_id_ambiguous`. `*client.UpdateRequestError` conserve le `RequestID` de la mise à jour. |
| PHP SDK 3.17.0+ | L’argument `requestId` de `Client::signalWorkflow()`, `updateWorkflow()` et `updateWorkflowReceipt()`, ou des méthodes `signal()` et `update()` du handle. Sinon, une clé `sdk-php-signal-…` ou `sdk-php-update-…` par appel. | `SignalFailed` ou `UpdateFailed` : `isRequestIdConflict()` avec `conflict()` et `retainedCommandId()` ; `isRequestIdAmbiguous()` à partir de PHP SDK 3.21.0 |
| Python SDK 2.19.1+ | `request_id=` sur `Client.signal_workflow()`, `update_workflow()`, `handle.signal()` et `handle.update()`. Sinon, une clé `sdk-python-signal-…` ou `sdk-python-update-…` par appel. | `SignalFailed` ou `UpdateFailed` avec `reason` valant `request_id_conflict` ou `request_id_ambiguous`, ainsi que `request_id` et `details` |
| Rust SDK 4.20.0+ | `Client::signal_workflow_with_request_id()`, `update_workflow()`, `update_workflow_receipt()` et les méthodes `WorkflowHandle` correspondantes. `Client::generate_signal_request_id()` et `generate_update_request_id()` renvoient une clé à l’avance. | `Error::request_id_conflict()` et `Error::request_id_ambiguous()` |
| SDK TypeScript 0.1.1+ | `requestId` dans les options de `handle.update()`, de `client.signalWithStart()` et, à partir de 0.2.0, de `handle.signalWithOptions()`. Sinon, une clé `sdk-typescript-…` par appel. Avant 0.2.0, `handle.signal()` n’en envoie aucune. | `ServerError` avec `reason` `request_id_conflict` ou `request_id_ambiguous` |
| CLI 2.11.0+ | `--request-id` sur `workflow:signal` et `workflow:update`. Sinon, une clé `cli-signal-…` ou `cli-update-…` par invocation. | Code de sortie `9` pour `request_id_conflict` et `10` pour `request_id_ambiguous` |

Go, PHP, Rust, TypeScript et la CLI envoient chaque signal ou mise à jour une seule fois et ne
le renvoient jamais d’eux-mêmes. La politique de nouvelles tentatives de transport
de Python renvoie la même clé. Une clé générée n’existe que pour cet appel :
enregistrez donc votre propre clé lorsqu’une nouvelle tentative doit survivre au
redémarrage d’un processus. Réessayez avec la même clé et la même entrée :

```php
use DurableWorkflow\Exception\SignalFailed;

try {
    $receipt = $client->signalWorkflow('order-123', 'approve', ['Grace'], requestId: 'approve-order-123');
} catch (SignalFailed $failed) {
    if (!$failed->isRequestIdConflict() && !$failed->isRequestIdAmbiguous()) {
        throw $failed; // Retry a transport failure with $failed->requestId().
    }
    // Nothing was recorded. Don't resend unchanged.
}
```

```python
from durable_workflow.errors import SignalFailed

try:
    receipt = await client.signal_workflow(
        "order-123", "approve", args=["Grace"], request_id="approve-order-123",
    )
except SignalFailed as failed:
    if failed.reason not in ("request_id_conflict", "request_id_ambiguous"):
        raise  # Retry a transport failure with failed.request_id.
    # Nothing was recorded. Don't resend unchanged.
```

```rust
let request_id = durable_workflow::Client::generate_update_request_id();
// Save request_id with your operation record before sending.
match client
    .update_workflow_receipt("order-123", "mark-ready", [true], Some(request_id.as_str()))
    .await
{
    Ok(receipt) if receipt["intent_verified"] == false => {
        // A legacy receipt: the original update, not a verified match.
    }
    Ok(receipt) => println!("update {}", receipt["update_id"]),
    Err(error) if error.is_request_id_conflict() || error.is_request_id_ambiguous() => {
        // Nothing was recorded. Don't resend unchanged.
    }
    Err(error) => return Err(error), // Retry a transport failure with request_id.
}
```

```bash
dw workflow:signal order-123 approve --input='["Grace"]' --request-id=approve-order-123
```

La CLI affiche `Retained: yes` pour un reçu conservé. À partir de CLI 2.11.0, un
ancien reçu affiche
`Intent Verified: no (legacy receipt; the Server did not compare this command's intent with it)`.
Une clé de commande admet un signal ou une mise à jour une seule fois. Elle ne
garantit pas que les effets des activités du workflow se produisent exactement
une fois : conservez donc l’idempotence applicative pour les effets externes.

### Redrive natif des temporisateurs déclenchés et horloges de relecture {#native-redrive-timers}

:::note Disponible à partir de Server natif 3.11.0

Server natif [3.11.0](https://github.com/durable-workflow/server/releases/tag/3.11.0) accepte les temporisateurs simples terminés et écrit les horloges de relecture décrites dans cette section. Les versions natives antérieures refusent les temporisateurs déclenchés avec `unsupported_history`.

:::

Pour une exécution par ailleurs admissible ayant échoué dans une activité, le nouveau code accepte un temporisateur simple terminé avant cet échec. Son étape unique doit contenir exactement une paire ordonnée `TimerScheduled` / `TimerFired` avec la même `timer_id` source. Le successeur écrit la paire avec un nouvel ID de temporisateur partagé, ne crée ni ligne ni tâche de temporisateur, et reprend à l’activité échouée sans attendre à nouveau ce temporisateur. L’historique source reste inchangé.

Le `TimerFired` réutilisé nomme le prédécesseur immédiat dans `reused_from_run_id`. Son `reused_recorded_at` conserve l’instant original de l’événement entre redrives répétés. Les activités et marqueurs réutilisés conservent aussi toute la précision fractionnaire disponible lors de la première écriture d’une horloge de repli. L’ancre initiale de relecture vient du début persisté de l’exécution source et passe dans `replayed_started_at` ; les étapes consommées utilisent l’autorité temporelle de leur événement. Les redrives répétés conservent les chaînes d’horloge enregistrées et l’ancre initiale existante. Les fractions omises par un ancien producteur ne peuvent pas être reconstruites. Le format des échéances reste inchangé.

| Refus | Limite du temporisateur conservée par le nouveau code |
| --- | --- |
| `unsupported_timer` | Un temporisateur de scope, groupe parallèle, nettoyage d’annulation, condition ou délai de signal sort du périmètre des temporisateurs simples. |
| `incomplete_timer_step` | Un événement manque, les événements sont inversés ou dupliqués, ou les IDs source manquent, ne sont pas des chaînes ou diffèrent. |

Les temporisateurs annulés restent `unsupported_history`. Collisions d’étapes, trous et frontières d’échec invalides gardent leurs refus explicites. [Quand une exécution échouée peut faire l’objet d’un redrive](../failures-and-recovery.md#redrive-eligibility) énumère les autres étapes qu’un redrive réutilise et tous les refus. Describe et redrive partagent l’admissibilité structurelle ; la comparaison d’empreinte du worker s’applique toujours à la demande de redrive.

La [cohorte réelle de workers froids PHP/Python/Rust](https://github.com/durable-workflow/server/issues/980#issuecomment-6865541932) doit garder la même définition/empreinte lors du remplacement à froid et des redrives répétés. Elle compare des instants UTC analysés à pleine précision à un `TimerFired` source observé avec fraction non nulle, préserve l’historique source et vérifie les nombres originaux de callbacks, la nouvelle identité du temporisateur et l’absence de travail répété. Un affichage en secondes entières ne prouve pas cette précision ; l’historique installé ne doit pas être réécrit pour la fournir. Les tests source à horodatages contrôlés sont une preuve distincte.

Les reçus installés de workers à froid avec des SDK publiés ont réussi contre Server natif 3.11.0 pour PHP SDK 3.18.3, Python SDK 2.17.2 et Rust SDK 4.18.0 ([Server #980](https://github.com/durable-workflow/server/issues/980)). Le serveur stocke ces horloges avec une précision à la milliseconde. Le [suivi de précision/référence de Core](https://github.com/durable-workflow/workflow/issues/992) reste distinct sous [Server #980](https://github.com/durable-workflow/server/issues/980). Le changement n’ajoute pas de prise en charge de l’horloge d’entrée ordinaire à un SDK qui ne l’annonce pas ; les SDK inchangés n’ont pas besoin de nouvelle version pour simplement aligner les numéros. Les formes du protocole, d’OpenAPI et du catalogue restent inchangées.

## Démarrer des activités autonomes {#standalone-activities}

Une activité autonome s’exécute directement sur un worker SDK. Le Server natif accepte ces politiques de doublon à partir de la version 3.14.0. Démarrez un type enregistré avec `POST /api/activities`. `GET /api/activities` liste les jobs, et `GET /api/activities/{activity_id}` décrit l’exécution actuelle. Interrogez cette route jusqu’à un état terminal pour lire le résultat ou l’échec.

```bash
curl -X POST "$SERVER/api/activities" \
  -H "Authorization: Bearer $OPERATOR_TOKEN" \
  -H "Content-Type: application/json" \
  -H "X-Namespace: default" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -d '{
    "activity_id": "invoice-42",
    "activity_type": "billing.send_invoice",
    "task_queue": "billing",
    "input": ["invoice-42"],
    "duplicate_policy": "use-existing"
  }'
```

Une nouvelle exécution renvoie HTTP 201. Pour un ID actif, la politique par défaut `fail` renvoie HTTP 409 avec `activity_already_started`. Un nouvel essai avec le même ID et `use-existing` renvoie HTTP 200 et les identifiants d’origine du run et de l’exécution. Le type et les arguments d’origine restent en place. Un ID clôturé démarre un nouveau run avec chaque politique. Utilisez un ID unique pour chaque job distinct.

La limite par défaut d’une requête est de 2 Mio. Les requêtes trop grandes renvoient HTTP 413 `payload_too_large`. Pour les entrées volumineuses, utilisez le stockage externe du namespace. Les règles d’admission du stockage, de drainage des files et de rétention s’appliquent. Un ID inconnu renvoie HTTP 404. [Champs, délais et rétention](https://github.com/durable-workflow/server/blob/3.19.0/docs/server-reference.md#standalone-activities)

## Espaces de noms et stockage {#namespace-and-storage}

Les routes des espaces de noms exigent les rôles operator ou admin. Leurs
routes de modification et celles de stockage externe exigent le rôle admin.

| Méthode | Chemin | Rôle |
| --- | --- | --- |
| `GET` | `/api/namespaces` | Lister les espaces de noms. |
| `POST` | `/api/namespaces` | Créer un espace de noms. |
| `GET` | `/api/namespaces/{namespace}` | Décrire la rétention, les métadonnées et la politique de stockage d'un espace de noms. |
| `PUT` | `/api/namespaces/{namespace}` | Mettre à jour ses métadonnées ou sa rétention. |
| `POST` | `/api/namespaces/{namespace}/retention-plan` | Prévisualiser une politique de rétention proposée sans l’appliquer. Server natif 3.30.0 et versions ultérieures. |
| `POST` | `/api/namespaces/{namespace}/retention-plan/apply` | Appliquer une politique de rétention planifiée seulement tant que le plan reste valable. Server natif 3.30.0 et versions ultérieures. |
| `PUT` | `/api/namespaces/{namespace}/external-storage` | Configurer sa politique de stockage externe des charges utiles. |
| `POST` | `/api/storage/test` | Effectuer un aller-retour de petite et grande charge utile via le pilote de stockage externe configuré. |

Les routes de plan et d’application de la rétention exigent le rôle admin. Le plan n’écrit rien. L’application refuse un plan périmé ou non concordant et exige une confirmation explicite pour la suppression rétroactive. `PUT /api/namespaces/{namespace}` active toujours une politique de rétention immédiatement. Consultez [Prévisualiser et appliquer une modification de conservation](./server.md#preview-and-apply-a-retention-change) pour le parcours, les champs de réponse et les refus.

Les politiques de stockage externe permettent aux grandes enveloppes de
porter des références stables plutôt que des octets bruts. Le Server stocke
ces charges utiles avec le pilote `local`, dans le répertoire du système de fichiers que
désigne le `config.uri` de la politique. Une politique qui désigne un autre
pilote, comme `s3`, `gcs` ou `azure`, est refusée avec
`422 development_external_storage_driver_unqualified`.

### Enveloppe de référence de charge utile externe {#external-payload-reference-envelope}

Server accepte les références du **runtime**, pas les références avec URI fournisseur des utilitaires embarqués. Une requête contenant `external_storage` est refusée avec HTTP `422` et `external_payload_unsupported`. Ne copiez pas de référence `file://`, `s3://`, `gs://` ou `azure://` dans une requête Server.

L’enveloppe du runtime contient exactement `codec` et `external_payload` :

```json
{
  "codec": "avro",
  "external_payload": {
    "schema": "durable-workflow.v2.runtime-external-payload-reference.v1",
    "reference_id": "ep_01ARZ3NDEKTSV4RRFFQ69G5FAV",
    "codec": "avro",
    "size_bytes": 1048576,
    "sha256": "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
  }
}
```

L’identifiant et l’empreinte ci-dessus sont illustratifs. Utilisez sans modification la référence renvoyée par un véritable téléversement. La référence imbriquée comporte exactement cinq champs :

| Champ | Obligatoire | Signification |
| --- | --- | --- |
| `schema` | oui | `durable-workflow.v2.runtime-external-payload-reference.v1`. |
| `reference_id` | oui | Identifiant opaque Server : `ep_` suivi de 26 caractères ULID majuscules. Ce n’est pas un URI fournisseur. |
| `codec` | oui | `avro`, comme dans l’enveloppe extérieure. |
| `size_bytes` | oui | Taille entière non négative des octets encodés téléversés. |
| `sha256` | oui | SHA-256 de ces mêmes octets, renvoyé en hexadécimal minuscule. |

### Transport des charges externes du runtime {#runtime-external-payload-transport}

Découvrez `namespace.external_payload_storage.transport` via `GET /api/cluster/info`. Son schéma est `durable-workflow.v2.runtime-external-payload-transport.v1`, version `1`. Utilisez ses routes et limites uniquement lorsque le stockage de l’espace de noms est `available`. Server détient le stockage et ne renvoie aucun emplacement de stockage. Le contrat complet, en version 2, est publié sous la forme de [`external-payload-transport.openapi.yaml`](/platform-protocol-specs/external-payload-transport.openapi.yaml).

| Méthode | Chemin | Résultat |
| --- | --- | --- |
| `POST` | `/api/external-payloads/v1` | Téléverse des octets encodés bornés. `201` renvoie le schéma `durable-workflow.v2.runtime-external-payload-upload.v1`, `transport_version: 1` et `reference`. |
| `GET` | `/api/external-payloads/v1/{referenceId}` | Récupère et vérifie les octets encodés référencés. `200` renvoie `application/octet-stream`. |

Les deux routes utilisent un identifiant ordinaire du runtime avec le rôle `worker`, `operator` ou `admin` et `X-Namespace`. Toutes deux exigent `X-Durable-Workflow-Payload-Codec`, `X-Durable-Workflow-Payload-Size` et `X-Durable-Workflow-Payload-SHA256`. Le téléversement exige aussi `Content-Type: application/octet-stream`. Une recherche entre espaces de noms répond introuvable sans révéler les objets d’autrui. Posséder un identifiant ne donne ni accès ni autorité pour terminer un workflow.

Les octets téléversés sont les **octets UTF-8 de la chaîne base64 `blob` de l’enveloppe Avro officielle**, sans saut de ligne ajouté. Ce n’est ni l’Avro binaire décodé ni du JSON métier. Calculez longueur et SHA-256 sur ces octets précis. Par exemple, après installation du SDK Python :

```bash
python - <<'PY'
from pathlib import Path
from durable_workflow.serializer import encode

Path("payload.avro.txt").write_bytes(
    encode([{"message": "large value", "optional": None}]).encode("utf-8")
)
PY

PAYLOAD_SIZE=$(wc -c < payload.avro.txt | tr -d ' ')
PAYLOAD_SHA256=$(sha256sum payload.avro.txt | cut -d ' ' -f 1)

curl --fail-with-body -sS -X POST "$DURABLE_WORKFLOW_SERVER_URL/api/external-payloads/v1" \
  -H "Authorization: Bearer $DURABLE_WORKFLOW_AUTH_TOKEN" \
  -H "X-Namespace: billing" \
  -H "Content-Type: application/octet-stream" \
  -H "X-Durable-Workflow-Payload-Codec: avro" \
  -H "X-Durable-Workflow-Payload-Size: $PAYLOAD_SIZE" \
  -H "X-Durable-Workflow-Payload-SHA256: $PAYLOAD_SHA256" \
  --data-binary @payload.avro.txt > upload.json

REFERENCE_ID=$(jq -r '.reference.reference_id' upload.json)
curl --fail-with-body -sS "$DURABLE_WORKFLOW_SERVER_URL/api/external-payloads/v1/$REFERENCE_ID" \
  -H "Authorization: Bearer $DURABLE_WORKFLOW_AUTH_TOKEN" \
  -H "X-Namespace: billing" \
  -H "X-Durable-Workflow-Payload-Codec: avro" \
  -H "X-Durable-Workflow-Payload-Size: $PAYLOAD_SIZE" \
  -H "X-Durable-Workflow-Payload-SHA256: $PAYLOAD_SHA256" \
  -o fetched.avro.txt
cmp payload.avro.txt fetched.avro.txt
```

Le téléversement vérifie l’intégrité des octets avant d’enregistrer une référence. Il n’exécute aucun workflow et ne prouve pas que les octets sont une charge métier valide. La première requête vérifiée incorporant un état revendique la référence ; la validation et les contrôles ordinaires de requête, d’espace de noms, de tentative de tâche et de bail restent applicables. Pour les téléversements de terminaison des workers, utilisez le SDK officiel et son contexte découvert plutôt que d’inventer une autorisation de bail dans un client direct.

Lisez `limits.max_payload_bytes`, `request_timeout_seconds` et `abandoned_upload_expiry_seconds` dans le manifeste. Les quotas d’octets et d’objets, limites ordinaires de requête et limites de téléversement de terminaison s’appliquent aussi. Selon le seuil, une valeur exactement égale reste intégrée. Les SDK externalisent les valeurs supérieures et peuvent en externaliser d’autres pour respecter la limite de la requête agrégée.

| Résultat | Statut HTTP | Action |
| --- | --- | --- |
| Référence absente ou expirée, ou espace de noms inconnu | `404` / `410` | Restaurez l’objet requis ou corrigez la référence ou l’espace de noms. Ne décodez pas une absence comme `null`. |
| Non autorisé | `401` / `403` | Corrigez identifiant, rôle ou autorisation de l’espace de noms. |
| Enveloppe non prise en charge ou intégrité incorrecte | `415` / `422` | Corrigez codec, champs, taille, empreinte ou octets encodés. |
| Charge trop grande | `413` | Réduisez la valeur encodée ou utilisez une politique supérieure autorisée. |
| Le stockage a refusé l’accès du Server | `424` | `external_payload_storage_access_denied`. Corrigez les permissions de stockage de l’identité du Server ; réessayer plus tôt n’aide pas. |
| Quota, autorisation de téléversement ou budget de terminaison épuisés | `429` | Inspectez la capacité et réessayez uniquement dans le budget d’origine. |
| Stockage indisponible, ou admission au stockage refusée | `503` | Rétablissez la disponibilité du stockage, ou attendez que le refus `storage_pressure` ou `storage_admission_unavailable` soit levé, avant de réessayer dans ce même budget. |
| Terminaison périmée ou conflictuelle | `409` | Ne réessayez pas avec une identité de tâche inventée ou un nouveau bail. |

Server gère la rétention. Aucune route de suppression cliente n’existe. L’éviction du cache ne doit pas supprimer l’objet. Les téléversements non revendiqués peuvent expirer ; propriétaires conservés, objets partagés, défaillances du stockage et blocages de sauvegarde affectent le nettoyage. Un export d’historique contenant une référence n’est pas une sauvegarde autonome de ses octets.

### Prise en charge des charges externes par mode {#external-payload-support-by-mode}

| Client ou worker | Chemin de stockage | Identifiants fournisseur |
| --- | --- | --- |
| SDK Go | Récupération automatique au runtime avec références vérifiées ; téléversement quand `OffloadLargePayloads` est défini sur le client ou le worker. | Server. |
| SDK PHP | Téléversement/récupération automatiques découverts avec références opaques. | Server. |
| SDK Python | Téléversement/récupération automatiques découverts avec références opaques. | Server. |
| SDK Rust | Téléversement/récupération automatiques découverts avec références opaques. | Server. |
| SDK TypeScript | Récupération automatique au runtime avec références vérifiées ; téléversement quand le déchargement `externalPayloads` est activé. | Server. |
| HTTP direct | Téléversement/récupération explicites et référence renvoyée dans un champ de charge pris en charge. | Server. |

Tous les SDK exigent un transport du runtime compatible et disponible. Les utilitaires de pilote fournisseur d’un SDK servent au stockage dont l’application est propriétaire. Leur disponibilité ne fait pas des enveloppes fournisseur un format d’entrée pris en charge par Server.

Le contrat complet d’autorité des requêtes, de résolution des espaces de noms, d’identifiants par rôle et d’enregistrement des workers figure dans [Espaces de noms, authentification et enregistrement des workers](/docs/polyglot/namespace-auth-workers).

## API d'administration du catalogue de services {#service-catalog-admin-apis}

Les routes du catalogue de services sont des routes authentifiées admin du
plan de contrôle. Elles utilisent les mêmes résolution d'espace de noms,
contrôle des rôles de topologie et exigence
`X-Durable-Workflow-Control-Plane-Version: 2` que le reste du plan hébergé.

Cette famille de routes inscrit les métadonnées de points de terminaison,
services et opérations propres à un espace de noms pour le catalogue
inter-espaces de noms. Les noms sont insensibles à la casse en entrée et
normalisés en minuscules dans les réponses et recherches.

| Méthode | Chemin | Rôle |
| --- | --- | --- |
| `GET` | `/api/service-endpoints` | Lister les points de terminaison de services de l'espace de noms actuel. |
| `POST` | `/api/service-endpoints` | Créer un point de terminaison de service. |
| `GET` | `/api/service-endpoints/{endpointName}` | Décrire un point de terminaison. |
| `PUT` | `/api/service-endpoints/{endpointName}` | Mettre à jour sa description ou ses métadonnées. |
| `DELETE` | `/api/service-endpoints/{endpointName}` | Supprimer un point de terminaison inutilisé. |
| `GET` | `/api/service-endpoints/{endpointName}/services` | Lister les services inscrits sous un point de terminaison. |
| `POST` | `/api/service-endpoints/{endpointName}/services` | Créer un service sous un point de terminaison. |
| `GET` | `/api/service-endpoints/{endpointName}/services/{serviceName}` | Décrire un service. |
| `PUT` | `/api/service-endpoints/{endpointName}/services/{serviceName}` | Mettre à jour sa description ou ses métadonnées. |
| `DELETE` | `/api/service-endpoints/{endpointName}/services/{serviceName}` | Supprimer un service inutilisé. |
| `GET` | `/api/service-endpoints/{endpointName}/services/{serviceName}/operations` | Lister les opérations inscrites sous un service. |
| `POST` | `/api/service-endpoints/{endpointName}/services/{serviceName}/operations` | Créer une liaison d'opération. |
| `GET` | `/api/service-endpoints/{endpointName}/services/{serviceName}/operations/{operationName}` | Décrire une opération. |
| `GET` | `/api/service-endpoints/{endpointName}/services/{serviceName}/operations/{operationName}/service-calls/{serviceCallId}` | Décrire un instantané durable d'appel de service. |
| `PUT` | `/api/service-endpoints/{endpointName}/services/{serviceName}/operations/{operationName}` | Mettre à jour une liaison d'opération. |
| `DELETE` | `/api/service-endpoints/{endpointName}/services/{serviceName}/operations/{operationName}` | Supprimer une opération inutilisée. |

Les collections de réponse utilisent les tableaux `service_endpoints`,
`services` ou `operations`. Chaque ressource inclut un nom stable en
minuscules, des métadonnées et des horodatages :

- Les points de terminaison renvoient `id`, `namespace`, `endpoint_name`,
  `description`, `metadata`, `created_at` et `updated_at`.
- Les services ajoutent `endpoint_id` et `service_name`.
- Les opérations ajoutent `service_id`, `operation_name`, `operation_mode`,
  `handler_binding_kind`, `handler_target_reference`, `handler_binding`,
  `deadline_policy`, `idempotency_policy`, `cancellation_policy`,
  `retry_policy`, `boundary_policy` et `metadata`.
- Les instantanés d'appels ajoutent `caller_namespace`, les identifiants de
  workflow appelant et lié, `status`, `resolved_binding_kind`,
  `resolved_target_reference`, les références de charges utiles, instantanés
  de politiques et horodatages du cycle de vie comme `accepted_at`,
  `started_at`, `completed_at`, `failed_at` et
  `cancelled_at`.

Les requêtes de création/mise à jour d'opération utilisent les mêmes noms de
champs JSON que la réponse. `operation_mode` vaut `sync` ou `async`.
`handler_binding_kind` vaut
`start_workflow`, `signal_workflow`, `update_workflow`, `query_workflow`,
`activity_execution` ou `invocable_http`. Une nouvelle opération doit fournir
`handler_target_reference` ou une charge `handler_binding` non vide.

Le détail imbriqué de l'appel expose aussi `service_call_attempts`,
`retry_attempt_count`, le `call_deadline_at` d'origine, les métadonnées typées
d'échec et le `result_envelope` Avro conservé. Les appels acceptés ou démarrés
ne sont pas terminaux. L'appelant workflow attendant la fin reçoit le résultat
réel ou l'échec/annulation terminal du workflow lié, en conservant l'identité
et l'échéance de l'appel d'origine.

Utilisez l'[inspection CLI des appels de service](./cli-reference.md#service-call-inspection)
ou le catalogue Waterline pour inspecter cet appel d'origine. L'inspection ne
demande pas une autre exécution du service.

Les suppressions sont refusées avec HTTP `409` et un motif nommé tant que des
dépendants existent, comme `endpoint_has_services`, `service_has_operations`
ou `operation_has_service_calls`.

## Adaptateurs de passerelle {#bridge-adapters}

Les adaptateurs de passerelle sont des points d'entrée bornés. Ils n'exécutent
pas de code workflow ; ils transmettent les événements au plan de contrôle et
renvoient un résultat nommé.

| Méthode | Chemin | Rôle |
| --- | --- | --- |
| `POST` | `/api/bridge-adapters/webhook/{adapter}` | Démarrer, signaler ou mettre à jour un workflow depuis un événement de type webhook. |

Exemple :

```bash
curl -sS -X POST "$DURABLE_WORKFLOW_SERVER_URL/api/bridge-adapters/webhook/stripe" \
  -H "Authorization: Bearer $DURABLE_WORKFLOW_AUTH_TOKEN" \
  -H "X-Namespace: default" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{
    "action": "start_workflow",
    "idempotency_key": "evt_1001",
    "target": {
      "workflow_type": "orders.fulfillment",
      "task_queue": "orders",
      "business_key": "order-1001"
    },
    "input": {"order_id": "order-1001"}
  }'
```

Utilisez les champs de réponse comme `outcome`, `reason`, `idempotency_key` et
`control_plane_outcome` au lieu de déduire le comportement du seul état HTTP.

## Protocole worker {#worker-protocol}

Les routes worker exigent le rôle worker et
`X-Durable-Workflow-Protocol-Version: 1.0`. Les SDK les utilisent en interne ;
les workers de langages personnalisés peuvent implémenter le même protocole.

| Méthode | Chemin | Rôle |
| --- | --- | --- |
| `POST` | `/api/worker/register` | Inscrire l'identité du worker, les files, types workflow/activité pris en charge, capacité, runtime et métadonnées du build. |
| `POST` | `/api/worker/heartbeat` | Rafraîchir la visibilité de la flotte et les informations de compatibilité. |
| `POST` | `/api/worker/workflow-tasks/poll` | Interroger en attente longue les tâches de workflow. |
| `POST` | `/api/worker/workflow-tasks/{taskId}/history` | Récupérer l'historique paginé d'une tâche de workflow sous bail. |
| `POST` | `/api/worker/workflow-tasks/{taskId}/heartbeat` | Envoyer un heartbeat d'une tâche de workflow sous bail. |
| `POST` | `/api/worker/workflow-tasks/{taskId}/complete` | Terminer une tâche de workflow avec des commandes. |
| `POST` | `/api/worker/workflow-tasks/{taskId}/fail` | Faire échouer une tâche de workflow. |
| `POST` | `/api/worker/query-tasks/poll` | Interroger en attente longue les tâches de requête routées par le serveur. |
| `POST` | `/api/worker/query-tasks/{queryTaskId}/complete` | Terminer une tâche de requête. |
| `POST` | `/api/worker/query-tasks/{queryTaskId}/fail` | Faire échouer ou rejeter une tâche de requête. |
| `POST` | `/api/worker/activity-tasks/poll` | Interroger en attente longue les tâches d'activité. |
| `POST` | `/api/worker/activity-tasks/{taskId}/heartbeat` | Envoyer un heartbeat d'une tâche d'activité sous bail. |
| `POST` | `/api/worker/activity-tasks/{taskId}/complete` | Terminer une tâche d'activité. |
| `POST` | `/api/worker/activity-tasks/{taskId}/fail` | Faire échouer une tâche d'activité. |

Les workers devraient traiter les identifiants de bail, tentatives,
identifiants de tâches et points de heartbeat comme des valeurs opaques émises
par le serveur. Un bail périmé ou un mauvais identifiant de tâche renvoie une
erreur nommée du protocole au lieu de terminer silencieusement le travail.

Quand `worker_protocol.server_capabilities.poll_status` vaut `true`, chaque
réponse d'interrogation de tâche de workflow, d'activité et de requête porte
un champ `poll_status` lisible par machine. Examinez-le avant les champs de
charge utile propres à la route :

| `poll_status` | État HTTP habituel | Signification |
| --- | --- | --- |
| `leased` | `200` | Le serveur a loué une tâche et `task` contient sa charge utile. |
| `empty` | `200` | Aucune tâche correspondante n'était prête avant le retour. |
| `throttled` | `200` | La file est visible, mais les limites d'admission des baux ou de distribution ont retenu une nouvelle tâche. |
| `unavailable` | `503` ou `200` | Le serveur n'a pas pu coordonner sans risque un chemin d'interrogation et a renvoyé une indisponibilité typée plutôt qu'un résultat vide silencieux. |
| `draining` | `409` | La cohorte inscrite du worker est en drainage ; le serveur refuse un nouveau bail et renvoie `reason: "worker_draining"`. |

### Flags de comportement du SDK {#sdk-behavior-flags}

Un flag de comportement du SDK consigne dans l'historique d'une exécution que
le SDK a modifié une règle d'ordonnancement du runtime à partir d'un tour de
workflow logique. La relecture suit alors le flag enregistré plutôt que le code
actuel du worker, de sorte qu'un correctif ne change jamais le sens d'un
historique existant.

**Lecteurs.** Un worker lit les flags lorsqu'il propose
`sdk_behavior_flags_reader` dans le `capability_manifest` de son inscription,
avec `workflow_task_turns`, au protocole de worker 1.24, et que la réponse
d'inscription le confirme. Une tâche de workflow, une requête ou une validation
de mise à jour portant des flags n'est envoyée qu'à une telle inscription. Les
lecteurs sont livrés dans Go SDK v0.18.0, PHP SDK 3.54.0, Python SDK 2.46.0 et
Rust SDK 5.14.0.

**Quand l'écriture est disponible.** Les versions de Server jusqu'à 3.56.0
persistent, relisent, exportent et importent les flags, mais refusent toute
proposition. Les versions ultérieures acceptent les propositions et annoncent
`sdk_behavior_flags_authoring` dans `worker_protocol.server_capabilities`,
séparément de la capacité de lecteur. Une réponse d'inscription ne la porte
qu'à côté de la confirmation du lecteur. Le serveur n'enregistre une
proposition que lorsque :

- elle arrive sur une complétion de tâche de workflow qui fait avancer
  l'exécution, et non sur un checkpoint ;
- la tâche réclamée est un tour de workflow logique, donc l'exécution utilise
  des tours suivis ;
- la tâche a été réclamée par l'inscription active du worker, et cette
  inscription a confirmé le lecteur.

La complétion porte `sdk_behavior_flags`, une liste d'identifiants de flags. Le
serveur enregistre `SdkBehaviorFlagsActivated` dans ce tour et le renvoie sous
la forme `sdk_behavior_flags_activation` ; les flags s'appliquent à partir du
tour suivant. Toute autre tâche réclamée reçoit `409` avec
`reason: "sdk_behavior_flags_reader_required"`, et rien n'est écrit.

**Cycle de vie.** Chaque SDK introduit ses propres flags :

1. Livrer et qualifier le lecteur dans chaque version du SDK qui sert la file.
2. Mettre à niveau chaque worker de la file vers une version avec lecteur.
3. Ne proposer le flag que tant que la découverte annonce
   `sdk_behavior_flags_authoring`. Aujourd'hui, aucun SDK publié ne propose de
   flag.
4. Pour retirer un flag, cesser de le proposer, mais conserver les deux chemins
   de relecture tant que des historiques conservés peuvent sélectionner l'un ou
   l'autre. Ne jamais réutiliser un identifiant de flag.

## Visibilité de la flotte et des files de tâches {#fleet-and-task-queue-visibility}

Ces routes exposent les diagnostics opérationnels des flottes de workers et
de l'admission des files. Elles appartiennent au plan de contrôle.

| Méthode | Chemin | Rôle |
| --- | --- | --- |
| `GET` | `/api/workers` | Lister les workers inscrits. |
| `GET` | `/api/workers/{workerId}` | Décrire un worker. |
| `DELETE` | `/api/workers/{workerId}` | Désinscrire un worker. |
| `GET` | `/api/task-queues` | Lister les files de tâches et leur état d'admission. |
| `GET` | `/api/task-queues/{taskQueue}` | Décrire les capacités workflow/activité/requête d'une file. |
| `GET` | `/api/task-queues/{taskQueue}/build-ids` | Lister les build ids observés sur une file. |
| `POST` | `/api/task-queues/{taskQueue}/build-ids/drain` | Marquer une cohorte build-id en drainage pour arrêter les nouvelles prises de tâches. |
| `POST` | `/api/task-queues/{taskQueue}/build-ids/resume` | Effacer un drainage antérieur pour permettre de nouvelles prises de tâches. |

Les réponses des files distinguent l'absence de workers des emplacements
saturés, plafonds de baux actifs, budgets de distribution et contre-pression
des tâches de requête. Le drainage et la réactivation prennent un corps JSON
`{"build_id": "..."}` (ou `{"build_id": null}` pour la cohorte non versionnée),
sont idempotents et persistent l'intention de l'opérateur pour conserver un
état fidèle même après retrait des workers. Lorsqu'un heartbeat observe
`drain_intent: "draining"`, les interrogations worker renvoient HTTP `409`
avec `poll_status: "draining"` et `reason: "worker_draining"` au lieu de louer
de nouvelles tâches. Consultez le [déploiement des build-id de workers](/docs/polyglot/worker-build-id-rollout)
pour le cycle complet de migration, de canari, de drainage et de retour arrière.

## Planifications et attributs de recherche {#schedules-and-search-attributes}

Les routes de planification appartiennent au plan de contrôle.

| Méthode | Chemin | Rôle |
| --- | --- | --- |
| `GET` | `/api/schedules` | Lister les planifications. |
| `POST` | `/api/schedules` | Créer une planification. |
| `GET` | `/api/schedules/{scheduleId}` | Décrire une planification. |
| `PUT` | `/api/schedules/{scheduleId}` | Mettre à jour sa spécification, action, note, mémo ou ses attributs de recherche. |
| `DELETE` | `/api/schedules/{scheduleId}` | Supprimer une planification. |
| `POST` | `/api/schedules/{scheduleId}/pause` | Suspendre les futurs déclenchements. |
| `POST` | `/api/schedules/{scheduleId}/resume` | Reprendre une planification suspendue. |
| `POST` | `/api/schedules/{scheduleId}/trigger` | Déclencher immédiatement une planification. |
| `POST` | `/api/schedules/{scheduleId}/backfill` | Rattraper une fenêtre temporelle. |
| `GET` | `/api/search-attributes` | Lister les attributs de recherche inscrits. |
| `POST` | `/api/search-attributes` | Inscrire un attribut de recherche. |
| `DELETE` | `/api/search-attributes/{name}` | Supprimer un attribut de recherche. |

Les noms et types d'attributs font partie du contrat de recherche de l'espace
de noms. Évitez les attributs à forte cardinalité dans les tableaux de bord
opérateurs et les étiquettes de métriques.

### Autorité du résumé de dispatch des programmations {#schedule-dispatch-summary}

Le Server natif 3.10.0 publié ajoute un `dispatch_summary` complet avec `version: 1`, `state`, `last_outcome` et `buffered_actions_count` aux éléments de liste et aux réponses describe des programmations. Les anciens producteurs l’omettent ; une liste vide ne prouve pas la prise en charge. Examinez le champ complet au lieu de déduire le support d’une version. Le [contrat de programmation taggé](https://github.com/durable-workflow/server/blob/3.10.0/docs/server-reference.md#schedules) définit la forme exacte.

| État | Dernier résultat | Nombre actuel en tampon |
|---|---|---|
| `known` | Dispatch enregistré complet | Entier de 0 à 9007199254740991 |
| `never` | `null`, établi seulement à la création | `0` |
| `unavailable` | `null`, y compris autorité ancienne ou stockée invalide | `null` |

Les résultats connus sont `started`, `buffered`, `skipped` ou `failed`, avec l’ID de résultat, l’heure d’enregistrement, le motif et les identités workflow/run applicables complets. Le nombre actuel en tampon est distinct : un vidage ultérieur peut laisser un résultat buffered enregistré avec un compteur à 0. Le statut d’exécution du dernier workflow est aussi distinct ; un dispatch Started peut pointer vers un workflow ensuite Failed.

Chaque résumé est borné à 4096 octets UTF-8 sérialisés. Une transition incapable d’enregistrer le contrat complet stocke une autorité indisponible, sans tronquer le motif ni changer l’opération de programmation. Des données absentes, null, partielles ou non prises en charge ne sont pas une autorité v1. Un résumé unavailable valide prévaut sur les preuves anciennes. Un describe ultérieur possède le résumé entier, absence ou null inclus ; ne le fusionnez jamais champ par champ avec une ancienne liste. Les mises à niveau ne reconstruisent pas l’autorité depuis les anciens tableaux. La lecture bornée de la page ne nécessite pas un describe par ligne. Il s’agit du producteur ; le consommateur publié et l’actualisation visible de Waterline sont qualifiés séparément.

### Filtres et continuation des listes de planifications {#schedule-list-filters}

`GET /api/schedules` lit l’espace de noms de la requête. La [qualification de PHP Server publié avec une installation normale](https://github.com/durable-workflow/durable-workflow.github.io/issues/402#issuecomment-6370122227) vérifie les filtres combinés et la continuation. Envoyez les paramètres suivants avec l’encodage URL habituel :

| Paramètre | Valeur acceptée |
| --- | --- |
| `status` | `active` ou `paused`. |
| `workflow_type` | Type de workflow non vide, de 255 caractères au maximum. Les espaces seuls sont invalides. |
| `query` | Expression de visibilité non vide, de 2048 caractères au maximum. |
| `page_size` | Entier de 1 à 200, 50 par défaut. |
| `next_page_token` | Jeton opaque non vide, de 8192 caractères au maximum. |

Le statut, le type de workflow et les prédicats de requête se combinent avec `AND`. Une requête de visibilité des planifications accepte des prédicats d’égalité reliés par `AND`, par exemple `Region = "eu" AND TaskQueue = "orders"`. Les champs intégrés sont `ScheduleId`, `Status`, `WorkflowType`, `TaskQueue` et `Note`. Les autres champs doivent être des attributs de recherche enregistrés dans l’espace de noms de la requête, avec des littéraux correspondant à leurs types. L’égalité sur un attribut `keyword_list` teste l’appartenance. Les opérateurs tels que `OR`, `NOT`, `IN`, `LIKE` et les comparaisons d’intervalle ne sont pas acceptés et renvoient `422`.

La réponse contient `namespace`, `schedules`, `schedule_count` pour cette page et `next_page_token`. Continuez uniquement si un jeton est renvoyé. Transmettez-le sans modification avec les mêmes espace de noms, statut, type de workflow et requête. Le jeton est lié à la sélection de filtres analysée. La pagination lit des données évolutives plutôt qu’un instantané. Un curseur supprimé ou ne correspondant plus aux filtres impose un nouveau parcours sans jeton.

| HTTP / motif | Action suivante |
| --- | --- |
| `422` / `unsupported_schedule_list_filter` | Supprimez les noms de paramètres non acceptés. |
| `422` / `validation_failed` | Corrigez les erreurs de validation des champs. |
| `422` / `unsupported_schedule_visibility_field` | Utilisez un champ intégré ou un attribut enregistré dans cet espace de noms. |
| `422` / `unsupported_schedule_visibility_predicate` | Utilisez des prédicats d’égalité reliés par `AND`. |
| `400` / `malformed_schedule_page_token` | Utilisez le jeton reçu sans modification ou recommencez sans jeton. |
| `403` / `schedule_page_token_namespace_mismatch` | Utilisez l’espace de noms d’origine ou recommencez dans l’espace voulu. |
| `409` / `schedule_page_token_filter_mismatch` | Recommencez sans jeton après un changement de filtres. |
| `409` / `stale_schedule_page_token` | Recommencez sans jeton sur l’ensemble filtré actuel. |

Les [exemples CLI de filtrage et de pagination des planifications](/docs/polyglot/cli-reference#schedule-list-filters) suivent le même contrat. Un refus de liste indique le champ `field` concerné et les détails de validation. Examinez le motif avant de réessayer.

## Opérations système {#system-operations}

Les routes système exigent le rôle admin. Ce sont des passes opérateur
explicites : privilégiez les routes d'état avant les passes en automatisation.

| Méthode | Chemin | Rôle |
| --- | --- | --- |
| `GET` | `/api/system/health` | Renvoyer l'instantané de santé de sûreté du déploiement et de coordination de l'espace de noms, sous `health`. |
| `GET` | `/api/system/metrics` | Renvoyer des métriques JSON bornées. |
| `GET` | `/api/system/operator-metrics` | Renvoyer l'instantané de métriques opérateur de l'espace de noms : exécutions, tâches, retard, réparation, workers et limites structurelles. |
| `GET` | `/api/system/repair` | Inspecter le retard de réparation des workflows. |
| `POST` | `/api/system/repair/pass` | Exécuter une passe de réparation de workflows. |
| `GET` | `/api/system/activity-timeouts` | Inspecter le retard des délais d'activité dépassés. |
| `POST` | `/api/system/activity-timeouts/pass` | Exécuter une passe d'application des délais d'activité. |
| `GET` | `/api/system/retention` | Inspecter le retard de nettoyage de rétention. |
| `POST` | `/api/system/retention/pass` | Exécuter une passe de nettoyage de rétention. |

Pour la rétention, la route d'état lit la politique actuelle de
l'espace de noms et renvoie une liste bornée d'exécutions admissibles. Modifier
la politique affecte aussi l'historique fermé existant. Une passe sans filtre
sélectionne les exécutions expirées ; des `run_ids` explicites ciblent
directement les exécutions fermées sans filtre d'âge borné. La rétention
illimitée et les protections des archives restent applicables. Revoyez la
[procédure de rétention et les étapes de sauvegarde](./server.md#retention)
avant de modifier la politique ou de nettoyer.

`/api/system/health` répond rapidement à la question de la santé suffisante
d'un espace pour continuer à recevoir du trafic. Il renvoie
`{namespace, health}`, où `health` contient les contrôles de sûreté du
déploiement catégorisés, l'instantané imbriqué `health.operator_metrics` et le
résumé des limites structurelles utilisé par l'interface de santé.

`/api/system/operator-metrics` complète `/api/cluster/info` à l'échelle d'un
espace de noms pour obtenir les nombres bruts de tâches en retard, l'âge du
blocage par compatibilité, le détail de la flotte et les autres métriques
derrière le résumé de santé.

`/api/system/metrics` est une interface JSON opérateur, pas un point de
collecte Prometheus. Les noms et dimensions des métriques sont bornés par la
politique de croissance bornée du serveur.

## Contrat d'erreur {#error-contract}

Les réponses d'erreur utilisent des codes d'état HTTP et des motifs nommés
lisibles par machine. Les clients devraient examiner `reason` ou les motifs
imbriqués du plan de contrôle/protocole worker, pas les messages rédigés.

États courants :

| État | Signification |
| --- | --- |
| `400` | En-tête de protocole/version absent ou incompatible, requête mal formée ou méthode de route non prise en charge. |
| `401` | Authentification absente ou invalide. |
| `403` | Le jeton authentifié n'a pas le rôle requis. |
| `404` | Espace de noms, workflow, exécution, planification, worker ou attribut de recherche introuvable. |
| `409` | Doublon ou conflit, comme un workflow déjà démarré, une cible d'exécution invalide ou une [clé de commande](#command-keys) réutilisée (`request_id_conflict` ou `request_id_ambiguous`). |
| `422` | Échec de validation ; la réponse contient les détails par champ. |
| `429` | Capacité d'admission ou de file de tâches pleine. |
| `503` | La requête a atteint un nœud sans les rôles de topologie requis. Les routes hébergées renvoient `reason: "topology_role_unavailable"` avec `current_shape`, `current_process_class`, `current_roles`, `required_roles` et `missing_roles`. Le même état avec `reason: "workflow_v2_blocked"`, `blocked_by` et `remediation` couvre les routes de démarrage/modification de workflow, modification de planification, adaptateur de passerelle et protocole worker pendant un blocage d'initialisation v2. Les lectures de planification (`GET /api/schedules`, `GET /api/schedules/{scheduleId}`, `GET /api/schedules/{scheduleId}/history`) restent disponibles pour inspecter l'état pendant la reprise. |
| `500` | Échec serveur. Ne le considérez comme réessayable que si l'opération est idempotente ou possède une clé d'idempotence. |

Les réponses de validation incluent `reason: "validation_failed"` avec
`errors` ou `validation_errors`. Les réponses des commandes workflow projettent
aussi les détails de validation et d'opération dans l'objet `control_plane` imbriqué.

## Voir aussi {#see-also}

- [Guide Server](/docs/polyglot/server)
- [Espaces de noms, authentification et inscription des workers](/docs/polyglot/namespace-auth-workers)
- [Protocole worker](/docs/polyglot/worker-protocol)
- [Admission des files de tâches](/docs/polyglot/task-queue-admission)
- [Exécution externe](/docs/polyglot/external-execution)
- [Référence des commandes CLI](/docs/polyglot/cli-reference)
