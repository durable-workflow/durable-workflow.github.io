---
sidebar_position: 9
title: SDK PHP
tags:
  - php
  - sdk
  - workers
  - polyglot
keywords:
  - sample-app
  - SDK PHP Durable Workflow
  - worker PHP distant
  - client PHP serveur autonome
---

# SDK PHP {#php-sdk}

Ce SDK officiel est indépendant du
framework. Il fournit le client du plan de contrôle, l’authentification, le
transport, le codec public de données utiles, le gestionnaire de relecture et
le cycle de vie du worker distant géré, sans nécessiter Laravel.

## Essayer l’application d’exemple {#try-the-sample-app}

Dans l’application d’exemple, [`php-laravel`](https://github.com/durable-workflow/sample-app/tree/main/apps/php-laravel) est une
application Laravel standard qui exécute son workflow avec le SDK PHP en mode
service. Clonez l’application d’exemple ou
[ouvrez-la dans GitHub Codespaces](https://codespaces.new/durable-workflow/sample-app?quickstart=1&ref=main)
et exécutez :

<!-- docs-example id="sdk.php.sample-app-php-laravel" -->
```bash
scripts/dev php-laravel
```

La commande démarre un Server et Waterline en local, puis l’application et son
worker. Le README de l’application indique les fichiers à lire en premier, et
`scripts/dev test php-laravel` exécute contre elle le scénario commun d’approbation
de commande.

Le démarrage rapide et la référence d’API gérés par le paquet, ci-dessous,
restent le parcours direct pour ajouter le SDK à un projet existant sans
application d’exemple.

Pour l’intégration pas à pas, les parcours des frameworks, les tests, le
déploiement et le dépannage, consultez le
[portail de développement PHP](https://php.durable-workflow.com/).
Pour les signatures exactes de constructeurs, types de retour et classes
d’exception, utilisez sa [référence d’API générée](https://php.durable-workflow.com/api/)
distincte. Le [contrat lisible par machine](https://php.durable-workflow.com/quickstart-contract.json)
du portail identifie le paquet, les formes de runtime, les rôles des identifiants,
les fichiers source livrés, le résultat attendu et le test sur artefacts
publiés comme un seul parcours testé.

Les exemples ci-dessous utilisent le même SDK avec
des valeurs locales auto-hébergées.

Vous faites migrer une application depuis la bibliothèque Laravel embarquée
(`durable-workflow/workflow`) ou Workflow v1 ? Suivez
[Passer une application Laravel en mode service](/docs/laravel-adoption/).

## Prérequis {#requirements}

- PHP 8.1 ou ultérieur pour le SDK indépendant du framework
- Pour le pont Laravel en mode service à partir du SDK PHP 3.51.0 : PHP 8.2 ou
  ultérieur et Laravel 12.77.0 ou ultérieur en 12.x, ou Laravel 13.46.0 ou ultérieur
  en 13.x avec PHP 8.3 ou ultérieur
- Un [Server auto-hébergé](/docs/polyglot/server/) accessible

## Installation {#install}

Installez le SDK PHP actuellement publié. La dépendance exacte ci-dessous est
générée à partir de la référence des artefacts publiés actualisée depuis le
registre. Composer enregistre le paquet résolu dans `composer.lock` :

<!-- docs-example id="php.sdk.install" -->
```bash
composer require %%artifact.publishedPhpSdkComposerPackage%%
```

Le SDK utilise le paquet Composer officiel `apache/avro` pour l’enveloppe
publique de données utiles. Ses dépendances de production excluent Laravel,
Illuminate, `durable-workflow/workflow` et `durable-workflow/server`.

Depuis la 3.61.0, le décodeur Avro binaire applique les limites que partagent
tous les SDK Durable Workflow. Un payload se décode en 1 048 576 valeurs au
plus, chaque valeur et chaque clé de map comptant une fois ; au-delà, il est
refusé avec `avro_value_limit_exceeded`. Un bloc de tableau ou de map qui
déclare plus d’éléments qu’il ne reste d’octets dans le payload est refusé avec
`avro_block_count_exceeds_input` avant toute allocation, et l’imbrication reste
plafonnée à 1 024 niveaux. Chaque refus est une `CodecException` dont le
message commence par son code. `new AvroPayloadCodec(maxValues: ..., maxDepth: ...)`,
passé comme `Client(codec: ...)`, fixe les limites. `maxDepth` ne peut qu’abaisser
le plafond d’imbrication, par exemple à 64, et une limite plus basse refuse
aussi les payloads déjà enregistrés dans les historiques de workflow.

## Démarrer et inspecter un workflow {#start-and-inspect-a-workflow}

Le démarrage rapide du SDK crée un projet Composer vierge, définit un workflow
et une activité avec des attributs, démarre le worker, lance un workflow unique
et attend son résultat. Les mêmes fichiers `bootstrap.php`, `worker.php`
et `client.php` livrés sont installés depuis le paquet et exécutés par le
test protégé sur artefacts publiés. Cette page n’entretient donc pas un
deuxième exemplaire du code.

Choisissez uniquement la valeur de connexion au runtime :

| Runtime | Valeur transmise à `Client` | Comportement du chemin des requêtes SDK |
| --- | --- | --- |
| Server auto-hébergé | Origine seule, comme `http://localhost:8080` | Ajoute un segment `/api`. L’appelant ne doit pas ajouter `/api`. |

Ouvrez le [parcours PHP testé](https://php.durable-workflow.com/) pour les
commandes exactes et le code visible. Les opérations client lisent
`DURABLE_WORKFLOW_CLIENT_TOKEN`. L’interrogation du worker lit
`DURABLE_WORKFLOW_WORKER_TOKEN`. Le guide garde ces identifiants dans des
processus séparés sans afficher ni committer leur valeur.

`Worker::register()` découvre les gestionnaires `#[Workflow]` et
`#[Activity]` dans le même fichier source. Le guide décrit aussi
l’alternative `registerWorkflow()`/`registerActivity()` pour le code
fondé directement sur des callables. L’amorçage évite à l’utilisateur de
sélectionner le chemin de l’autoloader lorsque les fichiers livrés s’exécutent
dans un projet autonome, un checkout SDK, un paquet installé ou un environnement
de test/conteneur qui les place à côté de son répertoire Composer `vendor/`.

`WorkflowHandle` suit l’exécution courante après une continuation avec une
nouvelle exécution. Utilisez ses méthodes ciblant une exécution sélectionnée
si une opération doit rester protégée par l’identité d’une seule exécution.

## Cycle de vie, mises à jour, planifications et visibilité {#lifecycle-updates-schedules-and-visibility}

Le client public actuel dépasse la seule gestion du résultat d’une exécution :

- `WorkflowHandle` expose `describe`, `result`, `signal`, `query`,
  `cancel` et `terminate`, avec des variantes ciblant une exécution
  sélectionnée pour les opérations qui doivent être limitées à celle-ci.
- `Client` expose `listWorkflows` avec filtrage et pagination Server,
  `workflowHistory`, `updateWorkflow`, `cancelWorkflow` et `terminateWorkflow`.
- `requestCancellation()` demande un nettoyage borné aux workers coopératifs.
  Les méthodes existantes `cancel()` et `cancelWorkflow()` ferment
  immédiatement l’exécution. L’[annulation coopérative](/docs/polyglot/cancellation)
  définit le contrat d’écriture et de reprise. Le code du workflow annule une
  partie de lui-même avec une
  [portée d’annulation](/docs/polyglot/cancellation#cancellation-scopes).
- Les méthodes de planification couvrent la création, description, liste,
  modification, pause, reprise, déclenchement, rattrapage et suppression.
- La visibilité d’exploitation inclut `listNamespaces`, `listWorkers` et
  `listTaskQueues`, avec les méthodes de description correspondantes.

Les workers distants enregistrent les gestionnaires de workflows, activités,
requêtes de lecture et mises à jour via `registerWorkflow`,
`registerActivity`, `registerQuery` et `registerUpdate`.
La [référence d’API générée du SDK PHP](https://php.durable-workflow.com/api/)
donne tous les paramètres et types de retour.

## Validateurs de mise à jour {#update-validators}

À partir du PHP SDK 3.32.0, un workflow peut refuser une mise à jour avant qu’elle soit acceptée. Placez `#[UpdateValidator]` sur une méthode de la classe du workflow, à côté de son handler `#[Update]`. La forme de bas niveau est `Worker::registerUpdateValidator($workflowType, $updateName, $callable)`, appelée après `registerUpdate()`.

```php
use DurableWorkflow\Attribute\Update;
use DurableWorkflow\Attribute\UpdateValidator;
use DurableWorkflow\Worker\QueryContext;

final class OrderWorkflow
{
    #[Update('approve')]
    public function approve(QueryContext $context, int $amount): int
    {
        return $amount;
    }

    #[UpdateValidator('approve')]
    public function validateApprove(QueryContext $context, int $amount): void
    {
        if ($amount <= 0) {
            throw new \DomainException('The amount must be positive.');
        }
    }
}
```

Le validateur reçoit un `QueryContext` contenant l’historique validé de l’exécution, suivi des arguments de la mise à jour. Le worker annonce le validateur au Server et interroge ensemble les tâches de workflow et de validation de mise à jour. L’enregistrement est refusé avec `update_validation_tasks_unavailable` lorsque le Server n’annonce pas la validation synchrone des mises à jour. Pour chaque tâche de validation, le worker n’exécute que le validateur :

- S’il retourne normalement, il approuve la mise à jour et le Server l’accepte.
- S’il lève une exception ou retourne `false`, il la rejette avec `update_validator_rejected`, le message et la classe de l’exception, ainsi que les erreurs de champ d’une méthode `errors()` de l’exception. La mise à jour n’est jamais acceptée et son handler ne s’exécute jamais. Le Server n’enregistre le rejet que sous la forme d’un événement d’audit `UpdateRejected`.
- Toute tentative de planifier un travail durable est refusée avec `UpdateValidatorCommandRefused`, ce qui rejette la mise à jour.

Côté client, `updateWorkflow()` lève `UpdateFailed`. `rejectedByValidator()` identifie un rejet du validateur et `validationErrors()` retourne ses erreurs de champ. `validationFailed()` est vrai lorsque le Server n’a pas pu obtenir de décision à temps ; rien n’a été accepté, réessayez donc avec le même identifiant de requête.

Les validateurs ne s’exécutent jamais pendant la relecture. Chaque validation ne voit que l’historique validé avant sa propre tâche ; deux validations simultanées peuvent donc toutes deux réussir un contrôle qu’une seule devrait réussir. Un worker avec validateurs n’utilise pas les interrogations de workflow transportées. Les intercepteurs du worker enveloppent les tâches de validation de mise à jour via `executeUpdateValidation()` ; ils voient la décision du validateur, mais ne peuvent pas la modifier.

## Journalisation de workflow consciente de la relecture {#workflow-logging}

Le worker relit un workflow à partir de son historique à chaque tâche de workflow ; un appel de journalisation ordinaire dans le code du workflow se répète donc une fois par étape terminée. Le PHP SDK 3.32.0 et versions ultérieures fournissent `$context->logger()`. Il retourne un logger PSR-3 qui écrit via le logger que vous passez au `Worker` (l’argument nommé `logger`), et uniquement lorsque le code s’exécute au-delà de l’historique validé de l’exécution :

```php
use DurableWorkflow\Worker\WorkflowContext;

function approve(WorkflowContext $context, string $orderId): string
{
    $context->logger()->info('Approval started', ['order_id' => $orderId]);
    $decision = $context->activity('review', [$orderId]);
    $context->logger()->info('Review finished', ['decision' => $decision]);

    return $decision;
}
```

Chaque ligne contient `namespace`, `workflow_type`, `workflow_id` et `workflow_run_id`. `$context->replayState()` retourne `WorkflowReplayState::Replaying`, `Executing` ou `Unavailable`, et `isReplaying()` en est la forme booléenne. Utilisez-les uniquement pour le diagnostic ; ne choisissez jamais de commandes de workflow d’après elles.

Les lignes ne sont écrites qu’après que le Worker a soumis la tâche de workflow qui a exécuté le code et que le Server l’a acceptée. Une relecture remplacée, une relecture spéculative que le Server décline et une complétion refusée n’écrivent rien. Le code qui attend sur un handle d’enfant ou d’opération en suspens sans enregistrer d’étape journalise une seule fois, dans la tâche qui dépasse l’attente. Un appel à `logger()` dans une closure de side effect n’écrit rien.

Si le worker meurt entre l’acceptation par le Server et l’écriture, ces lignes sont perdues. C’est un logger de processus, pas une outbox pour les effets métier. Gardez les handlers de journalisation rapides et non bloquants : un handler qui attend le réseau bloque le worker et peut lui coûter le bail de la tâche. Les échecs du logger sont interceptés et ne modifient jamais les commandes du workflow.

## Contexte de reprise et exécution propriétaire d’une activité {#activity-retry-context}

Depuis Native Server 3.35.0, les activités distantes nouvellement planifiées sans délai start-to-close, schedule-to-close ou de heartbeat disposent d’une heure par tentative. Consultez les [règles de délai et le paramètre de namespace](./activity-options.md#default-remote-activity-deadline). Sans politique de nouvelle tentative, une activité n’a droit qu’à [une tentative](./activity-options.md#default-attempts).

Le SDK PHP **3.6.1 ou ultérieur** expose `$context->retryInfo`, `$context->workflowId` et `$context->runId` dans les activités en mode service. Vérifiez `$context->retryInfo->isLastConfiguredAttempt() === true` pour reconnaître la dernière tentative configurée d’une politique limitée. `attemptNumber` conserve le numéro de tentative reçu à l’origine.

L’instantané distingue trois états : `policyProvided === false` indique que la politique est absente de la tâche attribuée ; une valeur racine `null` fournie représente une ancienne politique inconnue ; un objet contenant explicitement `max_attempts: null` signifie des tentatives illimitées. Un retour `null` de `maxAttempts()` ne suffit pas à établir ce caractère illimité. Le SDK n’invente aucun budget par défaut. L’annulation, un échec non réessayable, la fermeture du workflow et l’expiration des délais peuvent arrêter l’exécution avant épuisement du budget.

Les identifiants du workflow et de l’exécution désignent l’exécution propriétaire d’origine. Une identité absente des anciennes tâches reste `null`. Les activités locales conservent les identifiants connus du parent sans hériter d’une politique de reprise distante. Pour signaler le workflow propriétaire, exigez les deux identifiants, ciblez `runId` et réutilisez un identifiant de requête stable lié à l’événement métier entre les tentatives.

Traitez les signaux de manière idempotente pour l’événement métier. Un identifiant de requête stable ne garantit pas à lui seul une admission unique du signal.

Consultez les [exemples complets de dernière tentative et de signal à sa propre exécution](https://php.durable-workflow.com/build/workflows-activities/) dans le guide du SDK PHP.

## Identité logique d’exécution d’activité {#activity-identity}

PHP SDK **3.10.0 ou ultérieur** expose `ActivityContext::activityExecutionId`, nullable et en lecture seule, reçu avec le claim d’activité. Il identifie l’activité logique entre tentatives. `workflowId` et `runId` identifient l’instance et l’exécution du workflow propriétaire ; `activityAttemptId` identifie une tentative. Ne remplacez pas une identité logique absente par un ID de tâche, tentative ou session.

Le SDK conserve exactement la chaîne non vide reçue. Une identité omise, null, vide ou qui n’est pas une chaîne produit `null`. Utilisez alors une clé métier appartenant à l’application. L’[exemple de clé de service du SDK](https://php.durable-workflow.com/build/workflows-activities/#inspect-retry-budget-and-the-owning-workflow) montre ce repli ; la [référence de la propriété](https://php.durable-workflow.com/api/classes/DurableWorkflow-Worker-ActivityContext.html#property_activityExecutionId) définit l’API publique. Délimitez les clés par application et effet, utilisez des clés distinctes pour des effets distincts et réconciliez les résultats incertains avec la destination. L’identité est une métadonnée publique, pas une autorité de claim ni une garantie d’effets externes exactement une fois.

Les callbacks distants ordinaires et supervisés coopérativement lisent le champ réel du claim. Les callbacks de session ne l’exposent que si leur claim le contient. Les callbacks locaux inline et sans Server dépourvus d’admission Server ont une identité d’exécution `null`, même lorsque les IDs du workflow/run parent sont connus. Le code historique prepared-local transmet son ID d’admission validé ; ce comportement source n’établit pas un support prepared-local natif. Ce sont des limites de code/flux de données, pas des observations installées de nouvelles tentatives dans chaque mode.

## Heartbeats d’activité {#activity-heartbeats}

Pour les activités distantes, appelez `ActivityContext::heartbeat($details)` pendant un travail d’activité borné, bien avant le délai de heartbeat configuré. La première fenêtre commence lorsque le moteur réclame l’activité, pas lorsque PHP reçoit la tâche. La latence des requêtes, les pauses et les nouvelles tentatives de transport consomment cette fenêtre. Suivez les [conseils de fréquence](../features/heartbeats.md#heartbeat-cadence-and-receipts).

La méthode renvoie `void`. Dans le chemin direct du gestionnaire, une réponse demandant l’arrêt lève `ActivityCancelled`. Les erreurs HTTP et de transport de `Client::heartbeatActivityTask()` apparaissent comme `ServerException`. Un worker à supervision coopérative peut arrêter ou abandonner son callback lorsqu’un heartbeat ou une vérification de possession échoue, au lieu de livrer une réponse normale au code de l’activité. Ne supposez pas que le nettoyage s’exécute toujours, ne masquez pas une perte d’autorité et ne soumettez pas de réussite après cette perte.

### Reprendre après un heartbeat confirmé {#resume-activity-checkpoint}

Lorsque le worker et le serveur prennent en charge la version 1 de la reprise par heartbeat, un heartbeat contenant des données applicatives peut enregistrer un point de reprise pour l’exécution logique de l’activité. Au début d’une nouvelle tentative, utilisez `$context->lastHeartbeatCheckpoint()` pour lire l’instantané fixe et son horodatage de confirmation d’origine. Une tentative compatible sans données enregistrées renvoie `null`. Un contexte incompatible signale `ActivityHeartbeatResumeUnavailable`.

Si la confirmation du heartbeat est perdue, reprenez à partir de l’état enregistré par le serveur. La politique de nouvelle tentative et les échéances continuent de s’appliquer. Utilisez des clés d’idempotence stables et vérifiez le reçu du prestataire avant de répéter une opération externe. L’opération externe est validée séparément. [Nouvelles tentatives d’activité et idempotence](../constraints/execution-guarantees.md#activity-execution-is-at-least-once). [Exemple de point de reprise dans le SDK](https://github.com/durable-workflow/sdk-php/blob/3.33.0/docs/sdk-reference.md#resume-an-activity-from-its-last-acknowledged-heartbeat).

Si une opération externe exige une possession exclusive, demandez au prestataire de refuser les jetons de clôture périmés.

## Exécuter un worker PHP distant {#run-a-remote-php-worker}

Les gestionnaires de workflow sont des callables ordinaires exécutant du code
linéaire dans une Fiber gérée. Appelez directement les opérations comme
`WorkflowContext::activity()`. Le SDK suspend la Fiber aux décisions
durables et retourne les résultats enregistrés pendant la relecture sans
répéter l’activité externe. Ne déclarez pas le workflow comme Generator et
n’utilisez pas yield pour les commandes `WorkflowContext` : les résultats
Generator sont refusés. Le worker géré enregistre ses noms de types de workflow
et d’activité, interroge le protocole worker public, émet des battements de cœur,
termine ou fait échouer les tâches et gère l’arrêt propre si `pcntl` est disponible.

### Sélection de la première fin {#first-completion-selection}

Utilisez `WorkflowContext::select()` pour démarrer deux membres indépendants,
comme une activité, un workflow enfant, un temporisateur, une attente
conditionnelle ou un groupe de workflows enfants, puis reprendre au premier
gagnant validé durablement. Native Server n’admet que les paires qu’il liste
dans `selection_member_pairs` et refuse les autres formes ; consultez
[les paires de sélection](../features/concurrency.md#selection-pairs). Le
`SelectionResult` retourné contient des clés et identités stables ainsi qu’un
handle par membre :

```php
$selected = $ctx->select([
    'resolver' => fn () => $ctx->activity('resolve-request', [$requestId]),
    'deadline' => fn () => $ctx->sleep(2),
]);

if ($selected->key === 'deadline') {
    $selected->handles['resolver']->cancel();
}
```

La sélection n’annule pas les autres membres. Appelez `await()` sur un
handle pour consommer son résultat ultérieur, ou `cancel()` pour enregistrer
une annulation explicite. Un worker à froid ou une relecture d’historique terminé
consomme le gagnant enregistré même si des entrées en double ou ultérieures et
des événements terminaux arrivent dans un autre ordre.
`cancel()` ne retourne aucune valeur et ne rapporte pas son résultat terminal.
Seul l’historique `SelectionOperationCancelled` prouve que l’annulation a
gagné. La relecture dépasse une demande d’annulation sans marqueur et, si
l’opération s’est terminée avant, `await()` retourne toujours ce résultat.

### Durées {#durations}

À partir du SDK PHP 3.9.0, les temporisateurs et délais des workflows acceptent des
chaînes et des intervalles de durée. `sleep()`, `deferTimer()`, le
`timeout` de `waitCondition()` et `deferCondition()`, les options de délai des
activités, les options `execution_timeout_seconds` et `run_timeout_seconds` des
workflows enfants et l’option `wait_timeout_seconds` des opérations de service
acceptent des secondes sous forme d’entier ou de flottant, une chaîne comme
`'30 minutes'`, ou un `DateInterval` ou `CarbonInterval` :

```php
use Carbon\CarbonInterval;

$verified = $ctx->waitCondition(
    static fn (): bool => $ctx->signals('verify') !== [],
    key: 'email-verified',
    timeout: '30 minutes',
);

$ctx->sleep(CarbonInterval::hours(2));

$receipt = $ctx->activity('payments.capture', [$orderId], [
    'start_to_close_timeout' => '30 seconds',
    'schedule_to_close_timeout' => '10 minutes',
]);
```

Chaque valeur est convertie une seule fois en secondes entières, arrondie à la
seconde supérieure : `'30 minutes'`, `1800` et `CarbonInterval::minutes(30)`
enregistrent donc le même historique. Les chaînes sont converties exactement comme
le font `timer()` et `await()` dans la bibliothèque Laravel embarquée : les
durées restent donc inchangées lors du passage en mode service. Le SDK refuse les chaînes
ISO 8601 comme `'PT30M'` (passez plutôt `new DateInterval('PT30M')`), les valeurs
négatives, les fractions de mois ou d’une unité calendaire plus longue, les parties
de plus de 15 chiffres entiers et le texte impossible à analyser. Une chaîne numérique comme
`'30'` conserve sa signification antérieure : les temporisateurs et les délais
d’attente conditionnelle l’arrondissent à la seconde entière supérieure, et les
options des activités et des workflows enfants la transmettent telle quelle. Une
durée nulle est valide pour les temporisateurs, les attentes conditionnelles et
`wait_timeout_seconds` ; les délais des activités et des workflows enfants exigent
au moins une seconde. Les versions antérieures du SDK acceptent uniquement des
secondes. Le SDK PHP 3.9.0 ajoute `nesbot/carbon` comme dépendance obligatoire
pour analyser les durées. Le SDK PHP 3.52.0 et les versions ultérieures exigent
Carbon 3.15.2 ou une version ultérieure (`^3.15.2`) et abandonnent Carbon 2, qui
ne corrige ni
[GHSA-5m4p-gmwq-gpww](https://github.com/advisories/GHSA-5m4p-gmwq-gpww) ni
[GHSA-2v85-79j8-g549](https://github.com/advisories/GHSA-2v85-79j8-g549). Si
d’autres dépendances de votre application maintiennent Carbon en 2.x, passez à
Carbon 3 avant de mettre à jour le SDK. Les très grandes chaînes de durée
comportant des millisecondes ou des microsecondes peuvent être converties en un
nombre de secondes entières différent sous Carbon 3 et sous Carbon 2. Avant que
des workers sous Carbon 3 ne fassent le replay d’historiques enregistrés sous
Carbon 2, vérifiez ces durées ou remplacez-les par des secondes entières. La
[référence des durées du SDK PHP](https://php.durable-workflow.com/build/workflows-activities/#durations)
répertorie toutes les unités.

## Heure du workflow sûre pour le replay {#replay-safe-workflow-time}

`WorkflowContext::replayNow()` renvoie l'heure métier UTC sûre pour le replay
sous la forme d'un `DateTimeImmutable`. À l'entrée ordinaire, c'est le début du run (pour un successeur de redrive, le début du run d'origine) issu du `replay_clock` de la tâche (Server 3.6.0 et ultérieur). Après chaque
étape durable consommée prise en charge (activités, temporisateurs, workflows
enfants, groupes validés), c'est l'heure enregistrée de cette étape. Une
attente de condition marquée pour l'horloge de résolution v1 renvoie son instant
de résolution enregistré lorsqu'un signal la satisfait (PHP SDK 3.39.0 et
ultérieur, avec Server natif 3.34.0 ou Workflow 2.48.0). Toute autre attente de
condition satisfaite conserve la valeur précédente, et une attente de condition
qui expire renvoie l'heure enregistrée de son temporisateur d'expiration (PHP
SDK 3.37.0 et ultérieur). Voir
[Attentes de conditions](./python.md#condition-wait-clock). Les lectures répétées entre étapes durables renvoient la même
valeur, et chaque replay renvoie les mêmes valeurs. Après `select()`, l'horloge renvoie l'heure enregistrée de la décision de sélection (PHP SDK 3.36.0 et ultérieur), même si un membre perdant se termine plus tard. Ordonnez les événements émis par offset de stream, séquence de l'outbox ou compteur local au workflow, et non par cet horodatage.

Lorsque le SDK ne peut pas prouver l'heure, il lève
`DurableWorkflow\Exception\ReplayClockUnavailable`. Cela inclut les effets de
bord, les marqueurs de version et les activités locales, qui restent
indisponibles jusqu'à ce que Core définisse une heure persistée pour eux. Une
lecture d'horloge juste après une telle étape n'est portable ni entre runners
ni dans des flottes mixtes ; voir
[Les lectures d'horloge après une étape en ligne ne sont pas portables](./python.md#inline-step-clock-reads).
Les gestionnaires de requêtes et de mises à jour lisent des instantanés de
l'historique et ne reconstruisent jamais le corps du workflow. Consultez la
[sémantique d'horloge commune aux SDK](./python.md#advancing-replay-clock) pour
la liste complète, l'état de publication et la note de mise à niveau.

## Nettoyage à l’expiration et budget d’historique {#timeout-cleanup-and-history-budget}

Le SDK PHP 3.63.0 et ultérieur définit au démarrage le
[nettoyage déclenché par l’échéance](../features/timeouts.md#timeout-cleanup).
`Client::startWorkflow()`, `signalWithStart()` et `prepareSignalWithStart()`
acceptent `timeoutCleanupSeconds`, envoyé uniquement s’il est défini. Un
workflow enfant accepte l’option `timeout_cleanup_seconds`, en secondes ou sous
n’importe quelle forme de durée. Le SDK refuse une marge hors de 1 à 86 400
secondes, ou qui n’est pas plus courte que chaque délai d’expiration défini,
avant d’envoyer la requête. Lorsqu’aucun worker actif de la file n’annonce le
nettoyage à l’expiration, le démarrage lève
`DurableWorkflow\Exception\TimeoutCleanupNotSupported`. Il s’agit du
`422 timeout_cleanup_not_supported` du Server, avec la file dans `$taskQueue`.
Un worker PHP annonce le nettoyage à l’expiration lorsqu’il s’exécute avec
`enableCooperativeCancellation: true`.

```php
$client->startWorkflow('orders.process', $orderId, 'orders',
    executionTimeoutSeconds: 3600,
    timeoutCleanupSeconds: 120,
);
```

`WorkflowContext::historyBudget()` renvoie le
[budget d’historique](../features/continue-as-new.md#history-budget) du Server
pour la tâche de workflow courante : `eventCount`, `sizeBytes`, `fanOut`,
`pressure`, `pressureDimensions` et `continueAsNewRecommended`. La première
exécution enregistre la lecture dans l’historique comme effet de bord, et chaque
replay renvoie la valeur enregistrée. Une boucle qui continue dans une nouvelle
exécution sur recommandation continue donc à la même itération à chaque replay.
Chaque appel enregistre un événement.

## Compatibilité à l’entrée et récupération {#entry-compatibility-and-recovery}

**Prise en charge publiée.** Le SDK PHP 2.5.4 a introduit la protection d’entrée ci-dessous, avec le routage et la récupération dans Server 2.9.9. Ce sont les versions minimales pour ces fonctions. Installez les versions stables actuelles pour bénéficier des correctifs de sécurité.

Le worker géré vérifie l’entrée positionnelle enregistrée du handler avant d’entrer dans sa Fiber. Un argument obligatoire absent ou un type PHP déclaré incompatible lève `DurableWorkflow\Exception\WorkflowEntryArgumentsMismatch` et signale le motif de tâche `workflow_entry_arguments_mismatch`. Les valeurs par défaut des arguments facultatifs ne s’appliquent qu’aux entrées omises ; elles ne remplacent jamais une valeur enregistrée incompatible. Un `TypeError` levé après une entrée réussie reste un échec applicatif.

Le worker annonce automatiquement `workflow_entry_arguments_validation`. Avec la prise en charge Server correspondante, une tâche refusée est bloquée pour la relecture et l’exécution d’origine reste non terminale. Un ancien runtime peut au contraire relancer la tâche en échec ; une mise à niveau du SDK seule n’établit donc pas le contrat complet de récupération.

Inspectez l’original avec `Client::describeWorkflow($workflowId, $runId)` et l’endpoint de débogage ciblant l’exécution. Restaurez du code compatible avant d’appeler `Client::repairWorkflow($workflowId, $runId)`, puis vérifiez que cette même exécution reprend sans modifier son entrée, son historique, son identité de routage ou ses échéances. Ne capturez pas cet échec dans le corps du workflow et ne réparez pas en boucle un code incompatible. Consultez la [procédure de récupération en mode service](../failures-and-recovery.md#service-entry-recovery) et le [routage des définitions](./worker-compatibility-routing.md#definition-fingerprint-evolution).

## Ponts Laravel et Symfony {#laravel-and-symfony-bridges}

Le même paquet fournit les ponts officiels
[Laravel en mode service](https://github.com/durable-workflow/sdk-php#laravel-service-mode)
et [Symfony en mode service](https://github.com/durable-workflow/sdk-php#symfony-service-mode).

À partir du SDK PHP 3.51.0, le pont Laravel lit les
[variables d’environnement communes à tous les SDK](./sdk-environment.md) pour
l’URL du Server, les identifiants, l’espace de noms et la file de tâches.

Pour faire passer une application Laravel existante de Workflow v1 ou de la
bibliothèque embarquée à ce pont, y compris le drainage et le retour arrière,
suivez [Passer une application Laravel en mode service](/docs/laravel-adoption/).

### Enregistrer les handlers du pont Laravel {#laravel-bridge-handlers}

Le worker Laravel en mode service ne sert que les classes listées sous `handlers` dans
`config/durable-workflow.php`. Il résout chaque classe listée depuis le conteneur et enregistre
ses méthodes `#[Workflow]` et `#[Activity]`. Il ne recherche pas de classes à attributs dans
l’application : une classe absente de la liste n’est donc jamais servie, et le worker ne le
signale pas. Ajoutez chaque nouvelle classe de workflow ou d’activité à la liste dans la même
modification :

```php
// config/durable-workflow.php
'handlers' => [
    App\Workflows\OrderWorkflow::class,
    App\Activities\OrderActivities::class,
],
```

Une fois enregistré auprès du Server, `php artisan durable-workflow:worker` affiche les types
de workflow et d’activité qu’il sert :

```text
Registered and polling: runtime=localhost:8080 namespace=default queue=php-workers workflows=[orders.process] activities=[orders.charge, orders.refund] credential_role=worker.
```

Vérifiez que chaque type dont le déploiement a besoin figure dans `workflows=[...]` ou
`activities=[...]`, y compris les activités appelées par des workflows Rust ou Python. Le worker
journalise aussi ces valeurs sous `worker.registered_and_polling`, avec `workflow_types` et
`activity_types` dans le contexte du log, pour qu’une vérification de déploiement puisse les
lire dans le journal. Avec une liste `handlers` vide, le worker refuse de démarrer.
[Options d’activité selon le SDK](./activity-options.md) met en correspondance les options que
les workflows PHP, Python et Rust passent à une même activité.

## Intercepteurs worker {#worker-interceptors}

Les intercepteurs worker sont disponibles à partir du SDK PHP 3.32.0. Passez des
`interceptors` ordonnés à `Worker::create()` (ou au constructeur `Worker`) pour ajouter une journalisation
d'audit, des tags de métriques, un contexte de tenant ou du traçage autour de chaque tâche, une seule fois,
plutôt que dans chaque handler. Chaque intercepteur implémente
`DurableWorkflow\Worker\Interceptor\WorkerInterceptor` ; étendez
`PassthroughWorkerInterceptor` pour n'implémenter que les hooks dont vous avez besoin. La forme des hooks
correspond à celle des intercepteurs des SDK [Python](./python.md#worker-interceptors) et
[Rust](./rust.md#worker-interceptors).

Cet intercepteur d'audit journalise chaque résultat de tâche de workflow et chaque tentative d'activité :

```php
use DurableWorkflow\Worker;
use DurableWorkflow\Worker\Interceptor\ActivityInterceptorContext;
use DurableWorkflow\Worker\Interceptor\PassthroughWorkerInterceptor;
use DurableWorkflow\Worker\Interceptor\WorkflowTaskInterceptorContext;
use DurableWorkflow\Worker\Interceptor\WorkflowTaskOutcome;
use Psr\Log\LoggerInterface;

final class AuditInterceptor extends PassthroughWorkerInterceptor
{
    public function __construct(private readonly LoggerInterface $audit)
    {
    }

    public function executeWorkflowTask(WorkflowTaskInterceptorContext $context, callable $next): WorkflowTaskOutcome
    {
        $outcome = $next($context);
        $this->audit->info('workflow task', [
            'workflow_id' => $context->workflowId,
            'workflow_type' => $context->workflowType,
            'attempt' => $context->workflowTaskAttempt,
            'replayed_history' => $context->replaying,
            'commands' => $outcome->commandTypes(),
        ]);

        return $outcome;
    }

    public function executeActivity(ActivityInterceptorContext $context, callable $next): mixed
    {
        $this->audit->info('activity started', [
            'activity_type' => $context->activityType,
            'attempt' => $context->attemptNumber,
            'workflow_id' => $context->workflowId,
        ]);
        try {
            return $next($context);
        } finally {
            $this->audit->info('activity finished', ['activity_type' => $context->activityType]);
        }
    }
}

$worker = Worker::create($client, 'orders', container: $container,
    interceptors: [AuditInterceptor::class]);
```

| Hook | Contexte | Retour de `$next` |
| --- | --- | --- |
| `executeWorkflowTask($context, $next)` | `workerId`, `taskQueue`, `namespace`, `task`, `taskId`, `workflowType`, `workflowId`, `runId`, `workflowTaskAttempt`, `historyLength`, `replaying` (aussi `replayState()`), `updateId`, `observabilitySupported` | `WorkflowTaskOutcome` avec une copie des commandes |
| `executeActivity($context, $next)` | `workerId`, `taskQueue`, `namespace`, `task`, `activityType`, `arguments`, `attemptNumber`, `taskId`, `activityAttemptId`, `workflowId`, `runId`, `local`, `activityContext`, `observabilitySupported` | le résultat de l'activité |
| `executeQueryTask($context, $next)` | `workerId`, `taskQueue`, `namespace`, `task`, `taskId`, `workflowType`, `queryName`, `workflowId`, `runId`, `arguments`, `queryContext`, `observabilitySupported` | le résultat de la requête |
| `executeUpdateValidation($context, $next)` | `workerId`, `taskQueue`, `namespace`, `task`, `taskId`, `workflowType`, `updateName`, `workflowId`, `runId`, `arguments`, `queryContext`, `observabilitySupported` | `UpdateValidationOutcome` avec `approved`, `reason`, `message`, `failureType`, `validationErrors` |

Les intercepteurs s'exécutent dans l'ordre où vous les listez. Le premier intercepteur est
l'enveloppe la plus extérieure : il s'exécute en premier avant la tâche et en dernier après elle. Chaque hook
appelle `$next($context)` pour poursuivre la chaîne. Lorsque le traçage est configuré, les
spans worker intégrés restent les plus extérieurs, de sorte que les intercepteurs s'exécutent à l'intérieur du span
de tâche actif.

Les intercepteurs de tâche de workflow ne peuvent pas rompre le déterminisme :

- `executeWorkflowTask` enveloppe le code de workflow qui produit les commandes d'une tâche
  de workflow, une fois par tentative de tâche. `replaying` vaut `true` lorsque des tâches de workflow
  antérieures ont déjà enregistré des commandes ; le code de workflow a alors d'abord rejoué ce
  préfixe validé. Le résultat ne contient que les commandes ajoutées par cette tâche ;
  les commandes rejouées ne sont jamais soumises à nouveau.
- `replayState()` indique la même chose sous la forme du `WorkflowReplayState`
  qu'utilise `WorkflowContext::replayState()` : `Replaying` ou `Executing`.
- Une tentative relancée (`workflowTaskAttempt > 1`) peut répéter un résultat dont la tâche
  a échoué ; rendez donc idempotentes les écritures d'audit externes.
- Les tâches de mise à jour (`updateId` défini) exécutent le handler de mise à jour sur l'état validé
  sans réexécuter le corps du workflow ; pour elles, `replaying` indique seulement que
  des commandes antérieures existent.
- Le worker soumet exactement les commandes produites par le code de workflow. Le
  résultat est une copie ; renvoyer un résultat différent, ou passer un contexte différent
  à `$next`, ne change rien.
- Un échec du code de workflow parvient au worker inchangé, même si un
  intercepteur l'intercepte et retourne normalement.
- Une exception levée par un intercepteur fait échouer la tâche de workflow. Rien n'est
  enregistré et le Server relance la tâche. Omettre `$next`, ou l'appeler plus
  d'une fois, fait échouer la tâche avec `WorkflowTaskInterceptorViolation`.

Les intercepteurs de validation de mise à jour (`executeUpdateValidation()`)
enveloppent l'exécution du validateur d'une mise à jour avant que le Server
n'accepte la mise à jour. Ils voient la décision sous la forme d'un
`UpdateValidationOutcome` en lecture seule et ne peuvent modifier ni la
décision, ni les arguments de la mise à jour, ni l'historique que lit le
validateur : le validateur s'exécute toujours en lecture seule dans sa propre
Fiber avec la copie de la tâche détenue par le worker, et le worker répond avec
la décision propre du validateur. Une exception levée par l'intercepteur, ou le
fait d'omettre `$next` ou de l'appeler plus d'une fois
(`UpdateValidationInterceptorViolation`), répond à la tâche avec
`update_validation_worker_failed` : la mise à jour n'est donc pas acceptée et
l'appelant peut réessayer.

Les intercepteurs d'activité et de requête peuvent modifier les arguments avec
`$context->withArguments(...)` et modifier la valeur renvoyée, car
les résultats d'activité sont enregistrés une seule fois et les requêtes n'enregistrent rien. Les
exceptions d'activité traversent tous les intercepteurs, sauf si l'un d'eux les gère. Les intercepteurs
d'activité enveloppent les activités distantes et locales ; `local` permet de les distinguer. Avec
l'annulation coopérative, les callbacks des activités distantes, locales coopératives et locales préparées,
ainsi que leurs intercepteurs, s'exécutent dans le processus enfant de l'activité ; les modifications
de mémoire qui y sont faites n'atteignent donc pas le processus worker.

### Configuration du conteneur et du framework {#worker-interceptor-configuration}

Passez des instances d'intercepteurs ou des noms de classes. Les noms de classes sont résolus à partir du
conteneur PSR-11 passé au worker, de la même manière que les handlers déclarés par attributs.
Sans conteneur, une classe ne doit avoir aucun argument de constructeur obligatoire.

En mode service Laravel et Symfony, listez les classes d'intercepteurs sous
`worker.interceptors`. Elles sont résolues à partir du conteneur du framework dans cet
ordre :

```php
// config/durable-workflow.php
'worker' => [
    'interceptors' => [App\Durable\AuditInterceptor::class],
],
```

```yaml
# config/packages/durable_workflow.yaml
durable_workflow:
  worker:
    interceptors:
      - App\Durable\AuditInterceptor
```

La [référence du SDK PHP](https://github.com/durable-workflow/sdk-php/blob/main/docs/sdk-reference.md#worker-interceptors)
contient le contrat complet des intercepteurs.

## Résultats de requête avec des valeurs binaires {#query-binary-results}

Le PHP SDK 3.18.2 corrige la finalisation des requêtes pour des résultats Avro valides contenant des octets `AvroBinaryValue` imbriqués. `result_envelope` reste la représentation de référence. Le SDK omet uniquement la projection simple facultative `result` lorsqu’elle ne peut pas être encodée en JSON ; les résultats ordinaires compatibles JSON conservent cette projection.

Les [contrôles sur installation du PHP 3.18.2 publié / Server natif 3.9.1](https://github.com/durable-workflow/sdk-php/pull/415#issuecomment-6858062312) (PHP 8.3.36, linux/amd64, SQLite) vérifient un aller-retour réel du Worker pour des octets binaires imbriqués, du JSON ordinaire, un zéro signé et `null`, ainsi que la fin du workflow et la désinscription propre du Worker. C’est une correction compatible des requêtes ; elle n’ajoute aucune capacité et n’établit pas la prise en charge complète des clés de requête ou du nettoyage après timeout. Voir le [guide PHP des requêtes](https://php.durable-workflow.com/build/messages/#register-a-read-only-query).

## Lire plus tard une mise à jour acceptée {#read-an-update-outcome}

Le PHP SDK %%artifact.publishedPhpSdkVersion%% sélectionné permet de lire une mise à jour conservée par son ID stable sans l’admettre à nouveau. `Client::updateOutcome($workflowId, $updateId)` utilise par défaut `waitFor: 'completed'` : un travail en attente lève `UpdateStillPending` ; un résultat terminé peut légitimement être `null`. `updateOutcomeReceipt()` utilise par défaut `waitFor: 'accepted'` et renvoie le reçu du Server pour examiner `update_status` et `wait_timed_out` séparément du résultat terminé.

Ces lectures GET exigent la capacité `update_outcome_reads` (Server natif 3.6.0 et suivants). Sans elle, le SDK lève `LogicException` et ne renvoie pas la mise à jour. Une exception d’attente du premier `updateWorkflow()` conserve l’ID de requête de l’appelant. Une lecture GET en attente conserve `updateId`, mais la clé d’origine peut manquer : `$pending->requestId` vaut alors `''`, soit inconnue. Continuez la lecture avec cet ID de mise à jour ; ne soumettez jamais de clé vide, déduite ou hachée interne comme ID de requête d’origine.

Le [guide PHP publié](https://php.durable-workflow.com/build/messages/#apply-a-tracked-update) présente le gestionnaire et le parcours client. Les [contrôles avec PHP 3.18.1 installé / Server natif 3.9.1](https://github.com/durable-workflow/sdk-php/pull/411#issuecomment-6855609359) vérifient le passage d’attente à un résultat terminé null sans seconde admission, ainsi que le [traitement de la taille de finalisation](./server-config-reference.md#workflow-task-completion-size). Ces preuves n’établissent ni l’acceptation complète des clés du #216 partagé, ni le nettoyage natif après timeout.

### Échecs d’entrée et de relecture des mises à jour {#update-input-and-replay-failures}

Depuis la version 3.44.0 du SDK PHP, un worker qui ne peut pas décoder ou associer les arguments d’une mise à jour attribuée signale `update_argument_decode_failed` avec un message fixe avant d’appeler le gestionnaire. La mise à jour échoue et l’exécution se poursuit. Pendant la relecture, des arguments de mise à jour enregistrés illisibles font échouer la tâche du workflow avec `payload_type_mismatch` et le numéro de séquence de l’événement d’historique. Un worker compatible peut reprendre la même exécution. PHP lit les mises à jour enregistrées avec `updates()` sans réexécuter leurs gestionnaires.

Sans protection des payloads, Native Server refuse à la soumission les arguments qui ne respectent pas le contrat du gestionnaire de l’exécution et renvoie `invalid_update_arguments`. Aucun worker ne reçoit cette mise à jour. Avec la protection des payloads, le worker vérifie les arguments.

Sur Native Server 3.35.0, le reçu d’échec renvoyé à l’appelant contient un message et un identifiant d’échec. Le type d’exception apparaît uniquement dans l’événement d’historique `UpdateCompleted` sans protection. Avec la protection des charges utiles, Native enregistre `ProtectedUpdateFailed` et renvoie le message générique « Protected update execution failed. ». [Server #1508](https://github.com/durable-workflow/server/issues/1508) suit la conservation du code fixe pour les échecs protégés.

## Mettre à niveau vers le SDK PHP 3.12 à 3.14 {#upgrade-to-3-12-through-3-14}

PHP `^8.1`, les planchers du pont Laravel, le protocole de worker `1.20` et le plan de contrôle `2` sont inchangés depuis 3.11. Vérifiez ces changements de comportement avant le déploiement :

- **Mises à jour qui dépassent leur attente.** Depuis 3.13, quand une attente `waitFor: 'completed'` se termine avant la fin de la mise à jour, `Client::updateWorkflow()` et `WorkflowHandle::update()` lèvent `UpdateStillPending`. Les versions précédentes renvoyaient le reçu du Server comme s'il s'agissait du résultat de la mise à jour. Pour continuer à attendre, rappelez la mise à jour avec `$pending->requestId`. La mise à jour n'est pas appliquée deux fois.
- **Enregistrement de worker périmé.** Depuis 3.13, `Worker::run()` se réenregistre après `stale_worker_registration` au lieu de s'arrêter. Les tâches détenues par le worker isolé sont abandonnées sans être terminées. Le Server propose de nouveau les tâches de workflow, et accorde une autre tentative à une activité si sa [politique de nouvelle tentative](./activity-options.md#default-attempts) le permet. Chaque reprise journalise `worker.reregistered` et incrémente `durable_workflow_worker_reregistrations`. Passez `stopOnStaleRegistration: true` pour conserver l'ancien comportement.
- **Backoff des activités locales.** Depuis 3.13, une activité locale avec plus de tentatives que d'entrées `backoff_seconds` répète le dernier délai au lieu de réessayer immédiatement, comme les activités planifiées par le Server.
- **Attentes de condition dans des groupes sur le Server native.** Le Server native n'accepte pas encore d'attente de condition ou de signal dans `all()` ou `parallel()`. Depuis 3.13.1, le worker fait échouer cette tâche de workflow avec `grouped_condition_wait_unsupported` et continue de tourner au lieu de s'arrêter. Attendez la condition en dehors du groupe.

Nouveautés de ces versions :

- **Suffixes d'historique sticky (3.14).** Les workers annoncent `sticky_history_suffix`. Sur Server 3.5.0 ou ultérieur, un worker qui détient déjà l'historique d'une exécution ne reçoit que les événements postérieurs à la séquence mise en cache. Un suffixe qui ne prolonge pas exactement l'historique en cache est ignoré et l'historique complet est récupéré. Les Servers plus anciens continuent d'envoyer l'historique complet.
- **Origine du schedule (3.13).** `WorkflowContext::scheduleOrigin()` renvoie l'identifiant du schedule, l'heure d'occurrence et le numéro de déclenchement qui ont démarré l'exécution, ou `null` pour un démarrage ordinaire. La valeur est identique au rejeu. Depuis Server 3.5.0, une exécution qui continue dans une nouvelle exécution conserve son origine de schedule.
- **Continuations d'activité (3.12).** Passez `enableActivityContinuation: true` au constructeur de `Worker` pour envoyer les commandes suivantes du workflow avec un résultat d'activité réussi quand le Server annonce `activity_workflow_continuation` (Server native 3.4.0 ou ultérieur). La valeur par défaut est `false`. L'activer coûte actuellement du débit : dans notre benchmark sous charge, les workflows étaient 24 à 49 % plus lents avec l'option activée et utilisaient deux fois plus de transactions de base de données ([mesure](https://github.com/durable-workflow/server/issues/1078)). Utilisez 3.12.1 ou ultérieur si vous l'activez, et videz ou désactivez ces workers avant de rétrograder le Server ou d'ajouter des nœuds Server plus anciens. Depuis PHP SDK 3.38.0, une option omise utilise la version 2 des continuations d'activité quand le Server la négocie et conserve sinon la terminaison ordinaire. Passez `false` pour la désactiver ([guide des workers](https://github.com/durable-workflow/sdk-php/blob/main/docs/portal/build/workers.md#activity-continuations)).

Voir le [journal des modifications 3.14.0](https://github.com/durable-workflow/sdk-php/blob/3.14.0/CHANGELOG.md) pour la liste complète.

## Mettre à niveau vers le SDK PHP 3.10 et 3.11 {#upgrade-to-3-10-and-3-11}

Lisez le [guide de mise à niveau du SDK PHP](https://github.com/durable-workflow/sdk-php/blob/3.11.0/docs/portal/operate/upgrading.md)
avant de déployer. Mettez à niveau ensemble tous les workers pouvant recevoir du
travail d’une file de tâches, y compris les pools de secours et d’autoscaling.

- **Pont Laravel.** À partir de la 3.10, le pont Laravel en mode service suit
  Workflow 2.21 : PHP `^8.2` et Laravel corrigé `^12.69.0|^13.30.0`. Laravel
  10 et 11 ne sont plus pris en charge. Le fournisseur refuse les versions de
  framework et de PHP non prises en charge ou inconnues avant d’enregistrer quoi
  que ce soit. Le SDK de base conserve PHP `^8.1` et la prise en charge de
  Symfony 6.4/7/8.
- **Empreintes de condition.** À partir de la 3.10, les nouvelles attentes de
  condition enregistrent des empreintes de prédicat v2 (`dwphp2:sha256:`). Les
  workers plus anciens les rejettent : revenir à des workers antérieurs à la 3.10
  une fois que des attentes v2 existent peut faire échouer le replay. Arrêtez ou
  drainez les anciens workers avant le démarrage de leurs remplaçants, déployez
  les sources PHP de façon atomique et redémarrez chaque worker de longue durée,
  y compris ceux qui utilisent OPcache. Les workers qui rejouent des attentes v2
  ont besoin du tokenizer de PHP. Les attentes v1 existantes exigent toujours une
  correspondance exacte de la ligne source.
- **Identifiants statiques.** À partir de la 3.10, les identifiants statiques
  sont validés tels quels. Un UTF-8 mal formé, des espaces Unicode à l’une ou
  l’autre extrémité et des caractères de contrôle intégrés provoquent désormais
  un échec au lieu d’être supprimés ou ignorés. Vérifiez les valeurs partagées,
  de client, de worker et de transmission entre processus du framework avant la
  mise à niveau.
- **Échéances d’occurrence.** En 3.11, une nouvelle attente de condition de
  premier niveau conserve sa première échéance malgré les faux réveils lorsque
  Server annonce `condition_wait_occurrence_deadline` (Server natif 3.3.0 ou
  ultérieur). Sans cette capacité, les workers envoient les mêmes commandes
  qu’auparavant. Les attentes de condition groupées ne l’activent pas encore. Sur
  un Server plus ancien, mettez à niveau tous les workers de la file vers la 3.11
  avant de mettre à niveau Server. Sur un Server qui annonce déjà la capacité,
  drainez ou arrêtez tous les anciens workers avant qu’un worker 3.11 ne consomme
  la file. Dès qu’une attente ancrée existe, ne ramenez pas les workers de cette
  file à une version antérieure à la 3.11.

Le SDK PHP 3.10 ajoute aussi `WorkflowContext::startChildWorkflow()`, qui renvoie
un `ChildWorkflowHandle` une fois le démarrage de l’enfant validé et nécessite un
runtime annonçant `child_workflow_start_turn`. Les autres ajouts sont
`ActivityContext::activityExecutionId`, des déclarations typées optionnelles pour
`upsertSearchAttributes()`, des itérateurs paresseux de liste et d’historique des
workflows, et l’option de Worker `enableCompletionPipelining`, qui vaut `false`
par défaut. Les polls portés par la complétion ne sont utilisés que si le runtime
les annonce. Consultez le
[journal des modifications 3.11.0](https://github.com/durable-workflow/sdk-php/blob/3.11.0/CHANGELOG.md)
pour la liste complète.

## Frontière de protocole et de version {#protocol-and-release-boundary}

Le SDK déclare dans ses métadonnées Composer la plage Server prise en charge,
la version du protocole worker, celle du plan de contrôle et les codecs de
données utiles. Server publie aussi les protocoles et codecs acceptés depuis
`GET /api/cluster/info`. Vérifiez la découverte du runtime pendant le déploiement
plutôt que de déduire la compatibilité d’une version corrective de Server.

Le SDK PHP est versionné indépendamment du paquet Laravel. Conservez la
version publiée exacte dans les exemples exécutables et consultez les notes
de version lors d’une mise à niveau du SDK. La compatibilité suit son contrat
déclaré, sans dépendre de l’égalité des numéros de version des paquets.

## Références associées {#related-references}

- [Serveur autonome](/docs/polyglot/server/)
- [Modes de déploiement](/docs/polyglot/deployment-modes/)
- [Protocole worker](/docs/polyglot/worker-protocol/)
- [Index des capacités](/docs/capabilities/)
- [Portail de développement PHP](https://php.durable-workflow.com/)
- [Référence d’API PHP](https://php.durable-workflow.com/api/)
- [Contrat de démarrage rapide PHP exécutable](https://php.durable-workflow.com/quickstart-contract.json)
- [Code source du SDK PHP](https://github.com/durable-workflow/sdk-php)

## Exécutions ouvertes sur une branche de version {#workflow-version-usage}

Le SDK PHP 3.19.0 et les versions ultérieures fournissent `Client::workflowVersionUsage($workflowType, $changeId, $minVersion, $state, $limit, $cursor)`. Cette méthode renvoie une page typée d’exécutions ouvertes : les décomptes des exécutions legacy, current et unknown, l’état, la version enregistrée et la raison unknown de chaque exécution, ainsi qu’un `nextCursor` opaque. Elle nécessite un serveur qui annonce `capabilities.workflow_version_usage` (Server 3.12.0 ou ultérieur). Les serveurs plus anciens lèvent `ServerCapabilityUnavailable` avant l’envoi de toute requête d’utilisation. Utilisez-la pour la [vérification de l’utilisation des versions](/docs/features/versioning/#check-version-usage) avant d’abandonner une branche de version.

## Pages de liste et d’historique des workflows {#workflow-list-and-history-pages}

Ces appels publiés renvoient **une page**, pas une lecture complète automatique : `Client::listWorkflows(...)` / `Client::workflowHistory(...)`. Continuez avec le token opaque retourné en conservant namespace, filtres et workflow/exécution sélectionnés ; terminez au token nul/vide et traitez explicitement les erreurs de page. Une page partielle n’est pas un bundle de replay. Utilisez l’API d’export d’historique du SDK pour le replay hors ligne. Le [client publié PHP 3.2.0](https://github.com/durable-workflow/sdk-php/blob/3.2.0/src/Client.php) définit les paramètres de page.

Le SDK PHP 3.10.0 et ultérieur fournit aussi `Client::iterateWorkflows()` et `Client::iterateWorkflowHistory()`. Ils lisent de façon paresseuse, une page à la fois, une liste complète de workflows ou l’historique d’une exécution précise, en conservant le curseur opaque, le namespace et les filtres. Les erreurs sur les pages suivantes sont propagées, et les continuations mal formées ou les cycles de tokens sont refusés au lieu de tronquer le résultat ou de boucler. Consultez le [client publié PHP 3.11.0](https://github.com/durable-workflow/sdk-php/blob/3.11.0/src/Client.php).

Une observation installée normalement depuis le registre avec PHP SDK **3.18.2** et Server natif **3.8.0** a renvoyé 5 workflows filtrés sur 3 pages de liste de deux éléments et les 3 événements de l’exécution initiale sur 2 pages de deux éléments. Elle vérifie la création paresseuse et le premier élément, l’exclusion d’un type étranger et le désenregistrement du Worker. Consultez la [preuve installée](https://github.com/durable-workflow/sdk-php/pull/425#issuecomment-6941089985) et le [guide du client PHP](https://php.durable-workflow.com/getting-started/client-setup/). Cette preuve reste liée au tuple indiqué ; elle ne qualifie ni une autre implémentation ni un autre runtime.

## Rapports d’échec bornés {#bounded-failure-reports}

Le SDK PHP **3.5.0** a introduit des rapports d’échec sortants bornés. Les limites par défaut sont de **62 KiB UTF-8 pour le message**, **128 KiB pour la pile**, **64 KiB pour l’ensemble des détails et diagnostics facultatifs sérialisés** et **1 MiB pour le corps complet encodé en JSON**. Les marqueurs, l’échappement JSON, l’identité du bail et les autres commandes du lot comptent dans cette limite du corps. Une limite de transport configurée ou déclarée par le transport plus basse est prioritaire. Le type, la classe et le code de l’échec, la politique de nouvelle tentative et l’identité du bail sont conservés.

`withFailureReportLimit()` renvoie un nouveau client avec un budget plus faible pour la requête entière, de 1 à 1 048 576 octets. Utilisez cette instance. Une limite plus basse déclarée par le transport s’applique aussi.

```php
<?php

use DurableWorkflow\Client;

$client = (new Client(
    baseUri: 'https://workflow.example.com',
    controlToken: 'operator-token',
    workerToken: 'worker-token',
))->withFailureReportLimit(512 * 1024);
```

Un marqueur de troncature visible et les tailles originales en octets identifient les champs raccourcis. Les détails Avro sont conservés intégralement ou omis en entier. Une enveloppe obligatoire impossible à représenter déclenche `DurableWorkflow\Exception\FailureReportRefused` avant l’envoi HTTP. Les échecs locaux sont normalisés avant que le code du workflow les observe. La première exécution et la relecture à froid voient donc le même message persistant. Un message local déjà observé reste immuable lors de l’ajustement final du lot.

## Causes des échecs d’activité {#activity-failure-causes}

PHP SDK **3.53.0** et ultérieur peut signaler pourquoi une activité a échoué avec une chaîne de causes portables. Chaînez des exceptions `FailureCause` sous l’`ActivityFailure` via `previous`, la cause immédiate en premier :

```php
use DurableWorkflow\Exception\ActivityFailure;
use DurableWorkflow\Exception\FailureCause;

throw new ActivityFailure('ledger.limit_exceeded', 'The ledger limit was exceeded', 7,
    previous: new FailureCause('ledger.storage_busy', 'Storage busy.',
        new FailureCause('ledger.connection_reset', 'Connection reset.')));
```

Le code de workflow les lit avec `ActivityFailed::causes()`, qui renvoie des objets `ActivityFailureCause` avec `failureType` et `message` :

```php
use DurableWorkflow\Exception\ActivityFailed;

$reasons = [];
try {
    $context->activity('ledger.post', [$entry]);
} catch (ActivityFailed $failure) {
    foreach ($failure->causes() as $cause) {
        $reasons[] = $cause->failureType.': '.$cause->message;
    }
}
```

Le Worker n’envoie des causes que lorsque le Server annonce la capacité `activity_failure_cause_chain`, ce qui nécessite le Server natif 3.54.0 ou ultérieur avec `DW_ACTIVITY_FAILURE_CAUSES_ENABLED=true`. Avec la protection des payloads, il n’en envoie aucune. La liste s’arrête au premier maillon qui n’est pas une `FailureCause` et à la première cause qui ne tient pas dans les limites annoncées. Les chaînes ne sont jamais rognées ni tronquées. Si le Server refuse la liste, le Worker journalise `worker.activity_failure_causes_refused` et signale le même échec une fois de plus sans causes. Les causes ne changent jamais le type signalé, les détails ni la décision de nouvelle tentative.

Les workers de workflow enregistrent `activity_failure_cause_chain_reader`. Mettez-les à niveau avant d’activer le réglage du Server. Une exécution qui conserve des causes ne s’exporte que sous forme d’enveloppe portable : `Client::exportPortableWorkflowHistory($workflowId, $runId)` la demande et la vérifie, et `Replayer::replayPortableHistory()` la rejoue. L’ordre de déploiement est décrit dans [Chaînes de causes des échecs d’activité](../failures-and-recovery.md#activity-failure-cause-chains).
