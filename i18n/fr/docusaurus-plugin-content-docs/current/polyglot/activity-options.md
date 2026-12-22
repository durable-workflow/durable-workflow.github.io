---
sidebar_position: 6
title: Options d’activité selon le SDK
description: Faire correspondre les options de file, de nouvelle tentative et de timeout des activités entre les SDK Go, PHP, Python, Rust et TypeScript, avec leurs unités et le champ du Server que chacune définit.
tags:
  - Go
  - PHP
  - Python
  - Rust
  - TypeScript
  - activities
keywords:
  - options d’activité
  - politique de nouvelles tentatives
  - backoff_seconds
  - backoff_intervals
  - start_to_close_timeout
---

# Options d’activité selon le SDK {#activity-options-across-sdks}

Un workflow écrit dans un langage peut appeler une activité exécutée par un worker dans un
autre langage. Les SDK Go, PHP, Python, Rust et TypeScript nomment certaines options d’activité différemment et
utilisent des unités différentes, mais chaque option définit le même champ de la commande
`schedule_activity`. Le Server applique ce champ de la même façon, quel que soit le SDK qui
l’a envoyé.

## Le même appel d’activité dans chaque SDK {#the-same-call}

Chaque appel ci-dessous exécute `payments.capture` sur la file `payments`. Il autorise cinq
tentatives, avec des délais de 1, 2, 4 et 8 secondes avant les nouvelles tentatives, ne
retente jamais un échec `CardDeclined`, et limite une tentative à 30 secondes et l’activité
entière à 10 minutes.

```go
receipt, err := workflow.CallActivityWithOptions(ctx, CapturePayment, CaptureInput{OrderID: orderID},
	workflow.ActivityOptions{
		TaskQueue:              "payments",
		StartToCloseTimeout:    30 * time.Second,
		ScheduleToCloseTimeout: 10 * time.Minute,
		RetryPolicy: &workflow.ActivityRetryPolicy{
			MaxAttempts:            5,
			Backoff:                []time.Duration{1 * time.Second, 2 * time.Second, 4 * time.Second, 8 * time.Second},
			NonRetryableErrorTypes: []string{"CardDeclined"},
		},
	})
```

En Go, `CapturePayment` est la référence typée
`dw.Activity[CaptureInput, string]("payments.capture")`.

```php
$receipt = $context->activity('payments.capture', [$orderId], [
    'queue' => 'payments',
    'start_to_close_timeout' => 30,
    'schedule_to_close_timeout' => '10 minutes',
    'retry_policy' => [
        'max_attempts' => 5,
        'backoff_seconds' => [1, 2, 4, 8],
        'non_retryable_error_types' => ['CardDeclined'],
    ],
]);
```

```python
from durable_workflow import ActivityRetryPolicy

receipt = yield ctx.schedule_activity(
    "payments.capture",
    [order_id],
    queue="payments",
    start_to_close_timeout=30,
    schedule_to_close_timeout=600,
    retry_policy=ActivityRetryPolicy(
        max_attempts=5,
        backoff_seconds=[1, 2, 4, 8],
        non_retryable_error_types=["CardDeclined"],
    ),
)
```

```rust
use std::time::Duration;

use durable_workflow::{ActivityOptions, ActivityRetryPolicy};

let receipt: String = ctx
    .activity_typed_with_options(
        "payments.capture",
        ActivityOptions::new()
            .task_queue("payments")
            .start_to_close_timeout(Duration::from_secs(30))
            .schedule_to_close_timeout(Duration::from_secs(10 * 60))
            .retry_policy(
                ActivityRetryPolicy::new(5)
                    .backoff_intervals([1, 2, 4, 8].map(Duration::from_secs))
                    .non_retryable_error_type("CardDeclined"),
            ),
        order_id,
    )
    .await?;
```

