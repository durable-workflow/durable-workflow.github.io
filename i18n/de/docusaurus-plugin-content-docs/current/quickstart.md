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
import PythonPackageReleaseLink from '@site/src/components/PythonPackageReleaseLink';

# Schnellstart {#quickstart}

## Bevor Sie beginnen {#before-you-begin}

**Ziel:** Führen Sie einen Workflow im Dienstmodus aus und lesen Sie sein dauerhaft gespeichertes Ergebnis mit Go, PHP, Python, Rust oder TypeScript.

**Zeitbedarf:** ungefähr 15 Minuten, sobald die Laufzeitumgebung verfügbar ist.

**Ergebnis:** Das gewählte SDK startet einen Worker und einen Workflow. Anschließend gibt es eine Workflow-Kennung, `status=completed` und `Hello, <language>!` aus.

**Voraussetzungen:**

- `curl` und ein Terminal
- Docker für den lokalen, selbst betriebenen Weg
- eine Sprachumgebung: Go 1.26 oder 1.27, PHP 8.1+ mit Composer,
  Python 3.10+, Rust 1.86+ oder Node.js 22.18+

Der Dienstmodus benötigt Laravel nicht.

:::tip Sie kommen vom eingebetteten Laravel-Modus oder von Workflow v1?

Dieser Schnellstart verwendet den Dienstmodus: Ihre Worker verbinden sich mit
einem Durable Workflow Server. Die eingebettete Laravel-Bibliothek
(`durable-workflow/workflow`) ist eingefroren. Sie erhält Sicherheitskorrekturen,
aber keine neuen Funktionen. Um eine bestehende Laravel-Anwendung umzustellen,
folgen Sie [Eine Laravel-Anwendung in den Dienstmodus überführen](/docs/laravel-adoption/).
Bereits laufende Workflows werden dort zu Ende ausgeführt, wo sie gestartet wurden.

:::

## 1. Den lokalen Dienstmodus vorbereiten {#1-prepare-for-local-service-mode}

Verwenden Sie den selbst betriebenen Server. Ab Server 3.52.1 aktiviert `DW_WATERLINE_ENABLED=true` die integrierte Waterline-Operatoroberfläche.

Der folgende ausführbare Quellcode verwendet einen lokalen, selbst betriebenen
Server und lässt sich daher ohne Konto und ohne Quellcode-Checkout ausprobieren.

## 2. Den lokalen Server starten {#2-start-the-local-server}

Klappen Sie die festgelegte Konfiguration auf und führen Sie sie aus. Sie startet einen nativen Server ohne Quellcode mit SQLite und einem Entwicklungstoken.

<details>
<summary>Das festgelegte Server-Image starten</summary>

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

