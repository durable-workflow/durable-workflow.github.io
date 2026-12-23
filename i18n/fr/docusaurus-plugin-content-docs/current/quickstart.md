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

# Démarrage rapide {#quickstart}

Exécutez votre premier workflow en Go, PHP, Python, Rust ou TypeScript. Il
vous faut quelques minutes, plus le temps des téléchargements. À la fin, un
workflow a appelé une activité, vous avez son résultat et vous voyez
l’exécution dans votre navigateur.

## Avant de commencer {#before-you-begin}

Il vous faut :

- Docker et `curl`
- un langage : Go 1.26 ou 1.27, PHP 8.1+ avec Composer, Python 3.10+,
  Rust 1.89+ ou Node.js 22.18+

:::tip Vous utilisez Laravel ?

Vous pouvez suivre cette page sans Laravel. Pour utiliser des workflows dans une
application Laravel, continuez avec le [guide Laravel](https://php.durable-workflow.com/frameworks/laravel/).
Si votre application utilise déjà l’ancien package `durable-workflow/workflow`,
[faites-la passer au Server](/docs/laravel-adoption/).

:::

## 1. Démarrer le Server {#start-the-local-server}

Le Server conserve l’état de vos workflows. C’est un seul conteneur, avec une
base SQLite dans un volume Docker.

<!-- docs-example id="quickstart.server.setup" -->
```bash
docker rm -f durable-workflow-server >/dev/null 2>&1 || true
docker run -d --name durable-workflow-server \
  -p 127.0.0.1:8080:8080 \
  -v durable-workflow-quickstart:/app/database \
  -e DW_AUTH_TOKEN=dev-token \
  -e DW_WATERLINE_ENABLED=true \
  -e DW_WATERLINE_COOKIE_SECURE=false \
  %%artifact.serverDockerHubImage%% &&
until curl -sf http://localhost:8080/api/ready >/dev/null; do sleep 1; done &&
echo "The Server is ready."
```

Si `The Server is ready.` ne s’affiche pas :

- **Docker indique qu’il ne peut pas se connecter au daemon ou à l’API :** démarrez d’abord Docker.
- **`address already in use` ou `port is already allocated` :** un autre programme utilise le
  port 8080, peut-être un Server que vous avez lancé auparavant. `docker ps` l’affiche. Arrêtez-le,
  puis exécutez de nouveau le bloc.
- **Rien ne se passe pendant une minute :** `docker logs durable-workflow-server` en donne la raison.

`dev-token` est le mot de passe qu’utilisent vos programmes. Les deux réglages
`WATERLINE` activent la page web de l’étape 3 et vous permettent de vous y
connecter sans HTTPS. Le Server n’écoute que sur cette machine. Pour l’ouvrir à
d’autres, lisez la page [Server](/docs/polyglot/server/).

## 2. Exécuter un workflow {#choose-one-language}

Choisissez votre langage. Chaque onglet contient le même petit programme : un
workflow qui appelle une activité, un worker qui exécute les deux, et un client
qui démarre le workflow et attend son résultat.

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
			return workflow.CallActivityWithOptions(ctx, greet, input, workflow.ActivityOptions{
				StartToCloseTimeout: 10 * time.Second,
				RetryPolicy:         &workflow.ActivityRetryPolicy{MaxAttempts: 3},
			})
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
`"greeting":"Hello, Go!"`. Le programme attend le résultat du workflow, puis lit
l’état durable de l’exécution sur le Server avant d’arrêter son worker.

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
        $greeting = $context->activity('quickstart.greet', [$name], [
            'start_to_close_timeout' => 10,
            'retry_policy' => ['max_attempts' => 3],
        ]);

        return ['greeting' => $greeting, 'language' => 'php'];
    },
);

