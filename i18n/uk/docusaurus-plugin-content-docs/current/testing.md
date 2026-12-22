---
sidebar_position: 9
title: Тестування
description: Тестуйте код Durable Workflow без Server, на локальному Server для розробки та за допомогою replay експортованих історій перед розгортанням, використовуючи інструменти тестування Go, PHP, Python, Rust і TypeScript SDK.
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

Тестуйте код workflow на трьох рівнях:

1. **Без Server.** Виконуйте workflow у процесі з фіктивними activity, щоб
   швидко перевірити його гілки й результати.
2. **На Server для розробки.** Запускайте справжні worker-и з локальним
   Server, щоб перевірити, що Server записує, приймає і відхиляє.
3. **За допомогою replay.** Виконуйте replay історій, експортованих зі
   справжніх запусків, на коді-кандидаті перед його розгортанням або відкатом,
   щоб довести, що новий код ухвалює ті самі рішення для вже наявних запусків.

Кожен рівень виявляє проблеми, які пропускають інші. Виконання в процесі не
задіює перевірок протоколу Server, а replay покриває лише ті шляхи, якими
справді пройшли записані запуски.

## Тестування без Server {#test-without-a-server}

Кожен приклад тестує той самий workflow, який списує оплату за замовлення
через activity `orders.charge` і повертає квитанцію.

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

