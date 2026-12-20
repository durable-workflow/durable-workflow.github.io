---
sidebar_position: 6
title: ID do workflow
description: Como o Durable Workflow Server identifica uma instância de workflow e cada uma de suas execuções, as regras para IDs de workflow fornecidos por quem chama e como ler os IDs no código de workflow e de atividade.
tags:
  - authoring
  - workflow-start
keywords:
  - id do workflow
  - id da execução
  - id da instância de workflow
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# ID do workflow {#workflow-id}

## IDs de instância e IDs de execução {#instance-ids-and-run-ids}

O Server identifica um workflow com dois IDs que têm tempos de vida
diferentes:

- O **ID do workflow**, também chamado de ID da instância, é o handle
  público estável. Quem chama o fornece no início, ou o Server o gera, e ele
  nunca muda durante a vida do workflow, inclusive ao longo de
  continue-as-new.
- O **ID da execução** (run ID) identifica uma execução desse workflow. O
  Server atribui um novo quando cria uma execução: no primeiro início e cada
  vez que o workflow faz continue-as-new.

Trate o ID do workflow como o handle que quem chama guarda. Trate um ID de
execução como um ponteiro para uma execução, útil para inspeção, depuração e
auditoria.

## Ciclo de vida do ID de execução {#run-id-lifecycle}

Um ID de workflow pode abranger muitas execuções ao longo do tempo:

- Um início cria a primeira execução e seu ID de execução.
- [Continue-as-new](/docs/features/continue-as-new) fecha a execução atual
  com status `completed` e motivo de fechamento `continued`, e inicia uma
  nova execução com um novo ID de execução sob o mesmo ID de workflow.

As requisições resolvem um ID de workflow para sua execução atual. Sinais,
consultas, atualizações, cancelamento e encerramento enviados a um ID de
workflow chegam à execução mais recente, então quem chama não precisa
acompanhar IDs de execução ao longo de continue-as-new. Sinais,
atualizações, cancelamento e encerramento também têm uma forma direcionada a
uma execução, `/api/workflows/{workflowId}/runs/{runId}/...`, que o Server
recusa quando essa execução não é mais a atual. Use-a, ou os métodos de
execução selecionada de um SDK, quando um comando não pode chegar a uma
execução posterior. O histórico, a exportação de histórico e a rota describe
aceitam um ID de execução explícito para inspecionar uma execução isolada.

O ID de execução em um evento de histórico, em uma linha de listagem ou em
uma exportação sempre pertence à execução dona desse registro. Não espere
que um ID de execução no histórico de uma execução mais antiga corresponda
ao ID da execução atual do workflow.

## IDs de instância definidos pelo usuário {#user-defined-instance-ids}

Um ID de workflow tem de 1 a 128 caracteres e usa apenas letras ASCII,
dígitos, `.`, `_`, `-` e `:`. Ele não pode ser `.` nem `..`, então sempre
permanece um único segmento de caminho de URL. O Server recusa qualquer
outro ID com `422` antes de criar qualquer coisa.

Todo cliente de SDK recebe o ID do workflow como uma opção de início
obrigatória; consulte [Iniciando workflows](./starting-workflows.md). Quem
chama diretamente por HTTP pode omitir `workflow_id`, e o Server então gera
um e o devolve na resposta do início.

### Escolhendo um ID fornecido por quem chama {#choosing-a-caller-supplied-id}

Escolha um ID que nomeie uma operação de negócio. Repetir o mesmo início
deve reutilizar esse ID; uma operação diferente recebe um novo ID. Inclua um
prefixo com o tipo de workflow e, quando necessário, uma referência opaca de
tenant para evitar colisões entre aplicações que compartilham um Server. Por
exemplo, `order:tenant-7f2:01J9Z6K6Z2EPV5G0C3R8F4M9AN` combina esses
prefixos com um identificador resistente a colisões.

IDs de workflow são únicos em todo o Server, não por namespace: um início
com um ID já usado em outro namespace é recusado com
`workflow_id_reserved_in_namespace`. Um prefixo de tenant é uma convenção de
nomes, não uma fronteira de autorização; configure o
[isolamento de namespaces](../polyglot/namespace-auth-workers.md)
separadamente.

O ID não substitui a
[política de duplicidade](./starting-workflows.md#duplicate-policy). A
padrão, `fail`, recusa um segundo início. `use-existing` devolve a execução
aberta sem iniciar outra nem substituir seus argumentos. Um ID cuja execução
foi fechada continua reservado nas duas políticas, e iniciar um tipo de
workflow diferente não o libera.

### IDs são metadados visíveis {#ids-are-visible-metadata}

IDs de workflow aparecem em texto puro no Waterline, em URLs, na saída da
CLI, em logs, em exportações de histórico e no banco de dados. A
codificação Avro não os oculta, e a
[proteção de payloads](../polyglot/payload-protection.md) sela valores de
negócio, não IDs. Use referências opacas em vez de endereços de e-mail,
nomes, tokens de acesso ou outros dados pessoais ou secretos. Um ID
impossível de adivinhar não substitui a autorização.

## Leia os IDs no código de workflow e de atividade {#read-the-ids}

O código de workflow lê os IDs da execução que está executando; eles
permanecem os mesmos durante o replay. O código de atividade lê os IDs da
execução que a agendou.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID string
}

