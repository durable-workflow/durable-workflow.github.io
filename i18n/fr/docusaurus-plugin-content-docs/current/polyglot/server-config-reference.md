---
sidebar_position: 3
title: Référence de configuration de Server
description: Variables d’environnement de Durable Workflow Server, valeurs par défaut, anciens alias et paramètres d’infrastructure.
tags:
  - server
  - config
  - reference
  - operations
keywords:
  - configuration Durable Workflow Server
  - variables d’environnement DW
  - audit de l’environnement Server
  - environnement du serveur workflow
---

# Référence de configuration de Server {#server-config-reference}

Cette page décrit le contrat des variables d’environnement `DW_*` destiné aux opérateurs de l’image Durable Workflow Server. Utilisez-la pour préparer vos modèles de déploiement, vérifier la configuration de production ou remplacer les anciens noms `WORKFLOW_*` / `ACTIVITY_*` par le contrat Server v2. Le Server actuel est le Server natif 3.x ; la section [Server natif 3.x](#native-server-3x) indique les paramètres qu’il applique, ignore ou refuse. PHP Server 2.x est figé en 2.11.8.

## Server natif 3.x {#native-server-3x}

Le natif lit son environnement une seule fois, au démarrage du processus, et ne conserve aucun cache de configuration. Pour modifier un paramètre, redémarrez ou remplacez le processus Server. Comme `env:audit` côté PHP, l’audit natif signale les noms `DW_*` inconnus et les anciens noms, et `DW_ENV_AUDIT_STRICT=1` transforme ces avertissements en refus de démarrer.

Le natif 3.68.0 et versions ultérieures lit `DW_INVOCABLE_CARRIERS_PATH`, le chemin d’un fichier `durable-workflow.invocable-carriers.config`. Ce fichier liste les seuls points de terminaison que peuvent atteindre les appels de service liés à un transporteur invocable (`invocable_http`). Le natif le lit une seule fois au démarrage, et un fichier invalide refuse le démarrage avec un message nommant le transporteur et la règle. Ce n’est pas une configuration d’exécuteur externe : le natif refuse toujours `DW_EXTERNAL_EXECUTOR_CONFIG_PATH` et `DW_EXTERNAL_EXECUTOR_CONFIG_OVERLAY`, qui associaient les tâches d’activité à des transporteurs sous PHP 2.x. Consultez [transporteurs invocables d’appels de service](./invocable-carrier.md#service-call-invocable-carriers) et [Invocable carriers](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#invocable-carriers) dans la référence du Server.

Le runtime natif 3.9.1 prend en charge l’admission de stockage optionnelle à partir d’une observation locale publiée par l’opérateur. Définissez `DW_STORAGE_ADMISSION_FILE` avec son chemin absolu et `DW_STORAGE_ADMISSION_SOURCE` avec l’identité de source attendue ; `DW_STORAGE_ADMISSION_MAX_AGE_SECONDS` vaut 15 par défaut (plage 1–300). Sans chemin ni source, la fonction est désactivée. Une observation absente, invalide ou périmée refuse le nouveau travail avec `503 storage_admission_unavailable` ; `draining` ou `fenced` le refuse avec `503 storage_pressure`. Readiness renvoie aussi 503 tandis que la santé de la base peut rester à 200. Les [contrôles publiés du consommateur de fichier 3.9.1](https://github.com/durable-workflow/server/issues/951#issuecomment-6853859351) vérifient ces cas et la reprise après remplacement atomique du fichier. Ils ne qualifient pas la mesure physique des quotas. Il s’agit d’un contrôle d’admission, pas d’une barrière d’écriture ou d’une réservation d’octets.

Le runtime natif 3.9.2 exige aussi que le descripteur d’observation déjà ouvert appartienne à root ou à l’UID effectif du Server. Un autre propriétaire entraîne `storage_admission_unavailable` ; les contrôles propriétaire/type/mode/contenu utilisent le même descripteur. Les opérateurs doivent fournir des ancêtres de confiance et le mappage de conteneur en lecture seule prévu : le runtime n’impose pas la propriété des ancêtres. La [correction publiée en 3.9.2](https://github.com/durable-workflow/server/releases/tag/3.9.2#storage-admission-observation-ownership) n’établit pas l’acceptation d’un collecteur physique et n’ajoute aucune tolérance pour les envois de complétion pendant `draining`.

Le natif n’a ni plafonds côté serveur de baux ou de distribution des files de tâches, ni groupes de budget, ni admission des requêtes par namespace, ni quotas d’état durable par namespace, ni plafonds des polls en attente par namespace, et il n’en existe encore aucun équivalent natif. Ses plafonds des polls en attente sont ceux à l’échelle du nœud décrits ci-dessus. Chaque processus Server natif ouvre au plus quatre connexions à la base de données. Les tâches de requête de lecture ont une borne fixe de 16 tâches en attente ou louées par namespace ; au-delà, les nouvelles requêtes de lecture sont refusées avec HTTP `429` et `query_task_queue_full`, comme sur PHP. Cette borne n’est pas configurable. Pour borner la concurrence des tâches sur le natif, dimensionnez les emplacements de chaque worker SDK et le nombre de workers. [Admission des files de tâches](/docs/polyglot/task-queue-admission) décrit les contrôles de PHP 2.x.

Le natif lit aussi des paramètres hors du contrat PHP :

- `DW_BIND_ADDRESS` : l’adresse d’écoute. Le binaire utilise par défaut `127.0.0.1:8080` ; l’image publiée définit `0.0.0.0:8080`.
- `DW_RUST_MAINTENANCE_LOOP` : `1` ou `true` ajoute la passe de réparation (réparation des tâches et délais d’expiration des activités) à la boucle in-process des timers et schedules. L’image publiée définit `1`, car elle n’a pas de planificateur séparé.
- `DW_RUST_EXPERIMENTAL` : requis à `1` uniquement par les builds de développement sans version de release. Les images de release n’en ont pas besoin.
- `DW_V2_LIMIT_HISTORY_TRANSACTION_ROWS` (ancien nom `WORKFLOW_V2_LIMIT_HISTORY_TRANSACTION_ROWS`) : appliqué avant même son ajout au contrat PHP.
- Des paramètres propres au natif, comme `DW_WORKER_LEASE_CREDENTIAL`, `DW_WORKER_REGISTRATION_RETENTION_SECONDS`, `DW_HTTP_ACCESS_LOG`, `DW_HTTP_BODY_READ_TIMEOUT_SECONDS`, `DW_TRANSITION_RUN_SNAPSHOT`, ainsi que les seuils d’avertissement et de fan-out de l’historique. La [référence des variables d’environnement du Server](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#environment-variable-reference) donne chaque paramètre que le natif lit, refuse ou ignore.
- `DW_VIEWER_TOKEN` : un jeton `viewer` en lecture seule. Il doit différer de tous
  les autres jetons.
- `DW_WATERLINE_ENABLED` (par défaut `false`), `DW_WATERLINE_PATH` (par défaut
  `/waterline`), `DW_WATERLINE_COOKIE_SECURE` (par défaut `true`),
  `DW_WATERLINE_SESSION_TTL_SECONDS` (par défaut `28800`),
  `DW_WATERLINE_SESSION_IDLE_SECONDS` (par défaut `1800`),
  `DW_WATERLINE_ENV_NAME` et `DW_WATERLINE_ENV_COLOR` (anciens noms
  `WATERLINE_ENV_NAME` et `WATERLINE_ENV_COLOR`) : l’[interface Waterline
  intégrée](/docs/monitoring#built-in-waterline), à partir de 3.52.1.
- `DW_ACTIVITY_FAILURE_CAUSES_ENABLED` (par défaut `false`, depuis 3.54.0) : `true` ou `1` admet une chaîne de causes dans les rapports d’échec d’activités distantes et annonce la capacité `activity_failure_cause_chain`. Toute valeur autre que `true`, `false`, `1` ou `0` empêche le démarrage. Le désactiver conserve les chaînes enregistrées et leur restriction aux lecteurs. L’ordre de déploiement est décrit dans [Chaînes de causes des échecs d’activité](/docs/failures-and-recovery#activity-failure-cause-chains).
- Les commutateurs Avro JSON, chacun à `false` par défaut :
  `DW_AVRO_JSON_ACTIVITY_ARGUMENTS_ENABLED` (depuis 3.43.0),
  `DW_AVRO_JSON_SIGNAL_INPUT_ENABLED` (depuis 3.53.0),
  `DW_AVRO_JSON_SELECTED_RUN_SIGNAL_INPUT_ENABLED` et
  `DW_AVRO_JSON_SIGNAL_WITH_START_INPUT_ENABLED` (depuis 3.54.0), et depuis 3.55.0
  `DW_AVRO_JSON_ACTIVITY_WORKER_INPUT_ENABLED`,
  `DW_AVRO_JSON_WORKFLOW_WORKER_INPUT_ENABLED`,
  `DW_AVRO_JSON_WORKFLOW_TASK_RESPONSES_ENABLED`,
  `DW_AVRO_JSON_STRICT_ACTIVITY_WORKERS_ENABLED` et
  `DW_AVRO_JSON_STRICT_WORKFLOW_WORKERS_ENABLED`, et depuis la 3.56.0
  `DW_AVRO_JSON_UPDATE_INPUT_ENABLED` et
  `DW_AVRO_JSON_MESSAGE_STREAM_INPUT_ENABLED`. Chacun accepte `true`,
  `false`, `1` ou `0`. Toute autre valeur, ou un commutateur activé sans les
  commutateurs dont il dépend, empêche le démarrage.
  [Workers Avro JSON et workers stricts JSON uniquement](/docs/polyglot/avro-json-workers/)
  indique le rôle de chacun et l’ordre de déploiement.

## Prise en compte des modifications {#how-changes-take-effect}

Pendant une mise à jour progressive, chaque nœud applique les limites qu’il a chargées. Les compteurs d’admission partagés n’uniformisent pas des configurations différentes. Un réplica API peut donc accepter une requête qu’un autre refuse. Pour appliquer une nouvelle limite de façon cohérente :

1. Suspendez les nouvelles requêtes des appelants et retirez les réplicas API concernés de l’ingress. Laissez les requêtes en cours se terminer. Arrêtez proprement les rôles de file et de planificateur concernés dans leurs budgets d’arrêt.
2. Appliquez la même configuration à chaque rôle concerné, puis redémarrez-les ou remplacez-les. Laissez le point d’entrée de chaque conteneur reconstruire son cache de configuration.
3. Recherchez les erreurs de configuration dans les journaux de démarrage, vérifiez la disponibilité et testez la limite modifiée avant de rétablir l’ingress et les requêtes des appelants. Consultez le [guide de déploiement et de disponibilité](/docs/deployment#readiness-contract).

Les paramètres opérateur stockés dans la base ont un autre cycle de vie. Les mutations réussies ci-dessous sont disponibles pour les opérations suivantes sans redémarrer Server :

| Paramètre | Modification sans redémarrage | Portée et limites |
| --- | --- | --- |
| Description et conservation du namespace | [`PUT /api/namespaces/{namespace}`](/docs/polyglot/server-api-reference#namespace-and-storage), ou [`dw namespace:update`](/docs/polyglot/cli-reference#namespace-and-search-attribute-commands) | La politique régit les passages de conservation suivants. Sa modification ne restaure pas les données déjà supprimées. Voir [Conservation Server](/docs/polyglot/server#retention). |
| Politique de stockage externe des payloads du namespace | [`PUT /api/namespaces/{namespace}/external-storage`](/docs/features/external-payload-storage#configuring-a-namespace) | Modifie la politique stockée du namespace. Les identifiants du fournisseur, les disques de système de fichiers configurés et les autres paramètres de processus nécessitent toujours le redémarrage décrit ci-dessus. Préservez l’accès aux objets référencés par les runs existants. |
| Définitions d’attributs de recherche du namespace | [`POST` / `DELETE /api/search-attributes`](/docs/polyglot/server-api-reference#schedules-and-search-attributes) | Met à jour l’enregistrement des requêtes suivantes. Ne réécrit pas l’historique et ne remplace pas les plafonds de taille ou de nombre définis par l’environnement. |

Les valeurs par défaut et plafonds `DW_*` de cette référence restent des paramètres de processus, sauf lorsqu’une opération documentée du plan de contrôle modifie explicitement l’état stocké. Server ne surveille pas les fichiers de configuration pour détecter leurs modifications.

## Vérification du contrat {#how-the-contract-is-enforced}

Le dépôt Server conserve le contrat canonique dans `config/dw-contract.php`. Le natif 3.x exécute l’audit équivalent au démarrage, comme décrit dans [Server natif 3.x](#native-server-3x). Sous PHP 2.x, au démarrage du conteneur, `php artisan env:audit` signale les variables `DW_*` inconnues et les anciens noms. Définissez `DW_ENV_AUDIT_STRICT=1` pour que le point d’entrée échoue au lieu de démarrer avec des avertissements.

```bash
DW_ENV_AUDIT_STRICT=1
DW_AUTH_DRIVER=token
DW_AUTH_TOKEN="${DW_AUTH_TOKEN}"
DW_ADMIN_TOKEN="${DW_ADMIN_TOKEN}"
DW_OPERATOR_TOKEN="${DW_OPERATOR_TOKEN}"
DW_WORKER_TOKEN="${DW_WORKER_TOKEN}"
```

Les anciens noms servent uniquement de repli. Préférez le nom `DW_*` dans chaque nouveau déploiement. Un avertissement concernant un ancien nom indique une migration inachevée, même si Server utilise encore sa valeur.

## Identité et mode de Server {#server-identity-and-mode}

| Variable | Valeur par défaut | Rôle | Ancien alias |
| --- | --- | --- | --- |
| `DW_SERVER_ID` | `gethostname()` | Identifiant unique de l’instance Server, utilisé pour la propriété des baux et l’enregistrement des workers. | `WORKFLOW_SERVER_ID` |
| `DW_SERVER_KEY` | générée au démarrage du conteneur | Clé interne facultative du runtime Server. Les images Docker en génèrent une si elle n’est pas définie. | - |

## Authentification {#authentication}

| Variable | Valeur par défaut | Rôle | Ancien alias |
| --- | --- | --- | --- |
| `DW_AUTH_DRIVER` | `token` | Pilote d’authentification PHP 2.x : `none`, `token` ou `signature`. Le natif 3.x n’accepte que `token`. | `WORKFLOW_SERVER_AUTH_DRIVER` |
| `DW_AUTH_TOKEN` | non définie | PHP 2.x : jeton bearer partagé lorsqu’aucun jeton limité à un rôle n’est configuré. Natif 3.x : obligatoire, et accepté pour tous les rôles. | `WORKFLOW_SERVER_AUTH_TOKEN` |
| `DW_WORKER_TOKEN` | non définie | Jeton bearer pour l’enregistrement, le polling, les heartbeats et les réponses de fin des workers. | `WORKFLOW_SERVER_WORKER_TOKEN` |
| `DW_OPERATOR_TOKEN` | non définie | Jeton bearer pour les lectures et les actions opérateur du plan de contrôle. | `WORKFLOW_SERVER_OPERATOR_TOKEN` |
| `DW_ADMIN_TOKEN` | non définie | Jeton bearer pour les mutations administratives : espaces de noms, conservation et autres paramètres. | `WORKFLOW_SERVER_ADMIN_TOKEN` |

En production, utilisez des identifiants limités à leur rôle. Sous PHP 2.x, `DW_AUTH_DRIVER=none` est réservé aux vérifications locales : tous les points d’accès deviennent accessibles sans jeton bearer ni signature. Les images de release natives le refusent.

## Polling et admission des workers {#worker-polling-and-admission}

Ces valeurs règlent les délais du long polling, la coordination des réveils, les plafonds d’admission côté serveur et les budgets bornés de distribution des tâches.

| Variable | Valeur par défaut | Rôle | Ancien alias |
| --- | --- | --- | --- |
| `DW_WORKER_POLL_TIMEOUT` | `30` | Attente par défaut si le poll omet `timeout_seconds`. Le délai envoyé par le SDK prévaut ; ce n’est pas son maximum. Voir les [budgets de bout en bout](../deployment.md#worker-long-poll-timeout-budgets). | `WORKFLOW_SERVER_WORKER_POLL_TIMEOUT` |
| `DW_WORKER_LONG_POLL_MAX_CONCURRENT` | non définie ; calculée pour `PHP_CLI_SERVER_WORKERS` | Plafond facultatif des attentes long poll de tâches de workflow/activité sur ce nœud Server. Les polls de requêtes de lecture ont un budget distinct. Le Server natif 3.x l’applique comme plafond à l’échelle du nœud, sans valeur par défaut dérivée ; voir [Server natif 3.x](#native-server-3x). | `WORKFLOW_SERVER_WORKER_LONG_POLL_MAX_CONCURRENT` |
| `DW_WORKER_LONG_POLL_RESERVED_HTTP_WORKERS` | `2` | Workers PHP CLI réservés à la santé et au plan de contrôle pour calculer le plafond des attentes long poll de workflow/activité. Le Server natif 3.x réserve à la place des connexions à la base de données du pool de requêtes, aucune par défaut ; voir [Server natif 3.x](#native-server-3x). | `WORKFLOW_SERVER_WORKER_LONG_POLL_RESERVED_HTTP_WORKERS` |
| `DW_EXPIRED_WORKFLOW_TASK_RECOVERY_SCAN_LIMIT` | `5` | Nombre maximal de tâches de workflow expirées récupérées par passage. | `WORKFLOW_SERVER_EXPIRED_WORKFLOW_TASK_RECOVERY_SCAN_LIMIT` |

L’exécution sticky n’a pas de variables d’environnement propres à l’image Server. Consultez la [matrice de prise en charge du mode service](/docs/polyglot/portable-worker-affinity/) pour l’exécution sticky dans chaque SDK.

## Protocole des workers et transport des requêtes de lecture {#worker-protocol-and-query-transport}

| Variable | Valeur par défaut | Rôle | Ancien alias |
| --- | --- | --- | --- |
| `DW_HISTORY_PAGE_SIZE_DEFAULT` | `WorkerProtocolVersion::DEFAULT_HISTORY_PAGE_SIZE` | Taille de page par défaut pour la lecture d’historique par les workers. | `WORKFLOW_SERVER_HISTORY_PAGE_SIZE_DEFAULT` |
| `DW_HISTORY_PAGE_SIZE_MAX` | `WorkerProtocolVersion::MAX_HISTORY_PAGE_SIZE` | Taille de page maximale acceptée pour la lecture d’historique par les workers. | `WORKFLOW_SERVER_HISTORY_PAGE_SIZE_MAX` |
| `DW_UPDATE_VALIDATION_TIMEOUT` | `10` | Secondes pendant lesquelles le plan de contrôle attend le résultat d’un validateur synchrone avant d’accepter une mise à jour. | `WORKFLOW_SERVER_UPDATE_VALIDATION_TIMEOUT` |
| `DW_UPDATE_VALIDATION_LEASE_TIMEOUT` | `5` | Durée en secondes du bail d’une tâche de validation de mise à jour avant qu’un autre worker capable de validation puisse réessayer. | `WORKFLOW_SERVER_UPDATE_VALIDATION_LEASE_TIMEOUT` |
| `DW_QUERY_TASK_TIMEOUT` | `DW_WORKER_POLL_TIMEOUT` | Secondes pendant lesquelles le plan de contrôle attend la réponse du worker à une requête de lecture. | `WORKFLOW_SERVER_QUERY_TASK_TIMEOUT` |
| `DW_QUERY_TASK_LEASE_TIMEOUT` | `DW_WORKFLOW_TASK_TIMEOUT` | Durée du bail des tâches éphémères de requête de lecture confiées aux workers. | `WORKFLOW_SERVER_QUERY_TASK_LEASE_TIMEOUT` |
| `DW_QUERY_TASK_TTL_SECONDS` | `180` | Durée de conservation des lignes de résultat des tâches de requête de lecture avant leur nettoyage. | `WORKFLOW_SERVER_QUERY_TASK_TTL_SECONDS` |
| `DW_QUERY_TASK_POLL_TIMEOUT` | `5` | Attente maximale en secondes d’un poll worker inactif de requête de lecture avant de revérifier la pression des tâches de workflow et la disponibilité du plan de contrôle. | `WORKFLOW_SERVER_QUERY_TASK_POLL_TIMEOUT` |
| `DW_QUERY_TASK_POLL_MAX_CONCURRENT` | non définie ; calculée pour `PHP_CLI_SERVER_WORKERS` | Plafond facultatif des attentes long poll inactives de requête de lecture sur ce nœud. Les tâches en attente peuvent toujours être attribuées immédiatement avant cette attente. Le Server natif 3.x l’applique comme plafond à l’échelle du nœud, sans valeur par défaut dérivée ; voir [Server natif 3.x](#native-server-3x). | `WORKFLOW_SERVER_QUERY_TASK_POLL_MAX_CONCURRENT` |
| `DW_WORKFLOW_TASK_TIMEOUT` | `60` | Durée par défaut, en secondes, du bail d’une tâche de workflow. | `WORKFLOW_TASK_TIMEOUT` |
| `DW_ACTIVITY_TASK_TIMEOUT` | `300` | Durée par défaut, en secondes, du bail d’une tâche d’activité. | `ACTIVITY_TASK_TIMEOUT` |
| `DW_WORKER_STALE_AFTER_SECONDS` | `max(DW_WORKER_HEARTBEAT_INTERVAL_SECONDS * 3, 30)` | Secondes après le dernier heartbeat avant que l’enregistrement du worker soit considéré comme périmé. | `WORKFLOW_SERVER_WORKER_STALE_AFTER_SECONDS` |
| `DW_WORKER_HEARTBEAT_INTERVAL_SECONDS` | `10` | Cadence en secondes annoncée aux SDK dans les accusés de réception d’enregistrement et de heartbeat. | `WORKFLOW_SERVER_WORKER_HEARTBEAT_INTERVAL_SECONDS` |

## Limites, conservation et métriques {#limits-retention-and-metrics}

Ces paramètres limitent les requêtes et la croissance de l’état. Si une application les approche régulièrement, préférez des payloads plus petits, le stockage externe des payloads ou continue-as-new à une augmentation systématique des limites.

| Variable | Valeur par défaut | Rôle | Ancien alias |
| --- | --- | --- | --- |
| `DW_HISTORY_RETENTION_DAYS` | `30` | Nombre de jours de conservation par défaut de l’historique d’un run fermé, sauf surcharge du namespace. | `WORKFLOW_HISTORY_RETENTION_DAYS` |
| `DW_MAX_PAYLOAD_BYTES` | `2097152` | Nombre maximal d’octets sérialisés d’un payload. | `WORKFLOW_MAX_PAYLOAD_BYTES` |
| `DW_EXTERNAL_PAYLOAD_MAX_BYTES` | `67108864` | Taille encodée maximale, en octets (64 MiB), acceptée par le transport authentifié de dépôt et de récupération des payloads externes. | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_MAX_BYTES` |
| `DW_EXTERNAL_PAYLOAD_REQUEST_TIMEOUT` | `30` | Budget de délai des requêtes client de dépôt et de récupération annoncé par Server, en secondes. | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_REQUEST_TIMEOUT` |
| `DW_EXTERNAL_PAYLOAD_UPLOAD_EXPIRY` | `3600` | Secondes pendant lesquelles un payload externe déposé peut rester non réclamé avant l’expiration de sa référence opaque. | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_UPLOAD_EXPIRY` |
| `DW_MAX_MEMO_BYTES` | `262144` | Nombre maximal d’octets sérialisés d’un memo de workflow. | `WORKFLOW_MAX_MEMO_BYTES` |
| `DW_MAX_SEARCH_ATTRIBUTES` | `100` | Nombre maximal d’attributs de recherche d’un workflow. | `WORKFLOW_MAX_SEARCH_ATTRIBUTES` |
| `DW_MAX_SEARCH_ATTRIBUTE_KEY_LENGTH` | `128` | Longueur maximale en octets d’une clé d’attribut de recherche. | `WORKFLOW_MAX_SEARCH_ATTRIBUTE_KEY_LENGTH` |
| `DW_MAX_SEARCH_ATTRIBUTE_VALUE_BYTES` | `2048` | Taille maximale en octets d’une valeur chaîne d’attribut de recherche. | `WORKFLOW_MAX_SEARCH_ATTRIBUTE_VALUE_BYTES` |
| `DW_MAX_PENDING_ACTIVITIES` | `2000` | Nombre maximal d’activités en attente par run avant le refus d’un lot de commandes. | `WORKFLOW_MAX_PENDING_ACTIVITIES` |
| `DW_MAX_PENDING_CHILDREN` | `2000` | Nombre maximal de workflows enfants en attente par run avant le refus d’un lot de commandes. | `WORKFLOW_MAX_PENDING_CHILDREN` |
| `DW_COMPRESSION_ENABLED` | `true` | Active la compression des réponses JSON au-dessus du seuil minimal. | `WORKFLOW_SERVER_COMPRESSION_ENABLED` |

## Limites à l’entrée des requêtes Server {#server-request-boundary-limits}

Avec le serveur autonome, un ensemble distinct de limites s’applique à l’entrée des requêtes HTTP, avant qu’une tâche de workflow, un signal, une mise à jour ou une requête de lecture atteigne le plan de contrôle. Ces contrôles renvoient immédiatement `422 validation_failed`, ou `413 payload_too_large` pour la taille du corps entier. Le client connaît ainsi le motif du refus sans qu’aucune ligne soit écrite en base.

| Limite | Valeur par défaut | Clé de configuration | Ce qu’elle plafonne |
|---|---|---|---|
| Taille du corps | 2 MiB | `server.limits.max_payload_bytes` | Nombre total d’octets du corps HTTP, sauf pour un achèvement de tâche de workflow sur Server natif 3.6.0 ou ultérieur (ligne suivante) |
| Taille d’un achèvement de tâche de workflow | 32 MiB (16 × taille du corps) | dérivée de `server.limits.max_payload_bytes` | Server natif 3.6.0 ou ultérieur : une requête qui achève une tâche de workflow avec des commandes. Les arguments de chaque commande respectent toujours la limite par payload |
| Taille du mémo | 256 KiB | `server.limits.max_memo_bytes` | Mémo sérialisé sur `POST /workflows` et `POST /schedules` |
| Nombre d’attributs de recherche | 100 | `server.limits.max_search_attributes` | Attributs personnalisés enregistrés par espace de noms |
| Longueur de clé d’attribut de recherche | 128 octets | `server.limits.max_search_attribute_key_length` | Longueur d’une clé d’attribut au démarrage |
| Taille de valeur d’attribut de recherche | 2 KiB | `server.limits.max_search_attribute_value_bytes` | Chaque valeur chaîne et chaque élément d’un tableau au démarrage |
| Nom de signal / mise à jour / requête de lecture | 256 octets | `server.limits.max_operation_name_length` | Segment d’URL des noms de signal, mise à jour ou requête de lecture |
| Longueur de `workflow_id` | 128 caractères | validateur du contrôleur | Identifiant du workflow sur `POST /workflows` |
| `workflow_type` / `task_queue` / `business_key` | 255 caractères | validateur du contrôleur | Champs chaîne sur `POST /workflows` |
| `request_id` | 255 caractères | validateur du contrôleur | Jeton de déduplication des signaux/mises à jour/annulations/arrêts forcés |
| `reason` | 1 000 caractères | validateur du contrôleur | Motif des annulations/arrêts forcés/archivages |

Utilisez les paramètres `DW_*` documentés pour les limites configurables de
PHP Server 2.x. Les bornes de validation du contrôleur sont fixes. Native
Server 3.x prend en charge les paramètres de ses [notes d'implémentation](#native-server-3x).
Sur native 3.8.0, `DW_MAX_PAYLOAD_BYTES=0` fixe un plafond de zéro octet pour
les requêtes ordinaires et les complétions de tâches de workflow, refusant les
corps non vides. Le plafond des noms d'opérations est fixé à 256 octets.

Le runtime natif 3.9.2 applique la limite existante de 255 points de code Unicode aux clés de commandes signal et update durant toute l’admission. Un `request_id` multioctet de 255 caractères est accepté ; 256 caractères sont refusés sans admission. Cela corrige le [refus en octets UTF-8 de 3.9.1](https://github.com/durable-workflow/server/issues/934#issuecomment-6853943056). Utilisez le `request_id` du corps comme clé de nouvelle tentative ; l’en-tête HTTP `X-Request-Id` n’est pas une clé de commande.

Les nouveaux reçus de signaux avec clé et d’updates acceptées en 3.9.2 renvoient le `request_id` littéral avec `retained:false` et `intent_verified:true`. Les reçus conservés renvoient cette clé avec `retained:true` et gardent les identités d’origine de commande, run et update. La preuve moderne d’intention indique `intent_verified:true` ; une relecture héritée compatible antérieure aux intentions indique `intent_verified:false`. Les reçus sans clé et ceux du pont restent inchangés. Consultez la [correction publiée](https://github.com/durable-workflow/server/releases/tag/3.9.2#command-keys-and-receipts) et les [clés de commande des signaux et des mises à jour](./server-api-reference.md#command-keys) pour les refus pour conflit et ambiguïté ainsi que les versions des clients qui les prennent en charge.

Les valeurs actuellement configurées sont publiées sous `limits` dans la réponse de `GET /api/cluster/info`, pour permettre leur découverte par les clients :

```json
{
  "limits": {
    "max_payload_bytes": 2097152,
    "max_memo_bytes": 262144,
    "max_search_attributes": 100,
    "max_search_attribute_key_length": 128,
    "max_search_attribute_value_bytes": 2048,
    "max_operation_name_length": 256,
    "max_pending_activities": 2000,
    "max_pending_children": 2000
  }
}
```

Les erreurs de validation utilisent l’enveloppe d’erreur standard du plan de contrôle avec `reason: "validation_failed"` et une table `validation_errors` indexée par champ en cause (`signal_name`, `update_name`, `query_name`, `search_attributes`, `memo`, etc.). Les refus de taille utilisent `reason: "payload_too_large"` et le code `413`.

### Noms et identifiants des commandes des workers natifs {#native-worker-command-name-limits}

Le tableau indique les limites de stockage en caractères. Les contrôles
d’octets du runtime décrits ci-dessous s’appliquent aussi. La ligne de l’ID du
workflow concerne la limite distincte de l’API de démarrage ; les champs des
appels enfants ont des limites plus strictes que les autres commandes.

| Champ | Maximum de caractères | Portée |
|---|---|---|
| `workflow_id` | 128 | `POST /api/workflows` |
| `activity_type` | 191 | Commandes d’activités |
| `signal_name` | 191 | `open_signal_wait` |
| `condition_key` / `condition_definition_fingerprint` | 191 | `open_condition_wait` |
| `connection` | 255 | Commandes des workers |
| `queue` | 255 | Commandes des workers sauf `start_child_workflow` |
| `workflow_type` | 255 | `continue_as_new` |
| `workflow_type` / `queue` | 191 | `start_child_workflow` |

Les runtimes natifs 3.8.0 et 3.9.1 conservent aussi des contrôles d’octets UTF-8. `activity_type`, `open_signal_wait.signal_name`, une
`schedule_activity.queue` explicite et `continue_as_new.workflow_type` / `queue`
ont un plafond d’analyse de 255 octets (`422 invalid_request`). Les champs
`workflow_type` et `queue` d’un enfant ont un contrôle supplémentaire de
191 octets pouvant renvoyer `422 unsupported_child_options`. Par exemple, un
type d’activité contenant 128 copies de `é` occupe 256 octets et est refusé
malgré ses 128 caractères. Les nouveaux contrôles de caractères ne suppriment pas ces contrôles d’octets.

Le Server natif 3.9.1 inclut la [correction publiée](https://github.com/durable-workflow/server/releases/tag/3.9.1#other-changes) : des refus `422 validation_failed` propres aux champs, comme `commands.0.activity_type`, avant les écritures. Le runtime natif 3.8.0 ne validait pas systématiquement ces limites de caractères ; SQLite pouvait stocker silencieusement des noms trop longs, tandis que d’autres backends renvoyaient des erreurs de base de données. Avant la mise à niveau, vérifiez les types d’activité et les attentes de signal dont les noms dépassent 191 caractères : les nouvelles commandes avec ces noms sont désormais refusées. L’examen des autres identifiants reste suivi dans [Server #607](https://github.com/durable-workflow/server/issues/607). Le plafond HTTP de 256 octets pour les noms d’opérations ci-dessus est distinct.

### Taille d’un achèvement de tâche de workflow {#workflow-task-completion-size}

Sur Server natif 3.6.0 et ultérieur, une requête qui achève une tâche de workflow avec des commandes (`POST /api/worker/workflow-tasks/{id}/complete` et `POST /api/worker/activity-tasks/{id}/continuation/complete`) peut atteindre 16 fois `max_payload_bytes` : 32 MiB avec la valeur par défaut de 2 MiB. Elle suit `DW_MAX_PAYLOAD_BYTES` et n’a pas de réglage propre. Les arguments de chaque commande respectent toujours la limite par payload à l’intérieur de l’achèvement. Server PHP 2.x et les versions natives antérieures limitent un achèvement à une limite de payload, comme toute autre requête.

Le runtime natif 3.9.1 publie le budget réel dans `limits.max_workflow_task_completion_bytes` via cluster info. Il mesure le corps JSON encodé complet, avec les enveloppes, métadonnées et commandes, pour les deux routes de finalisation. Utilisez cette valeur au lieu de déduire un multiplicateur de la version ou d’additionner les arguments décodés. Les limites par valeur et des routes ordinaires restent inchangées. Ce champ n’accorde aucune autorisation supplémentaire de téléversement de payloads externes ou de placement de références.

Le planificateur de finalisations de Rust SDK 4.16 respecte un plafond positif publié même inférieur à la limite ordinaire. L’absence du champ conserve le repli conservateur ; une valeur explicite mal formée, nulle, zéro, négative ou non entière refuse la planification avant le téléversement. Les routes ordinaires ignorent ce champ de finalisation inutilisé.

Un achèvement plus grand est refusé avec `413 payload_too_large` et `limit_kind: workflow_task_completion_bytes` avant tout enregistrement. Rejouer la tâche produit les mêmes commandes : renvoyer l’achèvement obtient donc le même refus. Lorsque PHP SDK 3.17.0 ou ultérieur reçoit ce refus typé, il ne renvoie pas cet achèvement : le worker fait échouer l’exécution une seule fois avec une commande `fail_workflow` dont le message commence par `Structural limit exceeded: workflow_task_completion_bytes:` et indique les deux tailles, et le Server enregistre l’échec avec `failure_category = structural_limit`.

Python SDK 2.17 et Rust SDK 4.15 gèrent le refus typé. Sur Server 3.8.0, un contrôle Python publié rencontrait `httpx.ReadError` avant HTTP 413 et laissait le workflow en attente. Le runtime natif 3.9.1 corrige cette réponse par une lecture puis un abandon bornés du reste de la requête : au plus 64 MiB pendant deux secondes avant de renvoyer le refus original et fermer la connexion. Au-delà de l’une de ces bornes, des erreurs de transport restent possibles.

Le SDK Python 2.17.1 publié avec le Server natif 3.9.1 qualifié (linux/amd64, SQLite) réussit désormais les [contrôles sur le Worker réellement installé](https://github.com/durable-workflow/.github/issues/228#issuecomment-6853834512) : fan-out de 300 × 10 KB dans la limite, un seul 413 typé et un seul échec structurel sans activité partielle pour une finalisation trop grande, puis une tâche réussie sur le même Worker. Cela qualifie ce couple exact Python/Server.

Les [contrôles du PHP SDK 3.18.1 publié / Server natif 3.9.1](https://github.com/durable-workflow/.github/issues/228#issuecomment-6855610551) (PHP 8.3.36, linux/amd64, SQLite) réussissent aussi 300 × 10 KB sans stockage externe, un seul 413 typé et un échec structurel sans activité partielle pour une finalisation de 60 × 450 KB, puis un nouveau travail sur le même Worker. Cela qualifie ce couple exact PHP/Server ; Rust 4.16 est qualifié ci-dessous. La clôture interproduits du #228 partagé et l’acceptation des clés du #216 partagé restent distinctes.

Pour garder un achèvement sous la limite :

- Découpez un fan-out important en lots plus petits répartis sur plusieurs tâches de workflow.
- Déplacez du travail dans des workflows enfants, ou utilisez continue-as-new.
- N’utilisez le stockage externe que pour les emplacements de payloads pris en charge. Les arguments des commandes de continuation d’activité restent inline ; une autorisation de téléversement d’activité/résultat ne permet pas d’y placer des références.

#### Planification des commandes Rust {#rust-completion-planning}

Rust SDK 4.16 utilise le budget de finalisation positif et explicite annoncé par le producteur. Les [contrôles publiés 4.16/native 3.9.1](https://github.com/durable-workflow/sdk-rust/pull/258#issuecomment-6854288671) (linux/amd64, SQLite) réussissent un fan-out inline de 300 × 10 KB sans stockage externe, un lot trop grand de 60 × 450 KB échouant structurellement sans activité partielle, puis une tâche réussie sur le même Worker. Sans le champ explicite, les anciens producteurs gardent le plafond ordinaire conservateur. Le budget supérieur n’accorde aucun droit supplémentaire de téléversement ou placement de références ; les arguments des commandes de continuation d’activité restent inline. Ces contrôles ne qualifient ni les reprises avec clé du #216 partagé ni le nettoyage natif après timeout.

## Initialisation Docker {#startup-audit}

| Variable | Valeur par défaut | Rôle | Ancien alias |
| --- | --- | --- | --- |
| `DW_ENV_AUDIT_STRICT` | `0` | Fait échouer le démarrage du conteneur si `env:audit` détecte des variables `DW_*` inconnues ou anciennes. | - |

## Paramètres du package Workflow {#workflow-engine-settings}

| Variable | Valeur par défaut | Rôle | Ancien alias |
| --- | --- | --- | --- |
| `DW_V2_CONTINUE_AS_NEW_EVENT_THRESHOLD` | `10000` | Nombre d’événements d’historique auquel le package recommande continue-as-new à l’auteur du workflow. | `WORKFLOW_V2_CONTINUE_AS_NEW_EVENT_THRESHOLD` |
| `DW_V2_CONTINUE_AS_NEW_SIZE_BYTES_THRESHOLD` | `5242880` | Taille en octets de l’historique sérialisé à laquelle le package recommande continue-as-new. | `WORKFLOW_V2_CONTINUE_AS_NEW_SIZE_BYTES_THRESHOLD` |
| `DW_V2_HISTORY_EXPORT_SIGNING_KEY` | non définie | Clé HMAC facultative pour authentifier les archives exportées de l’historique. | `WORKFLOW_V2_HISTORY_EXPORT_SIGNING_KEY` |
| `DW_V2_HISTORY_EXPORT_SIGNING_KEY_ID` | non définie | Identifiant de clé enregistré avec les exports d’historique signés. | `WORKFLOW_V2_HISTORY_EXPORT_SIGNING_KEY_ID` |
| `DW_V2_UPDATE_WAIT_COMPLETION_TIMEOUT_SECONDS` | `10` | Secondes d’attente d’une mise à jour jusqu’à un état terminal. | `WORKFLOW_V2_UPDATE_WAIT_COMPLETION_TIMEOUT_SECONDS` |
| `DW_V2_LIMIT_PENDING_ACTIVITIES` | `2000` | Plafond des activités en attente au niveau du package. | `WORKFLOW_V2_LIMIT_PENDING_ACTIVITIES` |
| `DW_V2_LIMIT_PENDING_CHILDREN` | `1000` | Plafond des workflows enfants en attente au niveau du package. | `WORKFLOW_V2_LIMIT_PENDING_CHILDREN` |
| `DW_V2_LIMIT_PENDING_TIMERS` | `2000` | Plafond des temporisateurs en attente au niveau du package. | `WORKFLOW_V2_LIMIT_PENDING_TIMERS` |
| `DW_V2_LIMIT_PENDING_SIGNALS` | `5000` | Plafond des signaux en attente au niveau du package. | `WORKFLOW_V2_LIMIT_PENDING_SIGNALS` |
| `DW_V2_LIMIT_PENDING_UPDATES` | `500` | Plafond des mises à jour en attente au niveau du package. | `WORKFLOW_V2_LIMIT_PENDING_UPDATES` |
| `DW_V2_LIMIT_PAYLOAD_SIZE_BYTES` | `2097152` | Plafond en octets d’un payload au niveau du package. | `WORKFLOW_V2_LIMIT_PAYLOAD_SIZE_BYTES` |
| `DW_V2_LIMIT_MEMO_SIZE_BYTES` | `262144` | Plafond en octets d’un memo de workflow au niveau du package. | `WORKFLOW_V2_LIMIT_MEMO_SIZE_BYTES` |
| `DW_V2_LIMIT_HISTORY_TRANSACTION_SIZE` | `5000` | Plafond du nombre d’événements d’une transaction d’historique au niveau du package. | `WORKFLOW_V2_LIMIT_HISTORY_TRANSACTION_SIZE` |
| `DW_V2_MATCHING_ROLE_QUEUE_WAKE` | `true` | Détermine si les workers de file déclenchent le réveil du rôle d’attribution à chaque événement Looping. Définissez `false` pour exclure les nœuds d’exécution de ce réveil général lorsqu’un démon dédié `php artisan workflow:v2:repair-pass --loop` gère le balayage. | `WORKFLOW_V2_MATCHING_ROLE_QUEUE_WAKE` |
| `DW_V2_TASK_REPAIR_LOOP_THROTTLE_SECONDS` | `5` | Délai minimal en secondes entre les passages de réparation de tâches par file. | `WORKFLOW_V2_TASK_REPAIR_LOOP_THROTTLE_SECONDS` |

## Quotas de payload externe et paramètres S3 {#external-payload-quotas-and-s3}

| Variable | Valeur par défaut | Rôle | Ancien alias |
| --- | --- | --- | --- |
| `DW_EXTERNAL_PAYLOAD_COMPLETION_MAX_BYTES` | `unset` | Octets distincts des upload slots immuables d’un completion sous lease ; si absent, utilise `DW_EXTERNAL_PAYLOAD_MAX_BYTES`. | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_COMPLETION_MAX_BYTES` |
| `DW_EXTERNAL_PAYLOAD_MAX_BYTES_PER_NAMESPACE` | `unset` | Octets cumulés des payloads externes par namespace. Compte les objets prêts et en cours ; aucune limite si absent. | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_MAX_BYTES_PER_NAMESPACE` |
| `DW_EXTERNAL_PAYLOAD_MAX_OBJECTS_PER_NAMESPACE` | `unset` | Nombre d’objets de payload externe par namespace. Compte les objets prêts et en cours ; aucune limite si absent. | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_MAX_OBJECTS_PER_NAMESPACE` |
| `DW_EXTERNAL_PAYLOAD_HARD_MAX_BYTES_PER_NAMESPACE` | `unset` | Plafond impératif des octets cumulés de payload externe par namespace, exceptions comprises. | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_HARD_MAX_BYTES_PER_NAMESPACE` |
| `DW_EXTERNAL_PAYLOAD_HARD_MAX_OBJECTS_PER_NAMESPACE` | `unset` | Plafond impératif des objets de payload externe par namespace, exceptions comprises. | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_HARD_MAX_OBJECTS_PER_NAMESPACE` |
| `DW_EXTERNAL_PAYLOAD_NAMESPACE_OVERRIDES` | `{}` | Objet JSON par namespace avec exceptions de quotas `max_bytes` et `max_objects`. | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_NAMESPACE_OVERRIDES` |

## Coordination, stockage et runtime {#coordination-storage-and-runtime-controls}

| Variable | Valeur par défaut | Rôle | Ancien alias |
| --- | --- | --- | --- |
| `DW_OBSERVABILITY_CONTEXT_ENABLED` | `false` | Activer la persistance et la transmission bornées du trace context et la découverte lorsque leur API et leur schéma optionnels sont installés. | - |
| `DW_STORAGE_ADMISSION_FILE` | `unset` | Fichier local facultatif d’observation de pression du stockage, en lecture seule ; les observations invalides ou anciennes bloquent les écritures. | - |
| `DW_STORAGE_ADMISSION_SOURCE` | `unset` | Identité attendue de la ressource de stockage dans l’observation d’admission. | - |
| `DW_STORAGE_ADMISSION_MAX_AGE_SECONDS` | `15` | Âge maximal de l’observation de stockage en secondes, de 1 à 300. | - |
| `DW_RUNTIME_CREDENTIALS_ENABLED` | `false` | Activer des identifiants bearer de runtime durables, liés au namespace et stockés en base, via l’API admin. | `WORKFLOW_SERVER_RUNTIME_CREDENTIALS_ENABLED` |

## Variables de l’infrastructure d’exécution {#runtime-infrastructure-variables}

| Groupe | Variables | Utilisation |
| --- | --- | --- |
| Base de données | `DB_CONNECTION`, `DB_HOST`, `DB_PORT`, `DB_DATABASE`, `DB_USERNAME`, `DB_PASSWORD`, `DB_SOCKET`, `DB_URL`, `DB_SSLMODE` (`DB_SSL_MODE`), `DB_SSLROOTCERT` (`DB_SSL_ROOT_CERT`), `MYSQL_ATTR_SSL_CA`, jeu de caractères, collation et clés étrangères | Stockage SQL des tables de workflows, namespaces, workers et projections. Voir [TLS de la base de données](#database-tls). |

## TLS de la base de données {#database-tls}

Le natif 3.x interprète ces réglages comme PHP 2.x : mêmes entrées, alias,
noms de modes et refus. Il n’a qu’un processus Server à configurer, plus toute
commande `schema-upgrade` ou de reprise exécutée sur la même base. Sous PHP
2.x, appliquez les mêmes réglages TLS au serveur API, au worker de file, au job
d'initialisation/migration et à l'ordonnanceur. PostgreSQL utilise `prefer` par
défaut ; MySQL/MariaDB conservent leurs réglages de connexion sans mode explicite.
Aucun de ces défauts ne garantit une connexion chiffrée et authentifiée.

| `DB_SSLMODE` | PostgreSQL | MySQL / MariaDB |
| --- | --- | --- |
| `disable` | Sans TLS. | Sans TLS ; les options TLS contradictoires sont refusées. |
| `allow`, `prefer` | TLS opportuniste sans garantie de chiffrement ni d'identité. | Refusés. |
| `require` | Chiffrement obligatoire. | Chiffrement obligatoire avec mysqlnd et OpenSSL. |
| `verify-ca` | Chiffrement et chaîne de certificats de confiance obligatoires. | Refusé : PDO mysqlnd ne peut pas vérifier la chaîne indépendamment du nom d'hôte. |
| `verify-full` | Chiffrement, chaîne de confiance et nom d'hôte correspondant obligatoires. | Chiffrement, chaîne de confiance et nom d'hôte correspondant obligatoires. |

`DB_SSL_MODE` est un alias de `DB_SSLMODE` ; `DB_SSL_ROOT_CERT`, de
`DB_SSLROOTCERT`. Pour vérifier les certificats, montez un fichier CA lisible au
chemin configuré dans **chaque rôle**, migrations comprises. `MYSQL_ATTR_SSL_CA`
peut fournir la CA pour un `verify-full` explicite sur MySQL/MariaDB. Les
contradictions entre réglages canoniques, alias ou URL empêchent le démarrage.
TLS obligatoire exige un nom d'hôte TCP explicite ; les sockets Unix sont
refusés. Les modes TLS explicites de MySQL/MariaDB nécessitent PDO MySQL avec
mysqlnd et OpenSSL.

```dotenv
DB_CONNECTION=pgsql
DB_HOST=database.example.com
DB_SSLMODE=verify-full
DB_SSLROOTCERT=/run/database-ca/ca.pem
```

Utilisez le nom DNS du certificat. Avec Helm, configurez
`externalDatabase.sslMode` et `externalDatabase.tls.existingSecret` / `caKey`.
Créez le Secret avant l'installation ou la mise à niveau ; le chart monte sa
CA dans les quatre rôles, hook d'initialisation compris. Redémarrez les rôles
persistants après modification de l'environnement : la configuration est mise
en cache au démarrage.

## Journaux des conteneurs {#container-logs}

## Notes de migration {#migration-notes}

Lors de la migration d’un ancien déploiement, passez au nom public et laissez l’ancien nom non défini. Si les deux sont présents, les opérateurs doivent se baser sur la valeur `DW_*` et supprimer l’ancien nom.

```bash
# Before
WORKFLOW_SERVER_AUTH_DRIVER=token
WORKFLOW_SERVER_OPERATOR_TOKEN=operator-secret

# After
DW_AUTH_DRIVER=token
DW_OPERATOR_TOKEN=operator-secret
```

Après la migration, exécutez l’image Server avec `DW_ENV_AUDIT_STRICT=1` pour détecter les fautes de frappe, les anciens alias et les paramètres copiés d’anciens guides d’exploitation.
