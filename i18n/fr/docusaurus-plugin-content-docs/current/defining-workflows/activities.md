---
sidebar_position: 2
title: Activités
description: Définir des activités pour les effets de bord, les appeler depuis le code de workflow avec relances, délais d’expiration et routage par file de tâches, et utiliser leur identité durable pour l’idempotence.
tags:
  - authoring
  - activities
  - retries
keywords:
  - activité durable workflow
  - options d’activité
  - identifiant d’exécution d’activité
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Activités {#activities}

Une activité est une unité de travail avec des effets de bord, comme une
requête d’API, une écriture en base de données ou un e-mail. Les activités
s’exécutent sur vos workers, comme les workflows, mais elles ne sont pas
rejouées. Le Server les planifie, les relance, fait respecter leurs échéances
et enregistre leur résultat dans l’historique du workflow.

:::note Contrat d’exécution durable
Une activité ordinaire est une tâche placée dans une file de tâches, que
n’importe quel worker enregistrant son type peut réclamer. Les
[activités locales](/docs/features/local-activities) exécutent une activité
courte à l’intérieur du worker de workflow pendant la tâche de workflow, tout
en enregistrant un historique d’activité. Les
[sessions de worker](/docs/features/worker-sessions) maintiennent plusieurs
appels d’activité sur un même worker. L’[exécution persistante](/docs/features/sticky-execution)
est une optimisation de la relecture, pas un contrat de correction. Consultez
le [modèle d’exécution des activités](/docs/features/activity-execution-model)
pour les contrats exacts.
:::

## Ce que le Server enregistre {#what-the-server-records}

Quand le code de workflow appelle une activité, le worker renvoie une commande
`schedule_activity`. Le Server alors :

- enregistre un événement `ActivityScheduled` et crée une **exécution
  d’activité** avec un `activity_execution_id` stable ;
- place une tâche d’activité dans la `queue` de la commande, ou dans la file
  de tâches du workflow quand l’appel n’en nomme aucune ;
- crée une **tentative**, avec son propre `activity_attempt_id`, chaque fois
  qu’un worker réclame la tâche, et accorde un bail sur cette tentative à ce
  worker ;
- enregistre la politique de relance et les délais d’expiration avec la
  commande, relance une tentative échouée selon cette politique enregistrée, et
  fait échouer une tentative dont l’échéance est dépassée ;
- enregistre `ActivityCompleted` ou `ActivityFailed` une seule fois, et réveille
  le workflow avec une nouvelle tâche de workflow.

Sur Native Server 3.35.0 et versions ultérieures, une activité qui ne définit
aucun des délais start-to-close, schedule-to-close et heartbeat reçoit une
[échéance par défaut d’une heure](../polyglot/activity-options.md#default-remote-activity-deadline).
Le Server refuse une complétion tardive venant d’une tentative déjà close, par
exemple parce que son bail a expiré.

## Définir et appeler une activité {#define-and-call}

Chaque exemple définit `orders.charge` et l’appelle depuis un workflow sur la
file `payments`, avec cinq tentatives, des délais de relance de 1, 2, 4 et 8
secondes, et une limite de 30 secondes pour chaque tentative.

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

Enregistrez la fonction avec `worker.RegisterActivity(&registry, Charge, charge)`.
Consultez [Activités](../polyglot/go.md#activities) dans le guide du SDK Go.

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

Consultez [Contexte de relance d’activité et exécution propriétaire](../polyglot/php.md#activity-retry-context)
dans le guide du SDK PHP.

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

Consultez [Définir des activités](../polyglot/python.md#defining-activities)
dans le guide du SDK Python.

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

Consultez [Arguments d’activité positionnels](../polyglot/rust.md#positional-activity-arguments)
et [Délai entre les relances d’activité](../polyglot/rust.md#activity-retry-backoff)
dans le guide du SDK Rust.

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

Les options peuvent aussi être définies une fois pour toutes sur la référence
avec `defineActivity(name, options)`. Consultez [Activités](../polyglot/typescript.md#activities)
dans le guide du SDK TypeScript.

</TabItem>
</Tabs>

[Options d’activité selon les SDK](../polyglot/activity-options.md) fait
correspondre chaque option, son unité et le champ du Server qu’elle définit.

## Idempotence et identité durable {#idempotency-and-durable-identity}

La même activité logique peut s’exécuter plusieurs fois. Quand une tentative
échoue, dépasse un délai d’expiration ou perd son worker, le Server en démarre
une autre si la
[politique de relance](../polyglot/activity-options.md#default-attempts) le
permet. Sans politique, il n’y a qu’une tentative, mais elle peut quand même
faire son travail et être perdue avant d’en rendre compte. L’effet doit donc
pouvoir être répété sans danger. Chaque tentative porte l’identité que le Server
lui a attribuée :

- L’**identifiant d’exécution d’activité** désigne une activité logique à
  travers toutes ses relances. Utilisez-le comme clé d’idempotence auprès d’un
  système distant.
- L’**identifiant de tentative** désigne un essai. Utilisez-le seulement quand
  le système distant doit distinguer les essais.
- Le **numéro de tentative** compte les essais, à partir de 1.

| SDK | Identifiant d’exécution | Identifiant et numéro de tentative | Workflow et exécution propriétaires |
| --- | --- | --- | --- |
| Go | `worker.ActivityInfoFromContext(ctx)` `.ExecutionID` | `.AttemptID`, `.AttemptNumber` | `.WorkflowID`, `.RunID` |
| PHP | `$context->activityExecutionId` | `$context->activityAttemptId`, `$context->attemptNumber` | `$context->workflowId`, `$context->runId` |
| Python | `activity.context().info.activity_execution_id` | `.activity_attempt_id`, `.attempt_number` | `.workflow_id`, `.run_id` |
| Rust | `ctx.activity_execution_id()` | `ctx.activity_attempt_id`, `ctx.attempt_number` | `ctx.workflow_id()`, `ctx.run_id()` |
| TypeScript | `ctx.info.activityExecutionId` | `ctx.info.activityAttemptId`, `ctx.info.attemptNumber` | `ctx.info.workflowId`, `ctx.info.runId` |

Un worker peut terminer le travail distant, perdre son bail et rendre compte en
retard. Le Server refuse alors ce compte rendu tardif parce que cette
tentative est déjà close, mais l’effet distant peut tout de même avoir
eu lieu. Consultez
[Garanties d’exécution et idempotence](/docs/constraints/execution-guarantees),
[Heartbeats](/docs/features/heartbeats) et
[Défaillances et reprise](/docs/failures-and-recovery).

## Activités locales et effets de bord {#local-activities-and-side-effects}

Une [activité locale](/docs/features/local-activities) exécute une activité
courte et idempotente à l’intérieur du worker de workflow pendant la tâche de
workflow. Elle enregistre toujours l’historique, les relances et les délais
d’expiration de l’activité, mais elle ne prend ni file de tâches ni délai
schedule-to-start, car aucune tâche d’activité n’est créée.

Pour enregistrer une valeur sûre à la relecture sans exécuter d’activité, comme
un identifiant aléatoire, utilisez plutôt un [effet de bord](/docs/features/side-effects).
