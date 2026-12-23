---
sidebar_position: 3
title: Referência da API do Server
description: Referência HTTP dos endpoints do servidor Durable Workflow para planos de controle e workers, namespaces, armazenamento, agendamentos e sistema.
tags:
  - server
  - API
  - reference
  - control-plane
keywords:
  - API do servidor Durable Workflow
  - cabeçalho de versão do plano de controle
  - endpoints do protocolo de workers
  - API de armazenamento externo de payloads
---

# Referência da API do Server {#server-api-reference}

O servidor independente expõe uma API HTTP+JSON versionada. Use esta página ao
criar SDKs, scripts, adaptadores de ponte ou runbooks que chamem o servidor
diretamente. Use o [guia do servidor](/docs/polyglot/server) para implantação
e configuração e a [referência de comandos da CLI](/docs/polyglot/cli-reference)
ao executar `dw` no shell.

## Cabeçalhos e versionamento {#headers-and-versioning}

Todas as requisições autenticadas usam tokens bearer, a menos que o servidor
esteja configurado com outro driver:

```http
Authorization: Bearer <token>
X-Namespace: default
Content-Type: application/json
Accept: application/json
```

Rotas do plano de controle exigem:

```http
X-Durable-Workflow-Control-Plane-Version: 2
```

Rotas do plano de workers exigem:

```http
X-Durable-Workflow-Protocol-Version: 1.0
```

O servidor publica versões suportadas e contratos legíveis por máquina em
`GET /api/cluster/info`. Clientes devem descobrir as versões ali antes de
iniciar automações de longa duração. Versões de controle ausentes ou sem
suporte são rejeitadas com motivo nomeado, como `missing_control_plane_version`
ou `unsupported_control_plane_version`.

Para validação, geração de código e verificações de divergência, use o
catálogo normativo [Especificações de protocolo da plataforma](/docs/platform-protocol-specs)
em vez desta referência em prosa. Ele vincula o OpenAPI do plano de controle,
OpenAPI e AsyncAPI de workers, JSON Schema de `cluster_info` e schemas
adjacentes de histórico, Waterline e reparo/ações disponíveis.

## Descoberta e saúde {#discovery-and-health}

Estas rotas são usadas por balanceadores, inicialização de SDKs e verificações
de compatibilidade.

| Método | Caminho | Autenticação | Finalidade |
| --- | --- | --- | --- |
| `GET` | `/api/health` | não | Sondagem de liveness: `status` e uma verificação do banco de dados. |
| `GET` | `/api/ready` | não | Sondagem de prontidão: `status` e as verificações do banco de dados que o determinam. |
| `GET` | `/api/cluster/info` | sim | Identidade do servidor, faixas de SDK suportadas, contratos de controle e workers, codecs de payload, limites e capacidades. |

Exemplo:

<!-- docs-example id="server.cluster-info.curl" -->
```bash
curl -sS "$DURABLE_WORKFLOW_SERVER_URL/api/cluster/info" \
  -H "Authorization: Bearer $DURABLE_WORKFLOW_AUTH_TOKEN" \
  -H "X-Namespace: default" | jq '.control_plane.version, .worker_protocol.version'
```

