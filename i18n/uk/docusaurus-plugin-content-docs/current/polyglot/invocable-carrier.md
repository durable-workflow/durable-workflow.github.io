---
sidebar_position: 4
title: Invocable HTTP carrier
description: Carrier invocable_http лише для activities був зіставленням обробників PHP Server 2.x, яке нативний Server відхиляє. Натомість використовуйте invocable carriers для сервісних викликів або звичайний activity worker.
tags:
  - external-execution
  - invocable-carrier
  - worker-protocol
keywords:
  - invocable carrier
  - invocable_http
  - конфігурація зовнішнього виконавця
  - DW_INVOCABLE_CARRIERS_PATH
  - HTTP-обробник activity
  - оболонка вхідних даних external task
  - оболонка результату external task
---

# Invocable HTTP carrier {#invocable-http-carrier}

## Invocable carriers для сервісних викликів {#service-call-invocable-carriers}

Починаючи з релізу 3.68.0, нативний Server сам надсилає запити invocable carriers
для **сервісних викликів**: сервісних операцій між namespace, прив'язка яких
у каталозі має `handler_binding_kind: invocable_http`. Оператор перелічує
єдині endpoint, до яких може звертатися Server, у файлі
`durable-workflow.invocable-carriers.config`, шлях до якого задає
`DW_INVOCABLE_CARRIERS_PATH`. Кожен carrier перелічує цільові namespace,
які можуть ним користуватися:

```json
{
  "schema": "durable-workflow.invocable-carriers.config",
  "version": 1,
  "auth_refs": {
    "billing-token": {"type": "env", "env": "DW_BILLING_CARRIER_TOKEN"}
  },
  "carriers": {
    "billing-http": {
      "type": "invocable_http",
      "url": "https://carrier.example.com/run",
      "namespaces": ["billing"],
      "auth_ref": "billing-token",
      "timeout_seconds": 30,
      "retry_policy": {"max_attempts": 3, "backoff_seconds": [1, 5]}
    }
  }
}
```

Цільовий namespace публікує операцію, `handler_binding` якої називає
carrier, наприклад
`{"carrier": "billing-http", "handler": "billing.reconcile-ledger"}`.
Потім цю операцію викликає код workflow або клієнт. Після допуску виклику
Server надсилає carrier `POST` з оболонкою `external-task-input`
`activity_task`, а оболонка `external-task-result` від carrier
завершує виклик успішно або збоєм. Вхідні дані workflow ніколи не задають endpoint.

У релізах до 3.68.0 або коли прив'язка не називає жодного налаштованого carrier,
виклик із коду workflow завершується збоєм з `invocable_carrier_unavailable`, а
виклик клієнта залишається в стані `accepted`. Правила щодо цілі, TLS, секретів,
доставки й обмежень описано в розділі
[Invocable carriers](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#invocable-carriers)
довідника Server, а про публікацію операції та її виклик із коду workflow
на Go, PHP, Python або Rust читайте в посібнику
[Виклики сервісів між namespace](./service-operations.md).

## Activity worker, який викликає ваш HTTP-сервіс {#activity-worker-that-calls-your-http-service}

Щоб робота залишалася кроком activity у workflow, запустіть звичайний activity
worker на Go, PHP, Python, Rust або TypeScript SDK. Зареєструйте activity, код якої
викликає ваш HTTP-сервіс, і запустіть worker на черзі завдань, у яку workflow
планує цю activity. Worker опитує Server, як і будь-який інший worker,
діють власні retry policy і тайм-аути activity, а облікові дані сервісу
залишаються у worker. Див.
[Параметри activity у різних SDK](./activity-options.md).

## Пов'язані поверхні {#related-surfaces}

- [Виклики сервісів між namespace](./service-operations.md) — публікація та
  виклик сервісних операцій, які виконують нативні carriers для сервісних викликів.
- [Invocable carriers](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#invocable-carriers)
  у довіднику Server — нативний файл `DW_INVOCABLE_CARRIERS_PATH` і
  його правила.
- [Зовнішнє виконання](./external-execution.md) — незалежна від carrier
  продуктова межа, яку реалізує цей carrier.
- [Викличний PHP-обробник activity](./invocable-php-handler.md) — PHP-помічник,
  яким HTTPS endpoint розбирає вхідні оболонки, викликає activity callable
  та формує структуровані оболонки результату, яких очікує carrier.
- [Зовнішнє сховище payload](../features/external-payload-storage.md) —
  перенесення завеликих payload запиту чи результату в налаштований driver
  та подання їх перевірюваними посиланнями в тих самих schemas.
