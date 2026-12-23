---
sidebar_position: 5
title: SDK Rust
description: Installez le SDK Rust, exécutez un worker et découvrez ce qui change par rapport aux autres langages.
tags:
  - Rust
  - SDK
  - workers
  - polyglot
keywords:
  - sample-app
  - SDK Rust
  - crate durable-workflow
  - worker Rust
  - crates.io
---

# SDK Rust {#rust-sdk}

Si vous débutez, suivez d’abord le [démarrage
rapide](/docs/quickstart/#choose-one-language) et [Votre deuxième
workflow](/docs/second-workflow/), tous deux en Rust. Cette page présente un
worker complet pour un vrai service et ce qui est différent en Rust. La
[documentation Rust](https://rust.durable-workflow.com/) contient le guide
complet, avec tous les types et toutes les méthodes.

Vous connaissez les workflows de Laravel pour Rust ? Consultez [Venir des workflows
Laravel (Rust)](./rust-coming-from-laravel-workflows.md).

## Installer {#install}

```bash
%%artifact.rustCargoAddCommand%%
```

Le SDK a besoin de Rust 1.89 ou plus récent. L’exemple ci-dessous a aussi besoin
de `tokio` avec les features `macros`, `rt-multi-thread` et `time`, et de
`serde` avec `derive`.

## Se connecter et exécuter un worker {#worker}

Le SDK ne lit aucune variable d’environnement de lui-même. Lisez-les dans votre
programme, avec les [noms communs à tous les SDK](./sdk-environment.md) :

```rust title="src/main.rs"
use std::{env, time::Duration};

use durable_workflow::{
    ActivityOptions, ActivityRetryPolicy, Client, Error, Result, Worker, WorkflowResultOptions,
    WorkflowStartOptions, json,
};
use serde::{Deserialize, Serialize};

#[derive(Serialize, Deserialize)]
struct Order {
    order_id: String,
}

#[tokio::main]
async fn main() -> Result<()> {
    let url = env::var("DURABLE_WORKFLOW_SERVER_URL")
        .unwrap_or_else(|_| "http://localhost:8080".to_string());
    let namespace =
        env::var("DURABLE_WORKFLOW_NAMESPACE").unwrap_or_else(|_| "default".to_string());
    let client = Client::builder(url)
        .token(env::var("DURABLE_WORKFLOW_AUTH_TOKEN").ok())
        .namespace(namespace)
        .build()?;

    if env::args().nth(1).as_deref() == Some("start") {
        let handle = client
            .start_workflow_with_options(
                "orders.process",
                "orders",
                "order-1042",
                WorkflowStartOptions::new().execution_timeout_seconds(3600),
                json!([{"order_id": "order-1042"}]),
            )
            .await?;
        let result = handle.result(WorkflowResultOptions::default()).await?;
        println!("{result}");
        return Ok(());
    }

    let mut worker = Worker::new(client, "orders");
    worker.register_typed_workflow("orders.process", |ctx, order: Order| async move {
        let options = ActivityOptions::new()
            .start_to_close_timeout(Duration::from_secs(30))
            .retry_policy(
                ActivityRetryPolicy::new(5).backoff_intervals([Duration::from_secs(2)]),
            );
        ctx.activity_with_options("orders.ship", options, json!([order]))
            .await
    });
    worker.register_typed_activity("orders.ship", |_ctx, order: Order| async move {
        let label = tokio::task::spawn_blocking(move || format!("label for {}", order.order_id))
            .await
            .map_err(|error| Error::activity_handler(error.to_string()))?;
        Ok(label)
    });
    worker.run_until(durable_workflow::stop_signal()).await
}
```

`cargo run` démarre le worker, et `cargo run -- start` démarre une commande et
attend son résultat.

- **Types :** `register_typed_workflow` et `register_typed_activity`
  convertissent l’entrée en vos propres types. Si une entrée enregistrée ne
  correspond pas au type, l’exécution reste ouverte et attend un code corrigé.
- **Ce qui s’exécute en même temps :** dix tâches de workflow et dix activités
  par défaut.
- **Arrêt :** avec `stop_signal()`, le worker n’accepte plus de nouvelles tâches
  après un SIGTERM ou Ctrl+C et laisse 25 secondes à celles en cours pour se
  terminer. Laissez un peu plus de temps à votre conteneur avant de le tuer.
  Avec `run()`, les activités en cours sont interrompues.

## Ce qui est différent en Rust {#differences}

### Du code qui peut être rejoué {#rust-determinism-rules}

Après un redémarrage, le worker exécute de nouveau votre workflow depuis le
début, avec les résultats enregistrés. Il doit alors suivre les mêmes étapes
dans le même ordre. Dans un workflow, écrivez :

| Au lieu de | Ceci |
| --- | --- |
| `SystemTime::now()`, `Utc::now()` | `ctx.replay_now()` |
| `Uuid::new_v4()`, `rand` | `ctx.uuid_v4()`, `ctx.side_effect(…)` |
| `tokio::time::sleep` | `ctx.sleep(…)` |
| `tokio::join!`, `tokio::spawn` | `ctx.parallel(…)` |
| `tokio::select!` | `ctx.select(…)`, `ctx.select_keyed(…)` |
| une boucle sur une `HashMap` qui démarre des étapes | une `BTreeMap`, ou des clés triées |
| HTTP, des fichiers, une base de données | une activité |

Avant de changer les étapes d’un workflow qui a des exécutions ouvertes, lisez
[Modifier un workflow pendant que des exécutions sont
ouvertes](../features/versioning.md).

### Du code qui bloque un thread {#blocking-code}

Les activités s’exécutent sur Tokio. Un long calcul ou une bibliothèque
bloquante arrête les autres tâches du worker, ainsi que ses heartbeats.
Placez-les dans `tokio::task::spawn_blocking`, comme dans l’exemple.

### Les listes vides venant de PHP {#empty-php-arrays}

PHP ne distingue pas une liste vide d’une map vide. Si votre type est une
`HashMap` ou une `BTreeMap`, le SDK accepte une liste vide comme une map vide.

### Un Server plus ancien {#older-server}

Le SDK parle la version 1.20 du protocole worker. Pour un Server qui ne propose
que la 1.19, définissez `WorkerProtocolVersion::V119` avec
`worker_protocol_version` sur le builder du client.

## Pour aller plus loin dans la documentation Rust {#more}

| Vous voulez savoir | Page |
| --- | --- |
| Comment envoyer des signaux et des mises à jour, et les lire avec vos propres types | [Messages](https://rust.durable-workflow.com/durable_workflow/guide/messages/index.html) |
| Les relances, et les activités à plusieurs arguments | [Activities](https://rust.durable-workflow.com/durable_workflow/guide/activities/index.html) |
| Vos propres types d’erreur, et les causes qu’un workflow peut lire | [Errors](https://rust.durable-workflow.com/durable_workflow/guide/errors/index.html) |
| Les limites d’un worker | [Workers](https://rust.durable-workflow.com/durable_workflow/guide/workers/index.html#how-many-tasks-run-at-once) |
| Les journaux, les métriques et le code autour de chaque tâche | [Observing](https://rust.durable-workflow.com/durable_workflow/guide/observing/index.html) |
| Comment trouver des exécutions, lire leur historique et gérer les espaces de noms | [Operations](https://rust.durable-workflow.com/durable_workflow/guide/operations/index.html) |
| Le temps dans un workflow | [Versioning](https://rust.durable-workflow.com/durable_workflow/guide/versioning/index.html#the-time-in-a-workflow) |
| Comment tester des workflows sans Server et rejouer des exécutions enregistrées | [Testing](https://rust.durable-workflow.com/durable_workflow/guide/testing/index.html) |

Ce qui fonctionne de la même façon dans tous les langages, comme les signaux,
les minuteurs et les workflows enfants, se trouve sous [Créer des
workflows](../defining-workflows/workflows.md), avec des exemples en Rust.

## Mettre à niveau depuis une ancienne version majeure {#upgrade}

[De 5 à 6](https://github.com/durable-workflow/sdk-rust/blob/main/docs/migrate-5-to-6.md)
et [de 4 à 5](https://github.com/durable-workflow/sdk-rust/blob/main/docs/migrate-4-to-5.md).

## Essayer l’application d’exemple {#try-the-sample-app}

[`rust-axum`](https://github.com/durable-workflow/sample-app/tree/main/apps/rust-axum)
est une application axum, et
[`rust-laravel`](https://github.com/durable-workflow/sample-app/tree/main/apps/rust-laravel)
une application Laravel for Rust. Dans un clone de la Sample App :

```bash
scripts/dev rust-axum
```
