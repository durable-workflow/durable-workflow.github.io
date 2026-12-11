---
sidebar_position: 19
title: Délais d’expiration
description: Configurez les délais des workflows et activités et comprenez les échéances, les nouvelles tentatives et les limites du nettoyage.
---

# Délais d’expiration {#timeouts}

:::caution Bibliothèque Laravel embarquée

Cette page documente la bibliothèque Laravel embarquée (`durable-workflow/workflow`), qui est figée : elle reçoit les correctifs de sécurité, mais plus aucune nouvelle fonctionnalité. Les nouveaux projets utilisent le mode service ; consultez [Passer une application Laravel en mode service](/docs/laravel-adoption/).

:::

Les délais au niveau du workflow limitent sa durée autorisée. Ils ont deux portées :

- **Délai d’exécution global** : limite le temps réel cumulé de tous les runs d’une instance, y compris les transitions continue-as-new. L’échéance est calculée une seule fois au démarrage et conservée sans modification.
- **Délai d’un run** : limite un seul run. L’échéance est recalculée au début de chaque nouveau run, y compris après continue-as-new.

Les deux sont facultatifs et peuvent être combinés.

## Configuration {#configuration}

Configurez les délais avec `StartOptions` au démarrage du workflow :

```php
use Workflow\V2\StartOptions;
use Workflow\V2\WorkflowStub;

$workflow = WorkflowStub::make(MyWorkflow::class, 'order-123');

$workflow->start(
    $orderId,
    StartOptions::rejectDuplicate()
        ->withExecutionTimeout(7200)   // 2 hours across all runs
        ->withRunTimeout(3600),        // 1 hour per run
);
```

### Délai d’exécution global {#execution-timeout}

Le délai d’exécution global couvre toute l’instance du workflow. Avec continue-as-new, son échéance reste identique pour chaque run de la chaîne.

```php
StartOptions::rejectDuplicate()->withExecutionTimeout(86400); // 24 hours
```

La durée est stockée sur le modèle `WorkflowInstance` et l’échéance calculée est enregistrée sur chaque `WorkflowRun`.

### Délai d’une exécution {#run-timeout}

Le délai d’un run ne s’applique qu’à ce run. Lors d’un continue-as-new, le nouveau run reçoit une échéance calculée en ajoutant le délai configuré à l’heure actuelle.

```php
StartOptions::rejectDuplicate()->withRunTimeout(1800); // 30 minutes per run
```

### Validation {#validation}

Les délais doivent être d’au moins une seconde. Une valeur nulle ou négative déclenche une `LogicException` :

```php
// Throws LogicException: "Workflow v2 execution timeout must be at least 1 second."
StartOptions::rejectDuplicate()->withExecutionTimeout(0);
```

### Plan de contrôle {#control-plane}

Les délais peuvent aussi être définis lors d’un démarrage via le plan de contrôle :

```php
$controlPlane->start('my-app.order-workflow', 'order-123', [
    'execution_timeout_seconds' => 7200,
    'run_timeout_seconds' => 3600,
]);
```

La réponse `describe` inclut les durées et les échéances :

```php
$description = $controlPlane->describe('order-123');

$description['execution_timeout_seconds']; // 7200
$description['run']['run_timeout_seconds']; // 3600
$description['run']['execution_deadline_at']; // ISO 8601 timestamp
$description['run']['run_deadline_at'];       // ISO 8601 timestamp
```

### Waterline {#waterline}

Lorsque des délais sont configurés, la vue détaillée du run dans Waterline affiche les durées et les échéances calculées.

### Historique {#history}

Le payload de l’événement d’historique `WorkflowStarted` contient les durées et les échéances lorsqu’elles sont configurées :

```json
{
    "execution_timeout_seconds": 7200,
    "run_timeout_seconds": 3600,
    "execution_deadline_at": "2026-04-12T14:00:00+00:00",
    "run_deadline_at": "2026-04-12T13:00:00+00:00"
}
```

