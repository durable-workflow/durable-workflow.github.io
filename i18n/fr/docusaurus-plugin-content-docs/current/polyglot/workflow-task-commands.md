---
sidebar_position: 6
title: Commandes de tâche de workflow
description: Chaque commande qu'un worker peut envoyer en finalisant une tâche de workflow sur Native Server, avec chaque champ, son type, les refus et l'historique qu'elle enregistre.
tags:
  - worker-protocol
  - external-workers
  - polyglot
keywords:
  - commandes de tâche de workflow
  - référence des commandes du protocole worker
  - métadonnées de groupe parallèle
  - champs des membres de sélection
---

# Commandes de tâche de workflow {#workflow-task-commands}

Un worker finalise une tâche de workflow avec
`POST /api/worker/workflow-tasks/{task_id}/complete` et une liste de commandes.
Cette page décrit, champ par champ, chaque commande qu'accepte Native Server :
ce que chacune enregistre dans l'historique, ce qu'elle crée et quand elle est
refusée. La page [Protocole worker](./worker-protocol.md) couvre
l'interrogation, les baux et le reçu de finalisation. La
[référence des événements d'historique](./history-events.md) décrit chaque
événement que ces commandes enregistrent.

Le Server en cours d'exécution liste les commandes qu'il accepte dans
`server_capabilities.supported_workflow_task_commands`. N'envoyez que des
commandes de cette liste.

## Comment le Server lit une finalisation {#how-the-server-reads-a-completion}

Native Server vérifie toute la finalisation avant de modifier quoi que ce
soit. Une finalisation refusée n'enregistre rien, et la tâche reste sous bail
du worker.

1. **Règles des champs.** Le Server vérifie les champs de niveau supérieur
   ainsi que les types et les bornes des champs de chaque commande. Un échec
   donne `422` avec `reason: "validation_failed"` et un objet `errors` indexé
   par champ, par exemple `commands.0.delay_seconds`. Les champs entiers
   acceptent aussi une chaîne de chiffres, comme `"7"`.
2. **Portée des champs.** Un champ qui appartient à une autre commande est
   refusé avec `422`, par exemple `timeout_seconds` sur `schedule_activity` ou
   `retry_policy` sur `start_timer`. Le message nomme la commande qui le
   prend.
3. **Charges utiles.** Chaque champ de charge utile doit contenir une seule
   valeur Avro complète, sous la forme d'une enveloppe
   `{"codec": "avro", "blob": "<base64>"}` sans autre membre ou, là où c'est
   indiqué, du blob base64 seul. Un codec autre que `avro` donne
   `422 unsupported_payload_codec`. Un blob vide ou trop grand (plus de
   2 Mio) donne `422 invalid_payload_envelope`. Une
   [référence de charge utile externe](./server-api-reference.md#external-payload-reference-envelope)
   vérifiée peut remplacer une grande charge utile.
4. **Chaque commande.** Un `type` inconnu donne
   `422 unsupported_workflow_command`. Chaque commande effectue ensuite ses
   propres vérifications, décrites ci-dessous. Un membre qu'une commande ne
   prend pas est ignoré, sauf les membres que chaque section indique comme
   refusés avec `422 unsupported_request_field`.
5. **Le lot.** Au plus une commande terminale (`complete_workflow`,
   `fail_workflow` ou `continue_as_new`) peut apparaître, n'importe où dans la
   liste. Deux donnent `409 invalid_commands`. Le Server applique les autres
   commandes dans l'ordre de la liste et la commande terminale en dernier.

Tant que l'exécution a une demande d'annulation, une finalisation ne peut
porter que `schedule_activity`, `start_timer`, `record_local_activity`,
`record_side_effect`, `complete_workflow` et `fail_workflow`. Toute autre
commande donne `422 cancellation_cleanup_command_not_available`. Consultez
l'[annulation coopérative](../features/cancel-and-terminate.md).

### Séquences d'étape {#step-sequences}

La plupart des commandes enregistrent une étape, et chaque étape prend la
séquence d'étape suivante de l'exécution, dans l'ordre de la liste :
activités, temporisateurs, enfants, attentes, effets de bord, marqueurs de
version, mises à jour d'attributs de recherche et de mémo, signaux externes,
demandes d'annulation de portée, appels de service et résultats de mise à
jour. La relecture associe chaque étape à l'historique par sa séquence,
enregistrée comme `sequence` sur l'événement de l'étape.
`resolve_condition_wait` et `cancel_selection_operation` ne prennent pas de
séquence.

### Champs de niveau supérieur {#top-level-fields}

| Champ | Type | Obligatoire | Signification |
| --- | --- | --- | --- |
| `lease_owner` | chaîne | oui | Le titulaire du bail issu de l'interrogation ou de la réclamation. |
| `workflow_task_attempt` | entier ≥ 1 | oui | La tentative issue de l'interrogation ou de la réclamation. |
| `registration_token` | chaîne | quand l'enregistrement en a renvoyé un | Consultez [Jeton d'enregistrement du bail](./worker-protocol.md#lease-registration-token). |
| `commands` | tableau | oui | Au moins une commande, sauf dans les cas indiqués ci-dessous. |
| `sticky_cache` | objet | non | `worker_id`, `workflow_id`, `run_id`, `build_id`, `ttl_seconds` (de 1 à 3600) et, en option, `history_last_sequence` et `metrics` (`hit`, `miss`, `eviction`, `forced_cold_replay`). Nécessite le protocole 1.18 et la capacité `sticky_execution`. |
| `continuation_tail` | objet | non | `{"version": 1}` demande la fin de l'historique avec le reçu. Nécessite `sticky_cache.history_last_sequence`. |
| `selection_handle` | objet | non | L'état d'attente d'un membre de sélection enfant ou groupe d'enfants. Consultez [Sélections](#selections). |
| `activity_poll`, `workflow_poll` | objet | non | Une interrogation portée par la finalisation. Leurs capacités sont `workflow_task_completion_activity_poll` et `workflow_task_completion_workflow_poll`. |
| `message_stream_cursors`, `message_stream_waits` | tableau | non | Avancées de curseur et attentes des flux de messages. Nécessite le protocole 1.15. |
| `sdk_behavior_flags` | tableau de chaînes | non | Nouveaux [flags de comportement du SDK](./server-api-reference.md#sdk-behavior-flags) à activer. |
| `condition_wait_resolution_clock_wait_id` | chaîne | non | Confirme une attente de condition ouverte avec une horloge de résolution. |

`commands` ne peut être vide que si le corps porte `sdk_behavior_flags` ou
`condition_wait_resolution_clock_wait_id`. Sinon, une liste vide est refusée
avec `422`. Un tour sans rien à enregistrer se termine plutôt par un
[échec d'attente d'historique](./worker-protocol.md#completion-heartbeat-and-fail-requests).

Renvoyer le même corps renvoie le premier reçu avec `recorded: false` et
`reason: "already_completed"`, et n'enregistre rien.

## Résumé des commandes {#command-summary}

| Commande | Terminale | Enregistre |
| --- | --- | --- |
| [`schedule_activity`](#schedule_activity) | non | `ActivityScheduled`, et une tâche d'activité |
| [`start_timer`](#start_timer) | non | `TimerScheduled`, et un temporisateur |
| [`start_child_workflow`](#start_child_workflow) | non | `ChildWorkflowScheduled` et `ChildRunStarted`, et l'exécution enfant |
| [`open_signal_wait`](#open_signal_wait) | non | `SignalWaitOpened`, et son temporisateur d'expiration |
| [`open_condition_wait`](#open_condition_wait) | non | `ConditionWaitOpened`, et son temporisateur d'expiration |
| [`resolve_condition_wait`](#resolve_condition_wait) | non | `ConditionWaitSatisfied`, `ConditionWaitTimedOut` ou `SelectionResolved` |
| [`cancel_selection_operation`](#cancel_selection_operation) | non | `ActivityCancelled` ou `TimerCancelled`, puis `SelectionOperationCancelled` |
| [`complete_update`](#complete_update) | non | `UpdateApplied` et `UpdateCompleted` |
| [`fail_update`](#fail_update) | non | `UpdateCompleted` avec l'échec |
| [`record_side_effect`](#record_side_effect) | non | `SideEffectRecorded` |
| [`record_version_marker`](#record_version_marker) | non | `VersionMarkerRecorded` |
| [`record_local_activity`](#record_local_activity) | non | Les événements `Activity*` de l'activité locale |
| [`upsert_search_attributes`](#upsert_search_attributes) | non | `SearchAttributesUpserted` |
| [`upsert_memo`](#upsert_memo) | non | `MemoUpserted` |
| [`signal_external_workflow`](#signal_external_workflow) | non | `ExternalSignalRequested`, puis `ExternalSignalDelivered` ou `ExternalSignalFailed` |
| [`request_scope_cancellation`](#request_scope_cancellation) | non | `ScopeCancellationRequested` et `CancellationScopeRequested` |
| [`start_service_operation`](#start_service_operation) | non | `ServiceCallStarted` ou `ServiceCallFailed` |
| [`complete_workflow`](#complete_workflow) | oui | `WorkflowCompleted` |
| [`fail_workflow`](#fail_workflow) | oui | `WorkflowFailed` |
| [`continue_as_new`](#continue_as_new) | oui | `WorkflowContinuedAsNew`, et l'exécution suivante |

## Commandes {#commands}

### `schedule_activity` {#schedule_activity}

Planifie une activité. Le Server enregistre `ActivityScheduled` et crée la
première tâche de l'activité sur sa file.

| Champ | Type | Obligatoire | Signification |
| --- | --- | --- | --- |
| `activity_type` | chaîne, jusqu'à 191 caractères | oui | Le type d'activité annoncé par les workers. |
| `arguments` | enveloppe de charge utile ou blob seul | oui | La liste d'arguments de l'activité. |
| `queue` | chaîne, jusqu'à 255 caractères | non | File de tâches. Par défaut, la file de la session du worker, puis celle de l'exécution. |
| `connection` | chaîne, jusqu'à 255 caractères | non | Nom de connexion. Par défaut, celui de la session du worker. |
| `retry_policy` | objet | non | `max_attempts` (entier ≥ 1, 1 par défaut, compte la première tentative), `backoff_seconds` (jusqu'à 1000 entiers ≥ 0) et `non_retryable_error_types` (jusqu'à 1000 chaînes de 1 à 255 caractères). Les autres membres sont ignorés. Une politique incorrecte donne `422 invalid_activity_retry_policy`. |
| `start_to_close_timeout` | entier en secondes ≥ 1 | non | Limite pour une tentative. |
| `schedule_to_start_timeout` | entier en secondes ≥ 1 | non | Limite de l'attente en file avant le début d'une tentative. |
| `schedule_to_close_timeout` | entier en secondes ≥ 1 | non | Limite pour l'exécution complète, nouvelles tentatives comprises. |
| `heartbeat_timeout` | entier en secondes ≥ 1 | non | Intervalle maximal entre deux heartbeats. |
| `worker_session` | objet | non | Attache les tentatives à une session de worker : `session_id`, `connection`, `queue`, `requirements`, `lease_seconds`, `ttl_seconds`, `max_concurrent_activities`, `create_if_missing`, `allow_reacquire_after_failure`. Consultez [Sessions de worker](../features/worker-sessions.md). |
| `cancellation_policy` | `try_cancel`, `wait_cancellation_completed` ou `abandon` | non | La façon dont un workflow en attente traite l'annulation de l'activité. Nécessite le protocole 1.20 et une réclamation par un worker coopératif ; sinon `409 activity_cancellation_policy_not_supported`. `abandon` nécessite aussi `schedule_to_close_timeout`. |
| `cancellation_scope_id` | chaîne | non | Consultez [Appartenance à une portée d'annulation](#cancellation-scope-membership). |
| champs de groupe et de sélection | | non | Consultez [Groupes parallèles](#parallel-groups) et [Sélections](#selections). |

Les délais doivent s'emboîter : `heartbeat_timeout` ≤ `start_to_close_timeout`
≤ `schedule_to_close_timeout`, et `schedule_to_start_timeout` ≤
`schedule_to_close_timeout`. Un délai qui n'est pas un entier positif donne
`422 invalid_activity_timeout`. `payload_codec` est refusé avec
`422 unsupported_request_field`, et `input` avec un `422` qui nomme
`arguments`. Un trop grand nombre d'activités en attente dans l'exécution
donne `409 structural_limit_exceeded`.

### `start_timer` {#start_timer}

Démarre un temporisateur durable. Le Server enregistre `TimerScheduled` avec
le `timer_id` et le `fire_at` du temporisateur. Quand le temporisateur se
déclenche, il enregistre `TimerFired` et crée une tâche de workflow.

| Champ | Type | Obligatoire | Signification |
| --- | --- | --- | --- |
| `delay_seconds` | entier ≥ 0 | oui | Délai. Dans une sélection, il doit valoir au moins 1. |
| `cancellation_scope_id` | chaîne | non | Consultez [Appartenance à une portée d'annulation](#cancellation-scope-membership). |
| `cancellation_cleanup` | objet | avec un temporisateur de portée protégé | `scope_id`, `request_id` et `delivery_history_event_id` : la demande de portée et la livraison auxquelles appartient le temporisateur de nettoyage. Autorisé uniquement avec `cancellation_scope_id`. Un temporisateur qui se déclencherait après l'échéance du nettoyage est refusé. |
| champs de groupe et de sélection | | non | Consultez [Groupes parallèles](#parallel-groups) et [Sélections](#selections). |

Un délai négatif, ou trop grand pour en calculer une heure de déclenchement,
donne `422 invalid_timer_delay`. `cancellation_cleanup` sans
`cancellation_scope_id` donne `422 unsupported_request_field`. Un trop grand
nombre de temporisateurs en attente donne `409 structural_limit_exceeded`.

### `start_child_workflow` {#start_child_workflow}

Démarre une exécution de workflow enfant. Le Server enregistre
`ChildWorkflowScheduled` et `ChildRunStarted` dans le parent,
`WorkflowStarted` dans l'enfant, et crée la première tâche de workflow de
l'enfant.

| Champ | Type | Obligatoire | Signification |
| --- | --- | --- | --- |
| `workflow_type` | chaîne, jusqu'à 191 caractères | oui | Le type de workflow de l'enfant. |
| `arguments` | enveloppe de charge utile ou blob seul | oui | La liste d'arguments de l'enfant. |
| `workflow_id` | chaîne compatible URL, jusqu'à 128 caractères | non | L'identifiant de workflow de l'enfant. Un identifiant déjà utilisé donne `409 child_workflow_id_unavailable`. |
| `queue` | chaîne, jusqu'à 191 caractères | non | La file de tâches de l'enfant. Par défaut, celle du parent. |
| `payload_codec` | `avro` | non | Toute autre valeur donne `422 invalid_child_payload_codec`. |
| `parent_close_policy` | `abandon`, `request_cancel`, `request_cancellation` ou `terminate` | non | Ce qui arrive à l'enfant quand le parent se ferme. `abandon` par défaut. |
| `cancellation_policy` | `try_cancel`, `wait_cancellation_completed` ou `abandon` | non | La façon dont l'annulation du parent atteint l'enfant. `abandon` par défaut. |
| `retry_policy` | objet | non | La même forme que sur `schedule_activity`. Les nouvelles tentatives suivent une exécution enfant échouée. |
| `execution_timeout_seconds` | entier ≥ 1 | non | Limite pour l'exécution complète de l'enfant. |
| `run_timeout_seconds` | entier ≥ 1 | non | Limite pour une exécution enfant. Ne doit pas dépasser `execution_timeout_seconds`. |
| `timeout_cleanup_seconds` | entier ≥ 1 | non | Le délai propre de l'enfant pour le [nettoyage après expiration](../features/cancel-and-terminate.md). |
| `await` | `result` ou `started` | non | `result`, la valeur par défaut, donne au parent son tour suivant quand l'enfant se résout. `started` lui donne un tour dès que le démarrage est validé. |
| `cancellation_scope_id` | chaîne | non | Consultez [Appartenance à une portée d'annulation](#cancellation-scope-membership). |
| champs de groupe et de sélection | | non | Consultez [Groupes parallèles](#parallel-groups) et [Sélections](#selections). |

`parent_close_policy: "request_cancellation"`, ou une `cancellation_policy`
autre que `abandon`, nécessite le protocole 1.20 et une réclamation par un
worker coopératif ; sinon `409 child_cancellation_policy_not_supported`. Une
`queue` ou un `workflow_type` incorrect donne `422 unsupported_child_options`,
un délai incorrect `422 invalid_child_timeout`, et `await: "started"` dans un
groupe parallèle `422 development_parallel_group_unqualified`. `connection`
est refusé avec `422 unsupported_request_field`. Un trop grand nombre
d'enfants en attente donne `409 structural_limit_exceeded`.

### `open_signal_wait` {#open_signal_wait}

Attend un signal nommé. Le Server enregistre `SignalWaitOpened` avec un
`signal_wait_id`. Avec un délai d'expiration, il enregistre aussi
`TimerScheduled` avec `timer_kind: "signal_timeout"`. Un signal de ce nom crée
alors une tâche de workflow ; consultez
[Quand un signal crée une tâche de workflow](./worker-protocol.md#signal-delivery-tasks).

| Champ | Type | Obligatoire | Signification |
| --- | --- | --- | --- |
| `signal_name` | chaîne, jusqu'à 191 caractères | oui | Le signal à attendre. |
| `timeout_seconds` | entier ≥ 0 | non | Délai d'expiration. `0` se déclenche immédiatement : `TimerFired` est enregistré dans la même finalisation et une tâche de workflow suit. Dans une sélection, il doit valoir au moins 1. |
| `cancellation_scope_id` | chaîne | non | Consultez [Appartenance à une portée d'annulation](#cancellation-scope-membership). |
| champs de sélection | | non | Une attente de signal peut être membre d'une sélection, pas d'un groupe parallèle. Consultez [Sélections](#selections). |

Si l'exécution détient déjà un signal reçu et non appliqué de ce nom,
l'attente prend l'identité d'attente de ce signal, de sorte qu'elle se résout
avec ce signal, et aucun temporisateur d'expiration n'est planifié. Un délai
incorrect donne `422 invalid_signal_timeout`.

Un signal déjà appliqué ne résout pas une nouvelle attente. Avant d'envoyer
cette commande, le worker doit vérifier si le workflow a déjà le signal ;
consultez
[Chercher un signal avant d'ouvrir une attente](./worker-protocol.md#signal-before-wait).

### `open_condition_wait` {#open_condition_wait}

Attend que le code de workflow trouve sa condition vraie, éventuellement avec
un délai d'expiration. Le Server enregistre `ConditionWaitOpened` avec un
`condition_wait_id` et, avec un délai d'expiration, `TimerScheduled` avec
`timer_kind: "condition_timeout"`. Tant que l'attente est ouverte et que son
délai d'expiration n'est pas écoulé, chaque signal crée une tâche de workflow,
afin que le worker puisse évaluer de nouveau la condition.

| Champ | Type | Obligatoire | Signification |
| --- | --- | --- | --- |
| `condition_key` | chaîne, jusqu'à 191 caractères | non | Une étiquette stable pour la condition. |
| `condition_definition_fingerprint` | chaîne, jusqu'à 191 caractères | non | Une empreinte de la définition du prédicat. |
| `condition_wait_occurrence_id` | chaîne | non | L'identité stable, fournie par le SDK, d'une attente logique à travers ses réouvertures. Une valeur qui n'est pas une chaîne donne `422 invalid_request`. |
| `timeout_seconds` | entier ≥ 0 | non | Délai d'expiration. Dans une sélection, il doit valoir au moins 1. |
| `deadline_policy` | `occurrence` | non | Conserve l'échéance de la première ouverture à travers les réouvertures de la même occurrence. Nécessite `condition_wait_occurrence_id`, `condition_wait_timeout_budget_seconds` et un `timeout_seconds` qui ne dépasse pas le budget. |
| `condition_wait_timeout_budget_seconds` | entier ≥ 0 | avec `deadline_policy` | Le délai d'expiration écrit dans le code pour l'occurrence. |
| `condition_wait_input_order` | `durable_receipt_order` | non | Ordonne par réception les entrées que l'attente peut consommer. Nécessite `deadline_policy: "occurrence"` et la capacité de worker `condition_wait_input_order`. L'attente est alors résolue avec [`resolve_condition_wait`](#resolve_condition_wait). |
| `condition_wait_resolution_clock_policy` | `task_start_v1` | non | Enregistre une horloge de résolution pour l'attente. Nécessite `condition_wait_occurrence_id`, une attente racine hors de tout groupe ou portée, et la capacité de worker `condition_wait_resolution_clock`. |
| `cancellation_scope_id` | chaîne | non | Consultez [Appartenance à une portée d'annulation](#cancellation-scope-membership). |
| champs de groupe et de sélection | | non | Consultez [Groupes parallèles](#parallel-groups) et [Sélections](#selections). |

Rouvrir une occurrence encore ouverte n'enregistre rien. Les refus liés aux
occurrences sont des `409` : `condition_wait_occurrence_mismatch` (l'identité
ou le budget diffère), `condition_wait_occurrence_timed_out` (son délai
d'expiration s'est déjà déclenché), `condition_wait_occurrence_cancelled` et
`condition_wait_anchor_unavailable`. Les formes incorrectes sont des `422` :
`invalid_condition_timeout`, `invalid_condition_deadline_policy`,
`invalid_condition_wait_input_order` et
`invalid_condition_wait_resolution_clock_policy`. Une capacité de worker
manquante donne `409 condition_wait_input_order_not_supported` ou
`409 condition_wait_resolution_clock_authoring_required`.

Quand le worker constate que la condition devient vraie lors d'un tour
ultérieur, il enregistre l'issue en finalisant ce tour ; le Server enregistre
`ConditionWaitSatisfied`. Une expiration apparaît dans l'historique comme
`TimerFired` avec `timer_kind: "condition_timeout"`.

### `resolve_condition_wait` {#resolve_condition_wait}

Enregistre l'issue d'une attente de condition ordonnée par réception, ou
d'une attente de condition qu'une mise à jour a satisfaite. Elle ne prend pas
de séquence d'étape.

| Champ | Type | Obligatoire | Signification |
| --- | --- | --- | --- |
| `condition_wait_id` | chaîne, de 1 à 191 caractères | oui | L'attente à résoudre. |
| `satisfied` | booléen | oui | `true` quand la condition était remplie, `false` quand son délai d'expiration l'a emporté. |
| `input_receipt_sequence` | entier ≥ 1 | non, uniquement avec `satisfied: true` | La réception de l'entrée appliquée qui a satisfait la condition en premier. |
| `competing_resolution_event_id` | chaîne, de 1 à 191 caractères | non, uniquement avec `satisfied: false` | Sélectionne l'événement du membre concurrent nommé par `SelectionCandidateReady`. L'attente de condition reste non résolue. |

Pour une attente ordonnée par réception, le worker a besoin de la capacité
`condition_wait_input_order`. Le Server enregistre `ConditionWaitSatisfied`
ou `ConditionWaitTimedOut`, avec `timer_fired_sequence` et `timer_id` pour
une expiration. Avec `competing_resolution_event_id`, il enregistre plutôt
`SelectionResolved` pour le membre concurrent. Une sélection ainsi tranchée
donne à l'exécution sa tâche de workflow suivante. Une entrée encore en
attente avant la limite donne `409 condition_wait_input_pending`.

Pour une attente ordinaire, le worker a besoin de la capacité
`condition_wait_update_settlement`, et seul `satisfied: true` avec
`input_receipt_sequence`, sur le tour qui a appliqué une mise à jour pour
cette attente, est accepté. Tout le reste donne
`409 condition_wait_outcome_mismatch`. Une forme incorrecte donne
`422 invalid_condition_wait_outcome`.

### `cancel_selection_operation` {#cancel_selection_operation}

Annule l'activité ou le temporisateur perdant d'une sélection à deux membres
après la victoire de l'autre membre. Elle ne prend pas de séquence d'étape.
Tous les champs sont obligatoires.

| Champ | Type | Signification |
| --- | --- | --- |
| `selection_group_id` | `select-calls:<base>:<size>` | La sélection. |
| `member_key` | chaîne non vide ou entier ≥ 0 | La clé du membre perdant. |
| `member_index` | `0` ou `1` | Le membre perdant. |
| `member_base_sequence` | entier | La première séquence de la sélection pour le membre 0, sa dernière pour le membre 1. |
| `member_size` | `1` | |
| `operation_kind` | `activity` ou `timer` | Le type du perdant. |
| `operation_identity` | chaîne | L'identifiant d'exécution d'activité ou l'identifiant de temporisateur du perdant. |

Le Server exige un `SelectionResolved` enregistré dont le gagnant est l'autre
membre, et un perdant dont le type peut être annulé par le gagnant : un
temporisateur perd face à une activité, un enfant, un groupe d'enfants ou une
attente de condition, et une activité perd face à un temporisateur. Sinon, la
commande donne `409 selection_cancellation_member_mismatch`. Une forme
incorrecte donne `422 invalid_selection_cancellation`. Un perdant encore
ouvert est annulé avec `ActivityCancelled` ou `TimerCancelled`, puis
`SelectionOperationCancelled` est enregistré. Un perdant déjà fermé conserve
son issue, et rien n'est enregistré.

### `complete_update` {#complete_update}

Applique et termine la mise à jour acceptée que livre cette tâche. Le Server
enregistre `UpdateApplied` et `UpdateCompleted` avec le résultat. Un appelant
qui attend avec `wait_for: "completed"` reçoit le résultat.

| Champ | Type | Obligatoire | Signification |
| --- | --- | --- | --- |
| `update_id` | chaîne, jusqu'à 255 caractères | oui | Le `workflow_update_id` de la tâche. |
| `result` | enveloppe de charge utile ou blob seul | oui | Le résultat du gestionnaire. Une mise à jour protégée exige un résultat protégé (`422 protected_update_result_required`). |

La mise à jour doit être celle de la tâche et encore `accepted`, apparaître
une seule fois dans le lot et n'être précédée d'aucun signal antérieur non
appliqué ; sinon `409 invalid_commands`. Les autres refus sont des `409` :
`update_command_unavailable`, `update_not_pending`,
`update_worker_unavailable` et `update_queued_behind_signal`. Une
finalisation refusée avec `update_queued_behind_wake` libère la tâche et
n'enregistre rien. `payload_codec` est refusé avec
`422 unsupported_request_field`.

### `fail_update` {#fail_update}

Fait échouer la mise à jour acceptée que livre cette tâche. Le Server
enregistre `UpdateCompleted` avec les champs d'échec ; il n'y a pas
d'événement d'échec distinct.

| Champ | Type | Obligatoire | Signification |
| --- | --- | --- | --- |
| `update_id` | chaîne | oui | Le `workflow_update_id` de la tâche. |
| `message` | chaîne | oui | Le message d'échec. |
| `exception_class` | chaîne, jusqu'à 255 caractères | non | La classe levée par votre code. |
| `exception_type` | chaîne, jusqu'à 255 caractères | non | Un type d'échec indépendant du langage. |
| `non_retryable` | booléen | non | |

Une forme incorrecte donne `422 invalid_update_failure`. Les refus `409` de
`complete_update` s'appliquent aussi.

### `record_side_effect` {#record_side_effect}

Enregistre une valeur que le code de workflow a calculée une fois, afin que
la relecture la renvoie. Le Server enregistre `SideEffectRecorded` avec
`result`.

| Champ | Type | Obligatoire | Signification |
| --- | --- | --- | --- |
| `result` | enveloppe de charge utile ou blob seul | oui | La valeur. |
| `payload_codec` | `avro` | non | |
| `workflow_stream` | objet | non | Une directive de [flux de workflow](./workflow-streams.md) validée avec l'effet de bord. Nécessite le protocole 1.15. |

Une directive `workflow_stream` comporte `operation` (`append`, `close` ou
`error`), `stream_name`, `command_identity`, `command_ordinal` et, selon
l'opération, `items` (jusqu'à 100, chacun avec `payload` ou
`payload_reference`, `payload_codec`, `idempotency_key`, `item_type` et
`content_type`), `max_pending_items` (de 1 à 10 000), `error_reason` et
`retention_seconds` (de 1 à 2 592 000). Ses refus sont
`422 invalid_workflow_stream_command`, `429 stream_full`,
`409 stream_closed`, `409 stream_errored` et `404 stream_not_found`.

### `record_version_marker` {#record_version_marker}

Enregistre une décision de versionnement pour une modification. Le Server
enregistre `VersionMarkerRecorded`.

| Champ | Type | Obligatoire | Signification |
| --- | --- | --- | --- |
| `change_id` | chaîne non vide | oui | La modification. |
| `version` | entier | oui | La version choisie. |
| `min_supported` | entier | oui | La plus ancienne version prise en charge par le code. |
| `max_supported` | entier | oui | La plus récente version prise en charge par le code. |

Une version en dehors de l'intervalle `min_supported` à `max_supported`, ou
un minimum supérieur au maximum, donne `409 invalid_commands`. Un champ qui
appartient à une autre commande est refusé. Un marqueur pour un
[correctif échelonné](../features/versioning.md#staged-patches) peut aussi être refusé avec
`409 staged_workflow_patch_already_recorded`,
`staged_workflow_patch_unready` ou `staged_workflow_patch_marker_mismatch`.

### `record_local_activity` {#record_local_activity}

Signale une activité locale que le worker a exécutée dans cette tâche de
workflow, avec chaque tentative. Le Server enregistre tout le cycle de vie de
l'activité en un seul lot : `ActivityScheduled`, puis pour chaque tentative
`ActivityStarted`, ses événements `ActivityHeartbeatRecorded` et, entre les
tentatives, `ActivityRetryScheduled`, puis `ActivityCompleted`,
`ActivityFailed`, `ActivityTimedOut` ou `ActivityCancelled`. Chacun porte
`execution_mode: "local"`. Aucune tâche d'activité n'est créée.

Elle nécessite le protocole 1.18 et un enregistrement dont le
`capability_manifest` liste `local_activities` avec `supported: true`. La
capacité `server_capabilities.local_activities` du Server décrit la forme
acceptée et ses limites.

| Champ | Type | Obligatoire | Signification |
| --- | --- | --- | --- |
| `activity_type` | chaîne | oui | Le type d'activité. |
| `outcome` | `completed`, `failed`, `timed_out` ou `cancelled` | oui | L'issue finale. |
| `attempts` | tableau de 1 à 100 rapports de tentative | oui à partir du protocole 1.19 | `attempt_number` contigus à partir de 1. L'issue de la dernière tentative correspond à `outcome` ; les précédentes sont `failed` ou `timed_out`. |
| `arguments` | enveloppe de charge utile ou blob seul | non | La liste d'arguments. |
| `result` | enveloppe de charge utile ou blob seul | avec `completed` | Le résultat. |
| `message` | chaîne | sauf avec `completed` | Le message d'échec. |
| `exception_type` | chaîne, jusqu'à 255 caractères | non | |
| `non_retryable` | booléen | non, pas avec `completed` | |
| `timeout_kind` | `start_to_close`, `schedule_to_close` ou `heartbeat` | avec `timed_out` | |
| `failure_details` | enveloppe Avro | non, uniquement avec `failed` | Détails d'échec en ligne, enregistrés sous `exception.details`. |
| `retry_policy`, `start_to_close_timeout`, `schedule_to_close_timeout`, `heartbeat_timeout` | comme sur `schedule_activity` | non | `max_attempts` borne `attempts` ; sa valeur par défaut est 1. |
| `payload_codec` | `avro` | non | |
| `execution_mode` | `local` | non | |
| `cancellation_scope_id` | chaîne | non | Nécessite le protocole 1.20. |

Un rapport de tentative comporte `attempt_number` et `outcome`, et en option
`attempt_id`, `duration_ms`, `message`, `exception_type`, `non_retryable`,
`timeout_kind`, `retry_reason` (`failure`, `timeout` ou `cold_replay`),
`backoff_seconds` et `heartbeats` (chacun avec `details` et `elapsed_ms` ; au
plus 1000 au total). À partir du protocole 1.19, un membre inconnu dans une
tentative, un heartbeat ou une politique de nouvelle tentative est refusé.
Les champs de groupe parallèle sont refusés. Une capacité manquante donne
`409 worker_capability_not_supported`.

### `upsert_search_attributes` {#upsert_search_attributes}

Définit ou supprime des attributs de recherche indexés sur l'exécution. Le
Server enregistre `SearchAttributesUpserted` avec la modification et le
résultat `merged`.

| Champ | Type | Obligatoire | Signification |
| --- | --- | --- | --- |
| `attributes` | objet | oui | Clé vers valeur. Une valeur `null` supprime la clé. Les clés commencent par une lettre et contiennent des lettres, des chiffres et `_`. |
| `attribute_types` | objet | non | Clé vers `string`, `keyword`, `keyword_list`, `int`, `float`, `bool` ou `datetime`. Chaque clé doit aussi figurer dans `attributes`. Nécessite le protocole 1.16 ; sinon `409 typed_search_attributes_unavailable`. |

Une exécution contient au plus 100 attributs, pour 65 536 octets au total.
L'enregistrement du worker doit lister la capacité `typed_search_attributes` ;
sinon `409 workflow_metadata_capability_not_advertised`. Une valeur qui ne
correspond pas à son type donne `422 invalid_commands`.

### `upsert_memo` {#upsert_memo}

Définit ou supprime des entrées de mémo non indexées. Le Server enregistre
`MemoUpserted` avec la modification et le mémo `merged`. Native Server
annonce la commande, ainsi que `server_capabilities.workflow_memo_updates`
avec ses limites, uniquement là où les mises à jour de mémo sont
disponibles ; ailleurs, elle donne `409
workflow_memo_updates_unavailable`.

| Champ | Type | Obligatoire | Signification |
| --- | --- | --- | --- |
| `entries` | enveloppe Avro | oui | Une table non vide de clé vers valeur. Une valeur `null` supprime la clé. Les clés correspondent à `^(?!-?[0-9]+$)[A-Za-z0-9_.:-]{1,64}$`. Un blob seul est refusé. |

Elle nécessite le protocole 1.14 et la capacité de worker `memo_upserts`. Un
mémo contient au plus 100 clés, 10 240 octets par valeur et 65 536 octets au
total. Les refus sont `422 workflow_memo_validation_failed` et
`422 structural_limit_exceeded` avec `limit_kind: "memo_size"`.

### `signal_external_workflow` {#signal_external_workflow}

Envoie un signal à un autre workflow du même espace de noms. Le Server admet
le signal sur la cible dans la même transaction, enregistre
`ExternalSignalRequested` puis `ExternalSignalDelivered` ou
`ExternalSignalFailed`, et donne à l'émetteur un tour pour lire l'issue.
Consultez [Signaler un autre workflow](../features/signals.md#signal-another-workflow).

| Champ | Type | Obligatoire | Signification |
| --- | --- | --- | --- |
| `workflow_id` | chaîne, jusqu'à 191 caractères | oui | Le workflow cible. |
| `run_id` | chaîne, jusqu'à 191 caractères | non | Une exécution cible précise. |
| `signal_name` | chaîne, jusqu'à 191 caractères | oui | Le signal. |
| `arguments` | enveloppe Avro | oui | La liste d'arguments du signal. Un blob seul est refusé. |

Un problème de cible est une issue, pas un refus : `ExternalSignalFailed`
enregistre l'`outcome` `rejected`, `target_not_found` ou `target_closed` avec
une `reason`. Les refus de forme sont des `422` :
`invalid_signal_external_target`, `invalid_signal_name`,
`invalid_signal_arguments` et, pour tout autre membre,
`unsupported_request_field`.

### `request_scope_cancellation` {#request_scope_cancellation}

Annule une portée d'annulation ouverte plus tôt dans l'exécution. Le Server
enregistre `ScopeCancellationRequested` comme étape et
`CancellationScopeRequested` pour la portée, ou
`CancellationScopeRequestConflicted`. Quand la demande est nouvelle et que
l'exécution n'a aucune tâche de workflow ouverte, une tâche de workflow suit
avec `resume_source_kind: "cancellation_scope_request"`.

| Champ | Type | Obligatoire | Signification |
| --- | --- | --- | --- |
| `scope_id` | chaîne, jusqu'à 255 caractères | oui | La portée, issue de la réponse de la route `open`. |
| `reason` | chaîne, jusqu'à 1000 caractères | non | |
| `cleanup_timeout_seconds` | entier, de 1 à 3600 | non | Budget de nettoyage. 30 par défaut. |

Elle nécessite le protocole 1.20 et une réclamation par un worker
coopératif ; sinon `409 cancellation_scope_membership_unavailable`, avec
`unavailable` qui nomme ce qui manque. `root` donne
`409 root_scope_requires_run_cancellation` ; annulez plutôt l'exécution. Une
portée qui n'a pas été ouverte avant ce lot donne
`409 operation_scope_not_recorded`. Tout autre membre donne
`422 invalid_scope_cancellation_request`.

### `start_service_operation` {#start_service_operation}

Appelle une [opération de service](./service-operations.md). Le Server admet
l'appel dans la même finalisation et enregistre `ServiceCallStarted`, ou
`ServiceCallFailed` quand la frontière, la cible ou le gestionnaire le
refuse. Quand l'appel se ferme, l'exécution appelante enregistre
`ServiceCallCompleted`, `ServiceCallFailed` ou `ServiceCallCancelled` à la
même séquence.

| Champ | Type | Obligatoire | Signification |
| --- | --- | --- | --- |
| `endpoint_name`, `service_name`, `operation_name` | chaîne, jusqu'à 191 caractères | oui | L'opération. |
| `request_payload` | enveloppe de charge utile ou blob seul | oui | La requête. |
| `namespace` | chaîne | non | L'espace de noms cible. |
| `caller_namespace` | chaîne | non | Doit être l'espace de noms de l'exécution. |
| `service_call_id`, `idempotency_key`, `business_key`, `request_payload_reference` | chaîne, jusqu'à 191 caractères | non | |
| `target_workflow_instance_id`, `target_workflow_run_id` | chaîne, jusqu'à 191 caractères | non | Une exécution cible précise. |
| `connection`, `queue` | chaîne | non | |
| `duplicate_start_policy` | `reject_duplicate` ou `return_existing_active` | non | |
| `mode_override` | `sync` ou `async` | non | |
| `wait_for` | `accepted` ou `completed` | non | |
| `wait_timeout_seconds` | entier, de 0 à 60 | non | |
| `labels`, `memo`, `search_attributes`, `metadata` | objet | non | |

`principal_subject`, `principal_method`, `principal_roles`,
`principal_tenant` et `principal_claims` sont refusés ; le Server enregistre
le worker authentifié. Un appel sans worker authentifié, ou entre locataires,
donne `403 service_operation_forbidden`.

### `complete_workflow` {#complete_workflow}

Termine l'exécution. Le Server enregistre `WorkflowCompleted` avec le
résultat comme `output`, annule les activités et temporisateurs ouverts de
l'exécution, ferme les mises à jour en attente et applique les
[politiques de fermeture du parent](../features/cancel-and-terminate.md) à ses enfants.

| Champ | Type | Obligatoire | Signification |
| --- | --- | --- | --- |
| `result` | enveloppe de charge utile ou blob seul | oui | Le résultat du workflow. |

`payload_codec` est refusé avec `422 unsupported_request_field` ; le codec
est toujours `avro`. Si un signal reçu par l'exécution n'a pas eu son tour de
livraison, le Server diffère la fermeture : il n'enregistre rien de terminal,
garde l'exécution ouverte et crée une tâche de livraison. Consultez
[Types de commandes](./worker-protocol.md#command-types). Une exécution qui a
une demande d'annulation se ferme plutôt comme annulée.

### `fail_workflow` {#fail_workflow}

Fait échouer l'exécution. Le Server enregistre `WorkflowFailed`. Une
exécution qui a une demande d'annulation se ferme comme annulée, et une
exécution en [nettoyage après expiration](../features/cancel-and-terminate.md) se ferme comme
expirée. Un signal non livré ne diffère pas cette fermeture.

| Champ | Type | Obligatoire | Signification |
| --- | --- | --- | --- |
| `message` | chaîne | oui, sauf si `exception.message` est défini | Le message d'échec. |
| `exception_class` | chaîne, jusqu'à 255 caractères | non | La classe levée par votre code. |
| `exception_type` | chaîne | non | Un type d'échec indépendant du langage. |
| `non_retryable` | booléen | non | |
| `exception` | objet | non | Un échec structuré : `class`, `type`, `message` et d'autres membres. |
| `failed_step_sequence` | entier ≥ 1 | avec `failed_activity_execution_id` | L'étape d'activité dont l'échec non intercepté a fait échouer l'exécution. |
| `failed_activity_execution_id` | chaîne | avec `failed_step_sequence` | |
| `failure` | objet | non | `{"interruption": "timeout_cleanup"}` met fin au nettoyage après expiration d'une exécution. |

Les refus sont `422 invalid_workflow_failure`,
`422 invalid_activity_failure_identity`,
`422 invalid_workflow_failure_interruption`,
`409 timeout_cleanup_interruption_not_active` et
`409 timeout_cleanup_not_supported`.

### `continue_as_new` {#continue_as_new}

Ferme l'exécution et démarre l'exécution suivante du même identifiant de
workflow. Le Server enregistre `WorkflowContinuedAsNew` dans l'exécution qui
se ferme et `WorkflowStarted` dans la suivante, et y transfère le mémo, les
attributs de recherche, les liens vers les enfants et les signaux non
appliqués envoyés à l'identifiant de workflow. Consultez
[Continuer dans une nouvelle exécution](../features/continue-as-new.md).

| Champ | Type | Obligatoire | Signification |
| --- | --- | --- | --- |
| `arguments` | enveloppe de charge utile ou blob seul | non | Les arguments de l'exécution suivante. Absent ou `null`, conserve ceux de l'exécution actuelle. |
| `workflow_type` | chaîne, jusqu'à 255 caractères | non | Par défaut : le type de l'exécution. |
| `queue` | chaîne, jusqu'à 255 caractères | non | Par défaut : la file de l'exécution. |
| `target_build` | `inherited` ou `promoted` | non | Nécessite le protocole 1.21 et un enregistrement qui déclare `continue_as_new_target_build`. |

Un signal non livré diffère cette fermeture comme pour `complete_workflow`.
Les refus sont `422 invalid_target_build`, `422 unsupported_target_build`,
`409 promoted_build_unavailable` (réessayable),
`409 continue_as_new_run_not_current` et `409 run_sequence_exhausted`.
`payload_codec` est refusé avec `422 unsupported_request_field`.

## Groupes parallèles {#parallel-groups}

Un groupe parallèle est un ensemble de commandes feuilles que le code de
workflow attend ensemble, comme `all()` sur des activités.
`schedule_activity`, `start_timer`, `start_child_workflow` et
`open_condition_wait` peuvent être membres d'un groupe. Les champs suivants
décrivent l'appartenance. Chacun figure à plat sur la commande, et
`parallel_group_path` les répète sous forme de cadres, du plus extérieur au
plus intérieur :

| Champ | Type | Signification |
| --- | --- | --- |
| `parallel_group_id` | chaîne | `<prefix>:<base>:<size>`, décrit ci-dessous. |
| `parallel_group_kind` | `activity`, `timer`, `child`, `condition` ou `mixed` | Le type des membres, ou `mixed`. |
| `parallel_group_mode` | `all` ou `select` | `all` par défaut. |
| `parallel_group_base_sequence` | entier ≥ 1 | La séquence d'étape du premier membre du groupe. |
| `parallel_group_size` | entier, de 1 à 1000 | Le nombre de membres. |
| `parallel_group_index` | entier, de 0 à size − 1 | La position de ce membre. |
| `parallel_group_policy` | `propagate`, `cancel_remaining` ou `settle` | Politique d'échec facultative d'un groupe `all`. |
| `parallel_group_path` | tableau de cadres | Chaque groupe englobant, du plus extérieur au plus intérieur. Chaque cadre comporte les champs ci-dessus. |

Le préfixe de l'identifiant découle du mode et du type : `select-calls` pour
une sélection, `parallel-activities` pour des activités, `parallel-children`
pour des enfants, `parallel-timers` pour des temporisateurs, et
`parallel-calls` pour `mixed` et `condition`. Par exemple, trois activités aux
séquences 4 à 6 forment `parallel-activities:4:3` avec les index 0 à 2.

Le Server refuse un groupe avec `422 validation_failed`, sauf si :

- une commande qui porte un champ de groupe a des champs à plat complets et un
  `parallel_group_path` non vide ;
- chaque cadre est complet et valide, et le cadre le plus intérieur est égal
  aux champs à plat, politique comprise ;
- `parallel_group_base_sequence + parallel_group_index` est la séquence
  d'étape propre du membre dans chaque cadre, et un cadre imbriqué se situe à
  l'intérieur de son parent ;
- chaque membre d'un nouveau groupe se trouve dans la même finalisation. Une
  attente de condition rouverte avec un identifiant d'occurrence est la seule
  exception.

Un membre à la mauvaise séquence donne `409 parallel_sequence_mismatch`. Les
autres problèmes de forme donnent `422 development_parallel_group_unqualified`.
Les champs de groupe sur toute autre commande sont refusés.

Chaque événement de membre enregistre les champs à plat et le chemin. Un
groupe `all` donne à l'exécution sa tâche de workflow suivante une fois que
tous les membres se sont fermés, ou quand un membre échoue sous `propagate`.
Avec `cancel_remaining`, le premier échec annule les membres frères encore
ouverts (`ActivityCancelled`, `TimerCancelled`, `ConditionWaitCancelled`,
`ChildCancellationRequested`). Avec `settle`, le groupe attend chaque membre,
quelle que soit son issue. Combiner `cancel_remaining` avec
`cancellation_policy: "wait_cancellation_completed"` donne
`422 parallel_group_wait_cancellation_unqualified`.

Une politique nécessite la capacité `parallel_group_policies` du Server, qui
liste les politiques qu'il exécute, ainsi qu'un enregistrement de worker avec
la capacité à plat `parallel_group_policies` et l'entrée de manifeste
`{"supported": true, "version": 1, "policies": [...]}`. Une politique que
l'un des deux côtés ne prend pas en charge donne
`409 parallel_group_policy_not_supported` avec `unsupported_by` défini à
`server` ou `worker`.

## Sélections {#selections}

Une sélection est un groupe en mode `select` avec exactement deux membres :
le code de workflow prend celui qui se résout en premier. Son identifiant est
`select-calls:<base>:2`. Chaque membre porte aussi :

| Champ | Type | Signification |
| --- | --- | --- |
| `selection_member_key` | chaîne non vide ou entier ≥ 0 | La clé du membre. Les deux clés diffèrent. |
| `selection_member_index` | `0` ou `1` | La position du membre. |
| `selection_member_base_sequence` | entier | La première séquence d'étape du membre, à l'intérieur de la sélection. |
| `selection_member_size` | entier ≥ 1 | Le nombre d'étapes du membre : 1, ou la taille d'un groupe d'enfants. |
| `selection_member_kind` | `activity`, `child`, `timer`, `signal`, `condition` ou `group` | Le type du membre. |

Un membre constitué d'une seule commande a `selection_member_size: 1`, un
type qui correspond à la commande, et un chemin avec un seul cadre égal à ses
champs à plat. Un membre `group` est un groupe `all` d'enfants à l'intérieur
de la sélection : ses champs à plat décrivent le groupe d'enfants intérieur,
sans `selection_member_*`, et son chemin contient le cadre de la sélection et
le cadre du groupe d'enfants. Le `parallel_group_kind` de la sélection est
`mixed`, ou `signal` quand les deux membres sont des attentes de signal. Une
sélection ne porte pas de `parallel_group_policy`.

Le Server annonce les paires de membres qu'il accepte dans
`server_capabilities.selection_member_pairs`, une liste de listes à deux
éléments. Native Server accepte activité et temporisateur, enfant et signal,
enfant et condition, groupe et signal, groupe et condition, signal et signal,
enfant et temporisateur, groupe et temporisateur, et temporisateur et
condition, dans les deux ordres. Les deux membres arrivent dans la même
finalisation, le membre 0 en premier, et une finalisation contient au plus
une nouvelle sélection. Les temporisateurs et les attentes d'une sélection
nécessitent un délai d'expiration d'au moins 1 seconde. Les autres formes
donnent `422 development_selection_shape_unqualified`, et un membre à la
mauvaise séquence donne `409 selection_sequence_mismatch`. Une exécution qui
a une demande d'annulation refuse les nouveaux groupes et les nouvelles
sélections.

Quand un membre se ferme en premier, le Server enregistre `SelectionResolved`
avec les `member_key`, `member_index`, `operation_kind`,
`operation_identity` et `outcome` du gagnant, ainsi que le
`resolution_event_id` et le `resolution_event_type` de l'événement qui l'a
tranchée, et donne à l'exécution sa tâche de workflow suivante. Quand un
enfant ou un temporisateur se ferme alors qu'un membre condition ordonné par
réception est encore ouvert, il enregistre plutôt `SelectionCandidateReady`,
et le worker décide avec [`resolve_condition_wait`](#resolve_condition_wait).
Annulez le perdant avec
[`cancel_selection_operation`](#cancel_selection_operation).

`selection_handle` sur la finalisation indique l'état d'attente d'un membre
enfant ou groupe d'enfants. Il comporte exactement `selection_group_id`,
`operation_identity`, `member_base_sequence`, `member_size`,
`await_position` et `status` (`waiting` ou `resumed`), et le Server
enregistre `ChildWorkflowAwaited` avec lui. Un handle mal formé, un handle
`waiting` accompagné d'une commande terminale, ou un handle `resumed` sans
son enregistrement `waiting` donne `422 invalid_child_selection_await`.

## Appartenance à une portée d'annulation {#cancellation-scope-membership}

`cancellation_scope_id` place un `schedule_activity`, `start_timer`,
`start_child_workflow`, `open_signal_wait` ou `open_condition_wait` dans une
portée d'annulation que l'exécution a ouverte plus tôt. Sans lui, l'opération
appartient à la portée racine de l'exécution. Il nécessite le protocole 1.20
et un backend de portées installé ; le Server annonce
`server_capabilities.cancellation_scopes`.

Les refus sont des `409` avec `recorded: false` et la `reason`
`cancellation_scope_membership_unavailable` (avec `unavailable` qui nomme le
protocole ou la capacité manquant), `invalid_cancellation_scope_command` (le
champ sur toute autre commande), `operation_scope_not_recorded`,
`operation_scope_cancellation_prepared` ou
`operation_cancellation_delivery_reserved`. Un temporisateur de nettoyage
protégé dont le `cancellation_cleanup` ne correspond pas à la demande et à la
livraison enregistrées donne
`409 cancellation_scope_cleanup_authority_mismatch`.

L'identifiant de portée est enregistré sur les événements du membre :
`ActivityScheduled`, `TimerScheduled`, `ChildWorkflowScheduled`,
`ChildRunStarted`, `SignalWaitOpened` et `ConditionWaitOpened`.

### Routes des portées d'annulation {#cancellation-scope-routes}

Les portées sont ouvertes et leur annulation livrée par quatre routes sous
`POST /api/worker/workflow-tasks/{task_id}/cancellation-scopes/`, chacune avec
les `lease_owner`, `workflow_task_attempt` et `registration_token` de la
tâche. Elles nécessitent le protocole 1.20 ; sinon
`409 cancellation_scope_requires_protocol_1_20`.

| Route | Corps | Enregistre |
| --- | --- | --- |
| `open` | `sequence` (la séquence d'étape suivante), `parent_scope_id` facultatif (`root` par défaut) et `shield_parent` (booléen) | `CancellationScopeOpened`. La réponse porte le nouveau `scope_id`. Répéter la requête renvoie la portée enregistrée. |
| `prepare` | `scope_id`, `request_id`, `sequence`, `call_kind` (`activity`, `local_activity`, `timer`, `condition`, `signal`, `child`, `parallel` ou `selection_handle`), et en option `sequence_span` (1 par défaut), `operation_sequence` et `operation_sequence_span` | `CancellationScopeDeliveryPrepared`, avec les membres de la portée. |
| `deliver` | Les mêmes champs que `prepare` | `CancellationScopeDelivered`, et les annulations des membres : `ActivityCancelled`, `TimerCancelled`, `SignalWaitCancelled`, `ConditionWaitCancelled`, `ChildCancellationRequested`. Sans préparation, elle est refusée avec `cancellation_scope_delivery_not_prepared`. |
| `checkpoint` | Un corps de finalisation plus `checkpoint_id` (jusqu'à 255 caractères) et `start_sequence` | Applique les commandes sous la même réclamation, sans y mettre fin. Les attentes, les commandes terminales, `record_local_activity`, `cancel_selection_operation`, `request_scope_cancellation`, `signal_external_workflow`, `start_service_operation` et `start_child_workflow` avec `await: "started"` sont refusés. |

Une livraison qui attend qu'une activité accuse réception de son arrêt répond
avec `cancellation_scope_activity_stop_not_acknowledged` jusqu'à ce que le
worker d'activité appelle
`POST /api/worker/activity-tasks/{task_id}/acknowledge-cancellation` ou
signale son résultat.

## Pages associées {#related-pages}

- [Protocole worker](./worker-protocol.md) : interrogation, baux,
  finalisation et contexte de reprise de chaque tâche.
- [Référence des événements d'historique](./history-events.md) : chaque type
  d'événement et sa charge utile.
- [OpenAPI du protocole worker](/platform-protocol-specs/worker-protocol-api.openapi.yaml) :
  les schémas lisibles par machine des requêtes et des réponses.
