---
sidebar_position: 14
title: Passer au Waterline intégré au Server
description: Quittez l'image de service Waterline obsolète pour l'interface opérateur intégrée au Server, avec la correspondance de chaque réglage WATERLINE_* vers son remplaçant.
tags:
  - Waterline
  - operations
  - migration
keywords:
  - migration Waterline
  - obsolescence de l'image de service Waterline
  - DW_WATERLINE_ENABLED
  - interface opérateur intégrée
  - réglages WATERLINE_
---

# Passer au Waterline intégré au Server {#moving-to-the-servers-built-in-waterline}

À partir de Server 3.52.1, le Server sert Waterline, l'interface opérateur,
sur son propre port. Vous n'exécutez plus de conteneur Waterline distinct à
côté du Server. Ce guide fait passer un déploiement de l'image de service
Waterline à l'interface intégrée.

| Distribution | Statut | Prise en charge |
| --- | --- | --- |
| Waterline intégré au Server (3.52.1 et versions ultérieures) | Actuelle | Prise en charge avec chaque version du Server. |
| Image de service `durableworkflow/waterline` (dernière version 2.25.12) | **Obsolète** depuis Server 3.52.1. Annoncé le 2026-12-11. | Correctifs de sécurité jusqu'au **2027-06-30**. Plus prise en charge après cette date. |
| Paquet Composer `durable-workflow/waterline` 2.x (Laravel embarqué) | Figé | Pris en charge. Les correctifs de sécurité continuent. Aucune nouvelle fonctionnalité, et rien n'est retiré pour les utilisateurs existants. |

Seule l'image de service est obsolète. Si vous installez le paquet Composer
dans une application Laravel, rien dans ce guide n'est obligatoire : le paquet
continue de fonctionner comme aujourd'hui. Cela couvre aussi l'adaptateur de
service du paquet hébergé par Laravel (`WATERLINE_BACKEND=service` dans votre
propre application Laravel), que vous pourrez faire passer à l'interface
intégrée de la même façon quand vous serez prêt.

L'obsolescence laisse six mois aux utilisateurs existants, jusqu'au 2027-06-30,
pour migrer. Vous pouvez exécuter l'image et l'interface intégrée côte à côte
pendant la migration, car l'image n'atteint le Server que par son API publique.

Tant que vous n'avez pas migré, utilisez l'image 2.16.0 ou une version
ultérieure. Les versions 2.14.0 et 2.15.0 contiennent une version de Symfony aux
vulnérabilités connues (CVE-2026-118514 et CVE-2026-118516).

## Ce qui change {#what-changes}

- **Un seul processus.** L'interface est compilée dans le binaire du Server. Il
  n'y a plus de conteneur Waterline, de base de données, de volume `/data`,
  d'`APP_KEY` ni de passage par le SDK PHP. L'intégration de l'interface ajoute
  environ 283 KiB au binaire du Server.
- **Désactivée par défaut.** Un seul réglage l'active : `DW_WATERLINE_ENABLED=true`.
  Elle est servie à `/waterline`, sauf si vous définissez `DW_WATERLINE_PATH`.
- **Connexion personnelle.** Chaque personne se connecte avec son propre jeton
  Server. Le Server l'échange contre un cookie de session `HttpOnly` et ne
  stocke jamais le jeton. Il n'y a ni jeton de déploiement partagé ni accès
  anonyme.
- **Rôles issus du Server.** Un jeton `viewer` consulte toutes les pages et
  exécute les requêtes de lecture de workflow. Un jeton `operator` ou `admin`
  peut aussi envoyer des signaux et des mises à jour, annuler, terminer,
  réparer, relancer, archiver et modifier les planifications. L'interface
  masque les commandes que la session ne peut pas utiliser, et le Server
  vérifie chaque requête.
- **Espaces de noms dans l'interface.** Vous choisissez l'espace de noms dans
  l'interface au lieu de le fixer avec `WATERLINE_NAMESPACE`.
