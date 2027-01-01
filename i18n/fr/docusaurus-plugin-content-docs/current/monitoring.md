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
  - état de réparation
---

# Supervision {#monitoring}

[Waterline](#built-in-waterline) est la page web du Server consacrée à l'état des
workflows. Elle fait partie du Server et s'active avec
`DW_WATERLINE_ENABLED=true`. La [CLI](./polyglot/cli.mdx) et
l'[API du Server](./polyglot/server-api-reference.md) montrent les mêmes faits,
que Waterline soit activé ou non.

Durable Workflow a deux plans d'observabilité :

| Plan | Source de vérité | Questions habituelles |
| --- | --- | --- |
| État durable | L'API du Server, Waterline et l'export d'historique | Le workflow a-t-il démarré ? Quelle exécution est courante ? Quel signal, mise à jour, temporisateur, activité, nouvelle tentative ou échec a été validé ? Quelle action opérateur est sûre maintenant ? |
| Télémétrie worker/runtime | Journaux des workers de file, enregistreurs de métriques SDK, points de terminaison Prometheus/OpenMetrics et traces applicatives | Les workers interrogent-ils les files ? Combien de temps prennent les tâches ? Un exportateur est-il configuré ? Les métriques personnalisées ont-elles quitté le processus worker ? |

Waterline ne remplace pas les métriques des workers. Si une métrique personnalisée
est enregistrée dans le code d'une activité ou d'un worker, collectez-la sur le
point de télémétrie du worker. Waterline permet de la corréler à l'historique
durable et à l'état courant de l'exécution.

La configuration des workers et clients reste distincte de l'interface opérateur.
Utilisez la [référence API du SDK Go](https://pkg.go.dev/go.durable-workflow.com/sdk),
la [référence API du SDK PHP](https://php.durable-workflow.com/api/),
la [référence API du SDK Python](https://python.durable-workflow.com/),
la [référence API du SDK Rust](https://rust.durable-workflow.com/) ou
la [référence API du SDK TypeScript](https://typescript.durable-workflow.com/) générées en
complément des guides de langage pour connecter clients et workers au runtime
propriétaire de l'espace de noms.

Si la télémétrie montre des prises en charge répétées, des courses d'achèvement
tardif ou des baux bloqués, lisez aussi les
[garanties d'exécution et l'idempotence](./constraints/execution-guarantees.md).
Ce contrat distingue l'incertitude du transport au moins une fois des résultats
durables dupliqués, pour éviter les mauvaises conclusions face à des preuves
qui ressemblent à des doublons.

Le SDK Go transmet les mêmes instruments partagés du client et du worker à un `metrics.Recorder`, et son module distinct `otel` les adapte à un meter OpenTelemetry. Consultez [Métriques et journalisation Go](https://go.durable-workflow.com/sdk/metrics/#Recorder).

Le SDK Rust fournit des recorders interchangeables et un adaptateur facultatif `metrics-prometheus`. Le défaut est no-op ; l’application gère endpoint scrape et cycle d’exporter. Voir la [configuration Rust et l’exemple publié](https://rust.durable-workflow.com/durable_workflow/guide/observing/index.html#metrics) pour noms exacts, tags bornés et limites d’observation.

## Traçage OpenTelemetry {#opentelemetry-tracing}

Reliez les requêtes de l’application, les tâches de workflow et les tentatives d’activité entre processus avec le traçage OpenTelemetry facultatif. Choisissez la configuration du runtime qui gère vos exécutions.

### Configurer le traçage {#set-up-tracing}

Configurez le fournisseur, l'échantillonnage, les propagateurs et un export borné avant d'activer la télémétrie du SDK. Consultez les [guide de traçage Go](https://go.durable-workflow.com/sdk/otel/), le [guide PHP](https://php.durable-workflow.com/operate/tracing/), le [guide Python](https://python.durable-workflow.com/telemetry/) ou l'[API Rust](https://rust.durable-workflow.com/durable_workflow/telemetry/) (en anglais).

| Runtime | Limite de propagation |
| --- | --- |
| Server | Avec [`DW_OBSERVABILITY_CONTEXT_ENABLED=true`](./polyglot/server-config-reference.md#native-server-3x), le Server accepte le `traceparent` W3C d'un appelant au démarrage, au signal, à la mise à jour et à l'annulation d'un workflow, et le transmet aux polls de workflow et d'activité qui le demandent. Il annonce `observability_context` dans les capacités worker de `GET /api/cluster/info`. Il ne conserve ni `tracestate` ni baggage, et n'annonce pas cette capacité lorsque l'authentification est désactivée. |
| SDK Go | Spans de tâche et de tentative optionnels via l'intercepteur de traçage du module `otel`. Le client transmet un trace parent W3C fourni explicitement (`tracecontext.WithTraceParent`), les journaux d'activité et de workflow portent les identifiants de trace de l'exécution, et le hook expérimental `worker.Config.StartWorkflowTrace` transmet le contexte de trace de chaque prise en charge de workflow au traceur de l'application. |
| SDK PHP, Python et Rust | Spans de tâches/tentatives et corrélation des logs sur activation. La propagation durable exige la capacité exacte annoncée par le serveur. Une capacité absente ou mal formée produit des traces de tâches indépendantes. |

Les identifiants de trace, de run, d'activité, de tentative et de requête restent distincts. Le baggage utilise une liste autorisée, vide par défaut; les liens n'en contiennent pas. L'application possède les fournisseurs et exporteurs. Un arrêt brutal peut perdre la télémétrie; le replay ne garantit pas un export exactement une fois. L'historique durable fait foi pour les résultats métier.

## Vues Waterline {#waterline-views}

### Vue du tableau de bord {#dashboard-view}

![Tableau de bord Waterline](https://raw.githubusercontent.com/durable-workflow/waterline/refs/heads/main/docs/screenshots/dashboard.png)

Le tableau de bord présente les totaux en cours, les compteurs d'exécutions
récentes et les métriques de l'ensemble des workers pour voir rapidement si
le travail progresse, stagne ou échoue.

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
| `workflow_task_claim_failed`, `activity_task_claim_failed`, `timer_task_claim_failed` | Le Server [n’a pas pu remettre la tâche à un worker](#hand-out-failed). |
| `workflow_task_waiting_for_compatible_worker`, `activity_task_waiting_for_compatible_worker`, `timer_task_waiting_for_compatible_worker` | Aucun worker enregistré n’est compatible avec l’exécution. |
| `timer_scheduled` | Attend un minuteur. |
| `waiting_for_signal`, `waiting_for_condition`, `waiting_for_child` | Attend un signal, un changement de condition ou un workflow enfant. |
| `waiting_for_unknown` | Rien n’est ouvert à la connaissance du Server, par exemple parce qu’un workflow TypeScript attend une promesse à lui. Un signal ou une mise à jour fait continuer l’exécution. |
| `activity_running_without_task` | Une activité s’exécute sans tâche ouverte. La réparation attend pour que le travail ne s’exécute pas deux fois. |
| `workflow_replay_blocked` | Le code du workflow ne correspond pas à l’exécution : il [ne peut pas rejouer l’historique](./features/versioning.md#blocked-run), ou il [demande quelque chose d’invalide](#invalid-step). Le Server réessaie de lui-même. |
| `repair_needed` | L’exécution n’a aucun moyen fiable de continuer, par exemple après un bail expiré, un envoi échoué ou une tâche manquante. Cela inclut les tâches de workflow que les workers continuent de faire échouer. |
| `closed` | L’exécution est fermée. |

### Une tâche que le Server ne peut pas remettre {#hand-out-failed}

Si une donnée enregistrée pour un workflow est illisible, le Server ne peut pas remettre sa
tâche à un worker. Les autres workflows continuent. Le Server réessaie de lui-même, avec
cinq minutes de pause au plus. `dw workflow:describe <workflow-id>` et Waterline indiquent ce
qui ne va pas et l’heure du prochain essai.

**Que faire :** si la situation persiste, mettez fin au workflow avec
`dw workflow:terminate <workflow-id>`.

Dans l’API du Server, `task_attention` de l’exécution dit la même chose, avec le `reason`
`task_hand_out_failed`. Les exécutions dont le code ne correspond pas y portent
`workflow_replay_blocked`, et celles dont les workers perdent sans cesse la tâche,
`workflow_task_lease_lost`. `GET /api/workflows?task_attention=true` les liste toutes.

### Un workflow dont le code demande quelque chose d’invalide {#invalid-step}

Par exemple une activité avec une limite de temps de 0, ou un texte dans un attribut de recherche
de type `int`. Aucune répétition ne peut rendre une telle étape valide. Le workflow n’échoue pas :
il reste arrêté et dit quel champ est faux et pourquoi. `dw workflow:describe <workflow-id>` et
Waterline l’affichent, et dans l’API du Server c’est le `message` de `task_attention` :

> The run_timeout_seconds of the child workflow "shipping.parcel" must be a whole number of at least 1. It is 0.

**Que faire :** corrigez le code et déployez-le. Le workflow continue là où il en est. Le Server
réessaie de lui-même, avec cinq minutes de pause au plus. Pour réessayer tout de suite, utilisez
`dw workflow:repair <workflow-id>`. Les activités locales terminées avant l’étape invalide ne
s’exécutent pas une seconde fois.

Vous voyez la même chose dans deux autres cas :

- **Un worker ne peut pas lire une valeur enregistrée,** par exemple un signal dont le type a
  changé.
- **La même tâche a échoué cinq fois de suite,** quelle que soit l’erreur. Le SDK a peut-être refusé
  lui-même une étape invalide, ou un service dont le workflow a besoin est indisponible.

**Un nom ne peut ni commencer ni finir par une espace.** Cela vaut pour les types d’activité, les
types de workflow enfant, les clés de condition, les identifiants de changement comme
`patched("fix ")`, les noms d’une opération de service, ainsi que le nom et les identifiants d’un
signal envoyé à un autre workflow.

### Filtre des problèmes de tâche {#task-problem-filter}

Les exécutions dont les tâches de workflow posent problème ont `task_problem = true`. Filtrez les listes sur `task_problem` (Task Problem dans Waterline). `task_problem_badge.code` en indique le type :

- `replay_blocked` (Task Failure): le code du workflow ne correspond pas à l’exécution.
- `active` (Task Problem): du travail de tâche de workflow manque, est relancé ou ne peut pas être livré pour l’instant.
- `history` (Task History): l’exécution a eu besoin plus tôt d’une réparation de tâche de workflow ou d’une reprise du rejeu.

### Métriques et santé {#stuck-run-metrics}

`dw system:operator-metrics` compte les exécutions ouvertes dans chaque état problématique. Les exécutions fermées ne sont pas comptées.

| Champ | Signification |
| --- | --- |
| `operator_metrics.runs.replay_blocked` | Exécutions ouvertes dans `workflow_replay_blocked`. |
| `operator_metrics.runs.oldest_replay_blocked_at`, `operator_metrics.runs.max_replay_blocked_age_ms` | Depuis quand l’exécution bloquée le plus longtemps est bloquée, et pendant combien de temps. |
| `operator_metrics.runs.repair_needed`, `operator_metrics.runs.oldest_repair_needed_at`, `operator_metrics.runs.max_repair_needed_age_ms` | La même chose pour `repair_needed`. |

La vérification de santé consultative `replay_blocked_runs` (catégorie `correctness`) signale `warning` tant qu’une exécution ouverte est bloquée au rejeu.

### Échecs de tâches de workflow côté Server {#server-workflow-task-failures}

Le Server signale les tâches de workflow en échec dans `GET /api/system/metrics`, sous `metrics.dw_workflow_task_consecutive_failures` :

- `max_consecutive_failures`: le plus grand nombre de tentatives parmi les tâches de workflow en échec de l’espace de noms. Le premier échec compte pour un.
- `failed_task_count`: le nombre de tâches de workflow en échec.
- `by_workflow_type`: jusqu’à 20 types de workflow, le plus haut `max_consecutive_failures` en premier, chacun avec son propre `max_consecutive_failures` et son `failed_task_count`. `suppressed_workflow_type_count` et `suppressed_failed_task_count` couvrent le reste.

Déclenchez une alerte quand `max_consecutive_failures` continue d’augmenter : une tâche de workflow échoue encore et encore sur les workers au lieu de se terminer.

### Réparation {#repair}

- `workflow_replay_blocked`: déployez un code de workflow capable de rejouer l’historique enregistré (voir [Versionnage](./features/versioning.md)), ou corrigez l’[étape invalide](#invalid-step), et l’exécution reprend d’elle-même. Une réparation la réessaie tout de suite.
- `repair_needed`: réparez l’exécution, ou laissez la passe de réparation s’en charger (`dw system:repair-pass`). Le Server accepte aussi `POST /api/workflows/{workflowId}/runs/{runId}/repair`.

Voir [Échecs et reprise](./failures-and-recovery.md) pour ce que fait la réparation.

### Constats de débogage des exécutions sur le Server natif {#native-run-debug-findings}

Ouvrez l’exécution concernée dans Waterline et repérez le dernier événement enregistré dans sa chronologie. Inspectez la même exécution avec `dw debug workflow <workflow-id> --run-id <run-id> --output=json`. Sélectionnez son espace de noms dans la CLI. `execution.liveness_state` indique les attentes normales et `findings` aide à diagnostiquer les problèmes de distribution ou de reprise. La sortie contient un échantillon limité du travail en attente.

| `diagnostic_status` | Que vérifier |
| --- | --- |
| `waiting` | Consultez l’attente actuelle et le prochain événement planifié. Une exécution peut rester inactive jusqu’à l’arrivée du signal ou du minuteur attendu. |
| `pending_work` | Examinez les tâches prêtes ou sous bail et leurs files. Les constats permettent de distinguer un problème de worker, de routage ou de capacité. |
| `queue_backlog` | Vérifiez l’ancienneté du retard de la file et la santé des workers. Le retard à lui seul n’explique pas pourquoi cette exécution est inactive. |
| `needs_attention` | Examinez le constat et l’échec récent avant de tenter une réparation. |
| `running`, `terminal` | Cherchez dans la chronologie la dernière avancée ou l’issue finale. |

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
| `workflow_replay_blocked` | Le code du workflow ne peut pas rejouer l’historique, ou il demande [quelque chose d’invalide](#invalid-step). Déployez un code qui convient. L’exécution reprend alors d’elle-même. |
| `no_compatible_worker` | La tâche requiert un marqueur de compatibilité qu’aucun worker actif de la file ne déclare. Rétablissez un worker qui déclare ce marqueur. |
| `no_update_capable_worker` | Une tâche prête porte une mise à jour acceptée, mais aucun worker actif du type de l’exécution sur sa file ne peut la prendre. `update_fleet_reason` indique ce qui leur manque : `update_capability_missing` (aucun ne déclare `workflow_updates`), `protected_update_capability_missing` (aucun n’accepte d’arguments de mise à jour protégés) ou `update_not_declared` (aucun ne déclare le nom de la mise à jour). Démarrez un worker qui enregistre le gestionnaire de la mise à jour. |
| `workflow_build_draining` | La tâche exige un build qui a été retiré de la distribution. Réactivez ce build s’il doit recevoir du travail et vérifiez qu’un worker compatible interroge la file. |
| `no_eligible_workflow_worker` | Aucun worker actif ne correspond au build et au type de la tâche. Démarrez un worker compatible et vérifiez son enregistrement et ses interrogations de la file. |
| `workflow_definition_routing_blocked` | La tâche prête ne dispose d’aucune route de définition de workflow admissible. Vérifiez les exigences de routage et les définitions déclarées sur sa file. |

Le constat sur les emplacements occupés exige une mesure récente de chaque worker admissible. En l’absence de mesure récente, la capacité reste inconnue. Consultez [Admission des files de tâches](./polyglot/task-queue-admission.md).

## Déploiement et accès à Waterline {#waterline-deployment-and-access}

### Intégré au Server {#built-in-waterline}

Waterline fait partie du Server et est désactivé par défaut. Activez-le avec un seul
réglage :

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
  termine TLS et transmet le chemin sans le modifier. Sur
  `http://localhost`, il fonctionne sans HTTPS.
- **Anglais uniquement.** L'interface intégrée n'existe dans aucune autre
  langue.
- **Aucun hôte externe.** Elle ne charge rien depuis un CDN ni aucun autre hôte,
  fonctionne donc sur un réseau isolé, et n'envoie aucune télémétrie.

La [référence du
Server](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#operator-ui-waterline)
décrit le comportement complet, y compris les proxys inverses et l'API de session.

### Bandeau d’environnement {#waterline-environment-banner}

Donnez à la production sa propre couleur, pour que personne ne la confonde avec
un système de test :

```dotenv
DW_WATERLINE_ENV_NAME=production
DW_WATERLINE_ENV_COLOR=red
```

La couleur est `blue`, `green`, `orange`, `purple`, `red`, `yellow` ou `neutral`.

### Depuis l’image Waterline {#from-the-image}

`durableworkflow/waterline` est un conteneur à part, du temps où Waterline ne
faisait pas encore partie du Server. Il reçoit des correctifs de sécurité
jusqu’au 30 juin 2027. Les deux peuvent fonctionner côte à côte pendant la
transition :

1. Définissez `DW_WATERLINE_ENABLED=true` sur le Server.
2. Donnez à chacun son propre jeton à la place du `WATERLINE_SERVER_TOKEN`
   partagé : `DW_VIEWER_TOKEN` pour consulter, `DW_OPERATOR_TOKEN` pour
   modifier. Personne n’entre sans jeton.
3. Dirigez vers le Server le nom d’hôte que tout le monde connaît. Le proxy ne
   doit pas retirer `/waterline` du chemin.
4. Arrêtez le conteneur, et supprimez sa base de données et ses réglages
   `WATERLINE_*`.

Ces réglages ont un nouveau nom. Tous les autres disparaissent :

| Image | Server |
| --- | --- |
| `WATERLINE_PATH=waterline` | `DW_WATERLINE_PATH=/waterline`, avec la barre oblique |
| `WATERLINE_ENV_NAME` | `DW_WATERLINE_ENV_NAME` |
| `WATERLINE_ENV_COLOR` | `DW_WATERLINE_ENV_COLOR`, avec un nom de la liste ci-dessus, pas un nombre comme `#dc3545` |
| `WATERLINE_WORKER_STALE_AFTER_SECONDS` | `DW_WORKER_STALE_AFTER_SECONDS` |

Les vues enregistrées ne sont pas reprises. L’adresse d’une liste contient
maintenant ses filtres : ajoutez-la à vos favoris. Les scripts qui lisent
`/waterline/api/` utilisent à la place l’[API du
Server](./polyglot/server-api-reference.md#waterline) avec un jeton.

Si votre application Laravel inclut le paquet Waterline, rien ne change pour
vous.

## Actions du plan de contrôle depuis Waterline {#control-plane-actions-from-waterline}

Les opérateurs peuvent annuler, terminer, réparer et archiver depuis le détail.
Si l'état courant de l'exécution ne permet pas une action, le Server la refuse
avec `409`.

Waterline intégré au Server envoie chaque commande au Server avec la session
connectée. Le rôle de la session détermine les commandes proposées, et le Server
vérifie chaque requête.

[Ce qu’utilise Waterline](./polyglot/server-api-reference.md#waterline) indique la route qui
correspond à chaque page.

## Guides associés {#related-guides}

- Les [garanties d'exécution et l'idempotence](./constraints/execution-guarantees.md)
  expliquent le contrat de relecture, de nouvelles tentatives, d'expiration des
  baux et de résultats durables qui détermine les preuves opérateur.
- Les [échecs et la reprise](./failures-and-recovery.md) expliquent l'épuisement
  des tentatives, les échecs permanents, les délais et la réparation derrière
  les faits du tableau de bord.
- [Utiliser Durable Workflow avec un agent de programmation](./agent-operating-loop.md)
  montre les commandes dont un agent a besoin pour trouver pourquoi un workflow est
  bloqué.
