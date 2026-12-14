---
title: Migrer du SDK Rust 5 vers la version 6
description: Mettre à jour le code du SDK Rust 5 pour Rust 1.89, les payloads Error en Box, TransportError, les types non exhaustifs et les builders d’options du SDK Rust 6.
---

Le SDK Rust 6.0.0 modifie la forme de certains types publics afin que les
versions 6.x ultérieures puissent les enrichir sans nouvelle version majeure.
Il ne change ni la manière dont les workflows sont rejoués, ni les payloads
qu’il écrit, ni ce qu’il envoie au Server. Un worker 6.0.0 rejoue les
historiques écrits par la 5.x, et la 5.x rejoue ceux de la 6.0.0 : les deux
peuvent donc fonctionner dans le même parc pendant une mise à niveau
progressive.

Installez la version majeure 6 de `durable-workflow`, puis appliquez les
modifications ci-dessous dont votre code a besoin. Le compilateur signale
chacune d’elles.

## Rust 1.89 ou ultérieur {#rust-189-or-newer}

La version minimale de Rust prise en charge est 1.89. La fonctionnalité
`msrv-1-86` est supprimée. Si votre manifeste contient
`features = ["msrv-1-86"]`, supprimez-la. Le SDK n’impose plus à votre
application des versions exactes de `uuid`, `icu_*`, `yoke-derive` ou `bon`.

## Payloads `Error` en Box {#boxed-error-payloads}

`durable_workflow::Error` occupe désormais 120 octets au lieu de 440 : une
fonction qui renvoie le `Result` du SDK ne déclenche plus le lint
`result_large_err` de Clippy. Ces variantes contiennent une `Box` du même type
de payload qu’auparavant :

- `ActivityFailed`, `ActivityTaskRejected`, `CancellationScopeRequested`,
  `ChildWorkflowFailed` et `CooperativeCancellationRequested` ;
- `PayloadTypeMismatch`, `Protocol`, `QueryFailed` et `UpdateStillPending` ;
- `WorkflowCancelled`, `WorkflowCommandRejected`, `WorkflowFailed`,
  `WorkflowTerminated` et `WorkflowTimedOut` ;
- `WorkflowTaskCompletionTooLarge` et `WorkflowTaskHistoryLimitExceeded`.

`UnrecognizedUpdateOutcome::receipt` est une `Box<serde_json::Value>`.

Le code qui filtre une variante et lit les données via la liaison compile sans
modification :

```rust
match error {
    Error::ActivityFailed(failure) => eprintln!("{}", failure.reason),
    _ => {}
}
```

| Version 5 | Version 6 |
| --- | --- |
| `Error::WorkflowFailed(outcome)` pour construire l’erreur | `Error::WorkflowFailed(Box::new(outcome))` |
| `let failure: ActivityFailure = failure;` pour extraire le payload | `let failure: ActivityFailure = *failure;` |
| `Error::ActivityFailed(ActivityFailure { kind, .. })` | `Error::ActivityFailed(failure)`, puis `failure.kind` |

Si vous aviez autorisé `clippy::result_large_err` uniquement à cause de ce SDK,
vous pouvez réactiver le lint.

## `Error::Transport` contient `TransportError` {#error-transport-carries-transporterror}

`Error::Transport` contient `durable_workflow::TransportError` au lieu de
`reqwest::Error` : le client HTTP ne fait donc plus partie de l’API du SDK.
`TransportError` conserve `is_timeout()`, `is_connect()`, `is_request()`,
`is_body()` et `is_decode()`. Il ajoute `status()`, un `Option<u16>`, et
`url()`, un `Option<&str>`. Il affiche le message du client HTTP, et sa
`source()` est la cause propre de cette erreur, par exemple l’échec de
connexion : un outil d’affichage de chaîne d’erreurs montre ainsi chaque
message une seule fois. Le code qui convertissait `error.source()` en
`reqwest::Error` par downcast doit plutôt appeler les méthodes ci-dessus.

`From<reqwest::Error> for durable_workflow::Error` est supprimé. Si votre
propre code convertissait une `reqwest::Error` en erreur du SDK avec `?`,
convertissez-la plutôt dans le type d’erreur de votre application.

## Types non exhaustifs {#non-exhaustive-types}

Les types qui s’enrichissent lorsque le Server ajoute un champ ou un genre sont
désormais `#[non_exhaustive]`.

- **Enums.** Un `match` en dehors du SDK nécessite un bras générique. Cela
  concerne les genres, résultats et modes que le Server étend, comme
  `ActivityFailureKind`, `ChildWorkflowFailureKind`, `WorkflowTerminalKind`,
  `ParentClosePolicy`, `WorkerPollOutcome`, `SearchAttributeValue`,
  `WorkflowCommandKind`, `NexusOperationMode` et `NexusWaitFor`.
- **Tâches, résultats et échecs renvoyés par le SDK.** Lisez leurs champs
  comme auparavant. Ajoutez `..` aux motifs de structure. Par exemple
  `WorkflowTask`, `ActivityTask`, `QueryTask`, `WorkflowDescription`,
  `HistoryEvent`, `ActivityFailure`, `WorkflowTerminalOutcome` et les types
  `Poll*Response`. Pour en simuler un dans vos propres tests, utilisez
  `WorkflowTask::new`, `ActivityTask::new`, `QueryTask::new`,
  `ActivityFailure::new` ou `CancellationRequest::new`, puis affectez les
  autres champs.
- **Options.** Construisez-les avec `new()` ou `Default::default()` et leurs
  méthodes de builder, ou affectez leurs champs, au lieu d’écrire un littéral
  de structure. Cela s’applique à `ActivityOptions`, `ActivityRetryPolicy`,
  `ChildWorkflowOptions`, `ChildWorkflowRetryPolicy`, `ContinueAsNewOptions`,
  `CooperativeCancellationOptions`, `LocalActivityOptions`,
  `NexusServiceOptions`, `WorkerRetryPolicy`, `WorkflowCommandOptions`,
  `WorkflowResultOptions` et `WorkflowStartOptions`.

```rust
// Version 5
let wait = WorkflowResultOptions {
    poll_interval: Duration::from_millis(100),
    timeout: Duration::from_secs(10),
};

// Version 6
let wait = WorkflowResultOptions::new()
    .poll_interval(Duration::from_millis(100))
    .timeout(Duration::from_secs(10));
```

`AvroValue`, `ConditionWaitResult`, `SelectionKey`, `ParallelSettledResult`
et les types d’entrée que vous construisez vous-même, comme `PayloadEnvelope`
et `ActivityError`, restent exhaustifs.

## Intégration Laravel 0.8.0 {#laravel-integration-080}

`durable-workflow-laravel` 0.8.0 nécessite `durable-workflow` 6.

- `DurableWorkflowConfig::avro_json`, lu depuis `DURABLE_WORKFLOW_AVRO_JSON`
  et désactivé par défaut, active les payloads Avro JSON pour les deux clients
  et le worker lorsque le Server les annonce.
- `DurableWorkflowConfig` est `#[non_exhaustive]`. Partez de
  `DurableWorkflowConfig::default()` ou de `DurableWorkflowConfig::from_env` et
  affectez les champs.
- `Error::Runtime::sdk_error` est une `Box<durable_workflow::Error>`.
  `Error::sdk()` renvoie toujours `Option<&durable_workflow::Error>`.
