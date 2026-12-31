---
sidebar_position: 2.3
title: Workflow Patterns
description: Five common problems and the durable workflow that solves each one. Approvals with a deadline, AI agent loops that resume after a crash, status columns swept by cron, multi-service rollbacks and serverless timeouts.
tags:
  - patterns
  - workflows
  - human-in-the-loop
  - agents
keywords:
  - human in the loop approval workflow with timeout
  - AI agent loop crash recovery
  - replace cron job and status column
  - distributed saga example
  - serverless function timeout workaround
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Workflow patterns {#workflow-patterns}

Start from the problem you have:

- [Someone has to approve this, and may never answer](#approval-with-deadline)
- [My agent loop crashes halfway through](#ai-agent-loop)
- [A cron job sweeps a status column](#status-column-and-cron)
- [Step three failed, and steps one and two are in other services](#distributed-saga)
- [The work takes longer than my function may run](#serverless-timeout)

The examples show the workflow or client code for each pattern. To run one,
register it with a worker, together with the activities it names, as the
[Quickstart](./quickstart.md) does.

Three rules hold for every pattern here:

- **Finished steps aren't repeated.** The Server records each activity's
  result. After a crash, the workflow replays, reads the recorded results and
  carries on at the first step without one.
- **The step that was running may run again.** An activity can be retried after
  it already did its work. Use the
  [activity execution ID](./constraints/execution-guarantees.md#default-idempotency-surfaces)
  as an idempotency key wherever a repeat would hurt.
- **An activity is tried until it succeeds.** Your code sees its failure only when
  the activity gives up. Say when it should, with a
  [limit or an error that isn't retried](./defining-workflows/activities.md#options).

## Approvals with a deadline {#approval-with-deadline}

**The problem.** An expense needs a manager's decision. The manager is on holiday.
Someone has to notice, chase, and pass it on.

**The workflow.** Ask one approver, wait two days, then ask the next. If nobody
answers, the request expires. The wait is a durable timer on the Server, so no
worker sits idle and a deploy in the meantime changes nothing.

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

Your approval page sends the `decide` signal when someone clicks a button. Check
who they are before you send it: the name in a signal is only data.

**Read more:** [Signals](./features/signals.md) ·
[Wait for a Condition](./features/condition-waits.md) ·
[Who may send a signal](./features/signals.md#sender-identity-and-authorization)

## AI agent loops that resume {#ai-agent-loop}

**The problem.** An agent calls a model, runs a tool, and goes round again. The
process dies on turn 14. The conversation was in memory, so you start again from
turn one: you pay for the same model calls twice, and the tools act twice.

**The workflow.** The loop is workflow code. Each model call and each tool call is
an activity. After a crash the loop replays, and the recorded turns come back
without calling the model or the tools.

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

What to watch for:

- **The turn in progress may run again.** If the worker dies during a model
  call, the retry policy makes that call again, and it may answer differently.
  That's safe, because the first answer was never recorded. A tool that changes
  something needs an idempotency key.
- **Keep a limit on turns.** The loop above stops at 20. For an agent that runs
  for days, [continue as new](./features/continue-as-new.md) to start a fresh
  history.
- **Conversations grow.** This loop sends the whole conversation to each model
  call, so each turn records it again. Pass a reference to a transcript you
  store yourself, or turn on
  [external payload storage](./features/external-payload-storage.md). The
  Server writes those payloads to a directory, so several Server nodes need one
  shared mount.
- **Dangerous tools need a person.** Put an [approval](#approval-with-deadline)
  in front of the tool call.

**Read more:** [Heartbeats](./features/heartbeats.md) for long tool calls ·
[Workflow streams](./polyglot/workflow-streams.md) for live output ·
[Is Durable Workflow a good engine for AI agents?](./ai-agent-workflow-engine.md)

## Replace a status column and its cron job {#status-column-and-cron}

**The problem.** A `trials` table has a `status` column and a `reminded_at` column.
Every few minutes one cron job looks for trials to remind, and another for trials to
charge. A row that neither query matches is stuck, and nobody knows until the customer
writes in.

**The workflow.** One run per trial. It waits ten days, reminds, waits four more, and
charges, unless the customer cancels first. The two deadlines are lines of code instead
of `WHERE` clauses.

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

What replaces the queries you had:

| You used to | Now |
| --- | --- |
| Read `status` for one row | [Describe the run](./defining-workflows/workflow-status.md), or [query](./features/queries.md) it for a business stage |
| List every row in a state | Filter runs by a [search attribute](./features/search-attributes.md) |
| Fix a stuck row by hand | Read the run's history, then [repair or redrive](./failures-and-recovery.md) it |
| Stop two sweepers from picking the same row | Nothing to do: one [workflow ID](./defining-workflows/starting-workflows.md#instance-ids-and-run-ids) has one open run |

Keep business data in your own tables. A workflow's history is a record of the process,
and [retention](./retention.md) removes it some time after the run closes. A plain
nightly job that isn't tied to a record is still a good use of cron, or of a
[schedule](./features/schedules.md).

## Undo steps across services {#distributed-saga}

**The problem.** Billing, inventory and shipping are separate services with separate
databases. When shipping refuses an order, the payment and the stock reservation must be
undone. No database transaction covers all three.

**The workflow.** This is a saga. After each step succeeds, register the step that undoes
it. If a later step fails, the workflow runs those undo steps in reverse. Each activity goes
to the owning service's task queue, so every team keeps its own worker, in its own
language.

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

What to watch for:

- **An undo step can fail too.** Then it's tried again, so make it idempotent.
- **A refusal has to say that it's final.** If shipping refuses the order, `shipping.book`
  reports an error that is
  [not retryable](./defining-workflows/activities.md#portable-activity-failures).
  Otherwise it's tried again, and nothing is undone.
- **A step can succeed and still look failed,** for example when it times out after the
  provider took the money. The saga hasn't registered an undo for it. See
  [steps with an uncertain outcome](./features/sagas.md#uncertain-forward-outcomes).
- **Terminating a run skips the undo steps.** [Cancel](./features/cancel-and-terminate.md#cancel)
  it when you want them to run.

**Read more:** [Sagas](./features/sagas.md), with each SDK's helper and its failure rules

## Hand off work a function can't finish {#serverless-timeout}

**The problem.** A serverless function builds a report. It worked until the reports grew,
and now the platform stops it before it's done.

**The workflow.** The function only starts a workflow, and answers at once with an ID. A
second function reads the status. The slow work runs in activities on a worker, where your
own [activity timeouts](./features/timeouts.md) apply instead of the platform's.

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

What to watch for:

- **The worker needs a home.** A worker keeps polling the Server, so run it where a process
  can stay up: a container, a VM or Kubernetes. The function stays serverless, the worker
  doesn't.
- **A repeated request is safe while the report is open.** `use-existing` returns the open
  run instead of starting a second one. Once that run has closed, the same ID is refused.
  See [Workflow ID](./defining-workflows/starting-workflows.md#instance-ids-and-run-ids).
- **Give long activities a heartbeat,** so that a dead worker is noticed quickly. See
  [Heartbeats](./features/heartbeats.md).
- **If another system does the slow work,** submit it in a short activity and wait for its
  callback as a signal. See [Polling external state](./polyglot/polling-patterns.md).

## More patterns {#more-patterns}

- [Run steps in parallel](./features/concurrency.md) and collect the results.
- [Split a large process](./features/child-workflows.md) into child workflows.
- [Run a workflow on a schedule](./features/schedules.md).
- [Coalesce a burst of events](./polyglot/polling-patterns.md#quiet-window) into one action.

Not sure you need a workflow at all? Read
[Queues vs. workflows](./queues-vs-workflows.md).
