---
sidebar_position: 9
title: Tests
description: Tester le code Durable Workflow sans Server, contre un Server de développement local, et en rejouant des historiques exportés avant un déploiement, avec les outils de test des SDK Go, PHP, Python, Rust et TypeScript.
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

Testez le code de workflow à trois niveaux :

1. **Sans Server.** Exécutez un workflow dans le processus avec des activités
   factices, pour vérifier rapidement ses branches et ses résultats.
2. **Contre un Server de développement.** Exécutez de vrais workers contre un
   Server local, pour vérifier ce que le Server enregistre, accepte et refuse.
3. **Par relecture.** Rejouez des historiques exportés d’exécutions réelles
   contre le code candidat avant de le déployer ou de revenir en arrière,
   pour prouver que le nouveau code prend les mêmes décisions pour les
   exécutions qui existent déjà.

Chaque niveau détecte des problèmes que les autres manquent. Une exécution
dans le processus ne met pas à l’épreuve les vérifications de protocole du
Server, et la relecture ne couvre que les chemins que les exécutions
enregistrées ont réellement empruntés.

## Tester sans Server {#test-without-a-server}

Chaque exemple teste le même workflow, qui débite une commande au moyen d’une
activité `orders.charge` et renvoie le reçu.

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

`worker.RunWorkflowInProcess` exécute le workflow au moyen du moteur de
relecture du worker avec une horloge virtuelle ; les temporisateurs se terminent
donc immédiatement. Il prend en charge les activités réussies avec les options
par défaut, les activités locales réussies et les temporisateurs séquentiels ;
toute autre commande renvoie une erreur avec l’historique enregistré jusque-là.
`run.History` est un export d’historique que `worker.ReplayExport` accepte.
Donnez à chaque test parallèle son propre `Registry`. Consultez [Tester les
workflows dans le
processus](https://go.durable-workflow.com/sdk/worker/#RunWorkflowInProcess)
dans la documentation Go, et exécutez
[`workflowcheck`](./polyglot/go.md#workflowcheck) en CI pour trouver les appels
qui ne sont pas sûrs à la relecture.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Client;
use DurableWorkflow\Testing\InMemoryTransport;
use DurableWorkflow\Testing\WorkerTestHarness;
use DurableWorkflow\Worker;
use PHPUnit\Framework\TestCase;

final class ChargeOrderWorkflowTest extends TestCase
{
    public function testChargesTheOrder(): void
    {
        $client = new Client('http://durable-workflow.test', transport: new InMemoryTransport());
        $worker = (new Worker($client, 'orders'))
            ->register(ChargeOrderWorkflow::class, PaymentActivities::class);
        $harness = new WorkerTestHarness($worker);

        $harness->assertWorkflowEmits('orders.charge-order', 'schedule_activity', ['1042', 4200]);
        $harness->assertActivityResult('orders.charge', 'receipt-1042', ['1042', 4200]);
    }
}
```

`WorkerTestHarness` exécute les handlers d’un worker enregistré sans
interroger de Server. `runWorkflow()` exécute une tâche de workflow contre
l’historique que vous transmettez et renvoie les commandes qu’elle
enverrait ; `runActivity()`, `runQuery()` et `runUpdate()` appellent
directement ces handlers, et chacune a un équivalent `assert…`.
`WorkflowClientFake` enregistre les démarrages, signaux et mises à jour que
le code de l’application envoie au moyen d’un client. Consultez le
[guide de test PHP](https://php.durable-workflow.com/build/testing/).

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

`WorkflowEnvironment` mène un workflow jusqu’à son terme dans un seul
processus. Il résout les activités et les workflows enfants à partir des
résultats ou des fonctions que vous enregistrez, déclenche immédiatement les
temporisateurs et les effets de bord, livre les signaux en file et suit les
continue-as-new. Une activité sans résultat enregistré lève `KeyError` ; une
fixture manquante échoue donc bruyamment. `env.runs` conserve l’historique
de chaque exécution pour d’autres assertions. Consultez
[Tests](./polyglot/python.md#testing) dans le guide du SDK Python.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{Result, json, testing::{WorkflowEnvironment, WorkflowHistory}};

pub async fn test_charge_order() -> Result<()> {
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

`testing::WorkflowEnvironment` exécute les workflows et activités enregistrés
dans le processus courant, sans Server. `run_activity()` exécute une
tentative d’activité, `mock_activity()` remplace explicitement une activité,
et `run_workflow()` exécute un workflow jusqu’à son terme en sautant les
délais des temporisateurs et des relances. `from_worker(worker)` réutilise
les enregistrements d’une application. Les signaux, les enfants, les
sessions de worker, le continue-as-new et l’annulation nécessitent des tests
d’intégration ; l’environnement renvoie `Error::Testing` pour eux. Consultez
[Tests hors ligne et relecture](./polyglot/rust.md#offline-testing-and-replay)
dans le guide du SDK Rust.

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
[Tester des workflows dans le processus](./polyglot/typescript.md#in-process-tests)
dans le guide du SDK TypeScript.

</TabItem>
</Tabs>

## Tester contre un Server de développement {#test-against-a-development-server}

`dw server:start-dev` exécute un Server local avec une base de données
SQLite intégrée et ne nécessite ni Docker ni installation séparée. Démarrez-en
un par exécution de tests, pointez le client et le worker du SDK vers lui, et
arrêtez-le ensuite :

```bash
dw server:start-dev --port=0 --data-dir=./workflow-test-data --token-file=./dev.token
```

`--port=0` choisit un port libre et affiche le point de terminaison. Utilisez
un répertoire de données neuf à chaque exécution, afin que les tests ne
voient pas les workflows des autres. Consultez
[`dw server:start-dev`](./polyglot/cli-reference.md#local-development-server)
pour ses options.

Un Server de développement teste ce qu’une exécution dans le processus ne
peut pas tester : les vérifications de protocole et de capacité, les baux de
tâche et les relances, les temporisateurs sur l’horloge du Server, les
signaux, les mises à jour, les workflows enfants, les sessions de worker, le
stockage externe des charges utiles et l’export d’historique.

En Go, le module `workflowtest` (`go.durable-workflow.com/sdk/workflowtest`
v1.19.16) démarre ce Server pour chaque test. Il télécharge et vérifie, à la
première utilisation, la CLI 2.39.0 épinglée, dont le Server est Native
Server 3.74.0, et donne à chaque test un port de boucle locale libre, son
propre répertoire de données et un jeton neuf :

```go
package orders

import (
	"testing"

	"go.durable-workflow.com/sdk/client"
	"go.durable-workflow.com/sdk/workflowtest"
)

func TestChargeOrderOnServer(t *testing.T) {
	server := workflowtest.StartDevServer(t)
	sdk, err := client.New(client.Config{Endpoint: server.Endpoint(), Token: server.Token()})
	if err != nil {
		t.Fatal(err)
	}
	_ = sdk // Start a worker and the workflow, then check the result.
}
```

`server.ExportHistory(ctx, workflowID, runID)` renvoie l’export d’historique
de l’exécution pour `worker.ReplayExport`, et `server.Restart(t)` redémarre
le Server sur place, avec la même adresse et les mêmes données. Consultez
[Tester avec un serveur de développement](./polyglot/go.md#testing) dans le
guide du SDK Go.

## Relecture avant déploiement ou retour arrière {#replay-before-deployment}

La relecture exécute le code de workflow candidat contre un historique
enregistré, sans exécuter aucune activité. Si le code prend une décision
différente de celle qui a été enregistrée, comme appeler une autre activité
ou les appeler dans un autre ordre, la relecture signale un non-déterminisme
à cette étape. Une exécution en production échouerait de la même façon à sa
prochaine tâche de workflow. Consultez
[Contraintes des workflows](./constraints/workflow-constraints.md) pour les
règles qui gardent le code déterministe, et
[Gestion des versions](./features/versioning.md) pour modifier du code que
des exécutions ouvertes rejouent encore.

### Collecter des historiques {#collect-histories}

Exportez des exécutions représentatives depuis le Server :

```bash
dw workflow:history-export "$WORKFLOW_ID" "$RUN_ID" --output-file="replay/$RUN_ID.json"
```

`GET /api/workflows/{workflowId}/runs/{runId}/history/export` renvoie le même
paquet. Choisissez des exécutions ouvertes et récemment clôturées qui
couvrent les chemins d’activité, de relance, de signal, de mise à jour, de
workflow enfant, de temporisateur et de marqueur de version que le candidat
peut rencontrer, et conservez chaque génération d’une exécution poursuivie en
continue-as-new.
Le SDK Go ne rejoue que les exécutions closes.

Utilisez des historiques complets. Le Server marque l’export d’une exécution
élaguée avec `history_complete: false` et `workflow.details_state: pruned`,
et un tel export ne peut pas être rejoué. Une exécution qui contient une
chaîne de causes d’échec d’activité ne s’exporte que dans l’enveloppe
d’historique portable ; consultez
[Exporter une exécution avec causes](./failures-and-recovery.md#cause-chain-export).
Un export conserve les références de charges utiles externes ; la relecture a
donc aussi besoin des objets référencés ; consultez
[Rétention et archivage](./retention.md#export-before-pruning).

Exécutez la relecture en CI avec le build exact que vous allez déployer, et
sans identifiants de production. Avant un retour arrière, rejouez aussi
contre l’ancien build les historiques que le build plus récent a écrits. Une
relecture réussie ne couvre que les chemins enregistrés et le préfixe
enregistré d’une exécution ouverte, pas les branches qu’aucune exécution n’a
encore empruntées.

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

`worker.ReplayDirectory` rejoue chaque export d’un répertoire,
`worker.ReplayExport` en rejoue un, et `worker.ReplayContinuation` rejoue une
exécution poursuivie en continue-as-new. Une divergence est signalée sous la
forme d’un `*worker.ShapeMismatch` avec les commandes enregistrées et écrites,
la séquence d’historique et la ligne de source. Consultez
[Relecture](https://go.durable-workflow.com/sdk/worker/#ReplayDirectory) dans la
documentation Go.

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

`Replayer::replay()` accepte les événements d’historique de l’export, l’entrée
d’origine et la file. `Replayer::replayPortableHistory()` accepte une exécution close
exportée par `Client::exportPortableWorkflowHistory()`, et la vérifie en plus. Construisez le `Replayer` avec le codec
de charges utiles de l’application. Une divergence lève
`NonDeterministicWorkflow`, dont `workflowSource()` nomme la méthode écrite,
le fichier et la ligne. Consultez le
[guide de test PHP](https://php.durable-workflow.com/build/testing/).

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

`Replayer.replay()` vérifie un export d’historique portable et le rejoue, ou
accepte des événements d’historique bruts avec l’entrée de démarrage
d’origine. Une divergence lève `NonDeterministicReplayError`.
`verify_replay()` renvoie plutôt un rapport, avec la fonction écrite, le
fichier et la ligne d’une divergence. Consultez
[Tests de relecture sur l’historique de production](./polyglot/python.md#replay-testing-against-production-history)
dans le guide du SDK Python.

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

`WorkflowEnvironment::replay` exécute le workflow enregistré contre l’export
sans appeler d’activités. Une divergence renvoie
`Error::NonDeterministicReplay` avec la séquence de l’étape et les commandes
attendues et réelles. L’export d’une exécution ouverte peut rapporter un
préfixe en attente au lieu d’une fin ; vérifiez le résultat que vous
attendez. Consultez
[Rejouer une exécution exportée](./polyglot/rust.md#rust-replay-export) dans
le guide du SDK Rust.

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

`replay()` exécute une définition de workflow contre une exécution exportée, sans
Server ni worker, et renvoie les étapes que le code enverrait ensuite. Un
`outcome` égal à `nondeterminism` nomme la séquence et l’événement enregistré
auxquels le code ne correspond plus. `replay()` accepte aussi les événements que
renvoie `WorkflowHandle.history()`. Consultez
[Tests de relecture](./polyglot/typescript.md#replay) dans le guide du SDK
TypeScript.

</TabItem>
</Tabs>

## Garder les tests de délai rapides {#keeping-delay-tests-fast}

Les délais des temporisateurs et des relances sur le Server utilisent des
secondes entières ; un délai fractionnaire ne rend donc pas un test plus
rapide : un SDK qui accepte 100 ms l’arrondit à une seconde.

- Les exécuteurs dans le processus n’attendent pas. L’horloge virtuelle de
  Go termine immédiatement les temporisateurs, le `WorkflowEnvironment` de
  Python déclenche immédiatement les temporisateurs, et le
  `WorkflowEnvironment` de Rust saute les délais des temporisateurs et des
  relances.
- Un Server de développement attend en temps réel. Faites du délai une
  entrée ou un réglage du workflow, gardez-le court dans les tests
  d’intégration, et conservez un test séparé du calendrier réel.
- Gardez des budgets de relance finis. Un délai entre relances de zéro
  seconde dans un test met à l’épreuve les résultats des relances sans
  attendre.
- Modifier l’horloge d’un processus de test ne modifie pas l’horloge du
  Server.

## Voir aussi {#see-also}

- [Échecs et reprise](./failures-and-recovery.md)
- [Gestion des versions](./features/versioning.md)
- [Déployer workers et Servers sans interruption](./polyglot/worker-build-id-rollout.md)
