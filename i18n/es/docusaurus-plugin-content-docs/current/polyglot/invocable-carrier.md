---
sidebar_position: 4
title: Transportador HTTP invocable
description: El transportador invocable_http exclusivo de actividades era una asignación de manejadores de PHP Server 2.x que el Server nativo rechaza. Utiliza en su lugar transportadores invocables de llamadas de servicio o un worker de actividades normal.
tags:
  - external-execution
  - invocable-carrier
  - worker-protocol
keywords:
  - transportador invocable
  - invocable_http
  - configuración de ejecutor externo
  - DW_INVOCABLE_CARRIERS_PATH
  - manejador HTTP de actividad
  - sobre de entrada de tarea externa
  - sobre de resultado de tarea externa
---

# Transportador HTTP invocable {#invocable-http-carrier}

## Transportadores invocables de llamadas de servicio {#service-call-invocable-carriers}

A partir de la versión 3.68.0, el Server nativo envía él mismo las solicitudes a
los transportadores invocables para las **llamadas de servicio**: operaciones de
servicio entre espacios de nombres cuyo vínculo de catálogo es
`handler_binding_kind: invocable_http`. El operador enumera los únicos
endpoints a los que puede acceder el Server en un archivo
`durable-workflow.invocable-carriers.config`, indicado por
`DW_INVOCABLE_CARRIERS_PATH`. Cada transportador enumera los espacios de nombres
de destino que pueden usarlo:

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

El espacio de nombres de destino publica una operación cuyo `handler_binding`
nombra el transportador, por ejemplo
`{"carrier": "billing-http", "handler": "billing.reconcile-ledger"}`.
Después, el código del workflow o un cliente llama a esa operación. Una vez
admitida la llamada, el Server envía al transportador un `POST` con un sobre
`external-task-input` de tipo `activity_task`, y el sobre `external-task-result`
del transportador completa la llamada o la hace fallar. La entrada del workflow
nunca proporciona un endpoint.

En versiones anteriores a la 3.68.0, o cuando el vínculo no nombra ningún
transportador configurado, una llamada desde el código del workflow falla con
`invocable_carrier_unavailable`, y una llamada de cliente permanece en
`accepted`. Consulta
[Invocable carriers](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#invocable-carriers)
en la referencia del Server para conocer las reglas de destino, TLS, secretos,
entrega y límites, y
[Llamadas de servicio entre espacios de nombres](./service-operations.md) para
publicar una operación y llamarla desde código de workflow en Go, PHP, Python o
Rust.

## Un worker de actividades que llama a tu servicio HTTP {#activity-worker-that-calls-your-http-service}

Para mantener el trabajo como un paso de actividad en el workflow, ejecuta un
worker de actividades normal con el SDK de Go, PHP, Python, Rust o TypeScript. Registra una
actividad cuyo código llame a tu servicio HTTP y ejecuta el worker en la cola de
tareas en la que el workflow planifica la actividad. El worker hace sondeo al
Server como cualquier otro worker, se aplican la política de reintentos y los
plazos propios de la actividad, y las credenciales del servicio permanecen en el
worker. Consulta
[Opciones de actividad entre SDKs](./activity-options.md).

## Interfaces relacionadas {#related-surfaces}

- [Llamadas de servicio entre espacios de nombres](./service-operations.md):
  cómo publicar y llamar las operaciones de servicio que ejecutan los
  transportadores nativos de llamadas de servicio.
- [Invocable carriers](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#invocable-carriers)
  en la referencia del Server: el archivo nativo `DW_INVOCABLE_CARRIERS_PATH` y
  sus reglas.
- [Interfaz de ejecución externa](./external-execution.md): el límite de producto
  independiente del transportador que implementa este componente.
- [Manejador PHP de actividades invocables](./invocable-php-handler.md): el
  método auxiliar PHP que un endpoint HTTPS utiliza para analizar sobres de
  entrada, despachar funciones de actividad y emitir los sobres de resultado
  estructurados que espera un transportador.
- [Almacenamiento externo de cargas útiles](../features/external-payload-storage.md):
  cómo se trasladan cargas grandes de solicitud o resultado a un controlador
  configurado y se representan mediante referencias verificables dentro de los
  mismos esquemas de entrada y resultado del transportador.
