---
title: Von Rust SDK 5 auf 6 umsteigen
description: So stellen Sie Code für Rust SDK 5 auf Rust 1.89, geboxte Error-Payloads, TransportError, nicht erschöpfende Typen und Options-Builder in Rust SDK 6 um.
---

Rust SDK 6.0.0 ändert die Form einiger öffentlicher Typen, damit spätere
6.x-Releases sie ohne weitere Hauptversion erweitern können. Es ändert weder
das Replay von Workflows noch die geschriebenen Payloads oder das, was an den
Server gesendet wird. Ein Worker mit 6.0.0 spielt Verläufe ab, die 5.x
geschrieben hat, und 5.x spielt die von 6.0.0 ab. Bei einem schrittweisen
Upgrade können beide also in derselben Worker-Flotte laufen.

Aktualisieren Sie `durable-workflow` auf Hauptversion 6 und nehmen Sie dann
die unten beschriebenen Änderungen vor, die Ihr Code benötigt. Der Compiler
weist auf jede einzelne hin.

## Rust 1.89 oder neuer {#rust-189-or-newer}

Die mindestens unterstützte Rust-Version ist 1.89. Das Feature `msrv-1-86`
entfällt. Wenn Ihr Manifest `features = ["msrv-1-86"]` enthält, entfernen Sie
es. Das SDK erzwingt in Ihrer Anwendung keine exakten Versionen von `uuid`,
`icu_*`, `yoke-derive` oder `bon` mehr.

## Geboxte `Error`-Payloads {#boxed-error-payloads}

`durable_workflow::Error` ist jetzt 120 statt 440 Byte groß. Eine Funktion,
die das `Result` des SDK zurückgibt, löst daher Clippys Lint
`result_large_err` nicht mehr aus. Diese Varianten enthalten eine `Box` mit
demselben Payload-Typ wie bisher:

- `ActivityFailed`, `ActivityTaskRejected`, `CancellationScopeRequested`,
  `ChildWorkflowFailed` und `CooperativeCancellationRequested`;
- `PayloadTypeMismatch`, `Protocol`, `QueryFailed` und `UpdateStillPending`;
- `WorkflowCancelled`, `WorkflowCommandRejected`, `WorkflowFailed`,
  `WorkflowTerminated` und `WorkflowTimedOut`;
- `WorkflowTaskCompletionTooLarge` und `WorkflowTaskHistoryLimitExceeded`.

`UnrecognizedUpdateOutcome::receipt` ist eine `Box<serde_json::Value>`.

Code, der eine Variante abgleicht und über die Bindung liest, kompiliert
unverändert:

```rust
match error {
    Error::ActivityFailed(failure) => eprintln!("{}", failure.reason),
    _ => {}
}
```

| Version 5 | Version 6 |
| --- | --- |
| `Error::WorkflowFailed(outcome)`, um den Fehler zu erzeugen | `Error::WorkflowFailed(Box::new(outcome))` |
| `let failure: ActivityFailure = failure;`, um die Payload herauszuverschieben | `let failure: ActivityFailure = *failure;` |
| `Error::ActivityFailed(ActivityFailure { kind, .. })` | `Error::ActivityFailed(failure)`, dann `failure.kind` |

Wenn Sie `clippy::result_large_err` nur wegen dieses SDK erlaubt haben,
können Sie den Lint wieder aktivieren.

## `Error::Transport` enthält `TransportError` {#error-transport-carries-transporterror}

`Error::Transport` enthält `durable_workflow::TransportError` statt
`reqwest::Error`. Der HTTP-Client ist damit nicht mehr Teil der SDK-API.
`TransportError` behält `is_timeout()`, `is_connect()`, `is_request()`,
`is_body()` und `is_decode()`. Neu sind `status()`, ein `Option<u16>`, und
`url()`, ein `Option<&str>`. Der Typ zeigt die Meldung des HTTP-Clients an,
und seine `source()` ist die eigene Ursache dieses Fehlers, etwa der
Verbindungsfehler. Ein Ausgabeprogramm für Fehlerketten zeigt so jede Meldung
nur einmal. Code, der `error.source()` per Downcast in `reqwest::Error`
umgewandelt hat, ruft stattdessen die oben genannten Methoden auf.

`From<reqwest::Error> for durable_workflow::Error` entfällt. Wenn Ihr eigener
Code einen `reqwest::Error` mit `?` in den Fehler des SDK umgewandelt hat,
wandeln Sie ihn stattdessen in den Fehlertyp Ihrer Anwendung um.

## Nicht erschöpfende Typen {#non-exhaustive-types}

Typen, die wachsen, wenn der Server ein Feld oder eine Art hinzufügt, sind
jetzt `#[non_exhaustive]`.

- **Enums.** Ein `match` außerhalb des SDK benötigt einen Platzhalterzweig.
  Das betrifft die Arten, Ergebnisse und Modi, die der Server erweitert, etwa
  `ActivityFailureKind`, `ChildWorkflowFailureKind`, `WorkflowTerminalKind`,
  `ParentClosePolicy`, `WorkerPollOutcome`, `SearchAttributeValue`,
  `WorkflowCommandKind`, `NexusOperationMode` und `NexusWaitFor`.
- **Aufgaben, Ergebnisse und Fehler, die das SDK zurückgibt.** Lesen Sie ihre
  Felder wie bisher. Ergänzen Sie Struct-Muster um `..`. Beispiele sind
  `WorkflowTask`, `ActivityTask`, `QueryTask`, `WorkflowDescription`,
  `HistoryEvent`, `ActivityFailure`, `WorkflowTerminalOutcome` und die
  `Poll*Response`-Typen. Um einen davon in Ihren eigenen Tests nachzubilden,
  verwenden Sie `WorkflowTask::new`, `ActivityTask::new`, `QueryTask::new`,
  `ActivityFailure::new` oder `CancellationRequest::new` und weisen dann die
  übrigen Felder zu.
- **Optionen.** Erzeugen Sie sie mit `new()` oder `Default::default()` und
  ihren Builder-Methoden oder weisen Sie ihre Felder zu, statt ein
  Struct-Literal zu schreiben. Das gilt für `ActivityOptions`,
  `ActivityRetryPolicy`, `ChildWorkflowOptions`, `ChildWorkflowRetryPolicy`,
  `ContinueAsNewOptions`, `CooperativeCancellationOptions`,
  `LocalActivityOptions`, `NexusServiceOptions`, `WorkerRetryPolicy`,
  `WorkflowCommandOptions`, `WorkflowResultOptions` und
  `WorkflowStartOptions`.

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
und die Eingabetypen, die Sie selbst erzeugen, etwa `PayloadEnvelope` und
`ActivityError`, bleiben erschöpfend.

## Laravel-Integration 0.8.0 {#laravel-integration-080}

`durable-workflow-laravel` 0.8.0 benötigt `durable-workflow` 6.

- `DurableWorkflowConfig::avro_json` wird aus `DURABLE_WORKFLOW_AVRO_JSON`
  gelesen und ist standardmäßig ausgeschaltet. Damit verwenden beide Clients
  und der Worker Avro-JSON-Payloads, wo der Server sie anbietet.
- `DurableWorkflowConfig` ist `#[non_exhaustive]`. Beginnen Sie mit
  `DurableWorkflowConfig::default()` oder `DurableWorkflowConfig::from_env`
  und weisen Sie Felder zu.
- `Error::Runtime::sdk_error` ist eine `Box<durable_workflow::Error>`.
  `Error::sdk()` liefert weiterhin `Option<&durable_workflow::Error>`.
