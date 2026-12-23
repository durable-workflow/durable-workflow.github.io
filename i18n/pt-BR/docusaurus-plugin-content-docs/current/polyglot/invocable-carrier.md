---
sidebar_position: 4
title: Chame seu próprio endpoint HTTPS
description: Use um serviço HTTP ou uma função serverless em um workflow, por meio de uma atividade ou com uma requisição que o próprio Server envia.
tags:
  - serverless
  - http
keywords:
  - transportador invocável
  - webhook
  - lambda
  - DW_INVOCABLE_CARRIERS_PATH
  - handler HTTP de atividade
---

# Chame seu próprio endpoint HTTPS {#invocable-http-carrier}

**Normalmente, chame-o a partir de uma
[atividade](../defining-workflows/activities.md).** Seu worker envia a
requisição com o cliente HTTP que você já conhece e guarda as credenciais. As
retentativas e os timeouts vêm das opções da atividade. Para isso, você não
precisa de nada desta página.

O resto desta página trata de outro caso: **você não quer executar um worker
para isso,** por exemplo, porque o código é uma função serverless. Então o
próprio Server envia a requisição.

## Como funciona {#service-call-invocable-carriers}

1. O operador do Server lista os endereços que ele pode chamar.
2. Você registra o endpoint como uma [operação de
   serviço](./service-operations.md).
3. Um workflow chama a operação e espera o resultado, como em qualquer outra
   etapa.

Um workflow nunca pode escolher o endereço. Ele só informa o nome da operação.

### 1. Permita o endereço {#allow-the-address}

Escreva um arquivo e defina `DW_INVOCABLE_CARRIERS_PATH` no Server com o caminho
dele:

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

O Server envia o valor de `DW_BILLING_CARRIER_TOKEN` como token bearer.
`namespaces` lista quem pode usar o endpoint. O endereço precisa ser público e
ter um certificado válido. A [referência do
Server](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#invocable-carriers)
traz as configurações para endereços privados, assinaturas e limites de tamanho.

### 2. Registre a operação {#register-the-operation}

Siga a seção [Publicar a operação de
destino](./service-operations.md#publish-the-target-operation), com estes
valores na última requisição:

```json
{
  "operation_name": "charge",
  "operation_mode": "sync",
  "handler_binding_kind": "invocable_http",
  "handler_binding": {"carrier": "billing-http", "handler": "billing.charge-card"},
  "deadline_policy": {"timeout_seconds": 60}
}
```

Se a chamada falhar com `invocable_carrier_unavailable`, o nome em `carrier` não
está no arquivo do Server, ou o namespace não está na lista dele.

### 3. Responda à requisição {#answer-the-request}

A requisição e a resposta têm uma forma fixa, com valores
[Avro](./avro-value-protocol.md) dentro. O SDK Python tem uma função para isso:

```python
from durable_workflow import lambda_invocable_activity_handler


def charge_card(order: str, cents: int) -> str:
    return f"charged {cents} for {order}"


# AWS Lambda calls this for each request.
handler = lambda_invocable_activity_handler({"billing.charge-card": charge_card})
```

Para outro framework web, `handle_invocable_http_request` recebe o corpo da
requisição e retorna o status, os cabeçalhos e o corpo da resposta. Veja [a
referência dela](https://python.durable-workflow.com/reference/invocable/).

- **Confira o token** antes de chamar a função. Ela não faz isso.
- **A mesma requisição pode chegar duas vezes** quando uma resposta se perde.
  Use o `task.idempotency_key` da requisição para perceber isso.

Em outras linguagens, os [schemas JSON](../platform-protocol-specs.md) descrevem
as duas formas.

## Veja também {#related-surfaces}

- [Chame um workflow em outro namespace](./service-operations.md)
- [Valores grandes](../features/external-payload-storage.md)
