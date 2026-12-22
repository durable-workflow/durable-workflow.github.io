---
sidebar_position: 15
title: Versionamento
description: Altere o código de workflow enquanto há execuções abertas, com marcadores de patch e de versão que o Durable Workflow Server registra, patches preparados, a verificação de uso de versões e argumentos de workflow e de atividade compatíveis, nos SDKs de Go, PHP, Python, Rust e TypeScript.
tags:
  - versioning
  - determinism
  - deployments
keywords:
  - versionamento de workflow
  - patched
  - getVersion
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Versionamento {#versioning}

Workflows podem ficar abertos por meses enquanto o código deles continua
mudando. Um worker faz o replay de cada execução a partir do histórico dela,
então o código novo precisa fazer as mesmas chamadas duráveis, na mesma
ordem, que o código que registrou esse histórico. Caso contrário, uma mudança
que adiciona, remove ou reordena uma atividade, um temporizador, um workflow
filho ou uma espera faria falhar o replay de todas as execuções que já
passaram desse ponto.

Um marcador de versão resolve isso. Na primeira vez que uma execução chega a
um ponto de mudança, ela registra qual ramificação seguiu. No replay, a
execução lê a escolha registrada em vez de decidir de novo, então as
execuções antigas mantêm o caminho antigo e as novas seguem o novo.

## O que o Server registra {#what-the-server-records}

Um ponto de mudança envia um comando `record_version_marker` com um
`change_id` e os valores inteiros `version`, `min_supported` e
`max_supported`. O Server recusa a conclusão da tarefa de workflow se o ID da
mudança estiver em branco ou se uma versão não for um inteiro. Caso
contrário, registra um evento `VersionMarkerRecorded`.

É o worker, e não o Server, que decide qual versão registrar e verifica o
replay contra ela:

- Uma execução que chega a um ponto de mudança pela primeira vez registra a
  versão suportada mais recente.
- Uma execução que registrou um marcador faz o replay com essa versão.
- Uma execução que passou pelo ponto de mudança antes de ele existir não tem
  marcador. Ela faz o replay com a versão padrão, `-1`, que seleciona a
  ramificação legada.
- Uma versão registrada fora do intervalo suportado pelo código faz falhar o
  replay dessa execução.

Mantenha um ID de mudança por mudança lógica e nunca o reutilize para uma
mudança diferente. Um marcador pertence à sua execução: uma execução iniciada
por continuar como novo começa sem marcadores.

## Aplique um patch a uma mudança {#patched}

`patched()` é a forma comum: registra a versão `1` para as execuções novas e
devolve true para elas, e devolve false para as execuções que passaram pelo
ponto de mudança antes de ele existir. Cada exemplo adiciona uma verificação
de fraude antes de um pedido ser cobrado.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID string
}

var (
	CheckFraud = dw.Activity[Order, bool]("orders.check-fraud")
	Charge     = dw.Activity[Order, string]("orders.charge")
)

func processOrder(ctx workflow.Context, order Order) (string, error) {
	if workflow.Patched(ctx, "orders.fraud-check") {
		if _, err := workflow.CallActivity(ctx, CheckFraud, order); err != nil {
			return "", err
		}
	}
	return workflow.CallActivity(ctx, Charge, order)
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class ProcessOrderWorkflow
{
    #[Workflow('orders.process')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        if ($context->patched('orders.fraud-check')) {
            $context->activity('orders.check-fraud', [$orderId]);
        }

        return $context->activity('orders.charge', [$orderId]);
    }
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="orders.process")
class ProcessOrder:
    def run(self, ctx, order_id):
        if (yield ctx.patched("orders.fraud-check")):
            yield ctx.schedule_activity("orders.check-fraud", [order_id])
        return (yield ctx.schedule_activity("orders.charge", [order_id]))
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("orders.process", |ctx, input| async move {
        let order_id = input.get(0).cloned().unwrap_or_default();
        if ctx.patched("orders.fraud-check")? {
            ctx.activity("orders.check-fraud", json!([order_id.clone()])).await?;
        }
        ctx.activity("orders.charge", json!([order_id])).await
    });
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="process-order.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const checkFraud = defineActivity<[orderId: string], boolean>('orders.check-fraud');
const charge = defineActivity<[orderId: string], string>('orders.charge');

