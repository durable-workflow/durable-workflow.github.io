---
sidebar_position: 6
title: SDK Go (prévia)
description: Conheça a prévia do SDK Go para Durable Workflow, sua API tipada de workflows, atividades, sinais, consultas e atualizações, e o que ele já suporta.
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

# SDK Go (prévia)

:::caution Prévia

O SDK Go `v0.35.0` é uma prévia para desenvolvimento e avaliação. A API está congelada para a v1: as versões seguintes mantêm essas assinaturas, exceto os identificadores documentados como `Experimental:`. [Atualizando para a v1](https://github.com/durable-workflow/sdk-go/blob/v0.35.0/docs/upgrading-to-v1.md) lista as mudanças desde a v0.33. Os critérios de qualificação para encerrar a fase de prévia foram atendidos: o replay entre versões, a recuperação completa de erros de decodificação e os testes do ciclo de vida dos workers com o SDK instalado. [Qualificação da prévia](https://github.com/durable-workflow/sdk-go/issues/1#issuecomment-7640612456) · [Trabalho restante para a v1](https://github.com/durable-workflow/sdk-go/issues/245).

:::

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

Use o [Índice de capacidades 2.0](/docs/capabilities/) para comparar os SDKs.
Esta página trata apenas do que o SDK Go suporta hoje.

## Pacotes {#packages}

| Caminho de importação | Conteúdo |
| --- | --- |
| `go.durable-workflow.com/sdk` | Referências tipadas (`Workflow`, `Activity`, `Signal`, `Query`, `Update`), `Unit` e `ApplicationError`. O nome do pacote é `durableworkflow`; os exemplos o importam como `dw`. |
| `go.durable-workflow.com/sdk/workflow` | Operações de workflow seguras para replay e `workflow.Context`. |
| `go.durable-workflow.com/sdk/worker` | O registro, o `Worker` gerenciado, os auxiliares de atividade e o replayer offline. |
| `go.durable-workflow.com/sdk/client` | Início de execuções e envio de sinais, consultas, atualizações e pedidos de cancelamento. O cliente nunca importa código de worker. |
| `go.durable-workflow.com/sdk/metrics` | A interface `Recorder` e os nomes de métricas compartilhados. |
| `go.durable-workflow.com/sdk/payload` | `Codec` e a interface `Protector` para proteção de payload. |
| `go.durable-workflow.com/sdk/payloadcrypto` | Um módulo separado com um chaveiro XChaCha20-Poly1305 para `payload.Codec`. |
| `go.durable-workflow.com/sdk/otel` | Um módulo separado que adapta um meter do OpenTelemetry para `metrics.Recorder`. |
| `go.durable-workflow.com/sdk/workflowtest` | Um módulo separado que inicia um servidor de desenvolvimento isolado para testes. |

O módulo principal depende apenas da biblioteca padrão do Go. Os payloads usam
o formato Avro `Value` compartilhado, então um worker Go troca entradas e
resultados com workers PHP, Python e Rust.

## Instalação {#install}

Instale a prévia publicada no seu módulo Go:

```sh
go get go.durable-workflow.com/sdk@v0.35.0
```

## Execute o primeiro workflow {#run-from-source}

Você precisa do Go 1.26 ou 1.27, do `curl` e do
[CLI do Durable Workflow](./cli.mdx), que fornece o servidor de
desenvolvimento. Use o CLI 2.17.0 neste exemplo. Inicie
o servidor em um terminal com um arquivo de token privado:

```sh
workdir=$(mktemp -d)
printf '%s\n' "$workdir"
(umask 077; openssl rand -hex 24 > "$workdir/token")
dw server:start-dev --host=127.0.0.1 --port=0 --db=sqlite \
  --data-dir="$workdir/data" --token-file="$workdir/token"
```

Em um segundo terminal, abra um diretório vazio. Substitua `PORT` pela porta anunciada pelo servidor e `/path/to/workdir` pelo diretório exibido no primeiro terminal:

```sh
curl -fsSLo main.go https://raw.githubusercontent.com/durable-workflow/sdk-go/v0.35.0/examples/firstworkflow/main.go
go mod init hello-workflow
go get go.durable-workflow.com/sdk@v0.35.0
DW_ENDPOINT="http://127.0.0.1:PORT" DW_AUTH_TOKEN="$(cat /path/to/workdir/token)" go run .
```

O exemplo registra um worker Go, inicia uma execução, conclui a tarefa de
workflow e exibe `Hello, Durable Workflow!`.

O [guia de início rápido do repositório](https://github.com/durable-workflow/sdk-go/tree/v0.35.0#run-your-first-workflow) também mostra como executar o exemplo a partir de uma cópia local do repositório.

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
| `workflow.CallActivityWithOptions(ctx, ref, input, options)` | Define a fila, os prazos e a política de novas tentativas para esta chamada de atividade. |
| `workflow.CallChildWorkflow(ctx, ref, input)` | Inicia um workflow filho na fila do pai e aguarda seu resultado tipado. |
| `workflow.Sleep(ctx, duration)` | Aguarda um temporizador durável. A duração é um número inteiro positivo de segundos. |
| `workflow.AwaitSignal(ctx, ref)` | Aguarda a próxima entrada de um sinal. |
| `workflow.AwaitCondition(ctx, options, predicate)` | Aguarda até que um predicado sobre o estado do workflow seja verdadeiro, com tempo limite opcional. |
| `workflow.SideEffect(ctx, callback)` | Registra uma vez um valor não determinístico e o reutiliza no replay. |
| `workflow.Patched(ctx, changeID)` | Reproduz uma decisão de patch registrada. A ativação gradual exige um servidor nativo que negocie o protocolo 1.24. |
| `workflow.ContinueAsNew(ctx, input)` | Encerra a execução e inicia uma nova execução do mesmo workflow na mesma fila. |
| `ctx.Now()` | Devolve o horário do workflow reproduzido no replay. |
| `workflow.WithValue(ctx, key, value)` | Anexa um valor com escopo de workflow que os handlers de sinal e de atualização podem ler. |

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
	return workflow.CallActivity(ctx, ChargeCard, ChargeInput{OrderID: input.OrderID})
}
```

Devolva imediatamente o erro de cada operação durável. O SDK usa esse erro para
suspender o workflow na operação e retomá-lo na próxima tarefa.

O código de workflow precisa ser determinístico. Leia o horário com
`ctx.Now()`, gere valores aleatórios dentro de `workflow.SideEffect` e faça I/O
em atividades. Não inicie goroutines, não use canais nem `select` entre
operações duráveis e não leia o relógio do sistema. O worker controla as
goroutines de cada tarefa de workflow e faz o replay da tarefa do zero a partir
do histórico.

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

Grupos paralelos e a seleção da primeira conclusão são parcialmente suportados. Consulte [Ainda não suportado](#not-yet-supported) para ver os limites restantes.

## Atividades {#activities}

A partir do Native Server 3.35.0, atividades remotas recém-agendadas sem prazo de início à conclusão, de agendamento à conclusão ou de heartbeat têm um prazo padrão de uma hora por tentativa. Consulte a [configuração do namespace e as regras de prazo](./activity-options.md#default-remote-activity-deadline).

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
- **Cancelamento e prazos.** O contexto da atividade termina quando a
  tentativa para. `context.Cause(ctx)` informa o motivo:
  `worker.ErrActivityCancelled` quando o Server cancela a tentativa,
  `worker.ErrActivityWorkerLost` quando o Server recusa a reivindicação do
  worker, `worker.ErrWorkerShutdown` quando o worker para, ou um
  `*worker.ActivityTimeoutError` com o `Kind` do tempo limite.
- **Novas tentativas e tempos limite.** Use `workflow.CallActivityWithOptions(ctx, ref, input, options)` para definir a fila, os prazos e a política de novas tentativas. Os tempos limite e os intervalos entre tentativas usam segundos inteiros.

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

`Config` também aceita `Namespace` (padrão `default`), um
`HTTPClient`, um `Logger` (`*slog.Logger`), um gravador `Metrics` e
`WorkflowWarningAfter`, que registra um aviso no log quando o código de
workflow passa mais de cinco segundos sem chegar a uma operação durável.

Reutilizar um `WorkerID` substitui o fencing da encarnação anterior no mesmo
namespace. Para scripts e testes, `worker.Register` devolve um `Registration`
cujos métodos `RunOneWorkflow`, `RunOneActivity` e `RunOneQuery` processam uma
tarefa cada, e `Deregister` o libera.

Use `worker.RegisterWorkflowWithOptions` com
`WorkflowRegistrationOptions{Revision: ...}` para dar a um workflow uma revisão de
replay definida por você. As mesmas opções levam `Aliases`. Mantenha a revisão quando um build equivalente mover
ou recompilar o workflow, e altere-a depois de uma mudança intencional no seu
comportamento de replay.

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

Se uma requisição falhar, `*client.UpdateRequestError` mantém o `RequestID`
para que você possa repetir o mesmo envio. Uma atualização que falha devolve
`*client.UpdateFailedError` com `FailureID` e `FailureMessage`. Quando o
worker não consegue decodificar a entrada de uma nova atualização, ele faz essa
atualização falhar com `update_argument_decode_failed` antes de chamar o
handler, e a execução continua.

## Cancelamento {#cancellation}

Peça pelo cliente o cancelamento cooperativo de uma execução selecionada:

```go
receipt, err := handle.RequestCancellation(ctx, client.CancellationOptions{
	Reason:         "customer cancelled",
	CleanupTimeout: 30 * time.Second,
})
```

O recibo contém `RequestID`, `RequestedAt`, `CleanupDeadline` e um indicador
`Duplicate` para um pedido repetido. Um worker que executa workflows aceita o
cancelamento cooperativo no Native Server 3.42.0 e posterior, que anuncia
`workflow_cancellation_turn_release`. Um worker que também executa atividades
precisa além disso de `activity_cancellation_acknowledgement`. No código de
workflow, uma espera durável por uma atividade, workflow filho, condição,
temporizador ou sinal passa então a devolver um `*workflow.CancellationError`.
Execute qualquer limpeza necessária e devolva esse erro. Defina
`CancellationPolicy` em `workflow.ActivityOptions` ou em
`workflow.ChildWorkflowOptions` para escolher se o workflow aguarda a atividade
ou o filho parar. As atividades observam o cancelamento por meio de
`worker.ErrActivityCancelled`.

Para parar uma execução imediatamente, sem limpeza, force o término:

```go
receipt, err := handle.Terminate(ctx, client.TerminationOptions{Reason: "duplicate order"})
```

A execução é encerrada com o status `terminated`, e `receipt.CommandID`
identifica o comando do servidor. O motivo é opcional, com até 1000
caracteres. Uma execução já encerrada é recusada com um `*client.Error` cujo
`Code` é `run_not_active`, e uma execução que não é mais a atual, com
`historical_run_command_rejected`.

## Erros {#errors}

- **Falhas de atividade.** Devolva um `*dw.ApplicationError` para controlar
  como uma falha atravessa os limites entre processos. Seus campos `Type`,
  `Message`, o indicador `NonRetryable` e `Details` são informados ao Server, e
  `Cause` continua disponível para `errors.Is` e `errors.As` no processo.
  `NonRetryable` é respeitado em qualquer ponto de uma cadeia de wrapping.
  Outros erros são informados com o tipo `GoActivityFailure`.
- **Resultados da atividade.** No código do workflow, use `errors.As` para ler uma falha final ou um tempo limite registrado como `*dw.ActivityError`. Em uma falha da aplicação, `Cause` contém o tipo portável, a mensagem, o indicador de nova tentativa e os detalhes decodificados. Um tempo limite tem um `TimeoutKind` e deixa `Cause` como `nil`. Para uma falha da aplicação, use `errors.As` com um destino do tipo `*dw.ApplicationError`.
- **Erros de workflow.** Um erro devolvido por um workflow faz a execução
  falhar. Um `*dw.ApplicationError` em qualquer ponto da cadeia de wrapping
  fornece o tipo, a mensagem, a decisão de nova tentativa e os detalhes da
  falha. Qualquer outro erro faz a execução falhar com o tipo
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
nativo. O replayer offline usa o mesmo comparador de comandos e o mesmo
registro do worker em execução, e `ReplayOptions.MaxBundleBytes` limita o
tamanho da exportação.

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

As rotas são templates limitados, como
`/workflows/{workflow_id}/runs/{run_id}`. Mantenha limitado o conjunto de nomes
de filas de tarefas para controlar a cardinalidade dos rótulos. Deixe `Metrics`
como nil para desativar a gravação. O módulo `otel` oferece `NewRecorder` para
um meter do OpenTelemetry.

O cliente e o worker aceitam um `*slog.Logger`. Os logs de falha de tarefas do
worker trazem a identidade da tarefa e um código de falha tipado, e não o texto
do erro, que poderia conter valores de payload.

## Teste com um servidor de desenvolvimento {#testing}

O módulo `workflowtest` inicia, para cada teste, um servidor de desenvolvimento
`dw` isolado e de versão fixa, com uma porta de loopback livre, seus próprios
dados SQLite e um token novo:

```go
server := workflowtest.StartDevServer(t)
cfg := client.Config{Endpoint: server.Endpoint(), Token: server.Token()}
```

`server.ExportHistory(ctx, workflowID, runID)` captura uma execução como
exportação de histórico para `worker.ReplayExport`.

## Ainda não suportado {#not-yet-supported}

A prévia ainda não oferece:

- grupos paralelos de workflows filhos, nem grupos mistos ou aninhados.
  `workflow.Parallel` agrupa atividades, temporizadores ou esperas de condição
  de um único tipo, e `workflow.All` agrupa atividades preparadas.
- seleção da primeira conclusão além de um future de atividade contra um
  future de temporizador em `workflow.Select`
- grupos paralelos ou seleção em um workflow que tem handlers de atualização
  ou recebe cancelamento
- atividades locais
- um auxiliar de compensação de saga. Capture o erro da atividade ou do
  workflow filho e execute você mesmo as compensações.
- signal-with-start, nem o envio de sinais a outro workflow a partir do código
  de workflow
- operações de serviço entre namespaces
- operações de listagem, redrive e uso de versões no cliente
- descarregamento automático para armazenamento externo de payloads. Chame
  `Offload` em um sinal ou atualização preparados para armazenar sua entrada.
- spans de rastreamento integrados para tarefas e tentativas.
  `Config.StartWorkflowTrace` repassa o contexto de rastreamento
  da reivindicação de um workflow ao seu próprio tracer.
- streams de workflow, agendamentos, sessões de worker e execução sticky

Cada recurso chega a este guia quando fica disponível no branch principal do
SDK.

## Integração com Laravel Go {#laravel-go}

A [prévia da integração com Laravel Go](https://github.com/durable-workflow/sdk-go/releases/tag/integrations/laravel/v0.10.0) conecta um aplicativo Laravel Go ao Durable Workflow. Ela exige Go 1.27 ou posterior. Crie um aplicativo, visualize as alterações do instalador e aplique-as.

```sh
laravel new --go my-app
cd my-app
go run go.durable-workflow.com/sdk/integrations/laravel/cmd/install@v0.10.0 --dry-run
go run go.durable-workflow.com/sdk/integrations/laravel/cmd/install@v0.10.0
```

O instalador registra o pacote e cria uma função `durable.Register` para seus workflows e atividades. Adicione seus handlers nessa função e [configure o banco de dados do aplicativo Laravel](https://laravel.com/go/docs/installation#databases-and-migrations). Inicie o servidor local do Durable Workflow em um terminal.

```sh
dw server:start-dev
```

Em um segundo terminal, inicie o Laravel a partir do diretório do aplicativo.

```sh
laravel dev
```

A integração lê as [variáveis de ambiente compartilhadas pelos SDKs](./sdk-environment.md). O Laravel inicia o worker e o recarrega quando o código Go muda. No encerramento, o worker para de consultar a fila e dá tempo para que o trabalho em andamento termine. A fila de tarefas padrão é `default`. Consulte a [configuração manual](https://github.com/durable-workflow/sdk-go/tree/integrations/laravel/v0.10.0/integrations/laravel#manual-setup) e o [exemplo de aprovação](https://github.com/durable-workflow/sdk-go/tree/integrations/laravel/v0.10.0/integrations/laravel/examples/approval) para credenciais locais, inicialização personalizada e handlers de requisições.

Use um link de sinal assinado para aprovações enviadas por e-mail. Ao abri-lo, a pessoa vê um formulário de confirmação. Envios repetidos registram um único sinal na execução selecionada. [Links de sinal assinados](https://github.com/durable-workflow/sdk-go/blob/integrations/laravel/v0.10.0/integrations/laravel/README.md#signed-signal-links)

## Leitura complementar

- [Site do SDK Go](https://go.durable-workflow.com/)
- [Código-fonte e README do SDK Go](https://github.com/durable-workflow/sdk-go)
- [Índice de capacidades 2.0](/docs/capabilities/)
- [Protocolo de workers](./worker-protocol.md)
- [Protocolo Avro Value](./avro-value-protocol.md)
- [Neutralidade dos SDKs](/docs/sdk-neutrality/)
