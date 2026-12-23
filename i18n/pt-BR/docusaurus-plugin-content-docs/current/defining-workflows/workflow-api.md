---
sidebar_position: 6
title: API de workflow
sidebar_label: API de workflow
description: Referência entre SDKs das operações duráveis que o código de workflow pode chamar, dos comandos do Server que elas registram e dos nomes de cada uma em Go, PHP, Python, Rust e TypeScript.
tags:
  - reference
  - workflows
  - api
keywords:
  - API de workflow
  - comandos de workflow
  - referência de SDK do durable workflow
---

# API de workflow {#workflow-api}

Esta página mapeia cada operação durável que o código de workflow pode
chamar para o comando do Server que ela registra e para o seu nome em cada
SDK. Para saber como cada operação se comporta, leia a página do recurso:

- [Workflows](./workflows.md) para o formato do workflow e o modelo de
  replay.
- [Atividades](./activities.md) para efeitos colaterais, retentativas e
  roteamento.
- [Atividades locais](../features/local-activities.md) para trabalho curto
  de atividade no worker de workflow.
- [Sinais](../features/signals.md), [Atualizações](../features/updates.md) e
  [Consultas](../features/queries.md) para mensagens enviadas a um workflow.
- [Temporizadores](../features/timers.md),
  [Esperas por condição](../features/condition-waits.md) e
  [Continue-as-new](../features/continue-as-new.md) para fluxo de controle de
  longa duração.

Cada guia de SDK traz as assinaturas completas:
[Go](../polyglot/go.md), [PHP](../polyglot/php.md),
[Python](../polyglot/python.md), [Rust](../polyglot/rust.md) e
[TypeScript](../polyglot/typescript.md).

## O que o Server aceita {#what-the-server-accepts}

