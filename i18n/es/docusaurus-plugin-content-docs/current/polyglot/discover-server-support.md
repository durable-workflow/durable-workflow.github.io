---
sidebar_position: 13
title: Descubrir qué admite un Server
description: Pregunta a un Durable Workflow Server en ejecución qué admite y lee la respuesta de registro, en lugar de comparar números de versión.
tags:
  - server
  - agents
  - compatibility
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Descubrir qué admite un Server {#discover-what-a-server-supports}

Si tu herramienta, script o agente necesita saber si un Server admite algo,
pregúntaselo al Server. No lo deduzcas de las tablas de versiones de esta
documentación. Te dicen qué versión instalar. No pueden decirte qué versión se
está ejecutando ni cómo está configurado su namespace.

Hay dos respuestas que leer:

1. `GET /api/cluster/info` indica qué ofrece el Server.
2. La respuesta al registro de un worker indica qué puede usar ese worker.

## Preguntar al Server {#ask-the-server}

Cualquier token de worker, viewer, operador o administrador puede leer
`GET /api/cluster/info`:

```bash
curl -sS "$DURABLE_WORKFLOW_SERVER_URL/api/cluster/info" \
  -H "Authorization: Bearer $DURABLE_WORKFLOW_AUTH_TOKEN" \
  -H "X-Namespace: default" \
  | jq '{
    control_plane: .control_plane.version,
    worker_protocol: .worker_protocol.version,
    signal_with_start: .capabilities.signal_with_start,
    timeout_cleanup: .worker_protocol.server_capabilities.timeout_cleanup,
    payload_storage: .namespace.external_payload_storage.status,
    max_payload_bytes: .limits.max_payload_bytes
  }'
```

Un Server 3.73.0 responde:

```json
{
  "control_plane": "2",
  "worker_protocol": "1.20",
  "signal_with_start": true,
  "timeout_cleanup": {
    "supported": true,
    "version": 1
  },
  "payload_storage": "available",
  "max_payload_bytes": 2097152
}
```

`dw server:info --output=json` muestra el mismo documento.

| Pregunta | Dónde mirar |
| --- | --- |
| ¿Puedo llamar a la API? | `control_plane.version` |
| ¿Qué protocolo de workers habla? | `worker_protocol.version` |
| ¿Tiene una función de cliente o de operador? | `capabilities` |
| ¿Tiene una función de workflow o de worker? | `worker_protocol.server_capabilities` |
| ¿Existe mi namespace y puede almacenar payloads grandes? | `namespace` |
| ¿Qué tamaño puede tener una petición? | `limits` |

## Decidir a partir de la respuesta {#decide-from-the-answer}

- **Trata una entrada ausente o `false` como no admitida.** Un Server anterior
  omite las funciones que no conoce.
- **Espera más de una forma.** Una entrada puede ser `true`, un objeto con
  `"supported": true`, una lista o un número de versión.
- **No decidas a partir del número de versión.** `version` indica qué build se
  está ejecutando. `supported_sdk_versions` enumera las versiones de SDK que
  espera el Server, pero son las versiones de protocolo las que deciden si un
  cliente puede conectarse.
- **Vuelve a preguntar después de una actualización.** Mientras se sustituyen
  los nodos, dos respuestas pueden venir de versiones distintas. `server_id` y
  `version` indican qué nodo respondió.

Esta comprobación se detiene antes de usar una función que el Server no tiene:

<Tabs groupId="sdk">
<TabItem value="go" label="Go">

```go
info, err := c.ClusterInfo(context.Background())
if err != nil {
	log.Fatal(err)
}
if !info.HasCapability("signal_with_start") {
	log.Fatal("this Server has no signal-with-start")
}
```

`ClusterInfo` necesita el SDK de Go 1.21.0 o posterior.

</TabItem>
<TabItem value="php" label="PHP">

```php
$info = $client->clusterInfo();
if (! ($info->capabilities['signal_with_start'] ?? false)) {
    throw new RuntimeException('This Server has no signal-with-start.');
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
info = await client.get_cluster_info()
if info["capabilities"].get("signal_with_start") is not True:
    raise SystemExit("This Server has no signal-with-start.")
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
let info = client.cluster_info().await?;
if info["capabilities"]["signal_with_start"] != true {
    return Err("this Server has no signal-with-start".into());
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```typescript
const response = await fetch(`${process.env.DURABLE_WORKFLOW_SERVER_URL}/api/cluster/info`, {
  headers: {
    Authorization: `Bearer ${process.env.DURABLE_WORKFLOW_AUTH_TOKEN}`,
    'X-Namespace': 'default',
  },
});
if (!response.ok) throw new Error(`Discovery failed with ${response.status}`);
const info = (await response.json()) as { capabilities: Record<string, unknown> };
if (info.capabilities.signal_with_start !== true) {
  throw new Error('This Server has no signal-with-start.');
}
```

El cliente de TypeScript no tiene un método de descubrimiento, así que este
ejemplo llama a la API.

</TabItem>
</Tabs>

## Leer la respuesta de registro {#read-the-registration-reply}

Si usas un worker de un SDK, el SDK hace esto por ti. Lee esta sección si
escribes tu propio worker.

Un worker se registra con `POST /api/worker/register`. La respuesta tiene su
propio `server_capabilities`, que enumera lo que puede usar este registro. A
partir de ese momento, básate en esa lista, porque puede ser más corta que la
de `/api/cluster/info`. Por ejemplo, Server 3.73.0 incluye
`workflow_task_turns` en `/api/cluster/info`, pero lo omite en la respuesta a
un worker que se registra con el protocolo `1.20`.

Consulta
[Descubrimiento de capacidades](./worker-protocol.md#capability-discovery) para
ver cómo un worker pide más y cómo las respuestas posteriores reducen la lista
a un digest.

## Si el Server rechaza la petición {#if-the-server-refuses}

Una discrepancia de versión es un `400` que indica la versión que debes usar:

| `reason` | Significado |
| --- | --- |
| `missing_control_plane_version` | Envía `X-Durable-Workflow-Control-Plane-Version` con la versión de `supported_version`. |
| `unsupported_control_plane_version` | El Server no habla la versión que enviaste. |
| `unsupported_protocol_version` | El worker pidió una versión de protocolo que el Server no acepta. |

El campo `remediation` indica qué cambiar. No reintentes la misma petición.

## Cuándo usar las tablas de versiones {#when-to-use-the-version-tables}

El Server no puede decirte qué puede hacer tu SDK. Usa el
[Índice de capacidades](../capabilities.md) para elegir una versión del SDK y
[Compatibilidad de versiones](../compatibility.md) para planificar una
actualización. Una vez que un Server está en ejecución, su propia respuesta es
la que debes seguir.

## Véase también {#see-also}

- [Referencia de la API del servidor](./server-api-reference.md#discovery-and-health)
- [Ciclo de operación para agentes](../agent-operating-loop.md)
- [Lista de comprobación para varios nodos](../multi-node-checklist.md)
