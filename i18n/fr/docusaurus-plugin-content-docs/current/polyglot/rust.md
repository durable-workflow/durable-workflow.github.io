---
sidebar_position: 5
title: SDK Rust
description: Installez le SDK Rust officiel et retrouvez sa crate, son code source et sa documentation d’API générée.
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

Ce guide présente le SDK accessible à tous. Consultez ensuite la référence
d’API générée pour les types et méthodes individuels.

Vous venez des workflows de Laravel for Rust ? Consultez [Venir des workflows
Laravel (Rust)](./rust-coming-from-laravel-workflows.md).

Vous utilisez la version 5 du SDK Rust ? Consultez le [guide de migration vers la version 6](./rust-migrate-5-to-6.md). Depuis la version 4, consultez d’abord le [guide de migration vers la version 5](./rust-migrate-4-to-5.md).

Le SDK Rust officiel permet d’écrire des workflows, au-delà du rôle de client
compatible avec le protocole. Rust permet de créer des workflows déterministes,
des activités et des services worker de longue durée selon le même modèle
d’exécution durable que PHP et Python. Le client asynchrone du plan de contrôle
démarre les exécutions, envoie des signaux, effectue des requêtes de lecture et
mises à jour, annule, arrête de force et attend les résultats.

L’[accueil de la documentation Rust](https://rust.durable-workflow.com/)
fournit l’index du SDK et les points d’entrée généraux. Pour les modules,
structures, traits et méthodes de la crate, consultez la
[référence d’API générée du SDK Rust](https://rust.durable-workflow.com/durable_workflow/).

Le SDK Rust 4.12.0 fournit aussi [`RawRequest`](https://rust.durable-workflow.com/durable_workflow/struct.RawRequest.html)
aux outils qui doivent appeler les routes de Server et examiner les octets
exacts de la réponse, ses en-têtes et ses codes de statut. Les requêtes raw
font une seule tentative. Utilisez les méthodes typées du client pour le code
applicatif.

Le SDK Rust stable prend en charge les temporisateurs durables, workflows
enfants, nouvelles tentatives et délais d’activité, activités locales, sessions
de worker, exécution sticky, signaux, gestionnaires de requête de lecture par
relecture, annulation et arrêt forcé, échéances de workflow appliquées par le
serveur, effets de bord typés, marqueurs de version, mises à jour, opérations
de service, planifications (à partir de 6.8.0), administration des espaces de
noms (à partir de 6.9.0) et échecs terminaux ou de relecture typés.
Consultez l’[index des capacités](/docs/capabilities/)
pour connaître l’étendue exacte de chaque SDK.

## Essayer l’application d’exemple {#try-the-sample-app}

L’application d’exemple contient deux applications Rust :
[`rust-axum`](https://github.com/durable-workflow/sample-app/tree/main/apps/rust-axum), une application axum, et
[`rust-laravel`](https://github.com/durable-workflow/sample-app/tree/main/apps/rust-laravel), une application Laravel for Rust. Toutes
deux exécutent leur workflow avec le SDK Rust. Clonez l’application d’exemple ou
[ouvrez-la dans GitHub Codespaces](https://codespaces.new/durable-workflow/sample-app?quickstart=1&ref=main)
et exécutez :

<!-- docs-example id="sdk.rust.sample-app-rust-axum" -->
```bash
scripts/dev rust-axum
```

La commande démarre un Server et Waterline en local, puis l’application et son
worker. Le README de l’application indique les fichiers à lire en premier, et
`scripts/dev test rust-axum` exécute contre elle le scénario commun d’approbation
de commande.
Pour `rust-laravel`, exécutez `scripts/dev rust-laravel`.

Pour des exemples ciblés du SDK, poursuivez avec l’[exemple d’entrées/sorties typées](https://github.com/durable-workflow/sdk-rust/blob/4b2440a5618ccc1c98960ea2e1e62127042c3590/examples/hello_world.rs),
l’[exemple de politique d’activité couvrant tentatives, délais, battements
de cœur et échecs terminaux](https://github.com/durable-workflow/sdk-rust/blob/4b2440a5618ccc1c98960ea2e1e62127042c3590/examples/activity_options.rs)
et l’[exemple d’activité locale](https://github.com/durable-workflow/sdk-rust/blob/3.1.0/examples/local_activities.rs).
Le paquet, l’exemple du dépôt et la référence d’API générée restent les
parcours directs pour les utilisateurs ne souhaitant pas l’application d’exemple.

## Paquet et code source {#package-and-source}

- [Crate sur crates.io](https://crates.io/crates/durable-workflow)
- [Dépôt source](https://github.com/durable-workflow/sdk-rust)

Installez le SDK Rust de la dernière combinaison d’artefacts qualifiée avec
succès. La dépendance exacte est générée depuis la même référence lisible
par machine que le démarrage rapide Server :

<!-- docs-example id="rust.sdk.install" -->
```bash
%%artifact.rustCargoAddCommand%%
```

Ou déclarez directement la même dépendance qualifiée dans `Cargo.toml` :

```toml
[dependencies]
%%artifact.rustCargoRequirement%%
```

La crate nécessite Rust 1.89 ou ultérieur. Ses métadonnées enregistrent la
version Server utilisée pour qualifier le SDK, les versions par défaut et
minimale du protocole worker, et le plan de contrôle 2. La compatibilité avec
un Server plus récent est vérifiée séparément. Pendant le déploiement, utilisez
les manifestes de protocole et capacités annoncés par `GET /api/cluster/info`.

Le SDK de base ne lit aucune variable d’environnement : transmettez l’URL du
Server, les identifiants et l’espace de noms à `Client::builder`. Les
applications qui les lisent depuis l’environnement doivent utiliser les
[noms communs à tous les SDK](./sdk-environment.md). L’[intégration
`durable-workflow-laravel`](./rust-coming-from-laravel-workflows.md) lit ces
noms à partir de la version 0.7.0.

Server négocie les en-têtes du protocole worker dans la version majeure `1` :
un serveur annonçant `1.N` accepte un en-tête `1.M` uniquement si
`M <= N`. Le SDK Rust 3.5.0 utilise par défaut
`X-Durable-Workflow-Protocol-Version: 1.20` et exige un serveur annonçant
`1.20` ou ultérieur. Pour un ancien Server compatible, sélectionnez
`WorkerProtocolVersion::V119` via le réglage `worker_protocol_version`
du constructeur de client. Le SDK 3.4.x utilise `1.19` par défaut.
Le profil facultatif d’annulation coopérative exige `1.20` et refuse
une sélection explicite de `1.19`.

La négociation refuse tout cas non reconnu. Un en-tête absent ou mal formé,
une autre version majeure ou une version mineure worker plus récente que
celle annoncée par Server est refusée. Les versions de publication SDK et
Server sont suivies indépendamment. Leurs manifestes de protocole runtime
déterminent la compatibilité.

## Mettre à niveau vers le SDK Rust 4.13 {#upgrade-to-4-13}

- **Jetons statiques.** La construction du client rejette désormais un jeton statique partagé, de contrôle ou de worker mal formé, y compris dans des options inutilisées ou masquées. Le diagnostic ne nomme que l'option. Vérifiez les valeurs de jeton configurées avant la mise à niveau. Les jetons vides conservent leur priorité.
- **Backoff des activités locales.** Les tentatives au-delà de la fin de la liste de backoff répètent la dernière entrée au lieu de réessayer immédiatement, comme les activités planifiées par le Server.
- **Activités d'une exécution.** `Client::get_run_activities` renvoie des métadonnées typées d'activités et de tentatives, y compris la progression des heartbeats.

Voir le [journal des modifications 4.13.0](https://github.com/durable-workflow/sdk-rust/blob/4.13.0/CHANGELOG.md).

## Lire les résultats conservés des mises à jour {#read-update-outcome}

Rust SDK 4.15 ajoute `Client::update_outcome` et
`Client::update_outcome_receipt` pour lire une mise à jour acceptée par son ID
sans la soumettre de nouveau. Ces méthodes exigent
`capabilities.update_outcome_reads` (Server natif 3.6.0 ou ultérieur).
`update_outcome` renvoie `Error::UpdateStillPending` pour une mise à jour
inachevée. Un résultat null terminé est `Ok(Value::Null)`. Les accusés conservent
le `update_status` explicite. Consultez l'[API de Client](https://rust.durable-workflow.com/durable_workflow/struct.Client.html#method.update_outcome)
pour l'interface Rust.

Rust SDK 4.16 utilise le budget explicite du Server `limits.max_workflow_task_completion_bytes` pour planifier les finalisations. Les anciens producteurs sans ce champ conservent le plafond ordinaire conservateur. Consultez la [planification des finalisations](./server-config-reference.md#rust-completion-planning) pour le couple qualifié avec native 3.9.1 et les limites de placement des payloads.

## Échéances des attentes de condition et mise à niveau des workers {#condition-wait-deadlines}

Le SDK Rust 4.11.2 mesure le délai d’un `wait_condition` hors groupe depuis
sa première ouverture. Si le prédicat reste faux au réveil, l’attente est
rouverte avec le temps restant, de sorte que les signaux sans rapport avec la
condition ne repoussent pas son échéance. Les attentes dans un groupe
`parallel` ou `select` sont toujours rouvertes avec le délai défini dans le
code pour rester compatibles avec PHP Server 2.11.8.

Les workers en version 4.11.1 ou antérieure refusent les historiques qui
enregistrent un délai de réouverture plus court. Gardez ces exécutions sur des
workers en version 4.11.2 ou ultérieure pendant les déploiements progressifs
et les retours en arrière. Consultez les
[notes de compatibilité du tag 4.11.2](https://github.com/durable-workflow/sdk-rust/blob/4.11.2/CHANGELOG.md#4112).

Le SDK Rust 4.12.0 relit aussi les ouvertures répétées enregistrées alors
qu’une attente de condition était encore ouverte, notamment les groupes de
conditions `parallel` ou `select` réveillés par un seul signal sur PHP Server
2.x. Chaque membre consomme sa propre réouverture, même si un temporisateur
se trouve entre les membres. Un délai expiré enregistré avant l’ouverture
suivante met toujours fin à cette attente logique. Les anciens workers peuvent
refuser ces historiques. Gardez les exécutions concernées sur 4.12.0 ou une
version ultérieure et testez la relecture avec l’ancien worker prévu avant
tout retour en arrière. Consultez les
[notes de compatibilité du tag 4.12.0](https://github.com/durable-workflow/sdk-rust/blob/4.12.0/CHANGELOG.md#4120).

## Lire les signaux dans l’ordre d’arrivée {#next-signal}

Le SDK Rust 4.33.0 ajoute `ctx.next_signal(name)`. Cette méthode renvoie le plus
ancien signal de ce nom qu’aucun appel `next_signal` précédent dans l’exécution
n’a encore renvoyé. Les signaux livrés avant l’appel comptent, par exemple une
approbation envoyée pendant qu’une activité s’exécute encore. Si aucun signal
n’attend, l’appel ouvre une attente de condition durable de clé
`next_signal:<name>` et reprend à l’arrivée d’un signal. Chaque appel attendu
renvoie la liste d’arguments d’un signal. Une boucle lit donc chaque signal de
ce nom une seule fois, dans l’ordre où l’exécution les a reçus :

```rust
use durable_workflow::{json, Worker};
use std::time::Duration;

fn register(worker: &mut Worker) -> durable_workflow::Result<()> {
    worker.register_workflow("expenses.approve", |ctx, _input| async move {
        let mut approvals = 0;
        while approvals < 2 {
            match ctx
                .next_signal("vote")
                .timeout(Duration::from_secs(5 * 86_400))
                .await?
            {
                Some(vote) if vote.first() == Some(&json!(true)) => approvals += 1,
                Some(_) => return Ok(json!("rejected")),
                None => return Ok(json!("expired")),
            }
        }
        Ok(json!("approved"))
    });
    worker.declare_workflow_signals("expenses.approve", &["vote"])
}
```

Le signal renvoyé par un appel dépend uniquement de l’historique de l’exécution
et de l’ordre de ses appels `next_signal`. La relecture renvoie donc les mêmes
valeurs. Un appel dont le `timeout` expire renvoie `None` et ne consomme rien.
L’appel suivant renvoie alors le signal qui arrive plus tard.

`ctx.wait_signal` conserve son comportement : il attend uniquement un signal
livré après l’ouverture de l’attente. Lisez chaque nom de signal soit avec
`next_signal`, soit avec `wait_signal`, et n’attendez qu’un seul appel
`next_signal` à la fois par nom. `ctx.signals(name)` renvoie toujours chaque
signal de ce nom reçu par l’exécution, pour les prédicats de `wait_condition!`.

### Conversion des arguments des signaux lors de la relecture {#signal-arguments-on-replay}

Les lecteurs de signaux transmettent les arguments au code du workflow. Toute
désérialisation supplémentaire utilise les types de l’application. Lors du
déploiement d’un nouveau worker, gardez cette conversion compatible avec les
arguments déjà enregistrés dans l’historique. Si le workflow propage une
erreur de conversion pendant la relecture, le serveur peut suspendre
l’exécution avec `recorded_commands_unconsumed`.
L’exécution doit être réparée avant qu’un worker compatible puisse la
reprendre.

### Lecture des arguments de signal typés {#typed-signal-readers}

Ces méthodes nécessitent la version 5.5.0 ou ultérieure du SDK Rust.

Utilisez `ctx.wait_signal_as::<T>` pour attendre un signal et
`ctx.signals_as::<T>` pour lire l’historique des signaux, y compris depuis un
prédicat de condition. Les deux méthodes lient la liste complète des
arguments positionnels. Pour un seul argument booléen, utilisez `(bool,)`. Si
un worker ne peut pas lier un signal enregistré au type demandé, la tâche
signale `payload_type_mismatch` au numéro de séquence de l’événement, et un
worker compatible peut reprendre l’exécution.

La relecture utilise le résultat enregistré d’une attente dont la condition
est satisfaite. Appelez aussi `ctx.signals_as::<T>` après l’attente afin que
la lecture typée s’exécute en relecture après la satisfaction de la
condition.

## Listes de workflows et historique complet d’une exécution {#workflow-lists-and-history}

Ces API nécessitent Rust SDK **4.6.0 ou ultérieur** ; vérifiez `Cargo.lock`, car la combinaison d’installation précédente peut choisir un crate plus ancien. L’[acceptation du paquet installé normalement](https://github.com/durable-workflow/sdk-rust/issues/122#issuecomment-6363352910) vérifie trois pages de liste, six d’historique, un payload de 128 KiB, export/replay et l’exemple en lecture seule avec Server 2.11.0 publié. Les outils de test hors ligne nécessitent 4.5.0 ; ces méthodes et itérateurs de liste/historique nécessitent 4.6.0. La combinaison Server/SDK sélectionnée reste inchangée.

`Client::list_workflows(WorkflowListOptions)` et `Client::get_workflow_history(workflow_id, run_id, WorkflowHistoryOptions)` renvoient chacun **une page**. Continuez manuellement avec son `next_page_token` opaque, ou utilisez les itérateurs paresseux pour une lecture complète. Ils préservent validation, filtres et namespace du Server ; ils n’ajoutent ni champ ni grammaire de requête. Par exemple, trouvez une exécution ouverte par un attribut keyword enregistré :

```rust
use durable_workflow::WorkflowListOptions;
async fn find(client: durable_workflow::Client) -> durable_workflow::Result<()> {
let mut matches = client.iter_workflows(
    WorkflowListOptions::new()
        .workflow_type("payments")
        .status("running")
        .query("OrderRef = 'order-42'")
        .page_size(2),
);
match (matches.next().await?, matches.next().await?) {
    (Some(run), None) => println!("open run: {} / {}", run.workflow_id, run.run_id),
    (None, _) => println!("no open run"),
    _ => println!("multiple open runs; refine the query"),
}
Ok(())
}
```

Le filtre Server `status=running` sélectionne le **groupe d’états** actif, y compris les états bruts `pending` et `waiting`. `WorkflowSummary` conserve `status`, `status_bucket`, `is_terminal`, les attributs de recherche et les métadonnées inconnues dans `raw`. Ces attributs ne sont pas uniques : le filtre peut trouver un parent et les enfants ayant hérité de sa valeur. Traitez zéro, un et plusieurs résultats comme ci-dessus. Créez le client dans le namespace voulu avant l’itérateur ; namespace et filtres restent fixes entre les tokens.

Lisez toute l’exécution sélectionnée sans charger toutes les pages à la fois :

```rust
use durable_workflow::WorkflowHistoryOptions;
async fn audit(client: durable_workflow::Client) -> durable_workflow::Result<()> {
let mut events = client.iter_workflow_history(
    "payment-42", "selected-run-id", WorkflowHistoryOptions::new().page_size(100),
);
while let Some(event) = events.next().await? {
    println!("{}", event.event_type);
}
Ok(())
}
```

`iter_workflows(options)` fournit chaque `WorkflowSummary` via `next().await`. Les deux itérateurs proposent `into_stream()` pour `futures_util::TryStreamExt` ; épinglez le stream avant de le sonder. Leur construction n’effectue aucun I/O ; la page suivante est chargée après épuisement de l’actuelle. Un token nul/vide termine ; une page vide avec token est suivie. Les tokens répétés ou cycliques renvoient `Error::Pagination` avec un état borné. Une page en échec conserve l’erreur typée initiale, puis l’itérateur termine. Traitez l’erreur : une lecture partielle n’est pas complète. Collecter un stream stocke tous les éléments collectés.

L’historique conserve l’identité workflow/exécution d’origine et énumère les événements disponibles ; il ne suit pas continue-as-new et ne s’abonne pas indéfiniment. Métadonnées et enveloppes wire des payloads sont conservées. Pour le replay hors ligne, utilisez `Client::export_workflow_history` avec `testing::WorkflowHistory::from_export` plutôt qu’une page partielle. Voir le [replay hors ligne](#rust-replay-export).

Server 2.11 publié utilise par défaut 50 lignes de liste (maximum 200) et 100 événements d’historique (maximum 1 000) par page. Les tailles sont transmises telles quelles pour validation du Server. Arrêtez-vous dès que les résultats suffisent, choisissez une taille adaptée et un timeout applicatif. La pagination n’ajoute aucune isolation par instantané lorsque les exécutions changent simultanément. Voir l’[exemple publié en lecture seule](https://github.com/durable-workflow/sdk-rust/blob/4.6.0/examples/workflow_pagination.rs), l’[API Client](https://rust.durable-workflow.com/durable_workflow/struct.Client.html) et les [types de pagination](https://rust.durable-workflow.com/durable_workflow/pagination/index.html).

## Administrer les espaces de noms {#namespaces}

À partir de la version 6.9.0, un client muni d’un identifiant `admin` crée,
modifie et supprime des espaces de noms, quel que soit l’espace de noms que le
client utilise lui-même :

```rust
use durable_workflow::{Client, CreateNamespaceOptions, NamespaceUpdate};

async fn provision(client: &Client) -> durable_workflow::Result<()> {
    let created = client
        .create_namespace(
            "billing",
            CreateNamespaceOptions::new()
                .description("Invoices and refunds")
                .retention_days(14)
                .max_workflow_run_timeout_seconds(86_400),
        )
        .await;
    match created {
        Err(error) if !error.is_namespace_already_exists() => return Err(error),
        _ => {}
    }

    client
        .update_namespace(
            "billing",
            NamespaceUpdate::new()
                .retention_days(30)
                .clear_max_workflow_run_timeout(),
        )
        .await?;
    Ok(())
}
```

| Méthode | Ce qu’elle fait |
| --- | --- |
| `list_namespaces`, `describe_namespace` | Lisent la configuration. Un identifiant `operator` suffit. |
| `create_namespace` | Crée un espace de noms. `retention_days` vaut 30 sauf si vous le définissez. |
| `update_namespace` | Modifie les réglages que vous définissez et conserve les autres. `reset_default_activity_start_to_close_timeout` et les méthodes `clear_…` ramènent un délai à la valeur par défaut du Server. |
| `set_namespace_external_storage` | Remplace la politique de [stockage externe des charges utiles](../features/external-payload-storage.md). Native Server accepte le pilote `local`. |
| `delete_namespace` | Supprime l’espace de noms avec ses workflows, historiques, planifications et charges utiles stockées, et renvoie les décomptes. L’opération est irréversible. |

`Error::is_namespace_already_exists` et `Error::is_namespace_not_found`
identifient les refus courants. Ces méthodes ne font pas de nouvelle tentative.
Consultez le
[contrat des espaces de noms](./namespace-auth-workers.md#namespace-contract).

## Métriques et export Prometheus {#rust-sdk-metrics}

Ces API nécessitent Rust SDK **4.7.0 ou ultérieur**. Vérifiez `Cargo.lock` : la combinaison précédente peut choisir un ancien crate. L’[acceptation installée normalement](https://github.com/durable-workflow/sdk-rust/pull/131#issuecomment-6364178456) vérifie quatre contrôles HTTP, les six métriques d’un vrai worker avec Server 2.11.0 publié et l’exemple d’export. Ce minimum ne change pas la combinaison sélectionnée.

Le recorder par défaut est **no-op**. Fournissez un `Arc<dyn metrics::MetricsRecorder>` implémentant `increment(name, count, tags)` et `record(name, seconds, tags)`. Le client, ses clones et les nouveaux workers en héritent. `Worker::metrics_recorder` remplace les observations poll/task du worker ; les requêtes gardent le recorder du client. Les callbacks doivent être rapides et gérer localement les échecs d’exporter. Les paniques avec unwinding sont isolées des résultats SDK ; ce hook ne corrige ni exporter bloquant ni arrêt brutal du processus.

Chaque requête, poll ou traitement d’une tâche acquise incrémente un compteur de un et enregistre une durée monotone non négative en secondes. Les six noms stables sont :

| Compteur | Histogramme de durée |
| --- | --- |
| `durable_workflow_client_requests` | `durable_workflow_client_request_duration_seconds` |
| `durable_workflow_worker_polls` | `durable_workflow_worker_poll_duration_seconds` |
| `durable_workflow_worker_tasks` | `durable_workflow_worker_task_duration_seconds` |

Pour les paires compteur/durée ci-dessus : Les clés client sont exactement `method`, `route`, `plane`, `status_code`, `outcome` ; celles du worker sont `task_kind`, `task_queue`, `outcome`. Les modèles de route revus excluent ID, chaînes de requête, payloads et secrets ; les chemins inconnus utilisent `unknown`. Les noms de file dépendent de l’application : gardez un ensemble borné, pas une file par exécution.

Les résultats client incluent `ok`, `http_error`, `bridge_rejected`, `TransportError`, `TimeoutError`, `SdkError` et `pending` pour un future annulé. `status_code` conserve le statut HTTP décimal observé, sinon `none`. Les noms d’exceptions Rust peuvent différer de ceux d’autres SDK.

Une observation client inclut les réessais internes de transport/storage admission et le traitement réponse/payload ; les appels distincts gérés par l’application/worker sont séparés. L’itérateur paresseux observe chaque page chargée. Les polls incluent retry/backoff gérés et distinguent `task`, `empty`, `backpressure`, `error`. Les résultats task `completed`, `failed`, `expired` décrivent le traitement, pas l’état terminal du workflow. Ce sont des observations de processus, pas des comptes durables, unités facturables ou latences schedule-to-start ; une perte brutale peut omettre l’échantillon final.

Rust SDK 4.16 ajoute le septième instrument, `durable_workflow_worker_task_schedule_to_start_seconds`, avec les seules étiquettes `task_kind` et `task_queue`. Il enregistre en secondes le délai entre éligibilité et claim mesuré par le Server lorsque le producteur annonce `claimed_task_ready_age` et fournit un `ready_age_ms` valide. Une donnée absente, invalide ou non prise en charge ne produit aucun échantillon ; le SDK n’invente jamais un zéro. Les [contrôles publiés 4.16/native 3.9.1](https://github.com/durable-workflow/sdk-rust/pull/258#issuecomment-6854288671) (linux/amd64, SQLite) qualifient les sept métriques, le ready-age workflow/activité et l’adaptateur Prometheus.

Pour l’adaptateur officiel Prometheus, activez le feature Cargo facultatif `metrics-prometheus`. Cet exemple utilise les dépendances publiées :

```toml
[dependencies]
durable-workflow = { version = "=4.7.0", features = ["metrics-prometheus"] }
tokio = { version = "1", features = ["macros", "rt-multi-thread"] }
```

Enregistrez l’[exemple publié](https://github.com/durable-workflow/sdk-rust/blob/4.7.0/examples/metrics_prometheus.rs) dans `examples/metrics_prometheus.rs`. Ces octets exacts ont été compilés et exécutés lors de l’acceptation installée ; l’exemple affiche les métriques d’une requête de santé :

```rust
//! Preview application-owned Prometheus export; serve `encode()` from your HTTP metrics route.
use durable_workflow::{metrics::PrometheusMetrics, Client};
use std::sync::Arc;

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let recorder = Arc::new(PrometheusMetrics::new()?);
    let client = Client::builder(std::env::var("DURABLE_WORKFLOW_SERVER_URL")?)
        .token(std::env::var("DURABLE_WORKFLOW_AUTH_TOKEN").ok())
        .metrics_recorder(recorder.clone())
        .build()?;
    client.health().await?;
    // Workers inherit this client recorder; Worker::metrics_recorder overrides
    // only worker poll/task observations. Applications own the scrape endpoint.
    print!("{}", String::from_utf8(recorder.encode()?)?);
    Ok(())
}
```

Exécutez-le avec votre Server auto-hébergé :

```bash
DURABLE_WORKFLOW_SERVER_URL=http://localhost:8080 \
DURABLE_WORKFLOW_AUTH_TOKEN=your-token \
cargo run --features metrics-prometheus --example metrics_prometheus
```

`PrometheusMetrics::new()` possède un registre dédié basé sur le client officiel Prometheus Rust 0.14. Servez les octets `encode()` depuis la route métriques de l’application avec `Content-Type: text/plain; version=0.0.4`. L’adaptateur ne crée ni listener ni registre global. L’application gère accès/authentification de scrape, exposition réseau, ressources et arrêt. Les compteurs ajoutent `_total` ; les histogrammes utilisent bucket/sum/count. `registry()` permet collecte et métriques supplémentaires de l’application.

Pour les métriques OpenTelemetry, implémentez le recorder avec votre meter existant : compteurs d’unité `1`, histogrammes en secondes `s`, noms/tags exacts ci-dessus. Provider, agrégation, labels de ressources et cycle de l’exporter restent applicatifs. Cela est distinct du tracing d’exécution. Voir l’[API recorder](https://rust.durable-workflow.com/durable_workflow/metrics/trait.MetricsRecorder.html), l’[API Prometheus](https://rust.durable-workflow.com/durable_workflow/metrics/struct.PrometheusMetrics.html) et le [contrat publié](https://github.com/durable-workflow/sdk-rust/blob/4.7.0/README.md#client-and-worker-metrics).

## Intercepteurs worker {#worker-interceptors}

Les intercepteurs worker sont disponibles à partir du SDK Rust 4.25.0. Ils ajoutent
un comportement transversal, comme la journalisation d'audit, des tags de métriques ou un contexte de tenant,
une seule fois pour chaque tâche exécutée par un worker. Implémentez `WorkerInterceptor` et enregistrez-le
avec `Worker::interceptor`, ou plusieurs avec `Worker::interceptors`. Chaque hook
transmet l'appel par défaut ; n'implémentez donc que les hooks dont vous avez besoin.
`PassthroughWorkerInterceptor` est un intercepteur sans effet. La forme des hooks correspond à celle
des intercepteurs des SDK [Python](./python.md#worker-interceptors) et
[PHP](./php.md#worker-interceptors).

Cet intercepteur d'audit journalise chaque résultat de tâche de workflow et chaque tentative d'activité :

```rust
use durable_workflow::interceptors::{
    ActivityInterceptorContext, ActivityNext, InterceptorFuture,
    WorkflowTaskInterceptorContext, WorkflowTaskNext, WorkflowTaskOutcome,
};
use durable_workflow::{AvroValue, Result, Worker, WorkerInterceptor};

struct AuditLog;

impl WorkerInterceptor for AuditLog {
    fn execute_workflow_task<'a>(
        &'a self,
        context: &'a WorkflowTaskInterceptorContext,
        next: WorkflowTaskNext<'a>,
    ) -> InterceptorFuture<'a, Result<WorkflowTaskOutcome>> {
        Box::pin(async move {
            let outcome = next.run().await;
            match &outcome {
                // The commands are new for this task even when it replayed
                // history first. A retry of a failed task has attempt > 1.
                Ok(outcome) => tracing::info!(
                    workflow_id = context.workflow_id(),
                    task_id = context.task_id(),
                    attempt = context.attempt(),
                    commands = outcome.commands().len(),
                    "workflow task completed"
                ),
                Err(error) => tracing::warn!(%error, "workflow task failed"),
            }
            outcome
        })
    }

    fn execute_activity(
        &self,
        context: ActivityInterceptorContext,
        next: ActivityNext,
    ) -> InterceptorFuture<'_, Result<AvroValue>> {
        Box::pin(async move {
            let activity_type = context.activity_type().to_owned();
            let attempt = context.attempt();
            let result = next.run(context).await;
            tracing::info!(%activity_type, attempt, ok = result.is_ok(), "activity attempt");
            result
        })
    }
}

let worker = Worker::new(client, "orders").interceptor(AuditLog);
```

L'[exemple `audit_interceptor`](https://github.com/durable-workflow/sdk-rust/blob/main/examples/audit_interceptor.rs)
du dépôt exécute le même intercepteur contre un Server auto-hébergé.

| Hook | S'exécute autour de | Contexte | `next` |
| --- | --- | --- | --- |
| `execute_workflow_task` | une tâche de workflow, relecture comprise | `WorkflowTaskInterceptorContext` | `next.run()` renvoie un `WorkflowTaskOutcome` en lecture seule |
| `execute_activity` | une tentative d'activité ou d'activité locale | `ActivityInterceptorContext` | `next.run(context)` renvoie le résultat de l'activité |
| `execute_query_task` | une tâche de requête | `QueryTaskInterceptorContext` | `next.run()` renvoie le résultat de la requête ou `QueryTaskFailure` |
| `execute_update_validation_task` | une tâche de validation de mise à jour | `UpdateValidationInterceptorContext` | `next.run()` renvoie un `UpdateValidationOutcome` en lecture seule |

Les contextes sont en lecture seule. Ils portent l'identifiant du worker, la file de tâches, le namespace et
l'identité de la tâche : identifiant de tâche, identifiant de workflow, identifiant d'exécution, type de workflow ou d'activité,
tentative et, pour les tâches de workflow, la longueur de l'historique, le porteur de trace de la tâche et
l'état de relecture. Un contexte d'activité expose aussi les arguments décodés, indique si
la tentative est une activité locale, et fournit l'`ActivityContext` que reçoit le handler.
Un contexte de validation de mise à jour porte l'identifiant et la tentative de
la tâche de validation, l'identifiant, l'identifiant d'exécution et le type du
workflow, le nom de la mise à jour et le porteur de trace.

Les intercepteurs s'exécutent dans l'ordre d'enregistrement. Le premier enregistré est le plus
extérieur : il s'exécute en premier avant la tâche et en dernier après elle. Chaque hook doit appeler
`next` pour poursuivre la chaîne ; le `next` le plus intérieur exécute le traitement propre du SDK.
Les erreurs de la tâche remontent inchangées à travers chaque intercepteur, sauf si
un intercepteur d'activité ou de requête les gère délibérément. Les intercepteurs
d'activité peuvent modifier les arguments avec `context.with_args(..)` et transformer les
résultats, et les intercepteurs d'activité et de requête peuvent répondre sans appeler `next`.
Les spans intégrés `ExecutionTelemetry` restent les plus extérieurs autour de toute la chaîne.

Les intercepteurs de tâche de workflow ne peuvent pas modifier ce qu'un workflow enregistre :

- `next.run()` ne prend aucune entrée ; la tâche s'exécute donc toujours telle qu'elle a été reçue.
- Le worker soumet exactement les commandes produites par le workflow. Le résultat en est
  une vue en lecture seule.
- Si la tâche échoue, le worker signale cet échec même lorsqu'un intercepteur
  renvoie `Ok`. Les intercepteurs le voient sous la forme `Error::WorkflowTaskFailed`, une
  description en lecture seule avec `.kind()`, `.message()` et `.debug()` ; le worker conserve
  l'erreur d'origine.
- Une erreur d'intercepteur après la réussite de la tâche, ou un retour sans exécuter
  `next`, fait échouer la tâche de workflow avec `Error::WorkflowTaskInterceptor`. Rien
  n'est enregistré et le Server relance la tâche. Le workflow n'échoue pas.
- Les intercepteurs s'exécutent sur chaque tâche de workflow. `context.replay_state()` vaut
  `Replaying` lorsque la tâche a rejoué des commandes validées par des tâches antérieures avant
  toute nouvelle exécution, et `Executing` pour une tâche sans historique validé. Le
  worker ne soumet jamais à nouveau les commandes rejouées ; les commandes d'un résultat sont donc toujours
  nouvelles pour cette tâche : auditez chaque résultat réussi, quel que soit l'état de relecture.
- Si une tâche échoue après qu'un intercepteur l'a observée, sa relance peut répéter le
  même résultat ; une valeur de `context.attempt()` supérieure à 1 identifie une relance, donc rendez
  idempotentes les écritures d'audit externes.

Les intercepteurs de validation de mise à jour ne peuvent pas modifier
l'acceptation d'une mise à jour :

- `next.run()` ne prend aucune entrée : le validateur s'exécute donc toujours
  sur la tâche telle qu'elle a été reçue, et le worker envoie l'approbation ou
  le rejet propre au validateur. Le résultat est une vue en lecture seule :
  `is_approved()`, `is_rejected()`, `is_worker_failure()`, `reason()` et
  `rejection()`.
- Une erreur d'intercepteur, un retour ou un échec sans exécuter `next`, ou
  l'abandon de la validation en cours de route amène le worker à signaler
  `update_validation_worker_failed` à la place. La mise à jour n'est pas
  acceptée, et une nouvelle tentative de l'appelant avec le même identifiant de
  requête interroge de nouveau le validateur.

Le `WorkflowEnvironment` hors ligne exécute les intercepteurs d'activité enregistrés sur le
worker qu'il enveloppe. Il n'a ni tâches de workflow ni tâches de requête ; ces hooks ne s'y exécutent donc
pas. Consultez le
[README du SDK Rust](https://github.com/durable-workflow/sdk-rust/blob/main/README.md#worker-interceptors)
pour le contrat complet des intercepteurs.

## Concurrence des tâches du worker {#worker-task-concurrency}

Les voies bornées ci-dessous nécessitent Rust SDK **4.3.1 ou ultérieur**. Vérifiez la version dans `Cargo.lock` : l’installation fixée plus haut appartient à une autre combinaison qualifiée et peut sélectionner un ancien SDK. La [vérification du paquet publié](https://github.com/durable-workflow/sdk-rust/issues/107#issuecomment-6360719863) confirme trois emplacements configurés, un quatrième callback admis après libération d’un emplacement et sept workflows terminés, dont un échec d’activité traité. Les exigences de protocole Server précédentes restent applicables.

`Worker::max_concurrent_workflow_tasks(...)` et `Worker::max_concurrent_activity_tasks(...)` valent chacun **10** par défaut. `run()` et `run_until()` utilisent des voies bornées indépendantes pour workflow et activité distante. Choisissez **1** pour une exécution séquentielle au sein de cette famille de tâches. Par exemple, configurez un client existant avant d’enregistrer les handlers applicatifs :

```rust
use durable_workflow::Worker;

let mut worker = Worker::new(client.clone(), "payments")
    .max_concurrent_workflow_tasks(1)
    .max_concurrent_activity_tasks(1);
```

Enregistrez les handlers, puis lancez `run()` ou `run_until()` normalement. Deux limites à un permettent encore une tâche de workflow et une tâche d’activité distante simultanées. Les requêtes de lecture gardent leur propre voie de polling. Les clones partagent la capacité configurée, y compris entre appels simultanés à `run_once()` ; cloner ne crée pas de quota indépendant supplémentaire.

La disponibilité des heartbeats suit les tâches réellement réclamées : chargement d’entrée/historique, exécution et confirmation. Un long poll vide laisse la capacité disponible. Succès, échec, refus et annulation libèrent l’emplacement local. Les activités locales inline occupent leur emplacement de **tâche de workflow** et contournent le pool distant ; la limite d’activité ne borne donc pas séparément l’exécution inline entre workflows.

Les handlers sont des futures async Tokio et doivent céder la main. Utilisez `tokio::task::spawn_blocking` ou un processus séparé pour le travail bloquant, avec une limite explicite d’annulation et d’arrêt. Augmenter la concurrence n’isole pas le CPU et ne rend pas un thread détaché annulable. Voir l’[API Worker](https://rust.durable-workflow.com/durable_workflow/struct.Worker.html) du SDK installé.

## Arguments positionnels d’une activité {#positional-activity-arguments}

Une activité reçoit une liste ordonnée d’arguments. Un tuple Rust fournit
les mêmes positions que le tableau d’arguments PHP. Les deux appels
transmettent l’identifiant de la commande et le montant comme deux arguments.

```rust
let receipt: String = context
    .activity_typed("orders.charge", ("order-42", 500_u64))
    .await?;
```

```php
$receipt = $context->activity('orders.charge', ['order-42', 500]);
```

Utilisez `Worker::register_typed_activity_args` avec un tuple tel que
`(String, u64)` pour lire les deux arguments dans une activité Rust. En PHP,
déclarez ces deux paramètres après le contexte de l’activité.

Pour transmettre une liste comme argument unique, utilisez
`(vec![12_u64, 34],)` en Rust ou `[[12, 34]]` en PHP. L’API existante
`Worker::register_typed_activity` peut recevoir cette liste sous la forme
`Vec<u64>`. Avec l’API positionnelle, le type d’entrée est `(Vec<u64>,)`.

## Budgets de tentatives reçus par une activité {#activity-retry-info}

Rust SDK **4.8.0 ou ultérieur** expose `ActivityContext::retry_info()` dans les gestionnaires d’activités en mode service. Vérifiez le crate installé dans `Cargo.lock` : la version d’installation sélectionnée séparément ci-dessus peut être plus ancienne. Le `ActivityRetryInfo` renvoyé conserve le `attempt_number()` original et le JSON `policy()` reçu, y compris les champs inconnus. Cet instantané immuable de l’invocation est indépendant des champs de compatibilité modifiables du contexte.

Utilisez `attempt_limit()` et `is_last_configured_attempt()` pour interpréter le budget reçu :

| Politique de tentatives reçue | `ActivityAttemptLimit` | Dernière tentative configurée |
| --- | --- | --- |
| Objet avec un entier positif `max_attempts: n` | `Bounded(n)`, première tentative comprise | `Some(true)` lorsque la tentative originale atteint ou dépasse `n`, sinon `Some(false)` |
| Objet avec `max_attempts: null` | `Unlimited` | `Some(false)` |
| Politique omise, null à la racine, champ absent ou limite invalide | `Unknown` | `None` |

Le helper renvoie aussi `None` pour un numéro de tentative nul invalide. Le comportement de planification par défaut du runtime ne prouve pas les métadonnées reçues : le contrôle publié sur Server 2.11.0 sans politique définie par l’auteur omet l’instantané et indique donc `Unknown`, sans déduire `Bounded(1)`. `policy()` distingue une politique omise d’un JSON null reçu sans considérer l’un ou l’autre comme illimité. L’[acceptation avec installation normale](https://github.com/durable-workflow/sdk-rust/issues/135#issuecomment-6366200791) comprend ce contrôle et l’exemple ci-dessous.

Pour choisir une solution de repli ou enregistrer une alerte applicative lors de la dernière tentative configurée, enregistrez un gestionnaire sur votre Worker existant :

```rust
use durable_workflow::{json, Worker};

pub fn register_charge(worker: &mut Worker) {
    worker.register_activity("charge", |ctx, _| async move {
        let retry = ctx.retry_info();
        if retry.is_last_configured_attempt() == Some(true) {
            // Select a final-attempt fallback or record an application alert.
        }
        Ok(json!({"attempt": retry.attempt_number()}))
    });
}
```

`Some(false)` ne promet pas une nouvelle exécution. Un échec non réessayable, l’annulation, la fermeture du workflow ou des échéances dépassées peuvent terminer le travail avant épuisement du budget configuré. Le helper ne change pas l’admission des tentatives et n’accorde pas de temps supplémentaire.

Les activités locales et les appels directs à `testing::WorkflowEnvironment::run_activity` n’ont pas d’instantané reçu du Server et indiquent une politique inconnue. Les nouveaux tests `run_workflow` exposent l’instantané modélisé enregistré dans leur historique généré. Cette sémantique de test ne prouve pas qu’un Server déployé transmet une politique. Voir [ActivityRetryInfo](https://rust.durable-workflow.com/durable_workflow/struct.ActivityRetryInfo.html) et [ActivityAttemptLimit](https://rust.durable-workflow.com/durable_workflow/enum.ActivityAttemptLimit.html).

## Identité stable des activités et idempotence des effets externes {#activity-identity}

Le SDK Rust **4.9.0 ou ultérieur** expose l’identité reçue à l’origine via `ActivityContext`. Vérifiez le crate installé dans `Cargo.lock` : la version d’installation choisie séparément ci-dessus peut être plus ancienne. Ces méthodes renvoient des valeurs `Option<&str>` immuables capturées dans le claim initial, y compris pour les activités des sessions de worker.

| Méthode | Identité et usage |
| --- | --- |
| `activity_execution_id()` | Une exécution logique d’activité à travers ses tentatives ; servez-vous-en pour dédupliquer une opération externe. |
| `workflow_id()` | ID de l’**instance** de workflow propriétaire ; utilisez-le pour la corrélation métier. |
| `run_id()` | ID du **run** de workflow propriétaire ; utilisez-le pour corréler cette exécution précise. |

Dérivez une clé pour une opération précise et transmettez-la à une API externe idempotente ou à un registre durable des effets. Ce handler construit seulement la clé : il ne débite aucun paiement et ne réalise pas la déduplication externe. Il refuse une identité absente avant tout effet ; l’application peut aussi fournir sa propre clé métier explicitement stable.

```rust
use durable_workflow::{json, ActivityError, Worker};

pub fn register_charge(worker: &mut Worker) {
    worker.register_activity("charge", |ctx, _| async move {
        let execution_id = ctx.activity_execution_id().ok_or_else(|| {
            ActivityError::new("MissingActivityIdentity", "Server activity identity is required")
                .non_retryable(true)
        })?;
        // Pass this key to an idempotent downstream API or durable effect ledger.
        let key = format!("payments:charge:{execution_id}");
        Ok(json!({
            "idempotency_key": key,
            "workflow_id": ctx.workflow_id(),
            "run_id": ctx.run_id(),
        }))
    });
}
```

Lorsqu’un ancien Server omet ces champs, ils restent `None`. Ne remplacez jamais un ID logique absent par un ID de tâche, un ID de tentative ou un numéro de tentative : la clé changerait lors du retry. Les activités locales inline peuvent recevoir les vrais ID du workflow/run parent, mais ne possèdent pas d’ID d’exécution d’activité du Server avant l’enregistrement de leur commande. Les tests d’activité sans Server ne reçoivent aucune identité de claim.

Une clé stable ne permet d’éviter les effets en double que si le système externe respecte cette clé. La [politique de nouvelle tentative](./activity-options.md#default-attempts) peut toujours faire exécuter l’activité à nouveau ; cette API ne rend pas les effets externes exactement une fois, ne restaure pas la progression des heartbeats et ne fournit pas de checkpoints d’activité permettant une reprise.

Consultez les [méthodes d’identité d’ActivityContext](https://rust.durable-workflow.com/durable_workflow/struct.ActivityContext.html#method.activity_execution_id) et la [vérification d’installation normale 4.9.0](https://github.com/durable-workflow/sdk-rust/issues/139#issuecomment-6367230500) avec les contrôles ordinary/cooperative, locaux et de sessions de worker. Le contrat commun figure dans les [garanties d’exécution](../constraints/execution-guarantees.md#service-activity-identity).

## Rapports d’échec bornés {#bounded-failure-reports}

Ces limites nécessitent **Rust SDK 4.10.1 ou ultérieur réellement installé**. Vérifiez le `Cargo.lock` du worker : un nouveau client ou checkout ne met pas à jour un ancien worker. Elles concernent les rapports sortants, pas l’historique reçu ni les autres payloads métier.

| Champ ou enveloppe | Maximum |
| --- | --- |
| Message UTF-8, marqueur compris | 62 KiB |
| Stack lorsque pris en charge | 128 KiB |
| Total sérialisé des details, diagnostics et métadonnées facultatifs | 64 KiB |
| Corps complet encodé de la requête d’échec | 1 MiB |

La limite effective réserve 2 KiB sous le budget initial 64 KiB pour les préfixes de timeline du Server publié. Échappement JSON, marqueurs, identité du claim et tous les autres champs comptent dans le corps encodé. Une limite de transport connue plus basse peut encore réduire ces maxima. Les petits rapports conservent leur contenu initial.

Le texte excessif porte un marqueur visible. Le champ existant `diagnostics.sdk_failure_truncation`, lorsque le schéma le permet, indique tailles initiales et champs omis. Les schémas workflow/query-task sans diagnostics et les messages de commande simples portent ces statistiques dans le marqueur. Les details Avro restent une enveloppe/référence runtime complète valide ou sont entièrement omis et marqués ; le base 64 n’est jamais coupé en une valeur corrompue.

Le type initial d’exception, la décision de retry et l’identité obligatoire du claim sont préservés. Les consommateurs bas niveau peuvent utiliser `Client::fail_activity_task_with_failure` et `Client::fail_workflow_task_with_failure` avec le schéma publié. `Error::FailureReporting` refuse explicitement un rapport dont les données obligatoires ne tiennent pas ; il ne décide pas du retry métier et n’invente pas une identité plus courte.

Les échecs locaux sont bornés avant leur observation par le workflow, normalisation des espaces/NUL du Server publié comprise. Le contrôle final ne réécrit ni message local déjà observé ni autre payload métier ; il refuse si ces données fixes ne tiennent pas.

Ces limites SDK ne prouvent pas une correction du stockage des résumés Core, la livraison d’un autre SDK ou l’adoption dans une image Server. Les anciens workers peuvent encore ne pas transmettre un échec excessif. Voir la [politique du source publié](https://github.com/durable-workflow/sdk-rust/blob/dd58dd146f1337c3be24ad18fe65e3bb31d78b58/README.md#failure-report-limits) et le [guide commun](../failures-and-recovery.md#rust-failure-report-limits).

## Causes des échecs d’activité {#activity-failure-causes}

Rust SDK **5.13.0** et ultérieur peut signaler pourquoi une activité a échoué avec une chaîne de causes portables. Placez des valeurs `FailureCause` dans la chaîne de sources sous l’`ActivityError` que signale l’activité, la cause immédiate en premier :

```rust
use durable_workflow::{ActivityError, Error, FailureCause};

fn ledger_failure() -> Error {
    ActivityError::new("ledger.limit_exceeded", "The ledger limit was exceeded")
        .with_source(
            FailureCause::new("ledger.storage_busy", "Storage busy")
                .with_source(FailureCause::new("ledger.connection_reset", "Connection reset")),
        )
        .into()
}
```

Le code de workflow les lit avec `ActivityFailure::causes()`, qui renvoie des valeurs `ActivityFailureCause` avec `failure_type` et `message` :

```rust
match ctx.activity("ledger.post", json!([entry])).await {
    Err(Error::ActivityFailed(failure)) => {
        for cause in failure.causes() {
            tracing::info!(cause_type = cause.failure_type, message = cause.message, "activity failure cause");
        }
    }
    other => { /* handle the result or another error */ }
}
```

Le worker n’envoie des causes que lorsque sa réponse d’enregistrement annonce la capacité `activity_failure_cause_chain`, ce qui nécessite le Server natif 3.54.0 ou ultérieur avec `DW_ACTIVITY_FAILURE_CAUSES_ENABLED=true`. Les activités locales n’envoient jamais de causes. La liste s’arrête au premier maillon qui n’est pas une `FailureCause` et à la première cause qui ne tient pas dans les limites annoncées. Les chaînes ne sont jamais rognées ni tronquées. Si le Server refuse la liste, le worker journalise le refus sans le texte des causes et signale le même échec une fois de plus sans causes. Les causes ne changent jamais le type signalé, les détails, l’indicateur `non_retryable` ni la décision de nouvelle tentative.

Les workers de workflow enregistrent `activity_failure_cause_chain_reader`. Mettez-les à niveau avant d’activer le réglage du Server. Une exécution qui conserve des causes ne s’exporte que sous forme d’enveloppe portable : `Client::export_portable_workflow_history(workflow_id, run_id, signing_key)` la demande et la vérifie, et `WorkflowHistory::from_portable_export` la rejoue. `Client::export_workflow_history` reçoit `409 history_export_portable_envelope_required` pour une telle exécution. L’ordre de déploiement est décrit dans [Chaînes de causes des échecs d’activité](../failures-and-recovery.md#activity-failure-cause-chains).

## Backoff des nouvelles tentatives d’activité {#activity-retry-backoff}

Depuis Native Server 3.35.0, les activités distantes nouvellement planifiées sans délai start-to-close, schedule-to-close ou de heartbeat disposent d’une heure par tentative. Consultez les [règles de délai et le paramètre de namespace](./activity-options.md#default-remote-activity-deadline). Sans politique de nouvelle tentative, une activité n’a droit qu’à [une tentative](./activity-options.md#default-attempts).

`ActivityRetryPolicy::new(max_attempts)` compte toutes les tentatives, y compris
la première. Avec `exponential_backoff(initial, coefficient, maximum_interval)`,
passer `None` ne fixe aucun plafond d’intervalle. Passez `Some(maximum)` pour
plafonner explicitement les intervalles. La politique par défaut reste une
tentative avec une liste de backoff vide.

Pour neuf tentatives au total, un délai initial d’une seconde, un coefficient
de deux et `None` encodent `1, 2, 4, 8, 16, 32, 64, 128` secondes pour les
huit nouvelles tentatives. Le budget fini de tentatives et l’échéance
schedule-to-close d’origine, lorsqu’elle est configurée, continuent de limiter
les nouvelles tentatives. Un dépassement arithmétique ou de la plage du
protocole renvoie `ActivityOptionsErrorKind::BackoffOverflow` à la validation.

La relecture conserve la liste complète des délais enregistrés et la compare
exactement, avec les autres champs connus de la politique. Modifier seulement
le maximum reste compatible si la liste encodée demeure identique. Un maximum
qui change cette liste change la politique, même si l’entrée modifiée n’a pas
été utilisée. Ajouter un plafond de 60 secondes à l’exemple change sa liste
et peut entraîner un refus de la relecture avec `activity_retry_policy_mismatch`.

Consultez la [recette Rust des politiques de nouvelle tentative](https://github.com/durable-workflow/sdk-rust/blob/7325699d7f09e57293d66169541d26efdd484f82/README.md#activity-retry-policies)
et l’[API ActivityRetryPolicy publiée](https://rust.durable-workflow.com/durable_workflow/struct.ActivityRetryPolicy.html#method.exponential_backoff).

## Activités locales {#local-activities}

Le SDK Rust 3.1.0 ajoute l’exécution locale en ligne sur les workers configurés
avec `Worker::local_activities(true)`. Enregistrez les callbacks via les
méthodes ordinaires d’enregistrement d’activités, puis utilisez les méthodes
d’activité locale du contexte de workflow. L’[exemple exécutable](https://github.com/durable-workflow/sdk-rust/blob/3.1.0/examples/local_activities.rs)
et la [référence LocalActivityOptions](https://rust.durable-workflow.com/durable_workflow/struct.LocalActivityOptions.html)
décrivent les tentatives et délais.

Server enregistre le résultat terminal pour la relecture à froid.
Des effets locaux non validés peuvent se reproduire après la perte d’un worker
et doivent être idempotents. Les callbacks asynchrones doivent rendre la main
à Tokio. Le travail bloquant exige une supervision de processus séparée.
L’exécution locale en ligne et la supervision locale coopérative préparée
utilisent des profils de worker distincts.

## Sessions de worker {#worker-sessions}

Activez `Worker::worker_sessions(true)` et déclarez les exigences satisfaites
par votre worker avec `capabilities(...)`. Routez les activités distantes
avec `in_worker_session(WorkerSessionOptions::new(session_id))`.
Le contexte d’activité donne accès au handle partagé via `worker_session()`.
Les handles explicites prennent en charge `create()`, `renew()` et
`close(reason)` après enregistrement du worker.

Bornez le nombre de sessions avec `max_concurrent_worker_sessions(...)`
et la concurrence d’activité avec `max_concurrent_activities(...)`.
Renouvelez explicitement les handles inactifs. Les battements d’activité
renouvellent aussi le bail du détenteur, en conservant le TTL absolu d’origine.
Un callback asynchrone qui rend la main à Tokio est abandonné lorsque son
bail ou TTL observé localement expire, sans exiger de battements applicatifs.

Les ressources de session vivent dans le processus détenteur. Un remplaçant
doit les reconstruire. Les effets externes interrompus nécessitent idempotence
et protection contre les tentatives obsolètes. Les résultats validés sont relus
sans réexécuter le callback. L’arrêt propre ferme les sessions détenues avant
désenregistrement. Les activités locales ne peuvent pas utiliser ce routage.

La prise en charge commence avec le SDK Rust 3.2.0. Utilisez Server 2.5.1
ou ultérieur. L’[exemple exécutable](https://github.com/durable-workflow/sdk-rust/blob/3.2.0/examples/worker_sessions.rs)
réutilise un cache local au processus entre deux activités typées et affiche
sa génération. Consultez [WorkerSessionOptions](https://rust.durable-workflow.com/durable_workflow/struct.WorkerSessionOptions.html)
et [WorkerSession](https://rust.durable-workflow.com/durable_workflow/struct.WorkerSession.html)
pour la configuration et les méthodes de cycle de vie.

## Exécution sticky bornée {#bounded-sticky-execution}

Activez `Worker::sticky_cache(StickyCacheOptions::new(capacity))` pour conserver
un historique encodé immuable destiné aux relectures suivantes. Le cache est
désactivé par défaut. Définissez `max_history_bytes(...)` et `ttl(...)`
pour borner l’historique conservé et sa durée de vie. Prévoyez de la mémoire
supplémentaire pour le décodage et la relecture.

Le cache utilise les identités de workflow, d’exécution et de build.
Le remplacement du worker, l’expiration, l’éviction ou un curseur d’historique
invalide provoque un repli vers l’historique durable complet. Les workflows
terminaux et workers arrêtés suppriment leurs entrées. Le code doit être relu
correctement avec un cache vide.

La prise en charge commence avec le SDK Rust 3.4.0 et la référence Server
qualifiée. Consultez la [référence de configuration](https://rust.durable-workflow.com/durable_workflow/struct.StickyCacheOptions.html),
l’[exemple exécutable](https://github.com/durable-workflow/sdk-rust/blob/3.4.0/examples/sticky_execution.rs)
et le [guide d’affinité portable des workers](./portable-worker-affinity.md).

## Préparer l’exemple du dépôt publié {#prepare-the-released-repository-example}

L’[exemple `hello_world`](https://github.com/durable-workflow/sdk-rust/blob/4b2440a5618ccc1c98960ea2e1e62127042c3590/examples/hello_world.rs)
enregistre un worker Rust, démarre un workflow, envoie un signal, exécute une
activité, émet un battement d’activité et attend le résultat terminé. Comme il exécute client applicatif et worker dans un même processus, le parcours
ci-dessous utilise un Server auto-hébergé.

Pour un exercice source reproductible, récupérez le code exact de la crate
indiqué par la combinaison qualifiée. La valeur ci-dessous est générée depuis
cette référence lisible par machine. Le répertoire d’exemple est absolu afin
que l’étape suivante puisse y accéder directement :

<!-- docs-example id="rust.sdk.repository-source" -->
```bash
export DURABLE_WORKFLOW_RUST_VERSION=%%artifact.rustSdkVersion%%
export DURABLE_WORKFLOW_RUST_EXAMPLE_DIR="$PWD/durable-workflow-rust-${DURABLE_WORKFLOW_RUST_VERSION}"
git clone --depth 1 --single-branch --branch "$DURABLE_WORKFLOW_RUST_VERSION" \
  https://github.com/durable-workflow/sdk-rust.git "$DURABLE_WORKFLOW_RUST_EXAMPLE_DIR"
```

## Exécuter l’exemple combiné avec Server auto-hébergé {#run-the-combined-example-with-self-hosted-server}

L’exemple `hello_world` non modifié accepte un seul jeton pour un Server
auto-hébergé dont la politique d’authentification autorise le même identifiant
pour les commandes de workflow et l’interrogation des tâches :

<!-- docs-example id="rust.sdk.self-hosted" -->
```bash
cd "$DURABLE_WORKFLOW_RUST_EXAMPLE_DIR"
DURABLE_WORKFLOW_SERVER_URL=http://localhost:8080 \
DURABLE_WORKFLOW_AUTH_TOKEN=dev-token \
cargo run --example hello_world
```

L’exemple utilise l’espace de noms `default` provisionné par le démarrage
rapide Server local. Utilisez `DURABLE_WORKFLOW_TASK_QUEUE` pour remplacer sa file
`rust-workers` par défaut.

## Démarrer avec des délais de workflow appliqués par Server {#start-with-server-enforced-workflow-timeouts}

Le SDK Rust fournit `WorkflowStartOptions` et
`Client::start_workflow_with_options` pour les échéances de workflow
appliquées par Server même après la fin du processus de démarrage.
Le délai d’exécution global couvre toute l’instance, y compris les
continuations avec une nouvelle exécution. Le délai d’une exécution couvre
une seule exécution et est recalculé au début de la suivante.

<!-- docs-example id="rust.workflow-start-timeouts" -->
```rust
use durable_workflow::{json, Client, Result, WorkflowStartOptions};

async fn start(client: &Client) -> Result<()> {
    let handle = client.start_workflow_with_options(
        "orders.await-payment",
        "orders",
        "order-42",
        WorkflowStartOptions::new()
            .execution_timeout_seconds(300)
            .run_timeout_seconds(30),
        json!([{"order_id": "order-42"}]),
    ).await?;

    println!("workflow={} run={:?}", handle.workflow_id, handle.run_id);
    Ok(())
}
```

`Client::start_workflow` laisse les deux délais non définis. Spécifiez un délai en secondes entières ou passez `0` pour effacer cette option. Si les deux délais sont définis, celui d’une exécution ne peut pas dépasser celui de l’instance. Le SDK omet les délais non définis. Le serveur applique la politique de l’espace de noms. Sans limite applicable, le délai reste illimité. Consultez [Délais d’attente](/docs/features/timeouts) pour les échéances et le comportement de continue-as-new.

`WorkflowStartOptions` définit aussi le mémo de la nouvelle exécution avec
`.memo(key, value)` et ses attributs de recherche avec
`.search_attributes(update)`, à partir d’un `SearchAttributeUpdate` typé.
Chacun n’est envoyé que s’il contient une entrée ; une description ou une
requête de visibilité les voit donc avant la première tâche de workflow de
l’exécution. `Client::signal_with_start` les accepte dans
`SignalWithStartOptions.start`. Une suppression d’attribut de recherche n’a
pas de sens au démarrage et est refusée avant tout envoi. Un démarrage qui
renvoie une exécution ouverte existante conserve le mémo et les attributs de
recherche de cette exécution.

Ce sont des politiques de workflow. `WorkflowResultOptions::timeout`
interrompt uniquement l’attente locale de `result()`. Il ne ferme,
n’annule ni ne modifie l’exécution. L’appelant peut inspecter l’identité
retournée et attendre de nouveau. Une échéance configurée par
`WorkflowStartOptions` est un état durable Server. À son expiration,
Server ferme l’exécution avec le résultat terminal `timed_out`.

## Groupes parallèles déterministes {#deterministic-parallel-groups}

`WorkflowContext::parallel` et son alias `join` composent activités,
workflows enfants, temporisateurs, groupes mixtes et imbriqués sans nouvelle
commande Server. Les constructeurs de `ParallelOperation` diffèrent
chaque feuille jusqu’à ce que l’arbre complet soit connu :

```rust
use durable_workflow::{json, ChildWorkflowOptions, ParallelOperation};
use std::time::Duration;

let results = ctx.parallel(vec![
    ParallelOperation::activity("load-profile", json!(["customer-42"])),
    ParallelOperation::group(vec![
        ParallelOperation::child_workflow(
            "quote-shipping",
            ChildWorkflowOptions::new("shipping-workers"),
            json!(["customer-42"]),
        ),
        ParallelOperation::timer(Duration::from_secs(1)),
    ]),
]).await?;
```

Chaque feuille porte l’identité stable du groupe partagé et son chemin complet
de l’extérieur vers l’intérieur. Les résultats réussis conservent la structure
imbriquée et l’ordre d’entrée. `Error::ParallelFailed` préserve la cause
typée de la feuille, son chemin déterministe, le chemin du groupe et les
membres voisins terminés. Les historiques en attente et terminés sont relus
sans nouvelle planification. Les doublons exacts et fins tardives ne changent
pas le résultat positionnel retenu.

## Sélection durable de la première fin {#durable-first-completion-selection}

`WorkflowContext::select` et `select_keyed` démarrent deux membres ensemble,
comme une activité, un workflow enfant, un temporisateur, un signal, une
attente conditionnelle ou un groupe de workflows enfants, puis reprennent avec
le gagnant enregistré par le runtime. Native Server n’admet que les paires
qu’il liste dans `selection_member_pairs` et refuse les autres formes avec
`development_selection_shape_unqualified` ; consultez
[les paires de sélection](../features/concurrency.md#selection-pairs) :

```rust
use durable_workflow::{json, ParallelOperation, SelectionKey};
use std::time::Duration;

let selected = ctx.select_keyed(vec![
    ("resolver", ParallelOperation::activity("resolve-request", json!([request_id]))),
    ("deadline", ParallelOperation::timer(Duration::from_secs(2))),
]).await?;

if selected.key == SelectionKey::Name("deadline".to_string()) {
    if let Some(resolver) = selected.handle(&SelectionKey::Name("resolver".to_string())) {
        resolver.cancel().await?;
    }
}
```

`SelectionResult` préserve la clé ou l’index stable, le type et l’identité
de l’opération, la valeur ou l’échec typé et un `DurableOperationHandle`
par membre. Un perdant continue sauf si le workflow attend ensuite
`handle.await_result()` ou `handle.cancel()`. La future d’annulation
se résout en unité. Seul un événement validé `SelectionOperationCancelled`
prouve que l’annulation a gagné. La relecture dépasse une demande sans marqueur,
et `await_result()` retourne toujours une fin validée en premier.
Le redémarrage et la relecture utilisent le gagnant persistant.
Les événements terminaux tardifs ou en double ne peuvent pas le modifier.

## Opérations de service {#service-operations}

À partir de la version 4.0.0, `ctx.call_nexus_service_with_options` appelle une
opération qu’un espace de noms publie dans le catalogue de services (Nexus), et
`ctx.call_nexus_service` en appelle une dans l’espace de noms du workflow.
Consultez [Appels de service entre espaces de noms](./service-operations.md)
pour en publier une. La relecture renvoie le résultat enregistré sans rappeler
l’opération :

```rust
use durable_workflow::{NexusServiceOptions, Value, WorkflowContext};

async fn bill(ctx: WorkflowContext, order: Value) -> durable_workflow::Result<Value> {
    let mut options = NexusServiceOptions::new();
    options.target_namespace = Some("billing".into());
    let reply = ctx
        .call_nexus_service_with_options("billing", "invoices", "create", options, order)
        .await?;
    reply.result.deserialize()
}
```

Un appel échoué renvoie `Error::NexusOperationFailed`, dont `status`,
`exception_type` et `message` décrivent l’échec et dont `service_call_id`
désigne l’appel.

Par défaut, l’appel attend le résultat. Lorsque `options.wait_for` vaut
`NexusWaitFor::Accepted`, il revient dès que l’appel est admis, et l’issue
ultérieure de l’appel n’atteint pas le workflow. Sur un Server qui n’exécute
pas les appels de service, il renvoie `Error::ServiceOperationsUnavailable` et
n’envoie rien.

## Compensation des sagas {#saga-compensation}

N’enregistrez une compensation qu’après la fin de l’activité correspondante,
puis transmettez le résultat des opérations principales à `Saga::finish` :

```rust
let mut saga = ctx.saga();
let outcome = async {
    let flight = ctx.activity("trip.reserve-flight", json!([])).await?;
    saga.add_compensation("trip.cancel-flight", json!([flight]))?;

    let hotel = ctx.activity("trip.reserve-hotel", json!([])).await?;
    saga.add_compensation("trip.cancel-hotel", json!([hotel]))?;

    ctx.activity("trip.charge", json!([])).await?;
    Ok(json!({"status": "booked"}))
}.await;

saga.finish(outcome).await
```

Un échec géré exécute la commande d’activité existante dans l’ordre inverse
d’enregistrement, une compensation à la fois. La compensation s’arrête au
premier échec. `Error::SagaCompensationFailed` préserve les deux erreurs
typées, le type d’activité de compensation et son ordre d’enregistrement
à travers les redémarrages et relectures.
Un `cancel_workflow` terminal ne reprend pas le code pour exécuter les compensations.

## Effets de bord déterministes et marqueurs de version {#deterministic-side-effects-and-version-markers}

Le SDK Rust enregistre les petites valeurs non déterministes avec
`WorkflowContext::side_effect` et produit des UUIDv4 déterministes avec
`WorkflowContext::uuid_v4`. Une relecture à froid décode la valeur
enregistrée sans rappeler le callback. Des marqueurs réordonnés, manquants,
en double ou au codec incompatible retournent
`Error::NonDeterministicReplay`.

Utilisez `WorkflowContext::get_version(change_id, min_supported, max_supported)`
pour garder les anciennes et nouvelles branches compatibles avec la relecture
pendant un déploiement. Les nouvelles exécutions enregistrent `max_supported`.
Les anciennes réutilisent le marqueur durable. `patched(change_id)` fournit
la forme booléenne de déploiement et `deprecate_patch(change_id)` préserve
le marqueur après la fin des anciennes branches. Les [effets de bord](/docs/features/side-effects/)
et la [gestion des versions](/docs/features/versioning/) décrivent ces règles communes.
Avant d’augmenter `min_supported` ou de supprimer une branche `patched()`,
utilisez la [vérification de l’utilisation des versions](/docs/features/versioning/#check-version-usage)
pour identifier les exécutions ouvertes qui en dépendent encore ; à partir de 6.8.0,
`Client::workflow_version_usage(VersionUsageOptions::new(workflow_type, change_id, min_version))`
la lit, une page par appel. Les marqueurs enregistrés par le SDK Rust sont
classés de la même façon que ceux des autres SDK.

## Journalisation de workflow consciente du replay {#workflow-logging}

Rust SDK 4.17.0 ajoute `ctx.logger().info("message")` pour les observations issues du code de workflow. Les événements passent par le subscriber `tracing` existant de l’application, avec la cible `durable_workflow::workflow` et les champs immuables liés par le SDK `namespace`, `workflow_instance_id` et `workflow_run_id`. Configurez le subscriber hôte ; le SDK n’en installe aucun globalement.

Les appels de journalisation ordinaires s’exécutent à nouveau lorsqu’un worker reconstruit l’historique du workflow. Le logger de workflow reste silencieux pendant le replay du préfixe validé, les requêtes/replays hors ligne et les historiques terminés, y compris après un remplacement à froid, ainsi qu’en dehors d’une invocation active. Il peut émettre uniquement dans une nouvelle exécution au-delà du préfixe avec une identité de run complète et liée. `ctx.replay_state()` observe cette frontière vivante de l’historique consommé, plutôt qu’un booléen figé au début de la tâche :

| `WorkflowReplayState` | Observation |
| --- | --- |
| `Replaying` | Reconstruction de l’historique validé ou d’une requête ; les logs du workflow sont supprimés. |
| `Executing` | Nouvelle exécution au-delà du préfixe validé ; le retry d’une tâche non validée peut répéter des logs. |
| `Unavailable` | En dehors de cette invocation du workflow ou si l’état ne peut pas être lu sûrement ; les logs sont supprimés. |

Gardez l’ordre des commandes durables indépendant de cet état d’observation et de la livraison des logs. Un log d’une tentative non validée peut se répéter après un crash ou un retry ; ce logger n’est pas une outbox garantissant exactement une fois. Gardez les handlers de l’application bornés et non bloquants, par exemple via une file de journalisation gérée par l’application. Les panics du subscriber avec déroulement de pile sont isolés du résultat du workflow ; les arrêts du processus et handlers bloquants restent à la charge de l’application.

Consultez le [guide de journalisation publié](https://github.com/durable-workflow/sdk-rust/blob/4.17.0/README.md#workflow-logging), l’[API WorkflowLogger](https://rust.durable-workflow.com/durable_workflow/struct.WorkflowLogger.html) et l’[API WorkflowReplayState](https://rust.durable-workflow.com/durable_workflow/enum.WorkflowReplayState.html). Les [contrôles cycle de vie/deadline depuis le registre](https://github.com/durable-workflow/sdk-rust/pull/269#issuecomment-6868388853) et l’[acceptation de journalisation avec quatre processus](https://github.com/durable-workflow/sdk-rust/pull/269#issuecomment-6868494262) ont été enregistrés sur le tuple nommé native Server 3.10.0 linux/amd64. Les autres bindings et qualifications plus larges de replay/producteur gardent leur propre périmètre.

## Heure du workflow sûre pour le replay {#replay-safe-workflow-time}

`WorkflowContext::replay_now()` renvoie l'heure métier UTC sûre pour le replay
sous la forme `Result<DateTime<Utc>>`. À l'entrée ordinaire, c'est le début du run (pour un successeur de redrive, le début du run d'origine) issu du `replay_clock` de la tâche (Server 3.6.0 et ultérieur). Après chaque
étape durable consommée prise en charge (activités, temporisateurs, workflows
enfants, groupes validés), c'est l'heure enregistrée de cette étape. Une attente de condition marquée pour
l'horloge de résolution v1 renvoie son instant de résolution enregistré
lorsqu'un signal la satisfait (Rust SDK 5.1.0 et ultérieur, avec Server natif
3.34.0 ou Workflow 2.48.0). Toute autre attente de condition satisfaite
conserve la valeur précédente, et une attente de condition qui expire renvoie
l'heure enregistrée de son temporisateur d'expiration (Rust SDK 4.31.0 et
ultérieur). Voir [Attentes de conditions](./python.md#condition-wait-clock). Une attente de
signal satisfaite conserve aussi la valeur précédente (Rust SDK 4.32.0 et
ultérieur), car le Server n'enregistre `SignalApplied` qu'à la fin de la tâche
de workflow qui reprend l'exécution. Les versions antérieures rejouent l'heure
de `SignalApplied`, que leur première exécution ne pouvait pas lire. Les lectures répétées entre étapes durables
renvoient la même valeur, et chaque replay renvoie les mêmes valeurs. Après `select()` ou `select_keyed()`, l'horloge renvoie l'heure enregistrée de la décision de sélection (Rust SDK 4.29.0 et ultérieur), même si un membre perdant se termine plus tard. Ordonnez les événements émis par offset de stream, séquence de l'outbox ou compteur local au workflow, et non par cet horodatage.

Lorsque le SDK ne peut pas prouver l'heure, il renvoie
`Error::ReplayClockUnavailable`. Cela inclut les opérations en ligne et locales
(effets de bord, marqueurs de version, activités locales, mémos), qui restent
indisponibles jusqu'à ce que Core définisse une heure persistée pour elles. Une
lecture d'horloge juste après une telle étape n'est portable ni entre runners
ni dans des flottes mixtes ; voir
[Les lectures d'horloge après une étape en ligne ne sont pas portables](./python.md#inline-step-clock-reads).
Le replay hors ligne fournit un porteur avec `WorkflowHistory::replay_clock(carrier)`.
Consultez la [sémantique d'horloge commune aux SDK](./python.md#advancing-replay-clock)
pour la liste complète, la règle des requêtes et validations, l'état de
publication et la note de mise à niveau.

## Règles de déterminisme Rust {#rust-determinism-rules}

Une relecture doit produire les mêmes commandes durables dans le même ordre pour l’entrée et l’historique enregistrés. Les collections, horloges et primitives de concurrence ordinaires de Rust ne préservent pas automatiquement ce contrat :

| Motif dans le code du workflow | Remplacement durable |
| --- | --- |
| Planifier en parcourant un `HashMap` | Trier les clés d’abord ou utiliser un `BTreeMap`. |
| Lire l’horloge, `thread_rng` ou un nouvel UUID | `ctx.replay_now()` pour l'heure métier ; enregistrez les autres valeurs avec `ctx.side_effect(...)` ou utilisez une activité. |
| `tokio::time::sleep` ou `std::thread::sleep` | `ctx.sleep(...)` ou `ctx.start_timer(...)`. |
| `tokio::select!` ou mise en concurrence de futures ordinaires | `ctx.select(...)` ou `ctx.select_keyed(...)`. |
| Appels durables concurrents non suivis | `ctx.parallel(...)` avec un ordre d’entrée stable. |
| Réseau, fichiers ou E/S externes mutables | Une activité enregistrée. |
| Changer l’ordre des commandes existantes au déploiement | Une branche stable `ctx.get_version(...)`, testée sur l’historique enregistré. |

Les effets externes des activités doivent rester idempotents ; le déterminisme ne rend pas sûr un paiement ou une écriture répétés. Consultez [idempotence et déterminisme](../constraints/idempotent-vs-deterministic.md).

## Tests hors connexion et relecture {#offline-testing-and-replay}

Ces API nécessitent le SDK Rust **4.5.0 ou ultérieur**. Vérifiez `Cargo.lock` : la combinaison d’installation distincte ci-dessus peut sélectionner un ancien crate qui ne les propose pas. La [vérification de l’installation normale de 4.5.0](https://github.com/durable-workflow/sdk-rust/issues/105#issuecomment-6362112580) confirme douze contrôles sans Server, cet exemple compilé et l’export/relecture d’un Server 2.11.0 réel. Elle ne promeut pas une nouvelle combinaison Server/SDK.

### Tests unitaires d’activités et de workflows {#rust-activity-workflow-tests}

`testing::WorkflowEnvironment` exécute les workflows et activités enregistrés dans le processus courant. Utilisez `from_worker(worker)` pour reprendre les enregistrements de l’application, ou enregistrez directement les callbacks ; `worker_mut()` expose les API typées habituelles. Les mocks sont explicites : les callbacks réels exécutent leur propre code, donc remplacez délibérément les effets externes.

Utilisez `durable-workflow = "=4.5.0"` pour la recette vérifiée, Tokio avec `macros`, `rt-multi-thread` et `time`, et `serde_json = "1"` pour le helper d’export ci-dessous. Enregistrez l’exemple publié dans `examples/workflow_testing.rs` et lancez `cargo run --example workflow_testing` :

```rust
//! Run with `cargo run --example workflow_testing`; no Server is required.
use durable_workflow::{
    json,
    testing::{WorkflowEnvironment, WorkflowHistory},
    Result,
};

#[tokio::main]
async fn main() -> Result<()> {
    let mut env = WorkflowEnvironment::new()?;
    env.register_activity("greet", |_, args| async move {
        Ok(json!(format!(
            "Hello, {}!",
            args[0].as_str().unwrap_or("friend")
        )))
    });
    env.register_workflow("hello", |ctx, args| async move {
        ctx.activity("greet", args).await
    });

    // An activity unit test executes the real callback and argument adapters.
    assert_eq!(
        env.run_activity("greet", "Ada").await?,
        json!("Hello, Ada!")
    );
    // A workflow unit test may replace activity callbacks explicitly.
    env.mock_activity("greet", |_, args| async move {
        Ok(json!({"greeting_for":args[0]}))
    });
    assert_eq!(
        env.run_workflow("hello", "Ada").await?,
        json!({"greeting_for":"Ada"})
    );

    // Replay executes the same registered workflow without running activities.
    // In a deployment test, read the JSON produced by dw workflow:history-export
    // or Client::export_workflow_history instead of this captured test history.
    let history = WorkflowHistory::from_export(env.last_history().unwrap().export())?;
    assert!(env.replay(&history)?.completed);
    println!("activity, workflow and offline replay passed");
    Ok(())
}
```

`run_activity` direct exécute une tentative. Dans `run_workflow`, la politique de tentatives enregistrée s’applique avant de transmettre l’échec terminal au workflow. Les échecs réels ou simulés d’activités distantes/locales utilisent `Error::ActivityFailed` typé, avec type d’exception, numéro de tentative et marqueur non réessayable ; une erreur de workflow non interceptée conserve sa variante Rust initiale. Les heartbeats sont capturés localement. Utilisez les variantes `*_avro_value` si JSON ne préserve pas la valeur Avro initiale.

### Relire une exécution exportée {#rust-replay-export}

Enregistrez le workflow candidat, puis chargez un bundle JSON autonome de `dw workflow:history-export` ou `Client::export_workflow_history(workflow_id, run_id).await?`. Ajoutez ce helper à l’exemple précédent ; il utilise les mêmes imports et attend une exécution de test terminée :

```rust
fn replay(env: WorkflowEnvironment) -> std::result::Result<(), Box<dyn std::error::Error>> {
let export = serde_json::from_slice(&std::fs::read("workflow-history.json")?)?;
let history = WorkflowHistory::from_export(export)?;
let report = env.replay(&history)?;
assert!(report.completed); // A running snapshot can remain durably pending.
Ok(())
}
```

Pour l’historique brut, combinez **toutes les pages** et utilisez `WorkflowHistory::from_history("hello", original_input, response)`, en fournissant la file d’origine si elle manque. Gardez l’entrée initiale et les résultats enregistrés ; les payloads élagués/masqués, références externes non résolues et jetons de page restants sont refusés. Le helper d’export résout les références pendant le téléchargement. La relecture elle-même ne contacte aucun Server et n’exécute aucun callback d’activité.

La relecture utilise les chemins du worker pour le décodage, les effets de bord, marqueurs de version et résolutions select enregistrées. Des commandes modifiées ou réordonnées renvoient `Error::NonDeterministicReplay(ReplayFailure)` avec `sequence`, `expected` et `actual` ; le contrôle installé sur un export réel détecte l’activité changée à la séquence 3. Les nouvelles commandes au-delà de l’instantané échouent aussi. Un instantané ouvert peut montrer un préfixe durablement en attente plutôt qu’une fin : affirmez le résultat attendu et testez les nouvelles branches avec une nouvelle exécution dans le processus et des tests d’intégration. Consultez les [contrôles de relecture publiés](https://github.com/durable-workflow/sdk-rust/blob/4.5.0/tests/workflow_testing.rs).

### Limites d’exécution {#rust-test-execution-limits}

Les délais de timers et de tentatives sont sautés. Les callbacks parallèles s’exécutent dans l’ordre des commandes : cet environnement ne teste ni courses d’ordonnancement ni performances. Il ne simule pas les files, baux ou déploiements. Les callbacks doivent céder le contrôle ; `max_steps(n)` borne tours durables, commandes et tentatives (10 000 par défaut), et `tokio::time::timeout` peut borner le temps d’un callback asynchrone.

La simulation de timeouts d’activité, les **nouvelles courses select**, signaux, enfants, services, sessions, continue-as-new et annulation nécessitent l’intégration ; les commandes non prises en charge renvoient `Error::Testing`. Un gagnant select enregistré peut être relu même si une nouvelle course n’est pas simulée. Gardez des tests avec un runtime réel pour ces limites. Consultez l’[API de test](https://rust.durable-workflow.com/durable_workflow/testing/index.html) et le [contrat d’exécution publié](https://github.com/durable-workflow/sdk-rust/blob/4.5.0/README.md#testing-without-a-server).

## Compatibilité à l’entrée et récupération {#entry-compatibility-and-recovery}

**Prise en charge publiée.** Le SDK Rust 3.5.6 a introduit la protection d’entrée ci-dessous, avec le routage et la récupération dans Server 2.9.9. Ce sont les versions minimales pour ces fonctions. Installez les versions stables actuelles pour bénéficier des correctifs de sécurité.

`Worker::register_typed_workflow` et les adaptateurs typés avec état désérialisent l’entrée enregistrée avant d’appeler le handler applicatif ou sa fabrique d’état. Une structure d’entrée incompatible signale le type d’échec de tâche `WorkflowEntryArgumentsMismatch` et le motif `workflow_entry_arguments_mismatch`, sans envoyer `fail_workflow`. L’erreur locale du SDK pour l’entrée d’un workflow est `Error::HandlerType` ; elle indique le workflow et le type Rust attendu plutôt que la valeur enregistrée. Les handlers de workflow bruts ne reçoivent pas de nouveaux contrôles de signature Rust. Une erreur renvoyée par un handler applicatif entré avec succès reste un échec ordinaire de workflow, même si son texte ressemble au diagnostic d’entrée.

Le worker géré annonce automatiquement `workflow_entry_arguments_validation`. Un Server qualifié conserve la tâche en échec comme bloquée pour la relecture et laisse l’exécution d’origine non terminale. Les anciens runtimes peuvent relancer cette tâche ; le SDK seul n’établit donc pas le contrat complet de récupération.

Utilisez `Client::describe_workflow_run(workflow_id, run_id)` pour inspecter l’original et l’endpoint de débogage ciblant l’exécution pour lire le motif de tâche. Restaurez un décodage d’entrée et du code compatibles avant d’appeler `Client::repair_workflow_run(workflow_id, run_id)` dans la [procédure de récupération](../failures-and-recovery.md#service-entry-recovery). Elle renvoie `repair_dispatched` ou `repair_not_needed`, et refuse une exécution qui n’est plus courante avec `historical_run_command_rejected`. Préservez l’entrée, l’historique, le namespace, la file, le build et les échéances d’origine ; versionnez les changements de commandes durables dans un handler compatible et qualifiez la relecture à froid. Consultez le [routage des définitions](./worker-compatibility-routing.md#definition-fingerprint-evolution).

## Annuler, arrêter de force et traiter les résultats terminaux {#cancel-terminate-and-handle-terminal-outcomes}

En mode service, `cancel_workflow` et `terminate_workflow` ferment tous deux
l’exécution immédiatement. Ils enregistrent des résultats terminaux distincts,
sans demander de nettoyage au code du workflow. Utilisez
`request_cancellation()` avec des workers coopératifs pour un nettoyage
borné. Le [guide d’annulation coopérative](/docs/polyglot/cancellation) décrit
les politiques d’opération, la supervision et la reprise. Pour annuler une
partie d’un workflow pendant que l’exécution se poursuit, utilisez une
[portée d’annulation](/docs/polyglot/cancellation#cancellation-scopes).

```rust
use durable_workflow::{Client, WorkflowCommandOptions};

# async fn cancel(client: &Client) -> durable_workflow::Result<()> {
client.cancel_workflow(
    "order-42",
    WorkflowCommandOptions::new()
        .reason("customer withdrew the order")
        .request_id("cancel-order-42"),
).await?;
# Ok(())
# }
```

Les commandes `cancel_workflow` et `terminate_workflow` visant une instance
résolvent son exécution courante sur Server. Pour protéger une exécution
sélectionnée, appelez `cancel_workflow_run` ou `terminate_workflow_run`,
ou les méthodes `cancel_selected_run` et `terminate_selected_run`
d’un handle. Si l’exécution sélectionnée est ancienne,
`Error::WorkflowCommandRejected` expose le motif stable
`historical_run_command_rejected`, les identifiants de workflow et
d’exécution, le périmètre cible, l’état HTTP et le corps de réponse.

Les appels réussis à `WorkflowHandle::result` retournent la valeur JSON
décodée. Traitez les variantes terminales typées pour tous les autres résultats.
Branchez-vous sur les champs stables de motif et de catégorie :

<!-- docs-example id="rust.typed-workflow-timeouts" -->
```rust
use durable_workflow::{Error, WorkflowHandle, WorkflowResultOptions};

# async fn wait(handle: WorkflowHandle) -> durable_workflow::Result<()> {
match handle.result(WorkflowResultOptions::default()).await {
    Ok(value) => println!("completed: {value}"),
    Err(Error::WorkflowCancelled(outcome)) => {
        println!("cancelled {:?}: {}", outcome.run_id, outcome.reason);
    }
    Err(Error::WorkflowTerminated(outcome)) => {
        println!("terminated: {}", outcome.reason);
    }
    Err(Error::WorkflowFailed(outcome)) => {
        println!("failure {:?}: {:?}", outcome.failure_id, outcome.exception_class);
    }
    Err(Error::WorkflowTimedOut(outcome)) => match (
        outcome.reason.as_str(),
        outcome.failure_category.as_deref(),
    ) {
        ("result_wait_timeout", Some("client_timeout")) => {
            println!(
                "caller deadline for {} / {:?}; the run may still be open",
                outcome.workflow_id, outcome.run_id,
            );
        }
        ("execution_timeout" | "run_timeout", category) => {
            println!(
                "server timeout for {} / {:?}: reason={} category={:?}",
                outcome.workflow_id, outcome.run_id, outcome.reason, category,
            );
        }
        (reason, category) => {
            println!("other typed timeout: reason={reason} category={category:?}");
        }
    }
    Err(error) => return Err(error),
}
# Ok(())
# }
```

Chaque résultat terminal porte les identités de workflow et d’exécution.
Il conserve aussi le motif public, la catégorie et l’identité de l’échec,
le type et la classe d’exception, le caractère non réessayable, le message
et les données d’exception fournis par Server. Une échéance locale d’attente
a pour motif `result_wait_timeout` et catégorie `client_timeout`.
Une expiration Server est une exécution terminale `timed_out` dont le motif
stable est `execution_timeout` ou `run_timeout`.

Les handles retournés par les deux méthodes de démarrage conservent le
`run_id` sélectionné. `WorkflowHandle::result` décrit cette route propre
à l’exécution. Réutiliser l’identifiant du workflow pour une nouvelle
exécution ne peut donc pas faire retourner silencieusement son résultat par
une ancienne attente. Conservez `outcome.workflow_id` et `outcome.run_id`
dans les journaux, métriques et enregistrements de nouvelles tentatives.
N’utilisez les recherches par instance que pour suivre volontairement
l’exécution courante.

## Mises à jour des workflows {#workflow-updates}

Rust prend en charge les mises à jour durables dans les rôles client
applicatif, handle sélectionné et écriture worker.
Utilisez `Client::update_workflow` ou `WorkflowHandle::update` pour les
valeurs compatibles JSON, et `update_workflow_avro_value` ou
`update_avro_value` pour les valeurs Avro explicitement typées.

Les workers enregistrent les gestionnaires nommés avec
`Worker::register_update`. Utilisez `register_update_avro_value` si
le gestionnaire consomme et retourne directement des valeurs Avro.
Une mise à jour est une mutation durable de workflow qui produit un résultat.
Elle se distingue des signaux sans attente de réponse et des requêtes de
lecture relues sans mutation.

### Échecs d’entrée et de relecture des mises à jour {#update-input-and-replay-failures}

Ce comportement s’applique à partir de la version 5.4.0 du SDK Rust.

Si le worker ne peut pas décoder les arguments d’une mise à jour acceptée,
celle-ci échoue avec `update_argument_decode_failed` et un message fixe.
L’exécution du workflow se poursuit. Les clients peuvent appeler
`Error::update_execution_failure()` pour lire le reçu d’échec et les
identifiants du workflow, de l’exécution, de la mise à jour et de l’échec.
Un gestionnaire Avro qui convertit lui-même ses arguments peut renvoyer
`Error::UpdateArgumentDecode` si cette conversion échoue.

Sans protection des payloads, Native Server refuse à la soumission les arguments qui ne respectent pas le contrat du gestionnaire de l’exécution et renvoie `invalid_update_arguments`. Aucun worker ne reçoit cette mise à jour. Avec la protection des payloads, le worker vérifie les arguments.

Sur Native Server 3.35.0, le reçu d’échec renvoyé à l’appelant contient un message et un identifiant d’échec. Le type d’exception apparaît uniquement dans l’événement d’historique `UpdateCompleted` sans protection. Avec la protection des charges utiles, Native enregistre `ProtectedUpdateFailed` et renvoie le message générique « Protected update execution failed. ». [Server #1508](https://github.com/durable-workflow/server/issues/1508) suit la conservation du code fixe pour les échecs protégés.

Si un worker ne peut pas décoder l’entrée ou le résultat d’une mise à jour
enregistrée, la tâche de workflow signale `payload_type_mismatch` et le numéro
de séquence de l’événement dans l’historique. Un worker compatible peut
reprendre la même exécution. Pendant la relecture, le workflow lit les
arguments enregistrés avec `WorkflowContext::updates` ou
`updates_avro_value`. Les gestionnaires s’exécutent uniquement pour les
mises à jour qui viennent d’être attribuées.

### Validateurs de mise à jour {#update-validators}

À partir du Rust SDK 4.25.0, un worker peut refuser une mise à jour avant
qu’elle soit acceptée. Enregistrez un validateur avec
`Worker::register_update_validator`, après le handler de mise à jour du même nom :

```rust,ignore
worker.register_update("orders", "approve", |_ctx, args| async move { Ok(args) });
worker.register_update_validator("orders", "approve", |_ctx: QueryContext, args: Value| {
    if args[0].as_u64() == Some(0) {
        return Err(UpdateRejection::new("amount must be positive")
            .with_validation_error("amount", "must be positive"));
    }
    Ok(())
});
```

`register_update_validator_avro_value` reçoit des valeurs Avro. Un validateur à
état relu, `register_replayed_update_validator::<S>`, lit une copie détachée de
l’état relu du workflow ; il doit utiliser le même type d’état que le workflow
relu. Le worker annonce le validateur, refuse l’enregistrement lorsque le Server
n’annonce pas la validation synchrone des mises à jour et interroge ensemble les
tâches de workflow et de validation de mise à jour. Pour chaque tâche de
validation, il n’exécute que le validateur :

- `Ok(())` approuve la mise à jour et le Server l’accepte.
- Un `UpdateRejection` la rejette avec `update_validator_rejected`, le message,
  le type et les erreurs de validation. La mise à jour n’est jamais acceptée et
  son handler ne s’exécute jamais. Le Server n’enregistre le rejet que sous la
  forme d’un événement d’audit `UpdateRejected`.
- Un validateur qui ajoute une commande de workflow est refusé avec
  `UpdateValidatorCommandRefused`, et une panique ou un échec de relecture
  signale `update_validation_worker_failed`.

Côté client, `Error::update_validator_rejection()` retourne le message, les
erreurs de validation et les identifiants du rejet, et
`Error::is_update_validation_failed()` couvre les délais dépassés et les échecs du
worker. Une mise à jour en échec ordinaire ne correspond à aucun des deux. Les
validateurs ne s’exécutent jamais pendant la relecture. Les intercepteurs du
worker enveloppent les tâches de validation de mise à jour via
`execute_update_validation_task` ; ils voient la décision du validateur, mais ne
peuvent pas la modifier.

## Enveloppe de données utiles {#payload-envelope}

Les entrées de workflow, signaux, activités, requêtes de lecture et résultats
utilisent le contrat publié `PayloadEnvelope` : un `codec` et un
`blob` encodé. Le parcours `avro` par défaut utilise la dépendance
déclarée `apache-avro` et le schéma Value fixe versionné de la plateforme.
Ne fabriquez pas le blob manuellement et ne remplacez pas l’enveloppe par
un enregistrement propre à une implémentation.

<!-- docs-example id="rust.avro-payload-envelope" -->
```rust
use durable_workflow::{decode_payload, json, PayloadEnvelope, Result, Value};

fn round_trip() -> Result<()> {
    let envelope = PayloadEnvelope::avro(&json!({"order_id": "order-42"}))?;
    assert_eq!(envelope.codec, "avro");

    let decoded: Value = decode_payload(&envelope)?;
    assert_eq!(decoded["order_id"], "order-42");
    Ok(())
}
```

`start_workflow` et `start_workflow_with_options` appliquent automatiquement
l’enveloppe à leur entrée sérialisable. Utilisez les fonctions publiques
uniquement lorsqu’un programme doit échanger directement une enveloppe.

Lorsque le type Serde demandé est une map comme `BTreeMap` ou `HashMap`, Rust peut décoder un tableau PHP vide (`[]`) en map vide, y compris dans un champ imbriqué. Une liste non vide provoque toujours une erreur au décodage en map. Rust encode une map vide au format map Avro. Le décodage en `serde_json::Value` conserve la distinction entre `[]` et `{}`.

### Limites de décodage {#avro-decode-limits}

Depuis la 6.5.0, le décodeur Avro binaire applique les limites que partagent tous les SDK Durable Workflow. Un payload se décode en 1 048 576 valeurs au plus, chaque valeur et chaque clé de map comptant une fois ; au-delà, il est refusé avec `avro_value_limit_exceeded`. Un bloc de tableau ou de map qui déclare plus d’éléments qu’il ne reste d’octets dans le payload est refusé avec `avro_block_count_exceeds_input` avant toute allocation, et l’imbrication reste plafonnée à 1 024 niveaux. Chaque refus est une `Error::Codec` dont le message commence par son code. `AvroDecodeLimits::new().with_max_values(n).with_max_depth(d)` construit les limites, et `set_avro_decode_limits(...)` les fixe pour tout le processus avant l’exécution de tout client ou worker. `with_max_depth` ne peut qu’abaisser le plafond d’imbrication, par exemple à 64, et une limite plus basse refuse aussi les payloads déjà enregistrés dans les historiques de workflow.

## Heartbeats d’activité {#activity-heartbeats}

Pour les activités distantes, `ActivityContext::heartbeat(...).await` renvoie `Result<ActivityHeartbeatResponse>`. Propagez les erreurs et vérifiez `should_stop()` sur une réponse réussie. Les erreurs des requêtes directes comprennent `Error::Transport` et les refus HTTP typés `Error::ActivityTaskRejected`. Une tâche à supervision coopérative peut renvoyer `Error::ActivityExecutionAbandoned` lorsque les heartbeats ou les vérifications de possession échouent. Arrêtez le travail externe après la perte d’autorité. Ne supposez pas qu’un callback atteint toujours le nettoyage applicatif.

La première fenêtre de heartbeat commence lorsque le moteur réclame l’activité, avant la livraison de la tâche. Un heartbeat enregistré utilise son horodatage du moteur, pas la réception par l’appelant. Choisissez une fréquence bien à l’intérieur du délai configuré, bornez chaque étape de travail ou d’E/S et gardez une marge pour les pauses, la latence et les éventuelles nouvelles tentatives de transport. Suivez les [conseils de fréquence](../features/heartbeats.md#heartbeat-cadence-and-receipts). Aucune programmation automatique de progression ou de regroupement n’est promise.

À l’annulation, libérez les ressources locales au processus lorsque l’exécution le permet encore et retournez rapidement. L’état durable refuse une fin tardive et ne peut pas transformer une exécution annulée ou terminée en réussite. Les workers gérés continuent de sonder après ce refus définitif et après redémarrage.

### Reprendre après un heartbeat confirmé {#resume-activity-checkpoint}

Lorsque le worker et le serveur prennent en charge la version 1 de la reprise par heartbeat, un heartbeat contenant des données applicatives peut enregistrer un point de reprise pour l’exécution logique de l’activité. Au début d’une nouvelle tentative, utilisez `ctx.last_heartbeat_checkpoint()` pour lire l’instantané fixe et son horodatage de confirmation d’origine. Une tentative compatible sans données enregistrées renvoie `Ok(None)`. Un contexte incompatible signale `ActivityHeartbeatResumeUnavailable`.

Si la confirmation du heartbeat est perdue, reprenez à partir de l’état enregistré par le serveur. La politique de nouvelle tentative et les échéances continuent de s’appliquer. Utilisez des clés d’idempotence stables et vérifiez le reçu du prestataire avant de répéter une opération externe. L’opération externe est validée séparément. [Nouvelles tentatives d’activité et idempotence](../constraints/execution-guarantees.md#activity-execution-is-at-least-once). [Exemple de point de reprise dans le SDK](https://github.com/durable-workflow/sdk-rust/blob/4.25.0/README.md#acknowledged-activity-checkpoints).

Si une opération externe exige une possession exclusive, demandez au prestataire de refuser les jetons de clôture périmés.

Pour les images Server, l’authentification et la topologie de production,
consultez le [guide de configuration du serveur](/docs/polyglot/server).
