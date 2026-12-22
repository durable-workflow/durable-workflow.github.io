---
sidebar_position: 3.5
title: Garantias de execução e idempotência
description: O que o Durable Workflow Server garante sobre replay, retentativas, expiração de lease, reentrega e histórico exactly-once, e os identificadores com os quais deduplicar efeitos externos.
tags:
  - constraints
  - idempotency
  - retries
  - replay
keywords:
  - garantias de execução
  - idempotência
  - replay
  - reentrega
  - expiração de lease
  - at least once
  - exactly once
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Garantias de execução e idempotência {#execution-guarantees-and-idempotency}

O Server traça uma linha rígida entre o **replay de workflow** e a
**execução de atividades**:

- O código de workflow passa por replay a partir do histórico confirmado e
  precisa ser determinístico.
- O código de atividade executa efeitos colaterais e **pode rodar mais de uma
  vez**. O Server inicia tantas tentativas quantas a política de retentativa da
  atividade permitir, e
  [uma só quando não há política](../polyglot/activity-options.md#default-attempts).
- O histórico registra cada resultado confirmado de workflow e de atividade
  exatamente uma vez para seu identificador durável, mesmo quando o
  transporte entregou o trabalho mais de uma vez.

Essas garantias permitem que um workflow sobreviva a reinicializações de
workers, expiração de lease, reentrega e deploys graduais sem perder seu
lugar.

## Replay não é retentativa {#replay-is-not-retry}

Uma tarefa de workflow reconstrói o estado da execução fazendo o replay do
seu histórico confirmado e então decide o que fazer em seguida. O replay
executa a função de workflow de novo, mas **não** executa atividades de
novo, não envia sinais de novo nem repete qualquer efeito já registrado no
histórico.

É por isso que o código de workflow precisa permanecer determinístico.
Atravesse a fronteira durável com atividades,
[efeitos colaterais](../features/side-effects.md), os helpers seguros para
replay do SDK e os valores que sinais, atualizações e resultados de
atividades entregam; consulte [Restrições de workflow](./workflow-constraints.md).

## Uma atividade pode rodar mais de uma vez {#activity-execution-is-at-least-once}

As atividades são a parte do sistema que produz efeitos colaterais, então o
contrato é diferente:

- O Server concede o lease de cada tentativa de atividade a um worker por
  vez. Se esse worker se perder, a tentativa é consumida, e a atividade só
  roda de novo se ainda restarem tentativas.
- Um worker pode concluir o trabalho externo, perder seu lease e reportar
  com atraso. O Server recusa esse relato atrasado, mas o efeito externo
  pode já ter acontecido.
- Uma retentativa cria uma nova tentativa para a mesma execução lógica de
  atividade.
- O [redrive](../failures-and-recovery.md#redrive) de uma execução com falha
  agenda de novo a atividade que falhou, com um novo ID de execução da atividade.
- Uma [atividade local](../features/local-activities.md#worker-loss-and-replay)
  pode rodar de novo, diga o que disser sua política, se seu worker se perder
  antes que o Server registre a tarefa de workflow.

**Ter uma única tentativa não significa ter certeza do resultado.** Um worker
pode cobrar um cartão e morrer antes de reportar o resultado. Sem uma política
de retentativa, o workflow vê então uma falha, embora a cobrança tenha sido
feita. Por isso, seja qual for a política, torne toda atividade segura para
repetir ou garanta que você consiga verificar o que ela fez.

Consulte [Restrições de atividade](./activity-constraints.md) para
orientações de autoria e [Falhas e recuperação](../failures-and-recovery.md)
para saber como o Server faz retentativas e se recupera.

## O que é exactly-once {#what-is-exactly-once}

O Server **não** promete que um worker veja trabalho com efeitos colaterais
apenas uma vez. Ele promete que o histórico confirmado é a fonte autoritativa
e não se repete para o mesmo identificador durável:

- A conclusão confirmada de uma tarefa de workflow é registrada uma vez. Uma
  segunda conclusão da mesma tarefa é recusada.
- O resultado confirmado de uma atividade é registrado uma vez. Um relato de
  uma tentativa que não detém mais o lease é recusado.
- O replay lê esses fatos confirmados de volta e reconstrói o estado do
  workflow a partir deles, em vez de executar o trabalho externo de novo.

Essa divisão é o modelo mental central:

- **O trabalho pode ser entregue, e pode rodar, mais de uma vez.**
- **O histórico confirmado é exactly-once por identificador durável.**

## Expiração de lease e reentrega {#lease-expiry-and-redelivery}

Uma tarefa reivindicada carrega um dono do lease e um horário de expiração. Se
o worker morre, o lease expira. O que acontece depois depende da tarefa:

| Tarefa | Quando o lease expira |
| --- | --- |
| Tarefa de workflow | O Server a oferece de novo. Outro worker faz o replay do histórico e continua. Isso não consome retentativas. |
| Atividade com tentativas restantes | O Server registra `ActivityRetryScheduled` e agenda uma nova tentativa após o backoff. |
| Atividade sem tentativas restantes | O Server registra `ActivityFailed` com `failure_reason: lease_expired`. O workflow recebe a falha, e a execução falha se ele não a tratar. |

Uma atividade tem [uma tentativa por padrão](../polyglot/activity-options.md#default-attempts),
então, sem uma política de retentativa, perder o worker faz a atividade falhar.
Um worker que cancela seu registro enquanto detém uma atividade causa o mesmo
efeito imediatamente, com `failure_reason: worker_deregistered`.

:::note Server 3.74.0 e anteriores

Se um worker reinicia com o mesmo `worker_id`, uma atividade que ele estava
executando roda de novo, diga o que disser sua política de retentativa.

:::

:::note SDK TypeScript, versões anteriores à 0.4.2

Atualize para a versão 0.4.4 ou posterior. Até a 0.4.0, inclusive, um worker inicia uma atividade
de novo se ela ainda estiver em execução quando ele envia seu heartbeat, a cada 10 segundos. Até a
0.4.1, inclusive, uma atividade em execução também pode ser iniciada de novo depois que seu worker
fica mais de 30 segundos sem contato com o Server.

:::

Um `worker_id` pertence a um único processo em execução. Dois processos ativos que
compartilham um ID interferem nas atividades um do outro; dê a cada um o seu.

Entregar uma tarefa de workflow de novo não significa que o Server esqueceu o
que foi confirmado. Significa que o Server está se recuperando de uma incerteza
no worker ou na rede.

Quando você vir sintomas de execução duplicada, faça duas perguntas
separadamente:

1. O efeito externo aconteceu mais de uma vez?
2. O histórico registrou mais de um resultado confirmado para o mesmo
   identificador durável?

Um desenho de atividade idempotente resolve a primeira. A segunda é o
contrato do Server.

## Superfícies de idempotência padrão {#default-idempotency-surfaces}

Estes identificadores são os lugares estáveis para deduplicar trabalho:

| Identificador | O que ele nomeia | Uso típico |
| --- | --- | --- |
| `workflow_id` | Uma instância de workflow | Tratamento de inícios duplicados e identidade no nível de negócio; consulte [ID do workflow](../defining-workflows/workflow-id.md) |
| `run_id` | Uma execução desse workflow | Selecionar uma execução para describe, histórico, exportação ou diagnóstico |
| `request_id` de sinal e de atualização | Um comando de cliente | Repetir um sinal ou uma atualização sem entregá-lo duas vezes; consulte [chaves de comando](../polyglot/server-api-reference.md#command-keys) |
| `activity_execution_id` | Uma atividade lógica ao longo de todas as suas retentativas em uma mesma execução | A chave de idempotência padrão para um efeito externo |
| `activity_attempt_id` | Uma tentativa dessa atividade | Correlação quando um sistema remoto precisa distinguir as tentativas |
| `schedule_id` | Um agendamento | Deduplicação em torno da posse e dos disparos de agendamentos |

Na dúvida, use `activity_execution_id` como chave de idempotência para uma
operação externa. Ele muda quando você faz o redrive de uma execução com falha,
então use uma chave dos seus próprios dados, como o ID de um pedido, se um
redrive não deve repetir o efeito. Use `activity_attempt_id` apenas quando o
sistema externo precisar distinguir cada tentativa.

### Identidade da atividade em cada SDK {#service-activity-identity}

Cada SDK entrega ao código de atividade a identidade da tarefa que ele
reivindicou. Mantenha o ID de execução ao longo das retentativas. Quando o
Server omitiu um campo, o SDK o informa como ausente; nunca o substitua por
um ID de tarefa, de tentativa ou de sessão. Esses valores são metadados
públicos, não prova de um lease, e não tornam um efeito externo
exactly-once. Os sistemas a jusante ainda precisam de APIs idempotentes,
chaves distintas para efeitos diferentes e uma forma de reconciliar
resultados.

| SDK | ID de execução | Workflow e execução proprietários | Guia |
| --- | --- | --- | --- |
| Go | `worker.ActivityInfoFromContext(ctx)` `.ExecutionID` | `.WorkflowID`, `.RunID` | [Atividades](../polyglot/go.md#activities) |
| PHP | `$context->activityExecutionId` | `$context->workflowId`, `$context->runId` | [Identidade lógica de execução da atividade](../polyglot/php.md#activity-identity) |
| Python | `activity.context().info.activity_execution_id` | `.workflow_id`, `.run_id` | [Identidade lógica de execução da atividade](../polyglot/python.md#activity-identity) |
| Rust | `ctx.activity_execution_id()` | `ctx.workflow_id()`, `ctx.run_id()` | [Identidade estável da atividade](../polyglot/rust.md#activity-identity) |
| TypeScript | `ctx.info.activityExecutionId` | `ctx.info.workflowId`, `ctx.info.runId` | [Atividades](../polyglot/typescript.md#activities) |

O SDK de TypeScript também fornece `ctx.info.idempotencyKey`, que permanece
o mesmo ao longo das retentativas e é `null` para uma atividade local. Cada
exemplo passa o ID de execução a uma API de pagamento como sua chave de
idempotência.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package payments

import (
	"context"
	"errors"

	"go.durable-workflow.com/sdk/worker"
)

type Charge struct {
	OrderID string
	Amount  int64
}

type Gateway interface {
	Charge(ctx context.Context, charge Charge, idempotencyKey string) (string, error)
}

func chargeCard(gateway Gateway) func(context.Context, Charge) (string, error) {
	return func(ctx context.Context, charge Charge) (string, error) {
		info, ok := worker.ActivityInfoFromContext(ctx)
		if !ok || info.ExecutionID == "" {
			return "", errors.New("activity execution ID is missing")
		}
		return gateway.Charge(ctx, charge, info.ExecutionID)
	}
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Activity;
use DurableWorkflow\Worker\ActivityContext;

final class PaymentActivities
{
    public function __construct(private readonly PaymentGateway $gateway)
    {
    }

    #[Activity('payments.charge')]
    public function charge(ActivityContext $context, string $orderId, int $amount): string
    {
        $key = $context->activityExecutionId
            ?? throw new \RuntimeException('activity execution ID is missing');

        return $this->gateway->charge($orderId, $amount, idempotencyKey: $key);
    }
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import activity

from .gateway import gateway


@activity.defn(name="payments.charge")
async def charge(order_id: str, amount: int) -> str:
    key = activity.context().info.activity_execution_id
    if key is None:
        raise RuntimeError("activity execution ID is missing")
    return await gateway.charge(order_id, amount, idempotency_key=key)
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{ActivityError, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_typed_activity_args(
        "payments.charge",
        |ctx, (order_id, amount): (String, u64)| async move {
            let key = ctx.activity_execution_id().ok_or_else(|| {
                ActivityError::new("MissingActivityIdentity", "activity execution ID is missing")
                    .non_retryable(true)
            })?;
            crate::gateway::charge(&order_id, amount, key).await
        },
    );
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="charge.ts"
import { implementActivity } from '@durable-workflow/sdk/worker';
import { defineActivity } from '@durable-workflow/sdk/workflow';

declare function chargeGateway(orderId: string, amount: number, idempotencyKey: string): Promise<string>;

export const charge = defineActivity<[orderId: string, amount: number], string>('payments.charge');

export const chargeActivity = implementActivity(charge, async (ctx, orderId, amount) => {
  return chargeGateway(orderId, amount, ctx.info.activityExecutionId);
});
```

</TabItem>
</Tabs>

## O que os desenvolvedores precisam tornar idempotente {#what-developers-must-make-idempotent}

Você **não** precisa tornar o replay de workflow idempotente. O SDK cuida do
replay reconstruindo o estado a partir do histórico confirmado.

Você **precisa** tornar os efeitos externos seguros para repetir,
incluindo:

- chamadas de pagamento ou de cobrança
- e-mails, mensagens de texto e webhooks
- gravações em outro banco de dados ou serviço
- criação ou upload de arquivos
- qualquer comando que crie ou altere estado fora do histórico do workflow

Abordagens comuns:

- Passe uma chave de idempotência para a API remota.
- Grave em um destino nomeado pelo workflow, como uma chave de objeto
  conhecida.
- Use um upsert ou uma transação com chave em um identificador durável.
- Torne a ação naturalmente repetível, para que a segunda chamada não mude
  nada.

## Orientações para operadores {#operator-guidance}

Ao diagnosticar uma execução no Waterline, na CLI ou nos logs do Server:

- Trate uma tentativa de atividade repetida após a expiração do lease como
  esperada quando a política de retentativa a permite, até que o resultado
  registrado da atividade mostre o contrário.
- Trate um `ActivityFailed` com `failure_reason: lease_expired` como um worker
  perdido e verifique se o efeito externo aconteceu.
- Trate uma conclusão ou falha atrasada recusada como uma corrida que o
  Server resolveu, não como prova de que o efeito remoto nunca aconteceu.
- Trate o replay de uma tarefa de workflow como recuperação, não como uma
  retentativa no nível do workflow.
- Trate a falta de workers compatíveis, leases travados ou reparos repetidos
  como sinais operacionais a investigar, não como motivo para esperar que o
  workflow execute efeitos colaterais de novo.

A distinção mais importante é entre **incerteza de transporte** e
**resultado durável**. O Server informa os dois, para que você possa
distingui-los.

## Guias relacionados {#related-guides}

- [Visão geral](./overview.md) apresenta a divisão entre workflow e
  atividade.
- [Restrições de workflow](./workflow-constraints.md) cobre as regras de
  autoria determinística.
- [Restrições de atividade](./activity-constraints.md) cobre a segurança de
  efeitos colaterais e técnicas de idempotência.
- [Falhas e recuperação](../failures-and-recovery.md) cobre retentativas,
  imposição de timeouts e reparo.
- [Modelo de execução de atividades](../features/activity-execution-model.md)
  explica como atividades enfileiradas, atividades locais, sessões de worker
  e execução sticky se encaixam.
- [Atividades locais](../features/local-activities.md) explica as tentativas
  de atividades locais, os heartbeats de tarefas de workflow, as
  retentativas e o replay a frio.
- [Execução sticky](../features/sticky-execution.md) explica os caches de
  replay sticky e por que o replay a frio continua sendo o fallback de
  corretude.
