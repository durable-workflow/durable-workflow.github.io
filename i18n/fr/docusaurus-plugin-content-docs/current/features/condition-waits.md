---
sidebar_position: 6
title: Attentes de condition
description: Attendre qu’un prédicat sur l’état du workflow soit vrai, avec un délai d’expiration durable facultatif, avec les SDK Go, PHP, Python, Rust et TypeScript, et comment le Durable Workflow Server enregistre l’attente.
tags:
  - waits
  - signals
  - timers
keywords:
  - attente de condition
  - attendre une condition
  - délai d’expiration d’une attente de condition
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Attentes de condition {#condition-waits}

Une attente de condition met un workflow en pause jusqu’à ce qu’un prédicat
sur son propre état soit vrai. Les gestionnaires de signaux et de mises à jour
modifient cet état, et le workflow reprend dès que le prédicat est vrai ou
qu’un délai d’expiration facultatif est écoulé. Utilisez-la quand la
progression dépend de l’état du workflow plutôt que d’un message particulier.
Pour attendre le prochain signal d’un nom donné, consultez
[Signaux](./signals.md).

## Ce que le Server enregistre {#what-the-server-records}

Le Server n’exécute jamais le prédicat. Le worker l’évalue à chaque tâche de
workflow, et le Server enregistre l’attente pour qu’elle survive aux
redémarrages des workers :

- Quand le prédicat est faux, le worker renvoie une commande
  `open_condition_wait`. Elle porte une `condition_key` et une empreinte du
  prédicat, chacune de 191 caractères au plus, ainsi qu’un `timeout_seconds`
  facultatif. Le Server enregistre `ConditionWaitOpened`.
- Un délai d’expiration doit être un nombre entier non négatif de secondes ;
  sinon, le Server refuse la complétion entière. Avec un délai d’expiration,
  le Server planifie aussi un temporisateur d’expiration de la condition. Zéro
  se déclenche immédiatement, et l’absence de délai d’expiration signifie que
  l’attente n’a pas d’échéance.
- Un signal ou une mise à jour que l’exécution applique résout l’attente
  ouverte, annule son temporisateur et donne à l’exécution une nouvelle tâche
  de workflow, sur laquelle le worker évalue de nouveau le prédicat. Quand le
  temporisateur se déclenche en premier, l’attente se résout comme expirée et
  le workflow continue avec `false`.
- Quand le prédicat est toujours faux après un réveil, le worker rouvre
  l’attente sous le même identifiant d’occurrence avec seulement le temps
  restant avant la première échéance : des signaux sans rapport ne la
  prolongent donc jamais. Une nouvelle ouverture d’une occurrence encore
  ouverte n’enregistre rien de nouveau.

Lors de la relecture, le worker fait correspondre chaque attente par sa clé et
son empreinte. Changez l’empreinte chaque fois que le sens du prédicat change,
afin que la relecture d’une exécution plus ancienne refuse le nouveau
prédicat au lieu de prendre une autre branche.

## Attendre une condition {#wait-for-a-condition}

Chaque exemple attend jusqu’à une heure un signal `orders.approve`, puis
renvoie si la commande a été approuvée.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package approvals

import (
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID string
}

type Approval struct {
	By string
}

var (
	AwaitApproval = dw.Workflow[Order, string]("orders.await-approval")
	Approve       = dw.Signal[Approval]("orders.approve")
)

type approvalKey struct{}

func awaitApproval(ctx workflow.Context, order Order) (string, error) {
	approvedBy := ""
	ctx = workflow.WithValue(ctx, approvalKey{}, &approvedBy)
	approved, err := workflow.AwaitCondition(ctx, workflow.ConditionOptions{
		Key: "orders.approved", Revision: "r1", Timeout: time.Hour,
	}, func() bool { return approvedBy != "" })
	if err != nil {
		return "", err
	}
	if !approved {
		return order.ID + " timed out", nil
	}
	return order.ID + " approved by " + approvedBy, nil
}

func applyApproval(ctx workflow.Context, input Approval) error {
	*ctx.Value(approvalKey{}).(*string) = input.By
	return nil
}

func Register(registry *worker.Registry) error {
	if err := worker.RegisterWorkflow(registry, AwaitApproval, awaitApproval); err != nil {
		return err
	}
	return worker.RegisterSignal(registry, AwaitApproval, Approve, applyApproval)
}
```

`ConditionOptions` exige une `Key` et une `Revision` ; changez la révision
quand le sens du prédicat change. Le délai d’expiration est un nombre entier
de secondes.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Signal;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class AwaitApprovalWorkflow
{
    #[Workflow('orders.await-approval')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        $approved = $context->waitCondition(
            static fn (): bool => $context->signals('orders.approve') !== [],
            key: 'orders.approved',
            timeout: '1 hour',
        );

        return $approved ? "{$orderId} approved" : "{$orderId} timed out";
    }

    #[Signal('orders.approve')]
    public function approve(): void
    {
        // Declares the signal; run() reads the recorded signals.
    }
}
```

Le SDK calcule l’empreinte à partir du code source du prédicat : modifier la
closure change donc l’empreinte.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="orders.await-approval")
class AwaitApproval:
    def __init__(self) -> None:
        self.approved_by = None

    @workflow.signal("orders.approve")
    def approve(self, by: str) -> None:
        self.approved_by = by

    def run(self, ctx, order_id):
        approved = yield ctx.wait_condition(
            lambda: self.approved_by is not None,
            key="orders.approved",
            timeout=3600,
        )
        if not approved:
            return f"{order_id} timed out"
        return f"{order_id} approved by {self.approved_by}"
