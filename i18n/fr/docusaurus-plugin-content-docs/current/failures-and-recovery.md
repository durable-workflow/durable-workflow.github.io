---
sidebar_position: 11
title: Échecs et reprise
description: Diagnostiquer les échecs d’activité, les exceptions non réessayables, les délais d’exécution, le nettoyage d’annulation et les actions de reprise.
tags:
  - failures
  - recovery
  - operations
keywords:
  - échecs de workflow
  - exception non réessayable
  - reprise de workflow
---

# Échecs et reprise {#failures-and-recovery}

:::caution Bibliothèque Laravel embarquée

Certaines sections de cette page portent sur la bibliothèque Laravel embarquée (`durable-workflow/workflow`), qui est figée : elle reçoit les correctifs de sécurité, mais plus aucune nouvelle fonctionnalité. Les nouveaux projets utilisent le mode service ; consultez [Passer une application Laravel en mode service](/docs/laravel-adoption/).

:::

Avant d’analyser un échec, gardez à l’esprit le contrat d’exécution :

- les tâches de workflow reprennent en relisant l’historique validé
- les activités s’exécutent au moins une fois et peuvent être observées
  plusieurs fois
- l’expiration d’un bail et la redistribution sont des mécanismes normaux de
  reprise. Elles ne prouvent pas que le worker précédent n’a jamais produit
  l’effet externe

Consultez les
[garanties d’exécution et l’idempotence](./constraints/execution-guarantees.md)
pour connaître les règles précises des nouvelles tentatives, de la
redistribution et des résultats durables.

## Gérer les exceptions {#handling-exceptions}

`Workflow\V2\Activity` utilise `$tries = 1` par défaut : une seule tentative, sans nouvel essai automatique après une exception. Le premier échec de l’activité est transmis au workflow. Son code peut intercepter l’exception, comme ci-dessous ; sinon, l’exécution échoue et devient terminale.

Les nouvelles tentatives sont facultatives et doivent être configurées. Définissez `$tries` au-dessus de `1` pour en autoriser plusieurs, ou à `0` pour un nombre illimité, et choisissez une politique `backoff()`. Un échec réessayable est transmis au code du workflow seulement après épuisement du budget configuré de tentatives ou de temps. Un échec non réessayable ignore les tentatives restantes.

```php
use Exception;
use Workflow\V2\Activity;

class MyActivity extends Activity
{
    public int $tries = 1;

    public function handle(): void
    {
        throw new Exception();
    }
}
```

```php
use Exception;
use function Workflow\V2\activity;
use Workflow\V2\Workflow;

class MyWorkflow extends Workflow
{
    public function handle(): void
    {
        try {
            $result = activity(MyActivity::class);
        } catch (Exception) {
            // handle the exception here
        }
    }
}
```

## Exceptions non réessayables {#non-retryable-exceptions}

Certaines exceptions ne doivent pas déclencher de nouvelle tentative.
Lorsqu’une activité lève une exception non réessayable, le workflow marque
immédiatement l’activité comme ayant échoué et cesse de la réessayer.

```php
use Workflow\V2\Activity;
use Workflow\Exceptions\NonRetryableException;

class MyNonRetryableActivity extends Activity
{
    public function handle(): void
    {
        throw new NonRetryableException('This is a non-retryable error');
    }
}
```

