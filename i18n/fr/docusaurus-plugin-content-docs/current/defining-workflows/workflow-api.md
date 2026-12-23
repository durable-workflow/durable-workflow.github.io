---
sidebar_position: 6
title: API des workflows
sidebar_label: API des workflows
description: Référence commune à tous les SDK des opérations durables que le code de workflow peut appeler, des commandes du Server qu’elles enregistrent, et des noms de chacune en Go, PHP, Python, Rust et TypeScript.
tags:
  - reference
  - workflows
  - api
keywords:
  - API des workflows
  - commandes de workflow
  - référence SDK durable workflow
---

# API des workflows {#workflow-api}

Cette page fait correspondre chaque opération durable que le code de workflow
peut appeler à la commande du Server qu’elle enregistre et à son nom dans
chaque SDK. Pour le comportement de chaque opération, lisez sa page dédiée :

- [Workflows](./workflows.md) pour la forme d’un workflow et le modèle de
  relecture.
- [Activités](./activities.md) pour les effets de bord, les relances et le
  routage.
- [Activités locales](../features/local-activities.md) pour le travail
  d’activité court dans le worker de workflow.
- [Signaux](../features/signals.md), [Mises à jour](../features/updates.md) et
  [Requêtes de lecture](../features/queries.md) pour les messages envoyés à un
  workflow.
- [Temporisateurs](../features/timers.md),
  [Attentes de condition](../features/condition-waits.md) et
  [Continue As New](../features/continue-as-new.md) pour le flux de contrôle de
  longue durée.

Chaque guide de SDK donne les signatures complètes :
[Go](../polyglot/go.md), [PHP](../polyglot/php.md),
[Python](../polyglot/python.md), [Rust](../polyglot/rust.md) et
[TypeScript](../polyglot/typescript.md).

## Ce que le Server accepte {#what-the-server-accepts}

