---
title: Cancelamento cooperativo
description: Solicite limpeza com prazo limitado em um workflow, seus filhos e suas atividades.
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Cancelamento cooperativo {#cooperative-cancellation}

O cancelamento cooperativo exige workers que habilitem explicitamente a
cooperação. Verifique a descoberta do runtime e o suporte a capacidades do SDK
antes de usá-lo.

## Solicitar limpeza {#request-cleanup}

Use `requestCancellation()` no SDK PHP, `request_cancellation()` em Python ou
Rust, ou a rota `request-cancellation` do Server. A execução permanece ativa
enquanto o código do workflow trata a solicitação e realiza a limpeza. Uma
limpeza bem-sucedida encerra a execução como `Cancelled`.

```http
POST /api/workflows/{workflowId}/runs/{runId}/request-cancellation
X-Durable-Workflow-Control-Plane-Version: 2
Authorization: Bearer <operator-token>
X-Namespace: <namespace>
Content-Type: application/json

{"reason":"Order withdrawn","cleanup_timeout_seconds":300}
```

A execução selecionada ainda deve ser a atual. A primeira solicitação aceita
retorna HTTP 202. Uma duplicata retorna HTTP 200 com a identidade e o prazo da
solicitação original. Alterar o timeout em uma duplicata não amplia o
orçamento de limpeza.

O contexto imutável de cancelamento expõe os IDs da solicitação e da raiz, o
motivo, o solicitante, a origem, o horário da solicitação original, o prazo e a
linhagem ordenada. O código do workflow o recebe no ponto de entrega registrado.
Chamadas concluídas anteriormente são reproduzidas normalmente. Os auxiliares
determinísticos `deadline()` e `remaining()` permitem que a limpeza tome as
mesmas decisões após uma reinicialização.

O `cancel()` existente fecha uma execução imediatamente e não retoma a limpeza
do workflow. `terminate()` também a fecha imediatamente, com resultado
`Terminated`.

## Dar tempo suficiente à limpeza {#cleanup-time}

O tempo conta a partir da solicitação. O padrão do Server é de 600 segundos. Se
você definir o seu, escolha bem mais de 60, como no exemplo acima. Em algumas
versões dos SDKs, um tempo menor pode fazer você perder toda a limpeza:

| Versão do SDK | 60 segundos ou menos | Mais de 60 segundos |
| --- | --- | --- |
| Go v1.21.2 | A limpeza pode ser perdida | A limpeza pode começar com cerca de 60 segundos de atraso |
| PHP 3.63.3 | A limpeza pode ser perdida | Não medido |
| Python 2.56.4 | A limpeza pode ser perdida | A limpeza também pode ser perdida |
| TypeScript 0.4.5 a 0.4.7 | A limpeza pode ser perdida | A limpeza pode começar com cerca de 60 segundos de atraso |
| TypeScript 0.1.1, 0.2.0 e 0.4.4 | A limpeza pode ser perdida | A limpeza também pode ser perdida |

Esses resultados foram medidos com o Server 3.74.0. O Go v1.21.3, o PHP 3.64.0, o
Python 2.56.5, o Rust 6.9.2 e o TypeScript 0.4.8 fazem a limpeza em poucos segundos. As outras versões não
foram medidas.

Isso acontece quando a solicitação chega enquanto uma tarefa de workflow está em
execução e a tarefa termina na espera de um sinal, de uma condição, de um
workflow filho, de um grupo ou de uma seleção. Uma tarefa que termina na espera
de uma atividade ou de um temporizador não é afetada. O Server recusa a tarefa
para poder entregar primeiro o cancelamento. Essas versões não devolvem
corretamente a tarefa recusada. Nas versões em que a limpeza só começa com
atraso, a execução recebe a próxima tarefa quando o lease termina, após 60
segundos. Nas outras, ela não recebe mais nenhuma, ou cada uma falha de novo.
Com o PHP 3.64.0, o Python 2.56.5 e o Rust 6.9.2, a limpeza é interrompida após o primeiro passo
se a tarefa recusada terminou na espera de um grupo ou de uma seleção.

A [limpeza acionada pelo prazo](../features/timeouts.md#timeout-cleanup) com uma reserva
curta pode ser perdida da mesma forma.

Para encontrar as execuções que perderam a limpeza, procure execuções fechadas que
tenham um evento `CooperativeCancellationRequested` e nenhum
`CooperativeCancellationDelivered`.

## O que a limpeza pode usar {#cleanup-steps}

A limpeza de uma execução cancelada só pode usar alguns passos. O Server 3.75.0
aceita mais deles do que as versões anteriores:

| Passo na limpeza de uma execução cancelada | Server 3.75.0 | Server 3.74.0 e anteriores |
| --- | --- | --- |
| Atividade, atividade local, temporizador, efeito colateral | Funciona | Funciona |
| Esperar um workflow filho iniciado antes da solicitação e que não é cancelado com a execução | Funciona | Funciona |
| Memo, atributos de busca, marcador de versão, sinal para outro workflow | Funciona | Recusado |
| Novo escopo de cancelamento, mesmo protegido | Funciona até chegar o cancelamento da própria execução, por exemplo na [limpeza depois de um escopo](#cleanup-around-scope) | Recusado |
| Novo workflow filho | Recusado | Recusado |
| Grupo paralelo ou seleção, por exemplo uma atividade disputando com um temporizador | Recusado | Recusado |
| Espera de uma condição ou de um sinal | Recusado | Recusado |

**Um passo recusado faz perder o restante da limpeza.** O Server recusa todas as
tentativas da tarefa de workflow, então nenhum passo posterior é executado.
Quando o tempo de limpeza se esgota, ele fecha a execução como `cancelled` com o
resultado de limpeza `deadline_expired`.

Para evitar isso:

- **Execute os passos um após o outro.** Se o seu SDK consegue iniciar uma
  atividade sem esperar por ela, inicie várias e depois espere por cada uma. Elas
  são executadas ao mesmo tempo sem um grupo.
- **Defina um timeout para a atividade** em vez de colocá-la em disputa com um
  temporizador.
- **Cancele um escopo em vez da execução** se a limpeza precisar de mais. Depois
  do cancelamento de um [escopo](#cancellation-scopes), todos esses passos
  funcionam. Faça o trabalho em um escopo e cancele-o a partir de um handler de
  sinal ou de atualização. A execução então é fechada como concluída, não como
  cancelada, a menos que o workflow a faça falhar.

Os mesmos passos podem aparecer entre a solicitação e a próxima espera do
workflow. O Server 3.75.0 os aceita ali. No 3.74.0 e em versões anteriores, memo,
atributos de busca, marcador de versão, um sinal para outro workflow e um novo
escopo são recusados ali, e o workflow nunca recebe o cancelamento. Para abrir um
escopo ali, você também precisa do Go 1.21.3, do Rust 6.9.3 ou do TypeScript
0.4.5, ou de uma versão posterior. PHP e Python não precisam de atualização para
isso.

## Fazer a limpeza em torno de um escopo {#cleanup-around-scope}

Se uma execução é cancelada enquanto o workflow espera dentro de um [escopo de
cancelamento](#cancellation-scopes), chegam dois cancelamentos. A espera dentro
do escopo recebe o cancelamento do escopo. O próximo passo fora do escopo recebe
o da própria execução. Por isso, em todos os SDKs, uma chamada de limpeza comum
depois do escopo é interrompida antes de começar. Se esse erro não for
capturado, o restante da limpeza não é executado. Mesmo assim, a execução é
fechada com o resultado de limpeza `completed`.

Retenha o segundo cancelamento enquanto faz a limpeza. Cada exemplo libera o
estoque reservado quando o envio é cancelado:

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package shipping

import (
	"errors"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID string
}

var (
	ShipOrder    = dw.Activity[Order, string]("orders.ship")
	ReleaseStock = dw.Activity[Order, string]("inventory.release")
)

func shipOrder(ctx workflow.Context, order Order) (string, error) {
	var shipment string
	err := workflow.WithCancellationScope(ctx, workflow.CancellationScopeOptions{}, func(ctx workflow.Context, _ *workflow.CancellationScope) error {
		var err error
		shipment, err = workflow.CallActivity(ctx, ShipOrder, order)
		return err
	})
	var cancelled *workflow.CancellationError
	if errors.As(err, &cancelled) {
		_, cleanupErr := workflow.CallActivity(ctx, ReleaseStock, order)
		var second *workflow.CancellationError
		if errors.As(cleanupErr, &second) && second.ScopeID == "" {
			// The run's own cancellation arrived before the call started. Make it again.
			_, cleanupErr = workflow.CallActivity(ctx, ReleaseStock, order)
		}
		return "", errors.Join(err, cleanupErr)
	}
	return shipment, err
}
```

O SDK Go não consegue reter o segundo cancelamento. Repita a primeira chamada de
limpeza se ela retornar um `*workflow.CancellationError` com o `ScopeID` vazio.
Os passos seguintes são executados normalmente.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Exception\WorkflowCancelled;
use DurableWorkflow\Worker\WorkflowContext;

final class ShipOrderWorkflow
{
    #[Workflow('orders.ship-order')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        try {
            return $context->cancellationScope(
                static fn (): string => $context->activity('orders.ship', [$orderId]),
            );
        } catch (WorkflowCancelled $request) {
            $context->cancellationShield(
                static fn () => $context->activity('inventory.release', [$orderId]),
            );

            throw $request;
        }
    }
}
```

Crie o worker com `enableCooperativeCancellation: true` e execute pelo menos
dois processos de worker. Um processo de worker PHP executa uma tarefa por vez,
então um único processo não consegue começar a limpeza antes que a atividade
termine.

Um worker que é parado, por exemplo em uma implantação, termina primeiro a atividade em execução.
Um segundo sinal a interrompe imediatamente, assim como o limite
`shutdownTimeoutSeconds`. Essa tentativa conta então como falha, portanto dê às atividades uma
política de retentativa e garanta que possam ser repetidas sem risco.

Não use atividades locais e escopos de cancelamento no mesmo workflow PHP. A
execução fica travada, e a atividade local pode ser executada várias vezes. Use uma atividade
normal no lugar.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow
from durable_workflow.errors import WorkflowCancelled


@workflow.defn(name="orders.ship-order")
class ShipOrder:
    def run(self, ctx, order_id):
        def ship():
            return (yield ctx.schedule_activity("orders.ship", [order_id]))

        try:
            return (yield from ctx.cancellation_scope(ship))
        except WorkflowCancelled:
            with ctx.cancellation_shield():
                yield ctx.schedule_activity("inventory.release", [order_id])
            raise
```

Crie o worker com `capabilities=["cooperative_cancellation"]`.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Error, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("orders.ship-order", |ctx, input| async move {
        let order_id = input.get(0).cloned().unwrap_or_default();
        let shipped = ctx
            .cancellation_scope(false, |scope| {
                let order_id = order_id.clone();
                async move { scope.activity("orders.ship", json!([order_id])).await }
            })
            .await;
        match shipped {
            Err(error @ Error::CancellationScopeRequested(_)) => {
                let _shield = ctx.cancellation_shield()?;
                ctx.activity("inventory.release", json!([order_id])).await?;
                Err(error)
            }
            other => other,
        }
    });
}
```

Construa o worker com `.cooperative_cancellation(true)` e mantenha o guard do
escudo vivo durante as chamadas de limpeza.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="ship-order-scope.ts"
import { CancelledError, defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const ship = defineActivity<[orderId: string], string>('orders.ship');
const releaseStock = defineActivity<[orderId: string], string>('inventory.release');

export const shipOrder = defineWorkflow('orders.ship-order', async (ctx, orderId: string) => {
  try {
    return await ctx.cancellationScope((scope) => scope.activity(ship, orderId));
  } catch (error) {
    if (error instanceof CancelledError) {
      await ctx.cancellationShield(() => ctx.activity(releaseStock, orderId));
    }
    throw error;
  }
});
```

`cancellationShield()` exige o TypeScript 0.5.0 ou posterior. Com a versão 0.4.8 ou
0.4.9, faça a limpeza com uma [saga](../features/sagas.md) em vez disso. Com as
versões 0.4.5 a 0.4.7, uma execução cancelada dentro de um escopo pode ficar travada até que
seu tempo de limpeza se esgote.

</TabItem>
</Tabs>

## Escolher políticas das operações {#choose-operation-policies}

| Política | Workflow filho | Atividade remota | Atividade local |
| --- | --- | --- | --- |
| TryCancel | Solicita limpeza do filho e continua a limpeza do pai | Solicita a parada do callback e continua a limpeza do workflow | Para o callback supervisionado e continua a limpeza |
| WaitCancellationCompleted | Aguarda o resultado terminal registrado do filho | Aguarda o recibo durável de parada do callback original | Aguarda o recibo durável de parada do callback original |
| Abandon | Deixa o filho independente | Deixa a atividade independente sob seu timeout total finito original | Rejeitada antes da admissão |

O encerramento do pai tem uma política separada. `RequestCancellation` envia
uma solicitação cooperativa com a linhagem de cancelamento original e o prazo
limitado. `RequestCancel` mantém seu comportamento legado de cancelamento
imediato.

Cada filho cooperante herda a identidade da solicitação raiz e o orçamento de
limpeza. Um filho pode receber um prazo menor, mas não pode ampliar esse
orçamento. Uma operação abandonada tem vida útil independente e fica fora dessa
espera pela limpeza.

## Supervisão e recuperação {#supervision-and-recovery}

Workers cooperativos observam o cancelamento independentemente dos heartbeats
das atividades da aplicação. PHP usa processos de callback supervisionados.
Python supervisiona callbacks assíncronos e síncronos. Rust supervisiona
futures de callbacks assíncronos. Trabalho desacoplado e serviços downstream
precisam de seu próprio comportamento de cancelamento e idempotência.

A limpeza pode usar um escudo de cancelamento para executar atividades
duráveis e temporizadores; consulte
[o que a limpeza pode usar](#cleanup-steps). O escudo preserva o prazo
original. Se um worker morrer, seu substituto reproduz o mesmo ponto de entrega
e as chamadas de limpeza concluídas antes de retomar. A expiração ou a
terminação revoga a autoridade de execução restante.

A compensação de sagas nos SDKs de PHP, Python, Rust e TypeScript é executada
automaticamente sob um escudo.

Uma tentativa antiga de atividade não pode publicar um resultado depois de ser
isolada por fencing. Efeitos externos já aceitos ainda precisam de idempotência
ou reconciliação na aplicação.

## Escopos de cancelamento {#cancellation-scopes}

Um escopo de cancelamento agrupa atividades, temporizadores e workflows filhos
para que o código do workflow possa cancelá-los juntos enquanto a execução
continua. Escopos exigem um worker cooperativo e um Server que anuncie
`server_capabilities.cancellation_scopes` na versão 1: Native Server
3.58.0 e posteriores. Os SDKs leem a capacidade quando o worker se
registra.

:::warning Configure primeiro todos os workers da fila

Antes de implantar um workflow com escopos de cancelamento, dê a todos os workers
da fila de tarefas dele a mesma configuração, com o cancelamento cooperativo
ativado. Um worker que não consegue executar escopos faz falhar a tarefa que abre
um e registra o motivo no log. O Server tenta a tarefa de novo, e a execução
continua quando um worker que consegue executar escopos a pega.

Isso exige Go v1.22.0, PHP 3.65.2, Python 2.57.0, Rust 6.10.0 ou TypeScript 0.5.2,
ou versões posteriores. Em versões anteriores de Go, PHP, Python e Rust, o
workflow recebe um erro ali, embora nada tenha falhado. Uma saga executa então sua
compensação, e um tratador de erros segue seu caminho de erro.

:::

| | Go | PHP | Python | Rust |
| --- | --- | --- | --- | --- |
| Abrir um escopo | `workflow.WithCancellationScope(ctx, opts, body)` | `$context->cancellationScope($body)` | `yield from ctx.cancellation_scope(body)` | `ctx.cancellation_scope(shield_parent, body)` ou `ctx.open_cancellation_scope(shield_parent)` |
| Cancelá-lo | `scope.Cancel(ctx, workflow.ScopeCancelOptions{Reason: reason})` | `$scope->cancel($reason)` | `yield scope.cancel(reason)` | `scope.cancel(Some(reason))?` |
| Protegê-lo | `workflow.CancellationScopeOptions{Shielded: true}` | `shieldParent: true` | `shield_parent=True` | `shield_parent: true` |
| A chamada em espera recebe | `*workflow.CancellationError` com `ScopeID` definido | `WorkflowCancelled` com um `ScopedCancellationContext` | `CancellationScopeCancelled` | `Error::CancellationScopeRequested` |

- Atividades, temporizadores e workflows filhos iniciados no escopo são seus
  membros. Cancelar o escopo registra um comando `request_scope_cancellation`
  quando a tarefa de workflow é concluída. Nada é lançado nesse momento. Um
  timeout de limpeza opcional vai de 1 segundo a 1 hora, com 30 segundos por
  padrão.
- Em uma tarefa de workflow posterior, a chamada de escopo que o workflow está
  aguardando recebe o cancelamento. O Server isola por fencing as atividades e
  os temporizadores do escopo e pede que cada workflow filho seja cancelado sob
  sua política de cancelamento. Um filho com `WaitCancellationCompleted` retém
  a entrega até ser encerrado. Capture o cancelamento do escopo para continuar
  depois do escopo.
- O histórico registra a solicitação e sua entrega, então o replay lança o
  cancelamento na mesma chamada.
- Escopos podem ser aninhados. Cancelar um escopo alcança seus escopos internos
  não protegidos. Um escopo protegido não é alcançado nem pelo cancelamento do
  escopo pai nem pelo cancelamento da execução, então seus membros são
  executados até a conclusão.
- Depois que o cancelamento de um escopo é entregue, nenhum passo novo começa
  nele. Cada passo seguinte ali recebe imediatamente o mesmo cancelamento. Um
  passo protegido ainda é executado: ele pertence ao escopo envolvente mais
  próximo que não esteja cancelado, ou à execução. Por isso, faça a limpeza depois
  do escopo ou dentro de uma proteção. Isso exige Go v1.22.0, PHP 3.65.2, Python
  2.57.0, Rust 6.10.0 ou TypeScript 0.5.3, ou versões posteriores. Em versões
  anteriores de Go, PHP, Python e Rust, um passo assim pode deixar a execução
  travada.
- Um laço que ignora o cancelamento e continua iniciando passos no escopo faz sua
  tarefa de workflow falhar depois de 1.000 deles. O erro informa o escopo.
- O cancelamento da execução ainda alcança todo escopo não protegido. No Server
  3.75.0, um escopo também pode ser aberto depois que o cancelamento de uma
  execução é solicitado, até o workflow recebê-lo. Se o escopo não for protegido,
  ele assume a solicitação imediatamente. Em Servers anteriores, nenhum novo
  escopo é aberto depois da solicitação.
- Escopos pertencem a uma única execução: uma execução continuada começa sem
  nenhum.
- No Native 3.67.0 e posteriores, uma atividade dentro de um escopo pode usar
  `Abandon` no Go 1.17.0, no PHP 3.62.0, no Python 2.54.0 e no Rust 6.6.0, quando o Server
  lista `abandon` em
  `cancellation_scopes.activity_cancellation_policies`. O cancelamento do escopo
  deixa a atividade em execução até que ela termine ou que seu timeout
  schedule-to-close expire, e seu resultado é registrado normalmente. Uma espera
  posterior por ela retorna esse resultado somente se o histórico o tiver
  registrado antes da entrega do cancelamento do escopo.
- No Native 3.63.0 e posteriores, esperas de sinal e de condição entram em um
  escopo com o Go 1.14.0, o PHP 3.60.0, o Python 2.51.0 e o Rust 6.4.0. O PHP e
  o Python não têm uma espera de sinal própria, então neles só as esperas de
  condição entram. Workflows PHP aguardam sinais por meio de condições sobre
  `signals()`. O Go 1.13.0 também executa atividades locais em um escopo, pelo
  caminho preparado do Native. Cada SDK documenta seu próprio suporte.
- Um handler de atualização pode cancelar o escopo em que o workflow está
  aguardando: em Go com `workflow.CurrentCancellationScope(ctx).Cancel`, em PHP
  3.59.0 e posteriores com `QueryContext::requestScopeCancellation()`, em
  Python 2.53.0 e posteriores com `ctx.request_scope_cancellation()`, e em
  Rust 6.3.0 e posteriores com `QueryContext::request_scope_cancellation`.

Contra um Server sem a capacidade, abrir um escopo falha com
`cancellation_scope_execution_not_supported` e nada é registrado. A tarefa de
workflow falha com esse erro, e o código do workflow não o recebe. Em versões
anteriores a Go v1.22.0, PHP 3.65.2, Python 2.57.0 e Rust 6.10.0, ele o recebe.

Cada SDK documenta seus próprios limites. Em Go, os membros de um escopo são
executados um de cada vez, e `Parallel`, `All` e `Select` são recusados dentro
de um escopo. Em PHP, o Server decide quais membros uma seleção pode combinar e
os lista em `selection_member_pairs`. O PHP 3.62.0 no Native 3.67.0 e
posteriores também combina um temporizador com um workflow filho, um grupo de
filhos ou uma espera de condição. Em Python, uma seleção dentro de um escopo
combina uma atividade
com um temporizador, ou um workflow filho com uma espera de condição. O Python
2.54.0 no Native 3.67.0 e posteriores também combina um temporizador com um
workflow filho, um grupo de filhos ou uma espera de condição. Antes do Native
3.63.0, uma espera de condição precisa ser feita antes de o escopo ser aberto, e
o handle de um membro da seleção não recebe o cancelamento. Em Rust, como em
PHP, o Server decide quais membros uma seleção pode combinar. O Rust 6.6.0 no
Native 3.67.0 e posteriores também combina um temporizador com um workflow filho,
um grupo de filhos ou uma espera de condição. Consulte o
[guia de Go](/docs/polyglot/go#cancellation-scopes), os sites dos SDKs
[PHP](https://php.durable-workflow.com/),
[Python](https://python.durable-workflow.com/) e
[Rust](https://rust.durable-workflow.com/) e o README de cada SDK.

## Inspecionar a cascata {#inspect-the-cascade}

Os diagnósticos da execução expõem `cancellation_cascade`, incluindo a
solicitação raiz, execuções participantes, tentativas de atividades, políticas,
recibos de parada, prazos e resultados da limpeza. A CLI e o Waterline
apresentam a mesma visualização.

O ciclo de vida distingue `requested`, `delivered`, `cleaning_up`, `cancelled`,
`deadline_expired` e `terminated`. Uma visualização incompleta identifica o que
não pode ser verificado, em vez de tratar um recibo ausente como prova de
sucesso.

Uma solicitação contra uma reserva ativa de worker incompatível retorna uma
recusa explícita de capacidade sem registrar um cancelamento parcial.
Atualizar um registro não atualiza uma reserva já emitida.

## Limite do release {#release-boundary}

Solicitações para a execução inteira, políticas de filhos e atividades,
limpeza protegida com prazo limitado, recuperação e inspeção da cascata compõem
o release suportado.

[Escopos de cancelamento](#cancellation-scopes) exigem o Native Server
3.58.0 ou posterior e um release do SDK que os inclua: Go v1.7.0, PHP 3.58.0,
Python 2.50.0 ou Rust 6.1.0 e posteriores.

Consulte a [especificação do protocolo de workers](/platform-protocol-specs/worker-protocol-api.openapi.yaml)
para os formatos exatos de solicitações, recibos e capacidades. Guias de autoria
específicos de cada linguagem estão no [guia de Go](/docs/polyglot/go) e nos
sites dos SDKs
[PHP](https://php.durable-workflow.com/),
[Python](https://python.durable-workflow.com/) e
[Rust](https://rust.durable-workflow.com/).
