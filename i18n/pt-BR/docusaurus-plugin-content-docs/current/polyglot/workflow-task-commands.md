---
sidebar_position: 6
title: Comandos de tarefas de workflow
description: Todos os comandos que um worker pode enviar ao concluir uma tarefa de workflow no Native Server, com cada campo, seu tipo, as recusas e o histórico que registra.
tags:
  - worker-protocol
  - external-workers
  - polyglot
keywords:
  - comandos de tarefas de workflow
  - referência de comandos do protocolo de workers
  - metadados de grupos paralelos
  - campos de membros de seleção
---

# Comandos de tarefas de workflow {#workflow-task-commands}

Um worker conclui uma tarefa de workflow com
`POST /api/worker/workflow-tasks/{task_id}/complete` e uma lista de comandos.
Esta página descreve, campo a campo, todos os comandos que o Native Server
aceita: o que cada um registra no histórico, o que cria e quando é recusado. A
página [Protocolo de workers](./worker-protocol.md) trata de polling, leases e
do recibo de conclusão. A [referência de eventos de histórico](./history-events.md)
descreve cada evento que esses comandos registram.

O Server em execução lista os comandos que aceita em
`server_capabilities.supported_workflow_task_commands`. Envie apenas comandos
dessa lista.

## Como o Server lê uma conclusão {#how-the-server-reads-a-completion}

O Native Server verifica a conclusão inteira antes de alterar qualquer coisa.
Uma conclusão recusada não registra nada, e a tarefa continua sob lease do
worker, que informa a tarefa com falha pela rota `fail`.

As atividades locais terminadas são mantidas, para que nenhuma seja executada de
novo: se um `409` ou `422` recusa um comando, o Server registra os comandos até a
última atividade local terminada antes dele. Isso encerra o claim. A tarefa é
oferecida de novo imediatamente, e qualquer outra requisição do claim antigo recebe
um `409` e não registra nada.

