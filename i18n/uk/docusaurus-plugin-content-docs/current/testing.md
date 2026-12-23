---
sidebar_position: 9
title: Тестування
description: Тестуйте workflow без Server, на Server для розробки та за допомогою replay записаних запусків перед розгортанням, на Go, PHP, Python, Rust і TypeScript.
tags:
  - testing
  - replay
  - operations
keywords:
  - тестування workflow
  - тестування replay
  - експорт історії
  - сервер для розробки
  - недетермінованість
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Тестування {#testing}

Є три види тестів, і кожен знаходить інші помилки:

1. **[Без Server.](#test-without-a-server)** Перевірте гілки й результат
   workflow за мілісекунди, замінивши його activity заглушками.
2. **[На Server для розробки.](#test-against-a-development-server)** Запустіть
   свій справжній worker для того, чого не може перший вид.
3. **[Replay.](#replay-before-deployment)** Перш ніж розгортати змінений код
   workflow, перевірте, що відкриті запуски зможуть із ним продовжитися.

## Тестування без Server {#test-without-a-server}

Усі приклади тестують той самий workflow. Він стягує оплату за замовлення через
activity `orders.charge` і повертає квитанцію.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"
	"testing"
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID     string
	Amount int
}

var (
	ChargeOrder = dw.Workflow[Order, string]("orders.charge-order")
	Charge      = dw.Activity[Order, string]("orders.charge")
)

func chargeOrder(ctx workflow.Context, order Order) (string, error) {
	return workflow.CallActivity(ctx, Charge, order)
}

func TestChargeOrder(t *testing.T) {
	var registry worker.Registry
	if err := worker.RegisterWorkflow(&registry, ChargeOrder, chargeOrder); err != nil {
		t.Fatal(err)
	}
	fakeCharge := func(_ context.Context, order Order) (string, error) {
		return "receipt-" + order.ID, nil
	}
	if err := worker.RegisterActivity(&registry, Charge, fakeCharge); err != nil {
		t.Fatal(err)
	}
	start := time.Date(2026, 12, 1, 9, 0, 0, 0, time.UTC)
	run, err := worker.RunWorkflowInProcess(t.Context(), &registry, ChargeOrder, Order{ID: "1042", Amount: 4200}, start)
	if err != nil {
		t.Fatal(err)
	}
	if run.Result != "receipt-1042" {
		t.Fatalf("result = %q", run.Result)
	}
	if err := worker.ReplayExport(t.Context(), &registry, run.History); err != nil {
		t.Fatal(err)
	}
}
```

Тест має власний годинник, тож таймер на добу не забирає часу. Вкажіть у
виклику, що й коли відбувається: якщо останнім аргументом передати
`worker.InProcessSignal(Approve, Approval{By: "ada"}, time.Hour)`, signal
надійде через годину за часом workflow. `worker.InProcessCancellation` скасовує
запуск, а `worker.InProcessChild` задає результат дочірнього workflow. Якщо ніщо
не завершує очікування, помилка повідомляє, на що чекає workflow.

Останні рядки виконують replay запуску, і це виявляє код, який [не витримує
replay](./polyglot/go.md#replay-safe-code). Дайте кожному паралельному тесту
власний `Registry`. Усі параметри описано в [документації
Go](https://go.durable-workflow.com/sdk/worker/#RunWorkflowInProcess).

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Activity;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Client;
use DurableWorkflow\Testing\InMemoryTransport;
use DurableWorkflow\Testing\WorkerTestHarness;
use DurableWorkflow\Worker;
use DurableWorkflow\Worker\ActivityContext;
use DurableWorkflow\Worker\WorkflowContext;
use PHPUnit\Framework\TestCase;

final class ChargeOrder
{
    #[Workflow('orders.charge-order')]
    public function run(WorkflowContext $context, string $orderId, int $amount): string
    {
        return $context->activity('orders.charge', [$orderId, $amount]);
    }
}

final class PaymentActivities
{
    #[Activity('orders.charge')]
    public function charge(ActivityContext $context, string $orderId, int $amount): string
    {
        return "receipt-{$orderId}";
    }
}

final class ChargeOrderTest extends TestCase
{
    public function testChargesTheOrder(): void
    {
        $client = new Client('http://test', transport: new InMemoryTransport());
        $harness = new WorkerTestHarness(
            Worker::create($client, 'orders')->register(ChargeOrder::class, PaymentActivities::class),
        );

        $harness->assertWorkflowEmits('orders.charge-order', 'schedule_activity', ['1042', 4200]);
        self::assertSame('receipt-1042', $harness->runActivity('orders.charge', ['1042', 4200]));
    }
}
```

`assertWorkflowEmits()` перевіряє наступний крок workflow. Щоб перевірити
пізніший крок, передайте в `runWorkflow()` історію до цього місця.
`runActivity()`, `runQuery()` і `runUpdate()` викликають відповідні методи
напряму. Щоб протестувати код, який запускає workflow і надсилає signal,
використовуйте `WorkflowClientFake`. Див.
[Testing](https://php.durable-workflow.com/build/testing/) у документації PHP.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow
from durable_workflow.testing import WorkflowEnvironment


@workflow.defn(name="orders.charge-order")
class ChargeOrder:
    def run(self, ctx, order_id, amount):
        return (yield ctx.schedule_activity("orders.charge", [order_id, amount]))


def test_charge_order():
    env = WorkflowEnvironment()
    env.register_activity("orders.charge", lambda order_id, amount: "receipt-" + order_id)
    assert env.execute_workflow(ChargeOrder, "1042", 4200) == "receipt-1042"
```

Тест має власний годинник, тож таймер на добу не забирає часу. Вкажіть перед
запуском, що й коли відбувається: з `env.signal("approve", ["ada"], after=3600)`
signal надійде через годину за часом workflow. `env.cancel(after=60)` скасовує
запуск, а `env.register_child_workflow_result` задає результат дочірнього
workflow. Якщо ніщо не завершує очікування, помилка повідомляє, на що чекає
workflow. Див. [Тестування](https://python.durable-workflow.com/guides/testing/#without-a-server) у документації Python
SDK.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{Result, json, testing::{WorkflowEnvironment, WorkflowHistory}};

#[tokio::test]
async fn charges_the_order() -> Result<()> {
    let mut env = WorkflowEnvironment::new()?;
    env.register_workflow("orders.charge-order", |ctx, input| async move {
        ctx.activity("orders.charge", input).await
    });
    env.mock_activity("orders.charge", |_, input| async move {
        Ok(json!(format!("receipt-{}", input[0].as_str().unwrap_or_default())))
    });

    assert_eq!(env.run_workflow("orders.charge-order", json!(["1042", 4200])).await?, json!("receipt-1042"));

    let history = WorkflowHistory::from_export(env.last_history().unwrap().export())?;
    assert!(env.replay(&history)?.completed);
    Ok(())
}
```

Тест має власний годинник, тож таймер на добу не забирає часу. Вкажіть перед
запуском, що й коли відбувається: з
`env.signal_after(Duration::from_secs(3600), "approve", json!(["ada"]))?` signal
надійде через годину за часом workflow. `env.cancel_after` скасовує запуск, а
`env.mock_child_workflow` задає результат дочірнього workflow. Якщо ніщо не
завершує очікування, помилка повідомляє, на що чекає workflow. Останні рядки
прикладу виконують replay запуску, і це виявляє код, який [не витримує
replay](./polyglot/rust.md#rust-determinism-rules).

`WorkflowEnvironment::from_worker(worker)` переймає workflow та activity вашого
worker. Див.
[Testing](https://rust.durable-workflow.com/durable_workflow/guide/testing/index.html)
у документації Rust.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="charge-order.test.ts"
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { WorkflowTestEnvironment } from '@durable-workflow/sdk/testing';
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const charge = defineActivity<[orderId: string, amount: number], string>('orders.charge');
const chargeOrder = defineWorkflow('orders.charge-order', async (ctx, orderId: string, amount: number) => ctx.activity(charge, orderId, amount));

test('charges the order', async () => {
  const env = new WorkflowTestEnvironment();
  env.mockActivity(charge, (_ctx, orderId) => `receipt-${orderId}`);
  const handle = await env.start(chargeOrder, { args: ['1042', 4200] });
  assert.equal(await handle.result(), 'receipt-1042');
});
```

`WorkflowTestEnvironment` виконує workflow та його дочірні workflow в одному
процесі й пропускає затримки timer-ів і повторних спроб. Handle надсилає signal-и,
query, update і скасування. Activity без реалізації та без фіктивної заміни
призводить до невдачі тесту. Див.
[`WorkflowTestEnvironment`](https://typescript.durable-workflow.com/api/sdk/testing/WorkflowTestEnvironment/) у довіднику TypeScript API.

</TabItem>
</Tabs>

## Тестування на Server для розробки {#test-against-a-development-server}

Для деяких речей потрібен Server: це query, update, обмеження часу для activity,
сесії worker, скасування scope і спільна робота worker-ів різними мовами.

`dw server:start-dev` запускає його без Docker. Запустіть його один раз для всіх
тестів, підключіть до нього свій клієнт і worker, а наприкінці зупиніть:

```bash
dw server:start-dev --port=0 --data-dir="$(mktemp -d)"
```

З `--port=0` він займає вільний порт і виводить адресу. Токен: `dev-token`. Якщо
каталог даних щоразу новий, тести не бачать старіших запусків. [Усі
параметри](./polyglot/cli.mdx#server-start-dev)

У Go це робить за вас модуль `workflowtest`, який запускає Server для кожного
тесту. У посібнику з Go є [повний тест](./polyglot/go.md#testing).

## Replay перед розгортанням або відкатом {#replay-before-deployment}

Під час replay ваш новий код workflow виконується із записаною історією запуску.
Жодна activity не виконується. Якщо код робить інший крок, ніж записано, тест
завершується невдачею й називає цей крок. У продакшені такий запуск зупинився б
на цьому кроці, доки ви не розгорнете код, що підходить. Як змінювати код, щоб
цього не сталося, описано на сторінці [Зміна workflow, поки запуски
відкриті](./features/versioning.md).

### Збирання історій {#collect-histories}

Експортуйте запуски зі свого Server:

```bash
dw workflow:history-export "$WORKFLOW_ID" "$RUN_ID" --output-file="replay/$RUN_ID.json"
```

Вибирайте запуски, які проходили по-різному: з повторною спробою, із signal, з
вичерпаним обмеженням часу. Replay перевіряє лише кроки, які пройшли ці запуски.
Зберігайте файли разом із тестами й виконуйте replay у CI. Перед відкатом
виконайте також replay запусків нового коду зі старим кодом.

- Go SDK виконує replay лише закритих запусків.
- Якщо історію запуску видалено через [термін
  зберігання](./retention.md#export-before-pruning), виконати його replay
  неможливо. У його експорті вказано `history_complete: false`.
- Якщо activity завершилася невдачею зі списком причин, запуску потрібен [інший
  формат експорту](./failures-and-recovery.md#cause-chain-export).
- Якщо ви зберігаєте великі payload у [зовнішньому
  сховищі](./features/external-payload-storage.md), replay потребує доступу до
  них.

### Replay у кожному SDK {#service-sdk-replay}

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"os"
	"testing"

	"go.durable-workflow.com/sdk/worker"
)

func TestReplayRecordedRuns(t *testing.T) {
	var registry worker.Registry
	if err := worker.RegisterWorkflow(&registry, ChargeOrder, chargeOrder); err != nil {
		t.Fatal(err)
	}
	if err := worker.ReplayDirectory(t.Context(), &registry, os.DirFS("replay")); err != nil {
		t.Fatal(err)
	}
}
```

`worker.ReplayDirectory` виконує replay кожного файлу в каталозі. Якщо крок
відрізняється, помилка має тип `*worker.ShapeMismatch` і містить записаний крок,
новий крок і рядок у вашому коді. Для запуску, який продовжився через
continue-as-new, використовуйте
[`worker.ReplayContinuation`](https://go.durable-workflow.com/sdk/worker/#ReplayContinuation).

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Codec\AvroPayloadCodec;
use DurableWorkflow\Exception\NonDeterministicWorkflow;
use DurableWorkflow\Worker;
use DurableWorkflow\Worker\Replayer;
use DurableWorkflow\Worker\ReplayResult;

function replayRecordedRun(Worker $worker, string $exportPath): ReplayResult
{
    $export = json_decode(file_get_contents($exportPath), true);
    $codec = new AvroPayloadCodec();

    try {
        return (new Replayer($codec))->replay(
            $worker->registeredHandler('workflow', 'orders.charge-order'),
            $export['history_events'],
            $codec->decodeEnvelope($export['payloads']['arguments']['data']),
            $worker->taskQueue,
        );
    } catch (NonDeterministicWorkflow $divergence) {
        throw new RuntimeException('Replay diverged: '.$divergence->getMessage(), previous: $divergence);
    }
}
```

Використовуйте кодек payload свого застосунку. Якщо крок відрізняється, ви
отримаєте `NonDeterministicWorkflow`, а його `workflowSource()` назве файл і
рядок. `Replayer::replayPortableHistory()` приймає експорт із
`Client::exportPortableWorkflowHistory()` і також перевіряє, що його не змінено.
Див. [Testing](https://php.durable-workflow.com/build/testing/) у документації
PHP.

</TabItem>
<TabItem value="python" label="Python">

```python
import json
from pathlib import Path

from durable_workflow import Replayer


def test_replay_recorded_runs():
    replayer = Replayer(workflows=[ChargeOrder])
    for path in sorted(Path("replay").glob("*.json")):
        replayer.replay(json.loads(path.read_text()))
```

Якщо крок відрізняється, ви отримаєте `NonDeterministicReplayError`.
`verify_replay()` натомість повертає звіт із функцією, файлом і рядком. Див.
[Перевірка відтворення історії виробничого
середовища](https://python.durable-workflow.com/guides/testing/#replay-a-recorded-run) у
документації Python SDK.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::testing::{WorkflowEnvironment, WorkflowHistory};

pub fn replay_recorded_run(env: &WorkflowEnvironment, path: &str) -> Result<(), Box<dyn std::error::Error>> {
    let export = serde_json::from_slice(&std::fs::read(path)?)?;
    let history = WorkflowHistory::from_export(export)?;
    let report = env.replay(&history)?;
    assert!(report.completed);
    Ok(())
}
```

Якщо крок відрізняється, ви отримаєте `Error::NonDeterministicReplay`, де
вказано крок, що було записано і що ваш код робить тепер. Для експорту ще
відкритого запуску `report.completed` має значення `false`, тож пропустіть цей
рядок. Див.
[Testing](https://rust.durable-workflow.com/durable_workflow/guide/testing/index.html)
у документації Rust.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="replay-charge-order.ts"
import { readFile } from 'node:fs/promises';
import { replay } from '@durable-workflow/sdk/testing';
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const charge = defineActivity<[orderId: string, amount: number], string>('orders.charge', {
  startToCloseTimeout: 30,
});

export const chargeOrder = defineWorkflow('orders.charge-order', async (ctx, orderId: string, amount: number) => {
  return await ctx.activity(charge, orderId, amount);
});

const run = JSON.parse(await readFile('replay/order-1042.json', 'utf8'));
const result = await replay(chargeOrder, run);
if (result.outcome === 'nondeterminism') {
  throw new Error(result.nondeterminism.message);
}
```

Якщо крок відрізняється, `outcome` має значення `nondeterminism`, а повідомлення
називає записаний крок. `replay()` також приймає те, що повертає
`WorkflowHandle.history()`. Див. [`replay()`](https://typescript.durable-workflow.com/api/sdk/testing/)
у довіднику TypeScript API.

</TabItem>
</Tabs>

## Швидкі тести із затримками {#keeping-delay-tests-fast}

Без Server таймери й паузи між повторними спробами не забирають часу. Server для
розробки справді чекає, і завжди цілими секундами: 100 мс перетворюються на одну
секунду. Тому зробіть затримку вхідним параметром або налаштуванням workflow і
задавайте в тесті коротке значення. Якщо змінити годинник у процесі тесту,
годинник Server не зміниться.

## Див. також {#see-also}

- [Помилки й відновлення](./failures-and-recovery.md)
- [Зміна workflow, поки запуски відкриті](./features/versioning.md)
- [Розгортання worker-ів і Server без
  зупинки](./polyglot/worker-build-id-rollout.md)
