---
sidebar_position: 4
title: Виклик власного HTTPS endpoint
description: Використовуйте HTTP-сервіс або serverless-функцію у workflow через activity або за допомогою запиту, який надсилає сам Server.
tags:
  - serverless
  - http
keywords:
  - invocable carrier
  - webhook
  - lambda
  - DW_INVOCABLE_CARRIERS_PATH
  - HTTP-обробник activity
---

# Виклик власного HTTPS endpoint {#invocable-http-carrier}

**Зазвичай викликайте його з [activity](../defining-workflows/activities.md).**
Ваш worker надсилає запит звичним для вас HTTP-клієнтом і зберігає облікові дані
в себе. Повторні спроби й ліміти часу визначають параметри activity. Для цього
вам нічого не потрібно з цієї сторінки.

Решта сторінки описує інший випадок: **ви не хочете запускати для цього
worker,** наприклад тому, що код є serverless-функцією. Тоді запит надсилає сам
Server.

## Як це працює {#service-call-invocable-carriers}

1. Оператор Server перелічує адреси, які той може викликати.
2. Ви реєструєте endpoint як [сервісну операцію](./service-operations.md).
3. Workflow викликає операцію й чекає на результат, як і в будь-якому іншому
   кроці.

Workflow ніколи не може вибрати адресу. Він лише називає операцію.

### 1. Дозвольте адресу {#allow-the-address}

Створіть файл і вкажіть шлях до нього в `DW_INVOCABLE_CARRIERS_PATH` на Server:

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

Server надсилає значення `DW_BILLING_CARRIER_TOKEN` як bearer-токен.
`namespaces` перелічує, хто може користуватися цим endpoint. Адреса має бути
публічною та мати дійсний сертифікат. Налаштування для приватних адрес, підписів
і обмежень розміру наведено в [довіднику
Server](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#invocable-carriers).

### 2. Зареєструйте операцію {#register-the-operation}

Виконайте кроки з розділу [Публікація цільової
операції](./service-operations.md#publish-the-target-operation), а в останньому
запиті вкажіть такі значення:

```json
{
  "operation_name": "charge",
  "operation_mode": "sync",
  "handler_binding_kind": "invocable_http",
  "handler_binding": {"carrier": "billing-http", "handler": "billing.charge-card"},
  "deadline_policy": {"timeout_seconds": 60}
}
```

Якщо виклик завершується помилкою `invocable_carrier_unavailable`, то імені з
`carrier` немає у файлі Server або namespace немає в його списку.

### 3. Дайте відповідь на запит {#answer-the-request}

Запит і відповідь мають сталу форму та містять значення
[Avro](./avro-value-protocol.md). У Python SDK для цього є функція:

```python
from durable_workflow import lambda_invocable_activity_handler


def charge_card(order: str, cents: int) -> str:
    return f"charged {cents} for {order}"


# AWS Lambda calls this for each request.
handler = lambda_invocable_activity_handler({"billing.charge-card": charge_card})
```

Для іншого вебфреймворку є `handle_invocable_http_request`. Вона приймає тіло
запиту й повертає статус, заголовки та тіло відповіді. Див. [її
довідку](https://python.durable-workflow.com/reference/invocable/).

- **Перевірте токен,** перш ніж викликати функцію. Сама вона цього не робить.
- **Той самий запит може надійти двічі,** якщо відповідь загубилася. Помітити це
  допоможе `task.idempotency_key` у запиті.

Для інших мов обидві форми описують [схеми JSON](../platform-protocol-specs.md).

## Див. також {#related-surfaces}

- [Виклик workflow в іншому namespace](./service-operations.md)
- [Великі значення](../features/external-payload-storage.md)
