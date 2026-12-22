---
sidebar_position: 15
title: Керування версіями
description: Змінюйте код workflow, поки запуски відкриті, за допомогою маркерів патчів і версій, які записує Durable Workflow Server, поетапних патчів, перевірки використання версій і сумісних аргументів workflow та activity в Go, PHP, Python, Rust і TypeScript SDK.
tags:
  - versioning
  - determinism
  - deployments
keywords:
  - керування версіями workflow
  - patched
  - getVersion
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Керування версіями {#versioning}

Workflow можуть залишатися відкритими місяцями, поки їхній код продовжує
змінюватися. Worker виконує replay кожного запуску з його історії, тому новий
код має робити ті самі durable виклики в тому самому порядку, що й код, який
записав цю історію. Інакше зміна, яка додає, видаляє або переставляє activity,
timer, дочірній workflow чи очікування, зламала б replay кожного запуску, що
вже пройшов це місце.

Цю проблему розв'язує маркер версії. Коли запуск уперше доходить до точки
зміни, він записує, яку гілку обрав. Під час replay запуск читає записаний
вибір замість того, щоб вирішувати знову, тож старі запуски зберігають свій
старий шлях, а нові йдуть новим.

## Що записує Server {#what-the-server-records}

Точка зміни надсилає команду `record_version_marker` з `change_id` і цілими
значеннями `version`, `min_supported` і `max_supported`. Server відхиляє
завершення workflow task, якщо ідентифікатор зміни порожній або версія не є
цілим числом. Інакше він записує подію `VersionMarkerRecorded`.

Яку версію записати, вирішує worker, а не Server, і він же перевіряє replay
відносно неї:

- Запуск, який уперше доходить до точки зміни, записує найновішу підтримувану
  версію.
- Запуск, який записав маркер, виконує replay з цією версією.
- Запуск, який пройшов точку зміни ще до її появи, не має маркера. Він виконує
  replay з типовою версією `-1`, яка обирає стару (legacy) гілку.
- Записана версія поза діапазоном, який підтримує код, ламає replay цього
  запуску.

Використовуйте один ідентифікатор зміни для однієї логічної зміни й ніколи не
використовуйте його повторно для іншої зміни. Маркер належить своєму запуску:
запуск, розпочатий через continue-as-new, починається без маркерів.

## Патч для зміни {#patched}

`patched()` — це поширена форма: вона записує версію `1` для нових запусків і
повертає для них true, а для запусків, які пройшли точку зміни до її появи,
повертає false. Кожен приклад додає перевірку на шахрайство перед списанням
коштів за замовлення.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID string
}

var (
	CheckFraud = dw.Activity[Order, bool]("orders.check-fraud")
	Charge     = dw.Activity[Order, string]("orders.charge")
)

func processOrder(ctx workflow.Context, order Order) (string, error) {
	if workflow.Patched(ctx, "orders.fraud-check") {
		if _, err := workflow.CallActivity(ctx, CheckFraud, order); err != nil {
			return "", err
		}
	}
	return workflow.CallActivity(ctx, Charge, order)
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class ProcessOrderWorkflow
{
    #[Workflow('orders.process')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        if ($context->patched('orders.fraud-check')) {
            $context->activity('orders.check-fraud', [$orderId]);
        }

        return $context->activity('orders.charge', [$orderId]);
    }
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="orders.process")
class ProcessOrder:
    def run(self, ctx, order_id):
        if (yield ctx.patched("orders.fraud-check")):
            yield ctx.schedule_activity("orders.check-fraud", [order_id])
        return (yield ctx.schedule_activity("orders.charge", [order_id]))
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("orders.process", |ctx, input| async move {
        let order_id = input.get(0).cloned().unwrap_or_default();
        if ctx.patched("orders.fraud-check")? {
            ctx.activity("orders.check-fraud", json!([order_id.clone()])).await?;
        }
        ctx.activity("orders.charge", json!([order_id])).await
    });
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="process-order.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const checkFraud = defineActivity<[orderId: string], boolean>('orders.check-fraud');
const charge = defineActivity<[orderId: string], string>('orders.charge');

