---
title: Кооперативне скасування
description: Запит обмеженого часом очищення workflow, його дочірніх workflow та activity.
---

# Кооперативне скасування {#cooperative-cancellation}

Server 2.5.0 додає кооперативне скасування через протокол 1.20. Потрібні
worker, що явно вмикають цю можливість. Перед використанням перевірте
виявлення runtime та підтримку можливості SDK.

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

{"reason":"Order withdrawn","cleanup_timeout_seconds":30}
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

Очищення може використати захист від скасування для стійких activity,
timer і викликів дочірніх workflow. Захист зберігає початковий дедлайн.
Якщо worker гине, заміна відтворює ту саму межу доставки та завершені
виклики очищення перед продовженням. Спливання дедлайну чи припинення
відкликає решту повноважень виконання.

Компенсація saga у PHP і Python SDK автоматично виконується під щитом.

Стара спроба activity не може опублікувати результат після відсікання.
Уже прийняті зовнішні побічні ефекти все одно потребують ідемпотентності
або звіряння на рівні застосунку.

## Області скасування {#cancellation-scopes}

Область скасування групує activity, таймери й дочірні workflow, щоб код
workflow міг скасувати їх разом, поки run продовжує роботу. Області потребують
кооперативного worker і Server, що оголошує
`server_capabilities.cancellation_scopes` версії 1: це Native Server
3.58.0 і новіші. SDK зчитують цю можливість під час реєстрації worker.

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
- Скасування run і далі доходить до кожної незахищеної області. Щойно
  запитано скасування run, нові області не відкриваються. Області належать
  одному run: продовжений run починає без жодної.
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
`cancellation_scope_execution_not_supported`, і нічого не записується. Go,
Python і Rust повертають цю помилку коду workflow. PHP натомість завершує
workflow task з помилкою, тож run продовжиться після оновлення Server.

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