Pour les workers Go, PHP, Python, Rust ou TypeScript en mode service, consultez [Classifier un échec dans plusieurs SDK](./polyglot/activity-options.md#portable-activity-failures).

## Procédure de reprise {#recovery-process}

Consultez d’abord l’état durable de l’exécution sélectionnée et la politique de nouvelles tentatives de l’activité. Avec l’unique tentative par défaut, un échec d’activité non géré a déjà rendu l’exécution terminale. Déployer une correction ou appeler `repair()` ne rouvre pas cette exécution échouée.

Corriger le code pendant que l’exécution d’origine attend n’est possible que si l’activité dispose encore d’une tentative admissible. Configurez `$tries` au-dessus de `1`, ou à `0` pour un nombre illimité, avec `backoff()` avant de planifier l’activité. Vous pouvez définir `ActivityOptions::$scheduleToCloseTimeout` pour borner la durée totale de l’activité, toutes tentatives comprises ; les échéances du workflow restent applicables. Consultez [Nouvelles tentatives](./configuration/options.md#retries), [Délai entre tentatives](./configuration/options.md#backoff) et [ActivityOptions](./configuration/options.md#activityoptions). La politique est figée lors de la planification ; un déploiement ultérieur n’étend pas les budgets de tentatives ou de temps d’une activité existante.

Pour une exécution qui attend encore une activité réessayable :

1. Consultez ses logs et recherchez les erreurs ou exceptions.
2. Identifiez la cause et corrigez le code.
3. Déployez la correction là où tournent les workers de la file.
4. Redémarrez ou remplacez progressivement les workers concernés afin qu’ils chargent le nouveau code et reprennent les tâches en sécurité.
5. Laissez un worker sain exécuter la prochaine tentative admissible. Réparation et redistribution peuvent rétablir un transport de tâches perdu ; elles n’accordent pas une tentative métier supplémentaire après la clôture de l’activité ou de l’exécution.
6. Vérifiez le résultat durable dans Waterline, l’export d’historique ou l’API Server. Une ligne de log d’un worker ne fait pas autorité.
7. Si l’activité échoue encore, vérifiez les budgets de tentatives et de temps restants avant de répéter la procédure.

Une exécution disposant d’une tentative d’activité admissible reste en attente et peut continuer après le succès du code corrigé, si ses budgets d’origine n’ont pas expiré. Cela ne garantit pas de corriger tout workflow sur place : un échec final d’activité non géré, un échec du code du workflow, une limite structurelle ou un délai de workflow dépassé peuvent rendre l’exécution terminale.

Pour une exécution échouée terminale, conservez son historique et rapprochez les effets externes avant de décider si l’application doit lancer un nouveau workflow. Rendez les opérations métier répétées idempotentes dans l’application. Si un échec d’activité non intercepté, un échec du code du workflow ou une limite structurelle a mis fin à l’exécution, vérifiez après le déploiement du correctif si vous pouvez la [relancer par redrive](#redrive). Le redrive reprend dans une nouvelle exécution qui réutilise les étapes terminées. Un échec du code du workflow nécessite un code corrigé et Workflow 2.19.0 ou ultérieur. Consultez [Relancer par redrive sur un code de workflow corrigé](#redrive-corrected-definition). Il n’y a ni nouvelle tentative automatique de tout le workflow ni réouverture d’une exécution terminale ; consultez [Nouvelles tentatives au niveau du workflow](#workflow-level-retry).

## Relancer une exécution échouée par redrive {#redrive}

Le redrive poursuit une exécution échouée dans une nouvelle exécution de la même instance de workflow. La nouvelle exécution réutilise les résultats enregistrés des étapes terminées avant l’échec et exécute à nouveau le reste du workflow. Utilisez-le après avoir corrigé la cause de l’échec, pour que le travail déjà terminé, comme un paiement ou un e-mail, ne soit pas répété.

L’exécution échouée reste fermée et inchangée. La nouvelle exécution, appelée successeur, reçoit le numéro d’exécution suivant et devient l’exécution courante de l’instance. Son `continued_from_run_id` désigne l’exécution échouée. Son événement `WorkflowStarted` enregistre `recovery_kind: redrive` et `resume_step_sequence`, l’étape où l’exécution reprend.

Cette section décrit le redrive dans Workflow 2.20.1 et les versions ultérieures. Les versions antérieures de Workflow, ainsi que le redrive du Server natif, acceptent moins d’exécutions. Voir [Versions antérieures et Server natif](#redrive-earlier-releases).

Le successeur rejoue le code du workflow depuis le début :

- Chaque appel d’activité terminé dans l’exécution échouée renvoie son résultat enregistré. L’activité ne s’exécute pas à nouveau.
- Un effet de bord ou un marqueur de version avant l’étape échouée est réutilisé dans l’ordre des étapes. L’effet de bord ne s’exécute pas à nouveau, et une vérification de version renvoie la version enregistrée.
- Un `timer()` déclenché avant l’étape échouée est enregistré dans le successeur comme déjà déclenché. Le successeur ne l’attend pas à nouveau.
- Un mémo ou un attribut de recherche sur lequel le code du workflow a fait un upsert avant l’étape échouée est réutilisé dans l’ordre des étapes, et le successeur garde les mêmes valeurs.
- Une attente de signal (`await('name')`) qui a reçu et appliqué son signal est réutilisée avec la valeur du signal. Le signal n’est pas remis à nouveau.
- Un update accepté, appliqué et terminé avant l’étape échouée est enregistré de nouveau à la même position. Le replay exécute le handler de l’update avec ses arguments enregistrés, si bien que l’état du workflow correspond. L’update n’est pas livré de nouveau. Un update rejeté, et un update que l’échec a fermé avant son exécution, sont laissés de côté.
- Dans Workflow 2.26 et les versions ultérieures, un appel de workflow enfant terminé avant l’étape échouée renvoie son résultat enregistré. L’enfant n’est pas redémarré. Le successeur enregistre les événements `ChildWorkflowScheduled`, `ChildRunStarted` et `ChildRunCompleted` de l’appel et conserve l’instance enfant, l’exécution enfant, l’identifiant de lien et l’identifiant d’appel d’origine, mais ne reçoit aucun lien enfant propre.
- `outbox()->sendReference()` et `inbox()->receive()` dans le code de workflow réutilisé renvoient le message que l’exécution échouée a envoyé ou consommé. Ils ne l’envoient ni ne le consomment de nouveau. Un receive rejoué dont l’appel d’origine n’a rien trouvé relit le stream.
- Dans Workflow 2.20.2 et les versions ultérieures, les messages entrants du stream encore en attente sur l’exécution échouée passent au successeur. Workflow 2.20.1 et les versions antérieures les laissaient sur l’exécution échouée, si bien que le successeur ne les recevait jamais ([workflow#1013](https://github.com/durable-workflow/workflow/issues/1013)).
- Si un échec d’activité a mis fin à l’exécution, l’appel d’activité échoué est planifié comme une nouvelle exécution d’activité, avec la politique de nouvelles tentatives du code du workflow. Ses tentatives repartent de zéro.
- Si l’exécution a échoué dans le code du workflow ou sur une limite structurelle, le successeur reprend à l’étape que le code du workflow n’a jamais atteinte.
- Tout ce qui suit l’étape échouée s’exécute comme dans une nouvelle exécution.
- Les mémos et attributs de recherche définis au démarrage de l’exécution passent au successeur, comme pour continue-as-new.
- Le successeur conserve l’échéance d’exécution de l’exécution échouée. Son délai d’exécution repart au moment du redrive.
- Chaque étape réutilisée porte `reused_from_run_id` et `reused_recorded_at`. Sur un événement d’update ou de signal réutilisé, les deux vont toujours de pair.
- Un successeur qui a réutilisé des étapes peut à son tour faire l’objet d’un redrive. Un payload de signal ou d’update réutilisé garde dans `workflow_run_id` l’exécution qui l’a enregistré en premier, `reused_from_run_id` désigne l’exécution d’où vient le redrive, et chaque étape réutilisée garde l’heure de sa première exécution, si bien qu’une chaîne de redrives réutilise chaque étape une seule fois.
- En mode embedded, `Workflow::now()` dans le successeur commence à l’heure de démarrage de l’exécution échouée. Le rejeu utilise `reused_recorded_at`, donc `Workflow::now()` après une étape réutilisée correspond à l’heure de l’exécution échouée. Après un appel de workflow enfant réutilisé, c’est l’heure à laquelle l’enfant s’est terminé la première fois. Une étape réutilisée par un second redrive garde l’heure de sa première exécution.

### Demander un redrive {#request-a-redrive}

En mode embedded, résolvez le contrat `Workflow\V2\Contracts\WorkflowControlPlane` depuis le conteneur Laravel et appelez `redrive()` avec l’identifiant de l’instance de workflow et celui de l’exécution échouée :

```php
use Workflow\V2\Contracts\WorkflowControlPlane;

$result = app(WorkflowControlPlane::class)->redrive($instanceId, $failedRunId, [
    'request_id' => 'incident-42',
]);

if ($result['accepted']) {
    $successorRunId = $result['workflow_run_id'];
} else {
    $reason = $result['reason'];
}
```

En mode service, envoyez `POST /api/workflows/{workflowId}/runs/{runId}/redrive` avec un `request_id` facultatif dans le corps. Les clients encapsulent la même route :

| Interface | Appel |
| --- | --- |
| CLI | `dw workflow:redrive <workflow-id> <run-id> --request-id <id>` |
| PHP SDK | `Client::redriveWorkflow($workflowId, $failedRunId, $requestId)` |
| Python SDK | `await client.redrive_workflow(workflow_id, failed_run_id, request_id=...)` ou `await handle.redrive()` |
| Rust SDK | `client.redrive_workflow_run(workflow_id, failed_run_id, request_id)` ou `handle.redrive(request_id)` |

Un redrive accepté renvoie l’identifiant d’exécution du successeur et `resume_step_sequence`. Un redrive refusé renvoie un `reason` et ne change rien. Un redrive d’une exécution déjà relancée renvoie le successeur existant au lieu d’en créer un autre. Passez un `request_id` pour qu’une requête renvoyée soit sûre. Un `request_id` déjà utilisé pour un autre redrive de la même instance est refusé avec `request_id_already_used`.

Les workers de service déclarent une empreinte de la définition du workflow. Le redrive la compare à l’empreinte enregistrée au démarrage de l’exécution. Dans le SDK Rust, appelez `Worker::set_workflow_definition_sources()` pour chaque workflow que vous voulez pouvoir relancer. Un workflow enregistré sans identité de source s’exécute toujours, mais le redrive le refuse.

### Relancer par redrive sur un code de workflow corrigé {#redrive-corrected-definition}

Quand une exécution a échoué parce que le code du workflow a levé une exception, le même code la lèverait à nouveau à la même étape. Le redrive la refuse donc avec `workflow_code_failure_requires_corrected_definition`. Déployez le correctif, puis demandez le redrive avec `allow_definition_change` :

```php
$result = app(WorkflowControlPlane::class)->redrive($instanceId, $failedRunId, [
    'request_id' => 'incident-42',
    'allow_definition_change' => true,
]);
```

Avant d’écrire quoi que ce soit, le redrive rejoue en mémoire les étapes terminées avec le nouveau code. Le nouveau code doit suivre les mêmes étapes dans le même ordre et atteindre l’étape où l’ancien code a échoué. Sinon, le redrive refuse avec `definition_incompatible_with_prefix`, et `definition_mismatch` indique la première étape qui diffère (`sequence`) ainsi qu’un `kind` tel que `step_shape` ou `version_range`. Si l’historique terminé dépasse le budget d’historique, le redrive refuse avec `definition_check_over_budget`.

Un changement accepté exécute le code corrigé et enregistre l’empreinte de la définition remplacée sous `definition_changed_from` dans le `WorkflowStarted` du successeur. Un redrive ultérieur sur la même définition n’en enregistre aucune.

`allow_definition_change` s’applique aux exécutions en mode embedded. Pour une exécution démarrée par un worker de service, le redrive refuse un changement de définition avec `definition_change_requires_replay_check`. Sans `allow_definition_change`, une définition modifiée est refusée avec `workflow_definition_unavailable_or_changed`.

### Quand une exécution échouée peut être relancée {#redrive-eligibility}

Le redrive accepte une exécution échouée lorsque toutes ces conditions sont réunies :

- L’exécution est l’exécution courante de l’instance.
- L’exécution a échoué parce qu’un échec d’activité a atteint le code du workflow sans y être intercepté, ou parce que le code du workflow a levé une exception ou qu’une limite structurelle l’a arrêtée. Une exécution qui a échoué sur un délai du workflow est refusée.
- Chaque étape avant l’étape échouée est une activité terminée, un effet de bord, un marqueur de version, un `timer()` déclenché, un upsert de mémo ou d’attribut de recherche, une attente de signal qui a reçu et appliqué son signal, un update accepté, appliqué et terminé avec les mêmes arguments ou, dans Workflow 2.26 et les versions ultérieures, un appel de workflow enfant terminé. Un update rejeté, et un update que l’échec a fermé avant son exécution, sont admis et laissés de côté. Les payloads d’activité, d’effet de bord, de signal, d’update et de résultat d’enfant doivent être stockés en ligne. Un payload placé dans le stockage externe des payloads est refusé.
- La définition du workflow correspond à l’empreinte enregistrée au démarrage de l’exécution, ou vous avez passé `allow_definition_change` et le code corrigé rejoue les étapes terminées. Un échec du code du workflow sur la même définition est refusé.
- L’échéance d’exécution n’est pas dépassée.
- L’exécution n’a ni workflow parent ni activités locales, et son entrée est stockée en ligne. Avant Workflow 2.26, elle n’a pas non plus de workflows enfants. Une exécution qui est elle-même un enfant ne fait jamais l’objet d’un redrive, car son parent a déjà enregistré le résultat de l’enfant.
- Chaque appel de workflow enfant avant l’étape échouée s’est terminé seul, hors d’un groupe parallèle ou d’une portée d’annulation, sans nouvelle tentative ni continue-as-new.
- Si un worker de service a démarré l’exécution, les étapes avant l’échec sont uniquement des activités, des effets de bord, des marqueurs de version et des minuteurs déclenchés. Les upserts de mémo et d’attribut de recherche, les attentes de signal, les updates appliqués et les appels de workflow enfant terminés sont refusés pour les exécutions de service.

Un refus indique la première règle non respectée :

| Motif | Signification |
| --- | --- |
| `run_not_failed` | L’exécution n’est pas dans l’état `failed`. |
| `source_run_not_current` | Une exécution plus récente de l’instance existe. |
| `unrecorded_failure_boundary` | L’échec de l’exécution n’a aucune étape enregistrée, par exemple un échec du code du workflow enregistré par une version antérieure à 2.19.0. |
| `workflow_code_failure_requires_corrected_definition` | Le code du workflow a levé une exception et la définition n’a pas changé, donc le même code la lèverait à nouveau. |
| `unsupported_history` | L’historique avant l’échec contient une étape que le redrive ne peut pas réutiliser, comme un minuteur annulé. Avant Workflow 2.26, tout workflow enfant. |
| `unsupported_open_child` | Un appel de workflow enfant avant l’échec ne s’est jamais fermé. Workflow 2.26 et versions ultérieures. |
| `unsupported_child_outcome` | Un workflow enfant avant l’échec a échoué, a été annulé ou a été arrêté de force. Workflow 2.26 et versions ultérieures. |
| `unsupported_child_workflow` | Un appel de workflow enfant se trouve dans un groupe parallèle ou une portée d’annulation, a fait l’objet d’une nouvelle tentative ou d’un continue-as-new, ou ses événements ne désignent pas un seul appel enfant. Workflow 2.26 et versions ultérieures. |
| `external_child_result_not_supported` | Le résultat d’un workflow enfant terminé se trouve dans le stockage externe des payloads. Workflow 2.26 et versions ultérieures. |
| `unavailable_child_result` | Le résultat d’un workflow enfant terminé ne peut pas être décodé. Workflow 2.26 et versions ultérieures. |
| `unsupported_local_activity` | L’historique contient une activité locale. |
| `unsupported_timer` | L’historique contient un délai de condition ou de signal, un minuteur de nettoyage d’annulation, ou un minuteur dans une portée d’annulation ou un groupe parallèle. |
| `incomplete_timer_step` | Il manque à une étape de minuteur son événement de planification ou de déclenchement. |
| `unsupported_signal_wait` | Une attente de signal a un délai, ou se trouve dans une portée d’annulation ou un groupe parallèle. |
| `unsupported_pending_signal` | L’exécution a reçu un signal qu’elle n’a jamais appliqué. |
| `incomplete_signal_step` | Il manque à une attente de signal sa réception ou son application, ou l’application n’a aucune valeur enregistrée. |
| `mismatched_signal_receipt` | Une réception de signal désigne une autre exécution, instance, commande ou attente, une même réception est appliquée à deux attentes, ou un événement de signal réutilisé n’a qu’un seul de `reused_from_run_id` et `reused_recorded_at`, ou désigne une autre source. |
| `unsupported_pending_update` | L’exécution a accepté un update qu’elle n’a jamais appliqué ni fermé. |
| `mismatched_update_history` | Les événements d’un update n’ont aucune des formes acceptées, désignent une autre exécution, un autre update, une autre commande ou un autre handler, changent les arguments entre l’acceptation et l’application, ou ont une paire `reused_from_run_id` et `reused_recorded_at` incomplète. |
| `incomplete_update_step` | La fin d’un update appliqué enregistre un échec ou n’a pas de résultat. |
| `invalid_step_sequence` | Une étape réutilisée n’a pas de numéro d’étape valide. |
| `duplicate_step_sequence` | Deux étapes réutilisées partagent le même numéro d’étape. |
| `external_activity_result_not_supported` | Un résultat d’activité terminée se trouve dans le stockage externe des payloads. |
| `external_side_effect_result_not_supported` | Un résultat d’effet de bord se trouve dans le stockage externe des payloads. |
| `external_signal_payload_not_supported` | Les arguments ou la valeur appliquée d’un signal se trouvent dans le stockage externe des payloads. Toute clé `external_storage` compte, même nulle. |
| `external_update_payload_not_supported` | Les arguments ou le résultat d’un update se trouvent dans le stockage externe des payloads. |
| `unavailable_update_payload` | Les arguments ou le résultat en ligne d’un update ne peuvent pas être décodés. |
| `missing_activity_result`, `unavailable_activity_result` | Un résultat d’activité terminée est absent ou ne peut pas être décodé. |
| `unsupported_visibility_metadata` | Le code du workflow a écrit un mémo ou un attribut de recherche à une étape que le successeur ne réutiliserait pas. |
| `unsupported_source_metadata` | L’exécution a été démarrée comme enfant d’un autre workflow. |
| `unsupported_source_link_or_payload` | L’exécution est liée comme enfant d’un autre workflow, ou son entrée se trouve dans le stockage externe des payloads. |
| `execution_deadline_elapsed` | L’échéance d’exécution est dépassée. |
| `workflow_definition_unavailable_or_changed` | L’empreinte de la définition est absente, ou diffère de celle enregistrée au démarrage sans que `allow_definition_change` ait été passé. |
| `definition_incompatible_with_prefix` | Le code corrigé ne peut pas rejouer les étapes terminées. `definition_mismatch` indique la première étape qui diffère. |
| `definition_check_over_budget` | L’historique terminé dépasse le budget d’historique autorisé par la vérification de relecture. |
| `definition_change_requires_replay_check` | Un worker de service a démarré l’exécution, donc le redrive ne peut pas vérifier une définition modifiée. |
| `service_redrive_history_not_qualified` | Un worker de service a démarré l’exécution, et les étapes avant l’échec comprennent un upsert de mémo, un upsert d’attribut de recherche, une attente de signal, un update appliqué ou un appel de workflow enfant terminé. Le redrive refuse ces étapes pour les exécutions de service jusqu’à pouvoir vérifier, pour chaque runtime de SDK, qu’il sait les rejouer. |
| `request_id_already_used` | Le `request_id` a déjà servi pour un autre redrive de l’instance. |
| `already_redriven` | Signalé par le détail d’exécution et `describe()` pour une exécution qui a déjà fait l’objet d’un redrive. Une demande de redrive pour cette exécution renvoie le successeur existant. |
| `invalid_request_id` | Le `request_id` dépasse 191 caractères. |
| `run_not_found`, `instance_not_found` | L’exécution ou l’instance n’existe pas dans l’espace de noms. |

Les autres motifs signalent un historique qui n’a pas la forme attendue : `invalid_history`, `events_after_failure`, `duplicate_start`, `missing_start`, `unexpected_start`, `missing_terminal_history`, `invalid_activity_sequence`, `activity_sequence_gap`, `missing_activity_type`, `activity_type_mismatch`, `duplicate_activity_completion`, `incomplete_activity_prefix` et `invalid_failed_step`. Exportez l’historique de l’exécution et examinez-le avant de choisir comment la reprendre.

Quand le redrive refuse une exécution, conservez son historique, rapprochez les effets externes et décidez si l’application doit lancer un nouveau workflow.

### Vérifier si une exécution peut être relancée {#redrive-check}

Dans Workflow 2.18.0 et les versions ultérieures, le détail d’exécution indique `can_redrive` et `redrive_blocked_reason`. Le détail de l’exécution sélectionnée de Waterline lit ces champs. `WorkflowControlPlane::describe()` indique les mêmes champs sous `actions`. Ils proviennent de la même vérification que celle appliquée par `redrive()`. Vous voyez ainsi, avant de le demander, si une exécution peut être relancée et pourquoi elle ne le peut pas.

Une exécution qui n’a pas échoué indique `run_not_failed`. Une exécution déjà relancée indique `already_redriven`. Pour une exécution en mode service, le rapport vérifie seulement qu’une empreinte a été enregistrée. `redrive()` la compare toujours à l’empreinte du worker. Le rapport n’exécute pas la vérification de relecture du code corrigé. Une définition modifiée affiche donc `workflow_definition_unavailable_or_changed` jusqu’à ce que vous demandiez le redrive avec `allow_definition_change`.

Dans Workflow 2.19.0 et les versions ultérieures, un successeur qui exécute du code corrigé indique l’empreinte remplacée sous `workflow_definition_changed_from` dans le détail d’exécution et sous `run.definition_changed_from` dans `describe()`.

Dans Workflow 2.20.0 et versions ultérieures, le détail d’exécution et `describe()` présentent le lien de redrive comme une lignée typée. `parents` du successeur et `continuedWorkflows` de l’exécution échouée l’indiquent avec `link_type: redrive` et `history_authority: typed_history`, en reprenant l’étape et l’heure du `WorkflowStarted` du successeur. Un lien que l’historique ne confirme pas apparaît une fois avec `history_authority: mutable_open_fallback` et `diagnostic_only: true`.

### Versions antérieures et Server natif {#redrive-earlier-releases}

Les versions de Workflow antérieures à 2.26.0 refusent tout workflow enfant dans l’historique avec `unsupported_history`. Elles ignorent `reused_recorded_at` sur les événements de workflow enfant, si bien qu’un successeur 2.26.0 qui a réutilisé un appel enfant peut y être rejoué avec un temps de workflow différent, et des échéances différentes, après l’appel. Elles refusent aussi de le relancer à nouveau par redrive. Dès qu’un tel successeur existe, gardez les workers en 2.26.0 ou ultérieur, ou vérifiez qu’aucun historique de ce type ne peut être rejoué, avant de revenir à une version antérieure.

Workflow 2.20.0 ne refuse rien de ce que 2.20.1 accepte. Dans 2.20.0, `outbox()->sendReference()` dans le code de workflow réutilisé envoie de nouveau, et un `inbox()->receive()` rejoué peut renvoyer d’autres messages ou aucun, ou consommer un message plus récent ([workflow#1010](https://github.com/durable-workflow/workflow/issues/1010)).

Workflow 2.19.0 refuse un update appliqué (`unsupported_history`). Il refuse aussi le redrive d’un successeur qui a réutilisé un update (`unsupported_history`) ou une attente de signal (`mismatched_signal_receipt`). Le détail d’exécution et `describe()` affichent les liens de redrive comme repli de diagnostic.

Workflow 2.18.0 réutilise les activités terminées, les effets de bord, les marqueurs de version et les minuteurs déclenchés. Il refuse un mémo ou un attribut de recherche sur lequel le code du workflow a fait un upsert (`unsupported_history`), une attente de signal (`unsupported_history`), une exécution qui a échoué dans le code du workflow (`unrecorded_failure_boundary`) et une définition modifiée (`workflow_definition_unavailable_or_changed`).

Les versions de Workflow antérieures à 2.18.0 acceptent un ensemble plus restreint d’exécutions. Chaque étape avant l’activité échouée doit être une activité terminée. Un effet de bord, un marqueur de version ou un minuteur dans cet historique est refusé avec `unsupported_history`, et tout mémo ou attribut de recherche est refusé avec `unsupported_visibility_metadata`. Le détail d’exécution et `describe()` n’indiquent ni `can_redrive` ni `redrive_blocked_reason`.

Les versions antérieures à 2.19.0 ignorent `reused_recorded_at` sur les étapes de signal, de mémo et d’attribut de recherche réutilisées. Une fois qu’un successeur de Workflow 2.19.0 ou ultérieur a réutilisé ces étapes, gardez des workers 2.19.0 ou ultérieurs, ou vérifiez qu’aucun historique de ce type ne peut être rejoué, avant de revenir en arrière. En mode embarqué, Workflow 2.19.0 rejoue, importe et reprend un successeur 2.20.0 qui a réutilisé un update ou une attente de signal enchaînée de la même façon que 2.20.0 ([preuve de qualification](https://github.com/durable-workflow/workflow/issues/864#issuecomment-6617902412)).

Depuis 3.7.0, le redrive du Server natif transmet au successeur les memos et attributs de recherche définis au démarrage, et `describe()` expose `can_redrive` et `redrive_blocked_reason` sous `actions`. Depuis 3.8.0, il réutilise aussi les effets de bord et marqueurs de version précédant l’étape échouée, avec leur payload original, `reused_from_run_id` et `reused_recorded_at`. Les versions natives 3.8.0–3.10.x conservent les chaînes d’horodatage réutilisées existantes, mais écrivent les nouvelles horloges de repli en secondes entières ; cela ne prouve pas l’égalité fractionnaire des horloges de relecture. Elles refusent les upserts de memo/attribut dans le workflow (`service_redrive_history_not_qualified`), les résultats d’effets de bord externes (`external_side_effect_result_not_supported`) et les temporisateurs déclenchés (`unsupported_history`). Server natif 3.11.0 accepte un temporisateur simple terminé avant l’activité échouée et écrit les horloges de repli avec la pleine précision à la milliseconde que stocke le serveur ([redrive natif des temporisateurs déclenchés](./polyglot/server-api-reference.md#native-redrive-timers)). Le suivi de précision/référence de Core et la parité native restante restent dans [server#980](https://github.com/durable-workflow/server/issues/980).

## Refus à l’entrée en mode service et récupération {#service-entry-recovery}

**Prise en charge publiée.** Server 2.9.9 et les SDK PHP 2.5.4, Python 2.6.2 et Rust 3.5.6 ont introduit les protections d’entrée et le comportement de routage et de récupération décrits ci-dessous. Ce sont les versions minimales pour ces fonctions. Installez les versions stables actuelles pour bénéficier des correctifs de sécurité.

Une incompatibilité à l’entrée est un refus de déploiement ou de relecture, avant l’exécution du code applicatif du workflow. Ce n’est ni une nouvelle tentative d’activité ni un échec métier terminal. Le worker signale `failure_reason = workflow_entry_arguments_mismatch`, et le Server conserve la tâche de workflow en échec avec `replay_blocked = true` au lieu de créer automatiquement une autre tentative. Son `replay_blocked_reason` générique est `worker_reported_replay_failure`. L’exécution reste non terminale et conserve son entrée enregistrée, son historique et ses échéances. Ce cas diffère d’une exception levée après l’entrée réussie dans le corps du workflow, qui peut toujours faire échouer l’exécution.

Ne procédez à la récupération qu’après avoir vérifié l’état durable réel :

1. Inspectez l’exécution sélectionnée avec `GET /api/workflows/{workflowId}/runs/{runId}/debug`. Confirmez que `latest_workflow_task_failure.reason` vaut `workflow_entry_arguments_mismatch` et que l’exécution d’origine est toujours ouverte. Cette procédure ne rouvre pas une exécution terminale.
2. Déployez du code acceptant les arguments positionnels ou l’entrée typée enregistrés. Préservez les identifiants de workflow et d’exécution, le namespace, la file, la compatibilité du build, l’historique et les échéances d’origine. Ne modifiez jamais l’entrée stockée et ne la remplacez pas par des valeurs par défaut de DTO.
3. Confirmez la disponibilité d’un worker éligible à l’aide du [routage des définitions](./polyglot/worker-compatibility-routing.md#definition-fingerprint-evolution). La réparation ne crée pas de worker et ne prouve pas la compatibilité de relecture.
4. Utilisez `POST /api/workflows/{workflowId}/runs/{runId}/repair` avec les identifiants opérateur autorisés et le namespace habituels. La route ciblant une exécution refuse une cible historique au lieu de réparer silencieusement une exécution plus récente. PHP expose aussi `Client::repairWorkflow($workflowId, $runId)` ; `repair_workflow(workflow_id)` en Python cible l’instance actuelle, et Rust n’a pas de méthode de commodité équivalente pour la réparation.
5. Vérifiez que la même exécution d’origine reprend avec son entrée enregistrée et son préfixe d’historique, puis enregistre une seule fois le résultat attendu. L’échéance d’origine reste applicable même si elle est déjà dépassée. Si le remplacement reste incompatible, inspectez le nouveau refus au lieu de répéter les demandes de réparation.

Les anciennes versions de Server peuvent stocker le motif spécifique du SDK sans le classer comme blocage de relecture. Le seul signalement de l’échec ne garantit donc pas l’absence de nouvelle tentative automatique. Utilisez la combinaison qualifiée de runtime et de SDK. Consultez [Versioning](./features/versioning.md#service-sdk-entry-safeguard) pour les limites propres à chaque langage et [Commandes de workflow](./polyglot/server-api-reference.md#workflow-commands) pour les routes authentifiées ciblant une exécution.

## Application des délais des workflows {#workflow-timeout-enforcement}

Avec `StartOptions::withExecutionTimeout()` ou
`StartOptions::withRunTimeout()`, le moteur enregistre une échéance sur
l’exécution. Le délai d’exécution logique couvre tout le workflow, y compris
les exécutions créées par continue-as-new. Le délai d’une exécution se
réinitialise à chaque nouvelle exécution.

Si l’échéance est dépassée au démarrage d’une tâche de workflow, l’exécution
est immédiatement fermée :

- Toutes les exécutions d’activité ouvertes, les temporisateurs et les tâches
  en attente sont annulés avec des événements d’historique typés
  (`ActivityCancelled`, `TimerCancelled`).
- Une ligne `WorkflowFailure` est enregistrée avec
  `failure_category = timeout` et `propagation_kind = timeout`.
- Un événement `WorkflowTimedOut` est enregistré avec `timeout_kind`
  égal à `execution_timeout` ou `run_timeout`.
- L’état devient `failed` avec `closed_reason = timed_out`.
- Les workflows parents qui attendent cet enfant sont informés.

Le watchdog des tâches recherche aussi les exécutions non terminales dont
l’échéance est dépassée et qui n’ont aucune tâche de workflow ouverte.
C’est notamment le cas d’une exécution qui attend une activité ou un
temporisateur. Il crée alors une tâche de workflow pour que l’exécuteur
détecte et applique le délai au passage suivant.

Waterline affiche `failure_category` dans une colonne **Catégorie** du
tableau des exceptions et dans les détails des échecs de la chronologie.
L’export d’historique inclut ce champ dans `failures[*]`.
La version v2 finale écrit cette classification au moment de l’échec.
Les lignes v1 importées qui ne peuvent pas être classées restent visibles
comme diagnostics non classés.

## Nouvelles tentatives d’activité {#activity-retries}

Pour un budget de tentatives partagé entre workflows et files, combinez les limites de réessai avec [l’admission Server et un breaker applicatif](./polyglot/task-queue-admission.md#retry-load-and-downstream-budgets). Premiers essais et réessais comptent ; l’exécution locale/embarquée a d’autres limites.

`Workflow\V2\Activity` utilise `$tries = 1` par défaut.
Un échec est donc transmis immédiatement au workflow, sauf si l’activité
autorise davantage de tentatives.

```php
use RuntimeException;
use Workflow\V2\Activity;

class ChargeCard extends Activity
{
    public int $tries = 3;

    public function backoff(): array
    {
        return [5, 30];
    }

    public function handle(): string
    {
        throw new RuntimeException('temporary gateway failure');
    }
}
```

Dans le code du workflow, bornez la durée totale de l’activité, y compris les attentes en file et entre les tentatives :

```php
use Workflow\V2\Support\ActivityOptions;
use function Workflow\V2\activity;

$result = activity(ChargeCard::class, new ActivityOptions(
    scheduleToCloseTimeout: 120,
));
```

Ces réglages autorisent au maximum trois tentatives, avec des pauses de 5 et 30 secondes, dans le délai schedule-to-close initial de 120 secondes. Une échéance du workflow plus proche reste applicable. N’activez les nouvelles tentatives que pour les opérations pouvant être répétées sans danger et protégez les effets externes par des mécanismes d’idempotence.

Lorsqu’une activité réessayable lève une exception avant d’avoir épuisé
`$tries`, le moteur ferme la ligne `activity_attempts` courante dans
l’état du runtime, remet la ligne `activity_executions` à `pending`,
enregistre un événement typé `ActivityRetryScheduled` pour la tentative
échouée et crée une nouvelle tâche durable. Son `available_at` est défini
par la politique `backoff()`. Le workflow continue d’attendre la même
exécution d’activité. Il ne reçoit l’exception qu’après l’échec de la
dernière tentative réessayable.

La tâche de nouvelle tentative contient `retry_of_task_id`,
`retry_after_attempt_id`, `retry_after_attempt` et
`retry_backoff_seconds` pour que Waterline explique sa planification.
Les détails de l’exécution sélectionnée reconstruisent d’abord les tentatives
échouées dans `activities[*].attempts` depuis l’historique typé des
activités. Ils affichent `ActivityRetryScheduled` dans la chronologie.
Les métriques exposent les activités en cours de nouvelle tentative via
`operator_metrics.activities.retrying`,
`operator_metrics.activities.failed_attempts` et
`operator_metrics.backlog.retrying_activities`.

`Workflow\Exceptions\NonRetryableExceptionContract` court-circuite
toujours cette politique : une exception non réessayable fait immédiatement
échouer l’exécution d’activité et reprend le workflow avec l’exception.

### Résolution du délai entre tentatives {#retry-delay-resolution}

Les valeurs de `backoff()` d’une activité sont des secondes entières. Les
intervalles de nouvelle tentative durables ont une résolution d’une seconde.
N’utilisez pas une fraction comme `0.1` pour demander une nouvelle tentative après
100 ms. Les API des SDK qui génèrent des intervalles à partir de valeurs
fractionnaires les arrondissent à la seconde entière supérieure. Les références
des SDK Python et Rust précisent les types de paramètres acceptés et leurs conversions.

Une nouvelle tentative peut commencer une fois le délai écoulé, mais la latence
de la file et la charge des workers peuvent la retarder davantage. Pour des tests
rapides, utilisez [une horloge contrôlée ou des cas bornés sans délai](./testing.md#keeping-delay-tests-fast).

### Identité de l’exécution d’activité et idempotence {#activity-execution-identity-and-idempotency}

Les nouvelles tentatives ne sont pas la seule raison d’observer plusieurs
fois la même activité logique. L’expiration du bail, la perte d’un worker,
un compte rendu tardif et la redistribution peuvent produire une autre
tentative ou un compte rendu périmé pour la même exécution durable.

- `activity_execution_id` identifie l’activité logique à travers les
  nouvelles tentatives et les redistributions. Utilisez-le comme clé
  d’idempotence par défaut pour les effets externes distants.
- `activity_attempt_id` identifie une tentative précise. Utilisez-le
  uniquement si un système externe doit distinguer les tentatives.
- Un compte rendu tardif de réussite ou d’échec provenant d’une tentative
  remplacée est un comportement normal de tentative périmée. Il ne prouve
  pas que le moteur a validé deux fois cette tentative.

Lors de l’analyse d’une terminaison tardive après expiration du bail :

- consultez Waterline, l’export d’historique ou l’API Server pour savoir quelle
  tentative a remporté la validation durable
- ne supposez pas qu’un compte rendu tardif rejeté signifie que l’effet
  externe n’a pas eu lieu
- vérifiez le système externe par sa clé d’idempotence avant de forcer une
  nouvelle tentative ou une réparation manuelle

Le choix le plus sûr consiste à rendre l’effet externe idempotent avec
`activity_execution_id`, puis à consulter le résultat durable pour savoir
si le moteur a accepté le compte rendu de cette tentative précise.

### Marqueurs d’échec non réessayable {#non-retryable-failure-markers}

Lorsqu’une activité ou un workflow lève une exception qui implémente
`Workflow\Exceptions\NonRetryableExceptionContract`, le moteur écrit
`non_retryable = true` dans la ligne `WorkflowFailure` et dans les
données de l’événement typé
(`ActivityFailed`, `WorkflowFailed`, `UpdateCompleted`).
Ce marqueur durable indique aux opérateurs, workers externes et outils que
l’échec est permanent. Réessayer la même opération ne permettra pas de réussir.

Le marqueur est présent dans toutes les interfaces de visibilité :

- **Lignes d’échec :** colonne booléenne
  `workflow_failures.non_retryable`.
- **Événements d’historique :** champ `non_retryable` dans les données
  de l’événement typé.
- **Instantanés des échecs :** `non_retryable` dans
  `FailureSnapshots::forRun()`.
- **Détails d’exécution :** `non_retryable` dans le tableau des exceptions.
- **Chronologie :** `non_retryable` dans les métadonnées des échecs.
- **Exports d’historique :** `non_retryable` dans `failures[*]`.
- **Waterline :** badge « non réessayable » à côté de la catégorie dans le
  tableau des exceptions et la chronologie.
- **Pont des workers externes :** les données de la commande `complete()`
  acceptent `non_retryable`. Les workers de workflow externes peuvent
  signaler ces échecs sans que le processus hôte ait à résoudre la classe
  de l’exception.

Pour les exceptions qui n’implémentent pas ce contrat, `non_retryable`
vaut `false` par défaut. La version v2 finale écrit le marqueur au moment
de l’échec. Déclarez donc le contrat avant l’écriture de l’échec lorsque les
opérateurs ou les SDK doivent distinguer les échecs permanents de ceux qui
peuvent être réessayés.

```php
use Workflow\Exceptions\NonRetryableExceptionContract;

class PaymentDeclinedException extends \RuntimeException implements NonRetryableExceptionContract
{
    // This failure will be marked as non-retryable in the durable record.
}
```

## Nouvelles tentatives au niveau du workflow {#workflow-level-retry}

Durable Workflow v2 ne prend **pas** en charge les nouvelles tentatives
automatiques au niveau du workflow. Lorsqu’une exécution échoue à cause d’une
exception non gérée, d’une limite structurelle ou d’un délai dépassé, elle est
terminale. Le moteur ne démarre pas automatiquement une nouvelle exécution
de la même instance de workflow.

Ce choix est délibéré :

- **Les activités ont déjà leurs politiques de nouvelles tentatives.**
  `$tries`, `backoff()` et les exceptions non réessayables traitent les
  échecs transitoires à la bonne granularité.
- **La relecture est le mécanisme de reprise du workflow.** Une erreur
  d’infrastructure transitoire, comme une erreur de base de données ou un
  crash de worker, entraîne la redistribution de la tâche durable.
  La relecture reprend depuis l’historique validé sans nouvelle exécution.
- **Continue-as-new convient aux workflows de longue durée.** Ceux qui ont
  besoin d’un état neuf ou d’une réduction de l’historique utilisent
  explicitement `continueAsNew()`.
- **La réparation reprend les exécutions bloquées.** La commande `repair()`
  et la réparation automatique dans la boucle des workers reprennent les
  exécutions dont le transport des tâches durables a été perdu.
- **Le redrive est une action explicite de l’opérateur.** Le [redrive](#redrive) poursuit une exécution échouée dans une nouvelle exécution uniquement à votre demande, et réutilise les résultats des activités terminées.

Si votre application a besoin de nouvelles tentatives au niveau du workflow,
modélisez-les explicitement :

```php
use function Workflow\V2\activity;
use Throwable;
use Workflow\V2\Workflow;

class RetryableWorkflow extends Workflow
{
    public function handle(string $orderId): void
    {
        try {
            activity(ProcessOrderActivity::class, $orderId);
        } catch (Throwable $e) {
            // Record the failure, then start a new workflow
            // for retry-at-workflow-level scenarios.
            activity(NotifyFailureActivity::class, $orderId, $e->getMessage());
        }
    }
}
```

## Limites des résumés de chronologie Core {#core-timeline-summary-bounds}

Workflow **2.12.0 ou ultérieur** limite le résumé dérivé complet de la chronologie à 65 535 octets UTF-8, libellés, ponctuation, marqueur ` [truncated]` et éventuel avis de récupération de callback compris. L’échec enregistré faisant autorité, son type initial et la décision de non-reprise restent intacts. Vérifiez le `composer.lock` réel du runtime récepteur. Le [reçu du paquet installé normalement](https://github.com/durable-workflow/workflow/issues/915#issuecomment-6372539577) vérifie les limites du résumé indépendamment des limites de rapport SDK.

La marge de rapport de 62 KiB des SDK ne corrige pas un ancien rédacteur de résumés Core. Un échec d’activité trop volumineux est enregistré de bout en bout ([.github#225](https://github.com/durable-workflow/.github/issues/225)) avec PHP SDK 3.5.0, Python SDK 2.11.0 ou Rust SDK 4.10.1 face à Server natif 3.5.0 ou Server PHP 2.11.3 ou ultérieur, et avec Workflow 2.13.0 ou ultérieur en mode embarqué. Le mode embarqué n’a pas de limite de requête : Workflow enregistre l’échec en entier, et le workflow le reçoit avec son type d’origine et son message complet. Un message qui dépasse la capacité `TEXT` de MySQL, ou qui contient un octet NUL, est conservé en entier dans la colonne additionnelle `message_full` ; `WorkflowFailure::message`, l’historique conservé et les exports d’historique renvoient le message complet, tandis que l’ancienne colonne `workflow_failures.message` et les listes d’échecs récents contiennent un aperçu borné et étiqueté. Workflow 2.12.0 borne le résumé de chronologie, 2.12.2 ajoute le stockage du message complet et la lecture sur PostgreSQL des messages contenant NUL, et 2.13.0 ajoute des lecteurs bornés pour les diagnostics de résultats refusés. Exécutez les migrations du paquet après la mise à niveau ; elles ajoutent la colonne sans remplir les lignes existantes. Server natif 3.5.0 enregistre un message d’échec de plus de 64 KiB que les versions précédentes refusaient avec `503 storage_unavailable` sur MySQL et MariaDB : sa ligne d’échec garde un aperçu étiqueté, et l’historique conservé porte l’échec complet. Waterline 2.16.0 signale chaque message raccourci dans le détail de l’exécution. La [réparation datetime fondée sur l’historique](./features/search-attributes.md#repair-datetime-search-attributes) exige aussi Workflow 2.12.0 ou ultérieur réellement installé. Elle répare des lignes de recherche dérivées, pas des écritures de chronologie échouées ni un historique faisant autorité manquant.

## Limites des rapports d’échec PHP en mode service {#php-failure-report-limits}

Le SDK PHP **3.5.0 ou ultérieur** borne les rapports d’échec sortants en mode service à des messages UTF-8 de 62 KiB, des piles de 128 KiB, 64 KiB de métadonnées facultatives combinées et un corps complet encodé de 1 MiB, marqueurs compris. Les limites de transport connues plus basses s’appliquent. Le [guide des rapports PHP](./polyglot/php.md#bounded-failure-reports) explique la configuration, les diagnostics d’omission, la sémantique de nouvelle tentative conservée et l’égalité entre première exécution locale et relecture à froid. Ces limites concernent les rapports du SDK. L’enregistrement embarqué et le stockage des résumés du Core gardent leurs contrats distincts.

## Limites des rapports d’échec Python en mode service {#python-failure-report-limits}

Le SDK Python **2.11.0 ou ultérieur** borne les rapports d’échec sortants en mode service à des messages UTF-8 de 62 KiB, des piles de 128 KiB, 64 KiB de métadonnées facultatives combinées et un corps complet encodé de 1 MiB, marqueurs compris. Les limites de transport connues plus basses s’appliquent. Le [guide des rapports Python](./polyglot/python.md#bounded-failure-reports) explique la configuration, les diagnostics d’omission, la sémantique de nouvelle tentative conservée et l’égalité entre première exécution locale et relecture à froid. Ces limites concernent les rapports du SDK. L’enregistrement embarqué et le stockage des résumés du Core gardent leurs contrats distincts.

## Limites des rapports d’échec Rust en mode service {#rust-failure-report-limits}

Pour les workers de service exécutant réellement Rust SDK **4.10.1 ou ultérieur**, le message sortant atteint au plus 62 KiB UTF-8 avec marqueur, le stack 128 KiB si pris en charge, les métadonnées facultatives sérialisées combinées 64 KiB et le corps encodé complet 1 MiB ou une limite de transport connue plus basse. Type, retry et identité restent intacts ; une enveloppe obligatoire impossible est refusée. Le [guide Rust](./polyglot/rust.md#bounded-failure-reports) explique marqueurs, details Avro entiers et résultats locaux. Cela ne qualifie pas anciens SDK, mode embedded ou correction séparée du stockage des résumés Core.

## Chaînes de causes des échecs d’activité {#activity-failure-cause-chains}

Un échec d’activité distante peut porter une chaîne de causes : une liste ordonnée de huit causes portables au plus, chacune avec un `type` et un `message` définis par l’application, la cause immédiate en premier. Par exemple, `ledger.limit_exceeded` peut indiquer qu’il a été causé par `ledger.storage_busy`, lui-même causé par `ledger.connection_reset`. Le code de workflow de chaque SDK lit la même liste, et elle est conservée lors de l’export, de l’import et du replay à froid.

Les causes sont descriptives. Le type, le message, les détails et l’indicateur non réessayable de premier niveau sont signalés comme avant, et eux seuls décident des nouvelles tentatives. Ajouter le type d’une cause à `non_retryable_error_types` n’a aucun effet. Seuls les types et les messages sont envoyés, jamais les noms de classe, les traces de pile ni les emplacements dans le code source.

Les chaînes de causes nécessitent le Server natif **3.54.0 ou ultérieur** avec `DW_ACTIVITY_FAILURE_CAUSES_ENABLED=true`. Le réglage est désactivé par défaut, accepte `true`, `false`, `1` ou `0`, et toute autre valeur empêche le démarrage. Tant qu’il est désactivé, le Server ignore une liste de causes et n’annonce rien, donc les producteurs n’en envoient pas. Ces versions des SDK envoient et lisent les causes :

| SDK | Version | Producteur | Lecteur |
| --- | --- | --- | --- |
| Go | v1.0.0 et ultérieures | [`dw.FailureCause`](./polyglot/go.md#activity-failure-causes) | `ActivityError.Causes` |
| PHP | 3.53.0 et ultérieures | [`FailureCause`](./polyglot/php.md#activity-failure-causes) | `ActivityFailed::causes()` |
| Python | 2.45.0 et ultérieures | [`FailureCause`](./polyglot/python.md#activity-failure-causes) | `ActivityFailed.causes` |
| Rust | 5.13.0 et ultérieures | [`FailureCause`](./polyglot/rust.md#activity-failure-causes) | `ActivityFailure::causes()` |

### Déployer les chaînes de causes {#cause-chain-rollout}

Une exécution qui conserve une chaîne de causes n’est confiée qu’aux workers de workflow capables de la lire. Ces workers enregistrent la capacité `activity_failure_cause_chain_reader`. Déployez dans cet ordre :

1. Mettez à niveau chaque worker de workflow de la file vers l’une des versions de SDK ci-dessus, afin que chacun s’enregistre comme lecteur.
2. Définissez `DW_ACTIVITY_FAILURE_CAUSES_ENABLED=true` et redémarrez le Server.
3. Publiez le code d’activité qui chaîne les causes.

Tant que le réglage est activé, le Server annonce la capacité `activity_failure_cause_chain`, et les workers d’activité n’envoient des causes que lorsqu’ils la voient. Une liste qui dépasse les limites est refusée avec `422 invalid_activity_failure_causes`. Une file qui compte encore un worker de workflow sans la capacité de lecteur la refuse avec `409 activity_failure_causes_reader_unavailable`. Aucun de ces refus n’enregistre l’échec. Les SDK signalent alors le même échec une fois de plus sans causes, de sorte que le résultat et les nouvelles tentatives de l’activité ne changent pas.

Désactiver le réglage plus tard arrête les nouvelles chaînes de causes, mais conserve celles déjà enregistrées. Une exécution qui conserve une chaîne ne va toujours qu’aux workers lecteurs : tâches de workflow, pages d’historique, requêtes et validation des mises à jour. Un worker non lecteur ne la reçoit jamais.

### Exporter une exécution avec causes {#cause-chain-export}

Une exécution qui conserve une chaîne de causes ne s’exporte que dans l’enveloppe d’historique portable, `GET /api/workflows/{workflow_id}/runs/{run_id}/history/export?schema=durable-workflow.portable.history-export&schema_version=1`. Sa somme de contrôle d’intégrité couvre le texte des causes. L’appel d’export portable de chaque SDK la demande et la vérifie, et les replayers des SDK l’acceptent. Un export de bundle ordinaire d’une telle exécution est refusé avec `409 history_export_portable_envelope_required`, si bien qu’une cause n’est jamais perdue en silence. Le Server importe l’enveloppe avec `POST /api/workflows/import/history` uniquement tant que le réglage est activé.

Le [contrat du Server](https://github.com/durable-workflow/server/blob/main/docs/contracts/activity-failure-cause-chain.md) donne les limites exactes, les règles de refus et le format de l’enveloppe.

## Guides associés {#related-guides}

- Les [garanties d’exécution et l’idempotence](./constraints/execution-guarantees.md)
  décrivent le contrat de relecture, de nouvelles tentatives, d’expiration
  des baux et de redistribution qui régit chaque procédure de reprise.
- La [supervision](./monitoring.md) explique où Waterline, l’export d’historique,
  les logs des workers et la télémétrie du runtime exposent les faits
  nécessaires au diagnostic.
