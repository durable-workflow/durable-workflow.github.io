---
title: Files de tâches
description: Comment les tâches parviennent à vos workers, comment limiter ce qui s’exécute en même temps, et que faire quand une file de tâches attend.
tags:
  - task-queues
  - workers
  - operations
keywords:
  - file de tâches
  - emplacements de worker
  - limite de concurrence
  - aucun worker actif
---

# Files de tâches {#task-queue-admission}

Une file de tâches est un nom, par exemple `orders`. Un workflow ou une activité
est placé dans une file, et un worker prend des tâches dans les files pour
lesquelles vous le démarrez. Vous n’avez pas à créer de file. Elle existe dès
que quelqu’un utilise son nom.

Gardez une seule file tant que vous n’avez pas de raison d’en avoir une deuxième :

- **Un autre programme ou un autre langage exécute l’activité.** Donnez à chacun
  sa propre file.
- **Un système externe ne supporte que quelques appels à la fois.** Voir [plus
  bas](#retry-load-and-downstream-budgets).
- **Certains travaux ne doivent pas attendre derrière d’autres,** par exemple
  derrière une importation nocturne.

Pour séparer des clients ou des environnements, utilisez plutôt les [espaces de
noms](./namespace-auth-workers.md).

## Comment une tâche parvient à un worker {#task-matching}

Un worker demande au Server des tâches de sa file. Le Server lui en donne une
qu’il peut exécuter : le type de workflow ou d’activité doit être enregistré
dans ce worker, et son [identifiant de build](./worker-build-id-rollout.md) doit
correspondre. Le worker garde la tâche pendant un temps limité, qu’il prolonge
tant qu’il travaille.

Si le worker s’arrête brutalement, ce temps s’écoule. Une tâche de workflow passe
alors à un autre worker. Une activité obtient une nouvelle tentative, sauf si sa
[politique de relance](../defining-workflows/activities.md#options) n’en autorise
plus.

## Limiter ce qui s’exécute en même temps {#worker-slots}

Chaque processus worker a un nombre d’emplacements pour les tâches de workflow
et pour les activités. Quand ils sont tous occupés, les tâches attendent dans la
file.

| SDK | Tâches de workflow | Activités |
| --- | --- | --- |
| Go | `MaxConcurrentWorkflowTasks`, 10 | `MaxConcurrentActivityTasks`, 10 |
| PHP | Une tâche à la fois par processus, démarrez donc plus de processus | De même |
| Python | `max_concurrent_workflow_tasks`, 10 | `max_concurrent_activity_tasks`, 10 |
| Rust | `.max_concurrent_workflow_tasks()`, 10 | `.max_concurrent_activity_tasks()`, 10 |
| TypeScript | `maxConcurrentWorkflowTasks`, 4 | `maxConcurrentActivityTasks`, 8 |

Plus de processus signifie plus d’emplacements. Si une file ne doit pas dépasser
une limite, multipliez les deux nombres.

## Protéger un système externe {#retry-load-and-downstream-budgets}

Un prestataire de paiement autorise dix appels à la fois. Placez l’activité dans
une file à part, `payments`, et démarrez pour elle des workers avec dix
emplacements au total. Tous les workflows peuvent utiliser cette file, et
ensemble ils ne font jamais plus de dix appels à la fois.

- **Les emplacements limitent les appels simultanés, pas les appels par
  minute.** Pour cela, utilisez un limiteur de débit dans l’activité.
- **Attendre n’est pas un échec,** mais les limites de temps pour le démarrage
  de l’activité et pour l’activité entière continuent de courir.
- **Une [activité locale](../features/local-activities.md) ignore cette
  limite,** car elle s’exécute dans le worker de workflow.

Quand le système externe est en panne, retenez ses activités et laissez-les
reprendre plus tard :

```bash
dw task-queue:pause-activities payments --reason='payment provider is down'
dw task-queue:resume-activities payments
```

## Quand des tâches attendent {#status-reference}

```bash
dw task-queue:describe payments
```

| État | Signification | Que faire |
| --- | --- | --- |
| `accepting` | Des workers ont des emplacements libres | Si une tâche attend quand même, vérifiez qu’un worker a enregistré son type |
| `saturated` | Tous les emplacements sont occupés | Démarrez plus de workers, ou donnez-leur plus d’emplacements |
| `no_slots` | Les workers n’ont pas d’emplacements pour ce genre de tâche | Vérifiez les paramètres du worker |
| `no_active_workers` | Aucun worker ne demande de tâches de cette file | Démarrez-en un, et comparez le nom de la file, l’espace de noms et l’adresse du Server |
| `full` | 16 [requêtes de lecture](../features/queries.md) sont ouvertes. Les suivantes attendent une place et reçoivent `query_task_queue_full` si aucune ne se libère à temps | Envoyez moins de requêtes de lecture, ou démarrez plus de workers |

`dw debug workflow <workflow-id>` indique la file et le type qu’attend un
workflow ouvert.

## Déplacer une activité vers une autre file {#recorded-activity-queues}

La file est enregistrée quand une étape est planifiée. Un changement dans votre
code ne s’applique donc qu’aux nouvelles étapes. Pour celles qui attendent déjà,
gardez un worker sur l’ancienne file :

1. Démarrez des workers pour la nouvelle file.
2. Déployez le code de workflow qui nomme la nouvelle file.
3. Gardez les anciens workers jusqu’à ce que
   `dw task-queue:retirement <old queue>` indique que plus rien n’en a besoin.

Si vous les avez arrêtés trop tôt, redémarrez-en un pour l’ancienne file.
Réparer le workflow ne déplace pas l’activité.
