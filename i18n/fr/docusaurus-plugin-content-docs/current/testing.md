---
sidebar_position: 9
title: Tests
description: Testez des workflows sans Server, avec un Server de développement, et en rejouant des exécutions enregistrées avant un déploiement, en Go, PHP, Python, Rust et TypeScript.
tags:
  - testing
  - replay
  - operations
keywords:
  - tests de workflow
  - tests de relecture
  - export d’historique
  - serveur de développement
  - non-déterminisme
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Tests {#testing}

Il existe trois sortes de tests, et chacune trouve des erreurs différentes :

1. **[Sans Server.](#test-without-a-server)** Vérifiez les branches et le
   résultat d’un workflow en quelques millisecondes, avec des activités
   simulées.
2. **[Avec un Server de développement.](#test-against-a-development-server)**
   Exécutez votre vrai worker, pour ce que la première sorte ne peut pas faire.
3. **[Relecture.](#replay-before-deployment)** Avant de déployer du code de
   workflow modifié, vérifiez que les exécutions ouvertes peuvent continuer avec
   ce code.

## Tester sans Server {#test-without-a-server}

Tous les exemples testent le même workflow. Il débite une commande avec
l’activité `orders.charge` et renvoie le reçu.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"
	"testing"
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID     string
	Amount int
}

var (
	ChargeOrder = dw.Workflow[Order, string]("orders.charge-order")
	Charge      = dw.Activity[Order, string]("orders.charge")
)

func chargeOrder(ctx workflow.Context, order Order) (string, error) {
	return workflow.CallActivity(ctx, Charge, order)
}

func TestChargeOrder(t *testing.T) {
	var registry worker.Registry
	if err := worker.RegisterWorkflow(&registry, ChargeOrder, chargeOrder); err != nil {
		t.Fatal(err)
	}
	fakeCharge := func(_ context.Context, order Order) (string, error) {
		return "receipt-" + order.ID, nil
	}
	if err := worker.RegisterActivity(&registry, Charge, fakeCharge); err != nil {
		t.Fatal(err)
	}
	start := time.Date(2026, 12, 1, 9, 0, 0, 0, time.UTC)
	run, err := worker.RunWorkflowInProcess(t.Context(), &registry, ChargeOrder, Order{ID: "1042", Amount: 4200}, start)
	if err != nil {
		t.Fatal(err)
	}
	if run.Result != "receipt-1042" {
		t.Fatalf("result = %q", run.Result)
	}
	if err := worker.ReplayExport(t.Context(), &registry, run.History); err != nil {
		t.Fatal(err)
	}
}
```

Le test a sa propre horloge, donc un minuteur d’une journée ne prend aucun
temps. Indiquez dans l’appel ce qui se passe et quand. Avec
`worker.InProcessSignal(Approve, Approval{By: "ada"}, time.Hour)` comme dernier
argument, le signal arrive après une heure dans le temps du workflow.
`worker.InProcessCancellation` annule l’exécution, et `worker.InProcessChild`
fournit le résultat d’un workflow enfant. Si rien ne met fin à une attente,
l’erreur dit ce que le workflow attend.

Les dernières lignes rejouent l’exécution, ce qui détecte le code qui [ne peut
pas être rejoué](./polyglot/go.md#replay-safe-code). Donnez à chaque test
parallèle sa propre `Registry`. Toutes les options se trouvent dans la
[documentation
Go](https://go.durable-workflow.com/sdk/worker/#RunWorkflowInProcess).

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Activity;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Client;
use DurableWorkflow\Testing\InMemoryTransport;
use DurableWorkflow\Testing\WorkerTestHarness;
use DurableWorkflow\Worker;
use DurableWorkflow\Worker\ActivityContext;
use DurableWorkflow\Worker\WorkflowContext;
use PHPUnit\Framework\TestCase;

final class ChargeOrder
{
    #[Workflow('orders.charge-order')]
    public function run(WorkflowContext $context, string $orderId, int $amount): string
    {
        return $context->activity('orders.charge', [$orderId, $amount]);
    }
}

final class PaymentActivities
{
    #[Activity('orders.charge')]
    public function charge(ActivityContext $context, string $orderId, int $amount): string
    {
        return "receipt-{$orderId}";
    }
}

final class ChargeOrderTest extends TestCase
{
    public function testChargesTheOrder(): void
    {
        $client = new Client('http://test', transport: new InMemoryTransport());
        $harness = new WorkerTestHarness(
            Worker::create($client, 'orders')->register(ChargeOrder::class, PaymentActivities::class),
        );

        $harness->assertWorkflowEmits('orders.charge-order', 'schedule_activity', ['1042', 4200]);
        self::assertSame('receipt-1042', $harness->runActivity('orders.charge', ['1042', 4200]));
    }
}
```

`assertWorkflowEmits()` vérifie la prochaine étape que suit le workflow. Pour
vérifier une étape ultérieure, passez à `runWorkflow()` l’historique jusqu’à ce
point. `runActivity()`, `runQuery()` et `runUpdate()` appellent directement ces
méthodes. Pour tester le code qui démarre des workflows et envoie des signaux,
utilisez `WorkflowClientFake`. Consultez
[Testing](https://php.durable-workflow.com/build/testing/) dans la documentation
PHP.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow
from durable_workflow.testing import WorkflowEnvironment


@workflow.defn(name="orders.charge-order")
class ChargeOrder:
    def run(self, ctx, order_id, amount):
        return (yield ctx.schedule_activity("orders.charge", [order_id, amount]))


def test_charge_order():
    env = WorkflowEnvironment()
    env.register_activity("orders.charge", lambda order_id, amount: "receipt-" + order_id)
    assert env.execute_workflow(ChargeOrder, "1042", 4200) == "receipt-1042"
```

Le test a sa propre horloge, donc un minuteur d’une journée ne prend aucun
temps. Indiquez avant l’exécution ce qui se passe et quand. Avec
`env.signal("approve", ["ada"], after=3600)`, le signal arrive après une heure
dans le temps du workflow. `env.cancel(after=60)` annule l’exécution, et
`env.register_child_workflow_result` définit le résultat d’un workflow enfant.
Si rien ne met fin à une attente, l’erreur dit ce que le workflow attend.
Consultez [Tests](https://python.durable-workflow.com/guides/testing/#without-a-server) dans la documentation du SDK Python.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{Result, json, testing::{WorkflowEnvironment, WorkflowHistory}};

#[tokio::test]
async fn charges_the_order() -> Result<()> {
    let mut env = WorkflowEnvironment::new()?;
    env.register_workflow("orders.charge-order", |ctx, input| async move {
        ctx.activity("orders.charge", input).await
    });
    env.mock_activity("orders.charge", |_, input| async move {
        Ok(json!(format!("receipt-{}", input[0].as_str().unwrap_or_default())))
    });

    assert_eq!(env.run_workflow("orders.charge-order", json!(["1042", 4200])).await?, json!("receipt-1042"));

    let history = WorkflowHistory::from_export(env.last_history().unwrap().export())?;
    assert!(env.replay(&history)?.completed);
    Ok(())
}
```

Le test a sa propre horloge, donc un minuteur d’une journée ne prend aucun
temps. Indiquez avant l’exécution ce qui se passe et quand. Avec
`env.signal_after(Duration::from_secs(3600), "approve", json!(["ada"]))?`, le
signal arrive après une heure dans le temps du workflow. `env.cancel_after`
annule l’exécution, et `env.mock_child_workflow` fournit le résultat d’un
workflow enfant. Si rien ne met fin à une attente, l’erreur dit ce que le
workflow attend. Les dernières lignes de l’exemple rejouent l’exécution, ce qui
détecte le code qui [ne peut pas être
rejoué](./polyglot/rust.md#rust-determinism-rules).

`WorkflowEnvironment::from_worker(worker)` reprend les workflows et les
activités de votre worker. Consultez
[Testing](https://rust.durable-workflow.com/durable_workflow/guide/testing/index.html)
dans la documentation Rust.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="charge-order.test.ts"
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { WorkflowTestEnvironment } from '@durable-workflow/sdk/testing';
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const charge = defineActivity<[orderId: string, amount: number], string>('orders.charge');
const chargeOrder = defineWorkflow('orders.charge-order', async (ctx, orderId: string, amount: number) => ctx.activity(charge, orderId, amount));

test('charges the order', async () => {
  const env = new WorkflowTestEnvironment();
  env.mockActivity(charge, (_ctx, orderId) => `receipt-${orderId}`);
  const handle = await env.start(chargeOrder, { args: ['1042', 4200] });
  assert.equal(await handle.result(), 'receipt-1042');
});
```

`WorkflowTestEnvironment` exécute un workflow et ses workflows enfants dans un
seul processus et saute les délais des temporisateurs et des relances. Le handle
envoie des signaux, des requêtes de lecture, des mises à jour et des annulations.
Une activité sans implémentation ni version factice fait échouer le test.
Consultez
[`WorkflowTestEnvironment`](https://typescript.durable-workflow.com/api/sdk/testing/WorkflowTestEnvironment/)
dans la référence de l’API TypeScript.

</TabItem>
</Tabs>

## Tester avec un Server de développement {#test-against-a-development-server}

Certaines choses ont besoin d’un Server : les requêtes de lecture, les mises à
jour, les limites de temps des activités, les sessions de worker, l’annulation
d’une portée, et les workers dans différents langages qui travaillent ensemble.

`dw server:start-dev` en démarre un sans Docker. Démarrez-le une seule fois pour
tous les tests, connectez-y votre client et votre worker, et arrêtez-le à la fin :

```bash
dw server:start-dev --port=0 --data-dir="$(mktemp -d)"
```

Avec `--port=0`, il prend un port libre et affiche l’adresse. Le jeton est
`dev-token`. Avec un nouveau répertoire de données à chaque fois, les tests ne
voient pas les anciennes exécutions. [Toutes les
options](./polyglot/cli.mdx#server-start-dev)

En Go, le module `workflowtest` s’en charge pour vous et démarre un Server pour
chaque test. Le guide Go contient [un test complet](./polyglot/go.md#testing).

## Relecture avant déploiement ou retour arrière {#replay-before-deployment}

La relecture exécute votre nouveau code de workflow avec l’historique enregistré
d’une exécution. Aucune activité n’est exécutée. Si le code suit une autre étape
que celle enregistrée, le test échoue et indique l’étape. En production, cette
exécution s’arrêterait à cette étape jusqu’à ce que vous déployiez du code qui
convient. Pour savoir comment changer le code sans que cela arrive, lisez
[Modifier un workflow pendant que des exécutions sont
ouvertes](./features/versioning.md).

### Collecter des historiques {#collect-histories}

Exportez des exécutions depuis votre Server :

```bash
dw workflow:history-export "$WORKFLOW_ID" "$RUN_ID" --output-file="replay/$RUN_ID.json"
```

Choisissez des exécutions qui se sont déroulées différemment, par exemple avec
une relance, un signal ou une limite de temps dépassée. La relecture ne vérifie
que les étapes suivies par ces exécutions. Conservez les fichiers avec vos
tests, et lancez la relecture en CI. Avant un retour arrière, rejouez aussi des
exécutions du nouveau code avec l’ancien code.

- Le SDK Go ne rejoue que les exécutions clôturées.
- Une exécution dont la [rétention](./retention.md#export-before-pruning) a
  supprimé l’historique ne peut pas être rejouée. Son export indique
  `history_complete: false`.
- Si une activité a échoué avec une liste de causes, l’exécution a besoin d’[un
  autre format d’export](./failures-and-recovery.md#cause-chain-export).
- Si vous conservez de grandes charges utiles dans un [stockage
  externe](./features/external-payload-storage.md), la relecture doit pouvoir y
  accéder.

### Rejouer avec chaque SDK {#service-sdk-replay}

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"os"
	"testing"

	"go.durable-workflow.com/sdk/worker"
)

func TestReplayRecordedRuns(t *testing.T) {
	var registry worker.Registry
	if err := worker.RegisterWorkflow(&registry, ChargeOrder, chargeOrder); err != nil {
		t.Fatal(err)
	}
	if err := worker.ReplayDirectory(t.Context(), &registry, os.DirFS("replay")); err != nil {
		t.Fatal(err)
	}
}
```

`worker.ReplayDirectory` rejoue chaque fichier du répertoire. Si une étape
diffère, l’erreur est un `*worker.ShapeMismatch` avec l’étape enregistrée, la
nouvelle étape et la ligne dans votre code. Pour une exécution poursuivie par
continue-as-new, utilisez
[`worker.ReplayContinuation`](https://go.durable-workflow.com/sdk/worker/#ReplayContinuation).

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Codec\AvroPayloadCodec;
use DurableWorkflow\Exception\NonDeterministicWorkflow;
use DurableWorkflow\Worker;
use DurableWorkflow\Worker\Replayer;
use DurableWorkflow\Worker\ReplayResult;

function replayRecordedRun(Worker $worker, string $exportPath): ReplayResult
{
    $export = json_decode(file_get_contents($exportPath), true);
    $codec = new AvroPayloadCodec();

    try {
        return (new Replayer($codec))->replay(
            $worker->registeredHandler('workflow', 'orders.charge-order'),
            $export['history_events'],
            $codec->decodeEnvelope($export['payloads']['arguments']['data']),
            $worker->taskQueue,
        );
    } catch (NonDeterministicWorkflow $divergence) {
        throw new RuntimeException('Replay diverged: '.$divergence->getMessage(), previous: $divergence);
    }
}
```

Utilisez le codec de charge utile de votre application. Si une étape diffère,
vous obtenez une `NonDeterministicWorkflow`, dont `workflowSource()` indique le
fichier et la ligne. `Replayer::replayPortableHistory()` prend l’export de
`Client::exportPortableWorkflowHistory()` et vérifie aussi qu’il n’a pas été
modifié. Consultez [Testing](https://php.durable-workflow.com/build/testing/)
dans la documentation PHP.

</TabItem>
<TabItem value="python" label="Python">

```python
import json
from pathlib import Path

from durable_workflow import Replayer


def test_replay_recorded_runs():
    replayer = Replayer(workflows=[ChargeOrder])
    for path in sorted(Path("replay").glob("*.json")):
        replayer.replay(json.loads(path.read_text()))
```

Si une étape diffère, vous obtenez une `NonDeterministicReplayError`.
`verify_replay()` renvoie plutôt un rapport avec la fonction, le fichier et la
ligne. Consultez [Tester la relecture d’un historique de
production](https://python.durable-workflow.com/guides/testing/#replay-a-recorded-run) dans
la documentation du SDK Python.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::testing::{WorkflowEnvironment, WorkflowHistory};

pub fn replay_recorded_run(env: &WorkflowEnvironment, path: &str) -> Result<(), Box<dyn std::error::Error>> {
    let export = serde_json::from_slice(&std::fs::read(path)?)?;
    let history = WorkflowHistory::from_export(export)?;
    let report = env.replay(&history)?;
    assert!(report.completed);
    Ok(())
}
```

Si une étape diffère, vous obtenez une `Error::NonDeterministicReplay` avec
l’étape, ce qui a été enregistré et ce que fait maintenant votre code. Pour
l’export d’une exécution encore ouverte, `report.completed` vaut `false`, donc
omettez cette ligne. Consultez
[Testing](https://rust.durable-workflow.com/durable_workflow/guide/testing/index.html)
dans la documentation Rust.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="replay-charge-order.ts"
import { readFile } from 'node:fs/promises';
import { replay } from '@durable-workflow/sdk/testing';
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const charge = defineActivity<[orderId: string, amount: number], string>('orders.charge', {
  startToCloseTimeout: 30,
});

export const chargeOrder = defineWorkflow('orders.charge-order', async (ctx, orderId: string, amount: number) => {
  return await ctx.activity(charge, orderId, amount);
});

const run = JSON.parse(await readFile('replay/order-1042.json', 'utf8'));
const result = await replay(chargeOrder, run);
if (result.outcome === 'nondeterminism') {
  throw new Error(result.nondeterminism.message);
}
```

Si une étape diffère, `outcome` vaut `nondeterminism`, et le message indique
l’étape enregistrée. `replay()` accepte aussi ce que renvoie
`WorkflowHandle.history()`. Consultez [`replay()`](https://typescript.durable-workflow.com/api/sdk/testing/) dans la référence de l’API TypeScript.

</TabItem>
</Tabs>

## Garder les tests de délai rapides {#keeping-delay-tests-fast}

Sans Server, les minuteurs et les pauses entre les relances ne prennent aucun
temps. Un Server de développement attend réellement, et toujours des secondes
entières : 100 ms deviennent une seconde. Faites donc du délai une entrée ou un
réglage de votre workflow, et gardez-le court dans le test. Changer l’horloge
dans votre processus de test ne change pas celle du Server.

## Voir aussi {#see-also}

- [Échecs et reprise](./failures-and-recovery.md)
- [Modifier un workflow pendant que des exécutions sont
  ouvertes](./features/versioning.md)
- [Déployer workers et Servers sans
  interruption](./polyglot/worker-build-id-rollout.md)
