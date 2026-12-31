---
sidebar_position: 2.3
title: ワークフローのパターン
description: よくある五つの問題と、それぞれを解決する永続ワークフローを紹介します。期限付きの承認、クラッシュ後に再開する AI エージェントのループ、cron で巡回するステータス列、複数サービスにまたがる取り消し、サーバーレスのタイムアウトを扱います。
tags:
  - patterns
  - workflows
  - human-in-the-loop
  - agents
keywords:
  - タイムアウト付きの人による承認ワークフロー
  - AI エージェントのループ クラッシュからの復旧
  - cron ジョブとステータス列の置き換え
  - 分散 Saga の例
  - サーバーレス関数のタイムアウト対策
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# ワークフローのパターン {#workflow-patterns}

いま抱えている問題から選んでください。

- [誰かの承認が必要なのに、返事が来ないかもしれない](#approval-with-deadline)
- [エージェントのループが途中で落ちる](#ai-agent-loop)
- [cron ジョブでステータス列を巡回している](#status-column-and-cron)
- [ステップ 3 が失敗したが、ステップ 1 と 2 は別のサービスにある](#distributed-saga)
- [処理が関数の実行時間の上限に収まらない](#serverless-timeout)

各例には、そのパターンのワークフローまたはクライアントのコードを載せています。実行するには、[クイックスタート](./quickstart.md)と同じように、コード内で名前を指定しているアクティビティと一緒に Worker に登録してください。

ここで紹介するパターンには、共通するルールが三つあります。

- **完了したステップは繰り返されません。** Server は各アクティビティの結果を記録します。クラッシュすると、ワークフローはリプレイして記録済みの結果を読み取り、まだ結果のない最初のステップから続けます。
- **実行中だったステップは、もう一度実行されることがあります。** アクティビティは、処理を終えた後でもリトライされることがあります。繰り返されると困る箇所では、[アクティビティの実行 ID](./constraints/execution-guarantees.md#default-idempotency-surfaces) を冪等キーとして使ってください。
- **アクティビティは成功するまで再試行されます。** コードに失敗が届くのは、アクティビティがあきらめたときだけです。いつあきらめるかは、[制限、またはリトライされないエラー](./defining-workflows/activities.md#options)で指定します。

## 期限付きの承認 {#approval-with-deadline}

**問題：** 経費の申請にマネージャーの判断が必要ですが、そのマネージャーは休暇中です。誰かが気づき、催促し、別の人に回さなければなりません。

**ワークフロー：** 一人目の承認者に依頼し、2 日待ってから次の承認者に依頼します。誰も答えなければ、申請は期限切れになります。待機は Server 上の永続タイマーなので、待つだけの Worker はなく、その間にデプロイしても何も変わりません。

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

誰かがボタンを押したら、承認画面から `decide` シグナルを送ります。送る前に、それが誰なのかを確認してください。シグナルに含まれる名前は、ただのデータにすぎません。

**関連ページ：** [シグナル](./features/signals.md) · [条件を待つ](./features/condition-waits.md) · [シグナルを送信できる人](./features/signals.md#sender-identity-and-authorization)

## 途中から再開できる AI エージェントのループ {#ai-agent-loop}

**問題：** エージェントがモデルを呼び出し、ツールを実行し、それを繰り返します。14 ターン目でプロセスが落ちました。会話はメモリ上にしかなかったので、1 ターン目からやり直しです。同じモデル呼び出しに二重に料金を払い、ツールも二度動きます。

**ワークフロー：** ループをワークフローコードとして書き、モデルとツールの呼び出しをそれぞれアクティビティにします。クラッシュするとループはリプレイされ、記録済みのターンは、モデルやツールを呼び出さずに復元されます。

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

注意点は次のとおりです。

- **進行中のターンは、もう一度実行されることがあります。** モデルの呼び出し中に Worker が落ちると、リトライポリシーによってその呼び出しがやり直され、違う答えが返ることもあります。最初の答えは記録されていないので、問題はありません。何かを変更するツールには、冪等キーが必要です。
- **ターン数に上限を設けてください。** 上のループは 20 ターンで止まります。何日も動くエージェントでは、[新しい実行への継続](./features/continue-as-new.md)を使って新しい履歴から始めます。
- **会話は長くなっていきます。** このループはモデルを呼び出すたびに会話全体を送るため、ターンごとに会話全体がまた記録されます。会話の記録を自分で保存してその参照を渡すか、[外部ペイロードストレージ](./features/external-payload-storage.md)を有効にしてください。Server はそのペイロードをディレクトリに書き込むため、Server ノードが複数ある場合は、共有マウントが一つ必要です。
- **危険なツールには人の確認が必要です。** ツール呼び出しの前に[承認](#approval-with-deadline)を挟んでください。

**関連ページ：** 時間のかかるツール呼び出しには[ハートビート](./features/heartbeats.md) · 出力をリアルタイムで流すには[ワークフローストリーム](./polyglot/workflow-streams.md) · [Durable Workflow は AI エージェントに適したワークフローエンジンか](./ai-agent-workflow-engine.md)

## ステータス列と cron ジョブを置き換える {#status-column-and-cron}

**問題：** `trials` テーブルに `status` 列と `reminded_at` 列があります。数分おきに、ある cron ジョブがリマインドすべきトライアルを探し、別の cron ジョブが課金すべきトライアルを探します。どちらのクエリにも引っかからない行は止まったままになり、顧客から問い合わせが来るまで誰も気づきません。

**ワークフロー：** トライアル一件につき、一つの実行を使います。10 日待ってリマインドし、さらに 4 日待って課金します。その前に顧客がキャンセルすれば、そこで終わります。二つの期限は、`WHERE` 句ではなくコードの行になります。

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

これまでのクエリは、次のように置き換わります。

| これまで | これから |
| --- | --- |
| 1 行の `status` を読む | [実行の詳細を取得する](./defining-workflows/workflow-status.md)。業務上の段階を知りたい場合は[クエリ](./features/queries.md)を使う |
| ある状態の行をすべて一覧する | [検索属性](./features/search-attributes.md)で実行を絞り込む |
| 止まった行を手作業で直す | 実行の履歴を読み、[修復または redrive](./failures-and-recovery.md) する |
| 二つの巡回ジョブが同じ行を処理しないようにする | 何もしなくてよい。一つの[ワークフロー ID](./defining-workflows/starting-workflows.md#instance-ids-and-run-ids) に対して、進行中の実行は一つだけ |

業務データは自分のテーブルに保存してください。ワークフローの履歴はプロセスの記録であり、実行が終了してしばらくすると、[保持](./retention.md)の設定に従って削除されます。特定のレコードに結び付かない普通の夜間ジョブなら、これからも cron や[スケジュール](./features/schedules.md)が適しています。

## 複数のサービスにまたがるステップを取り消す {#distributed-saga}

**問題：** 請求、在庫、配送は別々のサービスで、データベースも別々です。配送が注文を受け付けなければ、支払いと在庫の確保を取り消さなければなりません。三つすべてを一つのデータベーストランザクションに収めることはできません。

**ワークフロー：** これは Saga です。各ステップが成功するたびに、それを取り消すステップを登録します。後のステップが失敗すると、ワークフローは取り消しのステップを逆の順序で実行します。各アクティビティは担当サービスのタスクキューに送られるので、どのチームも自分の言語で書いた自分の Worker を使い続けられます。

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

注意点は次のとおりです。

- **取り消しのステップも失敗することがあります。** その場合は再試行されるので、冪等にしてください。
- **拒否は、それが最終的なものだと伝える必要があります。** 配送側が注文を拒否したら、`shipping.book` は[リトライ不可](./defining-workflows/activities.md#portable-activity-failures)のエラーを報告します。そうしないと再試行が続き、何も取り消されません。
- **成功したステップが、失敗したように見えることがあります。** たとえば、決済プロバイダーが代金を受け取った後にタイムアウトした場合です。このとき、Saga にはまだ取り消しのステップが登録されていません。[結果が不確かなステップ](./features/sagas.md#uncertain-forward-outcomes)を参照してください。
- **実行を強制終了すると、取り消しのステップは実行されません。** 取り消しも実行したい場合は、[キャンセル](./features/cancel-and-terminate.md#cancel)してください。

**関連ページ：** 各 SDK のヘルパーと失敗時の動作については [Saga](./features/sagas.md)

## 関数の時間内に終わらない処理を引き渡す {#serverless-timeout}

**問題：** サーバーレス関数でレポートを作成しています。以前は問題ありませんでしたが、レポートが大きくなり、今では終わる前にプラットフォームに止められてしまいます。

**ワークフロー：** 関数はワークフローを開始するだけで、すぐに ID を返します。ステータスは別の関数が読み取ります。時間のかかる処理は Worker 上のアクティビティで実行されるので、プラットフォームの制限ではなく、自分で設定した[アクティビティのタイムアウト](./features/timeouts.md)が適用されます。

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

注意点は次のとおりです。

- **Worker を常時動かしておく場所が必要です。** Worker は Server をポーリングし続けるので、コンテナ、VM、Kubernetes など、プロセスを動かし続けられる環境で実行してください。関数はサーバーレスのままですが、Worker はそうではありません。
- **レポートの作成中なら、同じリクエストが繰り返されても安全です。** `use-existing` を指定すると、二つ目を開始する代わりに進行中の実行を返します。その実行が終了した後は、同じ ID は拒否されます。[ワークフロー ID](./defining-workflows/starting-workflows.md#instance-ids-and-run-ids) を参照してください。
- **時間のかかるアクティビティではハートビートを送ってください。** Worker が落ちたことにすぐ気づけます。[ハートビート](./features/heartbeats.md)を参照してください。
- **時間のかかる処理を別のシステムが行う場合**は、短いアクティビティで処理を依頼し、そのコールバックをシグナルとして待ちます。[外部状態のポーリング](./polyglot/polling-patterns.md)を参照してください。

## そのほかのパターン {#more-patterns}

- [ステップを並列に実行](./features/concurrency.md)し、結果を集める。
- [大きなプロセスを分割](./features/child-workflows.md)して子ワークフローにする。
- [ワークフローをスケジュールに従って実行する](./features/schedules.md)。
- [短時間に集中したイベントをまとめ](./polyglot/polling-patterns.md#quiet-window)、一つの処理にする。

そもそもワークフローが必要かどうか迷っている場合は、[キューとワークフローの使い分け](./queues-vs-workflows.md)をお読みください。
