---
sidebar_position: 2
title: Schnellstart
description: Starten Sie einen lokalen Durable Workflow Server und schließen Sie einen ersten Workflow mit Go, PHP, Python, Rust oder TypeScript ab.
tags:
  - quickstart
  - getting-started
  - Go
  - PHP
  - Python
  - Rust
  - TypeScript
keywords:
  - Durable Workflow Schnellstart
  - Go-SDK Schnellstart
  - eigenständiges PHP-SDK
  - Python-SDK Schnellstart
  - Rust-SDK Schnellstart
  - TypeScript-SDK Schnellstart
  - Server Docker Schnellstart
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Schnellstart {#quickstart}

Führen Sie Ihren ersten Workflow in Go, PHP, Python, Rust oder TypeScript aus.
Das dauert ein paar Minuten, dazu kommt die Zeit für die Downloads. Am Ende hat
ein Workflow eine Aktivität aufgerufen, Sie haben sein Ergebnis und sehen den
Lauf im Browser.

## Bevor Sie beginnen {#before-you-begin}

Sie brauchen:

- Docker und `curl`
- eine Sprache: Go 1.26 oder 1.27, PHP 8.1+ mit Composer, Python 3.10+,
  Rust 1.89+ oder Node.js 22.18+

:::tip Verwenden Sie Laravel?

Diese Seite können Sie ohne Laravel durcharbeiten. Wenn Sie Workflows in einer
Laravel-Anwendung einsetzen möchten, machen Sie mit der
[Laravel-Anleitung](https://php.durable-workflow.com/frameworks/laravel/) weiter.
Verwendet Ihre Anwendung bereits das ältere Paket `durable-workflow/workflow`,
[stellen Sie sie auf den Server um](/docs/laravel-adoption/).

:::

## 1. Den Server starten {#start-the-local-server}

Der Server speichert den Zustand Ihrer Workflows. Er ist ein einzelner Container
mit einer SQLite-Datenbank in einem Docker-Volume.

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

Wenn `The Server is ready.` nicht erscheint:

- **Docker meldet, dass es den Daemon oder die API nicht erreicht:** Starten Sie zuerst Docker.
- **`address already in use` oder `port is already allocated`:** Ein anderes Programm benutzt
  Port 8080, vielleicht ein Server, den Sie früher gestartet haben. `docker ps` zeigt ihn.
  Beenden Sie es und führen Sie den Block noch einmal aus.
- **Eine Minute lang passiert nichts:** `docker logs durable-workflow-server` zeigt den Grund.

`dev-token` ist das Passwort, das Ihre Programme verwenden. Die beiden
`WATERLINE`-Einstellungen schalten die Weboberfläche aus Schritt 3 ein und
erlauben die Anmeldung ohne HTTPS. Der Server ist nur von diesem Rechner aus
erreichbar. Wie Sie ihn für andere betreiben, steht unter
[Server](/docs/polyglot/server/).

## 2. Einen Workflow ausführen {#choose-one-language}

Wählen Sie Ihre Sprache. Jeder Tab enthält dasselbe kleine Programm: einen
Workflow, der eine Aktivität aufruft, einen Worker, der beide ausführt, und einen
Client, der den Workflow startet und auf das Ergebnis wartet.

<Tabs groupId="quickstart-language" className="quickstart-language-tabs">
<TabItem value="go" label="Go" default>

Voraussetzungen: Go 1.26 oder 1.27. Dieses Beispiel führt einen Worker und einen
Client in einem Go-Prozess aus.

1. **Das SDK installieren.**

<!-- docs-example id="quickstart.go.install" -->
```bash
mkdir durable-workflow-go-quickstart
cd durable-workflow-go-quickstart
go mod init durable-workflow-go-quickstart
go get %%artifact.goModulePin%%
```

2. **Worker und Client erstellen und ausführen.** Klappen Sie das vollständige Programm auf. Der abschließende Befehl kompiliert und startet es.

<details>
<summary>Vollständiger ausführbarer Go-Quellcode</summary>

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

**Erwartetes Ergebnis:** `status=completed` und ein JSON-Ergebnis mit
`"greeting":"Hello, Go!"`. Das Programm wartet auf das Workflow-Ergebnis und
liest dann den dauerhaften Status des Laufs vom Server, bevor es seinen Worker
beendet.

Fahren Sie mit dem [Go-SDK-Leitfaden](/docs/polyglot/go/) fort.

</TabItem>
<TabItem value="php" label="PHP">

Voraussetzungen: PHP 8.1 oder neuer und Composer. Dies ist das frameworkunabhängige Paket `durable-workflow/sdk`.

1. **Das SDK installieren.**

<!-- docs-example id="quickstart.php.install" -->
```bash
mkdir durable-workflow-php-quickstart
cd durable-workflow-php-quickstart
composer require %%artifact.phpSdkComposerPackage%%
```

2. **Worker und Client hinzufügen.** Klappen Sie den vollständigen Quellcode auf und kopieren Sie beide Dateien in das neue Projekt.

<details>
<summary>Vollständiger ausführbarer PHP-Quellcode</summary>

Der Worker registriert einen Workflow-Typ und einen Aktivitätstyp in seiner eigenen Task-Queue.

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

#### Client und Ergebnisabfrage {#client-and-result-reader}

Der Client startet einen eindeutig benannten Workflow, wartet auf den ausgewählten Lauf und liest anschließend dessen dauerhaft gespeicherten Endzustand vom Server.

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

3. **Worker und Client ausführen.**

<!-- docs-example id="quickstart.php.run" -->
```bash
php worker.php > quickstart-worker.log 2>&1 &
export QUICKSTART_WORKER_PID=$!
trap 'kill "$QUICKSTART_WORKER_PID" 2>/dev/null || true' EXIT

php start.php

kill "$QUICKSTART_WORKER_PID" 2>/dev/null || true
trap - EXIT
```

**Erwartetes Ergebnis:** `status=completed` und ein Ergebnis mit `"greeting":"Hello, PHP!"`. Damit haben Sie einen eigenständigen PHP-Worker ausgeführt und sein dauerhaftes Ergebnis ohne Laravel geprüft.

Fahren Sie mit dem [PHP-SDK-Leitfaden](/docs/polyglot/php/) fort.

</TabItem>
<TabItem value="python" label="Python">

Voraussetzungen: Python 3.10 oder neuer. Bei einem älteren Python meldet pip `No
matching distribution found`. Worker und Client laufen im selben Prozess,
kommunizieren aber weiterhin über die öffentlichen Worker- und Steuerungs-APIs mit
dem Server. Installieren Sie unter Debian und Ubuntu zuerst `python3-venv`: `sudo
apt install python3-venv`.

1. **Das SDK installieren.**

<!-- docs-example id="quickstart.python.install" -->
```bash
mkdir durable-workflow-python-quickstart
cd durable-workflow-python-quickstart

python3 -m venv .venv
. .venv/bin/activate
pip install %%artifact.pythonPackagePin%%
```

2. **Worker und Client erstellen und ausführen.** Klappen Sie das vollständige Programm auf. Der abschließende Befehl führt es aus.

<details>
<summary>Vollständiger ausführbarer Python-Quellcode</summary>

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

**Erwartetes Ergebnis:** `status=completed` und ein Ergebnis mit `Hello, Python!`. Die letzten beiden SDK-Aufrufe lesen das Ergebnis des ausgewählten Laufs und seinen dauerhaften Endzustand vom Server.

Fahren Sie mit dem [Python-SDK-Leitfaden](/docs/polyglot/python/) fort.

</TabItem>
<TabItem value="rust" label="Rust">

Voraussetzungen: Rust 1.89 oder neuer. Dieses Beispiel führt einen nativen Worker und einen Client in einem Tokio-Prozess aus.

1. **Das SDK installieren.**

<!-- docs-example id="quickstart.rust.install" -->
```bash
cargo new durable-workflow-rust-quickstart
cd durable-workflow-rust-quickstart
%%artifact.rustCargoAddCommand%%
cargo add tokio --features macros,rt-multi-thread,time
```

2. **Worker und Client erstellen und ausführen.** Klappen Sie das vollständige Programm auf. Der abschließende Befehl kompiliert und startet es.

<details>
<summary>Vollständiger ausführbarer Rust-Quellcode</summary>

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

**Erwartetes Ergebnis:** `status=completed` und ein JSON-Ergebnis mit `"greeting":"Hello, Rust!"`. Das Beispiel wartet, bis der Worker den Lauf abschließt, und liest dann dessen dauerhaften Status und dekodiertes Ergebnis.

Fahren Sie mit dem [Rust-SDK-Leitfaden](/docs/polyglot/rust/) fort.

</TabItem>
<TabItem value="typescript" label="TypeScript">

Voraussetzungen: Node.js 22.18 oder neuer. Eine ältere Version bricht mit `Unknown
file extension ".ts"` ab. Dieses Beispiel führt einen Worker und einen Client in
einem Node.js-Prozess aus. Node.js führt die TypeScript-Datei direkt aus, indem es
ihre Typen entfernt, daher gibt es keinen Build-Schritt.

1. **Das SDK installieren.**

<!-- docs-example id="quickstart.typescript.install" -->
```bash
mkdir durable-workflow-typescript-quickstart
cd durable-workflow-typescript-quickstart
npm init -y
npm pkg set type=module
%%artifact.typescriptNpmInstallCommand%%
```

2. **Worker und Client erstellen und ausführen.** Klappen Sie das vollständige Programm auf. Der abschließende Befehl startet es.

<details>
<summary>Vollständiger ausführbarer TypeScript-Quellcode</summary>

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

**Erwartetes Ergebnis:** `status=completed` und ein JSON-Ergebnis mit `"greeting":"Hello, TypeScript!"`. Das Programm wartet auf das Workflow-Ergebnis, liest dann den dauerhaften Status des Laufs vom Server und stoppt anschließend seinen Worker.

Fahren Sie mit dem [TypeScript-SDK-Leitfaden](/docs/polyglot/typescript/) fort.

</TabItem>
</Tabs>

In jedem Tab hat die Aktivität 10 Sekunden pro Versuch und bis zu drei Versuche.
Legen Sie beides auch für Ihre eigenen Aktivitäten fest. Ohne
Wiederholungsrichtlinie gibt es nur einen Versuch, und ein einziger Fehler oder
ein verlorener Worker beendet den Workflow. Lesen Sie die
[Aktivitätsoptionen](/docs/defining-workflows/activities/#options), bevor Sie etwas
wiederholen lassen, das nicht zweimal passieren darf.

## 3. Den Lauf im Browser ansehen {#waterline}

Öffnen Sie [http://localhost:8080/waterline/](http://localhost:8080/waterline/)
und melden Sie sich mit `dev-token` an. Waterline führt Ihren Lauf als
abgeschlossen auf. Öffnen Sie ihn, um Eingabe, Ergebnis und jeden Schritt
dazwischen zu sehen.

## 4. Aufräumen {#clean-up}

Möchten Sie mit [Ihrem zweiten Workflow](/docs/second-workflow/) weitermachen?
Dann behalten Sie den Server, denn Sie brauchen ihn dort. Sonst entfernen Sie ihn
und alles, was er gespeichert hat:

```bash
docker rm -f durable-workflow-server
docker volume rm durable-workflow-quickstart
```

## Nächste Schritte {#next-steps}

- Machen Sie weiter mit [Ihrem zweiten Workflow](/docs/second-workflow/):
  Wiederholungen, eine Freigabe von außen, ein Worker-Neustart und eine
  Codeänderung.
- Lesen Sie den Leitfaden für Ihre Sprache: [Go](/docs/polyglot/go/),
  [PHP](/docs/polyglot/php/), [Python](/docs/polyglot/python/),
  [Rust](/docs/polyglot/rust/) oder [TypeScript](/docs/polyglot/typescript/).
- Mit der [CLI](/docs/polyglot/cli/) starten und untersuchen Sie Workflows im
  Terminal und senden ihnen Signale. Wenn ein Lauf nicht vorankommt, zeigt
  `dw debug workflow <workflow-id>` den Grund.
- Für ein Shell-Skript oder einen CI-Job schreibt
  [`dw scaffold`](/docs/polyglot/worker-without-sdk/) einen Worker in Bash
  oder Python, der kein SDK braucht.
- Betreiben Sie den [Server](/docs/polyglot/server/) mit PostgreSQL oder MySQL,
  wenn mehr als ein Rechner ihn nutzen soll.
- Bevor Sie einen Workflow ändern, der noch offene Läufe hat, lesen Sie [Einen Workflow
  ändern, während Läufe offen sind](/docs/features/versioning/).