`worker.RunWorkflowInProcess` виконує workflow через рушій replay worker з
віртуальним годинником, тож timer-и завершуються одразу. Він підтримує успішні
activity з типовими параметрами, успішні локальні activity і послідовні timer-и;
будь-яка інша команда повертає помилку з історією, записаною до цього моменту.
`run.History` — це експорт історії, який приймає `worker.ReplayExport`. Давайте
кожному паралельному тесту власний `Registry`. Див. [Тестування workflow у
процесі](https://go.durable-workflow.com/sdk/worker/#RunWorkflowInProcess) у
документації Go і запускайте [`workflowcheck`](./polyglot/go.md#workflowcheck) у
CI, щоб знаходити виклики, небезпечні для replay.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Client;
use DurableWorkflow\Testing\InMemoryTransport;
use DurableWorkflow\Testing\WorkerTestHarness;
use DurableWorkflow\Worker;
use PHPUnit\Framework\TestCase;

final class ChargeOrderWorkflowTest extends TestCase
{
    public function testChargesTheOrder(): void
    {
        $client = new Client('http://durable-workflow.test', transport: new InMemoryTransport());
        $worker = (new Worker($client, 'orders'))
            ->register(ChargeOrderWorkflow::class, PaymentActivities::class);
        $harness = new WorkerTestHarness($worker);

        $harness->assertWorkflowEmits('orders.charge-order', 'schedule_activity', ['1042', 4200]);
        $harness->assertActivityResult('orders.charge', 'receipt-1042', ['1042', 4200]);
    }
}
```

`WorkerTestHarness` виконує обробники зареєстрованого worker без опитування
Server. `runWorkflow()` виконує один workflow task на переданій вами історії
й повертає команди, які він надіслав би; `runActivity()`, `runQuery()` і
`runUpdate()` викликають відповідні обробники напряму, і кожен із них має
відповідник `assert…`. `WorkflowClientFake` записує старти, signal-и та
update, які код застосунку надсилає через клієнт. Див.
[посібник із тестування PHP](https://php.durable-workflow.com/build/testing/).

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

`WorkflowEnvironment` доводить workflow до завершення в одному процесі. Він
розв'язує activity та дочірні workflow через зареєстровані вами результати
або функції, одразу запускає timer-и й побічні ефекти, доставляє signal-и з
черги й виконує continue-as-new. Activity без зареєстрованого результату
викидає `KeyError`, тож відсутня фікстура призводить до явної невдачі.
`env.runs` зберігає історію кожного запуску для подальших перевірок. Див.
[Тестування](./polyglot/python.md#testing) у посібнику з Python SDK.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{Result, json, testing::{WorkflowEnvironment, WorkflowHistory}};

pub async fn test_charge_order() -> Result<()> {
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

`testing::WorkflowEnvironment` виконує зареєстровані workflow та activity в
поточному процесі без Server. `run_activity()` виконує одну спробу activity,
`mock_activity()` явно замінює activity, а `run_workflow()` доводить workflow
до завершення, пропускаючи затримки timer-ів і повторних спроб.
`from_worker(worker)` повторно використовує реєстрації застосунку. Signal-и,
дочірні workflow, сесії worker, continue-as-new і скасування потребують
інтеграційних тестів; для них середовище повертає `Error::Testing`. Див.
[Офлайн-тести та replay](./polyglot/rust.md#offline-testing-and-replay) у
посібнику з Rust SDK.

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
[Тестування workflows у процесі](./polyglot/typescript.md#in-process-tests) у
посібнику з TypeScript SDK.

</TabItem>
</Tabs>

## Тестування на Server для розробки {#test-against-a-development-server}

`dw server:start-dev` запускає локальний Server із вбудованою базою даних
SQLite і не потребує Docker чи окремого встановлення. Запускайте по одному
на кожен тестовий прогін, спрямовуйте на нього клієнт і worker SDK, а потім
зупиняйте його:

```bash
dw server:start-dev --port=0 --data-dir=./workflow-test-data --token-file=./dev.token
```

`--port=0` вибирає вільний порт і виводить endpoint. Використовуйте новий
каталог даних для кожного прогону, щоб тести не бачили workflow одне одного.
Параметри описано в
[`dw server:start-dev`](./polyglot/cli-reference.md#local-development-server).

Server для розробки перевіряє те, чого не може перевірити виконання в
процесі: перевірки протоколу й можливостей, оренди task і повторні спроби,
timer-и за годинником Server, signal-и, update, дочірні workflow, сесії
worker, зовнішнє сховище payload та експорт історії.

У Go модуль `workflowtest` (`go.durable-workflow.com/sdk/workflowtest`
v1.19.16) запускає такий Server для кожного тесту. Під час першого
використання він завантажує й перевіряє закріплений CLI 2.39.0, чий Server —
Native Server 3.74.0, і дає кожному тесту вільний loopback-порт, власний
каталог даних і новий токен:

```go
package orders

import (
	"testing"

	"go.durable-workflow.com/sdk/client"
	"go.durable-workflow.com/sdk/workflowtest"
)

func TestChargeOrderOnServer(t *testing.T) {
	server := workflowtest.StartDevServer(t)
	sdk, err := client.New(client.Config{Endpoint: server.Endpoint(), Token: server.Token()})
	if err != nil {
		t.Fatal(err)
	}
	_ = sdk // Start a worker and the workflow, then check the result.
}
```

`server.ExportHistory(ctx, workflowID, runID)` повертає експорт історії
запуску для `worker.ReplayExport`, а `server.Restart(t)` перезапускає Server
на місці, з тією самою адресою й даними. Див.
[Тестування із сервером для розробки](./polyglot/go.md#testing) у посібнику
з Go SDK.

## Replay перед розгортанням або відкатом {#replay-before-deployment}

Replay виконує код-кандидат workflow на записаній історії, не виконуючи
жодної activity. Якщо код ухвалює інше рішення, ніж записане, наприклад
викликає іншу activity або викликає їх в іншому порядку, replay повідомляє
про недетермінованість на цьому кроці. Запуск у production так само
завершився б невдачею на наступному workflow task. Див.
[Обмеження workflow](./constraints/workflow-constraints.md), де описано
правила, які зберігають детермінованість коду, і
[Версіонування](./features/versioning.md), щоб дізнатися, як змінювати код,
для якого відкриті запуски ще виконують replay.

### Збирання історій {#collect-histories}

Експортуйте репрезентативні запуски з Server:

```bash
dw workflow:history-export "$WORKFLOW_ID" "$RUN_ID" --output-file="replay/$RUN_ID.json"
```

`GET /api/workflows/{workflowId}/runs/{runId}/history/export` повертає той
самий пакет. Вибирайте відкриті й нещодавно закриті запуски, що покривають
шляхи activity, повторних спроб, signal, update, дочірніх workflow, timer-ів
і маркерів версій, які може зустріти кандидат, і зберігайте кожне покоління
запуску, що продовжувався як новий (continue-as-new).
Go SDK виконує replay лише закритих запусків.

Використовуйте повні історії. Server позначає експорт очищеного запуску
`history_complete: false` і `workflow.details_state: pruned`, і для такого
експорту неможливо виконати replay. Запуск, що містить ланцюжок причин
невдачі activity, експортується лише в переносному конверті історії; див.
[Експорт запуску з причинами](./failures-and-recovery.md#cause-chain-export).
Експорт зберігає посилання на зовнішні payload, тож replay потребує також
об'єктів, на які вони посилаються; див.
[Зберігання та архівування](./retention.md#export-before-pruning).

Виконуйте replay у CI з точною збіркою, яку ви розгортатимете, і без
облікових даних production. Перед відкатом також виконайте replay історій,
записаних новішою збіркою, на старішій збірці. Успішний replay покриває лише
записані шляхи та записаний префікс відкритого запуску, а не гілки, якими ще
не пройшов жоден запуск.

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

`worker.ReplayDirectory` виконує replay кожного експорту в каталозі,
`worker.ReplayExport` — одного, а `worker.ReplayContinuation` — запуску, що
продовжувався як новий. Розбіжність повідомляється як `*worker.ShapeMismatch` із
записаними й написаними в коді командами, послідовністю історії та рядком
вихідного коду. Див.
[Replay](https://go.durable-workflow.com/sdk/worker/#ReplayDirectory) у
документації Go.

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

`Replayer::replay()` приймає події історії з експорту, початкові вхідні дані й
чергу. `Replayer::replayPortableHistory()` приймає закритий запуск, експортований через
`Client::exportPortableWorkflowHistory()`, і додатково перевіряє його. Створюйте `Replayer` із кодеком
payload застосунку. Розбіжність викидає `NonDeterministicWorkflow`, чий
`workflowSource()` вказує метод, файл і рядок у коді. Див.
[посібник із тестування PHP](https://php.durable-workflow.com/build/testing/).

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

`Replayer.replay()` перевіряє переносний експорт історії й виконує його
replay або приймає сирі події історії з початковими вхідними даними старту.
Розбіжність викидає `NonDeterministicReplayError`. `verify_replay()` натомість
повертає звіт із функцією, файлом і рядком коду, де виникла розбіжність.
Див. [Тестування replay на історії з production](./polyglot/python.md#replay-testing-against-production-history)
у посібнику з Python SDK.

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

`WorkflowEnvironment::replay` виконує зареєстрований workflow на експорті без
виклику activity. Розбіжність повертає `Error::NonDeterministicReplay` з
послідовністю кроку та очікуваною й фактичною командами. Експорт відкритого
запуску може повідомити очікувальний префікс замість завершення; перевіряйте
той результат, на який очікуєте. Див.
[Replay експортованого запуску](./polyglot/rust.md#rust-replay-export) у
посібнику з Rust SDK.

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

`replay()` виконує визначення workflow на експортованому запуску без Server і без
worker і повертає кроки, які код надіслав би далі. `outcome` зі значенням
`nondeterminism` вказує послідовність і записану подію, якій код більше не
відповідає. `replay()` також приймає події, які повертає
`WorkflowHandle.history()`. Див. [Тести replay](./polyglot/typescript.md#replay) у
посібнику з TypeScript SDK.

</TabItem>
</Tabs>

## Швидкі тести із затримками {#keeping-delay-tests-fast}

Затримки timer-ів і повторних спроб на Server вимірюються цілими секундами,
тож дробова затримка не пришвидшує тест: SDK, який приймає 100 мс, округлює
її до однієї секунди.

- Засоби виконання в процесі не чекають. Віртуальний годинник Go одразу
  завершує timer-и, `WorkflowEnvironment` у Python миттєво запускає
  timer-и, а `WorkflowEnvironment` у Rust пропускає затримки timer-ів і
  повторних спроб.
- Server для розробки чекає в реальному часі. Зробіть затримку вхідним
  параметром або налаштуванням workflow, тримайте її короткою в інтеграційних
  тестах і майте окремий тест справжнього розкладу.
- Тримайте бюджети повторних спроб скінченними. Нульова затримка між
  повторними спробами в тесті перевіряє результати повторних спроб без
  очікування.
- Зміна годинника тестового процесу не змінює годинника Server.

## Див. також {#see-also}

- [Помилки й відновлення](./failures-and-recovery.md)
- [Версіонування](./features/versioning.md)
- [Розгортання worker-ів і Server без зупинки](./polyglot/worker-build-id-rollout.md)
