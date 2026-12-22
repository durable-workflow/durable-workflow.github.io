---
sidebar_position: 2
title: Démarrage rapide
description: Démarrez un Durable Workflow Server local et terminez un premier workflow en Go, PHP, Python, Rust ou TypeScript.
tags:
  - quickstart
  - getting-started
  - Go
  - PHP
  - Python
  - Rust
  - TypeScript
keywords:
  - démarrage rapide Durable Workflow
  - démarrage rapide SDK Go
  - SDK PHP autonome
  - SDK Python
  - SDK Rust
  - SDK TypeScript
  - Server autonome Docker
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';
import PythonPackageReleaseLink from '@site/src/components/PythonPackageReleaseLink';

# Démarrage rapide {#quickstart}

## Avant de commencer {#before-you-begin}

**Objectif :** exécuter un workflow en mode service et lire son résultat
durable après son achèvement, en Go, PHP, Python, Rust ou TypeScript.

**Durée estimée :** environ 15 minutes une fois le runtime disponible.

**Résultat final :** le SDK choisi démarre un worker et un workflow, puis
affiche un identifiant de workflow, `status=completed` et
`Hello, <language>!`.

**Prérequis :**

- `curl` et un terminal
- Docker pour le parcours local auto-hébergé
- les outils d’un langage : Go 1.26 ou 1.27, PHP 8.1+ avec Composer,
  Python 3.10+, Rust 1.86+ ou Node.js 22.18+

Laravel n’est pas nécessaire en mode service.

:::tip Vous venez du mode embarqué Laravel ou de Workflow v1 ?

Ce démarrage rapide utilise le mode service : vos workers se connectent à un
Durable Workflow Server. La bibliothèque Laravel embarquée
(`durable-workflow/workflow`) est figée : elle reçoit les correctifs de
sécurité, mais plus aucune nouvelle fonctionnalité. Pour migrer une
application Laravel existante, suivez
[Passer une application Laravel en mode service](/docs/laravel-adoption/).
Les exécutions déjà en cours se terminent là où elles ont commencé.

:::

## 1. Préparer le mode service local {#1-prepare-for-local-service-mode}

Utilisez le Server auto-hébergé. À partir de Server 3.52.1, définissez `DW_WATERLINE_ENABLED=true` pour activer son interface opérateur Waterline intégrée.

Les sources exécutables ci-dessous utilisent un Server local auto-hébergé. Vous pouvez ainsi suivre l’exercice sans compte ni checkout du code source.

## 2. Démarrer le Server local {#2-start-the-local-server}

Développez et exécutez la configuration épinglée. Elle démarre un Server natif
sans code source local, avec SQLite et un jeton de développement.

<details>
<summary>Démarrer l’image Server épinglée</summary>

<!-- docs-example id="quickstart.server.setup" -->
```bash
export DW_SERVER_IMAGE=%%artifact.serverDockerHubImage%%
export DW_AUTH_TOKEN=dev-token

docker volume create durable-workflow-quickstart

docker rm -f durable-workflow-server >/dev/null 2>&1 || true
docker run -d --name durable-workflow-server \
  -p 127.0.0.1:8080:8080 \
  -v durable-workflow-quickstart:/app/database \
  -e DW_AUTH_TOKEN="$DW_AUTH_TOKEN" \
  "$DW_SERVER_IMAGE"

until curl -sf http://localhost:8080/api/ready >/dev/null; do sleep 1; done
curl -H "Authorization: Bearer $DW_AUTH_TOKEN" \
  http://localhost:8080/api/cluster/info
```
</details>

