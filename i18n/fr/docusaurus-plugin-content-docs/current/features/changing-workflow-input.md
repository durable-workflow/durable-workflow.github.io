---
sidebar_position: 15.5
title: Modifier l’entrée d’un workflow sans risque
description: Ajouter, renommer ou supprimer des entrées de workflow, des étapes et des résultats d’activité pendant que des exécutions sont ouvertes. Ce qui est sûr, ce qui demande un marqueur de version, ce qui demande un nouveau type de workflow, et un test de relecture pour Go, PHP, Python, Rust et TypeScript.
tags:
  - versioning
  - payloads
  - testing
keywords:
  - change workflow input
  - schema evolution
  - rename a workflow argument
  - patched
  - replay test
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Modifier l’entrée d’un workflow sans risque {#change-workflow-input-safely}

Une exécution conserve l’entrée avec laquelle elle a démarré et le résultat de chaque
étape terminée. Quand vous déployez un nouveau code, rien ne convertit ces données. Le
nouveau code doit lire ce que l’ancien a écrit.

Une modification peut donc fonctionner pour toutes les nouvelles exécutions et
pourtant bloquer celles qui sont déjà ouvertes.

## Ce que demande chaque modification {#decide}

Une étape est une activité, un temporisateur, un workflow enfant ou une attente.

| Modification | Que faire |
| --- | --- |
| Ajouter un champ d’entrée, ou un argument à la fin | Donnez-lui une valeur par défaut. |
| Renommer un champ d’entrée | [Lisez les deux noms](#example). |
| Supprimer un champ d’entrée | Cessez de le lire. Les exécutions ouvertes l’ont encore, et cela ne pose pas de problème. |
| Supprimer ou réordonner des arguments positionnels | Ne le faites pas. Les valeurs enregistrées arriveraient dans le mauvais paramètre. Laissez l’ancien argument en place et ignorez-le. |
| Changer le type ou l’unité d’un champ | Ajoutez un champ avec un nouveau nom et traitez-le comme un renommage. |
| Ajouter un champ au résultat d’une activité | Lisez-le avec une valeur par défaut. |
| Ajouter, supprimer, réordonner ou remplacer une étape | [Utilisez `patched()`](#example). |
| Changer la durée d’attente d’un temporisateur | Utilisez `patched()`. |
| Changer ce que vous passez à une activité | En Go, utilisez `patched()`. Dans les autres SDK, une exécution qui a déjà passé l’étape garde son résultat enregistré. |
| Donner un autre sens à l’entrée, ou réécrire l’essentiel du workflow | [Utilisez un nouveau type de workflow](#new-type). |

## Exemple : renommer un champ et ajouter une étape {#example}

La version 1 de ce workflow recevait une commande avec un `amount` et la débitait. La
version 2 nomme le champ `amount_cents` et contrôle la fraude avant le débit. Une
exécution déjà ouverte a l’ancien nom dans son entrée, et a peut-être déjà été débitée.

Le code lit les deux noms. La nouvelle étape est derrière `patched()`, qui renvoie
false pour une exécution passée à cet endroit avant que l’étape existe.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go title="process_order.go"
package orders

import (
	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID          string `json:"id"`
	AmountCents *int   `json:"amount_cents,omitempty"`
	Amount      *int   `json:"amount,omitempty"` // the old name, in recorded runs
}

type Charge struct {
	OrderID string `json:"order_id"`
	Cents   int    `json:"cents"`
}

type Receipt struct {
	Number string `json:"number"`
	Cents  int    `json:"cents"`
}

var (
	ProcessOrder = dw.Workflow[Order, Receipt]("orders.process")
	checkFraud   = dw.Activity[Charge, bool]("orders.check-fraud")
	charge       = dw.Activity[Charge, string]("orders.charge")
)

func processOrder(ctx workflow.Context, order Order) (Receipt, error) {
	cents := order.AmountCents
	if cents == nil {
		cents = order.Amount
	}
	payment := Charge{OrderID: order.ID, Cents: *cents}

	if workflow.Patched(ctx, "orders.fraud-check") {
		if _, err := workflow.CallActivity(ctx, checkFraud, payment); err != nil {
			return Receipt{}, err
		}
	}
	number, err := workflow.CallActivity(ctx, charge, payment)
	if err != nil {
		return Receipt{}, err
	}
	return Receipt{Number: number, Cents: payment.Cents}, nil
}
```

Un pointeur indique si le champ était présent. Un simple `int` lirait un champ absent
comme `0`.

</TabItem>
<TabItem value="php" label="PHP">

```php title="src/ProcessOrderWorkflow.php"
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class ProcessOrderWorkflow
{
    #[Workflow('orders.process')]
    public function run(WorkflowContext $context, array $order): array
    {
        // Recorded runs have the old name, 'amount'.
        $payment = [
            'order_id' => $order['id'],
            'cents' => $order['amount_cents'] ?? $order['amount'],
        ];

        if ($context->patched('orders.fraud-check')) {
            $context->activity('orders.check-fraud', [$payment]);
        }
        $number = $context->activity('orders.charge', [$payment]);

        return ['number' => $number, 'cents' => $payment['cents']];
    }
}
```

</TabItem>
<TabItem value="python" label="Python">

```python title="process_order.py"
from durable_workflow import workflow


@workflow.defn(name="orders.process")
class ProcessOrder:
    def run(self, ctx, order):
        # Recorded runs have the old name, "amount".
        cents = order["amount_cents"] if "amount_cents" in order else order["amount"]
        payment = {"order_id": order["id"], "cents": cents}

        if (yield ctx.patched("orders.fraud-check")):
            yield ctx.schedule_activity("orders.check-fraud", [payment])
        number = yield ctx.schedule_activity("orders.charge", [payment])
        return {"number": number, "cents": cents}
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust title="src/lib.rs"
use durable_workflow::{json, Error, Worker};
use serde::{Deserialize, Serialize};

#[derive(Deserialize)]
struct Order {
    id: String,
    #[serde(alias = "amount")] // the old name, in recorded runs
    amount_cents: i64,
}

#[derive(Serialize)]
struct Receipt {
    number: String,
    cents: i64,
}

pub fn register(worker: &mut Worker) {
    worker.register_typed_workflow("orders.process", |ctx, order: Order| async move {
        let payment = json!([{ "order_id": order.id, "cents": order.amount_cents }]);

        if ctx.patched("orders.fraud-check")? {
            ctx.activity("orders.check-fraud", payment.clone()).await?;
        }
        let number: String = ctx.activity_typed("orders.charge", payment).await?;
        Ok::<_, Error>(Receipt { number, cents: order.amount_cents })
    });
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="process-order.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

// Recorded runs have the old name, `amount`.
type Order = { id: string; amount_cents: number } | { id: string; amount: number };
type Payment = { order_id: string; cents: number };

const checkFraud = defineActivity<[payment: Payment], boolean>('orders.check-fraud');
const charge = defineActivity<[payment: Payment], string>('orders.charge');

export const processOrder = defineWorkflow('orders.process', async (ctx, order: Order) => {
  const cents = 'amount_cents' in order ? order.amount_cents : order.amount;
  const payment = { order_id: order.id, cents };

  if (await ctx.patched('orders.fraud-check')) {
    await ctx.activity(checkFraud, payment);
  }
  const number = await ctx.activity(charge, payment);
  return { number, cents };
});
```

</TabItem>
</Tabs>

Ne donnez pas au nouveau nom une valeur par défaut comme `0`. Une ancienne commande
serait alors traitée avec un montant nul, et rien ne signalerait d’erreur.

[Gestion des versions](./versioning.md) contient la référence complète : modifications
à plusieurs versions, suppression d’une ancienne branche et déploiements progressifs.

## Tester avec une exécution enregistrée {#test}

Enregistrez une exécution que la version 1 a terminée :

```bash
dw workflow:history-export "$WORKFLOW_ID" "$RUN_ID" --output-file=replay/order-1042.json
```

Ce test exécute le nouveau code avec cet enregistrement. Il n’a pas besoin d’un Server
et n’appelle aucune activité.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go title="process_order_test.go"
package orders

import (
	"os"
	"testing"

	"go.durable-workflow.com/sdk/worker"
)

func TestRecordedOrderStillReplays(t *testing.T) {
	var registry worker.Registry
	if err := worker.RegisterWorkflow(&registry, ProcessOrder, processOrder); err != nil {
		t.Fatal(err)
	}
	export, err := os.ReadFile("replay/order-1042.json")
	if err != nil {
		t.Fatal(err)
	}
	// Compares each step, its arguments and the final result with the recording.
	if err := worker.ReplayExport(t.Context(), &registry, export); err != nil {
		t.Fatal(err)
	}
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php title="tests/ProcessOrderReplayTest.php"
<?php

use DurableWorkflow\Codec\AvroPayloadCodec;
use DurableWorkflow\Worker\Replayer;
use DurableWorkflow\Worker\WorkflowContext;
use PHPUnit\Framework\TestCase;

final class ProcessOrderReplayTest extends TestCase
{
    public function test_a_recorded_order_still_replays(): void
    {
        $export = json_decode(file_get_contents('replay/order-1042.json'), true);
        $codec = new AvroPayloadCodec();

        // Throws NonDeterministicWorkflow when a step differs from the recording.
        $result = (new Replayer($codec))->replay(
            fn (WorkflowContext $context, array $order) => (new ProcessOrderWorkflow())->run($context, $order),
            $export['history_events'],
            $codec->decodeEnvelope($export['payloads']['arguments']['data']),
            'orders',
        );

        // Replay doesn't compare the values, so the test does.
        $this->assertSame(
            ['number' => 'receipt-1', 'cents' => 4200],
            $codec->decodeEnvelope($result->commands[0]['result']),
        );
    }
}
```

</TabItem>
<TabItem value="python" label="Python">

```python title="test_process_order.py"
import json
from pathlib import Path

from durable_workflow import Replayer

from process_order import ProcessOrder


def test_a_recorded_order_still_replays():
    export = json.loads(Path("replay/order-1042.json").read_text())

    # Raises NonDeterministicReplayError when a step differs from the recording.
    outcome = Replayer(workflows=[ProcessOrder]).replay(export)

    # Replay doesn't compare the values, so the test does.
    assert outcome.commands[0].result == {"number": "receipt-1", "cents": 4200}
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust title="tests/replay.rs"
use durable_workflow::testing::{WorkflowEnvironment, WorkflowHistory};
use durable_workflow::{Client, Worker};

#[test]
fn a_recorded_order_still_replays() -> Result<(), Box<dyn std::error::Error>> {
    let mut worker = Worker::new(Client::new("http://localhost:8080")?, "orders");
    orders::register(&mut worker);

    let export = serde_json::from_slice(&std::fs::read("replay/order-1042.json")?)?;
    // Compares each step and the final result with the recording. Contacts no Server.
    let report = WorkflowEnvironment::from_worker(worker).replay(&WorkflowHistory::from_export(export)?)?;
    assert!(report.completed);
    Ok(())
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="process-order.test.ts"
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { fromEnvelope } from '@durable-workflow/sdk';
import { type HistoryEvent, replay } from '@durable-workflow/sdk/testing';
import { processOrder } from './process-order.ts';

test('a recorded order still replays', async () => {
  const run = JSON.parse(await readFile('replay/order-1042.json', 'utf8'));
  // An export calls the field `type`; replay() reads `event_type`.
  const events: HistoryEvent[] = run.history_events.map((event: { type: string }) => ({
    ...event,
    event_type: event.type,
  }));

  // Compares each step and the final result with the recording.
  const result = await replay(processOrder, events, {
    input: [{ id: '1042', amount: 4200 }],
    decodePayload: (payload) => fromEnvelope(payload),
  });
  assert.equal(result.outcome, 'completed', JSON.stringify(result));
});
```

</TabItem>
</Tabs>

Pour le voir échouer, retirez la condition `patched()` afin que le contrôle de fraude
s’exécute toujours. Le test signale alors que le workflow a demandé
`orders.check-fraud` là où l’enregistrement contient `orders.charge`. Il échoue aussi si
vous ne lisez que le nouveau nom avec `0` comme valeur par défaut.

### Ce que le test détecte {#what-replay-catches}

| SDK | Une étape différente | Des arguments d’activité différents | Un résultat final différent | Accepte une exécution ouverte |
| --- | --- | --- | --- | --- |
| Go | Oui | Oui | Oui | Non |
| PHP | Oui | Non | Votre test le compare | Oui |
| Python | Oui | Non | Votre test le compare | Oui |
| Rust | Oui | Non | Oui | Oui |
| TypeScript | Oui | Non | Oui | Oui |

Une exécution ouverte n’a pas de résultat final à comparer : le test ne couvre alors
que les étapes déjà franchies. Une valeur fausse qui n’atteint jamais le résultat final
passe dans tous les SDK sauf Go. Vérifiez ces valeurs dans un
[test avec des activités factices](../testing.md#test-without-a-server) qui part de
l’ancienne entrée.

Un enregistrement ne couvre que le chemin suivi par cette exécution. Gardez-en un pour
chaque chemin où vos exécutions ouvertes peuvent se trouver.

## Utiliser un nouveau type de workflow {#new-type}

Quand l’entrée prend un autre sens, ou que la plupart des étapes changent, les
marqueurs rendent le code difficile à suivre. Enregistrez un second workflow, par
exemple `orders.process.v2`, à côté du premier :

1. Déployez des workers qui enregistrent les deux types.
2. Démarrez les nouvelles exécutions avec le nouveau type.
3. Supprimez l’ancien type quand aucune de ses exécutions n’est ouverte.

## Déployer dans cet ordre {#deploy-order}

Pendant un déploiement, anciens et nouveaux workers fonctionnent côte à côte, et un
ancien worker peut recevoir une exécution démarrée avec la nouvelle entrée.

1. Déployez des workers qui lisent l’ancienne et la nouvelle entrée.
2. Quand il ne reste aucun ancien worker, commencez à envoyer la nouvelle entrée.
3. Supprimez le code de l’ancienne entrée quand aucune exécution ouverte ne l’a plus.

Une nouvelle étape derrière `patched()` pose le même problème : un ancien worker ne peut
pas poursuivre une exécution qui a pris la nouvelle branche. Les
[correctifs échelonnés](../polyglot/staged-patches.md) y répondent.

## Continue-as-new et redrive {#continue-as-new-and-redrive}

**[Continue-as-new](./continue-as-new.md)** démarre une exécution avec un historique
vide. Les anciens marqueurs de version ont disparu : la nouvelle exécution prend donc
les nouvelles branches. Son entrée a été écrite par le code qui s’exécutait avant elle.
Continuez à lire l’ancienne entrée jusqu’à ce que chaque chaîne se soit poursuivie avec
le nouveau code.

**[Redrive](../failures-and-recovery.md#redrive)** réutilise les étapes enregistrées
d’une exécution échouée et demande le même code de workflow. Une fois un code de
workflow modifié déployé, le Server refuse le redrive avec
`workflow_definition_unavailable_or_changed`. Faites le redrive des exécutions échouées
avant de déployer la modification. Modifier seulement le code des activités n’empêche
pas un redrive.

## Si une modification bloque des exécutions ouvertes {#recover}

Une exécution dont l’historique ne correspond plus au code n’est pas perdue. Elle reste
ouverte, avec son entrée et son historique intacts, mais n’avance plus. Pour la relancer :

1. Déployez un code capable de lire l’exécution, par exemple la version précédente.
2. [Réparez](../failures-and-recovery.md#repair) l’exécution pour que le Server réessaie :

   ```bash
   dw workflow:repair "$WORKFLOW_ID"
   ```

Une exception dans votre code de workflow est différente : elle peut faire échouer
l’exécution définitivement. Ni une réparation ni un redrive ne la rétablissent. En Python, par
exemple, `order["amount_cents"]` lève `KeyError` pour une ancienne commande. Le test de
relecture détecte aussi ce cas.
