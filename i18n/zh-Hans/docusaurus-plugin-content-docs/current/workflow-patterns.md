---
sidebar_position: 2.3
title: 工作流模式
description: 五个常见问题，以及解决每个问题的持久工作流：带截止时间的审批、崩溃后能继续的 AI 智能体循环、靠定时任务扫描的状态列、跨服务回滚，以及无服务器函数超时。
tags:
  - patterns
  - workflows
  - human-in-the-loop
  - agents
keywords:
  - 带超时的人工审批工作流
  - AI 智能体循环崩溃恢复
  - 替换定时任务和状态列
  - 分布式 saga 示例
  - 无服务器函数超时解决办法
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# 工作流模式 {#workflow-patterns}

从你遇到的问题开始：

- [这件事要有人审批，但对方可能一直不回复](#approval-with-deadline)
- [我的智能体循环跑到一半就崩溃](#ai-agent-loop)
- [我在用定时任务扫状态列](#status-column-and-cron)
- [第三步失败了，而前两步在别的服务里](#distributed-saga)
- [工作耗时超过了函数允许的运行时间](#serverless-timeout)

示例展示了每种模式的工作流代码或客户端代码。要运行某个示例，请像[快速入门](./quickstart.md)那样，把它和它用到的活动一起注册到 Worker。

这里的每种模式都遵循三条规则：

- **已完成的步骤不会重复。** Server 会记录每个活动的结果。崩溃之后，工作流会重放，读取已记录的结果，然后从第一个没有结果的步骤接着执行。
- **崩溃时正在运行的步骤可能会再次运行。** 活动可能在已经完成工作之后又被重试。凡是重复执行会造成损害的地方，都要用[活动执行 ID](./constraints/execution-guarantees.md#default-idempotency-surfaces) 作为幂等键。
- **活动会一直重试，直到成功。** 只有当活动放弃时，你的代码才会看到它的失败。请用[限制或不可重试的错误](./defining-workflows/activities.md#options)说明它何时该放弃。

## 带截止时间的审批 {#approval-with-deadline}

**问题。** 一笔报销需要经理审批，而经理正在休假。总得有人发现这件事，去催，再转给别人。

**工作流。** 先请一位审批人处理，等两天，再找下一位。如果没有人回复，申请就会过期。等待是 Server 上的持久定时器，因此没有 Worker 在空等，期间进行部署也不会有任何影响。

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

有人点击按钮时，你的审批页面会发送 `decide` 信号。发送之前，请先核实对方的身份：信号里的名字只是数据。

**延伸阅读：** [信号](./features/signals.md) · [等待条件](./features/condition-waits.md) · [谁可以发送信号](./features/signals.md#sender-identity-and-authorization)

## 能接着跑的 AI 智能体循环 {#ai-agent-loop}

**问题。** 智能体调用模型，运行工具，然后进入下一轮。进程在第 14 轮崩溃了。对话只存在内存里，所以你只能从第一轮重来：同样的模型调用要付两次钱，工具也会执行两次。

**工作流。** 循环就是工作流代码，每次模型调用和每次工具调用都是一个活动。崩溃之后循环会重放，已记录的各轮直接返回结果，不会再调用模型或工具。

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

需要注意：

- **正在进行的那一轮可能会再次运行。** 如果 Worker 在调用模型期间崩溃，重试策略会让这次调用重新发起，得到的回答可能不同。这是安全的，因为第一次的回答从未被记录。会改动数据的工具则需要幂等键。
- **给轮数设上限。** 上面的循环到 20 轮就会停止。如果智能体要运行好几天，请使用[继续为新运行](./features/continue-as-new.md)，从一份全新的历史开始。
- **对话会越来越长。** 这个循环每次调用模型时都会发送完整对话，因此每一轮都会把它再记录一遍。你可以自己保存对话记录，只传递它的引用，也可以启用[外部载荷存储](./features/external-payload-storage.md)。Server 会把这些载荷写入一个目录，因此多个 Server 节点需要使用同一个共享挂载。
- **危险的工具需要人来把关。** 在调用工具之前加一道[审批](#approval-with-deadline)。

**延伸阅读：** [心跳](./features/heartbeats.md)，用于耗时较长的工具调用 · [工作流输出流](./polyglot/workflow-streams.md)，用于实时输出 · [Durable Workflow 适合作为 AI 智能体的引擎吗？](./ai-agent-workflow-engine.md)

## 替换状态列和它的定时任务 {#status-column-and-cron}

**问题。** `trials` 表有一个 `status` 列和一个 `reminded_at` 列。每隔几分钟，一个定时任务去找需要提醒的试用，另一个去找需要扣款的试用。如果某一行两个查询都匹配不到，它就卡住了，而且在客户来信之前没有人知道。

**工作流。** 每个试用对应一次运行。它等十天，发出提醒，再等四天，然后扣款，除非客户在此之前取消。两个截止时间都是代码，而不是 `WHERE` 子句。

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

原来的查询可以这样替换：

| 以前的做法 | 现在的做法 |
| --- | --- |
| 读取某一行的 `status` | [查看运行的状态](./defining-workflows/workflow-status.md)；想知道业务进行到哪个阶段，就对它发起[查询](./features/queries.md) |
| 列出处于某个状态的所有行 | 按[搜索属性](./features/search-attributes.md)筛选运行 |
| 手动修复卡住的行 | 查看运行的历史，然后对它执行[修复或 redrive](./failures-and-recovery.md) |
| 防止两个扫表任务选中同一行 | 什么都不用做：一个[工作流 ID](./defining-workflows/starting-workflows.md#instance-ids-and-run-ids) 只有一个未关闭的运行 |

业务数据请保存在你自己的表里。工作流的历史记录的是流程，运行关闭一段时间后，会按[保留策略](./retention.md)删除。如果只是一个普通的夜间任务，不针对某条具体记录，那么用 cron 或[调度](./features/schedules.md)仍然很合适。

## 跨服务撤销步骤 {#distributed-saga}

**问题。** 计费、库存和物流是三个独立的服务，各有各的数据库。物流拒绝订单时，付款和库存预留都必须撤销，而没有哪个数据库事务能同时覆盖这三者。

**工作流。** 这就是 saga。每个步骤成功之后，注册一个用来撤销它的步骤。如果后面的步骤失败，工作流会按相反顺序运行这些撤销步骤。每个活动都会进入所属服务的任务队列，因此每个团队都可以保留自己的 Worker，使用自己的语言。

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

需要注意：

- **撤销步骤也可能失败。** 这时它会重试，所以请把它写成幂等的。
- **拒绝必须说明它是最终结果。** 如果配送方拒绝订单，`shipping.book` 应报告一个[不可重试](./defining-workflows/activities.md#portable-activity-failures)的错误。否则它会不断重试，什么也不会撤销。
- **步骤可能已经成功，看起来却是失败的。** 例如，服务商已经收了款，之后步骤才超时。这时 saga 还没有为它注册撤销步骤。参见[结果不确定的步骤](./features/sagas.md#uncertain-forward-outcomes)。
- **终止运行会跳过撤销步骤。** 如果你希望执行撤销步骤，请[取消](./features/cancel-and-terminate.md#cancel)它。

**延伸阅读：** [Saga](./features/sagas.md)，介绍各 SDK 的辅助工具及其失败规则

## 把函数做不完的工作交出去 {#serverless-timeout}

**问题。** 一个无服务器函数负责生成报表。它原本一直正常，直到报表越来越大，现在还没生成完就被平台终止了。

**工作流。** 函数只负责启动工作流，并立即返回一个 ID。另一个函数负责读取状态。耗时的工作在 Worker 上的活动里运行，在那里起作用的是你自己设置的[活动超时](./features/timeouts.md)，而不是平台的超时。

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

需要注意：

- **Worker 要有地方长期运行。** Worker 会不断轮询 Server，所以要把它放在进程可以一直运行的地方：容器、虚拟机或 Kubernetes。函数仍然是无服务器的，Worker 不是。
- **报表的运行尚未关闭时，重复请求是安全的。** `use-existing` 会返回未关闭的运行，而不会再启动一个。该运行关闭后，同一个 ID 会被拒绝。参见[工作流 ID](./defining-workflows/starting-workflows.md#instance-ids-and-run-ids)。
- **让耗时较长的活动发送心跳**，这样 Worker 崩溃时很快就能发现。参见[心跳](./features/heartbeats.md)。
- **如果耗时的工作由另一个系统完成**，就用一个简短的活动提交它，然后以信号的形式等待它的回调。参见[轮询外部状态](./polyglot/polling-patterns.md)。

## 更多模式 {#more-patterns}

- [并行运行多个步骤](./features/concurrency.md)，并汇总结果。
- [把大型流程拆分](./features/child-workflows.md)为子工作流。
- [按计划运行工作流](./features/schedules.md)。
- [把一连串密集的事件合并](./polyglot/polling-patterns.md#quiet-window)为一次操作。

还不确定是否需要工作流？请阅读[队列与工作流](./queues-vs-workflows.md)。
