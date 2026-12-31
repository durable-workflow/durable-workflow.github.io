---
sidebar_position: 7
title: Eventos de histórico
description: Todos os tipos de evento de histórico que o Native Server registra, quando cada um é gravado, os membros de payload que traz e se dá à execução uma tarefa de workflow.
tags:
  - worker-protocol
  - external-workers
  - polyglot
keywords:
  - eventos de histórico de workflow
  - payload de eventos de histórico
  - timestamp recorded_at
  - histórico de replay do worker
---

# Eventos de histórico {#history-events}

O histórico de uma execução é uma lista ordenada de eventos. Os workers fazem o
replay dele a cada tarefa de workflow, e o plano de controle o fornece a
operadores e ferramentas. Esta página lista todos os tipos de evento que o
Native Server registra, quando cada um é gravado, os membros de payload que
traz e se dá à execução uma tarefa de workflow. A
[referência de comandos de tarefas de workflow](./workflow-task-commands.md)
informa qual comando registra quais eventos.

Os membros de payload aparecem como o Native os grava. Um membro marcado como
opcional é omitido quando não tem valor. Novos membros podem ser acrescentados
a qualquer payload, então um replayer deve ignorar os membros que não conhece.

## Tipos de evento que um worker não conhece {#unknown-event-types}

Um Server mais novo pode registrar um tipo de evento que um worker ainda não
conhece. O worker ignora esse evento e escreve uma linha de log por tipo.

Há uma exceção. Se o payload tiver um destes membros, o evento pertence a um
passo, a um escopo ou a uma espera do workflow:
`sequence`, `workflow_sequence`, `operation_sequence`, `turn_sequence`,
`activity_execution_id`, `child_call_id`, `condition_wait_id`, `scope_id`,
`selection_group_id`, `service_call_id`, `signal_wait_id` ou `timer_id`.
Ignorá-lo poderia mudar o que o workflow faz, então o worker faz a tarefa de
workflow falhar. O Server a oferece de novo, e um worker que conhece o tipo
pode assumi-la.

## Envelopes de eventos {#event-envelopes}

O mesmo evento armazenado chega a um leitor em um de dois envelopes.

**Histórico do worker.** Os polls de tarefas de workflow trazem
`history_events`, e `POST /api/worker/workflow-tasks/{task_id}/history`
fornece as páginas seguintes. Cada evento é:

| Membro | Tipo | Significado |
| --- | --- | --- |
| `id` | string | O ID do evento. |
| `sequence` | inteiro | A posição do evento no histórico da execução, a partir de 1. |
| `event_type` | string | Um dos tipos desta página. |
| `payload` | objeto | Os membros do evento. |
| `recorded_at` | string ou null | Horário RFC 3339 com microssegundos, como `2026-12-20T10:15:30.123456Z`. Null para um evento importado sem horário. |
| `workflow_task_id` | string ou null | A tarefa sob a qual o evento foi registrado. |
| `workflow_command_id` | string ou null | O comando (início, sinal, atualização, cancelamento e assim por diante) ao qual o evento pertence. |
| `namespace` | string | O namespace da execução. |