Die API ist nur an die Loopback-Adresse dieses Rechners gebunden. `dev-token`
ist ausschließlich für dieses lokale Beispiel gedacht. Für gezielten Fernzugriff
nutzen Sie die [Compose-Bereitstellung](/docs/polyglot/server/#published-image--compose)
mit eigenen Zugangsdaten, TLS und Netzwerkzugriffskontrollen.

Der native Server ist ein einzelner Prozess. Beim ersten Start legt er sein
SQLite-Schema und den Namespace `default` im eingebundenen Volume an. Dauerhafte
Timer und Zeitpläne löst er ebenso selbst aus wie seine Wartungsdurchläufe, auch
wenn SDK-Worker gestoppt sind. Es gibt keinen Bootstrap-Befehl, keinen
Queue-Worker und keinen Scheduler, die Sie starten müssten. Ohne `DW_AUTH_TOKEN`
verweigert der Server den Start.

**Erwartetes Ergebnis:** Die Bereitschaftsabfrage ist erfolgreich und die Clusterinformationen melden `"implementation":"rust"` mit der Version `%%artifact.serverVersion%%`. Lassen Sie ihn laufen, während Sie einen Sprachpfad abschließen.

## 3. Eine Sprache wählen {#choose-one-language}

Jeder Tab führt denselben Begrüßungs-Workflow gegen den Server aus, den Sie
gerade gestartet haben. Es wird nur der gewählte Tab angezeigt, damit Sie einem
Weg folgen können, ohne an den anderen Programmen vorbeiscrollen zu müssen.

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

Der Worker registriert einen Workflow-Typ und einen Aktivitätstyp in seiner eigenen Aufgabenwarteschlange.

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

Voraussetzungen: Python 3.10 oder neuer. Worker und Client laufen im selben Prozess, kommunizieren aber weiterhin über die öffentlichen Worker- und Steuerungs-APIs mit dem Server.

1. **Das SDK installieren.**

   Verwenden Sie die <PythonPackageReleaseLink authority="qualified">stabile Python-SDK-Version</PythonPackageReleaseLink> aus dem oben genannten Manifest. Die erzeugte exakte Paketanforderung hält dieses ausführbare Beispiel auf der dokumentierten stabilen Versionslinie.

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

**Erwartetes Ergebnis:** `status=completed` und ein Ergebnis mit `Hello, Python!`. Die letzten beiden SDK-Aufrufe lesen das Ergebnis des ausgewählten Laufs und seinen dauerhaften Endzustand vom Server.

Fahren Sie mit dem [Python-SDK-Leitfaden](/docs/polyglot/python/) fort.

</TabItem>
<TabItem value="rust" label="Rust">

Voraussetzungen: Rust 1.86 oder neuer. Dieses Beispiel führt einen nativen Worker und einen Client in einem Tokio-Prozess aus.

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

**Erwartetes Ergebnis:** `status=completed` und ein JSON-Ergebnis mit `"greeting":"Hello, Rust!"`. Das Beispiel wartet, bis der Worker den Lauf abschließt, und liest dann dessen dauerhaften Status und dekodiertes Ergebnis.

Fahren Sie mit dem [Rust-SDK-Leitfaden](/docs/polyglot/rust/) fort.

</TabItem>
<TabItem value="typescript" label="TypeScript">

Voraussetzungen: Node.js 22.18 oder neuer. Dieses Beispiel führt einen Worker und einen Client in einem Node.js-Prozess aus. Node.js führt die TypeScript-Datei direkt aus, indem es ihre Typen entfernt, daher gibt es keinen Build-Schritt.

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

**Erwartetes Ergebnis:** `status=completed` und ein JSON-Ergebnis mit `"greeting":"Hello, TypeScript!"`. Das Programm wartet auf das Workflow-Ergebnis, liest dann den dauerhaften Status des Laufs vom Server und stoppt anschließend seinen Worker.

Fahren Sie mit dem [TypeScript-SDK-Leitfaden](/docs/polyglot/typescript/) fort.

</TabItem>
</Tabs>

## 4. Den lokalen Server entfernen {#4-clean-up-the-local-server}

Entfernen Sie den lokalen Server:

```bash
docker rm -f durable-workflow-server
docker volume rm durable-workflow-quickstart
```

## Nächste Schritte {#next-steps}

- Legen Sie für jede Aktivität, die gefahrlos wiederholbar ist, eine [Wiederholungsrichtlinie](/docs/polyglot/activity-options/#default-attempts) fest. Ohne sie bekommt eine Aktivität einen Versuch.
- Prüfen Sie im [Funktionsindex](/docs/capabilities/) die unterstützten Funktionen Ihrer Laufzeitumgebung und Ihres SDKs.
- Lesen Sie den Leitfaden zum [Go-SDK](/docs/polyglot/go/),
  [PHP-SDK](/docs/polyglot/php/), [Python-SDK](/docs/polyglot/python/),
  [Rust-SDK](/docs/polyglot/rust/) oder
  [TypeScript-SDK](/docs/polyglot/typescript/) im Dienstmodus.
- Sie stellen eine bestehende Laravel-Anwendung um? Folgen Sie
  [Eine Laravel-Anwendung in den Dienstmodus überführen](/docs/laravel-adoption/).
- Vergleichen Sie Lebenszyklus, Nachrichten, Zeitpläne, Sichtbarkeit und Worker-Ausführung unter [Client- und Worker-Funktionen](/docs/polyglot/cli-python-parity/).
- Betreiben Sie die passende Laufzeitumgebung mit dem
  [selbst gehosteten Server](/docs/polyglot/server/) und ergänzen Sie die
  [CLI](/docs/polyglot/cli/), wenn Shell-Automatisierung hilfreich ist.
- Planen Sie sichere Worker-Bereitstellungen mit [Worker-Kompatibilität und Routing](/docs/polyglot/worker-compatibility-routing/) sowie [Build-ID-Rollouts](/docs/polyglot/worker-build-id-rollout/).

Die Veröffentlichungsqualifikation ist bewusst von diesem Leitfaden für den ersten Erfolg getrennt. Die [Plattform-Konformitätssuite](/docs/platform-conformance/) enthält die exakte Artefaktmatrix, Prüfungen der öffentlichen Quellen, vollständige Ausführungsprotokolle, Zeitkriterien, Bereinigung und den maschinenlesbaren Schnellstartvertrag für die Zertifizierung.
