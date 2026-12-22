---
sidebar_position: 5
title: Signal + temporisateur
description: Attendre un signal ou une condition avec une échéance sur le Durable Workflow Server, et savoir quelle entrée l’emporte quand le signal et le temporisateur sont en concurrence, en Go, PHP, Python, Rust et TypeScript.
tags:
  - signals
  - timers
  - human-in-the-loop
keywords:
  - signal avec délai d’expiration
  - attente avec échéance
  - délai d’expiration d’approbation
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Signal + temporisateur {#signal-timer}

Un workflow attend souvent une entrée extérieure, comme une approbation, mais
doit poursuivre si elle n’arrive pas à temps. Une attente avec délai se
termine de l’une de deux façons : l’entrée arrive en premier, ou l’échéance
passe en premier. Le code de workflow reçoit une valeur qui indique ce qui
s’est produit, et la relecture obtient toujours la même réponse.

## Ce que le Server enregistre {#what-the-server-records}

Une attente avec délai est une seule commande de workflow que le Server
enregistre sous la forme de deux faits liés :

- un enregistrement d’attente et un événement d’ouverture :
  `SignalWaitOpened` pour une attente sur un signal nommé, ou
  `ConditionWaitOpened` pour une attente sur un prédicat, avec la clé de
  condition et le délai d’expiration en secondes ;
- un temporisateur de type `signal_timeout` ou `condition_timeout`, avec un
  événement `TimerScheduled` et une heure d’échéance.

L’attente se résout ensuite une seule fois :

| Résultat | Historique |
| --- | --- |
| Le signal arrive, ou le prédicat devient vrai, avant l’échéance. | `SignalApplied`, ou `ConditionWaitSatisfied`. Le Server annule le temporisateur et enregistre `TimerCancelled`. |
| L’échéance passe en premier. | `TimerFired`, puis `ConditionWaitTimedOut` pour une attente de condition. |

:::caution Gardez un worker en marche tant qu’une attente a une échéance

Si aucun worker ne tourne entre l’arrivée d’un signal ou d’une mise à jour et
la fin de l’échéance, le workflow prend la branche d’expiration, même si le
signal ou la mise à jour est arrivé à temps. En attendant la correction dans
le Server, choisissez des échéances plus longues que la durée pendant laquelle
vos workers peuvent être arrêtés.

:::

Un signal qui arrive après l’échéance est tout de même accepté et enregistré,
comme le décrit [Signaux](./signals.md#what-the-server-records-and-refuses).
Il ne modifie pas le résultat enregistré. Le code de workflow peut le lire lors
d’une attente ultérieure.

Les délais d’expiration sont exprimés en secondes entières. Une échéance
survit aux redémarrages des workers et du Server, car c’est une ligne de
temporisateur durable ; consultez [Temporisateurs](./timers.md).

## Quelle entrée l’emporte {#which-input-wins}

Le Server ordonne les entrées selon leur position dans l’historique, et non
selon le moment où un worker les évalue :

- Un signal enregistré avant l’événement `TimerFired` de l’attente peut
  satisfaire l’attente, même si le worker l’applique après le déclenchement du
  temporisateur.
- Un signal enregistré après `TimerFired` ne peut pas satisfaire cette
  attente.
- Quand plusieurs entrées pourraient satisfaire le prédicat, la première dans
  l’historique l’emporte.

Cet ordonnancement nécessite Native Server 3.27.0 ou une version ultérieure
avec l’écriture d’attentes ordonnées activée, ainsi que le SDK PHP 3.29.0, le
SDK Python 2.23.1 ou le SDK Rust 4.24.0, ou une version ultérieure.
L’écriture d’attentes ordonnées est désactivée au départ sur un Server
auto-hébergé. Consultez
[Ordre des conditions avec échéance](../polyglot/workflow-signals.md#timed-condition-order)
pour la procédure de déploiement et les règles de mise à jour.

## Attendre une approbation pendant 24 heures {#wait-for-approval-for-24-hours}

Chaque exemple attend jusqu’à 24 heures un signal `approve` et renvoie un
résultat différent quand l’échéance passe en premier.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"errors"
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct{ ID string }

type Approval struct{ By string }

type approvedByKey struct{}

var (
	ApproveOrder = dw.Workflow[Order, string]("orders.approval")
	Approve      = dw.Signal[Approval]("approve")
)

func Register(registry *worker.Registry) error {
	return errors.Join(
		worker.RegisterWorkflow(registry, ApproveOrder, func(ctx workflow.Context, order Order) (string, error) {
			approvedBy := new(string)
			ctx = workflow.WithValue(ctx, approvedByKey{}, approvedBy)
			approved, err := workflow.AwaitCondition(ctx, workflow.ConditionOptions{
				Key: "order-approved", Revision: "v1", Timeout: 24 * time.Hour,
			}, func() bool { return *approvedBy != "" })
			if err != nil {
				return "", err
			}
			if !approved {
				return order.ID + " timed out", nil
			}
			return order.ID + " approved by " + *approvedBy, nil
		}),
		// The handler runs inside AwaitCondition, with the workflow's values.
		worker.RegisterSignal(registry, ApproveOrder, Approve, func(ctx workflow.Context, input Approval) error {
			*ctx.Value(approvedByKey{}).(*string) = input.By
			return nil
		}),
	)
}
```

`workflow.AwaitSignal` n’a pas d’échéance. Utilisez `workflow.AwaitCondition`
avec un `Timeout`, et laissez le gestionnaire de signal modifier l’état que lit
le prédicat. `AwaitCondition` renvoie `false` quand l’échéance l’emporte. Un
`Timeout` s’exprime en secondes entières. Consultez
[Signaux](../polyglot/go.md#signals) dans le guide du SDK Go.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Signal;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class OrderApprovalWorkflow
{
    #[Workflow('orders.approval')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        $approved = $context->waitCondition(
            static fn (): bool => $context->signals('approve') !== [],
            key: 'order-approved',
            timeout: '24 hours',
        );
        if (!$approved) {
            return "{$orderId} timed out";
        }
        [$approvedBy] = $context->signals('approve')[0];

        return "{$orderId} approved by {$approvedBy}";
    }

    #[Signal('approve')]
    public function approve(string $approvedBy): void
    {
    }
}
```

`waitCondition()` renvoie `false` quand l’échéance l’emporte. Le délai
d’expiration accepte des secondes, une chaîne de durée comme `'24 hours'` ou
un `DateInterval`. Consultez [Durées](../polyglot/php.md#durations) dans le
guide du SDK PHP.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="orders.approval")
class OrderApproval:
    def __init__(self) -> None:
        self.approved_by: str | None = None

    @workflow.signal("approve")
    def approve(self, approved_by: str) -> None:
        self.approved_by = approved_by

    def run(self, ctx: workflow.WorkflowContext, order_id: str):
        approved = yield ctx.wait_condition(
            lambda: self.approved_by is not None, key="order-approved", timeout=24 * 3600,
        )
        if not approved:
            return f"{order_id} timed out"
        return f"{order_id} approved by {self.approved_by}"
```

`ctx.wait_condition()` produit `False` quand l’échéance l’emporte. Le délai
d’expiration est en secondes. Consultez
[Horloge des attentes de condition](../polyglot/python.md#condition-wait-clock)
dans le guide du SDK Python.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Worker};
use std::time::Duration;

fn register(worker: &mut Worker) -> durable_workflow::Result<()> {
    worker.register_workflow("orders.approval", |ctx, input| async move {
        let order_id = input[0].as_str().unwrap_or_default().to_owned();
        let approval = ctx
            .next_signal("approve")
            .timeout(Duration::from_secs(24 * 3600))
            .await?;
        match approval {
            Some(arguments) => Ok(json!(format!("{order_id} approved by {}", arguments[0]))),
            None => Ok(json!(format!("{order_id} timed out"))),
        }
    });
    worker.declare_workflow_signals("orders.approval", &["approve"])
}
```

`next_signal(...).timeout(...)` renvoie `None` quand l’échéance l’emporte.
Pour un prédicat, `wait_condition!(ctx, "key", timeout: ..., predicate)`
renvoie `ConditionWaitResult::TimedOut`. Consultez
[Échéances des attentes de condition](../polyglot/rust.md#condition-wait-deadlines)
dans le guide du SDK Rust.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="signal-timer.ts"
import { defineSignal, defineWorkflow } from '@durable-workflow/sdk/workflow';

export const approve = defineSignal<[approvedBy: string]>('approve');

export const orderApproval = defineWorkflow(
  'orders.approval',
  async (ctx, orderId: string) => {
    const approval = await ctx.waitForSignal(approve, { timeout: 24 * 60 * 60 });
    if (approval === null) {
      return `${orderId} timed out`;
    }
    return `${orderId} approved by ${approval[0]}`;
  },
  { signals: [approve] },
);
```

`ctx.waitForSignal()` avec un `timeout` se résout en `null` quand l’échéance
l’emporte. `ctx.condition(key, predicate, { timeout })` se résout en `false`.
Les deux délais d’expiration s’expriment en secondes entières. Consultez
[Temporisateurs](../polyglot/typescript.md#timers) dans le guide du SDK
TypeScript.

</TabItem>
</Tabs>

## Choisir une attente {#choose-a-wait}

| Attendre | Utiliser |
| --- | --- |
| Un signal nommé | Go `AwaitCondition` avec un gestionnaire de signal, PHP `waitCondition()` sur `signals()`, Python `wait_condition()`, Rust `next_signal(...).timeout(...)`, TypeScript `waitForSignal(..., { timeout })` |
| Un état que plusieurs signaux ou mises à jour modifient | Une attente de condition avec délai d’expiration dans chaque SDK ; consultez [Attentes conditionnelles](./condition-waits.md) |
| Un signal, un temporisateur, une activité ou un workflow enfant, selon celui qui se termine en premier | La sélection de la première complétion ; consultez l’[index des capacités](../capabilities.md) pour les combinaisons de chaque SDK |

Donnez à chaque attente de condition une clé stable, comme `order-approved`.
La relecture compare la clé à l’historique ; un déploiement ultérieur ne peut
donc pas réutiliser la même étape pour un prédicat différent. Changez la clé,
ou sa révision, quand la signification du prédicat change ; consultez
[Gestion des versions](./versioning.md).
