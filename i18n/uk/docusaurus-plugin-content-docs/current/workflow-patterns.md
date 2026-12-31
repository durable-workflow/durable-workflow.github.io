---
sidebar_position: 2.3
title: Шаблони workflow
description: П'ять поширених проблем і durable workflow для кожної з них. Схвалення з дедлайном, цикли AI-агентів, що продовжуються після збою, колонки статусу під наглядом cron, відкат у кількох сервісах і ліміти часу в serverless.
tags:
  - patterns
  - workflows
  - human-in-the-loop
  - agents
keywords:
  - workflow схвалення людиною з тайм-аутом
  - відновлення циклу AI-агента після збою
  - заміна cron-завдання та колонки статусу
  - приклад розподіленої saga
  - як обійти тайм-аут serverless-функції
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Шаблони workflow {#workflow-patterns}

Почніть зі своєї проблеми:

- [Це має хтось схвалити, а відповіді може й не бути](#approval-with-deadline)
- [Цикл мого агента падає на півдорозі](#ai-agent-loop)
- [Cron-завдання перебирає колонку статусу](#status-column-and-cron)
- [Третій крок не вдався, а перший і другий — в інших сервісах](#distributed-saga)
- [Робота триває довше, ніж дозволено моїй функції](#serverless-timeout)

У прикладах показано код workflow або клієнта для кожного шаблону. Щоб запустити
приклад, зареєструйте його у worker разом з activity, які він називає, як у
[швидкому старті](./quickstart.md).

Для всіх шаблонів на цій сторінці діють три правила:

- **Завершені кроки не повторюються.** Server записує результат кожної activity. Після
  збою workflow проходить replay, зчитує записані результати й продовжує з першого
  кроку, для якого результату немає.
- **Крок, що виконувався під час збою, може виконатися ще раз.** Activity може
  отримати повторну спробу вже після того, як зробила свою роботу. Там, де повтор
  зашкодить, використовуйте
  [ідентифікатор виконання activity](./constraints/execution-guarantees.md#default-idempotency-surfaces)
  як ключ ідемпотентності.
- **Activity повторюється, доки не вдасться.** Ваш код бачить її помилку, лише коли вона
  здається. Скажіть, коли це має статися: задайте
  [обмеження або помилку, яку не повторюють](./defining-workflows/activities.md#options).

## Схвалення з дедлайном {#approval-with-deadline}

**Проблема.** Витрату має схвалити менеджер. Менеджер у відпустці. Хтось мусить це
помітити, нагадати й передати запит далі.

**Workflow.** Запитати одну людину, почекати два дні, потім запитати наступну. Якщо не
відповість ніхто, термін дії запиту спливає. Очікування — це durable timer на Server,
тому жоден worker не простоює, а розгортання за цей час нічого не змінює.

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

Коли хтось натискає кнопку, ваша сторінка схвалення надсилає signal `decide`. Перш ніж
надсилати його, перевірте, хто це: ім'я в signal — це просто дані.

**Докладніше:** [Signal](./features/signals.md) · [Очікування
умови](./features/condition-waits.md) · [Хто може надсилати
signal](./features/signals.md#sender-identity-and-authorization)

## Цикли AI-агентів, що продовжуються після збою {#ai-agent-loop}

**Проблема.** Агент викликає модель, запускає інструмент і йде на нове коло. На 14-й
ітерації процес падає. Розмова була в пам'яті, тож ви починаєте з першої ітерації: ті
самі виклики моделі оплачуєте двічі, а інструменти двічі виконують свої дії.

**Workflow.** Цикл — це код workflow. Кожен виклик моделі й кожен виклик інструмента —
це activity. Після збою цикл проходить replay, і записані ітерації повертаються без
звернень до моделі чи інструментів.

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

На що зважати:

- **Поточна ітерація може виконатися ще раз.** Якщо worker упаде під час виклику моделі,
  політика повторних спроб зробить цей виклик знову, і відповідь може бути іншою. Це безпечно, бо першу
  відповідь так і не було записано. Інструменту, який щось змінює, потрібен ключ
  ідемпотентності.
- **Обмежуйте кількість ітерацій.** Цикл вище зупиняється після 20. Якщо агент працює
  днями, використовуйте [continue as new](./features/continue-as-new.md), щоб почати
  нову історію.
- **Розмови ростуть.** Цей цикл передає всю розмову в кожен виклик моделі, тож кожна
  ітерація записує її знову. Передавайте посилання на стенограму, яку зберігаєте самі,
  або ввімкніть [зовнішнє сховище payload](./features/external-payload-storage.md).
  Server записує такі payload у каталог, тому кільком вузлам Server потрібен один
  спільний том.
- **Небезпечні інструменти потребують людини.** Поставте перед викликом інструмента
  [схвалення](#approval-with-deadline).

**Докладніше:** [Heartbeat](./features/heartbeats.md) для довгих викликів інструментів ·
[Workflow Streams](./polyglot/workflow-streams.md) для виведення наживо ·
[Чи підходить Durable Workflow як рушій workflow для AI-агентів?](./ai-agent-workflow-engine.md)

## Замість колонки статусу й cron-завдання {#status-column-and-cron}

**Проблема.** У таблиці `trials` є колонки `status` і `reminded_at`. Кожні кілька
хвилин одне cron-завдання шукає пробні періоди, про які час нагадати, а інше — ті, за
які час списати гроші. Рядок, що не підпав під жоден запит, зависає, і ніхто про це не
знає, доки клієнт сам не напише.

**Workflow.** Один запуск на кожен пробний період. Він чекає десять днів, нагадує, чекає
ще чотири й списує гроші, якщо клієнт не скасує раніше. Два дедлайни — це рядки коду, а
не умови `WHERE`.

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

Що приходить на зміну вашим запитам:

| Раніше ви | Тепер |
| --- | --- |
| Читали `status` одного рядка | [Отримайте опис запуску](./defining-workflows/workflow-status.md) або дізнайтеся бізнес-етап через [query](./features/queries.md) |
| Виводили всі рядки в певному стані | Відфільтруйте запуски за [search attribute](./features/search-attributes.md) |
| Лагодили завислий рядок вручну | Прочитайте історію запуску, а потім виконайте [repair або redrive](./failures-and-recovery.md) |
| Стежили, щоб два cron-завдання не взяли той самий рядок | Нічого не робіть: один [ідентифікатор workflow](./defining-workflows/starting-workflows.md#instance-ids-and-run-ids) має один відкритий запуск |

Бізнес-дані тримайте у власних таблицях. Історія workflow — це запис процесу, і через
певний час після закриття запуску її видаляє
[політика зберігання](./retention.md). Для звичайного нічного завдання, не прив'язаного
до конкретного запису, cron і далі добре підходить, як і
[розклад](./features/schedules.md).

## Скасування кроків у кількох сервісах {#distributed-saga}

**Проблема.** Білінг, склад і доставка — окремі сервіси з окремими базами даних. Якщо
доставка відхиляє замовлення, треба скасувати оплату й резервування товару. Жодна
транзакція бази даних не охоплює всі три.

**Workflow.** Це saga. Після кожного успішного кроку зареєструйте крок, який його
скасовує. Якщо пізніший крок завершиться невдачею, workflow виконає ці скасування у
зворотному порядку. Кожна activity потрапляє в чергу завдань сервісу, який за неї
відповідає, тож кожна команда має власний worker власною мовою.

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

На що зважати:

- **Скасування теж може не вдатися.** Тоді його буде повторено, тож зробіть його
  ідемпотентним.
- **Відмова має сказати, що вона остаточна.** Якщо доставка відхиляє замовлення,
  `shipping.book` повідомляє помилку, яку
  [не можна повторювати](./defining-workflows/activities.md#portable-activity-failures). Інакше
  activity повторюється, і нічого не скасовується.
- **Крок може вдатися, але виглядати як невдалий,** наприклад коли тайм-аут настав уже
  після того, як провайдер списав гроші. Saga не зареєструвала для нього скасування. Див.
  [кроки з невизначеним результатом](./features/sagas.md#uncertain-forward-outcomes).
- **Примусове завершення запуску пропускає скасування.** Якщо вони мають виконатися,
  [скасуйте його](./features/cancel-and-terminate.md#cancel).

**Докладніше:** [Saga](./features/sagas.md): помічники кожного SDK і правила на випадок
невдач

## Робота, яку функція не встигає завершити {#serverless-timeout}

**Проблема.** Serverless-функція будує звіт. Усе працювало, доки звіти не виросли, а
тепер платформа зупиняє її раніше, ніж вона закінчить.

**Workflow.** Функція лише запускає workflow й одразу повертає ID. Друга функція читає
статус. Повільна робота виконується в activity на worker, де діють ваші власні
[тайм-аути activity](./features/timeouts.md), а не ліміти платформи.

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

На що зважати:

- **Worker має десь постійно працювати.** Він безперервно опитує Server, тому запускайте
  його там, де процес може не зупинятися: у контейнері, на VM або в Kubernetes. Функція
  лишається serverless, а worker — ні.
- **Повторний запит безпечний, поки звіт відкритий.** `use-existing` повертає відкритий
  запуск, а не починає другий. Коли цей запуск закриється, той самий ID буде відхилено.
  Див. [Ідентифікатор workflow](./defining-workflows/starting-workflows.md#instance-ids-and-run-ids).
- **Надсилайте heartbeat із довгих activity,** щоб швидко помітити, що worker упав. Див.
  [Heartbeat](./features/heartbeats.md).
- **Якщо повільну роботу виконує інша система,** передайте її короткою activity, а
  callback чекайте як signal. Див.
  [Опитування зовнішнього стану](./polyglot/polling-patterns.md).

## Інші шаблони {#more-patterns}

- [Виконуйте кроки паралельно](./features/concurrency.md) і збирайте результати.
- [Розбийте великий процес](./features/child-workflows.md) на дочірні workflow.
- [Запускайте workflow за розкладом](./features/schedules.md).
- [Об'єднайте сплеск подій](./polyglot/polling-patterns.md#quiet-window) в одну дію.

Не впевнені, що вам узагалі потрібен workflow? Прочитайте
[Черги чи workflow](./queues-vs-workflows.md).