No histórico do worker, os valores de payload (`arguments`, `result`,
`output`, `value`, `command.payload`, `activity.arguments`, `activity.result` e
`exception.details`) são sempre
[envelopes de payload](./avro-value-protocol.md), `{"codec": "avro", "blob": ...}`,
ou [referências de payload externo](./server-api-reference.md#external-payload-reference-envelope).

**Histórico do plano de controle.** `GET /api/workflows/{workflow_id}/runs/{run_id}/history`
responde `{workflow_id, run_id, events, next_page_token}`, e cada evento é:

| Membro | Tipo | Significado |
| --- | --- | --- |
| `sequence` | inteiro | A posição do evento. |
| `event_type` | string | O tipo do evento. |
| `timestamp` | string ou null | O mesmo horário que o histórico do worker chama de `recorded_at`. |
| `principal` | objeto ou null | `{type, id, label}` do chamador cujo comando o evento registra. |
| `payload` | objeto | Os membros do evento. |

O histórico do plano de controle não tem `id`, `workflow_task_id`,
`workflow_command_id` nem `namespace`. Para obter a
próxima página, envie o `next_page_token` da resposta como parâmetro de consulta
com o mesmo nome.

**Histórico de agendamentos.** Os eventos do ciclo de vida de agendamentos não
estão no histórico de nenhuma execução.
`GET /api/schedules/{schedule_id}/history` os fornece como
`{schedule_id, namespace, events, next_cursor, has_more}`, cada evento com
`id, sequence, event_type, payload, workflow_instance_id, workflow_run_id,
recorded_at`. `ScheduleTriggered` é gravado nos dois: no histórico do
agendamento e no histórico da execução que ele iniciou.

### Snapshots {#snapshots}

Alguns payloads também trazem snapshots, que os leitores usam para exibição. O
replay não precisa deles.

- `task`: a tarefa de workflow, de atividade ou de temporizador sob a qual o
  evento foi registrado, com `id`, `type`, `status`, `attempt_count`,
  `repair_count`, `queue`, `connection` e, quando definidos, os horários de
  lease e de despacho.
- `command`: o comando do plano de controle que o evento registra, com `id`,
  `sequence`, `type`, `status`, `outcome`, o envelope `payload` quando o
  comando trouxe entrada, e os membros `principal_*`, `request_*` e
  `correlation_id` do chamador.

### O membro tardio `workflow_sequence` {#late-workflow-sequence}

No histórico do worker, um evento `SignalReceived` cujo sinal já foi aplicado
traz mais um membro de payload, `workflow_sequence`: a sequência do evento
`SignalApplied` que o aplicou. O membro aparece
assim que o histórico que um worker lê contém essa aplicação, e nunca muda
depois disso. O evento armazenado em si nunca muda, então o histórico do plano
de controle e a exportação de histórico o mostram sem o membro. Um worker que
compara um `SignalReceived` em cache com uma página nova trata as duas formas
como um único evento. Veja
[Histórico paginado](./worker-protocol.md#paginated-history).

### Tarefas de workflow {#wakes}

"Dá à execução uma tarefa de workflow", abaixo, significa que o Server cria uma
tarefa de workflow para a execução ou se junta a uma tarefa pronta já
existente. Eventos gravados enquanto uma tarefa de workflow é concluída fazem
parte dessa rodada e não geram tarefa própria.

Dentro de um [grupo paralelo](./workflow-task-commands.md#parallel-groups)
`all`, o evento de fechamento de um membro só gera uma tarefa quando o grupo é
decidido. O evento de um membro traz os campos de grupo `parallel_group_id`,
`parallel_group_kind`, `parallel_group_mode`,
`parallel_group_base_sequence`, `parallel_group_size`,
`parallel_group_index`, `parallel_group_path` e, quando definidos,
`parallel_group_policy` e os campos `selection_member_*`. Abaixo, eles são
chamados de campos de grupo.

## Início e fechamento {#start-and-close}

### `StartAccepted` {#startaccepted}

Gravado quando uma requisição de início é aceita: uma nova execução começa, um
início `use_existing` retorna a execução ativa ou uma execução passa por
redrive.

Payload: `workflow_instance_id`, `workflow_run_id`, `workflow_type`,
`workflow_class`, `workflow_command_id`, `memo`, `business_key`,
`visibility_labels`, `search_attributes` e `outcome` (`started_new`,
`returned_existing_active` ou `redriven`). Uma execução retornada também tem
`rejection_reason: null`. Não gera tarefa de workflow própria.

### `StartRejected` {#startrejected}

Gravado na execução existente quando um início com o mesmo ID de workflow é
recusado como duplicado.

Payload: os membros de `StartAccepted` com `outcome: "rejected_duplicate"` e
`rejection_reason: "instance_already_started"`.

Não gera tarefa de workflow.

`StartRejected` e um segundo `StartAccepted` não são passos, e o replay ignora
os dois. Eles podem aparecer em qualquer ponto do histórico de uma execução
aberta, inclusive entre os eventos de um mesmo passo. Um início recusado
depois que a execução foi fechada acrescenta um `StartRejected` depois do
evento de fechamento.

### `WorkflowStarted` {#workflowstarted}

Gravado como o primeiro evento de uma execução, junto com sua primeira tarefa
de workflow.

Payload: `workflow_instance_id`, `workflow_run_id`, `workflow_type`,
`workflow_class`, `workflow_command_id` e, quando definidos, `memo`,
`business_key`, `search_attributes`, `visibility_labels`, `compatibility`,
`execution_timeout_seconds`, `run_timeout_seconds`, `execution_deadline_at`,
`run_deadline_at`, `workflow_timeout_limits`, `timeout_cleanup`
(`{allowance_seconds, work_deadlines}`) e
`workflow_definition_fingerprint`.

Quando os workers da execução registraram um contrato de comandos, o contrato
da execução é registrado aqui: `declared_signals`,
`declared_signal_contracts`, `declared_queries`, `declared_query_contracts`,
`declared_updates`, `declared_update_contracts`,
`declared_update_validators`, `declared_entry_method`, `declared_entry_mode` e
`declared_entry_declaring_class`. Veja
[Sinais e atualizações em uma tarefa de workflow](./worker-protocol.md#signal-delivery-tasks).

Uma execução filha acrescenta `parent_workflow_instance_id`,
`parent_workflow_run_id`, `parent_sequence`, `workflow_link_id`,
`child_call_id`, `retry_policy` e `timeout_policy`; um filho repetido
acrescenta `retry_attempt` e `retry_of_child_workflow_run_id`. Uma execução
continuada acrescenta `continued_from_run_id`, `workflow_link_id` e
`build_transition` opcional. Uma execução que passou por redrive acrescenta
`continued_from_run_id`, `resume_step_sequence`, `recovery_kind: "redrive"` e
`replayed_started_at`.

### `WorkflowCompleted` {#workflowcompleted}

Gravado por [`complete_workflow`](./workflow-task-commands.md#complete_workflow).
Fecha a execução.

Payload: `output` (envelope), `payload_codec: "avro"` e `command` com
`type: "complete_workflow"`, `source: "worker_protocol"` e o principal do
worker.

Se o cancelamento da execução [chegou tarde demais](../features/cancel-and-terminate.md#status-and-history),
`cancellation_too_late` tem o `request_id`, o `requested_at` e o `reason` dele.

### `WorkflowFailed` {#workflowfailed}

Gravado por [`fail_workflow`](./workflow-task-commands.md#fail_workflow).
Fecha a execução.

Payload: `failure_id`, `source_kind: "workflow_run"`, `source_id`,
`failure_category`, `non_retryable`, `exception_type`, `exception_class`,
`message`, `exception` e a atribuição ao worker `command` com
`type: "fail_workflow"`. Opcional: `failed_step_sequence` com
`failed_step_kind: "activity"`.

Se o cancelamento da execução [chegou tarde demais](../features/cancel-and-terminate.md#status-and-history),
`cancellation_too_late` tem o `request_id`, o `requested_at` e o `reason` dele.

### `WorkflowContinuedAsNew` {#workflowcontinuedasnew}

Gravado por [`continue_as_new`](./workflow-task-commands.md#continue_as_new).
Fecha a execução; a próxima execução começa com seu próprio `WorkflowStarted`.

Payload: `sequence`, `continued_to_run_id`, `continued_to_run_number`,
`workflow_link_id`, `closed_reason: "continued"` e `build_transition`
opcional.

### `WorkflowTimedOut` {#workflowtimedout}

Gravado quando o prazo de execução total ou da execução atual passa: na
próxima chamada de worker da execução após o prazo, pela varredura em segundo
plano para execuções com [limpeza de timeout](../features/cancel-and-terminate.md) ou quando a
limpeza de timeout termina. Fecha a execução.

Payload: `failure_id`, `timeout_kind` (`execution_timeout` ou
`run_timeout`), `failure_category: "timeout"`, `message`, `exception_type: "workflow_timed_out"`,
`execution_deadline_at`, `run_deadline_at` e, opcionalmente,
`timeout_cleanup` e `cancellation_cleanup`.

### `WorkflowTimeoutCleanupStarted` {#workflowtimeoutcleanupstarted}

Gravado quando uma execução com margem de limpeza de timeout atinge seu prazo
de trabalho. A execução recebe uma solicitação de cancelamento e tempo de
limpeza em vez de ser fechada na hora.

Payload: `workflow_command_id`, `timeout_kind`, `work_deadline_at`,
`cleanup_deadline_at`, `hard_deadline_at` e `detected_at`.

### `CancelRequested` {#cancelrequested}

Gravado quando uma execução cancelada não tem nada para limpar: nenhum worker a
pegou ainda, ou ela é uma atividade iniciada sozinha. `WorkflowCancelled` vem logo
em seguida.

Payload: `workflow_command_id`, `workflow_instance_id`, `workflow_run_id`,
`command_type: "cancel"` e `reason` opcional.

### `WorkflowCancelled` {#workflowcancelled}

Gravado quando a execução é fechada como cancelada: logo depois de
`CancelRequested` ou quando a limpeza termina. Fecha a
execução.

Payload: `workflow_instance_id`, `workflow_run_id`, `failure_id`,
`failure_category`, `closed_reason`, `exception_type: "workflow_cancelled"`,
`message` e `reason` opcional. `closed_reason` é `cancelled`,
`cleanup_timed_out` quando o limite de tempo acabou, ou `cleanup_failed` quando a
limpeza terminou com um erro. Um fechamento depois de uma limpeza acrescenta
`cancellation_cleanup` com `request_id`, `outcome` (`completed`,
`deadline_expired`, `failed`, `not_delivered` ou `unavailable`),
`cleanup_deadline_at`, `delivery_history_event_id`, `delivery_sequence` e
`finished_at`. Com o resultado `failed`, ele também traz `failure`, com `type` e
`message` do erro e, se uma atividade o causou, `activity_execution_id`,
`activity_type` e `sequence`.

### `TerminateRequested` {#terminaterequested}

Gravado por `POST /api/workflows/{workflow_id}/terminate` ou pela política de
fechamento do pai `terminate`. `WorkflowTerminated` vem logo em seguida.

Payload: `workflow_command_id`, `workflow_instance_id`, `workflow_run_id`,
`command_type: "terminate"` e `reason` opcional.

### `WorkflowTerminated` {#workflowterminated}

Gravado logo depois de `TerminateRequested`. Fecha a execução sem limpeza.

Payload: `workflow_instance_id`, `workflow_run_id`, `failure_id`,
`failure_category`, `closed_reason: "terminated"`, `exception_type: "workflow_terminated"`,
`message` e `reason` opcional.

### `ArchiveRequested` {#archiverequested}

Gravado por `POST /api/workflows/{workflow_id}/runs/{run_id}/archive` em uma
execução fechada.

Payload: `workflow_command_id`, `workflow_instance_id`, `workflow_run_id`,
`command_type: "archive"`, `outcome` (`archived` ou `archive_not_needed`) e
`reason` opcional.

### `WorkflowArchived` {#workflowarchived}

Gravado depois de `ArchiveRequested` quando a execução ainda não estava
arquivada.

Payload: `workflow_instance_id`, `workflow_run_id`, `archive_command_id` e
`reason` opcional.

### `RepairRequested` {#repairrequested}

Gravado por uma requisição de reparo ou quando um worker é desligado e sua
tarefa sob lease é reparada.

Payload: `workflow_command_id`, `workflow_instance_id`, `workflow_run_id`,
`command_type: "repair"`, `outcome` (`repair_dispatched` ou
`repair_not_needed`), `liveness_state`, `wait_kind`, `task_id` e
`task_type`.

## Cancelamento cooperativo {#cooperative-cancellation}

Veja [Cancelamento cooperativo](../features/cancel-and-terminate.md).

### `CooperativeCancellationRequested` {#cooperativecancellationrequested}

Gravado por `POST /api/workflows/{workflow_id}/cancel`, pelo cancelamento ou
fechamento de um pai que chega a um filho, por um agendamento com `cancel_other` ou quando a limpeza de timeout
começa. Dá à execução uma tarefa de workflow.

Payload: `workflow_command_id`, `workflow_instance_id`, `workflow_run_id`,
`command_type: "request_cancellation"`, `cleanup_deadline_at`, `reason`
opcional e `cancellation`: o contexto do cancelamento, com `schema`,
`request_id`, `root_request_id`, `root_workflow_instance_id`,
`root_workflow_run_id`, `parent_request_id`, `reason`, `requester`,
`source`, `requested_at`, `cleanup_deadline_at`, `lineage` e, para um
timeout, `cause`.

### `CooperativeCancellationDelivered` {#cooperativecancellationdelivered}

Gravado por `POST /api/worker/workflow-tasks/{task_id}/deliver-cancellation`,
quando o worker entrega o cancelamento a uma operação aguardada, ou onde o erro de um escopo
cancelado sai do escopo mais externo (`call_kind: "cancellation_scope"`).

Payload: `workflow_command_id`, `workflow_run_id`, `sequence`, `call_kind`,
`cancellation` e, opcionalmente, `sequence_span`, `operation_sequence` e
`operation_sequence_span`.

### `ParentCloseCancellationRequested` {#parentclosecancellationrequested}

Gravado uma única vez em um pai que está sendo fechado sem solicitação de
cancelamento própria, antes de ele aplicar políticas de fechamento do pai
`request_cancellation`.

Payload: `parent_terminal_history_event_id`, `parent_terminal_event_type` e
`cancellation` com `source: "parent_close_policy"`.

### `ParentClosePolicyApplied` {#parentclosepolicyapplied}

Gravado em um pai que foi fechado por conclusão, falha, cancelamento,
terminação ou timeout, uma vez para cada filho aberto cuja política de
fechamento do pai foi aplicada. Continue-as-new não aplica nenhuma política.

Payload: `child_instance_id`, `child_run_id`, `policy` e `reason`. Com
`request_cancellation`, também `request_id` e `cancellation`.

### `ParentClosePolicyFailed` {#parentclosepolicyfailed}

Gravado em vez de `ParentClosePolicyApplied` quando a política não pôde ser
aplicada.

Payload: `child_instance_id`, `child_run_id`, `policy`, `reason` e `error`.
Com `request_cancellation`, também `request_id`, `request_diagnostics` e
`cancellation: null`.

## Escopos de cancelamento {#cancellation-scopes}

Veja [Rotas de escopos de cancelamento](./workflow-task-commands.md#cancellation-scope-routes).
O `schema` de cada payload nomeia sua versão.

### `CancellationScopeOpened` {#cancellationscopeopened}

Gravado pela rota `cancellation-scopes/open`. Uma requisição repetida não
registra nada.

Payload: `schema: "durable-workflow.cancellation-scope/v1"`,
`workflow_run_id`, `sequence`, `scope_id`, `parent_scope_id` (`root` por
padrão) e `shield_parent`.

### `ScopeCancellationRequested` {#scopecancellationrequested}

Gravado por
[`request_scope_cancellation`](./workflow-task-commands.md#request_scope_cancellation)
como o passo do comando.

Payload: `schema: "durable-workflow.scope-cancellation-request/v1"`,
`workflow_run_id`, `sequence`, `scope_id`, `request_outcome` (`accepted` ou
`existing`), `request_id`, `request_history_event_id`, `reason`,
`cleanup_timeout_seconds` e, se o handler de uma atualização pediu,
`update_id`. Uma solicitação `accepted` dá à execução uma tarefa
de workflow quando ela não tem nenhuma aberta.

### `CancellationScopeRequested` {#cancellationscoperequested}

Gravado para cada escopo que um cancelamento alcança: o escopo que um
`request_scope_cancellation` nomeia, os escopos não protegidos dentro de um
escopo em preparação, os escopos dentro da raiz quando a execução recebe uma
solicitação de cancelamento cooperativo e os escopos alcançados pela limpeza
de timeout.

Payload: `schema: "durable-workflow.cancellation-scope-request/v1"`,
`workflow_run_id`, `scope_id`, `parent_scope_id` (null para uma solicitação
direta), `request_id`, `cancellation` e, se o workflow cancelou este escopo ou
um que o contém, `cleanup_timeout_seconds`. Dá à execução uma tarefa de workflow
com `resume_source_kind: "cancellation_scope_request"` quando ela não tem
nenhuma pronta ou sob lease.

### `CancellationScopeRequestConflicted` {#cancellationscoperequestconflicted}

Gravado quando um escopo que já tem uma solicitação de cancelamento herda outra
de uma solicitação raiz diferente. A primeira solicitação continua valendo.

Payload: `schema`, `workflow_run_id`, `scope_id`, `parent_scope_id`,
`reason: "cancellation_root_conflict"`, `accepted_cancellation` e
`incoming_cancellation`.

### `CancellationScopeDeliveryPrepared` {#cancellationscopedeliveryprepared}

Gravado pela rota `cancellation-scopes/prepare`. Fixa os membros que a entrega
vai cancelar.

Payload: `schema: "durable-workflow.cancellation-scope-preparation/v5"`,
`workflow_run_id`, `scope_id`, `request_id`, `cancellation`, `sequence`,
`call_kind`, `sequence_span`, `operation_sequence`,
`operation_sequence_span`, `authority_deadline_at`, `cleanup_ends_at` se o
worker [pediu](./workflow-task-commands.md#cancellation-scope-routes), e as listas de membros
`activity_members`, `timer_members`, `wait_members`, `child_members` e
`descendant_members`.

### `CancellationScopeDelivered` {#cancellationscopedelivered}

Gravado pela rota `cancellation-scopes/deliver`, depois dos eventos de
cancelamento dos membros.

Payload: os membros da preparação sem as listas de membros, com
`schema: "durable-workflow.cancellation-scope-delivery/v1"` e
`preparation_history_event_id`.

## Atividades {#activities}

Os eventos de atividade compartilham um payload de atividade:
`activity_execution_id`, `activity_type`, `activity_class`, `sequence` e um
objeto `activity` com `id`, `idempotency_key`, `sequence`, `type`, `class`,
`activity_type`, `status`, `attempt_count`, `attempt_id`, `queue`,
`payload_codec`, `closed_at`, `exception`, `local_activity` e, quando
definidos, `arguments`, `retry_policy`, `cancellation_policy`,
`cancellation_scope_id`, `worker_session`, `started_at`, `last_heartbeat_at` e
os prazos. Os campos de grupo são acrescentados para um membro de grupo. Os
eventos de
[`record_local_activity`](./workflow-task-commands.md#record_local_activity)
também trazem `execution_mode: "local"`, `local_activity: true` e
`workflow_task_id`.

### `ActivityScheduled` {#activityscheduled}

Gravado por
[`schedule_activity`](./workflow-task-commands.md#schedule_activity), pelo
início de uma atividade independente e para uma atividade local. Cria uma
tarefa de atividade, não uma tarefa de workflow.

Payload: o payload de atividade e, opcionalmente,
`grouped_workflow_turn_inputs_required: true`.

### `ActivityStarted` {#activitystarted}

Gravado quando uma tentativa começa: um poll de atividade a coloca sob lease ou
a rota `admit` a admite.

Payload: o payload de atividade com `status: "running"`, mais
`activity_attempt_id` e `attempt_number`.

### `ActivityHeartbeatRecorded` {#activityheartbeatrecorded}

Gravado para cada heartbeat de atividade aceito. Um heartbeat recusado não
registra nada.

Payload: o payload de atividade, `activity_attempt_id`, `attempt_number`,
`heartbeat_at`, `lease_expires_at`, `progress` (`message`, `unit`,
`current`, `total` e `details`, todos opcionais) e `activity_attempt`
(`id`, `attempt_number`, `status`, `task_id`, `lease_owner`,
`last_heartbeat_at`, `lease_expires_at`, `started_at`).

### `ActivityRetryScheduled` {#activityretryscheduled}

Gravado quando uma tentativa falha ou expira por timeout e a política de novas
tentativas permite outra. Uma nova tentativa de uma atividade comum cria uma
nova tarefa de atividade, não uma tarefa de workflow.

O histórico guarda as dez primeiras tentativas de uma atividade e a última. O último
`ActivityStarted` indica as tentativas entre elas em `attempts_not_recorded` (`first`,
`last`), e o evento que encerra a atividade traz o último erro em `last_failure` (`attempt`,
`kind`, `type`, `message`, `at`).

Payload: o payload de atividade, `activity_attempt_id`, `retry_task_id`,
`retry_of_task_id`, `retry_available_at`, `retry_backoff_seconds`,
`retry_after_attempt_id`, `retry_after_attempt`, `max_attempts`,
`retry_policy`, `exception_type`, `exception_class`, `message`, `code`,
`exception` e `activity_attempt`. Um timeout acrescenta `timeout_kind`; um
lease perdido acrescenta `failure_reason`, `lease_expires_at`, `lease_owner` e
`retry_reason`.

### `ActivityCompleted` {#activitycompleted}

Gravado quando um worker de atividade informa um resultado ou uma atividade
local é concluída. Dá à execução uma tarefa de workflow.

Payload: o payload de atividade com `status: "completed"`,
`activity_attempt_id`, `attempt_number`, `result` (envelope) e
`payload_codec: "avro"`.

### `ActivityFailed` {#activityfailed}

Gravado quando uma tentativa falha e nenhuma nova tentativa vem em seguida: uma
falha não repetível, a última tentativa, um resultado acima de um limite
estrutural ou um lease perdido. Dá à execução uma tarefa de workflow.

Payload: o payload de atividade, `activity_attempt_id`, `attempt_number`,
`failure_id`, `failure_category` (`activity`, `structural_limit` ou
`internal`), `non_retryable`, `exception_type`, `exception_class`,
`message`, `code` e `exception`, com `exception.causes` opcional.

Se o worker da atividade foi perdido, `failure_reason` é `lease_expired` ou `worker_deregistered`, e `exception_type` é `activity_lease_expired`. Em uma atividade local, `exception_type` é `interrupted`.

### `ActivityTimedOut` {#activitytimedout}

Gravado quando um timeout de atividade dispara e nenhuma nova tentativa vem em
seguida. Dá à execução uma tarefa de workflow.

Payload: o payload de atividade, `activity_attempt_id`, `attempt_number`,
`failure_id`, `failure_category: "timeout"`, `timeout_kind`
(`schedule_to_start`, `start_to_close`, `schedule_to_close` ou
`heartbeat`), `message`, `exception_type: "activity_timed_out"`, `schedule_deadline_at`,
`close_deadline_at`, `schedule_to_close_deadline_at` e
`heartbeat_deadline_at`.

### `ActivityCancelled` {#activitycancelled}

Gravado quando uma atividade aberta é cancelada: a execução é cancelada,
terminada, expira por timeout ou se fecha sozinha, um cancelamento cooperativo
é entregue a ela, um grupo `cancel_remaining` ou
[`cancel_selection_operation`](./workflow-task-commands.md#cancel_selection_operation)
a cancela, ou uma entrega de escopo de cancelamento a alcança. Não gera tarefa
de workflow própria.

Payload: o payload de atividade com `status: "cancelled"`,
`activity_attempt_id`, `attempt_number`, `cancelled_at`, `activity_attempt`
e, conforme a causa, `workflow_command_id`, `cancellation_reason`
(`run_closed` para um fechamento pela própria execução), `cancellation_scope`
ou `parallel_group_cancellation`.

### `ActivityCancellationAcknowledged` {#activitycancellationacknowledged}

Gravado quando um worker de atividade confirma um cancelamento com
`POST /api/worker/activity-tasks/{task_id}/acknowledge-cancellation` ou
informa um resultado depois de a tentativa ter sido cancelada. Uma entrega de
cancelamento retida que esperava por isso pode então prosseguir.

Payload: `sequence`, `activity_execution_id`, `activity_attempt_id`,
`lease_owner`, `cancellation_history_event_id`, `request_id`,
`root_request_id`, `cleanup_deadline_at`, `callback_state: "stopped"`,
`evidence_source`, `acknowledged_at`, `cleanup_ends_at` e
`received_after_deadline`, que é medido em relação a `cleanup_ends_at`.

`evidence_source` diz por que a espera terminou:

- **A atividade parou:** `activity_worker`, `activity_result` ou `workflow_worker`.
- **Ninguém confirmou a parada,** então a atividade ainda pode estar rodando: `lease_expired`,
  `heartbeat_timeout`, `start_to_close_timeout`, `schedule_to_close_timeout` ou `wait_limit`. Consulte
  [Quanto tempo o workflow espera](../features/cancel-and-terminate.md#wait-limit).

## Temporizadores {#timers}

### `TimerScheduled` {#timerscheduled}

Gravado por [`start_timer`](./workflow-task-commands.md#start_timer) e para o
timeout de uma espera de sinal ou de condição. Cria um temporizador, não uma
tarefa de workflow.

Payload: `timer_id`, `sequence`, `delay_seconds`, `fire_at` e, quando
definidos, `cancellation_scope_id`, `cancellation_cleanup` e os campos de
grupo. Um timeout de espera acrescenta `timer_kind` (`signal_timeout` ou
`condition_timeout`) e os membros de identidade da espera.

### `TimerFired` {#timerfired}

Gravado quando um temporizador vence, ou na hora para um timeout de espera de
`0`. Dá à execução uma tarefa de workflow.

Payload: `timer_id`, `sequence`, `delay_seconds`, `fire_at`, `fired_at` e,
para um timeout de espera, `timer_kind`, `signal_wait_id`, `signal_name` e os
membros de identidade da espera, além dos campos de grupo.

### `TimerCancelled` {#timercancelled}

Gravado quando um temporizador aberto é cancelado: sua espera foi satisfeita ou
recebeu seu sinal, um grupo `cancel_remaining` ou `cancel_selection_operation`
o cancelou, a execução foi fechada ou foi cancelada, terminada ou expirou por
timeout, ou uma entrega de escopo de cancelamento o alcançou.

Payload: `timer_id`, `sequence`, `delay_seconds`, `fire_at`, `cancelled_at`
e, quando definidos, `timer_kind`, os membros de identidade da espera, os
campos de grupo, `parallel_group_cancellation` e `cancellation_scope`.

## Sinais {#signals}

### `SignalReceived` {#signalreceived}

Gravado quando a execução aceita um sinal: vindo do plano de controle, de
[`signal_external_workflow`](./workflow-task-commands.md#signal_external_workflow)
ou levado para a próxima execução por continue-as-new. Um sinal recusado na
admissão não registra nada. Se uma tarefa de workflow vem em seguida é
descrito em
[Sinais e atualizações em uma tarefa de workflow](./worker-protocol.md#signal-delivery-tasks).

Payload: `workflow_command_id`, `signal_id`, `workflow_instance_id`,
`workflow_run_id`, `signal_name`, `signal_wait_id`, `arguments` (envelope)
e `payload_codec`. No histórico do worker, também o membro tardio
[`workflow_sequence`](#late-workflow-sequence).

### `SignalApplied` {#signalapplied}

Gravado quando o Server entrega uma tarefa de workflow, para cada sinal que chegou
antes e que a execução recebe. Veja
[Sinais e atualizações em uma tarefa de workflow](./worker-protocol.md#signal-delivery-tasks).

Payload: `workflow_command_id`, `signal_id` e `signal_name`. Se uma espera de sinal
aberta recebe o sinal, acrescentam-se `signal_wait_id`, `sequence` e os campos de
grupo. Os argumentos estão no `SignalReceived` com o mesmo `signal_id`.

### `SignalRejected` {#signalrejected}

Gravado para um sinal que o workflow não recebe. Há dois casos:

- **A execução foi fechada antes de aplicar o sinal.** `rejection_reason` é
  `run_closed_before_signal_applied`, e `terminal_reason` é `completed`,
  `continued`, `failed`, `cancelled`, `terminated` ou `timed_out`.
- **Um worker informou que o sinal não serve para o workflow.**
  `rejection_reason` é `invalid_signal_arguments`, e
  `withdrawn_history_sequences` lista os eventos que não contam mais. Um replay
  os deixa de fora.

Um sinal recusado na admissão não é registrado aqui.

Payload: `workflow_command_id`, `signal_id`, `signal_name`,
`signal_wait_id`, `command_sequence`, `rejection_reason`, e
`terminal_reason` ou `withdrawn_history_sequences`.

### `SignalWaitOpened` {#signalwaitopened}

Gravado por [`open_signal_wait`](./workflow-task-commands.md#open_signal_wait).

Payload: `signal_name`, `signal_wait_id`, `sequence` e, quando definidos,
`timeout_seconds`, `cancellation_scope_id` e os campos de grupo.

### `SignalWaitCancelled` {#signalwaitcancelled}

Gravado quando uma entrega de escopo de cancelamento cancela uma espera de
sinal aberta.

Payload: `signal_name`, `signal_wait_id`, `sequence`, `timeout_seconds`,
`timer_id` opcional, `cancelled_at` e `cancellation_scope`
(`schema: "durable-workflow.scoped-wait-cancellation/v1"`,
`workflow_run_id`, `scope_id`, `request_id`, `request_history_event_id`,
`preparation_history_event_id`, `cancellation`, `authority_deadline_at`).

### `ExternalSignalRequested` {#externalsignalrequested}

Gravado por
[`signal_external_workflow`](./workflow-task-commands.md#signal_external_workflow).

Payload: `sequence`, `target_workflow_instance_id`,
`target_workflow_run_id`, `signal_name`, `arguments` (envelope),
`payload_codec: "avro"` e `request_id`.

### `ExternalSignalDelivered` {#externalsignaldelivered}

Gravado na mesma conclusão quando o destino aceitou o sinal. Dá ao remetente
uma tarefa de workflow.

Payload: `sequence`, `target_workflow_instance_id`,
`target_workflow_run_id`, `signal_name`, `request_id`,
`outcome: "delivered"`, `target_command_id`, `target_signal_id` e
`retained`.

### `ExternalSignalFailed` {#externalsignalfailed}

Gravado na mesma conclusão quando o destino não aceitou o sinal. Dá ao
remetente uma tarefa de workflow.

Payload: os membros de identidade de `ExternalSignalDelivered`, `outcome`
(`rejected`, `target_not_found` ou `target_closed`), `reason` (por exemplo
`self_target`, `instance_not_found`, `run_not_found`, `run_not_active` ou
`runtime_reserved_signal`), `message` e `target_command_id`.

### `MessageCursorAdvanced` {#messagecursoradvanced}

Gravado quando o Server entrega uma tarefa de workflow que aplica sinais ou
atualizações, quando uma conclusão avança o cursor de um stream de workflow e quando
uma execução que se encerra conclui uma atualização pendente.

Payload: `stream_key` (`instance:{workflow_id}` para sinais e atualizações, o nome do
stream para um stream de workflow), `previous_position` e `new_position`.

## Atualizações {#updates}

### `UpdateAccepted` {#updateaccepted}

Gravado quando a execução aceita uma atualização, ou quando continue-as-new a leva para
a próxima execução. A execução recebe uma tarefa de workflow se não tiver nenhuma
aberta. A próxima tarefa que o Server entrega aplica a atualização.

Payload: `workflow_command_id`, `update_id`, `workflow_instance_id`,
`workflow_run_id`, `update_name`, `arguments` (envelope) e, opcionalmente,
`request_id`.

### `UpdateRejected` {#updaterejected}

Gravado quando uma atualização é recusada: a execução está fechada, o nome da
atualização não está declarado, seus argumentos são inválidos, um limite
estrutural foi atingido ou seu validador a rejeita.

Payload: `workflow_command_id`, `update_id`, `workflow_instance_id`,
`workflow_run_id`, `update_name`, `arguments` e `validation_errors`
opcional.

### `UpdateApplied` {#updateapplied}

Gravado quando o Server entrega uma tarefa de workflow, para cada atualização que chegou
antes. Veja
[Sinais e atualizações em uma tarefa de workflow](./worker-protocol.md#signal-delivery-tasks).

Payload: `workflow_command_id`, `update_id`, `workflow_instance_id`,
`workflow_run_id`, `update_name`, `arguments` (envelope) e `sequence`, o passo do
workflow antes do qual a atualização vem.

### `UpdateCompleted` {#updatecompleted}

Gravado por [`complete_update`](./workflow-task-commands.md#complete_update) com
`result` (envelope), por [`fail_update`](./workflow-task-commands.md#fail_update) com a
falha, e quando uma execução se encerra com uma atualização ainda pendente.

Payload: `workflow_command_id`, `update_id`, `workflow_instance_id`,
`workflow_run_id`, `update_name`, `sequence` e, conforme o caso, `result` ou
`failure_id`, `failure_category`, `non_retryable`, `exception_type`,
`exception_class`, `message`, `code` e `exception`. Uma atualização encerrada com sua
execução não tem `sequence` e traz `failure_category: "application"`,
`non_retryable: true` e `terminal_reason`.

## Esperas e seleções {#waits-and-selections}

### `ConditionWaitOpened` {#conditionwaitopened}

Gravado por
[`open_condition_wait`](./workflow-task-commands.md#open_condition_wait).

Payload: `condition_wait_id`, `sequence` e, quando definidos, `condition_key`,
`condition_definition_fingerprint`, `timeout_seconds`, `cancellation_scope_id` e os
campos de grupo.

### `ConditionWaitSatisfied` {#conditionwaitsatisfied}

Gravado por
[`resolve_condition_wait`](./workflow-task-commands.md#resolve_condition_wait). O
temporizador do limite de tempo da espera é cancelado.

Payload: `condition_wait_id`, `sequence`, `history_sequence`, `resolved_at` e, quando
definidos, `condition_key`, `condition_definition_fingerprint`, `timer_id`,
`timeout_seconds` e os campos de grupo.

- `history_sequence` é o último evento do histórico que o worker tinha quando decidiu.
- `resolved_at` é o `started_at` da sua tarefa de workflow. Depois da espera, essa é a
  hora do workflow.

Em um histórico do Server 3.76.0, este evento também pode seguir um sinal que deixou a
condição falsa. Ele é então seguido por um `ConditionWaitOpened` com o mesmo
`condition_wait_occurrence_id`. Essa espera continuou aberta.

### `ConditionWaitTimedOut` {#conditionwaittimedout}

O Server não grava mais este evento. O Server 3.76.0 o gravava para algumas esperas cujo
limite de tempo havia passado. Um limite de tempo que passa aparece como `TimerFired`
com `timer_kind: "condition_timeout"`.

### `ConditionWaitCancelled` {#conditionwaitcancelled}

Gravado quando uma entrega de escopo de cancelamento ou um grupo
`cancel_remaining` cancela uma espera de condição aberta.

Payload: os membros de identidade da espera, `sequence`, `timeout_seconds`,
`timer_id` opcional, os campos de grupo e `cancelled_at` com
`cancellation_scope` para um escopo, ou `parallel_group_cancellation`
(`schema: "durable-workflow.parallel-group-cancellation/v1"`,
`policy: "cancel_remaining"`, `failure_event_sequence`,
`failed_member_index`) para um grupo.

### `SelectionResolved` {#selectionresolved}

Gravado quando o primeiro membro de uma
[seleção](./workflow-task-commands.md#selections) é fechado. Dá à execução uma tarefa de
workflow. Se vence uma condição, ou um sinal que o Server aplica ao entregar uma tarefa,
o workflow continua nessa tarefa.

Payload: `selection_group_id`, `selection_group_base_sequence`,
`selection_group_size`, `member_key`, `member_index`,
`member_base_sequence`, `member_size`, `operation_kind`,
`operation_identity`, `outcome` (`completed` ou `failed`),
`resolution_event_id` e `resolution_event_type`.

### `SelectionCandidateReady` {#selectioncandidateready}

O Server não grava mais este evento. O Server 3.76.0 o gravava quando um filho ou um
temporizador era fechado enquanto o outro membro da seleção, uma espera de condição,
ainda estava aberto.

### `SelectionOperationCancelled` {#selectionoperationcancelled}

Gravado por
[`cancel_selection_operation`](./workflow-task-commands.md#cancel_selection_operation),
depois do `ActivityCancelled` ou `TimerCancelled` do perdedor.

Payload: `selection_group_id`, `member_key`, `member_index`,
`member_base_sequence`, `member_size: 1`, `operation_kind`,
`operation_identity` e `cancelled_at`.

## Workflows filhos {#child-workflows}

Os eventos de filhos no pai compartilham `sequence`, `workflow_link_id`,
`child_call_id`, `child_workflow_instance_id`, `child_workflow_run_id`,
`child_workflow_class`, `child_workflow_type` e os campos de grupo.

### `ChildWorkflowScheduled` {#childworkflowscheduled}

Gravado por
[`start_child_workflow`](./workflow-task-commands.md#start_child_workflow).

Payload: os membros compartilhados de filhos, `parent_close_policy`,
`cancellation_policy`, `retry_policy`, `timeout_policy` e, quando definidos,
`cancellation_scope_id` e `requested_child_id`.

### `ChildRunStarted` {#childrunstarted}

Gravado quando uma execução filha começa: junto com `ChildWorkflowScheduled`,
quando um filho com falha é repetido e quando um filho faz continue-as-new. Um
filho iniciado com `await: "started"` dá ao pai uma tarefa de workflow.

Payload: os membros compartilhados de filhos, `child_run_number`,
`parent_close_policy` e, quando definidos, `timeout_policy`,
`execution_timeout_seconds`, `run_timeout_seconds`, `execution_deadline_at`,
`run_deadline_at`, `retry_backoff_seconds`, `retry_attempt` e
`retry_of_child_workflow_run_id`.

### `ChildWorkflowAwaited` {#childworkflowawaited}

Gravado quando uma conclusão traz `selection_handle` para um membro de seleção
filho.

Payload: `selection_handle`.

### `ChildRunCompleted` {#childruncompleted}

Gravado no pai quando uma execução filha é concluída. Dá ao pai uma tarefa de
workflow.

Payload: os membros compartilhados de filhos, `child_run_number`,
`child_status`, `closed_reason`, `closed_at`, `output` e `result` (ambos
envelopes) e `payload_codec: "avro"`.

### `ChildRunFailed` {#childrunfailed}

Gravado no pai quando uma execução filha falha ou expira por timeout e sua
política de novas tentativas não permite nova tentativa. Dá ao pai uma tarefa
de workflow.

Payload: os membros compartilhados de filhos, `child_run_number`,
`child_status`, `closed_reason` (`timed_out` para um timeout), `closed_at`,
`failure_id`, `failure_category`, `exception_class`, `message` e, quando
definidos, `non_retryable`, `exception_type` e `exception`.

### `ChildRunCancelled` {#childruncancelled}

Gravado no pai quando uma execução filha é cancelada. Dá ao pai uma tarefa de
workflow.

Payload: igual a `ChildRunFailed`.
`closed_reason` é o da própria execução filha, por exemplo `cleanup_failed`.

### `ChildRunTerminated` {#childrunterminated}

Gravado no pai quando uma execução filha é terminada. Dá ao pai uma tarefa de
workflow.

Payload: igual a `ChildRunFailed`.

### `ChildCancellationRequested` {#childcancellationrequested}

Gravado no pai quando um cancelamento é repassado a um filho: pela rota
`deliver-cancellation`, por um grupo `cancel_remaining` ou por uma entrega de
escopo de cancelamento.

Payload: `sequence`, `policy`, `parent_request_id`, `root_request_id`,
`cleanup_deadline_at`, `child_workflow_instance_id`,
`child_workflow_run_id`, `child_request_id`, `child_root_request_id`,
`child_cleanup_deadline_at`, `request_outcome` (`accepted`, `abandoned` ou
`already_terminal`), `rejection_reason` e, conforme a causa,
`parallel_group_cancellation` ou `cancellation_scope`.

### `ChildCancellationResolved` {#childcancellationresolved}

Gravado em vez de `ChildCancellationRequested` quando o filho já tinha sido
fechado.

Payload: os membros de solicitação de `ChildCancellationRequested`,
`child_status` (`completed`, `failed`, `cancelled` ou `terminated`),
`child_terminal_history_event_id`, `child_terminal_event_type`, `reason` e,
para um escopo, `cancellation_scope`.

## Operações de serviço {#service-operations}

Veja [Operações de serviço](./service-operations.md). Os payloads de chamadas
de serviço compartilham `sequence`, `service_call_id`, `workflow_instance_id`,
`workflow_run_id`, `caller_workflow_instance_id`, `caller_workflow_run_id`,
`caller_sdk_language`, `endpoint_name`, `service_name`, `operation_name`,
`service_sdk_language`, `request_payload`, `response_payload`,
`payload_codec: "avro"`, `operation_mode`, `wait_for`, `status`, `outcome`,
`resolved_binding_kind`, `resolved_target_reference`, os membros
`linked_workflow_*`, `service_call` e `response_or_failure_surface`. Um evento
de fechamento traz a mesma `sequence` do `ServiceCallStarted` da chamada.

### `ServiceCallStarted` {#servicecallstarted}

Gravado por
[`start_service_operation`](./workflow-task-commands.md#start_service_operation)
quando a chamada é admitida.

### `ServiceCallCompleted` {#servicecallcompleted}

Gravado na execução chamadora quando a chamada é concluída. Dá ao chamador uma
tarefa de workflow.

### `ServiceCallFailed` {#servicecallfailed}

Gravado quando a chamada é recusada na admissão, ou na execução chamadora
quando ela falha depois. Uma falha posterior dá ao chamador uma tarefa de
workflow. Acrescenta `exception_type`, `exception_class`, `message`, `code` e
`exception`.

### `ServiceCallCancelled` {#servicecallcancelled}

Gravado na execução chamadora quando a chamada é cancelada. Dá ao chamador uma
tarefa de workflow. Acrescenta os mesmos membros de falha de
`ServiceCallFailed`.

## Marcadores e metadados {#markers-and-metadata}

### `SideEffectRecorded` {#sideeffectrecorded}

Gravado por
[`record_side_effect`](./workflow-task-commands.md#record_side_effect).

Payload: `sequence` e `result` (envelope).

### `VersionMarkerRecorded` {#versionmarkerrecorded}

Gravado por
[`record_version_marker`](./workflow-task-commands.md#record_version_marker).

Payload: `sequence`, `change_id`, `version`, `min_supported`,
`max_supported` e, para um patch em etapas, `staged_workflow_patch: true`.

### `SearchAttributesUpserted` {#searchattributesupserted}

Gravado por
[`upsert_search_attributes`](./workflow-task-commands.md#upsert_search_attributes).

Payload: `sequence`, `attributes`, `attribute_types` e `merged`. Um objeto
vazio é gravado como `[]`.

### `MemoUpserted` {#memoupserted}

Gravado por [`upsert_memo`](./workflow-task-commands.md#upsert_memo).

Payload: `sequence`, `entries` e `merged`.

### `SdkBehaviorFlagsActivated` {#sdkbehaviorflagsactivated}

Gravado quando o `sdk_behavior_flags` de uma conclusão acrescenta flags que a
execução não tinha. Veja
[Flags de comportamento do SDK](./server-api-reference.md#sdk-behavior-flags).

Payload: `schema_version: 1`, `turn_sequence`,
`effective_history_sequence` e `added_sdk_behavior_flags`.

### `FailureHandled` {#failurehandled}

O Native Server nunca grava este evento. Ele aparece somente em históricos
importados do pacote PHP, onde marca uma falha que o código de workflow
capturou. Os replayers devem aceitá-lo e ignorá-lo.

## Agendamentos {#schedules}

Estes eventos ficam no histórico de agendamentos, não no histórico de
execuções, exceto `ScheduleTriggered`. Cada payload também traz `schedule`, um
snapshot com `id`, `schedule_id`, `status`, `overlap_policy`, `fires_count`,
`skipped_trigger_count` e, quando definidos, `namespace`, `next_fire_at`,
`last_fired_at`, `paused_at`, `deleted_at`, `last_skipped_at`,
`last_skip_reason`, `latest_workflow_instance_id` e `note`. Uma alteração
feita pela API acrescenta `command_context`.

### `ScheduleCreated` {#schedulecreated}

Gravado quando um agendamento é criado. Payload: `spec`, `action`,
`overlap_policy` e `next_fire_at`.

### `ScheduleUpdated` {#scheduleupdated}

Gravado quando um agendamento muda. Payload: `changed_fields`, `spec`,
`action`, `overlap_policy` e `next_fire_at`.

### `SchedulePaused` {#schedulepaused}

Gravado quando um agendamento é pausado. Payload: `paused_at` e `reason`
opcional.

### `ScheduleResumed` {#scheduleresumed}

Gravado quando um agendamento é retomado. Payload: `next_fire_at`.

### `ScheduleDeleted` {#scheduledeleted}

Gravado quando um agendamento é excluído ou quando esgota suas execuções.
Payload: `reason` (`deleted` ou `max_runs_exhausted`) e `deleted_at`.

### `ScheduleTriggered` {#scheduletriggered}

Gravado quando um agendamento dispara. No histórico do agendamento, o payload
tem `workflow_instance_id`, `workflow_run_id`, `outcome`,
`effective_overlap_policy`, `trigger_number` e `occurrence_time` opcional. O
histórico da execução iniciada também recebe um, com `schedule_id`,
`schedule_ulid`, `overlap_policy`, `trigger_number` e, opcionalmente,
`cron_expression`, `timezone` e `occurrence_time`, e o mantém ao longo de
continue-as-new.

### `ScheduleTriggerSkipped` {#scheduletriggerskipped}

Gravado quando a política de sobreposição pula um disparo. Payload: `reason`,
`skipped_trigger_count` e `last_skipped_at`.

## Histórico importado {#imported-history}

Execuções importadas do pacote PHP também podem conter `ActivityOutcomeRejected`
e `ServiceOperationScheduled`. O Native Server os mantém como importados e
nunca os grava por conta própria.

## Páginas relacionadas {#related-pages}

- [Comandos de tarefas de workflow](./workflow-task-commands.md): os comandos
  que registram esses eventos.
- [Protocolo de workers](./worker-protocol.md): polling, páginas de histórico e
  o contexto de retomada em cada tarefa.
- [OpenAPI do protocolo de workers](/platform-protocol-specs/worker-protocol-api.openapi.yaml)
  e [OpenAPI do plano de controle](/platform-protocol-specs/control-plane-api.openapi.yaml):
  os schemas dos envelopes de eventos.
