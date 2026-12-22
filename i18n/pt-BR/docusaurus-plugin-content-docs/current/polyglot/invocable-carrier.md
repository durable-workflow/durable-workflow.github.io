---
sidebar_position: 4
title: Transportador HTTP invocável
description: O transportador invocable_http exclusivo de atividades era um mapeamento de handlers do PHP Server 2.x que o Server nativo recusa. Use transportadores invocáveis de chamadas de serviço ou um worker de atividades comum.
tags:
  - external-execution
  - invocable-carrier
  - worker-protocol
keywords:
  - transportador invocável
  - invocable_http
  - configuração de executor externo
  - DW_INVOCABLE_CARRIERS_PATH
  - handler HTTP de atividade
  - envelope de entrada de tarefa externa
  - envelope de resultado de tarefa externa
---

# Transportador HTTP invocável {#invocable-http-carrier}

## Transportadores invocáveis de chamadas de serviço {#service-call-invocable-carriers}

A partir da versão 3.68.0, o próprio Server nativo envia requisições a
transportadores invocáveis, para **chamadas de serviço**: operações de
serviço entre namespaces cujo vínculo no catálogo é
`handler_binding_kind: invocable_http`. O operador lista os únicos endpoints
que o Server pode alcançar em um arquivo
`durable-workflow.invocable-carriers.config`, indicado por
`DW_INVOCABLE_CARRIERS_PATH`. Cada transportador lista os namespaces de
destino que podem usá-lo:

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

O namespace de destino publica uma operação cujo `handler_binding` nomeia o
transportador, por exemplo
`{"carrier": "billing-http", "handler": "billing.reconcile-ledger"}`.
O código do workflow ou um cliente chama então essa operação. Depois que a
chamada é admitida, o Server envia ao transportador um `POST` com um envelope
`external-task-input` `activity_task`, e o envelope `external-task-result` do
transportador conclui a chamada ou a faz falhar. A entrada do workflow nunca
fornece um endpoint.

Em versões anteriores à 3.68.0, ou quando o vínculo não nomeia nenhum
transportador configurado, uma chamada feita pelo código do workflow falha com
`invocable_carrier_unavailable`, e uma chamada de cliente permanece
`accepted`. Leia
[Invocable carriers](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#invocable-carriers)
na referência do Server para as regras de destino, TLS, segredos, entrega e
limites, e [Chamadas de serviço entre namespaces](./service-operations.md)
para publicar uma operação e chamá-la a partir de código de workflow em Go,
PHP, Python ou Rust.

## Um worker de atividades que chama seu serviço HTTP {#activity-worker-that-calls-your-http-service}

Para manter o trabalho como uma etapa de atividade no workflow, execute um
worker de atividades comum com o SDK de Go, PHP, Python, Rust ou TypeScript. Registre uma
atividade cujo código chame seu serviço HTTP e execute o worker na fila de
tarefas em que o workflow agenda a atividade. O worker faz poll no Server como
qualquer outro worker, a política de novas tentativas e os timeouts da própria
atividade se aplicam, e as credenciais do serviço ficam com o worker. Veja
[Opções de atividade entre SDKs](./activity-options.md).

## Interfaces relacionadas {#related-surfaces}

- [Chamadas de serviço entre namespaces](./service-operations.md): como
  publicar e chamar as operações de serviço que os transportadores nativos de
  chamadas de serviço executam.
- [Invocable carriers](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#invocable-carriers)
  na referência do Server: o arquivo nativo `DW_INVOCABLE_CARRIERS_PATH` e
  suas regras.
- [Interface de execução externa](./external-execution.md): o limite de produto
  independente de transportador implementado por este transportador.
- [Handler PHP de atividade invocável](./invocable-php-handler.md): auxiliar PHP
  usado por um endpoint HTTPS para interpretar envelopes de entrada,
  despachar callables de atividade e emitir os envelopes de resultado
  estruturados que um transportador espera.
- [Armazenamento externo de payloads](../features/external-payload-storage.md):
  como payloads grandes de requisição ou resultado são transferidos para um
  driver configurado e representados por um envelope de referência verificável
  nos mesmos schemas de entrada e resultado usados pelo transportador invocável.
