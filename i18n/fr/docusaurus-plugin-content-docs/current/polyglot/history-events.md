---
sidebar_position: 7
title: Événements d'historique
description: Chaque type d'événement d'historique qu'enregistre Native Server, le moment où il est écrit, les membres de sa charge utile et s'il donne une tâche de workflow à l'exécution.
tags:
  - worker-protocol
  - external-workers
  - polyglot
keywords:
  - événements d'historique de workflow
  - charge utile d'un événement d'historique
  - horodatage recorded_at
  - historique de relecture du worker
---

# Événements d'historique {#history-events}

L'historique d'une exécution est une liste ordonnée d'événements. Les workers
le relisent à chaque tâche de workflow, et le plan de contrôle le fournit aux
opérateurs et aux outils. Cette page liste chaque type d'événement
qu'enregistre Native Server, le moment où il est écrit, les membres de sa
charge utile et s'il donne une tâche de workflow à l'exécution. La
[référence des commandes de tâche de workflow](./workflow-task-commands.md)
indique quelle commande enregistre quels événements.

Les membres des charges utiles sont listés tels que Native les écrit. Un
membre indiqué comme facultatif est omis quand il n'a pas de valeur. De
nouveaux membres peuvent être ajoutés à n'importe quelle charge utile : un
outil de relecture doit donc ignorer les membres qu'il ne connaît pas.

## Types d'événement qu'un worker ne connaît pas {#unknown-event-types}

Un Server plus récent peut enregistrer un type d'événement qu'un worker ne
connaît pas encore. Le worker ignore cet événement et écrit une ligne de log
par type.

Il y a une exception. Si la charge utile contient l'un de ces membres,
l'événement appartient à une étape, à une portée ou à une attente du workflow :
`sequence`, `workflow_sequence`, `operation_sequence`, `turn_sequence`,
`activity_execution_id`, `child_call_id`, `condition_wait_id`, `scope_id`,
`selection_group_id`, `service_call_id`, `signal_wait_id` ou `timer_id`.
L'ignorer pourrait changer ce que fait le workflow : le worker fait donc
échouer la tâche de workflow. Le Server la propose alors de nouveau, et un
worker qui connaît le type peut la prendre.

## Enveloppes d'événement {#event-envelopes}

Le même événement stocké parvient à un lecteur dans l'une de deux enveloppes.

**Historique du worker.** Les interrogations de tâches de workflow portent
`history_events`, et `POST /api/worker/workflow-tasks/{task_id}/history`
fournit les pages suivantes. Chaque événement se présente ainsi :

| Membre | Type | Signification |
| --- | --- | --- |
| `id` | chaîne | L'identifiant de l'événement. |
| `sequence` | entier | La position de l'événement dans l'historique de l'exécution, à partir de 1. |
| `event_type` | chaîne | L'un des types de cette page. |
| `payload` | objet | Les membres de l'événement. |
| `recorded_at` | chaîne ou null | Heure RFC 3339 avec microsecondes, comme `2026-12-20T10:15:30.123456Z`. Null pour un événement importé sans heure. |
| `workflow_task_id` | chaîne ou null | La tâche sous laquelle l'événement a été enregistré. |
| `workflow_command_id` | chaîne ou null | La commande (démarrage, signal, mise à jour, annulation, etc.) à laquelle appartient l'événement. |
| `namespace` | chaîne | L'espace de noms de l'exécution. |

