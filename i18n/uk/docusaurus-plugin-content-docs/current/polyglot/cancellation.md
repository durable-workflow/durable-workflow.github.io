---
title: Кооперативне скасування
description: Запит обмеженого часом очищення workflow, його дочірніх workflow та activity.
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Кооперативне скасування {#cooperative-cancellation}

Для кооперативного скасування потрібні worker, що явно вмикають цю можливість.
Перед використанням перевірте виявлення runtime та її підтримку в SDK.

## Запит очищення {#request-cleanup}

Використовуйте `requestCancellation()` у PHP SDK, `request_cancellation()`
у Python чи Rust або маршрут Server `request-cancellation`. Run залишається
активним, поки код workflow обробляє запит і виконує очищення. Успішне
очищення завершує run зі статусом `Cancelled`.

```http
POST /api/workflows/{workflowId}/runs/{runId}/request-cancellation
X-Durable-Workflow-Control-Plane-Version: 2
Authorization: Bearer <operator-token>
X-Namespace: <namespace>
Content-Type: application/json

{"reason":"Order withdrawn","cleanup_timeout_seconds":300}
```

Обраний run має залишатися поточним. Перший прийнятий запит повертає
HTTP 202. Повторний повертає HTTP 200 з початковою ідентичністю запиту
й дедлайном. Зміна тайм-ауту в повторному запиті не продовжує бюджет очищення.

Незмінний контекст скасування містить ID запиту й кореня, причину,
ініціатора, джерело, початковий час запиту, дедлайн і впорядковану лінію
походження. Код workflow отримує його на записаній межі доставки.
Раніше завершені виклики відтворюються звичайним replay. Детерміновані
помічники `deadline()` і `remaining()` дозволяють очищенню ухвалювати
ті самі рішення після перезапуску.

Наявний `cancel()` негайно закриває run і не відновлює очищення workflow.
`terminate()` також закриває його негайно з результатом `Terminated`.

## Дайте очищенню достатньо часу {#cleanup-time}

Час відлічується від запиту. Типово Server дає 600 секунд. Якщо ви задаєте власний
час, оберіть значно більше за 60, як у прикладі вище. У деяких версіях SDK через
коротший час можна втратити все очищення:

| Версія SDK | 60 секунд або менше | Понад 60 секунд |
| --- | --- | --- |
| Go v1.21.2 | Очищення може бути втрачено | Очищення може початися приблизно на 60 секунд пізніше |
| PHP 3.63.3 | Очищення може бути втрачено | Не вимірювалося |
| Python 2.56.4 | Очищення може бути втрачено | Очищення теж може бути втрачено |
| TypeScript від 0.4.5 до 0.4.7 | Очищення може бути втрачено | Очищення може початися приблизно на 60 секунд пізніше |
| TypeScript 0.1.1, 0.2.0 і 0.4.4 | Очищення може бути втрачено | Очищення теж може бути втрачено |

Ці результати отримано на Server 3.74.0. Go v1.21.3, PHP 3.64.0, Python 2.56.5,
Rust 6.9.2 і TypeScript 0.4.8 виконують очищення за кілька секунд. Інші версії не вимірювалися.

Це трапляється, коли запит надходить під час виконання workflow task, а task
завершується очікуванням сигналу, умови, дочірнього workflow, групи або вибору.
Якщо task завершується очікуванням activity або таймера, цього не стається.
Server відхиляє task, щоб спершу доставити скасування. Ці версії не повертають
відхилений task належним чином. У версіях, де очищення лише починається пізніше,
run отримує наступний task, коли через 60 секунд закінчується lease. В інших він
більше не отримує жодного task, або кожен наступний знову завершується помилкою.
У PHP 3.64.0, Python 2.56.5 і Rust 6.9.2 очищення зупиняється після першого кроку, якщо
відхилений task завершився очікуванням групи або вибору.

[Очищення за дедлайном](../features/timeouts.md#timeout-cleanup) з коротким
резервом може бути втрачено так само.

Щоб знайти run, які втратили очищення, шукайте закриті run, що мають подію
`CooperativeCancellationRequested` і не мають `CooperativeCancellationDelivered`.

## Що може використовувати очищення {#cleanup-steps}

Очищення скасованого run може використовувати лише деякі кроки. Server 3.75.0
приймає їх більше, ніж попередні версії:

| Крок в очищенні скасованого run | Server 3.75.0 | Server 3.74.0 і раніші |
| --- | --- | --- |
| Activity, локальна activity, таймер, побічний ефект | Працює | Працює |
| Очікування дочірнього workflow, який запущено до запиту й який не скасовується разом із run | Працює | Працює |
| Memo, атрибути пошуку, маркер версії, сигнал іншому workflow | Працює | Відхиляється |
| Нова область скасування, навіть захищена | Працює, доки не надійде скасування самого run, наприклад в [очищенні після області](#cleanup-around-scope) | Відхиляється |
| Новий дочірній workflow | Відхиляється | Відхиляється |
| Паралельна група або вибір, наприклад activity наввипередки з таймером | Відхиляється | Відхиляється |
| Очікування умови або сигналу | Відхиляється | Відхиляється |

**Через відхилений крок решта очищення втрачається.** Server відхиляє кожну
спробу workflow task, тому жоден наступний крок очищення не виконується. Коли
час на очищення спливає, Server закриває run як `cancelled` з результатом очищення
`deadline_expired`.

Щоб цього уникнути:

- **Виконуйте кроки один за одним.** Якщо ваш SDK може запустити activity, не
  чекаючи на неї, запустіть кілька, а потім дочекайтеся кожної. Вони виконуються
  одночасно й без групи.
- **Задайте тайм-аут для activity** замість того, щоб запускати її наввипередки
  з таймером.
- **Скасуйте область, а не run,** якщо очищенню потрібно більше. Після
  скасування [області](#cancellation-scopes) працюють усі ці кроки. Виконуйте
  роботу в області та скасовуйте її з обробника сигналу або update. Тоді run
  закривається як завершений, а не як скасований, якщо workflow не завершить
  його помилкою.

Ті самі кроки можуть траплятися між запитом і наступним очікуванням workflow.
Server 3.75.0 приймає їх там. У 3.74.0 і раніших версіях memo, атрибути пошуку,
маркер версії, сигнал іншому workflow та нова область там відхиляються, і workflow
ніколи не отримує скасування. Щоб відкрити там область, потрібні також Go 1.21.3,
Rust 6.9.3 або TypeScript 0.4.5 чи новіша версія. PHP і Python для цього не
потребують оновлення.

## Очищення під час роботи з областю {#cleanup-around-scope}

Якщо run скасовано, поки workflow чекає в
[області скасування](#cancellation-scopes), надходять два скасування. Очікування в
області отримує скасування області. Наступний крок поза областю отримує
скасування самого run. Тому в усіх SDK звичайний виклик очищення після області
переривається ще до свого початку. Якщо цю помилку не перехопити, решта очищення
не виконається. Run усе одно закривається з результатом очищення `completed`.

Притримайте друге скасування на час очищення. Кожен приклад звільняє
зарезервований товар, коли доставку скасовано:

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package shipping

import (
	"errors"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID string
}

var (
	ShipOrder    = dw.Activity[Order, string]("orders.ship")
	ReleaseStock = dw.Activity[Order, string]("inventory.release")
)

func shipOrder(ctx workflow.Context, order Order) (string, error) {
	var shipment string
	err := workflow.WithCancellationScope(ctx, workflow.CancellationScopeOptions{}, func(ctx workflow.Context, _ *workflow.CancellationScope) error {
		var err error
		shipment, err = workflow.CallActivity(ctx, ShipOrder, order)
		return err
	})
	var cancelled *workflow.CancellationError
	if errors.As(err, &cancelled) {
		_, cleanupErr := workflow.CallActivity(ctx, ReleaseStock, order)
		var second *workflow.CancellationError
		if errors.As(cleanupErr, &second) && second.ScopeID == "" {
			// The run's own cancellation arrived before the call started. Make it again.
			_, cleanupErr = workflow.CallActivity(ctx, ReleaseStock, order)
		}
		return "", errors.Join(err, cleanupErr)
	}
	return shipment, err
}
```

Go SDK не може притримати друге скасування. Повторіть перший виклик очищення,
якщо він повертає `*workflow.CancellationError` із порожнім `ScopeID`. Наступні
кроки виконуються як звичайно.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Exception\WorkflowCancelled;
use DurableWorkflow\Worker\WorkflowContext;

final class ShipOrderWorkflow
{
    #[Workflow('orders.ship-order')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        try {
            return $context->cancellationScope(
                static fn (): string => $context->activity('orders.ship', [$orderId]),
            );
        } catch (WorkflowCancelled $request) {
            $context->cancellationShield(
                static fn () => $context->activity('inventory.release', [$orderId]),
            );

            throw $request;
        }
    }
}
```

Створіть worker з `enableCooperativeCancellation: true` і запустіть щонайменше
два процеси worker. Процес PHP worker виконує лише один task за раз, тому єдиний
процес не може почати очищення, доки activity не завершиться.

Worker, який зупиняють, наприклад під час розгортання, спершу завершує поточну activity. Другий
сигнал перериває її одразу, так само як і обмеження
`shutdownTimeoutSeconds`. Така спроба вважається невдалою, тому задайте для activity політику
повторних спроб і зробіть їх безпечними для повторення.

Не використовуйте локальні activity й області скасування в одному PHP workflow. Запуск
зависає, а локальна activity може виконатися кілька разів. Натомість використовуйте звичайну
activity.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow
from durable_workflow.errors import WorkflowCancelled


@workflow.defn(name="orders.ship-order")
class ShipOrder:
    def run(self, ctx, order_id):
        def ship():
            return (yield ctx.schedule_activity("orders.ship", [order_id]))

        try:
            return (yield from ctx.cancellation_scope(ship))
        except WorkflowCancelled:
            with ctx.cancellation_shield():
                yield ctx.schedule_activity("inventory.release", [order_id])
            raise
```

Створіть worker з `capabilities=["cooperative_cancellation"]`.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Error, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("orders.ship-order", |ctx, input| async move {
        let order_id = input.get(0).cloned().unwrap_or_default();
        let shipped = ctx
            .cancellation_scope(false, |scope| {
                let order_id = order_id.clone();
                async move { scope.activity("orders.ship", json!([order_id])).await }
            })
            .await;
        match shipped {
            Err(error @ Error::CancellationScopeRequested(_)) => {
                let _shield = ctx.cancellation_shield()?;
                ctx.activity("inventory.release", json!([order_id])).await?;
                Err(error)
            }
            other => other,
        }
    });
}
```

Зберіть worker із `.cooperative_cancellation(true)` і тримайте guard щита живим
на час викликів очищення.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="ship-order-scope.ts"
import { CancelledError, defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const ship = defineActivity<[orderId: string], string>('orders.ship');
const releaseStock = defineActivity<[orderId: string], string>('inventory.release');

export const shipOrder = defineWorkflow('orders.ship-order', async (ctx, orderId: string) => {
  try {
    return await ctx.cancellationScope((scope) => scope.activity(ship, orderId));
  } catch (error) {
    if (error instanceof CancelledError) {
      await ctx.cancellationShield(() => ctx.activity(releaseStock, orderId));
    }
    throw error;
  }
});
```

`cancellationShield()` потребує TypeScript 0.5.0 або новішої версії. У версіях 0.4.8
і 0.4.9 натомість виконуйте очищення за допомогою [saga](../features/sagas.md).
У версіях від 0.4.5 до 0.4.7 run, скасований в області, може зависнути, доки не
спливе його час на очищення.

</TabItem>
</Tabs>

## Оберіть політики операцій {#choose-operation-policies}

| Політика | Дочірній workflow | Віддалена activity | Локальна activity |
| --- | --- | --- | --- |
| TryCancel | Запросити очищення дочірнього workflow і продовжити очищення батьківського | Запросити зупинку callback і продовжити очищення workflow | Зупинити callback під наглядом і продовжити очищення |
| WaitCancellationCompleted | Дочекатися записаного термінального результату дочірнього workflow | Дочекатися стійкого підтвердження зупинки початкового callback | Приєднатися до стійкого підтвердження зупинки початкового callback |
| Abandon | Залишити дочірній workflow незалежним | Залишити activity незалежною в межах її початкового скінченного загального тайм-ауту | Відхиляється до допуску |

Закриття батьківського workflow має окрему політику. `RequestCancellation`
надсилає кооперативний запит із початковою лінією походження скасування
та обмеженим дедлайном. `RequestCancel` зберігає стару поведінку негайного
скасування.

Кожен дочірній workflow із підтримкою кооперації успадковує кореневу
ідентичність запиту й бюджет очищення. Він може отримати коротший дедлайн,
але не збільшити бюджет. Покинута операція має незалежний час життя та
не входить до спільного очікування очищення.

## Нагляд і відновлення {#supervision-and-recovery}

Кооперативні worker спостерігають скасування незалежно від heartbeat
activity застосунку. PHP використовує процеси callback під наглядом.
Python здійснює нагляд за async і синхронними callback. Rust здійснює
нагляд за async futures callback. Від’єднана робота та зовнішні служби
потребують власної поведінки скасування й ідемпотентності.

Очищення може використати захист від скасування для стійких activity
і timer; див. [що може використовувати очищення](#cleanup-steps). Захист зберігає початковий дедлайн.
Якщо worker гине, заміна відтворює ту саму межу доставки та завершені
виклики очищення перед продовженням. Спливання дедлайну чи припинення
відкликає решту повноважень виконання.

Компенсація saga у PHP, Python, Rust і TypeScript SDK автоматично виконується під
щитом.

Стара спроба activity не може опублікувати результат після відсікання.
Уже прийняті зовнішні побічні ефекти все одно потребують ідемпотентності
або звіряння на рівні застосунку.

## Області скасування {#cancellation-scopes}

Область скасування групує activity, таймери й дочірні workflow, щоб код
workflow міг скасувати їх разом, поки run продовжує роботу. Області потребують
кооперативного worker і Server, що оголошує
`server_capabilities.cancellation_scopes` версії 1: це Native Server
3.58.0 і новіші. SDK зчитують цю можливість під час реєстрації worker.

:::warning Спершу налаштуйте всі worker черги

Перш ніж розгортати workflow з областями скасування, задайте всім worker його
черги завдань однакові налаштування та ввімкніть кооперативне скасування. Worker,
який не може виконувати області, завершує помилкою завдання, що відкриває область,
і записує причину в журнал. Server повторює завдання, і run продовжується, коли
його візьме worker, який може виконувати області.

Для цього потрібні Go v1.22.0, PHP 3.65.2, Python 2.57.0, Rust 6.10.0 або
TypeScript 0.5.2 чи новіші версії. У попередніх версіях Go, PHP, Python і Rust
workflow отримує там помилку, хоча нічого не зламалося. Тоді saga виконує свою
компенсацію, а обробник помилок іде шляхом помилки.

:::

| | Go | PHP | Python | Rust |
| --- | --- | --- | --- | --- |
| Відкрити область | `workflow.WithCancellationScope(ctx, opts, body)` | `$context->cancellationScope($body)` | `yield from ctx.cancellation_scope(body)` | `ctx.cancellation_scope(shield_parent, body)` або `ctx.open_cancellation_scope(shield_parent)` |
| Скасувати її | `scope.Cancel(ctx, workflow.ScopeCancelOptions{Reason: reason})` | `$scope->cancel($reason)` | `yield scope.cancel(reason)` | `scope.cancel(Some(reason))?` |
| Захистити її | `workflow.CancellationScopeOptions{Shielded: true}` | `shieldParent: true` | `shield_parent=True` | `shield_parent: true` |
| Виклик, що очікує, отримує | `*workflow.CancellationError` із заданим `ScopeID` | `WorkflowCancelled` з `ScopedCancellationContext` | `CancellationScopeCancelled` | `Error::CancellationScopeRequested` |

- Activity, таймери й дочірні workflow, запущені в області, є її учасниками.
  Скасування області записує команду `request_scope_cancellation`, коли
  завершується workflow task. У цей момент нічого не викидається.
  Необов’язковий тайм-аут очищення становить від 1 секунди до 1 години,
  типово 30 секунд.
- На пізнішому workflow task скасування отримує виклик області, на який чекає
  workflow. Server відсікає activity й таймери області та просить кожен
  дочірній workflow скасуватися відповідно до його політики скасування.
  Дочірній workflow із `WaitCancellationCompleted` затримує доставку, доки не
  закриється. Перехопіть скасування області, щоб продовжити роботу після неї.
- Історія записує запит і його доставку, тож replay викидає скасування в тому
  самому виклику.
- Області можуть бути вкладеними. Скасування області доходить до її
  незахищених внутрішніх областей. Захищеної області не досягає ні скасування
  батьківської області, ні скасування run, тож її учасники виконуються до
  завершення.
- Після доставки скасування області в ній не починається жоден новий крок. Кожен
  наступний крок у ній одразу отримує те саме скасування. Захищений крок усе одно
  виконується: він належить найближчій зовнішній області, яку не скасовано, або
  run. Тож виконуйте очищення після області або під захистом. Для цього потрібні
  Go v1.22.0, PHP 3.65.2, Python 2.57.0, Rust 6.10.0 або TypeScript 0.5.3 чи
  новіші версії. У попередніх версіях Go, PHP, Python і Rust через такий крок run
  може зависнути.
- Цикл, який ігнорує скасування й далі починає кроки в області, завершує своє
  завдання workflow помилкою після 1000 таких кроків. Помилка називає область.
- Скасування run і далі доходить до кожної незахищеної області. У Server 3.75.0
  область може відкритися й після запиту на скасування run, доки workflow його не
  отримає. Якщо область не захищена, вона одразу переймає запит. У раніших
  версіях Server після запиту нові області не відкриваються.
- Області належать одному run: продовжений run починає без жодної.
- У Native 3.67.0 і новіших activity в області може використовувати `Abandon` у
  Go 1.17.0, PHP 3.62.0, Python 2.54.0 і Rust 6.6.0, якщо Server перелічує
  `abandon` у
  `cancellation_scopes.activity_cancellation_policies`. Скасування області
  залишає activity виконуватися, доки вона не завершиться або не мине її
  тайм-аут schedule-to-close, а її результат записується як зазвичай. Подальше
  очікування на неї повертає цей результат, лише якщо історія записала його до
  доставки скасування області.
- У Native 3.63.0 і новіших очікування сигналів і умов входять до області в Go
  1.14.0, PHP 3.60.0, Python 2.51.0 і Rust 6.4.0. PHP і Python не мають окремого
  очікування сигналу, тож у них до області входять лише очікування умов.
  Workflow у PHP чекають на сигнали через умови над `signals()`. Go 1.13.0 також
  виконує локальні activity в області через підготовлений шлях Native. Кожен SDK
  документує власну підтримку.
- Обробник update може скасувати область, у якій чекає workflow: у Go через
  `workflow.CurrentCancellationScope(ctx).Cancel`, у PHP 3.59.0 і новіших
  через `QueryContext::requestScopeCancellation()`, у Python 2.53.0 і новіших
  через `ctx.request_scope_cancellation()`, а в Rust 6.3.0 і новіших через
  `QueryContext::request_scope_cancellation`.

Із Server без цієї можливості відкриття області завершується помилкою
`cancellation_scope_execution_not_supported`, і нічого не записується. Завдання
workflow завершується цією помилкою, а код workflow її не отримує. У версіях до Go
v1.22.0, PHP 3.65.2, Python 2.57.0 і Rust 6.10.0 він її отримує.

Кожен SDK документує власні обмеження. У Go учасники області виконуються по
одному, а `Parallel`, `All` і `Select` усередині області відхиляються. У PHP
Server вирішує, яких учасників може поєднувати вибір, і перелічує їх у
`selection_member_pairs`. PHP 3.62.0 у Native 3.67.0 і новіших також поєднує
таймер із дочірнім workflow, групою дочірніх workflow або очікуванням умови. У
Python вибір усередині області поєднує activity з таймером або дочірній
workflow з очікуванням умови. Python 2.54.0 у Native 3.67.0 і новіших також
поєднує таймер із дочірнім workflow, групою дочірніх workflow або очікуванням
умови. До Native 3.63.0 очікування умови треба створити до відкриття області, а
handle учасника вибору не отримує скасування. У Rust, як і в PHP, Server
вирішує, яких учасників може поєднувати вибір. Rust 6.6.0 у Native 3.67.0 і
новіших також поєднує таймер із дочірнім workflow, групою дочірніх workflow або
очікуванням умови. Див.
[посібник Go](/docs/polyglot/go#cancellation-scopes), сайти SDK
[PHP](https://php.durable-workflow.com/),
[Python](https://python.durable-workflow.com/) і
[Rust](https://rust.durable-workflow.com/), а також README кожного SDK.

## Перегляд каскаду {#inspect-the-cascade}

Діагностика run містить `cancellation_cascade` із кореневим запитом,
run-учасниками, спробами activity, політиками, підтвердженнями зупинки,
дедлайнами й результатами очищення. CLI та Waterline показують те саме.

Життєвий цикл розрізняє `requested`, `delivered`, `cleaning_up`, `cancelled`,
`deadline_expired` і `terminated`. Неповне подання вказує, що не вдалося
перевірити, замість трактувати відсутнє підтвердження як доказ успіху.

Запит для несумісного активного worker claim повертає явну відмову
можливості без запису часткового скасування. Оновлення реєстрації
не оновлює вже виданий claim.

## Межі випуску {#release-boundary}

Запити для всього run, політики дочірніх workflow та activity, обмежене
захищене очищення, відновлення й перегляд каскаду складають підтримуваний
випуск.

[Області скасування](#cancellation-scopes) потребують Native Server 3.58.0
або новішого і випуску SDK, що їх містить: Go v1.7.0, PHP 3.58.0, Python 2.50.0
або Rust 6.1.0 і новіших.

Точні форми запитів, підтверджень і можливостей наведені в
[специфікації протоколу worker](/platform-protocol-specs/worker-protocol-api.openapi.yaml).
Мовні посібники написання workflow розміщені в [посібнику Go](/docs/polyglot/go)
і на сайтах SDK
[PHP](https://php.durable-workflow.com/),
[Python](https://python.durable-workflow.com/) і
[Rust](https://rust.durable-workflow.com/).