type Receipt struct {
	OrderID    string
	WorkflowID string
	RunID      string
}

var RecordReceipt = dw.Activity[Receipt, string]("orders.record-receipt")

func receiptWorkflow(ctx workflow.Context, input Order) (string, error) {
	return workflow.CallActivity(ctx, RecordReceipt, Receipt{
		OrderID:    input.ID,
		WorkflowID: ctx.WorkflowID(),
		RunID:      ctx.RunID(),
	})
}

func recordReceipt(ctx context.Context, input Receipt) (string, error) {
	info, ok := worker.ActivityInfoFromContext(ctx)
	if !ok {
		return "", nil
	}
	// info.WorkflowID and info.RunID name the run that scheduled this activity.
	return info.RunID + ":" + input.OrderID, nil
}
```

O código de workflow lê `ctx.WorkflowID()` e `ctx.RunID()`, e os handlers de
query e de update leem os mesmos métodos em `workflow.ReadOnlyContext`. Uma
atividade lê `WorkflowID` e `RunID` a partir de
`worker.ActivityInfoFromContext`; `WorkflowID` fica vazio quando o Server o
omite. Consulte [Workflows](../polyglot/go.md#workflows) no guia do SDK de
Go.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Activity;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\ActivityContext;
use DurableWorkflow\Worker\WorkflowContext;

final class ReceiptWorkflow
{
    #[Workflow('orders.receipt')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        return $context->activity('orders.record-receipt', [
            $orderId,
            $context->workflowId,
            $context->runId,
        ]);
    }
}

final class ReceiptActivities
{
    #[Activity('orders.record-receipt')]
    public function record(ActivityContext $context, string $orderId, string $workflowId, string $runId): string
    {
        // $context->workflowId and $context->runId name the run that scheduled this activity.
        return "{$context->runId}:{$orderId}";
    }
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import activity, workflow


@workflow.defn(name="orders.receipt")
class ReceiptWorkflow:
    def run(self, ctx, order_id):
        identity = {"workflow_id": ctx.workflow_id, "run_id": ctx.run_id}
        return (yield ctx.schedule_activity("orders.record-receipt", [order_id, identity]))


@activity.defn(name="orders.record-receipt")
async def record_receipt(order_id: str, identity: dict) -> str:
    info = activity.context().info
    return f"{info.run_id}:{order_id}"
```

Consulte [Identidade do workflow atual](../polyglot/python.md#workflow-identity).

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("orders.receipt", |ctx, input| async move {
        let identity = ctx.workflow_identity()?;
        let order_id = input.get(0).cloned().unwrap_or_default();
        ctx.activity(
            "orders.record-receipt",
            json!([order_id, identity.workflow_id, identity.run_id]),
        )
        .await
    });

    worker.register_activity("orders.record-receipt", |ctx, arguments| async move {
        let order_id = arguments.get(0).and_then(|value| value.as_str()).unwrap_or_default();
        Ok(json!(format!("{}:{order_id}", ctx.run_id().unwrap_or_default())))
    });
}
```

`workflow_identity()` devolve os campos opcionais `workflow_id` e `run_id`.
Em uma atividade, `ctx.workflow_id()` e `ctx.run_id()` devolvem `None`
quando um Server mais antigo os omitiu.

</TabItem>
<TabItem value="typescript" label="TypeScript">

O SDK de TypeScript não expõe nenhum dos dois IDs ao código de workflow. Uma
atividade lê ambos a partir de `ctx.info`. Quando o código de workflow
precisar do ID do workflow, passe-o como argumento ao iniciar o workflow.

```ts title="receipt.ts"
import { implementActivity } from '@durable-workflow/sdk/worker';
import { defineActivity } from '@durable-workflow/sdk/workflow';

export const recordReceipt = defineActivity<[orderId: string], string>('orders.record-receipt');

export const recordReceiptActivity = implementActivity(recordReceipt, (ctx, orderId) => {
  return `${ctx.info.workflowId ?? 'unknown'}/${ctx.info.runId ?? 'unknown'}:${orderId}`;
});
```

</TabItem>
</Tabs>

A partir de um cliente, um início devolve um handle que contém os dois IDs,
e cada SDK pode construir um handle para um ID de workflow existente;
consulte [Status do workflow](./workflow-status.md#read-a-runs-status).
