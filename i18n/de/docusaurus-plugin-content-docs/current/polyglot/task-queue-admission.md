---
sidebar_position: 6
title: Task-Warteschlangenzulassung
description: Worker-Slots bemessen, gehaltene Abfragen begrenzen und auf dem Server ablesen, warum eine Task-Warteschlange wartet.
tags:
  - admission
  - operations
  - task-queues
  - bounded-growth
keywords:
  - Task-Warteschlangenzulassung
  - Worker-Slots
  - begrenzte Worker-Warteschlangen
---

# Task-Warteschlangenzulassung {#task-queue-admission}

Die Task-Warteschlangenzulassung verhindert, dass eine Warteschlange, ein Mandant oder eine nachgelagerte Abhängigkeit die gesamte Worker-Flotte verbraucht. Sie besteht aus drei Teilen:

- Worker-Registrierungen melden lokale Workflow- und Aktivitäts-Slots.
- Jeder Server-Knoten kann begrenzen, wie viele Worker-Abfragen er offen hält.
- Abfrage-Tasks haben eine begrenzte Warteschlange für ausstehende Tasks, damit synchrone Lesezugriffe schnell fehlschlagen, statt unbegrenzt zu wachsen.

Zulassung baut auf dem Matching-Vertrag auf. [Task-Zuordnung und -Zuweisung](/docs/polyglot/task-matching-dispatch) erklärt, wie bereite Arbeit gefunden und geleast wird.

## Wie das Budget angewendet wird {#how-the-budget-is-applied}

Workflow- und Aktivitätsabfragen beginnen mit den Workern, die aktuell für einen Namespace und eine Task-Warteschlange registriert sind. Jeder Worker meldet `max_concurrent_workflow_tasks` und `max_concurrent_activity_tasks`. Der Server summiert aktive, nicht veraltete Worker, um die registrierte Slot-Kapazität der Warteschlange zu berechnen. Wie viele Tasks gleichzeitig laufen, begrenzt die Anzahl der Slots und Worker. Eine eigene Grenze für Leases oder die Zuweisungsrate hat der Server nicht.

`DW_WORKER_LONG_POLL_MAX_CONCURRENT` begrenzt die Workflow- und Aktivitätsabfragen, die ein Knoten offen hält, und `DW_QUERY_TASK_POLL_MAX_CONCURRENT` seine Abrufe von Abfrage-Tasks. Eine Abfrage, die jenseits der Grenze warten müsste, erhält HTTP `429` mit `long_poll_capacity_exhausted` und `Retry-After: 1`. Ohne Wert gibt es keine Grenze. Siehe die [Konfigurationsreferenz](./server-config-reference.md#native-server-3x).

Der Server hält eine Workflow-Abfrage (Query), bis ein Worker sie beantwortet. Ein Namespace kann 16 ausstehende oder geleaste Abfrage-Tasks haben. Weitere Abfragen erhalten HTTP `429` mit `query_task_queue_full`.

## Wiederholungslast und Budgets für nachgelagerte Dienste {#retry-load-and-downstream-budgets}

Erstversuche und Wiederholungen belegen gleichermaßen einen Worker-Slot. Sind alle Slots belegt, wartet die bereite Arbeit. Das Warten lässt die Aktivität nicht scheitern, aber Schedule-to-start-, Schedule-to-close- und Workflow-Fristen laufen weiter, sodass Warten ein Zeitlimit aufbrauchen kann.

Um eine API mit Ratenbegrenzung zu schützen, geben Sie ihren Aktivitäten eine eigene Task-Warteschlange und deren Workern nur wenige Aktivitäts-Slots. Slots begrenzen, wie viele Aufrufe gleichzeitig laufen, nicht wie viele pro Minute. Ein Aktivitätsversuch kann außerdem mehrere HTTP-Aufrufe erzeugen, wenn die Aktivität oder der HTTP-Client intern wiederholt; begrenzen Sie diese separat.

Kombinieren Sie die Slots mit begrenzten Aktivitätsversuchen und Backoff. Dieses Python-SDK-2.9.0-Beispiel setzt einen asynchronen gemeinsamen Breaker und Zahlungsclient Ihrer Anwendung aus `myapp.payments` voraus. Begrenzen Sie dort I/O und verwenden Sie stabile Idempotenz. Registrieren Sie `charge` auf dem `payments`-Worker in `production` und `PaymentWorkflow` auf dessen Workflow-Worker:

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

Führen Sie geschützte Aufrufe nachgelagerter Dienste in **gewöhnlichen Aktivitäten über die Warteschlange** aus. Eine [lokale Aktivität](./portable-worker-affinity.md) läuft im Workflow-Worker und nutzt die Aktivitätswarteschlange nicht, daher begrenzen deren Slots sie nicht.

## Worker-Slots registrieren {#worker-slot-registration}

Um Python-Workflow- und Aktivitäts-Handlern unabhängige Prozessressourcen zu geben,
verwenden Sie das [Beispiel mit getrennten Worker-Prozessen](https://python.durable-workflow.com/guides/separate-workers/).
Wählen Sie die registrierten Handler-Listen zur Rollentrennung. Halten Sie beide
Nebenläufigkeitswerte positiv.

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

Worker-Slots beschreiben, was aktive Worker aktuell verarbeiten können. Mehr Worker bedeuten mehr Slots. Planen Sie daher Slots pro Prozess und Anzahl der Prozesse zusammen, wenn eine Warteschlange eine Obergrenze braucht.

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

Eine Zulassungsnutzlast hat drei Abschnitte. Dieses Beispiel lässt die `server_*`-Felder weg, deren Grenzen immer `null` sind:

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
| Workflow/Aktivität | `accepting` | Aktive Worker haben freie Slots. |
| Workflow/Aktivität | `saturated` | Alle registrierten Worker-Slots sind verleast. |
| Workflow/Aktivität | `no_slots` | Aktive Worker haben null Slots für diese Task-Art registriert. |
| Workflow/Aktivität | `no_active_workers` | Kein aktiver, nicht veralteter Worker fragt diese Warteschlange ab. |
| Abfrage | `accepting` | Die Warteschlange ausstehender Abfrage-Tasks hat noch Kapazität. |
| Abfrage | `full` | Der Namespace hat 16 ausstehende oder geleaste Abfrage-Tasks. Neue Abfragen liefern HTTP `429`. |

## Vorgehen zur Abstimmung {#tuning-pattern}

1. Bemessen Sie Worker-Slots zunächst nach dem Prozess: CPU-lastige Workflow-Tasks haben gewöhnlich geringere Werte als E/A-lastige Aktivitäts-Tasks.
2. Geben Sie Arbeit, die eine API mit Ratenbegrenzung oder eine gemeinsame Datenbank aufruft, eine eigene Task-Warteschlange und wenige Aktivitäts-Slots.
3. Untersuchen Sie unter Last `dw task-queue:describe <queue>`. `saturated` bedeutet: Worker-Kapazität erhöhen oder Workflow-Auffächerung senken. `no_active_workers` bedeutet, dass die Warteschlange keinen gesunden Abfrager hat.
4. Halten Sie neue Aktivitätsarbeit mit `dw task-queue:pause-activities <queue>` zurück, solange eine Abhängigkeit ausgefallen ist, und geben Sie sie mit `dw task-queue:resume-activities <queue>` wieder frei.

## Verwandte Leitfäden {#related-guides}

- [Server](/docs/polyglot/server)
- [CLI](/docs/polyglot/cli)
- [Python SDK](/docs/polyglot/python)
- [Worker-Protokoll](/docs/polyglot/worker-protocol)