Dans l'historique du worker, les valeurs de charge utile (`arguments`,
`result`, `output`, `value`, `command.payload`, `activity.arguments`,
`activity.result` et `exception.details`) sont toujours des
[enveloppes de charge utile](./avro-value-protocol.md),
`{"codec": "avro", "blob": ...}`, ou des
[références de charge utile externe](./server-api-reference.md#external-payload-reference-envelope).

**Historique du plan de contrôle.**
`GET /api/workflows/{workflow_id}/runs/{run_id}/history` répond
`{workflow_id, run_id, events, next_page_token}`, et chaque événement se
présente ainsi :

| Membre | Type | Signification |
| --- | --- | --- |
| `sequence` | entier | La position de l'événement. |
| `event_type` | chaîne | Le type d'événement. |
| `timestamp` | chaîne ou null | La même heure que celle que l'historique du worker appelle `recorded_at`. |
| `principal` | objet ou null | `{type, id, label}` de l'appelant dont l'événement enregistre la commande. |
| `payload` | objet | Les membres de l'événement. |

L'historique du plan de contrôle n'a ni `id`, ni `workflow_task_id`, ni
`workflow_command_id`, ni `namespace`. Pour obtenir la
page suivante, renvoyez le `next_page_token` de la réponse dans le paramètre de
requête du même nom.

**Historique des planifications.** Les événements du cycle de vie des
planifications ne figurent dans l'historique d'aucune exécution.
`GET /api/schedules/{schedule_id}/history` les fournit sous la forme
`{schedule_id, namespace, events, next_cursor, has_more}`, chaque événement
avec `id, sequence, event_type, payload, workflow_instance_id, workflow_run_id,
recorded_at`. `ScheduleTriggered` est écrit aux deux endroits : dans
l'historique de la planification et dans celui de l'exécution qu'elle a
démarrée.

### Instantanés {#snapshots}

Certaines charges utiles portent aussi des instantanés, que les lecteurs
utilisent pour l'affichage. La relecture n'en a pas besoin.

- `task` : la tâche de workflow, d'activité ou de temporisateur sous laquelle
  l'événement a été enregistré, avec `id`, `type`, `status`, `attempt_count`,
  `repair_count`, `queue`, `connection` et, quand ils sont définis, les heures
  de bail et de distribution.
- `command` : la commande du plan de contrôle que l'événement enregistre, avec
  `id`, `sequence`, `type`, `status`, `outcome`, l'enveloppe `payload` quand
  la commande portait une entrée, et les membres `principal_*`, `request_*`
  et `correlation_id` de l'appelant.

### Le membre tardif `workflow_sequence` {#late-workflow-sequence}

Dans l'historique du worker, un événement `SignalReceived` dont le signal a
été appliqué porte un membre de charge utile supplémentaire,
`workflow_sequence` : la séquence de l'événement `SignalApplied`
qui l'a appliqué. Le membre apparaît dès que
l'historique lu par un worker contient cette application, et ne change plus
ensuite. L'événement stocké lui-même ne change jamais : l'historique du plan
de contrôle et l'export d'historique le montrent donc sans ce membre. Un
worker qui compare un `SignalReceived` en cache avec une page récente traite
les deux formes comme un seul événement. Consultez
[Historique paginé](./worker-protocol.md#paginated-history).

### Tâches de workflow {#wakes}

« Donne une tâche de workflow à l'exécution » signifie ci-dessous que le
Server crée une tâche de workflow pour l'exécution, ou rejoint une tâche prête
existante. Les événements écrits pendant la finalisation d'une tâche de
workflow font partie de ce tour et ne donnent pas de tâche propre.

Dans un [groupe parallèle](./workflow-task-commands.md#parallel-groups)
`all`, l'événement de fermeture d'un membre ne donne une tâche que lorsque le
groupe est tranché. L'événement d'un membre porte les champs de groupe
`parallel_group_id`, `parallel_group_kind`, `parallel_group_mode`,
`parallel_group_base_sequence`, `parallel_group_size`,
`parallel_group_index`, `parallel_group_path` et, quand ils sont définis,
`parallel_group_policy` et les champs `selection_member_*`. Ils sont appelés
les champs de groupe ci-dessous.

## Démarrage et fermeture {#start-and-close}

### `StartAccepted` {#startaccepted}

Écrit quand une demande de démarrage est acceptée : une nouvelle exécution
démarre, un démarrage `use_existing` renvoie l'exécution active, ou une
exécution fait l'objet d'un redrive.

Charge utile : `workflow_instance_id`, `workflow_run_id`, `workflow_type`,
`workflow_class`, `workflow_command_id`, `memo`, `business_key`,
`visibility_labels`, `search_attributes` et `outcome` (`started_new`,
`returned_existing_active` ou `redriven`). Une exécution renvoyée a aussi
`rejection_reason: null`. Ne donne pas de tâche de workflow propre.

### `StartRejected` {#startrejected}

Écrit sur l'exécution existante quand un démarrage avec le même identifiant
de workflow est refusé comme doublon.

Charge utile : les membres de `StartAccepted` avec
`outcome: "rejected_duplicate"` et
`rejection_reason: "instance_already_started"`.

Ne donne pas de tâche de workflow.

`StartRejected` et un second `StartAccepted` ne sont pas des étapes, et la
relecture ignore les deux. Ils peuvent apparaître n'importe où dans
l'historique d'une exécution ouverte, y compris entre les événements d'une même
étape. Un démarrage refusé après la fermeture de l'exécution ajoute un
`StartRejected` après l'événement de fermeture.

### `WorkflowStarted` {#workflowstarted}

Écrit comme premier événement d'une exécution, avec sa première tâche de
workflow.

Charge utile : `workflow_instance_id`, `workflow_run_id`, `workflow_type`,
`workflow_class`, `workflow_command_id` et, quand ils sont définis, `memo`,
`business_key`, `search_attributes`, `visibility_labels`, `compatibility`,
`execution_timeout_seconds`, `run_timeout_seconds`, `execution_deadline_at`,
`run_deadline_at`, `workflow_timeout_limits`, `timeout_cleanup`
(`{allowance_seconds, work_deadlines}`) et
`workflow_definition_fingerprint`.

Quand les workers de l'exécution ont enregistré un contrat de commandes, le
contrat de l'exécution est enregistré ici : `declared_signals`,
`declared_signal_contracts`, `declared_queries`, `declared_query_contracts`,
`declared_updates`, `declared_update_contracts`,
`declared_update_validators`, `declared_entry_method`,
`declared_entry_mode` et `declared_entry_declaring_class`. Consultez
[Signaux et mises à jour dans une tâche de workflow](./worker-protocol.md#signal-delivery-tasks).

Une exécution enfant ajoute `parent_workflow_instance_id`,
`parent_workflow_run_id`, `parent_sequence`, `workflow_link_id`,
`child_call_id`, `retry_policy` et `timeout_policy` ; un enfant réessayé
ajoute `retry_attempt` et `retry_of_child_workflow_run_id`. Une exécution
continuée ajoute `continued_from_run_id`, `workflow_link_id` et un
`build_transition` facultatif. Une exécution issue d'un redrive ajoute
`continued_from_run_id`, `resume_step_sequence`, `recovery_kind: "redrive"`
et `replayed_started_at`.

### `WorkflowCompleted` {#workflowcompleted}

Écrit par [`complete_workflow`](./workflow-task-commands.md#complete_workflow).
Ferme l'exécution.

Charge utile : `output` (enveloppe), `payload_codec: "avro"`, et `command`
avec `type: "complete_workflow"`, `source: "worker_protocol"` et le principal
du worker.

Si l'annulation de l'exécution [est arrivée trop tard](../features/cancel-and-terminate.md#status-and-history),
`cancellation_too_late` contient son `request_id`, son `requested_at` et sa `reason`.

### `WorkflowFailed` {#workflowfailed}

Écrit par [`fail_workflow`](./workflow-task-commands.md#fail_workflow).
Ferme l'exécution.

Charge utile : `failure_id`, `source_kind: "workflow_run"`, `source_id`,
`failure_category`, `non_retryable`, `exception_type`, `exception_class`,
`message`, `exception`, et l'attribution au worker `command` avec
`type: "fail_workflow"`. Facultatif : `failed_step_sequence` avec
`failed_step_kind: "activity"`.

Si l'annulation de l'exécution [est arrivée trop tard](../features/cancel-and-terminate.md#status-and-history),
`cancellation_too_late` contient son `request_id`, son `requested_at` et sa `reason`.

### `WorkflowContinuedAsNew` {#workflowcontinuedasnew}

Écrit par [`continue_as_new`](./workflow-task-commands.md#continue_as_new).
Ferme l'exécution ; l'exécution suivante démarre avec son propre
`WorkflowStarted`.

Charge utile : `sequence`, `continued_to_run_id`, `continued_to_run_number`,
`workflow_link_id`, `closed_reason: "continued"` et un `build_transition`
facultatif.

### `WorkflowTimedOut` {#workflowtimedout}

Écrit quand l'échéance d'exécution complète ou d'exécution unique est
dépassée : lors du prochain appel worker de l'exécution après l'échéance, par
le balayage en arrière-plan pour les exécutions avec
[nettoyage après expiration](../features/cancel-and-terminate.md), ou à la fin du nettoyage
après expiration. Ferme l'exécution.

Charge utile : `failure_id`, `timeout_kind` (`execution_timeout` ou
`run_timeout`), `failure_category: "timeout"`, `message`, `exception_type: "workflow_timed_out"`,
`execution_deadline_at`, `run_deadline_at` et, en option, `timeout_cleanup`
et `cancellation_cleanup`.

### `WorkflowTimeoutCleanupStarted` {#workflowtimeoutcleanupstarted}

Écrit quand une exécution disposant d'un délai de nettoyage après expiration
atteint son échéance de travail. L'exécution reçoit une demande d'annulation
et un temps de nettoyage au lieu de se fermer immédiatement.

Charge utile : `workflow_command_id`, `timeout_kind`, `work_deadline_at`,
`cleanup_deadline_at`, `hard_deadline_at` et `detected_at`.

### `CancelRequested` {#cancelrequested}

Écrit quand une exécution annulée n'a rien à nettoyer : aucun worker ne l'a encore
prise, ou c'est une activité démarrée seule. `WorkflowCancelled` suit immédiatement.

Charge utile : `workflow_command_id`, `workflow_instance_id`,
`workflow_run_id`, `command_type: "cancel"` et une `reason` facultative.

### `WorkflowCancelled` {#workflowcancelled}

Écrit quand l'exécution se ferme comme annulée : juste après
`CancelRequested`, ou à la fin du nettoyage. Ferme
l'exécution.

Charge utile : `workflow_instance_id`, `workflow_run_id`, `failure_id`,
`failure_category`, `closed_reason`, `exception_type: "workflow_cancelled"`,
`message` et une `reason` facultative. `closed_reason` vaut `cancelled`,
`cleanup_timed_out` si la limite de temps était écoulée, ou `cleanup_failed` si le
nettoyage s’est terminé par une erreur. Une fermeture après un nettoyage ajoute
`cancellation_cleanup` avec `request_id`, `outcome` (`completed`,
`deadline_expired`, `failed`, `not_delivered` ou `unavailable`),
`cleanup_deadline_at`, `delivery_history_event_id`, `delivery_sequence` et
`finished_at`. Avec le résultat `failed`, il porte aussi `failure`, avec le
`type` et le `message` de l’erreur et, si une activité l’a causée,
`activity_execution_id`, `activity_type` et `sequence`.

### `TerminateRequested` {#terminaterequested}

Écrit par `POST /api/workflows/{workflow_id}/terminate`, ou par la politique
de fermeture `terminate` d'un parent. `WorkflowTerminated` suit
immédiatement.

Charge utile : `workflow_command_id`, `workflow_instance_id`,
`workflow_run_id`, `command_type: "terminate"` et une `reason` facultative.

### `WorkflowTerminated` {#workflowterminated}

Écrit juste après `TerminateRequested`. Ferme l'exécution sans nettoyage.

Charge utile : `workflow_instance_id`, `workflow_run_id`, `failure_id`,
`failure_category`, `closed_reason: "terminated"`, `exception_type: "workflow_terminated"`,
`message` et une `reason` facultative.

### `ArchiveRequested` {#archiverequested}

Écrit par `POST /api/workflows/{workflow_id}/runs/{run_id}/archive` sur une
exécution fermée.

Charge utile : `workflow_command_id`, `workflow_instance_id`,
`workflow_run_id`, `command_type: "archive"`, `outcome` (`archived` ou
`archive_not_needed`) et une `reason` facultative.

### `WorkflowArchived` {#workflowarchived}

Écrit après `ArchiveRequested` quand l'exécution n'était pas déjà archivée.

Charge utile : `workflow_instance_id`, `workflow_run_id`,
`archive_command_id` et une `reason` facultative.

### `RepairRequested` {#repairrequested}

Écrit par une demande de réparation, ou quand un worker s'arrête et que sa
tâche sous bail est réparée.

Charge utile : `workflow_command_id`, `workflow_instance_id`,
`workflow_run_id`, `command_type: "repair"`, `outcome` (`repair_dispatched`
ou `repair_not_needed`), `liveness_state`, `wait_kind`, `task_id` et
`task_type`.

## Annulation coopérative {#cooperative-cancellation}

Consultez [Annulation coopérative](../features/cancel-and-terminate.md).

### `CooperativeCancellationRequested` {#cooperativecancellationrequested}

Écrit par `POST /api/workflows/{workflow_id}/cancel`, quand l'annulation ou la
fermeture d'un parent atteint un enfant, par une planification avec `cancel_other`,
ou quand le nettoyage après
expiration commence. Donne une tâche de workflow à l'exécution.

Charge utile : `workflow_command_id`, `workflow_instance_id`,
`workflow_run_id`, `command_type: "request_cancellation"`,
`cleanup_deadline_at`, une `reason` facultative, et `cancellation` : le
contexte d'annulation avec `schema`, `request_id`, `root_request_id`,
`root_workflow_instance_id`, `root_workflow_run_id`, `parent_request_id`,
`reason`, `requester`, `source`, `requested_at`, `cleanup_deadline_at`,
`lineage` et, pour une expiration, `cause`.

### `CooperativeCancellationDelivered` {#cooperativecancellationdelivered}

Écrit par `POST /api/worker/workflow-tasks/{task_id}/deliver-cancellation`,
quand le worker livre l'annulation à une opération attendue, ou là où l'erreur d'une portée
annulée quitte la portée la plus externe (`call_kind: "cancellation_scope"`).

Charge utile : `workflow_command_id`, `workflow_run_id`, `sequence`,
`call_kind`, `cancellation` et, en option, `sequence_span`,
`operation_sequence` et `operation_sequence_span`.

### `ParentCloseCancellationRequested` {#parentclosecancellationrequested}

Écrit une seule fois sur un parent qui se ferme sans avoir sa propre demande
d'annulation, avant qu'il applique les politiques de fermeture
`request_cancellation`.

Charge utile : `parent_terminal_history_event_id`,
`parent_terminal_event_type` et `cancellation` avec
`source: "parent_close_policy"`.

### `ParentClosePolicyApplied` {#parentclosepolicyapplied}

Écrit sur un parent qui s'est fermé par finalisation, échec, annulation,
terminaison ou expiration, une fois pour chaque enfant ouvert dont la
politique de fermeture du parent a été appliquée. Continue-as-new n'applique
aucune politique.

Charge utile : `child_instance_id`, `child_run_id`, `policy` et `reason`.
Avec `request_cancellation`, également `request_id` et `cancellation`.

### `ParentClosePolicyFailed` {#parentclosepolicyfailed}

Écrit à la place de `ParentClosePolicyApplied` quand la politique n'a pas pu
être appliquée.

Charge utile : `child_instance_id`, `child_run_id`, `policy`, `reason` et
`error`. Avec `request_cancellation`, également `request_id`,
`request_diagnostics` et `cancellation: null`.

## Portées d'annulation {#cancellation-scopes}

Consultez [Routes des portées d'annulation](./workflow-task-commands.md#cancellation-scope-routes).
Le `schema` de chaque charge utile nomme sa version.

### `CancellationScopeOpened` {#cancellationscopeopened}

Écrit par la route `cancellation-scopes/open`. Une requête répétée
n'enregistre rien.

Charge utile : `schema: "durable-workflow.cancellation-scope/v1"`,
`workflow_run_id`, `sequence`, `scope_id`, `parent_scope_id` (`root` par
défaut) et `shield_parent`.

### `ScopeCancellationRequested` {#scopecancellationrequested}

Écrit par
[`request_scope_cancellation`](./workflow-task-commands.md#request_scope_cancellation)
comme étape de la commande.

Charge utile : `schema: "durable-workflow.scope-cancellation-request/v1"`,
`workflow_run_id`, `sequence`, `scope_id`, `request_outcome` (`accepted` ou
`existing`), `request_id`, `request_history_event_id`, `reason`,
`cleanup_timeout_seconds` et, si le gestionnaire d'une mise à jour l'a demandé,
`update_id`. Une demande `accepted` donne une tâche de workflow
à l'exécution quand celle-ci n'en a aucune d'ouverte.

### `CancellationScopeRequested` {#cancellationscoperequested}

Écrit pour chaque portée qu'atteint une annulation : la portée que nomme un
`request_scope_cancellation`, les portées non protégées à l'intérieur d'une
portée en cours de préparation, les portées à l'intérieur de la racine quand
l'exécution reçoit une demande d'annulation coopérative, et les portées
atteintes par le nettoyage après expiration.

Charge utile : `schema: "durable-workflow.cancellation-scope-request/v1"`,
`workflow_run_id`, `scope_id`, `parent_scope_id` (null pour une demande
directe), `request_id`, `cancellation` et, si le workflow a annulé cette portée ou
une portée qui la contient, `cleanup_timeout_seconds`. Donne à l'exécution une tâche de
workflow avec `resume_source_kind: "cancellation_scope_request"` quand elle
n'en a aucune prête ou sous bail.

### `CancellationScopeRequestConflicted` {#cancellationscoperequestconflicted}

Écrit quand une portée qui a déjà une demande d'annulation en hérite une
d'une autre demande racine. La première demande reste en vigueur.

Charge utile : `schema`, `workflow_run_id`, `scope_id`, `parent_scope_id`,
`reason: "cancellation_root_conflict"`, `accepted_cancellation` et
`incoming_cancellation`.

### `CancellationScopeDeliveryPrepared` {#cancellationscopedeliveryprepared}

Écrit par la route `cancellation-scopes/prepare`. Il fixe les membres que la
livraison annulera.

Charge utile : `schema: "durable-workflow.cancellation-scope-preparation/v5"`,
`workflow_run_id`, `scope_id`, `request_id`, `cancellation`, `sequence`,
`call_kind`, `sequence_span`, `operation_sequence`,
`operation_sequence_span`, `authority_deadline_at`, `cleanup_ends_at` si le
worker [l'a demandé](./workflow-task-commands.md#cancellation-scope-routes), et les listes de membres
`activity_members`, `timer_members`, `wait_members`, `child_members` et
`descendant_members`.

### `CancellationScopeDelivered` {#cancellationscopedelivered}

Écrit par la route `cancellation-scopes/deliver`, après les événements
d'annulation des membres.

Charge utile : les membres de la préparation sans les listes de membres, avec
`schema: "durable-workflow.cancellation-scope-delivery/v1"` et
`preparation_history_event_id`.

## Activités {#activities}

Les événements d'activité partagent une charge utile d'activité :
`activity_execution_id`, `activity_type`, `activity_class`, `sequence` et un
objet `activity` avec `id`, `idempotency_key`, `sequence`, `type`, `class`,
`activity_type`, `status`, `attempt_count`, `attempt_id`, `queue`,
`payload_codec`, `closed_at`, `exception`, `local_activity` et, quand ils
sont définis, `arguments`, `retry_policy`, `cancellation_policy`,
`cancellation_scope_id`, `worker_session`, `started_at`,
`last_heartbeat_at` et les échéances. Les champs de groupe sont ajoutés pour
un membre de groupe. Les événements issus de
[`record_local_activity`](./workflow-task-commands.md#record_local_activity)
portent aussi `execution_mode: "local"`, `local_activity: true` et
`workflow_task_id`.

### `ActivityScheduled` {#activityscheduled}

Écrit par
[`schedule_activity`](./workflow-task-commands.md#schedule_activity), par le
démarrage d'une activité autonome, et pour une activité locale. Crée une
tâche d'activité, pas une tâche de workflow.

Charge utile : la charge utile d'activité, et un
`grouped_workflow_turn_inputs_required: true` facultatif.

### `ActivityStarted` {#activitystarted}

Écrit quand une tentative commence : une interrogation d'activité la prend
sous bail, ou la route `admit` l'admet.

Charge utile : la charge utile d'activité avec `status: "running"`, plus
`activity_attempt_id` et `attempt_number`.

### `ActivityHeartbeatRecorded` {#activityheartbeatrecorded}

Écrit pour chaque heartbeat d'activité accepté. Un heartbeat refusé
n'enregistre rien.

Charge utile : la charge utile d'activité, `activity_attempt_id`,
`attempt_number`, `heartbeat_at`, `lease_expires_at`, `progress`
(`message`, `unit`, `current`, `total` et `details`, chacun facultatif) et
`activity_attempt` (`id`, `attempt_number`, `status`, `task_id`,
`lease_owner`, `last_heartbeat_at`, `lease_expires_at`, `started_at`).

### `ActivityRetryScheduled` {#activityretryscheduled}

Écrit quand une tentative échoue ou expire et que la politique de nouvelle
tentative en autorise une autre. Une nouvelle tentative d'une activité
ordinaire crée une nouvelle tâche d'activité, pas une tâche de workflow.

L'historique contient les dix premières tentatives d'une activité et la dernière. Le dernier
`ActivityStarted` indique les tentatives intermédiaires dans `attempts_not_recorded`
(`first`, `last`), et l'événement qui clôt l'activité porte la dernière erreur dans
`last_failure` (`attempt`, `kind`, `type`, `message`, `at`).

Charge utile : la charge utile d'activité, `activity_attempt_id`,
`retry_task_id`, `retry_of_task_id`, `retry_available_at`,
`retry_backoff_seconds`, `retry_after_attempt_id`, `retry_after_attempt`,
`max_attempts`, `retry_policy`, `exception_type`, `exception_class`,
`message`, `code`, `exception` et `activity_attempt`. Une expiration ajoute
`timeout_kind` ; un bail perdu ajoute `failure_reason`, `lease_expires_at`,
`lease_owner` et `retry_reason`.

### `ActivityCompleted` {#activitycompleted}

Écrit quand un worker d'activité signale un résultat, ou qu'une activité
locale se termine. Donne une tâche de workflow à l'exécution.

Charge utile : la charge utile d'activité avec `status: "completed"`,
`activity_attempt_id`, `attempt_number`, `result` (enveloppe) et
`payload_codec: "avro"`.

### `ActivityFailed` {#activityfailed}

Écrit quand une tentative échoue et qu'aucune nouvelle tentative ne suit :
un échec non réessayable, la dernière tentative, un résultat qui dépasse une
limite structurelle, ou un bail perdu. Donne une tâche de workflow à
l'exécution.

Charge utile : la charge utile d'activité, `activity_attempt_id`,
`attempt_number`, `failure_id`, `failure_category` (`activity`,
`structural_limit` ou `internal`), `non_retryable`, `exception_type`,
`exception_class`, `message`, `code` et `exception`, avec un
`exception.causes` facultatif.

Si le worker de l'activité a été perdu, `failure_reason` vaut `lease_expired` ou `worker_deregistered`, et `exception_type` vaut `activity_lease_expired`. Pour une activité locale, `exception_type` vaut `interrupted`.

### `ActivityTimedOut` {#activitytimedout}

Écrit quand un délai d'expiration d'activité se déclenche et qu'aucune
nouvelle tentative ne suit. Donne une tâche de workflow à l'exécution.

Charge utile : la charge utile d'activité, `activity_attempt_id`,
`attempt_number`, `failure_id`, `failure_category: "timeout"`,
`timeout_kind` (`schedule_to_start`, `start_to_close`, `schedule_to_close`
ou `heartbeat`), `message`, `exception_type: "activity_timed_out"`, `schedule_deadline_at`,
`close_deadline_at`, `schedule_to_close_deadline_at` et
`heartbeat_deadline_at`.

### `ActivityCancelled` {#activitycancelled}

Écrit quand une activité ouverte est annulée : l'exécution est annulée,
terminée, expire ou se ferme elle-même, une annulation coopérative lui est
livrée, un groupe `cancel_remaining` ou
[`cancel_selection_operation`](./workflow-task-commands.md#cancel_selection_operation)
l'annule, ou une livraison de portée d'annulation l'atteint. Ne donne pas de
tâche de workflow propre.

Charge utile : la charge utile d'activité avec `status: "cancelled"`,
`activity_attempt_id`, `attempt_number`, `cancelled_at`, `activity_attempt`
et, selon la cause, `workflow_command_id`, `cancellation_reason`
(`run_closed` pour une fermeture par l'exécution elle-même),
`cancellation_scope` ou `parallel_group_cancellation`.

### `ActivityCancellationAcknowledged` {#activitycancellationacknowledged}

Écrit quand un worker d'activité accuse réception d'une annulation avec
`POST /api/worker/activity-tasks/{task_id}/acknowledge-cancellation`, ou
signale un résultat après l'annulation de la tentative. Une livraison
d'annulation retenue qui l'attendait peut alors se poursuivre.

Charge utile : `sequence`, `activity_execution_id`, `activity_attempt_id`,
`lease_owner`, `cancellation_history_event_id`, `request_id`,
`root_request_id`, `cleanup_deadline_at`, `callback_state: "stopped"`,
`evidence_source`, `acknowledged_at`, `cleanup_ends_at` et
`received_after_deadline`, qui se mesure par rapport à `cleanup_ends_at`.

`evidence_source` indique pourquoi l'attente a pris fin :

- **L'activité s'est arrêtée :** `activity_worker`, `activity_result` ou `workflow_worker`.
- **Personne n'a confirmé l'arrêt,** l'activité peut donc être encore en cours : `lease_expired`,
  `heartbeat_timeout`, `start_to_close_timeout`, `schedule_to_close_timeout` ou `wait_limit`. Voir
  [Combien de temps le workflow attend](../features/cancel-and-terminate.md#wait-limit).

## Temporisateurs {#timers}

### `TimerScheduled` {#timerscheduled}

Écrit par [`start_timer`](./workflow-task-commands.md#start_timer), et pour
le délai d'expiration d'une attente de signal ou de condition. Crée un
temporisateur, pas une tâche de workflow.

Charge utile : `timer_id`, `sequence`, `delay_seconds`, `fire_at` et, quand
ils sont définis, `cancellation_scope_id`, `cancellation_cleanup` et les
champs de groupe. Un délai d'expiration d'attente ajoute `timer_kind`
(`signal_timeout` ou `condition_timeout`) et les membres d'identité de
l'attente.

### `TimerFired` {#timerfired}

Écrit quand un temporisateur arrive à échéance, ou immédiatement pour un
délai d'expiration d'attente de `0`. Donne une tâche de workflow à
l'exécution.

Charge utile : `timer_id`, `sequence`, `delay_seconds`, `fire_at`,
`fired_at` et, pour un délai d'expiration d'attente, `timer_kind`,
`signal_wait_id`, `signal_name` et les membres d'identité de l'attente, plus
les champs de groupe.

### `TimerCancelled` {#timercancelled}

Écrit quand un temporisateur ouvert est annulé : son attente a été satisfaite
ou a reçu son signal, un groupe `cancel_remaining` ou
`cancel_selection_operation` l'a annulé, l'exécution s'est fermée ou a été
annulée, terminée ou a expiré, ou une livraison de portée d'annulation l'a
atteint.

Charge utile : `timer_id`, `sequence`, `delay_seconds`, `fire_at`,
`cancelled_at` et, quand ils sont définis, `timer_kind`, les membres
d'identité de l'attente, les champs de groupe,
`parallel_group_cancellation` et `cancellation_scope`.

## Signaux {#signals}

### `SignalReceived` {#signalreceived}

Écrit quand l'exécution accepte un signal : depuis le plan de contrôle,
depuis
[`signal_external_workflow`](./workflow-task-commands.md#signal_external_workflow),
ou transmis à l'exécution suivante par continue-as-new. Un signal refusé à
l'admission n'enregistre rien. Le fait qu'une tâche de workflow suive ou non
est décrit dans
[Signaux et mises à jour dans une tâche de workflow](./worker-protocol.md#signal-delivery-tasks).

Charge utile : `workflow_command_id`, `signal_id`, `workflow_instance_id`,
`workflow_run_id`, `signal_name`, `signal_wait_id`, `arguments` (enveloppe)
et `payload_codec`. Dans l'historique du worker, également le membre tardif
[`workflow_sequence`](#late-workflow-sequence).

### `SignalApplied` {#signalapplied}

Écrit quand le Server remet une tâche de workflow, pour chaque signal arrivé avant et
que l'exécution prend. Consultez
[Signaux et mises à jour dans une tâche de workflow](./worker-protocol.md#signal-delivery-tasks).

Charge utile : `workflow_command_id`, `signal_id` et `signal_name`. Si une attente de
signal ouverte prend le signal, s'ajoutent `signal_wait_id`, `sequence` et les champs
de groupe. Les arguments se trouvent dans le `SignalReceived` de même `signal_id`.

### `SignalRejected` {#signalrejected}

Écrit pour un signal que le workflow ne reçoit pas. Il y a deux cas :

- **L'exécution s'est fermée avant d'appliquer le signal.** `rejection_reason`
  vaut `run_closed_before_signal_applied`, et `terminal_reason` vaut
  `completed`, `continued`, `failed`, `cancelled`, `terminated` ou `timed_out`.
- **Un worker a signalé que le signal ne convient pas au workflow.**
  `rejection_reason` vaut `invalid_signal_arguments`, et
  `withdrawn_history_sequences` liste les événements qui ne comptent plus. Un
  rejeu les ignore.

Un signal refusé à l'admission n'est pas enregistré ici.

Charge utile : `workflow_command_id`, `signal_id`, `signal_name`,
`signal_wait_id`, `command_sequence`, `rejection_reason`, et
`terminal_reason` ou `withdrawn_history_sequences`.

### `SignalWaitOpened` {#signalwaitopened}

Écrit par [`open_signal_wait`](./workflow-task-commands.md#open_signal_wait).

Charge utile : `signal_name`, `signal_wait_id`, `sequence` et, quand ils
sont définis, `timeout_seconds`, `cancellation_scope_id` et les champs de
groupe.

### `SignalWaitCancelled` {#signalwaitcancelled}

Écrit quand une livraison de portée d'annulation annule une attente de
signal ouverte.

Charge utile : `signal_name`, `signal_wait_id`, `sequence`,
`timeout_seconds`, un `timer_id` facultatif, `cancelled_at` et
`cancellation_scope`
(`schema: "durable-workflow.scoped-wait-cancellation/v1"`,
`workflow_run_id`, `scope_id`, `request_id`, `request_history_event_id`,
`preparation_history_event_id`, `cancellation`, `authority_deadline_at`).

### `ExternalSignalRequested` {#externalsignalrequested}

Écrit par
[`signal_external_workflow`](./workflow-task-commands.md#signal_external_workflow).

Charge utile : `sequence`, `target_workflow_instance_id`,
`target_workflow_run_id`, `signal_name`, `arguments` (enveloppe),
`payload_codec: "avro"` et `request_id`.

### `ExternalSignalDelivered` {#externalsignaldelivered}

Écrit dans la même finalisation quand la cible a accepté le signal. Donne une
tâche de workflow à l'émetteur.

Charge utile : `sequence`, `target_workflow_instance_id`,
`target_workflow_run_id`, `signal_name`, `request_id`,
`outcome: "delivered"`, `target_command_id`, `target_signal_id` et
`retained`.

### `ExternalSignalFailed` {#externalsignalfailed}

Écrit dans la même finalisation quand la cible n'a pas accepté le signal.
Donne une tâche de workflow à l'émetteur.

Charge utile : les membres d'identité de `ExternalSignalDelivered`,
`outcome` (`rejected`, `target_not_found` ou `target_closed`), `reason` (par
exemple `self_target`, `instance_not_found`, `run_not_found`,
`run_not_active` ou `runtime_reserved_signal`), `message` et
`target_command_id`.

### `MessageCursorAdvanced` {#messagecursoradvanced}

Écrit quand le Server remet une tâche de workflow qui applique des signaux ou des
mises à jour, quand une finalisation avance le curseur d'un flux de workflow et quand
une exécution qui se ferme termine une mise à jour en attente.

Charge utile : `stream_key` (`instance:{workflow_id}` pour les signaux et les mises à
jour, le nom du flux pour un flux de workflow), `previous_position` et
`new_position`.

## Mises à jour {#updates}

### `UpdateAccepted` {#updateaccepted}

Écrit quand l'exécution accepte une mise à jour, ou quand continue-as-new la reporte
dans l'exécution suivante. L'exécution reçoit une tâche de workflow si elle n'en a
aucune d'ouverte. La prochaine tâche que remet le Server applique la mise à jour.

Charge utile : `workflow_command_id`, `update_id`, `workflow_instance_id`,
`workflow_run_id`, `update_name`, `arguments` (enveloppe) et, en option,
`request_id`.

### `UpdateRejected` {#updaterejected}

Écrit quand une mise à jour est refusée : l'exécution est fermée, le nom de
la mise à jour n'est pas déclaré, ses arguments sont invalides, une limite
structurelle est atteinte, ou son validateur la rejette.

Charge utile : `workflow_command_id`, `update_id`, `workflow_instance_id`,
`workflow_run_id`, `update_name`, `arguments` et des `validation_errors`
facultatifs.

### `UpdateApplied` {#updateapplied}

Écrit quand le Server remet une tâche de workflow, pour chaque mise à jour arrivée
avant. Consultez
[Signaux et mises à jour dans une tâche de workflow](./worker-protocol.md#signal-delivery-tasks).

Charge utile : `workflow_command_id`, `update_id`, `workflow_instance_id`,
`workflow_run_id`, `update_name`, `arguments` (enveloppe) et `sequence`, l'étape du
workflow avant laquelle se place la mise à jour.

### `UpdateCompleted` {#updatecompleted}

Écrit par [`complete_update`](./workflow-task-commands.md#complete_update) avec
`result` (enveloppe), par [`fail_update`](./workflow-task-commands.md#fail_update)
avec l'échec, et quand une exécution se ferme avec une mise à jour encore en attente.

Charge utile : `workflow_command_id`, `update_id`, `workflow_instance_id`,
`workflow_run_id`, `update_name`, `sequence` et, selon le cas, `result` ou
`failure_id`, `failure_category`, `non_retryable`, `exception_type`,
`exception_class`, `message`, `code` et `exception`. Une mise à jour fermée avec son
exécution n'a pas de `sequence` et porte `failure_category: "application"`,
`non_retryable: true` et `terminal_reason`.

## Attentes et sélections {#waits-and-selections}

### `ConditionWaitOpened` {#conditionwaitopened}

Écrit par
[`open_condition_wait`](./workflow-task-commands.md#open_condition_wait).

Charge utile : `condition_wait_id`, `sequence` et, quand ils sont définis,
`condition_key`, `condition_definition_fingerprint`, `timeout_seconds`,
`cancellation_scope_id` et les champs de groupe.

### `ConditionWaitSatisfied` {#conditionwaitsatisfied}

Écrit par
[`resolve_condition_wait`](./workflow-task-commands.md#resolve_condition_wait). Le
temporisateur du délai limite de l'attente est annulé.

Charge utile : `condition_wait_id`, `sequence`, `history_sequence`, `resolved_at` et,
quand ils sont définis, `condition_key`, `condition_definition_fingerprint`,
`timer_id`, `timeout_seconds` et les champs de groupe.

- `history_sequence` est le dernier événement de l'historique dont disposait le worker
  au moment de décider.
- `resolved_at` est le `started_at` de sa tâche de workflow. Après l'attente, c'est
  l'heure du workflow.

Dans un historique de Server 3.76.0, cet événement peut aussi suivre un signal qui a
laissé la condition fausse. Il est alors suivi d'un `ConditionWaitOpened` avec le même
`condition_wait_occurrence_id`. Cette attente est restée ouverte.

### `ConditionWaitTimedOut` {#conditionwaittimedout}

Le Server n'écrit plus cet événement. Server 3.76.0 l'écrivait pour certaines attentes
dont le délai limite était passé. Un délai limite passé apparaît comme `TimerFired`
avec `timer_kind: "condition_timeout"`.

### `ConditionWaitCancelled` {#conditionwaitcancelled}

Écrit quand une livraison de portée d'annulation ou un groupe
`cancel_remaining` annule une attente de condition ouverte.

Charge utile : les membres d'identité de l'attente, `sequence`,
`timeout_seconds`, un `timer_id` facultatif, les champs de groupe, et
`cancelled_at` avec `cancellation_scope` pour une portée, ou
`parallel_group_cancellation`
(`schema: "durable-workflow.parallel-group-cancellation/v1"`,
`policy: "cancel_remaining"`, `failure_event_sequence`,
`failed_member_index`) pour un groupe.

### `SelectionResolved` {#selectionresolved}

Écrit quand le premier membre d'une
[sélection](./workflow-task-commands.md#selections) se ferme. Donne une tâche de
workflow à l'exécution. Si une condition gagne, ou un signal que le Server applique en
remettant une tâche, le workflow continue dans cette tâche.

Charge utile : `selection_group_id`, `selection_group_base_sequence`,
`selection_group_size`, `member_key`, `member_index`,
`member_base_sequence`, `member_size`, `operation_kind`,
`operation_identity`, `outcome` (`completed` ou `failed`),
`resolution_event_id` et `resolution_event_type`.

### `SelectionCandidateReady` {#selectioncandidateready}

Le Server n'écrit plus cet événement. Server 3.76.0 l'écrivait quand un enfant ou un
temporisateur se fermait alors que l'autre membre de la sélection, une attente de
condition, était encore ouvert.

### `SelectionOperationCancelled` {#selectionoperationcancelled}

Écrit par
[`cancel_selection_operation`](./workflow-task-commands.md#cancel_selection_operation),
après le `ActivityCancelled` ou le `TimerCancelled` du perdant.

Charge utile : `selection_group_id`, `member_key`, `member_index`,
`member_base_sequence`, `member_size: 1`, `operation_kind`,
`operation_identity` et `cancelled_at`.

## Workflows enfants {#child-workflows}

Les événements d'enfant dans le parent partagent `sequence`,
`workflow_link_id`, `child_call_id`, `child_workflow_instance_id`,
`child_workflow_run_id`, `child_workflow_class`, `child_workflow_type` et les
champs de groupe.

### `ChildWorkflowScheduled` {#childworkflowscheduled}

Écrit par
[`start_child_workflow`](./workflow-task-commands.md#start_child_workflow).

Charge utile : les membres d'enfant partagés, `parent_close_policy`,
`cancellation_policy`, `retry_policy`, `timeout_policy` et, quand ils sont
définis, `cancellation_scope_id` et `requested_child_id`.

### `ChildRunStarted` {#childrunstarted}

Écrit quand une exécution enfant démarre : avec `ChildWorkflowScheduled`,
quand un enfant échoué est réessayé, et quand un enfant continue dans une
nouvelle exécution. Un enfant démarré avec `await: "started"` donne une tâche
de workflow au parent.

Charge utile : les membres d'enfant partagés, `child_run_number`,
`parent_close_policy` et, quand ils sont définis, `timeout_policy`,
`execution_timeout_seconds`, `run_timeout_seconds`, `execution_deadline_at`,
`run_deadline_at`, `retry_backoff_seconds`, `retry_attempt` et
`retry_of_child_workflow_run_id`.

### `ChildWorkflowAwaited` {#childworkflowawaited}

Écrit quand une finalisation porte `selection_handle` pour un membre de
sélection enfant.

Charge utile : `selection_handle`.

### `ChildRunCompleted` {#childruncompleted}

Écrit dans le parent quand une exécution enfant se termine. Donne une tâche
de workflow au parent.

Charge utile : les membres d'enfant partagés, `child_run_number`,
`child_status`, `closed_reason`, `closed_at`, `output` et `result` (tous deux
des enveloppes) et `payload_codec: "avro"`.

### `ChildRunFailed` {#childrunfailed}

Écrit dans le parent quand une exécution enfant échoue ou expire et que sa
politique de nouvelle tentative n'autorise aucune nouvelle tentative. Donne
une tâche de workflow au parent.

Charge utile : les membres d'enfant partagés, `child_run_number`,
`child_status`, `closed_reason` (`timed_out` pour une expiration),
`closed_at`, `failure_id`, `failure_category`, `exception_class`, `message`
et, quand ils sont définis, `non_retryable`, `exception_type` et
`exception`.

### `ChildRunCancelled` {#childruncancelled}

Écrit dans le parent quand une exécution enfant est annulée. Donne une tâche
de workflow au parent.

Charge utile : comme `ChildRunFailed`.
`closed_reason` est celui de l’exécution enfant elle-même, par exemple `cleanup_failed`.

### `ChildRunTerminated` {#childrunterminated}

Écrit dans le parent quand une exécution enfant est terminée de force. Donne
une tâche de workflow au parent.

Charge utile : comme `ChildRunFailed`.

### `ChildCancellationRequested` {#childcancellationrequested}

Écrit dans le parent quand une annulation est transmise à un enfant : par la
route `deliver-cancellation`, par un groupe `cancel_remaining`, ou par une
livraison de portée d'annulation.

Charge utile : `sequence`, `policy`, `parent_request_id`, `root_request_id`,
`cleanup_deadline_at`, `child_workflow_instance_id`,
`child_workflow_run_id`, `child_request_id`, `child_root_request_id`,
`child_cleanup_deadline_at`, `request_outcome` (`accepted`, `abandoned` ou
`already_terminal`), `rejection_reason` et, selon la cause,
`parallel_group_cancellation` ou `cancellation_scope`.

### `ChildCancellationResolved` {#childcancellationresolved}

Écrit à la place de `ChildCancellationRequested` quand l'enfant était déjà
fermé.

Charge utile : les membres de demande de `ChildCancellationRequested`,
`child_status` (`completed`, `failed`, `cancelled` ou `terminated`),
`child_terminal_history_event_id`, `child_terminal_event_type`, `reason` et,
pour une portée, `cancellation_scope`.

## Opérations de service {#service-operations}

Consultez [Opérations de service](./service-operations.md). Les charges
utiles des appels de service partagent `sequence`, `service_call_id`,
`workflow_instance_id`, `workflow_run_id`, `caller_workflow_instance_id`,
`caller_workflow_run_id`, `caller_sdk_language`, `endpoint_name`,
`service_name`, `operation_name`, `service_sdk_language`,
`request_payload`, `response_payload`, `payload_codec: "avro"`,
`operation_mode`, `wait_for`, `status`, `outcome`,
`resolved_binding_kind`, `resolved_target_reference`, les membres
`linked_workflow_*`, `service_call` et `response_or_failure_surface`. Un
événement de fermeture porte la même `sequence` que le `ServiceCallStarted`
de l'appel.

### `ServiceCallStarted` {#servicecallstarted}

Écrit par
[`start_service_operation`](./workflow-task-commands.md#start_service_operation)
quand l'appel est admis.

### `ServiceCallCompleted` {#servicecallcompleted}

Écrit dans l'exécution appelante quand l'appel se termine. Donne une tâche de
workflow à l'appelant.

### `ServiceCallFailed` {#servicecallfailed}

Écrit quand l'appel est refusé à l'admission, ou dans l'exécution appelante
quand il échoue plus tard. Un échec ultérieur donne une tâche de workflow à
l'appelant. Ajoute `exception_type`, `exception_class`, `message`, `code` et
`exception`.

### `ServiceCallCancelled` {#servicecallcancelled}

Écrit dans l'exécution appelante quand l'appel est annulé. Donne une tâche de
workflow à l'appelant. Ajoute les mêmes membres d'échec que
`ServiceCallFailed`.

## Marqueurs et métadonnées {#markers-and-metadata}

### `SideEffectRecorded` {#sideeffectrecorded}

Écrit par
[`record_side_effect`](./workflow-task-commands.md#record_side_effect).

Charge utile : `sequence` et `result` (enveloppe).

### `VersionMarkerRecorded` {#versionmarkerrecorded}

Écrit par
[`record_version_marker`](./workflow-task-commands.md#record_version_marker).

Charge utile : `sequence`, `change_id`, `version`, `min_supported`,
`max_supported` et, pour un correctif échelonné,
`staged_workflow_patch: true`.

### `SearchAttributesUpserted` {#searchattributesupserted}

Écrit par
[`upsert_search_attributes`](./workflow-task-commands.md#upsert_search_attributes).

Charge utile : `sequence`, `attributes`, `attribute_types` et `merged`. Un
objet vide est écrit sous la forme `[]`.

### `MemoUpserted` {#memoupserted}

Écrit par [`upsert_memo`](./workflow-task-commands.md#upsert_memo).

Charge utile : `sequence`, `entries` et `merged`.

### `SdkBehaviorFlagsActivated` {#sdkbehaviorflagsactivated}

Écrit quand les `sdk_behavior_flags` d'une finalisation ajoutent des flags
que l'exécution n'avait pas. Consultez
[Flags de comportement du SDK](./server-api-reference.md#sdk-behavior-flags).

Charge utile : `schema_version: 1`, `turn_sequence`,
`effective_history_sequence` et `added_sdk_behavior_flags`.

### `FailureHandled` {#failurehandled}

Native Server n'écrit jamais cet événement. Il n'apparaît que dans un
historique importé depuis le package PHP, où il marque un échec que le code
de workflow a intercepté. Les outils de relecture doivent l'accepter et
l'ignorer.

## Planifications {#schedules}

Ces événements figurent dans l'historique des planifications, et non dans
celui des exécutions, sauf `ScheduleTriggered`. Chaque charge utile porte
aussi `schedule`, un instantané avec `id`, `schedule_id`, `status`,
`overlap_policy`, `fires_count`, `skipped_trigger_count` et, quand ils sont
définis, `namespace`, `next_fire_at`, `last_fired_at`, `paused_at`,
`deleted_at`, `last_skipped_at`, `last_skip_reason`,
`latest_workflow_instance_id` et `note`. Une modification faite par l'API
ajoute `command_context`.

### `ScheduleCreated` {#schedulecreated}

Écrit quand une planification est créée. Charge utile : `spec`, `action`,
`overlap_policy` et `next_fire_at`.

### `ScheduleUpdated` {#scheduleupdated}

Écrit quand une planification change. Charge utile : `changed_fields`,
`spec`, `action`, `overlap_policy` et `next_fire_at`.

### `SchedulePaused` {#schedulepaused}

Écrit quand une planification est mise en pause. Charge utile : `paused_at`
et une `reason` facultative.

### `ScheduleResumed` {#scheduleresumed}

Écrit quand une planification reprend. Charge utile : `next_fire_at`.

### `ScheduleDeleted` {#scheduledeleted}

Écrit quand une planification est supprimée, ou quand elle a épuisé ses
exécutions. Charge utile : `reason` (`deleted` ou `max_runs_exhausted`) et
`deleted_at`.

### `ScheduleTriggered` {#scheduletriggered}

Écrit quand une planification se déclenche. Dans l'historique de la
planification, la charge utile comporte `workflow_instance_id`,
`workflow_run_id`, `outcome`, `effective_overlap_policy`, `trigger_number`
et un `occurrence_time` facultatif. L'historique de l'exécution démarrée en
reçoit aussi un, avec `schedule_id`, `schedule_ulid`, `overlap_policy`,
`trigger_number` et, en option, `cron_expression`, `timezone` et
`occurrence_time`, et le conserve à travers continue-as-new.

### `ScheduleTriggerSkipped` {#scheduletriggerskipped}

Écrit quand la politique de chevauchement ignore un déclenchement. Charge
utile : `reason`, `skipped_trigger_count` et `last_skipped_at`.

## Historique importé {#imported-history}

Les exécutions importées depuis le package PHP peuvent aussi contenir
`ActivityOutcomeRejected` et `ServiceOperationScheduled`. Native Server les
conserve tels qu'importés et ne les écrit jamais lui-même.

## Pages associées {#related-pages}

- [Commandes de tâche de workflow](./workflow-task-commands.md) : les
  commandes qui enregistrent ces événements.
- [Protocole worker](./worker-protocol.md) : interrogation, pages
  d'historique et contexte de reprise de chaque tâche.
- [OpenAPI du protocole worker](/platform-protocol-specs/worker-protocol-api.openapi.yaml)
  et [OpenAPI du plan de contrôle](/platform-protocol-specs/control-plane-api.openapi.yaml) :
  les schémas des enveloppes d'événement.
