---
sidebar_position: 6
title: SDK Go
description: Use o SDK Go para Durable Workflow, sua API tipada de workflows, atividades, sinais, consultas e atualizações, e o que ele já suporta.
tags:
  - Go
  - SDK
  - workers
  - polyglot
keywords:
  - SDK Go
  - Durable Workflow Go
  - go.durable-workflow.com/sdk
  - worker Go
  - cliente de workflow Go
---

# SDK Go {#go-sdk}

O SDK Go `%%artifact.goModuleVersion%%` é a versão estável atual
([notas da versão](%%artifact.goReleaseUrl%%)). Vai atualizar a partir da v0? [Atualizando
para a v1](https://github.com/durable-workflow/sdk-go/blob/v1.0.0/docs/upgrading-to-v1.md)
lista as mudanças desde a v0.33.

Com o SDK Go, você escreve workflows, atividades e workers em Go sobre o mesmo
modelo de execução durável e o mesmo protocolo público dos outros SDKs. O
código de workflow é Go comum: uma struct de entrada, um resultado, um
`workflow.Context` e erros devolvidos a quem chamou. O SDK faz o replay de
cada tarefa de workflow a partir do histórico, confere o resultado com os
comandos registrados e informa qualquer divergência como uma falha tipada.

- Caminho do módulo: `go.durable-workflow.com/sdk`
- Site de documentação: [go.durable-workflow.com](https://go.durable-workflow.com/)
- Código-fonte: [durable-workflow/sdk-go](https://github.com/durable-workflow/sdk-go)
- Versões do Go: as duas versões principais mais recentes, Go 1.26 e Go 1.27
- Runtime: um Server nativo auto-hospedado, ou `dw server:start-dev`, que
  anuncie o protocolo de workers `1.20`

Consulte [O que cada SDK suporta](/docs/capabilities/) para comparar os SDKs.
Esta página trata apenas do que o SDK Go suporta hoje.

## Pacotes {#packages}

| Caminho de importação | Conteúdo |
| --- | --- |
| `go.durable-workflow.com/sdk` | Referências tipadas (`Workflow`, `Activity`, `Signal`, `Query`, `Update`), `Unit`, os erros portáveis (`ApplicationError`, `ActivityError`, `ChildWorkflowError`) e as strings tipadas `RunStatus`, `ClosedReason` e `TimeoutKind`. O nome do pacote é `durableworkflow`; os exemplos o importam como `dw`. |
| `go.durable-workflow.com/sdk/workflow` | Operações de workflow seguras para replay, futures, grupos paralelos, seleção e `workflow.Context`. |
| `go.durable-workflow.com/sdk/worker` | O registro, o `Worker` gerenciado, os auxiliares de atividade, o replayer offline e o executor de testes no próprio processo. |
| `go.durable-workflow.com/sdk/worker/interop` | Adaptadores experimentais que fazem o replay de históricos registrados por outro SDK. |
| `go.durable-workflow.com/sdk/client` | Início e seleção de execuções, sua descrição e a leitura de seu histórico, o envio de sinais, consultas, atualizações, cancelamento e término forçado, a leitura e escrita de streams de workflow, a descoberta do Server e a administração de agendamentos e namespaces. O cliente nunca importa código de worker. |
| `go.durable-workflow.com/sdk/payload` | `Codec` e a interface `Protector` para proteção de payload. |
| `go.durable-workflow.com/sdk/avro` | O codec Avro `Value` compartilhado e seu mapeamento de valores Go. |
| `go.durable-workflow.com/sdk/metrics` | A interface `Recorder`, `NoopRecorder` e os nomes de métricas compartilhados. |
| `go.durable-workflow.com/sdk/tracecontext` | Anexação de um trace parent W3C a uma requisição do cliente. |

O módulo principal depende apenas da biblioteca padrão do Go. Estes módulos
separados têm versões próprias:

| Módulo | Mais recente | Conteúdo |
| --- | --- | --- |
| `go.durable-workflow.com/sdk/workflowtest` | `v1.19.16` | Inicia um servidor de desenvolvimento isolado para testes. |
| `go.durable-workflow.com/sdk/payloadcrypto` | `v0.3.0` | Um chaveiro XChaCha20-Poly1305 para `payload.Codec`. |
| `go.durable-workflow.com/sdk/otel` | `v0.4.0` | Adapta um meter do OpenTelemetry para `metrics.Recorder` e cria spans de tarefas e tentativas. |
| `go.durable-workflow.com/sdk/analyzer` | `v0.2.0` | O analisador vet `workflowcheck` para código de workflow inseguro no replay. |
| `go.durable-workflow.com/sdk/integrations/laravel` | `v0.13.0` | A [integração com Laravel Go](#laravel-go). |

Os payloads usam o formato Avro `Value` compartilhado, então um worker Go troca
entradas e resultados com workers PHP, Python, Rust e TypeScript. Structs são codificadas
como mapas cujas chaves vêm das tags `json` da struct, com as mesmas regras de
campos de `encoding/json`. `avro.Marshal`, `avro.Unmarshal` e `avro.ValueOf`
expõem o mesmo mapeamento.

A partir da v1.16.0, o decodificador Avro binário aplica os limites que todos
os SDKs do Durable Workflow compartilham. Um payload decodifica no máximo
1.048.576 valores, contando uma vez cada valor e cada chave de mapa; acima disso,
é recusado com `avro_value_limit_exceeded`. Um bloco de array ou de mapa que
declara mais itens do que os bytes restantes no frame é recusado com
`avro_block_count_exceeds_input` antes de qualquer alocação, e o aninhamento
continua limitado a 1.024 níveis. `avro.DecodeOptions{MaxValues, MaxDepth}`
define os limites de uma decodificação, e `payload.Codec.DecodeOptions` os
define para um cliente, um worker ou um replay offline. `MaxDepth` só pode
reduzir o limite de aninhamento, e um limite menor também recusa payloads já
registrados em históricos.

## Instalação {#install}

Instale a versão publicada no seu módulo Go:

```sh
%%artifact.goGetCommand%%
```

## Execute o primeiro workflow {#run-from-source}

É sua primeira vez com o Durable Workflow? Siga antes o guia
[Primeiros passos](/docs/quickstart/#choose-one-language). Ele inicia um Server e
executa um programa Go completo em poucos minutos. Depois,
[Seu segundo workflow](/docs/second-workflow/) acrescenta retentativas, um sinal,
um reinício do worker e uma mudança no código.

Um worker Go precisa de um `WorkerID`. Dê a cada processo o seu próprio e
mantenha-o quando o processo reiniciar. Dois processos com o mesmo ID ao mesmo
tempo não funcionam.

## Dê nomes a workflows e atividades {#typed-references}

Cada workflow, atividade, sinal, consulta e atualização tem um nome explícito
no protocolo, vinculado aos seus tipos Go por uma referência tipada. Os nomes
nunca vêm dos símbolos das funções Go, então renomear uma função não altera o
histórico. Um workflow ou uma atividade escritos em outro SDK são chamados pelo
mesmo nome.

O SDK remove caracteres das extremidades dos nomes segundo as regras do Server antes de enviá-los.

```go
package orders

import dw "go.durable-workflow.com/sdk"

type OrderInput struct {
	OrderID string
}

type ChargeInput struct {
	OrderID string
}

type Approval struct {
	Approved bool
}

var (
	ProcessOrder = dw.Workflow[OrderInput, string]("orders.process")
	ChargeCard   = dw.Activity[ChargeInput, string]("orders.charge")
	Approve      = dw.Signal[Approval]("orders.approve")
	Status       = dw.Query[dw.Unit, string]("orders.status")
	SetNote      = dw.Update[Note, string]("orders.set-note")
)

type Note struct {
	Text string
}
```

Cada entrada é uma única struct. Use `dw.Unit` quando uma operação não recebe
entrada ou não devolve resultado.

## Workflows {#workflows}

Um workflow é uma função que recebe um `workflow.Context` e a struct de
entrada. As operações duráveis são funções do pacote `workflow`:

| Operação | Comportamento |
| --- | --- |
| `workflow.CallActivity(ctx, ref, input)` | Agenda uma atividade remota e aguarda seu resultado tipado. |
| `workflow.CallActivityWithOptions(ctx, ref, input, options)` | Define a fila, os prazos, a política de novas tentativas e a política de cancelamento para esta chamada de atividade. |
| `workflow.CallChildWorkflow(ctx, ref, input)` | Inicia um workflow filho na fila do pai e aguarda seu resultado tipado. |
| `workflow.CallChildWorkflowWithOptions(ctx, ref, input, options)` | Inicia um workflow filho com ID de workflow, fila de tarefas, política de retentativa, tempos limite e políticas de cancelamento e de encerramento do pai. Consulte [Opções de workflow filho](#child-options) e [Cancelamento](#cancellation). |
| `workflow.CallServiceOperation(ctx, ref, input, options)` | Chama uma operação de serviço, normalmente de outro namespace, e aguarda seu resultado tipado. Consulte [Operações de serviço](#service-operations). |
| `workflow.Sleep(ctx, duration)` | Aguarda um temporizador durável. A duração é um número inteiro positivo de segundos. |
| `workflow.AwaitSignal(ctx, ref)` | Aguarda a próxima entrada de um sinal. |
| `workflow.AwaitCondition(ctx, options, predicate)` | Aguarda até que um predicado sobre o estado do workflow seja verdadeiro, com tempo limite opcional. |
| `workflow.SideEffect(ctx, callback)` | Registra uma vez um valor não determinístico e o reutiliza no replay. |
| `workflow.RandomInt64(ctx)`, `workflow.RandomUUID(ctx)` | Registra um `int64` aleatório ou um UUID versão 4 em minúsculas como efeito colateral. |
| `workflow.Patched(ctx, changeID)` | Reproduz uma decisão de patch registrada. A ativação gradual exige um servidor nativo que negocie o protocolo 1.24. |
| `workflow.DeprecatePatch(ctx, changeID)` | Mantém o marcador de versão em um ponto de patch depois que o branch legado é removido. |
| `workflow.GetVersion(ctx, changeID, minSupported, maxSupported)` | Devolve a versão de um ponto de mudança: `maxSupported` na primeira vez que uma execução o alcança, a versão registrada no replay e `workflow.DefaultVersion` para uma execução que passou por ele antes de o marcador existir. Consulte [Versões por intervalo](../features/versioning.md#get-version). |
| `workflow.ContinueAsNew(ctx, input)` | Encerra a execução e inicia uma nova execução do mesmo workflow na mesma fila. |
| `workflow.ContinueAsNewWithOptions(ctx, options, input)` | Continua como outro tipo de workflow, em outra fila de tarefas ou no build promovido da fila. Consulte [Continuar como novo](../features/continue-as-new.md). |
| `workflow.GetHistoryBudget(ctx)` | Registra o orçamento de histórico do Server para a execução como um efeito colateral, para que um loop possa continuar como novo quando o Server recomendar. Consulte [Orçamento de histórico](../features/continue-as-new.md#history-budget). |
| `workflow.UpsertMemo(ctx, entries)`, `workflow.UpsertSearchAttributes(ctx, updates...)` | Mesclam entradas no memo ou nos atributos de busca da execução. Consulte [Memo e atributos de busca](#memo-and-search-attributes). |
| `workflow.ReceiveMessages(ctx, ref, maxItems)`, `workflow.ReceiveMessage(ctx, ref)` | Aguardam as próximas mensagens em um fluxo de mensagens de entrada. Consulte [Fluxos de mensagens](#message-streams). |
| `workflow.Parallel`, `workflow.All`, `workflow.Select` | Executam juntas um grupo de esperas duráveis. Consulte [Grupos paralelos e futures](#parallel-groups) e [Seleção da primeira conclusão](#selection). |
| `workflow.AppendStream`, `workflow.CloseStream`, `workflow.FailStream` | Emitem para os streams de saída nomeados da execução. Consulte [Streams de workflow](#workflow-streams). |
| `ctx.Now()` | Devolve o horário do workflow reproduzido no replay. |
| `ctx.Logger()` | Devolve o `*slog.Logger` do worker com a identidade da execução e da tarefa. Descarta os registros enquanto o histórico é reproduzido. |
| `ctx.WorkflowID()` | Devolve o ID da instância de workflow. Todas as execuções da instância, incluindo cada sucessora de continue-as-new, têm o mesmo ID de workflow. |
| `ctx.RunID()` | Devolve o ID da execução em andamento. Uma sucessora de continue-as-new recebe um novo ID de execução. |
| `workflow.WithValue(ctx, key, value)` | Anexa um valor com escopo de workflow que os handlers de sinal, de atualização e de consulta podem ler. |
| `ctx.ReadOnly()` | Devolve um `workflow.ReadOnlyContext` com o mesmo relógio, os mesmos valores, o mesmo ID de workflow e o mesmo ID de execução. |

`ctx.WorkflowID()` e `ctx.RunID()` vêm da tarefa do Server para a execução,
então todo replay da execução vê os mesmos valores. Os handlers de consulta e
de atualização os leem pelos mesmos métodos em `workflow.ReadOnlyContext`.
Ambos ficam vazios fora de uma execução de workflow, por exemplo em um
contexto criado por um teste de unidade.

```go
package orders

import (
	"time"

	"go.durable-workflow.com/sdk/workflow"
)

func processOrder(ctx workflow.Context, input OrderInput) (string, error) {
	approval, err := workflow.AwaitSignal(ctx, Approve)
	if err != nil {
		return "", err
	}
	if !approval.Approved {
		return "rejected", nil
	}
	if err := workflow.Sleep(ctx, 30*time.Second); err != nil {
		return "", err
	}
	return workflow.CallActivityWithOptions(ctx, ChargeCard, ChargeInput{OrderID: input.OrderID},
		workflow.ActivityOptions{
			StartToCloseTimeout: 30 * time.Second,
			RetryPolicy: &workflow.ActivityRetryPolicy{
				MaxAttempts: 5,
				Backoff:     []time.Duration{2 * time.Second},
			},
		})
}
```

Dê a cada atividade um limite de tempo e uma política de retentativa, como acima.
Sem uma política, ela é tentada uma única vez, e uma falha ou um worker perdido
encerra o workflow. Consulte [Opções de atividade](../defining-workflows/activities.md#options).

Devolva imediatamente o erro de cada operação durável. O SDK usa esse erro para
suspender o workflow na operação e retomá-lo na próxima tarefa.

O código de workflow precisa ser determinístico. Leia o horário com
`ctx.Now()`, gere valores aleatórios com `workflow.RandomInt64`,
`workflow.RandomUUID` ou `workflow.SideEffect` e faça I/O em atividades. O
replay devolve o valor registrado, mas uma tarefa de workflow repetida antes de
ser confirmada pode gerar um valor novo. Não inicie goroutines, não use canais
nem `select` entre operações duráveis e não leia o relógio do sistema. O worker
controla as goroutines de cada tarefa de workflow e faz o replay da tarefa do
zero a partir do histórico. O [analisador `workflowcheck`](#workflowcheck)
encontra as violações mais comuns.

`AwaitCondition` recebe uma `Key` estável, uma `Revision` que muda quando o
comportamento do predicado no replay muda e um `Timeout` opcional em segundos
inteiros. Devolve `false` quando o tempo limite expira antes de o predicado se
tornar verdadeiro. Os handlers de sinal registrados com `worker.RegisterSignal`
são executados antes de cada nova avaliação:

```go
type approvedKey struct{}

func waitForApproval(ctx workflow.Context, _ dw.Unit) (bool, error) {
	approved := false
	ctx = workflow.WithValue(ctx, approvedKey{}, &approved)
	return workflow.AwaitCondition(ctx, workflow.ConditionOptions{
		Key: "orders.approved", Revision: "r1", Timeout: time.Hour,
	}, func() bool { return approved })
}

func applyApproval(ctx workflow.Context, input Approval) error {
	*ctx.Value(approvedKey{}).(*bool) = input.Approved
	return nil
}
```

### Opções de workflow filho {#child-options}

`workflow.ChildWorkflowOptions` define o ID de workflow, a fila de tarefas, as
retentativas e os tempos limite do filho, além de suas políticas de
cancelamento e de encerramento do pai:

```go
receipt, err := workflow.CallChildWorkflowWithOptions(ctx, ChargeOrder, order,
	workflow.ChildWorkflowOptions{
		WorkflowID:       "charge-" + order.ID,
		TaskQueue:        "payments",
		RetryPolicy:      &workflow.ChildWorkflowRetryPolicy{MaxAttempts: 3, Backoff: []time.Duration{10 * time.Second}},
		ExecutionTimeout: time.Hour,
		RunTimeout:       10 * time.Minute,
		TimeoutCleanup:   time.Minute,
	})
```

- `WorkflowID` substitui o ID atribuído pelo Server. Ele exige um Server que
  anuncie `child_workflow_explicit_id`; caso contrário, a tarefa de workflow
  falha com `child_workflow_explicit_id_unavailable` antes de qualquer envio.
  Um ID que outro workflow do namespace detém, aberto ou encerrado, faz o
  Server recusar a conclusão com `child_workflow_id_unavailable`, e a tarefa
  repetida encontra o mesmo conflito, então use IDs exclusivos da chamada.
- `TaskQueue` executa o filho em outra fila. Vazio usa a fila do pai.
- `RetryPolicy` inicia uma nova execução do filho após uma execução com falha,
  até `MaxAttempts` execuções, esperando as durações de `Backoff` entre as
  execuções. O pai vê apenas o resultado da última execução.
- `ExecutionTimeout` limita o filho através de retentativas e execuções de
  continue-as-new, e `RunTimeout` limita cada execução. Um filho que excede o
  tempo limite faz a chamada do pai falhar com um `*dw.ChildWorkflowError`.
- `TimeoutCleanup` reserva tempo de limpeza antes do tempo limite rígido do
  filho, como `client.StartOptions.TimeoutCleanup` faz para um início. Ele
  exige um tempo limite e um Server que anuncie `timeout_cleanup`; caso
  contrário, a tarefa de workflow falha com `timeout_cleanup_unavailable`.

As opções também se aplicam a `workflow.PrepareChildWorkflowWithOptions` e,
portanto, a filhos em `workflow.Parallel`, `workflow.All` e `workflow.Select`.
Consulte [Workflows filhos](../features/child-workflows.md#child-options).

### Memo e atributos de busca {#memo-and-search-attributes}

O código de workflow altera o memo da sua execução com `workflow.UpsertMemo` e
seus atributos de busca com `workflow.UpsertSearchAttributes`:

```go
if err := workflow.UpsertMemo(ctx, map[string]any{"stage": "shipped", "draft": nil}); err != nil {
	return "", err
}
if err := workflow.UpsertSearchAttributes(ctx,
	workflow.SearchAttributeKeyword("Stage", "shipped"),
	workflow.SearchAttributeDatetime("ShippedAt", ctx.Now()),
	workflow.RemoveSearchAttribute("Attempts"),
); err != nil {
	return "", err
}
```

Cada upsert é mesclado ao que a execução já tem. Um valor de memo `nil` e
`workflow.RemoveSearchAttribute` removem uma chave. Cada atributo de busca
nomeia seu tipo com seu construtor: `SearchAttributeString`,
`SearchAttributeKeyword`, `SearchAttributeKeywordList`, `SearchAttributeInt`,
`SearchAttributeFloat`, `SearchAttributeBool` ou `SearchAttributeDatetime`. Um
upsert não espera: ele entra na conclusão da tarefa de workflow e é registrado
como `MemoUpserted` ou `SearchAttributesUpserted`. O replay compara cada upsert
com o registrado e falha com `memo_update_mismatch`,
`search_attribute_value_mismatch` ou `search_attribute_type_mismatch` quando
eles diferem. O worker registra `memo_upserts` e `typed_search_attributes`
onde o Server os anuncia (Native 3.71.0); sem eles, um upsert faz a tarefa de
workflow falhar. Versões anteriores à v1.20.0 não conseguem fazer replay de um
histórico com esses eventos. Consulte [Memo](../features/memo.md) e
[Atributos de busca](../features/search-attributes.md).

## Grupos paralelos e futures {#parallel-groups}

`workflow.Parallel` executa os branches na ordem em que foram escritos até suas
esperas duráveis, aguarda até que todas as esperas terminem e então retoma os
branches e devolve seus resultados na mesma ordem. Use o contexto de branch
passado para cada callback.

```go
results, err := workflow.Parallel(ctx,
	func(ctx workflow.Context) (string, error) {
		return workflow.CallActivity(ctx, ChargeCard, ChargeInput{OrderID: "1042"})
	},
	func(ctx workflow.Context) (string, error) {
		return workflow.CallActivity(ctx, ChargeCard, ChargeInput{OrderID: "1043"})
	},
)
```

Cada branch pode chamar uma atividade, chamar um workflow filho, dormir uma vez,
aguardar uma condição, chamar `workflow.Parallel` uma vez para aninhar um grupo
ou retornar imediatamente. Um grupo pode misturar atividades, workflows filhos
e temporizadores, mas esperas de condição não podem dividir um grupo com eles.
As esperas de um grupo aninhado se juntam ao grupo externo, e seus resultados
voltam ao branch que o chamou. As novas tentativas de atividades ficam dentro do
grupo. A primeira falha final registrada de atividade ou de filho, um
`*dw.ActivityError` ou um `*dw.ChildWorkflowError`, é devolvida de imediato sem
retomar os outros branches, a menos que o grupo indique outra
[política de falha](#parallel-failure-policies).

Um `*workflow.Future[T]` é uma operação durável preparada na execução atual do
workflow:

- `workflow.PrepareActivity(ref, input)` e
  `workflow.PrepareActivityWithOptions(ref, input, options)` registram um
  snapshot de uma chamada de atividade.
- `workflow.PrepareChildWorkflow(ref, input)` e
  `workflow.PrepareChildWorkflowWithOptions(ref, input, options)` registram um
  snapshot de uma chamada de workflow filho. O primeiro `Get`, `All` ou `Select`
  inicia o filho.
- `workflow.PrepareTimer(duration)` prepara um temporizador durável com as
  mesmas regras de `Sleep`.
- `workflow.PrepareSignal(ref)` prepara a espera pela próxima entrada de um
  sinal, para `Select`. Seu `Get` aguarda como `AwaitSignal`.
- `future.Get(ctx)` inicia a operação e aguarda por ela. Chamadas posteriores
  devolvem o mesmo resultado ou a mesma falha.
- `workflow.All(ctx, futures...)` inicia os futures pendentes como um grupo e
  devolve seus resultados na ordem da entrada. Os futures podem misturar
  atividades, workflows filhos e temporizadores, com as mesmas regras de
  `workflow.Parallel`. Uma falha final encerra o grupo e fica registrada em cada
  future.

```go
first, err := workflow.PrepareActivity(ChargeCard, ChargeInput{OrderID: "1042"})
if err != nil {
	return "", err
}
second, err := workflow.PrepareActivity(ChargeCard, ChargeInput{OrderID: "1043"})
if err != nil {
	return "", err
}
charges, err := workflow.All(ctx, first, second)
```

A partir da versão 1.11.0, os grupos podem conter workflows filhos, misturar
atividades, workflows filhos e temporizadores, e ser aninhados. Um filho
agrupado não aceita política de cancelamento explícita. A partir da versão
1.6.0, um workflow com [handlers de atualização](#updates) pode usar grupos de
atividades, workflows filhos ou temporizadores; uma atualização é executada no
grupo, antes de os branches serem retomados. Um grupo de esperas de condição
ainda não pode ser usado em um workflow que tem handlers de atualização. Quando
um grupo de atividades ou temporizadores recebe
[cancelamento cooperativo](#cancellation), ele devolve o
`*workflow.CancellationError`. Um grupo de esperas de condição, ou um grupo que
contém um workflow filho, não pode receber cancelamento.

### Políticas de falha {#parallel-failure-policies}

`workflow.ParallelWithOptions` e `workflow.AllWithOptions` aceitam um
`workflow.ParallelOptions` com uma `FailurePolicy`, e
`workflow.ParallelSettled` e `workflow.AllSettled` esperam por todos os
membros:

```go
_, err := workflow.ParallelWithOptions(ctx,
	workflow.ParallelOptions{FailurePolicy: workflow.ParallelCancelRemaining},
	reserveStock, chargeCard, holdTimer)

outcomes, err := workflow.ParallelSettled(ctx, quoteUPS, quoteDHL, quoteFedEx)
for _, outcome := range outcomes {
	if outcome.Err == nil {
		best = min(best, outcome.Value)
	}
}
```

| Política | Quando um membro falha |
| --- | --- |
| Nenhuma, ou `workflow.ParallelPropagate` | O grupo devolve de imediato a primeira falha registrada. Os outros membros continuam rodando. |
| `workflow.ParallelCancelRemaining` | O Server cancela as atividades e os temporizadores abertos do grupo, e então o grupo devolve a primeira falha. Filhos agrupados não aceitam política de cancelamento, então continuam rodando. |
| `workflow.ParallelSettle` | O grupo espera até que cada membro tenha um resultado, e devolve o resultado ou o erro de cada membro como um `workflow.ParallelOutcome`. |

Uma política explícita é registrada com o grupo, e o replay a verifica, então
`ParallelPropagate` é registrada onde um grupo sem política não é. O worker
registra cada política que o Server anuncia em `parallel_group_policies`; uma
política que o worker não registrou faz a tarefa de workflow falhar com
`parallel_group_policy_unavailable` antes de qualquer envio. Uma chamada
aninhada de `workflow.Parallel` recebe a política do grupo mais externo e não
pode indicar a sua própria, e grupos de esperas de condição não recebem
nenhuma. Consulte
[Escolha uma política de falha](../features/concurrency.md#failure-policy).

## Seleção da primeira conclusão {#selection}

`workflow.Select(ctx, futures...)` inicia seus futures juntos e devolve um
`workflow.Selection` assim que o Server registra o primeiro a terminar. Uma nova
tentativa de atividade mantém a seleção aberta, e o replay usa o vencedor
registrado.

```go
charge, err := workflow.PrepareActivity(ChargeCard, ChargeInput{OrderID: input.OrderID})
if err != nil {
	return "", err
}
deadline := workflow.PrepareTimer(30 * time.Second)
selection, err := workflow.Select(ctx, charge, deadline)
if err != nil {
	return "", err
}
if selection.Index() == 1 { // the timer won
	if err := selection.CancelLosers(); err != nil {
		return "", err
	}
	return "timed out", nil
}
return charge.Get(ctx)
```

`Index()` é a posição do vencedor na chamada. Leia o resultado ou a falha do
vencedor com o seu próprio `Get`. `Get` em um future perdedor devolve
`workflow.ErrSelectionLost`, marcado como `Experimental:` porque uma versão
futura pode fazê-lo aguardar o resultado do perdedor. `CancelLosers()` cancela
os perdedores que ainda estão abertos; um perdedor que já terminou mantém seu
resultado. `Select` recebe valores `workflow.Awaitable`, que apenas
`*workflow.Future` implementa, então uma única chamada pode misturar tipos de
resultado.

`Select` aceita dois futures, em qualquer ordem, destes pares:

- uma atividade e um temporizador, o que exige o Native Server 3.49.0 ou
  posterior (`activity_timer_selection`);
- um workflow filho e um sinal, a partir da versão 1.11.0;
- dois sinais com nomes diferentes, a partir da versão 1.11.0;
- um workflow filho ou um grupo de filhos e uma condição, a partir da versão
  1.12.0;
- um grupo de filhos e um sinal, a partir da versão 1.12.0;
- um workflow filho ou um grupo de filhos e um temporizador, e um temporizador
  e uma condição, a partir da versão 1.17.0. Esses pares exigem o Native Server
  3.67.0 ou posterior, que os lista em `selection_member_pairs`. Com um Server
  mais antigo, `Select` sobre um deles devolve um erro antes de qualquer coisa
  começar.

`workflow.PrepareCondition(options, predicate)` devolve um future de condição.
Seu `Get` funciona como `AwaitCondition`: true quando o predicado é satisfeito,
false quando o tempo limite expira primeiro. Em uma seleção, um sinal que deixa
o predicado em false reabre a mesma espera com o restante do seu tempo limite, e
um predicado que já é true vence imediatamente.
`workflow.PrepareChildGroup(futures...)` agrupa futures de workflows filhos em
um único membro. Ele vence quando seu último filho é concluído, ou na primeira
falha de um filho, e seu `Get` devolve os resultados em ordem.

```go
approval, err := workflow.PrepareCondition(workflow.ConditionOptions{Timeout: time.Hour}, func() bool { return state.approved })
if err != nil {
	return "", err
}
first, err := workflow.PrepareChildWorkflow(Review, ReviewInput{Reviewer: "a"})
if err != nil {
	return "", err
}
second, err := workflow.PrepareChildWorkflow(Review, ReviewInput{Reviewer: "b"})
if err != nil {
	return "", err
}
reviews, err := workflow.PrepareChildGroup(first, second)
if err != nil {
	return "", err
}
selection, err := workflow.Select(ctx, approval, reviews)
```

Outras combinações devolvem um erro antes de qualquer coisa começar. Um filho
perdedor, ou os filhos de um grupo perdedor, continuam em execução sob sua
política de encerramento do pai. Uma espera de sinal perdedora continua aberta:
o próximo `AwaitSignal` desse nome recebe a próxima entrada do sinal. Uma
condição perdedora não é avaliada de novo. Um temporizador que perde para um
filho, um grupo ou uma condição continua em execução até que `CancelLosers` o
cancele. `CancelLosers` cancela apenas perdedores de atividade e de
temporizador, e devolve um erro quando o perdedor é um filho, um grupo, um sinal
ou uma condição. A partir da versão 1.6.0, o workflow
pode ter handlers de atualização, exceto em uma seleção com um membro de
condição. Uma seleção de atividade e temporizador que está aguardando quando a
execução recebe [cancelamento cooperativo](#cancellation) devolve o
`*workflow.CancellationError`. Uma seleção com um membro filho, grupo, sinal ou
condição não pode receber cancelamento.

## Atividades {#activities}

A partir do Native Server 3.35.0, atividades remotas recém-agendadas sem prazo de início à conclusão, de agendamento à conclusão ou de heartbeat têm um prazo padrão de uma hora por tentativa. Consulte a [configuração do namespace e as regras de prazo](../defining-workflows/activities.md#options). Sem uma política de novas tentativas, uma atividade tem [uma única tentativa](../defining-workflows/activities.md#options).

Uma atividade é uma função Go comum que recebe um `context.Context` e uma
struct de entrada. Ela pode fazer I/O, chamar outros serviços e bloquear.

```go
func chargeCard(ctx context.Context, input ChargeInput) (string, error) {
	worker.ActivityLogger(ctx).Info("charging card", "order", input.OrderID)
	if err := worker.RecordActivityHeartbeat(ctx, worker.ActivityProgress{Message: "authorizing"}); err != nil {
		return "", err
	}
	return "charge-" + input.OrderID, nil
}
```

- **Heartbeats.** `worker.RecordActivityHeartbeat` informa o progresso e
  renova a concessão da tarefa quando o Server anuncia renovação de concessão.
  O prazo de execução da tentativa continua fixo. A função devolve
  `worker.ErrActivityHeartbeatUnavailable` quando o contexto não tem um
  emissor de heartbeats, por exemplo fora de um callback de atividade, e
  `worker.ErrActivityHeartbeatTooLarge` quando o progresso excede o limite de
  payload anunciado.
- **Retomar a partir do último heartbeat.** `worker.LastActivityHeartbeat(ctx)`
  devolve um `*worker.ActivityHeartbeatCheckpoint` com os `Details` e o
  `RecordedAt` do último heartbeat com detalhes que uma tentativa anterior
  registrou, ou nil em uma primeira tentativa. O worker declara
  `activity_heartbeat_resume` onde o Server o anuncia. Em outros lugares, como
  em uma atividade local, a chamada devolve
  `worker.ErrActivityHeartbeatResumeUnavailable`. Consulte
  [Retomar a partir do último heartbeat](../features/heartbeats.md#acknowledged-checkpoint).
- **Cancelamento e prazos.** O contexto da atividade termina quando a
  tentativa para. `context.Cause(ctx)` informa o motivo:
  `worker.ErrActivityCancelled` quando o Server cancela a tentativa,
  `worker.ErrActivityWorkerLost` quando o Server recusa a reivindicação do
  worker, `worker.ErrWorkerShutdown` quando o worker para, ou um
  `*worker.ActivityTimeoutError` com o `Kind` do tempo limite.
- **Identidade da tentativa.** `worker.ActivityInfoFromContext(ctx)` devolve
  `TaskID`, `ExecutionID` (compartilhado pelas novas tentativas), `AttemptID`,
  `AttemptNumber`, `WorkflowID`, `RunID` e `WorkerID` da tentativa atual,
  para atividades remotas e locais. `WorkflowID` e `RunID` identificam o
  workflow e a execução que agendaram a atividade; `WorkflowID` fica vazio
  quando o Server o omite. Por exemplo, `info.WorkflowID + "/" + info.ExecutionID`
  é uma chave para um sistema externo que permanece a mesma em toda nova
  tentativa. `worker.ActivityLogger(ctx)` devolve um logger com essa
  identidade.
- **Progresso.** `worker.ActivityProgress` tem os campos opcionais `Message`,
  `Current`, `Total`, `Unit` e um objeto ou array JSON `Details`. Um valor zero
  registra um heartbeat sem progresso.

Defina o roteamento, os prazos e as novas tentativas de uma chamada com
`workflow.CallActivityWithOptions` ou `workflow.PrepareActivityWithOptions`:

```go
receipt, err := workflow.CallActivityWithOptions(ctx, ChargeCard, ChargeInput{OrderID: input.OrderID},
	workflow.ActivityOptions{
		TaskQueue:              "payments",
		StartToCloseTimeout:    30 * time.Second,
		ScheduleToCloseTimeout: 10 * time.Minute,
		RetryPolicy: &workflow.ActivityRetryPolicy{
			MaxAttempts:            5,
			Backoff:                []time.Duration{1 * time.Second, 2 * time.Second, 4 * time.Second, 8 * time.Second},
			NonRetryableErrorTypes: []string{"CardDeclined"},
		},
	})
```

`ActivityOptions` também tem `ScheduleToStartTimeout`, `HeartbeatTimeout` e
`CancellationPolicy`. Um `TaskQueue` vazio usa a fila do workflow, um tempo
limite zero deixa esse prazo a cargo do Server, e tempos limite e intervalos
entre tentativas diferentes de zero precisam ser segundos inteiros.
`MaxAttempts` conta todas as tentativas, e zero significa uma.
[Opções de atividade entre SDKs](../defining-workflows/activities.md#options) relaciona cada campo
aos outros SDKs.

## Atividades locais {#local-activities}

Uma atividade local roda dentro da tarefa de workflow, no worker que a detém,
em vez de passar por uma fila de atividades. Use-a para trabalho curto que não
precisa de fila nem de worker próprios, como uma leitura de cache ou uma
validação rápida. O worker precisa habilitá-las, e a atividade precisa estar
registrada no mesmo worker:

```go
running := worker.New(&registry, worker.Config{TaskQueue: "orders", LocalActivities: true})

// In the workflow:
reserved, err := workflow.CallLocalActivityWithOptions(ctx, reserve, order, workflow.LocalActivityOptions{
	StartToCloseTimeout: 10 * time.Second,
	RetryPolicy:         &workflow.ActivityRetryPolicy{MaxAttempts: 3},
})
```

O worker executa cada tentativa em linha e renova o lease da tarefa de workflow
enquanto ela roda. Ele envia o resultado e cada tentativa com a conclusão da
tarefa. O Server registra os mesmos eventos de atividade que uma atividade
remota recebe, marcados como locais, e uma tarefa posterior faz replay do
resultado sem executar a atividade de novo. O resultado é resolvido na mesma
tarefa, então uma atividade local não avança `ctx.Now()`.

- Sem tempo limite configurado, uma tentativa recebe um start-to-close de uma
  hora. `ScheduleToCloseTimeout` limita todas as tentativas e seu backoff. Uma
  política permite no máximo 100 tentativas.
- Uma falha chega ao workflow como `*dw.ActivityError`, como em uma atividade
  remota.
- Se o claim terminar enquanto uma atividade roda, o worker não informa nada, e
  o Server entrega a tarefa a um worker que a executa de novo. Torne as
  atividades locais seguras para repetir.
- O registro falha com `local_activities_unavailable` em um Server que não
  anuncia atividades locais.
- Um worker com um `Protector` de payloads recusa atividades locais, e um
  `workflow.Select` não pode conter uma.

A partir da versão 1.13.0, uma atividade local também pode rodar dentro de um
[escopo de cancelamento](#cancellation-scopes) ou de um ramo de
`workflow.Parallel`. Elas usam o caminho preparado do Native. Isso exige um
worker com cancelamento cooperativo e um Server que anuncie
`prepared_local_activities`, e `prepared_local_activity_groups` para
`Parallel`.

- **Tentativas.** O Server admite cada tentativa antes de o callback rodar, e
  registra seus heartbeats e seu resultado à medida que ocorrem. Uma nova
  tentativa encerra a tarefa de workflow, e a tarefa seguinte executa a próxima
  tentativa após o seu backoff. Uma tentativa que um worker parado ou perdido
  deixou em execução é registrada como interrompida quando seu lease expira, e
  é repetida se ainda houver tentativas.
- **Cancelamento.** `LocalActivityOptions.CancellationPolicy` define o que o
  cancelamento de um escopo faz com uma atividade local em execução.
  `workflow.ActivityCancellationTryCancel`, o padrão, cancela o contexto do
  callback sem esperar. `workflow.ActivityCancellationWaitForStop` entrega o
  cancelamento depois que o callback retorna.
- **Ordem.** Um escopo ou um grupo `Parallel` não pode seguir uma atividade
  local raiz na mesma tarefa de workflow. Coloque uma espera durável entre os
  dois, ou coloque a atividade anterior em um escopo.

## Sessões de worker {#worker-sessions}

A partir da versão 1.14.0, uma sessão de worker executa uma série de atividades
em um único worker. Use uma para trabalho que compartilha algo que um único
processo mantém, como arquivos em seu disco ou um modelo em sua memória. Os
workers ativam o recurso explicitamente e listam o que oferecem:

```go
running := worker.New(&registry, worker.Config{
	TaskQueue:           "documents",
	WorkerSessions:      true,
	SessionCapabilities: []string{"fs:documents"},
})
```

O workflow nomeia a sessão em cada atividade que precisa rodar ali:

```go
session := &workflow.WorkerSessionOptions{
	ID:           "documents:" + job.ID, // one session per run
	Requirements: []string{"fs:documents"},
}
options := workflow.ActivityOptions{
	StartToCloseTimeout:    time.Minute,
	ScheduleToStartTimeout: 5 * time.Minute,
	WorkerSession:          session,
}
path, err := workflow.CallActivityWithOptions(ctx, download, job, options)
if err != nil {
	return "", err
}
// Runs on the worker that downloaded the file.
return workflow.CallActivityWithOptions(ctx, convert, path, options)
```

Sessões de worker exigem Native 3.62.0 ou posterior. O registro falha quando
`WorkerSessions` está definido e o Server não as anuncia. Defina-o também no
worker de workflows.

- **Manter uma sessão.** A primeira atividade que o Server admite cria a sessão
  para o worker que a consulta. Esse worker mantém a sessão e renova seu lease
  também entre atividades, até a sessão ser fechada ou seu TTL passar. Por
  padrão, o lease é de dois minutos e o TTL de 30 minutos. O Server entrega as
  atividades seguintes da sessão apenas ao seu detentor.
  `MaxConcurrentWorkerSessions` limita as sessões que um worker mantém, 10 por
  padrão.
- **Fechar uma sessão.** Uma atividade fecha sua sessão com
  `worker.CloseWorkerSession(ctx)`. O worker a fecha quando a atividade retorna,
  antes de informar o resultado. Um worker que para fecha as sessões que mantém
  antes de se desregistrar.
- **Perder o detentor.** O lease da sessão expira, ou o Native a marca como órfã
  quando o registro do worker fica obsoleto. O próximo worker que consulta a
  próxima atividade da sessão a assume e precisa reconstruir o que o worker
  perdido mantinha, a menos que `NoReacquire` esteja definido. Uma atividade em
  execução cuja sessão é perdida para com uma causa que corresponde tanto a
  `worker.ErrActivityWorkerLost` quanto a `worker.ErrWorkerSessionLost`.
- **Atividades que nunca começam.** Uma atividade em uma sessão fechada, uma que
  passou do TTL ou uma cujo detentor foi perdido com `NoReacquire` definido
  nunca começa. Ela termina no timeout schedule-to-start ou schedule-to-close,
  então dê um deles às atividades de sessão.
- **Replay.** O Native registra a sessão de cada atividade, e o replay recusa
  uma sessão alterada ou removida com `activity_identity_mismatch`.

## Registre e execute um worker {#worker}

Vincule cada referência ao seu handler em um `worker.Registry` e depois execute
um `worker.Worker` em uma fila de tarefas. Antes de o worker começar a
consultar o Server, o registro recusa nomes de protocolo inválidos, entradas
que não são structs, handlers nil, nomes duplicados e colisões de aliases. Um
erro de colisão indica os dois locais de registro.

O SDK Go não lê variáveis de ambiente. Os exemplos abaixo leem os
[nomes compartilhados por todos os SDKs](./sdk-environment.md) e repassam os valores.

```go
package main

import (
	"context"
	"errors"
	"log"
	"os"
	"os/signal"
	"syscall"
	"time"

	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

func main() {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	var registry worker.Registry
	if err := worker.RegisterWorkflow(&registry, ProcessOrder, processOrder); err != nil {
		log.Fatal(err)
	}
	if err := worker.RegisterSignal(&registry, ProcessOrder, Approve, func(workflow.Context, Approval) error { return nil }); err != nil {
		log.Fatal(err)
	}
	if err := worker.RegisterActivity(&registry, ChargeCard, chargeCard); err != nil {
		log.Fatal(err)
	}

	w := worker.New(&registry, worker.Config{
		Endpoint:        os.Getenv("DURABLE_WORKFLOW_SERVER_URL"),
		Token:           os.Getenv("DURABLE_WORKFLOW_AUTH_TOKEN"),
		TaskQueue:       "orders",
		WorkerID:        "orders-worker-1",
		ShutdownTimeout: 20 * time.Second,
	})
	if err := w.Run(ctx); err != nil && !errors.Is(err, context.Canceled) {
		log.Fatal(err)
	}
}
```

`Run` registra o worker, busca tarefas de workflow, de atividade e de consulta
e retorna depois que o worker termina o trabalho em andamento e cancela seu
registro. Ele executa ao mesmo tempo até `MaxConcurrentWorkflowTasks` tarefas
de workflow e `MaxConcurrentActivityTasks` tarefas de atividade (10 de cada
por padrão; defina 1 para execução serial). Cada tipo mantém um long poll
aberto e reivindica a próxima tarefa enquanto as anteriores são executadas,
então os handlers de atividade precisam ser seguros para uso concorrente.
Quando `ctx` termina ou `Stop(ctx)` é chamado, o worker para de buscar
tarefas, dá às tarefas em execução o prazo
`ShutdownTimeout` (20 segundos por padrão) antes de cancelá-las com
`worker.ErrWorkerShutdown`, aguarda seus relatórios e cancela o registro. Um
worker é executado uma única vez.

`Config` também aceita:

| Campo | Finalidade |
| --- | --- |
| `Namespace` | O namespace; `default` quando vazio. |
| `BuildID` | Registra o worker com um build ID de até 255 bytes. Quando os workers ativos de um tipo de workflow na fila informam exatamente um build ID, o Server fixa cada nova execução desse tipo nele, e apenas workers com esse build ID reivindicam a execução. Vazio registra um worker sem versão. Consulte [Mantenha execuções antigas em workers antigos](./worker-build-id-rollout.md#build-ids). |
| `HTTPClient` | Substitui o transporte HTTP e o tratamento de redirecionamentos. |
| `PollTimeout` | Quanto tempo o Server pode manter um poll aberto. Zero usa um segundo, um valor negativo pede um poll imediato, e os demais valores são segundos inteiros de até um minuto. |
| `Logger`, `Metrics` | Um `*slog.Logger` e um [`metrics.Recorder`](#metrics). |
| `WorkflowWarningAfter` | Registra um aviso no log quando o código de workflow passa mais do que esse tempo sem chegar a uma operação durável. O padrão é cinco segundos. |
| `WorkflowDebugger` | Suprime esses avisos enquanto você depura o código de workflow passo a passo. Os prazos de concessão continuam valendo. |
| `SupportedPatchIDs` | As mudanças graduais que este worker consegue reproduzir. Nil deixa desativada a negociação de patches graduais. |
| `OnRegistered` | Chamado com os nomes dos workflows e atividades registrados depois que o Server confirma o registro. |
| `PayloadCodec` | Abre entradas protegidas e protege novos payloads. Consulte [Proteção de payloads](#payload-protection). |
| `Interceptors` | Envolvem cada tarefa de workflow e cada tentativa de atividade, o mais externo primeiro. Um interceptor não pode mudar o que um workflow registra nem esconder uma tentativa que falhou. Consulte [Rastreamento](#tracing). |
| `StartWorkflowTrace` | Recebe o contexto de rastreamento de cada reivindicação de workflow. Consulte [Rastreamento](#tracing). |
| `WorkerSessions`, `MaxConcurrentWorkerSessions`, `SessionCapabilities` | Mantêm sessões de worker, a partir da versão 1.14.0. Consulte [Sessões de worker](#worker-sessions). |
| `StickyExecution`, `StickyCacheSize` | Mantêm o histórico de cada execução entre tarefas de workflow, a partir da versão 1.13.0. Consulte [Execução sticky](#sticky-execution). |

O registro também informa a versão do SDK, como
`durable-workflow-go/1.1.0`, lida das informações de módulo do binário. O
Server a mostra nas listagens de workers e na visão de build IDs da fila de
tarefas.

`WorkerID` é obrigatório e pertence a um único processo em execução. Se você roda
vários workers, dê a cada um seu próprio ID; caso contrário, eles interferem nas
atividades uns dos outros.

Reutilizar um `WorkerID` substitui o fencing da encarnação anterior no mesmo
namespace. Para scripts e testes, `worker.Register` devolve um `Registration`
cujos métodos `RunOneWorkflow`, `RunOneActivity`, `RunOneQuery` e
`RunOneUpdateValidation` processam uma tarefa cada, e `Deregister` o libera.
`Registry.HandlerTypes` e `Registry.ActivityTypes` listam os nomes que um
registro anuncia, incluindo os aliases.

Use `worker.RegisterWorkflowWithOptions` com
`WorkflowRegistrationOptions{Revision: ...}` para dar a um workflow uma revisão de
replay definida por você. As mesmas opções levam `Aliases`, e
`worker.RegisterActivityWithOptions` recebe `ActivityRegistrationOptions{Aliases: ...}`.
Mantenha a revisão quando um build equivalente mover ou recompilar o workflow, e altere-a depois de uma mudança intencional no seu
comportamento de replay.

### Execução sticky {#sticky-execution}

A partir da versão 1.13.0, defina `StickyExecution` para manter no worker o
histórico de cada execução entre tarefas de workflow. Isso exige um Server que
anuncie `sticky_execution` e `sticky_history_suffix`. O worker informa o último
evento que reproduziu a cada conclusão. A tarefa seguinte da execução no mesmo
worker leva então apenas os eventos mais novos.

O worker ainda reproduz todo o histórico desde o início, então os resultados do
workflow não mudam. Ele lê todo o histórico de novo em três casos:
- os eventos em cache não terminam onde os novos começam;
- o Server reproduz a execução a frio, porque outro worker a assumiu ou sua
  afinidade expirou;
- a entrada da execução foi removida.

Em um Server sem essas capacidades, o worker registra isso e roda sem o cache.

`StickyCacheSize` limita o cache por execuções. O padrão é 100, e a execução
menos usada recentemente é removida primeiro. O cache também mantém no máximo
16 MiB de histórico no total, e uma entrada expira após 300 segundos. A entrada
de uma execução é descartada quando a execução se encerra, quando uma tarefa
não é concluída e quando o worker para.

## Inicie um workflow com o cliente {#client}

```go
sdk, err := client.New(client.Config{
	Endpoint: os.Getenv("DURABLE_WORKFLOW_SERVER_URL"),
	Token:    os.Getenv("DURABLE_WORKFLOW_AUTH_TOKEN"),
})
if err != nil {
	return err
}
handle, err := client.Start(ctx, sdk, ProcessOrder, client.StartOptions{
	WorkflowID: "order-1042",
	TaskQueue:  "orders",
}, OrderInput{OrderID: "1042"})
if err != nil {
	return err
}
result, err := handle.Result(ctx)
```

`client.Start` devolve um `*client.Handle` para a execução selecionada, com seu
`WorkflowID` e seu `RunID`. `Result` aguarda o encerramento da execução e
decodifica o resultado tipado. `client.Config` também aceita `Namespace`,
`HTTPClient`, `Logger` e `Metrics`. Quando `HTTPClient` é omitido, o cliente
recusa redirecionamentos.

Para iniciar um workflow pelo nome, por exemplo um registrado por outro SDK,
use `sdk.StartNamed(ctx, name, options, arguments...)`, que devolve um
`*client.Handle[any]`.

### Opções de início {#start-options}

`client.StartOptions` também define a política de duplicidade, os timeouts de
workflow, um memo e atributos de busca para a execução que inicia. Cada campo
só é enviado quando está definido, então os padrões do Server valem para os
demais:

```go
handle, err := client.Start(ctx, sdk, ProcessOrder, client.StartOptions{
	WorkflowID:       "order-1042",
	TaskQueue:        "orders",
	DuplicatePolicy:  client.DuplicatePolicyUseExisting,
	ExecutionTimeout: 24 * time.Hour,
	RunTimeout:       time.Hour,
	Memo:             map[string]any{"source": "checkout"},
	SearchAttributes: map[string]any{"Region": "eu"},
}, OrderInput{OrderID: "1042"})
if err != nil {
	return err
}
if handle.StartOutcome == client.StartOutcomeReturnedExistingActive {
	// order-1042 already had an open run, and the handle selects it.
}
```

- `DuplicatePolicy` decide o que acontece quando o ID do workflow já tem uma
  execução. `client.DuplicatePolicyFail` (`fail`), o padrão do Server quando o
  campo não está definido, recusa o início com um `*client.Error` cujo `Code` é
  `instance_already_started` (HTTP 409). `client.DuplicatePolicyUseExisting`
  (`use-existing`) devolve a execução aberta em vez disso, que mantém sua
  entrada, seus timeouts, seu memo e seus atributos de busca. Um ID de workflow
  cuja execução foi encerrada é recusado sob qualquer uma das políticas.
  Consulte
  [Política de duplicidade](../defining-workflows/starting-workflows.md#duplicate-policy).
- `ExecutionTimeout` limita a execução completa do workflow, em todas as
  execuções, incluindo as sucessoras de continue-as-new. `RunTimeout` limita a
  execução individual. Cada um é um `time.Duration` em segundos inteiros, de 1
  a 3.153.600.000 segundos. Consulte
  [Timeouts](../features/timeouts.md#workflow-timeouts).
- `Memo` é um `map[string]any` registrado com a execução, mas não indexado. O
  Server recusa um memo inválido com `workflow_memo_validation_failed`.
  Consulte [Memo](../features/memo.md).
- `SearchAttributes` é um `map[string]any` indexado com a execução, para que um
  [filtro de lista](#list-workflows) possa encontrá-la. O Server recusa valores
  inválidos com `validation_failed`. Consulte
  [Atributos de busca](../features/search-attributes.md).
- `TimeoutCleanup` reserva a última parte de um tempo limite para o workflow
  fazer a limpeza, em segundos inteiros de 1 a 86.400 e menor que cada tempo
  limite definido. O Server precisa de um tempo limite de execução de
  workflow ou de execução individual do qual reservá-la. Sem um Server que
  anuncie `timeout_cleanup`, o início devolve um `*client.Error` cujo `Code`
  é `timeout_cleanup_unavailable`. Consulte
  [Limpeza disparada por prazo](../features/timeouts.md#timeout-cleanup).

`Handle.StartOutcome` é `client.StartOutcomeStartedNew` para uma nova execução,
ou `client.StartOutcomeReturnedExistingActive` para uma execução aberta que
`use-existing` devolveu. Fica vazio em um handle obtido de `SelectRun` ou
`SelectWorkflow`.

Quando o Native Server recusa um início duplicado, ele registra um evento
`StartRejected` na execução aberta. A partir da v1.19.0, o replay ignora esse
evento, então a execução continua.

### Selecionar uma execução {#select-a-run}

Para trabalhar com uma execução que você não iniciou neste processo, selecione-a:

```go
handle, err := client.SelectWorkflow[string](ctx, sdk, "order-1042")
if err != nil {
	return err
}
description, err := handle.Describe(ctx)
if err != nil {
	return err
}
if description.Status == dw.RunStatusWaiting {
	// the run is open and waiting
}
```

`client.SelectWorkflow` resolve a execução atual do workflow com uma única
requisição. Um workflow desconhecido devolve um `*client.Error` com `Code`
`instance_not_found`. O handle mantém essa execução, então chame
`SelectWorkflow` de novo para acompanhar um continue-as-new.
`client.SelectRun(sdk, workflowID, runID)` vincula IDs que você já tem, sem
requisição.

`Handle.Describe` lê o status de uma execução sem esperar que ela seja
encerrada. A `client.Description` tem `WorkflowID`, `RunID`, `WorkflowType`,
`TaskQueue`, `Status`, `ClosedReason`, `Closed` e `CurrentRun`. `Status` é um
`dw.RunStatus` (`RunStatusPending`, `RunStatusRunning`, `RunStatusWaiting`,
`RunStatusCompleted`, `RunStatusFailed`, `RunStatusCancelled`,
`RunStatusTerminated`), e `ClosedReason` é um `dw.ClosedReason`
(`ClosedReasonCompleted`, `ClosedReasonContinued`, `ClosedReasonFailed`,
`ClosedReasonTimedOut`, `ClosedReasonCancelled`, `ClosedReasonTerminated`).
Um Server mais recente pode informar um valor que esta versão não nomeia.
`description.Memo()` e `description.SearchAttributes()` devolvem o memo e os
atributos de busca atuais da execução, incluindo upserts feitos pelo código de
workflow.

### Listar workflows {#list-workflows}

`sdk.ListWorkflows(ctx, options)` lê uma página das execuções do namespace,
das mais recentes para as mais antigas. Filtre por `WorkflowType`, por `Status`
(`client.StatusBucketRunning`, `client.StatusBucketCompleted` ou
`client.StatusBucketFailed`) ou com uma `Query` de visibilidade, e escolha um
`PageSize` de 1 a 200 (50 por padrão). Passe de volta o `NextPageToken` da
página em `client.ListOptions` para obter a próxima página, ou percorra
`sdk.Workflows` com `range` para seguir todas as páginas:

```go
for summary, err := range sdk.Workflows(ctx, client.ListOptions{Status: client.StatusBucketRunning}) {
	if err != nil {
		return err
	}
	handle, err := client.SelectRun[string](sdk, summary.WorkflowID, summary.RunID)
	if err != nil {
		return err
	}
	// use handle
}
```

Um `client.WorkflowSummary` tem `WorkflowID`, `RunID`, `WorkflowType`,
`BusinessKey`, `TaskQueue`, `Status`, `StatusBucket`, `Closed`, `BuildID`,
`StartedAt` e `ClosedAt`. `sdk.ListRuns(ctx, workflowID, options)` e
`sdk.Runs` listam as execuções de um workflow, incluindo as que ele continuou
como novas, das mais antigas para as mais recentes ou com `NewestFirst`. O
Native Server 3.61.0 recusa uma página inteira da lista que conteria uma
execução fixada a um build de worker, com um `*client.Error` cujo `Code` é
`unqualified_build_visibility`
([server#1791](https://github.com/durable-workflow/server/issues/1791));
`ListRuns` ainda lista essas execuções.

### Redrive de uma execução com falha {#redrive}

`handle.Redrive` continua uma execução com falha em uma nova execução do mesmo
workflow. A nova execução reutiliza os resultados de atividades concluídas, os
temporizadores, os efeitos colaterais e os marcadores de versão da execução com
falha e depois executa de novo a atividade que falhou:

```go
next, receipt, err := handle.Redrive(ctx, client.RedriveOptions{RequestID: "after-fix-42"})
if err != nil {
	return err
}
result, err := next.Result(ctx) // receipt.ResumeStepSequence is the step that runs again
```

O redrive exige o SDK 1.5.0 ou posterior tanto no cliente quanto nos workers. O
Server faz o redrive de uma execução que falhou porque o workflow devolveu uma
falha de atividade, sozinha ou envolvida em outro erro. Ele compara as
definições de workflow pela revisão; por isso, registre o workflow com
`worker.WorkflowRegistrationOptions.Revision` e mantenha essa revisão nos
workers da fila. Caso contrário, o `Code` da recusa é
`workflow_definition_unavailable_or_changed`. O `RequestID` opcional, com até
191 caracteres, torna a nova tentativa segura: um redrive da mesma execução com
o mesmo ID de requisição devolve a sucessora já existente. As outras recusas
são um `*client.Error` cujo `Code` indica o motivo:

| `Code` | Significado |
| --- | --- |
| `run_not_failed` | A execução não falhou. |
| `service_redrive_history_not_qualified` | A execução aplicou uma atualização antes de falhar. |
| `unrecorded_failure_boundary` | A execução falhou em um worker anterior à 1.5.0, que não registrou nenhum passo com falha. |

### Reparar uma execução {#repair}

`handle.Repair` pede ao Server que recupere a execução aberta selecionada
quando seu progresso depende de uma tarefa ausente, atrasada, presa a uma
concessão expirada ou bloqueada no replay. Use-o depois de implantar um worker
corrigido para uma execução cuja tarefa de workflow falhou no replay:

```go
receipt, err := handle.Repair(ctx)
if err != nil {
	return err
}
if receipt.Outcome == client.RepairNotNeeded {
	// The run already had the task it needed.
}
```

O recibo tem o `CommandID` e um `Outcome` igual a `client.RepairDispatched`
ou `client.RepairNotNeeded`. Uma execução já encerrada é recusada com um
`*client.Error` cujo `Code` é `run_not_active`, e uma execução que não é mais
a atual, com `historical_run_command_rejected`. Consulte
[Reparo](../failures-and-recovery.md#repair).

### Ler o histórico da execução {#run-history}

A partir da versão 1.21.0, `handle.HistoryEvents` produz todos os eventos
registrados da execução selecionada e lê as páginas à medida que avança:

```go
for event, err := range handle.HistoryEvents(ctx, client.HistoryOptions{PageSize: 200}) {
	if err != nil {
		return err
	}
	fmt.Println(event.Sequence, event.EventType, event.FailureType)
}
```

`handle.History(ctx, options)` lê uma página. Devolva o `NextPageToken` dela em
`client.HistoryOptions` para obter a página seguinte. `PageSize` vai de 1 a
1.000, com padrão 100. Um `client.HistoryEvent` tem `Sequence`, `EventType`,
`Timestamp`, o `Principal` que o causou e o `Payload` JSON bruto, cujos valores
de workflow e de atividade permanecem codificados. Para uma tentativa de
atividade que falhou, foi repetida ou excedeu o tempo limite, `FailureType`
indica a falha e `TimeoutKind`, o tempo limite.

A iteração termina no último evento registrado até então, inclusive enquanto a
execução está aberta. Uma execução cujo histórico foi removido pela retenção
não tem eventos, e `History` informa `Complete` como false para ela. Para fazer
o replay de uma execução, exporte-a; consulte [Replay](#replay).

### Descobrir o Server {#discover-the-server}

A partir da versão 1.21.0, `sdk.ClusterInfo` lê a versão do Server, as versões
de protocolo e as capacidades, além de informar se o namespace do cliente
existe:

```go
info, err := sdk.ClusterInfo(ctx)
if err != nil {
	return err
}
if !info.Namespace.Exists {
	return fmt.Errorf("Server %s has no namespace %s", info.Version, info.Namespace.Name)
}
if info.HasCapability("message_streams") {
	// This Server accepts message stream appends.
}
```

Algumas capacidades são booleanas e outras são objetos ou listas; por isso,
`info.Capabilities` mantém cada uma como JSON bruto. `HasCapability` informa
true para `true` e para um objeto com `"supported": true`. `info.Raw` contém a
resposta inteira.

### Administrar namespaces {#namespaces}

A partir da versão 1.21.0, um cliente com uma credencial `admin` cria, altera e
exclui namespaces, seja qual for o namespace indicado em seu próprio `Config`:

```go
_, err := sdk.CreateNamespace(ctx, "billing", client.CreateNamespaceOptions{
	Description:           "Invoices and refunds",
	RetentionDays:         14,
	MaxWorkflowRunTimeout: 24 * time.Hour,
})
if err != nil {
	return err
}

noMaximum := time.Duration(0)
namespace, err := sdk.UpdateNamespace(ctx, "billing", client.NamespaceUpdate{
	RetentionDays:         30,
	MaxWorkflowRunTimeout: &noMaximum,
})
```

| Método | O que faz |
| --- | --- |
| `ListNamespaces`, `DescribeNamespace` | Leem a configuração. Uma credencial `operator` é suficiente. |
| `CreateNamespace` | Cria um namespace. `RetentionDays` é 30 quando zero. |
| `UpdateNamespace` | Altera as configurações que você definir e mantém as demais. Um ponteiro para uma duração zero restaura o tempo limite de atividade padrão do Server ou remove o máximo de um tempo limite de workflow. |
| `SetNamespaceExternalStorage` | Substitui a política de [armazenamento externo de payloads](../features/external-payload-storage.md). O Native Server aceita o driver `local`. |
| `DeleteNamespace` | Exclui o namespace com seus workflows, históricos, agendamentos e payloads armazenados e devolve as contagens. Não pode ser desfeito. |

Uma recusa é um `*client.Error` cujo `Code` é, por exemplo,
`namespace_already_exists`, `namespace_not_found` ou
`invalid_namespace_definition`. Os métodos não fazem novas tentativas. Consulte
o [Contrato de namespace](./namespace-auth-workers.md#namespace-contract).

### Agendamentos {#schedules}

`sdk.CreateSchedule` cria um agendamento que inicia um workflow em cada horário
cron ou de intervalo de `Spec`. Uma `ScheduleAction` indica o workflow, sua fila
de tarefas e sua entrada. Crie-a com `client.ScheduleWorkflow` para uma
referência tipada, ou com `client.ScheduleNamedWorkflow` para um workflow
definido em outro lugar:

```go
action, err := client.ScheduleWorkflow(nightlyReport, "reports", ReportInput{Region: "eu"})
if err != nil {
	return err
}
schedule, err := sdk.CreateSchedule(ctx, client.ScheduleOptions{
	ID:            "nightly-report",
	Spec:          client.ScheduleSpec{CronExpressions: []string{"0 3 * * *"}, Timezone: "Europe/Budapest"},
	Action:        action,
	OverlapPolicy: client.ScheduleOverlapSkip,
})
```

`sdk.Schedule(id)` vincula um agendamento existente sem fazer requisição. Um
handle pode:

- descrever o agendamento com `Describe`, alterá-lo com `Update` e excluí-lo
  com `Delete`;
- pausá-lo com `Pause` e retomá-lo com `Resume`;
- dispará-lo agora com `Trigger`, ou recuperar com `Backfill` os disparos de um
  intervalo passado;
- paginar seu histórico de auditoria `History`, que sobrevive ao agendamento.

`sdk.ListSchedules` pagina os agendamentos do namespace, filtrados por status,
tipo de workflow ou uma consulta de visibilidade. Intervalos, jitter e tempos
limite são segundos inteiros. Dentro de uma execução iniciada por um
agendamento, `workflow.ScheduleOriginOf(ctx)` retorna o ID do agendamento, o
horário da ocorrência e o número do disparo. Agendamentos exigem o SDK 1.10.0
ou posterior; workers anteriores não conseguiam fazer replay de uma execução
iniciada por um agendamento.

### Uso de versões {#version-usage}

`sdk.WorkflowVersionUsage` informa quais execuções de um tipo de workflow
registraram uma versão de um ponto de mudança abaixo de um mínimo proposto. Use-o
para decidir quando você pode remover o branch antigo de um ponto de mudança,
como uma verificação `workflow.Patched`:

```go
page, err := sdk.WorkflowVersionUsage(ctx, client.VersionUsageOptions{
	WorkflowType: "orders.approval",
	ChangeID:     "pricing",
	MinVersion:   1,
})
if err != nil {
	return err
}
// page.Counts.Legacy and page.Counts.Unknown runs may still need the old branch.
```

Cada `client.VersionUsageRun` é `legacy` (abaixo do mínimo), `current` ou
`unknown` com um `UnknownReason` (`marker_absent`, `history_unavailable` ou
`history_invalid`). Trate uma execução desconhecida como uma que ainda pode
precisar do branch antigo. Filtre com `State`, escolha um `PageSize` de 1 a 200
(50 por padrão) e passe de volta o `NextPageToken` para obter a próxima página.
O relatório é uma leitura ao vivo. Ele exige um Server que anuncie
`workflow_version_usage` (Native 3.12.0 e posteriores) e um token de operador ou
administrador; caso contrário, a chamada devolve um `*client.Error` cujo `Code` é
`workflow_version_usage_unavailable`.

## Sinais {#signals}

Declare um sinal no seu workflow com `worker.RegisterSignal` para que o Server
o aceite e depois envie-o pelo cliente:

```go
err := client.Signal(ctx, handle, Approve, Approval{Approved: true})
```

No código de workflow, `workflow.AwaitSignal` devolve diretamente a próxima
entrada. Um handler de sinal registrado para uma espera `AwaitCondition` é
executado de forma síncrona com os valores do workflow e não pode emitir
operações duráveis.

Para que um sinal possa ser repetido com segurança após um resultado incerto,
dê a ele uma chave de requisição.
`client.SignalWithRequestID(ctx, handle, ref, input, requestID)` devolve um
`client.SignalReceipt` com o `CommandID`, e `Retained` é verdadeiro quando o
Server devolveu o recibo de um envio anterior com a mesma chave. O Server
precisa reter as chaves de requisição de comandos;
`sdk.SupportsCommandRequestKeys(ctx)` verifica isso e, sem esse suporte, a
chamada devolve um `*client.Error` com `Code`
`command_request_keys_unavailable`.

Quando a nova tentativa pode acontecer em outro processo, prepare o sinal uma
vez e salve-o:

```go
prepared, err := client.PrepareSignal(handle, Approve, Approval{Approved: true}, "approve-1042")
if err != nil {
	return err
}
saved, err := json.Marshal(prepared) // store this before the first Submit
if err != nil {
	return err
}

var restored client.PreparedSignal
if err := json.Unmarshal(saved, &restored); err != nil {
	return err
}
receipt, err := restored.Submit(ctx, sdk)
```

O valor salvo guarda o destino, a chave de requisição e a entrada codificada,
mas não as credenciais. `Submit` o envia ao Server e ao namespace originais com
o token atual do cliente. Com [proteção de payloads](#payload-protection), um
sinal com chave precisa ser preparado: `SignalWithRequestID` devolve
`client.ErrPreparedCommandRequired`, para que toda nova tentativa envie o texto
cifrado original.

Um sinal pode chegar antes de o workflow esperar por ele, por exemplo logo
depois de `Start`, ou enquanto o workflow está em um temporizador ou em uma
atividade. O Server o guarda, e a próxima espera `AwaitSignal` ou
`AwaitCondition` por esse nome o recebe.

### Signal-with-start {#signal-with-start}

`client.SignalWithStart` inicia o workflow, ou reutiliza sua execução aberta, e
registra um sinal nessa execução em uma única transação do Server:

```go
handle, receipt, err := client.SignalWithStart(ctx, sdk, ProcessOrder,
	client.SignalWithStartOptions{
		StartOptions: client.StartOptions{WorkflowID: "order-1042", TaskQueue: "orders"},
	},
	OrderInput{OrderID: "1042"}, Approve, Approval{Approved: true})
```

`receipt.StartOutcome` é `client.StartOutcomeStartedNew` ou
`client.StartOutcomeReturnedExistingActive`, e o handle seleciona a execução
que recebeu o sinal. As `StartOptions` incorporadas aceitam as mesmas [opções
de início](#start-options) que `client.Start`. Os timeouts, o memo e os
atributos de busca valem apenas para uma execução que esta chamada inicia; uma
execução reutilizada mantém os seus. Um `StartOptions.DuplicatePolicy` definido
preenche um `OpenRunPolicy` vazio, e os dois precisam concordar quando ambos
estão definidos. `OpenRunPolicy: client.OpenRunFail` recusa uma execução aberta
com `instance_already_started`. Uma execução encerrada é recusada com
`run_not_active`, a menos que `ClosedRunPolicy` seja
`client.ClosedRunStartNew`, que inicia uma nova execução e informa a encerrada
em `receipt.ClosedRunID`. Defina `RequestID` para que as novas tentativas
sejam seguras: uma nova tentativa com a mesma chave devolve o recibo original
com `Retained` definido. Exige um Server que anuncie `signal_with_start`.
Consulte [Inicie e envie um sinal em uma única
chamada](../features/signals.md#signal-with-start).

### Sinalizar outro workflow {#signal-another-workflow}

`workflow.SignalExternalWorkflow` envia um sinal a outro workflow do namespace
a partir do código de workflow. O Server registra a requisição e seu resultado
no histórico do remetente, e o replay devolve o resultado registrado sem enviar
de novo:

```go
err := workflow.SignalExternalWorkflow(ctx, "order-1042", "", Approve, Approval{Approved: true})
var failed *workflow.ExternalSignalError
if errors.As(err, &failed) {
	// failed.Outcome is target_not_found, target_closed or rejected,
	// and failed.Reason says why, for example run_not_active.
}
```

Um ID de execução vazio envia o sinal à execução atual do destino. Uma mudança
no destino, na execução, no nome do sinal ou na entrada faz o replay falhar com
`recorded_command_detail_mismatch`. O worker só envia o comando quando o Server
anuncia `signal_external_workflow`, e o recusa com proteção de payloads. Ele não
pode ser chamado a partir de um ramo paralelo, de um handler nem de um
predicado de condição.

## Operações de serviço {#service-operations}

A partir da versão 1.15.0, `workflow.CallServiceOperation` chama uma operação
do catálogo de serviços (Nexus): um endpoint, um serviço e uma operação que um
namespace publica. Consulte [Chamadas de serviço entre namespaces](./service-operations.md)
para publicar uma. A chamada é um comando durável de workflow. O Server executa
o handler da operação no namespace de destino, que inicia, sinaliza, atualiza
ou consulta um workflow nesse namespace, ou agenda uma atividade. O histórico
do chamador registra `ServiceCallStarted` e depois `ServiceCallCompleted`,
`ServiceCallFailed` ou `ServiceCallCancelled`. O replay devolve o resultado
registrado sem chamar de novo, inclusive em um worker que substituiu outro
interrompido no meio da chamada:

```go
CreateInvoice := dw.ServiceOperation[Order, Invoice]("pay", "invoices", "create")

result, err := workflow.CallServiceOperation(ctx, CreateInvoice, Order{ID: "o-1"},
	workflow.ServiceOperationOptions{Namespace: "billing"})
var failed *workflow.ServiceOperationError
if errors.As(err, &failed) {
	// failed.Type is the stable failure type, such as unknown_target,
	// invocable_carrier_unavailable, ServiceCallTimedOut or the target's
	// own exception type. failed.Cancelled reports ServiceCallCancelled.
}
// result.Value is the invoice, and result.ServiceCallID the durable call ID.
```

A requisição é uma única struct de entrada. Um `Namespace` vazio chama o
próprio namespace do workflow. Por padrão, a chamada aguarda o resultado.
`WaitFor: workflow.ServiceOperationWaitAccepted` retorna assim que a chamada é
admitida, com `Completed` falso e sem valor, e o resultado posterior da chamada
não chega ao workflow. `TargetWorkflowID` indica o workflow ao qual uma
operação de sinal, atualização ou consulta se dirige quando seu binding não
indica nenhum. `IdempotencyKey`, `TaskQueue`, as opções de início de uma
operação `start_workflow` e os `Metadata` da chamada são opcionais. O prazo da
chamada é o `deadline_policy` da operação no catálogo. Uma operação de sinal
conclui sem valor, o que `dw.Unit` recebe.

`workflow.PrepareServiceOperation` devolve um future cujo `Get` faz a chamada.
`workflow.All` e `workflow.Select` não o aceitam. A chamada não pode ser feita
em um escopo de cancelamento, em um ramo paralelo, em um handler nem em um
predicado de condição, porque o Server executa uma chamada de serviço apenas
como uma operação raiz sequencial.

Quando o cancelamento do workflow é solicitado enquanto ele aguarda uma
chamada, o Server pede ao workflow que a chamada iniciou que seja cancelado.
Quando esse workflow é encerrado, a chamada devolve um
`*workflow.CancellationError`. Isso exige uma operação `start_workflow` cujo
`cancellation_policy` permita o cancelamento e o propague.

A chamada exige o Native Server 3.64.0 ou posterior, que lista
`start_service_operation` entre os comandos de tarefa de workflow suportados.
Em um Server anterior, a chamada devolve um
`*workflow.ServiceOperationsUnavailableError` e o worker falha a tarefa sem
enviar nada. Um worker com [proteção de payloads](#payload-protection) recusa a
chamada, porque a requisição atravessa namespaces como Avro simples. Uma
mudança no endpoint, no serviço, na operação, na requisição, no namespace de
destino ou em `WaitFor` faz o replay falhar com
`recorded_command_detail_mismatch`.

## Consultas {#queries}

As consultas do Go exigem o Native Server 3.30.0 ou posterior. O worker
precisa do relógio de replay enviado com as tarefas de consulta. O servidor de
desenvolvimento da CLI 2.16.0 e posteriores o envia. O servidor de
desenvolvimento da CLI 2.15.0 e anteriores responde às consultas do Go com
HTTP 409 (`query_rejected`).

Registre um handler de consulta com `worker.RegisterQuery` e chame-o com
`client.Query`:

```go
status, err := client.Query(ctx, handle, Status, dw.Unit{})
```

O worker faz o replay do histórico da execução antes de chamar o handler, e o
`workflow.ReadOnlyContext` do handler devolve em `Now()` o horário desse
histórico. Ele também carrega os valores com escopo de workflow definidos com
`workflow.WithValue` naquele ponto do histórico, então uma consulta pode ler o
estado que o workflow mantém em memória.

## Atualizações {#updates}

Um handler de atualização é executado em uma espera durável registrada, herda o
relógio e os valores do workflow e devolve um resultado tipado. Ele não pode
emitir operações duráveis. Se devolver um erro, nada é registrado e o próximo
replay descarta suas alterações em memória. Neste exemplo, o workflow guardou
um `*string` em `noteKey{}` com `workflow.WithValue`.

```go
type noteKey struct{}

err := worker.RegisterUpdate(&registry, ProcessOrder, SetNote,
	func(ctx workflow.Context, input Note) (string, error) {
		*ctx.Value(noteKey{}).(*string) = input.Text
		return "saved", nil
	})
```

```go
update, err := client.StartUpdate(ctx, handle, SetNote, Note{Text: "gift wrap"}, client.UpdateOptions{})
if err != nil {
	return err
}
result, err := update.Result(ctx)
```

`StartUpdate` aguarda a admissão e devolve um `*client.UpdateHandle` com o
`UpdateID` e o `RequestID` que identifica o envio entre novas tentativas.
Defina `UpdateOptions.RequestID` para escolhê-lo você mesmo. `Result` lê o
resultado sem reenviar, inclusive depois que a execução continua como nova
execução.

`client.PrepareUpdate(handle, ref, input, options)` devolve um
`client.PreparedUpdate[Out]` que você pode salvar como JSON e enviar depois com
`Submit`, da mesma forma que um sinal preparado. Com proteção de payloads, as
atualizações precisam ser preparadas, e `StartUpdate` devolve
`client.ErrPreparedCommandRequired`.

Se uma requisição falhar, `*client.UpdateRequestError` mantém o `RequestID`
para que você possa repetir o mesmo envio. Uma atualização que falha devolve
`*client.UpdateFailedError` com `FailureID` e `FailureMessage`. Uma
atualização que nunca foi entregue ao workflow devolve
`*client.UpdateRejectedError` com o `UpdateID` registrado no histórico, um
`Reason` (como `update_validator_rejected`, `unknown_update` ou
`run_not_active`), a `Message` do validador e os `ValidationErrors`, se houver.
Ele fica dentro de `*client.UpdateRequestError` e envolve o `*client.Error`;
assim, o código que verifica esses tipos continua funcionando. Quando o
worker não consegue decodificar a entrada de uma nova atualização, ele faz essa
atualização falhar com `update_argument_decode_failed` antes de chamar o
handler, e a execução continua.

Para recusar uma atualização antes de ela ser admitida, registre um validador
para ela ao lado do seu handler:

```go
err := worker.RegisterUpdateValidator(&registry, ProcessOrder, SetNote,
	func(ctx workflow.ReadOnlyContext, input Note) error {
		if input.Text == "" {
			return errors.New("note text is required")
		}
		return nil
	})
```

O validador recebe um `workflow.ReadOnlyContext` com o relógio reproduzido e os
valores do workflow. O Server só admite a atualização depois que o validador
devolve nil; um erro a recusa e o handler não é executado. Um worker com
validadores se recusa a se registrar, com `update_validation_tasks_unavailable`,
a menos que o Server anuncie tarefas de validação de atualizações. Ele executa
uma validação por vez.

A partir da versão 1.6.0, uma atualização pode chegar enquanto um grupo de
atividades ou temporizadores de `workflow.Parallel`, `workflow.All` ou
`workflow.Select` está aguardando. O handler é executado no grupo e vê o estado
do workflow de antes de o grupo retornar. O replay aplica cada uma dessas
atualizações no grupo, na ordem registrada, de modo que uma atualização
posterior enxerga as anteriores.

## Cancelamento {#cancellation}

Peça pelo cliente o cancelamento cooperativo de uma execução selecionada:

```go
receipt, err := handle.RequestCancellation(ctx, client.CancellationOptions{
	Reason:         "customer cancelled",
	CleanupTimeout: 5 * time.Minute,
})
```

O recibo contém `RequestID`, `RequestedAt`, `CleanupDeadline` e um indicador
`Duplicate` para um pedido repetido. Um worker que executa workflows aceita o
cancelamento cooperativo no Native Server 3.42.0 e posterior, que anuncia
`workflow_cancellation_turn_release`. Um worker que também executa atividades
precisa além disso de `activity_cancellation_acknowledgement`. No código de
workflow, uma espera durável por uma atividade, workflow filho, condição,
temporizador ou sinal passa então a devolver um `*workflow.CancellationError`.
Execute qualquer limpeza necessária e devolva esse erro. O `CancellationError`
traz `RequestID`, `Reason`, `RequestedAt` e `CleanupDeadline`. As atividades
observam o cancelamento por meio de `worker.ErrActivityCancelled`.

A partir da versão 1.5.0, `workflow.Parallel`, `workflow.All` e
`workflow.Select` também recebem cancelamento. Quando o pedido chega enquanto um
grupo de atividades ou temporizadores está aguardando, o Server cancela todos os
membros abertos sob o pedido, e o grupo devolve o `*workflow.CancellationError`:

```go
_, err := workflow.Parallel(ctx, reserveStock, chargeCard)
var cancelled *workflow.CancellationError
if errors.As(err, &cancelled) {
	if _, cleanupErr := workflow.CallActivity(ctx, ReleaseHold, input); cleanupErr != nil {
		return "", cleanupErr
	}
	return "", err
}
```

Um grupo que terminou antes do pedido devolve seus resultados, e o cancelamento
chega à próxima espera. Um grupo de esperas de condição não pode receber
cancelamento, e o Server se recusa a entregá-lo ali.

Escolha o que acontece com uma atividade ou um workflow filho que o workflow
está aguardando quando ele é cancelado:

| Política | Atividade (`ActivityOptions.CancellationPolicy`) | Filho (`ChildWorkflowOptions.CancellationPolicy`) |
| --- | --- | --- |
| Pedir que pare e continuar imediatamente | `workflow.ActivityCancellationTryCancel` | `workflow.ChildCancellationTryCancel` |
| Aguardar até que tenha parado | `workflow.ActivityCancellationWaitForStop` | `workflow.ChildCancellationWaitForCompletion` |
| Deixá-lo em execução | `workflow.ActivityCancellationAbandon`, que exige um `ScheduleToCloseTimeout` finito | `workflow.ChildCancellationAbandon` |

Uma política de atividade vazia usa o padrão do Server. Uma política de filho
vazia deixa o filho em execução, como faz `CallChildWorkflow`.

`ChildWorkflowOptions.ParentClosePolicy` decide o que acontece com um filho
que ainda está aberto quando a execução do pai é encerrada, seja qual for a
forma de encerramento. `workflow.ParentCloseAbandon`, o padrão, o deixa em
execução. `workflow.ParentCloseRequestCancellation` pede que ele seja cancelado
de forma cooperativa, sob o pedido de cancelamento e o prazo de limpeza do pai.
`workflow.ParentCloseRequestCancel` o cancela imediatamente, e
`workflow.ParentCloseTerminate` força seu término. O Server registra
`ParentClosePolicyApplied` no histórico do pai após o resultado dele.

```go
result, err := workflow.CallChildWorkflowWithOptions(ctx, ProcessOrder, OrderInput{OrderID: "1042"},
	workflow.ChildWorkflowOptions{CancellationPolicy: workflow.ChildCancellationWaitForCompletion})
```

### Escopos de cancelamento {#cancellation-scopes}

`workflow.WithCancellationScope` executa parte de um workflow em um escopo que
pode ser cancelado sem cancelar a execução. Atividades, temporizadores e
workflows filhos iniciados no corpo são membros do escopo. Quando o escopo é
cancelado, o Server para seus membros abertos, e a espera do corpo devolve um
`*workflow.CancellationError` com `ScopeID` definido. O workflow continua
depois do escopo:

```go
err := workflow.WithCancellationScope(ctx, workflow.CancellationScopeOptions{}, func(ctx workflow.Context, scope *workflow.CancellationScope) error {
	_, err := workflow.CallChildWorkflowWithOptions(ctx, review, doc,
		workflow.ChildWorkflowOptions{CancellationPolicy: workflow.ChildCancellationTryCancel})
	return err
})
var cancelled *workflow.CancellationError
if errors.As(err, &cancelled) && cancelled.ScopeID != "" {
	return workflow.CallActivity(ctx, publishDraft, doc) // the run goes on
}
```

- `scope.Cancel(ctx, workflow.ScopeCancelOptions{Reason: "..."})` pede o
  cancelamento a partir do corpo. Um handler de atualização pode cancelar o
  escopo em que o workflow está aguardando com
  `workflow.CurrentCancellationScope(ctx).Cancel`. O cancelamento chega à
  próxima espera do escopo: uma atividade, um temporizador ou um workflow filho
  aberto, ou o próximo que o corpo iniciar. `CleanupTimeout` define o orçamento
  de limpeza, em segundos inteiros de 1 segundo a 1 hora, com 30 segundos por
  padrão.
- Escopos podem ser aninhados. Cancelar um escopo cancela seus escopos internos
  não protegidos. Um escopo aberto com
  `CancellationScopeOptions{Shielded: true}` não é cancelado com seu pai nem
  com a execução, então seus membros são executados até a conclusão.
- O cancelamento da execução chega aos escopos não protegidos como um
  cancelamento de escopo. O próprio `*workflow.CancellationError` da execução,
  com `ScopeID` vazio, chega então à próxima espera fora de todos os escopos.
  Devolva esse erro para encerrar a execução como cancelada. No Server
  3.75.0, um escopo ainda pode ser aberto depois do pedido, até chegar o
  cancelamento da execução. Para isso, é preciso o Go 1.21.3 ou posterior. Depois
  disso, e em Servers anteriores logo após o pedido, nenhum novo escopo é aberto,
  e `WithCancellationScope` devolve o motivo
  `cancellation_scope_run_not_active`.
- Os membros de um escopo são executados um de cada vez. `workflow.Parallel`,
  `workflow.All` e `workflow.Select` são recusados dentro de um escopo. Workflows filhos aceitam qualquer política
  de cancelamento.
- A partir da versão 1.17.0, uma atividade em um escopo pode usar
  `ActivityCancellationAbandon` quando o Server lista `abandon` em
  `cancellation_scopes.activity_cancellation_policies` (Native 3.67.0 e
  posteriores). O cancelamento do escopo deixa a atividade em execução até seu
  `ScheduleToCloseTimeout`. Aguardá-la devolve seu resultado se o histórico
  registrou esse resultado antes de o cancelamento ser entregue nessa espera, e
  o `*workflow.CancellationError` do escopo caso contrário. Um resultado
  posterior é registrado, mas não muda o que a espera devolveu. Se a execução
  terminar enquanto a atividade ainda está em execução, o Server a cancela junto
  com o restante do trabalho aberto da execução. Com um Server mais antigo, a
  atividade é recusada com o motivo
  `cancellation_scope_activity_abandon_not_supported`.
- A partir da versão 1.14.0, `workflow.AwaitSignal`, `workflow.AwaitCondition` e
  os futures preparados de sinal e de condição entram no escopo quando o Server
  lista `signal_wait` e `condition_wait` como membros de escopo (Native 3.63.0 e
  posteriores). O cancelamento do escopo cancela uma espera aberta e seu
  timeout, e a espera devolve o `*workflow.CancellationError` do escopo. Uma
  espera que retornou antes mantém seu resultado, e um sinal que chega após o
  cancelamento fica em buffer para o próximo `AwaitSignal` do seu nome. Com um
  Server mais antigo, uma espera que abriria em um escopo é recusada.
- Depois que o cancelamento do escopo é entregue, nenhum passo novo começa nele. A
  partir da versão 1.22.0, cada passo seguinte ali devolve imediatamente o mesmo
  `*workflow.CancellationError`. Faça a limpeza depois do escopo, ou em um escopo
  com `Shielded` definido.
- A partir da versão 1.22.0, um passo recusado não é um erro no seu workflow. A
  tarefa de workflow falha com um `*workflow.CancellationScopeError`, o worker o
  registra no log e o Server tenta a tarefa de novo. Um worker que consegue
  executar o passo continua então a execução. Em versões anteriores, o workflow
  recebia o erro, e uma saga executava sua compensação.

Escopos exigem um Server que anuncie `cancellation_scopes` na versão 1 (Native
3.58.0 e posteriores) e um worker que tenha negociado o
cancelamento cooperativo de workflows. Com um Server mais antigo, a abertura
de um escopo é recusada com o motivo
`cancellation_scope_execution_not_supported`. Históricos de escopos
registrados são reproduzidos com `worker.ReplayExport`. `workflowtest` v1.6.0 e
posteriores executam o Native 3.58.0, então executam escopos. Consulte
[escopos de cancelamento](/docs/features/cancel-and-terminate#cancellation-scopes) para
o comportamento comum a todos os SDKs.

Para parar uma execução imediatamente, sem limpeza, cancele-a ou force o
término:

```go
receipt, err := handle.Cancel(ctx, client.CancelOptions{Reason: "customer withdrew the order"})
// or: receipt, err := handle.Terminate(ctx, client.TerminationOptions{Reason: "duplicate order"})
```

`Cancel` encerra a execução com o status `cancelled`, e `Terminate` com o
status `terminated`. Nenhum dos dois executa o código de limpeza do workflow.
`receipt.CommandID` identifica o comando do servidor. O motivo é opcional, com
até 1000 caracteres. Uma execução já encerrada é recusada com um
`*client.Error` cujo `Code` é `run_not_active`, e uma execução que não é mais
a atual, com `historical_run_command_rejected`. Consulte
[Cancelar e terminar](../features/cancel-and-terminate.md).

Quando uma execução iniciada com `client.StartOptions.TimeoutCleanup` alcança
seu prazo de trabalho, sua espera devolve um `*workflow.CancellationError`
cujo `Cause` é `workflow.CancellationTimeout`; outros cancelamentos informam
`workflow.CancellationRequested`. Consulte
[Limpeza disparada por prazo](../features/timeouts.md#timeout-cleanup).

## Streams de workflow {#workflow-streams}

Um stream de workflow é um log de saída nomeado e vinculado à execução, mantido
pelo Server. A partir da versão 1.11.0, o código do workflow emite para um
stream e os clientes o leem. [Workflow Streams](/docs/polyglot/workflow-streams/)
descreve o modelo para todos os SDKs.

```go
// In the workflow:
if err := workflow.AppendStream(ctx, "progress", workflow.StreamItem{Payload: map[string]any{"percent": int64(50)}}); err != nil {
	return "", err
}
if err := workflow.CloseStream(ctx, "progress", 0); err != nil {
	return "", err
}
```

O primeiro acréscimo abre o stream. Cada emissão é registrada com a tarefa de
workflow, como `SideEffect`, e o replay não a emite de novo. As chaves de
idempotência dos itens derivam da identidade de comando da tarefa e da posição
da emissão, então uma tarefa repetida mantém seus offsets. Uma emissão não
aguarda e não avança `ctx.Now()`. `workflow.AppendStreamWithOptions` define um
limite de backlog, e `workflow.FailStream` encerra o stream com um motivo que os
leitores veem. Um stream fechado é mantido durante sua retenção: zero mantém o
padrão de uma hora do Server, e o máximo é 30 dias.

Emitir exige um Server que anuncie `workflow_stream_directives`, o Native Server
3.62.0 ou posterior. Servidores anteriores descartavam a emissão, então neles o
worker falha a tarefa de workflow com `workflow_stream_directives_unavailable`.

No cliente, `sdk.WorkflowStream(workflowID, runID, name)` devolve um handle sem
fazer requisição, e `sdk.ListWorkflowStreams` lista os streams de uma execução:

```go
progress, err := sdk.WorkflowStream(handle.WorkflowID, handle.RunID, "progress")
if err != nil {
	return err
}
page, err := progress.Read(ctx, offset, client.WorkflowStreamReadOptions{Wait: 30 * time.Second})
if err != nil {
	return err
}
for _, item := range page.Items {
	var update map[string]any
	if err := item.Decode(&update); err != nil {
		return err
	}
	// apply the update
}
offset = page.NextOffset // store it once the page's effects are durable
```

`Read` devolve itens a partir de um offset inclusivo e, com `Wait`, faz long
polling por até 60 segundos à espera de novos. Cancelar `ctx` cancela o poll.
`page.Terminal` informa que o stream terminou e que a leitura chegou ao fim. Um
handle também pode fazer `Describe`, `Append`, `Close` e `Fail` no stream. Um
acréscimo do cliente é um produtor externo: dê aos seus itens chaves de
idempotência estáveis para que um acréscimo repetido mantenha seus primeiros
offsets. O `PayloadReference` de um item é uma referência externa que o SDK
repassa sem abrir.

## Fluxos de mensagens {#message-streams}

Um fluxo de mensagens é uma caixa de entrada ordenada em uma instância de
workflow. Produtores acrescentam mensagens com `client.AppendMessage`, e o
código de workflow as recebe com `workflow.ReceiveMessages` ou
`workflow.ReceiveMessage`. Uma referência tipada `dw.MessageStream` nomeia o
fluxo e seu tipo de entrada para os dois lados:

```go
var OrderEvents = dw.MessageStream[OrderEvent]("order-events")

// Producer: the message ID is the producer's key for the message.
appended, err := client.AppendMessage(ctx, handle, OrderEvents, "order-event:77", OrderEvent{SKU: "sku-1"})

// Workflow code: wait for the first message, then take up to 10.
messages, err := workflow.ReceiveMessages(ctx, OrderEvents, 10)
```

Cada `workflow.Message` tem o `StreamName`, o `MessageID`, a `Position` e o
`Input` tipado. Um recebimento espera até que o fluxo tenha uma mensagem que o
workflow ainda não recebeu, e então devolve até o tamanho do lote, de 1 a 100,
na ordem de posição. `client.MessageAppend` tem o `RunID`, a `Position`, a
`CursorPosition` e uma flag `Duplicate` para um ID de mensagem repetido com a
mesma entrada. O continue-as-new mantém a posição de cada fluxo e as mensagens
que a execução não recebeu. Receber exige um Server que anuncie
`message_streams` (Native 3.71.0 e posteriores); sem isso, ou em um worker com
um `Protector` de payload, um recebimento faz a tarefa de workflow falhar com
`message_streams_unavailable`. Um cliente com um `Protector` recusa
acréscimos, porque o Server entrega a entrada das mensagens ao código de
workflow sem proteção. Consulte
[Fluxos de mensagens](../features/message-streams.md).

## Compensação de saga {#saga-compensation}

`workflow.Saga` desfaz as etapas concluídas quando uma etapa posterior falha.
Registre uma compensação depois que sua etapa principal tiver sucesso.
`Compensate` executa as compensações na ordem inversa do registro e devolve o
erro que o workflow deve retornar:

```go
saga := workflow.NewSaga(workflow.SagaOptions{})
if _, err := workflow.CallActivity(ctx, BookFlight, trip); err != nil {
	return "", saga.Compensate(ctx, err)
}
saga.AddCompensation("cancel-flight", func(ctx workflow.Context) error {
	_, err := workflow.CallActivity(ctx, CancelFlight, trip)
	return err
})
if _, err := workflow.CallActivity(ctx, ChargeCard, trip); err != nil {
	return "", saga.Compensate(ctx, err)
}
```

Uma compensação é código de workflow comum; por isso, a saga não registra
histórico próprio e faz replay como uma limpeza escrita à mão. Quando todas as
compensações têm sucesso, `Compensate` devolve a falha inicial inalterada.
Quando uma falha, ela para e devolve um `*workflow.SagaCompensationError`;
`SagaOptions.ContinueOnError` executa as compensações restantes e informa todas
as falhas. O campo `Failures` do erro lista o `Name`, a `RegistrationOrder` (a
partir de 1) e o `Err` de cada compensação. Ele desembrulha para a falha
inicial, de modo que a execução falha com o tipo e a mensagem do
`*dw.ApplicationError` dessa falha. As compensações são executadas uma de cada
vez.

A compensação também é executada após um cancelamento cooperativo: passe o
`*workflow.CancellationError` para `Compensate`. As esperas seguintes funcionam
normalmente; assim, as compensações podem chamar atividades, e devolver o
resultado encerra a execução como cancelada.

## Erros {#errors}

- **Falhas de atividade.** Devolva um `*dw.ApplicationError` para controlar
  como uma falha atravessa os limites entre processos. Seus campos `Type`,
  `Message`, o indicador `NonRetryable` e `Details` são informados ao Server, e
  `Cause` continua disponível para `errors.Is` e `errors.As` no processo.
  `NonRetryable` é respeitado em qualquer ponto de uma cadeia de wrapping.
  Outros erros são informados com o tipo `GoActivityFailure`.
- **Resultados da atividade.** No código do workflow, use `errors.As` para ler uma falha final ou um tempo limite registrado como `*dw.ActivityError`. Em uma falha da aplicação, `Cause` contém o tipo portável, a mensagem, o indicador de nova tentativa e os detalhes decodificados, e `Causes` lista as causas portáveis registradas (`Type` e `Message`), começando pela causa imediata. Um tempo limite tem um `TimeoutKind` e uma `TimeoutMessage` e deixa `Cause` como `nil`. `TimeoutKind` é um `dw.TimeoutKind`, como `dw.TimeoutStartToClose`, `dw.TimeoutScheduleToStart`, `dw.TimeoutScheduleToClose` ou `dw.TimeoutHeartbeat`. Para uma falha da aplicação, use `errors.As` com um destino do tipo `*dw.ApplicationError`, ou `dw.IsApplicationErrorType(err, "CardDeclined")` para comparar seu tipo.
- **Resultados de workflows filhos.** Um filho encerrado sem ser concluído
  devolve `*dw.ChildWorkflowError` com `WorkflowType`, `InstanceID` e `RunID`
  do filho, um `dw.ClosedReason` e, em `Cause`, a falha da aplicação quando o
  filho registrou uma.
- **Erros de workflow.** Um erro devolvido por um workflow faz a execução
  falhar. O `*dw.ApplicationError` mais interno da cadeia de wrapping fornece
  o tipo, a mensagem e os detalhes da falha, e uma decisão `NonRetryable` em
  qualquer ponto da cadeia é mantida. Qualquer outro erro faz a execução falhar com o tipo
  `GoWorkflowFailure` e o texto do erro. Um panic ou uma divergência de
  replay faz falhar a tarefa de workflow, não a execução: a execução continua
  aberta e um worker corrigido pode retomá-la. Antes da v0.34.0, um erro
  devolvido que não fosse um `ApplicationError` fazia falhar apenas a tarefa.
- **Divergência de replay.** `*worker.ShapeMismatch` informa o comando escrito
  e o registrado, a sequência do histórico, a linha do código-fonte e um
  `Reason` estável, como `recorded_command_mismatch`,
  `recorded_command_detail_mismatch`, `timer_delay_mismatch` ou
  `activity_identity_mismatch`. Payloads que não podem ser decodificados
  durante o replay produzem `payload_type_mismatch` com a sequência registrada
  do histórico.
- **Erros do cliente.** Requisições que falham devolvem `*client.Error` com
  `Operation`, `Endpoint`, `Code`, `StatusCode` e eventual
  `RetryAfterSeconds`. `Result` devolve um `*client.Error` cujo `Code` é
  `failed`, `cancelled` ou `terminated` quando a execução não foi concluída.
- **Erros de registro.** `*worker.RegistrationError` indica os locais de
  registro em conflito.

## Causas de falhas de atividade {#activity-failure-causes}

A partir da v1.0.0, uma atividade pode informar por que falhou com uma cadeia de causas portáveis. Defina um `*dw.FailureCause` como `Cause` do `ApplicationError` que a atividade retorna, e encadeie outras causas pelo seu próprio `Cause`, com a causa imediata primeiro:

```go
return dw.Unit{}, &dw.ApplicationError{
	Type:    "ledger.limit_exceeded",
	Message: "The ledger limit was exceeded",
	Cause: &dw.FailureCause{
		Type:    "ledger.storage_busy",
		Message: "Storage busy",
		Cause:   &dw.FailureCause{Type: "ledger.connection_reset", Message: "Connection reset"},
	},
}
```

O código de workflow as lê em `ActivityError.Causes`:

```go
var activityErr *dw.ActivityError
if errors.As(err, &activityErr) {
	for _, cause := range activityErr.Causes {
		ctx.Logger().Info("activity failure cause", "type", cause.Type, "message", cause.Message)
	}
}
```

O worker só envia causas quando sua resposta de registro anuncia a capacidade `activity_failure_cause_chain`, o que exige o Server nativo 3.54.0 ou posterior com `DW_ACTIVITY_FAILURE_CAUSES_ENABLED=true`. Um worker com um protetor de payloads não envia nenhuma. A lista para no primeiro elo que não é um `*dw.FailureCause`, incluindo um wrapper de `fmt.Errorf` ou um `errors.Join`, e na primeira causa que não cabe nos limites anunciados. As strings nunca são aparadas nem truncadas. Se o Server recusar a lista, o worker registra a recusa sem o texto das causas e informa a mesma falha mais uma vez sem causas. As causas nunca mudam o tipo informado, os detalhes nem a decisão de nova tentativa.

Os workers de workflow registram `activity_failure_cause_chain_reader`. Atualize-os antes de ativar a configuração do Server. Uma execução que guarda causas só é exportada como envelope portável: `handle.ExportPortableHistory(ctx, client.PortableHistoryOptions{})` o solicita e o verifica, e `worker.ReplayExport` o reproduz. Veja a ordem de implantação em [Cadeias de causas de falhas de atividade](../failures-and-recovery.md#activity-failure-cause-chains).

## Proteção de payloads {#payload-protection}

A proteção de payloads criptografa os valores de negócio com chaves mantidas
pela sua aplicação, de modo que o Server e seus operadores armazenam apenas
texto cifrado. Defina o mesmo `payload.Codec` em `client.Config.PayloadCodec` e
em `worker.Config.PayloadCodec`, com o namespace escrito exatamente como está
registrado no Server:

```go
keyring, err := payloadcrypto.NewKeyring("2026-12", []payloadcrypto.Key{
	{ID: "2026-06", Bytes: previousKey},
	{ID: "2026-12", Bytes: currentKey},
})
if err != nil {
	return err
}
codec := payload.Codec{Protector: keyring}

sdk, err := client.New(client.Config{
	Endpoint:     os.Getenv("DURABLE_WORKFLOW_SERVER_URL"),
	Token:        os.Getenv("DURABLE_WORKFLOW_AUTH_TOKEN"),
	Namespace:    "payments",
	PayloadCodec: codec,
})
if err != nil {
	return err
}
w := worker.New(&registry, worker.Config{
	Endpoint:     os.Getenv("DURABLE_WORKFLOW_SERVER_URL"),
	Token:        os.Getenv("DURABLE_WORKFLOW_AUTH_TOKEN"),
	Namespace:    "payments",
	TaskQueue:    "payments",
	WorkerID:     "payments-worker-1",
	PayloadCodec: codec,
})
```

- **Chaves.** O módulo `payloadcrypto` (`v0.3.0`) oferece um `Keyring`
  XChaCha20-Poly1305. Cada `payloadcrypto.Key` tem um `ID` estável (de 1 a 128
  letras, dígitos, `.`, `_`, `:` ou `-`) e 32 `Bytes` de chave vindos do seu
  armazenamento de segredos. `NewKeyring(writerID, keys)` protege novos valores
  com a chave de gravação e abre valores protegidos com qualquer chave do
  chaveiro. Um ID de gravação vazio cria um chaveiro somente leitura.
- **Troca de chaves.** Crie um novo chaveiro com as chaves antigas e um novo ID
  de gravação, e mantenha as chaves antigas enquanto algum histórico retido
  ainda as usar.
- **Migração.** `Codec.AllowPlainRead` também lê frames Avro comuns enquanto as
  execuções existentes passam para a proteção. As gravações com um `Protector`
  são sempre protegidas.
- **Seu próprio protector.** `payload.Protector` tem os métodos `Seal` e `Open`
  sobre frames `avro.ProtectedValue`. `payload.Context` vincula cada payload ao
  seu namespace e a um `payload.Boundary`, como `payload.ActivityInput`, e
  `Context.AssociatedData(keyID)` devolve os bytes autenticados. As falhas
  correspondem a `payload.ErrKeyUnavailable`, `ErrAuthenticationFailed`,
  `ErrProtectionRequired` e aos demais erros de `payload`.
- **Comandos.** Sinais com chave e todas as atualizações precisam ser
  preparados, como descrito em [Sinais](#signals) e [Atualizações](#updates),
  para que uma nova tentativa envie o texto cifrado original. Um worker com
  handlers de sinal, de atualização ou de consulta verifica, antes de se
  registrar, se o Server suporta sinais, atualizações e consultas protegidos.

O protector é executado concorrentemente nos slots do worker, então precisa ser
seguro para uso concorrente. Consulte [Proteja os
payloads](./payload-protection.md) para saber o que a proteção abrange e como
trocar as chaves entre SDKs.

## Armazenamento externo de payloads {#external-payload-storage}

Quando um namespace tem armazenamento externo de payloads, o Server mantém os
payloads grandes no seu armazenamento de objetos e o histórico guarda uma
referência. Os workers Go e `Handle.Result` resolvem as referências e verificam
seu tamanho e seu digest antes de decodificar. Com um `Protector`, os workers
guardam no armazenamento externo os resultados protegidos de atividades e
workflows que ultrapassam o limite do namespace.

A partir da versão 1.6.0, o cliente e o worker podem armazenar payloads grandes
automaticamente. Ative a opção em cada configuração:

```go
sdk, err := client.New(client.Config{Endpoint: endpoint, Token: token, OffloadLargePayloads: true})
w := worker.New(&registry, worker.Config{Endpoint: endpoint, Token: token, TaskQueue: "orders", OffloadLargePayloads: true})
```

Com `client.Config.OffloadLargePayloads`, as entradas de `Start`, `StartNamed`,
`Signal`, `SignalWithRequestID`, `SignalWithStart`, `Query` e das atualizações
seguem a política do namespace de `GET /api/cluster/info`, com as mesmas regras
dos clientes PHP, Python e Rust:

- Uma entrada codificada maior que `threshold_bytes` é enviada ao armazenamento
  e transmitida como referência. O tamanho é medido depois de qualquer
  `Protector`. Uma entrada exatamente no limite permanece inline.
- Enquanto a requisição ainda for maior que o limite de payload do Server, a
  maior entrada restante também é enviada ao armazenamento.
- A chamada devolve um `*client.Error` e não envia nada quando uma entrada é
  maior que o máximo do armazenamento (`external_payload_oversized`), quando a
  requisição não cabe (`payload_too_large`) ou quando uma entrada precisa ser
  armazenada mas o armazenamento do namespace não está disponível
  (`external_payload_unavailable`). Não há fallback inline.

O cliente lê a política no máximo uma vez por minuto. `Query` também lê um
resultado que um worker armazenou por referência.

Com `worker.Config.OffloadLargePayloads`, os resultados de atividades e
workflows sem proteção acima do limite são armazenados da mesma forma. A
partir do Go SDK v1.8.0, resultados grandes de atualizações e de side effects
também são armazenados da mesma forma quando o servidor informa o Native
Server 3.58.0 ou posterior
([server#1805](https://github.com/durable-workflow/server/pull/1805)). Com um SDK anterior ou
um servidor mais antigo, eles permanecem inline quando não estão protegidos,
porque o Native Server 3.57.0 só aceita uma referência ali para um payload
protegido
([server#1802](https://github.com/durable-workflow/server/issues/1802)).

Sem a opção, um cliente só armazena uma entrada quando você pede. Chame
`Offload` em um sinal ou uma atualização preparados antes do primeiro `Submit` e
salve o valor devolvido para todas as novas tentativas:

```go
prepared, err := client.PrepareSignal(handle, Approve, Approval{Approved: true}, "approve-1042")
if err != nil {
	return err
}
prepared, err = prepared.Offload(ctx, sdk)
if err != nil {
	return err
}
receipt, err := prepared.Submit(ctx, sdk)
```

Para o replay offline, passe os bytes
armazenados em `ReplayOptions.ExternalPayloads`, com o ID da referência como
chave; o replay não faz requisições de rede.

## Replay {#replay}

Faça o replay do histórico exportado com o código atual antes de implantar uma
alteração de workflow. Exporte uma execução com `dw workflow:history-export` ou
`workflowtest` e depois faça o replay de um diretório de exportações:

```go
var registry worker.Registry
if err := worker.RegisterWorkflow(&registry, ProcessOrder, processOrder); err != nil {
	return err
}
root, err := os.OpenRoot("testdata/histories")
if err != nil {
	return err
}
defer root.Close()
if err := worker.ReplayDirectory(ctx, &registry, root.FS()); err != nil {
	return err
}
```

`worker.ReplayExport` faz o replay de uma exportação de histórico do Server
nativo, e `worker.ReplayContinuation` faz o replay de uma execução continuada
com a entrada registrada da sua sucessora. O replayer offline usa o mesmo
comparador de comandos e o mesmo registro do worker em execução, e funciona com
um prazo de 30 segundos quando `ctx` não tem prazo.

`ReplayExportWithOptions`, `ReplayDirectoryWithOptions` e
`ReplayContinuationWithOptions` recebem um `worker.ReplayOptions`:

| Campo | Finalidade |
| --- | --- |
| `MaxBundleBytes` | A maior exportação aceita; 64 MiB quando zero. Uma exportação maior devolve `*worker.ExportTooLarge`. |
| `SigningKey` | Exige uma assinatura válida nas exportações portáveis. |
| `PayloadCodec`, `PayloadNamespace` | Abrem payloads protegidos. Forneça o namespace a partir de uma configuração confiável, por exemplo com um chaveiro `payloadcrypto` somente leitura. |
| `ExternalPayloads` | Os bytes armazenados dos payloads referenciados, com o ID da referência como chave. |
| `ConditionBindings` | Associam uma condição registrada por outro SDK a um predicado Go. |

O pacote experimental `worker/interop` faz o replay de históricos registrados
por outro SDK enquanto um workflow é portado para Go: `interop.ReplayActivity`
e `interop.ReplayChildWorkflow` comparam argumentos Avro posicionais,
`interop.RecordedVersion` lê um marcador de versão registrado e
`interop.ConditionBinding` preenche `ReplayOptions.ConditionBindings`. Use-os
apenas em workflows registrados para replay offline.

## Métricas e logs {#metrics}

Defina `client.Config.Metrics` e `worker.Config.Metrics` como um
`metrics.Recorder`. Ele recebe os contadores compartilhados do cliente e do
worker e os histogramas em segundos:

- `durable_workflow_client_requests` e
  `durable_workflow_client_request_duration_seconds`, com os rótulos `method`,
  `route`, `plane`, `status_code` e `outcome`
- `durable_workflow_worker_polls`,
  `durable_workflow_worker_poll_duration_seconds`,
  `durable_workflow_worker_tasks` e
  `durable_workflow_worker_task_duration_seconds`, com os rótulos
  `task_kind`, `task_queue` e `outcome`
- `durable_workflow_worker_task_schedule_to_start_seconds`, com os rótulos
  `task_kind` e `task_queue`
- `durable_workflow_worker_sticky_cache`, com os rótulos `task_queue` e
  `outcome` (`hit`, `miss`, `eviction` ou `forced_cold_replay`), a partir da
  versão 1.13.0 com a [execução sticky](#sticky-execution)

As rotas são templates limitados, como
`/workflows/{workflow_id}/runs/{run_id}`. Mantenha limitado o conjunto de nomes
de filas de tarefas para controlar a cardinalidade dos rótulos. Deixe `Metrics`
como nil para desativar a gravação. O pacote `metrics` exporta os nomes como
constantes, como `metrics.WorkerTasks`. Incorpore `metrics.NoopRecorder` para
implementar apenas os métodos de que você precisa. Um recorder precisa ser
seguro para uso concorrente.

O módulo `otel` (`v0.4.0`) informa os mesmos instrumentos a um meter do
OpenTelemetry:

```go
recorder, err := dwotel.NewRecorder(provider.Meter("durable-workflow"))
if err != nil {
	return err
}
clientConfig.Metrics = recorder
workerConfig.Metrics = recorder
```

O exemplo importa `go.durable-workflow.com/sdk/otel` como `dwotel`.

O cliente e o worker aceitam um `*slog.Logger`. Os logs de falha de tarefas do
worker trazem a identidade da tarefa e um código de falha tipado, e não o texto
do erro, que poderia conter valores de payload. Use `ctx.Logger()` no código de
workflow e de handlers e `worker.ActivityLogger(ctx)` nas atividades.

## Rastreamento {#tracing}

Para vincular uma requisição do cliente ao trace da sua aplicação, anexe um
trace parent W3C ao contexto dela:

```go
ctx = tracecontext.WithTraceParent(ctx, "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01")
handle, err := client.Start(ctx, sdk, ProcessOrder, options, input)
```

O cliente envia um trace parent versão 00 com inícios, sinais, atualizações e
pedidos de cancelamento quando o Native Server tem o contexto de trace ativado
(`DW_OBSERVABILITY_CONTEXT_ENABLED=true`). O Native 3.40.0 adicionou inícios,
sinais e atualizações, e o 3.41.0 adicionou o cancelamento. Um valor inválido
remove o parent. `tracecontext.TraceParent(ctx)` o lê de volta, e
`tracecontext.ValidTraceParent` verifica um valor.

Quando o Server fornece o contexto de trace, `worker.ActivityLogger(ctx)`
adiciona `trace_id` e `trace_parent_span_id` a partir do contexto de início da
execução, e os logs de workflow em execução trazem os mesmos identificadores.

O módulo `otel` (`v0.4.0`) cria um span para cada tarefa de workflow e cada tentativa de atividade. Coloque o interceptor dele em primeiro lugar em `worker.Config.Interceptors`:

```go
tracing, err := dwotel.NewTracingInterceptor(provider.Tracer("durable-workflow"))
if err != nil {
	return err
}
workerConfig.Interceptors = []worker.Interceptor{tracing}
```

Os spans se chamam `durable.workflow.task` e `durable.activity.attempt` e carregam os mesmos atributos de identificação dos SDKs de PHP, Python e Rust, nunca payloads nem textos de erro. O pai de um span é o trace parent da execução quando o Server forneceu um; caso contrário, o span inicia um novo trace. O contexto do callback da atividade carrega o span da tentativa.

Para criar, em vez disso, spans de tarefas de workflow com o seu próprio tracer, defina
`worker.Config.StartWorkflowTrace`. Ele recebe um `worker.WorkflowTrace` com o
`TraceParent` da execução e o `CommandTraceParent` do sinal, da atualização ou
do cancelamento que despertou a tarefa, e pode devolver uma função que encerra o
span. O hook é marcado como `Experimental:` porque spans de tarefa integrados
podem substituí-lo.

## Teste workflows no próprio processo {#in-process-tests}

`worker.RunWorkflowInProcess` executa um workflow pelo motor de replay do worker
com um relógio virtual e os fakes de atividade do seu registro. Os
temporizadores saltam para o horário agendado, e a execução devolve um
histórico que você pode reproduzir:

```go
var registry worker.Registry
if err := worker.RegisterWorkflow(&registry, ProcessOrder, processOrder); err != nil {
	t.Fatal(err)
}
if err := worker.RegisterActivity(&registry, ChargeCard, fakeCharge); err != nil {
	t.Fatal(err)
}
start := time.Date(2026, 12, 1, 9, 0, 0, 0, time.UTC)
run, err := worker.RunWorkflowInProcess(t.Context(), &registry, ProcessOrder, OrderInput{OrderID: "1042"}, start)
if err != nil {
	t.Fatal(err)
}
if err := worker.ReplayExport(t.Context(), &registry, run.History); err != nil {
	t.Fatal(err)
}
```

`run.Result` é o resultado tipado. Quando o workflow devolve um erro, a chamada
o devolve com o histórico da execução que falhou. Ela suporta atividades
bem-sucedidas com opções padrão, atividades locais bem-sucedidas e temporizadores
sequenciais. O fake de uma atividade local é executado uma vez, e o histórico a
registra como o Native faz. Um fake ausente, um fake que falha ou qualquer outro
comando devolve um erro com o histórico registrado até aquele ponto. Dê a cada
teste paralelo o seu próprio `Registry`.

## Teste com um servidor de desenvolvimento {#testing}

O módulo `workflowtest` (`v1.19.16`) inicia, para cada teste, um servidor de
desenvolvimento `dw` isolado, com uma porta de loopback livre, seus próprios
dados SQLite e um token novo. No primeiro uso, ele baixa e verifica a CLI 2.39.0
fixada, cujo servidor incorpora o Native Server 3.74.0:

```go
server := workflowtest.StartDevServer(t)
cfg := client.Config{Endpoint: server.Endpoint(), Token: server.Token()}
```

`server.ExportHistory(ctx, workflowID, runID)` captura uma execução como
exportação de histórico para `worker.ReplayExport`. `server.Restart(t)` para o
servidor e o inicia de novo no lugar, com o mesmo endereço e os mesmos dados,
para que um teste possa verificar que uma execução sobrevive a uma
reinicialização do Server.

## Verifique o código de workflow com workflowcheck {#workflowcheck}

O módulo `analyzer` (`v0.2.0`) oferece o `workflowcheck`, um analisador do
`go vet` para código de workflow inseguro no replay. Compile-o e execute-o nos
seus pacotes de workflow:

```sh
go install go.durable-workflow.com/sdk/analyzer/cmd/workflowcheck@v0.2.0
go vet -vettool="$(go env GOPATH)/bin/workflowcheck" ./workflows/...
```

Ele verifica as funções cujo primeiro parâmetro é um `workflow.Context` ou um
`workflow.ReadOnlyContext`, e as chamadas que elas fazem dentro do pacote, em
busca de horário do relógio do sistema, valores aleatórios, iteração sobre
mapas, goroutines e canais, e I/O comum de sistema de arquivos, HTTP e banco de
dados. Também verifica operações duráveis em handlers somente leitura,
predicados de condição e callbacks de `SideEffect`. Um pacote sem funções de
workflow produz um diagnóstico, para que uma seleção errada de pacotes fique
visível na CI. O código alcançado por despacho dinâmico ou por outro pacote
ainda precisa de revisão e de testes de replay. `analyzer.WorkflowCheck` é o
`*analysis.Analyzer` para o seu próprio driver.

## Estabilidade da API {#api-stability}

O SDK Go segue o versionamento semântico. Na v1, os identificadores exportados
mantêm seu significado, exceto aqueles cuja documentação tem um parágrafo `Experimental:`,
que podem mudar em uma versão minor:

- o pacote `worker/interop`
- `workflow.ErrSelectionLost`
- `worker.Config.StartWorkflowTrace` e `worker.WorkflowTrace`
- `worker.ShapeMismatch.ConformanceReport` e `worker.ShapeMismatchReport`

As opções são uma única struct, e as operações que normalmente não precisam de
opções têm uma forma curta e uma forma `WithOptions`. As durações são
`time.Duration`. Os valores do Server vindos de um conjunto fechado são strings
tipadas com constantes: `dw.RunStatus`, `dw.ClosedReason` e `dw.TimeoutKind`.
`metrics.Recorder` e `payload.Protector` não ganharão métodos; capacidades
futuras chegam como interfaces opcionais.
[Atualizando para a v1](https://github.com/durable-workflow/sdk-go/blob/v1.0.0/docs/upgrading-to-v1.md)
lista todas as mudanças desde a v0.33.

## Ainda não suportado {#not-yet-supported}

A versão 1.21.0 não oferece:

- seleção da primeira conclusão sobre mais de dois futures, ou sobre pares
  diferentes dos que `workflow.Select` lista
- esperas de condição em um grupo com outros tipos, ou grupos de esperas de
  condição em um workflow que tem handlers de atualização
- entrega de cancelamento a um grupo que contém um workflow filho, ou a uma
  seleção com um membro filho ou sinal
- registro de atributos de busca; consulte
  [Atributos de busca](../features/search-attributes.md)

Cada recurso chega a este guia quando fica disponível no branch principal do
SDK.

## Integração com Laravel Go {#laravel-go}

A [integração com Laravel Go](https://github.com/durable-workflow/sdk-go/releases/tag/integrations/laravel/v0.14.0) conecta um aplicativo Laravel Go ao Durable Workflow. Ela exige Go 1.27 ou posterior. Crie um aplicativo, visualize as alterações do instalador e aplique-as.

```sh
laravel new --go my-app
cd my-app
go run go.durable-workflow.com/sdk/integrations/laravel/cmd/install@v0.14.0 --dry-run
go run go.durable-workflow.com/sdk/integrations/laravel/cmd/install@v0.14.0
```

O instalador registra o pacote e cria uma função `durable.Register` para seus workflows e atividades. Adicione seus handlers nessa função e [configure o banco de dados do aplicativo Laravel](https://laravel.com/go/docs/installation#databases-and-migrations). Inicie o servidor local do Durable Workflow em um terminal.

```sh
dw server:start-dev
```

Em um segundo terminal, inicie o Laravel a partir do diretório do aplicativo.

```sh
laravel dev
```

A integração lê as [variáveis de ambiente compartilhadas pelos SDKs](./sdk-environment.md). O Laravel inicia o worker e o recarrega quando o código Go muda. No encerramento, o worker para de consultar a fila e dá tempo para que o trabalho em andamento termine. A fila de tarefas padrão é `default`. Consulte a [configuração manual](https://github.com/durable-workflow/sdk-go/tree/integrations/laravel/v0.14.0/integrations/laravel#manual-setup) e o [exemplo de aprovação](https://github.com/durable-workflow/sdk-go/tree/integrations/laravel/v0.14.0/integrations/laravel/examples/approval) para credenciais locais, inicialização personalizada e handlers de requisições.

Use um link de sinal assinado para aprovações enviadas por e-mail. Ao abri-lo, a pessoa vê um formulário de confirmação. Envios repetidos registram um único sinal na execução selecionada. [Links de sinal assinados](https://github.com/durable-workflow/sdk-go/blob/integrations/laravel/v0.14.0/integrations/laravel/README.md#signed-signal-links)

## Leitura complementar {#further-reading}

- [Site do SDK Go](https://go.durable-workflow.com/)
- [Código-fonte e README do SDK Go](https://github.com/durable-workflow/sdk-go)
- [O que cada SDK suporta](/docs/capabilities/)
- [Protocolo de workers](./worker-protocol.md)
- [Protocolo Avro Value](./avro-value-protocol.md)
- [Neutralidade dos SDKs](/docs/sdk-neutrality/)
