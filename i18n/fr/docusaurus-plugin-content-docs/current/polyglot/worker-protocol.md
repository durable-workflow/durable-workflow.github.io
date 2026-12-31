---
sidebar_position: 5
title: Protocole worker
description: Implémenter le protocole versionné du plan worker pour les interrogations, baux, relectures d'historique, heartbeats, finalisations et résultats de tâches externes.
tags:
  - worker-protocol
  - external-workers
  - polyglot
keywords:
  - protocole worker
  - interrogation des workers externes
  - passerelle de tâches de workflow
---

# Protocole worker {#worker-protocol}

Durable Workflow expose un protocole worker versionné via deux contrats de
passerelle. Ces contrats définissent l'ensemble des opérations utilisées par
les workers externes, y compris le serveur Durable Workflow autonome, pour
interroger, prendre en charge, exécuter et terminer les tâches de workflow et d'activité.

## Version du protocole {#protocol-version}

La version du protocole est **1.20**.
La numérotation suit un modèle de type semver :

- La version **majeure** augmente pour un changement incompatible (nouveaux
  champs obligatoires, opérations supprimées, sémantique de pagination modifiée).
- La version **mineure** augmente pour des ajouts (nouveaux champs facultatifs,
  nouveaux types de commandes non terminales).

Un worker envoie `X-Durable-Workflow-Protocol-Version: 1.20` avec chaque requête,
comme le font tous les SDK. Le Server refuse un en-tête absent et toute autre
version. Deux types de routes acceptent aussi une version ultérieure : un worker qui a
enregistré `workflow_task_turns` envoie `1.24` sur les routes de cette capacité, et
`1.21` va avec un `continue_as_new` qui nomme un `target_build`.

Un worker indique ses capacités facultatives lorsqu'il s'enregistre. La version du protocole
ne les active pas. Chaque SDK indique `cooperative_cancellation`, pour qu'un workflow annulé
puisse faire son nettoyage.

Vous pouvez récupérer la description complète du protocole par programmation :

```php
use Workflow\V2\Support\WorkerProtocolVersion;

$summary = WorkerProtocolVersion::describe();
// Returns version, verb lists, command types, and pagination defaults.
```

## Découverte des capacités {#capability-discovery}

Le serveur autonome publie les capacités du protocole worker dans
`GET /api/cluster/info`, sous forme de deux objets :

- `worker_protocol.server_capabilities` est l'ensemble complet : chaque
  capacité qu'un worker peut utiliser ou négocier sur ce serveur. Lisez-le
  avant l'enregistrement, pour décider de ce que le worker propose.
- `worker_protocol.answer_capabilities` est l'objet que les réponses du plan
  worker reprennent sous `server_capabilities`, y compris celles
  d'interrogation, de heartbeat, de finalisation et d'échec, et la réponse
  d'une interrogation embarquée. Il est le même pour chaque worker, quelle que
  soit la version de protocole qu'il envoie.
  `worker_protocol.answer_capabilities_digest` est son digest.

Une réponse d'enregistrement contient ce que cet enregistrement a négocié ;
elle peut donc différer des deux objets. Par exemple, les tours de tâches de
workflow n'y figurent que pour un worker qui s'est enregistré pour eux avec le
protocole 1.24.

Un worker peut cesser de recevoir cet objet dans chaque réponse. Il envoie
`X-Durable-Workflow-Server-Capabilities-Digest` dans les requêtes du plan
worker, avec le digest des capacités qu'il détient, ou `none` tant qu'il n'en
détient aucune. Chaque copie que le worker détient déjà revient alors sous la
forme de la chaîne du digest : `sha256:` suivi de 64 chiffres hexadécimaux en
minuscules. Des capacités modifiées reviennent en entier, avec un membre
`digest`. Une requête sans l'en-tête reçoit l'objet complet. Une interrogation
vide passe d'environ 19 Ko à moins de 200 octets. Un worker qui reçoit une
chaîne de digest qu'il ne sait pas résoudre garde la réponse et utilise à sa
place `worker_protocol.answer_capabilities` de `GET /api/cluster/info`. Les
règles, y compris la résolution d'un digest quand des requêtes se chevauchent,
sont dans `x-durable-workflow-server-capabilities-digest` de l'[OpenAPI du
protocole worker](/platform-protocol-specs/worker-protocol-api.openapi.yaml).

Lisez ces champs avant d'envoyer des champs de commande facultatifs :

- `supported_workflow_task_commands` : types de commandes acceptés par la
  finalisation d'une tâche de workflow.
