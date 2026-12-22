---
sidebar_position: 13
title: Déploiements auto-hébergés
description: Choisir un parcours d'auto-hébergement Durable Workflow pris en charge et son artefact de départ.
---

# Déploiements auto-hébergés {#self-hosting-deployments}

Les exécutions existantes restent à la source pendant que les nouveaux démarrages changent de destination.

Durable Workflow prend en charge plusieurs topologies auto-hébergées.
Choisissez la plus petite adaptée à votre environnement, puis explicitez les
contrats d'image, de base, de cache, d'authentification, de disponibilité et de
mise à niveau.

Ce guide couvre la distribution du serveur autonome. Pour faire passer au Server
une application qui exécute la bibliothèque Laravel embarquée, suivez
[Passer une application Laravel en mode service](/docs/laravel-adoption/). Il ne promet
ni réplication multirégion, ni basculement régional automatique, ni retour à la région initiale.

À partir de la version 3.52.1, le Server inclut Waterline, l'interface
opérateur. Elle est désactivée par défaut ; définissez `DW_WATERLINE_ENABLED=true`
sur le Server pour la servir à `/waterline`. Consultez
[Waterline intégré au Server](/docs/monitoring/#built-in-waterline).
L'image de service distincte `durableworkflow/waterline` est obsolète et reçoit
des correctifs de sécurité jusqu'au 2027-06-30 ; quittez-la en suivant le
[guide de migration](/docs/waterline-migration/).

Le Server actuel est le Server natif 3.x (`%%artifact.serverDockerHubImage%%`).
Il s'exécute en un seul processus par nœud : il crée et vérifie lui-même son
schéma de base au démarrage, déclenche les temporisateurs et les planifications
et exécute ses passes de maintenance. Il n'y a donc ni job d'initialisation, ni
worker de file, ni ordonnanceur, ni Redis. PHP Server 2.x est figé à la version
2.11.8 et ne recevra plus de nouvelles versions.

:::note Installations PHP Server 2.x existantes

PHP Server 2.11.8 est retiré et non corrigé pour les avis Laravel de novembre. Ce guide ne couvre que le Server natif ; il ne documente plus l’installation ni l’exploitation de la pile PHP 2.x. Tant qu’un déploiement PHP épinglé n’a pas migré, suivez les [conditions d’exposition et actions ingress/liens signés](./polyglot/server.md#retired-php-server-security).

Les installations PHP 2.x existantes peuvent passer au natif avec
`upgrade-takeover` en suivant le
[runbook de reprise native](%%artifact.serverTakeoverRunbookUrl%%).
La reprise est qualifiée sur l'image publiée 3.0.4 (arm64) pour les bases écrites
par PHP 2.11.8 sur SQLite, MySQL 8.0 et PostgreSQL 17. MariaDB, amd64 et les bases
issues d'autres versions de PHP (schémas 2.8.0–2.11.8) ne sont couverts que par la
CI sur des builds depuis les sources. La reprise est à sens unique et exige une
sauvegarde préalable ; PHP doit être arrêté. Elle refuse les bases et les états
qu'elle ne peut pas reprendre ; les
[tableaux de refus](%%artifact.serverTakeoverRunbookUrl%%#refusals)
du runbook énumèrent chaque cas. Entraînez-vous d'abord sur une copie restaurée
de votre sauvegarde. Aucun retour vers PHP n'est possible après la reprise, et il
est prévu de déprécier la reprise dans la série 3.1.x. Sur Kubernetes, une release Helm qui exécute encore PHP passe au Server natif avec le chart 5.x avant la mise à niveau vers le chart 6 ; voir [Chart Helm pour Kubernetes](#helm-chart-for-kubernetes).

:::

## Matrice de prise en charge des déploiements {#deployment-support-matrix}

| Parcours | Point de départ | Pris en charge pour | Hors des promesses de ce parcours | Début de l'assistance commerciale |
| --- | --- | --- | --- | --- |
| Développement local et environnements internes hors production | [`docker-compose.published.yml`](%%artifact.serverComposeSourceUrl%%) avec `%%artifact.serverImageEnv%%` | Poste développeur, démonstrations sur réseau local, préproduction partagée, tests d'intégration SDK et workers | Production exposée à Internet, garanties de sauvegarde durable, rotation stricte des secrets, basculement multinœud | Vous souhaitez transformer une pile de développement fonctionnelle en procédure de production |
| Production sur un nœud | [`docker-compose.published.yml`](%%artifact.serverComposeSourceUrl%%) avec fichier d'environnement de production, volumes MySQL et de stockage Server, jeton partagé robuste et jetons par rôle, sauvegardes, TLS via proxy inverse et versions ou empreintes d'images fixes | Une VM, un VPS ou un hôte Docker interne avec état durable et exploitation simple | Haute disponibilité de l'hôte, basculement automatique de base, reprise multirégion, changements majeurs de topologie sans interruption | Le déploiement sert la production et vous souhaitez une revue des procédures de sauvegarde, restauration, authentification, TLS, mise à niveau ou retour arrière |
| Petit cluster | Deux ou trois réplicas natifs de `%%artifact.serverDockerHubImage%%` derrière un répartiteur de charge sans état, comme dans le [contrat de petit cluster](https://github.com/durable-workflow/server/blob/main/docs/small-cluster-validation.md), avec une base MySQL ou PostgreSQL externe partagée, un volume partagé pour les objets de payload externes du Server et des workers dimensionnés indépendamment | Capacité horizontale de l’API et des workers quand un nœud ne suffit plus ; remplacement des réplicas un par un au sein d’une série mineure native selon le [contrat de mise à niveau progressive](/docs/rolling-upgrades) | Clustering SQLite, bases actif/actif à plusieurs écrivains, mises à niveau progressives du schéma, basculement régional auto-hébergé sans intervention, promesses de SLA générales de type « cinq neuf » ou « zéro interruption », et basculement HA monorégion en autonomie tant que son [contrôle des preuves de publication](#release-evidence-status) n’est pas passé | Vous avez besoin d’une planification de dimensionnement, de domaines de panne, de déploiement ou de reprise sur plusieurs hôtes, ou vous voulez revendiquer le comportement HA monorégion soumis à ce contrôle. |
| Chart Helm pour Kubernetes | [Chart du dépôt Server](https://github.com/durable-workflow/server/tree/main/k8s/helm/durable-workflow) à `oci://ghcr.io/durable-workflow/charts/durable-workflow`, avec votre base externe MySQL ou PostgreSQL, ingress et gestion des secrets | Installation et mise à niveau de production reproductibles pour le Server natif : un seul Deployment Server avec service, sondes et ressources de politiques. Le chart 6.0.0 a supprimé `runtime=php` ; une installation PHP 2.x passe d'abord au natif avec le chart 5.x | Persistance incluse, infrastructure gérée par fournisseur, multirégion actif/actif, opérateurs personnalisés, et HA monorégion autonome avant réussite de sa [condition de preuves](#release-evidence-status) | Vous avez besoin d'architecture, capacité, reprise propres au fournisseur ou de changements hors du contrat des valeurs publiées |
| Évaluation multirégion actif/passif | Déploiement validé sur un nœud ou petit cluster par région, réplication asynchrone de la base active vers le secours et procédures revues de basculement/retour | Évaluation d'architecture accompagnée et répétition propre à l'environnement pour la reprise après sinistre régional | Contrat autonome éprouvé, multirégion actif/actif, basculement régional automatique ou sans intervention, réplication synchrone interrégion (RPO=0), visibilité active interrégion ou recherche fédérée, files fixées à une région imposée par le moteur | Avant de dépendre en production de réplication interrégion, basculement, retour, RPO ou RTO |
| Topologies accompagnées | Une conception revue pour votre environnement | Multirégion actif/passif ou actif/actif auto-hébergé, basculement régional sans intervention, réplication RPO=0 entre écrivains, sécurité et réseau sur mesure, SLO privés, overlays personnalisés, planification de migration | Exploitation autonome par copier-coller | La topologie elle-même fait partie du risque produit. |

La distribution publique est volontairement optimisée pour le développement local, la production sur un seul nœud et les petits clusters. Le chart Helm est la voie Kubernetes pour les équipes qui exploitent déjà Kubernetes. Le contenu sur le multirégion actif/passif est un guide d’évaluation accompagné (voir [Multirégion actif/passif](#activepassive-multi-region)), et non un contrat autonome éprouvé. Le basculement HA monorégion — basculement de la base gérée, perte d’un nœud API ou d’un worker et redémarrage de tous les nœuds API au sein d’une région — reste accompagné tant que le contrôle des preuves de publication exacte est fermé (voir [Haute disponibilité et basculement monorégion](#single-region-high-availability-and-failover)). Pour les serveurs auto-hébergés, le multirégion actif/actif, le basculement régional automatique et la validation Kubernetes managé propre à chaque fournisseur restent accompagnés, car ils dépendent de vos choix de base de données, de stockage, de réseau, de sécurité, d’exécution et de mise à niveau. Le chart Helm publié est une voie de packaging autonome dans ces mêmes limites gérées par l’opérateur. Consultez le [périmètre de l’assistance](/docs/support) pour le modèle d’assistance commerciale.

## Livrables de reprise en production {#production-recovery-deliverables}

Déclarer une topologie « prête pour la production » implique d'en publier le
dossier de reprise, au-delà du démarrage des conteneurs. Gardez les dernières
preuves dans la même procédure que les commandes de déploiement :

| Parcours | Dossier minimal de reprise publié |
| --- | --- |
| Production sur un nœud | Calendrier de sauvegarde, image ou empreinte fixe, emplacement de l'instantané d'environnement/configuration, retard maximal de restauration accepté, date de dernière répétition réussie et preuves de vérification. |
| Petit cluster | Le dossier mononœud, plus l’impact attendu de la perte d’un nœud API, d’un nœud worker, du volume de payload partagé ou de la base partagée ; les étapes de réenregistrement des workers après une restauration ; et la posture documentée de mise à niveau progressive ou avec arrêt complet pour la version courante. |
| Chart Helm Kubernetes | Dossier cluster, version du chart, révision des valeurs, empreinte d'image, responsables d'ingress et secrets du cluster, dernière répétition de mise à niveau/retour arrière du chart. |
| Évaluation HA monorégion (accompagnée tant que le contrôle des preuves est fermé) | Le dossier du cluster ou de Helm, plus les preuves de répétition du basculement de la base gérée, de la perte d’un nœud API, de la perte d’un worker et du redémarrage de tous les nœuds API, chacun terminé dans la cible de reprise publiée dans le [contrat HA monorégion](#single-region-high-availability-and-failover) sans perte d’écriture validée. |
| Évaluation multirégion actif/passif accompagnée | Dossier par région, conception de réplication et d'isolement des anciens primaires, retard mesuré, RPO/RTO de l'opérateur, procédures de promotion et retour, preuves de répétition propres à l'environnement. |

Si vous ne pouvez produire ce dossier à la demande, traitez l'environnement
comme une préproduction tant que le contrat n'est pas écrit et répété. Le
[périmètre d'exploitation opérateur](/docs/operator-operating-envelope) définit
l'ordre de restauration, la vérification et la cadence de répétition à suivre.

## Sécurité, données et audit {#security-data-and-audit-posture}

Les déploiements auto-hébergés héritent de l'essentiel des contrôles de sécurité
de votre environnement. Publiez ces faits dans le même dossier de publication
ou d'exploitation que la version d'image, les migrations et les preuves de reprise :

| Domaine | Déclaration de publication exacte |
| --- | --- |
| Traitement des données | Arguments, résultats, historique, mémos, attributs de recherche, libellés de visibilité, contexte de commande, lignes d'audit, messages d'exception et notes opérateur peuvent contenir des données applicatives client. Les [identifiants de workflow](./defining-workflows/workflow-id.md#ids-are-visible-metadata), attributs de recherche et libellés sont des métadonnées visibles par l'opérateur, pas du stockage secret. Les identifiants restent en clair, hors des codecs de charge utile. |
| Chiffrement | Utilisez TLS pour toutes les interfaces HTTP de production et configurez [TLS de la base de données](./polyglot/server-config-reference.md#database-tls) sur chaque rôle du Server, migrations comprises. Le chiffrement au repos dépend de votre base, stockage objet, système de fichiers, files, cache et gestionnaire de secrets. Le paquet et le serveur ne chiffrent pas automatiquement chaque champ de charge utile. |
| Conformité | Paquet open source et serveur auto-hébergé offrent contrôles et preuves d'audit, sans constituer une certification. SOC 2, HIPAA, PCI, ISO ou FedRAMP relèvent de votre programme. |
| Journaux d'audit | Commandes, événements d'audit des planifications, métadonnées d'export et appels de service fournissent des preuves durables d'exploitation. Ce ne sont ni un SIEM complet, ni un système DLP, registre externe immuable ou dispositif de conservation légale sans ces composants supplémentaires. |
| Assistance | Identifiants par rôle, terminaison TLS, sauvegardes, répétitions et topologies autonomes limitées sont documentés ici. Identité avancée, déploiement mTLS, réseau privé, moteurs de politiques, conformité fournisseur et topologies sur mesure restent accompagnés sauf indication publique contraire. |

La configuration réseau doit être explicite :

- **Entrée webhook :** documentez adresse publique, authentification, stratégie
  de relecture ou d'idempotence, délai, limite de charge utile, en-têtes de
  proxy de confiance et rotation des secrets.
- **Trafic worker vers backend :** vérifiez TLS, utilisez identifiants workers
  limités par rôle, en-têtes d'espace de noms, réseau privé ou mTLS sur un
  réseau non fiable et rotation sans donner de capacités opérateur aux jetons workers.
- **Interfaces opérateur :** placez Waterline, API opérateur serveur, points
  d'automatisation CLI et panneaux administratifs derrière sessions authentifiées
  ou identifiants de service par rôle, avec protection CSRF des sessions
  navigateur et frontières proxy/TLS documentées.

## Images publiées {#published-images}

Utilisez les images publiées pour les serveurs auto-hébergés :

- Docker Hub : `%%artifact.serverDockerHubImage%%`
- GitHub Container Registry : `%%artifact.serverGhcrImage%%`
- Empreintes fixes : `durableworkflow/server@sha256:...` ou
  `ghcr.io/durable-workflow/server@sha256:...`

Réservez les tags variables aux expériences locales. En production, fixez une
version ou empreinte pour rendre mise à niveau et retour arrière auditables.
Les versions natives portent la version majeure 3 ; les tags glissants `3` et
`latest` suivent chaque nouvelle version native, et `2` reste sur la dernière
version PHP 2.x.

## Développement local et environnements internes hors production {#local-development-and-internal-non-production}

La recette Compose d'images publiées fournit une pile sans sources : le Server
natif et MySQL. Téléchargez le fichier de la version sélectionnée et fixez
l'image avec `DW_SERVER_IMAGE` :

```bash
curl -fsSLO %%artifact.serverComposeUrl%%

export %%artifact.serverImageEnv%%
export DW_AUTH_TOKEN=dev-token

docker compose -f docker-compose.published.yml up -d --wait
```

Compose refuse de démarrer tant que `DW_AUTH_TOKEN` n'est pas défini. Le
fichier publie l'API uniquement sur `127.0.0.1:8080` et ne publie pas MySQL.
Pour un accès distant, définissez `SERVER_BIND_ADDRESS` sur une interface
privée protégée.

Vérifiez API, disponibilité, découverte et enregistrement worker :

```bash
curl http://localhost:8080/api/health
curl http://localhost:8080/api/ready
curl -H "Authorization: Bearer $DW_AUTH_TOKEN" \
  http://localhost:8080/api/cluster/info

curl -X POST http://localhost:8080/api/worker/register \
  -H "Authorization: Bearer $DW_AUTH_TOKEN" \
  -H "Content-Type: application/json" \
  -H "X-Namespace: default" \
  -H "X-Durable-Workflow-Protocol-Version: 1.0" \
  -d '{"worker_id":"compose-worker","task_queue":"compose","runtime":"python"}'
```

Ce parcours convient au développement et à la préproduction interne. Ce n'est
pas une frontière de sécurité de production : l'exemple utilise un jeton partagé
unique, mots de passe par défaut, volumes locaux nommés et aucun TLS.

## Production sur un nœud {#single-node-production}

Utilisez le même artefact Compose avec une configuration de production hors
du contrôle de versions :

```env
%%artifact.serverImageEnv%%
SERVER_PORT=8080
# Loopback by default. Use a protected private interface for the reverse proxy.
SERVER_BIND_ADDRESS=127.0.0.1

DB_DATABASE=durable_workflow
DB_USERNAME=workflow
DB_PASSWORD=replace-with-random-password
DB_ROOT_PASSWORD=replace-with-random-root-password

DW_AUTH_DRIVER=token
# Required. Native accepts the shared token for every role; keep it secret.
DW_AUTH_TOKEN=replace-with-random-shared-token
DW_WORKER_TOKEN=replace-with-worker-token
DW_OPERATOR_TOKEN=replace-with-operator-token
DW_ADMIN_TOKEN=replace-with-admin-token
```

Le Server natif exige `DW_AUTH_TOKEN` et refuse de démarrer avec
`DW_AUTH_BACKWARD_COMPATIBLE=false` : le jeton partagé ne peut donc pas être
désactivé. Traitez-le comme le jeton d'administration et donnez aux workers et
aux applications les jetons par rôle, plus restreints.

Démarrez avec ce fichier :

```bash
docker compose --env-file durable-workflow.prod.env \
  -f docker-compose.published.yml up -d --wait
```

Exploitez l'hôte comme un service de production :

- Placez TLS, routage public, journalisation des requêtes et listes d'IP autorisées
  dans un proxy inverse devant le conteneur API.
- N'exposez pas MySQL publiquement.
- Utilisez `DW_WORKER_TOKEN` pour les workers, `DW_OPERATOR_TOKEN` pour le trafic
  applicatif et opérateur, `DW_ADMIN_TOKEN` pour l'administration et les espaces de noms.
- Sauvegardez le volume MySQL avant chaque mise à niveau et régulièrement ;
  c'est la source de vérité de l'historique durable. Le volume
  `server_storage` contient les objets de payload externes locaux du Server :
  sauvegardez-le avec MySQL, car un point de reprise nécessite les deux. Voir la
  [procédure de sauvegarde et restauration auto-hébergée](https://github.com/durable-workflow/server/blob/main/docs/self-hosted-backup-and-restore.md).
- Gardez ensemble fichier d'environnement exact, version ou empreinte d'image
  et sauvegarde de base pour les restaurations.

Ordre de mise à niveau :

1. Sauvegardez MySQL et `server_storage`, et consignez l'image actuelle.
2. Changez uniquement `DW_SERVER_IMAGE`.
3. Téléchargez la nouvelle image avec `docker compose --env-file durable-workflow.prod.env -f docker-compose.published.yml pull`.
4. Lancez `docker compose --env-file durable-workflow.prod.env -f docker-compose.published.yml up -d --wait`.
5. Confirmez `/api/ready`, `/api/cluster/info` et l'enregistrement worker avant
   de transférer le trafic externe.

Le Server natif vérifie son schéma au démarrage. Les versions correctives
d'une même ligne mineure native conservent le schéma : changer l'image suffit.
Une version dont les notes annoncent un changement de schéma nécessite aussi la
commande `schema-upgrade` de l'image, exécutée après une sauvegarde de la base
pendant que tous les Servers sont arrêtés. La référence Server conserve les
exemples Compose actuels au niveau des commandes dans la section
[Official Image + Compose](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#official-image--compose).

### Mise à niveau vers Server 3.10.0 {#native-schema-upgrade-3-10}

Le runtime natif 3.10.0 exige une mise à niveau additive explicite du schéma depuis 3.9.x.

| Backend | Transition du schéma depuis 3.9.x |
|---|---|
| SQLite | 13 → 14 |
| PostgreSQL | 14 → 15 |
| MariaDB | 14 → 15 |
| MySQL | 15 → 16 |

Arrêtez toutes les répliques du Server, laissez la base active et sauvegardez la base ainsi que le stockage des payloads externes. Sélectionnez l’image 3.10.0 et exécutez son `schema-upgrade` une fois avant de redémarrer toutes les répliques sur la même version. Vérifiez readiness, version annoncée et enregistrement des Workers. Le démarrage ne met pas automatiquement à niveau un ancien schéma. Les versions antérieures exigent aussi les étapes intermédiaires. Les [instructions publiées pour 3.10.0](https://github.com/durable-workflow/server/releases/tag/3.10.0#upgrade-and-rollback) donnent les commandes Compose. Le protocole Worker 1.20 et le plan de contrôle 2 restent inchangés.

Le résumé nullable de la programmation n’est pas rempli à partir des anciens tableaux d’actions. Les programmations existantes restent indisponibles jusqu’à ce qu’une transition responsable enregistre un résumé valide ; voir [l’autorité du résumé de dispatch](./polyglot/server-api-reference.md#schedule-dispatch-summary). MySQL et MariaDB reprennent les mises à niveau interrompues ; SQLite et PostgreSQL appliquent l’étape dans une transaction. Revenir à un ancien binaire exige de restaurer la sauvegarde préalable de base et de stockage. N’exécutez pas un ancien binaire sur le nouveau schéma.

### Mise à niveau vers Server 3.9.2 {#native-schema-upgrade-3-9}

Passer de native 3.8.x ou antérieur exige une mise à niveau du schéma sur chaque backend. Server 3.9.1 ajoute la table vide `dw_command_intents` :

| Backend | Transition du schéma depuis 3.8.x |
|---|---|
| SQLite | 12 → 13 |
| PostgreSQL | 13 → 14 |
| MariaDB | 13 → 14 |
| MySQL | 14 → 15 |

Arrêtez toutes les répliques du Server, laissez tourner la base de données, sauvegardez la base et le stockage du Server, puis sélectionnez et téléchargez l’image 3.9.2. Exécutez son `schema-upgrade` une fois avant de redémarrer toutes les répliques sur la même version. Server ne met pas à niveau un schéma existant au démarrage : il refuse l’ancien avec `native_schema_upgrade_required`. Vérifiez readiness, version et enregistrement du Worker après redémarrage. Les [instructions qualifiées de la version 3.9.2](https://github.com/durable-workflow/server/releases/tag/3.9.2#upgrade-and-rollback) fournissent les commandes Compose sans checkout des sources.

MySQL et MariaDB reprennent une mise à niveau interrompue ; SQLite et PostgreSQL appliquent l’étape dans une transaction. Revenir à 3.8.x exige de restaurer la sauvegarde : 3.8.0 refuse la base mise à niveau avec `native_schema_newer_than_binary`. Depuis 3.9.0 ou 3.9.1, aucune étape de schéma supplémentaire n’est nécessaire : arrêtez les répliques, sauvegardez, sélectionnez la nouvelle image, redémarrez et vérifiez readiness, version et enregistrement des Workers. Le schéma physique et les lignes de commandes/intention existantes sont inchangés. Revenir à 3.9.1 utilise le même schéma, mais rétablit les défauts de clés Unicode/métadonnées des reçus et retire le durcissement du propriétaire des observations. Depuis une version plus ancienne, `schema-upgrade` applique aussi les étapes antérieures, y compris la [reconstruction JSON de 3.7](#native-schema-upgrade-3-7) si nécessaire. Le protocole Worker 1.20 et le plan de contrôle 2 restent inchangés.

### Mettre à niveau vers Server 3.8.0 {#native-schema-upgrade-3-8}

Server 3.8.0 nécessite une mise à niveau du schéma native sur chaque backend. Il ajoute une table propre à native, `dw_task_queue_pauses`, créée vide :

| Backend    | Schéma  |
|------------|---------|
| SQLite     | 11 → 12 |
| PostgreSQL | 12 → 13 |
| MariaDB    | 12 → 13 |
| MySQL      | 13 → 14 |

L'étape crée seulement la table ; elle ne réécrit aucune ligne et prend quelques secondes. Un Server ne met jamais son schéma à niveau au démarrage : un Server 3.8.0 démarré sur l'ancien schéma refuse de démarrer avec `native_schema_upgrade_required`. Pour le déploiement Compose sur un nœud :

1. Arrêtez le Server et laissez MySQL en marche :

   ```bash
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml stop server
   ```
2. Sauvegardez MySQL et `server_storage`, et consignez la référence de l'image
   actuelle. Cette sauvegarde est le seul moyen de revenir à 3.7.x.
3. Remplacez `DW_SERVER_IMAGE` par l'image 3.8.0, téléchargez-la et exécutez
   `schema-upgrade` une fois :

   ```bash
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml pull server
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml run --rm --no-deps server schema-upgrade
   ```

   Depuis 3.7.x sur MySQL, la commande indique `"from_schema_version":13,"schema_version":14,"status":"upgraded"`. Relancée sur une base déjà à jour, elle indique `"status":"current"`.
4. Démarrez le Server avec
   `docker compose --env-file durable-workflow.prod.env -f docker-compose.published.yml up -d --wait`,
   puis confirmez `/api/ready`, `/api/cluster/info` (`version` vaut `3.8.0`) et
   l'enregistrement worker.

Si plusieurs Servers partagent une base, arrêtez-les tous avant l'étape 3 et redémarrez-les tous sur 3.8.0 ensuite. Sur MySQL et MariaDB, une mise à niveau interrompue reprend quand vous relancez `schema-upgrade` ; SQLite et PostgreSQL effectuent la mise à niveau en une seule transaction. Revenir à 3.7.x exige la sauvegarde : un Server 3.7.0 refuse la base mise à niveau avec `native_schema_newer_than_binary`. Le protocole des workers reste en `1.20` et le plan de contrôle en version `2`.

Depuis une version antérieure, le `schema-upgrade` de l'image 3.8.0 applique toutes les étapes antérieures dans la même exécution. Sur MySQL depuis 3.5.x ou 3.6.x (schéma 12), cela inclut la [reconstruction JSON de 3.7.0](#native-schema-upgrade-3-7), avec son interruption d'environ 2 minutes par million de lignes d'historique. Depuis 3.4.x ou une version antérieure, cela inclut l'[étape de schéma de 3.5.0](#native-schema-upgrade-3-5).

Sur MySQL, MariaDB et PostgreSQL, chaque connexion du pool met désormais en cache jusqu'à 200 requêtes préparées. Sur MySQL, les requêtes préparées de tous les clients comptent dans la limite globale `max_prepared_stmt_count` (16382 par défaut). Un nœud native a 4 connexions de pool : gardez `nodes × 4 × 200` plus les requêtes des autres clients sous cette limite ; un serveur MySQL par défaut accueille environ 20 nœuds native. Au-delà, augmentez `max_prepared_stmt_count` ou réduisez le cache avec `DW_NATIVE_DB_STATEMENT_CACHE_CAPACITY` (ou `statement-cache-capacity` dans `DB_URL`), un nombre entier de 0 à 4095. Un Server qui reçoit une valeur invalide, ou deux valeurs différentes, refuse de démarrer. `Prepared_stmt_count` dans `SHOW GLOBAL STATUS` indique l'utilisation actuelle.

Server 3.8.0 permet aussi à un opérateur de suspendre et de reprendre la distribution des activités sur une file de tâches, annoncée par `capabilities.task_queue_activity_dispatch_pause` (voir la [version 3.8.0](https://github.com/durable-workflow/server/releases/tag/3.8.0)). Le redrive native réutilise désormais les effets de bord et marqueurs de version enregistrés avant l'étape échouée, avec leurs payloads et horodatages d'origine.

### Mettre à niveau vers Server 3.7.0 {#native-schema-upgrade-3-7}

Server 3.7.0 stocke les documents JSON MySQL sous forme de texte exact : les nombres à virgule flottante en double précision conservent tous leurs chiffres. Seul MySQL change : son schéma native passe de 12 à 13, et ses 75 colonnes `json` réparties dans 36 tables deviennent `LONGTEXT` (`utf8mb4_bin`) avec une contrainte `json_valid` appliquée, à raison d'un `ALTER TABLE` par table. Les documents déjà stockés conservent le rendu antérieur de MySQL. Un Server 3.7.0 démarré sur le schéma MySQL 12 refuse de démarrer avec `native_schema_upgrade_required`.

MariaDB et PostgreSQL restent au schéma 12 et SQLite au schéma 11 : une base 3.5.0 ou 3.6.0 sur ces moteurs fonctionne telle quelle avec 3.7.0. Changez seulement `DW_SERVER_IMAGE` et suivez l'ordre de mise à niveau ci-dessus. Revenir à 3.6.0 n'est qu'un changement d'image. Depuis 3.4.x ou une version antérieure, toute base nécessite aussi l'[étape de schéma de 3.5.0](#native-schema-upgrade-3-5) ; exécutez-la avec l'image 3.7.0, dont le `schema-upgrade` applique aussi les étapes antérieures.

Sur MySQL, le Server est arrêté pendant toute la mise à niveau. Mesurée sur MySQL 8.0 avec 2 CPU et le buffer pool par défaut, elle prend environ 2 minutes par million de lignes d'historique. Pour le déploiement Compose sur un nœud :

1. Arrêtez le Server et laissez MySQL en marche :

   ```bash
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml stop server
   ```
2. Sauvegardez MySQL et `server_storage`, et consignez la référence de l'image
   actuelle. Cette sauvegarde est le seul moyen de revenir à 3.6.0 sur MySQL.
3. Remplacez `DW_SERVER_IMAGE` par l'image 3.7.0, téléchargez-la et exécutez
   `schema-upgrade` une fois :

   ```bash
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml pull server
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml run --rm --no-deps server schema-upgrade
   ```

   Sur MySQL, la commande affiche les versions de schéma avant et après, par exemple `"from_schema_version":12,"schema_version":13,"status":"upgraded"`. Relancée sur une base déjà à jour, elle indique `"status":"current"`.
4. Démarrez le Server avec
   `docker compose --env-file durable-workflow.prod.env -f docker-compose.published.yml up -d --wait`,
   puis confirmez `/api/ready`, `/api/cluster/info` (`version` vaut `3.7.0`) et
   l'enregistrement worker.

Une mise à niveau interrompue reprend table par table quand vous relancez `schema-upgrade`. Revenir à 3.6.0 sur MySQL exige la sauvegarde : un Server 3.6.0 refuse la base mise à niveau avec `native_schema_newer_than_binary`. Le protocole des workers reste en `1.20` et le plan de contrôle en version `2`.

Server 3.7.0 modifie aussi le redrive native (voir la [version 3.7.0](https://github.com/durable-workflow/server/releases/tag/3.7.0)) : les mémos et attributs de recherche définis au démarrage sont reportés sur le successeur, et `describe` renvoie `actions.can_redrive` et `actions.redrive_blocked_reason`.

### Mettre à niveau vers Server 3.5.0 {#native-schema-upgrade-3-5}

Server 3.5.0 ajoute une table propre à native, `dw_run_command_contracts`. Le schéma native passe de 11 à 12 sur MySQL, MariaDB et PostgreSQL, et de 10 à 11 sur SQLite. La mise à niveau crée la table et son index et ne réécrit aucune ligne. Server 3.4.x a le même schéma que 3.3.x : c'est donc la seule étape de schéma depuis 3.3.x ou 3.4.x. Un Server 3.5.0 démarré sur l'ancien schéma refuse de démarrer avec `native_schema_upgrade_required`.

Pour le déploiement Compose sur un nœud :

1. Arrêtez le Server et laissez MySQL en marche :

   ```bash
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml stop server
   ```
2. Sauvegardez MySQL et `server_storage`, et consignez la référence de l'image
   actuelle. Cette sauvegarde est le seul moyen de revenir à 3.4.x.
3. Remplacez `DW_SERVER_IMAGE` par l'image 3.5.0, téléchargez-la et exécutez
   `schema-upgrade` une fois :

   ```bash
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml pull server
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml run --rm --no-deps server schema-upgrade
   ```

   La commande affiche les versions de schéma avant et après, par exemple `"from_schema_version":11,"schema_version":12,"status":"upgraded"`. Relancée sur une base déjà à jour, elle indique `"status":"current"`.
4. Démarrez le Server avec
   `docker compose --env-file durable-workflow.prod.env -f docker-compose.published.yml up -d --wait`,
   puis confirmez `/api/ready`, `/api/cluster/info` (`version` vaut `3.5.0`) et
   l'enregistrement worker.

Sur MySQL et MariaDB, une mise à niveau interrompue reprend quand vous relancez `schema-upgrade`. Revenir à 3.4.x exige la sauvegarde : un Server 3.4.x refuse la base mise à niveau avec `native_schema_newer_than_binary`. De 3.0.x à 3.2.x, la même commande applique aussi les étapes antérieures décrites dans la section suivante. Le protocole des workers reste en `1.20` et le plan de contrôle en version `2`.

Ce qui change pour les workflows en cours figure dans les [notes de version 3.5.0](https://github.com/durable-workflow/server/releases/tag/3.5.0) : les mises à jour des exécutions démarrées avant l'enregistrement de leur worker lient désormais le contrat de ce worker au lieu d'être rejetées, l'exécution sticky avec suffixes d'historique, et la boucle de maintenance purge chaque minute les exécutions expirées.

### Mettre à niveau de Server 3.0.x vers 3.3.2 {#native-schema-upgrade-3-0-to-3-3}

Voici les étapes de schéma antérieures. Si vous passez directement de 3.0.x à 3.5.0, utilisez l'image 3.5.0 à l'étape 3 : son `schema-upgrade` applique ces étapes et celle de 3.5.0 ensemble, et les remarques ci-dessous sur la création d'index PostgreSQL et la reprise sur MySQL restent valables.

Server 3.3.2 franchit trois versions mineures depuis 3.0.x et modifie le schéma
natif. Sur MySQL, MariaDB et PostgreSQL, il passe de la version 8 (3.0.x et
3.1.0) à la 10 (3.2.0), puis à la 11 (3.3.0 à 3.3.2). Sur SQLite, il passe de 8
à 10. Un Server ne met jamais son schéma à niveau au démarrage : 3.3.2 démarré
sur une base en version 8 refuse avec `native_schema_upgrade_required`, si bien
que changer uniquement `DW_SERVER_IMAGE` laisse le nouveau Server incapable de
démarrer. La commande `schema-upgrade` de l'image 3.3.2 met directement à
niveau une base en version 8. Les
[notes de mise à niveau 3.3.0](https://github.com/durable-workflow/server/blob/3.3.2/docs/releases/3.3.0.md#upgrade)
décrivent cette étape, et les
[notes Chart 1.1.0 / Server 3.3.2](%%artifact.helmChartUpgradeUrl%%#chart-110--server-332-native)
du chart Helm énumèrent les étapes de schéma et les changements du runtime de
3.0.5 à 3.3.2.

Pour le déploiement Compose sur un nœud :

1. Arrêtez le Server et laissez MySQL en marche :

   ```bash
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml stop server
   ```
2. Sauvegardez MySQL et `server_storage`, et consignez la référence de l'image
   actuelle. Cette sauvegarde est le seul moyen de revenir à 3.0.x.
3. Remplacez `DW_SERVER_IMAGE` par l'image 3.3.2, téléchargez-la et exécutez
   `schema-upgrade` une fois :

   ```bash
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml pull server
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml run --rm --no-deps server schema-upgrade
   ```

   La commande affiche le backend et les versions de schéma avant et après, par
   exemple `"from_schema_version":8,"schema_version":11,"status":"upgraded"`.
   Sur une base déjà à jour, elle vérifie seulement le schéma.
4. Démarrez le Server avec
   `docker compose --env-file durable-workflow.prod.env -f docker-compose.published.yml up -d --wait`,
   puis confirmez `/api/ready`, `/api/cluster/info` (`version` vaut `3.3.2`) et
   l'enregistrement worker.

- **PostgreSQL :** les étapes des versions 10 et 11 construisent leurs index
  avec un simple `CREATE INDEX`, qui bloque les écritures dans `workflow_tasks`
  jusqu'à la fin de la construction. Sur une grande table `workflow_tasks`,
  prévoyez l'interruption correspondante.
- **MySQL et MariaDB :** le DDL y est validé de façon autonome ; la mise à
  niveau marque donc la base comme en cours de mise à niveau jusqu'à son terme,
  et chaque Server la refuse entre-temps avec `native_schema_upgrade_incomplete`.
  Si une mise à niveau est interrompue, relancez `schema-upgrade` pour la
  reprendre.
- **Le retour arrière nécessite la sauvegarde.** Il n'existe aucune
  rétrogradation de schéma. Un Server 3.0.x refuse une base mise à niveau avec
  `native_schema_newer_than_binary`. Pour revenir en arrière, restaurez la
  sauvegarde prise à l'étape 2, ce qui supprime tout ce qui a été écrit depuis,
  puis démarrez l'image 3.0.x.

Le protocole worker reste à `1.20` et le plan de contrôle à la version `2`.

## Petits clusters {#small-clustered-deployments}

Suivez la [Liste de contrôle multi-nœuds](./multi-node-checklist.md) avant d’ajouter un deuxième nœud.

Un petit cluster est une extension modeste du modèle mononœud. Chaque réplica natif du Server exécute l’API et sa maintenance dans un seul processus ; le cluster n’a donc ni job d’initialisation, ni worker de file, ni ordonnanceur, ni Redis. Le contrat autonome est volontairement étroit, et le dépôt Server le consigne avec son harnais CI dans le [contrat de petit cluster](https://github.com/durable-workflow/server/blob/main/docs/small-cluster-validation.md) :

- Exécutez 2 à 3 réplicas natifs du Server derrière un répartiteur de charge L4 ou L7 sans état. La santé, la disponibilité, la découverte du cluster, l’enregistrement des workers, l’interrogation des tâches de workflow et leur achèvement doivent fonctionner sans sessions persistantes.
- Utilisez une seule base MySQL ou PostgreSQL externe partagée pour l’historique durable. SQLite est réservé au mononœud et n’est pas un backend de persistance pour un cluster.
- Préparez le schéma une fois, avant le démarrage du premier réplica, avec la commande `schema-bootstrap` de l’image, comme le fait le service `schema-plan` de [`docker-compose.published.yml`](%%artifact.serverComposeSourceUrl%%). Les réplicas vérifient le schéma au démarrage et refusent une base qui nécessite une mise à niveau.
- Donnez à chaque réplica le même volume partagé sur `/app/storage` pour les objets de payload externes, et sauvegardez-le avec la base.
- Dimensionnez les workers SDK externes indépendamment des nœuds API. Les workers peuvent tourner sur des hôtes ou processus séparés, mais doivent s’adresser au point d’accès API réparti plutôt qu’à un nœud fixe.
- Branchez le répartiteur de charge sur `GET /api/ready`, et pas seulement sur `/api/health`.
- Choisissez une posture de déploiement pour chaque version. Les versions correctives d’une série mineure native conservent le schéma : vous pouvez donc remplacer les réplicas un par un selon le [contrat de mise à niveau progressive](/docs/rolling-upgrades). Une version dont les notes annoncent un changement de schéma impose une mise à niveau avec arrêt complet : arrêtez tous les réplicas, sauvegardez la base et le volume de payload, exécutez `schema-upgrade` une fois, puis démarrez les réplicas avec la nouvelle image.
- Traitez la base de données et le volume de payload comme les domaines de panne principaux. Les conteneurs du Server sont remplaçables ; les couches de persistance ne le sont pas.

Tous les réplicas doivent utiliser les mêmes jetons d’authentification, la même image, la même configuration des codecs de payload, la même connexion à la base et le même volume de payload. Donnez à chaque réplica un `DW_SERVER_ID` unique pour que les journaux et la découverte des payloads distinguent les nœuds.

Les limites non prises en charge sont explicites : le clustering SQLite, les bases actif/actif à plusieurs écrivains, les mises à niveau progressives du schéma, le basculement régional auto-hébergé sans intervention et les promesses de SLA générales de type « cinq neuf » ou « zéro interruption » exigent une validation distincte ou une conception accompagnée avant de vous y fier. Le guide multirégion actif/passif est lui aussi un contenu d’évaluation accompagné ; voir [Multirégion actif/passif](#activepassive-multi-region) ci-dessous. Le basculement HA monorégion — basculement de la base gérée, perte d’un nœud API ou d’un worker et redémarrage de tous les nœuds API au sein d’une région — est un contrat d’évaluation accompagné jusqu’à ce que le contrôle des preuves de publication soit passé ; voir [Haute disponibilité et basculement monorégion](#single-region-high-availability-and-failover) pour les cibles de reprise du moteur, les règles de disponibilité pendant un basculement et les preuves nécessaires pour ouvrir ce contrôle.

Cette voie est autonome lorsque votre équipe dispose déjà d’un modèle clair de VM, de réseau, de base de données, de stockage partagé, de sauvegarde et de répartiteur de charge. Elle devient accompagnée lorsque vous avez besoin d’aide pour décider de ces limites, de la capacité, de l’ordre de déploiement ou des procédures de reprise.

## Budgets de timeout des longs polls des workers {#worker-long-poll-timeout-budgets}

Un poll sain peut rester silencieux jusqu’à la fin de l’attente du serveur. Prévoyez ce silence dans le client HTTP du worker, le proxy sortant, le maillage de services, le répartiteur public, l’ingress et chaque proxy inverse avant l’API. Les workers passent par l’ingress API partagé ; un rôle matching séparé ne contourne pas ces étapes.

| Budget | Ce qu’il limite |
| --- | --- |
| Durée du poll serveur | L’attente d’un travail avant une réponse vide. Le `timeout_seconds` de la requête prévaut sur `DW_WORKER_POLL_TIMEOUT`, qui est le repli si le champ est omis, pas un plafond pour les SDK. Le protocole autorise jusqu’à 60 secondes. |
| Timeout de connexion / pool client | Établir une connexion ou l’obtenir du pool. Ces phases ne doivent pas nécessairement durer tout le poll silencieux. |
| Timeout de lecture / total client | Attendre des octets, ou borner l’opération entière si le transport possède une limite totale. Ajoutez à l’attente serveur une marge pour connexion, ordonnancement et réponse. La lecture peut mesurer l’inactivité entre blocs plutôt que toute la requête. |
| Timeout idle / lecture upstream / requête des intermédiaires | Toutes les limites de requête active de chaque étape doivent permettre le poll légitime et sa réponse. Le keepalive d’une connexion entre requêtes est une autre limite. |
| Arrêt / échéance de l’appelant | Le budget d’arrêt du worker et l’autorité initiale de l’appelant ou de la requête de lecture restent des limites strictes. Annulez ou terminez dans ces limites ; ne prolongez pas une requête de lecture pour un proxy ou une tentative. |

Vérifiez le calcul du SDK installé. Dans la version Python vérifiée ci-dessous, un poll positif demande au plus 60 secondes au serveur et reçoit au moins cinq secondes de plus par phase HTTP. Le Worker utilise 35 secondes par défaut, ce qui sélectionne normalement 40 secondes pour ces phases. Un intermédiaire limité à 30 secondes de lecture peut donc interrompre un poll légitime. PHP et Rust ont leurs propres valeurs et politiques. Ni la marge Python ni un réglage gRPC keepalive ne sont universels. Consultez les guides [PHP](https://php.durable-workflow.com/), [Python](https://python.durable-workflow.com/), [Rust](https://rust.durable-workflow.com/) et la [référence matching](./polyglot/task-matching-dispatch.md).

Les appels ordinaires du plan de contrôle via `Client` dans PHP SDK **3.2.0** ne fournissent pas d’échéance HTTP totale par défaut ; voir le [défaut vérifié PHP #203](https://github.com/durable-workflow/sdk-php/issues/203). Configurez un client HTTP borné pour ces appels et conservez l’échéance initiale de l’appelant. Le timeout de polling du Worker ne borne pas toutes les requêtes du SDK.

PHP SDK **3.4.0 ou ultérieur** ajoute un **délai total par défaut de 60 secondes** aux requêtes HTTP de contrôle ordinaires du transport propre au SDK ; configurez une valeur finie `requestTimeoutSeconds` d’au moins `0.001` seconde. Ces timeouts du transport propre au SDK portent `reason=request_timeout` et `status=0`. Le SDK fait un seul essai : une mutation expirée peut déjà être acceptée ; inspectez son identité/résultat initial avant de la renvoyer. Les clients/transports injectés gardent leur politique et ne peuvent être combinés à cette option. Cette limite par requête ne remplace pas les délais long-poll du worker, de transfert de payload ou du workflow/appelant. Vérifiez `composer.lock` : ce minimum ne change pas la combinaison sélectionnée. Voir la [configuration HTTP](https://php.durable-workflow.com/getting-started/client-setup/) et l’[acceptation installée 3.4.0](https://github.com/durable-workflow/sdk-php/issues/203#issuecomment-6363909756).

### Exemple vérifié de poll court {#verified-poll-timeout-example}

Un test isolé a utilisé Python SDK **2.9.0**, PHP Server **2.11.0** et Nginx **1.30.5** publiés avec une file vide. Les deux cellules gardent un poll de **3 secondes**, des timeouts HTTPX connect/read/write/pool de **8 secondes** et une limite extérieure de l’appelant de **10 secondes**. Seul le timeout de lecture upstream de Nginx change :

| Réglage de l’intermédiaire | Réponse observée |
| --- | --- |
| `proxy_read_timeout 1s` | Nginx renvoie HTTP **504** après environ une seconde à attendre l’en-tête upstream. Le SDK expose `ServerError`. |
| `proxy_read_timeout 8s` | Le poll silencieux termine après environ trois secondes avec HTTP **200**, `task: null` et `poll_status: empty`. |

Le repli du serveur était volontairement d’une seconde dans les deux cellules ; les trois secondes explicites de la requête s’appliquaient toujours. Les tentatives HTTP étaient limitées à une pour exposer le premier échec. C’est un exemple fonctionnel, pas une mesure de capacité ou de dimensionnement de production. La [vérification de #267](https://github.com/durable-workflow/durable-workflow.github.io/issues/267) conserve les images exactes, requêtes et journaux.

Avec Nginx, appliquez un budget de lecture upstream approprié au location existant des polls des workers. Les huit secondes suivantes appartiennent à cet exemple de poll de trois secondes :

```nginx
proxy_connect_timeout 2s;
proxy_read_timeout 8s;
```

[Nginx mesure `proxy_read_timeout` entre lectures upstream](https://nginx.org/en/docs/http/ngx_http_proxy_module.html#proxy_read_timeout). [HTTPX distingue connexion, lecture, écriture et pool](https://www.python-httpx.org/advanced/timeouts/) ; huit secondes par phase ne forment pas une échéance totale de huit secondes. Gardez une limite extérieure explicite si nécessaire. Les autres proxies et fournisseurs ont d’autres noms et sémantiques. Vérifiez tout le chemin avec le vrai SDK : augmenter un timeout ingress ne corrige pas une limite plus courte ailleurs.

### Diagnostiquer la réponse avant de redémarrer les workers {#diagnose-poll-disconnects}

- **Poll vide normal :** réponse réussie du runtime sans tâche. Dans la version vérifiée, la réponse brute porte `poll_status: empty`. Continuez normalement.
- **Déconnexion intermédiaire :** exception de transport, reset ou 502/504 du proxy avant la fin de l’attente légitime. Corrélez erreur et durée avec les journaux proxy/upstream. Un readiness sain et un succès ultérieur ne prouvent pas que l’intermédiaire est bien configuré.
- **Runtime indisponible :** examinez la raison structurée et le readiness de base de données, cache et admission. Une page HTML de passerelle n’est pas un refus typé du runtime.
- **Refus d’admission d’espace de noms ou de poll :** examinez raison, espace de noms/file et délai de nouvelle tentative, notamment HTTP 429. Augmenter un timeout idle n’ajoute ni capacité ni autorisation.

La reconnexion d’un worker ne prouve pas que la configuration initiale du proxy était saine. Vérifiez la poursuite réelle du polling et des achèvements ; conservez classe d’erreur, file, heure et fréquence si les échecs persistent. Une déconnexion isolée ne justifie pas un redémarrage. Le client Python peut aussi synthétiser `poll_status: timeout` après ses tentatives sur timeout HTTP ; ce seul résultat ne prouve pas qu’une réponse vide du runtime a traversé le proxy. Séparez tentatives de transport, tentatives d’activité, échéances des runs et autorité des requêtes de lecture.

## Budgets de connexions SQL {#sql-connection-budgets}

Établissez un budget de sessions avant d'ajouter des réplicas API ou de faire
coexister anciens et nouveaux processus pendant une
[mise à niveau progressive](/docs/rolling-upgrades). La base peut atteindre sa
limite de connexions alors que du CPU reste disponible. Cette limite est
distincte de la latence d'écriture/commit, de la capacité HTTP et de la
croissance des données conservées.

### Compter chaque processus utilisant SQL {#count-every-sql-owning-process}

Un processus du Server natif 3.x ouvre au plus quatre connexions à la base, et une commande `schema-bootstrap`, `schema-upgrade` ou de reprise en ouvre une de plus pendant son exécution. Prévoyez quatre sessions par réplica natif du Server au nombre maximal de réplicas, y compris tout réplica qu’un déploiement ajoute avant d’en retirer un ancien, plus ces clients :

| Rôle | Ce qu’il faut compter |
| --- | --- |
| Réplicas du Server | Quatre sessions par réplica en cours d’exécution, ancien et nouveau, pendant le plus grand chevauchement prévu. |
| Outils de schéma et d’exploitation | `schema-bootstrap`, `schema-upgrade`, reprise, sauvegardes, supervision et clients SQL interactifs susceptibles de chevaucher le déploiement. Comptez séparément les commandes lancées volontairement en parallèle. |
| Clients et workers SDK | Normalement aucune session directe vers la base du Server, car les SDK Go, PHP, Python, Rust et TypeScript en mode service utilisent HTTP. N’ajoutez des connexions que si votre code d’activité ou un autre code applicatif se connecte réellement à cette base. |

### Exemple prudent de mise à niveau progressive {#a-conservative-rolling-upgrade-example}

Ceci est un exemple de planification, **pas une capacité mesurée**. Supposons une limite de 120 sessions client côté base, dix sessions pour d’autres applications et quinze réservées à l’accès de reprise et d’administration. Il en reste 95 pour ce déploiement.

| Chevauchement maximal | Calcul | Sessions prévues |
| --- | --- | ---: |
| Réplicas du Server, y compris un réplica supplémentaire de déploiement | `(3 + 1) × 4` | 16 |
| Commande de schéma | `1 × 1` | 1 |
| Sauvegarde, supervision et autres outils approuvés | Allocation explicite | 4 |
| **Sous-total du déploiement** | | **21** |
| Marge non allouée du déploiement | `95 − 21` | 74 |

Le pool fixe maintient bas le nombre de sessions du Server natif ; la limite est donc rarement atteinte par le seul nombre de réplicas. Recalculez le budget lorsque vous modifiez le nombre de réplicas, le surplus de déploiement ou les outils qui partagent la base, et n’oubliez pas que les autres applications du même serveur de base comptent dans la même limite. Augmenter `max_connections` impose aussi de revoir la mémoire et la charge de la base.

### Observer et faire respecter le budget {#observe-and-enforce-the-budget}

1. Consignez la limite effective de connexions de la base, les clients externes et l’accès de reprise réservé. Fixez des maxima explicites de réplicas et processus API et le surplus de déploiement. Incluez les générations de réplicas qui se chevauchent et les outils.
2. Sur une copie isolée avec votre image publiée et votre configuration exactes, mesurez les sessions au repos, pendant des polls retenus, lors de l’achèvement d’un vrai travail et pendant un chevauchement borné entre ancien et nouveau. Incluez les sessions inactives et la supervision elle-même. PostgreSQL expose `pg_stat_activity` ; MySQL expose `information_schema.PROCESSLIST`. Utilisez un rôle de supervision correctement restreint et n’exportez ni texte SQL ni payloads.
3. Comparez les sessions observées par utilisateur applicatif et par base à l’allocation déclarée par processus. Un échantillon court valide les hypothèses de cet environnement, pas une limite de saturation ni une garantie pour toute charge.
4. Surveillez la marge de sessions avec les refus de connexion, la latence des transactions et des commits, les attentes de verrous, les requêtes HTTP retenues et la croissance du stockage. La disponibilité seule ne prouve pas qu’un déploiement dispose de capacité libre.
5. Près de la limite, réduisez le surplus ou drainez et retirez un ancien groupe d’API ou de workers avant de démarrer son remplaçant. Gardez l’accès de reprise disponible et n’exécutez les commandes de schéma que dans la fenêtre de mise à niveau planifiée. Si aucun chevauchement sûr n’est possible, utilisez la mise à niveau documentée avec arrêt complet.

Le Server natif refuse de démarrer si des limites d’admission des files de tâches sont définies. `DW_WORKER_LONG_POLL_MAX_CONCURRENT` et `DW_QUERY_TASK_POLL_MAX_CONCURRENT` limitent les polls que chaque nœud garde en attente. Son pool fixe de quatre connexions par processus borne ses sessions SQL ; dimensionnez les emplacements et le nombre de workers SDK selon la concurrence des tâches, et gardez de la capacité pour les achèvements, les heartbeats, les requêtes opérateur et les contrôles de santé.

Prenez comme référence un point d’accès direct et accessible en écriture à la base. Un proxy de connexions doit être qualifié avec la version exacte du Server, le mode de pool et les réglages d’instructions préparées, de limites de transaction, d’état de session et de verrous. La validation PgBouncer publiée ne couvre que PHP Server 2.9.8 ; qualifiez votre version native, la version de PgBouncer et le mode de pool avant de vous fier à un proxy. Avant d’admettre du trafic, laissez le Server natif vérifier son schéma au démarrage via le point d’accès choisi.

`GET /api/ready` exécute une lecture de base avec paramètres liés (`bound_read_query`) et les contrôles de disponibilité configurés ; il laisse explicitement la capacité d’écriture non vérifiée. Une connexion TCP, une migration ou une réponse de disponibilité réussie ne prouve ni chaque opération SQL du workflow ni la capacité de commit. Les réplicas de lecture ne doivent pas remplacer l’écrivain de référence utilisé pour les réclamations et les transitions durables.

## Chart Helm pour Kubernetes {#helm-chart-for-kubernetes}

Le dépôt Server possède les
[sources du chart et consignes de publication](https://github.com/durable-workflow/server/tree/main/k8s/helm/durable-workflow).
Installez le chart publié depuis le registre OCI :

```bash
helm install durable-workflow \
  %%artifact.helmChartRepository%% \
  --version %%artifact.helmChartVersion%% \
  --namespace durable-workflow --create-namespace \
  -f my-values.yaml
```

Le chart exécute le Server natif : un seul Deployment Server, sans worker, ordonnanceur, Job de migration ni Redis. Le fichier de valeurs doit désigner une base externe MySQL, MariaDB ou PostgreSQL, fournir `DW_AUTH_TOKEN` et les jetons par rôle via des Kubernetes Secrets existants et configurer ingress/TLS pour votre environnement. Le chart refuse de générer les manifestes sans le `DW_AUTH_TOKEN` partagé et refuse SQLite. Une installation native exécute un seul réplica par défaut ; plusieurs réplicas, ou l’autoscaling, exigent que `native.storage.existingClaim` désigne un volume ReadWriteMany pour les objets de payload externes. Le chart ne crée ni persistance ni infrastructure gérée par le fournisseur. Fixez l’image Server par digest pour un déploiement reproductible.

Le chart 6.0.0 a supprimé le runtime PHP 2.x. `runtime: php` et les tags d’image 2.x refusent le rendu, et une mise à niveau avec `runtime` vide refuse une version qui exécute encore PHP. Une version qui exécute déjà le natif passe à 6.0.0 en retirant `runtime` de ses valeurs ou en le définissant à `native`. Une version qui exécute encore PHP reste sur le chart 5.x (5.12.0 est le dernier chart avec `runtime: php`) jusqu’à son passage au natif : suivez le [guide de migration de PHP vers le natif](./polyglot/server.md) et le [runbook de reprise native](%%artifact.serverTakeoverRunbookUrl%%), définissez `runtime: native`, puis passez au chart 6.0.0. Consultez les [notes du chart 6.0.0](%%artifact.helmChartUpgradeUrl%%#chart-600--server-3530-native).

Le chart 1.1.0 change l’image par défaut de Server 3.0.5 à 3.3.2, ce qui nécessite la [mise à niveau du schéma natif](#native-schema-upgrade-3-0-to-3-3) de 8 à 11. Un `helm upgrade` ordinaire depuis le chart 1.0.x ne change que l’image, et les nouveaux pods refusent de démarrer avec `native_schema_upgrade_required`. Suivez les [étapes Chart 1.1.0 / Server 3.3.2](%%artifact.helmChartUpgradeUrl%%#chart-110--server-332-native) du chart : ramenez le Server à zéro réplica avec l’autoscaling désactivé, sauvegardez la base, puis passez au chart 1.1.0 avec `native.schemaUpgrade.enabled=true`. Son hook `pre-upgrade` exécute `schema-upgrade` une fois avant le démarrage des nouveaux pods, et seulement si le `lookup` de Helm montre que tous les Servers sont arrêtés. Les rendus Argo CD, Flux et `helm template` refusent le hook ; utilisez plutôt le Job manuel du README du chart. Un `helm rollback` vers une révision du chart 1.0.x ne rétablit pas le Server, car 3.0.x refuse la base mise à niveau : restaurez plutôt la sauvegarde.

Le chart 1.2.0 passe l'image par défaut à Server 3.4.0 sans changement de schéma : depuis le chart 1.1.0, un simple `helm upgrade` suffit. Les pods native reçoivent aussi une pause `preStop` (`native.preStopSleepSeconds`, 5 par défaut) et un délai de grâce de terminaison de 70 secondes. Le chart 1.3.0 passe l'image par défaut à Server 3.5.0, qui nécessite la [mise à niveau du schéma de 11 à 12](#native-schema-upgrade-3-5) : réduisez le Server à zéro, sauvegardez la base, lancez `helm upgrade` avec `native.schemaUpgrade.enabled=true` (ou le Job manuel), puis remontez le nombre de réplicas. Voir les [notes Chart 1.3.0 / Server 3.5.0](%%artifact.helmChartUpgradeUrl%%#chart-130--server-350-native) du chart. Revenir au chart 1.2.0 implique de restaurer cette sauvegarde. Le chart 1.4.0 fait passer l'image par défaut à Server 3.6.0 sans changement de schéma : un simple `helm upgrade` depuis le chart 1.3.0 suffit, et revenir à 1.3.0 n'est qu'un changement d'image. Voir les [notes Chart 1.4.0 / Server 3.6.0](%%artifact.helmChartUpgradeUrl%%#chart-140--server-360-native) du chart. Le chart 1.5.0 fait passer l'image par défaut à Server 3.7.0. Sur MySQL, il nécessite la [mise à niveau du schéma de 12 à 13](#native-schema-upgrade-3-7) : réduisez le Server à zéro, sauvegardez la base, lancez `helm upgrade` avec `native.schemaUpgrade.enabled=true` (ou le Job manuel), puis remontez le nombre de réplicas. Revenir au chart 1.4.0 sur MySQL implique de restaurer cette sauvegarde. Sur MariaDB et PostgreSQL, un simple `helm upgrade` suffit, et revenir en arrière n'est qu'un changement d'image. Voir les [notes Chart 1.5.0 / Server 3.7.0](%%artifact.helmChartUpgradeUrl%%#chart-150--server-370-native) du chart. Le chart 1.6.0 fait passer l'image par défaut à Server 3.8.0, qui nécessite la [mise à niveau du schéma](#native-schema-upgrade-3-8) sur chaque backend : réduisez le Server à zéro, sauvegardez la base, lancez `helm upgrade` avec `native.schemaUpgrade.enabled=true` (ou le Job manuel), puis remontez le nombre de réplicas. Revenir au chart 1.5.0 implique de restaurer cette sauvegarde. Le chart épingle l'image par tag. Pour les installations soumises au contrôle des changements, définissez aussi `image.digest` sur l'index multi-architecture de 3.8.0, `sha256:7988a23525d9e50e997a9f6f02e801300ed4f626de3cf6977033657ae7e9f58e`, vers lequel `durableworkflow/server:3.8.0` et `ghcr.io/durable-workflow/server:3.8.0` se résolvent tous deux. Voir les [notes Chart 1.6.0 / Server 3.8.0](%%artifact.helmChartUpgradeUrl%%#chart-160--server-380-native) du chart.

### Choisir une version du chart {#helm-chart-selection}

Chaque version du chart enregistre l’image Server testée dans l’`appVersion` de `Chart.yaml` ; chart et Server ont des numéros de version indépendants. La [combinaison compatible sélectionnée](./compatibility.md#last-qualified-reproducible-tuple) associe le chart **%%artifact.helmChartVersion%%** à Server **%%artifact.helmChartAppVersion%%**, depuis les mêmes métadonnées que le tableau et la commande d’installation. La [vérification OCI/du paquet publié](%%artifact.helmChartQualificationUrl%%) confirme cette paire, pas une nouvelle installation Kubernetes.

Pour une autre version du Server, examinez le `Chart.yaml` du chart publié candidat (la [source du chart sélectionné](%%artifact.helmChartSourceUrl%%) sert d’exemple) et choisissez une version exacte dont l’`appVersion` correspond au Server voulu. Lisez les [notes UPGRADING](%%artifact.helmChartUpgradeUrl%%) de la version sélectionnée, pour chaque version de chart traversée. Ne déduisez pas la version du chart de celle du Server et ne choisissez pas un chart non publié depuis le code actuel.

Remplacer `image.tag` change l’image sans changer l’`appVersion` enregistré du chart. Cela crée une combinaison personnalisée jusqu’à sa propre qualification des manifestes rendus, du bootstrap, du déploiement et du runtime. Incluez les sauvegardes habituelles et les limites de retour arrière dans le plan de mise à niveau ; un rendu réussi ne prouve pas que le déploiement fonctionne.

L’historique publié contient une exception : le chart 0.2.2 a franchi une version mineure du Server sous un numéro patch du chart. La [correction publiée ultérieure](https://github.com/durable-workflow/server/blob/2.11.0/k8s/helm/durable-workflow/docs/UPGRADING.md#chart-022--server-210) reconnaît cette exception et reprend la politique annoncée de versions mineures. Les versions historiques restent inchangées ; cette note ne sélectionne pas la combinaison Server/chart ultérieure.

## Exécuter des workers SDK sur Kubernetes {#sdk-workers-on-kubernetes}

Déployez les workers de votre application séparément du Server. Construisez une image contenant vos handlers Go, PHP, Python, Rust ou TypeScript enregistrés et les dépendances SDK verrouillées. Utilisez un entrypoint en forme exec pour que le processus du worker reçoive `SIGTERM`. Remplacez l’image ci-dessous par le digest immuable de ce build.

Pour les workers du même cluster, utilisez le nom, le namespace et le port réels du Service du Server. La release Helm de la commande d’installation ci-dessus, `durable-workflow` dans le namespace `durable-workflow`, sert `http://durable-workflow-server.durable-workflow.svc.cluster.local:8080` ; un autre nom de release change le nom du Service. Les workers hors du cluster ont besoin de l’URL HTTPS joignable de l’ingress ou du répartiteur de charge, avec une vérification normale des certificats. Alignez les budgets de long poll et de transport sur [les recommandations de timeout](#worker-long-poll-timeout-budgets).

Créez un Secret dans l’espace de noms Kubernetes du Pod worker à partir de son identifiant d’accès existant. Gardez le jeton hors du manifeste et de l’image. L’espace de noms du Server constitue une frontière du produit distincte de l’espace de noms Kubernetes.

```bash
kubectl -n durable-workflow create secret generic orders-worker-auth --from-literal=token="$DW_WORKER_TOKEN"
```

Enregistrez ceci dans `orders-worker.yaml`. L’URL du Server, l’espace de noms, la file de tâches et le jeton utilisent les [noms de variables d’environnement communs à tous les SDK](./polyglot/sdk-environment.md). `Client.from_env()` en Python et les intégrations de framework les lisent directement. Sinon, votre entrypoint les transmet au client SDK et au Worker. Attribuez à chaque processus actif son propre worker ID et enregistrez les gestionnaires de la file configurée.

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: orders-worker
  namespace: durable-workflow
spec:
  replicas: 2
  selector:
    matchLabels:
      app: orders-worker
  strategy:
    type: RollingUpdate
    rollingUpdate:
      maxUnavailable: 0
      maxSurge: 1
  template:
    metadata:
      labels:
        app: orders-worker
    spec:
      automountServiceAccountToken: false
      terminationGracePeriodSeconds: 75
      containers:
        - name: worker
          image: registry.example.com/acme/orders-worker:release-id
          env:
            - name: DURABLE_WORKFLOW_SERVER_URL
              value: http://durable-workflow-server.durable-workflow.svc.cluster.local:8080
            - name: DURABLE_WORKFLOW_NAMESPACE
              value: default
            - name: DURABLE_WORKFLOW_TASK_QUEUE
              value: orders
            - name: DURABLE_WORKFLOW_WORKER_ID
              valueFrom:
                fieldRef:
                  fieldPath: metadata.uid
            - name: DURABLE_WORKFLOW_WORKER_TOKEN
              valueFrom:
                secretKeyRef:
                  name: orders-worker-auth
                  key: token
          resources:
            requests:
              cpu: 100m
              memory: 128Mi
            limits:
              cpu: "1"
              memory: 512Mi
```

Appliquez le Deployment et attendez son déploiement :

```bash
kubectl apply -f orders-worker.yaml
kubectl -n durable-workflow rollout status deployment/orders-worker
```

Les nombres de réplicas et les ressources sont des exemples de départ, pas des garanties de capacité. Ajustez-les selon la durée réelle des tâches, la mémoire, les limites des services en aval et les [budgets d’admission des workers](./polyglot/task-queue-admission.md). La disponibilité d’un Deployment ne prouve ni l’enregistrement du SDK ni un travail utile. Vérifiez des enregistrements récents ainsi que la build et la file attendues, puis démarrez et terminez un workflow représentatif. Exécuter un worker SDK sur Kubernetes ne lui fournit pas automatiquement un endpoint HTTP de santé. Utilisez une sonde propre à l’application si elle existe et non la santé du Server comme sonde de vie du worker.

### Faire démarrer les workers SDK depuis zéro réplique {#sdk-workers-from-zero}

À partir du Server natif 3.14.0, un Deployment de workers peut démarrer depuis zéro réplique. Vérifiez que `/api/cluster/info` annonce `capabilities.prometheus_text_metrics`. Fournissez à Prometheus un jeton de collecte dédié en lecture seule avec `DW_METRICS_TOKEN`, issu d’un Secret Kubernetes. Collectez `/metrics?namespace=default` et appliquez un `ScaledObject` KEDA à votre Deployment de workers SDK. Configurez `minReplicaCount: 0`, `activationThreshold: "0"` et un seuil adapté au nombre de tâches simultanées par réplique. [Manifestes pour Prometheus et KEDA](https://github.com/durable-workflow/server/tree/3.19.0/k8s/helm/examples/autoscaling)

```promql
(
  sum(dw_task_queue_dispatchable_tasks{namespace="default",task_queue="orders"})
  + sum(dw_task_queue_leased_tasks{namespace="default",task_queue="orders"})
)
or (vector(0) and on() up{job="durable-workflow-server"} == 1)
```

La requête s’appuie sur une cible de collecte saine pour ce namespace et renvoie zéro lorsque la file est vide. Adaptez le namespace, la file de tâches et le sélecteur `up` au déploiement. Les tâches assorties d’un bail maintiennent les workers actifs. Les activités mises en pause attendent la reprise de la distribution. Vérifiez les tâches en attente de la cohorte avant de réduire le nombre de workers d’un build. [Guide du déploiement par build ID](./polyglot/worker-build-id-rollout.md#pending-workflow-tasks-by-cohort)

### Transmettre SIGTERM et attendre le nettoyage {#sdk-worker-pod-shutdown}

| SDK | Arrêt du processus worker |
| --- | --- |
| Go | Passez à `Worker.Run(ctx)` un contexte issu de `signal.NotifyContext(ctx, syscall.SIGTERM)` et attendez son retour. Le worker cesse le poll, accorde aux activités en cours `ShutdownTimeout` (20 secondes par défaut) avant de les annuler avec `worker.ErrWorkerShutdown`, attend leurs rapports, puis se désinscrit. Voir le [worker du SDK Go](/docs/polyglot/go/#worker). |
| PHP | Utilisez la boucle gérée `Worker::run()` avec `pcntl` installé. Son gestionnaire de signal demande l’arrêt ; la tâche synchrone active atteint ensuite une limite avant le nettoyage et la désinscription gérés. Une boucle personnalisée autour de `tick()` ne fournit pas ce cycle de vie. Voir l’[arrêt gracieux PHP](https://php.durable-workflow.com/operate/graceful-shutdown/). |
| Python | Reliez `SIGTERM` au chemin d’arrêt du même Worker et attendez à la fois `Worker.stop()` et sa tâche d’exécution. Définissez explicitement `shutdown_timeout`. Le travail accepté partage cette échéance de drainage. Annuler un await ne peut pas arrêter de force un thread synchrone actif ; un arrêt non confirmé reste une erreur. Utilisez l’[exemple de processus séparés avec gestion des signaux](https://python.durable-workflow.com/guides/separate-workers/) et le [contrat de cycle de vie](https://python.durable-workflow.com/reference/worker/). |
| Rust | Passez à `Worker::run_until(...)` un future qui se résout sur Unix `SIGTERM` et attendez son résultat. Un future limité à Ctrl-C ne gère pas le signal de terminaison du Pod. Les gestionnaires asynchrones doivent rendre la main ; bornez séparément le travail bloquant. Voir [Worker::run_until](https://rust.durable-workflow.com/durable_workflow/struct.Worker.html#method.run_until). |
| TypeScript | Passez à `worker.run({ signal })` un `AbortSignal` qui s’interrompt sur `SIGTERM` et attendez son résultat. Le worker cesse le poll, accorde aux activités en cours `activityShutdownGraceMs` (10 secondes par défaut) avant que leur `ctx.signal` ne s’interrompe avec `worker_shutdown`, puis se désinscrit. Voir le [worker du SDK TypeScript](/docs/polyglot/typescript/#worker). |

Prévoyez dans `terminationGracePeriodSeconds` assez de temps pour le poll, l’arrêt du travail accepté et le nettoyage HTTP, des sessions et de l’enregistrement du SDK installé. Comparez les 75 secondes de l’exemple aux limites réelles de votre application. Kubernetes compte tout hook `preStop` dans ce même délai de grâce et force l’arrêt des processus restants à son expiration. Un hook qui dort seulement ne demande pas au SDK de drainer le travail et ne prolonge pas son échéance. Voir le [déroulement de la terminaison d’un Pod Kubernetes](https://kubernetes.io/docs/concepts/workloads/pods/pod-lifecycle/#pod-termination-flow).

Répétez la terminaison au repos et pendant un travail de durée bornée. Traitez une erreur de nettoyage, un enregistrement conservé ou un arrêt forcé comme un arrêt incomplet. Un worker de remplacement poursuit le travail durable selon les baux, tentatives et échéances enregistrés. Une activité interrompue par l’arrêt a consommé une tentative : sans [politique de relance](./polyglot/activity-options.md#default-attempts), elle échoue. Arrêter un Pod n’annule pas un workflow et ne défait pas un effet externe. Avant de changer de build, suivez le [déploiement par build ID du worker](./polyglot/worker-build-id-rollout.md) et conservez ses contrôles de compatibilité, de relecture et de retour arrière.

## Haute disponibilité et basculement monorégion {#single-region-high-availability-and-failover}

Le basculement HA monorégion est aujourd’hui un contrat candidat **non vérifié et accompagné**, fondé sur la forme petit cluster et sur le chart Helm. Il vise les modes de panne que le moteur est conçu pour surmonter **au sein d’une région** : basculement de la base gérée (RDS Multi-AZ, basculement de cluster Aurora, Cloud SQL HA, promotion Patroni, etc.), perte d’un nœud API, perte d’un worker et redémarrage de tous les nœuds API. La reprise actif/passif entre régions est une autre évaluation accompagnée ; voir [Multirégion actif/passif](#activepassive-multi-region) ci-dessous.

Le contrat prévu — comportement du moteur, règles de disponibilité, cibles de reprise par événement, règles anti split-brain et test d’acceptation de la répétition — se trouve dans la bibliothèque workflow sous [`docs/deployment/ha-failover.md`](https://github.com/durable-workflow/workflow/blob/main/docs/deployment/ha-failover.md) et dans le serveur autonome sous [`docs/ha-failover-validation.md`](https://github.com/durable-workflow/server/blob/main/docs/ha-failover-validation.md). Cette section en est la face publique.

### État des preuves de publication {#release-evidence-status}

Aucun résultat réussi de publication exacte n’est lié pour une version publique du serveur. Le dépôt Server publie un exécuteur de répétition natif, et sa CI l’exécute sur des images publiées, mais aucun résultat n’est encore lié ici comme preuve de publication. Le `GET /api/cluster/info` natif indique `single_region_failover_contract: false`. Ne considérez ni la présence de l’exécuteur, ni son manifeste de scénarios, ni une répétition propre à un déploiement comme la preuve que l’image publiée a passé la matrice complète. La HA monorégion reste donc accompagnée.

La formulation autonome n’est autorisée qu’après qu’une exécution sans code source a utilisé la version de serveur exacte documentée pour l’image, l’exécuteur et la topologie Compose, et publié un `single-region-failover-result.json` avec `outcome: "pass"`, `runner_blocked: false`, chaque entrée de `phase_outcomes` à `status: "pass"`, tous les verdicts de limites de reprise réussis et des preuves pour chaque scénario requis du [manifeste public des scénarios de basculement monorégion](/platform-conformance/single-region-failover-scenarios.json). Ce résultat public réussi doit être lié depuis cette section et nommer la même image de serveur que `%%artifact.serverDockerHubImage%%`. Tant que toutes ces conditions ne sont pas remplies, les limites de reprise ci-dessous sont des cibles d’évaluation et non des affirmations de validation de l’image publiée.

### Topologie candidate {#candidate-topology}

Le contrat HA prévu s’applique lorsque le déploiement correspond à la forme petit cluster ou au chart Helm et que l’opérateur respecte trois règles :

- **Toujours un seul point d’accès en écriture à la base de workflow.** Le basculement géré (RDS Multi-AZ, basculement de cluster Aurora, Cloud SQL HA, Patroni, etc.) est autorisé à condition que l’ancien primaire soit isolé — révocation de l’utilisateur d’écriture, rétrogradation avec `read_only=on`, coupure de la réplication ou restauration depuis un instantané sain connu — avant de pouvoir se reconnecter. Un proxy de connexions doit préserver la sémantique de base utilisée par le Server et être qualifié avec la publication exacte pour son mode et ses réglages. Voir [Budgets de connexions SQL](#sql-connection-budgets).
- **Un seul volume de payload partagé.** Chaque réplica monte le même stockage pour les objets de payload externes, et son point de reprise suit celui de la base.
- **Tous les réplicas exécutent la même version.** Chaque réplica exécute l’API et ses passes de maintenance ; il n’y a pas d’ordonnanceur séparé à maintenir en instance unique, et la base empêche une planification de se déclencher deux fois lorsque plusieurs réplicas exécutent la maintenance.

### Comportements et cibles de reprise par événement {#per-event-behavior-and-recovery-targets}

Le contrat moteur prévu définit des cibles de reprise bornées pour chaque classe d’événement. Ce ne sont pas des garanties pour l’image publiée tant que le contrôle des preuves est fermé. Le temps de reprise observé par l’opérateur est la cible du moteur plus la latence de promotion propre au service géré.

| Événement | Comportement candidat du moteur | Cible de reprise (une fois le substrat ou le nœud revenu) |
| --- | --- | --- |
| Basculement de la base gérée | Les écritures échouent et ne sont pas mises en tampon silencieusement. Les lectures échouent. `/api/ready` échoue sur chaque nœud API. Aucun travail validé n’est perdu. | Une reconnexion du pool de connexions, plus un cycle `task_repair` (3 s par défaut), plus un timeout de long poll (30 s par défaut, 60 s au maximum) pour les pollers en cours. |
| Perte d’un nœud API (1 sur N) | Le répartiteur retire le nœud défaillant dans son intervalle de disponibilité. Les requêtes en cours vers ce nœud échouent au répartiteur et le client les relance. | Intervalle de disponibilité du répartiteur (contrôlé par l’opérateur, typiquement 5 à 10 s). |
| Perte d’un worker | Les tâches détenues par le worker défaillant sont suspendues jusqu’à l’expiration de leur bail. Les tâches de workflow sont alors proposées de nouveau, et les activités obtiennent une autre tentative si leur [politique de relance](./polyglot/activity-options.md#default-attempts) le permet. Les autres workers continuent de réclamer leurs propres tâches. | Expiration du bail (5 min pour les tâches d’activité), plus un cycle `task_repair`. |
| Redémarrage de tous les nœuds API | Les déclenchements de planifications, l’application des timeouts d’activité et la purge de l’historique sont suspendus tant qu’aucun nœud ne tourne. Ils reprennent depuis l’état durable dès qu’un nœud revient, et une planification conserve son nombre exact d’exécutions. | Latence de redémarrage de l’orchestrateur, plus un cycle de maintenance. |

### Répartiteur, disponibilité et transfert du trafic {#load-balancer-readiness-and-traffic-shift-rules}

Le répartiteur placé devant les nœuds API est le seul point de décision pour l’admission du trafic pendant un basculement :

- Branchez le répartiteur sur **`GET /api/ready`**, et pas seulement sur `/api/health`. `/api/health` prouve seulement que le processus sert HTTP ; `/api/ready` rend compte de la connectivité à la base et des contrôles de disponibilité configurés. Il n’exerce pas chaque opération SQL du workflow et ne vérifie pas la capacité d’écriture. Pendant une panne de la base, `/api/ready` échoue correctement sur chaque nœud — le répartiteur DOIT tolérer cet état où tous sont hors service au lieu de revenir à une liste obsolète de « dernier état sain connu ».
- Utilisez un intervalle de contrôle de 5 à 10 secondes et un seuil de retrait de 2 à 3 échecs consécutifs.
- N’exigez pas de sessions persistantes ; le test de fumée du petit cluster prouve qu’un worker externe peut interroger via `server-a` et terminer via `server-b`.

Après la reprise du substrat, la séquence de vérification recommandée consiste à attendre que `/api/ready` renvoie 200 sur au moins un nœud, interroger `/api/cluster/info` via le répartiteur avec un jeton administrateur pour confirmer l’identité du build, émettre `POST /api/worker/register` pour un worker de test via le point d’accès réparti, puis reprendre le trafic externe.

### Répéter avec les artefacts exacts {#run-the-exact-artifact-rehearsal}

La répétition native du dépôt Server exerce la matrice de pannes sans construire de code produit depuis un checkout. Sa topologie Compose exécute deux nœuds API natifs derrière un point d’accès nginx, sur une base MySQL. L’exécuteur et la topologie Compose doivent provenir du même tag de publication que l’image du serveur ; ne combinez pas un checkout mobile de la branche par défaut avec une image arbitraire. Sur un hôte propre avec Docker Engine, Docker Compose v2, Docker Buildx, Python 3.11 ou plus récent, une GitHub CLI prenant en charge `gh attestation verify` et un accès aux registres publics, exécutez :

<!-- docs-example id="single-region-failover-exact-release" -->
```bash
export DW_SERVER_RELEASE=%%artifact.serverGitTag%%
git clone --depth 1 --single-branch --branch "$DW_SERVER_RELEASE" \
  https://github.com/durable-workflow/server.git "server-$DW_SERVER_RELEASE"
cd "server-$DW_SERVER_RELEASE"
export DW_SERVER_IMAGE="durableworkflow/server:%%artifact.serverVersion%%"
scripts/conformance/single-region-failover-published-artifacts.sh \
  --result-dir ./failover-result
```

L’exécuteur exige un tag ou un digest public concret du serveur, vérifie la provenance signée de l’image par rapport au tag de publication, télécharge chaque image auxiliaire, résout toutes les images d’exécution en digests de dépôt et refuse les sections build de Compose, les montages du code source produit, les références de serveur locales ou mobiles et les images PHP Server 2.x.

Le `single-region-failover-result.json` produit utilise le schéma `durable-workflow.v2.single-region-failover.result`. Il consigne les versions exactes des artefacts et des outils, la topologie normalisée, les transitions de disponibilité, les temps de reprise mesurés et les verdicts de limites, les identités de workflow, d’exécution, de tâche et de planification, ainsi que les assertions de doublons et de pertes pour l’achèvement inter-nœuds, la perte d’un nœud API, l’interruption de la base, la perte du bail d’un worker et la continuité des planifications après le redémarrage de tous les nœuds API.

Un résultat ne valide l’interruption et la reprise visibles par le moteur pour l’image publiée que s’il passe le contrôle des preuves de publication ci-dessus. Un résultat en échec, partiel ou bloqué par l’exécuteur est une preuve de diagnostic, pas une validation. Même une référence réussie ne transforme pas le redémarrage d’un conteneur MySQL local en preuve du mécanisme de promotion d’un fournisseur cloud. Conservez les preuves propres au fournisseur sur la promotion, l’isolement, le RPO et le temps écoulé à côté du résultat de référence avant de revendiquer la HA d’un service géré.

### Compléments au dossier de reprise {#recovery-packet-additions}

Un déploiement petit cluster ou Helm qui revendique ce contrat DOIT compléter son dossier de reprise (selon l’[Operator Operating Envelope](/docs/operator-operating-envelope)) par des preuves de répétition pour chaque classe d’événement :

- un basculement de la base gérée qui se termine sans perte d’écriture validée et dans le temps de reprise borné ci-dessus ;
- une perte de nœud API absorbée par le répartiteur dans l’intervalle de disponibilité configuré, sans perte d’écriture validée ;
- une perte de worker qui conserve l’exécution durable jusqu’à l’expiration du bail, la réclame après la limite de réparation configurée et la termine exactement une fois ;
- un redémarrage de tous les nœuds API qui ne produit aucun déclenchement de planification en double et ne laisse aucune planification non évaluée au-delà de son `next_fire_at` plus un cycle.

Tant que le contrôle des preuves de publication est fermé, tout déploiement reste accompagné même si sa propre répétition réussit. Une fois qu’un résultat public dont toutes les phases réussissent a ouvert le contrôle, un déploiement ne devient autonome sous ce contrat que lorsque ses preuves de répétition propres à l’environnement sont consignées dans le dossier de reprise de l’opérateur et renouvelées au rythme publié par l’Operator Operating Envelope.

### Limite des revendications HA {#boundary-against-unsupported-ha-claims}

Le contrat HA monorégion est volontairement étroit. Les éléments suivants restent **hors périmètre** et exigent toujours une conception accompagnée ; la topologie elle-même fait partie du risque produit :

- les topologies de base actif/actif à plusieurs écrivains ;
- le multirégion actif/passif et le basculement régional automatique ou sans intervention pour les topologies auto-hébergées (la [section suivante](#activepassive-multi-region) conserve le guide d’évaluation) ;
- la réplication synchrone de base entre régions (RPO=0) ;
- les files de tâches épinglées à une région et imposées par le moteur comme axe de routage ;
- la validation Kubernetes managé propre à chaque fournisseur au-delà du contrat de packaging du chart publié ;
- les promesses de SLA générales de type « cinq neuf » ou « zéro interruption » au-delà des temps de reprise bornés ci-dessus.

Le contrat est une *reprise bornée sur des événements nommés*, et non une promesse de disponibilité qui dépend des choix de base, de réseau et d’orchestrateur de l’opérateur. Le langage commercial ou de SLA des déploiements auto-hébergés NE DOIT PAS franchir cette limite sans validation dédiée.

## Multirégion actif/passif {#activepassive-multi-region}

Le multirégion actif/passif est un **guide d’évaluation accompagné**, et non un contrat autonome éprouvé dans l’enveloppe d’exploitation prise en charge. Utilisez cette section pour revoir une architecture candidate et préparer avec l’assistance une répétition propre à votre environnement avant de vous y fier en production. Chaque région part toujours d’une voie documentée mononœud, petit cluster ou chart Helm, mais ces contrats monorégion n’établissent ni la réplication entre régions, ni le basculement, ni le retour, ni le RPO, ni le RTO, ni le comportement en split-brain. Le contenu de conception plus détaillé — autorité des données, hypothèses de réplication, comportement des namespaces, des files de tâches et des workers, runbook de basculement et de retour, isolement et compromis de cohérence et de latence — se trouve dans la bibliothèque workflow sous [`docs/deployment/multi-region.md`](https://github.com/durable-workflow/workflow/blob/main/docs/deployment/multi-region.md) et dans le serveur autonome sous [`docs/multi-region-validation.md`](https://github.com/durable-workflow/server/blob/main/docs/multi-region-validation.md). Aucune répétition multirégion native n’a encore été publiée.

La forme candidate à évaluer :

- Une **région active** qui exécute le contrat validé mononœud ou petit cluster : réplicas natifs du Server derrière un répartiteur, MySQL ou PostgreSQL externe partagé comme base durable en écriture, le volume de payload partagé et des workers externes.
- Une **région de secours** avec un secours répliqué de manière asynchrone de la base de workflow et du volume de payload, aucun Server en cours d’exécution, et zéro ou plusieurs conteneurs Server et workers préparés qui restent arrêtés jusqu’à la promotion.
- Un **basculement régional** qui est un travail explicite de l’opérateur : arrêter le trafic d’écriture vers la région défaillante, confirmer l’état de la réplication par rapport au RPO publié, promouvoir la base de secours, exécuter sur le nouveau primaire tout `schema-upgrade` requis par la version, démarrer les réplicas du Server dans la nouvelle région active, basculer les points d’accès des workers, basculer le trafic externe et reconstruire les projections dérivées. Il n’existe aucun basculement automatique entre régions.
- Un **retour** qui exécute la même séquence en sens inverse une fois la région d’origine rétablie, le primaire récupéré étant isolé (révocation de l’utilisateur d’écriture, rétrogradation avec `read_only=on`, coupure de la réplication ou restauration depuis un instantané sain connu) avant de se reconnecter comme secours.

Autorité des données et hypothèses de réplication :

- La base de workflow est l’unique source de vérité durable et elle est liée à une région : à tout moment, exactement une région y écrit. La base de la région de secours est un réplica en lecture jusqu’à la promotion. L’objectif de point de reprise (RPO) est le retard de la réplication asynchrone ; l’objectif de temps de reprise (RTO) est le temps d’exécution du runbook de l’opérateur.
- Les objets de payload externes résident sur le volume de payload de la région. Répliquez-le avec la base et traitez un objet de payload manquant après la promotion comme une perte de données dans le RPO.
- La visibilité est servie par la base de la région active. On promeut d’abord, on lit ensuite.

Comportement des namespaces, des files de tâches et de l’enregistrement des workers :

- Les namespaces et les files de tâches sont stockés dans la base de workflow et survivent à la promotion exactement tels qu’ils étaient au dernier commit répliqué. Le moteur ne les partitionne pas par région.
- Les workers de la nouvelle région active s’enregistrent auprès du point d’accès API local après la promotion. Les enregistrements existants de la région défaillante restent dans la base et expirent par la voie normale d’expiration des workers.
- Les déploiements par identifiant de build et l’état du cycle de vie des déploiements survivent au basculement car ils résident dans la base de workflow.

Compromis de cohérence et de latence en régime normal :

- Les démarrages de workflow, les signaux et les mises à jour sont validés sur la base de la région active ; leur latence est la latence de commit de cette région, et ils sont refusés pendant le retrait de l’autorité lors d’un basculement.
- La livraison des tâches de workflow et d’activité suit le contrat monorégion au sein de la région active.
- Les planifications se déclenchent depuis les réplicas du Server de la région active et sont suspendues tant qu’aucun réplica ne tourne ; les déclenchements reprennent à partir des lignes de planification durables après la promotion.
- Les lectures de visibilité sont read-after-write uniquement au sein de la région active ; le moteur n’offre ni read-your-writes entre régions ni RPO=0.

La limite de reprise après sinistre est explicite : cette conception candidate ne remplace ni les sauvegardes ni les preuves. Le dossier de reprise documenté dans l’[Operator Operating Envelope](/docs/operator-operating-envelope) reste requis, complété par le SLO de retard de réplication, la latence du runbook de promotion, la date de la dernière répétition de basculement réussie et la procédure d’isolement du primaire récupéré.

Pour les déploiements auto-hébergés, le multirégion actif/passif et actif/actif, le basculement régional automatique, la réplication synchrone entre régions (RPO=0), la visibilité active entre régions et les files de tâches épinglées à une région comme axe de routage imposé par le moteur restent [accompagnés](/docs/support), car la topologie elle-même fait partie du risque produit.

## Contrat de disponibilité {#readiness-contract}

Utilisez santé et disponibilité ensemble :

- `GET /api/health` prouve que le processus sert HTTP.
- `GET /api/ready` rapporte les contrôles de dépendances configurés, dont la
  connectivité, les migrations et la disponibilité de l'espace de noms par
  défaut. Il ne prouve ni chaque opération SQL de workflow ni la capacité
  d'écriture disponible.
- `GET /api/cluster/info` prouve qu'un client authentifié découvre identité du
  build, protocoles du plan de contrôle et worker, codecs et capacités serveur.
- `POST /api/worker/register` prouve l'authentification worker dans l'espace de
  noms et la file attendus.

Ne transférez pas le trafic sur la seule base de `/api/health`.
