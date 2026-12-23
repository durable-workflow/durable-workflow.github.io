---
sidebar_position: 2
title: Installer le Server
description: Démarrer le Durable Workflow Server avec SQLite, PostgreSQL ou MySQL, définir ses jetons et ses espaces de noms, activer sa page web et résoudre les problèmes au démarrage.
tags:
  - server
  - docker
keywords:
  - durable workflow server
  - docker
  - postgresql
  - mysql
---

# Installer le Server {#server}

Le Server conserve l’état de vos workflows et distribue le travail à vos
workers. C’est un seul programme, publié sous forme d’image de conteneur, qui
stocke tout dans une seule base de données.

Si vous n’avez encore exécuté aucun workflow, commencez par le [Démarrage
rapide](/docs/quickstart/). Pour la production, lisez [Exécuter le Server en
production](../deployment.md).

## Démarrer le Server {#quick-start}

| Vous voulez | Utilisez |
| --- | --- |
| l’essayer sur votre machine | [SQLite](#published-image--sqlite) |
| un Server avec PostgreSQL | [PostgreSQL](#published-image-postgresql) |
| un Server avec MySQL | [MySQL](#published-image-mysql), ou le [fichier Compose](#published-image--compose) |

Dans ces exemples, le jeton est `dev-token`, et le Server n’est joignable que
depuis votre propre machine, à l’adresse `http://localhost:8080`.

### Avec SQLite {#published-image--sqlite}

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

La base de données est un fichier dans le volume : elle est donc conservée quand
vous remplacez le conteneur.

### Avec PostgreSQL {#published-image-postgresql}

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

Cela fonctionne aussi avec PostgreSQL 18. Son image range les données ailleurs :
utilisez alors `-v durable-workflow-db:/var/lib/postgresql`. Pour utiliser une
base de données que vous avez déjà, omettez la deuxième commande et mettez vos
propres valeurs dans les variables `DB_`.

### Avec MySQL {#published-image-mysql}

Reprenez les commandes de PostgreSQL, mais avec cette base de données et avec
`DB_CONNECTION=mysql` pour le Server. Si vous avez essayé PostgreSQL auparavant,
[supprimez-le](#clean-up) d’abord, car les deux utilisent les mêmes noms :

```bash
docker run -d --name durable-workflow-db --network durable-workflow \
  -v durable-workflow-db:/var/lib/mysql \
  -e MYSQL_DATABASE=durable_workflow \
  -e MYSQL_USER=durable_workflow \
  -e MYSQL_PASSWORD=change-me \
  -e MYSQL_RANDOM_ROOT_PASSWORD=yes \
  mysql:8.4 --log-bin-trust-function-creators=1
```

Le dernier paramètre est nécessaire, car le Server crée des déclencheurs dans sa
base de données. Sur un MySQL géré, définissez `log_bin_trust_function_creators`
dans son groupe de paramètres.

### Avec Compose {#published-image--compose}

Ceci démarre le Server avec MySQL :

```bash
curl -fsSLO %%artifact.serverComposeUrl%%

export %%artifact.serverImageEnv%%
export DW_AUTH_TOKEN=dev-token

docker compose -f docker-compose.published.yml up -d --wait
```

### Tout supprimer {#clean-up}

Ceci supprime le Server et la base de données de ces exemples, avec toutes les
données :

```bash
docker rm -f durable-workflow-server durable-workflow-db
docker volume rm -f durable-workflow-quickstart durable-workflow-db
docker network rm -f durable-workflow
```

## Paramètres {#configuration}

Tous les paramètres sont des variables d’environnement. Voici ceux dont la
plupart des installations ont besoin :

| Paramètre | Signification |
| --- | --- |
| `DW_AUTH_TOKEN` | Obligatoire. Le jeton qui permet tout, tant que vous n’avez pas défini de [jetons par rôle](#authentication) |
| `DB_CONNECTION` | `sqlite`, `mysql`, `mariadb` ou `pgsql` |
| `DB_HOST`, `DB_PORT`, `DB_DATABASE`, `DB_USERNAME`, `DB_PASSWORD` | Votre base de données |
| `DW_WATERLINE_ENABLED` | `true` active la [page web](#operator-ui-waterline) |
| `DW_HISTORY_RETENTION_DAYS` | Combien de temps les nouveaux espaces de noms conservent les workflows terminés, 30 jours si vous ne le définissez pas |

La [référence de configuration](./server-config-reference.md) les contient tous.

## Jetons {#authentication}

Chaque client et chaque worker envoie un jeton sous la forme
`Authorization: Bearer <token>`. `dw` et les SDK pour Go, PHP et Python le
lisent dans `DURABLE_WORKFLOW_AUTH_TOKEN`, et leurs workers regardent d’abord
dans `DURABLE_WORKFLOW_WORKER_TOKEN`. En Rust et TypeScript, c’est votre
programme qui transmet le jeton.

Avec `DW_AUTH_TOKEN` seul, tout le monde peut tout faire. Avant que d’autres
personnes utilisent le Server, donnez à chaque programme [uniquement le jeton
dont il a besoin](../deployment.md#security) :

```bash
DW_WORKER_TOKEN=worker-secret      # run tasks
DW_OPERATOR_TOKEN=operator-secret  # start, signal and cancel workflows
DW_ADMIN_TOKEN=admin-secret        # namespaces and settings
```

Dès que vous en définissez un, `DW_AUTH_TOKEN` ne permet plus d’exécuter des
workers.

## Espaces de noms {#namespaces}

Un espace de noms sépare les workflows d’une équipe ou d’une application de tous
les autres. Le Server crée `default`, et tout l’utilise sauf indication
contraire. Pour en avoir un autre :

```bash
dw namespace:create production --description="Production workflows" --retention=90
export DURABLE_WORKFLOW_NAMESPACE=production
```

Créez-le avant qu’un worker ou un client l’utilise, sinon le Server répond
`namespace_not_found`. [Espaces de noms et jetons](./namespace-auth-workers.md)
donne les détails.

## La page web {#operator-ui-waterline}

Waterline est la page web du Server. Elle affiche la liste de vos workflows et
chaque étape d’une exécution. Activez-la au démarrage du Server :

```dotenv
DW_WATERLINE_ENABLED=true
```

Ouvrez ensuite `/waterline/` à l’adresse du Server et connectez-vous avec l’un
de ses jetons.

Sur votre propre machine sans HTTPS, définissez aussi
`DW_WATERLINE_COOKIE_SECURE=false`, sinon certains navigateurs oublient aussitôt
la connexion. La page se trouve alors à l’adresse
`http://localhost:8080/waterline/`.
[Supervision](../monitoring.md#built-in-waterline) présente d’autres paramètres.

## Si quelque chose ne fonctionne pas {#troubleshooting}

Consultez d’abord le journal du Server, par exemple avec
`docker logs durable-workflow-server`.

| Problème | Raison |
| --- | --- |
| Le Server s’arrête au premier démarrage avec `native_child_checkpoint_trigger_privilege_required` | MySQL a besoin d’[un paramètre de plus](#published-image-mysql) |
| Il s’arrête avec `native_schema_upgrade_required` | La base de données vient d’une version antérieure. [Mettez le schéma à niveau](../deployment.md#upgrading) |
| Il s’arrête parce qu’il ne reconnaît pas la base de données | La base de données vient de Server 2.x ou appartient à autre chose. Voir [Déplacer les charges entre runtimes](./runtime-migration.md#php-server-2) |
| Chaque requête reçoit une réponse 401 | Le jeton manque ou n’est pas celui du Server |
| Un worker reçoit une réponse 403 | Il utilise `DW_AUTH_TOKEN` alors que vous avez défini l’un des [jetons par rôle](#authentication) |
| Un workflow ne commence pas à s’exécuter | Aucun worker n’écoute sa file de tâches. Comparez la file dans `dw workflow:list` avec `dw worker:list` |
| Des workers signalent parfois une erreur 502 ou 504 | Un [proxy](../deployment.md#worker-long-poll-timeout-budgets) ferme leurs requêtes trop tôt |