- **Vues enregistrées et préférences locales au navigateur.** Elles résident
  dans le stockage local du navigateur et ne contiennent jamais de jeton. Les
  vues enregistrées dans la base de données de l'image ne sont pas reprises ;
  une vue est désormais l'URL de la liste, partagez donc plutôt le lien.
- **Pagination par curseur.** Les listes d'exécutions et de planifications se
  parcourent avec Suivant et Précédent. Les pages numérotées de l'image, sa
  limite de 100 pages et le refus `504 page_replay_budget_exceeded`
  disparaissent. Une liste peut afficher un nombre de correspondances borné,
  jusqu'à 10 000 exécutions.
- **Anglais uniquement.** L'interface intégrée n'existe dans aucune autre
  langue.
- **Autonome.** Elle ne charge rien depuis un CDN ni aucun autre hôte,
  fonctionne donc sur un réseau isolé, et n'envoie aucune télémétrie. Chaque
  réponse sous le chemin porte une Content-Security-Policy stricte.
- **Mêmes pages, mêmes favoris.** Le tableau de bord, les workers et les files,
  les planifications, les services, l'utilisation des versions, les listes
  d'exécutions et le détail d'exécution conservent leurs chemins sous le chemin
  de base, par exemple `/waterline/flows/instances/{id}`.

## Migrer un déploiement {#move-a-deployment}

1. **Mettez à niveau le Server vers 3.52.1 ou une version ultérieure.** 3.52.1
   ajoute la table `dw_waterline_sessions` : exécutez donc d'abord le
   `schema-upgrade` de la nouvelle image, comme le décrivent ses notes de
   version.
2. **Activez l'interface.** Ajoutez `DW_WATERLINE_ENABLED=true` à
   l'environnement du Server. Ne définissez `DW_WATERLINE_PATH` que pour la
   servir ailleurs qu'à `/waterline`. Reprenez le badge d'environnement avec
   `DW_WATERLINE_ENV_NAME` et `DW_WATERLINE_ENV_COLOR`.
3. **Distribuez des jetons.** Utilisez `DW_VIEWER_TOKEN` là où l'image
   tournait avec `WATERLINE_ACCESS_MODE=read_only`. Les opérateurs se
   connectent avec `DW_OPERATOR_TOKEN` ou `DW_ADMIN_TOKEN`. Pour donner à
   chaque personne son propre identifiant d'accès, activez les identifiants
   d'accès runtime et émettez-en un par personne avec le rôle `viewer` ou
   `operator`.
