---
sidebar_position: 6
title: Admission des files de tâches
description: Régler les emplacements des workers, les budgets des files côté serveur et la contre-pression des tâches de requête de lecture du serveur autonome.
tags:
  - admission
  - operations
  - task-queues
  - bounded-growth
keywords:
  - admission des files de tâches
  - budget de distribution
  - limites des files
  - files de workers bornées
---

# Admission des files de tâches {#task-queue-admission}

L'admission empêche une file, un locataire ou une dépendance aval de consommer
toute la flotte de workers. Durable Workflow expose l'admission en trois couches :

- les inscriptions des workers annoncent des emplacements locaux de workflow et d'activité ;
- les tâches de requête de lecture disposent d'une file d'attente bornée pour
  que les lectures synchrones échouent rapidement au lieu de croître sans limite.

L'admission se superpose au contrat d'appariement. Lisez
[Appariement et distribution des tâches](/docs/polyglot/task-matching-dispatch)
pour comprendre comment le travail prêt est découvert et loué avant que ces
budgets décident si la prochaine tâche est autorisée à passer.

## Application du budget {#how-the-budget-is-applied}

L'interrogation des tâches de workflow et d'activité part des workers
actuellement inscrits pour un espace de noms et une file de tâches. Chaque
worker annonce `max_concurrent_workflow_tasks` et
`max_concurrent_activity_tasks`. Le serveur additionne les workers actifs non
périmés pour calculer la capacité d'emplacements inscrite de la file.

## Charge des nouvelles tentatives et budgets du service dépendant {#retry-load-and-downstream-budgets}

**Premiers essais et nouvelles tentatives comptent tous** dans les plafonds de dispatch par file, namespace et groupe. Le plafond couvre les tentatives de tâches d’activité effectivement acquises entre workflows, pas seulement les réessais. Un plafond plein laisse le travail attendre sans faire échouer l’activité à lui seul. Les délais schedule-to-start, schedule-to-close et ceux du workflow continuent ; l’attente peut donc épuiser un timeout configuré.

Combinez ce plafond Server avec des tentatives et un backoff bornés. Cet exemple Python SDK 2.9.0 suppose que votre application fournit un breaker partagé asynchrone et un client de paiement via `myapp.payments` ; bornez les I/O et utilisez une idempotence stable dans ce client. Enregistrez `charge` sur le worker `payments` de `production`, et `PaymentWorkflow` sur son worker de workflows :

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

Un breaker applicatif ouvert lève `NonRetryableError` avant le paiement ; les erreurs réessayables peuvent utiliser au plus trois tentatives avec le backoff configuré. Les timeouts d’origine peuvent expirer avant. Le workflow peut intercepter l’échec final selon le métier ; un échec final non intercepté peut le fermer. Choisissez séparément le délai global du workflow.

## Inscription des emplacements des workers {#worker-slot-registration}

Pour donner aux gestionnaires Python de workflows et d'activités des
ressources de processus indépendantes, utilisez l'[exemple de processus worker
séparés](https://python.durable-workflow.com/guides/separate-workers/).
Choisissez les listes de gestionnaires inscrits pour séparer les rôles.
Gardez les deux valeurs de concurrence positives et appliquez des plafonds
serveur si le total entre processus doit être borné.

Les workers Python exposent les sémaphores locaux via `Worker(...)` et
envoient les mêmes valeurs à l'inscription :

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

Pour les workers HTTP personnalisés, envoyez les champs d'emplacements à
`POST /api/worker/register` :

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

## Inspecter l'admission {#inspect-admission}

Utilisez la CLI pour le débogage :

```bash
dw task-queue:list
dw task-queue:describe payments
dw task-queue:describe payments --json | jq '.admission'
```

Le serveur expose les mêmes données via :

- `GET /api/task-queues`
- `GET /api/task-queues/{name}`

Une charge utile d'admission comporte trois sections :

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

## Référence des états {#status-reference}

| Section | État | Signification |
|---------|--------|---------|
| Workflow/activité | `accepting` | Les workers actifs ont des emplacements disponibles et aucun plafond serveur n'est atteint. |
| Workflow/activité | `saturated` | Tous les emplacements inscrits des workers sont sous bail, même sans plafond serveur configuré. |
| Workflow/activité | `no_slots` | Les workers actifs ont inscrit zéro emplacement pour ce type de tâche. |
| Workflow/activité | `no_active_workers` | Aucun worker actif non périmé n'interroge cette file. |
| Requête de lecture | `accepting` | La file des tâches de requête en attente dispose encore de capacité. |
| Requête de lecture | `full` | Les tâches de requête en attente ont atteint `DW_QUERY_TASK_MAX_PENDING_PER_QUEUE` ; les nouvelles requêtes renvoient HTTP `429`. |

## Méthode de réglage {#tuning-pattern}

1. Dimensionnez d'abord les emplacements des workers selon le processus : le
   nombre de tâches de workflow limitées par le CPU est généralement inférieur
   à celui des tâches d'activité riches en entrées/sorties.
7. Inspectez `dw task-queue:describe <queue>` sous charge. `saturated` indique
   qu'il faut ajouter de la capacité worker ou réduire le parallélisme du
   workflow. `throttled` indique qu'un plafond de baux actifs ou de débit de
   distribution remplit son rôle. `no_active_workers` indique que la file n'a
   aucun demandeur sain.

## Guides associés {#related-guides}

- [Serveur](/docs/polyglot/server)
- [CLI](/docs/polyglot/cli)
- [SDK Python](/docs/polyglot/python)
- [Protocole worker](/docs/polyglot/worker-protocol)