L’API écoute uniquement sur l’adresse de boucle locale de cette machine.
`dev-token` est réservé à cet exercice local. Pour un accès distant, utilisez le
[déploiement Compose](/docs/polyglot/server/#published-image--compose) avec vos
propres identifiants, TLS et contrôles d’accès réseau.

Le Server natif est un processus unique. Au premier démarrage, il crée son
schéma SQLite et l’espace de noms `default` dans le volume monté, puis déclenche
lui-même les temporisateurs durables et les planifications et exécute ses
passes de maintenance, même lorsque les workers SDK sont arrêtés. Il n’y a ni
commande d’amorçage, ni worker de file, ni planificateur à exécuter. Le Server
refuse de démarrer sans `DW_AUTH_TOKEN`.

**Résultat attendu :** la requête de disponibilité réussit et les informations
du cluster indiquent `"implementation":"rust"` avec la version
`%%artifact.serverVersion%%`. Laissez-le tourner pendant que vous terminez le
parcours d’un langage.

## 3. Choisir un langage {#choose-one-language}

Chaque onglet exécute le même workflow de salutation sur le Server que vous
venez de démarrer. Seul l’onglet choisi s’affiche, pour que vous puissiez
suivre un parcours sans faire défiler les autres programmes.

<Tabs groupId="quickstart-language" className="quickstart-language-tabs">
<TabItem value="go" label="Go" default>

Prérequis : Go 1.26 ou 1.27. Cet exemple exécute un worker et un client dans
un seul processus Go.

1. **Installer le SDK.**

<!-- docs-example id="quickstart.go.install" -->
```bash
mkdir durable-workflow-go-quickstart
cd durable-workflow-go-quickstart
go mod init durable-workflow-go-quickstart
go get %%artifact.goModulePin%%
```

2. **Créer et exécuter le worker et le client.** Développez le programme
   complet. Sa dernière commande le compile et l’exécute.

<details>
<summary>Programme Go complet et exécutable</summary>

<!-- docs-example id="quickstart.go.greeter" -->
```bash
cat > main.go <<'GO'
package main

import (
	"context"
	"crypto/rand"
	"encoding/json"
	"fmt"
	"log"
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/client"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type greetInput struct {
	Name string `json:"name"`
}

type greeting struct {
	Greeting string `json:"greeting"`
	Language string `json:"language"`
}

var (
	greeter = dw.Workflow[greetInput, greeting]("quickstart.greeter")
	greet   = dw.Activity[greetInput, greeting]("quickstart.greet")
)

func main() {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	const endpoint, token, taskQueue = "http://localhost:8080", "dev-token", "quickstart-go"

	var registry worker.Registry
	if err := worker.RegisterActivity(&registry, greet,
		func(_ context.Context, input greetInput) (greeting, error) {
			return greeting{Greeting: "Hello, " + input.Name + "!", Language: "go"}, nil
		}); err != nil {
		log.Fatal(err)
	}
	if err := worker.RegisterWorkflow(&registry, greeter,
		func(ctx workflow.Context, input greetInput) (greeting, error) {
			return workflow.CallActivity(ctx, greet, input)
		}); err != nil {
		log.Fatal(err)
	}

	w := worker.New(&registry, worker.Config{
		Endpoint: endpoint, Token: token, TaskQueue: taskQueue,
		WorkerID: "quickstart-go-worker",
	})
	go func() {
		if err := w.Run(ctx); err != nil && ctx.Err() == nil {
			log.Print(err)
		}
	}()
	defer w.Stop(context.Background())

	sdk, err := client.New(client.Config{Endpoint: endpoint, Token: token})
	if err != nil {
		log.Fatal(err)
	}
	handle, err := client.Start(ctx, sdk, greeter, client.StartOptions{
		WorkflowID: "quickstart-go-greeter-" + rand.Text()[:8],
		TaskQueue:  taskQueue,
	}, greetInput{Name: "Go"})
	if err != nil {
		log.Fatal(err)
	}

	result, err := handle.Result(ctx)
	if err != nil {
		log.Fatal(err)
	}
	execution, err := handle.Describe(ctx)
	if err != nil {
		log.Fatal(err)
	}

	encoded, err := json.Marshal(result)
	if err != nil {
		log.Fatal(err)
	}
	fmt.Printf("workflow_id=%s\n", execution.WorkflowID)
	fmt.Printf("status=%s\n", execution.Status)
	fmt.Printf("result=%s\n", encoded)
}
GO

go run .
```

</details>

**Résultat attendu :** `status=completed` et un résultat JSON contenant
`"greeting":"Hello, Go!"`. Le programme attend le résultat du workflow, puis
lit l’état durable de l’exécution depuis Server avant d’arrêter son worker.

Poursuivez avec le [guide du SDK Go](/docs/polyglot/go/).

</TabItem>
<TabItem value="php" label="PHP">

Prérequis : PHP 8.1 ou une version ultérieure et Composer.
Il s’agit du package `durable-workflow/sdk`, indépendant des frameworks.

1. **Installer le SDK.**

<!-- docs-example id="quickstart.php.install" -->
```bash
mkdir durable-workflow-php-quickstart
cd durable-workflow-php-quickstart
composer require %%artifact.phpSdkComposerPackage%%
```

2. **Ajouter le worker et le client.** Développez les sources complètes et
   copiez les deux fichiers dans le nouveau projet.

<details>
<summary>Sources PHP complètes et exécutables</summary>

Le worker enregistre un type de workflow et un type d’activité sur sa propre
file de tâches.

<!-- docs-example id="quickstart.php.worker" -->
```bash
cat > worker.php <<'PHP'
<?php

declare(strict_types=1);

require __DIR__.'/vendor/autoload.php';

use DurableWorkflow\Client;
use DurableWorkflow\Worker;
use DurableWorkflow\Worker\ActivityContext;
use DurableWorkflow\Worker\WorkflowContext;

$client = new Client('http://localhost:8080', token: 'dev-token');
$worker = new Worker($client, 'quickstart-php');

$worker->registerActivity(
    'quickstart.greet',
    static fn (ActivityContext $context, string $name): string => "Hello, {$name}!",
);

$worker->registerWorkflow(
    'quickstart.greeter',
    static function (WorkflowContext $context, string $name): array {
        $greeting = $context->activity('quickstart.greet', [$name]);

        return ['greeting' => $greeting, 'language' => 'php'];
    },
);

$worker->run();
PHP
```

#### Client et lecture du résultat {#client-and-result-reader}

Ce client démarre un workflow portant un nom unique, attend l’exécution
sélectionnée, puis décrit l’état terminal durable conservé par Server.

<!-- docs-example id="quickstart.php.client" -->
```bash
cat > start.php <<'PHP'
<?php

declare(strict_types=1);

require __DIR__.'/vendor/autoload.php';

use DurableWorkflow\Client;

$client = new Client('http://localhost:8080', token: 'dev-token');
$workflowId = 'quickstart-php-greeter-'.bin2hex(random_bytes(4));
$handle = $client->startWorkflow(
    workflowType: 'quickstart.greeter',
    workflowId: $workflowId,
    taskQueue: 'quickstart-php',
    input: ['PHP'],
);

$result = $handle->result(timeoutSeconds: 30);
$execution = $handle->describeSelectedRun();

echo "workflow_id={$execution->workflowId}\n";
echo "status={$execution->status}\n";
echo 'result='.json_encode($result, JSON_THROW_ON_ERROR)."\n";
PHP
```
</details>

3. **Exécuter le worker et le client.**

<!-- docs-example id="quickstart.php.run" -->
```bash
php worker.php > quickstart-worker.log 2>&1 &
export QUICKSTART_WORKER_PID=$!
trap 'kill "$QUICKSTART_WORKER_PID" 2>/dev/null || true' EXIT

php start.php

kill "$QUICKSTART_WORKER_PID" 2>/dev/null || true
trap - EXIT
```

**Résultat attendu :** `status=completed` et un résultat contenant
`"greeting":"Hello, PHP!"`. Vous avez exécuté un worker PHP autonome et
consulté son résultat durable sans Laravel.

Poursuivez avec le [guide du SDK PHP](/docs/polyglot/php/).

</TabItem>
<TabItem value="python" label="Python">

Prérequis : Python 3.10 ou une version ultérieure.
Le programme exécute le worker et le client dans un seul processus.
Ils communiquent toujours avec Server par les API publiques des workers
et du plan de contrôle.

1. **Installer le SDK.**

   Utilisez la <PythonPackageReleaseLink authority="qualified">version stable
   du SDK Python</PythonPackageReleaseLink> indiquée dans le manifeste
   ci-dessus. La dépendance exacte générée garde ce parcours exécutable sur
   la version stable documentée.

<!-- docs-example id="quickstart.python.install" -->
```bash
mkdir durable-workflow-python-quickstart
cd durable-workflow-python-quickstart

python3 -m venv .venv
. .venv/bin/activate
pip install %%artifact.pythonPackagePin%%
```

2. **Créer et exécuter le worker et le client.** Développez le programme
   complet. Sa dernière commande l’exécute.

<details>
<summary>Programme Python complet et exécutable</summary>

<!-- docs-example id="quickstart.python.greeter" -->
```bash
cat > greeter.py <<'PY'
import asyncio
import time

from durable_workflow import Client, Worker, activity, workflow


@activity.defn(name="quickstart.greet")
async def greet(name: str) -> dict:
    return {"greeting": f"Hello, {name}!", "language": "python"}


@workflow.defn(name="quickstart.greeter")
class GreeterWorkflow:
    def run(self, ctx, name):
        return (yield ctx.schedule_activity("quickstart.greet", [name]))


async def main():
    workflow_id = f"quickstart-python-greeter-{int(time.time())}"

    async with Client(
        "http://localhost:8080",
        token="dev-token",
        namespace="default",
    ) as client:
        handle = await client.start_workflow(
            workflow_type="quickstart.greeter",
            task_queue="quickstart-python",
            workflow_id=workflow_id,
            input=["Python"],
        )

        worker = Worker(
            client,
            task_queue="quickstart-python",
            workflows=[GreeterWorkflow],
            activities=[greet],
        )
        await worker.run_until(workflow_id=workflow_id, timeout=30.0)

        result = await handle.result(timeout=10.0)
        execution = await handle.describe_run()

    print(f"workflow_id={execution.workflow_id}")
    print(f"status={execution.status}")
    print(f"result={result}")


asyncio.run(main())
PY

python greeter.py
```
</details>

**Résultat attendu :** `status=completed` et un résultat contenant
`Hello, Python!`. Les deux derniers appels au SDK lisent le résultat et
l’état terminal durable de l’exécution sélectionnée depuis Server.

Poursuivez avec le [guide du SDK Python](/docs/polyglot/python/).

</TabItem>
<TabItem value="rust" label="Rust">

Prérequis : Rust 1.86 ou une version ultérieure.
Cet exemple exécute un worker natif et un client dans un seul processus Tokio.

1. **Installer le SDK.**

<!-- docs-example id="quickstart.rust.install" -->
```bash
cargo new durable-workflow-rust-quickstart
cd durable-workflow-rust-quickstart
%%artifact.rustCargoAddCommand%%
cargo add tokio --features macros,rt-multi-thread,time
```

2. **Créer et exécuter le worker et le client.** Développez le programme
   complet. Sa dernière commande le compile et l’exécute.

<details>
<summary>Programme Rust complet et exécutable</summary>

<!-- docs-example id="quickstart.rust.greeter" -->
```bash
cat > src/main.rs <<'RS'
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use durable_workflow::{json, Client, Result, Worker, WorkflowResultOptions};

#[tokio::main]
async fn main() -> Result<()> {
    let client = Client::builder("http://localhost:8080")
        .token(Some("dev-token".to_string()))
        .namespace("default")
        .build()?;
    let task_queue = "quickstart-rust";
    let mut worker = Worker::new(client.clone(), task_queue);

    worker.register_activity("quickstart.greet", |_context, arguments| async move {
        let name = arguments
            .get(0)
            .and_then(|value| value.as_str())
            .unwrap_or("Rust");
        Ok(json!({"greeting": format!("Hello, {name}!"), "language": "rust"}))
    });

    worker.register_workflow("quickstart.greeter", |context, input| async move {
        let name = input.get(0).and_then(|value| value.as_str()).unwrap_or("Rust");
        context.activity("quickstart.greet", json!([name])).await
    });

    worker.register().await?;
    let workflow_id = format!("quickstart-rust-greeter-{}", unique_suffix());
    let handle = client
        .start_workflow(
            "quickstart.greeter",
            task_queue,
            &workflow_id,
            json!(["Rust"]),
        )
        .await?;

    let watcher = handle.clone();
    worker
        .run_until(async move {
            loop {
                if watcher.describe().await.is_ok_and(|run| run.is_terminal()) {
                    break;
                }
                tokio::time::sleep(Duration::from_millis(500)).await;
            }
        })
        .await?;

    let result = handle.result(WorkflowResultOptions::default()).await?;
    let execution = handle.describe_selected_run().await?;

    println!("workflow_id={workflow_id}");
    println!("status={}", execution.status.as_deref().unwrap_or("unknown"));
    println!("result={result}");
    Ok(())
}

fn unique_suffix() -> u128 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis()
}
RS

cargo run
```
</details>

**Résultat attendu :** `status=completed` et un résultat JSON contenant
`"greeting":"Hello, Rust!"`. L’exemple attend que son worker termine
l’exécution, puis lit son état durable et son résultat décodé.

Poursuivez avec le [guide du SDK Rust](/docs/polyglot/rust/).

</TabItem>
<TabItem value="typescript" label="TypeScript">

Prérequis : Node.js 22.18 ou une version ultérieure.
Cet exemple exécute un worker et un client dans un seul processus Node.js.
Node.js exécute directement le fichier TypeScript en supprimant ses types :
il n’y a pas d’étape de compilation.

1. **Installer le SDK.**

<!-- docs-example id="quickstart.typescript.install" -->
```bash
mkdir durable-workflow-typescript-quickstart
cd durable-workflow-typescript-quickstart
npm init -y
npm pkg set type=module
%%artifact.typescriptNpmInstallCommand%%
```

2. **Créer et exécuter le worker et le client.** Développez le programme
   complet. Sa dernière commande l’exécute.

<details>
<summary>Programme TypeScript complet et exécutable</summary>

<!-- docs-example id="quickstart.typescript.greeter" -->
```bash
cat > main.ts <<'TS'
import { Client } from '@durable-workflow/sdk/client';
import { implementActivity, Worker } from '@durable-workflow/sdk/worker';
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

type Greeting = { greeting: string; language: string };

const greet = defineActivity<[name: string], Greeting>('quickstart.greet');
const greeter = defineWorkflow('quickstart.greeter', async (ctx, name: string) => ctx.activity(greet, name));

const endpoint = 'http://localhost:8080';
const token = 'dev-token';
const taskQueue = 'quickstart-typescript';

const worker = new Worker({
  endpoint,
  token,
  taskQueue,
  workflows: [greeter],
  activities: [
    implementActivity(greet, (_ctx, name) => ({ greeting: `Hello, ${name}!`, language: 'typescript' })),
  ],
});
const stopWorker = new AbortController();
const running = worker.run({ signal: stopWorker.signal });

try {
  const client = new Client({ endpoint, token });
  const handle = await client.start(greeter, {
    workflowId: `quickstart-typescript-greeter-${crypto.randomUUID().slice(0, 8)}`,
    taskQueue,
    args: ['TypeScript'],
  });

  const result = await handle.result({ signal: AbortSignal.timeout(30_000) });
  const execution = await handle.describe();

  console.log(`workflow_id=${execution.workflowId}`);
  console.log(`status=${execution.status}`);
  console.log(`result=${JSON.stringify(result)}`);
} finally {
  stopWorker.abort();
  await running;
}
TS

node main.ts
```

</details>

**Résultat attendu :** `status=completed` et un résultat JSON contenant
`"greeting":"Hello, TypeScript!"`. Le programme attend le résultat du
workflow, lit l’état durable de l’exécution auprès du Server, puis arrête son
worker.

Poursuivez avec le [guide du SDK TypeScript](/docs/polyglot/typescript/).

</TabItem>
</Tabs>

## 4. Nettoyer le Server local {#4-clean-up-the-local-server}

Supprimez le Server local :

```bash
docker rm -f durable-workflow-server
docker volume rm durable-workflow-quickstart
```

## Étapes suivantes {#next-steps}

- Définissez une [politique de relance](/docs/polyglot/activity-options/#default-attempts)
  pour chaque activité qui peut être répétée sans danger. Sans elle, une activité
  n’a droit qu’à une tentative.
- Consultez l’[index des capacités](/docs/capabilities/) pour vérifier les
  fonctions prises en charge par le runtime et le SDK choisis.
- Poursuivez avec le guide du SDK
  [Go](/docs/polyglot/go/),
  [PHP](/docs/polyglot/php/),
  [Python](/docs/polyglot/python/),
  [Rust](/docs/polyglot/rust/) ou
  [TypeScript](/docs/polyglot/typescript/) en mode service.
- Vous migrez une application Laravel existante ? Suivez
  [Passer une application Laravel en mode service](/docs/laravel-adoption/).
- Comparez le cycle de vie, les messages, les planifications, la visibilité
  et l’exécution des workers dans les
  [capacités des clients et workers](/docs/polyglot/cli-python-parity/).
- Exploitez le runtime correspondant via le
  [Server auto-hébergé](/docs/polyglot/server/), puis ajoutez la
  [CLI](/docs/polyglot/cli/) si l’automatisation en ligne de commande est utile.
- Préparez un déploiement sûr des workers en mode service avec la
  [compatibilité et le routage des workers](/docs/polyglot/worker-compatibility-routing/)
  et le [déploiement par build ID](/docs/polyglot/worker-build-id-rollout/).

La qualification d’une release est séparée de ce guide de premier succès.
La [suite de conformité de la plateforme](/docs/platform-conformance/)
contient la matrice exacte des artefacts, les contrôles des sources publiques,
les transcriptions complètes, les critères de durée, le nettoyage et le
contrat de démarrage rapide lisible par machine utilisés pour la certification.
