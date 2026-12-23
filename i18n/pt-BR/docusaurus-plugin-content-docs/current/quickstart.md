---
sidebar_position: 2
title: Primeiros passos
description: Inicie um Server local do Durable Workflow e conclua seu primeiro workflow com Go, PHP, Python, Rust ou TypeScript.
tags:
  - quickstart
  - getting-started
  - Go
  - PHP
  - Python
  - Rust
  - TypeScript
keywords:
  - primeiros passos Durable Workflow
  - tutorial Durable Workflow
  - SDK Go
  - SDK PHP independente
  - SDK Python
  - SDK Rust
  - SDK TypeScript
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Primeiros passos {#quickstart}

Execute seu primeiro workflow em Go, PHP, Python, Rust ou TypeScript. Leva poucos
minutos, mais o tempo dos downloads. No fim, um workflow terá chamado uma
atividade, você terá o resultado e poderá ver a execução no navegador.

## Antes de começar {#before-you-begin}

Você precisa de:

- Docker e `curl`
- uma linguagem: Go 1.26 ou 1.27, PHP 8.1+ com Composer, Python 3.10+,
  Rust 1.89+ ou Node.js 22.18+

:::tip Você usa Laravel?

Você pode seguir esta página sem Laravel. Para usar workflows em uma aplicação
Laravel, continue com o [guia do Laravel](https://php.durable-workflow.com/frameworks/laravel/).
Se sua aplicação já usa o pacote mais antigo `durable-workflow/workflow`,
[migre-a para o Server](/docs/laravel-adoption/).

:::

## 1. Inicie o Server {#start-the-local-server}

O Server guarda o estado dos seus workflows. Ele é um único container, com um
banco de dados SQLite em um volume do Docker.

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

Se `The Server is ready.` não aparecer:

- **O Docker diz que não consegue se conectar ao daemon ou à API:** inicie o Docker primeiro.
- **`address already in use` ou `port is already allocated`:** outro programa usa a porta 8080,
  talvez um Server que você iniciou antes. `docker ps` o mostra. Pare-o e execute o bloco de novo.
- **Nada acontece durante um minuto:** `docker logs durable-workflow-server` mostra o motivo.

`dev-token` é a senha que seus programas usam. As duas configurações `WATERLINE`
ativam a página web do passo 3 e permitem entrar nela sem HTTPS. O Server só
aceita conexões desta máquina. Para disponibilizá-lo a outras pessoas, leia
[Server](/docs/polyglot/server/).

## 2. Execute um workflow {#choose-one-language}

Escolha sua linguagem. Todas as abas trazem o mesmo programa pequeno: um workflow
que chama uma atividade, um worker que executa os dois e um cliente que inicia o
workflow e espera o resultado.

<Tabs groupId="quickstart-language" className="quickstart-language-tabs">
<TabItem value="go" label="Go" default>

Requisitos: Go 1.26 ou 1.27. Este exemplo executa um worker e um cliente no
mesmo processo Go.

1. **Instale o SDK.**

<!-- docs-example id="quickstart.go.install" -->
```bash
mkdir durable-workflow-go-quickstart
cd durable-workflow-go-quickstart
go mod init durable-workflow-go-quickstart
go get %%artifact.goModulePin%%
```

2. **Crie e execute o worker e o cliente.** Expanda o programa completo; o
   último comando o compila e executa.

<details>
<summary>Código Go completo para execução</summary>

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

**Resultado esperado:** `status=completed` e um resultado JSON contendo
`"greeting":"Hello, Go!"`. O programa aguarda o resultado do workflow e, em
seguida, lê no Server o estado durável da execução antes de parar seu worker.

Continue com o [Guia do SDK Go](/docs/polyglot/go/).

</TabItem>
<TabItem value="php" label="PHP">

Requisitos: PHP 8.1 ou superior e Composer. Este é o pacote
`durable-workflow/sdk`, independente de framework.

1. **Instale o SDK.**

<!-- docs-example id="quickstart.php.install" -->
```bash
mkdir durable-workflow-php-quickstart
cd durable-workflow-php-quickstart
composer require %%artifact.phpSdkComposerPackage%%
```

2. **Adicione o worker e o cliente.** Expanda o código completo e copie os dois
   arquivos para o novo projeto.

<details>
<summary>Código PHP completo para execução</summary>

O worker registra um tipo de workflow e um tipo de atividade em sua própria
fila de tarefas.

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

#### Cliente e leitura do resultado {#client-and-result-reader}

Este cliente inicia um workflow com nome único, aguarda a execução selecionada e
consulta o estado final durável mantido pelo Server.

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

3. **Execute o worker e o cliente.**

<!-- docs-example id="quickstart.php.run" -->
```bash
php worker.php > quickstart-worker.log 2>&1 &
export QUICKSTART_WORKER_PID=$!
trap 'kill "$QUICKSTART_WORKER_PID" 2>/dev/null || true' EXIT

php start.php

kill "$QUICKSTART_WORKER_PID" 2>/dev/null || true
trap - EXIT
```

**Resultado esperado:** `status=completed` e um resultado contendo
`"greeting":"Hello, PHP!"`. Você executou um worker PHP independente e
inspecionou seu resultado durável sem Laravel.

Continue com o [Guia do SDK PHP](/docs/polyglot/php/).

</TabItem>
<TabItem value="python" label="Python">

Requisitos: Python 3.10 ou superior. Com um Python mais antigo, o pip mostra `No
matching distribution found`. O programa mantém o worker e o cliente em um único
processo, mas ambos se comunicam com o Server pelas APIs públicas de workers e do
plano de controle. No Debian e no Ubuntu, instale antes o `python3-venv`: `sudo apt
install python3-venv`.

1. **Instale o SDK.**

<!-- docs-example id="quickstart.python.install" -->
```bash
mkdir durable-workflow-python-quickstart
cd durable-workflow-python-quickstart

python3 -m venv .venv
. .venv/bin/activate
pip install %%artifact.pythonPackagePin%%
```

2. **Crie e execute o worker e o cliente.** Expanda o programa completo.
   Seu último comando executa o programa.

<details>
<summary>Código Python completo para execução</summary>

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

**Resultado esperado:** `status=completed` e um resultado contendo
`Hello, Python!`. As duas últimas chamadas do SDK leem o resultado da execução
selecionada e seu estado final durável no Server.

Continue com o [Guia do SDK Python](/docs/polyglot/python/).

</TabItem>
<TabItem value="rust" label="Rust">

Requisitos: Rust 1.89 ou superior. Este exemplo executa um worker nativo e um
cliente em um único processo Tokio.

1. **Instale o SDK.**

<!-- docs-example id="quickstart.rust.install" -->
```bash
cargo new durable-workflow-rust-quickstart
cd durable-workflow-rust-quickstart
%%artifact.rustCargoAddCommand%%
cargo add tokio --features macros,rt-multi-thread,time
```

2. **Crie e execute o worker e o cliente.** Expanda o programa completo.
   Seu último comando compila e executa o programa.

<details>
<summary>Código Rust completo para execução</summary>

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

**Resultado esperado:** `status=completed` e um resultado JSON contendo
`"greeting":"Hello, Rust!"`. O exemplo aguarda o worker concluir a execução,
depois lê o estado durável e o resultado decodificado da execução selecionada.

Continue com o [Guia do SDK Rust](/docs/polyglot/rust/).

</TabItem>
<TabItem value="typescript" label="TypeScript">

Requisitos: Node.js 22.18 ou superior. Uma versão mais antiga para com `Unknown file
extension ".ts"`. Este exemplo executa um worker e um cliente em um único processo
Node.js. O Node.js executa o arquivo TypeScript diretamente removendo seus tipos,
então não há etapa de build.

1. **Instale o SDK.**

<!-- docs-example id="quickstart.typescript.install" -->
```bash
mkdir durable-workflow-typescript-quickstart
cd durable-workflow-typescript-quickstart
npm init -y
npm pkg set type=module
%%artifact.typescriptNpmInstallCommand%%
```

2. **Crie e execute o worker e o cliente.** Expanda o programa completo.
   Seu último comando executa o programa.

<details>
<summary>Código TypeScript completo para execução</summary>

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

**Resultado esperado:** `status=completed` e um resultado JSON contendo
`"greeting":"Hello, TypeScript!"`. O programa aguarda o resultado do
workflow, lê no Server o estado durável da execução e depois para seu worker.

Continue com o [Guia do SDK TypeScript](/docs/polyglot/typescript/).

</TabItem>
</Tabs>

Em todas as abas, a atividade tem 10 segundos por tentativa e até três
tentativas. Defina os dois valores nas suas próprias atividades. Sem uma política
de retentativa, uma atividade é tentada uma única vez, e uma falha ou um worker
perdido encerra o workflow. Leia
[Opções de atividade](/docs/defining-workflows/activities/#options) antes de repetir algo que
não pode acontecer duas vezes.

## 3. Veja a execução no navegador {#waterline}

Abra [http://localhost:8080/waterline/](http://localhost:8080/waterline/) e entre
com `dev-token`. O Waterline mostra sua execução como concluída. Abra-a para ver
a entrada, o resultado e cada etapa entre os dois.

## 4. Limpe o ambiente {#clean-up}

Vai continuar com [seu segundo workflow](/docs/second-workflow/)? Então mantenha o
Server, porque você precisa dele lá. Caso contrário, isto remove o Server e tudo o
que ele armazenou:

```bash
docker rm -f durable-workflow-server
docker volume rm durable-workflow-quickstart
```

## Próximos passos {#next-steps}

- Continue com [seu segundo workflow](/docs/second-workflow/): retentativas, uma
  aprovação externa, um reinício do worker e uma mudança no código.
- Leia o guia da sua linguagem: [Go](/docs/polyglot/go/),
  [PHP](/docs/polyglot/php/), [Python](/docs/polyglot/python/),
  [Rust](/docs/polyglot/rust/) ou [TypeScript](/docs/polyglot/typescript/).
- Inicie e inspecione workflows e envie sinais a eles pelo terminal com a
  [CLI](/docs/polyglot/cli/). Quando uma execução não avança,
  `dw debug workflow <workflow-id>` diz o motivo.
- Para um script de shell ou um job de CI,
  [`dw scaffold`](/docs/polyglot/worker-without-sdk/) gera um worker em Bash
  ou Python que não precisa de SDK.
- Execute o [Server](/docs/polyglot/server/) para mais de uma máquina, com
  PostgreSQL ou MySQL.
- Antes de mudar um workflow que tem execuções não concluídas, leia [Alterar um workflow com
  execuções abertas](/docs/features/versioning/).