### Continue-as-new {#continue-as-new}

Lorsqu’un workflow utilise continue-as-new :

- L’**échéance d’exécution globale** est reprise sans modification du run précédent.
- La **durée du run** est conservée, mais son **échéance** est recalculée à partir de l’heure actuelle.

Le délai global est donc toujours mesuré depuis le démarrage d’origine, tandis que chaque nouveau run dispose de sa propre fenêtre de durée.

## Application des délais {#enforcement}

Les délais du workflow sont appliqués à deux endroits :

1. **Au démarrage d’une tâche de workflow** : chaque tâche vérifie `deadlineExpired()` avant d’exécuter le workflow. Si l’échéance est dépassée, le run est immédiatement déclaré expiré.
2. **Par le TaskWatchdog** : le watchdog recherche les runs non terminaux dont l’échéance globale ou de run est dépassée, sans tâche de workflow ouverte. Il crée et distribue une tâche signalant l’échéance dépassée. L’exécution suivante de cette tâche applique le délai.

À l’expiration d’un délai, le moteur :

- Annule toutes les tâches ouvertes, activités, timers et workflows, sauf la tâche courante
- Annule toutes les exécutions d’activité ouvertes avec des événements `ActivityCancelled`
- Annule tous les timers en attente avec des événements `TimerCancelled`
- Enregistre un `WorkflowFailure` avec `failure_category = timeout` et une `WorkflowTimeoutException`
- Enregistre un événement terminal `WorkflowTimedOut` dont `timeout_kind` vaut `execution_timeout` ou `run_timeout`
- Applique la politique de fermeture du parent aux workflows enfants ouverts
- Avertit les workflows parents si le run était un enfant

La ligne d’échec conserve `Workflow\V2\Exceptions\WorkflowTimeoutException` comme classe d’exception, avec `timeout_kind` et l’horodatage de l’échéance pour l’inspection par programme.

### État final et nettoyage après expiration {#timeout-outcome-and-cleanup}

Avec la politique par défaut d’expiration stricte : Une échéance de workflow ferme le run avec l’état `failed` et `closed_reason = timed_out`. `WorkflowTimedOut` est l’événement terminal. Le runtime enregistre `WorkflowTimeoutException` comme donnée d’échec. Il ne lève **pas** cette exception dans le corps du workflow et ne reprend pas son code pour le nettoyage. Les blocs `catch` et `finally`, ainsi que les compensations saga enregistrées, ne sont pas exécutés quand le moteur applique cette échéance.

Annuler l’exécution durable d’une activité n’annule pas un effet externe et ne prouve pas que son callback s’est arrêté. Utilisez des opérations idempotentes et une réconciliation gérée par l’application pour les effets qui ont peut-être déjà été validés.

