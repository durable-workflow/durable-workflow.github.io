---
sidebar_position: 4
title: Llamar a tu propio endpoint HTTPS
description: Usa un servicio HTTP o una función serverless desde un workflow, con una actividad o con una solicitud que envía el propio Server.
tags:
  - serverless
  - http
keywords:
  - transportador invocable
  - webhook
  - lambda
  - DW_INVOCABLE_CARRIERS_PATH
  - manejador HTTP de actividad
---

# Llamar a tu propio endpoint HTTPS {#invocable-http-carrier}

**Normalmente, llámalo desde una
[actividad](../defining-workflows/activities.md).** Tu worker envía la solicitud
con el cliente HTTP que ya conoces y guarda las credenciales. Los reintentos y
los tiempos límite salen de las opciones de la actividad. Para eso no necesitas
nada de esta página.

El resto de esta página trata otro caso: **no quieres ejecutar un worker para
esto,** por ejemplo, porque el código es una función serverless. Entonces es el
Server quien envía la solicitud.

## Cómo funciona {#service-call-invocable-carriers}

1. El operador del Server enumera las direcciones a las que se puede llamar.
2. Tú registras el endpoint como una [operación de
   servicio](./service-operations.md).
3. Un workflow llama a la operación y espera el resultado como en cualquier otro
   paso.

Un workflow nunca puede elegir la dirección. Solo nombra la operación.

### 1. Permite la dirección {#allow-the-address}

Escribe un archivo y define `DW_INVOCABLE_CARRIERS_PATH` en el Server con su
ruta:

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

El Server envía el valor de `DW_BILLING_CARRIER_TOKEN` como token bearer.
`namespaces` enumera quién puede usar el endpoint. La dirección debe ser pública
y tener un certificado válido. La [referencia del
Server](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#invocable-carriers)
incluye los ajustes para direcciones privadas, firmas y límites de tamaño.

### 2. Registra la operación {#register-the-operation}

Sigue los pasos de [Publicar la operación de
destino](./service-operations.md#publish-the-target-operation), con estos
valores en la última solicitud:

```json
{
  "operation_name": "charge",
  "operation_mode": "sync",
  "handler_binding_kind": "invocable_http",
  "handler_binding": {"carrier": "billing-http", "handler": "billing.charge-card"},
  "deadline_policy": {"timeout_seconds": 60}
}
```

Si la llamada falla con `invocable_carrier_unavailable`, el nombre de `carrier`
no está en el archivo del Server, o el espacio de nombres no está en su lista.

### 3. Responde a la solicitud {#answer-the-request}

La solicitud y la respuesta tienen una forma fija, con valores
[Avro](./avro-value-protocol.md) dentro. El SDK de Python tiene una función para
ello:

```python
from durable_workflow import lambda_invocable_activity_handler


def charge_card(order: str, cents: int) -> str:
    return f"charged {cents} for {order}"


# AWS Lambda calls this for each request.
handler = lambda_invocable_activity_handler({"billing.charge-card": charge_card})
```

Para otro framework web, `handle_invocable_http_request` recibe el cuerpo de la
solicitud y devuelve el estado, los encabezados y el cuerpo de la respuesta.
Consulta [su
referencia](https://python.durable-workflow.com/reference/invocable/).

- **Comprueba el token** antes de llamar a la función. Ella no lo hace.
- **La misma solicitud puede llegar dos veces** si se pierde una respuesta. Usa
  el valor `task.idempotency_key` de la solicitud para detectarlo.

Para otros lenguajes, los [esquemas JSON](../platform-protocol-specs.md)
describen ambas formas.

## Véase también {#related-surfaces}

- [Llamar a un workflow de otro espacio de nombres](./service-operations.md)
- [Valores grandes](../features/external-payload-storage.md)
