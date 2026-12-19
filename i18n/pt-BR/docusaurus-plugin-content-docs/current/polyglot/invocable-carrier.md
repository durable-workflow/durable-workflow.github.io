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

:::caution Não suportado no Server nativo

O transportador `invocable_http` exclusivo de atividades descrito nesta
página, com seus mapeamentos de handlers de atividade, é um recurso do PHP
Server 2.x. O PHP Server 2.x está
[aposentado](./server.md#retired-php-server-security). O Server nativo 3.x
não suporta mapeamentos de handlers de atividade:

- Ele se recusa a iniciar quando `DW_EXTERNAL_EXECUTOR_CONFIG_PATH` ou
  `DW_EXTERNAL_EXECUTOR_CONFIG_OVERLAY` está definida. Veja
  [Server nativo 3.x](./server-config-reference.md#native-server-3x).
- Sua descoberta de cluster não publica
  `worker_protocol.invocable_carrier_contract` nem
  `worker_protocol.external_executor_config_contract`, e informa ambos em
  `capabilities` como `false`.

Para executar trabalho por trás de um endpoint HTTPS no Server nativo, use
uma das [opções nativas](#on-the-native-server) abaixo.

:::

## No Server nativo {#on-the-native-server}

### Transportadores invocáveis de chamadas de serviço {#service-call-invocable-carriers}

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

### Um worker de atividades que chama seu serviço HTTP {#activity-worker-that-calls-your-http-service}

Para manter o trabalho como uma etapa de atividade no workflow, execute um
worker de atividades comum com o SDK de Go, PHP, Python, Rust ou TypeScript. Registre uma
atividade cujo código chame seu serviço HTTP e execute o worker na fila de
tarefas em que o workflow agenda a atividade. O worker faz poll no Server como
qualquer outro worker, a política de novas tentativas e os timeouts da própria
atividade se aplicam, e as credenciais do serviço ficam com o worker. Veja
[Opções de atividade entre SDKs](./activity-options.md).

### Migrar um mapeamento do PHP Server 2.x {#moving-a-php-server-2x-mapping}

Remova `DW_EXTERNAL_EXECUTOR_CONFIG_PATH` e
`DW_EXTERNAL_EXECUTOR_CONFIG_OVERLAY` antes de iniciar o Server nativo. Para
manter o endpoint HTTPS, migre-o para um transportador de chamadas de serviço:

- Copie o transportador para o arquivo de transportadores. Transportadores e
  `auth_refs` usam os mesmos nomes de campos que em
  `durable-workflow.external-executor.config`. Acrescente `namespaces` e
  defina `auth_ref` no próprio transportador, porque o arquivo de
  transportadores não tem `defaults`, `mappings` nem sobreposições.
- Use uma referência de autenticação `env`, `token_file` ou `hmac_sha256`. O
  Server nativo recusa `profile`, `mtls` e `signed_headers`.
- Publique uma operação de serviço para cada antigo mapeamento. Coloque o
  `handler` do mapeamento no `handler_binding` da operação e chame a operação
  a partir do workflow em vez de agendar uma atividade.

O endpoint continua recebendo um envelope `external-task-input` e retornando
um envelope `external-task-result`.

## Transportador do PHP Server 2.x {#php-server-2x-carrier}

O restante desta página descreve o transportador exclusivo de atividades como
o PHP Server 2.x o publicava.

O transportador HTTP invocável foi o primeiro transportador concreto definido na
[interface de execução externa](./external-execution.md). O PHP Server 2.x o
publicava por `GET /api/cluster/info` em
`worker_protocol.invocable_carrier_contract`, com
`schema: durable-workflow.v2.invocable-carrier.contract`, `version: 1` e
`carrier_type: invocable_http`.

Quando um mapeamento de handler configurado resolve para um transportador
`invocable_http`, o endpoint configurado é invocado com o
[envelope de entrada de tarefa externa](./external-execution.md#published-contract-seams)
independente de transportador e reconcilia a resposta com o
[envelope de resultado de tarefa externa](./external-execution.md#published-contract-seams).
Tarefas de workflow, ordenação de sinais/atualizações, replay e mutação do
histórico permanecem no servidor. O transportador apenas move os envelopes
declarados de entrada e resultado por um limite HTTPS.

O PHP Server 2.x nunca enviava a requisição HTTP por conta própria. Ele
validava o mapeamento e o devolvia na resposta do poll de atividades. Um
processo que você executava precisava fazer poll da fila, chamar o endpoint e
informar o resultado e, se ninguém fizesse poll da fila, a tarefa de atividade
ficava aguardando. A entrega a transportadores do Server nativo envia apenas
chamadas de serviço, não tarefas de atividade.

### O que é {#what-it-is}

O transportador HTTP invocável existe para trabalho com garantias de atividade
que uma equipe de operação prefere hospedar como handler HTTPS em vez de worker de long poll:

- atividades de manutenção de operadores e automação de plataforma hospedadas em um serviço HTTP interno
- transferências limitadas entre integrações que já terminam em um endpoint HTTPS
- handlers de atividade serverless ou em containers que expõem uma rota POST por tipo de atividade

A execução da atividade é delegada ao endpoint configurado. O estado durável
do workflow, o histórico e o contrato de conclusão da atividade continuam sob
responsabilidade do servidor.

### Escopo exclusivo de atividades {#activity-only-scope}

O manifesto publicado fixa o escopo do transportador em
`task_kinds: [activity_task]` e nomeia exclusões explícitas para que o limite
não se desloque pela configuração:

- `workflow_task_execution`: tarefas de workflow permanecem em runtimes reais de workflow
- `workflow_replay`: o transportador nunca reproduz histórico de workflow
- `history_mutation`: handlers não podem editar o histórico de eventos diretamente
- `generic_webhook_ingress`: a entrada genérica passa por um adaptador de ponte, não por este transportador

Um mapeamento de handler com `kind` diferente de atividade, ou de transportador
com uma capacidade diferente de `activity_task`, falha na validação da
configuração com `invalid_invocable_carrier_scope` antes de aparecer na resposta
de poll de atividades.

### Destino HTTPS e método {#https-target-and-method}

Os `target_fields` do transportador são validados pelo servidor antes de um
mapeamento ser exposto:

| Campo | Obrigatório | Permitido | Observações |
| --- | --- | --- | --- |
| `url` | sim | URL HTTPS absoluta ou HTTP para desenvolvimento em loopback (`localhost`, `127.0.0.0/8`, `::1`) | Credenciais na URL (`scheme://user:pass@host`) são proibidas. |
| `method` | não | `POST` | Padrão `POST`. Nenhum outro método HTTP é aceito. |
| `timeout_seconds` | não | inteiro de 1 a 900 | Prazo de transporte de uma tentativa do handler. O prazo da tarefa é aplicado separadamente pelo servidor/runtime. |
| `retry_policy` | não | objeto (veja abaixo) | Orçamento de novas tentativas de transporte controlado pelo transportador. |

Destinos inválidos são rejeitados com `invalid_carrier_target` e nunca
aparecem na saída de descoberta.

### Modelo de autenticação {#auth-model}

Mapeamentos `invocable_http` fora de loopback devem resolver um `auth_ref` da
configuração do executor externo. HTTP invocável sem autenticação só é
permitido em destinos HTTP de loopback para iteração local de desenvolvimento.

- `auth_refs` são declarados uma vez no topo da configuração e referenciados
  pelos padrões ou por mapeamento. Tipos suportados incluem `profile`, `env`,
  `token_file`, `mtls` e `signed_headers`.
- Um mapeamento para um destino fora de loopback sem `auth_ref` efetivo falha
  na validação com `missing_invocable_auth_ref`.
- Tokens, segredos, assinaturas e cabeçalhos de autorização nunca são exibidos
  em diagnósticos do cluster, na saída de `dw server:info` ou na resposta de
  poll de atividades. Os diagnósticos informam qual `auth_ref` foi resolvido e
  o resumo com dados sensíveis ocultos, nunca o valor da credencial.

A intenção é que um operador possa ler os diagnósticos do runtime com dados
sensíveis ocultos e confirmar qual segredo de autenticação será usado sem que
o servidor jamais exponha o próprio segredo.

### Novas tentativas de transporte versus da atividade durável {#transport-retry-versus-durable-activity-retry}

A `retry_policy` opcional de um transportador invocável é **exclusiva de
transporte**. Ela governa a entrega HTTP antes de o handler informar um resultado:

| Campo de `retry_policy` | Permitido | Padrão | Significado |
| --- | --- | --- | --- |
| `max_attempts` | inteiro de 1 a 5 | `1` | Máximo de tentativas de entrega HTTP por lease de tarefa. |
| `backoff_seconds` | array de inteiros, cada um de 0 a 300, com até 5 entradas | `[]` | Espera por tentativa antes da próxima tentativa HTTP. |
| `retryable_status_codes` | subconjunto de `[408, 425, 429, "5xx"]` | `[408, 429, "5xx"]` | Códigos de resposta que permitem nova tentativa de transporte. |

Novas tentativas de transporte nunca se tornam eventos de histórico. O
servidor só fica sabendo da tentativa final do transportador: o envelope
estruturado de sucesso/falha retornado pelo handler, um timeout de transporte
mapeado para `failure.kind=timeout, classification=deadline_exceeded` ou um dos
caminhos de saída malformada.

Assim que o handler informa um resultado, a **política de novas tentativas da
atividade durável continua sob autoridade do servidor/runtime**. Novas
tentativas, agendamento e backoff da tarefa continuam seguindo a política de
atividade declarada pelo workflow. A `retry_policy` do transportador não a
amplia, substitui nem sobrepõe.

### Envelope de requisição e resposta {#request-and-response-envelope}

O processo transportador envia o envelope de entrada independente de transportador e espera
receber o envelope de resultado independente de transportador:

| Direção | Tipo de conteúdo | Schema |
| --- | --- | --- |
| Requisição | `application/vnd.durable-workflow.external-task-input+json` | `external_task_input_contract` |
| Resposta | `application/vnd.durable-workflow.external-task-result+json` | `external_task_result_contract` |

O handler deve preservar `task.id`, `task.attempt` e `task.idempotency_key` do
envelope de entrada e responder com o envelope declarado de sucesso ou falha
(ou rejeitar por segurança emitindo um mapeamento de saída malformada).

O transportador mapeia fatos de transporte para fatos de resultado deterministicamente:

- timeout de transporte → `failure.kind=timeout`, `classification=deadline_exceeded`
- resposta não 2xx sem envelope de resultado válido → `malformed_output`
- JSON inválido ou schema divergente na resposta → `malformed_output`
- envelope de resultado com referência de payload sem suporte → `unsupported_payload`

Handlers devem ser idempotentes. O mesmo `task.id` e `task.idempotency_key`
podem chegar mais de uma vez se o transportador repetir a entrega ou o runtime
reentregar um lease não concluído.

### Exemplo de configuração {#configuration-example}

O PHP Server 2.x lia mapeamentos de handlers em
`DW_EXTERNAL_EXECUTOR_CONFIG_PATH`, selecionando opcionalmente uma sobreposição
com `DW_EXTERNAL_EXECUTOR_CONFIG_OVERLAY`. O Server nativo se recusa a iniciar
quando qualquer uma delas está definida. Veja a
[Referência de configuração do Server](./server-config-reference.md) para a
lista completa de variáveis de ambiente.

Abaixo está um documento mínimo `durable-workflow.external-executor.config`
que registra um transportador `invocable_http` e um mapeamento de atividade:

```json
{
  "schema": "durable-workflow.external-executor.config",
  "version": 1,
  "defaults": {
    "profile": "prod",
    "namespace": "operations",
    "task_queue": "operator-tasks",
    "auth_ref": "handler-token"
  },
  "auth_refs": {
    "handler-token": {
      "type": "env",
      "env": "DURABLE_WORKFLOW_HANDLER_TOKEN"
    }
  },
  "carriers": {
    "ops-invocable": {
      "type": "invocable_http",
      "url": "https://handlers.example.com/durable/activity",
      "method": "POST",
      "timeout_seconds": 60,
      "capabilities": ["activity_task"],
      "retry_policy": {
        "max_attempts": 3,
        "backoff_seconds": [2, 5],
        "retryable_status_codes": [408, 429, "5xx"]
      }
    }
  },
  "mappings": [
    {
      "name": "billing.reconcile-ledger",
      "kind": "activity",
      "task_queue": "operator-tasks",
      "activity_type": "billing.reconcile-ledger",
      "carrier": "ops-invocable",
      "handler": "billing.reconcile-ledger",
      "timeout_seconds": 60
    }
  ]
}
```

Uma variante local usa `"url": "http://127.0.0.1:8080/durable/activity"` e
pode omitir `auth_ref`, pois HTTP em loopback é o único caminho sem autenticação permitido.

### Inspeção e diagnósticos {#inspection-and-diagnostics}

Dois comandos da CLI apresentam o contrato publicado do transportador
invocável de um PHP Server 2.x em execução. O Server nativo não publica o
contrato, então eles não têm bloco de transportador para mostrar:

- `dw server:info` exibe o nome do schema, versão do contrato, tipo de
  transportador, tipos de tarefa, tipos de conteúdo permitidos de
  requisição/resposta e diagnósticos dos mapeamentos do executor externo com
  dados sensíveis ocultos. Use-o para confirmar que o servidor carregou os mapeamentos esperados.
- `dw doctor` executa o diagnóstico de cluster-info, imprime o bloco
  `invocable_carrier_contract` e mostra erros `invalid_carrier_target`,
  `missing_invocable_auth_ref`, `invalid_invocable_carrier_scope`,
  `unknown_carrier`, `unknown_auth_ref` ou `unknown_handler` que impediram o
  anúncio de um mapeamento.

A própria resposta de poll de atividades informa o mapeamento resolvido, o
destino do transportador (com autenticação oculta) e a `retry_policy` efetiva.
Workers e ferramentas de operação leem esses campos como fonte de verdade em
vez de manter em cache sua própria cópia do arquivo de configuração.

### Coexistência e rollout {#coexistence-and-rollout}

O limite do rollout do transportador invocável é publicado no mesmo manifesto:

- Um transportador baseado em poll e um `invocable_http` só podem compartilhar
  uma fila quando os mapeamentos forem específicos por tipo de atividade. Dois
  mapeamentos não podem reivindicar o mesmo par `(task_queue, activity_type)`.
- Operadores devem remover ou desabilitar por sobreposição os mapeamentos
  invocáveis antes de excluir as credenciais referenciadas. Remover as
  credenciais antes de drenar o mapeamento leva toda nova tentativa a
  `failure.kind=auth`, não a um sucesso silencioso.
- A `retry_policy` do transportador é puramente de transporte. A política de
  novas tentativas da atividade durável continua sendo a única autoridade sobre
  quantas tentativas de tarefa o workflow observa.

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
- [Referência de configuração do Server](./server-config-reference.md): as
  variáveis `DW_EXTERNAL_EXECUTOR_CONFIG_PATH` e
  `DW_EXTERNAL_EXECUTOR_CONFIG_OVERLAY` do PHP 2.x, que o Server nativo recusa.
- [Armazenamento externo de payloads](../features/external-payload-storage.md):
  como payloads grandes de requisição ou resultado são transferidos para um
  driver configurado e representados por um envelope de referência verificável
  nos mesmos schemas de entrada e resultado usados pelo transportador invocável.
- [Protocolo de workers](./worker-protocol.md): o contrato mais amplo do plano
  de workers sob o qual o PHP Server 2.x publicava este transportador junto aos
  formatos de handlers baseados em poll.