4. **Dirigez le navigateur vers le Server.** Faites pointer le nom d'hôte
   qu'utilisaient les personnes pour l'image vers le Server, de préférence sur
   une origine dédiée. Consultez
   [proxys inverses et chemin de base](#reverse-proxy-and-base-path).
5. **Connectez-vous et vérifiez les pages** dont vous dépendez, dans chaque
   espace de noms que vous utilisez.
6. **Recréez les vues enregistrées** en ouvrant chaque liste filtrée et en
   l'ajoutant aux favoris ou en l'enregistrant dans le navigateur.
7. **Retirez l'image.** Arrêtez le conteneur Waterline, supprimez son volume
   `/data` ou sa base de données, et retirez tous les réglages `WATERLINE_*`.
   Retirez aussi tout nom `DW_WATERLINE_DB_*` ou `DW_WV_WATERLINE_DB_*` de
   l'environnement du Server : le Server ne les lit pas, signale par un
   avertissement ces noms `DW_*` inconnus, et refuse de démarrer avec eux
   lorsque `DW_ENV_AUDIT_STRICT=1`.

## Docker Compose {#docker-compose}

Avant, avec la
[définition de service Compose](https://github.com/durable-workflow/waterline/blob/main/deploy/docker-compose.service.yml)
de l'image :

```yaml
services:
  waterline:
    image: durableworkflow/waterline:2.25.12
    restart: unless-stopped
    ports:
      - "127.0.0.1:8080:8080"
    environment:
      APP_URL: https://waterline.example.com
      WATERLINE_SERVER_ENDPOINT: https://workflow.example.com
      WATERLINE_SERVER_TOKEN: ${DURABLE_WORKFLOW_SERVER_TOKEN}
      WATERLINE_NAMESPACE: orders
      WATERLINE_ACCESS_MODE: read_only
      WATERLINE_ALLOW_UNAUTHENTICATED: "true"
      WATERLINE_ENV_NAME: production
      WATERLINE_ENV_COLOR: "#dc3545"
      DB_CONNECTION: sqlite
      DB_DATABASE: /data/waterline.sqlite
    volumes:
      - waterline-data:/data

volumes:
  waterline-data:
```

Après, le service `waterline` et son volume disparaissent, et le service du
Server reçoit ces réglages :

```yaml
services:
  server:
    image: durableworkflow/server:3.52.1
    environment:
      # ...the Server's existing settings...
      DW_WATERLINE_ENABLED: "true"
      DW_WATERLINE_ENV_NAME: production
      DW_WATERLINE_ENV_COLOR: red
      DW_VIEWER_TOKEN: ${DW_VIEWER_TOKEN}
      DW_OPERATOR_TOKEN: ${DW_OPERATOR_TOKEN}
```

Ouvrez `https://<server>/waterline/` et connectez-vous avec l'un de ces jetons.
Si vous l'essayez sur une machine de développement en `http://` simple,
définissez aussi `DW_WATERLINE_COOKIE_SECURE: "false"` ; gardez `true` derrière
HTTPS.

## Kubernetes {#kubernetes}

Avant, un Deployment de l'image avec son propre Service et son stockage :

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: waterline
spec:
  replicas: 1
  selector:
    matchLabels:
      app: waterline
  template:
    metadata:
      labels:
        app: waterline
    spec:
      containers:
        - name: waterline
          image: durableworkflow/waterline:2.25.12
          ports:
            - containerPort: 8080
          env:
            - name: WATERLINE_SERVER_ENDPOINT
              value: http://durable-workflow-server:8080
            - name: WATERLINE_SERVER_TOKEN
              valueFrom:
                secretKeyRef:
                  name: waterline
                  key: server-token
            - name: WATERLINE_NAMESPACE
              value: orders
            - name: WATERLINE_ACCESS_MODE
              value: read_only
          volumeMounts:
            - name: data
              mountPath: /data
      volumes:
        - name: data
          persistentVolumeClaim:
            claimName: waterline-data
```

Après, supprimez ce Deployment, son Service, son PersistentVolumeClaim et son
Secret, et ajoutez les réglages au Server.

Avec le chart Helm du Server, utilisez une version du chart qui exécute
Server 3.52.1 ou une version ultérieure. Le chart n'a besoin d'aucune valeur
propre à Waterline : `config.extraEnv` atteint chaque pod du Server via la
ConfigMap partagée, et `auth.extra` ajoute des entrées au Secret du chart. Avec
`auth.existingSecret`, ajoutez plutôt une clé `DW_VIEWER_TOKEN` à votre propre
Secret.

```yaml
config:
  extraEnv:
    DW_WATERLINE_ENABLED: "true"
    DW_WATERLINE_ENV_NAME: production
    DW_WATERLINE_ENV_COLOR: red
auth:
  extra:
    DW_VIEWER_TOKEN: replace-with-a-long-random-token
server:
  ingress:
    enabled: true
    hosts:
      # Keep your existing API host entries next to this one.
      - host: waterline.example.com
        paths:
          - path: /waterline
            pathType: Prefix
    tls:
      - secretName: waterline-tls
        hosts:
          - waterline.example.com
```

Sans le chart, ajoutez les mêmes variables à l'`env` du conteneur du Server ou
à la ConfigMap et au Secret qu'il lit :

```yaml
env:
  - name: DW_WATERLINE_ENABLED
    value: "true"
  - name: DW_VIEWER_TOKEN
    valueFrom:
      secretKeyRef:
        name: durable-workflow
        key: DW_VIEWER_TOKEN
```

Les sessions résident dans la base de données du Server, si bien que chaque
réplica accepte une session créée par un autre réplica. Les sondes de vivacité
et de disponibilité restent sur `/api/health` et `/api/ready` du Server ; la
route `/up` de l'image disparaît.

## Proxy inverse et chemin de base {#reverse-proxy-and-base-path}

- **Format du chemin.** `DW_WATERLINE_PATH` est un chemin absolu avec une barre
  oblique initiale et sans barre oblique finale, comme `/waterline` ou
  `/ops/waterline`. Le `WATERLINE_PATH` de l'image n'avait pas de barre oblique
  initiale (`waterline`). Le chemin ne peut pas se trouver sous `/api` ni sous
  `/metrics`.
- **Ne retirez pas le préfixe.** Le Server écrit le chemin dans la page, dans
  les URL des ressources et dans le `Path` du cookie. Pour servir Waterline à
  `https://ops.example.com/ops/waterline/`, définissez
  `DW_WATERLINE_PATH=/ops/waterline` et transmettez ce chemin sans le modifier :

  ```nginx
  location /ops/waterline/ {
      proxy_pass http://durable-workflow-server:8080;
      proxy_set_header Host $host;
      proxy_set_header X-Forwarded-Proto $scheme;
  }
  ```

  Avec Traefik, routez `PathPrefix(/ops/waterline)` sans middleware de retrait
  de préfixe.
- **Un nom d'hôte dédié.** `WATERLINE_DOMAIN` disparaît. Donnez à l'interface
  son propre nom d'hôte avec une règle de proxy ou d'ingress qui envoie cet
  hôte au Server. Préférez une origine dédiée (schéma, hôte et port) pour
  Waterline, plutôt qu'une origine partagée avec d'autres applications web :
  n'importe quelle page de la même origine peut utiliser le cookie de session
  du navigateur.
- **TLS sur le proxy.** Le Server ne termine pas TLS. Conservez
  `DW_WATERLINE_COOKIE_SECURE=true` (la valeur par défaut) derrière un proxy
  HTTPS.
- **Uniquement le chemin de l'interface.** L'interface n'appelle que
  `{path}/session` et `{path}/api/*`. Le proxy n'a pas besoin d'exposer
  l'`/api` du Server aux navigateurs pour elle.
- **Conservez la politique.** Un proxy peut ajouter des en-têtes comme
  `Strict-Transport-Security`, mais ne doit pas assouplir la
  Content-Security-Policy envoyée par le Server.

La [référence du Server](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#operator-ui-waterline)
décrit tout ce qui est servi sous le chemin.

## Connexion et rôles {#sign-in-and-roles}

L'image appelait le Server avec un seul `WATERLINE_SERVER_TOKEN` partagé et
filtrait elle-même les écritures avec `WATERLINE_ACCESS_MODE`. L'interface
intégrée abandonne les deux :

- Chaque personne colle un jeton Server sur la page de connexion : un jeton
  `viewer`, `operator` ou `admin`, un identifiant d'accès runtime doté de l'un
  de ces rôles, ou `DW_AUTH_TOKEN`. Les identifiants d'accès de worker et de
  métriques ne peuvent pas se connecter.
- Le Server échange le jeton contre un cookie de session
  (`__Secure-dw_waterline_session`, `HttpOnly`, `SameSite=Strict`). Il ne
  stocke qu'un hachage de l'identifiant de session dans `dw_waterline_sessions`.
  Le navigateur ne conserve jamais le jeton.
- L'option « Read only for this session » de la page de connexion ouvre une
  session de lecteur quel que soit le rôle du jeton, comme le faisait
  `WATERLINE_ACCESS_MODE=read_only`.
- Un lecteur peut exécuter des requêtes de lecture de workflow, comme le
  permettait le mode lecture seule de l'image.
- Une session se termine après `DW_WATERLINE_SESSION_TTL_SECONDS` (8 heures
  par défaut), après `DW_WATERLINE_SESSION_IDLE_SECONDS` sans utilisation
  (30 minutes par défaut), à la déconnexion, ou lorsque l'identifiant d'accès
  ayant servi à la connexion change. La rotation de `DW_OPERATOR_TOKEN` ou la
  révocation d'un identifiant d'accès runtime met fin à ses sessions à leur
  requête suivante.
- Un identifiant d'accès runtime lié à un tenant ne voit que son propre espace
  de noms. Utilisez-en un pour restreindre des personnes à un espace de noms,
  comme le faisait `WATERLINE_NAMESPACE`. Un tel identifiant ne voit pas le
  tableau de bord ni les pages de santé, qui lisent des routes système
  communes à tout le Server ; celles-ci exigent un jeton de rôle statique comme
  `DW_VIEWER_TOKEN`.
- Les requêtes qui modifient quelque chose exigent le jeton CSRF de la session,
  que l'interface envoie. Les requêtes intersites sont refusées.

`WATERLINE_ALLOW_UNAUTHENTICATED` n'a pas de remplaçant. Si un proxy
authentifiant protégeait l'image, conservez-le aussi devant le Server ; les
personnes se connectent toujours avec un jeton Server derrière lui.

## Réglages {#settings}

L'image de service, son fichier Compose et la configuration du paquet qu'elle
contient lisent 44 réglages `WATERLINE_*`. Quatre ont un remplaçant côté Server.
Les 40 autres disparaissent, la plupart parce que le processus, la base de
données ou le mode embarqué qu'ils configuraient n'existe plus.

| Réglage | Remplaçant | Raison |
| --- | --- | --- |
| `WATERLINE_PATH` | `DW_WATERLINE_PATH` (par défaut `/waterline`) | Même rôle. Ajoutez la barre oblique initiale. Exige aussi `DW_WATERLINE_ENABLED=true`. |
| `WATERLINE_ENV_NAME` | `DW_WATERLINE_ENV_NAME` | Même badge, 64 caractères au plus. L'ancien nom est encore lu, avec un avertissement, lorsque le nouveau n'est pas défini. |
| `WATERLINE_ENV_COLOR` | `DW_WATERLINE_ENV_COLOR` | Accepte un nom de couleur, pas une valeur hexadécimale ; consultez les [couleurs du badge d'environnement](#environment-badge-colors). L'ancien nom est encore lu, avec un avertissement. |
| `WATERLINE_WORKER_STALE_AFTER_SECONDS` | `DW_WORKER_STALE_AFTER_SECONDS` | Le Server décide quand un worker est inactif. L'image ignorait déjà ce réglage en mode service. |
| `WATERLINE_BACKEND` | Supprimé | Le Server sert lui-même l'interface ; il n'y a pas d'adaptateur backend à choisir. |
| `WATERLINE_SERVER_ENDPOINT` | Supprimé | L'interface est servie par le Server qu'elle lit, sur la même origine. |
| `WATERLINE_SERVER_TOKEN` | Supprimé | Plus de jeton partagé. Chaque personne se connecte avec son propre `DW_VIEWER_TOKEN`, `DW_OPERATOR_TOKEN`, `DW_ADMIN_TOKEN` ou identifiant d'accès runtime. |
| `WATERLINE_NAMESPACE` | Supprimé | Choisi dans l'interface pour chaque session. Un identifiant d'accès runtime lié à un tenant fixe un espace de noms. |
| `WATERLINE_ACCESS_MODE` | Supprimé | Le rôle du jeton décide. Utilisez un jeton `viewer`, ou « Read only for this session », pour `read_only` ; un jeton `operator` ou `admin` pour `operator`. |
| `WATERLINE_ALLOW_UNAUTHENTICATED` | Supprimé | Il n'y a pas d'accès anonyme. |
| `WATERLINE_READ_ONLY` | Supprimé | Réglage de l'hôte embarqué. Utilisez un jeton `viewer`. |
| `WATERLINE_DOMAIN` | Supprimé | L'interface est servie sur l'hôte du Server. Utilisez un proxy pour un nom d'hôte distinct. |
| `WATERLINE_LOCALE` | Supprimé | L'interface intégrée est uniquement en anglais. |
| `WATERLINE_SERVER_REQUEST_TIMEOUT` | Supprimé | Il n'y a plus de passage de PHP vers le Server. |
| `WATERLINE_BROWSER_REQUEST_TIMEOUT` | Supprimé | L'interface utilise un budget de requête fixe. L'attente d'une mise à jour utilise son propre `wait_timeout_seconds` plus une marge. |
| `WATERLINE_MIGRATION_TIMEOUT_SECONDS` | Supprimé | Il n'y a plus de base de données Waterline à migrer. Les sessions utilisent la base de données du Server et son `schema-upgrade`. |
| `WATERLINE_RUNTIME_ENVIRONMENT_OVERRIDES` | Supprimé | Comportement du cache de configuration Laravel. |
| `WATERLINE_ENGINE_SOURCE` | Supprimé | Choix embarqué entre les tables de Workflow 1 et 2. Importez l'historique Workflow 1 dans le Server avec `POST /api/workflows/import/waterline-v1`. |
| `WATERLINE_HYBRID_MIGRATION_VIEW` | Supprimé | Liste embarquée fusionnant Workflow 1 et 2. |
| `WATERLINE_WORKFLOW_SORT_COLUMN` | Supprimé | Ordre de la liste Workflow 1 embarquée. Le Server trie les exécutions par heure de démarrage, puis par ID. |
| `WATERLINE_HEALTH_TASK_DISPATCH_MODE` | Supprimé | Disponibilité de la file Laravel embarquée. |
| `WATERLINE_SOURCE_CONTEXT` | Supprimé | Extraits de source des exceptions embarquées, qui ont été abandonnés. |
| `WATERLINE_SAVED_VIEWS_ENABLED` | Supprimé | Les vues enregistrées sont toujours disponibles et stockées dans le navigateur. |
| `WATERLINE_SAVED_VIEW_SCOPE` | Supprimé | Les vues enregistrées sont propres à chaque navigateur. |
| `WATERLINE_PREFERENCES_SCOPE` | Supprimé | Les préférences sont propres à chaque navigateur. |
| `WATERLINE_RUN_DIAGNOSTICS_ACTIVITY_FAILURE_REPEAT_THRESHOLD` | Supprimé | Fixé à 3 répétitions dans l'interface. |
| `WATERLINE_RUN_DIAGNOSTICS_WORKFLOW_TASK_FAILURE_ATTEMPT_THRESHOLD` | Supprimé | Fixé à 3 tentatives dans l'interface. |
| `WATERLINE_RUN_DIAGNOSTICS_HISTORY_BUDGET_WARNING_RATIO` | Supprimé | Le Server signale la pression sur le budget d'historique. Ses seuils suivent `DW_V2_CONTINUE_AS_NEW_EVENT_THRESHOLD` et `DW_V2_CONTINUE_AS_NEW_SIZE_BYTES_THRESHOLD`. |
| `WATERLINE_RUN_DIAGNOSTICS_CONDITION_WAIT_SLA_SECONDS` | Supprimé | Fixé à 300 secondes dans l'interface. |
| `WATERLINE_CAPACITY_EVIDENCE_TENANT` | Supprimé | Le point de terminaison des preuves de capacité a été abandonné. |
| `WATERLINE_CAPACITY_PLAN_VERSION` | Supprimé | Le point de terminaison des preuves de capacité a été abandonné. |
| `WATERLINE_WORKFLOW_STORAGE_CONNECTION` | Supprimé | Connexion à la base de données de workflows embarquée. Le Server utilise ses propres réglages de base de données. |
| `WATERLINE_WORKFLOW_DB_CONNECTION`, `WATERLINE_WORKFLOW_DB_DRIVER`, `WATERLINE_WORKFLOW_DB_HOST`, `WATERLINE_WORKFLOW_DB_PORT`, `WATERLINE_WORKFLOW_DB_DATABASE`, `WATERLINE_WORKFLOW_DB_USERNAME`, `WATERLINE_WORKFLOW_DB_PASSWORD`, `WATERLINE_WORKFLOW_DB_SOCKET` (8 réglages) | Supprimé | Connexion à la base de données de workflows embarquée, comme ci-dessus. Leurs alias `DW_WATERLINE_DB_*` et `DW_WV_WATERLINE_DB_*` disparaissent aussi ; retirez-les de l'environnement du Server. |
| `WATERLINE_IMAGE`, `WATERLINE_PORT`, `WATERLINE_APP_URL` | Supprimé | Entrées du fichier Compose pour l'image. L'interface est fournie avec l'image et le port du Server. |
| `WATERLINE_VERSION` | Supprimé | Argument de build de l'image. La version du Server identifie l'interface. |

Les autres entrées de l'image disparaissent aussi :

- `APP_URL`, `APP_KEY` et les autres réglages Laravel (`APP_*`, `CACHE_*`,
  `LOG_*`, `SESSION_*`).
- `DATABASE_URL`, `DB_CONNECTION` et `DB_*` pour la base de données propre à
  Waterline, ainsi que le volume `/data`. Ne les confondez pas avec les réglages
  `DB_*` propres au Server, qui restent.
- `PORT`. L'interface écoute sur le port du Server.
- `DURABLE_WORKFLOW_SERVER_ENDPOINT`, `DURABLE_WORKFLOW_SERVER_TOKEN` et
  `DURABLE_WORKFLOW_NAMESPACE` du fichier Compose.
- Les clés de configuration sans variable d'environnement : `middleware`,
  `api_middleware`, `authorization.gates.*`, `observability.workflow_types`,
  `source_context.additional_roots` et `capacity_evidence.*`.

Nouveaux réglages du Server sans équivalent dans l'image :

| Réglage | Par défaut | Signification |
| --- | --- | --- |
| `DW_WATERLINE_ENABLED` | `false` | Sert l'interface. |
| `DW_WATERLINE_COOKIE_SECURE` | `true` | Marque le cookie de session comme `Secure`. Définissez `false` uniquement pour du HTTP simple sur une machine de développement. |
| `DW_WATERLINE_SESSION_TTL_SECONDS` | `28800` | Durée de vie absolue d'une session, de 300 à 86400 secondes. |
| `DW_WATERLINE_SESSION_IDLE_SECONDS` | `1800` | Durée pendant laquelle une session peut rester inutilisée, de 60 secondes jusqu'à sa durée de vie. |
| `DW_VIEWER_TOKEN` | non défini | Un jeton en lecture seule pour les personnes qui se contentent de consulter. Il doit différer de tous les autres jetons. |

### Couleurs du badge d'environnement {#environment-badge-colors}

L'image acceptait des valeurs hexadécimales et affichait en gris neutre tout ce
qu'elle ne reconnaissait pas. Le Server n'accepte que ces noms et refuse de
démarrer lorsque l'interface est activée et que la couleur est autre chose. Cela
inclut une valeur hexadécimale laissée dans `WATERLINE_ENV_COLOR`, que le Server
lit encore. Convertissez-la :

| Valeur de l'image | Valeur du Server |
| --- | --- |
| `#0d6efd` ou `#2563eb` | `blue` |
| `#198754` ou `#28a745` | `green` |
| `#6f42c1` ou `#7746ec` | `purple` |
| `#dc3545` | `red` |
| `#fd7e14` | `orange` |
| `#ffc107` | `yellow` |
| Toute autre valeur | `neutral` (la valeur par défaut) |

Une couleur exige aussi un nom : le Server refuse `DW_WATERLINE_ENV_COLOR` sans
`DW_WATERLINE_ENV_NAME`.

## Ce qui a été abandonné {#what-was-dropped}

Ces capacités de l'image ne figurent pas dans l'interface intégrée :

| Capacité | Raison |
| --- | --- |
| Langues d'interface autres que l'anglais | L'interface intégrée est uniquement en anglais. |
| Extraits de code source des exceptions | Ils lisaient le source PHP de l'hôte Laravel embarqué. Le Server ne dispose d'aucun source applicatif. |
| Exceptions et journaux Workflow 1 sérialisés en PHP | Uniquement pour les tables Workflow 1 embarquées. L'image les affichait toujours vides. |
| Contexte applicatif et liens vers des entités par type de workflow | Configurables uniquement dans la configuration PHP de l'hôte, sans variable d'environnement. Les attributs de recherche restent visibles sur la page de l'exécution. |
| Groupes nommés de classification des workflows | Ils provenaient de la configuration PHP de l'hôte. Filtrez plutôt par type de workflow exact. |
| Filtres embarqués « labels » et « indexed metadata » | Uniquement en mode embarqué. Filtrez avec les attributs de recherche dans le langage de requête du Server. |
| Panneau des refus liés à la portée de l'espace de noms | N'avait de sens qu'avec une liste d'espaces de noms autorisés par application embarquée. Le Server refuse un mauvais espace de noms à chaque requête. |
| Vue de cluster couvrant tous les espaces de noms | Les lectures du Server se font par espace de noms. Changez d'espace de noms dans l'interface. |
| Point de terminaison des preuves de capacité par espace de noms | Aucune page ne l'utilisait. Le Server publie toujours ces preuves dans `GET /api/system/operator-metrics`. |
| Bandeaux de backend, de mode maintenance et de ressources obsolètes | Il n'y a qu'un backend et aucun jeton de déploiement, le mode maintenance de Laravel ne s'applique pas, et les ressources sont intégrées au binaire. Le rôle de la session est affiché à la place. |
| Vues enregistrées et préférences côté serveur | Il n'y a plus de base de données Waterline. Elles sont stockées dans le navigateur. |
| API JSON propre à Waterline (`/waterline/api/*`) | Consultez [scripts et consommateurs de l'API](#scripts-and-api-consumers). |
| Écriture d'entrées de signal chiffrées | L'image chiffrait les entrées avec le SDK PHP. Le navigateur affiche les payloads protégés comme tels, mais ne peut pas écrire d'entrée chiffrée. |

Tant qu'une version ultérieure du Server n'ajoute pas d'aperçus JSON, la page
de l'exécution et le catalogue de services ne peuvent pas afficher un résultat
d'activité ou d'appel de service stocké sous forme de payload encodé. Ils
l'indiquent au lieu d'afficher la valeur.

## Scripts et consommateurs de l'API {#scripts-and-api-consumers}

L'API JSON propre à l'image sous `/waterline/api/*` ne fait pas partie de
l'interface intégrée. Sur le Server, `{path}/api/*` est l'API propre
du Server, authentifiée par la session du navigateur et protégée par le jeton
CSRF. Elle répond avec les formats de réponse du Server, pas ceux de Waterline.
Elle refuse un en-tête `Authorization`.

Dirigez plutôt les scripts, tableaux de bord et agents vers `/api/*` du Server
avec un jeton porteur. [Waterline et l'API du Server](./waterline-operator-api.md)
indique la route qui correspond à chaque page et à chaque action. Les sondes de santé
passent de `/up` de l'image à `/api/health` et `/api/ready` du Server.

## Guides associés {#related-guides}

- La [supervision](./monitoring.md) décrit les vues Waterline et l'interface
  intégrée.
- [Server](./polyglot/server.md) explique comment exécuter le Server.
- La [compatibilité](./compatibility.md) liste les versions de Waterline prises
  en charge.