O código de workflow nunca chama o Server diretamente. Uma chamada durável
faz o SDK adicionar um comando à conclusão da tarefa de workflow, e o Server
valida e registra a lista inteira em uma única transação. Consulte
[Tipos de comando](../polyglot/worker-protocol.md#command-types) para os
campos de cada comando.

| Comando | Efeito registrado |
| --- | --- |
| `schedule_activity` | Agenda uma tarefa de atividade com sua fila, política de retentativa e timeouts. |
| `record_local_activity` | Registra o resultado de uma atividade que o worker executou durante a tarefa de workflow. |
| `start_timer` | Agenda um temporizador durável. |
| `start_child_workflow` | Inicia uma execução de workflow filho com seu próprio ID de workflow. |
| `open_signal_wait`, `open_condition_wait` | Registra que a execução espera por um sinal ou uma condição, com um timeout opcional. |
| `signal_external_workflow` | Envia um sinal a outro workflow. |
| `record_side_effect` | Registra um valor calculado uma única vez pelo código de workflow. |
| `record_version_marker` | Registra uma decisão de versionamento ou de patch. |
| `upsert_memo`, `upsert_search_attributes` | Atualiza o memo da execução ou seus atributos de busca indexados. |
| `complete_update`, `fail_update` | Fecha uma atualização aceita com um resultado ou uma falha. |
| `complete_workflow`, `fail_workflow`, `continue_as_new` | Fecha a execução. Uma conclusão traz no máximo um destes. |

O Server recusa a conclusão inteira, e não registra nada dela, quando um
tipo de comando é desconhecido (`422`, `unsupported_workflow_command`), um
comando é inválido (`422` com os campos que falharam) ou os comandos
excederiam um [limite estrutural](../constraints/structural-limits.md).

## Operações duráveis por SDK {#durable-operations-by-sdk}

<span id="durable-command-surface"></span>

| Operação | Go | PHP | Python | Rust | TypeScript |
| --- | --- | --- | --- | --- | --- |
| Chamar uma atividade | `workflow.CallActivity`, `workflow.CallActivityWithOptions` | `$context->activity()` | `ctx.schedule_activity()` | `ctx.activity()`, `ctx.activity_with_options()`, `ctx.activity_typed()` | `ctx.activity()` |
| Executar uma atividade local | `workflow.CallLocalActivity` | `$context->localActivity()` | `ctx.local_activity()` | `ctx.local_activity()` | `ctx.localActivity()` |
| Iniciar um workflow filho | `workflow.CallChildWorkflow` | `$context->childWorkflow()` | `ctx.start_child_workflow()` | `ctx.start_child_workflow()` | `ctx.child()` |
| Esperar por um tempo | `workflow.Sleep` | `$context->sleep()` | `ctx.sleep()`, `ctx.start_timer()` | `ctx.sleep()`, `ctx.start_timer()` | `ctx.sleep()` |
| Esperar por uma condição | `workflow.AwaitCondition` | `$context->waitCondition()` | `ctx.wait_condition()` | `ctx.wait_condition()` | `ctx.condition()` |
| Receber um sinal | `workflow.AwaitSignal`, `worker.RegisterSignal` | Método `#[Signal]`, `$context->signals()` | Método `@workflow.signal` | `ctx.next_signal()`, `ctx.signals()` | `ctx.waitForSignal()`, `ctx.setSignalHandler()` |
| Responder a uma consulta | `worker.RegisterQuery` | Método `#[Query]` | Método `@workflow.query` | `Worker::register_query` | `ctx.setQueryHandler()` |
| Tratar uma atualização | `worker.RegisterUpdate`, `worker.RegisterUpdateValidator` | Métodos `#[Update]` e `#[UpdateValidator]` | Métodos `@workflow.update` e `@workflow.update_validator` | `Worker::register_update`, `Worker::register_update_validator` | `ctx.setUpdateHandler()` |
| Sinalizar outro workflow | `workflow.SignalExternalWorkflow` | `$context->signalExternalWorkflow()` | `ctx.signal_external_workflow()` | `ctx.signal_external_workflow()` | `ctx.signalExternalWorkflow()` |
| Executar ramos em conjunto | `workflow.Parallel`, `workflow.All` | `$context->all()`, `$context->parallel()` | `ctx.parallel()` | `ctx.parallel()`, `ctx.join()` | `ctx.all()`, `ctx.allSettled()` |
| Ficar com o primeiro a terminar | `workflow.Select` | `$context->select()` | `ctx.select()` | `ctx.select()`, `ctx.select_keyed()` | `ctx.race()`, `ctx.any()` |
| Registrar um efeito colateral | `workflow.SideEffect` | `$context->sideEffect()` | `ctx.side_effect()` | `ctx.side_effect()` | `ctx.sideEffect()` |
| Valores aleatórios seguros para replay | `workflow.RandomInt64`, `workflow.RandomUUID` | `$context->sideEffect()` | `ctx.random()`, `ctx.uuid4()`, `ctx.uuid7()` | `ctx.uuid_v4()` | `ctx.sideEffect()` |
| Hora segura para replay | `ctx.Now()` | `$context->replayNow()` | `ctx.replay_now()` | `ctx.replay_now()` | Não fornecido; passe as horas como entrada |
| Versionar uma mudança de código | `workflow.Patched`, `workflow.DeprecatePatch` | `$context->getVersion()`, `$context->patched()`, `$context->deprecatePatch()` | `ctx.get_version()`, `ctx.patched()`, `ctx.deprecate_patch()` | `ctx.get_version()`, `ctx.patched()`, `ctx.deprecate_patch()` | `ctx.getVersion()`, `ctx.patched()` |
| Atualizar o memo | Não fornecido | `$context->upsertMemo()` | `ctx.upsert_memo()` | `ctx.upsert_memo()` | `ctx.upsertMemo()` |
| Atualizar atributos de busca | Não fornecido | `$context->upsertSearchAttributes()` | `ctx.upsert_search_attributes()` | `ctx.upsert_search_attributes()` | `ctx.upsertSearchAttributes()` |
| Continue-as-new | `workflow.ContinueAsNew` | `$context->continueAsNew()` | `ctx.continue_as_new()` | `ctx.continue_as_new()` | `ctx.continueAsNew()` |
| Ler os IDs do workflow e da execução | Não fornecido | `$context->workflowId`, `$context->runId` | `ctx.workflow_id`, `ctx.run_id` | `ctx.workflow_identity()` | `ctx.workflowId`, `ctx.runId` |
| Registrar logs sem duplicatas no replay | `ctx.Logger()` | `$context->logger()` | `ctx.logger` | `ctx.logger()` | `ctx.logger` |
| Compensar com uma saga | `workflow.NewSaga` | `$context->saga()` | `ctx.saga()` | `ctx.saga()` | Não fornecido |

Retornar da função de workflow registra `complete_workflow`, e uma falha não
capturada registra `fail_workflow`. Escopos de cancelamento, streams de
workflow e operações de serviço são tratados em páginas próprias:
[Cancelamento](../features/cancel-and-terminate.md),
[Streams de workflow](../polyglot/workflow-streams.md) e
[Operações de serviço](../polyglot/service-operations.md).

O [Índice de capacidades](/docs/capabilities/) lista o suporte de cada SDK a
todos os recursos, incluindo os que esta tabela marca como não fornecidos.
