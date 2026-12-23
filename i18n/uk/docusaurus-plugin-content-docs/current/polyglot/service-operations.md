---
title: Виклики сервісів між namespace
description: Опублікуйте сервісну операцію та довговічно викликайте її з іншого namespace.
---

import SdkSupport from '@site/src/components/SdkSupport';

# Виклики сервісів між namespace {#cross-namespace-service-calls}

Сервісна операція, також звана операцією Nexus, є підтримуваним довговічним викликом між namespace одного кластера Durable Workflow. Адреса містить цільовий namespace і трійку endpoint/сервіс/операція. Дочірній workflow або звичайний signal залишається у своєму namespace. Ні ім’я черги, ні інша мова не змінюють цього правила.

## Вибір підтримуваного API {#choose-a-supported-authoring-surface}

Підтримка в коді workflow: <SdkSupport feature="service_calls" />.

| Викликач | Опублікований API | Цільовий namespace |
| --- | --- | --- |
| Go SDK | З Native Server 3.64.0 або новішим: `workflow.CallServiceOperation(...)` ([Go SDK #295](https://github.com/durable-workflow/sdk-go/issues/295)) | `workflow.ServiceOperationOptions{Namespace: "billing"}` |
| PHP SDK | `WorkflowContext::serviceOperation()` | Параметр масиву `['namespace' => 'billing']` |
| Python SDK | `yield context.call_nexus_service(...)` | Ключовий аргумент `target_namespace='billing'` |
| Rust SDK | `ctx.call_nexus_service_with_options(...)` | `options.target_namespace = Some("billing".into())` на `NexusServiceOptions::new()` ([документація Rust](https://rust.durable-workflow.com/durable_workflow/struct.NexusServiceOptions.html)) |
| TypeScript SDK | Від 0.6.0: `ctx.serviceOperation(...)` ([довідник TypeScript API](https://typescript.durable-workflow.com/api/sdk/workflow/WorkflowContext/#serviceoperation)) | Параметр `namespace: 'billing'` |

:::note Invocable carriers
Server виконує сервісні виклики, написані в коді workflow, починаючи з релізу 3.64.0. Починаючи з релізу 3.68.0, він також виконує операції, прив’язані до invocable carrier (`invocable_http`): надсилає виклик carrier, якого оператор указав у файлі, названому в `DW_INVOCABLE_CARRIERS_PATH`, а результат carrier завершує виклик успішно або збоєм. Вхідні дані workflow ніколи не задають endpoint. Прив’язка називає налаштований carrier, і цей carrier має містити цільовий namespace виклику. Виклик, прив’язка якого не називає жодного налаштованого carrier, зокрема будь-який виклик carrier у попередньому релізі, одразу завершується збоєм з `invocable_carrier_unavailable`, який workflow може перехопити. Файл carrier, його правила безпеки вихідних з’єднань і обмеження описано в розділі [Invocable carriers](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#invocable-carriers) довідника Server.
:::

:::note Payload запиту, збережений за посиланням
Починаючи з релізу 3.68.0, сервісний виклик може передавати payload запиту, збережений за посиланням (`{codec, external_payload}`). Ціль workflow або activity отримує копію у сховищі власного namespace, якщо її політика зберігає значення такого розміру за посиланням, а інакше — байти inline. Цілі signal, update і query, а також invocable carriers завжди отримують байти inline. Попередні релізи завершують такий виклик збоєм з `external_request_payload_unsupported`.
:::

Для типізованого виклику Go використовуйте [документацію Go](https://go.durable-workflow.com/sdk/workflow/#CallServiceOperation), для прямолінійного API worker — [приклад PHP SDK](https://php.durable-workflow.com/build/workflows-activities/), а для генераторів — [довідник Python workflow](https://python.durable-workflow.com/reference/workflow/). Перед розгортанням викликача перевірте оголошений підключеним runtime контракт сервісних операцій. Сам API керування клієнта не доводить підтримку workflow worker.

У PHP SDK міжпросторові виклики наразі використовують параметр масиву. Еквівалентний типізований параметр відстежується у [PHP SDK #193](https://github.com/durable-workflow/sdk-php/issues/193).

## Публікація цільової операції {#publish-the-target-operation}

Цільовому namespace належать endpoint, сервіс, операція та worker обробника. Спочатку створіть namespace і запустіть worker, який реєструє цільовий тип workflow у вибраній черзі. Цей каталог використовує namespace `billing`, тип workflow `billing.invoice` і чергу `billing`.

Зміни каталогу потребують облікових даних адміністратора. Коли орендований workflow надсилає сервісну команду, runtime окремо перевіряє повноваження викликача.

```bash
curl --fail-with-body -X POST "$DURABLE_WORKFLOW_SERVER_URL/api/service-endpoints" \
  -H "Authorization: Bearer $DW_ADMIN_TOKEN" \
  -H "X-Namespace: billing" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{"endpoint_name":"billing"}'

curl --fail-with-body -X POST "$DURABLE_WORKFLOW_SERVER_URL/api/service-endpoints/billing/services" \
  -H "Authorization: Bearer $DW_ADMIN_TOKEN" \
  -H "X-Namespace: billing" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{"service_name":"invoices"}'

curl --fail-with-body -X POST "$DURABLE_WORKFLOW_SERVER_URL/api/service-endpoints/billing/services/invoices/operations" \
  -H "Authorization: Bearer $DW_ADMIN_TOKEN" \
  -H "X-Namespace: billing" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{"operation_name":"create","operation_mode":"sync","handler_binding_kind":"start_workflow","handler_target_reference":"billing.invoice","handler_binding":{"workflow_type":"billing.invoice","queue":"billing"},"deadline_policy":{"timeout_seconds":30}}'
```

Імена каталогу нормалізуються до нижнього регістру. Записи endpoint і сервісу організовують операцію, але не замінюють її справжнього обробника. Підтримуйте доступність сумісного worker у цільовому namespace. Реєстрація не доводить виконання роботи.

## Очікування та записані результати {#waiting-and-recorded-results}

PHP SDK за замовчуванням використовує `mode_override=sync` і `wait_for=completed`. Python використовує `mode='sync'` і `wait_for='completed'`. Обидва призупиняють виконання до довговічного кінцевого результату сервісу та відтворюють записаний результат або типізовану помилку в початковому місці виклику. Стан pending або started не є успішним бізнес-результатом.

Щоб чекати лише прийняття, PHP використовує `wait_for='accepted'` або `mode_override='async'`; Python підтримує `wait_for='accepted'`, `mode='async'` і helper `start_nexus_operation()`. TypeScript має `ctx.startServiceOperation()`. Зберігайте повернений id виклику для перевірки. Пізніше завершення не замінює початкове записане прийняття викликача. Якщо рішення workflow потребують результату цілі, вибирайте очікування завершення.

Обмежуйте виконання сервісу через `deadline_policy` каталогу, як вище. Політика приймає рівно одне поле: додатне ціле `timeout_seconds` або RFC3339 `deadline_at` із часовим зміщенням. Runtime записує один `call_deadline_at` від початкового прийняття. Replay, повторні спроби й пізніші зміни каталогу не можуть його скинути. Політика null не створює нового deadline сервісу.

Не використовуйте `wait_timeout_seconds` викликача як timeout виконання. Односекундний параметр очікування без deadline каталогу все ще може повернути результат цілі, яка завершується після трьох секунд. Після timeout перевірте початковий виклик і пов’язану ціль. Сплив часу не доводить відсутність зовнішніх ефектів, а скасування цілі є окремою політикою.

## Помилки, повторні спроби та ідемпотентність {#failures-retries-and-idempotency}

PHP передає кінцеві результати помилок сервісу через `ServiceOperationFailed`; Python піднімає `NexusOperationFailed` у точці yield. TypeScript викидає `ServiceOperationFailure`. Обробляючи помилку, зберігайте типізовані подробиці та id виклику. Очікувані бізнес-помилки може обробити код workflow; неочікувані можуть залишитися помилками workflow.

Runtime керує записаною політикою повторних спроб сервісу. Не додавайте другий цикл HTTP-повторів у код workflow. Для звичайних викликів PHP і Python створюють стабільні ключі. Якщо ключ задає застосунок, зберігайте ті самі ціль, запит і задуману операцію для повторів і replay. Новий ключ означає новий бізнес-запит, а не відновлення втраченої відповіді.

Для відкритих історій зберігайте стабільними цільовий namespace, трійку каталогу, payload і параметри очікування. Якщо довговічний намір змінюється, використовуйте гілку версії workflow.

## Дотримання межі namespace {#enforce-the-namespace-boundary}

Міжпросторовий параметр за замовчуванням — `allow`. Автентифікація, перевірки ролей, інші політики меж і авторизація namespace продовжують діяти. Ідентичність викликача походить від орендованого workflow; вхідні дані застосунку не можуть видати його за інший namespace.

Змінити це типове значення на `deny` не можна. Щоб відмовляти викликачам з інших namespace, перелічіть їх у `deny_callers` або перелічіть єдиних допущених викликачів в `allow_callers` у `boundary_policy` операції. Ці списки застосовуються й до викликачів із власного namespace цілі, тому список дозволених має містити і його. Для операції в `orders-prod`, яка допускає лише власний namespace і `billing-prod`:

```json
{"allow_callers": ["orders-prod", "billing-prod"]}
```

Політика відмовляє у виклику до dispatch обробника з `caller_namespace_denied` або `caller_namespace_not_allowed`. Виклики в межах одного namespace та інші політики меж також потрібно перевірити. Список викликачів не замінює облікові дані або ACL орендарів.

## Перевірка початкового виклику {#inspect-the-original-call}

Використовуйте [API подробиць виклику й каталогу](./server-api-reference.md#service-catalog-admin-apis) або [перевірку сервісних викликів CLI](./cli-reference.md#service-call-describe). Зберігайте разом id workflow/run викликача та цільового сервісного виклику. Перевірка лише для читання не запитує нового виконання. Для перевірки втраченої відповіді або заміни worker використовуйте початковий id.
