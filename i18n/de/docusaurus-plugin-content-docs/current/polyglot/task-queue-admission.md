---
sidebar_position: 6
title: Task-Warteschlangenzulassung
description: Worker-Slots, serverseitige Warteschlangenbudgets und Rückstaukontrolle für Abfrage-Tasks auf dem eigenständigen Server abstimmen.
tags:
  - admission
  - operations
  - task-queues
  - bounded-growth
keywords:
  - Task-Warteschlangenzulassung
  - Zuweisungsbudget
  - Warteschlangengrenzen
  - begrenzte Worker-Warteschlangen
---

# Task-Warteschlangenzulassung {#task-queue-admission}

Die Task-Warteschlangenzulassung verhindert, dass eine Warteschlange, ein Mandant oder eine nachgelagerte Abhängigkeit die gesamte Worker-Flotte verbraucht. Durable Workflow bietet Zulassung auf drei Ebenen:

- Worker-Registrierungen melden lokale Workflow- und Aktivitäts-Slots.
- Abfrage-Tasks haben eine begrenzte Warteschlange für ausstehende Tasks, damit synchrone Lesezugriffe schnell fehlschlagen, statt unbegrenzt zu wachsen.

Zulassung baut auf dem Matching-Vertrag auf. [Task-Zuordnung und -Zuweisung](/docs/polyglot/task-matching-dispatch) erklärt, wie bereite Arbeit gefunden und geleast wird, bevor diese Budgets über die Zulassung des nächsten Tasks entscheiden.

## Wie das Budget angewendet wird {#how-the-budget-is-applied}

Workflow- und Aktivitätsabfragen beginnen mit den Workern, die aktuell für einen Namespace und eine Task-Warteschlange registriert sind. Jeder Worker meldet `max_concurrent_workflow_tasks` und `max_concurrent_activity_tasks`. Der Server summiert aktive, nicht veraltete Worker, um die registrierte Slot-Kapazität der Warteschlange zu berechnen.

## Wiederholungslast und Budgets für nachgelagerte Dienste {#retry-load-and-downstream-budgets}

**Erstversuche und Wiederholungen zählen gleichermaßen** gegen Dispatch-Obergrenzen von Queue, Namespace und Budgetgruppe. Das Budget zählt erfolgreich bezogene Aktivitätstask-Versuche über Workflows hinweg, nicht nur Wiederholungen. Bei voller Grenze wartet die Arbeit; die Grenze allein lässt die Aktivität nicht scheitern. Schedule-to-start-, Schedule-to-close- und Workflow-Fristen laufen weiter, sodass Warten ein konfiguriertes Zeitlimit aufbrauchen kann.

Kombinieren Sie die Server-Grenze mit begrenzten Aktivitätsversuchen und Backoff. Dieses Python-SDK-2.9.0-Beispiel setzt einen asynchronen gemeinsamen Breaker und Zahlungsclient Ihrer Anwendung aus `myapp.payments` voraus. Begrenzen Sie dort I/O und verwenden stabile Idempotenz. Registrieren Sie `charge` auf dem `payments`-Worker in `production` und `PaymentWorkflow` auf dessen Workflow-Worker:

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

Ein offener Anwendungs-Breaker löst vor der Zahlung `NonRetryableError` aus. Gewöhnliche wiederholbare Zahlungsfehler dürfen höchstens drei Versuche mit festgelegtem Backoff verwenden. Die ursprünglichen Zeitlimits können vorher ablaufen. Bei Bedarf fängt der Workflow den endgültigen Aktivitätsfehler ab; ein unbehandelter endgültiger Fehler kann ihn schließen. Wählen Sie die gesamte Workflow-Frist separat.

## Worker-Slots registrieren {#worker-slot-registration}

Um Python-Workflow- und Aktivitäts-Handlern unabhängige Prozessressourcen zu geben,
verwenden Sie das [Beispiel mit getrennten Worker-Prozessen](https://python.durable-workflow.com/guides/separate-workers/).
Wählen Sie die registrierten Handler-Listen zur Rollentrennung. Halten Sie beide
Nebenläufigkeitswerte positiv und verwenden Sie Server-Grenzen, wenn die Summe
über Prozesse hinweg begrenzt sein muss.

Python-Worker stellen lokale Semaphore über `Worker(...)` bereit und senden dieselben Werte bei der Registrierung:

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

Senden Sie für eigene HTTP-Worker die Slot-Felder an `POST /api/worker/register`:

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

## Zulassung untersuchen {#inspect-admission}

Verwenden Sie die CLI zur Diagnose:

```bash
dw task-queue:list
dw task-queue:describe payments
dw task-queue:describe payments --json | jq '.admission'
```

Der Server bietet dieselben Daten über:

- `GET /api/task-queues`
- `GET /api/task-queues/{name}`

Eine Zulassungsnutzlast hat drei Abschnitte:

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

## Statusreferenz {#status-reference}

| Abschnitt | Status | Bedeutung |
|---------|--------|---------|
| Workflow/Aktivität | `accepting` | Aktive Worker haben freie Slots, und keine Server-Grenze ist erreicht. |
| Workflow/Aktivität | `saturated` | Alle registrierten Worker-Slots sind verleast, selbst wenn keine Server-Grenze konfiguriert ist. |
| Workflow/Aktivität | `no_slots` | Aktive Worker haben null Slots für diese Task-Art registriert. |
| Workflow/Aktivität | `no_active_workers` | Kein aktiver, nicht veralteter Worker fragt diese Warteschlange ab. |
| Abfrage | `accepting` | Die Warteschlange ausstehender Abfrage-Tasks hat noch Kapazität. |
| Abfrage | `full` | Ausstehende Abfrage-Tasks haben `DW_QUERY_TASK_MAX_PENDING_PER_QUEUE` erreicht; neue Abfragen liefern HTTP `429`. |

## Vorgehen zur Abstimmung {#tuning-pattern}

1. Bemessen Sie Worker-Slots zunächst nach dem Prozess: CPU-lastige Workflow-Tasks haben gewöhnlich geringere Werte als E/A-lastige Aktivitäts-Tasks.
7. Untersuchen Sie unter Last `dw task-queue:describe <queue>`. `saturated` bedeutet: Worker-Kapazität erhöhen oder Workflow-Auffächerung senken. `throttled` bedeutet, dass eine Grenze aktiver Leases oder der Zuweisungsrate wirkt. `no_active_workers` bedeutet, dass die Warteschlange keinen gesunden Abfrager hat.

## Verwandte Leitfäden {#related-guides}

- [Server](/docs/polyglot/server)
- [CLI](/docs/polyglot/cli)
- [Python SDK](/docs/polyglot/python)
- [Worker-Protokoll](/docs/polyglot/worker-protocol)