$worker->run();
PHP
```

#### Client et lecture du résultat {#client-and-result-reader}

Ce client démarre un workflow portant un nom unique, attend l’exécution
sélectionnée, puis lit l’état final durable conservé par le Server.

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

Prérequis : Python 3.10 ou une version ultérieure. Avec une version plus ancienne,
pip affiche `No matching distribution found`. Le programme exécute le worker et le
client dans un seul processus. Ils communiquent toujours avec le Server par les API
publiques des workers et du plan de contrôle. Sous Debian et Ubuntu, installez
d’abord `python3-venv` : `sudo apt install python3-venv`.

1. **Installer le SDK.**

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

from durable_workflow import ActivityRetryPolicy, Client, Worker, activity, workflow


@activity.defn(name="quickstart.greet")
async def greet(name: str) -> dict:
    return {"greeting": f"Hello, {name}!", "language": "python"}


@workflow.defn(name="quickstart.greeter")
class GreeterWorkflow:
    def run(self, ctx, name):
        greeting = yield ctx.schedule_activity(
            "quickstart.greet",
            [name],
            start_to_close_timeout=10,
            retry_policy=ActivityRetryPolicy(max_attempts=3),
        )
        return greeting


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
`Hello, Python!`. Les deux derniers appels au SDK lisent sur le Server le
résultat et l’état final durable de l’exécution sélectionnée.

Poursuivez avec le [guide du SDK Python](/docs/polyglot/python/).

</TabItem>
<TabItem value="rust" label="Rust">

Prérequis : Rust 1.89 ou une version ultérieure.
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

use durable_workflow::{
    ActivityOptions, ActivityRetryPolicy, Client, Result, Worker, WorkflowResultOptions, json,
};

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
        let name = input
            .get(0)
            .and_then(|value| value.as_str())
            .unwrap_or("Rust");
        let options = ActivityOptions::new()
            .start_to_close_timeout(Duration::from_secs(10))
            .retry_policy(ActivityRetryPolicy::new(3));
        context
            .activity_with_options("quickstart.greet", options, json!([name]))
            .await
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
    println!(
        "status={}",
        execution.status.as_deref().unwrap_or("unknown")
    );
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

Prérequis : Node.js 22.18 ou une version ultérieure. Une version plus ancienne
s’arrête avec `Unknown file extension ".ts"`. Cet exemple exécute un worker et un
client dans un seul processus Node.js. Node.js exécute directement le fichier
TypeScript en supprimant ses types : il n’y a pas d’étape de compilation.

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
import { defineActivity, defineWorkflow, withActivityOptions } from '@durable-workflow/sdk/workflow';

type Greeting = { greeting: string; language: string };

const greet = defineActivity<[name: string], Greeting>('quickstart.greet');
const greetOptions = { startToCloseTimeout: 10, retryPolicy: { maxAttempts: 3 } };
const greeter = defineWorkflow('quickstart.greeter', async (ctx, name: string) =>
  ctx.activity(withActivityOptions(greet, greetOptions), name));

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

  const result = await handle.result({ timeoutMs: 30_000 });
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

Dans chaque onglet, l’activité dispose de 10 secondes par tentative et de trois
tentatives au plus. Définissez les deux pour vos propres activités. Sans
politique de relance, une activité n’est tentée qu’une fois, et un seul échec ou
la perte d’un worker met fin au workflow. Lisez
[Options d’activité](/docs/defining-workflows/activities/#options) avant de relancer quelque
chose qui ne doit pas se produire deux fois.

## 3. Voir l’exécution dans votre navigateur {#waterline}

Ouvrez [http://localhost:8080/waterline/](http://localhost:8080/waterline/) et
connectez-vous avec `dev-token`. Waterline affiche votre exécution comme
terminée. Ouvrez-la pour voir son entrée, son résultat et toutes les étapes
intermédiaires.

## 4. Nettoyer {#clean-up}

Vous continuez avec [votre deuxième workflow](/docs/second-workflow/) ? Gardez
alors le Server, car vous en aurez besoin. Sinon, ces commandes le suppriment,
avec tout ce qu’il a stocké :

```bash
docker rm -f durable-workflow-server
docker volume rm durable-workflow-quickstart
```

## Étapes suivantes {#next-steps}

- Continuez avec [votre deuxième workflow](/docs/second-workflow/) : relances,
  approbation venue de l’extérieur, redémarrage d’un worker et modification du
  code.
- Lisez le guide de votre langage : [Go](/docs/polyglot/go/),
  [PHP](/docs/polyglot/php/), [Python](/docs/polyglot/python/),
  [Rust](/docs/polyglot/rust/) ou [TypeScript](/docs/polyglot/typescript/).
- Démarrez et inspectez des workflows, et envoyez-leur des signaux, depuis un
  terminal avec la [CLI](/docs/polyglot/cli/). Quand une exécution n’avance pas,
  `dw debug workflow <workflow-id>` en donne la raison.
- Pour un script shell ou un job de CI,
  [`dw scaffold`](/docs/polyglot/worker-without-sdk/) écrit un worker en Bash
  ou en Python qui n’a pas besoin de SDK.
- Exécutez le [Server](/docs/polyglot/server/) pour plusieurs machines, avec
  PostgreSQL ou MySQL.
- Avant de modifier un workflow dont des exécutions sont inachevées, lisez [Modifier un
  workflow pendant que des exécutions sont ouvertes](/docs/features/versioning/).
