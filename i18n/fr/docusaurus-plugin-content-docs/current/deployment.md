---
title: Exécuter le Server en production
description: Installer le Server pour la production sur une machine, sur plusieurs ou sur Kubernetes, avec jetons, HTTPS, sauvegardes et mises à niveau.
tags:
  - deployment
  - operations
  - kubernetes
  - docker
keywords:
  - production
  - docker compose
  - helm
  - sauvegarde
  - mise à niveau
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Exécuter le Server en production {#self-hosting-deployments}

Le Server se compose d’un programme et d’une base de données. Il n’a besoin ni
de planificateur, ni de file, ni de Redis, et il crée ses tables au premier
démarrage. Vos workers sont des programmes distincts qui s’y connectent.

Choisissez où il s’exécute :

| Vous avez | Utilisez |
| --- | --- |
| Une machine | [Docker Compose](#single-node-production) avec MySQL. Le choix habituel pour commencer |
| Kubernetes | [Le chart Helm](#helm-chart-for-kubernetes) avec votre propre base de données |
| Plusieurs machines, parce que l’API doit rester joignable quand l’une s’arrête | [Plusieurs Servers](#small-clustered-deployments) derrière un répartiteur de charge |

Pour essayer le Server sur votre propre machine, la [page du
Server](./polyglot/server.md) contient des commandes plus courtes.

## Choisir une base de données {#database}

| Base de données | Versions que nous testons | Convient pour |
| --- | --- | --- |
| SQLite | intégrée | Un seul Server, pour essayer |
| PostgreSQL | 17 et 18 | La production |
| MySQL | 8.0 et 8.4 | La production |
| MariaDB | 10.11 | Si vous l’exploitez déjà. Testez-la d’abord avec votre charge |

Prenez une version que son éditeur maintient encore. Nous ne testons pas TiDB,
Vitess, PlanetScale ni les autres bases de données distribuées.

## Une seule machine {#single-node-production}

1. Téléchargez le fichier Compose :

   ```bash
   curl -fsSLO %%artifact.serverComposeUrl%%
   ```

2. Enregistrez vos paramètres dans `durable-workflow.prod.env`, hors du dépôt de
   code source. Remplacez chaque valeur qui commence par `replace`, par exemple
   par la sortie de `openssl rand -hex 32` :

   ```env
   %%artifact.serverImageEnv%%

   DB_DATABASE=durable_workflow
   DB_USERNAME=workflow
   DB_PASSWORD=replace-with-random-password
   DB_ROOT_PASSWORD=replace-with-random-root-password

   DW_AUTH_TOKEN=replace-with-random-shared-token
   DW_WORKER_TOKEN=replace-with-worker-token
   DW_OPERATOR_TOKEN=replace-with-operator-token
   DW_ADMIN_TOKEN=replace-with-admin-token
   ```

3. Démarrez le Server :

   ```bash
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml up -d --wait
   ```

4. Vérifiez qu’il répond :

   ```bash
   curl http://localhost:8080/api/ready
   ```

Le Server n’écoute que sur `127.0.0.1:8080`, et MySQL n’est pas joignable de
l’extérieur. Avant que d’autres personnes l’utilisent, suivez les deux sections
suivantes.

## Jetons et HTTPS {#security}

- **Placez un proxy inverse avec HTTPS devant le Server.** Celui-ci ne fournit
  pas HTTPS lui-même. Laissez au proxy assez de temps pour les [longues
  requêtes](#worker-long-poll-timeout-budgets) des workers.
- **Donnez à chaque programme uniquement le jeton dont il a besoin :**

  | Jeton | Pour |
  | --- | --- |
  | `DW_WORKER_TOKEN` | Les workers |
  | `DW_OPERATOR_TOKEN` | Votre application, `dw` et les personnes qui démarrent des workflows, leur envoient des signaux ou les annulent |
  | `DW_ADMIN_TOKEN` | Les espaces de noms et les paramètres |
  | `DW_AUTH_TOKEN` | Personne. Il permet tout ce que permet un jeton d’administration. Gardez-le secret |

- **Chiffrez la connexion à la base de données** si elle se trouve sur une autre
  machine, voir [TLS de la base de
  données](./polyglot/server-config-reference.md#database-tls).
- **Les arguments, les résultats et les messages d’erreur sont stockés tels
  quels.** S’ils contiennent des données personnelles, [chiffrez-les dans le
  SDK](./polyglot/payload-protection.md) et définissez combien de temps les
  workflows terminés sont [conservés](./retention.md). Les identifiants de
  workflow et les attributs de recherche ne sont jamais chiffrés.

## Sauvegardes {#backups}

Sauvegardez deux choses ensemble, avant chaque mise à niveau et à intervalles
réguliers :

- **La base de données.** Elle contient tous les workflows.
- **Le volume `server_storage`,** monté sur `/app/storage`. Il contient les
  [grandes valeurs](./features/external-payload-storage.md), si vous les stockez
  hors de la base de données.

Conservez avec la sauvegarde le fichier de paramètres et la version de l’image.
La [procédure de sauvegarde et de
restauration](https://github.com/durable-workflow/server/blob/main/docs/self-hosted-backup-and-restore.md)
détaille toutes les étapes. Essayez la restauration une fois avant d’en avoir
besoin.

## Mettre le Server à niveau {#upgrading}

Lisez les [notes de
version](https://github.com/durable-workflow/server/releases) de toutes les
versions entre la vôtre et la nouvelle. Elles indiquent si le schéma de la base
de données change.
Le Server 3.77.1 a aussi besoin de
[nouveaux workers](./compatibility.md#runtime-protocol-compatibility).
Après le Server 3.79.0,
[mettez aussi à jour les workers](./compatibility.md#after-server-3-79).

**Le schéma reste le même :** faites une sauvegarde, modifiez `DW_SERVER_IMAGE`
dans les paramètres, puis exécutez :

```bash
docker compose --env-file durable-workflow.prod.env \
  -f docker-compose.published.yml up -d --wait
```

Avec plusieurs Servers, [remplacez-les l’un après
l’autre](./polyglot/worker-build-id-rollout.md#replace-servers).

**Le schéma change :** tous les Servers doivent s’arrêter.

1. Arrêtez le Server et laissez tourner la base de données :

   ```bash
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml stop server
   ```

2. Faites une sauvegarde. C’est le seul moyen de revenir en arrière, car un
   Server plus ancien refuse le nouveau schéma.
3. Modifiez `DW_SERVER_IMAGE` dans les paramètres, puis démarrez le Server comme
   ci-dessus. Il met lui-même le schéma à niveau.

Vous pouvez sauter des versions si aucune exécution n’est ouverte. Seule une version antérieure à 3.59.0 demande
d’abord [une étape avec Server 3.75.1](https://github.com/durable-workflow/server/blob/main/docs/upgrading.md#from-358-or-older).

## Workflows qui attendent pendant des mois {#long-waits}

Si vos workflows attendent des semaines ou des mois, cherchez les anciennes
exécutions avant de passer le Server ou un SDK à une nouvelle version mineure.

**Une exécution ouverte se poursuit après le passage à la version mineure suivante,**
par exemple de 3.77 à 3.78, avec tous les SDK. Une exécution commencée deux versions
mineures plus tôt peut s’arrêter avec une erreur. Les versions correctives, comme de
3.77.1 à 3.77.2, ne comptent pas.

Cherchez donc les exécutions commencées avant votre dernier passage à une version
mineure. Indiquez l’heure de ce passage, et faites-le dans chaque namespace :

```bash
dw workflow:list --status=running --query='StartTime < "2026-12-24T18:00:00Z"'
```

Si la liste est vide, faites la mise à niveau. Sinon, vous avez deux possibilités :

- **Attendez avant de mettre à niveau,** jusqu’à la fin de ces exécutions.
- **Faites-les continuer dans une nouvelle exécution.** Celle-ci a un historique neuf,
  écrit par la version que vous utilisez maintenant. Elle se poursuit donc aussi après
  la prochaine mise à niveau.

Pour la seconde possibilité, le workflow doit être prêt. Faites-le attendre sa date ou
un signal, selon ce qui arrive en premier, puis
[continuer dans une nouvelle exécution](./features/continue-as-new.md) à l’arrivée du
signal. Passez la date en argument, pas le nombre de jours. Envoyez ensuite le signal
aux exécutions de la liste :

```bash
dw batch:signal renew --manifest=renew.jsonl \
  --query='StartTime < "2026-12-24T18:00:00Z"'
```

Relancez la première commande. Si elle affiche encore des exécutions, renvoyez le signal
avec un nouveau fichier manifeste. Quand la liste est vide, vous pouvez mettre à niveau.

### Si une exécution s’arrête après une mise à niveau {#stopped-after-upgrade}

L’exécution reste ouverte, et vous trouvez l’erreur dans le journal du worker et dans
[Waterline](./monitoring.md#built-in-waterline). Le worker compare chaque étape avec
l’historique : il s’arrête donc au lieu de prendre un autre chemin. Revenez à la version
du SDK que vous utilisiez avant, et l’exécution reprend là où elle était. Cela fonctionne
tant que le Server accepte cette version.

## Kubernetes {#helm-chart-for-kubernetes}

Il vous faut une base de données hors du chart et deux Secrets : l’un avec
`DB_USERNAME` et `DB_PASSWORD`, l’autre avec les [jetons](#security).

```bash
helm install durable-workflow \
  %%artifact.helmChartRepository%% \
  --version %%artifact.helmChartVersion%% \
  --namespace durable-workflow --create-namespace \
  -f my-values.yaml
```

Le [README du
chart](https://github.com/durable-workflow/server/tree/main/k8s/helm/durable-workflow)
contient un `my-values.yaml` complet. Bon à savoir :

- Le chart %%artifact.helmChartVersion%% installe le Server
  %%artifact.helmChartAppVersion%%. Chacun a son propre numéro de version.
- Un seul Server tourne par défaut. Pour en avoir plusieurs, le chart demande un
  volume que plusieurs pods peuvent utiliser, `ReadWriteMany`.
- Avant une mise à niveau, lisez les [notes de mise à
  niveau](%%artifact.helmChartUpgradeUrl%%) de toutes les versions
  intermédiaires du chart. Quand le schéma change, ramenez le Server à zéro
  réplique, faites une sauvegarde et effectuez la mise à niveau avec
  `native.schemaUpgrade.enabled=true`.

### Vos workers sur Kubernetes {#sdk-workers-on-kubernetes}

Un worker est un Deployment ordinaire avec votre propre image. Créez d’abord le
Secret :

```bash
kubectl -n durable-workflow create secret generic orders-worker-auth --from-literal=token="$DW_WORKER_TOKEN"
```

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

Go, PHP et Python lisent eux-mêmes [ces
variables](./polyglot/sdk-environment.md). En Rust et TypeScript, c’est votre
programme qui les lit. Un worker n’a pas de port HTTP, donc pas non plus de
contrôle de santé. Pour voir s’il fonctionne, exécutez
`dw task-queue:describe orders`.

### Arrêter un worker sans perdre de travail {#sdk-worker-pod-shutdown}

Docker et Kubernetes envoient SIGTERM, attendent, puis tuent le conteneur. Dès
le signal, le worker ne demande plus de nouvelles tâches et termine celles en cours, avec
leurs activités locales. Une tâche déjà en route vers lui n’est pas perdue : ce worker la
fait encore, ou un autre la reçoit.

| SDK | Ce que vous faites | Délai pour terminer, par défaut |
| --- | --- | --- |
| Go | Passez à `Run` un contexte issu de `signal.NotifyContext(ctx, syscall.SIGTERM)` | 20 secondes |
| PHP | Rien. L’extension `pcntl` doit être installée | Jusqu’à la fin de l’activité |
| Python | Rien, `await worker.run()` s’en charge | 30 secondes |
| Rust | `worker.run_until(stop_signal())` | 25 secondes |
| TypeScript | Passez à `run({ signal })` un `AbortSignal` qui se déclenche sur SIGTERM | 25 secondes |

- **Donnez au conteneur plus de temps qu’au worker.** Docker le tue après
  10 secondes, et Kubernetes après 30. Définissez `stop_grace_period` dans votre
  fichier Compose, ou `terminationGracePeriodSeconds` comme dans l’exemple
  ci-dessus.
- Démarrez votre programme directement, et non par un shell, sinon il ne reçoit
  jamais le signal : `ENTRYPOINT ["python", "worker.py"]`.
- Une activité plus longue que ce délai est interrompue, puis
  [relancée](./defining-workflows/activities.md#options).

### Réduire les workers à zéro {#sdk-workers-from-zero}

KEDA peut démarrer des workers quand des tâches arrivent. Définissez
`DW_METRICS_TOKEN` sur le Server, laissez Prometheus lire
`/metrics?namespace=default`, et mettez à l’échelle d’après cette requête :

```promql
(
  sum(dw_task_queue_dispatchable_tasks{namespace="default",task_queue="orders"})
  + sum(dw_task_queue_leased_tasks{namespace="default",task_queue="orders"})
)
or (vector(0) and on() up{job="durable-workflow-server"} == 1)
```

Les [fichiers
d’exemple](https://github.com/durable-workflow/server/tree/main/k8s/helm/examples/autoscaling)
contiennent tout le nécessaire.

## Plusieurs Servers {#small-clustered-deployments}

Avec plusieurs Servers, l’API reste joignable quand l’un s’arrête. Un workflow
donné n’en devient pas plus rapide, et les
[planifications](./features/schedules.md#pass-size-and-bursts) ne démarrent pas
plus vite non plus.

| Il faut à tous les Servers | Sinon |
| --- | --- |
| La même base de données PostgreSQL ou MySQL. SQLite ne fonctionne qu’avec un seul Server | Ils ne peuvent pas se partager le travail |
| Le même volume sur `/app/storage` | L’un ne peut pas lire les grandes valeurs qu’un autre a stockées |
| Les mêmes jetons et la même `DW_SERVER_KEY` | Un jeton fonctionne sur un Server et échoue sur un autre |
| Chacun son propre `DW_SERVER_ID`, par défaut le nom d’hôte | Vous ne voyez pas lequel a répondu |
| Un répartiteur de charge qui interroge `GET /api/ready` | Des requêtes arrivent à un Server qui a perdu sa base de données |
| Quatre [connexions à la base de données](#sql-connection-budgets) chacun | Certains ne peuvent pas se connecter |

Le répartiteur de charge peut envoyer chaque requête à n’importe quel Server.
Créez le schéma avant de démarrer le premier : exécutez l’image une fois avec la
commande `schema-bootstrap`.

**Vérifiez le volume,** car `dw storage:test` ne teste que le Server qui répond :

```bash
docker exec server-a touch /app/storage/shared-check
docker exec server-b ls /app/storage/shared-check
docker exec server-a rm /app/storage/shared-check
```

Ces limites s’appliquent à chaque Server, le total augmente donc avec leur
nombre : `DW_WORKER_LONG_POLL_MAX_CONCURRENT`,
`DW_QUERY_TASK_POLL_MAX_CONCURRENT` et `DW_AUTH_FAILURE_LIMIT`. Indiquez votre
répartiteur de charge dans `DW_TRUSTED_PROXIES`, sinon tous les clients
partagent un même compteur de connexions refusées.

Nous testons cela avec deux et trois Servers. Pendant un basculement de la base
de données elle-même, `/api/ready` échoue et les clients reçoivent des erreurs
jusqu’à son retour. **Nous n’avons pas publié de test de basculement complet :**
répétez le vôtre avant d’en dépendre. Une installation ne peut pas s’exécuter
dans plusieurs régions à la fois. Pour des projets plus ambitieux,
l’[assistance](./support.md) peut vous aider.

## Délais des proxys {#worker-long-poll-timeout-budgets}

Quand il n’y a rien à faire, la demande de travail d’un worker reste ouverte
jusqu’à 60 secondes. Si un proxy, un répartiteur de charge ou un pare-feu la
ferme plus tôt, des erreurs 502 et 504 apparaissent dans le journal du worker et
les tâches démarrent plus tard.

**Autorisez au moins 75 secondes sans données** à chaque maillon. Dans Nginx :

```nginx
proxy_read_timeout 75s;
```

## Connexions à la base de données {#sql-connection-budgets}

Chaque Server en ouvre au plus quatre. Pendant que vous remplacez les Servers
l’un après l’autre, il y en a un de plus. Les sauvegardes et d’autres outils en
ont aussi besoin. Les workers et les clients ne se connectent pas à la base de
données.

Entre le Server et PostgreSQL, un gestionnaire de connexions comme PgBouncer
peut casser les transactions et les requêtes préparées. Connectez-vous
directement, ou testez d’abord votre gestionnaire et son mode.

## Contrôles de santé {#readiness-contract}

| Adresse | Utilité |
| --- | --- |
| `GET /api/ready` | Pour les répartiteurs de charge, et pour attendre un nouveau Server. Répond 200 quand la base de données est lisible et que son schéma convient |
| `GET /api/health` | Pour un coup d’œil rapide. Échoue quand la base de données est absente ; ne redémarrez donc pas le Server pour cela |

Aucune des deux ne demande de jeton. Pour les métriques et les alertes,
consultez [Supervision](./monitoring.md).
