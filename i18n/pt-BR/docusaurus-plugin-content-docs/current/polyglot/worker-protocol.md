---
sidebar_position: 5
title: Protocolo de workers
description: Implemente o protocolo versionado do plano de workers para polling, leases, replay de histórico, heartbeats, conclusão e resultados de tarefas externas.
tags:
  - worker-protocol
  - external-workers
  - polyglot
keywords:
  - protocolo de workers
  - polling de workers externos
  - ponte de tarefas de workflow
---

# Protocolo de workers {#worker-protocol}

O Durable Workflow expõe um protocolo versionado de workers por dois contratos
de ponte. Esses contratos definem o conjunto completo de operações usadas por
workers externos, incluindo o servidor independente Durable Workflow, para
consultar, reservar, executar e concluir tarefas de workflow e atividade.

## Versão do protocolo {#protocol-version}

A versão atual anunciada pelo servidor é **1.20**. O protocolo segue numeração
no estilo semver:

- **Major** aumenta quando uma mudança é incompatível com versões anteriores
  (novos campos obrigatórios, operações removidas, semântica de paginação alterada).
- **Minor** aumenta para mudanças aditivas (novos campos opcionais, novos tipos de comando não terminal).

Workers podem usar uma minor anterior na mesma major. Um servidor anunciando
`1.N` aceita `X-Durable-Workflow-Protocol-Version: 1.M` quando `M <= N` e
retorna seu `1.N` anunciado na resposta. Portanto, o servidor padrão `1.20`
aceita requisições de `1.0` a `1.20`. Descubra a minor exigida e o perfil
opcional de capacidades de cada SDK antes de implantar. Cabeçalhos ausentes
ou malformados, majors diferentes e minors de worker mais novas que as do
servidor são rejeitados por segurança.

SDK PHP 2.3.2, SDK Python 2.5.7 e SDK Rust 3.5.0 usam `1.20` por padrão. Esses
releases também permitem selecionar `1.19` explicitamente para um Server antigo
compatível. Capacidades opcionais, incluindo cancelamento cooperativo, continuam
exigindo adesão explícita. Selecionar uma versão do protocolo não as habilita. A
página de cada [SDK](/docs/capabilities/) mostra como ativá-las.

Você pode obter a descrição completa do protocolo programaticamente:

```php
use Workflow\V2\Support\WorkerProtocolVersion;

$summary = WorkerProtocolVersion::describe();
// Returns version, verb lists, command types, and pagination defaults.
```

## Descoberta de capacidades {#capability-discovery}

O servidor independente publica capacidades do protocolo de workers em
`GET /api/cluster/info`, como dois objetos:

- `worker_protocol.server_capabilities` é o conjunto completo: cada capacidade
  que um worker pode usar ou negociar neste servidor. Leia-o antes de registrar
  o worker, para decidir o que oferecer.
- `worker_protocol.answer_capabilities` é o objeto que as respostas do plano de
  workers repetem como `server_capabilities`, incluindo poll, heartbeat,
  conclusão e falha, e a resposta de um poll embutido. Ele é o mesmo para todo
  worker, qualquer que seja a versão de protocolo que o worker envie.
  `worker_protocol.answer_capabilities_digest` é o digest dele.

Uma resposta de registro traz o que aquele registro negociou, então pode
diferir dos dois objetos. Por exemplo, os turnos de tarefas de workflow só
aparecem nela para um worker que se registrou para eles com o protocolo 1.24.

Um worker pode deixar de receber esse objeto em toda resposta. Ele envia
`X-Durable-Workflow-Server-Capabilities-Digest` nas requisições do plano de
workers, com o digest das capacidades que mantém, ou `none` enquanto não
mantém nenhuma. Cada cópia que o worker já mantém volta então como a string do
digest: `sha256:` e 64 dígitos hexadecimais minúsculos. Capacidades que mudaram
voltam completas, com um membro `digest`. Uma requisição sem o cabeçalho recebe
o objeto completo. Um poll vazio cai de cerca de 19 KB para menos de 200 bytes.
Um worker que recebe uma string de digest que não consegue resolver mantém a
resposta e usa no lugar dela `worker_protocol.answer_capabilities` de
`GET /api/cluster/info`. Servidores anteriores à 3.72.0 não enviam esse membro;
com eles, use `worker_protocol.server_capabilities`. As regras, incluindo como resolver um digest quando requisições se sobrepõem,
estão em `x-durable-workflow-server-capabilities-digest` no
[OpenAPI do protocolo de workers](/platform-protocol-specs/worker-protocol-api.openapi.yaml).

Leia estes campos antes de enviar campos opcionais de comando:

- `supported_workflow_task_commands`: tipos aceitos pela conclusão de tarefas de workflow.
- `poll_status`: respostas de poll contêm status legível por máquina mesmo
  sem tarefa sob lease, distinguindo `leased`, `empty`, `throttled` e
  `unavailable` sem obrigar clientes a inferir o estado da fila de `task: null`.
- `activity_retry_policy` e `activity_timeouts`: opções de novas tentativas e timeout de atividades.
- `worker_session_verbs` e `worker_sessions`: operações do ciclo de vida de
  sessões, campos de comando de atividade, renovação, detecção de falha e
  estados terminais. O formato de runtime de sessões é especificado por
  [`worker-sessions-runtime.schema.json`](/platform-protocol-specs/worker-sessions-runtime.schema.json).
- `child_workflow_retry_policy` e `child_workflow_timeouts`: opções de novas tentativas e timeout de workflows filhos.
- `parent_close_policy`: suporte à política de encerramento do pai de workflows filhos.
- `query_tasks`: tarefas de consulta roteadas pelo servidor para runtimes externos.
- `non_retryable_failures`: suporte a metadados de falhas não retentáveis de workflow e atividade.