Se um `422` nomeia apenas campos de `commands`, nenhuma repetição pode torná-los
válidos. O Server então [marca a execução como bloqueada](../monitoring.md#invalid-step) com o
texto da recusa, e a próxima tentativa vem depois de uma pausa crescente.

1. **Regras de campos.** O Server verifica os campos de nível superior e os
   tipos e limites dos campos de cada comando. Uma falha é `422` com
   `reason: "validation_failed"` e um objeto `errors` indexado por campo, por
   exemplo `commands.0.delay_seconds`. Campos inteiros também aceitam uma
   string de dígitos, como `"7"`.
2. **Escopo dos campos.** Um campo que pertence a outro comando é recusado com
   `422`, por exemplo `timeout_seconds` em `schedule_activity` ou
   `retry_policy` em `start_timer`. A mensagem nomeia o comando que o aceita.
3. **Payloads.** Cada campo de payload deve conter um único valor Avro
   completo, como um envelope `{"codec": "avro", "blob": "<base64>"}` sem
   outros membros ou, onde indicado, como o blob base64 puro. Um codec
   diferente de `avro` é `422 unsupported_payload_codec`. Um blob vazio ou
   grande demais (acima de 2 MiB) é `422 invalid_payload_envelope`. Uma
   [referência de payload externo](./server-api-reference.md#external-payload-reference-envelope)
   verificada pode substituir um payload grande.
4. **Cada comando.** Um `type` desconhecido é `422 unsupported_workflow_command`.
   Cada comando então executa suas próprias verificações, descritas abaixo. Um
   membro que um comando não aceita é ignorado, exceto os membros que cada
   seção indica como recusados com `422 unsupported_request_field`.
5. **O lote.** No máximo um comando terminal (`complete_workflow`,
   `fail_workflow` ou `continue_as_new`) pode aparecer, em qualquer posição da
   lista. Dois são `409 invalid_commands`. O Server aplica os demais comandos
   na ordem da lista e o comando terminal por último.

A limpeza de uma execução cancelada pode trazer qualquer comando. Nela,
`continue_as_new` encerra a execução como `cancelled` e não inicia nenhuma nova.

Um cancelamento também pode ser solicitado enquanto um worker processa uma
tarefa sem saber dele. Se a conclusão trouxer então uma etapa que o cancelamento
deve alcançar primeiro, como um grupo paralelo, um workflow filho ou uma espera
que continua aberta, o Server encerra a reivindicação. A resposta é
`409 task_not_leased` com `refused_reason: "cancellation_requested"`, e a tarefa
é oferecida de novo imediatamente, com o cancelamento. O worker descarta a tarefa
e não relata nenhuma falha por ela.
Veja [cancelamento cooperativo](../features/cancel-and-terminate.md).

### Sequências de passos {#step-sequences}

A maioria dos comandos registra um passo, e cada passo recebe a próxima
sequência de passo da execução na ordem da lista: atividades, temporizadores,
filhos, esperas, efeitos colaterais, marcadores de versão, upserts de atributos
de busca e de memo, sinais externos, solicitações de cancelamento de escopo e
chamadas de serviço. O replay associa cada passo
ao histórico pela sua sequência, registrada como `sequence` no evento do passo.
`resolve_condition_wait`, `cancel_selection_operation`, `complete_update` e
`fail_update` não recebem sequência.

### Campos de nível superior {#top-level-fields}

| Campo | Tipo | Obrigatório | Significado |
| --- | --- | --- | --- |
| `lease_owner` | string | sim | O detentor do lease vindo do poll ou do claim. |
| `workflow_task_attempt` | inteiro ≥ 1 | sim | A tentativa vinda do poll ou do claim. |
| `registration_token` | string | quando o registro retornou um | Veja [Token de registro do lease](./worker-protocol.md#lease-registration-token). |
| `commands` | array | sim | Pelo menos um comando, exceto nos casos indicados abaixo. |
| `sticky_cache` | objeto | não | `worker_id`, `workflow_id`, `run_id`, `build_id`, `ttl_seconds` (1 a 3600) e, opcionalmente, `history_last_sequence` e `metrics` (`hit`, `miss`, `eviction`, `forced_cold_replay`). Exige a capacidade `sticky_execution`. |
| `continuation_tail` | objeto | não | `{"version": 1}` pede o final do histórico junto com o recibo. Exige `sticky_cache.history_last_sequence`. |
| `selection_handle` | objeto | não | O estado de espera de um membro de seleção que é um filho ou um grupo de filhos. Veja [Seleções](#selections). |
| `activity_poll`, `workflow_poll` | objeto | não | Um poll levado junto com a conclusão. Suas capacidades são `workflow_task_completion_activity_poll` e `workflow_task_completion_workflow_poll`. |
| `message_stream_cursors`, `message_stream_waits` | array | não | Avanços de cursor e esperas de streams de mensagens. |
| `sdk_behavior_flags` | array de strings | não | Novas [flags de comportamento do SDK](./server-api-reference.md#sdk-behavior-flags) a ativar. |

`commands` só pode ser vazio quando o corpo traz `sdk_behavior_flags`. Caso
contrário, uma lista vazia é recusada com `422`. Uma rodada sem nada a registrar
termina com uma
[falha de espera por histórico](./worker-protocol.md#completion-heartbeat-and-fail-requests).

Enviar o mesmo corpo de novo retorna o primeiro recibo com `recorded: false`
e `reason: "already_completed"`, e não registra nada.

## Resumo dos comandos {#command-summary}

| Comando | Terminal | Registra |
| --- | --- | --- |
| [`schedule_activity`](#schedule_activity) | não | `ActivityScheduled` e uma tarefa de atividade |
| [`start_timer`](#start_timer) | não | `TimerScheduled` e um temporizador |
| [`start_child_workflow`](#start_child_workflow) | não | `ChildWorkflowScheduled` e `ChildRunStarted`, e a execução filha |
| [`open_signal_wait`](#open_signal_wait) | não | `SignalWaitOpened` e seu temporizador de timeout |
| [`open_condition_wait`](#open_condition_wait) | não | `ConditionWaitOpened` e seu temporizador de timeout |
| [`resolve_condition_wait`](#resolve_condition_wait) | não | `ConditionWaitSatisfied`, e `SelectionResolved` em uma seleção |
| [`cancel_selection_operation`](#cancel_selection_operation) | não | `ActivityCancelled` ou `TimerCancelled`, depois `SelectionOperationCancelled` |
| [`complete_update`](#complete_update) | não | `UpdateCompleted` com o resultado |
| [`fail_update`](#fail_update) | não | `UpdateCompleted` com a falha |
| [`record_side_effect`](#record_side_effect) | não | `SideEffectRecorded` |
| [`record_version_marker`](#record_version_marker) | não | `VersionMarkerRecorded` |
| [`record_local_activity`](#record_local_activity) | não | Os eventos `Activity*` da atividade local |
| [`upsert_search_attributes`](#upsert_search_attributes) | não | `SearchAttributesUpserted` |
| [`upsert_memo`](#upsert_memo) | não | `MemoUpserted` |
| [`signal_external_workflow`](#signal_external_workflow) | não | `ExternalSignalRequested`, depois `ExternalSignalDelivered` ou `ExternalSignalFailed` |
| [`request_scope_cancellation`](#request_scope_cancellation) | não | `ScopeCancellationRequested` e `CancellationScopeRequested` |
| [`start_service_operation`](#start_service_operation) | não | `ServiceCallStarted` ou `ServiceCallFailed` |
| [`complete_workflow`](#complete_workflow) | sim | `WorkflowCompleted` |
| [`fail_workflow`](#fail_workflow) | sim | `WorkflowFailed` |
| [`continue_as_new`](#continue_as_new) | sim | `WorkflowContinuedAsNew` e a próxima execução |

## Comandos {#commands}

### `schedule_activity` {#schedule_activity}

Agenda uma atividade. O Server registra `ActivityScheduled` e cria a primeira
tarefa da atividade na fila dela.

| Campo | Tipo | Obrigatório | Significado |
| --- | --- | --- | --- |
| `activity_type` | string, até 191 caracteres | sim | O tipo de atividade que os workers anunciam. |
| `arguments` | envelope de payload ou blob puro | sim | A lista de argumentos da atividade. |
| `queue` | string, até 255 caracteres | não | Fila de tarefas. O padrão é a fila da sessão do worker e, depois, a fila da execução. |
| `connection` | string, até 255 caracteres | não | Nome da conexão. O padrão é o da sessão do worker. |
| `retry_policy` | objeto | não | `max_attempts` (inteiro ≥ 1, conta a primeira tentativa, sem limite quando falta ou é `null`), `backoff_seconds` (até 1000 inteiros ≥ 0, padrão 1, 2, 4 e assim por diante até 100) e `non_retryable_error_types` (até 1000 strings de 1 a 255 caracteres). Outros membros são ignorados. Uma política inválida é `422 invalid_activity_retry_policy`. |
| `start_to_close_timeout` | segundos inteiros ≥ 1 | não | Limite para uma tentativa. |
| `schedule_to_start_timeout` | segundos inteiros ≥ 1 | não | Limite para a espera na fila antes de uma tentativa começar. |
| `schedule_to_close_timeout` | segundos inteiros ≥ 1 | não | Limite para a execução inteira, novas tentativas incluídas. |
| `heartbeat_timeout` | segundos inteiros ≥ 1 | não | Intervalo máximo entre heartbeats. |
| `worker_session` | objeto | não | Fixa as tentativas em uma sessão de worker: `session_id`, `connection`, `queue`, `requirements`, `lease_seconds`, `ttl_seconds`, `max_concurrent_activities`, `create_if_missing`, `allow_reacquire_after_failure`. Veja [Sessões de worker](../features/worker-sessions.md). |
| `cancellation_policy` | `try_cancel`, `wait_cancellation_completed` ou `abandon` | não | Como um workflow que aguarda a atividade trata o cancelamento dela. Exige um claim de um worker cooperativo; caso contrário, `409 activity_cancellation_policy_not_supported`. `abandon` também exige `schedule_to_close_timeout`. |
| `cancellation_scope_id` | string | não | Veja [Participação em escopos de cancelamento](#cancellation-scope-membership). |
| campos de grupo e de seleção | | não | Veja [Grupos paralelos](#parallel-groups) e [Seleções](#selections). |

Os timeouts devem ser aninhados: `heartbeat_timeout` ≤ `start_to_close_timeout` ≤
`schedule_to_close_timeout`, e `schedule_to_start_timeout` ≤
`schedule_to_close_timeout`. Um timeout que não é um inteiro positivo é
`422 invalid_activity_timeout`. `payload_codec` é recusado com
`422 unsupported_request_field`, e `input` com um `422` que nomeia
`arguments`. Atividades pendentes demais na execução são
`409 structural_limit_exceeded`.

### `start_timer` {#start_timer}

Inicia um temporizador durável. O Server registra `TimerScheduled` com o
`timer_id` e o `fire_at` do temporizador. Quando o temporizador dispara, ele
registra `TimerFired` e cria uma tarefa de workflow.

| Campo | Tipo | Obrigatório | Significado |
| --- | --- | --- | --- |
| `delay_seconds` | inteiro ≥ 0 | sim | Atraso. Dentro de uma seleção, deve ser de pelo menos 1. |
| `cancellation_scope_id` | string | não | Veja [Participação em escopos de cancelamento](#cancellation-scope-membership). |
| `cancellation_cleanup` | objeto | com um temporizador de escopo protegido | `scope_id`, `request_id` e `delivery_history_event_id`: a solicitação de escopo e a entrega às quais o temporizador de limpeza pertence. Permitido apenas com `cancellation_scope_id`. Um temporizador que dispararia depois do prazo de limpeza é recusado. |
| campos de grupo e de seleção | | não | Veja [Grupos paralelos](#parallel-groups) e [Seleções](#selections). |

Um atraso negativo, ou grande demais para calcular um horário de disparo, é
`422 invalid_timer_delay`. `cancellation_cleanup` sem
`cancellation_scope_id` é `422 unsupported_request_field`. Temporizadores
pendentes demais são `409 structural_limit_exceeded`.

### `start_child_workflow` {#start_child_workflow}

Inicia uma execução de workflow filho. O Server registra
`ChildWorkflowScheduled` e `ChildRunStarted` no pai, `WorkflowStarted` no
filho, e cria a primeira tarefa de workflow do filho.

| Campo | Tipo | Obrigatório | Significado |
| --- | --- | --- | --- |
| `workflow_type` | string, até 191 caracteres | sim | O tipo de workflow do filho. |
| `arguments` | envelope de payload ou blob puro | sim | A lista de argumentos do filho. |
| `workflow_id` | string segura para URL, até 128 caracteres | não | O ID de workflow do filho. Um ID já em uso é `409 child_workflow_id_unavailable`. |
| `queue` | string, até 191 caracteres | não | A fila de tarefas do filho. O padrão é a do pai. |
| `payload_codec` | `avro` | não | Qualquer outro valor é `422 invalid_child_payload_codec`. |
| `parent_close_policy` | `abandon`, `request_cancellation` ou `terminate` | não | O que acontece com o filho quando o pai é fechado. Padrão `abandon`. |
| `cancellation_policy` | `try_cancel`, `wait_cancellation_completed` ou `abandon` | não | Como o cancelamento do pai chega ao filho. Padrão `abandon`. Os SDKs enviam `try_cancel` se o programa não indica nenhuma política. |
| `retry_policy` | objeto | não | O mesmo formato de `schedule_activity`. As novas tentativas seguem uma execução filha com falha. |
| `execution_timeout_seconds` | inteiro ≥ 1 | não | Limite para a execução inteira do filho. |
| `run_timeout_seconds` | inteiro ≥ 1 | não | Limite para uma execução filha. Não pode exceder `execution_timeout_seconds`. |
| `timeout_cleanup_seconds` | inteiro ≥ 1 | não | A margem de [limpeza de timeout](../features/cancel-and-terminate.md) do próprio filho. |
| `await` | `result` ou `started` | não | `result`, o padrão, dá ao pai sua próxima rodada quando o filho é resolvido. `started` dá a ele uma rodada assim que o início é confirmado. |
| `cancellation_scope_id` | string | não | Veja [Participação em escopos de cancelamento](#cancellation-scope-membership). |
| campos de grupo e de seleção | | não | Veja [Grupos paralelos](#parallel-groups) e [Seleções](#selections). |

`parent_close_policy: "request_cancellation"`, ou uma `cancellation_policy`
diferente de `abandon`, exige um claim de um worker
cooperativo; caso contrário, `409 child_cancellation_policy_not_supported`. Uma
`queue` ou um `workflow_type` inválido é `422 unsupported_child_options`, um
timeout inválido é `422 invalid_child_timeout`, e `await: "started"` dentro de
um grupo paralelo é `422 development_parallel_group_unqualified`. `connection`
é recusado com `422 unsupported_request_field`. Filhos pendentes demais são
`409 structural_limit_exceeded`.

### `open_signal_wait` {#open_signal_wait}

Espera por um sinal nomeado. O Server registra `SignalWaitOpened` com um
`signal_wait_id`. Com um timeout, também registra `TimerScheduled` com
`timer_kind: "signal_timeout"`. Um sinal com esse nome então cria uma tarefa
de workflow; veja [Sinais e atualizações em uma tarefa de workflow](./worker-protocol.md#signal-delivery-tasks).

| Campo | Tipo | Obrigatório | Significado |
| --- | --- | --- | --- |
| `signal_name` | string, até 191 caracteres | sim | O sinal a esperar. |
| `timeout_seconds` | inteiro ≥ 0 | não | Timeout. `0` dispara na hora: `TimerFired` é registrado na mesma conclusão e uma tarefa de workflow vem em seguida. Dentro de uma seleção, deve ser de pelo menos 1. |
| `cancellation_scope_id` | string | não | Veja [Participação em escopos de cancelamento](#cancellation-scope-membership). |
| campos de seleção | | não | Uma espera de sinal pode ser membro de uma seleção, mas não de um grupo paralelo. Veja [Seleções](#selections). |

Se a execução já tiver um sinal recebido e não aplicado com esse nome, a espera
assume a identidade de espera desse sinal, de modo que é resolvida com ele, e
nenhum temporizador de timeout é agendado. Um timeout inválido é
`422 invalid_signal_timeout`.

Um sinal já aplicado não resolve uma nova espera. Antes de enviar este comando,
o worker precisa verificar se o workflow já tem o sinal; veja
[Procurar um sinal antes de abrir uma espera](./worker-protocol.md#signal-before-wait).

### `open_condition_wait` {#open_condition_wait}

Espera até que o código do workflow considere sua condição verdadeira, com um limite
de tempo opcional. O Server registra `ConditionWaitOpened` com um
`condition_wait_id` e, com limite de tempo, `TimerScheduled` com
`timer_kind: "condition_timeout"`.

| Campo | Tipo | Obrigatório | Significado |
| --- | --- | --- | --- |
| `condition_key` | string, até 191 caracteres | não | Um rótulo estável para a condição. |
| `condition_definition_fingerprint` | string, até 191 caracteres | não | Uma impressão digital da definição do predicado. |
| `timeout_seconds` | inteiro ≥ 0 | não | Limite de tempo. Nada o reinicia. Dentro de uma seleção, deve ser pelo menos 1. |
| `cancellation_scope_id` | string | não | Veja [Participação em escopos de cancelamento](#cancellation-scope-membership). |
| campos de grupo e de seleção | | não | Veja [Grupos paralelos](#parallel-groups) e [Seleções](#selections). |

Uma espera abre uma vez e termina uma vez. Em cada tarefa de workflow, o worker
primeiro executa os handlers dos sinais e atualizações do histórico e depois avalia
cada condição que ainda está aberta:

- **Verdadeira:** ele envia [`resolve_condition_wait`](#resolve_condition_wait).
- **Falsa:** ele não envia nada. A espera continua aberta, com seu limite de tempo.

Se a condição já é verdadeira quando o workflow chega a ela, o worker abre a espera e
a resolve na mesma conclusão.

O que é registrado primeiro encerra a espera: sua condição
(`ConditionWaitSatisfied`), seu limite de tempo (`TimerFired` com
`timer_kind: "condition_timeout"`), outro membro da sua seleção
(`SelectionResolved`) ou um cancelamento. Um sinal ou uma atualização que chegou antes
do limite de tempo é avaliado primeiro. Um limite de tempo inválido é
`422 invalid_condition_timeout`.

### `resolve_condition_wait` {#resolve_condition_wait}

Encerra uma espera de condição aberta cuja condição é verdadeira. O comando não recebe
sequência de passo própria.

| Campo | Tipo | Obrigatório | Significado |
| --- | --- | --- | --- |
| `sequence` | inteiro ≥ 1 | sim | A `sequence` do `ConditionWaitOpened` da espera. Se a mesma conclusão abre a espera, é a sequência que ela recebe. |

O Server registra `ConditionWaitSatisfied`, cancela o limite de tempo e decide a
seleção da espera, se ela pertence a uma. O workflow continua na mesma tarefa, e seus
próximos passos vão na mesma conclusão. O Server não cria nenhuma tarefa para o fim de
uma condição.

Se várias condições de uma seleção são verdadeiras, indique a primeira na ordem dos
membros. Se uma delas já é verdadeira quando a seleção começa, abra e resolva somente
essa condição, sem os campos de seleção. Nenhum outro membro começa então.

| Recusa | Significado |
| --- | --- |
| `409 condition_wait_ended` | A espera terminou depois que o worker reivindicou a tarefa. Nada é registrado, e a tarefa é oferecida de novo com o novo histórico. |
| `409 condition_wait_not_open` | A espera não estava aberta no histórico do worker, ou a conclusão a indica duas vezes. |
| `422 invalid_condition_wait_sequence` | O comando não indica nenhuma sequência. |

### `cancel_selection_operation` {#cancel_selection_operation}

Cancela a atividade ou o temporizador perdedor de uma seleção de dois membros
depois que o outro membro venceu. Não recebe sequência de passo. Todos os
campos são obrigatórios, exceto `operation_identity`.

| Campo | Tipo | Significado |
| --- | --- | --- |
| `selection_group_id` | `select-calls:<base>:<size>` | A seleção. |
| `member_key` | string não vazia ou inteiro ≥ 0 | A chave do membro perdedor. |
| `member_index` | `0` ou `1` | O membro perdedor. |
| `member_base_sequence` | inteiro | A primeira sequência da seleção para o membro 0, a última para o membro 1. |
| `member_size` | `1` | |
| `operation_kind` | `activity` ou `timer` | O tipo do perdedor. |
| `operation_identity` | string | O ID de execução da atividade ou o ID do temporizador do perdedor. Omita-o se a mesma conclusão iniciar o perdedor. |

O Server exige um `SelectionResolved` registrado cujo vencedor seja o outro
membro, e um perdedor de um tipo que o vencedor possa cancelar: um temporizador
perde para uma atividade, um filho, um grupo de filhos ou uma espera de
condição, e uma atividade perde para um temporizador. Caso contrário, o comando
é `409 selection_cancellation_member_mismatch`. Um formato inválido é
`422 invalid_selection_cancellation`. Um perdedor ainda aberto é cancelado com
`ActivityCancelled` ou `TimerCancelled`, e depois `SelectionOperationCancelled`
é registrado. Um perdedor que já foi fechado mantém seu resultado, e nada é
registrado.

### `complete_update` {#complete_update}

Responde a uma atualização aplicada e ainda aberta. O Server registra
`UpdateCompleted` com o resultado. Um chamador que espera com
`wait_for: "completed"` recebe o resultado.

| Campo | Tipo | Obrigatório | Significado |
| --- | --- | --- | --- |
| `update_id` | string, até 255 caracteres | sim | O `update_id` do evento `UpdateApplied`. |
| `result` | envelope de payload ou blob simples | sim | O resultado do handler. Uma atualização protegida exige um resultado protegido (`422 protected_update_result_required`). |

Uma conclusão responde a todas as atualizações abertas, antes dos seus outros comandos
e na ordem das atualizações. Depois, o workflow continua na mesma conclusão. Se um
handler cancela um escopo, `request_scope_cancellation` fica logo antes da resposta a
essa atualização e a indica em `update_id`, e a conclusão termina com as respostas.

| Recusa | Significado |
| --- | --- |
| `409 update_not_answered` | Uma atualização aplicada está sem resposta. Somente uma conclusão com `fail_workflow` pode deixar uma aberta. |
| `409 invalid_commands` | A atualização não está aplicada e aberta, ou a conclusão a responde duas vezes. |

Nenhuma das duas registra nada, e o worker mantém sua tarefa. `payload_codec` é
recusado com `422 unsupported_request_field`.

### `fail_update` {#fail_update}

Falha uma atualização aplicada e ainda aberta. O Server registra
`UpdateCompleted` com os campos da falha; não existe um evento de falha
separado.

| Campo | Tipo | Obrigatório | Significado |
| --- | --- | --- | --- |
| `update_id` | string | sim | O `update_id` do evento `UpdateApplied`. |
| `message` | string | sim | A mensagem de falha. |
| `exception_class` | string, até 255 caracteres | não | A classe lançada pelo seu código. |
| `exception_type` | string, até 255 caracteres | não | Um tipo de falha independente de linguagem. |
| `non_retryable` | booleano | não | |

Um formato inválido é `422 invalid_update_failure`. As recusas `409` de
`complete_update` também se aplicam.

### `record_side_effect` {#record_side_effect}

Registra um valor que o código de workflow calculou uma vez, para que o replay
o retorne. O Server registra `SideEffectRecorded` com `result`.

| Campo | Tipo | Obrigatório | Significado |
| --- | --- | --- | --- |
| `result` | envelope de payload ou blob puro | sim | O valor. |
| `payload_codec` | `avro` | não | |
| `workflow_stream` | objeto | não | Uma diretiva de [stream de workflow](./workflow-streams.md) confirmada junto com o efeito colateral. |

Uma diretiva `workflow_stream` tem `operation` (`append`, `close` ou `error`),
`stream_name`, `command_identity`, `command_ordinal` e, conforme a operação,
`items` (até 100, cada um com `payload` ou `payload_reference`,
`payload_codec`, `idempotency_key`, `item_type` e `content_type`),
`max_pending_items` (1 a 10.000), `error_reason` e `retention_seconds`
(1 a 2.592.000). Suas recusas são `422 invalid_workflow_stream_command`,
`429 stream_full`, `409 stream_closed`, `409 stream_errored` e
`404 stream_not_found`.

### `record_version_marker` {#record_version_marker}

Registra uma decisão de versionamento para uma mudança. O Server registra
`VersionMarkerRecorded`.

| Campo | Tipo | Obrigatório | Significado |
| --- | --- | --- | --- |
| `change_id` | string não vazia | sim | A mudança. |
| `version` | inteiro | sim | A versão escolhida. |
| `min_supported` | inteiro | sim | A versão mais antiga que o código suporta. |
| `max_supported` | inteiro | sim | A versão mais nova que o código suporta. |

Uma versão fora do intervalo de `min_supported` a `max_supported`, ou um mínimo
acima do máximo, é `409 invalid_commands`. Um campo que pertence a outro
comando é recusado. Um marcador de um
[patch em etapas](../features/versioning.md#staged-patches) também pode ser recusado com
`409 staged_workflow_patch_already_recorded`,
`staged_workflow_patch_unready` ou `staged_workflow_patch_marker_mismatch`.

### `record_local_activity` {#record_local_activity}

Informa uma atividade local que o worker executou dentro desta tarefa de
workflow, com todas as tentativas. O Server registra o ciclo de vida inteiro da
atividade em um único lote: `ActivityScheduled`, depois, para cada tentativa,
`ActivityStarted`, seus eventos `ActivityHeartbeatRecorded` e, entre
tentativas, `ActivityRetryScheduled`, e então `ActivityCompleted`,
`ActivityFailed`, `ActivityTimedOut` ou `ActivityCancelled`. Cada um traz
`execution_mode: "local"`. Nenhuma tarefa de atividade é criada.

Exige um registro cujo `capability_manifest` liste
`local_activities` com `supported: true`. O
`server_capabilities.local_activities` do Server descreve o formato aceito e
seus limites.

| Campo | Tipo | Obrigatório | Significado |
| --- | --- | --- | --- |
| `activity_type` | string | sim | O tipo de atividade. |
| `outcome` | `completed`, `failed`, `timed_out` ou `cancelled` | sim | O resultado final. |
| `attempts` | array de 1 a 100 relatórios de tentativa | sim | `attempt_number` contíguo a partir de 1. O resultado da última tentativa corresponde a `outcome`; as anteriores são `failed` ou `timed_out`. |
| `arguments` | envelope de payload ou blob puro | não | A lista de argumentos. |
| `result` | envelope de payload ou blob puro | com `completed` | O resultado. |
| `message` | string | exceto com `completed` | A mensagem de falha. |
| `exception_type` | string, até 255 caracteres | não | |
| `non_retryable` | booleano | não, e não com `completed` | |
| `timeout_kind` | `start_to_close`, `schedule_to_close` ou `heartbeat` | com `timed_out` | |
| `failure_details` | envelope Avro | não, apenas com `failed` | Detalhes da falha em linha, registrados em `exception.details`. |
| `retry_policy`, `start_to_close_timeout`, `schedule_to_close_timeout`, `heartbeat_timeout` | como em `schedule_activity` | não | `max_attempts` limita `attempts`; o padrão é 1. |
| `payload_codec` | `avro` | não | |
| `execution_mode` | `local` | não | |
| `cancellation_scope_id` | string | não | Veja [Participação em escopos de cancelamento](#cancellation-scope-membership). |

Um relatório de tentativa tem `attempt_number` e `outcome` e, opcionalmente,
`attempt_id`, `duration_ms`, `message`, `exception_type`, `non_retryable`,
`timeout_kind`, `retry_reason` (`failure`, `timeout` ou `cold_replay`),
`backoff_seconds` e `heartbeats` (cada um com `details` e `elapsed_ms`; no
máximo 1000 no total). Um membro desconhecido
dentro de uma tentativa, de um heartbeat ou de uma política de novas tentativas
é recusado. Campos de grupo paralelo são recusados. Uma capacidade ausente é
`409 worker_capability_not_supported`.

### `upsert_search_attributes` {#upsert_search_attributes}

Define ou remove atributos de busca indexados na execução. O Server registra
`SearchAttributesUpserted` com a alteração e o resultado `merged`.

| Campo | Tipo | Obrigatório | Significado |
| --- | --- | --- | --- |
| `attributes` | objeto | sim | Chave para valor. Um valor `null` remove a chave. As chaves começam com uma letra e contêm letras, dígitos e `_`. |
| `attribute_types` | objeto | não | Chave para `string`, `keyword`, `keyword_list`, `int`, `float`, `bool` ou `datetime`. Cada chave também deve estar em `attributes`. |

Uma execução contém no máximo 100 atributos, somando até 65.536 bytes. O
registro do worker deve listar a capacidade `typed_search_attributes`; caso
contrário, `409 workflow_metadata_capability_not_advertised`. Um valor que não
corresponde ao seu tipo é `422 invalid_commands`.

### `upsert_memo` {#upsert_memo}

Define ou remove entradas de memo não indexadas. O Server registra
`MemoUpserted` com a alteração e o memo `merged`. O Native Server anuncia o
comando, e `server_capabilities.workflow_memo_updates` com seus limites,
apenas onde atualizações de memo estão disponíveis; nos demais casos, é `409
workflow_memo_updates_unavailable`.

| Campo | Tipo | Obrigatório | Significado |
| --- | --- | --- | --- |
| `entries` | envelope Avro | sim | Um mapa não vazio de chave para valor. Um valor `null` remove a chave. As chaves correspondem a `^(?!-?[0-9]+$)[A-Za-z0-9_.:-]{1,64}$`. Um blob puro é recusado. |

Exige a capacidade de worker `memo_upserts`. Um memo contém
no máximo 100 chaves, 10.240 bytes por valor e 65.536 bytes no total. As
recusas são `422 workflow_memo_validation_failed` e
`422 structural_limit_exceeded` com `limit_kind: "memo_size"`.

### `signal_external_workflow` {#signal_external_workflow}

Envia um sinal a outro workflow no mesmo namespace. O Server admite o sinal no
destino na mesma transação, registra `ExternalSignalRequested` e depois
`ExternalSignalDelivered` ou `ExternalSignalFailed`, e dá ao remetente uma
rodada para ler o resultado. Veja
[Sinalizar outro workflow](../features/signals.md#signal-another-workflow).

| Campo | Tipo | Obrigatório | Significado |
| --- | --- | --- | --- |
| `workflow_id` | string, até 191 caracteres | sim | O workflow de destino. |
| `run_id` | string, até 191 caracteres | não | Uma execução de destino específica. |
| `signal_name` | string, até 191 caracteres | sim | O sinal. |
| `arguments` | envelope Avro | sim | A lista de argumentos do sinal. Um blob puro é recusado. |

Um problema no destino é um resultado, não uma recusa: `ExternalSignalFailed`
registra `outcome` `rejected`, `target_not_found` ou `target_closed` com um
`reason`. As recusas de formato são `422`: `invalid_signal_external_target`,
`invalid_signal_name`, `invalid_signal_arguments` e, para qualquer outro
membro, `unsupported_request_field`.

### `request_scope_cancellation` {#request_scope_cancellation}

Cancela um escopo de cancelamento aberto anteriormente na execução. O Server
registra `ScopeCancellationRequested` como o passo e
`CancellationScopeRequested` para o escopo, ou
`CancellationScopeRequestConflicted`. Quando a solicitação é nova e a execução
não tem tarefa de workflow aberta, uma tarefa de workflow vem em seguida com
`resume_source_kind: "cancellation_scope_request"`.

| Campo | Tipo | Obrigatório | Significado |
| --- | --- | --- | --- |
| `scope_id` | string, até 255 caracteres | sim | O escopo, vindo da resposta da rota `open`. |
| `reason` | string, até 1000 caracteres | não | |
| `cleanup_timeout_seconds` | inteiro, 1 a 3600 | não | Orçamento de limpeza. Padrão 30. |
| `update_id` | string | não | A atualização cujo handler pede. Ela precisa estar aplicada e ainda aberta; caso contrário, `409 scope_cancellation_update_not_open`. |

Exige um claim de um worker cooperativo; caso contrário,
`409 cancellation_scope_membership_unavailable` com `unavailable` nomeando o
que falta. `root` é `409 root_scope_requires_run_cancellation`; cancele a
execução em vez disso. Um escopo não aberto antes deste lote é
`409 operation_scope_not_recorded`. Qualquer outro membro é
`422 invalid_scope_cancellation_request`.

### `start_service_operation` {#start_service_operation}

Chama uma [operação de serviço](./service-operations.md). O Server admite a
chamada na mesma conclusão e registra `ServiceCallStarted`, ou
`ServiceCallFailed` quando o limite, o destino ou o handler a recusa. Quando a
chamada é fechada, a execução chamadora registra `ServiceCallCompleted`,
`ServiceCallFailed` ou `ServiceCallCancelled` na mesma sequência.

| Campo | Tipo | Obrigatório | Significado |
| --- | --- | --- | --- |
| `endpoint_name`, `service_name`, `operation_name` | string, até 191 caracteres | sim | A operação. |
| `request_payload` | envelope de payload ou blob puro | sim | A requisição. |
| `namespace` | string | não | O namespace de destino. |
| `caller_namespace` | string | não | Deve ser o namespace da execução. |
| `service_call_id`, `idempotency_key`, `business_key`, `request_payload_reference` | string, até 191 caracteres | não | |
| `target_workflow_instance_id`, `target_workflow_run_id` | string, até 191 caracteres | não | Uma execução de destino específica. |
| `connection`, `queue` | string | não | |
| `duplicate_start_policy` | `reject_duplicate` ou `return_existing_active` | não | |
| `mode_override` | `sync` ou `async` | não | |
| `wait_for` | `accepted` ou `completed` | não | |
| `wait_timeout_seconds` | inteiro, 0 a 60 | não | |
| `labels`, `memo`, `search_attributes`, `metadata` | objeto | não | |

`principal_subject`, `principal_method`, `principal_roles`,
`principal_tenant` e `principal_claims` são recusados; o Server registra o
worker autenticado. Uma chamada sem worker autenticado, ou entre tenants, é
`403 service_operation_forbidden`.

### `complete_workflow` {#complete_workflow}

Conclui a execução. O Server registra `WorkflowCompleted` com o resultado como
`output`, cancela as atividades e os temporizadores abertos da execução, fecha
as atualizações pendentes e aplica as
[políticas de fechamento do pai](../features/cancel-and-terminate.md) aos seus filhos.

| Campo | Tipo | Obrigatório | Significado |
| --- | --- | --- | --- |
| `result` | envelope de payload ou blob puro | sim | O resultado do workflow. |

`payload_codec` é recusado com `422 unsupported_request_field`; o codec é
sempre `avro`. Se um sinal que a execução recebe chegou depois da entrega da
tarefa, o Server adia o fechamento: não registra nada terminal, mantém a
execução aberta e cria outra tarefa. Veja
[Tipos de comando](./worker-protocol.md#command-types). Uma execução com uma
solicitação de cancelamento é fechada como cancelada em vez disso.

### `fail_workflow` {#fail_workflow}

Falha a execução. O Server registra `WorkflowFailed`. Uma execução com uma
solicitação de cancelamento é fechada como cancelada, e uma execução em
[limpeza de timeout](../features/cancel-and-terminate.md) é fechada como expirada por timeout. Um
sinal não entregue não adia esse fechamento.

| Campo | Tipo | Obrigatório | Significado |
| --- | --- | --- | --- |
| `message` | string | sim, a menos que `exception.message` esteja definido | A mensagem de falha. |
| `exception_class` | string, até 255 caracteres | não | A classe lançada pelo seu código. |
| `exception_type` | string | não | Um tipo de falha independente de linguagem. |
| `non_retryable` | booleano | não | |
| `exception` | objeto | não | Uma falha estruturada: `class`, `type`, `message` e outros membros. |
| `failed_step_sequence` | inteiro ≥ 1 | com `failed_activity_execution_id` | O passo de atividade cuja falha não tratada fez a execução falhar. |
| `failed_activity_execution_id` | string | com `failed_step_sequence` | |
| `failure` | objeto | não | `{"interruption": "timeout_cleanup"}` encerra a limpeza de timeout de uma execução. `{"interruption": "cancellation"}` diz que o próprio cancelamento entregue terminou o workflow. Sem isso, uma execução cujo cancelamento foi pedido é encerrada com o motivo `cleanup_failed`. Não o envie se uma etapa da limpeza falhou. |

As recusas são `422 invalid_workflow_failure`,
`422 invalid_activity_failure_identity`,
`422 invalid_workflow_failure_interruption`,
`409 cancellation_interruption_not_active`,
`409 timeout_cleanup_interruption_not_active` e
`409 timeout_cleanup_not_supported`.

### `continue_as_new` {#continue_as_new}

Fecha a execução e inicia a próxima execução do mesmo ID de workflow. O Server
registra `WorkflowContinuedAsNew` na execução que é fechada e `WorkflowStarted`
na seguinte, e transfere o memo, os atributos de busca, os vínculos com filhos
e os sinais não aplicados enviados ao ID do workflow. Veja
[Continue-As-New](../features/continue-as-new.md).

| Campo | Tipo | Obrigatório | Significado |
| --- | --- | --- | --- |
| `arguments` | envelope de payload ou blob puro | não | Os argumentos da próxima execução. Ausente ou `null` mantém os da execução atual. |
| `workflow_type` | string, até 255 caracteres | não | Padrão: o tipo da execução. |
| `queue` | string, até 255 caracteres | não | Padrão: a fila da execução. |
| `target_build` | `inherited` ou `promoted` | não | Exige o protocolo 1.21 e um registro que declare `continue_as_new_target_build`. |

Um sinal não entregue adia esse fechamento da mesma forma que em
`complete_workflow`. As recusas são `422 invalid_target_build`,
`422 unsupported_target_build`, `409 promoted_build_unavailable` (pode ser
repetido), `409 continue_as_new_run_not_current` e
`409 run_sequence_exhausted`. `payload_codec` é recusado com
`422 unsupported_request_field`.

## Grupos paralelos {#parallel-groups}

Um grupo paralelo é um conjunto de comandos folha que o código de workflow
aguarda em conjunto, como `all()` sobre atividades. `schedule_activity`,
`start_timer`, `start_child_workflow` e `open_condition_wait` podem ser
membros de grupos. Estes campos descrevem a participação. Cada um fica no nível
do comando, e `parallel_group_path` os repete como frames, do mais externo para
o mais interno:

| Campo | Tipo | Significado |
| --- | --- | --- |
| `parallel_group_id` | string | `<prefix>:<base>:<size>`, descrito abaixo. |
| `parallel_group_kind` | `activity`, `timer`, `child`, `condition` ou `mixed` | O tipo dos membros, ou `mixed`. |
| `parallel_group_mode` | `all` ou `select` | Padrão `all`. |
| `parallel_group_base_sequence` | inteiro ≥ 1 | A sequência de passo do primeiro membro do grupo. |
| `parallel_group_size` | inteiro, 1 a 1000 | O número de membros. |
| `parallel_group_index` | inteiro, 0 a size − 1 | A posição deste membro. |
| `parallel_group_policy` | `propagate`, `cancel_remaining` ou `settle` | Política de falha opcional de um grupo `all`. |
| `parallel_group_path` | array de frames | Todos os grupos que o envolvem, do mais externo para o mais interno. Cada frame tem os campos acima. |

O prefixo do ID decorre do modo e do tipo: `select-calls` para uma seleção,
`parallel-activities` para atividades, `parallel-children` para filhos,
`parallel-timers` para temporizadores e `parallel-calls` para `mixed` e
`condition`. Por exemplo, três atividades nas sequências 4 a 6 são
`parallel-activities:4:3` com índices de 0 a 2.

O Server recusa um grupo com `422 validation_failed`, a menos que:

- um comando com qualquer campo de grupo tenha os campos de nível do comando
  completos e um `parallel_group_path` não vazio;
- todo frame esteja completo e válido, e o frame mais interno seja igual aos
  campos de nível do comando, política incluída;
- `parallel_group_base_sequence + parallel_group_index` seja a própria
  sequência de passo do membro em todos os frames, e um frame aninhado fique
  dentro do frame pai;
- todos os membros de um novo grupo estejam na mesma conclusão. Uma espera de
  condição reaberta com um ID de ocorrência é a única exceção.

Um membro na sequência errada é `409 parallel_sequence_mismatch`. Outros
problemas de formato são `422 development_parallel_group_unqualified`. Campos
de grupo em qualquer outro comando são recusados.

Todo evento de membro registra os campos de nível do comando e o caminho. Um
grupo `all` dá à execução sua próxima tarefa de workflow quando todos os
membros foram fechados, ou quando um membro falha sob `propagate`. Com
`cancel_remaining`, a primeira falha cancela os irmãos abertos
(`ActivityCancelled`, `TimerCancelled`, `ConditionWaitCancelled`,
`ChildCancellationRequested`). Com `settle`, o grupo espera por todos os
membros, seja qual for o resultado deles. Combinar `cancel_remaining` com
`cancellation_policy: "wait_cancellation_completed"` é
`422 parallel_group_wait_cancellation_unqualified`.

Uma política exige a capacidade `parallel_group_policies` do Server, que lista
as políticas que ele executa, e um registro de worker com a capacidade de
nível superior `parallel_group_policies` e a entrada de manifesto
`{"supported": true, "version": 1, "policies": [...]}`. Uma política que um dos
lados não suporta é `409 parallel_group_policy_not_supported` com
`unsupported_by` definido como `server` ou `worker`.

## Seleções {#selections}

Uma seleção é um grupo no modo `select` com exatamente dois membros: o código
de workflow fica com o que for resolvido primeiro. Seu ID é
`select-calls:<base>:2`. Cada membro também traz:

| Campo | Tipo | Significado |
| --- | --- | --- |
| `selection_member_key` | string não vazia ou inteiro ≥ 0 | A chave do membro. As duas chaves são diferentes. |
| `selection_member_index` | `0` ou `1` | A posição do membro. |
| `selection_member_base_sequence` | inteiro | A primeira sequência de passo do membro, dentro da seleção. |
| `selection_member_size` | inteiro ≥ 1 | A quantidade de passos do membro: 1, ou o tamanho de um grupo de filhos. |
| `selection_member_kind` | `activity`, `child`, `timer`, `signal`, `condition` ou `group` | O tipo do membro. |

Um membro que é um único comando tem `selection_member_size: 1`, um tipo que
corresponde ao comando e um caminho com um frame igual aos seus campos de nível
do comando. Um membro `group` é um grupo `all` de filhos dentro da seleção:
seus campos de nível do comando descrevem o grupo de filhos interno, sem
`selection_member_*`, e seu caminho tem o frame da seleção e o frame do grupo
de filhos. O `parallel_group_kind` da seleção é `mixed`, ou `signal` quando os
dois membros são esperas de sinal. Uma seleção não traz
`parallel_group_policy`.

O Server anuncia os pares de membros que aceita em
`server_capabilities.selection_member_pairs`, uma lista de listas de dois
elementos. O Native Server aceita atividade e temporizador, filho e sinal,
filho e condição, grupo e sinal, grupo e condição, sinal e sinal, filho e
temporizador, grupo e temporizador, e temporizador e condição, em qualquer
ordem. Os dois membros chegam na mesma conclusão, o membro 0 primeiro, e uma
conclusão contém no máximo uma nova seleção. Temporizadores e esperas em uma
seleção precisam de um timeout de pelo menos 1 segundo. Outros formatos são
`422 development_selection_shape_unqualified`, e um membro na sequência errada
é `409 selection_sequence_mismatch`. Uma execução com uma solicitação de
cancelamento recusa novos grupos e seleções.

Quando um membro é fechado primeiro, o Server registra `SelectionResolved` com
`member_key`, `member_index`, `operation_kind`, `operation_identity` e
`outcome` do vencedor, além de `resolution_event_id` e
`resolution_event_type` do evento que decidiu a seleção, e dá à execução sua
próxima tarefa de workflow. Quando um filho ou temporizador é fechado enquanto
um membro de condição ordenado por recebimento ainda está aberto, ele registra
`SelectionCandidateReady` em vez disso, e o worker decide com
[`resolve_condition_wait`](#resolve_condition_wait). Cancele o perdedor com
[`cancel_selection_operation`](#cancel_selection_operation).

`selection_handle` na conclusão informa o estado de espera de um membro que é
um filho ou um grupo de filhos. Ele tem exatamente `selection_group_id`,
`operation_identity`, `member_base_sequence`, `member_size`, `await_position` e
`status` (`waiting` ou `resumed`), e o Server registra `ChildWorkflowAwaited`
com ele. Um handle malformado, um handle `waiting` com um comando terminal ou
um handle `resumed` sem seu registro `waiting` é
`422 invalid_child_selection_await`.

## Participação em escopos de cancelamento {#cancellation-scope-membership}

`cancellation_scope_id` coloca um `schedule_activity`, `start_timer`,
`start_child_workflow`, `open_signal_wait` ou `open_condition_wait` em um
escopo de cancelamento que a execução abriu anteriormente. Sem ele, a operação
pertence ao escopo raiz da execução. O Server anuncia `server_capabilities.cancellation_scopes`.

As recusas são `409` com `recorded: false` e `reason`
`cancellation_scope_membership_unavailable` (com `unavailable` nomeando o
protocolo ou a capacidade que falta), `invalid_cancellation_scope_command` (o
campo em qualquer outro comando), `operation_scope_not_recorded`,
`operation_scope_cancellation_prepared` ou
`operation_cancellation_delivery_reserved`. Um temporizador de limpeza
protegido cujo `cancellation_cleanup` não corresponde à solicitação e à entrega
registradas é `409 cancellation_scope_cleanup_authority_mismatch`.

O ID do escopo é registrado nos eventos do membro: `ActivityScheduled`,
`TimerScheduled`, `ChildWorkflowScheduled`, `ChildRunStarted`,
`SignalWaitOpened` e `ConditionWaitOpened`.

### Rotas de escopos de cancelamento {#cancellation-scope-routes}

Os escopos são abertos, e seu cancelamento entregue, por quatro rotas em
`POST /api/worker/workflow-tasks/{task_id}/cancellation-scopes/`, cada uma com
o `lease_owner`, o `workflow_task_attempt` e o `registration_token` da tarefa.

| Rota | Corpo | Registra |
| --- | --- | --- |
| `open` | `sequence` (a próxima sequência de passo), `parent_scope_id` opcional (padrão `root`) e `shield_parent` (booleano) | `CancellationScopeOpened`. A resposta traz o novo `scope_id`. Repetir a requisição retorna o escopo registrado. |
| `prepare` | `scope_id`, `request_id`, `sequence`, `call_kind` (`activity`, `local_activity`, `timer`, `condition`, `signal`, `child`, `parallel` ou `selection_handle`), e opcionalmente `sequence_span` (padrão 1), `operation_sequence` e `operation_sequence_span` | `CancellationScopeDeliveryPrepared`, com os membros do escopo. |
| `deliver` | Os mesmos campos de `prepare` | `CancellationScopeDelivered` e os cancelamentos dos membros: `ActivityCancelled`, `TimerCancelled`, `SignalWaitCancelled`, `ConditionWaitCancelled`, `ChildCancellationRequested`. Sem uma preparação, é recusada com `cancellation_scope_delivery_not_prepared`. |
| `checkpoint` | Um corpo de conclusão mais `checkpoint_id` (até 255 caracteres) e `start_sequence` | Aplica os comandos sob o mesmo claim, sem encerrá-lo. Aceita `record_local_activity`, e uma espera somente junto com um `resolve_condition_wait`. Comandos terminais, `cancel_selection_operation`, `request_scope_cancellation`, `signal_external_workflow`, `start_service_operation` e `start_child_workflow` com `await: "started"` são recusados. |

Uma entrega que espera uma atividade confirmar sua parada responde com
`cancellation_scope_activity_stop_not_acknowledged` até que o worker da
atividade chame `POST /api/worker/activity-tasks/{task_id}/acknowledge-cancellation`
ou informe seu resultado, ou até que o tempo de limpeza do escopo termine.

**Uma entrega nunca chega tarde demais.** O tempo de limpeza começa com `prepare` e dura
o que diz `cleanup_timeout_seconds` em `CancellationScopeRequested`. Ele não limita nem a
entrega nem as etapas da limpeza. Para saber o fim dele, envie
`accepts_cleanup_ends_at: true` com `prepare` e `deliver`. O fim então é `cleanup_ends_at`
nas duas respostas e em `CancellationScopeDelivered`. Leia-o do evento, para que um replay
encontre o mesmo horário. `authority_deadline_at` não é o fim: é o prazo próprio da
execução, ou um ano se ela não tiver nenhum. Um Server que funciona assim anuncia
`cancellation_scopes.late_delivery`.

## Páginas relacionadas {#related-pages}

- [Protocolo de workers](./worker-protocol.md): polling, leases, conclusão e o
  contexto de retomada em cada tarefa.
- [Referência de eventos de histórico](./history-events.md): todos os tipos de
  evento e seus payloads.
- [OpenAPI do protocolo de workers](/platform-protocol-specs/worker-protocol-api.openapi.yaml):
  os schemas de requisição e resposta legíveis por máquina.
