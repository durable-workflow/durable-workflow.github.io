---
sidebar_position: 13
title: Descubra o que um Server suporta
description: Pergunte a um Durable Workflow Server em execução o que ele suporta e leia a resposta do registro, em vez de comparar números de versão.
tags:
  - server
  - agents
  - compatibility
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Descubra o que um Server suporta {#discover-what-a-server-supports}

Se a sua ferramenta, script ou agente precisa saber se um Server suporta algo,
pergunte ao Server. Não deduza isso das tabelas de versões desta documentação.
Elas dizem qual versão instalar. Não têm como dizer qual versão está em execução
nem como o namespace dela está configurado.

Há duas respostas para ler:

1. `GET /api/cluster/info` diz o que o Server oferece.
2. A resposta ao registro de um worker diz o que esse worker pode usar.

## Pergunte ao Server {#ask-the-server}

Qualquer token de worker, de viewer, de operador ou de admin pode ler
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

Um Server 3.73.0 responde:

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

`dw server:info --output=json` imprime o mesmo documento.

| Pergunta | Onde olhar |
| --- | --- |
| Posso chamar a API? | `control_plane.version` |
| Qual protocolo de workers ele fala? | `worker_protocol.version` |
| Ele tem um recurso de cliente ou de operador? | `capabilities` |
| Ele tem um recurso de workflow ou de worker? | `worker_protocol.server_capabilities` |
| Meu namespace existe e pode armazenar payloads grandes? | `namespace` |
| Qual é o tamanho máximo de uma requisição? | `limits` |

## Decida a partir da resposta {#decide-from-the-answer}

- **Trate uma entrada ausente ou `false` como não suportada.** Um Server mais
  antigo omite os recursos que não conhece.
- **Espere mais de um formato.** Uma entrada pode ser `true`, um objeto com
  `"supported": true`, uma lista ou um número de versão.
- **Não decida pelo número da versão do Server.** `version` diz qual build está em
  execução. `supported_sdk_versions` lista as versões dos SDKs que o Server espera,
  mas são as versões de protocolo que decidem se um cliente pode se conectar.
- **Pergunte de novo depois de uma atualização.** Enquanto os nós estão sendo
  substituídos, duas respostas podem vir de versões diferentes. `server_id` e
  `version` dizem qual nó respondeu.

Esta verificação para antes de usar um recurso que o Server não tem:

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

`ClusterInfo` exige o SDK Go 1.21.0 ou posterior.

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

O cliente TypeScript não tem um método de descoberta, então este exemplo chama a
API.

</TabItem>
</Tabs>

## Leia a resposta do registro {#read-the-registration-reply}

Se você usa um worker de SDK, o SDK faz isso por você. Leia esta seção se você
escreve seu próprio worker.

Um worker se registra com `POST /api/worker/register`. A resposta traz seu próprio
`server_capabilities`, que lista o que esse registro pode usar. Baseie-se nessa
lista daí em diante, porque ela pode ser mais curta que a de
`/api/cluster/info`. Por exemplo, o Server 3.73.0 lista `workflow_task_turns` em
`/api/cluster/info`, mas o omite na resposta a um worker que se registra com o
protocolo `1.20`.

Consulte [Descoberta de capacidades](./worker-protocol.md#capability-discovery)
para ver como um worker pede mais e como as respostas seguintes reduzem a lista a
um digest.

## Se o Server recusar {#if-the-server-refuses}

Uma incompatibilidade de versão é um `400` que informa a versão a usar:

| `reason` | Significado |
| --- | --- |
| `missing_control_plane_version` | Envie `X-Durable-Workflow-Control-Plane-Version` com a versão indicada em `supported_version`. |
| `unsupported_control_plane_version` | O Server não fala a versão que você enviou. |
| `unsupported_protocol_version` | O worker pediu uma versão de protocolo que o Server não aceita. |

O campo `remediation` diz o que mudar. Não repita a mesma requisição.

## Quando usar as tabelas de versões {#when-to-use-the-version-tables}

O Server não tem como dizer o que o seu SDK consegue fazer. Use o
[Índice de capacidades](../capabilities.md) para escolher uma versão do SDK e a
[Compatibilidade de versões](../compatibility.md) para planejar uma atualização.
Quando um Server já está em execução, a resposta dele é a que vale.

## Veja também {#see-also}

- [Referência da API do Server](./server-api-reference.md#discovery-and-health)
- [Ciclo de operação de agentes](../agent-operating-loop.md)
- [Checklist para vários nós](../multi-node-checklist.md)