Antes de fazer polling, cada worker deve registrar namespace, fila, runtime, chaves
de tipos suportadas e capacidade local por `POST /api/worker/register`. A referência
[Namespace, autenticação e registro de
workers](/docs/polyglot/namespace-auth-workers) congela esse payload e o contrato de
autenticação com escopo por papel. Para o contrato mais amplo de descoberta de
tarefas prontas e atribuição de leases, veja [Como uma tarefa chega a um
worker](/docs/polyglot/task-queue-admission#task-matching). Para executar várias
atividades no mesmo worker, veja [Sessões de
worker](/docs/features/worker-sessions/).

`runtime` é o nome do SDK em que o worker se baseia: `go`, `php`, `python`,
`rust` ou `typescript`. O Native Server 3.74.0 e versões posteriores também
aceitam `other`, para um worker escrito sem SDK. Qualquer worker pode adicionar
`runtime_detail`, um texto livre de no máximo 128 caracteres:

```json
{"runtime": "other", "runtime_detail": "bash 5.2, curl, jq 1.7"}
```

As listas de workers, os detalhes das filas de tarefas e o Waterline mostram o
texto ao lado do runtime. O servidor não o interpreta e recusa caracteres de
controle, de largura zero e de formatação bidirecional. Ele foi escrito por um
worker, então faça o escape onde quer que o exiba. `GET /api/cluster/info` lista
os nomes aceitos em `worker_protocol.worker_runtimes`. Um servidor que não envia
esse campo recusa `other` com `422`.

## Semântica de execução {#execution-semantics}

O transporte de workers é coordenação distribuída pelo menos uma vez, não
entrega exatamente uma vez:

- replay de tarefa de workflow reconstrói o estado do histórico confirmado;
  não é nova tentativa no nível do workflow
- quando o lease de uma tarefa de atividade expira, a tentativa é consumida, e o
  Server só agenda outra se a
  [política de novas tentativas](../defining-workflows/activities.md#options) permitir
- relatos tardios de conclusão ou falha podem ser rejeitados como antigos
  porque a tentativa deles já está encerrada

Use `activity_execution_id` como chave padrão de idempotência remota quando
um worker ou transportador se comunicar com outro sistema. Use
`activity_attempt_id` somente quando o downstream precisar distinguir
tentativas separadas da mesma execução lógica de atividade.

Leia [Garantias de execução e idempotência](/docs/constraints/execution-guarantees)
para o contrato autoritativo de replay, novas tentativas, expiração de leases,
reentrega e histórico durável exatamente uma vez por trás dessas operações.

## Ponte de tarefas de workflow {#workflow-task-bridge}

O contrato `WorkflowTaskBridge` define como um worker externo interage com
tarefas duráveis de workflow:

| Operação | Descrição |
|------|-------------|
| `poll` | Encontra tarefas prontas de workflow que correspondam à fila e aos critérios de compatibilidade |
| `claim` / `claimStatus` | Reserva uma tarefa específica e adquire seu lease, que termina no `lease_expires_at` da resposta, a menos que `heartbeat` o estenda |
| `historyPayload` | Obtém o histórico completo de replay de uma tarefa reservada |
| `historyPayloadPaginated` | Obtém histórico em páginas para workflows grandes |
| `execute` | Reserva e executa uma tarefa no processo usando o executor do pacote |
| `complete` | Envia comandos de um worker externo para concluir uma tarefa |
| `fail` | Registra uma falha de tarefa de um worker externo |
| `heartbeat` | Estende o lease de uma tarefa reservada |

### Histórico paginado {#paginated-history}

Para workflows com histórico grande, use `historyPayloadPaginated` para obter
eventos em páginas:

```php
use Workflow\V2\Contracts\WorkflowTaskBridge;

$bridge = app(WorkflowTaskBridge::class);

$afterSequence = 0;
$allEvents = [];

do {
    $page = $bridge->historyPayloadPaginated($taskId, $afterSequence, 500);
    $allEvents = array_merge($allEvents, $page['history_events']);
    $afterSequence = $page['next_after_sequence'] ?? $afterSequence;
} while ($page['has_more']);
```

O tamanho padrão de página é 500 eventos (correspondendo a
`WorkerProtocolVersion::DEFAULT_HISTORY_PAGE_SIZE` e ao `default_history_page_size`
publicado nas capacidades); o máximo é 1000. Servidores podem anunciar um
padrão efetivo diferente no manifesto, portanto prefira ler a capacidade
publicada a fixar qualquer número no código. A resposta inclui `has_more` e
`next_after_sequence` para paginação por cursor.

O histórico de um worker pode mostrar um evento de forma diferente do
histórico da própria execução. Quando o histórico que um worker lê inclui a
aplicação de um sinal, o evento `SignalReceived` desse sinal carrega mais um
membro no payload, `workflow_sequence`. Ele contém a sequência do evento
`SignalApplied` ou `ConditionWaitSatisfied` que aplicou o sinal. O evento
armazenado nunca muda, e a rota de histórico da execução e a exportação do
histórico o mostram sem o membro. Uma vez presente, o membro nunca muda. Um
worker que compara um `SignalReceived` em cache com uma página nova deve tratar
as duas formas como o mesmo evento. A regra é
`x-durable-workflow-signal-received-late-sequence` no
[OpenAPI do protocolo de workers](/platform-protocol-specs/worker-protocol-api.openapi.yaml).

No Native Server, uma página do histórico pode terminar com eventos registrados
depois que a tarefa foi reservada, além do `last_history_sequence` que veio com
ela. A página traz então o novo `last_history_sequence` da execução. Um worker
pode usar esses eventos, e o servidor aceita os comandos que decorrem deles.
Leia as páginas até que `next_history_page_token` seja `null` e confira se não
falta nenhuma sequência.

A próxima tarefa da execução pode então anunciar um resultado que o worker já
usou. Se ela não trouxer nada de novo, encerre-a com
[`WorkflowTaskWaitingForHistory`](#completion-heartbeat-and-fail-requests). Só um
worker registrado para `workflow_task_turns` recebe páginas que terminam onde o
histórico terminava quando a tarefa foi reservada.

### Compressão de histórico {#history-compression}

Para históricos muito grandes, a ponte ou servidor pode comprimir o payload
de eventos para reduzir o tamanho de transferência. A compressão é opcional:
o chamador deve solicitá-la por um parâmetro no estilo `Accept-Encoding`.

Quando a contagem de eventos de uma resposta excede o limite de compressão
(50 eventos), a ponte pode retornar:

- `history_events`: `[]` (array vazio, indicando eventos na chave comprimida)
- `history_events_compressed`: payload comprimido codificado em base64
- `history_events_encoding`: algoritmo usado (`gzip` ou `deflate`)

O chamador descomprime decodificando base64, expandindo com o algoritmo
indicado e decodificando o JSON para recuperar o array original `history_events`.

```php
use Workflow\V2\Support\HistoryPayloadCompression;

// Compress a history payload for transfer (bridge/server side).
$compressed = HistoryPayloadCompression::compress($payload, 'gzip');

// Decompress on the worker side.
$original = HistoryPayloadCompression::decompress($compressed);
```

Se o chamador não solicitar compressão ou a contagem ficar abaixo do limite,
a resposta contém o array padrão não comprimido `history_events`.

### Semântica de long poll {#long-poll-semantics}

Ambas as operações `poll` suportam long poll opcional. Quando o chamador
inclui `timeout_seconds`, a ponte ou servidor mantém a conexão aberta até
essa duração, aguardando uma tarefa correspondente ficar pronta em vez de
retornar imediatamente um resultado vazio.

| Parâmetro | Padrão | Mínimo | Máximo |
|-----------|---------|-----|-----|
| `timeout_seconds` | 30 | 1 | 60 |

O Native Server aceita `timeout_seconds` de 0 a 60. `0` retorna na hora. Sem
o parâmetro, ele espera `DW_WORKER_POLL_TIMEOUT` segundos, 30 por padrão.

Comportamento:

- Se uma tarefa ficar pronta durante a espera, ela retorna imediatamente.
- Se o timeout expirar sem tarefa, a resposta mantém o envelope normal de
  poll e retorna `task: null` com `poll_status: "empty"`.
- O cliente deve repetir imediatamente uma resposta vazia de long poll, a
  menos que esteja encerrando.
- Timeouts HTTP do transporte devem ser maiores que 60 segundos para evitar
  desconexões prematuras.

Toda resposta de poll de worker inclui `poll_status`:

| Valor | Significado |
|------|---------|
| `leased` | O servidor concedeu lease de uma tarefa a este worker. |
| `empty` | Nenhuma tarefa correspondente ficou pronta antes de terminar o poll curto ou timeout de long poll. |
| `throttled` | Limites de admissão impediram a concessão de lease, embora a fila ainda possa ter tarefas prontas. |
| `unavailable` | A fila ou caminho de matching ficou temporariamente indisponível; o worker deve tratar o poll como falha transitória de infraestrutura. |

Decida por `poll_status` antes de supor que um poll vazio significa capacidade
ociosa. `task: null` com `poll_status: "throttled"` é controle de pressão,
não ausência de trabalho.

```php
use Workflow\V2\Support\WorkerProtocolVersion;

$semantics = WorkerProtocolVersion::longPollSemantics();
// ['default_timeout_seconds' => 30, 'min_timeout_seconds' => 1, 'max_timeout_seconds' => 60]

// Clamp a caller-supplied timeout to the valid range.
$clamped = WorkerProtocolVersion::clampLongPollTimeout($userTimeout);
```

### Status da resposta de poll {#poll-response-status}

O servidor mantém um contrato de resposta entre polls de tarefas de workflow,
atividade e consulta:

- `task`: payload da tarefa sob lease ou `null` quando o poll não concedeu trabalho.
- `poll_status`: resultado legível por máquina da tentativa de poll.
- `protocol_version` e `server_capabilities`: campos repetidos do manifesto do protocolo.

Workers devem decidir por `poll_status` antes de presumir algo sobre `task`
específico da rota:

| `poll_status` | Status HTTP típico | Significado |
| --- | --- | --- |
| `leased` | `200` | O servidor concedeu trabalho, e `task` contém o payload. |
| `empty` | `200` | Nenhuma tarefa correspondente ficou pronta antes do retorno. |
| `throttled` | `200` | Limites de admissão retiveram um novo lease nesta tentativa. |
| `unavailable` | `503` ou `200` | O servidor não conseguiu coordenar a fila com segurança e retornou indisponibilidade tipada. |
| `draining` | `409` | A coorte de build id do worker está drenando; o servidor recusa novos leases e retorna `reason: "worker_draining"`. |
| `stale_worker_registration` | `200` | O registro do worker foi substituído, ou o worker ficou tempo demais sem dar sinal. Veja [Heartbeats do worker](#worker-heartbeats). |

### Requisições de conclusão, heartbeat e falha {#completion-heartbeat-and-fail-requests}

Endpoints de workflow `complete`, `heartbeat` e `fail` exigem que o worker
repita dois campos de identidade do lease retornados por poll ou reserva:

| Campo | Tipo | Descrição |
|------|------|-------------|
| `lease_owner` | string | Identidade do worker detentor do lease. Deve corresponder ao `lease_owner` retornado por `poll` ou `claim`. |
| `workflow_task_attempt` | inteiro ≥ 1 | Número da tentativa da tarefa sob lease. Deve corresponder ao `workflow_task_attempt` retornado por `poll` ou `claim`. |

Tentativas antigas ou detentores incorretos são rejeitados antes de aplicar
qualquer comando, para que um worker expirado não confirme comandos de replay
em uma tarefa reservada novamente.

Um `complete` de tarefa de workflow deve levar pelo menos um comando; um array `commands` vazio é recusado com `422`. Quando uma tarefa não tem nada novo a registrar, como a rodada de entrega de um sinal cujo handler não agenda nada ou uma rodada cujas esperas abertas ainda estão todas pendentes, encerre-a com `fail` e `failure.type: "WorkflowTaskWaitingForHistory"`:

```json
{
  "lease_owner": "py-worker-1",
  "workflow_task_attempt": 1,
  "registration_token": "<registration-token>",
  "failure": {
    "message": "No new commands",
    "type": "WorkflowTaskWaitingForHistory"
  }
}
```

O Native Server responde com `outcome: "waiting_for_history"`, registra a entrega que a tarefa trazia (em uma rodada de entrega de sinal, `SignalApplied`) e não tenta a tarefa novamente. A execução aguarda o próximo despertar durável. Qualquer outro tipo de falha tenta novamente a tarefa de workflow com o próximo `workflow_task_attempt`.

Endpoints e corpos de requisição:

- `POST /api/worker/workflow-tasks/{task_id}/complete`: exige `lease_owner`,
  `workflow_task_attempt` e array `commands` não vazio. Veja
  [Tipos de comando](#command-types) para os formatos.
- `POST /api/worker/workflow-tasks/{task_id}/heartbeat`: exige `lease_owner`
  e `workflow_task_attempt`. Retorna expiração renovada do lease e status atual da execução.
- `POST /api/worker/workflow-tasks/{task_id}/fail`: exige `lease_owner`,
  `workflow_task_attempt` e objeto `failure` com `message` obrigatório e
  `type` e `stack_trace` opcionais.

Exemplo de requisição de conclusão:

```json
{
  "lease_owner": "py-worker-1",
  "workflow_task_attempt": 1,
  "commands": [
    { "type": "complete_workflow" }
  ]
}
```

Exemplo de requisição de heartbeat:

```json
{
  "lease_owner": "py-worker-1",
  "workflow_task_attempt": 1
}
```

Exemplo de requisição de falha:

```json
{
  "lease_owner": "py-worker-1",
  "workflow_task_attempt": 1,
  "failure": {
    "message": "Replay mismatch at event 7",
    "type": "DeterminismFailed"
  }
}
```

### Token de registro do lease {#lease-registration-token}

O dono do lease e o número da tentativa são visíveis para outros workers, então não comprovam qual registro detém um lease. O registro do worker retorna um `registration_token`, e a resposta de registro anuncia `server_capabilities.lease_registration_token` com `field: "registration_token"`. Envie esse token como `registration_token` nestas requisições:

- toda requisição de lease: conclusões, falhas e heartbeats de tarefas de workflow, de atividade, de consulta e de validação de atualização;
- a renovação do lease e os relatórios de cancelamento e de escopo de cancelamento;
- o histórico de tarefas de workflow e de continuação;
- o heartbeat da frota (`POST /api/worker/heartbeat`);
- a criação, o heartbeat e o encerramento de sessões de worker.

A partir do Native Server 3.50.0, todo worker deve enviá-lo por padrão (`DW_WORKER_LEASE_CREDENTIAL=required`). Um token ausente ou desatualizado é recusado com `409 lease_credential_mismatch` (sessões de worker: `409 stale_worker_registration`), e nada muda. Um worker que detém um token cancela o registro por `POST /api/worker/registrations/{worker_id}/deregister`. Registrar-se novamente rotaciona o token. Um `worker_id` pertence a um único processo em execução: nunca o compartilhe entre dois processos ativos.

Quando um worker se registra de novo:

- Suas tarefas de workflow voltam à fila imediatamente.
- Uma atividade em execução mantém seu lease. Até o lease terminar, o worker pode informar o resultado da atividade e renová-la com o token que a reservou ou com o novo. Se o lease terminar sem resultado, a [política de novas tentativas](../defining-workflows/activities.md#options) decide.

:::note Server 3.74.0 e anteriores

Registrar-se de novo também devolve à fila as atividades em execução. Elas são então executadas outra vez, seja qual for sua política de novas tentativas.

:::

Os SDKs oficiais enviam o token a partir do Go v0.32.0, PHP 3.49.0, Python 2.42.0 e Rust 5.11.0. Atualize os workers antes do servidor. `DW_WORKER_LEASE_CREDENTIAL=declared` é uma configuração temporária de reversão que exige o token apenas de workers que declaram a capability `lease_registration_token`.

Use o Native Server 3.50.1 ou posterior com workers Rust em namespaces nomeados, e o Rust SDK 5.11.1 ou posterior para atividades com tempo limite de heartbeat. As duas versões corrigem a entrega provisória de atividades aos workers que enviam o token.

### Heartbeats do worker {#worker-heartbeats}

Um worker mantém seu registro ativo com `POST /api/worker/heartbeat`:

```json
{
  "worker_id": "py-worker-1",
  "registration_token": "<registration-token>",
  "process_metrics": {
    "process_id": 4711,
    "host": "orders-7f9c",
    "process_started_at": "2026-12-22T08:00:00Z"
  }
}
```

`process_metrics` é opcional, e o registro também o aceita. Um valor inválido é recusado com `422 invalid_worker_definition`.

| Membro | Tipo | Significado |
| --- | --- | --- |
| `process_id` | inteiro ≥ 0 | Identifica o processo, junto com os dois seguintes. |
| `host` | string de até 255 caracteres | O nome do host ou do pod. |
| `process_started_at` | string de até 64 caracteres | Quando o processo começou. |
| `cpu_percent`, `memory_bytes`, `process_uptime_seconds` | número ≥ 0 | Exibidos aos operadores. |

`GET /api/workers/{workerId}` mostra o que o worker informou por último. A resposta a um heartbeat inclui:

```json
{
  "worker_id": "py-worker-1",
  "acknowledged": true,
  "heartbeat_interval_seconds": 10,
  "stale_after_seconds": 30
}
```

- `heartbeat_interval_seconds`: com que frequência enviar um heartbeat. A resposta ao registro também o traz.
- `stale_after_seconds`: por quanto tempo um worker pode ficar sem dar sinal antes que seu registro fique desatualizado. [`DW_WORKER_STALE_AFTER_SECONDS`](./server-config-reference.md) define o valor.

**Depois de um silêncio.** Um poll que traz o `registration_token` atual conta como heartbeat. Assim, depois de uma interrupção, um worker pode continuar fazendo poll sem se registrar de novo. Um poll sem o token retorna `task: null` com `poll_status: "stale_worker_registration"` até que o worker envie um heartbeat ou se registre de novo.

**Enquanto um poll está aberto:**

| Evento | Poll com `registration_token` | Poll sem ele |
| --- | --- | --- |
| O worker envia um heartbeat. | Continua aberto | Continua aberto |
| Um heartbeat do mesmo `worker_id` indica outro processo em `process_metrics`. | Continua aberto | Termina com `stale_worker_registration` |
| O mesmo `worker_id` se registra de novo. | Termina com `stale_worker_registration` | Termina com `stale_worker_registration` |

Envie o token em todo poll. Quando um poll que o traz termina com `stale_worker_registration`, aquele registro acabou, e o worker precisa se registrar de novo. Um heartbeat recusado com `409 worker_registration_superseded` significa o mesmo, mas nesse caso o worker precisa de um novo `worker_id`.

:::note Server 3.73.0 e anteriores

Um heartbeat sem `process_metrics` encerra os polls abertos do próprio worker, e um registro desatualizado recusa também os polls que trazem o token. Nos dois casos, registre o worker de novo.

:::

### Tipos de comando {#command-types}

Ao concluir uma tarefa de workflow, o worker externo envia uma lista de
comandos tipados. No máximo um comando terminal é permitido por conclusão, e o
Server o aplica depois dos demais. A
[referência de comandos de tarefas de workflow](./workflow-task-commands.md)
descreve os campos, as recusas e o histórico que cada comando registra.

| Tipo | Terminal | Campos obrigatórios | Descrição |
|------|----------|-----------------|-------------|
| `schedule_activity` | não | `activity_type`, `arguments` | Agenda uma tarefa de atividade |
| `start_timer` | não | `delay_seconds` | Agenda um temporizador durável |
| `start_child_workflow` | não | `workflow_type`, `arguments` | Inicia uma execução de workflow filho |
| `open_signal_wait` | não | `signal_name` | Espera por um sinal nomeado, como membro de uma seleção |
| `open_condition_wait` | não | nenhum | Espera por uma condição, opcionalmente com timeout |
| `resolve_condition_wait` | não | `condition_wait_id`, `satisfied` | Registra o resultado de uma espera de condição |
| `cancel_selection_operation` | não | todos os campos | Cancela o membro perdedor de uma seleção |
| `complete_update` | não | `update_id`, `result` | Aplica e conclui uma atualização aceita |
| `fail_update` | não | `update_id`, `message` | Falha uma atualização aceita |
| `record_side_effect` | não | `result` | Registra um resultado determinístico de efeito colateral |
| `record_version_marker` | não | `change_id`, `version`, `min_supported`, `max_supported` | Registra uma decisão de versionamento |
| `record_local_activity` | não | `activity_type`, `outcome`, `attempts` | Informa uma atividade local e suas tentativas |
| `upsert_search_attributes` | não | `attributes` | Insere ou atualiza metadados indexados na execução |
| `upsert_memo` | não | `entries` | Insere ou atualiza entradas de memo não indexadas |
| `signal_external_workflow` | não | `workflow_id`, `signal_name`, `arguments` | Envia um sinal a outro workflow |
| `request_scope_cancellation` | não | `scope_id` | Cancela um escopo de cancelamento |
| `start_service_operation` | não | `endpoint_name`, `service_name`, `operation_name`, `request_payload` | Chama uma operação de serviço |
| `complete_workflow` | sim | `result` | Conclui a execução |
| `fail_workflow` | sim | `message` | Falha a execução |
| `continue_as_new` | sim | nenhum | Fecha a execução e inicia a próxima (`arguments`, `workflow_type` opcionais) |

O Server lista os comandos que aceita em
`server_capabilities.supported_workflow_task_commands`. Grupos paralelos e
seleções são descritos por campos nos comandos membros; veja
[Grupos paralelos](./workflow-task-commands.md#parallel-groups).

`schedule_activity` aceita campos opcionais `queue`, `retry_policy`,
`start_to_close_timeout`, `schedule_to_start_timeout`,
`schedule_to_close_timeout` e `heartbeat_timeout`. `retry_policy` usa
`max_attempts`, `backoff_seconds` e `non_retryable_error_types`.

`max_attempts` conta o total de tentativas, incluindo a primeira. Quando `backoff_seconds` termina, sua última entrada é repetida. Com `max_attempts: 5` e `backoff_seconds: [1, 2]`, os quatro atrasos de nova tentativa são `[1, 2, 2, 2]` segundos. Uma lista vazia, `backoff_seconds: []`, solicita novas tentativas imediatas sem backoff, sujeitas aos limites de tentativas e tempo.

A política é registrada quando a atividade é agendada. Preserve seus atrasos registrados para essa atividade, inclusive no replay com um SDK posterior. Não os recalcule a partir de novos padrões.

`start_child_workflow` aceita `parent_close_policy`, `retry_policy`,
`execution_timeout_seconds` e `run_timeout_seconds` opcionais.
`parent_close_policy` é `abandon`, `request_cancel`, `request_cancellation`
ou `terminate`. `request_cancel` fecha o filho imediatamente;
`request_cancellation` solicita limpeza cooperativa com identidade e prazo
originais do cancelamento. Veja [cancelamento cooperativo](/docs/features/cancel-and-terminate).
A política de novas tentativas do filho usa o mesmo objeto `max_attempts`,
`backoff_seconds` e `non_retryable_error_types` das atividades. Backoff se
aplica após uma execução filha falhar; comandos de início inválidos são erros
de protocolo e não consomem tentativas do filho.

`complete_update` fecha a atualização aceita nomeada por `update_id` depois
de o worker aplicar seu handler. Seu `result` usa o mesmo envelope
`{codec, blob}` de resultados de conclusão de workflow. `fail_update` fecha
a atualização aceita como falha e aceita `exception_class`, `exception_type`
e `non_retryable` opcionais além de `message` obrigatório.

Sinais elegíveis recebem uma rodada de entrega antes do [encerramento](../features/signals.md#what-the-server-records-and-refuses) bem-sucedido. Se um sinal aceito para a execução ainda não teve sua rodada de entrega quando uma conclusão traz um comando terminal, o Native Server adia o encerramento. Por exemplo, um sinal recebido antes da primeira tarefa do worker já está no histórico dessa tarefa como `SignalReceived`, sem `SignalApplied`. O recibo de conclusão ainda informa `outcome: "completed"` e `recorded: true`, mas `run_status` continua aberto (por exemplo, `"waiting"`) e `created_task_ids` nomeia uma nova tarefa de workflow que entrega o sinal, com `resume_source_kind: "workflow_signal"` e `workflow_signal_id` definido. O comando terminal não é registrado no histórico. O worker decide de novo nessa tarefa com o sinal entregue e envia o comando terminal outra vez se ele ainda se aplicar. Leia `run_status`, e não `outcome`, para saber se a execução foi encerrada. `complete_workflow` e `continue_as_new` são adiados dessa forma; `fail_workflow` não.

### Quando um sinal cria uma tarefa de workflow {#signal-delivery-tasks}

O Native Server registra todo sinal aceito como `SignalReceived` na hora. Ele
cria uma tarefa de workflow para entregar o sinal somente quando a execução não
tem nenhuma tarefa de workflow pronta ou sob lease e o sinal pode fazer a
execução avançar. Quando uma tarefa de workflow já está pronta ou sob lease, o
sinal espera essa tarefa terminar, e o Server verifica de novo nesse momento.
Uma tarefa não reivindicada que apenas avalia uma atualização pode ser
substituída pela tarefa de entrega.

Um sinal recebido pode fazer a execução avançar quando qualquer uma destas
condições vale:

1. A execução tem uma espera de condição aberta cujo timeout ainda não
   disparou. Qualquer sinal então se qualifica, para que o worker possa
   avaliar a condição de novo.
2. A execução tem uma espera de sinal aberta para esse nome de sinal, vinda de
   [`open_signal_wait`](./workflow-task-commands.md#open_signal_wait), ou uma
   espera de sinal reservada para esse sinal.
3. O contrato da execução declara o nome do sinal. O contrato é
   `declared_signals` no evento `WorkflowStarted` da execução, tirado de
   `workflow_command_contracts` no registro do worker para o tipo de workflow.
   Uma execução iniciada antes de qualquer worker registrar um contrato adota o
   contrato do primeiro worker cuja conclusão o Server aceitar. Declarar
   consultas ou atualizações sem contratos de handler não afeta quais sinais
   estão declarados.

Um sinal que não atende a nenhuma dessas condições continua recebido e é
aplicado na próxima tarefa de workflow da execução, seja qual for a origem
dela. Os sinais são entregues um de cada vez, o recebido primeiro antes. Uma
atualização aceita é entregue primeiro, a menos que um sinal recebido antes
dela ainda não tenha sido aplicado.

A tarefa de entrega traz `workflow_wait_kind: "signal"`,
`open_wait_id: "signal-application:{signal_id}"`,
`resume_source_kind: "workflow_signal"`, `resume_source_id` e
`workflow_signal_id` definidos com o ID do sinal, `signal_name`,
`workflow_command_id` e, quando o sinal resolve uma espera, `signal_wait_id`.
Sua conclusão registra `SignalApplied` (ou `ConditionWaitSatisfied` quando o
sinal satisfaz uma espera de condição). A partir daí, o evento `SignalReceived`
no histórico do worker traz o membro tardio
[`workflow_sequence`](./history-events.md#late-workflow-sequence). Veja a
[referência de eventos de histórico](./history-events.md#signals) para o
payload de cada evento.

Se um comando de cancelamento ou terminação fechar a execução enquanto uma
tarefa de workflow está sob lease, chamadas `history`, `heartbeat`, `complete`
e `fail` mantêm o envelope do protocolo, mas rejeitam com `reason: "run_closed"`.
A resposta também inclui `can_continue: false`, `cancel_requested: true` e um
`stop_reason` concreto como `run_cancelled` ou `run_terminated`, para distinguir
a observação de cancelamento de erro genérico de lease. A mesma resposta
inclui `run_closed_reason` e `run_closed_at` do registro durável para registrar
o estado exato de fechamento que parou a tarefa.

Respostas de poll de workflow incluem contexto estável de retomada copiado
do payload durável da tarefa:

| Campo | Significado |
|------|---------|
| `workflow_wait_kind` | Espera aplicada pela tarefa: `update`, `signal`, `activity`, `child`, `condition`, `timer` ou `null` para tarefas comuns de replay/início |
| `open_wait_id` | Identidade estável da espera, como `update:{id}` ou `signal-application:{id}` |
| `resume_source_kind` / `resume_source_id` | Origem durável que despertou a tarefa, como `workflow_update`, `workflow_signal`, `activity_execution`, `timer` ou `child_workflow_run` |
| `workflow_update_id` | ID da atualização aceita quando a tarefa aplica uma atualização |
| `workflow_signal_id` | ID do sinal aceito quando a tarefa aplica um sinal |
| `signal_name` / `signal_wait_id` | Destino do sinal e identidade estável da espera quando a tarefa aplica um sinal ou espera por sinal com temporizador |
| `workflow_command_id` | ID do comando do plano de controle que produziu a tarefa, quando disponível |
| `activity_execution_id` / `activity_attempt_id` / `activity_type` | Identificadores da atividade quando a tarefa retoma após uma atividade concluída ou com falha |
| `child_call_id` / `child_workflow_run_id` | Identificadores de espera por filho quando a tarefa resolve um workflow filho |
| `timer_id` / `condition_wait_id` | Identificadores de temporizador puro e condição com temporizador ao retomar após um temporizador |
| `condition_key` / `condition_definition_fingerprint` | Rótulo estável de condição e fingerprint do predicado quando registrados por uma espera de condição com temporizador |
| `workflow_sequence` / `workflow_event_type` | Sequência de histórico e tipo do evento para tarefas de resolução de atividade, filho e temporizador baseadas em eventos |

Campos não aplicáveis são `null`. Workers SDK devem preferir esses campos a
varrer o histórico para correlacionar uma tarefa sob lease a atualização
aceita, sinal, resultado de atividade, resolução de filho ou espera com
temporizador. Retomadas de temporizador puro definem
`workflow_wait_kind: "timer"`, `open_wait_id: "timer:{timer_id}"`,
`resume_source_kind: "timer"` e `timer_id`. Retomadas por sinal definem
`workflow_wait_kind: "signal"` e `signal_name`; tarefas de aplicação de sinal
aceito também definem `workflow_signal_id`, e esperas por sinal com
temporizador definem `signal_wait_id` com o `timer_id` disparado. Retomadas de
timeout de condição definem `workflow_wait_kind: "condition"`,
`condition_wait_id` e, para esperas com chave, `condition_key` e
`condition_definition_fingerprint`.

Retomadas de atividade definem `workflow_wait_kind: "activity"`, `open_wait_id: "activity:{activity_execution_id}"`, `resume_source_kind: "activity_execution"`, `resume_source_id` e `activity_execution_id` com a execução da atividade, `activity_attempt_id` e `activity_type`, além de `workflow_sequence` e `workflow_event_type` (`ActivityCompleted`, `ActivityFailed` ou `ActivityTimedOut`).

### Procurar um sinal antes de abrir uma espera {#signal-before-wait}

O Server oferece cada sinal uma única vez, em sua tarefa de entrega. Se o
workflow não tem nenhuma espera aberta nesse momento, o worker conclui a tarefa
sem comando e precisa guardar o sinal para uma espera posterior. O Server não
conecta um sinal aplicado a uma espera aberta depois. Essa espera ficaria
aberta.

Por isso, antes de enviar `open_signal_wait`, o worker procura um sinal com esse
nome que o workflow ainda não tenha usado. Antes de enviar uma seleção, ele procura
um sinal que um membro aguarda ou que torna verdadeira a condição de um membro:

1. **Em todo o histórico.** `SignalApplied` é registrado quando a tarefa de
   entrega é concluída. O resultado de uma atividade ou de um temporizador que chega
   enquanto essa tarefa está sob lease é registrado antes desse evento. O workflow então continua a partir do
   resultado, e o sinal aparece mais adiante no histórico:

   ```text
   SignalReceived      go
   ActivityScheduled   sequence 1
   ActivityCompleted   sequence 1   the workflow comes to its wait here
   SignalApplied       go           the signal that the wait needs
   ```

2. **Na própria tarefa.** Uma tarefa de entrega informa seu sinal em
   `workflow_signal_id`. O histórico ainda não contém o `SignalApplied` dele.

Se houver um, o workflow o recebe e o worker não envia nenhuma espera. O replay
precisa chegar à mesma decisão a partir do histórico.

Uma seleção tem um terceiro caso: `SignalReceived` está no histórico, mas a
tarefa de entrega do sinal ainda não foi executada. O worker então conclui sua
tarefa sem comando, para que nenhum membro comece. Em seguida vem a tarefa de
entrega, que decide a seleção.

### Abrir uma condição de novo depois de um sinal {#condition-after-signal}

Quando o Server aplica um sinal, ele fecha uma espera de condição aberta: entre
aquelas cujo timeout ainda não disparou, a última que foi aberta. Se essa espera
for membro de um grupo paralelo, as outras esperas de condição do grupo também
são fechadas. Todas as demais esperas de condição continuam abertas, inclusive
uma que perdeu uma seleção.

Depois de um sinal, o worker avalia todas as condições que o workflow aguarda.
Das que ainda são falsas, ele envia `open_condition_wait` apenas para as esperas
que o Server fechou. O Server ignora o comando para uma espera que ainda está
aberta; ele a reconhece pelo
[`condition_wait_occurrence_id`](./workflow-task-commands.md#open_condition_wait).

## Tarefas de consulta {#query-tasks}

Quando uma consulta do plano de controle aponta para um workflow cujo código
pertence a um runtime externo, o servidor independente não pode reproduzi-lo
no processo PHP. Em vez disso, cria uma tarefa efêmera de consulta e aguarda
um worker ativo com capacidade de consulta na fila do workflow. Isso inclui
workers remotos do SDK PHP cujo código de workflow está fora do processo Server.

Consultas são somente leitura. Workers reproduzem o histórico fornecido,
invocam o handler registrado e concluem ou falham a tarefa. Não gravam eventos
duráveis nem repetem a tarefa após o timeout da consulta do chamador no plano de controle.

| Endpoint | Descrição |
|----------|-------------|
| `POST /api/worker/query-tasks/poll` | Faz long poll por consulta na fila registrada do worker |
| `POST /api/worker/query-tasks/{query_task_id}/complete` | Envia o resultado da consulta |
| `POST /api/worker/query-tasks/{query_task_id}/fail` | Rejeita ou falha a consulta |

Requisição de poll:

```json
{
  "worker_id": "py-worker-1",
  "task_queue": "orders"
}
```

Resposta de poll:

```json
{
  "poll_status": "leased",
  "task": {
    "query_task_id": "01J...",
    "query_task_attempt": 1,
    "workflow_id": "order-123",
    "run_id": "01J...",
    "workflow_type": "order-processing",
    "query_name": "status",
    "payload_codec": "avro",
    "workflow_arguments": { "codec": "avro", "blob": "<base64-avro-bytes>" },
    "query_arguments": { "codec": "avro", "blob": "<base64-avro-bytes>" },
    "history_events": [],
    "task_queue": "orders",
    "lease_owner": "py-worker-1",
    "lease_expires_at": "2026-04-18T12:00:00.000000Z"
  },
  "protocol_version": "1.13",
  "server_capabilities": { "query_tasks": true }
}
```

`task` é `null` quando o poll não retorna lease. Use `poll_status` para
distinguir espera vazia normal de limitação ou indisponibilidade temporária.
O worker deve repetir `lease_owner` e `query_task_attempt` na conclusão ou
falha; tentativas antigas e detentores incorretos são rejeitados.

Requisição de conclusão:

```json
{
  "lease_owner": "py-worker-1",
  "query_task_attempt": 1,
  "result": { "status": "ready" },
  "result_envelope": { "codec": "avro", "blob": "<base64-avro-bytes>" }
}
```

Requisição de falha:

```json
{
  "lease_owner": "py-worker-1",
  "query_task_attempt": 1,
  "failure": {
    "reason": "rejected_unknown_query",
    "message": "unknown query 'status'",
    "type": "QueryFailed"
  }
}
```

Use `reason: "rejected_unknown_query"` quando o tipo de workflow não tiver
handler correspondente; o chamador recebe `404`. Quando o contrato da
execução declara consultas (`declared_queries` em `WorkflowStarted`), o Native
Server responde ele mesmo a um nome de consulta não declarado com `404` e
`reason: "rejected_unknown_query"`, e não cria tarefa de consulta. Argumentos
que não correspondem ao contrato de consulta declarado são recusados com `422`
e `reason: "invalid_query_arguments"`. Quando a execução não declara
consultas, toda consulta vai para um worker, que decide. Outras falhas de consulta
no worker devem usar `reason: "query_rejected"` e retornar `409`. Sem worker
ativo que aceite a consulta, o plano de controle retorna
`query_worker_unavailable`; sem resultado antes do timeout configurado,
retorna `query_worker_timeout`.

## Ponte de tarefas de atividade {#activity-task-bridge}

O contrato `ActivityTaskBridge` define como um worker externo interage com tarefas de atividade:

| Operação | Descrição |
|------|-------------|
| `poll` | Encontra tarefas prontas de atividade por fila e compatibilidade |
| `claim` / `claimStatus` | Reserva uma tarefa específica de atividade com lease |
| `complete` | Registra conclusão de atividade com resultado |
| `fail` | Registra falha de atividade com `failure.details` opcional com tag de codec |
| `status` | Verifica liveness e cancelamento sem renovar o lease |
| `heartbeat` | Estende o lease e informa progresso opcional |

Respostas de heartbeat incluem `can_continue` e `cancel_requested`, permitindo
a atividades longas reagir a solicitações de cancelamento. Quando cancelar
ou terminar no nível da execução para uma atividade sob lease, respostas de
heartbeat, conclusão e falha também incluem `run_closed_reason` e `run_closed_at`.

`POST /api/worker/activity-tasks/{task_id}/heartbeat` leva a barreira da tentativa da resposta do poll de atividade, `lease_owner` e `activity_attempt_id`, mais `registration_token` quando o registro retornou um. Os campos do [instantâneo de progresso](../features/heartbeats.md#progress-snapshots) (`message`, `current`, `total`, `unit`, `details`) ficam no nível superior do corpo:

```json
{
  "lease_owner": "worker-1",
  "activity_attempt_id": "01J...",
  "registration_token": "<registration-token>",
  "message": "chunk 2",
  "current": 2,
  "total": 5
}
```

O Native Server 3.69.0 recusa um campo `worker_id` ou um objeto `progress` aninhado com `422` e `reason: "unsupported_request_field"`.

`POST /api/worker/activity-tasks/{task_id}/fail` leva a mesma barreira e coloca
a falha em um objeto `failure`. O Native Server lê apenas `failure`; membros
`message`, `exception_type` ou `non_retryable` no nível superior são ignorados.

```json
{
  "lease_owner": "worker-1",
  "activity_attempt_id": "01J...",
  "registration_token": "<registration-token>",
  "failure": {
    "message": "card declined",
    "type": "CardDeclined",
    "non_retryable": true
  }
}
```

`failure.message` é obrigatório. Os membros opcionais são `type`, `class`,
`code` (inteiro), `stack_trace`, `non_retryable`, `retryable`, `kind`,
`timeout_type` (`schedule_to_start`, `start_to_close`, `schedule_to_close`,
`heartbeat` ou `deadline_exceeded`), `cancelled`, `malformed_output`,
`details` (um envelope `{codec, blob}`), `diagnostics` e
`runtime_diagnostics`. Uma falha recebe novas tentativas conforme a política de
novas tentativas da atividade, a menos que `non_retryable` seja `true` ou que
seu `type` ou `class` esteja em `non_retryable_error_types` da política.

## Codecs de payload {#payload-codecs}

Cada string de bytes de payload que cruza o limite do protocolo recebe uma
tag **`payload_codec`** nomeando o formato do blob. A v2 usa um codec
independente de linguagem: **`avro`**, permitindo que qualquer SDK (Go,
PHP, Python, Rust, TypeScript) codifique e decodifique sem compartilhar runtime
ou chave de aplicação. O servidor anuncia suporte a codecs em
`GET /api/cluster/info`, em **`capabilities.payload_codecs`**.

### O codec `avro` {#the-avro-codec}

`avro` é o codec de valores tipados v2. Todo payload usa o schema recursivo
fixo `durable_workflow.protocol.Value` e frames padrão de objeto único Avro.
Suas variantes nomeadas preservam booleanos, inteiros de 64 bits com sinal,
doubles finitos, bytes, strings UTF-8, listas e mapas com chaves string sem
schemas por workflow ou registro. Veja o
[protocolo Avro Value](/docs/polyglot/avro-value-protocol/).

O Server nativo 3.55.0 e posteriores também podem trocar payloads com um worker
em Avro JSON, o mesmo Value escrito como JSON: `{"codec":"avro-json","value":…}`.
Cada superfície tem uma chave própria, desativada por padrão, e um worker
estrito nunca recebe binário, então não precisa de biblioteca Avro. Veja
[Workers com Avro JSON e workers estritos somente JSON](/docs/polyglot/avro-json-workers/).

### Formato de transmissão: envelope de payload {#wire-format-payload-envelope}

Nos campos que contêm bytes (`arguments`, `result`, `payload` etc.), o
protocolo apresenta o codec junto à string opaca. Respostas de poll têm esta forma:

```json
{
  "task_id": "...",
  "payload_codec": "avro",
  "arguments": {
    "codec": "avro",
    "blob": "<base64-avro-bytes>"
  },
  "history_events": [ ... ]
}
```

O worker lê `payload_codec` e confirma `avro` antes de decodificar. Um valor
desconhecido é erro; o worker não deve tentar detectar ou adivinhar o formato.

Conclusões de atividade enviam `result` no mesmo envelope `{codec, blob}`.
Falhas podem enviar diagnósticos estruturados em `failure.details`; quando
presente, também é um envelope `{codec, blob}`. O servidor guarda o blob
literalmente e registra `details_payload_codec` com o payload durável da
falha, permitindo a workers não PHP preservar diagnósticos sem serialização PHP.

A interface estável de falhas entre linguagens é `activity_type`,
`failure_category`, `exception_type`, `message`, `code`, `non_retryable` e
`details` com tag de codec. Campos de runtime como nomes de classes de exceção,
caminhos de arquivos-fonte, linhas e stack traces são apenas diagnósticos.
SDKs não devem expô-los em seu `exception_payload` padrão; só podem
apresentá-los quando worker ou servidor registrar explicitamente um envelope
`diagnostics` ou `runtime_diagnostics`.

### Iniciar um workflow {#starting-a-workflow}

`POST /api/workflows` aceita `input` em dois formatos:

1. **Array JSON simples**: o servidor adapta cada valor ao schema fixo Avro
   Value. JSON não expressa a variante de bytes; clientes que precisam de
   bytes enviam um envelope Avro explícito.

   ```json
   { "workflow_type": "MyWorkflow", "input": ["hello", 42] }
   ```

2. **Envelope explícito**: para clientes que já possuem bytes pré-codificados:

   ```json
   {
     "workflow_type": "MyWorkflow",
     "input": { "codec": "avro", "blob": "<base64-avro-bytes>" }
   }
   ```

O servidor guarda o blob literalmente e marca a execução com o codec `avro`.

O codec é armazenado em `WorkflowRun` e **se propaga por toda a vida da
execução**: argumentos e resultados de atividades, argumentos de
sinais/atualizações e entradas de workflows filhos são todos codificados em Avro.

## Resolver as pontes {#resolving-the-bridges}

Ambas as pontes são registradas no container Laravel e podem ser resolvidas diretamente:

```php
use Workflow\V2\Contracts\WorkflowTaskBridge;
use Workflow\V2\Contracts\ActivityTaskBridge;

$workflowBridge = app(WorkflowTaskBridge::class);
$activityBridge = app(ActivityTaskBridge::class);
```

## Guias relacionados {#related-guides}

- [Server](./server.md) documenta endpoints do plano de controle e formato de
  implantação que hospedam este protocolo.
- [Interface de execução externa](./external-execution.md) explica os
  contratos de worker, ponte e handler com garantias de atividade construídos
  sobre o protocolo de workers.
- [Workers com Avro JSON e workers estritos somente JSON](./avro-json-workers.md)
  mostra um worker que lê e escreve payloads em Avro JSON, com um exemplo que
  usa só a biblioteca padrão.