- `poll_status` : les réponses d'interrogation portent un état lisible par
  machine même sans tâche louée, ce qui évite de déduire l'état de la file de
  `task: null`. Voir [État des réponses d'interrogation](#poll-response-status).
- `activity_retry_policy` et `activity_timeouts` : options de nouvelle
  tentative et de délai des commandes d'activité.
- `worker_session_verbs` et `worker_sessions` : opérations du cycle de vie des
  sessions de workers, champs des commandes d'activité, renouvellement,
  détection des échecs et états terminaux. La forme du runtime des sessions
  est spécifiée par
  [`worker-sessions-runtime.schema.json`](/platform-protocol-specs/worker-sessions-runtime.schema.json).
- `child_workflow_retry_policy` et `child_workflow_timeouts` : options de
  nouvelle tentative et de délai des workflows enfants.
- `parent_close_policy` : prise en charge de la politique de fermeture du parent des enfants.
- `query_tasks` : tâches de requête de workflow routées par le serveur vers les runtimes externes.
- `non_retryable_failures` : prise en charge des métadonnées d'échec des workflows et activités.

Avant toute interrogation, chaque worker doit inscrire son espace de noms, sa file de
tâches, son runtime, ses clés de types pris en charge et sa capacité locale via
`POST /api/worker/register`. La référence [Espaces de noms, authentification et inscription
des workers](/docs/polyglot/namespace-auth-workers) fige cette charge d'inscription et le
contrat d'authentification par rôle. Consultez [Comment une tâche parvient à un
worker](/docs/polyglot/task-queue-admission#task-matching) pour le contrat général de
découverte des tâches prêtes et d'attribution des baux. Pour exécuter plusieurs activités
sur le même worker, consultez [Sessions de worker](/docs/features/worker-sessions/).

`runtime` est le nom du SDK sur lequel repose le worker : `go`, `php`, `python`,
`rust` ou `typescript`, ou bien `other` pour un worker écrit sans SDK. Tout
worker peut ajouter `runtime_detail`, un texte libre de 128 caractères au plus :

```json
{"runtime": "other", "runtime_detail": "bash 5.2, curl, jq 1.7"}
```

Les listes de workers, les détails des files de tâches et Waterline affichent ce
texte à côté du runtime. Le serveur ne l'interprète pas et refuse les caractères
de contrôle, de largeur nulle et de format bidirectionnel. Il a été écrit par un
worker : échappez-le partout où vous l'affichez. `GET /api/cluster/info` liste
les noms acceptés dans `worker_protocol.worker_runtimes`. Un serveur qui n'envoie
pas ce champ refuse `other` avec `422`.

## Sémantique d'exécution {#execution-semantics}

Le transport worker est une coordination distribuée au moins une fois, pas une
livraison exactement une fois :

- la relecture d'une tâche de workflow reconstruit l'état à partir de
  l'historique validé ; ce n'est pas une nouvelle tentative du workflow ;
- quand le bail d'une tâche d'activité expire, la tentative est consommée, et le
  Server n'en planifie une autre que si la
  [politique de nouvelle tentative](../defining-workflows/activities.md#options) le permet ;
- les rapports tardifs de finalisation ou d'échec peuvent être rejetés comme
  périmés, leur tentative étant déjà close.

Utilisez `activity_execution_id` comme clé d'idempotence distante par défaut
quand un worker ou transporteur communique avec un autre système. N'utilisez
`activity_attempt_id` que si le système aval doit distinguer les essais
séparés d'une même exécution logique d'activité.

Lisez [Garanties d'exécution et idempotence](/docs/constraints/execution-guarantees)
pour le contrat de référence de relecture, nouvelles tentatives, expiration
des baux, relivraison et historique durable exactement une fois derrière ces opérations.

## Passerelle de tâches de workflow {#workflow-task-bridge}

Le contrat `WorkflowTaskBridge` définit l'interaction d'un worker externe avec
les tâches durables de workflow :

| Opération | Description |
|------|-------------|
| `poll` | Trouver les tâches de workflow prêtes correspondant aux critères de file et de compatibilité |
| `claim` / `claimStatus` | Prendre une tâche précise et acquérir son bail, qui se termine au `lease_expires_at` de la réponse sauf si `heartbeat` le prolonge |
| `historyPayload` | Récupérer l'historique complet de relecture d'une tâche prise en charge |
| `historyPayloadPaginated` | Récupérer l'historique par pages pour les grands workflows |
| `execute` | Prendre et exécuter une tâche dans le processus avec l'exécuteur du paquet |
| `complete` | Soumettre les commandes d'un worker externe pour terminer une tâche |
| `fail` | Enregistrer un échec de tâche depuis un worker externe |
| `heartbeat` | Prolonger le bail d'une tâche prise en charge |

### Historique paginé {#paginated-history}

Pour les workflows à historique volumineux, utilisez `historyPayloadPaginated`
pour récupérer les événements par pages :

```php
use Workflow\V2\Contracts\WorkflowTaskBridge;

$bridge = app(WorkflowTaskBridge::class);

$afterSequence = 0;
$allEvents = [];

do {
    $page = $bridge->historyPayloadPaginated($taskId, $afterSequence, 500);
    $allEvents = array_merge($allEvents, $page['history_events']);
    $afterSequence = $page['next_after_sequence'] ?? $afterSequence;
} while ($page['has_more']);
```

La taille de page par défaut est de 500 événements (comme
`WorkerProtocolVersion::DEFAULT_HISTORY_PAGE_SIZE` et la valeur
`default_history_page_size` publiée dans les capacités du protocole worker) ;
le maximum est de 1000. Les serveurs peuvent annoncer une autre valeur par
défaut effective dans le manifeste : préférez lire la capacité publiée plutôt
que coder l'un de ces nombres en dur. La réponse inclut `has_more` et
`next_after_sequence` pour la pagination par curseur.
Une page s'arrête aussi à 8 Mio de payloads, mais elle contient toujours au moins un événement.

L'historique d'un worker peut montrer un événement autrement que l'historique
propre de l'exécution. Dès que l'historique lu par un worker inclut
l'application d'un signal, l'événement `SignalReceived` de ce signal porte un
membre de payload supplémentaire, `workflow_sequence`. Il contient la séquence
de l'événement `SignalApplied` qui a appliqué le
signal. L'événement stocké ne change jamais, et la route d'historique de
l'exécution ainsi que l'export d'historique le montrent sans ce membre. Une
fois présent, le membre ne change jamais. Un worker qui compare un
`SignalReceived` en cache avec une page récente doit traiter les deux formes
comme le même événement. La règle est
`x-durable-workflow-signal-received-late-sequence` dans
l'[OpenAPI du protocole worker](/platform-protocol-specs/worker-protocol-api.openapi.yaml).

Avec Native Server, une page d'historique peut se terminer par des événements
enregistrés après la prise de la tâche, au-delà du `last_history_sequence` reçu
avec elle. La page contient alors le nouveau `last_history_sequence` de
l'exécution. Un worker peut utiliser ces événements, et le serveur accepte les
commandes qui en découlent. Lisez les pages jusqu'à ce que
`next_history_page_token` soit `null`, et vérifiez qu'il ne manque aucune
séquence.

La tâche suivante de l'exécution peut alors annoncer un résultat que le worker
a déjà utilisé. Si elle n'apporte rien de nouveau, terminez-la avec
[`WorkflowTaskWaitingForHistory`](#completion-heartbeat-and-fail-requests). Seul
un worker enregistré pour `workflow_task_turns` reçoit des pages qui s'arrêtent
là où s'arrêtait l'historique à la prise de la tâche.

### Compression de l'historique {#history-compression}

Pour les historiques très volumineux, la passerelle ou le serveur peut
compresser les événements pour réduire la taille du transfert. La compression
est facultative : l'appelant doit la demander par un paramètre de type `Accept-Encoding`.

Si le nombre d'événements d'une réponse dépasse le seuil de compression
(50 événements), la passerelle peut renvoyer :

- `history_events` : `[]` (tableau vide indiquant que les événements sont dans la clé compressée) ;
- `history_events_compressed` : charge utile compressée encodée en base64 ;
- `history_events_encoding` : algorithme utilisé (`gzip` ou `deflate`).

L'appelant décode base64, décompresse avec l'algorithme indiqué et décode le
résultat JSON pour retrouver le tableau `history_events` d'origine.

```php
use Workflow\V2\Support\HistoryPayloadCompression;

// Compress a history payload for transfer (bridge/server side).
$compressed = HistoryPayloadCompression::compress($payload, 'gzip');

// Decompress on the worker side.
$original = HistoryPayloadCompression::decompress($compressed);
```

Si l'appelant ne demande pas la compression, ou si le nombre d'événements est
sous le seuil, la réponse contient le tableau standard `history_events` non compressé.

### Sémantique d'interrogation longue {#long-poll-semantics}

Les deux opérations `poll` proposent un mode d'interrogation longue
facultatif. Si l'appelant inclut `timeout_seconds`, la passerelle ou le serveur
garde la connexion ouverte jusqu'à cette durée en attendant qu'une tâche
correspondante soit prête, plutôt que de renvoyer immédiatement un résultat vide.

| Paramètre | Valeur par défaut | Min | Max |
|-----------|---------|-----|-----|
| `timeout_seconds` | 30 | 1 | 60 |

Native Server accepte `timeout_seconds` de 0 à 60. `0` répond immédiatement.
Sans ce paramètre, il attend `DW_WORKER_POLL_TIMEOUT` secondes, 30 par
défaut.

Comportement :

- Une tâche devenant prête pendant l'attente est renvoyée immédiatement.
- Si le délai expire sans tâche, la réponse conserve l'enveloppe normale et
  renvoie `task: null` avec `poll_status: "empty"`.
- Le client devrait réessayer immédiatement après une réponse vide, sauf s'il s'arrête.
- Les délais HTTP de transport devraient dépasser 60 secondes pour éviter les déconnexions prématurées.

Basez-vous sur `poll_status` avant de supposer qu'une interrogation vide signifie
une capacité inutilisée. [État des réponses d'interrogation](#poll-response-status)
liste toutes les valeurs.

```php
use Workflow\V2\Support\WorkerProtocolVersion;

$semantics = WorkerProtocolVersion::longPollSemantics();
// ['default_timeout_seconds' => 30, 'min_timeout_seconds' => 1, 'max_timeout_seconds' => 60]

// Clamp a caller-supplied timeout to the valid range.
$clamped = WorkerProtocolVersion::clampLongPollTimeout($userTimeout);
```

### État des réponses d'interrogation {#poll-response-status}

Le serveur conserve un contrat unique pour les interrogations des tâches de
workflow, d'activité et de requête de lecture :

- `task` : charge utile de la tâche louée, ou `null` si aucune n'a été louée.
- `poll_status` : résultat lisible par machine de la tentative d'interrogation.
- `protocol_version` et `server_capabilities` : champs repris du manifeste du protocole worker.

Les workers devraient examiner `poll_status` avant toute supposition sur
`task` propre à une route :

| `poll_status` | État HTTP habituel | Signification |
| --- | --- | --- |
| `leased` | `200` | Le serveur a loué du travail et `task` contient la charge utile. |
| `empty` | `200` | Aucune tâche correspondante n'était prête avant le retour de l'interrogation. Une interrogation d'activités renvoie aussi cette valeur tant que la distribution de la file est en pause. |
| `task_queue_changed` | `200` | Uniquement pour un worker inscrit avec la capacité `cross_kind_poll_wake` : un autre travail est arrivé dans la file. Interrogez de nouveau chaque type de tâche. |
| `workflow_task_pending` | `200` | Uniquement pour les interrogations de requêtes de lecture. Une tâche de workflow de l'exécution doit être traitée avant la requête. Interrogez les tâches de workflow. |
| `workflow_task_leased` | `200` | Uniquement pour les interrogations de requêtes de lecture. Un worker traite une tâche de workflow de l'exécution, et la requête l'attend. Interrogez de nouveau. |
| `stale_worker_registration` | `200` | L'enregistrement du worker a été remplacé, ou le worker est resté silencieux trop longtemps. Voir [Heartbeats du worker](#worker-heartbeats). |
| `no_workflow_capability` | `200` | Une interrogation de workflow demandait aussi des tâches de validation de mises à jour, mais le worker n'a inscrit aucun type de workflow. |
| `draining` | `409` | La cohorte build-id du worker est en drainage ; le serveur refuse tout nouveau bail et renvoie `reason: "worker_draining"`. |
| `conflict` | `409` | Le `poll_request_id` a déjà servi pour d'autres types de tâches. `reason` donne les détails. |
| `unsupported` | `409` | L'interrogation demandait des tâches de validation de mises à jour, mais le worker n'a pas inscrit cette capacité. |
| `long_poll_capacity_exhausted` | `429` | Le Server garde déjà en attente toutes les interrogations qu'il autorise. Attendez la durée indiquée par `Retry-After`, puis interrogez de nouveau. |
| `storage_pressure`, `storage_admission_unavailable` | `503` | Le stockage du Server est sous pression, ou son état est inconnu. Attendez `retry_after_seconds`, puis interrogez de nouveau avec le même `poll_request_id`. |

D'autres refus peuvent arriver sans `poll_status`, par exemple
`worker_not_registered` ou `backend_unavailable`. Basez-vous alors sur `reason`.

### Requêtes de finalisation, de heartbeat et d'échec {#completion-heartbeat-and-fail-requests}

Les points `complete`, `heartbeat` et `fail` des tâches de workflow exigent
tous que le worker répète deux champs d'identité du bail provenant de la
réponse d'interrogation ou de prise en charge :

| Champ | Type | Description |
|------|------|-------------|
| `lease_owner` | chaîne | Identité du worker détenant le bail. Doit correspondre au `lease_owner` renvoyé par `poll` ou `claim`. |
| `workflow_task_attempt` | entier ≥ 1 | Numéro de tentative de la tâche sous bail. Doit correspondre au `workflow_task_attempt` renvoyé par `poll` ou `claim`. |

Les tentatives périmées ou les mauvais détenteurs de bail sont rejetés avant
l'application des commandes : un worker au bail expiré ne peut donc pas
valider de commandes de relecture sur une tâche reprise par un autre worker.

Un `complete` de tâche de workflow doit porter au moins une commande ; un tableau `commands` vide est refusé avec `422`. Quand une tâche n'a rien de nouveau à enregistrer, par exemple une tâche avec un signal dont le gestionnaire ne planifie rien, ou un tour dont toutes les attentes ouvertes sont encore en suspens, terminez-la avec `fail` et `failure.type: "WorkflowTaskWaitingForHistory"` :

```json
{
  "lease_owner": "py-worker-1",
  "workflow_task_attempt": 1,
  "registration_token": "<registration-token>",
  "failure": {
    "message": "No new commands",
    "type": "WorkflowTaskWaitingForHistory"
  }
}
```

Native Server répond avec `outcome: "waiting_for_history"` et ne relance pas la tâche. L'exécution attend son prochain réveil durable. Si la tâche a appliqué une mise à jour, terminez-la plutôt avec la réponse à cette mise à jour. Tout autre type d'échec relance la tâche de workflow avec le `workflow_task_attempt` suivant.

Points de terminaison et corps des requêtes :

- `POST /api/worker/workflow-tasks/{task_id}/complete` : exige `lease_owner`,
  `workflow_task_attempt` et un tableau `commands` non vide. Voir les
  [types de commandes](#command-types) pour leur forme.
- `POST /api/worker/workflow-tasks/{task_id}/heartbeat` : exige `lease_owner`
  et `workflow_task_attempt`. Renvoie l'expiration du bail renouvelé et l'état
  actuel de l'exécution.
- `POST /api/worker/workflow-tasks/{task_id}/fail` : exige `lease_owner`,
  `workflow_task_attempt` et un objet `failure` contenant `message`
  (obligatoire), plus `type` et `stack_trace` facultatifs.
  Si les arguments d'un signal ne conviennent pas au workflow, mettez
  `invalid_signal_arguments` dans `failure.reason` et la séquence de son
  `SignalReceived` dans `failure.sequence`. Le Server rejette alors le signal, et
  l'exécution continue sans lui. Faites-le seulement à la première lecture du
  signal, et seulement si le workflow n'a rien enregistré depuis.

Exemple de requête de finalisation :

```json
{
  "lease_owner": "py-worker-1",
  "workflow_task_attempt": 1,
  "commands": [
    { "type": "complete_workflow" }
  ]
}
```

Exemple de requête de heartbeat :

```json
{
  "lease_owner": "py-worker-1",
  "workflow_task_attempt": 1
}
```

Exemple de requête d'échec :

```json
{
  "lease_owner": "py-worker-1",
  "workflow_task_attempt": 1,
  "failure": {
    "message": "Replay mismatch at event 7",
    "type": "DeterminismFailed"
  }
}
```

### Jeton d'enregistrement du bail {#lease-registration-token}

Le propriétaire du bail et le numéro de tentative sont visibles par les autres workers ; ils ne prouvent donc pas quel enregistrement détient un bail. L'enregistrement du worker renvoie un `registration_token`, et la réponse d'enregistrement annonce `server_capabilities.lease_registration_token` avec `field: "registration_token"`. Envoyez ce jeton comme `registration_token` dans ces requêtes :

- chaque requête de bail : achèvements, échecs et heartbeats des tâches de workflow, d'activité, de requête et de validation de mise à jour ;
- le renouvellement du bail et les rapports d'annulation et de portée d'annulation ;
- l'historique des tâches de workflow et de continuation ;
- le heartbeat de la flotte (`POST /api/worker/heartbeat`) ;
- la création, le heartbeat et la fermeture des sessions de worker.

Chaque worker doit l'envoyer. Un jeton absent ou périmé est refusé avec `409 lease_credential_mismatch` (sessions de worker : `409 stale_worker_registration`), et rien ne change. Un worker qui détient un jeton se désinscrit via `POST /api/worker/registrations/{worker_id}/deregister`. Un nouvel enregistrement fait tourner le jeton. Un `worker_id` appartient à un seul processus en cours d'exécution : ne le partagez jamais entre deux processus actifs.

Quand un worker s'enregistre de nouveau :

- Ses tâches de workflow retournent aussitôt dans la file.
- Une activité en cours garde son bail. Jusqu'à la fin du bail, le worker peut envoyer le résultat de l'activité et renouveler le bail avec le jeton qui a servi à la prendre ou avec le nouveau. Si le bail se termine sans résultat, la [politique de nouvelle tentative](../defining-workflows/activities.md#options) décide.

Les SDK envoient le jeton d'eux-mêmes.

### Heartbeats du worker {#worker-heartbeats}

Un worker garde son enregistrement actif avec `POST /api/worker/heartbeat` :

```json
{
  "worker_id": "py-worker-1",
  "registration_token": "<registration-token>",
  "process_metrics": {
    "process_id": 4711,
    "host": "orders-7f9c",
    "process_started_at": "2026-12-22T08:00:00Z"
  }
}
```

`process_metrics` est facultatif, et l'enregistrement l'accepte aussi. Une valeur non valide est refusée avec `422 invalid_worker_definition`.

| Membre | Type | Signification |
| --- | --- | --- |
| `process_id` | entier ≥ 0 | Identifie le processus, avec les deux suivants. |
| `host` | chaîne de 255 caractères au plus | Le nom de l'hôte ou du pod. |
| `process_started_at` | chaîne de 64 caractères au plus | Le moment où le processus a démarré. |
| `cpu_percent`, `memory_bytes`, `process_uptime_seconds` | nombre ≥ 0 | Affichés aux opérateurs. |

`GET /api/workers/{workerId}` montre ce que le worker a signalé en dernier. La réponse à un heartbeat contient notamment :

```json
{
  "worker_id": "py-worker-1",
  "acknowledged": true,
  "heartbeat_interval_seconds": 10,
  "stale_after_seconds": 30
}
```

- `heartbeat_interval_seconds` : la fréquence d'envoi des heartbeats. La réponse à l'enregistrement le contient aussi.
- `stale_after_seconds` : la durée pendant laquelle un worker peut rester silencieux avant que son enregistrement soit périmé. [`DW_WORKER_STALE_AFTER_SECONDS`](./server-config-reference.md) la fixe.

**Après un silence.** Une interrogation qui porte le `registration_token` actuel compte comme un heartbeat. Après une panne, un worker peut donc continuer à interroger sans s'enregistrer de nouveau. Une interrogation sans le jeton renvoie `task: null` avec `poll_status: "stale_worker_registration"` jusqu'à ce que le worker envoie un heartbeat ou s'enregistre de nouveau.

**Pendant qu'une interrogation est ouverte :**

| Événement | Interrogation avec `registration_token` | Interrogation sans jeton |
| --- | --- | --- |
| Le worker envoie un heartbeat. | Reste ouverte | Reste ouverte |
| Un heartbeat du même `worker_id` désigne un autre processus dans `process_metrics`. | Reste ouverte | Se termine par `stale_worker_registration` |
| Le même `worker_id` s'enregistre de nouveau. | Se termine par `stale_worker_registration` | Se termine par `stale_worker_registration` |

Envoyez le jeton avec chaque interrogation. Quand une interrogation qui le porte se termine par `stale_worker_registration`, cet enregistrement est terminé et le worker doit s'enregistrer de nouveau. Un heartbeat refusé avec `409 worker_registration_superseded` signifie la même chose, mais le worker a alors besoin d'un nouveau `worker_id`.

**Après un 401 ou un 403,** le Server n'accepte pas le jeton d'API du worker. Si cela arrive à
sa première requête, le worker s'arrête avec une erreur. Plus tard, il journalise l'erreur et
réessaie, à des intervalles croissants. Il s'arrête quand un type de requête, comme les
interrogations ou les heartbeats, est refusé depuis 5 minutes. Tous les SDK font ainsi, et les
5 minutes sont réglables.

### Types de commandes {#command-types}

Pour terminer une tâche de workflow, le worker externe soumet une liste de
commandes typées. Au plus une commande terminale est autorisée par
finalisation, et le Server l'applique après les autres. La
[référence des commandes de tâche de workflow](./workflow-task-commands.md)
décrit les champs de chaque commande, ses refus et l'historique qu'elle
enregistre.

| Type | Terminale | Champs obligatoires | Description |
|------|----------|-----------------|-------------|
| `schedule_activity` | non | `activity_type`, `arguments` | Planifier une tâche d'activité |
| `start_timer` | non | `delay_seconds` | Planifier un temporisateur durable |
| `start_child_workflow` | non | `workflow_type`, `arguments` | Démarrer une exécution de workflow enfant |
| `open_signal_wait` | non | `signal_name` | Attendre un signal nommé, comme membre d'une sélection |
| `open_condition_wait` | non | aucun | Attendre une condition, éventuellement avec un délai d'expiration |
| `resolve_condition_wait` | non | `sequence` | Terminer une attente de condition dont la condition est vraie |
| `cancel_selection_operation` | non | tous les champs | Annuler le membre perdant d'une sélection |
| `complete_update` | non | `update_id`, `result` | Répondre à une mise à jour appliquée avec son résultat |
| `fail_update` | non | `update_id`, `message` | Répondre à une mise à jour appliquée avec un échec |
| `record_side_effect` | non | `result` | Enregistrer un résultat déterministe d'effet de bord |
| `record_version_marker` | non | `change_id`, `version`, `min_supported`, `max_supported` | Enregistrer une décision de versionnement |
| `record_local_activity` | non | `activity_type`, `outcome`, `attempts` | Signaler une activité locale et ses tentatives |
| `upsert_search_attributes` | non | `attributes` | Insérer ou mettre à jour des métadonnées indexées de l'exécution |
| `upsert_memo` | non | `entries` | Insérer ou mettre à jour des entrées de mémo non indexées |
| `signal_external_workflow` | non | `workflow_id`, `signal_name`, `arguments` | Envoyer un signal à un autre workflow |
| `request_scope_cancellation` | non | `scope_id` | Annuler une portée d'annulation |
| `start_service_operation` | non | `endpoint_name`, `service_name`, `operation_name`, `request_payload` | Appeler une opération de service |
| `complete_workflow` | oui | `result` | Terminer l'exécution |
| `fail_workflow` | oui | `message` | Faire échouer l'exécution |
| `continue_as_new` | oui | aucun | Fermer l'exécution et démarrer la suivante (`arguments`, `workflow_type` facultatifs) |

Le Server liste les commandes qu'il accepte dans
`server_capabilities.supported_workflow_task_commands`. Les groupes parallèles
et les sélections sont décrits par des champs des commandes membres ; voir
[Groupes parallèles](./workflow-task-commands.md#parallel-groups).

`schedule_activity` accepte les champs facultatifs `queue`, `retry_policy`,
`start_to_close_timeout`, `schedule_to_start_timeout`,
`schedule_to_close_timeout` et `heartbeat_timeout`. `retry_policy` utilise
`max_attempts`, `backoff_seconds` et `non_retryable_error_types`.

`max_attempts` compte le nombre total de tentatives, première comprise. S'il manque, il n'y a pas de limite. Sans `backoff_seconds`, les délais sont de 1, 2, 4, 8, 16, 32, 64, puis toujours 100 secondes. Une fois `backoff_seconds` épuisé, sa dernière valeur est répétée. Avec `max_attempts: 5` et `backoff_seconds: [1, 2]`, les quatre délais de nouvelle tentative sont `[1, 2, 2, 2]` secondes. Une liste vide, `backoff_seconds: []`, demande des nouvelles tentatives immédiates sans délai de backoff, sous réserve des limites de tentatives et de temps.

La politique est enregistrée à la planification de l’activité. Conservez ses délais enregistrés pour cette activité, y compris lors d’une relecture avec un SDK ultérieur. Ne les recalculez pas à partir de nouvelles valeurs par défaut.

`start_child_workflow` accepte les champs facultatifs `parent_close_policy`,
`retry_policy`, `execution_timeout_seconds` et `run_timeout_seconds`.
`parent_close_policy` vaut `abandon`, `request_cancellation` ou `terminate`. Voir la
[politique de clôture du parent](/docs/features/child-workflows/#parent-close-policy).
La politique de nouvelle tentative des enfants utilise le même objet
`max_attempts`, `backoff_seconds` et `non_retryable_error_types` que les
activités. L'attente s'applique après l'échec d'une exécution enfant. Les
commandes invalides de démarrage d'enfant sont des erreurs de protocole et ne
consomment pas de tentative enfant.

`complete_update` ferme la mise à jour appliquée nommée par `update_id` après
l'exécution de son gestionnaire par le worker. Son `result` utilise la même
enveloppe `{codec, blob}` que les résultats de workflow. `fail_update` ferme
la mise à jour en échec et accepte les champs facultatifs
`exception_class`, `exception_type` et `non_retryable`, en plus du `message`
obligatoire.

Un workflow voit chaque signal qu'il prend avant de se [fermer](../features/signals.md#what-the-server-records-and-refuses). Si un tel signal est arrivé après la remise de la tâche et que la finalisation porte une commande terminale, Native Server diffère la clôture. Le reçu de finalisation indique toujours `outcome: "completed"` et `recorded: true`, mais `run_status` reste ouvert (par exemple `"waiting"`) et `created_task_ids` nomme une nouvelle tâche de workflow dont l'historique applique le signal. La commande terminale n'est pas enregistrée dans l'historique. Le worker décide à nouveau sur cette tâche et renvoie la commande terminale si elle s'applique encore. Lisez `run_status`, et non `outcome`, pour savoir si l'exécution s'est fermée. `complete_workflow` et `continue_as_new` sont différés de cette façon ; `fail_workflow` ne l'est pas.

### Signaux et mises à jour dans une tâche de workflow {#signal-delivery-tasks}

Le Server enregistre un signal comme `SignalReceived` et une mise à jour comme
`UpdateAccepted` dès qu'il les accepte. Si l'exécution prend le message et n'a aucune
tâche de workflow ouverte, le Server en crée une. Si un worker détient la tâche de
l'exécution, le message attend la suivante.

En remettant une tâche de workflow, le Server applique d'abord chaque signal et chaque
mise à jour arrivés avant, quoi qui ait réveillé l'exécution. Dans leur ordre
d'arrivée, il enregistre :

- [`SignalApplied`](./history-events.md#signalapplied) pour un signal. Si une attente
  de signal ouverte prend le signal, il porte son `signal_wait_id` et sa `sequence`. Si
  l'attente fait partie d'une sélection, `SelectionResolved` suit.
- [`UpdateApplied`](./history-events.md#updateapplied) pour une mise à jour, avec ses
  arguments et `sequence`, l'étape du workflow avant laquelle se place la mise à jour.

Le worker les lit dans l'historique de la tâche. Aucun autre champ de la tâche ne nomme
un signal ou une mise à jour. La place de ces événements dit quand le workflow a vu le
message : avant la prochaine étape que l'historique enregistre. À la relecture, les
gestionnaires s'exécutent à cet endroit, dans le même ordre, avant que le workflow
continue.

**Les signaux qu'une exécution prend.** Une exécution prend un signal quand une attente
est ouverte pour lui, quand une condition quelconque est ouverte ou quand le workflow
déclare un gestionnaire pour lui. Les déclarations viennent de
`workflow_command_contracts` dans l'enregistrement du worker. Au démarrage, ce sont
`declared_signals` dans l'événement `WorkflowStarted` de l'exécution. À partir de la première
finalisation que le Server accepte, ce sont les déclarations du worker qui a terminé la
dernière tâche de workflow qui comptent. Un worker qui ne déclare rien pour le type de
workflow les laisse telles quelles.

Restent pour une tâche ultérieure :

- un signal que rien ne prend encore dans l'exécution ;
- une mise à jour pour laquelle le worker qui réclame n'a pas de gestionnaire, et ce qui
  est arrivé après elle ;
- ce qui est arrivé après un délai limite, tant qu'un message antérieur peut encore
  terminer cette attente à temps ;
- ce qui reste après 200 messages ; la tâche suivante le reçoit, dans le même ordre ;
- une mise à jour arrivée après que le workflow a reçu son annulation. Elle se ferme avec
  l'exécution.

**Répondez à chaque mise à jour.** Une mise à jour avec `UpdateApplied` et sans
`UpdateCompleted` est ouverte. Le worker exécute son gestionnaire et y répond avec
[`complete_update`](./workflow-task-commands.md#complete_update) ou
[`fail_update`](./workflow-task-commands.md#fail_update). Le workflow continue dans la
même finalisation. Si le worker meurt ou met la tâche en échec, le worker suivant trouve
les mêmes mises à jour appliquées et ouvertes.

Si une commande d'annulation ou de terminaison ferme l'exécution pendant le
bail d'une tâche de workflow, les appels `history`, `heartbeat`, `complete`
et `fail` conservent l'enveloppe du protocole mais rejettent avec
`reason: "run_closed"`. La réponse inclut aussi `can_continue: false`,
`cancel_requested: true` et un `stop_reason` concret comme `run_cancelled` ou
`run_terminated` pour distinguer l'observation d'annulation d'une erreur
générique de bail. Elle inclut `run_closed_reason` et `run_closed_at` issus de
l'enregistrement durable de l'exécution pour journaliser l'état exact de
fermeture ayant arrêté la tâche sous bail.

Les réponses d'interrogation de tâches de workflow incluent un contexte de
reprise stable copié de la charge utile durable de la tâche :

| Champ | Signification |
|------|---------|
| `workflow_wait_kind` | Attente dont l'issue a réveillé la tâche : `activity`, `child`, `condition` ou `timer`. `null` pour un démarrage, une relecture ordinaire, un signal et une mise à jour |
| `open_wait_id` | Identité stable d'attente comme `activity:{id}` ou `timer:{id}` |
| `resume_source_kind` / `resume_source_id` | Source durable ayant réveillé la tâche, comme `activity_execution`, `timer` ou `child_workflow_run` |
| `workflow_command_id` | Identifiant de commande du plan de contrôle ayant produit la tâche, si disponible |
| `activity_execution_id` / `activity_attempt_id` / `activity_type` | Identifiants d'activité lors d'une reprise après activité terminée ou échouée |
| `child_call_id` / `child_workflow_run_id` | Identifiants d'attente enfant lorsque la tâche résout un workflow enfant |
| `timer_id` / `condition_wait_id` | Identifiants de temporisateur pur et de condition avec temporisateur lors d'une reprise après temporisateur |
| `condition_key` / `condition_definition_fingerprint` | Libellé stable de condition et empreinte du prédicat lorsqu'une attente de condition avec temporisateur les a enregistrés |
| `workflow_sequence` / `workflow_event_type` | Séquence d'historique et type d'événement des tâches de résolution d'activité, d'enfant et de temporisateur fondées sur un événement |

Les champs non applicables valent `null`. Un worker peut s'en servir pour relier la tâche
à l'issue qui l'a réveillée. Ce que fait le workflow, c'est l'historique qui le décide.

`started_at` est l'heure de la réclamation. Après une
[attente de condition](./workflow-task-commands.md#resolve_condition_wait), c'est l'heure
du workflow.

### Chercher un signal avant d'ouvrir une attente {#signal-before-wait}

Le Server applique chaque signal une fois. Si le workflow déclare un gestionnaire pour lui
ou attend une condition, un signal peut être appliqué avant que le workflow atteigne son
attente de ce signal. Le Server ne relie pas un signal appliqué à une attente ouverte
ensuite. Elle resterait ouverte.

Avant d'envoyer `open_signal_wait`, un worker cherche donc dans tout l'historique un
`SignalApplied` de ce nom que le workflow n'a pas encore utilisé. Avant d'envoyer une
sélection, il cherche un signal qu'attend l'un de ses membres. S'il y en a un, le workflow
le reçoit et le worker n'envoie aucune attente. La relecture doit arriver à la même
décision à partir de l'historique.

Un signal qui n'a que `SignalReceived` est un autre cas. Le worker ouvre l'attente, et le
Server lui applique le signal en remettant la tâche suivante.

### Lire un flux de messages {#message-stream-signals}

Un message d'un [flux de messages](../features/message-streams.md) parvient au worker
comme un signal nommé `__durable_workflow_message_stream`. Le `schema` de son argument dit
ce que c'est :

| `schema` | Signification |
| --- | --- |
| `durable-workflow.v2.message-stream.message` | Un message, avec sa `position` dans le flux `stream_name`. Comme tout signal, le workflow le voit à partir de son `SignalApplied`. |
| `durable-workflow.v2.message-stream.cursor` | La position à laquelle une exécution commence après continue-as-new : `through_position` dans le flux `stream_name`. **Elle compte à partir de son `SignalReceived`.** Dans la première tâche de l'exécution, elle n'a pas encore de `SignalApplied`. |

Le workflow lit les messages dans l'ordre de `position`. L'achèvement indique dans
`message_stream_cursors` ce qui a été lu, et dans `message_stream_waits`, avec
`after_position`, que le workflow attend le message suivant.

Un worker qui attend le `SignalApplied` de la position de départ commence la nouvelle
exécution à 0. Le Server refuse son achèvement avec `422` : "The pending wait must start
after the durable stream cursor." L'exécution reste alors bloquée.

### Évaluer les conditions à chaque tâche {#condition-after-signal}

Un signal ou une mise à jour ne termine pas une attente de condition, car seul le worker
peut dire si la condition est vraie. À chaque tâche, une fois les gestionnaires exécutés,
le worker évalue chaque condition ouverte. Il envoie
[`resolve_condition_wait`](./workflow-task-commands.md#resolve_condition_wait) pour une
condition vraie et rien pour une fausse. Il ne rouvre jamais une attente.

## Tâches de requête de lecture {#query-tasks}

Si une requête du plan de contrôle vise un workflow dont le code appartient à
un runtime externe, le serveur autonome ne peut pas le relire dans son
processus PHP. Il crée alors une tâche de requête éphémère et attend qu'un
worker actif capable de requêtes sur la file du workflow l'exécute. Cela
inclut les workers distants du SDK PHP dont le code workflow est hors du
processus Server.

Ces tâches sont en lecture seule. Les workers relisent l'historique fourni,
invoquent le gestionnaire enregistré, puis terminent ou font échouer la tâche.
Elles n'écrivent aucun événement d'historique durable et ne sont pas réessayées
après expiration de la requête du plan de contrôle de l'appelant.

| Point de terminaison | Description |
|----------|-------------|
| `POST /api/worker/query-tasks/poll` | Interrogation longue d'une tâche de requête sur la file inscrite du worker |
| `POST /api/worker/query-tasks/{query_task_id}/complete` | Soumettre le résultat de requête |
| `POST /api/worker/query-tasks/{query_task_id}/fail` | Rejeter ou faire échouer la requête |

Requête d'interrogation :

```json
{
  "worker_id": "py-worker-1",
  "task_queue": "orders"
}
```

Réponse d'interrogation :

```json
{
  "poll_status": "leased",
  "task": {
    "query_task_id": "01J...",
    "query_task_attempt": 1,
    "workflow_id": "order-123",
    "run_id": "01J...",
    "workflow_type": "order-processing",
    "query_name": "status",
    "payload_codec": "avro",
    "workflow_arguments": { "codec": "avro", "blob": "<base64-avro-bytes>" },
    "query_arguments": { "codec": "avro", "blob": "<base64-avro-bytes>" },
    "history_events": [],
    "task_queue": "orders",
    "lease_owner": "py-worker-1",
    "lease_expires_at": "2026-04-18T12:00:00.000000Z"
  },
  "protocol_version": "1.20",
  "server_capabilities": { "query_tasks": true }
}
```

`task` vaut `null` quand l'interrogation ne renvoie aucun bail. `poll_status`
distingue une attente vide ordinaire d'une limitation ou indisponibilité
temporaire de la file. Le worker doit répéter `lease_owner` et
`query_task_attempt` en finalisation ou échec ; les tentatives périmées et
mauvais détenteurs de bail sont rejetés.

Requête de finalisation :

```json
{
  "lease_owner": "py-worker-1",
  "query_task_attempt": 1,
  "result": { "status": "ready" },
  "result_envelope": { "codec": "avro", "blob": "<base64-avro-bytes>" }
}
```

Requête d'échec :

```json
{
  "lease_owner": "py-worker-1",
  "query_task_attempt": 1,
  "failure": {
    "reason": "rejected_unknown_query",
    "message": "unknown query 'status'",
    "type": "QueryFailed"
  }
}
```

Utilisez `reason: "rejected_unknown_query"` si le type de workflow n'a aucun
gestionnaire de requête correspondant ; l'appelant reçoit `404`. Quand le
contrat de l'exécution déclare des requêtes (`declared_queries` sur
`WorkflowStarted`), Native Server répond lui-même `404` avec
`reason: "rejected_unknown_query"` à un nom de requête non déclaré, et ne crée
aucune tâche de requête. Les arguments qui ne correspondent pas au contrat de
requête déclaré sont refusés avec `422` et
`reason: "invalid_query_arguments"`. Quand l'exécution ne déclare aucune
requête, chaque requête est confiée à un worker, qui décide. Les autres
échecs de requête côté worker devraient utiliser `reason: "query_rejected"`
et renvoyer `409`. Sans worker actif acceptant la requête, le plan de contrôle
renvoie `query_worker_unavailable` ; sans résultat avant le délai configuré,
il renvoie `query_worker_timeout`.

## Passerelle de tâches d'activité {#activity-task-bridge}

Le contrat `ActivityTaskBridge` définit l'interaction d'un worker externe avec
les tâches d'activité :

| Opération | Description |
|------|-------------|
| `poll` | Trouver les tâches d'activité prêtes correspondant aux critères de file et de compatibilité |
| `claim` / `claimStatus` | Prendre une tâche d'activité précise sous bail |
| `complete` | Enregistrer la finalisation de l'activité avec un résultat |
| `fail` | Enregistrer l'échec de l'activité avec des `failure.details` facultatifs étiquetés par codec |
| `status` | Vérifier la présence et l'état d'annulation sans renouveler le bail |
| `heartbeat` | Prolonger le bail et signaler une progression facultative |
| `renew-lease` | Prolonger le bail sans signaler de progression |

Les réponses de heartbeat d'activité incluent `can_continue` et
`cancel_requested`, permettant aux activités longues de réagir aux demandes
d'annulation. Si une commande d'annulation ou de terminaison d'exécution
arrête une activité sous bail, les réponses de heartbeat, de finalisation et
d'échec incluent aussi `run_closed_reason` et `run_closed_at`.

`POST /api/worker/activity-tasks/{task_id}/heartbeat` porte la barrière de tentative issue de la réponse de poll d'activité, `lease_owner` et `activity_attempt_id`, plus `registration_token` lorsque l'enregistrement en a renvoyé un. Placez les champs de l'[instantané de progression](../features/heartbeats.md#progress-snapshots) (`message`, `current`, `total`, `unit`, `details`) au niveau supérieur du corps :

```json
{
  "lease_owner": "worker-1",
  "activity_attempt_id": "01J...",
  "registration_token": "<registration-token>",
  "message": "chunk 2",
  "current": 2,
  "total": 5
}
```

Le Server refuse un champ `worker_id` ou un objet `progress` imbriqué avec `422` et `reason: "unsupported_request_field"`.

`POST /api/worker/activity-tasks/{task_id}/renew-lease` prend `lease_owner`,
`activity_attempt_id` et `registration_token`. Un bail se termine à
`lease_expires_at` : après cinq minutes par défaut, ou après 60 secondes au plus
si le worker a pris l'activité dans le nettoyage d'une exécution annulée. Renouvelez-le avant, tant que l'activité
s'exécute. Sinon, le Server relance l'activité.

`POST /api/worker/activity-tasks/{task_id}/fail` porte la même barrière et
place l'échec dans un objet `failure`. Native Server lit uniquement
`failure` ; les membres `message`, `exception_type` ou `non_retryable` de
niveau supérieur sont ignorés.

```json
{
  "lease_owner": "worker-1",
  "activity_attempt_id": "01J...",
  "registration_token": "<registration-token>",
  "failure": {
    "message": "card declined",
    "type": "CardDeclined",
    "non_retryable": true
  }
}
```

`failure.message` est obligatoire. Les membres facultatifs sont `type`,
`class`, `code` (entier), `stack_trace`, `non_retryable`, `retryable`, `kind`,
`timeout_type` (`schedule_to_start`, `start_to_close`, `schedule_to_close`,
`heartbeat` ou `deadline_exceeded`), `cancelled`, `malformed_output`,
`details` (une enveloppe `{codec, blob}`), `diagnostics` et
`runtime_diagnostics`. Un échec est réessayé selon la politique de nouvelle
tentative de l'activité, sauf si `non_retryable` vaut `true` ou si son `type`
ou sa `class` figure dans les `non_retryable_error_types` de la politique.

## Codecs des charges utiles {#payload-codecs}

Chaque chaîne d'octets de charge utile franchissant la frontière du protocole
worker est étiquetée avec un **`payload_codec`** nommant le format du blob
associé. La v2 utilise un codec indépendant du langage : **`avro`**. Tout SDK
(Go, PHP, Python, Rust, TypeScript) peut ainsi encoder et décoder sans partager
de runtime ni de clé applicative. Le serveur en cours annonce ses codecs pris
en charge dans `GET /api/cluster/info` sous **`capabilities.payload_codecs`**.

### Le codec `avro` {#the-avro-codec}

`avro` est le codec v2 de valeurs typées. Chaque charge utilise le schéma
récursif fixe `durable_workflow.protocol.Value` et une trame Avro single-object
standard. Ses branches nommées préservent booléens, entiers signés 64 bits,
doubles finis, octets, chaînes UTF-8, listes et tables à clés chaînes, sans
schémas propres au workflow ni registre. Voir le
[protocole Avro Value](/docs/polyglot/avro-value-protocol/).

Le Server peut aussi échanger les charges utiles avec un worker en Avro JSON,
c'est-à-dire la même Value écrite en JSON : `{"codec":"avro-json","value":…}`.
Chaque surface dépend d'un commutateur distinct, désactivé par défaut, et un
worker strict ne reçoit jamais de binaire : il n'a donc besoin d'aucune
bibliothèque Avro. Voir [Écrire un worker sans
SDK](/docs/polyglot/worker-without-sdk/).

### Format de transport : enveloppe de charge utile {#wire-format-payload-envelope}

Pour les champs portant des octets (`arguments`, `result`, `payload`, etc.),
le protocole worker expose le codec avec la chaîne opaque. Les réponses
d'interrogation ressemblent à ceci :

```json
{
  "task_id": "...",
  "payload_codec": "avro",
  "arguments": {
    "codec": "avro",
    "blob": "<base64-avro-bytes>"
  },
  "history_events": [ ... ]
}
```

Le worker lit `payload_codec` et confirme sa valeur `avro` avant décodage.
Un codec inconnu est une erreur : le worker ne devrait pas tenter de deviner
ni de détecter son format.

Les finalisations d'activité envoient `result` dans la même enveloppe
`{codec, blob}`. Les échecs peuvent envoyer des diagnostics structurés dans
`failure.details` ; s'il est présent, ce champ est lui aussi une enveloppe
`{codec, blob}`. Le serveur conserve le blob tel quel et enregistre
`details_payload_codec` avec la charge durable de l'échec pour que les workers
non PHP puissent échanger ces données sans sérialisation PHP.

L'interface d'échec stable entre langages est `activity_type`,
`failure_category`, `exception_type`, `message`, `code`, `non_retryable` et
`details` étiqueté par codec. Les champs du runtime tels que noms de classes
d'exception, chemins de fichiers sources, numéros de ligne et traces de pile
ne sont que des diagnostics. Les SDK ne devraient pas les exposer dans leur
`exception_payload` par défaut ; ils peuvent seulement les présenter si un
worker ou serveur enregistre explicitement une enveloppe `diagnostics` ou
`runtime_diagnostics`.

### Démarrer un workflow {#starting-a-workflow}

`POST /api/workflows` accepte deux formes de `input` :

1. **Tableau JSON simple** : le serveur adapte chaque valeur JSON au schéma
   Avro Value fixe. JSON ne peut exprimer la branche d'octets ; les clients
   ayant besoin d'octets envoient une enveloppe Avro explicite.

   ```json
   { "workflow_type": "MyWorkflow", "input": ["hello", 42] }
   ```

2. **Enveloppe explicite** : pour les clients disposant déjà d'octets préencodés :

   ```json
   {
     "workflow_type": "MyWorkflow",
     "input": { "codec": "avro", "blob": "<base64-avro-bytes>" }
   }
   ```

Le serveur stocke le blob tel quel et étiquette l'exécution avec le codec `avro`.

Le codec est stocké sur `WorkflowRun` et **se propage pendant toute la vie de
l'exécution** : arguments et résultats d'activités, arguments de signaux/mises
à jour et entrées de workflows enfants sont tous encodés en Avro.

## Résoudre les passerelles {#resolving-the-bridges}

Les deux passerelles sont inscrites dans le conteneur Laravel et se résolvent directement :

```php
use Workflow\V2\Contracts\WorkflowTaskBridge;
use Workflow\V2\Contracts\ActivityTaskBridge;

$workflowBridge = app(WorkflowTaskBridge::class);
$activityBridge = app(ActivityTaskBridge::class);
```

## Guides associés {#related-guides}

- [Server](./server.md) documente les points de terminaison du plan de
  contrôle et la forme de déploiement hébergeant ce protocole.
- [Écrire un worker sans SDK](./worker-without-sdk.md) montre comment `dw` écrit
  un petit worker que vous pouvez prendre comme modèle pour votre langage.
