---
sidebar_position: 15
title: Modifier un workflow pendant que des exécutions sont ouvertes
description: Déployer du nouveau code de workflow sans casser les exécutions déjà ouvertes. Ce qui est sans risque, ce qui demande un marqueur de version, un test de relecture, et comment supprimer l’ancien code, en Go, PHP, Python, Rust et TypeScript.
tags:
  - versioning
  - testing
  - deployments
keywords:
  - gestion des versions de workflow
  - modifier l’entrée d’un workflow
  - patched
  - getVersion
  - correctifs échelonnés
  - test de relecture
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Modifier un workflow pendant que des exécutions sont ouvertes {#versioning}

Une exécution peut rester ouverte pendant des mois. Quand un worker la poursuit,
il exécute de nouveau votre code de workflow depuis le début et compare chaque
étape avec l’historique enregistré. Le nouveau code doit donc suivre les mêmes
étapes, dans le même ordre, que le code qui a écrit l’historique. Il doit aussi
lire l’entrée et les résultats écrits par l’ancien code, car rien ne les
convertit.

Une modification peut fonctionner pour toutes les nouvelles exécutions et
arrêter quand même celles qui sont ouvertes.

Une nouvelle version du Server ou d’un SDK concerne aussi ces exécutions. Lisez
[Workflows qui attendent pendant des mois](../deployment.md#long-waits).

## Ce que demande chaque modification {#decide}

Une étape est une activité, un temporisateur, un workflow enfant ou une attente.

| Modification | Que faire |
| --- | --- |
| Ajouter un champ d’entrée, ou un argument à la fin | Donnez-lui une valeur par défaut. |
| Renommer un champ d’entrée | [Lisez les deux noms](#example). |
| Supprimer un champ d’entrée | Cessez de le lire. |
| Supprimer ou réordonner des arguments positionnels | Ne le faites pas. Les valeurs enregistrées se retrouveraient dans le mauvais paramètre. Laissez l’ancien argument en place et ignorez-le. |
| Changer le type ou l’unité d’un champ | Ajoutez un champ avec un nouveau nom et procédez comme pour un renommage. |
| Ajouter un champ au résultat d’une activité | Lisez-le avec une valeur par défaut. |
| Ajouter, supprimer, réordonner ou remplacer une étape | [Utilisez `patched()`](#example). |
| Changer les options d’une étape, comme le délai d’un temporisateur, une limite de temps, une politique de relance ou une file de tâches | Changez-les simplement. Une étape qu’une exécution a déjà démarrée garde ses anciennes options. |
| Donner un autre ID de workflow à un workflow enfant | Utilisez `patched()`. |
| Changer ce que vous passez à une activité | En Go, utilisez `patched()`. Dans les autres SDK, une exécution qui a déjà dépassé l’étape garde son résultat enregistré. |
| Changer le sens de l’entrée ou du résultat d’une activité | Ajoutez une activité avec un nouveau nom et choisissez entre les deux avec `patched()`. |
| Réécrire la plus grande partie du workflow | [Utilisez un nouveau type de workflow](#new-type). |

Une activité qui attend sa prochaine tentative garde elle aussi son ancienne
entrée, et peut s’exécuter sur un nouveau worker.

## Exemple : renommer un champ et ajouter une étape {#example}

La version 1 de ce workflow prenait une commande avec un `amount` et la
débitait. La version 2 appelle ce champ `amount_cents` et fait un contrôle
antifraude avant le débit. Une exécution ouverte a l’ancien nom dans son entrée,
et le débit a peut-être déjà eu lieu.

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

Un pointeur indique si un champ était présent. Un simple `int` lirait un champ
manquant comme `0`.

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

`patched()` enregistre sa réponse dans l’historique. Il renvoie true pour les
nouvelles exécutions, et false pour une exécution qui a dépassé ce point avant
que le contrôle n’existe. La réponse reste la même à chaque relecture de
l’exécution. Utilisez un nouvel identifiant de changement, comme
`orders.fraud-check`, pour chaque modification.

Ne donnez pas au nouveau nom de champ une valeur par défaut comme `0`. Une
ancienne commande serait alors traitée avec un montant nul, et rien ne
signalerait d’erreur.

## Tester la modification avec une exécution enregistrée {#test}

Sauvegardez une exécution que la version 1 a terminée :

```bash
dw workflow:history-export "$WORKFLOW_ID" "$RUN_ID" --output-file=replay/order-1042.json
```

Ce test exécute le nouveau code avec cet enregistrement. Il n’a pas besoin de
Server et n’appelle aucune activité.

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

        // Throws NonDeterministicWorkflow when a step or its arguments differ from the recording.
        $result = (new Replayer($codec))->replay(
            fn (WorkflowContext $context, array $order) => (new ProcessOrderWorkflow())->run($context, $order),
            $export['history_events'],
            $codec->decodeEnvelope($export['payloads']['arguments']['data']),
            'orders',
        );

        // Replay doesn't compare the final result, so the test does.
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

    # Raises NonDeterministicReplayError when a step or its arguments differ from the recording.
    outcome = Replayer(workflows=[ProcessOrder]).replay(export)

    # Replay doesn't compare the final result, so the test does.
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
    // Compares each step, its arguments and the final result with the recording. Contacts no Server.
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
import { replay } from '@durable-workflow/sdk/testing';
import { processOrder } from './process-order.ts';

test('a recorded order still replays', async () => {
  const run = JSON.parse(await readFile('replay/order-1042.json', 'utf8'));

  // Compares each step, its arguments and the final result with the recording.
  const result = await replay(processOrder, run);
  assert.equal(result.outcome, 'completed', JSON.stringify(result));
});
```

</TabItem>
</Tabs>

Pour le voir échouer, retirez la condition `patched()` afin que le contrôle
antifraude s’exécute toujours. Le test signale alors que le workflow a demandé
`orders.check-fraud` là où l’enregistrement contient `orders.charge`.

| SDK | Une étape différente | Des arguments d’activité différents | Un résultat final différent | Accepte une exécution ouverte |
| --- | --- | --- | --- | --- |
| Go | Oui | Oui | Oui | Non |
| PHP | Oui | Oui | Votre test le compare | Oui |
| Python | Oui | Oui | Votre test le compare | Oui |
| Rust | Oui | Oui | Oui | Oui |
| TypeScript | Oui | Oui | Oui | Oui |

Si le test signale des arguments que vous avez modifiés volontairement, indiquez
le nom de l’activité, ou celui du signal que votre workflow envoie à un autre. Un
worker en service peut aussi comparer les arguments. Seul Go le fait par défaut,
et il bloque l’exécution. Pour obtenir plutôt un avertissement :

| SDK | Accepter une modification dans un test | Avertir dans un worker en service |
| --- | --- | --- |
| Go | `worker.ReplayOptions{AcceptChangedArguments: []string{"orders.charge"}}` | `worker.Config{ChangedArguments: worker.ChangedArgumentsWarn}` |
| PHP | `acceptChangedArguments: ['orders.charge']` | `changedArguments: ChangedArguments::Warn` |
| Python | `Replayer(..., accept_changed_arguments=["orders.charge"])` | `Worker(..., changed_arguments="warn")` |
| Rust | `env.accept_changed_arguments(["orders.charge"])` | `worker.changed_arguments(ChangedArguments::Warn)` |
| TypeScript | `replay(processOrder, run, { acceptChangedArguments: ['orders.charge'] })` | `new Worker({ ..., changedArguments: 'warn' })` |

Le worker journalise alors l’étape et continue avec le résultat enregistré. Chaque
SDK a aussi les valeurs « off » et « block ». Avec « block »,
l’[exécution s’arrête](#blocked-run) jusqu’à ce que le code convienne à nouveau.

Un enregistrement ne couvre que le chemin suivi par cette exécution. Gardez-en
un pour chaque chemin sur lequel vos exécutions ouvertes peuvent se trouver.
Avant de revenir à une version plus ancienne, testez ce code avec des
enregistrements de la plus récente.

## Déployer la modification {#deploy-order}

Pendant un déploiement, anciens et nouveaux workers tournent côte à côte, et
chacun peut recevoir n’importe quelle exécution. Modifiez donc l’entrée dans cet
ordre :

1. Déployez des workers qui lisent à la fois l’ancienne et la nouvelle entrée.
2. Quand il ne reste plus aucun ancien worker, commencez à envoyer la nouvelle
   entrée.
3. Supprimez le code de l’ancienne entrée quand plus aucune exécution ouverte ne
   la contient.

Une nouvelle étape pose le même problème : un ancien worker ne peut pas
poursuivre une exécution qu’un nouveau worker a envoyée dans la nouvelle
branche. Arrêtez les anciens workers avant de démarrer les nouveaux, ou utilisez
un correctif échelonné.

### Correctifs échelonnés {#staged-patches}

Avec un correctif échelonné, aucune exécution ne prend la nouvelle branche tant
que vous ne l’avez pas décidé. Le Server ne le permet que lorsque tous les
workers en marche de la file de tâches connaissent la modification.

Définissez d’abord `DW_WORKFLOW_TURN_ENROLLMENT=true` sur chaque nœud du Server.
Seules les exécutions démarrées ensuite peuvent prendre un correctif échelonné.

1. **Indiquez l’identifiant de changement dans les réglages du worker,** et
   gardez `patched()` dans le workflow :

   | SDK | Réglage |
   | --- | --- |
   | Go | `worker.Config{SupportedPatchIDs: []string{"orders.fraud-check"}}` |
   | PHP | `Worker::create($client, 'orders', supportedPatchIds: ['orders.fraud-check'])` |
   | Python | `Worker(client, task_queue="orders", supported_patch_ids=["orders.fraud-check"])` |
   | Rust | `Worker::new(client, "orders").supported_patch_ids(&["orders.fraud-check"])?` |
   | TypeScript | `new Worker({ taskQueue: 'orders', supportedPatchIds: ['orders.fraud-check'] })` |

2. **Enregistrez la modification** pour la file de tâches, avec un jeton
   d’opérateur :

   ```bash
   curl -fsS -X POST "$DURABLE_WORKFLOW_SERVER_URL/api/task-queues/orders/staged-workflow-patches" \
     -H "Authorization: Bearer $DW_OPERATOR_TOKEN" \
     -H "X-Namespace: default" \
     -H "X-Durable-Workflow-Control-Plane-Version: 2" \
     -H "Content-Type: application/json" \
     -d '{"change_id": "orders.fraud-check"}'
   ```

3. **Déployez les nouveaux workers.** Un `GET` sur la même adresse montre la
   modification comme `unready` tant que certains workers de workflow de la file
   ne l’indiquent pas, puis comme `inactive`. Toutes les exécutions prennent
   encore l’ancienne branche.
4. **Activez-la :** envoyez le même `POST` à
   `.../staged-workflow-patches/activate`. À partir de là, une exécution qui
   atteint la modification pour la première fois prend la nouvelle branche. Vous
   ne pouvez pas annuler cette activation.

Si vous revenez à des workers qui ne connaissent pas la modification, les
nouvelles décisions prennent de nouveau l’ancienne branche. Les exécutions qui
ont déjà une décision attendent un worker qui la connaît ; gardez-en donc un en
marche jusqu’à ce qu’elles soient terminées.

## Supprimer l’ancienne branche {#check-version-usage}

Vérifiez d’abord qu’aucune exécution ouverte n’en a besoin :

```bash
dw workflow:version-usage orders.process orders.fraud-check --min-version=1
```

L’ancienne branche peut disparaître quand **legacy** et **unknown** sont tous
deux à zéro. Unknown désigne les exécutions sans réponse enregistrée : elles ont
dépassé l’emplacement de la modification avant qu’elle n’existe, ou ne l’ont pas
encore atteint.

| Où | Comment |
| --- | --- |
| Waterline | La page **Version usage**. |
| CLI | `dw workflow:version-usage <workflow-type> <change-id> --min-version=N`, avec `--state`, `--limit`, `--namespace` et `--json`. |
| API du Server | `GET /api/workflow-version-usage` |
| Go | `c.WorkflowVersionUsage(ctx, client.VersionUsageOptions{WorkflowType: "orders.process", ChangeID: "orders.fraud-check", MinVersion: 1})` |
| PHP | `$client->workflowVersionUsage('orders.process', 'orders.fraud-check', 1)` |
| Python | `await client.workflow_version_usage("orders.process", "orders.fraud-check", 1)` |
| Rust | `client.workflow_version_usage(VersionUsageOptions::new("orders.process", "orders.fraud-check", 1)).await?` |
| TypeScript | Pas de méthode cliente ; utilisez la CLI ou l’API du Server. |

### Remplacer `patched()` {#deprecate-patch}

Supprimez l’ancienne branche et mettez `deprecatePatch()` à la place de
`patched()`. Les exécutions qui ont la réponse dans leur historique peuvent
ainsi toujours être rejouées. Vous pourrez le retirer quand plus aucune de ces
exécutions ne sera ouverte ; d’ici là, laissez-le en place.

| SDK | Appel |
| --- | --- |
| Go | `workflow.DeprecatePatch(ctx, "orders.fraud-check")` |
| PHP | `$context->deprecatePatch('orders.fraud-check');` |
| Python | `yield ctx.deprecate_patch("orders.fraud-check")` |
| Rust | `ctx.deprecate_patch("orders.fraud-check")?;` |
| TypeScript | `await ctx.deprecatePatch('orders.fraud-check');` |

Pour un correctif échelonné, gardez l’identifiant de changement dans les
réglages du worker tant que `deprecatePatch()` est là.

### Une modification en plusieurs versions {#get-version}

Quand vous modifiez de nouveau le même endroit, `getVersion()` prend la version
la plus ancienne et la plus récente que votre code prend en charge, et renvoie
celle à exécuter. Les nouvelles exécutions obtiennent la plus récente. Celles
qui ont dépassé ce point avant la première modification obtiennent `-1`.

| SDK | Appel |
| --- | --- |
| Go | `version, err := workflow.GetVersion(ctx, "orders.pricing", workflow.DefaultVersion, 2)` |
| PHP | `$version = $context->getVersion('orders.pricing', -1, 2);` |
| Python | `version = yield ctx.get_version("orders.pricing", -1, 2)` |
| Rust | `let version = ctx.get_version("orders.pricing", -1, 2)?;` |
| TypeScript | `const version = await ctx.getVersion('orders.pricing', DEFAULT_VERSION, 2);` |

Gardez une branche pour chaque version entre les deux. Pour abandonner la plus
ancienne, relevez le minimum après la même vérification, avec `--min-version`
réglé sur le nouveau minimum.

## Utiliser un nouveau type de workflow {#new-type}

Quand la plupart des étapes changent, les marqueurs de version rendent le code
difficile à suivre. Enregistrez un second workflow, comme `orders.process.v2`, à
côté du premier :

1. Déployez des workers qui enregistrent les deux types.
2. Démarrez les nouvelles exécutions avec le nouveau type.
3. Supprimez l’ancien type quand plus aucune de ses exécutions n’est ouverte.

Un workflow qui utilise [continue-as-new](./continue-as-new.md) recommence avec
un historique vide. La nouvelle exécution n’a pas de marqueurs de version et
prend les nouvelles branches, mais son entrée vient de l’ancien code. Continuez
à lire l’ancienne entrée jusqu’à ce que chaque workflow ait continué avec le
nouveau code.

## Quand une exécution ne peut pas suivre le nouveau code {#blocked-run}

L’exécution s’arrête et reste ouverte, son historique inchangé. Waterline
affiche « Replay blocked ». Là et avec `dw workflow:describe <workflow-id>`, vous voyez
l’endroit dans le code et l’heure du prochain essai.

**Que faire :** déployez un code capable de rejouer l’exécution : l’ancien code, ou
le nouveau avec un appel à `patched()`. L’exécution reprend alors d’elle-même : le
Server réessaie sans cesse, à cinq minutes d’intervalle au plus, et environ dans la
minute qui suit le démarrage d’un nouveau worker. Pour réessayer tout de suite,
lancez `dw workflow:repair <workflow-id>`.

Un signal arrivé pendant que l’exécution était bloquée n’est pas perdu. Si
l’exécution attend avec une limite de temps, le signal compte s’il est arrivé
avant cette limite.

Une exception dans votre code de workflow est un cas différent, car elle peut
terminer l’exécution en échec. En Python, par exemple, `order["amount_cents"]`
lève `KeyError` pour une ancienne commande. Le test de relecture détecte cela
aussi. Pour reprendre une exécution échouée depuis sa dernière bonne étape,
consultez [Redrive](../failures-and-recovery.md#redrive). Il faut pour cela le
même code de workflow ; faites-le donc avant de déployer une modification.