Le code de workflow n’appelle jamais directement le Server. Un appel durable
amène le SDK à ajouter une commande à la complétion de la tâche de workflow, et
le Server valide et enregistre la liste entière en une seule transaction.
Consultez [Types de commandes](../polyglot/worker-protocol.md#command-types)
pour les champs de chaque commande.

| Commande | Effet enregistré |
| --- | --- |
| `schedule_activity` | Planifie une tâche d’activité avec sa file, sa politique de relance et ses délais d’expiration. |
| `record_local_activity` | Enregistre le résultat d’une activité que le worker a exécutée pendant la tâche de workflow. |
| `start_timer` | Planifie un temporisateur durable. |
| `start_child_workflow` | Démarre une exécution de workflow enfant avec son propre identifiant de workflow. |
| `open_signal_wait`, `open_condition_wait` | Enregistre que l’exécution attend un signal ou une condition, avec un délai d’expiration facultatif. |
| `signal_external_workflow` | Envoie un signal à un autre workflow. |
| `record_side_effect` | Enregistre une valeur calculée une seule fois par le code de workflow. |
| `record_version_marker` | Enregistre une décision de versionnage ou de patch. |
| `upsert_memo`, `upsert_search_attributes` | Met à jour le mémo de l’exécution ou ses attributs de recherche indexés. |
| `complete_update`, `fail_update` | Clôt une mise à jour acceptée avec un résultat ou un échec. |
| `complete_workflow`, `fail_workflow`, `continue_as_new` | Ferme l’exécution. Une complétion contient au plus une de ces commandes. |

Le Server refuse la complétion entière, et n’en enregistre rien, quand un type
de commande est inconnu (`422`, `unsupported_workflow_command`), qu’une
commande est invalide (`422` avec les champs en erreur), ou que les commandes
dépasseraient une [limite structurelle](../constraints/structural-limits.md).

## Opérations durables par SDK {#durable-operations-by-sdk}

<span id="durable-command-surface"></span>

| Opération | Go | PHP | Python | Rust | TypeScript |
| --- | --- | --- | --- | --- | --- |
| Appeler une activité | `workflow.CallActivity`, `workflow.CallActivityWithOptions` | `$context->activity()` | `ctx.schedule_activity()` | `ctx.activity()`, `ctx.activity_with_options()`, `ctx.activity_typed()` | `ctx.activity()` |
| Exécuter une activité locale | `workflow.CallLocalActivity` | `$context->localActivity()` | `ctx.local_activity()` | `ctx.local_activity()` | `ctx.localActivity()` |
| Démarrer un workflow enfant | `workflow.CallChildWorkflow` | `$context->childWorkflow()` | `ctx.start_child_workflow()` | `ctx.start_child_workflow()` | `ctx.child()` |
| Attendre un délai | `workflow.Sleep` | `$context->sleep()` | `ctx.sleep()`, `ctx.start_timer()` | `ctx.sleep()`, `ctx.start_timer()` | `ctx.sleep()` |
| Attendre une condition | `workflow.AwaitCondition` | `$context->waitCondition()` | `ctx.wait_condition()` | `ctx.wait_condition()` | `ctx.condition()` |
| Recevoir un signal | `workflow.AwaitSignal`, `worker.RegisterSignal` | méthode `#[Signal]`, `$context->signals()` | méthode `@workflow.signal` | `ctx.next_signal()`, `ctx.signals()` | `ctx.waitForSignal()`, `ctx.setSignalHandler()` |
| Répondre à une requête de lecture | `worker.RegisterQuery` | méthode `#[Query]` | méthode `@workflow.query` | `Worker::register_query` | `ctx.setQueryHandler()` |
| Traiter une mise à jour | `worker.RegisterUpdate`, `worker.RegisterUpdateValidator` | méthodes `#[Update]` et `#[UpdateValidator]` | méthodes `@workflow.update` et `@workflow.update_validator` | `Worker::register_update`, `Worker::register_update_validator` | `ctx.setUpdateHandler()` |
| Envoyer un signal à un autre workflow | `workflow.SignalExternalWorkflow` | `$context->signalExternalWorkflow()` | `ctx.signal_external_workflow()` | `ctx.signal_external_workflow()` | `ctx.signalExternalWorkflow()` |
| Exécuter des branches ensemble | `workflow.Parallel`, `workflow.All` | `$context->all()`, `$context->parallel()` | `ctx.parallel()` | `ctx.parallel()`, `ctx.join()` | `ctx.all()`, `ctx.allSettled()` |
| Prendre la première qui se termine | `workflow.Select` | `$context->select()` | `ctx.select()` | `ctx.select()`, `ctx.select_keyed()` | `ctx.race()`, `ctx.any()` |
| Enregistrer un effet de bord | `workflow.SideEffect` | `$context->sideEffect()` | `ctx.side_effect()` | `ctx.side_effect()` | `ctx.sideEffect()` |
| Valeurs aléatoires sûres à la relecture | `workflow.RandomInt64`, `workflow.RandomUUID` | `$context->sideEffect()` | `ctx.random()`, `ctx.uuid4()`, `ctx.uuid7()` | `ctx.uuid_v4()` | `ctx.sideEffect()` |
| Heure sûre à la relecture | `ctx.Now()` | `$context->replayNow()` | `ctx.replay_now()` | `ctx.replay_now()` | Non fourni ; transmettez les heures en entrée |
| Versionner une modification de code | `workflow.Patched`, `workflow.DeprecatePatch` | `$context->getVersion()`, `$context->patched()`, `$context->deprecatePatch()` | `ctx.get_version()`, `ctx.patched()`, `ctx.deprecate_patch()` | `ctx.get_version()`, `ctx.patched()`, `ctx.deprecate_patch()` | `ctx.getVersion()`, `ctx.patched()` |
| Mettre à jour le mémo | Non fourni | `$context->upsertMemo()` | `ctx.upsert_memo()` | `ctx.upsert_memo()` | `ctx.upsertMemo()` |
| Mettre à jour les attributs de recherche | Non fourni | `$context->upsertSearchAttributes()` | `ctx.upsert_search_attributes()` | `ctx.upsert_search_attributes()` | `ctx.upsertSearchAttributes()` |
| Continuer sous une nouvelle exécution | `workflow.ContinueAsNew` | `$context->continueAsNew()` | `ctx.continue_as_new()` | `ctx.continue_as_new()` | `ctx.continueAsNew()` |
| Lire les identifiants de workflow et d’exécution | Non fourni | `$context->workflowId`, `$context->runId` | `ctx.workflow_id`, `ctx.run_id` | `ctx.workflow_identity()` | `ctx.workflowId`, `ctx.runId` |
| Journaliser sans doublons à la relecture | `ctx.Logger()` | `$context->logger()` | `ctx.logger` | `ctx.logger()` | `ctx.logger` |
| Compenser avec une saga | `workflow.NewSaga` | `$context->saga()` | `ctx.saga()` | `ctx.saga()` | Non fourni |

Revenir de la fonction de workflow enregistre `complete_workflow`, et un échec
non intercepté enregistre `fail_workflow`. Les portées d’annulation, les flux
de workflow et les opérations de service sont traités sur leurs propres pages :
[Annulation](../features/cancel-and-terminate.md),
[Flux de workflow](../polyglot/workflow-streams.md) et
[Opérations de service](../polyglot/service-operations.md).

L’[index des capacités](/docs/capabilities/) liste la prise en charge de chaque
fonctionnalité par chaque SDK, y compris celles que ce tableau marque comme non
fournies.