`/api/cluster/info` intencionalmente não exige cabeçalho de versão do plano de
controle porque é o endpoint que anuncia as versões suportadas. Consulte
[Pergunte a um Server o que ele suporta](../compatibility.md#ask-the-server) para
saber como decidir a partir da resposta.

### Saúde do sistema por namespace {#namespace-scoped-system-health}

`GET /api/system/health` é a interface autenticada de saúde da coordenação e
segurança de rollout de um namespace. Exige um token viewer, operator ou admin e
`X-Durable-Workflow-Control-Plane-Version: 2`, resolve namespace pelas regras
normais de controle e retorna o namespace exato avaliado e o snapshot atual `health`:

<!-- docs-example id="server.system-health.curl" -->
```bash
curl -sS "$DURABLE_WORKFLOW_SERVER_URL/api/system/health" \
  -H "Authorization: Bearer $DW_ADMIN_TOKEN" \
  -H "X-Namespace: orders-prod" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  | jq '{namespace, status: .health.status, healthy: .health.healthy}'
```

Interprete o payload assim:

- `namespace`: namespace cujo estado de rollout/coordenação foi avaliado.
- `health.status` e `health.healthy`: veredito geral legível por máquina desse namespace.
- `health.checks` e `health.categories`: fatos de prontidão, compatibilidade,
  projeção e coordenação por interface.
- `health.operator_metrics`: métricas atuais de filas, workers e reparo do
  namespace incluídas no mesmo snapshot.
- `health.structural_limits`: limites estruturais efetivos e diagnósticos
  relacionados aplicados a esse namespace.

## Plano de controle de workflows {#workflow-control-plane}

Rotas de workflow são rotas de operador/plano de controle. Exigem papel
operator ou admin e `X-Durable-Workflow-Control-Plane-Version: 2`.

| Método | Caminho | Finalidade |
| --- | --- | --- |
| `GET` | `/api/workflows` | Lista execuções de workflow no namespace, com estado, tipo, consulta de visibilidade, `page_size` e `next_page_token`. |
| `POST` | `/api/workflows` | Inicia uma instância de workflow. |
| `GET` | `/api/workflows/{workflowId}` | Descreve a execução atual de um ID de workflow. |
| `GET` | `/api/workflows/{workflowId}/debug` | Retorna diagnósticos limitados para investigar execução presa. |
| `GET` | `/api/workflows/{workflowId}/runs` | Lista execuções de um ID de workflow. |
| `GET` | `/api/workflows/{workflowId}/runs/{runId}` | Descreve uma execução específica. |
| `GET` | `/api/workflows/{workflowId}/runs/{runId}/debug` | Retorna diagnósticos limitados de uma execução selecionada. |
| `GET` | `/api/workflows/{workflowId}/runs/{runId}/history` | Pagina eventos do histórico da execução. |
| `GET` | `/api/workflows/{workflowId}/runs/{runId}/history/export` | Exporta o pacote de replay de arquivo da execução. |

Veja campos, comparações tipadas, aspas, precedência, erros e exemplos de paginação na [Linguagem de consultas de visibilidade](./visibility-query-language.md). Essa gramática difere dos handlers de consultas nomeadas do workflow e dos filtros de schedules.

Requisições de início usam o formato de controle independente de linguagem:

<!-- docs-example id="server.workflow-start.curl" -->
```bash
curl -sS -X POST "$DURABLE_WORKFLOW_SERVER_URL/api/workflows" \
  -H "Authorization: Bearer $DURABLE_WORKFLOW_AUTH_TOKEN" \
  -H "X-Namespace: default" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{
    "workflow_type": "orders.fulfillment",
    "workflow_id": "order-1001",
    "task_queue": "orders",
    "input": ["order-1001"],
    "memo": {"source": "api-reference"},
    "search_attributes": {"CustomerId": "cust-42"},
    "duplicate_policy": "fail"
  }'
```

`duplicate_policy` aceita somente `fail` e `use-existing`. Omitir o campo ou
enviar `null` seleciona `fail`. Ambas as políticas criam uma execução quando o
ID do workflow ainda não foi utilizado.

| Política | Já existe uma execução ativa | A execução existente está encerrada |
| --- | --- | --- |
| `fail` (padrão) | Recusar a inicialização duplicada. | Recusar a inicialização duplicada. |
| `use-existing` | Retornar a execução existente em estado pending, running ou waiting sem iniciar outra. | Recusar a inicialização duplicada. |

Nenhuma política reabre uma execução encerrada. Use um novo ID de workflow para
uma nova execução. `reject` não é um valor aceito e retorna HTTP 422.

### Comandos de workflow {#workflow-commands}

O servidor também fornece rotas cooperativas `request-cancellation`. Veja
[Cancelamento cooperativo](/docs/features/cancel-and-terminate/) para o contrato de
limpeza limitada e requisitos de workers.

Rotas de comando por instância operam na execução atual de um ID de workflow:

| Método | Caminho | Finalidade |
| --- | --- | --- |
| `POST` | `/api/workflows/{workflowId}/signal/{signalName}` | Envia um sinal. |
| `POST` | `/api/workflows/{workflowId}/query/{queryName}` | Executa uma consulta somente leitura. |
| `POST` | `/api/workflows/{workflowId}/update/{updateName}` | Envia ou executa uma atualização. |
| `POST` | `/api/workflows/{workflowId}/cancel` | Fecha a execução como cancelada imediatamente; não retoma a limpeza do workflow. |
| `POST` | `/api/workflows/{workflowId}/terminate` | Força a terminação. |
| `POST` | `/api/workflows/{workflowId}/repair` | Pede reparo de estado preso retentável. |
| `POST` | `/api/workflows/{workflowId}/archive` | Arquiva uma execução fechada. |

Rotas por execução rejeitam explicitamente destinos históricos ou incorretos:

| Método | Caminho | Finalidade |
| --- | --- | --- |
| `POST` | `/api/workflows/{workflowId}/runs/{runId}/signal/{signalName}` | Envia sinal somente se a execução selecionada for a atual. |
| `POST` | `/api/workflows/{workflowId}/runs/{runId}/query/{queryName}` | Executa consulta na execução selecionada. |
| `POST` | `/api/workflows/{workflowId}/runs/{runId}/update/{updateName}` | Envia ou executa atualização somente se a execução for a atual. |
| `POST` | `/api/workflows/{workflowId}/runs/{runId}/cancel` | Cancela somente se a execução for a atual. |
| `POST` | `/api/workflows/{workflowId}/runs/{runId}/terminate` | Termina somente se a execução for a atual. |
| `POST` | `/api/workflows/{workflowId}/runs/{runId}/repair` | Repara somente se a execução for a atual. |
| `POST` | `/api/workflows/{workflowId}/runs/{runId}/redrive` | Fazer redrive da execução com falha selecionada: inicia um sucessor que reutiliza os passos concluídos. Uma execução que já passou por redrive retorna o sucessor existente, e um `request_id` já usado em outro redrive é recusado. Uma recusa retorna `reason`. Veja [Fazer redrive de uma execução com falha](../failures-and-recovery.md#redrive). |
| `POST` | `/api/workflows/{workflowId}/runs/{runId}/archive` | Arquiva somente se a execução for atual e fechada. |

### Entrada JSON {#json-input}

Em uma requisição de início, sinal, consulta, atualização ou agendamento, `input`
é a lista dos argumentos, por exemplo `"input": [{"order_id": "order-1"}]`.
Coloque um objeto dentro de uma lista: de um objeto solto, o Server aproveita só
os valores.

Hoje o Server altera alguns valores em entradas JSON simples e em valores de memo.
Ele remove espaços e quebras de linha nas duas pontas de uma string e transforma
uma string vazia em `null` e um objeto vazio em uma lista vazia. Um payload Avro
(`{"codec": "avro", "blob": "…"}`) chega sem alterações. É isso que os SDKs
enviam.

### Corpos das requisições de sinal, consulta e atualização {#command-request-bodies}

As rotas de sinal, consulta e atualização recebem um único objeto JSON. O
Server nativo lê estes membros e ignora qualquer outro:

| Membro | Sinal | Consulta | Atualização | Valor |
| --- | --- | --- | --- | --- |
| `input` | sim | sim | sim | Os argumentos, descritos abaixo. Ausente, `null` ou vazio significa nenhum argumento. |
| `request_id` | sim | não | sim | A [chave de comando](#command-keys): uma string de até 255 caracteres. Uma chave que começa com `dw-bridge:`, com qualquer combinação de maiúsculas e minúsculas, é recusada com `422`. |
| `wait_for` | não | não | sim | `accepted` ou `completed`. |
| `wait_timeout_seconds` | não | não | sim | Um inteiro de 1 a 60: quanto tempo a chamada espera por `wait_for`. |
| `dry_run` | sim | não | não | `true` é recusado com `501` e `reason: "signal_dry_run_unavailable"`, e nada é registrado. |

`input` aceita uma destas formas:

- **Uma lista JSON de argumentos posicionais.** O Server codifica cada
  elemento como um valor Avro: um inteiro JSON é um `long`, um número com
  parte fracionária é um `double`, um array é uma lista e um objeto é um mapa
  com chaves string. JSON puro não consegue expressar bytes.
- **Um objeto JSON que não é um envelope.** Os valores de seus membros são os
  argumentos posicionais, na ordem do documento.
- **Um envelope Avro**, `{"codec": "avro", "blob": "<base64>"}`, cujo Value é a
  lista de argumentos. Use-o para bytes ou para valores que você mesmo
  codificou.
- **Um envelope Avro JSON**, `{"codec": "avro-json", "value": …}`, nas rotas
  cujo membro de entrada Avro JSON é anunciado por `GET /api/cluster/info`.
  Veja [Workers com Avro JSON e workers estritos somente JSON](./avro-json-workers.md).
- **Uma referência de payload externo do runtime**, descrita abaixo, para
  argumentos acima do limite de payload externo do namespace.

```json
{
  "input": ["Ada"],
  "request_id": "approve-order-1042"
}
```

Uma atualização também recusa o antigo membro `wait_policy` com `422`. O
documento HTTP externo é JSON, mas o Server armazena cada argumento como um
valor Avro. `arguments` e `idempotency_key` não são membros desses corpos; o
Server os ignora.

### Chaves de comando de sinais e atualizações {#command-keys}

O `request_id` no corpo de um sinal ou de uma atualização é uma chave de comando na instância do workflow. O Server nativo 3.9.2 e posteriores aplicam este contrato e o anunciam como `capabilities.command_request_keys` em `GET /api/cluster/info`. Os cabeçalhos `X-Request-Id` e `X-Correlation-Id` servem apenas para correlação. Uma requisição sem `request_id` no corpo é sempre um novo comando.

- **Mesma intenção.** Uma repetição com a mesma chave, a mesma operação, o mesmo nome, os mesmos argumentos tipados e o mesmo destino de execução retorna o recibo original e não grava nada. O recibo mantém o `command_id` e o `run_id` originais e, para uma atualização, o `update_id`, com `retained: true` e `intent_verified: true`. Uma nova admissão informa `retained: false`. O Server encontra o recibo antes de verificar a execução, então uma repetição depois que a execução foi encerrada ou continuou como nova ainda o recebe. Valores tipados são comparados exatamente: `1`, `1.0` e `"1"` são diferentes, enquanto a ordem das chaves de um mapa não importa.
- **Intenção diferente.** A mesma chave com nome, argumentos ou destino de execução diferentes é recusada com `409`, `reason: "request_id_conflict"` e `outcome: "rejected_request_id_conflict"`. `retained_command_id` identifica o comando original e `conflict` lista as partes que diferem (`name`, `arguments` ou `target_or_arguments`). Nada é gravado, e a chave mantém seu recibo original. Nunca reenvie essa requisição sem alterações: envie a entrada original para ler o recibo ou use uma nova chave para uma nova entrada.
- **Chave ambígua.** Uma chave que corresponde a uma identidade legada retida que o Server não consegue selecionar com segurança é recusada com `409`, `reason: "request_id_ambiguous"` e `retryable: false`. Exemplos são uma chave legada bruta que se parece com o token com hash de outra chave e chaves que diferem apenas por maiúsculas e minúsculas em um banco de dados que não diferencia maiúsculas de minúsculas. Nada é gravado e nenhum recibo é selecionado. Inspecione o comando original no histórico do workflow antes de enviar a entrada com uma nova chave.
- **Recibo legado.** Um comando admitido antes de o Server registrar a intenção é lido como `retained: true` com `intent_verified: false` quando a chave, o nome e qualquer destino de execução explícito correspondem. Essa é a admissão original, não uma prova de que os argumentos desta repetição correspondem a ela.
- **Formato da chave.** As chaves têm de 1 a 255 caracteres Unicode, são opacas e diferenciam maiúsculas de minúsculas, sem normalização. Chaves vazias ou mais longas são recusadas sem admissão.
- **Tempo de vida.** Um sinal recusado, como `run_not_active`, não reserva sua chave. Uma chave dura enquanto seu comando estiver retido. Quando a retenção remove os detalhes de uma execução, uma requisição posterior com essa chave é um novo comando.

Antes da 3.9.0, uma chave de sinal repetida registrava um segundo sinal, e uma atualização repetida com argumentos alterados retornava o recibo original.

Os clientes oficiais escolhem ou geram uma chave antes do envio, para que a chave sobreviva a uma resposta perdida:

| Cliente | Fornecer uma chave | Recusas |
| --- | --- | --- |
| Go SDK 1.0.0+ | `client.SignalWithRequestID()` e `client.PrepareSignal()` recebem uma chave; `client.Signal()` não envia nenhuma. `UpdateOptions.RequestID` em `client.StartUpdate()` e `client.PrepareUpdate()`. Caso contrário, `StartUpdate()` gera uma chave `sdk-go-update-…` por chamada. | `*client.Error` com `Code` `request_id_conflict` ou `request_id_ambiguous`. `*client.UpdateRequestError` mantém o `RequestID` da atualização. |
| PHP SDK 3.17.0+ | O argumento `requestId` de `Client::signalWorkflow()`, `updateWorkflow()` e `updateWorkflowReceipt()`, ou de `signal()` e `update()` do handle. Caso contrário, uma chave `sdk-php-signal-…` ou `sdk-php-update-…` por chamada. | `SignalFailed` ou `UpdateFailed`: `isRequestIdConflict()` com `conflict()` e `retainedCommandId()`; `isRequestIdAmbiguous()` a partir do PHP SDK 3.21.0 |
| Python SDK 2.19.1+ | `request_id=` em `Client.signal_workflow()`, `update_workflow()`, `handle.signal()` e `handle.update()`. Caso contrário, uma chave `sdk-python-signal-…` ou `sdk-python-update-…` por chamada. | `SignalFailed` ou `UpdateFailed` com `reason` `request_id_conflict` ou `request_id_ambiguous`, além de `request_id` e `details` |
| Rust SDK 4.20.0+ | `Client::signal_workflow_with_request_id()`, `update_workflow()`, `update_workflow_receipt()` e os métodos correspondentes de `WorkflowHandle`. `Client::generate_signal_request_id()` e `generate_update_request_id()` retornam uma chave antecipadamente. | `Error::request_id_conflict()` e `Error::request_id_ambiguous()` |
| SDK TypeScript 0.1.1+ | `requestId` nas opções de `handle.update()`, `client.signalWithStart()` e, a partir da 0.2.0, `handle.signalWithOptions()`. Caso contrário, uma chave `sdk-typescript-…` por chamada. Antes da 0.2.0, `handle.signal()` não envia nenhuma. | `ServerError` com `reason` `request_id_conflict` ou `request_id_ambiguous` |
| CLI 2.11.0+ | `--request-id` em `workflow:signal` e `workflow:update`. Caso contrário, uma chave `cli-signal-…` ou `cli-update-…` por invocação. | Código de saída `9` para `request_id_conflict` e `10` para `request_id_ambiguous` |

Go, PHP, Rust, TypeScript e a CLI enviam cada sinal ou atualização uma única vez e nunca os reenviam por conta própria. A política de repetição de transporte do Python reenvia a mesma chave. Uma chave gerada existe apenas para aquela chamada, então salve sua própria chave quando uma repetição precisar sobreviver a uma reinicialização do processo. Repita com a mesma chave e a mesma entrada:

```php
use DurableWorkflow\Exception\SignalFailed;

try {
    $receipt = $client->signalWorkflow('order-123', 'approve', ['Grace'], requestId: 'approve-order-123');
} catch (SignalFailed $failed) {
    if (!$failed->isRequestIdConflict() && !$failed->isRequestIdAmbiguous()) {
        throw $failed; // Retry a transport failure with $failed->requestId().
    }
    // Nothing was recorded. Don't resend unchanged.
}
```

```python
from durable_workflow.errors import SignalFailed

try:
    receipt = await client.signal_workflow(
        "order-123", "approve", args=["Grace"], request_id="approve-order-123",
    )
except SignalFailed as failed:
    if failed.reason not in ("request_id_conflict", "request_id_ambiguous"):
        raise  # Retry a transport failure with failed.request_id.
    # Nothing was recorded. Don't resend unchanged.
```

```rust
let request_id = durable_workflow::Client::generate_update_request_id();
// Save request_id with your operation record before sending.
match client
    .update_workflow_receipt("order-123", "mark-ready", [true], Some(request_id.as_str()))
    .await
{
    Ok(receipt) if receipt["intent_verified"] == false => {
        // A legacy receipt: the original update, not a verified match.
    }
    Ok(receipt) => println!("update {}", receipt["update_id"]),
    Err(error) if error.is_request_id_conflict() || error.is_request_id_ambiguous() => {
        // Nothing was recorded. Don't resend unchanged.
    }
    Err(error) => return Err(error), // Retry a transport failure with request_id.
}
```

```bash
dw workflow:signal order-123 approve --input='["Grace"]' --request-id=approve-order-123
```

A CLI exibe `Retained: yes` para um recibo retido. A partir da CLI 2.11.0, um recibo legado exibe `Intent Verified: no (legacy receipt; the Server did not compare this command's intent with it)`. Uma chave de comando admite um sinal ou uma atualização uma única vez. Ela não torna os efeitos das atividades do workflow exatamente únicos, então mantenha a idempotência da aplicação para efeitos externos.

### Redrive nativo de temporizadores disparados e relógios de replay {#native-redrive-timers}

:::note Disponível a partir do Server nativo 3.11.0

O Server nativo [3.11.0](https://github.com/durable-workflow/server/releases/tag/3.11.0) aceita os temporizadores simples concluídos e escreve os relógios de replay descritos nesta seção. Versões nativas anteriores recusam temporizadores disparados com `unsupported_history`.

:::

Para uma execução elegível que falhou em uma atividade, o novo código aceita um temporizador simples concluído antes da falha. Seu passo único deve conter exatamente um par ordenado `TimerScheduled` / `TimerFired` com a mesma `timer_id` de origem. O sucessor escreve o par com um novo ID compartilhado, não cria linha nem tarefa de temporizador e continua na atividade que falhou sem aguardar o temporizador novamente. O histórico de origem permanece intacto.

O `TimerFired` reutilizado identifica o predecessor imediato em `reused_from_run_id`. Seu `reused_recorded_at` preserva o instante original do evento entre redrives repetidos. Atividades e marcadores reutilizados também preservam toda a precisão fracionária disponível na primeira escrita de um relógio de fallback. A âncora inicial de replay vem do início persistido da execução de origem e é transportada em `replayed_started_at`; passos consumidos usam a autoridade temporal de seus eventos. Redrives repetidos preservam as strings de relógio já gravadas e a âncora inicial existente. Frações omitidas por produtores antigos não podem ser reconstruídas. A formatação de deadlines não muda.

| Recusa | Limite de temporizador mantido pelo novo código |
| --- | --- |
| `unsupported_timer` | Temporizadores de scope, grupo paralelo, limpeza de cancelamento, condição ou timeout de sinal estão fora do escopo de temporizadores simples. |
| `incomplete_timer_step` | Falta um evento, os eventos estão invertidos ou duplicados, ou IDs de origem estão ausentes, não são strings ou não correspondem. |

Temporizadores cancelados continuam como `unsupported_history`. Colisões de passos, lacunas e limites de falha inválidos mantêm suas recusas explícitas. [Quando uma execução com falha aceita redrive](../failures-and-recovery.md#redrive-eligibility) lista as demais etapas que um redrive reutiliza e todas as recusas. Describe e redrive compartilham elegibilidade estrutural; a comparação de fingerprint do worker continua sendo aplicada ao solicitar redrive.

A [coorte real de workers frios PHP/Python/Rust](https://github.com/durable-workflow/server/issues/980#issuecomment-6865541932) deve manter a mesma definição/fingerprint durante substituição fria e redrives repetidos. Ela compara instantes UTC analisados com precisão completa contra um `TimerFired` de origem observado com fração não nula, preserva o histórico de origem e verifica contagens originais de callbacks, nova identidade do temporizador e ausência de trabalho repetido. Renderizar segundos inteiros não comprova essa precisão; o histórico instalado não pode ser reescrito para fornecê-la. Testes de código com timestamps controlados são evidências separadas.

Os recibos instalados de workers a frio com SDKs publicados passaram contra o Server nativo 3.11.0 para PHP SDK 3.18.3, Python SDK 2.17.2 e Rust SDK 4.18.0 ([Server #980](https://github.com/durable-workflow/server/issues/980)). O servidor armazena esses relógios com precisão de milissegundos. O [trabalho de precisão/referência do Core](https://github.com/durable-workflow/workflow/issues/992) continua separado sob [Server #980](https://github.com/durable-workflow/server/issues/980). A mudança não adiciona relógios de entrada comum a um SDK que não os anuncia; SDKs inalterados não precisam de versão nova só para alinhar números. As formas de protocolo, OpenAPI e catálogo permanecem iguais.

## Iniciar atividades independentes {#standalone-activities}

Uma atividade independente roda diretamente em um worker do SDK. O Server nativo 3.14.0 ou posterior aceita estas políticas de duplicidade. Use `POST /api/activities` com um tipo registrado. `GET /api/activities` lista os jobs e `GET /api/activities/{activity_id}` descreve a execução atual. Consulte essa rota até o estado terminal para obter o resultado ou a falha.

```bash
curl -X POST "$SERVER/api/activities" \
  -H "Authorization: Bearer $OPERATOR_TOKEN" \
  -H "Content-Type: application/json" \
  -H "X-Namespace: default" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -d '{
    "activity_id": "invoice-42",
    "activity_type": "billing.send_invoice",
    "task_queue": "billing",
    "input": ["invoice-42"],
    "duplicate_policy": "use-existing"
  }'
```

Uma execução nova retorna HTTP 201. Para um ID ativo, a política padrão `fail` retorna HTTP 409 com `activity_already_started`. Uma nova tentativa com o mesmo ID e `use-existing` retorna HTTP 200 com os IDs originais do run e da execução. O tipo e a entrada originais são preservados. Um ID encerrado inicia um run novo com qualquer política. Use um ID único por job distinto.

O limite padrão de uma solicitação é de 2 MiB. Solicitações acima do limite retornam HTTP 413 `payload_too_large`. Para entradas grandes, use o armazenamento externo de payload do namespace. A admissão de armazenamento, a drenagem das filas e a política de retenção do Server se aplicam. Um ID desconhecido retorna HTTP 404. [Campos, prazos e retenção](https://github.com/durable-workflow/server/blob/3.19.0/docs/server-reference.md#standalone-activities)

## Namespace e armazenamento {#namespace-and-storage}

Rotas de namespace exigem operator ou admin. Rotas que alteram namespace e
armazenamento externo exigem admin.

| Método | Caminho | Finalidade |
| --- | --- | --- |
| `GET` | `/api/namespaces` | Lista namespaces. |
| `POST` | `/api/namespaces` | Cria um namespace. |
| `GET` | `/api/namespaces/{namespace}` | Descreve retenção, metadados e política de armazenamento. |
| `PUT` | `/api/namespaces/{namespace}` | Atualiza metadados ou retenção. |
| `POST` | `/api/namespaces/{namespace}/retention-plan` | Visualiza uma política de retenção proposta sem aplicá-la. Server nativo 3.30.0 e posteriores. |
| `POST` | `/api/namespaces/{namespace}/retention-plan/apply` | Aplica uma política de retenção planejada somente enquanto o plano ainda for válido. Server nativo 3.30.0 e posteriores. |
| `PUT` | `/api/namespaces/{namespace}/external-storage` | Configura a política de armazenamento externo de payloads. |
| `POST` | `/api/storage/test` | Grava e lê payloads pequeno e grande pelo driver externo configurado. |

As rotas de plano e aplicação de retenção exigem admin. O plano não grava nada. A aplicação recusa um plano desatualizado ou divergente e exige confirmação explícita para remoção retroativa. `PUT /api/namespaces/{namespace}` continua ativando uma política de retenção imediatamente. Consulte [Veja o efeito antes](../retention.md#preview-and-apply-a-retention-change) para o fluxo, os campos da resposta e as recusas.

Políticas de armazenamento externo permitem que envelopes grandes carreguem
referências estáveis em vez de bytes brutos. O Server os armazena com o driver
`local`, no diretório do filesystem indicado por `config.uri` da política. Uma
política que indique outro driver, como `s3`, `gcs` ou `azure`, é recusada com
`422 development_external_storage_driver_unqualified`.

### Envelope de referência a payload externo {#external-payload-reference-envelope}

O Server aceita referências do **runtime**, diferentes das referências com URI de provedor dos helpers embutidos. Uma solicitação com `external_storage` é recusada com HTTP `422` e `external_payload_unsupported`. Não copie referências `file://`, `s3://`, `gs://` ou `azure://` para solicitações ao Server.

O envelope do runtime contém exatamente `codec` e `external_payload`:

```json
{
  "codec": "avro",
  "external_payload": {
    "schema": "durable-workflow.v2.runtime-external-payload-reference.v1",
    "reference_id": "ep_01ARZ3NDEKTSV4RRFFQ69G5FAV",
    "codec": "avro",
    "size_bytes": 1048576,
    "sha256": "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
  }
}
```

O identificador e o hash acima são ilustrativos. Use sem alterações a referência retornada por um envio real. A referência aninhada contém exatamente cinco campos:

| Campo | Obrigatório | Significado |
| --- | --- | --- |
| `schema` | sim | `durable-workflow.v2.runtime-external-payload-reference.v1`. |
| `reference_id` | sim | ID opaco do Server: `ep_` seguido por 26 caracteres ULID maiúsculos. Não é um URI de provedor. |
| `codec` | sim | `avro`, igual ao envelope externo. |
| `size_bytes` | sim | Tamanho inteiro não negativo dos bytes codificados enviados. |
| `sha256` | sim | SHA-256 desses mesmos bytes, retornado em hexadecimal minúsculo. |

### Transporte de payloads externos do runtime {#runtime-external-payload-transport}

Descubra `namespace.external_payload_storage.transport` por `GET /api/cluster/info`. Seu esquema é `durable-workflow.v2.runtime-external-payload-transport.v1`, versão `1`. Use suas rotas e limites apenas quando o armazenamento do namespace estiver `available`. O Server é dono do armazenamento e não retorna localizações de armazenamento. O contrato completo, versão 2, é publicado como [`external-payload-transport.openapi.yaml`](/platform-protocol-specs/external-payload-transport.openapi.yaml).

| Método | Caminho | Resultado |
| --- | --- | --- |
| `POST` | `/api/external-payloads/v1` | Envia bytes codificados com limites. `201` retorna o esquema `durable-workflow.v2.runtime-external-payload-upload.v1`, `transport_version: 1` e `reference`. |
| `GET` | `/api/external-payloads/v1/{referenceId}` | Busca e verifica os bytes codificados referenciados. `200` retorna `application/octet-stream`. |

Ambas as rotas usam credencial normal do runtime com papel `worker`, `operator` ou `admin` e `X-Namespace`. Ambas exigem `X-Durable-Workflow-Payload-Codec`, `X-Durable-Workflow-Payload-Size` e `X-Durable-Workflow-Payload-SHA256`. O envio também exige `Content-Type: application/octet-stream`. Uma busca entre namespaces retorna não encontrado sem revelar objetos alheios. Possuir um ID não concede acesso nem autoridade para concluir workflows.

Os bytes enviados são os **bytes UTF-8 da string base64 `blob` do envelope Avro oficial**, sem acrescentar quebra de linha. Não são Avro binário decodificado nem JSON de negócio. Calcule tamanho e SHA-256 exatamente sobre esses bytes. Por exemplo, após instalar o SDK Python:

```bash
python - <<'PY'
from pathlib import Path
from durable_workflow.serializer import encode

Path("payload.avro.txt").write_bytes(
    encode([{"message": "large value", "optional": None}]).encode("utf-8")
)
PY

PAYLOAD_SIZE=$(wc -c < payload.avro.txt | tr -d ' ')
PAYLOAD_SHA256=$(sha256sum payload.avro.txt | cut -d ' ' -f 1)

curl --fail-with-body -sS -X POST "$DURABLE_WORKFLOW_SERVER_URL/api/external-payloads/v1" \
  -H "Authorization: Bearer $DURABLE_WORKFLOW_AUTH_TOKEN" \
  -H "X-Namespace: billing" \
  -H "Content-Type: application/octet-stream" \
  -H "X-Durable-Workflow-Payload-Codec: avro" \
  -H "X-Durable-Workflow-Payload-Size: $PAYLOAD_SIZE" \
  -H "X-Durable-Workflow-Payload-SHA256: $PAYLOAD_SHA256" \
  --data-binary @payload.avro.txt > upload.json

REFERENCE_ID=$(jq -r '.reference.reference_id' upload.json)
curl --fail-with-body -sS "$DURABLE_WORKFLOW_SERVER_URL/api/external-payloads/v1/$REFERENCE_ID" \
  -H "Authorization: Bearer $DURABLE_WORKFLOW_AUTH_TOKEN" \
  -H "X-Namespace: billing" \
  -H "X-Durable-Workflow-Payload-Codec: avro" \
  -H "X-Durable-Workflow-Payload-Size: $PAYLOAD_SIZE" \
  -H "X-Durable-Workflow-Payload-SHA256: $PAYLOAD_SHA256" \
  -o fetched.avro.txt
cmp payload.avro.txt fetched.avro.txt
```

O envio verifica a integridade dos bytes antes de gravar uma referência. Ele não executa um workflow nem comprova que os bytes sejam um payload de negócio válido. A primeira solicitação verificada que incorpora estado reivindica a referência; continuam valendo a validação de payload e as verificações normais de solicitação, namespace, tentativa da tarefa e lease. Para envios de conclusão de workers, use o SDK oficial e seu contexto descoberto, sem inventar uma permissão de lease no cliente direto.

Leia `limits.max_payload_bytes`, `request_timeout_seconds` e `abandoned_upload_expiry_seconds` no manifesto. Também se aplicam cotas de bytes e objetos, limites normais de solicitação e limites de envio de conclusão. Pelo critério do limite, um valor igual ao limiar permanece inline. Os SDKs externalizam valores maiores e podem externalizar outros para que a solicitação agregada caiba.

| Resultado | Status HTTP | Ação |
| --- | --- | --- |
| Referência ausente ou expirada, ou namespace desconhecido | `404` / `410` | Restaure o objeto necessário ou corrija a referência ou o namespace. Não decodifique ausência como `null`. |
| Sem autorização | `401` / `403` | Corrija credencial, papel ou autorização do namespace. |
| Envelope incompatível ou falha de integridade | `415` / `422` | Corrija codec, campos, tamanho, hash ou bytes codificados. |
| Payload grande demais | `413` | Reduza o valor codificado ou use uma política maior permitida. |
| O armazenamento recusou o acesso do Server | `424` | `external_payload_storage_access_denied`. Corrija as permissões de armazenamento da identidade do Server; repetir mais cedo não ajuda. |
| Cota, permissão de envio ou orçamento de conclusão esgotado | `429` | Inspecione a capacidade e repita apenas dentro do orçamento original. |
| Armazenamento indisponível, ou admissão de armazenamento recusada | `503` | Restaure a disponibilidade do armazenamento, ou espere a recusa `storage_pressure` ou `storage_admission_unavailable` deixar de ocorrer, antes de repetir dentro do mesmo orçamento. |
| Conclusão obsoleta ou conflitante | `409` | Não repita inventando identidade de tarefa ou novo lease. |

O Server controla a retenção. Não há rota de exclusão para clientes. Uma remoção do cache não deve excluir o objeto. Envios não reivindicados podem expirar; proprietários retidos, objetos compartilhados, falhas de armazenamento e retenções para backup afetam a limpeza. Um histórico exportado com referências não é um backup autossuficiente dos bytes.

### Suporte a payloads externos por modo {#external-payload-support-by-mode}

| Cliente ou worker | Caminho de armazenamento | Credenciais do provedor |
| --- | --- | --- |
| SDK Go | Busca automática em runtime com referências verificadas; envio quando `OffloadLargePayloads` está definido no cliente ou no worker. | Server. |
| SDK PHP | Envio e busca automáticos descobertos com referências opacas. | Server. |
| SDK Python | Envio e busca automáticos descobertos com referências opacas. | Server. |
| SDK Rust | Envio e busca automáticos descobertos com referências opacas. | Server. |
| SDK TypeScript | Busca automática em runtime com referências verificadas; envio quando o descarregamento `externalPayloads` está ativado. | Server. |
| HTTP direto | Envio e busca explícitos do runtime e referência retornada em um campo de payload suportado. | Server. |

Todos os SDKs exigem transporte do runtime compatível e disponível. Helpers de driver de provedor em um SDK servem para armazenamento que pertence à aplicação. A disponibilidade deles não torna os envelopes de provedor um formato de entrada suportado pelo Server.

O contrato completo de autoridade de solicitações, resolução de namespaces, credenciais por papel e registro de workers está em [Namespaces, autenticação e registro de workers](/docs/polyglot/namespace-auth-workers).

## APIs administrativas do catálogo de serviços {#service-catalog-admin-apis}

Rotas do catálogo são rotas autenticadas admin do plano de controle. Usam a
mesma resolução de namespace e exigência de
`X-Durable-Workflow-Control-Plane-Version: 2` do restante do controle hospedado.

Use esta família para registrar metadados de endpoint, serviço e operação por
namespace no catálogo entre namespaces. Nomes ignoram maiúsculas/minúsculas
na entrada e são normalizados para minúsculas em respostas e buscas.

| Método | Caminho | Finalidade |
| --- | --- | --- |
| `GET` | `/api/service-endpoints` | Lista endpoints de serviço do namespace atual. |
| `POST` | `/api/service-endpoints` | Cria um endpoint de serviço. |
| `GET` | `/api/service-endpoints/{endpointName}` | Descreve um endpoint. |
| `PUT` | `/api/service-endpoints/{endpointName}` | Atualiza descrição ou metadados do endpoint. |
| `DELETE` | `/api/service-endpoints/{endpointName}` | Exclui um endpoint não utilizado. |
| `GET` | `/api/service-endpoints/{endpointName}/services` | Lista serviços de um endpoint. |
| `POST` | `/api/service-endpoints/{endpointName}/services` | Cria um serviço em um endpoint. |
| `GET` | `/api/service-endpoints/{endpointName}/services/{serviceName}` | Descreve um serviço. |
| `PUT` | `/api/service-endpoints/{endpointName}/services/{serviceName}` | Atualiza descrição ou metadados do serviço. |
| `DELETE` | `/api/service-endpoints/{endpointName}/services/{serviceName}` | Exclui um serviço não utilizado. |
| `GET` | `/api/service-endpoints/{endpointName}/services/{serviceName}/operations` | Lista operações de um serviço. |
| `POST` | `/api/service-endpoints/{endpointName}/services/{serviceName}/operations` | Cria um vínculo de operação. |
| `GET` | `/api/service-endpoints/{endpointName}/services/{serviceName}/operations/{operationName}` | Descreve uma operação. |
| `GET` | `/api/service-endpoints/{endpointName}/services/{serviceName}/operations/{operationName}/service-calls/{serviceCallId}` | Descreve o snapshot de uma chamada durável. |
| `PUT` | `/api/service-endpoints/{endpointName}/services/{serviceName}/operations/{operationName}` | Atualiza um vínculo de operação. |
| `DELETE` | `/api/service-endpoints/{endpointName}/services/{serviceName}/operations/{operationName}` | Exclui uma operação não utilizada. |

Coleções usam arrays `service_endpoints`, `services` ou `operations`.
Recursos individuais incluem nomes estáveis minúsculos, metadados e timestamps:

- Endpoints retornam `id`, `namespace`, `endpoint_name`, `description`,
  `metadata`, `created_at` e `updated_at`.
- Serviços adicionam `endpoint_id` e `service_name`.
- Operações adicionam `service_id`, `operation_name`, `operation_mode`,
  `handler_binding_kind`, `handler_target_reference`, `handler_binding`,
  `deadline_policy`, `idempotency_policy`, `cancellation_policy`,
  `retry_policy`, `boundary_policy` e `metadata`.
- Snapshots de chamadas adicionam `caller_namespace`, IDs de workflow do
  chamador e vinculado, `status`, `resolved_binding_kind`,
  `resolved_target_reference`, referências de payload, snapshots de políticas
  e timestamps de ciclo de vida como `accepted_at`, `started_at`,
  `completed_at`, `failed_at` e `cancelled_at`.

Criação/atualização de operação usa os mesmos nomes JSON da resposta.
`operation_mode` é `sync` ou `async`. `handler_binding_kind` é
`start_workflow`, `signal_workflow`, `update_workflow`, `query_workflow`,
`activity_execution` ou `invocable_http`. Novas operações devem fornecer
`handler_target_reference` ou um payload `handler_binding` não vazio.

O detalhe aninhado de chamada também expõe `service_call_attempts`,
`retry_attempt_count`, o `call_deadline_at` original, metadados tipados de
falha e o `result_envelope` Avro retido. Chamadas aceitas ou iniciadas não
são terminais. Um workflow chamador que espera conclusão resolve com o
resultado real ou falha/cancelamento terminal do workflow vinculado,
preservando identidade e prazo originais da chamada.

Use a [inspeção de chamadas na CLI](./cli-reference.md#service-call-inspection)
ou o catálogo Waterline para inspecionar a chamada original. A inspeção não
solicita outra execução do serviço.

Rotas de exclusão rejeitam por segurança com HTTP `409` e motivo nomeado
quando há dependentes, como `endpoint_has_services`, `service_has_operations`
ou `operation_has_service_calls`.

## Adaptadores de ponte {#bridge-adapters}

Adaptadores de ponte são endpoints limitados de entrada. Não executam código
de workflow; entregam eventos ao plano de controle e retornam resultado nomeado.

| Método | Caminho | Finalidade |
| --- | --- | --- |
| `POST` | `/api/bridge-adapters/webhook/{adapter}` | Inicia, sinaliza ou atualiza um workflow a partir de evento no formato de webhook. |

Exemplo:

```bash
curl -sS -X POST "$DURABLE_WORKFLOW_SERVER_URL/api/bridge-adapters/webhook/stripe" \
  -H "Authorization: Bearer $DURABLE_WORKFLOW_AUTH_TOKEN" \
  -H "X-Namespace: default" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{
    "action": "start_workflow",
    "idempotency_key": "evt_1001",
    "target": {
      "workflow_type": "orders.fulfillment",
      "task_queue": "orders",
      "business_key": "order-1001"
    },
    "input": {"order_id": "order-1001"}
  }'
```

Use campos como `outcome`, `reason`, `idempotency_key` e
`control_plane_outcome` em vez de inferir o comportamento só do status HTTP.

## Protocolo de workers {#worker-protocol}

Rotas de workers exigem papel worker e
`X-Durable-Workflow-Protocol-Version: 1.0`. Workers SDK as usam internamente;
workers de linguagem personalizada podem implementar o mesmo protocolo.

| Método | Caminho | Finalidade |
| --- | --- | --- |
| `POST` | `/api/worker/register` | Registra identidade, filas, tipos de workflow/atividade suportados, capacidade, runtime e metadados de build. |
| `POST` | `/api/worker/heartbeat` | Atualiza visibilidade da frota e fatos de compatibilidade. |
| `POST` | `/api/worker/workflow-tasks/poll` | Faz long poll por tarefas de workflow. |
| `POST` | `/api/worker/workflow-tasks/{taskId}/history` | Busca histórico paginado de uma tarefa de workflow sob lease. |
| `POST` | `/api/worker/workflow-tasks/{taskId}/heartbeat` | Envia heartbeat de uma tarefa de workflow sob lease. |
| `POST` | `/api/worker/workflow-tasks/{taskId}/complete` | Conclui uma tarefa de workflow com comandos. |
| `POST` | `/api/worker/workflow-tasks/{taskId}/fail` | Falha uma tarefa de workflow. |
| `POST` | `/api/worker/query-tasks/poll` | Faz long poll por consultas roteadas pelo servidor. |
| `POST` | `/api/worker/query-tasks/{queryTaskId}/complete` | Conclui uma tarefa de consulta. |
| `POST` | `/api/worker/query-tasks/{queryTaskId}/fail` | Falha ou rejeita uma tarefa de consulta. |
| `POST` | `/api/worker/activity-tasks/poll` | Faz long poll por tarefas de atividade. |
| `POST` | `/api/worker/activity-tasks/{taskId}/heartbeat` | Envia heartbeat de uma tarefa de atividade sob lease. |
| `POST` | `/api/worker/activity-tasks/{taskId}/complete` | Conclui uma tarefa de atividade. |
| `POST` | `/api/worker/activity-tasks/{taskId}/fail` | Falha uma tarefa de atividade. |

Workers devem tratar IDs de lease, tentativas, IDs de tarefa e endpoints de
heartbeat como valores opacos emitidos pelo servidor. Lease antigo ou ID
incorreto retorna erro nomeado do protocolo em vez de concluir silenciosamente.

Quando `worker_protocol.server_capabilities.poll_status` é `true`, toda
resposta de poll de workflow, atividade e consulta contém `poll_status`
legível por máquina. Use como primeira decisão antes de inspecionar campos
específicos da rota:

| `poll_status` | Status HTTP típico | Significado |
| --- | --- | --- |
| `leased` | `200` | O servidor concedeu lease de uma tarefa, e `task` contém o payload. |
| `empty` | `200` | Nenhuma tarefa correspondente ficou pronta antes de retornar. |
| `throttled` | `200` | A fila está visível, mas limites de admissão de leases ou despacho retiveram nova tarefa neste poll. |
| `unavailable` | `503` ou `200` | O servidor não coordenou com segurança o caminho de poll e retornou indisponibilidade tipada em vez de agir como fila vazia. |
| `draining` | `409` | A coorte registrada está drenando; o servidor recusa novos leases e retorna `reason: "worker_draining"`. |

### Flags de comportamento do SDK {#sdk-behavior-flags}

Um flag de comportamento do SDK registra no histórico de uma execução que o SDK
mudou uma regra de ordenação do runtime a partir de um turno lógico de
workflow. O replay então segue o flag registrado em vez do código atual do
worker, de modo que uma correção nunca muda o significado de um histórico que
já existe.

**Leitores.** Um worker lê flags quando oferece `sdk_behavior_flags_reader` no
`capability_manifest` do seu registro, junto com `workflow_task_turns`, no
protocolo de workers 1.24, e a resposta de registro confirma isso. Uma tarefa
de workflow, consulta ou validação de atualização com flags vai somente para um
registro assim. Leitores são distribuídos no Go SDK v0.18.0, PHP SDK 3.54.0,
Python SDK 2.46.0 e Rust SDK 5.14.0.

**Quando a autoria está disponível.** Versões do Server até 3.56.0 persistem,
reproduzem em replay, exportam e importam flags, mas recusam toda proposta.
Versões posteriores aceitam propostas e anunciam `sdk_behavior_flags_authoring`
em `worker_protocol.server_capabilities`, separado da capacidade de leitor. Uma
resposta de registro só o traz ao lado da confirmação do leitor. O servidor
registra uma proposta somente quando:

- ela chega em uma conclusão de tarefa de workflow que avança, não em um
  checkpoint;
- a tarefa reivindicada é um turno lógico de workflow, ou seja, a execução usa
  turnos rastreados;
- a tarefa foi reivindicada pelo registro ativo do worker, e esse registro
  confirmou o leitor.

A conclusão traz `sdk_behavior_flags`, uma lista de IDs de flags. O servidor
registra `SdkBehaviorFlagsActivated` dentro desse turno e o retorna como
`sdk_behavior_flags_activation`; os flags valem a partir do turno seguinte.
Qualquer outra tarefa reivindicada recebe `409` com
`reason: "sdk_behavior_flags_reader_required"`, e nada é gravado.

**Ciclo de vida.** Cada SDK introduz os próprios flags:

1. Lance e qualifique o leitor em toda versão do SDK que atende a fila.
2. Atualize todos os workers da fila para uma versão com leitor.
3. Proponha o flag somente enquanto a descoberta anunciar
   `sdk_behavior_flags_authoring`. Hoje nenhum SDK publicado propõe flags.
4. Para aposentar um flag, pare de propô-lo, mas mantenha os dois caminhos de
   replay enquanto históricos retidos puderem selecionar qualquer um deles.
   Nunca reutilize um ID de flag.

## Visibilidade da frota e das filas de tarefas {#fleet-and-task-queue-visibility}

Estas rotas expõem diagnósticos operacionais de frotas e admissão de filas.
São rotas do plano de controle.

| Método | Caminho | Finalidade |
| --- | --- | --- |
| `GET` | `/api/workers` | Lista workers registrados. |
| `GET` | `/api/workers/{workerId}` | Descreve um worker. |
| `DELETE` | `/api/workers/{workerId}` | Remove o registro de um worker. |
| `GET` | `/api/task-queues` | Lista filas e status de admissão. |
| `GET` | `/api/task-queues/{taskQueue}` | Descreve capacidade de workflow/atividade/consulta de uma fila. |
| `GET` | `/api/task-queues/{taskQueue}/build-ids` | Lista build ids observados em uma fila. |
| `POST` | `/api/task-queues/{taskQueue}/build-ids/drain` | Marca coorte de build id como drenando para parar novas reservas. |
| `POST` | `/api/task-queues/{taskQueue}/build-ids/resume` | Limpa drenagem anterior para voltar a reservar tarefas. |

Use respostas de fila para distinguir ausência de workers de slots saturados e
de uma fila de consultas cheia. Drenagem e retomada aceitam corpo JSON
`{"build_id": "..."}` (ou `{"build_id": null}` para a coorte sem versão), são
idempotentes e persistem a intenção do operador para que o estado de rollout
permaneça fiel após remover workers. Quando um heartbeat observa
`drain_intent: "draining"`, rotas de poll retornam HTTP `409` com
`poll_status: "draining"` e `reason: "worker_draining"` em vez de conceder novas
tarefas. Veja [Implantar workers e Servers sem
interrupção](/docs/polyglot/worker-build-id-rollout) para ver os passos de uma
implantação.

## Agendamentos e atributos de busca {#schedules-and-search-attributes}

Rotas de agendamento são rotas do plano de controle.

| Método | Caminho | Finalidade |
| --- | --- | --- |
| `GET` | `/api/schedules` | Lista agendamentos. |
| `POST` | `/api/schedules` | Cria um agendamento. |
| `GET` | `/api/schedules/{scheduleId}` | Descreve um agendamento. |
| `PUT` | `/api/schedules/{scheduleId}` | Atualiza especificação, ação, nota, memo ou atributos de busca. |
| `DELETE` | `/api/schedules/{scheduleId}` | Exclui um agendamento. |
| `POST` | `/api/schedules/{scheduleId}/pause` | Pausa disparos futuros. |
| `POST` | `/api/schedules/{scheduleId}/resume` | Retoma um agendamento pausado. |
| `POST` | `/api/schedules/{scheduleId}/trigger` | Dispara um agendamento imediatamente. |
| `POST` | `/api/schedules/{scheduleId}/backfill` | Preenche uma janela de tempo retroativamente. |
| `GET` | `/api/search-attributes` | Lista atributos de busca registrados. |
| `POST` | `/api/search-attributes` | Registra um atributo de busca. |
| `DELETE` | `/api/search-attributes/{name}` | Exclui um atributo de busca. |

Nomes e tipos de atributos fazem parte do contrato de busca do namespace.
Evite atributos de alta cardinalidade em painéis de operação ou rótulos de métricas.

### Autoridade do resumo de despacho dos agendamentos {#schedule-dispatch-summary}

O Server nativo 3.10.0 publicado adiciona um `dispatch_summary` completo com `version: 1`, `state`, `last_outcome` e `buffered_actions_count` aos itens de listagem e respostas describe dos agendamentos. Produtores anteriores omitem o campo; lista vazia não comprova suporte. Inspecione o campo completo em vez de inferir suporte pela versão. O [contrato de agendamentos da tag](https://github.com/durable-workflow/server/blob/3.10.0/docs/server-reference.md#schedules) define o formato exato.

| Estado | Último resultado | Contagem atual do buffer |
|---|---|---|
| `known` | Despacho registrado completo | Inteiro de 0 até 9007199254740991 |
| `never` | `null`, estabelecido apenas na criação | `0` |
| `unavailable` | `null`, incluindo autoridade legada ou armazenada inválida | `null` |

Resultados conhecidos são `started`, `buffered`, `skipped` ou `failed`, com ID do resultado, instante de registro, motivo e identidades workflow/run aplicáveis completos. A contagem atual do buffer é separada: drená-lo depois pode manter um resultado buffered registrado com contagem zero. O estado de execução do workflow mais recente também é separado; um despacho Started pode apontar para um workflow que depois Failed.

Cada resumo é limitado a 4096 bytes UTF-8 serializados. Se a transição não puder registrar o contrato completo, armazena autoridade indisponível, sem truncar o motivo nem alterar o agendamento. Dados ausentes, null, parciais ou não suportados não são autoridade v1. Um resumo unavailable válido prevalece sobre evidências legadas. Um describe posterior é dono do resumo inteiro, incluindo ausência ou null; nunca o mescle campo a campo com uma lista anterior. Upgrades não reconstroem autoridade de arrays legados. A leitura limitada da página dispensa describe por linha. Esse é o comportamento do produtor; o consumidor publicado e a atualização visível do Waterline são qualificados separadamente.

### Filtros e continuação da listagem de agendamentos {#schedule-list-filters}

`GET /api/schedules` lê o namespace da requisição. Envie os seguintes parâmetros de consulta com a codificação URL habitual:

| Parâmetro | Valor aceito |
| --- | --- |
| `status` | `active` ou `paused`. |
| `workflow_type` | Tipo de workflow não vazio, com até 255 caracteres. Apenas espaços não são válidos. |
| `query` | Expressão de visibilidade não vazia, com até 2048 caracteres. |
| `page_size` | Inteiro de 1 a 200, padrão 50. |
| `next_page_token` | Token opaco não vazio, com até 8192 caracteres. |

Status, tipo de workflow e predicados da consulta se combinam com `AND`. Uma consulta de visibilidade de agendamentos aceita predicados de igualdade unidos por `AND`, como `Region = "eu" AND TaskQueue = "orders"`. Os campos integrados são `ScheduleId`, `Status`, `WorkflowType`, `TaskQueue` e `Note`. Os demais campos precisam ser atributos de busca registrados no namespace da requisição, com literais compatíveis com seus tipos. A igualdade em um atributo `keyword_list` testa a presença do elemento. Operadores como `OR`, `NOT`, `IN`, `LIKE` e comparações de intervalo não são aceitos e retornam `422`.

A resposta inclui `namespace`, `schedules`, `schedule_count` desta página e `next_page_token`. Continue somente quando houver um token. Envie-o sem alterações com o mesmo namespace, status, tipo de workflow e consulta. O token está vinculado à seleção de filtros analisada. A paginação lê dados em alteração, não um snapshot. Um cursor excluído, ou que não corresponde mais aos filtros, exige uma nova travessia sem token.

| HTTP / motivo | Próxima ação |
| --- | --- |
| `422` / `unsupported_schedule_list_filter` | Remova os nomes de parâmetros não aceitos. |
| `422` / `validation_failed` | Corrija os erros de validação dos campos. |
| `422` / `unsupported_schedule_visibility_field` | Use um campo integrado ou um atributo registrado neste namespace. |
| `422` / `unsupported_schedule_visibility_predicate` | Use predicados de igualdade unidos por `AND`. |
| `400` / `malformed_schedule_page_token` | Use o token recebido sem alterações ou reinicie sem ele. |
| `403` / `schedule_page_token_namespace_mismatch` | Use o namespace original ou reinicie no namespace desejado. |
| `409` / `schedule_page_token_filter_mismatch` | Reinicie sem token depois de alterar os filtros. |
| `409` / `stale_schedule_page_token` | Reinicie sem token no conjunto filtrado atual. |

Os [exemplos de filtragem e paginação de agendamentos na CLI](/docs/polyglot/cli-reference#schedule-list-filters) usam o mesmo contrato. Uma recusa de listagem inclui o campo `field` afetado e os detalhes de validação. Confira o motivo antes de tentar novamente.

## Operações do sistema {#system-operations}

As rotas `GET` aceitam um token viewer, operator ou admin. As rotas `POST`
executam uma passagem e exigem um token admin. Na automação, use primeiro as
rotas de status e só depois as de passagem.

| Método | Caminho | Finalidade |
| --- | --- | --- |
| `GET` | `/api/system/health` | Retorna snapshot de saúde da coordenação e segurança de rollout por namespace, aninhado em `health`. |
| `GET` | `/api/system/metrics` | Retorna métricas JSON limitadas. |
| `GET` | `/api/system/operator-metrics` | Retorna snapshot por namespace de execuções, tarefas, backlog, reparo, workers e limites estruturais. |
| `GET` | `/api/system/repair` | Inspeciona backlog de reparo de workflows. |
| `POST` | `/api/system/repair/pass` | Executa uma passagem de reparo de workflows. |
| `GET` | `/api/system/activity-timeouts` | Inspeciona backlog de timeout de atividades. |
| `POST` | `/api/system/activity-timeouts/pass` | Executa uma passagem de aplicação de timeout de atividades. |
| `GET` | `/api/system/retention` | Inspeciona backlog de limpeza por retenção. |
| `POST` | `/api/system/retention/pass` | Executa uma passagem de limpeza por retenção. |

Na retenção, a rota de status lê a política atual e retorna uma lista limitada de
execuções elegíveis. Mudanças de política também afetam histórico fechado existente.
Uma passagem sem filtro seleciona execuções expiradas; `run_ids` explícitos
selecionam execuções fechadas sem o filtro limitado por idade. Proteções de retenção
para sempre e execuções arquivadas continuam válidas. Revise o [procedimento de
retenção e etapas de backup](../retention.md) antes de alterar a política ou limpar.

`/api/system/health` é a forma mais rápida de saber se um namespace está
saudável o suficiente para continuar recebendo tráfego. Retorna
`{namespace, health}`, em que `health` contém verificações categorizadas de
segurança de rollout, snapshot aninhado `health.operator_metrics` e resumo
de limites estruturais usado pela interface de saúde.

`/api/system/operator-metrics` é o complemento por namespace de
`/api/cluster/info` para contagens brutas de backlog, idade de bloqueio por
compatibilidade, detalhes da frota ou outras métricas por trás do resumo de saúde.

`/api/system/metrics` é uma interface JSON de operação, não um endpoint de
coleta Prometheus. Nomes e dimensões de métricas são limitados pela política
de crescimento limitado do servidor.

## O que o Waterline usa {#waterline}

O [Waterline](../monitoring.md#built-in-waterline) não tem uma API própria. Um
script pode obter tudo o que você vê lá por estas rotas:

| Página | Rota |
| --- | --- |
| Painel | `GET /api/system/operator-dashboard/bounded`, `GET /api/system/health` |
| Workflows | `GET /api/workflows` |
| Uma execução | `GET /api/workflows/{id}/runs/{runId}` |
| O histórico de uma execução | `GET /api/workflows/{id}/runs/{runId}/history` |
| As atividades de uma execução | `GET /api/workflows/{id}/runs/{runId}/activities` |
| Por que uma execução não avança | `GET /api/workflows/{id}/runs/{runId}/debug` |
| Workers e filas | `GET /api/workers`, `GET /api/task-queues` |
| Agendamentos | `GET /api/schedules` |

## Contrato de erros {#error-contract}

Respostas de erro usam status HTTP e motivos nomeados legíveis por máquina.
Clientes devem decidir por `reason` ou pelos campos aninhados de motivo do
plano de controle/protocolo de workers, não por mensagens em prosa.

Status comuns:

| Status | Significado |
| --- | --- |
| `400` | Cabeçalho de protocolo/versão ausente ou sem suporte, consulta malformada ou método de rota sem suporte. |
| `401` | Autenticação ausente ou inválida. |
| `403` | Token autenticado sem o papel exigido. |
| `404` | Namespace, workflow, execução, agendamento, worker ou atributo de busca não encontrado. |
| `409` | Duplicata ou conflito, como workflow já iniciado, destino de execução inválido ou uma [chave de comando](#command-keys) reutilizada (`request_id_conflict` ou `request_id_ambiguous`). |
| `422` | Validação falhou; a resposta inclui detalhes por campo. |
| `429` | Capacidade de admissão ou fila de tarefas esgotada. |
| `503` | O Server não consegue atender a requisição no momento, por exemplo porque o banco de dados está indisponível. `reason` informa a causa. |
| `500` | Falha do servidor. Trate como retentável somente quando a operação for idempotente ou tiver chave de idempotência. |

Respostas de validação incluem `reason: "validation_failed"` e `errors` ou
`validation_errors`. Respostas de comandos de workflow também projetam
detalhes de validação e operação no objeto aninhado `control_plane`.

## Veja também {#see-also}

- [Guia do Server](/docs/polyglot/server)
- [Namespace, autenticação e registro de workers](/docs/polyglot/namespace-auth-workers)
- [Protocolo de workers](/docs/polyglot/worker-protocol)
- [Filas de tarefas](/docs/polyglot/task-queue-admission)
- [Execução externa](/docs/polyglot/external-execution)
- [Referência de comandos da CLI](/docs/polyglot/cli-reference)
