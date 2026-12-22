---
sidebar_position: 2
title: Server
description: Déployez et configurez Durable Workflow Server autonome.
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

Le Server conserve l’état de vos workflows et distribue le travail à vos workers. C’est un seul programme, publié sous forme d’image de conteneur, qui stocke tout dans une seule base de données. Vos clients et vos workers communiquent avec lui en HTTP, en [Go](./go.md), [PHP](./php.md), [Python](./python.md), [Rust](./rust.md) ou [TypeScript](./typescript.md), ou en combinant ces langages.

Si vous n’avez encore exécuté aucun workflow, commencez par le [démarrage rapide](/docs/quickstart/). Si vous utilisez le package Laravel `durable-workflow/workflow`, lisez [Passer une application Laravel en mode service](/docs/laravel-adoption/). Pour quitter PHP Server 2.x, lisez [Déplacer les charges entre runtimes](./runtime-migration.md#php-server-2).

## Démarrage rapide {#quick-start}

| Vous voulez | Utilisez |
| --- | --- |
| l’essayer sur votre machine | [SQLite](#published-image--sqlite) |
| un Server avec PostgreSQL | [PostgreSQL](#published-image-postgresql) |
| un Server avec MySQL | [MySQL](#published-image-mysql), ou le [fichier Compose](#published-image--compose) |
| la production | le [guide de déploiement](/docs/deployment/) |

Au premier démarrage, le Server crée ses tables et le namespace `default`. Il ne démarre pas sans `DW_AUTH_TOKEN`, le jeton qu’envoient vos clients et vos workers. Dans ces exemples, c’est `dev-token`, et le Server n’est joignable que depuis votre machine.

### Image publiée et SQLite {#published-image--sqlite}

```bash
docker rm -f durable-workflow-server >/dev/null 2>&1 || true
docker run -d --name durable-workflow-server \
  -p 127.0.0.1:8080:8080 \
  -v durable-workflow-quickstart:/app/database \
  -e DW_AUTH_TOKEN=dev-token \
  %%artifact.serverDockerHubImage%%

until curl -sf http://localhost:8080/api/ready >/dev/null; do sleep 1; done
echo "The Server is ready."
```

La base de données est un fichier dans le volume : elle survit donc au remplacement du conteneur. Si le Server n’est pas prêt au bout d’une minute, `docker logs durable-workflow-server` en donne la raison.

### Image publiée et PostgreSQL {#published-image-postgresql}

```bash
docker network create durable-workflow

docker run -d --name durable-workflow-db --network durable-workflow \
  -v durable-workflow-db:/var/lib/postgresql/data \
  -e POSTGRES_DB=durable_workflow \
  -e POSTGRES_USER=durable_workflow \
  -e POSTGRES_PASSWORD=change-me \
  postgres:17

docker run -d --name durable-workflow-server --network durable-workflow \
  -p 127.0.0.1:8080:8080 \
  -e DW_AUTH_TOKEN=dev-token \
  -e DB_CONNECTION=pgsql \
  -e DB_HOST=durable-workflow-db \
  -e DB_DATABASE=durable_workflow \
  -e DB_USERNAME=durable_workflow \
  -e DB_PASSWORD=change-me \
  %%artifact.serverDockerHubImage%%

until curl -sf http://localhost:8080/api/ready >/dev/null; do sleep 1; done
echo "The Server is ready."
```

Ces commandes fonctionnent aussi avec PostgreSQL 18. Son image range les données ailleurs : utilisez alors `-v durable-workflow-db:/var/lib/postgresql`. Si vous avez déjà une base de données, omettez la deuxième commande et adaptez les valeurs `DB_`.

### Image publiée et MySQL {#published-image-mysql}

Reprenez les commandes de PostgreSQL en remplaçant la base par celle-ci, et utilisez `DB_CONNECTION=mysql` pour le Server :

```bash
docker run -d --name durable-workflow-db --network durable-workflow \
  -v durable-workflow-db:/var/lib/mysql \
  -e MYSQL_DATABASE=durable_workflow \
  -e MYSQL_USER=durable_workflow \
  -e MYSQL_PASSWORD=change-me \
  -e MYSQL_RANDOM_ROOT_PASSWORD=yes \
  mysql:8.4 --log-bin-trust-function-creators=1
```

Le Server crée des triggers dans sa base. Quand MySQL écrit un journal binaire, ce que MySQL 8 fait par défaut, un utilisateur ordinaire n’y est autorisé qu’avec `log_bin_trust_function_creators=1`. Sans ce réglage, le Server s’arrête à son premier démarrage avec `native_child_checkpoint_trigger_privilege_required`. Sur un MySQL managé, définissez `log_bin_trust_function_creators` dans son groupe de paramètres.

### Image publiée et Compose {#published-image--compose}

Le fichier Compose publié démarre le Server avec MySQL 8.0 :

```bash
curl -fsSLO %%artifact.serverComposeUrl%%

export %%artifact.serverImageEnv%%
export DW_AUTH_TOKEN=dev-token

docker compose -f docker-compose.published.yml up -d --wait
```

Le [guide de déploiement](/docs/deployment#single-node-production) décrit les réglages de production, les sauvegardes et les mises à niveau. Avant de mettre à niveau un Server existant, lisez les [mises à niveau du schéma](../deployment.md#native-schema-upgrade-3-10).

### Nettoyer {#clean-up}

Ces commandes suppriment le Server et la base de ces exemples, avec toutes les données :

```bash
docker rm -f durable-workflow-server durable-workflow-db
docker volume rm -f durable-workflow-quickstart durable-workflow-db
docker network rm -f durable-workflow
```

### Ports {#ports}

| Service | Port | Rôle |
|---------|------|---------|
| API du Server et Waterline | 8080 | Clients, workers et page web. Le fichier Compose le publie sur `127.0.0.1` (`SERVER_BIND_ADDRESS`, `SERVER_PORT`) |
| Base de données | 3306 ou 5432 | Accessible uniquement depuis le réseau Docker dans les exemples ci-dessus |

## Configuration {#configuration}

Le Server se configure par variables d’environnement. Les principaux paramètres sont résumés ci-dessous. Tous les paramètres `DW_*` destinés aux opérateurs sont décrits dans la [référence de configuration](/docs/polyglot/server-config-reference).

### Base de données {#database}

```bash
DB_CONNECTION=mysql
DB_HOST=mysql
DB_PORT=3306
DB_DATABASE=workflow
DB_USERNAME=workflow
DB_PASSWORD=secret
```

`DB_CONNECTION` vaut `sqlite` (par défaut), `mysql`, `mariadb` ou `pgsql`. `DB_PORT` n’est nécessaire que si votre base n’utilise pas son port habituel. Le Server attend une base qui n’accepte pas encore les connexions. La page [Compatibilité des bases de données](./database-support.md) liste les versions.

### Authentification {#authentication}

Le Server natif utilise l’authentification par jeton. Un `DW_AUTH_TOKEN` partagé est obligatoire : le Server refuse de démarrer sans lui. Tant que c’est le seul jeton, il permet tout.

```bash
DW_AUTH_DRIVER=token
DW_AUTH_TOKEN=your-secret-token-here
```

Chaque requête doit envoyer `Authorization: Bearer your-secret-token-here`.

Pour limiter les privilèges des clients, ajoutez des jetons par rôle et donnez aux workers et aux applications le jeton plus restreint. Le jeton partagé agit alors comme un jeton administrateur et ne peut plus interroger les files. Gardez-le secret.

```bash
DW_AUTH_DRIVER=token
DW_AUTH_TOKEN=shared-secret
DW_WORKER_TOKEN=worker-secret
DW_OPERATOR_TOKEN=operator-secret
DW_ADMIN_TOKEN=admin-secret
```

Les jetons worker permettent l’enregistrement, le polling, les heartbeats et la fin des tâches. Les jetons opérateur peuvent démarrer, lister, interroger, mettre à jour, réparer, annuler, terminer, archiver et observer les workflows, et leur envoyer des signaux. Les jetons administrateur accèdent notamment à la gestion des namespaces et de la rétention.

Une image publiée refuse `DW_AUTH_DRIVER=none`, qui admettrait chaque requête en tant qu’administrateur.

### Rétention {#retention}

Le Server sélectionne l’historique des runs fermés à nettoyer selon la rétention du namespace. La durée bornée par défaut se configure ainsi :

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

#### Vérifier une modification de la rétention {#review-a-retention-change}

Avant de raccourcir la rétention, examinez les dates de fermeture et préservez l’historique requis. Exportez les runs importants via l’[API d’export](./server-api-reference.md#workflow-control-plane) et conservez des sauvegardes récupérables de la base et des payloads externes. Un export de relecture doit conserver ses objets référencés et ne remplace pas une sauvegarde de la base et du stockage.

##### Prévisualiser et appliquer une modification de la rétention {#preview-and-apply-a-retention-change}

Le Server natif 3.30.0 et versions ultérieures peut montrer l’effet d’une politique proposée avant son entrée en vigueur, puis ne l’appliquer que tant que cette prévisualisation reste valable. Les deux routes exigent un identifiant administrateur. `PUT /api/namespaces/{namespace}`, décrit plus bas, ne change pas. Il active toujours une politique immédiatement, sans plan ni confirmation, si bien que les clients existants continuent de fonctionner.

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
| `policy_revision`, `plan_revision` | Les valeurs à renvoyer quand vous appliquez le plan. `policy_revision` identifie la politique actuelle du namespace. `plan_revision` lie le plan à cette politique et à cette proposition exacte. |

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

Les vérifications et la mise à jour de la politique s’exécutent dans une seule transaction d’écriture, si bien qu’aucune autre modification de politique ne peut s’intercaler. Le Server refuse d’appliquer le plan, sans rien changer, lorsque :

| Statut et motif | Cause | Étape suivante |
| --- | --- | --- |
| `409 retention_policy_revision_stale` | Le namespace a changé après le plan. La réponse porte la `policy_revision` actuelle. | Demandez et examinez un nouveau plan. |
| `409 retention_plan_revision_mismatch` | La politique envoyée n’est pas celle qui a été planifiée. | Envoyez la politique planifiée, ou planifiez d’abord cette politique. |
| `422 retention_pruning_confirmation_required` | La proposition est rétroactive et `confirm_retroactive_pruning` ne vaut pas `true`. | Examinez les runs nouvellement éligibles et vos sauvegardes, puis confirmez. |
| Erreurs de validation `422`, `422 invalid_namespace_definition` | Une révision manque, ou la proposition enfreint les règles de la mise à jour du namespace. | Corrigez la requête et planifiez de nouveau si la proposition change. |

Quand le plan est appliqué, la réponse suit le schéma `durable-workflow.v2.retention-apply.v1`. Elle indique `applied_at`, `retroactive`, `confirmed_retroactive_pruning`, la `previous_policy` avec sa `previous_policy_revision`, et la `policy` appliquée avec sa nouvelle `policy_revision`. Un plan qui modifie le mode ou les jours de rétention ne peut pas être appliqué deux fois, car son application change la révision. Un plan qui propose le mode et les jours actuels laisse la politique inchangée, mais modifie quand même `updated_at`, ce qui peut rendre périmés d’autres plans en attente pour le namespace. L’appliquer de nouveau n’est accepté que si le `updated_at` stocké n’a pas changé (sur PostgreSQL, MySQL et MariaDB, la même seconde stockée), et réécrit alors la même politique. Sinon, la demande est refusée comme périmée.

Appliquer le plan ne modifie que la politique du namespace. Cela ne marque, n’archive et ne supprime aucun run, et n’ouvre aucun délai de grâce. La politique est active à partir de `applied_at`. Chaque passage de rétention ultérieur supprime les runs fermés et non archivés au-delà de la date limite telle qu’elle est lors de ce passage. Cela peut inclure des runs fermés ou devenus plus anciens après le plan, et ignore les runs archivés ou bloqués à ce moment.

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

La modification n’est ni une prévisualisation du nettoyage ni un délai de grâce : les heartbeats ordinaires peuvent déjà déclencher un petit passage de rétention limité après le changement. La boucle de maintenance du Server, exécutée chaque minute, et les passages système explicites peuvent aussi traiter les runs éligibles. Sauvegardez et vérifiez **avant** de raccourcir la politique.

#### Nettoyage et protections {#retention-cleanup-and-protections}

`POST /api/system/retention/pass` sans `run_ids` sélectionne les runs expirés selon la politique actuelle, jusqu’à sa limite. Inspectez `pruned`, `skipped`, `failed` et les motifs par run pour distinguer sélection et suppression réellement terminée.

:::warning Les identifiants de run explicites contournent la sélection par âge

Fournir `run_ids` cible directement ces runs fermés, même plus récents que la fenêtre bornée actuelle. Le Server ne vérifie pas s’ils sont expirés. Contrôlez chaque run visé, car la suppression est définitive. Omettez `run_ids` pour le nettoyage ordinaire selon l’âge.

:::

Les passages ignorent les runs archivés et les namespaces en mode `forever`. L’archive conserve l’historique dans la même base, sans créer de sauvegarde indépendante. D’autres blocages, comme du travail d’activité détachée inachevé, peuvent aussi empêcher la suppression. Vérifiez le motif rapporté plutôt que de supposer qu’un run sélectionné a été supprimé.

Pour garder l’historique au-delà de la limite de 365 jours, choisissez entre le conserver en base et tenir à jour des exports indépendants vérifiés. La [procédure d’historique long terme](../retention.md#keeping-history-beyond-database-retention) couvre la sélection par `CloseTime`, la pagination, les objets externes et le rapprochement des exports avant suppression. L’API publiée n’a pas de désarchivage. Un run archivé ne peut donc plus être supprimé par les passages de rétention du Server.

Un export d’historique préserve les références externes, pas une copie indépendante de leurs objets. Sur le Server natif 3.0.3 ou ultérieur, `dw workflow:history-archive` (dw 2.13.0 ou ultérieur, identifiant administrateur) écrit une archive autonome vérifiée. Elle contient l’export, les octets exacts de chaque objet externe qu’il référence, un manifeste de leurs empreintes et un reçu. L’archive reste lisible après que la rétention a nettoyé le run, et sans le Server ni son stockage de payloads. Consultez les [commandes d’archive d’historique](./cli-reference.md#history-archives) et le [guide du format d’archive](https://github.com/durable-workflow/server/blob/main/docs/history-archives.md) du Server. Le Server natif 3.30.0 ajoute seulement le vérificateur hors ligne `durable-workflow-server history-archive verify`. Refusez aussi les historiques déjà nettoyés plutôt que de faire confiance à leur indicateur `history_complete` : le cas connu de fausse complétude reste ouvert dans [Workflow #856](https://github.com/durable-workflow/workflow/issues/856).

Le nettoyage supprime l’historique, les détails associés et les payloads externes éligibles. Allonger la politique ensuite ne les récupère pas.

### Namespaces {#namespaces}

Le Server natif crée le namespace `default` en même temps que son schéma au démarrage, et une requête qui omet l’en-tête de namespace utilise `default`.

Créez les namespaces par l’API :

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

Renvoie `200 OK` lorsque le Server parvient à exécuter une requête triviale sur sa base de données :

```json
{"status":"serving","checks":{"database":true}}
```

Si cette requête échoue, la route renvoie `503 Service Unavailable` avec `"status":"degraded"` et `"database":false`. Comme une panne de base fait échouer cette vérification, ne l’utilisez pas comme sonde de vie déclenchant un redémarrage. Le chart Helm utilise une sonde de vie TCP et confie la disponibilité à `/api/ready`.

### Disponibilité au trafic {#readiness}

```bash
curl http://localhost:8080/api/ready
```

`/api/ready` est la barrière de déploiement. Elle ne renvoie `200 OK` que si la boucle interne des temporisateurs et de la maintenance tourne sans erreur et si le Server peut lire chaque table requise par son schéma :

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

Le Server crée ou vérifie son schéma au démarrage et refuse de démarrer sur une base qu’il ne connaît pas.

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
- Les commandes de tâche workflow se trouvent sous `worker_protocol.server_capabilities.supported_workflow_task_commands`.
- Depuis 3.5.0, `worker_protocol.server_capabilities` annonce `sticky_execution` et `sticky_history_suffix`. Depuis 3.4.0, il annonce `activity_workflow_continuation`. Depuis 3.31.2, cet objet inclut aussi `2` dans `supported_versions` et un membre `v2`. Les workers du PHP SDK 3.38.0 et suivants utilisent la version 2 par défaut lorsque le Server l'annonce, et terminent sinon les activités par la voie ordinaire. Les workers des versions antérieures du PHP SDK n'utilisent la capacité qu'après leur propre activation. Dans notre benchmark de 200 workflows à cinq étapes, la version 2 a réduit la durée médiane de 27 à 29 % ([mesure](https://github.com/durable-workflow/server/issues/1181#issuecomment-7236357754)).
- Un indicateur de capacité à `false` désigne une fonctionnalité ou un contrat publié que le natif ne sert pas. `response_compression` est vide, car le natif envoie des réponses non compressées.
- `native_unqualified` liste les parties de la réponse que ce Server omet, avec la raison.
- Depuis 3.1.0, le natif sert aussi `supported_sdk_versions` et `client_compatibility`, que lisent `server:info` et `doctor` de la CLI. `client_compatibility.authority` vaut `"protocol_manifests"` : vérifiez les manifestes de protocole, et non les plages de SDK, avant d’appeler l’API.
- Le seul codec de payload est Avro : `capabilities.payload_codecs` vaut exactement `["avro"]`.
- La réponse contient aussi les manifestes `auth_composition_contract`, `principal_attribution_contract`, `service_catalog_read_contract` et `message_streams_contract`.
- `worker_protocol` ne contient que `version`, `server_capabilities` et, depuis 3.31.5, `negotiation`, qui décrit l’admission par défaut des en-têtes de worker.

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

Waterline est la page web du Server. Elle liste vos workflows et montre chaque
étape d’un run. Elle est désactivée par défaut. Activez-la au démarrage du
Server :

```dotenv
DW_WATERLINE_ENABLED=true
```

Ouvrez ensuite `/waterline/` à l’adresse du Server, par exemple
`https://server.example.com/waterline/`, et connectez-vous avec un jeton
`viewer`, `operator` ou `admin`, ou avec `DW_AUTH_TOKEN`. Tant que Waterline est
désactivée, cette adresse répond seulement
`Invalid or missing authentication token.`

Sur votre machine, sans HTTPS, définissez aussi
`DW_WATERLINE_COOKIE_SECURE=false`, sinon certains navigateurs ne conservent pas
la connexion. Ouvrez ensuite `http://localhost:8080/waterline/`.

`DW_WATERLINE_PATH` déplace la page vers un autre chemin absolu. Elle est
uniquement en anglais, ne charge rien depuis d’autres hôtes et n’envoie aucune
télémétrie. La [supervision](/docs/monitoring#built-in-waterline) décrit les
sessions et les proxys.

L’image de service distincte `durableworkflow/waterline` est obsolète depuis
3.52.1 et reçoit des correctifs de sécurité jusqu’au 2027-06-30. Quittez-la en
suivant [Passer au Waterline intégré au Server](/docs/waterline-migration/).

## Déploiement {#deployment}

Utilisez le [guide des déploiements auto-hébergés](/docs/deployment) pour choisir une topologie prise en charge avant de déployer du trafic de production. Il distingue le développement local, la production mononœud, les petits clusters, le chart Helm pour Kubernetes et les topologies accompagnées.

Le contrat autonome de petit cluster est volontairement étroit : 2 à 3 réplicas natifs du Server derrière un répartiteur de charge sans état, une base MySQL ou PostgreSQL externe partagée, un volume partagé pour les objets de payload externes et des workers dimensionnés indépendamment. Chaque réplica exécute l’API et sa maintenance : il n’y a donc ni Redis, ni worker de file, ni ordonnanceur. Remplacez les réplicas un par un au sein d’une série mineure native selon le [contrat de mise à niveau progressive](/docs/rolling-upgrades), et arrêtez tous les réplicas pour une version qui nécessite `schema-upgrade`. Le clustering SQLite, le multirégion actif/actif et le basculement propre à un fournisseur restent hors de ce contrat jusqu’à leur validation distincte. La section [Petits clusters](/docs/deployment#small-clustered-deployments) contient le contrat complet, et le chart Helm couvre Kubernetes. Le contenu multirégion actif/passif du [guide d’auto-hébergement](/docs/deployment#activepassive-multi-region) est un guide d’évaluation accompagné, et non un contrat autonome éprouvé ; chaque région candidate doit toujours partir de la forme documentée monorégion ou petit cluster.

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

### Les connexions long poll expirent immédiatement {#long-poll-connections-timing-out-immediately}

**À vérifier :**
1. Le délai du répartiteur est-il supérieur au long poll, par défaut 60 s ?

### Erreurs de connexion à la base {#database-connection-errors}

**À vérifier :**
1. Hôte et port corrects ?
2. Identifiants valides ?
3. Base existante ?
4. Le Server journalise-t-il `native_child_checkpoint_trigger_privilege_required` ? Il manque alors à MySQL [un réglage supplémentaire](#published-image-mysql).
5. Le Server journalise-t-il un refus de schéma au démarrage ? Il refuse une base qu’il ne connaît pas. Pour une base de Server 2.x, consultez [Déplacer les charges entre runtimes](./runtime-migration.md#php-server-2).

### Échecs d’authentification {#auth-failures}

**À vérifier :**
1. `DW_AUTH_DRIVER` correspond-il à la méthode du client ?
2. Le jeton est-il identique entre le client et le Server ?
3. L’en-tête d’authentification est-il présent ? `Authorization: Bearer $TOKEN`

## Pour aller plus loin {#learn-more}

- [Référence du protocole worker](/docs/polyglot/worker-protocol) : contrat complet des workers
- [Passer une application Laravel en mode service](/docs/laravel-adoption/) : faire passer une application Laravel intégrée ou v1 au Server
- [SDK Python](/docs/polyglot/python) : créer des workers Python
- [CLI](/docs/polyglot/cli) : interface en ligne de commande
- [Dépôt Server](https://github.com/durable-workflow/server) : code, tickets et versions