```

Le SDK calcule l’empreinte à partir du module, du nom qualifié et du code
source du prédicat : modifier la lambda change donc l’empreinte.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, wait_condition, ConditionWaitResult, Worker};
use std::time::Duration;

pub fn register(worker: &mut Worker) -> durable_workflow::Result<()> {
    worker.register_workflow("orders.await-approval", |ctx, _input| async move {
        let signals = ctx.clone();
        let outcome = wait_condition!(
            ctx,
            "orders.approved",
            timeout: Duration::from_secs(3600),
            move || Ok(!signals.signals("orders.approve")?.is_empty()),
        )
        .await?;
        Ok(json!(match outcome {
            ConditionWaitResult::Satisfied => "approved",
            ConditionWaitResult::TimedOut => "timed out",
        }))
    });
    worker.declare_workflow_signals("orders.await-approval", &["orders.approve"])
}
```

`wait_condition!` calcule l’empreinte à partir du chemin de module du site
d’appel et des tokens du prédicat. Pour garder une identité stable quand le
module est déplacé, passez `ConditionWaitOptions::new(key, identity)` à
`ctx.wait_condition()` et changez l’identité quand le prédicat change.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="await-approval.ts"
import { defineSignal, defineWorkflow } from '@durable-workflow/sdk/workflow';

export const approve = defineSignal<[by: string]>('orders.approve');

export const awaitApproval = defineWorkflow(
  'orders.await-approval',
  async (ctx, orderId: string) => {
    let approvedBy: string | null = null;
    ctx.setSignalHandler(approve, (by) => {
      approvedBy = by;
    });
    const approved = await ctx.condition('orders.approved', () => approvedBy !== null, { timeout: 3600 });
    return approved ? `${orderId} approved by ${approvedBy}` : `${orderId} timed out`;
  },
  { signals: [approve] },
);
```

La clé identifie l’attente, jamais le code source du prédicat. Passez une
nouvelle option `revision` quand le sens du prédicat change.

</TabItem>
</Tabs>

## Règles pour les prédicats {#predicate-rules}

- Ne lisez que l’état du workflow issu d’entrées durables : arguments,
  signaux, mises à jour, et résultats des activités et des workflows enfants.
- N’appelez pas d’activités, de temporisateurs ni d’autres opérations
  durables depuis un prédicat, et n’y lisez ni l’horloge, ni des valeurs
  aléatoires, ni un état externe.
- Donnez à chaque attente logique sa propre clé stable. Deux attentes peuvent
  partager une clé, mais une clé distincte rend l’historique et Waterline plus
  faciles à lire.
- N’appelez les attentes de condition que depuis le code de workflow, jamais
  depuis des activités.

Si une attente a une échéance, gardez un worker en marche : sinon, l’échéance
peut l’emporter même si le signal ou la mise à jour arrive à temps. Consultez
[Signal + temporisateur](./signal+timer.md).


Une attente de condition avec délai d’expiration est la forme à échéance d’une
attente de signal ; consultez [Signal + temporisateur](./signal+timer.md).
Pour faire évoluer un prédicat d’un déploiement à l’autre, consultez
[Gestion des versions](./versioning.md).
