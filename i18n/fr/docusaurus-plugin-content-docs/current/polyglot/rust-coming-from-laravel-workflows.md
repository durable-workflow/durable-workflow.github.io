---
sidebar_position: 6
title: Venir des workflows Laravel (Rust)
description: Déplacez les workflows de Laravel for Rust vers Durable Workflow avec le crate durable-workflow-laravel, et associez chaque concept de workflow à son équivalent dans Durable Workflow.
tags:
  - Rust
  - Laravel
  - migration
  - workers
keywords:
  - Laravel for Rust
  - laravel-rust
  - durable-workflow-laravel
  - migration de workflows Rust
  - cargo artisan
---

# Venir des workflows Laravel (Rust) {#coming-from-laravel-workflows-rust}

Laravel for Rust (`laravel-rust`) inclut des workflows durables. La méthode `handle` d’une struct
`#[workflow]` enregistre chaque `run.step` dans un stockage et reprend après la dernière étape
enregistrée. Cela suffit à beaucoup d’applications. Cette page s’adresse au moment où vous avez
besoin de plus qu’une suite d’étapes, d’attentes et de pauses sur une seule file. Par exemple
des workflows enfants, des signaux et des requêtes de lecture, des étapes parallèles,
continue-as-new, des heartbeats d’activité, la gestion des versions, des workers dans d’autres
langages, ou un runtime avec son propre historique et sa propre interface.

Durable Workflow s’exécute dans la même application. Le crate `durable-workflow-laravel` ajoute
un service provider, un point d’entrée `DurableWorkflow` injectable, une commande
`durable-workflow:work` et un fake de test. Les deux sortes de workflows peuvent coexister
pendant que vous les migrez un par un.

## Les concepts côte à côte {#concepts-side-by-side}

