---
title: Task-Queues
description: Wie Tasks zu Ihren Workern gelangen, wie Sie begrenzen, was gleichzeitig läuft, und was zu tun ist, wenn eine Task-Queue wartet.
tags:
  - task-queues
  - workers
  - operations
keywords:
  - Task-Queue
  - Worker-Slots
  - Grenze für Gleichzeitigkeit
  - keine aktiven Worker
---

# Task-Queues {#task-queue-admission}

Eine Task-Queue ist ein Name, zum Beispiel `orders`. Ein Workflow oder eine
Aktivität kommt in eine Queue, und ein Worker holt Tasks aus den Queues, für die
Sie ihn starten. Sie müssen eine Queue nicht anlegen. Sie existiert, sobald
jemand ihren Namen verwendet.

Bleiben Sie bei einer Queue, bis Sie einen Grund für eine zweite haben:

- **Ein anderes Programm oder eine andere Sprache führt die Aktivität aus.**
  Geben Sie jedem eine eigene Queue.
- **Ein externes System verträgt nur wenige Aufrufe gleichzeitig.** Siehe
  [unten](#retry-load-and-downstream-budgets).
- **Manche Arbeit darf nicht hinter anderer warten,** zum Beispiel hinter einem
  nächtlichen Import.

Für getrennte Kunden oder Umgebungen verwenden Sie stattdessen
[Namespaces](./namespace-auth-workers.md).

## Wie ein Task zu einem Worker gelangt {#task-matching}

Ein Worker fragt den Server nach Tasks seiner Queue. Der Server gibt ihm einen,
den er ausführen kann: Der Workflow- oder Aktivitätstyp muss in diesem Worker
registriert sein, und seine [Build-ID](./worker-build-id-rollout.md) muss
passen. Der Worker behält den Task für eine begrenzte Zeit und verlängert sie,
während er arbeitet.

Wenn der Worker ausfällt, läuft die Zeit ab. Ein Workflow-Task geht dann an einen
anderen Worker. Eine Aktivität bekommt einen weiteren Versuch, es sei denn, ihre
[Wiederholungsrichtlinie](../defining-workflows/activities.md#options) erlaubt
keinen mehr.

## Begrenzen, was gleichzeitig läuft {#worker-slots}

Jeder Worker-Prozess hat eine Anzahl Slots für Workflow-Tasks und für
Aktivitäten. Sind alle belegt, warten Tasks in der Queue.

| SDK | Workflow-Tasks | Aktivitäten |
| --- | --- | --- |
| Go | `MaxConcurrentWorkflowTasks`, 10 | `MaxConcurrentActivityTasks`, 10 |
| PHP | Ein Task gleichzeitig pro Prozess, starten Sie also mehr Prozesse | Ebenso |
| Python | `max_concurrent_workflow_tasks`, 10 | `max_concurrent_activity_tasks`, 10 |
| Rust | `.max_concurrent_workflow_tasks()`, 10 | `.max_concurrent_activity_tasks()`, 10 |
| TypeScript | `maxConcurrentWorkflowTasks`, 4 | `maxConcurrentActivityTasks`, 8 |

Mehr Prozesse bedeuten mehr Slots. Wenn eine Queue eine Grenze nicht
überschreiten darf, multiplizieren Sie beide Zahlen.

## Ein externes System schützen {#retry-load-and-downstream-budgets}

Ein Zahlungsanbieter erlaubt zehn Aufrufe gleichzeitig. Legen Sie die Aktivität
in eine eigene Queue namens `payments` und starten Sie dafür Worker mit
insgesamt zehn Slots. Alle Workflows können diese Queue verwenden, und zusammen
machen sie nie mehr als zehn Aufrufe gleichzeitig.

- **Slots begrenzen gleichzeitige Aufrufe, nicht Aufrufe pro Minute.** Dafür
  brauchen Sie einen Rate-Limiter in der Aktivität.
- **Warten ist kein Fehler,** aber die Zeitlimits für den Start der Aktivität
  und für die gesamte Aktivität laufen weiter.
- **Eine [lokale Aktivität](../features/local-activities.md) hält sich nicht an
  diese Grenze,** weil sie im Workflow-Worker läuft.

Wenn das externe System ausfällt, halten Sie seine Aktivitäten an und lassen Sie
sie später weiterlaufen:

```bash
dw task-queue:pause-activities payments --reason='payment provider is down'
dw task-queue:resume-activities payments
```

## Wenn Tasks warten {#status-reference}

```bash
dw task-queue:describe payments
```

| Status | Bedeutung | Was zu tun ist |
| --- | --- | --- |
| `accepting` | Worker haben freie Slots | Wenn ein Task trotzdem wartet, prüfen Sie, ob ein Worker seinen Typ registriert hat |
| `saturated` | Alle Slots sind belegt | Starten Sie mehr Worker oder geben Sie ihnen mehr Slots |
| `no_slots` | Die Worker haben keine Slots für diese Art von Task | Prüfen Sie die Einstellungen des Workers |
| `no_active_workers` | Kein Worker fragt nach Tasks dieser Queue | Starten Sie einen und vergleichen Sie den Namen der Queue, den Namespace und die Adresse des Servers |
| `full` | 16 [Abfragen](../features/queries.md) sind offen. Weitere warten auf einen Platz und bekommen `query_task_queue_full`, wenn keiner rechtzeitig frei wird | Senden Sie weniger Abfragen oder starten Sie mehr Worker |

`dw debug workflow <workflow-id>` zeigt, auf welche Queue und welchen Typ ein
offener Workflow wartet.

## Eine Aktivität in eine andere Queue verlegen {#recorded-activity-queues}

Die Queue wird festgehalten, wenn ein Schritt eingeplant wird. Eine Änderung in
Ihrem Code gilt deshalb nur für neue Schritte. Für Schritte, die schon warten,
muss ein Worker auf der alten Queue bleiben:

1. Starten Sie Worker für die neue Queue.
2. Stellen Sie den Workflow-Code bereit, der die neue Queue nennt.
3. Behalten Sie die alten Worker, bis `dw task-queue:retirement <old queue>`
   meldet, dass nichts sie mehr braucht.

Wenn Sie sie zu früh angehalten haben, starten Sie wieder einen für die alte
Queue. Eine Reparatur des Workflows verschiebt die Aktivität nicht.
