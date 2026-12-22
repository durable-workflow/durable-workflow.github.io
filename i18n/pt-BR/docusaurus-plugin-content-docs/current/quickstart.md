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
  - Server com Docker
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';
import PythonPackageReleaseLink from '@site/src/components/PythonPackageReleaseLink';

# Primeiros passos {#quickstart}

## Antes de começar {#before-you-begin}

**Objetivo:** executar um workflow em modo serviço e ler seu resultado durável
concluído com Go, PHP, Python, Rust ou TypeScript.

**Tempo estimado:** cerca de 15 minutos depois que seu runtime estiver disponível.

**Resultado final:** o SDK escolhido inicia um worker e um workflow, depois
exibe um identificador de workflow, `status=completed` e `Hello, <language>!`.

**Pré-requisitos:**

- `curl` e um terminal
- Docker para o caminho local sob sua administração
- ferramentas de uma linguagem: Go 1.26 ou 1.27, PHP 8.1+ com Composer,
  Python 3.10+, Rust 1.86+ ou Node.js 22.18+

O modo serviço não exige Laravel.

:::tip Vem do modo integrado do Laravel ou do Workflow v1?

Este guia usa o modo serviço: seus workers se conectam a um Server do Durable
Workflow. A biblioteca integrada ao Laravel (`durable-workflow/workflow`) está
congelada: recebe correções de segurança, mas nenhum recurso novo. Para migrar
uma aplicação Laravel existente, siga
[Migre uma aplicação Laravel para o modo de serviço](/docs/laravel-adoption/).
As execuções já em andamento continuam até o fim onde começaram.

:::

## 1. Prepare o modo serviço local {#1-prepare-for-local-service-mode}

Use o Server sob sua administração. A partir do Server 3.52.1, defina `DW_WATERLINE_ENABLED=true` para ativar a interface de operação Waterline integrada a ele.

O código executável abaixo usa um Server local sob sua administração. Assim,
você pode executá-lo sem criar uma conta nem obter o código-fonte.

## 2. Inicie o Server local {#2-start-the-local-server}

Expanda e execute a configuração com a versão fixada. Ela inicia um Server
nativo que não depende de um checkout do código-fonte, com SQLite e um token de
desenvolvimento.

<details>
<summary>Iniciar a imagem fixada do Server</summary>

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

A API fica disponível apenas no endereço de loopback desta máquina. `dev-token`
é exclusivo deste exercício local. Para acesso remoto, use a
[implantação Compose](/docs/polyglot/server/#published-image--compose) com
credenciais próprias, TLS e controles de acesso à rede.

O Server nativo é um único processo. Na primeira inicialização, ele cria o
schema SQLite e o namespace `default` no volume montado, e ele mesmo dispara
temporizadores duráveis e agendamentos e executa suas rotinas de manutenção,
mesmo com os workers SDK parados. Não há comando de bootstrap, worker de fila
nem agendador para executar. O Server se recusa a iniciar sem `DW_AUTH_TOKEN`.

**Resultado esperado:** a verificação de prontidão é bem-sucedida e a resposta
de informações do cluster informa `"implementation":"rust"` com a versão
`%%artifact.serverVersion%%`. Mantenha-o em execução enquanto conclui o caminho
de uma linguagem.

## 3. Escolha uma linguagem {#choose-one-language}

Cada aba executa o mesmo workflow de saudação no Server que você acabou de
iniciar. Apenas a aba selecionada é exibida, para que você possa seguir um
caminho sem percorrer os programas das outras linguagens.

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
        $greeting = $context->activity('quickstart.greet', [$name]);

        return ['greeting' => $greeting, 'language' => 'php'];
    },
);

$worker->run();
PHP
```

#### Cliente e leitura do resultado {#client-and-result-reader}

Este cliente inicia um workflow com nome único, aguarda a execução selecionada
e consulta o estado terminal durável mantido pelo Server.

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

Requisitos: Python 3.10 ou superior. O programa mantém o worker e o cliente em
um único processo, mas ambos se comunicam com o Server pelas APIs públicas de
workers e do plano de controle.

1. **Instale o SDK.**

   Use a <PythonPackageReleaseLink authority="qualified">versão estável do SDK
   Python</PythonPackageReleaseLink> indicada no manifesto acima.
   O requisito exato gerado mantém este caminho executável na versão estável
   documentada.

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

**Resultado esperado:** `status=completed` e um resultado contendo
`Hello, Python!`. As duas últimas chamadas do SDK leem o resultado da execução
selecionada e seu estado terminal durável no Server.

Continue com o [Guia do SDK Python](/docs/polyglot/python/).

</TabItem>
<TabItem value="rust" label="Rust">

Requisitos: Rust 1.86 ou superior. Este exemplo executa um worker nativo e um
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

**Resultado esperado:** `status=completed` e um resultado JSON contendo
`"greeting":"Hello, Rust!"`. O exemplo aguarda o worker concluir a execução,
depois lê o estado durável e o resultado decodificado da execução selecionada.

Continue com o [Guia do SDK Rust](/docs/polyglot/rust/).

</TabItem>
<TabItem value="typescript" label="TypeScript">

Requisitos: Node.js 22.18 ou superior. Este exemplo executa um worker e um
cliente em um único processo Node.js. O Node.js executa o arquivo TypeScript
diretamente removendo seus tipos, então não há etapa de build.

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

**Resultado esperado:** `status=completed` e um resultado JSON contendo
`"greeting":"Hello, TypeScript!"`. O programa aguarda o resultado do
workflow, lê no Server o estado durável da execução e depois para seu worker.

Continue com o [Guia do SDK TypeScript](/docs/polyglot/typescript/).

</TabItem>
</Tabs>

## 4. Remova o Server local {#4-clean-up-the-local-server}

Remova o Server local:

```bash
docker rm -f durable-workflow-server
docker volume rm durable-workflow-quickstart
```

## Próximos passos {#next-steps}

- Defina uma [política de retentativa](/docs/polyglot/activity-options/#default-attempts)
  em toda atividade que seja segura para repetir. Sem uma, a atividade tem uma
  única tentativa.
- Consulte o [Índice de capacidades](/docs/capabilities/) para verificar o que
  seu runtime e SDK oferecem.
- Continue com o guia de modo serviço do [SDK Go](/docs/polyglot/go/),
  [SDK PHP](/docs/polyglot/php/), [SDK Python](/docs/polyglot/python/),
  [SDK Rust](/docs/polyglot/rust/) ou
  [SDK TypeScript](/docs/polyglot/typescript/).
- Vai migrar uma aplicação Laravel existente? Siga
  [Migre uma aplicação Laravel para o modo de serviço](/docs/laravel-adoption/).
- Compare ciclo de vida, mensagens, agendamentos, visibilidade e execução de
  workers em [Capacidades de clientes e workers](/docs/polyglot/cli-python-parity/).
- Opere o runtime escolhido com
  [Server sob sua administração](/docs/polyglot/server/). Adicione a
  [CLI](/docs/polyglot/cli/) quando a automação pelo terminal for útil.
- Planeje a implantação segura de workers em modo serviço com
  [Compatibilidade e roteamento de workers](/docs/polyglot/worker-compatibility-routing/)
  e [Implantação por build ID](/docs/polyglot/worker-build-id-rollout/).

A qualificação de releases é separada deste guia de primeiro resultado.
A [Suíte de conformidade da plataforma](/docs/platform-conformance/) reúne
a matriz exata de artefatos, as verificações do código público, os registros
completos de execução, os critérios de tempo, a limpeza e o contrato de
primeiros passos legível por máquina.