export const processOrder = defineWorkflow('orders.process', async (ctx, orderId: string) => {
  if (await ctx.patched('orders.fraud-check')) {
    await ctx.activity(checkFraud, orderId);
  }
  return await ctx.activity(charge, orderId);
});
```

</TabItem>
</Tabs>

Запуск зберігає своє перше рішення для ідентифікатора зміни, тому пізніші
виклики з тим самим ідентифікатором у цьому запуску повертають ту саму
відповідь.

## Діапазони версій {#get-version}

Коли точка зміни проходить через кілька версій, `getVersion()` приймає
найстарішу та найновішу версії, які підтримує код, і повертає ту, яку слід
виконати. Нові запуски записують найновішу; запуски без маркера отримують `-1`.

| SDK | Виклик |
| --- | --- |
| Go | `version, err := workflow.GetVersion(ctx, "orders.pricing", workflow.DefaultVersion, 2)` |
| PHP | `$version = $context->getVersion('orders.pricing', -1, 2);` |
| Python | `version = yield ctx.get_version("orders.pricing", -1, 2)` |
| Rust | `let version = ctx.get_version("orders.pricing", -1, 2)?;` |
| TypeScript | `const version = await ctx.getVersion('orders.pricing', DEFAULT_VERSION, 2);` |

Розгалужуйте код за поверненим значенням і зберігайте гілку для кожної версії
між мінімумом і максимумом. Щоб додати версію, підніміть максимум і додайте її
гілку. Щоб прибрати найстарішу гілку, підніміть мінімум після того, як
[перевірка використання версій](#check-version-usage) покаже, що вона більше
не потрібна жодному відкритому запуску. Запуск, чия записана версія нижча за
новий мінімум, після цього не пройде replay.

## Видалення старої гілки {#deprecate-patch}

Коли жоден відкритий запуск уже не може піти старою гілкою, видаліть її та
замініть виклик `patched()` викликом `deprecatePatch()` у тому самому місці.
Цей виклик зберігає маркер на місці для запусків, які його записали, а нові
запуски так само його записують, тож replay проходять історії з обох боків
очищення. Видаліть сам виклик, коли жоден відкритий запуск уже не має цього
маркера.

| SDK | Виклик |
| --- | --- |
| Go | `workflow.DeprecatePatch(ctx, "orders.fraud-check")` |
| PHP | `$context->deprecatePatch('orders.fraud-check');` |
| Python | `yield ctx.deprecate_patch("orders.fraud-check")` |
| Rust | `ctx.deprecate_patch("orders.fraud-check")?;` |
| TypeScript | `await ctx.deprecatePatch('orders.fraud-check');` |

## Коли запуск не може продовжитися з новим кодом {#blocked-run}

Запуск зупиняється, коли worker не може виконати його replay з наявним кодом.
Історія зберігається, але сам запуск далі не піде, навіть після повернення до
старого коду. Waterline показує «Replay blocked» і місце в коді.

1. Розгорніть код, який може виконати replay запуску: старий код або новий із
   викликом `patched()`.
2. Виконайте `dw workflow:repair <workflow-id>` для кожного заблокованого запуску.
   Server 3.74.0 не може зробити цього для запуску, який чекає з тайм-аутом. У
   такому разі надішліть його signal ще раз.

Зробіть це, поки не минув тайм-аут очікування. Коли він мине, workflow піде
гілкою тайм-ауту, навіть якщо signal надійшов вчасно, але запуск тоді був
заблокований.

## Поетапні патчі для поступових розгортань {#staged-patches}

Під час поступового розгортання старі й нові worker-и опитують ту саму чергу.
Зі звичайним викликом `patched()` перший новий worker записує нову гілку, і
старий worker, який візьме наступний task запуску, не зможе виконати його
replay. Поетапний патч закриває це вікно: worker-и оголошують ідентифікатори
змін, для яких можуть виконати replay, нові рішення зберігають стару гілку,
доки оператор не активує зміну, а worker, який не може виконати replay
записаного патча, передає task тому, хто може.

Поетапним патчам потрібен Native Server 3.37.0 або новіший з
`DW_WORKFLOW_TURN_ENROLLMENT=true` і worker-и на протоколі 1.24. Worker-и Go,
PHP, Python, Rust і TypeScript (0.4.0 і новіші) оголошують підтримувані
ідентифікатори патчів. [Поетапні патчі](../polyglot/staged-patches.md)
описують життєвий цикл (підготовка, розгортання, активація, позначення
застарілим і видалення), відкат і приклади.

## Перевірка відкритих запусків перед вилученням гілки {#check-version-usage}

Перш ніж підняти мінімальну версію або видалити стару гілку `patched()`,
знайдіть відкриті запуски, які від неї ще залежать. Запитуйте для одного типу
workflow, одного ідентифікатора зміни та мінімальної версії, яку хочете
зберегти. Для точки зміни `patched()` використовуйте мінімум `1`.

Кожен відкритий запуск потрапляє в один із трьох станів:

- **legacy:** він записав версію, нижчу за мінімум, тож виконає replay через
  гілку, яку ви хочете видалити.
- **current:** він записав версію, що дорівнює мінімуму або вища за нього.
- **unknown:** він не записав маркера для цього ідентифікатора зміни
  (`marker_absent`), або його історія недоступна (`history_unavailable`) чи
  некоректна (`history_invalid`).

Запуск, який почався до появи точки зміни, виконує replay старої гілки без
запису маркера, тому він відображається як **unknown**, а не legacy. Запуск,
який ще не дійшов до точки зміни, теж має стан unknown і ще може записати стару
версію. Вилучайте гілку лише тоді, коли **legacy й unknown обидва дорівнюють
нулю**, після того як ви зупинили нові старти, що ще можуть піти старим шляхом.

Лічильники охоплюють усі відкриті запуски до застосування будь-якого фільтра
стану чи обмеження сторінки й не включають закриті запуски. Відповідь та сама,
незалежно від того, який SDK записав маркери. Результати розбиваються на
сторінки за ідентифікатором запуску; після будь-якої зміни починайте запит
спочатку.

| Де | Як |
| --- | --- |
| Waterline | Сторінка **Version usage**. |
| CLI | `dw workflow:version-usage <workflow-type> <change-id> --min-version=N` з `--state`, `--limit`, `--namespace` і `--json`. |
| Server API | `GET /api/workflow-version-usage` на Server 3.12.0 або новішому, який оголошує `capabilities.workflow_version_usage`. |
| Go | `c.WorkflowVersionUsage(ctx, client.VersionUsageOptions{WorkflowType: "orders.process", ChangeID: "orders.fraud-check", MinVersion: 1})` |
| PHP | `$client->workflowVersionUsage('orders.process', 'orders.fraud-check', 1)` |
| Python | `await client.workflow_version_usage("orders.process", "orders.fraud-check", 1)`, починаючи з 2.56.0 |
| Rust | `client.workflow_version_usage(VersionUsageOptions::new("orders.process", "orders.fraud-check", 1)).await?`, починаючи з 6.8.0 |
| TypeScript | Методу клієнта немає; використовуйте CLI або Server API. |

Старіший Server повідомляє, що перевірка недоступна; він ніколи не повертає
порожній результат. Перевірка — це спостереження в реальному часі, а не
бар'єр для розгортання.

## Replay перед зміною збірок {#replay-before-changing-builds}

Перш ніж просунути нову збірку, виконайте replay репрезентативних відкритих і
нещодавно закритих історій на її точному коді. Перед відкатом виконайте replay
історій, записаних новішою збіркою, на старішій. Дотримуйтеся
[контролю replay-тестування](../testing.md#replay-before-deployment). Сумісна
когорта збірок або відбиток визначення не доводять сумісності replay.

[Розгортання Worker Build ID](../polyglot/worker-build-id-rollout.md) описує
когорти збірок, просування, спорожнення та перенесення довготривалого
ланцюжка на нову збірку під час його наступного
[continue-as-new](./continue-as-new.md#continue-on-a-promoted-build).

## Еволюція записаних вхідних аргументів {#evolving-recorded-entry-arguments}

Запуск зберігає аргументи, записані під час його старту, і розгортання їх не
переписує. Під час replay worker зіставляє ці записані значення з поточною
точкою входу workflow **до виконання будь-якого коду workflow**, тож гілка
`patched()` усередині тіла не може врятувати несумісну сигнатуру.

| Зміна точки входу | Вплив на запуск, записаний з `[7]` |
| --- | --- |
| Додати необов'язковий кінцевий аргумент зі значенням за замовчуванням | Старий аргумент і далі зіставляється; новий отримує значення за замовчуванням. |
| Додати обов'язковий кінцевий аргумент | Старий запуск не має для нього значення. |
| Вставити, видалити або переставити початкові аргументи | Записані значення потрапляють не в той параметр. |
| Змінити тип аргументу, наприклад ціле число на рядок | Записане ціле число не стає рядком. |
| У Rust додати обов'язкове поле до типу вхідних даних | Записані вхідні дані не декодуються. Натомість додайте необов'язкове поле або поле з типовим значенням Serde. |

Надавайте перевагу додаванню необов'язкового кінцевого аргументу або новому
типу workflow для іншого контракту вхідних даних. Перевіряйте збережені вхідні
дані реальних запусків з новим визначенням, зокрема холодний replay після
durable очікування.

[Безпечно змінюйте вхідні дані workflow](./changing-workflow-input.md) містить повний приклад
із тестом replay для кожного SDK.

### Захист входу в сервісних SDK {#service-sdk-entry-safeguard}

PHP, Python і Rust SDK перевіряють записані вхідні аргументи до виконання коду
workflow. Несумісні вхідні дані завершують невдачею **workflow task** з
`failure_reason: workflow_entry_arguments_mismatch`; worker не надсилає
`fail_workflow`, тож **запуск** залишається відкритим, а його вхідні дані,
історія, прив'язка до збірки й дедлайни не змінюються. PHP перевіряє
обов'язкові позиційні аргументи та їхні оголошені типи. Python перевіряє
кількість аргументів і значення за замовчуванням; анотації не
перевіряються примусово. Типізовані адаптери Rust перевіряють, що вхідні дані
декодуються. Go і TypeScript SDK не повідомляють цієї причини.

Перегляньте `latest_workflow_task_failure.reason` у налагоджувальній відповіді
запуску, відновіть код, який приймає початкові вхідні дані, а потім виконайте
кроки з [Відмови входу в сервісному режимі та відновлення](../failures-and-recovery.md#service-entry-recovery).
Не замінюйте вхідні дані, не змінюйте історію й не скидайте дедлайн. Код
застосунку, який успішно зіставляє аргументи, а потім викидає помилку, як
завжди завершує запуск невдачею. Безпечна маршрутизація замінних worker-ів
також використовує
[можливість worker для перевірки входу](../polyglot/worker-compatibility-routing.md#definition-fingerprint-evolution).

## Еволюція аргументів і результатів activity {#evolving-activity-arguments-and-results}

Activity має два збережені контракти: аргументи, записані під час її
планування, і результат, записаний після її завершення. Розгортання не
переносить ні те, ні інше. Очікувана спроба або повторна спроба отримує
початкові аргументи й виконується на тому worker, який її забере, можливо, на
старішій збірці. Під час replay код workflow отримує записаний результат без
повторного виконання activity. Збіг типу та позиції activity не є перевіркою
схеми, тож змінена структура даних може зламати код застосунку без помилки
replay.

### Додавайте необов'язкові вхідні дані {#additive-activity-input}

Зберігайте наявні позиційні аргументи та їхнє значення, а нові вхідні дані
додавайте як необов'язковий кінцевий аргумент зі значенням за замовчуванням
(PHP, Python, TypeScript) або як необов'язкове поле структури вхідних даних
(Go, Rust). Значення за замовчуванням заповнює відсутнє значення; воно не
перетворює несумісне записане значення й не виправляє переставлений аргумент.
Зберігайте ідемпотентність activity: повторна спроба може виконатися після
розгортання.

### Читайте старі результати з резервним значенням {#additive-activity-result}

Коли новий результат додає поле, код workflow має й далі приймати старі
записані результати без нього. Читайте поле з резервним значенням, яке
зберігає старий бізнесовий зміст, наприклад типову валюту, і зберігайте це
резервне значення для кожної історії, яка ще може пройти replay, зокрема для
query. Розгортайте сумісних читачів раніше за код, що записує нову форму.

### Для іншого контракту використовуйте новий тип {#incompatible-activity-contract}

Якщо поле перейменовано, змінено представлення або зміст, залиште старий тип
activity зареєстрованим і додайте новий. Сховайте перемикання за `patched()`
у місці виклику планування, щоб старі історії зберегли свою стару activity, а
нові запуски планували новий тип. Гілка всередині activity не виправить
аргументи, які спричиняють помилку ще до виконання її тіла, а маркер не
переписує результати, які вже є в історії.

Перевіряйте обидві межі розгортання на реальних пакетах: заплануйте старим
кодом і виконайте activity новим кодом, а потім завершіть старим кодом activity
й виконайте replay новим кодом workflow. Перегляньте також
[рецепт еволюції даних signal](./signals.md#evolve-a-signal-payload).

Якщо ви запускаєте workflow за допомогою вбудованої бібліотеки Laravel, див.
[Перенесення застосунку Laravel у сервісний режим](/docs/laravel-adoption/).
