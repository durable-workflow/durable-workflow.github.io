---
sidebar_position: 2
title: Activités
description: Définir une activité, l’appeler depuis un workflow avec des relances et des limites de temps, faire en sorte qu’une seconde exécution ne nuise pas, et arrêter les relances pour un échec sans remède, en Go, PHP, Python, Rust et TypeScript.
tags:
  - activities
  - retries
  - timeouts
keywords:
  - définir une activité
  - politique de relance d’activité
  - délai d’expiration d’activité
  - clé d’idempotence
  - erreur non relançable
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Activités {#activities}

Une activité est une étape qui touche à quelque chose en dehors du workflow,
comme une requête d’API, une écriture en base de données ou un e-mail. Le Server
la place dans une file de tâches, un worker l’exécute, et le résultat entre dans
l’historique. Lors de la relecture, le workflow reçoit le résultat enregistré et
l’activité ne s’exécute pas de nouveau.

## Définir et appeler une activité {#define-and-call}

Chaque exemple définit `orders.charge` et l’appelle sur la file `payments`. Il
autorise cinq tentatives, espacées de 1, 2, 4 et 8 secondes, et 30 secondes pour
chaque tentative.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type ChargeInput struct {
	OrderID string
	Amount  int64
}

var Charge = dw.Activity[ChargeInput, string]("orders.charge")

func charge(ctx context.Context, input ChargeInput) (string, error) {
	worker.ActivityLogger(ctx).Info("charging", "order", input.OrderID)
	return "receipt-" + input.OrderID, nil
}

func chargeOrder(ctx workflow.Context, input ChargeInput) (string, error) {
	return workflow.CallActivityWithOptions(ctx, Charge, input, workflow.ActivityOptions{
		TaskQueue:           "payments",
		StartToCloseTimeout: 30 * time.Second,
		RetryPolicy: &workflow.ActivityRetryPolicy{
			MaxAttempts: 5,
			Backoff:     []time.Duration{1 * time.Second, 2 * time.Second, 4 * time.Second, 8 * time.Second},
		},
	})
}
```


</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Activity;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\ActivityContext;
use DurableWorkflow\Worker\WorkflowContext;

final class PaymentActivities
{
    #[Activity('orders.charge')]
    public function charge(ActivityContext $context, string $orderId, int $amount): string
    {
        return "receipt-{$orderId}";
    }
}

final class ChargeOrderWorkflow
{
    #[Workflow('orders.charge-order')]
    public function run(WorkflowContext $context, string $orderId, int $amount): string
    {
        return $context->activity('orders.charge', [$orderId, $amount], [
            'queue' => 'payments',
            'start_to_close_timeout' => 30,
            'retry_policy' => [
                'max_attempts' => 5,
                'backoff_seconds' => [1, 2, 4, 8],
            ],
        ]);
    }
}
```


</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import ActivityRetryPolicy, activity, workflow


@activity.defn(name="orders.charge")
async def charge(order_id: str, amount: int) -> str:
    return f"receipt-{order_id}"


@workflow.defn(name="orders.charge-order")
class ChargeOrderWorkflow:
    def run(self, ctx, order_id, amount):
        return (yield ctx.schedule_activity(
            "orders.charge",
            [order_id, amount],
            queue="payments",
            start_to_close_timeout=30,
            retry_policy=ActivityRetryPolicy(max_attempts=5, backoff_seconds=[1, 2, 4, 8]),
        ))
```


</TabItem>
<TabItem value="rust" label="Rust">

```rust
use std::time::Duration;

use durable_workflow::{ActivityOptions, ActivityRetryPolicy, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_typed_activity_args(
        "orders.charge",
        |_ctx, (order_id, _amount): (String, u64)| async move {
            Ok(format!("receipt-{order_id}"))
        },
    );

    worker.register_workflow("orders.charge-order", |ctx, input| async move {
        ctx.activity_with_options(
            "orders.charge",
            ActivityOptions::new()
                .task_queue("payments")
                .start_to_close_timeout(Duration::from_secs(30))
                .retry_policy(
                    ActivityRetryPolicy::new(5).backoff_intervals([1, 2, 4, 8].map(Duration::from_secs)),
                ),
            input,
        )
        .await
    });
}
```


</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="charge.ts"
import { implementActivity } from '@durable-workflow/sdk/worker';
import { defineActivity, defineWorkflow, withActivityOptions } from '@durable-workflow/sdk/workflow';

export const charge = defineActivity<[orderId: string, amount: number], string>('orders.charge');

export const chargeActivity = implementActivity(charge, async (_ctx, orderId, _amount) => `receipt-${orderId}`);

export const chargeOrder = defineWorkflow('orders.charge-order', async (ctx, orderId: string, amount: number) => {
  return ctx.activity(
    withActivityOptions(charge, {
      taskQueue: 'payments',
      startToCloseTimeout: 30,
      retryPolicy: { maxAttempts: 5, backoffSeconds: [1, 2, 4, 8] },
    }),
    orderId,
    amount,
  );
});
```


</TabItem>
</Tabs>

N’importe quel worker qui interroge la file et connaît l’activité peut
l’exécuter, dans n’importe lequel des cinq langages. Omettez la file pour
utiliser celle du workflow.

## Relances et limites de temps {#options}

**Une activité est relancée jusqu’à ce qu’elle réussisse.** Après un échec, le Server attend
1 seconde, puis 2, 4 et ainsi de suite, jusqu’à 100 secondes. Il fait de même quand le
worker plante. Fixez un délai start-to-close pour qu’il remarque la perte d’un worker.

Votre workflow ne voit un échec que lorsque l’activité abandonne. Dites quand elle doit le
faire :

- **Elle ne doit pas s’exécuter deux fois,** comme l’envoi d’un e-mail : autorisez
  1 tentative, et traitez l’échec dans le workflow.
- **Réessayer ne sert à rien,** comme pour une carte refusée :
  [marquez l’erreur comme non relançable](#portable-activity-failures).
- **Le résultat devient inutile après un certain temps :** limitez les tentatives, ou le temps
  de l’activité entière.

| Option | Go | PHP | Python | Rust | TypeScript |
| --- | --- | --- | --- | --- | --- |
| File de tâches | `TaskQueue: "payments"` | `'queue' => 'payments'` | `queue="payments"` | `.task_queue("payments")` | `taskQueue: 'payments'` |
| Tentatives, y compris la première | `RetryPolicy: &workflow.ActivityRetryPolicy{MaxAttempts: 5}` | `'retry_policy' => ['max_attempts' => 5]` | `ActivityRetryPolicy(max_attempts=5)` | `ActivityRetryPolicy::new(5)` | `retryPolicy: { maxAttempts: 5 }` |
| Délais de relance | `Backoff: []time.Duration{..}` dans `RetryPolicy`, en secondes entières | `'backoff_seconds' => [1, 2, 4]` dans `retry_policy`, en secondes entières | `backoff_seconds=[1, 2, 4]`, en secondes entières, ou `ActivityRetryPolicy.exponential(..)` | `.backoff_intervals([..])` avec des valeurs `Duration`, ou `.exponential_backoff(initial, coefficient, maximum)` | `backoffSeconds: [1, 2, 4]` dans `retryPolicy`, en secondes entières |
| Types d’échec non relancés | `NonRetryableErrorTypes: []string{..}` dans `RetryPolicy` | `'non_retryable_error_types' => [..]` dans `retry_policy` | `non_retryable_error_types=[..]` | `.non_retryable_error_types([..])` ou `.non_retryable_error_type(..)` | `nonRetryableErrorTypes: [..]` dans `retryPolicy` |
| Une tentative, du début à la fin | `StartToCloseTimeout: 30 * time.Second` | `'start_to_close_timeout' => 30` | `start_to_close_timeout=30` | `.start_to_close_timeout(Duration)` | `startToCloseTimeout: 30` |
| Attente dans la file avant le début d’une tentative | `ScheduleToStartTimeout: time.Minute` | `'schedule_to_start_timeout' => 60` | `schedule_to_start_timeout=60` | `.schedule_to_start_timeout(Duration)` | `scheduleToStartTimeout: 60` |
| Toute l’activité, toutes tentatives comprises | `ScheduleToCloseTimeout: 10 * time.Minute` | `'schedule_to_close_timeout' => 600` | `schedule_to_close_timeout=600` | `.schedule_to_close_timeout(Duration)` | `scheduleToCloseTimeout: 600` |
| Plus long intervalle entre deux heartbeats | `HeartbeatTimeout: 15 * time.Second` | `'heartbeat_timeout' => 15` | `heartbeat_timeout=15` | `.heartbeat_timeout(Duration)` | `heartbeatTimeout: 15` |

- **Unités :** le Server compte en secondes entières. Go et TypeScript refusent
  les fractions, les autres SDK arrondissent au supérieur.
- **Moins de délais que de relances :** le dernier délai se répète.
- **Aucune limite de temps définie :** chaque tentative dispose d’une heure. Un
  espace de noms peut avoir sa propre valeur,
  `default_activity_start_to_close_timeout_seconds`.
- **Une politique sans nombre de tentatives** n’a pas de limite, mais `ActivityRetryPolicy` en
  Python en autorise trois.
- **Une politique sans délais** attend comme indiqué plus haut. Une liste vide relance
  immédiatement.
- **Une activité garde les options avec lesquelles elle a démarré,** même si
  vous modifiez le code ensuite.

Une activité qui dure plusieurs minutes devrait envoyer des
[heartbeats](../features/heartbeats.md). Le Server remarque alors la perte d’un
worker en quelques secondes. Pour toutes les limites de temps et la façon dont
elles se combinent, consultez [Délais
d’expiration](../features/timeouts.md#activity-timeouts).

## Faire en sorte qu’une seconde exécution ne nuise pas {#idempotency-and-durable-identity}

Une tentative peut terminer son travail et être perdue avant d’en rendre compte.
La tentative suivante refait alors le travail. Transmettez à l’autre système
l’**identifiant d’exécution de l’activité** comme clé d’idempotence. Il reste le
même pour toutes les tentatives d’une activité :

| SDK | Identifiant d’exécution de l’activité | Identifiant et numéro de tentative | Workflow et exécution d’appartenance |
| --- | --- | --- | --- |
| Go | `worker.ActivityInfoFromContext(ctx)` `.ExecutionID` | `.AttemptID`, `.AttemptNumber` | `.WorkflowID`, `.RunID` |
| PHP | `$context->activityExecutionId` | `$context->activityAttemptId`, `$context->attemptNumber` | `$context->workflowId`, `$context->runId` |
| Python | `activity.context().info.activity_execution_id` | `.activity_attempt_id`, `.attempt_number` | `.workflow_id`, `.run_id` |
| Rust | `ctx.activity_execution_id()` | `ctx.activity_attempt_id`, `ctx.attempt_number` | `ctx.workflow_id()`, `ctx.run_id()` |
| TypeScript | `ctx.info.activityExecutionId` | `ctx.info.activityAttemptId`, `ctx.info.attemptNumber` | `ctx.info.workflowId`, `ctx.info.runId` |

[Garanties d’exécution](../constraints/execution-guarantees.md) explique ce qui
s’exécute une fois et ce qui peut s’exécuter deux fois.

## Arrêter les relances {#portable-activity-failures}

Certains échecs ne disparaissent pas avec une nouvelle tentative. Donnez un type
à un tel échec et marquez-le comme non relançable :

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
return "", &dw.ApplicationError{
	Type:         "ledger.period_closed",
	Message:      "The ledger period is closed.",
	NonRetryable: true,
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
use DurableWorkflow\Exception\ActivityFailure;

throw ActivityFailure::nonRetryable('ledger.period_closed', 'The ledger period is closed.');
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import ActivityFailure

raise ActivityFailure("ledger.period_closed", "The ledger period is closed.", non_retryable=True)
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::ActivityError;

return Err(ActivityError::new("ledger.period_closed", "The ledger period is closed.")
    .non_retryable(true)
    .into());
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts
import { ApplicationFailure } from '@durable-workflow/sdk';

throw ApplicationFailure.nonRetryable('The ledger period is closed.', 'ledger.period_closed');
```

</TabItem>
</Tabs>

Le workflow peut aussi en décider. Indiquez le type dans la politique de
relance, à la ligne « Types d’échec non relancés » ci-dessus. Le type doit
correspondre exactement. [Échecs et reprise](../failures-and-recovery.md) montre
comment un workflow traite l’erreur.

## Quelle sorte d’activité {#choosing-a-primitive}

| Il vous faut | Utilisez |
| --- | --- |
| Un appel distant, un travail lent ou des workers dédiés | Une activité, comme sur cette page |
| Quelque chose de court, sans file de tâches | Une [activité locale](../features/local-activities.md) |
| Plusieurs activités sur la même machine, pour un fichier ou un GPU | Une [session de worker](../features/worker-sessions.md) |
| Seulement une valeur aléatoire ou un nouvel identifiant | Un [effet de bord](../features/side-effects.md) |
