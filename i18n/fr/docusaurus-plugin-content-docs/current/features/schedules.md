---
sidebar_position: 20
---

# Planifications {#schedules}

:::caution Bibliothèque Laravel embarquée

Cette page documente la bibliothèque Laravel embarquée (`durable-workflow/workflow`), qui est figée : elle reçoit les correctifs de sécurité, mais plus aucune nouvelle fonctionnalité. Les nouveaux projets utilisent le mode service ; consultez [Passer une application Laravel en mode service](/docs/laravel-adoption/).

:::

Les planifications démarrent des workflows de manière récurrente à l’aide d’expressions cron. Chacune est une entité nommée durable que le moteur évalue à chaque passage pour déterminer s’il faut déclencher une exécution.

## Créer une planification {#creating-a-schedule}

Utilisez `ScheduleManager::create()` pour définir une planification nommée :

```php
use Workflow\V2\Enums\ScheduleOverlapPolicy;
use Workflow\V2\Support\ScheduleManager;

$schedule = ScheduleManager::create(
    scheduleId: 'daily-invoice-sync',
    workflowClass: InvoiceSyncWorkflow::class,
    cronExpression: '0 2 * * *',
    arguments: ['nightly'],
    timezone: 'America/New_York',
    overlapPolicy: ScheduleOverlapPolicy::Skip,
    labels: ['team' => 'billing'],
    memo: ['origin' => 'scheduled'],
    searchAttributes: ['tenant_id' => '42'],
    notes: 'Runs every night at 2 AM ET.',
    executionTimeoutSeconds: 120,
    runTimeoutSeconds: 60,
);
```

