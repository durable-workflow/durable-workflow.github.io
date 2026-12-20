---
sidebar_position: 12
tags:
  - observability
  - operations
  - Waterline
keywords:
  - Waterline
  - supervision des workflows
  - historique durable
  - télémétrie du runtime
  - actions possibles Waterline
  - preuves uniquement diagnostiques
  - état de réparation
---

# Supervision {#monitoring}

[Waterline](https://github.com/durable-workflow/waterline) est l'interface et
l'API opérateur pour l'état des workflows.

Waterline existe sous trois formes :

- **Intégré au Server.** À partir de Server 3.52.1, le Server sert Waterline
  sur son propre port lorsque vous définissez `DW_WATERLINE_ENABLED=true`. C'est
  ainsi que l'on utilise Waterline avec un [Server auto-hébergé](./polyglot/server.md).
  Consultez [Intégré au Server](#built-in-waterline).
- **L'image de service** `durableworkflow/waterline` lit l'état d'un Server
  autonome via le SDK PHP. Elle est **obsolète** depuis Server 3.52.1 et reçoit
  des correctifs de sécurité jusqu'au 2027-06-30. Passez à l'interface intégrée
  avec le [guide de migration](./waterline-migration.md).
- **Le paquet Composer** s'exécute dans une application Laravel embarquée
  existante et lit son état durable dans le même processus. Le paquet 2.x est
  figé : il reste pris en charge et reçoit les correctifs de sécurité, mais
  aucune nouvelle fonctionnalité, et rien n'est retiré pour les utilisateurs
  existants. Pour faire passer l'application et ses exécutions au Server,
  suivez [Passer une application Laravel en mode service](./laravel-adoption.md).

Le paquet embarqué et l'image de service exposent la même interface Waterline
et les mêmes familles de routes opérateur `/waterline/api/...`. L'interface
intégrée au Server lit plutôt l'API propre du Server. Aucune de ces formes ne
fusionne les états des runtimes : chaque vue se limite aux exécutions de son
runtime et de son espace de noms. Pour Server auto-hébergé, les interfaces
opérateur natives API, CLI et SDK restent disponibles, que vous activiez
Waterline ou non. Consultez la
[référence API Server](./polyglot/server-api-reference.md) pour ces routes
natives et la
[référence API opérateur Waterline](./waterline-operator-api.md) pour les routes
et contrats de réponse du paquet.

Durable Workflow a deux plans d'observabilité :

| Plan | Source de vérité | Questions habituelles |
| --- | --- | --- |
| État durable | Base de données et API du runtime propriétaire, projections Waterline et export d'historique | Le workflow a-t-il démarré ? Quelle exécution est courante ? Quel signal, mise à jour, temporisateur, activité, nouvelle tentative ou échec a été validé ? Quelle action opérateur est sûre maintenant ? |
| Télémétrie worker/runtime | Journaux des workers de file, enregistreurs de métriques SDK, points de terminaison Prometheus/OpenMetrics et traces applicatives | Les workers interrogent-ils les files ? Combien de temps prennent les tâches ? Un exportateur est-il configuré ? Les métriques personnalisées ont-elles quitté le processus worker ? |

Waterline ne remplace pas les métriques des workers. Si une métrique personnalisée
est enregistrée dans le code d'une activité ou d'un worker, collectez-la sur le
point de télémétrie du worker. Waterline permet de la corréler à l'historique
durable et à l'état courant de l'exécution.

La configuration des workers et clients reste distincte de l'interface opérateur.
Utilisez la [référence API du SDK Go](https://pkg.go.dev/go.durable-workflow.com/sdk),
la [référence API du SDK PHP](https://php.durable-workflow.com/api/),
la [référence API du SDK Python](https://python.durable-workflow.com/) ou
la [référence API du SDK Rust](https://rust.durable-workflow.com/) générées en
complément des guides de langage pour connecter clients et workers au runtime
propriétaire de l'espace de noms.

Si la télémétrie montre des prises en charge répétées, des courses d'achèvement
tardif ou des baux bloqués, lisez aussi les
[garanties d'exécution et l'idempotence](./constraints/execution-guarantees.md).
Ce contrat distingue l'incertitude du transport au moins une fois des résultats
durables dupliqués, pour éviter les mauvaises conclusions face à des preuves
qui ressemblent à des doublons.

Le SDK Go transmet les mêmes instruments partagés du client et du worker à un `metrics.Recorder`, et son module distinct `otel` les adapte à un meter OpenTelemetry. Consultez [Métriques et journalisation Go](./polyglot/go.md#metrics).

Rust SDK **4.7.0 ou ultérieur** fournit des recorders interchangeables et un adaptateur facultatif `metrics-prometheus`. Le défaut est no-op ; l’application gère endpoint scrape et cycle d’exporter. Voir la [configuration Rust et l’exemple publié](./polyglot/rust.md#rust-sdk-metrics) pour noms exacts, tags bornés et limites d’observation.

## Traçage OpenTelemetry {#opentelemetry-tracing}

Reliez les requêtes de l’application, les tâches de workflow et les tentatives d’activité entre processus avec le traçage OpenTelemetry facultatif. Choisissez la configuration du runtime qui gère vos exécutions.

### Applications Laravel embarquées existantes {#embedded-tracing}

Pour relier les logs de l'application à une exécution de workflow et à une
tentative d'activité, configurez l'[intégration facultative de traçage en mode embarqué (en anglais)](https://github.com/durable-workflow/workflow/blob/main/docs/embedded-tracing.md).
Elle conserve le contexte W3C entre les workers de file, les nouvelles tentatives
et la reprise, et utilise le fournisseur OpenTelemetry ainsi que les canaux de
logs Laravel de votre application. Le guide explique comment activer le traçage,
ajouter le tap de logs, exécuter les migrations du schéma et borner les exports.
Consultez le diagramme des spans et la matrice des capacités des runtimes et SDK
avant le déploiement.

Pour tracer plutôt les mêmes exécutions sur le Server, passez l’application en mode service avec [Passer une application Laravel en mode service](./laravel-adoption.md), puis suivez [Traçage en mode service](#service-mode-tracing).

### Traçage en mode service {#service-mode-tracing}

Configurez le fournisseur, l'échantillonnage, les propagateurs et un export borné avant d'activer la télémétrie du SDK. Consultez les [guide de traçage Go](./polyglot/go.md#tracing), le [guide PHP](https://php.durable-workflow.com/operate/tracing/), le [guide Python](https://python.durable-workflow.com/telemetry/) ou l'[API Rust](https://rust.durable-workflow.com/durable_workflow/telemetry/) (en anglais).

| Runtime | Limite de propagation |
| --- | --- |
| Server | Avec [`DW_OBSERVABILITY_CONTEXT_ENABLED=true`](./polyglot/server-config-reference.md#native-server-3x), le Server accepte le `traceparent` W3C d'un appelant au démarrage, au signal, à la mise à jour et à l'annulation d'un workflow, et le transmet aux polls de workflow et d'activité qui le demandent. Il annonce `observability_context` dans les capacités worker de `GET /api/cluster/info`. Il ne conserve ni `tracestate` ni baggage, et n'annonce pas cette capacité lorsque l'authentification est désactivée. |
| SDK Go | Spans de tâche et de tentative optionnels via l'intercepteur de traçage du module `otel` (`v0.4.0`). Le client transmet un trace parent W3C fourni explicitement (`tracecontext.WithTraceParent`), les journaux d'activité et de workflow portent les identifiants de trace de l'exécution, et le hook expérimental `worker.Config.StartWorkflowTrace` transmet le contexte de trace de chaque prise en charge de workflow au traceur de l'application. |
| SDK PHP, Python et Rust | Spans de tâches/tentatives et corrélation des logs sur activation. La propagation durable exige la capacité exacte annoncée par le serveur. Une capacité absente ou mal formée produit des traces de tâches indépendantes. |

Les identifiants de trace, de run, d'activité, de tentative et de requête restent distincts. Le baggage utilise une liste autorisée, vide par défaut; les liens n'en contiennent pas. L'application possède les fournisseurs et exporteurs. Un arrêt brutal peut perdre la télémétrie; le replay ne garantit pas un export exactement une fois. L'historique durable fait foi pour les résultats métier.

## Vues Waterline {#waterline-views}

### Vue du tableau de bord {#dashboard-view}

![Tableau de bord Waterline](https://raw.githubusercontent.com/durable-workflow/waterline/refs/heads/main/docs/screenshots/dashboard.png)

Le tableau de bord présente les totaux en cours, les compteurs d'exécutions
récentes et les métriques de l'ensemble des workers pour voir rapidement si
le travail progresse, stagne ou échoue.

Consultez le [périmètre d'exploitation opérateur](./operator-operating-envelope.md)
pour le contrat de déploiement et les procédures associés : diagnostics qui
bloquent le trafic ou restent indicatifs, répartition des faits de santé des
files entre Waterline et télémétrie worker, vérification de la reconstruction,
de l'export et de l'archivage.

### Vue du workflow {#workflow-view}

![Détail d'un workflow Waterline](https://raw.githubusercontent.com/durable-workflow/waterline/refs/heads/main/docs/screenshots/workflow-detail.png)

Le détail présente la chronologie durable d'une exécution : activités, signaux,
temporisateurs et workflows enfants dans l'ordre, avec leurs entrées, sorties
et temps d'exécution.

## Exécutions bloquées {#stuck-runs}

Chaque exécution ouverte a un `liveness_state` qui indique ce qu’elle attend, et une phrase dans `liveness_reason`. Les deux apparaissent dans le détail de l’exécution, les lignes de liste et les exports d’historique.

| État | Signification |
| --- | --- |
| `workflow_task_ready`, `activity_task_ready`, `timer_task_ready` | Une tâche est prête pour un worker. |
| `workflow_task_leased`, `activity_task_leased`, `timer_task_leased` | Un worker détient la tâche. |
| `workflow_task_claim_failed`, `activity_task_claim_failed`, `timer_task_claim_failed` | Un worker a tenté de réclamer la tâche et a été refusé, par exemple par une vérification des capacités du backend. |
| `workflow_task_waiting_for_compatible_worker`, `activity_task_waiting_for_compatible_worker`, `timer_task_waiting_for_compatible_worker` | Aucun worker enregistré n’est compatible avec l’exécution. |
| `timer_scheduled` | Attend un minuteur. |
| `waiting_for_signal`, `waiting_for_condition`, `waiting_for_child` | Attend un signal, un changement de condition ou un workflow enfant. |
| `activity_running_without_task` | Une activité s’exécute sans tâche ouverte. La réparation attend pour que le travail ne s’exécute pas deux fois. |
| `workflow_replay_blocked` | La tâche de workflow ne peut pas rejouer l’historique enregistré, par exemple après une modification de code incompatible. L’exécution reste ouverte jusqu’à la correction du code. |
| `repair_needed` | L’exécution n’a aucun moyen fiable de continuer, par exemple après un bail expiré, un envoi échoué ou une tâche manquante. Cela inclut les tâches de workflow en mode service que les workers continuent de faire échouer. |
| `closed` | L’exécution est fermée. |

### Filtre des problèmes de tâche {#task-problem-filter}

Les exécutions dont les tâches de workflow posent problème ont `task_problem = true`. Filtrez les listes sur `task_problem` (Task Problem dans Waterline). `task_problem_badge.code` en indique le type :

- `replay_blocked` (Task Failure): la tâche de workflow ne peut pas être rejouée.
- `active` (Task Problem): du travail de tâche de workflow manque, est relancé ou ne peut pas être livré pour l’instant.
- `history` (Task History): l’exécution a eu besoin plus tôt d’une réparation de tâche de workflow ou d’une reprise du rejeu.

### Métriques et santé {#stuck-run-metrics}

Les métriques opérateur embarquées (`operator_metrics` dans les statistiques Waterline) comptent les exécutions ouvertes dans chaque état problématique. Les exécutions fermées ne sont pas comptées.

| Champ | Signification |
| --- | --- |
| `operator_metrics.runs.replay_blocked` | Exécutions ouvertes dans `workflow_replay_blocked`. |
| `operator_metrics.runs.oldest_replay_blocked_at`, `operator_metrics.runs.max_replay_blocked_age_ms` | La dernière mise à jour de la plus ancienne exécution bloquée au rejeu, et son âge. |
| `operator_metrics.runs.repair_needed`, `operator_metrics.runs.oldest_repair_needed_at`, `operator_metrics.runs.max_repair_needed_age_ms` | La même chose pour `repair_needed`. |

La vérification de santé consultative `replay_blocked_runs` (catégorie `correctness`) signale `warning` tant qu’une exécution ouverte est bloquée au rejeu.

Le Server natif signale `replay_blocked` et la vérification `replay_blocked_runs` depuis la 3.6.0.

Depuis Workflow 2.27, `operator_metrics.namespace_scope_refusals` compte le travail que la liste d’autorisation des espaces de noms de l’application a refusé au cours des 15 dernières minutes, par espace de noms et par chemin. `job` compte les jobs en file ignorés. `repair`, `timeout` et `schedule_tick` comptent les candidats à la réparation, les échéances dépassées et les planifications dues restées plus de deux minutes dans un espace de noms hors de la liste. La vérification de santé consultative `namespace_scope_refusals` avertit tant que des refus arrivent et s’efface 15 minutes après le dernier. Les compteurs sont stockés dans le cache par défaut : utilisez un stockage partagé (Redis, base de données ou Memcached) pour que le processus web qui sert la santé voie les compteurs des workers.

### Échecs de tâches de workflow côté Server {#workflow-task-failure-metric}

Le Server signale les tâches de workflow en échec dans `GET /api/system/metrics`, sous `metrics.dw_workflow_task_consecutive_failures` :

- `max_consecutive_failures`: le plus grand nombre de tentatives parmi les tâches de workflow en échec de l’espace de noms. Le premier échec compte pour un.
- `failed_task_count`: le nombre de tâches de workflow en échec.
- `by_workflow_type`: jusqu’à 20 types de workflow, le plus haut `max_consecutive_failures` en premier, chacun avec son propre `max_consecutive_failures` et son `failed_task_count`. `suppressed_workflow_type_count` et `suppressed_failed_task_count` couvrent le reste.

Déclenchez une alerte quand `max_consecutive_failures` continue d’augmenter : une tâche de workflow échoue encore et encore sur les workers au lieu de se terminer.

### Réparation {#repair-stuck-runs}

- `workflow_replay_blocked`: déployez un code de workflow capable de rejouer l’historique enregistré (voir [Versionnage](./features/versioning.md)), puis réparez l’exécution.
- `repair_needed`: réparez l’exécution, ou laissez la passe de réparation s’en charger (`workflow:v2:repair-pass` en mode embarqué, `dw system:repair-pass` côté Server). Le Server accepte aussi `POST /api/workflows/{workflowId}/runs/{runId}/repair`.

Voir [Échecs et reprise](./failures-and-recovery.md) pour ce que fait la réparation.

### Constats de débogage des exécutions sur le Server natif {#native-run-debug-findings}

Ouvrez l’exécution concernée dans Waterline et repérez le dernier événement enregistré dans sa chronologie. Inspectez la même exécution avec `dw debug workflow <workflow-id> --run-id <run-id> --output=json`. Sélectionnez son espace de noms dans la CLI. `execution.liveness_state` indique les attentes normales et `findings` aide à diagnostiquer les problèmes de distribution ou de reprise. La sortie contient un échantillon limité du travail en attente.

Consultez d’abord `diagnostic_status`. Pour `waiting`, l’attente actuelle et le prochain événement planifié indiquent si un signal ou un minuteur est attendu. Pour `pending_work`, examinez les tâches prêtes ou sous bail et leurs files. Pour `queue_backlog`, vérifiez l’ancienneté du retard et la santé des workers. Pour `needs_attention`, examinez le constat et les échecs récents avant de réparer. Pour `running` ou `terminal`, la chronologie indique la dernière avancée ou l’issue.

| Constat | Signification et prochaine action |
| --- | --- |
| `no_active_pollers` | Du travail attend sur la file de l’exécution et aucun poller n’y est actif. Vérifiez l’espace de noms et la file, puis démarrez le worker prévu. |
| `pending_workflow_type_unsupported` | Le type de workflow en attente ne figure dans aucun enregistrement de poller actif. Vérifiez le nom exact et sa casse, puis enregistrez un worker sur la file signalée. |
| `pending_activity_queue_without_active_pollers` | Aucun poller actif ne surveille la file propre à l’activité. Démarrez un worker d’activités sur cette file. |
| `pending_activity_type_unsupported` | Les pollers actifs de la file de l’activité déclarent d’autres types. Enregistrez le type signalé sur cette file. |
| `eligible_worker_slots_busy` | Tous les workers admissibles ont récemment signalé zéro emplacement libre pour cette catégorie de tâche. Dans Waterline, ouvrez les détails complets, puis le diagnostic de l’exécution. Dans la CLI, consultez la file, le type et le nombre de workers du constat. Examinez le travail en cours et ajoutez un worker compatible si le retard persiste. |
| `expired_leases` | La file contient des baux expirés. Vérifiez la santé des workers ainsi que les baux et les échecs des tâches concernées avant toute réparation. |
| `task_problem` | L’exécution présente un problème actif de tâche de workflow. Examinez la tâche en attente et ses échecs récents. |
| `task_recovery_history` | La reprise d’un ancien problème de tâche de workflow est enregistrée. Consultez cet historique et vérifiez l’état actuel. |
| `repair_attention` | L’exécution nécessite une réparation. Examinez les tâches manquantes ou en échec et suivez la procédure de réparation ci-dessus. |
| `workflow_replay_blocked` | Une tâche de workflow ne peut pas rejouer son historique. Rétablissez un code compatible, puis réparez l’exécution sélectionnée. |
| `no_compatible_worker` | La tâche requiert un marqueur de compatibilité qu’aucun worker actif de la file ne déclare. Rétablissez un worker qui déclare ce marqueur. |
| `no_update_capable_worker` | Une tâche prête porte une mise à jour acceptée, mais aucun worker actif du type de l’exécution sur sa file ne peut la prendre. `update_fleet_reason` indique ce qui leur manque : `update_capability_missing` (aucun ne déclare `workflow_updates`), `protected_update_capability_missing` (aucun n’accepte d’arguments de mise à jour protégés) ou `update_not_declared` (aucun ne déclare le nom de la mise à jour). Démarrez un worker qui enregistre le gestionnaire de la mise à jour. Server 3.71.0 et versions ultérieures le signalent. |
| `workflow_build_draining` | La tâche exige un build qui a été retiré de la distribution. Réactivez ce build s’il doit recevoir du travail et vérifiez qu’un worker compatible interroge la file. |
| `no_eligible_workflow_worker` | Aucun worker actif ne correspond au build et au type de la tâche. Démarrez un worker compatible et vérifiez son enregistrement et ses interrogations de la file. |
| `workflow_definition_routing_blocked` | La tâche prête ne dispose d’aucune route de définition de workflow admissible. Vérifiez les exigences de routage et les définitions déclarées sur sa file. |

Le constat exige une mesure récente de chaque worker admissible. En l’absence de mesure récente, la capacité reste inconnue. Sur PHP Server 2.x, `dw task-queue:describe <queue> --json` indique l’admission `throttled` et la limite de baux ou de distribution atteinte. Le Server natif 3.x utilise la concurrence des workers pour ces tâches. [Admission des files](./polyglot/task-queue-admission.md)

## Déploiement et accès à Waterline {#waterline-deployment-and-access}

### Intégré au Server {#built-in-waterline}

À partir de la version 3.52.1, le Server inclut Waterline. L'interface est désactivée par
défaut. Activez-la avec un seul réglage sur le Server :

```dotenv
DW_WATERLINE_ENABLED=true
```

Ouvrez `https://<server>/waterline/` et connectez-vous avec un jeton Server.
Définissez `DW_WATERLINE_PATH` pour la servir sous un autre chemin absolu, par
exemple `/ops/waterline`. Chaque image Server publiée inclut l'interface ; elle
ajoute environ 283 KiB au binaire.

- **Connexion.** Chaque personne colle un jeton `viewer`, `operator` ou
  `admin`, ou un identifiant d'accès runtime doté de l'un de ces rôles. Le Server
  l'échange contre un cookie de session `HttpOnly` et ne stocke jamais le jeton.
  Un lecteur (`DW_VIEWER_TOKEN`) consulte toutes les pages et exécute les
  requêtes de lecture de workflow ; les modifications exigent un rôle opérateur
  ou administrateur. Les identifiants d’accès de worker et de métriques ne peuvent pas
  se connecter.
- **Les sessions** durent au plus `DW_WATERLINE_SESSION_TTL_SECONDS` (8 heures
  par défaut) et se terminent après `DW_WATERLINE_SESSION_IDLE_SECONDS` sans
  utilisation (30 minutes par défaut). Elles sont stockées dans la base de
  données du Server, si bien que chaque nœud les accepte.
- **Origine.** Servez Waterline sur une origine dédiée, derrière un proxy qui
  termine TLS et transmet le chemin sans le modifier. Conservez
  `DW_WATERLINE_COOKIE_SECURE=true`, sauf si les navigateurs y accèdent en HTTP
  simple sur une machine de développement.
- **Anglais uniquement.** L'interface intégrée n'existe dans aucune autre
  langue.
- **Aucun hôte externe.** Elle ne charge rien depuis un CDN ni aucun autre hôte,
  fonctionne donc sur un réseau isolé, et n'envoie aucune télémétrie.

La [référence du Server](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#operator-ui-waterline)
décrit le comportement complet, y compris les proxys inverses et l'API de
session. Pour quitter l'image de service, suivez
[Passer au Waterline intégré au Server](./waterline-migration.md).

### Applications Laravel embarquées existantes {#embedded-laravel}

Une application qui exécute la bibliothèque de workflows embarquée installe à
côté le paquet Composer Waterline, désormais figé, et exécute ses migrations.
Une fois l'application [passée en mode service](./laravel-adoption.md),
utilisez plutôt [Waterline intégré au Server](#built-in-waterline). Le guide complet d'installation et de configuration
se trouve dans [durable-workflow/waterline](https://github.com/durable-workflow/waterline).

Le mode embarqué utilise la connexion à la base, les middlewares de route, le
contrôle d'authentification et le paquet Workflow de l'application hôte.
Exploitez l'application Laravel, ses workers de file, l'ordonnanceur, les
migrations et les ressources Waterline comme une même unité de déploiement.
La [référence API opérateur Waterline](./waterline-operator-api.md#installation)
contient la commande Composer actuelle et la publication des ressources.

### Permissions des opérateurs en mode embarqué {#embedded-waterline-operator-permissions}

Ces contrôles facultatifs nécessitent **Waterline 2.13.0**. Conservez le gate de consultation `viewWaterline` : les gates d’action n’accordent aucun accès en lecture. Par défaut, les utilisateurs pouvant consulter Waterline embarqué peuvent effectuer les actions opérateur ; les nouveaux réglages sont explicites et préservent ce comportement lorsqu’ils sont absents. Vérifiez `composer.lock` : ce minimum fonctionnel ne met pas à jour la combinaison d’installation sélectionnée séparément, dont les commandes peuvent encore fixer un ancien paquet sans ces contrôles.

Pour bloquer les écritures opérateur pour tous, définissez `'read_only' => true` dans `config/waterline.php`, ou reliez `WATERLINE_READ_ONLY=true` à la configuration hôte avant de reconstruire son cache. Consultation, exports d’historique, requêtes et vues/préférences personnelles gardent leur autorisation existante. Cela n’arrête pas les workers de l’hôte et ne modifie pas les permissions d’accès direct au SDK/Server.

Pour distinguer les permissions par utilisateur, définissez des gates Laravel dans un service provider et associez chaque groupe d’actions à restreindre. Les noms de permissions suivants relèvent de la politique de votre application :

```php
use Illuminate\Support\Facades\Gate;

Gate::define('waterline-messages', fn ($user) => $user->can('support-workflows'));
Gate::define('waterline-operations', fn ($user) => $user->can('operate-workflows'));
```

Intégrez cette configuration à `config/waterline.php` :

```php
'authorization' => [
    'gates' => [
        'messages' => 'waterline-messages',
        'repair' => 'waterline-operations',
        'cancel' => 'waterline-operations',
        'terminate' => 'waterline-operations',
        'archive' => 'waterline-operations',
        'schedules' => 'waterline-operations',
    ],
],
```

`messages` couvre signaux et mises à jour ; `schedules` couvre pause, reprise, déclenchement, backfill et suppression. Chaque gate reçoit l’utilisateur hôte courant et, facultativement, la requête HTTP comme deuxième argument. Une association nulle ou absente conserve l’accès par défaut. Un gate configuré doit exister et autoriser l’utilisateur ; un réglage invalide refuse l’action. Les règles Laravel habituelles pour les invités et `Gate::before` s’appliquent, mais la lecture seule globale prime même sur les exceptions administrateur. Aucun gate ne contourne les restrictions du namespace ou du runtime.

Déployez la configuration résolue de l’hôte et reconstruisez son cache avec `php artisan config:cache` ; changer seulement l’environnement ne met pas à jour les réglages en cache ou littéraux. Installez le paquet qualifié et publiez ses assets correspondants selon les [étapes d’installation](./waterline-operator-api.md#installation). Les écritures refusées renvoient HTTP 403 avec `reason=waterline_action_forbidden` ou `reason=waterline_read_only` et une `capability`. L’interface masque les commandes d’exécution indisponibles et explique les actions/commandes de planification désactivées ; le backend protège aussi les anciennes URL de mutation et celles ciblant une exécution précise.

Il s’agit de **contrôles des utilisateurs de l’hôte embarqué**. Le mode service conserve `WATERLINE_ACCESS_MODE=read_only` et les permissions du token upstream plutôt que les gates Laravel de l’hôte.

### Service Waterline {#waterline-service}

:::warning Obsolète

L'image de service `durableworkflow/waterline` est obsolète depuis Server
3.52.1. Elle reçoit des correctifs de sécurité jusqu'au 2027-06-30 et n'est plus
prise en charge ensuite. Utilisez plutôt [Waterline intégré au Server](#built-in-waterline)
et suivez le [guide de migration](./waterline-migration.md), qui fait
correspondre chaque réglage `WATERLINE_*`. Le paquet Composer embarqué n'est pas
obsolète.

:::

L'image publiée contient son propre runtime PHP et Laravel. Elle ne nécessite
ni PHP, ni Composer, ni paquet Workflow sur l'hôte du conteneur et ne se
connecte jamais à la base de données du serveur autonome.

Cet exemple lie Waterline à l'interface de boucle locale sur le port hôte `8080`,
persiste son état d'interface dans un volume nommé et le connecte à un espace
de noms serveur :

```bash
export WATERLINE_SERVER_ENDPOINT=https://workflow.example.com
export WATERLINE_SERVER_TOKEN=replace-with-a-server-token

docker run --detach \
  --name waterline \
  --restart unless-stopped \
  --publish 127.0.0.1:8080:8080 \
  --volume waterline-data:/data \
  --env WATERLINE_SERVER_ENDPOINT \
  --env WATERLINE_SERVER_TOKEN \
  --env WATERLINE_NAMESPACE=orders \
  --env WATERLINE_ACCESS_MODE=read_only \
  --env WATERLINE_ALLOW_UNAUTHENTICATED=true \
  --env APP_URL=https://waterline.example.com \
  durableworkflow/waterline:%%artifact.waterlineVersion%%
```

Utilisez l'image 2.16.0 ou une version ultérieure. L'image 2.14.0, ainsi que l'image 2.15.0 publiée sur Docker Hub mais jamais annoncée, embarquent Symfony 7.4.21, concerné par CVE-2026-118514 et CVE-2026-118516. Un Waterline embarqué utilise les paquets Symfony de votre application : mettez-les à jour là.

Ouvrez `/waterline` via l'URL représentée par `APP_URL`. L'image écoute sur le
port conteneur `8080`. Définissez `PORT` seulement pour changer délibérément ce
port interne. `WATERLINE_PATH` modifie le préfixe d'URL `waterline` par défaut.
Le dépôt publie aussi une
[définition de service Docker Compose](https://github.com/durable-workflow/waterline/blob/main/deploy/docker-compose.service.yml)
avec la même frontière de connexion.

Le mode service a deux couches d'authentification indépendantes :

1. `WATERLINE_SERVER_TOKEN` est le jeton porteur utilisé quand le SDK PHP appelle
   `WATERLINE_SERVER_ENDPOINT`. L'observation des workflows, workers, files et
   planifications nécessite un rôle opérateur serveur. La santé serveur et les
   métriques opérateur peuvent nécessiter un rôle administrateur.
2. L'accès navigateur et API Waterline constitue la frontière d'entrée du
   déploiement. L'image autonome n'a pas d'annuaire d'utilisateurs Laravel hôte.
   `WATERLINE_ALLOW_UNAUTHENTICATED=true` ne convient donc que derrière un proxy
   inverse authentifiant ou sur une interface privée, comme la boucle locale
   ci-dessus. Gardez `false` tant que cette frontière d'authentification externe
   n'est pas en place.

Définissez `WATERLINE_NAMESPACE` sur l'espace de noms à inspecter. Waterline
l'envoie à chaque requête SDK. La valeur par défaut
`WATERLINE_ACCESS_MODE=read_only` bloque les mutations dans Waterline. Utilisez
`operator` uniquement avec un jeton serveur autorisé pour les commandes requises.

Le volume `/data` contient les vues enregistrées, préférences d'affichage et
l'état Laravel appartenant à Waterline. Par défaut, il contient une base SQLite
sur fichier à `/data/waterline.sqlite`. Il ne contient jamais l'historique de
workflows du serveur. Utilisez `DATABASE_URL` ou les paramètres `DB_*` habituels
si l'état propre de Waterline doit être dans MySQL ou PostgreSQL.

#### Santé et métriques {#health-and-metrics}

Ces sondes répondent à des questions différentes :

| Interface | Ce qu'elle prouve |
| --- | --- |
| `GET /up` | Le processus HTTP Waterline a démarré et peut répondre. Le contrôle de santé Docker de l'image utilise cette route. |
| `GET /waterline/api/v2/health` | Waterline peut assembler via le SDK PHP les preuves de santé serveur, d'enregistrement des workers et des files, dans l'espace de noms. |
| `GET /waterline/api/stats` | Les totaux du tableau de bord et le résumé opérateur issus du serveur utilisés par Waterline. |
| `GET /api/system/health` et `GET /api/system/operator-metrics` sur le serveur | Les contrats natifs de santé et d'exploitation du serveur, indépendants de Waterline. |

Traitez `/waterline/api/stats` comme du JSON opérateur, pas comme un point de
collecte Prometheus. Métriques SDK, journaux, traces et télémétrie applicative
personnalisée viennent toujours des workers. Un `/up` sain avec une réponse
Waterline de santé ou statistiques indisponible indique un problème de
connexion serveur, d'autorisation, d'espace de noms ou de capacité SDK plutôt
qu'un processus Waterline défaillant.

#### Visibilité des workflows et actions opérateur {#workflow-visibility-and-operator-actions}

En mode service, listes, détail d'exécution, export d'historique, planifications,
état des workers, preuves des files, signaux, mises à jour, requêtes de lecture,
réparation, annulation, terminaison et archivage sont projetés depuis le serveur
autonome configuré via le SDK PHP. Les formes des routes restent celles de la
[référence API opérateur Waterline](./waterline-operator-api.md). Les contrats
serveur sous-jacents restent dans la
[référence API Server](./polyglot/server-api-reference.md).

Waterline n'affiche que l'espace de noms configuré et les exécutions du serveur
connecté. Les exécutions embarquées restent visibles dans leur Waterline
embarqué, et celles gérées par Server dans le service ou ses interfaces natives.
Changer le backend Waterline ne migre ni ne combine les exécutions.

#### Frontières de diagnostic {#troubleshooting-boundaries}

| Symptôme | Frontière à vérifier |
| --- | --- |
| Le conteneur quitte avant de servir `/up` | Vérifiez `WATERLINE_SERVER_ENDPOINT` obligatoire, les droits d'écriture sur `/data`, la validité de `PORT`, les paramètres de base et les journaux bornés de migration au démarrage. |
| Une vue issue du serveur renvoie `401` ou `403` | Vérifiez `WATERLINE_SERVER_TOKEN` et son rôle serveur. Un refus à l'entrée Waterline relève séparément du proxy ou de `WATERLINE_ALLOW_UNAUTHENTICATED`. |
| Une route de mutation renvoie `waterline_read_only` | Gardez la lecture seule ou définissez explicitement `WATERLINE_ACCESS_MODE=operator`. Le jeton serveur doit toujours autoriser la commande. |
| Des workflows attendus sont absents | Confirmez `WATERLINE_NAMESPACE`, l'adresse serveur et le runtime qui a accepté le démarrage. Waterline ne recherche pas dans d'autres espaces de noms ou runtimes embarqués. |
| `/up` réussit mais la santé, les statistiques ou une vue signale une capacité indisponible | Vérifiez directement le serveur avec son API ou sa CLI, puis les rôles du jeton et la méthode requise dans le tuple publié Waterline/SDK PHP. |
| Une route de catalogue de services signale `backend_capability_unavailable` | Le mode service ne reproduit pas le catalogue de services interespaces de noms embarqué de Waterline. Utilisez les routes et l'API natives du serveur connecté pour cette capacité. |
| Une métrique personnalisée manque dans Waterline | Inspectez l'exportateur du worker. Waterline expose les faits durables d'exploitation, pas les métriques arbitraires des processus. |

### Bandeau d’environnement {#waterline-environment-banner}

Distinguez les onglets de production et hors production avec le bandeau Waterline. Waterline intégré au Server lit `DW_WATERLINE_ENV_NAME` et `DW_WATERLINE_ENV_COLOR`, et la couleur est un nom : `blue`, `green`, `orange`, `purple`, `red`, `yellow` ou `neutral`. Le [guide de migration](./waterline-migration.md#environment-badge-colors) convertit les valeurs hexadécimales ci-dessous en ces noms.

Ces variables fonctionnent en Laravel embarqué et avec l'image de service autonome :

```dotenv
WATERLINE_ENV_NAME=production
WATERLINE_ENV_COLOR="#dc3545"
```

`WATERLINE_ENV_COLOR` sélectionne une palette fixe compatible avec la CSP :

| Valeur acceptée | Couleur du bandeau |
| --- | --- |
| `#0d6efd` ou `#2563eb` | Bleu |
| `#198754` ou `#28a745` | Vert |
| `#6f42c1` ou `#7746ec` | Violet |
| `#dc3545` | Rouge |
| `#fd7e14` | Orange |
| `#ffc107` | Jaune |

Les autres valeurs donnent un gris neutre, y compris des couleurs hexadécimales valides comme `#ff0000`. Utilisez une valeur du tableau pour la couleur souhaitée.

En Laravel embarqué, les clés résolues `env_name` et `env_color` de `config/waterline.php` font autorité. La configuration publiée peut remplacer les valeurs issues de l’environnement. Après modification, reconstruisez le cache de configuration de l’application dans son déploiement habituel :

```bash
php artisan config:cache
```

Si le bandeau diffère de `.env`, inspectez la configuration résolue de Waterline : le cache reste effectif jusqu’à sa reconstruction. En mode service autonome, mettez à jour l’environnement du déploiement Waterline puis recréez ou redéployez son conteneur pour charger les valeurs. Ce sont des réglages d’affichage Waterline ; appliquez-les au service Waterline décrit plus haut.

## API de liste et de détail {#list-and-detail-api}

Les listes Waterline (`/waterline/api/flows/{bucket}`) et le détail d'exécution
(`/waterline/api/flows/{id}`) renvoient des contrats JSON typés, consommables
directement par vos tableaux de bord ou scripts. La
[référence API opérateur Waterline](./waterline-operator-api.md) documente les
routes, les familles de champs de détail, l'export d'historique, les actions
possibles, les planifications, les vues enregistrées, les préférences et le
contrat des actions opérateur.

### Contrat des actions possibles {#actionability-contract}

Waterline annote les lignes de liste, les réponses de détail et les exports
d'historique avec un contrat versionné des actions possibles. Les consommateurs
doivent utiliser `actionability_contract.schema = waterline.actionability` et
`actionability_contract.version = 1` pour identifier le contrat des champs suivants.

Le bloc `actionability` d'exécution indique si l'exécution choisie peut être réparée :

| Champ | Signification |
| --- | --- |
| `repair_state` | `repairable`, `blocked`, `not_needed` ou `unknown`. |
| `repairable` | Raccourci booléen pour `repair_state = repairable`. |
| `blocked_reason` | Code de raison stable si `repair_state = blocked`. |
| `status_bucket` | Catégorie Waterline qui a déterminé la décision pour l'exécution. |
| `closed_reason` | Raison durable de fermeture si l'exécution est fermée. |
| `task_problem` | Indique si Waterline a vu un problème de tâche sur l'exécution. |
| `diagnostic_only_evidence` | Vrai si au moins une ligne de preuve enfant est informative sans être une source de reprise. |

Les preuves sous `activities`, `waits`, `timers`, `exceptions`, `logs` et les
entrées de chronologie ou d'export peuvent aussi inclure leur bloc `actionability` :

| Champ | Signification |
| --- | --- |
| `state` | `actionable` si la ligne est une source de réparation valide, sinon `diagnostic_only`. |
| `repair_source` | Vrai uniquement pour les lignes appuyées par une source de référence réparable. |
| `diagnostic_only` | Vrai si la ligne ne doit pas servir de source de reprise. |
| `history_authority` | Référence source telle que `typed_history`, `mutable_open_fallback`, `failure_row_fallback` ou `unsupported_terminal_without_history`. |
| `history_unsupported_reason` | Code de raison stable pour un historique de repli non pris en charge. |

L'automatisation doit conditionner réparation, reprise et relecture à
`actionability.repair_state`, `actionability.repairable` et
`actionability.repair_source` sur chaque ligne. Une ligne avec
`diagnostic_only = true` n'est jamais une source de reprise durable, même si
elle contient des métadonnées d'échec ou de repli utiles. Les lignes avec
`history_authority = unsupported_terminal_without_history` ne servent qu'au
diagnostic : elles expliquent le blocage sans prouver un historique typé
suffisant pour reconstruire la progression sans risque.

## Actions du plan de contrôle depuis Waterline {#control-plane-actions-from-waterline}

Les opérateurs peuvent annuler, terminer, réparer et archiver depuis le détail.
Chaque action correspond à un `POST` sur le même identifiant d'exécution et
renvoie `200` avec le nouvel état, ou `409` si l'état courant ne permet pas l'action.

Waterline intégré au Server envoie chaque commande au Server avec la session
connectée. Le rôle de la session détermine les commandes proposées, et le Server
vérifie chaque requête.

Avec l'image de service, Waterline transmet les commandes prises en charge via le SDK
PHP. Les mutations nécessitent à la fois `WATERLINE_ACCESS_MODE=operator` et un
identifiant serveur autorisé pour la commande. L'API serveur et la CLI restent
utilisables directement sans Waterline.

Les clients ne configurent pas d'identifiant
Waterline-vers-Server pour cette interface gérée.

## Guides associés {#related-guides}

- [Passer au Waterline intégré au Server](./waterline-migration.md)
  remplace l'image de service obsolète.
- Les [garanties d'exécution et l'idempotence](./constraints/execution-guarantees.md)
  expliquent le contrat de relecture, de nouvelles tentatives, d'expiration des
  baux et de résultats durables qui détermine les preuves opérateur.
- Le [périmètre d'exploitation opérateur](./operator-operating-envelope.md)
  relie santé, état des files, reconstruction, export, archivage et topologie
  dans un même contrat opérateur.
- Les [échecs et la reprise](./failures-and-recovery.md) expliquent l'épuisement
  des tentatives, les échecs permanents, les délais et la réparation derrière
  les faits du tableau de bord.
- Le [développement assisté par IA](./ai-assisted-development.md) identifie les
  contrats Server, Waterline, CLI et lisibles par les LLM à utiliser pour diagnostiquer
  l'état d'un workflow.