export const processOrder = defineWorkflow('orders.process', async (ctx, orderId: string) => {
  if (await ctx.patched('orders.fraud-check')) {
    await ctx.activity(checkFraud, orderId);
  }
  return await ctx.activity(charge, orderId);
});
```

</TabItem>
</Tabs>

Uma execução mantém a primeira decisão tomada para um ID de mudança, então
chamadas posteriores com o mesmo ID nessa execução devolvem a mesma resposta.

## Intervalos de versões {#get-version}

Quando um ponto de mudança passa por várias versões, `getVersion()` recebe a
versão mais antiga e a mais recente que o código suporta e devolve a que deve
ser executada. As execuções novas registram a mais recente; as execuções sem
marcador recebem `-1`.

| SDK | Chamada |
| --- | --- |
| Go | `version, err := workflow.GetVersion(ctx, "orders.pricing", workflow.DefaultVersion, 2)` |
| PHP | `$version = $context->getVersion('orders.pricing', -1, 2);` |
| Python | `version = yield ctx.get_version("orders.pricing", -1, 2)` |
| Rust | `let version = ctx.get_version("orders.pricing", -1, 2)?;` |
| TypeScript | `const version = await ctx.getVersion('orders.pricing', DEFAULT_VERSION, 2);` |

Ramifique com base no valor devolvido e mantenha uma ramificação para cada
versão entre o mínimo e o máximo. Para adicionar uma versão, aumente o máximo
e adicione a ramificação dela. Para remover a ramificação mais antiga,
aumente o mínimo, depois que a
[verificação de uso de versões](#check-version-usage) mostrar que nenhuma
execução aberta ainda precisa dela. Uma execução cuja versão registrada fique
abaixo do novo mínimo passa então a falhar no replay.

## Remova a ramificação legada {#deprecate-patch}

Quando nenhuma execução aberta puder mais seguir a ramificação legada,
exclua-a e substitua a chamada `patched()` por `deprecatePatch()` na mesma
posição. A chamada mantém o marcador no lugar para as execuções que o
registraram, e as execuções novas continuam a registrá-lo, então os
históricos dos dois lados da limpeza fazem o replay. Remova a própria chamada
quando nenhuma execução aberta tiver esse marcador.

| SDK | Chamada |
| --- | --- |
| Go | `workflow.DeprecatePatch(ctx, "orders.fraud-check")` |
| PHP | `$context->deprecatePatch('orders.fraud-check');` |
| Python | `yield ctx.deprecate_patch("orders.fraud-check")` |
| Rust | `ctx.deprecate_patch("orders.fraud-check")?;` |
| TypeScript | `await ctx.deprecatePatch('orders.fraud-check');` |

## Quando uma execução não consegue seguir o código novo {#blocked-run}

Uma execução para quando um worker não consegue fazer o replay dela com o código
que tem. Ela mantém o histórico, mas não continua sozinha, nem mesmo depois que
você volta ao código antigo. O Waterline mostra "Replay blocked" e o lugar no
código.

1. Implante um código que consiga fazer o replay da execução: o código antigo, ou
   o novo com uma chamada a `patched()`.
2. Execute `dw workflow:repair <workflow-id>` para cada execução bloqueada. O
   Server 3.74.0 não consegue fazer isso com uma execução que espera com um
   limite de tempo. Nessa versão, envie o sinal dela outra vez.

Faça isso antes que termine o limite de tempo de uma espera. Depois disso, o
workflow segue o caminho de tempo esgotado, mesmo que o sinal tenha chegado a
tempo enquanto a execução estava bloqueada.

## Patches preparados para implantações graduais {#staged-patches}

Durante uma implantação gradual, workers antigos e novos consultam a mesma
fila. Com uma chamada `patched()` simples, o primeiro worker novo registra a
nova ramificação, e um worker antigo que assuma a próxima tarefa da execução
não consegue fazer o replay dela. Um patch preparado fecha essa janela: os
workers declaram os IDs de mudança cujo replay conseguem fazer, as novas
decisões mantêm a ramificação legada até que um operador ative a mudança, e
um worker que não consegue fazer o replay de um patch registrado passa a
tarefa para outro que consiga.

Os patches preparados exigem o Native Server 3.37.0 ou posterior com
`DW_WORKFLOW_TURN_ENROLLMENT=true` e workers no protocolo 1.24. Os workers de
Go, PHP, Python, Rust e TypeScript (0.4.0 e posteriores) declaram os IDs de
patch suportados. [Patches preparados](../polyglot/staged-patches.md) aborda o
ciclo de vida (preparar, implantar, ativar, descontinuar e remover), o
rollback e exemplos.

## Verifique as execuções abertas antes de aposentar uma ramificação {#check-version-usage}

Antes de aumentar uma versão mínima ou excluir uma ramificação legada de
`patched()`, encontre as execuções abertas que ainda dependem dela. Consulte
um tipo de workflow, um ID de mudança e a versão mínima que você quer manter.
Para um ponto de mudança de `patched()`, use o mínimo `1`.

Cada execução aberta cai em um de três estados:

- **legacy:** registrou uma versão abaixo do mínimo, então faria o replay
  pela ramificação que você quer remover.
- **current:** registrou uma versão igual ou acima do mínimo.
- **unknown:** não registrou nenhum marcador para esse ID de mudança
  (`marker_absent`), ou o histórico dela está indisponível
  (`history_unavailable`) ou é inválido (`history_invalid`).

Uma execução que começou antes de o ponto de mudança existir faz o replay da
ramificação legada sem registrar um marcador, então aparece como
**unknown**, não como legacy. Uma execução que ainda não chegou ao ponto de
mudança também é unknown e ainda pode registrar a versão legada. Aposente uma
ramificação somente quando **legacy e unknown forem ambos zero**, depois de
ter interrompido os novos inícios que ainda poderiam seguir o caminho antigo.

As contagens abrangem todas as execuções abertas, antes de qualquer filtro de
estado ou limite de página, e não incluem execuções encerradas. A resposta é
a mesma independentemente do SDK que registrou os marcadores. Os resultados
são paginados por ID de execução; reinicie a consulta depois de mudar
qualquer coisa.

| Onde | Como |
| --- | --- |
| Waterline | A página **Version usage**. |
| CLI | `dw workflow:version-usage <workflow-type> <change-id> --min-version=N`, com `--state`, `--limit`, `--namespace` e `--json`. |
| API do Server | `GET /api/workflow-version-usage` no Server 3.12.0 ou posterior, que anuncia `capabilities.workflow_version_usage`. |
| Go | `c.WorkflowVersionUsage(ctx, client.VersionUsageOptions{WorkflowType: "orders.process", ChangeID: "orders.fraud-check", MinVersion: 1})` |
| PHP | `$client->workflowVersionUsage('orders.process', 'orders.fraud-check', 1)` |
| Python | `await client.workflow_version_usage("orders.process", "orders.fraud-check", 1)`, a partir da 2.56.0 |
| Rust | `client.workflow_version_usage(VersionUsageOptions::new("orders.process", "orders.fraud-check", 1)).await?`, a partir da 6.8.0 |
| TypeScript | Nenhum método de cliente; use a CLI ou a API do Server. |

Um Server mais antigo informa que a verificação está indisponível; ele nunca
devolve um resultado vazio. A verificação é uma observação ao vivo, não uma
barreira de implantação.

## Replay antes de trocar builds {#replay-before-changing-builds}

Antes de promover um novo build, faça o replay de históricos representativos
de execuções abertas e encerradas recentemente contra o código exato dele.
Antes de um rollback, faça o replay de históricos escritos pelo build mais
novo contra o mais antigo. Siga a
[etapa de testes de replay](../testing.md#replay-before-deployment). Uma
coorte de builds compatível ou uma impressão digital de definição não prova
compatibilidade de replay.

[Rollout de build ID de workers](../polyglot/worker-build-id-rollout.md)
aborda coortes de builds, promoção, drenagem e a passagem de uma cadeia de
longa duração para um novo build na sua próxima
[continuação como novo](./continue-as-new.md#continue-on-a-promoted-build).

## Evolução dos argumentos de entrada registrados {#evolving-recorded-entry-arguments}

Uma execução mantém os argumentos registrados quando começou, e uma
implantação não os reescreve. No replay, o worker vincula esses valores
registrados ao ponto de entrada atual do workflow **antes que qualquer código
de workflow seja executado**, então uma ramificação de `patched()` dentro do
corpo não consegue salvar uma assinatura incompatível.

| Mudança na entrada | Efeito sobre uma execução registrada com `[7]` |
| --- | --- |
| Adicionar um argumento final opcional com valor padrão | O argumento antigo continua sendo vinculado; o novo recebe seu valor padrão. |
| Adicionar um argumento final obrigatório | A execução antiga não tem valor para ele. |
| Inserir, remover ou reordenar argumentos iniciais | Os valores registrados vão para o parâmetro errado. |
| Mudar o tipo de um argumento, por exemplo de inteiro para string | O inteiro registrado não se torna uma string. |
| Em Rust, adicionar um campo obrigatório ao tipo de entrada | A entrada registrada não é decodificada. Em vez disso, adicione um campo opcional ou um com valor padrão do Serde. |

Prefira um argumento final opcional e aditivo, ou um novo tipo de workflow
para um contrato de entrada diferente. Teste as entradas armazenadas de
execuções reais contra a nova definição, incluindo um replay a frio após uma
espera durável.

[Altere a entrada do workflow com segurança](./changing-workflow-input.md) traz um exemplo completo
com um teste de replay para cada SDK.

### Proteção de entrada dos SDKs de serviço {#service-sdk-entry-safeguard}

Os SDKs de PHP, Python e Rust verificam os argumentos de entrada registrados
antes que o código de workflow seja executado. Uma entrada incompatível faz
falhar a **tarefa de workflow** com
`failure_reason: workflow_entry_arguments_mismatch`; o worker não envia
`fail_workflow`, então a **execução** continua aberta com a entrada, o
histórico, o build fixado e os prazos inalterados. PHP verifica os argumentos
posicionais obrigatórios e os tipos declarados. Python verifica a aridade e
os valores padrão; as anotações não são impostas. Os adaptadores tipados de
Rust verificam se a entrada é decodificada. Os SDKs de Go e TypeScript não
informam esse motivo.

Inspecione `latest_workflow_task_failure.reason` na resposta de depuração da
execução, restaure um código que aceite a entrada original e depois siga
[Recusa de entrada de serviço e recuperação](../failures-and-recovery.md#service-entry-recovery).
Não substitua a entrada, não altere o histórico nem redefina um prazo. Um
código de aplicação que é vinculado com sucesso e depois lança uma exceção
ainda faz a execução falhar normalmente. O roteamento seguro de workers
substitutos também usa a
[capacidade de worker de validação de entrada](../polyglot/worker-compatibility-routing.md#definition-fingerprint-evolution).

## Evoluir argumentos e resultados de atividades {#evolving-activity-arguments-and-results}

Uma atividade tem dois contratos armazenados: os argumentos registrados
quando foi agendada e o resultado registrado quando foi concluída. Uma
implantação não migra nenhum dos dois. Uma tentativa ou retentativa pendente
recebe os argumentos originais e é executada no worker que a assumir,
possivelmente um que esteja no build mais antigo. No replay, o código de
workflow recebe o resultado registrado sem executar a atividade de novo.
Corresponder o tipo e a posição da atividade não é uma verificação de
schema, então uma mudança no formato do payload pode fazer o código de
aplicação falhar sem um erro de replay.

### Adicionar entrada opcional {#additive-activity-input}

Mantenha os argumentos posicionais existentes e o significado deles, e
adicione a nova entrada como um argumento final opcional com valor padrão
(PHP, Python, TypeScript) ou como um campo opcional da struct de entrada (Go,
Rust). Um valor padrão preenche um valor ausente; ele não converte um valor
registrado incompatível nem conserta um argumento reordenado. Mantenha a
atividade idempotente: uma retentativa pode ser executada após a
implantação.

### Ler resultados antigos com um valor de fallback {#additive-activity-result}

Quando um novo resultado adiciona um campo, o código de workflow ainda
precisa aceitar os resultados registrados mais antigos que não o têm. Leia o
campo com um fallback que preserve o significado de negócio antigo, como uma
moeda padrão, e mantenha o fallback para todo histórico que ainda possa
passar por replay, incluindo consultas. Implante leitores compatíveis antes
dos escritores que emitem o novo formato.

### Usar um novo tipo para um contrato diferente {#incompatible-activity-contract}

Para um campo renomeado, uma representação diferente ou um significado
alterado, mantenha o tipo de atividade antigo registrado e adicione um novo.
Coloque a troca atrás de `patched()` na chamada de agendamento, para que os
históricos antigos mantenham a atividade antiga e as execuções novas agendem
o novo tipo. Uma ramificação dentro da atividade não consegue corrigir
argumentos que falham antes de o corpo dela ser executado, e um marcador não
reescreve resultados que já estão no histórico.

Teste as duas fronteiras de implantação contra os pacotes reais: agende com
o código antigo e execute a atividade com o código novo; depois, conclua com
o código de atividade antigo e faça o replay com o código de workflow novo.
Revise também a
[receita de evolução do payload de sinais](./signals.md#evolve-a-signal-payload).

Se você executa workflows com a biblioteca Laravel embarcada, consulte
[Migre uma aplicação Laravel para o modo de serviço](/docs/laravel-adoption/).
