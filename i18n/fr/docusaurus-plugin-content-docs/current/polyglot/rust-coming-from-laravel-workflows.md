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
  - durable-workflow:work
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
| `run.wait_for::<T>(token)` et `workflow::resume(token, value)` | Un signal : `workflows.signal(id, "approve", value)` et, dans le workflow, `ctx.next_signal("approve")` | Les signaux sont adressés par ID de workflow et par nom, pas par un jeton. |
| `run.inbox_for::<T>(token)` et `Inbox::next` | `ctx.next_signal(name)` dans une boucle, ou un flux de messages (`ctx.message_stream(name)`) | Chaque appel renvoie le signal suivant dans l’ordre d’arrivée, y compris les signaux envoyés avant que le workflow n’atteigne l’appel. |
| `Wait::resume_url` | `DurableWorkflow::signal_url(id, run_id, name, value, expires)` et `signal_url::routes` | Un lien signé pour un signal vers une exécution. `GET` demande une confirmation, et `POST` envoie le signal une seule fois. |
| `webhook_url` | Une route de votre application qui appelle `DurableWorkflow::signal` ou `update` | Vous choisissez l’URL, son authentification et sa validation. |
| `Wait::timeout(5.days())` | `ctx.next_signal("approve").timeout(Duration::from_secs(5 * 86_400))` | Renvoie `None` quand l’échéance passe, comme Laravel. |
| `workflow::cancel(run_id)` | `workflows.cancel(id, Some("reason"))` | Des portées d’annulation coopérative sont aussi disponibles. |
| `workflow::find(run_id)` / `RunInfo` | `client.describe_workflow(id)`, l’historique d’exécution et Waterline | |
| `OnboardUser { .. }.start().await` | `workflows.start("users.onboard", input).await` | Démarre sur la file de tâches configurée avec un ID généré, sauf si `StartOptions` indique d’autres valeurs. |
| `workflow::fake()` et `assert_started` | `DurableWorkflow::fake(&app)` et `assert_workflow_started` | Voir [Tester avec le fake](#test-with-the-fake). |
| `laravel queue:work` exécute les avancées | `laravel durable-workflow:work` | Les workers interrogent le Server. Votre base de données n’a besoin d’aucune table de workflow. |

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

    let decision = ctx
        .next_signal("decide")
        .timeout(Duration::from_secs(3 * 86_400))
        .await?;

    Ok(decision.is_none())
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

`ctx.next_signal` renvoie aussi un signal arrivé avant que le workflow n’atteigne l’appel,
comme une approbation pendant que l’activité d’e-mail s’exécute encore. Comme une inbox
Laravel, chaque appel renvoie le signal suivant de ce nom dans l’ordre d’arrivée, et un appel
qui expire ne consomme rien. Un jeton Laravel ne conserve des valeurs qu’après qu’une exécution
l’a réclamé. Une exécution Durable Workflow conserve chaque signal qui lui est envoyé tant
qu’elle est ouverte.

`ctx.wait_signal` fait la même chose sans délai d’expiration, à partir du SDK Rust 6.11.1. Lisez chaque nom de signal soit avec `next_signal`, soit avec `wait_signal`.
`ctx.next_signal` nécessite le SDK Rust 4.33.0 ou une version ultérieure.

### Envoyer la décision depuis un lien d’e-mail {#send-a-signal-from-a-link}

`DurableWorkflow::signal_url` remplace `resume_url`. Il construit un lien signé qui envoie un
signal avec des arguments fixes à une exécution, jusqu’à son expiration :

```rust
let approve = workflows
    .signal_url(workflow.id(), run_id, "decide", Decision::Approved, 3.days())?
    .build()?;
```

Enregistrez `durable_workflow_laravel::signal_url::routes` en dehors des groupes qui exigent
une session ou un jeton CSRF, car la signature fait office d’autorisation. Laravel signe l’ID
du workflow, l’ID de l’exécution, le nom du signal, les arguments, l’ID de requête et
l’expiration avec `APP_KEY`. Un lien modifié ou expiré reçoit donc `403`.

- Un `GET` du lien affiche une page de confirmation et n’envoie rien. Les scanners de mails qui
  ouvrent les liens n’approuvent donc rien. Le bouton de la page envoie un POST au lien, ce qui
  envoie le signal.
- Chaque POST d’un même lien porte le même ID de requête, donc le Server enregistre le signal
  une seule fois. Les URL de signal exigent donc un Server qui déduplique les ID de requête
  (`capabilities.command_request_keys`, Server natif 3.9.0 et versions ultérieures). Avec tout
  autre Server, un POST est refusé avec `501 Not Implemented` et n’envoie rien.
  `workflows.signal_urls_supported()` indique quel cas s’applique.
- Un lien déjà utilisé continue de répondre `202 Accepted`, même après la fermeture de
  l’exécution, car le Server renvoie le reçu enregistré pour son ID de requête. Un lien inutilisé
  répond `410 Gone` une fois l’exécution terminée ou continuée comme nouvelle.
- Toute personne qui possède le lien peut envoyer le signal jusqu’à son expiration et peut lire
  ses arguments. Choisissez une expiration courte et ne mettez aucun secret dans les arguments,
  limités à 2 KiB de JSON.
- Le paramètre de requête `signature` du lien est l’identifiant d’accès. Masquez-le dans les
  journaux d’accès du proxy inverse et de l’équilibreur de charge. L’intégration ne le journalise
  jamais.
- Les routes autorisent 30 requêtes par minute et par adresse IP de client (par utilisateur pour
  les utilisateurs connectés). Derrière un équilibreur de charge ou un proxy, configurez les
  proxys de confiance de Laravel (`MiddlewareConfig::trust_proxies`) pour que la limite compte
  chaque client et non le proxy.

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
  l’ordre, et les effets de bord sont enregistrés une seule fois.
- **Des workers polyglottes**. Le même workflow peut appeler des activités écrites en Go, PHP,
  Python, Rust ou TypeScript, car les payloads utilisent un seul schéma de valeurs Avro.

## Installation {#install}

Ajoutez Durable Workflow à votre application Laravel pour Rust.

```sh
cargo add durable-workflow-laravel
```

L’intégration réexporte le SDK principal sous `durable_workflow_laravel::durable_workflow`. Une application créée avec `laravel new --rust` contient déjà Laravel pour Rust et Serde avec `derive`. L’intégration 0.9.0 exige Laravel pour Rust 0.4.0. Remplacez une contrainte `0.3` par `=0.4.0` et conservez les fonctionnalités activées dans votre application. Pour une application créée à la main, ajoutez les dépendances nécessaires.

```sh
cargo add laravel-rust@=0.4.0 --rename laravel
cargo add serde --features derive
```

Activez les fonctionnalités facultatives du SDK principal via l’intégration. Choisissez `payload-protection`, `telemetry` ou `metrics-prometheus`. Par exemple, exécutez `cargo add durable-workflow-laravel --features payload-protection`.

## Enregistrer le provider {#register-the-provider}

Importez les types courants de workflows, d’activités et de handlers depuis le prélude de l’intégration. Enregistrez `DurableWorkflowServiceProvider`, puis ajoutez vos workflows et activités dans son callback `worker`.

```rust
use durable_workflow_laravel::prelude::*;

async fn charge(_ctx: ActivityContext, order_id: u64) -> laravel::Result<String> {
    Ok(format!("charged order {order_id}"))
}

fn main() -> std::process::ExitCode {
    laravel::Application::configure()
        .with_providers(|providers| {
            providers.add(DurableWorkflowServiceProvider::new().worker(|mut worker, app| {
                worker.register_typed_workflow("orders.checkout", |ctx, order_id: u64| async move {
                    ctx.activity_typed::<_, String>("orders.charge", order_id).await
                });
                worker.register_typed_laravel_activity("orders.charge", app, charge);
                Ok(worker)
            }));
        })
        .run()
}
```

`register_typed_laravel_activity` exécute chaque tentative dans le contexte de l’application Laravel. L’activité peut utiliser `laravel::resolve`, la base de données et la configuration. Pour un handler JSON dynamique, utilisez `register_laravel_activity`. Une `laravel::Error` devient une `LaravelActivityError` réessayable avec le message fixe `Laravel activity failed`. Renvoyez une `ActivityError` pour choisir le type et le message publics et l’indicateur de nouvelle tentative. En cas de perte de l’attribution d’une activité, le SDK conserve son traitement habituel de la tentative.

Configurez la connexion avec les [variables d’environnement communes à tous les SDK](./sdk-environment.md) :
`DURABLE_WORKFLOW_SERVER_URL`, `DURABLE_WORKFLOW_NAMESPACE`, `DURABLE_WORKFLOW_TASK_QUEUE`
et les variables d’identifiants `DURABLE_WORKFLOW_AUTH_TOKEN`, `DURABLE_WORKFLOW_CLIENT_TOKEN`
et `DURABLE_WORKFLOW_WORKER_TOKEN`. L’intégration 0.7.0 et les versions ultérieures lisent
ces noms. L’intégration 0.8.0 et les versions ultérieures lisent aussi `DURABLE_WORKFLOW_AVRO_JSON`,
qui active les payloads Avro JSON pour les deux clients et le worker lorsque le Server les annonce.
Ces réglages forment la section `DurableWorkflowConfig`. Le client de l’application ne reçoit jamais le jeton du worker.
Un processus web peut donc fonctionner sans l’identifiant du worker. Le
[README du crate](https://github.com/durable-workflow/sdk-rust/tree/main/integrations/laravel)
liste chaque réglage et sa valeur par défaut.

## Développement local {#local-development}

Démarrez le serveur de développement dans un terminal.

```sh
dw server:start-dev
```

Lancez votre application Laravel et démarrez son worker dans un terminal séparé.

```sh
laravel durable-workflow:work
```

Avec `APP_ENV=local` et un serveur sur une adresse de bouclage, l’intégration utilise
l’identifiant de développement du serveur si aucun des trois paramètres d’authentification
de Durable Workflow n’est défini. Pour un serveur distant, configurez
`DURABLE_WORKFLOW_SERVER_URL` et l’identifiant de chaque processus. Une erreur
d’authentification indique le serveur, l’espace de noms et le paramètre à vérifier.

## Exécuter un worker {#run-a-worker}

Pendant le développement, exécutez le worker avec la CLI `laravel` :

```sh
laravel durable-workflow:work
laravel durable-workflow:work --queue orders --poll-timeout 10 --worker-id web-1
```

Sans la CLI `laravel`, exécutez-le avec Cargo : `cargo run -- durable-workflow:work`. En
production, passez la commande au binaire de release, qui porte le nom de votre projet :
`./example-app durable-workflow:work`.

La commande crée un worker avec l’identifiant du worker, exécute les callbacks `worker` et
interroge le Server. Ctrl+C ou SIGTERM arrête le worker après ses tâches en cours. La commande
refuse de démarrer sans workflow ni activité enregistrés, ou si un nom de handler est
enregistré deux fois.

Le provider enregistre lui-même `durable-workflow:work`, si bien que la commande est
disponible quel que soit le nom de votre crate. Il en va autrement de vos propres fonctions
`#[command]`, comme une commande qui démarre des workflows : Laravel for Rust ne les découvre
que dans le crate bibliothèque de l’application nommé `app`. Une application créée avec
`laravel new` porte déjà ce nom. Si votre bibliothèque a un autre nom, définissez
`name = "app"` dans la section `[lib]` de `Cargo.toml`, ou écrivez ces commandes sous forme de
structs de commande et enregistrez-les avec `commands.add`.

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
use durable_workflow_laravel::prelude::{DurableWorkflow, json};
use laravel::testing::prelude::*;


#[laravel::test]
async fn checkout_starts_the_workflow(app: Application) {
    let workflows = DurableWorkflow::fake(&app);
    workflows.set_query_result("order-42", "status", "approved");

    app.post("/api/orders/42/checkout").await.assert_ok();

    workflows
        .assert_workflow_started_with("orders.checkout", json!(42))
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

Testez le code du workflow lui-même avec `durable_workflow_laravel::durable_workflow::testing::WorkflowEnvironment`, qui
exécute workflows et activités sans Server et rejoue des historiques enregistrés. Voir
[Tests hors ligne et relecture](https://rust.durable-workflow.com/durable_workflow/guide/testing/index.html).

## Migrer un workflow {#move-a-workflow-over}

1. Enregistrez la version Durable Workflow sous un nouveau type de workflow et dirigez-y les
   nouveaux démarrages.
2. Laissez se terminer les exécutions Laravel en cours. Les deux sortes coexistent.
3. Remplacez les closures `run.step` par des activités, `run.sleep` par `ctx.sleep`, et les
   jetons et URL de reprise par des signaux et vos propres routes.
4. Passez les tests de `workflow::fake()` à `DurableWorkflow::fake(&app)`.

## Référence {#reference}

- [Guide du SDK Rust](./rust.md)
- [Options d’activité selon le SDK](../defining-workflows/activities.md#options)
- [Référence de l’API Rust](https://rust.durable-workflow.com/)
- [Code source et README de `durable-workflow-laravel`](https://github.com/durable-workflow/sdk-rust/tree/main/integrations/laravel)
