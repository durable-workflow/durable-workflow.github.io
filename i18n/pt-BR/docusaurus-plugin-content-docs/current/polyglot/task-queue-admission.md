---
sidebar_position: 6
title: Admissão de filas de tarefas
description: Ajuste slots de workers, orçamentos de filas no servidor e controle de pressão de tarefas de consulta no servidor independente.
tags:
  - admission
  - operations
  - task-queues
  - bounded-growth
keywords:
  - admissão de filas de tarefas
  - orçamento de despacho
  - limites de filas
  - filas limitadas de workers
---

# Admissão de filas de tarefas {#task-queue-admission}

A admissão de filas de tarefas impede que uma fila, tenant ou dependência downstream consuma toda a frota de workers. O Durable Workflow expõe a admissão em três camadas:

- os registros de workers anunciam slots locais de workflow e atividade
- tarefas de consulta têm uma fila de pendências limitada para que leituras síncronas falhem rapidamente em vez de crescer sem limite

A admissão se aplica sobre o contrato de matching. Leia
[Matching e despacho de tarefas](/docs/polyglot/task-matching-dispatch) para
entender como trabalho pronto é descoberto e recebe leases antes que esses
orçamentos decidam se a próxima tarefa pode passar.

## Como o orçamento é aplicado {#how-the-budget-is-applied}

O polling de workflow e atividade começa pelos workers atualmente registrados em um namespace e fila de tarefas. Cada worker anuncia `max_concurrent_workflow_tasks` e `max_concurrent_activity_tasks`; o servidor soma os workers ativos e não desatualizados para calcular a capacidade de slots registrados da fila.

## Carga de tentativas e orçamentos do serviço dependente {#retry-load-and-downstream-budgets}

**Primeiras tentativas e repetições contam igualmente** nos limites de despacho por fila, namespace e grupo. O limite abrange tentativas de tarefas de atividade obtidas com sucesso entre workflows, não apenas repetições. Ao atingir o limite, o trabalho espera; isso não falha a atividade por si só. Os relógios schedule-to-start, schedule-to-close e prazos do workflow continuam correndo, podendo esgotar um timeout.

Combine o limite do Server com tentativas e backoff limitados. Este exemplo do Python SDK 2.9.0 pressupõe que o aplicativo fornece breaker compartilhado assíncrono e cliente de pagamentos por `myapp.payments`; configure I/O limitado e idempotência estável nesse cliente. Registre `charge` no worker de `payments` em `production`, e `PaymentWorkflow` em seu worker de workflows:

```python
from durable_workflow import NonRetryableError, activity, workflow
from myapp.payments import breaker, payment_api

@activity.defn(name="payments.charge")
async def charge(order):
    if await breaker.is_open("payment-api"):
        raise NonRetryableError("payment-api breaker is open")
    return await payment_api.charge(order, idempotency_key=order["id"])

@workflow.defn(name="payments.order")
class PaymentWorkflow:
    def run(self, ctx, order):
        return (yield ctx.schedule_activity(
            "payments.charge", [order], queue="payments",
            retry_policy={"max_attempts": 3, "backoff_seconds": [2, 5]},
            start_to_close_timeout=10,
            schedule_to_start_timeout=30,
            schedule_to_close_timeout=90,
        ))
```

Um breaker aberto gera `NonRetryableError` antes do pagamento; falhas repetíveis podem usar no máximo três tentativas com o backoff definido. Os timeouts originais podem vencer antes. O workflow pode tratar a falha final conforme a regra de negócio; uma falha final não tratada pode encerrá-lo. Escolha o prazo global separadamente.

## Registro de slots de worker {#worker-slot-registration}

Para dar aos handlers Python de workflow e atividade recursos de processo
independentes, use o [exemplo de processos de worker separados](https://python.durable-workflow.com/guides/separate-workers/).
Escolha as listas de handlers registrados para separar papéis. Mantenha ambos
os valores de concorrência positivos e aplique limites no servidor quando o
total entre processos precisar ser limitado.

Workers Python expõem semáforos locais por `Worker(...)` e enviam os mesmos valores durante o registro:

```python
worker = Worker(
    client,
    task_queue="payments",
    workflows=[PaymentWorkflow],
    activities=[charge_card, send_receipt],
    max_concurrent_workflow_tasks=8,
    max_concurrent_activity_tasks=12,
)
```

Para workers HTTP personalizados, envie os campos de slots a `POST /api/worker/register`:

```json
{
  "worker_id": "payments-python-1",
  "task_queue": "payments",
  "runtime": "python",
  "supported_workflow_types": ["payments.PaymentWorkflow"],
  "supported_activity_types": ["payments.charge_card", "payments.send_receipt"],
  "max_concurrent_workflow_tasks": 8,
  "max_concurrent_activity_tasks": 12
}
```

## Inspecionar a admissão {#inspect-admission}

Use a CLI ao depurar:

```bash
dw task-queue:list
dw task-queue:describe payments
dw task-queue:describe payments --json | jq '.admission'
```

O servidor expõe os mesmos dados por:

- `GET /api/task-queues`
- `GET /api/task-queues/{name}`

Um payload de admissão tem três seções:

```json
{
  "workflow_tasks": {
    "status": "accepting",
    "active_worker_count": 3,
    "configured_slot_count": 24,
    "leased_count": 8,
    "ready_count": 0,
    "available_slot_count": 16,
    "budget_source": "worker_registration.max_concurrent_workflow_tasks"
  },
  "activity_tasks": {
    "status": "saturated",
    "active_worker_count": 3,
    "configured_slot_count": 36,
    "leased_count": 36,
    "ready_count": 5,
    "available_slot_count": 0,
    "budget_source": "worker_registration.max_concurrent_activity_tasks"
  },
  "query_tasks": {
    "status": "accepting",
    "max_pending_per_queue": 16,
    "approximate_pending_count": 7,
    "remaining_pending_capacity": 9,
    "lock_supported": true,
    "budget_source": "server.query_tasks.max_pending_per_queue"
  }
}
```

## Referência de estados {#status-reference}

| Seção | Estado | Significado |
|---------|--------|---------|
| Workflow/atividade | `accepting` | Workers ativos têm slots disponíveis e nenhum limite do servidor está esgotado. |
| Workflow/atividade | `saturated` | Todos os slots registrados dos workers estão sob lease, mesmo sem limite configurado no servidor. |
| Workflow/atividade | `no_slots` | Workers ativos registraram zero slots para esse tipo de tarefa. |
| Workflow/atividade | `no_active_workers` | Nenhum worker ativo e não desatualizado está fazendo poll nessa fila. |
| Consulta | `accepting` | A fila de tarefas de consulta pendentes tem capacidade restante. |
| Consulta | `full` | As tarefas de consulta pendentes atingiram `DW_QUERY_TASK_MAX_PENDING_PER_QUEUE`; novas consultas retornam HTTP `429`. |

## Padrão de ajuste {#tuning-pattern}

1. Comece com slots de worker dimensionados para o processo: tarefas de workflow intensivas em CPU normalmente têm menos slots que tarefas de atividade intensivas em E/S.
7. Inspecione `dw task-queue:describe <queue>` durante a carga. `saturated` significa adicionar capacidade de workers ou reduzir o fan-out do workflow. `throttled` significa que um limite de leases ativos ou taxa de despacho está cumprindo sua função. `no_active_workers` significa que a fila não tem poller saudável.

## Guias relacionados {#related-guides}

- [Server](/docs/polyglot/server)
- [CLI](/docs/polyglot/cli)
- [SDK Python](/docs/polyglot/python)
- [Protocolo de workers](/docs/polyglot/worker-protocol)