| Laravel for Rust | Durable Workflow | Remarques |
| --- | --- | --- |
| `#[workflow] impl Checkout { async fn handle(self, run: &Run) }` | `worker.register_typed_workflow("orders.checkout", checkout)` | Le corps du workflow est rejoué à partir de l’historique du Server. Il doit donc être déterministe. |
| `run.step("charge card", work)` | `ctx.activity_typed("orders.charge", input)` | Une activité s’exécute sur n’importe quel worker qui interroge sa file de tâches, avec sa propre politique de nouvelles tentatives et ses propres délais (`ActivityOptions`). |
| `Step::tries` / `Step::backoff` / `Step::timeout` | `ActivityOptions::retry_policy`, `start_to_close_timeout`, `schedule_to_close_timeout`, `heartbeat_timeout` | Les activités peuvent signaler leur progression par heartbeat et reprendre depuis un point de contrôle. |
| `run.sleep(3.days())` | `ctx.sleep(Duration::from_secs(3 * 86_400))` | Un temporisateur durable géré par le Server. |
| `run.wait_for::<T>(token)` et `workflow::resume(token, value)` | Un signal : `workflows.signal(id, "approve", value)` et, dans le workflow, `wait_condition!` sur `ctx.signals("approve")` | Les signaux sont adressés par ID de workflow et par nom, pas par un jeton. |
| `run.inbox_for::<T>(token)` et `Inbox::next` | Des signaux répétés lus avec `ctx.signals(name)`, ou un flux de messages (`ctx.message_stream(name)`) | Les deux conservent chaque valeur dans l’ordre d’arrivée. |
| `Wait::resume_url` / `webhook_url` | Une route de votre application qui appelle `DurableWorkflow::signal` ou `update` | Vous choisissez l’URL, son authentification et sa validation. |
| `Wait::timeout(5.days())` | `wait_condition!(ctx, "approved", timeout: Duration::from_secs(5 * 86_400), ...)` | Renvoie `ConditionWaitResult::TimedOut` au lieu de `None`. |
| `workflow::cancel(run_id)` | `workflows.cancel(id, Some("reason"))` | Des portées d’annulation coopérative sont aussi disponibles. |
| `workflow::find(run_id)` / `RunInfo` | `client.describe_workflow(id)`, l’historique d’exécution et Waterline | |
| `OnboardUser { .. }.start().await` | `workflows.start("users.onboard", input).await` | Démarre sur la file de tâches configurée avec un ID généré, sauf si `StartOptions` indique d’autres valeurs. |
| `workflow::fake()` et `assert_started` | `DurableWorkflow::fake(&app)` et `assert_workflow_started` | Voir [Tester avec le fake](#test-with-the-fake). |
| `cargo artisan queue:work` exécute les avancées | `cargo artisan durable-workflow:work` | Les workers interrogent le Server. Votre base de données n’a besoin d’aucune table de workflow. |

### Attendre une approbation {#waiting-for-an-approval}

Un workflow Laravel attend un jeton et reprend depuis une URL :

```rust
let decision = run.wait::<Decision>();
let approve = decision.resume_url(Decision::Approved)?.to_string();
run.step("email the manager", email(approve)).await?;
let decision = decision.timeout(3.days()).await?;
```

Dans Durable Workflow, le workflow attend un signal, et une route ordinaire l’envoie :

```rust
worker.register_typed_workflow("expenses.approve", |ctx, expense: Expense| async move {
    ctx.activity_typed::<_, ()>("expenses.email_manager", expense.clone()).await?;

    let signals = ctx.clone();
    let outcome = wait_condition!(
        ctx,
        "decision",
        timeout: Duration::from_secs(3 * 86_400),
        move || Ok(!signals.signals("decide")?.is_empty()),
    )
    .await?;

    Ok(outcome.is_timed_out())
});
worker.declare_workflow_signals("expenses.approve", &["decide"])?;
```

```rust
async fn decide(
    workflows: Inject<DurableWorkflow>,
    Params(id): Params<String>,
    Json(decision): Json<Decision>,
) -> laravel::Result<StatusCode> {
    workflows.signal(&id, "decide", decision).await?;

    Ok(StatusCode::ACCEPTED)
}
```

### Signaux reçus avant l’attente {#signals-before-the-wait}

`ctx.wait_signal` attend un signal livré après l’ouverture de l’attente. Un signal peut arriver
plus tôt, comme une approbation pendant qu’une activité précédente s’exécute encore. Dans ce
cas, attendez `ctx.signals(..)` avec `wait_condition!`, comme dans l’exemple ci-dessus.
`ctx.signals(name)` renvoie chaque signal de ce nom reçu par l’exécution. La condition voit donc
aussi les signaux livrés avant l’attente.

## Ce que vous gagnez {#what-you-gain}

- **Des workflows enfants** avec leur propre historique, leurs nouvelles tentatives, leurs
  politiques de fermeture du parent et leur annulation.
- **Des signaux, des requêtes de lecture et des mises à jour**. Envoyez des données, lisez
  l’état courant et modifiez l’état avec un résultat validé et confirmé.
- **Des étapes parallèles** avec `ctx.parallel`, `join` et `select`, avec une politique d’échec
  par groupe, et des sagas avec compensation.
- **Continue-as-new** pour les workflows longs et les boucles, avec des budgets de taille
  d’historique.
- **Des heartbeats et des points de contrôle confirmés** pour les activités longues.
- **La gestion des versions** avec `ctx.patched` et des tests de relecture
  (`durable_workflow::testing`) avant de déployer du code de workflow modifié.
- **Les patterns inbox et outbox**. Les flux de messages transportent les messages entrants dans
  l’ordre, et les effets de bord sont enregistrés une seule fois. Les patterns inbox et outbox
  viennent de Durable Workflow
  ([durable-workflow/workflow#309](https://github.com/durable-workflow/workflow/pull/309) et
  [#311](https://github.com/durable-workflow/workflow/pull/311), février 2026).
- **Des workers polyglottes**. Le même workflow peut appeler des activités écrites en PHP,
  Python ou Rust, car les payloads utilisent un seul schéma de valeurs Avro.
- **Un runtime dédié**. Le [Server](./server.md) auto-hébergé ou Durable Workflow Cloud conserve
  l’historique, les temporisateurs et les files de tâches, et **Waterline** affiche chaque
  exécution, son historique et ses échecs.

## Installation {#install}

Ajoutez le crate à votre application Laravel for Rust :

```toml
[dependencies]
# Until durable-workflow-laravel is on crates.io, take both Durable Workflow
# crates from its release tag, so they share one durable-workflow package.
# Laravel for Rust needs a newer compiler, so skip the core crate's default
# Rust 1.86 dependency pin, as the integration does.
durable-workflow = { git = "https://github.com/durable-workflow/sdk-rust", tag = "durable-workflow-laravel-0.1.0", default-features = false }
durable-workflow-laravel = { git = "https://github.com/durable-workflow/sdk-rust", tag = "durable-workflow-laravel-0.1.0" }
laravel = { package = "laravel-rust", version = "=0.1.2" }
```

## Enregistrer le provider {#register-the-provider}

Le code des workflows et des activités utilise des types et des macros du crate principal
`durable-workflow`. L’application en dépend donc aussi. L’intégration fixe une version exacte
de `laravel-rust`, car l’API de Laravel for Rust peut changer à chaque version mineure. Elle
demande la même version minimale de Rust que Laravel for Rust.

Enregistrez `DurableWorkflowServiceProvider` et ajoutez vos workflows et vos activités dans son
callback `worker` :

```rust
use durable_workflow_laravel::DurableWorkflowServiceProvider;

fn main() -> std::process::ExitCode {
    laravel::Application::configure()
        .with_providers(|providers| {
            providers.add(DurableWorkflowServiceProvider::new().worker(|mut worker, _app| {
                worker.register_typed_workflow("orders.checkout", |ctx, order_id: u64| async move {
                    ctx.activity_typed::<_, String>("orders.charge", order_id).await
                });
                worker.register_typed_activity("orders.charge", |_ctx, order_id: u64| async move {
                    Ok(format!("charged order {order_id}"))
                });
                Ok(worker)
            }));
        })
        .run()
}
```

Le callback `worker` reçoit le `durable_workflow::Worker` que `durable-workflow:work` exécute.
Il peut donc enregistrer des workflows, des activités, des requêtes de lecture et des mises à
jour, et définir n’importe quelle option du worker. Il reçoit aussi l’`Application`. Les
activités s’exécutent en dehors du contexte de requête de Laravel. Une activité qui a besoin
d’un service Laravel exécute son corps dans `app.scope(..)`.

Configurez la connexion avec `DURABLE_WORKFLOW_RUNTIME_URL`, `DURABLE_WORKFLOW_NAMESPACE`,
`DURABLE_WORKFLOW_TASK_QUEUE` et les variables d’identifiants `DURABLE_WORKFLOW_TOKEN`,
`DURABLE_WORKFLOW_CLIENT_TOKEN` et `DURABLE_WORKFLOW_WORKER_TOKEN`. Ces réglages forment la
section `DurableWorkflowConfig`. Le client de l’application ne reçoit jamais le jeton du worker.
Un processus web peut donc fonctionner sans l’identifiant du worker. Le
[README du crate](https://github.com/durable-workflow/sdk-rust/tree/main/integrations/laravel)
liste chaque réglage et sa valeur par défaut.

## Exécuter un worker {#run-a-worker}

```sh
cargo artisan durable-workflow:work
cargo artisan durable-workflow:work --queue orders --poll-timeout 10 --worker-id web-1
```

La commande crée un worker avec l’identifiant du worker, exécute les callbacks `worker` et
interroge le Server. Ctrl+C ou SIGTERM arrête le worker après ses tâches en cours. La commande
refuse de démarrer sans workflow ni activité enregistrés, ou si un nom de handler est
enregistré deux fois.

## Démarrer des workflows et interagir avec eux {#start-and-interact}

Les handlers reçoivent `Inject<DurableWorkflow>` :

```rust
use durable_workflow_laravel::{DurableWorkflow, StartOptions};
use laravel::prelude::*;

async fn checkout(workflows: Inject<DurableWorkflow>, Params(order_id): Params<u64>) -> laravel::Result<String> {
    let workflow = workflows
        .start_with("orders.checkout", order_id, StartOptions::new().id(format!("order-{order_id}")))
        .await?;

    Ok(workflow.id().to_owned())
}

async fn approve(workflows: Inject<DurableWorkflow>, Params(id): Params<String>) -> laravel::Result<()> {
    workflows.signal(&id, "approve", ()).await?;
    let status: String = workflows.query(&id, "status", ()).await?;
    let note: String = workflows.update(&id, "note", "gift wrap").await?;

    Ok(())
}

async fn receipt(workflows: Inject<DurableWorkflow>, Params(id): Params<String>) -> laravel::Result<String> {
    let receipt: String = workflows.workflow(id).result().await?;

    Ok(receipt)
}
```

`start` utilise la file de tâches configurée et un ID de workflow généré, comme
`orders-checkout-<uuid>`. `start_with` accepte des `StartOptions` pour l’ID, la file de tâches
et les délais. Les deux renvoient une `WorkflowInstance`, qui envoie des signaux, des requêtes
de lecture et des mises à jour, annule, et attend le résultat typé avec `result::<T>()`.
`DurableWorkflow::workflow(id)` renvoie une `WorkflowInstance` pour un ID de workflow
existant. L’attente d’un résultat fonctionne aussi bien avec l’instance renvoyée par `start`
qu’avec une instance obtenue par `workflow(id)`. `DurableWorkflow::client()` renvoie le client
du SDK pour tout le reste.

En dehors d’un handler, par exemple dans un job ou une tâche planifiée, résolvez le même point
d’entrée avec `durable_workflow_laravel::workflows()` :

```rust
durable_workflow_laravel::workflows()
    .await?
    .signal("order-42", "approve", ())
    .await?;
```

## Tester avec le fake {#test-with-the-fake}

`DurableWorkflow::fake(&app)` place un fake dans le conteneur et le renvoie. Placez le fake
avant les requêtes ou les commandes qui utilisent le service :

```rust
use durable_workflow_laravel::DurableWorkflow;
use laravel::testing::prelude::*;
use serde_json::json;

#[laravel::test]
async fn checkout_starts_the_workflow(app: Application) {
    let workflows = DurableWorkflow::fake(&app);
    workflows.set_query_result("order-42", "status", "approved");

    app.post("/api/orders/42/checkout").await.assert_ok();

    workflows
        .assert_workflow_started_with("orders.checkout", 42)
        .assert_workflow_started_where("orders.checkout", |started| started.workflow_id == "order-42");
}
```

Le fake enregistre les démarrages, les signaux, les requêtes de lecture, les mises à jour, les
attentes de résultat et les annulations. Il répond aux requêtes de lecture, aux mises à jour et
aux résultats avec les valeurs définies par `set_query_result`, `set_update_result` et
`set_workflow_result`. Ses assertions sont `assert_workflow_started`,
`assert_workflow_started_with`, `assert_workflow_started_where`,
`assert_workflow_started_times`, `assert_workflow_not_started`, `assert_nothing_started`,
`assert_signal_sent`, `assert_signal_sent_with`, `assert_signal_not_sent`,
`assert_query_requested`, `assert_query_requested_with`, `assert_update_requested`,
`assert_update_requested_with`, `assert_result_requested` et `assert_cancel_requested`. Chaque
assertion renvoie le fake. Les assertions s’enchaînent donc.

Testez le code du workflow lui-même avec `durable_workflow::testing::WorkflowEnvironment`, qui
exécute workflows et activités sans Server et rejoue des historiques enregistrés. Voir
[Tests hors ligne et relecture](./rust.md#offline-testing-and-replay).

## Migrer un workflow {#move-a-workflow-over}

1. Enregistrez la version Durable Workflow sous un nouveau type de workflow et dirigez-y les
   nouveaux démarrages.
2. Laissez se terminer les exécutions Laravel en cours. Les deux sortes coexistent.
3. Remplacez les closures `run.step` par des activités, `run.sleep` par `ctx.sleep`, et les
   jetons et URL de reprise par des signaux et vos propres routes.
4. Passez les tests de `workflow::fake()` à `DurableWorkflow::fake(&app)`.

## Référence {#reference}

- [Guide du SDK Rust](./rust.md)
- [Référence de l’API Rust](https://rust.durable-workflow.com/)
- [Code source et README de `durable-workflow-laravel`](https://github.com/durable-workflow/sdk-rust/tree/main/integrations/laravel)