```ts
import { defineActivity, defineWorkflow, withActivityOptions } from '@durable-workflow/sdk/workflow';

const capturePayment = defineActivity<[orderId: string], string>('payments.capture');

export const checkout = defineWorkflow('orders.checkout', async (ctx, orderId: string) => {
  const receipt = await ctx.activity(
    withActivityOptions(capturePayment, {
      taskQueue: 'payments',
      startToCloseTimeout: 30,
      scheduleToCloseTimeout: 600,
      retryPolicy: { maxAttempts: 5, backoffSeconds: [1, 2, 4, 8], nonRetryableErrorTypes: ['CardDeclined'] },
    }),
    orderId,
  );
  return receipt;
});
```

## Correspondance des options {#option-mapping}

En Go, les options sont des champs de `workflow.ActivityOptions`, et les champs de nouvelle
tentative se trouvent sur `workflow.ActivityRetryPolicy` ; elles sont passées à
`workflow.CallActivityWithOptions` ou `workflow.PrepareActivityWithOptions`. En PHP, les options sont les clés du tableau d’options passé à `$context->activity()`. En
Python, ce sont des arguments nommés de `ctx.schedule_activity()`, et les champs de nouvelle
tentative se trouvent sur `ActivityRetryPolicy`. En Rust, ce sont des méthodes de
`ActivityOptions` et `ActivityRetryPolicy`, passées à `ctx.activity_with_options` ou
`ctx.activity_typed_with_options`. En TypeScript, les options sont des champs de
`ActivityOptions`, avec les champs de nouvelle tentative dans `retryPolicy`, définis sur la
référence avec `defineActivity(name, options)` ou pour un appel avec
`withActivityOptions(reference, options)`. Chaque option définit le
[champ de `schedule_activity`](./worker-protocol.md#command-types) de la dernière colonne.

| Option | Go | PHP | Python | Rust | TypeScript | Champ du Server |
| --- | --- | --- | --- | --- | --- | --- |
| File de tâches | `TaskQueue: "payments"` | `'queue' => 'payments'` | `queue="payments"` | `.task_queue("payments")` | `taskQueue: 'payments'` | `queue` |
| Tentatives, la première comprise | `RetryPolicy: &workflow.ActivityRetryPolicy{MaxAttempts: 5}` | `'retry_policy' => ['max_attempts' => 5]` | `ActivityRetryPolicy(max_attempts=5)` | `ActivityRetryPolicy::new(5)` | `retryPolicy: { maxAttempts: 5 }` | `retry_policy.max_attempts` |
| Délais avant les nouvelles tentatives | `Backoff: []time.Duration{..}` dans `RetryPolicy`, en secondes entières | `'backoff_seconds' => [1, 2, 4]` dans `retry_policy`, en secondes entières | `backoff_seconds=[1, 2, 4]`, en secondes entières, ou `ActivityRetryPolicy.exponential(..)` | `.backoff_intervals([..])` avec des valeurs `Duration`, ou `.exponential_backoff(initial, coefficient, maximum)` | `backoffSeconds: [1, 2, 4]` dans `retryPolicy`, en secondes entières | `retry_policy.backoff_seconds` |
| Types d’échec jamais retentés | `NonRetryableErrorTypes: []string{..}` dans `RetryPolicy` | `'non_retryable_error_types' => [..]` dans `retry_policy` | `non_retryable_error_types=[..]` | `.non_retryable_error_types([..])` ou `.non_retryable_error_type(..)` | `nonRetryableErrorTypes: [..]` dans `retryPolicy` | `retry_policy.non_retryable_error_types` |
| Une tentative, du début à la fin | `StartToCloseTimeout: 30 * time.Second` | `'start_to_close_timeout' => 30` | `start_to_close_timeout=30` | `.start_to_close_timeout(Duration)` | `startToCloseTimeout: 30` | `start_to_close_timeout` |
| Attente dans la file avant le début d’une tentative | `ScheduleToStartTimeout: time.Minute` | `'schedule_to_start_timeout' => 60` | `schedule_to_start_timeout=60` | `.schedule_to_start_timeout(Duration)` | `scheduleToStartTimeout: 60` | `schedule_to_start_timeout` |
| L’activité entière, toutes tentatives comprises | `ScheduleToCloseTimeout: 10 * time.Minute` | `'schedule_to_close_timeout' => 600` | `schedule_to_close_timeout=600` | `.schedule_to_close_timeout(Duration)` | `scheduleToCloseTimeout: 600` | `schedule_to_close_timeout` |
| Intervalle maximal entre deux heartbeats | `HeartbeatTimeout: 15 * time.Second` | `'heartbeat_timeout' => 15` | `heartbeat_timeout=15` | `.heartbeat_timeout(Duration)` | `heartbeatTimeout: 15` | `heartbeat_timeout` |

L’option de file s’appelle `TaskQueue` en Go, `queue` en PHP et en Python, `task_queue` en Rust et
`taskQueue` en TypeScript. Les cinq définissent le même champ `queue`. Un `TaskQueue` vide en Go utilise la file du workflow.

## Nombre de tentatives par défaut {#default-attempts}

**Sans politique de nouvelles tentatives, une activité n’a droit qu’à une tentative.** Les cinq SDK n’envoient
aucune politique quand vous n’en définissez pas, et le Server autorise alors une seule tentative.

Une tentative démarrée est consommée quand l’activité échoue, dépasse un délai ou perd son worker. L’activité ne
s’exécute de nouveau que s’il reste des tentatives. S’il n’en reste aucune, elle échoue, et l’exécution échoue
aussi, sauf si le workflow traite l’échec.

Définissez une politique de nouvelles tentatives pour chaque activité qui peut être répétée sans danger. Pour
celles qui ne le peuvent pas, gardez la limite à 1 et traitez l’échec dans le workflow.

Une politique qui omet le nombre de tentatives en autorise aussi une seule, sauf en Python, où
`ActivityRetryPolicy()` en autorise trois.

Les [activités locales](../features/local-activities.md#worker-loss-and-replay) ont la même valeur par défaut,
mais la perte d’un worker peut les faire s’exécuter de nouveau, quoi que dise la politique.

## Délai par défaut des activités distantes {#default-remote-activity-deadline}

Depuis Native Server 3.35.0, une activité distante nouvellement planifiée dispose d’une heure à compter du début de la tentative si aucun délai start-to-close, schedule-to-close ou de heartbeat n’est défini. Un délai schedule-to-start limite l’attente en file et laisse ce délai par défaut en vigueur. Cette règle s’applique aussi aux activités distantes autonomes.

Attribuez un entier positif à `default_activity_start_to_close_timeout_seconds` lors de la création ou de la mise à jour d’un namespace. Utilisez `null` pour rétablir la valeur de 3 600 secondes. Le serveur enregistre le délai effectif à la planification et l’applique à chaque tentative, y compris les nouvelles tentatives. Les activités déjà planifiées conservent leur politique enregistrée.

## Unités {#units}

Le Server enregistre chaque timeout et chaque délai de nouvelle tentative en secondes entières.

- En **Go**, les timeouts et les entrées de `Backoff` sont des valeurs `time.Duration` qui doivent
  être des secondes entières ; le SDK refuse une valeur fractionnaire au lieu de l’arrondir. Un
  timeout nul laisse ce délai au Server. Un `MaxAttempts` nul dans une `RetryPolicy` signifie une
  seule tentative.
- En **PHP**, les timeouts acceptent des secondes sous forme d’entier ou de flottant, une
  chaîne comme `'10 minutes'`, ou un `DateInterval` ou `CarbonInterval`. Les formes de durée
  autres que les secondes nécessitent PHP SDK 3.9.0 ou une version ultérieure. Chaque valeur
  est arrondie à la seconde entière supérieure, et le timeout d’une activité doit être d’au
  moins une seconde. `backoff_seconds` liste des secondes entières.
- En **Python**, les timeouts sont des secondes entières et doivent être d’au moins une
  seconde. `backoff_seconds` liste des secondes entières. `ActivityRetryPolicy.exponential(..)`
  et les champs `initial_interval_seconds` et `maximum_interval_seconds` acceptent des fractions
  de seconde, et chaque délai généré est arrondi à la seconde entière supérieure.
- En **Rust**, les timeouts et les délais sont des valeurs `std::time::Duration`. Chacun est
  arrondi à la seconde entière supérieure : `Duration::from_millis(100)` devient donc une
  seconde. Un timeout doit être strictement positif.
- En **TypeScript**, les timeouts et les entrées de `backoffSeconds` sont des secondes entières.
  Un timeout doit être un entier positif et un délai un entier positif ou nul ; le SDK refuse
  toute autre valeur avec une `TypeError` au lieu de l’arrondir.

`max_attempts` compte toutes les tentatives, la première comprise. Quand il y a plus de
nouvelles tentatives que de délais, le dernier délai se répète : cinq tentatives avec
`backoff_seconds` `[1, 2]` attendent 1, 2, 2 et 2 secondes. Le Server enregistre la politique
quand il planifie l’activité, et les nouvelles tentatives conservent cette politique enregistrée
même si le code du workflow change ensuite.

## Classifier un échec dans plusieurs SDK {#portable-activity-failures}

Une période comptable clôturée est un échec métier. Signalez le même type et le même message dans chaque gestionnaire d’activité en mode service. Ces exemples indiquent au worker d’arrêter les nouvelles tentatives.

**Go**

```go
return "", &dw.ApplicationError{
	Type:         "ledger.period_closed",
	Message:      "The ledger period is closed.",
	NonRetryable: true,
}
```

**PHP**

```php
use DurableWorkflow\Exception\ActivityFailure;

throw ActivityFailure::nonRetryable('ledger.period_closed', 'The ledger period is closed.');
```

**Python**

```python
from durable_workflow import ActivityFailure

raise ActivityFailure("ledger.period_closed", "The ledger period is closed.", non_retryable=True)
```

**Rust**

```rust
use durable_workflow::ActivityError;

return Err(ActivityError::new("ledger.period_closed", "The ledger period is closed.")
    .non_retryable(true)
    .into());
```

**TypeScript**

```ts
import { ApplicationFailure } from '@durable-workflow/sdk';

throw ApplicationFailure.nonRetryable('The ledger period is closed.', 'ledger.period_closed');
```

Une activité peut aussi signaler le même type sans activer l’indicateur d’arrêt. Pour arrêter les tentatives depuis le workflow, indiquez `ledger.period_closed` dans `non_retryable_error_types`. La comparaison porte sur le type complet et respecte la casse, pour les activités distantes comme pour les activités locales. Consultez `exception_type` et `non_retryable` dans l’événement terminal `ActivityFailed` de l’historique.

Les essais avec les SDK installés ont confirmé le type signalé et une seule tentative. [PHP et Rust](https://github.com/durable-workflow/.github/issues/530#issuecomment-7358919036) · [Python](https://github.com/durable-workflow/.github/issues/530#issuecomment-7357036617)

## Pages associées {#related-pages}

- [Activités dans le SDK Go](./go.md#activities)
- [Durées dans le SDK PHP](./php.md#durations)
- [SDK Python](./python.md)
- [Délais de nouvelle tentative des activités dans le SDK Rust](./rust.md#activity-retry-backoff)
- [Activités dans le SDK TypeScript](./typescript.md#activities)
- [Types de commandes du protocole worker](./worker-protocol.md#command-types)
- [Enregistrer les handlers du pont Laravel](./php.md#laravel-bridge-handlers), pour que le
  worker PHP serve les activités appelées depuis d’autres langages