Le `scheduleId` est un identifiant unique choisi par l’utilisateur. Une exécution lancée pour une occurrence de la planification reçoit un identifiant d’instance déterministe dérivé du namespace, de l’identifiant de la planification et de l’heure de l’occurrence. Voir [Identifiants d’exécution](#run-ids).

### Paramètres {#parameters}

| Paramètre | Type | Valeur par défaut | Description |
|---|---|---|---|
| `scheduleId` | `string` | requis | Identifiant unique de la planification |
| `workflowClass` | `string` | requis | Classe de workflow à démarrer |
| `cronExpression` | `string` | requis | Expression cron standard à 5 champs |
| `arguments` | `array` | `[]` | Arguments transmis à la méthode `handle()` du workflow |
| `timezone` | `string` | `'UTC'` | Fuseau horaire d’évaluation de l’expression cron |
| `overlapPolicy` | `ScheduleOverlapPolicy` | `Skip` | Action si l’exécution précédente est encore active |
| `labels` | `array` | `[]` | Étiquettes de visibilité appliquées à chaque exécution |
| `memo` | `array` | `[]` | Champs de mémo appliqués à chaque exécution |
| `searchAttributes` | `array` | `[]` | Attributs de recherche appliqués à chaque exécution |
| `jitterSeconds` | `int` | `0` | Délai aléatoire maximal en secondes ajouté à chaque échéance pour réduire les pics simultanés |
| `maxRuns` | `int\|null` | `null` | Nombre maximal d’exécutions avant suppression automatique |
| `connection` | `string\|null` | `null` | Connexion de file des exécutions, remplaçant la valeur par défaut de la classe |
| `queue` | `string\|null` | `null` | Nom de file des exécutions, remplaçant la valeur par défaut de la classe |
| `notes` | `string\|null` | `null` | Notes opérateur libres |
| `namespace` | `string\|null` | `null` | Espace de noms, par défaut le `workflows.v2.namespace` configuré ou `'default'` |
| `executionTimeoutSeconds` | `int\|null` | `null` | Délai d’expiration de chaque exécution logique, nouvelles tentatives et continuations incluses |
| `runTimeoutSeconds` | `int\|null` | `null` | Délai de chaque exécution individuelle, réinitialisé à chaque continuation |

### Fuseaux horaires et changements d’heure {#time-zones-and-daylight-saving-time}

Les expressions cron sélectionnent des heures locales dans le fuseau
`timezone` de la planification. Les changements d’heure suivent ces règles :

- Lorsque le champ des heures sélectionne moins de 24 heures, une heure locale
  répétée déclenche une seule exécution, lors de sa première occurrence. À New
  York, `30 1 * * *` se déclenche à 01:30 EDT le jour du passage à l’heure d’hiver.
- Une heure locale sautée lors du passage à l’heure d’été déclenche une seule
  exécution, décalée de la durée du saut. À New York, `30 2 * * *` se déclenche
  à 03:30 ce jour-là.
- Un champ sélectionnant les 24 heures, notamment `*`, `*/1` ou `0-23`,
  conserve le rythme du temps réellement écoulé pendant l’heure répétée. Par
  exemple, `*/15 * * * *` continue à se déclencher toutes les 15 minutes réelles
  pendant les deux occurrences de l’heure répétée à New York.

Utilisez `timezone: 'UTC'` pour éviter les changements d’heure locaux. Utilisez
une spécification d’intervalle lorsqu’une durée fixe entre les exécutions
compte davantage que l’heure locale.

### Délais d’expiration du workflow {#workflow-timeouts}

Le délai d’exécution logique couvre les nouvelles tentatives et continuations.
Le délai individuel limite une seule exécution et se réinitialise à chaque
continuation. Une exécution ne peut dépasser le budget logique restant. Chaque
occurrence planifiée démarre un nouveau budget mesuré depuis le démarrage réel
du workflow, pas depuis son échéance planifiée.

Les deux options acceptent des secondes entières strictement positives ou `null`.
Une option omise ou `null` laisse la limite non définie. Les déclenchements
manuels, passages automatiques, démarrages en tampon et rattrapages appliquent
les limites stockées via le lanceur PHP par défaut.

Pour `createFromSpec()`, placez les limites dans l’action :

```php
$schedule = ScheduleManager::createFromSpec(
    scheduleId: 'hourly-invoice-sync',
    spec: ['intervals' => [['every' => 'PT1H']]],
    action: [
        'workflow_class' => InvoiceSyncWorkflow::class,
        'input' => ['hourly'],
        'execution_timeout_seconds' => 120,
        'run_timeout_seconds' => 60,
    ],
);
```

La création et les modifications d’action valident les délais PHP selon les
mêmes règles `StartOptions` que les démarrages directs. Aucun lanceur personnalisé
n’est nécessaire.

Modifiez l’action pour changer les limites des futurs démarrages :

```php
$schedule = ScheduleManager::update($schedule, action: [
    ...$schedule->action,
    'execution_timeout_seconds' => 240,
    'run_timeout_seconds' => 90,
]);
```

L’action est remplacée : conservez donc sa classe de workflow et ses entrées
comme montré. Les exécutions déjà démarrées gardent leurs échéances initiales.
Définissez un champ de délai à `null` pour supprimer sa limite des démarrages suivants.

## Planification avancée {#advanced-scheduling}

Les sections suivantes couvrent les besoins allant au-delà du cron simple : intervalles fixes, mélange cron/intervalles et politiques de chevauchement. Passez-les si vous n’en avez pas besoin.

### Planifications par intervalle {#interval-based-schedules}

En plus de cron, les planifications prennent en charge les intervalles avec des durées ISO 8601. Utilisez `ScheduleManager::createFromSpec()` pour contrôler toute la spécification :

```php
use Workflow\V2\Support\ScheduleManager;

$schedule = ScheduleManager::createFromSpec(
    scheduleId: 'health-check-30m',
    spec: [
        'intervals' => [
            ['every' => 'PT30M'],
        ],
    ],
    action: [
        'workflow_type' => 'health-check',
        'workflow_class' => HealthCheckWorkflow::class,
        'input' => ['region' => 'us-east-1'],
    ],
);
```

### Champs de spécification d’intervalle {#interval-spec-fields}

| Champ | Type | Description |
|---|---|---|
| `every` | `string` | Durée ISO 8601 (`PT30M` pour 30 minutes, `PT1H` pour 1 heure, `P1D` pour 1 jour) |
| `offset` | `string\|null` | Décalage de phase en durée ISO 8601, déplaçant le point d’alignement de l’intervalle |

Le décalage contrôle la position de déclenchement dans le cycle. Un intervalle horaire décalé de 5 minutes se déclenche à `:05`, `:05+1h`, etc. :

```php
$schedule = ScheduleManager::createFromSpec(
    scheduleId: 'offset-hourly',
    spec: [
        'intervals' => [
            ['every' => 'PT1H', 'offset' => 'PT5M'],
        ],
    ],
    action: [
        'workflow_type' => 'sync-workflow',
        'workflow_class' => SyncWorkflow::class,
        'input' => [],
    ],
);
```

### Spécifications mixtes cron et intervalles {#mixed-cron-and-interval-specs}

Une planification peut combiner expressions cron et intervalles. Le moteur évalue toutes les spécifications et retient la prochaine échéance la plus proche :

```php
$schedule = ScheduleManager::createFromSpec(
    scheduleId: 'mixed-schedule',
    spec: [
        'cron_expressions' => ['0 12 * * *'],  // noon daily
        'intervals' => [['every' => 'PT6H']],  // every 6 hours
        'timezone' => 'America/Chicago',
    ],
    action: [
        'workflow_type' => 'report-workflow',
        'workflow_class' => ReportWorkflow::class,
        'input' => [],
    ],
);
```

La méthode `createFromSpec` accepte les mêmes paramètres de cycle de vie que `create()` (`overlapPolicy`, `jitterSeconds`, `maxRuns`, `connection`, `queue`, `namespace`, etc.) sous forme d’arguments nommés distincts.

## Politiques de chevauchement {#overlap-policies}

Si la planification se déclenche pendant que l’exécution précédente est active, la politique de chevauchement décide du comportement :

| Politique | Comportement |
|---|---|
| `Skip` | Ne pas démarrer de nouvelle exécution (par défaut) |
| `BufferOne` | Mettre un déclenchement en tampon, puis ignorer les suivants jusqu’à son vidage. Au prochain `tick()` après la fin de l’exécution active, le déclenchement en tampon s’exécute automatiquement. |
| `BufferAll` | Mettre tous les déclenchements en tampon sans plafond. Ils sont vidés séquentiellement à mesure que les exécutions précédentes se terminent. |
| `AllowAll` | Démarrer quelle que soit la situation de l’exécution précédente |
| `CancelOther` | Annuler l’exécution précédente, puis démarrer la nouvelle |
| `TerminateOther` | Arrêter de force l’exécution précédente, puis démarrer la nouvelle |

## Gérer les planifications {#managing-schedules}

### Suspendre et reprendre {#pause-and-resume}

```php
ScheduleManager::pause($schedule);

// The schedule will not trigger while paused.

ScheduleManager::resume($schedule);
// next_fire_at is recalculated from now.
```

### Modifier {#update}

```php
ScheduleManager::update(
    $schedule,
    cronExpression: '30 3 * * *',
    timezone: 'America/Chicago',
    overlapPolicy: ScheduleOverlapPolicy::AllowAll,
    notes: 'Moved to 3:30 AM CT.',
);
```

Seule une modification de la spécification (expressions cron, intervalles ou fuseau horaire) ou du jitter recalcule `next_fire_at`. Les autres modifications le conservent et ne peuvent donc pas sauter un déclenchement dû. L’événement `ScheduleUpdated` liste dans `changed_fields` uniquement les champs dont la valeur enregistrée a changé.

Une modification qui ne change rien n’enregistre aucun événement et conserve `next_fire_at`, jitter compris. Sur une planification fraîchement chargée, `wasChanged()` sur le modèle renvoyé vaut `false`.

Modifier l’action (type de workflow, arguments, routage de file ou délais) abandonne les déclenchements mis en tampon sous `BufferOne` ou `BufferAll`, car ils ont été capturés pour l’ancienne action. Chaque déclenchement abandonné est enregistré comme un événement `ScheduleTriggerSkipped` avec la raison `action_changed` et son `occurrence_time`.

### Supprimer {#delete}

```php
ScheduleManager::delete($schedule);
```

La suppression est logique : la ligne reste avec le statut `deleted` et un horodatage `deleted_at`. Une planification supprimée ne peut être suspendue, reprise, modifiée ou déclenchée. Son identifiant reste pris. Voir [Appliquer depuis la configuration](#apply-from-configuration).

### Appliquer depuis la configuration {#apply-from-configuration}

Les outils de déploiement peuvent appliquer les mêmes définitions de planification à chaque déploiement. Créez chaque planification, puis modifiez-la si son identifiant est déjà pris :

```php
use Workflow\V2\Exceptions\ScheduleAlreadyExistsException;
use Workflow\V2\Support\ScheduleManager;

try {
    ScheduleManager::create(
        scheduleId: 'daily-invoice-sync',
        workflowClass: InvoiceSyncWorkflow::class,
        cronExpression: '0 2 * * *',
        timezone: 'America/New_York',
    );
} catch (ScheduleAlreadyExistsException $e) {
    if ($e->existingStatus === 'deleted') {
        throw $e; // The id belonged to a deleted schedule. Pick a new id.
    }

    ScheduleManager::update(
        ScheduleManager::findByScheduleId($e->scheduleId, $e->namespace),
        cronExpression: '0 2 * * *',
        timezone: 'America/New_York',
    );
}
```

Réappliquer une définition inchangée n’enregistre rien ; vous pouvez donc l’exécuter à chaque déploiement.

Les identifiants de planification ne sont pas réutilisables. Une planification supprimée, y compris une planification supprimée quand son `max_runs` est épuisé, conserve son identifiant. Créer une planification avec cet identifiant lève `ScheduleAlreadyExistsException` avec `existingStatus` `deleted`. Utilisez un nouvel identifiant.

Le Server natif applique la même règle : créer une planification avec un identifiant pris renvoie `409 schedule_already_exists`. Depuis le Server natif 3.6.0, réappliquer une planification inchangée n'a pas non plus d'effet : aucun événement `ScheduleUpdated` n'est enregistré et `next_fire_at` est conservé. Le résultat de la réponse reste `updated`. Les versions du Server natif antérieures à 3.6.0 enregistrent `ScheduleUpdated` et recalculent `next_fire_at` à chaque modification, même inchangée.

### Décrire {#describe}

```php
$description = ScheduleManager::describe($schedule);

$description->scheduleId;      // 'daily-invoice-sync'
$description->namespace;       // 'default'
$description->status;          // ScheduleStatus::Active
$description->spec;            // ['cron_expressions' => ['0 2 * * *'], 'timezone' => 'America/New_York']
$description->overlapPolicy;   // ScheduleOverlapPolicy::Skip
$description->firesCount;      // 47
$description->nextFireAt;      // DateTimeInterface|null
$description->lastFiredAt;     // DateTimeInterface|null
$description->latestInstanceId; // 'schedule:daily-invoice-sync:...'
$description->jitterSeconds;   // 0
$description->note;            // 'Runs every night at 2 AM ET.'
$description->toArray();       // full array representation
```

### Trouver par identifiant {#find-by-schedule-id}

```php
$schedule = ScheduleManager::findByScheduleId('daily-invoice-sync');
```

## Déclencher les planifications {#triggering-schedules}

### Déclenchement manuel {#manual-trigger}

```php
$instanceId = ScheduleManager::trigger($schedule);
```

Cette opération évalue immédiatement la politique de chevauchement et démarre une exécution si elle l’autorise. Elle renvoie l’identifiant d’instance démarrée, ou `null` si le déclenchement est ignoré.

### Passage d’évaluation des échéances {#tick-evaluate-all-due-schedules}

```php
$results = ScheduleManager::tick();

// Returns rows with schedule_id, instance_id, outcome, occurrence_time,
// last_fired_at, and next_fire_at when those fields apply.
```

`tick()` déclenche les planifications échues, c’est-à-dire les planifications actives dont `next_fire_at` est passé. Chaque appel en démarre au plus `$limit` (`tick(int $limit = 100)`), les plus anciennes d’abord, réparties en round-robin entre les espaces de noms. Les planifications échues au-delà de la limite restent échues pour l’appel suivant. `occurrence_time` est l’échéance observée. Après chaque déclenchement, `next_fire_at` avance depuis l’heure courante jusqu’à la prochaine occurrence cron ou d’intervalle.

### Politique des échéances manquées {#missed-fire-policy}

L’évaluation en direct applique **un déclenchement, puis reprise**. Si le planificateur est arrêté pendant une ou plusieurs échéances nominales, le premier passage après récupération démarre un workflow pour le `next_fire_at` en retard, enregistre cette échéance comme `occurrence_time`, puis avance `next_fire_at` depuis l’heure courante. Les autres occurrences nominales passées pendant l’arrêt sont ignorées par l’évaluation en direct.

La même règle s’applique lorsque le planificateur fonctionne mais ne suit pas le rythme. Une planification qui attend encore un passage quand arrive son échéance nominale suivante se déclenche une fois et ignore les occurrences intermédiaires. Voir [Taille des passages et rafales](#pass-size-and-bursts).

Utilisez `backfill()` si chaque occurrence manquée doit s’exécuter. Le rattrapage énumère explicitement la fenêtre demandée et enregistre chaque occurrence séparément.

### Commande Artisan {#artisan-command}

Exécutez un seul passage en ligne de commande :

```bash
php artisan workflow:v2:schedule-tick
php artisan workflow:v2:schedule-tick --json
php artisan workflow:v2:schedule-tick --limit=500
```

Pour évaluer les planifications en continu, appelez cette commande depuis le planificateur Laravel :

```php
// app/Console/Kernel.php
$schedule->command('workflow:v2:schedule-tick')->everyMinute();
```

### Taille des passages et rafales {#pass-size-and-bursts}

Chaque passage de `workflow:v2:schedule-tick` démarre au plus `limit` planifications échues et, séparément, vide au plus `limit` actions en tampon. `limit` provient de l’option `--limit`, sinon de `workflows.v2.schedules.tick_limit` (`DW_V2_SCHEDULE_TICK_LIMIT`), et vaut 100 par défaut. Une valeur qui n’est pas un entier positif fait échouer la commande sans évaluer aucune planification ; elle n’est jamais remplacée par une autre taille. Le paramètre et l’option nécessitent Workflow 2.16.0 ou ultérieur.

Les deux lots sont répartis en round-robin entre les espaces de noms, les plus anciens d’abord, si bien qu’un espace de noms chargé ne peut pas retarder les autres. Les planifications échues au-delà de `limit` restent échues et sont reprises par le passage suivant. Lorsque `N` planifications arrivent à échéance ensemble, qu’aucune plus ancienne n’est échue et que chaque démarrage réussit, toutes se déclenchent en `ceil(N / limit)` passages au plus. Avec la recette exécutée chaque minute, la dernière démarre jusqu’à `ceil(N / limit) - 1` minutes après la première. Réglez `limit` à une valeur au moins égale à la plus grande rafale attendue.

Ce délai est plus long lorsque :

- un démarrage échoue : l’occurrence reste échue et est retentée lors des passages suivants, si bien qu’une planification qui échoue sans cesse continue d’occuper un emplacement tant qu’elle est la plus ancienne ;
- des planifications arrivées à échéance plus tôt, ou d’autres planifications arrivant à échéance avant l’écoulement de la rafale, sont sélectionnées en premier ;
- les passages s’exécutent en retard ou sont sautés.

En cas de surcharge prolongée, une planification qui attend au-delà de son échéance nominale suivante se déclenche une fois et ignore les occurrences intermédiaires, comme décrit dans [Politique des échéances manquées](#missed-fire-policy). Utilisez `backfill()` si ces occurrences doivent s’exécuter.

Configurez des alertes sur les métriques opérateur `schedules.missed`, `schedules.oldest_overdue_at` et `schedules.max_overdue_ms`, ainsi que sur les hausses de `schedules.failures_total`.

:::note Mettre à niveau une application ayant publié sa configuration avant 2.16.0

Laravel fusionne la configuration d’un paquet dans un fichier de configuration publié une clé de premier niveau à la fois. Une application qui a publié `config/workflows.php` avant 2.16.0 conserve son propre tableau `v2`, donc `DW_V2_SCHEDULE_TICK_LIMIT` n’est pas lu : la commande utilise 100 et accepte toujours `--limit`. Pour utiliser ce paramètre, republiez le fichier de configuration ou ajoutez cette entrée au tableau `v2` de votre fichier publié :

```php
'schedules' => [
    'tick_limit' => env('DW_V2_SCHEDULE_TICK_LIMIT', 100),
],
```

:::

### Server natif {#native-server}

Server natif 3.x évalue lui-même les planifications : il n’y a donc aucune commande à exécuter ni à planifier. Chaque processus Server exécute une boucle de maintenance : il attend 250 ms, vide jusqu’à 100 actions en tampon et démarre jusqu’à 100 planifications échues, triées par `next_fire_at`, puis attend de nouveau. La taille des lots est fixe ; aucun paramètre ne permet de la modifier. Les passages de planification sont sérialisés entre les nœuds Server : ajouter des nœuds n’augmente donc pas le débit. Une rafale de `N` planifications échues se déclenche en `ceil(N / 100)` passages au plus, dans l’ordre des échéances.

Un démarrage refusé par Server est enregistré comme un échec et la planification passe à son occurrence suivante : une planification en échec ne conserve donc pas son emplacement. Une planification dont la spécification ne peut pas être évaluée reste échue et est retentée à chaque passage. La commande `schedule:evaluate --limit` du PHP Server figé ne s’applique pas à Server natif.

## Nombre maximal d’exécutions {#max-runs}

Si `maxRuns` est défini, la planification suit `remaining_actions`. Après le dernier déclenchement autorisé, elle est automatiquement supprimée logiquement.

```php
$schedule = ScheduleManager::create(
    scheduleId: 'one-shot-retry',
    workflowClass: RetryWorkflow::class,
    cronExpression: '*/5 * * * *',
    maxRuns: 3,
);

// After 3 triggers, the schedule status becomes 'deleted'.
```

## Rattrapage {#backfill}

Le rattrapage déclenche les occurrences cron passées manquées, par exemple après une suspension, une panne de déploiement ou une création tardive :

```php
$results = ScheduleManager::backfill(
    $schedule,
    from: new DateTimeImmutable('2026-04-10 00:00:00'),
    to: new DateTimeImmutable('2026-04-14 00:00:00'),
);

// Returns: [['schedule_id' => '...', 'instance_id' => '...|null', 'cron_time' => '...'], ...]
```

Chaque occurrence manquée est déclenchée séquentiellement. La politique de chevauchement s’applique, sauf que **les politiques de tampon (`BufferOne`, `BufferAll`) deviennent `AllowAll` pendant le rattrapage**. Le tampon contrôle le flux en temps réel et n’a pas de sens pour le rattrapage, qui doit lancer chaque occurrence plutôt que remplir un tampon qui ne serait jamais vidé. Vous pouvez aussi remplacer explicitement la politique :

```php
$results = ScheduleManager::backfill(
    $schedule,
    from: new DateTimeImmutable('2026-04-10 00:00:00'),
    to: new DateTimeImmutable('2026-04-14 00:00:00'),
    overlapPolicyOverride: ScheduleOverlapPolicy::AllowAll,
);
```

Le rattrapage respecte `maxRuns`. Si les actions restantes s’épuisent pendant l’opération, elle s’arrête et la planification est supprimée automatiquement.

## Identifiants d’exécution {#run-ids}

Une exécution lancée pour une occurrence de la planification, qu’il s’agisse d’un déclenchement planifié, d’un rattrapage ou d’une action mise en tampon, reçoit un identifiant d’instance de workflow déterministe :

```text
schedule.ns:{namespace hash}:{schedule ID length}:{schedule ID}:backfill:{occurrence}
```

- `{namespace hash}` correspond aux 32 premiers caractères hexadécimaux du SHA-256 du namespace de la planification.
- `{schedule ID length}` est la longueur de l’identifiant de la planification en octets.
- `{occurrence}` est l’heure de l’occurrence en secondes Unix. Le suffixe indique `backfill` pour chaque occurrence, pas seulement pour les rattrapages.
- Si l’identifiant complet dépassait 191 caractères, ou si l’identifiant de la planification contient un caractère hors de `[A-Za-z0-9._:-]`, la partie `{schedule ID length}:{schedule ID}` est remplacée par `h:{SHA-256 de l’identifiant de la planification}` (64 caractères hexadécimaux).

Par exemple, la planification `nightly` du namespace `default` déclenchée le 2026-11-18 à 09:00 UTC lance `schedule.ns:37a8eec1ce19687d132fe29051dca629:7:nightly:backfill:1794992400`.

Le namespace fait partie de l’identifiant : des planifications de même identifiant dans des namespaces différents lancent des instances distinctes. Une occurrence dont l’exécution a déjà été lancée ne l’est pas une seconde fois ; le déclenchement répété est ignoré et enregistré comme `already_fired_occurrence`.

Où le format s’applique :

- **Workflow intégré 2.15.15 et versions ultérieures.** Un `trigger()` manuel n’a pas d’occurrence : son identifiant se termine par l’heure du déclenchement en millisecondes Unix au lieu de `backfill:{occurrence}`. Les exécutions lancées par des versions antérieures conservent leurs identifiants `schedule:{scheduleId}:{suffix}`.
- **Server natif 3.13.0 et versions ultérieures.** Les déclenchements manuels n’ont pas d’occurrence et conservent des identifiants générés par le serveur. Les exécutions lancées par des versions antérieures du Server conservent leurs identifiants générés.

## Lire l’occurrence dans le code du workflow {#reading-the-occurrence-in-workflow-code}

Une planification transmet les mêmes arguments à chaque exécution, y compris celles issues d’un rattrapage. Pour savoir quelle occurrence une exécution représente, appelez `$this->scheduleOrigin()` dans le workflow. Cette méthode renvoie un `Workflow\V2\Support\ScheduleOrigin`, ou `null` pour une exécution qu’aucune planification n’a lancée. Elle est disponible à partir de Workflow intégré 2.30.0.

- `scheduleId` est l’identifiant de la planification.
- `occurrenceTime` est l’heure évaluée par le planificateur, sous forme de `DateTimeImmutable`. Pour un passage, c’est l’échéance avec jitter. Pour un rattrapage, c’est l’occurrence passée énumérée. Elle vaut `null` pour un `trigger()` manuel, qui n’a pas d’occurrence.
- `triggerNumber` indique le rang de ce déclenchement de la planification, à partir de 1.

La valeur provient de l’événement d’historique `ScheduleTriggered` propre à l’exécution, validé avec le démarrage de l’exécution. Elle est disponible dès la première tâche de workflow et reste identique à chaque rejeu. Ce n’est ni l’heure de démarrage de l’exécution ni `Workflow::now()` : elle ne dérive donc pas avec le jitter, les retards du planificateur ou les démarrages en tampon.

Un rapport quotidien qui traite la journée précédant son occurrence :

```php
use Workflow\V2\Workflow;

final class DailyReportWorkflow extends Workflow
{
    public function handle(): mixed
    {
        $windowEnd = $this->scheduleOrigin()?->occurrenceTime
            ?? throw new LogicException('Start this workflow from a schedule.');
        $windowStart = $windowEnd->modify('-1 day');

        return Workflow::activity(
            BuildReport::class,
            $windowStart->format(DATE_ATOM),
            $windowEnd->format(DATE_ATOM),
        );
    }
}
```

Avec un cron `0 0 * * *` et du jitter, un passage déclenché à 00:00:12 UTC le 2026-11-18 couvre la période du 2026-11-17T00:00:12 au 2026-11-18T00:00:12. Un rattrapage couvrant les occurrences de minuit des 1er, 2 et 3 novembre lance trois exécutions dont les fenêtres se terminent à ces minuits, même si toutes trois démarrent maintenant.

Exécutions qui conservent l’origine :

- **Continuation.** Le successeur appartient à la même exécution planifiée. Il enregistre le `ScheduleTriggered` de son prédécesseur juste après son démarrage et lit la même origine. Le Server natif procède ainsi depuis 3.5.0.
- **Nouvelles tentatives et redrive.** Les nouvelles tentatives d’activité ont lieu dans l’exécution et voient donc la même origine. Une exécution lancée par une planification n’est jamais retentée comme nouvelle exécution, et le redrive d’une exécution échouée lancée par une planification est refusé avec `unsupported_history`. Aucune exécution retentée ne peut perdre l’origine.
- **Déclenchements ultérieurs.** Chaque déclenchement, passage ou rattrapage, lance sa propre exécution avec sa propre origine.

Les exécutions lancées avant l’existence de cette API possèdent déjà l’événement et lisent donc aussi leur origine. Les historiques sans cet événement renvoient `null`.

Les workers en mode service lisent la même valeur depuis leur contexte de workflow. Utilisez-les avec Server natif 3.13.0 ou une version ultérieure, qui enregistre l’événement `ScheduleTriggered` qu’ils lisent.

- SDK PHP 3.13.0 et versions ultérieures : `WorkflowContext::scheduleOrigin()`.
- SDK Python 2.19.0 et versions ultérieures : `ctx.schedule_origin`.
- SDK Rust 4.19.0 et versions ultérieures : `ctx.schedule_origin()`.

## Routage par file {#queue-routing}

Si `connection` ou `queue` est défini, les workflows déclenchés utilisent ce routage plutôt que la valeur par défaut de leur classe :

```php
$schedule = ScheduleManager::create(
    scheduleId: 'priority-sync',
    workflowClass: InvoiceSyncWorkflow::class,
    cronExpression: '0 * * * *',
    connection: 'redis',
    queue: 'high-priority',
);

// Every triggered run dispatches to redis/high-priority,
// regardless of InvoiceSyncWorkflow's default routing.
```

L’ordre de priorité est : champs de planification → valeurs par défaut de la classe → configuration globale des files.

## Décalage aléatoire {#jitter}

Des planifications de même expression cron se déclenchent au même instant et créent un pic simultané. `jitterSeconds` répartit les déclenchements dans une fenêtre aléatoire pour lisser la charge.

```php
$schedule = ScheduleManager::create(
    scheduleId: 'hourly-report',
    workflowClass: ReportWorkflow::class,
    cronExpression: '0 * * * *',
    jitterSeconds: 300, // fire within 0–300 seconds after the top of the hour
);
```

Si `jitterSeconds` est défini, chaque `next_fire_at` calculé est décalé d’une valeur aléatoire entre 0 et `jitterSeconds` inclus. Le tirage est renouvelé à chaque calcul de la prochaine échéance, après un déclenchement, une reprise ou une modification.

Le décalage ne concerne que l’échéance d’évaluation stockée en base. Le rattrapage utilise toujours les heures cron canoniques sans décalage pour respecter les limites exactes des occurrences.

Définir `jitterSeconds` à `0` (par défaut) désactive tout décalage. Les échéances correspondent exactement à cron.

## Types d’événements d’historique {#history-event-types}

Le cycle de vie des planifications est enregistré dans deux flux distincts :

- **Filiation d’exécution.** Lorsqu’une planification déclenche un workflow,
  un événement `ScheduleTriggered` est ajouté à l’historique de l’exécution
  (`workflow_history_events`), fournissant un lien vérifiable vers la
  planification qui l’a démarrée.
- **Flux d’audit de planification.** Chaque transition est enregistrée dans
  son journal d’audit (`workflow_schedule_history_events`) avec un champ
  `sequence` strictement croissant. Ce flux fait autorité sur ce qui est
  arrivé à la planification ; l’historique d’exécution fait autorité sur
  la raison de son démarrage.

Les deux flux utilisent la même énumération `HistoryEventType` et le même
registre de clés `HistoryEventPayloadContract`. Les noms d’événements et
structures de données restent donc synchronisés.

### Événement de filiation sur l’exécution démarrée {#run-lineage-event-on-the-started-workflow-run}

`ScheduleTriggered` est ajouté à l’historique du workflow déclenché avec les
clés suivantes :

- `schedule_id` : identifiant visible de la planification.
- `schedule_ulid` : clé primaire ULID interne.
- `cron_expression`, `timezone`, `overlap_policy` : expression cron principale,
  fuseau IANA et politique de chevauchement active au déclenchement.
- `trigger_number` : numéro du déclenchement, commençant à 1.
- `occurrence_time` : échéance évaluée par le planificateur. Les déclenchements
  par passage enregistrent le `next_fire_at` dû ; ceux du rattrapage enregistrent
  l’occurrence énumérée. Si le décalage aléatoire est activé, la valeur des
  passages inclut l’échéance décalée stockée sur la planification.

### Flux d’audit sur la planification {#schedule-audit-stream-on-the-schedule-itself}

Chaque transition est enregistrée dans le flux d’audit propre à la planification.
Les séquences commencent à `1` pour `ScheduleCreated` et augmentent de façon
monotone par planification.

| Événement | Moment d’enregistrement | Clés des données |
| --- | --- | --- |
| `ScheduleCreated` | Création de la planification | `spec`, `action`, `overlap_policy`, `next_fire_at`, `command_context` |
| `SchedulePaused` | Suspension | `reason`, `paused_at`, `command_context` |
| `ScheduleResumed` | Reprise | `next_fire_at`, `command_context` |
| `ScheduleUpdated` | Modification du cron, fuseau, spécification, action ou politique | `changed_fields`, `spec`, `action`, `overlap_policy`, `next_fire_at`, `command_context` |
| `ScheduleTriggered` | Démarrage d’un workflow depuis la planification | `workflow_instance_id`, `workflow_run_id`, `outcome`, `effective_overlap_policy`, `trigger_number`, `occurrence_time`, `command_context` |
| `ScheduleTriggerSkipped` | Déclenchement ignoré pour chevauchement, statut non déclenchable ou actions épuisées | `reason`, `skipped_trigger_count`, `last_skipped_at`, `occurrence_time`, `command_context` |
| `ScheduleDeleted` | Suppression logique explicite ou après épuisement de `max_runs` (`reason: max_runs_exhausted`) | `reason`, `deleted_at`, `command_context` |

`command_context` porte le principal, l’identifiant de requête, la source et
la raison enregistrés par `ScheduleManager` si l’appelant passe un
`CommandContext`. Ce champ est facultatif : sans contexte, la clé est omise
plutôt que d’écrire une valeur vide.

### Stabilité du contrat des données {#payload-contract-stability}

Les clés des deux tableaux sont déclarées dans
`Workflow\V2\Support\HistoryEventPayloadContract`, vérifiées à chaque écriture
et fixées par les tests du package workflow. Ajouter une clé à un événement
de planification change le format réseau et suit les règles de modification
des événements d’historique du
[contrat de compatibilité des versions](../compatibility.md).

### Rétention {#retention}

Dans une application Laravel embarquée, Workflow conserve par défaut jusqu’à 1 000 instantanés
d’audit par planification à partir de la version 2.29.0. Le premier événement, généralement
`ScheduleCreated`, et les événements les plus récents gardent leurs numéros de séquence. Pour
modifier le plafond, définissez `DW_V2_SCHEDULE_AUDIT_HISTORY_LIMIT` ou
`workflows.v2.schedules.audit_history_limit` sur un entier supérieur ou égal à 2.

Chaque ajout à l’audit supprime jusqu’à 100 anciens instantanés. Pour réduire manuellement
l’historique d’une planification existante, répétez cette commande jusqu’à ce que `retained_events`
soit inférieur ou égal à `configured_limit`.

```sh
php artisan workflow:v2:schedule-audit-prune --namespace=orders --schedule=daily-invoices
```

La suppression d’une planification par l’API enregistre `ScheduleDeleted` et préserve l’historique
d’audit conservé ainsi que les preuves de déclenchement. Une fois la ligne de planification
supprimée physiquement, nettoyez ses enregistrements orphelins dans cet espace de noms exact.

```sh
php artisan workflow:v2:schedule-audit-prune --namespace=orders --limit=500
```

La limite de nettoyage porte sur le total des événements d’audit et des preuves de déclenchement.
Répétez la commande jusqu’à ce que `audit_events_deleted` et `occurrences_deleted` soient tous deux
à zéro. Utilisez `--null-namespace` à la place de `--namespace` pour les anciennes lignes dont
l’espace de noms vaut `NULL` en SQL.

Avant d’activer le plafond, appliquez la migration des occurrences de planification et arrêtez les
anciens planificateurs et processus qui écrivent les planifications. Pour une mise à niveau
progressive, donnez à `workflows.v2.schedules.audit_history_limit` la valeur PHP `null` jusqu’à
l’arrêt de ces processus. Les preuves de déclenchement restent disponibles après la suppression
d’instantanés et continuent d’empêcher les démarrages en double. [Instructions de mise à
niveau](https://github.com/durable-workflow/workflow/releases/tag/2.29.0)

### Visibilité {#visibility}

Le flux d’audit est exposé par chaque interface opérateur :

- **Dans le processus (Eloquent).** `WorkflowSchedule::historyEvents()`
  (résolu via `ConfiguredV2Models::query(
  'schedule_history_event_model', ...)`) renvoie le flux d’une planification
  depuis l’application hôte.
- **HTTP Waterline.**
  `GET /waterline/api/v2/schedules/{scheduleId}/history` renvoie le flux avec
  pagination par curseur `limit` (1 à 500, 100 par défaut) et `after_sequence`.
  La réponse est limitée à l’espace de noms Waterline : chaque locataire ne voit
  que ses lignes d’audit.
- **Interface Waterline.** L’action **Historique** de chaque ligne du registre
  ouvre une fenêtre affichant le flux. Les événements montrent séquence,
  horodatage enregistré, type, identifiants liés d’instance et d’exécution,
  ainsi que les données formatées. **Charger plus** avance le curseur par lots de 100.
- **HTTP du serveur autonome.**
  `GET /api/schedules/{scheduleId}/history` renvoie le même flux, le même contrat
  de pagination et les mêmes règles de portée `X-Namespace`. L’historique reste
  disponible après suppression logique pour reconstruire une planification retirée.
- **CLI.** `dw schedule:history <schedule-id>` affiche le flux en tableau
  (`Seq`, `Event`, `Recorded At`, `Workflow Refs`) avec l’indication
  **D’autres événements sont disponibles** si `has_more` vaut true. `--limit` et
  `--after-sequence` sont transmis au serveur, `--all` parcourt tous les
  événements restants et `--output=json` / `--output=jsonl` produisent des
  sorties structurées (`jsonl` omet l’enveloppe de curseur : chaque ligne est
  un événement autonome).
- **SDK Python.** `Client.get_schedule_history(schedule_id, *, limit=None,
  after_sequence=None)` renvoie une `ScheduleHistoryPage`, et
  `Client.iter_schedule_history(schedule_id, *, limit=None, after_sequence=None)`
  est un `AsyncIterator[ScheduleHistoryEvent]` parcourant tout le flux avec les
  mêmes arguments nommés. `ScheduleHandle` expose les méthodes de commodité
  correspondantes `.history(...)` et `.iter_history(...)`. `limit` est borné
  côté serveur entre 1 et 500 (100 par défaut) et `after_sequence` est un curseur
  positif ou nul issu du `next_cursor` de la page précédente.

Toutes ces interfaces lisent la même table `workflow_schedule_history_events`.
Le contrat décrit dans [Stabilité du contrat des données](#payload-contract-stability)
s’applique quelle que soit l’interface utilisée.

### Migration des planifications antérieures à l’audit {#migration-behavior-for-pre-audit-schedules}

Le flux d’audit a été introduit avec la table `workflow_schedule_history_events`.
Les planifications créées avant cette migration n’ont pas d’événement rétroactif
`ScheduleCreated`. `ScheduleManager` n’enregistre l’audit qu’au moment des
transitions. La migration ne génère pas d’événement de rattrapage pour les
planifications existantes.

Conséquences pour les opérateurs :

- Le flux d’une planification existante est vide jusqu’à sa prochaine transition.
  Suspension, reprise, modification, déclenchement, déclenchement ignoré ou
  suppression ajoutent ensuite des événements normalement.
- Les séquences commencent toujours à `1` et augmentent par planification.
  Si le premier événement d’une ancienne planification est `SchedulePaused`,
  il aura `sequence = 1`. L’absence de `ScheduleCreated` antérieur est attendue.
- `ScheduleTriggered` et `ScheduleTriggerSkipped` sont écrits à chaque passage
  évaluant la planification. Les planifications cron accumulent donc des lignes
  d’audit après migration sans intervention.
- Aucune action opérateur n’est requise pour activer l’audit. Il est toujours
  actif, mais reste sans ligne jusqu’au premier événement après migration.

## Suivi des déclenchements ignorés {#skip-tracking}

Lorsqu’un déclenchement est ignoré pour chevauchement, statut non déclenchable ou actions épuisées, la planification le suit :

- `last_skip_reason` : raison du dernier déclenchement ignoré (`overlap_policy_skip`, `status_not_triggerable`, `remaining_actions_exhausted`, par exemple)
- `last_skipped_at` : moment où il a été ignoré
- `skipped_trigger_count` : nombre cumulé de déclenchements ignorés

Ces champs figurent dans `ScheduleManager::describe()` et l’API de détails des planifications Waterline.

## Portée par espace de noms {#namespace-scoping}

Les planifications appartiennent à un espace de noms. Si `namespace` est passé à `create()` ou `createFromSpec()`, elles sont limitées à cet espace. Sinon, elles héritent du `workflows.v2.namespace` configuré (`'default'` par défaut).

Les identifiants sont uniques dans un espace de noms : un même `scheduleId` peut exister dans plusieurs espaces sans conflit.

Le lanceur PHP standard transmet l’espace de noms stocké à l’instance,
l’exécution et aux tâches durables. Un changement ultérieur de l’espace de noms
par défaut de l’application ne déplace pas les exécutions d’une planification
existante. Utilisez Workflow 2.4.2 ou ultérieur pour cette propagation.

```php
$schedule = ScheduleManager::create(
    scheduleId: 'daily-sync',
    workflowClass: SyncWorkflow::class,
    cronExpression: '0 2 * * *',
    namespace: 'billing',
);

// Find by schedule ID within a namespace:
$found = ScheduleManager::findByScheduleId('daily-sync', namespace: 'billing');
```

Si Waterline est configuré avec un espace de noms (`waterline.namespace`), les listes et points de terminaison de détails se limitent automatiquement à cet espace. Les déploiements multilocataires n’affichent donc que les planifications de l’espace de l’opérateur.

## Base de données {#database}

La table `workflow_schedules` est créée par la migration `2026_04_14_000157`. La classe de modèle se configure via `workflows.v2.schedule_model`.

Si votre déploiement exécute les migrations du package avec celles de l’application, la migration 157 détecte une table `workflow_schedules` existante : elle la conserve si son schéma correspond déjà au package, et la remplace si une ancienne migration de compatibilité l’a créée avec un autre schéma.
