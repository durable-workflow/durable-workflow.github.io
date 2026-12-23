---
sidebar_position: 6
title: Admissão de filas de tarefas
description: Dimensione os slots dos workers, limite os polls mantidos em espera e descubra por que uma fila de tarefas está esperando no Server.
tags:
  - admission
  - operations
  - task-queues
  - bounded-growth
keywords:
  - admissão de filas de tarefas
  - slots de workers
  - filas limitadas de workers
---

# Admissão de filas de tarefas {#task-queue-admission}

A admissão de filas de tarefas impede que uma fila, tenant ou dependência downstream consuma toda a frota de workers. Ela tem três partes:

- os registros de workers anunciam slots locais de workflow e atividade
- cada nó do Server pode limitar quantos polls de workers mantém abertos
- tarefas de consulta têm uma fila de pendências limitada para que leituras síncronas falhem rapidamente em vez de crescer sem limite

A admissão se aplica sobre o contrato de matching. Leia
[Matching e despacho de tarefas](/docs/polyglot/task-matching-dispatch) para
entender como trabalho pronto é descoberto e recebe leases.

## Como o orçamento é aplicado {#how-the-budget-is-applied}

O polling de workflow e atividade começa pelos workers atualmente registrados em um namespace e fila de tarefas. Cada worker anuncia `max_concurrent_workflow_tasks` e `max_concurrent_activity_tasks`; o Server soma os workers ativos e não desatualizados para calcular a capacidade de slots registrados da fila. É o número de slots e de workers que limita quantas tarefas rodam ao mesmo tempo. O Server não tem limite próprio de leases nem de taxa de despacho.

`DW_WORKER_LONG_POLL_MAX_CONCURRENT` limita os polls de workflow e atividade que um nó mantém abertos, e `DW_QUERY_TASK_POLL_MAX_CONCURRENT` limita os polls de tarefas de consulta. Um poll que teria de esperar além do limite recebe HTTP `429` com `long_poll_capacity_exhausted` e `Retry-After: 1`. Sem um valor, não há limite. Consulte a [referência de configuração](./server-config-reference.md#native-server-3x).

O Server retém uma consulta até que um worker a responda. Um namespace pode ter 16 tarefas de consulta pendentes ou com lease. As consultas seguintes recebem HTTP `429` com `query_task_queue_full`.

## Carga de tentativas e orçamentos do serviço dependente {#retry-load-and-downstream-budgets}

Primeiras tentativas e repetições ocupam igualmente um slot de worker. Quando todos os slots estão ocupados, o trabalho elegível espera. A espera não faz a atividade falhar, mas os relógios schedule-to-start e schedule-to-close e os prazos do workflow continuam correndo, então ela pode esgotar um timeout.

Para proteger uma API com limite de taxa, coloque as atividades dela em uma fila de tarefas própria e dê poucos slots de atividade aos workers dessa fila. Os slots limitam quantas chamadas rodam ao mesmo tempo, não quantas rodam por minuto. Uma tentativa de atividade também pode fazer várias chamadas HTTP se a atividade ou o cliente HTTP repetir internamente, então limite essas chamadas separadamente.

Combine os slots com tentativas e backoff limitados. Este exemplo do Python SDK 2.9.0 pressupõe que sua aplicação fornece, por `myapp.payments`, um breaker assíncrono compartilhado e um cliente de pagamentos; configure I/O limitado e idempotência estável nesse cliente. Registre `charge` no worker de `payments` em `production`, e `PaymentWorkflow` em seu worker de workflows:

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

Mantenha as chamadas protegidas a serviços externos em **atividades comuns enfileiradas**. Uma [atividade local](../features/local-activities.md) roda dentro do worker de workflow e não usa a fila de atividades, então os slots dessa fila não a limitam.

## Registro de slots de worker {#worker-slot-registration}

Para dar aos handlers Python de workflow e atividade recursos de processo
independentes, use o [exemplo de processos de worker separados](https://python.durable-workflow.com/guides/separate-workers/).
Escolha as listas de handlers registrados para separar papéis. Mantenha ambos
os valores de concorrência positivos.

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

Os slots de worker descrevem o que os workers ativos podem processar no momento. Mais workers significam mais slots, então planeje juntos os slots por processo e o número de processos quando uma fila precisar de um teto.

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

Um payload de admissão tem três seções. Este exemplo omite os campos `server_*`, cujos limites são sempre `null`:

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
| Workflow/atividade | `accepting` | Workers ativos têm slots disponíveis. |
| Workflow/atividade | `saturated` | Todos os slots registrados dos workers estão sob lease. |
| Workflow/atividade | `no_slots` | Workers ativos registraram zero slots para esse tipo de tarefa. |
| Workflow/atividade | `no_active_workers` | Nenhum worker ativo e não desatualizado está fazendo poll nessa fila. |
| Consulta | `accepting` | A fila de tarefas de consulta pendentes tem capacidade restante. |
| Consulta | `full` | O namespace tem 16 tarefas de consulta pendentes ou com lease. Novas consultas retornam HTTP `429`. |

## Padrão de ajuste {#tuning-pattern}

1. Comece com slots de worker dimensionados para o processo: tarefas de workflow intensivas em CPU normalmente têm menos slots que tarefas de atividade intensivas em E/S.
2. Dê ao trabalho que chama uma API com limite de taxa ou um banco de dados compartilhado sua própria fila de tarefas e poucos slots de atividade.
3. Inspecione `dw task-queue:describe <queue>` durante a carga. `saturated` significa adicionar capacidade de workers ou reduzir o fan-out do workflow. `no_active_workers` significa que nenhum worker ativo faz polling na fila.
4. Retenha o novo trabalho de atividades com `dw task-queue:pause-activities <queue>` enquanto uma dependência estiver fora do ar e libere-o com `dw task-queue:resume-activities <queue>`.

## Guias relacionados {#related-guides}

- [Server](/docs/polyglot/server)
- [CLI](/docs/polyglot/cli)
- [SDK Python](/docs/polyglot/python)
- [Protocolo de workers](/docs/polyglot/worker-protocol)
