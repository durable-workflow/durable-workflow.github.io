---
sidebar_position: 2.3
title: Padrões de workflow
description: Cinco problemas comuns e o workflow durável que resolve cada um. Aprovações com prazo, loops de agentes de IA que continuam depois de uma queda, colunas de status varridas por cron, reversões entre vários serviços e timeouts em serverless.
tags:
  - patterns
  - workflows
  - human-in-the-loop
  - agents
keywords:
  - workflow de aprovação humana com timeout
  - recuperação de loop de agente de IA após queda
  - substituir cron job e coluna de status
  - exemplo de saga distribuída
  - como contornar o timeout de função serverless
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Padrões de workflow {#workflow-patterns}

Comece pelo problema que você tem:

- [Alguém precisa aprovar isso e pode nunca responder](#approval-with-deadline)
- [Meu loop de agente cai no meio do caminho](#ai-agent-loop)
- [Um cron job vive varrendo uma coluna de status](#status-column-and-cron)
- [A etapa três falhou, e as etapas um e dois estão em outros serviços](#distributed-saga)
- [O trabalho demora mais do que minha função pode rodar](#serverless-timeout)

Os exemplos mostram o código do workflow ou do cliente de cada padrão. Para rodar um
deles, registre-o em um worker, junto com as atividades que ele cita, como no guia
[Primeiros passos](./quickstart.md).

Três regras valem para todos os padrões desta página:

- **Etapas concluídas não se repetem.** O Server registra o resultado de cada atividade.
  Depois de uma queda, o workflow faz o replay, lê os resultados registrados e continua
  na primeira etapa que ainda não tem um.
- **A etapa que estava rodando pode rodar de novo.** Uma atividade pode ser repetida
  mesmo depois de já ter feito o trabalho. Use o
  [ID de execução da atividade](./constraints/execution-guarantees.md#default-idempotency-surfaces)
  como chave de idempotência sempre que uma repetição puder causar estrago.
- **Uma atividade é tentada de novo até dar certo.** Seu código só vê a falha quando ela
  desiste. Diga quando isso deve acontecer, com um
  [limite ou um erro que não admite retentativa](./defining-workflows/activities.md#options).

## Aprovações com prazo {#approval-with-deadline}

**O problema.** Uma despesa depende da decisão de um gerente. O gerente está de férias.
Alguém precisa perceber, cobrar uma resposta e passar o pedido adiante.

**O workflow.** Pergunte a um aprovador, espere dois dias e então pergunte ao próximo. Se
ninguém responder, o pedido expira. A espera é um temporizador durável no Server, então
nenhum worker fica parado esperando, e um deploy nesse meio-tempo não muda nada.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package expenses

import (
	"errors"
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

const answerWithin = 48 * time.Hour

type Expense struct {
	ID string `json:"id"`
}

type Request struct {
	ExpenseID string `json:"expense_id"`
	Approver  string `json:"approver"`
}

type Decision struct {
	Outcome string `json:"outcome"` // "approved" or "rejected"
	By      string `json:"by"`
}

type decisionKey struct{}

var (
	Approval = dw.Workflow[Expense, string]("expenses.approval")
	Ask      = dw.Activity[Request, string]("expenses.ask")
	Decide   = dw.Signal[Decision]("decide")
)

func approval(ctx workflow.Context, expense Expense) (string, error) {
	decision := &Decision{}
	ctx = workflow.WithValue(ctx, decisionKey{}, decision)

	for _, approver := range []string{"manager", "director"} {
		if _, err := workflow.CallActivity(ctx, Ask, Request{expense.ID, approver}); err != nil {
			return "", err
		}
		answered, err := workflow.AwaitCondition(ctx, workflow.ConditionOptions{
			Key: "decision-" + approver, Revision: "v1", Timeout: answerWithin,
		}, func() bool { return decision.Outcome != "" })
		if err != nil {
			return "", err
		}
		if answered {
			return decision.Outcome + " by " + decision.By, nil
		}
	}
	return "expired", nil
}

func Register(registry *worker.Registry) error {
	return errors.Join(
		worker.RegisterWorkflow(registry, Approval, approval),
		worker.RegisterSignal(registry, Approval, Decide, func(ctx workflow.Context, input Decision) error {
			*ctx.Value(decisionKey{}).(*Decision) = input
			return nil
		}),
	)
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Signal;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class ExpenseApprovalWorkflow
{
    private const ANSWER_WITHIN = '48 hours';

    #[Workflow('expenses.approval')]
    public function run(WorkflowContext $context, string $expenseId): string
    {
        foreach (['manager', 'director'] as $approver) {
            $context->activity('expenses.ask', [$expenseId, $approver]);
            $answered = $context->waitCondition(
                static fn (): bool => $context->signals('decide') !== [],
                key: "decision-{$approver}",
                timeout: self::ANSWER_WITHIN,
            );
            if ($answered) {
                [$outcome, $by] = $context->signals('decide')[0];

                return "{$outcome} by {$by}";
            }
        }

        return 'expired';
    }

    #[Signal('decide')]
    public function decide(string $outcome, string $by): void
    {
    }
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow

ANSWER_WITHIN = 48 * 3600


@workflow.defn(name="expenses.approval")
class ExpenseApproval:
    def __init__(self) -> None:
        self.decision: tuple[str, str] | None = None

    @workflow.signal("decide")
    def decide(self, outcome: str, by: str) -> None:
        self.decision = (outcome, by)

    def run(self, ctx, expense_id):
        for approver in ["manager", "director"]:
            yield ctx.schedule_activity("expenses.ask", [expense_id, approver])
            answered = yield ctx.wait_condition(
                lambda: self.decision is not None,
                key=f"decision-{approver}",
                timeout=ANSWER_WITHIN,
            )
            if answered:
                outcome, by = self.decision
                return f"{outcome} by {by}"
        return "expired"
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use std::time::Duration;

use durable_workflow::{json, Worker};

const ANSWER_WITHIN: Duration = Duration::from_secs(48 * 3600);

pub fn register(worker: &mut Worker) -> durable_workflow::Result<()> {
    worker.register_workflow("expenses.approval", |ctx, input| async move {
        let expense_id = input[0].clone();
        for approver in ["manager", "director"] {
            ctx.activity("expenses.ask", json!([expense_id.clone(), approver])).await?;
            if let Some(decision) = ctx.next_signal("decide").timeout(ANSWER_WITHIN).await? {
                let outcome = decision[0].as_str().unwrap_or_default();
                let by = decision[1].as_str().unwrap_or_default();
                return Ok(json!(format!("{outcome} by {by}")));
            }
        }
        Ok(json!("expired"))
    });
    worker.declare_workflow_signal::<(String, String)>("expenses.approval", "decide")
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="expense-approval.ts"
import { defineActivity, defineSignal, defineWorkflow } from '@durable-workflow/sdk/workflow';

const ANSWER_WITHIN = 48 * 3600;

export const ask = defineActivity<[expenseId: string, approver: string], string>('expenses.ask');
export const decide = defineSignal<[outcome: string, by: string]>('decide');

export const expenseApproval = defineWorkflow(
  'expenses.approval',
  async (ctx, expenseId: string) => {
    for (const approver of ['manager', 'director']) {
      await ctx.activity(ask, expenseId, approver);
      const decision = await ctx.waitForSignal(decide, { timeout: ANSWER_WITHIN });
      if (decision !== null) {
        const [outcome, by] = decision;
        return `${outcome} by ${by}`;
      }
    }
    return 'expired';
  },
  { signals: [decide] },
);
```

</TabItem>
</Tabs>

Sua página de aprovação envia o sinal `decide` quando alguém clica em um botão. Verifique
quem é a pessoa antes de enviá-lo: o nome dentro de um sinal é só um dado.

**Leia mais:** [Sinais](./features/signals.md) · [Esperar por uma
condição](./features/condition-waits.md) · [Quem pode enviar um
sinal](./features/signals.md#sender-identity-and-authorization)

## Loops de agentes de IA que continuam de onde pararam {#ai-agent-loop}

**O problema.** Um agente chama um modelo, roda uma ferramenta e começa outra volta. O
processo morre no turno 14. A conversa estava na memória, então você recomeça do turno um:
paga duas vezes pelas mesmas chamadas ao modelo, e as ferramentas agem duas vezes.

**O workflow.** O loop é código de workflow. Cada chamada ao modelo e cada chamada de
ferramenta é uma atividade. Depois de uma queda, o loop passa por replay, e os turnos
registrados voltam sem chamar o modelo nem as ferramentas.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package agents

import (
	"fmt"
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

const maxTurns = 20

type Goal struct {
	Text string `json:"text"`
}

type Message struct {
	Role    string `json:"role"`
	Content string `json:"content"`
}

type Conversation struct {
	Messages []Message `json:"messages"`
}

// Reply holds a final answer, or the tool the model wants to run.
type Reply struct {
	Answer string `json:"answer"`
	Tool   string `json:"tool"`
	Input  string `json:"input"`
}

type ToolCall struct {
	Tool  string `json:"tool"`
	Input string `json:"input"`
}

var (
	RunAgent  = dw.Workflow[Goal, string]("agent.run")
	CallModel = dw.Activity[Conversation, Reply]("agent.model")
	CallTool  = dw.Activity[ToolCall, string]("agent.tool")
)

func runAgent(ctx workflow.Context, goal Goal) (string, error) {
	options := workflow.ActivityOptions{
		StartToCloseTimeout: 2 * time.Minute,
		RetryPolicy: &workflow.ActivityRetryPolicy{
			MaxAttempts: 5, Backoff: []time.Duration{2 * time.Second, 10 * time.Second, 30 * time.Second},
		},
	}
	conversation := Conversation{Messages: []Message{{Role: "user", Content: goal.Text}}}

	for range maxTurns {
		reply, err := workflow.CallActivityWithOptions(ctx, CallModel, conversation, options)
		if err != nil {
			return "", err
		}
		if reply.Tool == "" {
			return reply.Answer, nil
		}
		result, err := workflow.CallActivityWithOptions(ctx, CallTool, ToolCall{reply.Tool, reply.Input}, options)
		if err != nil {
			return "", err
		}
		conversation.Messages = append(conversation.Messages,
			Message{Role: "assistant", Content: reply.Tool + ": " + reply.Input},
			Message{Role: "tool", Content: result},
		)
	}
	return fmt.Sprintf("stopped after %d turns", maxTurns), nil
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class AgentWorkflow
{
    private const MAX_TURNS = 20;

    private const OPTIONS = [
        'start_to_close_timeout' => 120,
        'retry_policy' => ['max_attempts' => 5, 'backoff_seconds' => [2, 10, 30]],
    ];

    #[Workflow('agent.run')]
    public function run(WorkflowContext $context, string $goal): string
    {
        $messages = [['role' => 'user', 'content' => $goal]];

        for ($turn = 0; $turn < self::MAX_TURNS; $turn++) {
            // The model replies with a final answer, or with the tool it wants to run.
            $reply = $context->activity('agent.model', [$messages], self::OPTIONS);
            if ($reply['tool'] === '') {
                return $reply['answer'];
            }
            $result = $context->activity('agent.tool', [$reply['tool'], $reply['input']], self::OPTIONS);
            $messages[] = ['role' => 'assistant', 'content' => "{$reply['tool']}: {$reply['input']}"];
            $messages[] = ['role' => 'tool', 'content' => $result];
        }

        return 'stopped after '.self::MAX_TURNS.' turns';
    }
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import ActivityRetryPolicy, workflow

MAX_TURNS = 20


@workflow.defn(name="agent.run")
class Agent:
    def run(self, ctx, goal):
        options = {
            "start_to_close_timeout": 120,
            "retry_policy": ActivityRetryPolicy(max_attempts=5, backoff_seconds=[2, 10, 30]),
        }
        messages = [{"role": "user", "content": goal}]

        for _ in range(MAX_TURNS):
            # The model replies with a final answer, or with the tool it wants to run.
            reply = yield ctx.schedule_activity("agent.model", [messages], **options)
            if not reply["tool"]:
                return reply["answer"]
            result = yield ctx.schedule_activity("agent.tool", [reply["tool"], reply["input"]], **options)
            messages = [
                *messages,
                {"role": "assistant", "content": f"{reply['tool']}: {reply['input']}"},
                {"role": "tool", "content": result},
            ]
        return f"stopped after {MAX_TURNS} turns"
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use std::time::Duration;

use durable_workflow::{json, ActivityOptions, ActivityRetryPolicy, Worker};

const MAX_TURNS: usize = 20;

pub fn register(worker: &mut Worker) {
    worker.register_workflow("agent.run", |ctx, input| async move {
        let options = ActivityOptions::new()
            .start_to_close_timeout(Duration::from_secs(120))
            .retry_policy(
                ActivityRetryPolicy::new(5).backoff_intervals([2, 10, 30].map(Duration::from_secs)),
            );
        let mut messages = vec![json!({"role": "user", "content": input[0].clone()})];

        for _ in 0..MAX_TURNS {
            // The model replies with a final answer, or with the tool it wants to run.
            let reply = ctx
                .activity_with_options("agent.model", options.clone(), json!([messages.clone()]))
                .await?;
            let tool = reply["tool"].as_str().unwrap_or_default().to_owned();
            if tool.is_empty() {
                return Ok(reply["answer"].clone());
            }
            let argument = reply["input"].as_str().unwrap_or_default().to_owned();
            let result = ctx
                .activity_with_options("agent.tool", options.clone(), json!([tool.clone(), argument.clone()]))
                .await?;
            messages.push(json!({"role": "assistant", "content": format!("{tool}: {argument}")}));
            messages.push(json!({"role": "tool", "content": result}));
        }
        Ok(json!(format!("stopped after {MAX_TURNS} turns")))
    });
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="agent.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const MAX_TURNS = 20;

export type Message = { role: string; content: string };
// A final answer, or the tool the model wants to run.
export type Reply = { answer: string; tool: string; input: string };

const options = {
  startToCloseTimeout: 120,
  retryPolicy: { maxAttempts: 5, backoffSeconds: [2, 10, 30] },
};
export const callModel = defineActivity<[messages: Message[]], Reply>('agent.model', options);
export const callTool = defineActivity<[tool: string, input: string], string>('agent.tool', options);

export const agent = defineWorkflow('agent.run', async (ctx, goal: string) => {
  const messages: Message[] = [{ role: 'user', content: goal }];

  for (let turn = 0; turn < MAX_TURNS; turn += 1) {
    const reply = await ctx.activity(callModel, messages);
    if (reply.tool === '') return reply.answer;

    const result = await ctx.activity(callTool, reply.tool, reply.input);
    messages.push({ role: 'assistant', content: `${reply.tool}: ${reply.input}` });
    messages.push({ role: 'tool', content: result });
  }
  return `stopped after ${MAX_TURNS} turns`;
});
```

</TabItem>
</Tabs>

Pontos de atenção:

- **O turno em andamento pode rodar de novo.** Se o worker morrer durante uma chamada ao
  modelo, a política de retentativa refaz essa chamada, que pode trazer uma resposta diferente. Isso é seguro,
  porque a primeira resposta nunca chegou a ser registrada. Uma ferramenta que altera
  alguma coisa precisa de uma chave de idempotência.
- **Mantenha um limite de turnos.** O loop acima para no 20. Para um agente que roda por
  dias, use [continuar como novo](./features/continue-as-new.md) para começar um histórico
  do zero.
- **As conversas crescem.** Este loop envia a conversa inteira em cada chamada ao modelo,
  então cada turno a registra de novo. Passe uma referência a uma transcrição que você
  mesmo armazena ou ative o
  [armazenamento externo de payloads](./features/external-payload-storage.md). O Server
  grava esses payloads em um diretório, então vários nós do Server precisam de um mesmo
  volume compartilhado.
- **Ferramentas perigosas precisam de uma pessoa.** Coloque uma
  [aprovação](#approval-with-deadline) antes da chamada da ferramenta.

**Leia mais:** [Heartbeats](./features/heartbeats.md) para chamadas de ferramenta demoradas ·
[Streams de workflow](./polyglot/workflow-streams.md) para saída ao vivo ·
[O Durable Workflow é uma boa engine para agentes de IA?](./ai-agent-workflow-engine.md)

## Substitua uma coluna de status e seu cron job {#status-column-and-cron}

**O problema.** Uma tabela `trials` tem uma coluna `status` e uma coluna `reminded_at`. A
cada poucos minutos, um cron job procura períodos de teste que precisam de lembrete, e
outro procura os que precisam ser cobrados. Uma linha que nenhuma das consultas encontra
fica travada, e ninguém sabe até o cliente reclamar.

**O workflow.** Uma execução por período de teste. Ela espera dez dias, manda o lembrete,
espera mais quatro e cobra, a menos que o cliente cancele antes. Os dois prazos são linhas
de código, e não cláusulas `WHERE`.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package trials

import (
	"errors"
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

const (
	untilReminder = 10 * 24 * time.Hour
	untilCharge   = 4 * 24 * time.Hour
)

type Customer struct {
	ID string `json:"id"`
}

type Cancellation struct {
	Reason string `json:"reason"`
}

type cancelledKey struct{}

var (
	Trial  = dw.Workflow[Customer, string]("trials.run")
	Remind = dw.Activity[Customer, string]("trials.remind")
	Charge = dw.Activity[Customer, string]("trials.charge")
	Cancel = dw.Signal[Cancellation]("cancel-trial")
)

func trial(ctx workflow.Context, customer Customer) (string, error) {
	cancelled := new(bool)
	ctx = workflow.WithValue(ctx, cancelledKey{}, cancelled)
	cancelledWithin := func(key string, timeout time.Duration) (bool, error) {
		return workflow.AwaitCondition(ctx, workflow.ConditionOptions{
			Key: key, Revision: "v1", Timeout: timeout,
		}, func() bool { return *cancelled })
	}

	if stop, err := cancelledWithin("before-reminder", untilReminder); err != nil || stop {
		return "cancelled", err
	}
	if _, err := workflow.CallActivity(ctx, Remind, customer); err != nil {
		return "", err
	}
	if stop, err := cancelledWithin("before-charge", untilCharge); err != nil || stop {
		return "cancelled", err
	}
	if _, err := workflow.CallActivity(ctx, Charge, customer); err != nil {
		return "", err
	}
	return "converted", nil
}

func Register(registry *worker.Registry) error {
	return errors.Join(
		worker.RegisterWorkflow(registry, Trial, trial),
		worker.RegisterSignal(registry, Trial, Cancel, func(ctx workflow.Context, _ Cancellation) error {
			*ctx.Value(cancelledKey{}).(*bool) = true
			return nil
		}),
	)
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Signal;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class TrialWorkflow
{
    private const UNTIL_REMINDER = '10 days';

    private const UNTIL_CHARGE = '4 days';

    #[Workflow('trials.run')]
    public function run(WorkflowContext $context, string $customerId): string
    {
        $cancelled = static fn (): bool => $context->signals('cancel-trial') !== [];

        if ($context->waitCondition($cancelled, key: 'before-reminder', timeout: self::UNTIL_REMINDER)) {
            return 'cancelled';
        }
        $context->activity('trials.remind', [$customerId]);

        if ($context->waitCondition($cancelled, key: 'before-charge', timeout: self::UNTIL_CHARGE)) {
            return 'cancelled';
        }
        $context->activity('trials.charge', [$customerId]);

        return 'converted';
    }

    #[Signal('cancel-trial')]
    public function cancel(string $reason): void
    {
    }
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow

UNTIL_REMINDER = 10 * 86_400
UNTIL_CHARGE = 4 * 86_400


@workflow.defn(name="trials.run")
class Trial:
    def __init__(self) -> None:
        self.cancelled = False

    @workflow.signal("cancel-trial")
    def cancel(self, reason: str) -> None:
        self.cancelled = True

    def run(self, ctx, customer_id):
        if (yield ctx.wait_condition(lambda: self.cancelled, key="before-reminder", timeout=UNTIL_REMINDER)):
            return "cancelled"
        yield ctx.schedule_activity("trials.remind", [customer_id])

        if (yield ctx.wait_condition(lambda: self.cancelled, key="before-charge", timeout=UNTIL_CHARGE)):
            return "cancelled"
        yield ctx.schedule_activity("trials.charge", [customer_id])
        return "converted"
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use std::time::Duration;

use durable_workflow::{json, Worker};

const UNTIL_REMINDER: Duration = Duration::from_secs(10 * 86_400);
const UNTIL_CHARGE: Duration = Duration::from_secs(4 * 86_400);

pub fn register(worker: &mut Worker) -> durable_workflow::Result<()> {
    worker.register_workflow("trials.run", |ctx, input| async move {
        if ctx.next_signal("cancel-trial").timeout(UNTIL_REMINDER).await?.is_some() {
            return Ok(json!("cancelled"));
        }
        ctx.activity("trials.remind", input.clone()).await?;

        if ctx.next_signal("cancel-trial").timeout(UNTIL_CHARGE).await?.is_some() {
            return Ok(json!("cancelled"));
        }
        ctx.activity("trials.charge", input).await?;
        Ok(json!("converted"))
    });
    worker.declare_workflow_signal::<(String,)>("trials.run", "cancel-trial")
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="trial.ts"
import { defineActivity, defineSignal, defineWorkflow } from '@durable-workflow/sdk/workflow';

const UNTIL_REMINDER = 10 * 86_400;
const UNTIL_CHARGE = 4 * 86_400;

export const remind = defineActivity<[customerId: string], string>('trials.remind');
export const charge = defineActivity<[customerId: string], string>('trials.charge');
export const cancelTrial = defineSignal<[reason: string]>('cancel-trial');

export const trial = defineWorkflow(
  'trials.run',
  async (ctx, customerId: string) => {
    if ((await ctx.waitForSignal(cancelTrial, { timeout: UNTIL_REMINDER })) !== null) return 'cancelled';
    await ctx.activity(remind, customerId);

    if ((await ctx.waitForSignal(cancelTrial, { timeout: UNTIL_CHARGE })) !== null) return 'cancelled';
    await ctx.activity(charge, customerId);
    return 'converted';
  },
  { signals: [cancelTrial] },
);
```

</TabItem>
</Tabs>

O que entra no lugar das consultas que você tinha:

| Antes você | Agora |
| --- | --- |
| Lia o `status` de uma linha | [Descreva a execução](./defining-workflows/workflow-status.md) ou faça uma [consulta](./features/queries.md) a ela para saber a fase do negócio |
| Listava todas as linhas em um estado | Filtre as execuções por um [atributo de busca](./features/search-attributes.md) |
| Consertava à mão uma linha travada | Leia o histórico da execução e depois faça o [reparo ou o redrive](./failures-and-recovery.md) dela |
| Evitava que dois jobs de varredura pegassem a mesma linha | Nada a fazer: um [ID do workflow](./defining-workflows/starting-workflows.md#instance-ids-and-run-ids) tem uma única execução aberta |

Guarde os dados do negócio nas suas próprias tabelas. O histórico de um workflow é um
registro do processo, e a [retenção](./retention.md) o remove algum tempo depois que a
execução é encerrada. Um job noturno simples, que não está ligado a um registro, continua
sendo um bom uso para o cron ou para um [agendamento](./features/schedules.md).

## Desfaça etapas em vários serviços {#distributed-saga}

**O problema.** Cobrança, estoque e envio são serviços separados, com bancos de dados
separados. Quando o envio recusa um pedido, é preciso desfazer o pagamento e a reserva de
estoque. Nenhuma transação de banco de dados cobre os três.

**O workflow.** Isto é uma saga. Depois que cada etapa dá certo, registre a compensação,
ou seja, a etapa que a desfaz. Se uma etapa posterior falhar, o workflow executa as
compensações em ordem inversa. Cada atividade vai para a fila de tarefas do serviço
responsável, então cada equipe mantém o próprio worker, na própria linguagem.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package checkout

import (
	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID string `json:"id"`
}

type Payment struct {
	ID string `json:"id"`
}

type Reservation struct {
	ID string `json:"id"`
}

var (
	Checkout = dw.Workflow[Order, string]("checkout.place-order")
	Charge   = dw.Activity[Order, Payment]("billing.charge")
	Refund   = dw.Activity[Payment, string]("billing.refund")
	Reserve  = dw.Activity[Order, Reservation]("inventory.reserve")
	Release  = dw.Activity[Reservation, string]("inventory.release")
	Book     = dw.Activity[Order, string]("shipping.book")
)

func placeOrder(ctx workflow.Context, order Order) (string, error) {
	billing := workflow.ActivityOptions{TaskQueue: "billing"}
	inventory := workflow.ActivityOptions{TaskQueue: "inventory"}
	shipping := workflow.ActivityOptions{TaskQueue: "shipping"}
	saga := workflow.NewSaga(workflow.SagaOptions{})

	payment, err := workflow.CallActivityWithOptions(ctx, Charge, order, billing)
	if err != nil {
		return "", saga.Compensate(ctx, err)
	}
	saga.AddCompensation("refund", func(ctx workflow.Context) error {
		_, err := workflow.CallActivityWithOptions(ctx, Refund, payment, billing)
		return err
	})

	reservation, err := workflow.CallActivityWithOptions(ctx, Reserve, order, inventory)
	if err != nil {
		return "", saga.Compensate(ctx, err)
	}
	saga.AddCompensation("release", func(ctx workflow.Context) error {
		_, err := workflow.CallActivityWithOptions(ctx, Release, reservation, inventory)
		return err
	})

	trackingID, err := workflow.CallActivityWithOptions(ctx, Book, order, shipping)
	if err != nil {
		return "", saga.Compensate(ctx, err)
	}
	return trackingID, nil
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\Saga;
use DurableWorkflow\Worker\WorkflowContext;

final class PlaceOrderWorkflow
{
    #[Workflow('checkout.place-order')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        return $context->saga()->run(static function (Saga $saga) use ($context, $orderId): string {
            $paymentId = $context->activity('billing.charge', [$orderId], ['queue' => 'billing']);
            $saga->addCompensation('billing.refund', [$paymentId], ['queue' => 'billing']);

            $reservationId = $context->activity('inventory.reserve', [$orderId], ['queue' => 'inventory']);
            $saga->addCompensation('inventory.release', [$reservationId], ['queue' => 'inventory']);

            return $context->activity('shipping.book', [$orderId], ['queue' => 'shipping']);
        });
    }
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="checkout.place-order")
class PlaceOrder:
    def run(self, ctx, order_id):
        def forward(saga):
            payment_id = yield ctx.schedule_activity("billing.charge", [order_id], queue="billing")
            saga.add_compensation("billing.refund", [payment_id], queue="billing")

            reservation_id = yield ctx.schedule_activity("inventory.reserve", [order_id], queue="inventory")
            saga.add_compensation("inventory.release", [reservation_id], queue="inventory")

            return (yield ctx.schedule_activity("shipping.book", [order_id], queue="shipping"))

        return (yield from ctx.saga().run(forward))
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, ActivityOptions, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("checkout.place-order", |ctx, order| async move {
        let billing = ActivityOptions::new().task_queue("billing");
        let inventory = ActivityOptions::new().task_queue("inventory");
        let shipping = ActivityOptions::new().task_queue("shipping");
        let mut saga = ctx.saga();

        let outcome = async {
            let payment_id = ctx
                .activity_with_options("billing.charge", billing.clone(), order.clone())
                .await?;
            saga.add_compensation_with_options("billing.refund", billing, json!([payment_id]))?;

            let reservation_id = ctx
                .activity_with_options("inventory.reserve", inventory.clone(), order.clone())
                .await?;
            saga.add_compensation_with_options("inventory.release", inventory, json!([reservation_id]))?;

            ctx.activity_with_options("shipping.book", shipping, order).await
        }
        .await;

        saga.finish(outcome).await
    });
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="place-order.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const billing = { taskQueue: 'billing' };
const inventory = { taskQueue: 'inventory' };
const shipping = { taskQueue: 'shipping' };

export const charge = defineActivity<[orderId: string], string>('billing.charge', billing);
export const refund = defineActivity<[paymentId: string], string>('billing.refund', billing);
export const reserve = defineActivity<[orderId: string], string>('inventory.reserve', inventory);
export const release = defineActivity<[reservationId: string], string>('inventory.release', inventory);
export const book = defineActivity<[orderId: string], string>('shipping.book', shipping);

export const placeOrder = defineWorkflow('checkout.place-order', async (ctx, orderId: string) => {
  return ctx.saga().run(async (saga) => {
    const paymentId = await ctx.activity(charge, orderId);
    saga.addCompensation(refund, paymentId);

    const reservationId = await ctx.activity(reserve, orderId);
    saga.addCompensation(release, reservationId);

    return ctx.activity(book, orderId);
  });
});
```

</TabItem>
</Tabs>

Pontos de atenção:

- **Uma compensação também pode falhar.** Então ela é tentada de novo, por isso torne-a
  idempotente.
- **Uma recusa precisa dizer que é definitiva.** Se a expedição recusar o pedido,
  `shipping.book` informa um erro que
  [não admite retentativa](./defining-workflows/activities.md#portable-activity-failures). Caso
  contrário, ela é tentada de novo e nada é desfeito.
- **Uma etapa pode dar certo e mesmo assim parecer que falhou,** por exemplo, quando
  estoura o timeout depois que o provedor já recebeu o dinheiro. A saga não registrou uma
  compensação para ela. Consulte
  [etapas com resultado incerto](./features/sagas.md#uncertain-forward-outcomes).
- **Terminar uma execução à força pula as compensações.** [Cancele-a](./features/cancel-and-terminate.md#cancel) quando quiser que elas rodem.

**Leia mais:** [Sagas](./features/sagas.md), com o helper de cada SDK e suas regras de falha

## Repasse o trabalho que não cabe em uma função {#serverless-timeout}

**O problema.** Uma função serverless monta um relatório. Funcionava até os relatórios
crescerem, e agora a plataforma a interrompe antes do fim.

**O workflow.** A função só inicia um workflow e responde na hora com um ID. Uma segunda
função lê o status. O trabalho demorado roda em atividades, em um worker, onde valem os
seus próprios [timeouts de atividade](./features/timeouts.md), e não os da plataforma.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package reports

import (
	"context"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/client"
)

type Report struct {
	ID string `json:"id"`
}

var BuildReport = dw.Workflow[Report, string]("reports.build")

// StartReport is called by the function behind POST /reports.
func StartReport(ctx context.Context, sdk *client.Client, reportID string) (string, error) {
	handle, err := client.Start(ctx, sdk, BuildReport, client.StartOptions{
		WorkflowID:      "report-" + reportID,
		TaskQueue:       "reports",
		DuplicatePolicy: client.DuplicatePolicyUseExisting,
	}, Report{ID: reportID})
	if err != nil {
		return "", err
	}
	return handle.WorkflowID, nil
}

// ReportStatus is called by the function behind GET /reports/{id}.
func ReportStatus(ctx context.Context, sdk *client.Client, reportID string) (string, error) {
	handle, err := client.SelectWorkflow[string](ctx, sdk, "report-"+reportID)
	if err != nil {
		return "", err
	}
	run, err := handle.Describe(ctx)
	if err != nil {
		return "", err
	}
	return string(run.Status), nil
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Client;

// Called by the function behind POST /reports.
function startReport(Client $client, string $reportId): string
{
    $handle = $client->startWorkflow(
        workflowType: 'reports.build',
        workflowId: "report-{$reportId}",
        taskQueue: 'reports',
        input: [$reportId],
        duplicatePolicy: 'use-existing',
    );

    return $handle->workflowId;
}

// Called by the function behind GET /reports/{id}.
function reportStatus(Client $client, string $reportId): string
{
    return $client->describeWorkflow("report-{$reportId}")->status;
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Client


# Called by the function behind POST /reports.
async def start_report(client: Client, report_id: str) -> str:
    handle = await client.start_workflow(
        workflow_type="reports.build",
        workflow_id=f"report-{report_id}",
        task_queue="reports",
        input=[report_id],
        duplicate_policy="use-existing",
    )
    return handle.workflow_id


# Called by the function behind GET /reports/{id}.
async def report_status(client: Client, report_id: str) -> str:
    run = await client.describe_workflow(f"report-{report_id}")
    return run.status
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Client, OpenRunPolicy, Result, WorkflowStartOptions};

/// Called by the function behind POST /reports.
pub async fn start_report(client: &Client, report_id: &str) -> Result<String> {
    let workflow_id = format!("report-{report_id}");
    client
        .start_workflow_with_duplicate_policy(
            "reports.build",
            "reports",
            &workflow_id,
            WorkflowStartOptions::new(),
            OpenRunPolicy::UseExisting,
            json!([report_id]),
        )
        .await?;
    Ok(workflow_id)
}

/// Called by the function behind GET /reports/{id}.
pub async fn report_status(client: &Client, report_id: &str) -> Result<Option<String>> {
    let run = client.describe_workflow(&format!("report-{report_id}")).await?;
    Ok(run.status)
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="reports.ts"
import type { Client } from '@durable-workflow/sdk/client';

// Called by the function behind POST /reports.
export async function startReport(client: Client, reportId: string): Promise<string> {
  const handle = await client.start('reports.build', {
    workflowId: `report-${reportId}`,
    taskQueue: 'reports',
    args: [reportId],
    duplicatePolicy: 'use-existing',
  });
  return handle.workflowId;
}

// Called by the function behind GET /reports/{id}.
export async function reportStatus(client: Client, reportId: string): Promise<string> {
  const run = await client.handle(`report-${reportId}`).describe();
  return run.status;
}
```

</TabItem>
</Tabs>

Pontos de atenção:

- **O worker precisa de um lugar para rodar.** Um worker faz polling no Server o tempo
  todo, então rode-o onde um processo possa ficar no ar: um contêiner, uma VM ou o
  Kubernetes. A função continua serverless; o worker, não.
- **Repetir a requisição é seguro enquanto o relatório está aberto.** `use-existing`
  devolve a execução aberta em vez de iniciar uma segunda. Depois que essa execução é
  encerrada, o mesmo ID é recusado. Consulte
  [ID do workflow](./defining-workflows/starting-workflows.md#instance-ids-and-run-ids).
- **Use heartbeats em atividades longas,** para que um worker morto seja percebido logo.
  Consulte [Heartbeats](./features/heartbeats.md).
- **Se outro sistema faz o trabalho demorado,** envie o pedido em uma atividade curta e
  espere o callback dele como um sinal. Consulte
  [Consulta periódica de estado externo](./polyglot/polling-patterns.md).

## Mais padrões {#more-patterns}

- [Rode etapas em paralelo](./features/concurrency.md) e junte os resultados.
- [Divida um processo grande](./features/child-workflows.md) em workflows filhos.
- [Rode um workflow em horários definidos](./features/schedules.md).
- [Agrupe uma rajada de eventos](./polyglot/polling-patterns.md#quiet-window) em uma única ação.

Não sabe se precisa mesmo de um workflow? Leia
[Filas vs. workflows](./queues-vs-workflows.md).
