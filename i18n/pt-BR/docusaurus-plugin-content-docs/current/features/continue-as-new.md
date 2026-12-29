---
sidebar_position: 14
title: Continuar como novo
description: Encerre uma execução de workflow de longa duração e inicie uma nova execução do mesmo workflow com novos argumentos, veja o que o Durable Workflow Server transfere e como acompanhar o orçamento de histórico nos SDKs de Go, PHP, Python, Rust e TypeScript.
tags:
  - continue-as-new
  - history
  - message-streams
  - workflows
keywords:
  - continuar como novo
  - workflow de longa duração
  - tamanho do histórico do workflow
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Continuar como novo {#continue-as-new}

Cada atividade, temporizador, sinal e atualização acrescenta eventos ao
histórico de uma execução, e um worker faz o replay do histórico inteiro a
cada tarefa de workflow. Um workflow que fica em loop por semanas, ou que
processa um fluxo ilimitado de mensagens, deve, portanto, encerrar sua
execução de tempos em tempos e continuar em uma nova execução com um
histórico novo. Continuar como novo faz isso em um único passo atômico: o ID
do workflow permanece o mesmo, a execução atual é encerrada e uma nova
execução começa com os argumentos que você passar.

## O que o Server registra {#what-the-server-records}

O worker devolve um comando `continue_as_new` como último comando de uma
tarefa de workflow. O Server o recusa com `409 continue_as_new_run_not_current`
se a execução não for mais a execução atual do workflow. Caso contrário, em
uma única transação, ele:

- encerra a execução atual com o status `completed` e o motivo de
  encerramento `continued`, e registra `WorkflowContinuedAsNew` com o ID da
  nova execução;
- inicia a próxima execução com o próximo número de execução, registrando
  `WorkflowStarted` com `continued_from_run_id`. O comando pode nomear outro
  tipo de workflow ou outra fila de tarefas; sem isso, a nova execução mantém
  os dois. Sem argumentos, a nova execução reutiliza os argumentos da
  anterior;
- transfere o memo e os atributos de busca, incluindo os upserts feitos
  durante a execução, a chave de negócio, os rótulos de visibilidade, o prazo
  de execução e, para uma execução iniciada por um agendamento, o registro de
  disparo do agendamento. O prazo da execução recomeça a partir de
  `run_timeout_seconds`;
- move para a nova execução, na ordem em que foram recebidos, os sinais que
  chegaram mas ainda não foram aplicados e as atualizações que foram aceitas
  mas não aplicadas. Os cursores de [fluxos de mensagens](./message-streams.md)
  também são movidos, para que a nova execução saiba quais mensagens foram
  consumidas;
- entrega os workflows filhos abertos à nova execução, que passa a
  supervisioná-los; consulte
  [Continuar como novo e filhos abertos](./child-workflows.md#continue-as-new-and-open-children);
- cancela as atividades abertas e os temporizadores pendentes da execução que
  está sendo encerrada, e encerra as atualizações que ela aplicou mas nunca
  concluiu.

Cada execução mantém seu próprio histórico. `GET /api/workflows/{workflowId}`
acompanha a execução atual, e as listas de execuções mostram a cadeia
inteira.

## Continue como novo {#using-continue-as-new}

Cada exemplo sincroniza um feed, uma página por vez. Após 100 páginas, ele
continua como novo com o cursor atual, de modo que o histórico de nenhuma
execução passa de algumas centenas de eventos.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package feeds

import (
	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Feed struct {
	Cursor string
}

var FetchPage = dw.Activity[Feed, Feed]("feeds.fetch-page")

func syncFeed(ctx workflow.Context, feed Feed) (string, error) {
	for range 100 {
		next, err := workflow.CallActivity(ctx, FetchPage, feed)
		if err != nil {
			return "", err
		}
		if next.Cursor == "" {
			return "done", nil
		}
		feed = next
	}
	return "", workflow.ContinueAsNew(ctx, feed)
}
```

Retorne o erro de `workflow.ContinueAsNew`. Para mudar o tipo, a fila ou o
build da próxima execução, retorne `workflow.ContinueAsNewWithOptions` com um
`workflow.ContinueAsNewOptions{WorkflowType, TaskQueue, TargetBuild}`. Campos
vazios mantêm o tipo e a fila da execução atual.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class SyncFeedWorkflow
{
    #[Workflow('feeds.sync')]
    public function run(WorkflowContext $context, string $cursor = ''): string
    {
        for ($page = 0; $page < 100; $page++) {
            $cursor = $context->activity('feeds.fetch-page', [$cursor]);

            if ($cursor === '') {
                return 'done';
            }
        }

        $context->continueAsNew([$cursor]);
    }
}
```

`continueAsNew()` nunca retorna. Seus argumentos nomeados `workflowType`,
`taskQueue` e `targetBuild` substituem o tipo, a fila e o build da próxima
execução.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="feeds.sync")
class SyncFeed:
    def run(self, ctx, cursor=""):
        for _ in range(100):
            cursor = yield ctx.schedule_activity("feeds.fetch-page", [cursor])
            if cursor == "":
                return "done"
        return ctx.continue_as_new(cursor)
```

Retorne o comando ou faça yield dele. Os argumentos nomeados `workflow_type`,
`task_queue` e `target_build` substituem o tipo, a fila e o build da próxima
execução.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Value, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("feeds.sync", |ctx, input| async move {
        let mut cursor = input.get(0).and_then(Value::as_str).unwrap_or("").to_owned();
        for _ in 0..100 {
            let next = ctx.activity("feeds.fetch-page", json!([cursor])).await?;
            cursor = next.as_str().unwrap_or("").to_owned();
            if cursor.is_empty() {
                return Ok(json!("done"));
            }
        }
        ctx.continue_as_new(json!([cursor]))
    });
}
```

Retorne o resultado de `ctx.continue_as_new()`. Use
`continue_as_new_with_options()` para mudar o tipo ou a fila, e
`continue_as_new_with_target()` para selecionar o build.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="sync-feed.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const fetchPage = defineActivity<[cursor: string], string>('feeds.fetch-page');

export const syncFeed = defineWorkflow('feeds.sync', async (ctx, start: string = '') => {
  let cursor = start;
  for (let page = 0; page < 100; page++) {
    cursor = await ctx.activity(fetchPage, cursor);
    if (cursor === '') {
      return 'done';
    }
  }
  return ctx.continueAsNew([cursor]);
});
```

O segundo argumento aceita `workflowType`, `taskQueue` e `targetBuild`.

</TabItem>
</Tabs>

Passe à próxima execução tudo de que ela precisa como argumentos: uma
execução continuada começa com um histórico vazio e sem estado local. Mantenha
os argumentos pequenos; um estado grande pertence ao seu próprio
armazenamento, com a chave dele nos argumentos.

## Continuar em um build promovido {#continue-on-a-promoted-build}

Por padrão, uma execução continuada mantém o build fixado da anterior. Em uma
fronteira de continuar como novo, um workflow pode pedir para passar ao build
promovido para o seu namespace, fila e tipo, para que uma cadeia de longa
duração adote o código novo sem fazer o replay do histórico antigo nele. O
worker e o Server precisam negociar a capacidade
`continue_as_new_target_build` no protocolo de worker 1.21.

| SDK | Direcionar ao build promovido |
| --- | --- |
| Go | `return "", workflow.ContinueAsNewWithOptions(ctx, workflow.ContinueAsNewOptions{TargetBuild: workflow.ContinueAsNewTargetBuildPromoted}, feed)` |
| PHP | `$context->continueAsNew([$cursor], targetBuild: ContinueAsNewTargetBuild::Promoted)` |
| Python | `return ctx.continue_as_new(cursor, target_build="promoted")` |
| Rust | `ctx.continue_as_new_with_target(ContinueAsNewOptions::new(), ContinueAsNewTarget::Promoted, json!([cursor]))` |
| TypeScript | `return ctx.continueAsNew([cursor], { targetBuild: 'promoted' });` |

O build promovido precisa aceitar os argumentos que você passar. Se nenhum build promovido atender o tipo, o
Server recusa o comando, a execução atual continua aberta e o worker informa `promoted_build_unavailable` pelo
caminho de retentativa da tarefa de workflow. Consulte [Workflows que nunca
terminam](../polyglot/worker-build-id-rollout.md#move-a-chain-at-its-next-continuation).

## Orçamento de histórico {#history-budget}

Uma execução para aos 10.000 eventos de histórico. Quando uma tarefa de workflow
começa com mais do que isso, o Server recusa qualquer novo passo, e também
concluir e continuar como novo. A execução fica então aberta até que você a
cancele ou a encerre com `terminate`, e nenhuma limpeza é executada. Históricos grandes também tornam mais lentos o
carregamento e o replay de cada tarefa de workflow.

Os detalhes da execução informam `history_event_count`, `history_size_bytes`,
`history_fan_out` e `history_budget_pressure`. A pressão passa a
`approaching` com 4.000 eventos, 4 MiB de histórico ou um fan-out de 160, e
continuar como novo é recomendado com 5.000 eventos, 5 MiB ou um fan-out de
200, o que ocorrer primeiro. O Waterline sinaliza as execuções sob pressão.

A recomendação do Server é só um aviso: a execução continua como nova quando o seu
código de workflow faz isso. Faça como nos exemplos: conte no código de workflow e continue após um número fixo,
escolhido para que uma execução fique bem abaixo de 10.000 eventos.

**Um workflow que processa muitas mensagens deve continuar como novo depois de
cerca de 500 delas.** Cada mensagem acrescenta vários eventos:

| O que o workflow faz para cada mensagem | Eventos |
| --- | --- |
| Esperar um sinal | 4 a 5 |
| Ler de um fluxo de mensagens | 5 a 6 |
| Esperar com uma condição e um limite de tempo até que um handler de sinal tenha executado | 7 |
| Esperar com uma condição e um limite de tempo até que um handler de update tenha executado | 8 |
| Chamar também uma atividade | mais 3 |

As mensagens que o workflow ainda não leu vão para a nova execução.

O SDK de Rust também expõe os números do Server para a tarefa de workflow
atual: `ctx.history_budget()` devolve a contagem de eventos, o tamanho, a
pressão e um indicador `continue_as_new_recommended`. Os números descrevem o
histórico inteiro no momento da tarefa, então, no replay, um passo anterior
vê o total posterior. Leia-os apenas em um ponto em que a decisão não possa
mudar no replay, por exemplo uma vez no início da execução.

Os SDKs de Go, PHP, Python e TypeScript registram a leitura em vez disso. Cada um devolve os mesmos números para a
tarefa atual, registra-os no histórico como um efeito colateral `durable-workflow.history-budget` e devolve o valor
registrado em cada replay. Um loop pode verificar o número de eventos a cada iteração e ainda assim continuar no mesmo
ponto no replay. Cada chamada registra um evento, e um replay que encontra um efeito colateral diferente onde uma
leitura foi registrada falha como não determinístico.

| SDK | Ler o orçamento | Continuar quando |
| --- | --- | --- |
| Go | `budget, err := workflow.GetHistoryBudget(ctx)` | `budget.EventCount >= 5000` |
| PHP | `$context->historyBudget()` | `eventCount >= 5000` |
| Python | `budget = yield ctx.history_budget()` | `budget.event_count >= 5000` |
| TypeScript | `const budget = await ctx.historyBudget();` | `budget.eventCount >= 5000` |

Em Go:

```go
budget, err := workflow.GetHistoryBudget(ctx)
if err != nil {
	return "", err
}
if budget.EventCount >= 5000 {
	return "", workflow.ContinueAsNew(ctx, feed)
}
```

O `workflow.HistoryBudget` tem o `EventCount`, o `SizeBytes` e o `FanOut` do
histórico quando a tarefa de workflow começou, sua `Pressure`
(`workflow.HistoryBudgetOK`, `workflow.HistoryBudgetApproaching` ou
`workflow.HistoryBudgetContinueAsNew`), as `PressureDimensions` por trás dela e
`ContinueAsNewRecommended`. Um efeito colateral registrado que não seja uma
leitura faz o replay em Go falhar com `history_budget_record_mismatch`.

O `HistoryBudget` de TypeScript tem os mesmos números: `eventCount`,
`sizeBytes`, `fanOut`, `pressure` (`'ok'`, `'approaching'` ou
`'continue_as_new_recommended'`), `pressureDimensions` e
`continueAsNewRecommended`. Um efeito colateral registrado que não seja uma
leitura do orçamento nessa posição faz o replay falhar como não determinístico.

## Fluxos de mensagens e filhos abertos {#message-streams-and-children}

Para loops de assistente ou de entrada humana de longa duração, um
[fluxo de mensagens](./message-streams.md) preserva as mensagens não
consumidas ao continuar como novo: elas passam para a nova execução junto com
o cursor, e as mensagens consumidas ficam na execução encerrada como
histórico. Os filhos abertos continuam em execução sob a nova execução, e a
última execução da cadeia aplica a política de encerramento do pai a eles.