Si le nettoyage doit suivre une échéance applicative, utilisez un timer durable plus court ou une attente avec délai qui permet au workflow d’exécuter la [compensation avant la fermeture](./sagas.md#deadline-driven-compensation). Réservez du temps aux nouvelles tentatives d’activité, à la planification des workers et au nettoyage avant l’échéance du run ou l’échéance globale. Le délai moteur reste le dernier recours. Un worker retardé peut atteindre cette limite avant la fin de la compensation.

Les commandes immédiates `cancel()` et `terminate()` ferment aussi le run sans fenêtre de nettoyage. L’opération coopérative distincte `requestCancellation()` peut accorder un nettoyage borné à un worker compatible tant que le run est actif. Un délai de workflow n’est pas automatiquement transformé en demande d’annulation coopérative, et un bouclier d’annulation ne prolonge aucune échéance globale ou de run. Voir [Annuler et terminer](./cancel-and-terminate.md) et [Annulation coopérative](../polyglot/cancellation.md).

## Nettoyage expérimental déclenché par une échéance {#timeout-cleanup}

**Expérimental.** Les workers de file intégrés prennent en charge cette option à partir de Workflow 2.29.0 ; les démarrages intégrés en mode poll la refusent. Le mode service la prend en charge à partir de Server natif 3.30.0 avec des workers compatibles, comme décrit ci-dessous. L’option est une surface `experimental` selon les [niveaux de stabilité](../compatibility.md#stability-levels), sans promesse de rétrocompatibilité pour l’instant. Les runs qui ne l’activent pas conservent le timeout strict par défaut décrit ci-dessus.

Avant d’activer l’option en mode intégré, installez Workflow 2.29.0 ou une version ultérieure, exécutez les migrations de l’application et déployez des workers de file intégrés compatibles. La nouvelle migration ajoute `workflow_runs.timeout_cleanup_work_deadline_at` ; elle n’active pas l’option sur les runs existants. Attendez la fin de la migration avant activation.

```bash
php artisan migrate
```

Réservez une partie finie du timeout strict existant au démarrage d’un run :

```php
use Workflow\V2\StartOptions;
use Workflow\V2\WorkflowStub;

WorkflowStub::make(MyWorkflow::class, 'order-123')->start(
    $orderId,
    StartOptions::rejectDuplicate()
        ->withExecutionTimeout(70)
        ->withTimeoutCleanup(10),
);
```

Chaînez `withTimeoutCleanup()` après `withExecutionTimeout()` ou `withRunTimeout()` ; l’appeler avant lève une exception, car aucun timeout strict n’est encore défini. `timeoutCleanupSeconds:` est l’alternative du constructeur. La réserve doit être de 1–86400 secondes, nécessite un timeout d’exécution ou de run et doit être inférieure à chaque timeout strict configuré. `null` conserve la politique par défaut.

Dans l’exemple, le travail ordinaire dispose de 60 secondes et le nettoyage peut utiliser les 10 dernières dans le plafond strict original de 70 secondes. La réserve n’ajoute jamais de temps après ce plafond. Si les deux échéances strictes s’appliquent, la première borne le nettoyage. Détection tardive, reprises, remplacement de worker et renouvellement de lease ne déplacent aucune échéance. Continue-as-new et redrive conservent la réserve admise et les horloges d’exécution originales ; chaque run dérive ses propres horloges.

Lorsqu’un worker constate l’échéance de travail, le run entre une fois en nettoyage et enregistre `WorkflowTimeoutCleanupStarted`. Si aucun worker ne la constate avant l’échéance stricte, cet événement n’est jamais écrit et le résultat `expired` n’a pas de `started_at`. À sa prochaine attente durable non résolue, le code compatible reçoit `WorkflowTimeoutCleanupRequested`, sous-type de `WorkflowCancellationRequestedException` avec `cause: timeout`. Traitez cette interruption pour exécuter les compensations de saga enregistrées ou le nettoyage protégé ; `compensate()` utilise son bouclier d’annulation. Ce bouclier ne prolonge pas le plafond strict. Voir [Sagas](./sagas.md#deadline-driven-compensation).

Le nettoyage a un `timeout_cleanup.outcome` distinct :

| Résultat | Signification |
|---|---|
| `completed` | Le code du workflow a renvoyé, ou relancé l’interruption de timeout, avant l’échéance de nettoyage. Cela ne prouve pas que le code de nettoyage a été exécuté. La valeur renvoyée ne devient pas le résultat métier. |
| `failed` | Le nettoyage a levé une autre exception ; `failure_id` relie son échec. |
| `expired` | Le plafond strict est arrivé avant la fin, y compris lorsqu’aucun worker n’a pu exécuter le nettoyage. |
| `preempted` | Un `cancel()` ou `terminate()` immédiat, ou une échéance stricte antérieure à l’échéance de nettoyage, a interrompu le nettoyage ; le résultat prioritaire reste terminal. |

`completed` ne prouve pas que le code de nettoyage a été exécuté, en mode intégré comme en mode service. L’interruption est livrée à la prochaine attente durable (activité, timer, enfant, signal, condition ou sélection) dont le résultat n’était pas déjà dans l’historique au début du nettoyage, jamais dans un effet de bord ni à l’intérieur de `cancellationShield()`. Si l’attente sur laquelle le workflow est bloqué était déjà résolue, par exemple un timer déclenché ou une activité terminée, le code du workflow peut renvoyer sans recevoir l’interruption, et le résultat reste `completed`. L’historique montre alors `WorkflowTimeoutCleanupStarted` sans `CooperativeCancellationDelivered` ensuite. Rendez idempotente la compensation qui doit toujours s’exécuter et exécutez-la sur tout chemin qui peut renvoyer après l’échéance de travail, par exemple en comparant l’heure du workflow à l’échéance admise pour le run, et pas seulement dans le gestionnaire d’interruption.

Un nettoyage terminé, échoué ou expiré laisse le statut métier `failed`, `closed_reason = timed_out` et `WorkflowTimedOut`. Une compensation réussie ne transforme pas le timeout en succès du workflow. Si le nettoyage se termine plus tôt, le run se ferme aussitôt, mais le message de timeout cite toujours l’heure de l’échéance stricte d’origine.

Lisez le résultat du nettoyage dans l’historique. Le payload `timeout_cleanup` de l’événement terminal `WorkflowTimedOut`, `WorkflowTerminated` ou `WorkflowCancelled`, également présent dans la sortie de `php artisan workflow:v2:history-export`, fait foi. À partir de Workflow 2.40.0, et sur Server natif 3.30.0 ou ultérieur, describe expose l’état enregistré sous `run.timeout_cleanup`, et le détail du run ainsi que l’observation bornée du run lue par Waterline l’exposent comme `timeout_cleanup` de premier niveau. Pendant le nettoyage, il indique `outcome: running` avec `cause: timeout`, le type de timeout, l’heure de détection et les échéances de travail et de nettoyage. Après la clôture, il indique le résultat terminal, avec `failure_id` pour `failed`. Le champ est omis si aucun nettoyage n’a été enregistré. Les vues en liste n’affichent pas encore l’état du nettoyage ; ouvrez donc le détail du run.

Des workers absents ou retardés ne garantissent pas l’effet externe du nettoyage ; gardez les compensations idempotentes et réconciliez les effets incertains dans l’application.

En mode intégré, les workers bridge ne peuvent pas acquérir un run ayant opté pour l’option ; l’acquisition renvoie `timeout_cleanup_not_supported` sans prendre le bail.

**Mode service.** Server natif 3.30.0 et versions ultérieures accepte `timeout_cleanup_seconds` sur les démarrages en mode service et les commandes `start_child_workflow`, avec les mêmes limites que l’allocation intégrée, et annonce `timeout_cleanup: {supported: true, version: 1}`. Il n’admet un démarrage ayant opté que si un worker actif de la file de tâches annonce la capacité. Sinon, il répond `422 timeout_cleanup_not_supported`, n’écrit rien et ne se replie jamais sur un simple timeout strict. Les workers dont l’annulation coopérative est activée annoncent la capacité à partir de PHP SDK 3.31.0 (3.32.0 pour la règle de marqueur plus stricte ci-dessous), Python SDK 2.24.0 et Rust SDK 4.25.0. Le code du workflow reçoit l’interruption d’annulation coopérative du SDK avec `cause: timeout`. Voir [Annulation coopérative](../polyglot/cancellation.md).

Pour les auteurs de SDK : un worker en mode service signale une interruption de nettoyage non interceptée ou relancée avec `fail_workflow.failure.interruption: "timeout_cleanup"`, et uniquement pour l’interruption qu’il a livrée pour la requête de timeout racine du run (sans requête parente ni scope). Tout le reste, y compris une interruption construite par l’application ou enveloppée, enregistre `failed`. Server n’accepte le marqueur que tant que la requête de timeout propre au moteur est active, et seulement depuis une acquisition qui a négocié `timeout_cleanup`. Workflow 2.42.0 énonce cette règle dans le [contrat portable](https://github.com/durable-workflow/workflow/blob/main/docs/architecture/timeout-cleanup.md).

**Files mixtes.** L’admission vérifie seulement qu’au moins un worker actif de la file de tâches annonce `timeout_cleanup` ; n’importe quel worker de la file peut acquérir le tour de nettoyage. Server refuse le marqueur d’un worker qui n’a pas annoncé la capacité, de sorte qu’une interruption qui s’y échappe est enregistrée comme `failed` ou `expired`. Mais un tel worker peut ne jamais livrer l’interruption : si son code de workflow retourne, le run enregistre le nettoyage comme `completed` alors qu’aucun nettoyage n’a eu lieu. Avant de démarrer des runs ayant opté sur une file, mettez à niveau tous ses workers vers un SDK compatible avec l’annulation coopérative activée.

## Bail d’une tâche de workflow {#workflow-task-lease}

Une tâche de workflow est un tour de traitement d’un worker qui relit l’historique validé et produit des commandes durables. Ce n’est pas le workflow entier. Attendre un temporisateur durable, une activité en file d’attente ou un signal durable ne conserve pas la même tâche pendant toute l’attente. Une tâche ultérieure reprend le run.

| Déploiement | Secondes par défaut | Réglage |
| --- | --- | --- |
| Laravel intégré | `300` | `DW_V2_WORKFLOW_TASK_LEASE_SECONDS` |
| Server | `60` | `DW_WORKFLOW_TASK_TIMEOUT` |

Le réglage intégré correspond à `workflows.v2.workflow_task_lease_seconds`. Au démarrage, Server applique son propre réglage à cette clé du package. Utilisez donc le réglage Server sur Server. Il s’agit d’une configuration du runtime, pas d’une option `StartOptions` ni d’un délai d’activité propre à un démarrage. Consultez [Publication de la configuration](../configuration/publishing-config.md#workflow-task-lease-v2) et la [référence de configuration Server](../polyglot/server-config-reference.md#worker-protocol-and-query-transport).

### Heartbeats et exécution {#workflow-task-heartbeats}

Les workers en mode service utilisent les heartbeats de tâche pour renouveler la réservation d’une tâche de workflow en cours. Server vérifie la tâche, la tentative et le propriétaire du bail. Un renouvellement confirmé utilise la durée effective du bail, sous réserve des limites applicables au nettoyage d’annulation. Il ne change ni les échéances d’origine du run et de l’exécution, ni les délais d’activité. Les heartbeats d’enregistrement maintiennent l’enregistrement à jour. Un enregistrement périmé peut invalider une réservation Server avant l’expiration du bail de tâche. Ces heartbeats ne renouvellent pas ce bail. Le heartbeat d’une activité en file d’attente indique sa progression et ne remplace pas le renouvellement d’une tâche de workflow.

Le code synchrone d’un workflow intégré ne peut pas renouveler périodiquement le bail lorsqu’il est bloqué. Gardez le code déterministe et court. Placez les longues opérations d’E/S ou de calcul dans des activités. Le bail n’est pas une limite stricte de durée du processus ou du calcul.

Les activités locales intégrées conservent la tâche de workflow qui les héberge. Leur `$this->heartbeat()` peut aussi renouveler son bail tant que la tentative d’activité d’origine et la réservation de la tâche de workflow restent valides.

### Expiration du bail {#workflow-task-lease-expiry}

Une réservation expirée et inachevée devient récupérable. Matching/watchdog ou la réparation efface cette réservation puis redistribue le travail afin qu’un worker compatible relise l’historique validé. Cela nécessite des processus de récupération actifs, une base de données disponible et un worker éligible. L’expiration ne tue pas l’ancien processus et ne garantit pas une redistribution immédiate. Sur Server, une réservation expirée ou remplacée ne peut pas envoyer de nouvelles commandes. Un renouvellement refusé doit être traité comme une perte d’autorité.

La réparation ne rouvre pas un run fermé, n’accorde pas de nouvelles tentatives métier et ne réinitialise pas les échéances d’origine. À l’inverse, `startToCloseTimeout` limite une tentative d’activité selon sa politique de nouvelle tentative enregistrée. Les délais de run et d’exécution limitent la durée de vie du workflow. Renouveler ou rejouer une tâche de workflow ne les prolonge pas.

## Délais des activités {#activity-timeouts}

Pour les activités distantes sur Native Server, consultez le [délai par tentative par défaut et le paramètre de namespace](../polyglot/activity-options.md#default-remote-activity-deadline).

Les délais d’activité limitent la durée autorisée de chaque activité. Ils ont quatre portées :

- **Schedule-to-start** : limite le temps entre la planification et la première attribution à un worker. S’applique lorsque l’activité est `Pending`.
- **Start-to-close** : limite le temps entre l’attribution à un worker et la fin attendue de l’activité. Repart à zéro pour chaque tentative.
- **Schedule-to-close** : limite le temps total entre planification et fin, toutes tentatives comprises. Son expiration est toujours terminale : une nouvelle tentative ne peut pas dépasser l’échéance globale.
- **Heartbeat** : limite l’intervalle entre heartbeats. Une activité longue qui appelle `$this->heartbeat()` doit le faire dans l’intervalle configuré, sinon elle est considérée comme ne répondant plus.

Tous sont facultatifs et peuvent être combinés. Configurez-les avec `ActivityOptions` lors de l’appel de l’activité :

```php
use function Workflow\V2\activity;
use Workflow\V2\Support\ActivityOptions;

$result = activity(
    LongRunningActivity::class,
    new ActivityOptions(
        scheduleToStartTimeout: 30,     // must be claimed within 30s
        startToCloseTimeout: 300,       // each attempt has 5 minutes
        scheduleToCloseTimeout: 600,    // total 10 minutes across all retries
        heartbeatTimeout: 15,           // heartbeat well before this 15-second window expires
        maxAttempts: 3,
    ),
    $input,
);
```

En mode service, le SDK PHP 3.9.0 et ultérieur accepte, en plus des secondes, une chaîne comme `'5 minutes'`, un `DateInterval` ou un `CarbonInterval` pour les délais des activités ainsi que pour les délais d’exécution global et d’une exécution des workflows enfants. Ces délais doivent être d’au moins une seconde. Consultez les [durées du SDK PHP](../polyglot/php.md#durations).

En mode service, fermer une tentative d’activité n’arrête pas de force le code applicatif du SDK. Le SDK Python 2.9.0 signale le refus au prochain heartbeat ; le code sans heartbeat peut s’exécuter jusqu’à son retour et le créneau physique du thread reste occupé jusqu’à sa sortie. Consultez les [refus de heartbeat et la sortie du callback en Python](../polyglot/python.md#heartbeat-refusals-and-callback-exit).

### Délai entre planification et démarrage {#schedule-to-start-timeout}

L’échéance est calculée à la planification de l’activité. Si aucun worker ne l’a réclamée à temps, `TaskWatchdog` applique le délai. S’il reste des tentatives, une nouvelle tâche est planifiée avec le recul enregistré et l’échéance schedule-to-start est recalculée depuis la disponibilité du nouvel essai. Chaque tentative reçoit une nouvelle fenêtre. Sans `scheduleToStartTimeout` configuré, l’échéance est effacée lors du nouvel essai. Une fois toutes les tentatives épuisées, un événement terminal `ActivityTimedOut` est enregistré et le workflow est réveillé.

### Délai entre démarrage et fin {#start-to-close-timeout}

L’échéance est calculée lorsqu’un worker réclame la tâche d’activité. Chaque tentative reçoit une nouvelle échéance start-to-close. Si l’activité ne finit pas à temps, la tentative courante est fermée. S’il reste des tentatives, l’exécution revient à `Pending` avec une échéance schedule-to-start réinitialisée, si configurée, pour que la nouvelle tâche n’expire pas immédiatement. Lorsque les tentatives sont épuisées, une expiration terminale est enregistrée.

### Délai entre planification et fin {#schedule-to-close-timeout}

L’échéance est calculée une seule fois à la planification et n’est jamais réinitialisée. À son expiration, l’activité échoue définitivement, même s’il reste des tentatives, car la durée totale autorisée est dépassée. Ce délai borne le coût global d’une activité instable qui pourrait sinon réessayer indéfiniment dans ses limites par tentative.

### Délai entre heartbeats {#heartbeat-timeout}

Pour une activité mise en file d’attente, la première échéance commence lorsque le moteur la réclame, avant la livraison de la tâche et l’exécution du code applicatif. Chaque heartbeat accepté fixe l’échéance à son horodatage enregistré par le moteur, plus le délai configuré. Il n’ajoute pas de temps à l’échéance précédente et n’ouvre pas une nouvelle fenêtre lorsque l’appelant reçoit la réponse. Prévoyez une marge pour la livraison, le travail borné, les pauses d’exécution, la latence des requêtes et les nouvelles tentatives de transport. Envoyez les heartbeats bien avant l’expiration de la fenêtre. Une tentative expirée ou remplacée ne retrouve pas son autorité en envoyant un heartbeat tardif. S’il reste des tentatives, une nouvelle est planifiée avec un délai schedule-to-start réinitialisé, s’il est configuré. Sinon, une expiration terminale est enregistrée.

Repousser l’échéance n’ajoute pas d’historique. Un heartbeat écrit un événement `ActivityHeartbeatRecorded` uniquement lorsque sa progression a changé, au plus une fois par intervalle d’enregistrement : vous pouvez donc en envoyer aussi souvent que ce délai l’exige. Voir [Heartbeats](./heartbeats.md).

```php
use Workflow\V2\Activity;

class LongRunningActivity extends Activity
{
    public function handle($input)
    {
        foreach ($items as $item) {
            $this->heartbeat(['processed' => $count]);
            // ... process item ...
        }
    }
}
```

### Application des délais {#enforcement-1}

Le `TaskWatchdog` applique les délais d’activité à chaque passage de la boucle worker. Il recherche les exécutions dont les colonnes d’échéance sont dépassées et délègue à `ActivityTimeoutEnforcer`. Chaque application enregistre :

- Un événement terminal `ActivityTimedOut` dont `timeout_kind` vaut `schedule_to_start`, `start_to_close`, `schedule_to_close` ou `heartbeat`
- Une ligne `WorkflowFailure` avec `failure_category = timeout` et `propagation_kind = timeout`
- Une tâche de reprise du workflow qui réveille le parent pour qu’il puisse observer l’échec

Waterline affiche la politique de nouvelles tentatives et tous les délais configurés dans la vue détaillée de l’activité. La chronologie indique le type de délai dans le message de l’événement d’expiration.

### Fonctions non encore prises en charge {#what-is-not-yet-covered}

Les fonctions suivantes sont prévues mais non encore implémentées :

- Politiques de nouvelles tentatives au niveau du workflow

### Limites structurelles {#structural-limits}

Le moteur applique des échecs typés pour les plafonds structurels de taille de payload, de nombre d’opérations en attente et de taille des métadonnées. Voir [Limites structurelles](../constraints/structural-limits.md) pour le contrat complet, la configuration et les catégories d’échec.
