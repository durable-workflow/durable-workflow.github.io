---
sidebar_position: 2
title: Server
description: Déployez et configurez Durable Workflow Server autonome, ses workers, sa conservation et ses vérifications de santé.
tags:
  - server
  - control-plane
  - operations
  - polyglot
keywords:
  - serveur Durable Workflow
  - serveur autonome
  - API du plan de contrôle
  - workflows polyglottes
---

# Server {#server}

Le Server Durable Workflow publié est un service autonome d’orchestration de workflows. Server 3.x est une implémentation native (Rust) qui s’exécute en un seul processus et expose un plan de contrôle HTTP+JSON et un protocole worker indépendants du langage. Le langage d’implémentation n’impose rien au langage de votre application. PHP Server 2.x, qui exécutait le moteur PHP intégré derrière cette frontière, est figé à la version 2.11.8 et ne recevra plus de nouvelles versions.

:::note Installations PHP Server 2.x existantes

Le dépôt Server ne fournit ni ne documente plus de voie d’installation PHP 2.x ; les nouveaux déploiements utilisent le Server natif via [`docker-compose.published.yml`](%%artifact.serverComposeSourceUrl%%) ou le [chart Helm](/docs/deployment#helm-chart-for-kubernetes).
Les installations PHP 2.x existantes peuvent passer au natif avec `upgrade-takeover` en suivant le [runbook de reprise native](%%artifact.serverTakeoverRunbookUrl%%).
La reprise est qualifiée sur l'image publiée 3.0.4 (arm64) pour les bases écrites par PHP 2.11.8 sur SQLite, MySQL 8.0 et PostgreSQL 17. MariaDB, amd64 et les bases issues d'autres versions de PHP (schémas 2.8.0–2.11.8) ne sont couverts que par la CI sur des builds depuis les sources. La reprise est à sens unique et exige une sauvegarde préalable ; PHP doit être arrêté. Elle refuse les bases et les états qu'elle ne peut pas reprendre ; les [tableaux de refus](%%artifact.serverTakeoverRunbookUrl%%#refusals) du runbook énumèrent chaque cas. Entraînez-vous d'abord sur une copie restaurée de votre sauvegarde. Aucun retour vers PHP n'est possible après la reprise, et il est prévu de déprécier la reprise dans la série 3.1.x.
La configuration marquée PHP 2.x ci-dessous ne s’applique pas au Server natif.

:::

## Sécurité de PHP Server retiré {#retired-php-server-security}

:::warning Retiré et non corrigé

PHP Server 2.11.8 est retiré et reste non corrigé pour les avis Laravel de novembre. Son image publiée contient Laravel 13.34.0. Mettre à jour les dépendances Composer d’une copie des sources ne corrige pas cette image installée. Consultez les conditions examinées dans l’[avis de sécurité du 13 novembre 2026](https://github.com/durable-workflow/server/blob/3f21b754418ffea5e786f2bd48481a35c92ab1a2/docs/security/retired-php-server-2026-11-13.md).

Laravel enregistre les routes signées `GET /storage/{path}` et `PUT /storage/{path}`. L’application distribuée n’émet pas leurs URL signées temporaires et n’appelle pas `Concurrency::run()`. Le constat sur la dépendance ne démontre pas un parcours Server exploitable par défaut. L’exposition des routes de stockage dépend de l’obtention ou de l’émission d’une URL signée temporaire valide et des conditions d’analyse des requêtes décrites dans l’avis. Examinez séparément les routes et extensions personnalisées.

Cessez d’exposer le service PHP retiré et planifiez la migration vers native. Jusqu’à son retrait :

- Bloquez toutes les requêtes `/storage/*` à l’ingress, y compris GET et PUT, et vérifiez la règle sur le véritable endpoint. Ces routes sont distinctes du transport authentifié `/api/external-payloads/v1`.
- Cessez d’émettre et de réutiliser les URL temporaires de téléchargement ou d’envoi du disque local. Examinez les extensions qui génèrent des routes signées ou appellent Laravel Concurrency.
- Conservez une sauvegarde restaurable de la base de données et du stockage externe des payloads. Arrêtez tous les rôles PHP pendant une migration qui écrit dans la base.

Ces contrôles réduisent l’exposition identifiée des routes de stockage ; ils n’installent pas les correctifs et n’établissent pas la sécurité des extensions personnalisées. Native utilise un runtime Rust hors de ce constat de dépendance Laravel. Suivez le [runbook de takeover avec sauvegarde préalable](%%artifact.serverTakeoverRunbookUrl%%) uniquement dans ses limites exactes de version, backend et état, et répétez sur une copie restaurée. Le démarrage native ne convertit pas une base PHP, et la dernière version native ne qualifie pas à nouveau takeover. Les mises à niveau native suivantes conservent leurs [exigences explicites de schéma et restauration](../deployment.md#native-schema-upgrade-3-10).

:::

## Est-ce réservé aux équipes PHP ? {#is-this-only-for-php-teams}

Non. [Go](./go.md), PHP, Python, Rust et [TypeScript](./typescript.md) disposent de SDK officiels. Une équipe dont l’application utilise uniquement Go, Python, Rust ou TypeScript peut déployer Server comme infrastructure, écrire ses workflows et activités avec son SDK natif et communiquer par le protocole public. Son application n’intègre pas Laravel et ne devient pas une application Laravel.

Les opérateurs déploient l’image publiée et sa base. Les équipes applicatives connectent leurs workers Go, PHP, Python, Rust ou TypeScript à ce point de terminaison. Server possède l’état d’orchestration et les frontières publiques de contrôle et de worker. Les applications Laravel utilisent le pont Laravel du SDK PHP ; aucune installation de Laravel n’est nécessaire ailleurs.

Utilisez Server autonome pour :
- **Workflows polyglottes** : partager un runtime entre workers de workflows et d’activités Go, PHP, Python, Rust et TypeScript
- **Orchestration de microservices** : coordonner des services de langages différents
- **Runtime centralisé** : partager un moteur entre plusieurs applications
- **Applications hors Laravel** : utiliser Durable Workflow sans Laravel

Si vous utilisez aujourd’hui la bibliothèque Laravel intégrée ou Workflow v1, suivez [Passer une application Laravel en mode service](/docs/laravel-adoption/) pour déployer Server à côté de l’application existante, connecter les workers et n’acheminer que les nouveaux démarrages de workflows vers Server.

Consultez [Compatibilité et routage des workers](/docs/polyglot/worker-compatibility-routing) pour mettre à jour des cohortes de builds, retirer d’anciennes cohortes ou maintenir les runs longs sur des exécuteurs compatibles lors d’un retour arrière.

Consultez [Topologie des rôles Server](/docs/polyglot/server-role-topology) pour le vocabulaire des rôles, classes de processus, frontières d’autorité, domaines de panne et étapes de migration que PHP Server 2.x publie via `GET /api/cluster/info`. Le Server natif 3.x s’exécute en un seul processus et ne publie aucun manifeste de topologie.

## Démarrage rapide {#quick-start}

:::info Alternative gérée

Les prix sont en USD par runtime. Dev n’a pas de
SLA de disponibilité. Les offres HA sont prévues mais ne sont pas encore disponibles.

:::

### Image publiée et SQLite {#published-image--sqlite}

Le démarrage sans code source le plus rapide utilise l’image Docker publiée. Par défaut, l’image native utilise SQLite à `/app/database/database.sqlite` ; montez `/app/database` sur un volume pour que la base survive au remplacement du conteneur :

```bash
server_image=%%artifact.serverDockerHubImage%%
export DW_AUTH_TOKEN=dev-token

docker volume create durable-workflow-server-quickstart

docker rm -f durable-workflow-server >/dev/null 2>&1 || true
docker run -d --name durable-workflow-server \
  -p 127.0.0.1:8080:8080 \
  -v durable-workflow-server-quickstart:/app/database \
  -e DW_AUTH_TOKEN="$DW_AUTH_TOKEN" \
  "$server_image"

until curl -sf http://localhost:8080/api/ready >/dev/null; do sleep 1; done
curl http://localhost:8080/api/health
curl -H "Authorization: Bearer $DW_AUTH_TOKEN" \
  http://localhost:8080/api/cluster/info \
  | jq '{version, implementation}'
```

Au premier démarrage, Server crée son schéma et le namespace `default`. Le même processus déclenche les timers durables et les schedules et exécute ses passes de maintenance, dont l’application des timeouts d’activité, pendant l’arrêt des workers SDK. Il n’y a ni commande d’initialisation, ni worker de file, ni planificateur. Server refuse de démarrer sans `DW_AUTH_TOKEN`.

L’API est liée à l’interface locale et `dev-token` sert uniquement à cet exercice. Pour un accès distant, utilisez Compose avec vos identifiants, TLS et les contrôles réseau.

Supprimez le conteneur et la base de cet exercice lorsque vous avez terminé :

```bash
docker rm -f durable-workflow-server
docker volume rm durable-workflow-server-quickstart
```

### Image publiée et Compose {#published-image--compose}

Utilisez l’artefact Compose publié pour une stack sans source avec MySQL. Téléchargez-le depuis la version sélectionnée et fixez l’image :

```bash
curl -fsSLO %%artifact.serverComposeUrl%%

export %%artifact.serverImageEnv%%
export DW_AUTH_TOKEN=dev-token

docker compose -f docker-compose.published.yml up -d --wait
curl -H "Authorization: Bearer $DW_AUTH_TOKEN" \
  http://localhost:8080/api/cluster/info \
  | jq '{version, implementation}'
```

La stack comprend le Server natif et MySQL. Compose refuse de démarrer tant que `DW_AUTH_TOKEN` n’est pas défini. Le [guide de déploiement](/docs/deployment#single-node-production) décrit le fichier d’environnement de production, les sauvegardes et les mises à niveau.

Passer à native 3.10.0, y compris depuis 3.9.x, exige la [mise à niveau explicite du schéma](../deployment.md#native-schema-upgrade-3-10) avant redémarrage. Les versions antérieures exigent aussi leurs étapes intermédiaires. Sauvegardez base et stockage des payloads externes ; le retour arrière restaure cette sauvegarde.

### Ports {#ports}

| Service | Port | Rôle |
|---------|------|---------|
| API Server | 8080 | Points d’accès de contrôle et du protocole worker, publiés par défaut sur `127.0.0.1` (`SERVER_BIND_ADDRESS`, `SERVER_PORT`) |
| MySQL | 3306 | Base de données, accessible uniquement sur le réseau Compose |

## Configuration {#configuration}

Server se configure par variables d’environnement. Les principaux paramètres sont résumés ci-dessous. Le contrat opérateur complet `DW_*` est décrit dans la [référence de configuration](/docs/polyglot/server-config-reference).

### Base de données {#database}

```bash
DB_CONNECTION=mysql
DB_HOST=mysql
DB_PORT=3306
DB_DATABASE=workflow
DB_USERNAME=workflow
DB_PASSWORD=secret
```

Les bases déclarées sont MySQL 8.0, PostgreSQL 13 et SQLite 3.35. Le [tableau des bases](./database-support.md) distingue ces déclarations de compatibilité des tests source exacts et de la qualification des images publiées. Le Server natif accepte `DB_CONNECTION=sqlite` (par défaut), `mysql`, `mariadb` ou `pgsql`, et attend une base MySQL ou PostgreSQL qui n’accepte pas encore les connexions.

### Cache et file (PHP 2.x uniquement) {#cache-and-queue-php-2x-only}

Le Server natif n’a ni store de cache, ni file Laravel, ni connexion Redis ; ces paramètres ne s’appliquent qu’à PHP Server 2.x.

```bash
CACHE_STORE=redis
QUEUE_CONNECTION=redis

REDIS_HOST=redis
REDIS_PORT=6379
REDIS_PASSWORD=null
REDIS_DB=0
```

Le cache doit fournir des [verrous atomiques](https://laravel.com/docs/12.x/cache#atomic-locks). Pilotes de file : Redis, Amazon SQS, Beanstalkd, base de données.

Sur PHP 2.x, les verrous atomiques du cache sont nécessaires aux [plafonds d’admission des files](/docs/polyglot/task-queue-admission) et à la contre-pression des requêtes de lecture. Utilisez Redis dans les déploiements PHP multinœuds pour appliquer ces limites à tous les processus Server.

### Authentification {#authentication}

Le Server natif utilise l’authentification par jeton. Un `DW_AUTH_TOKEN` partagé est obligatoire : Server refuse de démarrer sans lui et accepte ce jeton pour tous les rôles.

```bash
DW_AUTH_DRIVER=token
DW_AUTH_TOKEN=your-secret-token-here
```

Chaque requête doit envoyer `Authorization: Bearer your-secret-token-here`.

Pour limiter les privilèges des clients, ajoutez des jetons par rôle et donnez aux workers et aux applications le jeton plus restreint. Gardez le jeton partagé secret, comme le jeton administrateur ; le natif refuse `DW_AUTH_BACKWARD_COMPATIBLE=false`, il ne peut donc pas être désactivé.

```bash
DW_AUTH_DRIVER=token
DW_AUTH_TOKEN=shared-secret
DW_WORKER_TOKEN=worker-secret
DW_OPERATOR_TOKEN=operator-secret
DW_ADMIN_TOKEN=admin-secret
```

Les jetons worker permettent l’enregistrement, le polling, les heartbeats et la fin des tâches. Les jetons opérateur peuvent démarrer, lister, signaler, interroger, mettre à jour, réparer, annuler, terminer, archiver et observer les workflows. Les jetons administrateur accèdent notamment à la gestion des namespaces et de la rétention.

Le Server natif refuse le pilote `signature`. Une image publiée refuse aussi `DW_AUTH_DRIVER=none`, qui admettrait chaque requête en tant qu’administrateur.

**PHP 2.x uniquement — signature HMAC :**

```bash
DW_AUTH_DRIVER=signature
DW_SIGNATURE_KEY=your-signature-secret
```

Chaque requête inclut `X-Signature`, calculée par `hash_hmac('sha256', request_body, DW_SIGNATURE_KEY)`. PHP 2.x accepte aussi des clés de signature par rôle :

```bash
DW_AUTH_DRIVER=signature
DW_WORKER_SIGNATURE_KEY=worker-signature-secret
DW_OPERATOR_SIGNATURE_KEY=operator-signature-secret
DW_ADMIN_SIGNATURE_KEY=admin-signature-secret
```

**PHP 2.x uniquement — sans authentification** (développement uniquement) :

```bash
DW_AUTH_DRIVER=none
```

**N’utilisez pas `none` en production.** Tous les points d’accès deviennent publics.

### Package Workflow (PHP 2.x uniquement) {#workflow-package-php-2x-only}

L’image Docker PHP 2.x installe `durable-workflow/workflow`. L’image native ne l’installe pas. Pour les builds PHP 2.x, choisissez sa version ainsi :

```bash
# Build-time arg (set in docker-compose.yml or pass to docker build)
WORKFLOW_PACKAGE_REF=v2        # branch, tag, or commit
WORKFLOW_PACKAGE_SOURCE=       # custom Git remote (optional)
```

### Conservation {#retention}

PHP Server sélectionne l’historique des runs fermés à nettoyer selon la rétention du namespace. La durée bornée par défaut se configure ainsi :

```bash
DW_HISTORY_RETENTION_DAYS=30
```

Chaque passage utilise la politique **actuelle** du namespace. Une modification de durée s’applique aussi à l’historique déjà fermé avant ce changement. Elle n’accorde pas à chaque run une nouvelle période commençant à la date de modification.

| Changement de politique | Effet sur les runs fermés conservés |
| --- | --- |
| Raccourcir la rétention bornée | Des runs plus anciens peuvent être éligibles au prochain passage. |
| Allonger la rétention bornée | Des runs encore conservés peuvent ne plus être éligibles. L’historique déjà supprimé n’est pas restauré. |
| Passer à `forever` | Aucun run n’est sélectionné, même par les passages explicites. |
| Passer de `forever` à `bounded` | Fournissez `retention_days`. L’historique fermé existant est évalué selon cette durée. |

Par exemple, le **19 octobre à 12:00 UTC**, un run fermé le **1er octobre à 12:00 UTC** a 18 jours. Il est hors d’une fenêtre de 7 jours et dans une fenêtre de 90 jours. Passer de 90 à 7 jours le rend immédiatement éligible, puis un passage ultérieur peut le nettoyer. Un run fermé exactement à la borne est exclu de ce passage, qui utilise une comparaison strictement antérieure.

#### Vérifier une modification de conservation {#review-a-retention-change}

Avant de raccourcir la rétention, examinez les dates de fermeture et préservez l’historique requis. Exportez les runs importants via l’[API d’export](./server-api-reference.md#workflow-control-plane) et conservez des sauvegardes récupérables de la base et des payloads externes. Un export de relecture doit conserver ses objets référencés et ne remplace pas une sauvegarde de la base et du stockage.

##### Prévisualiser et appliquer une modification de conservation {#preview-and-apply-a-retention-change}

Le Server natif 3.30.0 et versions ultérieures peut montrer l’effet d’une politique proposée avant son entrée en vigueur, puis ne l’appliquer que tant que cette prévisualisation reste valable. Les deux routes exigent un identifiant administrateur. PHP Server 2.x et les versions natives antérieures ne les proposent pas. `PUT /api/namespaces/{namespace}`, décrit plus bas, ne change pas. Il active toujours une politique immédiatement, sans plan ni confirmation, si bien que les clients existants continuent de fonctionner.

Demandez un plan avec les valeurs proposées de `retention_mode` et `retention_days`. Les champs suivent les règles de la mise à jour du namespace, et un champ omis garde sa valeur actuelle. Le paramètre facultatif `scan_limit` (1000 par défaut, 10000 au plus) borne chaque décompte. Le paramètre facultatif `hold_scan_limit` (100 par défaut, 1000 au plus) borne le nombre de runs vérifiés pour les blocages.

```bash
curl -sS -X POST "$DURABLE_WORKFLOW_SERVER_URL/api/namespaces/orders-prod/retention-plan" \
  -H "Authorization: Bearer $DW_ADMIN_TOKEN" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{"retention_mode":"bounded","retention_days":7}'
```

Le plan n’écrit rien. Il ne modifie aucune politique, ne marque aucun run, ne récupère aucun objet de payload et ne supprime rien. Examinez ces champs de la réponse `durable-workflow.v2.retention-plan.v1` avant de l’appliquer :

| Champ | Ce qu’il indique |
| --- | --- |
| `current_policy`, `proposed_policy` | Chaque politique avec sa date limite. |
| `retroactive` | `true` lorsque la proposition rend éligibles à la suppression des runs fermés que la politique actuelle conserve, par exemple avec moins de jours ou une politique bornée qui remplace `forever`. |
| `changes` | Runs fermés et non archivés qui deviennent éligibles (`newly_eligible`), ne le sont plus (`no_longer_eligible`), le restent (`unchanged_eligible`) ou restent conservés (`unchanged_retained`). Chaque groupe cite jusqu’à cinq runs d’exemple, les plus anciens d’abord. |
| `exclusions` | Runs archivés au-delà de la date limite proposée (`archived`), runs fermés qu’une proposition `forever` conserve (`forever`) et runs ouverts (`not_terminal`). Aussi les runs éligibles qu’une suppression ignorerait actuellement à cause d’une activité abandonnée encore ouverte (`detached_activity_hold`), d’une référence de payload que le Server ne peut pas régler (`external_payload_cleanup_unavailable`) ou d’un blocage actif de sauvegarde en ligne (`backup_hold`). |
| `policy_revision`, `plan_revision` | Les valeurs que l’application doit renvoyer. `policy_revision` identifie la politique actuelle du namespace. `plan_revision` lie le plan à cette politique et à cette proposition exacte. |

Chaque décompte porte `count`, `lower_bound` et `complete`. Un décompte qui atteint sa borne a `count: null` et `complete: false`, et la liste `incomplete` du plan le nomme. Traitez ce décompte comme un minimum, pas comme un chiffre exact. Toute modification du mode ou des jours de rétention produit une nouvelle `policy_revision`. Les autres mises à jour du namespace, comme un changement de description, modifient aussi `updated_at` et produisent donc généralement une nouvelle révision, mais seulement à la précision stockée. PostgreSQL et MySQL arrondissent `updated_at` à la seconde entière la plus proche et MariaDB le tronque à la seconde. Une mise à jour qui stocke la même seconde que l’écriture précédente du namespace laisse donc la révision inchangée. Le Server écrit les horodatages SQLite avec les millisecondes.

Le plan est un relevé à un instant donné, pas un ensemble de suppression. Il lit un seul instantané et ne décrit que ce moment. Avant le prochain passage de rétention, des runs peuvent se fermer, dépasser la date limite, être archivés ou gagner et perdre des blocages, et la politique elle-même peut changer. Le plan n’est pas une liste figée des runs qu’un passage ultérieur supprimera.

Pour appliquer le plan, envoyez la même proposition avec les valeurs `policy_revision` et `plan_revision` du plan. Une proposition rétroactive exige aussi `"confirm_retroactive_pruning": true`, car la suppression est irréversible. Remplacez les deux révisions de cet exemple par les valeurs de votre plan :

```bash
curl -sS -X POST "$DURABLE_WORKFLOW_SERVER_URL/api/namespaces/orders-prod/retention-plan/apply" \
  -H "Authorization: Bearer $DW_ADMIN_TOKEN" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{"retention_mode":"bounded","retention_days":7,"policy_revision":"sha256:…","plan_revision":"sha256:…","confirm_retroactive_pruning":true}'
```

Les vérifications et la mise à jour de la politique s’exécutent dans une seule transaction d’écriture, si bien qu’aucune autre modification de politique ne peut s’intercaler. L’application ne change rien et refuse lorsque :

| Statut et motif | Cause | Étape suivante |
| --- | --- | --- |
| `409 retention_policy_revision_stale` | Le namespace a changé après le plan. La réponse porte la `policy_revision` actuelle. | Demandez et examinez un nouveau plan. |
| `409 retention_plan_revision_mismatch` | La politique envoyée n’est pas celle qui a été planifiée. | Envoyez la politique planifiée, ou planifiez d’abord cette politique. |
| `422 retention_pruning_confirmation_required` | La proposition est rétroactive et `confirm_retroactive_pruning` ne vaut pas `true`. | Examinez les runs nouvellement éligibles et vos sauvegardes, puis confirmez. |
| Erreurs de validation `422`, `422 invalid_namespace_definition` | Une révision manque, ou la proposition enfreint les règles de la mise à jour du namespace. | Corrigez la requête et planifiez de nouveau si la proposition change. |

Une application acceptée répond avec le schéma `durable-workflow.v2.retention-apply.v1`. Elle indique `applied_at`, `retroactive`, `confirmed_retroactive_pruning`, la `previous_policy` avec sa `previous_policy_revision`, et la `policy` appliquée avec sa nouvelle `policy_revision`. Un plan qui modifie le mode ou les jours de rétention ne peut pas être appliqué deux fois, car son application change la révision. Un plan qui propose le mode et les jours actuels laisse la politique inchangée, mais modifie quand même `updated_at`, ce qui peut rendre périmés d’autres plans en attente pour le namespace. Une nouvelle application n’est acceptée que si le `updated_at` stocké n’a pas changé (sur PostgreSQL, MySQL et MariaDB, la même seconde stockée), et réécrit alors la même politique. Sinon, elle est refusée comme périmée.

L’application ne modifie que la politique du namespace. Elle ne marque, n’archive et ne supprime aucun run, et n’ouvre aucun délai de grâce. La politique est active à partir de `applied_at`. Chaque passage de rétention ultérieur supprime les runs fermés et non archivés au-delà de la date limite telle qu’elle est lors de ce passage. Cela peut inclure des runs fermés ou devenus plus anciens après le plan, et ignore les runs archivés ou bloqués à ce moment.

##### Mettre à jour la politique directement {#update-the-retention-policy-directly}

Sans plan, modifiez le namespace avec un identifiant administrateur. La nouvelle politique est active immédiatement :

```bash
curl -sS -X PUT "$DURABLE_WORKFLOW_SERVER_URL/api/namespaces/orders-prod" \
  -H "Authorization: Bearer $DW_ADMIN_TOKEN" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{"retention_mode":"bounded","retention_days":7}'
```

Pour `forever`, envoyez `{"retention_mode":"forever","retention_days":null}`. Le retour à une rétention bornée nécessite une durée explicite de 1 à 365 jours.

Inspectez la politique actuelle et la liste bornée des runs éligibles :

```bash
curl -sS "$DURABLE_WORKFLOW_SERVER_URL/api/system/retention?limit=100" \
  -H "Authorization: Bearer $DW_ADMIN_TOKEN" \
  -H "X-Namespace: orders-prod" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2"
```

`cutoff` décrit le passage courant. `expired_run_count` compte les identifiants renvoyés, dans la limite de `scan_limit`, pas toute la file d’attente. `scan_pressure: true` signifie que cette limite a été atteinte. Cette lecture ne supprime aucun historique.

La modification n’est ni une prévisualisation du nettoyage ni un délai de grâce : les heartbeats ordinaires peuvent déjà déclencher un petit passage de rétention limité après le changement. Les tâches planifiées `history:prune` et passages système explicites peuvent aussi traiter les runs éligibles. Sauvegardez et vérifiez **avant** de raccourcir la politique.

#### Nettoyage et protections {#retention-cleanup-and-protections}

`POST /api/system/retention/pass` sans `run_ids` sélectionne les runs expirés selon la politique actuelle, jusqu’à sa limite. Inspectez `pruned`, `skipped`, `failed` et les motifs par run pour distinguer sélection et suppression réellement terminée.

:::warning Les identifiants de run explicites contournent la sélection par âge

Dans PHP Server, fournir `run_ids` cible directement ces runs fermés, même plus récents que la fenêtre bornée actuelle. Ce n’est pas une intersection avec la liste des runs expirés. Examinez chaque cible comme une opération destructive. Omettez `run_ids` pour le nettoyage ordinaire selon l’âge.

:::

Les passages ignorent les runs archivés et les namespaces en mode `forever`. L’archive conserve l’historique dans la même base, sans créer de sauvegarde indépendante. D’autres blocages, comme du travail d’activité détachée inachevé, peuvent aussi empêcher la suppression. Vérifiez le motif rapporté plutôt que de supposer qu’un run sélectionné a été supprimé.

Pour conserver plus longtemps que 1 à 365 jours, choisissez entre l’historique en base et des exports indépendants vérifiés. La [procédure d’historique long terme](../configuration/pruning-workflows.md#keeping-history-beyond-database-retention) couvre `CloseTime`, pagination, objets externes et réconciliation avant suppression. L’API publiée n’a pas de désarchivage. Un run archivé ne peut donc plus être supprimé par les passages de rétention Server.

Le nettoyage supprime historique, détails associés et payloads externes éligibles. Allonger la politique ensuite ne les récupère pas. Pour un autre runtime, vérifiez sa rétention avant d’appliquer cette procédure PHP.

Un export d’historique préserve les références externes, pas une copie indépendante de leurs objets. Sur Server native 3.0.3 ou ultérieur, `dw workflow:history-archive` (dw 2.13.0 ou ultérieur, identifiant administrateur) écrit une archive autonome vérifiée. Elle contient l’export, les octets exacts de chaque objet externe qu’il référence, un manifeste de leurs empreintes et un reçu. L’archive reste lisible après que la rétention a nettoyé le run, et sans le Server ni son stockage de payloads. Consultez les [commandes d’archive d’historique](./cli-reference.md#history-archives) et le [guide du format d’archive](https://github.com/durable-workflow/server/blob/main/docs/history-archives.md) du Server. Server native 3.30.0 ajoute seulement le vérificateur hors ligne `durable-workflow-server history-archive verify`. Refusez aussi les historiques déjà nettoyés plutôt que de faire confiance à leur indicateur `history_complete` : le cas connu de fausse complétude reste ouvert dans [Workflow #856](https://github.com/durable-workflow/workflow/issues/856).

### Espaces de noms {#namespaces}

Le Server natif crée le namespace `default` en même temps que son schéma au démarrage, et une requête qui omet l’en-tête de namespace utilise `default`. Le natif refuse de démarrer si `DW_DEFAULT_NAMESPACE` a une autre valeur que `default`. Sur PHP 2.x, la commande `server-bootstrap` exécute les migrations et crée le namespace, et `DW_DEFAULT_NAMESPACE` change celui utilisé lorsqu’une requête omet l’en-tête :

```bash
DW_DEFAULT_NAMESPACE=default
```

Créez les espaces de noms par l’API :

```bash
curl -X POST http://localhost:8080/api/namespaces \
  -H "Authorization: Bearer $TOKEN" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "production",
    "description": "Production workflows",
    "retention_days": 90
  }'
```

## Vérifications de santé {#health-checks}

Le Server natif publie trois points de découverte. `GET /api/health` et `GET /api/ready` ne demandent aucun identifiant. `GET /api/cluster/info` exige un jeton worker, opérateur ou admin. Aucun des trois n’exige l’en-tête de version du plan de contrôle.

### Santé de l’API {#api-health}

```bash
curl http://localhost:8080/api/health
```

Renvoie `200 OK` lorsque Server parvient à exécuter une requête triviale sur sa base de données :

```json
{"status":"serving","checks":{"database":true}}
```

Si cette requête échoue, la route renvoie `503 Service Unavailable` avec `"status":"degraded"` et `"database":false`. Comme une panne de base fait échouer cette vérification, ne l’utilisez pas comme sonde de vie déclenchant un redémarrage. Le chart Helm utilise une sonde de vie TCP et confie la disponibilité à `/api/ready`.

### Disponibilité au trafic {#readiness}

```bash
curl http://localhost:8080/api/ready
```

`/api/ready` est la barrière de déploiement. Elle ne renvoie `200 OK` que si la boucle in-process des timers et de maintenance tourne sans erreur et si Server peut lire chaque table requise par son schéma :

```json
{
  "status": "ready",
  "development": false,
  "checks": {
    "database": {
      "status": "ok",
      "mode": "schema_read",
      "write_capacity_verified": false,
      "tls": {
        "mode": null,
        "encrypted": null,
        "ca_verified": null,
        "hostname_verified": null,
        "evidence": "not_verified",
        "scope": "rust_to_configured_database_endpoint"
      }
    }
  },
  "qualification": "release"
}
```

Sinon, elle renvoie `503 Service Unavailable` avec `"status":"not_ready"` et `checks.database.status: "failed"`, sans le bloc `tls`.

- `checks.database.mode: "schema_read"` et `write_capacity_verified: false` signifient que la disponibilité prouve la lisibilité du schéma, pas la capacité d’écriture de la base.
- `checks.database.tls` indique ce que les réglages [TLS de la base](/docs/polyglot/server-config-reference#database-tls) garantissent pour la connexion. L’exemple montre SQLite, où aucun TLS ne s’applique.
- `development` vaut `false` et `qualification` vaut `"release"` sur une image publiée. Un build depuis les sources sans version de release renvoie `true` et `"unpublished_execution_slice"`.

Le Server natif n’a ni vérifications de migrations, ni verdict de sûreté de mise à jour, ni barrière d’initialisation. Il crée ou vérifie son schéma au démarrage et refuse de démarrer sur une base PHP ou inconnue tant que la [reprise native](%%artifact.serverTakeoverRunbookUrl%%) n’a pas été exécutée.

### Capacités de Server {#server-capabilities}

```bash
curl http://localhost:8080/api/cluster/info \
  -H "Authorization: Bearer $TOKEN"
```

Renvoie l’identité du build, les indicateurs de capacités, les manifestes de protocole, les limites et la découverte pour le namespace désigné par `X-Namespace` (ou le paramètre de requête `namespace`, à défaut `default`). Sortie abrégée de l’image 3.5.0 :

```json
{
  "version": "3.5.0",
  "implementation": "rust",
  "development": false,
  "server_id": "2145ce2abb12",
  "default_namespace": "default",
  "supported_sdk_versions": {
    "php": ">=3.8.1,<4.0.0",
    "python": ">=2.13.0,<3.0.0",
    "rust": ">=4.10.3,<5.0.0",
    "cli": ">=2.0.0,<3.0.0"
  },
  "client_compatibility": {
    "schema": "durable-workflow.v2.client-compatibility",
    "version": 2,
    "authority": "protocol_manifests",
    "fail_closed": true,
    "...": "..."
  },
  "capabilities": {
    "workflow_tasks": true,
    "activity_tasks": true,
    "signals": true,
    "queries": true,
    "updates": true,
    "schedules": true,
    "child_workflow_start_turn": true,
    "condition_wait_occurrence_deadline": true,
    "timer_runtime_contract": false,
    "payload_codecs": ["avro"],
    "response_compression": []
  },
  "control_plane": {
    "version": "2",
    "request_contract": { "schema": "durable-workflow.v2.control-plane-request.contract", "version": 1, "...": "..." }
  },
  "worker_protocol": {
    "version": "1.20",
    "server_capabilities": {
      "supported_workflow_task_commands": ["schedule_activity", "start_timer", "complete_workflow", "..."],
      "query_tasks": true,
      "workflow_updates": true,
      "sticky_execution": { "supported": true, "...": "..." },
      "sticky_history_suffix": { "supported": true, "version": 1 },
      "activity_workflow_continuation": { "version": 1, "...": "..." },
      "...": "..."
    }
  },
  "namespace": { "name": "default", "exists": true, "status": "active", "...": "..." },
  "limits": { "max_payload_bytes": 2097152, "...": "..." },
  "structural_limits": { "...": "..." },
  "discovery": {
    "mode": "compatibility",
    "operator_metrics_path": "/api/system/operator-metrics",
    "task_repair_path": "/api/system/repair"
  },
  "native_unqualified": {
    "topology": "Native runs as one process role and publishes no topology manifest.",
    "...": "..."
  },
  "payload_codec": "avro",
  "qualified_for_php_takeover": false
}
```

Points clés pour le code client :

- La version du build est `version`, pas `server_version`. `implementation` vaut `"rust"` sur le Server natif.
- Vérifiez `control_plane.version` et `worker_protocol.version` avant d’appeler l’API. Le natif 3.5.0 sert le plan de contrôle `2` et le protocole worker `1.20`, et accepte les requêtes worker annonçant toute version de protocole de `1.0` à `1.20`.
- Depuis 3.5.0, `worker_protocol.server_capabilities` annonce `sticky_execution` et `sticky_history_suffix`. Depuis 3.4.0, il annonce `activity_workflow_continuation`. Depuis 3.31.2, cet objet inclut aussi `2` dans `supported_versions` et un membre `v2`. Les workers du PHP SDK 3.38.0 et suivants utilisent la version 2 par défaut lorsque le Server l'annonce, et terminent sinon les activités par la voie ordinaire. Les workers des versions antérieures du PHP SDK n'utilisent la capacité qu'après leur propre activation. Dans notre benchmark de 200 workflows à cinq étapes, la version 2 a réduit la durée médiane de 27 à 29 % ([mesure](https://github.com/durable-workflow/server/issues/1181#issuecomment-7236357754)).
- Les commandes de tâche workflow se trouvent sous `worker_protocol.server_capabilities.supported_workflow_task_commands`.
- Un indicateur de capacité à `false` désigne une fonctionnalité ou un contrat publié que le natif ne sert pas. `response_compression` est vide, car le natif envoie des réponses non compressées.
- `native_unqualified` liste chaque membre de la réponse PHP 2.x que le natif omet, avec la raison. On y trouve `topology`.
- Depuis 3.1.0, le natif sert aussi `supported_sdk_versions` et `client_compatibility`, que lisent `server:info` et `doctor` de la CLI. `client_compatibility.authority` vaut `"protocol_manifests"` : vérifiez les manifestes de protocole, et non les plages de SDK, avant d’appeler l’API.
- Le seul codec de payload est Avro : `capabilities.payload_codecs` vaut exactement `["avro"]`.
- `qualified_for_php_takeover` vaut toujours `false`. Il décrit le Server en cours d’exécution, qui ne reprend jamais une base au démarrage, et n’indique pas si `upgrade-takeover` acceptera la vôtre.
- La réponse contient aussi les manifestes `auth_composition_contract`, `principal_attribution_contract`, `service_catalog_read_contract` et `message_streams_contract`.
- `worker_protocol` ne contient que `version`, `server_capabilities` et, depuis 3.31.5, `negotiation`, qui décrit l’admission par défaut des en-têtes de worker. Le natif ne publie aucun des manifestes d’exécution externe de PHP 2.x : il n’y a ni `external_execution_surface_contract`, ni `external_task_input_contract`, ni `external_task_result_contract`, ni `invocable_carrier_contract`, ni `external_executor_config_contract`, et `capabilities.external_executor_config_contract` et `capabilities.invocable_carrier_contract` valent `false`. Consultez l’[interface d’exécution externe](/docs/polyglot/external-execution).

## Santé, disponibilité et topologie de PHP Server 2.x {#php-server-2x-health-readiness-and-topology}

PHP Server 2.x, figé en 2.11.8, publie une surface de découverte plus large que le natif. Tout le contenu de cette section concerne uniquement PHP 2.x ; le Server natif n’en publie rien.

### Santé de l’API PHP 2.x {#php-2x-api-health}

`GET /api/health` renvoie `200 OK` avec le résumé de topologie du nœud :

```json
{
  "status": "serving",
  "timestamp": "2026-04-15T12:00:00Z",
  "checks": {
    "database": "ok"
  },
  "topology": {
    "schema": "durable-workflow.v2.role-topology",
    "version": 4,
    "current_shape": "standalone_server",
    "current_process_class": "server_http_node",
    "current_roles": ["api_ingress", "control_plane", "matching", "history_projection"],
    "execution_mode": "remote_worker_protocol",
    "matching_role": {
      "queue_wake_enabled": true,
      "shape": "in_worker",
      "wake_owner": "worker_loop",
      "task_dispatch_mode": "poll",
      "partition_primitives": ["connection", "queue", "compatibility", "namespace"],
      "backpressure_model": "lease_ownership",
      "discovery_limits": {
        "poll_batch_cap": 100,
        "availability_ceiling_seconds": 1,
        "wake_signal_ttl_seconds": 60,
        "workflow_task_lease_seconds": 300,
        "activity_task_lease_seconds": 300
      }
    }
  }
}
```

### Résumé public de topologie {#public-topology-summary}

Les routes sans authentification `GET /api/health` et `GET /api/ready` publient toutes deux le résumé `topology` du nœud qui répond. Ce bloc public est volontairement plus petit que `/api/cluster/info`, mais expose les champs permettant d’identifier les rôles avant authentification ou résolution du namespace :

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

`topology.matching_role.discovery_limits` est le contrat numérique figé d’attribution, compilé dans le package : `poll_batch_cap` est le lot maximal de tâches prêtes par poll ; `availability_ceiling_seconds` est la tolérance entre backends appliquée à `available_at` pour absorber les décalages d’horodatage inférieurs à la seconde ; `wake_signal_ttl_seconds` est le TTL par défaut des signaux `CacheLongPollWakeStore` ; `workflow_task_lease_seconds` et `activity_task_lease_seconds` sont les baux par défaut. Réduire ces valeurs modifie le protocole, car workers et outils les lisent comme contrat faisant autorité.

Le même résumé apparaît sur `/api/ready` même si le déploiement n’est pas prêt. Les sondes peuvent ainsi distinguer `server_http_node`, `scheduler_node`, `matching_node` et `execution_node` pendant les blocages d’initialisation.

### Disponibilité au trafic PHP 2.x {#php-2x-readiness}

```bash
curl http://localhost:8080/api/ready
```

`/api/ready` est la barrière de déploiement. Elle ne renvoie `200 OK` que si les prérequis d’initialisation et la sûreté de mise à jour sont prêts ou présentent un simple avertissement.

Interprétez les champs lisibles par machine ainsi :

- `checks.migrations.repository_exists` et `checks.migrations.pending_migrations` indiquent l’existence du registre de migrations et les migrations encore en attente.
- `checks.migrations.adoptable_migrations` liste les créations de tables qui nécessitent seulement l’enregistrement dans l’historique de migrations. C’est un `warning`, pas une indisponibilité bloquante : Server reste prêt pendant la planification de cette adoption.
- `checks.migrations.blocking_migrations` liste les migrations de sûreté nécessaires avant admission du trafic. Si le tableau n’est pas vide, la disponibilité échoue avec `checks.migrations.status = "pending"`.
- `checks.migrations.missing_tables` signale les tables durables absentes. `checks.migrations.operator_surface` indique si l’interface opérateur v2 peut suffisamment expliquer la sûreté du démarrage.
- `checks.migrations.readiness_contract.version` fixe la révision du contrat d’initialisation et d’adoption que les scripts doivent analyser.
- `checks.workflow_v2` reflète la sûreté de mise à jour sur tous les namespaces. Si elle ne peut pas être évaluée, `status: "blocked"`, `blocked_by`, `message` et `remediation` indiquent comment corriger la dépendance amont plutôt que chercher des symptômes de file.

### Barrière d’initialisation des workflows {#workflow-bootstrap-gate}

`checks.workflow_v2.status: "blocked"` est aussi une barrière de route. Pendant ce blocage, les démarrages et mutations de workflows, mutations de schedules, adaptateurs de pont et routes worker refusent avec HTTP `503` et `reason: "workflow_v2_blocked"`. La vérification suit celle du rôle et de la version de protocole mais précède la résolution du namespace. Les requêtes bloquées n’observent donc pas son existence.

La réponse de blocage d’initialisation contient toujours :

- `reason: "workflow_v2_blocked"` pour brancher le client sur un nom stable, pas sur le message
- `blocked_by` : la liste ordonnée des dépendances de disponibilité bloquantes, par exemple `migrations`
- `remediation` : les instructions opérateur pour lever ces blocages, identiques à `/api/ready` `checks.workflow_v2.remediation`

Familles de routes soumises à cette barrière :

- **Démarrage et mutation des workflows** : routes de démarrage, commandes et commandes ciblant un run sous `/api/workflows`.
- **Mutation des schedules** : `POST /api/schedules`, `PUT /api/schedules/{scheduleId}`, `DELETE /api/schedules/{scheduleId}`, `POST /api/schedules/{scheduleId}/pause`, `POST /api/schedules/{scheduleId}/resume`, `POST /api/schedules/{scheduleId}/trigger` et `POST /api/schedules/{scheduleId}/backfill`.
- **Adaptateurs de pont** : `POST /api/bridge-adapters/webhook/{adapter}`.
- **Protocole worker** : toutes les routes `/api/worker` et `/api/worker/*`, y compris enregistrement, heartbeat et tâches workflow, requête de lecture et activité. Elles gardent l’enveloppe worker et l’en-tête `X-Durable-Workflow-Protocol-Version` pour analyser le même `reason: "workflow_v2_blocked"` que le plan de contrôle.

Les **lectures** de schedules sont exemptées pour permettre l’inspection pendant la récupération : `GET /api/schedules`, `GET /api/schedules/{scheduleId}` et `GET /api/schedules/{scheduleId}/history` restent disponibles pendant le blocage.

### Capacités de Server PHP 2.x {#php-2x-server-capabilities}

```bash
curl http://localhost:8080/api/cluster/info \
  -H "Authorization: Bearer $TOKEN"
```

Renvoie la version du build Server, les SDK pris en charge, les capacités du moteur, la politique de compatibilité client et les manifestes du plan de contrôle et du protocole worker versionnés indépendamment :

```json
{
  "server_id": "server-1",
  "version": "2.0.0",
  "default_namespace": "default",
  "supported_sdk_versions": {
    "php": ">=1.0",
    "python": ">=0.2,<1.0",
    "cli": ">=0.1,<1.0"
  },
  "client_compatibility": {
    "schema": "durable-workflow.v2.client-compatibility",
    "version": 1,
    "authority": "protocol_manifests",
    "top_level_version_role": "informational",
    "fail_closed": true
  },
  "capabilities": {
    "workflow_tasks": true,
    "activity_tasks": true,
    "signals": true,
    "queries": true,
    "updates": true,
    "schedules": true,
    "child_workflow_retry_policy": true,
    "child_workflow_timeouts": true,
    "payload_codecs": ["avro"],
    "response_compression": ["gzip", "deflate"]
  },
  "control_plane": {
    "version": "2",
    "header": "X-Durable-Workflow-Control-Plane-Version",
    "request_contract": { "schema": "durable-workflow.v2.control-plane-request.contract", "version": 1, "...": "..." },
    "response_contract": { "schema": "durable-workflow.v2.control-plane-response.contract", "version": 1, "...": "..." }
  },
  "worker_protocol": {
    "version": "1.0",
    "server_capabilities": {
      "long_poll_timeout": 30,
      "supported_workflow_task_commands": [
        "complete_workflow",
        "fail_workflow",
        "continue_as_new",
        "schedule_activity",
        "start_timer",
        "start_child_workflow"
      ],
      "workflow_task_poll_request_idempotency": true,
      "poll_status": true,
      "history_page_size_default": 500,
      "history_page_size_max": 1000,
      "activity_retry_policy": true,
      "activity_timeouts": true,
      "child_workflow_retry_policy": true,
      "child_workflow_timeouts": true,
      "parent_close_policy": true,
      "non_retryable_failures": true,
      "response_compression": ["gzip", "deflate"],
      "history_compression": {
        "supported_encodings": ["gzip"],
        "compression_threshold": 8192
      }
    }
  }
}
```

`client_compatibility.authority: "protocol_manifests"` fait autorité pour les vérifications client. Le `version` principal identifie le build. CLI et SDK doivent refuser si `control_plane.version`, `control_plane.request_contract` ou `worker_protocol.version` est absent ou non pris en charge.

### Topologie des rôles et forme de déploiement {#role-topology-and-deployment-shape}

La référence détaillée de ce manifeste se trouve dans [Topologie des rôles Server](/docs/polyglot/server-role-topology). Cette section conserve l’exemple intégré `cluster/info`. Utilisez la page dédiée pour les formes prises en charge, frontières d’autorité, domaines de panne, limites de dimensionnement et étapes de migration.

Sur PHP Server 2.x, `GET /api/cluster/info` publie aussi un manifeste `topology`, la carte de rôles lisible par machine du nœud qui répond. Les opérateurs et outils disposent ainsi d’un contrat unique sans déduire les fonctions des noms de conteneurs ou des guides de déploiement. Le Server natif ne publie aucun manifeste `topology` : `native_unqualified.topology` indique qu’il s’exécute comme un seul rôle de processus.

```json
{
  "topology": {
    "schema": "durable-workflow.v2.role-topology",
    "version": 2,
    "supported_shapes": [
      "embedded",
      "standalone_server",
      "split_control_execution"
    ],
    "role_vocabulary": [
      "api_ingress",
      "control_plane",
      "matching",
      "history_projection",
      "scheduler",
      "execution_plane"
    ],
    "current_shape": "standalone_server",
    "current_process_class": "server_http_node",
    "current_roles": [
      "api_ingress",
      "control_plane",
      "matching",
      "history_projection"
    ],
    "execution_mode": "remote_worker_protocol",
    "matching_role": {
      "queue_wake_enabled": true,
      "shape": "in_worker",
      "wake_owner": "worker_loop",
      "task_dispatch_mode": "poll",
      "partition_primitives": [
        "connection",
        "queue",
        "compatibility",
        "namespace"
      ],
      "backpressure_model": "lease_ownership",
      "discovery_limits": {
        "poll_batch_cap": 100,
        "availability_ceiling_seconds": 1,
        "wake_signal_ttl_seconds": 60,
        "workflow_task_lease_seconds": 300,
        "activity_task_lease_seconds": 300
      }
    },
    "shape_assignments": {
      "embedded": {
        "process_classes": [
          {
            "name": "application_process",
            "roles": [
              "control_plane",
              "matching",
              "history_projection",
              "scheduler",
              "execution_plane"
            ]
          }
        ]
      },
      "standalone_server": {
        "process_classes": [
          {
            "name": "server_http_node",
            "roles": [
              "api_ingress",
              "control_plane",
              "matching",
              "history_projection"
            ]
          },
          {
            "name": "scheduler_node",
            "roles": ["scheduler"]
          },
          {
            "name": "worker_node",
            "roles": ["execution_plane"]
          }
        ]
      },
      "split_control_execution": {
        "process_classes": [
          {
            "name": "ingress_node",
            "roles": ["api_ingress"]
          },
          {
            "name": "control_plane_node",
            "roles": ["control_plane", "history_projection"]
          },
          {
            "name": "scheduler_node",
            "roles": ["scheduler"]
          },
          {
            "name": "matching_node",
            "roles": ["matching"]
          },
          {
            "name": "execution_node",
            "roles": ["execution_plane"]
          }
        ]
      }
    },
    "authority_boundaries": {
      "control_plane": {
        "writes": [
          "workflow_instances",
          "workflow_runs.status",
          "workflow_tasks.lifecycle"
        ]
      },
      "execution_plane": {
        "writes": [
          "workflow_tasks.outcomes",
          "activity_attempts",
          "worker_compatibility_heartbeats"
        ]
      },
      "matching": {
        "writes": [
          "workflow_tasks.leases",
          "activity_tasks.leases"
        ]
      },
      "history_projection": {
        "writes": [
          "history_events",
          "workflow_run_summaries",
          "workflow_history_exports"
        ]
      },
      "scheduler": {
        "writes": [
          "workflow_schedules.fire_state",
          "workflow_starts.scheduled"
        ]
      },
      "api_ingress": {
        "writes": ["worker_registrations"]
      }
    },
   "failure_domains": {
      "control_plane_down": {
        "effect": "workers_continue_claimed_tasks_only_until_lease_expiry",
        "operator_signal": "operator_commands_fail_fast"
      },
      "execution_plane_down": {
        "effect": "ready_tasks_accumulate_without_loss",
        "operator_signal": "operators_see_ready_depth_growth"
      },
      "matching_down": {
        "effect": "claim_falls_back_to_direct_ready_task_discovery",
        "operator_signal": "ready_depth_rises_while_claim_rate_falls"
      },
      "history_projection_down": {
        "effect": "projection_reads_may_stale_while_durable_writes_continue",
        "operator_signal": "projection_lag_seconds_may_increase"
      },
      "scheduler_down": {
        "effect": "scheduled_workflows_stop_firing_and_record_missed_runs",
        "operator_signal": "operators_see_missed_schedule_state"
      },
      "api_ingress_down": {
        "effect": "external_http_traffic_stops_at_the_edge",
        "operator_signal": "embedded_in_process_calls_may_continue"
      }
    },
    "scaling_boundaries": {
      "api_ingress": "incoming_http_request_rate",
      "control_plane": "operator_commands_and_run_lifecycle_transitions",
      "matching": "ready_task_rate_and_poller_count",
      "history_projection": "durable_event_rate",
      "scheduler": "active_schedule_count",
      "execution_plane": "workflow_and_activity_task_rate"
    },
    "migration_path": [
      {
        "step": "audit_role_boundaries",
        "result": "tooling flags cross-role writes before runtime shape changes",
        "reversible": true
      },
      {
        "step": "expose_role_bindings",
        "result": "container seams allow out-of-process adapters without patching the package",
        "reversible": true
      },
      {
        "step": "introduce_dedicated_matching_shape",
        "result": "matching can run as its own process class without changing the claim contract",
        "reversible": true
      },
      {
        "step": "split_history_projection",
        "result": "history and projections can move out of process without introducing a second writer",
        "reversible": true
      },
      {
        "step": "split_scheduler",
        "result": "schedule firing can move behind leader election while single-replica deployments stay legal",
        "reversible": true
      },
      {
        "step": "optional_execution_partitioning",
        "result": "workers can partition by namespace, connection, queue, and compatibility",
        "reversible": true
      }
    ],
    "kernel_invariants": [
      {
        "id": "single_persistence_engine",
        "summary": "one workflow database backs every topology shape; role split does not introduce a second persistence engine",
        "applies_to": ["embedded", "standalone_server", "split_control_execution"]
      },
      {
        "id": "single_worker_protocol",
        "summary": "one HTTP worker protocol carries claim, complete, fail, and heartbeat traffic across every topology; role split does not fork the worker contract",
        "applies_to": ["embedded", "standalone_server", "split_control_execution"]
      },
      {
        "id": "single_history_writer",
        "summary": "history_events has exactly one durable writer per logical event regardless of where the history/projection role runs",
        "applies_to": ["embedded", "standalone_server", "split_control_execution"]
      },
      {
        "id": "single_control_authority_per_run",
        "summary": "every mutation of a given workflow run routes through one control-plane authority; per-run row locks serialise transitions across replicas",
        "applies_to": ["embedded", "standalone_server", "split_control_execution"]
      },
      {
        "id": "embedded_topology_remains_supported",
        "summary": "the embedded shape where one process fills every role MUST stay legal; existing embedded hosts are never forced to migrate",
        "applies_to": ["embedded", "standalone_server", "split_control_execution"]
      },
      {
        "id": "role_split_is_topology_only",
        "summary": "splitting roles is a topology change, not a product fork; collapsing the roles back onto a single process is always a legal topology",
        "applies_to": ["embedded", "standalone_server", "split_control_execution"]
      }
    ]
  },
  "coordination_health": {
    "schema": "durable-workflow.v2.coordination-health.contract",
    "version": 2,
    "namespace_scope": "all_namespaces",
    "status": "ok",
    "http_status": 200,
    "warning_checks": [],
    "error_checks": [],
    "categories": {
      "correctness": "ok"
    },
    "checks": [
      {
        "name": "worker_compatibility",
        "status": "ok",
        "category": "correctness",
        "message": null
      },
      {
        "name": "activity_path",
        "status": "ok",
        "category": "correctness",
        "message": null
      }
    ],
    "routing_drains": {
      "queues_with_drains": 0,
      "draining_build_id_count": 0,
      "active_worker_count": 0,
      "draining_worker_count": 0,
      "stale_worker_count": 0,
      "queues": []
    }
  }
}
```

`topology.version` est la version de schéma du manifeste de rôles, distincte de la version du build Server. Vérifiez-la avant de supposer la présence de champs plus récents. Le contrat actuel comprend `supported_shapes`, `role_vocabulary`, `current_shape`, `current_process_class`, `current_roles`, `execution_mode`, `matching_role`, `role_catalog`, `shape_assignments`, `authority_boundaries`, `authority_surfaces`, `failure_domains`, `supported_topologies`, `scaling_boundaries`, `migration_path` et `kernel_invariants`.

Lisez les champs ainsi :

- `supported_shapes` nomme les topologies autorisées.
- `role_vocabulary` est la liste fixe des rôles v2, canonique pour les outils et diagnostics.
- `current_shape`, `current_process_class` et `current_roles` décrivent le nœud interrogé. Utilisez la classe comme identité déclarée, puis comparez ses rôles à `shape_assignments` pour valider cette déclaration.
- `execution_mode` distingue l’exécution intégrée sur file locale (`local_queue_worker`) de l’exécution autonome par protocole worker (`remote_worker_protocol`).
- `matching_role.queue_wake_enabled`, `matching_role.shape`, `matching_role.wake_owner`, `matching_role.task_dispatch_mode`, `matching_role.partition_primitives` et `matching_role.backpressure_model` indiquent si le réveil est interne au worker ou confié à une boucle dédiée, les axes de routage stables et la frontière d’admission durable appliquée.
- `matching_role.discovery_limits` fixe les valeurs numériques compilées : `poll_batch_cap`, lot maximal de tâches prêtes par poll ; `availability_ceiling_seconds`, tolérance de `available_at` aux décalages inférieurs à la seconde entre backends ; `wake_signal_ttl_seconds`, TTL des signaux ; `workflow_task_lease_seconds` et `activity_task_lease_seconds`, baux par défaut. Ces champs permettent de vérifier le contrat sans lire le code du package. Réduire une valeur modifie le protocole.
- `role_catalog` et `authority_surfaces` précisent les interfaces et mutations durables de chaque rôle dans cette révision.
- `shape_assignments` associe chaque forme prise en charge à ses classes de processus et ensembles de rôles autorisés.
- `supported_topologies` résume les familles de déploiement et classes attendues.
- `authority_boundaries` indique les écritures durables permises à chaque rôle pour repérer les écarts avant séparation du déploiement.
- `failure_domains` décrit le premier signe de dégradation visible lorsqu’un rôle tombe.
- `scaling_boundaries` nomme la dimension principale de charge de chaque rôle séparé.
- Les routes hébergées authentifiées refusent si le nœud n’héberge pas l’interface HTTP : `503`, `reason: "topology_role_unavailable"`, `current_shape`, `current_process_class`, `current_roles`, `required_roles` et `missing_roles` permettent de viser un nœud approprié.
- `coordination_health` résume la sûreté de déploiement de la flotte sur `all_namespaces`, avec état, posture HTTP et noms normalisés des avertissements et erreurs de disponibilité. Un blocage amont ajoute `blocked_by`, `message` et `remediation`.
- `coordination_health.checks[]` inclut toujours la vérification figée `activity_path`, à côté de `worker_compatibility`, `task_transport`, `routing_health`, `durable_resume_paths` et des vérifications de projection/planificateur. Équivalent activité de `task_transport`, `activity_path` rapporte les délais dépassés sans application (`timeout_overdue`, `oldest_timeout_overdue_at`, `max_timeout_overdue_age_ms`) et les reprises persistantes (`retrying`, `oldest_retrying_started_at`, `max_retrying_age_ms`). Renommer cette vérification modifie le protocole.
- `coordination_health.routing_drains` résume les cohortes en drainage par file et namespace. `queues_with_drains` supérieur à zéro indique un retrait volontaire du trafic d’au moins une cohorte.
- `migration_path` liste les étapes ordonnées vers une séparation accrue des rôles, sans second moteur. `reversible: true` signifie qu’un retour à une forme moins séparée reste une topologie légale.
- `kernel_invariants` énumère les garanties à préserver : `single_persistence_engine`, `single_worker_protocol`, `single_history_writer`, `single_control_authority_per_run`, `embedded_topology_remains_supported` et `role_split_is_topology_only`. `applies_to` indique les formes couvertes. Les outils de déploiement PEUVENT vérifier ces invariants avant modification.

Sur PHP Server 2.x, la séparation des rôles reste une évolution de topologie, sans second moteur ni autre API de contrôle. En passant de `standalone_server` à `split_control_execution`, l’opérateur lit le même point de découverte. `current_shape`, `current_roles`, `execution_mode`, `matching_role`, `shape_assignments`, `authority_boundaries`, `failure_domains`, `scaling_boundaries` et `migration_path` sont versionnés ensemble afin que les outils interprètent la topologie réellement livrée.

Sur PHP Server 2.x, `topology.kernel_invariants` expose aussi cette contrainte aux outils pour vérifier, avant application, qu’un changement n’introduit ni second moteur de persistance, ni protocole worker divergent, ni second rédacteur d’historique, ni migration irréversible.

Sur PHP Server 2.x, la barrière de rôle ne concerne que les routes API et worker authentifiées. `GET /api/health`, `GET /api/ready` et le `GET /api/cluster/info` authentifié restent disponibles pour découverte, vie du processus et topologie, même sur `scheduler_node`, `matching_node` et `execution_node` sans interface HTTP de contrôle.

Pour les gestionnaires externes indépendants du transporteur, PHP Server 2.x publiait aussi `worker_protocol.external_execution_surface_contract` sur ce point. Le manifeste nomme l’[interface d’exécution externe de niveau activité](/docs/polyglot/external-execution), lie les enveloppes d’entrée/résultat des tâches et conserve relecture, `ContinueAsNew`, ordre signaux/mises à jour/requêtes et interprétation de l’historique dans les véritables runtimes. Le Server natif ne publie ni ce manifeste ni le contrat du transporteur invocable, et refuse les correspondances de gestionnaires d’activité. À partir de la version 3.68.0, il envoie des appels de service aux [transporteurs invocables](/docs/polyglot/invocable-carrier#service-call-invocable-carriers) que l’opérateur configure.

Points importants pour le code client PHP 2.x (pour le Server natif, voir [Capacités du Server](#server-capabilities)) :

- La version applicative est `version`, pas `server_version`.
- Les commandes de tâches se trouvent sous `worker_protocol.server_capabilities.supported_workflow_task_commands`, pas directement sous `worker_protocol`. Le même objet est renvoyé dans chaque réponse worker via `server_capabilities`.
- `worker_protocol.server_capabilities.poll_status` garantit un champ lisible `poll_status` même sans tâche attribuée : `empty`, `throttled`, `unavailable` et `draining` se distinguent sans analyser les messages.
- Les options de commande, dont reprises, délais, politique de fermeture parent et échecs non réessayables, sont aussi dans `server_capabilities` pour négocier sans autre appel de découverte.
- Le seul codec v2 est `capabilities.payload_codecs`, exactement `['avro']`. Les sérialiseurs PHP v1 d’import/drainage sont internes à la migration et ne sont jamais annoncés.

## Connecter les workers {#connecting-workers}

Les workers interrogent Server pour recevoir des tâches et exécutent workflows ou activités. Consultez le [protocole worker](/docs/polyglot/worker-protocol) pour le contrat complet. La matrice des rôles, la résolution du namespace et le payload exact d’enregistrement se trouvent dans [Namespace, authentification et enregistrement](/docs/polyglot/namespace-auth-workers).

### Workers PHP {#php-workers}

Les applications PHP indépendantes du framework et les workers distants utilisent le SDK Server autonome. Ils n’ont pas besoin de Laravel :

<!-- docs-example id="server.php-sdk.install" -->
```bash
composer require %%artifact.phpSdkComposerPackage%%
```

Créez un client et enregistrez les fonctions de workflow ou d’activité avec un worker :

```php
use DurableWorkflow\Client;
use DurableWorkflow\Worker;
use DurableWorkflow\Worker\WorkflowContext;

$client = new Client(
    'http://localhost:8080',
    token: getenv('DURABLE_WORKFLOW_AUTH_TOKEN') ?: null,
    namespace: 'default',
);

$worker = new Worker($client, taskQueue: 'polyglot-php');
$worker->registerWorkflow(
    'invoice',
    static function (WorkflowContext $context, string $invoiceId): array {
        $context->activity('charge-card', [$invoiceId]);

        return ['invoice_id' => $invoiceId, 'status' => 'paid'];
    },
);
$worker->run();
```

Le [guide SDK PHP](/docs/polyglot/php/) décrit client, authentification, payloads et cycle de vie des workers, ainsi que son pont Laravel pour les applications Laravel.

### Workers Python {#python-workers}

Les workers Python utilisent le SDK `durable-workflow` :

```bash
pip install %%artifact.pythonPackagePin%%
```

Voir le [guide SDK Python](/docs/polyglot/python) pour configurer un worker.

### Workers dans un autre langage {#custom-language-workers}

Un langage quelconque peut implémenter un worker :
1. S’enregistrer avec `POST /api/worker/register`
2. Interroger les tâches avec `POST /api/worker/workflow-tasks/poll`, `POST /api/worker/activity-tasks/poll` ou `POST /api/worker/query-tasks/poll`
3. Terminer les tâches avec `POST /api/worker/workflow-tasks/{id}/complete`, `POST /api/worker/activity-tasks/{id}/complete` ou `POST /api/worker/query-tasks/{id}/complete`

Toutes les requêtes exigent :
- `Authorization: Bearer $TOKEN`
- `X-Namespace: your-namespace`
- `X-Durable-Workflow-Protocol-Version: 1.0`

Server vérifie l’existence du namespace. Créez-le avec `POST /api/namespaces` avant d’y envoyer workers ou clients, sinon la réponse est `404` avec `reason: "namespace_not_found"`.

Le [README Server](https://github.com/durable-workflow/server#getting-started-end-to-end-workflow) propose un parcours avec curl.

Consultez [Admission des files](/docs/polyglot/task-queue-admission) pour régler les emplacements des workers, baux actifs côté serveur, budgets par minute et contre-pression des requêtes.

## CLI {#cli}

La [CLI Durable Workflow](/docs/polyglot/cli) donne accès à Server depuis un shell :

```bash
# Install — Linux and macOS
curl -fsSL https://durable-workflow.com/install.sh | sh

# Install — macOS (Homebrew alternative)
brew install durable-workflow/tap/dw

# Install — Windows (PowerShell)
# irm https://durable-workflow.com/install.ps1 | iex

# Configure
export DURABLE_WORKFLOW_SERVER_URL=http://localhost:8080
export DURABLE_WORKFLOW_AUTH_TOKEN=your-token
export DURABLE_WORKFLOW_NAMESPACE=default

# Use
dw server:health
dw workflow:list
dw workflow:start --type=my-workflow --input='["value"]'
dw workflow:start --type=my-workflow --input-file=input.json
```

La [page d’installation CLI](/docs/polyglot/cli#install) propose un installateur qui détecte la plateforme et des binaires directs.

Les commandes de file incluent l’admission des tâches de workflow, activité et requête de lecture. Elles distinguent workers absents, emplacements saturés, plafonds serveur de baux ou de débit, et débordement des requêtes.

## Interface opérateur (Waterline) {#operator-ui-waterline}

À partir de la version 3.52.1, le Server sert Waterline, l’interface opérateur,
sur son propre port. Elle est désactivée par défaut. Activez-la avec un seul
réglage :

```dotenv
DW_WATERLINE_ENABLED=true
```

Ouvrez ensuite `https://<server>/waterline/` et connectez-vous avec un jeton
`viewer`, `operator` ou `admin`. `DW_WATERLINE_PATH` la déplace vers un autre
chemin absolu. L’interface est uniquement en anglais, ne charge rien depuis
d’autres hôtes et n’envoie aucune télémétrie. La
[supervision](/docs/monitoring#built-in-waterline) résume la connexion, les
sessions et les proxys.

L’image de service distincte `durableworkflow/waterline` est obsolète depuis
3.52.1 et reçoit des correctifs de sécurité jusqu’au 2027-06-30. Quittez-la en
suivant [Passer au Waterline intégré au Server](/docs/waterline-migration/).

## Déploiement {#deployment}

Utilisez le [guide des déploiements auto-hébergés](/docs/deployment) pour choisir une topologie prise en charge avant de déployer du trafic de production. Il distingue le développement local, la production mononœud, les petits clusters, le chart Helm pour Kubernetes et les topologies accompagnées.

Le contrat autonome de petit cluster est volontairement étroit : 2 à 3 réplicas natifs du Server derrière un répartiteur de charge sans état, une base MySQL ou PostgreSQL externe partagée, un volume partagé pour les objets de payload externes et des workers dimensionnés indépendamment. Chaque réplica exécute l’API et sa maintenance : il n’y a donc ni Redis, ni worker de file, ni ordonnanceur. Remplacez les réplicas un par un au sein d’une série mineure native selon le [contrat de mise à niveau progressive](/docs/rolling-upgrades), et arrêtez tous les réplicas pour une version qui nécessite `schema-upgrade`. Le clustering SQLite, le multirégion actif/actif et le basculement propre à un fournisseur restent hors de ce contrat jusqu’à leur validation distincte. La section [Petits clusters](/docs/deployment#small-clustered-deployments) contient le contrat complet, et le chart Helm couvre Kubernetes. Le contenu multirégion actif/passif du [guide d’auto-hébergement](/docs/deployment#activepassive-multi-region) est un guide d’évaluation accompagné, et non un contrat 2.0 autonome éprouvé ; chaque région candidate doit toujours partir de la forme documentée monorégion ou petit cluster.

Pour les déploiements de serveur auto-hébergés, partez des images publiées plutôt que de builds de l’arborescence source :

- Docker Hub : `%%artifact.serverDockerHubImage%%`
- GitHub Container Registry : `%%artifact.serverGhcrImage%%`
- Compose avec image publiée : [`docker-compose.published.yml`](%%artifact.serverComposeSourceUrl%%)
- Chart Helm : `%%artifact.helmChartInstallIdentity%%`

Les déploiements de production doivent épingler un tag de version ou un digest d’image, utiliser des identifiants limités par rôle, laisser le Server natif vérifier son schéma au démarrage avant de servir du trafic et prouver la disponibilité avec `/api/ready`, `/api/cluster/info` et l’enregistrement des workers. Ne basculez pas le trafic de production sur la seule base de `/api/health`.

## Référence API {#api-reference}

La [référence API Server](/docs/polyglot/server-api-reference) décrit chaque point d’accès, en-têtes et rôles requis, routes worker, stockage externe des payloads et motifs d’erreur nommés.

Server expose trois interfaces API :

### Plan de contrôle {#control-plane}

Démarrez, décrivez, signalez, interrogez, mettez à jour, annulez et terminez les workflows ; gérez namespaces, files, schedules, attributs de recherche et workers. Chaque requête de contrôle exige `X-Durable-Workflow-Control-Plane-Version: 2`. Son absence entraîne `missing_control_plane_version`.

Principaux points d’accès :
- `POST /api/workflows` : démarrer un workflow
- `GET /api/workflows/{id}` : décrire un workflow
- `POST /api/workflows/{id}/signal/{name}` : envoyer un signal
- `POST /api/workflows/{id}/query/{name}` : requête de lecture
- `POST /api/workflows/{id}/update/{name}` : mise à jour
- `POST /api/workflows/{id}/cancel` : fermer immédiatement comme annulé
- `POST /api/workflows/{id}/terminate` : terminer immédiatement
- `GET /api/workflows/{id}/runs/{runId}/history` : lister l’historique
- `GET /api/workflows/{id}/runs/{runId}/history/export` : exporter un bundle de relecture
- `GET /api/namespaces`, `POST /api/namespaces`, `GET|PUT /api/namespaces/{namespace}` : gérer les namespaces
- `GET /api/workers`, `GET|DELETE /api/workers/{id}` : gérer la flotte
- `GET /api/task-queues`, `GET /api/task-queues/{taskQueue}` : retards, pollers, baux et admission
- `GET|POST /api/schedules`, `GET|PUT|DELETE /api/schedules/{id}`, `POST /api/schedules/{id}/{pause|resume|trigger|backfill}` : gérer les schedules
- `GET|POST|DELETE /api/search-attributes` : gérer les attributs de recherche
- `GET|POST|PUT|DELETE /api/service-endpoints...` : catalogue de services administrateur, services imbriqués, liaisons d’opérations et instantanés durables des appels
- `POST /api/system/repair/pass`, `POST /api/system/activity-timeouts/pass`, `POST /api/system/retention/pass` : passages opérateur

Les réponses de contrôle, y compris les listes d’historique, incluent les métadonnées imbriquées `control_plane` d’opération et de version du contrat de réponse. L’export d’historique ne porte volontairement pas cette enveloppe. Il renvoie le bundle inchangé pour que somme de contrôle et signature facultative couvrent exactement l’artefact reçu.

Une validation échouée renvoie HTTP 422 avec `reason: validation_failed`, `errors` et `validation_errors`. Les routes workflow projettent aussi ces détails dans `control_plane.reason` et `control_plane.validation_errors`. Les commandes ciblant un run renvoient le `run_id` de l’URL dans la réponse et `control_plane.run_id`, pour distinguer commandes d’instance et commandes de run explicite.

La visibilité des files aide à distinguer un retard durable croissant, l’absence d’emplacements worker et les limites d’admission. `GET /api/task-queues` résume chaque file. `GET /api/task-queues/{taskQueue}` ajoute `pollers` et `current_leases`. Les deux exposent `stats.approximate_backlog_count`, `stats.approximate_backlog_age_seconds`, `stats.workflow_tasks.*` et `stats.activity_tasks.*`. Le détail inclut `admission` pour distinguer capacité worker et plafonds serveur ou requêtes. Les débits d’entrée et de distribution de flotte sont `operator_metrics.backlog.tasks_added_last_minute` et `operator_metrics.backlog.tasks_dispatched_last_minute`. Les files exposent le même comparatif via `stats.tasks_added_last_minute` et `stats.tasks_dispatched_last_minute`.

### Protocole worker {#worker-protocol}

Les workers s’enregistrent, interrogent les tâches, envoient des heartbeats et terminent les tâches. En-tête requis : `X-Durable-Workflow-Protocol-Version: 1.0`.

Principaux points d’accès :
- `POST /api/worker/register` : enregistrer un worker
- `POST /api/worker/workflow-tasks/poll` : long poll de tâches workflow
- `POST /api/worker/workflow-tasks/{id}/complete` : terminer une tâche workflow
- `POST /api/worker/query-tasks/poll` : long poll de requêtes de lecture routées par Server
- `POST /api/worker/query-tasks/{id}/complete` : terminer une requête
- `POST /api/worker/query-tasks/{id}/fail` : faire échouer ou refuser une requête
- `POST /api/worker/activity-tasks/poll` : long poll d’activités
- `POST /api/worker/activity-tasks/{id}/complete` : terminer une activité

Voir le [protocole worker](/docs/polyglot/worker-protocol) pour les détails.

### Découverte sans version {#discovery-unversioned}

Seuls les points de découverte et de santé n’exigent **pas** `X-Durable-Workflow-Control-Plane-Version` :

- `GET /api/health` : vérification de vie de la base de données, sans authentification
- `GET /api/ready` : barrière de disponibilité, sans authentification
- `GET /api/cluster/info` : capacités, versions des protocoles et unique codec Avro. Les clients le consultent en premier pour découvrir les versions de contrôle et de worker prises en charge.

## Dépannage {#troubleshooting}

### Les workers ne reçoivent pas de tâches {#workers-not-receiving-tasks}

**À vérifier :**
1. Les workers sont-ils enregistrés ? `curl http://localhost:8080/api/workers -H "Authorization: Bearer $TOKEN" -H "X-Durable-Workflow-Control-Plane-Version: 2" -H "X-Namespace: default"`
2. Interrogent-ils la bonne file ?
3. Le workflow a-t-il démarré sur cette file ?
4. PHP 2.x uniquement : le cache est-il partagé entre les instances Server ?

### Les connexions long poll expirent immédiatement {#long-poll-connections-timing-out-immediately}

**À vérifier :**
1. Le délai du répartiteur est-il supérieur au long poll, par défaut 60 s ?
2. PHP 2.x uniquement : le cache supporte-t-il les verrous atomiques ? Testez `php artisan workflow:v2:doctor --strict`.
3. PHP 2.x uniquement : Redis est-il accessible depuis Server ?

### Erreurs de connexion à la base {#database-connection-errors}

**À vérifier :**
1. Hôte et port corrects ?
2. Identifiants valides ?
3. Base existante ?
4. Natif : Server journalise-t-il un refus de schéma au démarrage ? Il refuse une base PHP ou inconnue tant que la [reprise native](%%artifact.serverTakeoverRunbookUrl%%) n’a pas été exécutée. PHP 2.x : migrations exécutées ? `php artisan migrate:status`

### Échecs d’authentification {#auth-failures}

**À vérifier :**
1. `DW_AUTH_DRIVER` correspond-il à la méthode du client ?
2. Le jeton (ou, sur PHP 2.x, le secret HMAC) est-il identique entre client et Server ?
3. Les en-têtes sont-ils présents : `Authorization: Bearer $TOKEN` ou signature HMAC ?

## Pour aller plus loin {#learn-more}

- [Référence du protocole worker](/docs/polyglot/worker-protocol) : contrat complet des workers
- [Passer une application Laravel en mode service](/docs/laravel-adoption/) : faire passer une application Laravel intégrée ou v1 au Server
- [SDK Python](/docs/polyglot/python) : créer des workers Python
- [CLI](/docs/polyglot/cli) : interface en ligne de commande
- [Dépôt Server](https://github.com/durable-workflow/server) : code, tickets et versions
